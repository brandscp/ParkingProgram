-- Run once, in order, with psql -X -v ON_ERROR_STOP=1.
BEGIN;

CREATE DOMAIN cordobas AS bigint CHECK (VALUE >= 0);
CREATE DOMAIN exchange_rate AS numeric(15,8) CHECK (VALUE > 0 AND VALUE <> 'NaN');
CREATE DOMAIN parking_area AS text CHECK (VALUE IN ('general', 'covered'));

CREATE TABLE tenant (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE TABLE category (
    code text PRIMARY KEY,
    label text NOT NULL UNIQUE
);
INSERT INTO category VALUES ('moto','Moto / Small'), ('sedan','Carro / Sedán'),
    ('camioneta','Camioneta'), ('liviano','Camión Liviano'), ('grande','Camión Grande');

CREATE TABLE account (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    login text NOT NULL CHECK (login = lower(btrim(login)) AND login <> '') UNIQUE,
    password_hash text NOT NULL,
    password_change_required boolean NOT NULL DEFAULT false,
    role text NOT NULL CHECK (role IN ('admin','operator')),
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE app_session (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    token_hash bytea NOT NULL CHECK (octet_length(token_hash) = 32),
    account_id uuid NOT NULL,
    created_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    PRIMARY KEY (tenant_id, token_hash),
    FOREIGN KEY (tenant_id, account_id) REFERENCES account(tenant_id, id)
);

CREATE TABLE settings (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    capacity integer NOT NULL DEFAULT 20 CHECK (capacity >= 0),
    rate exchange_rate NOT NULL DEFAULT 36.62443,
    change_fund cordobas NOT NULL DEFAULT 200,
    monthly_general cordobas NOT NULL DEFAULT 1500,
    monthly_covered cordobas NOT NULL DEFAULT 2000,
    changed_by uuid NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id),
    FOREIGN KEY (tenant_id, changed_by) REFERENCES account(tenant_id, id)
);

CREATE TABLE tariff (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    category_code text NOT NULL REFERENCES category,
    daily cordobas NOT NULL,
    weekly cordobas NOT NULL,
    changed_by uuid NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, category_code),
    FOREIGN KEY (tenant_id, changed_by) REFERENCES account(tenant_id, id)
);

CREATE TABLE vehicle (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    plate text CHECK (plate <> '' AND plate = upper(regexp_replace(plate,'[[:space:]]','','g'))),
    plate_status text NOT NULL CHECK (plate_status IN ('plated','none','pending')),
    category_code text NOT NULL REFERENCES category,
    driver text NOT NULL CHECK (btrim(driver) <> ''),
    phone text,
    cedula text,
    make text,
    color text,
    description text,
    PRIMARY KEY (tenant_id, id),
    UNIQUE (tenant_id, plate),
    CHECK ((plate IS NOT NULL) = (plate_status = 'plated')),
    CHECK (plate IS NOT NULL OR (coalesce(btrim(cedula),'') <> '' AND coalesce(btrim(make),'') <> '' AND coalesce(btrim(color),'') <> '' AND coalesce(btrim(description),'') <> ''))
);

CREATE TABLE subscription (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE vehicle_link (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz,
    vehicle_id uuid NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, subscription_id) REFERENCES subscription(tenant_id, id),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicle(tenant_id, id),
    CHECK (ends_at > starts_at)
);

CREATE TABLE subscription_period (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    plan text NOT NULL CHECK (plan IN ('weekly','monthly_general','monthly_covered')),
    price cordobas NOT NULL,
    origin text NOT NULL CHECK (origin IN ('purchase','renewal','onboarding')),
    actor_id uuid NOT NULL,
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, subscription_id) REFERENCES subscription(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id),
    CHECK (ends_at > starts_at)
);

CREATE INDEX link_by_subscription ON vehicle_link (tenant_id, subscription_id, starts_at);
CREATE INDEX link_by_vehicle ON vehicle_link (tenant_id, vehicle_id, starts_at);
CREATE INDEX period_by_subscription ON subscription_period (tenant_id, subscription_id, ends_at);

CREATE TABLE visit (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    vehicle_id uuid NOT NULL,
    entered_at timestamptz NOT NULL,
    entry_actor uuid NOT NULL,
    exit_at timestamptz,
    exit_actor uuid,
    state text NOT NULL CHECK (state IN ('inside','exited','reconciled')),
    plate_snapshot text NOT NULL,
    category_code text NOT NULL REFERENCES category,
    daily_rate cordobas NOT NULL,
    coverage_id uuid,
    period_id uuid,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicle(tenant_id, id),
    FOREIGN KEY (tenant_id, entry_actor) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, exit_actor) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, period_id) REFERENCES subscription_period(tenant_id, id),
    UNIQUE (tenant_id, vehicle_id, id),
    CHECK (num_nonnulls(coverage_id,period_id) = 1),
    CHECK ((state = 'exited') = (exit_at IS NOT NULL) AND (exit_at IS NULL) = (exit_actor IS NULL) AND exit_at >= entered_at)
);

