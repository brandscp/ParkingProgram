// Calculate authoritative Managua coverage and sign the reviewed terms for one actor.
const { createHmac, timingSafeEqual } = require('node:crypto');
const { deny } = require('../auth/auth');
const { uuid } = require('../shared/command');

const termsQuery = `
  WITH instant AS MATERIALIZED (
    SELECT COALESCE($3::timestamptz, clock_timestamp()) AS at
  ), local AS (
    SELECT at, at AT TIME ZONE 'America/Managua' AS stamp FROM instant
  ), coverage_window AS (
    SELECT *, stamp::time < time '04:00' OR stamp::time >= time '23:00' AS overnight FROM local
  )
  SELECT v.id AS "vehicleId", v.category_code AS category, v.driver,
    coalesce(v.plate, CASE v.plate_status WHEN 'pending' THEN 'En trámite' ELSE 'Sin placa' END) AS plate,
    t.daily::text AS daily, trim_scale(s.rate::numeric)::text AS rate, tenant.admission_quote_key AS key,
    (t.daily::numeric * CASE WHEN w.overnight THEN 2 ELSE 1 END)::text AS amount,
    CASE WHEN w.overnight THEN 'next_1100_managua' ELSE '24_hours_from_entry' END AS rule,
    w.at::text AS instant,
    CASE WHEN w.overnight THEN
      ((w.stamp::date + CASE WHEN w.stamp::time >= time '23:00' THEN 1 ELSE 0 END + time '11:00')
        AT TIME ZONE 'America/Managua')
      ELSE w.at + interval '24 hours' END::text AS "endsAt",
    EXISTS (SELECT FROM presence p WHERE (p.tenant_id,p.vehicle_id)=(v.tenant_id,v.id))
    OR EXISTS (SELECT FROM visit vi WHERE (vi.tenant_id,vi.vehicle_id)=(v.tenant_id,v.id) AND vi.state='inside')
    OR EXISTS (SELECT FROM daily_coverage dc WHERE (dc.tenant_id,dc.vehicle_id)=(v.tenant_id,v.id)
      AND dc.starts_at <= w.at AND dc.ends_at > w.at)
    OR EXISTS (SELECT FROM vehicle_link l
      WHERE (l.tenant_id,l.vehicle_id)=(v.tenant_id,v.id) AND tstzrange(l.starts_at,l.ends_at,'[)') @> w.at
      AND (EXISTS (SELECT FROM subscription_period sp
        WHERE (sp.tenant_id,sp.subscription_id)=(l.tenant_id,l.subscription_id)
          AND tstzrange(sp.starts_at,sp.ends_at,'[)') @> w.at)
      OR EXISTS (SELECT FROM vehicle_link other
        JOIN presence p ON (p.tenant_id,p.vehicle_id)=(other.tenant_id,other.vehicle_id)
        WHERE (other.tenant_id,other.subscription_id)=(l.tenant_id,l.subscription_id)
          AND other.vehicle_id<>l.vehicle_id AND tstzrange(other.starts_at,other.ends_at,'[)') @> w.at)))
    AS ineligible
  FROM vehicle v JOIN tenant ON tenant.id=v.tenant_id
    LEFT JOIN tariff t ON (t.tenant_id,t.category_code)=(v.tenant_id,v.category_code)
    LEFT JOIN settings s ON s.tenant_id=v.tenant_id CROSS JOIN coverage_window w
  WHERE v.tenant_id=$1 AND v.id=$2`;

function signature(key, payload) {
  return createHmac('sha256', Buffer.from(key, 'hex')).update(payload).digest();
}

function tokenParts(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,600}\.[A-Za-z0-9_-]{43}$/.test(token)) {
    deny(400, 'invalid_request');
  }
  const [payload, encodedMac] = token.split('.');
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { deny(400, 'invalid_request'); }
  if (!Array.isArray(claims) || typeof claims[2] !== 'string' || !uuid.test(claims[2])) {
    deny(400, 'invalid_request');
  }
  return { payload, claims, mac: Buffer.from(encodedMac, 'base64url') };
}

async function admissionTerms(db, actor, vehicleId, instant = null) {
  if (typeof vehicleId !== 'string' || !uuid.test(vehicleId)) deny(400, 'invalid_request');
  const { rows: [terms] } = await db.query(termsQuery, [actor.lot, vehicleId, instant]);
  if (!terms) deny(404, 'vehicle_not_found');
  return terms;
}

function eligibleTerms(terms) {
  if (terms.ineligible) deny(409, 'admission_ineligible');
  if (!terms.rate || !terms.daily || terms.daily === '0' || BigInt(terms.amount) > 9223372036854775807n) {
    deny(503, 'tariff_unavailable');
  }
}

function makeQuote(actor, terms) {
  const { vehicleId, category, daily, amount, rate, rule, key } = terms;
  const claims = [actor.lot, actor.accountId, vehicleId, category, daily, amount, rate, rule];
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const token = payload + '.' + signature(key, payload).toString('base64url');
  return { vehicleId, quoteToken: token, amountDueNio: amount, nioPerUsd: rate, coverageRule: rule };
}

function reviewedQuote(actor, terms, token) {
  const { payload, claims, mac } = tokenParts(token);
  const [lot, account, vehicleId, , , amountDueNio, nioPerUsd, coverageRule] = claims;
  if (!timingSafeEqual(signature(terms.key, payload), mac) || lot !== actor.lot ||
      account !== actor.accountId || vehicleId !== terms.vehicleId) {
    deny(400, 'invalid_request');
  }
  return { vehicleId, quoteToken: token, amountDueNio, nioPerUsd, coverageRule };
}

module.exports = { admissionTerms, eligibleTerms, makeQuote, reviewedQuote, tokenParts, signature };
