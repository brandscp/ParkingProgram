const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth');
const { reportOperations } = require('../operations/reports');

module.exports = function reportRoutes(pool,{ route,isApi,protect,requestKey,commandBody }) {
  const ops = reportOperations(pool);
  const paths = path => [path,'/api'+path];
  route('get',paths('/shifts'),async (req,res) => {
    const shifts = await ops.list(req.token);
    return isApi(req) ? res.json(shifts) : res.render('shifts/list',{ shifts });
  });
  route('get',paths('/shifts/:id/summary'),async (req,res) => {
    const { role,resolution,data } = await ops.review(req.token,req.params.id);
    return isApi(req) ? res.json(data) : res.render('shifts/summary',{
      data, role, resolution, csrfToken:csrf(req.token), requestId:randomUUID()
    });
  });
  for (const action of ['close','resolution']) {
    const resolve = action === 'resolution';
    route('post',paths('/shifts/:id/'+action),async (req,res) => {
      const actor = await protect(req);
      const { reason } = commandBody(req,resolve ? ['reason'] : []);
      const data = await ops.close(req.token,requestKey(req),req.params.id,resolve,reason);
      return isApi(req) ? res.json(data) : (resolve ? res.redirect(303,'/shifts/'+data.shift.shiftId+'/summary') : res.render('shifts/summary',{ data,role:actor.role,resolution:null }));
    },{ emptyBody:!resolve });
  }
  route('get',paths('/reports/revenue'),async (req,res) => {
    const { from,until } = req.query;
    const data = await ops.revenue(req.token,from,until);
    return isApi(req) ? res.json(data) : res.render('reports/revenue',{ data,from,until });
  });
};
