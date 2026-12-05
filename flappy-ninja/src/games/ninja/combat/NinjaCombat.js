import { ABILITIES, ABILITY_BY_ID } from '../config/abilities.js';
import { ENEMY_DIRECTOR, ENEMY_STATS } from '../config/enemies.js';
import { ENEMY_TYPES } from '../enemies/enemyTypes.js';
import { Telegraphs } from '../enemies/Telegraphs.js';
import { EnergyMeter } from '../../../modules/combat/EnergyMeter.js';
import { AbilitySystem } from '../../../modules/abilities/AbilitySystem.js';
import { ProjectileSystem } from '../../../modules/combat/ProjectileSystem.js';
import { pickTarget, leadDirection } from '../../../modules/combat/Targeting.js';
import { EnemyDirector } from '../../../modules/enemies/EnemyDirector.js';
import { EnemyManager } from '../../../modules/enemies/EnemyManager.js';
import { Pool } from '../../../engine/core/Pool.js';

const SHURIKEN = ABILITIES.shuriken;
const CLONE = ABILITY_BY_ID.clone;
const DASH = ABILITY_BY_ID.dash;
const SLASH = ABILITY_BY_ID.slash;
const SLOW = ABILITY_BY_ID.slow;

/**
 * Phase 2 combat for Flappy Ninja: shadow energy, the four ninja arts, the
 * automatic shuriken, enemies (spawn, AI, damage) and all combat overlaps.
 *
 * GameScene owns the run state and calls:
 *   start(), update(dt, {speed, progress}), updateAfterDeath(dt, speed),
 *   useAbility(), award(action), equip(id), and reads `worldScale`.
 *
 * Hooks (all optional) let the scene keep scoring / HUD / audio in one place:
 *   onKill({enemy, x, y, source}), onPlayerHit(cause), onShield(), onIntro(enemy),
 *   onAbility(id), onDenied(id, reason), onReady(id), sound(name, opts)
 */
export class NinjaCombat {
  constructor(scene, { layer, ninja, field, fx, rng, config, hooks }) {
    this.scene = scene;
    this.layer = layer;
    this.ninja = ninja;
    this.field = field;
    this.fx = fx;
    this.rng = rng;
    this.config = config; // GAME_CONFIG
    this.hooks = hooks;
    const W = config.width;
    const H = config.height;
    const bounds = { left: -220, right: W + 320, top: -260, bottom: H + 260 };

    // Energy + arts.
    this.energy = new EnergyMeter({ max: ABILITIES.energy.max, start: ABILITIES.energy.start });
    this.abilities = new AbilitySystem(ABILITIES.list, this.energy, (event, p) => this.onAbilityEvent(event, p));

    // Projectiles and enemies (each with its own collider list for overlaps).
    this.playerShotColliders = [];
    this.enemyShotColliders = [];
    this.enemyColliders = [];
    this.playerShots = new ProjectileSystem(scene, { layer, colliders: this.playerShotColliders, bounds, prewarm: 8, depth: 14 });
    this.enemyShots = new ProjectileSystem(scene, { layer, colliders: this.enemyShotColliders, bounds, prewarm: 6, depth: 16 });
    this.telegraphs = new Telegraphs(scene, layer);
    this.enemies = new EnemyManager(scene, {
      types: ENEMY_TYPES,
      layer,
      colliders: this.enemyColliders,
      bounds,
      emit: (event, p) => this.onEnemyEvent(event, p),
    });
    this.director = new EnemyDirector({ ...ENEMY_DIRECTOR, rng });
    this.pendingSpawn = null;
    this.dashHits = new Set();

    // Visual helpers.
    this.ghosts = new Pool({
      prewarm: 6,
      factory: () => {
        const g = scene.add.image(0, 0, 'ninja', 'glide').setTint(0x6a4cff).setBlendMode('ADD').setDepth(9).setVisible(false);
        layer.add(g);
        return g;
      },
      onRelease: (g) => g.setVisible(false),
    });
    this.slashImage = scene.add.image(0, 0, 'fx-slash').setBlendMode('ADD').setDepth(24).setVisible(false);
    this.cloneSprite = scene.add.sprite(0, 0, 'ninja', 'glide').setTint(0x5b3cff).setAlpha(0).setDepth(9).setVisible(false);
    this.shieldRing = scene.add.image(0, 0, 'fx-ring').setTint(0x8f7bff).setBlendMode('ADD').setDepth(11).setScale(0.75).setVisible(false);
    layer.add([this.slashImage, this.cloneSprite, this.shieldRing]);

    // Overlaps. Process callbacks gate everything by state so nothing fires twice.
    const playing = () => this.scene.state === 'playing' && !this.ninja.dead;
    const physics = scene.physics;
    physics.add.overlap(
      ninja.sprite,
      this.enemyColliders,
      (_n, s) => this.onNinjaTouchesEnemy(s.getData('enemy')),
      (_n, s) => playing() && s.getData('enemy').alive && s.getData('enemy').harmful,
    );
    physics.add.overlap(
      ninja.sprite,
      this.enemyShotColliders,
      (_n, s) => this.onNinjaTouchesShot(s.getData('projectile')),
      (_n, s) => playing() && s.getData('projectile').alive,
    );
    physics.add.overlap(
      this.playerShotColliders,
      this.enemyColliders,
      (a, b) => this.onShotHitsEnemy(a.getData('projectile') ?? b.getData('projectile'), b.getData('enemy') ?? a.getData('enemy')),
      (a, b) => {
        const p = a.getData('projectile') ?? b.getData('projectile');
        const e = b.getData('enemy') ?? a.getData('enemy');
        return playing() && p?.alive && p.owner === 'player' && e?.alive && e.vulnerable;
      },
    );

    this.reset();
  }

