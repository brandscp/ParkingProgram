# C06–C08 · Entrega para Fernando y Brandon

## Alcance y decisiones

**C06.** PARK-05–08, PAY y AC-01/02/05/10. La salida exige visita dentro y presencia ordinaria del mismo parqueo. Al vencimiento exacto el saldo es cero. Después se cobra cada bloque iniciado de 24 horas a la tarifa normal guardada al entrar, descontando asignaciones anteriores de sobreestadía. La cobertura continua de períodos vinculados puede ampliar el vencimiento. La firma vincula operación, visita, área, parqueo, actor, intervalo, tarifa, saldo y tipo de cambio. Un cambio devuelve una nueva cotización. El servidor valida el pago y registra cargo, recibo, evento, salida y resultado en la misma transacción. El reingreso conserva el vencimiento, crea otra visita y exige elegir el área. Se verifican vínculo, ocupación, plan y cupo. La presencia en libreta queda bloqueada.

**C07.** SHIFT-01–05, REPORT-01 y AC-11/13. El operador consulta y cierra su turno vigente. El administrador resuelve turnos abiertos con motivo y consulta el historial. El cierre guarda actor, hora real, fondo, vuelto y componentes originales por medio y moneda. Los servicios se suman por recibo, los componentes por línea y los ajustes por corrección. El neto suma servicios y ajustes. Los reembolsos se muestran aparte. La recaudación administrativa es un subconjunto del total. El informe cuenta vehículos distintos.

Se interpretan `from` y `until` como fechas inclusivas de Managua. Una sola fecha selecciona ese día. Sin filtros se consulta hoy. PostgreSQL excluye la medianoche posterior. Las alertas reflejan la vigencia actual con umbral de 72 horas, independientemente del rango de ingresos.

**C08.** Reproducción automática del ciclo, comprobaciones entre dos parqueos y ensayo en Edge. La defensa oral de ambos colaboradores y el acta de auditoría exigida por el curso siguen pendientes.

## Integración y archivos

Las migraciones 001–005 ya contienen las claves compuestas, eventos, visitas, cierres, tablas de cobro y clave de firma. No se añadieron migraciones ni dependencias. Los formularios y JSON pasan por las protecciones C02. `runCommand` bloquea el parqueo, toma la hora, vuelve a autorizar y comprueba la clave antes de consultar el estado mutable. Un fallo revierte también el resultado. Para recuperar una confirmación se consulta `GET /api/operations/{requestId}` o se repite el mismo cuerpo con la misma clave. El actor debe conservar sus permisos.

| Archivos nuevos | Exportaciones o función |
| --- | --- |
| `src/operations/movements/movements.js` | `identifier(id)`, `exitTerms(db, actor, id, instant = null)` y `movementOperations(pool)` con `state(token, vehicleId)`, `quoteExit(token, visitId)`, `preview(token, visitId, quoteToken, tender)`, `confirmExit(token, key, visitId, input)` y `admit(token, key, input)`. Los términos internos contienen la clave y nunca se envían al cliente. |
| `src/operations/reports/reports.js` | `reportOperations(pool)` con `list(token)`, `review(token, id)`, `close(token, key, id, resolve, reason)` y `revenue(token, from, until)`. |
| `src/routes/movements.js` y `src/routes/reports.js` | `movementRoutes(pool, { route, isApi, protect, requestKey, commandBody })` y `reportRoutes(pool, { route, isApi, protect, requestKey, commandBody })`. |
| `src/views/movements/{exit,result}.ejs`, `src/views/shifts/{list,summary}.ejs`, `src/views/reports/revenue.ejs` | Revisión, confirmación, cierre, resolución e ingresos. |
| `test/integration/c06-c08.test.js` y este documento | Ensayo reproducible y evidencia. |

