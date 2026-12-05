import { describe, expect, it } from 'vitest';
import { AdManager, type AdProvider } from '../src/ads/AdManager';
import { dailyChallenge, dailyProgress } from '../src/progression/DailyChallenge';
import { ProgressionManager } from '../src/progression/ProgressionManager';
import { SaveManager, type StorageLike, defaultSave } from '../src/progression/SaveManager';
import { emptyRunStats } from '../src/systems/ScoreManager';

class MemoryStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

describe('SaveManager', () => {
  it('returns defaults with empty or corrupted storage', () => {
    const s = new MemoryStorage();
    expect(new SaveManager(s).data).toEqual(defaultSave());
    s.setItem('echobat.save.v1', '{not json');
    expect(new SaveManager(s).data).toEqual(defaultSave());
  });

  it('persists and merges partial / older saves with new defaults', () => {
    const s = new MemoryStorage();
    s.setItem('echobat.save.v1', JSON.stringify({ best: 42, settings: { music: false } }));
    const m = new SaveManager(s);
    expect(m.data.best).toBe(42);
    expect(m.data.settings.music).toBe(false);
    expect(m.data.settings.sfx).toBe(true);
    expect(m.data.owned.skins).toContain('nocturne');
    m.data.crystals = 7;
    m.save();
    expect(new SaveManager(s).data.crystals).toBe(7);
  });

  it('keeps settings when resetting progress', () => {
    const m = new SaveManager(new MemoryStorage());
    m.data.best = 99;
    m.data.settings.vibration = false;
    m.reset();
    expect(m.data.best).toBe(0);
    expect(m.data.settings.vibration).toBe(false);
  });
});

describe('ProgressionManager', () => {
  const setup = () => new ProgressionManager(new SaveManager(new MemoryStorage()));

  it('records best score, crystals and lifetime stats', () => {
    const p = setup();
    const run = emptyRunStats();
    run.score = 12;
    run.gates = 12;
    run.crystals = 3;
    const r = p.endRun(run);
    expect(r.newBest).toBe(true);
    expect(p.data.best).toBe(12);
    expect(p.data.stats.runs).toBe(1);
    // 3 crystals + achievement rewards (first echo + score 10)
    expect(p.data.crystals).toBe(3 + 10 + 15);
    expect(r.achievements.map((a) => a.id)).toEqual(['first_echo', 'score_10']);
    // Achievements are granted only once.
    expect(p.endRun(run).achievements).toEqual([]);
  });

  it('doubles crystals with the reward multiplier', () => {
    const p = setup();
    const run = emptyRunStats();
    run.crystals = 5;
    expect(p.endRun(run, 2).crystalsEarned).toBe(10);
  });

  it('buys and equips cosmetics only when affordable', () => {
    const p = setup();
    expect(p.buy('skins', 'frost')).toBe(false);
    p.addCrystals(100);
    expect(p.buy('skins', 'frost')).toBe(true);
    expect(p.data.crystals).toBe(40);
    expect(p.equip('skins', 'frost')).toBe(true);
    expect(p.skin.id).toBe('frost');
    expect(p.buy('skins', 'frost')).toBe(false);
    expect(p.equip('waves', 'rose')).toBe(false);
  });

  it('unlocks biomes when they are reached', () => {
    const p = setup();
    expect(p.isBiomeUnlocked(0)).toBe(true);
    expect(p.isBiomeUnlocked(3)).toBe(false);
    expect(p.equipBiome(3)).toBe(false);
    expect(p.reachBiome(3)).toBe(true);
    expect(p.reachBiome(3)).toBe(false);
    expect(p.equipBiome(3)).toBe(true);
  });

  it('daily runs do not overwrite the personal best', () => {
    const p = setup();
    const run = emptyRunStats();
    run.score = 50;
    run.daily = true;
    p.endRun(run);
    expect(p.data.best).toBe(0);
    expect(p.data.daily.best).toBe(50);
  });
});

describe('daily challenge', () => {
  it('is deterministic per date and differs between dates', () => {
    expect(dailyChallenge('2026-12-05')).toEqual(dailyChallenge('2026-12-05'));
    const seeds = new Set(['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => dailyChallenge(d).seed));
    expect(seeds.size).toBe(3);
  });

  it('measures progress for its goal', () => {
    const c = dailyChallenge('2026-12-05');
    const run = emptyRunStats();
    run.score = 999;
    run.crystals = 999;
    run.nearMisses = 999;
    run.perfects = 999;
    run.bestMultiplier = 5;
    expect(dailyProgress(c, run)).toBeGreaterThanOrEqual(c.target);
  });
});

describe('AdManager policy', () => {
  const provider: AdProvider = {
    name: 'test',
    init: async () => {},
    isRewardedReady: () => true,
    showRewarded: async () => true,
    showInterstitial: async () => {},
  };

  it('never shows interstitials to new players or every run', () => {
    const state = { removed: false, runsSinceInterstitial: 0, lastInterstitial: 0 };
    let runs = 0;
    const ads = new AdManager(provider, state, () => runs, () => {});
    let shown = 0;
    const now = 10_000_000;
    for (runs = 1; runs <= 30; runs++) {
      if (ads.shouldShowInterstitial(now + runs * 30_000)) {
        shown++;
        state.runsSinceInterstitial = 0;
        state.lastInterstitial = now + runs * 30_000;
      }
    }
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(5);
  });

  it('respects "remove ads"', () => {
    const state = { removed: true, runsSinceInterstitial: 100, lastInterstitial: 0 };
    const ads = new AdManager(provider, state, () => 100, () => {});
    expect(ads.shouldShowInterstitial()).toBe(false);
  });
});
