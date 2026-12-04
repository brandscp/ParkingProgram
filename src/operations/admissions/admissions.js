// Post paid entry, coverage, presence and its receipt in a single lot transaction.
const { randomUUID } = require('node:crypto');
const { AuthError, deny, session } = require('../auth/auth');
const { requireRole, runCommand, uuid } = require('../shared/command');
const { admissionTerms, eligibleTerms, makeQuote, reviewedQuote, tokenParts } = require('./admission-terms');
const { calculateTender, validateTender } = require('../payments/tender');

const roles = ['admin', 'operator'];
const command = 'confirmDailyAdmission';

async function authorize(pool, token) {
  const actor = await session(pool, token);
  requireRole(actor, roles);
  return actor;
}

async function checkedQuote(db, actor, vehicleId, quoteToken, instant) {
  const terms = await admissionTerms(db, actor, vehicleId, instant);
  const previous = reviewedQuote(actor, terms, quoteToken);
  eligibleTerms(terms);
  const quote = makeQuote(actor, terms);
  if (quoteToken !== quote.quoteToken) {
    throw Object.assign(new AuthError(409, 'quote_changed'), { revisedQuote: quote, previous, terms });
  }
  return { quote, terms };
}

async function collectionShift(db, actor, instant) {
  if (actor.role === 'admin') return null;
  const { rows: [shift] } = await db.query(
    'SELECT id FROM shift WHERE tenant_id=$1 AND operator_id=$2 AND closed_at IS NULL AND scheduled_end > $3',
    [actor.lot, actor.accountId, instant]);
  if (!shift) deny(409, 'shift_required');
  return shift.id;
}

async function postAdmission(db, actor, shiftId, terms, tender, payment) {
  const { lot, accountId } = actor;
  const { vehicleId, instant, endsAt, rule, plate, category, daily } = terms;
  const visitId = randomUUID();
  const coverageId = randomUUID();
  await db.query(`INSERT INTO visit
    (tenant_id,id,vehicle_id,entered_at,entry_actor,state,plate_snapshot,category_code,daily_rate,coverage_id)
    VALUES ($1,$2,$3,$4,$5,'inside',$6,$7,$8,$9)`,
    [lot, visitId, vehicleId, instant, accountId, plate, category, daily, coverageId]);
  await db.query(`INSERT INTO daily_coverage (tenant_id,id,vehicle_id,origin_visit,starts_at,ends_at,multiplier)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [lot, coverageId, vehicleId, visitId, instant, endsAt, rule === 'next_1100_managua' ? 2 : 1]);
  const { rows: [{ id: eventId }] } = await db.query(`INSERT INTO presence_event
    (tenant_id,vehicle_id,visit_id,actor_id,recorded_at,kind,next_area,plate_snapshot,category_code)
    VALUES ($1,$2,$3,$4,$5,'entry','general',$6,$7) RETURNING id`,
    [lot, vehicleId, visitId, accountId, instant, plate, category]);
  await db.query(`INSERT INTO presence (tenant_id,vehicle_id,visit_id,event_id,area,billing)
    VALUES ($1,$2,$3,$4,'general','ordinary')`, [lot, vehicleId, visitId, eventId]);
  const { rows: [{ id: chargeId }] } = await db.query(`INSERT INTO charge
    (tenant_id,visit_id,kind,starts_at,ends_at,unit_price,due)
    VALUES ($1,$2,'daily',$3,$4,$5,$6) RETURNING id`,
    [lot, visitId, instant, endsAt, daily, payment.serviceNio]);
  const receiptId = await postCollection(db, actor, shiftId, terms, tender, payment, [{ id: chargeId, amount: payment.serviceNio }]);
  return { visitId, receiptId };
}

async function postCollection(db, { lot, accountId }, shiftId, terms, tender, payment, allocations) {
  const { instant } = terms;
  const { rows: [{ id: receiptId }] } = await db.query(`INSERT INTO collection
    (tenant_id,actor_id,shift_id,recorded_at,service_nio,rate,change_nio,rounding_delta)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [lot, accountId, shiftId, instant, payment.serviceNio, terms.rate, payment.changeNio, payment.roundingDeltaNio]);
  await db.query(`INSERT INTO tender (tenant_id,collection_id,method,currency,amount,bank,reference)
    SELECT $1,$2,method,currency,amount,bank,reference
    FROM jsonb_to_recordset($3::jsonb) AS t(method text,currency text,amount numeric,bank text,reference text)`,
    [lot, receiptId, JSON.stringify(tender)]);
  await db.query(`INSERT INTO allocation (tenant_id,collection_id,charge_id,amount)
    SELECT $1,$2,id,amount FROM jsonb_to_recordset($3::jsonb) AS a(id uuid,amount bigint)`, [lot, receiptId, JSON.stringify(allocations)]);
  return receiptId;
}

