# Entrega del rediseño de ParkingProgram

## Interfaz

El escritorio del operador reúne la búsqueda por placa o cédula, los datos y el
estado del vehículo, y las acciones que permite ese estado. Al costado muestra
el horario y, para el titular de un turno vigente, los ingresos netos y los
cobros por medio y moneda. El cierre mantiene la revisión en su propia pantalla.

El administrador cuenta con navegación lateral, encabezado de contexto,
indicadores del período, filtros por fecha de Managua, desglose de ingresos,
vencimientos e historial de turnos. **Recibos** permite buscar por ID del recibo
o por ID de solicitud. La recuperación conserva los permisos del comando
original, incluso para una cuenta administradora.

El punto de cobro distingue cotización, revisión y confirmación. La revisión
muestra el medio y la moneda de cada componente, el importe recibido, el saldo
pendiente o vuelto y el ajuste de redondeo que devuelve el servidor. El
comprobante interno usa el identificador real y conserva los datos del cobro.
**Imprimir** abre el diálogo del navegador con una versión de fondo blanco y
texto oscuro.

## Archivos y temas

| Ubicación | Función |
| --- | --- |
| `src/views/partials/` | Documento base, encabezado, navegación lateral, alertas e iconos lineales |
| `src/views/admissions/` | Pasos del cobro, revisión de componentes, recibo y recuperación |
| `src/views/shifts/totals.ejs` | Tabla compartida de cobros por moneda y medio |
| `src/public/css/parking.css` | Entrada de estilos existente |
| `src/public/css/` | Variables, tema oscuro, layout, componentes e impresión |
| `src/public/js/` | Selector de tema y acción de impresión |

| Uso | Claro | Oscuro |
| --- | --- | --- |
| Navegación | `#0B1F3B` | `#0B1F3B` |
| Fondo | `#F2F5F8` | `#0B1525` |
| Superficie | `#FFFFFF` | `#13253E` |
| Borde | `#C9D6E5` | `#29415D` |
| Texto | `#0B1F3B` | `#F2F5F8` |
| Texto secundario | `#475569` | `#C9D6E5` |
| Acción principal | `#2F5D8C` | `#2F5D8C` |
| Enlaces y foco | `#123A63` y `#2F5D8C` | `#91B8E2` |

El botón de sol o luna guarda la elección en `localStorage` para el origen de
la app. La primera visita sigue la preferencia del sistema. La tipografía es
Segoe UI con respaldo del sistema. Los estilos, iconos y scripts se sirven
desde el mismo origen bajo la CSP existente.

## Adaptaciones de las páginas

- El escritorio consulta el resumen mediante la operación autorizada de
  turnos. Si el turno se cierra o vence durante la carga, vuelve a leer su estado.
- El formulario de verificación usa la página existente `GET /receipts` y
  delega en la misma operación que `GET /operations/:requestId`. Se probó que
  una solicitud ajena y una inexistente dan el mismo resultado de ausencia.
- Las páginas de estado del parqueo y de resultados de operaciones reciben el
  actor autenticado para elegir su navegación. El enlace administrativo de
  cierre de sesión lleva al formulario POST existente de la cuenta.

La entrega usa los contratos OpenAPI, migraciones, reglas de cobro, protección
CSRF, claves de idempotencia, cookies y scripts de recuperación existentes.

## Ejecutar y revisar

