# Software Requirements Specification

Version 0.2 - review draft, 2026-11-21. Planning and design owner: Brandon. This
draft does not establish design approval, implementation, or test results.

## 1. Purpose, scope, and authority

Specify system behavior needed to implement the [PRD](PRD.md) and satisfy the
[course constraints](course-alignment.md). The complete PRD scope is included;
its billing formulas, tariffs, exclusions, permissions, and acceptance criteria
are incorporated by reference rather than copied here.

- PRD: authority for client scope and operating rules.
- This SRS: system requirements, tenant isolation, failure behavior, and
  verification.
- Course alignment: academic obligations and required submission evidence.
- [Architecture](architecture.md), [database](database.md), and
  [interface design](design.md): mechanisms chosen to meet those requirements.
- [Planning/design roadmap](planning-design-roadmap.md): work order and
  completion checks.

Brandon confirmed on 2026-11-20 that `tenant_id` is required. This adds system
isolation requirements without adding multi-site workflows to the client's UI.
If a proposed design changes client behavior, update the PRD through explicit
agreement before treating that change as a requirement. Proposed details below
remain subject to review; unresolved choices are listed in section 7.

### Requirement sources and status

An obligation need not originate in the PRD to apply to this project. Source
labels distinguish its authority; a design refinement does not become a new
client business rule merely by appearing in this draft.

| Label              | Meaning                                                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client             | Confirmed PRD behavior, referenced by requirement ID.                                                                                                                                                       |
| Course             | External delivery constraints in course alignment: REST/OpenAPI, relational 3NF/foreign keys, transactional execution, specified password hashes/cookies, origin restrictions, headers, and audit evidence. |
| Confirmed decision | Brandon's accepted stack, development environments, and required `tenant_id` isolation.                                                                                                                     |
| Design refinement  | Derived behavior or mechanism recorded in the architecture/interface drafts; review its implementation details without weakening its underlying client/course obligation.                                   |

The source column below uses these labels. Section 4 references the
authoritative PRD text rather than creating duplicate definitions. Draft status
applies to new refinements and unresolved mechanisms, not to confirmed PRD or
course obligations.

## 2. Context and interfaces

Production remains a Windows 11 host with local Chrome/Edge clients. Normal
operation requires the host and LAN, but no Internet connection. Development
uses Linux and Windows. The agreed stack is JavaScript, Express, PostgreSQL,
server-rendered HTML/CSS, and browser JavaScript. These are confirmed
development and architecture decisions, not additional client business
requirements. Exact versions and libraries remain architecture decisions.

A tenant identifies a parking organization, not a user. Isaac's parking lot is
one tenant with the PRD's administrator and two operator accounts. Additional
synthetic tenants are needed for isolation verification; their existence does
not authorize customer self-registration, tenant switching, a global
administrator dashboard, or shared production hosting.

| Interface               | Required behavior or constraint                                                                                                                                                                                     | Source                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Browser pages and forms | Spanish results and role permissions; keyboard access, visible focus, server validation, and useful nonsensitive input retained after failure.                                                                      | Client: AUTH, QUAL-05/07; design refinement: interface brief for focus/input retention and keyboard usability.                     |
| REST API                | Match validated `docs/openapi.json`; define schemas, HTTP statuses, authentication and authorization. Define retry/result-recovery contracts for mutating operations as applicable. Exact paths remain design work. | Course: REST/OpenAPI; design refinement: operation identity and failure handling in architecture/interface briefs.                 |
| PostgreSQL              | Backend-only access; browsers receive no credentials. Use parameter-bound queries, 3NF, explicit foreign keys, and transactional writes.                                                                            | Confirmed decision: PostgreSQL; course: relational schema/query/transaction constraints; design refinement: backend-only boundary. |
| Local/USB backup files  | Administrator-controlled access and truthful completion status. Browser-selected paths must not grant arbitrary host-file access.                                                                                   | Client: BACKUP-01–04; design refinement: host-file access boundary and TEN-06.                                                     |
| Paper ledger            | Current reconciliation and settlement attestation; never invented historical revenue.                                                                                                                               | Client: PARK-09/10.                                                                                                                |

## 3. System requirements

The following are obligations for the design and later implementation.
References identify their source; they are not claims that the obligations are
satisfied.

### Tenant isolation and authorization

