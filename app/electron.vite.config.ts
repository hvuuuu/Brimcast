import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // preload chạy trong sandbox nên phải là CommonJS
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/renderer/index.html'),
          hud: resolve(import.meta.dirname, 'src/renderer/hud.html'),
          bar: resolve(import.meta.dirname, 'src/renderer/bar.html')
        }
      }
    }
  }
})
