// Rehearse the real migrations and M3 assertions in isolated temporary schemas.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { loadConfig } = require('../../src/config');

const migrationDir = path.join(__dirname, '../migrations');
const migrations = readdirSync(migrationDir).filter(file => file.endsWith('.sql')).sort();
const historicalFixture = readFileSync(path.join(__dirname, 'm3.sql'), 'utf8');

async function verify(pool, upgrade) {
  const schema = 'rubric_' + randomUUID().replaceAll('-', '');
  const client = await pool.connect();
  let created = false;
  try {
    await client.query('CREATE SCHEMA ' + schema);
    created = true;
    await client.query('SET search_path TO ' + schema);
    let existingTenant;
    for (const file of migrations) {
      if (upgrade && file.startsWith('004_')) {
        const { rows: [tenant] } = await client.query('INSERT INTO tenant(name) VALUES ($1) RETURNING id', ['Synthetic upgrade']);
        existingTenant = tenant.id;
      }
      await client.query(readFileSync(path.join(migrationDir, file), 'utf8'));
    }
    if (existingTenant) {
      const { rows: [tenant] } = await client.query(
        'SELECT name, length(admission_quote_key) AS length FROM tenant WHERE id=$1', [existingTenant]);
      assert.deepEqual(tenant, { name: 'Synthetic upgrade', length: 64 });
    }
    const { rows: [index] } = await client.query(
      "SELECT to_regclass('app_session_token_lookup') IS NOT NULL AS present");
    assert.equal(index.present, true);
    const fixture = historicalFixture.replace(/^\\(?:set|echo) .*$/gm, '')
      .replace('SET LOCAL search_path = pg_temp, public;', 'SET LOCAL search_path = pg_temp, ' + schema + ';');
    await client.query(fixture);
    const { rows: [retained] } = await client.query('SELECT count(*)::int AS count FROM tenant');
    assert.equal(retained.count, upgrade ? 1 : 0, 'M3 rolls back its fixture data');
    const { rows: constraints } = await client.query(`
      SELECT contype AS type, count(*)::int AS count FROM pg_constraint
      WHERE connamespace = current_schema()::regnamespace GROUP BY contype ORDER BY contype`);
    console.log(JSON.stringify({ path: upgrade ? '003-to-005' : 'fresh', migrations, m3: 'PASS', constraints }));
    return constraints;
  } finally {
    try {
      if (created) {
        await client.query('ROLLBACK');
        await client.query('DROP SCHEMA ' + schema + ' CASCADE');
      }
    } finally {
      client.release();
    }
  }
}

async function main() {
  const { database } = loadConfig();
  const pool = new Pool(database);
  try {
    const { rows: [version] } = await pool.query('SHOW server_version');
    console.log('PostgreSQL ' + version.server_version);
    assert.deepEqual(await verify(pool, false), await verify(pool, true));
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error('Schema verification failed (' + (error.code ?? error.name) + ').');
  process.exitCode = 1;
});
