# Restaurante Loryand

Carta digital, TPV, PDA de camarero, cocina, barra y caja para restaurantes.
Es una reescritura desde cero que toma como especificación el *Manual de funcionamiento, edición 1.0*.

## Qué cambia respecto a la versión anterior

El manual pedía al personal que vigilara a mano varias cosas. Ahora las garantiza el programa:

| Antes (lo advertía el manual) | Ahora |
|---|---|
| «Repetir una comanda puede duplicar el consumo» | Cada comanda lleva un identificador único. Si se reenvía por una doble pulsación o un corte de conexión, el servidor la reconoce y **no la duplica**. |
| «No vuelvas a cobrar la misma consumición» | Cada cobro lleva su propia clave y la cuenta se bloquea mientras se cobra. Dos dispositivos que cobran a la vez **no pueden cobrar dos veces**, y nunca se cobra más de lo pendiente. |
| «Pendiente de sincronizar no significa recibido por cocina» | Si se va la conexión, la PDA guarda la comanda con su identificador y avisa claramente de que **aún no ha llegado**. Al volver internet se reenvía sola, sin duplicar. |
| Precios que podían alterarse desde el dispositivo | El precio sale siempre de la base de datos, nunca del teléfono. |
| PIN de 4 cifras adivinable | Acceso con límite de intentos fallidos (camareros, panel y clave de mesa). |
| QR personal del camarero que entraba sin PIN (quien lo leyera trabajaba con su identidad) | «Acceso camareros» en el TPV: el camarero pulsa su nombre, escanea un QR de un solo uso que caduca en 2 minutos y entra con **su PIN** (y ficha a la vez). El QR personal impreso también exige el PIN. |
| Mesa pagada confundida con mesa libre | Estado físico separado: Ocupada → Pagada · aún ocupada → Pendiente de limpiar → Libre. No se puede liberar una mesa con cuenta pendiente, y al liberarla se renueva la clave de la carta. |
| Una sola cuenta por mesa «según el uso» | La base de datos impide dos cuentas abiertas en la misma mesa o con el mismo nombre de barra. |
| Borrar un producto cambiaba el historial | Los pedidos guardan nombre y precio del momento de la venta. «Eliminar» archiva el producto. |
| Registro de quién hizo qué | Registro de auditoría: cambios de precio, anulaciones, marchas, uniones de cuentas, cambios de estado de mesa. |

## Funciones incluidas

### Fase 1

