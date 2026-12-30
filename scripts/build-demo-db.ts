// Catálogo ya indexado para la demo, así el teléfono no tiene que construirlo.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { openDb } from '../server/db.ts'

const out = process.argv[2] ?? 'dist-app/catalogo.bin', tmp = '.cache/demo.db'
mkdirSync('.cache', { recursive: true }); rmSync(tmp, { force: true })
const db = openDb(tmp, 'data/catalog.tsv.gz')
db.raw.exec(`INSERT INTO games_fts(games_fts) VALUES ('optimize'); PRAGMA journal_mode = DELETE; VACUUM`)
writeFileSync(out, gzipSync(readFileSync(tmp), { level: 9 }))
rmSync(tmp)
