// Descarga las carátulas que faltan. Se puede repetir cuando se quiera: solo trae las nuevas.
//   IGDB_CLIENT_ID=… IGDB_CLIENT_SECRET=… npm run covers
import { openDb } from '../server/db.ts'
import { importCovers } from '../server/covers.ts'
import { diskPhotos } from '../server/photos.ts'

const { IGDB_CLIENT_ID: clientId, IGDB_CLIENT_SECRET: clientSecret, DATA_DIR: dir = 'var' } = process.env
if (!clientId) { console.error('Falta IGDB_CLIENT_ID (y IGDB_CLIENT_SECRET, salvo que el entorno ya agregue la credencial). Se crean gratis en dev.twitch.tv'); process.exit(1) }
const r = await importCovers(openDb(`${dir}/gms4all.db`, 'data/catalog.tsv.gz'), diskPhotos(`${dir}/fotos`), { clientId, clientSecret })
console.log(`Carátulas nuevas: ${r.saved}. Sin coincidencia en el catálogo: ${r.unmatched.length}`)
for (const name of r.unmatched) console.log('  ' + name)