  reset() {
    this.energy.reset(ABILITIES.energy.start);
    this.abilities.reset();
    this.director.reset();
    this.enemies.clear();
    this.playerShots.clear();
    this.enemyShots.clear();
    this.telegraphs.clear();
    this.ghosts.releaseAll();
    this.pendingSpawn = null;
    this.shurikenTimer = SHURIKEN.firstDelay;
    this.cloneTimer = CLONE.fireInterval / 2;
    this.grace = 0;
    this.worldScale = 1;
    this.ghostTimer = 0;
    this.kills = 0;
    this.history = [];
    this.endClone(false);
    this.setSlowFilter(0);
    this.shieldRing.setVisible(false);
    this.context(0, 1);
  }

  get equipped() {
    return this.abilities.equipped;
  }

  equip(id) {
    return this.abilities.equip(id);
  }

  /** True while the ninja passes through enemies, traps and enemy projectiles. */
  get intangible() {
    return this.abilities.isActive('dash') || this.grace > 0;
  }

  /** Energy reward for a scoring action ('gate', 'nearMiss', 'coin'). */
  award(action) {
    const amount = ABILITIES.energy.gain[action];
    if (amount) this.energy.add(amount);
  }

  useAbility(id = this.abilities.equipped) {
    if (this.scene.state !== 'playing' || this.ninja.dead) return false;
    return this.abilities.use(id);
  }

  // ───────────────────────────────────────── per-frame

  /**
   * @param {number} dt real seconds
   * @param {{speed:number, progress:number}} o base scroll speed and gates passed
   */
  update(dt, { speed, progress }) {
    this.energy.add(ABILITIES.energy.regenPerSecond * dt);
    this.abilities.update(dt);
    if (this.grace > 0) this.grace -= dt;
    this.updateSlow(dt);

    const ws = this.worldScale;
    const ctx = this.context(speed, ws);

    // Spawning (director time is world time, so Slow Time slows spawns too).
    if (!this.pendingSpawn) {
      const req = this.director.update(dt * ws, progress, (id) => this.enemies.count(id));
      if (req) this.pendingSpawn = { ...req, wait: 2 };
    }
    if (this.pendingSpawn) this.tryPendingSpawn(dt, ctx);

    this.enemies.update(dt, ctx);
    this.playerShots.update(dt, 1);
    this.enemyShots.update(dt, ws);

    this.updateShuriken(dt);
    this.updateDash(dt);
    this.updateClone(dt);
    this.shieldRing.setVisible(this.grace > 0 && !this.abilities.isActive('dash'));
    if (this.shieldRing.visible) this.shieldRing.setPosition(this.ninja.x, this.ninja.y).setAlpha(0.3 + 0.4 * Telegraphs.pulse(this.grace, 4));
  }

  /** After death: everything keeps drifting but nothing attacks. */
  updateAfterDeath(dt, speed) {
    this.abilities.update(dt); // lets an active Slow Time run out and ease back
    this.updateSlow(dt);
    const ctx = this.context(speed, this.worldScale);
    ctx.fire = () => null;
    this.enemies.update(dt, ctx);
    this.playerShots.update(dt, 1);
    this.enemyShots.update(dt, this.worldScale);
  }

