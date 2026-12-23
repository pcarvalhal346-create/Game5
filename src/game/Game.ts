import { layoutStage, stage } from '../ui/stage';
import { WebGLRenderer } from 'three';
import { AudioSystem } from '../audio/AudioSystem';
import { CameraRig } from '../camera/CameraRig';
import { TUNING } from '../config/tuning';
import { Input, type Action } from '../core/Input';
import { Effects } from '../effects/Effects';
import { RaceManager, type Level } from '../race/RaceManager';
import { LEVELS, Pipeline, type Quality } from '../render/Pipeline';
import { TrackPath } from '../track/TrackPath';
import { Hud } from '../ui/Hud';
import { Menus, type Setting } from '../ui/Menus';
import { TouchControls } from '../ui/TouchControls';
import { LIVERIES } from '../vehicle/CarModel';
import { CarView } from '../vehicle/CarView';
import { World } from '../world/World';

const SAVE = 'atlantic-rush-96';
interface Save { best: number; quality: 'auto' | Quality; level: Level; sound: boolean }
const QUALITIES = ['auto', 'alta', 'media', 'baixa'] as const, RACE_LEVELS = ['facil', 'normal', 'dificil'] as const;
const NAMES: Record<string, string> = { auto: 'AUTO', alta: 'ALTA', media: 'MÉDIA', baixa: 'BAIXA', facil: 'FÁCIL', normal: 'NORMAL', dificil: 'DIFÍCIL' };
const next = <T>(list: readonly T[], v: T) => list[(list.indexOf(v) + 1) % list.length];

/** Wires the systems together and owns the fixed-step loop and the screen flow. */
export class Game {
  readonly path = new TrackPath();
  readonly race = new RaceManager(this.path);
  readonly renderer: WebGLRenderer;
  readonly world: World;
  readonly rig = new CameraRig(this.path);
  readonly input = new Input();
  readonly audio = new AudioSystem();
  readonly views: CarView[];
  readonly hud = new Hud(this.path);
  readonly menus: Menus;
  private readonly effects: Effects;
  private readonly pipeline: Pipeline;
  // Automatic quality: starts by device, only ever steps down when frames run late.
  private quality: Quality = matchMedia('(pointer: coarse)').matches ? 'media' : 'alta';
  private scale = 1;
  private late = 0;
  private lateFrames = 0;
  private slowRuns = 0;
  private readonly save: Save = { best: 0, quality: 'auto', level: 'normal', sound: true };
  paused = false;
  time = 0;
  private acc = 0;
  private last = 0;
  private resultAt = 0;
  private finishAt = 0;
  private record = false;

