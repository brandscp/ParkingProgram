const { deny } = require('../auth/auth');
const { runCommand, requireRole } = require('../shared/command');
const { authorize } = require('../admissions/admissions');
const { identifier } = require('../movements/movements');
const { projection } = require('../shifts/shifts');

async function summary(db, actor, id, mode = 'read', instant = null) {
  const { rows: [row] } = await db.query(`
    WITH receipts AS (SELECT * FROM collection WHERE tenant_id=$1 AND shift_id=$2),
    components AS (
      SELECT sum(t.amount) FILTER (WHERE method='cash' AND currency='NIO') AS cash_nio,
        sum(t.amount) FILTER (WHERE method='cash' AND currency='USD') AS cash_usd,
        sum(t.amount) FILTER (WHERE method='transfer' AND currency='NIO') AS transfer_nio,
        sum(t.amount) FILTER (WHERE method='transfer' AND currency='USD') AS transfer_usd
      FROM receipts c JOIN tender t ON (t.tenant_id,t.collection_id)=(c.tenant_id,c.id)
    )
    SELECT sh.*, trim_scale(coalesce(f.cash_nio,t.cash_nio,0))::text AS "cashNio",
      trim_scale(coalesce(f.cash_usd,t.cash_usd,0))::text AS "cashUsd",
      trim_scale(coalesce(f.transfer_nio,t.transfer_nio,0))::text AS "transferNio",
      trim_scale(coalesce(f.transfer_usd,t.transfer_usd,0))::text AS "transferUsd",
      coalesce(f.change_nio,(SELECT sum(change_nio) FROM receipts),0)::text AS "changeNio",
      coalesce(f.fund,s.change_fund)::text AS "fundNio",
      coalesce((SELECT sum(service_nio) FROM receipts),0)::text AS "originalServiceNio",
      coalesce((SELECT sum(a.delta_nio) FROM receipts c
        JOIN correction r ON (r.tenant_id,r.collection_id)=(c.tenant_id,c.id)
        JOIN adjustment a ON (a.tenant_id,a.correction_id)=(r.tenant_id,r.id)),0)::text AS "adjustmentNio"
    FROM (SELECT ${projection},closed_by,resolution_reason,scheduled_end <= coalesce($5::timestamptz,clock_timestamp()) AS expired
      FROM shift WHERE tenant_id=$1 AND id=$2 AND ($3::boolean OR operator_id=$4)) sh
    CROSS JOIN components t LEFT JOIN shift_close f ON f.tenant_id=$1 AND f.shift_id=$2
    LEFT JOIN settings s ON s.tenant_id=$1`,[actor.lot,id,actor.role==='admin',actor.accountId,instant]);
  if (!row) deny(404,'not_found');
  const { closed_by, resolution_reason, expired, cashNio,cashUsd,transferNio,transferUsd,changeNio,fundNio,
    originalServiceNio,adjustmentNio,...shift } = row;
  if (mode === 'read' && actor.role === 'operator' && (shift.closedAt || expired)) deny(404,'not_found');
  if (mode === 'close' && shift.closedAt) deny(409,'shift_closed');
  if (mode === 'close' && expired && actor.role === 'operator') deny(409,'unresolved_shift');
  if (mode === 'recover' && closed_by !== actor.accountId) deny(409,'operation_removed_by_restore');
  if (fundNio === null) deny(503,'service_unavailable');
  const totals = { cashNio,cashUsd,transferNio,transferUsd,changeNio,fundNio };
  return { resolution:resolution_reason ? { actorId:closed_by, reason:resolution_reason } : null, shift,totals,originalServiceNio,adjustmentNio,
    netServiceNio: String(BigInt(originalServiceNio)+BigInt(adjustmentNio)) };
}

function validDate(value) {
  return typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}