- **Gestión**: datos del negocio, carta (categorías, subcategorías, opciones, alérgenos, IVA, destino, pases), mesas con QR y enlace para NFC, etiquetas QR imprimibles, camareros con PIN y QR personal, mesas compartidas o asignación exclusiva, usuarios secundarios con permisos por módulo.
- **PDA del camarero** (en el móvil): fichaje de entrada y salida, plano de mesas, comandas por pases, «Marchar ahora», avisos de clientes, platos listos (Recibido / Entregado), clave de acceso de la mesa, cobro, cola sin conexión.
- **TPV**: mesas y clientes de barra con camarero asociado, más vendidos, cuentas aparcadas.
- **Cocina y barra**: pantallas en tiempo real con cronómetro, colores por retraso y aviso sonoro.
- **Carta del cliente**: por QR/NFC, alérgenos, pedido con clave de mesa, «Mi pedido» con estados, «Llamar al camarero» y «Quiero pagar».
- **Cobro**: efectivo con cambio, tarjeta y Bizum (registro manual), pagos parciales por importe, **dividir por productos** (cada persona paga lo suyo y recibe su propio ticket; el último ticket lleva solo lo que queda; descuentos repartidos en proporción), unir cuentas y **cambiar de mesa** (también de la barra a una mesa).
- **Documentos**: proforma (marcada como no justificante de pago) y factura simplificada con numeración correlativa por serie y año y desglose de IVA.
- **Ventas y caja**: periodos (hoy, semana, mes, 45 días), cobrado por forma de pago y por empleado, pendiente aparte, registro documental, impresión del cierre.
- **Registro de jornada** (art. 34.9 ET): ficha **todo el personal** (sala, cocina, barra, otros) con su usuario y PIN; los que no son de sala solo ven la pantalla de fichaje. Pausas, «Mis fichajes» en el móvil, correcciones del encargado con **motivo obligatorio e historial** (quién, cuándo, valor anterior y nuevo), anulación sin borrado, salidas olvidadas cerradas con la última actividad real y marcadas «pendiente de revisar», exportación CSV para Excel (con DNI/NIE) y hoja mensual por trabajador para firmar.
- **Arqueo y cierre de caja**: apertura con fondo, entradas y salidas de efectivo con motivo, apertura del cajón portamonedas desde la impresora (automática al cobrar en efectivo y manual registrada), recuento ciego por billetes y monedas, descuadre y **cierre Z** correlativo con IVA, tickets, descuentos, anulaciones y cobros por empleado. Los cobros hechos con la caja cerrada pasan a la siguiente caja. El cierre lo hace quien tiene «Ventas y caja».
- **Informes de ventas**: por producto (unidades, importe, base sin IVA y % de ventas), por categoría, por día, por hora (gráfica), por camarero (comandado y cobrado) y por forma de pago, con periodos rápidos y **exportación a Excel** (CSV con punto y coma y decimales con coma). Cuenta lo cobrado en el periodo para que cuadre con la caja.
- **Gestor general**: alta y desactivación de establecimientos, con un resumen de cuotas mensuales, pendiente de cobro e incidencias abiertas.
- **Sala como plano del local**: en Sala, TPV y PDA las mesas se ven en su sitio real (colocadas en «Plano del local»), por zonas, con su forma y sus sillas; las sillas ocupadas se colorean según los comensales (o vista solo con números), con el total de comensales y mesas ocupadas. Al sentar un grupo se indican los comensales (de reservas y lista de espera se toman solos, repartidos entre mesas unidas) y se pueden cambiar; viajan con la cuenta al cambiar de mesa.
- **Pantallas de cocina y barra por columnas**: en espera (pases retenidos), nuevos, preparando, listos y entregados (últimos 30 minutos). El tiempo de cada plato cuenta desde que llega a cocina (al pedirlo o al marchar su pase) y la tarjeta se pone verde, naranja o roja según los minutos que fija cada local. Se pasa toda la comanda de columna o plato a plato con un toque, con deshacer; aviso sonoro de pedidos nuevos y pantalla completa. Cada pantalla solo puede cambiar los platos de su zona. En la pantalla de barra, la columna «Listos» incluye también, en otro color y con la etiqueta «Cocina», los platos que la cocina ha terminado, para servirlos desde la barra y marcarlos como entregados (se puede desactivar en «Datos del negocio»).
- **Ticket con logotipo y QR de factura**: el ticket impreso lleva el logotipo del local (convertido a blanco y negro para la impresora) y un QR con un enlace secreto propio. El cliente lo escanea, escribe sus datos fiscales (se comprueba la letra o el dígito del NIF, NIE o CIF; también admite clientes extranjeros) y obtiene su **factura completa**, que sustituye al ticket: una sola vez y dentro del mismo trimestre. Puede imprimirla, guardarla en PDF o recibirla por correo. Ambas cosas se pueden desactivar en «Datos del negocio».
- **Venta rápida en mostrador (TPV)**: pedido y cobro en un solo paso, sin mesa: productos con foto, «Más vendidos», efectivo con cálculo del cambio y billetes rápidos, tarjeta o Bizum, ticket automático y apertura del cajón. Lo de barra queda servido y lo de cocina llega a cocina; sin pases retenidos. Una doble pulsación nunca cobra dos veces.
- **Importar carta**: en «Configuración y carta», un archivo de carta preparado (categorías, subcategorías, productos, precios, IVA, destino y alérgenos) más las fotos de la carpeta, que se emparejan por nombre de archivo. Crea lo que falta, no duplica lo que ya existe y deja la carta traduciéndose sola.
- **Logotipo y fotos**: logotipo del local (carta, reservas, tarjeta de cliente, panel y etiquetas de mesa) y fotos de productos subidas desde el móvil o el PC, que se reducen solas antes de subirlas y se guardan en el propio servidor. Tipo de negocio (bar, cafetería, restaurante…).
- **Planes y funciones contratadas**: planes Básico, Profesional y Premium (editables, con precio por mesa y/o cuota fija). Cada local solo ve y usa lo que tiene contratado: TPV, cocina, barra, caja e informes, reservas, almacén, fidelización, carta QR, PDA de camareros, cobro online y WhatsApp; el servidor lo bloquea también. Configuración, mesas, personal, jornada, usuarios, protección de datos y copias van siempre incluidos.
- **Cobro por mesa activa**: el programa anota cada día las mesas activas de cada local y la cuota del mes factura el **máximo de mesas activas del mes** (más la cuota fija, si la hay). Fecha de renovación con aviso.
- **Domiciliación SEPA**: IBAN del cliente cifrado, referencia y fecha del mandato, identificador de acreedor calculado con el NIF, **fichero de remesa** de adeudos directos (pain.008, esquema CORE) para subir al banco, remesa cobrada y **recibos devueltos** (impagos), que vuelven a quedar pendientes para la siguiente remesa.
- **Facturación de Loryand a sus clientes**: contrato por establecimiento (plan, cuota, IVA, forma de pago, datos fiscales y funciones contratadas); emisión de las cuotas del mes con un botón (una por contrato y mes, sin duplicar); facturas sueltas (instalación, equipos, formación); numeración correlativa por serie y año sin huecos ni fechas fuera de orden; las facturas no se borran ni se editan: se corrigen con rectificativas en su propia serie (total o parcial, con motivo); cobros, vencidas, factura imprimible o en PDF y libro de facturas emitidas para la gestoría (Excel). Cada factura guarda una copia de los datos del emisor y del cliente.
- **Incidencias de soporte**: el administrador del local avisa a Loryand desde «Suscripción y soporte» (tipo y urgencia), el gestor responde y cambia el estado; mensajes sin leer en ambos lados y reapertura si el local vuelve a escribir. En esa misma sección el local ve su plan, sus funciones y sus facturas.
- **Protección de datos (RGPD/LOPDGDD)**: política de privacidad, aviso legal (LSSI) y política de cookies generados con los datos de cada local, con aviso de los datos que faltan; información básica (primera capa) junto a la reserva web, el alta en fidelización y la lista de espera; casilla obligatoria de privacidad en la reserva web, alta en fidelización solo tras informar al cliente, WhatsApp solo con permiso expreso (reserva web, por teléfono y lista de espera) y comunicaciones comerciales opcionales; registro de cada consentimiento con versión del texto, vía, fecha e IP; exportación de los datos de un cliente (acceso y portabilidad) y supresión (las ventas se conservan sin la persona); baja y retirada de ofertas desde la tarjeta digital; anonimización automática de reservas, lista de espera y registro de avisos según los plazos del local; cartel informativo imprimible con QR. Son modelos orientativos que cada local debe revisar con su asesor.
- **Seguridad del panel**: doble verificación con aplicación de autenticación (obligatoria para el gestor en producción, voluntaria para los demás) con 10 códigos de emergencia de un solo uso; recuperación de contraseña con enlace de un solo uso, que genera el administrador (o el gestor para el administrador) o que llega por correo si se configura Resend; cambio de contraseña y correo en «Mi cuenta». Al recuperar la contraseña se cierran todas las sesiones y la doble verificación se mantiene.

