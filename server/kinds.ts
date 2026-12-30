export const ACCESSORIES = ['Control', 'Audífonos', 'Memoria', 'Cargador o cable', 'Base o soporte', 'Cámara o sensor', 'Volante', 'Otro accesorio']

// Comisión de Gms4All sobre el dinero de cada trato. La paga quien lo recibe. Cada nivel de publicación puede sumar un extra.
export const BASE_FEE = 10
export const PLANS = {
  snake: { name: 'Snake', extra: 0, detail: 'Gratis. Aparece en las listas y el buscador.' },
  tetris: { name: 'Tetris', extra: 5, detail: 'Además aparece en el carrusel de Novedades del inicio.' },
} as const
export type Plan = keyof typeof PLANS
export const feeRate = (plan: Plan) => BASE_FEE + PLANS[plan].extra
export const feeOf = (amount: number, rate: number) => Math.round(amount * rate / 100)
/** Días para informar un problema antes de que el trato se cierre solo y se libere el pago. */
export const RELEASE_DAYS = 7
