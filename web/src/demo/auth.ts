// Reemplaza server/auth.ts en la demo: no hay secretos que cuidar, el token es el id de la persona.
import type { Db } from '../../../server/store.ts'
export const SESSION_MS = 1
export const hashPassword = async (_: string) => 'demo'
export const checkPassword = async (_: string, stored?: string) => !!stored
export const createSession = (_: Db, id: number) => String(id)
export const sessionUser = (db: Db, token?: string): number | null => db.get('SELECT id FROM users WHERE id = ?', Number(token) || 0)?.id ?? null
export const endSession = () => {}
export const limiter = (..._: number[]) => (_key: string) => true