  context(speed, ws) {
    const C = this.config;
    const c = (this.ctx ??= {
      width: C.width,
      height: C.height,
      top: C.layout.fieldTop,
      bottom: C.layout.fieldBottom,
      playerX: C.layout.playerX,
      player: { x: 0, y: 0 },
      rng: this.rng,
      telegraphs: this.telegraphs,
      sound: (name) => this.hooks.sound?.(name),
    });
    c.speed = speed;
    c.timeScale = ws;
    c.gates = this.field.gates;
    c.player.x = this.ninja.x;
    c.player.y = this.ninja.y;
    c.fire = (spec) => this.enemyShots.fire({ owner: 'enemy', life: 6, ...spec });
    return c;
  }

  tryPendingSpawn(dt, ctx) {
    const p = this.pendingSpawn;
    const def = ENEMY_TYPES[p.type];
    if (!def.canSpawn || def.canSpawn(ctx)) {
      this.pendingSpawn = null;
      this.enemies.spawn(p.type, ctx, { intro: p.intro });
      return;
    }
    p.wait -= dt;
    if (p.wait <= 0) {
      // No fair slot in time: drop it. An intro is retried by the director later.
      if (p.intro) this.director.introduced.delete(p.type);
      this.pendingSpawn = null;
    }
  }

  // ───────────────────────────────────────── shuriken (automatic)

  targets() {
    const list = (this.targetList ??= []);
    list.length = 0;
    const maxX = this.config.width - 24;
    for (const e of this.enemies.alive) {
      if (e.sprite.x < maxX && e.targetable !== false && e.vulnerable) list.push(e);
    }
    return list;
  }

  throwShuriken(from) {
    const target = pickTarget(from, this.targets(), { maxRange: SHURIKEN.range });
    if (!target) return false;
    const dir = leadDirection(from, target, SHURIKEN.speed);
    this.playerShots.fire({
      texture: 'proj-shuriken',
      x: from.x + 18,
      y: from.y,
      vx: dir.x * SHURIKEN.speed,
      vy: dir.y * SHURIKEN.speed,
      radius: SHURIKEN.radius,
      spin: SHURIKEN.spin,
      damage: SHURIKEN.damage,
      owner: 'player',
      life: 1.4,
    });
    this.hooks.sound?.('shuriken', { volume: 0.5, pitch: 0.95 + this.rng.next() * 0.1 });
    return true;
  }

  updateShuriken(dt) {
    this.shurikenTimer -= dt;
    if (this.shurikenTimer > 0) return;
    if (this.throwShuriken(this.ninja.sprite)) this.shurikenTimer = SHURIKEN.interval;
    else this.shurikenTimer = 0.05; // ready: re-check soon
  }

  // ───────────────────────────────────────── collisions

  onNinjaTouchesEnemy(enemy) {
    if (this.abilities.isActive('dash')) {
      // Each foe is cut once per dash (overlaps repeat every frame).
      if (!this.dashHits.has(enemy)) {
        this.dashHits.add(enemy);
        this.enemies.damage(enemy, DASH.damage, 'dash', this.ctx);
      }
      return;
    }
    if (this.grace > 0) return;
    if (this.tryShield()) {
      this.enemies.damage(enemy, 2, 'clone', this.ctx);
      return;
    }
    this.hooks.onPlayerHit?.('enemy');
  }

  onNinjaTouchesShot(p) {
    if (this.intangible) {
      if (this.abilities.isActive('dash')) this.destroyShot(p, this.enemyShots);
      return;
    }
    if (this.tryShield()) {
      this.destroyShot(p, this.enemyShots);
      return;
    }
    this.hooks.onPlayerHit?.('projectile');
  }

  onShotHitsEnemy(p, enemy) {
    if (enemy.def.deflects?.includes('shuriken')) {
      // Armoured: the shuriken glances off.
      p.owner = 'deflected';
      p.vx = -Math.abs(p.vx) * 0.35;
      p.vy = (this.rng.next() < 0.5 ? -1 : 1) * 520;
      p.spin *= -2;
      this.fx.burst('deflectSparks', p.sprite.x, p.sprite.y);
      this.hooks.sound?.('deflect', { volume: 0.7 });
      return;
    }
    this.fx.burst('enemySparks', p.sprite.x, p.sprite.y);
    this.playerShots.kill(p);
    if (!this.enemies.damage(enemy, p.damage, 'shuriken', this.ctx)) this.hooks.sound?.('enemyHit');
  }

