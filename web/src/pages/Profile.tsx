import { CodeField, type Sent } from './Login.tsx'
import { useContext, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { REGIONS, TourCtx, ago, api, deals, place, useApi, useRemoteChange, useSession, type Listing, type Profile, type Wish } from '../lib.ts'
import { Backing, Empty, Err, Icon, Items, Loading, Stars } from '../ui.tsx'

export const wishName = (w: Wish) => [w.title, w.detail].filter(Boolean).join(' · ') || 'La consola'
export function Wishes({ list, onRemove }: { list: Wish[]; onRemove?: (w: Wish) => void }) {
  const { platform } = useSession()
  return <ul className="wishes">{list.map(w => { const p = platform(w.platform); return <li key={w.id}><small>{p.short}</small><span>{w.rare ? '★ ' : ''}{wishName(w)}</span>
    {onRemove && <button aria-label={`Quitar ${wishName(w)}`} onClick={() => onRemove(w)}><Icon n="x" s={14} /></button>}</li> })}</ul>
}
type Full = Profile & { listings: Listing[]; reviews: { stars: number; comment: string; created_at: number; name: string }[] }
const Reviews = ({ list }: { list: Full['reviews'] }) => list.length ? <section><h2>Calificaciones</h2>{list.map((r, i) =>
  <p key={i} className="review"><b>{'★'.repeat(r.stars)}</b> {r.comment} <span className="muted small">{r.name}, {ago(r.created_at)}</span></p>)}</section> : null

export function UserPage() {
  const { id } = useParams(), { data: u, error } = useApi<Full>(`/users/${id}`)
  if (!u) return error ? <Empty title={error} /> : <Loading />
  return <>
    <h1>{u.name}</h1>
    <p>{place(u) && <>{place(u)} · </>}<Stars n={u.rating} count={u.ratings} /> · <span className="small">{deals(u.completed)}</span></p>
    {u.bio && <section><h2>Sus gustos</h2><p className="pre">{u.bio}</p></section>}
    {u.wishes.length > 0 && <section><h2>Anda buscando</h2><Wishes list={u.wishes} /></section>}
    <section><h2>Lo que tiene</h2>{u.listings.length ? <Items items={u.listings} /> : <p className="muted">No tiene publicaciones activas.</p>}</section>
    <Reviews list={u.reviews} />
  </>
}
export function MyProfile() {
  const { me: maybe, refresh } = useSession(), me = maybe!
  const { data, reload } = useApi<Full>(`/users/${me.id}`), tour = useContext(TourCtx)
  useRemoteChange(reload)
  const [error, setError] = useState(''), [saved, setSaved] = useState(false)
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(''); setSaved(false)
    try { await api('/me', 'PATCH', Object.fromEntries(new FormData(e.currentTarget))); await refresh(); setSaved(true) } catch (err) { setError((err as Error).message) }
  }
  return <>
    <h1>{me.name}</h1>
    <p><Stars n={me.rating} count={me.ratings} /> · <span className="small">{me.completed ? deals(me.completed) : 'Nuevo en Gmz4All'}</span></p>
    {!!me.verified && <p className="proofs"><span className="ok-pill"><Icon n="check" s={14} />Teléfono verificado</span></p>}
    <Backing />
    <p><Link className="btn ghost" to="/premium">{me.premium_until > Date.now() ? 'Premium activo' : 'Hazte Premium'}</Link></p>
    <section><h2>Publicado</h2>{!data ? <Loading /> : data.listings.length ? <Items items={data.listings} /> : <p className="muted">Todavía nada. <Link to="/publicar">Publica tu primer juego</Link></p>}</section>
    <section><h2>Mi lista de deseos</h2>
      <Wishes list={me.wishes} onRemove={async w => { await api(`/wishes/${w.id}`, 'DELETE').catch(e => setError(e.message)); refresh() }} />
      <Link className="btn ghost" to="/lista">Crear mi lista de deseos</Link></section>
    <details><summary>Mis gustos y datos</summary><form className="form" onSubmit={save} onChange={() => setSaved(false)}>
      <label>Tus gustos<textarea name="bio" rows={4} maxLength={800} defaultValue={me.bio} placeholder="Me gustan los RPG japoneses y los juegos de pelea. No juego deportes." /></label>
      <label>Nombre o apodo<input name="name" required minLength={2} maxLength={40} defaultValue={me.name} /></label>
      <div className="two"><label>Región<select name="region" defaultValue={me.region}><option value="">Sin indicar</option>{REGIONS.map(r => <option key={r}>{r}</option>)}</select></label>
        <label>Comuna<input name="comuna" maxLength={60} defaultValue={me.comuna} /></label></div>
      <Err>{error}</Err>
      <div className="actions"><button className="btn">Guardar</button>{saved && <span role="status" className="ok">Guardado</span>}</div></form></details>
    <PhoneChange phone={me.phone} done={refresh} />
    {data && <Reviews list={data.reviews} />}
    <div className="actions">{!!me.admin && <Link className="btn" to="/admin">Panel de administración</Link>}<Link className="btn ghost" to="/ayuda">Ayuda y soporte</Link></div>
    <div className="actions"><Link className="link" to="/guia">Guía y consejos</Link><button className="link" onClick={tour}>Ver el tutorial</button><button className="link" onClick={async () => { await api('/logout', 'POST'); await refresh() }}>Cerrar sesión</button></div>
  </>
}

function PhoneChange({ phone, done }: { phone: string; done: () => unknown }) {
  const [sent, setSent] = useState<Sent | null>(null), [code, setCode] = useState(''), [error, setError] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('')
    const form = e.currentTarget
    try {
      if (sent) { await api('/me/phone/verify', 'POST', { ticket: sent.ticket, code }); setSent(null); setOk(true); await done() }
      else { setSent(await api('/me/phone', 'POST', Object.fromEntries(new FormData(form)))); setCode(''); setOk(false); form.reset() }
    } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }
  return <details><summary>Cambiar teléfono</summary><form className="form" onSubmit={submit}>
    <p className="muted small">{phone ? <>Tu número actual es <b>{phone}</b>.</> : <b>Tu cuenta no tiene teléfono: agrega uno para seguir publicando y ofertando.</b>}</p>
    {sent ? <CodeField sent={sent} code={code} setCode={setCode} /> : <>
      <label>Número nuevo<input name="phone" type="tel" required maxLength={30} placeholder="+56 9 1234 5678" /></label>
      <label>Tu contraseña<input name="password" type="password" required autoComplete="current-password" /></label></>}
    <Err>{error}</Err>
    {ok && <p className="note">Teléfono actualizado.</p>}
    <button className="btn" disabled={busy || (!!sent && code.length !== 6)}>{sent ? 'Confirmar cambio' : 'Enviar código al número nuevo'}</button>
    {sent && <button type="button" className="link" onClick={() => { setSent(null); setError('') }}>Cancelar</button>}
  </form></details>
}
