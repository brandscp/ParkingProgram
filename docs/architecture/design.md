# ParkingProgram interface design

This specification guides the redesign of the Spanish-language interface used at
the parking desk in Diriamba. The operator should be able to identify the right
vehicle, see its current state, and start the appropriate action in one
workspace. The administrator should be able to trace every displayed amount back
to the authorized reporting period and supporting records.

The attached references inform the navy palette, operator workspace,
administration layout, and order of information on the receipt. **Control de
Parqueo** and the [parking mark](../assets/parking-mark.svg) are the current
working identity. The screen layouts are proposals for visual review. Product
behavior and scope follow the [PRD](../requirements/PRD.md),
[SRS](../requirements/SRS.md), and [HTTP contract](../openapi.json).

## Visual system

| Token              | Value     | Use                                                                             |
| ------------------ | --------- | ------------------------------------------------------------------------------- |
| `--navy-deep`      | `#0B1F3B` | Operator header, admin sidebar, receipt header, primary text, pressed actions |
| `--navy-secondary` | `#123A63` | Shift panel header, light-surface links, hover state for primary actions        |
| `--action`         | `#2F5D8C` | Primary buttons, selected navigation and options, chart bars, focus on light surfaces |
| `--border`         | `#C9D6E5` | Card borders, table rules, chart gridlines                                      |
| `--background`     | `#F2F5F8` | Page canvas, subdued section headers and total bands                            |
| `--surface`        | `#FFFFFF` | Forms, cards, tables, text on navy and blue fills                               |
| `--muted`          | `#475569` | Secondary information on white or the page canvas                               |
| `--control-border` | `#64748B` | Input boundaries and outlined control boundaries on light surfaces              |

| Status  | Text      | Background | Example                           |
| ------- | --------- | ---------- | --------------------------------- |
| Success | `#166534` | `#DCFCE7`  | **Cobro confirmado**              |
| Warning | `#78350F` | `#FEF3C7`  | **Saldo pendiente**               |
| Error   | `#991B1B` | `#FEE2E2`  | **No se pudo completar el cobro** |
| Neutral | `#123A63` | `#F2F5F8`  | **En parqueo**                    |

- Use local Segoe UI with system fallbacks. Use 16 px body text at 1.5 line
  height, 24–28 px for page titles, 18–20 px for section headings, and 14 px for
  metadata. Use semibold for labels, plates and values with operational weight.
  Give confirmed totals and amounts due the largest type in their panel.
- Use a 4 px spacing grid, 12–16 px between related controls, and 24 px between
  sections. Use 16–24 px card padding, 8 px control corners and 12 px card
  corners. Use at least 44 px for control height and 48 px for vehicle search.
  Let buttons grow vertically when labels wrap.
- Use one filled primary action per decision. Use outlined buttons for
  alternatives, underlined links for navigation within text, and error styling
  for consequential actions when confirmation is available. Disabled controls
  pair with nearby text that explains how to proceed. Status badges pair
  readable text with color.
- Use the same P mark on sign-in, navigation and the receipt. Use small, local
  line icons alongside labels. Keep decorative icons out of the accessible name.
  Bundle all assets locally. Use the
  [existing EJS shell](../../src/views/partials/start.ejs) and
  [stylesheet](../../src/public/css/parking.css) as implementation entry points.

## Operator workspace

Use a compact navy header with the application name, current shift state and
**Mi cuenta**. Keep the sign-in and open-shift screens focused on one task. On
entering the active workspace, focus **Placa o cédula**. Keep the search and
selected vehicle in the wider column and **Turno actual** in the narrower
column. Place **Registrar vehículo** and **Recuperar recibo** immediately after
the search workspace in reading order, with secondary visual weight.

- **Search and selection.** Keep the label visible above the field. Support
  partial plate and cédula, with an explicit **Buscar** and ordinary links for
  results. Start with an empty search. Update results as the operator types,
  announce the count, and keep focus in the field. Use the plate or **Sin
  placa** / **En trámite** as the title. Use authorized descriptive details to
  distinguish similar results. Let the operator select a match and retain the
  query on returning to results. When there are no matches, keep the query
  visible and offer registration.
