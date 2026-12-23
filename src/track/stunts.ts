import type { TrackHit, TrackPath } from './TrackPath';

export interface Ramp { s: number; lat: number; length: number; half: number; height: number; roll: number } // roll: -1 / 1 corkscrew direction, 0 plain jump
/** Height along a ramp; it curves up, so cars leave it smoothly. */
export const rampHeight = (r: Ramp, t: number) => r.height * t ** 1.5;

/** Raises a track query by the ramp under it, if any, and tilts the normal. */
export function liftByRamp(ramps: readonly Ramp[], h: TrackHit): Ramp | null {
  for (const r of ramps) {
    const d = h.s - r.s;
    if (d < 0 || d > r.length || Math.abs(h.lat - r.lat) > r.half) continue;
    const t = d / r.length, slope = (1.5 * r.height * Math.sqrt(t)) / r.length;
    h.y += rampHeight(r, t);
    const nx = h.nx - slope * Math.sin(h.heading) * h.ny, nz = h.nz + slope * Math.cos(h.heading) * h.ny, l = Math.hypot(nx, h.ny, nz);
    h.nx = nx / l; h.ny /= l; h.nz = nz / l;
    return r;
  }
  return null;
}

export interface Bottle { s: number; lat: number; x: number; y: number; z: number; wait: number }
export const makeBottles = (path: TrackPath): Bottle[] => path.def.bottles.map(([s, lat, up]) => { const b = { s, lat, x: 0, y: 0, z: 0, wait: 0 }; path.pointAt(s, lat, b); b.y += 0.95 + up; return b; });