| ID     | Requirement                                                                                                                                                                                                                                                                                                                                                                | Source                                                                                                                                                                                           |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TEN-01 | Associate tenant-owned operational, personal, configuration, and financial data with a tenant using `tenant_id`. Document any shared reference data and system-level records explicitly.                                                                                                                                                                                   | Confirmed decision: required tenant_id; course: row authorization.                                                                                                                               |
| TEN-02 | Derive authorized tenant context from authenticated server-side identity/membership. Reject attempts to override that scope through URLs, bodies, query parameters, forms, or headers.                                                                                                                                                                                     | Design refinement from TEN-01 and client AUTH-05: trusted tenant context.                                                                                                                        |
| TEN-03 | Enforce tenant scope and role/object permissions on reads and writes, including lookup, totals, exports, corrections, background jobs, and recovery administration. An administrator role does not grant access to other tenants.                                                                                                                                          | Client: AUTH-01–05, QUAL-05; course: BOLA controls; derived isolation: TEN-01.                                                                                                                   |
| TEN-04 | Reject relationships between records belonging to different tenants. Scope business uniqueness, such as normalized plates, to the owning tenant; the same plate in another tenant must not merge identities.                                                                                                                                                               | Design refinement from TEN-01 and client VEH-01–04: same-tenant relationships/uniqueness.                                                                                                        |
| TEN-05 | Scope capacity, shifts, tariff/rate settings, subscription admission rules, and operation identities by tenant. Activity in one tenant must not change another tenant's business totals or available capacity.                                                                                                                                                             | Design refinement from TEN-01 and client ROOF, SHIFT, PAY, QUAL-02; operation identity follows SYS-04.                                                                                           |
| TEN-06 | Prevent ordinary application users from downloading or restoring another tenant's data. Specify snapshot scope and trusted maintenance authority before implementing recovery; tenant-admin status alone cannot authorize a whole shared-database restore.                                                                                                                 | Design refinement from TEN-01 and client BACKUP-01–04, QUAL-05: maintenance isolation.                                                                                                           |
| SEC-01 | Require individual authentication and enforce the PRD's role permissions on both page/form routes and API operations, including direct object-ID access. Operators retain only the current-shift revenue access allowed by SHIFT-04.                                                                                                                                       | Client: AUTH-01–05, SHIFT-04; confirmed architecture: page/API entry points.                                                                                                                     |
| SEC-02 | Use secure session/JWT handling, Argon2 or BCrypt hashes, and authentication cookies with HttpOnly, Secure, and SameSite=Strict. Logout must invalidate the authenticated session; session expiry requires design. The lot administrator resets operator passwords within the lot. Brandon alone resets the administrator password through local maintenance. | Course: session/JWT, Argon2/BCrypt, cookie flags; client: AUTH-01; design refinement: logout/expiry and local recovery policy.                                                                   |
| SEC-03 | Protect cookie-authenticated mutations against CSRF, escape untrusted rendered content, validate input on the server, bind database values, restrict allowed origins explicitly, apply security headers, and rate-limit abuse.                                                                                                                                             | Course: bound queries, explicit origins, security headers and rate-limit bypass audit; design refinement: CSRF, escaping, validation and abuse limits in architecture. Exact limits remain open. |
| SEC-04 | Return no protected record data on denied requests. Errors and logs must not expose passwords, auth tokens, database credentials, or another tenant's personal data. Define consistent denied/not-found behavior in OpenAPI.                                                                                                                                               | Client: QUAL-05; derived isolation: TEN-03; design refinement: safe errors/logs and OpenAPI error semantics.                                                                                     |

### Transactions, money, and failure behavior

