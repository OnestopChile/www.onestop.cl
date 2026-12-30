import { freight, requestFreight } from './premium.ts'
// Negociación: un trato es una serie de propuestas. La última es la vigente y
// le toca responder a quien NO la escribió: aceptar, rechazar o contraofertar.
import type { Db } from './store.ts'
import { ApiError, amount, bad, idList, text } from './errors.ts'
import { shape } from './listings.ts'
import { HOLIDAYS, RELEASE_DAYS, addBusinessDays, type Delivery } from './kinds.ts'
import { fixMoney, myMoney, paidUp, preview, itemsOf } from './money.ts'
import { notify } from './notify.ts'

type Trade = { id: number; listing_id: number; owner_id: number; proposer_id: number; status: string; owner_done: number; proposer_done: number; dispute: string; dispute_by: number | null }
export const clp = (n: number) => '$' + n.toLocaleString('es-CL')
export type { Trade }
const name = (db: Db, id: number): string => db.get('SELECT name FROM users WHERE id = ?', id)!.name
type Body = Record<string, unknown>

export function load(db: Db, me: number, id: number) {
  const t = db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)
  if (!t || (t.owner_id !== me && t.proposer_id !== me)) throw new ApiError(404, 'Trato no encontrado')
  return { t, role: t.owner_id === me ? 'owner' as const : 'proposer' as const, other: t.owner_id === me ? t.proposer_id : t.owner_id }
}
export const current = (db: Db, tradeId: number) => db.get('SELECT * FROM proposals WHERE trade_id = ? ORDER BY id DESC LIMIT 1', tradeId)!
export const proposalItems = (db: Db, proposalId: number) =>
  db.all('SELECT l.id, l.user_id, l.status, l.title, l.delivery, l.updated_at FROM proposal_items i JOIN listings l ON l.id = i.listing_id WHERE i.proposal_id = ?', proposalId)

function touch(db: Db, t: Trade, actor: number) {
  const role = t.owner_id === actor ? 'owner' : 'proposer', other = role === 'owner' ? 'proposer' : 'owner'
  // Siempre posterior a la última lectura del otro, aunque caiga en el mismo milisegundo.
  const now = Math.max(Date.now(), (db.get(`SELECT ${other}_read_at AS t FROM trades WHERE id = ?`, t.id)?.t ?? 0) + 1)
  db.run(`UPDATE trades SET last_actor = ?, last_at = ?, ${role}_read_at = ? WHERE id = ?`, actor, now, now, t.id)
}
export function event(db: Db, t: Trade, actor: number, body: string) {
  db.run(`INSERT INTO messages (trade_id, user_id, kind, body, created_at) VALUES (?,?,'event',?,?)`, t.id, actor, body, Date.now())
  touch(db, t, actor)
}

function addProposal(db: Db, t: Trade, me: number, other: number, b: Body) {
  const ids = idList(b.items)
  const cash = amount(b.cash ?? 0, 'Dinero')
  if (cash && b.cash_from !== 'me' && b.cash_from !== 'them') throw bad('Indica quién pone el dinero')
  const cashFrom = cash ? (b.cash_from === 'me' ? me : other) : null
  const items = ids.map(id => db.get('SELECT id, user_id, status, title FROM listings WHERE id = ?', id))
  const given = { [me]: 0, [other]: 0 }
  for (const l of items) {
    if (!l || !(l.user_id in given)) throw bad('La propuesta incluye publicaciones de otra persona')
    if (l.status !== 'active') throw new ApiError(409, `“${l.title}” ya no está disponible`)
    given[l.user_id]++
  }
  if (cashFrom) given[cashFrom]++
  if (!given[me]) throw bad('Agrega algo de tu parte: un juego, una consola o dinero')
  if (!given[other]) throw bad('Elige qué quieres recibir a cambio')
  const id = db.insert('INSERT INTO proposals (trade_id, author_id, cash, cash_from, message, created_at) VALUES (?,?,?,?,?,?)',
    t.id, me, cash, cashFrom, text(b, 'message', 'Mensaje', 600), Date.now())
  for (const l of ids) db.run('INSERT INTO proposal_items VALUES (?,?)', id, l)
  touch(db, t, me)
  const first = db.get('SELECT count(*) AS n FROM proposals WHERE trade_id = ?', t.id)!.n === 1
  notify(db, other, t.id, first ? `${name(db, me)} te hizo una oferta` : `${name(db, me)} cambió la propuesta`, `Por ${db.get('SELECT title FROM listings WHERE id = ?', t.listing_id)!.title}`)
}

