// Validate original currency amounts before PostgreSQL converts them at full precision.
const { deny } = require('../auth/auth');

function validateTender(tender) {
  if (!Array.isArray(tender) || tender.length === 0) deny(422, 'invalid_tender');
  return tender.map(line => {
    if (!line || typeof line !== 'object' || Array.isArray(line) ||
        Object.keys(line).some(key => !['method', 'currency', 'amount', 'bank', 'reference'].includes(key))) {
      deny(422, 'invalid_tender');
    }
    const { method, currency, amount, bank, reference } = line;
    const amountPattern = currency === 'NIO' ? /^[1-9][0-9]{0,13}$/ :
      /^(?!0+(?:\.0+)?$)(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,2})?$/;
    if (!['cash', 'transfer'].includes(method) || !['NIO', 'USD'].includes(currency) ||
        typeof amount !== 'string' || !amountPattern.test(amount)) deny(422, 'invalid_tender');
    if (method === 'cash' && ('bank' in line || 'reference' in line)) deny(422, 'invalid_tender');
    if (method === 'transfer' && (!['BAC', 'Lafise'].includes(bank) ||
        (reference !== undefined && (typeof reference !== 'string' || /[\x00-\x1f\x7f]/.test(reference))))) {
      deny(422, 'invalid_tender');
    }
    const [whole, fraction = ''] = amount.split('.');
    const canonical = currency === 'NIO' ? whole : whole + '.' + fraction.padEnd(2, '0');
    return { method, currency, amount: canonical, ...(bank && { bank }),
      ...(reference !== undefined && { reference }) };
  });
}

async function calculateTender(db, quote, tender) {
  const { rows: [result] } = await db.query(`
    WITH total AS (
      SELECT sum(amount * CASE WHEN currency='USD' THEN $2::numeric ELSE 1 END) AS converted
      FROM jsonb_to_recordset($3::jsonb) AS t(currency text,amount numeric)
    ), balance AS (
      SELECT converted, greatest(converted-$1::numeric,0) AS change,
        greatest($1::numeric-converted,0) AS outstanding FROM total
    )
    SELECT $1::text AS "serviceNio", trim_scale(converted)::text AS "convertedTenderNio",
      trim_scale(outstanding)::text AS "outstandingNio", round(change)::text AS "changeNio",
      trim_scale(round(change)-change)::text AS "roundingDeltaNio"
    FROM balance`, [quote.amountDueNio, quote.nioPerUsd, JSON.stringify(tender)]);
  if (BigInt(result.changeNio) > 9223372036854775807n) deny(422, 'invalid_tender');
  return result;
}

module.exports = { validateTender, calculateTender };
