// Aviso en la bandeja del teléfono mientras la app está abierta (Android; ver android/…/AvisosPlugin.java).
// Con la app cerrada hace falta un servicio de envío (Firebase / Apple), que se configura con la cuenta del dueño.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { IS_EMBED } from './lib.ts'

const Avisos = registerPlugin<{ pedirPermiso(): Promise<void>; mostrar(n: { id: number; title: string; body: string }): Promise<void> }>('Avisos')
const available = () => !IS_EMBED && Capacitor.getPlatform() === 'android'

export async function askPermission() {
  if (available()) await Avisos.pedirPermiso().catch(() => {})
}
export async function deviceNotice(id: number, title: string, body: string) {
  if (available()) await Avisos.mostrar({ id: id % 2_000_000_000, title, body: body || 'Abre Gmz4All para verlo' }).catch(() => {})
}
