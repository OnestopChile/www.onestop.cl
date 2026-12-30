import { useContext, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { TourCtx } from '../lib.ts'
import { Icon } from '../ui.tsx'

type Card = { icon: Parameters<typeof Icon>[0]['n']; title: string; tips: string[]; to?: [string, string] }
const CARDS: Card[] = [
  { icon: 'camera', title: 'La foto manda', tips: ['Usa luz natural y un fondo liso.', 'La primera foto es la que se ve en la lista: que sea la carátula o la consola entera.', 'Suma el disco o cartucho, la caja y el manual. Muestra los rayones.'], to: ['/publicar', 'Publicar ahora'] },
  { icon: 'check', title: 'Describe con la verdad', tips: ['Marca bien el estado y qué incluye.', 'En los detalles anota edición, región y si guarda partidas.', 'Quien recibe lo que esperaba te califica mejor.'] },
  { icon: 'swap', title: 'Precio que se mueve', tips: ['Mira lo que piden otras personas por lo mismo antes de poner el tuyo.', 'Aceptar cambio y dinero te trae más ofertas.', 'En “¿Qué te gustaría recibir?” di qué buscas.'] },
  { icon: 'search', title: 'Que te encuentren', tips: ['Elige el juego del catálogo, así calza con las listas de deseos.', 'Los niveles de publicación pagados aparecen en los carruseles del inicio.', 'Con Premium, al publicar avisas a quienes lo tienen en su lista.'], to: ['/premium', 'Ver Premium'] },
  { icon: 'heart', title: 'Tu lista trabaja por ti', tips: ['Anota juegos, consolas y accesorios que buscas.', 'Usa “★ Difíciles” para lo exclusivo.', 'En “Para ti” ves quién tiene lo tuyo y quién busca lo que ofreces.'], to: ['/lista', 'Armar mi lista'] },
  { icon: 'shelf', title: 'Negocia bien', tips: ['Mira la balanza: muestra si el cambio es parejo.', 'Usa “Pedir más” para sumar otro juego o dinero.', 'Responde pronto y deja todo conversado en el trato.'], to: ['/tratos', 'Mis tratos'] },
  { icon: 'user', title: 'Cuídate', tips: ['Paga solo dentro de la app: así el dinero queda retenido.', 'Fotografía el paquete antes de enviarlo y guarda el comprobante.', 'Marca “Lo recibí” solo cuando lo tengas en la mano. Tienes 3 días hábiles para reclamar.'], to: ['/respaldo', 'Cómo te respaldamos'] },
]

export function GuidePage() {
  const ref = useRef<HTMLDivElement>(null), [n, setN] = useState(0), tour = useContext(TourCtx)
  const go = (i: number) => ref.current?.scrollTo({ left: i * ref.current.clientWidth, behavior: 'smooth' })
  return <div className="guide">
    <h1>Sácale el máximo</h1>
    <div className="track" ref={ref} onScroll={e => setN(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
      {CARDS.map((c, i) => <section key={c.title} className="card" aria-label={`Consejo ${i + 1} de ${CARDS.length}`}>
        <span className="badge-icon"><Icon n={c.icon} s={34} /></span>
        <h2>{c.title}</h2><ul>{c.tips.map(t => <li key={t}>{t}</li>)}</ul>
        {c.to && <Link className="link" to={c.to[0]} tabIndex={i === n ? 0 : -1}>{c.to[1]}</Link>}
      </section>)}</div>
    <div className="dots">{CARDS.map((c, i) => <button key={c.title} aria-label={`Ver: ${c.title}`} aria-current={i === n} onClick={() => go(i)} />)}</div>
    <div className="actions main">{n > 0 && <button className="btn ghost" onClick={() => go(n - 1)}>Atrás</button>}
      {n < CARDS.length - 1 ? <button className="btn cta" onClick={() => go(n + 1)}>Siguiente</button> : <Link className="btn cta" to="/publicar">Publicar mi primer juego</Link>}</div>
    <button className="link" onClick={tour}>Repetir el tutorial de inicio</button>
  </div>
}
