# Entrega de C03 · Turnos y vehículos

C03 abre el turno del operador y permite buscar, seleccionar y registrar vehículos. Las páginas EJS y la API usan las mismas operaciones. La rama de entrega es `feature/c03-shifts-vehicles`, sobre `825c0f6`.

## Reglas implementadas

- **SHIFT-01 y apertura de SHIFT-04.** Un turno abierto por parqueo. Solo un operador puede abrirlo. PostgreSQL fija la hora real tras adquirir el bloqueo del parqueo y calcula el horario en `America/Managua`. El turno diurno va de 05:00 a 19:00 y el nocturno de 19:00 a 05:00 del día siguiente. Entre medianoche y 05:00, el inicio programado pertenece al día anterior.
- El operador consulta su propio turno y lo recupera al volver a iniciar sesión, incluso al cruzar medianoche. El administrador consulta el turno abierto del parqueo. Cualquier turno sin cerrar impide otro. Si pertenece al mismo operador y todavía está dentro del horario programado, el intento nuevo da `shift_already_open`; si venció o pertenece a otro operador, da `unresolved_shift`.
- **VEH-01–05, en el alcance de C03.** UUID persistente, cinco categorías, selección explícita y búsqueda parcial de placa o cédula. La cédula se compara sin distinguir mayúsculas y puede corresponder a varios vehículos. Una búsqueda literal con `%` o `_` no funciona como comodín. La pantalla inicial está vacía. El botón Buscar funciona con JavaScript desactivado.
- Con placa se requieren conductor, categoría y placa. Para Sin placa y En trámite se requieren conductor, categoría, cédula, marca, color y descripción, con el campo placa omitido. El teléfono es opcional. PostgreSQL normaliza mayúsculas y espacios de la placa. La placa normalizada es única en cada parqueo y admite formatos extranjeros. Los campos de texto aceptados tienen un máximo de 500 unidades UTF-16.
- Cada escritura sigue el bloqueo por parqueo, lectura de reloj del servidor, revalidación de sesión y rol, comparación de digest y registro de resultado antes del commit. Un reintento autorizado con la misma clave y los mismos datos canónicos recupera el resultado anterior. Una clave usada con otro comando o datos devuelve `409 idempotency_mismatch`. Las lecturas por ID dan el mismo `404 not_found` para un UUID ausente o ajeno.

## Archivos y firmas exportadas

| Archivo nuevo | Contenido o firma |
| --- | --- |
| `src/operations/shared/command.js` | `requireRole(actor, roles)`, `runCommand(pool, token, roles, key, command, validate, execute, recover)` y expresión regular `uuid`. Las funciones internas del comando reciben `validate(db)`, `execute(db, actor, input, instant)` y `recover(db, actor, result)`. La ejecución devuelve `{ result, response }`. |
| `src/operations/shifts/shifts.js` | `shiftOperations(pool)`, que devuelve `shiftState(token)` → `{ shift, blocked, canOpen }` y `openShift(token, key)` → `Shift`. |
| `src/operations/vehicles/vehicles.js` | `vehicleOperations(pool)`, que devuelve `authorize(token)` → actor de sesión, `searchVehicles(token, search)` → `VehicleRecord[]`, `getVehicle(token, vehicleId)` → `{ vehicle, etag }` y `registerVehicle(token, key, details)` → `{ vehicleId }`. Exporta también `categories` y `fields`. |
| `src/routes/shifts.js`, `src/routes/vehicles.js` | Cada módulo exporta un adaptador con firma `(pool, { route, isApi, protect, requestKey, commandBody })`. |
| `src/views/shifts/open.ejs`, `src/views/vehicles/search.ejs`, `src/views/vehicles/register.ejs` | Apertura y estado del turno, búsqueda y selección, y registro. |
| `src/public/js/vehicle-search.js` | Autocompletado con espera de 250 ms y cancelación de solicitudes anteriores. Los resultados se insertan como texto. |
| `test/integration/c03.test.js` | 17 comprobaciones sobre HTTPS y PostgreSQL con esquemas aleatorios y datos sintéticos. |
| `docs/handoffs/C03-Handoff.md` | Contrato, decisiones y verificación de la entrega. |

| Archivo modificado | Motivo |
| --- | --- |
| `src/app.js` | Sirve el script de búsqueda desde el mismo origen bajo la CSP existente. |
| `src/operations/auth/auth.js` | Expone `digest(value)`, `lockLot(db, lot)`, `session(db, token)` y `transaction(pool, operation)` para reutilizar la implementación de C02. |
| `src/routes/auth.js` | Registra los adaptadores C03 y comparte cookie, Origin, CSRF, parsers y manejo de errores. Amplía el límite de parámetros de formulario a 16 para admitir los campos del vehículo y permite el POST de apertura sin cuerpo. |
| `src/views/auth/index.ejs` | Enlaza turno y vehículos a las cuentas con sesión completa. |

