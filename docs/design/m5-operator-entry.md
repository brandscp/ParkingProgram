# M5 operator entry workflow

<!-- Maps the first M5 screen batch and entry states to the approved HTTP contract. -->

[Private Stitch project](https://stitch.withgoogle.com/projects/2141806657184605031) · [Interface direction](../architecture/design.md) · [M4 contract](../openapi.json)

## Desktop layout

- When the operator opens or returns to an active shift, focus **Placa o cédula** with the placeholder **Escriba la placa**. The empty landing has no vehicle list. After input, show matching vehicles and let the operator choose the intended record.
- Keep vehicle, coverage, amount due, payment and confirmation in the operations workspace. The draft uses side-by-side panels at about 1280 px wide, with a stacked layout for narrower desktop windows. The actual parking desk resolution is unknown.
- Use synthetic records for walkthroughs. Review status is draft pending Brandon's approval.

## Stitch drafts

| Preview | Stitch screen ID |
| --- | --- |
| [Iniciar sesión](m5-screens/sign-in.png) | `0084cbbd0f7046f78246c289d302eb2c` |
| [Abrir turno](m5-screens/open-shift.png) | `7e002731896b4fa686ab21818918cb09` |
| [Buscar vehículo](m5-screens/vehicle-search.png) | `58f464986cc14d2abcc8923919b0175c` |
| [Cobrar y registrar entrada](m5-screens/entry-payment.png) | `452e16a72066417a893f2654aeb29fa8` |
| [Entrada confirmada](m5-screens/entry-confirmed.png) | `690905a2e0ab4262930338aaddc79544` |

The [updated search](m5-workflows.html#search) accepts complete or partial plate or cédula. The [expanded mixed payment](m5-workflows.html#mixed) shows estimated expiration, original currencies, the example exchange rate and rounded change. These local review screens supersede the corresponding PNG drafts for these details.
Use the [repository interface brief](../architecture/design.md) for reusable components. The
automatically generated Stitch guide includes parking bay maps and barrier controls
outside the project scope.

## Screen-to-operation mapping

| Screen or state | Page/form and OpenAPI operation | Walkthrough |
| --- | --- | --- |
| Iniciar sesión | `POST /login` → `login`; `GET /account` → `getSession` | Use the operator's own account. Invalid credentials show one generic message. A temporary credential must be changed before operations. |
| Abrir turno | `GET /shifts/current` → `currentShift`; `POST /shifts` → `openShift` | Open the shift explicitly. The server records the actual time. Reuse an existing own shift after sign-in and show when an unresolved previous shift requires administrator action. |
| Buscar vehículo | `GET /vehicles` → `searchVehicles`; `GET /vehicles/{vehicleId}` → `getVehicle`; `POST /vehicles` → `registerVehicle` | Empty first view, typed matches and explicit selection. Offer registration when there are no matches. Use cédula and descriptions to distinguish unplated vehicles (AC-06). A foreign record receives the same handling as an unavailable record. |
| Revisar y cobrar entrada | `POST /parking/daily-admissions/quote` → `quoteDailyAdmission`; `POST /parking/daily-admissions` → `confirmDailyAdmission` | Show the service, area, estimated coverage, due amount and tender together. Confirm payment and entry in one action. Review tariff boundaries, mixed tender and change (AC-01–03, AC-10). |
| Entrada con cobertura | `POST /parking/entitled-admissions` → `admitCoveredByEntitlement` | Show **Confirmar entrada** when existing coverage applies. Full covered area requires an explicit general-area choice for the covered subscriber, with no extra charge. Preserve the original coverage expiration on reentry (AC-05, AC-09). |
| Entrada confirmada | Outcome of `confirmDailyAdmission` or `admitCoveredByEntitlement`; `GET /receipts/{receiptId}` → `getReceipt` when a payment receipt exists | Show committed entry, actual parking area, confirmed coverage and the receipt link for a paid entry. Allow the operator to start another search. |
| Resultado pendiente | `GET /operations/{requestId}` → `operationResult`; `POST /parking/daily-admissions` → `confirmDailyAdmission` for same-command replay | Use the inline recovery states below. Preserve the original submission until the result is known (AC-16). |

## Payment recovery states

| Situation and preview | What the operator sees and can do | Contract behavior | Stitch screen ID |
| --- | --- | --- | --- |
| [The entry submission loses its response](m5-screens/entry-payment-no-response.png) | **Resultado del cobro sin confirmar**. Keep the selected vehicle and original tender visible and read-only. Offer **Verificar resultado**. Ask the operator to wait before collecting again or giving change. | Preserve the original request ID, quote token and tender. Look up the authorized result with `operationResult`. | `261d7302f0244517a0d42fe3c876a33d` |
| [Lookup finds no committed result yet](m5-screens/entry-payment-no-result.png) | **El cobro sigue sin confirmar**. Offer **Reintentar la misma operación** with the same values. Keep the payment and ordinary entry controls blocked for this attempt. | Lookup `404` can mean the original request is still running. Resubmit `confirmDailyAdmission` with the original request ID and identical command inputs. | `f65ede8c36424f98b5d307993943e6ea` |
| [Lookup or replay confirms the original entry](m5-screens/entry-payment-recovered.png) | **Cobro y entrada confirmados**. Show the original receipt and recorded change, if any. Restore **Ver recibo** and **Buscar otro vehículo**. | Use the committed result's identifiers. Retrieve the authorized original receipt through `getReceipt`. Obtain any displayed visit and expiration details from committed records in the server-rendered view. The lookup payload contains identifiers only. | `5abfc7a7af284f04b86397f7a260d1de` |
| [The server definitively rejects the tender](m5-screens/entry-payment-rejected.png) | **Cobro rechazado** with a field error. Preserve the selection and allow correction of the amount. | A `422 invalid_tender` ends the attempt without a committed payment or visit. A corrected submission is a new command with a new request ID. | `e6304c8ecfc048698b4a522a108cb1a9` |
| [The server definitively rejects outdated terms](m5-screens/entry-payment-quote-changed.png) | **La tarifa cambió**. Show the previous and new totals and the updated change. Require explicit confirmation of the new terms. | A `409 quote_changed` returns revised terms with no committed payment or visit. Use the revised quote token and a new request ID only after confirmation. | `a7d6fd0ddafc4c50bea6219e1c5db5a6` |

If verification itself fails or the service is unavailable, retain the unconfirmed
state and offer **Verificar resultado** again. If the session expired, return to
the existing sign-in screen and resume only after the same operator signs back in
and passes authorization. An authorization failure stops recovery without revealing
any receipt details. Prevent concurrent clicks while a lookup or replay is running.

For the AC-16 walkthrough, use a C$ 40 charge with C$ 50 cash tendered. Simulate a
lost response after commit, verify the original receipt and check that the recorded
change is C$ 10. Then simulate a lookup that finds no result while the write is still
running and verify that replay settles the same operation once. These are design
review cases for later execution against the application.

## Review cases for the same workspace

- **Datos inválidos.** Display field-level errors and keep the vehicle selection and useful payment inputs.
- **Acción no disponible.** Clearly distinguish a missing shift, failed request and uncertain submission. Recheck authorization through the mapped operations and show payment success only after confirmation.