| ID     | Requirement                                                                                                                                                                                                                                                                                               | Source                                                                                                           |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| SYS-01 | Validate commands against current server state and the PRD rules. Browser prices, coverage, occupancy, role flags, and tenant identifiers cannot authorize an operation.                                                                                                                                  | Client: PARK, SUB, ROOF, PAY, AUTH-05; design refinement: server-authoritative boundary.                         |
| SYS-02 | Commit related collection, allocation, coverage, movement, and presence changes atomically. A failed command must not leave a partial business operation or report success.                                                                                                                               | Client: QUAL-02–03; course: transactional execution; design refinement: atomic command boundary.                 |
| SYS-03 | Enforce capacity, one active visit, one linked vehicle inside, and subscription overlap rules under concurrent requests. On conflict, preserve the valid committed state and explain the rejection.                                                                                                       | Client: PARK-01, SUB-02, ROOF-03, AC-09.                                                                         |
| SYS-04 | Repeated submissions of the same operation must not duplicate collections or other committed effects. The current design refinement uses operation identity; reject reuse with different content. D-03 specifies its storage, scope and retention. M4 defines the HTTP result-recovery contract.          | Client: QUAL-02, AC-16; design refinement: operation identity in architecture/interface brief; TEN-05 isolation. |
| SYS-05 | When a response is lost, allow the authorized user to determine the original operation's result before recording another collection. Distinguish an unknown outcome from a confirmed failure. Recovery may happen within the existing workflow; this does not require a separate operation-status screen. | Design refinement: uncertain-result reconciliation in interface brief, derived from client QUAL-02–03.           |
| SYS-06 | Calculate money exactly under PAY-01–06; preserve tender components, rate, change, rounding adjustment, allocations, and applicable tariff snapshots. Credits transfer paid value without creating new cash; refunds must not reduce revenue twice.                                                       | Client: PAY-01–06, SUB-06–07, CORR-03, REPORT-01; design refinement: allocations and exact arithmetic.           |
| SYS-07 | Interpret business boundaries in America/Managua and preserve recorded instants consistently. Tariff windows, subscription periods, reporting days, and shifts retain their distinct PRD definitions.                                                                                                     | Client: PARK-03–05, SUB-01, SHIFT, REPORT-01, PRD section 6; no timestamp storage type prescribed here.          |
| SYS-08 | Preserve completed history and actor attribution through corrections, configuration changes, account changes, and ordinary restart. Closed-shift originals remain distinguishable from later adjustments and refunds.                                                                                     | Client: PAY-05, CORR-01–03, QUAL-03; design refinement: retained actor references through account changes.       |
| SYS-09 | Reject ordinary checkout with unpaid balance for either role. Unknown paper-ledger billing remains unknown; only the PARK-10 administrator attestation permits its separate current-departure event.                                                                                                      | Client: AUTH-05, PARK-07, PARK-09–10.                                                                            |

### Operations and recovery

| ID     | Requirement                                                                                                                                                                                                                                                      | Source                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| OPS-01 | Ship required assets locally and support ordinary workflows with Internet disconnected while the Windows host and LAN remain available.                                                                                                                          | Client: QUAL-01, AC-15; design refinement: locally shipped assets.                              |
| OPS-02 | Execute midnight backups without an open browser; catch up a missed run at startup using actual creation time; retain 30 successful snapshots without deleting older copies before replacement succeeds. Report local snapshot and USB-copy outcomes separately. | Client: BACKUP-01–04, AC-17.                                                                    |
| OPS-03 | Restore only through authorized maintenance with active operations stopped and explicit snapshot confirmation. Verify recovered records and tenant isolation before resuming; preserve a recovery record outside the database being replaced.                    | Client: BACKUP-02–04, QUAL-06; design refinement: external recovery record and TEN-06 boundary. |
| OPS-04 | Preserve the PRD's accepted recovery limits: loss since the chosen snapshot, possibly longer after backup failures, with no fixed restoration-time promise. Local copies alone do not protect against host-disk loss.                                            | Client: BACKUP-04, PRD section 10.                                                              |
| OPS-05 | Export the authorized filtered results into the two PRD Excel sheets with required historical context and no cédulas or phones by default. Tenant scope applies to every exported row and aggregate.                                                             | Client: REPORT-01–03; derived isolation: TEN-03.                                                |

## 4. Functional coverage and verification trace

All PRD requirements remain binding by reference. Each row below identifies
planned design work and a verification focus, not a completed design or executed
test. The PRD text remains the complete expected behavior, including details not
repeated in the short verification focus. M7 must attach concrete API operation
IDs, reviewed screens, and specific planned test cases once the design artifacts
exist. Executing those tests remains implementation/validation work.

### Individual client requirement trace

Design destinations: **A** = [architecture](architecture.md), **D** =
[database](database.md), **UI** = [interface design](design.md).

