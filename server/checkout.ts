// Lo que pasa después de aceptar un trato: pago retenido, direcciones, envíos y problemas.
import type { Db } from './store.ts'
import { METHODS, type Method } from './delivery.ts'
import { ApiError, bad, oneOf, text } from './errors.ts'
import { notify } from './notify.ts'
import { queueMessages } from './messages.ts'
import { LATE_DAYS, RELEASE_DAYS } from './kinds.ts'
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
    notify(db, other, id, m.cash_out ? `Pago de ${clp(m.pay)} retenido` : m.deposit ? 'La otra parte dejó su garantía' : 'La otra parte pagó su comisión',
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

export function ship(db: Db, me: number, id: number, b: Body, hasPhoto: (name: string) => boolean) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    if (!sends(db, id, me)) throw bad('No tienes nada que enviar en este trato')
    const p = current(db, id)
    if (!paidUp(db, id)) throw new ApiError(409, 'Espera a que los pagos queden retenidos antes de entregar')
    const method = oneOf(b, 'method', 'forma de entrega', Object.keys(METHODS) as Method[])
    if (METHODS[method].courier && deliveryOf(db, p.id, me) === 'persona') throw bad('Publicaste la entrega solo en persona')
    let tracking = '', photos: string[] = []
    if (METHODS[method].courier) {
      if (!db.get('SELECT 1 FROM addresses WHERE trade_id = ? AND user_id = ?', id, other)) throw new ApiError(409, 'La otra persona todavía no indica su dirección')
      tracking = text(b, 'tracking', 'número o enlace de seguimiento', 300, 4)
      if (method === 'uber') {
        const u = URL.parse(tracking)
        if (u?.protocol !== 'https:' || !/(^|\.)uber\.com$/.test(u.hostname)) throw bad('Pega el enlace de seguimiento que entrega Uber')
      } else if (!/^[A-Za-z0-9 -]{4,40}$/.test(tracking)) throw bad('Revisa el número de seguimiento')
    }
    // Antes de despachar quedan fotos del contenido y del paquete cerrado: son la prueba si hay un reclamo.
    if (METHODS[method].courier) {
      const list = b.photos
      if (!Array.isArray(list) || list.length < 2 || list.length > 4 || new Set(list).size !== list.length ||
        !list.every(p => typeof p === 'string' && /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(p) && hasPhoto(p))) throw bad('Agrega las fotos: una del contenido y otra del paquete cerrado')
      photos = list as string[]
    }
    db.run('INSERT OR REPLACE INTO shipments (trade_id, user_id, method, tracking, sent_at, photos) VALUES (?,?,?,?,?,?)', id, me, method, tracking, Date.now(), JSON.stringify(photos))
    event(db, t, me, METHODS[method].courier ? 'shipped' : 'meet')
    notify(db, other, id, METHODS[method].courier ? `Envío en camino por ${METHODS[method].name}` : 'Entrega en persona', METHODS[method].courier ? 'Revisa el seguimiento en el trato.' : 'Acuerden lugar y hora por mensaje.')
    announceDeadline(db, id)
  })
}

/** Quien recibe marca que le llegó: ahí empieza a correr el plazo para reclamar. */
export function received(db: Db, me: number, id: number) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    const s = db.get('SELECT received_at FROM shipments WHERE trade_id = ? AND user_id = ?', id, other)
    if (!s) throw new ApiError(409, 'La otra persona todavía no registra su entrega')
    if (s.received_at) throw new ApiError(409, 'Ya marcaste que lo recibiste')
    db.run('UPDATE shipments SET received_at = ? WHERE trade_id = ? AND user_id = ?', Date.now(), id, other)
    event(db, t, me, 'received')
    notify(db, other, id, 'Tu envío llegó', 'La otra persona marcó que lo recibió.')
    announceDeadline(db, id)
  })
}

