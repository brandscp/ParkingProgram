# Product Requirements Document

<!-- Canonical client business rules, billing logic, roles, and acceptance criteria for the parking system. -->

## 1. Purpose and status

The Diriamba parking system will replace routine paper tracking of vehicles,
parking visits, subscriptions, and collections with a local application. It must
help operators charge consistently, identify vehicles currently inside, and
allow the owner to inspect collections and corrections.

**Status:** requirements baseline confirmed; the listed business questions are
resolved. This document defines required behavior, not architecture, technology
choices, data schemas, screen layouts, or an implementation schedule. Future
changes to billing or authorization rules require explicit agreement.

This is the canonical requirements document. It consolidates the operating
requirements and full feature selection from the two original proposals, with
Brandon's subsequent decisions taking precedence. Parking tariffs and monetary
settings remain because they are product inputs.

COP3851 Web Development II is the first delivery milestone. The
[implementation roadmap](../../ROADMAP.md) schedules the course demonstration
first, followed by the remaining client workflows and installation.
[Course alignment](../planning/course-alignment.md) tracks academic constraints and evidence
separately, while [architecture](../architecture/architecture.md) records technology decisions.
This PRD remains authoritative for client behavior and local operating
requirements.

The [SRS](SRS.md) supplements these requirements with system behavior and
required tenant isolation using `tenant_id`, confirmed by Brandon on 2026-11-20.
The client deployment remains one parking lot; isolation does not add multi-site
operator workflows. The [planning/design roadmap](../planning/planning-design-roadmap.md)
tracks Brandon's solo design work before his partner joins implementation.

## 2. Users and operating context

- **Administrator:** Isaac Baltodano, parking owner; manages configuration,
  reviews operations and revenue, and resolves corrections.
- **Operators:** two individually identified users handling day and night
  operations, vehicle movements, collections, and subscriptions.
- **Customers:** drivers and subscribers whose vehicles and payments are
  recorded. They do not have application accounts or a customer portal.
- **Location:** one parking lot in Diriamba, Carazo, Nicaragua.
- **Environment:** local web application installed on a Windows 11 computer;
  accessible through Chrome or Edge on Windows 11 computers on the same Wi-Fi.
  Mobile and other operating systems are outside the supported scope.

Ordinary operations must work without Internet access while the host and local
network are available. This does not mean the application works during a power
outage or while the host is unavailable.

## 3. Product scope

Included: authenticated accounts, vehicle identification, entry and exit,
configurable tariffs, coverage and reentry, subscriptions, covered-area
capacity, cash and transfer collections, USD conversion and change, shift
summaries, correction approval and history, autocomplete, expiration alerts,
administrator indicators, movement filters, Excel export, and automatic local
midnight backups with optional USB export and recovery.

Excluded:

- Google Drive integration and cloud backups.
- Registro por Apagón: delayed capture of historical entries, exits, or payments
  and reconstruction of historical outage transactions. The limited
  current-occupancy reconciliation in PARK-09 is included.
- Independent offline clients or synchronization after outages.
- Public portals, application-provided Internet remote access, multiple sites,
  and customer self-service.
- Card payments, banking integrations, automatic transfer verification, and
  automatic exchange-rate updates.
- Thermal printers, invoicing, and sending receipts.
- Numbered spaces, reservations, or guaranteed covered-space availability.
- Automatic import of old notebooks.
- Exact cash-drawer reconciliation, tracking physical handovers or withdrawals,
  and verifying cash actually delivered to the owner.

The owner may coordinate AnyDesk use outside this application. The product does
not provide a mechanism to prevent interference when two people control the same
desktop. Historical customer onboarding is manual through administrator-only
initial setup, with original subscription dates and no new collection.

## 4. Terms

