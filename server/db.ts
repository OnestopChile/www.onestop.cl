import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { searchable } from './text.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS games (
  rowid INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, platform TEXT NOT NULL, title TEXT NOT NULL,
  norm TEXT NOT NULL, year INTEGER, pop INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS games_platform ON games(platform, pop DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS games_fts USING fts5(norm, content='games', content_rowid='rowid', prefix='1 2 3');
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, name TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT '', comuna TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS wishes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('game','console')), platform TEXT NOT NULL, game_id TEXT REFERENCES games(id),
  created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS wishes_once ON wishes(user_id, kind, platform, IFNULL(game_id, ''));
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('game','console')), platform TEXT NOT NULL, game_id TEXT REFERENCES games(id),
  title TEXT NOT NULL, norm TEXT NOT NULL, condition TEXT NOT NULL, completeness TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', wants TEXT NOT NULL DEFAULT '',
  accepts_trade INTEGER NOT NULL, accepts_money INTEGER NOT NULL, price INTEGER,
  photos TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','reserved','traded','removed')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS listings_feed ON listings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_user ON listings(user_id, status);
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id),
  owner_id INTEGER NOT NULL REFERENCES users(id), proposer_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled','completed')),
  owner_done INTEGER NOT NULL DEFAULT 0, proposer_done INTEGER NOT NULL DEFAULT 0,
  owner_read_at INTEGER NOT NULL DEFAULT 0, proposer_read_at INTEGER NOT NULL DEFAULT 0,
  last_actor INTEGER, last_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS trades_open_once ON trades(listing_id, proposer_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS trades_owner ON trades(owner_id);
CREATE INDEX IF NOT EXISTS trades_proposer ON trades(proposer_id);
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY, trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, author_id INTEGER NOT NULL,
  cash INTEGER NOT NULL DEFAULT 0 CHECK (cash >= 0), cash_from INTEGER, message TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS proposals_trade ON proposals(trade_id);
CREATE TABLE IF NOT EXISTS proposal_items (
  proposal_id INTEGER NOT NULL REFERENCES proposals(id) ON DELETE CASCADE, listing_id INTEGER NOT NULL REFERENCES listings(id),
  PRIMARY KEY (proposal_id, listing_id));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, user_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('text','event')), body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_trade ON messages(trade_id);
CREATE TABLE IF NOT EXISTS ratings (
  trade_id INTEGER NOT NULL REFERENCES trades(id), from_id INTEGER NOT NULL, to_id INTEGER NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), comment TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
  PRIMARY KEY (trade_id, from_id));
CREATE INDEX IF NOT EXISTS ratings_to ON ratings(to_id);
`
type Row = Record<string, any>
export type Db = ReturnType<typeof openDb>

export function openDb(path: string, catalogPath: string) {
  if (path !== ':memory:') mkdirSync(path.replace(/[^/]*$/, '') || '.', { recursive: true })
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  raw.exec(SCHEMA)
  let depth = 0
  const db = {
    raw,
    get: <T = Row>(sql: string, ...a: SQLInputValue[]) => raw.prepare(sql).get(...a) as T | undefined,
    all: <T = Row>(sql: string, ...a: SQLInputValue[]) => raw.prepare(sql).all(...a) as T[],
    run: (sql: string, ...a: SQLInputValue[]) => raw.prepare(sql).run(...a),
    insert: (sql: string, ...a: SQLInputValue[]) => Number(raw.prepare(sql).run(...a).lastInsertRowid),
    /** Transacción síncrona; las anidadas se unen a la exterior. */
    tx<T>(fn: () => T): T {
      if (depth) return fn()
      raw.exec('BEGIN IMMEDIATE'); depth++
      try { const r = fn(); raw.exec('COMMIT'); return r }
      catch (e) { raw.exec('ROLLBACK'); throw e }
      finally { depth-- }
    },
  }
  loadCatalog(db, catalogPath)
  return db
}

/** Carga el catálogo si el archivo cambió. Nunca borra juegos: puede haber publicaciones que los usan. */
function loadCatalog(db: Pick<Db, 'get' | 'run' | 'tx' | 'raw'>, path: string) {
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
