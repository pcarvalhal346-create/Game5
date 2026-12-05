import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base: works from any web path and inside a Capacitor WebView.
  base: './',
  define: { __ENABLE_SW__: 'true' },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
