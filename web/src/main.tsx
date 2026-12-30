import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { SessionCtx, api, useSession, type Me, type Platform } from './lib.ts'
import { Empty, Icon, Loading } from './ui.tsx'
import { Catalog } from './pages/Catalog.tsx'
import { Explore } from './pages/Explore.tsx'
import { ListingPage } from './pages/Listing.tsx'
import { Login } from './pages/Login.tsx'
import { MyProfile, UserPage } from './pages/Profile.tsx'
import { Publish } from './pages/Publish.tsx'
import { CounterPage, OfferPage, TradePage, TradesPage } from './pages/Trades.tsx'

const UNKNOWN: Platform = { id: '', name: 'Consola', short: '?', maker: '', year: 0, type: '', color: '#444', models: [], alias: '', games: 0 }

function App() {
  const [s, set] = useState<{ me: Me | null; unread: number } | null>(null)
  const [platforms, setPlatforms] = useState<Platform[] | null>(null)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(async () => { const r = await api('/me'); set({ me: r.user, unread: r.unread ?? 0 }) }, [])
  const boot = useCallback(() => { setFailed(false); Promise.all([refresh(), api('/platforms').then(setPlatforms)]).catch(() => setFailed(true)) }, [refresh])
  useEffect(boot, [boot])
  useEffect(() => {
    const tick = () => { if (!document.hidden) refresh().catch(() => {}) }
    const t = setInterval(tick, 30_000); document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [refresh])
  const byId = useMemo(() => new Map(platforms?.map(p => [p.id, p])), [platforms])
  if (failed) return <Empty title="No pudimos conectar"><button className="btn" onClick={boot}>Reintentar</button></Empty>
  if (!s || !platforms) return <Loading />
  return <SessionCtx value={{ ...s, refresh, platforms, platform: id => byId.get(id) ?? UNKNOWN }}>
    <BrowserRouter><Routes><Route element={<Shell />}>
      <Route index element={<Explore />} />
      <Route path="catalogo/:platform?" element={<Catalog />} />
      <Route path="p/:id" element={<ListingPage />} />
      <Route path="u/:id" element={<UserPage />} />
      <Route path="entrar" element={<Login />} />
      <Route element={<Private />}>
        <Route path="publicar" element={<Publish />} />
        <Route path="p/:id/editar" element={<Publish />} />
        <Route path="p/:id/ofrecer" element={<OfferPage />} />
        <Route path="tratos" element={<TradesPage />} />
        <Route path="tratos/:id" element={<TradePage />} />
        <Route path="tratos/:id/contraoferta" element={<CounterPage />} />
        <Route path="perfil" element={<MyProfile />} />
      </Route>
      <Route path="*" element={<Empty title="Esta página no existe"><Link className="btn" to="/">Ir a explorar</Link></Empty>} />
    </Route></Routes></BrowserRouter>
  </SessionCtx>
}
function Private() {
  const { me } = useSession(), loc = useLocation()
  return me ? <Outlet /> : <Navigate to={`/entrar?volver=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
}
function Shell() {
  const { unread } = useSession(), { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <>
    <header className="top"><Link to="/" className="brand"><Icon n="swap" s={24} />Permuta</Link>
      <nav aria-label="Principal">
        <NavLink to="/" end><Icon n="search" /><span>Explorar</span></NavLink>
        <NavLink to="/catalogo"><Icon n="shelf" /><span>Catálogo</span></NavLink>
        <NavLink to="/publicar" className="pub"><Icon n="plus" /><span>Publicar</span></NavLink>
        <NavLink to="/tratos"><Icon n="swap" /><span>Tratos</span>{unread > 0 && <i className="badge" aria-label={`${unread} con novedades`}>{unread}</i>}</NavLink>
        <NavLink to="/perfil"><Icon n="user" /><span>Perfil</span></NavLink>
      </nav></header>
    <main><Outlet /></main>
  </>
}
createRoot(document.getElementById('root')!).render(<App />)
