import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { REGIONS, api, useSession } from '../lib.ts'
import { askPermission } from '../notices.ts'
import { Err } from '../ui.tsx'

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
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await api(`/${mode}`, 'POST', Object.fromEntries(new FormData(e.currentTarget))); if (mode === 'register') await askPermission(); await refresh() }
    catch (err) { setError((err as Error).message); setBusy(false) }
  }
  const reg = mode === 'register'
  return <form className="form narrow" onSubmit={submit}>
    <h1>{reg ? 'Crea tu cuenta' : 'Entra a tu cuenta'}</h1>
    {reg && <label>Nombre o apodo<input name="name" required minLength={2} maxLength={40} autoComplete="nickname" /></label>}
    <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
    {reg && <label>Teléfono de contacto<input name="phone" type="tel" required autoComplete="tel" maxLength={30} placeholder="+56 9 1234 5678" /></label>}
    <label>Contraseña<input name="password" type="password" required minLength={reg ? 8 : undefined} autoComplete={reg ? 'new-password' : 'current-password'} />{reg && <small>Mínimo 8 caracteres</small>}</label>
    {reg && <div className="two"><label>Región<select name="region" required defaultValue=""><option value="" disabled>Elige</option>{REGIONS.map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Comuna<input name="comuna" maxLength={60} /></label></div>}
    {reg && <p className="muted small">Tu correo nunca se muestra. Tu teléfono solo lo ve la otra persona cuando cierran un trato. Al crear la cuenta aceptas recibir avisos de tus tratos por correo y WhatsApp.</p>}
    <Err>{error}</Err>
    <button className="btn cta" disabled={busy}>{reg ? 'Crear cuenta' : 'Entrar'}</button>
    <button type="button" className="link" onClick={() => { setMode(reg ? 'login' : 'register'); setError('') }}>{reg ? 'Ya tengo cuenta' : 'Crear una cuenta nueva'}</button>
  </form>
}
