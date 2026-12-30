// Datos de ejemplo para probar en local. Clave de todas las cuentas: demo1234
import { hashPassword } from '../server/auth.ts'
import { openDb } from '../server/db.ts'
import { seedDemo } from '../server/demo-data.ts'

if (process.env.NODE_ENV === 'production') { console.error('Solo para desarrollo'); process.exit(1) }
const file = `${process.env.DATA_DIR ?? 'var'}/gms4all.db`
const db = openDb(file, 'data/catalog.tsv.gz')
if (db.get('SELECT 1 FROM users')) { console.error(`${file} ya tiene usuarios. Usa otro DATA_DIR para la demo.`); process.exit(1) }
seedDemo(db, await hashPassword('demo1234'))
console.log('Listo. Entra con cata@demo.cl, nico@demo.cl o javi@demo.cl (clave demo1234)')