CREATE UNIQUE INDEX one_open_visit ON visit (tenant_id, vehicle_id) WHERE state = 'inside';
CREATE INDEX visit_history ON visit (tenant_id, entered_at);

CREATE TABLE daily_coverage (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    vehicle_id uuid NOT NULL,
    origin_visit uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    multiplier smallint NOT NULL CHECK (multiplier IN (1,2)),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicle(tenant_id, id),
    UNIQUE (tenant_id, origin_visit),
    UNIQUE (tenant_id, vehicle_id, id),
    FOREIGN KEY (tenant_id, vehicle_id, origin_visit) REFERENCES visit(tenant_id, vehicle_id, id)
);

ALTER TABLE visit ADD FOREIGN KEY (tenant_id, vehicle_id, coverage_id) REFERENCES daily_coverage(tenant_id, vehicle_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE presence_event (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    vehicle_id uuid NOT NULL,
    visit_id uuid,
    actor_id uuid NOT NULL,
    recorded_at timestamptz NOT NULL,
    kind text NOT NULL CHECK (kind IN ('entry','exit','move','reconcile','paper_departure')),
    prior_area parking_area,
    next_area parking_area,
    reason text,
    ledger_ref text,
    settlement_confirmed boolean NOT NULL DEFAULT false,
    plate_snapshot text NOT NULL,
    category_code text NOT NULL REFERENCES category,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicle(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id),
    UNIQUE (tenant_id, vehicle_id, id),
    FOREIGN KEY (tenant_id, vehicle_id, visit_id) REFERENCES visit(tenant_id, vehicle_id, id),
    CHECK (prior_area IS DISTINCT FROM next_area),
    CHECK (kind NOT IN ('reconcile','paper_departure') OR coalesce(btrim(reason),'') <> ''),
    CHECK ((kind = 'paper_departure') = settlement_confirmed),
    CHECK (kind <> 'paper_departure' OR (visit_id IS NULL AND next_area IS NULL)),
    CHECK (kind <> 'entry' OR (visit_id IS NOT NULL AND prior_area IS NULL)),
    CHECK (kind <> 'exit' OR (visit_id IS NOT NULL AND next_area IS NULL)),
    CHECK (kind <> 'move' OR (prior_area IS NOT NULL AND next_area IS NOT NULL))
);

CREATE TABLE presence (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    vehicle_id uuid NOT NULL,
    visit_id uuid,
    event_id uuid NOT NULL,
    area parking_area NOT NULL,
    billing text NOT NULL CHECK (billing IN ('ordinary','paper')),
    PRIMARY KEY (tenant_id, vehicle_id),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicle(tenant_id, id),
    FOREIGN KEY (tenant_id, vehicle_id, visit_id) REFERENCES visit(tenant_id, vehicle_id, id),
    FOREIGN KEY (tenant_id, vehicle_id, event_id) REFERENCES presence_event(tenant_id, vehicle_id, id),
    CHECK ((billing = 'ordinary') = (visit_id IS NOT NULL))
);

CREATE TABLE operation_result (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    actor_id uuid NOT NULL,
    request_key uuid NOT NULL,
    command text NOT NULL,
    payload_digest bytea NOT NULL CHECK (octet_length(payload_digest) = 32),
    result jsonb NOT NULL,
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, actor_id, request_key),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id)
);

CREATE TABLE shift (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    scheduled_start timestamptz NOT NULL,
    scheduled_end timestamptz NOT NULL CHECK (scheduled_end > scheduled_start),
    opened_at timestamptz NOT NULL,
    closed_at timestamptz CHECK (closed_at >= opened_at),
    closed_by uuid,
    resolution_reason text,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, operator_id) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, closed_by) REFERENCES account(tenant_id, id),
    UNIQUE (tenant_id, operator_id, id),
    CHECK ((closed_by IS NULL) = (closed_at IS NULL))
);

CREATE UNIQUE INDEX one_open_shift ON shift (tenant_id) WHERE closed_at IS NULL;

CREATE TABLE shift_close (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    shift_id uuid NOT NULL,
    cash_nio cordobas NOT NULL,
    cash_usd numeric(16,2) NOT NULL CHECK (cash_usd >= 0 AND cash_usd <> 'NaN'),
    transfer_nio cordobas NOT NULL,
    transfer_usd numeric(16,2) NOT NULL CHECK (transfer_usd >= 0 AND transfer_usd <> 'NaN'),
    change_nio cordobas NOT NULL,
    fund cordobas NOT NULL,
    PRIMARY KEY (tenant_id, shift_id),
    FOREIGN KEY (tenant_id, shift_id) REFERENCES shift(tenant_id, id)
);

CREATE TABLE charge (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    visit_id uuid,
    period_id uuid,
    kind text NOT NULL CHECK (kind IN ('daily','overstay','subscription')),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    unit_price cordobas NOT NULL,
    due cordobas NOT NULL,
    superseded_by uuid,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, visit_id) REFERENCES visit(tenant_id, id),
    FOREIGN KEY (tenant_id, period_id) REFERENCES subscription_period(tenant_id, id),
    FOREIGN KEY (tenant_id, superseded_by) REFERENCES charge(tenant_id, id),
    CHECK (num_nonnulls(visit_id,period_id) = 1 AND (kind = 'subscription') = (period_id IS NOT NULL)),
    CHECK (superseded_by <> id)
);