| Term                | Meaning                                                                       |
| ------------------- | ----------------------------------------------------------------------------- |
| Visit               | One recorded entry followed by its recorded exit.                             |
| En Parqueo          | A vehicle with a recorded entry and no completed exit.                        |
| Coverage            | A paid period allowing parking and eligible reentries until its expiration.   |
| Daily tariff        | The configured normal daily charge for a vehicle category.                    |
| Subscription        | A weekly or monthly entitlement associated with up to two vehicles.           |
| Outstanding balance | Amount still owed after accounting for applicable coverage and payments.      |
| Collection          | A recorded payment for a service; distinct from cash tendered and change.     |
| Shift               | An operator's collection period; closing it does not represent cash handover. |

## 5. Functional requirements

### 5.1 Accounts and permissions

- **AUTH-01:** Provide three password-protected individual accounts: two
  operators and one administrator. Identify the responsible user on movements,
  collections, correction requests, and resolutions.
- **AUTH-02:** Operators may register entries/exits, access necessary vehicle
  and subscription details, record collections and renewals, view operational
  alerts and covered capacity, request corrections, and view their shift
  summary.
- **AUTH-03:** Operators must not view previous days' revenue, change tariffs,
  export the database, or directly edit/delete previous collections.
- **AUTH-04:** The administrator may perform ordinary operations, configure
  tariffs, exchange rate, covered capacity and change fund, manage
  subscriptions, resolve corrections, inspect movement/correction history, view
  indicators, filter records, export Excel, and initiate USB backups.
- **AUTH-05:** Permission restrictions apply regardless of the access route. No
  role may override the fully-paid exit requirement.

### 5.2 Vehicles and lookup

- **VEH-01:** Assign each vehicle a stable internal identifier independent of
  its plate. Support vehicles with a plate and the states Sin placa / En
  trámite.
- **VEH-02:** Record plate/status, driver name, phone, identity number (cédula),
  category, make, color, and distinguishing characteristics. Cédula is mandatory
  without a plate and optional with one. Category, driver name, and plate or
  explicit unplated status are required. For unplated vehicles, make, color, and
  distinguishing description are also required. Phone is optional. Normalize
  plate capitalization and spacing, prevent duplicate plates, and allow foreign
  formats without a single rigid national pattern.
- **VEH-03:** Distinguish different vehicles without plates through their
  identity and descriptive information. Adding a plate must preserve history,
  coverage, and subscription associations.
- **VEH-04:** Autocomplete by partial plate or cédula to retrieve existing
  driver and vehicle information. When several vehicles match, allow selection
  of the intended vehicle rather than assuming the cédula uniquely identifies
  one.
- **VEH-05:** Support Moto / Small, Carro / Sedán, Camioneta, Camión Liviano,
  and Camión Grande categories.

### 5.3 Entry, exit, and daily coverage

- **PARK-01:** Register vehicle entry and keep the vehicle En Parqueo until a
  completed exit. Prevent more than one active visit for the same vehicle.
- **PARK-02:** Collect payment at entry when no valid coverage applies. Record
  entries under a valid subscription or paid reentry coverage at zero additional
  charge. Valid subscribers have no entry-time surcharge.
- **PARK-03:** An uncovered entry from 04:00 inclusive to 23:00 exclusive costs
  one daily tariff and covers exactly 24 hours from entry.
- **PARK-04:** An uncovered entry from 23:00 inclusive to 04:00 exclusive costs
  two daily tariffs and expires at the next 11:00. For example, 23:00 entry
  expires the next morning; 01:00 entry expires that same morning.
- **PARK-05:** Exit exactly at expiration has no surcharge. After expiration,
  charge one normal daily tariff for each additional started 24-hour period
  measured from expiration. This additional tariff is never doubled for
  madrugada.
- **PARK-06:** Show an overstay alert and outstanding balance. Collect only the
  unpaid amount; do not collect previously paid amounts again.
- **PARK-07:** Block checkout until fully paid, for both roles. A rejected exit
  leaves the vehicle En Parqueo. There is no administrator-authorized unpaid
  exit.
