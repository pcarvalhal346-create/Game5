import { AudioEngine } from '../../engine/audio/AudioEngine.js';
import { Haptics } from '../../engine/input/Haptics.js';
import { SaveManager } from '../../engine/storage/SaveManager.js';
import { MUSIC, SOUNDS } from './config/sounds.js';
import { SAVE_DEFAULTS, SAVE_KEY, SAVE_MIGRATIONS, SAVE_VERSION } from './config/saveSchema.js';

/**
 * Game-wide services shared by all scenes (created once in main.js).
 * Scenes import `services` instead of reaching into globals.
 */
export const services = {
  /** @type {SaveManager} */ save: null,
  /** @type {AudioEngine} */ audio: null,
  haptics: Haptics,
  saveWarning: null,
};

export function initServices() {
  services.save = new SaveManager({
    key: SAVE_KEY,
    version: SAVE_VERSION,
    defaults: SAVE_DEFAULTS,
    migrations: SAVE_MIGRATIONS,
    onError: (message, error) => {
      services.saveWarning = message;
      console.warn(`[save] ${message}`, error ?? '');
    },
  });
  const data = services.save.load();
  if (!data.profile.createdAt) {
    data.profile.createdAt = Date.now();
    services.save.save();
  }
  if (!services.save.persistent) services.saveWarning = 'Storage is unavailable: progress will not be kept after closing.';

  services.audio = new AudioEngine({
    sounds: SOUNDS,
    music: MUSIC,
    volumes: { music: data.settings.musicVolume, sfx: data.settings.sfxVolume },
  });
  services.audio.attachUnlock(document);
  Haptics.enabled = data.settings.haptics;
  return services;
}

/** Convenience: current settings object (live reference). */
export const settings = () => services.save.data.settings;
