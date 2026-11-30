import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': api,
      '/vendors': api,
      '/parts': api,
      '/products': api,
      '/services': api,
      '/rfq': api,
      '/import': api,
      '/docs': api,
      '/openapi.json': api,
    },
  },
})
