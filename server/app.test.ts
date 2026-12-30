import { searchable } from './text.ts'
import { importCovers } from './covers.ts'
import { attach } from './store.ts'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from './app.ts'
import { autoRelease, pay, resolveDispute } from './checkout.ts'
import { openDb } from './db.ts'
import { seedDemo } from './demo-data.ts'
import { diskPhotos } from './photos.ts'
import { flush, sendersFrom } from './messages.ts'
import { refreshPrices } from './values.ts'
import { addBusinessDays } from './kinds.ts'
import { listTrades } from './trades.ts'

const dir = mkdtempSync(join(tmpdir(), 'gms4all-'))
const PHOTOS = [`${'a'.repeat(32)}.jpg`, `${'b'.repeat(32)}.jpg`]
const file = join(dir, 'c.tsv')
writeFileSync(file, [
  'ps4:gtav\tps4\tGrand Theft Auto V\t2013\t900', 'ps2:gtavc\tps2\tGrand Theft Auto: Vice City\t2002\t800',
  'n64:zelda\tn64\tThe Legend of Zelda: Ocarina of Time\t1998\t500', 'gba:pkm\tgba\tPokémon: Emerald Version\t2004\t10',
  'snes:ff6\tsnes\tFinal Fantasy VI\t1994\t10', 'snes:mmx\tsnes\tMega Man X\t1993\t10',
].join('\n'))