| PRD ID    | Planned design destination / related SRS              | Verification focus (planned)                                                                                                     |
| --------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| AUTH-01   | A accounts; D users/actors; SEC-01/02                 | Three individual accounts; attributed movements, collections and corrections.                                                    |
| AUTH-02   | A permission matrix; UI operator workflows; SEC-01    | Allowed operator actions, necessary details, alerts and own shift summary.                                                       |
| AUTH-03   | A object permissions; SEC-01/04                       | Deny earlier-day revenue, tariff changes, database export and direct collection edits.                                           |
| AUTH-04   | A permission matrix; UI administration; SEC-01        | Administrator's listed operations, configuration, history, reporting and exports.                                                |
| AUTH-05   | A shared authorization; SEC-01; SYS-09                | Direct page/API denial; neither role can override unpaid checkout (AC-04).                                                       |
| VEH-01    | D vehicle identity; UI lookup                         | Stable identity and explicit plate states, including unplated vehicles (AC-06).                                                  |
| VEH-02    | D validation/uniqueness; UI forms; TEN-04             | Required/conditional fields, optional phone, normalized duplicate plates and foreign formats.                                    |
| VEH-03    | D historical associations; UI lookup                  | Distinguish unplated vehicles; plate assignment preserves history and coverage (AC-06).                                          |
| VEH-04    | D search; UI autocomplete; TEN-03                     | Partial plate/cédula search; select intended vehicle among multiple matches.                                                     |
| VEH-05    | D categories; UI forms                                | All five PRD categories available.                                                                                               |
| PARK-01   | D visits/presence; SYS-02/03                          | Entry persists until exit; concurrent duplicate active visits rejected.                                                          |
| PARK-02   | A admission; UI payment; SYS-01/02                    | Uncovered entry paid; valid subscription/reentry adds no charge.                                                                 |
| PARK-03   | A billing; D coverage; SYS-06/07                      | Daytime entry price and coverage, including boundary instants (AC-02/03).                                                        |
| PARK-04   | A billing; D coverage; SYS-06/07                      | Madrugada charge and next-11:00 expiration (AC-01/03).                                                                           |
| PARK-05   | A billing; SYS-06/07                                  | Exact expiration versus started overstay periods; no doubled overstay (AC-01–03).                                                |
| PARK-06   | A outstanding balance; UI alerts; SYS-06              | Overstay alert and displayed unpaid balance; collect only remaining debt.                                                        |
| PARK-07   | A checkout; D presence; SYS-09                        | Both roles blocked until paid; rejection preserves presence (AC-04).                                                             |
| PARK-08   | D stable identity/reusable coverage; UI lookup        | Free reentry across midnight without extending coverage, including without a plate (AC-05/06).                                   |
| PARK-09   | A reconciliation; D presence events; UI admin; SYS-09 | Physical-current-state correction, attribution, constraints and preserved history (AC-18).                                       |
| PARK-10   | A paper-ledger departure; D events; UI admin; SYS-09  | Unknown billing displayed, admin attestation required; no invented visit/revenue; ordinary later entry.                          |
| SUB-01    | A periods; D subscription periods; SYS-07             | Weekly/monthly PRD durations and local-time validity from payment.                                                               |
| SUB-02    | D effective links/constraints; SYS-03                 | Two-vehicle limit, one inside, no overlapping subscriptions; concurrency (AC-09).                                                |
| SUB-03    | A permissions/collection; D shifts; SEC-01            | Both roles can collect new/renewal payments; operator shift attribution.                                                         |
| SUB-04    | A renewal; D periods; SYS-07                          | Early renewal preserves remaining validity (AC-07).                                                                              |
| SUB-05    | A renewal; D charges; SYS-06                          | Continuous-stay late renewal from old expiration; no overlapping daily charge (AC-07).                                           |
| SUB-06    | A renewal/credit; D allocations; SYS-06               | Outside-expiry renewal start and current-visit credit; no past-visit credit (AC-08).                                             |
| SUB-07    | A renewal/credit; UI alternatives; SYS-06             | Long-stay alternatives, scheduled/late plan changes, overlapping credit once and excess-credit correction.                       |
| SUB-08    | A alert timing; UI subscriptions                      | Alert at exactly 72 hours before expiration, not earlier; expired status at expiration.                                          |
| SUB-09    | A onboarding; D periods; UI admin                     | Original dates/links retained; operators denied; no collection/revenue.                                                          |
| ROOF-01   | A covered eligibility; SYS-01                         | Only eligible monthly-covered subscriptions admitted to covered area.                                                            |
| ROOF-02   | D settings/presence; UI occupancy                     | Initial capacity and administrator edits; occupancy changes on covered entry/exit.                                               |
| ROOF-03   | A locking; D constraints; SYS-03                      | Concurrent attempts at last covered place cannot exceed capacity (AC-09).                                                        |
| ROOF-04   | UI covered-subscription purchase                      | Availability condition shown at recording; no reservation implied.                                                               |
| ROOF-05   | A area changes; D events; UI area choice              | Free general fallback, recorded relocation, continued occupied count after expiry/plan change, unsafe capacity reduction denied. |
| PAY-01    | A collection; D tender components; UI payment; SYS-06 | Supported cash/transfer combinations, optional reference, manual bank recording.                                                 |
| PAY-02    | A conversion; D rate snapshot; SYS-06                 | Configured rate controls USD conversion/change; no automatic rate update.                                                        |
| PAY-03    | A exact arithmetic; D rounding adjustment; SYS-06     | Component precision, single final-change rounding, exact halves upward (AC-10).                                                  |
| PAY-04    | D collection/components; UI totals; SYS-06            | Service amount, tender, currency/method, rate and change remain distinguishable.                                                 |
| PAY-05    | D financial snapshots; SYS-06/08                      | Changes to rates/prices preserve past collections/entry tariff; new purchases use current price (AC-10).                         |
| PAY-06    | A category pricing; D tariffs; SYS-06                 | Independent weekly prices, higher linked category, actual-vehicle overstay and uniform monthly prices.                           |
| SHIFT-01  | A shift boundaries; SYS-07                            | Day/night defaults use PRD shift boundaries, separately from tariff windows.                                                     |
| SHIFT-02  | D shift close; UI summary                             | C$ cash, USD cash, transfers and subscription collections separated (AC-11).                                                     |
| SHIFT-03  | D tenant settings; UI admin/close; TEN-05             | Administrator can configure change fund; closure implies no physical handover.                                                   |
| SHIFT-04  | A lifecycle/access; D actual times; SEC-01            | Explicit opening/closing, prior unresolved shift, substitutes and full current night-shift access (AC-11).                       |
| SHIFT-05  | A reports; D attribution; SYS-08                      | Admin collections in separate summary and daily revenue, excluded from operator totals.                                          |
| CORR-01   | A permission workflow; UI correction; SEC-01          | Mandatory request reason; operator cannot edit; admin-only decision (AC-12).                                                     |
| CORR-02   | D original/replacement links; SYS-08                  | Original movement, reason, resolution and responsible users preserved (AC-12).                                                   |
| CORR-03   | D close/adjustment/refund; UI review; SYS-06/08       | Original close, adjustment and corrected total visible; actual refund separate (AC-12).                                          |
| REPORT-01 | A aggregates/time; UI indicators; SYS-06/07           | Statuses, unique entrants, period collections and net adjustments reconcile without double refund (AC-13).                       |
| REPORT-02 | A filters/permissions; UI history; TEN-03             | Date/plate movement search; collection and cancellation history visible to admin.                                                |
| REPORT-03 | A export; D historical context; OPS-05                | Filtered .xlsx opens with Movements/Collections sheets and every PRD column; no default cédula/phone (AC-13).                    |
| BACKUP-01 | A scheduler/export; UI backup; OPS-02                 | Midnight local snapshot without browser/Internet; optional admin host-USB copy.                                                  |
| BACKUP-02 | A recovery; D snapshot scope; OPS-03                  | Real restore recovers all specified data as of snapshot (AC-14).                                                                 |
| BACKUP-03 | A backup outcomes; UI status; OPS-02                  | Last successful snapshot timestamp displayed; failed/incomplete snapshot or USB copy never shown as success.                     |
| BACKUP-04 | A maintenance/retention; UI confirmation; OPS-02–04   | Admin authorization, stop/confirm restore, retention safety, missed-run catch-up and accepted data loss (AC-14/17).              |
| QUAL-01   | A Windows/LAN deployment; OPS-01                      | Supported Windows browsers complete ordinary workflows with Internet disconnected (AC-15).                                       |
| QUAL-02   | A transactions/retries; D constraints; SYS-02–04      | Concurrent/repeated operations preserve every listed invariant (AC-09/16).                                                       |
| QUAL-03   | A failure/restart; SYS-02/05/08                       | No false success or partial business writes; committed data survives restart (AC-16).                                            |
| QUAL-04   | A exact money; UI totals; SYS-06                      | Revenue, tender and change displayed separately and reconcile (AC-10/13).                                                        |
| QUAL-05   | A authorization; SEC-01/03/04; TEN-01–06              | Role/tenant denial through direct page/API access, not just hidden navigation.                                                   |
| QUAL-06   | A recovery procedure; OPS-03                          | Restore a real snapshot and compare contents; file creation alone fails acceptance (AC-14).                                      |
| QUAL-07   | UI states/reports/exports                             | Spanish interface, errors, reports and exports; understandable alerts, balances, expiry and failures.                            |

