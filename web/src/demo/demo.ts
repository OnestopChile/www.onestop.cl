// El mismo servidor de la app real, corriendo dentro del teléfono con SQLite en memoria. Al cerrar la app todo vuelve al inicio.
import sqlite3Init from '@sqlite.org/sqlite-wasm'
import { createApp } from '../../../server/app.ts'
import { seedDemo } from '../../../server/demo-data.ts'
import { platforms } from '../../../server/platforms.ts'
import { attach, type Db, type RawDb } from '../../../server/store.ts'
import { searchable } from '../../../server/text.ts'
import { CHANGED, IS_EMBED, net, setToken } from '../lib.ts'

// El ambiente de prueba es una sola página: sus datos vienen dentro del documento principal.
const stage = (/^g4a-[123]$/.test(window.name) ? window.parent : window) as Window & typeof globalThis & { gms4all?: Promise<Server> }
const embedded = (id: string) => stage.document.getElementById(id)!.textContent!

async function openMemory(): Promise<RawDb> {
  const init = sqlite3Init as (o?: object) => ReturnType<typeof sqlite3Init>
  const [sqlite3, bytes] = await Promise.all([!IS_EMBED ? init() : init({
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      WebAssembly.instantiate(Uint8Array.from(atob(embedded('datos-motor')), c => c.charCodeAt(0)), imports).then(r => done(r.instance, r.module))
      return {}
    },
  }), IS_EMBED ? null : (async () => {
    const r = await fetch('/catalogo.bin')
    return new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  })()])
  const { capi, wasm } = sqlite3
  const db = new sqlite3.oo1.DB(':memory:')
  if (bytes) db.checkRc(capi.sqlite3_deserialize(db.pointer!, 'main', wasm.allocFromTypedArray(bytes), bytes.byteLength, bytes.byteLength,
    capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE))
  const args = (a: any[]) => !a.length ? undefined : typeof a[0] === 'object' && a[0] ? Object.fromEntries(Object.entries(a[0]).map(([k, v]) => [`:${k}`, v])) : a
  const rows = (sql: string, a: any[]) => db.exec({ sql, bind: args(a) as any, rowMode: 'object', returnValue: 'resultRows' }) as unknown[]
  return {
    exec: sql => db.exec(sql),
    prepare: sql => {
      let stmt: ReturnType<typeof db.prepare> | undefined
      return {
        get: (...a) => rows(sql, a)[0], all: (...a) => rows(sql, a),
        run: (...a) => {
          stmt ??= db.prepare(sql)
          const bind = args(a); if (bind) stmt.bind(bind as any)
          try { stmt.step() } finally { stmt.reset(true) }
          return { lastInsertRowid: capi.sqlite3_last_insert_rowid(db.pointer!) }
        },
      }
    },
  }
}

/** Carga primero los juegos más conocidos de cada consola para abrir rápido, y el resto por partes mientras la app ya se usa. */
function loadCatalog(db: Db) {
  const lines = embedded('datos-catalogo').trim().split('\n'), counts = new Map<string, number>()
  for (const l of lines) { const p = platforms[parseInt(l, 36)].id; counts.set(p, (counts.get(p) ?? 0) + 1) }
  const insert = db.raw.prepare('INSERT INTO games (id, platform, title, norm, year, pop) VALUES (?,?,?,?,?,?)')
  let at = 0
  const batch = (n: number) => db.tx(() => {
    const from = at
    for (const end = Math.min(lines.length, at + n); at < end; at++) {
      const [p, year, pop, title] = lines[at].split('\t'), platform = platforms[parseInt(p, 36)].id
      insert.run(`${platform}:${at}`, platform, title, searchable(title), year ? +year : null, +pop)
    }
    db.raw.exec(`INSERT INTO games_fts(rowid, norm) SELECT rowid, norm FROM games WHERE rowid > ${from}`)
  })
  batch(8000)
  const rest = () => { batch(1500); if (at < lines.length) setTimeout(rest, 30) }
  setTimeout(rest, 1500)
  return counts
}

type Server = { fetch: (path: string, init: RequestInit, headers: Headers) => Promise<Response>; photo: (name: string) => string }
async function createServer(): Promise<Server> {
  const db = attach(await openMemory())
  const counts = IS_EMBED ? loadCatalog(db) : undefined
  db.tx(() => seedDemo(db, 'demo'))
  const photos = new Map<string, string>()
  const app = createApp(db, {
    secureCookies: false, testPayments: true, counts,
    photos: { has: n => photos.has(n), read: async () => null, save: async (n, d) => { photos.set(n, URL.createObjectURL(new Blob([d]))) } },
  })
  return {
    photo: name => photos.get(name) ?? '',
    fetch: async (path, init, headers) => {
      // Un Request real descarta content-length: Hono solo necesita estos campos.
      const req = new Request(`http://demo${path}`, init)
      return app.fetch(new Proxy(req, { get: (t, k) => { if (k === 'headers') return headers; const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v } }))
    },
  }
}

export async function startDemo() {
  // En el ambiente de prueba los dos teléfonos son marcos de una misma página y comparten un solo servidor.
  const server = await (stage.gms4all ??= createServer())
  // El primer teléfono parte como recién instalado (sin cuenta); el segundo ya es Nico; la vista web ancha es quien administra.
  setToken(window.name === 'g4a-2' ? '2' : window.name === 'g4a-3' ? '4' : null)
  net.photo = server.photo
  net.fetch = async (path, init) => {
    const headers = new Headers(init.headers)
    if (init.body instanceof Blob) headers.set('content-length', String(init.body.size))
    const r = await server.fetch(path, init, headers)
    if (init.method !== 'GET' && r.ok) for (let i = 0; i < stage.length; i++) if (stage[i] !== window) stage[i].dispatchEvent(new Event(CHANGED))
    return r
  }
}
