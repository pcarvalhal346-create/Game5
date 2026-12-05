import { PALETTE } from '../config/palette.js';
import { artRandom, makeCanvas, radialGlow, registerCanvas, roundRect, stroke, withAlpha } from './canvas.js';

function particles(scene) {
  const dot = makeCanvas(32, 32);
  radialGlow(dot.ctx, 16, 16, 16, '#ffffff', 1);
  registerCanvas(scene, 'fx-dot', dot.canvas);

  const spark = makeCanvas(24, 24);
  spark.ctx.fillStyle = '#ffffff';
  spark.ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 12 : 2.5;
    const a = (i / 8) * Math.PI * 2;
    spark.ctx.lineTo(12 + Math.cos(a) * r, 12 + Math.sin(a) * r);
  }
  spark.ctx.fill();
  registerCanvas(scene, 'fx-spark', spark.canvas);

  const petal = makeCanvas(24, 18);
  const pg = petal.ctx.createLinearGradient(0, 0, 24, 0);
  pg.addColorStop(0, '#ffd9e4');
  pg.addColorStop(1, PALETTE.sakura);
  petal.ctx.fillStyle = pg;
  petal.ctx.beginPath();
  petal.ctx.moveTo(2, 9);
  petal.ctx.bezierCurveTo(6, 0, 18, 0, 22, 5);
  petal.ctx.lineTo(19, 9);
  petal.ctx.lineTo(22, 13);
  petal.ctx.bezierCurveTo(18, 18, 6, 18, 2, 9);
  petal.ctx.fill();
  registerCanvas(scene, 'fx-petal', petal.canvas);

  const leaf = makeCanvas(30, 12);
  leaf.ctx.fillStyle = '#4f8a68';
  leaf.ctx.beginPath();
  leaf.ctx.moveTo(1, 6);
  leaf.ctx.quadraticCurveTo(15, -2, 29, 6);
  leaf.ctx.quadraticCurveTo(15, 14, 1, 6);
  leaf.ctx.fill();
  leaf.ctx.fillStyle = withAlpha(PALETTE.goldPale, 0.4);
  leaf.ctx.fillRect(4, 5, 22, 1);
  registerCanvas(scene, 'fx-leaf', leaf.canvas);

  const streak = makeCanvas(96, 6);
  const sg = streak.ctx.createLinearGradient(0, 0, 96, 0);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.8, 'rgba(255,255,255,0.9)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  streak.ctx.fillStyle = sg;
  streak.ctx.fillRect(0, 2, 96, 2);
  registerCanvas(scene, 'fx-streak', streak.canvas);

  const smoke = makeCanvas(64, 64);
  radialGlow(smoke.ctx, 32, 32, 32, '#ffffff', 0.9);
  registerCanvas(scene, 'fx-smoke', smoke.canvas);

  const ring = makeCanvas(128, 128);
  ring.ctx.strokeStyle = '#ffffff';
  ring.ctx.lineWidth = 6;
  ring.ctx.beginPath();
  ring.ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ring.ctx.stroke();
  registerCanvas(scene, 'fx-ring', ring.canvas);
}

