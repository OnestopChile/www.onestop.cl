import { fits } from './listings.ts'
// Plan Premium: publicaciones sin límite, carruseles y avisos de la lista de deseos.
// El reembolso de envíos está desactivado (0 envíos) y se puede volver a activar desde el panel.
import type { Db } from './store.ts'
import { ApiError, amount, bad } from './errors.ts'
import { notify } from './notify.ts'
import { clp } from './kinds.ts'

export type Plan = { price: number; free_shipments: number; ship_cap: number; free_listings: number }
export const DEFAULT_PLAN: Plan = { price: 7990, free_shipments: 0, ship_cap: 3500, free_listings: 10 }
const MONTH = 30 * 864e5
export const getPlan = (db: Db): Plan => {
  const r = db.get(`SELECT value FROM meta WHERE key = 'settings'`)
  return { ...DEFAULT_PLAN, ...(r ? JSON.parse(r.value).premium : null) }
}
export const premiumUntil = (db: Db, user: number): number => {
  const until = db.get('SELECT premium_until FROM users WHERE id = ?', user)?.premium_until ?? 0
  return until > Date.now() ? until : 0
}
/** Suma 30 días. No se renueva solo. */
export function subscribe(db: Db, me: number) {
  db.tx(() => {
    const { price } = getPlan(db), until = (premiumUntil(db, me) || Date.now()) + MONTH
    db.run('UPDATE users SET premium_until = ? WHERE id = ?', until, me)
    db.run('INSERT INTO premium_payments (user_id, amount, created_at) VALUES (?,?,?)', me, price, Date.now())
    notify(db, me, null, 'Ya eres Premium', 'Tus publicaciones ahora aparecen destacadas.')
  })
}
export function checkListingLimit(db: Db, me: number) {
  if (premiumUntil(db, me)) return
  const { free_listings } = getPlan(db)
  if (db.get(`SELECT count(*) AS n FROM listings WHERE user_id = ? AND status IN ('active','reserved')`, me)!.n >= free_listings)
    throw new ApiError(403, `Tu plan permite ${free_listings} publicaciones activas. Con Premium no hay límite.`)
}
/**
 * Avisa, con acceso directo, a quienes tienen esto en su lista. Reciben el aviso quienes son Premium;
 * si quien publica es Premium, les llega a todos.
 */
export function alertWishes(db: Db, listing: number) {
  const l = db.get('SELECT user_id, title FROM listings WHERE id = ?', listing)!
  const all = +!!premiumUntil(db, l.user_id)
  for (const u of db.all(`SELECT DISTINCT w.user_id FROM listings l JOIN wishes w ON ${fits('l')} JOIN users u ON u.id = w.user_id
      WHERE l.id = ? AND w.user_id <> l.user_id AND u.state = 'activo' AND (? = 1 OR u.premium_until > ?)`, listing, all, Date.now()))
    notify(db, u.user_id, null, `Publicaron algo de tu lista: ${l.title}`, 'Toca para verlo.', null, listing)
}

/** El envío gratis es un reembolso a quien pagó el courier, cuando el paquete ya llegó. */
export function freight(db: Db, me: number, trade: number, payerOf: (sender: number) => number) {
  const plan = getPlan(db)
  const used = db.get(`SELECT count(*) AS n FROM reimbursements WHERE user_id = ? AND status <> 'rechazado' AND created_at > ?`, me, Date.now() - MONTH)!.n as number
  const shipment = db.all(`SELECT user_id, received_at FROM shipments WHERE trade_id = ? AND method <> 'persona'`, trade).find(s => payerOf(s.user_id) === me)
  const request = db.get<{ amount: number; status: string }>('SELECT amount, status FROM reimbursements WHERE trade_id = ? AND user_id = ?', trade, me) ?? null
  return { request, cap: plan.ship_cap, left: Math.max(0, plan.free_shipments - used), can: !request && !!shipment?.received_at && !!premiumUntil(db, me) && used < plan.free_shipments }
}
export function requestFreight(db: Db, me: number, trade: number, b: Record<string, unknown>, state: ReturnType<typeof freight>, hasPhoto: (n: string) => boolean) {
  if (!state.can) throw new ApiError(409, 'Este envío no se puede reembolsar')
  const paid = amount(b.amount, 'Lo que pagaste'), receipt = b.receipt
  if (!paid) throw bad('Escribe cuánto pagaste')
  if (typeof receipt !== 'string' || !/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(receipt) || !hasPhoto(receipt)) throw bad('Sube una foto de la boleta')
  db.run('INSERT INTO reimbursements (trade_id, user_id, amount, receipt, created_at) VALUES (?,?,?,?,?)', trade, me, Math.min(paid, state.cap), receipt, Date.now())
  for (const a of db.all('SELECT id FROM users WHERE admin = 1')) notify(db, a.id, null, 'Hay un reembolso de envío por aprobar', `Trato #${trade}`)
}
export function decideFreight(db: Db, id: number, ok: boolean) {
  const r = db.get(`SELECT user_id, trade_id, amount FROM reimbursements WHERE id = ? AND status = 'pendiente'`, id)
  if (!r) throw new ApiError(409, 'Ese reembolso ya fue resuelto')
  db.run('UPDATE reimbursements SET status = ?, decided_at = ? WHERE id = ?', ok ? 'pagado' : 'rechazado', Date.now(), id)
  notify(db, r.user_id, r.trade_id, ok ? `Aprobamos tu reembolso de ${clp(r.amount)}` : 'No aprobamos tu reembolso de envío', ok ? 'Es el envío gratis de Premium.' : 'Escríbenos desde Ayuda si crees que es un error.')
  return r
}
export const overviewPremium = (db: Db) => ({
  plan: getPlan(db),
  active: db.get('SELECT count(*) AS n FROM users WHERE premium_until > ?', Date.now())!.n as number,
  collected: db.get('SELECT COALESCE(sum(amount), 0) AS n FROM premium_payments')!.n as number,
  requests: db.all(`SELECT r.id, r.trade_id, r.amount, r.receipt, r.status, r.created_at, u.name, u.phone FROM reimbursements r JOIN users u ON u.id = r.user_id
    ORDER BY (r.status = 'pendiente') DESC, r.id DESC LIMIT 60`),
})
