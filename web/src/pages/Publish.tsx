import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GameList, PlatformList } from '../Picker.tsx'
import { net, ACCESSORIES, COMPLETE, CONDITION, DEFAULT_RATES, DELIVERY, api, levelDetail, levelOf, useApi, useSession, type Delivery, type Kind, type Listing, type Rates } from '../lib.ts'
import { Choice, Cover, FeeTable, Empty, Err, Icon, Loading } from '../ui.tsx'

/** Reduce la foto y de paso elimina sus metadatos (ubicación incluida). */
export async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new Error(`No pudimos abrir “${file.name}”. Usa una foto JPG o PNG.`) })
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('No pudimos procesar la foto')), 'image/jpeg', 0.82))
}
type Draft = { plan: string; delivery: Delivery; category: string; kind: Kind; platform: string; game_id: string | null; title: string; condition: string; completeness: string; description: string; wants: string; accepts_trade: boolean; accepts_money: boolean; price: number | null; photos: string[] }

const STEPS = ['Saca la foto', '¿Qué es?', '¿Cómo está?', 'Precio', 'Entrega']

export function Publish() {
  const { id } = useParams(), [params] = useSearchParams(), nav = useNavigate()
  const { platform, me } = useSession()
  const [d, set] = useState<Draft | null>(id ? null : {
    category: '', kind: ({ console: 'console', accessory: 'accessory' } as const)[params.get('tipo') as 'console'] ?? 'game', platform: params.get('consola') ?? '', game_id: params.get('juego'), title: params.get('titulo') ?? '',
    condition: '', completeness: '', description: '', wants: '', accepts_trade: true, accepts_money: true, price: null, plan: 'snake', delivery: 'vendedor', photos: [],
  })
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(0)
  useEffect(() => { if (id) api<Listing>(`/listings/${id}`).then(l => l.user_id === me!.id ? set({ ...l, category: l.kind === 'accessory' ? l.title.split(' · ')[0] : '', title: l.kind === 'game' ? l.title : l.title.split(' · ').slice(1).join(' · ') }) : setError('Esta publicación no es tuya'), e => setError(e.message)) }, [id])
  const rates = useApi<Rates>('/rates').data ?? DEFAULT_RATES
  // Cada paso queda en el historial: "atrás" (también el del teléfono) vuelve al paso anterior sin perder lo escrito.
  const loc = useLocation(), step: number = id ? 0 : loc.state?.step ?? 0
  useEffect(() => { window.scrollTo(0, 0); setError('') }, [step])
  if (!d) return error ? <Empty title={error}><Link className="btn" to="/">Volver</Link></Empty> : <Loading />
  const up = (x: Partial<Draft>) => set(c => ({ ...c!, ...x }))
  const p = d.platform ? platform(d.platform) : null
  const level = levelOf(rates, d.plan), pct = (n: number) => `${String(n).replace('.', ',')}%`
  const ready = !!p && (d.kind === 'console' || (d.kind === 'accessory' ? !!d.category : !!d.title))

  const addPhotos = async (files: FileList | null) => {
    const list = [...files ?? []].slice(0, 6 - d.photos.length); setError(''); setUploading(list.length)
    try { for (const f of list) { const { name } = await api('/uploads', 'POST', await shrink(f)); set(c => ({ ...c!, photos: [...c!.photos, name] })) } }
    catch (e) { setError((e as Error).message) }
    setUploading(0)
  }
  const show = (n: number) => !!id || step === n
  const missing = [
    '',
    ready ? '' : 'Elige qué vas a publicar',
    d.condition && d.completeness ? '' : 'Indica el estado y qué incluye',
    !d.accepts_trade && !d.accepts_money ? 'Elige qué aceptas' : d.price ? '' : 'Indica un precio de referencia: se usa para calcular la comisión',
  ]
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!id && step < STEPS.length - 1) return missing[step] ? setError(missing[step]) : nav(loc.pathname + loc.search, { state: { step: step + 1 } })
    // Si se recargó la página en un paso avanzado, se vuelve al primero que falte.
    const gap = missing.findIndex(Boolean)
    if (!id && gap >= 0) return setError(missing[gap])
    if (!d.condition || !d.completeness) return setError('Indica el estado y qué incluye')
    setBusy(true)
    try { const r = await api(id ? `/listings/${id}` : '/listings', id ? 'PUT' : 'POST', d); nav(`/p/${r.id}`, { replace: true }) }
    catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return <form className="form" onSubmit={submit}>
    <h1>{id ? 'Editar publicación' : STEPS[step]}</h1>
    {!id && <div className="progress" role="progressbar" aria-label="Avance" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>{STEPS.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>}
    {!id && step === 0 && <Link className="link" to="/guia">Consejos para publicar bien</Link>}
    <div className="wizard" key={step}>
    {show(0) && <>
      {!id && d.photos.length < 6 && <label className="shoot"><Icon n="camera" s={34} /><b>{uploading ? 'Subiendo…' : 'Sacar foto'}</b><small>O elige de tu galería más abajo</small><input type="file" accept="image/*" capture="environment" className="sr" disabled={!!uploading} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
      <fieldset><legend>Fotos</legend><div className="photos">
        {d.photos.map((n, i) => <div key={n} className="photo"><img src={net.photo(n)} alt={`Foto ${i + 1}`} /><button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => up({ photos: d.photos.filter(x => x !== n) })}><Icon n="x" s={16} /></button></div>)}
        {d.photos.length < 6 && <label className="photo add"><Icon n="camera" s={28} /><span>{uploading ? 'Subiendo…' : 'Agregar'}</span><input type="file" accept="image/*" multiple disabled={!!uploading} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
      </div><small className="muted">La primera es la que se ve en la lista. Hasta 6. Con buena luz se cambia más rápido.</small></fieldset>
    </>}
    {show(1) && <>
    <Choice label="¿Qué tienes?" value={d.kind} options={[['game', 'Un juego'], ['console', 'Una consola'], ['accessory', 'Un accesorio']]} onChange={kind => up({ kind, game_id: null, title: '', category: '', completeness: '' })} />

    {!p ? <><h2>{d.kind === 'console' ? '¿Qué consola?' : '¿De qué consola es?'}</h2><PlatformList onPick={x => { up({ platform: x.id, title: '', game_id: null }); window.scrollTo(0, 0) }} /></>
      : <div className="picked"><Cover l={{ platform: p.id, title: p.name, kind: 'console' }} /><span className="name"><b>{p.name}</b><small>Consola</small></span><button type="button" className="link" onClick={() => up({ platform: '', title: '', game_id: null })}>Cambiar</button></div>}

    {p && d.kind === 'game' && (d.title
      ? <div className="picked"><Cover l={{ platform: p.id, title: d.title, kind: 'game' }} /><span className="name"><b>{d.title}</b><small>Juego</small></span><button type="button" className="link" onClick={() => up({ title: '', game_id: null })}>Cambiar</button></div>
      : <><h2>¿Qué juego?</h2><GameList platform={p} custom={title => up({ title, game_id: null })} onPick={g => up({ title: g.title, game_id: g.id })} /></>)}
    {p && d.kind === 'accessory' && <><Choice label="Tipo de accesorio" value={d.category} options={ACCESSORIES.map(a => [a, a])} onChange={category => up({ category })} />
      {d.category && <label>Modelo o detalle (opcional)<input value={d.title} maxLength={60} onChange={e => up({ title: e.target.value })} placeholder="DualSense blanco, Joy-Con rojo…" /></label>}</>}
    {p && d.kind === 'console' && p.models.length > 0 && <Choice label="Modelo" value={d.title} options={p.models.map(m => [m, m])} onChange={title => up({ title })} />}

    </>}
    {show(2) && <>
      <Choice label="Estado" value={d.condition} options={Object.entries(CONDITION)} onChange={condition => up({ condition })} />
      <Choice label="Qué incluye" value={d.completeness} options={Object.entries(COMPLETE[d.kind])} onChange={completeness => up({ completeness })} />
    </>}
    {show(3) && <>
      <fieldset><legend>¿Qué aceptas?</legend>
        <label className="check"><input type="checkbox" checked={d.accepts_trade} onChange={e => up({ accepts_trade: e.target.checked })} />Cambio por juegos o consolas</label>
        <label className="check"><input type="checkbox" checked={d.accepts_money} onChange={e => up({ accepts_money: e.target.checked })} />Dinero</label></fieldset>
      <Money label={d.accepts_money ? 'Precio' : 'Precio de referencia (obligatorio)'} value={d.price} onChange={price => up({ price })} />
      {!d.accepts_money && <p className="muted small">No se muestra como precio de venta: solo se usa para calcular las comisiones.</p>}
      {d.accepts_money && <FeeTable amount={d.price ?? 0} rate={rates.sale + level.extra} />}
      {d.accepts_trade && <p className="muted small">Si lo intercambias, cada parte paga {pct(rates.swap)} del valor de lo que recibe.</p>}
    </>}
    {show(4) && <>
      <fieldset><legend>¿Quién se hace cargo de la entrega?</legend><div className="plans">{(Object.keys(DELIVERY) as Delivery[]).map(k =>
        <label key={k} className={d.delivery === k ? 'on' : ''}><input type="radio" name="delivery" checked={d.delivery === k} onChange={() => up({ delivery: k })} />
          <span><b>{DELIVERY[k].name}</b><small>{DELIVERY[k].own}</small></span></label>)}</div></fieldset>
      <fieldset><legend>Nivel de publicación</legend><div className="plans">{rates.levels.map(x =>
        <label key={x.id} className={d.plan === x.id ? 'on' : ''}><input type="radio" name="plan" checked={d.plan === x.id} onChange={() => up({ plan: x.id })} />
          <span><b>{x.name}</b><small>{levelDetail(x)}</small></span><em>{x.extra ? `${pct(rates.sale)} + ${pct(x.extra)}` : pct(rates.sale)}</em></label>)}</div>
        <small className="muted">{level.extra > 0 && 'Después de publicar no podrás bajar de nivel.'}</small></fieldset>
      <details open={!!id}><summary>Agregar detalles (opcional)</summary><div>
        <label>Descripción<textarea rows={3} maxLength={1500} value={d.description} onChange={e => up({ description: e.target.value })} placeholder="Rayones, edición, región, accesorios…" /></label>
        {d.accepts_trade && <label>¿Qué te gustaría recibir?<textarea rows={2} maxLength={500} value={d.wants} onChange={e => up({ wants: e.target.value })} placeholder="RPG de Switch, algún Zelda, un control de PS5…" /></label>}
      </div></details>
    </>}
    </div>
    <Err>{error}</Err>
    <div className="actions main">
      {!id && step > 0 && <button type="button" className="btn ghost" onClick={() => nav(-1)}>Atrás</button>}
      <button className="btn cta" disabled={busy || !!uploading}>{id ? 'Guardar cambios' : step === STEPS.length - 1 ? 'Publicar' : step === 0 && !d.photos.length ? 'Seguir sin foto' : 'Continuar'}</button>
    </div>
  </form>
}
export function Money({ label, value, onChange }: { label: string; value: number | null; onChange: (n: number | null) => void }) {
  return <label>{label}<span className="money"><i>$</i><input inputMode="numeric" value={value ? value.toLocaleString('es-CL') : ''} placeholder="0"
    onChange={e => { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 8)); onChange(n || null) }} /></span></label>
}