- **Selected vehicle.** Show the plate or plate status, useful identifying
  details, current parking state and relevant coverage or area. Bring the next
  action into the same panel. Use **Cotizar entrada** for uncovered entry,
  **Confirmar entrada** with an explicit area for covered entry, and **Revisar
  salida** for a vehicle inside. Covered availability is provisional until entry
  commits. For valid reentry, show the existing expiration and **Sin cobro
  adicional**.
- **Payment and exit.** Keep vehicle identity, server-quoted amount, estimated
  expiration or overstay, and the tender review visible together. Show original
  tender amounts by method and currency, the rate used, the outstanding balance
  or change, and any rounding adjustment. Offer **Confirmar cobro y entrada** or
  **Confirmar cobro y salida** at the final review. **Confirmar salida** is
  available for a zero-balance exit. Insufficient tender leaves the visit open
  for either role.
- **Shift card.** Show the authorized operator's shift and recorded opening
  time. Label scheduled hours explicitly, including the next-day end of a night
  shift. Show **Ver resumen del turno** with totals by currency and method when
  available. In the summary, place **Cerrar turno** after the breakdown,
  including change and change fund. A previous unresolved shift directs the
  operator to administrator assistance. Administrator resolution requires a
  reason.
- **Receipt lookup.** Provide a labeled exact-ID field when the lookup form is
  available. An operator can retrieve a single receipt for a collection they
  recorded, including after shift closure. Use **Recibo no disponible** for
  missing or out-of-scope receipts. Keep a copyable full ID on the receipt.

## Receipt

Use a white document panel with a navy header. Place **Comprobante de
estacionamiento** and the full receipt ID in the header or immediately below it.
Show the local date and time and the committed payment status. Below that, group
the vehicle, responsible operator and other permitted identifying details when
they are available in the authorized record.

Use a **Concepto** / **Importe** table, followed by **Monto recibido** by
payment component and **Vuelto**. Give **Total pagado** a light band and the
strongest emphasis. Include the recorded rate for USD conversion and the
recorded rounding detail when available. Display mixed tender as separate rows,
preserving each original amount and currency. If a correction applies, show the
original receipt and link its authorized resolution or adjustment when
available. A confirmed entry also shows its assigned area, recorded entry time
and coverage expiration, with **Buscar otro vehículo** as the next action.

## Administration

Use a navy sidebar with **Resumen**, **Vehículos**, **Turnos**, **Recibos** and
**Ingresos** as proposed destinations. Show the current section and role and
expose destinations as their authorized pages become available. Keep ordinary
parking operations accessible to the administrator. Place the page title and
active reporting period above the data.

- **Resumen.** Use three compact cards for **Ingresos netos**, **Vehículos
  únicos** and **Estado de turnos** when authorized data exists. The revenue and
  vehicle cards reflect the selected period. Label vehicle counts as distinct
  vehicles that entered during that period. Label shift status as current and
  show the number of active shifts when more than one applies.
- **Revenue trend.** Use a single bar series for daily net revenue, with an
  explicit period, readable axis labels, and a companion table with equivalent
  values. Show negative totals below the zero line. Show the chart when the
  server supplies an authorized daily series. The existing period summary can
  render the totals and breakdown immediately.
- **Recibos recientes.** When an authorized history query is available, show
  date/time, receipt ID, vehicle, total, and status, with **Ver todos** opening
  filtered history. Limit visible personal data to what the task requires.
- **Ingresos.** Keep **Desde** and **Hasta inclusive** visible beside
  **Consultar**. Show collections, administrator collections as part of that
  total, signed adjustments, actual refunds by currency, and net. Net uses
  collections plus signed adjustments. Use the same server filters for history
  and Excel export when export is available. Preserve the original summary and
  linked adjustments in closed-shift and corrections views.

Format timestamps in `es-NI` with `America/Managua`. Use **C$** and **USD**
consistently, right-align numeric columns, and use tabular numerals. Render
recorded amounts with their original currency precision and use server-provided
rounding and totals.

