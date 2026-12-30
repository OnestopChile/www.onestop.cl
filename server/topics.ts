// Temas que una persona puede levantar. `money`: si va sobre un trato en curso, el dinero queda retenido.
// `answer`: respuesta inmediata que se muestra antes de escribir.
export type Option = { id: string; name: string; money?: boolean; answer?: string }
export const TOPICS: { id: string; name: string; trade?: boolean; options: Option[] }[] = [
  { id: 'pagos', name: 'Pagos', trade: true, options: [
    { id: 'no_recibido', name: 'No he recibido mi pago', money: true, answer: 'El pago pasa a liberarse con la conformidad de ambas partes, o a los 3 días hábiles de marcado “Lo recibí” si nadie informa un problema, y sale cuando Gmz4All lo aprueba. Revisa en el trato qué falta.' },
    { id: 'cobro', name: 'Me cobraron mal o dos veces', money: true },
    { id: 'devolucion', name: 'Espero una devolución', money: true },
    { id: 'comision', name: 'Duda sobre comisiones', answer: 'Antes de aceptar cada trato ves el detalle: en una venta la comisión se descuenta a quien recibe el dinero; en un intercambio paga una parte cada persona y además deja una garantía que se devuelve.' }] },
  { id: 'envios', name: 'Envíos', trade: true, options: [
    { id: 'no_llega', name: 'No he recibido mi envío', money: true, answer: 'Revisa el número de seguimiento en el trato. Si la empresa no lo muestra entregado, escríbenos: el dinero queda retenido mientras lo vemos.' },
    { id: 'danado', name: 'Llegó dañado o no funciona', money: true },
    { id: 'distinto', name: 'No es lo que me ofrecieron', money: true },
    { id: 'seguimiento', name: 'El seguimiento no sirve', money: true }] },
  { id: 'dudas', name: 'Cómo funciona', options: [
    { id: 'publicar', name: '¿Cómo publico algo?', answer: 'Toca el botón +, elige juego, consola o accesorio, agrega fotos, su valor, quién se hace cargo de la entrega y el nivel.' },
    { id: 'intercambio', name: '¿Cómo funciona un intercambio?', answer: 'Alguien ofrece; puedes aceptar, rechazar o pedir más. Al aceptar se paga lo que corresponda, cada uno entrega y, con las dos conformidades, el trato se cierra.' },
    { id: 'liberacion', name: '¿Cuándo se libera el dinero?', answer: 'Con la conformidad de ambas partes, o a los 3 días hábiles de marcado “Lo recibí” si nadie informa un problema. Antes de salir, Gmz4All lo revisa.' },
    { id: 'niveles', name: '¿Qué son los niveles?', answer: 'Definen cuánto se destaca tu publicación y su comisión. Los ves al publicar.' },
    { id: 'otra', name: 'Otra duda' }] },
  { id: 'cuenta', name: 'Mi cuenta', options: [
    { id: 'datos', name: 'Cambiar mis datos', answer: 'En Perfil → “Mis gustos y datos” puedes cambiar nombre, teléfono, región y comuna.' },
    { id: 'revision', name: 'Mi cuenta está en revisión o dada de baja' },
    { id: 'eliminar', name: 'Quiero eliminar mi cuenta' }] },
  { id: 'reportes', name: 'Reportar', trade: true, options: [
    { id: 'usuario', name: 'A una persona' },
    { id: 'publicacion', name: 'Una publicación falsa o prohibida' }] },
  { id: 'otro', name: 'Otro', options: [{ id: 'sugerencia', name: 'Sugerencia' }, { id: 'error', name: 'Error en la app' }, { id: 'otro', name: 'Otro tema' }] },
]
export const findTopic = (topic: string, option: string) => { const t = TOPICS.find(t => t.id === topic); return { topic: t, option: t?.options.find(o => o.id === option) } }