  constructor(canvas: HTMLCanvasElement) {
    this.load();
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV || location.search.includes('test');
    this.world = new World(this.path, this.renderer);
    this.pipeline = new Pipeline(this.renderer, this.world.scene, this.rig.camera);
    this.views = this.race.cars.map((c, i) => new CarView(c, LIVERIES[i], this.path));
    this.effects = new Effects(this.race.cars.length);
    this.world.scene.add(this.effects.group, ...this.views.map((v) => v.parts.root));

    new TouchControls(this.input);
    this.corner('pause', 'Pausa', '❚❚');
    this.corner('camera', 'Câmara', '◉');
    this.corner('reset', 'Reposicionar', '↺');
    this.menus = new Menus({
      start: () => this.start(), restart: () => this.start(), resume: () => this.setPaused(false), quit: () => this.toMenu(),
      label: (n) => this.label(n),
      setting: (n) => {
        const s = this.save;
        if (n === 'sound') { s.sound = !s.sound; this.audio.setVolume(s.sound ? 0.8 : 0); }
        else if (n === 'level') this.race.level = s.level = next(RACE_LEVELS, s.level);
        else { s.quality = next(QUALITIES, s.quality); if (s.quality !== 'auto') this.quality = s.quality; this.scale = 1; this.resize(); }
        this.store();
        return this.label(n);
      },
      click: () => this.audio.click(),
    });
    this.audio.volume = this.save.sound ? 0.8 : 0;

    this.input.onGesture = () => this.audio.unlock();
    this.input.onAction = (a) => this.action(a);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.setPaused(true); this.audio.suspend(); } else if (!this.paused) this.audio.resume(); });
    window.addEventListener('blur', () => this.setPaused(true));
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.setPaused(true); });

    this.race.events = {
      onCount: (n) => { this.audio.count(n === 0); this.hud.message(n ? String(n) : 'VAI!', n ? 0.8 : 1.1, this.time, n ? 'count' : 'go'); },
      onCheckpoint: (e) => { if (e.human && e.checkpoint % 2) this.audio.checkpoint(); },
      onLap: (e, _t, best) => {
        if (!e.human) return;
        if (this.save.best === 0 || e.lastLap < this.save.best) { this.save.best = e.lastLap; this.record = true; this.store(); }
        if (e.lap >= TUNING.race.laps) return;
        this.audio.lap(best);
        this.hud.message(e.lap === TUNING.race.laps - 1 ? 'ÚLTIMA VOLTA' : best && e.lap > 1 ? 'MELHOR VOLTA' : `VOLTA ${e.lap + 1}`, 2, this.time, 'info');
      },
      onFinish: (e) => { if (e.human) { this.audio.finish(); this.hud.message(e.place === 1 ? 'VITÓRIA!' : 'META!', 3, this.time, 'go'); this.finishAt = this.time; this.resultAt = this.time + 3.2; } },
    };
    this.race.level = this.save.level;
    if (this.save.quality !== 'auto') this.quality = this.save.quality;
    this.resize();
    this.toMenu();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  private corner(action: Action, title: string, icon: string) {
    const b = document.createElement('button');
    b.className = 'corner ' + action; b.title = title; b.setAttribute('aria-label', title); b.textContent = icon; b.tabIndex = -1;
    b.addEventListener('click', () => { b.blur(); this.action(action); });
    stage.el.append(b);
  }
  private label(n: Setting) { return n === 'quality' ? `GRÁFICOS: ${NAMES[this.save.quality]}` : n === 'level' ? `RIVAIS: ${NAMES[this.save.level]}` : `SOM: ${this.save.sound ? 'LIGADO' : 'DESLIGADO'}`; }
  private load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE) ?? '{}'); if (Number.isFinite(s.best)) this.save.best = s.best; if (typeof s.sound === 'boolean') this.save.sound = s.sound; if (QUALITIES.includes(s.quality)) this.save.quality = s.quality; if (RACE_LEVELS.includes(s.level)) this.save.level = s.level; } catch { /* private mode or damaged save: defaults */ }
  }
  private store() { try { localStorage.setItem(SAVE, JSON.stringify(this.save)); } catch { /* storage unavailable */ } }

  private action(a: Action) {
    if (this.menus.screen !== 'none') {
      if (a === 'up') this.menus.move(-1); else if (a === 'down') this.menus.move(1);
      else if (a === 'confirm') this.menus.confirm();
      else if (a === 'pause' && this.menus.screen === 'pause') this.setPaused(false);
      return;
    }
    if (a === 'pause') this.setPaused(true);
    else if (a === 'camera') this.rig.toggle();
    else if (a === 'reset' && this.race.phase === 'racing') { this.race.respawn(this.race.player.car); this.views[0].snap(); this.rig.snap(); }
  }

  setPaused(v: boolean) {
    if (v === this.paused || (v && (this.race.phase === 'attract' || this.menus.screen === 'result'))) return;
    this.paused = v;
    this.input.release();
    if (v) { this.menus.pause(); this.audio.suspend(); } else { this.menus.close(); this.audio.resume(); }
    document.body.classList.toggle('racing', !v);
  }
  start() {
    this.goFullscreen();
    this.fresh();
    this.race.start();
    this.rig.frameRight(false);
    this.menus.close();
    this.hud.show(true);
    document.body.classList.add('racing');
  }
  /** Phones that allow it (not iPhone) also hide the browser bars and lock the orientation. */
  private goFullscreen() {
    if (!this.input.touch.active || document.fullscreenElement) return;
    const lock = () => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    try { void document.documentElement.requestFullscreen?.().then(lock).catch(() => {}); } catch { /* not supported */ }
  }
  toMenu() {
    this.fresh();
    this.race.attract();
    this.rig.frameRight(true);
    this.hud.show(false);
    this.menus.main(this.save.best);
    document.body.classList.remove('racing');
  }
  private fresh() {
    this.paused = false; this.acc = 0; this.resultAt = 0; this.record = false;
    this.audio.resume();
    this.input.release();
    this.effects.reset(); this.rig.snap();
    for (const v of this.views) v.snap();
  }

  resize() {
    layoutStage();
    const w = stage.width, h = stage.height;
    const L = LEVELS[this.quality], ratio = Math.min(window.devicePixelRatio, L.dpr, L.lines / Math.min(w, h)) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.world.setQuality(L.shadow, L.grass);
    this.pipeline.setQuality(this.quality);
    this.pipeline.resize(w, h, ratio);
    this.rig.resize(w / h);
    this.rig.frameRight(this.race.phase === 'attract');
    this.effects.setScale(h * ratio * 0.9);
  }

  /** Lowers resolution, then the quality level, when the device cannot hold ~50 FPS. */
  private adapt(dt: number) {
    if (this.save.quality !== 'auto' || dt <= 0 || dt > 2) return; // longer gaps are tab switches
    this.late += dt; this.lateFrames++;
    if (this.late < 1.5) return;
    const frame = this.late / this.lateFrames, slow = frame > 1 / 50;
    this.late = this.lateFrames = 0;
    this.slowRuns = slow ? this.slowRuns + 1 : 0;
    if (this.slowRuns < 2) return; // one hitch (loading, shader set-up) is not a slow device
    if (frame > 0.09 && this.quality !== 'baixa') this.quality = 'baixa'; // hopeless: skip the small steps
    else if (this.scale > 0.7) this.scale *= 0.85;
    else if (this.quality !== 'baixa') { this.quality = this.quality === 'alta' ? 'media' : 'baixa'; this.scale = 1; }
    else return;
    this.resize();
  }

  private frame(ms: number) {
    const real = (ms - this.last) / 1000 || 0, dt = Math.min(TUNING.loop.maxFrame, real);
    this.last = ms;
    if (!this.paused) this.adapt(real);
    const race = this.race, player = race.player.car;
    // Always poll, so gamepad menu navigation works; only a racing human gets the wheel.
    const driving = !this.paused && !race.autopilot && (race.phase === 'racing' || race.phase === 'countdown');
    this.input.poll(driving ? player.controls : this.idle);
    if (!this.paused) {
      this.time += dt;
      this.acc += dt;
      const step = TUNING.loop.step;
      while (this.acc >= step) { this.acc -= step; race.step(step); this.consume(step); }
      this.effects.update(dt);
      const alpha = this.acc / step;
      for (const v of this.views) v.update(dt, alpha, this.time);
      const attract = race.phase === 'attract', done = race.phase === 'finished';
      this.rig.update(dt, this.views[0], this.time, attract ? 2.5 + this.time * 0.13 : done ? 0.001 + (this.time - this.finishAt) * 0.4 : 0);
      this.world.update(this.time, this.views[0].position, this.views[0].heading);
      this.audio.update(player, attract ? 0.12 : done ? 0.5 : 1, this.path.tunnel[player.hit.index] === 1);
      if (!attract) this.hud.update(race, this.time);
      if (this.resultAt && this.time > this.resultAt) {
        this.resultAt = 0;
        this.hud.show(false);
        document.body.classList.remove('racing');
        this.menus.result(race.ranking, race.player, this.record);
      }
    }
    this.pipeline.render(this.race.phase === 'racing' ? Math.max(0, player.speed / 68 - 0.35) : 0);
  }
  private readonly idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  /** One-shot physics events -> sound, sparks, camera shake. */
  private consume(step: number) {
    const cars = this.race.cars;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      this.effects.car(i, c, step);
      if (c.impact > 0) {
        if (c.impact > 1.2 && c.impactX) this.effects.sparks(c.impactX, c.y, c.impactZ, c.impact);
        if (i === 0 && this.race.phase !== 'attract') { this.audio.collision(c.impact); this.rig.bump(c.impact); }
        c.impact = 0; c.impactX = 0;
      }
      if (c.shifted) { if (i === 0 && this.race.phase !== 'attract') this.audio.shift(); c.shifted = false; }
    }
  }
}
