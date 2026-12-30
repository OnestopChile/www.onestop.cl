import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from './app.ts'
import { openDb } from './db.ts'

const dir = mkdtempSync(join(tmpdir(), 'permuta-'))
const file = join(dir, 'c.tsv')
writeFileSync(file, [
  'ps4:gtav\tps4\tGrand Theft Auto V\t2013\t900', 'ps2:gtavc\tps2\tGrand Theft Auto: Vice City\t2002\t800',
  'n64:zelda\tn64\tThe Legend of Zelda: Ocarina of Time\t1998\t500', 'gba:pkm\tgba\tPokémon: Emerald Version\t2004\t10',
  'snes:ff6\tsnes\tFinal Fantasy VI\t1994\t10', 'snes:mmx\tsnes\tMega Man X\t1993\t10',
].join('\n'))

type Client = (method: string, path: string, body?: unknown) => Promise<{ status: number; data: any }>
async function setup(...names: string[]) {
  const db = openDb(':memory:', file)
  const app = createApp(db, { uploads: join(dir, 'f'), secureCookies: false })
  const client = (): Client => {
    let cookie = ''
    return async (method, path, body) => {
      const r = await app.request(`http://x${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
      return { status: r.status, data: await r.json() }
    }
  }
  const users: Client[] = []
  for (const n of names) {
    const u = client(); users.push(u)
    assert.equal((await u('POST', '/api/register', { email: `${n}@x.cl`, password: 'secreta123', name: n })).status, 200)
  }
  return { db, app, client, users }
}
const listing = async (u: Client, over = {}) => {
  const r = await u('POST', '/api/listings', { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'bueno', completeness: 'completo', accepts_trade: true, accepts_money: true, ...over })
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
  assert.equal((await ana('POST', `/api/trades/${t}/complete`)).data.status, 'accepted')
  assert.equal((await beto('POST', `/api/trades/${t}/complete`)).data.status, 'completed')
  assert.equal(await status(ana, zelda), 'traded')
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
  await beto('PUT', `/api/listings/${b}`, { kind: 'game', platform: 'ps4', game_id: 'ps4:gtav', condition: 'para_reparar', completeness: 'solo_juego', accepts_trade: true })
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
