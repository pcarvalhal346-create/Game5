import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { GeoBuilder, type P3 } from '../core/GeoBuilder';
import { noise2, rng } from '../core/math';
import { plain, plantMaterial, waterMaterial } from '../render/materials';
import { newHit, type TrackPath } from '../track/TrackPath';
import type { Terrain } from './Terrain';
import * as T from './textures';

interface Spot { x: number; y: number; z: number; r: number; s: number; tint?: number }
const CHUNK = 240; // metres; instances are grouped so off-screen areas are culled

/** Leaf card: a quad on one quadrant of the plant atlas. */
type Quadrant = readonly [number, number];
const LEAF: Quadrant = [0, 0.5], FROND: Quadrant = [0.5, 0.5], TUFT: Quadrant = [0, 0], BARK: Quadrant = [0.5, 0];
const uvs = ([u, v]: Quadrant) => [[u + 0.004, v + 0.004], [u + 0.496, v + 0.004], [u + 0.496, v + 0.496], [u + 0.004, v + 0.496]] as const;

/** Rounded crown shading: normals of everything above `from` point away from the crown centre. */
function crown(g: BufferGeometry, from: number, cy: number, up = 0.35) {
  const p = g.attributes.position, n = g.attributes.normal, v = new Vector3();
  for (let i = 0; i < p.count; i++) if (p.getY(i) > from) { v.set(p.getX(i), (p.getY(i) - cy) * 1.4, p.getZ(i)).normalize(); v.y += up; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
function trunk(g: GeoBuilder, points: P3[], radii: number[], sides = 6) {
  const [u, v] = BARK;
  for (let k = 0; k < points.length - 1; k++) for (let i = 0; i < sides; i++) {
    const at = (j: number, q: number): P3 => { const a = (q / sides) * Math.PI * 2; return [points[j][0] + Math.cos(a) * radii[j], points[j][1], points[j][2] + Math.sin(a) * radii[j]]; };
    const u0 = u + 0.02 + (i / sides) * 0.45, u1 = u + 0.02 + ((i + 1) / sides) * 0.45;
    g.center = [(points[k][0] + points[k + 1][0]) / 2, (points[k][1] + points[k + 1][1]) / 2, (points[k][2] + points[k + 1][2]) / 2];
    g.quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i), [[u0, v + 0.02], [u1, v + 0.02], [u1, v + 0.48], [u0, v + 0.48]]);
  }
  g.center = null;
}
/** Randomly turned square card centred on a point. */
function card(g: GeoBuilder, c: P3, size: number, r: () => number, q: Quadrant, flat = 1) {
  const a = r() * 6.283, b = (r() - 0.5) * 2.2 * flat, X = new Vector3(Math.cos(a), 0, Math.sin(a)), Y = new Vector3(-Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)), h = size / 2;
  const at = (x: number, y: number): P3 => [c[0] + X.x * x + Y.x * y, c[1] + X.y * x + Y.y * y, c[2] + X.z * x + Y.z * y];
  g.quad(at(-h, -h), at(h, -h), at(h, h), at(-h, h), uvs(q));
}

/** Vegetation, houses, boats, lighthouse, grandstand and the ocean. */
export class Scenery {
  readonly group = new Group();
  private readonly mat = plain({ flatShading: true });
  private readonly grass: InstancedMesh[] = [];