  destroyShot(p, system) {
    this.fx.burst('deflectSparks', p.sprite.x, p.sprite.y);
    system.kill(p);
  }

  /** The clone sacrifices itself to absorb one hit, granting brief intangibility. */
  tryShield() {
    if (!this.abilities.isActive('clone')) return false;
    this.abilities.cancel('clone'); // → endClone via 'ended'
    this.grace = 1.0;
    this.scene.cameras.main.flash(120, 120, 90, 255);
    this.hooks.onShield?.();
    return true;
  }

  // ───────────────────────────────────────── arts

  onAbilityEvent(event, { id, reason }) {
    if (event === 'activated') {
      if (id === 'dash') this.startDash();
      if (id === 'slash') this.doSlash();
      if (id === 'clone') this.startClone();
      if (id === 'slow') this.hooks.sound?.('slowIn');
      this.hooks.onAbility?.(id);
    } else if (event === 'ended') {
      if (id === 'dash') this.endDash();
      if (id === 'clone') this.endClone(true);
      if (id === 'slow') this.hooks.sound?.('slowOut');
    } else if (event === 'denied') {
      this.hooks.onDenied?.(id, reason);
    } else if (event === 'ready') {
      this.hooks.onReady?.(id);
    }
  }

  startDash() {
    const body = this.ninja.sprite.body;
    body.velocity.y *= 0.15;
    body.setGravityY(this.config.physics.gravity * DASH.glide);
    this.ninja.sprite.setTint(0x8f7bff);
    this.ghostTimer = 0;
    this.dashHits.clear();
    const { x, y } = this.ninja.sprite;
    this.fx.burst('dashBurst', x, y);
    this.hooks.sound?.('dash');
    // Enemies already overlapping, or about to be, are cut through.
    for (const e of [...this.enemies.alive]) {
      if (e.vulnerable && Math.hypot(e.sprite.x - x, e.sprite.y - y) < DASH.hitRadius + e.def.radius) {
        this.dashHits.add(e);
        this.enemies.damage(e, DASH.damage, 'dash', this.ctx);
      }
    }
  }

  updateDash(dt) {
    if (!this.abilities.isActive('dash')) return;
    this.ghostTimer -= dt;
    if (this.ghostTimer <= 0) {
      this.ghostTimer = 0.035;
      const s = this.ninja.sprite;
      const g = this.ghosts.obtain();
      g.setFrame(s.frame.name).setPosition(s.x, s.y).setRotation(s.rotation).setAlpha(0.55).setVisible(true);
      this.scene.tweens.add({ targets: g, x: s.x - 90, alpha: 0, duration: 260, onComplete: () => this.ghosts.release(g) });
    }
  }

  endDash() {
    this.ninja.sprite.clearTint();
    if (!this.ninja.dead) this.ninja.controller.setEnabled(true); // restores normal gravity, keeps velocity
    this.grace = Math.max(this.grace, DASH.grace);
  }

  doSlash() {
    const { x, y } = this.ninja.sprite;
    const r = SLASH.radius;
    this.slashImage.setPosition(x, y).setVisible(true).setAlpha(1).setScale((r * 2) / 440 * 0.8).setRotation(this.rng.range(0, Math.PI * 2));
    this.scene.tweens.killTweensOf(this.slashImage);
    this.scene.tweens.add({
      targets: this.slashImage,
      scale: (r * 2) / 440 * 1.1,
      rotation: this.slashImage.rotation + Math.PI * 1.2,
      alpha: { from: 1, to: 0 },
      duration: 340,
      ease: 'Cubic.easeOut',
      onComplete: () => this.slashImage.setVisible(false),
    });
    this.fx.burst('slashSparks', x, y);
    this.hooks.sound?.('slash');
    let hits = 0;
    for (const e of [...this.enemies.alive]) {
      if (e.vulnerable && Math.hypot(e.sprite.x - x, e.sprite.y - y) <= r + e.def.radius * 0.5) {
        hits++;
        this.fx.burst('enemySparks', e.sprite.x, e.sprite.y);
        this.enemies.damage(e, SLASH.damage, 'slash', this.ctx);
      }
    }
    for (const p of [...this.enemyShots.active]) {
      if (Math.hypot(p.sprite.x - x, p.sprite.y - y) <= r) {
        hits++;
        this.destroyShot(p, this.enemyShots);
      }
    }
    if (hits) this.hooks.onSlashHit?.(hits);
  }

