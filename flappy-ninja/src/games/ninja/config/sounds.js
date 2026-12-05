/**
 * Synthesised sound effect recipes (see engine/audio/AudioEngine.js for the
 * format). Original procedural sounds: no files, no licensing concerns.
 */
export const SOUNDS = {
  // Cloth "whoosh" + soft rising tone.
  jump: [
    { type: 'noise', dur: 0.16, gain: 0.32, attack: 0.01, filter: { type: 'bandpass', freq: [700, 2400], q: 1.2 } },
    { type: 'osc', wave: 'triangle', freq: [300, 520], dur: 0.12, gain: 0.07, attack: 0.005 },
  ],
  // Two-tone golden chime.
  coin: [
    { type: 'osc', wave: 'sine', freq: 1568, dur: 0.18, gain: 0.16, reverb: 0.25 },
    { type: 'osc', wave: 'sine', freq: 2093, dur: 0.32, gain: 0.14, delay: 0.06, reverb: 0.35 },
    { type: 'osc', wave: 'triangle', freq: 3136, dur: 0.12, gain: 0.03, delay: 0.06 },
  ],
  // Hollow bamboo knock when a gate is cleared.
  gate: [
    { type: 'osc', wave: 'sine', freq: [620, 540], dur: 0.12, gain: 0.12, reverb: 0.3 },
    { type: 'noise', dur: 0.04, gain: 0.1, filter: { type: 'bandpass', freq: 1800, q: 4 } },
  ],
  // Sharp air slice + bright ping.
  nearMiss: [
    { type: 'noise', dur: 0.22, gain: 0.3, attack: 0.02, filter: { type: 'highpass', freq: [1500, 6000], q: 0.8 } },
    { type: 'osc', wave: 'sine', freq: [1320, 1760], dur: 0.22, gain: 0.08, delay: 0.03, reverb: 0.4 },
  ],
  // Rising pentatonic arpeggio.
  comboUp: [
    { type: 'osc', wave: 'triangle', freq: 784, dur: 0.14, gain: 0.1, reverb: 0.4 },
    { type: 'osc', wave: 'triangle', freq: 880, dur: 0.14, gain: 0.1, delay: 0.07, reverb: 0.4 },
    { type: 'osc', wave: 'triangle', freq: 1175, dur: 0.14, gain: 0.1, delay: 0.14, reverb: 0.4 },
    { type: 'osc', wave: 'triangle', freq: 1568, dur: 0.3, gain: 0.1, delay: 0.21, reverb: 0.5 },
  ],
  comboBreak: [{ type: 'osc', wave: 'sine', freq: [520, 300], dur: 0.25, gain: 0.08, reverb: 0.3 }],
  // Heavy impact: thump + crack.
  hit: [
    { type: 'osc', wave: 'sine', freq: [180, 45], dur: 0.35, gain: 0.5 },
    { type: 'noise', dur: 0.25, gain: 0.45, filter: { type: 'lowpass', freq: [3000, 300], q: 0.7 }, reverb: 0.3 },
    { type: 'osc', wave: 'square', freq: [90, 40], dur: 0.12, gain: 0.08, filter: { type: 'lowpass', freq: 600 } },
  ],
  // Descending koto-like phrase.
  gameOver: [
    { type: 'osc', wave: 'triangle', freq: 587, dur: 0.5, gain: 0.12, filter: { type: 'lowpass', freq: [3000, 800] }, reverb: 0.5 },
    { type: 'osc', wave: 'triangle', freq: 523, dur: 0.5, gain: 0.12, delay: 0.18, filter: { type: 'lowpass', freq: [3000, 800] }, reverb: 0.5 },
    { type: 'osc', wave: 'triangle', freq: 440, dur: 0.6, gain: 0.12, delay: 0.36, filter: { type: 'lowpass', freq: [3000, 700] }, reverb: 0.5 },
    { type: 'osc', wave: 'triangle', freq: 293, dur: 1.4, gain: 0.14, delay: 0.56, filter: { type: 'lowpass', freq: [2500, 500] }, reverb: 0.6 },
  ],
  newBest: [
    { type: 'osc', wave: 'triangle', freq: 1047, dur: 0.2, gain: 0.1, reverb: 0.5 },
    { type: 'osc', wave: 'triangle', freq: 1319, dur: 0.2, gain: 0.1, delay: 0.1, reverb: 0.5 },
    { type: 'osc', wave: 'triangle', freq: 1568, dur: 0.2, gain: 0.1, delay: 0.2, reverb: 0.5 },
    { type: 'osc', wave: 'sine', freq: 2093, dur: 0.6, gain: 0.12, delay: 0.3, reverb: 0.6 },
  ],
  uiTap: [{ type: 'osc', wave: 'sine', freq: [900, 700], dur: 0.07, gain: 0.1 }],
  uiBack: [{ type: 'osc', wave: 'sine', freq: [600, 420], dur: 0.08, gain: 0.1 }],
  countdown: [{ type: 'osc', wave: 'sine', freq: 880, dur: 0.12, gain: 0.1, reverb: 0.3 }],
  go: [{ type: 'osc', wave: 'triangle', freq: [880, 1320], dur: 0.25, gain: 0.12, reverb: 0.4 }],

  // ── Phase 2: combat ──
  // Light metallic flick.
  shuriken: [
    { type: 'noise', dur: 0.07, gain: 0.14, filter: { type: 'highpass', freq: [3000, 7000], q: 1 } },
    { type: 'osc', wave: 'triangle', freq: [2400, 1800], dur: 0.06, gain: 0.03 },
  ],
  enemyHit: [{ type: 'noise', dur: 0.08, gain: 0.22, filter: { type: 'bandpass', freq: [2200, 900], q: 2 } }],
  deflect: [
    { type: 'osc', wave: 'square', freq: [2600, 3400], dur: 0.06, gain: 0.04, filter: { type: 'highpass', freq: 1500 } },
    { type: 'osc', wave: 'sine', freq: 4200, dur: 0.18, gain: 0.05, delay: 0.02, reverb: 0.3 },
  ],
  // Puff of smoke + low thud.
  kill: [
    { type: 'noise', dur: 0.3, gain: 0.3, filter: { type: 'lowpass', freq: [2400, 300], q: 0.8 }, reverb: 0.25 },
    { type: 'osc', wave: 'sine', freq: [240, 70], dur: 0.22, gain: 0.3 },
    { type: 'osc', wave: 'triangle', freq: [1200, 1600], dur: 0.12, gain: 0.05, delay: 0.05, reverb: 0.3 },
  ],
  telegraph: [
    { type: 'osc', wave: 'square', freq: 1046, dur: 0.07, gain: 0.04, filter: { type: 'lowpass', freq: 2500 } },
    { type: 'osc', wave: 'square', freq: 1046, dur: 0.07, gain: 0.04, delay: 0.11, filter: { type: 'lowpass', freq: 2500 } },
  ],
  enemyThrow: [{ type: 'noise', dur: 0.12, gain: 0.12, filter: { type: 'bandpass', freq: [1500, 3500], q: 1.5 } }],
  fireball: [
    { type: 'noise', dur: 0.45, gain: 0.22, attack: 0.04, filter: { type: 'lowpass', freq: [600, 1800], q: 1 } },
    { type: 'osc', wave: 'sawtooth', freq: [110, 80], dur: 0.3, gain: 0.05, filter: { type: 'lowpass', freq: 500 } },
  ],
  charge: [
    { type: 'noise', dur: 0.5, gain: 0.25, attack: 0.05, filter: { type: 'bandpass', freq: [400, 2600], q: 1 } },
    { type: 'osc', wave: 'sawtooth', freq: [140, 70], dur: 0.4, gain: 0.06, filter: { type: 'lowpass', freq: 900 } },
  ],
  oniRoar: [
    { type: 'osc', wave: 'sawtooth', freq: [90, 60], dur: 0.9, gain: 0.12, attack: 0.08, filter: { type: 'lowpass', freq: [700, 300] }, reverb: 0.4 },
    { type: 'noise', dur: 0.8, gain: 0.15, attack: 0.1, filter: { type: 'lowpass', freq: 500 }, reverb: 0.4 },
  ],
  // Deep "shff" + sub drop.
  dash: [
    { type: 'noise', dur: 0.4, gain: 0.35, attack: 0.01, filter: { type: 'bandpass', freq: [400, 3000], q: 0.9 }, reverb: 0.3 },
    { type: 'osc', wave: 'sine', freq: [200, 60], dur: 0.35, gain: 0.25 },
  ],
  // Steel ring + air cut.
  slash: [
    { type: 'noise', dur: 0.25, gain: 0.35, filter: { type: 'highpass', freq: [800, 5000], q: 0.7 } },
    { type: 'osc', wave: 'triangle', freq: [1760, 1320], dur: 0.5, gain: 0.07, delay: 0.04, reverb: 0.5 },
    { type: 'osc', wave: 'sine', freq: 2637, dur: 0.4, gain: 0.04, delay: 0.05, reverb: 0.5 },
  ],
  clone: [
    { type: 'osc', wave: 'sine', freq: [300, 600], dur: 0.35, gain: 0.12, reverb: 0.6 },
    { type: 'osc', wave: 'sine', freq: [303, 606], dur: 0.35, gain: 0.12, delay: 0.08, reverb: 0.6 },
    { type: 'noise', dur: 0.3, gain: 0.12, filter: { type: 'lowpass', freq: 900 } },
  ],
  cloneBreak: [
    { type: 'osc', wave: 'sine', freq: [700, 200], dur: 0.35, gain: 0.14, reverb: 0.5 },
    { type: 'noise', dur: 0.2, gain: 0.2, filter: { type: 'bandpass', freq: 1200, q: 1 } },
  ],
  slowIn: [
    { type: 'osc', wave: 'sine', freq: [600, 150], dur: 0.7, gain: 0.16, reverb: 0.7 },
    { type: 'osc', wave: 'triangle', freq: [1200, 300], dur: 0.7, gain: 0.05, reverb: 0.7 },
  ],
  slowOut: [{ type: 'osc', wave: 'sine', freq: [150, 600], dur: 0.45, gain: 0.12, reverb: 0.5 }],
  abilityReady: [
    { type: 'osc', wave: 'sine', freq: 1319, dur: 0.12, gain: 0.07, reverb: 0.4 },
    { type: 'osc', wave: 'sine', freq: 1976, dur: 0.2, gain: 0.07, delay: 0.07, reverb: 0.5 },
  ],
  denied: [{ type: 'osc', wave: 'square', freq: [220, 180], dur: 0.12, gain: 0.05, filter: { type: 'lowpass', freq: 900 } }],
  shield: [
    { type: 'osc', wave: 'triangle', freq: [900, 1500], dur: 0.25, gain: 0.1, reverb: 0.5 },
    { type: 'noise', dur: 0.15, gain: 0.15, filter: { type: 'highpass', freq: 2500 } },
  ],
};

/** Generative music for the Bamboo Forest (D, "In" / Miyako-bushi flavoured pentatonic). */
export const MUSIC = {
  tempo: 78,
  root: 62, // D4
  scale: [0, 1, 5, 7, 8],
  barsPerPhrase: 4,
  instruments: {
    pluck: {
      type: 'osc',
      wave: 'triangle',
      dur: 1.1,
      gain: 0.12,
      attack: 0.004,
      filter: { type: 'lowpass', freq: [3800, 700], q: 2 },
      reverb: 0.45,
    },
    drone: { type: 'osc', wave: 'sine', dur: 6, gain: 0.07, attack: 1.5, reverb: 0.5 },
    drum: { type: 'osc', wave: 'sine', freq: [110, 48], dur: 0.45, gain: 0.32, attack: 0.003, reverb: 0.2 },
    accent: { type: 'noise', dur: 0.05, gain: 0.07, filter: { type: 'bandpass', freq: 2600, q: 6 } },
    flute: {
      type: 'osc',
      wave: 'sine',
      dur: 2.6,
      gain: 0.06,
      attack: 0.35,
      vibrato: { rate: 5, depth: 4 },
      filter: { type: 'lowpass', freq: 2200 },
      reverb: 0.6,
    },
  },
};
