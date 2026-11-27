# Taller M-T-G

Aplicación local para registrar reparaciones, preparar comprobantes y controlar entregas y cobros.

## Abrir e instalar en el celular

**[Abrir Taller M-T-G](https://braianruaimi.github.io/Taller-M-T-G/)**

- **Android:** abrir el enlace en Chrome y elegir **Instalar aplicación** o **Agregar a pantalla principal** en el menú.
- **iPhone:** abrir el enlace en Safari, tocar **Compartir** y luego **Agregar a pantalla de inicio**.

Abrí la aplicación con conexión la primera vez. Después podrá iniciarse sin internet desde ese mismo navegador o instalación; la descarga inicial de actualizaciones requiere conexión. Para que el enlace funcione, GitHub Pages debe estar habilitado con **GitHub Actions** como fuente y el despliegue debe haber finalizado correctamente.

La interfaz se adapta a celulares, tabletas y computadoras. En pantallas pequeñas, usá el botón **Abrir menú** para acceder a las secciones y a los respaldos.

**Importante:** los datos quedan en el dispositivo y no se sincronizan entre celulares. Cambiar de navegador, borrar sus datos o quitar la aplicación puede impedir recuperarlos. Exportá respaldos JSON con regularidad y no cargues datos sensibles en un dispositivo compartido.

## Iniciar

Requiere Node.js 20.19+ o 22.12+ y npm.

```bash
npm install
npm run dev
```

Para comprobar la compilación de producción, ejecutar `npm run build`. Con `npm run preview` se puede revisar la versión compilada.

## Uso

1. Seleccionar **Cargar vehículo** y completar los datos de quien carga, cliente, vehículo, reparación, fechas, precio y medio de pago. La persona que carga y la responsable de la reparación se registran por separado.
   En **Inicio** aparecen alertas de entregas vencidas, para hoy y para los próximos 3 días; **Avisar por WhatsApp** abre un mensaje preparado para revisar antes de enviarlo.
2. Desde el registro o **A entregar**, filtrar por responsable de reparación o estado, editar el trabajo y descargar su comprobante en PDF.
3. Seguir el avance visual de cada reparación y cambiar el estado entre **Ingresado**, **En reparación** y **Listo**. Usar **Registrar pago** para cargar señas o pagos parciales con fecha y medio. Para confirmar **Entregado**, el saldo debe estar pagado; la entrega no crea pagos automáticamente.
4. En **Ingresos mensuales**, seleccionar un mes o una semana (lunes a sábado), día y medio para consultar los pagos por su fecha real, aunque el vehículo todavía no se haya entregado. El resumen agrupa los cobros filtrados según el responsable actual de cada reparación; al cambiarlo, se actualizan también los cobros anteriores. Los vehículos existentes quedan **Sin asignar** hasta elegir un responsable, incluso si ya fueron entregados.
5. Buscar una patente al cargar un vehículo para reutilizar datos anteriores. El botón **Historial** muestra visitas vinculadas por patente o DNI, con sus reparaciones y pagos.
6. Usar los botones de WhatsApp para enviar el presupuesto o avisar que el auto está listo. El teléfono debe incluir el código internacional, por ejemplo `54911...`. Para el PDF, seleccionar **Compartir PDF** y elegir WhatsApp; si el dispositivo no admite compartir archivos, descargarlo y adjuntarlo manualmente.
7. En **Presupuestos**, cargar repuestos por línea con cantidad y precio unitario; el subtotal de cada línea y el total se calculan automáticamente. Se puede filtrar y cambiar manualmente el estado entre pendiente, enviado, aceptado y rechazado. El historial conserva la fecha y hora de cada estado registrado desde la incorporación de esta función; los cambios anteriores no pueden recuperarse. Los repuestos de presupuestos anteriores se muestran como una línea con cantidad 1 y el costo total anterior.
   **Convertir en ingreso** abre el formulario con los datos del presupuesto para completar y confirmar; no cambia el estado automáticamente ni permite volver a convertirlo una vez guardado. También se puede descargar el PDF o compartirlo mediante aplicaciones compatibles. Si no está disponible compartir archivos, se descarga para adjuntarlo manualmente; la selección de destinatario y el envío se hacen en la aplicación elegida.
8. En **Agenda de turnos**, crear, editar, cancelar o marcar como realizado un turno. En Inicio y en la agenda aparecen los turnos pendientes vencidos y los de los próximos tres días. Los recordatorios solo se ven dentro de la aplicación; no se envían notificaciones ni mensajes automáticos.

El PDF es un **presupuesto o comprobante no fiscal**. No es una factura electrónica ni un comprobante autorizado por ARCA. Para emitir facturas fiscales reales se necesita una integración con ARCA o un proveedor autorizado y los datos fiscales del taller.

## Datos y respaldos

La información, incluidos turnos e historial de presupuestos, se guarda en el navegador y no se sincroniza entre dispositivos. Utilizar **Exportar** para guardar un respaldo JSON y **Importar** para recuperarlo; importar reemplaza los datos actuales. Aparece un recordatorio si hay datos y no se inició una exportación en los últimos siete días. El navegador no puede confirmar que el archivo se haya guardado: conservá copias externas y verificá la descarga.

Si hay datos guardados de la versión anterior en el mismo navegador, las órdenes se recuperan sin borrar los datos originales. La información que no existía, como DNI o fecha prevista, debe completarse al editar. Las entregas antiguas sin fecha de cobro no se suman a ningún mes. Los pagos anteriores sin fecha se muestran en el saldo y el historial, pero no se atribuyen a ningún período. Los respaldos anteriores de Taller M-T-G siguen siendo compatibles.

La aplicación no incluye autenticación, sincronización multiusuario ni respaldo en servidor. No se recomienda como único registro de información importante.

## Dominio propio

Para vincular `tallermtg.sbs` con GitHub Pages:

1. **Antes de cambiar el dominio**, abrir la dirección actual en cada navegador o instalación donde haya datos, usar **Exportar** y verificar que cada respaldo JSON se haya descargado. El dominio nuevo tiene almacenamiento separado y GitHub Pages puede redirigir la dirección anterior, dificultando el acceso a sus datos.
2. Desplegar esta versión de la aplicación. En GitHub, verificar el dominio para la cuenta y luego registrar `tallermtg.sbs` en **Settings > Pages > Custom domain** del repositorio. GitHub recomienda configurar el dominio allí antes de apuntar el DNS.
3. En el proveedor DNS autoritativo del dominio, configurar cuatro registros **A** para `@`, con los valores `185.199.108.153`, `185.199.109.153`, `185.199.110.153` y `185.199.111.153`. Para habilitar también `www`, agregar un registro **CNAME** de `www` a `braianruaimi.github.io`. Revisar previamente los registros existentes y evitar destinos A, AAAA o CNAME incompatibles; no modificar registros de correo sin necesidad.
4. Esperar la propagación, comprobar el dominio en GitHub Pages y activar **Enforce HTTPS** cuando esté disponible. Abrir `https://tallermtg.sbs/` e importar en cada dispositivo el respaldo que le corresponda. **Importar reemplaza los datos actuales**; no combina respaldos.

La configuración y el certificado pueden demorar hasta 24 horas. Consultar las instrucciones oficiales de [GitHub Pages](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) y [verificación del dominio](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages).
