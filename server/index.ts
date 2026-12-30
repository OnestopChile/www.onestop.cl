import { existsSync, readFileSync } from 'node:fs'
import { getConnInfo } from '@hono/node-server/conninfo'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createApp } from './app.ts'
import { autoRelease } from './checkout.ts'
import { openDb } from './db.ts'
import { refreshPrices } from './values.ts'
import { flush, sendersFrom, smsFrom } from './messages.ts'
import { diskPhotos } from './photos.ts'

const dir = process.env.DATA_DIR ?? 'var'
const prod = process.env.NODE_ENV === 'production'
const db = openDb(`${dir}/gms4all.db`, 'data/catalog.tsv.gz')
const app = createApp(db, {
  photos: diskPhotos(`${dir}/fotos`),
  secureCookies: prod && process.env.INSECURE_COOKIES !== '1',
  // Pagos de prueba (no mueven dinero) solo fuera de producción.
  testPayments: !prod,
  sms: smsFrom(process.env),
  // Detrás de un proxy propio, TRUST_PROXY=1 usa la última IP de X-Forwarded-For.
  clientIp: c => (process.env.TRUST_PROXY === '1' && c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()) || getConnInfo(c).remote.address || '?',
})
if (existsSync('dist/index.html')) {
  const html = readFileSync('dist/index.html', 'utf8')
  app.use('/*', serveStatic({ root: 'dist', index: '_', onFound: (p, c) => { if (p.includes('/assets/')) c.header('Cache-Control', 'public, max-age=31536000, immutable') } }))
  app.get('*', c => c.html(html, 200, { 'Cache-Control': 'no-cache' }))
}
// Aunque nadie abra la app, los plazos vencidos se cierran.
setInterval(() => autoRelease(db), 60 * 60e3).unref()
// Precios de referencia desde PriceCharting, si está contratado.
const { PRICECHARTING_TOKEN, USD_CLP } = process.env
if (PRICECHARTING_TOKEN && Number(USD_CLP) > 0) setInterval(() => refreshPrices(db, PRICECHARTING_TOKEN, Number(USD_CLP)).catch(e => console.error(e)), 60 * 60e3).unref()
// Correos y WhatsApp pendientes, si hay servicios configurados.
const senders = sendersFrom(process.env)
let sending = false
setInterval(async () => { if (sending) return; sending = true; try { await flush(db, senders) } finally { sending = false } }, 30e3).unref()
const port = Number(process.env.PORT ?? 3000)
serve({ fetch: app.fetch, port }, () => console.log(`Gmz4All en http://localhost:${port}`))
