// Aprende de cada deslizamiento: lo que gusta sube, lo que no, baja.
const palabras = (t) => [...new Set(t.toLowerCase().match(/\p{L}{5,}/gu) ?? [])].slice(0, 12);
const claves = (x) => [...x.temas.map((t) => `tema:${t}`), `fuente:${x.fuente}`, ...palabras(x.titulo).map((p) => `p:${p}`)];

export function aprender(pesos, item, gusta) {
  const nuevo = { ...pesos };
  for (const k of claves(item)) nuevo[k] = Math.max(-5, Math.min(5, (nuevo[k] ?? 0) + (gusta ? 1 : -1)));
  return nuevo;
}

export function reordenar(items, pesos) {
  const nota = (x) => x.puntos + claves(x).reduce((s, k) => s + (pesos[k] ?? 0), 0) / 2;
  return [...items].sort((a, b) => nota(b) - nota(a));
}
