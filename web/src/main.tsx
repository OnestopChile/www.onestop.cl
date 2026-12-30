import logo from './logo.svg'
import { BackingPage } from './pages/Backing.tsx'
import { GuidePage } from './pages/Guide.tsx'
import { WishlistPage } from './pages/Wishlist.tsx'
import { PremiumPage } from './pages/Premium.tsx'
import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import './fondos.css'
import { EMPTY_LOOK, applyLook } from './look.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { App as NativeApp } from '@capacitor/app'
import { IS_APP, IS_DEMO, IS_EMBED, SessionCtx, TourCtx, api, setToken, useRemoteChange, useSession, type Look, type Me, type Platform } from './lib.ts'
import { Guide, enterTour, firstRun, leaveTour } from './Tour.tsx'
import { Empty, Icon, Loading, Sheet } from './ui.tsx'
import { Catalog } from './pages/Catalog.tsx'
import { Explore } from './pages/Explore.tsx'
import { ListingPage } from './pages/Listing.tsx'
import { Account, Login } from './pages/Login.tsx'
import { AlertsPage } from './pages/Alerts.tsx'
import { AdminPage } from './pages/Admin.tsx'
import { HelpPage, TicketPage } from './pages/Help.tsx'
import { deviceNotice } from './notices.ts'
import { MyProfile, UserPage } from './pages/Profile.tsx'
import { Publish } from './pages/Publish.tsx'
import { CounterPage, OfferPage, TradePage, TradesPage } from './pages/Trades.tsx'

type Latest = { id: number; trade_id: number | null; ticket_id?: number | null; listing_id?: number | null; title: string; body: string }
const UNKNOWN: Platform = { id: '', name: 'Consola', short: '?', maker: '', year: 0, type: '', color: '#444', models: [], alias: '', games: 0 }

