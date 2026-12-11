import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const r = (p) => resolve(import.meta.dirname, p);

export default defineConfig({
  root: r('src/renderer'),
  base: './',
  publicDir: false,
  build: {
    outDir: r('dist/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        island: r('src/renderer/island/index.html'),
        immersive: r('src/renderer/immersive/index.html'),
        settings: r('src/renderer/settings/index.html'),
      },
    },
  },
  worker: { format: 'es' },
});
