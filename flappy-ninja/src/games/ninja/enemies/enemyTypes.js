import { ENEMY_STATS as S } from '../config/enemies.js';
import { Telegraphs } from './Telegraphs.js';
import { clamp } from '../../../engine/core/math.js';

/**
 * Behaviour definitions for the six Phase 2 foes, consumed by
 * modules/enemies/EnemyManager.js. `dt` passed to update() is already scaled by
 * Slow Time. `ctx` (built by GameScene each frame):
 *
 *   { width, height, top, bottom, playerX, player:{x,y}, speed, rng,
 *     gates, fire(spec), telegraphs, sound(name) }
 *
 * Design rules for fairness:
 *  - every ranged attack and charge is announced (telegraph ≥ 0.5 s);
 *  - nothing enters from the left or exits through the player's column;
 *  - traps are placed off the safe line between consecutive gaps.
 */

const towards = (value, target, maxStep) => value + clamp(target - value, -maxStep, maxStep);

function aimAt(from, to, speed) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { vx: (dx / len) * speed, vy: (dy / len) * speed };
}

function releaseTelegraph(enemy, ctx, key = 'warn') {
  if (enemy.data[key]) {
    ctx.telegraphs.release(enemy.data[key]);
    enemy.data[key] = null;
  }
}

/** Ranged attack loop shared by the Rival Ninja and the Oni Warrior. */
function rangedAttack(enemy, dt, ctx, st, { frameIdle, frameAttack, iconOffsetY, projectile }) {
  const s = enemy.sprite;
  const d = enemy.data;
  d.throwTimer -= dt;
  if (d.throwTimer <= st.telegraph) {
    if (!d.warn) {
      d.warn = ctx.telegraphs.icon(s.x, s.y + iconOffsetY);
      s.setFrame(frameAttack);
      ctx.sound('telegraph');
    }
    d.warn.setPosition(s.x, s.y + iconOffsetY).setAlpha(0.4 + 0.6 * Telegraphs.pulse(enemy.t, 5));
  }
  if (d.throwTimer <= 0) {
    releaseTelegraph(enemy, ctx);
    const origin = { x: s.x - 30, y: s.y - 6 };
    const v = aimAt(origin, ctx.player, st.projectileSpeed);
    ctx.fire({ ...projectile, x: origin.x, y: origin.y, vx: v.vx, vy: v.vy, radius: st.projectileRadius });
    ctx.sound(projectile.sound);
    d.throwTimer = st.throwEvery;
    d.poseTimer = 0.2;
  }
  if (d.poseTimer > 0) {
    d.poseTimer -= dt;
    if (d.poseTimer <= 0) s.setFrame(frameIdle);
  }
}