### Individual SRS verification trace

These are planned checks for supplemental requirements. Client references above
supply the detailed business expectations. Course evidence remains in section 5.

| SRS ID | Verification focus (planned)                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| TEN-01 | Ownership review covers every table/entity and documents shared/system exceptions.                                                               |
| TEN-02 | TA-01 with altered URL, body, query, form and header tenant input.                                                                               |
| TEN-03 | TA-01 across reads, writes, aggregates, exports and background job scopes.                                                                       |
| TEN-04 | TA-02 cross-tenant relationship attempts and TA-03 plate uniqueness.                                                                             |
| TEN-05 | TA-03 settings/capacity/shift/financial independence; operation identities isolated by tenant.                                                   |
| TEN-06 | TA-04 snapshot download and restore scope/authority checks.                                                                                      |
| SEC-01 | AUTH-01–05 and SHIFT-04 role/object matrix tests on pages and API.                                                                               |
| SEC-02 | Hash/session/cookie configuration review; logout and selected expiry behavior. Review local recovery decision without assuming an email service. |
| SEC-03 | Input/query checks and running-API CSRF, escaping, origin, header and abuse-limit checks; course red-team logs.                                  |
| SEC-04 | Denied/not-found responses and logs contain no protected data or credentials.                                                                    |
| SYS-01 | Tamper with client quotes, role/context flags and stale state; server revalidates.                                                               |
| SYS-02 | Inject failure at related-write boundaries; no partial business commit or false success.                                                         |
| SYS-03 | AC-09 plus same-vehicle admission and overlapping-subscription races.                                                                            |
| SYS-04 | AC-16; repeated identity returns one effect, conflicting payload rejected, isolation maintained.                                                 |
| SYS-05 | Lose the response after commit; reconcile original result in existing workflow before another collection.                                        |
| SYS-06 | AC-10/13 plus renewal-credit and correction/refund cases; no duplicated cash/revenue.                                                            |
| SYS-07 | AC-01–03/08/11/13 plus local-time period boundaries.                                                                                             |
| SYS-08 | AC-12/16 plus configuration/account changes preserving past attribution and amounts.                                                             |
| SYS-09 | AC-04/18 and additional PARK-10 acceptance, including denied operator attestation.                                                               |
| OPS-01 | AC-15 with assets served locally on supported browsers.                                                                                          |
| OPS-02 | AC-17 plus failed replacement/USB copy and browser-independent execution.                                                                        |
| OPS-03 | AC-14 plus maintenance authorization, TA-04 and preserved recovery record.                                                                       |
| OPS-04 | Verify documented snapshot-loss limits and communicated maintenance behavior; no stronger recovery promise.                                      |
| OPS-05 | AC-13 and REPORT-03 file/column/filter checks plus TA-01 export denial.                                                                          |

