import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Express API (dev only); browser should use same-origin paths on the Vite port. */
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001'

const devApiProxy = {
  '/api': {
    target: apiProxyTarget,
    changeOrigin: true,
  },
  '/media': {
    target: apiProxyTarget,
    changeOrigin: true,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    holdUntilCrawlEnd: false,
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react-router-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
    ],
  },
  server: {
    host: true,
    port: 5880,
    strictPort: true,
    proxy: { ...devApiProxy },
    warmup: {
      clientFiles: ['./src/main.jsx', './src/App.jsx', './src/pages/Home.jsx'],
    },
  },
  preview: {
    host: true,
    port: 5880,
    strictPort: true,
    proxy: { ...devApiProxy },
  },
})
