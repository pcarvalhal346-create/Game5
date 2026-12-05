import { SCORING } from '../core/Config';

export interface RunStats {
  score: number;
  gates: number;
  crystals: number;
  nearMisses: number;
  perfects: number;
  bestChain: number;
  bestMultiplier: number;
  superEchoes: number;
  echoes: number;
  time: number;
  biomesReached: number;
  maxBiome: number;
  continued: boolean;
  daily: boolean;
}

export function emptyRunStats(): RunStats {
  return {
    score: 0,
    gates: 0,
    crystals: 0,
    nearMisses: 0,
    perfects: 0,
    bestChain: 0,
    bestMultiplier: 1,
    superEchoes: 0,
    echoes: 0,
    time: 0,
    biomesReached: 1,
    maxBiome: 0,
    continued: false,
    daily: false,
  };
}

/** Tracks the score of the current run. */
export class ScoreManager {
  stats: RunStats = emptyRunStats();
  best = 0;

  reset(best: number, daily: boolean): void {
    this.stats = emptyRunStats();
    this.stats.daily = daily;
    this.best = best;
  }

  addGate(multiplier: number): number {
    this.stats.gates++;
    const pts = multiplier;
    this.stats.score += pts;
    return pts;
  }

  addNearMiss(multiplier: number): number {
    this.stats.nearMisses++;
    const pts = SCORING.nearMissBonus * multiplier;
    this.stats.score += pts;
    return pts;
  }

  addPerfect(): void {
    this.stats.perfects++;
  }

  addCrystal(n = 1): void {
    this.stats.crystals += n;
  }

  get isNewBest(): boolean {
    return this.stats.score > this.best;
  }
}
