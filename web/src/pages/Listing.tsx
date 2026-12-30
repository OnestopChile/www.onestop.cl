import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CHANGED, net, COMPLETE, CONDITION, DELIVERY, SOURCE, api, clp, deals, place, useApi, useSession, type Listing, type Profile } from '../lib.ts'
import { Cover, Empty, Err, Icon, Loading, Stars, Terms, ask } from '../ui.tsx'
import { Wishes } from './Profile.tsx'

export function ListingPage() {
  const { id } = useParams(), nav = useNavigate(), { me, platform } = useSession()
  const { data: l, error, reload } = useApi<Listing & { owner: Profile; open_trade: number | null }>(`/listings/${id}`)
  const [photo, setPhoto] = useState(0), [err, setErr] = useState('')
  if (!l) return error ? <Empty title={error}><Link className="btn" to="/">Explorar</Link></Empty> : <Loading />
  const mine = me?.id === l.user_id, p = platform(l.platform)
  const status = async (s: string) => {
    if (s === 'removed' && !await ask('¿Eliminar esta publicación? No se puede deshacer.', 'Eliminar')) return
    try { await api(`/listings/${l.id}/status`, 'POST', { status: s }); s === 'removed' ? nav('/perfil', { replace: true }) : reload(); dispatchEvent(new Event(CHANGED)) } catch (e) { setErr((e as Error).message) }
  }
  const closed = l.status === 'reserved' ? 'Está reservada en otro trato.' : l.status === 'traded' ? 'Ya se intercambió.' : 'Está pausada por ahora.'
  return <article className="detail">
    {l.photos.length ? <img className="big" src={net.photo(l.photos[Math.min(photo, l.photos.length - 1)])} alt={`${l.title}, foto ${photo + 1}`} /> : <Cover l={l} size="lg" />}
    {l.photos.length > 1 && <div className="thumbs">{l.photos.map((n, i) => <button key={n} className={i === photo ? 'on' : ''} aria-label={`Ver foto ${i + 1}`} onClick={() => setPhoto(i)}><img src={net.photo(n)} alt="" /></button>)}</div>}
    <div className="info">
      <h1>{l.title}</h1>
      <p className="muted">{l.kind !== 'console' && `${p.name} · `}{CONDITION[l.condition]} · {COMPLETE[l.kind][l.completeness]}</p>
      <Terms l={l} />
      {mine && !l.accepts_money && !!l.price && <p className="muted small">Tu precio de referencia, para calcular comisiones: {clp(l.price)}</p>}
      {l.market && <p className="small">Valor de mercado: <b>{clp(l.market.value)}</b> <span className="muted">· {SOURCE[l.market.source]}</span></p>}
      <p className="muted small">{mine ? DELIVERY[l.delivery].own : `${l.user_name} ${DELIVERY[l.delivery].other}`}</p>
      {(l.i_want || l.they_want) && <p className="hit"><Icon n="heart" s={16} />{l.i_want ? 'Está en tu lista' : `${l.user_name} busca tu ${l.they_want}`}</p>}
      {l.description && <p className="pre">{l.description}</p>}
      {l.accepts_trade && l.wants && <p className="pre"><span className="muted">Busca a cambio:</span> {l.wants}</p>}
      <Err>{err}</Err>
      {!mine && <details><summary><span><b>{l.user_name}</b><small>{[place(l), deals(l.owner.completed)].filter(Boolean).join(' · ')}</small></span></summary>
        <div><Stars n={l.owner.rating} count={l.owner.ratings} />{l.owner.bio && <p className="pre">{l.owner.bio}</p>}
          {l.owner.wishes.length > 0 && <Wishes list={l.owner.wishes.slice(0, 8)} />}<Link className="link" to={`/u/${l.user_id}`}>Ver todo lo que tiene</Link></div></details>}
    </div>
    <div className="foot">{mine ? l.status === 'reserved' ? <p>Reservada en un trato aceptado.</p> : l.status === 'traded' ? <p>Ya la intercambiaste.</p> : <>
      <Link className="btn" to="editar">Editar</Link>
      <button className="btn ghost" onClick={() => status(l.status === 'active' ? 'paused' : 'active')}>{l.status === 'active' ? 'Pausar' : 'Reactivar'}</button>
      <button className="btn danger" onClick={() => status('removed')}>Eliminar</button></>
      : l.open_trade ? <Link className="btn cta" to={`/tratos/${l.open_trade}`}>Ver tu oferta</Link>
        : l.status === 'active' ? <Link className="btn cta" data-tour="ofertar" to="ofrecer">Hacer una oferta</Link> : <p>{closed}</p>}</div>
  </article>
}
