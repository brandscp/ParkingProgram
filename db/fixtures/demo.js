// Populate a disposable demo database through the same operations as the UI.
const https = require('node:https');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { Pool } = require('pg');
const { seedLots } = require('./c02');
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');

async function main() {
  const { database, tls } = loadConfig();
  const password = process.env.DEMO_PASSWORD;
  if (database.database !== 'parkingprogram_demo' || !password || Array.from(password).length < 15) {
    throw new Error('Select parkingprogram_demo and set DEMO_PASSWORD to a synthetic password of at least 15 characters.');
  }

  const pool = new Pool(database);
  const origins = [];
  const server = https.createServer(tls, createApp(pool, origins));
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'https://127.0.0.1:' + server.address().port;
    origins.push(origin);

    // Check certificate trust before writing any fixture data.
    const health = await fetch(origin);
    await health.body.cancel();
    await seedLots(pool, password);

    let sessionHeaders = {};
    async function post(path, body, expected = 200) {
      const response = await fetch(origin + '/api' + path, {
        method: 'POST',
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          'Idempotency-Key': randomUUID(),
          ...sessionHeaders,
        },
        body: JSON.stringify(body),
      });
      if (response.status !== expected) {
        throw new Error(path + ' returned HTTP ' + response.status + ' (expected ' + expected + ').');
      }
      return { data: await response.json(), cookie: response.headers.get('set-cookie') };
    }

    const { data, cookie } = await post('/session', { login: 'operatora', password });
    sessionHeaders = { Cookie: cookie.split(';')[0], 'X-CSRF-Token': data.csrfToken };
    const vehicles = [
      { plate: 'DEMO-101', category: 'sedan', driver: 'Ana Demo' },
      { plate: 'DEMO-102', category: 'camioneta', driver: 'Luis Demo' },
      { plate: 'DEMO-103', category: 'moto', driver: 'María Demo' },
    ];

    for (const vehicle of vehicles) {
      const { data: { vehicleId } } = await post('/vehicles', { ...vehicle, plateStatus: 'plated' });
      if (vehicle.plate === 'DEMO-103') continue;

      const { data: { quoteToken, amountDueNio } } = await post('/daily-admission-quotes', { vehicleId });
      const { data: { visitId } } = await post('/daily-admissions', {
        vehicleId, quoteToken, tender: [{ method: 'cash', currency: 'NIO', amount: amountDueNio }],
      }, 201);
      if (vehicle.plate === 'DEMO-102') {
        const path = '/visits/' + visitId;
        const { data: exit } = await post(path + '/exit-quotes', {});
        await post(path + '/exits', { quoteToken: exit.quoteToken, tender: [] });
      }
    }
    console.log('Demo ready: three vehicles, two paid admissions, one exit.');
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
}

main().catch(error => {
  console.error('Demo setup failed:', error.message);
  process.exitCode = 1;
});
