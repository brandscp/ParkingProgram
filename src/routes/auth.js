// Adapt HTML forms and JSON to the same session and operator operations.
const express = require('express');
const shiftRoutes = require('./shifts');
const admissionRoutes = require('./admissions');
const vehicleRoutes = require('./vehicles');
const { shiftOperations } = require('../operations/shifts/shifts');
const { randomUUID, timingSafeEqual } = require('node:crypto');
const { authOperations, AuthError, csrf, deny } = require('../operations/auth/auth');

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const cookie = 'parking_session';
const options = { secure: true, httpOnly: true, sameSite: 'strict', path: '/' };

const messages = {
  shift_closed: 'El turno ya está cerrado.',
  reason_required: 'Indique el motivo de la resolución.',
  ineligible: 'El movimiento no está disponible. Revise la presencia y la cobertura.',
  covered_full: 'No hay cupos bajo techo. Seleccione general si corresponde.',
  credit_requires_correction: 'Un administrador debe revisar los cobros anteriores.',
  login_required: 'Inicie sesión para continuar.',
  invalid_credentials: 'Usuario o contraseña incorrectos.',
  forbidden: 'La solicitud no está autorizada.',
  incorrect_current_password: 'La contraseña actual es incorrecta.',
  new_password_rejected: 'Elija una contraseña diferente de 15 a 128 caracteres.',
  rate_limited: 'Demasiados intentos. Espere 15 minutos antes de volver a intentar.',
  search_rate_limited: 'Demasiadas búsquedas. Espere un momento antes de volver a intentar.',
  invalid_request: 'Revise los campos de la solicitud.',
  invalid_input: 'Confirme la identidad del operador.',
  unsupported_media_type: 'El formato de la solicitud no es compatible.',
  not_found: 'No se encontró el registro.',
  idempotency_mismatch: 'La confirmación corresponde a otra solicitud.',
  invalid_vehicle: 'Revise los campos obligatorios para el estado de placa elegido.',
  duplicate_plate: 'Ya existe un vehículo con esa placa.',
  unresolved_shift: 'El turno anterior sigue abierto. Se requiere la intervención del administrador.',
  shift_already_open: 'Su turno ya está abierto.',
  operation_removed_by_restore: 'La operación requiere revisión después de la restauración.',
  vehicle_not_found: 'No se encontró el vehículo.',
  admission_ineligible: 'El vehículo ya está en parqueo o requiere otro tipo de entrada.',
  tariff_unavailable: 'La tarifa diaria o el tipo de cambio no están disponibles. Avise al administrador.',
  invalid_tender: 'Revise el importe y las monedas del pago.',
  shift_required: 'Abra su turno antes de confirmar el cobro.',
  service_unavailable: 'El servicio no está disponible.'
};

