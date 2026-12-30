// Panel de administración: porcentajes, niveles, dinero y tratos.
import { useState, type FormEvent } from 'react'
import { api, clp, useApi, useSession, type Overview, type Rates } from '../lib.ts'
import { Empty, Err, Loading, ask } from '../ui.tsx'

const MONEY: Record<string, string> = { due: 'Por pagar', held: 'Retenido', released: 'Liberado', refunded: 'Devuelto', void: 'Anulado' }
const STATE: Record<string, string> = { accepted: 'En curso', completed: 'Completado', cancelled: 'Anulado' }

export function AdminPage() {
  const { me } = useSession()
  const { data, error } = useApi<Overview>(me?.admin ? '/admin' : null)
  const [fresh, set] = useState<Overview | null>(null), [err, setErr] = useState('')
  if (!me?.admin) return <Empty title="Solo para administración" />
  const d = fresh ?? data
  if (!d) return error ? <Err>{error}</Err> : <Loading />
  const resolve = async (id: number, action: 'liberar' | 'devolver') => {
    if (!await ask(action === 'liberar' ? `¿Dar por completado el trato ${id} y liberar el pago?` : `¿Anular el trato ${id} y devolver el dinero?`, action === 'liberar' ? 'Liberar' : 'Devolver')) return
    try { set(await api(`/admin/trades/${id}/resolve`, 'POST', { action })); setErr('') } catch (e) { setErr((e as Error).message) }
  }
  const x = d.totals
  return <div className="admin">
    <h1>Administración</h1>
    <dl className="stats">{[['Comisiones cobradas', clp(x.earned)], ['Comisiones por liberar', clp(x.pending)], ['Dinero retenido', clp(x.custody)], ['Tratos completados', x.completed], ['Usuarios', x.users]].map(([t, v]) =>
      <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
    <RatesForm rates={d.rates} onSaved={set} />
    <section><h2>Transacciones</h2><Err>{err}</Err>
      {!d.trades.length && <p className="muted">Todavía no hay tratos aceptados.</p>}
      <ul className="deals">{d.trades.map(t => <li key={t.id} className={t.dispute ? 'warnbox' : ''}>
        <p><b>#{t.id} · {t.title}</b><span className="muted">{STATE[t.status]}</span></p>
        <p className="muted small">{t.owner} y {t.proposer} · {new Date(t.created_at).toLocaleDateString('es-CL')}{t.cash > 0 && ` · dinero ${clp(t.cash)}`}</p>
        <table><thead><tr><th>Persona</th><th>Pagó</th><th>Comisión</th><th>Recibe</th><th>Estado</th></tr></thead>
          <tbody>{t.parts.map(p => <tr key={p.name}><td>{p.name}</td><td>{clp(p.pay)}</td><td>{clp(p.sale + p.swap)}</td><td>{clp(p.payout)}</td><td>{MONEY[p.status]}</td></tr>)}</tbody></table>
        {t.dispute && <><p className="small">Problema: {t.dispute}</p><div className="actions"><button className="btn" onClick={() => resolve(t.id, 'liberar')}>Liberar pago</button><button className="btn ghost" onClick={() => resolve(t.id, 'devolver')}>Anular y devolver</button></div></>}
      </li>)}</ul></section>
  </div>
}

function RatesForm({ rates, onSaved }: { rates: Rates; onSaved: (o: Overview) => void }) {
  const text = (n: number) => String(n).replace('.', ',')
  const [sale, setSale] = useState(text(rates.sale)), [swap, setSwap] = useState(text(rates.swap))
  const [levels, setLevels] = useState(rates.levels.map(l => ({ id: l.id, name: l.name, extra: text(l.extra), turns: text(l.turns) })))
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const num = (s: string) => s.trim() ? Number(s.replace(',', '.')) : NaN
  const edit = (i: number, k: 'name' | 'extra' | 'turns', v: string) => setLevels(c => c.map((l, j) => j === i ? { ...l, [k]: v } : l))
  const save = async (e: FormEvent) => {
    e.preventDefault()
    try {
      onSaved(await api('/admin/rates', 'PUT', { sale: num(sale), swap: num(swap), levels: levels.map(l => ({ id: l.id, name: l.name, extra: num(l.extra), turns: num(l.turns) })) }))
      setMsg({ ok: 'Guardado' })
    } catch (err) { setMsg({ error: (err as Error).message }) }
  }
  return <section><h2>Porcentajes</h2><form className="form" onSubmit={save}>
    <div className="two"><label>Venta (% sobre el dinero)<input inputMode="decimal" name="sale" value={sale} onChange={e => setSale(e.target.value)} /></label>
      <label>Intercambio (% cada parte)<input inputMode="decimal" name="swap" value={swap} onChange={e => setSwap(e.target.value)} /></label></div>
    <div className="levels"><span>Nivel</span><span>Extra %</span><span>Carrusel</span>{levels.map((l, i) => [
      <input key={`n${i}`} aria-label={`Nombre del nivel ${i + 1}`} value={l.name} maxLength={20} onChange={e => edit(i, 'name', e.target.value)} />,
      <input key={`e${i}`} aria-label={`Extra de ${l.name}`} inputMode="decimal" value={l.extra} onChange={e => edit(i, 'extra', e.target.value)} />,
      <input key={`t${i}`} aria-label={`Apariciones de ${l.name}`} inputMode="numeric" value={l.turns} onChange={e => edit(i, 'turns', e.target.value)} />])}</div>
    {levels.length < 8 && <button type="button" className="link" onClick={() => setLevels(c => [...c, { id: '', name: '', extra: '0', turns: '1' }])}>Agregar nivel</button>}
    <p className="muted small">“Carrusel” es cuántas veces aparece en cada vuelta (0: no aparece). Los cambios valen para los tratos que se acepten desde ahora.</p>
    <Err>{msg.error}</Err>{msg.ok && <p className="note" role="status">{msg.ok}</p>}
    <button className="btn cta">Guardar porcentajes</button>
  </form></section>
}