function reportOperations(pool) {
  async function list(token) {
    const actor = await authorize(pool,token);
    requireRole(actor,['admin']);
    const { rows: shifts } = await pool.query(`SELECT ${projection} FROM shift WHERE tenant_id=$1
      ORDER BY opened_at DESC,id`,[actor.lot]);
    return { actor, shifts };
  }

  async function review(token,id) {
    const actor = await authorize(pool,token);
    const { resolution,...data } = await summary(pool,actor,identifier(id));
    return { actor, resolution, data };
  }

  async function close(token,key,id,resolve,reason) {
    return runCommand(pool,token,[resolve ? 'admin' : 'operator'],key,
      resolve ? 'resolveShift' : 'closeOwnShift', () => {
        if (resolve && (typeof reason !== 'string' || !reason.trim() || reason.includes('\0')))
          deny(422,'reason_required');
        return { id: identifier(id), reason: resolve ? reason.trim() : null };
      }, async (db,actor,input,instant) => {
        const { totals } = await summary(db,actor,input.id,'close',instant);
        const { rows: [shift] } = await db.query(`UPDATE shift SET closed_at=$3,closed_by=$4,resolution_reason=$5
          WHERE tenant_id=$1 AND id=$2 RETURNING ${projection}`,
          [actor.lot,input.id,instant,actor.accountId,input.reason]);
        await db.query(`INSERT INTO shift_close
          (tenant_id,shift_id,cash_nio,cash_usd,transfer_nio,transfer_usd,change_nio,fund)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [actor.lot,input.id,totals.cashNio,totals.cashUsd,totals.transferNio,totals.transferUsd,totals.changeNio,totals.fundNio]);
        return { result: { shiftId:input.id }, response:{ shift,totals } };
      }, async (db,actor,result) => {
        const { shift,totals } = await summary(db,actor,result.shiftId,'recover');
        return { shift,totals };
      });
  }

  async function revenue(token,from,until) {
    const actor = await authorize(pool,token);
    requireRole(actor,['admin']);
    const first = validDate(from) ? from : null;
    const last = validDate(until) ? until : null;
    let error;
    if (from !== undefined && !first) {
      error = { field:'from', message:'Seleccione una fecha de inicio válida.' };
    } else if (until !== undefined && !last) {
      error = { field:'until', message:'Seleccione una fecha final válida.' };
    } else if (first && last && first > last) {
      error = { field:'until', message:'La fecha final debe ser igual o posterior a la fecha de inicio.' };
    }
    if (error) return { actor, filters:{ from:first ?? '', until:last ?? '' }, data:null, error };

    const { rows: [row] } = await pool.query(`
      WITH today AS (SELECT (now() AT TIME ZONE 'America/Managua')::date AS day),
      days AS (SELECT coalesce($2::date,$3::date,day) AS first_day,
        coalesce($3::date,$2::date,day) AS last_day FROM today),
      bounds AS (SELECT tstzrange(first_day::timestamp AT TIME ZONE 'America/Managua',
        (last_day+1)::timestamp AT TIME ZONE 'America/Managua') AS span FROM days),
      receipts AS (SELECT * FROM collection,bounds WHERE tenant_id=$1 AND span @> recorded_at),
      refunds AS (SELECT * FROM refund,bounds WHERE tenant_id=$1 AND span @> recorded_at),
      periods AS (SELECT subscription_id,unnest(range_agg(tstzrange(starts_at,ends_at))) AS span
        FROM subscription_period WHERE tenant_id=$1 GROUP BY subscription_id),
      alerts AS (SELECT subscription_id,max(upper(span)) AS expiry FROM periods
        WHERE lower(span)<=now() GROUP BY subscription_id)
      SELECT to_char(first_day,'YYYY-MM-DD') AS "from", to_char(last_day,'YYYY-MM-DD') AS "until",
        (SELECT count(DISTINCT vehicle_id)::int FROM visit,bounds WHERE tenant_id=$1 AND span @> entered_at) AS "uniqueVehicles",
        coalesce((SELECT sum(service_nio) FROM receipts),0)::text AS "collectionsNio",
        coalesce((SELECT sum(service_nio) FROM receipts WHERE shift_id IS NULL),0)::text AS "administratorCollectionsNio",
        coalesce((SELECT sum(delta_nio) FROM adjustment,bounds WHERE tenant_id=$1 AND span @> recorded_at),0)::text AS "adjustmentsNio",
        trim_scale(coalesce((SELECT sum(amount) FROM refunds WHERE currency='NIO'),0))::text AS "refundsNio",
        trim_scale(coalesce((SELECT sum(amount) FROM refunds WHERE currency='USD'),0))::text AS "refundsUsd",
        coalesce((SELECT jsonb_agg(jsonb_build_object('subscriptionId',subscription_id,'expiresAt',expiry,
          'status',CASE WHEN expiry<=now() THEN 'expired' ELSE 'expiring' END) ORDER BY expiry,subscription_id)
        FROM alerts WHERE expiry<=now()+interval '72 hours'),'[]') AS "expiringOrExpired"
      FROM days`,
      [actor.lot,first,last]);
    const { from:effectiveFrom, until:effectiveUntil, ...data } = row;
    return {
      actor,
      filters:{ from:effectiveFrom, until:effectiveUntil },
      data:{ ...data, netNio:String(BigInt(data.collectionsNio)+BigInt(data.adjustmentsNio)) }
    };
  }
  return { list,review,close,revenue };
}

module.exports = { reportOperations };
