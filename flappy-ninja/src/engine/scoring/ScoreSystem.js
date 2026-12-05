/**
 * Score, combo and multiplier rules. Pure and event driven so any flappy game
 * can reuse it with its own point table.
 *
 * Combo: each "style" action (near miss, pickup) adds to the chain and refreshes
 * a timer. When the timer runs out the chain breaks. The multiplier comes from
 * tiers on the chain length and applies to every point source.
 */
export const DEFAULT_SCORING = Object.freeze({
  points: { gate: 10, nearMiss: 15, coin: 5 },
  combo: {
    window: 3.0, // seconds a chain survives without a new style action
    styleActions: ['nearMiss', 'coin'],
    tiers: [
      { at: 0, multiplier: 1 },
      { at: 5, multiplier: 2 },
      { at: 12, multiplier: 3 },
      { at: 22, multiplier: 4 },
      { at: 35, multiplier: 5 },
    ],
  },
});

export class ScoreSystem {
  /**
   * @param {object} config see DEFAULT_SCORING
   * @param {(event:string, payload:object) => void} [emit] receives 'score', 'comboTier', 'comboBreak'
   */
  constructor(config = DEFAULT_SCORING, emit = () => {}) {
    this.config = config;
    this.emit = emit;
    this.reset();
  }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.counts = {};
    this.tierIndex = 0;
  }

  get multiplier() {
    return this.config.combo.tiers[this.tierIndex].multiplier;
  }

  /** 0..1 remaining time of the current chain (for HUD bars). */
  get comboProgress() {
    return this.combo > 0 ? this.comboTimer / this.config.combo.window : 0;
  }

  /** Next tier threshold, or null at max tier. */
  get nextTierAt() {
    const next = this.config.combo.tiers[this.tierIndex + 1];
    return next ? next.at : null;
  }

  tierFor(combo) {
    const tiers = this.config.combo.tiers;
    let idx = 0;
    for (let i = 0; i < tiers.length; i++) if (combo >= tiers[i].at) idx = i;
    return idx;
  }

  update(dt) {
    if (this.combo <= 0) return;
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.breakCombo('timeout');
  }

  breakCombo(reason = 'manual') {
    if (this.combo <= 0) return;
    const lost = this.combo;
    this.combo = 0;
    this.comboTimer = 0;
    this.tierIndex = 0;
    this.emit('comboBreak', { lost, reason });
  }

  /**
   * Registers an action ('gate', 'nearMiss', 'coin' or any key of config.points).
   * @returns {{ points:number, multiplier:number, combo:number }}
   */
  add(action, count = 1) {
    const base = (this.config.points[action] ?? 0) * count;
    this.counts[action] = (this.counts[action] ?? 0) + count;
    if (this.config.combo.styleActions.includes(action)) {
      this.combo += count;
      this.comboTimer = this.config.combo.window;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      const tier = this.tierFor(this.combo);
      if (tier > this.tierIndex) {
        this.tierIndex = tier;
        this.emit('comboTier', { multiplier: this.multiplier, combo: this.combo });
      }
    }
    const multiplier = this.multiplier;
    const points = Math.round(base * multiplier);
    this.score += points;
    this.emit('score', { action, points, multiplier, score: this.score, combo: this.combo });
    return { points, multiplier, combo: this.combo };
  }

  summary() {
    return { score: this.score, bestCombo: this.bestCombo, counts: { ...this.counts } };
  }
}
