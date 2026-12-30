// Genera data/catalog.tsv.gz a partir de bases públicas en GitHub.
// Uso: npm run catalog   (descarga ~400 MB a .cache/ la primera vez)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { normalize } from '../server/text.ts'

const CACHE = process.env.CATALOG_CACHE ?? '.cache/catalog'
mkdirSync(CACHE, { recursive: true })
const repo = (name: string, slug: string) => {
  const dir = `${CACHE}/${name}`
  if (!existsSync(dir)) {
    console.log('descargando', slug)
    execFileSync('curl', ['-fsSL', '-o', `${dir}.tgz`, `https://codeload.github.com/${slug}/tar.gz/HEAD`])
    mkdirSync(dir)
    execFileSync('tar', ['xzf', `${dir}.tgz`, '-C', dir, '--strip-components=1'])
  }
  return dir
}
const file = (name: string, url: string) => {
  const f = `${CACHE}/${name}`
  if (!existsSync(f)) { console.log('descargando', url); execFileSync('curl', ['-fsSL', '-o', f, url]) }
  return f
}

type Game = { title: string; year: number; pop: number; regions: number }
const catalog = new Map<string, Map<string, Game>>()
const keyOf = (t: string) => normalize(t).replace(/\bthe\b/g, '').replace(/ /g, '')

function add(platform: string, title: string, year = 0, pop = 0, preferTitle = false) {
  title = title.replace(/\s*\uFFFD\s*/g, ': ').replace(/\s+/g, ' ').trim()
  const key = keyOf(title)
  if (!key || title.length > 140) return
  if (year < 1970) year = 0
  let games = catalog.get(platform)
  if (!games) catalog.set(platform, games = new Map())
  const g = games.get(key)
  if (!g) { games.set(key, { title, year, pop, regions: 1 }); return }
  g.regions++
  if (year && (!g.year || year < g.year)) g.year = year
  g.pop = Math.max(g.pop, pop)
  if (preferTitle) g.title = title
}

function csv(path: string): Record<string, string>[] {
  const s = readFileSync(path, 'utf8'); const rows: string[][] = []; let row: string[] = [], f = '', q = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = '' }
    else if (c !== '\r') f += c
  }
  if (f || row.length) { row.push(f); rows.push(row) }
  const head = rows.shift()!
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

