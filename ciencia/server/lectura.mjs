// Convierte las respuestas de cada fuente en un mismo formato.
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decodificar = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (todo, e) => {
    if (e[0] !== '#') return ENTIDADES[e.toLowerCase()] ?? todo;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : todo;
  });

// Quita todo el HTML (incluye anuncios, rastreadores y scripts incrustados).
export function limpiar(texto = '') {
  return decodificar(String(texto).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const enlaceSeguro = (u) => (/^https?:\/\//i.test(u ?? '') ? u : '');
const dia = (f) => {
  const d = new Date(f);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export function leerRss(xml, fuente) {
  return [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].map(([bloque]) => {
    const campo = (n) => bloque.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`))?.[1] ?? '';
    const enlace = limpiar(campo('link')) || decodificar(bloque.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? '');
    const imagen = bloque.match(/<(?:media:content|media:thumbnail|enclosure)[^>]*url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i)?.[1];
    return {
      id: enlace,
      titulo: limpiar(campo('title')),
      resumen: limpiar(campo('description') || campo('summary')).slice(0, 900),
      enlace: enlaceSeguro(enlace),
      imagen: enlaceSeguro(decodificar(imagen ?? '')),
      fecha: dia(limpiar(campo('pubDate') || campo('dc:date') || campo('published') || campo('updated'))),
      fuente: fuente.nombre,
      idioma: fuente.idioma,
      temas: fuente.temas,
      publicidad: fuente.publicidad,
      tipo: 'noticia',
    };
  });
}

const ISO3 = { eng: 'en', spa: 'es', por: 'pt', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it' };

export function leerEuropePmc(json, tema) {
  return (json?.resultList?.result ?? [])
    .filter((r) => r.source !== 'PPR' && r.journalInfo?.journal?.title)
    .filter((r) => !/retract|preprint/i.test((r.pubTypeList?.pubType ?? []).join(' ')))
    .map((r) => ({
      id: r.doi ? `doi:${r.doi.toLowerCase()}` : `${r.source}:${r.id}`,
      titulo: limpiar(r.title),
      resumen: limpiar(r.abstractText).slice(0, 900),
      enlace: r.doi ? `https://doi.org/${r.doi}` : `https://europepmc.org/article/${r.source}/${r.id}`,
      imagen: '',
      fecha: dia(r.firstPublicationDate),
      fuente: limpiar(r.journalInfo.journal.title),
      idioma: ISO3[r.language] ?? 'en',
      temas: [tema],
      publicidad: false,
      tipo: 'estudio',
    }));
}

export function leerCrossref(json, tema, idioma) {
  return (json?.message?.items ?? [])
    .filter((r) => r.type === 'journal-article' && r['container-title']?.[0] && r.abstract)
    .filter((r) => !(r['updated-by'] ?? []).some((u) => /retract|withdraw/i.test(u.type)))
    .filter((r) => !/retract|withdrawn/i.test(r.title?.[0] ?? ''))
    .map((r) => {
      const [a, m = 1, d = 1] = r.published?.['date-parts']?.[0] ?? [];
      return {
        id: `doi:${r.DOI.toLowerCase()}`,
        titulo: limpiar(r.title?.[0]),
        resumen: limpiar(r.abstract).replace(/^(abstract|resumen)\s*/i, '').slice(0, 900),
        enlace: `https://doi.org/${r.DOI}`,
        imagen: '',
        fecha: a ? dia(Date.UTC(a, m - 1, d)) : '',
        fuente: limpiar(r['container-title'][0]),
        idioma: r.language?.slice(0, 2) ?? idioma,
        temas: [tema],
        publicidad: false,
        tipo: 'estudio',
      };
    });
}
