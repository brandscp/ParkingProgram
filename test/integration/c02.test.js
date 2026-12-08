// Exercise C02 over HTTPS in a unique PostgreSQL schema removed after the run.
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

test('two-lot session and credential lifecycle', async t => {
  const { database, tls } = loadConfig();
  const schema = 'c02_' + randomUUID().replaceAll('-','');
  const admin = new Pool(database);
  let server;
  await admin.query('CREATE SCHEMA ' + schema);
  const pool = new Pool({ ...database, options: '-c search_path=' + schema });
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  });
  for (const name of fs.readdirSync('db/migrations').filter(n => n.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync('db/migrations/'+name,'utf8'));
  }
  const password = randomUUID();
  const ids = await seedLots(pool,password);
  const origins = [];
  server = https.createServer(tls,createApp(pool,origins));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');

  const origin = 'https://127.0.0.1:' + server.address().port;
  origins.push(origin);
  async function send(method,path,status,body,actor = {},extra = {}) {
    const form = !path.startsWith('/api/');
    const headers = { Origin: origin, Cookie: actor.cookie || '', 'X-CSRF-Token': actor.csrfToken || '',
      'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...extra };
    const response = await fetch(origin+path,{ method, headers, redirect:'manual',
      body: body === undefined ? undefined : form ? new URLSearchParams(body) : JSON.stringify(body) });
    assert.equal(response.status,status,method+' '+path);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
    assert.match(response.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    if (form || status === 204) return { response, text: await response.text() };
    return { response, ...await response.json() };
  }
  async function login(login, credential = password) {
    const actor = await send('POST','/api/session',200,{login,password:credential});
    const cookie = actor.response.headers.get('set-cookie');
    for (const flag of ['Secure','HttpOnly','SameSite=Strict','Path=/']) assert.ok(cookie.includes(flag));
    assert.ok(!cookie.includes('Domain='));
    return { ...actor, cookie:cookie.split(';')[0] };
  }
  const list = '/api/operators';
  const session = '/api/session';
  const pw = '/api/me/password';
  const creds = {login:'admina',password};
  const entry = await send('GET','/',302);
  assert.equal(entry.response.headers.get('location'),'/login');
  const signIn = (await send('GET','/login',200)).text;
  assert.match(signIn,/name="login"[^>]*autofocus/);
  assert.match(signIn,/type="password" name="password"/);
  const untrustedOrigin = await send('POST',session,403,creds,{}, { Origin:'null' });
  for (const name of ['access-control-allow-origin', 'access-control-allow-credentials', 'set-cookie'])
    assert.equal(untrustedOrigin.response.headers.get(name), null);
  await send('POST',session,415,creds,{}, { 'Content-Type':'text/plain' });
  await send('POST',session,400,{...creds,tenant:'B'});
  for (const login of ['inactivea','missing','admina']) {
    assert.equal((await send('POST',session,401,{login,password:'incorrect'})).code,'invalid_credentials');
  }
  const a = await login(' AdminA ');
  const untrusted = 'https://untrusted.example.test';
  const assertNoCorsGrant = response => {
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
  };
  const preflight = await fetch(origin + session, { method: 'OPTIONS', headers: {
    Origin: untrusted, 'Access-Control-Request-Method': 'DELETE',
    'Access-Control-Request-Headers': 'X-CSRF-Token'
  } });
  assert.equal(preflight.status, 200);
  assertNoCorsGrant(preflight);
  const credentialedRead = await fetch(origin + list, { headers: { Origin: untrusted, Cookie: a.cookie } });
  assert.equal(credentialedRead.status, 200);
  assertNoCorsGrant(credentialedRead);
  await credentialedRead.body.cancel();
  const deniedLogout = await send('DELETE', session, 403, undefined, a, { Origin: untrusted });
  assert.equal(deniedLogout.code, 'forbidden');
  assertNoCorsGrant(deniedLogout.response);
  await send('GET', session, 200, undefined, a);
  const literalLogin = await send('POST', session, 401, { login: "O’Riley' %_", password });
  assert.equal(literalLogin.code, 'invalid_credentials');
  assert.equal(literalLogin.response.headers.get('set-cookie'), null);
  const replaced = await login('adminb');
  const rotated = await send('POST',session,200,{ login:'adminb', password },replaced);
  const b = { ...rotated, cookie:rotated.response.headers.get('set-cookie').split(';')[0] };
  assert.notEqual(b.cookie,replaced.cookie);
  await send('GET',session,401,undefined,replaced);
  const operator = await login('operatora');
  const other = await login('operatorb');
  async function listed(actor) {
    const response = await fetch(origin+list,{headers:{Cookie:actor.cookie}});
    assert.equal(response.status,200);
    return (await response.json()).map(item => item.login);
  }
  assert.deepEqual(await listed(a),['operatora']);
  assert.deepEqual(await listed(b),['operatorb']);
  await send('GET',list,401);
  await send('GET',list,403,undefined,operator);
  const reset = id => list+'/'+id+'/password-resets';
  const key = {'Idempotency-Key':randomUUID()};
  const confirmed = {identityConfirmed:true};
  for (const id of [ids.operatorb,randomUUID()]) {
    assert.equal((await send('POST',reset(id),404,confirmed,a,key)).code,'not_found');
  }
  const { rows: [deniedResult] } = await pool.query(
    'SELECT count(*) AS count FROM operation_result WHERE actor_id=$1 AND request_key=$2',
    [ids.admina, key['Idempotency-Key']]);
  assert.equal(deniedResult.count, '0');
  await send('GET',session,200,undefined,other);
  await login('operatorb');
  await send('POST',reset(ids.operatora),403,confirmed,operator,key);
  await send('POST',reset(ids.operatora),403,confirmed,a,{...key,'X-CSRF-Token':''});
  const results = await Promise.all([1,2].map(() => send('POST',reset(ids.operatora),200,confirmed,a,key)));
  const temporary = results.find(r => r.temporaryPassword)?.temporaryPassword;
  assert.ok(temporary && results.some(r => r.alreadyReset));
  await send('GET',session,401,undefined,operator);
  const restricted = await login('operatora',temporary);
  await send('GET',list,403,undefined,restricted);
  await send('GET','/operators',403,undefined,restricted);
  const newPassword = '  una contraseña diferente  ';
  await send('POST',pw,422,{currentPassword:temporary,newPassword:'short'},restricted);
  await send('POST',pw,204,{currentPassword:temporary,newPassword},restricted);
  await send('GET',session,401,undefined,restricted);
  await send('POST',session,401,{login:'operatora',password:temporary});
  const changed = await login('operatora',newPassword);
  await send('DELETE',session,204,undefined,changed);
  await send('DELETE',session,401,undefined,changed);
  for (const field of ['idle','absolute']) {
    const active = await login('operatora',newPassword);
    const sql = field === 'idle' ? "UPDATE app_session SET last_seen_at=now()-interval '31 minutes' WHERE account_id=$1"
      : "UPDATE app_session SET created_at=now()-interval '17 hours',expires_at=now()-interval '1 second' WHERE account_id=$1";
    await pool.query(sql,[ids.operatora]);
    await send('GET',session,401,undefined,active);
  }
  assert.equal((await pool.query('SELECT count(*) FROM shift WHERE closed_at IS NULL')).rows[0].count,'2');
  const page = await send('POST','/login',303,creds);
  assert.equal(page.response.headers.get('location'),'/reports/overview');
  const htmlActor = {cookie:page.response.headers.get('set-cookie').split(';')[0]};
  const accountPage = (await send('GET','/account',200,undefined,htmlActor)).text;
  assert.match(accountPage, /Accesos operativos/);
  assert.match(accountPage, /href="\/operators"/);
  assert.equal(accountPage.match(/action="\/logout"/g)?.length, 1);
  const operatorPage = (await send('GET','/operators',200,undefined,htmlActor)).text;
  const field = name => operatorPage.match(new RegExp('name="'+name+'" value="([^"]+)"'))[1];
  const csrfToken = field('csrfToken');
  const resultPage = await send('POST','/operators/'+ids.operatora+'/password-resets',200,
    {identityConfirmed:'true',requestId:field('requestId'),csrfToken},htmlActor);
  const tempForm = resultPage.text.match(/<code>([^<]+)<\/code>/)[1];
  const pageLogin = await send('POST','/login',303,{login:'operatora',password:tempForm});
  assert.equal(pageLogin.response.headers.get('location'),'/account/password');
  const limited = {cookie:pageLogin.response.headers.get('set-cookie').split(';')[0]};
  const limitedAccount = (await send('GET','/account',200,undefined,limited)).text;
  assert.match(limitedAccount, /Debe cambiar su contraseña para continuar/);
  assert.doesNotMatch(limitedAccount, /Accesos operativos|href="\/operators"/);
  const passwordPage = await send('GET','/account/password',200,undefined,limited);
  const formToken = passwordPage.text.match(/name="csrfToken" value="([^"]+)"/)[1];
  await send('POST','/account/password',303,{currentPassword:tempForm,newPassword,csrfToken:formToken},limited);
  const reportPage = (await send('GET','/reports/revenue',200,undefined,htmlActor)).text;
  const logoutForm = reportPage.match(/<form method="post" action="\/logout">\s*<input type="hidden" name="csrfToken" value="([^"]+)">/);
  assert.ok(logoutForm);
  await send('POST','/logout',303,{csrfToken:logoutForm[1]},htmlActor);
  await send('GET',session,401,undefined,htmlActor);
  for (let i=0;i<5;i++) await send('POST',i%2 ? '/login' : session,401,{login:'limited',password:'wrong'});
  await send('POST',session,429,{login:'limited',password:'wrong'});
  for (let i=0;i<5;i++) await send('POST',pw,422,{currentPassword:'wrong',newPassword},b);
  await send('POST',pw,429,{currentPassword:password,newPassword},b);

  let now = Date.now() + 16 * 60_000;
  t.mock.method(Date,'now',() => now);
  await send('POST',session,401,{login:'limited',password:'wrong'});
  for (let i=1;i<30;i++) await send('POST',session,401,{login:'unused'+i,password:'wrong'});
  await send('POST',session,429,creds);
  const forwarded = { Forwarded: 'for=192.0.2.10', 'X-Forwarded-For': '192.0.2.10' };
  assert.equal((await send('POST',session,429,creds,{},forwarded)).code,'rate_limited');
  const limitedForm = await send('POST','/login',429,creds,{},forwarded);
  assert.equal(limitedForm.response.headers.get('set-cookie'),null);
  now += 15 * 60_000;
  await send('POST',session,200,creds);
  await pool.query('UPDATE account SET active=false WHERE id=$1',[ids.adminb]);
  await send('GET',session,401,undefined,b);
});
