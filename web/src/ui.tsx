import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AccessoryArt, ConsoleArt, GameArt } from './Art.tsx'
import { net, CONDITION, clp, feeOf, useSession, type Money, type Kind, type Listing, type Proposal, SOURCE, type Source } from './lib.ts'

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5', shelf: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 1.5 15.5-4 .5z', plus: 'M12 4v16M4 12h16',
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-4 3.5-6 8-6s8 2 8 6',
  pad: 'M7 7h10a5 5 0 0 1 4.8 6.3l-1 3.4a2.2 2.2 0 0 1-3.8.8L15 15H9l-2 2.500a2.2 2.2 0 0 1-3.8-.8l-1-3.400A5 5 0 0 1 7 7ZM8 9.500v3M6.5 11h3M15.5 11h.01M17.5 11h.01',
  bell: 'M6 16V10a6 6 0 0 1 12 0v6l2 2H4ZM10 21h4',
  lock: 'M6 11h12v9H6ZM9 11V8a3 3 0 0 1 6 0v3',
  sliders: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM8 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6ZM8.500 12l2.500 2.500 4.500-5', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  help: 'M9.5 9a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.3 1.1-1.3 2.2M12 17.2v.1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', check: 'M4 12.500l5 5L20 6.5', x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', heart: 'M12 20S4 15 4 9.500A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.500C20 15 12 20 12 20Z', camera: 'M4 8h4l1.5-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
}
export const Icon = ({ n, s = 22 }: { n: keyof typeof PATHS; s?: number }) =>
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[n]} /></svg>

/** Imagen de un juego o consola: la foto del dueño o, si no hay, una ilustración propia. */
export function Cover({ l, size = 'sm' }: { l: { platform: string; title: string; kind: Kind; photos?: string[]; cover?: string | null }; size?: 'sm' | 'lg' }) {
  const p = useSession().platform(l.platform), image = l.photos?.[0] ?? l.cover
  return <span className={`cover ${size}`}>{image ? <img src={net.photo(image)} alt="" loading="lazy" /> : l.kind === 'console' ? <ConsoleArt {...p} /> : l.kind === 'accessory' ? <AccessoryArt color={p.color} title={l.title} /> : <GameArt title={l.title} />}</span>
}
export const Price = ({ n }: { n: number }) => <b className="price">{clp(n)}</b>

export function Terms({ l }: { l: Listing }) {
  return <p className="terms">{l.accepts_money && (l.price ? <Price n={l.price} /> : 'Escucha ofertas')}{l.accepts_trade && <span className="muted">{l.accepts_money ? 'o cambio' : 'Solo cambio'}</span>}</p>
}
/** Fila compacta. Al tocarla, la ficha se abre encima sin perder el lugar en la lista. */
export function Item({ l, first }: { l: Listing; first?: boolean }) {
  const loc = useLocation(), p = useSession().platform(l.platform)
  const hint = l.i_want ? 'Está en tu lista' : l.they_want ? `Busca tu ${l.they_want}` : ''
  const off = l.status === 'paused' ? 'Pausada' : l.status === 'reserved' ? 'Reservada' : ''
  return <li><Link to={`/p/${l.id}`} state={{ bg: loc }} className="item" data-tour={first ? 'juego' : undefined}>
    <Cover l={l} />
    <span className="name"><b>{l.kind === 'console' ? p.name : l.title}</b><small>{l.kind === 'console' ? l.title.split(' · ')[1] ?? 'Consola' : p.short}{off && ` · ${off}`}</small></span>
    {hint && <span className="match" title={hint}><Icon n="heart" s={16} /><span className="sr">{hint}</span></span>}
    <span className="end">{l.price && l.accepts_money ? <Price n={l.price} /> : null}{l.accepts_trade && <small>{l.price && l.accepts_money ? 'o cambio' : 'Cambio'}</small>}</span>
  </Link></li>
}
/** Cuánto descuenta Gmz4All y cuánto llega a quien recibe el dinero. */
export function FeeTable({ amount, rate }: { amount: number; rate: number }) {
  return <dl className="fee"><dt>{amount ? 'Monto' : 'Comisión Gmz4All'}</dt><dd>{amount ? clp(amount) : `${rate}%`}</dd>
    {!!amount && <><dt>Comisión Gmz4All ({rate}%)</dt><dd>−{clp(feeOf(amount, rate))}</dd><dt className="total">Recibes</dt><dd className="total">{clp(amount - feeOf(amount, rate))}</dd></>}</dl>
}
/** Lo que una persona paga y recibe en un trato, con la comisión a la vista. */
export function MoneySummary({ m }: { m: Money }) {
  if (!m.cash_out && !m.cash_in && !m.sale && !m.swap && !m.deposit) return null
  const pct = (n: number) => `${String(n).replace('.', ',')}%`
  return <dl className="fee">
    {m.cash_out > 0 && <><dt>Dinero que pones</dt><dd>{clp(m.cash_out)}</dd></>}
    {m.cash_in > 0 && <><dt>Dinero que te pagan</dt><dd>{clp(m.cash_in)}</dd></>}
    {m.sale > 0 && <><dt>Comisión por venta ({pct(m.sale_rate)})</dt><dd>{clp(m.sale)}</dd></>}
    {m.swap > 0 && <><dt>Comisión por intercambio ({pct(m.swap_rate)})</dt><dd>{clp(m.swap)}</dd></>}
    {m.deposit > 0 && <><dt>Garantía (se devuelve)</dt><dd>{clp(m.deposit)}</dd></>}
    <dt className="total">Pagas tú</dt><dd className="total">{clp(m.pay)}</dd>
    {m.cash_in > 0 && <><dt className="total">Recibes</dt><dd className="total">{clp(m.payout)}</dd></>}</dl>
}
export const PackagePhotos = ({ photos }: { photos: { file: string; label: string }[] }) => !photos.length ? null :
  <div className="photos">{photos.map(p => <a key={p.file} className="photo" href={net.photo(p.file)} target="_blank" rel="noopener noreferrer"><img src={net.photo(p.file)} alt={p.label} /></a>)}</div>
