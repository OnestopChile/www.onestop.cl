import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { buscar, validar } from './buscar.mjs';

const WEB = new URL('../web/', import.meta.url);
const ARCHIVOS = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/temas.js': ['temas.js', 'text/javascript'],
  '/gustos.js': ['gustos.js', 'text/javascript'],
  '/estilo.css': ['estilo.css', 'text/css'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/sw.js': ['sw.js', 'text/javascript'],
  '/icono.svg': ['icono.svg', 'image/svg+xml'],
};

export function crearServidor(pedir = fetch) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      if (url.pathname === '/api/hallazgos') {
        const datos = await buscar(validar(url.searchParams), pedir);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(datos));
      }
      const archivo = Object.hasOwn(ARCHIVOS, url.pathname) && ARCHIVOS[url.pathname];
      if (!archivo) return res.writeHead(404).end('No existe');
      res.writeHead(200, {
        'content-type': `${archivo[1]}; charset=utf-8`,
        'content-security-policy': "default-src 'self'; img-src 'self' https:; object-src 'none'; base-uri 'none'",
        'referrer-policy': 'no-referrer',
      });
      res.end(await readFile(new URL(archivo[0], WEB)));
    } catch (e) {
      console.error(e);
      res.writeHead(500).end('Error');
    }
  });
}

if (import.meta.main ?? process.argv[1]?.endsWith('index.mjs')) {
  const puerto = Number(process.env.PORT ?? 3100);
  crearServidor().listen(puerto, () => console.log(`Hallazgo en http://localhost:${puerto}`));
}
