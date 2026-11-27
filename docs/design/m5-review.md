# M5 interface review

<!-- Connects desktop screen evidence to the client acceptance walkthrough and M4 operations. -->

Use the [entry and payment recovery screens](m5-operator-entry.md) and the
screen catalog below. Amounts and dates in independent walkthroughs are
synthetic. The approved Windows desktop target uses local assets, Spanish
labels, Segoe UI and visible keyboard focus. The physical monitor resolution is
still unknown.

## Acceptance walkthrough

| PRD case | Screen                               | Action and expected result                                                                                                                                                                                                                                      |
| -------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01    | Mixed payment → Exit                 | Admit a sedan at 01:00 for C$80. Preview expiry at 11:00. Exit at 11:00 has zero due. At 12:00 the exit quote shows C$40 due.                                                                                                                                   |
| AC-02    | Exit                                 | Admit at 08:00 for C$40. At 49 hours the service costs C$120 in total. Show C$80 outstanding and retain the original C$40 collection.                                                                                                                           |
| AC-03    | Mixed payment → Exit                 | Compare entries at 03:59:59 and 04:00, then 22:59:59 and 23:00. The first and fourth use madrugada. At exact expiry no additional period is due. One second later another period starts.                                                                        |
| AC-04    | Exit                                 | For either role keep the vehicle En parqueo while C$80 is outstanding. Insufficient tender leaves the visit open. Confirm departure only after full settlement commits. A lost response uses the payment recovery workflow.                                     |
| AC-05    | Coverage                             | Reenter across midnight with unexpired coverage. Confirm entry with zero additional charge and preserve the original expiration.                                                                                                                                |
| AC-06    | Search → Vehicle                     | Search by partial cédula. Compare two unplated matches by stable identifier, make, color and description. Assign a plate to the selected record and retain its coverage and history.                                                                            |
| AC-07    | Renewal                              | Early renewal adds time at the existing expiration. For continuous presence after expiry, compare enough consecutive periods from expiration with daily settlement. Apply eligible overlapping credit once. Excess credit goes to administrator correction.     |
| AC-08    | Renewal                              | Both linked vehicles were outside at expiry. Pay two days later and start the purchased duration at payment time. A daily payment on the current visit can be credited. Completed earlier visits cannot.                                                        |
| AC-09    | Coverage                             | Two devices see one covered place. After the first commit, the second sees full capacity and must explicitly choose general parking. An already-inside linked vehicle blocks admission in either area.                                                          |
| AC-10    | Mixed payment                        | With a synthetic configured rate of 36.50, USD1 plus C$4 covers C$40. The C$0.50 change rounds once to C$1. Preserve the original currencies, rate, rounding and change when configuration changes. Transfers stay separate from cash.                          |
| AC-11    | Shift                                | Review a 19:00–05:00 shift after midnight. Close explicitly with separate C$ cash, USD cash and transfers. Administrator collections appear separately. Closing records no physical handover.                                                                   |
| AC-12    | Correction                           | From an exact own receipt, enter a reason. Administrator approves or rejects. Show the closed original, linked adjustment and corrected total. Record money actually refunded separately.                                                                       |
| AC-13    | Reports                              | Filter the same period and plate across history and Excel. Check unique vehicles, gross, adjustments, actual refunds and net without double counting. Workbook sheets Movements and Collections use the same filters and omit cédulas and phones by default.    |
| AC-14    | Backup                               | Choose a usable snapshot for the lot, review timestamp and data-loss warning, confirm and pause operations. Verify accounts, vehicles, visits, coverage, subscriptions, settings, collections and corrections before resuming. A failed USB write stays failed. |
| AC-15    | Search, Mixed payment, Renewal, Exit | Disconnect Internet while keeping host and LAN available. Walk the ordinary workflows with local assets and local payment recording. Execution on the installed clients remains a runtime check.                                                                |
| AC-16    | Payment recovery                     | Lose the response after confirmation. Verify the original result or replay identical inputs and request ID. Show the original receipt once. Recheck committed data after restart during runtime testing.                                                        |
| AC-17    | Backup                               | Check last successful snapshot with its actual timestamp. Midnight runs without a browser. A missed run occurs at startup. Keep the latest 30 successful copies and preserve the prior copy after failure.                                                      |
| AC-18    | Paper                                | Administrator reconciles physical presence and actual area after an outage, preserving existing history. Enforce capacity and linked-vehicle limits. Operator access is denied.                                                                                 |
| PARK-10  | Paper                                | Display Control en libreta — cobro pendiente de verificar when billing is unknown. Require administrator attestation, reason and optional ledger reference for current departure. Preserve the audit event and keep paper revenue outside reports.              |

