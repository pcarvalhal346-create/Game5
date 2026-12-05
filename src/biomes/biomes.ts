import type { ObstacleType } from '../systems/ObstacleTypes';

export type ParticleStyle = 'dust' | 'shards' | 'spores' | 'snow' | 'embers' | 'motes' | 'void';

/**
 * A biome is pure data: colours, particle behaviour, ambient sound and
 * obstacle preferences. Adding a new biome is just adding an entry here.
 */
export interface BiomeDef {
  id: string;
  name: string;
  subtitle: string;
  /** Rock albedo (very dark). */
  rock: number;
  /** Secondary rock tint used for veins / layers. */
  rock2: number;
  /** Faint rim colour that keeps silhouettes readable in darkness. */
  rim: number;
  /** Self-illuminated accent (crystals, fungi, lava...). */
  accent: number;
  accent2: number;
  fog: number;
  /** Background gradient colours (top / bottom). */
  skyTop: number;
  skyBottom: number;
  water: number;
  particle: number;
  particleStyle: ParticleStyle;
  /** Strength of always-on silhouettes (0..1). Fairness floor of the darkness. */
  silhouette: number;
  /** Emissive veins in rock (lava cracks, ice glow...). */
  veinGlow: number;
  /** Multipliers on obstacle type weights. */
  bias: Partial<Record<ObstacleType, number>>;
  /** Geometry variants allowed for each piece kind in this biome. */
  variants: { spike: number[]; column: number[]; boulder: number[]; crystal: number[] };
  audio: { root: number; filter: number; detune: number; drip: number };
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'hollow',
    name: 'Dark Hollow',
    subtitle: 'Where every echo begins',
    rock: 0x1a1c2a,
    rock2: 0x262338,
    rim: 0x3a6f8f,
    accent: 0x36e0ff,
    accent2: 0x8a5cff,
    fog: 0x0a1220,
    skyTop: 0x05070f,
    skyBottom: 0x0b1828,
    water: 0x0a2a3a,
    particle: 0x9ad8ff,
    particleStyle: 'dust',
    silhouette: 0.32,
    veinGlow: 0.0,
    bias: {},
    variants: { spike: [0, 1, 2], column: [0, 1], boulder: [0, 1, 2], crystal: [0, 1] },
    audio: { root: 55, filter: 420, detune: 6, drip: 1 },
  },
  {
    id: 'crystal',
    name: 'Crystal Abyss',
    subtitle: 'The walls sing back',
    rock: 0x171a33,
    rock2: 0x2a2150,
    rim: 0x5a6cff,
    accent: 0x6fb6ff,
    accent2: 0xc06bff,
    fog: 0x0e0d2a,
    skyTop: 0x070616,
    skyBottom: 0x16123a,
    water: 0x1a1850,
    particle: 0xb9a6ff,
    particleStyle: 'shards',
    silhouette: 0.34,
    veinGlow: 0.25,
    bias: { crystals: 3.5, boulder: 1.4 },
    variants: { spike: [0, 2], column: [0], boulder: [0, 2], crystal: [0, 1] },
    audio: { root: 65.4, filter: 900, detune: 9, drip: 1.4 },
  },
  {
    id: 'fungal',
    name: 'Fungal Kingdom',
    subtitle: 'Spores drift in the dark',
    rock: 0x1a1d1e,
    rock2: 0x23301f,
    rim: 0x3f8f6a,
    accent: 0x63ffb4,
    accent2: 0xd5ff5c,
    fog: 0x0a1a16,
    skyTop: 0x040a08,
    skyBottom: 0x0c2018,
    water: 0x0c2a22,
    particle: 0x9effc8,
    particleStyle: 'spores',
    silhouette: 0.33,
    veinGlow: 0.05,
    bias: { plants: 4, creatures: 1.5 },
    variants: { spike: [0, 1], column: [1], boulder: [1, 2], crystal: [1] },
    audio: { root: 49, filter: 520, detune: 4, drip: 2 },
  },
  {
    id: 'frozen',
    name: 'Frozen Depths',
    subtitle: 'Silence, sharpened',
    rock: 0x1b2433,
    rock2: 0x2c3e56,
    rim: 0x8fd3ff,
    accent: 0xbdf3ff,
    accent2: 0x7fb8ff,
    fog: 0x0f1d2c,
    skyTop: 0x060b14,
    skyBottom: 0x142a40,
    water: 0x1e4660,
    particle: 0xe8f8ff,
    particleStyle: 'snow',
    silhouette: 0.36,
    veinGlow: 0.18,
    bias: { spikes: 2.5, crystals: 2 },
    variants: { spike: [3], column: [0], boulder: [2], crystal: [0, 1] },
    audio: { root: 73.4, filter: 1300, detune: 3, drip: 0.6 },
  },
  {
    id: 'infernal',
    name: 'Infernal Core',
    subtitle: 'The mountain breathes fire',
    rock: 0x1d1414,
    rock2: 0x2e1a14,
    rim: 0xff6a3a,
    accent: 0xff7a2a,
    accent2: 0xffc04a,
    fog: 0x1e0a08,
    skyTop: 0x0d0403,
    skyBottom: 0x2a0d06,
    water: 0x6a1a05,
    particle: 0xffa060,
    particleStyle: 'embers',
    silhouette: 0.34,
    veinGlow: 0.85,
    bias: { boulder: 2, column: 2, moving: 1.5 },
    variants: { spike: [1, 2], column: [0, 1], boulder: [0, 1], crystal: [0] },
    audio: { root: 41.2, filter: 360, detune: 12, drip: 0.2 },
  },
  {
    id: 'ruins',
    name: 'Ancient Ruins',
    subtitle: 'They listened here once',
    rock: 0x1f1d1a,
    rock2: 0x34302a,
    rim: 0xd8b46a,
    accent: 0xffd27a,
    accent2: 0x5ce1c8,
    fog: 0x16130e,
    skyTop: 0x080705,
    skyBottom: 0x1f1a12,
    water: 0x1a2a26,
    particle: 0xffe3a8,
    particleStyle: 'motes',
    silhouette: 0.34,
    veinGlow: 0.14,
    bias: { column: 4, passage: 1.6 },
    variants: { spike: [0, 1], column: [2], boulder: [0, 1], crystal: [0] },
    audio: { root: 58.3, filter: 650, detune: 5, drip: 1 },
  },
  {
    id: 'void',
    name: 'Void',
    subtitle: 'Beyond sound',
    rock: 0x120f1e,
    rock2: 0x1e1438,
    rim: 0xff4fd8,
    accent: 0xff5ce6,
    accent2: 0x4ffff0,
    fog: 0x0c0618,
    skyTop: 0x020106,
    skyBottom: 0x150828,
    water: 0x200a40,
    particle: 0xff9cf0,
    particleStyle: 'void',
    silhouette: 0.38,
    veinGlow: 0.6,
    bias: { creatures: 2.5, boulder: 2, moving: 1.6 },
    variants: { spike: [2], column: [2], boulder: [3], crystal: [0, 1] },
    audio: { root: 36.7, filter: 1600, detune: 18, drip: 0.3 },
  },
];

export function biomeAt(startBiome: number, gateIndex: number, length: number): number {
  return (startBiome + Math.floor(Math.max(0, gateIndex) / length)) % BIOMES.length;
}
