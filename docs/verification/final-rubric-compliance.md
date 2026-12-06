# Auditoría final · COP3851 Fall 2026

**Fecha:** 4 de diciembre de 2026.  
**Rama:** `audit/final-rubric-compliance`.  
**Base exacta:** `9f217e8d58e787f15485786fbf9b26574f9cb623`, árbol limpio.  
**Entorno:** Windows x64, PowerShell 7.6.9, Node.js 24.22.3, npm 11.21.3,
PostgreSQL 17.12 y HTTPS local.  
**Suite base y final:** 38 aprobadas, 0 fallidas, 0 omitidas con
`node --use-system-ca --env-file=.env.postgres --test`.
`git diff --check` pasó y se resolvieron 306 referencias Markdown locales.

La matriz aplica los pesos suministrados y distingue verificación técnica,
alcance comercial y evaluación académica pendiente.

## Matriz de cumplimiento y evidencia

| Rubro | Implementación y contrato | Reproducción y resultado observado | Estado y límite |
| --- | --- | --- | --- |
| **25% · Contrato API y esquema relacional 3NF** | [OpenAPI](../openapi.json), [revisión M4](m4-review.md), [comparador](check-contract.cjs), [migraciones](../../db/migrations) y [protocolo](../architecture/database.md#write-protocol-and-indexes) | `git show 7daea10:docs/openapi.json` y el historial de Git sitúan el contrato inicial y las migraciones 001–003 antes de los controladores revisados. El comparador confirmó 26 operaciones REST implementadas y 24 previstas. Pasaron la validación OpenAPI y los dos recorridos PostgreSQL. | Verificado para la base y el alcance implementado. Abajo se documentan la trazabilidad histórica, las correcciones posteriores y el análisis 3NF. |
| **20% · Full stack y middleware** | [Arranque HTTPS](../../src/server.js), [CSP](../../src/app.js), [rutas compartidas](../../src/routes/auth.js), [constitución](../../CLAUDE.md), [RFC](../dependency-review/README.md) | Arranque temporal en loopback y `GET /login`, hoja CSS y script del tema devolvieron 200 con CSP y `nosniff`. La suite verifica que HTML y JSON usan las mismas operaciones. El registro npm final reportó 0 paquetes vulnerables. | Verificado localmente. La instalación y la confianza TLS de la LAN del cliente siguen aparte. |
| **25% · Seguridad y BOLA** | [Sesión y transacciones](../../src/operations/auth/auth.js), [comandos aislados](../../src/operations/shared/command.js), restricciones compuestas y [registro defensivo](red-team-evidence.md) | Las regresiones verificaron entradas literales, denegación de lecturas y escrituras ajenas, presupuesto compartido ante representaciones equivalentes y reenvío no confiable, y ausencia de concesión CORS a otro origen. | Verificado en los casos documentados. La evaluación con payloads de explotación y la auditoría oficial siguen pendientes. |
| **20% · Solución comunitaria** | [Handoff operativo](../handoffs/C06-C08-Handoff.md), [frontend](../handoffs/Frontend-Handoff.md), [historial](../handoffs/Receipt-History-Handoff.md) | C03–C08 pasan sobre dos lotes sintéticos. Se verifican registro, turno, cotización, cobro, salida, reingreso, recuperación y reportes. Las capturas y el recorrido Edge previo están vinculados en los handoffs. | Implementado para la demostración técnica. La aceptación del cliente, parte de los flujos posteriores y la instalación final continúan en [ROADMAP](../../ROADMAP.md). |
| **10% · Defensa y extensión en vivo** | [Guía técnica de defensa](technical-defense-guide.md), [alcance y pendientes](../planning/course-alignment.md#rubric-and-evidence-to-produce) | Se prepararon el recorrido, los puntos de explicación y una secuencia de trabajo contract-first para la extensión. | Pendiente de presentación en vivo por Fernando y Brandon y evaluación por el instructor. |
| **100% · Total** | | | |

## Resultados del cierre

| Comando | Resultado |
| --- | --- |
| `node --use-system-ca --env-file=.env.postgres --test` | 38 aprobadas, 0 fallidas y 0 omitidas, incluidas las regresiones de cierre sobre esquemas sintéticos aislados. |
| `node docs/verification/check-contract.cjs` | 26 operaciones REST implementadas y 24 previstas. El historial EJS se identifica por separado. |
| `node --use-system-ca --env-file=.env.postgres db/tests/verify-install.cjs` | PostgreSQL 17.12. Instalación 001–005 y actualización 003–005 pasaron M3. |
| `npm audit` | 0 vulnerabilidades reportadas. |
| `git diff --check` | Sin errores de whitespace. |

## Evidencia contract-first

El [seguimiento de validación W3C](w3c-validation.md) registra las
correcciones, respuestas y capturas del 5 de diciembre de 2026. Los 19
documentos HTML renderizados terminaron sin errores ni advertencias en Nu.
Las seis hojas de estilo obtuvieron cero errores con el perfil oficial
CSS Level 3 + SVG. El informe conserva las advertencias por archivo, las
respuestas del perfil CSS3 y la comprobación de que la evidencia está saneada.

`7daea10` agregó `docs/openapi.json`, `db/migrations/001–003` y el fixture M3.
Su árbol carecía de `src/routes`. Su OpenAPI ya contenía las operaciones de
sesión, vehículos, admisión diaria, recuperación, ocupación y alertas,
salida e ingresos. Se verificó `git merge-base --is-ancestor 7daea10 <commit>`
para cada uno de estos hitos:

| Commit | Cambio de implementación |
| --- | --- |
| `825c0f6` | Sesión y cuentas, precedida por `eab4285` para el índice de sesión 004 |
| `2d03642` | Turnos y vehículos |
| `b192db6` | Admisión pagada y recibo, precedida por `e7cf55b` para la clave 005 |
| `3cb0cb3` y `796ac5a` | Ampliación de recuperación, salida y reportes |
| `49fdf25` | Capacidad, alertas de ocupación y asignaciones múltiples |
| `fbc3468` | Historial administrativo de recibos en HTML |

Las migraciones 001–003 siguen idénticas a los contenidos de la base M4.
El contrato se amplió con la búsqueda limitada en `5a57204`. Los
controladores ya devolvían `415` en varios POST JSON y `503` en errores de
servicio sin que todas las operaciones vigentes los declararan. Esta auditoría
regulariza esa documentación; es una corrección retrospectiva de estados,
no evidencia contract-first. El historial HTML nació con su controlador
y su handoff en `fbc3468`. Su anotación actual también es retrospectiva y
se registra como página HTML de lectura, sin inventar un endpoint REST.

### Validación de contrato

`node docs/verification/check-contract.cjs` recorre Express y comprueba método,
forma de ruta, referencias locales, parámetros de ruta, cookie, Origin y CSRF
según la operación. La salida `implemented` enumera las **26 operaciones REST
registradas en Express**. La salida `specificationOnly` enumera las **24
operaciones previstas en OpenAPI y aún sin ruta registrada**. La entrada
`htmlOnly` identifica el historial HTML, fuera de ambos conteos REST. El parche de
`docs/openapi.json` está separado de la lógica de los controladores.

También se validó la estructura con PowerShell `Test-Json` y el esquema OAS
3.1 de 2026-11-05. Guarde el esquema oficial de esa fecha en un archivo local
y ejecute `Test-Json -Path docs/openapi.json -SchemaFile <archivo>`.
El esquema de estructura y las comprobaciones de inventario
son complementarios. Se revisaron con especial atención las formas de
ocupación, alertas, recuperación y reportes. La recuperación devuelve
identificadores al actor original. La parte del diario de recuperación de
copias y USB pertenece a la entrega posterior. La vista histórica usa el
comprobante original y no altera los cobros.
[Publicaciones de OpenAPI](https://spec.openapis.org/oas/).

## Esquema relacional e integridad

Las claves primarias compuestas identifican las filas de cada lote. Las
claves foráneas compuestas impiden asociar actores, vehículos, visitas,
turnos o cobros de lotes distintos. En el diseño revisado, los datos de
categoría dependen de su código, los datos de un vehículo de su clave
`(tenant_id, id)`, y la tarifa del lote y su categoría. Las relaciones de
suscripción, período y vínculo separan la vigencia de la asociación al
vehículo. Los atributos de un recibo dependen de su clave y los medios de
pago se guardan como filas de `tender`. `allocation` vincula el cobro con
los cargos. Correcciones, ajustes y devoluciones tienen su propia relación
y sus propias claves. Esto separa los hechos que variarían de forma
independiente y evita dependencias transitivas en los registros base
revisados.

La placa, la categoría y el precio de una visita son hechos históricos
capturados al ocurrir el movimiento. La tasa del recibo y los totales
congelados del cierre preservan los valores contabilizados. `presence` es
una proyección transaccional del estado actual y `operation_result` conserva
el resultado mínimo para reintentos. Estos registros tienen funciones
distintas de los datos maestros o eventos originales.

`node --use-system-ca --env-file=.env.postgres db/tests/verify-install.cjs`
pasó en un esquema nuevo y en otro actualizado de 003 a 005 con un lote
sintético preexistente. La migración 004 creó el índice único de sesión y
005 agregó una clave válida sin perder el lote anterior. M3 pasó en ambos
casos y revirtió sus datos. El catálogo devolvió 27 claves primarias, 75
foráneas, 11 restricciones únicas, 69 de comprobación y 9 restricciones de
disparador en ambos recorridos. El conteo por catálogo se distingue de los
índices únicos parciales, entre ellos un turno abierto y una visita activa.
El ejecutor conserva las afirmaciones SQL originales y adapta las
directivas de cliente y el `search_path` a los esquemas temporales.

## Hallazgos y pendientes

- **Dependencia crítica según npm.** `cross-spawn` pasó de 7.0.6 a 7.1.2 en
  el lockfile. npm agrupó dos avisos de Windows bajo ese paquete. La
  segunda consulta reportó cero paquetes vulnerables. El
  [RFC](../dependency-review/README.md) registra el alcance de la decisión.
- **Deriva de documentación HTTP.** Se alinearon los estados 415 y 503
  ausentes con las respuestas existentes y se anotó el historial HTML.
- **Auditoría y defensa.** La evidencia actual es local y defensiva.
  Quedan pendientes la evaluación del instructor, las comprobaciones
  adversariales indicadas en el [registro](red-team-evidence.md) y la
  demostración oral.
