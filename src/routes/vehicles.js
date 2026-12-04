const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth/auth');
const { vehicleOperations, categories, fields } = require('../operations/vehicles/vehicles');
const { shiftOperations } = require('../operations/shifts/shifts');
const { movementOperations } = require('../operations/movements/movements');
const { reportOperations } = require('../operations/reports/reports');

module.exports = function vehicleRoutes(pool, { route, isApi, protect, requestKey, commandBody }) {
  const ops = vehicleOperations(pool);
  const shifts = shiftOperations(pool);
  const movements = movementOperations(pool);
  const reports = reportOperations(pool);
  function registration(req, res, actor, requestId, values = {}, error = null) {
    return res.render('vehicles/register', { actor, categories, csrfToken: csrf(req.token), requestId, values, error });
  }
  async function searchPage(req, res, actor, { search = '', vehicles = null, selected = null } = {}) {
    const [movement, shiftState] = await Promise.all([
      selected && movements.state(req.token, selected.vehicleId),
      shifts.shiftState(req.token)
    ]);
    let shiftSummary = null;
    if (actor.role === 'operator' && shiftState.shift && !shiftState.blocked) {
      try {
        ({ data: shiftSummary } = await reports.review(req.token, shiftState.shift.shiftId));
      } catch (error) {
        if (error.message !== 'not_found') throw error;
        // The shift may have closed or expired since the workspace read.
        Object.assign(shiftState, await shifts.shiftState(req.token));
      }
    }
    return res.render('vehicles/search', { actor, search, vehicles, selected, categories,
      movement, shiftState, shiftSummary, requestId: randomUUID(),
      lotId: actor.lot, actorId: actor.accountId, csrfToken: csrf(req.token) });
  }
  route('get', ['/vehicles', '/api/vehicles'], async (req, res) => {
    const search = req.query.search;
    if (isApi(req) || (search !== undefined && (typeof search !== 'string' || search.trim()))) {
      const { actor, vehicles } = await ops.searchVehicles(req.token, search);
      if (isApi(req)) return res.json(vehicles);
      return searchPage(req, res, actor, { search, vehicles });
    }
    return searchPage(req, res, await ops.authorize(req.token));
  });
  route('get', '/vehicles/register', async (req, res) => {
    const actor = await ops.authorize(req.token);
    return registration(req, res, actor, randomUUID());
  });
  route('get', ['/vehicles/:vehicleId', '/api/vehicles/:vehicleId'], async (req, res) => {
    const { vehicle, actor, etag } = await ops.getVehicle(req.token, req.params.vehicleId);
    if (isApi(req)) return res.set('ETag', etag).json(vehicle);
    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 500) : '';
    return searchPage(req, res, actor, { selected: vehicle, search });
  });
  route('post', ['/vehicles', '/api/vehicles'], async (req, res) => {
    const actor = await protect(req);
    const details = commandBody(req, fields);
    const key = requestKey(req);
    let result;
    try {
      result = await ops.registerVehicle(req.token, key, details);
    } catch (error) {
      if (isApi(req) || !['invalid_vehicle', 'duplicate_plate'].includes(error.message)) throw error;
      const values = Object.fromEntries(Object.entries(details).filter(([, value]) => typeof value === 'string'));
      return registration(req, res.status(error.status), actor, key, values, error);
    }
    return isApi(req) ? res.json(result) : res.redirect(303, '/vehicles/' + result.vehicleId);
  });
};
