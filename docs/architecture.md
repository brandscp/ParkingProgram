# Architecture — working draft

<!-- Defines the design-phase baseline and tracks decisions still to develop. -->

## Status and authority

The PRD governs business rules, permissions, and acceptance. This architecture
records the technical baseline for the [implementation roadmap](../ROADMAP.md).

Accepted technology direction: JavaScript, Node.js with Express, PostgreSQL, and
server-rendered HTML/CSS pages with browser JavaScript for interactions. This
supersedes the earlier React/TypeScript/Vite/Tailwind direction. Both
contributors know JavaScript; React and TypeScript are outside the agreed stack.
M3 selects PostgreSQL 17 and psql. D-04 below records the selected M4 versions
and outstanding dependency checks.

The course presentation comes first. Use a local synthetic demonstration over
trusted HTTPS. Windows installation and full client acceptance follow the course
delivery. [Course alignment](course-alignment.md) tracks academic obligations
and pending evidence.

The [SRS](SRS.md) adds system requirements and required tenant isolation.
Brandon owns planning and design alone under the
[roadmap](planning-design-roadmap.md); his partner joins during implementation.
This does not assign implementation tasks.

## Development environments and release requirements

Development takes place on Linux and Windows. Brandon develops primarily on
Linux and uses Windows through dual boot for Windows-specific installation,
service configuration, integration work, and verification. His partner develops
on Windows. Both environments must use compatible Node.js and PostgreSQL
versions and the same dependency lockfile; M4 verifies the selected versions
during dependency review.

Production targets a Windows 11 host running PostgreSQL and application
services, accessed through Chrome or Edge over the local network.

Before client delivery, verify installation and critical workflows on
Windows 11. Verification must cover automatic service startup, LAN access and
login, entry/payment/exit, subscription renewal, concurrent admission
constraints, and backup restoration. Development on either operating system does
not establish that these release checks have passed.

## Proposed deployment

One Windows 11 host runs the application and PostgreSQL as automatically started
services. Express renders pages and serves local static assets and the
same-origin REST API. Chrome and Edge clients access the application over the
local network. Only the backend connects to PostgreSQL; database credentials
never reach browsers.

All frontend assets, including fonts and icons, ship locally. Ordinary
operations require the host and LAN, but not Internet access. The
[Windows deployment walkthrough](windows-deployment.md) specifies LAN
addressing, HTTPS trust, firewall rules, service recovery and updates.

## Application boundaries

- Server-rendered templates: HTML forms, tables, navigation, labels, and server
  results.
- Browser JavaScript: autocomplete, interactive feedback, and selected API
  calls; never authoritative billing, permissions, or confirmation of a
  committed operation.
- Express page handlers and REST controllers: translate HTTP input/output and
  call shared application logic for authentication, authorization, validated
  commands, authoritative billing, transactions, reporting, exports, and backup
  administration.
- PostgreSQL: persistent records, relationships, uniqueness, and transaction
  integrity.
- Background work on the host: midnight backups, missed-run handling, retention,
  and persistent success/failure status independent of browser activity.

Use one application with modules for accounts, vehicles, parking, subscriptions,
collections, shifts/corrections, reporting, and backup administration. Avoid
separate services for these modules. Client previews never authorize payment or
entry.

### Application folder layout

| Path                                | Responsibility                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `src/server.js`                     | Start HTTPS and close the listener and database pool on shutdown.                       |
| `src/app.js`                        | Assemble Express, register middleware and routes, and handle HTTP errors.               |
| `src/config.js`                     | Load and validate configuration.                                                        |
| `src/routes/pages/`                 | Handle page requests and form submissions.                                              |
| `src/routes/api/`                   | Handle JSON requests according to OpenAPI.                                              |
| `src/views/`                        | Keep EJS templates and partials. Escape user-supplied values.                           |
| `src/operations/`                   | Keep business operations shared by both route families, including object authorization. |
| `src/middleware/`                   | Implement request-level session, CSRF and rate-limit checks.                            |
| `src/db/`                           | Keep reusable PostgreSQL pool and transaction code when operations need them.           |
| `src/public/`                       | Serve local CSS, browser JavaScript and runtime assets.                                 |
| `src/worker/`                       | Run maintenance jobs in the separate Windows service process.                           |
| `tests/unit/`, `tests/integration/` | Keep Node tests. SQL migrations and SQL checks stay in root `db/`.                      |

