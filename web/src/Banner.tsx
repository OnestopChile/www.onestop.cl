import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from './lib.ts'
import { SLIDES, imageUrl } from './look.ts'

/** Banner del inicio: pasa solo, se puede deslizar y se detiene mientras se toca. */
export function Banner() {
  const slides = useSession().look.slides ?? SLIDES
  const ref = useRef<HTMLDivElement>(null), held = useRef(false), [on, setOn] = useState(0)
  const go = (i: number) => ref.current?.scrollTo({ left: i * ref.current.clientWidth, behavior: 'smooth' })
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => { const el = ref.current; if (el && !held.current && !document.hidden) go((Math.round(el.scrollLeft / el.clientWidth) + 1) % slides.length) }, 5000)
    return () => clearInterval(t)
  }, [slides.length])
  const hold = (v: boolean) => () => { held.current = v }
  return <section className="banner" aria-roledescription="carrusel" aria-label="Novedades de Gms4All">
    <div className="track" ref={ref} onScroll={e => setOn(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      onPointerEnter={hold(true)} onPointerLeave={hold(false)} onPointerDown={hold(true)} onPointerUp={hold(false)} onPointerCancel={hold(false)} onFocus={hold(true)} onBlur={hold(false)}>
      {slides.map((s, i) => {
        const url = imageUrl(s.image), body = <>{url && <img src={url} alt="" />}<span><b>{s.title}</b>{s.text && <small>{s.text}</small>}</span></>
        const p = { className: i === on ? 'hero on' : 'hero', tabIndex: i === on ? 0 : -1 }
        return s.link.startsWith('https://') ? <a key={i} {...p} href={s.link} target="_blank" rel="noopener noreferrer">{body}</a>
          : s.link ? <Link key={i} {...p} to={s.link}>{body}</Link> : <div key={i} className={p.className}>{body}</div>
      })}</div>
    {slides.length > 1 && <div className="dots">{slides.map((s, i) => <button key={i} aria-label={`Ver: ${s.title}`} aria-current={i === on} onClick={() => go(i)} />)}</div>}
  </section>
}
