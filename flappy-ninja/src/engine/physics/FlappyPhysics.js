/**
 * Pure flappy-movement maths shared by the runtime (via Arcade Physics) and by
 * the procedural generator, which uses it to prove every layout is passable.
 *
 * The integration scheme intentionally matches Phaser Arcade Physics:
 * semi-implicit Euler (velocity first, then position) with a max-velocity clamp.
 * Units: pixels and seconds. +y points down (screen space).
 */

/** Default tuning, overridden per game through config. */
export const DEFAULT_FLAPPY_PHYSICS = Object.freeze({
  gravity: 2300, // px/s²
  flapVelocity: 720, // upward speed applied by a flap (px/s)
  maxFallSpeed: 920, // terminal velocity (px/s)
  maxRiseSpeed: 900,
  hitboxRadius: 22, // player collision circle (px)
  /** Fastest tap rate a typical player sustains comfortably; used for fairness maths. */
  comfortableTapInterval: 0.2, // s
});

/** Advances a {y, vy} state by dt seconds without flapping. Mutates and returns `state`. */
export function stepBody(state, dt, physics) {
  state.vy += physics.gravity * dt;
  if (state.vy > physics.maxFallSpeed) state.vy = physics.maxFallSpeed;
  if (state.vy < -physics.maxRiseSpeed) state.vy = -physics.maxRiseSpeed;
  state.y += state.vy * dt;
  return state;
}

/** Height gained by a single flap from rest (classic ballistic apex). */
export function apexHeight(physics) {
  return (physics.flapVelocity * physics.flapVelocity) / (2 * physics.gravity);
}

/** Seconds from a flap to the apex of its arc. */
export function timeToApex(physics) {
  return physics.flapVelocity / physics.gravity;
}

/**
 * Simulates a flap policy for `duration` seconds.
 * @param {object} physics
 * @param {number} duration seconds
 * @param {object} [options]
 * @param {number} [options.vy=0] initial vertical speed
 * @param {number|null} [options.tapInterval=null] flap every N seconds; null = never flap
 * @param {number} [options.firstTapAt=0] time of the first flap (models reaction time)
 * @param {number} [options.dt=1/60]
 * @returns {{ y:number, vy:number, minY:number, maxY:number }} displacement relative to start
 */
export function simulate(physics, duration, { vy = 0, tapInterval = null, firstTapAt = 0, dt = 1 / 60 } = {}) {
  const s = { y: 0, vy };
  let minY = 0;
  let maxY = 0;
  let nextTap = tapInterval === null ? Infinity : firstTapAt;
  const steps = Math.max(0, Math.round(duration / dt));
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    if (t >= nextTap - 1e-9) {
      s.vy = -physics.flapVelocity;
      nextTap += tapInterval;
    }
    stepBody(s, dt, physics);
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  return { y: s.y, vy: s.vy, minY, maxY };
}

/**
 * How far the player can comfortably travel vertically in `time` seconds.
 * Pessimistic start states model a player who is mid-arc when a transition
 * begins: falling when they need to climb, rising when they need to drop.
 * @param {object} physics
 * @param {number} time seconds
 * @param {object} [options]
 * @param {number} [options.tapInterval]
 * @param {number} [options.riseStartVy=0] vertical speed at the start of a climb (positive = falling)
 * @param {number} [options.dropStartVy=0] vertical speed at the start of a drop (negative = rising)
 * @param {number} [options.reactionTime=0] delay before the first flap of a climb
 * @returns {{ maxRise:number, maxDrop:number }} both positive pixel distances
 */
export function verticalReach(physics, time, { tapInterval = physics.comfortableTapInterval, riseStartVy = 0, dropStartVy = 0, reactionTime = 0 } = {}) {
  const rise = simulate(physics, time, { tapInterval, vy: riseStartVy, firstTapAt: reactionTime });
  const drop = simulate(physics, time, { tapInterval: null, vy: dropStartVy });
  return { maxRise: Math.max(0, -rise.minY), maxDrop: Math.max(0, drop.maxY) };
}

/** Sustained climb rate (px/s) when tapping every `tapInterval` seconds. */
export function sustainedRiseRate(physics, tapInterval = physics.comfortableTapInterval) {
  const cycle = simulate(physics, tapInterval * 6, { tapInterval });
  return Math.max(0, -cycle.y / (tapInterval * 6));
}

/**
 * Smallest gap that still leaves room for one full flap arc plus the hitbox
 * and a safety margin, i.e. a gap a player can hover through.
 */
export function minimumFairGap(physics, margin = 24) {
  return physics.hitboxRadius * 2 + apexHeight(physics) + margin;
}
