import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clamp, mod, wrapAngle } from '../src/core/math';
import { RaceManager } from '../src/race/RaceManager';
import { TRACKS } from '../src/track/layout';
import { TrackPath } from '../src/track/TrackPath';
import { CARS, type CarSpec } from '../src/vehicle/cars';

const path = new TrackPath(TRACKS.cidade), dt = 1 / 120, L = path.length;
const gapTo = (s: number, from: number) => mod(s - from + L / 2, L) - L / 2;

/** A person with keys, 120 ms late, who sees the traffic and picks a gap. */
function drive(spec: CarSpec, auto: boolean) {
  const r = new RaceManager(path), car = r.player.car, c = car.controls, queue: Array<{ t: number; steer: number; gas: boolean; brake: boolean; n: boolean }> = [];
  let hard = 0, swept = 0, resets = 0, lat = 0;
  const respawn = r.respawn.bind(r); r.respawn = (k) => { resets++; respawn(k); };
  r.events.onSweep = (e) => { if (e.human) swept++; };
  car.fit(spec); r.start();
  for (let t = 0; r.phase !== 'finished' && t < 120 * 300; t++) {
    if (t % 6 === 0) {
      const v = car.speed, s = car.hit.s, i = path.indexAt(s + 7 + v * 0.5);
      let want = 0;
      for (const o of r.traffic.list) { const gap = gapTo(o.hit.s, s); if (o.wreck <= 0 && gap > -4 && gap < 75 && Math.abs(o.hit.lat - want) < 3.2) want = clamp(o.hit.lat + (o.hit.lat > 0 ? -3.7 : 3.7), -6, 6); }
      lat += clamp(want - lat, -0.35, 0.35);
      const x = path.x[i] + path.rx[i] * lat, z = path.z[i] + path.rz[i] * lat, err = wrapAngle(Math.atan2(x - car.x, -(z - car.z)) - car.heading) - car.yawRate * 0.2;
      let limit = 90;
      for (let d = 5; d < 12 + (v * v) / 26; d += 8) { const k = Math.abs(path.curvatureAt(s + d)); if (k > 0.002) limit = Math.min(limit, Math.sqrt(13 * car.gripScale / k + 24 * Math.max(0, d - 15))); }
      queue.push({ t: t + 14, steer: err > 0.035 ? 1 : err < -0.035 ? -1 : 0, gas: auto ? v <= limit + 3 : v < limit, brake: v > limit + 3, n: limit > v + 8 && Math.abs(err) < 0.1 && (car.boosting || car.nitro > 0.5) });
    }
    while (queue.length && queue[0].t <= t) { const k = queue.shift()!; c.steer = k.steer; c.throttle = k.gas ? 1 : 0; c.brake = k.brake ? 1 : 0; c.nitro = k.n; }
    r.step(dt);
    if (car.impact > 6) hard++;
    car.impact = 0;
  }
  return { car: spec.id, time: r.player.finishTime, best: r.player.bestLap, place: r.player.place, hard, swept, nears: r.nears, resets: resets - r.takedowns };
}

describe('Neo Alfama', () => {
  const results = CARS.map((c) => drive(c, true));
  if (process.env.SHOW) writeFileSync(process.env.SHOW + '.city', results.map((r) => JSON.stringify(r)).join('\n'));
  it('every car can win among the traffic', () => { for (const r of results) { expect(r.place, r.car).toBeLessThanOrEqual(2); expect(r.time, r.car).toBeGreaterThan(0); expect(r.resets, r.car).toBe(0); } });
  it('no car is more than 5 % faster than another', () => { const t = results.map((r) => r.time); expect(Math.max(...t) / Math.min(...t)).toBeLessThan(1.05); });

  it('four drivers finish without getting stuck, and mostly dodge the traffic', () => {
    const r = new RaceManager(path); r.entrants[0].human = false;
    let resets = 0, swept = 0; const respawn = r.respawn.bind(r); r.respawn = (c) => { resets++; respawn(c); };
    r.events.onSweep = () => swept++;
    r.start();
    while (r.entrants.some((e) => !e.finishTime) && r.time < 400) r.step(dt);
    if (process.env.SHOW) writeFileSync(process.env.SHOW + '.ai', JSON.stringify({ t: r.entrants.map((e) => [e.finishTime, e.bestLap]), swept, resets }));
    expect(resets - r.takedowns).toBe(0); expect(swept).toBeLessThan(14);
    for (const e of r.entrants) { expect(e.bestLap).toBeGreaterThan(45); expect(e.bestLap).toBeLessThan(95); }
  });
});

