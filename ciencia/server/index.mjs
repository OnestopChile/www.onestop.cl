import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buscar, validar } from './buscar.mjs';
import { abrirSocial, Falla } from './social.mjs';

const WEB = new URL('../web/', import.meta.url);
const ARCHIVOS = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/temas.js': ['temas.js', 'text/javascript'],
  '/compartir.js': ['compartir.js', 'text/javascript'],
  '/logos.js': ['logos.js', 'text/javascript'],
  '/gustos.js': ['gustos.js', 'text/javascript'],
  '/estilo.css': ['estilo.css', 'text/css'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/sw.js': ['sw.js', 'text/javascript'],
  '/icono.svg': ['icono.svg', 'image/svg+xml'],
};

const json = (res, estado, datos, cabeceras = {}) => {
  res.writeHead(estado, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cabeceras });
  res.end(JSON.stringify(datos));
};

async function cuerpo(req) {
  // Exigir JSON impide que otra página envíe formularios a nombre de la persona.
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Falla(415, 'Formato no admitido.');
  let texto = '';
  for await (const parte of req) {
    texto += parte;
    if (texto.length > 4000) throw new Falla(413, 'Demasiado grande.');
  }
  try { return JSON.parse(texto) ?? {}; } catch { throw new Falla(400, 'Formato no admitido.'); }
}

async function cuentas(req, res, ruta, social) {
  const ficha = req.headers.cookie?.match(/(?:^|; )sesion=([0-9a-f]{64})/)?.[1];
  const seguro = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  const galleta = (valor, segundos) => ({ 'set-cookie': `sesion=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${seguro}` });
  const datos = req.method === 'POST' ? await cuerpo(req) : {};
  const accion = `${req.method} ${ruta}`;

  if (accion === 'POST /api/registro' || accion === 'POST /api/entrar') {
    const nueva = social[ruta === '/api/registro' ? 'registrar' : 'entrar'](datos.nombre, datos.clave);
    return json(res, 200, { nombre: social.usuario(nueva).nombre }, galleta(nueva, social.DIAS_SESION * 86400));
  }
  const yo = social.usuario(ficha);
  if (accion === 'GET /api/yo') return json(res, 200, { nombre: yo?.nombre ?? null });
  if (!yo) throw new Falla(401, 'Entra con tu cuenta.');
  if (accion === 'GET /api/recibidos') return json(res, 200, { items: social.recibidos(yo) });
  if (accion === 'POST /api/enviar') {
    social.enviar(yo, datos.para, datos.noticia);
    return json(res, 200, { ok: true });
  }
  if (accion === 'POST /api/salir') social.salir(ficha);
  else if (accion === 'POST /api/borrar-cuenta') social.borrar(yo);
  else throw new Falla(404, 'No existe.');
  return json(res, 200, { ok: true }, galleta('', 0));
}

export function crearServidor(pedir = fetch, social = abrirSocial()) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      if (url.pathname === '/api/hallazgos') {
        const datos = await buscar(validar(url.searchParams), pedir);
        social.anotar(datos.items);
        return json(res, 200, datos);
      }
      if (url.pathname.startsWith('/api/')) return await cuentas(req, res, url.pathname, social);
      const archivo = Object.hasOwn(ARCHIVOS, url.pathname) && ARCHIVOS[url.pathname];
      if (!archivo) return res.writeHead(404).end('No existe');
      res.writeHead(200, {
        'content-type': `${archivo[1]}; charset=utf-8`,
        'content-security-policy': "default-src 'self'; img-src 'self' https:; object-src 'none'; base-uri 'none'",
        'referrer-policy': 'no-referrer',
      });
      res.end(await readFile(new URL(archivo[0], WEB)));
    } catch (e) {
      if (e instanceof Falla) return json(res, e.estado, { error: e.message });
      console.error(e);
      res.writeHead(500).end('Error');
    }
  });
}

if (import.meta.main ?? process.argv[1]?.endsWith('index.mjs')) {
  const puerto = Number(process.env.PORT ?? 3100);
  const base = process.env.HALLAZGO_DB ?? fileURLToPath(new URL('../var/hallazgo.db', import.meta.url));
  crearServidor(fetch, abrirSocial(base)).listen(puerto, () => console.log(`Hallazgo en http://localhost:${puerto}`));
}
