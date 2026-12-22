import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Relative base works locally and on GitHub Pages; CI can override via VITE_BASE=/<repo>/.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['HOST', 'PORT', 'VITE_BASE'])
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  const base = env.VITE_BASE || './'
  return {
    base,
    server: {
      host: env.HOST ?? '127.0.0.1',
      port,
      strictPort: true,
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 1200,
      sourcemap: false,
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.{ts,mjs}'],
    },
  }
})
