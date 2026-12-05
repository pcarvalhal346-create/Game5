import { deepMerge } from '../core/deepMerge.js';

/** Returns window.localStorage when usable, otherwise null (private mode, sandboxed iframes, SSR). */
export function getBrowserStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probe = '__flappy_engine_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

/** In-memory Storage-like object used when localStorage is unavailable. */
export class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

/**
 * Versioned, fault-tolerant save storage.
 *
 * - Data is stored as JSON `{ version, savedAt, data }` under one key.
 * - Older versions are upgraded with `migrations[n]` (n -> n+1) in order.
 * - Missing fields are filled from `defaults`, so new features never crash old saves.
 * - Corrupted JSON is copied to `<key>.corrupt` and replaced by defaults.
 * - Saves from a NEWER version are not overwritten blindly: they are backed up first.
 * - Falls back to memory when storage is unavailable or full (`persistent === false`).
 */
export class SaveManager {
  /**
   * @param {object} options
   * @param {string} options.key storage key
   * @param {number} options.version current schema version (integer >= 1)
   * @param {object} options.defaults default data for the current version
   * @param {Record<number,(data:object)=>object>} [options.migrations] migrations[n] upgrades v n → n+1
   * @param {Storage|null} [options.storage] storage implementation (defaults to localStorage)
   * @param {(message:string, error?:unknown)=>void} [options.onError]
   */
  constructor({ key, version, defaults, migrations = {}, storage = getBrowserStorage(), onError = () => {} }) {
    this.key = key;
    this.version = version;
    this.defaults = defaults;
    this.migrations = migrations;
    this.onError = onError;
    this.persistent = !!storage;
    this.storage = storage ?? new MemoryStorage();
    this.data = null;
  }

  load() {
    let raw = null;
    try {
      raw = this.storage.getItem(this.key);
    } catch (error) {
      this.onError('Save storage could not be read; using memory only.', error);
      this.useMemory();
    }
    if (raw == null) {
      this.data = structuredClone(this.defaults);
      return this.data;
    }
    let envelope;
    try {
      envelope = JSON.parse(raw);
      if (!envelope || typeof envelope !== 'object' || typeof envelope.data !== 'object' || envelope.data === null) {
        throw new Error('Invalid save envelope');
      }
    } catch (error) {
      this.onError('Save data was corrupted and has been reset (a backup was kept).', error);
      this.backup('.corrupt', raw);
      this.data = structuredClone(this.defaults);
      this.save();
      return this.data;
    }

    let version = Number.isInteger(envelope.version) ? envelope.version : 1;
    let data = envelope.data;
    if (version > this.version) {
      this.onError(`Save version ${version} is newer than supported ${this.version}; a backup was kept.`);
      this.backup(`.v${version}`, raw);
      version = this.version;
    }
    try {
      while (version < this.version) {
        const migrate = this.migrations[version];
        if (migrate) data = migrate(structuredClone(data));
        version++;
      }
    } catch (error) {
      this.onError('Save migration failed; progress was reset (a backup was kept).', error);
      this.backup('.corrupt', raw);
      data = {};
    }
    this.data = deepMerge(structuredClone(this.defaults), data);
    return this.data;
  }

  /** Writes current data. Returns false (and keeps playing from memory) on failure. */
  save() {
    if (!this.data) return false;
    const payload = JSON.stringify({ version: this.version, savedAt: Date.now(), data: this.data });
    try {
      this.storage.setItem(this.key, payload);
      return true;
    } catch (error) {
      this.onError('Progress could not be saved (storage full or blocked).', error);
      return false;
    }
  }

  /** Applies `mutator(data)` then saves. */
  update(mutator) {
    if (!this.data) this.load();
    mutator(this.data);
    return this.save();
  }

  reset() {
    this.data = structuredClone(this.defaults);
    return this.save();
  }

  backup(suffix, raw) {
    try {
      this.storage.setItem(this.key + suffix, raw);
    } catch {
      /* ignore: best effort */
    }
  }

  useMemory() {
    this.persistent = false;
    this.storage = new MemoryStorage();
  }
}
