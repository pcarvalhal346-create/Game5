import { CanvasTexture, EquirectangularReflectionMapping, NearestFilter, NearestMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { rng } from '../core/math';

type Ctx = CanvasRenderingContext2D;

/** Low-resolution CanvasTexture with crisp 1995-style texels. */
export function canvasTexture(w: number, h: number, draw: (c: Ctx, r: () => number) => void, seed = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx, rng(seed));
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = NearestFilter;
  t.minFilter = NearestMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/** Fills with random texels from a palette. */
function speckle(c: Ctx, r: () => number, colors: string[], size = 1, x0 = 0, y0 = 0, w = c.canvas.width, h = c.canvas.height) {
  for (let y = y0; y < y0 + h; y += size) for (let x = x0; x < x0 + w; x += size) {
    c.fillStyle = colors[Math.floor(r() * colors.length)];
    c.fillRect(x, y, size, size);
  }
}

export const asphaltTexture = () => canvasTexture(128, 128, (c, r) => {
  speckle(c, r, ['#5b5f69', '#60646e', '#575b65', '#646872', '#5d616b']);
  c.globalAlpha = 0.16; c.fillStyle = '#1c1e26'; // rubbered-in lines
  c.fillRect(34, 0, 14, 128); c.fillRect(80, 0, 14, 128);
  c.globalAlpha = 1;
  c.fillStyle = '#f2f0e4'; c.fillRect(3, 0, 3, 128); c.fillRect(122, 0, 3, 128);
  c.fillStyle = '#ffcf3f'; c.fillRect(63, 0, 2, 52);
}, 3);
export const curbTexture = () => canvasTexture(8, 32, (c, r) => {
  speckle(c, r, ['#ff7a1f', '#f9711a'], 1, 0, 0, 8, 16);
  speckle(c, r, ['#fbf6e6', '#efe9d6'], 1, 0, 16, 8, 16);
}, 4);
export const grassTexture = () => canvasTexture(64, 64, (c, r) => {
  speckle(c, r, ['#56a83c', '#4f9f38', '#5eb142', '#4a9634', '#66b848'], 2);
}, 5);
export const gravelTexture = () => canvasTexture(64, 64, (c, r) => {
  speckle(c, r, ['#dcbf86', '#d2b47a', '#e4c992', '#c9aa70'], 2);
}, 6);
/** Neutral grain multiplied by the terrain's vertex colours. */
export const grainTexture = () => canvasTexture(32, 32, (c, r) => {
  speckle(c, r, ['#ffffff', '#f1f1f1', '#e2e2e2', '#f8f8f8'], 2);
}, 7);
/** Barriers: whitewashed concrete with a blue Portuguese-tile band. */
export const barrierTexture = () => canvasTexture(64, 32, (c, r) => {
  speckle(c, r, ['#f4f1e6', '#ebe7da']);
  c.fillStyle = '#ff7a1f'; c.fillRect(0, 0, 64, 4);
  for (let x = 0; x < 64; x += 16) {
    c.fillStyle = '#2a62b8'; c.fillRect(x, 9, 16, 16);
    c.fillStyle = '#eef3fb'; c.fillRect(x + 1, 10, 14, 14);
    c.fillStyle = '#2a62b8';
    for (let i = 0; i < 6; i++) { c.fillRect(x + 7 - i, 11 + i, 2 + i * 2, 1); c.fillRect(x + 7 - i, 22 - i, 2 + i * 2, 1); }
    c.fillStyle = '#ffd35a'; c.fillRect(x + 6, 15, 4, 4);
  }
}, 8);
export const tunnelTexture = () => canvasTexture(64, 64, (c, r) => {
  speckle(c, r, ['#a7a294', '#9c9789', '#b0ab9c'], 2);
  c.fillStyle = '#7f7a6d'; c.fillRect(0, 0, 64, 2); c.fillRect(0, 32, 64, 1);
  c.fillRect(0, 0, 1, 32); c.fillRect(32, 32, 1, 32);
}, 9);
export const seaTexture = () => canvasTexture(64, 64, (c, r) => {
  speckle(c, r, ['#1565c4', '#176bca', '#1360bc'], 2);
  for (let i = 0; i < 46; i++) {
    c.fillStyle = r() > 0.75 ? '#9fdcff' : '#2f8be0';
    c.fillRect(Math.floor(r() * 32) * 2, Math.floor(r() * 64), 4 + Math.floor(r() * 4) * 2, 1);
  }
}, 10);
export const chevronTexture = () => canvasTexture(32, 32, (c) => {
  c.fillStyle = '#12305e'; c.fillRect(0, 0, 32, 32);
  c.fillStyle = '#ffd23c';
  for (let y = 0; y < 26; y++) { const d = y < 13 ? y : 25 - y; c.fillRect(6 + d, y + 3, 8, 1); }
});
export const crowdTexture = () => canvasTexture(64, 16, (c, r) => {
  c.fillStyle = '#3a4a6a'; c.fillRect(0, 0, 64, 16);
  const shirts = ['#ff7a1f', '#ffd23c', '#19a7a0', '#f4f1e6', '#e0405a', '#4e7be0'];
  const skins = ['#f0c39a', '#a66f48', '#7a4b30', '#e0a878'];
  for (let x = 0; x < 64; x += 4) {
    const y = 2 + Math.floor(r() * 4);
    c.fillStyle = skins[Math.floor(r() * 4)]; c.fillRect(x + 1, y, 2, 3);
    c.fillStyle = shirts[Math.floor(r() * 6)]; c.fillRect(x, y + 3, 4, 13);
  }
}, 12);

export function signTexture(w: number, h: number, bg: string, fg: string, text: string, stripe: string) {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = stripe; c.fillRect(0, h - 7, w, 4); c.fillRect(0, 3, w, 4);
    c.fillStyle = fg;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = h * 0.62;
    do { c.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`; size -= 1; } while (c.measureText(text).width > w * 0.92);
    c.fillText(text, w / 2, h / 2 + 1);
  });
}
export const checkerTexture = () => canvasTexture(16, 4, (c) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) { c.fillStyle = (x + y) % 2 ? '#15161c' : '#f6f4ea'; c.fillRect(x, y, 1, 1); }
});

/** Sky dome: saturated gradient with blocky cumulus. u wraps. */
export const skyTexture = () => {
  const t = canvasTexture(512, 256, (c, r) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0d4fc4'); g.addColorStop(0.28, '#2b86ec'); g.addColorStop(0.47, '#8fd0fa'); g.addColorStop(0.5, '#c4e8fb'); g.addColorStop(1, '#c4e8fb');
    c.fillStyle = g; c.fillRect(0, 0, 512, 256);
    for (let k = 0; k < 17; k++) {
      const x = r() * 512, y = 52 + r() * 58, s = (0.35 + r() * 0.75) * ((y - 20) / 80 < 0.6 ? 1 : 0.7);
      const puffs = Array.from({ length: 9 }, () => [(r() - 0.5) * 62 * s, -r() * 13 * s, (6 + r() * 9) * s]);
      for (const [color, dy] of [['#a9cdea', 3], ['#e3f1fb', 1], ['#ffffff', -1]] as const) {
        c.fillStyle = color;
        for (const [px, py, pr] of puffs) for (const wrap of [-512, 0, 512]) {
          const rr = pr - (dy < 0 ? 2 : 0);
          for (let yy = -rr; yy < rr * 0.45; yy++) { const hw = Math.sqrt(Math.max(0, rr * rr - yy * yy)); c.fillRect(Math.round(x + px - hw + wrap), Math.round(y + py + yy + dy), Math.round(hw * 2), 1); }
        }
      }
    }
  }, 21);
  t.generateMipmaps = false; t.minFilter = NearestFilter;
  return t;
};
/** Tiny reflection map for paint and glass. */
export const envTexture = () => {
  const t = canvasTexture(64, 32, (c, r) => {
    const g = c.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, '#2f7fe0'); g.addColorStop(0.42, '#d8f0ff'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(0.53, '#5c7a56'); g.addColorStop(1, '#3a3d44');
    c.fillStyle = g; c.fillRect(0, 0, 64, 32);
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) c.fillRect(Math.floor(r() * 60), 5 + Math.floor(r() * 7), 7, 2);
  }, 22);
  t.mapping = EquirectangularReflectionMapping;
  return t;
};
/** Soft round shadow under cars. */
export const shadowTexture = () => canvasTexture(32, 64, (c) => {
  for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(8,10,24,0.13)'; c.beginPath(); c.roundRect(i * 1.2, i * 1.4, 32 - i * 2.4, 64 - i * 2.8, 6); c.fill(); }
});