type Client = (method: string, path: string, body?: unknown) => Promise<{ status: number; data: any }>
async function setup(...names: string[]) {
  const store = diskPhotos(join(dir, 'f'))
  for (const p of PHOTOS) await store.save(p, new Uint8Array([255, 216, 255]))
  const db = openDb(':memory:', file)
  const app = createApp(db, { photos: store, secureCookies: false, testPayments: true })
  const client = (): Client => {
    let cookie = ''
    return async (method, path, body) => {
      const r = await app.request(`http://x${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
      return { status: r.status, data: await r.json() }
    }
  }
  // Casi todas las pruebas miran el flujo sin revisión de pagos; la revisión tiene la suya.
  db.run(`INSERT INTO meta (key, value) VALUES ('settings', '{"review":false}')`)
  const users: Client[] = []
  for (const n of names) {
    const u = client(); users.push(u)
    await signup(u, { email: `${n}@x.cl`, password: 'secreta123', name: n, phone: `9 1234 ${5677 + users.length}` })
  }
  return { db, app, client, users }
}
/** Registro completo: pide el código y lo devuelve. */
async function signup(u: Client, data: object) {
  const r = await u('POST', '/api/register', data)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal((await u('POST', '/api/register/verify', { ticket: r.data.ticket, code: r.data.test_code })).status, 200)
}
const listing = async (u: Client, over = {}) => {
  const r = await u('POST', '/api/listings', { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price: 20000, ...over })
  assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.id as number
}
const status = async (u: Client, id: number) => (await u('GET', `/api/listings/${id}`)).data.status

test('buscador: siglas, numerales, tildes y prefijos', async () => {
  const { client } = await setup(); const c = client()
  const first = async (q: string, p = '') => (await c('GET', `/api/games?q=${encodeURIComponent(q)}&platform=${p}`)).data[0]?.title
  assert.equal(await first('gta 5'), 'Grand Theft Auto V')
  assert.equal(await first('GTA V'), 'Grand Theft Auto V')
  assert.equal(await first('grand theft auto v', 'ps2'), 'Grand Theft Auto: Vice City')
  assert.equal(await first('pokemon esme'), undefined)
  assert.equal(await first('POKÉMON emer'), 'Pokémon: Emerald Version')
  assert.equal(await first('zelda oca'), 'The Legend of Zelda: Ocarina of Time')
  assert.equal(await first('ff6'), undefined)
  assert.equal(await first('final fantasy 6'), 'Final Fantasy VI')
  assert.equal(await first('mega man x'), 'Mega Man X')
  assert.equal(await first('" OR *'), undefined)
  assert.equal(await first('', 'n64'), 'The Legend of Zelda: Ocarina of Time')
})

test('negociación completa: oferta, piden más, aceptan, entregan y califican', async () => {
  const { users: [ana, beto, caro] } = await setup('ana', 'beto', 'caro')
  const zelda = await listing(ana, { platform: 'n64', game_id: 'n64:zelda' })
  const gta = await listing(beto), ff6 = await listing(beto, { platform: 'snes', game_id: 'snes:ff6' })
  const t = (await beto('POST', '/api/trades', { listing_id: zelda, items: [zelda, gta] })).data.id
  assert.equal((await beto('POST', '/api/trades', { listing_id: zelda, items: [zelda, gta] })).data.trade_id, t)
  const other = (await caro('POST', '/api/trades', { listing_id: zelda, items: [zelda], cash: 30000, cash_from: 'me' })).data.id
  assert.equal((await ana('GET', '/api/me')).data.unread, 2)
  assert.equal((await caro('GET', `/api/trades/${t}`)).status, 404)

  const seen = (await ana('GET', `/api/trades/${t}`)).data
  assert.equal(seen.my_turn, true)
  const p1 = seen.proposals[0].id
  assert.equal((await beto('POST', `/api/trades/${t}/accept`, { proposal_id: p1 })).status, 403)
  // Ana pide otro juego y dinero
  const c = await ana('POST', `/api/trades/${t}/counter`, { proposal_id: p1, items: [zelda, gta, ff6], cash: 10000, cash_from: 'them', message: '¿Y el FF6?' })
  assert.equal(c.data.proposals.length, 2)
  assert.equal((await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p1 })).status, 409)
  const p2 = c.data.proposals[1]
  assert.equal(p2.cash_from, (await beto('GET', '/api/me')).data.user.id)
  assert.equal((await beto('POST', `/api/trades/${t}/accept`, { proposal_id: p2.id })).data.status, 'accepted')
  assert.equal(await status(ana, zelda), 'reserved'); assert.equal(await status(beto, ff6), 'reserved')
  // Reservado: no se puede aceptar la otra oferta ni borrar
  const p3 = (await ana('GET', `/api/trades/${other}`)).data.proposals[0].id
  assert.equal((await ana('POST', `/api/trades/${other}/accept`, { proposal_id: p3 })).status, 409)
  assert.equal((await beto('POST', `/api/listings/${gta}/status`, { status: 'removed' })).status, 409)

  assert.equal((await ana('POST', `/api/trades/${t}/rating`, { stars: 5 })).status, 409)
  // Sin pago retenido no se entrega ni se confirma
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'persona' })).status, 409)
  // Beto pone 10.000 y paga además 2,5% del juego que recibe y la garantía; Ana recibe el dinero y su comisión se descuenta
  assert.equal((await beto('POST', `/api/trades/${t}/pay`)).data.money.pay, 15500)
  assert.equal((await ana('POST', `/api/trades/${t}/pay`)).data.money.pay, 5000)
  assert.equal((await ana('POST', `/api/trades/${t}/complete`)).status, 409)
  // Por courier hace falta la dirección del otro
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'chilexpress', photos: PHOTOS, tracking: '123456789' })).status, 409)
  await beto('POST', `/api/trades/${t}/address`, { address: 'Los Robles 123, Ñuñoa' })
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'uber', tracking: 'https://uber.com.malo.cl/x' })).status, 400)
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'chilexpress', photos: PHOTOS.slice(1), tracking: '123456789' })).status, 400)
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'chilexpress', photos: PHOTOS, tracking: '123456789' })).data.shipments[0].photos.length, 2)
  // Con un envío en curso ya no se cancela solo
  assert.equal((await beto('POST', `/api/trades/${t}/close`)).status, 409)
  assert.equal((await beto('POST', `/api/trades/${t}/ship`, { method: 'persona' })).status, 200)
  assert.equal((await ana('POST', `/api/trades/${t}/complete`)).data.money.status, 'held')
  assert.equal((await beto('POST', `/api/trades/${t}/complete`)).data.status, 'completed')
  assert.equal(await status(ana, zelda), 'traded')
  assert.equal((await beto('GET', `/api/trades/${t}`)).data.money.status, 'released')
  const alerts = (await beto('GET', '/api/notifications')).data.map((n: any) => n.title)
  assert.ok(alerts.some((a: string) => a.startsWith('Intercambiaste')), alerts.join())
  assert.ok((await ana('GET', '/api/notifications')).data.some((n: any) => n.title === 'Se liberó tu pago de $8.000'))
  assert.equal((await caro('GET', `/api/trades/${other}`)).data.status, 'cancelled')
  assert.equal((await ana('POST', `/api/trades/${t}/rating`, { stars: 5, comment: 'Todo bien' })).status, 200)
  assert.equal((await beto('GET', '/api/me')).data.user.rating, 5)
})

test('deshacer un trato aceptado libera las publicaciones', async () => {
  const { users: [ana, beto] } = await setup('ana', 'beto')
  const l = await listing(ana)
  const t = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 5000, cash_from: 'me' })).data.id
  const p = (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p })
  assert.equal((await beto('POST', `/api/trades/${t}/close`)).data.status, 'cancelled')
  assert.equal(await status(ana, l), 'active')
})

test('reglas de la oferta', async () => {
  const { users: [ana, beto, caro] } = await setup('ana', 'beto', 'caro')
  const soloCambio = await listing(ana, { accepts_money: false }), soloDinero = await listing(ana, { accepts_trade: false })
  const deBeto = await listing(beto), deCaro = await listing(caro)
  const offer = async (b: object) => (await beto('POST', '/api/trades', b)).status
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio] }), 400)
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio], cash: 1000, cash_from: 'me' }), 400)
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio], cash: 1000, cash_from: 'them' }), 400)
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio, deCaro] }), 400)
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio, deBeto], cash: -5, cash_from: 'me' }), 400)
  assert.equal(await offer({ listing_id: soloDinero, items: [soloDinero, deBeto] }), 400)
  assert.equal(await offer({ listing_id: deBeto, items: [deBeto], cash: 1, cash_from: 'me' }), 400)
  assert.equal(await offer({ listing_id: soloCambio, items: [soloCambio, deBeto], cash: 1000, cash_from: 'me' }), 200)
})

test('si la publicación se edita después de la propuesta, hay que confirmarlo', async () => {
  const { users: [ana, beto] } = await setup('ana', 'beto')
  const a = await listing(ana), b = await listing(beto)
  const t = (await beto('POST', '/api/trades', { listing_id: a, items: [a, b] })).data.id
  const p = (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id
  await new Promise(r => setTimeout(r, 5))
  await beto('PUT', `/api/listings/${b}`, { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'para_reparar', completeness: 'solo_juego', accepts_trade: true, price: 20000 })
  const r = await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p })
  assert.equal(r.status, 409); assert.equal(r.data.edited, true)
  assert.equal((await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p, ack_edited: true })).status, 200)
})

test('gustos: calces en ambas direcciones', async () => {
  const { users: [ana, beto] } = await setup('ana', 'beto')
  await listing(ana, { platform: 'n64', game_id: 'n64:zelda' }); await listing(beto)
  await listing(ana, { kind: 'console', platform: 'ps2', game_id: undefined, title: 'Slim', completeness: 'sin_caja' })
  assert.equal((await beto('GET', '/api/listings?match=1')).data.length, 0)
  await beto('POST', '/api/wishes', { kind: 'game', platform: 'n64', game_id: 'n64:zelda' })
  assert.deepEqual((await beto('GET', '/api/listings?match=1')).data.map((l: any) => l.title), ['The Legend of Zelda: Ocarina of Time'])
  await ana('POST', '/api/wishes', { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav' })
  assert.deepEqual((await beto('GET', '/api/listings?match=1')).data.map((l: any) => l.they_want), ['Grand Theft Auto V', 'Grand Theft Auto V'])
  assert.equal((await ana('GET', '/api/listings?q=ps2 slim')).data[0].title, 'PlayStation 2 · Slim')
})

test('privacidad y permisos', async () => {
  const { app, client, users: [ana, beto] } = await setup('ana', 'beto')
  const l = await listing(ana), anon = client()
  assert.ok(!JSON.stringify((await anon('GET', `/api/listings/${l}`)).data).includes('@x.cl'))
  assert.ok(!JSON.stringify((await anon('GET', '/api/users/1')).data).includes('@x.cl'))
  assert.equal((await anon('POST', '/api/listings', {})).status, 401)
  assert.equal((await beto('POST', `/api/listings/${l}/status`, { status: 'removed' })).status, 403)
  assert.equal((await anon('POST', '/api/login', { email: 'ana@x.cl', password: 'mala' })).status, 401)
  assert.equal((await anon('POST', '/api/login', { email: 'ANA@x.cl', password: 'secreta123' })).status, 200)
  const cross = await app.request('http://x/api/login', { method: 'POST', headers: { host: 'x', origin: 'https://malo.cl' }, body: '{}' })
  assert.equal(cross.status, 403)
  await ana('POST', `/api/listings/${l}/status`, { status: 'paused' })
  assert.equal((await beto('GET', '/api/listings')).data.length, 0)
})

test('app instalada: token en vez de cookie, CORS solo para la app', async () => {
  const { app } = await setup('ana')
  const call = (path: string, headers: Record<string, string>, method = 'GET', body?: object) =>
    app.request(`http://x${path}`, { method, headers: { host: 'x', 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) })
  const origin = 'https://localhost'
  const r = await call('/api/login', { origin, 'x-app': '1' }, 'POST', { email: 'ana@x.cl', password: 'secreta123' })
  assert.equal(r.headers.get('set-cookie'), null)
  assert.equal(r.headers.get('access-control-allow-origin'), origin)
  const { token } = await r.json() as any
  const me = async () => ((await (await call('/api/me', { origin, authorization: `Bearer ${token}` })).json()) as any).user
  assert.equal((await me()).name, 'ana')
  await call('/api/logout', { origin, authorization: `Bearer ${token}` }, 'POST', {})
  assert.equal(await me(), null)
  assert.equal((await call('/api/me', { origin: 'https://malo.cl' })).headers.get('access-control-allow-origin'), null)
  // En la web el token nunca queda al alcance de JavaScript.
  assert.equal(((await (await call('/api/login', {}, 'POST', { email: 'ana@x.cl', password: 'secreta123' })).json()) as any).token, undefined)
})

test('fotos: solo imágenes reales', async () => {
  const { app } = await setup('ana')
  const { token } = await (await app.request('http://x/api/login', { method: 'POST', headers: { 'x-app': '1' }, body: JSON.stringify({ email: 'ana@x.cl', password: 'secreta123' }) })).json() as any
  const up = (body: Uint8Array<ArrayBuffer>) => app.request('http://x/api/uploads', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-length': String(body.length) }, body })
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
  assert.equal((await up(new Uint8Array([60, 115, 118, 103]))).status, 400)
  const { name } = await (await up(jpg)).json() as any
  assert.match(name, /\.jpg$/)
  assert.deepEqual(new Uint8Array(await (await app.request(`http://x/fotos/${name}`)).arrayBuffer()), jpg)
})

test('avisa una respuesta aunque llegue en el mismo milisegundo', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 })
  const db = openDb(':memory:', 'data/catalog.tsv.gz')
  seedDemo(db, 'x')
  assert.equal(listTrades(db, 1)[0].unread, true)
  assert.equal(listTrades(db, 2)[0].unread, false)
})

