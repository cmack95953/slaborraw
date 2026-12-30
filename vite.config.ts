/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // GitHub Pages serves /slaborraw/. The Capacitor iOS bundle is loaded from the app package.
  base: process.env.CAPACITOR_BUILD === '1' ? './' : '/slaborraw/',
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  test: {
    environment: 'node',
  },
})