// ---------- 1. Medios físicos retro: Redump / No-Intro vía libretro-database ----------
const lr = repo('lr', 'libretro/libretro-database')
const DATS: Record<string, string[]> = {
  ps1: ['redump/Sony - PlayStation'], ps2: ['redump/Sony - PlayStation 2'], ps3: ['redump/Sony - PlayStation 3'],
  psp: ['redump/Sony - PlayStation Portable'], xbox: ['redump/Microsoft - Xbox'], xbox360: ['redump/Microsoft - Xbox 360'],
  gamecube: ['redump/Nintendo - GameCube'], wii: ['redump/Nintendo - Wii'], dreamcast: ['redump/Sega - Dreamcast'],
  saturn: ['redump/Sega - Saturn'], segacd: ['redump/Sega - Mega-CD - Sega CD'], '3do': ['redump/The 3DO Company - 3DO'],
  neogeocd: ['redump/SNK - Neo Geo CD'], pcenginecd: ['redump/NEC - PC Engine CD - TurboGrafx-CD'], pcfx: ['redump/NEC - PC-FX'],
  pc98: ['redump/NEC - PC-98'], cdi: ['redump/Philips - CD-i'], cd32: ['redump/Commodore - CD32'], cdtv: ['redump/Commodore - CDTV'],
  jaguarcd: ['redump/Atari - Jaguar CD'], fmtowns: ['redump/Fujitsu - FM Towns'],
  nes: ['no-intro/Nintendo - Nintendo Entertainment System'], snes: ['no-intro/Nintendo - Super Nintendo Entertainment System'],
  n64: ['no-intro/Nintendo - Nintendo 64'], gb: ['no-intro/Nintendo - Game Boy'], gbc: ['no-intro/Nintendo - Game Boy Color'],
  gba: ['no-intro/Nintendo - Game Boy Advance'], ds: ['no-intro/Nintendo - Nintendo DS', 'no-intro/Nintendo - Nintendo DSi'],
  '3ds': ['no-intro/Nintendo - Nintendo 3DS', 'no-intro/Nintendo - New Nintendo 3DS'], virtualboy: ['no-intro/Nintendo - Virtual Boy'],
  pokemini: ['no-intro/Nintendo - Pokemon Mini'], fds: ['no-intro/Nintendo - Family Computer Disk System'],
  genesis: ['no-intro/Sega - Mega Drive - Genesis'], mastersystem: ['no-intro/Sega - Master System - Mark III'],
  gamegear: ['no-intro/Sega - Game Gear'], sg1000: ['no-intro/Sega - SG-1000'], '32x': ['no-intro/Sega - 32X'],
  pico: ['no-intro/Sega - PICO'], beena: ['no-intro/Sega - Beena'],
  atari2600: ['no-intro/Atari - 2600'], atari5200: ['no-intro/Atari - 5200'], atari7800: ['no-intro/Atari - 7800'],
  jaguar: ['no-intro/Atari - Jaguar'], lynx: ['no-intro/Atari - Lynx'], atari8bit: ['no-intro/Atari - 8-bit Family'], atarist: ['no-intro/Atari - ST'],
  ngp: ['no-intro/SNK - Neo Geo Pocket'], ngpc: ['no-intro/SNK - Neo Geo Pocket Color'],
  pcengine: ['no-intro/NEC - PC Engine - TurboGrafx 16', 'no-intro/NEC - PC Engine SuperGrafx'],
  wonderswan: ['no-intro/Bandai - WonderSwan'], wonderswancolor: ['no-intro/Bandai - WonderSwan Color'],
  intellivision: ['no-intro/Mattel - Intellivision'], coleco: ['no-intro/Coleco - ColecoVision'], vectrex: ['no-intro/GCE - Vectrex'],
  odyssey2: ['no-intro/Magnavox - Odyssey2', 'no-intro/Philips - Videopac+'], channelf: ['no-intro/Fairchild - Channel F'],
  arcadia: ['no-intro/Emerson - Arcadia 2001'], studio2: ['no-intro/RCA - Studio II'], vc4000: ['no-intro/Interton - VC 4000'],
  creativision: ['no-intro/VTech - CreatiVision'], vsmile: ['no-intro/VTech - V.Smile'], scv: ['no-intro/Epoch - Super Cassette Vision'],
  pv1000: ['no-intro/Casio - PV-1000'], loopy: ['no-intro/Casio - Loopy'], superacan: ['no-intro/Funtech - Super Acan'],
  gamecom: ['no-intro/Tiger - Game.com'], supervision: ['no-intro/Watara - Supervision'], gamemaster: ['no-intro/Hartung - Game Master'],
  gp32: ['no-intro/GamePark - GP32'], zeebo: ['no-intro/Mobile - Zeebo'],
  c64: ['no-intro/Commodore - 64'], vic20: ['no-intro/Commodore - VIC-20'], amiga: ['no-intro/Commodore - Amiga'],
  msx: ['no-intro/Microsoft - MSX'], msx2: ['no-intro/Microsoft - MSX2'], zxspectrum: ['no-intro/Sinclair - ZX Spectrum +3'],
}
// Etiquetas de volcados que no son un juego que alguien pueda tener en su repisa.
const BAD_TAG = /\((?:[^)]*\b)?(beta|demo|proto|sample|kiosk|unl|pirate|aftermarket|virtual console|program|test|debug|taikenban|tentou|promo|bonus|update|homebrew|hack|switch online|classic mini|evercade|steam|digital|wiiware|e-reader|competition cart|possible proto|putative|gamecube preview|preview|not for resale|video|system|enhancement chip|multiboot|download station|dlc|addon|theme|trainer)\b[^)]*\)/i
const BAD_NAME = /^\[BIOS\]|\b(demo disc|demo disk|trial version|taikenban|magazine demo|bonus disc|kiosk demo|interactive cd sampler|preview disc|action replay|gameshark|game shark|codebreaker|gameboy camera test|boot disc|system disc|test program|service disc|save disc|update disc)\b/i

