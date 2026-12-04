const { timingSafeEqual } = require('node:crypto');
const { deny, AuthError, transaction } = require('../auth/auth');
const { runCommand, uuid } = require('../shared/command');
const { authorize, collectionShift, postCollection, recoverMovement } = require('../admissions/admissions');
const { admissionTerms, signature, tokenParts } = require('../admissions/admission-terms');
const { validateTender, calculateTender } = require('../payments/tender');

const roles = ['operator', 'admin'];

function identifier(id) {
  if (typeof id !== 'string' || !uuid.test(id)) deny(400, 'invalid_request');
  return id.toLowerCase();
}

async function exitTerms(db, actor, id, instant = null) {
  const { rows: [row] } = await db.query(`
    WITH basis AS (
      SELECT v.*, p.area, p.billing, t.admission_quote_key AS key,
        trim_scale(s.rate::numeric)::text AS rate,
        coalesce(dc.ends_at, sp.ends_at) AS expiry,
        coalesce($3::timestamptz,clock_timestamp()) AS at
      FROM visit v JOIN tenant t ON t.id=v.tenant_id
      LEFT JOIN settings s ON s.tenant_id=v.tenant_id
      LEFT JOIN presence p ON (p.tenant_id,p.vehicle_id,p.visit_id)=(v.tenant_id,v.vehicle_id,v.id)
      LEFT JOIN daily_coverage dc ON (dc.tenant_id,dc.id)=(v.tenant_id,v.coverage_id)
      LEFT JOIN subscription_period sp ON (sp.tenant_id,sp.id)=(v.tenant_id,v.period_id)
      WHERE v.tenant_id=$1 AND v.id=$2
    ), covered AS (
      SELECT b.*, greatest(expiry,(SELECT upper(span) FROM (
        SELECT unnest(range_agg(tstzrange(l.starts_at,l.ends_at) *
          tstzrange(sp.starts_at,sp.ends_at))) AS span
        FROM vehicle_link l JOIN subscription_period sp USING (tenant_id,subscription_id)
        WHERE l.tenant_id=b.tenant_id AND l.vehicle_id=b.vehicle_id
          AND tstzrange(l.starts_at,l.ends_at) && tstzrange(sp.starts_at,sp.ends_at)
      ) periods WHERE span @> expiry)) AS boundary FROM basis b
    ), billed AS (
      SELECT b.*, greatest(0,ceil(extract(epoch FROM (at-boundary))/86400)) AS units,
        coalesce((SELECT sum(a.amount) FROM charge ch JOIN allocation a
          ON (a.tenant_id,a.charge_id)=(ch.tenant_id,ch.id)
          WHERE ch.tenant_id=b.tenant_id AND ch.visit_id=b.id AND ch.kind='overstay'
            AND ch.superseded_by IS NULL),0) AS paid
      FROM covered b
    )
    SELECT *, boundary::text AS start, (boundary + units * interval '24 hours')::text AS finish,
      (units*daily_rate-paid)::text AS due FROM billed`, [actor.lot, identifier(id), instant]);
  if (!row) deny(404, 'not_found');
  if (row.state !== 'inside' || row.billing !== 'ordinary' || !row.expiry) deny(409, 'ineligible');
  if (!row.rate || BigInt(row.due) > 9223372036854775807n) deny(503, 'tariff_unavailable');
  if (BigInt(row.due) < 0n) deny(409, 'credit_requires_correction');
  const claims = [actor.lot, actor.accountId, row.id, 'exit', row.area, row.start, row.finish,
    row.daily_rate, row.due, row.rate];
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const quote = { quoteToken: payload + '.' + signature(row.key, payload).toString('base64url'),
    amountDueNio: row.due, nioPerUsd: row.rate, creditNio: '0',
    startsAt: new Date(row.start).toISOString(), endsAt: new Date(row.finish).toISOString() };
  return { row, quote, vehicle: { plate: row.plate_snapshot, area: row.area } };
}

async function entitlement(db, lot, id, instant) {
  const { rows: [state] } = await db.query(`
    WITH active AS (
      SELECT * FROM vehicle_link WHERE tenant_id=$1 AND tstzrange(starts_at,ends_at) @> $3::timestamptz
    )
    SELECT p.visit_id,p.billing,p.area,dc.id AS coverage,sp.id AS period,sp.plan,
      coalesce(sp.ends_at,dc.ends_at) AS "coverageEndsAt",
      EXISTS (SELECT FROM visit WHERE tenant_id=$1 AND vehicle_id=$2 AND state='inside') AS inside,
      EXISTS (SELECT FROM active l JOIN active other USING(tenant_id,subscription_id)
        JOIN presence occupied ON (occupied.tenant_id,occupied.vehicle_id)=(other.tenant_id,other.vehicle_id)
        WHERE l.vehicle_id=$2 AND other.vehicle_id<>$2) AS linked,
      (SELECT count(*) FROM presence WHERE tenant_id=$1 AND area='covered') >= s.capacity AS full
    FROM vehicle v LEFT JOIN settings s ON s.tenant_id=v.tenant_id
    LEFT JOIN presence p ON (p.tenant_id,p.vehicle_id)=(v.tenant_id,v.id)
    LEFT JOIN daily_coverage dc ON (dc.tenant_id,dc.vehicle_id)=(v.tenant_id,v.id)
      AND tstzrange(dc.starts_at,dc.ends_at) @> $3::timestamptz
    LEFT JOIN active l ON l.vehicle_id=v.id
    LEFT JOIN subscription_period sp ON (sp.tenant_id,sp.subscription_id)=(l.tenant_id,l.subscription_id)
      AND tstzrange(sp.starts_at,sp.ends_at) @> $3::timestamptz
    WHERE v.tenant_id=$1 AND v.id=$2 ORDER BY sp.id NULLS LAST,dc.ends_at DESC LIMIT 1`,
    [lot, id, instant]);
  if (!state) deny(404, 'not_found');
  return state;
}

