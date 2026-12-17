import { defineConfig } from 'vite';

// Served from https://<user>.github.io/forever-bloom/ on GitHub Pages.
// Relative base keeps every asset path working on any sub-path (and locally).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
});
