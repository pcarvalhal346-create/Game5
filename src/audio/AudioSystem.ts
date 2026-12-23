import { clamp } from '../core/math';
import type { Vehicle } from '../vehicle/Vehicle';

/**
 * Fully synthesised sound. The context is created by unlock(), which must run
 * inside a user gesture (browser and iOS autoplay rules).
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine!: { fire: OscillatorNode; half: OscillatorNode; buzz: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; whine: OscillatorNode; whineGain: GainNode };
  private tyre!: { filter: BiquadFilterNode; gain: GainNode; tone: OscillatorNode; toneGain: GainNode };
  private wind!: { filter: BiquadFilterNode; gain: GainNode };
  private road!: GainNode;
  private jet!: GainNode;
  private noise!: AudioBuffer;
  private lastHit = 0;
  volume = 0.8;

  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); return; }
    try { this.build(); } catch { this.ctx = null; }
  }
  get state() { return this.ctx?.state ?? 'none'; }

  private build() {
    const ctx = (this.ctx = new AudioContext());
    void ctx.resume();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12; limiter.ratio.value = 8;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(limiter).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const gain = (v: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const osc = (type: OscillatorType, to: AudioNode, level: number) => { const o = ctx.createOscillator(); o.type = type; o.connect(gain(level, to)); o.start(); return o; };
    const filter = (type: BiquadFilterType, freq: number, q: number, to: AudioNode) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
    const loop = (to: AudioNode) => { const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(to); s.start(); };

    // Engine: firing frequency + half order + detuned buzz -> soft clip -> low-pass.
    const out = gain(0, this.master);
    const lp = filter('lowpass', 800, 1.2, out);
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.6);
    drive.curve = curve;
    drive.connect(lp);
    const whineGain = gain(0, this.master);
    this.engine = { fire: osc('sawtooth', drive, 0.42), half: osc('square', drive, 0.28), buzz: osc('sawtooth', drive, 0.22), filter: lp, gain: out, whine: osc('triangle', whineGain, 1), whineGain };

    const tg = gain(0, this.master), tf = filter('bandpass', 950, 5, tg);
    loop(tf);
    const toneGain = gain(0, this.master);
    this.tyre = { filter: tf, gain: tg, tone: osc('triangle', toneGain, 1), toneGain };
    const wg = gain(0, this.master), wf = filter('bandpass', 700, 0.6, wg);
    loop(wf);
    this.wind = { filter: wf, gain: wg };
    this.jet = gain(0, this.master);
    loop(filter('bandpass', 1500, 0.8, this.jet)); loop(filter('lowpass', 160, 2, this.jet));
    this.road = gain(0, this.master);
    loop(filter('lowpass', 210, 0.8, this.road));
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }
  suspend() { void this.ctx?.suspend().catch(() => {}); }
  resume() { void this.ctx?.resume().catch(() => {}); }

  /** @param level overall presence of the car (lower in menus) */
  update(car: Vehicle, level: number, tunnel: boolean) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, k = 0.035;
    const set = (p: AudioParam, v: number, tc = k) => p.setTargetAtTime(v, t, tc);
    const f = (car.rpm / 60) * 2, load = car.load, rev = car.rpm / 7600, echo = tunnel ? 1.35 : 1;
    const e = this.engine;
    set(e.fire.frequency, f); set(e.half.frequency, f / 2); set(e.buzz.frequency, f * 1.011 + 1.5);
    set(e.filter.frequency, 260 + rev * 1500 + load * (700 + rev * 2100));
    set(e.gain.gain, (0.055 + rev * 0.05 + load * 0.085) * level * echo);
    set(e.whine.frequency, f * 4.02); set(e.whineGain.gain, (rev * rev * 0.006 + load * rev * 0.007) * level);
    const v = car.speed, surface = car.hit.surface, loose = surface === 'grass' || surface === 'gravel';
    const slide = car.airborne || loose || v < 5 ? 0 : clamp((Math.abs(car.slip) - 0.1) * 2.4, 0, 1) + (car.controls.handbrake ? 0.3 : 0) + (car.controls.brake > 0.85 && car.forward > 15 ? 0.25 : 0);
    set(this.tyre.gain.gain, Math.min(1, slide) * 0.3 * level * echo, 0.06);
    set(this.tyre.filter.frequency, 820 + v * 7 + Math.abs(car.slip) * 260, 0.08);
    set(this.tyre.tone.frequency, 610 + v * 4.5 + Math.sin(t * 23) * 24, 0.05);
    set(this.tyre.toneGain.gain, Math.min(1, slide) * 0.035 * level, 0.07);
    set(this.wind.gain.gain, clamp(v / 70, 0, 1.1) ** 2 * 0.16 * level); set(this.wind.filter.frequency, 420 + v * 15);
    set(this.jet.gain, car.boost * 0.34 * level * echo, 0.05);
    set(this.road.gain, (loose || surface === 'curb' ? 0.55 : 0.12) * clamp(v / 25, 0, 1) * level);
  }

  private burst(freq: number, q: number, dur: number, level: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random(), dur);
    s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); };
  }
  private tone(freq: number, to: number, dur: number, level: number, type: OscillatorType, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  ignite() { this.burst(700, 0.8, 0.45, 0.6, 'lowpass'); this.burst(3200, 1, 0.3, 0.22); this.tone(70, 190, 0.35, 0.3, 'sine'); }
  stage(shock: boolean) { this.ignite(); (shock ? [220, 440, 880, 1760] : [880, 1320, 1760]).forEach((f, i) => this.tone(f, f * (shock ? 1.5 : 1), shock ? 0.4 : 0.16, 0.11, 'sawtooth', i * 0.05)); }
  bottle() { this.tone(740, 1480, 0.14, 0.1, 'sine'); this.burst(5200, 2, 0.18, 0.1); }
  takedown() { this.burst(240, 0.6, 0.9, 1, 'lowpass'); this.burst(3100, 1.2, 0.5, 0.4); this.tone(110, 32, 0.8, 0.6, 'sine'); }
  near() { this.burst(1300, 0.9, 0.35, 0.4); this.tone(520, 1040, 0.1, 0.07, 'triangle'); }
  whoosh() { this.burst(900, 0.7, 0.5, 0.3); }
  overtake() { this.tone(660, 990, 0.12, 0.09, 'triangle'); this.tone(990, 1480, 0.16, 0.08, 'triangle', 0.09); }
  shift() { this.burst(1700, 1.4, 0.07, 0.16); this.tone(130, 70, 0.08, 0.16, 'square'); }
  collision(strength: number) {
    const now = performance.now();
    if (now - this.lastHit < 90) return;
    this.lastHit = now;
    const s = clamp(strength / 16, 0.12, 1);
    this.burst(420, 0.7, 0.16 + s * 0.3, s * 0.9, 'lowpass'); this.burst(2600, 2, 0.12 + s * 0.12, s * 0.35); this.tone(150, 42, 0.22, s * 0.7, 'sine');
  }
  count(go: boolean) { this.tone(go ? 880 : 440, go ? 880 : 440, go ? 0.7 : 0.22, 0.2, 'square'); }
  checkpoint() { this.tone(988, 988, 0.08, 0.1, 'square'); this.tone(1319, 1319, 0.14, 0.1, 'square', 0.08); }
  lap(best: boolean) { (best ? [784, 988, 1175, 1568] : [784, 988]).forEach((f, i) => this.tone(f, f, 0.16, 0.12, 'square', i * 0.09)); }
  finish() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, f, 0.26, 0.13, 'square', i * 0.13)); }
  click() { this.tone(660, 880, 0.06, 0.08, 'square'); }
}
