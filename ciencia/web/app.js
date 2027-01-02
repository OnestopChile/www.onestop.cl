import { TEMAS, IDIOMAS } from './temas.js';
import { aprender, reordenar } from './gustos.js';

const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const vista = document.querySelector('#vista');
let perfil = leer('perfil', null);
let pesos = leer('pesos', {});
let gustados = leer('gustados', []);
let vistos = leer('vistos', []);
let cola = [];
let pantalla = 'inicio';
let filtro = null;
let pedido = 0;
let aviso = '';

// Todo texto externo entra como texto, nunca como HTML.
function el(etiqueta, atributos = {}, ...hijos) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v);
  n.append(...hijos.filter(Boolean));
  return n;
}
const tema = (id) => TEMAS.find((t) => t.id === id) ?? { id, nombre: id, icono: '✨' };
const hoy = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD en hora local

function preguntas(paso = 0, borrador = perfil ?? { temas: [], propios: '', idiomas: ['es'], publicidad: false }) {
  document.body.classList.add('inicio-app');
  const chip = (lista, valor, texto) =>
    el('button', { class: 'chip', 'aria-pressed': borrador[lista].includes(valor), onclick: (e) => {
      borrador[lista] = borrador[lista].includes(valor) ? borrador[lista].filter((x) => x !== valor) : [...borrador[lista], valor];
      e.currentTarget.setAttribute('aria-pressed', borrador[lista].includes(valor));
    } }, texto);
  const error = el('p', { class: 'error', role: 'alert' });
  const pasos = [
    [
      el('h2', {}, '¿Qué te interesa?'),
      el('div', { class: 'chips' }, ...TEMAS.map((t) => chip('temas', t.id, `${t.icono} ${t.nombre}`))),
      el('input', { placeholder: 'Otros (separados por coma)', value: borrador.propios, oninput: (e) => (borrador.propios = e.target.value) }),
    ],
    [
      el('h2', {}, '¿Qué idiomas hablas?'),
      el('p', {}, 'Más idiomas, más artículos.'),
      el('div', { class: 'chips' }, ...Object.entries(IDIOMAS).map(([k, v]) => chip('idiomas', k, v))),
    ],
    [
      el('h2', {}, '¿Permites fuentes con publicidad?'),
      el('p', {}, 'Sin publicidad consultamos revistas científicas y organismos. Si la permites, sumamos medios que muestran anuncios en sus páginas: encontrarás más información.'),
      ...[[false, 'Sin publicidad'], [true, 'Permitir y ver más']].map(([v, texto]) =>
        el('label', { class: 'opcion' },
          el('input', { type: 'radio', name: 'pub', ...(borrador.publicidad === v && { checked: '' }), onchange: () => (borrador.publicidad = v) }), texto)),
    ],
  ];
  vista.replaceChildren(el('section', { class: 'preguntas' }, ...pasos[paso], error,
    el('button', { class: 'principal', onclick: () => {
      if (paso === 0 && !borrador.temas.length && !borrador.propios.trim()) return (error.textContent = 'Elige o escribe al menos un interés.');
      if (paso === 1 && !borrador.idiomas.length) return (error.textContent = 'Elige al menos un idioma.');
      if (paso < 2) return preguntas(paso + 1, borrador);
      perfil = borrador;
      guardar('perfil', perfil);
      document.body.classList.remove('inicio-app');
      pantalla = 'inicio';
      filtro = null;
      cargar();
    } }, paso < 2 ? 'Siguiente' : 'Empezar'),
    paso > 0 && el('button', { onclick: () => preguntas(paso - 1, borrador) }, 'Atrás')));
}

async function cargar() {
  const mio = ++pedido;
  vista.replaceChildren(el('p', { class: 'estado' }, 'Buscando logros científicos…'));
  const q = new URLSearchParams({
    temas: perfil.temas.join(','), propios: perfil.propios, idiomas: perfil.idiomas.join(','),
    publicidad: perfil.publicidad ? '1' : '0', fecha: hoy(),
  });
  try {
    const r = await fetch(`/api/hallazgos?${q}`);
    if (!r.ok) throw new Error();
    const datos = await r.json();
    if (mio !== pedido) return;
    cola = reordenar(datos.items.filter((x) => !vistos.includes(x.id)), pesos);
    aviso = datos.caidas.length ? `Sin respuesta de: ${datos.caidas.join(', ')}` : '';
    pintar();
  } catch {
    if (mio !== pedido) return;
    vista.replaceChildren(el('p', { class: 'estado' }, 'No se pudo buscar. Revisa tu conexión y toca ↻.'));
  }
}

