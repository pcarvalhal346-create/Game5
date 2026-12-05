import type { QualitySetting } from '../systems/PerformanceManager';

export interface Settings {
  music: boolean;
  sfx: boolean;
  vibration: boolean;
  reducedEffects: boolean;
  quality: QualitySetting;
  showFps: boolean;
}

export interface SaveData {
  version: number;
  best: number;
  crystals: number;
  stats: {
    runs: number;
    totalScore: number;
    gates: number;
    crystals: number;
    nearMisses: number;
    perfects: number;
    bestChain: number;
    bestMultiplier: number;
    playTime: number;
    superEchoes: number;
    echoes: number;
    dailyCompleted: number;
  };
  owned: { skins: string[]; waves: string[]; trails: string[] };
  equipped: { skin: string; wave: string; trail: string; biome: number };
  unlockedBiomes: number;
  achievements: Record<string, number>;
  settings: Settings;
  daily: { date: string; best: number; completed: boolean };
  ads: { removed: boolean; runsSinceInterstitial: number; lastInterstitial: number };
  premium: string[];
}

export const SAVE_VERSION = 1;
const KEY = 'echobat.save.v1';

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    best: 0,
    crystals: 0,
    stats: {
      runs: 0,
      totalScore: 0,
      gates: 0,
      crystals: 0,
      nearMisses: 0,
      perfects: 0,
      bestChain: 0,
      bestMultiplier: 1,
      playTime: 0,
      superEchoes: 0,
      echoes: 0,
      dailyCompleted: 0,
    },
    owned: { skins: ['nocturne'], waves: ['cyan'], trails: ['mist', 'none'] },
    equipped: { skin: 'nocturne', wave: 'cyan', trail: 'mist', biome: 0 },
    unlockedBiomes: 1,
    achievements: {},
    settings: { music: true, sfx: true, vibration: true, reducedEffects: false, quality: 'auto', showFps: false },
    daily: { date: '', best: 0, completed: false },
    ads: { removed: false, runsSinceInterstitial: 0, lastInterstitial: 0 },
    premium: [],
  };
}

/** Recursively fills missing keys from defaults (forward-compatible saves). */
function merge<T>(base: T, data: unknown): T {
  if (data === null || typeof data !== 'object' || Array.isArray(base)) {
    return (data !== undefined && typeof data === typeof base ? data : base) as T;
  }
  const out = { ...(base as object) } as Record<string, unknown>;
  const src = data as Record<string, unknown>;
  for (const k of Object.keys(src)) {
    const bv = (base as Record<string, unknown>)[k];
    out[k] = bv === undefined ? src[k] : merge(bv, src[k]);
  }
  return out as T;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Versioned local persistence. Corrupted / missing data falls back to defaults. */
export class SaveManager {
  data: SaveData;

  constructor(private storage: StorageLike | null = SaveManager.defaultStorage()) {
    this.data = this.load();
  }

  static defaultStorage(): StorageLike | null {
    try {
      const s = window.localStorage;
      const probe = '__echobat_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch {
      return null;
    }
  }

  load(): SaveData {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return defaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const merged = merge(defaultSave(), parsed);
      merged.version = SAVE_VERSION;
      return merged;
    } catch {
      return defaultSave();
    }
  }

  save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or unavailable: progress stays in memory */
    }
  }

  reset(): void {
    const settings = this.data.settings;
    this.data = defaultSave();
    this.data.settings = settings;
    this.save();
  }
}
