// Seed fictional accounts and open shifts for the two-lot C02 demonstration.
const { Pool } = require('pg');
const { randomUUID } = require('node:crypto');
const argon2 = require('argon2');
const { loadConfig } = require('../../src/config');

async function seedLots(pool, password) {
  const hash = await argon2.hash(password);
  const ids = {};
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('LOCK TABLE tenant IN SHARE ROW EXCLUSIVE MODE');
    if ((await db.query('SELECT 1 FROM tenant LIMIT 1')).rowCount) {
      throw new Error('Use an empty disposable database for this fixture.');
    }
    for (const name of ['A', 'B']) {
      const lot = randomUUID();
      await db.query('INSERT INTO tenant VALUES ($1,$2)', [lot, 'Lot ' + name]);
      for (const kind of ['admin', 'operator', 'inactive']) {
        const login = kind + name.toLowerCase();
        const id = ids[login] = randomUUID();
        await db.query('INSERT INTO account (tenant_id,id,login,password_hash,role,active) VALUES ($1,$2,$3,$4,$5,$6)',
          [lot, id, login, hash, kind === 'admin' ? kind : 'operator', kind !== 'inactive']);
        if (kind === 'operator') {
          await db.query(`INSERT INTO shift (tenant_id,operator_id,scheduled_start,scheduled_end,opened_at)
            VALUES ($1,$2,now(),now()+interval '8 hours',now())`, [lot, id]);
        }
      }
      const administrator = ids['admin' + name.toLowerCase()];
      await db.query('INSERT INTO settings (tenant_id,changed_by,changed_at) VALUES ($1,$2,now())',
        [lot, administrator]);
      await db.query(`INSERT INTO tariff (tenant_id,category_code,daily,weekly,changed_by,changed_at)
        SELECT $1,category,daily,weekly,$2,now() FROM (VALUES
          ('moto',30,210),('sedan',40,280),('camioneta',60,420),('liviano',100,700),('grande',150,1050)
        ) AS prices(category,daily,weekly)`, [lot, administrator]);
    }
    await db.query('COMMIT');
    return ids;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function main() {
  const { database } = loadConfig();
  const password = process.env.C02_TEST_PASSWORD;
  if (database.database !== 'parkingprogram_c02_test' || !password || Array.from(password).length < 15) {
    throw new Error('Use parkingprogram_c02_test and set a synthetic C02_TEST_PASSWORD of at least 15 characters.');
  }
  const pool = new Pool(database);
  try {
    await seedLots(pool, password);
    console.log('Created synthetic lots and accounts.');
  } finally {
    await pool.end();
  }
}

if (require.main === module) main().catch(() => {
  console.error('Fixture setup failed. Check the disposable database, migrations and fixture settings.');
  process.exitCode = 1;
});
module.exports = { seedLots };
