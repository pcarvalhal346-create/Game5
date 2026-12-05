import { PALETTE } from '../config/palette.js';
import { makeCanvas, radialGlow, registerCanvas, stroke } from './canvas.js';

export const NINJA_CELL = 128;
export const NINJA_FRAMES = ['glide', 'flap', 'fall', 'hurt'];
/** Where the scarf attaches (headband knot), relative to the sprite centre, per frame. */
export const NINJA_KNOT = { x: -2, y: -34 };

/**
 * Pose data for each frame: limb polylines in a 128×128 cell, facing right.
 * Lighting: moonlight from the upper right produces a golden rim on the silhouette.
 */
const POSES = {
  glide: {
    head: [76, 36],
    torso: { x: 63, y: 58, rx: 15, ry: 22, rot: 0.55 },
    legs: [
      [[56, 72], [42, 80], [27, 74]],
      [[60, 74], [64, 89], [49, 97]],
    ],
    arms: [
      [[68, 49], [52, 58], [38, 54]],
      [[70, 51], [57, 63], [44, 64]],
    ],
  },
  flap: {
    head: [77, 37],
    torso: { x: 64, y: 58, rx: 15, ry: 21, rot: 0.3 },
    legs: [
      [[58, 72], [70, 80], [58, 90]],
      [[61, 74], [76, 86], [66, 98]],
    ],
    arms: [
      [[68, 49], [82, 62], [90, 74]],
      [[70, 51], [86, 58], [96, 64]],
    ],
  },
  fall: {
    head: [75, 37],
    torso: { x: 64, y: 59, rx: 15, ry: 22, rot: 0.2 },
    legs: [
      [[60, 74], [55, 90], [50, 104]],
      [[63, 75], [68, 90], [64, 104]],
    ],
    arms: [
      [[68, 49], [60, 34], [64, 20]],
      [[70, 50], [82, 36], [90, 24]],
    ],
  },
  hurt: {
    head: [74, 40],
    torso: { x: 63, y: 60, rx: 15, ry: 21, rot: -0.2 },
    legs: [
      [[58, 74], [44, 88], [34, 100]],
      [[62, 75], [78, 90], [92, 98]],
    ],
    arms: [
      [[66, 50], [48, 40], [34, 30]],
      [[70, 50], [88, 42], [100, 30]],
    ],
  },
};

function silhouette(ctx, pose, color, dx = 0, dy = 0) {
  ctx.save();
  ctx.translate(dx, dy);
  ctx.fillStyle = color;
  // Limbs (behind torso).
  for (const leg of pose.legs) stroke(ctx, leg, 12, color);
  for (const arm of pose.arms) stroke(ctx, arm, 9, color);
  // Torso.
  const t = pose.torso;
  ctx.beginPath();
  ctx.ellipse(t.x, t.y, t.rx, t.ry, t.rot, 0, Math.PI * 2);
  ctx.fill();
  // Neck + head (hood).
  stroke(ctx, [[t.x + 4, t.y - 12], pose.head], 14, color);
  ctx.beginPath();
  ctx.arc(pose.head[0], pose.head[1], 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNinja(ctx, pose, frameName) {
  const [hx, hy] = pose.head;
  const t = pose.torso;

  // Shadow aura.
  radialGlow(ctx, 64, 62, 54, PALETTE.navy500, 0.32);

  // Katana scabbard across the back (drawn behind the body).
  stroke(ctx, [[t.x + 14, t.y + 18], [t.x - 18, t.y - 22]], 6, '#1b1414');
  stroke(ctx, [[t.x - 18, t.y - 22], [t.x - 27, t.y - 33]], 5, '#2a2230');
  ctx.fillStyle = PALETTE.gold;
  ctx.save();
  ctx.translate(t.x - 18, t.y - 22);
  ctx.rotate(-0.85);
  ctx.fillRect(-6, -2, 12, 4);
  ctx.restore();

  // Rim-lit silhouette: gold shape, ink shape offset towards the lower left.
  silhouette(ctx, pose, PALETTE.gold);
  silhouette(ctx, pose, '#3a3f66', -1.2, 1);
  silhouette(ctx, pose, PALETTE.ink, -2.6, 2.2);

  // Cloth folds: subtle navy highlights.
  ctx.globalAlpha = 0.5;
  stroke(ctx, [[t.x - 4, t.y - 8], [t.x + 6, t.y + 10]], 2, '#1e2546');
  ctx.globalAlpha = 1;

  // Crimson sash.
  ctx.save();
  ctx.translate(t.x - 2, t.y + 2);
  ctx.rotate(t.rot);
  ctx.fillStyle = PALETTE.crimson;
  ctx.fillRect(-15, 6, 28, 6);
  ctx.fillStyle = PALETTE.crimsonDark;
  ctx.fillRect(-15, 11, 28, 2);
  ctx.restore();

  // Face opening + eye.
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx - 2.6, hy + 2.2, 13, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#d9b48c';
  ctx.fillRect(hx + 1, hy - 1, 14, 6);
  ctx.restore();
  if (frameName === 'hurt') {
    stroke(ctx, [[hx + 3, hy], [hx + 8, hy + 5]], 2, PALETTE.ink);
    stroke(ctx, [[hx + 8, hy], [hx + 3, hy + 5]], 2, PALETTE.ink);
  } else {
    radialGlow(ctx, hx + 6, hy + 2, 7, PALETTE.goldPale, 0.6);
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.ellipse(hx + 6, hy + 2, 2.4, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6dc';
    ctx.fillRect(hx + 6, hy + 1, 1.2, 1.2);
  }

  // Headband with knot at the back of the head.
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx - 2.6, hy + 2.2, 13.2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = PALETTE.crimson;
  ctx.fillRect(hx - 18, hy - 7, 34, 5);
  ctx.fillStyle = PALETTE.crimsonGlow;
  ctx.fillRect(hx - 18, hy - 7, 34, 1.4);
  ctx.restore();
  ctx.fillStyle = PALETTE.crimson;
  ctx.beginPath();
  ctx.arc(hx - 14, hy - 4, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Sword hilt wrap highlights.
  ctx.fillStyle = PALETTE.crimsonDark;
  ctx.save();
  ctx.translate(t.x - 23, t.y - 28);
  ctx.rotate(-0.85);
  for (let i = -4; i <= 4; i += 4) ctx.fillRect(i - 1, -2.5, 2, 5);
  ctx.restore();
}

/** Draws all ninja frames into one texture: key 'ninja', frames 'glide' | 'flap' | 'fall' | 'hurt'. */
export function createNinjaTextures(scene) {
  const cell = NINJA_CELL;
  const { canvas, ctx } = makeCanvas(cell * NINJA_FRAMES.length, cell);
  const frames = [];
  NINJA_FRAMES.forEach((name, i) => {
    ctx.save();
    ctx.translate(i * cell, 0);
    drawNinja(ctx, POSES[name], name);
    ctx.restore();
    frames.push({ name, x: i * cell, y: 0, w: cell, h: cell });
  });
  registerCanvas(scene, 'ninja', canvas, frames);
}
