import * as covers from './covers.ts'
import { ACCESSORIES } from './kinds.ts'
import { searchable } from './text.ts'
import * as premium from './premium.ts'
import { valueOf } from './values.ts'
import { notify } from './notify.ts'
import { queueMessages, type Sms } from './messages.ts'
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { SESSION_MS, checkPassword, createSession, endSession, hashPassword, limiter, sessionUser } from './auth.ts'
import type { Db } from './store.ts'
import { ApiError, bad, oneOf, text } from './errors.ts'
import { createListing, findListings, getListing, searchGames, setListingStatus, updateListing } from './listings.ts'
import { platformById, platforms } from './platforms.ts'
import * as admins from './admin.ts'
import { getRates } from './rates.ts'
import * as support from './support.ts'
import * as checkout from './checkout.ts'
import { alertCount, latestAlert, listAlerts, readAlerts } from './notify.ts'
import * as trades from './trades.ts'

type Env = { Variables: { me: number | null } }
export type Photos = { save(name: string, data: Uint8Array<ArrayBuffer>): Promise<void>; read(name: string): Promise<Uint8Array<ArrayBuffer> | null>; has(name: string): boolean }
type Options = { photos: Photos; secureCookies: boolean; testPayments?: boolean; sms?: Sms; clientIp?: (c: Context) => string; counts?: Map<string, number> }
const COOKIE = 'sesion'
// Orígenes de la app instalada (Android y iPhone). Usan token en vez de cookie.
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost']
const MAX_PHOTO = 4 * 1024 * 1024
const tokenOf = (c: Context) => c.req.header('authorization')?.replace(/^Bearer /, '') ?? getCookie(c, COOKIE)
/** Teléfono obligatorio. Un celular chileno de 9 dígitos se guarda con +56. */
function phoneOf(b: Record<string, unknown>) {
  const raw = text(b, 'phone', 'Teléfono', 30, 1).replace(/[\s().-]/g, '')
  const phone = /^9\d{8}$/.test(raw) ? `+56${raw}` : /^569\d{8}$/.test(raw) ? `+${raw}` : raw
  if (!/^\+\d{8,15}$/.test(phone)) throw bad('Revisa el teléfono, por ejemplo +56 9 1234 5678')
  return phone
}
const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), x => x.toString(16).padStart(2, '0')).join('')
const int = (v: string | undefined, dflt: number, max: number) => Math.min(Math.max(Math.trunc(Number(v)) || dflt, 0), max)

