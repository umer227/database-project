import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` proxies /api to the backend (local uvicorn on 8000, or the Docker API on 8010)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.API_TARGET || 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  build: { chunkSizeWarningLimit: 1200 },
})