export const ENEMY_TYPES = {
  /** Fast, wobbling flyer. Weak (one shuriken) but comes in numbers. */
  bat: {
    texture: 'enemy-bat',
    radius: S.bat.radius,
    hp: S.bat.hp,
    killValue: S.bat.killValue,
    energy: S.bat.energy,
    spawn(e, ctx) {
      const r = ctx.rng;
      const y = clamp(r.range(ctx.top + 120, ctx.bottom - 160) * 0.7 + ctx.player.y * 0.3, ctx.top + 100, ctx.bottom - 140);
      e.sprite.setPosition(ctx.width + 60, y);
      e.data.baseY = y;
      e.data.phase = r.range(0, Math.PI * 2);
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      s.x -= (ctx.speed + S.bat.speed) * dt;
      s.y = e.data.baseY + Math.sin(e.t * S.bat.wobbleRate + e.data.phase) * S.bat.wobble;
      s.setFrame(Math.floor(e.t * 12) % 2);
    },
  },

  /** Hovers at the right, telegraphs, then throws aimed shuriken; leaves upward. */
  rival: {
    texture: 'enemy-rival',
    radius: S.rival.radius,
    hp: S.rival.hp,
    killValue: S.rival.killValue,
    energy: S.rival.energy,
    spawn(e, ctx) {
      e.sprite.setPosition(ctx.width + 70, clamp(ctx.rng.range(ctx.top + 160, ctx.bottom - 220), ctx.top + 120, ctx.bottom - 200));
      e.data.throwTimer = 1.1;
      e.data.poseTimer = 0;
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      const st = S.rival;
      if (e.state === 'enter' || e.state === 'fight') {
        s.x += (st.holdX - s.x) * Math.min(1, dt * 3);
        s.y = towards(s.y, clamp(ctx.player.y, ctx.top + 120, ctx.bottom - 200), 110 * dt) + Math.sin(e.t * 3) * 0.6;
        if (e.state === 'enter' && Math.abs(s.x - st.holdX) < 30) e.state = 'fight';
        if (e.state === 'fight') rangedAttack(e, dt, ctx, st, { frameIdle: 0, frameAttack: 1, iconOffsetY: -86, projectile: { texture: 'proj-enemy', spin: 14, sound: 'enemyThrow' } });
        if (e.t > st.stay) {
          e.state = 'leave';
          releaseTelegraph(e, ctx);
          s.setFrame(0);
        }
      } else {
        s.y -= 620 * dt;
        s.x += 160 * dt;
        s.rotation -= 6 * dt;
      }
    },
    onDeath: (e, ctx) => releaseTelegraph(e, ctx),
  },

  /** Spinning blade between two gates, kept off the safe line. Deflects shuriken. */
  trap: {
    texture: 'enemy-trap',
    radius: S.trap.radius,
    hp: S.trap.hp,
    killValue: S.trap.killValue,
    energy: S.trap.energy,
    deflects: ['shuriken'],
    /** Only spawnable right after a new gate appears (so its slot is known). */
    canSpawn(ctx) {
      return trapSlot(ctx) !== null;
    },
    spawn(e, ctx) {
      const slot = trapSlot(ctx);
      e.data.side = slot.side;
      e.data.baseY = slot.y;
      e.data.phase = ctx.rng.range(0, Math.PI * 2);
      e.sprite.setPosition(slot.x, slot.y).setScale(0.2);
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      const st = S.trap;
      s.x -= ctx.speed * dt;
      // Moves only AWAY from the safe line: between baseY and baseY + 2A on its side.
      s.y = e.data.baseY + e.data.side * st.amplitude * (1 - Math.cos(e.data.phase + (e.t * Math.PI * 2) / st.period));
      s.rotation -= st.spin * dt;
      if (s.scale < 1) s.setScale(Math.min(1, s.scale + dt * 4));
    },
  },

  /** Phases in and out; only solid (and vulnerable) while visible. Drifts toward the player. */
  spirit: {
    texture: 'enemy-spirit',
    radius: S.spirit.radius,
    hp: S.spirit.hp,
    killValue: S.spirit.killValue,
    energy: S.spirit.energy,
    spawn(e, ctx) {
      e.sprite.setPosition(ctx.width + 60, ctx.rng.range(ctx.top + 160, ctx.bottom - 200)).setBlendMode('ADD');
      e.data.cycle = ctx.rng.range(0, S.spirit.phase);
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      const st = S.spirit;
      s.x -= (ctx.speed + st.speed) * dt;
      s.y = towards(s.y, ctx.player.y, st.homing * 100 * dt);
      const period = st.phase + st.faded;
      const c = (e.t + e.data.cycle) % period;
      const solid = c < st.phase;
      e.harmful = e.vulnerable = solid;
      e.targetable = solid;
      if (solid) s.setAlpha(0.95);
      else if (period - c < 0.35) s.setAlpha(0.25 + 0.5 * Telegraphs.pulse(e.t, 9)); // about to solidify
      else s.setAlpha(0.18);
      s.setScale(1 + Math.sin(e.t * 5) * 0.05);
    },
  },

  /** Announces a lane (tracking, then locking), then charges straight through it. */
  samurai: {
    texture: 'enemy-samurai',
    radius: S.samurai.radius,
    hp: S.samurai.hp,
    killValue: S.samurai.killValue,
    energy: S.samurai.energy,
    spawn(e, ctx) {
      const y = clamp(ctx.player.y, ctx.top + 80, ctx.bottom - 80);
      e.sprite.setPosition(ctx.width + 150, y);
      e.state = 'warn';
      e.harmful = false;
      e.targetable = false;
      e.data.lane = ctx.telegraphs.lane(y, ctx.width);
      e.data.icon = ctx.telegraphs.icon(ctx.width - 44, y);
      e.data.cleanup = () => {
        releaseTelegraph(e, ctx, 'lane');
        releaseTelegraph(e, ctx, 'icon');
      };
      ctx.sound('telegraph');
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      const st = S.samurai;
      if (e.state === 'warn') {
        // Track the player for the first half of the warning, then lock.
        if (e.t < st.telegraph * 0.5) s.y = towards(s.y, clamp(ctx.player.y, ctx.top + 80, ctx.bottom - 80), st.track * 120 * dt);
        const p = Telegraphs.pulse(e.t, e.t < st.telegraph * 0.5 ? 3 : 8);
        e.data.lane.setY(s.y).setAlpha(0.1 + 0.25 * p);
        e.data.icon.setY(s.y).setAlpha(0.5 + 0.5 * p);
        if (e.t >= st.telegraph) {
          e.state = 'charge';
          e.harmful = true;
          e.targetable = true;
          e.data.cleanup();
          ctx.sound('charge');
        }
      } else {
        s.x -= st.chargeSpeed * dt;
      }
    },
  },

  /** Mini-boss: tanky, bobs at the right, lobs telegraphed fireballs, then retreats. */
  oni: {
    texture: 'enemy-oni',
    radius: S.oni.radius,
    hp: S.oni.hp,
    killValue: S.oni.killValue,
    energy: S.oni.energy,
    depth: 11,
    spawn(e, ctx) {
      const mid = (ctx.top + ctx.bottom) / 2;
      e.sprite.setPosition(ctx.width + 110, mid);
      e.data.baseY = mid;
      e.data.throwTimer = 1.6;
      e.data.poseTimer = 0;
      ctx.sound('oniRoar');
    },
    update(e, dt, ctx) {
      const s = e.sprite;
      const st = S.oni;
      if (e.state !== 'leave') {
        s.x += (st.holdX - s.x) * Math.min(1, dt * 1.6);
        s.y = e.data.baseY + Math.sin(e.t * 0.9) * st.bob;
        if (e.state === 'enter' && Math.abs(s.x - st.holdX) < 20) e.state = 'fight';
        if (e.state === 'fight') rangedAttack(e, dt, ctx, st, { frameIdle: 0, frameAttack: 1, iconOffsetY: -120, projectile: { texture: 'proj-fire', spin: 3, sound: 'fireball', blendMode: 'ADD' } });
        if (e.t > st.stay) {
          e.state = 'leave';
          releaseTelegraph(e, ctx);
          s.setFrame(0);
        }
      } else {
        s.x += 260 * dt;
      }
    },
    onDeath: (e, ctx) => releaseTelegraph(e, ctx),
  },
};

