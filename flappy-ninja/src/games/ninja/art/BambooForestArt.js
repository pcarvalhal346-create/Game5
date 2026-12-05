import { PALETTE } from '../config/palette.js';
import { artRandom, makeCanvas, mixHex, radialGlow, registerCanvas, withAlpha } from './canvas.js';

const W = 720;

/** Vertical bamboo stalk with cylindrical shading, nodes and optional moon rim. */
function drawStalk(ctx, x, w, top, bottom, { base, light, dark, rim = null, rimAlpha = 0.5, nodeGap = 90, nodeOffset = 0 }) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, dark);
  g.addColorStop(0.28, light);
  g.addColorStop(0.55, base);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fillRect(x, top, w, bottom - top);
  if (rim) {
    const rg = ctx.createLinearGradient(x + w * 0.7, 0, x + w, 0);
    rg.addColorStop(0, withAlpha(rim, 0));
    rg.addColorStop(1, withAlpha(rim, rimAlpha));
    ctx.fillStyle = rg;
    ctx.fillRect(x + w * 0.7, top, w * 0.3, bottom - top);
  }
  // Nodes (joints).
  for (let y = top + nodeOffset; y < bottom; y += nodeGap) {
    if (y < top + 8) continue;
    ctx.fillStyle = withAlpha('#000000', 0.45);
    ctx.fillRect(x - 1, y, w + 2, Math.max(2, w * 0.08));
    ctx.fillStyle = withAlpha(light, 0.55);
    ctx.fillRect(x, y + Math.max(2, w * 0.08), w, Math.max(1, w * 0.04));
  }
}

function leafCluster(ctx, x, y, size, color, rnd, dir = 1) {
  ctx.fillStyle = color;
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (dir > 0 ? -0.2 : Math.PI + 0.2) + (rnd() - 0.5) * 1.4;
    const len = size * (0.7 + rnd() * 0.6);
    const wid = len * 0.18;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + 0.35);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    ctx.fill();
    ctx.restore();
  }
}

function sky(scene) {
  const H = 1280;
  const { canvas, ctx } = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04060f');
  g.addColorStop(0.35, '#0b1230');
  g.addColorStop(0.62, '#1b2150');
  g.addColorStop(0.8, '#3a2550');
  g.addColorStop(1, '#2a1830');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const rnd = artRandom(7);
  for (let i = 0; i < 170; i++) {
    const y = rnd() * H * 0.62;
    const a = 0.2 + rnd() * 0.7 * (1 - y / (H * 0.7));
    const s = rnd() < 0.08 ? 2 : 1;
    ctx.fillStyle = withAlpha(rnd() < 0.15 ? PALETTE.goldPale : '#cfd8ff', a);
    ctx.fillRect(rnd() * W, y, s, s);
  }
  registerCanvas(scene, 'bf-sky', canvas);
}

function moon(scene) {
  const S = 300;
  const { canvas, ctx } = makeCanvas(S, S);
  const c = S / 2;
  const r = 104;
  const g = ctx.createRadialGradient(c - 30, c - 30, 10, c, c, r);
  g.addColorStop(0, '#fff6d8');
  g.addColorStop(0.6, PALETTE.moon);
  g.addColorStop(1, '#e2b766');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  const rnd = artRandom(3);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 14; i++) {
    const x = c + (rnd() - 0.5) * r * 1.6;
    const y = c + (rnd() - 0.5) * r * 1.6;
    const rr = 6 + rnd() * 18;
    ctx.fillStyle = withAlpha('#c99a4e', 0.18 + rnd() * 0.15);
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  registerCanvas(scene, 'bf-moon', canvas);

  const G = 512;
  const glow = makeCanvas(G, G);
  radialGlow(glow.ctx, G / 2, G / 2, G / 2, PALETTE.gold, 0.55);
  registerCanvas(scene, 'bf-moonglow', glow.canvas);
}