/** Japanese "mon" coin with a square hole; 8 spin frames. */
function coin(scene) {
  const S = 48;
  const N = 8;
  const { canvas, ctx } = makeCanvas(S * N, S);
  const frames = [];
  for (let i = 0; i < N; i++) {
    const sx = Math.max(0.12, Math.abs(Math.cos((i / N) * Math.PI)));
    ctx.save();
    ctx.translate(i * S + S / 2, S / 2);
    radialGlow(ctx, 0, 0, 23, PALETTE.gold, 0.35);
    ctx.scale(sx, 1);
    ctx.fillStyle = PALETTE.goldDeep;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(-15, -15, 15, 15);
    g.addColorStop(0, PALETTE.goldPale);
    g.addColorStop(0.5, PALETTE.gold);
    g.addColorStop(1, PALETTE.goldDeep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a3a10';
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.strokeStyle = withAlpha('#8a5a18', 0.8);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
    frames.push({ name: i, x: i * S, y: 0, w: S, h: S });
  }
  registerCanvas(scene, 'coin', canvas, frames);
}

function button(scene, key, w, h, { fill, fill2, border, glow }) {
  const pad = 14;
  const { canvas, ctx } = makeCanvas(w + pad * 2, h + pad * 2);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
  }
  roundRect(ctx, pad, pad, w, h, h * 0.28);
  const g = ctx.createLinearGradient(0, pad, 0, pad + h);
  g.addColorStop(0, fill);
  g.addColorStop(1, fill2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = border;
  ctx.stroke();
  // Inner highlight.
  roundRect(ctx, pad + 5, pad + 5, w - 10, h * 0.42, h * 0.2);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  registerCanvas(scene, key, canvas);
}

function panel(scene) {
  const W = 620;
  const H = 760;
  const { canvas, ctx } = makeCanvas(W, H);
  roundRect(ctx, 6, 6, W - 12, H - 12, 28);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(18,24,52,1)');
  g.addColorStop(1, 'rgba(8,10,24,1)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = withAlpha(PALETTE.gold, 0.85);
  ctx.stroke();
  roundRect(ctx, 18, 18, W - 36, H - 36, 20);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = withAlpha(PALETTE.gold, 0.3);
  ctx.stroke();
  // Seigaiha (wave) pattern band at the top.
  ctx.save();
  roundRect(ctx, 18, 18, W - 36, 120, 20);
  ctx.clip();
  ctx.strokeStyle = withAlpha(PALETTE.gold, 0.07);
  ctx.lineWidth = 2;
  for (let row = 0; row < 6; row++) {
    for (let x = -40; x < W + 40; x += 48) {
      const cx = x + (row % 2) * 24;
      const cy = 18 + row * 24;
      for (let r = 8; r <= 24; r += 8) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  registerCanvas(scene, 'ui-panel', canvas);
}

function icon(scene, key, draw) {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx);
  registerCanvas(scene, key, canvas);
}

function icons(scene) {
  icon(scene, 'icon-pause', (c) => {
    roundRect(c, 18, 14, 10, 36, 3);
    c.fill();
    roundRect(c, 36, 14, 10, 36, 3);
    c.fill();
  });
  icon(scene, 'icon-play', (c) => {
    c.beginPath();
    c.moveTo(22, 14);
    c.lineTo(50, 32);
    c.lineTo(22, 50);
    c.closePath();
    c.fill();
  });
  icon(scene, 'icon-retry', (c) => {
    c.lineWidth = 7;
    c.beginPath();
    c.arc(32, 34, 16, -Math.PI * 0.35, Math.PI * 1.45);
    c.stroke();
    c.beginPath();
    c.moveTo(48, 8);
    c.lineTo(50, 26);
    c.lineTo(33, 22);
    c.closePath();
    c.fill();
  });
  icon(scene, 'icon-home', (c) => {
    c.beginPath();
    c.moveTo(32, 10);
    c.lineTo(56, 32);
    c.lineTo(48, 32);
    c.lineTo(48, 54);
    c.lineTo(16, 54);
    c.lineTo(16, 32);
    c.lineTo(8, 32);
    c.closePath();
    c.fill();
  });
  icon(scene, 'icon-gear', (c) => {
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 26 : 19;
      const a = (i / 16) * Math.PI * 2;
      c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(32, 32, 9, 0, Math.PI * 2);
    c.fill();
  });
  icon(scene, 'icon-back', (c) => {
    c.lineWidth = 8;
    stroke(c, [[38, 14], [20, 32], [38, 50]], 8, '#ffffff');
  });
}

/** Brush-ink ensō circle with a shuriken: the game emblem. */
function emblem(scene) {
  const S = 420;
  const { canvas, ctx } = makeCanvas(S, S);
  const c = S / 2;
  const rnd = artRandom(77);
  radialGlow(ctx, c, c, 200, PALETTE.crimson, 0.25);
  // Ensō: many offset strokes with varying width for a dry-brush look.
  for (let k = 0; k < 26; k++) {
    const r = 150 + (rnd() - 0.5) * 12;
    const start = -Math.PI * 0.42 + rnd() * 0.08;
    const end = start + Math.PI * (1.72 + rnd() * 0.08);
    ctx.strokeStyle = withAlpha(k % 5 === 0 ? PALETTE.crimsonDark : PALETTE.crimson, 0.35 + rnd() * 0.4);
    ctx.lineWidth = 3 + rnd() * 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c + (rnd() - 0.5) * 6, c + (rnd() - 0.5) * 6, r, start, end);
    ctx.stroke();
  }
  // Shuriken.
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(0.3);
  const g = ctx.createLinearGradient(-70, -70, 70, 70);
  g.addColorStop(0, '#dfe3f3');
  g.addColorStop(0.5, '#7d84a6');
  g.addColorStop(1, '#2b2f48');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 78 : 20;
    const a = (i / 8) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0a0c18';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#0a0c18';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  registerCanvas(scene, 'emblem', canvas);
}

function vignette(scene) {
  const W = 720;
  const H = 1280;
  const { canvas, ctx } = makeCanvas(W, H);
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(2,3,10,0.75)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  registerCanvas(scene, 'vignette', canvas);
}

/** Brush stroke banner used behind titles. */
function brush(scene) {
  const W = 640;
  const H = 120;
  const { canvas, ctx } = makeCanvas(W, H);
  const rnd = artRandom(99);
  for (let k = 0; k < 40; k++) {
    const y = 30 + rnd() * 60;
    ctx.strokeStyle = withAlpha(k % 4 === 0 ? PALETTE.crimsonDark : PALETTE.crimson, 0.25 + rnd() * 0.4);
    ctx.lineWidth = 4 + rnd() * 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(20 + rnd() * 40, y);
    ctx.bezierCurveTo(W * 0.3, y - 8 + rnd() * 16, W * 0.7, y - 8 + rnd() * 16, W - 20 - rnd() * 60, y + (rnd() - 0.5) * 10);
    ctx.stroke();
  }
  registerCanvas(scene, 'ui-brush', canvas);
}

export function createFxTextures(scene) {
  particles(scene);
  coin(scene);
  button(scene, 'btn-primary', 420, 104, { fill: '#e0364c', fill2: '#8e1426', border: '#ffb3bd', glow: 'rgba(255,60,80,0.55)' });
  button(scene, 'btn-secondary', 420, 92, { fill: '#1c2754', fill2: '#0d1330', border: withAlpha(PALETTE.gold, 0.8), glow: null });
  button(scene, 'btn-small', 200, 84, { fill: '#1c2754', fill2: '#0d1330', border: withAlpha(PALETTE.gold, 0.8), glow: null });
  button(scene, 'btn-round', 84, 84, { fill: 'rgba(28,39,84,0.85)', fill2: 'rgba(10,14,34,0.85)', border: withAlpha(PALETTE.gold, 0.7), glow: null });
  panel(scene);
  icons(scene);
  emblem(scene);
  vignette(scene);
  brush(scene);
}
