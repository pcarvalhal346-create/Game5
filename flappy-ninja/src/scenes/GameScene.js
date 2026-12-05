import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../games/ninja/config/gameConfig.js';
import { EFFECTS } from '../games/ninja/config/effects.js';
import { PALETTE } from '../games/ninja/config/palette.js';
import { BambooForest } from '../games/ninja/environments/BambooForest.js';
import { Ninja } from '../games/ninja/characters/Ninja.js';
import { BambooGateView, CoinView } from '../games/ninja/obstacles/BambooGate.js';
import { HUD, PopupTexts } from '../games/ninja/ui/HUD.js';
import { TEXT } from '../games/ninja/ui/theme.js';
import { services, settings } from '../games/ninja/services.js';
import { Random } from '../engine/core/Random.js';
import { getSafeAreaInGame } from '../engine/core/SafeArea.js';
import { PerformanceMonitor } from '../engine/core/PerformanceMonitor.js';
import { DifficultyCurve } from '../engine/obstacles/DifficultyCurve.js';
import { GapGenerator } from '../engine/obstacles/GapGenerator.js';
import { GateField } from '../engine/obstacles/GateField.js';
import { InputController } from '../engine/input/InputController.js';
import { AutoPilot } from '../engine/input/AutoPilot.js';
import { ParticleFX } from '../engine/particles/ParticleFX.js';
import { ScoreSystem } from '../engine/scoring/ScoreSystem.js';
import { applyRunToStats } from '../engine/progression/StatsTracker.js';
import { NinjaCombat } from '../games/ninja/combat/NinjaCombat.js';
import { ABILITIES, ABILITY_BY_ID } from '../games/ninja/config/abilities.js';
import { AbilityButton, ArtSelector, Banner, EnergyBar } from '../games/ninja/ui/CombatHUD.js';

const C = GAME_CONFIG;

/**
 * Main gameplay scene.
 * States: 'ready' → 'playing' ⇄ ('paused' via PauseScene → 'countdown') → 'dying' → 'over'.
 */
