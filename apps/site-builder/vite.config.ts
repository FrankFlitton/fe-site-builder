import path from 'node:path'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { ollamaProxyPlugin } from './server/ollama-proxy.js'

// .env lives at the monorepo root, not this package's directory.
const repoRoot = path.resolve(import.meta.dirname, '../..')

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, '')

  return {
    plugins: [
      react(),
      tailwindcss(),
      ollamaProxyPlugin(env.OLLAMA_CLOUD_KEY, env.PEXELS_API_KEY),
    ],
    server: {
      // Dev-only host: browsers resolve any *.localhost name to loopback
      // (RFC 6761) with no /etc/hosts entry needed, and Vite's own Host
      // header check needs this name allow-listed explicitly.
      allowedHosts: ['portico.localhost'],
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
    },
  }
})
