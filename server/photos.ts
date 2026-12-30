import { existsSync, mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Photos } from './app.ts'

export function diskPhotos(dir: string): Photos {
  mkdirSync(dir, { recursive: true })
  return {
    save: (name, data) => writeFile(join(dir, name), data),
    read: name => readFile(join(dir, name)).then(b => new Uint8Array(b), () => null),
    has: name => existsSync(join(dir, name)),
  }
}
