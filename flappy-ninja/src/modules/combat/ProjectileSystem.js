import { Pool } from '../../engine/core/Pool.js';

/**
 * Pooled, kinematically moved projectiles with Arcade circle bodies (for overlaps).
 * Each projectile: { sprite, vx, vy, spin, life, alive, damage, owner, data }.
 */
export class ProjectileSystem {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} o
   * @param {Phaser.GameObjects.Layer} o.layer
   * @param {Array} o.colliders array used by the scene's overlap registrations
   * @param {{left:number,right:number,top:number,bottom:number}} o.bounds despawn rectangle
   * @param {number} [o.prewarm=8]
   */
  constructor(scene, { layer, colliders, bounds, prewarm = 8, depth = 15 }) {
    this.scene = scene;
    this.bounds = bounds;
    this.active = [];
    this.pool = new Pool({
      prewarm,
      factory: () => {
        const sprite = scene.physics.add.sprite(-500, -500, '__WHITE');
        sprite.body.setAllowGravity(false);
        sprite.body.moves = false;
        sprite.setDepth(depth);
        layer.add(sprite);
        colliders.push(sprite);
        const p = { sprite, alive: false };
        sprite.setData('projectile', p);
        return p;
      },
      onRelease: (p) => {
        p.alive = false;
        p.sprite.setVisible(false).setActive(false);
        p.sprite.body.enable = false;
      },
    });
  }

  /**
   * @param {object} o
   * @param {string} o.texture
   * @param {number} o.x
   * @param {number} o.y
   * @param {number} o.vx px/s
   * @param {number} o.vy px/s
   * @param {number} o.radius collision radius
   */
  fire({ texture, x, y, vx, vy, radius, spin = 0, life = 4, damage = 1, owner = null, scale = 1, blendMode = 'NORMAL', data = null }) {
    const p = this.pool.obtain();
    const s = p.sprite;
    s.setTexture(texture).setPosition(x, y).setScale(scale).setRotation(0).setAlpha(1).setVisible(true).setActive(true).setBlendMode(blendMode);
    s.body.enable = true;
    const r = radius / scale;
    s.body.setCircle(r, s.width / 2 - r, s.height / 2 - r);
    Object.assign(p, { vx, vy, spin, life, damage, owner, data, alive: true });
    this.active.push(p);
    return p;
  }

  /** @param {number} dt @param {number} [timeScale=1] scales movement (Slow Time) */
  update(dt, timeScale = 1) {
    const b = this.bounds;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      const s = p.sprite;
      const step = dt * timeScale;
      s.x += p.vx * step;
      s.y += p.vy * step;
      s.rotation += p.spin * step;
      p.life -= dt;
      if (!p.alive || p.life <= 0 || s.x < b.left || s.x > b.right || s.y < b.top || s.y > b.bottom) this.removeAt(i);
    }
  }

  kill(p) {
    p.alive = false;
    const i = this.active.indexOf(p);
    if (i >= 0) this.removeAt(i);
  }

  removeAt(i) {
    const p = this.active[i];
    this.active.splice(i, 1);
    this.pool.release(p);
  }

  forEach(fn) {
    for (const p of this.active) fn(p);
  }

  clear() {
    while (this.active.length) this.removeAt(this.active.length - 1);
  }
}
