import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const demoAuth: Plugin = {
  name: 'demo-auth', enforce: 'pre',
  resolveId: (id, from) => id === './auth.ts' && from?.includes('/server/') ? fileURLToPath(new URL('web/src/demo/auth.ts', import.meta.url)) : null,
}
// Modos: web (por defecto), "app" (instalada, usa VITE_API_URL) y "demo" (instalada, sin servidor).
export default defineConfig(({ mode, command }) => {
  if (mode === 'app' && command === 'build' && !/^https:\/\/[^/]+$/.test(loadEnv(mode, 'web').VITE_API_URL ?? process.env.VITE_API_URL ?? ''))
    throw new Error('Falta VITE_API_URL, por ejemplo: VITE_API_URL=https://app.midominio.cl npm run build:app')
  const embed = process.env.VITE_EMBED === '1'
  const native = mode === 'app' || mode === 'demo'
  return {
    root: 'web', base: embed ? './' : '/',
    plugins: [react(), ...(mode === 'demo' ? [demoAuth] : [])],
    optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
    build: { outDir: embed ? '../dist-enlace' : native ? '../dist-app' : '../dist', emptyOutDir: true,
      // El ambiente de prueba se junta en una sola página (scripts/build-enlace.ts).
      ...(embed && { assetsInlineLimit: (f: string) => /\.(woff2|webp)$/.test(f), rollupOptions: { output: { inlineDynamicImports: true } } }) },
    // El proxy conserva el Host para que el control de origen del servidor funcione en desarrollo.
    server: { proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false }, '/fotos': { target: 'http://localhost:3000', changeOrigin: false } } },
  }
})
