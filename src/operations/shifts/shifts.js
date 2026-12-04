const { deny, session } = require('../auth/auth');
const { requireRole, runCommand } = require('../shared/command');

const projection = `id AS "shiftId", operator_id AS "operatorId",
  scheduled_start AS "scheduledStart", scheduled_end AS "scheduledEnd",
  opened_at AS "openedAt", closed_at AS "closedAt"`;

function shiftOperations(pool) {
  async function shiftState(token) {
    const actor = await session(pool, token);
    requireRole(actor, ['admin', 'operator']);
    const { rows: [row] } = await pool.query(
      `SELECT ${projection}, scheduled_end <= clock_timestamp() AS expired
       FROM shift WHERE tenant_id=$1 AND closed_at IS NULL`, [actor.lot]);
    if (!row) return { actor, shift: null, blocked: false, canOpen: actor.role === 'operator' };
    const { expired, ...shift } = row;
    const own = shift.operatorId === actor.accountId;
    return { actor, shift: actor.role === 'admin' || own ? shift : null,
      blocked: expired || (!own && actor.role !== 'admin'), canOpen: false };
  }

  async function openShift(token, key) {
    return runCommand(pool, token, ['operator'], key, 'openShift', () => ({}),
      async (db, actor, _input, instant) => {
        const { rows: [open] } = await db.query(
          `SELECT operator_id, scheduled_end <= $2::timestamptz AS expired
           FROM shift WHERE tenant_id=$1 AND closed_at IS NULL`, [actor.lot, instant]);
        if (open) deny(409, open.expired || open.operator_id !== actor.accountId
          ? 'unresolved_shift' : 'shift_already_open');
        const { rows: [shift] } = await db.query(
          `WITH local_time AS (
             SELECT $3::timestamptz AT TIME ZONE 'America/Managua' AS stamp
           ), bounds AS (
             SELECT CASE WHEN stamp::time < time '05:00' THEN stamp::date - interval '5 hours'
                         WHEN stamp::time < time '19:00' THEN stamp::date + interval '5 hours'
                         ELSE stamp::date + interval '19 hours' END AS start_at,
                    CASE WHEN stamp::time < time '05:00' THEN stamp::date + interval '5 hours'
                         WHEN stamp::time < time '19:00' THEN stamp::date + interval '19 hours'
                         ELSE stamp::date + interval '29 hours' END AS end_at
             FROM local_time
           )
           INSERT INTO shift (tenant_id,operator_id,scheduled_start,scheduled_end,opened_at)
           SELECT $1,$2,start_at AT TIME ZONE 'America/Managua',
             end_at AT TIME ZONE 'America/Managua',$3::timestamptz FROM bounds
           RETURNING ${projection}`, [actor.lot, actor.accountId, instant]);
        return { result: { shiftId: shift.shiftId }, response: shift };
      },
      async (db, actor, { shiftId }) => {
        const { rows: [shift] } = await db.query(
          `SELECT ${projection} FROM shift WHERE tenant_id=$1 AND operator_id=$2 AND id=$3`,
          [actor.lot, actor.accountId, shiftId]);
        if (!shift) deny(409, 'operation_removed_by_restore');
        return { ...shift, closedAt: null };
      });
  }

  return { shiftState, openShift };
}

module.exports = { shiftOperations, projection };