function mountains(scene) {
  const H = 420;
  const { canvas, ctx } = makeCanvas(W, H);
  const layers = [
    { color: '#1a1f45', amp: 90, base: 170, f: [1, 3, 7], ph: [0.3, 1.2, 2.2], w: [1, 0.35, 0.12] },
    { color: '#12163a', amp: 70, base: 250, f: [2, 5, 9], ph: [1.7, 0.4, 3.1], w: [1, 0.4, 0.15] },
  ];
  for (const L of layers) {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      let y = 0;
      L.f.forEach((f, i) => (y += Math.sin((x / W) * Math.PI * 2 * f + L.ph[i]) * L.w[i]));
      ctx.lineTo(x, L.base - y * L.amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, L.base - L.amp, 0, H);
    g.addColorStop(0, L.color);
    g.addColorStop(1, '#0a0c22');
    ctx.fillStyle = g;
    ctx.fill();
  }
  // Distant pagoda silhouette.
  const px = 470;
  const py = 205;
  ctx.fillStyle = '#0d1030';
  for (let i = 0; i < 4; i++) {
    const w = 46 - i * 8;
    const y = py - i * 20;
    ctx.beginPath();
    ctx.moveTo(px - w, y);
    ctx.quadraticCurveTo(px, y - 12, px + w, y);
    ctx.lineTo(px + w * 0.6, y - 8);
    ctx.lineTo(px - w * 0.6, y - 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(px - w * 0.45, y - 8, w * 0.9, 12);
  }
  ctx.fillRect(px - 1.5, py - 100, 3, 22);
  ctx.fillStyle = withAlpha(PALETTE.gold, 0.8);
  ctx.fillRect(px - 3, py - 30, 3, 4);
  ctx.fillRect(px + 4, py - 50, 2, 3);
  registerCanvas(scene, 'bf-mountains', canvas);
}

function bambooLayer(scene, key, { H, count, wMin, wMax, colors, seed, leafColor, rim, rimAlpha, fade }) {
  const { canvas, ctx } = makeCanvas(W, H);
  const rnd = artRandom(seed);
  const stalks = [];
  for (let i = 0; i < count; i++) {
    stalks.push({
      x: rnd() * W,
      w: wMin + rnd() * (wMax - wMin),
      top: rnd() * H * 0.15,
      lean: (rnd() - 0.5) * 0.04,
      nodeGap: 70 + rnd() * 60,
      nodeOffset: rnd() * 60,
      leafs: Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => ({ y: rnd() * H * 0.75, dir: rnd() < 0.5 ? -1 : 1 })),
    });
  }
  for (const s of stalks) {
    for (const off of [-W, 0, W]) {
      if (s.x + off + s.w < -40 || s.x + off > W + 40) continue;
      ctx.save();
      ctx.translate(s.x + off, 0);
      ctx.transform(1, 0, s.lean, 1, 0, 0);
      drawStalk(ctx, 0, s.w, s.top, H, { ...colors, rim, rimAlpha, nodeGap: s.nodeGap, nodeOffset: s.nodeOffset });
      for (const l of s.leafs) leafCluster(ctx, l.dir > 0 ? s.w : 0, l.y, s.w * 2.6 + 14, leafColor, rnd, l.dir);
      ctx.restore();
    }
  }
  if (fade) {
    // Mist towards the bottom pushes the layer back in depth.
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, withAlpha(fade, 0));
    g.addColorStop(1, withAlpha(fade, 0.75));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  registerCanvas(scene, key, canvas);
}

function mist(scene) {
  const H = 260;
  const { canvas, ctx } = makeCanvas(W, H);
  const rnd = artRandom(11);
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W;
    const y = H * 0.35 + rnd() * H * 0.4;
    const r = 60 + rnd() * 110;
    for (const off of [-W, 0, W]) radialGlow(ctx, x + off, y, r, '#8ea0d8', 0.07);
  }
  registerCanvas(scene, 'bf-mist', canvas);
}

function ground(scene) {
  const H = 170;
  const { canvas, ctx } = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#141a2c');
  g.addColorStop(0.25, '#0b0f1c');
  g.addColorStop(1, '#05070d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 14, W, H);
  // Moonlit top edge.
  ctx.fillStyle = withAlpha(PALETTE.gold, 0.25);
  ctx.fillRect(0, 14, W, 2);
  const rnd = artRandom(21);
  // Stones.
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const y = 30 + rnd() * 120;
    const rx = 6 + rnd() * 16;
    for (const off of [-W, 0, W]) {
      ctx.fillStyle = mixHex('#1a2134', '#0a0d17', rnd());
      ctx.beginPath();
      ctx.ellipse(x + off, y, rx, rx * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = withAlpha(PALETTE.goldPale, 0.08);
      ctx.fillRect(x + off - rx * 0.5, y - rx * 0.45, rx * 0.8, 1.5);
    }
  }
  // Grass blades along the edge.
  for (let x = -10; x < W + 10; x += 3) {
    const h = 6 + ((Math.sin(x * 0.13) + Math.sin(x * 0.051 + 2)) * 0.5 + 1) * 9 * (0.6 + rnd() * 0.6);
    ctx.strokeStyle = rnd() < 0.08 ? '#2d4a3a' : '#0f1a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.quadraticCurveTo(x + 2, 18 - h * 0.6, x + 4 + rnd() * 3, 18 - h);
    ctx.stroke();
  }
  registerCanvas(scene, 'bf-ground', canvas);
}

function foreground(scene) {
  const H = 150;
  const { canvas, ctx } = makeCanvas(W, H);
  const rnd = artRandom(31);
  for (let i = 0; i < 9; i++) {
    const x = rnd() * W;
    for (const off of [-W, 0, W]) {
      const cx = x + off;
      for (let k = 0; k < 9; k++) {
        const h = 50 + rnd() * 90;
        const lean = (rnd() - 0.5) * 50;
        ctx.strokeStyle = '#04050a';
        ctx.lineWidth = 4 + rnd() * 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + k * 5 - 20, H);
        ctx.quadraticCurveTo(cx + k * 5 - 20 + lean * 0.3, H - h * 0.6, cx + k * 5 - 20 + lean, H - h);
        ctx.stroke();
      }
    }
  }
  registerCanvas(scene, 'bf-grass-fg', canvas);

  const T = 170;
  const top = makeCanvas(W, T);
  const r2 = artRandom(41);
  for (let i = 0; i < 6; i++) {
    const x = r2() * W;
    for (const off of [-W, 0, W]) {
      top.ctx.save();
      top.ctx.translate(x + off, -10);
      for (let k = 0; k < 7; k++) {
        const a = Math.PI / 2 + (r2() - 0.5) * 1.3;
        const len = 60 + r2() * 90;
        top.ctx.save();
        top.ctx.rotate(a - Math.PI / 2);
        top.ctx.fillStyle = r2() < 0.2 ? '#0e1a1c' : '#05070c';
        top.ctx.beginPath();
        top.ctx.moveTo(0, 0);
        top.ctx.quadraticCurveTo(-len * 0.12, len * 0.5, 0, len);
        top.ctx.quadraticCurveTo(len * 0.12, len * 0.5, 0, 0);
        top.ctx.fill();
        top.ctx.restore();
      }
      top.ctx.restore();
    }
  }
  registerCanvas(scene, 'bf-leaves-top', top.canvas);
}

