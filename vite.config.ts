import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  // El proxy conserva el Host para que el control de origen del servidor funcione en desarrollo.
  server: { proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false }, '/fotos': { target: 'http://localhost:3000', changeOrigin: false } } },
})