/**
 * Where a trap may go: midway between the two newest gates, while the newest
 * one has only just spawned off-screen, pushed beyond the larger half-gap plus a
 * clearance on whichever side has room. Returns null if no fair slot exists now.
 */
export function trapSlot(ctx) {
  const gates = ctx.gates;
  if (gates.length < 2) return null;
  const g2 = gates[gates.length - 1];
  const g1 = gates[gates.length - 2];
  if (g2.x < ctx.width + 10) return null;
  const x = (g1.x + g2.x) / 2;
  const mid = (g1.gapCenter + g2.gapCenter) / 2;
  const sway = Math.max(g1.motion?.amplitude ?? 0, g2.motion?.amplitude ?? 0); // moving gaps
  const half = Math.max(g1.gapSize, g2.gapSize) / 2 + Math.abs(g1.gapCenter - g2.gapCenter) / 2 + sway;
  const offset = half + S.trap.clearance;
  const reach = 2 * S.trap.amplitude + S.trap.radius;
  const options = [];
  if (mid - offset - reach > ctx.top) options.push(-1);
  if (mid + offset + reach < ctx.bottom) options.push(1);
  if (!options.length) return null;
  const side = options.length === 2 ? ctx.rng.pick(options) : options[0];
  return { x, y: mid + side * offset, side };
}
