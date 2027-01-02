# Hallazgo

Logros científicos de los últimos días, en formato de publicaciones: desliza a la derecha si te interesa y a la izquierda si no.
Es una app aparte de Gmz4All. El nombre es provisorio.

```sh
cd ciencia
npm start   # http://localhost:3100 (Node 22, sin dependencias)
npm test
```

## Qué busca

- **Estudios:** artículos de revistas indexadas en PubMed (vía Europe PMC). Se descartan preprints y retractados. Cubre sobre todo salud y biología; espacio y física llegan por las noticias.
- **Noticias:** solo la lista de `server/fuentes.mjs`.
- **Ventana:** desde 4 días antes de hoy hasta 1 después.
- **Publicidad:** la app no tiene anuncios. Las fuentes cuyo sitio los muestra solo se consultan si la persona lo permite.
- No recorre "toda la web": eso requiere un buscador de pago y no garantiza que lo encontrado esté verificado.

Intereses, idiomas y gustos se guardan solo en el teléfono.

## Compartir

- **Entre usuarios:** con cuenta (usuario y clave). Solo se envían noticias que el servidor encontró.
- **Fuera de la app:** WhatsApp, correo, el menú del teléfono y copiar enlace. Para Instagram y TikTok se genera una imagen.
- Cuentas y envíos quedan en `var/hallazgo.db` (o donde diga `HALLAZGO_DB`). Respáldalo.
- No hay recuperación de clave ni bloqueo de usuarios todavía.

## Pendiente

- Sumar una fuente de estudios revisados para física, clima y arqueología.
- Más fuentes de noticias en portugués, francés, alemán e italiano (hoy esos idiomas solo traen estudios).
- Publicar en un servidor con HTTPS para instalarla en el teléfono desde el navegador.