CREATE TABLE collection (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL,
    shift_id uuid,
    recorded_at timestamptz NOT NULL,
    service_nio cordobas NOT NULL CHECK (service_nio > 0),
    rate exchange_rate NOT NULL,
    change_nio cordobas NOT NULL,
    rounding_delta numeric(12,10) NOT NULL CHECK (rounding_delta > -0.5 AND rounding_delta <= 0.5),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id, shift_id) REFERENCES shift(tenant_id, operator_id, id)
);

CREATE INDEX collection_history ON collection (tenant_id, recorded_at);

CREATE TABLE tender (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    collection_id uuid NOT NULL,
    method text NOT NULL CHECK (method IN ('cash','transfer')),
    currency text NOT NULL CHECK (currency IN ('NIO','USD')),
    amount numeric(16,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'),
    bank text CHECK (bank IN ('BAC','Lafise')),
    reference text,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, collection_id) REFERENCES collection(tenant_id, id),
    CHECK ((method = 'transfer') = (bank IS NOT NULL)),
    CHECK (method = 'transfer' OR reference IS NULL),
    CHECK (currency <> 'NIO' OR amount = trunc(amount))
);

CREATE TABLE allocation (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    collection_id uuid NOT NULL,
    charge_id uuid NOT NULL,
    amount cordobas NOT NULL CHECK (amount > 0),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, collection_id) REFERENCES collection(tenant_id, id),
    FOREIGN KEY (tenant_id, charge_id) REFERENCES charge(tenant_id, id),
    UNIQUE (tenant_id, collection_id, charge_id)
);

CREATE TABLE credit (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    allocation_id uuid NOT NULL,
    charge_id uuid NOT NULL,
    amount cordobas NOT NULL CHECK (amount > 0),
    eligible_from timestamptz NOT NULL,
    eligible_until timestamptz NOT NULL CHECK (eligible_until > eligible_from),
    actor_id uuid NOT NULL,
    recorded_at timestamptz NOT NULL,
    reverses uuid,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, allocation_id) REFERENCES allocation(tenant_id, id),
    FOREIGN KEY (tenant_id, charge_id) REFERENCES charge(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, reverses) REFERENCES credit(tenant_id, id),
    UNIQUE (tenant_id, reverses)
);

CREATE TABLE correction (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    collection_id uuid NOT NULL,
    requester uuid NOT NULL,
    requested_at timestamptz NOT NULL,
    reason text NOT NULL CHECK (btrim(reason) <> ''),
    decision text CHECK (decision IN ('approved','rejected')),
    resolver uuid,
    resolved_at timestamptz,
    decision_reason text,
    replacement_id uuid,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, collection_id) REFERENCES collection(tenant_id, id),
    FOREIGN KEY (tenant_id, requester) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, resolver) REFERENCES account(tenant_id, id),
    FOREIGN KEY (tenant_id, replacement_id) REFERENCES collection(tenant_id, id),
    CHECK (num_nonnulls(decision,resolver,resolved_at,decision_reason) IN (0,4)),
    CHECK (decision_reason IS NULL OR btrim(decision_reason) <> ''),
    CHECK (replacement_id IS NULL OR (decision IS NOT DISTINCT FROM 'approved' AND replacement_id <> collection_id)),
    UNIQUE (tenant_id, replacement_id)
);

CREATE TABLE adjustment (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    correction_id uuid NOT NULL,
    charge_id uuid NOT NULL,
    delta_nio bigint NOT NULL,
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, correction_id) REFERENCES correction(tenant_id, id),
    FOREIGN KEY (tenant_id, charge_id) REFERENCES charge(tenant_id, id)
);

CREATE TABLE refund (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    adjustment_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    amount numeric(16,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'),
    currency text NOT NULL CHECK (currency IN ('NIO','USD')),
    method text NOT NULL CHECK (method IN ('cash','transfer')),
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, adjustment_id) REFERENCES adjustment(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id)
);

CREATE TABLE backup_run (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    started_at timestamptz NOT NULL,
    snapshot_at timestamptz,
    finished_at timestamptz,
    trigger_kind text NOT NULL CHECK (trigger_kind IN ('midnight','startup')),
    status text NOT NULL CHECK (status IN ('running','failed','success')),
    location text,
    digest bytea,
    error_text text,
    PRIMARY KEY (tenant_id, id),
    CHECK ((status = 'running') = (finished_at IS NULL)),
    CHECK (status <> 'success' OR (snapshot_at IS NOT NULL AND location IS NOT NULL AND digest IS NOT NULL AND octet_length(digest) = 32)),
    CHECK (status <> 'failed' OR error_text IS NOT NULL)
);

CREATE TABLE backup_export (
    tenant_id uuid NOT NULL REFERENCES tenant(id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    backup_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    destination text NOT NULL,
    started_at timestamptz NOT NULL,
    finished_at timestamptz,
    error_text text,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, backup_id) REFERENCES backup_run(tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES account(tenant_id, id)
);

COMMIT;
