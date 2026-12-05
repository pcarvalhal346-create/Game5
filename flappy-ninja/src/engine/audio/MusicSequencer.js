/**
 * Generative, look-ahead scheduled music. The game supplies a config with a
 * tempo, a scale and instrument voices; the sequencer picks notes with a
 * constrained random walk so music never repeats exactly but stays in key.
 *
 * config = {
 *   tempo, root (MIDI), scale: [semitones], barsPerPhrase,
 *   instruments: { pluck, drone, drum, accent, flute } // voice recipes (see AudioEngine)
 * }
 */
const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class MusicSequencer {
  constructor(engine, config) {
    this.engine = engine;
    this.config = config;
    this.intensity = 0.3;
    this.timer = null;
    this.step = 0;
    this.degree = 0;
  }

  start() {
    if (this.timer) return;
    const ctx = this.engine.ctx;
    this.nextTime = ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 60);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  noteFreq(degree, octave = 0) {
    const scale = this.config.scale;
    const n = scale.length;
    const oct = Math.floor(degree / n);
    const idx = ((degree % n) + n) % n;
    return midiToHz(this.config.root + scale[idx] + 12 * (oct + octave));
  }

  schedule() {
    const ctx = this.engine.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const eighth = 60 / this.config.tempo / 2;
    while (this.nextTime < ctx.currentTime + 0.25) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += eighth;
      this.step++;
    }
  }

  playStep(step, time) {
    const { instruments, barsPerPhrase = 4 } = this.config;
    const bus = this.engine.musicBus;
    const play = (voice, freq, vol = 1) => this.engine.playVoice({ ...voice, freq: freq ?? voice.freq }, time, 1, vol, bus);
    const inBar = step % 8;
    const bar = Math.floor(step / 8);
    const k = this.intensity;

    if (inBar === 0 && bar % barsPerPhrase === 0 && instruments.drone) {
      play(instruments.drone, this.noteFreq(0, -1), 0.9);
      play(instruments.drone, this.noteFreq(this.config.scale.length >= 5 ? 3 : 2, -1), 0.5);
    }
    if (instruments.drum && (inBar === 0 || (inBar === 4 && k > 0.35) || (inBar === 7 && k > 0.7 && Math.random() < 0.5))) {
      play(instruments.drum, null, inBar === 0 ? 1 : 0.65);
    }
    if (instruments.accent && inBar % 2 === 1 && Math.random() < 0.15 + k * 0.4) {
      play(instruments.accent, null, 0.5);
    }
    const density = 0.32 + k * 0.4;
    if (instruments.pluck && Math.random() < density) {
      // Constrained random walk, gently pulled back towards the tonic.
      const move = [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
      this.degree = Math.max(-2, Math.min(9, this.degree + move - (this.degree > 6 ? 1 : 0)));
      play(instruments.pluck, this.noteFreq(this.degree), 0.8);
      if (inBar === 0 && Math.random() < 0.5) play(instruments.pluck, this.noteFreq(this.degree - 5), 0.45);
    }
    if (instruments.flute && inBar === 0 && bar % (barsPerPhrase * 2) === barsPerPhrase && Math.random() < 0.8) {
      play(instruments.flute, this.noteFreq(this.degree + 7, -1), 0.7);
    }
  }
}
