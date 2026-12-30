// Los tres pasos de un trato aceptado: pago retenido, entrega y conformidad.
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { DELIVERY, RELEASE_DAYS, api, clp, net, type Trade } from '../lib.ts'
import { Backing, Icon, MoneySummary, PackagePhotos, ask } from '../ui.tsx'
import { shrink } from './Publish.tsx'
import { METHODS, type Method } from '../../../server/delivery.ts'

type Act = (path: string, body?: object) => Promise<boolean>
const Step = ({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) =>
  <li className={done ? 'done' : ''}><span className="num">{done ? <Icon n="check" s={16} /> : n}</span><div><h3>{title}</h3>{children}</div></li>

export function Deal({ t, me, act, busy }: { t: Trade; me: number; act: Act; busy: boolean }) {
  const p = t.proposals.at(-1)!, name = t.other.name, money = t.money, meetOnly = t.my_delivery === 'persona'
  const iSend = p.items.some(i => i.user_id === me), theySend = p.items.some(i => i.user_id !== me)
  const mine = t.shipments.find(s => s.user_id === me), theirs = t.shipments.find(s => s.user_id !== me)
  const [method, setMethod] = useState<Method>('persona'), [tracking, setTracking] = useState(''), [address, setAddress] = useState(t.my_address)
  const [photos, setPhotos] = useState<string[]>([]), [uploading, setUploading] = useState(false), [photoError, setPhotoError] = useState('')
  const addPhotos = async (files: FileList | null) => {
    setUploading(true); setPhotoError('')
    try { for (const f of [...files ?? []].slice(0, 4 - photos.length)) { const { name } = await api('/uploads', 'POST', await shrink(f)); setPhotos(list => [...list, name]) } }
    catch (e) { setPhotoError((e as Error).message) }
    setUploading(false)
  }
  const paid = t.all_paid, delivered = (!iSend || !!mine) && (!theySend || !!theirs), m = METHODS[method]
  let n = 0
  const addProof = async (file?: File) => {
    if (!file) return
    setUploading(true); setPhotoError('')
    try { const { name } = await api('/uploads', 'POST', await shrink(file)); await act('delivered', { proof: name }) } catch (e) { setPhotoError((e as Error).message) }
    setUploading(false)
  }
  const submit = (e: FormEvent, path: string, body: object) => { e.preventDefault(); act(path, body) }
  const shipment = (s: NonNullable<typeof mine>) => { const x = METHODS[s.method as Method]; return <>{x.name}
    {x.courier && <><PackagePhotos photos={s.photos.map((file, i) => ({ file, label: `Foto ${i + 1} del paquete` }))} />{s.method === 'uber' ? <a href={s.tracking} target="_blank" rel="noopener noreferrer">Seguir el envío</a> : <>Seguimiento <b className="code">{s.tracking}</b> · <a href={x.url} target="_blank" rel="noopener noreferrer">Ir a {x.name}</a></>}</>}</> }
  return <section className="deal-steps">
    {t.other.phone && <p className="contact">Teléfono de {name}: <a href={`tel:${t.other.phone}`}>{t.other.phone}</a></p>}
    {t.dispute && <div className="note warnbox"><b>Trato en revisión</b><p>{t.dispute.mine ? 'Informaste' : `${name} informó`}: {t.dispute.reason}</p><p className="muted small">El dinero sigue retenido hasta que se resuelva.</p>
      {t.dispute.mine && <button className="btn ghost" disabled={busy} onClick={() => act('solved')}>Ya lo solucionamos</button>}</div>}
    <ol className="steps-list">
      {(p.cash > 0 || money.pay > 0 || !paid) && <Step n={++n} title={p.cash ? 'Pago' : money.deposit ? 'Garantía y comisión' : 'Comisión'} done={paid}>
        <MoneySummary m={money} />
        {money.status === 'due' && <Backing />}
        {money.status === 'due' ? <button className="btn cta" disabled={busy || !!t.dispute} onClick={async () => { if (await ask(t.test_payments ? `Pago de prueba de ${clp(money.pay)}: no se mueve dinero real.` : `¿Pagar ${clp(money.pay)}?`, 'Pagar')) act('pay') }}>Pagar {clp(money.pay)}</button>
          : money.pay > 0 && <p><Icon n="lock" s={15} /> Tu pago quedó retenido por Gmz4All.</p>}
        {!paid && money.status !== 'due' && <p>Esperando el pago de {name}. No entregues nada todavía.</p>}
        {paid && p.cash > 0 && <p className="muted small">El dinero se libera cuando los dos den conformidad y Gmz4All lo revise.</p>}
        {money.deposit > 0 && <p className="muted small">{money.status === 'released' ? 'Tu garantía fue devuelta.' : 'La garantía se te devuelve al completar el trato. Si no cumples, la pierdes y tu cuenta se da de baja.'}</p>}
        {t.test_payments && <p className="muted small">Modo de prueba: no se mueve dinero real.</p>}</Step>}
      <Step n={++n} title="Entrega" done={delivered}>
        {theySend && <form className="mini-form" onSubmit={e => submit(e, 'address', { address })}>
          <label>Tu dirección (solo si te lo envían)<input value={address} onChange={e => setAddress(e.target.value)} maxLength={200} placeholder="Calle, número, depto, comuna" /></label>
          <button className="btn ghost" disabled={busy || address.trim().length < 8 || address === t.my_address}>{t.my_address ? 'Actualizar' : 'Guardar'}</button></form>}
        {iSend && (mine ? <><p><b>Lo tuyo:</b> {shipment(mine)}</p>
          {METHODS[mine.method as Method].courier && !mine.received_at && (mine.proof ? <p className="small">Comprobante enviado. Le avisamos a {name} por correo y WhatsApp; falta su respuesta.</p>
            : <><label className="btn ghost">{uploading ? 'Subiendo…' : 'Ya llegó: subir comprobante'}<input type="file" accept="image/*" className="sr" disabled={uploading || !!t.dispute} onChange={e => { addProof(e.target.files?.[0]); e.target.value = '' }} /></label>
              <p className="muted small">Una foto o captura donde el courier lo muestre como entregado.</p>{photoError && <p className="error" role="alert">{photoError}</p>}</>)}</> : !paid ? <p className="muted">Podrás entregar cuando los pagos estén retenidos.</p> : <form className="mini-form" onSubmit={e => submit(e, 'ship', { method, tracking, photos })}>
          {t.their_address && m.courier && <p><b>Enviar a:</b> {t.their_address}</p>}
          <p className="small">{DELIVERY[t.my_delivery!].own}</p>
          <label data-tour="entrega">¿Cómo entregas lo tuyo?<select value={method} onChange={e => { setMethod(e.target.value as Method); setTracking('') }}>{Object.entries(METHODS).filter(([, x]) => !meetOnly || !x.courier).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select></label>
          <p className="muted small">{m.help} {m.url && <a href={m.url} target="_blank" rel="noopener noreferrer">Abrir {m.name}</a>}</p>
          {m.courier && !t.their_address && <p className="warn small">Falta que {name} indique su dirección.</p>}
          {m.courier && <fieldset><legend>Fotos antes de enviar</legend><div className="photos">
            {photos.map((n, i) => <div key={n} className="photo"><img src={net.photo(n)} alt={`Foto ${i + 1} del paquete`} /><button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => setPhotos(photos.filter(x => x !== n))}><Icon n="x" s={16} /></button></div>)}
            {photos.length < 4 && <label className="photo add"><Icon n="camera" s={28} /><span>{uploading ? 'Subiendo…' : 'Agregar'}</span><input type="file" accept="image/*" multiple disabled={uploading} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
          </div><small className="muted">Una del contenido y otra del paquete cerrado (hasta 4). Que no se vean datos de otras personas.</small>{photoError && <p className="error" role="alert">{photoError}</p>}</fieldset>}
          {m.courier && <label>{method === 'uber' ? 'Enlace de seguimiento' : 'Número de seguimiento'}<input value={tracking} onChange={e => setTracking(e.target.value)} maxLength={300} inputMode={method === 'uber' ? 'url' : 'text'} /></label>}
          <button className="btn" disabled={busy || !!t.dispute || (m.courier && (!t.their_address || tracking.trim().length < 4 || photos.length < 2))}>{m.courier ? 'Ya lo envié' : 'Elegir entrega en persona'}</button></form>)}
        {theySend && !theirs && <p className="small">{name} {DELIVERY[t.their_delivery!].other}</p>}
        {theySend && <p><b>De {name}:</b> {theirs ? shipment(theirs) : 'todavía no registra su entrega.'}</p>}
        {theySend && theirs && (theirs.received_at ? <p><Icon n="check" s={15} /> Marcaste que lo recibiste.</p>
          : <>{theirs.proof && <><p><b>¿Recibiste tu paquete?</b> {name} subió este comprobante:</p><PackagePhotos photos={[{ file: theirs.proof, label: 'Comprobante de entrega' }]} /></>}
            <div className="actions"><button className="btn" disabled={busy || !!t.dispute} onClick={async () => { if (await ask(`¿Ya tienes en tus manos lo que te envió ${name}? Tendrás ${RELEASE_DAYS} días hábiles para informar un problema.`, 'Sí, lo recibí')) act('received') }}>Lo recibí</button>
              {theirs.proof && !t.dispute && <button className="btn ghost" disabled={busy} onClick={async () => { if (await ask('¿Confirmas que no te ha llegado? El dinero queda retenido mientras se revisa.', 'No me ha llegado')) act('dispute', { reason: 'El comprobante dice entregado, pero no me ha llegado.' }) }}>No me ha llegado</button>}</div></>)}
        {iSend && mine?.received_at && <p className="small">{name} marcó que recibió lo tuyo.</p>}
      </Step>
      <Step n={++n} title="Conformidad" done={t.i_done && t.they_done}>
        <p className="muted small">{t.release_at ? `Si nadie informa un problema, se cierra solo el ${new Date(t.release_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}${p.cash ? ' y el pago pasa a revisión' : ''}.` : `Desde que se marque “Lo recibí” habrá ${RELEASE_DAYS} días hábiles para informar un problema; después se cierra solo.`}</p>
        {t.i_done ? <p>Diste tu conformidad. Falta la de {name}.</p> : <>
          {t.they_done && <p>{name} ya dio su conformidad.</p>}
          <button className="btn cta" disabled={busy || !paid || !delivered || !!t.dispute} onClick={async () => { if (await ask(p.cash ? 'Confirma solo si recibiste todo y está bien. Con ambas conformidades, el pago pasa a revisión y se libera.' : 'Confirma solo si recibiste todo y está bien.', 'Estoy conforme')) act('complete') }}>Estoy conforme</button></>}
      </Step>
    </ol>
    <Link className="btn ghost" to={`/ayuda?tema=envios&trato=${t.id}`}>Tengo un problema con este trato</Link>
    <Freight t={t} act={act} busy={busy} />
    {!t.dispute && !t.i_done && !t.they_done && !t.shipments.some(s => s.method !== 'persona') && <button className="link" disabled={busy} onClick={async () => { if (await ask('¿Cancelar el trato? Si hay un pago retenido, se devolverá cuando Gmz4All lo apruebe.', 'Cancelar trato')) act('close') }}>Cancelar trato</button>}
  </section>
}

/** Envío gratis de Premium: se devuelve lo pagado al courier, con boleta, cuando el paquete ya llegó. */
export function Freight({ t, act, busy }: { t: Trade; act: (a: string, b?: object) => unknown; busy: boolean }) {
  const [amount, setAmount] = useState(''), [file, setFile] = useState<File | null>(null), [error, setError] = useState(''), [sending, setSending] = useState(false)
  const f = t.freight
  if (f.request) return <p className="note">{f.request.status === 'pagado' ? `Aprobamos tu reembolso de envío: ${clp(f.request.amount)}.` : f.request.status === 'rechazado' ? 'No aprobamos tu reembolso de envío.' : `Tu reembolso de envío de ${clp(f.request.amount)} está en revisión.`}</p>
  if (!f.can) return null
  const send = async (e: FormEvent) => {
    e.preventDefault(); setSending(true); setError('')
    try { const { name } = await api('/uploads', 'POST', await shrink(file!)); await act('freight', { amount: Number(amount), receipt: name }) } catch (err) { setError((err as Error).message) }
    setSending(false)
  }
  return <details><summary>Envío gratis Premium</summary><form className="form" onSubmit={send}>
    <p className="muted small">Te devolvemos hasta {clp(f.cap)}. Te quedan {f.left} este mes.</p>
    <label>¿Cuánto pagaste por el envío?<input inputMode="numeric" required value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
    <label>Foto de la boleta<input type="file" accept="image/*" required onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn" disabled={busy || sending || !file || !amount}>Pedir reembolso</button>
  </form></details>
}
