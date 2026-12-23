import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/config/tuning';
import { TRACKS } from '../src/track/layout';
import { newHit, TrackPath } from '../src/track/TrackPath';
import { Vehicle } from '../src/vehicle/Vehicle';
import { RaceManager } from '../src/race/RaceManager';

const path = new TrackPath();
const dt = TUNING.loop.step;
/** Longest straight-ish stretch to test acceleration without steering. */
function run(car: Vehicle, seconds: number, each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) { each?.(t); car.step(dt); }
}

describe.each(Object.values(TRACKS).map((d) => [d.name, new TrackPath(d)] as const))('track %s', (_n, path) => {
  it('is a closed lap of about 3 km with even arc-length samples', () => {
    expect(path.length).toBeGreaterThan(2850);
    expect(path.length).toBeLessThan(3200);
    for (let i = 0; i < path.n; i++) {
      const j = (i + 1) % path.n;
      const d = Math.hypot(path.x[j] - path.x[i], path.z[j] - path.z[i]);
      expect(Math.abs(d - path.ds)).toBeLessThan(0.06);
    }
  });
  it('never folds its barriers over the inside of a corner', () => {
    for (let i = 0; i < path.n; i++) {
      const k = path.curvature[i];
      expect(Math.abs(k) * (k > 0 ? path.wallR[i] : path.wallL[i])).toBeLessThan(0.6);
    }
  });
  it('keeps different parts of the lap well apart', () => {
    for (let i = 0; i < path.n; i += 5) for (let j = i + 100; j < path.n; j += 5) {
      if (path.n - (j - i) < 100) continue;
      expect(Math.hypot(path.x[i] - path.x[j], path.z[i] - path.z[j])).toBeGreaterThan(70);
    }
  });
  it('round-trips position -> track coordinates', () => {
    const h = newHit(), p = { x: 0, y: 0, z: 0 };
    for (let s = 1; s < path.length; s += 37) for (const lat of [-7, 0, 6]) {
      path.pointAt(s, lat, p);
      path.query(p.x, p.z, -1, h);
      expect(Math.abs(h.lat - lat)).toBeLessThan(0.1);
      expect(Math.abs(h.s - s)).toBeLessThan(0.5);
      expect(Math.abs(h.y - p.y)).toBeLessThan(0.05);
    }
  });
});

