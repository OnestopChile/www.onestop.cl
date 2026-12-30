import { useEffect, useRef, useState, type FormEvent, Fragment } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CONDITION, DEFAULT_RATES, HttpError, STATUS, ago, api, clp, place, useApi, useRemoteChange, useSession, type Listing, type Profile, type Rates, type Trade, type TradeRow, SOURCE } from '../lib.ts'
import { Choice, Cover, Empty, Err, Icon, MoneySummary, Loading, Table, ask } from '../ui.tsx'
import { Deal, Freight } from './Deal.tsx'
import { Money } from './Publish.tsx'

const Status = ({ t }: { t: { status: Trade['status']; my_turn: boolean } }) =>
  <span className={`status ${t.my_turn ? 'turn' : t.status}`}>{t.my_turn ? 'Te toca' : t.status === 'pending' ? 'Esperando' : STATUS[t.status]}</span>

export function TradesPage() {
  const { me, unread } = useSession()
  const { data, error, reload } = useApi<TradeRow[]>('/trades')
  useEffect(() => { reload() }, [unread])
  if (!data) return error ? <Err>{error}</Err> : <Loading />
  if (!data.length) return <Empty title="Aún no tienes tratos"><p>Haz una oferta por algo que te guste, o publica y espera las tuyas.</p><Link className="btn" to="/">Explorar</Link></Empty>
  const groups: [string, TradeRow[]][] = [['Te toca', data.filter(t => t.my_turn)], ['En curso', data.filter(t => !t.my_turn && ['pending', 'accepted'].includes(t.status))], ['Cerrados', data.filter(t => ['rejected', 'cancelled', 'completed'].includes(t.status))]]
  return <><h1>Tratos</h1>{groups.filter(g => g[1].length).map(([title, list]) => <section key={title}><h2>{title}</h2><ul className="items trades">{list.map(t => {
    const mine = t.proposal.items.filter(i => i.user_id === me!.id), theirs = t.proposal.items.filter(i => i.user_id !== me!.id)
    return <li key={t.id}><Link to={`/tratos/${t.id}`} className={`item ${t.unread ? 'unread' : ''}`}><span className="pair">{[theirs[0], mine[0]].filter(Boolean).map(l => <Cover key={l.id} l={l} />)}</span>
      <span className="name"><b>{t.other_name}</b><small>{theirs[0]?.title ?? clp(t.proposal.cash)}{theirs.length > 1 && ` +${theirs.length - 1}`}</small></span><span className="end"><small>{ago(t.last_at)}</small>{t.unread && <i className="dot" aria-label="Con novedades" />}</span></Link></li> })}</ul></section>)}</>
}

// ---------- Armar oferta o contraoferta ----------
type Offer = { items: number[]; cash: number; cash_from: 'me' | 'them' | null; message: string }
function Shelf({ list, picked, locked, onToggle }: { list: Listing[]; picked: number[]; locked?: number; onToggle: (id: number) => void }) {
  const { platform } = useSession()
  return <ul className="shelf">{list.map(l => <li key={l.id}><label className={picked.includes(l.id) ? 'on' : ''}>
    <input type="checkbox" checked={picked.includes(l.id)} disabled={l.id === locked} onChange={() => onToggle(l.id)} /><Cover l={l} size="sm" /><span><b>{l.title}</b><small>{platform(l.platform).short} · {CONDITION[l.condition]}{l.i_want && ' · En tu lista'}</small></span></label></li>)}</ul>
}
function Builder({ mine, theirs, other, initial, locked, noItems, needItems, submit, onSend }: {
  mine: Listing[]; theirs: Listing[]; other: string; initial: Offer; locked?: number; noItems?: boolean; needItems?: boolean; submit: string; onSend: (o: Offer) => Promise<void>
}) {
  const { me } = useSession()
  const [o, set] = useState(initial), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const toggle = (id: number) => set(c => ({ ...c, items: c.items.includes(id) ? c.items.filter(x => x !== id) : [...c.items, id] }))
  const cash = o.cash_from ? o.cash : 0, rates = useApi<Rates>('/rates').data ?? DEFAULT_RATES, pct = (n: number) => `${String(n).replace('.', ',')}%`
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await onSend({ ...o, cash, cash_from: cash ? o.cash_from : null }) } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  const theirShelf = <section key="t"><h2>De {other}</h2>
    {theirs.length ? <Shelf list={theirs} picked={o.items} locked={locked} onToggle={toggle} /> : <p className="muted">No tiene nada disponible ahora.</p>}</section>
  const myShelf = <section key="m"><h2>Tuyo</h2>{noItems ? <p className="note">{other} solo acepta dinero por esta publicación.</p>
    : <>{mine.length ? <Shelf list={mine} picked={o.items} onToggle={toggle} /> : <p className="muted">No tienes nada publicado para ofrecer.</p>}<Link className="link" to="/publicar">Publicar otro</Link></>}</section>
  return <form className="form builder" onSubmit={send}>
    <div className="sticky"><Table p={{ items: [...mine, ...theirs].filter(l => o.items.includes(l.id)), cash, cash_from: cash ? (o.cash_from === 'me' ? me!.id : -1) : null }} me={me!.id} other={other} link={false} /></div>
    {locked ? [myShelf, theirShelf] : [theirShelf, myShelf]}
    <section><h2>Dinero</h2>
      <Choice label="¿Alguien suma dinero?" value={o.cash_from ?? 'no'} options={[['no', 'Nadie'], ['me', 'Yo pago'], ['them', `${other} paga`]]} onChange={v => set({ ...o, cash_from: v === 'no' ? null : v })} />
      {o.cash_from && <Money label="Monto" value={o.cash} onChange={n => set({ ...o, cash: n ?? 0 })} />}
      <p className="muted small">Comisión de Gms4All: en una venta, desde {pct(rates.sale)} a quien recibe el dinero; en un intercambio, {pct(rates.swap)} a cada parte sobre lo que recibe.</p>
      {needItems && <p className="muted small">{other} busca cambios: el dinero solo puede acompañar a un juego o consola.</p>}</section>
    <label>Mensaje (opcional)<textarea rows={2} maxLength={600} value={o.message} onChange={e => set({ ...o, message: e.target.value })} placeholder="Está impecable, lo jugué una vez…" /></label>
    <Err>{error}</Err>
    <button className="btn cta" disabled={busy}>{submit}</button>
  </form>
}
type WithListings = Profile & { listings: Listing[] }
const active = (u: WithListings) => u.listings.filter(l => l.status === 'active')

