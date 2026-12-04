// Assembles Express without opening a listener or a database connection.
const path = require('node:path');
const express = require('express');
const home = require('./routes/pages/home');
const authRoutes = require('./routes/auth');

function createApp(pool, origins = []) {
  const app = express();
  app.disable('x-powered-by');
  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.locals.format = require('./views/helpers/format');

  app.use((_request, response, next) => {
    response.set({
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });
  app.get('/', home);
  app.get('/assets/parking.css', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'css', 'parking.css')));
  for (const directory of ['css', 'js']) {
    app.use('/assets/' + directory, express.static(path.join(__dirname, 'public', directory), {
      index: false, redirect: false
    }));
  }
  app.get('/assets/parking-mark.svg', (_req, res) => res.sendFile(path.join(__dirname, '..', 'docs', 'assets', 'parking-mark.svg')));
  app.get('/assets/vehicle-search.js', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'js', 'vehicle-search.js')));
  app.get('/assets/admission-recovery.js', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'js', 'admission-recovery.js')));
  app.use(authRoutes(pool, origins));
  app.use((_request, response) => {
    response.status(404).type('text').send('Página no encontrada.');
  });
  app.use((_error, _request, response, next) => {
    if (response.headersSent) {
      // Avoid exposing the original error through the default handler.
      return next(new Error('Response failed'));
    }
    console.error('Unable to render the page.');
    return response.status(500).type('text').send('No se pudo cargar la página.');
  });

  return app;
}

module.exports = { createApp };
