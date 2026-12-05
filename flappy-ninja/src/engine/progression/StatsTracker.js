/**
 * Folds a finished run into persistent lifetime statistics. Pure function so
 * it can be tested and reused by any game built on the engine.
 *
 * @param {object} stats persistent stats object (mutated)
 * @param {{score:number, coins:number, nearMisses:number, gates:number, bestCombo:number, durationMs:number, kills?:number, abilitiesUsed?:number}} run
 * @returns {{ newBest:boolean, previousBest:number }}
 */
export function applyRunToStats(stats, run) {
  const previousBest = stats.bestScore ?? 0;
  const newBest = run.score > previousBest;
  stats.runs = (stats.runs ?? 0) + 1;
  stats.totalScore = (stats.totalScore ?? 0) + run.score;
  stats.bestScore = Math.max(previousBest, run.score);
  stats.coins = (stats.coins ?? 0) + run.coins; // spendable wallet
  stats.lifetimeCoins = (stats.lifetimeCoins ?? 0) + run.coins;
  stats.nearMisses = (stats.nearMisses ?? 0) + run.nearMisses;
  stats.gatesPassed = (stats.gatesPassed ?? 0) + run.gates;
  stats.bestGates = Math.max(stats.bestGates ?? 0, run.gates);
  stats.bestCombo = Math.max(stats.bestCombo ?? 0, run.bestCombo);
  stats.playTimeMs = (stats.playTimeMs ?? 0) + Math.max(0, run.durationMs);
  if (run.kills !== undefined) stats.enemiesDefeated = (stats.enemiesDefeated ?? 0) + run.kills;
  if (run.abilitiesUsed !== undefined) stats.abilitiesUsed = (stats.abilitiesUsed ?? 0) + run.abilitiesUsed;
  return { newBest, previousBest };
}
