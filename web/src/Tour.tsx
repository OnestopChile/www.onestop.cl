import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DEFAULT_RATES, IS_APP, IS_EMBED, net, type Listing, type Platform, type Trade } from './lib.ts'

// El tutorial usa las pantallas reales con estos datos, sin tocar el servidor: sirve sin cuenta, sin internet y sin publicaciones.
const now = Date.now()
const platforms = [['ps2', 'PlayStation 2', 'PS2', '#20359b', 'sobremesa', 2000], ['switch', 'Nintendo Switch', 'Switch', '#d81f26', 'híbrida', 2017], ['n64', 'Nintendo 64', 'N64', '#22722f', 'sobremesa', 1996], ['ps5', 'PlayStation 5', 'PS5', '#1f5fd0', 'sobremesa', 2020], ['gba', 'Game Boy Advance', 'GBA', '#4b3f91', 'portátil', 2001]]
  .map(([id, name, short, color, type, year]) => ({ id, name, short, color, type, year, maker: '', models: [], alias: '', games: 0 }) as unknown as Platform)
const person = (id: number, name: string) => ({ id, name, region: 'Valparaíso', comuna: 'Viña del Mar', bio: '', created_at: now, rating: 5, ratings: 8, completed: 8, wishes: [], verified: 1 })
const listing = (id: number, user_id: number, platform: string, title: string, price: number | null, o: Partial<Listing> = {}): Listing => ({
  id, user_id, platform, title, price, kind: 'game', game_id: null, condition: 'bueno', completeness: 'completo', description: '', wants: '', accepts_trade: true, accepts_money: !!price, plan: 'snake', delivery: 'vendedor', photos: [],
  status: 'active', created_at: now, year: null, user_name: 'Nico', region: 'Valparaíso', comuna: 'Viña del Mar', i_want: false, they_want: null, premium: false, ...o })
const items = [listing(1, 2, 'ps2', 'Silent Hill 2', 60000, { i_want: true }), listing(2, 2, 'n64', 'Super Mario 64', 30000), listing(3, 2, 'gba', 'Nintendo Game Boy Advance · SP', 45000, { kind: 'console', completeness: 'sin_caja' }),
  listing(4, 2, 'ps5', 'Elden Ring', 25000), listing(5, 2, 'ps2', 'God of War', 18000), listing(6, 2, 'switch', 'Metroid Dread', null), listing(7, 2, 'n64', 'Mario Kart 64', 28000), listing(8, 2, 'ps5', 'Gran Turismo 7', 22000)]
const money = { deposit: 0, forfeit: 0, cash_out: 0, cash_in: 0, sale_rate: 0, sale: 0, swap_rate: 0, swap: 0, pay: 0, payout: 0, status: 'preview' as const }
const trade: Trade = { values: [], freight: { request: null, cap: 0, left: 0, can: false }, money, all_paid: false, my_delivery: 'vendedor', their_delivery: 'vendedor', release_at: null, shipments: [], my_address: '', their_address: '', dispute: null, test_payments: true, id: 1, status: 'pending', listing_id: 9, my_turn: true, i_done: false, they_done: false, i_rated: false, other: person(2, 'Nico'), messages: [],
  proposals: [{ id: 1, author_id: 2, cash: 0, cash_from: null, message: '¿Te tinca este cambio?', created_at: now, items: [listing(9, 1, 'switch', 'The Legend of Zelda: Tears of the Kingdom', null), items[0]] }] }
const accepted: Trade = { ...trade, id: 2, status: 'accepted', my_turn: false, all_paid: true, money: { ...money, status: 'held' } }
function answer(path: string): unknown {
  if (path === '/api/me') return { user: { ...person(1, 'Tú'), email: '', phone: '', admin: 0, state: 'activo', premium_until: 0, wishes: [] }, unread: 1, alerts: 1, latest: null }
  if (path.startsWith('/api/notifications')) return []
  if (path === '/api/look') return { fondos: {}, level: null, slides: null }
  if (path.startsWith('/api/wishes')) return []
  if (path === '/api/platforms') return platforms
  if (path === '/api/listings' || path.startsWith('/api/listings?')) return path.includes('featured=') ? [] : items
  if (path === '/api/rates') return DEFAULT_RATES
  if (path.startsWith('/api/listings/')) return { ...items[0], owner: person(2, 'Nico'), open_trade: null }
  return path === '/api/trades/2' ? accepted : trade
}
const STEPS = [
  { at: '/', find: 'juego', title: 'Explora', text: 'Estos son los juegos y consolas que otros cambian. Toca uno para verlo en grande.' },
  { at: '/p/1', find: 'ofertar', title: 'Haz una oferta', text: 'Ofrece un juego tuyo, una consola, dinero o una mezcla.' },
  { at: '/tratos/1', find: 'pedir', title: 'Negocia', text: 'Si te ofrecen algo, puedes aceptarlo o pedir más: otro juego o dinero.' },
  { at: '/tratos/2', find: 'entrega', title: 'Envía o entrega', text: 'Toma fotos, lleva el paquete a Chilexpress, Starken o Blue Express y anota el seguimiento, o entrega en persona. Quien recibe confirma “Lo recibí” y tiene 3 días hábiles para informar un problema.' },
  { at: '/lista', find: 'lista', title: 'Tu lista de deseos', text: 'Anota juegos, consolas y accesorios que buscas. En “★ Difíciles” van los exclusivos casi imposibles de hallar.' },
  { at: '/premium', find: 'premium', title: 'Ventaja Premium', text: 'Te avisamos apenas publican algo de tu lista, y lo que publiques avisa a quienes lo buscan. Además, sin límite de publicaciones y con más visibilidad.' },
  { at: '/', find: 'publicar', title: 'Publica lo tuyo', text: 'Con este botón subes tus juegos y consolas para recibir ofertas.' },
]

