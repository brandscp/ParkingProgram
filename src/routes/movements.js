const { randomUUID } = require('node:crypto');
const { csrf } = require('../operations/auth/auth');
const { movementOperations } = require('../operations/movements/movements');
const { authorize } = require('../operations/admissions/admissions');
const { lines, formFields, readTender, formValues } = require('./admissions');

module.exports = function movementRoutes(pool, { route, isApi, protect, requestKey, commandBody }) {
  const ops = movementOperations(pool);
  for (const kind of ['occupancy','alerts']) {
    route('get',['/parking/'+kind,'/api/parking/'+kind], async (req,res) => {
      const data = await ops.parkingStatus(req.token,kind==='alerts');
      return isApi(req) ? res.json(data) : res.render('movements/status',{ kind,data,actor:await authorize(pool, req.token) });
    });
  }
  function review(req, res, { quote, vehicle }, extra = {}) {
    return res.render('movements/exit', { lotId:res.locals.actor.lot, actorId:res.locals.actor.accountId, quote, vehicle, visitId: req.params.id, lines, values: {},
      payment: null, message: '', csrfToken: csrf(req.token), requestId: randomUUID(), ...extra });
  }
  route('post', ['/visits/:id/exit-quotes','/api/visits/:id/exit-quotes'], async (req,res) => {
    res.locals.actor = await protect(req);
    commandBody(req, []);
    const model = await ops.quoteExit(req.token, req.params.id);
    return isApi(req) ? res.json(model.quote) : review(req,res,model);
  }, { emptyBody: true });

  route('post', ['/visits/:id/exits','/api/visits/:id/exits'], async (req,res) => {
    res.locals.actor = await protect(req);
    const api = isApi(req);
    const input = commandBody(req, api ? ['quoteToken','tender'] : ['quoteToken','tender','preview',...formFields]);
    const tender = api ? input.tender : readTender(input);
    try {
      if (!api && input.preview) {
        const model = await ops.preview(req.token, req.params.id, input.quoteToken, tender);
        return review(req,res,model,{ payment: model.payment, tender, values: formValues(tender) });
      }
      const result = await ops.confirmExit(req.token,requestKey(req),req.params.id,{ ...input, tender });
      if (api) return res.json(result);
      return res.render('movements/result', { result, title: 'Salida confirmada' });
    } catch (error) {
      if (api && error.revisedQuote)
        return res.status(409).json({ code: 'quote_changed', revisedQuote: error.revisedQuote });
      if (!api && (error.revisedQuote || error.message === 'invalid_tender')) {
        const model = error.revisedQuote ? { quote: error.revisedQuote, vehicle: error.vehicle }
          : await ops.quoteExit(req.token,req.params.id);
        return review(req,res.status(error.status),model,{ values: formValues(Array.isArray(tender) ? tender : []),
          message: error.revisedQuote ? 'La cotización cambió. Revise el saldo.' : 'Revise el pago. El vehículo sigue dentro.' });
      }
      throw error;
    }
  });
  route('post', ['/parking/entitled-admissions','/api/parking/entitled-admissions'], async (req,res) => {
    res.locals.actor = await protect(req);
    const result = await ops.admit(req.token,requestKey(req),commandBody(req,['vehicleId','area']));
    return isApi(req) ? res.json(result) : res.render('movements/result',{ result, title: 'Entrada sin cobro confirmada' });
  });
};
