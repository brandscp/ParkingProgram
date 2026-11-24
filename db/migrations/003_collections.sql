BEGIN;

CREATE FUNCTION check_collection() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    lot uuid := NEW.tenant_id;
    receipt collection%ROWTYPE;
    tendered numeric;
    allocated numeric;
BEGIN
    IF TG_TABLE_NAME = 'collection' THEN
        receipt := NEW;
    ELSE
        SELECT * INTO STRICT receipt FROM collection
        WHERE tenant_id = lot AND id = NEW.collection_id;
    END IF;
    SELECT sum(amount * CASE WHEN currency = 'USD' THEN receipt.rate ELSE 1 END)
    INTO tendered FROM tender WHERE tenant_id = lot AND collection_id = receipt.id;
    SELECT sum(amount) INTO allocated FROM allocation WHERE tenant_id = lot AND collection_id = receipt.id;
    IF allocated IS DISTINCT FROM receipt.service_nio::numeric OR tendered IS NULL OR
       tendered < allocated OR round(tendered - allocated) <> receipt.change_nio OR
       receipt.change_nio - (tendered - allocated) <> receipt.rounding_delta THEN
        RAISE EXCEPTION 'collection does not balance' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER balanced_receipt AFTER INSERT ON collection
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_collection();
CREATE CONSTRAINT TRIGGER balanced_tender AFTER INSERT ON tender
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_collection();
CREATE CONSTRAINT TRIGGER balanced_allocation AFTER INSERT ON allocation
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_collection();

-- The tenant write lock also serializes credits against the same source.
CREATE FUNCTION check_credit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source_amount bigint;
    destination_amount bigint;
BEGIN
    SELECT a.amount INTO source_amount FROM allocation a
    JOIN charge c ON (c.tenant_id,c.id) = (a.tenant_id,a.charge_id)
    WHERE a.tenant_id = NEW.tenant_id AND a.id = NEW.allocation_id AND c.kind IN ('daily','overstay');
    SELECT due INTO destination_amount FROM charge
    WHERE tenant_id = NEW.tenant_id AND id = NEW.charge_id AND kind = 'subscription';
    IF source_amount IS NULL OR destination_amount IS NULL OR
       (NEW.reverses IS NOT NULL AND NOT EXISTS (
            SELECT FROM credit c WHERE c.tenant_id = NEW.tenant_id AND c.id = NEW.reverses
            AND c.reverses IS NULL AND c.id <> NEW.id AND c.amount = NEW.amount
            AND c.allocation_id = NEW.allocation_id AND c.charge_id = NEW.charge_id
            AND c.eligible_from = NEW.eligible_from AND c.eligible_until = NEW.eligible_until
       )) OR EXISTS (
            SELECT FROM credit WHERE tenant_id = NEW.tenant_id AND allocation_id = NEW.allocation_id
            HAVING sum(CASE WHEN reverses IS NULL THEN amount ELSE -amount END) > source_amount
       ) OR EXISTS (
            SELECT FROM credit WHERE tenant_id = NEW.tenant_id AND charge_id = NEW.charge_id
            HAVING sum(CASE WHEN reverses IS NULL THEN amount ELSE -amount END) > destination_amount
       ) THEN
        RAISE EXCEPTION 'invalid credit or credit exceeds available value' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER valid_credit AFTER INSERT ON credit
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_credit();

-- Posted money and frozen closes are append-only for ordinary SQL writers.
CREATE FUNCTION reject_history_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'posted history is immutable' USING ERRCODE = '23514';
END;
$$;
DO $$
DECLARE
    relation_name text;
BEGIN
    FOREACH relation_name IN ARRAY ARRAY['collection','tender','allocation','credit',
        'adjustment','refund','shift_close','operation_result','presence_event'] LOOP
        EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON %I
            FOR EACH ROW EXECUTE FUNCTION reject_history_edit()', relation_name);
    END LOOP;
END;
$$;

COMMIT;
