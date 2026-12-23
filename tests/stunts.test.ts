import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/config/tuning';
import { RaceManager } from '../src/race/RaceManager';
import { TRACKS } from '../src/track/layout';
import { TrackPath } from '../src/track/TrackPath';
import { Vehicle } from '../src/vehicle/Vehicle';

const path = new TrackPath(), city = new TrackPath(TRACKS.cidade), RAMPS = path.def.ramps, dt = 1 / 120;
const moving = (s: number, lat: number, v: number, on = path) => { const c = new Vehicle(on); c.place(s, lat); c.vx = Math.sin(c.heading) * v; c.vz = -Math.cos(c.heading) * v; c.assist = 1; c.controls.throttle = 1; return c; };
const push = (c: Vehicle, on: boolean, n = 6) => { for (let i = 0; i < n; i++) { c.controls.nitro = on; c.step(dt); } };
const tap = (c: Vehicle) => { push(c, true); push(c, false); };

describe('nitro taps', () => {
  it('a second tap in the marked zone is perfect, outside it is wasted', () => {
    const c = moving(20, 0, 40); c.nitro = 0.8; tap(c);
    expect(c.boosting).toBe(true);
    while (c.nitro > c.zoneTo - 0.02) c.step(dt);
    tap(c); expect(c.stage).toBe(1);
    const d = moving(20, 0, 40); d.nitro = 0.8; tap(d); push(d, false, 60); tap(d);
    expect(d.stage).toBe(0); expect(d.zoneTo).toBe(0);
  });
  it('two quick taps on a full tank make a shockwave, a half tank does not', () => {
    const c = moving(20, 0, 40); c.nitro = 1; tap(c); tap(c); expect(c.stage).toBe(2);
    const d = moving(20, 0, 40); d.nitro = 0.7; tap(d); tap(d); expect(d.stage).toBe(0);
  });
});

describe('ramps', () => {
  it.each([path, city].flatMap((p) => p.def.ramps.map((r, i) => [p.def.id, i, r, p] as const)))('%s: ramp %i throws the car and it lands on the road, at any speed', (_t, _i, r, path) => {
    for (const v of r.s === 1950 || r.s === 1316 ? [30, 45, 55] : [30, 45, 60, 80]) { // these follow a tight corner
      const c = moving(r.s - 12, r.lat, v, path); let air = 0, hard = 0, steepest = 0;
      c.nitro = 1;
      for (let i = 0; i < 120 * 2.2; i++) { c.controls.nitro = v > 70 && i < 5; c.controls.throttle = v > 40 ? 1 : 0.5; c.step(dt); if (c.airborne) air += dt; if (c.impact > 6) hard++; c.impact = 0; steepest = Math.max(steepest, c.y - c.hit.y); }
      expect(c.airborne).toBe(false); expect(hard).toBe(0); expect(steepest).toBeLessThan(8);
      if (v > 40) expect(air).toBeGreaterThan(0.6);
      expect(Math.abs(c.hit.lat)).toBeLessThan(11);
    }
  });
  it('hitting the side of a ramp only hops', () => {
    const r = RAMPS[0], c = moving(r.s + 9, r.lat + 4, 30); c.heading -= 0.6; c.vx = Math.sin(c.heading) * 30; c.vz = -Math.cos(c.heading) * 30;
    let top = 0; for (let i = 0; i < 240; i++) { c.step(dt); top = Math.max(top, c.y - path.y[c.hit.index]); }
    expect(top).toBeLessThan(6);
  });
});

describe('contact', () => {
  const pair = (boost: boolean) => {
    const r = new RaceManager(path); r.start(); r.phase = 'racing';
    const a = r.player.car, b = r.cars[1]; r.cars[2].place(1500, 0); r.cars[3].place(1400, 0);
    const go = (c: Vehicle, s: number, v: number) => { c.place(s, 0); c.vx = Math.sin(c.heading) * v; c.vz = -Math.cos(c.heading) * v; };
    go(a, 100, 60); go(b, 106, 54); a.nitro = 0.9; a.controls.throttle = 1;
    let downs = 0; r.events.onTakedown = () => downs++;
    for (let i = 0; i < 120 * 6; i++) { a.controls.nitro = boost && i < 60; r.step(dt); }
    return { downs, rival: b, r };
  };
  it('nitro turns a push into a takedown and the rival comes back', () => { const p = pair(true); expect(p.downs).toBeGreaterThan(0); expect(p.rival.wreck).toBe(0); expect(p.rival.speed).toBeGreaterThan(15); });
  it('a normal bump does not', () => { expect(pair(false).downs).toBe(0); });
});

it('two DRIFT taps spin the car once without losing the road', () => {
  const c = moving(20, 0, 45), hand = (on: boolean) => { for (let i = 0; i < 9; i++) { c.controls.handbrake = on; c.step(dt); } };
  hand(true); hand(false); hand(true); hand(false);
  expect(c.whirl).toBeGreaterThan(0); expect(c.drifting).toBe(false);
  for (let i = 0; i < 120; i++) c.step(dt);
  expect(c.whirl).toBe(0); expect(Math.abs(c.slip)).toBeLessThan(0.1); expect(c.speed).toBeGreaterThan(38);
});

it('automatic steering finishes a race hands off, and the lane follows the player', () => {
  const r = new RaceManager(path); r.guided = r.cruise = true; r.start();
  let hard = 0; const c = r.player.car;
  for (let t = 0; r.phase !== 'finished' && t < 120 * 300; t++) { c.controls.throttle = 1; c.controls.nitro = c.nitro > 0.5 && t % 40 < 8; r.step(dt); if (c.impact > 6) hard++; c.impact = 0; }
  expect(r.player.finishTime).toBeGreaterThan(0); expect(hard).toBeLessThan(8); expect(r.player.place).toBeLessThanOrEqual(4);
  const q = new RaceManager(path); q.guided = q.cruise = true; q.start();
  const p = q.player.car, lat: number[] = [];
  for (let t = 0; t < 120 * 12; t++) { p.controls.throttle = 1; p.controls.steer = t < 120 * 8 ? -1 : 1; q.step(dt); if (t === 120 * 8 - 1 || t === 120 * 12 - 1) lat.push(p.hit.lat); }
  expect(lat[0]).toBeLessThan(-3); expect(lat[1]).toBeGreaterThan(3);
  expect(TUNING.stunt.lane).toBeGreaterThan(0);
});