async function recover(db, actor, result) {
  const { visitId, receiptId } = result;
  const { rowCount } = await db.query(`SELECT 1 FROM collection c
    JOIN allocation a ON (a.tenant_id,a.collection_id)=(c.tenant_id,c.id)
    JOIN charge ch ON (ch.tenant_id,ch.id)=(a.tenant_id,a.charge_id)
    JOIN visit v ON (v.tenant_id,v.id)=(ch.tenant_id,ch.visit_id)
    WHERE c.tenant_id=$1 AND c.actor_id=$2 AND c.id=$3 AND v.id=$4 AND v.entry_actor=$2`,
    [actor.lot, actor.accountId, receiptId, visitId]);
  if (!rowCount) deny(409, 'operation_removed_by_restore');
  return { visitId, receiptId };
}

function admissionOperations(pool) {
  async function quote(token, vehicleId) {
    const actor = await authorize(pool, token);
    const terms = await admissionTerms(pool, actor, vehicleId);
    eligibleTerms(terms);
    return { quote: makeQuote(actor, terms), terms, actor };
  }

  async function preview(token, input) {
    const actor = await authorize(pool, token);
    const { quoteToken } = input;
    const vehicleId = tokenParts(quoteToken).claims[2];
    const { quote, terms } = await checkedQuote(pool, actor, vehicleId, quoteToken);
    const tender = validateTender(input.tender);
    return { quote, terms, tender, payment: await calculateTender(pool, quote, tender), actor };
  }

  async function confirm(token, key, input) {
    return runCommand(pool, token, roles, key, command, () => {
      if (typeof input.vehicleId !== 'string' || !uuid.test(input.vehicleId)) deny(400, 'invalid_request');
      tokenParts(input.quoteToken);
      return { vehicleId: input.vehicleId.toLowerCase(), quoteToken: input.quoteToken,
        tender: validateTender(input.tender) };
    }, async (db, actor, { vehicleId, quoteToken, tender }, instant) => {
      const shiftId = await collectionShift(db, actor, instant);
      const { quote, terms } = await checkedQuote(db, actor, vehicleId, quoteToken, instant);
      const payment = await calculateTender(db, quote, tender);
      if (payment.outstandingNio !== '0') deny(422, 'invalid_tender');
      const result = await postAdmission(db, actor, shiftId, terms, tender, payment);
      return { result, response: { result, replayed: false } };
    }, async (db, actor, prior) => ({ result: await recover(db, actor, prior), replayed: true }));
  }

  async function operation(token, key) {
    const actor = await authorize(pool, token);
    if (typeof key !== 'string' || !uuid.test(key)) deny(400, 'invalid_request');
    const { rows: [entry] } = await pool.query(`SELECT command,result,recorded_at AS "recordedAt"
      FROM operation_result WHERE tenant_id=$1 AND actor_id=$2 AND request_key=$3`,
      [actor.lot, actor.accountId, key]);
    if (!entry) deny(404, 'not_found');
    let resources;
    if (entry.command === command) {
      const { visitId, receiptId } = await recover(pool, actor, entry.result);
      resources = [{ kind: 'visit', id: visitId }, { kind: 'receipt', id: receiptId }];
    } else if (['confirmExit', 'admitCoveredByEntitlement'].includes(entry.command)) {
      const result = await recoverMovement(pool, actor, entry.result);
      resources = [{ kind: 'visit', id: result.visitId }];
      if (result.receiptId) resources.push({ kind: 'receipt', id: result.receiptId });
    } else if (entry.command === 'registerVehicle') {
      const id = entry.result.vehicleId;
      const found = await pool.query('SELECT id FROM vehicle WHERE tenant_id=$1 AND id=$2', [actor.lot, id]);
      if (!found.rowCount) deny(409, 'operation_removed_by_restore');
      resources = [{ kind: 'vehicle', id }];
    } else if (['closeOwnShift','resolveShift'].includes(entry.command)) {
      requireRole(actor, [entry.command === 'resolveShift' ? 'admin' : 'operator']);
      const id = entry.result.shiftId;
      const found = await pool.query('SELECT 1 FROM shift WHERE tenant_id=$1 AND closed_by=$2 AND id=$3',
        [actor.lot, actor.accountId, id]);
      if (!found.rowCount) deny(409, 'operation_removed_by_restore');
      resources = [{ kind: 'shift', id }];
    } else if (entry.command === 'openShift') {
      requireRole(actor, ['operator']);
      const id = entry.result.shiftId;
      const found = await pool.query('SELECT id FROM shift WHERE tenant_id=$1 AND operator_id=$2 AND id=$3',
        [actor.lot, actor.accountId, id]);
      if (!found.rowCount) deny(409, 'operation_removed_by_restore');
      resources = [{ kind: 'shift', id }];
    } else if (entry.command === 'resetOperatorPassword') {
      requireRole(actor, ['admin']);
      resources = [];
    } else {
      deny(404, 'not_found');
    }
    return { operationId: entry.command, requestId: key.toLowerCase(), recordedAt: entry.recordedAt, resources };
  }

  async function receipt(token, receiptId) {
    const actor = await authorize(pool, token);
    if (typeof receiptId !== 'string' || !uuid.test(receiptId)) deny(400, 'invalid_request');
    const { rows: [row] } = await pool.query(`
      SELECT c.id AS "receiptId",c.actor_id AS "actorId",c.shift_id AS "shiftId",
        c.recorded_at AS "receivedAt",c.service_nio::text AS "serviceNio",
        trim_scale(c.rate::numeric)::text AS "nioPerUsd",c.change_nio::text AS "changeNio",
        trim_scale(c.rounding_delta)::text AS "roundingDeltaNio",account.login AS "operatorLogin",
        ARRAY(SELECT a.charge_id FROM allocation a
          WHERE (a.tenant_id,a.collection_id)=(c.tenant_id,c.id) ORDER BY a.charge_id) AS "chargeIds",
        ARRAY(SELECT r.id FROM correction r
          WHERE (r.tenant_id,r.collection_id)=(c.tenant_id,c.id) ORDER BY r.id) AS "correctionIds",
        (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('method',t.method,'currency',t.currency,
          'amount',CASE WHEN t.currency='NIO' THEN trim_scale(t.amount)::text ELSE t.amount::text END,
          'bank',t.bank,'reference',t.reference)) ORDER BY t.id)
          FROM tender t WHERE (t.tenant_id,t.collection_id)=(c.tenant_id,c.id)) AS tender,
        (SELECT jsonb_agg(jsonb_build_object('chargeId',a.charge_id,'amountNio',a.amount::text) ORDER BY a.charge_id)
          FROM allocation a WHERE (a.tenant_id,a.collection_id)=(c.tenant_id,c.id)) AS allocations,
        (SELECT jsonb_build_object('plate',v.plate_snapshot,'enteredAt',v.entered_at,
          'endsAt',dc.ends_at,'area',e.next_area)
          FROM allocation a JOIN charge ch ON (ch.tenant_id,ch.id)=(a.tenant_id,a.charge_id)
          JOIN visit v ON (v.tenant_id,v.id)=(ch.tenant_id,ch.visit_id)
          JOIN daily_coverage dc ON (dc.tenant_id,dc.vehicle_id,dc.id)=(v.tenant_id,v.vehicle_id,v.coverage_id)
          JOIN presence_event e ON (e.tenant_id,e.vehicle_id,e.visit_id)=(v.tenant_id,v.vehicle_id,v.id)
          WHERE (a.tenant_id,a.collection_id)=(c.tenant_id,c.id) AND ch.kind='daily' AND e.kind='entry'
          ORDER BY e.recorded_at,e.id LIMIT 1) AS admission
      FROM collection c LEFT JOIN account ON (account.tenant_id,account.id)=(c.tenant_id,c.actor_id)
      WHERE c.tenant_id=$1 AND c.id=$2 AND ($3::boolean OR c.actor_id=$4)`,
      [actor.lot, receiptId, actor.role === 'admin', actor.accountId]);
    if (!row) deny(404, 'not_found');
    const { admission, roundingDeltaNio, operatorLogin, ...receipt } = row;
    return { receipt, admission, roundingDeltaNio, operatorLogin, actor };
  }

  return { quote, preview, confirm, operation, receipt };
}

async function recoverMovement(db, actor, result) {
  const found = await db.query(`SELECT 1 FROM visit v WHERE tenant_id=$1 AND id=$2
    AND (CASE WHEN $4 THEN exit_actor ELSE entry_actor END)=$3
    AND ($5::uuid IS NULL OR EXISTS (SELECT FROM collection c
      JOIN allocation a ON (a.tenant_id,a.collection_id)=(c.tenant_id,c.id)
      JOIN charge ch ON (ch.tenant_id,ch.id)=(a.tenant_id,a.charge_id)
      WHERE c.tenant_id=$1 AND c.id=$5 AND c.actor_id=$3 AND ch.visit_id=v.id))`,
    [actor.lot, result.visitId, actor.accountId, Object.hasOwn(result,'receiptId'), result.receiptId]);
  if (!found.rowCount) deny(409, 'operation_removed_by_restore');
  return result;
}

module.exports = { admissionOperations, authorize, collectionShift, postCollection, recoverMovement };
