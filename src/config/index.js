// Loads the loopback development server and database settings.
const fs = require('node:fs');
const path = require('node:path');

function portFromEnv(name, defaultPort) {
  const value = process.env[name] ?? String(defaultPort);
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port between 1 and 65535.`);
  }
  return port;
}

function loadConfig() {
  const password = process.env.POSTGRES_PASSWORD;
  if (!password || password === 'replace-with-your-own-local-password') {
    throw new Error('Set a local POSTGRES_PASSWORD in .env.postgres.');
  }

  const port = portFromEnv('APP_PORT', 3443);
  const database = {
    host: '127.0.0.1',
    port: portFromEnv('APP_DB_PORT', 5432),
    user: 'postgres',
    database: process.env.POSTGRES_DB || 'parkingprogram',
    password,
    connectionTimeoutMillis: 5000,
  };
  const certDirectory = path.join(__dirname, '..', '..', '.certs');
  let tls;
  try {
    tls = {
      cert: fs.readFileSync(path.join(certDirectory, 'localhost.pem')),
      key: fs.readFileSync(path.join(certDirectory, 'localhost-key.pem')),
      minVersion: 'TLSv1.2',
    };
  } catch {
    throw new Error('Create the local HTTPS certificate and key using the README instructions.');
  }

  return { port, database, tls };
}

module.exports = { loadConfig };