### Fase 2
- **Menú del día**: precio por persona, apartados (primero, segundo, postre, bebida, café) con hasta 20 alternativas. Cada persona elige sus platos desde TPV, PDA o carta; el precio se cobra una vez y cada plato va a cocina o barra con su pase.
- **Reservas y turnos**: turnos de comida y cena, duración, margen de cortesía, política de cancelación, fianza por persona a partir de N comensales (no se confirma sin fianza pagada), detección de solapes de mesa y **formulario público** en `/reservar/<local>` que crea solicitudes, no reservas confirmadas.
- **Lista de espera**: propuesta de mesa al grupo más antiguo que quepa con la capacidad más ajustada y respetando su zona; uniones de mesas definidas por el local (suman plazas); mesa protegida al avisar; reservas de las próximas dos horas protegidas; «Ya están sentados», liberar, no presentado.
- **Tiempo estimado de espera** (nuevo): calculado con la duración media real de las mesas del local y su estado (ocupada, pagada, pendiente de limpiar).
- **Factura completa** a partir del ticket con datos fiscales del cliente, dentro del mismo trimestre; el ticket queda sustituido y no duplica importes.
- **Control de camareros**: fichajes, horas, comandas tomadas y cobros realizados por periodo.

### Fase 3
- **Plano del local**: mesas colocadas arrastrándolas (cuadradas, redondas o alargadas) y estado en tiempo real.
- **Almacén**: materias primas y bebidas con stock, mínimo de aviso y coste por unidad; compras (coste medio ponderado), mermas y correcciones de recuento.
- **Escandallos con control de unidades**: conversión automática (ml↔l, g↔kg, envases como «1 botella = 0,75 l») y aviso cuando una cantidad parece un error de unidad (30 l en vez de 30 ml). La venta descuenta del almacén y la anulación lo devuelve.
- **Rentabilidad** por producto: venta sin IVA, coste según escandallo y margen.
- **Fidelización**: fichas de cliente, visitas, gasto, puntos por euro, clientes con más de 45 días sin venir, cupones generales o personales con QR, caducidad, mínimo y número de usos, y **tarjeta digital** del cliente en `/tarjeta/<código>`. El cupón descuenta del total (con el IVA repartido proporcionalmente); no es un cobro.
- **Copias de seguridad**: diaria automática (se guardan 14), manual y preventiva antes de restaurar; descarga en JSON. **Copia externa** opcional en Supabase Storage u otro almacenamiento S3 (31 días + una mensual permanente). **Incluyen la lista de espera y los estados de mesa.** La restauración se verifica antes y se bloquea si hay cuentas abiertas o si se perderían facturas emitidas.
- **Idiomas de la carta**: inglés, francés, alemán, italiano, portugués y ruso, con selector en la carta del cliente (detecta el idioma del teléfono). Traducción manual en la ficha del producto o automática con DeepL si se configura `DEEPL_API_KEY`.

