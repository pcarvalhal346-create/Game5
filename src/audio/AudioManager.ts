import type { BiomeDef } from '../biomes/biomes';

/** Semitone sets per biome: the generative music picks its notes from these. */
const SCALES: Record<string, number[]> = {
  hollow: [0, 3, 5, 7, 10], // minor pentatonic
  crystal: [0, 2, 4, 7, 9, 11], // bright lydian-ish
  fungal: [0, 2, 3, 7, 8], // hirajoshi-like
  frozen: [0, 2, 7, 9, 14], // open fifths
  infernal: [0, 1, 5, 7, 8], // phrygian colour
  ruins: [0, 2, 3, 5, 7, 10], // dorian
  void: [0, 6, 7, 11, 13], // unsettled tritones
};
const BEAT = 0.42; // seconds per step (slow, breathing tempo)

/**
 * 100% procedural audio built on the Web Audio API: no sample files.
 * Routing: sources -> (sfx | music) bus -> master -> compressor -> output,
 * with a shared convolution reverb (generated impulse response) that gives
 * the cave its characteristic tail.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private reverbSend!: GainNode;
  private noise!: AudioBuffer;
  private drones: { osc: OscillatorNode; gain: GainNode }[] = [];
  private droneFilter!: BiquadFilterNode;
  private lfo!: OscillatorNode;
  private dripTimer = 0;
  private biome: BiomeDef['audio'] = { root: 55, filter: 420, detune: 6, drip: 1 };
  sfxEnabled = true;
  musicEnabled = true;
  private lastFlap = 0;
  // Generative music
  private scale: number[] = SCALES.hollow;
  private nextNote = 0;
  private step = 0;
  private intensity = 0;
  private targetIntensity = 0;
  private phrase: number[] = [];

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.build();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private build(): void {
    const ctx = this.ctx!;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxEnabled ? 0.8 : 0;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicEnabled ? 0.55 : 0;
    this.music.connect(this.master);

    // Cave reverb: exponentially decaying stereo noise with a few early reflections.
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (t < 0.01 ? t * 100 : 1);
      }
      for (const [time, amp] of [[0.043, 0.6], [0.081, 0.45], [0.127, 0.35], [0.19, 0.25]]) {
        const idx = Math.floor((time + ch * 0.007) * ctx.sampleRate);
        d[idx] += amp;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    conv.connect(wet);
    wet.connect(this.master);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1;
    this.reverbSend.connect(conv);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Ambient drone.
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = this.biome.filter;
    this.droneFilter.Q.value = 2;
    this.droneFilter.connect(this.music);
    this.droneFilter.connect(this.reverbSend);
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    this.lfo.connect(lfoGain);
    lfoGain.connect(this.droneFilter.frequency);
    this.lfo.start();
    const ratios = [1, 1.5, 2.0, 3.0];
    const gains = [0.16, 0.08, 0.06, 0.025];
    ratios.forEach((r, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = this.biome.root * r;
      osc.detune.value = (i % 2 ? 1 : -1) * this.biome.detune;
      const g = ctx.createGain();
      g.gain.value = gains[i];
      osc.connect(g);
      g.connect(this.droneFilter);
      osc.start();
      this.drones.push({ osc, gain: g });
    });
  }

  setMusic(on: boolean): void {
    this.musicEnabled = on;
    if (this.ctx) this.music.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.3);
  }

  setSfx(on: boolean): void {
    this.sfxEnabled = on;
    if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Crossfades the ambience to a biome's tonal colour. */
  setBiome(b: BiomeDef): void {
    this.biome = b.audio;
    this.scale = SCALES[b.id] ?? SCALES.hollow;
    this.phrase = [];
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const ratios = [1, 1.5, 2.0, 3.0];
    this.drones.forEach((d, i) => {
      d.osc.frequency.setTargetAtTime(b.audio.root * ratios[i], t, 1.2);
      d.osc.detune.setTargetAtTime((i % 2 ? 1 : -1) * b.audio.detune, t, 1.2);
    });
    this.droneFilter.frequency.setTargetAtTime(b.audio.filter, t, 1.5);
  }

  /** Ambient water drips, scheduled randomly. Call every frame. */
  update(dt: number): void {
    if (!this.ready || !this.musicEnabled) return;
    this.dripTimer -= dt * this.biome.drip;
    if (this.dripTimer <= 0) {
      this.dripTimer = 1.5 + Math.random() * 4;
      this.drip();
    }
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * 0.8);
    this.scheduleMusic();
  }

  /** 0 = menu calm, ~0.5 = normal run, 1 = high multiplier / super echo. */
  setIntensity(v: number): void {
    this.targetIntensity = Math.max(0, Math.min(1, v));
  }

  /**
   * Generative score: a look-ahead scheduler places soft bell notes from the
   * biome scale on a slow grid. Phrases are short random walks that repeat
   * with variation, so the music feels composed without any sample files.
   */
  private scheduleMusic(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (this.nextNote < now) this.nextNote = now + 0.05;
    while (this.nextNote < now + 0.25) {
      const t = this.nextNote;
      const i = this.intensity;
      if (this.phrase.length === 0 || this.step % 16 === 0) this.newPhrase();
      const deg = this.phrase[this.step % this.phrase.length];
      const density = 0.28 + i * 0.5;
      const accent = this.step % 4 === 0;
      if (deg >= 0 && (accent || Math.random() < density)) {
        this.bell(this.noteFreq(deg, 3), t, accent ? 0.05 : 0.032);
        if (i > 0.55 && accent && Math.random() < 0.5) this.bell(this.noteFreq(deg + 2, 3), t + BEAT * 0.5, 0.02);
      }
      // Soft heartbeat pulse once the run heats up.
      if (i > 0.35 && this.step % 4 === 0) this.thump(t, 0.07 * Math.min(1, (i - 0.35) * 2.5));
      if (i > 0.7 && this.step % 4 === 2) this.thump(t, 0.035);
      // Low pad change every bar.
      if (this.step % 16 === 0) this.pad(t, this.noteFreq(this.phrase[0] < 0 ? 0 : this.phrase[0], 1));
      this.step++;
      this.nextNote += BEAT * (1 - i * 0.18);
    }
  }

  private newPhrase(): void {
    const n = this.scale.length;
    let d = Math.floor(Math.random() * n);
    const out: number[] = [];
    for (let k = 0; k < 8; k++) {
      out.push(Math.random() < 0.22 ? -1 : d);
      d = Math.max(0, Math.min(n * 2 - 1, d + Math.round((Math.random() - 0.5) * 3)));
    }
    this.phrase = out;
  }

  private noteFreq(degree: number, octave: number): number {
    const n = this.scale.length;
    const semis = this.scale[degree % n] + 12 * Math.floor(degree / n);
    return this.biome.root * Math.pow(2, octave + semis / 12);
  }

  private bell(f: number, t: number, peak: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.76; // inharmonic partial: glassy bell
    const g = ctx.createGain();
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    this.env(g, t, peak, 0.01, 1.6);
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.music);
    const s = ctx.createGain();
    s.gain.value = 1.3;
    g.connect(s);
    s.connect(this.reverbSend);
    o.start(t);
    o2.start(t);
    o.stop(t + 1.7);
    o2.stop(t + 1.7);
  }

  private thump(t: number, peak: number): void {
    if (peak <= 0.001) return;
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(this.biome.root * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(this.biome.root * 0.75, t + 0.25);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.008, 0.3);
    o.connect(g);
    g.connect(this.music);
    o.start(t);
    o.stop(t + 0.35);
  }

  private pad(t: number, f: number): void {
    const ctx = this.ctx!;
    const dur = BEAT * 16;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.018 + this.intensity * 0.01, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const f1 = ctx.createBiquadFilter();
    f1.type = 'lowpass';
    f1.frequency.value = 700;
    for (const r of [1, 1.5, 2.005]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f * r;
      o.connect(f1);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    f1.connect(g);
    g.connect(this.music);
    g.connect(this.reverbSend);
  }

  // --- Building blocks -------------------------------------------------------------------

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, send = 0.3, delay = 0, bus: GainNode = this.sfx): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.005, dur);
    o.connect(g);
    g.connect(bus);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.reverbSend);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, peak: number, send = 0.2, delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.004, dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.reverbSend);
    }
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private can(): boolean {
    return this.ready && this.sfxEnabled;
  }

  // --- Game sounds -----------------------------------------------------------------------

  /** Leathery wing beat. */
  flap(): void {
    if (!this.can()) return;
    const now = this.ctx!.currentTime;
    if (now - this.lastFlap < 0.04) return;
    this.lastFlap = now;
    this.noiseBurst('bandpass', 900, 260, 1.2, 0.12, 0.35, 0.05);
    this.tone('sine', 140, 70, 0.08, 0.12, 0);
  }

  /** The echolocation chirp: a fast downward sweep with a long cave tail. */
  echo(pitch = 1, power = 1): void {
    if (!this.can()) return;
    const p = pitch * (0.97 + Math.random() * 0.06) * (0.9 + power * 0.1);
    const v = 0.35 + power * 0.65;
    this.tone('sine', 3400 * p, 1700 * p, 0.06 + power * 0.04, 0.16 * v, 0.4 + power * 0.8);
    this.tone('triangle', 1700 * p, 1250 * p, 0.14, 0.05 * v, 1.2 * v, 0.012);
    if (power > 0.92) this.tone('sine', 6800 * p, 3400 * p, 0.05, 0.03, 1.2, 0.02);
  }

  /** Silk snapping when the bat tears through a web. */
  webTear(): void {
    if (!this.can()) return;
    this.noiseBurst('highpass', 5200, 1800, 0.9, 0.18, 0.22, 0.3);
    this.tone('triangle', 520, 180, 0.22, 0.07, 0.3);
  }

  /** Subtle tick when a wave touches an obstacle. */
  ping(distance: number): void {
    if (!this.can()) return;
    const f = 2200 + Math.random() * 600;
    this.tone('sine', f, f * 0.98, 0.05, 0.025 / (1 + distance * 0.3), 0.8);
  }

  crystal(streak = 0): void {
    if (!this.can()) return;
    const base = 1046.5 * Math.pow(2, (Math.min(streak, 7) * 2) / 12);
    this.tone('sine', base, base, 0.35, 0.16, 0.6);
    this.tone('sine', base * 1.5, base * 1.5, 0.4, 0.09, 0.6, 0.06);
    this.tone('sine', base * 2, base * 2.01, 0.5, 0.05, 0.8, 0.11);
  }

  nearMiss(): void {
    if (!this.can()) return;
    this.noiseBurst('bandpass', 2600, 700, 3, 0.22, 0.35, 0.2);
    this.tone('triangle', 660, 990, 0.12, 0.08, 0.3, 0.04);
  }

  perfect(): void {
    if (!this.can()) return;
    this.tone('sine', 1318, 1318, 0.18, 0.06, 0.5);
  }

  combo(level: number): void {
    if (!this.can()) return;
    const root = 523.25 * Math.pow(2, Math.min(level, 6) / 12);
    const steps = [0, 4, 7, 12, 16];
    steps.forEach((s, i) => this.tone('triangle', root * Math.pow(2, s / 12), root * Math.pow(2, s / 12), 0.3, 0.1, 0.7, i * 0.055));
  }

  superEcho(): void {
    if (!this.can()) return;
    this.tone('sawtooth', 110, 880, 0.9, 0.08, 1.2);
    this.tone('sine', 220, 1760, 1.1, 0.12, 1.4, 0.05);
    this.noiseBurst('highpass', 3000, 9000, 0.7, 0.9, 0.12, 1.0);
  }

  hit(): void {
    if (!this.can()) return;
    this.tone('sine', 120, 38, 0.45, 0.6, 0.4);
    this.noiseBurst('lowpass', 2400, 120, 0.8, 0.5, 0.5, 0.6);
    this.tone('square', 90, 45, 0.18, 0.08, 0.2);
  }

  newRecord(): void {
    if (!this.can()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this.tone('triangle', f, f, 0.45, 0.12, 0.8, i * 0.09));
    this.tone('sine', 2093, 2093, 0.9, 0.06, 1.2, 0.5);
  }

  uiClick(): void {
    if (!this.can()) return;
    this.tone('sine', 880, 1320, 0.06, 0.08, 0.2);
  }

  biomeChange(): void {
    if (!this.can()) return;
    this.tone('sine', 220, 440, 1.6, 0.06, 1.5);
    this.tone('sine', 330, 660, 1.6, 0.04, 1.5, 0.2);
  }

  private drip(): void {
    const f = 900 + Math.random() * 1400;
    this.tone('sine', f, f * 0.45, 0.12, 0.05 + Math.random() * 0.04, 1.5, 0, this.music);
  }
}
