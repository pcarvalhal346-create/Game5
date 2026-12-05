import { describe, expect, it } from 'vitest';
import { Random } from '../src/engine/core/Random.js';
import { DifficultyCurve } from '../src/engine/obstacles/DifficultyCurve.js';
import { GapGenerator } from '../src/engine/obstacles/GapGenerator.js';
import { apexHeight, minimumFairGap, stepBody } from '../src/engine/physics/FlappyPhysics.js';
import { circleHitsGate } from '../src/engine/collision/shapes.js';
import { GAME_CONFIG } from '../src/games/ninja/config/gameConfig.js';

const cfg = GAME_CONFIG;
const physics = cfg.physics;

function makeGenerator(seed) {
  return new GapGenerator({
    physics,
    field: { top: cfg.layout.fieldTop, bottom: cfg.layout.fieldBottom },
    obstacleWidth: cfg.gates.collisionWidth,
    rng: new Random(seed),
    ...cfg.generator,
  });
}

/**
 * Plays generated levels in the same physics model the game uses, with a
 * look-ahead bot limited to human-like input (at most one tap every 0.12 s).
 * Each frame it compares "tap now" with "wait", each followed by a simple
 * heuristic policy for a short horizon, and keeps whichever survives.
 * Returns gates passed before a crash.
 */
const MIN_TAP_GAP = 0.12;
const HORIZON = 0.7;

function centerAt(g, time) {
  return g.gapCenter + (g.motion ? g.motion.amplitude * Math.sin(g.motion.phase + (time * 2 * Math.PI) / g.motion.period) : 0);
}

function crashed(state, gates, r, half) {
  if (state.y + r > cfg.layout.groundY) return true;
  const px = state.worldX + cfg.layout.playerX;
  for (const g of gates) {
    if (Math.abs(g.x - px) > half + r) continue;
    const c = centerAt(g, state.t);
    if (circleHitsGate(px, state.y, r, g.x, half, c - g.gapSize / 2, c + g.gapSize / 2)) return true;
  }
  return false;
}

function heuristicWantsTap(state, gates, r, half) {
  const px = state.worldX + cfg.layout.playerX;
  const apex = apexHeight(physics);
  const ahead = gates.filter((g) => g.x + half + r > px);
  if (!ahead.length) return state.y > 600;
  const current = ahead.find((g) => g.x - half - r <= px) ?? null;
  const next = current ? ahead[1] ?? current : ahead[0];
  const timeToReach = Math.max(0, (next.x - half - px) / state.speed);
  let target = centerAt(next, state.t + Math.min(timeToReach, 0.35)) + apex * 0.45;
  if (current) {
    // Consider where a moving gap will be over the next flap arc (~0.35 s).
    const cNow = centerAt(current, state.t);
    const cLater = centerAt(current, state.t + 0.35);
    const lo = Math.max(cNow, cLater) - current.gapSize / 2 + r + apex * 1.3 + 6;
    const hi = Math.min(cNow, cLater) + current.gapSize / 2 - r - 4;
    target = Math.min(Math.max(target, lo), Math.max(lo, hi));
  }
  const probe = { y: state.y, vy: state.vy };
  for (let i = 0; i < 3; i++) stepBody(probe, 1 / 60, physics);
  return probe.y > target;
}

function advance(state, tap, dt) {
  if (tap) {
    state.vy = -physics.flapVelocity;
    state.lastTap = state.t;
  }
  stepBody(state, dt, physics);
  state.worldX += state.speed * dt;
  state.t += dt;
}

function survives(start, firstTap, gates, r, half, dt) {
  const s = { ...start };
  advance(s, firstTap, dt);
  if (crashed(s, gates, r, half)) return false;
  for (let k = 0; k < HORIZON / dt; k++) {
    const tap = s.t - s.lastTap >= MIN_TAP_GAP && heuristicWantsTap(s, gates, r, half);
    advance(s, tap, dt);
    if (crashed(s, gates, r, half)) return false;
  }
  return true;
}

