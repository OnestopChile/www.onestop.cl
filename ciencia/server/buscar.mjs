import { TEMAS, AFINES, IDIOMAS } from '../web/temas.js';
import { NOTICIAS } from './fuentes.mjs';
import { leerRss, leerEuropePmc, leerCrossref } from './lectura.mjs';

export const DIAS = 4; // "alrededor de hoy": desde 4 días antes hasta 1 después (husos horarios)
const PATROCINADO = /\b(sponsored|advertorial|patrocinad[oa]|publirreportaje|promoted content|partner content)\b/i;
const LOGRO = /\b(first|breakthrough|discover\w*|reveals?|new|primera? vez|descubr\w+|logr\w+|avance|hallazgo|revela\w*)\b/i;
const ISO3 = { es: 'spa', en: 'eng', pt: 'por', fr: 'fre', de: 'ger', it: 'ita' };

const sumarDias = (fecha, n) => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const simple = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
// La palabra debe empezar ahí: "gene" vale para "genes", no para "origen".
const menciona = (texto, palabra) => new RegExp(`(?<![\\p{L}\\p{N}])${simple(palabra)}`, 'u').test(texto);

export function validar(q) {
  const lista = (v) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const idiomas = lista(q.get('idiomas')).filter((i) => Object.hasOwn(IDIOMAS, i));
  const temas = TEMAS.filter((t) => lista(q.get('temas')).includes(t.id));
  // Intereses escritos por la persona: sin comillas ni operadores de búsqueda.
  const propios = lista(q.get('propios'))
    .map((x) => x.replace(/[^\p{L}\p{N} -]/gu, '').trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 5)
    .map((x) => ({ id: x, terminos: Object.fromEntries(Object.keys(IDIOMAS).map((i) => [i, x])) }));
  const f = q.get('fecha') ?? '';
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f)) ? f : new Date().toISOString().slice(0, 10);
  return {
    temas: [...temas, ...propios],
    idiomas: idiomas.length ? idiomas : ['es'],
    publicidad: q.get('publicidad') === '1',
    fecha,
  };
}

export function consultas({ temas, idiomas, publicidad, fecha }) {
  const desde = sumarDias(fecha, -DIAS);
  const hasta = sumarDias(fecha, 1);
  const lista = NOTICIAS.filter((f) => idiomas.includes(f.idioma) && (publicidad || !f.publicidad)).map((f) => ({
    nombre: f.nombre,
    url: f.url,
    leer: async (r) => leerRss(await r.text(), f),
  }));
  for (const tema of temas) {
    for (const idioma of idiomas) {
      const termino = tema.terminos[idioma];
      const pmc = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
      pmc.search = new URLSearchParams({
        query: `(TITLE:"${termino}" OR ABSTRACT:"${termino}") AND FIRST_PDATE:[${desde} TO ${hasta}] AND LANG:"${ISO3[idioma]}" NOT SRC:PPR`,
        resultType: 'core',
        format: 'json',
        pageSize: '15',
      });
      lista.push({ nombre: 'Europe PMC', url: pmc.href, leer: async (r) => leerEuropePmc(await r.json(), tema.id) });

      const cr = new URL('https://api.crossref.org/works');
      cr.search = new URLSearchParams({
        'query.bibliographic': termino,
        filter: `from-pub-date:${desde},until-pub-date:${hasta},type:journal-article,has-abstract:true`,
        rows: '15',
      });
      lista.push({
        nombre: 'Crossref',
        url: cr.href,
        // Crossref no filtra por idioma: se descarta lo que declare uno que la persona no habla.
        leer: async (r) => leerCrossref(await r.json(), tema.id, idioma).filter((x) => idiomas.includes(x.idioma)),
      });
    }
  }
  return lista;
}

export function ordenar(items, { temas, idiomas, fecha, publicidad }) {
  const desde = sumarDias(fecha, -DIAS);
  const hasta = sumarDias(fecha, 1);
  const vistos = new Set();
  const salida = [];
  for (const x of items) {
    if (!x.titulo || !x.enlace || !x.fecha || x.fecha < desde || x.fecha > hasta) continue;
    if (!idiomas.includes(x.idioma) || (x.publicidad && !publicidad)) continue;
    if (PATROCINADO.test(`${x.titulo} ${x.resumen}`)) continue;
    const clave = simple(x.titulo);
    if (vistos.has(clave) || vistos.has(x.id)) continue;
    const texto = simple(`${x.titulo} ${x.resumen}`);
    const coinciden = temas.filter((t) => x.temas.includes(t.id)
      || [t.terminos[x.idioma] ?? t.id, ...(AFINES[t.id] ?? [])].some((p) => menciona(texto, p)));
    if (!coinciden.length) continue;
    vistos.add(clave).add(x.id);
    const puntos = (x.tipo === 'noticia' ? 3 : 0) + (LOGRO.test(x.titulo) ? 2 : 0) + coinciden.length + (x.resumen ? 1 : 0);
    salida.push({ ...x, temas: coinciden.map((t) => t.id), puntos });
  }
  return salida.sort((a, b) => b.puntos - a.puntos || b.fecha.localeCompare(a.fecha)).slice(0, 80);
}

const cache = new Map();

async function traer(c, pedir) {
  const guardado = cache.get(c.url);
  if (guardado && Date.now() - guardado.hora < 15 * 60e3) return guardado.items;
  const r = await pedir(c.url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Hallazgo/0.1 (lector de ciencia)' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const items = await c.leer(r);
  if (cache.size > 500) cache.clear();
  cache.set(c.url, { hora: Date.now(), items });
  return items;
}

export async function buscar(opciones, pedir = fetch) {
  const lista = consultas(opciones);
  const items = [];
  const caidas = new Set();
  // De a 4, para no saturar las fuentes.
  for (let i = 0; i < lista.length; i += 4) {
    const grupo = lista.slice(i, i + 4);
    const res = await Promise.allSettled(grupo.map((c) => traer(c, pedir)));
    res.forEach((r, j) => (r.status === 'fulfilled' ? items.push(...r.value) : caidas.add(grupo[j].nombre)));
  }
  return { items: ordenar(items, opciones), consultadas: lista.length, caidas: [...caidas] };
}

export const vaciarCache = () => cache.clear();
