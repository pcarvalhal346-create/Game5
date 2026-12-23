import { layoutStage, stage } from '../ui/stage';
import { WebGLRenderer, type Object3D } from 'three';
import { AudioSystem } from '../audio/AudioSystem';
import { CameraRig } from '../camera/CameraRig';
import { TUNING } from '../config/tuning';
import { Input, type Action } from '../core/Input';
import { Effects } from '../effects/Effects';
import { RaceManager, type Level } from '../race/RaceManager';
import { Mirror } from '../render/Mirror';
import { LEVELS, Pipeline, type Quality } from '../render/Pipeline';
import { TRACKS, type TrackId } from '../track/layout';
import { TrackPath } from '../track/TrackPath';
import { Hud } from '../ui/Hud';
import { Menus, type Setting } from '../ui/Menus';
import { TouchControls } from '../ui/TouchControls';
import { CITY_RIVALS, PAINTS, RIVALS } from '../vehicle/CarModel';
import { CARS, carStats, PART_NAMES, STOCK, TUNING_PARTS, type CarId, type Part, type Tune } from '../vehicle/cars';
import { CarView } from '../vehicle/CarView';
import { Stunts } from '../world/Stunts';
import { TrafficView } from '../world/TrafficView';
import { World } from '../world/World';

const SAVE = 'atlantic-rush-96';
interface Save { bests: Record<TrackId, number>; track: TrackId; quality: 'auto' | Quality; level: Level; sound: boolean; car: CarId; paint: number; tune: Tune; steer: 'manual' | 'auto' }
const QUALITIES = ['auto', 'ultra', 'alta', 'media', 'baixa'] as const, RACE_LEVELS = ['facil', 'normal', 'dificil'] as const;
const NAMES: Record<string, string> = { auto: 'AUTO', ultra: 'ULTRA', alta: 'ALTA', media: 'MÉDIA', baixa: 'BAIXA', facil: 'FÁCIL', normal: 'NORMAL', dificil: 'DIFÍCIL' };
const next = <T>(list: readonly T[], v: T) => list[(list.indexOf(v) + 1) % list.length];

/** Wires the systems together and owns the fixed-step loop and the screen flow. */
export class Game {
  path!: TrackPath;
  race!: RaceManager;
  readonly renderer: WebGLRenderer;
  world!: World;
  readonly rig: CameraRig;
  readonly input = new Input();
  readonly audio = new AudioSystem();
  views: CarView[] = [];
  readonly hud: Hud;
  readonly menus: Menus;
  private readonly touch: TouchControls;
  private readonly effects: Effects;
  private stunts!: Stunts;
  private retired: Array<{ dispose(): void }> = [];
  private traffic!: TrafficView;
  private slow = 0; // seconds of slow motion left
  private readonly pipeline: Pipeline;
  private readonly mirror: Mirror;
  // Automatic quality: starts by device, only ever steps down when frames run late.
  private quality: Quality = matchMedia('(pointer: coarse)').matches ? 'alta' : 'ultra';
  private scale = 1;
  private late = 0;
  private lateFrames = 0;
  private slowRuns = 0;
  private readonly save: Save = { bests: { costa: 0, cidade: 0 }, track: 'costa', quality: 'auto', level: 'normal', sound: true, car: 'vaga', paint: 0, tune: { ...STOCK }, steer: 'manual' };
  paused = false;
  time = 0;
  private acc = 0;
  private last = 0;
  private resultAt = 0;
  private orbit = 2.5;
  private finishAt = 0;
  private record = false;

