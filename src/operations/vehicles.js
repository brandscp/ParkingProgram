const { deny, digest, session } = require('./auth');
const { requireRole, runCommand, uuid } = require('./command');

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

function clean(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\x00-\x1f\x7f]/.test(value))
    deny(422, 'invalid_vehicle');
  const trimmed = value.trim();
  if (!trimmed) deny(422, 'invalid_vehicle');
  return trimmed;
}

function vehicleOperations(pool) {
  async function authorize(token) {
    const actor = await session(pool, token);
    requireRole(actor, roles);
    return actor;
  }

  async function searchVehicles(token, search) {
    const actor = await authorize(token);
    if (typeof search !== 'string' || !search.trim() || search.length > 500 || /[\x00-\x1f\x7f]/.test(search))
      deny(400, 'invalid_request');
    const { rows } = await pool.query(
      `SELECT ${projection} FROM vehicle WHERE tenant_id=$1 AND
        ((${normalizePlate('$2')} <> '' AND strpos(plate,${normalizePlate('$2')}) > 0) OR
         strpos(lower(cedula),lower($2)) > 0)
        ORDER BY plate NULLS LAST, cedula, driver, id`, [actor.lot, search.trim()]);
    return rows.map(record);
  }

  async function getVehicle(token, vehicleId) {
    const actor = await authorize(token);
    if (typeof vehicleId !== 'string' || !uuid.test(vehicleId)) deny(400, 'invalid_request');
    const { rows: [row] } = await pool.query(
      `SELECT ${projection} FROM vehicle WHERE tenant_id=$1 AND id=$2`, [actor.lot, vehicleId]);
    if (!row) deny(404, 'not_found');
    const vehicle = record(row);
    return { vehicle, etag: '"' + digest(JSON.stringify(vehicle)).toString('hex') + '"' };
  }

  async function registerVehicle(token, key, details) {
    return runCommand(pool, token, roles, key, 'registerVehicle', async db => {
      if (!details || Object.keys(details).some(field => !fields.includes(field))) deny(400, 'invalid_request');
      const data = Object.fromEntries(fields.filter(field => Object.hasOwn(details, field))
        .map(field => [field, clean(details[field])]));
      if (!data.driver || !Object.hasOwn(categories, data.category) ||
          !['plated', 'none', 'pending'].includes(data.plateStatus)) deny(422, 'invalid_vehicle');
      if (data.plateStatus === 'plated') {
        if (!data.plate) deny(422, 'invalid_vehicle');
        const { rows: [{ plate }] } = await db.query(
          `SELECT ${normalizePlate('$1')} AS plate`, [data.plate]);
        if (!plate) deny(422, 'invalid_vehicle');
        data.plate = plate;
      } else if (data.plate || !data.cedula || !data.color || !data.description || !data.make) {
        deny(422, 'invalid_vehicle');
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
