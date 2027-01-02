import test from 'node:test';
import assert from 'node:assert/strict';
import { buscar, ordenar, validar, consultas, vaciarCache } from '../server/buscar.mjs';
import { aprender, reordenar } from '../web/gustos.js';

// Respuestas inventadas para probar el formato; no son publicaciones reales.
const rss = `<rss><channel>
<item><title>Ejemplo: first image of a test galaxy</title><link>https://example.org/a</link>
<description><![CDATA[<p>Texto de prueba <img src="x"><script>alert(1)</script></p>]]></description><pubDate>Fri, 01 Jan 2027 10:00:00 GMT</pubDate></item>
<item><title>Sponsored: compra ahora</title><link>https://example.org/b</link><pubDate>Fri, 01 Jan 2027 10:00:00 GMT</pubDate></item>
<item><title>Ejemplo antiguo</title><link>https://example.org/c</link><pubDate>Mon, 01 Jun 2026 10:00:00 GMT</pubDate></item>
<item><title>Ejemplo con enlace peligroso</title><link>javascript:alert(1)</link><pubDate>Fri, 01 Jan 2027 10:00:00 GMT</pubDate></item>
</channel></rss>`;
const pmc = { resultList: { result: [
  { id: '1', source: 'MED', doi: '10.1/A', title: 'Estudio de ejemplo', language: 'eng', firstPublicationDate: '2027-01-01', journalInfo: { journal: { title: 'Revista Ejemplo' } } },
  { id: '2', source: 'PPR', title: 'Preprint sin revisar', firstPublicationDate: '2027-01-01' },
  { id: '3', source: 'MED', title: 'Retirado', firstPublicationDate: '2027-01-01', journalInfo: { journal: { title: 'R' } }, pubTypeList: { pubType: ['Retracted Publication'] } },
] } };
const crossref = { message: { items: [
  { type: 'journal-article', DOI: '10.1/a', title: ['El mismo estudio, repetido'], abstract: 'x', 'container-title': ['R'], published: { 'date-parts': [[2027, 1, 1]] } },
  { type: 'posted-content', DOI: '10.1/p', title: ['Preprint'], abstract: 'x' },
] } };

const falso = async (url) => {
  if (url.includes('ebi.ac.uk')) return Response.json(pmc);
  if (url.includes('crossref')) return Response.json(crossref);
  if (url.includes('nasa.gov')) return new Response(rss);
  return new Response('', { status: 503 });
};
const pedir = (extra) => validar(new URLSearchParams({ temas: 'espacio', idiomas: 'en', fecha: '2027-01-02', ...extra }));

test('deja solo lo reciente, verificado, sin repetidos ni patrocinados', async () => {
  vaciarCache();
  const { items, caidas } = await buscar(pedir(), falso);
  assert.deepEqual(items.map((x) => x.id), ['https://example.org/a', 'doi:10.1/a']);
  assert.equal(items[0].resumen, 'Texto de prueba');
  assert.ok(caidas.includes('ESA'));
});

test('los medios con publicidad solo se consultan si se permiten', () => {
  const nombres = (p) => consultas(pedir({ publicidad: p })).map((c) => c.nombre);
  assert.ok(!nombres('0').includes('Phys.org'));
  assert.ok(nombres('1').includes('Phys.org'));
});

test('ignora idiomas desconocidos y limpia los intereses escritos', () => {
  const o = validar(new URLSearchParams({ idiomas: 'xx,pt', propios: 'abejas") OR (x', fecha: 'mal' }));
  assert.deepEqual(o.idiomas, ['pt']);
  assert.equal(o.temas[0].terminos.pt, 'abejas OR x');
  assert.match(o.fecha, /^\d{4}-\d{2}-\d{2}$/);
});

test('lo que gusta sube y lo que no, baja', () => {
  const a = { temas: ['fisica'], fuente: 'A', titulo: 'partículas', puntos: 1 };
  const b = { temas: ['clima'], fuente: 'B', titulo: 'glaciares', puntos: 1 };
  assert.equal(reordenar([a, b], aprender({}, b, true))[0], b);
  assert.equal(reordenar([a, b], aprender({}, a, false))[0], b);
});

test('reconoce el tema por palabras afines, solo al inicio de palabra', () => {
  const nota = (titulo) => ({ id: titulo, titulo, resumen: '', enlace: 'https://example.org', fecha: '2027-01-02', idioma: 'es', temas: [], tipo: 'noticia' });
  const salida = ordenar([nota('Nueva especie en el sur'), nota('El origen de la receta')], pedir({ temas: 'biologia', idiomas: 'es' }));
  assert.deepEqual(salida.map((x) => x.titulo), ['Nueva especie en el sur']);
});
