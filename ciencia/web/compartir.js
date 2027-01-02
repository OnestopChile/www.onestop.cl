// Compartir fuera de la app y entre usuarios.
const mensaje = (x) => `${x.titulo} (${x.fuente})`;

export const enlaces = (x) => ({
  whatsapp: `https://wa.me/?text=${encodeURIComponent(`${mensaje(x)}\n${x.enlace}`)}`,
  correo: `mailto:?subject=${encodeURIComponent(x.titulo)}&body=${encodeURIComponent(`${mensaje(x)}\n\n${x.enlace}`)}`,
});

// Instagram y TikTok no aceptan enlaces desde una web: se les entrega una imagen vertical.
export function imagen(x) {
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
  const g = c.getContext('2d');
  const fondo = g.createLinearGradient(0, 1920, 1080, 0);
  fondo.addColorStop(0, '#1d2671');
  fondo.addColorStop(1, '#c33764');
  g.fillStyle = fondo;
  g.fillRect(0, 0, 1080, 1920);
  g.fillStyle = '#fff';
  const escribir = (texto, y, letra, alto, maximo) => {
    g.font = letra;
    const lineas = [''];
    for (const p of texto.split(' ')) {
      const prueba = `${lineas.at(-1)} ${p}`.trim();
      if (g.measureText(prueba).width <= 900 || !lineas.at(-1)) lineas[lineas.length - 1] = prueba;
      else lineas.push(p);
    }
    if (lineas.length > maximo) lineas.splice(maximo - 1, Infinity, `${lineas[maximo - 1]}…`);
    for (const l of lineas) g.fillText(l, 90, (y += alto), 900);
    return y;
  };
  let y = escribir('Hallazgo', 130, 'italic bold 70px Georgia, serif', 80, 1);
  y = escribir(x.titulo, y + 120, 'bold 68px system-ui, sans-serif', 86, 8);
  if (x.resumen) escribir(x.resumen, y + 50, '40px system-ui, sans-serif', 56, 9);
  escribir(`${x.fuente} · ${x.fecha}`, 1710, 'bold 38px system-ui, sans-serif', 50, 2);
  return new Promise((listo, fallo) => c.toBlob((b) => (b ? listo(new File([b], 'hallazgo.png', { type: 'image/png' })) : fallo(new Error())), 'image/png'));
}
