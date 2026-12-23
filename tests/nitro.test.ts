import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../src/core/math';
import { RaceManager } from '../src/race/RaceManager';
import { TrackPath } from '../src/track/TrackPath';
import { CARS, type CarSpec } from '../src/vehicle/cars';
import { Vehicle } from '../src/vehicle/Vehicle';

const path = new TrackPath();
/** A whole race with on/off keys, 120 ms late; nitro on straights when half full. */
function race(spec: CarSpec, nitro: boolean, auto = false) {
  const r = new RaceManager(path), car = r.player.car, c = car.controls, queue: Array<{ t: number; steer: number; gas: boolean; brake: boolean; n: boolean }> = [];
  let hard = 0, passes = 0, top = 0, burning = 0, rivals = 0;
  r.events.onOvertake = (e) => { if (e.human) passes++; };
  car.fit(spec);
  r.start();
  for (let t = 0; r.phase !== 'finished' && t < 120 * 300; t++) {
    if (t % 6 === 0) {
      const v = car.speed, s = car.hit.s, i = path.indexAt(s + 7 + v * 0.5);
      const err = wrapAngle(Math.atan2(path.x[i] - car.x, -(path.z[i] - car.z)) - car.heading) - car.yawRate * 0.2;
      let limit = 90;
      for (let d = 5; d < 12 + (v * v) / 26; d += 8) { const k = Math.abs(path.curvatureAt(s + d)); if (k > 0.002) limit = Math.min(limit, Math.sqrt(13 * car.gripScale / k + 24 * Math.max(0, d - 15))); }
      queue.push({ t: t + 14, steer: err > 0.035 ? 1 : err < -0.035 ? -1 : 0, gas: auto ? v <= limit + 3 : v < limit, brake: v > limit + 3, n: nitro && limit > v + 8 && Math.abs(err) < 0.1 && (car.boosting || car.nitro > 0.5) });
    }
    while (queue.length && queue[0].t <= t) { const k = queue.shift()!; c.steer = k.steer; c.throttle = k.gas ? 1 : 0; c.brake = k.brake ? 1 : 0; c.nitro = k.n; }
    r.step(1 / 120);
    if (car.impact > 6) hard++;
    car.impact = 0;
    top = Math.max(top, car.kmh);
    if (car.boosting) burning += 1 / 120;
    if (r.cars.some((o, i) => i && o.boosting)) rivals += 1 / 120;
    expect(car.nitro).toBeGreaterThanOrEqual(0); expect(car.nitro).toBeLessThanOrEqual(1);
  }
  return { car: spec.id, time: r.player.finishTime, best: r.player.bestLap, place: r.player.place, hard, passes, top, burning, rivals };
}

describe('nitro', () => {
  it('pushes the car, empties the tank and stops', () => {
    const car = new Vehicle(path);
    car.place(20, 0); car.nitro = 1;
    const run = (on: boolean, s: number) => { for (let i = 0; i < s * 120; i++) { car.controls.throttle = 1; car.controls.nitro = on; car.controls.steer = 0; car.assist = 1; car.step(1 / 120); } return car.forward; };
    const plain = (() => { const a = run(false, 3); car.place(20, 0); car.nitro = 1; return a; })();
    expect(run(true, 3)).toBeGreaterThan(plain + 5);
    run(true, 1.5);
    expect(car.boosting).toBe(false);
    expect(car.nitro).toBeLessThan(0.13);
    car.nitro = 0.8;
    run(true, 0.5);
    expect(car.boosting).toBe(false); // still the same press
    run(false, 0.1); run(true, 0.1);
    expect(car.boosting).toBe(true);
  });
  it('fills while drifting much faster than while cruising', () => {
    const fill = (hand: boolean) => { const car = new Vehicle(path); car.place(20, 0); car.vx = Math.sin(car.heading) * 40; car.vz = -Math.cos(car.heading) * 40; for (let i = 0; i < 90; i++) { Object.assign(car.controls, { throttle: 1, steer: hand ? 1 : 0, handbrake: hand && i < 30 }); car.step(1 / 120); } return car.nitro; };
    expect(fill(true)).toBeGreaterThan(fill(false) * 5);
  });
});
describe('garage', () => {
  const phone = CARS.map((c) => race(c, true, true)), plain = race(CARS[0], false), results = CARS.map((c) => race(c, true));
  if (process.env.SHOW) writeFileSync(process.env.SHOW, [plain, ...results, ...phone].map((r) => JSON.stringify(r)).join('\n'));
  it('every car can win on NORMAL', () => { for (const r of results) { expect(r.time, r.car).toBeGreaterThan(0); expect(r.place, r.car).toBeLessThanOrEqual(2); expect(r.hard, r.car).toBeLessThan(6); } });
  it('every car can win with the phone controls, where the gas is automatic', () => { for (const r of phone) { expect(r.place, r.car).toBeLessThanOrEqual(2); expect(r.hard, r.car).toBeLessThan(6); } });
  it('no car is more than 4 % faster than another', () => { const t = results.map((r) => r.time); expect(Math.max(...t) / Math.min(...t)).toBeLessThan(1.04); });
  it('each car drives like its description', () => {
    const speed = (c: CarSpec, s: number) => { const car = new Vehicle(path); car.fit(c); car.place(20, 0); car.assist = 1; for (let i = 0; i < s * 120; i++) { car.controls.throttle = 1; car.step(1 / 120); } return car.forward; };
    const [vaga, farol, maresia, sardinha] = CARS.map((c) => ({ launch: speed(c, 3), top: speed(c, 14) }));
    expect(maresia.top).toBeGreaterThan(Math.max(vaga.top, farol.top, sardinha.top));
    expect(sardinha.launch).toBeGreaterThan(Math.max(vaga.launch, farol.launch, maresia.launch));
  });
  it('nitro is worth using, and rivals use it too', () => { expect(results[0].time).toBeLessThan(plain.time - 1); expect(results[0].rivals).toBeGreaterThan(3); });
});