export function createTrade(db: Db, me: number, b: Body): number {
  return db.tx(() => {
    const l = db.get('SELECT * FROM listings WHERE id = ?', Number(b.listing_id) || 0)
    if (!l || l.status !== 'active' || db.get('SELECT state FROM users WHERE id = ?', l.user_id)!.state !== 'activo') throw new ApiError(409, 'Esta publicación ya no está disponible')
    if (l.user_id === me) throw bad('No puedes hacer una oferta por tu propia publicación')
    const open = db.get(`SELECT id FROM trades WHERE listing_id = ? AND proposer_id = ? AND status = 'pending'`, l.id, me)
    if (open) throw new ApiError(409, 'Ya tienes una oferta abierta por esta publicación', { trade_id: open.id })
    const ids = idList(b.items)
    if (!ids.includes(l.id)) throw bad('La oferta debe incluir la publicación')
    const cash = amount(b.cash ?? 0, 'Dinero')
    const offersItems = ids.some(id => db.get('SELECT 1 FROM listings WHERE id = ? AND user_id = ?', id, me))
    if (!l.accepts_trade && offersItems) throw bad('Esta persona solo acepta dinero')
    if (!l.accepts_money && cash && !offersItems) throw bad('Esta persona solo acepta cambios: agrega un juego o consola')
    const now = Date.now()
    const id = db.insert('INSERT INTO trades (listing_id, owner_id, proposer_id, last_at, created_at) VALUES (?,?,?,?,?)', l.id, l.user_id, me, now, now)
    addProposal(db, db.get<Trade>('SELECT * FROM trades WHERE id = ?', id)!, me, l.user_id, b)
    return id
  })
}

export function counter(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const { t, other } = load(db, me, id)
    if (t.status !== 'pending') throw new ApiError(409, 'Este trato ya no está abierto')
    // Quien hizo la última propuesta también puede mejorarla mientras espera.
    if (b.proposal_id !== current(db, id).id) throw new ApiError(409, 'Hay una propuesta más nueva. Revísala antes de responder.')
    addProposal(db, t, me, other, b)
  })
}

export function accept(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const { t, other } = load(db, me, id)
    const p = current(db, id)
    if (t.status !== 'pending') throw new ApiError(409, 'Este trato ya no está abierto')
    if (p.id !== b.proposal_id) throw new ApiError(409, 'Hay una propuesta más nueva. Revísala antes de aceptar.')
    if (p.author_id === me) throw new ApiError(403, 'La otra persona es quien debe aceptar tu propuesta')
    const items = proposalItems(db, p.id)
    const gone = items.find(l => l.status !== 'active')
    if (gone) throw new ApiError(409, `“${gone.title}” ya no está disponible. Haz una contraoferta sin eso.`)
    const edited = items.find(l => l.user_id !== me && l.updated_at > p.created_at)
    if (edited && b.ack_edited !== true) throw new ApiError(409, `“${edited.title}” fue editado después de esta propuesta. Revísalo antes de aceptar.`, { edited: true })
    for (const l of items) db.run(`UPDATE listings SET status = 'reserved' WHERE id = ?`, l.id)
    db.run(`UPDATE trades SET status = 'accepted' WHERE id = ?`, id)
    fixMoney(db, id, p as Parameters<typeof fixMoney>[2], [t.owner_id, t.proposer_id])
    event(db, t, me, 'accepted')
    notify(db, other, id, `¡${kindOfDeal(items)} acordado!`, paidUp(db, id) ? 'Sigue con la entrega.' : 'Sigue con el pago y la entrega.')
  })
}

