// Datos de ejemplo para probar en local. Clave de todas las cuentas: demo1234
import { hashPassword } from '../server/auth.ts'
import { openDb } from '../server/db.ts'
import { createListing, searchGames } from '../server/listings.ts'
import { counter, createTrade } from '../server/trades.ts'

if (process.env.NODE_ENV === 'production') { console.error('Solo para desarrollo'); process.exit(1) }
const dir = process.env.DATA_DIR ?? 'var'
const db = openDb(`${dir}/permuta.db`, 'data/catalog.tsv.gz')
if (db.get('SELECT 1 FROM users')) { console.error(`${dir}/permuta.db ya tiene usuarios. Usa otro DATA_DIR para la demo.`); process.exit(1) }
const pw = await hashPassword('demo1234')
const user = (name: string, region: string, comuna: string, bio: string) =>
  db.insert('INSERT INTO users (email, password, name, region, comuna, bio, created_at) VALUES (?,?,?,?,?,?,?)', `${name.toLowerCase()}@demo.cl`, pw, name, region, comuna, bio, Date.now())
const game = (platform: string, q: string) => { const g = searchGames(db, q, platform, 1, 0)[0]; if (!g) throw new Error(`Falta en el catálogo: ${platform} ${q}`); return g.id as string }
const put = (u: number, platform: string, q: string, price: number | null, o: object = {}) => createListing(db, u, {
  kind: 'game', platform, game_id: game(platform, q), condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: price !== null, price, ...o }, dir)
const hw = (u: number, platform: string, title: string, price: number, o: object = {}) => createListing(db, u, {
  kind: 'console', platform, title, condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price, ...o }, dir)
const wish = (u: number, platform: string, q?: string) => db.run('INSERT INTO wishes (user_id, kind, platform, game_id, created_at) VALUES (?,?,?,?,?)', u, q ? 'game' : 'console', platform, q ? game(platform, q) : null, Date.now())

const cata = user('Cata', 'Metropolitana', 'Ñuñoa', 'RPG japoneses, todo Zelda y las aventuras con buena historia. Los deportivos no son lo mío.')
const nico = user('Nico', 'Valparaíso', 'Viña del Mar', 'Colecciono PS1 y PS2. También juego shooters en PS5.')
const javi = user('Javi', 'Biobío', 'Concepción', 'Retro de Nintendo y Sega. Prefiero cambiar antes que vender.')

hw(nico, 'ps2', 'Slim', 65000, { completeness: 'sin_caja', description: 'Lee perfecto. Incluye dos controles y memory card.' })
put(cata, 'ps5', 'persona 5 royal', 28000)
put(javi, 'genesis', 'sonic the hedgehog 2', null, { completeness: 'solo_juego', wants: 'Juegos de SNES o de Game Boy.' })
put(nico, 'ps1', 'crash bandicoot', 35000, { condition: 'con_detalles' })
put(cata, 'switch', 'super mario odyssey', 30000, { completeness: 'sin_manual' })
put(javi, 'n64', 'zelda ocarina of time', 55000, { completeness: 'solo_juego', wants: 'Algún Metroid o Castlevania.' })
hw(javi, 'gba', 'SP AGS-101', 90000, { condition: 'como_nuevo', completeness: 'sin_caja' })
put(nico, 'ps5', 'god of war ragnarok', 27000)
const silent = put(nico, 'ps2', 'silent hill 2', 60000, { description: 'Edición americana. El disco tiene un rayón leve que no afecta.', wants: 'Algún Zelda de Switch o RPG para PS5.' })
const totk = put(cata, 'switch', 'zelda tears of the kingdom', 35000, { condition: 'como_nuevo', wants: 'Survival horror de PS2 o RPG de PS5.' })
const gow = put(nico, 'ps2', 'god of war', 18000)
wish(cata, 'ps2', 'silent hill 2'); wish(cata, 'n64', 'zelda ocarina of time'); wish(cata, 'ps2')
wish(nico, 'switch', 'zelda tears of the kingdom'); wish(nico, 'ps5', 'elden ring'); wish(javi, 'snes', 'super metroid'); wish(javi, 'gamecube')
const t = createTrade(db, cata, { listing_id: silent, items: [silent, totk], message: 'Hola, te cambio el Tears of the Kingdom, está impecable.' })
counter(db, nico, t, { proposal_id: db.get('SELECT max(id) AS id FROM proposals WHERE trade_id = ?', t)!.id, items: [silent, totk, gow], cash: 15000, cash_from: 'them', message: 'Me tinca. ¿Y si sumas 15 lucas y te agrego el God of War?' })
console.log('Listo. Entra con cata@demo.cl, nico@demo.cl o javi@demo.cl (clave demo1234)')
