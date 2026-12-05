import { PHYSICS } from '../src/core/Config';
import type { Simulation } from '../src/core/Simulation';
import { colliderDistance } from '../src/systems/Collision';
import { obstacleOffset } from '../src/systems/ObstacleTypes';

/**
 * Search-based autopilot used to prove that generated courses are beatable.
 * Every few physics steps it looks ahead with a depth-first search over
 * flap / no-flap decisions and picks the first decision that keeps the bat
 * alive for the whole horizon.
 */
export class Bot {
  decisionSteps = 4;
  horizon = 26;
  private budget = 0;

  constructor(private sim: Simulation) {}

  private collides(x: number, y: number, t: number): boolean {
    const sim = this.sim;
    const prof = sim.obstacles.generator.profile;
    const r = PHYSICS.batRadius + 0.02;
    if (y + r > prof.ceil(x) || y - r < prof.floor(x)) return true;
    const list = sim.obstacles.active;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (Math.abs(x - o.x) > o.halfWidth + 1.6) continue;
      const off = obstacleOffset(o, t);
      for (let c = 0; c < o.colliderCount; c++) {
        if (colliderDistance(o.colliders[c], x, y, off) < r) return true;
      }
    }
    return false;
  }

  private target(x: number): number {
    const o = this.sim.obstacles.nextAhead(x - 0.3);
    return o ? o.gapY + o.moveOffset : 0;
  }

  private search(x: number, y: number, vy: number, t: number, depth: number): boolean {
    if (depth >= this.horizon) return true;
    if (--this.budget < 0) return false;
    const goal = this.target(x);
    const preferFlap = y < goal - 0.25 && vy < 1.5;
    for (let k = 0; k < 2; k++) {
      const flap = k === 0 ? preferFlap : !preferFlap;
      let nx = x, ny = y, nvy = flap ? PHYSICS.flapVelocity : vy, nt = t;
      let dead = false;
      for (let s = 0; s < this.decisionSteps; s++) {
        const dt = PHYSICS.step;
        nvy = Math.max(PHYSICS.maxFallSpeed, Math.min(PHYSICS.maxRiseSpeed, nvy + PHYSICS.gravity * dt));
        ny += nvy * dt;
        nx += this.sim.speed * dt;
        nt += dt;
        if (this.collides(nx, ny, nt)) {
          dead = true;
          break;
        }
      }
      if (!dead && this.search(nx, ny, nvy, nt, depth + 1)) return true;
    }
    return false;
  }

  /** Decide whether to flap now. */
  decide(): boolean {
    const b = this.sim.body;
    const goal = this.target(b.x);
    const preferFlap = b.y < goal - 0.25 && b.vy < 1.5;
    for (const flap of [preferFlap, !preferFlap]) {
      this.budget = 4000;
      let x = b.x, y = b.y, vy = flap ? PHYSICS.flapVelocity : b.vy, t = this.sim.time;
      let dead = false;
      for (let s = 0; s < this.decisionSteps; s++) {
        vy = Math.max(PHYSICS.maxFallSpeed, Math.min(PHYSICS.maxRiseSpeed, vy + PHYSICS.gravity * PHYSICS.step));
        y += vy * PHYSICS.step;
        x += this.sim.speed * PHYSICS.step;
        t += PHYSICS.step;
        if (this.collides(x, y, t)) {
          dead = true;
          break;
        }
      }
      if (!dead && this.search(x, y, vy, t, 1)) return flap;
    }
    return preferFlap;
  }

  /** Plays until death or until `gates` gates are passed. Returns gates passed. */
  play(gates: number, maxSteps = 400000): number {
    const sim = this.sim;
    let step = 0;
    while (sim.alive && sim.score.stats.gates < gates && step < maxSteps) {
      if (step % this.decisionSteps === 0 && this.decide()) sim.flap();
      sim.step(PHYSICS.step);
      step++;
    }
    return sim.score.stats.gates;
  }
}
