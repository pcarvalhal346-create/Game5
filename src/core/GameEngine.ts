import * as THREE from 'three';
import { AdManager, MockAdProvider } from '../ads/AdManager';
import { AudioManager } from '../audio/AudioManager';
import { BIOMES } from '../biomes/biomes';
import { BatModel } from '../models/BatModel';
import { dailyChallenge, dailyProgress } from '../progression/DailyChallenge';
import { ProgressionManager } from '../progression/ProgressionManager';
import { SaveManager, type Settings } from '../progression/SaveManager';
import { CameraRig } from '../render/CameraRig';
import { MaterialLibrary, createSharedUniforms } from '../render/Materials';
import { ObstacleRenderer } from '../render/ObstacleRenderer';
import { PostFX } from '../render/PostFX';
import { EchoSystem, type EchoContact } from '../systems/EchoSystem';
import { EnvironmentManager } from '../systems/EnvironmentManager';
import { InputManager } from '../systems/InputManager';
import { ParticleSystem } from '../systems/ParticleSystem';
import { PerformanceManager } from '../systems/PerformanceManager';
import type { HitResult } from '../systems/PhysicsSystem';
import { type Key, achText, setLang, t } from '../i18n/i18n';
import { initNative, mirrorSave, vibrate } from '../platform/Native';
import { Tutorial } from '../tutorial/Tutorial';
import { UIManager } from '../ui/UIManager';
import { PHYSICS } from './Config';
import { GameState, State } from './GameState';
import { clamp, damp } from './Random';
import { Simulation, type SimEvents } from './Simulation';

/**
 * Orchestrates every module: owns the renderer and the main loop, routes
 * input through the state machine (MENU → READY → PLAYING ⇄ PAUSED → GAME_OVER)
 * and turns simulation events into audio-visual feedback.
 */
export class GameEngine {
  // Core
  readonly state = new GameState();
  readonly sim = new Simulation();
  readonly saves = new SaveManager();
  readonly progression = new ProgressionManager(this.saves);
  readonly perf = new PerformanceManager();
  readonly audio = new AudioManager();
  readonly ads: AdManager;
  readonly ui: UIManager;
  readonly input: InputManager;
  readonly tutorial: Tutorial;

  // Rendering
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly shared = createSharedUniforms();
  readonly lib: MaterialLibrary;
  readonly post: PostFX;
  readonly env: EnvironmentManager;
  readonly obstacleRenderer: ObstacleRenderer;
  readonly echo: EchoSystem;
  readonly particles = new ParticleSystem(900);
  readonly glows = new ParticleSystem(40);
  readonly bat = new BatModel();

  // Loop
  private last = 0;
  private time = 0;
  private accumulator = 0;
  private timeScale = 1;
  private slowMoTimer = 0;
  private contextLost = false;
  private disposed = false;
  private width = 1;
  private height = 1;

  // Run state
  private daily = false;
  private continued = false;
  private committed = false;
  private crystalMultiplier = 1;
  private gameOverTimer = 0;
  private gameOverShown = false;
  private dead = { x: 0, y: 0, vx: 0, vy: 0 };
  private menuX = 0;
  private menuEchoTimer = 0;
  private trailTimer = 0;
  private crystalStreak = 0;
  private bestAnnounced = false;
  private crystalStreakTimer = 0;
  private lastPing = 0;
  private batPos = new THREE.Vector3();
  private tmpV = new THREE.Vector3();
  private trailColor = new THREE.Color();
  private lowVignette: HTMLElement;
  private lang = '';

  constructor(private container: HTMLElement) {
    // --- Renderer ---
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x05060c, 1);
    const gameLayer = container.querySelector<HTMLElement>('#game')!;
    gameLayer.appendChild(this.renderer.domElement);
    this.lowVignette = document.createElement('div');
    this.lowVignette.className = 'low-vignette';
    gameLayer.appendChild(this.lowVignette);

    const s = this.saves.data.settings;
    this.lang = setLang(s.language);
    this.saves.onSave = mirrorSave;
    this.perf.configure(s.quality);
    this.lib = new MaterialLibrary(this.shared, this.perf.profile.level === 0);
    this.post = new PostFX(this.renderer, this.scene, this.rig.camera);

