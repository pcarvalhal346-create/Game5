import { HEX } from '../config/palette.js';

/**
 * Verlet-simulated cloth ribbon drawn with a Graphics object. Reacts to the
 * ninja's movement and to the "wind" of the scrolling world.
 */
export class Scarf {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} [options]
   */
  constructor(scene, { tails = [{ segments: 12, length: 8, width: 7, phase: 0 }, { segments: 8, length: 7, width: 5, phase: 1.7 }] } = {}) {
    this.scene = scene;
    this.graphics = scene.add.graphics();
    this.time = 0;
    this.tails = tails.map((t) => ({
      ...t,
      points: Array.from({ length: t.segments + 1 }, () => ({ x: 0, y: 0, px: 0, py: 0 })),
    }));
    this.initialised = false;
  }

  reset(x, y) {
    for (const tail of this.tails) {
      tail.points.forEach((p, i) => {
        p.x = p.px = x - i * tail.length;
        p.y = p.py = y;
      });
    }
    this.initialised = true;
  }

  /**
   * @param {number} dt
   * @param {number} ax anchor x (headband knot)
   * @param {number} ay anchor y
   * @param {number} wind leftward air speed (px/s), e.g. world scroll speed
   */
  update(dt, ax, ay, wind) {
    if (!this.initialised) this.reset(ax, ay);
    this.time += dt;
    const step = Math.min(dt, 1 / 30);
    const windForce = -(240 + wind * 1.9);
    for (const tail of this.tails) {
      const pts = tail.points;
      pts[0].x = ax;
      pts[0].y = ay;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        const vx = (p.x - p.px) * 0.9;
        const vy = (p.y - p.py) * 0.9;
        p.px = p.x;
        p.py = p.y;
        const flutter = Math.sin(this.time * 13 + i * 0.75 + tail.phase) * (160 + wind * 0.8) * (i / pts.length);
        p.x += vx + windForce * step * step;
        p.y += vy + (520 + flutter) * step * step;
      }
      for (let iter = 0; iter < 4; iter++) {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.0001;
          const diff = (d - tail.length) / d;
          if (i === 1) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else {
            a.x += dx * diff * 0.5;
            a.y += dy * diff * 0.5;
            b.x -= dx * diff * 0.5;
            b.y -= dy * diff * 0.5;
          }
        }
        pts[0].x = ax;
        pts[0].y = ay;
      }
    }
    this.draw();
  }

  draw() {
    const g = this.graphics;
    g.clear();
    for (const tail of this.tails) this.drawRibbon(g, tail);
  }

  drawRibbon(g, tail) {
    const pts = tail.points;
    const n = pts.length;
    const left = [];
    const right = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      let nx = -(b.y - a.y);
      let ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const w = tail.width * (1 - (i / n) * 0.65) * 0.5;
      left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
      right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }
    const outline = left.concat(right.reverse());
    g.fillStyle(HEX.crimsonDark, 1);
    g.fillPoints(outline.map((p) => ({ x: p.x - 0.8, y: p.y + 1.2 })), true);
    g.fillStyle(HEX.crimson, 1);
    g.fillPoints(outline, true);
    // Highlight along the upper edge.
    g.lineStyle(1.4, HEX.crimsonGlow, 0.8);
    g.beginPath();
    g.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) g.lineTo(left[i].x, left[i].y);
    g.strokePath();
  }

  destroy() {
    this.graphics.destroy();
  }
}
