import { BufferAttribute, BufferGeometry, Color, DataTexture, LinearFilter, Mesh, RedFormat, type Material } from 'three';
import { clamp, fbm, lerp, noise2, smoothstep } from '../core/math';
import type { TrackPath } from '../track/TrackPath';
import * as T from './textures';

const CELL = 10;
const X0 = -330, Z0 = -1050, NX = 186, NZ = 176;

const GRASS = new Color('#66803a'), GRASS2 = new Color('#8f9448'), PINE = new Color('#46672f');
const ROCK = new Color('#a98a6b'), ROCK2 = new Color('#80695a'), SAND = new Color('#dcc598'), HIGH = new Color('#8b8478');
const tmp = new Color();

/** Shared by the terrain and the hills built over the tunnels. */
export function groundColor(x: number, y: number, z: number, steep: number, out: Color) {
  const v = fbm(x / 60, z / 60);
  out.copy(GRASS).lerp(v > 0 ? GRASS2 : PINE, Math.min(1, Math.abs(v) * 1.5));
  if (y > 70) out.lerp(HIGH, smoothstep(70, 150, y) * 0.8);
  tmp.copy(ROCK).lerp(ROCK2, noise2(x / 17, y / 5 + z / 19) * 0.5 + 0.5);
  out.lerp(tmp, smoothstep(0.62, 0.95, steep));
  if (y < 3.2) out.lerp(SAND, 1 - smoothstep(1.6, 3.2, y));
  return out;
}

/** Height-field landscape that yields to the road corridor, the coast and the inlet. */
export class Terrain {
  readonly mesh: Mesh;
  private readonly h = new Float32Array(NX * NZ);
  private readonly coarse: number[] = [];

  constructor(private path: TrackPath, material: Material) {
    for (let i = 0; i < path.n; i += 24) this.coarse.push(i);
    const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.h[j * NX + i] = this.compute(X0 + i * CELL, Z0 + j * CELL);
    const c = new Color();
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = X0 + i * CELL, z = Z0 + j * CELL, y = this.h[k];
      const gx = this.h[j * NX + Math.min(NX - 1, i + 1)] - this.h[j * NX + Math.max(0, i - 1)];
      const gz = this.h[Math.min(NZ - 1, j + 1) * NX + i] - this.h[Math.max(0, j - 1) * NX + i];
      groundColor(x, y, z, Math.hypot(gx, gz) / (2 * CELL), c);
      pos.set([x, y, z], k * 3); col.set([c.r, c.g, c.b], k * 3); uv.set([x / 9, z / 9], k * 2);
    }
    const index = new Uint32Array((NX - 1) * (NZ - 1) * 6);
    let q = 0;
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, d = a + NX, e = d + 1;
      if (Math.max(this.h[a], this.h[b], this.h[d], this.h[e]) < -7) continue; // deep sea floor
      index.set([a, d, b, b, d, e], q); q += 6;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(new BufferAttribute(index.slice(0, q), 1));
    g.computeVertexNormals();
    this.mesh = new Mesh(g, material);
  }

  /** Sea floor height for the water shader: red 0..1 maps to -14..2 m. */
  depthMap() {
    const d = new Uint8Array(NX * NZ);
    for (let i = 0; i < d.length; i++) d[i] = clamp((this.h[i] + 14) / 16, 0, 1) * 255;
    const t = new DataTexture(d, NX, NZ, RedFormat);
    T.made.push(t); t.unpackAlignment = 1; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
    return { texture: t, bounds: [X0 - CELL / 2, Z0 - CELL / 2, NX * CELL, NZ * CELL] as const };
  }

  /** Exact height of the rendered triangles. */
  heightAt(x: number, z: number) {
    const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * NX + i;
    const a = this.h[k], b = this.h[k + 1], d = this.h[k + NX], e = this.h[k + NX + 1];
    return fx + fz <= 1 ? a + (b - a) * fx + (d - a) * fz : e + (d - e) * (1 - fx) + (b - e) * (1 - fz);
  }

  /** Signed distance-like measure to the shoreline, + = land. */
  coast(x: number, z: number) {
    const headland = 95 * Math.exp(-(((z + 372) / 62) ** 2));
    const west = x + 44 + headland + noise2(z / 34, 3) * 9;
    const south = 497 - z + noise2(x / 38, 8) * 13;
    const p = this.path, mid = (p.bridgeRange[0] + p.bridgeRange[1]) >> 1;
    const w = (((p.bridgeRange[1] - p.bridgeRange[0]) * p.ds) / 2) * 0.74;
    const inlet = Math.hypot(Math.max(0, Math.abs(x - p.x[mid] - noise2(z / 40, 1) * 8) - w * smoothstep(p.z[mid] - 170, p.z[mid] - 10, z)), Math.max(0, p.z[mid] - 165 - z)) * (z > p.z[mid] - 170 ? 1 : 3);
    return Math.min(west, south, inlet - 4);
  }

  private compute(x: number, z: number) {
    const p = this.path;
    const i = p.nearestIndex(x, z);
    const dx = x - p.x[i], dz = z - p.z[i], dist = Math.hypot(dx, dz);
    // Local base level follows the road, so cuttings and embankments stay modest.
    let sum = 0, weight = 0;
    for (const k of this.coarse) {
      const w = 1 / ((x - p.x[k]) ** 2 + (z - p.z[k]) ** 2 + 900);
      sum += p.y[k] * w * w; weight += w * w;
    }
    const inland = smoothstep(-20, 260, x) * smoothstep(620, 380, z);
    const ridge = 1 - Math.abs(noise2(x / 210 + 3, z / 210));
    let y = sum / weight + fbm(x / 95, z / 95) * 9 * smoothstep(24, 90, dist);
    y += smoothstep(120, 520, dist) * inland * (36 + ridge * ridge * 175 + fbm(x / 70, z / 70) * 26);
    if (p.tunnel[i] && p.tunnels[0][0] <= i && i <= p.tunnels[0][1]) y += 20 * smoothstep(20, 48, dist) * smoothstep(130, 60, dist);
    const land = smoothstep(-9, 9, this.coast(x, z));
    y = lerp(-14, y, land);
    // Road corridor: below the verge, then blended into the landscape.
    const lat = dx * p.rx[i] + dz * p.rz[i];
    const edge = (lat < 0 ? p.wallL[i] : p.wallR[i]) + 10.5;
    const t = smoothstep(edge, edge + 34, dist);
    let bridge = 0;
    for (let d = -5; d <= 5; d++) bridge += p.bridge[(i + d + p.n) % p.n] / 11;
    const level = p.y[i] + p.crossHeight(i, lat) - 0.7;
    const held = lerp(level, y, y < level ? smoothstep(edge, edge + 20, dist) : t);
    return bridge > 0 ? lerp(held, Math.min(y, held), bridge) : held;
  }
}