PostgreSQL usa las tablas existentes `shift`, `vehicle` y `operation_result`. No se modificaron el esquema, las migraciones, OpenAPI ni las dependencias. `operation_result` guarda solo el identificador generado junto al digest y los datos de auditoría existentes. La apertura recupera el turno por ID, parqueo y operador y conserva el estado `closedAt: null` de la respuesta original en un reintento.

## HTTP

Todos los endpoints requieren una cookie de sesión válida. Los POST requieren el `Origin` HTTPS de la app, `X-CSRF-Token` y un `Idempotency-Key` UUID. Los formularios llevan `csrfToken` y `requestId`. Los errores API usan `{"code":"..."}`.

| Petición | Ejemplo de respuesta |
| --- | --- |
| `GET /api/shifts/current` | `200 null` sin turno visible. Devuelve el objeto `Shift` de abajo si es visible. |
| `POST /api/shifts` sin cuerpo | `200 {"shiftId":"22222222-2222-4222-8222-222222222222","operatorId":"33333333-3333-4333-8333-333333333333","scheduledStart":"2026-12-03T11:00:00.000Z","scheduledEnd":"2026-12-04T01:00:00.000Z","openedAt":"2026-12-03T12:15:00.000Z","closedAt":null}` |
| `GET /api/vehicles?search=ab%201` | `200 [{"vehicleId":"11111111-1111-4111-8111-111111111111","details":{"driver":"Ana","category":"sedan","plateStatus":"plated","plate":"AB123-X"}}]`. Sin coincidencias, `200 []`. Sin criterio o con espacios solamente, `400 invalid_request`. |
| `GET /api/vehicles/11111111-1111-4111-8111-111111111111` | `200 {"vehicleId":"11111111-1111-4111-8111-111111111111","details":{"driver":"Ana","category":"sedan","plateStatus":"plated","plate":"AB123-X"}}` con `ETag` fuerte. |
| `POST /api/vehicles` con `{"driver":"Ana","category":"sedan","plateStatus":"plated","plate":"ab 123-x"}` | `200 {"vehicleId":"11111111-1111-4111-8111-111111111111"}`. Placa duplicada con otra clave, `409 duplicate_plate`. Campos inválidos, `422 invalid_vehicle`. |

Ejemplo de registro pendiente para `POST /api/vehicles` con `Content-Type: application/json`:

```json
{"driver":"Ana","category":"sedan","plateStatus":"pending","cedula":"TEST-1","make":"Toyota","color":"Azul","description":"Calcomanía verde"}
```

## Continuación para Brandon

1. En HTML, una coincidencia enlaza a `GET /vehicles/:vehicleId` y el registro envía un `303` a esa misma URL. La página recibe el registro seleccionado como `selected` y el UUID como `selected.vehicleId`. Añade allí el punto de entrada de C04/C05 cuando sus operaciones estén disponibles.
2. Para clientes JSON, usa el `vehicleId` del resultado que el usuario elija, o el `vehicleId` devuelto por el POST. `GET /api/vehicles/:vehicleId` vuelve a consultar PostgreSQL con el parqueo de la sesión. La placa y la cédula sirven para búsqueda.
3. En las operaciones de C04 y C05, vuelve a comprobar el vehículo por parqueo e ID cuando corresponda. Para C04, cotiza y confirma por separado según OpenAPI y vuelve a validar turno, vehículo y términos bajo el bloqueo del parqueo antes de registrar la entrada pagada. En C05, consulta cobertura vigente y presencia con el mismo ID estable.

## Ejecución y verificación

Con PostgreSQL local disponible, las migraciones aplicadas a la base de desarrollo y los certificados de README instalados:

```powershell
node --use-system-ca --env-file=.env.postgres --test
git diff --check
node --use-system-ca --env-file=.env.postgres src/server.js
```

Para la comprobación manual, entra por HTTPS con un operador sintético de un parqueo sin turno abierto. En **Turno actual**, abre el turno y vuelve a iniciar sesión para comprobar que se conserva. En **Buscar vehículo**, comprueba la vista inicial, registra un vehículo con placa y dos sin placa con la misma cédula y descripciones distintas. Busca una parte de la placa y de la cédula, selecciona el vehículo y comprueba su UUID y la respuesta de su endpoint. Con una segunda cuenta de otro parqueo, confirma que el UUID original devuelve el mismo 404 que uno inexistente. La fixture C02 crea turnos abiertos de demostración. Usa un parqueo sintético sin turno para probar la apertura.

**Resultado final.** Node.js v24.23.0 y PostgreSQL local sobre Docker en Windows. Node contó 19 tests, con 19 aprobados, 0 fallidos, 0 cancelados y 0 omitidos. El total incluye la prueba de regresión C02, el bloque C03 y sus 17 casos. Una ejecución intermedia detectó parámetros eliminados durante una edición de SQL. Se corrigieron y se volvió a ejecutar la suite completa. `git diff --check` terminó con código 0.

Quedan fuera de C03 el cierre y resolución administrativa del turno, la edición de vehículos y los movimientos de entrada, cobro y recibos de C04–C08. La suite cubre HTTP y HTML renderizado, incluidos ambos formularios. La interacción del autocompletado en navegador y la recuperación de Windows quedan sin verificación en esta entrega.
