import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useApi, useDebounced, useRemoteChange, useSession, type Listing } from '../lib.ts'
import { Cover, Empty, Err, Icon, Items, Loading, Price } from '../ui.tsx'

/** Publicaciones Tetris. */
function News({ tick }: { tick: number }) {
  const loc = useLocation(), { data, reload } = useApi<Listing[]>('/listings?plan=tetris')
  useEffect(() => { if (tick) reload() }, [tick])
  if (!data?.length) return null
  return <section className="news" aria-label="Novedades"><h2>Novedades</h2><ul>{data.slice(0, 12).map(l =>
    <li key={l.id}><Link to={`/p/${l.id}`} state={{ bg: loc }}><Cover l={l} size="lg" /><b>{l.title}</b><span>{l.price && l.accepts_money ? <Price n={l.price} /> : 'Cambio'}</span></Link></li>)}</ul></section>
}
const FILTERS = ['q', 'platform', 'family', 'kind', 'region', 'accepts', 'match']
const FAMILIES: [string, string][] = [['sony', 'PlayStation'], ['microsoft', 'Xbox'], ['nintendo', 'Nintendo'], ['retro', 'Retro']]
export function Explore() {
  const { me, platforms } = useSession()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const dq = useDebounced(q, 250)
  const put = (k: string, v: string) => setParams(p => { v ? p.set(k, v) : p.delete(k); return p }, { replace: true })
  useEffect(() => { if (dq.trim() !== (params.get('q') ?? '')) put('q', dq.trim()) }, [dq])
  const query = new URLSearchParams(FILTERS.flatMap(k => params.get(k) ? [[k, params.get(k)!]] : [])).toString()
  const [s, set] = useState<{ query: string | null; items: Listing[]; more: boolean; error?: string }>({ query: null, items: [], more: false })
  const [tick, setTick] = useState(0)
  useRemoteChange(() => setTick(n => n + 1))
  const load = (before?: number) => api<Listing[]>(`/listings?${query}${before ? `&before=${before}` : ''}`)
  useEffect(() => {
    let live = true
    load().then(items => live && set({ query, items, more: items.length === 24 }), e => live && set({ query, items: [], more: false, error: e.message }))
    return () => { live = false }
  }, [query, me?.id, tick])
  const more = async () => { const next = await load(s.items.at(-1)!.id).catch(() => null); if (next) set(c => c.query === query ? { query, items: [...c.items, ...next], more: next.length === 24 } : c) }
  const sel = (k: string, label: string, all: string, opts: [string, string][]) =>
    <select aria-label={label} className={params.get(k) ? 'on' : ''} value={params.get(k) ?? ''} onChange={e => put(k, e.target.value)}><option value="">{all}</option>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  const kind = params.get('kind'), match = !!params.get('match'), active = ['platform', 'accepts', 'region'].some(k => params.get(k))
  const [open, setOpen] = useState(active)
  const tab = (label: string, on: boolean, to: Record<string, string>) => <button aria-pressed={on} onClick={() => setParams(p => { p.delete('kind'); p.delete('match'); for (const k in to) p.set(k, to[k]); return p }, { replace: true })}>{label}</button>
  return <>
    <div className="hero"><h1>Cambia. Vende.<br /><em>Sigue jugando.</em></h1></div>
    {!query && <News tick={tick} />}
    <div className="families" role="group" aria-label="Familia de consola">{FAMILIES.map(([v, t]) => { const on = params.get('family') === v
      return <button key={v} className={v} aria-pressed={on} onClick={() => put('family', on ? '' : v)}>{t}</button> })}</div>
    <div className="searchbar"><Icon n="search" s={20} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar juego, consola o accesorio" aria-label="Buscar publicaciones" />
      <button className={`icon ${active ? 'on' : ''}`} aria-label="Filtros" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="sliders" /></button></div>
    <div className="tabs" role="group" aria-label="Qué mostrar">
      {tab('Todo', !kind && !match, {})}{tab('Juegos', kind === 'game', { kind: 'game' })}{tab('Consolas', kind === 'console', { kind: 'console' })}{tab('Accesorios', kind === 'accessory', { kind: 'accessory' })}{me && tab('Para ti', match, { match: '1' })}
    </div>
    {open && <div className="filters">
      {sel('platform', 'Consola', 'Todas las consolas', platforms.map(p => [p.id, p.name]))}
      {sel('accepts', 'Qué acepta', 'Cambio o dinero', [['trade', 'Acepta cambio'], ['money', 'Acepta dinero']])}
      {sel('region', 'Región', 'Todo Chile', REGIONS.map(r => [r, r]))}
    </div>}
    <Err>{s.error}</Err>
    {s.query === null ? <Loading /> : s.items.length ? <><Items items={s.items} />{s.more && <button className="btn ghost wide" onClick={more}>Ver más</button>}</>
      : !s.error && (params.get('match') ? <Empty title="Aún no hay calces"><p>Aquí aparece lo que buscas y quién busca lo tuyo.</p><Link className="btn" to="/catalogo">Agregar juegos a mi lista</Link></Empty>
        : query ? <Empty title="Nadie lo ha publicado todavía"><p>Agrégalo a tu lista y te avisamos en “Para ti”.</p><Link className="btn" to="/catalogo">Buscar en el catálogo</Link></Empty>
          : <Empty title="Aún no hay publicaciones"><p>Publica el primer juego.</p><Link className="btn" to="/publicar">Publicar un juego</Link></Empty>)}
  </>
}