/** Avisa a quien recibe, en la app, por correo y por WhatsApp, que responda si le llegó. */
function askReceiver(db: Db, trade: number, sender: number, receiver: number, title: string) {
  const name: string = db.get('SELECT name FROM users WHERE id = ?', sender)!.name
  notify(db, receiver, trade, title, 'Responde en el trato si ya lo tienes.')
  queueMessages(db, receiver, { name, subject: `${title} (Gmz4All)`, link: `/tratos/${trade}`,
    body: `${name} subió el comprobante de entrega de tu paquete. Entra al trato y responde si lo recibiste. Tu respuesta positiva inicia el plazo de ${RELEASE_DAYS} días hábiles para informar un problema.` })
}
/** Quien envió por courier sube el comprobante de entrega. El plazo solo parte cuando quien recibe lo confirma. */
export function delivered(db: Db, me: number, id: number, b: Body, hasPhoto: (name: string) => boolean) {
  db.tx(() => {
    const { t, other } = accepted(db, me, id)
    const s = db.get('SELECT method, proof, received_at FROM shipments WHERE trade_id = ? AND user_id = ?', id, me)
    if (!s || !METHODS[s.method as Method].courier) throw new ApiError(409, 'El comprobante es para envíos ya registrados')
    if (s.received_at) throw new ApiError(409, 'La otra persona ya confirmó que lo recibió')
    if (s.proof) throw new ApiError(409, 'Ya subiste el comprobante')
    const proof = b.proof
    if (typeof proof !== 'string' || !/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(proof) || !hasPhoto(proof)) throw bad('Sube una foto o captura del comprobante')
    db.run('UPDATE shipments SET proof = ?, delivered_at = ? WHERE trade_id = ? AND user_id = ?', proof, Date.now(), id, me)
    event(db, t, me, 'delivered')
    askReceiver(db, id, me, other, '¿Recibiste tu paquete?')
  })
}
/** Un solo recordatorio si pasa un día sin respuesta. */
export function remind(db: Db, now = Date.now()) {
  for (const s of db.all(`SELECT s.trade_id, s.user_id, t.owner_id, t.proposer_id FROM shipments s JOIN trades t ON t.id = s.trade_id
      WHERE t.status = 'accepted' AND t.dispute = '' AND s.proof <> '' AND s.received_at IS NULL AND s.reminded_at IS NULL AND s.delivered_at < ?`, now - 864e5))
    db.tx(() => {
      db.run('UPDATE shipments SET reminded_at = ? WHERE trade_id = ? AND user_id = ?', now, s.trade_id, s.user_id)
      askReceiver(db, s.trade_id, s.user_id, s.user_id === s.owner_id ? s.proposer_id : s.owner_id, 'Falta que confirmes tu paquete')
    })
}

const when = (at: number) => new Date(at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
/** Avisa a ambos cuando empieza a correr el plazo. */
export function announceDeadline(db: Db, id: number) {
  const t = db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)!, at = releaseAt(db, t)
  if (at === null) return
  const title = `El trato se cierra solo el ${when(at)}`
  for (const u of [t.owner_id, t.proposer_id]) if (!db.get('SELECT 1 FROM notifications WHERE user_id = ? AND trade_id = ? AND title = ?', u, id, title))
    notify(db, u, id, title, `Si algo salió mal, informa un problema antes. Son ${RELEASE_DAYS} días hábiles.`)
}
/** Cierra los tratos con el plazo vencido y libera su pago. */
export function autoRelease(db: Db, now = Date.now()) {
  remind(db, now)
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
/** Aceptado hace más de `LATE_DAYS` días y sigue faltando un envío o su “Lo recibí”. */
export function isLate(db: Db, t: Trade, now = Date.now()) {
  if (t.status !== 'accepted' || releaseAt(db, t) !== null) return false
  const limit = now - LATE_DAYS * 864e5
  const shipments = db.all('SELECT user_id, sent_at, received_at FROM shipments WHERE trade_id = ?', t.id)
  if (shipments.some(s => !s.received_at && s.sent_at < limit)) return true
  const at = db.get(`SELECT min(created_at) AS at FROM messages WHERE trade_id = ? AND kind = 'event' AND body = 'accepted'`, t.id)!.at
  return at !== null && at < limit && proposalItems(db, current(db, t.id).id).some(l => !shipments.some(s => s.user_id === l.user_id))
}

/**
 * Solo para quien administra la plataforma, en un trato con un problema o atrasado: liberar el pago, devolverlo o anular
 * porque `offender` no cumplió (su garantía pasa a la otra parte).
 */
export function resolveDispute(db: Db, id: number, action: 'liberar' | 'devolver' | 'incumplio', offender?: number) {
  db.tx(() => {
    const t = db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)
    if (!t || t.status !== 'accepted' || (!t.dispute && !isLate(db, t))) throw new ApiError(409, 'Ese trato no tiene un problema abierto')
    db.run(`UPDATE trades SET dispute = '', dispute_by = NULL WHERE id = ?`, id)
    if (action === 'liberar' && !paidUp(db, id)) throw new ApiError(409, 'Falta un pago: este trato solo se puede anular')
    if (action === 'incumplio') {
      if (offender !== t.owner_id && offender !== t.proposer_id) throw bad('Indica quién no cumplió')
      const other = offender === t.owner_id ? t.proposer_id : t.owner_id, m = myMoney(db, id, offender)
      if (m?.deposit && m.status === 'held') {
        db.run('UPDATE deal_money SET forfeit = ? WHERE trade_id = ? AND user_id = ?', m.deposit, id, offender)
        db.run('UPDATE deal_money SET forfeit = ? WHERE trade_id = ? AND user_id = ?', -m.deposit, id, other)
        notify(db, other, id, `Recibes ${clp(m.deposit)} de garantía`, 'La otra parte no cumplió el trato.')
      }
    }
    if (action === 'liberar') finish(db, t, t.owner_id, true)
    else release(db, t, t.owner_id, true)
    for (const u of [t.owner_id, t.proposer_id]) notify(db, u, id, action === 'liberar' ? 'Revisión terminada: trato completado' : 'Revisión terminada: trato anulado')
  })
}
