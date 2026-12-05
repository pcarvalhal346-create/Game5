import * as Phaser from 'phaser';

/**
 * Generic enemy runtime: pooling per type, update dispatch, damage and death.
 * Behaviour lives in game-supplied type definitions:
 *
 *   {
 *     texture, frame?, radius, hp, points, energy, lethal?: true,
 *     spawn(enemy, ctx, params), update(enemy, dt, ctx) -> optional 'remove',
 *     onDamage?(enemy, ctx), onDeath?(enemy, ctx)
 *   }
 *
 * `enemy.vulnerable` / `enemy.harmful` / `enemy.targetable` can be toggled by
 * behaviours (e.g. a phasing spirit is none of them while faded). `enemy.x/y`
 * mirror the sprite after each update (for Targeting).
 *
 * Events: 'spawned' {enemy}, 'damaged' {enemy, source}, 'killed' {enemy, source}
 */
export class EnemyManager {
  constructor(scene, { types, layer, colliders, bounds, emit = () => {} }) {
    this.scene = scene;
    this.types = types;
    this.layer = layer;
    this.colliders = colliders;
    this.bounds = bounds;
    this.emit = emit;
    this.free = new Map();
    this.alive = [];
  }

  create(typeId) {
    const def = this.types[typeId];
    const sprite = this.scene.physics.add.sprite(-500, -500, def.texture, def.frame ?? 0);
    sprite.body.setAllowGravity(false);
    sprite.body.moves = false;
    sprite.setDepth(def.depth ?? 12);
    this.layer.add(sprite);
    this.colliders.push(sprite);
    const enemy = { sprite, typeId, def, alive: false, data: {} };
    sprite.setData('enemy', enemy);
    return enemy;
  }

  spawn(typeId, ctx, params = {}) {
    const def = this.types[typeId];
    const list = this.free.get(typeId) ?? [];
    const enemy = list.pop() ?? this.create(typeId);
    const s = enemy.sprite;
    s.setVisible(true).setActive(true).setAlpha(1).setScale(def.scale ?? 1).setRotation(0).setFlipX(false).clearTint();
    s.setFrame(def.frame ?? 0);
    s.body.enable = true;
    const r = def.radius / (def.scale ?? 1);
    s.body.setCircle(r, s.width / 2 - r, s.height / 2 - r);
    Object.assign(enemy, { alive: true, hp: def.hp, t: 0, vx: 0, vy: 0, vulnerable: true, harmful: true, targetable: true, state: 'enter', data: {} });
    def.spawn(enemy, ctx, params);
    enemy.x = s.x;
    enemy.y = s.y;
    this.alive.push(enemy);
    this.emit('spawned', { enemy, intro: !!params.intro });
    return enemy;
  }

  count(typeId) {
    if (!typeId) return this.alive.length;
    let n = 0;
    for (const e of this.alive) if (e.typeId === typeId) n++;
    return n;
  }

  update(dt, ctx) {
    const b = this.bounds;
    for (let i = this.alive.length - 1; i >= 0; i--) {
      const e = this.alive[i];
      const step = dt * (ctx.timeScale ?? 1);
      e.t += step;
      const x0 = e.sprite.x;
      const y0 = e.sprite.y;
      const result = e.def.update(e, step, ctx);
      // Velocity estimate for aiming (px/s, unscaled time).
      if (dt > 0) {
        e.vx = (e.sprite.x - x0) / dt;
        e.vy = (e.sprite.y - y0) / dt;
      }
      const s = e.sprite;
      e.x = s.x;
      e.y = s.y;
      if (result === 'remove' || s.x < b.left || s.x > b.right || s.y < b.top || s.y > b.bottom) this.release(i);
    }
  }

  /** @returns {boolean} true if the enemy died */
  damage(enemy, amount, source, ctx) {
    if (!enemy.alive || !enemy.vulnerable) return false;
    enemy.hp -= amount;
    if (enemy.hp <= 0) {
      this.kill(enemy, source, ctx);
      return true;
    }
    enemy.def.onDamage?.(enemy, ctx);
    const s = enemy.sprite;
    // White hit flash (Phaser 4 tint modes replace v3's setTintFill).
    s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(80, () => enemy.alive && s.clearTint());
    this.emit('damaged', { enemy, source });
    return false;
  }

  kill(enemy, source, ctx) {
    if (!enemy.alive) return;
    enemy.def.onDeath?.(enemy, ctx);
    this.emit('killed', { enemy, source, x: enemy.sprite.x, y: enemy.sprite.y });
    const i = this.alive.indexOf(enemy);
    if (i >= 0) this.release(i);
  }

  release(i) {
    const e = this.alive[i];
    this.alive.splice(i, 1);
    e.alive = false;
    e.data.cleanup?.();
    e.sprite.setVisible(false).setActive(false);
    e.sprite.body.enable = false;
    e.sprite.stop?.();
    if (!this.free.has(e.typeId)) this.free.set(e.typeId, []);
    this.free.get(e.typeId).push(e);
  }

  forEachAlive(fn) {
    for (const e of [...this.alive]) fn(e);
  }

  clear() {
    while (this.alive.length) this.release(this.alive.length - 1);
  }
}
