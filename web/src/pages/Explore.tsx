import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useApi, useDebounced, useRemoteChange, useSession, type Listing, type Rates } from '../lib.ts'
import { Empty, Err, Icon, Items, Loading } from '../ui.tsx'
import { Carousel } from '../Carousel.tsx'
import { cssUrl } from '../look.ts'

/** Publicaciones destacadas: un carrusel por tipo. */
function Featured({ kind, tick }: { kind: string | null; tick: number }) {
  const { data, reload } = useApi<Listing[]>('/listings?featured=1'), rates = useApi<Rates>('/rates').data
  useEffect(() => { if (tick) reload() }, [tick])
  if (!data || !rates) return null
  return <>{([['game', 'Juegos destacados'], ['console', 'Consolas destacadas'], ['accessory', 'Accesorios destacados']] as const).filter(([k]) => !kind || k === kind).map(([k, title]) =>
    <Carousel key={k} title={title} rates={rates} list={data.filter(l => l.kind === k)} />)}</>
}
const FILTERS = ['q', 'platform', 'family', 'kind', 'region', 'accepts', 'match']
const FAMILIES: [string, string][] = [['sony', 'PlayStation'], ['microsoft', 'Xbox'], ['nintendo', 'Nintendo'], ['retro', 'Retro']]
export function Explore() {
  const { me, platforms, look } = useSession()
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
    <div className="hero" style={{ backgroundImage: `linear-gradient(90deg, #07080ff2 8%, #07080f99 55%, #07080f1a), ${cssUrl(look, 'portada')}` }}><h1>{look.title1 || 'Cambia. Vende.'}<br /><em>{look.title2 || 'Sigue jugando.'}</em></h1></div>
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
    {!FILTERS.some(k => k !== 'kind' && params.get(k)) && <Featured kind={kind} tick={tick} />}
    <Err>{s.error}</Err>
    {s.query === null ? <Loading /> : s.items.length ? <><Items items={s.items} />{s.more && <button className="btn ghost wide" onClick={more}>Ver más</button>}</>
      : !s.error && (params.get('match') ? <Empty title="Aún no hay calces"><p>Aquí aparece lo que buscas y quién busca lo tuyo.</p><Link className="btn" to="/catalogo">Agregar juegos a mi lista</Link></Empty>
        : query ? <Empty title="Nadie lo ha publicado todavía"><p>Agrégalo a tu lista y te avisamos en “Para ti”.</p><Link className="btn" to="/catalogo">Buscar en el catálogo</Link></Empty>
          : <Empty title="Aún no hay publicaciones"><p>Publica el primer juego.</p><Link className="btn" to="/publicar">Publicar un juego</Link></Empty>)}
  </>
}
