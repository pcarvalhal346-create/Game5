import { clamp } from '../core/math.js';
import { MusicSequencer } from './MusicSequencer.js';

/**
 * Procedural audio engine on top of the Web Audio API.
 *
 * - Nothing is created until the first user gesture (mobile autoplay rules).
 * - Separate music / sfx buses with independent volumes.
 * - Sound effects are data ("recipes") supplied by the game, so the engine is reusable.
 * - A shared generated reverb gives every sound a common space.
 * - No audio files: everything is synthesised, so it works offline and has no licensing concerns.
 *
 * Recipe format: an array of voices, each either
 *  { type: 'osc', wave, freq: n | [from, to], dur, gain, attack?, delay?, detune?, filter?: {type, freq, q}, reverb? }
 *  { type: 'noise', dur, gain, attack?, delay?, filter: {type, freq: n | [from, to], q}, reverb? }
 */
export class AudioEngine {
  /**
   * @param {object} options
   * @param {Record<string, object[]>} options.sounds sfx recipes by name
   * @param {object} [options.music] MusicSequencer config
   * @param {{music:number, sfx:number}} [options.volumes]
   */
  constructor({ sounds, music = null, volumes = { music: 0.6, sfx: 0.8 } }) {
    this.sounds = sounds;
    this.musicConfig = music;
    this.volumes = { ...volumes };
    this.ctx = null;
    this.unlocked = false;
    this.wantsMusic = false;
    this.lastPlayed = new Map();
    this.unlockHandler = () => this.unlock();
    this.visibilityHandler = () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else if (this.unlocked) this.ctx.resume().catch(() => {});
    };
  }

  /** Listens for the first gesture on `target` to create / resume the AudioContext. */
  attachUnlock(target = document) {
    this.unlockTarget = target;
    for (const ev of ['pointerdown', 'touchend', 'keydown']) target.addEventListener(ev, this.unlockHandler, { passive: true });
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  detachUnlock() {
    const target = this.unlockTarget;
    if (!target) return;
    for (const ev of ['pointerdown', 'touchend', 'keydown']) target.removeEventListener(ev, this.unlockHandler);
    this.unlockTarget = null;
  }

  unlock() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    if (!this.ctx) {
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.buildGraph();
    }
    if (this.ctx.state !== 'running') {
      this.ctx.resume().then(() => this.onUnlocked(), () => {});
    } else {
      this.onUnlocked();
    }
  }

  onUnlocked() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.detachUnlock();
    if (this.wantsMusic) this.startMusic();
  }

  buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.4, 2.8);
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.55;
    this.reverb.connect(this.reverbReturn).connect(this.master);

    this.noiseBuffer = this.makeNoise(1.5);
    this.applyVolumes();
    this.music = this.musicConfig ? new MusicSequencer(this, this.musicConfig) : null;
  }

  makeNoise(seconds) {
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * seconds), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  makeImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  setVolume(bus, value) {
    this.volumes[bus] = clamp(value, 0, 1);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Perceptual curve: squared slider value.
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx ** 2, t, 0.02);
    this.musicBus.gain.setTargetAtTime(this.volumes.music ** 2 * 0.8, t, 0.05);
  }

  /**
   * Plays a sound effect recipe.
   * @param {string} name
   * @param {{pitch?:number, volume?:number, minInterval?:number}} [options]
   */
  play(name, { pitch = 1, volume = 1, minInterval = 0.03 } = {}) {
    if (!this.unlocked || !this.ctx || this.volumes.sfx <= 0) return;
    const recipe = this.sounds[name];
    if (!recipe) return;
    const now = this.ctx.currentTime;
    // Avoid stacking the same sound many times in one frame (harsh clipping).
    if (now - (this.lastPlayed.get(name) ?? -1) < minInterval) return;
    this.lastPlayed.set(name, now);
    for (const voice of recipe) this.playVoice(voice, now, pitch, volume, this.sfxBus);
  }

  /** Low-level voice renderer shared by sfx and music. */
  playVoice(v, startAt, pitch = 1, volume = 1, bus = this.sfxBus) {
    const ctx = this.ctx;
    const t0 = startAt + (v.delay ?? 0);
    const dur = v.dur ?? 0.2;
    const attack = v.attack ?? 0.005;
    const peak = (v.gain ?? 0.3) * volume;
    let src;
    if (v.type === 'noise') {
      src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
    } else {
      src = ctx.createOscillator();
      src.type = v.wave ?? 'sine';
      const [f0, f1] = Array.isArray(v.freq) ? v.freq : [v.freq, v.freq];
      src.frequency.setValueAtTime(f0 * pitch, t0);
      if (f1 !== f0) src.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * pitch), t0 + dur);
      if (v.detune) src.detune.value = v.detune;
      if (v.vibrato) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = v.vibrato.rate;
        lfoGain.gain.value = v.vibrato.depth;
        lfo.connect(lfoGain).connect(src.frequency);
        lfo.start(t0);
        lfo.stop(t0 + dur + 0.05);
      }
    }
    let node = src;
    if (v.filter) {
      const f = ctx.createBiquadFilter();
      f.type = v.filter.type ?? 'lowpass';
      const [ff0, ff1] = Array.isArray(v.filter.freq) ? v.filter.freq : [v.filter.freq, v.filter.freq];
      f.frequency.setValueAtTime(ff0, t0);
      if (ff1 !== ff0) f.frequency.exponentialRampToValueAtTime(Math.max(20, ff1), t0 + dur);
      f.Q.value = v.filter.q ?? 1;
      node.connect(f);
      node = f;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    if (v.sustain) g.gain.setValueAtTime(peak, t0 + attack + v.sustain);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    node.connect(g);
    g.connect(bus);
    if (v.reverb) {
      const send = ctx.createGain();
      send.gain.value = v.reverb;
      g.connect(send).connect(this.reverb);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    src.onended = () => g.disconnect();
  }

  startMusic() {
    this.wantsMusic = true;
    if (this.unlocked && this.music) this.music.start();
  }

  stopMusic() {
    this.wantsMusic = false;
    this.music?.stop();
  }

  /** 0..1 musical intensity (density / percussion). */
  setIntensity(value) {
    if (this.music) this.music.intensity = clamp(value, 0, 1);
  }

  /** Smoothly ducks music (e.g. pause menu). */
  duckMusic(amount = 0.35) {
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(this.volumes.music ** 2 * 0.8 * amount, this.ctx.currentTime, 0.15);
  }

  unduckMusic() {
    this.applyVolumes();
  }
}
