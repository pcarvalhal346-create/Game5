import { clamp, lerp, noise2, smoothstep } from '../core/math';
import { VILLAGE, type Field, type WorldGenerator } from './WorldGenerator';

export const LAND = 1024, SPAN = 3200;
/** colour (sRGB) and how tall things grow, 0..255 */
const GROUND: Record<Field, [number, number, number, number]> = { prado: [118, 146, 72, 90], trigo: [206, 172, 92, 255], lavrado: [116, 84, 60, 0], restolho: [184, 156, 104, 50], milho: [92, 130, 62, 165] };
const FOREST = [74, 92, 50, 70], SHOULDER = [150, 138, 100, 30], DIRT = [168, 136, 98, 0], SAND = [172, 156, 118, 0];

/** Paints the region seen from above. Ground, far hills, grass and the radar map all read it. */
export function paintLand(w: WorldGenerator) {
  const d = new Uint8Array(LAND * LAND * 4), c = [0, 0, 0, 0], mix = (to: readonly number[], t: number) => { for (let k = 0; k < 4; k++) c[k] = lerp(c[k], to[k], t); };
  for (let j = 0, p = 0; j < LAND; j++) for (let i = 0; i < LAND; i++, p += 4) {
    const x = ((i + 0.5) / LAND - 0.5) * SPAN, z = ((j + 0.5) / LAND - 0.5) * SPAN, g = GROUND[w.field(x, z)];
    c[0] = g[0]; c[1] = g[1]; c[2] = g[2]; c[3] = g[3];
    const f = w.forest(x, z); if (f > 0) mix(FOREST, f);
    const r = w.roadAt(x, z);
    if (r) { mix(GROUND.prado, smoothstep(r.half + 11, r.half + 6, r.d) * 0.85); mix(r.kind === 'terra' ? DIRT : SHOULDER, smoothstep(r.half + 2.6, r.half + 0.2, r.d)); }
    const v = Math.hypot(x - VILLAGE.x, z - VILLAGE.z); if (v < 130) mix(GROUND.prado, smoothstep(130, 80, v));
    for (const l of w.lakes) { const q = Math.hypot(x - l.x, z - l.z); if (q < l.r * 1.6) { mix(GROUND.prado, smoothstep(l.r * 1.6, l.r * 1.3, q)); mix(SAND, smoothstep(1.3, 0.5, w.height(x, z) - l.y) * 0.9); } }
    const n = 0.9 + noise2(x / 37, z / 37) * 0.09 + noise2(x / 9, z / 9) * 0.06 + noise2(x / 260, z / 260) * 0.1;
    for (let k = 0; k < 3; k++) d[p + k] = clamp(c[k] * (n + 0.06), 0, 255);
    d[p + 3] = c[3];
  }
  return d;
}
export function landAt(x: number, z: number) { const i = clamp(Math.floor((x / SPAN + 0.5) * LAND), 0, LAND - 1), j = clamp(Math.floor((z / SPAN + 0.5) * LAND), 0, LAND - 1); return (j * LAND + i) * 4; }
