// Starts local HTTPS after checking PostgreSQL and owns resource shutdown.
const { once } = require('node:events');
const https = require('node:https');
const { Pool } = require('pg');
const { createApp } = require('./app');
const { loadConfig } = require('./config');

async function start() {
  const { port, database, tls } = loadConfig();
  const pool = new Pool(database);
  const origins = [`https://127.0.0.1:${port}`, `https://localhost:${port}`].map(value => new URL(value).origin);
  const server = https.createServer(tls, createApp(pool, origins));
  pool.on('error', () => console.error('An idle PostgreSQL connection failed.'));

  try {
    await pool.query('SELECT 1 FROM public.tenant LIMIT 0');
  } catch {
    await pool.end();
    throw new Error('PostgreSQL is unavailable or the schema is missing. Check .env.postgres and apply the migrations.');
  }

  try {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  } catch {
    await pool.end();
    throw new Error(`Unable to listen on 127.0.0.1:${port}. Check APP_PORT.`);
  }

  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    server.close(async (error) => {
      await pool.end();
      if (error) {
        console.error('Unable to close the HTTPS listener cleanly.');
        process.exitCode = 1;
      }
    });
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  console.log(`ParkingProgram is running at https://127.0.0.1:${port}/`);
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
