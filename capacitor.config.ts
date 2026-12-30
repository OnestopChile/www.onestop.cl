import type { CapacitorConfig } from '@capacitor/cli'

// appId identifica la app en Google Play y App Store: no se puede cambiar después de publicarla.
const config: CapacitorConfig = { appId: 'cl.onestop.gms4all', appName: 'Gms4All', webDir: 'dist-app', backgroundColor: '#090a12', plugins: { SystemBars: { style: 'DARK' } } }
export default config