export function OfferPage() {
  const { id } = useParams(), nav = useNavigate(), { me } = useSession()
  const { data: l, error } = useApi<Listing & { open_trade: number | null }>(`/listings/${id}`)
  const { data: owner } = useApi<WithListings>(l ? `/users/${l.user_id}` : null), { data: mine } = useApi<WithListings>(`/users/${me!.id}`)
  if (error) return <Empty title={error} />
  if (!l || !owner || !mine) return <Loading />
  if (l.user_id === me!.id || l.status !== 'active') return <Empty title="No puedes ofertar por esta publicación"><Link className="btn" to="/">Explorar</Link></Empty>
  return <><Link className="back" to={`/p/${l.id}`}><Icon n="back" s={18} />{l.title}</Link><h1>Tu oferta</h1>
    {l.wants && <p className="note">A {l.user_name} le gustaría: {l.wants}</p>}
    {l.accepts_money && l.price && <p className="muted">Precio de referencia: {clp(l.price)}</p>}
    <Builder mine={active(mine)} theirs={active(owner)} other={l.user_name} locked={l.id} noItems={!l.accepts_trade} needItems={!l.accepts_money} submit="Enviar oferta"
      initial={{ items: [l.id], cash: l.accepts_trade ? 0 : l.price ?? 0, cash_from: l.accepts_trade ? null : 'me', message: '' }}
      onSend={async o => { try { nav(`/tratos/${(await api('/trades', 'POST', { listing_id: l.id, ...o })).id}`, { replace: true }) } catch (e) { if (e instanceof HttpError && e.data?.trade_id) nav(`/tratos/${e.data.trade_id}`); else throw e } }} /></>
}
export function CounterPage() {
  const { id } = useParams(), nav = useNavigate(), { me } = useSession()
  const { data: t, error } = useApi<Trade>(`/trades/${id}`)
  const { data: them } = useApi<WithListings>(t ? `/users/${t.other.id}` : null), { data: mine } = useApi<WithListings>(`/users/${me!.id}`)
  if (error) return <Empty title={error} />
  if (!t || !them || !mine) return <Loading />
  if (t.status !== 'pending') return <Empty title="Este trato ya no está abierto"><Link className="btn" to={`/tratos/${id}`}>Ver el trato</Link></Empty>
  const p = t.proposals.at(-1)!, gone = p.items.filter(i => i.status !== 'active')
  return <><Link className="back" to={`/tratos/${id}`}><Icon n="back" s={18} />Trato con {t.other.name}</Link><h1>{t.my_turn ? 'Pide más' : 'Mejora tu propuesta'}</h1>
    {gone.length > 0 && <p className="note">Ya no está disponible y lo quitamos: {gone.map(g => g.title).join(', ')}.</p>}
    <Builder mine={active(mine)} theirs={active(them)} other={t.other.name} submit={t.my_turn ? 'Enviar contraoferta' : 'Enviar nueva propuesta'}
      initial={{ items: p.items.filter(i => i.status === 'active').map(i => i.id), cash: p.cash, cash_from: p.cash_from ? (p.cash_from === me!.id ? 'me' : 'them') : null, message: '' }}
      onSend={async o => { await api(`/trades/${id}/counter`, 'POST', { ...o, proposal_id: p.id }); nav(`/tratos/${id}`, { replace: true }) }} /></>
}

