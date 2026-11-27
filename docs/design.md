# Interface design and Stitch brief

<!-- Records approved visual direction and the context to pass explicitly to Stitch. -->

## Authority and status

[PRD](PRD.md) controls behavior and scope. [Architecture](architecture.md)
controls technical design. This file controls UI direction and the Stitch handoff.
M5 starts with the [operator entry workflow](design/m5-operator-entry.md), which records draft screens and their operation mappings for review.

Implementation target: Express-rendered HTML/CSS templates and browser JavaScript
for interactions. EJS is the selected template engine. Review screens against the full PRD and use the course-alignment priorities for the earlier presentation.

Required tenant isolation is specified in the [SRS](SRS.md). The client still
operates one parking lot; do not add a tenant switcher or global administrator
dashboard. Every screen action and displayed record must respect authenticated
tenant scope. Brandon reviews the design alone under the
[planning/design roadmap](planning-design-roadmap.md) before implementation begins.

## Approved direction

A simple, functional light interface in Spanish for operators and the administrator
of a single parking lot in Diriamba. Supported clients are Windows 11 desktop
Chrome and Edge. Mobile layouts are outside the agreed scope.

| Token | Value | Use |
| --- | --- | --- |
| Background | #F8FAFC | Application background |
| Surface | #FFFFFF | Forms and panels |
| Text | #0F172A | Primary text |
| Primary | #2563EB | Main actions and identification mark |
| Font | Segoe UI, sans-serif | Locally available Windows typography |

Base body text: 16 px. Emphasize monetary totals and align numerical table values.
Success, warning and error use green, amber and red respectively, always with text.
Exact semantic shades and interaction-state colors remain to be chosen and checked
for contrast. Use visible keyboard focus and persistent labels for inputs.

Proposed layout tokens for initial Stitch screens: 4 px spacing increments,
8 px control/panel corners, and 40–44 px control heights. These are proposals;
the user has approved the palette and typography, not completed screen layouts.

## Identification mark

Purpose: help staff recognize the application at login and in the browser tab.
Use a white P on a blue rounded square; avoid decorative illustrations or a full
branding exercise. A vector draft is in [parking-mark.svg](assets/parking-mark.svg).
Use the provisional label “Control de Parqueo”; the commercial name is unconfirmed.
Keep the same mark at login, in the navigation header, and as a future favicon.
Provide an accessible application name; make the icon decorative beside that name.

## Screen and workflow map

| Screen | Primary workflow |
| --- | --- |
| Sign in / shift | Individual login, open shift, resolve unavailable shift state |
| Parking operations | Search vehicle, inspect coverage, entry, payment, exit, actual area |
| Vehicle details | Identification, linked subscription, visit and coverage details |
| Subscriptions | Create, renew, compare renewal/daily settlement, scheduled plan changes |
| Current shift | Collections by currency/method, close shift, look up one own receipt by exact ID even after close, submit correction reason |
| Administration | Indicators, filtered movements/collections, Excel export |
| Corrections | Inspect originals, approve/reject, record adjustments and refunds |
| Configuration and recovery | Tariffs, capacity, exchange rate, operator password reset, backup status, USB export, restore a selected snapshot |
| Initial setup / reconciliation | Administrator onboarding and physical-presence correction |

The administrator’s recovery screen lists usable snapshots for the current lot with their actual local timestamps. Selecting one shows the lot, snapshot time and a warning that restoration replaces changes made since that time. Offer “Cancelar” and “Confirmar restauración”. Show progress while operations are paused and report success only after verification. On failure, show the recovery status before allowing operations to resume.

Each workflow needs loading, empty, invalid, denied, stale-data, failed, and success
states. A failed request preserves useful form input. An uncertain payment result
must be reconciled using its operation identity before allowing a new collection.
Hide unauthorized navigation and independently enforce authorization on page/form
routes and the API. Show server validation errors next to the relevant fields.
Browser interactions use the same backend rules as ordinary form submissions;
avoid separate client implementations of billing or permission rules.

Start wireframes with: vehicle search → coverage/quote → payment when needed →
confirmed entry. Then cover exit with overstay, subscription renewal, and corrections.
Show covered-space availability as informational until admission is committed.

After opening or returning to a shift, focus plate search on the operations page.
The landing state has no parked-vehicle list. Search also accepts cédula and shows
matching vehicles as the operator types. Keep the selected vehicle, coverage or
quote, amount due and payment controls visible in the same workspace. Use an inline
confirmation state after the server confirms the entry. The parking desk monitor
resolution is unknown. Draft for a standard desktop browser and let the panels
stack on narrower desktop windows.

## Stitch handoff

Use Stitch MCP for screen design. Pass this brief and relevant PRD requirements
explicitly: Stitch must not be assumed to receive the repository or chat history.

First screen batch: login, parking operations with vehicle search, and the entry
payment flow. Apply the palette, typography, proposed spacing and simple P mark.
Show realistic Spanish copy and C$ / USD formatting. Favor readable operational
forms and tables, a clear primary action, and concise status messages.

Include subscribed entry with no extra charge, uncovered entry requiring payment,
full covered area with general-area fallback, and failed/stale submission states.
Do not imply success until the server confirms the operation. Show outstanding
balances clearly and block unpaid checkout for both roles.

Do not introduce cloud dependencies, mobile support, customer self-service,
reservations, thermal receipts, bank verification, historical outage capture,
or Google Drive backup. These are outside the PRD scope.

Keep generated screens and exported assets under docs/design/ when available;
record Stitch project/screen identifiers and review status there. Generated code
must be reviewed for adaptation to server-rendered HTML/CSS templates and browser
JavaScript, accessibility, safe output escaping, and behavior before application
integration. React/TypeScript output is not application-ready for this stack.
All shipped assets must work without Internet.

## M5 review

The [workflow review](design/m5-review.md) links the desktop wireframes, exceptional states, acceptance walkthrough and M4 operation mappings. The later wireframes are standalone HTML for offline review. Stitch was unavailable during this pass. Brandon's visual sign-off remains pending, including the provisional name and P mark.

For the review layouts use white panels, 16 px Segoe UI, 8 px corners and visible blue keyboard focus. Status messages pair text with dark green (#166534), amber (#78350F) or red (#991B1B) on a pale background. Mockups use synthetic values. Verify the implemented controls and layouts on the Windows clients.

## Confirmed outage interface behavior

For PRD PARK-10 show “Control en libreta — cobro pendiente de verificar” for
reconciled presence with unknown entry/coverage. Only administrators can confirm
paper settlement and current departure; require a reason and allow a ledger
reference. Do not display unknown billing as zero or create an ordinary checkout.
