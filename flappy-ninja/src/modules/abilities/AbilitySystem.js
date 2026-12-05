/**
 * Data-driven special abilities: energy costs, cooldowns, durations and an
 * "equipped" slot for a single optional ability button. Pure; the game supplies
 * handlers that create the actual effects.
 *
 * Ability definition: { id, name, cost, cooldown (s), duration (s, 0 = instant), exclusive? }
 * Events: 'activated' {id}, 'ended' {id}, 'denied' {id, reason: 'energy'|'cooldown'|'busy'}, 'ready' {id}
 */
export class AbilitySystem {
  /**
   * @param {object[]} definitions
   * @param {import('../combat/EnergyMeter.js').EnergyMeter} energy
   * @param {(event:string, payload:object) => void} [emit]
   */
  constructor(definitions, energy, emit = () => {}) {
    this.defs = new Map(definitions.map((d) => [d.id, d]));
    this.energy = energy;
    this.emit = emit;
    this.cooldowns = new Map();
    this.active = new Map(); // id -> remaining seconds
    this.equipped = definitions[0]?.id ?? null;
    this.uses = 0;
  }

  get(id) {
    return this.defs.get(id);
  }

  equip(id) {
    if (this.defs.has(id)) this.equipped = id;
    return this.equipped;
  }

  isActive(id) {
    return this.active.has(id);
  }

  remaining(id) {
    return this.active.get(id) ?? 0;
  }

  cooldownLeft(id) {
    return this.cooldowns.get(id) ?? 0;
  }

  /** 0 = just used, 1 = ready (cooldown only). */
  cooldownProgress(id) {
    const def = this.defs.get(id);
    if (!def || def.cooldown <= 0) return 1;
    return 1 - this.cooldownLeft(id) / def.cooldown;
  }

  /** @returns {null|'energy'|'cooldown'|'busy'|'unknown'} reason it cannot be used, or null */
  blockReason(id) {
    const def = this.defs.get(id);
    if (!def) return 'unknown';
    if (this.cooldownLeft(id) > 0 || this.isActive(id)) return 'cooldown';
    if (def.exclusive && [...this.active.keys()].some((k) => this.defs.get(k)?.exclusive)) return 'busy';
    if (!this.energy.canSpend(def.cost)) return 'energy';
    return null;
  }

  canUse(id = this.equipped) {
    return this.blockReason(id) === null;
  }

  use(id = this.equipped) {
    const reason = this.blockReason(id);
    if (reason) {
      this.emit('denied', { id, reason });
      return false;
    }
    const def = this.defs.get(id);
    this.energy.spend(def.cost);
    this.cooldowns.set(id, def.cooldown);
    this.uses++;
    if (def.duration > 0) this.active.set(id, def.duration);
    this.emit('activated', { id });
    if (!(def.duration > 0)) this.emit('ended', { id });
    return true;
  }

  /** Ends an active ability early. */
  cancel(id) {
    if (this.active.delete(id)) this.emit('ended', { id });
  }

  update(dt) {
    const overflow = new Map(); // effects that ended this frame: time left after they ended
    for (const [id, left] of this.active) {
      const next = left - dt;
      if (next <= 0) {
        this.active.delete(id);
        overflow.set(id, -next);
        this.emit('ended', { id });
      } else this.active.set(id, next);
    }
    for (const [id, left] of this.cooldowns) {
      // Cooldown runs only after the effect has finished.
      if (this.active.has(id)) continue;
      const next = left - (overflow.get(id) ?? dt);
      if (next <= 0) {
        this.cooldowns.delete(id);
        this.emit('ready', { id });
      } else this.cooldowns.set(id, next);
    }
  }

  reset() {
    this.cooldowns.clear();
    this.active.clear();
    this.uses = 0;
  }
}