    // --- Scene ---
    this.scene.add(new THREE.AmbientLight(0x5a6aa0, 0.7));
    const key = new THREE.DirectionalLight(0xcfe4ff, 2.2);
    key.position.set(3, 5, 7);
    const rim = new THREE.DirectionalLight(0xa070ff, 2.4);
    rim.position.set(-4, 2, -5);
    this.scene.add(key, rim);

    this.env = new EnvironmentManager(this.lib, this.shared, this.sim.obstacles.generator.profile);
    this.scene.add(this.env.group);
    this.obstacleRenderer = new ObstacleRenderer(this.lib);
    this.scene.add(this.obstacleRenderer.group);
    this.sim.obstacles.hooks = this.obstacleRenderer;
    this.echo = new EchoSystem(this.shared);
    this.echo.onContact = this.onEchoContact;
    this.scene.add(this.particles.points, this.glows.points);
    this.glows.points.renderOrder = 6;
    this.scene.add(this.bat.root);

    // --- Services ---
    const provider = new MockAdProvider();
    this.ads = new AdManager(provider, this.saves.data.ads, () => this.saves.data.stats.runs, () => this.saves.save());
    void this.ads.init();
    this.ui = new UIManager(container, this.progression, this.ads);
    this.input = new InputManager(container);
    this.input.onTap = this.onTap;
    this.input.onPause = () => this.togglePause();
    this.tutorial = new Tutorial(
      () => this.saves.data.tutorial,
      (v) => {
        this.saves.data.tutorial = v;
        this.saves.save();
      },
      (text, dur) => this.ui.hint(text, dur),
    );

    this.bindSimEvents();
    this.bindUIEvents();
    this.bindLifecycle();
    this.perf.onChange = () => this.applyQuality();
    this.applySettings(s);
    this.applyCosmetics();
    this.onResize();
    window.addEventListener('resize', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);