function cleanDat(raw: string) {
  let t = raw.replace(/\s*[([].*$/, '')
  // "Legend of Zelda, The - Ocarina of Time" -> "The Legend of Zelda: Ocarina of Time"
  t = t.replace(/^(.+?), (The|A|An|El|La|Los|Las|Le|Les|Der|Die|Das)( - |$)/, '$2 $1$3')
  return t.replace(' - ', ': ')
}
for (const [platform, files] of Object.entries(DATS)) for (const f of files) {
  const years = new Map<string, number>()
  const yf = `${lr}/metadat/releaseyear/${f.split('/')[1]}.dat`
  if (existsSync(yf)) for (const m of readFileSync(yf, 'utf8').matchAll(/comment "([^"]+)"\s+releaseyear "?(\d{4})/g)) years.set(keyOf(cleanDat(m[1])), +m[2])
  for (const m of readFileSync(`${lr}/metadat/${f}.dat`, 'utf8').matchAll(/^game \(\r?\n\s*name "([^"\n]+)"/gm)) {
    const raw = m[1]
    if (BAD_TAG.test(raw) || BAD_NAME.test(raw)) continue
    const west = /\((?:[^)]*)(USA|Europe|World|Spain|Latin)/.test(raw)
    const t = cleanDat(raw)
    add(platform, t, years.get(keyOf(t)) ?? 0, west ? 12 : 1)
  }
}

// ---------- 2. Listas por consola (Wikipedia, vía EveryVideoGameEver) ----------
const ev = repo('EveryVideoGameEver', 'Elbriga14/EveryVideoGameEver')
const EV: Record<string, string> = {
  xboxone: 'XboxOne', wiiu: 'WiiU', switch: 'Switch', ps4: 'PS4', neogeo: 'NeoGeo', odyssey: 'MagnavoxOdyssey', ngage: 'Ngage',
  gizmondo: 'Gizmondo', x68000: 'X68000',
}
for (const [platform, f] of Object.entries(EV)) {
  // El JSON original trae comas y tabuladores inválidos: se lee por campos.
  const s = readFileSync(`${ev}/GamesDB/${f}Games.json`, 'utf8')
  for (const m of s.matchAll(/"Game"\s*:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?"Year"\s*:\s*"?(\d{4})?/g)) {
    const t = m[1].replace(/\\(.)/g, '$1').replace(/\[[^\]]*\]|[†‡]/g, '')
    add(platform, t, +(m[2] ?? 0), 5)
  }
}
const og = repo('opengamedb', 'karlforshaw/opengamedb')
for (const [platform, f] of [['wiiu', 'wii_u'], ['vita', 'playstation_vita'], ['pc', 'pc']] as const)
  for (const r of csv(`${og}/${f}.csv`)) add(platform, r.title, +r.released.slice(0, 4) || 0, 3)

