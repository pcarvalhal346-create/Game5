import { Random } from '../core/Random.js';
import { minimumFairGap, sustainedRiseRate, verticalReach } from '../physics/FlappyPhysics.js';

/**
 * Procedural generator for "gates" (a pair of obstacles with a gap) that
 * guarantees each transition is physically possible with the configured
 * flappy physics and a comfortable tap rate.
 *
 * It is pure (no Phaser), deterministic for a given Random seed and is used
 * both by the runtime spawner and by the fairness tests.
 *
 * Difficulty parameters consumed by `next(params)`:
 *  speed (px/s), spacing (px between gate centres), gapSize (px),
 *  maxShift (px, comfort cap on centre change), movingChance (0-1),
 *  moveAmplitude (px), movePeriod (s, minimum), coinChance (0-1), arcCoinChance (0-1)
 */
export class GapGenerator {
  /**
   * @param {object} options
   * @param {object} options.physics flappy physics config
   * @param {{top:number,bottom:number}} options.field vertical playable band (px)
   * @param {number} options.obstacleWidth collision width of a gate (px)
   * @param {Random} [options.rng]
   * @param {number} [options.safety=0.7] fraction of the theoretical reach a layout may use
   * @param {number} [options.edgeMargin=36] min distance between a gap and the field edges
   * @param {number} [options.gateSpeedFactor=0.3] moving gates never exceed this fraction of the climb rate
   * @param {number} [options.slackUse=0.6] fraction of spare gap a moving gate may drift while the player is inside it
   * @param {number} [options.movingGapBonus=0.5] moving gates widen their gap by this fraction of their amplitude
   * @param {number} [options.riseStartVy=250] assumed fall speed when a climb begins (pessimistic)
   * @param {number} [options.dropStartVy=-300] assumed rise speed when a drop begins (pessimistic)
   * @param {number} [options.reactionTime=0.12] assumed delay before the player starts a climb
   */
  constructor({
    physics,
    field,
    obstacleWidth,
    rng = new Random(),
    safety = 0.65,
    edgeMargin = 36,
    gateSpeedFactor = 0.3,
    slackUse = 0.6,
    movingGapBonus = 0.5,
    riseStartVy = 250,
    dropStartVy = -300,
    reactionTime = 0.12,
  }) {
    this.physics = physics;
    this.field = field;
    this.obstacleWidth = obstacleWidth;
    this.rng = rng;
    this.safety = safety;
    this.edgeMargin = edgeMargin;
    this.gateSpeedFactor = gateSpeedFactor;
    this.slackUse = slackUse;
    this.movingGapBonus = movingGapBonus;
    this.reachStart = { riseStartVy, dropStartVy, reactionTime };
    this.minGap = minimumFairGap(physics);
    this.riseRate = sustainedRiseRate(physics);
    this.reset();
  }

  reset(startCenter = (this.field.top + this.field.bottom) / 2) {
    this.index = 0;
    this.previous = { gapCenter: startCenter, motion: null };
  }

  /** Time the player spends between two consecutive gates (s). */
  travelTime(params) {
    const r = this.physics.hitboxRadius;
    return Math.max(0.05, (params.spacing - this.obstacleWidth - 2 * r) / params.speed);
  }

  /** Allowed centre range for a gap of a given size / amplitude. */
  centerRange(gapSize, amplitude) {
    const half = gapSize / 2 + this.edgeMargin + amplitude;
    return { min: this.field.top + half, max: this.field.bottom - half };
  }

  /**
   * Largest centre change (up and down) allowed between two gates.
   * @returns {{ up:number, down:number }}
   */
  shiftLimits(params, prevAmplitude, amplitude) {
    const reach = verticalReach(this.physics, this.travelTime(params), this.reachStart);
    const motion = prevAmplitude + amplitude;
    return {
      up: Math.max(0, Math.min(params.maxShift, reach.maxRise * this.safety - motion)),
      down: Math.max(0, Math.min(params.maxShift, reach.maxDrop * this.safety - motion)),
    };
  }

  /** Builds the vertical motion of a moving gate, or null. */
  makeMotion(params, gapSize) {
    if (!(params.movingChance > 0) || !this.rng.chance(params.movingChance)) return null;
    const r = this.physics.hitboxRadius;
    const crossTime = (this.obstacleWidth + 2 * r) / params.speed;
    const slack = gapSize - this.minGap;
    if (slack <= 4) return null;
    // Gate speed cap: trackable by the player AND small drift while inside the gap.
    const maxGateSpeed = Math.min(this.riseRate * this.gateSpeedFactor, (slack * this.slackUse) / crossTime);
    const amplitude = this.rng.range(0.6, 1) * params.moveAmplitude;
    if (amplitude < 8) return null;
    const period = Math.max(params.movePeriod, (2 * Math.PI * amplitude) / maxGateSpeed);
    return { amplitude, period, phase: this.rng.range(0, Math.PI * 2) };
  }

  /** Picks a centre inside the field and within reach of the previous gate, or null if impossible. */
  place(params, gapSize, prev, prevAmplitude, motion) {
    const amplitude = motion ? motion.amplitude : 0;
    const range = this.centerRange(gapSize, amplitude);
    const limits = this.shiftLimits(params, prevAmplitude, amplitude);
    const lo = Math.max(range.min, prev.gapCenter - limits.up);
    const hi = Math.min(range.max, prev.gapCenter + limits.down);
    return lo <= hi ? this.rng.range(lo, hi) : null;
  }

  /** @returns {object} the next gate specification. */
  next(params) {
    const baseGap = Math.max(this.minGap, params.gapSize);
    let motion = this.makeMotion(params, baseGap);
    let gapSize = motion ? baseGap + motion.amplitude * this.movingGapBonus : baseGap;
    const prev = this.previous;
    const prevAmplitude = prev.motion ? prev.motion.amplitude : 0;

    // Try with the rolled motion first; a static gate always has a feasible centre
    // because the previous centre is inside its own (narrower) range.
    let placement = this.place(params, gapSize, prev, prevAmplitude, motion);
    if (placement === null && motion) {
      motion = null;
      gapSize = baseGap;
      placement = this.place(params, gapSize, prev, prevAmplitude, null);
    }
    const gapCenter = placement ?? prev.gapCenter;

    let coins = null;
    if (this.rng.chance(params.coinChance ?? 0)) {
      const arc = this.index > 0 && this.rng.chance(params.arcCoinChance ?? 0.5);
      coins = arc ? { pattern: 'arc', count: 5 } : { pattern: 'gap', count: 3 };
    }

    const gate = {
      index: this.index++,
      spacing: params.spacing,
      gapCenter,
      gapSize,
      motion,
      coins,
      previousCenter: prev.gapCenter,
    };
    this.previous = gate;
    return gate;
  }
}