export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  init(data) {
    this.runSeed = data?.seed ?? Random.randomSeed();
  }

  create() {
    const { width: W, height: H } = C;
    this.state = 'ready';
    this.runTime = 0;
    this.hitStop = 0;
    this.runCoins = 0;
    this.nearMisses = 0;
    this.gatesPassed = 0;
    this.abilitiesUsed = 0;
    this.abilityWasReady = false;
    this.stateBeforePause = null;
    this.autopilot = this.registry.get('autopilot') ? new AutoPilot(C.physics) : null;

    // Two layers + two cameras so screen shake never moves the HUD.
    this.worldLayer = this.add.layer();
    this.uiLayer = this.add.layer();
    this.uiCamera = this.cameras.add(0, 0, W, H);
    this.cameras.main.ignore(this.uiLayer);
    this.uiCamera.ignore(this.worldLayer);
    this.cameras.main.setBackgroundColor(PALETTE.navy900);

    this.environment = new BambooForest(this, this.worldLayer, { width: W, height: H, groundY: C.layout.groundY });

    // Gates and coins.
    this.gateColliders = [];
    this.coinColliders = [];
    const physics = C.physics;
    const generator = new GapGenerator({
      physics,
      field: { top: C.layout.fieldTop, bottom: C.layout.fieldBottom },
      obstacleWidth: C.gates.collisionWidth,
      rng: new Random(this.runSeed),
      ...C.generator,
    });
    this.field = new GateField({
      generator,
      difficulty: new DifficultyCurve(C.difficulty),
      layout: C.layout,
      gateHalfWidth: C.gates.collisionWidth / 2,
      nearMissDistance: C.gates.nearMissDistance,
      coins: C.coins,
      createGateView: () =>
        new BambooGateView(this, {
          colliders: this.gateColliders,
          layer: this.worldLayer,
          collisionWidth: C.gates.collisionWidth,
          forgiveness: C.gates.capForgiveness,
          texture: BambooForest.gateTexture,
        }),
      createCoinView: () => new CoinView(this, { colliders: this.coinColliders, layer: this.worldLayer, radius: C.coins.radius }),
      emit: (event, payload) => event === 'gatePassed' && this.onGatePassed(payload),
    });

    // Player.
    this.ninja = new Ninja(this, { x: C.layout.playerX, y: 560, physics, ceilingY: C.layout.ceilingY, layer: this.worldLayer });

    // Effects.
    this.fx = new ParticleFX(this, EFFECTS, this.worldLayer);
    this.trail = this.fx.get('shadowTrail');
    this.trail.startFollow(this.ninja.sprite, -10, 4);
    this.trail.start();

    // Combat (Phase 2): energy, ninja arts, auto-shuriken, enemies.
    this.combat = new NinjaCombat(this, {
      layer: this.worldLayer,
      ninja: this.ninja,
      field: this.field,
      fx: this.fx,
      rng: new Random((this.runSeed ^ 0x9e3779b9) >>> 0),
      config: C,
      hooks: {
        sound: (name, opts) => services.audio.play(name, opts),
        onPlayerHit: (cause) => this.onHit(cause),
        onKill: (e) => this.onKill(e),
        onShield: () => this.onShield(),
        onIntro: (_enemy, name) => this.banner.show('NEW FOE', name),
        onAbility: (id) => this.onAbilityUsed(id),
        onDenied: (id, reason) => this.onAbilityDenied(reason),
        onSlashHit: () => settings().screenShake && this.cameras.main.shake(120, 0.006),
      },
    });
    const savedArt = services.save.data.profile.equippedArt;
    this.combat.equip(ABILITY_BY_ID[savedArt] ? savedArt : ABILITIES.list[0].id);

    // Collisions (Arcade Physics overlaps; process callbacks gate them by state).
    const alive = () => this.state === 'playing' && !this.ninja.dead;
    this.physics.add.overlap(this.ninja.sprite, this.gateColliders, () => this.onHit('gate'), alive);
    this.physics.add.overlap(this.ninja.sprite, this.coinColliders, (_n, coin) => this.collectCoin(coin), alive);

    // Scoring.
    this.score = new ScoreSystem(C.scoring, (event, payload) => this.onScoreEvent(event, payload));
    this.best = services.save.data.stats.bestScore;

    // UI.
    this.uiLayer.add(this.add.image(0, 0, 'vignette').setOrigin(0).setAlpha(0.9));
    const safe = getSafeAreaInGame(this.scale);
    this.hud = new HUD(this, this.uiLayer, { width: W, safeTop: safe.top, best: this.best, onPause: () => this.pauseGame(), sound: (n) => services.audio.play(n) });
    this.popups = new PopupTexts(this, this.uiLayer);
    this.readyHint = this.add.container(W / 2, 820);
    const hintText = this.add.text(0, 0, 'TAP TO FLY', TEXT.hint).setOrigin(0.5);
    const hintSub = this.add.text(0, 48, 'tap · click · space     art: button · E · shift', TEXT.small).setOrigin(0.5);
    this.readyHint.add([hintText, hintSub]);
    this.uiLayer.add(this.readyHint);
    this.tweens.add({ targets: hintText, scale: 1.08, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.bigText = this.add.text(W / 2, H * 0.42, '', { ...TEXT.title, fontSize: '150px' }).setOrigin(0.5).setVisible(false);
    this.uiLayer.add(this.bigText);
    if (this.registry.get('daily')) this.popups.show(W / 2, 980, 'DAILY SEED', PALETTE.gold);

    // Combat UI: energy bar + ability button over the ground strip (thumb zone), banner, art selector.
    this.energyBar = new EnergyBar(this, this.uiLayer, { x: 40, y: 1222, width: W - 250 });
    this.abilityButton = new AbilityButton(this, this.uiLayer, { x: W - 96, y: 1186, radius: 62, onUse: () => this.useAbility() });
    this.abilityButton.setArt(ABILITY_BY_ID[this.combat.equipped]);
    this.banner = new Banner(this, this.uiLayer, { x: W / 2, y: 300 });
    this.artSelector = new ArtSelector(this, this.uiLayer, {
      x: W / 2,
      y: 1004,
      arts: ABILITIES.list,
      selected: this.combat.equipped,
      sound: (n) => services.audio.play(n),
      onSelect: (id) => this.equipArt(id),
    });

    // Input.
    this.inputCtl = new InputController(this, {
      keys: { art1: ['Digit1', 'Numpad1'], art2: ['Digit2', 'Numpad2'], art3: ['Digit3', 'Numpad3'], art4: ['Digit4', 'Numpad4'] },
    });
    this.inputCtl.on('action', () => this.onAction());
    this.inputCtl.on('ability', () => this.useAbility());
    for (let i = 0; i < 4; i++) this.inputCtl.on(`art${i + 1}`, () => this.state === 'ready' && this.artSelector.selectIndex(i));
    this.inputCtl.on('pause', () => (this.state === 'paused' ? null : this.pauseGame()));

    this.perf = new PerformanceMonitor();

    // Scene / game level listeners: must be removed on shutdown (scene events survive restarts).
    this.onPostUpdate = (_time, delta) => this.ninja.postStep(Math.min(delta, 50) / 1000);
    this.onFocusLost = () => this.pauseGame();
    this.events.on('postupdate', this.onPostUpdate);
    this.events.on('resume', this.onResume, this);
    this.game.events.on('blur', this.onFocusLost);
    this.game.events.on('hidden', this.onFocusLost);
    this.events.once('shutdown', this.cleanup, this);

    services.audio.setIntensity(0.25);
    services.audio.startMusic();
    this.cameras.main.fadeIn(250, 5, 7, 15);
    this.uiCamera.fadeIn(250, 5, 7, 15);

    // Expose for automated tests.
    window.__flappyNinja && (window.__flappyNinja.gameScene = this);
  }

  cleanup() {
    this.events.off('postupdate', this.onPostUpdate);
    this.events.off('resume', this.onResume, this);
    this.game.events.off('blur', this.onFocusLost);
    this.game.events.off('hidden', this.onFocusLost);
    this.trail?.stopFollow();
    this.combat?.destroy();
  }

  // ───────────────────────────────────────── input & state

  onAction() {
    if (this.state === 'ready') this.startRun();
    if (this.state === 'playing' && this.ninja.flap()) this.onFlap();
  }

  startRun() {
    this.state = 'playing';
    this.artSelector.hide();
    this.tweens.add({ targets: this.readyHint, alpha: 0, y: this.readyHint.y + 40, duration: 220, onComplete: () => this.readyHint.setVisible(false) });
    this.ninja.startFlying();
    this.field.reset(0, this.ninja.y);
    this.runStartedAt = this.time.now;
  }

  onFlap() {
    const { x, y } = this.ninja.sprite;
    this.fx.burst('flapPuff', x - 8, y + 18);
    this.fx.burst('flapStreak', x - 24, y);
    services.audio.play('jump', { pitch: 0.94 + Math.random() * 0.12 });
  }

  equipArt(id) {
    this.combat.equip(id);
    this.abilityButton.setArt(ABILITY_BY_ID[id]);
    services.save.update((data) => {
      data.profile.equippedArt = id;
    });
  }

  useAbility() {
    if (this.state !== 'playing') return;
    this.combat.useAbility();
  }

  onAbilityUsed(id) {
    this.abilitiesUsed++;
    this.abilityButton.pop();
    services.haptics.light();
    const def = ABILITY_BY_ID[id];
    this.popups.show(this.ninja.x + 60, this.ninja.y - 80, def.name, '#c9bcff', 0.9);
  }

  onAbilityDenied(reason) {
    this.abilityButton.deny();
    services.audio.play('denied');
    if (reason === 'energy') this.popups.show(C.width - 150, 1060, 'NEED ENERGY', PALETTE.crimsonGlow, 0.8);
  }

  onKill({ enemy, x, y, source }) {
    if (this.state !== 'playing') return;
    const r = this.score.add('kill', enemy.def.killValue);
    this.popups.show(x, y - 50, `+${r.points}`, PALETTE.crimsonGlow, 1);
    services.audio.play('kill', { pitch: 0.9 + Math.random() * 0.2 });
    services.haptics.light();
    if (source !== 'shuriken') this.hitStop = Math.max(this.hitStop, 0.035);
  }

  onShield() {
    services.audio.play('shield');
    services.haptics.heavy();
    this.popups.show(this.ninja.x + 40, this.ninja.y - 80, 'CLONE TOOK THE HIT', '#c9bcff', 0.9);
  }

  pauseGame() {
    if (!['playing', 'countdown', 'ready'].includes(this.state) || !this.scene.isActive()) return;
    this.stateBeforePause = this.state === 'countdown' ? 'playing' : this.state;
    this.state = 'paused';
    this.countdownEvent?.remove();
    this.bigText.setVisible(false);
    services.audio.duckMusic();
    this.scene.launch('Pause');
    this.scene.pause();
  }

  onResume() {
    if (this.state !== 'paused') return;
    services.audio.unduckMusic();
    if (this.stateBeforePause === 'playing') this.startCountdown();
    else this.state = this.stateBeforePause ?? 'ready';
  }

  startCountdown() {
    this.state = 'countdown';
    let n = C.feel.resumeCountdown;
    const body = this.ninja.sprite.body;
    if (body.velocity.y > 300) body.velocity.y = 300;
    const tick = () => {
      if (n > 0) {
        this.bigText.setText(String(n)).setVisible(true).setScale(1.4).setAlpha(1);
        this.tweens.add({ targets: this.bigText, scale: 1, alpha: 0.85, duration: 300, ease: 'Back.easeOut' });
        services.audio.play('countdown');
        n--;
      } else {
        this.bigText.setVisible(false);
        services.audio.play('go');
        this.state = 'playing';
        this.countdownEvent.remove();
      }
    };
    tick();
    this.countdownEvent = this.time.addEvent({ delay: 500, loop: true, callback: tick });
  }

  // ───────────────────────────────────────── gameplay events

  onGatePassed({ gate, nearMiss }) {
    if (this.state !== 'playing') return;
    this.gatesPassed++;
    this.score.add('gate');
    const { x } = this.ninja.sprite;
    this.combat.award('gate');
    if (nearMiss) {
      this.nearMisses++;
      this.combat.award('nearMiss');
      const r = this.score.add('nearMiss');
      const y = this.ninja.sprite.y;
      this.fx.burst('nearMiss', x + 20, y);
      this.popups.show(x + 40, y - 70, `CLOSE!  +${r.points}`, PALETTE.white, 1.1);
      services.audio.play('nearMiss');
      services.haptics.light();
    } else {
      services.audio.play('gate', { volume: 0.6, pitch: 1 + Math.min(0.3, this.gatesPassed * 0.004) });
    }
    if (gate.index > 0 && gate.index % 25 === 0) this.popups.show(C.width / 2, 300, `${gate.index} GATES`, PALETTE.gold, 1.2);
  }

  collectCoin(coinSprite) {
    const view = coinSprite.getData('view');
    if (!this.field.collectCoin(view)) return;
    this.runCoins++;
    this.combat.award('coin');
    const r = this.score.add('coin');
    this.fx.burst('coinBurst', coinSprite.x, coinSprite.y);
    services.audio.play('coin', { pitch: 1 + Math.min(0.5, (this.score.combo % 12) * 0.04) });
    this.hud.setCoins(this.runCoins);
    this.popups.show(coinSprite.x, coinSprite.y - 30, `+${r.points}`, PALETTE.gold, 0.8);
  }

  onScoreEvent(event, payload) {
    if (event === 'score') this.hud.setScore(payload.score);
    if (event === 'comboTier') {
      this.hud.pulseMultiplier();
      services.audio.play('comboUp');
      this.popups.show(C.width / 2, 480, `x${payload.multiplier} MULTIPLIER`, PALETTE.crimsonGlow, 1.3);
      services.audio.setIntensity(0.3 + payload.multiplier * 0.12);
    }
    if (event === 'comboBreak' && this.state === 'playing') {
      services.audio.play('comboBreak');
      services.audio.setIntensity(0.3);
    }
  }

  onHit(cause) {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.deathCause = cause;
    const { x, y } = this.ninja.sprite;
    this.ninja.die();
    this.combat.onPlayerDeath();
    this.trail.stop();
    this.hitStop = C.feel.hitStopMs / 1000;
    if (settings().screenShake) this.cameras.main.shake(C.feel.deathShakeMs, C.feel.deathShakeIntensity);
    this.cameras.main.flash(160, 255, 90, 100);
    this.fx.burst('hitSparks', x, y);
    this.fx.burst('hitShadow', x, y);
    this.fx.burst('petalBurst', x, y);
    services.audio.play('hit');
    services.haptics.heavy();
    this.hud.setCombo({ combo: 0, multiplier: 1, progress: 0 });
    this.finishRun();
    this.time.delayedCall(C.feel.gameOverDelayMs, () => {
      this.state = 'over';
      services.audio.play('gameOver');
      if (this.summary.newBest) this.time.delayedCall(500, () => services.audio.play('newBest'));
      this.scene.launch('GameOver', this.summary);
    });
  }

  finishRun() {
    const run = {
      score: this.score.score,
      coins: this.runCoins,
      nearMisses: this.nearMisses,
      gates: this.gatesPassed,
      bestCombo: this.score.bestCombo,
      durationMs: Math.round(this.runTime * 1000),
      kills: this.combat.kills,
      abilitiesUsed: this.abilitiesUsed,
    };
    let result = { newBest: false, previousBest: this.best };
    services.save.update((data) => {
      result = applyRunToStats(data.stats, run);
    });
    this.summary = { ...run, ...result, best: Math.max(this.best, run.score), cause: this.deathCause };
  }

  // ───────────────────────────────────────── loop

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    if (this.perf.update(delta)) {
      this.fx.setQuality(this.perf.quality);
      this.environment.setQuality(this.perf.quality);
    }
    this.hud.update(dt);
    this.updateCombatHud(dt);

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    const baseSpeed = this.field.params.speed;
    switch (this.state) {
      case 'ready':
        this.ninja.wind = baseSpeed;
        this.ninja.hover(dt);
        this.environment.update(dt, baseSpeed);
        break;
      case 'countdown':
        this.ninja.wind = 0;
        break;
      case 'playing':
        this.stepPlaying(time, dt, baseSpeed);
        break;
      case 'dying':
      case 'over': {
        this.deathSpeed = (this.deathSpeed ?? baseSpeed) * Math.exp(-3 * dt);
        this.ninja.wind = this.deathSpeed;
        this.environment.update(dt, this.deathSpeed * this.combat.worldScale);
        this.field.update(dt, this.deathSpeed * this.combat.worldScale, { x: -9999, y: 0, radius: 0 });
        this.combat.updateAfterDeath(dt, this.deathSpeed);
        if (this.ninja.sprite.y < C.height + 200) this.physics.world.update(time, dt * 1000);
        break;
      }
      default:
        break;
    }
  }

  stepPlaying(time, dt, speed) {
    this.runTime += dt;
    const ninja = this.ninja;
    const r = C.physics.hitboxRadius;
    const body = ninja.sprite.body;

    if (this.autopilot) {
      const next = this.field.nextGate(C.layout.playerX, r);
      const center = next ? (next.gapTop + next.gapBottom) / 2 : null;
      if (this.autopilot.shouldFlap(dt, { y: body.center.y, vy: body.velocity.y }, center, 600) && ninja.flap()) this.onFlap();
    }

    if (this.autopilot) this.autoUseAbility();

    // Slow Time scales the world (scroll, gate motion, enemies, their shots), never the ninja.
    const ws = this.combat.worldScale;
    ninja.wind = speed * ws;
    ninja.preStep(dt);
    this.field.timeScale = ws;
    this.field.update(dt, speed * ws, { x: C.layout.playerX, y: body.center.y, radius: r });
    this.combat.update(dt, { speed, progress: this.gatesPassed });
    if (this.state !== 'playing') return; // killed during the combat step
    this.physics.world.update(time, dt * 1000);
    this.environment.update(dt, speed * ws);
    this.score.update(dt);
    this.hud.setCombo({ combo: this.score.combo, multiplier: this.score.multiplier, progress: this.score.comboProgress });

    if (body.center.y + r >= C.layout.groundY) this.onHit('ground');
  }

  updateCombatHud(dt) {
    const combat = this.combat;
    const def = ABILITY_BY_ID[combat.equipped];
    const a = combat.abilities;
    const st = {
      energy: combat.energy.value,
      cooldown: a.isActive(def.id) ? 0 : a.cooldownLeft(def.id),
      cooldownTotal: def.cooldown,
      active: a.remaining(def.id),
    };
    this.energyBar.set(combat.energy.value, combat.energy.max, def.cost);
    this.energyBar.update(dt);
    this.abilityButton.update(dt, st);
    const ready = this.state === 'playing' && a.canUse(def.id);
    if (ready && !this.abilityWasReady) services.audio.play('abilityReady', { volume: 0.6 });
    this.abilityWasReady = ready;
  }

  /** Test/demo autopilot: uses the equipped art when a foe or shot is close ahead. */
  autoUseAbility() {
    const combat = this.combat;
    if (!combat.abilities.canUse()) return;
    const { x, y } = this.ninja.sprite;
    const near = (o) => o.x > x - 40 && o.x - x < 230 && Math.abs(o.y - y) < 170;
    const threat = combat.enemies.alive.some((e) => e.harmful && near(e.sprite)) || combat.enemyShots.active.some((p) => near(p.sprite));
    if (threat) combat.useAbility();
  }
}
