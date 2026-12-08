const { randomUUID } = require('node:crypto');
const { csrf, deny } = require('../operations/auth/auth');
const { reportOperations } = require('../operations/reports/reports');
const { shiftOperations } = require('../operations/shifts/shifts');
const { formDate } = require('./form-date');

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
  route('get',['/reports/overview',...paths('/reports/revenue')],async (req,res) => {
    const { from,until } = req.query;
    const api = isApi(req);
    const { actor, data, filters, error } = await ops.revenue(req.token,
      api ? from : formDate(from), api ? until : formDate(until));
    if (api) {
      if (error) deny(400,'invalid_request');
      return res.json(data);
    }
    const overview = req.path === '/reports/overview';
    const shiftState = overview && data ? await shifts.shiftState(req.token) : null;
    return res.status(error ? 400 : 200).render(overview ? 'reports/overview' : 'reports/revenue',
      { actor,data,filters,error,shiftState });
  });
};