- **PARK-08:** Allow free reentry while paid coverage remains valid, even across
  midnight. Reentry neither restarts nor extends expiration and works without a
  plate through the vehicle's stable identity.

- **PARK-09:** During an outage, staff may continue operations using a separate
  paper ledger. After service returns, only the administrator may reconcile
  current vehicle presence and actual parking area against a physical check.
  Record the responsible administrator, reconciliation time, reason, and
  before/after presence. This is a current-state correction, not a backdated
  entry or exit; do not fabricate historical timestamps, collections, or paid
  coverage. Preserve existing financial and movement history. Paper-only
  transactions remain outside software revenue reports. Reconciliation must
  respect covered capacity and the one-linked-vehicle-inside constraint; any
  physical violation must be resolved rather than hidden by an inaccurate count.

- **PARK-10:** For reconciled presence without trustworthy entry/coverage,
  display Control en libreta with billing unknown, never a zero balance. Resolve
  the entire affected stay in the external paper ledger. Only the administrator
  may confirm settlement and record the actual current departure as a presence
  event, with actor, recording time, mandatory reason and optional ledger
  reference. Without confirmed settlement, the case remains unresolved. Do not
  fabricate a historical visit, collection, coverage or surcharge clock at
  reconciliation. This records the administrator's attestation, not software
  proof of payment; paper revenue stays outside software reports. Existing
  trustworthy visits and coverage retain ordinary billing. A later real entry
  follows normal rules.

### 5.4 Subscriptions and renewal

- **SUB-01:** Support weekly subscriptions lasting seven calendar days and
  monthly general/covered subscriptions lasting thirty calendar days. Initial
  validity starts at payment and expires at the same local time of day.
- **SUB-02:** Associate up to two vehicles, with or without plates, to a
  subscription. Only one associated vehicle may be inside at a time. A vehicle
  must not have overlapping valid periods across different subscriptions.
- **SUB-03:** Both roles may record new-subscription and renewal payments.
  Operator collections belong in that operator's shift summary.
- **SUB-04:** Early renewal adds the purchased period to the current expiration,
  preserving remaining validity.
- **SUB-05:** If the vehicle remains inside after expiration, late renewal
  begins at the previous expiration and covers elapsed time. Do not additionally
  charge daily fees for a period covered by that renewal.
- **SUB-06:** If a subscription expires while the vehicle is outside, later
  renewal starts at the new payment time, not the previous expiration. If the
  customer paid daily parking for the current visit before renewing, credit that
  payment toward the subscription, which starts at renewal payment time. Do not
  credit completed earlier visits. Outside status means neither linked vehicle
  is inside at expiration. If either remains inside, the continuous-stay renewal
  rule applies.
- **SUB-07:** If an expired subscriber inside does not renew, charge uncovered
  time at the normal daily tariff. If it changes plan while remaining inside,
  new period starts at the previous expiration. If one renewal period cannot
  cover the elapsed continuous stay, require enough consecutive subscription
  periods to cover it when renewal is chosen. Alternatively, settle uncovered
  time at daily tariffs. Show both totals before collection. A plan change
  before expiration takes effect at the existing expiration; after expiration
  while outside, the selected plan starts at payment time. For continuous-stay
  renewal, credit only daily payments for overlapping coverage, never completed
  earlier visits or the same payment twice. Credit exceeding the subscription
  charge requires administrator correction rather than an automatic refund.
- **SUB-08:** Show upcoming-expiration alerts starting three days before
  expiration (exactly 72 hours) and an expired alert at expiration.
- **SUB-09:** Administrator-only initial onboarding records existing
  subscriptions with linked vehicles, plan, and original start/expiration dates,
  marked as existing subscriptions. It creates no collection or revenue.

### 5.5 Covered area