function decidir(item, gusta) {
  pesos = aprender(pesos, item, gusta);
  vistos = [...vistos, item.id].slice(-1000);
  if (gusta) gustados = [item, ...gustados].slice(0, 200);
  guardar('pesos', pesos);
  guardar('vistos', vistos);
  guardar('gustados', gustados);
  cola = reordenar(cola.filter((x) => x.id !== item.id), pesos);
  pintar();
}

function publicacion(x) {
  const t = tema(x.temas[0]);
  return el('article', { class: 'post', 'data-tema': t.id },
    el('div', { class: 'autor' }, el('span', { class: 'anillo' }, el('span', {}, t.icono)),
      el('div', {}, el('b', {}, x.fuente), el('small', {}, `${x.fecha} · ${x.tipo === 'estudio' ? 'Revisado por pares' : 'Fuente reconocida'}${x.publicidad ? ' · su sitio tiene anuncios' : ''}`))),
    el('div', { class: 'portada' }, x.imagen ? el('img', { src: x.imagen, alt: '', draggable: 'false' }) : el('span', {}, t.icono)),
    el('div', { class: 'texto' }, el('h2', {}, x.titulo), el('p', {}, x.resumen),
      el('a', { href: x.enlace, target: '_blank', rel: 'noopener noreferrer' }, 'Leer en la fuente ↗')));
}

function deslizable(nodo, item) {
  let x0 = null, dx = 0;
  const soltar = () => { x0 = null; dx = 0; nodo.style.transform = ''; nodo.classList.remove('si', 'no'); };
  nodo.addEventListener('pointerdown', (e) => { if (e.isPrimary && !e.target.closest('a')) x0 = e.clientX; });
  nodo.addEventListener('pointermove', (e) => {
    if (x0 === null || !e.isPrimary) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) > 8) nodo.setPointerCapture(e.pointerId);
    nodo.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
    nodo.classList.toggle('si', dx > 40);
    nodo.classList.toggle('no', dx < -40);
  });
  nodo.addEventListener('pointerup', () => (Math.abs(dx) > 100 ? decidir(item, dx > 0) : soltar()));
  nodo.addEventListener('pointercancel', soltar);
  return nodo;
}

function pintar() {
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('activo', b.dataset.ir === pantalla);
  if (pantalla === 'ajustes') return preguntas();
  if (pantalla === 'guardados') {
    return vista.replaceChildren(...(gustados.length ? gustados.map(publicacion) : [el('p', { class: 'estado' }, 'Aún no marcas nada. Desliza a la derecha lo que te guste.')]));
  }
  const ids = [...new Set(cola.flatMap((x) => x.temas))];
  if (filtro && !ids.includes(filtro)) filtro = null;
  const item = cola.find((x) => !filtro || x.temas.includes(filtro));
  vista.replaceChildren(
    el('div', { class: 'historias' }, ...ids.map((id) =>
      el('button', { 'aria-pressed': filtro === id, onclick: () => { filtro = filtro === id ? null : id; pintar(); } },
        el('span', { class: 'anillo' }, el('span', {}, tema(id).icono)), el('small', {}, tema(id).nombre)))),
    ...(aviso ? [el('p', { class: 'aviso' }, aviso)] : []),
    ...(item
      ? [deslizable(publicacion(item), item), el('div', { class: 'botones' },
          el('button', { class: 'rechazar', 'aria-label': 'No me gusta', onclick: () => decidir(item, false) }, '✕'),
          el('button', { class: 'gustar', 'aria-label': 'Me gusta', onclick: () => decidir(item, true) }, '♥'))]
      : [el('p', { class: 'estado' }, 'No hay más novedades por ahora. Puedes sumar temas o idiomas en Ajustes.')]),
  );
}

document.querySelector('nav').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !perfil) return;
  pantalla = b.dataset.ir;
  document.body.classList.remove('inicio-app');
  pintar();
});
document.querySelector('#recargar').addEventListener('click', () => { if (perfil) { pantalla = 'inicio'; cargar(); } });
document.addEventListener('keydown', (e) => {
  if (pantalla !== 'inicio' || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  vista.querySelector(e.key === 'ArrowRight' ? '.gustar' : '.rechazar')?.click();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
perfil ? cargar() : preguntas();
