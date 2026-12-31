import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const build = `${version}-${Date.now().toString(36)}`

const CSP = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.google.com/images/cleardot.gif; media-src 'self' blob:; connect-src 'self' https://firestore.googleapis.com https://api.anthropic.com${process.env.VITE_AI_URL ? ' ' + process.env.VITE_AI_URL : ''}${process.env.VITE_FIRESTORE_EMULATOR ? ' http://' + process.env.VITE_FIRESTORE_EMULATOR : ''}; object-src 'none'; base-uri 'self'; form-action 'self'`

/** Emit the service worker with the list of files to keep offline, and version.json for update checks. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP } }],
    generateBundle(_o, bundle) {
      const pub = ['icons', 'fonts'].flatMap((d) => readdirSync('public/' + d).map((f) => `${d}/${f}`))
      const files = ['index.html', 'manifest.webmanifest', ...pub, ...Object.keys(bundle).filter((f) => f !== 'index.html')]
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.js', 'utf8').replace('__BUILD__', build).replace('__PRECACHE__', JSON.stringify(files)) })
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, build }) })
    }
  }
}

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(build), __VERSION__: JSON.stringify(version) },
  plugins: [react(), offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5299 }
})
