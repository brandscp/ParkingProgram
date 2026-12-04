# COP3851 · Evidencia defensiva local

**Fecha:** 4 de diciembre de 2026.  
**Base:** `9f217e8d58e787f15485786fbf9b26574f9cb623`.  
**Entorno:** Windows x64, Node 24.22.3, PostgreSQL 17.12, HTTPS en loopback y
dos lotes sintéticos. Los nombres A/B indican el lote del escenario. Los
registros de abajo conservan estados, códigos de aplicación y verificaciones
de efectos; las credenciales y cookies se quedan en memoria de la suite.

## Reproducción

Desde la raíz, con el entorno de PostgreSQL y los certificados locales del
[README](../../README.md), ejecute:

```powershell
node --use-system-ca --env-file=.env.postgres --test
node docs/verification/check-contract.cjs
node --use-system-ca --env-file=.env.postgres db/tests/verify-install.cjs
npm audit
git diff --check
```

La suite crea y elimina esquemas aislados. El cierre ejecutó **38 pruebas,
38 aprobadas, 0 fallidas y 0 omitidas**. Esta revisión asistida por IA combina
inspección estática y regresiones ejecutadas. La verificación de SQL usa
valores sintéticos literales y validación de entradas. Las pruebas con
payloads de explotación y la auditoría oficial del curso quedan pendientes.

## Regresiones de cierre

| ID | Superficie y actor sintético | Resultado esperado | Resultado observado y efectos | Evidencia |
| --- | --- | --- | --- | --- |
| SQL-02 · Entrada literal | Login anónimo, registro y búsqueda de vehículos del lote A, búsqueda del lote B, ruta por UUID e historial administrativo | Tratar apóstrofos, punto y coma y caracteres de patrón como datos. Rechazar el ID mal formado. | Login `401 invalid_credentials` sin cookie. Registro y lectura `200` conservaron el texto exacto. La búsqueda `200` devolvió el único vehículo literal de A y cero filas para B. El ID mal formado devolvió `400 invalid_request`. El filtro de recibos devolvió `200` y cero resultados. | PASS, [C02](../../test/integration/c02.test.js), [C03](../../test/integration/c03.test.js), [C06–C08](../../test/integration/c06-c08.test.js). |
| AUTHZ-06 · Escritura denegada | Restablecimiento de un operador de B desde la cuenta administradora de A, y registro de vehículo con campos ajenos al contrato | Respuestas acotadas sin guardar una operación ni crear un vehículo. | El objeto ajeno y el ausente devolvieron `404 not_found`. La consulta de `operation_result` contó cero resultados para el actor y la solicitud denegada. Las altas inválidas conservaron la cantidad de vehículos. | PASS, [C02](../../test/integration/c02.test.js) y [C03](../../test/integration/c03.test.js). |
| RATE-01 · Presupuesto compartido | Login HTML y JSON, y búsqueda de un administrador con presupuesto agotado | Mantener `429` entre representaciones equivalentes y ante metadatos de reenvío no confiables. | Login JSON mantuvo `429 rate_limited`; el formulario devolvió `429` sin cookie con los mismos encabezados. El buscador mantuvo `429 search_rate_limited` y `Retry-After` positivo con el término codificado. Otro operador conservó `200`. | PASS para estas solicitudes fijas, [C02](../../test/integration/c02.test.js) y [C03](../../test/integration/c03.test.js). |
| CORS-01 · Origen no confiable | Preflight `OPTIONS`, lectura de operadores con cookie válida y cierre de sesión desde otro origen | Ausencia de concesión CORS con credenciales; denegar la escritura y conservar la sesión. | `OPTIONS` y la lectura HTTP directa devolvieron `200` sin `Access-Control-Allow-Origin` ni `Access-Control-Allow-Credentials`. El cierre devolvió `403 forbidden` sin concesión CORS. La sesión aún respondió `200` desde el origen autorizado. | PASS para cabeceras y escritura, [C02](../../test/integration/c02.test.js). La prohibición de lectura en el navegador se deriva de las cabeceras; la prueba usa un cliente HTTP de Node.js. |

## Registro saneado

