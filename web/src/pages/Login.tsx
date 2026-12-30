import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useSession, type HttpError } from '../lib.ts'
import { askPermission } from '../notices.ts'
import { Err, Icon } from '../ui.tsx'

export function Login() {
  const { me } = useSession()
  const [params] = useSearchParams()
  const back = params.get('volver') ?? '/'
  if (me) return <Navigate to={/^\/(?![/\\])/.test(back) ? back : '/'} replace />
  return <Account start="login" />
}
export function Account({ start }: { start: 'login' | 'register' }) {
  const { refresh } = useSession()
  const [mode, setMode] = useState(start), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<Sent | null>(null)
  const [code, setCode] = useState(''), [support, setSupport] = useState('')
  const reg = mode === 'register'
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); setSupport(''); try { await fn() } catch (err) { setError((err as Error).message); setSupport((err as HttpError).data?.support ?? '') } setBusy(false) }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    run(async () => { const r = await api(`/${mode}`, 'POST', data); if (reg) { setSent(r); setCode('') } else await refresh() })
  }
  const verify = (e: FormEvent) => { e.preventDefault(); run(async () => { await api('/register/verify', 'POST', { ticket: sent!.ticket, code }); await askPermission(); await refresh() }) }
  // El formulario sigue montado (oculto) para no perder lo escrito si hay que corregir un dato.
  return <>
  {sent && <form className="form narrow" onSubmit={verify}>
    <h1>Escribe tu código</h1>
    <CodeField sent={sent} code={code} setCode={setCode} />
    <Err>{error}</Err>
    <button className="btn cta" disabled={busy || code.length !== 6}>Crear mi cuenta</button>
    <button type="button" className="link" onClick={() => { setSent(null); setError('') }}>Corregir mis datos o pedir otro código</button>
  </form>}
  <form className="form narrow" onSubmit={submit} hidden={!!sent}>
    <h1>{reg ? 'Crea tu cuenta' : 'Entra a tu cuenta'}</h1>
    {reg && <ul className="promises">{['Cuentas con teléfono verificado', 'Tu pago queda retenido hasta que confirmes', 'Soporte directo dentro de la app'].map(t => <li key={t}><Icon n="shield" s={18} />{t}</li>)}</ul>}
    {reg && <label>Nombre o apodo<input name="name" required minLength={2} maxLength={40} autoComplete="nickname" /></label>}
    <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
    {reg && <label>Teléfono de contacto<input name="phone" type="tel" required autoComplete="tel" maxLength={30} placeholder="+56 9 1234 5678" /></label>}
    <label>Contraseña<input name="password" type="password" required minLength={reg ? 8 : undefined} autoComplete={reg ? 'new-password' : 'current-password'} />{reg && <small>Mínimo 8 caracteres</small>}</label>
    {reg && <div className="two"><label>Región<select name="region" required defaultValue=""><option value="" disabled>Elige</option>{REGIONS.map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Comuna<input name="comuna" maxLength={60} /></label></div>}
    {reg && <p className="muted small">Tu correo nunca se muestra. Tu teléfono solo lo ve la otra persona cuando cierran un trato. Al crear la cuenta aceptas recibir avisos de tus tratos por correo y WhatsApp.</p>}
    <Err>{error}</Err>
    {support && <a className="btn ghost" href={support.includes('@') ? `mailto:${support}` : `https://wa.me/${support.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">{support.includes('@') ? 'Escribir a soporte' : 'Escribir a soporte por WhatsApp'}</a>}
    <button className="btn cta" disabled={busy}>{reg ? 'Enviarme el código' : 'Entrar'}</button>
    <button type="button" className="link" onClick={() => { setMode(reg ? 'login' : 'register'); setError('') }}>{reg ? 'Ya tengo cuenta' : 'Crear una cuenta nueva'}</button>
  </form>
  </>
}

export type Sent = { ticket: string; to: string; test_code?: string }
export function CodeField({ sent, code, setCode }: { sent: Sent; code: string; setCode: (v: string) => void }) {
  return <>
    <p>Lo enviamos por mensaje de texto al <b>{sent.to}</b>. Vence en 10 minutos.</p>
    {sent.test_code && <p className="note">Modo de prueba: no se envía nada. Tu código es <b className="code">{sent.test_code}</b></p>}
    <label>Código de 6 números<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></label>
  </>
}
