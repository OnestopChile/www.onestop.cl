// Cuentas y envíos entre usuarios. Solo se puede compartir una noticia que este servidor
// haya encontrado: nadie puede introducir enlaces sin verificar.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Falla extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

const DIAS_SESION = 60;
const huella = (t) => createHash('sha256').update(t).digest('hex');
const cifrar = (clave, sal) => scryptSync(clave, sal, 32);

export function abrirSocial(ruta = ':memory:') {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const db = new DatabaseSync(ruta);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY, nombre TEXT UNIQUE NOT NULL, sal BLOB NOT NULL, clave BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sesiones (huella TEXT PRIMARY KEY, usuario INTEGER NOT NULL REFERENCES usuarios ON DELETE CASCADE, vence INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS noticias (id TEXT PRIMARY KEY, datos TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS envios (
      de INTEGER NOT NULL REFERENCES usuarios ON DELETE CASCADE,
      para INTEGER NOT NULL REFERENCES usuarios ON DELETE CASCADE,
      noticia TEXT NOT NULL REFERENCES noticias, hora INTEGER NOT NULL,
      PRIMARY KEY (de, para, noticia));
  `);
  const q = (sql) => db.prepare(sql);
  const fallos = new Map();

  function sesion(id) {
    const ficha = randomBytes(32).toString('hex');
    q('DELETE FROM sesiones WHERE vence < ?').run(Date.now());
    q('INSERT INTO sesiones VALUES (?, ?, ?)').run(huella(ficha), id, Date.now() + DIAS_SESION * 864e5);
    return ficha;
  }
  const normal = (n) => String(n ?? '').trim().toLowerCase().replace(/^@/, '');

  return {
    DIAS_SESION,
    registrar(nombre, clave) {
      const n = normal(nombre);
      if (!/^[a-z0-9_]{3,20}$/.test(n)) throw new Falla(400, 'El usuario debe tener 3 a 20 letras, números o _.');
      if (typeof clave !== 'string' || clave.length < 8 || clave.length > 200) throw new Falla(400, 'La clave debe tener al menos 8 caracteres.');
      if (q('SELECT 1 FROM usuarios WHERE nombre = ?').get(n)) throw new Falla(409, 'Ese usuario ya existe.');
      const sal = randomBytes(16);
      const { lastInsertRowid } = q('INSERT INTO usuarios (nombre, sal, clave) VALUES (?, ?, ?)').run(n, sal, cifrar(clave, sal));
      return sesion(lastInsertRowid);
    },
    entrar(nombre, clave) {
      const n = normal(nombre);
      const f = fallos.get(n);
      if (f && f.veces >= 5 && Date.now() - f.hora < 10 * 60e3) throw new Falla(429, 'Demasiados intentos. Espera 10 minutos.');
      const u = q('SELECT * FROM usuarios WHERE nombre = ?').get(n);
      if (!u || !timingSafeEqual(cifrar(String(clave ?? '').slice(0, 200), u.sal), u.clave)) {
        if (fallos.size > 10000) fallos.clear();
        fallos.set(n, { veces: (f && Date.now() - f.hora < 10 * 60e3 ? f.veces : 0) + 1, hora: Date.now() });
        throw new Falla(401, 'Usuario o clave incorrectos.');
      }
      fallos.delete(n);
      return sesion(u.id);
    },
    usuario(ficha) {
      if (!ficha) return null;
      return q('SELECT u.id, u.nombre FROM sesiones s JOIN usuarios u ON u.id = s.usuario WHERE s.huella = ? AND s.vence > ?').get(huella(ficha), Date.now()) ?? null;
    },
    salir(ficha) { q('DELETE FROM sesiones WHERE huella = ?').run(huella(ficha ?? '')); },
    borrar(yo) { q('DELETE FROM usuarios WHERE id = ?').run(yo.id); },
    anotar(items) {
      const poner = q('INSERT INTO noticias VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET datos = excluded.datos');
      for (const x of items) poner.run(x.id, JSON.stringify(x));
    },
    enviar(yo, para, noticia) {
      const otro = q('SELECT id FROM usuarios WHERE nombre = ?').get(normal(para));
      if (!otro) throw new Falla(404, 'No existe ese usuario.');
      if (otro.id === yo.id) throw new Falla(400, 'Elige a otra persona.');
      if (!q('SELECT 1 FROM noticias WHERE id = ?').get(String(noticia))) throw new Falla(404, 'Esa noticia ya no está disponible.');
      const hoy = q('SELECT COUNT(*) AS n FROM envios WHERE de = ? AND hora > ?').get(yo.id, Date.now() - 864e5);
      if (hoy.n >= 100) throw new Falla(429, 'Llegaste al máximo de envíos por hoy.');
      q('INSERT OR REPLACE INTO envios VALUES (?, ?, ?, ?)').run(yo.id, otro.id, String(noticia), Date.now());
    },
    recibidos(yo) {
      return q(`SELECT u.nombre AS de, n.datos FROM envios e JOIN usuarios u ON u.id = e.de JOIN noticias n ON n.id = e.noticia
        WHERE e.para = ? ORDER BY e.hora DESC LIMIT 100`).all(yo.id).map((f) => ({ ...JSON.parse(f.datos), enviadoPor: f.de }));
    },
  };
}
