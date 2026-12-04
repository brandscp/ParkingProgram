# Guía técnica para la defensa de COP3851

## Recorrido sugerido

1. Arrancar la app HTTPS con los [pasos de desarrollo](../../README.md#development-setup) y usar un lote de demostración. Entrar como operador, abrir el turno, buscar o registrar un vehículo sintético y revisar la cotización. Confirmar un pago mixto y mostrar los componentes y el vuelto en el recibo.
2. Revisar salida, reingreso con cobertura y cierre del turno. Entrar como administrador y comparar el resumen de ingresos con el historial de recibos. Cambiar el día de Managua y abrir un comprobante previo.
3. Mostrar cómo se verifica una operación incierta mediante su ID. Explicar que el resultado guardado pertenece al actor y al lote de la sesión, y que una repetición idéntica recupera el resultado anterior.

## Explicación técnica

| Tema | Punto que conviene demostrar |
| --- | --- |
| Express y EJS | [Las rutas](../../src/routes/auth.js) extraen la sesión, controlan origen, formato y CSRF en el canal de escritura, y adaptan formularios y JSON. [La app](../../src/app.js) sirve la interfaz y sus recursos locales. |
| Lotes y permisos | [La sesión](../../src/operations/auth/auth.js) deriva el lote y el rol desde PostgreSQL. [Los comandos](../../src/operations/shared/command.js) vuelven a autorizar después de bloquear el lote. Las claves foráneas compuestas refuerzan el vínculo entre objetos de un mismo lote. |
| SQL y atomicidad | Mostrar una lectura con `WHERE tenant_id=$1 AND id=$2` y sus valores separados. En [la admisión](../../src/operations/admissions/admissions.js), el servidor registra visita, cobro y resultado dentro de la misma transacción. Un fallo antes del commit revierte el conjunto. |
| Forma normal y trazabilidad | Una recaudación puede tener múltiples componentes y asignaciones. Explicar el propósito de la placa histórica, el monto y tipo de cambio del recibo y el cierre congelado. Los ajustes y reembolsos conservan sus propios registros. |
| Contrato | Mostrar el método, los parámetros, roles y estados de una operación real en [OpenAPI](../openapi.json). Contrastar la recuperación JSON con el historial administrativo HTML. |
| Evidencia | Ejecutar el [comparador](check-contract.cjs), mostrar la suite y referir el [registro defensivo](red-team-evidence.md). Distinguir resultado local, aceptación del cliente y evaluación oficial. |

## Extensión en vivo

1. Aclarar el recurso y los roles con el instructor. Definir el método, la
   forma de la respuesta, los estados de error y el alcance del lote en
   OpenAPI. Si cambia el esquema, preparar una migración numerada y atómica.
2. Validar el contrato y seguir la [constitución](../../CLAUDE.md) para el
   orden de implementación. Usar el actor de sesión y el patrón de la
   operación existente que corresponda al recurso.
3. Demostrar un caso autorizado y una regresión de permiso con lotes
   sintéticos. Explicar qué persiste al confirmar y qué queda al revertir.

La realización de la extensión y el registro de evaluación corresponden
a la sesión con el instructor.