const KEY = 'gms4all.tutorial'
let seen = false
export function firstRun() {
  if (IS_EMBED) return window.name !== 'g4a-2'
  try { if (localStorage.getItem(KEY)) return false } catch { if (seen) return false }
  // En la web no interrumpe a quien llega por el enlace de una publicación.
  return IS_APP || location.pathname === '/'
}
let real: typeof net.fetch | null = null
export function enterTour() { real ??= net.fetch
  // El precio de Premium es el vigente; todo lo demás es de muestra.
  net.fetch = async (path, init) => path === '/api/premium' && (init.method ?? 'GET') === 'GET' ? real!(path, init) : Response.json(answer(path)) }
export function leaveTour() { if (real) net.fetch = real; real = null; seen = true; try { localStorage.setItem(KEY, '1') } catch { /* sin almacenamiento */ } }

export function Guide({ onEnd }: { onEnd: () => void }) {
  const nav = useNavigate(), [n, setN] = useState(0), [box, setBox] = useState<DOMRect | null>(null), next = useRef<HTMLButtonElement>(null)
  const step = STEPS[n], last = n === STEPS.length - 1
  const go = () => last ? onEnd() : setN(n + 1)
  useEffect(() => {
    nav(step.at, { replace: true, state: step.at === '/p/1' ? { bg: { pathname: '/', search: '', hash: '', state: null, key: 'tour' } } : null })
    let frame = 0, key = '', shown = false
    const follow = () => {
      const el = document.querySelector(`[data-tour=${step.find}]`)
      if (el) {
        if (!shown) { shown = true; el.scrollIntoView({ block: 'nearest' }); next.current?.focus({ preventScroll: true }) }
        const r = el.getBoundingClientRect(), k = `${r.x}|${r.y}|${r.width}|${r.height}`
        if (k !== key) { key = k; setBox(r) }
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [n])
  useEffect(() => {
    document.documentElement.classList.add('locked', 'touring')
    // Solo se puede usar el tutorial: el resto de la pantalla es una muestra.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onEnd() } else if (e.key === 'Tab') { e.preventDefault(); const b = [...document.querySelectorAll<HTMLElement>('.tip button')]; b[(b.indexOf(document.activeElement as HTMLElement) + 1) % b.length]?.focus() } }
    addEventListener('keydown', key, true)
    return () => { document.documentElement.classList.remove('locked', 'touring'); removeEventListener('keydown', key, true) }
  }, [])
  const vw = document.documentElement.clientWidth, vh = innerHeight
  const round = !!box && box.width < 90, pad = round ? 12 : 7, d = box ? Math.max(box.width, box.height) + pad * 2 : 0
  const spot = box && (round ? { left: box.x + box.width / 2 - d / 2, top: box.y + box.height / 2 - d / 2, width: d, height: d } : { left: Math.max(4, box.x - pad), top: box.y - pad, width: Math.min(vw - 8, box.width + pad * 2), height: box.height + pad * 2 })
  const w = Math.min(320, vw - 32), below = !!spot && spot.top + spot.height + 220 < vh
  const left = box ? Math.min(vw - w - 16, Math.max(16, box.x + box.width / 2 - w / 2)) : (vw - w) / 2
  return <div className="tour" role="dialog" aria-modal="true" aria-label="Tutorial">
    {spot && <button className="spot" tabIndex={-1} aria-hidden="true" style={spot} onClick={go}><i key={n} /></button>}
    <div className={`tip ${below ? 'below' : 'above'}`} style={{ ...{ '--arrow': box ? `${Math.min(w - 26, Math.max(26, box.x + box.width / 2 - left))}px` : '50%' }, width: w, left, ...(spot ? below ? { top: spot.top + spot.height + 18 } : { bottom: vh - spot.top + 18 } : { top: '35%' }) }}>
      <div aria-live="polite"><h2>{step.title}</h2><p>{step.text}</p></div>
      <div className="steps"><span aria-label={`Paso ${n + 1} de ${STEPS.length}`}>{STEPS.map((_, i) => <i key={i} className={i === n ? 'on' : ''} />)}</span>
        {!last && <button className="skip" onClick={onEnd}>Saltar</button>}<button className="btn" ref={next} onClick={go}>{last ? 'Empezar' : 'Siguiente'}</button></div>
    </div>
  </div>
}
