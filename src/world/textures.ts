import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { clamp, rng } from '../core/math';

type Ctx = CanvasRenderingContext2D;
export interface Surface { map: Texture; normalMap: Texture; roughnessMap: Texture }

/** Everything created since the last look; the world that made them also throws them away. */
export const made: Texture[] = [];
function finish<T extends Texture>(t: T, srgb: boolean) {
  made.push(t);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
export function canvasTexture(w: number, h: number, draw: (c: Ctx, r: () => number) => void, seed = 1, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!, rng(seed));
  return finish(new CanvasTexture(canvas), srgb);
}

/** Tileable value noise sampled on a size x size grid, 0..1. */
function field(size: number, period: number, seed: number) {
  const r = rng(seed), lattice = Float32Array.from({ length: period * period }, r), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * period, j = Math.floor(v), fy = v - j, sy = fy * fy * (3 - 2 * fy), j0 = j * period, j1 = ((j + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * period, i = Math.floor(u), fx = u - i, sx = fx * fx * (3 - 2 * fx), i1 = (i + 1) % period;
      const a = lattice[j0 + i] + (lattice[j0 + i1] - lattice[j0 + i]) * sx, b = lattice[j1 + i] + (lattice[j1 + i1] - lattice[j1 + i]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}
function fractal(size: number, period: number, octaves: number, seed: number) {
  const out = new Float32Array(size * size);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, amp *= 0.55, period *= 2) {
    const f = field(size, period, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += f[i] * amp;
    total += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Texel writer: fill o with r, g, b (0..255 sRGB), height, roughness (0..1). */
type Texel = (o: number[], i: number, u: number, v: number) => void;
function surface(size: number, bump: number, texel: Texel): Surface {
  const n = size * size, color = new Uint8Array(n * 4), rough = new Uint8Array(n * 4), normal = new Uint8Array(n * 4), h = new Float32Array(n), o = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    texel(o, i, (i % size) / size, Math.floor(i / size) / size);
    for (let k = 0; k < 3; k++) color[i * 4 + k] = clamp(o[k], 0, 255);
    h[i] = o[3];
    rough[i * 4 + 1] = clamp(o[4], 0, 1) * 255; // three reads roughness from green
    color[i * 4 + 3] = rough[i * 4 + 3] = 255;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const dx = (h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]) * bump;
    const dy = (h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]) * bump;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    normal[i * 4] = 128 - dx * l * 127; normal[i * 4 + 1] = 128 - dy * l * 127; normal[i * 4 + 2] = 128 + l * 127; normal[i * 4 + 3] = 255;
  }
  return { map: finish(new DataTexture(color, size, size), true), normalMap: finish(new DataTexture(normal, size, size), false), roughnessMap: finish(new DataTexture(rough, size, size), false) };
}
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 16 m x 16 m of road: aggregate, rubbered-in lines, worn paint, sealed cracks. */
export function asphaltSurface() {
  const S = 1024, grit = field(S, 512, 3), mid = fractal(S, 24, 3, 5), big = fractal(S, 3, 4, 9), wob = field(S, 16, 13);
  return surface(S, 2.2, (o, i, u, v) => {
    const g = grit[i], m = mid[i], b = big[i];
    let c = 74 + (g - 0.5) * 30 + (m - 0.5) * 12 + (b - 0.5) * 30, h = g * 0.55 + m * 0.3, r = 0.86 - b * 0.12, warm = 1;
    const lane = Math.max(Math.exp(-(((u - 0.31) / 0.05) ** 2)), Math.exp(-(((u - 0.69) / 0.05) ** 2)));
    c *= 1 - lane * 0.3; r -= lane * 0.2; h *= 1 - lane * 0.35;
    const crack = Math.min(Math.abs(u - 0.5 - (wob[i] - 0.5) * 0.02), Math.abs(v - 0.62 - (wob[i] - 0.5) * 0.05 - (u - 0.5) * 0.1));
    if (crack < 0.0011) { c *= 0.72; r = 0.6; h -= 0.2; }
    // Paint: solid edge lines and a dashed centre line, chipped by the grit.
    const edge = u > 0.022 && u < 0.036 || u > 0.964 && u < 0.978, dash = Math.abs(u - 0.5) < 0.0052 && v < 0.4;
    if ((edge || dash) && g * 0.5 + m * 0.6 > 0.28) { c = 214 + (m - 0.5) * 40; r = 0.55; h = 0.75; warm = dash ? 0.98 : 1; }
    o[0] = c * 1.02 * warm; o[1] = c; o[2] = c * 0.98; o[3] = h; o[4] = r;
  });
}
export function curbSurface() {
  const S = 256, n = fractal(S, 8, 4, 21), grit = field(S, 128, 22);
  return surface(S, 1.5, (o, i, u, v) => {
    const red = v < 0.5, dirt = 1 - step(0.45, 0.8, n[i]) * 0.35 - Math.abs(u - 0.5) * 0.15, k = dirt * (0.93 + grit[i] * 0.1);
    o[0] = (red ? 214 : 232) * k; o[1] = (red ? 62 : 228) * k; o[2] = (red ? 26 : 218) * k;
    o[3] = n[i] * 0.3 + grit[i] * 0.2 + (Math.abs(v - 0.5) < 0.008 || v < 0.008 ? -0.6 : 0); o[4] = 0.55 + n[i] * 0.2;
  });
}
export function gravelSurface() {
  const S = 512, a = field(S, 90, 31), b = field(S, 170, 32), n = fractal(S, 4, 3, 33);
  return surface(S, 5, (o, i) => {
    const s = Math.max(a[i], b[i] * 0.9), c = 0.62 + s * 0.4 + (n[i] - 0.5) * 0.35;
    o[0] = 205 * c; o[1] = 178 * c; o[2] = 138 * c; o[3] = s; o[4] = 0.95;
  });
}
/** Neutral detail (mean ~1 after x2) multiplied by the landscape's vertex colours. */
export function grassSurface() {
  const S = 512, a = field(S, 220, 41), blades = field(S, 128, 42), n = fractal(S, 6, 4, 43);
  return surface(S, 4, (o, i) => {
    const h = a[i] * 0.55 + blades[i] * 0.45, c = 58 + h * 105 + (n[i] - 0.5) * 80;
    o[0] = c * (1.02 + (n[i] - 0.5) * 0.35); o[1] = c; o[2] = c * 0.86; o[3] = h; o[4] = 0.95;
  });
}
export function rockSurface() {
  const S = 512, n = fractal(S, 5, 6, 51), w = fractal(S, 3, 4, 52);
  return surface(S, 9, (o, i, _u, v) => {
    const strata = 0.5 + 0.5 * Math.sin((v * 7 + w[i] * 1.6) * Math.PI * 2), ridge = 1 - Math.abs(n[i] * 2 - 1), h = ridge * 0.65 + strata * 0.35;
    const c = 60 + h * 105 + (w[i] - 0.5) * 60;
    o[0] = c * 1.03; o[1] = c; o[2] = c * 0.95; o[3] = h; o[4] = 0.9;
  });
}
/** Painted concrete with a row of blue tiles; u runs along the wall (8 m), v up. */
export function barrierSurface() {
  const S = 512, n = fractal(S, 6, 5, 61), g = field(S, 200, 62);
  return surface(S, 1.6, (o, i, u, v) => {
    let r = 226, gr = 220, b = 206, rough = 0.75, h = n[i] * 0.4 + g[i] * 0.15;
    if (v > 0.88) { r = 226; gr = 92; b = 22; rough = 0.4; }
    else if (v > 0.24 && v < 0.74) {
      const tu = (u * 16) % 1, tv = (v - 0.24) / 0.5, x = Math.abs(tu - 0.5), y = Math.abs(tv - 0.5), d = x + y;
      rough = 0.18; h = 0.6;
      if (x > 0.475 || y > 0.475) { r = 190; gr = 188; b = 182; h = 0; rough = 0.8; }
      else if (d < 0.14 || (d > 0.3 && d < 0.4) || x * x + y * y > 0.36) { r = 26; gr = 74; b = 158; }
      else if (d < 0.2) { r = 236; gr = 184; b = 62; }
      else { r = 238; gr = 240; b = 244; }
    }
    const dirt = 1 - step(0.5, 0.85, n[i]) * 0.3 - step(0.2, 0, v) * 0.35;
    if (Math.abs(u - 0.002) < 0.003) h -= 0.8;
    o[0] = r * dirt; o[1] = gr * dirt; o[2] = b * dirt; o[3] = h; o[4] = rough;
  });
}
export function concreteSurface() {
  const S = 512, n = fractal(S, 5, 5, 71), g = field(S, 180, 72);
  return surface(S, 2, (o, i, u, v) => {
    const seam = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5), u, v) < 0.004, c = (165 + (n[i] - 0.5) * 70 + g[i] * 12) * (seam ? 0.55 : 1);
    o[0] = c; o[1] = c * 0.97; o[2] = c * 0.91; o[3] = n[i] * 0.4 + g[i] * 0.2 - (seam ? 0.7 : 0); o[4] = 0.7 + n[i] * 0.2;
  });
}
/** Two octaves of ripples packed as a normal map. */
export const waveSurface = () => { const n = fractal(256, 8, 4, 81); return surface(256, 7, (o, i) => { o[0] = o[1] = o[2] = n[i] * 255; o[3] = n[i]; o[4] = 1; }); };

