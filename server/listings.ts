import type { Db } from './store.ts'
import { ApiError, amount, bad, oneOf, text } from './errors.ts'
import { ACCESSORIES, DELIVERY, levelOf, type Delivery } from './kinds.ts'
import { getRates } from './rates.ts'
import { valueOf } from './values.ts'
import { platformById, platforms } from './platforms.ts'
import { ftsQuery, normalize, searchable } from './text.ts'

type HasPhoto = (name: string) => boolean
export const CONDITIONS = ['nuevo', 'como_nuevo', 'bueno', 'con_detalles', 'para_reparar'] as const
export const COMPLETENESS = {
  game: ['sellado', 'completo', 'sin_manual', 'solo_juego'],
  console: ['sellado', 'completo', 'sin_caja', 'solo_consola'],
  accessory: ['sellado', 'completo', 'sin_caja'],
} as const

/** Familias de la pantalla de inicio. */
const family = (f: string) => platforms.filter(p => f === 'retro' ? p.year < 2001 : p.maker.toLowerCase() === f).map(p => p.id)
export function searchGames(db: Db, q: string, platform: string, limit: number, offset: number) {
  const args: (string | number)[] = []
  const f = q ? ftsQuery(q) : null
  if (q && !f) return []
  let sql = 'SELECT g.id, g.platform, g.title, g.year FROM '
  if (f) { sql += 'games_fts x JOIN games g ON g.rowid = x.rowid WHERE games_fts MATCH ?'; args.push(f.match) } else sql += 'games g WHERE 1'
  if (platform) { sql += ' AND g.platform = ?'; args.push(platform) }
  sql += ' ORDER BY '
  if (f) { sql += '(g.norm = ?) DESC, g.pop * (CASE WHEN substr(g.norm, 1, ?) = ? THEN 4 ELSE 1 END) DESC, '; args.push(f.exact, f.exact.length, f.exact) }
  sql += 'g.pop DESC, length(g.norm), g.title LIMIT ? OFFSET ?'
  return db.all(sql, ...args, limit, offset)
}

const COLS = `l.id, l.user_id, l.kind, l.platform, l.game_id, l.title, l.condition, l.completeness, l.description, l.wants,
  l.accepts_trade, l.accepts_money, l.price, l.plan, l.delivery, l.photos, l.status, l.created_at, l.updated_at, g.year,
  (SELECT file FROM game_covers c WHERE c.game_id = l.game_id) AS cover,
  u.name AS user_name, u.region, u.comuna, u.premium_until > unixepoch() * 1000 AS premium`
const FROM = 'FROM listings l JOIN users u ON u.id = l.user_id LEFT JOIN games g ON g.id = l.game_id'
/** Cuándo la publicación `l` es lo que pide el deseo `w`. */
export const fits = (l: string) => `w.kind = ${l}.kind AND w.platform = ${l}.platform AND CASE
  WHEN w.game_id IS NOT NULL THEN w.game_id = ${l}.game_id
  WHEN w.kind = 'accessory' AND w.rare = 0 THEN ${l}.title = w.detail OR ${l}.title LIKE w.detail || ' · %'
  WHEN w.norm <> '' THEN instr(' ' || ${l}.norm, ' ' || w.norm) > 0
  ELSE w.kind = 'console' END`
const matches = (me: number) => `,
  EXISTS (SELECT 1 FROM wishes w WHERE w.user_id = ${me} AND ${fits('l')}) AS i_want,
  (SELECT m.title FROM listings m JOIN wishes w ON w.user_id = l.user_id AND ${fits('m')}
     WHERE m.user_id = ${me} AND l.user_id <> ${me} AND m.status = 'active' LIMIT 1) AS they_want`

export const shape = (r: any) => ({
  ...r, premium: !!r.premium, photos: JSON.parse(r.photos), accepts_trade: !!r.accepts_trade, accepts_money: !!r.accepts_money,
  i_want: !!r.i_want, they_want: r.they_want ?? null,
})
export type Filters = { q?: string; platform?: string; family?: string; featured?: boolean; kind?: string; region?: string; accepts?: string; match?: boolean; user?: number; before?: number; limit?: number }

export function findListings(db: Db, me: number | null, f: Filters) {
  const where = [f.user && f.user === me ? `l.status IN ('active','paused','reserved')` : `l.status = 'active' AND u.state = 'activo'`]
  const args: (string | number)[] = []
  const eq = (sql: string, v: string | number) => { where.push(sql); args.push(v) }
  if (f.user) eq('l.user_id = ?', f.user)
  if (f.platform) eq('l.platform = ?', f.platform)
  if (f.kind) eq('l.kind = ?', f.kind)
  if (f.featured) { const ids = getRates(db).levels.filter(l => l.turns).map(l => l.id); where.push(`(l.plan IN (${ids.map(() => '?')}) OR u.premium_until > ?)`); args.push(...ids, Date.now()) }
  if (['sony', 'microsoft', 'nintendo', 'retro'].includes(f.family ?? '')) { const ids = family(f.family!); where.push(`l.platform IN (${ids.map(() => '?')})`); args.push(...ids) }
  if (f.region) eq('u.region = ?', f.region)
  if (f.accepts === 'trade') where.push('l.accepts_trade = 1')
  if (f.accepts === 'money') where.push('l.accepts_money = 1')
  if (f.before) eq('l.id < ?', f.before)
  if (f.q) for (const w of (ftsQuery(f.q)?.exact ?? '').split(' ').filter(Boolean)) eq(`instr(' ' || l.norm, ' ' || ?) > 0`, w)
  const uid = me ?? 0
  let sql = `SELECT ${COLS} ${matches(uid)} ${FROM} WHERE ${where.join(' AND ')}`
  if (f.match) sql = `SELECT * FROM (${sql}) WHERE user_id <> ${uid} AND (i_want OR they_want IS NOT NULL)`
  return db.all(`${sql} ORDER BY ${f.match ? '' : 'l.'}id DESC LIMIT ?`, ...args, f.limit ?? 24).map(shape)
}
export function getListing(db: Db, me: number | null, id: number) {
  const r = db.get(`SELECT ${COLS} ${matches(me ?? 0)} ${FROM} WHERE l.id = ?`, id)
  const hidden = r && r.user_id !== me && db.get('SELECT state FROM users WHERE id = ?', r.user_id)!.state === 'baja'
  if (!r || r.status === 'removed' || hidden) throw new ApiError(404, 'Esta publicación ya no existe')
  // El valor de mercado se muestra cuando hay con qué compararlo, no cuando solo existe lo que pide su dueño.
  const market = valueOf(db, r as any)
  return { ...shape(r), market: market.source === 'declarado' ? null : market }
}

