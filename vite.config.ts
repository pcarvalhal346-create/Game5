import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

/** Sandboxed previews cannot load module scripts: use one classic deferred script there. */
const classicScript: Plugin = {
  name: 'classic-script',
  enforce: 'post',
  transformIndexHtml: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/ crossorigin/g, '').replace(/\s*<link rel="manifest"[^>]*>/, ''),
};
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    plugins: artifact ? [classicScript] : [],
    build: {
      target: 'es2022', cssTarget: 'safari15', chunkSizeWarningLimit: 900, outDir: artifact ? 'dist-artifact' : 'dist',
      rollupOptions: artifact ? { output: { format: 'iife' as const } } : {},
    },
    test: { include: ['tests/**/*.test.ts'] },
  };
});