### Tenant acceptance scenarios

TA-01–04 derive from the confirmed tenant-isolation decision and TEN-01–06, with
course BOLA evidence tracked in [course alignment](course-alignment.md). They
are supplemental system acceptance scenarios, not additional PRD AC IDs. Their
detailed design expectations remain part of this review draft.

- **TA-01:** With tenants A and B, A's operator and administrator cannot list,
  read, mutate, correct, export, or retrieve operation results belonging to B,
  including by guessed IDs or altered tenant input. No B data is returned.
- **TA-02:** A command linking A's visit/payment/subscription to B's record
  fails without partial writes; the database relationship constraints also
  reject it.
- **TA-03:** Identical normalized plates can exist independently in A and B;
  duplicates inside A are rejected. A's occupancy and financial activity do not
  change B's capacity, reports, or settings.
- **TA-04:** Backup/export/restore tests prove the selected recovery boundary:
  no tenant administrator can obtain B's backup or replace B's records. If a
  whole-instance restore is used, verify the separate maintenance authority and
  explicit impact on every included tenant before accepting that design.

## 5. Course delivery constraints

The [course alignment](course-alignment.md) remains the detailed evidence map.
Before AI-generated endpoints, validate and commit the 3NF schema and
`docs/openapi.json`. Produce atomic migrations, the root `CLAUDE.md` or
`GEMINI.md`, and dependency RFC/audit evidence for AI-suggested backend
packages.

