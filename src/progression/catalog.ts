import type { BatSkinColors } from '../models/BatModel';
import type { RunStats } from '../systems/ScoreManager';

export interface SkinDef {
  id: string;
  name: string;
  colors: BatSkinColors;
  cost: number;
  /** Cosmetic-only premium item (mock IAP). Never gives gameplay advantages. */
  premium?: boolean;
  /** Unlocked by an achievement instead of crystals. */
  achievement?: string;
}

export interface WaveDef {
  id: string;
  name: string;
  color: number;
  cost: number;
}

export type TrailStyle = 'none' | 'mist' | 'sparks' | 'stardust' | 'embers' | 'bubbles' | 'prism';

export interface TrailDef {
  id: string;
  name: string;
  style: TrailStyle;
  color: number;
  cost: number;
}

export const SKINS: SkinDef[] = [
  { id: 'nocturne', name: 'Nocturne', cost: 0, colors: { body: 0x2a2440, belly: 0x4a3f72, wing: 0x3b2f5c, glow: 0x9a6bff, iris: 0x36e0ff, ear: 0xc06bff } },
  { id: 'frost', name: 'Frostwing', cost: 60, colors: { body: 0x2c4a66, belly: 0x9fd6f0, wing: 0x35607f, glow: 0x7fe3ff, iris: 0xffffff, ear: 0xbdf3ff } },
  { id: 'ember', name: 'Ember', cost: 120, colors: { body: 0x4a1f1a, belly: 0xb4502c, wing: 0x6a2418, glow: 0xff7a2a, iris: 0xffd27a, ear: 0xff9a4a } },
  { id: 'moss', name: 'Mossling', cost: 180, colors: { body: 0x1f3a2a, belly: 0x6fbf73, wing: 0x2a4d35, glow: 0x63ffb4, iris: 0xd5ff5c, ear: 0x9effc8 } },
  { id: 'royal', name: 'Royal Night', cost: 260, colors: { body: 0x1a1a4a, belly: 0xd8b46a, wing: 0x2a1f6a, glow: 0xffd27a, iris: 0xffd27a, ear: 0xd8b46a } },
  { id: 'ghost', name: 'Phantom', cost: 360, colors: { body: 0xc9cde0, belly: 0xffffff, wing: 0x9aa0c0, glow: 0xe8f0ff, iris: 0x4f6bff, ear: 0xff9cd8 } },
  { id: 'voidling', name: 'Voidling', cost: 0, achievement: 'reach_void', colors: { body: 0x0c0818, belly: 0x2a0f40, wing: 0x1e0a33, glow: 0xff4fd8, iris: 0x4ffff0, ear: 0xff5ce6 } },
  { id: 'aurum', name: 'Aurum (Premium)', cost: 0, premium: true, colors: { body: 0x6a4a12, belly: 0xffd27a, wing: 0x8a6420, glow: 0xffe08a, iris: 0xffffff, ear: 0xffc04a } },
];

export const WAVES: WaveDef[] = [
  { id: 'cyan', name: 'Sonar Cyan', color: 0x36e0ff, cost: 0 },
  { id: 'violet', name: 'Ultraviolet', color: 0xa66bff, cost: 40 },
  { id: 'emerald', name: 'Emerald', color: 0x3dffa0, cost: 80 },
  { id: 'amber', name: 'Amber', color: 0xffb340, cost: 120 },
  { id: 'rose', name: 'Rose', color: 0xff5ca8, cost: 160 },
  { id: 'white', name: 'Moonlight', color: 0xe8f0ff, cost: 220 },
];

export const TRAILS: TrailDef[] = [
  { id: 'mist', name: 'Mist', style: 'mist', color: 0x9a6bff, cost: 0 },
  { id: 'none', name: 'None', style: 'none', color: 0x000000, cost: 0 },
  { id: 'sparks', name: 'Sparks', style: 'sparks', color: 0x7fe3ff, cost: 70 },
  { id: 'stardust', name: 'Stardust', style: 'stardust', color: 0xffe9a8, cost: 140 },
  { id: 'embers', name: 'Embers', style: 'embers', color: 0xff7a2a, cost: 200 },
  { id: 'bubbles', name: 'Bubbles', style: 'bubbles', color: 0x6fe0ff, cost: 240 },
  { id: 'prism', name: 'Prism', style: 'prism', color: 0xffffff, cost: 320 },
];

export interface AchievementContext {
  run: RunStats;
  totals: {
    runs: number;
    crystals: number;
    nearMisses: number;
    gates: number;
    superEchoes: number;
    dailyCompleted: number;
  };
  unlockedBiomes: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  reward: number;
  check: (c: AchievementContext) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_echo', name: 'First Echo', desc: 'Pass your first obstacle', reward: 10, check: (c) => c.run.gates >= 1 },
  { id: 'score_10', name: 'Finding the Way', desc: 'Score 10 in one run', reward: 15, check: (c) => c.run.score >= 10 },
  { id: 'score_25', name: 'Night Flyer', desc: 'Score 25 in one run', reward: 25, check: (c) => c.run.score >= 25 },
  { id: 'score_50', name: 'Cave Whisperer', desc: 'Score 50 in one run', reward: 50, check: (c) => c.run.score >= 50 },
  { id: 'score_100', name: 'Living Sonar', desc: 'Score 100 in one run', reward: 100, check: (c) => c.run.score >= 100 },
  { id: 'score_250', name: 'Echo Legend', desc: 'Score 250 in one run', reward: 200, check: (c) => c.run.score >= 250 },
  { id: 'near_5', name: 'Close Call', desc: '5 near misses in one run', reward: 25, check: (c) => c.run.nearMisses >= 5 },
  { id: 'near_100', name: 'Daredevil', desc: '100 near misses in total', reward: 60, check: (c) => c.totals.nearMisses >= 100 },
  { id: 'mult_3', name: 'Perfect Line', desc: 'Reach a x3 multiplier', reward: 30, check: (c) => c.run.bestMultiplier >= 3 },
  { id: 'mult_5', name: 'Flawless Flight', desc: 'Reach the x5 multiplier', reward: 80, check: (c) => c.run.bestMultiplier >= 5 },
  { id: 'combo_10', name: 'Echo Chain', desc: 'Echo combo of 10', reward: 40, check: (c) => c.run.bestChain >= 10 },
  { id: 'super', name: 'Super Echo', desc: 'Trigger a Super Echo', reward: 20, check: (c) => c.run.superEchoes >= 1 },
  { id: 'crystals_100', name: 'Collector', desc: 'Collect 100 crystals in total', reward: 40, check: (c) => c.totals.crystals >= 100 },
  { id: 'runs_25', name: 'Persistent', desc: 'Play 25 runs', reward: 30, check: (c) => c.totals.runs >= 25 },
  { id: 'reach_crystal', name: 'Into the Abyss', desc: 'Reach the Crystal Abyss', reward: 30, check: (c) => (c.unlockedBiomes & 2) !== 0 },
  { id: 'reach_void', name: 'Beyond Sound', desc: 'Reach the Void', reward: 150, check: (c) => (c.unlockedBiomes & 64) !== 0 },
  { id: 'daily_1', name: 'Daily Ritual', desc: 'Complete a daily challenge', reward: 20, check: (c) => c.totals.dailyCompleted >= 1 },
];