La instancia local de demostración usa
[https://localhost:3444/login](https://localhost:3444/login).
Las cuentas de revisión son `admina` y `operatora` del esquema sintético
`frontend_demo`, dentro de `parkingprogram_c03_demo`. La contraseña de estas
cuentas está en el archivo local ignorado
`node_modules/.parking-frontend-demo/config.json`. Este archivo se queda en
la máquina de revisión. Se aplicaron las migraciones existentes 001–005 al
esquema de revisión porque el esquema anterior de la demo carecía de la clave
de cotización. La instancia anterior y sus cuentas conservaron sus datos.

Para iniciar esta misma instancia cuando el puerto esté libre, desde el
repositorio, con Node.js 24, PostgreSQL y el certificado local de la
[configuración de desarrollo](../../README.md#development-setup):

```powershell
$env:POSTGRES_DB = 'parkingprogram_c03_demo'
$env:PGOPTIONS = '-c search_path=frontend_demo'
$env:APP_PORT = '3444'
node --use-system-ca --env-file=.env.postgres src/server.js
```

## Límites

El resumen muestra agregados reales y alertas devueltas por el backend
actual. El gráfico diario y la tabla de recibos recientes quedan pendientes
en el resumen. El comprobante es interno y la impresión usa el diálogo
normal del navegador.

El administrador puede consultar comprobantes por día en el
[historial de recibos](Receipt-History-Handoff.md).

## Capturas de Edge

Las capturas corresponden a la instancia HTTPS con datos sintéticos.

| Pantalla | Claro | Oscuro |
| --- | --- | --- |
| Inicio de sesión | [Claro](../design/frontend-handoff/login-claro.png) | [Oscuro](../design/frontend-handoff/login-oscuro.png) |
| Administración | [Claro](../design/frontend-handoff/administracion-claro.png) | [Oscuro](../design/frontend-handoff/administracion-oscuro.png) |
| Escritorio del operador | [Claro](../design/frontend-handoff/operador-claro.png) | [Oscuro](../design/frontend-handoff/operador-oscuro.png) |
| Confirmación de cobro mixto | [Claro](../design/frontend-handoff/cobro-claro.png) | [Oscuro](../design/frontend-handoff/cobro-oscuro.png) |
| Comprobante | [Claro](../design/frontend-handoff/recibo-claro.png) | [Oscuro](../design/frontend-handoff/recibo-oscuro.png) |
| Revisión del cierre | [Claro](../design/frontend-handoff/cierre-claro.png) | [Oscuro](../design/frontend-handoff/cierre-oscuro.png) |

[Vista de impresión desde el tema oscuro](../design/frontend-handoff/recibo-impresion.png).

## Verificación

### Suite de integración

`node --use-system-ca --env-file=.env.postgres --test` ejecutó 37 pruebas.
Se aprobaron 37, con 0 fallidas, canceladas u omitidas. La prueba de
recuperación incluye la búsqueda HTML por ID de solicitud y el mismo 404
para identificadores inexistentes y ajenos.

### Contraste de la interfaz

El texto principal sobre las tarjetas alcanzó 16.49:1 en claro y 14.09:1
en oscuro. El texto del botón principal alcanzó 6.26:1. El foco sobre
tarjetas alcanzó 6.85:1 en claro y 7.46:1 en oscuro. Los bordes de campo
alcanzaron 4.76:1 y 4.39:1. Los estados comprobados alcanzaron al menos
6.49:1 entre texto y fondo.

### Recorrido en Edge

Microsoft Edge 158.0.4370.45 realizó el recorrido contra la instancia de
demostración. Se probaron a 1280 y 390 píxeles, en ambos temas, inicio de
sesión, apertura, registro, búsqueda con autocompletado, cotización, pago
mixto, recibo, salida, reingreso, cierre, reporte e historial. También se
comprobó persistencia al recargar, foco visible y navegación con Tab, y
selección del vehículo con Enter.

El formulario de recuperación abrió el mismo recibo que devolvió la
confirmación. En el modo de impresión se comprobó el fondo blanco, texto
oscuro, ausencia de navegación y generación del documento de impresión.
Las comprobaciones de salida con saldo pendiente forman parte de la suite
de integración.

### Revisión del árbol de trabajo

`git diff --check` pasó. `git status --short` muestra los cambios locales
del frontend, la prueba ampliada, este documento y sus capturas. La entrega
quedó en la rama `main` para revisión.
