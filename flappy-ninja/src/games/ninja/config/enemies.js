import { deepFreeze } from '../../../engine/core/deepMerge.js';

/**
 * Enemy roster tuning (Phase 2). Behaviour code: games/ninja/enemies/enemyTypes.js.
 * Progress = gates passed. Every foe is introduced alone first (EnemyDirector
 * forces the first spawn of a newly unlocked type and the game shows its name).
 *
 * `killValue` × scoring.points.kill = base points. `energy` = shadow energy on kill.
 */
export const ENEMY_STATS = deepFreeze({
  bat: { name: 'DEMON BAT', hp: 1, radius: 26, killValue: 2, energy: 8, speed: 130, wobble: 46, wobbleRate: 4.2 },
  rival: {
    name: 'RIVAL NINJA',
    hp: 2,
    radius: 34,
    killValue: 4,
    energy: 14,
    holdX: 560,
    stay: 3.6,
    throwEvery: 1.6,
    telegraph: 0.5,
    projectileSpeed: 430,
    projectileRadius: 13,
  },
  trap: { name: 'SHURIKEN TRAP', hp: 2, radius: 30, killValue: 3, energy: 10, clearance: 92, amplitude: 70, period: 2.4, spin: 9 },
  spirit: { name: 'SHADOW SPIRIT', hp: 1, radius: 32, killValue: 4, energy: 14, speed: 110, phase: 1.3, faded: 1.0, homing: 0.9 },
  samurai: { name: 'FLYING SAMURAI', hp: 2, radius: 38, killValue: 5, energy: 16, telegraph: 0.9, chargeSpeed: 880, track: 2.2 },
  oni: {
    name: 'ONI WARRIOR',
    hp: 6,
    radius: 62,
    killValue: 12,
    energy: 30,
    holdX: 585,
    stay: 8,
    throwEvery: 2.2,
    telegraph: 0.65,
    projectileSpeed: 360,
    projectileRadius: 20,
    bob: 150,
  },
});

/** EnemyDirector config: when / what spawns. */
export const ENEMY_DIRECTOR = deepFreeze({
  types: {
    bat: { unlockAt: 6, weight: 3 },
    rival: { unlockAt: 15, weight: 2, maxAlive: 1 },
    trap: { unlockAt: 24, weight: 2, maxAlive: 2 },
    spirit: { unlockAt: 34, weight: 1.5, weightGrowth: 0.02, maxAlive: 2 },
    samurai: { unlockAt: 46, weight: 1.2, weightGrowth: 0.02, maxAlive: 1 },
    oni: { unlockAt: 60, weight: 0.5, weightGrowth: 0.01, maxAlive: 1 },
  },
  pacing: {
    firstDelay: 0.5,
    firstAt: 6,
    rampLength: 70,
    interval: { from: 4.2, to: 1.9 },
    maxAlive: { from: 1, to: 3 },
    jitter: 0.3,
  },
});
