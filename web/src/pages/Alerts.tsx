import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ago, api, useApi, useRemoteChange, useSession } from '../lib.ts'
import { Empty, Err, Icon, Loading } from '../ui.tsx'

type Alert = { id: number; trade_id: number | null; ticket_id: number | null; listing_id: number | null; title: string; body: string; created_at: number; read_at: number }
export function AlertsPage() {
  const { refresh } = useSession()
  const { data, error, reload } = useApi<Alert[]>('/notifications')
  useRemoteChange(reload)
  // Se marcan como leídos al verlos; la lista conserva la marca de "nuevo" hasta salir.
  useEffect(() => { if (data?.some(a => !a.read_at)) api('/notifications/read', 'POST').then(() => refresh()).catch(() => {}) }, [data])
  if (!data) return error ? <Err>{error}</Err> : <Loading />
  if (!data.length) return <Empty title="Sin avisos todavía"><p>Aquí verás ofertas, ventas, pagos y envíos.</p></Empty>
  return <><h1>Avisos</h1><ul className="items">{data.map(a =>
    <li key={a.id}><Link to={a.ticket_id ? `/ayuda/${a.ticket_id}` : a.trade_id ? `/tratos/${a.trade_id}` : a.listing_id ? `/p/${a.listing_id}` : '/avisos'} className={`item alert ${a.read_at ? '' : 'unread'}`}><span className="bell"><Icon n="bell" s={20} /></span>
      <span className="name"><b>{a.title}</b><small>{a.body}</small></span><span className="end"><small>{ago(a.created_at)}</small>{!a.read_at && <i className="dot" aria-label="Nuevo" />}</span></Link></li>)}</ul></>
}