/** Rechazar, retirar la oferta o deshacer un trato ya aceptado. */
export function close(db: Db, me: number, id: number) {
  db.tx(() => {
    const { t, other } = load(db, me, id)
    const p = current(db, id)
    if (t.status === 'accepted') {
      if (t.dispute) throw new ApiError(409, 'El trato está en revisión por un problema informado')
      if (t.owner_done || t.proposer_done || db.get(`SELECT 1 FROM shipments WHERE trade_id = ? AND (method <> 'persona' OR received_at IS NOT NULL)`, id))
        throw new ApiError(409, 'Ya hay una entrega en curso. Si algo salió mal, informa un problema.')
      release(db, t, me)
      notify(db, other, id, `${name(db, me)} canceló el trato`, 'Si había un pago retenido, se devolverá.')
      return
    } else if (t.status !== 'pending') throw new ApiError(409, 'Este trato ya está cerrado')
    const status = t.status === 'pending' && p.author_id !== me ? 'rejected' : 'cancelled'
    db.run('UPDATE trades SET status = ? WHERE id = ?', status, id)
    event(db, t, me, status)
    notify(db, other, id, `${name(db, me)} ${status === 'rejected' ? 'rechazó tu propuesta' : 'retiró su oferta'}`)
  })
}
/** Anula un trato aceptado: libera las publicaciones. Lo ya pagado se devuelve cuando quien administra lo aprueba. */
export function release(db: Db, t: Trade, actor: number, approved = false) {
  for (const l of proposalItems(db, current(db, t.id).id)) db.run(`UPDATE listings SET status = 'active' WHERE id = ? AND status = 'reserved'`, l.id)
  db.run(`UPDATE deal_money SET status = 'void', updated_at = ? WHERE trade_id = ? AND (status = 'due' OR (status = 'held' AND pay = 0))`, Date.now(), t.id)
  db.run(`UPDATE trades SET status = 'cancelled' WHERE id = ?`, t.id)
  event(db, t, actor, 'cancelled')
  const paid = db.all(`SELECT user_id FROM deal_money WHERE trade_id = ? AND status = 'held'`, t.id)
  if (!paid.length) return
  if (approved || setting(db, 'review') === false) return refundMoney(db, t.id)
  for (const m of paid) notify(db, m.user_id, t.id, 'Tu devolución está en revisión', 'Sale cuando Gmz4All la apruebe.')
  askAdmins(db, 'Hay una devolución esperando tu aprobación', t.id)
}
export function refundMoney(db: Db, trade: number) {
  for (const m of db.all(`SELECT user_id, pay FROM deal_money WHERE trade_id = ? AND pay > 0 AND status = 'held'`, trade))
    notify(db, m.user_id, trade, `Te devolvimos ${clp(m.pay)}`, 'El trato se anuló.')
  db.run(`UPDATE deal_money SET status = 'refunded', updated_at = ? WHERE trade_id = ? AND status = 'held'`, Date.now(), trade)
}
const askAdmins = (db: Db, title: string, trade: number) => { for (const a of db.all('SELECT id FROM users WHERE admin = 1')) notify(db, a.id, null, title, `Trato #${trade}`) }
const kindOfDeal = (items: Record<string, any>[]) => new Set(items.map(i => i.user_id)).size > 1 ? 'Intercambio' : 'Venta'

