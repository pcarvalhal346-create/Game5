import type { RunStats } from '../systems/ScoreManager';
import { ACHIEVEMENTS, type AchievementDef, SKINS, TRAILS, WAVES } from './catalog';
import { type DailyChallenge, dailyChallenge, dailyProgress, todayKey } from './DailyChallenge';
import type { SaveManager } from './SaveManager';

export type ShopCategory = 'skins' | 'waves' | 'trails';

export interface RunResult {
  newBest: boolean;
  previousBest: number;
  crystalsEarned: number;
  achievements: AchievementDef[];
  dailyCompleted: boolean;
  dailyReward: number;
  newBiomes: number[];
}

/**
 * Meta-progression: currency, unlocks, cosmetics, achievements, daily
 * challenges and lifetime stats. Purely cosmetic: nothing bought affects
 * gameplay, so scores stay comparable.
 */
export class ProgressionManager {
  constructor(private saves: SaveManager) {}

  get data() {
    return this.saves.data;
  }

  get daily(): DailyChallenge {
    return dailyChallenge(todayKey());
  }

  dailyState(): { best: number; completed: boolean } {
    const d = this.data.daily;
    if (d.date !== todayKey()) return { best: 0, completed: false };
    return { best: d.best, completed: d.completed };
  }

  isBiomeUnlocked(i: number): boolean {
    return (this.data.unlockedBiomes & (1 << i)) !== 0;
  }

  /** Called when a biome is reached during a run (unlocks it as a starting biome). */
  reachBiome(i: number): boolean {
    if (this.isBiomeUnlocked(i)) return false;
    this.data.unlockedBiomes |= 1 << i;
    this.saves.save();
    return true;
  }

  owns(cat: ShopCategory, id: string): boolean {
    return this.data.owned[cat].includes(id);
  }

  canAfford(cost: number): boolean {
    return this.data.crystals >= cost;
  }

  buy(cat: ShopCategory, id: string): boolean {
    const item = this.item(cat, id);
    if (!item || this.owns(cat, id)) return false;
    if (!this.canAfford(item.cost)) return false;
    this.data.crystals -= item.cost;
    this.data.owned[cat].push(id);
    this.saves.save();
    return true;
  }

  /** Grants an item without cost (achievement / mock premium purchase). */
  grant(cat: ShopCategory, id: string): void {
    if (!this.owns(cat, id)) this.data.owned[cat].push(id);
    this.saves.save();
  }

  equip(cat: ShopCategory, id: string): boolean {
    if (!this.owns(cat, id)) return false;
    if (cat === 'skins') this.data.equipped.skin = id;
    else if (cat === 'waves') this.data.equipped.wave = id;
    else this.data.equipped.trail = id;
    this.saves.save();
    return true;
  }

  equipBiome(i: number): boolean {
    if (!this.isBiomeUnlocked(i)) return false;
    this.data.equipped.biome = i;
    this.saves.save();
    return true;
  }

  item(cat: ShopCategory, id: string) {
    const list = cat === 'skins' ? SKINS : cat === 'waves' ? WAVES : TRAILS;
    return (list as Array<{ id: string; cost: number }>).find((i) => i.id === id);
  }

  get skin() {
    return SKINS.find((s) => s.id === this.data.equipped.skin) ?? SKINS[0];
  }

  get wave() {
    return WAVES.find((w) => w.id === this.data.equipped.wave) ?? WAVES[0];
  }

  get trail() {
    return TRAILS.find((t) => t.id === this.data.equipped.trail) ?? TRAILS[0];
  }

  addCrystals(n: number): void {
    this.data.crystals += n;
    this.saves.save();
  }

  /** Commits a finished run. */
  endRun(run: RunStats, crystalMultiplier = 1): RunResult {
    const d = this.data;
    const s = d.stats;
    const previousBest = d.best;
    const newBest = !run.daily && run.score > d.best;
    if (newBest) d.best = run.score;
    const crystalsEarned = run.crystals * crystalMultiplier;
    d.crystals += crystalsEarned;
    s.runs++;
    s.totalScore += run.score;
    s.gates += run.gates;
    s.crystals += crystalsEarned;
    s.nearMisses += run.nearMisses;
    s.perfects += run.perfects;
    s.bestChain = Math.max(s.bestChain, run.bestChain);
    s.bestMultiplier = Math.max(s.bestMultiplier, run.bestMultiplier);
    s.playTime += run.time;
    s.superEchoes += run.superEchoes;
    s.echoes += run.echoes;

    // Daily challenge
    let dailyCompleted = false;
    let dailyReward = 0;
    if (run.daily) {
      const today = todayKey();
      if (d.daily.date !== today) d.daily = { date: today, best: 0, completed: false };
      d.daily.best = Math.max(d.daily.best, run.score);
      const ch = this.daily;
      if (!d.daily.completed && dailyProgress(ch, run) >= ch.target) {
        d.daily.completed = true;
        dailyCompleted = true;
        dailyReward = ch.reward;
        d.crystals += dailyReward;
        s.dailyCompleted++;
      }
    }

    // Biomes are unlocked live during the run (see reachBiome).
    const newBiomes: number[] = [];

    const achievements = this.checkAchievements(run);
    this.saves.save();
    return { newBest, previousBest, crystalsEarned, achievements, dailyCompleted, dailyReward, newBiomes };
  }

  checkAchievements(run: RunStats): AchievementDef[] {
    const d = this.data;
    const unlocked: AchievementDef[] = [];
    const ctx = {
      run,
      totals: {
        runs: d.stats.runs,
        crystals: d.stats.crystals,
        nearMisses: d.stats.nearMisses,
        gates: d.stats.gates,
        superEchoes: d.stats.superEchoes,
        dailyCompleted: d.stats.dailyCompleted,
      },
      unlockedBiomes: d.unlockedBiomes,
    };
    for (const a of ACHIEVEMENTS) {
      if (d.achievements[a.id]) continue;
      if (a.check(ctx)) {
        d.achievements[a.id] = Date.now();
        d.crystals += a.reward;
        unlocked.push(a);
        const skin = SKINS.find((s) => s.achievement === a.id);
        if (skin && !d.owned.skins.includes(skin.id)) d.owned.skins.push(skin.id);
      }
    }
    return unlocked;
  }
}