  constructor(private path: TrackPath, private terrain: Terrain) {
    const depth = terrain.depthMap();
    const sea = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), waterMaterial(T.waveSurface().normalMap, depth.texture, depth.bounds));
    sea.position.set(300, 0, 0);
    sea.receiveShadow = true;
    this.group.add(sea);
    this.vegetation();
    this.village();
    this.lighthouse();
    this.grandstand();
    this.billboards();
    this.boats();
    this.group.traverse((o) => { if (o instanceof Mesh && !(o instanceof InstancedMesh) && o !== sea) o.castShadow = o.receiveShadow = true; });
  }

  /** @param density 0..1 share of the grass tufts to draw */
  setGrass(density: number) { for (const g of this.grass) { g.count = Math.floor((g.userData.total as number) * density); g.visible = g.count > 0; } }

  private instanced(geometry: BufferGeometry, spots: Spot[], material: Material = this.mat, shadow = true) {
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), sc = new Vector3(), c = new Color();
    const chunks = new Map<string, Spot[]>(), made: InstancedMesh[] = [];
    for (const p of spots) { const k = `${Math.floor(p.x / CHUNK)},${Math.floor(p.z / CHUNK)}`; const l = chunks.get(k); if (l) l.push(p); else chunks.set(k, [p]); }
    for (const list of chunks.values()) {
      const mesh = new InstancedMesh(geometry, material, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.r);
        mesh.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q, sc.setScalar(p.s)));
        mesh.setColorAt(i, c.set(p.tint ?? 0xffffff));
      });
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh); made.push(mesh);
    }
    return made;
  }

  /** Steepness between two sides of a spot, used to reject cliffs. */
  private steep(x: number, z: number, d = 5) {
    const t = this.terrain;
    return Math.max(Math.abs(t.heightAt(x + d, z) - t.heightAt(x - d, z)), Math.abs(t.heightAt(x, z + d) - t.heightAt(x, z - d))) / (2 * d);
  }

  private vegetation() {
    const r = rng(96), p = this.path, hit = newHit();
    const atlas = T.plantAtlas(), mat = plantMaterial(atlas.map, atlas.alphaMap);

    // Stone pine: leaning trunk, forked limbs, flat dense crown.
    let g = new GeoBuilder().color(0xe0cdb8);
    trunk(g, [[0, -1, 0], [0.15, 2.4, 0.1], [0.45, 5, 0.25], [0.5, 6.4, 0.3]], [0.36, 0.28, 0.22, 0.12]);
    for (const [x, z] of [[2.2, 0.9], [-1.4, 1.6], [0.2, -2]]) trunk(g, [[0.42, 4.6, 0.22], [x * 0.7, 6, z * 0.7], [x, 6.8, z]], [0.14, 0.1, 0.04], 4);
    for (let k = 0; k < 62; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 3.1; g.color(r() < 0.5 ? 0xb9c79a : 0x93a97c); card(g, [0.3 + Math.cos(a) * d, 6.7 + r() * 1.5 * (1 - d / 4.4), 0.2 + Math.sin(a) * d], 1.9 + r() * 0.8, r, LEAF, 0.85); }
    const umbrella = crown(g.build(), 5.9, 5.4);
    // Tall conifer / cypress mix for the hills.
    g = new GeoBuilder().color(0xc7b39c);
    trunk(g, [[0, -1, 0], [0, 3, 0], [0.05, 7.5, 0]], [0.28, 0.2, 0.05], 5);
    for (let k = 0; k < 66; k++) { const h = 1 + (k / 66) * 7.8, w = 1.75 * (1 - h / 10.2) ** 0.8, a = k * 2.4; g.color(k % 2 ? 0x7d9a6c : 0x64845a); card(g, [Math.cos(a) * w * 0.75, h, Math.sin(a) * w * 0.75], 1.25 + w * 0.75, r, LEAF, 0.7); }
    const conifer = crown(g.build(), 0.9, 4, 0.15);
    // Palm: curved trunk, arching fronds.
    g = new GeoBuilder().color(0xe6d6bf);
    trunk(g, [[0, -1, 0], [0.12, 2, 0], [0.42, 4.6, 0], [0.95, 7.2, 0], [1.2, 8.2, 0]], [0.3, 0.2, 0.17, 0.15, 0.2], 7);
    for (let k = 0; k < 17; k++) {
      const a = (k / 17) * 6.283 + r() * 0.3, lift = 0.95 - (k % 3) * 0.55, L = 3.3 + r() * 0.7, dx = Math.cos(a), dz = Math.sin(a), [u, v] = FROND;
      g.color(k % 3 === 2 ? 0xc9c08a : 0xc4d296);
      const at = (t: number, w: number): P3 => { const o = t * L; return [1.2 + dx * o * 0.92 - dz * w, 8.2 + lift * o - 0.36 * o * o * (0.75 + 0.12 * lift) - Math.abs(w) * 0.3, dz * o * 0.92 + dx * w]; };
      for (let j = 0; j < 5; j++) for (const s of [-1, 1]) {
        const t0 = j / 5, t1 = (j + 1) / 5, W = 0.95 * s, mid = v + 0.25, e = mid + s * 0.245;
        g.quad(at(t0, 0), at(t1, 0), at(t1, W), at(t0, W), [[u + t0 * 0.49 + 0.005, mid], [u + t1 * 0.49 + 0.005, mid], [u + t1 * 0.49 + 0.005, e], [u + t0 * 0.49 + 0.005, e]]);
      }
    }
    const palm = crown(g.build(), 6.9, 6.6, 0.5);
    g = new GeoBuilder();
    for (let k = 0; k < 20; k++) { const a = r() * 6.283, d = r() * 0.95; g.color(k % 4 ? 0xb7c48e : 0xd9c98e); card(g, [Math.cos(a) * d, 0.35 + r() * 0.65, Math.sin(a) * d], 1.15, r, LEAF, 0.9); }
    const bush = crown(g.build(), -1, -0.2);
    g = new GeoBuilder().color(0xffffff);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI, x = Math.cos(a) * 0.55, z = Math.sin(a) * 0.55; g.quad([-x, -0.06, -z], [x, -0.06, z], [x, 0.55, z], [-x, 0.55, -z], uvs(TUFT)); }
    const tuft = crown(g.build(), -1, -1.4, 1.5);
    const rock = new GeoBuilder().color(0x9c8874).blob(0, 0.3, 0, 1.5, 1.1, 9, 6, 0.16).build();

    const sets: Record<'conifer' | 'umbrella' | 'palm' | 'bush' | 'rock' | 'tuft', Spot[]> = { conifer: [], umbrella: [], palm: [], bush: [], rock: [], tuft: [] };
    const tints = [0xffffff, 0xe9f0dc, 0xfff0d6, 0xd9e6d2];
    /** Distance beyond the barrier; negative on the road side. */
    const clearance = (x: number, z: number) => { p.query(x, z, -1, hit); return Math.abs(hit.lat) - (hit.lat < 0 ? hit.wallL : hit.wallR); };
    for (let k = 0; k < 7600; k++) {
      const s = r() * p.length, side = r() < 0.5 ? -1 : 1, i = p.indexAt(s);
      const lat = side * ((side < 0 ? p.wallL : p.wallR)[i] + 4 + r() ** 2 * 170);
      const x = p.x[i] + p.rx[i] * lat, z = p.z[i] + p.rz[i] * lat, away = clearance(x, z);
      if (away < 3.5 || p.bridge[hit.index] || (p.tunnel[hit.index] && away < 44)) continue;
      const y = this.terrain.heightAt(x, z);
      if (y < 3 || y > 105) continue;
      const steep = this.steep(x, z);
      const spot = { x, y: y - 0.25, z, r: r() * 6.28, s: 0.85 + r() * 0.6, tint: tints[Math.floor(r() * 4)] };
      if (steep > 0.7) { if (steep < 1.4 && r() < 0.5) sets.rock.push({ ...spot, s: 1 + r() * 2.4 }); continue; }
      const wood = noise2(x / 46, z / 46), coast = this.terrain.coast(x, z), tall = away > 6, stand = hit.s > p.length - 90 && hit.lat > 0 && away < 32;
      if (tall && !stand && y > 21 && wood > -0.25 && sets.conifer.length < 900) sets.conifer.push({ ...spot, s: spot.s * 1.15 });
      else if (tall && !stand && y <= 26 && wood > 0.05 && coast > 14 && sets.umbrella.length < 380) sets.umbrella.push(spot);
      else if (away < 70) sets.bush.push({ ...spot, s: 0.6 + r() * 1.1 });
    }
    // Palm avenue: start straight and the run to the last corner.
    for (const [a, b, sides] of [[20, 560, [-1, 1]], [2330, 2352, [1]], [2735, 2960, [1]]] as const) for (let s = a; s < b; s += 23) for (const side of sides) {
      const i = p.indexAt(s), lat = side * ((side < 0 ? p.wallL : p.wallR)[i] + 3.4), x = p.x[i] + p.rx[i] * lat, z = p.z[i] + p.rz[i] * lat;
      if (clearance(x, z) < 2) continue;
      sets.palm.push({ x, y: this.groundNear(i, lat, x, z) - 0.2, z, r: r() * 6.28, s: 0.95 + r() * 0.35 });
    }
    // Grass and flowers along both verges, thinning with distance.
    for (let k = 0; k < 30000; k++) {
      const i = Math.floor(r() * p.n), side = r() < 0.5 ? -1 : 1, w = (side < 0 ? p.wallL : p.wallR)[i];
      if (p.bridge[i] || p.tunnel[i]) continue;
      const lat = side * (w + 0.9 + r() ** 1.7 * 24), x = p.x[i] + p.rx[i] * lat + (r() - 0.5) * 2, z = p.z[i] + p.rz[i] * lat + (r() - 0.5) * 2;
      if (clearance(x, z) < 0.6) continue;
      const y = this.groundNear(i, lat, x, z);
      if (y < 3.4) continue;
      sets.tuft.push({ x, y, z, r: r() * 3.14, s: 0.65 + r() * 0.8, tint: r() < 0.12 ? 0xffe9a0 : tints[Math.floor(r() * 4)] });
    }
    this.instanced(conifer, sets.conifer, mat); this.instanced(umbrella, sets.umbrella, mat); this.instanced(palm, sets.palm, mat); this.instanced(bush, sets.bush, mat);
    this.instanced(rock, sets.rock, plain());
    for (const m of this.instanced(tuft, sets.tuft, mat, false)) { m.userData.total = m.count; this.grass.push(m); }
  }

  /** Ground height including the skirt that joins the barriers to the landscape. */
  private groundNear(i: number, lat: number, x: number, z: number) {
    const p = this.path, side = Math.sign(lat), w = (side < 0 ? p.wallL : p.wallR)[i] + 0.1, t = (Math.abs(lat) - w) / 7.5, land = this.terrain.heightAt(x, z);
    if (t >= 1) return land;
    const g = p.y[i] + p.crossHeight(i, side * w) - 0.05, o = side * (w + 7.5);
    const end = Math.min(this.terrain.heightAt(p.x[i] + p.rx[i] * o, p.z[i] + p.rz[i] * o) - 0.7, g);
    return Math.max(land, g + (end - g) * t);
  }

  private village() {
    const r = rng(7), p = this.path, hit = newHit();
    // Whitewashed house with textured fronts and tiled gable roof; hotels reuse the facade.
    const block = (w: number, d: number, h: number, floors: number) => {
      const walls = new GeoBuilder().color(0xffffff), y0 = -2.4;
      const V = floors / 2;
      for (const [ax, az, bx, bz, n] of [[-w, d, w, d, w], [w, -d, -w, -d, w], [w, d, w, -d, d], [-w, -d, -w, d, d]]) {
        const U = Math.max(1, Math.round((n * 2) / 7));
        walls.quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], [[0, 0], [U, 0], [U, V], [0, V]]);
        walls.quad([ax, y0, az], [bx, y0, bz], [bx, 0, bz], [ax, 0, az], [[0, 0.005], [U, 0.005], [U, 0.01], [0, 0.01]]);
      }
      return walls;
    };
    const facade = plain({ map: T.facadeTexture() }), tiles = plain({ map: T.roofTexture() });
    const roof = new GeoBuilder().color(0xffffff), e = 5.6, t = 7.7;
    for (const s of [-1, 1]) roof.quad([-4.1 * s, e, 3.3 * s], [4.1 * s, e, 3.3 * s], [4.1 * s, t, 0], [-4.1 * s, t, 0], [[0, 0], [4, 0], [4, 2], [0, 2]]).quad([4.1 * s, e, 3.3 * s], [-4.1 * s, e, 3.3 * s], [-4.1 * s, e - 0.15, 2.6 * s], [4.1 * s, e - 0.15, 2.6 * s]);
    roof.map(() => [0.03, 0.4]).color(0xfff4e6).tri([3.5, 5.5, 2.7], [3.5, 5.5, -2.7], [3.5, 7.35, 0]).tri([-3.5, 5.5, -2.7], [-3.5, 5.5, 2.7], [-3.5, 7.35, 0]);
    const spots: Spot[] = [];
    const tints = [0xffffff, 0xfff0d8, 0xffd9b8, 0xf3e6ff];
    for (let k = 0; k < 2600 && spots.length < 64; k++) {
      // Two clusters: inland of the start straight, and beside the last corners.
      const a = r() < 0.6, x = a ? 45 + r() * 120 : 130 + r() * 230, z = a ? -190 + r() * 420 : 300 + r() * 95;
      p.query(x, z, -1, hit);
      const away = Math.abs(hit.lat) - (hit.lat < 0 ? hit.wallL : hit.wallR);
      if (away < 16 || (a && x < 62 && z > 10) || this.steep(x, z) > 0.32 || this.terrain.coast(x, z) < 22 || this.terrain.heightAt(x, z) < 5) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.z - z) < 12.5)) continue;
      spots.push({ x, y: Math.min(...[-3, 3].flatMap((d) => [this.terrain.heightAt(x + d, z), this.terrain.heightAt(x, z + d)])), z, r: Math.floor(r() * 4) * 1.571 + (r() - 0.5) * 0.3, s: 0.85 + r() * 0.35, tint: tints[Math.floor(r() * 4)] });
    }
    this.instanced(block(3.5, 2.7, 5.6, 2).build(), spots, facade); this.instanced(roof.build(), spots, tiles);

    // Seafront hotels behind the grandstand side and by the last corners.
    const hotel = block(14, 6.5, 19.2, 7), slabs = new GeoBuilder().color(0xf6f1e6);
    for (let f = 1; f <= 6; f++) for (const s of [-1, 1]) slabs.color(0xf6f1e6).box(0, f * 2.74, s * 7.2, 27, 0.22, 1.5).color(0xbfd4dc).box(0, f * 2.74 + 0.6, s * 7.9, 27, 0.85, 0.05);
    slabs.color(0xf6f1e6).box(0, 19.6, 0, 29, 0.9, 14).color(0x3b7f8c).box(-6, 21, 0, 7, 2.2, 5);
    const big: Spot[] = [];
    for (const [x, z, a] of [[78, 96, 1.57], [84, 150, 1.45], [92, -62, 1.62], [150, 330, 0.1], [215, 338, -0.05]] as const) {
      if (this.steep(x, z, 9) > 0.35) continue;
      p.query(x, z, -1, hit);
      if (Math.abs(hit.lat) - (hit.lat < 0 ? hit.wallL : hit.wallR) < 24) continue;
      big.push({ x, y: this.terrain.heightAt(x, z), z, r: a, s: 1 });
    }
    this.instanced(hotel.build(), big, facade); this.instanced(slabs.build(), big);
  }

  private lighthouse() {
    // Highest dry spot on the headland.
    const x = -80, z = -372;
    const y = this.terrain.heightAt(x, z);
    const g = new GeoBuilder().color(0xcfc4ae).frustum(0, -5, 0, 7.5, 7, 6.2, 10);
    const N = 6;
    for (let k = 0; k < N; k++) g.color(k % 2 ? 0xfaf6ea : 0xff7a1f).frustum(0, 1.2 + k * 4, 0, 3.6 - k * 0.24, 3.6 - (k + 1) * 0.24, 4, 24, k === N - 1);
    g.color(0x12305e).frustum(0, 25.2, 0, 3, 3, 0.5, 10).color(0xfff0b0).frustum(0, 25.7, 0, 1.5, 1.5, 2.4, 8).color(0x12305e).frustum(0, 28.1, 0, 2.1, 0, 1.9, 8, false);
    g.color(0xfaf6ea).box(7, 1.4, 5, 7, 6, 5).color(0xd8622f).hexa([[3.1, 4.4, 2.1], [10.9, 4.4, 2.1], [10.9, 4.4, 7.9], [3.1, 4.4, 7.9]], [[3.1, 6.2, 4.95], [10.9, 6.2, 4.95], [10.9, 6.2, 5.05], [3.1, 6.2, 5.05]]);
    const m = new Mesh(g.build(), this.mat);
    m.position.set(x, y, z);
    m.scale.setScalar(1.25);
    this.group.add(m);
  }

  private grandstand() {
    const p = this.path, i = p.indexAt(p.length - 38);
    const solid = new GeoBuilder(), crowd = new GeoBuilder().color(0xffffff);
    const L = 32;
    for (let k = 0; k < 7; k++) {
      const x = k * 1.7, y = 1.6 + k * 0.95;
      solid.color(k % 2 ? 0xd9d3c2 : 0xeae5d6).box(x + 0.85, y / 2 - 3, 0, 1.7, y + 6, L * 2);
      crowd.quad([x + 0.7, y, L], [x + 0.7, y, -L], [x + 0.7, y + 1.15, -L], [x + 0.7, y + 1.15, L], [[k * 0.37, 0], [k * 0.37 + 9, 0], [k * 0.37 + 9, 1], [k * 0.37, 1]]);
    }
    solid.color(0xeae5d6).box(12.4, 2.5, 0, 0.5, 17, L * 2);
    solid.color(0x19a7a0).hexa([[0.5, 11.8, -L], [12.8, 10.6, -L], [12.8, 10.6, L], [0.5, 11.8, L]], [[0.5, 12.1, -L], [12.8, 10.9, -L], [12.8, 10.9, L], [0.5, 12.1, L]]);
    const g = new Group();
    g.add(new Mesh(solid.build(), this.mat), new Mesh(crowd.build(), new MeshStandardMaterial({ map: T.crowdTexture(), roughness: 0.9 })));
    const lat = p.wallR[i] + 5;
    g.position.set(p.x[i] + p.rx[i] * lat, p.y[i], p.z[i] + p.rz[i] * lat);
    g.rotation.y = -p.heading[i];
    this.group.add(g);
  }

  private billboards() {
    const p = this.path;
    const ads: Array<[string, string, string, string, number, number]> = [
      ['MARESIA COLA', '#e8364f', '#fff3d0', '#ffd23c', 250, 1], ['ONDA RÁDIO 96', '#19a7a0', '#ffffff', '#12305e', 470, 1],
      ['SAL & SOL', '#ffd23c', '#12305e', '#ff7a1f', 1330, -1], ['PNEUS GAIVOTA', '#12305e', '#ffd23c', '#19a7a0', 1890, -1], ['CAFÉ FAROL', '#ff7a1f', '#fff3d0', '#12305e', 2230, -1],
    ];
    for (const [text, bg, fg, stripe, s, side] of ads) {
      const i = p.indexAt(s), lat = side * ((side < 0 ? p.wallL : p.wallR)[i] + 5.5);
      const x = p.x[i] + p.rx[i] * lat, z = p.z[i] + p.rz[i] * lat, y = p.y[i];
      const frame = new Mesh(new GeoBuilder().color(0x54606e).box(-3.6, -0.6, -0.1, 0.4, 7, 0.4).box(3.6, -0.6, -0.1, 0.4, 7, 0.4).color(0xf4f1e6).box(0, 4.6, 0, 10.4, 3.6, 0.35).build(), this.mat);
      const face = new Mesh(new PlaneGeometry(10, 3.2), new MeshStandardMaterial({ roughness: 0.5, map: T.signTexture(128, 40, bg, fg, text, stripe) }));
      face.position.set(0, 4.6, 0.2);
      const g = new Group();
      g.add(frame, face);
      g.position.set(x, y, z);
      g.rotation.y = -p.heading[i] - side * 0.35;
      this.group.add(g);
    }
  }

  private boats() {
    const g = new GeoBuilder().color(0xfaf6ea).hexa([[-0.7, -0.6, -2.6], [0.7, -0.6, -2.6], [0.7, -0.6, 2.8], [-0.7, -0.6, 2.8]], [[-0.3, 1, -4], [0.3, 1, -4], [1.4, 0.9, 3.2], [-1.4, 0.9, 3.2]])
      .color(0x7a4d2c).box(0, 5, 0, 0.18, 9, 0.18);
    // Sails as thin double-faced wedges.
    g.color(0xffffff).hexa([[-0.05, 1.7, 0.2], [0.05, 1.7, 0.2], [0.05, 1.7, 3.6], [-0.05, 1.7, 3.6]], [[-0.05, 9.2, 0.2], [0.05, 9.2, 0.2], [0.05, 9.2, 0.35], [-0.05, 9.2, 0.35]]);
    g.color(0xff7a1f).hexa([[-0.05, 1.7, -3.4], [0.05, 1.7, -3.4], [0.05, 1.7, -0.2], [-0.05, 1.7, -0.2]], [[-0.05, 7.8, -0.35], [0.05, 7.8, -0.35], [0.05, 7.8, -0.2], [-0.05, 7.8, -0.2]]);
    const spots = ([[-190, -120], [-260, 40], [-170, 180], [-380, -260], [-300, 330], [60, 640], [330, 610], [470, 700], [-140, 520]] as const).map(([x, z], k) => ({ x, y: 0.2, z, r: k * 1.3, s: 1.5 + (k % 3) * 0.4 }));
    this.instanced(g.build(), spots);
  }
}
