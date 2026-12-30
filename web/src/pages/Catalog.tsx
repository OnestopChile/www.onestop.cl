import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { GameList, PlatformList } from '../Picker.tsx'
import { api, useSession } from '../lib.ts'
import { Empty, Err, Icon } from '../ui.tsx'

export function Catalog() {
  const { platform: pid } = useParams(), nav = useNavigate()
  const { me, refresh, platforms } = useSession()
  const [error, setError] = useState('')
  if (!pid) return <><h1>Catálogo</h1><p className="lead">Elige una consola para ver todos sus juegos. Marca los que buscas o publica los que tienes.</p><PlatformList onPick={p => nav(`/catalogo/${p.id}`)} /></>
  const p = platforms.find(x => x.id === pid)
  if (!p) return <Empty title="Esa consola no está en el catálogo"><Link className="btn" to="/catalogo">Ver todas</Link></Empty>
  const wish = (game: string | null) => me?.wishes.find(w => w.platform === p.id && w.game_id === game && w.kind === (game ? 'game' : 'console'))
  const toggle = async (game: string | null) => {
    if (!me) return nav(`/entrar?volver=/catalogo/${p.id}`)
    setError('')
    try {
      const w = wish(game)
      if (w) await api(`/wishes/${w.id}`, 'DELETE'); else await api('/wishes', 'POST', { kind: game ? 'game' : 'console', platform: p.id, game_id: game })
      await refresh()
    } catch (e) { setError((e as Error).message) }
  }
  const Want = ({ game, name }: { game: string | null; name: string }) => {
    const on = !!wish(game)
    return <button className={`mini ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Lo busco: ${name}`} onClick={() => toggle(game)}><Icon n={on ? 'check' : 'heart'} s={16} />Lo busco</button>
  }
  return <>
    <Link className="back" to="/catalogo"><Icon n="back" s={18} />Todas las consolas</Link>
    <div className="platform-head" style={{ '--pc': p.color } as React.CSSProperties}><h1>{p.name}</h1>
      <p>{p.maker}, {p.year}{p.games > 0 && ` · ${p.games.toLocaleString('es-CL')} juegos`}</p>
      <div className="actions"><span>¿La consola?</span><Want game={null} name={p.name} /><Link className="mini" to={`/publicar?tipo=console&consola=${p.id}`}>La tengo</Link><Link className="mini" to={`/?platform=${p.id}`}>Ver publicaciones</Link></div></div>
    <Err>{error}</Err>
    <GameList platform={p} row={g => <div className="row"><span><b>{g.title}</b>{g.year && <small>{g.year}</small>}</span>
      <Want game={g.id} name={g.title} /><Link className="mini" aria-label={`Lo tengo: ${g.title}`} to={`/publicar?consola=${p.id}&juego=${encodeURIComponent(g.id)}&titulo=${encodeURIComponent(g.title)}`}>Lo tengo</Link></div>} />
  </>
}
