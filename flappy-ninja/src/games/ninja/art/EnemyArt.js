import { PALETTE } from '../config/palette.js';
import { makeCanvas, radialGlow, registerCanvas, roundRect, stroke, withAlpha } from './canvas.js';

/** Packs N frames of `w×h` drawn by draw(ctx, i) into one texture with numeric frames. */
function strip(scene, key, w, h, n, draw) {
  const { canvas, ctx } = makeCanvas(w * n, h);
  const frames = [];
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(i * w, 0);
    draw(ctx, i);
    ctx.restore();
    frames.push({ name: i, x: i * w, y: 0, w, h });
  }
  registerCanvas(scene, key, canvas, frames);
}

function eye(ctx, x, y, r, color = '#ff3550') {
  radialGlow(ctx, x, y, r * 3, color, 0.7);
  ctx.fillStyle = '#ffe3e8';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

/** Demon Bat: 2 wing frames. */
function bat(scene) {
  strip(scene, 'enemy-bat', 112, 72, 2, (ctx, f) => {
    const cx = 56;
    const cy = 38;
    radialGlow(ctx, cx, cy, 40, '#7a2a9a', 0.25);
    const up = f === 0;
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#2c1640';
      ctx.beginPath();
      ctx.moveTo(cx + side * 8, cy - 4);
      const tipY = up ? cy - 32 : cy + 22;
      ctx.quadraticCurveTo(cx + side * 30, up ? cy - 36 : cy - 6, cx + side * 52, tipY);
      ctx.lineTo(cx + side * 40, up ? cy - 12 : cy + 10);
      ctx.lineTo(cx + side * 30, up ? cy - 6 : cy + 16);
      ctx.lineTo(cx + side * 20, up ? cy - 2 : cy + 10);
      ctx.lineTo(cx + side * 8, cy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(PALETTE.crimsonGlow, 0.55);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#1a0d26';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 11, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ears.
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 8);
    ctx.lineTo(cx - 5, cy - 20);
    ctx.lineTo(cx - 1, cy - 9);
    ctx.moveTo(cx + 8, cy - 8);
    ctx.lineTo(cx + 5, cy - 20);
    ctx.lineTo(cx + 1, cy - 9);
    ctx.fill();
    eye(ctx, cx - 4.5, cy - 1, 2.6);
    eye(ctx, cx + 4.5, cy - 1, 2.6);
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 3, cy + 7, 1.5, 3);
    ctx.fillRect(cx + 1.5, cy + 7, 1.5, 3);
  });
}