### Fase 4 · Pagos online y WhatsApp
- **Cobro online con Redsys** (tarjeta y Bizum): desde TPV o PDA, «Cobrar con QR» genera un código con el importe fijado; el cliente paga en la pasarela del banco. También «Pagar mi cuenta» desde la carta de la mesa. Solo la notificación firmada del banco confirma el pago.
  - Mientras hay un pago online en curso no se puede cobrar a mano (evita cobrar dos veces).
  - Notificaciones repetidas no duplican; firmas falsas se ignoran.
  - Si el banco cobra pero la cuenta ya no lo admite (p. ej. se cobró en efectivo), el pago queda **«por revisar»** en Sala y en Caja para devolverlo desde Redsys: nunca se pierde un cobro.
  - Entorno de pruebas y real; claves cifradas en la base de datos.
- **Avisos por WhatsApp**: confirmación de reserva, recordatorio (horas antes, una sola vez) y «tu mesa está lista» en la lista de espera.
  - **Modo enlace** (gratis): abre WhatsApp con el mensaje escrito en el móvil del personal.
  - **Modo automático** con la API oficial de WhatsApp Business (plantillas aprobadas por Meta).
  - Registro de avisos enviados, preparados o fallidos.

### Impresión directa en impresoras de tickets
- Impresoras térmicas **ESC/POS** (probado el formato para **Epson TM-T20II**; compatible con la mayoría: Star en modo ESC/POS, Bixolon, marcas blancas). Página de códigos PC858: ñ, tildes y €.
- **Comandas automáticas** por puesto (cocina / barra) al enviar el pedido, con los pases en espera indicados; al «Marchar» se imprime ese pase. Ticket o factura en la impresora de caja (automático al cobrar, opcional).
- **Agente de impresión** (`agent/`): un archivo para un ordenador del local (Windows, Mac, Linux o Raspberry Pi) que recoge los trabajos y los envía por red (puerto 9100), USB en Linux, impresora compartida de Windows o CUPS. Cola con reintentos: si se apaga, los trabajos salen al volver. La impresión nunca impide registrar comandas ni cobros.

## Puesta en marcha

Requisitos: Node.js 22 y PostgreSQL 14 o superior.

