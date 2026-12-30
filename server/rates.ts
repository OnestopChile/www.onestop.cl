// Porcentajes y niveles vigentes. Los cambia quien administra; los tratos ya aceptados conservan los suyos.
import type { Db } from './store.ts'
import { bad, text } from './errors.ts'
import { DEFAULT_RATES, type Level, type Rates } from './kinds.ts'

export function getRates(db: Db): Rates {
  const row = db.get(`SELECT value FROM meta WHERE key = 'rates'`)
  return row ? JSON.parse(row.value) : DEFAULT_RATES
}
function percent(v: unknown, max: number, label: string) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) throw bad(`${label}: escribe un número entre 0 y ${max}`)
  return Math.round(v * 100) / 100
}
export function setRates(db: Db, b: Record<string, unknown>) {
  const old = getRates(db), list = b.levels
  if (!Array.isArray(list) || !list.length || list.length > 8) throw bad('Debe haber entre 1 y 8 niveles')
  const levels: Level[] = list.map((x, i) => {
    const l = (x ?? {}) as Record<string, unknown>, name = text(l, 'name', 'Nombre del nivel', 20, 2)
    const turns = percent(l.turns, 10, `Apariciones de ${name}`)
    if (!Number.isInteger(turns)) throw bad('Las apariciones son un número entero')
    return { id: old.levels.some(o => o.id === l.id) ? String(l.id) : `nivel${Date.now()}${i}`, name, extra: percent(l.extra, 40, `Extra de ${name}`), turns }
  })
  // Un nivel con publicaciones no puede desaparecer.
  if (old.levels.some(o => !levels.some(l => l.id === o.id)) || new Set(levels.map(l => l.id)).size !== levels.length) throw bad('Los niveles existentes no se pueden quitar')
  const rates: Rates = { sale: percent(b.sale, 50, 'Comisión de venta'), swap: percent(b.swap, 25, 'Comisión de intercambio'), levels }
  db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('rates', ?)`, JSON.stringify(rates))
}
