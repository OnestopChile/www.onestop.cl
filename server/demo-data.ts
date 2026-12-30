import { keyOf, setPrice } from './values.ts'
// Datos de ejemplo. Los usan `npm run seed:demo` y la app de demostración.
import { createListing, searchGames } from './listings.ts'
import type { Db } from './store.ts'
import { counter, createTrade } from './trades.ts'

export function seedDemo(db: Db, pw: string) {
  let n = 0
  const user = (name: string, region: string, comuna: string, bio: string) =>
    db.insert('INSERT INTO users (email, password, name, phone, region, comuna, bio, created_at) VALUES (?,?,?,?,?,?,?,?)', `${name.toLowerCase()}@demo.cl`, pw, name, `+5690000000${++n}`, region, comuna, bio, Date.now())
  const game = (platform: string, q: string) => { const g = searchGames(db, q, platform, 1, 0)[0]; if (!g) throw new Error(`Falta en el catálogo: ${platform} ${q}`); return g.id as string }
  const put = (u: number, platform: string, q: string, price: number | null, o: object = {}) => createListing(db, u, {
    kind: 'game', platform, game_id: game(platform, q), condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: price !== null, price: price ?? 9000, ...o }, () => false)
  const hw = (u: number, platform: string, title: string, price: number, o: object = {}) => createListing(db, u, {
    kind: 'console', platform, title, condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price, ...o }, () => false)
  const acc = (u: number, platform: string, category: string, title: string, price: number, o: object = {}) => createListing(db, u, {
    kind: 'accessory', platform, category, title, condition: 'bueno', completeness: 'sin_caja', accepts_trade: true, accepts_money: true, price, ...o }, () => false)
  const wish = (u: number, platform: string, q?: string) => db.run('INSERT INTO wishes (user_id, kind, platform, game_id, created_at) VALUES (?,?,?,?,?)', u, q ? 'game' : 'console', platform, q ? game(platform, q) : null, Date.now())

  const cata = user('Cata', 'Metropolitana', 'Ñuñoa', 'RPG japoneses, todo Zelda y las aventuras con buena historia. Los deportivos no son lo mío.')
  const nico = user('Nico', 'Valparaíso', 'Viña del Mar', 'Colecciono PS1 y PS2. También juego shooters en PS5.')
  const javi = user('Javi', 'Biobío', 'Concepción', 'Retro de Nintendo y Sega. Prefiero cambiar antes que vender.')

  hw(nico, 'ps2', 'Slim', 65000, { plan: 'tetris', completeness: 'sin_caja', description: 'Lee perfecto. Incluye dos controles y memory card.' })
  put(cata, 'ps5', 'persona 5 royal', 28000, { plan: 'tetris' })
  put(javi, 'genesis', 'sonic the hedgehog 2', null, { completeness: 'solo_juego', wants: 'Juegos de SNES o de Game Boy.' })
  put(nico, 'ps1', 'crash bandicoot', 35000, { condition: 'con_detalles' })
  put(cata, 'switch', 'super mario odyssey', 30000, { completeness: 'sin_manual' })
  put(javi, 'n64', 'zelda ocarina of time', 55000, { completeness: 'solo_juego', wants: 'Algún Metroid o Castlevania.' })
  hw(javi, 'gba', 'SP AGS-101', 90000, { plan: 'kratos', delivery: 'persona', condition: 'como_nuevo', completeness: 'sin_caja' })
  put(nico, 'ps5', 'god of war ragnarok', 27000, { plan: 'tetris' })
  put(javi, 'xbox360', 'halo 3', 12000)
  acc(javi, 'switch', 'Control', 'Pro Controller', 40000, { plan: 'tetris' })
  acc(nico, 'ps5', 'Audífonos', 'Pulse 3D', 45000, { plan: 'kratos' })
  acc(cata, 'ps2', 'Memoria', 'Memory card 8 MB', 8000, { plan: 'tetris' })
  const silent = put(nico, 'ps2', 'silent hill 2', 60000, { plan: 'kratos', description: 'Edición americana. El disco tiene un rayón leve que no afecta.', wants: 'Algún Zelda de Switch o RPG para PS5.' })
  const totk = put(cata, 'switch', 'zelda tears of the kingdom', 35000, { plan: 'tetris', condition: 'como_nuevo', wants: 'Survival horror de PS2 o RPG de PS5.' })
  const gow = put(nico, 'ps2', 'god of war', 18000)
  // Precios inventados para la demostración: se muestran como “de ejemplo”.
  for (const [id, value] of [[silent, 52000], [totk, 38000], [gow, 14000]] as const) setPrice(db, keyOf(db.get('SELECT kind, platform, game_id, title FROM listings WHERE id = ?', id) as any), value, 'ejemplo')
  db.run(`INSERT INTO wishes (user_id, kind, platform, detail, norm, rare, created_at) VALUES (?, 'game', 'snes', 'Chrono Trigger', 'chrono trigger', 1, ?)`, javi, Date.now())
  wish(cata, 'ps2', 'silent hill 2'); wish(cata, 'n64', 'zelda ocarina of time'); wish(cata, 'ps2')
  wish(nico, 'switch', 'zelda tears of the kingdom'); wish(nico, 'ps5', 'elden ring'); wish(javi, 'snes', 'super metroid'); wish(javi, 'gamecube')
  // Cuenta de administración de la demostración (la cuarta).
  db.run('UPDATE users SET admin = 1 WHERE id = ?', user('Admin', 'Metropolitana', 'Santiago', ''))
  const t = createTrade(db, cata, { listing_id: silent, items: [silent, totk], message: 'Hola, te cambio el Tears of the Kingdom, está impecable.' })
  counter(db, nico, t, { proposal_id: db.get('SELECT max(id) AS id FROM proposals WHERE trade_id = ?', t)!.id, items: [silent, totk, gow], cash: 15000, cash_from: 'them', message: 'Me tinca. ¿Y si sumas 15 lucas y te agrego el God of War?' })
}
