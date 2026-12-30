import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { GameList } from '../Picker.tsx'
import { ACCESSORIES, api, useApi, useSession, type Kind, type Wish } from '../lib.ts'
import { Choice, Err } from '../ui.tsx'
import { Wishes, wishName } from './Profile.tsx'

type Tab = Kind | 'rare'
type Seek = Wish & { user_id: number; user_name: string }

export function WishlistPage() {
  const { me: maybe, platforms, platform, refresh } = useSession(), me = maybe!
  const [tab, setTab] = useState<Tab>('game'), [pid, setPid] = useState(''), [detail, setDetail] = useState(''), [rareKind, setRareKind] = useState<Kind>('game')
  const [error, setError] = useState(''), [added, setAdded] = useState('')
  // La marca aparece al tocar, sin esperar la respuesta.
  const [marks, setMarks] = useState<Record<string, boolean>>({})
  const wished = (id: string) => me.wishes.find(w => w.game_id === id)
  const toggle = async (id: string, title: string) => {
    if (id in marks) return
    const w = wished(id)
    setMarks(m => ({ ...m, [id]: !w }))
    if (w) await remove(w)
    else await add({ kind: 'game', platform: pid, game_id: id }, title)
    setMarks(({ [id]: _, ...m }) => m)
  }
  const others = useApi<Seek[]>(tab === 'rare' ? '/wishes/rare' : null)
  const p = pid ? platform(pid) : null
  const list = me.wishes.filter(w => tab === 'rare' ? w.rare : !w.rare && w.kind === tab)
  const add = async (body: object, name: string) => {
    setError(''); setAdded('')
    try { await api('/wishes', 'POST', body); setAdded(`Agregado: ${name}`); setDetail(''); await refresh() } catch (e) { setError((e as Error).message) }
  }
  const remove = async (w: Wish) => { setAdded(''); await api(`/wishes/${w.id}`, 'DELETE').catch(e => setError(e.message)); await refresh() }
  const go = (t: Tab) => { setTab(t); setDetail(''); setError(''); setAdded('') }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add(tab === 'rare' ? { kind: rareKind, platform: pid, detail, rare: true } : { kind: tab, platform: pid, detail }, detail || p!.name)
  }
  return <>
    <h1>Mi lista de deseos</h1>
    <p className="muted small">{me.premium_until > Date.now() ? 'Te avisamos cuando alguien publique algo de tu lista.' : <>Lo que coincida aparece en “Para ti”. Con <Link to="/premium">Premium</Link> además te avisamos.</>}</p>
    <div className="tabs" role="group" aria-label="Qué buscas" data-tour="lista">{([['game', 'Juegos'], ['console', 'Consolas'], ['accessory', 'Accesorios'], ['rare', '★ Difíciles']] as const).map(([v, t]) =>
      <button key={v} aria-pressed={tab === v} onClick={() => go(v)}>{t}</button>)}</div>
    {tab === 'rare' && <p className="muted small">Para productos exclusivos o muy difíciles de encontrar.</p>}
    {list.length ? <Wishes list={list} onRemove={remove} /> : <p className="muted">Todavía nada aquí.</p>}
    <form className="form" onSubmit={submit}>
      {tab === 'rare' && <Choice label="Es" value={rareKind} options={[['game', 'Un juego'], ['console', 'Una consola'], ['accessory', 'Un accesorio']]} onChange={setRareKind} />}
      <label>Consola<select value={pid} onChange={e => { setPid(e.target.value); setDetail(''); setAdded('') }}><option value="">Elige</option>{platforms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      {p && tab === 'console' && <><label>Modelo (opcional)<input value={detail} maxLength={80} onChange={e => setDetail(e.target.value)} placeholder={p.models[0] ?? 'Cualquiera'} /></label><button className="btn">Agregar a mi lista</button></>}
      {p && tab === 'accessory' && <><label>Tipo de accesorio<select value={detail} onChange={e => setDetail(e.target.value)}><option value="">Elige</option>{ACCESSORIES.map(a => <option key={a}>{a}</option>)}</select></label><button className="btn" disabled={!detail}>Agregar a mi lista</button></>}
      {p && tab === 'rare' && <><label>¿Qué buscas exactamente?<input value={detail} maxLength={80} onChange={e => setDetail(e.target.value)} placeholder="Nombre, como se publicaría" />
        <small>Te avisamos cuando una publicación lleve ese nombre.</small></label><button className="btn" disabled={detail.trim().length < 3}>Agregar búsqueda</button></>}
      <Err>{error}</Err>
      {added && <p className={tab === 'game' ? 'sr' : 'note'} role="status">{added}</p>}
    </form>
    {p && tab === 'game' && <GameList platform={p} picked={g => marks[g.id] ?? !!wished(g.id)} onPick={g => toggle(g.id, g.title)} custom={title => add({ kind: 'game', platform: p.id, detail: title }, title)} />}
    {tab === 'rare' && !!others.data?.length && <section><h2>Otras personas buscan</h2><ul className="deals">{others.data.map(w => <li key={w.id}>
      <p><b>{wishName(w)}</b><span className="muted">{platform(w.platform).short}</span></p>
      <p className="small">La busca <Link to={`/u/${w.user_id}`}>{w.user_name}</Link> · <Link to={`/publicar?consola=${w.platform}&tipo=${w.kind}${w.game_id ? `&juego=${w.game_id}` : ''}${w.title || w.kind === 'game' ? `&titulo=${encodeURIComponent(w.title ?? w.detail)}` : ''}`}>La tengo, publicar</Link></p></li>)}</ul></section>}
  </>
}