test('cuenta: correo y teléfono obligatorios; el teléfono solo se ve con trato aceptado', async () => {
  const { client, users: [ana, beto] } = await setup('ana', 'beto')
  const c = client(), base = { email: 'z@x.cl', password: 'secreta123', name: 'Zoe' }
  assert.equal((await c('POST', '/api/register', base)).status, 400)
  assert.equal((await c('POST', '/api/register', { ...base, phone: '123' })).status, 400)
  assert.equal((await ana('GET', '/api/me')).data.user.phone, '+56912345678')
  const l = await listing(ana)
  assert.ok(!JSON.stringify((await beto('GET', '/api/users/1')).data).includes('+569'))
  const t = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 5000, cash_from: 'me' })).data.id
  assert.equal((await beto('GET', `/api/trades/${t}`)).data.other.phone, undefined)
  const p = (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p })
  assert.equal((await beto('GET', `/api/trades/${t}`)).data.other.phone, '+56912345678')
  // Cancelar antes de entregar devuelve el pago
  await beto('POST', `/api/trades/${t}/pay`)
  assert.equal((await ana('POST', `/api/trades/${t}/close`)).data.money.status, 'void')
  assert.equal((await beto('GET', `/api/trades/${t}`)).data.money.status, 'refunded')
})

test('un problema informado deja el pago retenido hasta que se resuelve', async () => {
  const { db, users: [ana, beto] } = await setup('ana', 'beto')
  const l = await listing(ana, { kind: 'accessory', category: 'Control', title: 'DualSense', completeness: 'sin_caja', game_id: undefined })
  assert.equal((await ana('GET', `/api/listings/${l}`)).data.title, 'Control · DualSense')
  const t = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 5000, cash_from: 'me' })).data.id
  const p = (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p })
  await beto('POST', `/api/trades/${t}/pay`)
  await ana('POST', `/api/trades/${t}/ship`, { method: 'persona' })
  assert.equal((await beto('POST', `/api/trades/${t}/dispute`, { reason: 'El control no enciende' })).status, 200)
  assert.equal((await ana('POST', `/api/trades/${t}/complete`)).status, 409)
  assert.equal((await ana('POST', `/api/trades/${t}/close`)).status, 409)
  assert.equal((await ana('POST', `/api/trades/${t}/solved`)).status, 403)
  resolveDispute(db, t, 'devolver')
  const end = (await beto('GET', `/api/trades/${t}`)).data
  assert.equal(end.money.status, 'refunded'); assert.equal(end.status, 'cancelled')
  assert.equal(await status(ana, l), 'active')
})

test('sin pasarela de pago, un servidor real no da nada por pagado', async () => {
  const { db, users: [ana, beto] } = await setup('ana', 'beto')
  const l = await listing(ana)
  const t = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 5000, cash_from: 'me' })).data.id
  const p = (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: p })
  assert.throws(() => pay(db, 2, t, false), /todavía no están activados/)
})

test('comisión: base más el nivel, fija desde que se acepta, y no se puede bajar de nivel', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  const top = await listing(ana, { plan: 'tetris' })
  assert.deepEqual((await beto('GET', '/api/listings?featured=1')).data.map((l: any) => l.id), [top])
  const edit = { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price: 20000 }
  assert.equal((await ana('PUT', `/api/listings/${top}`, { ...edit, plan: 'snake' })).status, 409)
  assert.equal((await ana('PUT', `/api/listings/${top}`, { ...edit, plan: 'tetris', price: null })).status, 400)
  const t = (await beto('POST', '/api/trades', { listing_id: top, items: [top], cash: 20000, cash_from: 'me' })).data.id
  const seen = (await ana('GET', `/api/trades/${t}`)).data
  assert.equal(seen.money.sale_rate, 15); assert.equal(seen.money.payout, 17000); assert.equal(seen.money.status, 'preview')
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: seen.proposals[0].id })
  // Solo administración ve y cambia los porcentajes
  assert.equal((await ana('GET', '/api/admin')).status, 403)
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const panel = (await jefa('GET', '/api/admin')).data
  assert.equal(panel.totals.pending, 3000)
  const rates = { ...panel.rates, sale: 8, swap: 3, levels: [...panel.rates.levels, { name: 'Zelda', extra: 12, turns: 4 }] }
  assert.equal((await jefa('PUT', '/api/admin/rates', { ...rates, sale: 90 })).status, 400)
  assert.equal((await jefa('PUT', '/api/admin/rates', { ...rates, levels: rates.levels.slice(1) })).status, 400)
  assert.equal((await jefa('PUT', '/api/admin/rates', { ...rates, levels: [...rates.levels, { name: 'Kratos', extra: 1, turns: 1 }] })).status, 400)
  assert.equal((await jefa('PUT', '/api/admin/rates', rates)).data.rates.levels.length, 4)
  // Lo ya aceptado no cambia; lo nuevo usa los porcentajes nuevos
  assert.equal((await ana('GET', `/api/trades/${t}`)).data.money.sale_rate, 15)
  assert.equal((await ana('GET', '/api/rates')).data.sale, 8)
  await beto('POST', `/api/trades/${t}/pay`)
  await ana('POST', `/api/trades/${t}/ship`, { method: 'persona' })
  await ana('POST', `/api/trades/${t}/complete`); await beto('POST', `/api/trades/${t}/complete`)
  assert.equal((await jefa('GET', '/api/admin')).data.totals.earned, 3000)
})

