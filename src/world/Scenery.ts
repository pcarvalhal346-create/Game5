import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Texture } from 'three';
import { GeoBuilder } from '../core/GeoBuilder';
import { noise2, rng } from '../core/math';
import { newHit, type TrackPath } from '../track/TrackPath';
import type { Terrain } from './Terrain';
import * as T from './textures';

/** Vegetation, houses, boats, lighthouse, grandstand and the ocean. */
export class Scenery {
  readonly group = new Group();
  private readonly sea: Mesh;
  private readonly seaMap: Texture;
  private readonly mat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });

  constructor(private path: TrackPath, private terrain: Terrain) {
    this.seaMap = T.seaTexture();
    this.seaMap.repeat.set(260, 260);
    this.sea = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: this.seaMap }));
    this.sea.position.set(300, 0, 0);
    this.group.add(this.sea);
    this.vegetation();
    this.village();
    this.lighthouse();
    this.grandstand();
    this.billboards();
    this.boats();
  }

  update(time: number) {
    this.seaMap.offset.set((time * 0.012) % 1, (time * 0.02) % 1);
    this.sea.position.y = Math.sin(time * 0.6) * 0.12;
  }

  private instanced(geometry: BufferGeometry, spots: Array<{ x: number; y: number; z: number; r: number; s: number; tint?: number }>, material = this.mat) {
    const mesh = new InstancedMesh(geometry, material, spots.length);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), sc = new Vector3(), c = new Color();
    spots.forEach((p, i) => {
      q.setFromAxisAngle(up, p.r);
      mesh.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q, sc.setScalar(p.s)));
      mesh.setColorAt(i, c.set(p.tint ?? 0xffffff));
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  /** Steepness between two sides of a spot, used to reject cliffs. */
  private steep(x: number, z: number, d = 5) {
    const t = this.terrain;
    return Math.max(Math.abs(t.heightAt(x + d, z) - t.heightAt(x - d, z)), Math.abs(t.heightAt(x, z + d) - t.heightAt(x, z - d))) / (2 * d);
  }

  private vegetation() {
    const r = rng(96), p = this.path, hit = newHit();
    const spruce = new GeoBuilder().color(0x7a4d2c).frustum(0, -0.8, 0, 0.32, 0.26, 2.6, 5, false)
      .color(0x2f7a3b).frustum(0, 1.4, 0, 2.3, 0.9, 2.6, 6).color(0x378a43).frustum(0, 3.3, 0, 1.8, 0.6, 2.3, 6).color(0x43994b).frustum(0, 5, 0, 1.25, 0, 2.6, 6, false).build();
    const umbrella = new GeoBuilder().color(0x8a5a36).frustum(0, -0.8, 0, 0.36, 0.24, 6.4, 5, false)
      .color(0x3c8f3f).blob(0, 6.3, 0, 3.4, 1.35, 7, 4, 0.12).color(0x56a848).blob(0.7, 7.2, 0.3, 2.1, 0.9, 6, 3, 0.1).build();
    const bush = new GeoBuilder().color(0x4a9a3c).blob(0, 0.35, 0, 1.25, 0.95, 6, 3, 0.16).color(0xf2c53d).blob(0.5, 0.95, 0.2, 0.5, 0.35, 5, 2).build();
    const rock = new GeoBuilder().color(0xa88462).blob(0, 0.3, 0, 1.5, 1.1, 5, 3, 0.22).build();
    const sets: Record<'spruce' | 'umbrella' | 'bush' | 'rock', Array<{ x: number; y: number; z: number; r: number; s: number; tint: number }>> = { spruce: [], umbrella: [], bush: [], rock: [] };
    const tints = [0xffffff, 0xe6f2d8, 0xfff0d0, 0xd8ecd8];
    for (let k = 0; k < 5200; k++) {
      const s = r() * p.length, side = r() < 0.5 ? -1 : 1, i = p.indexAt(s);
      const wall = (side < 0 ? p.wallL : p.wallR)[i];
      const lat = side * (wall + 5 + r() ** 2 * 150);
      const x = p.x[i] + p.rx[i] * lat, z = p.z[i] + p.rz[i] * lat;
      p.query(x, z, -1, hit);
      const away = Math.abs(hit.lat) - (hit.lat < 0 ? hit.wallL : hit.wallR);
      if (away < 4.5 || p.bridge[hit.index]) continue;
      if (p.tunnel[hit.index] && away < 44) continue;
      const y = this.terrain.heightAt(x, z);
      if (y < 3 || y > 95) continue;
      const steep = this.steep(x, z);
      const spot = { x, y: y - 0.25, z, r: r() * 6.28, s: 0.8 + r() * 0.55, tint: tints[Math.floor(r() * 4)] };
      if (steep > 0.7) { if (steep < 1.2 && r() < 0.3) sets.rock.push({ ...spot, s: 1 + r() * 1.6 }); continue; }
      // Woods come in clumps; the coast keeps its open views.
      const wood = noise2(x / 46, z / 46), coast = this.terrain.coast(x, z);
      const tall = away > 6.5 && (coast > 55 || away > 9);
      if (tall && y > 21 && wood > -0.15 && sets.spruce.length < 620) sets.spruce.push(spot);
      else if (tall && y <= 26 && wood > 0.12 && sets.umbrella.length < 260 && !(hit.s < 420 && hit.lat > 0 && away < 34)) sets.umbrella.push(spot);
      else if (r() < 0.22 && away < 60) sets.bush.push({ ...spot, s: 0.6 + r() * 0.8 });
    }
    this.instanced(spruce, sets.spruce); this.instanced(umbrella, sets.umbrella); this.instanced(bush, sets.bush); this.instanced(rock, sets.rock);
  }

  private village() {
    const r = rng(7), p = this.path, hit = newHit();
    const g = new GeoBuilder();
    // Whitewashed house: blue base band, terracotta gable roof, door and windows.
    g.color(0xfaf6ea).box(0, 1.6, 0, 7, 8, 5.4).color(0x2a62b8).box(0, 0.1, 0, 7.12, 1.6, 5.52);
    const e = 5.6, t = 7.6;
    g.color(0xd8622f).hexa([[-3.9, e, -3.1], [3.9, e, -3.1], [3.9, e, 3.1], [-3.9, e, 3.1]], [[-3.9, t, -0.05], [3.9, t, -0.05], [3.9, t, 0.05], [-3.9, t, 0.05]]);
    for (const s of [-1, 1]) {
      g.color(0x2a62b8).box(0, 1.7, s * 2.72, 1.1, 2.2, 0.1);
      for (const x of [-2.2, 2.2]) g.color(0x2a62b8).box(x, 3.6, s * 2.71, 1.3, 1.5, 0.08).color(0x254058).box(x, 3.6, s * 2.75, 0.95, 1.15, 0.08);
    }
    g.color(0xfaf6ea).box(2.3, 7.4, 1, 0.8, 1.8, 0.8);
    const spots: Array<{ x: number; y: number; z: number; r: number; s: number; tint: number }> = [];
    const tints = [0xffffff, 0xfff3d6, 0xffe2cc, 0xeaf4ff];
    for (let k = 0; k < 2600 && spots.length < 46; k++) {
      // Two clusters: inland of the start straight, and beside the last corners.
      const a = r() < 0.6, x = a ? 45 + r() * 120 : 130 + r() * 230, z = a ? -190 + r() * 420 : 300 + r() * 95;
      p.query(x, z, -1, hit);
      const away = Math.abs(hit.lat) - (hit.lat < 0 ? hit.wallL : hit.wallR);
      if (away < 16 || (a && x < 62 && z > 10) || this.steep(x, z) > 0.32 || this.terrain.coast(x, z) < 22 || this.terrain.heightAt(x, z) < 5) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.z - z) < 12.5)) continue;
      spots.push({ x, y: Math.min(...[-3, 3].flatMap((d) => [this.terrain.heightAt(x + d, z), this.terrain.heightAt(x, z + d)])), z, r: Math.floor(r() * 4) * 1.571 + (r() - 0.5) * 0.3, s: 0.85 + r() * 0.35, tint: tints[Math.floor(r() * 4)] });
    }
    this.instanced(g.build(), spots);
  }

  private lighthouse() {
    // Highest dry spot on the headland.
    let x = -80, z = -372;
    const y = this.terrain.heightAt(x, z);
    const g = new GeoBuilder().color(0xcfc4ae).frustum(0, -5, 0, 7.5, 7, 6.2, 10);
    const N = 6;
    for (let k = 0; k < N; k++) g.color(k % 2 ? 0xfaf6ea : 0xff7a1f).frustum(0, 1.2 + k * 4, 0, 3.6 - k * 0.24, 3.6 - (k + 1) * 0.24, 4, 10, k === N - 1);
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
    g.add(new Mesh(solid.build(), this.mat), new Mesh(crowd.build(), new MeshLambertMaterial({ map: T.crowdTexture() })));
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
      const face = new Mesh(new PlaneGeometry(10, 3.2), new MeshLambertMaterial({ map: T.signTexture(128, 40, bg, fg, text, stripe) }));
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