function parse(db: Db, b: Record<string, unknown>, hasPhoto: HasPhoto) {
  const kind = oneOf(b, 'kind', 'qué publicas', ['game', 'console', 'accessory'])
  const platform = platformById.get(String(b.platform))
  if (!platform) throw bad('Elige una consola del catálogo')
  let title: string, gameId: string | null = null
  if (kind === 'game') {
    if (b.game_id) {
      const g = db.get('SELECT id, title FROM games WHERE id = ? AND platform = ?', String(b.game_id), platform.id)
      if (!g) throw bad('Ese juego no existe para esa consola')
      gameId = g.id; title = g.title
    } else title = text(b, 'title', 'nombre del juego', 120, 2)
  } else if (kind === 'accessory') {
    const type = oneOf(b, 'category', 'tipo de accesorio', ACCESSORIES), detail = text(b, 'title', 'nombre del accesorio', 60)
    title = detail ? `${type} · ${detail}` : type
  } else {
    const model = text(b, 'title', 'modelo', 60)
    title = model ? `${platform.name} · ${model}` : platform.name
  }
  const trade = b.accepts_trade === true, money = b.accepts_money === true
  if (!trade && !money) throw bad('Indica si aceptas cambios, dinero o ambos')
  const photos = b.photos ?? []
  if (!Array.isArray(photos) || photos.length > 6 ||
    !photos.every(p => typeof p === 'string' && /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(p) && hasPhoto(p))) throw bad('Fotos inválidas (máximo 6)')
  return {
    kind, platform: platform.id, game_id: gameId, title, norm: `${searchable(title)} ${normalize(platform.name)} ${normalize(platform.short)}`,
    condition: oneOf(b, 'condition', 'estado', CONDITIONS),
    completeness: oneOf(b, 'completeness', 'qué incluye', COMPLETENESS[kind] as readonly string[]),
    description: text(b, 'description', 'Descripción', 1500), wants: text(b, 'wants', 'Qué buscas', 500),
    accepts_trade: +trade, accepts_money: +money,
    plan: b.plan == null ? 'snake' : oneOf(b, 'plan', 'nivel de publicación', getRates(db).levels.map(l => l.id)),
    delivery: b.delivery == null ? 'vendedor' : oneOf(b, 'delivery', 'quién se hace cargo de la entrega', Object.keys(DELIVERY) as Delivery[]),
    // Todas las publicaciones declaran su valor: es el precio de venta y la base de la comisión de intercambio.
    price: amount(b.price ?? 0, 'Valor') || (() => { throw bad('Indica un precio de referencia: se usa para calcular la comisión') })(), photos: JSON.stringify(photos),
  }
}
export function createListing(db: Db, me: number, b: Record<string, unknown>, hasPhoto: HasPhoto) {
  const v = parse(db, b, hasPhoto), now = Date.now(), keys = Object.keys(v)
  return db.insert(`INSERT INTO listings (user_id, created_at, updated_at, ${keys}) VALUES (?,?,?,${keys.map(() => '?')})`, me, now, now, ...Object.values(v))
}
function mine(db: Db, me: number, id: number) {
  const l = db.get('SELECT user_id, status FROM listings WHERE id = ?', id)
  if (!l || l.status === 'removed') throw new ApiError(404, 'Esta publicación ya no existe')
  if (l.user_id !== me) throw new ApiError(403, 'Esta publicación no es tuya')
  if (l.status === 'reserved') throw new ApiError(409, 'Está reservada en un trato aceptado. Cancela el trato para modificarla.')
  if (l.status === 'traded') throw new ApiError(409, 'Esta publicación ya se intercambió')
}
export function updateListing(db: Db, me: number, id: number, b: Record<string, unknown>, hasPhoto: HasPhoto) {
  mine(db, me, id)
  const v = parse(db, b, hasPhoto), rates = getRates(db), had = levelOf(rates, db.get('SELECT plan FROM listings WHERE id = ?', id)!.plan)
  // Quien ya apareció destacado no puede bajar de nivel para evitar la comisión.
  if (levelOf(rates, v.plan).extra < had.extra) throw new ApiError(409, `No puedes bajar de nivel una publicación ${had.name}`)
  db.run(`UPDATE listings SET updated_at = ?, ${Object.keys(v).map(k => `${k} = ?`)} WHERE id = ?`, Date.now(), ...Object.values(v), id)
}
export function setListingStatus(db: Db, me: number, id: number, status: 'active' | 'paused' | 'removed') {
  mine(db, me, id)
  db.run('UPDATE listings SET status = ? WHERE id = ?', status, id)
}
