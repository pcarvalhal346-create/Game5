import { describe, expect, it } from 'vitest';
import { ECHO } from '../src/core/Config';
import { Simulation } from '../src/core/Simulation';
import { achText, setLang, t } from '../src/i18n/i18n';
import { createSharedUniforms } from '../src/render/Materials';
import { EchoSystem } from '../src/systems/EchoSystem';
import { createObstacle } from '../src/systems/ObstacleTypes';
import { BatBody, PhysicsSystem } from '../src/systems/PhysicsSystem';
import { ProceduralGenerator } from '../src/systems/ProceduralGenerator';
import { TUT, TUT_CORE, Tutorial } from '../src/tutorial/Tutorial';
import { ACHIEVEMENTS } from '../src/progression/catalog';

describe('webs', () => {
  it('slow the bat down instead of killing it', () => {
    const gen = new ProceduralGenerator();
    gen.reset(7, 9, 0);
    const o = createObstacle(0);
    let found = false;
    for (let i = 0; i < 600 && !found; i++) {
      gen.next(o);
      found = o.type === 'web';
    }
    expect(found).toBe(true);
    let soft = -1;
    for (let c = 0; c < o.colliderCount; c++) if (o.colliders[c].soft) soft = c;
    expect(soft).toBeGreaterThanOrEqual(0);
    const col = o.colliders[soft];
    // Point just inside the lower tip of the silk triangle.
    let tipY = Infinity;
    let tipX = 0;
    for (let k = 0; k < col.n; k++) {
      if (col.pts[k * 2 + 1] < tipY) {
        tipY = col.pts[k * 2 + 1];
        tipX = col.pts[k * 2];
      }
    }
    o.active = true;
    const b = new BatBody();
    b.reset(tipX, tipY + 0.25);
    const hit = new PhysicsSystem().collide(b, [o], 1, gen.profile);
    // Touching the silk is reported as soft contact and is never lethal.
    expect(hit.soft).toBe(o);
    expect(hit.hit).toBe(false);
  });

  it('break the combo chain and slow the bat when caught, without killing it', () => {
    const sim = new Simulation();
    sim.reset(7, 0, 0, false);
    const o = sim.obstacles.active[0];
    const gen = sim.obstacles.generator;
    for (let i = 0; i < 600 && o.type !== 'web'; i++) gen.next(o);
    expect(o.type).toBe('web');
    o.active = true;
    let col = o.colliders[0];
    for (let c = 0; c < o.colliderCount; c++) if (o.colliders[c].soft) col = o.colliders[c];
    let k = 0;
    for (let j = 1; j < col.n; j++) if (col.pts[j * 2 + 1] < col.pts[k * 2 + 1]) k = j;
    sim.body.reset(col.pts[k * 2], col.pts[k * 2 + 1] + 0.25);
    sim.body.vy = 3;
    sim.combo.registerGate(true, false);
    sim.combo.registerGate(true, false);
    expect(sim.combo.chain).toBeGreaterThan(0);
    let webs = 0;
    sim.events.on('web', () => webs++);
    sim.step(1 / 120);
    expect(webs).toBe(1);
    expect(sim.alive).toBe(true);
    expect(sim.combo.chain).toBe(0);
    expect(sim.slowTime).toBeGreaterThan(0);
    expect(o.webbed).toBe(true);
    sim.step(1 / 120);
    expect(webs).toBe(1); // only once per web
  });
});

describe('echo energy', () => {
  it('weakens rapid taps and recovers over time', () => {
    const echo = new EchoSystem(createSharedUniforms());
    echo.emit(0, 0);
    expect(echo.lastPower).toBeCloseTo(1);
    expect(echo.energy).toBeCloseTo(ECHO.energyKeep);
    echo.emit(0, 0);
    expect(echo.lastPower).toBeLessThan(0.5);
    const ceil = () => 5;
    const floor = () => -5;
    for (let i = 0; i < 120; i++) echo.update(1 / 60, [], ceil, floor, 0, 0);
    expect(echo.energy).toBeGreaterThan(0.85);
    echo.refill();
    expect(echo.energy).toBe(1);
  });
});

describe('assist mode', () => {
  it('widens the first gates for new players only', () => {
    const a = new ProceduralGenerator();
    const b = new ProceduralGenerator();
    a.reset(42, 9, 0, true);
    b.reset(42, 9, 0, false);
    const oa = createObstacle(0);
    const ob = createObstacle(0);
    a.next(oa);
    b.next(ob);
    expect(oa.gapSize).toBeGreaterThan(ob.gapSize + 0.3);
  });
});

describe('localisation', () => {
  it('translates keys with variables in both languages', () => {
    setLang('en');
    expect(t('fx.near', { n: 25 })).toBe('NEAR MISS +25');
    setLang('pt');
    expect(t('fx.near', { n: 25 })).toBe('POR UM TRIZ +25');
    expect(t('menu.play').length).toBeGreaterThan(0);
  });

  it('has a name and description for every achievement', () => {
    for (const lang of ['en', 'pt'] as const) {
      setLang(lang);
      for (const a of ACHIEVEMENTS) {
        const txt = achText(a.id);
        expect(txt.name.length).toBeGreaterThan(0);
        expect(txt.desc.length).toBeGreaterThan(0);
      }
    }
    setLang('en');
  });
});

describe('tutorial', () => {
  it('shows each hint once and stays active until the core steps are seen', () => {
    let save = 0;
    const shown: string[] = [];
    const tut = new Tutorial(
      () => save,
      (v) => (save = v),
      (text) => shown.push(text),
    );
    expect(tut.active).toBe(true);
    expect(tut.trigger('flap')).toBe(true);
    expect(tut.trigger('flap')).toBe(false);
    tut.trigger('reveal');
    tut.trigger('energy');
    expect(tut.active).toBe(true);
    tut.trigger('perfect');
    expect(tut.active).toBe(false);
    expect(save & TUT_CORE).toBe(TUT_CORE);
    expect(shown.length).toBe(4);
    expect(tut.seen('web')).toBe(false);
    tut.reset();
    expect(save & TUT.flap).toBe(0);
  });
});
