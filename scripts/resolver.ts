// Resuelve un problema informado: node scripts/resolver.ts <n.º de trato> liberar|devolver
import { resolveDispute } from '../server/checkout.ts'
import { openDb } from '../server/db.ts'

const [id, action] = process.argv.slice(2)
if (!Number(id) || (action !== 'liberar' && action !== 'devolver')) throw new Error('Uso: node scripts/resolver.ts <trato> liberar|devolver')
resolveDispute(openDb(`${process.env.DATA_DIR ?? 'var'}/gms4all.db`, 'data/catalog.tsv.gz'), Number(id), action)
console.log('Listo')
