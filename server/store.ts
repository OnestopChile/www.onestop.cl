// Esquema y acceso a datos. Sin dependencias de Node: la demo lo usa dentro del teléfono con SQLite en WebAssembly.
import { searchable } from './text.ts'

type Value = string | number | bigint | null
export type RawDb = {
  exec(sql: string): unknown
  prepare(sql: string): { get(...a: any[]): unknown; all(...a: any[]): unknown[]; run(...a: any[]): { lastInsertRowid: number | bigint } }
}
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
  kind TEXT NOT NULL CHECK (kind IN ('game','console','accessory')), platform TEXT NOT NULL, game_id TEXT REFERENCES games(id),
  -- Lo escrito a mano (o el tipo de accesorio), su forma de búsqueda y si es algo muy difícil de encontrar.
  detail TEXT NOT NULL DEFAULT '', norm TEXT NOT NULL DEFAULT '', rare INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('game','console','accessory')), platform TEXT NOT NULL, game_id TEXT REFERENCES games(id),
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
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, trade_id INTEGER REFERENCES trades(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, read_at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, topic TEXT NOT NULL, option TEXT NOT NULL,
  trade_id INTEGER REFERENCES trades(id), status TEXT NOT NULL CHECK (status IN ('abierto','respondido','cerrado')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, channel TEXT NOT NULL CHECK (channel IN ('email','whatsapp')),
  to_address TEXT NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, link TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','enviado','error')), attempts INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, sent_at INTEGER);
CREATE TABLE IF NOT EXISTS signups (
  ticket TEXT PRIMARY KEY, data TEXT NOT NULL, code_hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS phone_changes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, old_phone TEXT NOT NULL, new_phone TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_prices (key TEXT PRIMARY KEY, value INTEGER NOT NULL, source TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deal_values (trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, listing_id INTEGER NOT NULL, value INTEGER NOT NULL, source TEXT NOT NULL, PRIMARY KEY (trade_id, listing_id));
CREATE TABLE IF NOT EXISTS game_covers (game_id TEXT PRIMARY KEY REFERENCES games(id), file TEXT NOT NULL, source TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS premium_payments (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reimbursements (
  id INTEGER PRIMARY KEY, trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL, receipt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','pagado','rechazado')), created_at INTEGER NOT NULL, decided_at INTEGER, UNIQUE (trade_id, user_id));
CREATE TABLE IF NOT EXISTS admin_log (id INTEGER PRIMARY KEY, admin_id INTEGER NOT NULL, action TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deal_money (
  trade_id INTEGER NOT NULL REFERENCES trades(id), user_id INTEGER NOT NULL, cash_out INTEGER NOT NULL, cash_in INTEGER NOT NULL,
  sale_rate REAL NOT NULL, sale INTEGER NOT NULL, swap_rate REAL NOT NULL, swap INTEGER NOT NULL, pay INTEGER NOT NULL, payout INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('due','held','released','refunded','void')), updated_at INTEGER NOT NULL, PRIMARY KEY (trade_id, user_id));
CREATE TABLE IF NOT EXISTS addresses (trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, address TEXT NOT NULL, PRIMARY KEY (trade_id, user_id));
CREATE TABLE IF NOT EXISTS shipments (trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, method TEXT NOT NULL,
  tracking TEXT NOT NULL DEFAULT '', sent_at INTEGER NOT NULL, PRIMARY KEY (trade_id, user_id));
`
type Row = Record<string, any>
export type Db = ReturnType<typeof attach>

export function attach(raw: RawDb) {
  raw.exec('PRAGMA foreign_keys = ON;')
  raw.exec(SCHEMA)
  // Columnas agregadas después de la primera versión.
  for (const [table, column, type] of [['users', 'phone', "TEXT NOT NULL DEFAULT ''"], ['trades', 'dispute', "TEXT NOT NULL DEFAULT ''"], ['trades', 'dispute_by', 'INTEGER'],
    ['listings', 'plan', "TEXT NOT NULL DEFAULT 'snake'"], ['listings', 'delivery', "TEXT NOT NULL DEFAULT 'vendedor'"], ['users', 'admin', 'INTEGER NOT NULL DEFAULT 0'], ['users', 'state', "TEXT NOT NULL DEFAULT 'activo'"], ['notifications', 'ticket_id', 'INTEGER'], ['deal_money', 'deposit', 'INTEGER NOT NULL DEFAULT 0'], ['deal_money', 'forfeit', 'INTEGER NOT NULL DEFAULT 0'], ['shipments', 'received_at', 'INTEGER'], ['shipments', 'photos', "TEXT NOT NULL DEFAULT '[]'"], ['shipments', 'proof', "TEXT NOT NULL DEFAULT ''"], ['shipments', 'delivered_at', 'INTEGER'], ['shipments', 'reminded_at', 'INTEGER'], ['users', 'premium_until', 'INTEGER NOT NULL DEFAULT 0'], ['notifications', 'listing_id', 'INTEGER']])
    if (!raw.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = '${column}'`).get()) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  // La lista de deseos admite ahora accesorios y búsquedas escritas: una base anterior se rehace conservando lo guardado.
  if (!raw.prepare(`SELECT 1 FROM pragma_table_info('wishes') WHERE name = 'rare'`).get()) raw.exec(`BEGIN;
    CREATE TABLE wishes_new (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('game','console','accessory')), platform TEXT NOT NULL, game_id TEXT REFERENCES games(id),
      detail TEXT NOT NULL DEFAULT '', norm TEXT NOT NULL DEFAULT '', rare INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    INSERT INTO wishes_new (id, user_id, kind, platform, game_id, created_at) SELECT id, user_id, kind, platform, game_id, created_at FROM wishes;
    DROP TABLE wishes;
    ALTER TABLE wishes_new RENAME TO wishes;
    COMMIT;`)
  raw.exec(`DROP INDEX IF EXISTS wishes_once; CREATE UNIQUE INDEX IF NOT EXISTS wishes_unique ON wishes(user_id, kind, platform, IFNULL(game_id, ''), detail, rare);`)
  let depth = 0
  return {
    raw,
    get: <T = Row>(sql: string, ...a: Value[]) => raw.prepare(sql).get(...a) as T | undefined,
    all: <T = Row>(sql: string, ...a: Value[]) => raw.prepare(sql).all(...a) as T[],
    run: (sql: string, ...a: Value[]) => raw.prepare(sql).run(...a),
    insert: (sql: string, ...a: Value[]) => Number(raw.prepare(sql).run(...a).lastInsertRowid),
    /** Transacción síncrona; las anidadas se unen a la exterior. */
    tx<T>(fn: () => T): T {
      if (depth) return fn()
      raw.exec('BEGIN IMMEDIATE'); depth++
      try { const r = fn(); raw.exec('COMMIT'); return r }
      catch (e) { raw.exec('ROLLBACK'); throw e }
      finally { depth-- }
    },
  }
}

export function importCatalog(db: Db, tsv: string) {
  const up = db.raw.prepare(`INSERT INTO games (id, platform, title, norm, year, pop) VALUES (?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, norm = excluded.norm, year = excluded.year, pop = excluded.pop`)
  for (const line of tsv.split('\n')) {
    const [id, platform, title, year, pop] = line.split('\t')
    if (title) up.run(id, platform, title, searchable(title), year ? +year : null, +pop)
  }
  db.raw.exec(`INSERT INTO games_fts(games_fts) VALUES ('rebuild')`)
}