| Archivos compartidos modificados | Integración |
| --- | --- |
| `src/operations/admissions/admission-terms.js` | Expone `signature(key, payload)`. |
| `src/operations/admissions/admissions.js` | Comparte `authorize(pool, token)`, `collectionShift(db, actor, instant)`, `postCollection(db, { lot, accountId }, shiftId, terms, tender, payment, allocations)` y `recoverMovement(db, actor, result)`. Amplía la consulta de operaciones. |
| `src/operations/shifts/shifts.js` | Comparte `projection` y corrige el aviso al administrador con turno vigente. |
| `src/routes/admissions.js` | Expone `lines`, `formFields`, `readTender(body)` y `formValues(tender)`. El preview JSON admite cotizaciones de salida. |
| `src/routes/auth.js`, `src/routes/vehicles.js` | Registro de rutas, mensajes y estado del vehículo seleccionado. |
| `src/views/auth/index.ejs`, `src/views/vehicles/search.ejs`, `src/views/shifts/open.ejs` | Al integrar el diseño de Brandon, conservar enlaces por rol, opciones según presencia, campos ocultos y sección de recuperación C05. |

## Contrato HTTP

Los ejemplos usan V, S, R y Q como marcadores de UUID de visita, turno, recibo y token firmado. Los POST requieren Origin, cookie y CSRF. Las confirmaciones requieren además una clave UUID. Los éxitos siguientes devuelven 200. Las páginas usan las mismas rutas sin `/api`.

| Solicitud | Respuesta ilustrativa |
| --- | --- |
| `POST /api/visits/V/exit-quotes` sin cuerpo | `{"quoteToken":"Q","amountDueNio":"40","nioPerUsd":"36.62443","creditNio":"0","startsAt":"2026-12-03T17:00:00.000Z","endsAt":"2026-12-04T17:00:00.000Z"}` |
| `POST /api/visits/V/exits` con `{"quoteToken":"Q","tender":[{"method":"cash","currency":"NIO","amount":"50"}]}` | `{"visitId":"V","receiptId":"R"}`. Con saldo cero se envía `[]` y el recibo es `null`. |
| `POST /api/parking/entitled-admissions` con `{"vehicleId":"UUID","area":"general"}` | `{"visitId":"V"}` |
| `GET /api/shifts` | Lista de objetos Shift, por ejemplo `[]`. |
| `GET /api/shifts/S/summary` | `shift`, `totals` y, por ejemplo, `originalServiceNio="120"`, `adjustmentNio="-10"`, `netServiceNio="110"`. |
| `POST /api/shifts/S/close` sin cuerpo o `POST /api/shifts/S/resolution` con `{"reason":"Turno anterior pendiente"}` | `shift` con `closedAt` y `totals` con `cashNio`, `cashUsd`, `transferNio`, `transferUsd`, `changeNio` y `fundNio` como cadenas. |
| `GET /api/reports/revenue?from=2026-12-03&until=2026-12-03` | `{"uniqueVehicles":1,"collectionsNio":"120","administratorCollectionsNio":"0","adjustmentsNio":"-10","netNio":"110","refundsNio":"10","refundsUsd":"0","expiringOrExpired":[]}` |

`409 quote_changed` incluye `revisedQuote` en la confirmación. Revisar y confirmar con una clave nueva. `422 invalid_tender` conserva la presencia. Para la vista previa usar `POST /api/payments/change-preview` con token y componentes. La recuperación autorizada devuelve los identificadores de recursos y permite abrir `GET /api/receipts/R`.

## Evidencia de ejecución · 3 de diciembre de 2026

Windows, Node 24.23.0, PostgreSQL 17.12, Edge 158.0.4370.45. Árbol local sobre `3cb0cb3` en `feature/c06-c08-final-workflows`. El contrato y la migración de firma preceden a esta entrega en `5a57204` y `e7cf55b`. La validación de diseño previa está en [M4](../verification/m4-review.md). En cada esquema nuevo se ejecutaron en orden 001 parking, 002 admission, 003 collections, 004 session lookup y 005 clave de cotización.