function authRoutes(pool, origins) {
  const router = express.Router();
  const ops = authOperations(pool);
  const shifts = shiftOperations(pool);
  const json = express.json({ limit: '32kb' });
  const form = express.urlencoded({ extended: false, limit: '32kb', parameterLimit: 16 });
  const isApi = req => req.path.startsWith('/api/');
  function render(res, page, data = {}) {
    return res.render('auth/index', { page, actor: null, ...data });
  }
  function route(method, paths, handler, { emptyBody = false } = {}) {
    router[method](paths, (req, res, next) => {
      res.set('Cache-Control','no-store');
      const origin = req.get('origin');
      if (method !== 'get' && (!origins.includes(origin) || new URL(origin).host !== req.get('host')))
        return next(new AuthError(403,'forbidden'));
      const tokens = (req.get('cookie') || '').split(';').map(value => value.trim())
        .filter(value => value.startsWith(cookie+'='));
      const raw = tokens.length === 1 && tokens[0].slice(cookie.length+1);
      req.token = /^[a-zA-Z0-9_-]{43}$/.test(raw) ? raw : null;
      if (!isApi(req) && req.token) res.locals.logoutCsrfToken = csrf(req.token);
      if (method === 'get' || method === 'delete') return next();
      const api = isApi(req);
      if (api && emptyBody && !req.get('transfer-encoding') && Number(req.get('content-length') || 0) === 0) return next();
      if (!req.is(api ? 'application/json' : 'application/x-www-form-urlencoded'))
        return next(new AuthError(415,'unsupported_media_type'));
      return (api ? json : form)(req,res,next);
    }, handler);
  }
  function input(req, keys, hidden = []) {
    const body = req.body;
    const allowed = isApi(req) ? keys : [...keys,...hidden];
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !allowed.includes(key)) ||
        keys.some(key => !Object.hasOwn(body,key))) deny(400,'invalid_request');
    return body;
  }
  async function protect(req) {
    const actor = await ops.session(req.token);
    const proof = isApi(req) ? req.get('X-CSRF-Token') : req.body?.csrfToken;
    const expected = Buffer.from(csrf(req.token));
    const actual = Buffer.from(typeof proof === 'string' ? proof : '');
    if (expected.length !== actual.length || !timingSafeEqual(expected,actual)) deny(403,'forbidden');
    return actor;
  }
  function publicActor(actor,token) {
    const { lot, ...view } = actor;
    return { ...view, csrfToken: csrf(token) };
  }

  route('get','/',(_req,res) => res.redirect('/login'));
  route('get','/login',(_req,res) => render(res,'login'));
  route('post',['/login','/api/session'],async (req,res) => {
    const body = input(req,['login','password']);
    if (typeof body.login !== 'string' || !body.login.trim() || typeof body.password !== 'string' || !body.password)
      deny(400,'invalid_request');
    const { token, actor } = await ops.login(body,req.socket.remoteAddress,req.token);
    res.cookie(cookie,token,options);
    if (isApi(req)) return res.json(publicActor(actor,token));
    if (actor.passwordChangeRequired) return res.redirect(303, '/account/password');
    if (actor.role === 'operator') {
      const state = await shifts.shiftState(token);
      return res.redirect(303, state.shift && !state.blocked ? '/vehicles' : '/shifts/current');
    }
    return res.redirect(303, '/reports/overview');
  });
  route('get',['/account','/api/session','/account/password'],async (req,res) => {
    const actor = publicActor(await ops.session(req.token),req.token);
    if (isApi(req)) return res.json(actor);
    if (req.path === '/account') return res.render('auth/account',{ actor });
    return render(res,'password',{ actor });
  });
  async function logout(req,res) {
    await protect(req);
    await ops.logout(req.token);
    res.clearCookie(cookie,options);
    return isApi(req) ? res.status(204).end() : res.redirect(303,'/login');
  }
  route('delete','/api/session',logout);
  route('post','/logout',logout);
  route('post',['/account/password','/api/me/password'],async (req,res) => {
    await protect(req);
    const body = input(req,['currentPassword','newPassword'],['csrfToken']);
    if (typeof body.currentPassword !== 'string' || !body.currentPassword || typeof body.newPassword !== 'string')
      deny(400,'invalid_request');
    await ops.change(req.token,body);
    res.clearCookie(cookie,options);
    return isApi(req) ? res.status(204).end() : res.redirect(303,'/login');
  });
  route('get',['/operators','/api/operators'],async (req,res) => {
    const operators = await ops.operators(req.token);
    if (isApi(req)) return res.json(operators);
    render(res,'operators',{ actor: await ops.session(req.token), operators, csrfToken: csrf(req.token), randomUUID });
  });
  route('post',['/operators/:id/password-resets','/api/operators/:id/password-resets'],async (req,res) => {
    const actor = await protect(req);
    if (actor.role !== 'admin' || actor.passwordChangeRequired) deny(403,'forbidden');
    const body = input(req,['identityConfirmed'],['csrfToken','requestId']);
    const key = isApi(req) ? req.get('Idempotency-Key') : body.requestId;
    if (!uuid.test(req.params.id) || typeof key !== 'string' || !uuid.test(key)) deny(400,'invalid_request');
    if (body.identityConfirmed !== (isApi(req) ? true : 'true')) deny(422,'invalid_input');
    const result = await ops.reset(req.token,req.params.id,key);
    return isApi(req) ? res.json(result) : render(res,'reset',{ actor, result });
  });
  function requestKey(req) {
    const key = isApi(req) ? req.get('Idempotency-Key') : req.body?.requestId;
    if (typeof key !== 'string' || !uuid.test(key)) deny(400, 'invalid_request');
    return key;
  }
  function commandBody(req, fields) {
    const body = req.body ?? {};
    const api = isApi(req);
    const allowed = api ? fields : [...fields, 'csrfToken', 'requestId'];
    if (typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !allowed.includes(key))) deny(400, 'invalid_request');
    return Object.fromEntries(fields.filter(key => Object.hasOwn(body, key) && (api || body[key] !== ''))
      .map(key => [key, body[key]]));
  }
  const workflow = { route, isApi, protect, requestKey, commandBody };
  shiftRoutes(pool, workflow);
  vehicleRoutes(pool, workflow);
  admissionRoutes(pool, workflow);
  require('./movements')(pool, workflow);
  require('./reports')(pool, workflow);

  router.use((error,req,res,next) => {
    if (res.headersSent) return next(error);
    const invalid = ['entity.parse.failed','entity.too.large','parameters.too.many'].includes(error.type);
    const status = error instanceof AuthError ? error.status : invalid ? 400 : 503;
    const code = error instanceof AuthError ? error.message : invalid ? 'invalid_request' : 'service_unavailable';
    if (error.retryAfter) res.set('Retry-After', String(error.retryAfter));
    res.status(status);
    if (isApi(req)) return res.json({ code });
    const loginError = req.path === '/login' && ['invalid_credentials', 'invalid_request', 'rate_limited'].includes(code);
    return render(res, loginError ? 'login' : 'error', { message: messages[code] });
  });
  return router;
}
module.exports = authRoutes;
