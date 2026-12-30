import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { attach, type Db } from './store.ts'
import { searchable } from './text.ts'

export function openDb(path: string, catalogPath: string): Db {
  if (path !== ':memory:') mkdirSync(path.replace(/[^/]*$/, '') || '.', { recursive: true })
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  const db = attach(raw)
  loadCatalog(db, catalogPath)
  return db
}

/** Carga el catálogo si el archivo cambió. Nunca borra juegos: puede haber publicaciones que los usan. */
function loadCatalog(db: Db, path: string) {
  const gz = readFileSync(path)
  const version = '1:' + createHash('sha256').update(gz).digest('hex')
  if (db.get('SELECT value FROM meta WHERE key = ?', 'catalog')?.value === version) return
  const text = path.endsWith('.gz') ? gunzipSync(gz).toString('utf8') : gz.toString('utf8')
  db.tx(() => {
    const up = db.raw.prepare(`INSERT INTO games (id, platform, title, norm, year, pop) VALUES (?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, norm = excluded.norm, year = excluded.year, pop = excluded.pop`)
    for (const line of text.split('\n')) {
      const [id, platform, title, year, pop] = line.split('\t')
      if (title) up.run(id, platform, title, searchable(title), year ? +year : null, +pop)
    }
    db.raw.exec(`INSERT INTO games_fts(games_fts) VALUES ('rebuild')`)
    db.run('INSERT OR REPLACE INTO meta VALUES (?, ?)', 'catalog', version)
  })
}