test('intercambio sin dinero: cada parte paga 2,5% de lo que recibe antes de entregar', async () => {
  const { users: [ana, beto] } = await setup('ana', 'beto')
  const a = await listing(ana, { price: 40000, delivery: 'persona' }), b = await listing(beto, { price: 20000 })
  const t = (await beto('POST', '/api/trades', { listing_id: a, items: [a, b] })).data.id
  const seen = (await ana('GET', `/api/trades/${t}`)).data
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: seen.proposals[0].id })
  assert.equal((await ana('GET', `/api/trades/${t}`)).data.money.pay, 5500)
  assert.equal((await beto('GET', `/api/trades/${t}`)).data.money.pay, 6000)
  assert.equal((await ana('POST', `/api/trades/${t}/pay`)).status, 200)
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'persona' })).status, 409)
  await beto('POST', `/api/trades/${t}/pay`)
  // Quien publicó "solo en persona" no puede despachar
  await beto('POST', `/api/trades/${t}/address`, { address: 'Los Robles 123, Ñuñoa' })
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'starken', tracking: '12345' })).status, 400)
  assert.equal((await ana('POST', `/api/trades/${t}/ship`, { method: 'persona' })).status, 200)
})

test('a los 3 días hábiles de recibido y sin problemas el trato se cierra solo', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 })
  const { db, users: [ana, beto] } = await setup('ana', 'beto')
  const deal = async (method: string) => {
    const l = await listing(ana)
    const id = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 10000, cash_from: 'me' })).data.id
    await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
    await beto('POST', `/api/trades/${id}/pay`)
    await beto('POST', `/api/trades/${id}/address`, { address: 'Los Robles 123, Ñuñoa' })
    await ana('POST', `/api/trades/${id}/ship`, { method, tracking: '123456', photos: PHOTOS })
    return id as number
  }
  const sent = await deal('starken'), meet = await deal('persona'), broken = await deal('starken')
  await beto('POST', `/api/trades/${broken}/dispute`, { reason: 'Llegó rayado y no parte' })
  const get = async (id: number) => (await beto('GET', `/api/trades/${id}`)).data
  t.mock.timers.tick(30 * 864e5)
  autoRelease(db)
  // Sin “Lo recibí” el plazo no corre
  assert.equal((await get(sent)).status, 'accepted')
  assert.equal((await ana('POST', `/api/trades/${sent}/received`)).status, 409)
  await beto('POST', `/api/trades/${sent}/received`); await beto('POST', `/api/trades/${meet}/complete`)
  const at = (await get(sent)).release_at
  assert.ok(at >= Date.now() + 3 * 864e5)
  t.mock.timers.tick(at - Date.now() - 1000)
  autoRelease(db)
  assert.equal((await get(sent)).status, 'accepted')
  t.mock.timers.tick(2000)
  autoRelease(db)
  assert.equal((await get(sent)).money.status, 'released')
  assert.equal((await get(meet)).status, 'completed')
  assert.equal((await get(broken)).money.status, 'held')
})

test('administración: eliminar un nivel devuelve sus publicaciones al de partida', async () => {
  const { db, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const rates = (await jefa('GET', '/api/admin')).data.rates
  const added = (await jefa('PUT', '/api/admin/rates', { ...rates, levels: [...rates.levels, { name: 'Zelda', extra: 12, turns: 2 }] })).data.rates
  // Guardar de nuevo lo mismo tiene que funcionar
  assert.equal((await jefa('PUT', '/api/admin/rates', added)).status, 200)
  const l = await listing(ana, { plan: added.levels[3].id })
  const res = await jefa('PUT', '/api/admin/rates', { ...added, levels: added.levels.slice(0, 2) })
  assert.equal(res.data.rates.levels.length, 2)
  assert.equal((await ana('GET', `/api/listings/${l}`)).data.plan, 'snake')
})

test('soporte: la persona levanta un tema, el dinero queda retenido y administración responde', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const l = await listing(ana)
  const t = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 5000, cash_from: 'me' })).data.id
  await ana('POST', `/api/trades/${t}/accept`, { proposal_id: (await ana('GET', `/api/trades/${t}`)).data.proposals[0].id })
  await beto('POST', `/api/trades/${t}/pay`)
  assert.equal((await beto('POST', '/api/tickets', { topic: 'envios', option: 'no_llega', trade_id: t, body: 'corto' })).status, 400)
  const k = (await beto('POST', '/api/tickets', { topic: 'envios', option: 'no_llega', trade_id: t, body: 'Han pasado cinco días y no llega' })).data.id
  assert.ok((await ana('GET', `/api/trades/${t}`)).data.dispute)
  assert.equal((await ana('GET', `/api/tickets/${k}`)).status, 404)
  assert.ok((await jefa('GET', '/api/notifications')).data.some((n: any) => n.ticket_id === k))
  assert.equal((await jefa('POST', `/api/tickets/${k}/messages`, { body: 'Lo estamos revisando' })).data.status, 'respondido')
  assert.equal((await beto('GET', '/api/me')).data.latest.ticket_id, k)
  assert.equal((await jefa('POST', `/api/admin/trades/${t}/resolve`, { action: 'devolver' })).data.totals.disputes, 0)
  assert.equal((await beto('POST', `/api/tickets/${k}/status`, { status: 'cerrado' })).data.status, 'cerrado')
})