describe('vehicle', () => {
  /** A straight, flat road, so the car can be measured on its own. */
  const flat = Object.create(path) as TrackPath;
  flat.query = (x, z, _h, out) => Object.assign(out, { index: 0, s: 0, lat: 0, x, y: 0, z, heading: 0, wallL: 1e9, wallR: 1e9, surface: 'asphalt' });
  const fresh = () => { const c = new Vehicle(flat); c.place(0, 0); c.x = c.z = c.y = c.heading = 0; c.savePrevious(); return c; };

  it('accelerates progressively to roughly 250 km/h', () => {
    const c = fresh();
    c.controls.throttle = 1;
    let t100 = 0;
    run(c, 40, (t) => { if (!t100 && c.kmh > 100) t100 = t; });
    expect(t100).toBeGreaterThan(2.5);
    expect(t100).toBeLessThan(5);
    expect(c.kmh).toBeGreaterThan(242);
    expect(c.kmh).toBeLessThan(256);
    expect(c.gear).toBe(6);
  });
  it('brakes to a stop, then reverses', () => {
    const c = fresh();
    c.controls.throttle = 1; run(c, 8);
    c.controls.throttle = 0; c.controls.brake = 1; run(c, 5);
    expect(c.gear).toBe(-1);
    expect(c.forward).toBeLessThan(-3);
    run(c, 10);
    expect(c.forward).toBeGreaterThan(-13);
  });
  it('turns the way it is steered, and wider at speed', () => {
    const yaw = (secs: number) => { const c = fresh(); c.controls.throttle = 1; run(c, secs); c.controls.steer = 1; run(c, 0.6); return c.yawRate; };
    expect(yaw(1.2)).toBeGreaterThan(yaw(14));
    expect(yaw(14)).toBeGreaterThan(0.1);
  });
  it('holds a drift, and counter-steering or lifting closes it without a spin', () => {
    for (const dir of [-1, 1]) {
      const c = fresh();
      c.controls.throttle = 1; run(c, 6);
      const entry = c.speed;
      c.controls.steer = dir; c.controls.handbrake = true; run(c, 0.35);
      c.controls.handbrake = false;
      let max = 0;
      run(c, 2, () => { max = Math.max(max, Math.abs(c.slip)); });
      expect(c.drifting).toBe(true);
      expect(c.slip * dir).toBeGreaterThan(0.35);
      expect(max).toBeLessThan(0.95);
      expect(c.speed).toBeGreaterThan(entry * 0.7);
      c.controls.steer = -dir; run(c, 0.9);
      expect(c.drifting).toBe(false);
      c.controls.steer = 0; run(c, 1.2);
      expect(Math.abs(c.slip)).toBeLessThan(0.05);
      expect(Math.abs(c.yawRate)).toBeLessThan(0.05);
    }
  });
  it('stays inside the barriers whatever the driver does', () => {
    const c = new Vehicle(path);
    for (let k = 0; k < 24; k++) {
      c.place((k / 24) * path.length, 0);
      c.controls.throttle = 1; c.controls.steer = k % 2 ? 0.35 : -0.35; c.controls.handbrake = k % 5 === 0;
      run(c, 12, () => {
        const w = c.hit.lat < 0 ? c.hit.wallL : c.hit.wallR;
        if (Math.abs(c.hit.lat) > w - 0.6 || !Number.isFinite(c.x)) throw new Error(`escaped at s=${c.hit.s} lat=${c.hit.lat}`);
      });
    }
  });
});

describe('race', () => {
  it('four drivers finish three clean laps', () => {
    const r = new RaceManager(path);
    r.entrants[0].human = false; // let the AI take the player's car
    let laps = 0, offroad = 0, resets = 0, air = 0, hits = 0, frames = 0;
    let top = 0;
    const respawn = r.respawn.bind(r);
    r.respawn = (c) => { resets++; respawn(c); };
    r.events.onLap = () => laps++;
    const counts: number[] = [];
    r.events.onCount = (n) => counts.push(n);
    r.start();
    while (r.entrants.some((e) => !e.finishTime) && r.time < 400) {
      r.step(dt);
      for (const e of r.entrants) {
        frames++;
        top = Math.max(top, e.car.kmh);
        if (e.car.hit.surface === 'grass' || e.car.hit.surface === 'gravel') offroad++;
        if (e.car.airborne) air++;
        if (e.car.impact > 4) hits++;
        e.car.impact = 0;
      }
    }
    const info = { laps: r.entrants.map((e) => [e.finishTime, e.bestLap]), top, offroad: offroad / frames, air: air / frames, resets, hits };
    expect(info, JSON.stringify(info)).toBeTruthy();
    if (process.env.INFO) throw new Error(JSON.stringify(info));
    expect(counts).toEqual([3, 2, 1, 0]);
    expect(laps).toBe(12);
    expect(resets - r.takedowns).toBe(0); // a wrecked rival rejoins; nobody may get stuck
    expect(offroad / frames).toBeLessThan(0.03);
    expect(r.ranking.map((e) => e.place)).toEqual([1, 2, 3, 4]);
    for (const e of r.entrants) { expect(e.bestLap).toBeGreaterThan(45); expect(e.bestLap).toBeLessThan(95); }
  });
  it('does not count a lap when reversing over the line', () => {
    const r = new RaceManager(path);
    r.start();
    r.phase = 'racing';
    const c = r.player.car;
    for (let i = 0; i < 400; i++) { c.place(path.length - 0.05 * i, 0); r.step(dt); }
    for (let i = 0; i < 800; i++) { c.place(path.length - 20 + 0.05 * i, 0); r.step(dt); }
    expect(r.player.lap).toBe(0);
  });
});
