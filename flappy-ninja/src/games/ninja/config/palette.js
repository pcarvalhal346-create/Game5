/** Flappy Ninja art direction: dark navy night, crimson accents, golden moonlight. */
export const PALETTE = Object.freeze({
  navy900: '#05070f',
  navy800: '#0a0f22',
  navy700: '#111a36',
  navy600: '#1a2550',
  navy500: '#26346a',
  ink: '#07080d',
  crimson: '#d3283f',
  crimsonDark: '#8e1426',
  crimsonGlow: '#ff4a5e',
  gold: '#f3c86b',
  goldPale: '#ffe7ad',
  goldDeep: '#c58b2e',
  moon: '#f8e3a6',
  bambooDark: '#0f2a26',
  bamboo: '#1d4a3c',
  bambooLight: '#3c7a5c',
  sakura: '#f7b6c8',
  white: '#f4f1ea',
  textDim: '#9aa3c7',
});

/** Same colours as 0xRRGGBB numbers for Phaser tint / fill APIs. */
export const HEX = Object.freeze(
  Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, parseInt(v.slice(1), 16)])),
);

export const FONTS = Object.freeze({
  display: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, "Noto Serif", serif',
  ui: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
});
