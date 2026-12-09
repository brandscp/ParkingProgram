const { test } = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { Pool } = require('pg');
const { seedLots } = require('../../db/fixtures/c02');
const { loadConfig } = require('../../src/config');
const { createApp } = require('../../src/app');

test('C03 over HTTPS with two isolated lots', async t => {
  const { database, tls } = loadConfig();
  const schema = 'c03_' + randomUUID().replaceAll('-', '');
  const admin = new Pool(database);
  await admin.query('CREATE SCHEMA ' + schema);
  const pool = new Pool({ ...database, options: '-c search_path=' + schema });
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  });
  for (const name of fs.readdirSync('db/migrations').filter(n => n.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync('db/migrations/' + name, 'utf8'));
  }
  const password = randomUUID();
  const ids = await seedLots(pool, password);
  await pool.query('DELETE FROM shift');
  const origins = [];
  server = https.createServer(tls, createApp(pool, origins));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'https://127.0.0.1:' + server.address().port;
  origins.push(origin);

  async function send(method, path, status, actor, body, headers = {}) {
    const form = !path.startsWith('/api/');
    const response = await fetch(origin + path, {
      method, redirect: 'manual', headers: {
        Origin: origin, Cookie: actor?.cookie || '', 'X-CSRF-Token': actor?.csrfToken || '',
        'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...headers
      },
      body: body === undefined ? undefined : form ? new URLSearchParams(body) : JSON.stringify(body)
    });
    assert.equal(response.status, status, method + ' ' + path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return { response, data: form ? await response.text() : await response.json() };
  }

  async function login(login, credential = password) {
    const { response, data } = await send('POST', '/api/session', 200, null, { login, password: credential });
    return { ...data, cookie: response.headers.get('set-cookie').split(';')[0] };
  }

  const op = await login('operatora');
  const other = await login('operatorb');
  const administrator = await login('admina');
  const shifts = '/api/shifts';
  const current = shifts + '/current';
  const vehicles = '/api/vehicles';
  const plated = { driver: 'Conductor <prueba>', category: 'sedan', plateStatus: 'plated', plate: ' ab 123-x ' };
  const unplated = { driver: 'Persona ficticia', category: 'moto', plateStatus: 'none',
    cedula: 'TEST-100', make: 'Marca', color: 'Azul', description: 'Etiqueta verde' };
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const shiftKey = key();
  const plateKey = key();
  const open = (actor, status, headers = key()) => send('POST', shifts, status, actor, undefined, headers);
  const register = (details, status = 200, actor = op, headers = key()) =>
    send('POST', vehicles, status, actor, details, headers);
  const search = (term, status = 200, actor = op) =>
    send('GET', vehicles + '?search=' + encodeURIComponent(term), status, actor);
  let shift, car, bike, pending;

  await t.test('1. Current shift is initially null', async () => {
    assert.equal((await send('GET', current, 200, op)).data, null);
    const { data } = await send('GET', '/shifts/current', 200, op);
    assert.match(data, /Apertura de turno/);
    assert.match(data, /<form method="post" action="\/shifts">[\s\S]*Abrir turno<\/button>/);
    assert.match(data, /class="button secondary" href="\/vehicles"/);
    assert.match(data, /class="button secondary" href="\/receipts"/);
  });
  await t.test('2. Open a shift at server time with Managua schedule', async () => {
    const before = Date.now();
    shift = (await open(op, 200, shiftKey)).data;
    assert.equal(shift.operatorId, ids.operatora);
    assert.equal(shift.closedAt, null);
    const instant = Date.parse(shift.openedAt);
    assert.ok(instant >= before - 1000 && instant <= Date.now() + 1000);
    assert.ok(Date.parse(shift.scheduledStart) <= instant && instant < Date.parse(shift.scheduledEnd));
    const hour = timestamp => new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Managua', hour: '2-digit', hourCycle: 'h23'
    }).format(new Date(timestamp));
    assert.ok(['05-19', '19-05'].includes(hour(shift.scheduledStart) + '-' + hour(shift.scheduledEnd)));
    for (const actor of [op, administrator, await login('operatora')]) {
      assert.deepEqual((await send('GET', current, 200, actor)).data, shift);
    }
    const { data } = await send('GET', '/shifts/current', 200, op);
    assert.ok(data.includes('/shifts/' + shift.shiftId + '/summary'));
    assert.doesNotMatch(data, /Cierre pendiente/);
  });
  await t.test('3. Duplicate opening conflicts and a replay succeeds', async () => {
    assert.equal((await open(op, 409)).data.code, 'shift_already_open');
    assert.deepEqual((await open(op, 200, shiftKey)).data, shift);
  });
  await t.test('4. Previous unresolved shift requires administrator action', async () => {
    await pool.query("UPDATE shift SET scheduled_start=now()-interval '2 days', scheduled_end=now()-interval '1 day' WHERE id=$1",
      [shift.shiftId]);
    assert.equal((await open(op, 409)).data.code, 'unresolved_shift');
    const { data } = await send('GET', '/shifts/current', 200, op);
    assert.match(data, /Solicite al administrador que resuelva el turno anterior/);
    assert.match(data, /Apertura registrada/);
    assert.doesNotMatch(data, /Revisar y cerrar turno/);
    const alternate = randomUUID();
    await pool.query(`INSERT INTO account (tenant_id,id,login,password_hash,role,active)
      SELECT tenant_id,$2,'alternatea',password_hash,role,active FROM account WHERE id=$1`, [ids.operatora, alternate]);
    const substitute = await login('alternatea');
    assert.equal((await send('GET', current, 200, substitute)).data, null);
    const { data: substitutePage } = await send('GET', '/shifts/current', 200, substitute);
    assert.match(substitutePage, /Cierre pendiente/);
    assert.doesNotMatch(substitutePage, /Apertura registrada|Revisar y cerrar turno/);
    assert.equal((await open(substitute, 409)).data.code, 'unresolved_shift');
  });
  await t.test('8. Register a plated vehicle', async () => {
    car = (await register(plated, 200, op, plateKey)).data;
    assert.match(car.vehicleId, /^[0-9a-f-]{36}$/);
  });
  await t.test('9. Register an unplated vehicle', async () => {
    bike = (await register(unplated)).data;
    assert.notEqual(bike.vehicleId, car.vehicleId);
  });
  await t.test('10. Register pending plate, sharing cédula without merging', async () => {
    pending = (await register({ ...unplated, plateStatus: 'pending', color: 'Rojo' })).data;
    assert.notEqual(pending.vehicleId, bike.vehicleId);
  });
  await t.test('5. Search partial plate or cédula and select explicitly', async () => {
    assert.equal((await search('ab 1')).data[0].vehicleId, car.vehicleId);
    const matches = (await search('test-10')).data;
    assert.deepEqual(new Set(matches.map(item => item.vehicleId)), new Set([bike.vehicleId, pending.vehicleId]));
    const { data } = await send('GET', '/vehicles?search=ab', 200, op);
    assert.ok(data.includes('/vehicles/' + car.vehicleId));
    assert.match(data, /&lt;prueba&gt;/);
    assert.doesNotMatch(data, /Conductor <prueba>/);
  });
  await t.test('6. Missing and literal wildcard searches return no matches', async () => {
    for (const term of ['not-present', '%', '_']) assert.deepEqual((await search(term)).data, []);
    const literal = { ...plated, plate: "L'7%_", driver: "O'Riley; referencia 100%" };
    const record = (await register(literal)).data;
    assert.deepEqual((await search("'7%_")).data, [{ ...record, details: literal }]);
    assert.deepEqual((await search("'7%_", 200, other)).data, []);
    assert.deepEqual((await send('GET', vehicles + '/' + record.vehicleId, 200, op)).data.details, literal);
    assert.equal((await send('GET', vehicles + '/' + encodeURIComponent("'7%_"), 400, op)).data.code, 'invalid_request');
  });
  await t.test('7. Empty search never lists vehicles', async () => {
    await send('GET', vehicles, 400, op);
    await search(' ', 400);
    const { data } = await send('GET', '/vehicles', 200, op);
    assert.doesNotMatch(data, /No se encontraron vehículos|Conductor/);
  });
  await t.test('11. Invalid and incomplete input', async () => {
    const vehicleCount = async () => (await pool.query('SELECT count(*) FROM vehicle')).rows[0].count;
    const before = await vehicleCount();
    await register({ ...plated, category: 'unknown' }, 422);
    await register({ ...plated, plate: '   ' }, 422);
    await register({ ...unplated, make: undefined }, 422);
    await register({ ...unplated, plate: 'ABC' }, 422);
    await register({ ...plated, tenantId: randomUUID() }, 400);
    await register(plated, 400, op, {});
    await send('GET', vehicles + '/invalid', 400, op);
    assert.equal(await vehicleCount(), before);
  });
  await t.test('12. Duplicate plates and changed idempotency payloads conflict', async () => {
    assert.equal((await register({ ...plated, plate: 'AB123-X' }, 409)).data.code, 'duplicate_plate');
    assert.deepEqual((await register({ ...plated, plate: 'AB123-X' }, 200, op, plateKey)).data, car);
    assert.equal((await register({ ...plated, driver: 'Otro' }, 409, op, plateKey)).data.code, 'idempotency_mismatch');
  });
  await t.test('13. Authentication is required for reads and writes', async () => {
    for (const path of [current, vehicles + '?search=ab', vehicles + '/' + car.vehicleId]) {
      await send('GET', path, 401);
    }
    await open(null, 401);
    await register(plated, 401, null);
  });
  await t.test('14. Role, restricted session, Origin and CSRF enforcement', async () => {
    await open(administrator, 403);
    await register(plated, 403, op, { ...key(), Origin: 'null' });
    await register(plated, 403, op, { ...key(), 'X-CSRF-Token': '' });
    const unsupported = await register(plated, 415, op, { ...key(), 'Content-Type': 'text/plain' });
    assert.equal(unsupported.data.code, 'unsupported_media_type');
    const reset = await send('POST', '/api/operators/' + ids.operatora + '/password-resets',
      200, administrator, { identityConfirmed: true }, key());
    const restricted = await login('operatora', reset.data.temporaryPassword);
    for (const path of [current, vehicles + '?search=ab', vehicles + '/' + car.vehicleId, '/vehicles/register']) {
      await send('GET', path, 403, restricted);
    }
    await register(plated, 403, restricted, plateKey);
    await open(restricted, 403, shiftKey);
  });
  await t.test('15. Cross-lot isolation and same plate in separate lots', async () => {
    assert.equal((await send('GET', current, 200, other)).data, null);
    assert.deepEqual((await search('AB123', 200, other)).data, []);
    const missing = await send('GET', vehicles + '/' + randomUUID(), 404, other);
    assert.deepEqual((await send('GET', vehicles + '/' + car.vehicleId, 404, other)).data, missing.data);
    assert.notEqual((await register(plated, 200, other)).data.vehicleId, car.vehicleId);
  });
  await t.test('16. Stable ID, ETag and HTML form handoff', async () => {
    const { data, response } = await send('GET', vehicles + '/' + car.vehicleId, 200, administrator);
    assert.deepEqual(data, { vehicleId: car.vehicleId,
      details: { ...plated, plate: 'AB123-X' } });
    assert.match(response.headers.get('etag'), /^"[a-f0-9]{64}"$/);
    const page = await send('GET', '/vehicles/register', 200, administrator);
    assert.match(page.data, /name="plate"[^>]*placeholder="Ej\. M 123456"/);
    assert.match(page.data, /Seleccione una categoría/);
    const field = name => page.data.match(new RegExp('name="' + name + '" value="([^"]+)"'))[1];
    const invalid = await send('POST', '/vehicles', 422, administrator, {
      ...unplated, make: '', csrfToken: field('csrfToken'), requestId: field('requestId')
    });
    assert.match(invalid.data, /name="make"[^>]*aria-invalid="true"/);
    assert.match(invalid.data, /name="driver"[^>]*value="Persona ficticia"/);
    const posted = await send('POST', '/vehicles', 303, administrator, {
      ...unplated, description: 'Modelo <ficticio>', csrfToken: field('csrfToken'), requestId: field('requestId')
    });
    const location = posted.response.headers.get('location');
    const selected = await send('GET', location, 200, administrator);
    const persisted = await send('GET', '/api' + location, 200, administrator);
    assert.ok(selected.data.includes(persisted.data.vehicleId));
    assert.match(selected.data, /&lt;ficticio&gt;/);
  });
  await t.test('17. Concurrent commands serialize effects and recover matching retries', async () => {
    const { data: page } = await send('GET', '/shifts/current', 200, other);
    const csrfToken = page.match(/name="csrfToken" value="([^"]+)"/)[1];
    const requestId = page.match(/name="requestId" value="([^"]+)"/)[1];
    const [posted, result] = await Promise.all([
      send('POST', '/shifts', 303, other, { requestId, csrfToken }),
      open(other, 200, { 'Idempotency-Key': requestId })
    ]);
    assert.equal(posted.response.headers.get('location'), '/vehicles');
    const landing = await send('GET', '/vehicles', 200, other);
    assert.match(landing.data, /name="search"[^>]*autofocus/);
    const signedIn = await send('POST', '/login', 303, null, { login: 'operatorb', password });
    assert.equal(signedIn.response.headers.get('location'), '/vehicles');
    assert.deepEqual((await send('GET', current, 200, other)).data, result.data);
    assert.equal((await pool.query('SELECT count(*) FROM shift WHERE operator_id=$1', [ids.operatorb])).rows[0].count, '1');
    const base = { ...plated, plate: 'RACE-1' };
    const attempts = await Promise.all([key(), key()].map(headers =>
      fetch(origin + vehicles, { method: 'POST', headers: {
        Origin: origin, Cookie: other.cookie, 'X-CSRF-Token': other.csrfToken,
        'Content-Type': 'application/json', ...headers
      }, body: JSON.stringify(base) })));
    assert.deepEqual(attempts.map(result => result.status).sort(), [200, 409]);
    const retry = key();
    const copies = await Promise.all([register(unplated, 200, other, retry), register(unplated, 200, other, retry)]);
    assert.deepEqual(copies[0].data, copies[1].data);
  });
  await t.test('HTML and JSON search share a per-account limit', async () => {
    let limited;
    for (let i = 0; i < 61; i++) {
      const response = await fetch(origin + '/api/vehicles?search=unknown', {
        headers: { Cookie: administrator.cookie }
      });
      await response.json();
      if (response.status === 429) { limited = response; break; }
      assert.equal(response.status, 200);
    }
    assert.ok(Number(limited?.headers.get('Retry-After')) > 0);
    await send('GET', '/vehicles?search=unknown', 429, administrator);
    const alternative = await send('GET', '/api/vehicles?search=%75nknown', 429, administrator,
      undefined, { 'X-Forwarded-For': '192.0.2.10' });
    assert.equal(alternative.data.code, 'search_rate_limited');
    assert.ok(Number(alternative.response.headers.get('Retry-After')) > 0);
    await search('unknown', 200, other);
  });
});
