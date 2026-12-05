/**
 * Named, pre-created particle emitters. Each emitter is a single Phaser
 * ParticleEmitter (which pools its own particles internally), created once per
 * scene and fired with `burst()`; no per-effect allocation during gameplay.
 */
export class ParticleFX {
  /**
   * @param {Phaser.Scene} scene
   * @param {Record<string, {texture:string, config:object, depth?:number, blendMode?:any}>} definitions
   * @param {Phaser.GameObjects.Layer} [layer] layer the emitters are added to
   */
  constructor(scene, definitions, layer = null) {
    this.scene = scene;
    this.emitters = new Map();
    this.scale = 1;
    for (const [name, def] of Object.entries(definitions)) {
      const emitter = scene.add.particles(0, 0, def.texture, { ...def.config, emitting: false });
      if (def.depth !== undefined) emitter.setDepth(def.depth);
      if (layer) layer.add(emitter);
      this.emitters.set(name, { emitter, baseCount: def.count ?? 10 });
    }
  }

  /** Quality scale (0..1) applied to burst counts, e.g. lowered by a performance monitor. */
  setQuality(scale) {
    this.scale = scale;
  }

  burst(name, x, y, count) {
    const entry = this.emitters.get(name);
    if (!entry) return;
    const n = Math.max(1, Math.round((count ?? entry.baseCount) * this.scale));
    entry.emitter.explode(n, x, y);
  }

  get(name) {
    return this.emitters.get(name)?.emitter ?? null;
  }

  /** Continuous emitters (trails). */
  start(name) {
    this.get(name)?.start();
  }

  stop(name) {
    this.get(name)?.stop();
  }
}
