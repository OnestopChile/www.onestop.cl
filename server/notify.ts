// Avisos para cada persona: lo que pasa con sus tratos, ventas, pagos y envíos.
import type { Db } from './store.ts'

export function notify(db: Db, user: number, trade: number | null, title: string, body = '', ticket: number | null = null, listing: number | null = null) {
  db.run('INSERT INTO notifications (user_id, trade_id, title, body, created_at, ticket_id, listing_id) VALUES (?,?,?,?,?,?,?)', user, trade, title, body.slice(0, 200), Date.now(), ticket, listing)
}
export const alertCount = (db: Db, me: number): number => db.get('SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at = 0', me)!.n
export const latestAlert = (db: Db, me: number) =>
  db.get('SELECT id, trade_id, ticket_id, listing_id, title, body FROM notifications WHERE user_id = ? AND read_at = 0 ORDER BY id DESC LIMIT 1', me) ?? null
export const listAlerts = (db: Db, me: number) =>
  db.all('SELECT id, trade_id, ticket_id, listing_id, title, body, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60', me)
export const readAlerts = (db: Db, me: number) => db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at = 0', Date.now(), me)
