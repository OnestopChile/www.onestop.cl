// Ayuda y soporte: canal directo con quien administra.
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { TOPICS, findTopic } from '../../../server/topics.ts'
import { ago, api, useApi, useRemoteChange, useSession, type Ticket, type TicketFull, type TradeRow } from '../lib.ts'
import { Phone } from './Admin.tsx'
import { Choice, Empty, Err, Icon, Loading, ask } from '../ui.tsx'

export const TICKET_STATE = { abierto: 'En espera de respuesta', respondido: 'Respondido', cerrado: 'Cerrado' } as const
export const topicName = (k: Pick<Ticket, 'topic' | 'option'>) => findTopic(k.topic, k.option).option?.name ?? 'Tema'

export function HelpPage() {
  const [params] = useSearchParams(), nav = useNavigate()
  const { data, error, reload } = useApi<Ticket[]>('/tickets'), trades = useApi<TradeRow[]>('/trades').data
  useRemoteChange(reload)
  const [topic, setTopic] = useState(params.get('tema') ?? ''), [option, setOption] = useState(''), [trade, setTrade] = useState(params.get('trato') ?? '')
  const [body, setBody] = useState(''), [write, setWrite] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const t = TOPICS.find(x => x.id === topic), o = t?.options.find(x => x.id === option)
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { const r = await api('/tickets', 'POST', { topic, option, body, trade_id: Number(trade) || null }); nav(`/ayuda/${r.id}`) }
    catch (x) { setErr((x as Error).message); setBusy(false) }
  }
  return <div className="help">
    <h1>Ayuda y soporte</h1>
    <form className="form" onSubmit={send}>
      <Choice label="¿Sobre qué es?" value={topic} options={TOPICS.map(x => [x.id, x.name])} onChange={v => { setTopic(v); setOption(''); setWrite(false) }} />
      {t && <Choice label="Elige el motivo" value={option} options={t.options.map(x => [x.id, x.name])} onChange={v => { setOption(v); setWrite(false) }} />}
      {o?.answer && !write && <div className="note"><p>{o.answer}</p><button type="button" className="link" onClick={() => setWrite(true)}>Igual quiero escribir</button></div>}
      {o && (!o.answer || write) && <>
        {t!.trade && !!trades?.length && <label>¿Sobre qué trato?<select value={trade} onChange={e => setTrade(e.target.value)}><option value="">Ninguno en particular</option>
          {trades.map(x => <option key={x.id} value={x.id}>#{x.id} · {x.other_name}</option>)}</select></label>}
        {o.money && trade && <p className="muted small">Si el trato está en curso, el dinero quedará retenido hasta que lo resolvamos.</p>}
        <label>Cuéntanos qué pasó<textarea rows={4} maxLength={1500} value={body} onChange={e => setBody(e.target.value)} /></label>
        <Err>{err}</Err>
        <button className="btn cta" disabled={busy || body.trim().length < 10}>Enviar</button></>}
    </form>
    <section><h2>Mis temas</h2>{!data ? error ? <Err>{error}</Err> : <Loading /> : !data.length ? <p className="muted">No has levantado ninguno.</p> :
      <ul className="items">{data.map(k => <li key={k.id}><Link className="item" to={`/ayuda/${k.id}`}><span className="name"><b>{topicName(k)}</b><small>{TICKET_STATE[k.status]}</small></span><span className="end"><small>{ago(k.updated_at)}</small></span></Link></li>)}</ul>}</section>
  </div>
}

export function TicketPage() {
  const { id } = useParams(), { me, refresh } = useSession()
  const { data: k, error, reload, set } = useApi<TicketFull>(`/tickets/${id}`)
  useRemoteChange(reload)
  const [text, setText] = useState(''), [err, setErr] = useState('')
  if (!k) return error ? <Empty title={error}><Link className="btn" to="/ayuda">Volver</Link></Empty> : <Loading />
  const support = k.user_id !== me!.id
  const run = async (fn: () => Promise<TicketFull | void>) => { setErr(''); try { const r = await fn(); if (r) set(r); else await reload(); await refresh() } catch (e) { setErr((e as Error).message) } }
  const send = (e: FormEvent) => { e.preventDefault(); run(async () => { const r = await api(`/tickets/${k.id}/messages`, 'POST', { body: text }); setText(''); return r }) }
  const resolve = async (action: 'liberar' | 'devolver') => {
    if (await ask(action === 'liberar' ? '¿Dar el trato por completado y liberar el pago?' : '¿Anular el trato y devolver el dinero?', action === 'liberar' ? 'Liberar' : 'Devolver'))
      run(async () => { await api(`/admin/trades/${k.trade_id}/resolve`, 'POST', { action }) })
  }
  return <div className="help">
    <Link className="back" to={support ? '/admin' : '/ayuda'}><Icon n="back" s={18} />{support ? 'Administración' : 'Ayuda'}</Link>
    <h1>{topicName(k)}</h1>
    <p className="muted small">{support && <>De {k.user_name} · <Phone n={k.phone} /> · </>}{TICKET_STATE[k.status]}{k.trade_id && !support && <> · <Link to={`/tratos/${k.trade_id}`}>Ver el trato</Link></>}{k.trade_id && support && ` · Trato #${k.trade_id}`}</p>
    {support && k.dispute?.status === 'accepted' && k.dispute.dispute && <div className="note warnbox"><b>El dinero está retenido</b><p>{k.dispute.dispute}</p>
      <div className="actions"><button className="btn" onClick={() => resolve('liberar')}>Liberar pago</button><button className="btn ghost" onClick={() => resolve('devolver')}>Anular y devolver</button></div></div>}
    <ol className="thread">{k.messages.map(m => <li key={m.id} className={m.user_id === me!.id ? 'own' : ''}><b>{m.user_id === me!.id ? 'Tú' : m.support ? 'Soporte Gmz4All' : m.name}</b><p className="pre">{m.body}</p><small className="muted">{ago(m.created_at)}</small></li>)}</ol>
    <form className="form" onSubmit={send}><label>Responder<textarea rows={3} maxLength={1500} value={text} onChange={e => setText(e.target.value)} /></label>
      <Err>{err}</Err>
      <div className="actions"><button className="btn cta" disabled={!text.trim()}>Enviar</button>
        {k.status !== 'cerrado' && <button type="button" className="btn ghost" onClick={() => run(() => api(`/tickets/${k.id}/status`, 'POST', { status: 'cerrado' }))}>Cerrar tema</button>}</div></form>
  </div>
}
