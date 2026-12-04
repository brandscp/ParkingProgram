// Session and operator operations shared by HTML and REST.
const crypto = require('node:crypto');
const argon2 = require('argon2');

class AuthError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
function deny(status, code) { throw new AuthError(status, code); }
const digest = value => crypto.createHash('sha256').update(value).digest();
const secret = () => crypto.randomBytes(32).toString('base64url');
const csrf = token => digest('csrf:' + token).toString('base64url');

// One loopback server owns these counters. Reserve before asynchronous verification.
function attempts() {
  const buckets = new Map();
  const windowMs = 15 * 60 * 1000;
  let sweepAt = 0;
  return async (limits, check) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [key, times] of buckets) {
        if (times.at(-1) <= now - windowMs) buckets.delete(key);
      }
      sweepAt = now + 60000;
    }
    const entries = limits.map(([key, max]) => {
      const times = (buckets.get(key) || []).filter(time => time > now - windowMs);
      if (times.length >= max) deny(429, 'rate_limited');
      return [key, times];
    });
    for (const [key, times] of entries) buckets.set(key, [...times, now]);
    let failed = false;
    try {
      const verified = await check();
      failed = !verified;
      return verified;
    } finally {
      if (!failed) {
        for (const [key] of entries) {
          const times = buckets.get(key);
          const index = times?.indexOf(now) ?? -1;
          if (index >= 0) times.splice(index, 1);
          if (!times?.length) buckets.delete(key);
        }
      }
    }
  };
}

async function transaction(pool, operation) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await operation(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
const lockLot = (db, lot) => db.query('SELECT id FROM tenant WHERE id=$1 FOR UPDATE', [lot]);

async function session(db, token) {
  if (!token) deny(401, 'login_required');
  const { rows } = await db.query(
    `UPDATE app_session s SET last_seen_at=clock_timestamp()
     FROM account a WHERE s.token_hash=$1 AND (a.tenant_id,a.id)=(s.tenant_id,s.account_id)
     AND a.active AND s.expires_at>clock_timestamp()
     AND s.last_seen_at>clock_timestamp()-interval '30 minutes'
     RETURNING a.id AS "accountId",a.tenant_id AS lot,a.login,a.role,
       a.password_change_required AS "passwordChangeRequired"`, [digest(token)]);
  if (!rows.length) deny(401, 'login_required');
  return rows[0];
}

function requireAdmin(actor) {
  if (actor.passwordChangeRequired || actor.role !== 'admin') deny(403, 'forbidden');
}

function authOperations(pool) {
  const limit = attempts();
  let dummy;
  return {
    session: token => session(pool, token),
    async login({ login, password }, address, oldToken) {
      const normalized = login.trim().toLowerCase();
      const { rows: [account] } = await pool.query(
        'SELECT * FROM account WHERE login=$1 AND active', [normalized]);
      dummy ??= argon2.hash(secret());
      const valid = await limit([[JSON.stringify([address, normalized]), 5], [address, 30]], async () => {
        const matches = await argon2.verify(account?.password_hash ?? await dummy, password);
        return Boolean(account && matches);
      });
      if (!valid) deny(401, 'invalid_credentials');
      return transaction(pool, async db => {
        await lockLot(db, account.tenant_id);
        const current = await db.query('SELECT id FROM account WHERE tenant_id=$1 AND id=$2 AND active AND password_hash=$3',
          [account.tenant_id, account.id, account.password_hash]);
        if (!current.rowCount) deny(401, 'invalid_credentials');
        if (oldToken) await db.query('DELETE FROM app_session WHERE token_hash=$1', [digest(oldToken)]);
        const token = secret();
        await db.query(`INSERT INTO app_session VALUES ($1,$2,$3,now(),now(),now()+interval '16 hours')`,
          [account.tenant_id, digest(token), account.id]);
        return { token, actor: await session(db, token) };
      });
    },
    async logout(token) {
      const actor = await session(pool, token);
      await transaction(pool, async db => {
        await lockLot(db, actor.lot);
        await session(db, token);
        await db.query('DELETE FROM app_session WHERE tenant_id=$1 AND token_hash=$2', [actor.lot, digest(token)]);
      });
    },
    async operators(token) {
      const initial = await session(pool, token);
      return transaction(pool, async db => {
        await lockLot(db, initial.lot);
        const actor = await session(db, token);
        requireAdmin(actor);
        return (await db.query(`SELECT id AS "operatorId",login FROM account
          WHERE tenant_id=$1 AND role='operator' AND active ORDER BY login`, [actor.lot])).rows;
      });
    },
    async change(token, { currentPassword, newPassword }) {
      const actor = await session(pool, token);
      return transaction(pool, async db => {
        await lockLot(db, actor.lot);
        await session(db, token);
        const { rows: [account] } = await db.query('SELECT password_hash FROM account WHERE tenant_id=$1 AND id=$2',
          [actor.lot, actor.accountId]);
        if (!await limit([['account:'+actor.lot+':'+actor.accountId, 5]], () => argon2.verify(account.password_hash, currentPassword)))
          deny(422, 'incorrect_current_password');
        const length = Array.from(newPassword).length;
        if (length < 15 || length > 128 || currentPassword === newPassword) deny(422, 'new_password_rejected');
        await replacePassword(db, actor.lot, actor.accountId, newPassword, false);
      });
    },
    async reset(token, id, key) {
      const initial = await session(pool, token);
      return transaction(pool, async db => {
        await lockLot(db, initial.lot);
        const actor = await session(db, token);
        requireAdmin(actor);
        const target = await db.query("SELECT id FROM account WHERE tenant_id=$1 AND id=$2 AND active AND role='operator'", [actor.lot,id]);
        if (!target.rowCount) deny(404, 'not_found');
        const params = [actor.lot, actor.accountId, key];
        const payload = digest(JSON.stringify([id.toLowerCase(), true]));
        const { rows: [prior] } = await db.query('SELECT command,payload_digest FROM operation_result WHERE tenant_id=$1 AND actor_id=$2 AND request_key=$3', params);
        if (prior) {
          if (prior.command !== 'resetOperatorPassword' || !payload.equals(prior.payload_digest)) deny(409,'idempotency_mismatch');
          return { alreadyReset: true };
        }
        const temporaryPassword = secret();
        await replacePassword(db, actor.lot, id, temporaryPassword, true);
        await db.query(`INSERT INTO operation_result (tenant_id,actor_id,request_key,command,payload_digest,result,recorded_at)
          VALUES ($1,$2,$3,'resetOperatorPassword',$4,'{"alreadyReset":true}',clock_timestamp())`, [...params,payload]);
        return { temporaryPassword };
      });
    }
  };
}
async function replacePassword(db, lot, id, password, restricted) {
  await db.query('UPDATE account SET password_hash=$3,password_change_required=$4 WHERE tenant_id=$1 AND id=$2',
    [lot,id,await argon2.hash(password),restricted]);
  await db.query('DELETE FROM app_session WHERE tenant_id=$1 AND account_id=$2', [lot,id]);
}
module.exports = { authOperations, AuthError, csrf, deny, digest, lockLot, session, transaction };
