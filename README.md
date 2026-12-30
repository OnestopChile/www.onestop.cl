# Gms4All

App para Android y iPhone (y también web) para intercambiar juegos físicos y consolas. El nombre es provisorio: está en
`web/index.html`, `web/public/manifest.webmanifest`, `web/src/main.tsx`, `capacitor.config.ts`, `android/app/src/*/res/values/strings.xml`
e `ios/App/App/Info.plist`.

## Cómo funciona

1. Cada persona publica juegos o consolas, indica si acepta cambios, dinero o ambos, y describe sus gustos.
2. Otra persona ofrece juegos, consolas, dinero o una mezcla.
3. Quien recibe la oferta acepta, rechaza o **pide más**: suma cosas de la repisa del otro, o dinero. Pueden contraofertar las veces que quieran.
4. Al aceptar, todo queda reservado y coordinan la entrega por el chat. Cuando ambos confirman, el trato termina y se califican.

El dinero se paga directamente entre las personas; la app no lo procesa.

## Desarrollo

Requiere Node 22.18 o superior.

```sh
npm install
npm run seed:demo   # opcional: cuentas cata@demo.cl, nico@demo.cl y javi@demo.cl, clave demo1234
npm run dev         # http://localhost:5173
npm test
npm run typecheck
```

- `android/`, `ios/`: proyectos nativos (Capacitor). Muestran la misma interfaz de `web/`.
- `server/`: API (Hono) y SQLite incluido en Node. `trades.ts` tiene las reglas de negociación.
- `web/`: interfaz (React y Vite).
- `web/src/Art.tsx`: ilustraciones propias para lo que no tiene foto. `web/src/Tour.tsx`: tutorial del primer uso; señala los elementos con `data-tour`.
- `server/checkout.ts`: pago retenido, direcciones, envíos y problemas. `server/delivery.ts`: empresas de entrega. `server/notify.ts`: avisos.
- `web/src/fondos/`: imágenes de fondo entregadas por el dueño del proyecto. Incluyen logos de consolas: confirmar derechos antes de publicar en tiendas.
- `data/catalog.tsv.gz`: catálogo de juegos. `server/platforms.ts`: consolas y modelos.

## App instalable

| Versión | Comando | Qué es |
| --- | --- | --- |
| Demo Android | `npm run android:demo` | APK que funciona sin servidor, con datos de ejemplo que se reinician al cerrarla |
| Ambiente de prueba | `npm run build:enlace` | Página con dos teléfonos conectados entre sí, para abrir en cualquier navegador; en un celular muestra la app a pantalla completa (`dist-enlace/`) |
| Android real | `VITE_API_URL=https://tu-servidor npm run android:release` | Archivo AAB para Google Play |
| iPhone | `VITE_API_URL=https://tu-servidor npm run build:app && npx cap open ios` | Se compila en Xcode, en un Mac |

- Android necesita Java 21 y el SDK de Android 36 (`ANDROID_HOME` o `android/local.properties`).
- Para publicar en Google Play crea una llave y `android/keystore.properties` con `storeFile`, `storePassword`, `keyAlias` y `keyPassword`.
  No se suben al repositorio. Guarda un respaldo.
- El identificador `cl.onestop.gms4all` no se puede cambiar una vez publicada la app.
- Sube `versionCode` en `android/app/build.gradle` en cada publicación.

## Servidor

```sh
docker build -t gms4all .
docker run -p 3000:3000 -v gms4all:/datos gms4all
```

Debe quedar detrás de HTTPS (la cookie de sesión lo exige). Base de datos y fotos viven en `/datos`: respáldalo.
Es un solo proceso con disco persistente; no sirve en hosting puramente estático ni sin disco.

| Variable | Uso |
| --- | --- |
| `PORT`, `DATA_DIR` | Puerto (3000) y carpeta de datos (`var`) |
| `TRUST_PROXY=1` | Si hay un proxy propio delante, para limitar intentos por IP real |
| `INSECURE_COOKIES=1` | Solo para probar en modo producción sin HTTPS |

## Catálogo

`npm run catalog` lo regenera; `scripts/extra-games.tsv` permite agregar juegos a mano. El servidor lo recarga al detectar un archivo nuevo.
Si un juego falta, igual se puede publicar escribiendo su nombre.

Fuentes:

- [libretro-database](https://github.com/libretro/libretro-database) (Redump y No-Intro): medios físicos retro.
- [PlayMyData v2](https://doi.org/10.5281/zenodo.10797761), D'Angelo et al., CC BY 4.0, vía [console-atlas](https://github.com/gnormanliu-ops/console-atlas): títulos, años y popularidad. Adaptado.
- [titledb](https://github.com/blawar/titledb): Switch y Switch 2. [PlayStation-Titles](https://github.com/andshrew/PlayStation-Titles) (MIT): PS4 y PS5.
- [EveryVideoGameEver](https://github.com/Elbriga14/EveryVideoGameEver) (listas de Wikipedia) y [opengamedb](https://github.com/karlforshaw/opengamedb) (MIT).

Limitaciones: en consolas actuales las fuentes no distinguen edición física de digital, así que aparecen juegos solo digitales; Xbox One y
Series posteriores a 2023 dependen de la lista manual; muchos juegos retro no tienen año.

## Antes de usarlo con dinero y gente real

- **Pagos:** no hay pasarela conectada. Fuera de producción los pagos son de prueba; en producción se rechazan. Retener dinero de terceros requiere un proveedor de pagos y revisión legal.
- **Envíos:** cada persona contrata el envío y anota el seguimiento. Crear envíos desde la app requiere convenio con cada empresa.
- **Notificaciones:** se muestran dentro de la app y en el teléfono mientras está abierta. Con la app cerrada falta configurar Firebase (Android) y Apple.
- **Comisiones y niveles:** valores iniciales en `server/kinds.ts`; quien administra los cambia en `/admin` (`node scripts/admin.ts correo` da el acceso). Venta: 10% más el extra del nivel. Intercambio: 2,5% a cada parte sobre el valor de lo que recibe, más una garantía de $5.000 que se devuelve. El pago se libera 3 días hábiles después de “Lo recibí”. Sin pasarela de pago, en producción no se pueden completar tratos con comisión. “Tetris” y “Kratos” son marcas de terceros.
- **Correo y WhatsApp:** salen de una bandeja propia. Para enviarlos hay que definir `APP_URL`, y `RESEND_API_KEY` + `MAIL_FROM` (correo) o `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_ID` + `WHATSAPP_TEMPLATE` (WhatsApp, plantilla aprobada por Meta). Sin eso quedan pendientes.
- **Registro con código:** la cuenta se crea al escribir un código de 6 números enviado por mensaje de texto (`TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM`). En producción sin eso, no se pueden crear cuentas.
- **Cambio de teléfono:** pide contraseña y un código en el número nuevo, avisa al correo y a administración (no depende del número anterior), y cada número sirve para una sola cuenta (en Usuarios se puede liberar uno reasignado), y queda el historial en Usuarios.
- **Pagos:** ningún pago ni devolución sale sin aprobación de administración (se puede desactivar en Transacciones).
- **Envíos:** cada persona contrata el envío y anota el seguimiento. Crear envíos desde la app requiere convenio con cada empresa.
- **Notificaciones:** se muestran dentro de la app y en el teléfono mientras está abierta. Con la app cerrada falta configurar Firebase (Android) y Apple.
- **Comisiones y niveles:** valores iniciales en `server/kinds.ts`; quien administra los cambia en `/admin` (`node scripts/admin.ts correo` da el acceso). Venta: 10% más el extra del nivel. Intercambio: 2,5% a cada parte sobre el valor de lo que recibe, más una garantía de $5.000 que se devuelve. El pago se libera 3 días hábiles después de “Lo recibí”. Sin pasarela de pago, en producción no se pueden completar tratos con comisión. “Tetris” y “Kratos” son marcas de terceros.
- **Correo y WhatsApp:** salen de una bandeja propia. Para enviarlos hay que definir `APP_URL`, y `RESEND_API_KEY` + `MAIL_FROM` (correo) o `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_ID` + `WHATSAPP_TEMPLATE` (WhatsApp, plantilla aprobada por Meta). Sin eso quedan pendientes.
- **Registro con código:** la cuenta se crea al escribir un código de 6 números enviado por SMS (`TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM`) o correo (`RESEND_API_KEY`, `MAIL_FROM`). En producción sin ninguno, no se pueden crear cuentas.
- **Pagos:** nada se libera sin aprobación de administración (se puede desactivar en Transacciones).
- **Carátulas:** `IGDB_CLIENT_ID=… IGDB_CLIENT_SECRET=… npm run covers` trae las que faltan de PS5, Xbox Series y Switch (claves gratis en dev.twitch.tv; el uso comercial requiere acuerdo con IGDB y las imágenes son de cada editora). En Panel → Carátulas se pueden subir, cambiar o quitar. La foto de quien publica tiene prioridad.
- **Inicio:** vitrina de carátulas (o lista compacta) que sigue cargando al bajar, con destacados entre medio; la ficha muestra a quien publica y más publicaciones de la misma consola.
- **Respaldo (`/respaldo`):** explica cómo se protege un trato; solo menciona la revisión de pagos si está activada en el panel.
- **Lista de deseos (`/lista`):** juegos, consolas, accesorios y búsquedas difíciles de encontrar.
- **Publicar** es un asistente de 5 pasos que empieza por la foto. **Guía** (`/guia`): consejos, accesible siempre desde el ícono de ayuda.
- **Premium:** plan de 30 días con publicaciones sin límite, carruseles y avisos de la lista de deseos (con envío gratis desactivado; se activa poniendo envíos en Panel → Premium). Se edita en Panel → Premium. El cobro es solo de prueba hasta conectar una pasarela.
- **Tasación:** cada producto se valora con el precio de referencia (panel o PriceCharting: `PRICECHARTING_TOKEN`, `USD_CLP`; sin probar contra el servicio real), las ventas y publicaciones de al menos 3 personas, o lo declarado. La comisión de intercambio usa ese valor y queda fija al aceptar.
- **Panel (`/admin`):** temas de soporte, usuarios, publicaciones, transacciones, comisiones, apariencia y bitácora. El mismo panel funciona en la web y en la app.
- **Problemas informados:** el pago queda retenido; se resuelve con `node scripts/resolver.ts <trato> liberar|devolver`.
