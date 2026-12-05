/**
 * Save data schema for Flappy Ninja. Increment SAVE_VERSION and add a
 * migration whenever the shape changes incompatibly; additive fields only
 * need a default here (SaveManager merges defaults into old saves).
 */
export const SAVE_KEY = 'flappy-ninja.save';
export const SAVE_VERSION = 1;

export const SAVE_DEFAULTS = {
  profile: {
    createdAt: 0,
    selectedCharacter: 'kage', // future: unlockable ninjas
    selectedEnvironment: 'bamboo',
    equippedArt: 'dash', // Phase 2: art on the ability button
  },
  stats: {
    bestScore: 0,
    runs: 0,
    totalScore: 0,
    coins: 0,
    lifetimeCoins: 0,
    nearMisses: 0,
    gatesPassed: 0,
    bestGates: 0,
    bestCombo: 0,
    playTimeMs: 0,
    enemiesDefeated: 0,
    abilitiesUsed: 0,
  },
  settings: {
    musicVolume: 0.6,
    sfxVolume: 0.8,
    haptics: true,
    screenShake: true,
  },
};

/** migrations[n] upgrades data from version n to n + 1. */
export const SAVE_MIGRATIONS = {};
