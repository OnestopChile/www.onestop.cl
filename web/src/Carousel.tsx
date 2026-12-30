import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { levelOf, type Listing, type Rates } from './lib.ts'
import { Cover, Price } from './ui.tsx'

/** Reparte las apariciones de cada publicación según su nivel, sin ponerlas seguidas cuando se puede. */
function rotation(list: Listing[], rates: Rates) {
  const pool = list.map(l => ({ l, weight: Math.max(levelOf(rates, l.plan).turns, l.premium ? 1 : 0), current: 0 })).filter(x => x.weight)
  const total = pool.reduce((n, x) => n + x.weight, 0)
  return Array.from({ length: Math.min(total, 12) }, () => {
    let best = pool[0]
    for (const x of pool) { x.current += x.weight; if (x.current > best.current) best = x }
    best.current -= total
    return best.l
  })
}

export function Carousel({ title, list, rates }: { title: string; list: Listing[]; rates: Rates }) {
  const loc = useLocation(), ref = useRef<HTMLUListElement>(null), held = useRef(false)
  const slides = rotation(list, rates).filter((l, i, all) => l.id !== all[i - 1]?.id)
  // Avanza solo; se detiene mientras la persona lo toca o lo recorre con el teclado.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => {
      const el = ref.current
      if (!el || held.current || document.hidden) return
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
      el.scrollTo({ left: end ? 0 : el.scrollLeft + el.firstElementChild!.clientWidth + 10, behavior: 'smooth' })
    }, 3500)
    return () => clearInterval(t)
  }, [])
  if (!slides.length) return null
  const hold = (v: boolean) => () => { held.current = v }
  const seen = new Set<number>()
  return <section className="ads" aria-label={title}><h2>{title}</h2>
    <ul ref={ref} onPointerEnter={hold(true)} onPointerLeave={hold(false)} onPointerDown={hold(true)} onPointerCancel={hold(false)} onFocus={hold(true)} onBlur={hold(false)}>{slides.map((l, i) => {
      const repeat = seen.has(l.id), level = levelOf(rates, l.plan); seen.add(l.id)
      return <li key={i} aria-hidden={repeat || undefined} className={level.turns > 1 ? 'premium' : ''}><Link to={`/p/${l.id}`} state={{ bg: loc }} tabIndex={repeat ? -1 : undefined}>
        <Cover l={l} /><span><b>{l.title}</b><small>{l.price && l.accepts_money ? <Price n={l.price} /> : 'Cambio'}</small></span>{level.turns > 1 ? <i>{level.name}</i> : l.premium && <i>Premium</i>}</Link></li> })}</ul></section>
}
