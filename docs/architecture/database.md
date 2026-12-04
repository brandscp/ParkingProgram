# Physical database design

<!-- Explains the tenant-scoped 3NF entity model, relationships, and transaction rules behind db/migrations. -->

The numbered [PostgreSQL migrations](../../db/migrations) are the physical schema and column dictionary. The diagrams below explain business relationships. Every operational relationship also includes the tenant key in SQL.

Mermaid notation: `||` exactly one, `o|` zero or one, `o{` zero or many, `|{`
one or many. Additional limits are stated below each diagram.

## Parking and entitlement

```mermaid
erDiagram
    VEHICLE_CATEGORY ||--o{ VEHICLE : classifies
    VEHICLE ||--o{ VISIT : makes
    VEHICLE ||--o| CURRENT_PRESENCE : has
    VEHICLE ||--o{ PRESENCE_EVENT : records
    VISIT o|--o{ PRESENCE_EVENT : contextualizes
    USER ||--o{ PRESENCE_EVENT : records
    VEHICLE ||--o{ DAILY_COVERAGE : receives
    DAILY_COVERAGE o|--o{ VISIT : admits_reentries
    SUBSCRIPTION ||--|{ SUBSCRIPTION_VEHICLE : links
    VEHICLE ||--o{ SUBSCRIPTION_VEHICLE : participates
    SUBSCRIPTION ||--|{ SUBSCRIPTION_PERIOD : contains
    PLAN ||--o{ SUBSCRIPTION_PERIOD : defines
    SUBSCRIPTION_PERIOD o|--o{ VISIT : admits
```

| Entity               | Logical attributes and purpose                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicle category     | Identity, label, active state; five initial PRD categories                                                                               |
| Vehicle              | Identity, normalized plate or plate status, category, driver name, optional phone/cédula, make, color, description                       |
| Visit                | Identity, vehicle, recorded entry/exit instants and actors, admission basis, entry-time category/daily tariff snapshot, lifecycle status |
| Current presence     | Vehicle identity, actual area (general/covered), optional current visit, latest presence event                                           |
| Presence event       | Identity, vehicle, optional visit, actor, recorded time, type, before/after presence and area, reconciliation reason                     |
| Daily coverage       | Identity, vehicle, start/expiration, originating visit, tariff/rule snapshot; survives exit for free reentry                             |
| Subscription         | Stable identity of the entitlement shared by linked vehicles                                                                             |
| Subscription vehicle | Subscription, vehicle, effective start/end; keeps association history                                                                    |
| Plan                 | Identity, weekly/monthly-general/monthly-covered, duration and covered eligibility                                                       |
| Subscription period  | Identity, subscription, plan, validity start/end, price snapshot, purchase/onboarding origin, creator and recording time                 |

Driver information stays on the vehicle record initially: the PRD does not
require a separate customer account or ownership registry. Cédula is searchable
but not unique across vehicles. Historical movement exports retain
identity/category snapshots so editing a plate or category does not rewrite the
recorded context.

A subscription has one or two effective vehicle links, with at most one linked
vehicle present. Mermaid cannot express that upper bound. Historical links can
exceed two. Confirmed: a vehicle cannot have overlapping valid periods across
separate subscriptions. Validate effective vehicle-link intervals against period
intervals on linking, purchase, renewal, and plan changes; historical
memberships remain permitted. Adjacent periods are not overlapping.

A visit has at most one admission basis: daily coverage or subscription period;
an uncovered entry creates paid daily coverage atomically with admission. Later
renewals can cover the ongoing stay without rewriting the original admission
basis. Scheduled plan changes are future subscription periods, not edits to past
periods. Onboarding creates a period with original dates and no invented
payment.

Current presence is authoritative for occupancy. Ordinary entry/exit updates it
with the visit and event in one transaction. Reconciliation can create presence
without a visit, or clear presence while marking an old visit as reconciled with
unknown departure time. It must never invent an exit timestamp. Area changes are
events and do not create a new visit. Reconciliation is not counted as an entry
in vehicle-entry reports.

## Collections, credit and corrections

```mermaid
erDiagram
    USER ||--o{ SHIFT : operates
    USER ||--o{ COLLECTION : receives
    SHIFT o|--o{ COLLECTION : attributes
    COLLECTION ||--|{ PAYMENT_COMPONENT : contains
    COLLECTION ||--|{ PAYMENT_ALLOCATION : funds
    SERVICE_CHARGE ||--o{ PAYMENT_ALLOCATION : receives
    VISIT o|--o{ SERVICE_CHARGE : incurs
    SUBSCRIPTION_PERIOD o|--o{ SERVICE_CHARGE : purchases
    PAYMENT_ALLOCATION ||--o{ CREDIT_APPLICATION : supplies
    SERVICE_CHARGE ||--o{ CREDIT_APPLICATION : receives_credit
    COLLECTION ||--o{ CORRECTION : requested_for
    CORRECTION ||--o{ ADJUSTMENT : authorizes
    ADJUSTMENT ||--o{ REFUND : disburses
    SHIFT ||--o| SHIFT_CLOSE : freezes
```

