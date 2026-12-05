import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works both on a web server and inside the Capacitor WebView.
  base: './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
