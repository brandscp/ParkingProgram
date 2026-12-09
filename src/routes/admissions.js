// HTML adapters and JSON endpoints for quoting, confirming and recovering paid entry.
const { randomUUID } = require('node:crypto');
const { csrf, deny } = require('../operations/auth/auth');
const { admissionOperations, authorize } = require('../operations/admissions/admissions');
const { receiptHistoryOperations } = require('../operations/reports/receipt-history');
const { tokenParts } = require('../operations/admissions/admission-terms');
const { movementOperations } = require('../operations/movements/movements');
const { categories } = require('../operations/vehicles/vehicles');
const { calculateTender, validateTender } = require('../operations/payments/tender');
const { formDate } = require('./form-date');

const lines = [
  ['cashNio', 'Efectivo', 'NIO'], ['cashUsd', 'Efectivo', 'USD'],
  ['bacNio', 'BAC', 'NIO'], ['bacUsd', 'BAC', 'USD'],
  ['lafiseNio', 'Lafise', 'NIO'], ['lafiseUsd', 'Lafise', 'USD']
];
const formFields = lines.flatMap(([key, method]) => method === 'Efectivo' ? [key] : [key, key + 'Ref']);

function readTender(body) {
  if (typeof body.tender === 'string') {
    try { return JSON.parse(body.tender); }
    catch { deny(422, 'invalid_tender'); }
  }
  return lines.filter(([key]) => body[key] !== undefined).map(([key, channel, currency]) => ({
    method: channel === 'Efectivo' ? 'cash' : 'transfer', currency, amount: body[key],
    ...(channel !== 'Efectivo' && { bank: channel }),
    ...(channel !== 'Efectivo' && body[key + 'Ref'] !== undefined && { reference: body[key + 'Ref'] })
  }));
}

function formValues(tender) {
  const values = {};
  for (const item of tender) {
    if (!item || typeof item.amount !== 'string') continue;
    const line = lines.find(([, channel, currency]) => item.currency === currency &&
      (item.method === 'cash' ? channel === 'Efectivo' : channel === item.bank));
    if (!line) continue;
    values[line[0]] = item.amount;
    if (typeof item.reference === 'string') values[line[0] + 'Ref'] = item.reference;
  }
  return values;
}

