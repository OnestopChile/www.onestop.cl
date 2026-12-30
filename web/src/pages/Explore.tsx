import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useApi, useDebounced, useRemoteChange, useSession, type Listing, type Rates } from '../lib.ts'
import { Backing, Empty, Err, Icon, Items, Loading, Tile } from '../ui.tsx'
import { Carousel } from '../Carousel.tsx'
import { Banner } from '../Banner.tsx'

const KINDS = [['game', 'Juegos destacados'], ['console', 'Consolas destacadas'], ['accessory', 'Accesorios destacados']] as const
const VIEW = 'gms4all.vista'
const savedView = () => { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'grid' } catch { return 'grid' } }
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
  const [view, setView] = useState<'grid' | 'list'>(savedView)
  const flip = () => { const v = view === 'grid' ? 'list' : 'grid'; setView(v); try { localStorage.setItem(VIEW, v) } catch { /* sin almacenamiento */ } }
  // Destacados: un carrusel por tipo, repartidos entre la vitrina para seguir descubriendo.
  const featured = useApi<Listing[]>('/listings?featured=1'), rates = useApi<Rates>('/rates').data
  useEffect(() => { if (tick) featured.reload() }, [tick])
  const ads = !rates || FILTERS.some(k => k !== 'kind' && params.get(k)) ? [] : KINDS.filter(([k]) => !kind || k === kind)
    .map(([k, title]) => ({ k, title, list: (featured.data ?? []).filter(l => l.kind === k) })).filter(a => a.list.length)
  // Al acercarse al final llegan más solas.
  const end = useRef<HTMLDivElement>(null), loading = useRef(false)
  useEffect(() => {
    if (!s.more || !end.current) return
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting && !loading.current) { loading.current = true; more().finally(() => { loading.current = false }) } }, { rootMargin: '600px' })
    o.observe(end.current)
    return () => o.disconnect()
  }, [s.more, s.items.length, view])
  const blocks = Array.from({ length: Math.max(1, ads.length) }, (_, i) => s.items.slice(i * 6, i === ads.length - 1 || !ads.length ? undefined : i * 6 + 6))
  // La segunda fila: las consolas de la familia elegida, de la más nueva a la más antigua.
  const family = params.get('family'), consoles = platforms.filter(p => family === 'retro' ? p.year < 2001 : p.maker.toLowerCase() === family).sort((a, b) => b.year - a.year)
  const tab = (label: string, on: boolean, to: Record<string, string>) => <button aria-pressed={on} onClick={() => setParams(p => { p.delete('kind'); p.delete('match'); for (const k in to) p.set(k, to[k]); return p }, { replace: true })}>{label}</button>
  return <>
    <h1 className="sr">Explorar publicaciones</h1>
    <div className="searchbar"><Icon n="search" s={20} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Busca juegos y consolas" aria-label="Buscar juego, consola o accesorio" />
      <button className={`icon ${active ? 'on' : ''}`} aria-label="Filtros" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="sliders" /></button></div>
    <Banner />
    <div className="families" role="group" aria-label="Familia de consola">{FAMILIES.map(([v, t]) => { const on = params.get('family') === v
      return <button key={v} className={v} aria-pressed={on} aria-expanded={on} onClick={() => setParams(p => { on ? p.delete('family') : p.set('family', v); p.delete('platform'); return p }, { replace: true })}>{t}</button> })}</div>
    {!!consoles.length && <div key={family} className={`consoles ${family}`} role="group" aria-label="Consola específica">
      <button aria-pressed={!params.get('platform')} onClick={() => put('platform', '')}>Todas</button>
      {consoles.map(p => <button key={p.id} aria-pressed={params.get('platform') === p.id} onClick={() => put('platform', params.get('platform') === p.id ? '' : p.id)}>{p.short}</button>)}</div>}
    <div className="tabs" role="group" aria-label="Qué mostrar">
      {tab('Todo', !kind && !match, {})}{me && tab('Para ti', match, { match: '1' })}{tab('Juegos', kind === 'game', { kind: 'game' })}{tab('Consolas', kind === 'console', { kind: 'console' })}{tab('Accesorios', kind === 'accessory', { kind: 'accessory' })}
    </div>
    {open && <div className="filters">
      {sel('platform', 'Consola', 'Todas las consolas', platforms.map(p => [p.id, p.name]))}
      {sel('accepts', 'Qué acepta', 'Cambio o dinero', [['trade', 'Acepta cambio'], ['money', 'Acepta dinero']])}
      {sel('region', 'Región', 'Todo Chile', REGIONS.map(r => [r, r]))}
    </div>}
    <Backing slim text="Pago retenido: tu trato tiene respaldo" />
    <div className="shelfhead"><h2>{match ? 'Para ti' : query && !(query === `kind=${kind}`) ? 'Resultados' : 'Recién publicados'}</h2>
      <button className="icon" onClick={flip} aria-label={view === 'grid' ? 'Ver como lista' : 'Ver como carátulas'}><Icon n={view === 'grid' ? 'list' : 'grid'} s={20} /></button></div>
    <Err>{s.error}</Err>
    {s.query === null ? <Loading /> : s.items.length ? <>{blocks.map((b, i) => <Fragment key={i}>
        {b.length > 0 && (view === 'grid' ? <ul className="wall">{b.map((l, j) => <Tile key={l.id} l={l} first={!i && !j} />)}</ul> : <Items items={b} />)}
        {ads[i] && <Carousel key={ads[i].k} title={ads[i].title} rates={rates!} list={ads[i].list} />}</Fragment>)}
      <div ref={end} />{s.more && <button className="btn ghost wide" onClick={more}>Ver más</button>}</>
      : !s.error && (params.get('match') ? <Empty title="Aún no hay calces"><p>Aquí aparece lo que buscas y quién busca lo tuyo.</p><Link className="btn" to="/lista">Crear mi lista de deseos</Link></Empty>
        : query ? <Empty title="Nadie lo ha publicado todavía"><p>Agrégalo a tu lista y te avisamos en “Para ti”.</p><Link className="btn" to="/catalogo">Buscar en el catálogo</Link></Empty>
          : <Empty title="Aún no hay publicaciones"><p>Publica el primer juego.</p><Link className="btn" to="/publicar">Publicar un juego</Link></Empty>)}
  </>
}
