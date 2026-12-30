// Fondos y portada. La administración puede cambiarlos; si no, se usan los que trae la app.
import f01 from './fondos/f01.webp'
import f02 from './fondos/f02.webp'
import f03 from './fondos/f03.webp'
import f04 from './fondos/f04.webp'
import f05 from './fondos/f05.webp'
import f06 from './fondos/f06.webp'
import { net, type Look, type Slide } from './lib.ts'

export const BUNDLED: Record<string, string> = { f01, f02, f03, f04, f05, f06 }
export const PLACES = { inicio: 'Fondo del inicio', catalogo: 'Consolas', publicar: 'Publicar', tratos: 'Tratos', perfil: 'Perfil y ayuda', avisos: 'Avisos', publicacion: 'Ficha de publicación', registro: 'Registro e ingreso' } as const
export type Place = keyof typeof PLACES
const DEFAULT: Record<Place, string> = { inicio: 'f02', catalogo: 'f06', publicar: 'f04', tratos: 'f05', perfil: 'f03', avisos: 'f02', publicacion: 'f05', registro: 'f05' }
export const EMPTY_LOOK: Look = { fondos: {}, level: null, slides: null }
/** Banner que trae la app: una característica propia en cada diapositiva. */
export const SLIDES: Slide[] = [
  { image: 'f01', title: 'Cambia, vende o compra', text: 'Ofrece juegos, consolas, accesorios, dinero o una mezcla.', link: '/publicar' },
  { image: 'f02', title: 'Tu pago va protegido', text: 'Gms4All lo retiene hasta que recibes y das tu conformidad.', link: '/respaldo' },
  { image: 'f03', title: 'Tu lista de deseos', text: 'Anota lo que buscas, hasta lo más difícil de encontrar.', link: '/lista' },
  { image: 'f04', title: 'Cambios con valor justo', text: 'Cada producto se tasa y ves cuánto vale lo de cada lado.', link: '' },
  { image: 'f05', title: 'Envíos con respaldo', text: 'Fotos del paquete, comprobante y 3 días hábiles para reclamar.', link: '' },
  { image: 'f06', title: 'Hazte Premium', text: 'Avisos al instante, sin límite de publicaciones y más visibilidad.', link: '/premium' },
]

export const chosen = (look: Look, place: Place) => look.fondos[place] ?? DEFAULT[place]
export const imageUrl = (value: string) => value === 'ninguno' ? '' : BUNDLED[value] ?? net.photo(value)
export const cssUrl = (look: Look, place: Place) => { const u = imageUrl(chosen(look, place)); return u ? `url("${u}")` : 'none' }
const PATHS: Record<string, Place> = { '': 'inicio', catalogo: 'catalogo', publicar: 'publicar', tratos: 'tratos', perfil: 'perfil', ayuda: 'perfil', avisos: 'avisos', p: 'publicacion', u: 'publicacion', entrar: 'registro' }
/** Pone el fondo que corresponde a la pantalla actual. */
export function applyLook(look: Look, pathname: string) {
  const style = document.documentElement.style, place = PATHS[pathname.split('/')[1]]
  style.setProperty('--fondo', place ? cssUrl(look, place) : 'none')
  style.setProperty('--fondo-registro', cssUrl(look, 'registro'))
  if (look.level === null) style.removeProperty('--fondo-nivel'); else style.setProperty('--fondo-nivel', String(look.level / 100))
}
