// Reglas del negocio compartidas entre el servidor y la app.
export const ACCESSORIES = ['Control', 'Audífonos', 'Memoria', 'Cargador o cable', 'Base o soporte', 'Cámara o sensor', 'Volante', 'Otro accesorio']
/** Días para informar un problema antes de que el trato se cierre solo y se libere el pago. */
export const RELEASE_DAYS = 7

/** `extra`: puntos que suma a la comisión de venta. `turns`: veces que aparece en cada vuelta del carrusel. */
export type Level = { id: string; name: string; extra: number; turns: number }
/** `sale`: % sobre el dinero recibido. `swap`: % que paga cada parte de un intercambio sobre el valor de lo que recibe. */
export type Rates = { sale: number; swap: number; levels: Level[] }
export const DEFAULT_RATES: Rates = {
  sale: 10, swap: 2.5,
  levels: [{ id: 'snake', name: 'Snake', extra: 0, turns: 0 }, { id: 'tetris', name: 'Tetris', extra: 5, turns: 1 }, { id: 'kratos', name: 'Kratos', extra: 10, turns: 3 }],
}
export const levelOf = (r: Rates, id: string) => r.levels.find(l => l.id === id) ?? r.levels[0]
export const levelDetail = (l: Level) => !l.turns ? 'Aparece en las listas y el buscador.'
  : l.turns === 1 ? 'Además aparece en los carruseles del inicio.' : `Premium: aparece ${l.turns} veces por vuelta en los carruseles del inicio.`
export const feeOf = (amount: number, rate: number) => Math.round(amount * rate / 100)

/** Quién se hace cargo de la entrega; lo elige quien publica. */
export const DELIVERY = {
  vendedor: { name: 'Yo envío', own: 'Pago el envío y respondo hasta que llegue.', other: 'paga el envío y responde hasta que llegue.' },
  comprador: { name: 'Lo gestiona quien recibe', own: 'Paga el envío o retiro y responde desde que lo entrego al transportista.', other: 'entrega al transportista; tú pagas el envío y respondes desde ese momento.' },
  persona: { name: 'Solo en persona', own: 'Se entrega en mano; quien recibe lo revisa ahí.', other: 'entrega solo en persona: revísalo antes de dar tu conformidad.' },
} as const
export type Delivery = keyof typeof DELIVERY
