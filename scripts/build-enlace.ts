// Junta la demo en una sola página sin archivos externos: dist-enlace/index.html
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { openDb } from '../server/db.ts'
import { seedDemo } from '../server/demo-data.ts'
import { platforms } from '../server/platforms.ts'

const out = 'dist-enlace', assets = readdirSync(`${out}/assets`)
const asset = (end: string) => readFileSync(`${out}/assets/${assets.find(f => f.startsWith(end.split('*')[0]) && f.endsWith(end.split('*')[1]))}`)
const index = new Map(platforms.map((p, i) => [p.id, i.toString(36)]))
// Una línea por juego: consola, año, popularidad y título. Primero van los de los datos de ejemplo y los más conocidos de cada consola, que se cargan antes.
const db = openDb(':memory:', 'data/catalog.tsv.gz')
seedDemo(db, 'demo')
const first = new Set(db.all('SELECT game_id AS id FROM listings UNION SELECT game_id FROM wishes').map(r => r.id))
const seen = new Map<string, number>()
const catalog = gunzipSync(readFileSync('data/catalog.tsv.gz')).toString().trim().split('\n').map(l => l.split('\t')).filter(r => r[2] && index.has(r[1]))
  .sort((a, b) => +b[4] - +a[4]).map(r => { const n = seen.get(r[1]) ?? 0; seen.set(r[1], n + 1); return { r, n: first.has(r[0]) ? -1 : n } })
  .sort((a, b) => a.n - b.n).map(({ r: [, p, title, year, pop] }) => `${index.get(p)}\t${year}\t${pop}\t${title}`).join('\n')
const parts: Record<string, string> = {
  'datos-estilo': asset('index-*.css').toString(), 'datos-app': asset('index-*.js').toString(),
  'datos-motor': asset('sqlite3-*.wasm').toString('base64'), 'datos-catalogo': catalog,
}
const data = Object.entries(parts).map(([id, text]) => {
  if (id === 'datos-app') text = text.replace(/<(?=\/script|!--|script)/gi, '\\x3C')
  if (/<\/script|<!--/i.test(text)) throw new Error(`${id} rompería la página`)
  return `<script type="text/plain" id="${id}">${text}</script>`
}).join('\n')
const html = readFileSync('web/prueba.html', 'utf8').replace('<!-- DATOS -->', () => data)
rmSync(out, { recursive: true })
await import('node:fs').then(fs => fs.mkdirSync(out))
writeFileSync(`${out}/index.html`, html)
