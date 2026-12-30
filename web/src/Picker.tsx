import { useEffect, useMemo, useState } from 'react'
import { api, fold, useDebounced, useSession, type Game, type Platform } from './lib.ts'
import { Cover, Err, Icon } from './ui.tsx'

export function PlatformList({ onPick }: { onPick: (p: Platform) => void }) {
  const { platforms } = useSession()
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    const hit = platforms.filter(p => words.every(w => fold(`${p.name} ${p.short} ${p.maker} ${p.alias} ${p.models.join(' ')}`).includes(w)))
    const order = ['Sony', 'Nintendo', 'Microsoft', 'Sega']
    const by = new Map<string, Platform[]>()
    for (const p of hit) by.set(p.maker, [...(by.get(p.maker) ?? []), p])
    return [...by].sort(([a], [b]) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9))
  }, [platforms, q])
  return <div className="picker">
    <input type="search" placeholder="Buscar consola" aria-label="Buscar consola" value={q} onChange={e => setQ(e.target.value)} />
    {groups.map(([maker, list]) => <section key={maker} className="maker"><h2>{maker}</h2><ul className="items">{list.map(p =>
      <li key={p.id}><button type="button" className="item" onClick={() => onPick(p)}><Cover l={{ platform: p.id, title: p.name, kind: 'console' }} />
        <span className="name"><b>{p.name}</b><small>{p.year}</small></span></button></li>)}</ul></section>)}
    {!groups.length && <p className="muted">No encontramos esa consola. Prueba con otro nombre.</p>}
  </div>
}

const PAGE = 30
export function useGames(platform: string, q: string) {
  const query = useDebounced(q.trim())
  const [s, set] = useState<{ key: string; games: Game[]; more: boolean; error?: string }>({ key: '', games: [], more: false })
  const key = `${platform}|${query}`
  const url = (offset: number) => `/games?platform=${platform}&q=${encodeURIComponent(query)}&limit=${PAGE}&offset=${offset}`
  useEffect(() => {
    let live = true
    api<Game[]>(url(0)).then(games => live && set({ key, games, more: games.length === PAGE }), e => live && set({ key, games: [], more: false, error: e.message }))
    return () => { live = false }
  }, [key])
  const more = async () => {
    const next = await api<Game[]>(url(s.games.length)).catch(() => null)
    if (next) set(c => c.key === key ? { key, games: [...c.games, ...next], more: next.length === PAGE } : c)
  }
  return { ...s, loading: s.key !== key, query, loadMore: more }
}

export function GameList({ platform, onPick, end, custom, picked }: { platform: Platform; picked?: (g: Game) => boolean; onPick: (g: Game) => void; end?: (g: Game) => React.ReactNode; custom?: (title: string) => void }) {
  const [q, setQ] = useState('')
  const r = useGames(platform.id, q)
  return <div className="picker">
    <input type="search" placeholder={`Buscar juego de ${platform.short}`} aria-label={`Buscar juego de ${platform.name}`} value={q} onChange={e => setQ(e.target.value)} />
    <Err>{r.error}</Err>
    <ul className="items" aria-busy={r.loading}>{r.games.map(g => <li key={g.id}><button type="button" className={`item ${picked?.(g) ? 'picked' : ''}`} aria-pressed={picked ? picked(g) : undefined} onClick={() => onPick(g)}><Cover l={{ ...g, kind: 'game' }} />
      <span className="name"><b>{g.title}</b><small>{platform.short}{g.year && ` · ${g.year}`}</small></span>
      {picked && <span className="pick" aria-hidden="true">{picked(g) && <Icon n="check" s={18} />}</span>}</button>{end?.(g)}</li>)}</ul>
    {!r.loading && !r.games.length && !r.error && <p className="muted">{r.query ? `No hay “${r.query}” en ${platform.name}.` : 'Todavía no tenemos la lista de juegos de esta consola.'}</p>}
    {r.more && <button type="button" className="btn ghost" onClick={r.loadMore}>Ver más</button>}
    {custom && r.query.length > 1 && !r.loading && <button type="button" className="link" onClick={() => custom(r.query)}>¿No aparece? Usar “{r.query}” igual</button>}
  </div>
}
