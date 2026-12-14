import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Express API (dev only); browser should use same-origin paths on the Vite port. */
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001'

const devPort = Number(process.env.VITE_DEV_PORT) || 3000
const hmrClientPortEnv = process.env.VITE_HMR_CLIENT_PORT
const hmrClientPortExplicit =
  hmrClientPortEnv != null && String(hmrClientPortEnv).trim() !== ''
const usePolling =
  process.env.VITE_USE_POLLING === '1' || hmrClientPortExplicit

const aggressiveProxyLog =
  process.env.VITE_AGGRESSIVE_LOG !== '0' && process.env.VITE_AGGRESSIVE_LOG !== 'false'

function attachProxyLogging(proxy, label) {
  if (!aggressiveProxyLog) return
  proxy.on('proxyReq', (proxyReq, req) => {
    console.log(
      `[aggressive][vite-proxy][${label}] → ${req.method} ${req.url} (target ${apiProxyTarget})`,
    )
  })
  proxy.on('proxyRes', (proxyRes, req) => {
    console.log(
      `[aggressive][vite-proxy][${label}] ← ${req.method} ${req.url} ${proxyRes.statusCode}`,
    )
  })
  proxy.on('error', (err, req) => {
    console.error(`[aggressive][vite-proxy][${label}] error ${req?.method} ${req?.url}`, err)
  })
}

const devApiProxy = {
  '/api': {
    target: apiProxyTarget,
    changeOrigin: true,
    configure: (proxy) => attachProxyLogging(proxy, 'api'),
  },
  '/media': {
    target: apiProxyTarget,
    changeOrigin: true,
    configure: (proxy) => attachProxyLogging(proxy, 'media'),
  },
}

// https://vite.dev/config/
export default defineConfig({
  envPrefix: ['VITE_', 'PUBLIC_'],
  plugins: [react({ fastRefresh: true })],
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
    port: devPort,
    strictPort: true,
    // Kgent/Docker: Vite listens on 0.0.0.0 in the container; the browser uses the published host port — set VITE_HMR_CLIENT_PORT (and optionally VITE_HMR_HOST) so the HMR WebSocket matches.
    ...(hmrClientPortExplicit && {
      hmr: {
        clientPort: Number(hmrClientPortEnv),
        host: process.env.VITE_HMR_HOST || '127.0.0.1',
      },
    }),
    ...(usePolling && { watch: { usePolling: true } }),
    proxy: { ...devApiProxy },
    warmup: {
      clientFiles: ['./src/main.jsx', './src/App.jsx', './src/pages/Home.jsx'],
    },
  },
  preview: {
    host: true,
    port: 3000,
    strictPort: true,
    proxy: { ...devApiProxy },
  },
})
