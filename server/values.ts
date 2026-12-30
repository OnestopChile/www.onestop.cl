// Valor de mercado de cada producto. Lo decide, en este orden: el precio de referencia (puesto por administración o traído
// de un servicio de precios), las ventas hechas en Gms4All, lo que piden otras personas y, si no hay nada, lo que declaró su dueño.
import type { Db } from './store.ts'
import { normalize, searchable } from './text.ts'
import { platformById } from './platforms.ts'

export type Source = 'admin' | 'ejemplo' | 'pricecharting' | 'ventas' | 'publicaciones' | 'declarado'
export type Value = { value: number; source: Source }
type Item = { id?: number; user_id: number; kind: string; platform: string; game_id: string | null; title: string; completeness: string; price: number | null }

export const keyOf = (l: Pick<Item, 'kind' | 'platform' | 'game_id' | 'title'>) => `${l.kind}|${l.platform}|${l.game_id ?? normalize(l.title)}`
/** Suelto, completo y sellado no valen lo mismo. */
const grade = (c: string) => c === 'sellado' ? 'sellado' : c === 'completo' ? 'completo' : 'suelto'
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) }

export function valueOf(db: Db, l: Item): Value {
  const key = keyOf(l), ref = db.get('SELECT value, source FROM market_prices WHERE key = ?', key)
    ?? db.get('SELECT value, source FROM market_prices WHERE key = ?', `${key}|${grade(l.completeness)}`)
  if (ref) return { value: ref.value, source: ref.source }
  // Hacen falta 3 personas distintas, sin contar a quien es dueño: así nadie fija su propio precio.
  for (const [status, source] of [['traded', 'ventas'], ['active', 'publicaciones']] as const) {
    const same = db.all<Item>(`SELECT user_id, kind, platform, game_id, title, completeness, price FROM listings WHERE status = ? AND kind = ? AND platform = ? AND user_id <> ? AND price > 0`, status, l.kind, l.platform, l.user_id)
      .filter(x => keyOf(x) === key && grade(x.completeness) === grade(l.completeness))
    const byUser = new Map(same.map(x => [x.user_id, x.price!]))
    if (byUser.size >= 3) return { value: median([...byUser.values()]), source }
  }
  return { value: l.price ?? 0, source: 'declarado' }
}

/** Productos publicados con su valor actual, para revisarlos en el panel. */
export function priceList(db: Db) {
  const seen = new Map<string, { key: string; label: string; platform: string; declared: number; value: number; source: Source }>()
  for (const l of db.all<Item>(`SELECT user_id, kind, platform, game_id, title, completeness, price FROM listings WHERE status IN ('active','reserved') ORDER BY id DESC LIMIT 300`)) {
    const key = keyOf(l)
    if (!seen.has(key)) seen.set(key, { key, label: l.title, platform: platformById.get(l.platform)?.short ?? l.platform, declared: l.price ?? 0, ...valueOf(db, l) })
  }
  return [...seen.values()]
}
export const setPrice = (db: Db, key: string, value: number, source: Source = 'admin') =>
  db.run('INSERT OR REPLACE INTO market_prices (key, value, source, updated_at) VALUES (?,?,?,?)', key, value, source, Date.now())
export const clearPrice = (db: Db, key: string) => db.run('DELETE FROM market_prices WHERE key = ?', key)

const GRADES = { suelto: 'loose-price', completo: 'cib-price', sellado: 'new-price' } as const
/**
 * Trae precios de PriceCharting (mercado de EE. UU., en centavos de dólar) para lo publicado que no tiene uno de la última semana.
 * Solo acepta el resultado si el nombre coincide: un juego equivocado daría una comisión equivocada.
 */
export async function refreshPrices(db: Db, token: string, usdClp: number, send: typeof fetch = fetch, now = Date.now()) {
  const todo = new Map<string, Item>()
  for (const l of db.all<Item>(`SELECT user_id, kind, platform, game_id, title, completeness, price FROM listings WHERE status = 'active' AND kind = 'game'`)) {
    const key = `${keyOf(l)}|${grade(l.completeness)}`
    if (todo.size < 20 && !db.get('SELECT 1 FROM market_prices WHERE key = ? AND updated_at > ?', key, now - 7 * 864e5)) todo.set(key, l)
  }
  for (const [key, l] of todo) {
    const q = `${l.title} ${platformById.get(l.platform)?.name ?? ''}`
    const r = await send(`https://www.pricecharting.com/api/product?t=${encodeURIComponent(token)}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10_000) })
    if (!r.ok) throw new Error(`El servicio de precios respondió ${r.status}`)
    const d = await r.json() as Record<string, unknown>, cents = Number(d[GRADES[grade(l.completeness)]])
    if (searchable(String(d['product-name'] ?? '')) === searchable(l.title) && cents > 0) setPrice(db, key, Math.round(cents / 100 * usdClp / 500) * 500, 'pricecharting')
  }
}
