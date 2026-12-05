import { describe, expect, it } from 'vitest';
import { ScoreSystem } from '../src/engine/scoring/ScoreSystem.js';
import { createPassageState, updateGatePassage } from '../src/engine/collision/GateTracker.js';
import { circleHitsGate } from '../src/engine/collision/shapes.js';
import { applyRunToStats } from '../src/engine/progression/StatsTracker.js';
import { GAME_CONFIG } from '../src/games/ninja/config/gameConfig.js';

describe('ScoreSystem', () => {
  it('adds base points and builds a combo only from style actions', () => {
    const s = new ScoreSystem(GAME_CONFIG.scoring);
    s.add('gate');
    expect(s.score).toBe(10);
    expect(s.combo).toBe(0);
    s.add('coin');
    expect(s.combo).toBe(1);
    expect(s.score).toBe(15);
  });

  it('raises the multiplier at tier thresholds and emits events', () => {
    const events = [];
    const s = new ScoreSystem(GAME_CONFIG.scoring, (e, p) => events.push([e, p]));
    for (let i = 0; i < 5; i++) s.add('nearMiss');
    expect(s.multiplier).toBe(2);
    expect(events.some(([e]) => e === 'comboTier')).toBe(true);
    const before = s.score;
    s.add('gate');
    expect(s.score - before).toBe(20);
  });

  it('breaks the chain after the combo window', () => {
    const events = [];
    const s = new ScoreSystem(GAME_CONFIG.scoring, (e) => events.push(e));
    s.add('coin');
    s.update(GAME_CONFIG.scoring.combo.window - 0.1);
    expect(s.combo).toBe(1);
    s.update(0.2);
    expect(s.combo).toBe(0);
    expect(s.multiplier).toBe(1);
    expect(events).toContain('comboBreak');
    expect(s.bestCombo).toBe(1);
  });
});

describe('Gate passage and collision helpers', () => {
  const gate = () => ({ x: 300, halfWidth: 50, gapTop: 400, gapBottom: 650, passage: createPassageState() });

  it('reports a pass once, with a near miss when the hitbox grazes an edge', () => {
    const g = gate();
    const r = 22;
    let result = null;
    for (let x = 200; x <= 420; x += 5) {
      const res = updateGatePassage(g, { x, y: 400 + r + 10, radius: r }, 20);
      if (res) {
        expect(result).toBeNull();
        result = res;
      }
    }
    expect(result).toEqual({ clearance: 10, nearMiss: true });
  });

  it('a centred pass is not a near miss', () => {
    const g = gate();
    let result = null;
    for (let x = 200; x <= 420; x += 5) result = updateGatePassage(g, { x, y: 525, radius: 22 }, 20) ?? result;
    expect(result.nearMiss).toBe(false);
  });

  it('circle vs gate collision', () => {
    expect(circleHitsGate(300, 525, 22, 300, 50, 400, 650)).toBe(false);
    expect(circleHitsGate(300, 410, 22, 300, 50, 400, 650)).toBe(true);
    expect(circleHitsGate(300, 640, 22, 300, 50, 400, 650)).toBe(true);
    expect(circleHitsGate(200, 300, 22, 300, 50, 400, 650)).toBe(false);
  });
});

describe('applyRunToStats', () => {
  it('accumulates totals and tracks bests', () => {
    const stats = {};
    const run = { score: 120, coins: 7, nearMisses: 3, gates: 9, bestCombo: 6, durationMs: 15000 };
    expect(applyRunToStats(stats, run)).toEqual({ newBest: true, previousBest: 0 });
    expect(applyRunToStats(stats, { ...run, score: 50 })).toEqual({ newBest: false, previousBest: 120 });
    expect(stats).toMatchObject({ runs: 2, bestScore: 120, coins: 14, lifetimeCoins: 14, nearMisses: 6, gatesPassed: 18, bestGates: 9, bestCombo: 6, playTimeMs: 30000 });
  });
});
