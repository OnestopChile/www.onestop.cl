// El dinero de un trato: qué paga, qué comisión y qué recibe cada parte. Se fija al aceptar y queda retenido.
import type { Db } from './store.ts'
import { feeOf, levelOf, type Rates } from './kinds.ts'
import { getRates } from './rates.ts'
import { valueOf } from './values.ts'

export type Share = {
  cash_out: number; cash_in: number; sale_rate: number; sale: number; swap_rate: number; swap: number
  /** Garantía que se devuelve al cerrar. `forfeit`: lo que pierde (positivo) o recibe (negativo) si alguien no cumple. */
  deposit: number; forfeit: number
  /** Lo que debe pagar antes de la entrega y lo que se le libera al final. */
  pay: number; payout: number
}
type Item = { user_id: number; plan: string; price: number | null; value?: number }
export function shareOf(rates: Rates, p: { cash: number; cash_from: number | null }, items: Item[], user: number): Share {
  const sends = items.filter(i => i.user_id === user), receives = items.filter(i => i.user_id !== user)
  const cash_out = p.cash_from === user ? p.cash : 0, cash_in = p.cash && p.cash_from !== user ? p.cash : 0
  const sale_rate = cash_in ? rates.sale + Math.max(0, ...sends.map(i => levelOf(rates, i.plan).extra)) : 0
  const swap_rate = sends.length && receives.length ? rates.swap : 0
  const sale = feeOf(cash_in, sale_rate), swap = feeOf(receives.reduce((n, i) => n + (i.value ?? i.price ?? 0), 0), swap_rate), owes = sale + swap
  const deposit = sends.length && receives.length ? rates.deposit : 0
  return { deposit, forfeit: 0, cash_out, cash_in, sale_rate, sale, swap_rate, swap, pay: cash_out + Math.max(0, owes - cash_in) + deposit, payout: Math.max(0, cash_in - owes) }
}
/** Cada producto de la propuesta, tasado. */
export const itemsOf = (db: Db, proposal: number) => db.all(`SELECT l.id, l.user_id, l.plan, l.price, l.kind, l.platform, l.game_id, l.title, l.completeness
  FROM proposal_items i JOIN listings l ON l.id = i.listing_id WHERE i.proposal_id = ?`, proposal).map(l => ({ ...l, ...valueOf(db, l as any) }) as Item & { id: number; title: string; value: number; source: string })
export const preview = (db: Db, p: { id: number; cash: number; cash_from: number | null }, user: number) => shareOf(getRates(db), p, itemsOf(db, p.id), user)

export function fixMoney(db: Db, trade: number, p: { id: number; cash: number; cash_from: number | null }, users: number[]) {
  // La tasación queda fija al aceptar, igual que los porcentajes.
  for (const l of itemsOf(db, p.id)) db.run('INSERT OR REPLACE INTO deal_values (trade_id, listing_id, value, source) VALUES (?,?,?,?)', trade, l.id, l.value, l.source)
  for (const u of users) {
    const s = preview(db, p, u)
    db.run(`INSERT OR REPLACE INTO deal_money (trade_id, user_id, cash_out, cash_in, sale_rate, sale, swap_rate, swap, pay, payout, status, updated_at, deposit) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      trade, u, s.cash_out, s.cash_in, s.sale_rate, s.sale, s.swap_rate, s.swap, s.pay, s.payout, s.pay ? 'due' : 'held', Date.now(), s.deposit)
  }
}
export const paidUp = (db: Db, trade: number) => !db.get(`SELECT 1 FROM deal_money WHERE trade_id = ? AND status = 'due'`, trade)
export const myMoney = (db: Db, trade: number, user: number) => db.get<Share & { status: string }>(
  'SELECT cash_out, cash_in, sale_rate, sale, swap_rate, swap, pay, payout, deposit, forfeit, status FROM deal_money WHERE trade_id = ? AND user_id = ?', trade, user)