// ---------- 3. Generaciones actuales ----------
const MAJOR = /nintendo|sega|capcom|square enix|bandai namco|ubisoft|electronic arts|warner|konami|bethesda|activision|2k|rockstar|take-two|atlus|koei|level-5|cd projekt|sony|505|thq|playstation|larian|focus|devolver|limited run|nis america|xseed|marvelous|microids|outright/i
const BAD_STORE = /\b(demo|beta|trial|friend'?s pass|soundtrack|entitlement|avatars?|season pass|dlc|theme|upgrade|starter pack|expansion|add-?on|playtest|test|companion app|free version|lite version|arcade archives|aca neogeo|egg ?console|online (?:family|individual) membership|aoc bundle|bonus content|deluxe content|digital deluxe|in-game|virtual currency|g-mode archives)\b/i
const latin = (t: string) => { const l = t.replace(/[^\p{L}\p{N}]/gu, ''); return l.length > 0 && l.replace(/[^\p{Script=Latin}\p{N}]/gu, '').length / l.length > 0.9 }
const cleanStore = (t: string) => t.replace(/[™®©]/g, '').replace(/&amp;/g, '&')
  .replace(/[\s:–-]*\(?\bPS4\b\s*(?:&|and|\/|\+)\s*\bPS5\b\)?/i, '').replace(/[\s:–-]*\(?\b(?:PS4|PS5|PlayStation ?[45])\b(?: (?:version|edition))?\)?\s*$/i, '')
  .replace(/\s+for Nintendo Switch(?: 2)?$/i, '').trim()

type Eshop = { id: string | null; name: string | null; isDemo: boolean; releaseDate: number | null; publisher: string | null; nsuId: number | null }
for (const region of ['US', 'GB']) {
  const db = JSON.parse(readFileSync(file(`t${region}.json`, `https://raw.githubusercontent.com/blawar/titledb/master/${region}.en.json`), 'utf8')) as Record<string, Eshop>
  for (const x of Object.values(db)) {
    if (!x.name || x.isDemo || !x.id?.endsWith('000')) continue
    const t = cleanStore(x.name)
    if (BAD_STORE.test(t) || !latin(t)) continue
    const major = MAJOR.test(x.publisher ?? '')
    add(x.id.startsWith('04') ? 'switch2' : 'switch', t, x.releaseDate ? Math.floor(x.releaseDate / 1e4) : 0, (major ? 60 : 2) + (x.publisher === 'Nintendo' ? 300 : 0))
  }
}
const ps = repo('PlayStation-Titles', 'andshrew/PlayStation-Titles')
// Códigos de las editoras que publican habitualmente en disco.
const PS_MAJOR = new Set(['9000', '0001', '0002', '0006', '1004', '0102', '0082', '0700', '1018', '0177', '0101', '1003', '1001', '4139', '4040', '2611', '0005', '4365'])
for (const [platform, f] of [['ps5', 'PS5'], ['ps4', 'PS4']]) {
  for (const line of readFileSync(`${ps}/${f}_Titles_by_Concept.tsv`, 'utf8').split(/\r?\n/).slice(1)) {
    const [, , name, , region, pub] = line.split('\t')
    if (!name || !/^[UE]P$/.test(region)) continue
    const t = cleanStore(name)
    if (BAD_STORE.test(t) || !latin(t)) continue
    add(platform, t, 0, PS_MAJOR.has((pub ?? '').slice(2)) ? 60 : 2)
  }
}

// ---------- 4. Popularidad, años y títulos limpios: PlayMyData v2 (CC BY 4.0) ----------
const atlas = repo('console-atlas', 'gnormanliu-ops/console-atlas')
const AT: Record<string, string> = {
  'Nintendo Switch': 'switch', 'PlayStation 4': 'ps4', 'Xbox One': 'xboxone', 'PlayStation 5': 'ps5', 'Xbox Series X|S': 'xboxseries',
  'PlayStation 3': 'ps3', 'Xbox 360': 'xbox360', 'PlayStation Vita': 'vita', 'Nintendo 3DS': '3ds', 'New Nintendo 3DS': '3ds',
  'PlayStation Portable': 'psp', 'Nintendo DS': 'ds', 'Wii U': 'wiiu', Wii: 'wii', 'Super Nintendo Entertainment System': 'snes',
  'Nintendo Entertainment System': 'nes', 'Nintendo 64': 'n64', 'PlayStation 2': 'ps2', 'Nintendo GameCube': 'gamecube',
}
const ADD = new Set(['switch', 'ps4', 'xboxone', 'ps5', 'xboxseries', 'vita', 'wiiu'])
const fame = new Map<string, number>()
for (const r of csv(`${atlas}/data/console_games.csv`)) {
  const platform = AT[r.platform]; if (!platform) continue
  const key = keyOf(r.title), pop = +r.people_polled || 0
  fame.set(key, Math.max(fame.get(key) ?? 0, pop))
  if (ADD.has(platform) || catalog.get(platform)?.has(key)) add(platform, r.title, +r.year || 0, 5 + pop, true)
}
for (const line of readFileSync('scripts/extra-games.tsv', 'utf8').trim().split('\n')) {
  const [platform, t, y] = line.split('\t'); add(platform, t, +y, 500, true)
}

// Las tiendas escriben muchos títulos en MAYÚSCULAS: si otra consola trae el mismo mejor escrito, se usa ese.
const caps = (t: string) => t.replace(/[^\p{Lu}]/gu, '').length / t.length
const nicest = new Map<string, string>()
for (const games of catalog.values()) for (const [key, g] of games) if (/[A-Z]/.test(g.title)) {
  const n = nicest.get(key); if (!n || caps(g.title) < caps(n)) nicest.set(key, g.title)
}

const out: string[] = []; const counts: Record<string, number> = {}
for (const [platform, games] of catalog) {
  counts[platform] = games.size
  for (const [key, g] of games) {
    const pop = Math.round(g.pop + Math.min(g.regions, 8) * 4 + (fame.get(key) ?? 0) * 0.3)
    out.push([`${platform}:${key}`, platform, (caps(g.title) > 0.35 ? nicest.get(key) ?? g.title : g.title).replace(/\t/g, ' '), g.year || '', pop].join('\t'))
  }
}
out.sort()
writeFileSync('data/catalog.tsv.gz', gzipSync(out.join('\n'), { level: 9 }))
console.log(counts, 'total', out.length)
