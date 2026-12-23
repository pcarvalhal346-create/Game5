import type { TrackHit, TrackPath } from './TrackPath';

export interface Ramp { s: number; lat: number; length: number; half: number; height: number; roll: number } // roll: -1 / 1 corkscrew direction, 0 plain jump
/** Off the fast line, so jumping is a choice. */
export const RAMPS: readonly Ramp[] = [
  { s: 118, lat: -3.4, length: 13, half: 2.4, height: 1.7, roll: 0 },
  { s: 318, lat: -3.2, length: 13, half: 2.4, height: 1.75, roll: -1 },
  { s: 1950, lat: -3.4, length: 12, half: 2.3, height: 1.5, roll: 0 },
  { s: 2392, lat: -3.6, length: 13, half: 2.4, height: 1.7, roll: 1 },
];
/** Height along a ramp; it curves up, so cars leave it smoothly. */
export const rampHeight = (r: Ramp, t: number) => r.height * t ** 1.5;

/** Raises a track query by the ramp under it, if any, and tilts the normal. */
export function liftByRamp(h: TrackHit): Ramp | null {
  for (const r of RAMPS) {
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
/** [arc length, lateral offset, extra height]; the high ones hang where a jump passes. */
const PLACES: ReadonlyArray<readonly [number, number, number]> = [
  [60, 2, 0], [152, -3.4, 2.1], [230, -4, 0], [350, -3.2, 2.1], [430, 4.5, 0], [640, -3, 0], [840, 3.5, 0], [990, -3.5, 0], [1190, 3, 0], [1330, -2, 0], [1470, 2.5, 0], [1610, -3, 0], [1730, 3, 0], [1982, -3.3, 1.9], [2130, -2, 0], [2300, 3, 0], [2424, -3.6, 2.1], [2560, 2, 0], [2720, -3, 0], [2900, 1, 0],
];
export const makeBottles = (path: TrackPath): Bottle[] => PLACES.map(([s, lat, up]) => { const b = { s, lat, x: 0, y: 0, z: 0, wait: 0 }; path.pointAt(s, lat, b); b.y += 0.95 + up; return b; });
