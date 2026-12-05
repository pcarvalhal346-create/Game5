import { PHYSICS, SCORING } from './Config';
import { Emitter } from './Events';
import { ComboSystem, type GateOutcome } from '../systems/ComboSystem';
import { ObstacleManager } from '../systems/ObstacleManager';
import { BatBody, type HitResult, PhysicsSystem } from '../systems/PhysicsSystem';
import { type Difficulty, difficultyAt } from '../systems/ProceduralGenerator';
import { ScoreManager } from '../systems/ScoreManager';
import type { Obstacle } from '../systems/ObstacleTypes';

export interface SimEvents {
  gate: { o: Obstacle; points: number; perfect: boolean; nearMiss: boolean; nearPoints: number; outcome: GateOutcome };
  crystal: { x: number; y: number };
  powerup: { x: number; y: number };
  death: HitResult;
  biome: number;
  flap: { x: number; y: number };
  web: { o: Obstacle; x: number; y: number };
}

/**
 * The deterministic heart of a run: physics, obstacles, scoring and combos.
 * It knows nothing about rendering, audio or the DOM, which makes it fully
 * testable (see tests/) and reusable (e.g. for replays or bots).
 */
export class Simulation {
  readonly events = new Emitter<SimEvents>();
  readonly body = new BatBody();
  readonly physics = new PhysicsSystem();
  readonly obstacles = new ObstacleManager();
  readonly score = new ScoreManager();
  readonly combo = new ComboSystem();
  readonly difficulty: Difficulty = { speed: 0, gap: 0, spacing: 0 };
  time = 0;
  alive = true;
  invulnerable = 0;
  currentBiome = 0;
  /** How far ahead/behind of the bat obstacles are kept alive. */
  viewAhead = 14;
  viewBehind = 7;
  private flapQueued = false;
  /** Remaining time of the web slowdown. */
  slowTime = 0;

  reset(seed: number, startBiome: number, best: number, daily: boolean, assist = false): void {
    this.time = 0;
    this.slowTime = 0;
    this.alive = true;
    this.invulnerable = 0;
    this.flapQueued = false;
    this.currentBiome = startBiome;
    this.body.reset(0, 0);
    this.score.reset(best, daily);
    this.score.stats.maxBiome = startBiome;
    this.combo.reset();
    this.obstacles.reset(seed, 9, startBiome, assist && !daily);
    difficultyAt(0, this.difficulty);
    this.obstacles.update(this.body.x - this.viewBehind, this.body.x + this.viewAhead, 0);
  }

  get speed(): number {
    return this.difficulty.speed;
  }

  /** Queue a flap for the next fixed step (input is sampled once per step). */
  flap(): void {
    this.flapQueued = true;
  }

  step(dt: number): void {
    if (!this.alive) return;
    this.time += dt;
    this.score.stats.time += dt;
    if (this.invulnerable > 0) this.invulnerable -= dt;
    difficultyAt(this.score.stats.gates, this.difficulty);

    const b = this.body;
    if (this.flapQueued) {
      this.flapQueued = false;
      this.physics.flap(b);
      this.events.emit('flap', { x: b.x, y: b.y });
    }
    let speed = this.difficulty.speed;
    if (this.slowTime > 0) {
      this.slowTime -= dt;
      speed *= 0.5;
    }
    this.physics.integrate(b, dt, speed);
    this.obstacles.update(b.x - this.viewBehind, b.x + this.viewAhead, this.time);

    const list = this.obstacles.active;
    const n = list.length;
    const hit = this.physics.collide(b, list, n, this.obstacles.generator.profile);
    if (hit.hit && this.invulnerable <= 0) {
      this.alive = false;
      this.score.stats.bestChain = this.combo.bestChain;
      this.score.stats.bestMultiplier = this.combo.bestMultiplier;
      this.events.emit('death', hit);
      return;
    }
    if (hit.soft && !hit.soft.webbed) {
      // Caught in a web: lose momentum and the combo, but survive.
      const o = hit.soft;
      o.webbed = true;
      this.slowTime = 0.8;
      b.vy *= 0.2;
      this.combo.breakChain();
      this.events.emit('web', { o, x: b.x, y: b.y });
    }
    if (hit.hit) {
      // Invulnerable after a continue: keep the bat inside the cave.
      const prof = this.obstacles.generator.profile;
      b.y = Math.min(prof.ceil(b.x) - b.radius - 0.01, Math.max(prof.floor(b.x) + b.radius + 0.01, b.y));
    }

    for (let i = 0; i < n; i++) {
      const o = list[i];
      if (!o.centerChecked && b.x >= o.x) {
        o.centerChecked = true;
        const centre = o.gapY + o.moveOffset;
        o.perfect = Math.abs(b.y - centre) < o.gapSize * SCORING.perfectFraction;
      }
      if (!o.passed && b.x - b.radius > o.x + o.halfWidth) {
        o.passed = true;
        const perfect = o.perfect;
        const nearMiss = o.minClearance < SCORING.nearMissDistance;
        const outcome = this.combo.registerGate(perfect, nearMiss);
        const points = this.score.addGate(outcome.multiplier);
        let nearPoints = 0;
        if (nearMiss) nearPoints = this.score.addNearMiss(outcome.multiplier);
        if (perfect) this.score.addPerfect();
        if (o.biome !== this.currentBiome) {
          this.currentBiome = o.biome;
          this.score.stats.biomesReached++;
          this.score.stats.maxBiome = Math.max(this.score.stats.maxBiome, o.biome);
          this.events.emit('biome', o.biome);
        }
        this.events.emit('gate', { o, points, perfect, nearMiss, nearPoints, outcome });
      }
      const c = o.crystal;
      if (c.active) {
        const cy = c.y + (c.moving ? o.moveOffset : 0);
        const dx = b.x - c.x;
        const dy = b.y - cy;
        if (dx * dx + dy * dy < SCORING.crystalPickupRadius * SCORING.crystalPickupRadius) {
          c.active = false;
          this.score.addCrystal(1);
          this.events.emit('crystal', { x: c.x, y: cy });
        }
      }
      const p = o.powerup;
      if (p.active) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        if (dx * dx + dy * dy < 0.7 * 0.7) {
          p.active = false;
          this.score.stats.superEchoes++;
          this.events.emit('powerup', { x: p.x, y: p.y });
        }
      }
    }
  }

  /** Second chance: clears nearby obstacles and gives a short invulnerability window. */
  revive(): void {
    const b = this.body;
    this.obstacles.clearRange(b.x - 3, b.x + 3.5);
    const next = this.obstacles.nextAhead(b.x);
    b.y = next ? next.gapY : 0;
    b.vy = 0;
    b.prevX = b.x;
    b.prevY = b.y;
    this.alive = true;
    this.invulnerable = 1.2;
    this.score.stats.continued = true;
  }

  /** Physical constants are exported for tooling / tests. */
  static readonly STEP = PHYSICS.step;
}
