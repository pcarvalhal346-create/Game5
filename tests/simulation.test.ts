import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../src/core/Config';
import { Simulation } from '../src/core/Simulation';
import { ColliderType, colliderDistance, createCollider, distToPolygon, makeCCW } from '../src/systems/Collision';
import { ComboSystem } from '../src/systems/ComboSystem';
import { difficultyAt } from '../src/systems/ProceduralGenerator';
import { Rng, hashString } from '../src/core/Random';
import { Bot } from './bot';

describe('collision primitives', () => {
  it('computes signed distance to a circle', () => {
    const c = createCollider();
    c.type = ColliderType.Circle;
    c.ax = 1;
    c.ay = 1;
    c.r = 0.5;
    expect(colliderDistance(c, 1, 1, 0)).toBeCloseTo(-0.5);
    expect(colliderDistance(c, 3, 1, 0)).toBeCloseTo(1.5);
  });

  it('computes signed distance to a convex polygon in any winding', () => {
    const pts = new Float64Array([0, 0, 0, 2, 2, 2, 2, 0]); // clockwise square
    makeCCW(pts, 4);
    expect(distToPolygon(1, 1, pts, 4)).toBeCloseTo(-1);
    expect(distToPolygon(3, 1, pts, 4)).toBeCloseTo(1);
    expect(distToPolygon(3, 3, pts, 4)).toBeCloseTo(Math.SQRT2);
  });

  it('applies the vertical offset only to moving colliders', () => {
    const c = createCollider();
    c.type = ColliderType.Capsule;
    c.ax = 0;
    c.ay = 0;
    c.bx = 0;
    c.by = 1;
    c.r = 0.1;
    expect(colliderDistance(c, 0, 3, 2)).toBeCloseTo(1.9);
    c.moving = true;
    expect(colliderDistance(c, 0, 3, 2)).toBeCloseTo(-0.1);
  });
});

describe('physics', () => {
  it('is deterministic for a given seed and input sequence', () => {
    const run = () => {
      const sim = new Simulation();
      sim.reset(1234, 0, 0, false);
      for (let i = 0; i < 2000 && sim.alive; i++) {
        if (i % 33 === 0) sim.flap();
        sim.step(PHYSICS.step);
      }
      return [sim.body.x, sim.body.y, sim.score.stats.score, sim.alive];
    };
    expect(run()).toEqual(run());
  });

  it('falls without input and dies on the floor', () => {
    const sim = new Simulation();
    sim.reset(5, 0, 0, false);
    let steps = 0;
    while (sim.alive && steps < 2000) {
      sim.step(PHYSICS.step);
      steps++;
    }
    expect(sim.alive).toBe(false);
    expect(sim.body.y).toBeLessThan(-3.5);
  });

  it('uses a hitbox smaller than the visual size', () => {
    expect(PHYSICS.batRadius).toBeLessThan(PHYSICS.batVisualRadius * 0.75);
  });
});

describe('procedural generation', () => {
  it('produces identical courses for identical seeds (daily challenge)', () => {
    const a = new Simulation();
    const b = new Simulation();
    a.reset(hashString('2026-12-05'), 0, 0, true);
    b.reset(hashString('2026-12-05'), 0, 0, true);
    const ga = a.obstacles.active.map((o) => [o.type, o.x.toFixed(4), o.gapY.toFixed(4)]);
    const gb = b.obstacles.active.map((o) => [o.type, o.x.toFixed(4), o.gapY.toFixed(4)]);
    expect(ga).toEqual(gb);
  });

  it('keeps corridors wide enough and inside the cave', () => {
    const sim = new Simulation();
    sim.reset(99, 0, 0, false);
    const gen = sim.obstacles.generator;
    const o = sim.obstacles.active[0];
    for (let i = 0; i < 400; i++) {
      gen.next(o);
      expect(o.gapSize).toBeGreaterThan(PHYSICS.batRadius * 2 + 1.5);
      expect(o.gapY + o.gapSize / 2 + Math.abs(o.moveAmp)).toBeLessThan(gen.profile.ceil(o.x));
      expect(o.gapY - o.gapSize / 2 - Math.abs(o.moveAmp)).toBeGreaterThan(gen.profile.floor(o.x));
      // The corridor centre must be free of colliders at every phase of motion.
      for (const phase of [-1, 0, 1]) {
        for (let c = 0; c < o.colliderCount; c++) {
          const d = colliderDistance(o.colliders[c], o.x, o.gapY + phase * o.moveAmp, phase * o.moveAmp);
          expect(d).toBeGreaterThan(PHYSICS.batRadius);
        }
      }
    }
  });

  it('introduces obstacle types progressively', () => {
    const sim = new Simulation();
    sim.reset(7, 0, 0, false);
    const gen = sim.obstacles.generator;
    const o = sim.obstacles.active[0];
    gen.reset(7, 0, 0);
    const firstSeen = new Map<string, number>();
    for (let i = 0; i < 120; i++) {
      gen.next(o);
      if (!firstSeen.has(o.type)) firstSeen.set(o.type, i);
    }
    expect(firstSeen.get('spikes')).toBe(0);
    expect(firstSeen.get('creatures')).toBeGreaterThanOrEqual(44);
    expect(firstSeen.size).toBe(9);
  });

  it('ramps difficulty monotonically', () => {
    let prev = difficultyAt(0);
    for (let g = 1; g < 150; g++) {
      const d = difficultyAt(g);
      expect(d.speed).toBeGreaterThanOrEqual(prev.speed);
      expect(d.gap).toBeLessThanOrEqual(prev.gap);
      prev = d;
    }
  });

  it('generates courses that an autopilot can always complete', () => {
    const rng = new Rng(2024);
    const seeds = Array.from({ length: 24 }, () => Math.floor(rng.next() * 1e9));
    const failures: string[] = [];
    for (const [i, seed] of seeds.entries()) {
      const sim = new Simulation();
      sim.reset(seed, i % 7, 0, false);
      const gates = new Bot(sim).play(140);
      if (gates < 140) {
        const o = sim.obstacles.nextAhead(sim.body.x - 1);
        failures.push(`seed ${seed} biome ${i % 7}: died at gate ${gates} (${o?.type}) y=${sim.body.y.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  }, 120000);
});

describe('combo system', () => {
  it('raises the multiplier with consecutive perfect gates', () => {
    const c = new ComboSystem();
    for (let i = 0; i < 6; i++) c.registerGate(true, false);
    expect(c.multiplier).toBe(3);
    c.registerGate(false, false);
    expect(c.multiplier).toBe(2);
    expect(c.chain).toBe(0);
  });

  it('awards echo combos and super echo milestones', () => {
    const c = new ComboSystem();
    let combos = 0;
    let supers = 0;
    for (let i = 0; i < 20; i++) {
      const out = c.registerGate(i % 2 === 0, i % 2 === 1);
      if (out.echoCombo) combos++;
      if (out.superEcho) supers++;
    }
    expect(combos).toBe(4);
    expect(supers).toBe(2);
  });
});