## Feedback, access and layout

| State                                | Expected behavior                                                                                                                                                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search or report loading             | Keep the query or filters visible and announce progress. Show an empty result only after the request succeeds.                                                                                                                         |
| Invalid input or insufficient tender | Show an error beside the field or balance. Preserve valid inputs and focus the first invalid field after submit.                                                                                                                       |
| Quote or capacity changed            | Show the updated terms or available area and ask for fresh confirmation before committing.                                                                                                                                             |
| Confirmation pending                 | Preserve the original request ID and inputs. Disable the action while the outcome is uncertain and offer **Verificar resultado**. When replay is appropriate, offer **Reintentar la misma operación** with the original inputs and ID. |
| Confirmed or recovered payment       | Show the committed receipt once, with the recorded change and the next action.                                                                                                                                                         |
| Session restricted or expired        | Direct the user to password change, sign-in, or shift resolution as appropriate. Render actions from the server-authorized role and scope.                                                                                             |
| Paper ledger reconciliation          | Show **Control en libreta — cobro pendiente de verificar**. Keep the current departure unresolved until the administrator attests to paper settlement with a reason and optional ledger reference. Treat the balance as unknown.       |
| Snapshot restore                     | Show lot and snapshot time, explain that later changes will be replaced, and confirm explicitly. Show maintenance progress until verification succeeds. On failure, show recovery status before operations resume.                     |

Use native links, buttons, forms and tables. Keep keyboard order aligned with
reading order, include a skip link, and keep focus visible with a 3 px ring and
3 px offset. Use action blue on light surfaces and the light canvas color on
navy or blue. Give tables captions or headings and scoped column headers.
Announce result changes and pending states with a status region. Reserve alert
announcements for errors that need immediate attention.

Design for Windows 11 Chrome and Edge, starting at 1280 × 720 CSS px. Stack
operator panels below roughly 960 CSS px with search first. On narrower desktop
windows or at increased zoom, move admin navigation above the content and stack
metric cards as needed. Let long IDs and labels wrap. If a wide data table needs
horizontal scrolling, make its scroll region keyboard-accessible and keep column
headers visible. Verify at 200% browser zoom on both supported browsers.

Color pair checks use a minimum of 4.5:1 for ordinary text and 3:1 for required
control boundaries and focus indicators. White on action blue is 6.85:1. Muted
text on the canvas is 6.93:1. The control border is 4.35:1 against the canvas.
The pale border is reserved for decorative dividers and card edges.

## Delivery and review

Follow the [roadmap](../../ROADMAP.md) for delivery order. Start with the shared
shell, sign-in and shift, then vehicle search, entry payment and recovery. Apply
the same components to exit, receipts, shift summaries and the existing revenue
page. The chart and recent-receipt table shown in the reference depend on
authorized daily reporting and receipt history data. Subsequent client screens
cover subscriptions, corrections, settings, reconciliation and recovery.

Use the [M5 entry operation map](../design/m5-operator-entry.md) and
[M5 acceptance walkthrough](../design/m5-review.md) for existing routes and
exceptional states. Keep server-rendered EJS forms and JSON endpoints mapped to
the same authorized operations. Preserve normal form submission for search and
payments. Use browser JavaScript for search enhancement, announcements and
recovery interactions. Check lot and role scope on the server for every screen
and request.

For a future Stitch handoff, provide this specification and the relevant PRD
scenarios explicitly. Keep mockups and their review notes under `docs/design/`.
The references and M5 drafts are visual evidence. Record runtime checks and
Windows recovery results in their existing verification locations.

Walk the redesigned screens with synthetic records in Chrome and Edge. Verify
keyboard search and selection, unplated matches, mixed tender, stale quotes,
lost-response recovery, unpaid exits, exact-ID receipt retrieval, a shift across
midnight, and a filtered report. Check that actions and status text remain
visible at zoom and that the app loads over the LAN with Internet disconnected.
Use the [verification plan](../verification/verification-plan.md) for linked
test cases and record Brandon's visual sign-off with the screen review.
