import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { GameList, PlatformList } from '../Picker.tsx'
import { api, useSession, type Game } from '../lib.ts'
import { Cover, Empty, Err, Icon, Sheet } from '../ui.tsx'

export function Catalog() {
  const { platform: pid } = useParams(), nav = useNavigate(), loc = useLocation()
  const { me, refresh, platforms } = useSession()
  const [error, setError] = useState('')
  if (!pid) return <><h1>Consolas</h1><PlatformList onPick={p => nav(`/catalogo/${p.id}`)} /></>
  const p = platforms.find(x => x.id === pid)
  if (!p) return <Empty title="Esa consola no está en el catálogo"><Link className="btn" to="/catalogo">Ver todas</Link></Empty>
  const wish = (game: string | null) => me?.wishes.find(w => w.platform === p.id && w.game_id === game && w.kind === (game ? 'game' : 'console') && !w.rare && (!!game || !w.detail))
  const toggle = async (game: string | null) => {
    if (!me) return nav(`/entrar?volver=/catalogo/${p.id}`)
    setError('')
    try {
      const w = wish(game)
      if (w) await api(`/wishes/${w.id}`, 'DELETE'); else await api('/wishes', 'POST', { kind: game ? 'game' : 'console', platform: p.id, game_id: game })
      await refresh()
    } catch (e) { setError((e as Error).message) }
  }
  const want = (game: string | null, name: string, big?: boolean) => {
    const on = !!wish(game)
    return <button className={big ? 'btn' : `icon ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Lo busco: ${name}`} onClick={() => toggle(game)}><Icon n="heart" s={20} />{big && (on ? 'En tu lista' : 'Lo busco')}</button>
  }
  const open: Game | undefined = loc.state?.game
  return <>
    <Link className="back" to="/catalogo"><Icon n="back" s={18} />Consolas</Link>
    <div className="platform-head"><Cover l={{ platform: p.id, title: p.name, kind: 'console' }} size="lg" /><h1>{p.name}</h1>
      <p className="muted">{p.year}{p.games > 0 && ` · ${p.games.toLocaleString('es-CL')} juegos`}</p>
      <div className="actions">{want(null, p.name, true)}<Link className="btn ghost" to={`/publicar?tipo=console&consola=${p.id}`}>La tengo</Link></div>
      <Link className="link" to={`/publicar?tipo=accessory&consola=${p.id}`}>Publicar un accesorio de {p.short}</Link></div>
    <Err>{error}</Err>
    <GameList platform={p} onPick={game => nav('?juego', { state: { game } })} end={g => want(g.id, g.title)} />
    {open && <Sheet label={open.title}><div className="detail"><Cover l={{ ...open, kind: 'game' }} size="lg" /><div className="info"><h1>{open.title}</h1><p className="muted">{p.name}{open.year && ` · ${open.year}`}</p>
      <Link className="link" to={`/?platform=${p.id}&q=${encodeURIComponent(open.title)}`}>Ver quién lo cambia</Link><Err>{error}</Err></div>
      <div className="foot">{want(open.id, open.title, true)}<Link className="btn cta" to={`/publicar?consola=${p.id}&juego=${encodeURIComponent(open.id)}&titulo=${encodeURIComponent(open.title)}`}>Lo tengo</Link></div></div></Sheet>}
  </>
}
