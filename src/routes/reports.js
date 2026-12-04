const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth/auth');
const { reportOperations } = require('../operations/reports/reports');
const { shiftOperations } = require('../operations/shifts/shifts');

module.exports = function reportRoutes(pool,{ route,isApi,protect,requestKey,commandBody }) {
  const ops = reportOperations(pool);
  const shifts = shiftOperations(pool);
  const paths = path => [path,'/api'+path];
  route('get',paths('/shifts'),async (req,res) => {
    const model = await ops.list(req.token);
    return isApi(req) ? res.json(model.shifts) : res.render('shifts/list', model);
  });
  route('get',paths('/shifts/:id/summary'),async (req,res) => {
    const { actor,resolution,data } = await ops.review(req.token,req.params.id);
    return isApi(req) ? res.json(data) : res.render('shifts/summary',{
      data, actor, resolution, csrfToken:csrf(req.token), requestId:randomUUID()
    });
  });
  for (const action of ['close','resolution']) {
    const resolve = action === 'resolution';
    route('post',paths('/shifts/:id/'+action),async (req,res) => {
      const actor = await protect(req);
      const { reason } = commandBody(req,resolve ? ['reason'] : []);
      const data = await ops.close(req.token,requestKey(req),req.params.id,resolve,reason);
      return isApi(req) ? res.json(data) : (resolve ? res.redirect(303,'/shifts/'+data.shift.shiftId+'/summary') : res.render('shifts/summary',{ data,actor,resolution:null }));
    },{ emptyBody:!resolve });
  }
  route('get',paths('/reports/revenue'),async (req,res) => {
    const { from,until } = req.query;
    const data = await ops.revenue(req.token,from,until);
    if (isApi(req)) return res.json(data);
    const shiftState = await shifts.shiftState(req.token);
    return res.render('reports/revenue',{ data,from,until,shiftState,actor:shiftState.actor });
  });
};