| ID y categoría | HTTP y actor sintético | Esperado y observado | Efecto verificado | Resultado |
| --- | --- | --- | --- | --- |
| AUTHZ-01 · Objeto | `GET /api/vehicles/{vehicleId}`, usuario de B | `404 not_found` para vehículo ajeno y para ausente | Cada lote puede registrar la misma placa con un ID distinto | PASS, [C03](../../test/integration/c03.test.js) |
| AUTHZ-02 · Objeto | `GET /api/receipts/{receiptId}`, operador de B; `GET /receipts` con filtro de ID | `404 not_found` en JSON y página «Recibo no disponible» para ajeno o ausente | La lectura solo devuelve el comprobante autorizado | PASS, [C04–C05](../../test/integration/c04-c05.test.js) |
| AUTHZ-03 · Objeto | `GET /api/operations/{requestId}`, operador de B y otro actor del lote A | `404 not_found` para ambos; titular recibe el resultado original | Un reintento autorizado conserva un recibo, una visita y una asignación | PASS, [C04–C05](../../test/integration/c04-c05.test.js) |
| AUTHZ-04 · Objeto y función | `GET /api/shifts/{shiftId}/summary`, `POST /api/shifts/{shiftId}/resolution`, administrador de B | `404 not_found` al consultar o resolver el turno de A | El operador de A aún puede cerrar su turno y el total del cierre coincide con el previo | PASS, [C06–C08](../../test/integration/c06-c08.test.js) |
| AUTHZ-05 · Objeto y función | `POST /api/visits/{visitId}/exit-quotes` de B; `GET /api/reports/revenue` e historial de recibos | Cotización ajena `404`; ingresos e historial del operador `403`; ingresos del administrador B sin cobros de A | El historial de B resulta vacío para un ID de A | PASS, [C06–C08](../../test/integration/c06-c08.test.js) |
| SQL-01 · Límites de entrada | `POST /api/session`, `GET /api/vehicles`, `GET /receipts/history` | Credencial inválida `401`; comodines como texto, sin resultados; fechas inválidas `400` | Inspección confirma valores en parámetros de PostgreSQL y consultas fijas | PASS defensivo; la cobertura adversarial específica queda pendiente |
| SEC-01 · Origen y CSRF | Escrituras de sesiones, vehículos y turnos | `403 forbidden` según las aserciones existentes para origen ajeno o CSRF ausente o inválido | El flujo autorizado continúa y conserva las comprobaciones de efectos | PASS, [C02](../../test/integration/c02.test.js) y [C03](../../test/integration/c03.test.js) |
| SEC-02 · Sesión | `POST /api/session`, `GET /api/session`, `DELETE /api/session`, lotes A y B | Login `200` con `Secure`, `HttpOnly`, `SameSite=Strict` y alcance de host; logout `204`; token revocado `401 login_required`; acceso restringido `403` | El token anterior no recupera la sesión después de revocarla | PASS, [C02](../../test/integration/c02.test.js) |
| SEC-03 · Límites | Login y cambio de clave; búsqueda HTML y JSON del mismo operador | `429` al alcanzar el límite, búsqueda HTML y JSON comparten presupuesto; otro operador conserva `200` | Por inspección, login usa la IP del socket y búsqueda usa lote y cuenta | PASS para los límites probados. RATE-01 cubre representación, codificación y reenvío en los casos fijos. |
| SEC-04 · Cabeceras y errores | `GET /login`, CSS y JS en HTTPS; páginas con texto sintético | `200` con CSP y `nosniff`; cabeceras CORS de origen y credenciales ausentes en las tres lecturas; el texto de prueba aparece escapado | La suite verifica `Cache-Control: no-store` en rutas autenticadas y códigos de error acotados | PASS dentro de la muestra, [C02](../../test/integration/c02.test.js) y [C03](../../test/integration/c03.test.js) |
| SEC-05 · Dependencias | Auditoría npm inicial y repetición | Un paquete transitivo crítico agrupaba dos avisos de Windows. Actualizado de `7.0.6` a `7.1.2`; repetición con 0 paquetes vulnerables reportados | El manifiesto y las cuatro dependencias directas conservan sus versiones | FAIL inicial, **remediado**, [RFC y resultados](../dependency-review/README.md) |

## Cruce con OWASP API Security 2023

| Categoría | Alcance y evidencia |
| --- | --- |
| API1 · Autorización de objetos | AUTHZ-01 a AUTHZ-05. La cobertura corresponde a rutas implementadas. |
| API2 · Autenticación | SEC-02 y SEC-03. Sesión opaca, digest, Argon2id, revocación y caducidad comprobadas en la suite. |
| API3 · Autorización de propiedades | Las rutas aceptan listas de campos y devuelven proyecciones explícitas. Pruebas C02–C03 y revisión de [adaptadores](../../src/routes/auth.js). |
| API4 · Consumo de recursos | SEC-03, límites de tamaño y paginación. Carga sostenida y elusión quedan pendientes. |
| API5 · Autorización de funciones | AUTHZ-04 y AUTHZ-05. Roles y sesiones restringidas se comprueban en operaciones. |
| API6 · Flujos de negocio sensibles | Restricción por turno, control de cobro e idempotencia. Pruebas C04–C08. Automatización abusiva sostenida queda pendiente. |
| API7 · SSRF | No aplicable a los controladores implementados. La revisión no encontró una operación del servidor que solicite una URL aportada por el cliente. |
| API8 · Configuración | SEC-01 y SEC-04. La confianza TLS y la configuración final de LAN quedan en el recorrido de despliegue. |
| API9 · Inventario | El comparador de Express y OpenAPI detecta rutas implementadas, rutas especificadas para entrega posterior y el historial HTML. |
| API10 · Consumo inseguro de APIs | No aplicable a los flujos implementados. El servidor usa PostgreSQL como almacén y no integra APIs HTTP de terceros en esos flujos. La revisión de paquetes se registra en SEC-05. |

[OWASP API Security Top 10 2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/).
