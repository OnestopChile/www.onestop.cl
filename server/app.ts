import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { SESSION_MS, checkPassword, createSession, endSession, hashPassword, limiter, sessionUser } from './auth.ts'
import type { Db } from './db.ts'
import { ApiError, bad, oneOf, text } from './errors.ts'
import { createListing, findListings, getListing, searchGames, setListingStatus, updateListing } from './listings.ts'
import { platformById, platforms } from './platforms.ts'
import * as trades from './trades.ts'

type Env = { Variables: { me: number | null } }
type Options = { uploads: string; secureCookies: boolean; clientIp?: (c: Context) => string }
const COOKIE = 'sesion'
const MAX_PHOTO = 4 * 1024 * 1024
const int = (v: string | undefined, dflt: number, max: number) => Math.min(Math.max(Math.trunc(Number(v)) || dflt, 0), max)

export function createApp(db: Db, opt: Options) {
  mkdirSync(opt.uploads, { recursive: true })
  const app = new Hono<Env>()
  const ip = opt.clientIp ?? (() => 'local')
  const loginLimit = limiter(10, 15 * 60e3), signupLimit = limiter(10, 60 * 60e3), uploadLimit = limiter(80, 60 * 60e3)
  const writeLimit = limiter(60, 60e3)

  app.onError((e, c) => {
    if (e instanceof ApiError) return c.json({ error: e.message, ...e.extra }, e.status)
    console.error(e)
    return c.json({ error: 'Algo falló de nuestro lado. Intenta de nuevo.' }, 500)
  })
  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    c.header('Referrer-Policy', 'same-origin')
    c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  })
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET') {
      // CSRF: además de SameSite=Lax, el origen debe ser el mismo sitio.
      const origin = c.req.header('origin')
      if (origin && URL.parse(origin)?.host !== c.req.header('host')) throw new ApiError(403, 'Origen no permitido')
    }
    c.set('me', sessionUser(db, getCookie(c, COOKIE)))
    if (c.req.method !== 'GET' && !writeLimit(String(c.get('me') ?? ip(c)))) throw new ApiError(429, 'Vas muy rápido. Espera un momento.')
    c.header('Cache-Control', 'no-store')
    await next()
  })
  const auth = (c: Context<Env>) => { const me = c.get('me'); if (!me) throw new ApiError(401, 'Inicia sesión para continuar'); return me }
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    if (Number(c.req.header('content-length') ?? 0) > 64_000) throw new ApiError(413, 'Demasiados datos')
    const b = await c.req.json().catch(() => null)
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Solicitud inválida')
    return b as Record<string, unknown>
  }
  const id = (c: Context) => { const n = Number(c.req.param('id')); if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(404, 'No encontrado'); return n }
  const start = (c: Context, user: number) => setCookie(c, COOKIE, createSession(db, user), {
    httpOnly: true, sameSite: 'Lax', path: '/', secure: opt.secureCookies, maxAge: SESSION_MS / 1000 })

  const profile = (uid: number) => {
    const u = db.get('SELECT id, name, region, comuna, bio, created_at FROM users WHERE id = ?', uid)
    if (!u) throw new ApiError(404, 'Usuario no encontrado')
    const r = db.get('SELECT count(*) AS n, avg(stars) AS stars FROM ratings WHERE to_id = ?', uid)!
    return {
      ...u, rating: r.n ? Math.round(r.stars * 10) / 10 : null, ratings: r.n,
      completed: db.get(`SELECT count(*) AS n FROM trades WHERE status = 'completed' AND ? IN (owner_id, proposer_id)`, uid)!.n,
      wishes: db.all(`SELECT w.id, w.kind, w.platform, w.game_id, g.title, g.year FROM wishes w LEFT JOIN games g ON g.id = w.game_id WHERE w.user_id = ? ORDER BY w.id DESC`, uid),
    }
  }

  // ----- Cuenta -----
  app.get('/api/me', c => {
    const me = c.get('me')
    if (!me) return c.json({ user: null })
    return c.json({ user: { ...profile(me), email: db.get('SELECT email FROM users WHERE id = ?', me)!.email }, unread: trades.unreadCount(db, me) })
  })
  app.post('/api/register', async c => {
    const b = await body(c)
    const email = text(b, 'email', 'Correo', 200, 1).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Revisa el correo')
    const name = text(b, 'name', 'Nombre', 40, 2), region = text(b, 'region', 'Región', 60), comuna = text(b, 'comuna', 'Comuna', 60)
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200) throw bad('La contraseña necesita al menos 8 caracteres')
    if (!signupLimit(ip(c))) throw new ApiError(429, 'Demasiadas cuentas nuevas desde tu conexión. Intenta más tarde.')
    const hash = await hashPassword(b.password)
    if (db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new ApiError(409, 'Ya existe una cuenta con ese correo')
    start(c, db.insert('INSERT INTO users (email, password, name, region, comuna, created_at) VALUES (?,?,?,?,?,?)', email, hash, name, region, comuna, Date.now()))
    return c.json({ ok: true })
  })
  app.post('/api/login', async c => {
    const b = await body(c)
    const email = String(b.email ?? '').trim().toLowerCase()
    if (!loginLimit(`${ip(c)} ${email}`)) throw new ApiError(429, 'Demasiados intentos. Espera 15 minutos.')
    const u = db.get('SELECT id, password FROM users WHERE email = ?', email)
    if (!await checkPassword(String(b.password ?? '').slice(0, 200), u?.password)) throw new ApiError(401, 'Correo o contraseña incorrectos')
    start(c, u!.id)
    return c.json({ ok: true })
  })
  app.post('/api/logout', c => { endSession(db, getCookie(c, COOKIE)); deleteCookie(c, COOKIE, { path: '/' }); return c.json({ ok: true }) })
  app.patch('/api/me', async c => {
    const me = auth(c), b = await body(c)
    db.run('UPDATE users SET name = ?, region = ?, comuna = ?, bio = ? WHERE id = ?',
      text(b, 'name', 'Nombre', 40, 2), text(b, 'region', 'Región', 60), text(b, 'comuna', 'Comuna', 60), text(b, 'bio', 'Tus gustos', 800), me)
    return c.json({ ok: true })
  })
  app.post('/api/wishes', async c => {
    const me = auth(c), b = await body(c)
    const kind = oneOf(b, 'kind', 'tipo', ['game', 'console']), platform = String(b.platform)
    if (!platformById.has(platform)) throw bad('Elige una consola del catálogo')
    if (kind === 'game' && !db.get('SELECT 1 FROM games WHERE id = ? AND platform = ?', String(b.game_id), platform)) throw bad('Elige un juego del catálogo')
    if (db.get('SELECT count(*) AS n FROM wishes WHERE user_id = ?', me)!.n >= 200) throw bad('Tu lista llegó al máximo de 200')
    db.run('INSERT OR IGNORE INTO wishes (user_id, kind, platform, game_id, created_at) VALUES (?,?,?,?,?)', me, kind, platform, kind === 'game' ? String(b.game_id) : null, Date.now())
    return c.json({ ok: true })
  })
  app.delete('/api/wishes/:id', c => { db.run('DELETE FROM wishes WHERE id = ? AND user_id = ?', id(c), auth(c)); return c.json({ ok: true }) })
  app.get('/api/users/:id', c => c.json({
    ...profile(id(c)), listings: findListings(db, c.get('me'), { user: id(c), limit: 200 }),
    reviews: db.all('SELECT r.stars, r.comment, r.created_at, u.name FROM ratings r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC LIMIT 20', id(c)),
  }))

  // ----- Catálogo -----
  const counts = new Map(db.all('SELECT platform, count(*) AS n FROM games GROUP BY platform').map(r => [r.platform, r.n]))
  const catalog = platforms.map(p => ({ ...p, games: counts.get(p.id) ?? 0 }))
  app.get('/api/platforms', c => { c.header('Cache-Control', 'public, max-age=3600'); return c.json(catalog) })
  app.get('/api/games', c => {
    const q = c.req.query()
    return c.json(searchGames(db, (q.q ?? '').slice(0, 100), q.platform ?? '', int(q.limit, 30, 60), int(q.offset, 0, 100_000)))
  })

  // ----- Publicaciones -----
  app.get('/api/listings', c => {
    const q = c.req.query()
    return c.json(findListings(db, c.get('me'), {
      q: q.q?.slice(0, 100), platform: q.platform, kind: q.kind, region: q.region, accepts: q.accepts,
      match: q.match === '1' && !!c.get('me'), before: int(q.before, 0, Number.MAX_SAFE_INTEGER), limit: 24,
    }))
  })
  app.get('/api/listings/:id', c => {
    const me = c.get('me'), l = getListing(db, me, id(c))
    const open = me && db.get(`SELECT id FROM trades WHERE listing_id = ? AND proposer_id = ? AND status = 'pending'`, l.id, me)
    return c.json({ ...l, owner: profile(l.user_id), open_trade: open ? open.id : null })
  })
  app.post('/api/listings', async c => c.json({ id: createListing(db, auth(c), await body(c), opt.uploads) }))
  app.put('/api/listings/:id', async c => { updateListing(db, auth(c), id(c), await body(c), opt.uploads); return c.json({ id: id(c) }) })
  app.post('/api/listings/:id/status', async c => {
    const me = auth(c)
    setListingStatus(db, me, id(c), oneOf(await body(c), 'status', 'estado', ['active', 'paused', 'removed']))
    return c.json({ ok: true })
  })
  app.post('/api/uploads', async c => {
    const me = auth(c)
    if (!uploadLimit(String(me))) throw new ApiError(429, 'Subiste muchas fotos. Intenta más tarde.')
    const len = Number(c.req.header('content-length'))
    if (!len || len > MAX_PHOTO) throw new ApiError(413, 'La foto es muy pesada')
    const buf = Buffer.from(await c.req.arrayBuffer())
    const ext = buf.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : buf.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
      : buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null
    if (!ext || buf.length > MAX_PHOTO) throw bad('Sube una foto JPG, PNG o WebP')
    const name = `${randomBytes(16).toString('hex')}.${ext}`
    await writeFile(join(opt.uploads, name), buf)
    return c.json({ name })
  })
  app.get('/fotos/:name', async c => {
    const m = /^[a-f0-9]{32}\.(jpg|png|webp)$/.exec(c.req.param('name'))
    const buf = m && await readFile(join(opt.uploads, m[0])).catch(() => null)
    if (!buf) return c.text('No encontrada', 404)
    return c.body(new Uint8Array(buf), 200, { 'Content-Type': m[1] === 'jpg' ? 'image/jpeg' : `image/${m[1]}`, 'Cache-Control': 'public, max-age=31536000, immutable' })
  })

  // ----- Tratos -----
  app.get('/api/trades', c => c.json(trades.listTrades(db, auth(c))))
  app.post('/api/trades', async c => c.json({ id: trades.createTrade(db, auth(c), await body(c)) }))
  app.get('/api/trades/:id', c => c.json(trades.getTrade(db, auth(c), id(c))))
  const action = (path: string, fn: (db: Db, me: number, id: number, b: Record<string, unknown>) => void) =>
    app.post(`/api/trades/:id/${path}`, async c => { const me = auth(c); fn(db, me, id(c), await body(c)); return c.json(trades.getTrade(db, me, id(c))) })
  action('counter', trades.counter); action('accept', trades.accept); action('close', trades.close)
  action('complete', trades.complete); action('messages', trades.say); action('rating', trades.rate)

  app.all('/api/*', c => c.json({ error: 'No encontrado' }, 404))
  return app
}
