import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { App as NativeApp } from '@capacitor/app'
import { IS_APP, IS_DEMO, IS_EMBED, SessionCtx, TourCtx, api, setToken, useRemoteChange, useSession, type Me, type Platform } from './lib.ts'
import { Guide, enterTour, firstRun, leaveTour } from './Tour.tsx'
import { Empty, Icon, Loading, Sheet } from './ui.tsx'
import { Catalog } from './pages/Catalog.tsx'
import { Explore } from './pages/Explore.tsx'
import { ListingPage } from './pages/Listing.tsx'
import { Login } from './pages/Login.tsx'
import { MyProfile, UserPage } from './pages/Profile.tsx'
import { Publish } from './pages/Publish.tsx'
import { CounterPage, OfferPage, TradePage, TradesPage } from './pages/Trades.tsx'

const UNKNOWN: Platform = { id: '', name: 'Consola', short: '?', maker: '', year: 0, type: '', color: '#444', models: [], alias: '', games: 0 }

/** Muestra el tutorial la primera vez y después la app. */
function Root() {
  const [tour, setTour] = useState(() => { const t = firstRun(); if (t) enterTour(); return t })
  return <TourCtx value={() => { enterTour(); setTour(true) }}><App key={String(tour)} onTourEnd={tour ? () => { leaveTour(); setTour(false) } : undefined} /></TourCtx>
}
function App({ onTourEnd }: { onTourEnd?: () => void }) {
  const Router = IS_EMBED || onTourEnd ? MemoryRouter : BrowserRouter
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
  useRemoteChange(() => refresh().catch(() => {}))
  const byId = useMemo(() => new Map(platforms?.map(p => [p.id, p])), [platforms])
  if (failed) return <Empty title="No pudimos conectar"><button className="btn" onClick={boot}>Reintentar</button></Empty>
  if (!s || !platforms) return <Loading />
  return <SessionCtx value={{ ...s, refresh, platforms, platform: id => byId.get(id) ?? UNKNOWN }}>
    <Router><Screens />{onTourEnd && <Guide onEnd={onTourEnd} />}</Router>
  </SessionCtx>
}
function Screens() {
  // Al abrir una publicación desde una lista, la lista queda debajo.
  const loc = useLocation(), bg = loc.state?.bg
  return <>
    <Routes location={bg ?? loc}><Route element={<Shell />}>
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
    </Route></Routes>
    {bg && <Routes><Route path="p/:id" element={<Sheet label="Detalle"><ListingPage /></Sheet>} /><Route path="*" element={null} /></Routes>}
  </>
}
function Private() {
  const { me } = useSession(), loc = useLocation()
  return me ? <Outlet /> : <Navigate to={`/entrar?volver=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
}
function Shell() {
  const { unread, me, refresh } = useSession(), nav = useNavigate(), { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <>
    <header className="top"><Link to="/" className="brand"><Icon n="swap" s={22} />Gms4All</Link>
      {IS_DEMO && <select className="who" aria-label="Demo: cambiar de persona" value={me?.id ?? ''} onChange={async e => { setToken(e.target.value); await refresh(); nav('/tratos') }}>
        {!me && <option value="">Sin sesión</option>}{me && me.id > 3 && <option value={me.id}>{me.name}</option>}<option value="1">Cata</option><option value="2">Nico</option><option value="3">Javi</option></select>}
      <nav aria-label="Principal">
        <NavLink to="/" end><Icon n="search" /><span>Explorar</span></NavLink>
        <NavLink to="/catalogo"><Icon n="shelf" /><span>Consolas</span></NavLink>
        <NavLink to="/publicar" className="pub" data-tour="publicar"><Icon n="plus" s={24} /><span>Publicar</span></NavLink>
        <NavLink to="/tratos"><Icon n="swap" /><span>Tratos</span>{unread > 0 && <i className="badge" aria-label={`${unread} con novedades`}>{unread}</i>}</NavLink>
        <NavLink to="/perfil"><Icon n="user" /><span>Perfil</span></NavLink>
      </nav></header>
    <main><Outlet /></main>
  </>
}
async function start() {
  // Botón "atrás" de Android: retrocede y, en la primera pantalla, sale.
  if (IS_APP) NativeApp.addListener('backButton', ({ canGoBack }) => canGoBack ? history.back() : NativeApp.exitApp())
  const root = createRoot(document.getElementById('root')!)
  if (IS_DEMO) {
    root.render(<Loading />)
    await (await import('./demo/demo.ts')).startDemo()
  }
  root.render(<Root />)
}
start()
