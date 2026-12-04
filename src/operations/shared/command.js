const { digest, deny, lockLot, session, transaction } = require('../auth/auth');

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function requireRole(actor, roles) {
  if (actor.passwordChangeRequired || !roles.includes(actor.role)) deny(403, 'forbidden');
}

async function runCommand(pool, token, roles, key, command, validate, execute, recover) {
  const initial = await session(pool, token);
  requireRole(initial, roles);
  return transaction(pool, async db => {
    await lockLot(db, initial.lot);
    const { rows: [{ instant }] } = await db.query('SELECT clock_timestamp()::text AS instant');
    const actor = await session(db, token);
    requireRole(actor, roles);
    if (typeof key !== 'string' || !uuid.test(key)) deny(400, 'invalid_request');
    const input = await validate(db);
    const hash = digest(JSON.stringify(input));
    const scope = [actor.lot, actor.accountId, key];
    const { rows: [prior] } = await db.query(
      'SELECT command,payload_digest,result FROM operation_result WHERE tenant_id=$1 AND actor_id=$2 AND request_key=$3',
      scope);
    if (prior) {
      if (prior.command !== command || !hash.equals(prior.payload_digest)) deny(409, 'idempotency_mismatch');
      return recover(db, actor, prior.result);
    }
    const { result, response } = await execute(db, actor, input, instant);
    await db.query(`INSERT INTO operation_result
      (tenant_id,actor_id,request_key,command,payload_digest,result,recorded_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [...scope, command, hash, result, instant]);
    return response;
  });
}

module.exports = { requireRole, runCommand, uuid };
