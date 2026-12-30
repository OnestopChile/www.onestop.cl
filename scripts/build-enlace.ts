// Arma el ambiente de prueba: la demo pasa a ser app.html y la portada son los dos teléfonos.
import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const out = 'dist-enlace'
renameSync(`${out}/index.html`, `${out}/app.html`)
writeFileSync(`${out}/app.html`, readFileSync(`${out}/app.html`, 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, ''))
const font = readdirSync(`${out}/assets`).find(f => f.startsWith('archivo-latin-wdth'))!
writeFileSync(`${out}/index.html`, readFileSync('web/prueba.html', 'utf8').replace('FUENTE', `assets/${font}`))
writeFileSync(`${out}/catalogo.csv`, gunzipSync(readFileSync('data/catalog.tsv.gz')))
for (const f of ['manifest.webmanifest', 'icon-512.png']) rmSync(`${out}/${f}`, { force: true })
