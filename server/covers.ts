// Carátulas de los juegos. Vienen de IGDB (scripts/covers.ts) o las sube la administración.
// La foto que sube quien publica siempre tiene prioridad sobre la carátula.
import { createHash } from 'node:crypto'
import type { Photos } from './app.ts'
import type { Db } from './store.ts'
import { searchable } from './text.ts'

export const setCover = (db: Db, gameId: string, file: string, source: 'igdb' | 'admin') =>
  db.run('INSERT OR REPLACE INTO game_covers (game_id, file, source, updated_at) VALUES (?,?,?,?)', gameId, file, source, Date.now())

/** Para la administración: sin búsqueda, primero los juegos publicados que no tienen carátula. */
export function coverList(db: Db, q: string) {
  const cols = 'g.id, g.platform, g.title, c.file, c.source'
  const join = 'FROM games g LEFT JOIN game_covers c ON c.game_id = g.id'
  const n = searchable(q)
  if (n) return db.all(`SELECT ${cols} ${join} WHERE g.norm LIKE ? ORDER BY g.pop DESC, g.title LIMIT 30`, `%${n}%`)
  return db.all(`SELECT ${cols} ${join} WHERE g.id IN (SELECT game_id FROM listings WHERE status <> 'removed') OR c.file IS NOT NULL
    ORDER BY c.file IS NOT NULL, g.title LIMIT 60`)
}

/** Consolas actuales y su nombre en IGDB. */
export const IGDB_PLATFORMS: Record<string, string> = { ps5: 'ps5', xboxseries: 'series-x-s', switch: 'switch', switch2: 'switch-2' }
type IgdbGame = { name: string; cover?: { image_id: string } }
type Options = { clientId: string; clientSecret?: string; perPlatform?: number; fetch?: typeof fetch; pause?: number; now?: number }

/** Trae las carátulas que faltan de los juegos más valorados y más nuevos de cada consola actual. */
export async function importCovers(db: Db, photos: Photos, o: Options) {
  const http = o.fetch ?? fetch, now = Math.floor((o.now ?? Date.now()) / 1000), limit = o.perPlatform ?? 100
  const ok = async (r: Response) => { if (!r.ok) throw new Error(`IGDB respondió ${r.status} en ${new URL(r.url || 'http://igdb').pathname}`); return r }
  // Sin secreto se asume que la red agrega la autorización (credencial guardada en el entorno).
  let bearer: Record<string, string> = {}
  if (o.clientSecret) {
    const body = new URLSearchParams({ client_id: o.clientId, client_secret: o.clientSecret, grant_type: 'client_credentials' })
    const { access_token } = await (await ok(await http('https://id.twitch.tv/oauth2/token', { method: 'POST', body }))).json() as { access_token: string }
    bearer = { Authorization: `Bearer ${access_token}` }
  }
  const query = async <T>(path: string, body: string): Promise<T[]> => {
    // IGDB admite 4 consultas por segundo.
    await new Promise(r => setTimeout(r, o.pause ?? 300))
    return (await ok(await http(`https://api.igdb.com/v4/${path}`, { method: 'POST', headers: { 'Client-ID': o.clientId, ...bearer }, body }))).json() as Promise<T[]>
  }
  const slugs = Object.values(IGDB_PLATFORMS).map(s => `"${s}"`).join(',')
  const ids = new Map((await query<{ id: number; slug: string }>('platforms', `fields slug; where slug = (${slugs});`)).map(p => [p.slug, p.id]))
  const result = { saved: 0, unmatched: [] as string[] }
  for (const [platform, slug] of Object.entries(IGDB_PLATFORMS)) {
    const id = ids.get(slug)
    if (!id) continue
    const base = `fields name,cover.image_id; where platforms = (${id}) & cover != null`
    const games = [
      ...await query<IgdbGame>('games', `${base} & total_rating_count > 0; sort total_rating_count desc; limit ${limit};`),
      ...await query<IgdbGame>('games', `${base} & first_release_date < ${now}; sort first_release_date desc; limit ${limit};`),
    ]
    for (const g of games) {
      const match = db.get('SELECT id FROM games WHERE platform = ? AND norm = ?', platform, searchable(g.name))
      if (!match) { result.unmatched.push(`${platform}: ${g.name}`); continue }
      if (!g.cover || db.get('SELECT 1 FROM game_covers WHERE game_id = ?', match.id)) continue
      const r = await http(`https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg`)
      if (!r.ok) continue
      const data = new Uint8Array(await r.arrayBuffer())
      const file = `${createHash('sha256').update(data).digest('hex').slice(0, 32)}.jpg`
      await photos.save(file, data)
      setCover(db, String(match.id), file, 'igdb')
      result.saved++
    }
  }
  return result
}