- **ROOF-01:** Restrict covered parking to Mensual con Techo subscriptions.
- **ROOF-02:** Start with capacity for 20 vehicles, editable by the
  administrator. Show current occupancy and update it on covered entries and
  exits.
- **ROOF-03:** Block an additional covered entry when capacity is reached.
  Capacity must hold even when different devices submit entries concurrently.
- **ROOF-04:** Covered service is subject to availability and does not reserve a
  place. Communicate that condition when recording a covered subscription.
- **ROOF-05:** When covered parking is full, a covered subscriber may choose
  general parking without an additional charge. Count occupancy by the actual
  area used. Expiration or a plan change does not free a physically occupied
  covered place; keep counting it until the vehicle exits or is moved to the
  general area. Record area changes so occupancy reflects the physical location.
  Block capacity reductions below current covered occupancy.

### 5.6 Payments and monetary settings

- **PAY-01:** Accept cash in córdobas or USD, manually recorded BAC/Lafise
  transfers to the owner's account, and combinations of supported methods.
  Transfer reference is optional; no automatic bank verification occurs.
- **PAY-02:** Calculate USD conversion and change in córdobas using the
  administrator-configured rate. Do not automatically update that rate.
- **PAY-03:** Round córdoba amounts and change to whole córdobas, with exact
  halves rounded upward. Keep full precision during USD conversion, combine
  payment components, and round final change once. Preserve original currency
  amounts and record the rounding adjustment so totals reconcile. Do not round
  the exchange rate to a whole number.
- **PAY-04:** Distinguish the service amount collected, currency and method,
  amounts received, exchange rate used, and change given. Transfers are not
  physical cash in the drawer.
- **PAY-05:** Preserve the values used for completed collections so later
  configuration changes do not rewrite financial history. Preserve the daily
  tariff at entry for that visit's overstay calculations. New purchases and
  renewals use current configured prices. If the admission charge changes
  between review and confirmation, show the revised quote and require fresh
  confirmation before recording payment or admission.
- **PAY-06:** Weekly tariffs are independently configurable. A weekly
  subscription with different vehicle categories uses the higher-priced
  category. Uncovered time uses the category of the vehicle actually inside.
  Monthly prices are uniform across categories.

### 5.7 Shifts and corrections

- **SHIFT-01:** Recognize day operations from 05:00 to 19:00 and night
  operations from 19:00 to 05:00 the following day. These are different
  boundaries from the parking tariff rules.
- **SHIFT-02:** On closing, show the operator's collections separately as cash
  C$, cash USD, and transfers, including subscription collections.
- **SHIFT-03:** Support an administrator-configurable change fund. Closing a
  shift does not mean cash was delivered to the administrator; money can remain
  for the next operator. Physical handover and reconciliation stay manual.
- **SHIFT-04:** Operators explicitly open and close shifts using scheduled hours
  as defaults. Record actual opening and closing times. An unclosed previous
  shift requires administrator resolution. Substitute operators use their own
  accounts. Operators may view their entire current night shift after midnight
  despite the general restriction on previous-day revenue.
- **SHIFT-05:** Administrator collections appear in a separate administrator
  summary and daily revenue, not in operator collection totals.
- **CORR-01:** An operator requests correction with a mandatory reason instead
  of modifying a past collection. Only the administrator may resolve the request
  and authorize correction or cancellation.
- **CORR-02:** Preserve the original movement and resolution, reason, and
  responsible users. A replacement collection must not conceal the original.
- **CORR-03:** Preserve the original closed-shift summary. Record a linked
  adjustment when the administrator approves a correction; show the original
  amount, adjustment, and corrected total separately. Record whether money was
  actually refunded. Correction approval alone does not imply cash was returned.

### 5.8 Administration, search, and export

