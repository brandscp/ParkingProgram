BEGIN;

-- The command takes the tenant lock before reading a quote or changing rows.
-- Deferred checks see the final state of a multi-row renewal or admission.
CREATE FUNCTION check_admission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    lot uuid := COALESCE(NEW.tenant_id, OLD.tenant_id);
    checked_at timestamptz := clock_timestamp();
BEGIN
    IF (SELECT count(*) FROM presence WHERE tenant_id = lot AND area = 'covered') >
       (SELECT capacity FROM settings WHERE tenant_id = lot) OR
       (EXISTS (SELECT FROM presence WHERE tenant_id = lot) AND
        NOT EXISTS (SELECT FROM settings WHERE tenant_id = lot)) THEN
        RAISE EXCEPTION 'covered capacity or settings invalid' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT l.subscription_id FROM vehicle_link l
        JOIN presence p USING (tenant_id, vehicle_id)
        WHERE l.tenant_id = lot AND tstzrange(l.starts_at,l.ends_at,'[)') @> checked_at
        GROUP BY l.subscription_id HAVING count(DISTINCT l.vehicle_id) > 1
    ) THEN
        RAISE EXCEPTION 'two linked vehicles present' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION check_entitlements() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    lot uuid := COALESCE(NEW.tenant_id, OLD.tenant_id);
BEGIN
    IF EXISTS (
        SELECT FROM subscription_period p
        WHERE p.tenant_id = lot AND NOT COALESCE((
            SELECT range_agg(tstzrange(l.starts_at,l.ends_at,'[)')) @> tstzrange(p.starts_at,p.ends_at,'[)')
            FROM vehicle_link l WHERE (l.tenant_id,l.subscription_id) = (p.tenant_id,p.subscription_id)
        ), false)
    ) OR EXISTS (
        SELECT FROM subscription_period a JOIN subscription_period b
          USING (tenant_id, subscription_id)
        WHERE a.tenant_id = lot AND a.id < b.id AND
          tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(b.starts_at,b.ends_at,'[)')
    ) OR EXISTS (
        SELECT FROM vehicle_link a JOIN vehicle_link b USING (tenant_id,subscription_id,vehicle_id)
        WHERE a.tenant_id = lot AND a.id < b.id AND
          tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(b.starts_at,b.ends_at,'[)')
    ) OR EXISTS (
        SELECT FROM vehicle_link edge JOIN vehicle_link active USING (tenant_id,subscription_id)
        WHERE edge.tenant_id = lot AND tstzrange(active.starts_at,active.ends_at,'[)') @> edge.starts_at
        GROUP BY edge.id HAVING count(*) > 2
    ) OR EXISTS (
        WITH entitlement AS (
            SELECT l.vehicle_id, p.subscription_id,
                   tstzrange(l.starts_at,l.ends_at,'[)') * tstzrange(p.starts_at,p.ends_at,'[)') AS validity
            FROM vehicle_link l JOIN subscription_period p USING (tenant_id,subscription_id)
            WHERE l.tenant_id = lot
        )
        SELECT FROM entitlement a JOIN entitlement b USING (vehicle_id)
        WHERE a.subscription_id < b.subscription_id AND a.validity && b.validity
    ) THEN
        RAISE EXCEPTION 'overlapping entitlement or excessive links' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER occupancy AFTER INSERT OR UPDATE OR DELETE ON presence
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_admission();
CREATE CONSTRAINT TRIGGER capacity_setting AFTER INSERT OR UPDATE OR DELETE ON settings
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_admission();
CREATE CONSTRAINT TRIGGER linked_occupancy AFTER INSERT OR UPDATE OR DELETE ON vehicle_link
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_admission();
CREATE CONSTRAINT TRIGGER link_validity AFTER INSERT OR UPDATE OR DELETE ON vehicle_link
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_entitlements();
CREATE CONSTRAINT TRIGGER period_validity AFTER INSERT OR UPDATE OR DELETE ON subscription_period
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_entitlements();

COMMIT;
