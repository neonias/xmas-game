import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('./app', import.meta.url)),
  base: './',
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    assetsDir: 'game-assets',
    // The exported page also runs from file://, where module and asset fetches
    // across local files are blocked. The development server still uses modules.
    modulePreload: false,
    assetsInlineLimit: () => true,
    rollupOptions: {
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});
