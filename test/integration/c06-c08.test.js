// Exercise the paid-entry contract and recovery through HTTPS and durable PostgreSQL.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { readFileSync, readdirSync } = require('node:fs');
const https = require('node:https');
const { Pool } = require('pg');
const { loadConfig } = require('../../src/config');
const { createApp } = require('../../src/app');
const { seedLots } = require('../../db/fixtures/c02');

test('C06–C08 daily workflow over HTTPS', async t => {
  const { database, tls } = loadConfig();
  const schema = 'payments_' + randomUUID().replaceAll('-', '');
  const root = new Pool(database);
  await root.query('CREATE SCHEMA ' + schema);
  const pool = new Pool({ ...database, options: '-c search_path=' + schema });
  let server, origin;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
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
    server = https.createServer(tls, app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'https://127.0.0.1:' + server.address().port;
    origins.push(origin);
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

  async function call(path, body, status = 200, actor = operator, key = randomUUID()) {
    const response = await request('/api' + path, { actor, body, key });
    assert.equal(response.status, status, path + ' ' + (response.data?.code || ''));
    return response.data;
  }
  await pool.query('DELETE FROM shift WHERE tenant_id=$1', [lot]);
  const shift = await call('/shifts',{});
  const vehicleId = await vehicle(operator,'DEMO-1');
  assert.equal((await call('/vehicles/' + vehicleId)).vehicleId,vehicleId);
  const reviewed = await quote(operator,vehicleId);
  const paidKey = randomUUID();
  const entry = await confirm(operator,paidKey,payment(reviewed,[cash('NIO',reviewed.amountDueNio)]));
  assert.equal(entry.status,201);
  const first = entry.data.visitId;
  const entitled = '/parking/entitled-admissions';
  const path = id => '/visits/' + id;
  let second;

  await t.test('C06 paid receipt, recovery, free exit and eligible reentry', async () => {
    await call('/receipts/' + entry.data.receiptId);
    assert.equal((await call('/operations/' + paidKey)).resources[0].id,first);
    await call(path(first)+'/exit-quotes',{},404,foreign);
    const exitPage = await request(path(first)+'/exit-quotes', { actor: operator, body: { csrfToken: operator.csrfToken }, form: true });
    assert.equal(exitPage.status, 200);
    assert.match(exitPage.data, /DEMO-1/);
    const q = await call(path(first)+'/exit-quotes',{});
    assert.equal(q.amountDueNio,'0');
    const key = randomUUID();
    const exit = () => call(path(first)+'/exits',{ quoteToken:q.quoteToken,tender:[] },200,operator,key);
    const [a,b] = await Promise.all([exit(),exit()]);
    assert.deepEqual(a,b);
    assert.equal(a.receiptId,null);
    await call(entitled,{vehicleId,area:'covered'},409);
    const reentryKey = randomUUID();
    const reenter = () => call(entitled,{vehicleId,area:'general'},200,operator,reentryKey);
    second = (await reenter()).visitId;
    assert.equal((await reenter()).visitId,second);
    assert.notEqual(second,first);
    await call(entitled,{vehicleId,area:'general'},409);
    const { rows } = await pool.query('SELECT coverage_id FROM visit WHERE tenant_id=$1',[lot]);
    assert.equal(rows.length,2);
    assert.equal(rows[0].coverage_id,rows[1].coverage_id);
  });

  await t.test('C06 exact expiry, stale quote, insufficient tender, rollback and single paid exit', async () => {
    const initial = await call(path(second)+'/exit-quotes',{});
    const { rows: [{ expiry }] } = await pool.query(`UPDATE daily_coverage SET
      starts_at=now()-interval '49 hours',ends_at=now()-interval '25 hours'
      WHERE tenant_id=$1 RETURNING ends_at::text AS expiry`,[lot]);
    const { exitTerms } = require('../../src/operations/movements/movements');
    assert.equal((await exitTerms(pool,{lot,accountId:ids.operatora},second,expiry)).quote.amountDueNio,'0');
    assert.ok((await call('/parking/alerts')).some(a=>a.kind==='overstay' && a.amountDueNio==='80'));
    const exits = path(second)+'/exits';
    const stale = await call(exits,{quoteToken:initial.quoteToken,tender:[]},409);
    assert.equal(stale.revisedQuote.amountDueNio,'80');
    const { quoteToken } = stale.revisedQuote;
    const preview = await call('/payments/change-preview',{quoteToken,tender:[cash('NIO','79')]});
    assert.equal(preview.outstandingNio,'1');
    await call(exits,{quoteToken,tender:[cash('NIO','79')]},422);
    const body = {quoteToken,tender:[cash('USD','1'),{method:'transfer',currency:'NIO',bank:'BAC',amount:'50'}]};
    const key = randomUUID();
    await pool.query("ALTER TABLE operation_result ADD CHECK (command <> 'confirmExit') NOT VALID");
    await call(exits,body,503,operator,key);
    assert.equal((await pool.query('SELECT count(*) FROM collection WHERE tenant_id=$1',[lot])).rows[0].count,'1');
    assert.equal((await pool.query('SELECT visit_id FROM presence WHERE tenant_id=$1',[lot])).rows[0].visit_id,second);
    await pool.query('ALTER TABLE operation_result DROP CONSTRAINT operation_result_command_check');
    const [a,b] = await Promise.all([call(exits,body,200,operator,key),call(exits,body,200,operator,key)]);
    assert.deepEqual(a,b);
    assert.equal((await call('/receipts/'+a.receiptId)).changeNio,'7');
    assert.equal((await call('/operations/'+key)).resources[1].id,a.receiptId);
    await call(entitled,{vehicleId,area:'general'},409);
    assert.equal((await pool.query('SELECT count(*) FROM presence WHERE tenant_id=$1',[lot])).rows[0].count,'0');
  });

  const shiftPath = '/shifts/'+shift.shiftId;
  const revenue = '/reports/revenue';
  const foreignAdmin = await login('adminb');
  await t.test('C07 mixed tender, frozen close, permissions and revenue reconciliation', async () => {
    const summary = await call(shiftPath+'/summary');
    assert.deepEqual(summary.totals,{cashNio:reviewed.amountDueNio,cashUsd:'1',transferNio:'50',
      transferUsd:'0',changeNio:'7',fundNio:'200'});
    const total = String(BigInt(reviewed.amountDueNio)+80n);
    assert.equal(summary.netServiceNio,total);
    await call('/shifts',undefined,403);
    await call(revenue,undefined,403);
    await call(shiftPath+'/summary',undefined,404,foreignAdmin);
    await call(shiftPath+'/resolution',{reason:'Test'},404,foreignAdmin);
    await call(shiftPath+'/resolution',{reason:'Test'},403);
    await call(shiftPath+'/close',{},403,admin);
    const key = randomUUID();
    const closed = await call(shiftPath+'/close',{},200,operator,key);
    assert.ok(closed.shift.closedAt);
    assert.deepEqual(closed.totals,summary.totals);
    await call(shiftPath+'/close',{},409);
    await call(shiftPath+'/summary',undefined,404);
    assert.deepEqual(await call(shiftPath+'/close',{},200,operator,key),closed);
    assert.equal((await call('/operations/'+key)).resources[0].id,shift.shiftId);
    await pool.query('UPDATE settings SET change_fund=300 WHERE tenant_id=$1',[lot]);
    assert.deepEqual((await call(shiftPath+'/summary',undefined,200,admin)).totals,closed.totals);
    const report = await call(revenue,undefined,200,admin);
    assert.equal(report.uniqueVehicles,1);
    assert.equal(report.netNio,total);
    assert.ok(!Object.hasOwn(report,'from') && !Object.hasOwn(report,'until'));
    const managuaDate = new Intl.DateTimeFormat('es-NI',{
      timeZone:'America/Managua', day:'2-digit', month:'2-digit', year:'numeric'
    });
    const dayBeforeRequest = managuaDate.format(new Date());
    const defaultReport = await request(revenue,{ actor:admin });
    assert.equal(defaultReport.status,200);
    const [defaultFrom,defaultUntil] = [...defaultReport.data.matchAll(/name="(?:from|until)"[^>]*value="([\d/]+)"/g)]
      .map(match => match[1]);
    assert.ok([dayBeforeRequest,managuaDate.format(new Date())].includes(defaultFrom));
    assert.equal(defaultUntil,defaultFrom);
    const reportPage = await request(revenue+'?from=01%2F01%2F2000&until=02%2F01%2F2000',{ actor: admin });
    assert.equal(reportPage.status,200);
    assert.match(reportPage.data,/<h1>Ingresos del parqueo<\/h1>/);
    assert.match(reportPage.data,/href="\/reports\/revenue" aria-current="page"/);
    assert.match(reportPage.data,/name="until"[^>]*value="02\/01\/2000"/);
    const overview = await request('/reports/overview?from=2000-01-01&until=2000-01-02',{ actor:admin });
    assert.equal(overview.status,200);
    assert.match(overview.data,/<h1>Resumen general<\/h1>/);
    assert.match(overview.data,/href="\/reports\/overview" aria-current="page"/);
    assert.match(overview.data,/href="\/reports\/revenue\?from=2000-01-01&amp;until=2000-01-02"/);
    assert.doesNotMatch(overview.data,/Importes del período/);
    assert.equal((await request('/reports/overview',{ actor:operator })).status,403);
    const shiftPage = await request(shiftPath+'/summary',{ actor:admin });
    assert.equal(shiftPage.status,200);
    assert.match(shiftPage.data,/<header[^>]*>[\s\S]*?aria-label="Accesos de turno"[\s\S]*?href="\/shifts"[\s\S]*?href="\/receipts"[\s\S]*?<\/header>/);
    for (const field of ['from','until']) {
      const singleDay = await request(revenue+'?'+field+'=2000-01-01',{ actor:admin });
      assert.equal(singleDay.status,200);
      assert.match(singleDay.data,/name="from"[^>]*value="01\/01\/2000"/);
      assert.match(singleDay.data,/name="until"[^>]*value="01\/01\/2000"/);
    }
    const reversed = await request(revenue+'?from=2026-02-02&until=2026-02-01',{ actor:admin });
    assert.equal(reversed.status,400);
    assert.match(reversed.data,/La fecha final debe ser igual o posterior a la fecha de inicio/);
    assert.match(reversed.data,/name="from"[^>]*value="02\/02\/2026"/);
    assert.match(reversed.data,/name="until"[^>]*value="01\/02\/2026"[^>]*aria-invalid="true"[^>]*autofocus/);
    assert.doesNotMatch(reversed.data,/Importes del período/);
    const invalid = await request(revenue+'?from=2026-02-30&until=2026-03-02',{ actor:admin });
    assert.equal(invalid.status,400);
    assert.match(invalid.data,/name="from"[^>]*value=""[^>]*aria-invalid="true"/);
    assert.match(invalid.data,/name="until"[^>]*value="02\/03\/2026"/);
    assert.equal((await call(revenue,undefined,200,foreignAdmin)).collectionsNio,'0');
    await call(revenue+'?from=2026-02-30',undefined,400,admin);
    await call(revenue+'?from=08%2F12%2F2026',undefined,400,admin);
    await call(revenue+'?from=2026-02-02&until=2026-02-01',undefined,400,admin);
    assert.equal((await call(revenue+'?from=2000-01-01',undefined,200,admin)).uniqueVehicles,0);
  });

  await t.test('C07 expired shift resolution records administrator and reason', async () => {
    const { shiftId } = await call('/shifts',{});
    const url = '/shifts/'+shiftId;
    assert.equal((await call(url+'/summary')).netServiceNio,'0');
    await pool.query("UPDATE shift SET scheduled_start=now()-interval '2 days',scheduled_end=now()-interval '1 day' WHERE id=$1",[shiftId]);
    await call(url+'/close',{},409);
    await call(url+'/resolution',{reason:' '},422,admin);
    await call(url+'/resolution',{reason:'Cambio pendiente'},200,admin);
    const {rows:[resolved]} = await pool.query('SELECT closed_by,resolution_reason FROM shift WHERE id=$1',[shiftId]);
    assert.deepEqual(resolved,{closed_by:ids.admina,resolution_reason:'Cambio pendiente'});
    const history = await request(url+'/summary',{actor:admin});
    assert.equal(history.status,200);
    assert.ok(history.data.includes(ids.admina));
    assert.match(history.data,/Cambio pendiente/);
    assert.equal((await call('/shifts',undefined,200,admin)).length,2);
  });

  await t.test('C07 collection racing with close is either frozen or rejected', async () => {
    const {shiftId} = await call('/shifts',{});
    const q = await quote(operator,await vehicle(operator,'RACE'));
    const [paid,closed] = await Promise.all([
      confirm(operator,randomUUID(),payment(q,[cash('NIO',q.amountDueNio)])),
      call('/shifts/'+shiftId+'/close',{})
    ]);
    assert.ok([201,409].includes(paid.status));
    if (paid.status===409) assert.equal(paid.data.code,'shift_required');
    assert.equal(closed.totals.cashNio,paid.status===201 ? q.amountDueNio : '0');
  });

  await t.test('C08 Managua midnight, approved adjustment and refund count once', async () => {
    const receipt = await call('/receipts/'+entry.data.receiptId);
    const correction = randomUUID(), adjustment = randomUUID();
    await pool.query(`INSERT INTO correction
      (tenant_id,id,collection_id,requester,requested_at,reason,decision,resolver,resolved_at,decision_reason)
      VALUES ($1,$2,$3,$4,now(),'Demo','approved',$5,now(),'Demo')`,
      [lot,correction,receipt.receiptId,ids.operatora,ids.admina]);
    await pool.query(`INSERT INTO adjustment (tenant_id,id,correction_id,charge_id,delta_nio,recorded_at)
      VALUES ($1,$2,$3,$4,-10,'2030-01-02T06:00:00Z')`,[lot,adjustment,correction,receipt.chargeIds[0]]);
    await pool.query(`INSERT INTO refund (tenant_id,adjustment_id,actor_id,amount,currency,method,recorded_at)
      VALUES ($1,$2,$3,10,'NIO','cash','2030-01-02T06:00:00Z')`,[lot,adjustment,ids.admina]);
    const before = await call(revenue+'?until=2030-01-01',undefined,200,admin);
    const after = await call(revenue+'?from=2030-01-02&until=2030-01-02',undefined,200,admin);
    assert.equal(before.adjustmentsNio,'0');
    assert.equal(after.adjustmentsNio,'-10');
    assert.equal(after.refundsNio,'10');
    assert.equal(after.netNio,'-10');
    const history = await call(shiftPath+'/summary',undefined,200,admin);
    assert.equal(history.adjustmentNio,'-10');
    assert.equal(history.netServiceNio,String(BigInt(reviewed.amountDueNio)+70n));
    assert.equal(history.totals.changeNio,'7');
  });

  await t.test('C08 covered capacity, linked vehicles, alerts and separate administrator receipt', async () => {
    const sub = randomUUID();
    const one = await vehicle(admin,'LINK-1'), two = await vehicle(admin,'LINK-2');
    await pool.query('INSERT INTO subscription (tenant_id,id) VALUES ($1,$2)',[lot,sub]);
    for (const id of [one,two]) {
      await pool.query(`INSERT INTO vehicle_link (tenant_id,subscription_id,starts_at,vehicle_id)
        VALUES ($1,$2,now()-interval '30 days',$3)`,[lot,sub,id]);
    }
    await pool.query(`INSERT INTO subscription_period
      (tenant_id,subscription_id,starts_at,ends_at,plan,price,origin,actor_id,recorded_at)
      VALUES ($1,$2,now()-interval '29 days',now()+interval '1 day','monthly_covered',2000,'onboarding',$3,now())`,
      [lot,sub,ids.admina]);
    await pool.query('UPDATE settings SET capacity=0 WHERE tenant_id=$1',[lot]);
    await call(entitled,{vehicleId:one,area:'covered'},409,admin);
    const independent = await vehicle(admin,'INDEPENDENT');
    const secondSub = randomUUID();
    await pool.query('INSERT INTO subscription (tenant_id,id) VALUES ($1,$2)',[lot,secondSub]);
    await pool.query(`INSERT INTO vehicle_link(tenant_id,subscription_id,vehicle_id,starts_at)
      VALUES ($1,$2,$3,now()-interval '1 day')`,[lot,secondSub,independent]);
    await pool.query(`INSERT INTO subscription_period(tenant_id,subscription_id,starts_at,ends_at,plan,price,origin,actor_id,recorded_at)
      VALUES ($1,$2,now(),now()+interval '30 days','monthly_covered',2000,'onboarding',$3,now())`,[lot,secondSub,ids.admina]);
    await pool.query('UPDATE settings SET capacity=1 WHERE tenant_id=$1',[lot]);
    const attempts = await Promise.all([one,independent].map(vehicleId =>
      request('/api'+entitled,{actor:admin,key:randomUUID(),body:{vehicleId,area:'covered'}})));
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    assert.equal(attempts.find(r=>r.status===409).data.code,'covered_full');
    assert.equal((await call('/parking/occupancy')).coveredOccupied,1);
    assert.equal((await call('/parking/occupancy',undefined,200,foreign)).coveredOccupied,0);
    assert.ok((await call('/parking/alerts')).some(a=>a.vehicleId===one && a.kind==='expiring'));
    const occupancyPage = await request('/parking/occupancy',{actor:admin});
    assert.equal(occupancyPage.status,200);
    assert.match(occupancyPage.data, /<meter min="0" max="1" value="1"/);
    assert.match(occupancyPage.data, /100 % ocupado/);
    const alertsPage = await request('/parking/alerts',{actor:admin});
    assert.equal(alertsPage.status,200);
    assert.match(alertsPage.data, /href="\/parking\/alerts" aria-current="page"/);
    assert.match(alertsPage.data, /Por vencer/);
    const winner = attempts.find(r=>r.status===200).data.visitId;
    const free = await call(path(winner)+'/exit-quotes',{},200,admin);
    await call(path(winner)+'/exits',{quoteToken:free.quoteToken,tender:[]},200,admin);
    await call(entitled,{vehicleId:one,area:'general'},200,admin);
    await call(entitled,{vehicleId:two,area:'general'},409,admin);
    const q = await quote(admin,await vehicle(admin,'ADMIN'));
    assert.equal((await confirm(admin,randomUUID(),payment(q,[cash('NIO',q.amountDueNio)]))).status,201);
    const report = await call(revenue,undefined,200,admin);
    assert.equal(report.administratorCollectionsNio,q.amountDueNio);
    assert.equal(report.expiringOrExpired[0].subscriptionId,sub);
    assert.equal(report.expiringOrExpired[0].status,'expiring');
  });
  await t.test('exit settles an existing partially paid overstay charge',async()=>{
    const vehicleId=await vehicle(admin,'PARTIAL');
    const q=await quote(admin,vehicleId);
    const visit=(await confirm(admin,randomUUID(),payment(q,[cash('NIO',q.amountDueNio)]))).data.visitId;
    await pool.query("UPDATE daily_coverage SET starts_at=now()-interval '49 hours',ends_at=now()-interval '25 hours' WHERE vehicle_id=$1",[vehicleId]);
    const x=await call(path(visit)+'/exit-quotes',{},200,admin);
    const db=await pool.connect();
    try {
      await db.query('BEGIN');
      const {rows:[ch]}=await db.query("INSERT INTO charge(tenant_id,visit_id,kind,starts_at,ends_at,unit_price,due) VALUES($1,$2,'overstay',$3,$4,40,80) RETURNING id",[lot,visit,x.startsAt,x.endsAt]);
      await require('../../src/operations/admissions/admissions').postCollection(db,{lot,accountId:ids.admina},null,{instant:new Date(),rate:x.nioPerUsd},[cash('NIO','40')],{serviceNio:'40',changeNio:'0',roundingDeltaNio:'0'},[{id:ch.id,amount:'40'}]);
      await db.query('COMMIT');
    } finally { db.release(); }
    const next=await call(path(visit)+'/exit-quotes',{},200,admin);
    await call(path(visit)+'/exits',{quoteToken:next.quoteToken,tender:[cash('NIO',next.amountDueNio)]},200,admin);
    const { rows:[ledger] } = await pool.query(`SELECT count(*)::int AS count,sum(due)::text AS total
      FROM charge WHERE visit_id=$1 AND kind='overstay'`,[visit]);
    assert.deepEqual(ledger,{count:1,total:'80'});
    assert.equal(next.amountDueNio,'40');
    const { rows:[balance] } = await pool.query(`SELECT ch.due-sum(a.amount) AS remaining
      FROM charge ch JOIN allocation a ON (a.tenant_id,a.charge_id)=(ch.tenant_id,ch.id)
      WHERE ch.tenant_id=$1 AND ch.visit_id=$2 AND ch.kind='overstay' GROUP BY ch.id,ch.due`,[lot,visit]);
    assert.equal(balance.remaining,'0');
  });

  await t.test('receipt history scopes Managua days, filters, totals, pagination and original receipts', async () => {
    const { transaction } = require('../../src/operations/auth/auth');
    const { postCollection } = require('../../src/operations/admissions/admissions');
    const records = await transaction(pool, async db => {
      const dates = ['2025-04-10T05:59:59.999Z', '2025-04-10T06:00:00Z',
        ...Array(25).fill('2025-04-11T05:59:59.999Z'), '2025-04-11T06:00:00Z'];
      const idsForDates = [];
      for (const instant of dates) {
        const { rows: [charge] } = await db.query(`INSERT INTO charge
          (tenant_id,visit_id,kind,starts_at,ends_at,unit_price,due)
          VALUES ($1,$2,'overstay',$3::timestamptz,$3::timestamptz + interval '1 day',10,10) RETURNING id`,
          [lot, first, instant]);
        idsForDates.push(await postCollection(db, { lot, accountId: ids.admina }, null, { instant, rate: '36.5' },
          [cash('NIO','4'), { method: 'transfer', currency: 'NIO', bank: 'BAC', amount: '6' }],
          { serviceNio: '10', changeNio: '0', roundingDeltaNio: '0' }, [{ id: charge.id, amount: '10' }]));
      }
      return idsForDates;
    });
    const history = (params = {}, actor = admin) => request('/receipts/history?' +
      new URLSearchParams({ date: '2025-04-10', ...params }), { actor });
    const listed = html => [...html.matchAll(/href="\/receipts\/([a-f0-9-]{36})"/g)].map(match => match[1]);
    const expected = records.slice(2, -1).sort().reverse();
    const firstPage = await history();
    assert.equal(firstPage.status, 200);
    assert.deepEqual(listed(firstPage.data), expected);
    const localized = await history({ date:'10/04/2025' });
    assert.deepEqual(listed(localized.data), expected);
    assert.match(localized.data,/name="date"[^>]*value="10\/04\/2025"/);
    assert.match(firstPage.data, /Página 1 de 2/);
    assert.match(firstPage.data, /<dt>Recibos<\/dt><dd>26<\/dd>/);
    assert.match(firstPage.data, /<dt>Total emitido<\/dt><dd>C\$\s260<\/dd>/);
    assert.doesNotMatch(firstPage.data, /aria-current="date"/);
    const today = await request('/receipts/history',{ actor:admin });
    assert.match(today.data, /class="button"[^>]*aria-current="date">Hoy<\/a>/);
    const yesterdayHref = today.data.match(/href="([^"]+)"[^>]*>Ayer<\/a>/)[1].replaceAll('&amp;', '&');
    const yesterday = await request(yesterdayHref,{ actor:admin });
    assert.match(yesterday.data, /class="button"[^>]*aria-current="date">Ayer<\/a>/);
    const secondPage = await history({ page: '2', search: ' demo-1 ' });
    assert.deepEqual(listed(secondPage.data), [records[1]]);
    assert.match(secondPage.data, /<dt>Total emitido<\/dt><dd>C\$\s260<\/dd>/);
    assert.deepEqual(listed((await history({ date: '2025-04-09' })).data), [records[0]]);
    assert.deepEqual(listed((await history({ date: '2025-04-11' })).data), [records.at(-1)]);
    assert.deepEqual(listed((await history({ search: records[2].toUpperCase() })).data), [records[2]]);
    assert.deepEqual(listed((await history({ search: '%' })).data), []);
    const literalFilter = await history({ search: "DEMO'1%_" });
    assert.equal(literalFilter.status, 200);
    assert.deepEqual(listed(literalFilter.data), []);
    assert.match(literalFilter.data, /<dt>Recibos<\/dt><dd>0<\/dd>/);
    assert.deepEqual(listed((await history({ search: records[2] }, foreignAdmin)).data), []);
    assert.equal((await history({}, operator)).status, 403);
    for (const date of ['2025-02-29', '2025-4-10', '0000-01-01', '']) {
      assert.equal((await history({ date })).status, 400);
    }
    assert.equal((await history({ page: '0' })).status, 400);
    const countReceipts = async () => (await pool.query('SELECT count(*) FROM collection WHERE tenant_id=$1', [lot])).rows[0].count;
    const before = await countReceipts();
    const original = await request('/receipts/' + records[2], { actor: admin });
    assert.equal(original.status, 200);
    assert.match(original.data, /Comprobante de estacionamiento/);
    assert.match(original.data, /Transferencia BAC/);
    assert.equal(await countReceipts(), before);
  });
});
