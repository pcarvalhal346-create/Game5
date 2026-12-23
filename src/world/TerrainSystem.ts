import { BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, type Texture } from 'three';
import { rng } from '../core/math';
import { natural } from '../render/materials';
import { landAt } from './land';
import { HALF, type WorldGenerator } from './WorldGenerator';

export const CHUNK = 100, SIDE = (HALF * 2) / CHUNK;
const GRID = [26, 13]; // squares per side, near and middle distance
const FAR = 6; // the same for the coarse land that is always there
interface Chunk { i: number; j: number; lod: number; mesh: Mesh; grass: InstancedMesh | null; heights: Float32Array; seen: number }

/** Ground in 100 m squares: detailed ones are built around the player and thrown away behind, a coarse copy covers the rest. */
export class TerrainSystem {
  readonly group = new Group();
  private readonly chunks = new Map<number, Chunk>();
  private readonly far: Mesh;
  private readonly material: MeshLambertMaterial;
  private readonly grassMaterial: MeshLambertMaterial;
  private readonly blade: BufferGeometry;
  private farKey = '';
  near = 420; tufts = 2500;
  built = 0; // for tests: how many were ever made

  constructor(private world: WorldGenerator, private land: Uint8Array, map: Texture) {
    this.material = natural(new MeshLambertMaterial({ color: 0xffffff }), 'ground', { uniforms: { tLand: { value: map } }, head: 'uniform sampler2D tLand;', colour: /* glsl */ `
      vec4 land=texture2D(tLand,vWPos.xz/3200.+.5); float out_=smoothstep(1500.,1640.,max(abs(vWPos.x),abs(vWPos.z)));
      vec3 g1=texture2D(tGrain,vWPos.xz/9.).rgb, g2=texture2D(tGrain,vWPos.xz/71.).rgb; float dist=distance(vWPos,cameraPosition), close=smoothstep(150.,20.,dist);
      land.rgb=mix(land.rgb,mix(vec3(.13,.2,.075),vec3(.24,.24,.1),g2.r),out_); land.a*=1.-out_;
      diffuseColor.rgb=land.rgb*(.72+.36*g2.g+.2*g2.r)*mix(1.,.55+.9*g1.g,close*.75)*mix(1.,.8+.4*g1.b,close);
      vec2 rw=vec2(vWPos.x*.94+vWPos.z*.342,vWPos.z*.94-vWPos.x*.342); // furrows and rows of crops
      float bare=smoothstep(.12,.0,land.a)*step(land.g,land.r*.74), crop=smoothstep(.5,.62,land.a);
      diffuseColor.rgb*=1.+sin(rw.y*3.6)*(bare*.3+crop*.12)*smoothstep(190.,30.,dist);
      diffuseColor.rgb*=mix(1.,.66,uWet*(1.-crop*.4));` });
    this.grassMaterial = natural(new MeshLambertMaterial({ vertexColors: true, side: 2 }), 'grass', { vertex: /* glsl */ `
      { vec3 o=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz; float d=distance(o.xz,cameraPosition.xz), keep=smoothstep(118.,78.,d), t=position.y;
        transformed*=keep; float ph=dot(o.xz,uWind)*.05-uClock*(1.4+length(uWind)*.12); vec2 push=uWind*(.012+.03*sin(ph)*sin(ph*.43+1.))+vec2(sin(uClock*2.3+o.x),cos(uClock*1.9+o.z))*.02;
        float s=instanceMatrix[1][1]; transformed.x+=dot(push,vec2(instanceMatrix[0][0],instanceMatrix[0][2]))/s*t*t*1.6; transformed.z+=dot(push,vec2(instanceMatrix[2][0],instanceMatrix[2][2]))/s*t*t*1.6; }`, colour: 'diffuseColor.rgb*=mix(1.,.72,uWet);' });
    this.blade = tuft();
    this.far = new Mesh(this.coarse(), this.material); this.far.receiveShadow = true;
    this.group.add(this.far, this.ring());
  }

