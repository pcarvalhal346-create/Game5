import type { BiomeDef } from '../biomes/biomes';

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
  echo(pitch = 1): void {
    if (!this.can()) return;
    const p = pitch * (0.97 + Math.random() * 0.06);
    this.tone('sine', 3400 * p, 1700 * p, 0.09, 0.16, 1.1);
    this.tone('triangle', 1700 * p, 1250 * p, 0.14, 0.05, 1.2, 0.012);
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