- **REPORT-01:** Show subscriptions labeled expiring soon or expired, unique
  vehicles entering during the reporting period (reentries do not increase the
  count), and collections received during that period. Show refunds/adjustments
  separately and the resulting net total, without counting the same refund twice
  as both a refund and an adjustment. A reporting day runs from midnight
  inclusive to the next midnight exclusive in Nicaragua. This does not alter
  individual vehicle coverage, which follows PARK-03–05.
- **REPORT-02:** Allow the administrator to search movements by date range or
  plate and inspect collection and cancellation history.
- **REPORT-03:** Export movement and collection history to Excel (.xlsx). Export
  the currently filtered results into separate Movements and Collections sheets.
  Include timestamps, vehicle identifier/plate, category, responsible user,
  subscription or service, and movement status. Collections additionally include
  amount, currency, method, exchange rate, change, shift, and correction
  references. Exclude customer cédulas and phone numbers by default.

### 5.9 Local backup and USB recovery

- **BACKUP-01:** Automatically create a consistent local database snapshot at
  midnight in Nicaragua when the host application service is available. This
  must not require an open browser or Internet access. The administrator may
  optionally copy an already completed snapshot to USB connected to the host.
  USB export is not mandatory for daily operations or shift closure.
- **BACKUP-02:** Snapshots must recover accounts, vehicles, active visits,
  coverage, subscriptions, collections, settings, and correction history as of
  the snapshot time. Provide a documented, validated restoration procedure.
- **BACKUP-03:** Display the timestamp of the last successful snapshot and clear
  success/failure status. Do not report success on incomplete or failed local
  writes or USB copies. An unusable snapshot is not a valid recovery source.
- **BACKUP-04:** Only the administrator may export snapshots or restore. Restore
  requires stopping active operations and confirmation of the snapshot that will
  replace current data. Recovery loses changes after that snapshot. Keep the
  latest 30 successful local snapshots; never remove an older snapshot before
  its replacement succeeds. USB rotation is an optional external practice. If
  midnight is missed because the service is unavailable, create one snapshot at
  next service startup, labeled with the actual creation time, not midnight.
  Loss of changes since the last successful snapshot is accepted: nearly 24
  hours with successful nightly backups, potentially longer after failures.
  Restore before operations resume; no fixed maximum restoration time is
  promised.

## 6. Initial operational configuration

These are parking business values, not software-development prices. The
administrator can configure daily and weekly tariffs independently.

| Category       | Daily C$ | Weekly C$ | Monthly general C$ | Monthly covered C$ |
| -------------- | -------: | --------: | -----------------: | -----------------: |
| Moto / Small   |       30 |       210 |              1,500 |              2,000 |
| Carro / Sedán  |       40 |       280 |              1,500 |              2,000 |
| Camioneta      |       60 |       420 |              1,500 |              2,000 |
| Camión Liviano |      100 |       700 |              1,500 |              2,000 |
| Camión Grande  |      150 |     1,050 |              1,500 |              2,000 |

- Exchange rate: C$36.62443 per USD1, manually configurable.
- Change fund: C$200, configurable.
- Covered capacity of vehicles under roof: 20 vehicles, configurable.
- Business times are local to Diriamba, Nicaragua (America/Managua).

## 7. Product quality requirements

The following express observable product outcomes; implementation mechanisms
belong in future architecture and system-design documents.

- **QUAL-01:** Operate on Windows 11 using Chrome or Edge on the host and
  supported LAN computers without Internet access.
- **QUAL-02:** Concurrent operations or repeated submissions must not produce
  duplicate collections, duplicate active visits, two linked vehicles inside, or
  covered occupancy above capacity.
- **QUAL-03:** A failed operation must not be reported as completed or leave
  contradictory payment, coverage, and presence records. Previously completed
  operations must remain available after an ordinary application restart.
- **QUAL-04:** Monetary totals must reconcile under the approved rounding
  policy; display service revenue separately from cash received and change.
- **QUAL-05:** Access controls must protect operational and personal information
  according to user permissions, including when users bypass normal navigation.
