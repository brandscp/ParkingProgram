# Entrega del historial de recibos

En **Historial de recibos**, un administrador puede elegir un día, usar **Hoy**
o **Ayer**, y buscar por placa parcial o por el UUID completo del comprobante.
El conteo y el total abarcan todos los resultados del filtro. Cada fila abre
el comprobante original, que se puede volver a imprimir.

## Contrato y acceso

| Interfaz | Firma y comportamiento |
| --- | --- |
| `GET /receipts/history` | Página HTML. Acepta `date=AAAA-MM-DD`, `search` opcional de hasta 80 caracteres y `page` de 1 a 999999. La fecha predeterminada es hoy en Managua. |
| `receiptHistoryOperations(pool).history(token, { date, search, page })` | Autoriza la sesión, requiere rol administrador y devuelve el modelo de filtros y resultados. |
| `GET /receipts/:receiptId` | Abre el comprobante existente con sus permisos originales y el botón de impresión. |

Los filtros inválidos devuelven 400. Los operadores reciben 403. La consulta
usa el parqueo de la sesión y un intervalo desde la medianoche de Managua
hasta la medianoche siguiente, excluida. PostgreSQL ordena por fecha e ID
descendentes y devuelve 25 filas por página. Una página superior a la última
disponible muestra la última página.

El total suma el importe de servicio registrado en C$ una vez por recibo.
Los componentes originales de efectivo y transferencias, así como sus
monedas, se consultan en el comprobante. El total representa lo emitido en
recibos, mientras que el reporte de ingresos aplica sus propias reglas de
ajustes y reembolsos. La placa se toma de la visita histórica. Si el cobro
carece de una visita asociada, la búsqueda por UUID sigue disponible.

## Archivos

- `src/operations/reports/receipt-history.js` valida los filtros y consulta PostgreSQL con parámetros.
- `src/routes/admissions.js` monta la página antes de la ruta por UUID.
- `src/views/admissions/history.ejs`, `src/views/partials/start.ejs` y `src/public/css/components.css` integran tabla, filtros y navegación con los temas aprobados.
- `test/integration/c06-c08.test.js` cubre fechas, medianoche, filtros, roles, aislamiento, cobros mixtos, paginación, totales y reapertura del original.

La entrega reutiliza OpenAPI, las migraciones y las operaciones financieras
existentes. La sección lista comprobantes y sus importes registrados. La
serie diaria de ingresos y la tabla de recibos recientes en el resumen
administrativo quedan fuera de este historial.

## Demostración

Abra [el historial HTTPS local](https://localhost:3444/receipts/history) tras
iniciar sesión como `admina`. Las instrucciones de arranque y la ubicación de
las credenciales sintéticas están en la [entrega del frontend](Frontend-Handoff.md).

## Resultados de verificación

- Suite completa HTTPS/PostgreSQL con 38 pruebas aprobadas, 0 fallidas y 0 omitidas. La prueba nueva usa recibos sintéticos a ambos lados de la medianoche y verifica dos páginas de resultados.
- Edge 158.0.4370.45 en claro y oscuro a 1280 y 390 px. Se verificaron Hoy, Ayer, búsqueda por UUID, reapertura del comprobante y generación de la impresión.
- `git diff --check` pasó.

[Captura en modo claro](../design/frontend-handoff/historial-recibos-claro.png) ·
[Captura en modo oscuro](../design/frontend-handoff/historial-recibos-oscuro.png).