async function checkedExit(db, actor, id, quoteToken, instant) {
  const { row, quote, vehicle } = await exitTerms(db, actor, id, instant);
  const { claims, payload, mac } = tokenParts(quoteToken);
  if (claims[0] !== actor.lot || claims[1] !== actor.accountId || claims[2] !== id ||
      claims[3] !== 'exit' || !timingSafeEqual(signature(row.key,payload),mac)) deny(400,'invalid_request');
  if (quoteToken !== quote.quoteToken)
    throw Object.assign(new AuthError(409,'quote_changed'), { revisedQuote: quote, vehicle });
  return { row, quote, vehicle };
}

function movementOperations(pool) {
  async function state(token, vehicleId) {
    const actor = await authorize(pool, token);
    return entitlement(pool, actor.lot, identifier(vehicleId), 'now');
  }

  async function quoteExit(token, visitId) {
    const { quote, vehicle } = await exitTerms(pool, await authorize(pool, token), visitId);
    return { quote, vehicle };
  }

  async function preview(token, visitId, quoteToken, tender) {
    const actor = await authorize(pool, token);
    const { quote, vehicle } = await checkedExit(pool, actor, identifier(visitId), quoteToken);
    return { quote, vehicle, payment: await calculateTender(pool, quote, validateTender(tender)) };
  }

  async function confirmExit(token, key, visitId, input) {
    return runCommand(pool, token, roles, key, 'confirmExit', () => {
      tokenParts(input.quoteToken);
      return { id: identifier(visitId), quoteToken: input.quoteToken,
        tender: Array.isArray(input.tender) && !input.tender.length ? [] : validateTender(input.tender) };
    }, async (db, actor, { id, quoteToken, tender }, instant) => {
      const { row, quote } = await checkedExit(db, actor, id, quoteToken, instant);
      let receiptId = null;
      if (row.due !== '0') {
        const shift = await collectionShift(db, actor, instant);
        if (!tender.length) deny(422, 'invalid_tender');
        const payment = await calculateTender(db, quote, tender);
        if (payment.outstandingNio !== '0') deny(422, 'invalid_tender');
        const { rows: charges } = await db.query(`SELECT ch.id, ch.starts_at::text AS start, ch.ends_at::text AS finish,
          ch.due, (ch.due-coalesce(sum(a.amount),0))::text AS unpaid
          FROM charge ch LEFT JOIN allocation a ON (a.tenant_id,a.charge_id)=(ch.tenant_id,ch.id)
          WHERE ch.tenant_id=$1 AND ch.visit_id=$2 AND ch.kind='overstay' AND ch.superseded_by IS NULL
          GROUP BY ch.tenant_id,ch.id ORDER BY ch.starts_at,ch.id`, [actor.lot,id]);
        const allocations = [];
        let start = row.start;
        let remaining = BigInt(row.due);
        for (const charge of charges) {
          const unpaid = BigInt(charge.unpaid);
          if (new Date(start).getTime() !== new Date(charge.start).getTime() || unpaid < 0n || unpaid > remaining) deny(409,'credit_requires_correction');
          if (unpaid) allocations.push({ id: charge.id, amount: charge.unpaid });
          remaining -= unpaid;
          start = charge.finish;
        }
        if (remaining) {
          if (new Date(start) >= new Date(row.finish)) deny(409,'credit_requires_correction');
          const { rows: [charge] } = await db.query(`INSERT INTO charge
            (tenant_id,visit_id,kind,starts_at,ends_at,unit_price,due)
            VALUES ($1,$2,'overstay',$3,$4,$5,$6) RETURNING id`,
            [actor.lot,id,start,row.finish,row.daily_rate,String(remaining)]);
          allocations.push({ id: charge.id, amount: String(remaining) });
        }
        receiptId = await postCollection(db, actor, shift, { instant, rate: row.rate }, tender, payment, allocations);
      } else if (tender.length) deny(422, 'invalid_tender');
      await db.query(`INSERT INTO presence_event
        (tenant_id,vehicle_id,visit_id,actor_id,recorded_at,kind,prior_area,plate_snapshot,category_code)
        VALUES ($1,$2,$3,$4,$5,'exit',$6,$7,$8)`,
        [actor.lot,row.vehicle_id,id,actor.accountId,instant,row.area,row.plate_snapshot,row.category_code]);
      await db.query('DELETE FROM presence WHERE tenant_id=$1 AND visit_id=$2', [actor.lot,id]);
      await db.query("UPDATE visit SET state='exited',exit_actor=$3,exit_at=$4 WHERE tenant_id=$1 AND id=$2",
        [actor.lot,id,actor.accountId,instant]);
      const result = { visitId: id, receiptId };
      return { result, response: result };
    }, recoverMovement);
  }

  async function admit(token, key, input) {
    return runCommand(pool, token, roles, key, 'admitCoveredByEntitlement', () => {
      if (!['general','covered'].includes(input.area)) deny(422,'invalid_input');
      return { vehicleId: identifier(input.vehicleId), area: input.area };
    }, async (db, actor, { vehicleId, area }, instant) => {
      const s = await entitlement(db, actor.lot, vehicleId, instant);
      if (s.billing || s.inside || s.linked || (!s.coverage && !s.period) ||
          (area === 'covered' && s.plan !== 'monthly_covered')) deny(409,'ineligible');
      if (area === 'covered' && s.full) deny(409,'covered_full');
      const terms = await admissionTerms(db, actor, vehicleId, instant);
      if (!terms.daily || !terms.rate) deny(503,'tariff_unavailable');
      const { rows: [{ id: visitId }] } = await db.query(`INSERT INTO visit
        (tenant_id,vehicle_id,entered_at,entry_actor,state,plate_snapshot,category_code,daily_rate,coverage_id,period_id)
        VALUES ($1,$2,$3,$4,'inside',$5,$6,$7,$8,$9) RETURNING id`,
        [actor.lot,vehicleId,instant,actor.accountId,terms.plate,terms.category,terms.daily,s.period ? null : s.coverage,s.period]);
      await db.query(`WITH event AS (INSERT INTO presence_event
        (tenant_id,vehicle_id,visit_id,actor_id,recorded_at,kind,next_area,plate_snapshot,category_code)
        VALUES ($1,$2,$3,$4,$5,'entry',$6,$7,$8) RETURNING id)
        INSERT INTO presence (tenant_id,vehicle_id,visit_id,event_id,area,billing)
        SELECT $1,$2,$3,id,$6,'ordinary' FROM event`,
        [actor.lot,vehicleId,visitId,actor.accountId,instant,area,terms.plate,terms.category]);
      const result = { visitId };
      return { result, response: result };
    }, recoverMovement);
  }
  async function parkingStatus(token, alertsOnly) {
    const actor = await authorize(pool,token);
    return transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const { rows: [settings] } = await db.query('SELECT capacity, now()::text AS instant FROM settings WHERE tenant_id=$1',[actor.lot]);
      if (!settings) deny(503,'service_unavailable');
      const { rows: vehicles } = await db.query(`SELECT vehicle_id AS "vehicleId", visit_id AS "visitId", area, billing
        FROM presence WHERE tenant_id=$1 ORDER BY vehicle_id`,[actor.lot]);
      const overstay = [];
      for (const vehicle of vehicles) {
        const terms = vehicle.visitId && await exitTerms(db,actor,vehicle.visitId,settings.instant);
        vehicle.expiresAt = terms?.quote.startsAt ?? null;
        vehicle.amountDueNio = terms?.quote.amountDueNio ?? null;
        if (terms && vehicle.amountDueNio !== '0') overstay.push({kind:'overstay',vehicleId:vehicle.vehicleId,
          expiresAt:vehicle.expiresAt,amountDueNio:vehicle.amountDueNio});
      }
      if (!alertsOnly) return {coveredCapacity:settings.capacity,
        coveredOccupied:vehicles.filter(v=>v.area==='covered').length,vehicles};
      const { rows } = await db.query(`WITH spans AS (
        SELECT subscription_id,unnest(range_agg(tstzrange(starts_at,ends_at))) AS span
        FROM subscription_period WHERE tenant_id=$1 GROUP BY subscription_id
      ), deadlines AS (SELECT subscription_id,max(upper(span)) AS expiry FROM spans
        WHERE lower(span)<=now() GROUP BY subscription_id)
      SELECT DISTINCT l.vehicle_id AS "vehicleId",d.subscription_id AS "subscriptionId",expiry AS "expiresAt",
        CASE WHEN expiry<=now() THEN 'expired' ELSE 'expiring' END AS kind
      FROM deadlines d JOIN vehicle_link l ON l.tenant_id=$1 AND l.subscription_id=d.subscription_id
      WHERE expiry<=now()+interval '72 hours' AND tstzrange(l.starts_at,l.ends_at) @> least(now(),expiry-interval '1 microsecond')
      ORDER BY "expiresAt","subscriptionId","vehicleId"`,[actor.lot]);
      return [...overstay,...rows];
    });
  }
  return { parkingStatus, state, quoteExit, preview, confirmExit, admit };
}

module.exports = { movementOperations, exitTerms, identifier };
