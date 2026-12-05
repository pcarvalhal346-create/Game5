import { Rng, hashString } from '../core/Random';
import { type Key, t } from '../i18n/i18n';
import type { RunStats } from '../systems/ScoreManager';

export type DailyGoalKind = 'score' | 'crystals' | 'nearMisses' | 'perfects' | 'multiplier';

export interface DailyChallenge {
  date: string;
  seed: number;
  kind: DailyGoalKind;
  target: number;
  reward: number;
  description: string;
}

export function todayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Daily challenge derived only from the date: every player gets the same
 * course and the same goal, fully offline.
 */
export function dailyChallenge(date = todayKey()): DailyChallenge {
  const seed = hashString(`echobat-daily-${date}`);
  const rng = new Rng(seed);
  const kinds: DailyGoalKind[] = ['score', 'crystals', 'nearMisses', 'perfects', 'multiplier'];
  const kind = rng.pick(kinds);
  let target: number;
  switch (kind) {
    case 'score':
      target = rng.pick([15, 20, 25, 30, 40]);
      break;
    case 'crystals':
      target = rng.pick([4, 5, 6, 8]);
      break;
    case 'nearMisses':
      target = rng.pick([3, 4, 5, 6]);
      break;
    case 'perfects':
      target = rng.pick([5, 8, 10, 12]);
      break;
    default:
      target = rng.pick([2, 3]);
  }
  const description = t(`daily.${kind}` as Key, { n: target });
  return { date, seed, kind, target, reward: 40 + Math.round(target * 3), description };
}

export function dailyProgress(c: DailyChallenge, run: RunStats): number {
  switch (c.kind) {
    case 'score':
      return run.score;
    case 'crystals':
      return run.crystals;
    case 'nearMisses':
      return run.nearMisses;
    case 'perfects':
      return run.perfects;
    default:
      return run.bestMultiplier;
  }
}
