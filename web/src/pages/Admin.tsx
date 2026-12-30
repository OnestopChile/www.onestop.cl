// Panel de administración.
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BUNDLED, PLACES, SLIDES, chosen, imageUrl, type Place } from '../look.ts'
import { ago, api, clp, net, useApi, useRemoteChange, useSession, type AdminListing, type AdminUser, type Look, type Overview, type Rates, SOURCE, type Slide } from '../lib.ts'
import { Empty, Err, Loading, PackagePhotos, ask } from '../ui.tsx'
import { TICKET_STATE, topicName } from './Help.tsx'
import { shrink } from './Publish.tsx'

const MONEY: Record<string, string> = { due: 'Por pagar', held: 'Retenido', released: 'Liberado', refunded: 'Devuelto', void: 'Anulado' }
const STATE: Record<string, string> = { accepted: 'En curso', completed: 'Completado', cancelled: 'Anulado' }
const TABS = [['resumen', 'Resumen'], ['temas', 'Temas'], ['usuarios', 'Usuarios'], ['publicaciones', 'Publicaciones'], ['tratos', 'Transacciones'], ['comisiones', 'Comisiones'], ['premium', 'Premium'], ['precios', 'Precios'], ['caratulas', 'Carátulas'], ['apariencia', 'Apariencia'], ['mensajes', 'Mensajes'], ['bitacora', 'Bitácora']] as const
type Props = { d: Overview; change: (path: string, method: string, body: object) => Promise<void> }

export function AdminPage() {
  const { me, refresh } = useSession(), [params, setParams] = useSearchParams()
  const { data: d, error, reload, set } = useApi<Overview>(me?.admin ? '/admin' : null)
  useRemoteChange(reload)
  const [err, setErr] = useState('')
  if (!me?.admin) return <Empty title="Solo para administración" />
  if (!d) return error ? <Err>{error}</Err> : <Loading />
  const change: Props['change'] = async (path, method, body) => {
    setErr('')
    try { set(await api(`/admin/${path}`, method, body)); await refresh() } catch (e) { setErr((e as Error).message); throw e }
  }
  const tab = params.get('ver') ?? 'resumen', x = d.totals
  const pending: Record<string, number> = { temas: x.tickets, usuarios: x.waiting, tratos: x.disputes + x.late + x.releases, premium: d.premium.requests.filter(r => r.status === 'pendiente').length }
  const go = (v: string) => { setErr(''); setParams({ ver: v }, { replace: true }) }
  const p = { d, change }
  return <div className="admin">
    <h1>Administración</h1>
    <div className="tabs" role="group" aria-label="Sección">{TABS.map(([v, t]) => <button key={v} aria-pressed={tab === v} onClick={() => go(v)}>{t}{pending[v] > 0 && <i className="count">{pending[v]}</i>}</button>)}</div>
    <Err>{err}</Err>
    {tab === 'resumen' && <Summary {...p} go={go} />}
    {tab === 'temas' && <Tickets {...p} />}
    {tab === 'usuarios' && <Users {...p} />}
    {tab === 'publicaciones' && <Listings {...p} />}
    {tab === 'tratos' && <Deals {...p} />}
    {tab === 'comisiones' && <><RatesForm {...p} /><Holidays {...p} /></>}
    {tab === 'premium' && <PremiumAdmin {...p} />}
    {tab === 'precios' && <Prices {...p} />}
    {tab === 'caratulas' && <Covers />}
    {tab === 'apariencia' && <Appearance {...p} />}
    {tab === 'mensajes' && <><p className="muted small">Correos y WhatsApp automáticos. “Pendiente” significa que aún no salió; sin un servicio conectado, ninguno sale.</p>
      {d.messages.length ? <ul className="deals">{d.messages.map(m => <li key={m.id}><p><b>{m.channel === 'email' ? 'Correo' : 'WhatsApp'} a {m.name}</b><span className="muted">{m.status === 'enviado' ? 'Enviado' : m.status === 'error' ? 'Falló' : 'Pendiente'}</span></p>
        <p className="muted small">{m.to_address} · {m.subject} · {ago(m.created_at)}{m.error && ` · ${m.error}`}</p></li>)}</ul> : <p className="muted">Sin mensajes todavía.</p>}</>}
    {tab === 'bitacora' && (d.log.length ? <ul className="deals">{d.log.map(l => <li key={l.id}><p className="small">{l.action}</p><p className="muted small">{l.name} · {ago(l.created_at)}</p></li>)}</ul> : <p className="muted">Sin movimientos todavía.</p>)}
  </div>
}