test('administración: aprobar, dar de baja, retirar publicaciones, avisar y cambiar fondos', async () => {
  const { db, client, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  assert.equal((await ana('PUT', '/api/admin/settings', { approve: true })).status, 403)
  await jefa('PUT', '/api/admin/settings', { approve: true })
  const nuevo = client()
  await signup(nuevo, { email: 'z@x.cl', password: 'secreta123', name: 'Zoe', phone: '944444444' })
  const me = (await nuevo('GET', '/api/me')).data.user
  assert.equal(me.state, 'pendiente')
  const item = { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price: 9000 }
  assert.equal((await nuevo('POST', '/api/listings', item)).status, 403)
  await jefa('POST', `/api/admin/users/${me.id}`, { state: 'activo' })
  const l = await listing(nuevo), other = await listing(beto)
  const offer = (await ana('POST', '/api/trades', { listing_id: l, items: [l], cash: 1000, cash_from: 'me' })).data.id
  await jefa('POST', `/api/admin/users/${me.id}`, { state: 'baja' })
  assert.equal((await ana('GET', `/api/listings/${l}`)).status, 404)
  assert.equal((await ana('GET', `/api/trades/${offer}`)).data.status, 'cancelled')
  assert.equal((await nuevo('POST', '/api/listings', item)).status, 403)
  assert.equal((await nuevo('POST', '/api/tickets', { topic: 'cuenta', option: 'revision', body: 'Creo que es un error' })).status, 200)
  await jefa('POST', `/api/admin/listings/${other}/remove`, { reason: 'No corresponde' })
  assert.equal((await ana('GET', `/api/listings/${other}`)).status, 404)
  await jefa('POST', '/api/admin/announce', { title: 'Mantención el lunes', body: '' })
  assert.ok((await ana('GET', '/api/notifications')).data.some((n: any) => n.title === 'Mantención el lunes'))
  assert.equal((await jefa('PUT', '/api/admin/look', { fondos: { inicio: 'http://malo.cl/x' }, title1: '', title2: '' })).status, 400)
  await jefa('PUT', '/api/admin/look', { fondos: { inicio: 'f03', perfil: 'ninguno' }, level: 25, title1: 'Juega más', title2: '' })
  assert.equal((await client()('GET', '/api/look')).data.fondos.inicio, 'f03')
  assert.ok((await jefa('GET', '/api/admin')).data.log.length >= 5)
})

test('plazo en días hábiles: salta fines de semana y feriados', () => {
  const at = (d: string) => Date.parse(`${d}T15:00:00Z`)
  // Viernes: cuentan lunes, martes y miércoles.
  assert.equal(addBusinessDays(at('2027-03-05'), 3, []), at('2027-03-10'))
  // Con viernes santo feriado, desde el jueves: lunes, martes y miércoles.
  assert.equal(addBusinessDays(at('2027-03-25'), 3, ['2027-03-26']), at('2027-03-31'))
})

test('intercambio con garantía: se devuelve al completar, y quien no cumple la pierde', async t => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const swap = async () => {
    const a = await listing(ana), b = await listing(beto)
    const id = (await beto('POST', '/api/trades', { listing_id: a, items: [a, b], cash: 0 })).data.id
    await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
    await ana('POST', `/api/trades/${id}/pay`); await beto('POST', `/api/trades/${id}/pay`)
    return id
  }
  const first = await swap()
  const get = async (id: number) => (await ana('GET', `/api/trades/${id}`)).data
  assert.equal((await get(first)).money.deposit, 5000)
  assert.equal((await get(first)).money.pay, 5500)
  await ana('POST', `/api/trades/${first}/ship`, { method: 'persona' }); await beto('POST', `/api/trades/${first}/ship`, { method: 'persona' })
  await ana('POST', `/api/trades/${first}/received`)
  assert.equal((await get(first)).release_at, null)
  await beto('POST', `/api/trades/${first}/received`)
  assert.ok((await get(first)).release_at)
  await ana('POST', `/api/trades/${first}/complete`); await beto('POST', `/api/trades/${first}/complete`)
  assert.equal((await get(first)).money.status, 'released')

  const rates = (await jefa('GET', '/api/admin')).data.rates
  await jefa('PUT', '/api/admin/rates', { ...rates, deposit: 8000 })
  const second = await swap()
  assert.equal((await get(second)).money.deposit, 8000)
  const beta = (await beto('GET', '/api/me')).data.user.id
  assert.equal((await jefa('POST', `/api/admin/trades/${second}/resolve`, { action: 'incumplio', user_id: beta })).status, 409)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 864e5 })
  assert.equal((await jefa('GET', '/api/admin')).data.totals.late, 1)
  const after = (await jefa('POST', `/api/admin/trades/${second}/resolve`, { action: 'incumplio', user_id: beta })).data
  assert.deepEqual(after.trades.find((x: any) => x.id === second).parts.map((p: any) => p.forfeit).sort((a: number, b: number) => a - b), [-8000, 8000])
  assert.equal(db.get('SELECT state FROM users WHERE id = ?', beta)!.state, 'baja')
})

test('comprobante de entrega: avisa por correo y WhatsApp, y solo la confirmación inicia el plazo', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 })
  const { db, users: [ana, beto] } = await setup('ana', 'beto')
  const l = await listing(ana)
  const id = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 10000, cash_from: 'me' })).data.id
  await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
  await beto('POST', `/api/trades/${id}/pay`)
  await beto('POST', `/api/trades/${id}/address`, { address: 'Los Robles 123, Ñuñoa' })
  assert.equal((await ana('POST', `/api/trades/${id}/delivered`, { proof: PHOTOS[0] })).status, 409)
  await ana('POST', `/api/trades/${id}/ship`, { method: 'starken', photos: PHOTOS, tracking: '123456' })
  assert.equal((await beto('POST', `/api/trades/${id}/delivered`, { proof: PHOTOS[0] })).status, 409)
  const r = await ana('POST', `/api/trades/${id}/delivered`, { proof: PHOTOS[0] })
  assert.equal(r.status, 200)
  assert.equal(r.data.release_at, null)
  const outbox = () => db.all('SELECT channel, status, to_address FROM outbox ORDER BY id')
  assert.deepEqual(outbox().map(m => [m.channel, m.status]), [['email', 'pendiente'], ['whatsapp', 'pendiente']])
  // Sin configurar no sale nada
  await flush(db, sendersFrom({}))
  assert.equal(outbox()[0].status, 'pendiente')
  const calls: { url: string; body: any }[] = []
  const fake = (async (url: string, o: any) => { calls.push({ url, body: JSON.parse(o.body) }); return new Response('{}') }) as typeof fetch
  await flush(db, sendersFrom({ APP_URL: 'https://app.cl/', RESEND_API_KEY: 'k', MAIL_FROM: 'a@app.cl', WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '1', WHATSAPP_TEMPLATE: 'entrega' }, fake))
  assert.deepEqual(outbox().map(m => m.status), ['enviado', 'enviado'])
  assert.ok(calls[0].body.text.includes(`https://app.cl/tratos/${id}`))
  assert.equal(calls[1].body.to, '56912345679')
  // Un recordatorio, una sola vez
  t.mock.timers.tick(864e5 + 1)
  autoRelease(db); autoRelease(db)
  assert.equal(outbox().length, 4)
  assert.ok((await beto('POST', `/api/trades/${id}/received`)).data.release_at)
})

