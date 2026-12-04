-- Keep signed admission quotes usable across application restarts.
BEGIN;

ALTER TABLE tenant ADD COLUMN admission_quote_key text NOT NULL
    DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
    CHECK (admission_quote_key ~ '^[0-9a-f]{64}$');

COMMIT;
