/**
 * Central tuning values. Everything that affects game feel lives here so it can
 * be tweaked without touching the systems themselves.
 */
export const PHYSICS = {
  /** Fixed simulation timestep (seconds). */
  step: 1 / 120,
  gravity: -17.5,
  flapVelocity: 5.7,
  maxFallSpeed: -9.5,
  maxRiseSpeed: 7,
  /** Collision radius of the bat. Visual radius is ~0.42: the hitbox is deliberately smaller. */
  batRadius: 0.26,
  batVisualRadius: 0.42,
} as const;

export const WORLD = {
  /** Nominal ceiling / floor of the playable corridor (before profile noise). */
  ceilY: 4.7,
  floorY: -4.7,
  /** Amplitude of the slow cave profile undulation. */
  profileAmp: 0.3,
  /** Distance from the bat to the first gate at the start of a run. */
  firstGateDistance: 9,
  /** Horizontal position of the bat inside the view, as a fraction of the half width (negative = left). */
  batScreenOffset: -0.5,
  /** Minimum horizontal world width that must be visible (portrait phones). */
  minVisibleWidth: 7.0,
  /** Vertical world height that must be visible. */
  visibleHeight: 10.6,
} as const;

export const DIFFICULTY = {
  speedStart: 2.8,
  speedMax: 5.0,
  /** Gates needed to reach the maximum difficulty curve. */
  rampGates: 120,
  gapStart: 3.35,
  gapMin: 2.3,
  spacingStart: 6.2,
  spacingMin: 4.4,
  /**
   * Conservative sustained climb rate (units / second) used to guarantee that
   * every generated path is physically possible.
   */
  safeClimbRate: 2.4,
  safeDropRate: 4.2,
} as const;

export const ECHO = {
  maxWaves: 6,
  /** Seconds for a normal wave to reach its max radius. */
  lifetime: 1.75,
  maxRadius: 9.5,
  superLifetime: 2.8,
  superRadius: 24,
  superDuration: 6,
  /**
   * Echo energy: a pulse fired with full energy is large and bright; rapid
   * tapping leaves only weak, short pulses. Waiting is a strategic choice.
   */
  energyRegen: 1.6,
  energyKeep: 0.35,
} as const;

export const SCORING = {
  nearMissDistance: 0.32,
  perfectFraction: 0.17,
  nearMissBonus: 2,
  perfectsPerMultiplier: 3,
  maxMultiplier: 5,
  echoComboStep: 5,
  superEchoEveryCombo: 10,
  crystalPickupRadius: 0.55,
} as const;

/** Number of gates after which the cave turns into the next biome during a run. */
export const BIOME_LENGTH = 22;
