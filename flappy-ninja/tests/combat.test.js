import { describe, expect, it } from 'vitest';
import { EnergyMeter } from '../src/modules/combat/EnergyMeter.js';
import { AbilitySystem } from '../src/modules/abilities/AbilitySystem.js';
import { pickTarget, leadDirection } from '../src/modules/combat/Targeting.js';
import { EnemyDirector } from '../src/modules/enemies/EnemyDirector.js';
import { Random } from '../src/engine/core/Random.js';
import { ABILITIES } from '../src/games/ninja/config/abilities.js';
import { ENEMY_DIRECTOR } from '../src/games/ninja/config/enemies.js';

describe('EnergyMeter', () => {
  it('clamps, reports deltas and refuses overspending', () => {
    const changes = [];
    const e = new EnergyMeter({ max: 100, onChange: (v, d) => changes.push([v, d]) });
    expect(e.add(130)).toBe(100);
    expect(e.ratio).toBe(1);
    expect(e.spend(120)).toBe(false);
    expect(e.spend(40)).toBe(true);
    expect(e.value).toBe(60);
    expect(e.add(-500)).toBe(-60);
    expect(changes.map((c) => c[0])).toEqual([100, 60, 0]);
    e.add(0); // no change → no event
    expect(changes.length).toBe(3);
  });
});

describe('AbilitySystem', () => {
  const defs = [
    { id: 'dash', cost: 30, cooldown: 2, duration: 0.5, exclusive: true },
    { id: 'slash', cost: 20, cooldown: 1, duration: 0 },
    { id: 'clone', cost: 40, cooldown: 3, duration: 4, exclusive: true },
  ];

  it('spends energy, starts cooldown after the effect, and emits events', () => {
    const events = [];
    const energy = new EnergyMeter({ start: 100 });
    const a = new AbilitySystem(defs, energy, (e, p) => events.push(`${e}:${p.id}${p.reason ? ':' + p.reason : ''}`));
    expect(a.equipped).toBe('dash');
    expect(a.use()).toBe(true);
    expect(energy.value).toBe(70);
    expect(a.isActive('dash')).toBe(true);
    // Cooldown frozen while active.
    a.update(0.3);
    expect(a.cooldownLeft('dash')).toBe(2);
    a.update(0.3); // effect ends at 0.5 s; only the 0.1 s after it counts toward the cooldown
    expect(a.isActive('dash')).toBe(false);
    expect(a.cooldownLeft('dash')).toBeCloseTo(1.9, 5);
    expect(a.use('dash')).toBe(false); // cooling down
    a.update(0.9);
    expect(a.cooldownProgress('dash')).toBeCloseTo(0.5, 5);
    a.update(1.01);
    expect(a.canUse('dash')).toBe(true);
    expect(events).toEqual(['activated:dash', 'ended:dash', 'denied:dash:cooldown', 'ready:dash']);
  });

  it('instant abilities emit activated + ended at once', () => {
    const events = [];
    const a = new AbilitySystem(defs, new EnergyMeter({ start: 100 }), (e, p) => events.push(`${e}:${p.id}`));
    a.use('slash');
    expect(events).toEqual(['activated:slash', 'ended:slash']);
    expect(a.isActive('slash')).toBe(false);
    expect(a.cooldownLeft('slash')).toBe(1);
  });

  it('blocks on energy and on exclusive overlap', () => {
    const energy = new EnergyMeter({ start: 100 });
    const a = new AbilitySystem(defs, energy);
    expect(a.use('clone')).toBe(true);
    expect(a.blockReason('dash')).toBe('busy'); // both exclusive
    expect(a.blockReason('slash')).toBe(null); // not exclusive
    energy.reset(10);
    expect(a.blockReason('slash')).toBe('energy');
    expect(a.blockReason('nope')).toBe('unknown');
    a.cancel('clone');
    expect(a.isActive('clone')).toBe(false);
    a.reset();
    expect(a.cooldownLeft('clone')).toBe(0);
  });

  it('game ability config is complete and sane', () => {
    const ids = ABILITIES.list.map((d) => d.id);
    expect(ids).toEqual(['dash', 'slash', 'clone', 'slow']);
    for (const d of ABILITIES.list) {
      expect(d.cost).toBeGreaterThan(0);
      expect(d.cost).toBeLessThanOrEqual(ABILITIES.energy.max);
      expect(d.cooldown).toBeGreaterThan(0);
      expect(typeof d.name).toBe('string');
      expect(typeof d.icon).toBe('string');
    }
  });
});

describe('Targeting', () => {
  const shooter = { x: 200, y: 600 };
  it('picks the nearest valid target ahead', () => {
    const targets = [
      { x: 150, y: 600, alive: true }, // behind
      { x: 700, y: 600, alive: true },
      { x: 450, y: 650, alive: true }, // best
      { x: 300, y: 600, alive: false },
      { x: 320, y: 600, alive: true, targetable: false },
      { x: 400, y: 1250, alive: true }, // too far vertically
    ];
    expect(pickTarget(shooter, targets)).toBe(targets[2]);
    expect(pickTarget(shooter, [])).toBe(null);
  });

  it('leads moving targets so the projectile meets them', () => {
    const target = { x: 600, y: 600, vx: -300, vy: 120 };
    const speed = 1200;
    const d = leadDirection(shooter, target, speed);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 6);
    // Simulate: projectile and target positions after the intercept time are close.
    let best = Infinity;
    for (let t = 0; t < 1; t += 0.002) {
      const px = shooter.x + d.x * speed * t;
      const py = shooter.y + d.y * speed * t;
      const tx = target.x + target.vx * t;
      const ty = target.y + target.vy * t;
      best = Math.min(best, Math.hypot(px - tx, py - ty));
    }
    expect(best).toBeLessThan(6);
  });
});