  constructor(canvas: HTMLCanvasElement) {
    this.load();
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV || location.search.includes('test');
    this.path = new TrackPath(TRACKS[this.save.track]);
    this.rig = new CameraRig(this.path);
    this.hud = new Hud(this.path);
    this.effects = new Effects(TUNING.race.opponents + 1);
    this.build();
    this.pipeline = new Pipeline(this.renderer, this.world.scene, this.rig.camera);
    this.mirror = new Mirror(this.renderer, this.world.scene);

    this.touch = new TouchControls(this.input);
    this.corner('pause', 'Pausa', '❚❚');
    this.corner('camera', 'Câmara', '◉');
    this.corner('reset', 'Reposicionar', '↺');
    this.menus = new Menus({
      start: () => this.start(), restart: () => this.start(), resume: () => this.setPaused(false), quit: () => this.toMenu(),
      label: (n) => this.label(n),
      setting: (n) => {
        const s = this.save;
        if (n === 'sound') { s.sound = !s.sound; this.audio.setVolume(s.sound ? 0.8 : 0); }
        else if (n === 'steer') { s.steer = s.steer === 'auto' ? 'manual' : 'auto'; this.race.guided = s.steer === 'auto'; }
        else if (n === 'track') { s.track = next(Object.keys(TRACKS) as TrackId[], s.track); this.travel(); }
        else if (n === 'level') this.race.level = s.level = next(RACE_LEVELS, s.level);
        else { s.quality = next(QUALITIES, s.quality); if (s.quality !== 'auto') this.quality = s.quality; this.scale = 1; this.resize(); }
        this.store();
        return this.label(n);
      },
      garage: () => { this.rig.frameRight(true, 31); return { ...this.spec, stats: carStats(this.spec), paints: PAINTS.map((p) => p.base), paint: this.save.paint, parts: (Object.keys(PART_NAMES) as Part[]).map((k) => [k, PART_NAMES[k], TUNING_PARTS[k][this.save.tune[k]]]) }; },
      fit: (part) => {
        const k = part as Part, t = this.save.tune;
        t[k] = (t[k] + 1) % TUNING_PARTS[k].length;
        this.views[0].dress(this.save.car, PAINTS[this.save.paint], t);
        this.store();
      },
      pick: (step, paint) => {
        const s = this.save;
        if (paint !== undefined && PAINTS[paint]) s.paint = paint;
        s.car = CARS[(CARS.indexOf(this.spec) + step + CARS.length) % CARS.length].id;
        this.race.player.car.fit(this.spec);
        this.views[0].dress(s.car, PAINTS[s.paint], s.tune);
        this.store();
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

    if (this.save.quality !== 'auto') this.quality = this.save.quality;
    this.resize();
    this.toMenu();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  /** Makes the world, the rules and the cars for the current path. */
  private build() {
    const old = this.world;
    this.race = new RaceManager(this.path);
    this.race.level = this.save.level; this.race.guided = this.save.steer === 'auto';
    this.race.player.car.fit(this.spec);
    this.listen();
    this.world = new World(this.path, this.renderer);
    this.retired = this.views.map((v) => v.parts);
    for (const o of this.retired) o.dispose();
    this.views = this.race.cars.map((c, i) => (i ? new CarView(c, ...(this.path.def.city ? CITY_RIVALS : RIVALS)[i - 1], this.path) : new CarView(c, this.save.car, PAINTS[this.save.paint], this.save.tune, this.path)));
    this.stunts?.dispose();
    this.stunts = new Stunts(this.path, this.race.bottles);
    this.traffic?.dispose();
    this.traffic = new TrafficView(this.path, this.race.traffic);
    this.world.scene.add(this.stunts.group, this.traffic.group, this.effects.group, ...this.views.map((v) => v.root));
    this.unseen = null;
    old?.dispose();
    document.body.classList.toggle('night', this.path.def.city);
  }
  /** Moves to the track chosen in the menu, after the label has had time to paint. */
  private travel() {
    if (this.travelling) return;
    this.travelling = true;
    document.body.classList.add('loading');
    setTimeout(() => {
      this.path = new TrackPath(TRACKS[this.save.track]);
      this.build();
      this.rig.path = this.path; this.hud.setTrack(this.path);
      this.pipeline.scene = this.mirror.scene = this.world.scene; this.mirror.refresh();
      this.late = this.lateFrames = this.slowRuns = 0; this.last = performance.now();
      this.travelling = false;
      document.body.classList.remove('loading');
      this.resize();
      this.toMenu();
    }, 60);
  }
  private travelling = false;

  private listen() {
    this.race.events = {
      onCount: (n) => { this.audio.count(n === 0); this.hud.message(n ? String(n) : 'VAI!', n ? 0.8 : 1.1, this.time, n ? 'count' : 'go'); },
      onCheckpoint: (e) => { if (e.human && e.checkpoint % 2) this.audio.checkpoint(); },
      onOvertake: (e) => { if (e.human) { this.audio.overtake(); this.hud.bonus('ULTRAPASSAGEM · +NITRO', this.time); } },
      onTakedown: (_e, o) => {
        this.audio.takedown(); this.rig.bump(9); this.rig.watch(o.car); this.slow = TUNING.stunt.slowTime;
        this.effects.sparks(o.car.x, o.car.y + 0.4, o.car.z, 16); this.effects.sparks(o.car.x, o.car.y + 0.4, o.car.z, 16);
        this.hud.bonus(`DERRUBE! ${o.name} FORA`, this.time, 'hot');
      },
      onSweep: (e, v, nitro) => {
        const c = e.car;
        this.effects.sparks(c.x + Math.sin(c.heading) * 2.4, c.y + 0.5, c.z - Math.cos(c.heading) * 2.4, 16);
        if (!e.human) return;
        this.audio.takedown(); this.rig.bump(nitro ? 6 : 9);
        this.hud.bonus(nitro ? `${['TÁXI', 'CARRINHA', 'CAMIÃO'][v.kind]} PELO AR · +NITRO` : 'BATESTE NO TRÂNSITO', this.time, nitro ? 'hot' : 'bad');
      },
      onNear: () => { this.audio.near(); this.hud.bonus('POR UM TRIZ! · +NITRO', this.time); },
      onBottle: (e) => { if (e.human && this.race.phase !== 'attract') this.audio.bottle(); },
      onLap: (e, _t, best) => {
        if (!e.human) return;
        const old = this.save.bests[this.save.track];
        if (!old || e.lastLap < old) { this.save.bests[this.save.track] = e.lastLap; this.record = true; this.store(); }
        if (e.lap >= TUNING.race.laps) return;
        this.audio.lap(best);
        this.hud.message(e.lap === TUNING.race.laps - 1 ? 'ÚLTIMA VOLTA' : best && e.lap > 1 ? 'MELHOR VOLTA' : `VOLTA ${e.lap + 1}`, 2, this.time, 'info');
      },
      onFinish: (e) => { if (e.human) { this.audio.finish(); this.hud.message(e.place === 1 ? 'VITÓRIA!' : 'META!', 3, this.time, 'go'); this.finishAt = this.time; this.resultAt = this.time + 3.2; } },
    };
  }

  private corner(action: Action, title: string, icon: string) {
    const b = document.createElement('button');
    b.className = 'corner ' + action; b.title = title; b.setAttribute('aria-label', title); b.textContent = icon; b.tabIndex = -1;
    b.addEventListener('click', () => { b.blur(); this.action(action); });
    stage.el.append(b);
  }
  private get showroom() { return this.menus?.screen === 'garage' || this.menus?.screen === 'workshop'; }
  private get spec() { return CARS.find((c) => c.id === this.save.car)!; }
  private label(n: Setting) { return n === 'track' ? `PISTA: ${TRACKS[this.save.track].name}` : n === 'steer' ? `CONDUÇÃO: ${this.save.steer === 'auto' ? 'AUTOMÁTICA' : 'MANUAL'}` : n === 'quality' ? `GRÁFICOS: ${NAMES[this.save.quality]}` : n === 'level' ? `RIVAIS: ${NAMES[this.save.level]}` : `SOM: ${this.save.sound ? 'LIGADO' : 'DESLIGADO'}`; }
  private load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE) ?? '{}'); if (Number.isFinite(s.best)) this.save.bests.costa = s.best; for (const k of Object.keys(TRACKS) as TrackId[]) if (Number.isFinite(s.bests?.[k])) this.save.bests[k] = s.bests[k]; if (TRACKS[s.track as TrackId]) this.save.track = s.track; if (s.steer === 'auto') this.save.steer = 'auto'; if (typeof s.sound === 'boolean') this.save.sound = s.sound; if (QUALITIES.includes(s.quality)) this.save.quality = s.quality; if (RACE_LEVELS.includes(s.level)) this.save.level = s.level; if (CARS.some((c) => c.id === s.car)) this.save.car = s.car; if (PAINTS[s.paint]) this.save.paint = s.paint; for (const k of Object.keys(STOCK) as Part[]) if (TUNING_PARTS[k][s.tune?.[k]]) this.save.tune[k] = s.tune[k]; } catch { /* private mode or damaged save: defaults */ }
  }
  private store() { try { localStorage.setItem(SAVE, JSON.stringify(this.save)); } catch { /* storage unavailable */ } }