- **QUAL-06:** Recovery must be demonstrated using a real backup, not merely by
  confirming that a file was created.
- **QUAL-07:** Alerts, outstanding balances, expiration times, and failed
  operations must be understandable to operators. The interface, validation
  messages, reports, and exports must be in Spanish.

## 8. Acceptance criteria

Each scenario links to requirements so later design and tests can retain
traceability. Scenarios dependent on an open policy are not final acceptance
rules until that policy is resolved.

| ID    | Scenario and expected result                                                                                                                                                                                                                            | Requirements             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-01 | Sedan enters at 01:00: initial C$80; exits at or before 11:00 with no additional charge; at 12:00 owes C$40.                                                                                                                                            | PARK-04–07               |
| AC-02 | Sedan enters at 08:00 and stays 49 hours: total C$120; C$80 remains after the initial C$40 payment.                                                                                                                                                     | PARK-03, PARK-05–07      |
| AC-03 | Entries at 03:59:59 and 23:00 use madrugada; entries at 04:00 and 22:59:59 use 24-hour coverage. Exact expiration incurs no surcharge; immediately afterward starts an additional period.                                                               | PARK-03–05               |
| AC-04 | An exit with an outstanding balance is rejected for either role and leaves presence unchanged; full payment permits checkout.                                                                                                                           | AUTH-05, PARK-07         |
| AC-05 | A vehicle exits and reenters before coverage expires, including across midnight, without charge or expiration extension.                                                                                                                                | PARK-08                  |
| AC-06 | Two unplated vehicles remain distinguishable; assigning a plate to one preserves its history and coverage.                                                                                                                                              | VEH-01–04                |
| AC-07 | Early renewal preserves remaining time; renewal after expiry while continuously inside does not also charge daily fees for the same covered time.                                                                                                       | SUB-04–05                |
| AC-08 | A subscription expires while its vehicle is outside; renewal two days later starts at the new payment time for the purchased duration.                                                                                                                  | SUB-01, SUB-06           |
| AC-09 | Concurrent entries cannot admit both vehicles on one subscription or admit two vehicles to the final covered place.                                                                                                                                     | SUB-02, ROOF-03, QUAL-02 |
| AC-10 | Mixed payments reconcile service amount, tendered money, and change using whole-córdoba rounding; subsequent rate changes do not change the completed collection. Conversion retains precision; final change is rounded once, with exact halves upward. | PAY-01–05                |
| AC-11 | A night shift spans midnight without losing attribution; collection totals remain separated by method and currency. Administrator collections are reported separately.                                                                                  | SHIFT-01–02              |
| AC-12 | An operator cannot directly modify a prior collection; an authorized correction preserves the original and resolution. Closed-shift corrections retain the original summary and a linked adjustment; actual refunds are tracked separately.             | AUTH-03, CORR-01–03      |
| AC-13 | Indicators and Excel output reconcile with movement and collection history under REPORT-01–03 definitions.                                                                                                                                              | REPORT-01–03             |
| AC-14 | Restore a USB backup and verify its accounts, active visits, coverage, collections, settings, and correction history. Failed USB writes show failure.                                                                                                   | BACKUP-01–04, QUAL-06    |
| AC-15 | With Internet disconnected but host and Wi-Fi available, authorized operators complete ordinary entry, collection, renewal, and exit workflows.                                                                                                         | QUAL-01                  |
| AC-16 | Repeating a payment submission does not duplicate a collection; restarting the application retains completed operations.                                                                                                                                | QUAL-02–03               |
| AC-17 | At midnight, create a consistent local snapshot without an open browser. If the service was unavailable, create one at next startup with its actual timestamp. Retain 30 successful snapshots and preserve older copies if replacement fails.           | BACKUP-01–04             |
| AC-18 | After paper outage operations, an administrator reconciles current presence and parking area. Preserve the audit trail and existing history; do not create backdated visits, collections, or coverage. Operators cannot perform this action.            | PARK-09, AUTH-05         |

