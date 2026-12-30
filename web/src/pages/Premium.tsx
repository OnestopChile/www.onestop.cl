import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, clp, useApi, useSession, type Plan } from '../lib.ts'
import { Err, Loading, ask } from '../ui.tsx'

export function PremiumPage() {
  const { refresh } = useSession()
  const { data: d, reload } = useApi<{ plan: Plan; until: number; test: boolean }>('/premium')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  if (!d) return <Loading />
  const { plan } = d
  const buy = async () => {
    if (!await ask(d.test ? `Pago de prueba de ${clp(plan.price)}: no se mueve dinero real.` : `¿Pagar ${clp(plan.price)}?`, 'Pagar')) return
    setBusy(true); setError('')
    try { await api('/premium', 'POST'); reload(); await refresh() } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return <>
    <h1>Gmz4All Premium</h1>
    <p><b>{clp(plan.price)}</b> por 30 días. No se renueva solo.</p>
    <ul className="perks" data-tour="premium">
      {plan.free_shipments > 0 && <li><b>Envío gratis:</b> te devolvemos hasta {clp(plan.ship_cap)} en {plan.free_shipments} envíos cada 30 días.</li>}
      <li><b>Publicaciones sin límite.</b> Sin Premium son {plan.free_listings}.</li>
      <li><b>Más visibilidad:</b> apareces en los carruseles del inicio, con insignia.</li>
      <li><b>Te avisamos</b> cuando publican algo de tu <Link to="/lista">lista de deseos</Link>.</li>
      <li><b>Tus publicaciones avisan</b> a todas las personas que las tienen en su lista, con acceso directo.</li>
    </ul>
    {d.until > 0 && <p className="note">Eres Premium hasta el {new Date(d.until).toLocaleDateString('es-CL')}.</p>}
    <Err>{error}</Err>
    <button className="btn cta" disabled={busy} onClick={buy}>{d.until ? 'Sumar 30 días' : 'Activar Premium'}</button>
  </>
}
