import { deepFreeze } from '../../../engine/core/deepMerge.js';

/**
 * Shadow energy and ninja arts (Phase 2). All balance numbers live here.
 *
 * Energy is earned by playing well (gates, near misses, coins, kills) plus a
 * slow trickle, and spent on the ONE equipped art (the optional ability button).
 * The auto-shuriken is free and always on, so the core game stays one-touch.
 */
export const ABILITIES = deepFreeze({
  energy: {
    max: 100,
    start: 25,
    regenPerSecond: 1.5,
    gain: { gate: 5, nearMiss: 8, coin: 2 }, // kills give the enemy's own `energy`
  },

  /** Automatic shuriken: no cost, no button. */
  shuriken: {
    interval: 0.8, // s between throws (halved effectively while the clone also throws)
    speed: 1150,
    damage: 1,
    radius: 16,
    range: 620,
    spin: 22,
    firstDelay: 0.6,
  },

  /** Equippable arts, in selector order. `cost` is energy, times in seconds. */
  list: [
    {
      id: 'dash',
      name: 'SHADOW DASH',
      blurb: 'Phase through foes, traps and blades',
      icon: 'art-dash',
      cost: 30,
      cooldown: 3.5,
      duration: 0.55,
      exclusive: true,
      damage: 5,
      hitRadius: 70,
      glide: 0.15, // gravity scale while dashing
      grace: 0.25, // extra intangibility after the dash ends
    },
    {
      id: 'slash',
      name: 'KATANA SLASH',
      blurb: 'Circular cut: foes, blades and traps',
      icon: 'art-slash',
      cost: 25,
      cooldown: 2.5,
      duration: 0,
      damage: 3,
      radius: 210,
    },
    {
      id: 'clone',
      name: 'SHADOW CLONE',
      blurb: 'A twin that throws and takes a hit',
      icon: 'art-clone',
      cost: 45,
      cooldown: 9,
      duration: 7,
      exclusive: true,
      offsetX: -70,
      followDelay: 0.16, // s of position history the clone trails by
      fireInterval: 0.8,
    },
    {
      id: 'slow',
      name: 'SLOW TIME',
      blurb: 'The world slows; you do not',
      icon: 'art-slow',
      cost: 50,
      cooldown: 12,
      duration: 4,
      worldScale: 0.45, // time scale for scroll, enemies and their attacks
      ease: 0.25, // s to blend in/out
    },
  ],
});

export const ABILITY_BY_ID = Object.fromEntries(ABILITIES.list.map((a) => [a.id, a]));
