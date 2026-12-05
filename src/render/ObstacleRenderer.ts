import * as THREE from 'three';
import type { MaterialLibrary } from './Materials';
import type { ObstacleRenderHooks } from '../systems/ObstacleManager';
import type { Obstacle, Piece, PieceKind } from '../systems/ObstacleTypes';
import {
  boulderGeometry,
  columnGeometry,
  creatureGeometry,
  crystalGeometry,
  mushroomGeometry,
  orbGeometry,
  pickupGeometry,
  slabGeometry,
  spikeGeometry,
  vineGeometry,
  webGeometry,
} from '../models/ProceduralGeometry';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * A fixed-capacity InstancedMesh with a free-list of slots.
 * Each slot carries per-instance seed / tint attributes for shading variation.
 */
export class InstancePool {
  readonly mesh: THREE.InstancedMesh;
  private free: number[] = [];
  private seeds: THREE.InstancedBufferAttribute;
  private tints: THREE.InstancedBufferAttribute;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number) {
    const g = geometry.clone();
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.tints = new THREE.InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1);
    this.seeds.setUsage(THREE.DynamicDrawUsage);
    this.tints.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSeed', this.seeds);
    g.setAttribute('aTint', this.tints);
    this.mesh = new THREE.InstancedMesh(g, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = capacity - 1; i >= 0; i--) {
      this.free.push(i);
      this.mesh.setMatrixAt(i, ZERO);
    }
  }

  acquire(seed: number, tint = 1): number {
    const slot = this.free.pop();
    if (slot === undefined) return -1;
    this.seeds.setX(slot, seed);
    this.tints.setX(slot, tint);
    this.seeds.needsUpdate = true;
    this.tints.needsUpdate = true;
    return slot;
  }

  set(slot: number, m: THREE.Matrix4): void {
    this.mesh.setMatrixAt(slot, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  release(slot: number): void {
    if (slot < 0) return;
    this.mesh.setMatrixAt(slot, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.free.push(slot);
  }

  releaseAll(): void {
    this.free.length = 0;
    for (let i = this.capacity - 1; i >= 0; i--) {
      this.free.push(i);
      this.mesh.setMatrixAt(i, ZERO);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

const VARIANTS: Record<PieceKind, number> = {
  spike: 4,
  column: 3,
  crystal: 2,
  boulder: 4,
  slab: 2,
  vine: 2,
  mushroom: 2,
  web: 2,
  creature: 1,
};

/**
 * Mirrors the simulation's obstacles with instanced meshes. Every obstacle
 * piece maps to one instance slot: the whole obstacle field costs ~20 draw
 * calls no matter how many obstacles are on screen.
 */
export class ObstacleRenderer implements ObstacleRenderHooks {
  readonly group = new THREE.Group();
  private pools = new Map<string, InstancePool>();
  private crystals: InstancePool;
  private orbs: InstancePool;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpQ2 = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private axisZ = new THREE.Vector3(0, 0, 1);
  private axisY = new THREE.Vector3(0, 1, 0);
  private axisX = new THREE.Vector3(1, 0, 0);
  /** Active obstacles (for per-frame pickup animation). */
  private live = new Set<Obstacle>();
  private time = 0;

  constructor(lib: MaterialLibrary) {
    const rock = lib.world({ look: 'ROCK', instanced: true });
    const crystal = lib.world({ look: 'CRYSTAL', instanced: true });
    const organic = lib.world({ look: 'ORGANIC', instanced: true });
    const vine = lib.world({ look: 'ORGANIC', instanced: true, sway: true });
    const web = lib.world({ look: 'WEB', instanced: true, sway: true, side: THREE.DoubleSide });
    const creature = lib.world({ look: 'CREATURE', instanced: true });
    const make = (kind: PieceKind, v: number): THREE.BufferGeometry => {
      switch (kind) {
        case 'spike':
          return spikeGeometry(v);
        case 'column':
          return columnGeometry(v);
        case 'crystal':
          return crystalGeometry(v);
        case 'boulder':
          return boulderGeometry(v);
        case 'slab':
          return slabGeometry(v);
        case 'vine':
          return vineGeometry(v);
        case 'mushroom':
          return mushroomGeometry(v);
        case 'web':
          return webGeometry(v);
        default:
          return creatureGeometry();
      }
    };
    const matFor = (kind: PieceKind): THREE.Material => {
      switch (kind) {
        case 'crystal':
          return crystal;
        case 'vine':
          return vine;
        case 'mushroom':
          return organic;
        case 'web':
          return web;
        case 'creature':
          return creature;
        default:
          return rock;
      }
    };
    for (const kind of Object.keys(VARIANTS) as PieceKind[]) {
      for (let v = 0; v < VARIANTS[kind]; v++) {
        const geo = make(kind, v);
        const cap = kind === 'spike' ? 48 : kind === 'crystal' ? 40 : 24;
        const pool = new InstancePool(geo, matFor(kind), cap);
        geo.dispose();
        if (kind === 'web') pool.mesh.renderOrder = 2;
        this.pools.set(`${kind}:${v}`, pool);
        this.group.add(pool.mesh);
      }
    }
    const pg = pickupGeometry();
    this.crystals = new InstancePool(pg, crystal, 16);
    pg.dispose();
    const og = orbGeometry();
    this.orbs = new InstancePool(og, creature, 4);
    og.dispose();
    this.group.add(this.crystals.mesh, this.orbs.mesh);
  }

  private pool(p: Piece): InstancePool | undefined {
    return this.pools.get(`${p.kind}:${p.variant}`);
  }

  private compose(p: Piece, offsetY: number): THREE.Matrix4 {
    const y = p.y + (p.moving ? offsetY : 0);
    this.tmpP.set(p.x, y, 0);
    switch (p.kind) {
      case 'slab':
        this.tmpQ.identity();
        this.tmpS.set(p.sx, p.sy, 0.9);
        break;
      case 'boulder':
        this.tmpQ.setFromAxisAngle(this.axisZ, p.angle);
        this.tmpQ2.setFromAxisAngle(this.axisX, p.seed * 6.28);
        this.tmpQ.multiply(this.tmpQ2);
        this.tmpS.set(p.sx, p.sy, p.sx);
        break;
      case 'web':
        // Web unit space: top edge at y=0, tip at y=-1 (already hanging).
        this.tmpQ.identity();
        this.tmpS.set(p.sx, p.sy, 1);
        this.tmpP.z = -0.05;
        break;
      case 'vine':
        // Vine geometry hangs down already.
        this.tmpQ.setFromAxisAngle(this.axisY, p.seed * 6.28);
        this.tmpS.set(p.sx, p.sy, p.sx);
        break;
      case 'creature':
        this.tmpQ.setFromAxisAngle(this.axisZ, Math.sin(p.seed * 20) * 0.2);
        this.tmpS.set(p.sx, p.sx, p.sx);
        break;
      default:
        this.tmpQ.setFromAxisAngle(this.axisZ, p.angle);
        this.tmpQ2.setFromAxisAngle(this.axisY, p.seed * 6.28);
        this.tmpQ.multiply(this.tmpQ2);
        this.tmpS.set(p.sx, p.sy, p.sx);
    }
    return this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
  }

  spawn(o: Obstacle): void {
    for (let i = 0; i < o.pieceCount; i++) {
      const p = o.pieces[i];
      const pool = this.pool(p);
      if (!pool) continue;
      p.slot = pool.acquire(p.seed, 1);
      if (p.slot >= 0) pool.set(p.slot, this.compose(p, o.moveOffset));
    }
    o.crystal.slot = o.crystal.active ? this.crystals.acquire(0.3) : -1;
    o.powerup.slot = o.powerup.active ? this.orbs.acquire(0.7) : -1;
    this.live.add(o);
  }

  despawn(o: Obstacle): void {
    for (let i = 0; i < o.pieceCount; i++) {
      const p = o.pieces[i];
      const pool = this.pool(p);
      if (pool && p.slot >= 0) pool.release(p.slot);
      p.slot = -1;
    }
    if (o.crystal.slot >= 0) this.crystals.release(o.crystal.slot);
    if (o.powerup.slot >= 0) this.orbs.release(o.powerup.slot);
    o.crystal.slot = o.powerup.slot = -1;
    this.live.delete(o);
  }

  /** Hides the web pieces of an obstacle once the bat tears through them. */
  tearWeb(o: Obstacle): void {
    for (let i = 0; i < o.pieceCount; i++) {
      const p = o.pieces[i];
      if (p.kind !== 'web' || p.slot < 0) continue;
      this.pool(p)?.release(p.slot);
      p.slot = -1;
    }
  }

  move(o: Obstacle): void {
    for (let i = 0; i < o.pieceCount; i++) {
      const p = o.pieces[i];
      if (!p.moving || p.slot < 0) continue;
      const pool = this.pool(p);
      pool?.set(p.slot, this.compose(p, o.moveOffset));
    }
  }

  /** Animate pickups (spin / bob) and hide collected ones. */
  update(dt: number): void {
    this.time += dt;
    for (const o of this.live) {
      const c = o.crystal;
      if (c.slot >= 0) {
        if (!c.active) {
          this.crystals.release(c.slot);
          c.slot = -1;
        } else {
          const y = c.y + (c.moving ? o.moveOffset : 0) + Math.sin(this.time * 3 + o.id) * 0.07;
          this.tmpQ.setFromAxisAngle(this.axisY, this.time * 2.2 + o.id);
          this.tmpS.setScalar(0.2);
          this.tmpP.set(c.x, y, 0);
          this.crystals.set(c.slot, this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS));
        }
      }
      const p = o.powerup;
      if (p.slot >= 0) {
        if (!p.active) {
          this.orbs.release(p.slot);
          p.slot = -1;
        } else {
          this.tmpQ.setFromAxisAngle(this.axisY, this.time * 1.5);
          this.tmpS.setScalar(0.3 + Math.sin(this.time * 5) * 0.03);
          this.tmpP.set(p.x, p.y + Math.sin(this.time * 2) * 0.1, 0);
          this.orbs.set(p.slot, this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS));
        }
      }
    }
  }

  /** Iterates visible pickups, used to drive glow sprites. */
  forEachPickup(fn: (x: number, y: number, kind: 0 | 1) => void): void {
    for (const o of this.live) {
      if (o.crystal.active && o.crystal.slot >= 0) fn(o.crystal.x, o.crystal.y + (o.crystal.moving ? o.moveOffset : 0), 0);
      if (o.powerup.active && o.powerup.slot >= 0) fn(o.powerup.x, o.powerup.y, 1);
    }
  }

  clear(): void {
    for (const p of this.pools.values()) p.releaseAll();
    this.crystals.releaseAll();
    this.orbs.releaseAll();
    this.live.clear();
  }

  dispose(): void {
    for (const p of this.pools.values()) p.dispose();
    this.crystals.dispose();
    this.orbs.dispose();
  }
}
