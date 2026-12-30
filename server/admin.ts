import { decideFreight, getPlan, overviewPremium, type Plan } from './premium.ts'
import { clearPrice, priceList, setPrice } from './values.ts'
// Vista de quien administra la plataforma. La marca de administrador solo se pone desde el servidor (scripts/admin.ts).
import type { Db } from './store.ts'
import { ApiError, bad, oneOf, text, amount } from './errors.ts'
import { notify } from './notify.ts'
import { getRates, setRates } from './rates.ts'
import { allTickets } from './support.ts'
import { isLate, resolveDispute } from './checkout.ts'
import { HOLIDAYS, clp } from './kinds.ts'
import { event, refundMoney, releaseMoney, type Trade } from './trades.ts'

type Body = Record<string, unknown>
export function requireAdmin(db: Db, me: number) {
  if (!db.get('SELECT 1 FROM users WHERE id = ? AND admin = 1', me)) throw new ApiError(403, 'Solo para administración')
}
const meta = (db: Db, key: string) => { const r = db.get('SELECT value FROM meta WHERE key = ?', key); return r ? JSON.parse(r.value) : null }
const setMeta = (db: Db, key: string, v: unknown) => db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)', key, JSON.stringify(v))
export const log = (db: Db, me: number, action: string) => db.run('INSERT INTO admin_log (admin_id, action, created_at) VALUES (?,?,?)', me, action.slice(0, 200), Date.now())

export type Settings = { approve: boolean; review: boolean; holidays: string[]; support: string; premium: Plan }
export const getSettings = (db: Db): Settings => ({ approve: false, review: true, support: '', holidays: HOLIDAYS, ...meta(db, 'settings'), premium: getPlan(db) })

/** Apariencia que la administración puede cambiar. Vacío: se usa la que trae la app. */
export const SLOTS = ['portada', 'inicio', 'catalogo', 'publicar', 'tratos', 'perfil', 'avisos', 'publicacion', 'registro'] as const
/** Una diapositiva del banner del inicio: la administración lo usa para informar o hacer publicidad. */
export type Slide = { title: string; text: string; image: string; link: string }
export const getLook = (db: Db): { fondos: Record<string, string>; level: number | null; slides: Slide[] | null } => ({ fondos: {}, level: null, slides: null, ...meta(db, 'look') })
export function setLook(db: Db, me: number, b: Body, hasPhoto: (name: string) => boolean) {
  const fondos: Record<string, string> = {}
  const image = (v: unknown): v is string => typeof v === 'string' && (/^(f0[1-6]|ninguno)$/.test(v) || (/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(v) && hasPhoto(v)))
  for (const [slot, v] of Object.entries((b.fondos ?? {}) as Record<string, unknown>)) {
    if (!(SLOTS as readonly string[]).includes(slot) || typeof v !== 'string') throw bad('Fondo desconocido')
    if (!image(v)) throw bad('Imagen inválida')
    fondos[slot] = v
  }
  const level = b.level == null ? null : Number(b.level)
  if (level !== null && !(level >= 0 && level <= 60)) throw bad('La intensidad va de 0 a 60')
  let slides: Slide[] | null = null
  if (b.slides != null) {
    if (!Array.isArray(b.slides) || !b.slides.length || b.slides.length > 8) throw bad('El banner lleva entre 1 y 8 diapositivas')
    slides = (b.slides as Body[]).map(x => {
      const link = text(x, 'link', 'Enlace', 200)
      // Una pantalla de la app, o una dirección segura (publicidad).
      if (link && !/^\/(?![\/\\])[^\s]*$/.test(link) && !/^https:\/\/[^\s]+$/.test(link)) throw bad('El enlace debe empezar con / o con https://')
      if (!image(x.image)) throw bad('Imagen inválida')
      return { title: text(x, 'title', 'Título de la diapositiva', 40, 2), text: text(x, 'text', 'Texto de la diapositiva', 90), image: x.image, link }
    })
  }
  setMeta(db, 'look', { fondos, level, slides })
  log(db, me, 'Cambió la apariencia')
}
export function saveSettings(db: Db, me: number, b: Body) {
  const next = getSettings(db)
  if (b.approve !== undefined) {
    next.approve = b.approve === true
    log(db, me, next.approve ? 'Activó la aprobación de cuentas nuevas' : 'Desactivó la aprobación de cuentas nuevas')
  }
  if (b.review !== undefined) {
    next.review = b.review === true
    log(db, me, next.review ? 'Activó la revisión de cada pago' : 'Desactivó la revisión de cada pago')
  }
  if (b.support !== undefined) {
    const v = text(b, 'support', 'Contacto de soporte', 100)
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !/^\+?[\d\s().-]{8,20}$/.test(v)) throw bad('Escribe un correo o un número de WhatsApp')
    // Un celular chileno sin +56 daría un enlace de WhatsApp que no abre.
    const digits = v.replace(/[\s().-]/g, '')
    next.support = v.includes('@') ? v : /^9\d{8}$/.test(digits) ? `+56${digits}` : /^569\d{8}$/.test(digits) ? `+${digits}` : v
    log(db, me, v ? `Cambió el contacto de soporte a ${v}` : 'Quitó el contacto de soporte')
  }
  if (b.premium !== undefined) {
    const p = (b.premium ?? {}) as Body
    const n = (key: keyof Plan, label: string, max: number) => { const v = amount(p[key], label); if (v > max) throw bad(`${label}: máximo ${max}`); return v }
    next.premium = { price: n('price', 'Precio mensual', 100_000), free_shipments: n('free_shipments', 'Envíos gratis al mes', 30), ship_cap: n('ship_cap', 'Tope por envío', 50_000), free_listings: n('free_listings', 'Publicaciones sin Premium', 500) }
    if (!next.premium.price || !next.premium.free_listings) throw bad('El precio y las publicaciones deben ser mayores que cero')
    log(db, me, `Premium: ${clp(next.premium.price)} al mes, ${next.premium.free_shipments} envíos de hasta ${clp(next.premium.ship_cap)}`)
  }
  if (b.holidays !== undefined) {
    const list = b.holidays
    if (!Array.isArray(list) || list.length > 100 || !list.every(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)))) throw bad('Escribe cada feriado como año-mes-día, por ejemplo 2027-09-17')
    next.holidays = [...new Set(list as string[])].sort()
    log(db, me, 'Actualizó los feriados')
  }
  setMeta(db, 'settings', next)
}
export function saveRates(db: Db, me: number, b: Body) {
  setRates(db, b)
  const r = getRates(db)
  log(db, me, `Porcentajes: venta ${r.sale}, intercambio ${r.swap}, garantía ${r.deposit}; ${r.levels.map(l => `${l.name} +${l.extra}`).join(', ')}`)
}

