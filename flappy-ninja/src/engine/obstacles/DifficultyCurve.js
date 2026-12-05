import { clamp, invLerp, lerp, smoothstep } from '../core/math.js';

const EASINGS = {
  linear: (t) => t,
  smooth: smoothstep,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeIn: (t) => t * t,
};

/**
 * Data-driven difficulty: every parameter ramps from `from` to `to` over a
 * window of progress units (gates passed, by default), then can keep creeping
 * by `overtime` per unit up to `limit`.
 *
 * @example
 * new DifficultyCurve({
 *   speed: { from: 280, to: 420, startAt: 0, length: 60, ease: 'smooth', overtime: 0.6, limit: 470 },
 *   gapSize: { from: 330, to: 238, length: 70 },
 * })
 */
export class DifficultyCurve {
  constructor(definition) {
    this.definition = definition;
  }

  /** @returns {Record<string, number>} parameter values at the given progress. */
  evaluate(progress) {
    const out = {};
    for (const [name, p] of Object.entries(this.definition)) {
      const start = p.startAt ?? 0;
      const length = p.length ?? 1;
      const ease = EASINGS[p.ease ?? 'smooth'] ?? EASINGS.smooth;
      let value = lerp(p.from, p.to, ease(invLerp(start, start + length, progress)));
      const beyond = progress - (start + length);
      if (p.overtime && beyond > 0) {
        value += p.overtime * beyond;
        const lo = Math.min(p.to, p.limit ?? value);
        const hi = Math.max(p.to, p.limit ?? value);
        value = clamp(value, lo, hi);
      }
      out[name] = value;
    }
    return out;
  }
}
