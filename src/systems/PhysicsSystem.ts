import { PHYSICS } from '../core/Config';
import { colliderDistance } from './Collision';
import type { Obstacle } from './ObstacleTypes';
import type { CaveProfile } from './ProceduralGenerator';

/** Physical state of the bat. Kept separate from visuals so it can run headless. */
export class BatBody {
  x = 0;
  y = 0;
  vy = 0;
  prevX = 0;
  prevY = 0;
  radius = PHYSICS.batRadius;

  reset(x: number, y: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.vy = 0;
  }
}

export interface HitResult {
  hit: boolean;
  /** Contact point (approximate). */
  x: number;
  y: number;
  /** 0 = obstacle, 1 = ceiling, 2 = floor. */
  surface: number;
  /** Obstacle whose soft collider (web) the bat is touching, if any. */
  soft: Obstacle | null;
}

/**
 * Deterministic fixed-step integrator and collision queries.
 * Uses semi-implicit Euler which is stable and cheap at 120 Hz.
 */
export class PhysicsSystem {
  readonly result: HitResult = { hit: false, x: 0, y: 0, surface: 0, soft: null };

  integrate(b: BatBody, dt: number, speed: number): void {
    b.prevX = b.x;
    b.prevY = b.y;
    b.vy += PHYSICS.gravity * dt;
    if (b.vy < PHYSICS.maxFallSpeed) b.vy = PHYSICS.maxFallSpeed;
    if (b.vy > PHYSICS.maxRiseSpeed) b.vy = PHYSICS.maxRiseSpeed;
    b.y += b.vy * dt;
    b.x += speed * dt;
  }

  flap(b: BatBody): void {
    b.vy = PHYSICS.flapVelocity;
  }

  /**
   * Tests the bat against the cave and nearby obstacles.
   * Also records the minimal clearance per obstacle (for near-miss detection).
   */
  collide(b: BatBody, obstacles: readonly Obstacle[], count: number, profile: CaveProfile): HitResult {
    const r = this.result;
    r.hit = false;
    r.soft = null;
    const ceil = profile.ceil(b.x);
    const floor = profile.floor(b.x);
    if (b.y + b.radius > ceil) {
      r.hit = true;
      r.x = b.x;
      r.y = ceil;
      r.surface = 1;
      return r;
    }
    if (b.y - b.radius < floor) {
      r.hit = true;
      r.x = b.x;
      r.y = floor;
      r.surface = 2;
      return r;
    }
    for (let i = 0; i < count; i++) {
      const o = obstacles[i];
      if (!o.active) continue;
      // Broad phase: horizontal band around the obstacle.
      if (Math.abs(b.x - o.x) > o.halfWidth + 1.6) continue;
      let minD = Infinity;
      for (let c = 0; c < o.colliderCount; c++) {
        const col = o.colliders[c];
        const d = colliderDistance(col, b.x, b.y, o.moveOffset);
        if (col.soft) {
          if (d < b.radius) r.soft = o;
          continue;
        }
        if (d < minD) minD = d;
      }
      const clearance = minD - b.radius;
      if (clearance < o.minClearance) o.minClearance = clearance;
      if (clearance < 0) {
        r.hit = true;
        r.x = b.x + b.radius * 0.7;
        r.y = b.y;
        r.surface = 0;
        return r;
      }
    }
    return r;
  }
}
