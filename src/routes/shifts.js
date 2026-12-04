const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth/auth');
const { shiftOperations } = require('../operations/shifts/shifts');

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
    if (isApi(req)) return res.json(shift);
    const current = await ops.shiftState(req.token);
    return res.redirect(303, current.shift?.shiftId === shift.shiftId && !current.blocked ? '/vehicles' : '/shifts/current');
  }, { emptyBody: true });
};
