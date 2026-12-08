# ParkingProgram agent instructions

<!-- Entry point for coding agents working in this repository. -->

Use [ROADMAP.md](ROADMAP.md) for delivery order and the shared board for live ownership.

## Implementation rules

Use `docs/requirements/PRD.md` for business rules, `docs/requirements/SRS.md` for system requirements, `docs/openapi.json` for HTTP and `db/migrations` for the physical schema. Commit and validate changes to the schema and contract before generating affected controllers. Map HTML forms and JSON endpoints to the same authorized application operation.

Derive the actor, lot and role from an active server-side session. Scope every object, join, aggregate, export, background action and lookup to the authorized lot. Check ownership again in the application operation. Return the same missing-object result for absent and foreign records. Enforce restricted sessions even on direct API calls.

Bind every database value through pg parameters. Use fixed SQL statements and allowlisted sort/filter choices. Keep every business mutation on one PostgreSQL connection in one transaction using the write protocol in `docs/architecture/database.md`. Authorize replays, prevent duplicate effects and return success only after commit.

Store Argon2id password hashes and opaque session-token digests. Use HTTPS and host-only Secure, HttpOnly, SameSite=Strict cookies. Check trusted origins and session-bound CSRF tokens on authenticated changes. Apply input validation, rate limits, security headers and safe error handling. Keep credentials, tokens, and personal data out of diagnostic logs. Escape user text in HTML.

Add schema changes as new numbered, atomic migrations. Follow the [database migration workflow](docs/database-setup.md#add-a-migration) and verify the upgrade and fresh setup before generating affected controllers.

Document and audit new backend dependencies before adoption. Use synthetic lot and account data for verification. Keep design evidence, runtime test results and Windows recovery results separately identifiable.