| Verificación | Resultado esperado y observado |
| --- | --- |
| V03–V05, V08, V11 | 28 pruebas anteriores aprobadas, incluida recuperación de un recibo tras reiniciar el proceso. |
| C06, AC-02/05/10/16 | Cero al vencimiento, C$80 tras 25 horas adicionales, C$79 insuficientes. Fallo inducido al guardar el resultado dejó una sola recaudación y presencia intacta. Dos reintentos simultáneos dieron el mismo recibo y C$7 de vuelto. Suite de fase 1, 31 aprobadas. |
| C07, V09 | Turno vacío, cierre congelado, motivo y actor de resolución, rechazo de acceso ajeno y carrera cobro/cierre. Suite de fase 2, 34 aprobadas. |
| C08, AC-09/13 | Medianoche local, ajuste −10 y reembolso 10 producen neto −10. Cupo agotado, elección general, exclusión del segundo vehículo vinculado y cobro administrativo separado. Suite final, 36 aprobadas, 0 fallidas, 0 omitidas. |
| Navegación HTTPS | Edge sin interfaz, JavaScript activo y esquema temporal. Login, apertura, registro, autocompletado, cobro, recibo, salida gratuita, reingreso, faltante C$39, pago con vuelto C$10, cierre e ingresos. El primer ensayo esperaba un enlace después del login. Se corrigió el guion para seguir las redirecciones existentes y se repitió con éxito. |

El ensayo de navegador fue independiente de las 36 pruebas. Se adelantó el vencimiento únicamente en datos sintéticos del esquema efímero. `git diff --check` terminó con código 0. La recuperación de Windows, la instalación de cliente, la gestión de renovaciones y el registro de correcciones pertenecen a entregas posteriores.

## Evidencia de cierre local de C08 · 4 de diciembre de 2026

Código probado `49fdf25`, Linux, Node 26.10.0, PostgreSQL 17.11 y Chromium
158.0.8127.107. Los ensayos usaron datos sintéticos en esquemas temporales.

| Evidencia | Resultado observado |
| --- | --- |
| Suite HTTPS completa | 37 aprobadas, 0 fallidas, 0 omitidas. La suite aplicó las migraciones a esquemas nuevos. |
| V03/V11 · Autorización | Pasaron los casos automatizados de aislamiento entre parqueos, roles, sesión restringida, Origin, CSRF y límite de búsqueda. |
| V07/V15 · Salida y cupo | Una sobreestadía con C$40 ya abonados cobró los C$40 restantes y dejó un solo cargo de C$80 con saldo cero. Dos admisiones concurrentes disputaron la última plaza y solo una fue admitida. El otro parqueo conservó ocupación cero. |
| V09/V12 · Turno e ingresos | Pasaron el cierre con totales congelados, la resolución con motivo y administrador, y la conciliación de ingresos, ajustes y reembolsos. |
| V04/V05/V10 · Ensayos en Chromium | Se abrió turno, se registró y buscó un vehículo y se revisó el pago. Dos ensayos separados recuperaron el recibo original de entrada y de salida tras una pérdida simulada de respuesta y el cambio de pestaña. Cada ensayo comprobó que el número de cobros permaneció igual durante la recuperación. |

Para la defensa conjunta, se propone que Brandon demuestre entrada, vuelto y
recuperación del recibo, y que Fernando continúe con salida, reingreso, cierre e
ingresos. Ambos deben practicar el recorrido desde la sesión hasta el commit y
explicar una regla usando un acceso permitido y otro denegado. Quedan pendientes
el ensayo oral conjunto y el registro oficial de auditoría del curso. Las
[comprobaciones defensivas y el estado de la auditoría](../verification/c08-audit-evidence.md)
están vinculados al commit probado.

## Ensayo para la defensa oral

En Chromium se completó un recorrido continuo sobre `49fdf25` con una base
sintética. Pasaron la apertura de turno, el registro y búsqueda, el cobro de
entrada, la salida gratuita, el reingreso sin otro cobro y la revisión de un
saldo insuficiente. Tras confirmar la salida pagada, se simuló la pérdida de
respuesta y se recuperó el recibo original desde otra pestaña. El operador
cerró el turno y el administrador verificó que el informe sumaba ambos recibos.
Se usó la excepción de certificado del navegador de pruebas. El primer intento
esperaba un texto distinto para el reingreso. Se ajustó la aserción al texto
que muestra la aplicación y se repitió el recorrido desde el inicio.