test('registro: la cuenta existe solo después de escribir el código', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 })
  const { db, client } = await setup()
  const c = client(), data = { email: 'n@x.cl', password: 'secreta123', name: 'Nora', phone: '912345678' }
  const first = (await c('POST', '/api/register', data)).data
  const count = () => db.get('SELECT count(*) AS n FROM users')!.n
  assert.equal(first.to, '+56912345678')
  assert.equal(count(), 0)
  assert.equal((await c('POST', '/api/login', data)).status, 401)
  const wrong = first.test_code === '000000' ? '111111' : '000000'
  assert.equal((await c('POST', '/api/register/verify', { ticket: first.ticket, code: wrong })).status, 400)
  t.mock.timers.tick(11 * 60e3)
  assert.equal((await c('POST', '/api/register/verify', { ticket: first.ticket, code: first.test_code })).status, 410)
  const second = (await c('POST', '/api/register', data)).data
  for (let i = 0; i < 5; i++) await c('POST', '/api/register/verify', { ticket: second.ticket, code: 'x' })
  assert.equal((await c('POST', '/api/register/verify', { ticket: second.ticket, code: second.test_code })).status, 410)
  await signup(c, data)
  assert.equal(count(), 1)
})

test('sin mi aprobación no se libera ningún pago', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  db.run(`DELETE FROM meta WHERE key = 'settings'`)
  const l = await listing(ana)
  const id = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 10000, cash_from: 'me' })).data.id
  await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
  await beto('POST', `/api/trades/${id}/pay`)
  assert.equal((await jefa('POST', `/api/admin/trades/${id}/release`)).status, 409)
  await ana('POST', `/api/trades/${id}/ship`, { method: 'persona' })
  await ana('POST', `/api/trades/${id}/complete`)
  const done = (await beto('POST', `/api/trades/${id}/complete`)).data
  assert.equal(done.status, 'completed')
  assert.equal(done.money.status, 'held')
  const panel = (await jefa('GET', '/api/admin')).data
  assert.equal(panel.totals.releases, 1)
  assert.equal(panel.totals.earned, 0)
  assert.equal(panel.trades[0].parts[0].phone, '+56912345678')
  assert.equal((await ana('POST', `/api/admin/trades/${id}/release`)).status, 403)
  const after = (await jefa('POST', `/api/admin/trades/${id}/release`)).data
  assert.equal(after.totals.releases, 0)
  assert.equal((await ana('GET', `/api/trades/${id}`)).data.money.status, 'released')
})

test('las devoluciones también esperan mi aprobación', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  db.run(`DELETE FROM meta WHERE key = 'settings'`)
  const l = await listing(ana)
  const id = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 10000, cash_from: 'me' })).data.id
  await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
  await beto('POST', `/api/trades/${id}/pay`)
  const cancelled = (await ana('POST', `/api/trades/${id}/close`)).data
  assert.equal(cancelled.status, 'cancelled')
  assert.equal((await beto('GET', `/api/trades/${id}`)).data.money.status, 'held')
  const panel = (await jefa('GET', '/api/admin')).data
  assert.equal(panel.totals.releases, 1)
  assert.equal(panel.trades[0].release, true)
  assert.equal((await jefa('POST', `/api/admin/trades/${id}/release`)).data.totals.releases, 0)
  assert.equal((await beto('GET', `/api/trades/${id}`)).data.money.status, 'refunded')
})

test('cambio de teléfono: contraseña, código al número nuevo e historial', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const data = { name: 'ana', region: 'Maule', comuna: '', bio: '' }
  assert.equal((await ana('PATCH', '/api/me', { ...data, phone: '987654321' })).status, 409)
  assert.equal((await ana('POST', '/api/me/phone', { phone: '987654321', password: 'mala-clave' })).status, 400)
  const sent = (await ana('POST', '/api/me/phone', { phone: '987654321', password: 'secreta123' })).data
  const me = async () => (await ana('GET', '/api/me')).data.user.phone
  assert.equal(await me(), '+56912345678')
  // El código de otra persona no sirve, ni para crear cuentas
  assert.equal((await beto('POST', '/api/me/phone/verify', { ticket: sent.ticket, code: sent.test_code })).status, 410)
  assert.equal((await beto('POST', '/api/register/verify', { ticket: sent.ticket, code: sent.test_code })).status, 410)
  assert.equal((await ana('POST', '/api/me/phone/verify', { ticket: sent.ticket, code: sent.test_code })).status, 200)
  assert.equal(await me(), '+56987654321')
  const list = (await jefa('GET', '/api/admin/users?q=ana')).data
  assert.equal(list[0].phone_changes[0].old_phone, '+56912345678')
  assert.deepEqual(db.all('SELECT channel FROM outbox').map(m => m.channel), ['email'])
})

test('un teléfono por cuenta, también al cambiarlo', async () => {
  const { db, client, users: [ana, beto] } = await setup('ana', 'beto')
  const data = { email: 'o@x.cl', password: 'secreta123', name: 'Otra', phone: '912345678' }
  assert.equal((await client()('POST', '/api/register', data)).status, 409)
  // Dos registros a la vez con el mismo número: solo entra el primero
  const a = client(), b = client()
  const one = (await a('POST', '/api/register', { ...data, phone: '955555555' })).data
  const two = (await b('POST', '/api/register', { ...data, email: 'p@x.cl', phone: '955555555' })).data
  assert.equal((await a('POST', '/api/register/verify', { ticket: one.ticket, code: one.test_code })).status, 200)
  assert.equal((await b('POST', '/api/register/verify', { ticket: two.ticket, code: two.test_code })).status, 409)
  assert.equal((await beto('POST', '/api/me/phone', { phone: '912345678', password: 'secreta123' })).status, 409)
  db.run(`UPDATE users SET state = 'baja' WHERE email = 'ana@x.cl'`)
  assert.equal((await ana('POST', '/api/me/phone', { phone: '966666666', password: 'secreta123' })).status, 403)
})