// ---------- Trato ----------
const EVENT: Record<string, [string, string]> = {
  accepted: ['Aceptaste el trato', 'aceptó el trato'], rejected: ['Rechazaste la propuesta', 'rechazó la propuesta'], cancelled: ['Cancelaste el trato', 'canceló el trato'],
  agreed: ['Diste tu conformidad', 'dio su conformidad'], received: ['Marcaste que lo recibiste', 'marcó que lo recibió'], delivered: ['Subiste el comprobante de entrega', 'subió el comprobante de entrega'], paid: ['Pagaste: el dinero quedó retenido', 'pagó: el dinero quedó retenido'],
  address: ['Indicaste tu dirección', 'indicó su dirección'], shipped: ['Registraste tu envío', 'registró su envío'], meet: ['Elegiste entregar en persona', 'eligió entregar en persona'],
  auto: ['Se cumplió el plazo sin problemas informados', ''], dispute: ['Informaste un problema', 'informó un problema'], solved: ['Retiraste el problema', 'retiró el problema'], completed: ['Trato completado', 'completó el trato'], gone: ['Se cerró: ya lo intercambiaste con otra persona', 'ya intercambió lo publicado con otra persona'],
}
export function TradePage() {
  const { id } = useParams(), { me, refresh } = useSession()
  const { data: t, error, reload, set } = useApi<Trade>(`/trades/${id}`)
  const [err, setErr] = useState(''), [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) reload() }, 8000); return () => clearInterval(i) }, [reload])
  useRemoteChange(reload)
  useEffect(() => { if (t) refresh().catch(() => {}) }, [t?.messages.length, t?.proposals.length])
  if (!t) return error ? <Empty title={error}><Link className="btn" to="/tratos">Mis tratos</Link></Empty> : <Loading />
  const p = t.proposals.at(-1)!, name = t.other.name
  const act = async (path: string, body: object = {}) => {
    setErr(''); setBusy(true)
    try { set(await api<Trade>(`/trades/${id}/${path}`, 'POST', body)); setAck(false); return true }
    catch (e) { setErr((e as Error).message); if (e instanceof HttpError && e.status === 409) { if (e.data?.edited) setAck(true); reload() } return false }
    finally { setBusy(false) }
  }
  const say = async (e: FormEvent) => { e.preventDefault(); if (text.trim() && await act('messages', { body: text })) { setText(''); setTimeout(() => end.current?.scrollIntoView({ block: 'end' })) } }
  const feed = [...t.proposals.map((x, i) => ({ at: x.created_at, k: `p${x.id}`, p: x, n: i })), ...t.messages.map(m => ({ at: m.created_at, k: `m${m.id}`, m }))].sort((a, b) => a.at - b.at)
  const open = t.status === 'pending' || t.status === 'accepted'
  return <div className="trade">
    <Link className="back" to="/tratos"><Icon n="back" s={18} />Tratos</Link>
    <h1><Link to={`/u/${t.other.id}`}>{name}</Link></h1>
    <p><Status t={t} /> {place(t.other) && <span className="muted small">{place(t.other)}</span>}</p>
    <div className="deal"><Table p={p} me={me!.id} other={name} />{p.message && <p className="pre quote">{p.author_id === me!.id ? 'Tú' : name}: {p.message}</p>}</div>
    {t.values.some(v => v.mine) && t.values.some(v => !v.mine) && <section className="values"><h2>Valor de mercado</h2>
      <dl className="fee">{t.values.map(v => <Fragment key={v.listing_id}><dt>{v.mine ? 'Entregas' : 'Recibes'}: {v.title}<small className="muted"> · {SOURCE[v.source]}</small></dt><dd>{clp(v.value)}</dd></Fragment>)}</dl>
      {t.money.swap > 0 && <p className="muted small">Cada persona paga {String(t.money.swap_rate).replace('.', ',')}% del valor de lo que recibe.</p>}</section>}
    {t.status === 'pending' && <MoneySummary m={t.money} />}
    <Err>{err}</Err>
    {t.my_turn && <div className="actions main">
      <button className="btn cta" disabled={busy} onClick={() => act('accept', { proposal_id: p.id, ack_edited: ack })}>{ack ? 'Lo revisé, aceptar igual' : 'Aceptar trato'}</button>
      <Link className="btn" data-tour="pedir" to="contraoferta">Pedir más</Link>
      <button className="btn ghost" disabled={busy} onClick={async () => { if (await ask('¿Rechazar esta propuesta? El trato se cierra.', 'Rechazar')) act('close') }}>Rechazar</button></div>}
    {t.status === 'pending' && !t.my_turn && <div className="actions main"><Link className="btn ghost" to="contraoferta">Mejorar mi propuesta</Link><button className="btn ghost" disabled={busy} onClick={async () => { if (await ask('¿Retirar tu propuesta? El trato se cierra.', 'Retirar')) act('close') }}>Retirar</button></div>}
    {t.status === 'accepted' && <Deal t={t} me={me!.id} act={act} busy={busy} />}
    {t.status === 'completed' && <><p className="note">Trato completado.{t.money.status === 'held' && (t.money.pay > 0 || t.money.payout > 0) ? ' El dinero está en revisión: se libera cuando Gms4All lo apruebe.' : t.money.payout > 0 && ` Se te liberaron ${clp(t.money.payout)}.`}</p><MoneySummary m={t.money} /></>}
    {t.status === 'cancelled' && t.money.pay > 0 && (t.money.status === 'held' || t.money.status === 'refunded') && <p className="note">{t.money.status === 'held' ? `Tu pago de ${clp(t.money.pay)} está en revisión: se devuelve cuando Gms4All lo apruebe.` : `Se te devolvieron ${clp(t.money.pay)}.`}</p>}
    {t.status === 'completed' && <Freight t={t} act={act} busy={busy} />}
    {t.status === 'completed' && !t.i_rated && <Rate name={name} onSend={b => act('rating', b)} />}
    <section><h2>Mensajes</h2><ol className="feed">{feed.map(f => 'p' in f && f.p
      ? <li key={f.k} className="ev"><b>{f.p.author_id === me!.id ? 'Tú' : name}</b> {f.n === 0 ? (f.p.author_id === me!.id ? 'hiciste' : 'hizo') + ' la primera oferta' : (f.p.author_id === me!.id ? 'enviaste' : 'envió') + ' una nueva propuesta'}: {summary(f.p, me!.id)}{f.p.message && f.p !== p && <> “{f.p.message}”</>} <small>· {ago(f.at)}</small></li>
      : 'm' in f && f.m ? f.m.kind === 'event' ? <li key={f.k} className="ev">{f.m.body === 'completed' ? 'Trato completado' : f.m.body === 'auto' ? EVENT.auto[0] : f.m.user_id === me!.id ? EVENT[f.m.body]?.[0] : `${name} ${EVENT[f.m.body]?.[1]}`} <small>{ago(f.at)}</small></li>
        : <li key={f.k} className={`msg ${f.m.user_id === me!.id ? 'mine' : ''}`}><p className="pre">{f.m.body}</p><small>{ago(f.at)}</small></li> : null)}</ol>
      {(open || t.status === 'completed') && <form className="say" onSubmit={say}><input value={text} onChange={e => setText(e.target.value)} maxLength={1000} aria-label={`Mensaje para ${name}`} placeholder={`Escríbele a ${name}`} /><button className="btn" disabled={busy || !text.trim()}>Enviar</button></form>}<div ref={end} /></section>
  </div>
}
function summary(p: Trade['proposals'][number], me: number) {
  const side = (mine: boolean) => [...p.items.filter(i => (i.user_id === me) === mine).map(i => i.title), ...(p.cash && (p.cash_from === me) === mine ? [clp(p.cash)] : [])].join(' + ')
  return `entregas ${side(true)} y recibes ${side(false)}`
}
function Rate({ name, onSend }: { name: string; onSend: (b: object) => void }) {
  const [stars, setStars] = useState(''), [comment, setComment] = useState('')
  return <form className="form note" onSubmit={e => { e.preventDefault(); onSend({ stars: Number(stars), comment }) }}>
    <Choice label={`¿Cómo fue el trato con ${name}?`} value={stars} options={[['1', '★ Malo'], ['2', '★★'], ['3', '★★★'], ['4', '★★★★'], ['5', '★★★★★ Excelente']]} onChange={setStars} />
    <label>Comentario (opcional)<input value={comment} maxLength={300} onChange={e => setComment(e.target.value)} /></label>
    <button className="btn" disabled={!stars}>Calificar</button></form>
}
