# ParkingProgram system constitution

[AGENTS.md](AGENTS.md) is the repository-wide implementation guide. Apply these
course requirements to every change.

- Work contract-first. Validate and commit changes to [OpenAPI](docs/openapi.json)
  and the schema before generating or changing affected controllers. Keep every
  endpoint consistent with its declared request, response, and security contract.
- Authorize each row from the active server-side session. Never trust a tenant
  identifier supplied by the client. Apply lot scope to reads, writes, joins,
  aggregates, exports, and replays. Give missing and foreign objects equivalent
  missing-object responses.
- Bind untrusted values exclusively through PostgreSQL parameters. Use fixed
  statements and allowlisted identifiers. Keep business writes atomic on one
  connection under the [database write protocol](docs/architecture/database.md#write-protocol-and-indexes).
- Use HTTPS and host-only cookies with `Secure`, `HttpOnly`, and
  `SameSite=Strict`. Require trusted origins and session-bound CSRF protection
  for authenticated mutations. Keep rate limits and restricted sessions enforced.
- Obtain approval for the [dependency RFC](docs/dependency-review/README.md)
  before adopting a backend dependency. Use synthetic data for security testing.
  Keep secrets, session artifacts, and personal information out of logs.
