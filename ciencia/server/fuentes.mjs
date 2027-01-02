// Solo entran fuentes de esta lista (organismos, agencias y medios reconocidos) y revistas
// con revisión por pares. `publicidad: true` = su sitio muestra anuncios: solo se consulta
// si la persona lo permite.
export const NOTICIAS = [
  { nombre: 'NASA', idioma: 'en', temas: ['espacio'], publicidad: false, url: 'https://www.nasa.gov/feed/' },
  { nombre: 'ESA', idioma: 'en', temas: ['espacio'], publicidad: false, url: 'https://www.esa.int/rssfeed/Our_Activities/Space_Science' },
  { nombre: 'ESO', idioma: 'en', temas: ['espacio'], publicidad: false, url: 'https://www.eso.org/public/news/feed/' },
  { nombre: 'ESO en español', idioma: 'es', temas: ['espacio'], publicidad: false, url: 'https://www.eso.org/public/spain/news/feed/' },
  { nombre: 'CERN', idioma: 'en', temas: ['fisica'], publicidad: false, url: 'https://home.cern/api/news/news/feed.rss' },
  { nombre: 'NIH', idioma: 'en', temas: ['medicina', 'biologia', 'neurociencia'], publicidad: false, url: 'https://www.nih.gov/news-releases/feed.xml' },
  { nombre: 'MIT News', idioma: 'en', temas: [], publicidad: false, url: 'https://news.mit.edu/rss/research' },
  { nombre: 'Agencia SINC', idioma: 'es', temas: [], publicidad: false, url: 'https://www.agenciasinc.es/rss' },
  { nombre: 'Nature', idioma: 'en', temas: [], publicidad: true, url: 'https://www.nature.com/nature.rss' },
  { nombre: 'Phys.org', idioma: 'en', temas: [], publicidad: true, url: 'https://phys.org/rss-feed/' },
  { nombre: 'ScienceDaily', idioma: 'en', temas: [], publicidad: true, url: 'https://www.sciencedaily.com/rss/top/science.xml' },
];