function Summary({ d, change, go }: Props & { go: (v: string) => void }) {
  const x = d.totals, [title, setTitle] = useState(''), [body, setBody] = useState(''), [sent, setSent] = useState(false)
  const todo = ([['tratos', x.releases, 'pago o devolución espera tu aprobación', 'pagos o devoluciones esperan tu aprobación'], ['temas', x.tickets, 'tema espera tu respuesta', 'temas esperan tu respuesta'], ['tratos', x.disputes, 'trato con dinero retenido por un problema', 'tratos con dinero retenido por un problema'], ['usuarios', x.waiting, 'cuenta espera aprobación', 'cuentas esperan aprobación'], ['tratos', x.late, 'trato atrasado: falta un envío o “Lo recibí”', 'tratos atrasados: falta un envío o “Lo recibí”']] as const).filter(t => t[1] > 0)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!await ask(`¿Enviar “${title}” a todas las personas?`, 'Enviar')) return
    await change('announce', 'POST', { title, body }).then(() => { setTitle(''); setBody(''); setSent(true) }, () => {})
  }
  return <>
    <section><h2>Pendientes</h2>{todo.length ? <ul className="deals">{todo.map(([v, n, one, many]) => <li key={one}><button className="link" onClick={() => go(v)}>{n} {n === 1 ? one : many}</button></li>)}</ul> : <p className="muted">Nada pendiente.</p>}</section>
    <dl className="stats">{[['Comisiones cobradas', clp(x.earned)], ['Comisiones por liberar', clp(x.pending)], ['Dinero retenido', clp(x.custody)], ['Tratos completados', x.completed], ['Usuarios', x.users]].map(([t, v]) =>
      <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
    <section><h2>Aviso a todos</h2><form className="form" onSubmit={send}>
      <label>Título<input value={title} maxLength={60} onChange={e => { setTitle(e.target.value); setSent(false) }} /></label>
      <label>Mensaje (opcional)<textarea rows={2} maxLength={200} value={body} onChange={e => setBody(e.target.value)} /></label>
      {sent && <p className="note" role="status">Aviso enviado</p>}
      <button className="btn" disabled={title.trim().length < 4}>Enviar aviso</button></form></section>
  </>
}

function Tickets({ d }: Props) {
  return d.tickets.length ? <ul className="items">{d.tickets.map(k => <li key={k.id}><Link className={`item ${k.status === 'abierto' ? 'unread' : ''}`} to={`/ayuda/${k.id}`}>
    <span className="name"><b>{topicName(k)}</b><small>{k.user_name} · {TICKET_STATE[k.status]}{k.trade_id ? ` · trato #${k.trade_id}` : ''}</small></span><span className="end"><small>{ago(k.updated_at)}</small></span></Link></li>)}</ul>
    : <p className="muted">Nadie ha levantado un tema.</p>
}

function Users({ d, change }: Props) {
  const [q, setQ] = useState(''), { data, reload } = useApi<AdminUser[]>(`/admin/users?q=${encodeURIComponent(q)}`)
  const set = async (u: AdminUser, state: 'activo' | 'baja') => {
    if (state === 'baja' && !await ask(`¿Dar de baja a ${u.name}? No podrá publicar ni negociar, y se cierran sus ofertas pendientes.`, 'Dar de baja')) return
    await change(`users/${u.id}`, 'POST', { state }).then(reload, () => {})
  }
  return <>
    <Support d={d} change={change} />
    <label className="check"><input type="checkbox" checked={d.settings.approve} onChange={e => change('settings', 'PUT', { approve: e.target.checked }).catch(() => {})} />Las cuentas nuevas necesitan mi aprobación</label>
    <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o correo" aria-label="Buscar personas" />
    {!data ? <Loading /> : <ul className="deals">{data.map(u => <li key={u.id}>
      <p><b>{u.name}</b><span className={`state ${u.state}`}>{u.state === 'activo' ? 'Activa' : u.state === 'baja' ? 'De baja' : 'Por aprobar'}</span></p>
      <p className="muted small">{u.email} · {u.phone ? <Phone n={u.phone} /> : 'Sin teléfono'}{u.phone_changes.map(c => <span key={c.created_at}><br />{c.new_phone ? `Cambió de ${c.old_phone} a ${c.new_phone}` : `Liberaste el ${c.old_phone}`} {ago(c.created_at)}</span>)}<br />{[u.comuna, u.region].filter(Boolean).join(', ')} · {u.listings} publicadas · {u.completed} tratos</p>
      <div className="actions">{u.state !== 'activo' && <button className="btn" onClick={() => set(u, 'activo')}>{u.state === 'pendiente' ? 'Aceptar' : 'Reactivar'}</button>}
        {u.state !== 'baja' && <button className="btn ghost" onClick={() => set(u, 'baja')}>{u.state === 'pendiente' ? 'Rechazar' : 'Dar de baja'}</button>}
        {u.phone && <button className="link" onClick={async () => { if (await ask(`¿Liberar el ${u.phone}? ${u.name} queda sin teléfono y otra cuenta podrá usarlo${u.state === 'baja' ? ', incluso la misma persona con otro correo' : ''}.`, 'Liberar número')) await change(`users/${u.id}/free-phone`, 'POST', {}).then(reload, () => {}) }}>Liberar número</button>}</div></li>)}</ul>}
  </>
}

function Support({ d, change }: Props) {
  const [v, setV] = useState(d.settings.support), [saved, setSaved] = useState(false)
  const save = (e: FormEvent) => { e.preventDefault(); change('settings', 'PUT', { support: v }).then(() => setSaved(true), () => {}) }
  return <form className="form" onSubmit={save}>
    <label>Contacto de soporte<input value={v} onChange={e => { setV(e.target.value); setSaved(false) }} maxLength={100} placeholder="Correo o WhatsApp" />
      <small>Lo ve quien no puede registrarse porque su número ya está en uso.</small></label>
    <button className="btn ghost" disabled={v.trim() === d.settings.support}>Guardar</button>{saved && <p className="muted small">Guardado.</p>}
  </form>
}

function PremiumAdmin({ d, change }: Props) {
  const [plan, setPlan] = useState(d.settings.premium), [saved, setSaved] = useState(false)
  const field = (key: keyof typeof plan, label: string) => <label>{label}<input inputMode="numeric" value={plan[key]} onChange={e => { setPlan({ ...plan, [key]: Number(e.target.value.replace(/\D/g, '')) }); setSaved(false) }} /></label>
  const save = (e: FormEvent) => { e.preventDefault(); change('settings', 'PUT', { premium: plan }).then(() => setSaved(true), () => {}) }
  const decide = async (id: number, action: 'aprobar' | 'rechazar', question: string, yes: string) => { if (await ask(question, yes)) await change(`reimbursements/${id}`, 'POST', { action }).catch(() => {}) }
  return <>
    <p>{d.premium.active} con Premium activo · {clp(d.premium.collected)} cobrado en total{' '}<span className="muted small">(los pagos de prueba no mueven dinero)</span></p>
    <form className="form" onSubmit={save}>
      {field('price', 'Precio por 30 días')}{field('free_shipments', 'Envíos gratis cada 30 días (0: sin envío gratis)')}{field('ship_cap', 'Tope devuelto por envío')}{field('free_listings', 'Publicaciones activas sin Premium')}
      {plan.free_shipments > 0 && <p className="muted small">Si alguien usa todos sus envíos, te cuesta hasta {clp(plan.free_shipments * plan.ship_cap)} de {clp(plan.price)}.</p>}
      <button className="btn">Guardar plan</button>{saved && <p className="muted small">Guardado.</p>}
    </form>
    {(plan.free_shipments > 0 || d.premium.requests.length > 0) && <><h2>Reembolsos de envío</h2>
    <p className="muted small">Al aprobar, transfiere tú el dinero: todavía no hay pasarela que lo haga sola.</p>
    {d.premium.requests.length ? <ul className="deals">{d.premium.requests.map(r => <li key={r.id} className={r.status === 'pendiente' ? 'warnbox' : ''}>
      <p><b>{r.name} · {clp(r.amount)}</b><span className="muted">{r.status === 'pendiente' ? 'Por aprobar' : r.status === 'pagado' ? 'Aprobado' : 'Rechazado'}</span></p>
      <p className="small">Trato #{r.trade_id} · <Phone n={r.phone} /></p>
      <PackagePhotos photos={[{ file: r.receipt, label: 'Boleta' }]} />
      {r.status === 'pendiente' && <div className="actions"><button className="btn" onClick={() => decide(r.id, 'aprobar', `¿Aprobar ${clp(r.amount)} para ${r.name}?`, 'Aprobar')}>Aprobar reembolso</button>
        <button className="btn ghost" onClick={() => decide(r.id, 'rechazar', '¿Rechazar este reembolso?', 'Rechazar')}>Rechazar</button></div>}</li>)}</ul> : <p className="muted">Sin solicitudes.</p>}</>}
  </>
}

function Prices({ d, change }: Props) {
  const [edit, setEdit] = useState<Record<string, string>>({})
  const save = (key: string, value: number | null) => change('prices', 'PUT', { key, value }).then(() => setEdit(e => ({ ...e, [key]: '' })), () => {})
  return <><p className="muted small">La app tasa cada producto sola. Escribe un precio solo si quieres mandar tú sobre ese cálculo.</p>
    <ul className="deals prices">{d.prices.map(p => <li key={p.key}>
      <p><b>{p.label}</b><span>{clp(p.value)}</span></p>
      <p className="muted small">{p.platform} · {SOURCE[p.source]} · su dueño declaró {clp(p.declared)}</p>
      <form onSubmit={e => { e.preventDefault(); save(p.key, Number(edit[p.key])) }}><input inputMode="numeric" aria-label={`Precio de ${p.label}`} placeholder="Tu precio" value={edit[p.key] ?? ''} onChange={e => setEdit({ ...edit, [p.key]: e.target.value.replace(/\D/g, '') })} />
        <button className="btn ghost" disabled={!Number(edit[p.key])}>Fijar</button>{(p.source === 'admin' || p.source === 'ejemplo') && <button type="button" className="link" onClick={() => save(p.key, null)}>Quitar</button>}</form></li>)}</ul></>
}

function Listings({ change }: Props) {
  const [q, setQ] = useState(''), { data, reload } = useApi<AdminListing[]>(`/admin/listings?q=${encodeURIComponent(q)}`)
  const [target, setTarget] = useState<number | null>(null), [reason, setReason] = useState('')
  const remove = async (e: FormEvent) => { e.preventDefault(); await change(`listings/${target}/remove`, 'POST', { reason }).then(() => { setTarget(null); setReason(''); reload() }, () => {}) }
  return <>
    <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar publicación o persona" aria-label="Buscar publicaciones" />
    {!data ? <Loading /> : <ul className="deals">{data.map(l => <li key={l.id}>
      <p><Link to={`/p/${l.id}`}><b>{l.title}</b></Link><span>{l.price ? clp(l.price) : ''}</span></p>
      <p className="muted small">{l.user_name} · {l.plan} · {l.status === 'active' ? 'Visible' : l.status === 'paused' ? 'Pausada' : l.status === 'reserved' ? 'Reservada' : 'Intercambiada'}</p>
      {target === l.id ? <form className="mini-form" onSubmit={remove}><label>Motivo (lo verá la persona)<input value={reason} maxLength={200} onChange={e => setReason(e.target.value)} autoFocus /></label>
        <div className="actions"><button className="btn danger" disabled={reason.trim().length < 4}>Retirar</button><button type="button" className="btn ghost" onClick={() => setTarget(null)}>Volver</button></div></form>
        : l.status !== 'reserved' && <button className="link" onClick={() => { setTarget(l.id); setReason('') }}>Retirar publicación</button>}</li>)}</ul>}
  </>
}

export const Phone = ({ n }: { n: string }) => <><a href={`tel:${n}`}>{n}</a> · <a href={`https://wa.me/${n.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></>
function Deals({ d, change }: Props) {
  const resolve = async (id: number, question: string, yes: string, body: object) => {
    if (await ask(question, yes)) await change(`trades/${id}/resolve`, 'POST', body).catch(() => {})
  }
  return <><label className="check"><input type="checkbox" checked={d.settings.review} onChange={e => change('settings', 'PUT', { review: e.target.checked }).catch(() => {})} />Ningún pago ni devolución sale sin mi aprobación</label>
  {!d.trades.length ? <p className="muted">Todavía no hay tratos aceptados.</p> : <ul className="deals">{d.trades.map(t => <li key={t.id} className={t.dispute || t.late || t.release ? 'warnbox' : ''}>
    <p><b>#{t.id} · {t.title}</b><span className="muted">{t.release ? 'Espera tu aprobación' : t.late ? 'Atrasado' : STATE[t.status]}</span></p>
    <p className="muted small">{t.owner} y {t.proposer} · {new Date(t.created_at).toLocaleDateString('es-CL')}{t.cash > 0 && ` · dinero ${clp(t.cash)}`}</p>
    <table><thead><tr><th>Persona</th><th>Pagó</th><th>Comisión</th><th>Garantía</th><th>Recibe</th><th>Estado</th></tr></thead>
      <tbody>{t.parts.map(p => <tr key={p.name}><td>{p.name}</td><td>{clp(p.pay)}</td><td>{clp(p.sale + p.swap)}</td>
        <td>{p.forfeit > 0 ? 'Perdida' : p.forfeit < 0 ? `+${clp(-p.forfeit)}` : clp(p.deposit)}</td><td>{clp(p.payout)}</td><td>{MONEY[p.status]}</td></tr>)}</tbody></table>
    <p className="small">{t.parts.map(p => <span key={p.name}>{p.name}: <Phone n={p.phone} /><br /></span>)}</p>
    <PackagePhotos photos={t.photos.map(p => ({ file: p.file, label: `Paquete de ${p.name}` }))} />
    {t.dispute && <p className="small">Problema: {t.dispute}</p>}
    {t.release && <div className="actions"><button className="btn" onClick={async () => { if (await ask(t.status === 'cancelled' ? `¿Devolver el dinero del trato ${t.id}?` : `¿Liberar el dinero del trato ${t.id}?`, t.status === 'cancelled' ? 'Devolver' : 'Liberar')) await change(`trades/${t.id}/release`, 'POST', {}).catch(() => {}) }}>{t.status === 'cancelled' ? 'Aprobar devolución' : 'Aprobar y liberar'}</button></div>}
    {(t.dispute || t.late) && <div className="actions">
      <button className="btn" onClick={() => resolve(t.id, `¿Dar por completado el trato ${t.id} y liberar el pago?`, 'Liberar', { action: 'liberar' })}>Liberar pago</button>
      <button className="btn ghost" onClick={() => resolve(t.id, `¿Anular el trato ${t.id} y devolver el dinero?`, 'Devolver', { action: 'devolver' })}>Anular y devolver</button>
      {([[t.owner_id, t.owner, t.proposer], [t.proposer_id, t.proposer, t.owner]] as const).map(([user, name, other]) =>
        <button key={user} className="btn danger" onClick={() => resolve(t.id, `¿${name} no cumplió? Se anula el trato, su garantía pasa a ${other} y su cuenta se da de baja.`, 'Dar de baja', { action: 'incumplio', user_id: user })}>{name} no cumplió</button>)}</div>}
  </li>)}</ul>}</>
}

function Holidays({ d, change }: Props) {
  const [text, set] = useState(d.settings.holidays.join('\n')), [ok, setOk] = useState(false)
  const save = async (e: FormEvent) => { e.preventDefault(); await change('settings', 'PUT', { holidays: text.split(/[\s,;]+/).filter(Boolean) }).then(() => setOk(true), () => {}) }
  return <form className="form" onSubmit={save}>
    <label>Feriados (no cuentan como días hábiles), uno por línea: año-mes-día<textarea rows={5} value={text} onChange={e => { set(e.target.value); setOk(false) }} /></label>
    {ok && <p className="note" role="status">Feriados guardados</p>}
    <button className="btn">Guardar feriados</button>
  </form>
}

const show = (n: number) => String(n).replace('.', ',')
const num = (s: string) => Number(s.trim().replace(',', '.') || 0)
const form = (r: Rates) => ({ sale: show(r.sale), swap: show(r.swap), deposit: String(r.deposit), levels: r.levels.map(l => ({ id: l.id, name: l.name, extra: show(l.extra), turns: show(l.turns) })) })
function RatesForm({ d, change }: Props) {
  const [f, set] = useState(() => form(d.rates)), [ok, setOk] = useState(false), [error, setError] = useState('')
  const up = (x: Partial<typeof f>) => { setOk(false); set(c => ({ ...c, ...x })) }
  const edit = (i: number, k: 'name' | 'extra' | 'turns', v: string) => up({ levels: f.levels.map((l, j) => j === i ? { ...l, [k]: v } : l) })
  const remove = async (i: number) => {
    const l = f.levels[i]
    if (l.id && !await ask(`¿Eliminar el nivel ${l.name}? Sus publicaciones pasan a ${f.levels[0].name}. Se aplica al guardar.`, 'Eliminar')) return
    up({ levels: f.levels.filter((_, j) => j !== i) })
  }
  const save = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    try {
      await change('rates', 'PUT', { sale: num(f.sale), swap: num(f.swap), deposit: num(f.deposit.replace(/[.$\s]/g, '')), levels: f.levels.map(l => ({ id: l.id, name: l.name, extra: num(l.extra), turns: num(l.turns) })) })
      // Los niveles nuevos vuelven con su identificador: hay que quedarse con él.
      const fresh = await api<Overview>('/admin'); set(form(fresh.rates)); setOk(true)
    } catch (err) { setError((err as Error).message) }
  }
  return <form className="form" onSubmit={save}>
    <div className="two"><label>Venta (% sobre el dinero)<input inputMode="decimal" name="sale" value={f.sale} onChange={e => up({ sale: e.target.value })} /></label>
      <label>Intercambio (% cada parte)<input inputMode="decimal" name="swap" value={f.swap} onChange={e => up({ swap: e.target.value })} /></label></div>
    <label>Garantía de cada parte en un intercambio ($)<input inputMode="numeric" name="deposit" value={f.deposit} onChange={e => up({ deposit: e.target.value })} /></label>
    <div className="levels"><span>Nivel</span><span>Extra %</span><span>Carrusel</span><span />{f.levels.map((l, i) => [
      <input key={`n${i}`} aria-label={`Nombre del nivel ${i + 1}`} value={l.name} maxLength={20} onChange={e => edit(i, 'name', e.target.value)} />,
      <input key={`e${i}`} aria-label={`Extra de ${l.name}`} inputMode="decimal" value={l.extra} onChange={e => edit(i, 'extra', e.target.value)} />,
      <input key={`t${i}`} aria-label={`Apariciones de ${l.name}`} inputMode="numeric" value={l.turns} onChange={e => edit(i, 'turns', e.target.value)} />,
      i ? <button key={`x${i}`} type="button" className="btn danger small-btn" aria-label={`Eliminar ${l.name || 'nivel nuevo'}`} onClick={() => remove(i)}>Eliminar</button> : <span key={`x${i}`} className="muted small">Base</span>])}</div>
    {f.levels.length < 8 && <button type="button" className="link" onClick={() => up({ levels: [...f.levels, { id: '', name: '', extra: '0', turns: '1' }] })}>Agregar nivel</button>}
    <p className="muted small">“Carrusel” es cuántas veces aparece en cada vuelta (0: no aparece). Los cambios valen para los tratos que se acepten desde ahora.</p>
    <Err>{error}</Err>{ok && <p className="note" role="status">Guardado</p>}
    <button className="btn cta">Guardar porcentajes</button>
  </form>
}

type CoverRow = { id: string; platform: string; title: string; file: string | null; source: string | null }
function Covers() {
  const [q, setQ] = useState(''), [error, setError] = useState(''), platform = useSession().platform
  const { data, reload } = useApi<CoverRow[]>(`/admin/covers?q=${encodeURIComponent(q)}`)
  const set = async (id: string, file?: File | null) => {
    setError('')
    try { const name = file ? (await api('/uploads', 'POST', await shrink(file))).name : ''; await api(`/admin/covers/${id}`, 'PUT', { name }); reload() } catch (e) { setError((e as Error).message) }
  }
  return <div className="form">
    <p className="muted small">La foto de quien publica se muestra primero. La carátula se usa cuando no hay foto.</p>
    <label>Buscar juego<input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Sin buscar: los publicados sin carátula" /></label>
    <Err>{error}</Err>
    <ul className="looks">{data?.map(g => <li key={g.id}><div className="thumb">{g.file ? <img src={net.photo(g.file)} alt="" /> : <span className="muted small">Sin carátula</span>}</div>
      <div><b>{g.title}</b><span className="muted small">{platform(g.platform).short}</span>
        <span className="actions"><label className="link">{g.file ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" accept="image/*" className="sr" onChange={e => { set(g.id, e.target.files?.[0]); e.target.value = '' }} /></label>
          {g.file && <button type="button" className="link" onClick={() => set(g.id, null)}>Quitar</button>}</span></div></li>)}</ul>
  </div>
}
function Appearance({ d, change }: Props) {
  const [look, set] = useState<Look>(d.look), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const up = (x: Partial<Look>) => { setOk(false); set(c => ({ ...c, ...x })) }
  const pick = (place: Place, v: string) => { setOk(false); set(c => ({ ...c, fondos: { ...c.fondos, [place]: v } })) }
  const slides = look.slides ?? SLIDES
  const slide = (i: number, x: Partial<Slide>) => up({ slides: slides.map((s, j) => j === i ? { ...s, ...x } : s) })
  const upload = async (done: (name: string) => void, file?: File) => {
    if (!file) return
    setBusy(true); setError('')
    try { const { name } = await api('/uploads', 'POST', await shrink(file)); done(name) } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const save = async (e: FormEvent) => { e.preventDefault(); setError(''); await change('look', 'PUT', look).then(() => setOk(true), x => setError(x.message)) }
  const imageSelect = (v: string, done: (v: string) => void, label: string) => <>
    <select aria-label={label} value={v} onChange={e => done(e.target.value)}>
      {Object.keys(BUNDLED).map((k, i) => <option key={k} value={k}>Imagen {i + 1}</option>)}<option value="ninguno">Sin imagen</option>
      {!BUNDLED[v] && v !== 'ninguno' && <option value={v}>Imagen subida</option>}</select>
    <label className="link">{busy ? 'Subiendo…' : 'Subir otra imagen'}<input type="file" accept="image/*" className="sr" disabled={busy} onChange={e => { upload(done, e.target.files?.[0]); e.target.value = '' }} /></label></>
  return <form className="form" onSubmit={save}>
    <h2>Banner del inicio</h2>
    <p className="muted small">Úsalo para informar, hacer publicidad o explicar la app. Pasa solo, en este orden.</p>
    <ul className="looks">{slides.map((s, i) => <li key={i}><div className="thumb">{imageUrl(s.image) ? <img src={imageUrl(s.image)} alt="" /> : <span className="muted small">Sin imagen</span>}</div>
      <div><input aria-label={`Título ${i + 1}`} placeholder="Título" value={s.title} maxLength={40} onChange={e => slide(i, { title: e.target.value })} />
        <input aria-label={`Texto ${i + 1}`} placeholder="Texto" value={s.text} maxLength={90} onChange={e => slide(i, { text: e.target.value })} />
        <input aria-label={`Enlace ${i + 1}`} placeholder="Enlace: /lista o https://…" value={s.link} maxLength={200} onChange={e => slide(i, { link: e.target.value.trim() })} />
        {imageSelect(s.image, v => slide(i, { image: v }), `Imagen de la diapositiva ${i + 1}`)}
        <span className="actions">{i > 0 && <button type="button" className="link" onClick={() => up({ slides: slides.map((x, j) => j === i - 1 ? slides[i] : j === i ? slides[i - 1] : x) })}>Subir</button>}
          {slides.length > 1 && <button type="button" className="link" onClick={() => up({ slides: slides.filter((_, j) => j !== i) })}>Quitar</button>}</span></div></li>)}</ul>
    <div className="actions">{slides.length < 8 && <button type="button" className="btn ghost" onClick={() => up({ slides: [...slides, { title: '', text: '', image: 'f01', link: '' }] })}>Agregar diapositiva</button>}
      {look.slides && <button type="button" className="link" onClick={() => up({ slides: null })}>Volver a las originales</button>}</div>
    <h2>Fondos</h2>
    <label>Qué tanto se ven los fondos: {look.level ?? 13}%<input type="range" min={0} max={60} value={look.level ?? 13} onChange={e => up({ level: Number(e.target.value) })} /></label>
    <ul className="looks">{(Object.keys(PLACES) as Place[]).map(place => { const v = chosen(look, place), url = imageUrl(v)
      return <li key={place}><div className="thumb">{url ? <img src={url} alt="" /> : <span className="muted small">Sin imagen</span>}</div>
        <div><b>{PLACES[place]}</b>
          {imageSelect(v, x => pick(place, x), `Imagen de ${PLACES[place]}`)}</div></li> })}</ul>
    <Err>{error}</Err>{ok && <p className="note" role="status">Guardado</p>}
    <button className="btn cta" disabled={busy}>Guardar apariencia</button>
  </form>
}
