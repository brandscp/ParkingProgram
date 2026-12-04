const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth');
const { shiftOperations } = require('../operations/shifts');

module.exports = function shiftRoutes(pool, { route, isApi, protect, requestKey, commandBody }) {
  const ops = shiftOperations(pool);
  route('get', ['/shifts/current', '/api/shifts/current'], async (req, res) => {
    const state = await ops.shiftState(req.token);
    if (isApi(req)) return res.json(state.shift);
    return res.render('shifts/open', { ...state, csrfToken: csrf(req.token), requestId: randomUUID() });
  });
  route('post', ['/shifts', '/api/shifts'], async (req, res) => {
    await protect(req);
    commandBody(req, []);
    const shift = await ops.openShift(req.token, requestKey(req));
    return isApi(req) ? res.json(shift) : res.redirect(303, '/shifts/current');
  }, { emptyBody: true });
};