// En el ambiente de prueba, el marco ancho abre directamente el panel.
const Memory = (p: { children: React.ReactNode }) => <MemoryRouter initialEntries={[window.name === 'g4a-3' ? '/admin' : '/']} {...p} />
/** Muestra el tutorial la primera vez y después la app. */
function Root() {
  const [tour, setTour] = useState(() => { const t = window.name !== 'g4a-3' && firstRun(); if (t) enterTour(); return t })
  return <TourCtx value={() => { enterTour(); setTour(true) }}><App key={String(tour)} onTourEnd={tour ? () => { leaveTour(); setTour(false) } : undefined} /></TourCtx>
}
function App({ onTourEnd }: { onTourEnd?: () => void }) {
  const Router = IS_EMBED || onTourEnd ? Memory : BrowserRouter
  const [s, set] = useState<{ look: Look; me: Me | null; unread: number; alerts: number; latest: Latest | null } | null>(null)
  const seen = useRef<{ user: number; id: number } | null>(null), [toast, setToast] = useState<Latest | null>(null)
  const [platforms, setPlatforms] = useState<Platform[] | null>(null)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(async () => {
    const [r, look] = await Promise.all([api('/me'), api<Look>('/look').catch(() => EMPTY_LOOK)]), latest: Latest | null = r.latest ?? null, user = r.user?.id ?? 0
    set({ look, me: r.user, unread: r.unread ?? 0, alerts: r.alerts ?? 0, latest })
    // Solo se anuncia lo que llega mientras la app está abierta.
    const prev = seen.current
    if (prev && prev.user === user && latest && latest.id > prev.id) { setToast(latest); deviceNotice(latest.id, latest.title, latest.body) }
    seen.current = { user, id: Math.max(latest?.id ?? 0, prev && prev.user === user ? prev.id : 0) }
  }, [])
  const boot = useCallback(() => { setFailed(false); Promise.all([refresh(), api('/platforms').then(setPlatforms)]).catch(() => setFailed(true)) }, [refresh])
  useEffect(boot, [boot])
  useEffect(() => {
    const tick = () => { if (!document.hidden) refresh().catch(() => {}) }
    const t = setInterval(tick, 15_000); document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [refresh])
  useRemoteChange(() => refresh().catch(() => {}))
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t) }, [toast])
  const byId = useMemo(() => new Map(platforms?.map(p => [p.id, p])), [platforms])
  if (failed) return <Empty title="No pudimos conectar"><button className="btn" onClick={boot}>Reintentar</button></Empty>
  if (!s || !platforms) return <Loading />
  // En la app instalada lo primero, después del tutorial, es crear la cuenta.
  const gate = IS_APP && !s.me && !onTourEnd
  return <SessionCtx value={{ ...s, refresh, platforms, platform: id => byId.get(id) ?? UNKNOWN }}>
    <Router>{gate ? <Welcome /> : <><Screens />{toast && <Link className="toast" to={toast.ticket_id ? `/ayuda/${toast.ticket_id}` : toast.trade_id ? `/tratos/${toast.trade_id}` : toast.listing_id ? `/p/${toast.listing_id}` : '/avisos'} onClick={() => setToast(null)} role="status"><Icon n="bell" s={20} /><span><b>{toast.title}</b>{toast.body && <small>{toast.body}</small>}</span></Link>}</>}{onTourEnd && <Guide onEnd={onTourEnd} />}</Router>
  </SessionCtx>
}
function Welcome() {
  const { refresh, look } = useSession()
  useEffect(() => applyLook(look, '/entrar'), [look])
  return <main className="welcome">
    <p className="brand"><img src={logo} alt="" width="30" height="30" /><span>Gms<b>4</b>All</span></p>
    <Account start="register" />
    {IS_DEMO && <button className="link demo-skip" onClick={async () => { setToken('1'); await refresh() }}>Demostración: entrar con la cuenta de ejemplo de Cata</button>}
  </main>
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
      <Route path="avisos" element={<AlertsPage />} />
      <Route path="guia" element={<GuidePage />} />
      <Route path="respaldo" element={<BackingPage />} />
      <Route element={<Private />}>
        <Route path="publicar" element={<Publish />} />
        <Route path="p/:id/editar" element={<Publish />} />
        <Route path="p/:id/ofrecer" element={<OfferPage />} />
        <Route path="tratos" element={<TradesPage />} />
        <Route path="tratos/:id" element={<TradePage />} />
        <Route path="tratos/:id/contraoferta" element={<CounterPage />} />
        <Route path="perfil" element={<MyProfile />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="premium" element={<PremiumPage />} />
        <Route path="lista" element={<WishlistPage />} />
        <Route path="ayuda" element={<HelpPage />} />
        <Route path="ayuda/:id" element={<TicketPage />} />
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
  const { unread, alerts, me, refresh, look } = useSession(), nav = useNavigate(), { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => applyLook(look, pathname), [look, pathname])
  return <>
    <header className="top"><Link to="/" className="brand"><img src={logo} alt="" width="30" height="30" /><span>Gms<b>4</b>All</span></Link>
      {IS_DEMO && <select className="who" aria-label="Demo: cambiar de persona" value={me?.id ?? ''} onChange={async e => { const who = e.target.value; setToken(who); await refresh(); nav(who === '4' ? '/admin' : '/tratos') }}>
        {!me && <option value="">Sin sesión</option>}{me && me.id > 4 && <option value={me.id}>{me.name}</option>}<option value="1">Cata</option><option value="2">Nico</option><option value="3">Javi</option><option value="4">Admin</option></select>}
      <Link to="/guia" className="icon help" aria-label="Guía: saca el máximo provecho"><Icon n="help" /></Link>
      {!!me?.admin && <Link to="/admin" className="panel">Panel</Link>}
      {me && <Link to="/avisos" className="icon alerts" aria-label={alerts ? `${alerts} avisos nuevos` : 'Avisos'}><Icon n="bell" />{alerts > 0 && <i className="badge">{alerts > 9 ? '9+' : alerts}</i>}</Link>}
      <nav aria-label="Principal">
        <NavLink to="/" end><Icon n="search" /><span>Explorar</span></NavLink>
        <NavLink to="/catalogo"><Icon n="shelf" /><span>Consolas</span></NavLink>
        <NavLink to="/publicar" className="pub" data-tour="publicar"><Icon n="plus" s={24} /><span>Publicar</span></NavLink>
        <NavLink to="/tratos"><Icon n="swap" /><span>Tratos</span>{unread > 0 && <i className="badge" aria-label={`${unread} con novedades`}>{unread}</i>}</NavLink>
        <NavLink to="/perfil"><Icon n="user" /><span>Perfil</span></NavLink>
      </nav></header>
    <main>{me && me.state !== 'activo' && !me.admin && <p className="note warnbox">{me.state === 'pendiente' ? 'Tu cuenta está en revisión: podrás publicar y ofertar cuando la aprobemos.' : 'Tu cuenta está dada de baja.'} <Link to="/ayuda">Escribir a soporte</Link></p>}<Outlet /></main>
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