## Permissions and exceptional states

| Situation                     | Screen behavior                                                                                                                                                                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading or repeated submit    | Keep selection visible, announce progress and disable the pending action. After timeout, verify the original result before offering another collection.                                                                                                          |
| Empty or invalid              | Empty search shows no roster. After typing, show matching records or Registrar vehículo. Keep valid input and attach errors to the field, including missing unplated descriptions or insufficient tender. Empty reports and backup lists show their empty state. |
| Stale                         | Requote changed terms and require fresh consent. Refresh conflicting edits or occupied capacity before another attempt. Never assume a covered space is reserved.                                                                                                |
| Failed or denied              | Preserve input after recoverable failure. Unavailable cross-lot records show a generic unavailable result. Operator navigation omits administration. An administrator still cannot permit unpaid exit.                                                           |
| Recovery paused or failed     | Show restore progress and block ordinary operations. Display the failure status after interruption. Resume only after the recovery status permits it.                                                                                                            |
| Session restricted or expired | A temporary credential leads to Cambiar contraseña. Reauthentication retains the open shift. Resume financial recovery only for the authorized original actor.                                                                                                   |

For TA-01 and TA-02 walk through foreign record lookup, correction, export,
operation result and linked-vehicle assignment. Denial must disclose no foreign
data or partial command result. For TA-03 check separate lots with the same
normalized plate and reject duplicate plates within one lot. For TA-04 list,
export and restore only the administrator's own lot. Runtime isolation, database
enforcement and recovery verification are later tests.

## Screen catalog

Use the selector in the [offline workflow screens](m5-workflows.html) and the
[supplementary states](m5-state-details.html). Controls illustrate the reviewed
states. Financial values are fixtures. The earlier entry and payment recovery
artboards retain their IDs in the [entry review](m5-operator-entry.md). The M4
operation names identify the corresponding page/form and permission contracts in
[OpenAPI](../openapi.json).

| Local review screen                                              | M4 operations                                                                                                                                                          |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Buscar vehículo](m5-workflows.html#search)                      | `searchVehicles`, `registerVehicle`                                                                                                                                    |
| [Cobrar y registrar entrada](m5-workflows.html#mixed)            | `previewTender`, `quoteDailyAdmission`, `confirmDailyAdmission`, `operationResult`                                                                                     |
| [Salida con sobreestadía](m5-workflows.html#exit)                | `quoteExit`, `confirmExit`                                                                                                                                             |
| [Seleccionar vehículo](m5-workflows.html#vehicle)                | `searchVehicles`, `getVehicle`, `updateVehicle`, `registerVehicle`                                                                                                     |
| [Entrada con cobertura](m5-workflows.html#coverage)              | `getOccupancy`, `admitCoveredByEntitlement`, `moveVehicle`                                                                                                             |
| [Revisar renovación](m5-workflows.html#renewal)                  | `listAlerts`, `vehicleSubscriptions`, `getSubscription`, `quoteSubscriptionPurchase`, `purchaseSubscription`, `quoteRenewal`, `renewSubscription`, `setLinkedVehicles` |
| [Cerrar turno nocturno](m5-workflows.html#shift)                 | `currentShift`, `openShift`, `shiftSummary`, `closeOwnShift`, `listShifts`, `resolveShift`, `getReceipt`, `requestCorrection`                                          |
| [Resolver solicitud de corrección](m5-workflows.html#correction) | `listCorrections`, `resolveCorrection`, `recordRefund`, `requestCorrection`, `getReceipt`                                                                              |
| [Historial e indicadores](m5-workflows.html#reports)             | `searchHistory`, `revenueReport`, `exportHistory`, `listAlerts`                                                                                                        |
| [Configuración del parqueo](m5-workflows.html#setup)             | `readSettings`, `configureLot`, `onboardSubscription`, `listOperators`, `resetOperatorPassword`, `changeOwnPassword`                                                   |
| [Conciliar presencia por apagón](m5-workflows.html#paper)        | `reconcilePresence`, `confirmPaperDeparture`                                                                                                                           |
| [Copias y restauración](m5-workflows.html#backup)                | `backupStatus`, `copyBackupToUsb`, `restoreSnapshot`, `restoreStatus`                                                                                                  |
| [Mi cuenta y contraseña temporal](m5-state-details.html#acceso)  | `getSession`, `changeOwnPassword`, `logout`                                                                                                                            |