    void initNative({
      onBack: this.onBack,
      onPause: () => {
        this.pause();
        this.audio.suspend();
        this.saves.save();
      },
      onResume: () => {
        this.audio.resume();
        this.last = performance.now();
      },
    });
    this.goMenu(true);
  }

  /** Releases every GPU resource and listener (e.g. before hot reload). */
  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    this.input.dispose();
    this.post.dispose();
    this.env.dispose();
    this.obstacleRenderer.dispose();
    this.particles.dispose();
    this.glows.dispose();
    this.bat.dispose();
    this.lib.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  // ===========================================================================
  // Setup helpers
  // ===========================================================================

  private bindSimEvents(): void {
    const ev = this.sim.events;
    ev.on('gate', this.onGate);
    ev.on('crystal', this.onCrystal);
    ev.on('powerup', ({ x, y }) => {
      this.triggerSuper();
      this.particles.burst(x, y, 40, 5, 0.9, 0.16, 1, 0.85, 0.5);
    });
    ev.on('death', this.onDeath);
    ev.on('biome', this.onBiome);
    ev.on('web', this.onWeb);
  }

  private bindUIEvents(): void {
    const ui = this.ui.events;
    ui.on('click', () => {
      this.audio.unlock();
      this.audio.uiClick();
    });
    ui.on('play', () => this.startRun(false));
    ui.on('daily', () => this.startRun(true));
    ui.on('retry', () => void this.retry());
    ui.on('home', () => void this.home());
    ui.on('pause', () => this.pause());
    ui.on('resume', () => this.resume());
    ui.on('continueAd', () => void this.continueWithAd());
    ui.on('doubleAd', () => void this.doubleWithAd());
    ui.on('share', () => void this.share());
    ui.on('settings', (s) => {
      this.applySettings(s);
      this.saves.save();
    });
    ui.on('cosmetics', () => this.applyCosmetics());
    ui.on('resetProgress', () => {
      this.saves.reset();
      this.applyCosmetics();
      this.ui.showMenu();
      this.applySettings(this.saves.data.settings);
      this.ui.showMenu();
      this.ui.toast(t('toast.reset'), t('toast.resetSub'));
    });
    ui.on('replayTutorial', () => {
      this.tutorial.reset();
      this.ui.closeSheets();
      this.startRun(false);
    });
    ui.on('removeAds', async () => {
      if (await this.ads.purchaseRemoveAds()) {
        this.ui.toast(t('toast.adsRemoved'), t('toast.adsRemovedSub'));
        this.ui.refreshSettings();
      }
    });
  }

  private bindLifecycle(): void {
    // Automatic pause when the app loses focus.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        this.audio.suspend();
      } else {
        this.audio.resume();
        this.perf.resetWindow();
        this.last = performance.now();
      }
    });
    window.addEventListener('blur', () => this.pause());
    window.addEventListener('pagehide', () => this.saves.save());

    // WebGL context loss / restore.
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.pause();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.lib.invalidate();
      this.env.resetTargets();
      this.post.rebuild(this.width, this.height, this.perf.profile.bloomScale);
      this.onResize();
    });
  }

  private applySettings(s: Settings): void {
    const lang = setLang(s.language);
    if (lang !== this.lang) {
      this.lang = lang;
      this.ui.relocalize();
    }
    this.audio.setMusic(s.music);
    this.audio.setSfx(s.sfx);
    if (s.quality !== this.perf.setting) this.perf.configure(s.quality);
    else this.applyQuality();
    const reduced = s.reducedEffects;
    this.rig.shakeScale = reduced ? 0.35 : 1;
    this.post.distortion = reduced ? 0.004 : 0.012;
    this.post.bloomStrength = reduced ? 0.6 : 0.95;
    this.ui.setLowFx(reduced);
    this.ui.setFps(s.showFps ? this.perf.fps : null);
  }

  private applyQuality(): void {
    const p = this.perf.profile;
    this.lib.setLowQuality(p.level === 0);
    this.env.setQuality(p.level);
    const reduced = this.saves.data.settings.reducedEffects;
    this.particles.density = p.particles * (reduced ? 0.6 : 1);
    this.lowVignette.classList.toggle('on', !p.postFX);
    this.post.setEnabled(p.postFX, this.width, this.height, p.bloomScale);
    this.onResize();
  }

  private applyCosmetics(): void {
    const p = this.progression;
    this.bat.setSkin(p.skin.colors);
    this.echo.color.setHex(p.wave.color);
    const g = this.bat.glowColor;
    this.shared.uBatLight.value.set(g.r, g.g, g.b).multiplyScalar(0.55);
  }

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    const pr = this.perf.pixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.rig.resize(w / h);
    this.post.setSize(w, h, this.perf.profile.bloomScale);
    this.env.setSize(w * pr, h * pr, this.perf.profile.level === 0 ? 0.4 : 0.5);
    const pointScale = (h * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov / 2)));
    this.env.setPointScale(pointScale);
    this.particles.pointScale = pointScale;
    this.glows.pointScale = pointScale;
    this.sim.viewAhead = this.rig.halfWidth * 2.2 + 4;
    this.sim.viewBehind = this.rig.halfWidth + 3;
  };

  // ===========================================================================
  // Flow control
  // ===========================================================================

  private goMenu(initial = false): void {
    if (!initial && !this.state.set(State.MENU)) return;
    this.sim.obstacles.clear();
    this.echo.clear();
    this.particles.clear();
    this.menuX = this.sim.body.x;
    this.env.reset(this.menuX);
    const biome = this.progression.data.equipped.biome;
    this.env.setBiome(biome, true);
    this.audio.setBiome(BIOMES[biome]);
    this.bat.reset();
    this.bat.setExpression('idle');
    this.rig.zoom = 0.72;
    this.rig.followCenter(this.menuX, 0);
    this.rig.camera.position.set(this.menuX, 0, this.rig.camera.position.z);
    this.timeScale = 1;
    this.post.saturation = 1;
    this.audio.setIntensity(0);
    this.ui.showMenu();
  }

  startRun(daily: boolean): void {
    if (!this.state.is(State.MENU) && !this.state.is(State.GAME_OVER) && !this.state.is(State.PAUSED)) return;
    this.audio.unlock();
    this.daily = daily;
    this.continued = false;
    this.committed = false;
    this.crystalMultiplier = 1;
    this.gameOverShown = false;
    const seed = daily ? dailyChallenge().seed : (Math.random() * 0xffffffff) >>> 0;
    const startBiome = daily ? 0 : this.progression.data.equipped.biome;
    this.sim.reset(seed, startBiome, this.progression.data.best, daily, this.tutorial.active);
    this.env.reset(0);
    this.env.setBiome(startBiome, true);
    this.audio.setBiome(BIOMES[startBiome]);
    this.echo.clear();
    this.echo.refill();
    this.particles.clear();
    this.bat.reset();
    this.rig.zoom = 1;
    this.rig.snap(0, 0);
    this.accumulator = 0;
    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.post.saturation = 1;
    this.post.flash = 0;
    this.crystalStreak = 0;
    this.bestAnnounced = false;
    this.ui.resetHud();
    this.ui.showReady();
    this.ui.flashFade();
    this.state.set(State.READY);
    if (daily) this.ui.banner(t('banner.daily'), dailyChallenge().description);
    else this.tutorial.trigger('flap', 6000);
    this.audio.setIntensity(0.3);
  }

  private onTap = (): void => {
    this.audio.unlock();
    switch (this.state.state) {
      case State.READY:
        this.state.set(State.PLAYING);
        this.ui.showPlaying();
        this.flap();
        break;
      case State.PLAYING:
        this.flap();
        break;
      case State.GAME_OVER:
        // Instant restart for keyboard players / repeated taps once the panel is up.
        if (this.state.elapsed > 0.45) void this.retry();
        break;
      default:
        break;
    }
  };

  private flap(): void {
    const b = this.sim.body;
    this.sim.flap();
    this.echo.emit(b.x + 0.15, b.y, 'normal', this.sim.obstacles.active);
    const power = this.echo.lastPower;
    this.sim.score.stats.echoes++;
    this.bat.flap();
    this.audio.flap();
    this.audio.echo(1 + Math.min(this.sim.combo.multiplier - 1, 4) * 0.04, power);
    this.haptic(power > 0.92 ? 10 : 6);
    if (power > 0.97 && this.echo.superTime <= 0 && this.sim.score.stats.echoes > 1) {
      this.ui.popup(t('fx.charged'), 'perfect', this.screenX(b.x), this.screenY(b.y) + 48);
    }
    // Hammering taps drains the echo: teach the rhythm once.
    if (power < 0.25 && this.sim.score.stats.gates >= 2) this.tutorial.trigger('energy', 5000);
    const g = this.bat.glowColor;
    this.particles.burst(b.x - 0.1, b.y - 0.15, 5, 1.6, 0.35, 0.07, g.r, g.g, g.b, -1, 1.4, -Math.PI / 2 - 0.4);
  }

  private pause(): void {
    if (this.state.is(State.PLAYING) || this.state.is(State.READY)) {
      if (this.state.set(State.PAUSED)) this.ui.showPause();
    }
  }

  private resume(): void {
    if (!this.state.is(State.PAUSED)) return;
    this.state.resume();
    this.last = performance.now();
    this.accumulator = 0;
    if (this.state.is(State.READY)) this.ui.showReady();
    else this.ui.showPlaying();
  }

  /** Android back button: returns true when consumed. */
  private onBack = (): boolean => {
    if (this.ui.sheetOpen) {
      this.ui.closeSheets();
      return true;
    }
    switch (this.state.state) {
      case State.PLAYING:
      case State.READY:
        this.pause();
        return true;
      case State.PAUSED:
        void this.home();
        return true;
      case State.GAME_OVER:
        if (this.state.elapsed > 0.4) void this.home();
        return true;
      default:
        return false;
    }
  };

  private togglePause(): void {
    if (this.state.is(State.PAUSED)) this.resume();
    else this.pause();
  }

  private async retry(): Promise<void> {
    if (!this.state.is(State.GAME_OVER)) return;
    await this.commitRun();
    if (this.ads.shouldShowInterstitial()) await this.ads.showInterstitial();
    this.startRun(this.daily);
  }

  private async home(): Promise<void> {
    // Leaving a paused run still banks its crystals and stats.
    if (this.state.is(State.PAUSED) && this.sim.score.stats.time > 0) await this.commitRun();
    if (this.state.is(State.GAME_OVER)) {
      await this.commitRun();
      if (this.ads.shouldShowInterstitial()) await this.ads.showInterstitial();
    }
    this.goMenu();
  }

  // ===========================================================================
  // Game events
  // ===========================================================================

  private onGate = (e: SimEvents['gate']): void => {
    const b = this.sim.body;
    const sx = this.screenX(b.x);
    const sy = this.screenY(b.y);
    if (e.nearMiss) {
      this.ui.popup(t('fx.near', { n: e.nearPoints }), 'near', sx, sy - 40);
      this.audio.nearMiss();
      this.bat.setExpression('scared', 0.45);
      this.haptic(14);
      this.particles.burst(b.x, b.y, 14, 3.2, 0.5, 0.08, 1, 0.82, 0.48);
    }
    if (e.perfect) {
      this.ui.popup(t('fx.perfect'), 'perfect', sx, sy + (e.nearMiss ? 0 : -40));
      this.audio.perfect();
    }
    const o = e.outcome;
    if (o.multiplierChanged && o.multiplier > 1 && e.perfect) {
      this.ui.popup(`x${o.multiplier}`, 'combo', this.width / 2, this.height * 0.24);
    }
    if (o.echoCombo) {
      this.ui.popup(t('fx.combo', { n: o.echoCombo }), 'combo', this.width / 2, this.height * 0.32);
      this.audio.combo(o.echoCombo / 5);
      this.echo.emit(b.x, b.y, 'combo', this.sim.obstacles.active);
      const c = this.echo.color;
      this.particles.burst(b.x, b.y, 22, 4.5, 0.8, 0.08, c.r * 0.6, c.g * 0.6, c.b * 0.6);
      this.haptic(20);
    }
    if (o.superEcho) this.triggerSuper();
    const st = this.sim.score.stats;
    if (!this.bestAnnounced && !this.daily && this.sim.score.best > 0 && st.score > this.sim.score.best) {
      this.bestAnnounced = true;
      this.ui.popup(t('fx.best'), 'super', this.width / 2, this.height * 0.18);
      this.audio.newRecord();
    }
    if (!this.daily) {
      if (st.gates === 1) this.tutorial.trigger('reveal');
      else if (st.gates === 5) this.tutorial.trigger('perfect', 5000);
      else if (st.gates === 9 && !this.tutorial.seen('energy')) this.tutorial.trigger('energy', 5000);
    }
  };

  private onCrystal = ({ x, y }: { x: number; y: number }): void => {
    this.crystalStreak = this.crystalStreakTimer > 0 ? this.crystalStreak + 1 : 0;
    this.crystalStreakTimer = 4;
    this.audio.crystal(this.crystalStreak);
    this.haptic(5);
    const a = this.shared.uAccent.value;
    this.particles.burst(x, y, 16, 3, 0.6, 0.08, 0.4 + a.r * 0.3, 0.6, 0.7);
    this.ui.popup('+1', 'crystal', this.screenX(x), this.screenY(y) - 24);
    this.tutorial.trigger('crystal');
  };

  private triggerSuper(): void {
    const b = this.sim.body;
    this.echo.startSuper();
    this.echo.emit(b.x, b.y, 'super', this.sim.obstacles.active);
    this.audio.superEcho();
    this.ui.popup(t('fx.super'), 'super', this.width / 2, this.height * 0.4);
    this.rig.addTrauma(0.25);
    this.post.flash = this.saves.data.settings.reducedEffects ? 0.04 : 0.12;
    this.post.flashColor.setRGB(1, 0.85, 0.6);
    this.haptic(30);
  }

  private onBiome = (b: number): void => {
    this.env.setBiome(b);
    this.audio.setBiome(BIOMES[b]);
    this.audio.biomeChange();
    this.ui.banner(BIOMES[b].name, t(`biome.${BIOMES[b].id}` as Key));
    if (this.progression.reachBiome(b)) this.ui.toast(t('toast.biome'), t('toast.biomeSub', { name: BIOMES[b].name }));
  };

  /** A web caught the bat: not lethal, but it tears, slows and breaks the chain. */
  private onWeb = ({ o, x, y }: SimEvents['web']): void => {
    this.obstacleRenderer.tearWeb(o);
    this.audio.webTear();
    this.haptic(18);
    this.rig.addTrauma(0.15);
    this.particles.burst(x, y, 26, 2.6, 1.1, 0.07, 0.85, 0.88, 0.95, -1.5);
    this.ui.popup(t('fx.web'), 'near', this.screenX(x), this.screenY(y) - 40);
    this.bat.setExpression('scared', 0.6);
    this.tutorial.trigger('web', 5000);
  };

  private onDeath = (hit: HitResult): void => {
    this.state.set(State.GAME_OVER);
    const b = this.sim.body;
    this.dead.x = b.x;
    this.dead.y = b.y;
    this.dead.vx = this.sim.speed * 0.35;
    this.dead.vy = 3.5;
    this.bat.hit();
    this.audio.hit();
    this.haptic([30, 40, 70]);
    const reduced = this.saves.data.settings.reducedEffects;
    this.rig.addTrauma(reduced ? 0.45 : 0.75);
    this.post.flash = reduced ? 0.05 : 0.18;
    this.post.flashColor.setRGB(0.8, 0.6, 1);
    this.timeScale = 0.2;
    this.slowMoTimer = 0.7;
    const r = this.shared.uRim.value;
    this.particles.burst(hit.x, hit.y, 40, 5, 0.9, 0.1, 0.4 + r.r * 0.6, 0.4 + r.g * 0.6, 0.4 + r.b * 0.6, -4);
    const g = this.bat.glowColor;
    this.particles.burst(b.x, b.y, 24, 3, 1.2, 0.14, g.r, g.g, g.b, -2);
    this.echo.emit(b.x, b.y, 'combo', this.sim.obstacles.active);
    this.gameOverTimer = 0;
    this.gameOverShown = false;
    this.audio.setIntensity(0.1);
  };

  private showGameOver(): void {
    this.gameOverShown = true;
    const stats = this.sim.score.stats;
    const best = Math.max(this.progression.data.best, this.daily ? 0 : stats.score);
    const newBest = !this.daily && stats.score > this.progression.data.best && stats.score > 0;
    let dailyText: string | null = null;
    if (this.daily) {
      const ch = dailyChallenge();
      const prog = Math.min(ch.target, dailyProgress(ch, stats));
      dailyText = this.progression.dailyState().completed ? t('go.dailyDone') : `${ch.description}: ${prog}/${ch.target}`;
    }
    const canContinue = !this.continued && stats.score > 0 && this.ads.canShowRewarded('continue');
    if (!canContinue) void this.commitRun();
    if (newBest && !this.bestAnnounced) this.audio.newRecord();
    this.ui.showGameOver({
      stats,
      best,
      newBest,
      crystalsEarned: stats.crystals * this.crystalMultiplier,
      canContinue,
      canDouble: stats.crystals > 0 && this.ads.canShowRewarded('double_crystals'),
      daily: this.daily,
      dailyText,
    });
  }

  /** Persists the run exactly once (deferred while a second chance is still possible). */
  private async commitRun(): Promise<void> {
    if (this.committed) return;
    this.committed = true;
    const result = this.progression.endRun(this.sim.score.stats, this.crystalMultiplier);
    if (result.dailyCompleted) this.ui.toast(t('toast.daily'), t('toast.reward', { n: result.dailyReward }));
    for (const a of result.achievements) {
      const txt = achText(a.id);
      this.ui.toast(txt.name, t('toast.achievement', { desc: txt.desc, n: a.reward }));
    }
  }

  private async continueWithAd(): Promise<void> {
    if (!this.state.is(State.GAME_OVER) || this.continued || this.committed) return;
    const ok = await this.ads.showRewarded('continue');
    if (!ok) return;
    this.continued = true;
    this.sim.revive();
    this.bat.reset();
    this.echo.clear();
    this.timeScale = 1;
    this.post.saturation = 1;
    this.state.set(State.READY);
    this.ui.showReady();
    this.ui.flashFade();
  }

  private async doubleWithAd(): Promise<void> {
    if (!this.state.is(State.GAME_OVER)) return;
    const ok = await this.ads.showRewarded('double_crystals');
    if (!ok) return;
    const n = this.sim.score.stats.crystals;
    if (this.committed) this.progression.addCrystals(n);
    else this.crystalMultiplier = 2;
    this.ui.updateGameOverCrystals(n * 2);
    this.ui.toast(t('toast.doubled'), t('toast.doubledSub', { n }));
  }

  private async share(): Promise<void> {
    const s = this.sim.score.stats.score;
    const text = t('share.text', { n: s });
    try {
      if (navigator.share) {
        await navigator.share({ title: 'ECHO BAT', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      this.ui.toast(t('toast.copied'), t('toast.copiedSub'));
    } catch {
      /* user cancelled */
    }
  }

  private onEchoContact = (c: EchoContact): void => {
    const n = 4 + Math.round(c.strength * 3);
    this.particles.burst(c.x, c.y, n, 1.4, 0.55, 0.06, c.r, c.g, c.b, 0);
    if (this.time - this.lastPing > 0.07 && this.state.is(State.PLAYING)) {
      this.lastPing = this.time;
      this.audio.ping(Math.abs(c.x - this.sim.body.x));
    }
  };

  private haptic(pattern: number | number[]): void {
    if (!this.saves.data.settings.vibration) return;
    vibrate(pattern);
  }

  private screenX(x: number): number {
    this.tmpV.set(x, 0, 0).project(this.rig.camera);
    return (this.tmpV.x * 0.5 + 0.5) * this.width;
  }

  private screenY(y: number): number {
    this.tmpV.set(this.sim.body.x, y, 0).project(this.rig.camera);
    return (-this.tmpV.y * 0.5 + 0.5) * this.height;
  }

  // ===========================================================================
  // Main loop
  // ===========================================================================

  private frame = (now: number): void => {
    if (this.disposed) return;
    requestAnimationFrame(this.frame);
    let raw = (now - this.last) / 1000;
    this.last = now;
    if (raw > 0.1) raw = 0.1;
    if (raw <= 0) return;
    if (this.contextLost) return;

    if (this.perf.sample(raw)) this.onResize();
    if (this.saves.data.settings.showFps) this.ui.setFps(this.perf.fps);

    // Slow motion on death.
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= raw;
    } else {
      this.timeScale += (1 - this.timeScale) * damp(3, raw);
    }
    const paused = this.state.is(State.PAUSED);
    const dt = paused ? 0 : raw * this.timeScale;
    this.time += dt;
    this.shared.uTime.value = this.time;
    this.state.elapsed += raw;

    switch (this.state.state) {
      case State.MENU:
        this.updateMenu(dt);
        break;
      case State.READY:
        this.updateReady(dt);
        break;
      case State.PLAYING:
        this.updatePlaying(dt);
        break;
      case State.GAME_OVER:
        this.updateGameOver(dt, raw);
        break;
      default:
        break;
    }

    this.updateVisuals(dt);
    this.scene.background = this.env.renderBackground(this.renderer, this.rig.camera);
    this.post.render(dt, this.time);
  };

  private updateMenu(dt: number): void {
    this.menuX += dt * 1.4;
    this.batPos.set(this.menuX, 0.55, 0);
    this.bat.update(dt, 0, 'hover');
    this.menuEchoTimer -= dt;
    if (this.menuEchoTimer <= 0) {
      this.menuEchoTimer = 2.4;
      this.echo.emit(this.menuX + 0.2, 0.55, 'normal');
    }
    this.rig.followCenter(this.menuX, 0);
  }

  private updateReady(dt: number): void {
    const b = this.sim.body;
    this.batPos.set(b.x, b.y, 0);
    this.bat.update(dt, 0, 'hover');
    this.rig.follow(b.x, b.y);
  }

  private updatePlaying(dt: number): void {
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= PHYSICS.step && steps < 12) {
      this.sim.step(PHYSICS.step);
      this.accumulator -= PHYSICS.step;
      steps++;
      if (!this.sim.alive) break;
    }
    if (steps >= 12) this.accumulator = 0;
    const b = this.sim.body;
    if (!this.sim.alive) {
      this.batPos.set(b.x, b.y, 0);
      return;
    }
    const alpha = this.accumulator / PHYSICS.step;
    this.batPos.set(b.prevX + (b.x - b.prevX) * alpha, b.prevY + (b.y - b.prevY) * alpha, 0);
    this.bat.update(dt, b.vy, 'fly');
    this.rig.follow(this.batPos.x, this.batPos.y);

    const st = this.sim.score.stats;
    this.ui.updateHud(st.score, this.sim.combo.multiplier, st.crystals, this.sim.combo.chain, this.echo.energy);
    this.audio.setIntensity(this.echo.superTime > 0 ? 1 : 0.35 + Math.min(0.5, (this.sim.combo.multiplier - 1) * 0.12 + st.gates * 0.004));
    this.ui.setSuper(this.echo.superTime / 6);
    if (this.crystalStreakTimer > 0) this.crystalStreakTimer -= dt;

    // Trail
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = 0.03;
      this.emitTrail();
    }
  }

  private updateGameOver(dt: number, raw: number): void {
    const d = this.dead;
    const prof = this.sim.obstacles.generator.profile;
    d.vy += PHYSICS.gravity * dt;
    d.y += d.vy * dt;
    d.x += d.vx * dt;
    const floor = prof.floor(d.x) + 0.32;
    if (d.y < floor) {
      d.y = floor;
      d.vy = Math.abs(d.vy) * 0.25;
      d.vx *= 0.5;
    }
    this.batPos.set(d.x, d.y, 0);
    this.bat.update(dt, d.vy, 'dead');
    this.rig.follow(this.sim.body.x, this.sim.body.y);
    this.post.saturation += (0.45 - this.post.saturation) * damp(2, raw);
    this.gameOverTimer += raw;
    if (!this.gameOverShown && this.gameOverTimer > 0.65) this.showGameOver();
  }

  private emitTrail(): void {
    const t = this.progression.trail;
    if (t.style === 'none') return;
    const p = this.batPos;
    const c = this.trailColor.setHex(t.color);
    const x = p.x - 0.32;
    const y = p.y + (Math.random() - 0.5) * 0.15;
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    switch (t.style) {
      case 'mist':
        this.particles.spawn(x, y, rnd(0.2), -0.6, rnd(0.3), 0, 0.7, 0.32, c.r * 0.5, c.g * 0.5, c.b * 0.5, 1.5, 0);
        break;
      case 'sparks':
        this.particles.spawn(x, y, rnd(0.2), -1 + rnd(1.5), rnd(2), 0, 0.4, 0.07, c.r * 1.6, c.g * 1.6, c.b * 1.6, 2, -3);
        break;
      case 'stardust':
        this.particles.spawn(x, y + rnd(0.3), rnd(0.3), -0.3, -0.2, 0, 1.0, 0.06, c.r * 1.4, c.g * 1.4, c.b * 1.4, 1, -0.4);
        break;
      case 'embers':
        this.particles.spawn(x, y, rnd(0.2), -0.5 + rnd(0.6), 0.6, 0, 0.8, 0.08, c.r * 1.5, c.g * 1.2, c.b, 1.2, 1.4);
        break;
      case 'bubbles':
        this.particles.spawn(x, y, rnd(0.2), -0.4, 0.5 + rnd(0.3), 0, 0.9, 0.12, c.r * 0.8, c.g * 0.9, c.b, 1, 0.6);
        break;
      case 'prism': {
        c.setHSL((this.time * 0.4) % 1, 0.9, 0.6);
        this.particles.spawn(x, y, rnd(0.2), -0.6, rnd(0.4), 0, 0.7, 0.1, c.r * 1.4, c.g * 1.4, c.b * 1.4, 1.5, 0);
        break;
      }
    }
  }

  private ceilFn = (x: number): number => this.sim.obstacles.generator.profile.ceil(x);
  private floorFn = (x: number): number => this.sim.obstacles.generator.profile.floor(x);

  private glowCallback = (x: number, y: number, kind: 0 | 1): void => {
    if (kind === 0) {
      const a = this.shared.uAccent.value;
      this.glows.spawn(x, y, -0.05, 0, 0, 0, 1, 0.9, a.r * 0.5 + 0.2, a.g * 0.5 + 0.35, a.b * 0.5 + 0.45, 0, 0);
    } else {
      this.glows.spawn(x, y, -0.05, 0, 0, 0, 1, 1.8, 1, 0.75, 0.4, 0, 0);
    }
  };

  private updateVisuals(dt: number): void {
    const b = this.batPos;
    this.bat.root.position.copy(b);
    this.shared.uBatPos.value.copy(b);
    this.echo.update(dt, this.sim.obstacles.active, this.ceilFn, this.floorFn, b.x, b.y);
    this.obstacleRenderer.update(dt);
    this.glows.clear();
    this.obstacleRenderer.forEachPickup(this.glowCallback);
    this.glows.update(0);
    this.particles.update(dt);
    this.env.update(dt, this.rig.camera, this.state.is(State.MENU) ? 1.2 : 0.8);
    this.rig.update(dt);
    this.audio.update(dt);
    // Post: echo distortion in screen space, flash decay.
    if (this.post.enabled) this.echo.writeScreen(this.post.echoScreen, this.rig.camera, this.tmpV);
    this.post.flash = Math.max(0, this.post.flash - dt * 1.8);
    if (!this.state.is(State.GAME_OVER)) this.post.saturation += (1 - this.post.saturation) * Math.min(1, dt * 3);
    this.shared.uFogDensity.value = clamp(0.045 - this.echo.reveal * 0.015, 0.02, 0.06);
  }
}
