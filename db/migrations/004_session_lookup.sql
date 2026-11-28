-- Resolve an opaque session cookie before its lot is known.
BEGIN;
CREATE UNIQUE INDEX app_session_token_lookup ON app_session (token_hash);
COMMIT;
