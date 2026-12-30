// El mismo servidor de la app real, corriendo dentro del teléfono con SQLite en memoria. Al cerrar la app todo vuelve al inicio.
import sqlite3Init from '@sqlite.org/sqlite-wasm'
import { createApp } from '../../../server/app.ts'
import { seedDemo } from '../../../server/demo-data.ts'
import { attach, importCatalog, type RawDb } from '../../../server/store.ts'
import { CHANGED, IS_EMBED, net, setToken } from '../lib.ts'

async function openMemory(): Promise<RawDb> {
  const [sqlite3, bytes] = await Promise.all([sqlite3Init(), IS_EMBED ? null : (async () => {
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

type Server = { fetch: (path: string, init: RequestInit, headers: Headers) => Promise<Response>; photo: (name: string) => string }
async function createServer(): Promise<Server> {
  const db = attach(await openMemory())
  if (IS_EMBED) { const tsv = await (await fetch('./catalogo.csv')).text(); db.tx(() => importCatalog(db, tsv)) }
  db.tx(() => seedDemo(db, 'demo'))
  const photos = new Map<string, string>()
  const app = createApp(db, {
    secureCookies: false,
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
  const stage = IS_EMBED ? window.parent as Window & { gms4all?: Promise<Server> } : null
  const server = await (stage ? stage.gms4all ??= createServer() : createServer())
  setToken(stage && /^[123]$/.test(window.name) ? window.name : '1')
  net.photo = server.photo
  net.fetch = async (path, init) => {
    const headers = new Headers(init.headers)
    if (init.body instanceof Blob) headers.set('content-length', String(init.body.size))
    const r = await server.fetch(path, init, headers)
    if (stage && init.method !== 'GET' && r.ok) for (let i = 0; i < stage.length; i++) if (stage[i] !== window) stage[i].dispatchEvent(new Event(CHANGED))
    return r
  }
}
