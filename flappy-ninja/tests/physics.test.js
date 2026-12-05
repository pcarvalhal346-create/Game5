import { describe, expect, it } from 'vitest';
import { apexHeight, minimumFairGap, simulate, stepBody, timeToApex, verticalReach } from '../src/engine/physics/FlappyPhysics.js';
import { GAME_CONFIG } from '../src/games/ninja/config/gameConfig.js';

const P = GAME_CONFIG.physics;

describe('FlappyPhysics', () => {
  it('matches the analytic apex of a single flap within a few pixels', () => {
    const run = simulate(P, timeToApex(P) + 0.05, { tapInterval: 10 });
    expect(-run.minY).toBeGreaterThan(apexHeight(P) - 8);
    expect(-run.minY).toBeLessThan(apexHeight(P) + 2);
  });

  it('clamps to terminal fall speed', () => {
    const s = { y: 0, vy: 0 };
    for (let i = 0; i < 200; i++) stepBody(s, 1 / 60, P);
    expect(s.vy).toBe(P.maxFallSpeed);
  });

  it('reports positive reach that grows with time', () => {
    const a = verticalReach(P, 0.4);
    const b = verticalReach(P, 0.8);
    expect(a.maxRise).toBeGreaterThan(0);
    expect(b.maxRise).toBeGreaterThan(a.maxRise);
    expect(b.maxDrop).toBeGreaterThan(a.maxDrop);
  });

  it('pessimistic start states reduce reach', () => {
    const neutral = verticalReach(P, 0.5);
    const hard = verticalReach(P, 0.5, { riseStartVy: 250, dropStartVy: -300, reactionTime: 0.12 });
    expect(hard.maxRise).toBeLessThan(neutral.maxRise);
    expect(hard.maxDrop).toBeLessThan(neutral.maxDrop);
  });

  it('configured gaps are never below the minimum fair gap', () => {
    expect(GAME_CONFIG.difficulty.gapSize.to).toBeGreaterThanOrEqual(minimumFairGap(P));
  });
});