/** Rival Ninja: frame 0 idle, frame 1 throwing. Faces left. */
function rival(scene) {
  strip(scene, 'enemy-rival', 128, 128, 2, (ctx, f) => {
    radialGlow(ctx, 64, 96, 50, '#6b4cff', 0.18);
    // Smoke cloud seat.
    ctx.fillStyle = withAlpha('#2a2650', 0.85);
    for (const [x, y, r] of [[44, 104, 16], [62, 108, 20], [84, 104, 16], [64, 98, 14]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const body = '#211a36';
    const rim = '#b7b9d8';
    const draw = (color, dx, dy) => {
      ctx.save();
      ctx.translate(dx, dy);
      // Legs crossed.
      stroke(ctx, [[60, 74], [48, 88], [64, 94]], 12, color);
      stroke(ctx, [[70, 74], [82, 88], [66, 94]], 12, color);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(64, 60, 15, 20, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(58, 34, 13, 0, Math.PI * 2);
      ctx.fill();
      if (f === 1) stroke(ctx, [[56, 52], [38, 50], [24, 44]], 9, color);
      else stroke(ctx, [[56, 52], [48, 64], [56, 70]], 9, color);
      stroke(ctx, [[72, 52], [80, 64], [72, 70]], 9, color);
      ctx.restore();
    };
    draw(rim, 0, 0);
    draw(body, 2, 1.5);
    // Crimson mask band + glowing eye (facing left).
    ctx.fillStyle = PALETTE.crimsonDark;
    ctx.fillRect(46, 31, 22, 5);
    eye(ctx, 51, 33, 2.4, '#ff2d55');
    // Katana hilt over shoulder.
    stroke(ctx, [[74, 44], [92, 22]], 5, '#3a2c20');
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(76, 38, 7, 4);
    if (f === 1) {
      // Shuriken in hand.
      ctx.fillStyle = '#c9cde0';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 3 : 9;
        const a = (i / 8) * Math.PI * 2;
        ctx.lineTo(22 + Math.cos(a) * r, 43 + Math.sin(a) * r);
      }
      ctx.fill();
    }
  });
}

/** Shadow Spirit: single frame wisp (animated by tweens / alpha). */
function spirit(scene) {
  strip(scene, 'enemy-spirit', 100, 120, 1, (ctx) => {
    radialGlow(ctx, 50, 50, 50, '#7fd6ff', 0.35);
    const g = ctx.createLinearGradient(0, 20, 0, 118);
    g.addColorStop(0, 'rgba(210,240,255,0.95)');
    g.addColorStop(0.55, 'rgba(120,180,255,0.6)');
    g.addColorStop(1, 'rgba(80,90,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(22, 52);
    ctx.bezierCurveTo(20, 10, 80, 10, 78, 52);
    ctx.bezierCurveTo(78, 80, 70, 96, 82, 116);
    ctx.bezierCurveTo(64, 104, 56, 112, 50, 100);
    ctx.bezierCurveTo(42, 112, 30, 104, 18, 114);
    ctx.bezierCurveTo(28, 92, 22, 80, 22, 52);
    ctx.fill();
    ctx.fillStyle = '#0b1030';
    ctx.beginPath();
    ctx.ellipse(38, 46, 6, 9, 0.2, 0, Math.PI * 2);
    ctx.ellipse(62, 46, 6, 9, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(50, 66, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    radialGlow(ctx, 38, 47, 4, '#9ff0ff', 0.9);
    radialGlow(ctx, 62, 47, 4, '#9ff0ff', 0.9);
  });
}

/** Flying Samurai charging left on a war kite. */
function samurai(scene) {
  strip(scene, 'enemy-samurai', 160, 120, 1, (ctx) => {
    radialGlow(ctx, 80, 64, 60, PALETTE.crimson, 0.18);
    // Kite (paper, crimson emblem).
    ctx.fillStyle = '#e9dcc0';
    ctx.beginPath();
    ctx.moveTo(110, 60);
    ctx.lineTo(150, 40);
    ctx.lineTo(156, 92);
    ctx.lineTo(112, 84);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = PALETTE.crimson;
    ctx.beginPath();
    ctx.arc(134, 67, 10, 0, Math.PI * 2);
    ctx.fill();
    // Body leaning forward.
    ctx.fillStyle = '#12101a';
    ctx.beginPath();
    ctx.ellipse(86, 70, 26, 16, -0.15, 0, Math.PI * 2);
    ctx.fill();
    // Lacquered armour plates.
    for (let i = 0; i < 3; i++) {
      roundRect(ctx, 70 + i * 2, 62 + i * 7, 34, 6, 2);
      ctx.fillStyle = i % 2 ? PALETTE.crimsonDark : PALETTE.crimson;
      ctx.fill();
    }
    // Helmet (kabuto) with gold crest.
    ctx.fillStyle = '#1b1a26';
    ctx.beginPath();
    ctx.arc(62, 56, 14, Math.PI, 0);
    ctx.lineTo(80, 62);
    ctx.lineTo(44, 62);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(62, 44);
    ctx.quadraticCurveTo(50, 30, 44, 22);
    ctx.moveTo(62, 44);
    ctx.quadraticCurveTo(72, 30, 80, 24);
    ctx.stroke();
    // Face mask (menpo) and eye.
    ctx.fillStyle = '#5a1010';
    ctx.fillRect(48, 58, 16, 10);
    eye(ctx, 52, 60, 2.4, '#ffb000');
    // Spear (yari) pointing left.
    stroke(ctx, [[112, 78], [8, 66]], 4, '#3b2a1a');
    ctx.fillStyle = '#d8dcec';
    ctx.beginPath();
    ctx.moveTo(2, 65);
    ctx.lineTo(18, 60);
    ctx.lineTo(18, 70);
    ctx.closePath();
    ctx.fill();
  });
}

/** Oni Warrior on a storm cloud. Frame 0 idle, frame 1 club raised (telegraph). */
function oni(scene) {
  strip(scene, 'enemy-oni', 180, 180, 2, (ctx, f) => {
    radialGlow(ctx, 90, 100, 90, f ? '#ff5a2a' : '#a8243a', f ? 0.35 : 0.2);
    // Cloud.
    ctx.fillStyle = '#1e1b38';
    for (const [x, y, r] of [[50, 150, 26], [80, 158, 30], [116, 152, 28], [138, 146, 20], [90, 142, 24]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Body.
    const g = ctx.createLinearGradient(50, 50, 130, 150);
    g.addColorStop(0, '#d2394a');
    g.addColorStop(1, '#6e1424');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(92, 108, 38, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head.
    ctx.beginPath();
    ctx.arc(88, 64, 26, 0, Math.PI * 2);
    ctx.fill();
    // Horns.
    ctx.fillStyle = '#efe3c4';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(88 + s * 10, 44);
      ctx.quadraticCurveTo(88 + s * 22, 26, 88 + s * 16, 14);
      ctx.lineTo(88 + s * 20, 44);
      ctx.closePath();
      ctx.fill();
    }
    // Wild hair.
    ctx.fillStyle = '#16121f';
    ctx.beginPath();
    ctx.ellipse(98, 46, 24, 10, 0.3, 0, Math.PI * 2);
    ctx.fill();
    eye(ctx, 78, 62, 3.4, '#ffd21a');
    eye(ctx, 96, 62, 3.4, '#ffd21a');
    // Mouth + fangs.
    ctx.fillStyle = '#2a0a10';
    ctx.fillRect(74, 74, 26, 8);
    ctx.fillStyle = '#fff6e0';
    ctx.beginPath();
    ctx.moveTo(76, 74);
    ctx.lineTo(79, 84);
    ctx.lineTo(82, 74);
    ctx.moveTo(92, 74);
    ctx.lineTo(95, 84);
    ctx.lineTo(98, 74);
    ctx.fill();
    // Tiger-skin belt.
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(58, 118, 68, 12);
    ctx.fillStyle = '#1a1208';
    for (let x = 62; x < 124; x += 10) ctx.fillRect(x, 118, 4, 12);
    // Arm + kanabo club.
    const armEnd = f ? [130, 40] : [134, 100];
    stroke(ctx, [[118, 96], armEnd], 16, '#8e1c2e');
    ctx.save();
    ctx.translate(armEnd[0], armEnd[1]);
    ctx.rotate(f ? -0.5 : 0.4);
    roundRect(ctx, -9, -60, 18, 66, 8);
    ctx.fillStyle = '#2a2a36';
    ctx.fill();
    ctx.fillStyle = '#9aa0b8';
    for (let y = -54; y < 0; y += 12) {
      ctx.fillRect(-12, y, 4, 4);
      ctx.fillRect(8, y + 6, 4, 4);
    }
    ctx.restore();
  });
}

function trap(scene) {
  strip(scene, 'enemy-trap', 96, 96, 1, (ctx) => {
    radialGlow(ctx, 48, 48, 48, PALETTE.crimson, 0.3);
    const g = ctx.createLinearGradient(10, 10, 86, 86);
    g.addColorStop(0, '#f2f4fb');
    g.addColorStop(0.5, '#8a90ad');
    g.addColorStop(1, '#2c3048');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 44 : 13;
      const a = (i / 8) * Math.PI * 2 + 0.2;
      // Curved blades.
      ctx.lineTo(48 + Math.cos(a) * r, 48 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0a0c18';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = PALETTE.crimson;
    ctx.beginPath();
    ctx.arc(48, 48, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a0c18';
    ctx.beginPath();
    ctx.arc(48, 48, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

function projectiles(scene) {
  const star = (key, size, colors, glow) => {
    const { canvas, ctx } = makeCanvas(size, size);
    const c = size / 2;
    if (glow) radialGlow(ctx, c, c, c, glow, 0.5);
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, colors[0]);
    g.addColorStop(1, colors[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? c * 0.85 : c * 0.28;
      const a = (i / 8) * Math.PI * 2;
      ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0a0c18';
    ctx.beginPath();
    ctx.arc(c, c, c * 0.12, 0, Math.PI * 2);
    ctx.fill();
    registerCanvas(scene, key, canvas);
  };
  star('proj-shuriken', 40, ['#ffffff', '#8a90b0'], PALETTE.gold);
  star('proj-enemy', 36, ['#e7c8ff', '#4a2a70'], '#ff2d55');

  const fire = makeCanvas(56, 56);
  radialGlow(fire.ctx, 28, 28, 28, '#ff7a1a', 0.9);
  radialGlow(fire.ctx, 28, 28, 16, '#ffd36a', 1);
  radialGlow(fire.ctx, 28, 28, 7, '#ffffff', 1);
  registerCanvas(scene, 'proj-fire', fire.canvas);
}

function abilityIcons(scene) {
  const icon = (key, draw) => {
    const { canvas, ctx } = makeCanvas(64, 64);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    draw(ctx);
    registerCanvas(scene, key, canvas);
  };
  icon('art-dash', (c) => {
    c.beginPath();
    c.moveTo(26, 14);
    c.lineTo(54, 32);
    c.lineTo(26, 50);
    c.lineTo(34, 32);
    c.closePath();
    c.fill();
    c.lineWidth = 4;
    for (const [y, x] of [[22, 6], [32, 2], [42, 6]]) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 16, y);
      c.stroke();
    }
  });
  icon('art-slash', (c) => {
    c.lineWidth = 7;
    c.beginPath();
    c.arc(32, 32, 22, Math.PI * 0.85, Math.PI * 2.15);
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    c.arc(32, 32, 13, Math.PI * 0.95, Math.PI * 2.05);
    c.stroke();
    c.beginPath();
    c.moveTo(48, 46);
    c.lineTo(58, 56);
    c.lineWidth = 6;
    c.stroke();
  });
  icon('art-clone', (c) => {
    c.globalAlpha = 0.5;
    c.beginPath();
    c.arc(24, 26, 12, 0, Math.PI * 2);
    c.fill();
    roundRect(c, 10, 38, 28, 20, 8);
    c.fill();
    c.globalAlpha = 1;
    c.beginPath();
    c.arc(40, 24, 12, 0, Math.PI * 2);
    c.fill();
    roundRect(c, 26, 36, 28, 22, 8);
    c.fill();
  });
  icon('art-slow', (c) => {
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(16, 8);
    c.lineTo(48, 8);
    c.moveTo(16, 56);
    c.lineTo(48, 56);
    c.stroke();
    c.beginPath();
    c.moveTo(20, 12);
    c.lineTo(44, 12);
    c.lineTo(32, 32);
    c.lineTo(44, 52);
    c.lineTo(20, 52);
    c.lineTo(32, 32);
    c.closePath();
    c.lineWidth = 3;
    c.stroke();
    c.beginPath();
    c.moveTo(24, 50);
    c.lineTo(40, 50);
    c.lineTo(32, 40);
    c.closePath();
    c.fill();
  });
}

function slashFx(scene) {
  const S = 440;
  const { canvas, ctx } = makeCanvas(S, S);
  const c = S / 2;
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    ctx.strokeStyle = `rgba(255,${Math.round(220 - t * 160)},${Math.round(230 - t * 180)},${0.9 - t * 0.8})`;
    ctx.lineWidth = 16 - t * 12;
    ctx.beginPath();
    ctx.arc(c, c, 190 - t * 30, -Math.PI * 0.1 - t * 1.6, Math.PI * 1.15 - t * 1.6);
    ctx.stroke();
  }
  registerCanvas(scene, 'fx-slash', canvas);

  const warn = makeCanvas(64, 64);
  warn.ctx.fillStyle = PALETTE.crimson;
  warn.ctx.beginPath();
  warn.ctx.moveTo(32, 4);
  warn.ctx.lineTo(62, 58);
  warn.ctx.lineTo(2, 58);
  warn.ctx.closePath();
  warn.ctx.fill();
  warn.ctx.fillStyle = '#fff';
  warn.ctx.fillRect(29, 20, 6, 22);
  warn.ctx.fillRect(29, 46, 6, 6);
  registerCanvas(scene, 'fx-warning', warn.canvas);
}

export function createEnemyTextures(scene) {
  bat(scene);
  rival(scene);
  spirit(scene);
  samurai(scene);
  oni(scene);
  trap(scene);
  projectiles(scene);
  abilityIcons(scene);
  slashFx(scene);
}