| Entity             | Logical attributes and purpose                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User               | Identity, login, password hash, role, active state; retain attribution after deactivation                                                              |
| Shift              | Operator, day/night designation, scheduled and actual opening/closing, status, administrator resolution                                                |
| Shift close        | Immutable original totals grouped by method/currency, change and configured fund snapshot, closing actor/time                                          |
| Service charge     | Identity, kind, visit OR subscription period, service interval, tariff snapshot, amount due in C$, status and supersession reference                   |
| Collection         | Identity, actor, optional operator shift, time, service amount received, exchange-rate snapshot, C$ change and rounding adjustment, operation identity |
| Payment component  | Collection, method, currency, amount tendered, bank/reference when applicable; one row per part of a mixed payment                                     |
| Payment allocation | Collection, charge, amount of service value funded; separates service payment from tender/change                                                       |
| Credit application | Source daily-payment allocation, destination subscription charge, credited amount, eligible interval, actor/time and reversal reference                |
| Correction         | Original collection, requesting user/reason/time, administrator decision/reason/time, optional replacement collection                                  |
| Adjustment         | Correction, original collection/charge and affected shift, signed financial effect, recording time, reason                                             |
| Refund             | Adjustment, actual amount/currency/method, time and responsible administrator                                                                          |

Every charge targets exactly one visit or one subscription period.
Daily-coverage purchases reference the originating visit's charge; subsequent
overstay charges retain their covered service intervals. Preliminary quotes are
calculations, not new posted charges every time an operator opens a screen.

An operator collection belongs to that operator's open shift; an administrator
collection has no operator shift. A zero-cost entry creates no collection. A
collection contains one or more tender components and allocations; tender less
change reconciles with service value under the PRD rounding rule. All amounts
use exact arithmetic; the SQL types and rounding convention are specified below.

Credit moves already-paid service value from eligible daily parking toward a
subscription. It is not new cash or new revenue. Preserve the source allocation,
record the transfer, and derive its remaining daily allocation after credits.
Total credits cannot exceed the eligible source value, reuse it twice, or credit
completed earlier visits. Supersede overlapping daily charges when renewal
covers them so the customer is not charged twice. Excess credit requires
correction.

Corrections preserve originals; replacements link to them. An adjustment changes
the reported financial position once. A refund records actual disbursement
against that adjustment and must not subtract revenue a second time. Closed
shift totals stay immutable; show linked adjustments and resulting totals
separately. Actor relationships for requesting/resolving corrections and issuing
refunds are required even though omitted from this diagram for readability.

## Configuration and recovery

- **Tariff:** category-specific daily/weekly prices and category-independent
  monthly plan prices. Preserve effective values in visits, periods and charges.
- **Settings:** configured exchange rate, covered capacity, change fund; changes
  carry administrator/time attribution. Capacity cannot fall below occupancy.
- **Backup run:** start/completion, actual snapshot time, trigger, status,
  location, integrity metadata and error; only successful usable snapshots count
  for retention.
- **Backup export:** source backup, requesting administrator, USB destination,
  completion/error; a successful snapshot does not imply a successful USB copy.
- **Recovery record:** selected snapshot, administrator, maintenance interval
  and outcome. The recovery procedure must preserve its record outside the
  database being replaced and reconcile backup metadata with actual files
  afterward.

