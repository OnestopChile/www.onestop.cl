// Lo que pasa después de aceptar un trato: pago retenido, direcciones, envíos y problemas.
import type { Db } from './store.ts'
import { METHODS, type Method } from './delivery.ts'
import { ApiError, bad, oneOf, text } from './errors.ts'
import { notify } from './notify.ts'
import { RELEASE_DAYS } from './kinds.ts'
import { myMoney, paidUp } from './money.ts'
import { clp, current, deliveryOf, event, finish, load, proposalItems, release, releaseAt, type Trade } from './trades.ts'

type Body = Record<string, unknown>
function accepted(db: Db, me: number, id: number) {
  const r = load(db, me, id)
  if (r.t.status !== 'accepted') throw new ApiError(409, 'Esto solo se puede hacer en un trato aceptado')
  if (r.t.dispute) throw new ApiError(409, 'El trato está en revisión por un problema informado')
  return r
}
const sends = (db: Db, id: number, user: number) => proposalItems(db, current(db, id).id).some(l => l.user_id === user)

/** Cada parte paga lo suyo (dinero del trato y comisión). Queda retenido hasta que ambas den conformidad. */
export function pay(db: Db, me: number, id: number, enabled: boolean) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    const m = myMoney(db, id, me)
    if (!m?.pay) throw new ApiError(403, 'No te toca pagar en este trato')
    if (m.status !== 'due') throw new ApiError(409, 'El pago ya está retenido')
    // Aquí se conecta la pasarela de pago. Sin ella, nunca se da por pagado algo en un servidor real.
    if (!enabled) throw new ApiError(409, 'Los pagos dentro de la app todavía no están activados')
    db.run(`UPDATE deal_money SET status = 'held', updated_at = ? WHERE trade_id = ? AND user_id = ?`, Date.now(), id, me)
    event(db, t, me, 'paid')
    notify(db, other, id, m.cash_out ? `Pago de ${clp(m.pay)} retenido` : 'La otra parte pagó su comisión',
      paidUp(db, id) ? 'Los pagos están listos: ya se puede entregar.' : 'Falta tu pago para poder entregar.')
  })
}

export function setAddress(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    db.run('INSERT OR REPLACE INTO addresses (trade_id, user_id, address) VALUES (?,?,?)', id, me, text(b, 'address', 'dirección', 200, 8))
    event(db, t, me, 'address')
    notify(db, other, id, 'Te dieron la dirección de envío')
  })
}

export function ship(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    if (!sends(db, id, me)) throw bad('No tienes nada que enviar en este trato')
    const p = current(db, id)
    if (!paidUp(db, id)) throw new ApiError(409, 'Espera a que los pagos queden retenidos antes de entregar')
    const method = oneOf(b, 'method', 'forma de entrega', Object.keys(METHODS) as Method[])
    if (METHODS[method].courier && deliveryOf(db, p.id, me) === 'persona') throw bad('Publicaste la entrega solo en persona')
    let tracking = ''
    if (METHODS[method].courier) {
      if (!db.get('SELECT 1 FROM addresses WHERE trade_id = ? AND user_id = ?', id, other)) throw new ApiError(409, 'La otra persona todavía no indica su dirección')
      tracking = text(b, 'tracking', 'número o enlace de seguimiento', 300, 4)
      if (method === 'uber') {
        const u = URL.parse(tracking)
        if (u?.protocol !== 'https:' || !/(^|\.)uber\.com$/.test(u.hostname)) throw bad('Pega el enlace de seguimiento que entrega Uber')
      } else if (!/^[A-Za-z0-9 -]{4,40}$/.test(tracking)) throw bad('Revisa el número de seguimiento')
    }
    db.run('INSERT OR REPLACE INTO shipments (trade_id, user_id, method, tracking, sent_at) VALUES (?,?,?,?,?)', id, me, method, tracking, Date.now())
    event(db, t, me, METHODS[method].courier ? 'shipped' : 'meet')
    notify(db, other, id, METHODS[method].courier ? `Envío en camino por ${METHODS[method].name}` : 'Entrega en persona', METHODS[method].courier ? 'Revisa el seguimiento en el trato.' : 'Acuerden lugar y hora por mensaje.')
    announceDeadline(db, id)
  })
}

const when = (at: number) => new Date(at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
/** Avisa a ambos cuando empieza a correr el plazo. */
export function announceDeadline(db: Db, id: number) {
  const t = db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)!, at = releaseAt(db, t)
  if (at === null) return
  const title = `El trato se cierra solo el ${when(at)}`
  for (const u of [t.owner_id, t.proposer_id]) if (!db.get('SELECT 1 FROM notifications WHERE user_id = ? AND trade_id = ? AND title = ?', u, id, title))
    notify(db, u, id, title, `Si algo salió mal, informa un problema antes. Son ${RELEASE_DAYS} días.`)
}
/** Cierra los tratos con el plazo vencido y libera su pago. */
export function autoRelease(db: Db, now = Date.now()) {
  for (const t of db.all<Trade>(`SELECT * FROM trades WHERE status = 'accepted' AND dispute = ''`)) {
    const at = releaseAt(db, t)
    if (at !== null && at <= now) db.tx(() => { event(db, t, t.owner_id, 'auto'); finish(db, t, t.owner_id) })
  }
}

/** Con un problema informado, el dinero sigue retenido y nadie puede cerrar el trato. */
export function dispute(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    const reason = text(b, 'reason', 'qué pasó', 600, 10)
    db.run('UPDATE trades SET dispute = ?, dispute_by = ? WHERE id = ?', reason, me, id)
    event(db, t, me, 'dispute')
    notify(db, other, id, 'Informaron un problema en tu trato', reason)
  })
}
export function withdrawDispute(db: Db, me: number, id: number) {
  db.tx(() => {
    const { t, other } = load(db, me, id)
    if (t.status !== 'accepted' || !t.dispute) throw new ApiError(409, 'No hay un problema abierto')
    if (t.dispute_by !== me) throw new ApiError(403, 'Solo quien informó el problema puede retirarlo')
    db.run(`UPDATE trades SET dispute = '', dispute_by = NULL WHERE id = ?`, id)
    event(db, t, me, 'solved')
    notify(db, other, id, 'Retiraron el problema informado')
    announceDeadline(db, id)
  })
}
/** Solo para quien administra la plataforma (ver scripts/resolver.ts): liberar el pago o devolverlo. */
export function resolveDispute(db: Db, id: number, action: 'liberar' | 'devolver') {
  db.tx(() => {
    const t = db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)
    if (!t || t.status !== 'accepted' || !t.dispute) throw new ApiError(409, 'Ese trato no tiene un problema abierto')
    db.run(`UPDATE trades SET dispute = '', dispute_by = NULL WHERE id = ?`, id)
    if (action === 'liberar' && !paidUp(db, id)) throw new ApiError(409, 'Falta un pago: este trato solo se puede anular')
    if (action === 'liberar') finish(db, t, t.owner_id)
    else release(db, t, t.owner_id)
    for (const u of [t.owner_id, t.proposer_id]) notify(db, u, id, action === 'liberar' ? 'Revisión terminada: trato completado' : 'Revisión terminada: trato anulado')
  })
}
