// Guarda la interfaz para que abra sin conexión; las noticias siempre se piden de nuevo.
const CACHE = 'hallazgo-3';
const ARCHIVOS = ['/', '/app.js', '/temas.js', '/gustos.js', '/compartir.js', '/logos.js', '/estilo.css', '/icono.svg', '/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS))));
self.addEventListener('fetch', (e) => {
  if (!ARCHIVOS.includes(new URL(e.request.url).pathname)) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
