import type { ReactNode } from 'react'

// Ilustraciones propias para lo que aún no tiene foto: siempre la misma para cada juego, distinta entre juegos.
const PALETTES = [['#1d2b64', '#f2784b', '#ffd9a0'], ['#10403b', '#3fb68b', '#f4e9b8'], ['#40155e', '#e0529c', '#ffd1e3'], ['#7a1f1f', '#f2a03d', '#ffe9c2'], ['#0d3b66', '#3f9fd8', '#e6f4ff'], ['#26282f', '#8a93a6', '#ffd400'], ['#513112', '#d98b3a', '#fff0d6'], ['#2b3a14', '#93b83c', '#f7f7d0']]
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0 }

export function GameArt({ title }: { title: string }) {
  const h = hash(title), [a, b, c] = PALETTES[h % 8], n = (i: number, max: number) => (h >>> (i * 3)) % max
  const x = 24 + n(1, 5) * 8
  const scenes: (() => ReactNode)[] = [
    () => <><circle cx={x} cy="34" r="13" fill={c} /><path d={`M-4 80 L${14 + n(2, 6)} ${40 + n(3, 8)} L34 80Z`} fill={b} /><path d={`M18 80 L${48 - n(4, 6)} ${34 + n(5, 10)} L84 80Z`} fill={b} opacity=".72" /><path d="M-4 80V70Q32 60 84 72V80Z" fill="#000" opacity=".28" /></>,
    () => <><circle cx="40" cy="42" r="17" fill={b} /><path d="M23 42a17 17 0 0 0 34 0Z" fill="#000" opacity=".18" /><ellipse cx="40" cy="42" rx="29" ry="7" fill="none" stroke={c} strokeWidth="3" transform={`rotate(${-28 + n(2, 6) * 8} 40 42)`} />{[0, 1, 2, 3, 4, 5].map(i => <circle key={i} cx={(n(i, 7) * 12 + i * 13) % 78} cy={(n(i + 1, 7) * 5 + i * 17) % 78} r="1.2" fill={c} />)}</>,
    () => <><circle cx={x} cy="28" r="10" fill={c} />{[0, 1, 2, 3, 4, 5].map(i => { const t = 34 + (n(i, 7) * 5 + i * 9) % 28; return <g key={i}><rect x={i * 14 - 2} y={t} width="12" height="60" fill={b} opacity={i % 2 ? 1 : .7} /><path d={`M${i * 14 + 1} ${t + 6}h2m3 0h2M${i * 14 + 1} ${t + 13}h2m3 0h2`} stroke={c} strokeWidth="2" /></g> })}</>,
    () => <><circle cx={x} cy="26" r="11" fill={c} />{[0, 1, 2, 3].map(i => <path key={i} d={`M-10 ${42 + i * 10} q10 -${8 + n(i, 4)} 20 0 t20 0 t20 0 t20 0 t20 0 V90 H-10Z`} fill={i % 2 ? a : b} opacity={i % 2 ? .55 : .9 - i * .1} transform={`translate(${-n(i, 6) * 3} 0)`} />)}</>,
    () => <>{Array.from({ length: 12 }, (_, i) => <path key={i} d="M40 40 L35 -40 L45 -40Z" fill={b} opacity=".8" transform={`rotate(${i * 30 + n(2, 6) * 5} 40 40)`} />)}<path d="M40 22 L45.500 34 58 35 48.500 43.500 51.500 56 40 49 28.500 56 31.500 43.500 22 35 34.500 34Z" fill={c} /></>,
    () => <><rect x="8" y="8" width="64" height="64" rx="10" fill={b} opacity=".28" />{Array.from({ length: 28 }, (_, i) => { const r = Math.floor(i / 4), q = i % 4; return (hash(title + i) % 5 < 3 || (r === 3 && q > 1)) && <path key={i} d={`M${19 + q * 6} ${19 + r * 6}h6v6h-6zM${55 - q * 6} ${19 + r * 6}h6v6h-6z`} fill={r < 2 ? c : b} /> })}</>,
  ]
  return <svg viewBox="0 0 80 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="-80" y="-80" width="240" height="240" fill={a} />{scenes[(h >>> 7) % scenes.length]()}</svg>
}

