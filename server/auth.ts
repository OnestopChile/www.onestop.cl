import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Db } from './store.ts'

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>
export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await kdf(password, salt, 64)).toString('hex')}`
}
const DUMMY = await hashPassword(randomBytes(12).toString('hex'))
/** Con `stored` ausente igual calcula, para no revelar por tiempo si el correo existe. */
export async function checkPassword(password: string, stored?: string) {
  const [salt, hash] = (stored ?? DUMMY).split(':').map(x => Buffer.from(x, 'hex'))
  return timingSafeEqual(await kdf(password, salt, 64), hash) && !!stored
}

export const SESSION_MS = 60 * 864e5
const sha = (t: string) => createHash('sha256').update(t).digest('hex')
export function createSession(db: Db, userId: number) {
  const token = randomBytes(32).toString('base64url')
  db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now())
  db.run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS)
  return token
}
export const sessionUser = (db: Db, token?: string): number | null =>
  token ? db.get('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?', sha(token), Date.now())?.user_id ?? null : null
export const endSession = (db: Db, token?: string) => { if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', sha(token)) }

/** Límite de intentos en memoria (un solo proceso). */
export function limiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>()
  return (key: string) => {
    const now = Date.now()
    if (hits.size > 5000) for (const [k, v] of hits) if (v.at(-1)! < now - windowMs) hits.delete(k)
    const recent = (hits.get(key) ?? []).filter(t => t > now - windowMs)
    if (recent.length >= max) return false
    recent.push(now); hits.set(key, recent)
    return true
  }
}