/** Cada parte da su conformidad; con ambas, el trato termina y se libera el pago. */
export function complete(db: Db, me: number, id: number) {
  db.tx(() => {
    const { t, role, other } = load(db, me, id)
    if (t.status !== 'accepted') throw new ApiError(409, 'Solo se puede confirmar un trato aceptado')
    if (t.dispute) throw new ApiError(409, 'El trato está en revisión por un problema informado')
    if (t[`${role}_done`]) throw new ApiError(409, 'Ya confirmaste este trato')
    const p = current(db, id)
    if (!paidUp(db, id)) throw new ApiError(409, 'Falta que se haga el pago')
    for (const sender of new Set(proposalItems(db, p.id).map(l => l.user_id)))
      if (!db.get('SELECT 1 FROM shipments WHERE trade_id = ? AND user_id = ?', id, sender))
        throw new ApiError(409, sender === me ? 'Primero registra cómo entregaste lo tuyo' : 'La otra persona todavía no registra su entrega')
    db.run(`UPDATE trades SET ${role}_done = 1 WHERE id = ?`, id)
    db.run('UPDATE shipments SET received_at = ? WHERE trade_id = ? AND user_id = ? AND received_at IS NULL', Date.now(), id, other)
    event(db, t, me, 'agreed')
    if (t[role === 'owner' ? 'proposer_done' : 'owner_done']) finish(db, t, me)
    else notify(db, other, id, `${name(db, me)} dio su conformidad`, `Falta la tuya. Si hay un problema, infórmalo antes de ${RELEASE_DAYS} días hábiles.`)
  })
}
/** Quién se hace cargo de lo que envía una persona, según cómo lo publicó. */
export function deliveryOf(db: Db, proposalId: number, user: number): Delivery | null {
  const modes = proposalItems(db, proposalId).filter(l => l.user_id === user).map(l => l.delivery as Delivery)
  if (!modes.length) return null
  return modes.every(m => m === 'persona') ? 'persona' : modes.includes('vendedor') ? 'vendedor' : 'comprador'
}
/**
 * Cuándo se cierra solo un trato aceptado, o null si el plazo no ha empezado. Corre en días hábiles desde que todo lo
 * enviado está marcado como recibido. Un problema informado lo detiene.
 */
export function releaseAt(db: Db, t: Trade): number | null {
  if (t.status !== 'accepted' || t.dispute) return null
  const p = current(db, t.id)
  if (!paidUp(db, t.id)) return null
  const shipments = db.all('SELECT user_id, received_at FROM shipments WHERE trade_id = ?', t.id)
  if (proposalItems(db, p.id).some(l => !shipments.some(s => s.user_id === l.user_id && s.received_at))) return null
  const solved: number = db.get(`SELECT max(created_at) AS at FROM messages WHERE trade_id = ? AND kind = 'event' AND body = 'solved'`, t.id)!.at ?? 0
  const holidays: string[] = setting(db, 'holidays') ?? HOLIDAYS
  return addBusinessDays(Math.max(solved, ...shipments.map(s => s.received_at)), RELEASE_DAYS, holidays)
}
const setting = (db: Db, key: string) => { const r = db.get(`SELECT value FROM meta WHERE key = 'settings'`); return r ? JSON.parse(r.value)[key] : undefined }
/** `approved`: quien administra ya lo revisó. Si no, y la revisión está activa, el dinero sigue retenido. */
export function finish(db: Db, t: Trade, actor: number, approved = false) {
  db.run(`UPDATE trades SET status = 'completed' WHERE id = ?`, t.id)
  event(db, t, actor, 'completed')
  const items = proposalItems(db, current(db, t.id).id), sale = kindOfDeal(items) === 'Venta'
  for (const l of items) {
    db.run(`UPDATE listings SET status = 'traded' WHERE id = ?`, l.id)
    notify(db, l.user_id, t.id, `${sale ? 'Vendiste' : 'Intercambiaste'} ${l.title}`, 'El trato quedó completado.')
    for (const o of db.all<Trade>(`SELECT * FROM trades WHERE listing_id = ? AND status = 'pending'`, l.id)) {
      db.run(`UPDATE trades SET status = 'cancelled' WHERE id = ?`, o.id)
      event(db, o, l.user_id, 'gone')
      notify(db, o.proposer_id, o.id, `${l.title} ya no está disponible`)
    }
  }
  const money = db.all(`SELECT user_id FROM deal_money WHERE trade_id = ? AND status = 'held' AND (pay > 0 OR payout > 0)`, t.id)
  if (approved || !money.length || setting(db, 'review') === false) return releaseMoney(db, t.id)
  for (const m of money) notify(db, m.user_id, t.id, 'Tu dinero está en revisión', 'Se libera cuando Gmz4All lo apruebe.')
  askAdmins(db, 'Hay un pago esperando tu aprobación', t.id)
}
export function releaseMoney(db: Db, trade: number) {
  for (const m of db.all(`SELECT user_id, deposit FROM deal_money WHERE trade_id = ? AND deposit > 0 AND status = 'held'`, trade))
    notify(db, m.user_id, trade, `Te devolvimos tu garantía de ${clp(m.deposit)}`, 'El trato quedó completado.')
  for (const m of db.all(`SELECT user_id, cash_in, sale, swap, payout FROM deal_money WHERE trade_id = ? AND payout > 0 AND status = 'held'`, trade))
    notify(db, m.user_id, trade, `Se liberó tu pago de ${clp(m.payout)}`, `${clp(m.cash_in)} menos ${clp(m.sale + m.swap)} de comisión Gmz4All`)
  db.run(`UPDATE deal_money SET status = CASE status WHEN 'held' THEN 'released' ELSE 'void' END, updated_at = ? WHERE trade_id = ? AND status IN ('due','held')`, Date.now(), trade)
}

