const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth');
const { vehicleOperations, categories, fields } = require('../operations/vehicles');

module.exports = function vehicleRoutes(pool, { route, isApi, protect, requestKey, commandBody }) {
  const ops = vehicleOperations(pool);
  route('get', ['/vehicles', '/api/vehicles'], async (req, res) => {
    const search = req.query.search;
    if (isApi(req) || (search !== undefined && (typeof search !== 'string' || search.trim()))) {
      const vehicles = await ops.searchVehicles(req.token, search);
      if (isApi(req)) return res.json(vehicles);
      return res.render('vehicles/search', { search, vehicles, selected: null, categories });
    }
    await ops.authorize(req.token);
    return res.render('vehicles/search', { search: '', vehicles: null, selected: null, categories });
  });
  route('get', '/vehicles/register', async (req, res) => {
    await ops.authorize(req.token);
    return res.render('vehicles/register', { categories, csrfToken: csrf(req.token), requestId: randomUUID() });
  });
  route('get', ['/vehicles/:vehicleId', '/api/vehicles/:vehicleId'], async (req, res) => {
    const { vehicle, etag } = await ops.getVehicle(req.token, req.params.vehicleId);
    if (isApi(req)) return res.set('ETag', etag).json(vehicle);
    return res.render('vehicles/search', { search: '', vehicles: null, selected: vehicle, categories });
  });
  route('post', ['/vehicles', '/api/vehicles'], async (req, res) => {
    await protect(req);
    const details = commandBody(req, fields);
    const result = await ops.registerVehicle(req.token, requestKey(req), details);
    return isApi(req) ? res.json(result) : res.redirect(303, '/vehicles/' + result.vehicleId);
  });
};
