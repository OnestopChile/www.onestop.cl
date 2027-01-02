# Hallazgo

Logros científicos de los últimos días, en formato de publicaciones: desliza a la derecha si te interesa y a la izquierda si no.
Es una app aparte de Gmz4All. El nombre es provisorio.

```sh
cd ciencia
npm start   # http://localhost:3100 (Node 22, sin dependencias)
npm test
```

## Qué busca

- **Estudios:** revistas con revisión por pares, vía Europe PMC y Crossref. Se descartan preprints y artículos retractados.
- **Noticias:** solo la lista de `server/fuentes.mjs`.
- **Ventana:** desde 4 días antes de hoy hasta 1 después.
- **Publicidad:** la app no tiene anuncios. Las fuentes cuyo sitio los muestra solo se consultan si la persona lo permite.
- No recorre "toda la web": eso requiere un buscador de pago y no garantiza que lo encontrado esté verificado.

Intereses, idiomas y gustos se guardan solo en el teléfono.

## Pendiente

- Comprobar cada fuente contra internet (las pruebas usan respuestas simuladas).
- Publicar en un servidor con HTTPS para instalarla en el teléfono desde el navegador.
