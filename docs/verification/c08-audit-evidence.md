# C08 · Evidencia para la auditoría de COP3851

<!-- Registra las comprobaciones defensivas y la evidencia pendiente de la auditoría del curso. -->

**Versión evaluada** `49fdf2549fdab8a8437dfcaaf7ffed35ebba4e9c`  
**Fecha y entorno** 4 de diciembre de 2026. Linux, Node 26.10.0, PostgreSQL 17.11, HTTPS local y dos parqueos sintéticos en esquemas temporales.  
**Resultado de la suite** 37 aprobadas, 0 fallidas, 0 omitidas.

## Comprobaciones defensivas

| Control | Resultado esperado y observado | Evidencia reproducible |
| --- | --- | --- |
| V03 · Autorización por objeto y parqueo | El vehículo ajeno devolvió el mismo `404` y cuerpo que un UUID inexistente. Cada parqueo pudo registrar la misma placa con su propio identificador. Los recibos y las solicitudes ajenas devolvieron `404`. | [Vehículos](../../test/integration/c03.test.js#L176), [recuperación y recibo](../../test/integration/c04-c05.test.js#L189) |
| V03 · Rol y alcance del informe | Un operador recibió `403` en ingresos. El administrador de B recibió `404` al consultar o resolver el turno de A. Los cobros de A dejaron el total de B en cero. | [Turno e ingresos](../../test/integration/c06-c08.test.js#L156) |
| V02/V11 · Sesión, origen y CSRF | Las cookies emitidas usaron `Secure`, `HttpOnly` y `SameSite=Strict`, sin atributo `Domain`. Se verificaron las cabeceras de seguridad. La suite rechazó escrituras con origen o CSRF inválido y operaciones con una sesión restringida. | [Sesión y cabeceras](../../test/integration/c02.test.js#L37), [protección de escrituras](../../test/integration/c03.test.js#L163) |
| V04/V11 · Entrada de datos y consultas | La búsqueda trató los comodines como texto y se verificó el escape de HTML en la ficha. En el recorrido de pago revisado, los valores de parqueo, actor, solicitud y recibo se pasan como parámetros de PostgreSQL. | [Búsqueda y formulario](../../test/integration/c03.test.js), [comandos](../../src/operations/shared/command.js#L9), [lectura del recibo](../../src/operations/admissions/admissions.js#L189) |
| V11 · Límites de solicitudes | Login y cambio de contraseña devolvieron `429` al alcanzar el límite probado. La búsqueda compartió su límite entre HTML y JSON y otro operador conservó el acceso. | [Credenciales](../../test/integration/c02.test.js#L132), [búsqueda](../../test/integration/c03.test.js#L230) |
| V10 · Atomicidad y recuperación | El fallo controlado antes del commit conservó la presencia y evitó un cobro parcial. Tras perder una respuesta ya confirmada, la recuperación y la repetición devolvieron el recibo original. | [Salida](../../test/integration/c06-c08.test.js#L115), [reinicio y recuperación](../../test/integration/c04-c05.test.js#L189) |

Desde la raíz, con certificados y PostgreSQL configurados según el [README](../../README.md), ejecutar `node --use-system-ca --env-file=.env.postgres --test`. El [RFC de dependencias](../dependency-review/README.md) conserva su propia evidencia de advisories.

## Registro oficial del curso

La especificación de COP3851, página 1, secciones 4 y 6, pide una auditoría AI Red-Team previa a la entrega y sus registros para el rubro de seguridad. El PDF identifica el alcance y el criterio de evaluación. La plataforma y el procedimiento de entrega siguen por confirmar con el curso.

**Estado** Pendiente de incorporar el registro del curso. Los resultados de arriba corresponden a pruebas defensivas locales de rutas seleccionadas. La auditoría del curso queda pendiente para BOLA/IDOR, inyección, exposición de credenciales por CORS y elusión de límites.

Al recibir el informe, registrar la fecha y el commit auditado, adjuntar los registros con credenciales y datos personales redactados, y anotar el resultado de cada hallazgo. Si se corrige un hallazgo, registrar el commit de corrección y adjuntar el resultado de la repetición de la prueba.

## Seguimiento de la auditoría final

La [matriz final de COP3851](final-rubric-compliance.md) verifica la base
`9f217e8` y el parche de auditoría con 38 pruebas aprobadas. El
[registro defensivo actualizado](red-team-evidence.md) identifica resultados,
límites y el hallazgo de dependencia remediado. El registro del instructor
y la defensa oral siguen pendientes.