/** Obstacle: a bound bundle of three cut bamboo stalks, cap at the top of the texture. */
export const PILLAR = { width: 132, height: 1150, capInset: 18 };

function pillar(scene) {
  const { width: PW, height: PH } = PILLAR;
  const { canvas, ctx } = makeCanvas(PW, PH);
  const colors = { base: '#2a6a50', light: '#6fb488', dark: '#0d2620' };
  const stalks = [
    { x: 10, w: 38, top: 22, cut: 16 },
    { x: 46, w: 42, top: 6, cut: 20 },
    { x: 86, w: 36, top: 28, cut: 14 },
  ];
  // Ink outline for readability against the background.
  ctx.fillStyle = '#050810';
  for (const s of stalks) ctx.fillRect(s.x - 3, s.top + s.cut * 0.5 - 2, s.w + 6, PH);

  stalks.forEach((s, i) => {
    drawStalk(ctx, s.x, s.w, s.top + s.cut * 0.5, PH, { ...colors, rim: PALETTE.gold, rimAlpha: 0.55, nodeGap: 104, nodeOffset: 40 + i * 31 });
    // Diagonal cut: pale inner wall + dark hollow.
    ctx.save();
    ctx.translate(s.x + s.w / 2, s.top + s.cut * 0.5);
    ctx.fillStyle = '#050810';
    ctx.beginPath();
    ctx.ellipse(0, 0, s.w / 2 + 3, s.cut / 2 + 3, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8d8a6';
    ctx.beginPath();
    ctx.ellipse(0, 0, s.w / 2, s.cut / 2, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2614';
    ctx.beginPath();
    ctx.ellipse(1, 1, s.w / 2 - 5, s.cut / 2 - 4, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Crimson rope bindings.
  const rope = (y) => {
    ctx.fillStyle = '#050810';
    ctx.fillRect(4, y - 3, PW - 8, 22);
    for (let x = 6; x < PW - 6; x += 9) {
      ctx.fillStyle = PALETTE.crimson;
      ctx.beginPath();
      ctx.moveTo(x, y + 16);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x + 11, y);
      ctx.lineTo(x + 5, y + 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.crimsonGlow;
      ctx.fillRect(x + 6, y + 1, 3, 2);
    }
  };
  rope(78);
  rope(330);
  // Tassel.
  ctx.fillStyle = PALETTE.crimsonDark;
  ctx.fillRect(PW - 16, 96, 5, 26);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(PW - 17, 94, 7, 4);
  registerCanvas(scene, 'bf-pillar', canvas);
}

export function createBambooForestTextures(scene) {
  sky(scene);
  moon(scene);
  mountains(scene);
  bambooLayer(scene, 'bf-bamboo-far', {
    H: 1000,
    count: 26,
    wMin: 8,
    wMax: 16,
    seed: 5,
    colors: { base: '#16264a', light: '#24386a', dark: '#0e1834' },
    leafColor: '#13213f',
    rim: PALETTE.gold,
    rimAlpha: 0.08,
    fade: '#24224e',
  });
  bambooLayer(scene, 'bf-bamboo-mid', {
    H: 1120,
    count: 12,
    wMin: 16,
    wMax: 28,
    seed: 9,
    colors: { base: '#0e1a2a', light: '#1d3346', dark: '#070c16' },
    leafColor: '#0a1420',
    rim: PALETTE.gold,
    rimAlpha: 0.22,
    fade: '#1a1838',
  });
  mist(scene);
  ground(scene);
  foreground(scene);
  pillar(scene);
}