export function say(db: Db, me: number, id: number, b: Body) {
  const { t } = load(db, me, id)
  if (t.status === 'rejected' || t.status === 'cancelled') throw new ApiError(409, 'Este trato está cerrado')
  db.tx(() => {
    db.run(`INSERT INTO messages (trade_id, user_id, kind, body, created_at) VALUES (?,?,'text',?,?)`, id, me, text(b, 'body', 'mensaje', 1000, 1), Date.now())
    touch(db, t, me)
    // Un aviso por conversación hasta que lo lea.
    const other = t.owner_id === me ? t.proposer_id : t.owner_id, title = `Mensaje de ${name(db, me)}`
    if (!db.get('SELECT 1 FROM notifications WHERE user_id = ? AND trade_id = ? AND title = ? AND read_at = 0', other, id, title)) notify(db, other, id, title)
  })
}

export function rate(db: Db, me: number, id: number, b: Body) {
  const { t, other } = load(db, me, id)
  if (t.status !== 'completed') throw new ApiError(409, 'Podrás calificar cuando el trato termine')
  const stars = Number(b.stars)
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('Elige de 1 a 5 estrellas')
  if (db.get('SELECT 1 FROM ratings WHERE trade_id = ? AND from_id = ?', id, me)) throw new ApiError(409, 'Ya calificaste este trato')
  db.run('INSERT INTO ratings VALUES (?,?,?,?,?,?)', id, me, other, stars, text(b, 'comment', 'Comentario', 300), Date.now())
}

const ITEM = `SELECT i.proposal_id, l.*, g.year, u.name AS user_name, u.region, u.comuna FROM proposal_items i
  JOIN listings l ON l.id = i.listing_id JOIN users u ON u.id = l.user_id LEFT JOIN games g ON g.id = l.game_id`