  /** Heights on a grid with one extra row around it, so normals match across edges. */
  private patch(i: number, j: number, n: number) {
    const w = this.world, x0 = -HALF + i * CHUNK, z0 = -HALF + j * CHUNK, s = CHUNK / n, m = n + 3, h = new Float32Array(m * m);
    for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const x = x0 + (a - 1) * s, z = z0 + (b - 1) * s; h[b * m + a] = w.height(x, z) - this.sink(x, z, n); }
    return { h, m, s };
  }
  /** Coarse triangles would poke through the road, so they are pressed down along it. */
  private sink(x: number, z: number, n: number) { const r = this.world.roadAt(x, z, 14); if (!r || r.d > r.half + CHUNK / n * 0.8) return 0; return n >= 26 ? 0.07 : n >= 13 ? 0.35 : 1.3; }

  private build(i: number, j: number, lod: number): Chunk {
    this.built++;
    const n = GRID[lod], { h, m, s } = this.patch(i, j, n), v = n + 1, skirt = v * 4, pos = new Float32Array((v * v + skirt) * 3), nor = new Float32Array((v * v + skirt) * 3), index: number[] = [];
    const put = (k: number, a: number, b: number, drop: number) => {
      const c = (b + 1) * m + a + 1, nx = h[c - 1] - h[c + 1], nz = h[c - m] - h[c + m], q = Math.hypot(nx, 2 * s, nz);
      pos[k * 3] = a * s; pos[k * 3 + 1] = h[c] - drop; pos[k * 3 + 2] = b * s; nor[k * 3] = nx / q; nor[k * 3 + 1] = (2 * s) / q; nor[k * 3 + 2] = nz / q;
    };
    for (let b = 0; b < v; b++) for (let a = 0; a < v; a++) put(b * v + a, a, b, 0);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * v + a; if ((a + b) % 2) index.push(k, k + v, k + 1, k + 1, k + v, k + v + 1); else index.push(k, k + v, k + v + 1, k, k + v + 1, k + 1); }
    let k = v * v; // edges hang down to hide gaps between levels of detail
    for (const [side, at] of [[0, (t: number) => [t, 0]], [1, (t: number) => [t, n]], [2, (t: number) => [0, t]], [3, (t: number) => [n, t]]] as Array<[number, (t: number) => number[]]>) for (let t = 0; t <= n; t++, k++) {
      const [a, b] = at(t); put(k, a, b, 3.5); if (t === n) continue;
      const [c, d] = at(t + 1), p = b * v + a, q = d * v + c; if (side === 0 || side === 3) index.push(p, q, k, q, k + 1, k); else index.push(p, k, q, q, k, k + 1);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setIndex(index); g.computeBoundingSphere();
    const mesh = new Mesh(g, this.material); mesh.position.set(-HALF + i * CHUNK, 0, -HALF + j * CHUNK); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); this.group.add(mesh);
    return { i, j, lod, mesh, grass: null, heights: h, seen: 0 };
  }

  /** Tufts for one detailed square, standing on its triangles and coloured like the ground below. */
  private sow(c: Chunk) {
    const n = GRID[0], m = n + 3, s = CHUNK / n, r = rng(c.i * 977 + c.j * 31 + 3), max = this.tufts, x0 = -HALF + c.i * CHUNK, z0 = -HALF + c.j * CHUNK, M = new Matrix4(), col = new Color(), mats = new Float32Array(max * 16), cols = new Float32Array(max * 3);
    let k = 0;
    for (let t = 0; t < max; t++) {
      const x = r() * CHUNK, z = r() * CHUNK, p = landAt(x0 + x, z0 + z), tall = this.land[p + 3] / 255; if (tall < 0.1) continue;
      const q = this.world.roadAt(x0 + x, z0 + z, 8); if (q && q.d < q.half + 0.5 + r() * 1.4) continue;
      const a = x / s, b = z / s, i = Math.floor(a), j = Math.floor(b), u = a - i, w = b - j, e = (j + 1) * m + i + 1, H = c.heights, y = (H[e] * (1 - u) + H[e + 1] * u) * (1 - w) + (H[e + m] * (1 - u) + H[e + m + 1] * u) * w;
      const size = (tall > 0.8 ? 0.95 : tall > 0.5 ? 0.8 : 0.24 + tall * 0.75) * (0.75 + r() * 0.5), wide = 0.8 + r() * 0.5, turn = r() * 6.28, cs = Math.cos(turn) * wide, sn = Math.sin(turn) * wide;
      M.set(cs, 0, sn, x, 0, size, 0, y - 0.03, -sn, 0, cs, z, 0, 0, 0, 1); M.toArray(mats, k * 16);
      col.setRGB(this.land[p] / 255, this.land[p + 1] / 255, this.land[p + 2] / 255, 'srgb').multiplyScalar(0.95 + r() * 0.45); col.toArray(cols, k * 3); k++;
    }
    if (!k) return null;
    const mesh = new InstancedMesh(this.blade, this.grassMaterial, 0); mesh.instanceMatrix = new InstancedBufferAttribute(mats.slice(0, k * 16), 16); mesh.instanceColor = new InstancedBufferAttribute(cols.slice(0, k * 3), 3); mesh.count = k;
    mesh.position.copy(c.mesh.position); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.receiveShadow = true; mesh.boundingSphere = c.mesh.geometry.boundingSphere!.clone(); this.group.add(mesh);
    return mesh;
  }
  private drop(c: Chunk) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); this.mow(c); }
  private mow(c: Chunk) { if (c.grass) { this.group.remove(c.grass); c.grass.dispose(); c.grass = null; } }

  private tick = 0;
  /** Builds at most `budget` squares per call, nearest first. */
  update(x: number, z: number, budget = 1) {
    this.tick++;
    const ci = (x + HALF) / CHUNK, cj = (z + HALF) / CHUNK, R = Math.ceil(this.near / CHUNK) + 1; let best: [number, number, number] | null = null, bd = 1e9, left = budget;
    const scan = () => {
      best = null; bd = 1e9;
      for (let j = Math.max(0, Math.floor(cj) - R); j <= Math.min(SIDE - 1, Math.floor(cj) + R); j++) for (let i = Math.max(0, Math.floor(ci) - R); i <= Math.min(SIDE - 1, Math.floor(ci) + R); i++) {
        const d = Math.hypot(Math.max(0, Math.abs(ci - i - 0.5) - 0.5), Math.max(0, Math.abs(cj - j - 0.5) - 0.5)) * CHUNK; if (d > this.near) continue;
        const c = this.chunks.get(j * SIDE + i), lod = d < (c?.lod === 0 ? 175 : 140) ? 0 : 1; if (c) c.seen = this.tick;
        if ((!c || c.lod !== lod) && d < bd) { bd = d; best = [i, j, lod]; }
      }
    };
    scan();
    while (best && left-- > 0) { const [i, j, lod]: [number, number, number] = best, id = j * SIDE + i, old = this.chunks.get(id); if (old) this.drop(old); const c = this.build(i, j, lod); c.seen = this.tick; this.chunks.set(id, c); if (left > 0) scan(); }
    let grown = budget; const list: number[] = [];
    for (const [id, c] of this.chunks) {
      if (c.seen !== this.tick) { const d = Math.hypot(Math.max(0, Math.abs(ci - c.i - 0.5) - 0.5), Math.max(0, Math.abs(cj - c.j - 0.5) - 0.5)) * CHUNK; if (d > this.near + 60) { this.drop(c); this.chunks.delete(id); continue; } }
      const d = Math.hypot(Math.max(0, Math.abs(ci - c.i - 0.5) - 0.5), Math.max(0, Math.abs(cj - c.j - 0.5) - 0.5)) * CHUNK;
      if (this.tufts && c.lod === 0 && d < 112) { if (!c.grass && grown-- > 0) c.grass = this.sow(c); } else if (d > 135) this.mow(c);
      list.push(id);
    }
    const k = list.sort((a, b) => a - b).join(); if (k !== this.farKey) { this.farKey = k; this.cut(list); }
  }
  clear() { for (const c of this.chunks.values()) this.drop(c); this.chunks.clear(); }
  get count() { return this.chunks.size; }

  /** One mesh for the whole region; squares that have a detailed version are left out of its index. */
  private coarse() {
    const v = FAR + 1, pos = new Float32Array(SIDE * SIDE * v * v * 3), nor = new Float32Array(pos.length); let k = 0;
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const { h, m, s } = this.patch(i, j, FAR); for (let b = 0; b < v; b++) for (let a = 0; a < v; a++, k += 3) { const c = (b + 1) * m + a + 1, nx = h[c - 1] - h[c + 1], nz = h[c - m] - h[c + m], q = Math.hypot(nx, 2 * s, nz); pos[k] = -HALF + i * CHUNK + a * s; pos[k + 1] = h[c] - 0.25; pos[k + 2] = -HALF + j * CHUNK + b * s; nor[k] = nx / q; nor[k + 1] = (2 * s) / q; nor[k + 2] = nz / q; } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setIndex(new BufferAttribute(new Uint32Array(SIDE * SIDE * FAR * FAR * 6), 1)); g.computeBoundingSphere();
    return g;
  }
  private cut(skip: number[]) {
    const g = this.far.geometry, idx = g.index!, d = idx.array as Uint32Array, v = FAR + 1, out = new Set(skip); let k = 0;
    for (let c = 0; c < SIDE * SIDE; c++) { if (out.has(c)) continue; const o = c * v * v; for (let b = 0; b < FAR; b++) for (let a = 0; a < FAR; a++) { const p = o + b * v + a; d[k++] = p; d[k++] = p + v; d[k++] = p + 1; d[k++] = p + 1; d[k++] = p + v; d[k++] = p + v + 1; } }
    g.setDrawRange(0, k); idx.needsUpdate = true;
  }
  /** Hills beyond the region. */
  private ring() {
    const R = 7600, n = 76, s = (R * 2) / n, v = n + 1, pos = new Float32Array(v * v * 3), index: number[] = [], w = this.world;
    for (let b = 0, k = 0; b < v; b++) for (let a = 0; a < v; a++, k += 3) { const x = -R + a * s, z = -R + b * s, inside = Math.max(Math.abs(x), Math.abs(z)) < HALF - 10; pos[k] = x; pos[k + 1] = w.height(x, z) - (inside ? 60 : 1.5); pos[k + 2] = z; }
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = -R + (a + 0.5) * s, z = -R + (b + 0.5) * s; if (Math.max(Math.abs(x), Math.abs(z)) < HALF - s) continue; const p = b * v + a; index.push(p, p + v, p + 1, p + 1, p + v, p + v + 1); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
    return new Mesh(g, this.material);
  }
}

/** Seven bent blades; normals point up so grass is lit like the ground it grows from. */
function tuft() {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], r = rng(8);
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.28, d = r() * 0.5, x = Math.cos(a) * d, z = Math.sin(a) * d, t = r() * 6.28, w = 0.035 + r() * 0.03, h = 0.65 + r() * 0.4, lx = Math.cos(t + 1.3) * 0.22 * r(), lz = Math.sin(t + 1.3) * 0.22 * r(), cx = Math.cos(t) * w, cz = Math.sin(t) * w;
    pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + lx, h, z + lz); for (let k = 0; k < 3; k++) { const c = k === 2 ? 1.25 : 0.55; col.push(c, c, c); nor.push(0, 1, 0); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  return g;
}