Before submission, verify the running API using synthetic data for BOLA/IDOR,
injection, CORS credential leaks, and rate-limit bypass attempts; retain exploit
logs, remediation and retest evidence. Prepare the live authorization extension.
Planning these checks is part of design; executing them belongs to
implementation and validation. No public hosting, AI product feature, or CI
provider is selected by this SRS.

## 6. Quality criteria and limits

Verification must exercise concurrency, repeated requests, exact money, role and
tenant denial, offline-LAN operation, restart persistence, failed backups, and a
real restoration. Passing a document review is not runtime evidence.

No response-time target, maximum data volume, or concurrent-client benchmark has
been agreed. Define a realistic test dataset and concurrency workload during M7;
any new service-level commitment requires explicit agreement. Preserve the PRD's
existing recovery limits rather than inventing stronger guarantees.

## 7. Design decision register

The confirmed account and recovery boundaries apply to M3. Later proposals
provide review targets. Their milestone checks require executable contracts,
reviewed screens or operational evidence.

| ID   | Decision and status                                                                                                                                                                                                                                                                                                                                                                                              | Remaining evidence                                                                                                                                           |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-01 | Fixed lot per account, unique login per installation, local provisioning. Categories shared, operational data tenant-owned, restore journal host-owned. [Ownership](database.md#physical-ownership-and-keys)                                                                                                                                                                                                     | Two-tenant application tests at implementation                                                                                                               |
| D-02 | [Role/object matrix](architecture.md#operation-and-object-permissions) allows operators to retrieve one own receipt by exact ID after shift close and request a correction. Only the administrator can approve or reject it. Account recovery follows SEC-02.                                                                                                                                                                                                                                                           | Exercise direct HTTP access after M4                                                                                                                         |
| D-03 | Physical types, composite keys, per-lot locking and persistent actor-scoped operation results specified. [Schema and command rules](database.md#write-protocol-and-indexes)                                                                                                                                                                                                                                      | [M4 API baseline](openapi.json) specifies key transport, result lookup, replay, stale terms and workflow permissions. Runtime verification follows implementation.                                                                                                |
| D-04 | [Agreed stack](architecture.md#data-transactions-and-remaining-work) includes exact core versions, npm, Argon2id and PostgreSQL-backed opaque sessions. Expiry and reset authority are specified for implementation.                                                                                                                                                                                                             | [Dependency review](dependency-review/README.md) records argon2 0.45.2, npm audit and Linux verification. Windows and live database checks remain pending.                                                                                 |
| D-05 | Tenant-scoped snapshots, USB exports and restores confirmed. The administrator selects, confirms and completes a single-lot restore through a basic interface. The host service performs the database work. LAN HTTPS and service identity design proposed in architecture.                                                                                                                                                                                                            | M6 Windows installation, trust and recovery walkthrough; later real restore                                                                                  |
| D-06 | Proposed M7 workload: two synthetic lots, three accounts per lot, 1,000 vehicles per lot, 30 days of movements and two devices contending for one covered place or submitting the same paid command. Include a cross-midnight shift and a lost response after commit. M5 reviews empty, denied, stale, failed and uncertain-result states on login, search, payment, exit, renewal and administration workflows. | Attach reviewed screen IDs, OpenAPI operation IDs and test IDs to section 4 when those artifacts exist. Workload is a test fixture, not a capacity guarantee |

Brandon owns planning/design decisions. The implementation handoff includes a
review with his partner; it does not imply an already agreed feature split or
commercial arrangement. Review this draft before calling it an approved SRS.
