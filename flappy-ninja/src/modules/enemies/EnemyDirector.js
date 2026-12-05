import { lerp, invLerp } from '../../engine/core/math.js';

/**
 * Decides WHEN and WHAT to spawn. Pure and deterministic for a given Random.
 *
 * types: { [id]: { unlockAt (progress), weight, weightGrowth?, maxAlive? } }
 * pacing: { interval: {from, to}, maxAlive: {from, to}, rampLength, firstAt, jitter }
 *
 * Types are introduced progressively: the first spawn of a newly unlocked type is
 * forced (so players meet each foe deliberately) and flagged as `intro`.
 */
export class EnemyDirector {
  constructor({ types, pacing, rng }) {
    this.types = types;
    this.pacing = pacing;
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.timer = this.pacing.firstDelay ?? 2;
    this.introduced = new Set();
    this.spawned = 0;
  }

  /** Types available at this progress. */
  unlocked(progress) {
    return Object.entries(this.types)
      .filter(([, t]) => progress >= t.unlockAt)
      .map(([id]) => id);
  }

  params(progress) {
    const p = this.pacing;
    const t = invLerp(p.firstAt, p.firstAt + p.rampLength, progress);
    return {
      interval: lerp(p.interval.from, p.interval.to, t),
      maxAlive: Math.round(lerp(p.maxAlive.from, p.maxAlive.to, t)),
    };
  }

  /**
   * @param {number} dt seconds (already scaled by Slow Time if desired)
   * @param {number} progress gates passed
   * @param {(id:string) => number} aliveCount alive enemies, total or per type
   * @returns {null | {type:string, intro:boolean}}
   */
  update(dt, progress, aliveCount) {
    if (progress < this.pacing.firstAt) return null;
    this.timer -= dt;
    if (this.timer > 0) return null;
    const { interval, maxAlive } = this.params(progress);
    const jitter = this.pacing.jitter ?? 0.25;
    this.timer = interval * (1 - jitter + this.rng.next() * jitter * 2);
    if (aliveCount() >= maxAlive) {
      this.timer = Math.min(this.timer, 0.6);
      return null;
    }
    const ids = this.unlocked(progress).filter((id) => {
      const max = this.types[id].maxAlive;
      return max === undefined || aliveCount(id) < max;
    });
    if (!ids.length) return null;

    const fresh = ids.find((id) => !this.introduced.has(id));
    let type = fresh;
    if (!type) {
      const weights = {};
      for (const id of ids) {
        const def = this.types[id];
        weights[id] = def.weight + (def.weightGrowth ?? 0) * Math.max(0, progress - def.unlockAt);
      }
      type = this.rng.weighted(weights);
    }
    this.introduced.add(type);
    this.spawned++;
    return { type, intro: type === fresh };
  }
}