describe('traffic', () => {
  const meet = (lat: number, nitro: boolean) => {
    const r = new RaceManager(path); r.start(); r.phase = 'racing';
    for (const k of r.cars.slice(1)) k.place(1500 + k.nitro * 20, 0);
    const c = r.player.car, v = r.traffic.list[0]; let swept = 0, near = 0, slowest = 99;
    r.events.onSweep = () => swept++; r.events.onNear = () => near++;
    c.place(100, 0); c.vx = Math.sin(c.heading) * 60; c.vz = -Math.cos(c.heading) * 60; c.nitro = 0.8; c.assist = 1;
    v.hit.s = 170; v.hit.lat = lat; v.forward = 20; v.kind;
    for (let i = 0; i < 120 * 3; i++) { c.controls.throttle = 1; c.controls.nitro = nitro && i < 5; r.step(dt); if (c.hit.s > 110) slowest = Math.min(slowest, c.speed); }
    return { swept, near, slowest, v };
  };
  it('running into one costs a lot of speed; with nitro it flies', () => {
    const plain = meet(0, false), lit = meet(0, true);
    expect(plain.swept).toBe(1); expect(lit.swept).toBe(1);
    expect(plain.slowest).toBeLessThan(45); expect(lit.slowest).toBeGreaterThan(52);
  });
  it('a close pass counts, a wide one does not', () => { expect(meet(2.7, false).near).toBe(1); expect(meet(2.7, false).swept).toBe(0); expect(meet(5.6, false).near).toBe(0); });
  it('a wrecked vehicle comes back somewhere else', () => {
    const r = new RaceManager(path); r.start(); r.phase = 'racing'; const v = r.traffic.list[0]; v.wreck = 0.2; const s = v.hit.s;
    for (let i = 0; i < 60; i++) r.step(dt);
    expect(v.wreck).toBe(0); expect(Math.abs(gapTo(v.hit.s, s))).toBeGreaterThan(30);
  });
  it('rivals lean on the player on DIFÍCIL and leave them alone on FÁCIL', () => {
    const leaned = (level: 'facil' | 'dificil') => {
      const r = new RaceManager(path); r.level = level; r.start(); r.phase = 'racing';
      const c = r.player.car, k = r.cars[1]; let best = 9, lunges = 0;
      r.traffic.list.forEach((v) => (v.wreck = 99)); r.cars[2].place(1500, 0); r.cars[3].place(1600, 0);
      c.place(100, -3); k.place(100, 1);
      for (let i = 0; i < 120 * 9; i++) { // held side by side; only the rival's sideways choice is free
        r.step(dt); if (r.entrants[1].ai.lunge !== null) lunges++;
        const v = 40; c.place(100 + ((i * dt * v) % 200), -3); c.vx = Math.sin(c.heading) * v; c.vz = -Math.cos(c.heading) * v;
        const lat = k.hit.lat; k.place(c.hit.s, clamp(lat, -1, 5)); k.vx = c.vx; k.vz = c.vz; best = Math.min(best, k.hit.lat);
      }
      return lunges;
    };
    expect(leaned('facil')).toBe(0); expect(leaned('dificil')).toBeGreaterThan(20);
  });
  it('the coast has none', () => { expect(new RaceManager(new TrackPath()).traffic.list.length).toBe(0); });
});