Additional acceptance: for PARK-10, an operator cannot confirm departure for a
Control en libreta case. An administrator confirmation preserves the settlement
attestation and presence event without creating revenue, coverage or a
historical visit. Missing confirmation leaves the case unresolved.

## 9. Confirmed decisions and open questions

Confirmed by Brandon:

- Vehicles cannot have overlapping valid periods across separate subscriptions.
- Unknown outage stays are settled entirely on paper; only the administrator
  confirms settlement and current departure under PARK-10.

- Select all features of the full proposal except Google Drive backup and
  Registro por Apagón; retain USB backup and the USD calculator.
- Block checkout until fully paid, without an administrator exception.
- Round córdoba amounts and change to the nearest whole córdoba.
- When a subscription expires while the vehicle is outside, later renewal starts
  at the new payment time.
- Q02: retain conversion precision, combine payment components, round final
  change once, round exact halves upward, and record rounding adjustments.
- Q03: credit the current visit's daily payment toward renewal after expiry
  outside; do not credit completed earlier visits.
- Q04: for a long continuous stay, offer enough consecutive renewal periods to
  cover the lapse or daily settlement, showing both totals.
- Q04: schedule early plan changes at existing expiration; start changes after
  expiry outside at payment. Credit overlapping daily payments once and refer
  excess credits for administrator correction.
- Q05: explicitly open/close shifts, preserve actual times, require
  administrator resolution of unclosed shifts, use individual substitute
  accounts, permit the full current night summary, and report administrator
  collections separately.
- Q03: outside means neither linked vehicle is inside at expiration; otherwise
  apply continuous-stay renewal from the previous expiration.
- Q06: retain closed summaries and linked adjustments; distinguish correction
  approval from actual refunds.
- Q07: unique entering vehicles, explicit subscription statuses, separate
  collections and adjustments with net totals, and filtered two-sheet Excel
  export are approved. Reporting days run midnight to midnight in Nicaragua.
- Q08: allow general-area fallback without extra charge; keep covered occupancy
  until exit or physical relocation; block capacity below current occupancy.
- Q09: independent weekly prices, higher category for mixed-category weekly
  subscriptions, entry-time daily tariff for visit overstay, current purchase
  and renewal prices, and uniform monthly prices.
- Q10: Windows 11 with Chrome or Edge; automatic local midnight snapshots,
  optional administrator USB export, administrator-only restore, and retention
  of 30 successful snapshots. This supersedes manual-only backup scope.
- Q11: administrator initial onboarding preserves original subscription dates
  and records no new collection.
- Q13: Spanish throughout, required identification fields, optional phone,
  normalized unique plates allowing foreign formats, and 72-hour alerts.
- Q10: catch up a missed midnight snapshot once at next startup using actual
  creation time. Accept data loss since the last successful snapshot and require
  restoration before operations resume, with no fixed recovery-time commitment.
- Q12: continue outage operations on paper; allow administrator-only correction
  of current occupancy afterward, without historical transaction reconstruction.
- Keep this document focused on requirements; record architecture, system
  design, and course alignment in their linked documents.

All questions Q02–Q13 have been resolved through the confirmed decisions above.
This confirms the requirements baseline, not an architecture or implementation.

## 10. Limitations to retain in future design

Outage transactions remain in the external paper ledger and are not recreated as
software revenue or historical visits. The administrator can reconcile current
occupancy after a physical check, but this does not recover missing financial
history or create proof of payment for paper-only activity.

Local and USB recovery cover only data in the selected successful snapshot.
Local snapshots alone do not protect against failure or loss of the host disk.
It cannot promise zero data loss or protection when all copies are lost
together.

Shift summaries describe recorded collections, not audited drawer cash or
verified handovers. Covered subscriptions provide eligibility, not a reserved
space. These limits must remain visible in future product decisions.