export const Items = ({ items }: { items: Listing[] }) => <ul className="items">{items.map((l, i) => <Item key={l.id} l={l} first={!i} />)}</ul>

/** Ficha que sube desde abajo (centrada en pantallas grandes). */
export function Sheet({ label, children }: { label: string; children: ReactNode }) {
  const nav = useNavigate(), box = useRef<HTMLDivElement>(null)
  const close = () => nav(-1)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close() }
    box.current?.focus({ preventScroll: true }); document.documentElement.classList.add('locked'); addEventListener('keydown', key)
    return () => { document.documentElement.classList.remove('locked'); removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }) }
  }, [])
  return <div className="veil" onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
      <button className="close" aria-label="Cerrar" onClick={close}><Icon n="x" s={20} /></button>{children}</div></div>
}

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
export function Loading() {
  return <div className="loading" role="status"><span className="sr">Cargando…</span>{[0, 1, 2, 3].map(i => <i key={i} aria-hidden="true" />)}</div>
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | ''; options: [T, string][]; onChange: (v: T) => void }) {
  return <fieldset><legend>{label}</legend><div className="chips">{options.map(([v, t]) =>
    <label key={v} className={`chip ${value === v ? 'on' : ''}`}><input type="radio" name={label} checked={value === v} onChange={() => onChange(v)} />{t}</label>)}</div></fieldset>
}
export const Stars = ({ n, count }: { n: number | null; count: number }) =>
  <span className="small">{n ? <><b>★ {n.toLocaleString('es-CL')}</b> <span className="muted">({count})</span></> : <span className="muted">Sin calificaciones</span>}</span>