/** House fronts: plaster, blue trim, shuttered windows, balcony shadow. One 7 m x 6 m cell. */
export const facadeTexture = () => canvasTexture(512, 512, (c, r) => {
  c.fillStyle = '#f3ede0'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() > 0.5 ? '255,250,240' : '150,130,100'},0.05)`; c.fillRect(r() * 512, r() * 512, 20 + r() * 50, 6 + r() * 26); }
  const window = (x: number, y: number, w: number, h: number, shut: string) => {
    c.fillStyle = 'rgba(70,55,40,0.35)'; c.fillRect(x - 4, y - 2, w + 12, h + 12);
    c.fillStyle = '#ffffff'; c.fillRect(x - 6, y - 6, w + 12, h + 12);
    const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#6d92ab'); g.addColorStop(0.5, '#23384a'); g.addColorStop(1, '#101a24');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = '#ffffff'; c.fillRect(x + w / 2 - 2, y, 4, h); c.fillRect(x, y + h * 0.4, w, 3);
    for (const s of [x - 6 - w * 0.42, x + w + 6]) { c.fillStyle = shut; c.fillRect(s, y - 4, w * 0.42, h + 8); c.fillStyle = 'rgba(0,0,0,0.22)'; for (let k = 6; k < h; k += 9) c.fillRect(s + 4, y + k, w * 0.42 - 8, 3); }
  };
  for (const y of [60, 300]) for (const x of [86, 322]) window(x, y, 92, y > 200 ? 128 : 118, '#2d6f9e');
  c.fillStyle = '#2f6ea6'; c.fillRect(0, 484, 512, 28); c.fillStyle = 'rgba(60,40,20,0.12)'; c.fillRect(0, 252, 512, 7);
}, 91);
export const roofTexture = () => canvasTexture(256, 256, (c, r) => {
  for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 16) {
    const l = 38 + r() * 14, g = c.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, `hsl(15 52% ${l * 0.55}%)`); g.addColorStop(0.5, `hsl(17 62% ${l * 1.15}%)`); g.addColorStop(1, `hsl(14 55% ${l * 0.6}%)`);
    c.fillStyle = g; c.fillRect(x, y, 16, 32); c.fillStyle = 'rgba(40,10,0,0.4)'; c.fillRect(x, y + 28, 16, 4);
  }
}, 92);

/**
 * Plant atlas, colour plus separate coverage so mipmaps keep green edges.
 * Quadrants (u, v): leaves (0-.5, .5-1), palm frond (.5-1, .5-1), grass (0-.5, 0-.5), bark (.5-1, 0-.5).
 */
export function plantAtlas() {
  const S = 1024, H = S / 2, make = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d')!; };
  const color = make(), alpha = make(), r = rng(101);
  color.fillStyle = '#4c6b26'; color.fillRect(0, 0, S, S); alpha.fillStyle = '#000'; alpha.fillRect(0, 0, S, S); alpha.fillStyle = '#fff'; alpha.strokeStyle = '#fff';
  const leaf = (x: number, y: number, len: number, w: number, a: number, fill: string) => {
    for (const c of [color, alpha]) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = c === color ? fill : '#fff'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len / 2, -w, len, 0); c.quadraticCurveTo(len / 2, w, 0, 0); c.fill(); c.restore(); }
  };
  for (let k = 0; k < 900; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 205, depth = k / 900;
    leaf(H / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d * 0.9, 26 + r() * 26, 5 + r() * 5, r() * 6.283, `hsl(${78 + r() * 26} ${34 + r() * 18}% ${17 + depth * 25 + r() * 7}%)`);
  }
  for (let k = 0; k < 74; k++) for (const s of [-1, 1]) {
    const t = k / 74, x = H + 14 + t * (H - 40);
    leaf(x, H / 2, 40 + Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * 175, 6.5, s * (1.15 - t * 0.55) + (r() - 0.5) * 0.12, `hsl(${76 + r() * 20} 42% ${25 + r() * 17}%)`);
  }
  for (const c of [color, alpha]) { c.fillStyle = c === color ? '#8d8a45' : '#fff'; c.fillRect(H + 4, H / 2 - 5, H - 20, 10); }
  for (let k = 0; k < 150; k++) {
    const x = 30 + r() * (H - 60), h = 170 + r() * 300;
    leaf(x, S - 2, h, 6 + r() * 5, -Math.PI / 2 + (x / H - 0.5) * 0.75 + (r() - 0.5) * 0.5, `hsl(${68 + r() * 28} ${38 + r() * 16}% ${25 + r() * 22}%)`);
  }
  alpha.fillStyle = '#fff'; alpha.fillRect(H, H, H, H);
  color.fillStyle = '#6f5740'; color.fillRect(H, H, H, H);
  for (let k = 0; k < 900; k++) { color.fillStyle = `rgba(${r() > 0.5 ? '150,124,96' : '48,34,24'},0.3)`; color.fillRect(H + r() * H, H + r() * H, 4 + r() * 9, 24 + r() * 60); }
  return { map: finish(new CanvasTexture(color.canvas), true), alphaMap: finish(new CanvasTexture(alpha.canvas), false) };
}

export const chevronTexture = () => canvasTexture(128, 128, (c) => {
  c.fillStyle = '#10264a'; c.fillRect(0, 0, 128, 128);
  c.strokeStyle = '#ffd23c'; c.lineWidth = 24; c.lineJoin = 'miter'; c.beginPath(); c.moveTo(42, 14); c.lineTo(88, 64); c.lineTo(42, 114); c.stroke();
});
export const crowdTexture = () => canvasTexture(1024, 128, (c, r) => {
  c.fillStyle = '#39424f'; c.fillRect(0, 0, 1024, 128);
  const shirts = ['#e8743a', '#f0c84a', '#2a9a94', '#efeadd', '#c9485c', '#4f74c0', '#26303f', '#8d9aa8'], skins = ['#e8bd97', '#a06c48', '#6f452c', '#d6a27a'], hair = ['#2a1c14', '#5a3d25', '#c9a25c', '#171717'];
  for (let k = 0; k < 74; k++) {
    const x = k * 14 - 4 + r() * 5, y = 34 + r() * 24;
    c.fillStyle = shirts[Math.floor(r() * 8)]; c.beginPath(); c.roundRect(x, y + 17, 20, 90, 8); c.fill();
    if (r() < 0.25) c.fillRect(x + (r() < 0.5 ? -1 : 15), y - 14, 5, 40);
    c.fillStyle = skins[Math.floor(r() * 4)]; c.beginPath(); c.arc(x + 10, y + 9, 7.5, 0, 7); c.fill();
    c.fillStyle = hair[Math.floor(r() * 4)]; c.beginPath(); c.arc(x + 10, y + 6, 7.8, Math.PI, 0); c.fill();
  }
}, 12);
export function signTexture(w: number, h: number, bg: string, fg: string, text: string, stripe: string) {
  const k = 4;
  return canvasTexture(w * k, h * k, (c) => {
    c.scale(k, k);
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = stripe; c.beginPath(); c.moveTo(w * 0.86, 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(w * 0.8, h); c.fill();
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = h * 0.62;
    do { c.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`; size -= 1; } while (c.measureText(text).width > w * 0.76);
    c.fillText(text, w * 0.42, h / 2 + 1);
  });
}
export const checkerTexture = () => canvasTexture(256, 64, (c) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) { c.fillStyle = (x + y) % 2 ? '#1a1b20' : '#e9e7df'; c.fillRect(x * 16, y * 16, 16, 16); } });
/** Contact shadow under cars; the sun casts the real one. */
export const shadowTexture = () => canvasTexture(64, 128, (c) => { c.filter = 'blur(7px)'; c.fillStyle = 'rgba(0,0,0,0.85)'; c.fillRect(13, 14, 38, 100); });
