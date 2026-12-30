export class ApiError extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 429 | 503
  extra: Record<string, unknown>
  constructor(status: ApiError['status'], message: string, extra: Record<string, unknown> = {}) {
    super(message); this.status = status; this.extra = extra
  }
}
export const bad = (m: string) => new ApiError(400, m)

type Body = Record<string, unknown>
export function text(b: Body, key: string, label: string, max: number, min = 0): string {
  const v = b[key] ?? ''
  if (typeof v !== 'string') throw bad(`${label}: dato inválido`)
  const s = v.trim()
  if (s.length < min) throw bad(min === 1 ? `Falta completar: ${label}` : `${label}: mínimo ${min} caracteres`)
  if (s.length > max) throw bad(`${label}: máximo ${max} caracteres`)
  return s
}
export function oneOf<T extends string>(b: Body, key: string, label: string, options: readonly T[]): T {
  if (!options.includes(b[key] as T)) throw bad(`Elige una opción en: ${label}`)
  return b[key] as T
}
export const MAX_CASH = 20_000_000
export function amount(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_CASH) throw bad(`${label}: monto inválido`)
  return v
}
export function idList(v: unknown): number[] {
  if (!Array.isArray(v) || v.length > 40 || !v.every(x => Number.isInteger(x) && x > 0)) throw bad('Lista de publicaciones inválida')
  return [...new Set(v as number[])]
}
