import { deepFreeze } from '../../../engine/core/deepMerge.js';

/**
 * Flappy Ninja tuning. Every gameplay number lives here (or in the other files
 * of this folder) instead of in scene code, so balancing never requires
 * touching logic. Engine modules receive the relevant sub-objects.
 */
export const GAME_CONFIG = deepFreeze({
  width: 720,
  height: 1280,

  layout: {
    playerX: 210, // fixed screen x of the ninja
    ceilingY: 24, // non-lethal ceiling
    groundY: 1150, // lethal ground line (top of the ground strip)
    fieldTop: 70, // vertical band in which gaps are generated
    fieldBottom: 1130,
    spawnX: 820, // gates are created off-screen to the right
    despawnX: -140,
  },

  /** Flappy physics (px, seconds). See engine/physics/FlappyPhysics.js. */
  physics: {
    gravity: 2300,
    flapVelocity: 720,
    maxFallSpeed: 920,
    maxRiseSpeed: 900,
    hitboxRadius: 22,
    comfortableTapInterval: 0.2,
  },

  /** Gates (bamboo bundles). */
  gates: {
    visualWidth: 132,
    collisionWidth: 100, // a few forgiving pixels on each side
    capForgiveness: 8, // extra vertical forgiveness at the cut ends
    firstGateDelay: 1.15, // s of free flight before the first gate reaches the ninja
    nearMissDistance: 20, // px of clearance (hitbox to edge) that counts as a near miss
  },

  generator: {
    safety: 0.65, // share of the theoretical vertical reach a layout may demand
    edgeMargin: 36,
    gateSpeedFactor: 0.3,
    slackUse: 0.6,
    movingGapBonus: 0.5,
    riseStartVy: 250,
    dropStartVy: -300,
    reactionTime: 0.12,
  },

  /** Difficulty ramps by gates passed. See engine/obstacles/DifficultyCurve.js. */
  difficulty: {
    speed: { from: 285, to: 405, length: 70, ease: 'smooth', overtime: 0.4, limit: 450 },
    spacing: { from: 450, to: 375, length: 70, ease: 'smooth' },
    gapSize: { from: 330, to: 244, length: 80, ease: 'easeOut' },
    maxShift: { from: 220, to: 330, length: 60 },
    movingChance: { from: 0, to: 0.4, startAt: 12, length: 60, ease: 'linear' },
    moveAmplitude: { from: 30, to: 70, startAt: 12, length: 60 },
    movePeriod: { from: 2.8, to: 2.2, startAt: 12, length: 60 },
    coinChance: { from: 0.75, to: 0.5, length: 80 },
    arcCoinChance: { from: 0.35, to: 0.6, length: 40 },
  },

  scoring: {
    points: { gate: 10, nearMiss: 15, coin: 5, kill: 10 }, // kill × enemy killValue
    combo: {
      window: 3.0,
      styleActions: ['nearMiss', 'coin', 'kill'],
      tiers: [
        { at: 0, multiplier: 1 },
        { at: 5, multiplier: 2 },
        { at: 12, multiplier: 3 },
        { at: 22, multiplier: 4 },
        { at: 35, multiplier: 5 },
      ],
    },
  },

  coins: {
    radius: 17, // pickup radius (generous)
    spacing: 46,
  },

  feel: {
    hitStopMs: 90,
    deathShakeMs: 320,
    deathShakeIntensity: 0.018,
    flapShake: 0,
    gameOverDelayMs: 900,
    restartInputLockMs: 350,
    resumeCountdown: 3,
  },
});