  startClone() {
    this.history.length = 0;
    const s = this.ninja.sprite;
    this.cloneSprite.setPosition(s.x + CLONE.offsetX, s.y).setVisible(true).setAlpha(0).setScale(0.6);
    this.scene.tweens.killTweensOf(this.cloneSprite);
    this.scene.tweens.add({ targets: this.cloneSprite, alpha: 0.6, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.fx.burst('cloneBurst', s.x + CLONE.offsetX, s.y);
    this.cloneTimer = CLONE.fireInterval / 2;
    this.hooks.sound?.('clone');
  }

  updateClone(dt) {
    if (!this.abilities.isActive('clone')) return;
    const s = this.ninja.sprite;
    // Follows the player's recent path, a beat behind.
    this.history.push({ t: this.ninja.time, y: s.y, r: s.rotation, f: s.frame.name });
    while (this.history.length > 2 && this.ninja.time - this.history[1].t >= CLONE.followDelay) this.history.shift();
    const h = this.history[0];
    const left = this.abilities.remaining('clone');
    this.cloneSprite.setPosition(s.x + CLONE.offsetX, h.y).setRotation(h.r).setFrame(h.f);
    if (left < 1) this.cloneSprite.setAlpha(0.6 * (0.4 + 0.6 * Telegraphs.pulse(left, 5))); // about to fade
    this.cloneTimer -= dt;
    if (this.cloneTimer <= 0 && this.throwShuriken(this.cloneSprite)) this.cloneTimer = CLONE.fireInterval;
  }

  endClone(withFx) {
    if (!this.cloneSprite.visible) return;
    if (withFx) {
      this.fx.burst('cloneBurst', this.cloneSprite.x, this.cloneSprite.y);
      this.hooks.sound?.('cloneBreak', { volume: 0.7 });
    }
    this.scene.tweens.killTweensOf(this.cloneSprite);
    this.cloneSprite.setVisible(false);
  }

  /** Eases the world time scale and drives the camera colour grade. */
  updateSlow(dt) {
    const target = this.abilities.isActive('slow') ? SLOW.worldScale : 1;
    const rate = (1 - SLOW.worldScale) / SLOW.ease;
    this.worldScale = target < this.worldScale ? Math.max(target, this.worldScale - rate * dt) : Math.min(target, this.worldScale + rate * dt);
    this.setSlowFilter((1 - this.worldScale) / (1 - SLOW.worldScale));
  }

  /** k = 0 (off) … 1 (full Slow Time look). The filter only exists while needed. */
  setSlowFilter(k) {
    const cam = this.scene.cameras.main;
    if (k <= 0.001) {
      if (this.slowFilter) {
        cam.filters.internal.remove(this.slowFilter, true);
        this.slowFilter = null;
      }
      return;
    }
    this.slowFilter ??= cam.filters.internal.addColorMatrix();
    const cm = this.slowFilter.colorMatrix;
    cm.saturate(-0.65 * k);
    cm.hue(-25 * k, true);
    cm.brightness(1 + 0.08 * k, true);
  }

  // ───────────────────────────────────────── enemy events

  onEnemyEvent(event, payload) {
    if (event === 'spawned' && payload.intro) this.hooks.onIntro?.(payload.enemy, ENEMY_STATS[payload.enemy.typeId].name);
    if (event === 'killed') {
      const { enemy, x, y } = payload;
      this.kills++;
      this.energy.add(enemy.def.energy);
      this.fx.burst('enemyPop', x, y);
      this.fx.burst('enemySparks', x, y);
      this.hooks.onKill?.(payload);
    }
  }

  /** Ends personal effects when the ninja falls (Slow Time keeps easing out for drama). */
  onPlayerDeath() {
    this.abilities.cancel('dash');
    this.abilities.cancel('clone');
    this.shieldRing.setVisible(false);
  }

  /** Position helpers used by the HUD / tests. */
  get cloneActive() {
    return this.abilities.isActive('clone');
  }

  destroy() {
    this.setSlowFilter(0);
    this.telegraphs.clear();
  }
}