| Turno propuesto | Qué mostrar y explicar |
| --- | --- |
| Brandon · 3 minutos | Abrir turno, registrar y seleccionar vehículo, cotizar, revisar vuelto y confirmar. Abrir el recibo y mostrar su recuperación. Explicar por qué la misma solicitud confirma un solo cobro incluso si se pierde la respuesta. |
| Fernando · 3 minutos | Mostrar salida gratuita y reingreso sin otro cobro. En la prueba sintética de sobreestadía, mostrar el pago insuficiente y luego completar la salida. Cerrar el turno y conciliar el ingreso como administrador. |
| Ambos · 4 minutos | Cada uno dibuja una regla de autorización y explica un caso permitido y uno denegado. Usar la consulta del resumen de un turno cerrado como ejercicio y mostrar primero el comportamiento existente. |

En la pizarra, proponer una ruta nueva de historial para administradores que
muestre el resumen de un turno cerrado. Permitir que un administrador activo
del parqueo A consulte un turno cerrado de A. Buscar por el ID solicitado y por
el parqueo derivado de la sesión. Un turno de B y un ID inexistente producen el
mismo `404`. Un operador que intenta acceder a la ruta nueva recibe `403`.
Explicar dónde se recupera la sesión, dónde se comprueba el rol y cómo se
vinculan los dos parámetros de la consulta. En el comportamiento actual,
`GET /shifts` ya deniega el listado a operadores. La ruta compartida de resumen
devuelve `404` cuando un operador consulta un turno cerrado.

Para explicar el cobro, seguir [la confirmación HTML y JSON](../../src/routes/admissions.js#L98)
hasta [la operación de entrada](../../src/operations/admissions/admissions.js#L107).
`protect` valida la sesión y el token CSRF. `runCommand` toma el bloqueo del
parqueo, vuelve a autorizar y consulta el resultado previo por parqueo, actor y
solicitud. Para una solicitud nueva, registra la entrada, el cobro y el resultado
en la misma transacción. La [transacción](../../src/operations/auth/auth.js#L53) devuelve
el resultado tras `COMMIT`. Ese orden permite recuperar el recibo si la
conexión se corta después de confirmar.

## Ejecución y defensa

Con certificados, Node y PostgreSQL configurados según [README](../../README.md), ejecutar desde la raíz:

```powershell
node --use-system-ca --env-file=.env.postgres --test
node --use-system-ca --env-file=.env.postgres --test test/integration/c06-c08.test.js
git diff --check
git status --short
```

La segunda orden reproduce el recorrido con dos parqueos, contraseña aleatoria y eliminación del esquema temporal al terminar. Para la presentación interactiva, usar una base sintética con 001–005 aplicadas, cuentas, tarifas y configuración. Seleccionarla mediante `POSTGRES_DB` en el entorno del proceso y ejecutar `node --use-system-ca --env-file=.env.postgres src/server.js`. Abrir `/login` en el origen HTTPS indicado al arrancar.

1. Abrir el turno como operador. Registrar un sedán, seleccionarlo, cotizar, revisar vuelto y confirmar. Mostrar el recibo y recuperar la solicitud por su UUID.
2. Buscar el mismo vehículo, confirmar la salida gratuita y el reingreso general. Para el caso vencido reproducir la prueba aislada de C06. Mostrar el rechazo, el reintento y la persistencia del recibo.
3. Revisar el resumen, cerrar y comprobar que el operador pierde acceso al historial. Como administrador, consultar turnos e ingresos. Conciliar el servicio cobrado con los componentes y el vuelto.
4. Para la defensa, explicar las claves compuestas y seguir una confirmación desde `protect` hasta el commit. Ensayar una regla de acceso con casos permitido y denegado. Usar las comprobaciones de dos parqueos como evidencia de aislamiento y adjuntar el acta del curso cuando esté disponible.
