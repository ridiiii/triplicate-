import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Keep the browser's Host header: the server compares it with Origin to refuse cross-site writes.
const api = { target: `http://localhost:${process.env.PORT || 3000}`, changeOrigin: false }
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': api, '/oauth': api, '/mcp': api, '/.well-known': api } },
})
