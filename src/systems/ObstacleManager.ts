import { type Obstacle, createObstacle, obstacleOffset } from './ObstacleTypes';
import { ProceduralGenerator } from './ProceduralGenerator';

/** Optional hooks so a renderer can mirror the simulation without the simulation knowing about it. */
export interface ObstacleRenderHooks {
  spawn(o: Obstacle): void;
  despawn(o: Obstacle): void;
  move(o: Obstacle): void;
}

/**
 * Owns the pool of obstacles: spawns them ahead of the bat with the generator,
 * animates moving ones and recycles those left behind. No allocations at steady state.
 */
export class ObstacleManager {
  readonly generator = new ProceduralGenerator();
  readonly active: Obstacle[] = [];
  private pool: Obstacle[] = [];
  private nextId = 1;
  hooks: ObstacleRenderHooks | null = null;

  get count(): number {
    return this.active.length;
  }

  reset(seed: number, startX: number, startBiome: number, assist = false): void {
    this.clear();
    this.generator.reset(seed, startX, startBiome, assist);
  }

  clear(): void {
    for (let i = 0; i < this.active.length; i++) this.release(this.active[i]);
    this.active.length = 0;
  }

  private acquire(): Obstacle {
    const o = this.pool.pop() ?? createObstacle(this.nextId++);
    o.active = true;
    return o;
  }

  private release(o: Obstacle): void {
    if (!o.active) return;
    o.active = false;
    this.hooks?.despawn(o);
    this.pool.push(o);
  }

  update(viewLeft: number, viewRight: number, time: number): void {
    // Spawn ahead.
    while (this.generator.nextX < viewRight || this.active.length === 0) {
      const o = this.acquire();
      this.generator.next(o);
      o.moveOffset = obstacleOffset(o, time);
      this.active.push(o);
      this.hooks?.spawn(o);
      if (this.active.length > 64) break;
    }
    // Recycle behind (they are ordered by x).
    while (this.active.length > 0) {
      const first = this.active[0];
      if (first.x + first.halfWidth + 2.5 >= viewLeft) break;
      this.release(first);
      for (let i = 1; i < this.active.length; i++) this.active[i - 1] = this.active[i];
      this.active.length--;
    }
    // Animate moving obstacles.
    for (let i = 0; i < this.active.length; i++) {
      const o = this.active[i];
      if (o.moveAmp !== 0) {
        o.moveOffset = obstacleOffset(o, time);
        this.hooks?.move(o);
      }
    }
  }

  /** Removes obstacles within a horizontal range (used by "continue"). */
  clearRange(x0: number, x1: number): void {
    let w = 0;
    for (let i = 0; i < this.active.length; i++) {
      const o = this.active[i];
      if (o.x + o.halfWidth > x0 && o.x - o.halfWidth < x1) this.release(o);
      else this.active[w++] = o;
    }
    this.active.length = w;
  }

  /** First obstacle whose corridor is still ahead of x. */
  nextAhead(x: number): Obstacle | null {
    for (let i = 0; i < this.active.length; i++) {
      const o = this.active[i];
      if (o.x + o.halfWidth > x) return o;
    }
    return null;
  }
}
