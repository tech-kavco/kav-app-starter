import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const envDir = path.resolve(__dirname, '../..')

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '')
  return {
    // Read .env from the monorepo root so a single env file serves all apps.
    envDir,
    plugins: [react(), tailwindcss()],
    css: {
      // Pin postcss to this project so vite doesn't cascade to ~/postcss.config.js
      // (which can enable a foreign Tailwind v3 install and clash with v4).
      postcss: { plugins: [] },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: Number(env.WEB_PORT ?? 5173),
      strictPort: true,
      proxy: {
        '/api': {
          target: env.VITE_API_URL ?? 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  }
})