```bash
cp .env.example .env        # y edita DATABASE_URL y SESSION_SECRET
npm install
npm run build
npm run seed                # opcional: local de demostración
npm start                   # http://localhost:3000
```

En desarrollo: `npm run dev` (web en http://localhost:5173 con recarga automática).

Datos de demostración (`npm run seed`):

| Acceso | Usuario | Clave |
|---|---|---|
| Gestor general | `gestor` | `gestor1234` |
| Administrador del local | `admin` | `admin1234` |
| Pantalla de cocina / barra | `cocina` / `barra` | `cocina1234` / `barra1234` |
| Camareros (en /personal, local `demo`) | `camarero-1` / `camarero-2` | PIN `1111` / `2222` |

Direcciones: `/gestion` (panel), `/personal` (PDA), `/carta/<código-de-mesa>` (cliente).

## Pruebas

```bash
npm test                    # 152 pruebas de integración contra PostgreSQL (base loryand_test)
node e2e/servicio-completo.cjs /tmp/capturas   # servicio completo en navegador real
node e2e/fase2.cjs /tmp/capturas               # lista de espera, reservas, menú y factura completa
node e2e/fase3.cjs /tmp/capturas               # plano, almacén, cupones, idiomas, copias y tarjeta
node e2e/fase4.cjs /tmp/capturas               # cobro con QR (Redsys simulado) y aviso por WhatsApp
node e2e/impresion.cjs /tmp/capturas           # agente real con impresora de red simulada
node e2e/anulaciones.cjs /tmp/capturas         # invitaciones, impagos y facturas anuladas (rectificativa)
node e2e/datos-prueba.cjs /tmp/capturas         # el gestor borra los datos de prueba y deja el local en marcha
node e2e/acceso.cjs /tmp/capturas              # acceso de camareros desde el TPV con QR de un solo uso + PIN
node e2e/caja.cjs /tmp/capturas                # apertura, salida de efectivo, recuento y cierre Z
node e2e/jornada.cjs /tmp/capturas             # fichaje con pausa, corrección con historial, CSV y hoja mensual
node e2e/dividir.cjs /tmp/capturas             # cambiar de mesa y dividir la cuenta por productos
node e2e/rgpd.cjs /tmp/capturas                # textos legales, consentimientos, exportación y baja del cliente
node e2e/facturacion.cjs /tmp/capturas         # plan, cuota por mesa, factura, remesa SEPA e incidencia (ejecutar al final)
node e2e/venta-rapida.cjs /tmp/capturas        # logotipo, foto de producto y venta rápida con cambio y ticket
node e2e/factura-qr.cjs /tmp/capturas          # logotipo y QR en el ticket; el cliente pide su factura desde el móvil
node e2e/categorias.cjs /tmp/capturas          # crear, ordenar y renombrar categorías y subcategorías
node e2e/importar-carta.cjs /tmp/capturas carta.json carpeta-fotos   # importar una carta preparada con sus fotos
node e2e/plano-sala.cjs /tmp/capturas          # sala como plano con sillas y comensales, en TPV y PDA
node e2e/cocina.cjs /tmp/capturas              # pantalla de cocina por columnas, colores por tiempo y pase marchado
node e2e/informes.cjs /tmp/capturas            # informes de ventas y exportación a Excel (ejecutar al final)
node e2e/seguridad.cjs /tmp/capturas           # doble verificación y enlace de recuperación (servidor con REQUIRE_GESTOR_2FA=true)
```

Las pruebas cubren: comandas duplicadas, opciones obligatorias, pases retenidos, fichaje, modo exclusivo, cuentas de barra,
bloqueo de cobro con platos sin servir, doble cobro, cobros simultáneos, pagos parciales, numeración de tickets e IVA,
estados físicos de la mesa, clave de la carta, límite de intentos, avisos sin duplicar, PIN únicos, unión de cuentas y cierre de caja.

## Hoja de ruta

**Pendiente**
- **VERI\*FACTU** (al final; obligación prevista el 01/10/2028): registros de facturación con huella encadenada, QR en el ticket y envío a la AEAT. Validar con la asesoría.

> Las funciones fiscales describen el comportamiento del programa: no certifican el cumplimiento normativo ni sustituyen la revisión de la asesoría.
