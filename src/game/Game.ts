import { WebGLRenderer } from 'three';
import { AudioSystem } from '../audio/AudioSystem';
import { CameraRig } from '../camera/CameraRig';
import { TUNING } from '../config/tuning';
import { Input, type Action } from '../core/Input';
import { Effects } from '../effects/Effects';
import { RaceManager } from '../race/RaceManager';
import { TrackPath } from '../track/TrackPath';
import { Hud } from '../ui/Hud';
import { Menus } from '../ui/Menus';
import { TouchControls } from '../ui/TouchControls';
import { LIVERIES } from '../vehicle/CarModel';
import { CarView } from '../vehicle/CarView';
import { World } from '../world/World';

const SAVE = 'atlantic-rush-96';
interface Save { best: number; retro: boolean; sound: boolean }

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
  private readonly save: Save = { best: 0, retro: true, sound: true };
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
    this.world = new World(this.path);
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
      setting: (n) => { this.save[n] = !this.save[n]; this.store(); if (n === 'retro') this.resize(); else this.audio.setVolume(this.save.sound ? 0.8 : 0); return this.label(n); },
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
    this.resize();
    this.toMenu();
    this.renderer.compile(this.world.scene, this.rig.camera);
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  private corner(action: Action, title: string, icon: string) {
    const b = document.createElement('button');
    b.className = 'corner ' + action; b.title = title; b.setAttribute('aria-label', title); b.textContent = icon; b.tabIndex = -1;
    b.addEventListener('click', () => { b.blur(); this.action(action); });
    document.body.append(b);
  }
  private label(n: 'retro' | 'sound') { return n === 'retro' ? `IMAGEM: ${this.save.retro ? 'RETRO' : 'NÍTIDA'}` : `SOM: ${this.save.sound ? 'LIGADO' : 'DESLIGADO'}`; }
  private load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE) ?? '{}'); if (Number.isFinite(s.best)) this.save.best = s.best; for (const k of ['retro', 'sound'] as const) if (typeof s[k] === 'boolean') this.save[k] = s[k]; } catch { /* private mode or damaged save: defaults */ }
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
    this.fresh();
    this.race.start();
    this.rig.frameRight(false);
    this.menus.close();
    this.hud.show(true);
    document.body.classList.add('racing');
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
    const w = window.innerWidth, h = window.innerHeight;
    const ratio = this.save.retro ? Math.min(1, 448 / Math.min(w, h)) : Math.min(window.devicePixelRatio, 2, 1440 / Math.min(w, h));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.classList.toggle('retro', this.save.retro);
    this.rig.resize(w / h);
    this.rig.frameRight(this.race.phase === 'attract');
    this.effects.setScale(h * ratio * 0.9);
  }

  private frame(ms: number) {
    const dt = Math.min(TUNING.loop.maxFrame, (ms - this.last) / 1000 || 0);
    this.last = ms;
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
      this.world.update(this.time, this.rig.camera.position);
      this.audio.update(player, attract ? 0.12 : done ? 0.5 : 1, this.path.tunnel[player.hit.index] === 1);
      if (!attract) this.hud.update(race, this.time);
      if (this.resultAt && this.time > this.resultAt) {
        this.resultAt = 0;
        this.hud.show(false);
        document.body.classList.remove('racing');
        this.menus.result(race.ranking, race.player, this.record);
      }
    }
    this.renderer.render(this.world.scene, this.rig.camera);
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
