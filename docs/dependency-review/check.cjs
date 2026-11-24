const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
const argon2 = require('argon2');
const { Pool } = require('pg');

async function check() {
  const password = randomBytes(32).toString('hex');
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await argon2.verify(hash, password), true);
  assert.equal(await argon2.verify(hash, password + 'x'), false);

  const app = express();
  app.set('views', __dirname);
  app.set('view engine', 'ejs');
  const html = await new Promise((resolve, reject) => {
    app.render('probe', { plate: '<test>' }, (error, result) =>
      error ? reject(error) : resolve(result));
  });
  assert.equal(html.trim(), '&lt;test&gt;');
  await new Pool().end();
  console.log(process.platform, process.arch, process.version, 'passed');
}
check().catch(error => { console.error(error); process.exitCode = 1; });