/** Silueta de la consola según su tipo y época. */
export function ConsoleArt({ color, type, year }: { color: string; type: string; year: number }) {
  const body = '#f4f5f7', dark = '#1b1d23', mid = '#c9ccd3'
  const shape = type === 'híbrida' ? <><rect x="10" y="25" width="60" height="30" rx="6" fill={dark} /><path d="M16 25h6v30h-6a6 6 0 0 1-6-6V31a6 6 0 0 1 6-6Z" fill={body} /><path d="M58 25h6a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6h-6Z" fill={body} /><rect x="25" y="29" width="30" height="22" rx="1.500" fill="#fff" opacity=".22" /><circle cx="16" cy="34" r="3" fill={dark} /><circle cx="64" cy="45" r="3" fill={dark} /></>
    : type === 'portátil' && year < 2001 ? <><rect x="23" y="12" width="34" height="56" rx="5" fill={body} /><rect x="28" y="17" width="24" height="21" rx="2" fill={dark} /><rect x="32" y="20" width="16" height="15" fill="#a9bf6a" /><path d="M31 46h3v-3h4v3h3v4h-3v3h-4v-3h-3z" fill={dark} /><circle cx="51" cy="45" r="2.800" fill={color} stroke={dark} /><circle cx="45.500" cy="50" r="2.800" fill={color} stroke={dark} /></>
    : type === 'portátil' ? <><rect x="8" y="25" width="64" height="30" rx="13" fill={body} /><rect x="23" y="29" width="34" height="22" rx="2" fill={dark} /><path d="M13 38h2.500v-2.500h3V38H21v3h-2.500v2.500h-3V41H13z" fill={dark} /><circle cx="64" cy="36" r="2.300" fill={dark} /><circle cx="64" cy="43" r="2.300" fill={dark} /></>
    : type === 'computador' ? <><rect x="20" y="14" width="40" height="30" rx="3" fill={body} /><rect x="24" y="18" width="32" height="22" rx="1.500" fill={dark} /><path d="M28 24h8M28 29h14" stroke="#8fe0a8" strokeWidth="2" /><path d="M14 50h52l4 14H10Z" fill={body} /><path d="M18 54h44M17 59h46" stroke={mid} strokeWidth="2.500" strokeDasharray="4 2" /></>
    : <><rect x="12" y="20" width="56" height="19" rx="4" fill={body} /><rect x="19" y="26" width="28" height="3" rx="1.500" fill={dark} /><circle cx="60" cy="29" r="3" fill={color} stroke={dark} /><path d="M12 35h56" stroke={mid} strokeWidth="1.500" /><path d="M40 39v7" stroke={body} strokeWidth="2" /><path d="M30 46h20a9 9 0 0 1 8.700 11l-1 4.500a3.600 3.600 0 0 1-6.300 1.200L47 58H33l-4.400 4.700a3.600 3.600 0 0 1-6.300-1.200l-1-4.500A9 9 0 0 1 30 46Z" fill={body} /><path d="M30 50v5M27.500 52.500h5" stroke={dark} strokeWidth="2" /><circle cx="48" cy="52.500" r="1.700" fill={dark} /><circle cx="52.500" cy="52.500" r="1.700" fill={dark} /></>
  return <svg viewBox="0 0 80 80" aria-hidden="true"><rect x="-80" y="-80" width="240" height="240" fill={color} /><circle cx="40" cy="40" r="34" fill="#fff" opacity=".12" />{shape}</svg>
}

export function AccessoryArt({ color, title }: { color: string; title: string }) {
  const body = '#f4f5f7', dark = '#1b1d23'
  const shape = title.startsWith('Control') ? <><path d="M22 27h36a13 13 0 0 1 12.500 16l-1.500 7a5.200 5.200 0 0 1-9 1.800L53 44H27l-7 7.800a5.200 5.200 0 0 1-9-1.800L9.500 43A13 13 0 0 1 22 27Z" fill={body} /><path d="M20 36h3v-3h3v3h3v3h-3v3h-3v-3h-3z" fill={dark} /><circle cx="56" cy="35" r="2.500" fill={dark} /><circle cx="61" cy="40" r="2.500" fill={dark} /></>
    : title.startsWith('Audífonos') ? <><path d="M18 48v-6a22 22 0 0 1 44 0v6" fill="none" stroke={body} strokeWidth="6" strokeLinecap="round" /><rect x="13" y="42" width="13" height="22" rx="6" fill={body} /><rect x="54" y="42" width="13" height="22" rx="6" fill={body} /></>
    : title.startsWith('Memoria') ? <><path d="M24 16h24l8 9v39H24Z" fill={body} /><path d="M30 18v9m6-9v9m6-9v9" stroke={dark} strokeWidth="2.500" /><rect x="30" y="38" width="20" height="18" rx="2" fill={color} /></>
    : title.startsWith('Volante') ? <><circle cx="40" cy="40" r="25" fill="none" stroke={body} strokeWidth="7" /><circle cx="40" cy="40" r="7" fill={body} /><path d="M16 40h48M40 46v18" stroke={body} strokeWidth="5" /></>
    : <><path d="M28 14v12m10-12v12" stroke={body} strokeWidth="5" strokeLinecap="round" /><rect x="22" y="25" width="22" height="18" rx="5" fill={body} /><path d="M33 43v8a10 10 0 0 0 10 10h4a9 9 0 0 0 9-9V30" fill="none" stroke={body} strokeWidth="4" strokeLinecap="round" /></>
  return <svg viewBox="0 0 80 80" aria-hidden="true"><rect x="-80" y="-80" width="240" height="240" fill={color} /><circle cx="40" cy="40" r="34" fill="#000" opacity=".18" />{shape}</svg>
}
