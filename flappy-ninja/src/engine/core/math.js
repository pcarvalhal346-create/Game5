/** Shared numeric helpers used across engine modules (no Phaser dependency). */
export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (a === b ? 0 : clamp((v - a) / (b - a), 0, 1));
export const smoothstep = (t) => t * t * (3 - 2 * t);
export const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