test('liberar un número reasignado: la cuenta anterior queda sin él y otra puede usarlo', async () => {
  const { db, client, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const uid = db.get(`SELECT id FROM users WHERE email = 'ana@x.cl'`)!.id
  const data = { email: 'o@x.cl', password: 'secreta123', name: 'Otra', phone: '912345678' }
  assert.equal((await client()('POST', '/api/register', data)).status, 409)
  assert.equal((await ana('POST', `/api/admin/users/${uid}/free-phone`)).status, 403)
  assert.equal((await jefa('POST', `/api/admin/users/${uid}/free-phone`)).status, 200)
  assert.equal((await jefa('POST', `/api/admin/users/${uid}/free-phone`)).status, 404)
  await signup(client(), data)
  // Sin teléfono no publica ni oferta hasta agregar uno
  assert.equal((await ana('POST', '/api/listings', {})).status, 403)
  const sent = (await ana('POST', '/api/me/phone', { phone: '977777777', password: 'secreta123' })).data
  assert.equal((await ana('POST', '/api/me/phone/verify', { ticket: sent.ticket, code: sent.test_code })).status, 200)
  assert.notEqual((await ana('POST', '/api/listings', {})).status, 403)
})

test('contacto de soporte: se edita en el panel y aparece cuando el número está en uso', async () => {
  const { db, client, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const data = { email: 'o@x.cl', password: 'secreta123', name: 'Otra', phone: '912345678' }
  assert.equal((await ana('PUT', '/api/admin/settings', { support: 'a@b.cl' })).status, 403)
  assert.equal((await jefa('PUT', '/api/admin/settings', { support: 'cualquier cosa' })).status, 400)
  assert.equal((await jefa('PUT', '/api/admin/settings', { support: 'ayuda@gms4all.cl' })).status, 200)
  assert.equal((await jefa('PUT', '/api/admin/settings', { support: '9 5555 0000' })).data.settings.support, '+56955550000')
  assert.equal((await jefa('PUT', '/api/admin/settings', { support: 'ayuda@gms4all.cl' })).status, 200)
  const r = await client()('POST', '/api/register', data)
  assert.equal(r.status, 409)
  assert.equal(r.data.support, 'ayuda@gms4all.cl')
  assert.ok(r.data.error.includes('ayuda@gms4all.cl'))
})

test('intercambio: se tasan los dos productos y el 2,5% sale del valor de mercado, fijo al aceptar', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const a = await listing(ana), b = await listing(beto)
  const id = (await beto('POST', '/api/trades', { listing_id: a, items: [a, b] })).data.id
  const prices = (await jefa('GET', '/api/admin')).data.prices
  assert.equal(prices.length >= 1, true)
  await jefa('PUT', '/api/admin/prices', { key: prices[0].key, value: 100000 })
  const t = (await beto('GET', `/api/trades/${id}`)).data
  assert.equal(t.values.length, 2)
  assert.ok(t.values.some((v: any) => v.value === 100000 && v.source === 'admin'))
  const before = t.money.swap
  await ana('POST', `/api/trades/${id}/accept`, { proposal_id: t.proposals[0].id })
  await jefa('PUT', '/api/admin/prices', { key: prices[0].key, value: 500000 })
  const after = (await beto('GET', `/api/trades/${id}`)).data
  assert.equal(after.money.swap, before)
  assert.ok(after.values.some((v: any) => v.value === 100000))
})

test('PriceCharting: solo se acepta el juego con el mismo nombre', async () => {
  const { db, users: [ana] } = await setup('ana')
  await listing(ana)
  const title = db.get('SELECT title FROM listings')!.title as string
  const reply = (name: string) => (async () => new Response(JSON.stringify({ 'product-name': name, 'cib-price': 2000, 'loose-price': 1000, 'new-price': 3000 }))) as typeof fetch
  await refreshPrices(db, 't', 950, reply('Otro juego'))
  assert.equal(db.get('SELECT count(*) AS n FROM market_prices')!.n, 0)
  await refreshPrices(db, 't', 950, reply(title))
  assert.equal(db.get('SELECT count(*) AS n FROM market_prices')!.n, 1)
})

test('Premium: límite de publicaciones, aviso de deseos y reembolso de envío con aprobación', async () => {
  const { db, users: [ana, beto, jefa] } = await setup('ana', 'beto', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const plan = { price: 6990, free_shipments: 2, ship_cap: 3500, free_listings: 1 }
  assert.equal((await jefa('PUT', '/api/admin/settings', { premium: plan })).status, 200)
  const l = await listing(ana)
  const data = db.get('SELECT platform, game_id FROM listings WHERE id = ?', l)!
  const extra = { kind: 'game', platform: data.platform, game_id: data.game_id, condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, price: 10000 }
  assert.equal((await ana('POST', '/api/listings', extra)).status, 403)
  await beto('POST', '/api/wishes', { kind: 'game', platform: data.platform, game_id: data.game_id })
  await beto('POST', '/api/premium')
  assert.equal((await ana('POST', '/api/premium')).status, 200)
  assert.equal((await ana('POST', '/api/listings', extra)).status, 200)
  assert.ok(db.get(`SELECT 1 FROM notifications WHERE title LIKE 'Publicaron algo%' AND listing_id IS NOT NULL`))
  const id = (await beto('POST', '/api/trades', { listing_id: l, items: [l], cash: 10000, cash_from: 'me' })).data.id
  await ana('POST', `/api/trades/${id}/accept`, { proposal_id: (await ana('GET', `/api/trades/${id}`)).data.proposals[0].id })
  await beto('POST', `/api/trades/${id}/pay`)
  await beto('POST', `/api/trades/${id}/address`, { address: 'Los Robles 123, Ñuñoa' })
  await ana('POST', `/api/trades/${id}/ship`, { method: 'starken', photos: PHOTOS, tracking: '123456' })
  assert.equal((await ana('POST', `/api/trades/${id}/freight`, { amount: 9000, receipt: PHOTOS[0] })).status, 409)
  await beto('POST', `/api/trades/${id}/received`)
  const r = await ana('POST', `/api/trades/${id}/freight`, { amount: 9000, receipt: PHOTOS[0] })
  assert.equal(r.data.freight.request.amount, 3500)
  assert.equal(r.data.freight.request.status, 'pendiente')
  const req = (await jefa('GET', '/api/admin')).data.premium.requests[0]
  assert.equal((await ana('POST', `/api/admin/reimbursements/${req.id}`, { action: 'aprobar' })).status, 403)
  assert.equal((await jefa('POST', `/api/admin/reimbursements/${req.id}`, { action: 'aprobar' })).data.premium.requests[0].status, 'pagado')
})

test('lista de deseos: accesorios y búsquedas raras; avisa según quién es Premium', async () => {
  const { db, users: [ana, beto, caro] } = await setup('ana', 'beto', 'caro')
  const wish = (u: typeof ana, b: object) => u('POST', '/api/wishes', b)
  assert.equal((await wish(beto, { kind: 'accessory', platform: 'ps5', detail: 'Control' })).status, 200)
  assert.equal((await wish(beto, { kind: 'game', platform: 'snes', detail: 'Chrono Trigger', rare: true })).status, 200)
  assert.equal((await wish(beto, { kind: 'console', platform: 'ps5', rare: true })).status, 400)
  assert.equal((await wish(caro, { kind: 'accessory', platform: 'ps5', detail: 'Control' })).status, 200)
  assert.equal((await ana('GET', '/api/wishes/rare')).data[0].detail, 'Chrono Trigger')
  assert.equal((await caro('POST', '/api/premium')).status, 200)
  const item = { condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: false, price: 20000 }
  const alerts = () => db.all(`SELECT u.name, n.listing_id FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.listing_id IS NOT NULL ORDER BY n.id`).map(n => `${n.name}:${n.listing_id}`)
  // Quien publica no es Premium: el aviso llega solo a quien sí lo es
  const first = (await ana('POST', '/api/listings', { ...item, kind: 'accessory', platform: 'ps5', category: 'Control', title: 'DualSense' })).data.id
  assert.deepEqual(alerts(), [`caro:${first}`])
  // Quien publica es Premium: llega a todas las personas con eso en su lista
  await ana('POST', '/api/premium')
  const second = (await ana('POST', '/api/listings', { ...item, kind: 'game', platform: 'snes', title: 'Chrono Trigger' })).data.id
  assert.deepEqual(alerts().slice(1), [`beto:${second}`])
  assert.equal((await beto('GET', `/api/listings/${second}`)).data.i_want, true)
  // Sin precio de referencia no se publica, aunque sea solo para cambio
  assert.equal((await ana('POST', '/api/listings', { ...item, price: null, kind: 'game', platform: 'snes', title: 'Otro juego' })).status, 400)
})

test('una base anterior conserva su lista de deseos al actualizarse', () => {
  const raw = new DatabaseSync(':memory:')
  attach(raw as any)
  // Deja la tabla como era antes y vuelve a abrir la base
  raw.exec(`DROP TABLE wishes;
    CREATE TABLE wishes (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK (kind IN ('game','console')), platform TEXT NOT NULL, game_id TEXT, created_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX wishes_once ON wishes(user_id, kind, platform, IFNULL(game_id, ''));
    INSERT INTO users (id, email, password, name, region, comuna, created_at) VALUES (1, 'a@x.cl', 'x', 'Ana', 'r', 'c', 1);
    INSERT INTO wishes VALUES (1, 1, 'console', 'ps2', NULL, 5);`)
  const db = attach(raw as any)
  assert.equal(db.get('SELECT platform, rare FROM wishes')!.platform, 'ps2')
  db.run(`INSERT INTO wishes (user_id, kind, platform, detail, created_at) VALUES (1, 'accessory', 'ps2', 'Control', 6)`)
})

test('banner del inicio: lo edita solo la administración y no acepta enlaces inseguros', async () => {
  const { db, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const slide = { title: 'Oferta', text: 'Solo hoy', image: 'f02', link: '/premium' }
  const put = (u: typeof ana, slides: unknown) => u('PUT', '/api/admin/look', { fondos: {}, level: null, slides })
  assert.equal((await put(ana, [slide])).status, 403)
  for (const link of ['javascript:alert(1)', '//malo.cl', 'http://malo.cl']) assert.equal((await put(jefa, [{ ...slide, link }])).status, 400)
  assert.equal((await put(jefa, [])).status, 400)
  assert.equal((await put(jefa, [slide, { ...slide, link: 'https://tienda.cl/x' }])).status, 200)
  assert.equal((await ana('GET', '/api/look')).data.slides.length, 2)
  await put(jefa, null)
  assert.equal((await ana('GET', '/api/look')).data.slides, null)
})

test('valores para la mesa: solo con sesión y solo de publicaciones disponibles', async () => {
  const { users: [ana, beto] } = await setup('ana', 'beto')
  const a = await listing(ana), b = await listing(beto)
  const r = await ana('GET', `/api/values?ids=${a},${b},${b},999,x`)
  assert.deepEqual(r.data.map((v: any) => v.listing_id), [a, b])
  assert.ok(r.data[0].value > 0 && r.data[0].source)
  await beto('POST', `/api/listings/${b}/status`, { status: 'removed' })
  assert.equal((await ana('GET', `/api/values?ids=${b}`)).data.length, 0)
})

test('respaldo: solo promete la revisión si está activada y marca el teléfono verificado', async () => {
  const { db, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  await jefa('PUT', '/api/admin/settings', { review: true })
  assert.equal((await ana('GET', '/api/backing')).data.review, true)
  await jefa('PUT', '/api/admin/settings', { review: false })
  assert.equal((await ana('GET', '/api/backing')).data.review, false)
  const me = (await ana('GET', '/api/me')).data.user
  assert.equal(me.verified, 1)
  db.run(`UPDATE users SET phone = '' WHERE id = ?`, me.id)
  assert.equal((await jefa('GET', `/api/users/${me.id}`)).data.verified, 0)
})

test('carátulas: se descargan las que faltan, se ven en la publicación y la administración manda', async () => {
  const { db, users: [ana, jefa] } = await setup('ana', 'jefa')
  db.run(`UPDATE users SET admin = 1 WHERE email = 'jefa@x.cl'`)
  const g = { id: 'caratula-prueba', title: 'Juego de Carátula' }
  db.run(`INSERT INTO games (id, platform, title, norm, year, pop) VALUES (?, 'ps5', ?, ?, 2026, 1)`, g.id, g.title, searchable(g.title))
  const saved: string[] = []
  const photos = { save: async (n: string) => { saved.push(n) }, read: async () => null, has: (n: string) => saved.includes(n) }
  const fake = (async (url: string, init?: { body?: unknown }) => {
    if (url.includes('oauth2')) return Response.json({ access_token: 't' })
    if (url.endsWith('/platforms')) return Response.json([{ id: 167, slug: 'ps5' }])
    if (url.endsWith('/games')) return Response.json(String(init?.body).includes('rating') ? [{ name: g.title, cover: { image_id: 'abc' } }, { name: 'No existe en el catálogo', cover: { image_id: 'x' } }] : [])
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1]))
  }) as typeof fetch
  const run = () => importCovers(db, photos, { clientId: 'a', clientSecret: 'b', fetch: fake, pause: 0 })
  const first = await run()
  assert.equal(first.saved, 1)
  assert.deepEqual(first.unmatched, ['ps5: No existe en el catálogo'])
  assert.equal((await run()).saved, 0)
  assert.equal((await ana('GET', '/api/admin/covers')).status, 403)
  const row = (await jefa('GET', `/api/admin/covers?q=${encodeURIComponent(String(g.title))}`)).data.find((r: any) => r.id === g.id)
  assert.equal(row.file, saved[0])
  assert.equal((await jefa('PUT', `/api/admin/covers/${g.id}`, { name: '' })).status, 200)
  assert.equal(db.get('SELECT count(*) AS n FROM game_covers')!.n, 0)
})