export function users(db: Db, q: string) {
  const like = `%${q.replace(/[%_]/g, '')}%`
  const history = (id: number) => db.all('SELECT old_phone, new_phone, created_at FROM phone_changes WHERE user_id = ? ORDER BY id DESC LIMIT 5', id)
  return db.all(`SELECT u.id, u.name, u.email, u.phone, u.region, u.comuna, u.state, u.created_at,
      (SELECT count(*) FROM listings l WHERE l.user_id = u.id AND l.status = 'active') AS listings,
      (SELECT count(*) FROM trades t WHERE t.status = 'completed' AND u.id IN (t.owner_id, t.proposer_id)) AS completed
    FROM users u WHERE u.admin = 0 AND (u.name LIKE ? OR u.email LIKE ?) ORDER BY (u.state = 'pendiente') DESC, u.id DESC LIMIT 100`, like, like)
    .map(u => ({ ...u, phone_changes: history(u.id) }))
}
/** Aprobar, dar de baja o reactivar. Quien está de baja puede terminar sus tratos en curso y escribir a soporte. */
export function setUserState(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const u = db.get('SELECT name, admin, state FROM users WHERE id = ?', id)
    if (!u || u.admin) throw new ApiError(404, 'Usuario no encontrado')
    const state = oneOf(b, 'state', 'estado', ['activo', 'baja'])
    db.run('UPDATE users SET state = ? WHERE id = ?', state, id)
    if (state === 'baja') for (const t of db.all<Trade>(`SELECT * FROM trades WHERE status = 'pending' AND ? IN (owner_id, proposer_id)`, id)) {
      db.run(`UPDATE trades SET status = 'cancelled' WHERE id = ?`, t.id)
      event(db, t, id, 'gone')
      notify(db, t.owner_id === id ? t.proposer_id : t.owner_id, t.id, 'Una oferta se cerró', 'La otra cuenta ya no está disponible.')
    }
    notify(db, id, null, state === 'baja' ? 'Tu cuenta fue dada de baja' : u.state === 'pendiente' ? '¡Tu cuenta fue aprobada!' : 'Tu cuenta fue reactivada', state === 'baja' ? 'Escríbenos desde Ayuda si crees que es un error.' : 'Ya puedes publicar y ofertar.')
    log(db, me, `${state === 'baja' ? 'Dio de baja' : u.state === 'pendiente' ? 'Aprobó' : 'Reactivó'} a ${u.name} (#${id})`)
  })
}
/** El número quedó en manos de otra persona (las compañías los reasignan): se quita de esta cuenta para que pueda usarse. */
export function freePhone(db: Db, me: number, id: number) {
  db.tx(() => {
    const u = db.get('SELECT name, phone, admin FROM users WHERE id = ?', id)
    if (!u || u.admin || !u.phone) throw new ApiError(404, 'Esa cuenta no tiene un número para liberar')
    db.run(`UPDATE users SET phone = '' WHERE id = ?`, id)
    db.run(`INSERT INTO phone_changes (user_id, old_phone, new_phone, created_at) VALUES (?,?,'',?)`, id, u.phone, Date.now())
    notify(db, id, null, 'Quitamos el teléfono de tu cuenta', 'Agrega tu número actual en Perfil, “Cambiar teléfono”.')
    log(db, me, `Liberó el número ${u.phone} de ${u.name} (#${id})`)
  })
}
export function savePrice(db: Db, me: number, b: Body) {
  db.tx(() => {
    const key = text(b, 'key', 'Producto', 200, 3), item = priceList(db).find(p => p.key === key)
    if (!item) throw new ApiError(404, 'Ese producto ya no está publicado')
    if (b.value === null) clearPrice(db, key)
    else {
      const value = amount(b.value, 'Valor de mercado')
      if (!value) throw bad('Escribe un valor mayor que cero')
      setPrice(db, key, value)
    }
    log(db, me, b.value === null ? `Quitó la referencia de ${item.label}` : `Fijó ${item.label} en ${clp(b.value as number)}`)
  })
}
export function freightDecision(db: Db, me: number, id: number, b: Body) {
  const ok = oneOf(b, 'action', 'decisión', ['aprobar', 'rechazar']) === 'aprobar'
  db.tx(() => {
    const r = decideFreight(db, id, ok)
    log(db, me, `${ok ? 'Aprobó' : 'Rechazó'} un reembolso de envío de ${clp(r.amount)} (trato #${r.trade_id})`)
  })
}
export function listings(db: Db, q: string) {
  return db.all(`SELECT l.id, l.title, l.platform, l.kind, l.price, l.plan, l.status, u.name AS user_name FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.status <> 'removed' AND (l.title LIKE ? OR u.name LIKE ?) ORDER BY l.id DESC LIMIT 100`, `%${q.replace(/[%_]/g, '')}%`, `%${q.replace(/[%_]/g, '')}%`)
}
export function removeListing(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const l = db.get('SELECT user_id, title, status FROM listings WHERE id = ?', id)
    if (!l || l.status === 'removed') throw new ApiError(404, 'Esta publicación ya no existe')
    if (l.status === 'reserved') throw new ApiError(409, 'Está en un trato aceptado: resuelve primero el trato')
    const reason = text(b, 'reason', 'motivo', 200, 4)
    db.run(`UPDATE listings SET status = 'removed' WHERE id = ?`, id)
    for (const t of db.all<Trade>(`SELECT * FROM trades WHERE listing_id = ? AND status = 'pending'`, id)) {
      db.run(`UPDATE trades SET status = 'cancelled' WHERE id = ?`, t.id); event(db, t, l.user_id, 'gone')
    }
    notify(db, l.user_id, null, `Retiramos tu publicación: ${l.title}`, reason)
    log(db, me, `Retiró “${l.title}”: ${reason}`)
  })
}
export function announce(db: Db, me: number, b: Body) {
  const title = text(b, 'title', 'Título', 60, 4), body = text(b, 'body', 'Mensaje', 200)
  db.tx(() => {
    for (const u of db.all('SELECT id FROM users WHERE admin = 0')) notify(db, u.id, null, title, body)
    log(db, me, `Envió un aviso a todos: ${title}`)
  })
}
/** Aprueba el dinero que esperaba revisión: pago de un trato completado o devolución de uno anulado. */
export function approveRelease(db: Db, me: number, id: number) {
  db.tx(() => {
    const t = db.get(`SELECT t.status FROM deal_money m JOIN trades t ON t.id = m.trade_id WHERE t.id = ? AND t.status IN ('completed','cancelled') AND m.status = 'held'`, id)
    if (!t) throw new ApiError(409, 'Ese trato no tiene dinero esperando aprobación')
    const refund = t.status === 'cancelled'
    ;(refund ? refundMoney : releaseMoney)(db, id)
    log(db, me, `Trato #${id}: aprobó la ${refund ? 'devolución' : 'liberación'} del dinero`)
  })
}
export function resolve(db: Db, me: number, id: number, b: Body) {
  const action = oneOf(b, 'action', 'decisión', ['liberar', 'devolver', 'incumplio'])
  const offender = action === 'incumplio' ? Number(b.user_id) : undefined
  db.tx(() => {
    resolveDispute(db, id, action, offender)
    // Quien no cumple queda fuera de la plataforma.
    if (offender) setUserState(db, me, offender, { state: 'baja' })
    log(db, me, `Trato #${id}: ${action === 'liberar' ? 'liberó el pago' : action === 'devolver' ? 'anuló y devolvió' : `anuló porque no cumplió la persona #${offender}`}`)
  })
}

export function overview(db: Db) {
  const count = (sql: string): number => db.get(sql)!.n
  const sum = (column: string, where: string) => count(`SELECT COALESCE(sum(${column}), 0) AS n FROM deal_money WHERE ${where}`)
  const late = new Set(db.all<Trade>(`SELECT * FROM trades WHERE status = 'accepted' AND dispute = ''`).filter(t => isLate(db, t)).map(t => t.id))
  const trades = db.all(`SELECT t.id, t.status, t.dispute, t.created_at, t.owner_id, t.proposer_id, l.title, o.name AS owner, p.name AS proposer,
      (SELECT cash FROM proposals WHERE trade_id = t.id ORDER BY id DESC LIMIT 1) AS cash
    FROM trades t JOIN listings l ON l.id = t.listing_id JOIN users o ON o.id = t.owner_id JOIN users p ON p.id = t.proposer_id
    WHERE EXISTS (SELECT 1 FROM deal_money m WHERE m.trade_id = t.id) ORDER BY (t.status IN ('completed','cancelled') AND EXISTS (SELECT 1 FROM deal_money m WHERE m.trade_id = t.id AND m.status = 'held')) DESC, (t.dispute <> '') DESC, (t.status = 'accepted') DESC, t.id DESC LIMIT 200`)
  return {
    rates: getRates(db), settings: getSettings(db), look: getLook(db),
    totals: {
      earned: sum('sale + swap', `status = 'released'`),
      pending: sum('sale + swap', `status IN ('due','held') AND trade_id IN (SELECT id FROM trades WHERE status IN ('accepted','completed'))`),
      releases: count(`SELECT count(*) AS n FROM trades t WHERE status IN ('completed','cancelled') AND EXISTS (SELECT 1 FROM deal_money m WHERE m.trade_id = t.id AND m.status = 'held')`),
      custody: sum('pay', `status = 'held'`),
      completed: count(`SELECT count(*) AS n FROM trades WHERE status = 'completed'`),
      users: count('SELECT count(*) AS n FROM users WHERE admin = 0'),
      tickets: count(`SELECT count(*) AS n FROM tickets WHERE status = 'abierto'`),
      disputes: count(`SELECT count(*) AS n FROM trades WHERE status = 'accepted' AND dispute <> ''`),
      late: late.size,
      waiting: count(`SELECT count(*) AS n FROM users WHERE state = 'pendiente'`),
    },
    tickets: allTickets(db),
    premium: overviewPremium(db), prices: priceList(db),
    messages: db.all('SELECT m.id, m.channel, m.to_address, m.subject, m.status, m.error, m.created_at, u.name FROM outbox m JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 60'),
    trades: trades.map(t => ({ ...t, late: late.has(t.id), release: (t.status === 'completed' || t.status === 'cancelled') && !!db.get(`SELECT 1 FROM deal_money WHERE trade_id = ? AND status = 'held'`, t.id), photos: db.all('SELECT u.name, s.photos, s.proof FROM shipments s JOIN users u ON u.id = s.user_id WHERE s.trade_id = ?', t.id).flatMap(s => [...JSON.parse(s.photos) as string[], ...s.proof ? [s.proof as string] : []].map(file => ({ name: s.name as string, file }))), parts: db.all('SELECT u.name, u.phone, m.pay, m.payout, m.sale, m.swap, m.deposit, m.forfeit, m.status FROM deal_money m JOIN users u ON u.id = m.user_id WHERE m.trade_id = ?', t.id) })),
    log: db.all('SELECT a.id, a.action, a.created_at, u.name FROM admin_log a JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 60'),
  }
}
