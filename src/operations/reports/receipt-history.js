const { authorize } = require('../admissions/admissions');
const { requireRole, uuid } = require('../shared/command');

const pageSize = 25;
const managuaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Managua', year: 'numeric', month: '2-digit', day: '2-digit'
});

function validDate(value) {
  return typeof value === 'string' && /^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function receiptHistoryOperations(pool) {
  async function history(token, { date, search, page } = {}) {
    const actor = await authorize(pool, token);
    requireRole(actor, ['admin']);
    const today = managuaDate.format(new Date());
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
    const validDay = date === undefined || validDate(date);
    const validSearch = search === undefined ||
      (typeof search === 'string' && search.length <= 80 && !/[\x00-\x1f\x7f]/.test(search));
    const validPage = page === undefined || (typeof page === 'string' && /^[1-9][0-9]{0,5}$/.test(page));
    const filters = { date: validDay && date !== undefined ? date : today, search: validSearch ? (search ?? '').trim() : '' };
    const model = { actor, today, yesterday, filters };
    if (!validDay || !validSearch || !validPage) {
      const error = !validDay ? 'Seleccione una fecha válida.' :
        !validSearch ? 'Ingrese una placa o ID de hasta 80 caracteres.' : 'Seleccione una página válida.';
      return { ...model, error };
    }
    const receiptId = uuid.test(filters.search) ? filters.search : null;
    const { rows: [result] } = await pool.query(`
      WITH filtered AS MATERIALIZED (
        SELECT c.tenant_id, c.id, c.recorded_at, c.service_nio
        FROM collection c
        WHERE c.tenant_id = $1
          AND c.recorded_at >= ($2::date::timestamp AT TIME ZONE 'America/Managua')
          AND c.recorded_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Managua')
          AND ($3 = '' OR c.id = $4::uuid OR EXISTS (
            SELECT 1 FROM allocation a
            JOIN charge ch ON (ch.tenant_id,ch.id) = (a.tenant_id,a.charge_id)
            JOIN visit v ON (v.tenant_id,v.id) = (ch.tenant_id,ch.visit_id)
            WHERE (a.tenant_id,a.collection_id) = (c.tenant_id,c.id)
              AND strpos(upper(v.plate_snapshot), upper(regexp_replace($3, '[[:space:]]', '', 'g'))) > 0
          ))
      ), totals AS (
        SELECT count(*) AS count, coalesce(sum(service_nio), 0)::text AS "totalNio",
          greatest(1, (count(*) + $5 - 1) / $5) AS pages FROM filtered
      ), pagination AS (
        SELECT *, least($6::bigint, pages) AS page FROM totals
      ), visible AS (
        SELECT * FROM filtered ORDER BY recorded_at DESC, id DESC
        LIMIT $5 OFFSET (SELECT (page - 1) * $5 FROM pagination)
      )
      SELECT count, "totalNio", pages, page, coalesce((
        SELECT jsonb_agg(jsonb_build_object('id', c.id, 'issuedAt', c.recorded_at,
          'amountNio', c.service_nio::text, 'plates', details.plates, 'kinds', details.kinds)
          ORDER BY c.recorded_at DESC, c.id DESC)
        FROM visible c CROSS JOIN LATERAL (
          SELECT array_agg(DISTINCT v.plate_snapshot ORDER BY v.plate_snapshot)
            FILTER (WHERE v.plate_snapshot IS NOT NULL) AS plates,
            array_agg(DISTINCT ch.kind ORDER BY ch.kind) AS kinds
          FROM allocation a
          JOIN charge ch ON (ch.tenant_id,ch.id) = (a.tenant_id,a.charge_id)
          LEFT JOIN visit v ON (v.tenant_id,v.id) = (ch.tenant_id,ch.visit_id)
          WHERE (a.tenant_id,a.collection_id) = (c.tenant_id,c.id)
        ) details
      ), '[]'::jsonb) AS receipts
      FROM pagination`, [actor.lot, filters.date, filters.search, receiptId, pageSize, page ?? '1']);
    return { ...model, result };
  }
  return { history };
}

module.exports = { receiptHistoryOperations };