type Worth = { listing_id: number; value: number; source: Source }
/** Mesa de intercambio: lo que entrego y lo que recibo, desde mi lado, y una balanza con el valor de mercado. */
export function Table({ p, me, other, values, link = true, compact }: { p: Pick<Proposal, 'items' | 'cash' | 'cash_from'>; me: number; other: string; values?: Worth[]; link?: boolean; compact?: boolean }) {
  const worth = (id: number) => values?.find(v => v.listing_id === id)
  const cashOf = (mine: boolean) => p.cash > 0 && (p.cash_from === me) === mine ? p.cash : 0
  const total = (mine: boolean) => p.items.filter(i => (i.user_id === me) === mine).reduce((n, i) => n + (worth(i.id)?.value ?? 0), cashOf(mine))
  const side = (mine: boolean) => {
    const items = p.items.filter(i => (i.user_id === me) === mine), cash = cashOf(mine)
    return <div className={`side ${mine ? 'give' : 'get'}`}>
      <h4>{mine ? 'Tú entregas' : 'Tú recibes'}</h4>
      <div className="cards">{items.map(i => {
        const v = worth(i.id)
        const card = <><Cover l={i} size="sm" /><span><b>{i.title}</b><small>{CONDITION[i.condition]}</small>{v && <small className="worth" title={SOURCE[v.source]}>{clp(v.value)}{v.source === 'declarado' && '*'}</small>}
          {i.status !== 'active' && i.status !== 'reserved' && <small className="warn">{i.status === 'traded' ? 'Ya se intercambió' : 'No disponible'}</small>}
          {i.edited && !mine && <small className="warn">Editado después de la propuesta</small>}</span></>
        return link ? <Link key={i.id} to={`/p/${i.id}`} className="titem">{card}</Link> : <div key={i.id} className="titem">{card}</div>
      })}
        {cash > 0 && <div className="titem cash"><span className="coin">$</span><span><b><Price n={cash} /></b><small>En dinero</small></span></div>}
        {!items.length && !cash && <p className="muted small">{mine ? 'Nada todavía' : `Nada de ${other}`}</p>}</div>
    </div>
  }
  const give = total(true), get = total(false), ready = give > 0 && get > 0 && p.items.every(i => worth(i.id))
  // Hasta 10% de diferencia se considera parejo.
  const gap = ready ? (get - give) / Math.max(get, give) : 0, even = Math.abs(gap) <= .1
  return <div className={`mesa ${compact ? 'compact' : ''}`}>
    <div className="table">{side(true)}<span className="pivot"><Icon n="swap" s={18} /></span>{side(false)}</div>
    {ready && <div className={`scale ${even ? 'even' : gap > 0 ? 'up' : 'down'}`} role="status">
      <div className="beam" style={{ rotate: `${Math.max(-1, Math.min(1, gap * 1.6)) * 7}deg` }} aria-hidden="true"><i>{clp(give)}</i><i>{clp(get)}</i></div>
      <span className="fulcrum" aria-hidden="true" />
      <p><b>{even ? 'Cambio parejo' : gap > 0 ? `Recibes ${clp(get - give)} más en valor` : `Entregas ${clp(give - get)} más en valor`}</b></p>
    </div>}
    {!compact && p.items.some(i => worth(i.id)?.source === 'declarado') && <p className="muted small">* Sin referencia de mercado: es el valor que declaró su dueño.</p>}
  </div>
}

/** Lo que protege un trato, dicho donde se toma la decisión. */
export function Backing({ text = 'Tu trato tiene respaldo', sub = 'Pago retenido hasta que confirmes y 3 días hábiles para reclamar.', slim }: { text?: string; sub?: string; slim?: boolean }) {
  return <Link to="/respaldo" className={`backing ${slim ? 'slim' : ''}`}><span><Icon n="shield" s={slim ? 16 : 24} /></span><span><b>{text}</b>{!slim && <small>{sub}</small>}</span></Link>
}
/** Vitrina: cada publicación como una carátula, con el lomo del color de su fabricante. */
export function Tile({ l, first }: { l: Listing; first?: boolean }) {
  const loc = useLocation(), p = useSession().platform(l.platform)
  const hint = l.i_want ? 'Está en tu lista' : l.they_want ? `Busca tu ${l.they_want}` : ''
  return <li><Link to={`/p/${l.id}`} state={{ bg: loc.state?.bg ?? loc }} className={`tile ${p.maker.toLowerCase()}`} data-tour={first ? 'juego' : undefined}>
    <span className="case"><Cover l={l} />{hint && <span className="want" title={hint}><Icon n="heart" s={14} /><span className="sr">{hint}</span></span>}<span className="tag">{p.short}</span></span>
    <b>{l.kind === 'console' ? p.name : l.title}</b>
    <small>{l.price && l.accepts_money ? <><Price n={l.price} />{l.accepts_trade && <span className="swaps" title="También por cambio"><Icon n="swap" s={13} /><span className="sr"> o cambio</span></span>}</> : 'Cambio'}</small>
  </Link></li>
}
