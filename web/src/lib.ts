import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

export type Platform = { id: string; name: string; short: string; maker: string; year: number; type: string; color: string; models: string[]; alias: string; games: number }
export type Game = { id: string; platform: string; title: string; year: number | null }
export type Wish = { id: number; detail: string; rare: number; kind: 'game' | 'console' | 'accessory'; platform: string; game_id: string | null; title: string | null; year: number | null }
export type Profile = { verified: number; id: number; name: string; region: string; comuna: string; bio: string; created_at: number; rating: number | null; ratings: number; completed: number; wishes: Wish[] }
export type Me = Profile & { premium_until: number; email: string; phone: string; admin: number; state: 'activo' | 'pendiente' | 'baja' }
export type Slide = { title: string; text: string; image: string; link: string }
export type Look = { fondos: Record<string, string>; level: number | null; slides: Slide[] | null }
export type Ticket = { id: number; user_id: number; user_name: string; topic: string; option: string; trade_id: number | null; status: 'abierto' | 'respondido' | 'cerrado'; created_at: number; updated_at: number }
export type TicketFull = Ticket & { phone: string; dispute: { status: string; dispute: string } | null; messages: { id: number; user_id: number; support: number; name: string; body: string; created_at: number }[] }
export type AdminUser = { id: number; name: string; email: string; phone: string; region: string; comuna: string; state: 'activo' | 'pendiente' | 'baja'; listings: number; completed: number; phone_changes: { old_phone: string; new_phone: string; created_at: number }[] }
export type AdminListing = { id: number; title: string; price: number | null; plan: string; status: string; user_name: string }
export type Kind = 'game' | 'console' | 'accessory'
import type { Delivery, Rates } from '../../server/kinds.ts'
import type { Share } from '../../server/money.ts'
import type { Plan } from '../../server/premium.ts'
import type { Source } from '../../server/values.ts'
export type { Plan, Source }
export const SOURCE: Record<Source, string> = { admin: 'precio de referencia', ejemplo: 'referencia de ejemplo', pricecharting: 'mercado de EE. UU. (PriceCharting)', ventas: 'ventas en Gms4All', publicaciones: 'lo que piden otras personas', declarado: 'sin referencia: lo declaró su dueño' }
export type Money = Share & { status: 'preview' | 'due' | 'held' | 'released' | 'refunded' | 'void' }
export type Overview = {
  rates: Rates; settings: { approve: boolean; review: boolean; holidays: string[]; support: string; premium: Plan }; look: Look;
  premium: { plan: Plan; active: number; collected: number; requests: { id: number; trade_id: number; amount: number; receipt: string; status: string; created_at: number; name: string; phone: string }[] }
  prices: { key: string; label: string; platform: string; declared: number; value: number; source: Source }[]; tickets: Ticket[]; log: { id: number; action: string; created_at: number; name: string }[]
  messages: { id: number; channel: 'email' | 'whatsapp'; to_address: string; subject: string; status: 'pendiente' | 'enviado' | 'error'; error: string; created_at: number; name: string }[]
  totals: { earned: number; pending: number; custody: number; completed: number; users: number; tickets: number; disputes: number; late: number; releases: number; waiting: number }
  trades: { id: number; status: string; dispute: string; created_at: number; title: string; owner: string; proposer: string; cash: number; owner_id: number; proposer_id: number; late: boolean; release: boolean; photos: { name: string; file: string }[]
    parts: { name: string; phone: string; pay: number; payout: number; sale: number; swap: number; deposit: number; forfeit: number; status: string }[] }[]
}
export type Shipment = { user_id: number; method: string; tracking: string; sent_at: number; received_at: number | null; photos: string[]; proof: string }
export type Listing = { cover?: string | null;
  id: number; user_id: number; kind: Kind; platform: string; game_id: string | null; title: string; condition: string; completeness: string
  description: string; wants: string; accepts_trade: boolean; accepts_money: boolean; price: number | null; plan: string; delivery: Delivery; photos: string[]
  status: 'active' | 'paused' | 'reserved' | 'traded'; created_at: number; year: number | null; user_name: string; region: string; comuna: string
  i_want: boolean; they_want: string | null; edited?: boolean; premium: boolean; market?: { value: number; source: Source } | null
}
export type Proposal = { id: number; author_id: number; cash: number; cash_from: number | null; message: string; created_at: number; items: Listing[] }
export type TradeStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'completed'
export type TradeRow = { id: number; status: TradeStatus; last_at: number; unread: boolean; other_id: number; other_name: string; my_turn: boolean; proposal: Proposal }
export type Trade = {
  id: number; status: TradeStatus; listing_id: number; proposals: Proposal[]; my_turn: boolean; i_done: boolean; they_done: boolean; i_rated: boolean
  other: { id: number; name: string; region: string; comuna: string; phone?: string }
  release_at: number | null
  values: { listing_id: number; title: string; mine: boolean; value: number; source: Source }[]
  freight: { request: { amount: number; status: string } | null; cap: number; left: number; can: boolean }
  money: Money; all_paid: boolean; my_delivery: Delivery | null; their_delivery: Delivery | null; shipments: Shipment[]
  my_address: string; their_address: string; dispute: { reason: string; mine: boolean } | null; test_payments: boolean
  messages: { id: number; user_id: number; kind: 'text' | 'event'; body: string; created_at: number }[]
}

