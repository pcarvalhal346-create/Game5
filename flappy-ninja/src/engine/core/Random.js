/**
 * Small, fast, seedable pseudo random number generator (mulberry32).
 * Deterministic for a given seed, which makes procedural generation
 * reproducible (tests, daily challenges, replays).
 */
export class Random {
  /** @param {number} [seed] 32-bit integer seed; random when omitted. */
  constructor(seed = Random.randomSeed()) {
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  static randomSeed() {
    return (Math.random() * 0xffffffff) >>> 0;
  }

  /** Builds a stable 32-bit seed from any string (e.g. "2026-12-05"). */
  static seedFromString(text) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** @returns {number} float in [0, 1) */
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  chance(probability) {
    return this.next() < probability;
  }

  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }

  /** Picks a key from a { key: weight } map. */
  weighted(weights) {
    let total = 0;
    for (const k in weights) total += Math.max(0, weights[k]);
    let r = this.next() * total;
    for (const k in weights) {
      r -= Math.max(0, weights[k]);
      if (r < 0) return k;
    }
    return Object.keys(weights)[0];
  }
}
