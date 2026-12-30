import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useDebounced, useRemoteChange, useSession, type Listing } from '../lib.ts'
import { Empty, Err, Grid, Icon, Loading } from '../ui.tsx'

const FILTERS = ['q', 'platform', 'kind', 'region', 'accepts', 'match']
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
  return <>
    <h1 className="hero">Cambia el que ya terminaste por el que quieres jugar.</h1>
    <div className="searchbar"><Icon n="search" /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Juego o consola publicada" aria-label="Buscar publicaciones" /></div>
    <div className="filters">
      {me && <button className={`chip ${params.get('match') ? 'on' : ''}`} aria-pressed={!!params.get('match')} onClick={() => put('match', params.get('match') ? '' : '1')}><Icon n="heart" s={16} />Para ti</button>}
      {sel('kind', 'Tipo', 'Juegos y consolas', [['game', 'Solo juegos'], ['console', 'Solo consolas']])}
      {sel('platform', 'Consola', 'Toda consola', platforms.map(p => [p.id, p.name]))}
      {sel('accepts', 'Qué acepta', 'Cambio o dinero', [['trade', 'Acepta cambio'], ['money', 'Acepta dinero']])}
      {sel('region', 'Región', 'Todo Chile', REGIONS.map(r => [r, r]))}
    </div>
    <Err>{s.error}</Err>
    {s.query === null ? <Loading /> : s.items.length ? <><Grid items={s.items} />{s.more && <button className="btn ghost wide" onClick={more}>Ver más</button>}</>
      : !s.error && (params.get('match') ? <Empty title="Aún no hay calces"><p>Aquí verás lo que está en tu lista y a quienes buscan algo que tú tienes.</p><Link className="btn" to="/catalogo">Agregar juegos a mi lista</Link></Empty>
        : query ? <Empty title="Nadie lo ha publicado todavía"><p>Agrégalo a tu lista y aparecerá en “Para ti” cuando alguien lo publique.</p><Link className="btn" to="/catalogo">Buscar en el catálogo</Link></Empty>
          : <Empty title="La repisa está vacía"><p>Publica el primer juego y empieza a recibir ofertas.</p><Link className="btn" to="/publicar">Publicar un juego</Link></Empty>)}
  </>
}
