import { describe, expect, it, vi } from 'vitest';
import { MemoryStorage, SaveManager } from '../src/engine/storage/SaveManager.js';
import { Pool } from '../src/engine/core/Pool.js';
import { EventBus } from '../src/engine/core/EventBus.js';
import { deepMerge } from '../src/engine/core/deepMerge.js';
import { DifficultyCurve } from '../src/engine/obstacles/DifficultyCurve.js';

const defaults = { stats: { best: 0, coins: 0 }, settings: { music: 0.5 } };
const make = (storage, extra = {}) => new SaveManager({ key: 'k', version: 2, defaults, storage, ...extra });

describe('SaveManager', () => {
  it('returns defaults when empty and round-trips data', () => {
    const storage = new MemoryStorage();
    const a = make(storage);
    expect(a.load()).toEqual(defaults);
    a.update((d) => (d.stats.best = 42));
    const b = make(storage);
    expect(b.load().stats.best).toBe(42);
    expect(JSON.parse(storage.getItem('k')).version).toBe(2);
  });

  it('fills fields added after the save was written', () => {
    const storage = new MemoryStorage();
    storage.setItem('k', JSON.stringify({ version: 2, data: { stats: { best: 7 } } }));
    const d = make(storage).load();
    expect(d).toEqual({ stats: { best: 7, coins: 0 }, settings: { music: 0.5 } });
  });

  it('runs migrations in order', () => {
    const storage = new MemoryStorage();
    storage.setItem('k', JSON.stringify({ version: 1, data: { highScore: 99 } }));
    const migrations = { 1: (d) => ({ stats: { best: d.highScore } }) };
    expect(make(storage, { migrations }).load().stats.best).toBe(99);
  });

  it('recovers from corrupted JSON and keeps a backup', () => {
    const storage = new MemoryStorage();
    storage.setItem('k', 'not json{');
    const onError = vi.fn();
    expect(make(storage, { onError }).load()).toEqual(defaults);
    expect(storage.getItem('k.corrupt')).toBe('not json{');
    expect(onError).toHaveBeenCalled();
  });

  it('backs up saves from a newer version before using them', () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ version: 9, data: { stats: { best: 5 } } });
    storage.setItem('k', raw);
    make(storage, { onError: () => {} }).load();
    expect(storage.getItem('k.v9')).toBe(raw);
  });

  it('keeps working in memory when storage throws', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem() {} };
    const m = make(broken, { onError: () => {} });
    expect(m.load()).toEqual(defaults);
    expect(m.persistent).toBe(false);
    expect(m.update((d) => (d.stats.best = 3))).toBe(true);
  });

  it('reports failed writes (quota) without throwing', () => {
    const storage = new MemoryStorage();
    const m = make(storage, { onError: () => {} });
    m.load();
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    expect(m.save()).toBe(false);
  });
});

describe('core utilities', () => {
  it('Pool reuses released objects and respects max', () => {
    let made = 0;
    const pool = new Pool({ factory: () => ({ id: made++ }), max: 2 });
    const a = pool.obtain();
    const b = pool.obtain();
    expect(pool.obtain()).toBeNull();
    pool.release(a);
    expect(pool.obtain()).toBe(a);
    expect(made).toBe(2);
    expect(pool.release({})).toBe(false);
    pool.releaseAll();
    expect(pool.activeCount).toBe(0);
    expect(b).toBeDefined();
  });

  it('EventBus unsubscribe and once', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const off = bus.on('x', fn);
    bus.once('x', fn);
    bus.emit('x', 1);
    bus.emit('x', 2);
    off();
    bus.emit('x', 3);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(bus.listenerCount('x')).toBe(0);
  });

  it('deepMerge does not mutate inputs and replaces arrays', () => {
    const base = { a: { b: 1, c: [1, 2] } };
    const out = deepMerge(base, { a: { c: [3] } });
    expect(out).toEqual({ a: { b: 1, c: [3] } });
    expect(base.a.c).toEqual([1, 2]);
  });

  it('DifficultyCurve ramps, then creeps with overtime up to a limit', () => {
    const c = new DifficultyCurve({ v: { from: 100, to: 200, startAt: 10, length: 10, ease: 'linear', overtime: 5, limit: 230 } });
    expect(c.evaluate(0).v).toBe(100);
    expect(c.evaluate(15).v).toBe(150);
    expect(c.evaluate(20).v).toBe(200);
    expect(c.evaluate(24).v).toBe(220);
    expect(c.evaluate(1000).v).toBe(230);
  });
});
