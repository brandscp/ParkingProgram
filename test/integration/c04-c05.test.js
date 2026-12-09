// Exercise the paid-entry contract and recovery through HTTPS and durable PostgreSQL.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync, readdirSync } = require('node:fs');
const https = require('node:https');
const { Pool } = require('pg');
const { loadConfig } = require('../../src/config');
const { createApp } = require('../../src/app');
const { admissionTerms } = require('../../src/operations/admissions/admission-terms');
const { seedLots } = require('../../db/fixtures/c02');

test('C04 paid entry and C05 recovery over HTTPS', async t => {
  const { database, tls } = loadConfig();
  const schema = 'payments_' + randomUUID().replaceAll('-', '');
  const root = new Pool(database);
  await root.query('CREATE SCHEMA ' + schema);
  const pool = new Pool({ ...database, options: '-c search_path=' + schema });
  let server, replacement, origin, dropKey;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    if (replacement?.connected) {
      const exited = once(replacement, 'exit');
      replacement.disconnect();
      await exited;
    }
    await pool.end();
    await root.query('DROP SCHEMA ' + schema + ' CASCADE');
    await root.end();
  });
  for (const migration of readdirSync('db/migrations').filter(file => file.endsWith('.sql')).sort()) {
    await pool.query(readFileSync('db/migrations/' + migration, 'utf8'));
  }
  const password = randomUUID();
  const ids = await seedLots(pool, password);
  const { rows: [{ tenant_id: lot }] } = await pool.query('SELECT tenant_id FROM account WHERE id=$1', [ids.operatora]);

  async function start() {
    const origins = [];
    const app = createApp(pool, origins);
    server = https.createServer(tls, (req, res) => {
      if (dropKey && req.headers['idempotency-key'] === dropKey && req.url === '/api/daily-admissions') {
        const end = res.end.bind(res);
        res.end = (...args) => {
          if (res.statusCode !== 201) return end(...args);
          dropKey = null;
          res.destroy();
          return res;
        };
      }
      app(req, res);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'https://127.0.0.1:' + server.address().port;
    origins.push(origin);
  }

  async function restartInNewProcess() {
    await new Promise(resolve => server.close(resolve));
    const script = `
      const https = require('node:https');
      const { Pool } = require('pg');
      const { loadConfig } = require('./src/config');
      const { createApp } = require('./src/app');
      const { database, tls } = loadConfig();
      const pool = new Pool({ ...database, options: '-c search_path=' + process.argv[1] });
      const origins = [];
      const server = https.createServer(tls, createApp(pool, origins));
      server.listen(0, '127.0.0.1', () => {
        origins.push('https://127.0.0.1:' + server.address().port);
        process.send(origins[0]);
      });
      process.on('disconnect', () => server.close(() => pool.end()));
    `;
    replacement = spawn(process.execPath, ['-e', script, schema],
      { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    origin = await Promise.race([
      once(replacement, 'message').then(([url]) => url),
      once(replacement, 'exit').then(([code]) => { throw new Error('Replacement app exited: ' + code); })
    ]);
  }

  async function request(path, { actor, body, key, form = false, method = body ? 'POST' : 'GET' } = {}) {
    const headers = { Origin: origin };
    if (actor) Object.assign(headers, { Cookie: actor.cookie, 'X-CSRF-Token': actor.csrfToken });
    if (key) headers['Idempotency-Key'] = key;
    if (body) headers['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json';
    const response = await fetch(origin + path, { method, headers, redirect: 'manual',
      body: body ? (form ? new URLSearchParams(body) : JSON.stringify(body)) : undefined });
    const data = form || !path.startsWith('/api/') ? await response.text() : await response.json();
    return { response, status: response.status, data };
  }

  async function login(login) {
    const result = await request('/api/session', { body: { login, password } });
    assert.equal(result.status, 200);
    return { ...result.data, cookie: result.response.headers.get('set-cookie').split(';')[0] };
  }

  async function vehicle(actor, plate) {
    const result = await request('/api/vehicles', { actor, key: randomUUID(),
      body: { plate, driver: 'Synthetic driver', category: 'sedan', plateStatus: 'plated' } });
    assert.equal(result.status, 200);
    return result.data.vehicleId;
  }

  async function quote(actor, vehicleId) {
    const result = await request('/api/daily-admission-quotes', { actor, body: { vehicleId } });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return result.data;
  }

  const confirm = (actor, key, body) => request('/api/daily-admissions', { actor, body, key });
  const cash = (currency, amount) => ({ method: 'cash', currency, amount });
  const payment = (quote, tender) => ({ vehicleId: quote.vehicleId, quoteToken: quote.quoteToken, tender });

  await start();
  const operator = await login('operatora');
  const admin = await login('admina');
  const foreign = await login('operatorb');
  const vehicleId = await vehicle(operator, 'PAID-1');

  await t.test('tariff boundaries and expiry follow Managua time', async () => {
    for (const [instant, amount, end] of [
      ['2026-12-03T01:00:00-06:00', '80', '2026-12-03T17:00:00.000Z'],
      ['2026-12-03T03:59:59-06:00', '80', '2026-12-03T17:00:00.000Z'],
      ['2026-12-03T04:00:00-06:00', '40', '2026-12-04T10:00:00.000Z'],
      ['2026-12-03T22:59:59-06:00', '40', '2026-12-05T04:59:59.000Z'],
      ['2026-12-03T23:00:00-06:00', '80', '2026-12-04T17:00:00.000Z']
    ]) {
      const terms = await admissionTerms(pool, { lot }, vehicleId, instant);
      assert.equal(terms.amount, amount);
      assert.equal(new Date(terms.endsAt).toISOString(), end);
    }
  });

  let originalQuote, input, key, receiptId;
  await t.test('quote and preview are read-only, stale terms require confirmation and mixed payment reconciles', async () => {
    const before = await quote(operator, vehicleId);
    assert.equal((await request('/api/daily-admission-quotes', { actor: foreign, body: { vehicleId } })).status, 404);
    await pool.query('UPDATE settings SET rate=36.5 WHERE tenant_id=$1', [lot]);
    const stale = await confirm(operator, randomUUID(), payment(before, [cash('NIO', before.amountDueNio)]));
    assert.equal(stale.status, 409);
    assert.equal(stale.data.code, 'quote_changed');
    originalQuote = stale.data.revisedQuote;
    assert.equal(originalQuote.nioPerUsd, '36.5');
    const tender = [cash('USD', '1'), { method: 'transfer', currency: 'NIO',
      amount: String(Number(originalQuote.amountDueNio) - 36), bank: 'BAC' }];
    input = payment(originalQuote, tender);
    for (const [items, outstanding, change] of [[tender, '0', '1'], [[cash('NIO', '1')],
      String(Number(originalQuote.amountDueNio) - 1), '0']]) {
      const result = await request('/api/payments/change-preview', { actor: operator,
        body: { quoteToken: originalQuote.quoteToken, tender: items } });
      assert.equal(result.status, 200, JSON.stringify(result.data));
      assert.equal(result.data.outstandingNio, outstanding);
      assert.equal(result.data.changeNio, change);
    }
    const insufficient = await confirm(operator, randomUUID(), payment(originalQuote, [cash('NIO', '1')]));
    assert.deepEqual([insufficient.status, insufficient.data.code], [422, 'invalid_tender']);
    const copiedQuote = await confirm(admin, randomUUID(), input);
    assert.equal(copiedQuote.status, 400);
    assert.equal((await pool.query('SELECT count(*) FROM collection')).rows[0].count, '0');
    assert.equal((await pool.query('SELECT count(*) FROM visit')).rows[0].count, '0');
  });

  await t.test('an expired operator shift rejects a new payment without financial effects', async () => {
    await pool.query("UPDATE shift SET scheduled_start=now()-interval '9 hours', scheduled_end=now()-interval '1 hour' WHERE tenant_id=$1", [lot]);
    const denied = await confirm(operator, randomUUID(), input);
    assert.deepEqual([denied.status, denied.data.code], [409, 'shift_required']);
    assert.equal((await pool.query('SELECT count(*) FROM collection')).rows[0].count, '0');
    await pool.query("UPDATE shift SET scheduled_end=now()+interval '8 hours' WHERE tenant_id=$1", [lot]);
  });

  await t.test('operation status returns the registered vehicle only to its original actor', async () => {
    const key = randomUUID();
    const registered = await request('/api/vehicles', { actor: operator, key,
      body: { plate: 'STATUS', driver: 'Synthetic driver', category: 'sedan', plateStatus: 'plated' } });
    const path = '/api/operations/' + key;
    const lookup = await request(path, { actor: operator });
    assert.equal(lookup.data.operationId, 'registerVehicle');
    assert.deepEqual(lookup.data.resources, [{ kind: 'vehicle', id: registered.data.vehicleId }]);
    assert.equal((await request(path, { actor: foreign })).status, 404);
    assert.equal((await request(path, { actor: admin })).status, 404);
  });

  await t.test('drop the response after commit, restart the app, then recover and replay the original receipt', async () => {
    key = randomUUID();
    assert.equal((await request('/api/operations/' + key, { actor: operator })).status, 404);
    dropKey = key;
    await assert.rejects(confirm(operator, key, input));
    assert.equal(dropKey, null);
    await restartInNewProcess();
    await pool.query('UPDATE settings SET rate=37 WHERE tenant_id=$1', [lot]);
    await pool.query('UPDATE shift SET closed_at=clock_timestamp(),closed_by=operator_id WHERE tenant_id=$1', [lot]);

    const lookup = await request('/api/operations/' + key, { actor: operator });
    assert.equal(lookup.status, 200);
    assert.equal((await request('/api/operations/' + key, { actor: foreign })).status, 404);
    assert.equal((await request('/api/operations/' + key, { actor: admin })).status, 404);
    const replay = await confirm(operator, key, input);
    assert.equal(replay.status, 200);
    receiptId = replay.data.receiptId;
    assert.deepEqual(lookup.data.resources, [{ kind: 'visit', id: replay.data.visitId }, { kind: 'receipt', id: receiptId }]);
    assert.equal((await confirm(operator, key, { ...input, tender: [cash('NIO', '999')] })).data.code, 'idempotency_mismatch');
    const recorded = await request('/api/receipts/' + receiptId, { actor: operator });
    assert.equal(recorded.status, 200);
    assert.equal(recorded.data.nioPerUsd, '36.5');
    assert.equal(recorded.data.changeNio, '1');
    assert.equal(recorded.data.serviceNio, originalQuote.amountDueNio);
    assert.ok(recorded.data.shiftId);
    assert.equal((await request('/api/receipts/' + receiptId, { actor: admin })).status, 200);
    assert.equal((await request('/api/receipts/' + receiptId, { actor: foreign })).status, 404);
    const html = await request('/receipts/' + receiptId, { actor: operator });
    assert.match(html.data, /Cobro y entrada confirmados/);
    assert.match(html.data, /Cobertura hasta/);
    const receiptLookup = id => '/receipts?' + new URLSearchParams({ receiptId: id });
    const ownLookup = await request(receiptLookup(receiptId), { actor: operator });
    assert.equal(ownLookup.status, 200);
    assert.match(ownLookup.data, /Total pagado/);
    for (const id of [receiptId, randomUUID()]) {
      const unavailable = await request(receiptLookup(id), { actor: foreign });
      assert.equal(unavailable.status, 404);
      assert.match(unavailable.data, /Recibo no disponible/);
    }
    const operationLookup = id => '/receipts?' + new URLSearchParams({ requestId: id });
    const recovered = await request(operationLookup(key), { actor: operator });
    assert.equal(recovered.status, 303);
    const recoveredPath = '/receipts/' + receiptId + '?recuperado=1';
    assert.equal(recovered.response.headers.get('location'), recoveredPath);
    const recoveredPage = await request(recoveredPath, { actor: operator });
    assert.equal(recoveredPage.status, 200);
    assert.match(recoveredPage.data, /Recibo recuperado/);
    assert.doesNotMatch(html.data, /Recibo recuperado/);
    for (const id of [key, randomUUID()]) {
      const unavailable = await request(operationLookup(id), { actor: foreign });
      assert.equal(unavailable.status, 404);
      assert.match(unavailable.data, /Operación no disponible/);
    }
    const { rows: [counts] } = await pool.query(`SELECT (SELECT count(*) FROM visit)::int AS visits,
      (SELECT count(*) FROM collection)::int AS receipts, (SELECT count(*) FROM daily_coverage)::int AS coverage,
      (SELECT count(*) FROM presence)::int AS presence, (SELECT count(*) FROM allocation)::int AS allocations`);
    assert.deepEqual(counts, { visits: 1, receipts: 1, coverage: 1, presence: 1, allocations: 1 });
  });

  await t.test('HTML forms register, quote and issue a receipt for a vehicle without a plate', async () => {
    const registered = await request('/vehicles', { actor: admin, form: true, body: {
      csrfToken: admin.csrfToken, requestId: randomUUID(), driver: 'Conductor ficticio', category: 'sedan',
      plateStatus: 'none', plate: '', cedula: 'TEST-PAID', make: 'Marca', color: 'Azul', description: 'Etiqueta verde'
    } });
    assert.equal(registered.status, 303, registered.data);
    const vehiclePath = registered.response.headers.get('location');
    assert.match(vehiclePath, /^\/vehicles\/[\da-f-]+$/);
    const vehicleId = vehiclePath.split('/').at(-1);
    const fields = html => Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)]
      .map(([, name, value]) => [name, value
        .replaceAll('&#34;', '"').replaceAll('&#39;', "'").replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&')]));
    const selected = await request(vehiclePath, { actor: admin });
    assert.equal(selected.status, 200);
    assert.match(selected.data, /Cotizar entrada/);
    const reviewed = await request('/parking/daily-admissions/quote', { actor: admin, form: true,
      body: { csrfToken: admin.csrfToken, vehicleId } });
    assert.equal(reviewed.status, 200);
    assert.match(reviewed.data, /Sin placa/);
    const quoted = fields(reviewed.data);
    const preview = await request('/payments/change-preview', { actor: admin, form: true,
      body: { csrfToken: admin.csrfToken, vehicleId, quoteToken: quoted.quoteToken, cashNio: '100' } });
    assert.equal(preview.status, 200);
    assert.match(preview.data, /Confirmar cobro y entrada/);
    assert.doesNotMatch(preview.data, /name="cashNio"/);
    const reviewedTender = fields(preview.data).tender;
    const edit = await request('/payments/edit-tender', { actor: admin, form: true,
      body: { csrfToken: admin.csrfToken, vehicleId, tender: reviewedTender } });
    assert.equal(edit.status, 200);
    assert.match(edit.data, /name="cashNio"[^>]+value="100"/);
    assert.doesNotMatch(edit.data, /id="confirm-admission"/);
    const confirmed = await request('/parking/daily-admissions', { actor: admin, form: true, body: fields(preview.data) });
    assert.equal(confirmed.status, 303, confirmed.data);
    const location = confirmed.response.headers.get('location');
    const receipt = await request('/api' + location, { actor: admin });
    assert.equal(receipt.status, 200);
    assert.equal(receipt.data.shiftId, null);
    const html = await request(location, { actor: admin });
    assert.equal(html.status, 200);
    assert.match(html.data, /<dt class="meta">Placa<\/dt><dd>Sin placa<\/dd>/);
    assert.equal((await request('/api' + location, { actor: operator })).status, 404);
  });

  await t.test('operator needs an open shift, and concurrent admin confirmations collect once', async () => {
    const waiting = await vehicle(operator, 'PAID-RACE');
    const opQuote = await quote(operator, waiting);
    const missing = await confirm(operator, randomUUID(), payment(opQuote, [cash('NIO', opQuote.amountDueNio)]));
    assert.deepEqual([missing.status, missing.data.code], [409, 'shift_required']);
    const adminQuote = await quote(admin, waiting);
    const body = payment(adminQuote, [cash('NIO', adminQuote.amountDueNio)]);
    const results = await Promise.all([confirm(admin, randomUUID(), body), confirm(admin, randomUUID(), body)]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    assert.equal(results.find(result => result.status === 409).data.code, 'admission_ineligible');
  });
});
