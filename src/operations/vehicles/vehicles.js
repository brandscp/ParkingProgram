const { AuthError, deny, digest, session } = require('../auth/auth');
const { requireRole, runCommand, uuid } = require('../shared/command');

const roles = ['admin', 'operator'];
const categories = Object.freeze({
  moto: 'Moto / Small', sedan: 'Carro / Sedán', camioneta: 'Camioneta',
  liviano: 'Camión Liviano', grande: 'Camión Grande'
});
const fields = ['driver', 'category', 'plateStatus', 'plate', 'cedula', 'make', 'color', 'description', 'phone'];
const projection = `id AS "vehicleId", driver, category_code AS category,
  plate_status AS "plateStatus", plate, cedula, make, color, description, phone`;
// Use the same PostgreSQL normalization for plates and queries as the schema.
const normalizePlate = parameter => "upper(regexp_replace(" + parameter + ",'[[:space:]]','','g'))";

function record({ vehicleId, ...details }) {
  return { vehicleId, details: Object.fromEntries(Object.entries(details).filter(([, value]) => value !== null)) };
}

function invalidField(field) {
  throw Object.assign(new AuthError(422, 'invalid_vehicle'), { field });
}

function clean(field, value) {
  if (typeof value !== 'string' || value.length > 500 || /[\x00-\x1f\x7f]/.test(value) || !value.trim())
    invalidField(field);
  return value.trim();
}

function vehicleOperations(pool) {
  // shortcut: one loopback app process owns these counters, use a shared limiter if the app runs multiple processes.
  const searches = new Map();
  const windowMs = 60_000;
  let sweepAt = 0;

  function limitSearch(actor) {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [key, bucket] of searches) {
        if (bucket.until <= now) searches.delete(key);
      }
      sweepAt = now + windowMs;
    }
    const key = actor.lot + ':' + actor.accountId;
    let bucket = searches.get(key);
    if (!bucket || bucket.until <= now) {
      bucket = { until: now + windowMs, count: 0 };
      searches.set(key, bucket);
    }
    if (bucket.count >= 60) {
      throw Object.assign(new AuthError(429, 'search_rate_limited'),
        { retryAfter: Math.ceil((bucket.until - now) / 1000) });
    }
    bucket.count++;
  }

  async function authorize(token) {
    const actor = await session(pool, token);
    requireRole(actor, roles);
    return actor;
  }

  async function searchVehicles(token, search) {
    const actor = await authorize(token);
    limitSearch(actor);
    if (typeof search !== 'string' || !search.trim() || search.length > 500 || /[\x00-\x1f\x7f]/.test(search))
      deny(400, 'invalid_request');
    const { rows } = await pool.query(
      `SELECT ${projection} FROM vehicle WHERE tenant_id=$1 AND
        ((${normalizePlate('$2')} <> '' AND strpos(plate,${normalizePlate('$2')}) > 0) OR
         strpos(lower(cedula),lower($2)) > 0)
        ORDER BY plate NULLS LAST, cedula, driver, id`, [actor.lot, search.trim()]);
    return { actor, vehicles: rows.map(record) };
  }

  async function getVehicle(token, vehicleId) {
    const actor = await authorize(token);
    if (typeof vehicleId !== 'string' || !uuid.test(vehicleId)) deny(400, 'invalid_request');
    const { rows: [row] } = await pool.query(
      `SELECT ${projection} FROM vehicle WHERE tenant_id=$1 AND id=$2`, [actor.lot, vehicleId]);
    if (!row) deny(404, 'not_found');
    const vehicle = record(row);
    return { vehicle, actor, etag: '"' + digest(JSON.stringify(vehicle)).toString('hex') + '"' };
  }

  async function registerVehicle(token, key, details) {
    return runCommand(pool, token, roles, key, 'registerVehicle', async db => {
      if (!details || Object.keys(details).some(field => !fields.includes(field))) deny(400, 'invalid_request');
      const data = Object.fromEntries(fields.filter(field => Object.hasOwn(details, field))
        .map(field => [field, clean(field, details[field])]));
      if (!data.driver) invalidField('driver');
      if (!Object.hasOwn(categories, data.category)) invalidField('category');
      if (!['plated', 'none', 'pending'].includes(data.plateStatus)) invalidField('plateStatus');
      if (data.plateStatus === 'plated') {
        if (!data.plate) invalidField('plate');
        const { rows: [{ plate }] } = await db.query(
          `SELECT ${normalizePlate('$1')} AS plate`, [data.plate]);
        if (!plate) invalidField('plate');
        data.plate = plate;
      } else {
        if (data.plate) invalidField('plate');
        for (const field of ['cedula', 'make', 'color', 'description']) {
          if (!data[field]) invalidField(field);
        }
      }
      return data;
    }, async (db, actor, input) => {
      const { rows: [result] } = await db.query(
        `INSERT INTO vehicle (tenant_id,plate,driver,category_code,plate_status,cedula,make,color,description,phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (tenant_id,plate) DO NOTHING RETURNING id AS "vehicleId"`,
        [actor.lot, input.plate, input.driver, input.category, input.plateStatus,
          input.cedula, input.make, input.color, input.description, input.phone]);
      if (!result) deny(409, 'duplicate_plate');
      return { result, response: result };
    }, async (db, actor, result) => {
      const found = await db.query('SELECT id FROM vehicle WHERE tenant_id=$1 AND id=$2',
        [actor.lot, result.vehicleId]);
      if (!found.rowCount) deny(409, 'operation_removed_by_restore');
      return result;
    });
  }

  return { authorize, searchVehicles, getVehicle, registerVehicle };
}

module.exports = { vehicleOperations, categories, fields };
