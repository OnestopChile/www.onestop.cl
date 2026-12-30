// Da acceso de administrador a una cuenta ya creada: node scripts/admin.ts correo@ejemplo.cl
import { openDb } from '../server/db.ts'

const email = process.argv[2]?.trim().toLowerCase()
if (!email) throw new Error('Uso: node scripts/admin.ts <correo>')
const db = openDb(`${process.env.DATA_DIR ?? 'var'}/gms4all.db`, 'data/catalog.tsv.gz')
if (!db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new Error('No hay una cuenta con ese correo')
db.run('UPDATE users SET admin = 1 WHERE email = ?', email)
console.log(`${email} ahora administra la plataforma`)