export function createApp(db: Db, opt: Options) {
  const app = new Hono<Env>()
  const ip = opt.clientIp ?? (() => 'local')
  const codeLimit = limiter(3, 15 * 60e3)
  const loginLimit = limiter(10, 15 * 60e3), signupLimit = limiter(10, 60 * 60e3), uploadLimit = limiter(80, 60 * 60e3)
  const writeLimit = limiter(60, 60e3)
  let swept = 0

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
  app.use('/api/*', cors({ origin: APP_ORIGINS, allowHeaders: ['Content-Type', 'Authorization', 'X-App'], maxAge: 86400 }))
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET') {
      // CSRF: además de SameSite=Lax, el origen debe ser el mismo sitio.
      const origin = c.req.header('origin')
      if (origin && !APP_ORIGINS.includes(origin) && URL.parse(origin)?.host !== c.req.header('host')) throw new ApiError(403, 'Origen no permitido')
    }
    c.set('me', sessionUser(db, tokenOf(c)))
    if (c.req.method !== 'GET' && !writeLimit(String(c.get('me') ?? ip(c)))) throw new ApiError(429, 'Vas muy rápido. Espera un momento.')
    c.header('Cache-Control', 'no-store')
    // Cierra los tratos cuyo plazo venció, como máximo una vez por minuto.
    if (Math.abs(Date.now() - swept) > 60_000) { swept = Date.now(); checkout.autoRelease(db) }
    await next()
  })
  const auth = (c: Context<Env>) => { const me = c.get('me'); if (!me) throw new ApiError(401, 'Inicia sesión para continuar'); return me }
  /** Para publicar y negociar, la cuenta tiene que estar aprobada y vigente. */
  const member = (c: Context<Env>) => {
    const me = auth(c), { state, phone } = db.get('SELECT state, phone FROM users WHERE id = ?', me)!
    if (!phone) throw new ApiError(403, 'Agrega tu teléfono en Perfil, “Cambiar teléfono”, para seguir.')
    if (state === 'pendiente') throw new ApiError(403, 'Tu cuenta está en revisión. Te avisaremos cuando se apruebe.')
    if (state === 'baja') throw new ApiError(403, 'Tu cuenta está dada de baja. Escríbenos desde Ayuda.')
    return me
  }
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    if (Number(c.req.header('content-length') ?? 0) > 64_000) throw new ApiError(413, 'Demasiados datos')
    const b = await c.req.json().catch(() => null)
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Solicitud inválida')
    return b as Record<string, unknown>
  }
  const id = (c: Context) => { const n = Number(c.req.param('id')); if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(404, 'No encontrado'); return n }
  const start = (c: Context, user: number) => {
    const token = createSession(db, user)
    if (c.req.header('x-app')) return c.json({ ok: true, token })
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: opt.secureCookies, maxAge: SESSION_MS / 1000 })
    return c.json({ ok: true })
  }

  const profile = (uid: number) => {
    const u = db.get('SELECT id, name, region, comuna, bio, created_at, phone <> \'\' AS verified FROM users WHERE id = ?', uid)
    if (!u) throw new ApiError(404, 'Usuario no encontrado')
    const r = db.get('SELECT count(*) AS n, avg(stars) AS stars FROM ratings WHERE to_id = ?', uid)!
    return {
      ...u, rating: r.n ? Math.round(r.stars * 10) / 10 : null, ratings: r.n,
      completed: db.get(`SELECT count(*) AS n FROM trades WHERE status = 'completed' AND ? IN (owner_id, proposer_id)`, uid)!.n,
      wishes: db.all(`SELECT w.id, w.kind, w.platform, w.game_id, w.detail, w.rare, g.title, g.year FROM wishes w LEFT JOIN games g ON g.id = w.game_id WHERE w.user_id = ? ORDER BY w.id DESC`, uid),
    }
  }

  // ----- Códigos por mensaje de texto -----
  const canSendCodes = () => { if (!opt.sms && !opt.testPayments) throw new ApiError(503, 'Por ahora no podemos enviar códigos. Intenta más tarde.') }
  /** Guarda lo que se quiere hacer y manda el código al teléfono. Sin servicio de SMS en modo de prueba, lo devuelve. */
  async function sendCode(to: string, data: object) {
    if (!codeLimit(to)) throw new ApiError(429, 'Ya te enviamos varios códigos. Espera unos minutos.')
    const ticket = hex(16), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
    db.run('DELETE FROM signups WHERE expires < ?', Date.now())
    db.run('INSERT INTO signups (ticket, data, code_hash, expires) VALUES (?,?,?,?)', ticket, JSON.stringify(data), await hashPassword(code), Date.now() + 10 * 60e3)
    if (opt.sms) await opt.sms(to, `Tu código de Gms4All es ${code}. Vence en 10 minutos.`).catch(e => { console.error(e); throw new ApiError(503, 'No pudimos enviar el código. Intenta de nuevo.') })
    return { ticket, to, ...(!opt.sms && { test_code: code }) }
  }
  /** Comprueba el código y entrega lo guardado. Sirve una sola vez. */
  async function takeCode(b: Record<string, unknown>, mine: (data: any) => boolean) {
    const ticket = String(b.ticket ?? ''), row = db.get('SELECT * FROM signups WHERE ticket = ?', ticket)
    const data = row && JSON.parse(row.data)
    if (!row || !mine(data) || row.expires < Date.now() || row.tries >= 5) throw new ApiError(410, 'El código venció. Pide uno nuevo.')
    db.run('UPDATE signups SET tries = tries + 1 WHERE ticket = ?', ticket)
    if (!await checkPassword(String(b.code ?? '').trim().slice(0, 12), row.code_hash)) throw bad('El código no coincide')
    db.run('DELETE FROM signups WHERE ticket = ?', ticket)
    return data
  }

  // ----- Cuenta -----
  /** Un teléfono, una cuenta: también las dadas de baja conservan el suyo. */
  const freePhone = (phone: string) => {
    if (!db.get('SELECT 1 FROM users WHERE phone = ?', phone)) return
    const { support } = admins.getSettings(db)
    throw new ApiError(409, 'Ya existe una cuenta con ese teléfono' + (support ? `. Si el número es tuyo, escríbenos a ${support}` : ''), { support })
  }
  app.get('/api/me', c => {
    const me = c.get('me')
    if (!me) return c.json({ user: null })
    return c.json({ user: { ...profile(me), ...db.get<Record<string, string>>('SELECT email, phone, admin, state, premium_until FROM users WHERE id = ?', me)! }, unread: trades.unreadCount(db, me), alerts: alertCount(db, me), latest: latestAlert(db, me) })
  })
  app.post('/api/register', async c => {
    const b = await body(c)
    const email = text(b, 'email', 'Correo', 200, 1).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Revisa el correo')
    const phone = phoneOf(b)
    const name = text(b, 'name', 'Nombre', 40, 2), region = text(b, 'region', 'Región', 60), comuna = text(b, 'comuna', 'Comuna', 60)
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200) throw bad('La contraseña necesita al menos 8 caracteres')
    canSendCodes()
    if (!signupLimit(ip(c))) throw new ApiError(429, 'Demasiadas cuentas nuevas desde tu conexión. Intenta más tarde.')
    const hash = await hashPassword(b.password)
    if (db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new ApiError(409, 'Ya existe una cuenta con ese correo')
    freePhone(phone)
    return c.json(await sendCode(phone, { email, password: hash, name, phone, region, comuna }))
  })
  app.post('/api/register/verify', async c => {
    const u = await takeCode(await body(c), data => !data.user)
    if (db.get('SELECT 1 FROM users WHERE email = ?', u.email)) throw new ApiError(409, 'Ya existe una cuenta con ese correo')
    freePhone(u.phone)
    const state = admins.getSettings(db).approve ? 'pendiente' : 'activo'
    return start(c, db.insert('INSERT INTO users (email, password, name, phone, region, comuna, created_at, state) VALUES (?,?,?,?,?,?,?,?)', u.email, u.password, u.name, u.phone, u.region, u.comuna, Date.now(), state))
  })
  app.post('/api/login', async c => {
    const b = await body(c)
    const email = String(b.email ?? '').trim().toLowerCase()
    if (!loginLimit(`${ip(c)} ${email}`)) throw new ApiError(429, 'Demasiados intentos. Espera 15 minutos.')
    const u = db.get('SELECT id, password FROM users WHERE email = ?', email)
    if (!await checkPassword(String(b.password ?? '').slice(0, 200), u?.password)) throw new ApiError(401, 'Correo o contraseña incorrectos')
    return start(c, u!.id)
  })
  app.post('/api/logout', c => { endSession(db, tokenOf(c)); deleteCookie(c, COOKIE, { path: '/' }); return c.json({ ok: true }) })
  app.patch('/api/me', async c => {
    const me = auth(c), b = await body(c)
    if (b.phone !== undefined && phoneOf(b) !== db.get('SELECT phone FROM users WHERE id = ?', me)!.phone) throw new ApiError(409, 'El teléfono se cambia con un código, en “Cambiar teléfono”')
    db.run('UPDATE users SET name = ?, region = ?, comuna = ?, bio = ? WHERE id = ?',
      text(b, 'name', 'Nombre', 40, 2), text(b, 'region', 'Región', 60), text(b, 'comuna', 'Comuna', 60), text(b, 'bio', 'Tus gustos', 800), me)
    return c.json({ ok: true })
  })
  // Cambiar el teléfono pide la contraseña y un código en el número nuevo; queda registrado y se avisa.
  app.post('/api/me/phone', async c => {
    const me = auth(c), b = await body(c), u = db.get('SELECT email, password, phone, state FROM users WHERE id = ?', me)!
    // Si no, quien está de baja liberaría su número para abrir otra cuenta.
    if (u.state === 'baja') throw new ApiError(403, 'Tu cuenta está dada de baja. Escríbenos desde Ayuda.')
    canSendCodes()
    const phone = phoneOf(b)
    if (phone === u.phone) throw bad('Ese ya es tu número')
    if (!loginLimit(`${ip(c)} ${u.email}`)) throw new ApiError(429, 'Demasiados intentos. Espera 15 minutos.')
    if (!await checkPassword(String(b.password ?? '').slice(0, 200), u.password)) throw bad('La contraseña no es correcta')
    freePhone(phone)
    return c.json(await sendCode(phone, { user: me, phone }))
  })
  app.post('/api/me/phone/verify', async c => {
    const me = auth(c), { phone } = await takeCode(await body(c), data => data.user === me)
    const u = db.get('SELECT name, phone FROM users WHERE id = ?', me)!
    freePhone(phone)
    db.tx(() => {
      db.run('UPDATE users SET phone = ? WHERE id = ?', phone, me)
      db.run('INSERT INTO phone_changes (user_id, old_phone, new_phone, created_at) VALUES (?,?,?,?)', me, u.phone, phone, Date.now())
      notify(db, me, null, 'Cambiaste tu teléfono', 'Si no fuiste tú, escríbenos desde Ayuda.')
      queueMessages(db, me, { name: u.name, subject: 'Cambió el teléfono de tu cuenta (Gms4All)', link: '/ayuda', body: `El teléfono de tu cuenta ahora termina en ${phone.slice(-4)}. Si no fuiste tú, escríbenos desde Ayuda.` }, 'email')
      for (const a of db.all('SELECT id FROM users WHERE admin = 1')) notify(db, a.id, null, `${u.name} cambió su teléfono`, `De ${u.phone} a ${phone}`)
    })
    return c.json({ ok: true })
  })
  app.post('/api/wishes', async c => {
    const me = auth(c), b = await body(c)
    const kind = oneOf(b, 'kind', 'tipo', ['game', 'console', 'accessory']), platform = String(b.platform), rare = b.rare === true
    if (!platformById.has(platform)) throw bad('Elige una consola del catálogo')
    const gameId = kind === 'game' && b.game_id ? String(b.game_id) : null
    if (gameId && !db.get('SELECT 1 FROM games WHERE id = ? AND platform = ?', gameId, platform)) throw bad('Elige un juego del catálogo')
    // Un accesorio común se busca por su tipo; todo lo demás, por el juego del catálogo o por lo escrito.
    const detail = kind === 'accessory' && !rare ? oneOf(b, 'detail', 'tipo de accesorio', ACCESSORIES) : text(b, 'detail', 'qué buscas', 80, !gameId && (rare || kind === 'game') ? 3 : 0)
    const norm = gameId || (kind === 'accessory' && !rare) ? '' : searchable(detail)
    if (rare && !gameId && !norm) throw bad('Describe lo que buscas con palabras')
    if (db.get('SELECT count(*) AS n FROM wishes WHERE user_id = ?', me)!.n >= 200) throw bad('Tu lista llegó al máximo de 200')
    db.run('INSERT OR IGNORE INTO wishes (user_id, kind, platform, game_id, detail, norm, rare, created_at) VALUES (?,?,?,?,?,?,?,?)', me, kind, platform, gameId, detail, norm, +rare, Date.now())
    return c.json({ ok: true })
  })
  // Lo difícil de encontrar que buscan otras personas, por si alguien lo tiene.
  app.get('/api/wishes/rare', c => c.json(db.all(`SELECT w.id, w.kind, w.platform, w.game_id, w.detail, w.rare, g.title, g.year, u.id AS user_id, u.name AS user_name
    FROM wishes w JOIN users u ON u.id = w.user_id LEFT JOIN games g ON g.id = w.game_id WHERE w.rare = 1 AND u.state = 'activo' AND w.user_id <> ? ORDER BY w.id DESC LIMIT 40`, auth(c))))
  app.delete('/api/wishes/:id', c => { db.run('DELETE FROM wishes WHERE id = ? AND user_id = ?', id(c), auth(c)); return c.json({ ok: true }) })
  app.get('/api/users/:id', c => c.json({
    ...profile(id(c)), listings: findListings(db, c.get('me'), { user: id(c), limit: 200 }),
    reviews: db.all('SELECT r.stars, r.comment, r.created_at, u.name FROM ratings r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC LIMIT 20', id(c)),
  }))

  // ----- Catálogo -----
  const counts = opt.counts ?? new Map<string, number>(db.all('SELECT platform, count(*) AS n FROM games GROUP BY platform').map(r => [r.platform, r.n]))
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
      q: q.q?.slice(0, 100), platform: q.platform, family: q.family, featured: q.featured === '1', kind: q.kind, region: q.region, accepts: q.accepts,
      match: q.match === '1' && !!c.get('me'), before: int(q.before, 0, Number.MAX_SAFE_INTEGER), limit: q.featured === '1' ? 60 : 24,
    }))
  })
  app.get('/api/listings/:id', c => {
    const me = c.get('me'), l = getListing(db, me, id(c))
    const open = me && db.get(`SELECT id FROM trades WHERE listing_id = ? AND proposer_id = ? AND status = 'pending'`, l.id, me)
    return c.json({ ...l, owner: profile(l.user_id), open_trade: open ? open.id : null })
  })
  app.post('/api/listings', async c => {
    const me = member(c), data = await body(c)
    premium.checkListingLimit(db, me)
    const lid = createListing(db, me, data, opt.photos.has)
    premium.alertWishes(db, lid)
    return c.json({ id: lid })
  })
  app.get('/api/premium', c => c.json({ plan: premium.getPlan(db), until: c.get('me') ? premium.premiumUntil(db, c.get('me')!) : 0, test: !!opt.testPayments }))
  app.post('/api/premium', c => {
    const me = member(c)
    // Sin pasarela de pago conectada no se puede cobrar.
    if (!opt.testPayments) throw new ApiError(503, 'Todavía no podemos cobrar Premium. Intenta más adelante.')
    premium.subscribe(db, me)
    return c.json({ ok: true })
  })
  app.put('/api/listings/:id', async c => { updateListing(db, member(c), id(c), await body(c), opt.photos.has); return c.json({ id: id(c) }) })
  app.post('/api/listings/:id/status', async c => {
    const me = auth(c)
    const status = oneOf(await body(c), 'status', 'estado', ['active', 'paused', 'removed'])
    if (status === 'active' && db.get(`SELECT 1 FROM listings WHERE id = ? AND user_id = ? AND status = 'paused'`, id(c), me)) premium.checkListingLimit(db, me)
    setListingStatus(db, me, id(c), status)
    return c.json({ ok: true })
  })
  app.post('/api/uploads', async c => {
    const me = auth(c)
    if (!uploadLimit(String(me))) throw new ApiError(429, 'Subiste muchas fotos. Intenta más tarde.')
    const len = Number(c.req.header('content-length'))
    if (!len || len > MAX_PHOTO) throw new ApiError(413, 'La foto es muy pesada')
    const b = new Uint8Array(await c.req.arrayBuffer())
    const starts = (sig: string, at = 0) => [...sig].every((ch, i) => b[at + i] === ch.charCodeAt(0))
    const ext = starts('\xff\xd8\xff') ? 'jpg' : starts('\x89PNG') ? 'png' : starts('RIFF') && starts('WEBP', 8) ? 'webp' : null
    if (!ext || b.length > MAX_PHOTO) throw bad('Sube una foto JPG, PNG o WebP')
    const name = `${hex(16)}.${ext}`
    await opt.photos.save(name, b)
    return c.json({ name })
  })
  app.get('/fotos/:name', async c => {
    const m = /^[a-f0-9]{32}\.(jpg|png|webp)$/.exec(c.req.param('name'))
    const buf = m && await opt.photos.read(m[0])
    if (!buf) return c.text('No encontrada', 404)
    return c.body(buf, 200, { 'Content-Type': m[1] === 'jpg' ? 'image/jpeg' : `image/${m[1]}`, 'Cache-Control': 'public, max-age=31536000, immutable' })
  })

  // ----- Avisos -----
  app.get('/api/notifications', c => c.json(listAlerts(db, auth(c))))
  app.post('/api/notifications/read', c => { readAlerts(db, auth(c)); return c.json({ ok: true }) })

  // ----- Comisiones y apariencia -----
  app.get('/api/rates', c => c.json(getRates(db)))
  // Lo que la página de respaldo puede prometer depende de lo que esté activado.
  app.get('/api/backing', c => c.json({ review: admins.getSettings(db).review }))
  // Valor de mercado de lo que se está poniendo sobre la mesa al armar una oferta.
  app.get('/api/values', c => {
    auth(c)
    const ids = [...new Set((c.req.query('ids') ?? '').split(',').map(Number))].filter(n => Number.isSafeInteger(n) && n > 0).slice(0, 40)
    return c.json(ids.flatMap(n => {
      const l = db.get(`SELECT * FROM listings WHERE id = ? AND status IN ('active','reserved')`, n)
      return l ? [{ listing_id: n, ...valueOf(db, l as any) }] : []
    }))
  })
  app.get('/api/look', c => c.json(admins.getLook(db)))

  // ----- Soporte -----
  app.get('/api/tickets', c => c.json(support.myTickets(db, auth(c))))
  app.post('/api/tickets', async c => c.json({ id: support.createTicket(db, auth(c), await body(c)) }))
  app.get('/api/tickets/:id', c => c.json(support.getTicket(db, auth(c), id(c))))
  app.post('/api/tickets/:id/messages', async c => { const me = auth(c); support.reply(db, me, id(c), await body(c)); return c.json(support.getTicket(db, me, id(c))) })
  app.post('/api/tickets/:id/status', async c => { const me = auth(c); support.setTicketStatus(db, me, id(c), await body(c)); return c.json(support.getTicket(db, me, id(c))) })

  // ----- Administración -----
  const admin = (c: Context<Env>) => { const me = auth(c); admins.requireAdmin(db, me); return me }
  app.get('/api/admin', c => { admin(c); return c.json(admins.overview(db)) })
  app.get('/api/admin/covers', c => { admin(c); return c.json(covers.coverList(db, (c.req.query('q') ?? '').slice(0, 60))) })
  app.put('/api/admin/covers/:game', async c => {
    const me = admin(c), name = String((await body(c)).name ?? ''), game = db.get('SELECT id, title FROM games WHERE id = ?', c.req.param('game'))
    if (!game) throw new ApiError(404, 'Juego no encontrado')
    if (name && !opt.photos.has(name)) throw bad('Sube la imagen de nuevo')
    if (name) covers.setCover(db, String(game.id), name, 'admin')
    else db.run('DELETE FROM game_covers WHERE game_id = ?', game.id)
    admins.log(db, me, `${name ? 'Cambió' : 'Quitó'} la carátula de ${game.title}`)
    return c.json({ ok: true })
  })
  app.get('/api/admin/users', c => { admin(c); return c.json(admins.users(db, (c.req.query('q') ?? '').slice(0, 60))) })
  app.get('/api/admin/listings', c => { admin(c); return c.json(admins.listings(db, (c.req.query('q') ?? '').slice(0, 60))) })
  const change = (method: 'post' | 'put', path: string, fn: (me: number, c: Context<Env>, b: Record<string, unknown>) => void) =>
    app[method](`/api/admin/${path}`, async c => { const me = admin(c); fn(me, c, await body(c)); return c.json(admins.overview(db)) })
  change('put', 'rates', (me, _, b) => admins.saveRates(db, me, b))
  change('put', 'settings', (me, _, b) => admins.saveSettings(db, me, b))
  change('put', 'look', (me, _, b) => admins.setLook(db, me, b, opt.photos.has))
  change('post', 'announce', (me, _, b) => admins.announce(db, me, b))
  change('post', 'users/:id', (me, c, b) => admins.setUserState(db, me, id(c), b))
  change('post', 'listings/:id/remove', (me, c, b) => admins.removeListing(db, me, id(c), b))
  change('post', 'users/:id/free-phone', (me, c) => admins.freePhone(db, me, id(c)))
  change('put', 'prices', (me, _, b) => admins.savePrice(db, me, b))
  change('post', 'reimbursements/:id', (me, c, b) => admins.freightDecision(db, me, id(c), b))
  change('post', 'trades/:id/release', (me, c) => admins.approveRelease(db, me, id(c)))
  change('post', 'trades/:id/resolve', (me, c, b) => admins.resolve(db, me, id(c), b))

  // ----- Tratos -----
  app.get('/api/trades', c => c.json(trades.listTrades(db, auth(c))))
  app.post('/api/trades', async c => c.json({ id: trades.createTrade(db, member(c), await body(c)) }))
  const view = (me: number, trade: number) => ({ ...trades.getTrade(db, me, trade), test_payments: !!opt.testPayments })
  app.get('/api/trades/:id', c => c.json(view(auth(c), id(c))))
  const action = (path: string, fn: (db: Db, me: number, id: number, b: Record<string, unknown>) => void) =>
    app.post(`/api/trades/:id/${path}`, async c => { const me = auth(c); fn(db, me, id(c), await body(c)); return c.json(view(me, id(c))) })
  const active = (fn: typeof trades.counter) => (db: Db, me: number, id: number, b: Record<string, unknown>) => {
    if (db.get('SELECT state FROM users WHERE id = ?', me)!.state !== 'activo') throw new ApiError(403, 'Tu cuenta no puede negociar ahora. Escríbenos desde Ayuda.')
    fn(db, me, id, b)
  }
  action('counter', active(trades.counter)); action('accept', active(trades.accept)); action('close', trades.close)
  action('complete', (db, me, id) => { trades.complete(db, me, id); checkout.announceDeadline(db, id) }); action('messages', trades.say); action('rating', trades.rate)
  action('pay', (db, me, id) => checkout.pay(db, me, id, !!opt.testPayments))
  action('address', checkout.setAddress); action('ship', (db, me, id, b) => checkout.ship(db, me, id, b, opt.photos.has)); action('dispute', checkout.dispute); action('solved', checkout.withdrawDispute); action('received', checkout.received); action('freight', (db, me, id, b) => trades.askFreight(db, me, id, b, opt.photos.has)); action('delivered', (db, me, id, b) => checkout.delivered(db, me, id, b, opt.photos.has))

  app.all('/api/*', c => c.json({ error: 'No encontrado' }, 404))
  return app
}
