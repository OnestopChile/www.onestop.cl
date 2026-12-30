// Vista de quien administra la plataforma. La marca de administrador solo se pone desde el servidor (scripts/admin.ts).
import type { Db } from './store.ts'
import { ApiError } from './errors.ts'
import { getRates } from './rates.ts'

export function requireAdmin(db: Db, me: number) {
  if (!db.get('SELECT 1 FROM users WHERE id = ? AND admin = 1', me)) throw new ApiError(403, 'Solo para administración')
}
export function overview(db: Db) {
  const sum = (column: string, where: string): number => db.get(`SELECT COALESCE(sum(${column}), 0) AS n FROM deal_money WHERE ${where}`)!.n
  const trades = db.all(`SELECT t.id, t.status, t.dispute, t.created_at, l.title, o.name AS owner, p.name AS proposer,
      (SELECT cash FROM proposals WHERE trade_id = t.id ORDER BY id DESC LIMIT 1) AS cash
    FROM trades t JOIN listings l ON l.id = t.listing_id JOIN users o ON o.id = t.owner_id JOIN users p ON p.id = t.proposer_id
    WHERE EXISTS (SELECT 1 FROM deal_money m WHERE m.trade_id = t.id) ORDER BY (t.dispute <> '') DESC, t.id DESC LIMIT 200`)
  return {
    rates: getRates(db),
    totals: {
      earned: sum('sale + swap', `status = 'released'`),
      pending: sum('sale + swap', `status IN ('due','held') AND trade_id IN (SELECT id FROM trades WHERE status = 'accepted')`),
      custody: sum('pay', `status = 'held'`),
      completed: db.get(`SELECT count(*) AS n FROM trades WHERE status = 'completed'`)!.n,
      users: db.get('SELECT count(*) AS n FROM users WHERE admin = 0')!.n,
    },
    trades: trades.map(t => ({ ...t, parts: db.all('SELECT u.name, m.pay, m.payout, m.sale, m.swap, m.status FROM deal_money m JOIN users u ON u.id = m.user_id WHERE m.trade_id = ?', t.id) })),
  }
}
