/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const buildId = process.env.GITHUB_SHA?.slice(0, 7) || readGitSha()

function readGitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'dev'
  }
}

function versionFile(): Plugin {
  return {
    name: 'slaborraw-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ build: buildId }),
      })
    },
  }
}

export default defineConfig({
  // GitHub Pages serves /slaborraw/. The Capacitor iOS bundle is loaded from the app package.
  base: process.env.CAPACITOR_BUILD === '1' ? './' : '/slaborraw/',
  define: {
    'import.meta.env.VITE_APP_BUILD': JSON.stringify(buildId),
  },
  plugins: [react(), tailwindcss(), versionFile()],
  worker: { format: 'es' },
  test: {
    environment: 'node',
  },
})