export class HttpError extends Error {
  status: number; data: any
  constructor(status: number, data: any) { super(data?.error ?? 'No pudimos conectar. Revisa tu internet e intenta de nuevo.'); this.status = status; this.data = data }
}
/** Vacío en la web (mismo sitio); en la app instalada, la dirección del servidor. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? ''
export const IS_DEMO = import.meta.env.MODE === 'demo'
export const IS_APP = IS_DEMO || import.meta.env.MODE === 'app'
/** Demo compartida como enlace: corre en un marco sin historial ni almacenamiento propios. */
export const IS_EMBED = IS_DEMO && import.meta.env.VITE_EMBED === '1'
export const CHANGED = 'gms4all:cambio'
/** Algo cambió en otra parte: la ficha abierta encima o, en el ambiente de prueba, el otro teléfono. */
export function useRemoteChange(fn: () => unknown) {
  const last = useRef(fn)
  last.current = fn
  useEffect(() => {
    const on = () => { last.current() }
    addEventListener(CHANGED, on); return () => removeEventListener(CHANGED, on)
  }, [])
}
const TOKEN = 'gms4all.token'
let demoToken: string | null = null
export const setToken = (t: string | null) => { if (IS_DEMO) demoToken = t; else if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN) }
const getToken = () => IS_DEMO ? demoToken : localStorage.getItem(TOKEN)
/** La demo reemplaza estas dos piezas para funcionar sin servidor. */
export const net = { fetch: (path: string, init: RequestInit) => fetch(API_URL + path, init), photo: (name: string) => `${API_URL}/fotos/${name}` }

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  const headers: Record<string, string> = method === 'GET' || raw ? {} : { 'Content-Type': 'application/json' }
  const token = IS_APP && getToken()
  if (IS_APP) headers['X-App'] = '1'
  if (token) headers.Authorization = `Bearer ${token}`
  const r = await net.fetch(`/api${path}`, {
    method, headers,
    body: method === 'GET' ? undefined : raw ? body : JSON.stringify(body ?? {}),
  }).catch(() => { throw new HttpError(0, null) })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new HttpError(r.status, data)
  if (IS_APP && data?.token) setToken(data.token)
  if (IS_APP && path === '/logout') setToken(null)
  return data
}

/** GET con recarga. Ignora respuestas que llegan tarde. */
export function useApi<T>(path: string | null) {
  const [state, set] = useState<{ path: string | null; data?: T; error?: string }>({ path })
  const seq = useRef(0)
  const reload = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try { const data = await api<T>(path); if (n === seq.current) set({ path, data }) }
    catch (e) { if (n === seq.current) set(s => ({ path, data: s.path === path ? s.data : undefined, error: (e as Error).message })) }
  }, [path])
  useEffect(() => { reload(); return () => { seq.current++ } }, [reload])
  return { data: state.path === path ? state.data : undefined, stale: state.data, error: state.path === path ? state.error : undefined, reload, set: (data: T) => { seq.current++; set({ path, data }) } }
}
export function useDebounced<T>(v: T, ms = 180) {
  const [d, set] = useState(v)
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

export type Session = { look: Look; me: Me | null; unread: number; alerts: number; refresh: () => Promise<void>; platforms: Platform[]; platform: (id: string) => Platform }
export const SessionCtx = createContext<Session>(null!)
export const TourCtx = createContext<() => void>(() => {})
export const useSession = () => useContext(SessionCtx)

export const clp = (n: number) => '$' + Math.round(n).toLocaleString('es-CL')
export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
export function ago(t: number) {
  const m = Math.floor((Date.now() - t) / 60e3)
  if (m < 1) return 'recién'
  if (m < 60) return `hace ${m} min`
  if (m < 1440) return `hace ${Math.floor(m / 60)} h`
  if (m < 43200) { const d = Math.floor(m / 1440); return d === 1 ? 'ayer' : `hace ${d} días` }
  return new Date(t).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const deals = (n: number) => n === 1 ? '1 trato completado' : `${n} tratos completados`
export const place = (x: { comuna: string; region: string }) => [x.comuna, x.region].filter(Boolean).join(', ')

export const CONDITION: Record<string, string> = { nuevo: 'Nuevo', como_nuevo: 'Como nuevo', bueno: 'Buen estado', con_detalles: 'Con detalles', para_reparar: 'Para reparar' }
export { ACCESSORIES, DEFAULT_RATES, DELIVERY, HOLIDAYS, RELEASE_DAYS, feeOf, levelDetail, levelOf } from '../../server/kinds.ts'
export type { Delivery, Level, Rates } from '../../server/kinds.ts'
export const COMPLETE: Record<Kind, Record<string, string>> = {
  accessory: { sellado: 'Sellado', completo: 'Con caja', sin_caja: 'Sin caja' },
  game: { sellado: 'Sellado', completo: 'Caja y manual', sin_manual: 'Con caja, sin manual', solo_juego: 'Solo disco o cartucho' },
  console: { sellado: 'Sellada', completo: 'Con caja y accesorios', sin_caja: 'Sin caja, con cables y control', solo_consola: 'Solo la consola' },
}
export const STATUS: Record<TradeStatus, string> = { pending: 'En negociación', accepted: 'Aceptado', rejected: 'Rechazado', cancelled: 'Cancelado', completed: 'Completado' }
export const REGIONS = ['Arica y Parinacota', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'Metropolitana', "O'Higgins", 'Maule', 'Ñuble', 'Biobío', 'La Araucanía', 'Los Ríos', 'Los Lagos', 'Aysén', 'Magallanes']