describe('EnemyDirector', () => {
  const config = {
    types: {
      a: { unlockAt: 5, weight: 1 },
      b: { unlockAt: 10, weight: 1, maxAlive: 1 },
    },
    pacing: { firstDelay: 1, firstAt: 5, rampLength: 20, interval: { from: 3, to: 1 }, maxAlive: { from: 1, to: 3 }, jitter: 0 },
  };

  it('stays quiet before firstAt and introduces new types first', () => {
    const d = new EnemyDirector({ ...config, rng: new Random(1) });
    expect(d.update(10, 0, () => 0)).toBe(null);
    expect(d.update(1.01, 5, () => 0)).toEqual({ type: 'a', intro: true });
    expect(d.update(3.01, 10, () => 0)).toEqual({ type: 'b', intro: true });
    const next = d.update(5, 12, () => 0);
    expect(next.intro).toBe(false);
  });

  it('respects global and per-type caps', () => {
    const d = new EnemyDirector({ ...config, rng: new Random(2) });
    expect(d.update(2, 5, () => 1)).toBe(null); // maxAlive 1 at start of ramp
    expect(d.timer).toBeLessThanOrEqual(0.6);
    // At progress 25 maxAlive is 3; b already has 1 alive → only a may spawn.
    for (let i = 0; i < 20; i++) {
      const r = d.update(5, 25, (id) => (id === 'b' ? 1 : id ? 0 : 1));
      if (r) expect(r.type).toBe('a');
    }
  });

  it('interval ramps toward the target', () => {
    const d = new EnemyDirector({ ...config, rng: new Random(3) });
    expect(d.params(5).interval).toBe(3);
    expect(d.params(25).interval).toBe(1);
    expect(d.params(100).maxAlive).toBe(3);
  });

  it('game enemy roster introduces all six foes by order of unlock', () => {
    const ids = Object.keys(ENEMY_DIRECTOR.types);
    expect(ids.length).toBe(6);
    const unlocks = ids.map((id) => ENEMY_DIRECTOR.types[id].unlockAt);
    expect([...unlocks].sort((x, y) => x - y)).toEqual(unlocks);
    const d = new EnemyDirector({ ...ENEMY_DIRECTOR, rng: new Random(7) });
    const seen = [];
    for (let progress = 0; progress < 120; progress += 0.25) {
      const r = d.update(0.25, progress, () => 0);
      if (r?.intro) seen.push(r.type);
    }
    expect(seen).toEqual(ids);
  });
});

describe('Shuriken trap placement', async () => {
  const { trapSlot } = await import('../src/games/ninja/enemies/enemyTypes.js');
  const { ENEMY_STATS } = await import('../src/games/ninja/config/enemies.js');
  const ctx = (gates, seed = 1) => ({ gates, width: 720, top: 70, bottom: 1130, rng: new Random(seed) });

  it('waits until the newest gate has just spawned off-screen', () => {
    expect(trapSlot(ctx([{ x: 400, gapCenter: 600, gapSize: 260 }, { x: 700, gapCenter: 600, gapSize: 260 }]))).toBe(null);
    expect(trapSlot(ctx([{ x: 400, gapCenter: 600, gapSize: 260 }]))).toBe(null);
  });

  it('never intrudes into the corridor between consecutive gaps', () => {
    const rng = new Random(42);
    const st = ENEMY_STATS.trap;
    for (let i = 0; i < 500; i++) {
      const gapSize = rng.range(240, 330);
      const c1 = rng.range(250, 950);
      const c2 = c1 + rng.range(-330, 330);
      const amp = rng.chance(0.4) ? rng.range(30, 70) : 0;
      const g1 = { x: 450, gapCenter: c1, gapSize, motion: amp ? { amplitude: amp } : undefined };
      const g2 = { x: 840, gapCenter: Math.min(1000, Math.max(200, c2)), gapSize };
      const slot = trapSlot(ctx([g1, g2], i));
      if (!slot) continue;
      // Closest the blade ever gets to the midpoint of the line between the gaps (its edge, not its centre).
      const mid = (g1.gapCenter + g2.gapCenter) / 2;
      const nearest = Math.abs(slot.y - mid) - st.radius;
      const corridor = gapSize / 2 + Math.abs(g1.gapCenter - g2.gapCenter) / 2 + amp;
      expect(nearest).toBeGreaterThanOrEqual(corridor + st.clearance - st.radius - 1e-9);
      expect(nearest).toBeGreaterThan(corridor + 30);
      // Fully inside the playfield over its whole sweep.
      const far = slot.y + slot.side * (2 * st.amplitude + st.radius);
      expect(far).toBeGreaterThan(70);
      expect(far).toBeLessThan(1130);
    }
  });
});
