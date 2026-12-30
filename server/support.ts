// Canal directo entre cada persona y quien administra.
import type { Db } from './store.ts'
import { ApiError, bad, oneOf, text } from './errors.ts'
import { notify } from './notify.ts'
import { TOPICS, findTopic } from './topics.ts'
import { event, load } from './trades.ts'

type Body = Record<string, unknown>
const isAdmin = (db: Db, me: number) => !!db.get('SELECT 1 FROM users WHERE id = ? AND admin = 1', me)
const admins = (db: Db) => db.all('SELECT id FROM users WHERE admin = 1').map(u => u.id as number)
const LIST = `SELECT k.id, k.user_id, u.name AS user_name, k.topic, k.option, k.trade_id, k.status, k.created_at, k.updated_at FROM tickets k JOIN users u ON u.id = k.user_id`
export const myTickets = (db: Db, me: number) => db.all(`${LIST} WHERE k.user_id = ? ORDER BY k.updated_at DESC LIMIT 60`, me)
export const allTickets = (db: Db) => db.all(`${LIST} ORDER BY (k.status = 'abierto') DESC, k.updated_at DESC LIMIT 200`)

export function createTicket(db: Db, me: number, b: Body): number {
  return db.tx(() => {
    const topic = oneOf(b, 'topic', 'tema', TOPICS.map(t => t.id)), found = TOPICS.find(t => t.id === topic)!
    const option = oneOf(b, 'option', 'motivo', found.options.map(o => o.id))
    const body = text(b, 'body', 'qué pasó', 1500, 10)
    if (db.get(`SELECT count(*) AS n FROM tickets WHERE user_id = ? AND status <> 'cerrado'`, me)!.n >= 10) throw new ApiError(429, 'Ya tienes muchos temas abiertos. Sigue en uno de ellos.')
    const chosen = findTopic(topic, option).option!
    let trade: number | null = null
    if (found.trade && b.trade_id) {
      const { t, other } = load(db, me, Number(b.trade_id))
      trade = t.id
      // Un reclamo de dinero o de envío sobre un trato en curso detiene la liberación automática.
      if (chosen.money && t.status === 'accepted' && !t.dispute) {
        db.run('UPDATE trades SET dispute = ?, dispute_by = ? WHERE id = ?', `${chosen.name}: ${body}`.slice(0, 600), me, t.id)
        event(db, t, me, 'dispute')
        notify(db, other, t.id, 'Informaron un problema en tu trato', chosen.name)
      }
    }
    const now = Date.now()
    const id = db.insert(`INSERT INTO tickets (user_id, topic, option, trade_id, status, created_at, updated_at) VALUES (?,?,?,?,'abierto',?,?)`, me, topic, option, trade, now, now)
    db.run('INSERT INTO ticket_messages (ticket_id, user_id, body, created_at) VALUES (?,?,?,?)', id, me, body, now)
    for (const a of admins(db)) notify(db, a, null, 'Nuevo tema de soporte', chosen.name, id)
    return id
  })
}
function find(db: Db, me: number, id: number) {
  const k = db.get(`${LIST} WHERE k.id = ?`, id)
  if (!k || (k.user_id !== me && !isAdmin(db, me))) throw new ApiError(404, 'Tema no encontrado')
  return k
}
export function getTicket(db: Db, me: number, id: number) {
  const k = find(db, me, id)
  db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND ticket_id = ? AND read_at = 0', Date.now(), me, id)
  return {
    ...k, phone: isAdmin(db, me) ? db.get('SELECT phone FROM users WHERE id = ?', k.user_id)!.phone as string : '', dispute: k.trade_id ? db.get('SELECT status, dispute FROM trades WHERE id = ?', k.trade_id) : null,
    messages: db.all('SELECT m.id, m.user_id, u.admin AS support, u.name, m.body, m.created_at FROM ticket_messages m JOIN users u ON u.id = m.user_id WHERE m.ticket_id = ? ORDER BY m.id', id),
  }
}
export function reply(db: Db, me: number, id: number, b: Body) {
  db.tx(() => {
    const k = find(db, me, id), support = k.user_id !== me, now = Date.now()
    db.run('INSERT INTO ticket_messages (ticket_id, user_id, body, created_at) VALUES (?,?,?,?)', id, me, text(b, 'body', 'mensaje', 1500, 1), now)
    db.run('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?', support ? 'respondido' : 'abierto', now, id)
    if (support) notify(db, k.user_id, null, 'Soporte te respondió', '', id)
    else for (const a of admins(db)) notify(db, a, null, `Respuesta de ${k.user_name}`, '', id)
  })
}
export function setTicketStatus(db: Db, me: number, id: number, b: Body) {
  find(db, me, id)
  const status = oneOf(b, 'status', 'estado', ['cerrado', 'abierto'])
  if (status === 'abierto' && !isAdmin(db, me)) throw bad('Escribe un mensaje para reabrirlo')
  db.run('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?', status, Date.now(), id)
}
