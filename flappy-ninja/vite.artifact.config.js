import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

/**
 * Build for hosting as a claude.ai artifact (or any static host with a strict CSP):
 * Phaser comes from a pinned jsDelivr URL, so the published bundle only contains game code.
 *   npm run build:artifact   →   dist-artifact/
 */
const PHASER_CDN = 'https://cdn.jsdelivr.net/npm/phaser@4.2.1/dist/phaser.min.js';

export default mergeConfig(
  base,
  defineConfig({
    resolve: { alias: { phaser: fileURLToPath(new URL('./src/platform/phaserGlobal.js', import.meta.url)) } },
    // Artifact viewers refuse service workers.
    define: { __ENABLE_SW__: 'false' },
    build: {
      outDir: 'dist-artifact',
      // A classic (non-module) script needs no CORS headers, so it also runs in
      // sandboxed iframes with an opaque origin.
      rollupOptions: { output: { format: 'iife' } },
    },
    plugins: [
      {
        name: 'phaser-cdn-classic-script',
        enforce: 'post',
        transformIndexHtml: (html) =>
          html
            .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, `<script src="${PHASER_CDN}"></script>\n    <script defer src="$1"></script>`)
            .replace(/<link rel="stylesheet" crossorigin /g, '<link rel="stylesheet" ')
            .replace(/\s*<link rel="manifest"[^>]*>/, ''),
      },
    ],
  }),
);