  private action(a: Action) {
    if (this.menus.screen !== 'none') {
      if (a === 'up') this.menus.move(-1); else if (a === 'down') this.menus.move(1);
      else if (a === 'confirm') this.menus.confirm();
      else if (a === 'pause' && this.menus.screen === 'pause') this.setPaused(false);
      else if (a === 'pause' && (this.menus.screen === 'garage' || this.menus.screen === 'workshop')) this.toMenu();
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
    if (this.travelling) return;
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
    this.menus.main(this.save.bests[this.save.track], this.spec.name, this.path.def.tag);
    document.body.classList.remove('racing');
  }
  private fresh() {
    this.paused = false; this.acc = 0; this.resultAt = 0; this.record = false; this.slow = 0;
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
    this.mirror.setSize(L.live);
    this.pipeline.resize(w, h, ratio);
    this.rig.resize(w / h);
    this.rig.frameRight(this.race.phase === 'attract', this.showroom ? 31 : 20);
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
    else if (this.quality !== 'baixa') { this.quality = this.quality === 'ultra' ? 'alta' : this.quality === 'alta' ? 'media' : 'baixa'; this.scale = 1; }
    else return;
    this.resize();
  }

  private frame(ms: number) {
    const real = (ms - this.last) / 1000 || 0, dt = Math.min(TUNING.loop.maxFrame, real) * (this.slow > 0 ? TUNING.stunt.slow : 1);
    if (!this.paused && this.slow > 0) this.slow -= real;
    this.last = ms;
    if (!this.paused) this.adapt(real);
    const race = this.race, player = race.player.car;
    // Always poll, so gamepad menu navigation works; only a racing human gets the wheel.
    const driving = !this.paused && !race.autopilot && (race.phase === 'racing' || race.phase === 'countdown');
    this.input.poll(driving ? player.controls : this.idle);
    const tap = this.input.touch;
    race.cruise = tap.auto;
    if (driving && race.guided && !player.controls.brake) player.controls.throttle = 1;
    this.touch.tank(player.nitro, player.nitro > TUNING.nitro.min, player.boosting, player.zoneFrom, player.zoneTo, player.stage);
    if (!this.paused) {
      this.time += dt;
      this.acc += dt;
      const step = TUNING.loop.step;
      while (this.acc >= step) { this.acc -= step; race.step(step); this.consume(step); tap.nitro = false; }
      this.effects.update(dt);
      const alpha = this.acc / step;
      for (const v of this.views) v.update(dt, alpha, this.time);
      const attract = race.phase === 'attract', done = race.phase === 'finished';
      this.rig.update(dt, this.views[0], this.time, attract ? (this.orbit += dt * (this.showroom ? 0.45 : 0.13)) : done ? 0.001 + (this.time - this.finishAt) * 0.4 : 0);
      this.stunts.update(this.time, race.bottles);
      this.traffic.update(alpha, this.time);
      this.world.update(this.time, { position: this.views[0].position, heading: this.views[0].heading, index: player.hit.index, vx: player.vx, vz: player.vz });
      this.audio.update(player, attract ? 0.12 : done ? 0.5 : 1, this.path.tunnel[player.hit.index] === 1);
      if (!attract) this.hud.update(race, this.time);
      if (this.resultAt && this.time > this.resultAt) {
        this.resultAt = 0;
        this.hud.show(false);
        document.body.classList.remove('racing');
        this.menus.result(race.ranking, race.player, this.record, race.takedowns, race.stunts, race.nears);
      }
    }
    if (this.travelling) return;
    if (!this.paused) this.reflect();
    this.pipeline.render(this.race.phase === 'racing' ? Math.max(0, Math.min(1.1, player.speed / 68) - 0.35) + player.boost * (0.35 + player.stage * 0.2) : 0, player.stage === 2 ? player.boost : 0);
    // The first shadow pass after a change still binds the last paint it saw, and loads it again.
    if (this.retired.length) { for (const o of this.retired) o.dispose(); this.retired = []; }
  }
  /** Refreshes what the player's paint reflects. */
  reflect() { this.mirror.update(this.views[0].position, this.unseen ??= [this.effects.group, ...this.views.map((v) => v.root)]); }
  private trick = 'none';
  private unseen: Object3D[] | null = null;
  private readonly idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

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
      if (c.wreck > TUNING.stunt.wreck - 1.2 && Math.random() < 0.12) this.effects.sparks(c.x, c.y, c.z, 5);
      const mine = i === 0 && this.race.phase === 'racing';
      if (mine && c.staged) { this.audio.stage(c.stage === 2); this.rig.bump(c.stage * 3); this.hud.bonus(c.stage === 2 ? 'ONDA DE CHOQUE!' : 'NITRO PERFEITO!', this.time, c.stage === 2 ? 'shock' : 'hot'); }
      if (mine && c.whirled) this.audio.whoosh();
      if (mine && c.landed) {
        const kind = this.trick === 'roll' ? 'PARAFUSO' : this.trick === 'spin' ? 'PIÃO NO AR' : 'SALTO';
        if (this.trick === 'roll' || this.trick === 'spin') { this.race.stunts++; c.charge(TUNING.nitro.stunt); }
        this.hud.bonus(`${kind} · ${c.landed.toFixed(1)} s · +NITRO`, this.time);
      }
      if (mine && c.airborne && c.airTime < step * 1.5) this.audio.whoosh();
      if (i === 0 && c.airborne) this.trick = c.trick;
      c.staged = c.whirled = false; c.landed = 0;
      if (c.ignited) { if (i === 0 && this.race.phase !== 'attract') { this.audio.ignite(); this.rig.bump(2.5); } c.ignited = false; }
      if (c.shifted) { if (i === 0 && this.race.phase !== 'attract') this.audio.shift(); c.shifted = false; }
    }
  }
}