module.exports = function admissionRoutes(pool, { route, isApi, protect, requestKey, commandBody }) {
  const ops = admissionOperations(pool);
  function review(req, res, { quote, terms, actor, previous = null, payment = null, tender = null,
    values = tender ? formValues(tender) : {}, message = '' }) {
    return res.render('admissions/review', { quote, terms, category: categories[terms.category], actor, lotId: actor.lot, actorId: actor.accountId, previous, payment, tender,
      values, message, lines, csrfToken: csrf(req.token), requestId: randomUUID() });
  }

  route('post', ['/parking/daily-admissions/quote', '/api/daily-admission-quotes'], async (req, res) => {
    await protect(req);
    const { vehicleId } = commandBody(req, ['vehicleId']);
    const model = await ops.quote(req.token, vehicleId);
    return isApi(req) ? res.json(model.quote) : review(req, res, model);
  });

  route('post', '/payments/edit-tender', async (req, res) => {
    await protect(req);
    const input = commandBody(req, ['vehicleId', 'tender']);
    const model = await ops.quote(req.token, input.vehicleId);
    return review(req, res, { ...model, tender: validateTender(readTender(input)) });
  });

  route('post', ['/payments/change-preview', '/api/payments/change-preview'], async (req, res) => {
    const actor = await protect(req);
    const input = commandBody(req, isApi(req) ? ['quoteToken', 'tender'] :
      ['vehicleId', 'quoteToken', 'tender', ...formFields]);
    const tender = isApi(req) ? input.tender : readTender(input);
    try {
      if (isApi(req)) {
        const { claims } = tokenParts(input.quoteToken);
        if (claims[3] === 'exit') {
          const { payment } = await movementOperations(pool).preview(req.token, claims[2], input.quoteToken, tender);
          return res.json(payment);
        }
      }
      const model = await ops.preview(req.token, { quoteToken: input.quoteToken, tender });
      return isApi(req) ? res.json(model.payment) : review(req, res, model);
    } catch (error) {
      if (isApi(req)) throw error;
      if (error.message === 'quote_changed') {
        const model = { quote: error.revisedQuote, terms: error.terms, previous: error.previous, actor, values: input };
        try {
          model.tender = validateTender(tender);
          model.payment = await calculateTender(pool, model.quote, model.tender);
          model.values = formValues(model.tender);
        } catch (invalid) {
          if (invalid.message !== 'invalid_tender') throw invalid;
          model.message = 'Revise los importes y las monedas.';
        }
        return review(req, res.status(409), model);
      }
      if (error.message !== 'invalid_tender') throw error;
      const model = await ops.quote(req.token, input.vehicleId);
      return review(req, res.status(422), { ...model, values: input, message: 'Revise los importes y las monedas.' });
    }
  });

  route('post', ['/parking/daily-admissions', '/api/daily-admissions'], async (req, res) => {
    const actor = await protect(req);
    const input = commandBody(req, ['vehicleId', 'quoteToken', 'tender']);
    const tender = isApi(req) ? input.tender : readTender(input);
    try {
      const { result, replayed } = await ops.confirm(req.token, requestKey(req), { ...input, tender });
      return isApi(req) ? res.status(replayed ? 200 : 201).json(result) :
        res.redirect(303, receiptPath(result.receiptId, replayed));
    } catch (error) {
      if (error.message === 'quote_changed') {
        if (isApi(req)) return res.status(409).json({ code: error.message, revisedQuote: error.revisedQuote });
        const quote = error.revisedQuote;
        let payment = null;
        try { payment = await calculateTender(pool, quote, validateTender(tender)); }
        catch (invalid) { if (invalid.message !== 'invalid_tender') throw invalid; }
        return review(req, res.status(409), { quote, terms: error.terms, previous: error.previous,
          payment, tender, actor });
      }
      if (!isApi(req) && error.message === 'invalid_tender') {
        const model = await ops.quote(req.token, input.vehicleId);
        return review(req, res.status(422), { ...model, tender: Array.isArray(tender) ? tender : [],
          message: 'Revise el pago. No se registró ningún cobro.' });
      }
      throw error;
    }
  });

  function receiptPath(id, recovered) {
    return '/receipts/' + id + (recovered ? '?recuperado=1' : '');
  }

  async function showOperation(req, res, result) {
    const receipt = result.resources.find(item => item.kind === 'receipt');
    if (receipt) return res.redirect(303, receiptPath(receipt.id, true));
    const vehicle = result.resources.find(item => item.kind === 'vehicle');
    if (vehicle) return res.redirect(303, '/vehicles/' + vehicle.id);
    return res.render('operations/result', { result, actor: await authorize(pool, req.token) });
  }

  route('get', ['/operations/:requestId', '/api/operations/:requestId'], async (req, res) => {
    const result = await ops.operation(req.token, req.params.requestId);
    return isApi(req) ? res.json(result) : showOperation(req, res, result);
  });

  async function lookupPage(req, res, fields = {}) {
    const actor = await authorize(pool, req.token);
    return res.render('admissions/lookup', { actor, receiptId: '', requestId: '', receiptError: '', operationError: '', ...fields });
  }

  const receiptHistory = receiptHistoryOperations(pool);
  route('get', '/receipts/history', async (req, res) => {
    const model = await receiptHistory.history(req.token, { ...req.query, date:formDate(req.query.date) });
    return res.status(model.error ? 400 : 200).render('admissions/history', model);
  });

  route('get', ['/receipts', '/receipts/:receiptId'], async (req, res) => {
    const receiptId = req.params.receiptId ?? req.query.receiptId;
    const requestId = req.query.requestId;
    if (receiptId === undefined && requestId === undefined) return lookupPage(req, res);
    const lookupReceipt = receiptId !== undefined;
    const input = lookupReceipt ? receiptId : requestId;
    const id = typeof input === 'string' ? input.trim() : input;
    try {
      if (lookupReceipt) {
        const model = await ops.receipt(req.token, id);
        return res.render('admissions/receipt', { ...model, recovered: req.query.recuperado === '1' });
      }
      return await showOperation(req, res, await ops.operation(req.token, id));
    } catch (error) {
      if (!['invalid_request', 'not_found'].includes(error.message)) throw error;
      const field = typeof id === 'string' ? id.slice(0, 36) : '';
      const missing = error.message === 'not_found';
      const model = lookupReceipt
        ? { receiptId: field, receiptError: missing ? 'Recibo no disponible.' : 'Ingrese el ID completo del recibo.' }
        : { requestId: field, operationError: missing ? 'Operación no disponible.' : 'Ingrese el ID completo de la solicitud.' };
      return lookupPage(req, res.status(error.status), model);
    }
  });
  route('get', '/api/receipts/:receiptId', async (req, res) => {
    const { receipt } = await ops.receipt(req.token, req.params.receiptId);
    return res.json(receipt);
  });
};
Object.assign(module.exports, { lines, formFields, readTender, formValues });
