import { Link } from 'react-router-dom'
import { useApi, useSession } from '../lib.ts'
import { Icon } from '../ui.tsx'

// Solo lo que la app realmente hace; los pagos siguen en modo de prueba hasta conectar una pasarela.
const STEPS: [string, string][] = [
  ['Cuentas con teléfono verificado', 'Para crear una cuenta hay que confirmar un código enviado a su teléfono.'],
  ['El pago queda retenido', 'La otra persona no recibe el dinero mientras no des tu conformidad o venza el plazo sin reclamos.'],
  ['El envío deja huella', 'Cuando va por courier, quien envía sube fotos del paquete y el número de seguimiento.'],
  ['Tienes 3 días hábiles', 'Desde que marcas “Lo recibí” puedes informar un problema y el dinero sigue retenido.'],
]
const REVIEW: [string, string] = ['Una persona revisa antes de pagar', 'Ningún pago ni devolución sale sin la revisión de Gms4All.']

export function BackingPage() {
  const { me } = useSession(), { data } = useApi<{ review: boolean }>('/backing')
  const steps = data?.review ? [...STEPS, REVIEW] : STEPS
  return <div className="respaldo">
    <header><span><Icon n="shield" s={40} /></span><h1>Tu trato tiene respaldo</h1></header>
    <ol>{steps.map(([t, d]) => <li key={t}><h2>{t}</h2><p>{d}</p></li>)}</ol>
    <p className="note">En los cambios, ambas partes dejan una garantía. Quien no cumple la pierde y su cuenta se da de baja.</p>
    <p className="muted small">Paga y conversa siempre dentro de la app: fuera de ella no podemos ayudarte.</p>
    <Link className="btn cta" to={me ? '/ayuda' : '/'}>{me ? 'Hablar con soporte' : 'Seguir mirando'}</Link>
  </div>
}