function present(db: Db, p: any) {
  const items = db.all(`${ITEM} WHERE i.proposal_id = ?`, p.id).map(({ norm: _, proposal_id: __, ...l }) =>
    ({ ...shape(l), edited: l.updated_at > p.created_at }))
  return { ...p, items }
}
export function getTrade(db: Db, me: number, id: number) {
  const { t, role, other } = load(db, me, id)
  db.run(`UPDATE trades SET ${role}_read_at = max(?, last_at) WHERE id = ?`, Date.now(), id)
  db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND trade_id = ? AND read_at = 0', Date.now(), me, id)
  const open = t.status === 'accepted' || t.status === 'completed'
  const address = (user: number): string => open ? db.get('SELECT address FROM addresses WHERE trade_id = ? AND user_id = ?', id, user)?.address ?? '' : ''
  const proposals = db.all('SELECT * FROM proposals WHERE trade_id = ? ORDER BY id', id).map(p => present(db, p)), last = current(db, id)
  // Antes de aceptar es una estimación con los porcentajes de hoy; al aceptar queda fija.
  const money = myMoney(db, id, me) ?? { ...preview(db, last as Parameters<typeof preview>[1], me), status: 'preview' }
  return {
    id, status: t.status, role, listing_id: t.listing_id, proposals,
    my_turn: t.status === 'pending' && proposals.at(-1)!.author_id !== me,
    i_done: !!t[`${role}_done`], they_done: !!t[role === 'owner' ? 'proposer_done' : 'owner_done'],
    i_rated: !!db.get('SELECT 1 FROM ratings WHERE trade_id = ? AND from_id = ?', id, me),
    // El teléfono y la dirección solo se comparten una vez cerrado el acuerdo.
    other: db.get(`SELECT id, name, region, comuna${open ? ', phone' : ''} FROM users WHERE id = ?`, other),
    money, all_paid: open && paidUp(db, id), my_delivery: deliveryOf(db, last.id, me), their_delivery: deliveryOf(db, last.id, other),
    // Tasación de lo que cambia de manos.
    values: itemsOf(db, last.id).map(l => ({ listing_id: l.id, title: l.title, mine: l.user_id === me, ...db.get<{ value: number; source: string }>('SELECT value, source FROM deal_values WHERE trade_id = ? AND listing_id = ?', id, l.id) ?? { value: l.value, source: l.source } })),
    freight: freight(db, me, id, sender => payerOf(db, t, sender)),
    shipments: db.all('SELECT user_id, method, tracking, sent_at, received_at, photos, proof FROM shipments WHERE trade_id = ?', id).map(s => ({ ...s, photos: JSON.parse(s.photos) })),
    my_address: address(me), their_address: address(other),
    dispute: t.dispute ? { reason: t.dispute, mine: t.dispute_by === me } : null,
    release_at: releaseAt(db, t),
    messages: db.all('SELECT id, user_id, kind, body, created_at FROM messages WHERE trade_id = ? ORDER BY id', id),
  }
}
/** Quién paga el courier de lo que envía `sender`: él mismo, o quien lo recibe si así se publicó. */
export const payerOf = (db: Db, t: Trade, sender: number) => deliveryOf(db, current(db, t.id).id, sender) === 'comprador' ? (sender === t.owner_id ? t.proposer_id : t.owner_id) : sender
export function askFreight(db: Db, me: number, id: number, b: Body, hasPhoto: (n: string) => boolean) {
  db.tx(() => {
    const { t } = load(db, me, id)
    requestFreight(db, me, id, b, freight(db, me, id, sender => payerOf(db, t, sender)), hasPhoto)
  })
}
const UNREAD = `(t.last_actor <> :me AND t.last_at > CASE WHEN t.owner_id = :me THEN t.owner_read_at ELSE t.proposer_read_at END)`
export function listTrades(db: Db, me: number) {
  return db.raw.prepare(`SELECT t.id, t.status, t.last_at, ${UNREAD} AS unread, o.id AS other_id, o.name AS other_name
    FROM trades t JOIN users o ON o.id = CASE WHEN t.owner_id = :me THEN t.proposer_id ELSE t.owner_id END
    WHERE :me IN (t.owner_id, t.proposer_id) ORDER BY t.last_at DESC LIMIT 200`).all({ me }).map((t: any) => {
      const proposal = present(db, current(db, t.id))
      return { ...t, unread: !!t.unread, proposal, my_turn: t.status === 'pending' && proposal.author_id !== me }
    })
}
export const unreadCount = (db: Db, me: number): number =>
  (db.raw.prepare(`SELECT count(*) AS n FROM trades t WHERE :me IN (t.owner_id, t.proposer_id) AND ${UNREAD}`).get({ me }) as any).n