function playBot(seed, maxGates) {
  const curve = new DifficultyCurve(cfg.difficulty);
  const gen = makeGenerator(seed);
  const dt = 1 / 60;
  const r = physics.hitboxRadius;
  const half = cfg.gates.collisionWidth / 2;
  const gates = [];
  let x = cfg.layout.playerX + 320;
  let passed = 0;
  const state = { y: 600, vy: 0, t: 0, worldX: 0, lastTap: -1, speed: 0 };
  while (passed < maxGates) {
    while (gates.length < 5) {
      const params = curve.evaluate(passed + gates.length);
      gates.push({ ...gen.next(params), x });
      x += params.spacing;
    }
    state.speed = curve.evaluate(passed).speed;
    const canTap = state.t - state.lastTap >= MIN_TAP_GAP;
    const prefer = canTap && heuristicWantsTap(state, gates, r, half);
    let tap = prefer;
    if (canTap && !survives(state, prefer, gates, r, half, dt) && survives(state, !prefer, gates, r, half, dt)) tap = !prefer;
    advance(state, tap, dt);
    if (crashed(state, gates, r, half)) return { passed, reason: `crash at gate ${gates[0].index}` };
    while (gates.length && gates[0].x + half + r < state.worldX + cfg.layout.playerX) {
      gates.shift();
      passed++;
    }
  }
  return { passed, reason: 'done' };
}

describe('GapGenerator fairness', () => {
  it('never produces a gap smaller than one comfortable flap arc', () => {
    const curve = new DifficultyCurve(cfg.difficulty);
    const gen = makeGenerator(1);
    const min = minimumFairGap(physics);
    for (let i = 0; i < 2000; i++) {
      const g = gen.next(curve.evaluate(i));
      expect(g.gapSize).toBeGreaterThanOrEqual(min);
    }
  });

  it('keeps every gap fully inside the playfield, including moving gates', () => {
    const curve = new DifficultyCurve(cfg.difficulty);
    for (let seed = 1; seed <= 20; seed++) {
      const gen = makeGenerator(seed);
      for (let i = 0; i < 400; i++) {
        const g = gen.next(curve.evaluate(i));
        const a = g.motion ? g.motion.amplitude : 0;
        expect(g.gapCenter - g.gapSize / 2 - a).toBeGreaterThanOrEqual(cfg.layout.fieldTop);
        expect(g.gapCenter + g.gapSize / 2 + a).toBeLessThanOrEqual(cfg.layout.fieldBottom);
      }
    }
  });

  it('limits vertical shifts between consecutive gates to the physical reach', () => {
    const curve = new DifficultyCurve(cfg.difficulty);
    for (let seed = 1; seed <= 20; seed++) {
      const gen = makeGenerator(seed);
      let prev = null;
      for (let i = 0; i < 400; i++) {
        const params = curve.evaluate(i);
        const g = gen.next(params);
        if (prev) {
          const lim = gen.shiftLimits(params, prev.motion?.amplitude ?? 0, g.motion?.amplitude ?? 0);
          const delta = g.gapCenter - prev.gapCenter;
          expect(delta).toBeLessThanOrEqual(lim.down + 1e-6);
          expect(-delta).toBeLessThanOrEqual(lim.up + 1e-6);
        }
        prev = g;
      }
    }
  });

  it('is deterministic for a seed', () => {
    const curve = new DifficultyCurve(cfg.difficulty);
    const a = makeGenerator(42);
    const b = makeGenerator(42);
    for (let i = 0; i < 50; i++) expect(a.next(curve.evaluate(i))).toEqual(b.next(curve.evaluate(i)));
  });

  it('can be completed by a human-paced look-ahead bot for 250 gates on 40 seeds', () => {
    const results = [];
    for (let seed = 1; seed <= 40; seed++) results.push({ seed, ...playBot(seed, 250) });
    const failures = results.filter((r) => r.reason !== 'done');
    expect(failures).toEqual([]);
  });
});
