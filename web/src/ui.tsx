import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { net, CONDITION, clp, place, useSession, type Listing, type Proposal } from './lib.ts'

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5', shelf: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 1.5 15.5-4 .5z', plus: 'M12 4v16M4 12h16',
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-4 3.5-6 8-6s8 2 8 6',
  pad: 'M7 7h10a5 5 0 0 1 4.8 6.3l-1 3.4a2.2 2.2 0 0 1-3.8.8L15 15H9l-2 2.500a2.2 2.2 0 0 1-3.8-.8l-1-3.400A5 5 0 0 1 7 7ZM8 9.500v3M6.5 11h3M15.5 11h.01M17.5 11h.01',
  check: 'M4 12.500l5 5L20 6.5', x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', heart: 'M12 20S4 15 4 9.500A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.500C20 15 12 20 12 20Z', camera: 'M4 8h4l1.5-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
}
export const Icon = ({ n, s = 22 }: { n: keyof typeof PATHS; s?: number }) =>
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[n]} /></svg>

/** Carátula: franja de la consola arriba, foto o título grande abajo. */
export function Cover({ l, size = 'md' }: { l: Pick<Listing, 'platform' | 'title' | 'photos' | 'kind'>; size?: 'sm' | 'md' | 'lg' }) {
  const p = useSession().platform(l.platform)
  const title = l.kind === 'console' ? l.title.split(' · ')[1] ?? p.name : l.title
  return <div className={`cover ${size}`} style={{ '--pc': p.color } as React.CSSProperties}>
    <div className="band"><span>{p.short}</span></div>
    {l.photos[0] ? <img src={net.photo(l.photos[0])} alt="" loading="lazy" />
      : <div className="face">{l.kind === 'console' && size !== 'sm' && <Icon n="pad" s={size === 'lg' ? 72 : 44} />}{size !== 'sm' && <b style={{ '--len': Math.min(Math.max(title.length, 10), 60), '--word': Math.max(...title.split(/[\s-]+/).map(w => w.length)) } as React.CSSProperties}>{title}</b>}{size === 'sm' && <Icon n={l.kind === 'console' ? 'pad' : 'shelf'} s={20} />}</div>}
  </div>
}
export const Price = ({ n }: { n: number }) => <span className="price">{clp(n)}</span>

export function Terms({ l }: { l: Listing }) {
  return <div className="terms">
    {l.accepts_money && (l.price ? <Price n={l.price} /> : <span className="tag">Escucha ofertas en dinero</span>)}
    {l.accepts_trade && <span className="tag"><Icon n="swap" s={14} />Cambia</span>}
  </div>
}
export function Card({ l }: { l: Listing }) {
  return <Link to={`/p/${l.id}`} className="card">
    <Cover l={l} />
    <div className="card-body">
      <h3>{l.title}</h3>
      <p className="muted small">{CONDITION[l.condition]}{place(l) && <><br />{l.comuna || l.region}</>}</p>
      <Terms l={l} />
      {l.i_want && <p className="hit">Está en tu lista</p>}
      {l.they_want && <p className="hit">Busca tu {l.they_want}</p>}
      {l.status === 'paused' && <p className="hit off">Pausada</p>}
      {l.status === 'reserved' && <p className="hit off">Reservada</p>}
    </div>
  </Link>
}
export const Grid = ({ items }: { items: Listing[] }) => <div className="grid">{items.map(l => <Card key={l.id} l={l} />)}</div>

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children}</div>
}
export const Err = ({ children }: { children?: ReactNode }) => children ? <p className="error" role="alert">{children}</p> : null
/** Pregunta sí/no dentro de la app. */
export function ask(question: string, yes: string): Promise<boolean> {
  return new Promise(done => {
    const d = document.createElement('dialog'), p = document.createElement('p'), row = document.createElement('div')
    const button = (text: string, cls: string, v: string) => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = () => d.close(v); row.append(b) }
    p.textContent = question; row.className = 'actions'
    button(yes, 'btn', 'yes'); button('Volver', 'btn ghost', '')
    d.append(p, row); d.onclose = () => { d.remove(); done(d.returnValue === 'yes') }
    document.body.append(d); d.showModal()
  })
}
export const Loading = () => <p className="muted loading" role="status">Cargando…</p>

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | ''; options: [T, string][]; onChange: (v: T) => void }) {
  return <fieldset><legend>{label}</legend><div className="chips">{options.map(([v, t]) =>
    <label key={v} className={`chip ${value === v ? 'on' : ''}`}><input type="radio" name={label} checked={value === v} onChange={() => onChange(v)} />{t}</label>)}</div></fieldset>
}
export const Stars = ({ n, count }: { n: number | null; count: number }) =>
  <span className="small">{n ? <><b>★ {n.toLocaleString('es-CL')}</b> <span className="muted">({count})</span></> : <span className="muted">Sin calificaciones</span>}</span>

/** La mesa: lo que entrego y lo que recibo, siempre desde mi lado. */
export function Table({ p, me, other, link = true }: { p: Pick<Proposal, 'items' | 'cash' | 'cash_from'>; me: number; other: string; link?: boolean }) {
  const side = (mine: boolean) => {
    const items = p.items.filter(i => (i.user_id === me) === mine)
    const cash = p.cash > 0 && (p.cash_from === me) === mine
    return <div className={`side ${mine ? 'give' : 'get'}`}>
      <h4>{mine ? 'Tú entregas' : 'Tú recibes'}</h4>
      {items.map(i => {
        const row = <><Cover l={i} size="sm" /><span><b>{i.title}</b><small>{CONDITION[i.condition]}</small>
          {i.status !== 'active' && i.status !== 'reserved' && <small className="warn">{i.status === 'traded' ? 'Ya se intercambió' : 'No disponible'}</small>}
          {i.edited && !mine && <small className="warn">Editado después de la propuesta</small>}</span></>
        return link ? <Link key={i.id} to={`/p/${i.id}`} className="titem">{row}</Link> : <div key={i.id} className="titem">{row}</div>
      })}
      {cash && <div className="titem cash"><Price n={p.cash} /></div>}
      {!items.length && !cash && <p className="muted small">{mine ? 'Nada todavía' : `Nada de ${other}`}</p>}
    </div>
  }
  return <div className="table">{side(true)}<span className="pivot"><Icon n="swap" s={20} /></span>{side(false)}</div>
}
