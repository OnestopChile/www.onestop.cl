/** minúsculas, sin tildes ni signos; espacios simples */
export function normalize(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’`´]/g, '').replace(/&/g, ' and ').replace(/\+/g, ' plus ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

const ROMAN: Record<string, string> = Object.fromEntries(
  'ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi'.split(' ').map((r, i) => [r, String(i + 2)]))
const ALIAS: Record<string, string> = {
  gta: 'grand theft auto', cod: 'call of duty', botw: 'breath of the wild', totk: 'tears of the kingdom', nfs: 'need for speed',
  mgs: 'metal gear solid', gow: 'god of war', rdr: 'red dead redemption', dbz: 'dragon ball z', dmc: 'devil may cry',
  tlou: 'last of us', ff: 'final fantasy', re: 'resident evil', kof: 'king of fighters', ssb: 'super smash bros',
  tloz: 'legend of zelda', pes: 'pro evolution soccer', ac: 'assassins creed', dkc: 'donkey kong country', oot: 'ocarina of time',
}
const canon = (t: string, i: number) => (i > 0 && ROMAN[t]) || t

/** Texto que se indexa: numerales romanos como arábigos, sin "the" inicial. */
export const searchable = (title: string) =>
  normalize(title).replace(/^the /, '').split(' ').map(canon).join(' ')

/** Consulta FTS5: todas las palabras, como prefijo. null si no hay nada que buscar. */
export function ftsQuery(input: string): { match: string; exact: string } | null {
  const raw = normalize(input).replace(/^the (?=.)/, '').split(' ').filter(Boolean).slice(0, 12)
  const words = raw.flatMap(w => (raw.length > 1 || w.length > 2) && ALIAS[w] ? ALIAS[w].split(' ') : [w])
  if (!words.length) return null
  const match = words.map((w, i) => {
    const c = canon(w, i)
    return c === w ? `"${w}"*` : `("${c}"* OR "${w}"*)`
  }).join(' AND ')
  return { match, exact: words.map(canon).join(' ') }
}