Add a directory when it receives its first file. C01 keeps the pool in
`server.js` for its startup check. Page and API handlers translate requests and
call the same operation. The operation applies business rules and the
[database write protocol](database.md#write-protocol-and-indexes).

## Pages, REST contracts, and security

Implement a real REST API for the parking workflows alongside server-rendered
pages. Page/form handlers and API controllers call the same application logic;
neither duplicates billing rules nor bypasses authorization or transaction
rules. Page handlers can call that logic directly without an HTTP call to the
same server. Apply request validation and authentication/authorization
middleware to both entry points, and enforce object permissions in shared
operations as well.

Before AI-generated backend endpoints, validate and commit the 3NF database
schema and `docs/openapi.json`. Define API operations, request/response schemas,
authentication, permissions, errors, and retry/idempotency behavior before their
controllers. Document page/form routes and their mapping to contracted
operations; keep API signatures consistent with OpenAPI and record the
contract-first Git history.

D-04 below specifies session storage and expiry. Meet the course requirements
for Argon2 or BCrypt password hashes and auth cookies with HttpOnly, Secure, and
SameSite=Strict. Use the
[LAN HTTPS trust procedure](windows-deployment.md#3-issue-https-trust-and-open-the-lan-listener)
before deployment. Include CSRF protection for cookie-authenticated mutations,
escaped template output, parameterized database queries, explicit allowed
origins, security headers, rate limiting, and consistent error handling. Exact
implementations remain to be designed and verified.

## Deployment scope and required tenant isolation

The client deployment remains one local parking lot under the PRD. Brandon
confirmed on 2026-11-20 that `tenant_id` and tenant isolation are required for
course alignment. Include tenant ownership in physical schema and API design;
the requirement does not add tenant selection, a global administrator UI,
customer registration, or shared production hosting.

Derive the parking-lot identity from authenticated user membership,
independently of the user's identifier. Enforce isolation in queries,
relationships, uniqueness rules, exports, and recovery boundaries. Specify the
administrator scope and cross-tenant denial evidence using two synthetic
tenants. Each account has one fixed tenant. Logins are unique across the
installation. A local maintenance operator provisions the lot and three PRD
accounts. The browser cannot supply membership or select another lot. A lookup
for B's vehicle by A's operator or administrator searches only A and yields no
record. A child row attempting to link to B also fails its composite foreign
key.

### Operation and object permissions

| Operation                                                                        | Operator                                                                                                                                                              | Tenant administrator                                                                                                                                                                                |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicle lookup/edit, ordinary movements, alerts, capacity and paid subscriptions | Within own lot. Collections require own open shift                                                                                                                    | Within own lot. Collections use administrator attribution                                                                                                                                           |
| Open/close or read shift summary                                                 | Own current shift, including after midnight. May view the summary at close                                                                                            | All lot shifts, including unresolved shifts                                                                                                                                                         |
| Correction                                                                       | Look up one own receipt by exact receipt ID, including after shift close, and request correction with a reason. Historical lists and revenue totals remain restricted | Review, decide, link adjustment/replacement and record actual refund                                                                                                                                |
| Setup, tariff/fund/capacity changes, reconcile presence, confirm paper departure | Denied                                                                                                                                                                | Allowed for own lot. Fully paid exit remains mandatory                                                                                                                                              |
| Reports, historical searches, Excel, snapshot status/export/restore              | Denied                                                                                                                                                                | Own lot only. Confirm selected snapshot before restore                                                                                                                                              |
| Change own password or log out                                                   | Own session/account                                                                                                                                                   | Own session/account                                                                                                                                                                                 |
| Reset another account, provision or reassign membership                          | Denied                                                                                                                                                                | Reset an operator password within own lot. Only Brandon, through local maintenance, can reset the administrator password. Local maintenance handles provisioning. No web role can reassign a tenant |
| Retry/result recovery                                                            | Own operation, subject to current object permissions                                                                                                                  | Same rule                                                                                                                                                                                           |

Separate the host service's filesystem authority from a tenant administrator's
business authorization. Export/restore uses tenant-bound snapshot IDs and a
service-selected host path. Reject foreign snapshots before opening the file.
The USB artifact contains one lot. The administrator can complete restore
through the basic recovery screen without a second person approving it. During
restore, stop operations, verify tenant, schema, integrity and login uniqueness
in staging, then replace only that tenant's data atomically through a dedicated
maintenance role. Preserve all other lots and the external audit journal,
invalidate restored sessions, and verify before reopening. A failed check aborts
the restore.

### Data transactions and remaining work

The [physical design](database.md#write-protocol-and-indexes) owns write
serialization, retries, immutable history and SQL verification. The lot row
serializes commands, so two devices seeing one covered space must recheck
occupancy after acquiring that lock. The second command fails or offers general
parking under the existing PRD rule.

Agreed on 2026-11-22 for M4 verification: Node.js 24.22.3 LTS, Express 5.3.0,
EJS 7.0.2 with escaped interpolation, pg 8.23.1 for parameterized SQL, and
PostgreSQL/psql 17.12. M3 tested 17.11. Use npm with one committed
package-lock.json and npm ci for reproducible installs. Use Argon2id through the
argon2 package and PostgreSQL-backed opaque sessions in HttpOnly, Secure,
SameSite=Strict cookies. The [dependency review](dependency-review/README.md)
pins argon2 0.45.2 and records the four-package audit and Linux smoke check.
Windows verification remains pending.

M4 session lifecycle: Store only the session token digest. Rotate on login,
revoke on logout/password change/reset, expire after 30 minutes idle or 16 hours
absolute. Reauthentication during a night shift preserves the open shift. The
reset procedure for either authorized actor requires in-person identity
confirmation, a temporary credential and a required password change before
ordinary access. Review hashing settings and advisories before installation.
[Node release schedule](https://nodejs.org/en/about/previous-releases)

The [session contract](openapi.json) maps JSON login, current session and logout
to POST, GET and DELETE /api/session. GET /login renders the form; POST /login
verifies the trusted origin and invokes the same sign-in operation. POST /logout
uses a session-bound form token and origin check before revocation. Session
responses use Cache-Control: no-store. Restricted sessions permit only session
lookup, password change and logout. GET /account/password renders the
own-password form. POST /account/password passes its protected form inputs to
the same operation as POST /api/me/password. On success, redirect the browser to
login. A failed credential check leaves the current password, sessions and any
open shift intact. If confirmation is lost, try signing in with the new
password. An administrator can issue a temporary credential once for an active
operator in the same lot after in-person confirmation. Store only its hash,
revoke the operator’s sessions and preserve the shift. A new password accepts
15–128 Unicode characters including spaces and must differ from the current
credential. [M4 review and shared HTTP rules](m4-review.md)

The agreed paid-admission contract covers quoting and confirming uncovered daily
admission in general parking. Both page and JSON handlers use the same
application operation. On confirmation, check for a committed request ID before
comparing the quote with current terms. If the price changed, return the revised
quote without writing business records and require explicit confirmation with a
new request ID. Page mapping for review: POST /parking/daily-admissions/quote
renders the review form; POST /parking/daily-admissions submits its hidden quote
token, request ID and CSRF token to the shared operation. An uncertain result
keeps the original ID and inputs for retry.

Brandon has Windows 11 host administrator access during installation or
maintenance and can configure the parking router. Ordinary operation and
scheduled backups are designed to run without his login or recurring paid
support. Confirm who will be available for maintenance that requires Windows
administrator access before client go-live.

D-05 specifies a router-reserved LAN address, a local DNS name where supported
or a reserved IP URL, and HTTPS issued by the installation's offline CA.
PostgreSQL listens only on loopback. Application, PostgreSQL and maintenance run
as separate automatic Windows services with scoped ACLs. The
[installation and trust procedure](windows-deployment.md) covers setup, renewal,
startup and updates. The [recovery procedure](windows-recovery.md) specifies
encrypted snapshots, midnight catch-up, retention, USB failure, scoped
replacement and interruption recovery. It includes the SQL changes needed before
restore implementation and the Windows release checks.
