import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { net, COMPLETE, CONDITION, ago, api, deals, place, useApi, useSession, type Listing, type Profile } from '../lib.ts'
import { Cover, Empty, Err, Loading, Stars, Terms, ask } from '../ui.tsx'
import { Wishes } from './Profile.tsx'

export function ListingPage() {
  const { id } = useParams(), nav = useNavigate(), { me, platform } = useSession()
  const { data: l, error, reload } = useApi<Listing & { owner: Profile; open_trade: number | null }>(`/listings/${id}`)
  const [photo, setPhoto] = useState(0), [err, setErr] = useState('')
  if (!l) return error ? <Empty title={error}><Link className="btn" to="/">Explorar</Link></Empty> : <Loading />
  const mine = me?.id === l.user_id, p = platform(l.platform)
  const status = async (s: string) => {
    if (s === 'removed' && !await ask('¿Eliminar esta publicación? No se puede deshacer.', 'Eliminar')) return
    try { await api(`/listings/${l.id}/status`, 'POST', { status: s }); s === 'removed' ? nav('/perfil', { replace: true }) : reload() } catch (e) { setErr((e as Error).message) }
  }
  return <article className="listing">
    <div className="gallery">
      {l.photos.length ? <img className="big" src={net.photo(l.photos[Math.min(photo, l.photos.length - 1)])} alt={`${l.title}, foto ${photo + 1}`} /> : <Cover l={l} size="lg" />}
      {l.photos.length > 1 && <div className="thumbs">{l.photos.map((n, i) => <button key={n} className={i === photo ? 'on' : ''} aria-label={`Ver foto ${i + 1}`} onClick={() => setPhoto(i)}><img src={net.photo(n)} alt="" /></button>)}</div>}
    </div>
    <div className="info">
      <Link className="plat" style={{ '--pc': p.color } as React.CSSProperties} to={`/?platform=${p.id}`}>{p.name}</Link>
      <h1>{l.title}</h1>
      <Terms l={l} />
      {l.i_want && <p className="hit">Está en tu lista</p>}{l.they_want && <p className="hit">{l.user_name} busca tu {l.they_want}</p>}
      <dl><dt>Estado</dt><dd>{CONDITION[l.condition]}</dd><dt>Incluye</dt><dd>{COMPLETE[l.kind][l.completeness]}</dd>{place(l) && <><dt>Dónde</dt><dd>{place(l)}</dd></>}<dt>Publicado</dt><dd>{ago(l.created_at)}</dd></dl>
      {l.description && <p className="pre">{l.description}</p>}
      <Err>{err}</Err>
      {mine ? <div className="actions">
        {l.status === 'reserved' ? <p className="note">Reservada en un trato aceptado.</p> : l.status === 'traded' ? <p className="note">Ya la intercambiaste.</p> : <>
          <Link className="btn" to="editar">Editar</Link>
          <button className="btn ghost" onClick={() => status(l.status === 'active' ? 'paused' : 'active')}>{l.status === 'active' ? 'Pausar' : 'Reactivar'}</button>
          <button className="btn danger" onClick={() => status('removed')}>Eliminar</button></>}
      </div>
        : l.open_trade ? <Link className="btn cta" to={`/tratos/${l.open_trade}`}>Ver tu oferta</Link>
          : l.status === 'active' ? <Link className="btn cta" to="ofrecer">Hacer una oferta</Link>
            : <p className="note">{l.status === 'reserved' ? 'Está reservada en otro trato.' : l.status === 'traded' ? 'Ya se intercambió.' : 'Está pausada por ahora.'}</p>}
      <section className="owner">
        <h2>{mine ? 'Así te ven' : <>Lo tiene <Link to={`/u/${l.user_id}`}>{l.user_name}</Link></>}</h2>
        <p><Stars n={l.owner.rating} count={l.owner.ratings} /> <span className="muted small">{deals(l.owner.completed)}</span></p>
        {l.accepts_trade && l.wants && <><h3>A cambio le gustaría</h3><p className="pre">{l.wants}</p></>}
        {l.owner.bio && <><h3>Sus gustos</h3><p className="pre">{l.owner.bio}</p></>}
        {l.owner.wishes.length > 0 && <><h3>Anda buscando</h3><Wishes list={l.owner.wishes.slice(0, 12)} /></>}
      </section>
    </div>
  </article>
}
