import { describe, expect, it } from 'vitest';
import { FARMS, HALF, LOOKOUT, STATION, WorldGenerator } from '../src/world/WorldGenerator';

const t0 = performance.now(), w = new WorldGenerator(), ms = performance.now() - t0, road = w.roads[0];
describe('world', () => {
  it('is the same for the same seed and different for another', () => {
    const a = new WorldGenerator(), b = new WorldGenerator(5);
    expect(a.height(321, -654)).toBe(w.height(321, -654)); expect(a.trees.length).toBe(w.trees.length); expect(b.height(321, -654)).not.toBe(w.height(321, -654));
  });
  it('builds quickly and holds a sensible number of trees', () => { expect(ms).toBeLessThan(1500); expect(w.trees.length).toBeGreaterThan(2500); expect(w.trees.length).toBeLessThan(9000); });
  it('has an asphalt loop inside the region, dry, smooth and gentle enough to drive', () => {
    let length = 0, steep = 0, kink = 0;
    for (let i = 0; i < road.n; i++) {
      const j = (i + 1) % road.n, k = (i + 2) % road.n, d = Math.hypot(road.x[j] - road.x[i], road.z[j] - road.z[i]); length += d; steep = Math.max(steep, Math.abs(road.y[j] - road.y[i]) / d);
      const a = Math.atan2(road.z[j] - road.z[i], road.x[j] - road.x[i]), b = Math.atan2(road.z[k] - road.z[j], road.x[k] - road.x[j]); kink = Math.max(kink, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
      expect(Math.abs(road.x[i])).toBeLessThan(HALF - 100); expect(w.surface(road.x[i], road.z[i])).toBe('asfalto');
      expect(Math.abs(w.height(road.x[i], road.z[i]) - road.y[i])).toBeLessThan(0.4);
    }
    expect(length).toBeGreaterThan(5000); expect(steep).toBeLessThan(0.14); expect(kink).toBeLessThan(0.25);
  });
  it('has no cliffs beside the road', () => {
    let worst = 0;
    for (let i = 0; i < road.n; i += 3) { const j = (i + 1) % road.n, dx = road.x[j] - road.x[i], dz = road.z[j] - road.z[i], q = Math.hypot(dx, dz); for (const s of [-1, 1]) { let p = w.height(road.x[i], road.z[i]); for (let d = 2; d < 34; d += 2) { const h = w.height(road.x[i] - (dz / q) * d * s, road.z[i] + (dx / q) * d * s); worst = Math.max(worst, Math.abs(h - p) / 2); p = h; } } }
    expect(worst).toBeLessThan(0.75);
  });
  it('joins tracks to the asphalt without steps', () => { for (const r of w.roads.slice(1)) { let worst = 0; for (let i = 0; i < r.n - 1; i++) worst = Math.max(worst, Math.abs(w.height(r.x[i + 1], r.z[i + 1]) - w.height(r.x[i], r.z[i])) / Math.hypot(r.x[i + 1] - r.x[i], r.z[i + 1] - r.z[i])); expect(worst).toBeLessThan(0.3); } });
  it('keeps trees and water off roads and sites', () => {
    for (const t of w.trees) { const r = w.roadAt(t.x, t.z); if (r) expect(r.d).toBeGreaterThan(r.half + 1.5); }
    for (const s of [STATION, LOOKOUT, ...FARMS]) { const l = w.water(s.x, s.z); expect(l === null || w.height(s.x, s.z) > l + 0.3, s.name).toBe(true); }
    for (const l of w.lakes) expect(w.surface(l.x, l.z)).toBe('agua');
  });
  it('pushes a circle out of a tree', () => { const t = w.trees[10], out = { x: 0, z: 0 }; expect(w.bump(t.x + 0.5, t.z, 1, out)).not.toBeNull(); expect(out.x).toBeGreaterThan(0.5); });
});