Backup files are external artifacts, not database blobs. These supporting
entities do not introduce cloud backup or physical cash-drawer reconciliation.
The [M6 recovery procedure](../deployment/windows-recovery.md#sql-changes-required-before-implementation)
specifies the scoped replacement routine needed to preserve the constraints
in the current schema and separates the recovery journal from restored rows.

## Invariants and acceptance trace

| Requirement / acceptance | Model responsibility                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| PARK-01–08 / AC-01–06    | Stable vehicle identity, visits, separate reusable coverage, charge intervals and entry-price snapshots        |
| SUB-01–09 / AC-07–08     | Period history, effective links, credits, future plan changes, nonfinancial onboarding                         |
| ROOF-01–05 / AC-09       | Actual presence/area, one linked vehicle inside, atomic capacity enforcement                                   |
| PAY-01–06 / AC-10        | Tender components, allocation, immutable rate and explicit rounding                                            |
| SHIFT/CORR / AC-11–12    | Actor/shift attribution, frozen closes, linked corrections, adjustments and actual refunds                     |
| REPORT / AC-13           | Distinct entering vehicle IDs, historical context, collection/adjustment separation                            |
| BACKUP / AC-14, AC-17    | Backup/export outcomes and restore procedure; file existence alone is insufficient                             |
| QUAL / AC-15–16          | Local persistence and operation identity; transaction/idempotency enforcement remains API/physical design work |
| PARK-09 / AC-18          | Presence events and reconciliation without invented visits, payments or coverage                               |

## Review scenarios and remaining decisions

- Reentry: two visits can share one daily coverage; expiration remains
  unchanged.
- Mixed payment: one collection has multiple components, one final change
  amount, and allocations whose total equals service value, not total cash
  tendered.
- Renewal credit: an eligible prior daily allocation funds part of a
  subscription; only the additional collection increases received revenue.
- Outage: a vehicle found inside can have presence and a reconciliation event
  without an invented visit. Its later billing cannot assume a paid period.
- Correction after close: original summary remains, adjustment changes the
  corrected total, actual refund documents payment without another revenue
  deduction.

The two identified boundary decisions are confirmed: no overlapping valid
subscriptions per vehicle, and the paper-settlement workflow in PRD PARK-10.

## Confirmed outage checkout policy — PARK-10

For presence reconciled without trustworthy entry/coverage, mark billing as
unknown, not zero. Existing trustworthy visits and coverage continue through
ordinary billing. For the unknown case, an administrator reviews the paper
ledger and resolves the entire affected stay on paper. While it remains inside,
show “Control en libreta” and do not start a fictional entry or automatic
surcharge clock at reconciliation. At physical departure, the administrator
confirms settlement in the external ledger and records a current
presence-removal event, actor, time, reason and optional ledger reference. This
is not a normal checkout, a collection, or an unpaid-exit override. The event
records an attestation, not software proof of payment; paper revenue stays
outside software reports. Operators cannot perform this action. If settlement
cannot be confirmed, keep the case unresolved; no normal exit is enabled. After
removal, a subsequent real entry uses the normal workflow and only recorded
valid coverage.

Confirmed by Brandon. PRD PARK-10 is the authoritative rule. Current presence
has a billing-control state (ordinary or paper-ledger); the departure event
retains settlement confirmation, actor, reason and optional ledger reference. No
fabricated historical visit is required for this event.

## Physical ownership and keys

| Scope | Relations and authority |
| --- | --- |
| Installation | The tenant registry maps an installation-provisioned UUID to each lot. Login names are canonical lowercase and unique installation-wide. One account belongs to exactly one lot. |
| Shared reference | The five category codes and labels ship with the schema. Tariffs belong to the lot. Plan kind encodes a fixed PRD choice, with 7 or 30 calendar days derived from it. |
| Tenant | All other SQL tables carry a required tenant ID. Composite keys bind children, actors and financial records to the same lot. Vehicle-specific visit and coverage references also bind the vehicle. Scope every query, including lookups by UUID, to the authenticated lot. |
| Host maintenance | The service owns snapshot files and the external restore journal. Each snapshot and USB copy contains exactly one tenant. Log snapshot identifier, tenant, confirming administrator, start/end, verification and outcome outside the database being restored. |

Provision a tenant, the three individual accounts, settings and the five tariff rows in one local setup transaction. Use the rates from PRD §6, individual password hashes and stable UUIDs. There are no default credentials. Block commands against incomplete setup. The per-tenant admin attribution on initial settings uses the newly provisioned administrator.

Each relation describes one fact per key. Effective links separate a vehicle from a contract over time. Periods separate purchases from reusable plans. Each tender, allocation, credit, adjustment and refund has its own grain, so a mixed payment cannot multiply revenue through a report join. Aggregate each grain before joining. Stored plate/category, price, exchange rate and close totals intentionally capture facts at posting time. Presence is a transactional projection of movement history. Treat IDs, tenant ownership and historical attribution as immutable. The global login uniqueness check applies during restore as well.

## Monetary and temporal representation

Service prices, allocations, change and fund are whole C$ stored as nonnegative bigint. Adjustments are signed bigint. Original tender is numeric(16,2), with whole units required for NIO. Rates use numeric(15,8). The exact product of a cent amount and a rate has at most ten fractional places. Store rounding delta as rounded change minus exact change. Reject excess input scale before SQL coercion. Compute in PostgreSQL numeric and pass decimals as strings across the JavaScript boundary. Never round components individually. Example: USD1 plus C$10 at 36.62443 against C$40 yields exact change 6.62443, issued change 7 and delta +0.37557.

All instants are timestamptz. Compute calendar-day periods and local reporting boundaries in America/Managua explicitly. Use half-open validity intervals. Exact-expiration checkout is free under PARK-05 even though a new admission at that instant no longer qualifies. Elapsed overstay and a daytime daily purchase use exact 24-hour units.

## Write protocol and indexes

At READ COMMITTED, start each business mutation by acquiring the lot row in a separate statement with `SELECT id FROM tenant WHERE id = $1 FOR UPDATE`. Obtain the tenant and actor from the authenticated session. After the lock returns, sample the command instant with clock_timestamp(), then reread account status, permissions, shift, presence, links, coverage, charges, credits, settings and quote inputs needed by the command. Use this same lock for account, configuration, correction and reconciliation changes. Work on one tenant per transaction. Reads can continue while another device is posting. This deliberately serializes same-lot commands for the small local installation. Deferred checks alone cannot serialize independent sessions.

- **Entry and exit.** Reject a second open visit, an occupied linked vehicle or a covered entry without an eligible plan and a free place. Compare active links at the actual command instant. Keep counting physically occupied places after expiration. Create a paid visit and its coverage UUIDs together, or reuse valid coverage. Write charge, receipt, tender, allocations, visit, presence, event and operation result in one commit as applicable. Recompute the exit balance before clearing presence. A rejected or stale quote leaves all records intact.
- **Links and renewals.** Apply link changes at command time. Future plan changes use periods rather than future link activations. Require one or two distinct linked vehicles throughout each sold period and verify the entering vehicle belongs to the selected period. Evaluate both vehicles' history at expiration to choose continuous-stay or outside renewal. Check eligibility against the current visit, source intervals, prior credits, adjustments and the destination's unpaid value. For example, C$40 eligible daily value toward C$280 weekly leaves C$240 to collect. Record the credit and any supersession in the same transaction. SQL rejects overlapping entitlements, excessive links and excess source reuse. If eligible value exceeds the charge, stop for administrator correction.
- **Financial writes.** Require the operator's own open shift or a shiftless administrator. Confirm each charge's remaining balance, all allocations and tender before commit. Close a shift under the same lock. Only an approved pending correction can create adjustments or a replacement. Charge allocations and credits are append-only. A credit reversal references the original for its full value. Reverse or reallocate affected credit before correcting its source. For a closed C$40 collection cancelled in full, retain the original C$40 close, append −C$40 against its charge and record any actual disbursement separately. Net is zero even if an actual C$40 refund follows. When replacing a collection, reverse only its original service value and count the new collection once.
- **Reconciliation.** Under the same lock, require an administrator and record before/after area with the event. Unknown billing creates paper presence with a null visit. Only confirmed paper departure may clear that case. Clearing an obsolete ordinary visit sets its state to reconciled with no invented exit time. Update presence and event together.
- **Retries.** Before effects, look up (tenant, actor, request UUID). Compare the command and SHA-256 of canonical validated inputs. Return the recorded minimal resource IDs/outcome for identical input after rechecking current permissions. Reject mismatches. Store the result in the business transaction, retain it with history and report success only after commit. Rollback leaves the key retryable. An uncertain client resubmits the same key or requests its outcome. M4 defines transport and status codes.

PK and unique indexes support scoped identifiers, plate equality, active visits, shifts and retries. Additional indexes serve movement dates, collection dates, period expiration and both link lookup directions. Partial plate/cédula search may scan one lot initially. M7 should measure this with realistic vehicle counts before adding a search extension.

## Migration tooling decision and verification

Use ordered plain SQL with the PostgreSQL 17 client and server. For a fresh
development database on CachyOS or Windows 11, follow the
[README setup](../../README.md#development-setup). The migration RFC selects bundled
psql over an npm migration runner because M3 needs SQL transactions and error
propagation only. Use a supported patched 17.x installation for delivery.
[PostgreSQL version policy](https://www.postgresql.org/support/versioning/)

Use a fresh database and run the commands below from the repository root. Supply its connection through normal libpq settings. Apply numbered files once, in order, with one migration owner. Each file owns its transaction. If a file fails, disconnect, fix the cause and restart at that file. Do not replay already committed files over live data.

```sh
psql -X -v ON_ERROR_STOP=1 -f db/migrations/001_parking.sql
psql -X -v ON_ERROR_STOP=1 -f db/migrations/002_admission.sql
psql -X -v ON_ERROR_STOP=1 -f db/migrations/003_collections.sql
psql -X -v ON_ERROR_STOP=1 -f db/migrations/004_session_lookup.sql
psql -X -v ON_ERROR_STOP=1 -f db/migrations/005_admission_quote_key.sql
psql -X -v ON_ERROR_STOP=1 -f db/tests/m3.sql
```

The M3 fixture uses two lots, accepts the same plate across lots, and checks exact mixed tender and a renewal credit. It expects SQL to reject a duplicate plate, foreign actor, foreign vehicle on a movement, history edit, unbalanced tender, overlapping periods, simultaneous linked presence, excess occupancy, unconfirmed paper departure, reused credit and duplicate operation key. It rolls back test data. Workflow authorization, concurrent application requests, performance and Windows recovery need later tests.
