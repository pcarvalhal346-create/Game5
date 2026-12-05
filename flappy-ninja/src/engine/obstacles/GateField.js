import { Pool } from '../core/Pool.js';
import { createPassageState, updateGatePassage } from '../collision/GateTracker.js';
import { smoothstep } from '../core/math.js';

/**
 * Scrolling field of gates and coins for a flappy game.
 *
 * Phaser-free: it owns the gameplay state (positions, motion, passage, spawn
 * cadence) and drives "views" supplied by the game, which own the visuals and
 * physics bodies. This keeps the rules reusable across themes.
 *
 * View contracts:
 *   gate view: { show(gate), sync(gate), hide() }
 *   coin view: { show(coin), sync(coin), hide() }
 *
 * Emits (via `emit(event, payload)`): 'gatePassed' { gate, clearance, nearMiss }.
 */
export class GateField {
  /**
   * @param {object} options
   * @param {import('./GapGenerator.js').GapGenerator} options.generator
   * @param {import('./DifficultyCurve.js').DifficultyCurve} options.difficulty
   * @param {{spawnX:number, despawnX:number}} options.layout
   * @param {number} options.gateHalfWidth collision half width
   * @param {number} options.nearMissDistance
   * @param {() => object} options.createGateView
   * @param {() => object} options.createCoinView
   * @param {{spacing:number}} options.coins
   * @param {(event:string, payload:object) => void} [options.emit]
   */
  constructor({ generator, difficulty, layout, gateHalfWidth, nearMissDistance, createGateView, createCoinView, coins, emit = () => {} }) {
    this.generator = generator;
    this.difficulty = difficulty;
    this.layout = layout;
    this.gateHalfWidth = gateHalfWidth;
    this.nearMissDistance = nearMissDistance;
    this.coinConfig = coins;
    this.emit = emit;
    this.gates = [];
    this.coins = [];
    this.gatePool = new Pool({ factory: () => ({ view: createGateView(), passage: createPassageState() }), prewarm: 5 });
    this.coinPool = new Pool({ factory: () => ({ view: createCoinView() }), prewarm: 16 });
    this.reset();
  }

  /**
   * @param {number} firstGateDistance px between the spawn line and the first gate
   * @param {number} [startCenter] y the first transition starts from (player start height)
   */
  reset(firstGateDistance = 0, startCenter) {
    for (const g of this.gates) this.releaseGate(g);
    for (const c of this.coins) this.releaseCoinEntry(c);
    this.gates.length = 0;
    this.coins.length = 0;
    this.generator.reset(startCenter);
    this.spawned = 0;
    this.passed = 0;
    this.time = 0;
    this.distanceToNext = firstGateDistance;
    this.lastGate = null;
    this.timeScale = 1;
  }

  /** Difficulty parameters for the player's current progress. */
  get params() {
    return this.difficulty.evaluate(this.passed);
  }

  centerOf(gate) {
    const m = gate.motion;
    return m ? gate.gapCenter + m.amplitude * Math.sin(m.phase + (this.time * 2 * Math.PI) / m.period) : gate.gapCenter;
  }

  /**
   * @param {number} dt seconds
   * @param {number} speed scroll speed (px/s)
   * @param {{x:number,y:number,radius:number}} player
   */
  update(dt, speed, player) {
    const dx = speed * dt;
    this.time += dt * this.timeScale;

    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.x -= dx;
      const c = this.centerOf(g);
      g.gapTop = c - g.gapSize / 2;
      g.gapBottom = c + g.gapSize / 2;
      g.halfWidth = this.gateHalfWidth;
      g.view.sync(g);
      const result = updateGatePassage(g, player, this.nearMissDistance);
      if (result) {
        this.passed++;
        this.emit('gatePassed', { gate: g, ...result });
      }
      if (g.x < this.layout.despawnX) {
        this.releaseGate(g);
        this.gates.splice(i, 1);
      }
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.x -= dx;
      c.view.sync(c);
      if (c.x < this.layout.despawnX) {
        this.releaseCoinEntry(c);
        this.coins.splice(i, 1);
      }
    }

    this.distanceToNext -= dx;
    while (this.distanceToNext <= 0) {
      const spec = this.generator.next(this.difficulty.evaluate(this.spawned));
      this.spawnGate(spec, this.layout.spawnX + this.distanceToNext);
      this.distanceToNext += spec.spacing;
    }
  }

  spawnGate(spec, x) {
    const entry = this.gatePool.obtain();
    const gate = Object.assign(entry, spec, { x, passage: createPassageState() });
    gate.passage.done = false;
    const c = this.centerOf(gate);
    gate.gapTop = c - gate.gapSize / 2;
    gate.gapBottom = c + gate.gapSize / 2;
    gate.halfWidth = this.gateHalfWidth;
    gate.view.show(gate);
    this.gates.push(gate);
    this.spawned++;
    if (spec.coins) this.spawnCoins(gate, spec.coins);
    this.lastGate = { x, spacing: spec.spacing, gapCenter: spec.gapCenter };
  }

  spawnCoins(gate, { pattern, count }) {
    const step = this.coinConfig.spacing;
    if (pattern === 'gap') {
      for (let i = 0; i < count; i++) this.addCoin(gate.x + (i - (count - 1) / 2) * step, gate.gapCenter);
    } else if (pattern === 'arc' && this.lastGate) {
      // Smooth line from the previous gap to this one, between the two gates.
      const x0 = this.lastGate.x;
      const x1 = gate.x;
      for (let i = 0; i < count; i++) {
        const t = 0.25 + (0.5 * i) / Math.max(1, count - 1);
        this.addCoin(x0 + (x1 - x0) * t, this.lastGate.gapCenter + (gate.gapCenter - this.lastGate.gapCenter) * smoothstep(t));
      }
    }
  }

  addCoin(x, y) {
    const entry = this.coinPool.obtain();
    entry.x = x;
    entry.y = y;
    entry.view.show(entry);
    this.coins.push(entry);
  }

  /** Removes a coin (e.g. collected) by its view. */
  collectCoin(view) {
    const i = this.coins.findIndex((c) => c.view === view);
    if (i < 0) return null;
    const c = this.coins[i];
    this.coins.splice(i, 1);
    this.releaseCoinEntry(c);
    return c;
  }

  releaseGate(g) {
    g.view.hide();
    this.gatePool.release(g);
  }

  releaseCoinEntry(c) {
    c.view.hide();
    this.coinPool.release(c);
  }

  /** The first gate the player has not fully passed yet (used by HUD hints / autopilot). */
  nextGate(playerX, radius) {
    return this.gates.find((g) => g.x + this.gateHalfWidth + radius >= playerX) ?? null;
  }
}
