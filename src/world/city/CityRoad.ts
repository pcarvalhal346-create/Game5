import { Color, DoubleSide, FrontSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector2, type BufferGeometry, type Material } from 'three';
import { TUNING } from '../../config/tuning';
import { GeoBuilder, type P3 } from '../../core/GeoBuilder';
import { clock, GLOW, patch, pbr, plain, replace, roadMaterial, streetLit } from '../../render/materials';
import type { TrackPath } from '../../track/TrackPath';
import { alongTrack, at, ribbon, type RibbonOptions } from '../kit';
import * as T from '../textures';
import { arrowTexture } from './art';
import { C, district, tubes, type LightMap } from './neon';

const HW = TUNING.track.halfWidth;
const DEEP = -48; // where the pillars end, out of sight

/** The elevated road: wet asphalt lit by neon, light-strip barriers, arches and the tunnel of light. */
export class CityRoad {
  readonly group = new Group();

  constructor(private path: TrackPath, private lights: LightMap) {
    const p = path, wall = (s: number, i: number) => (s < 0 ? p.wallL : p.wallR)[i], tunnel = (i: number) => p.tunnel[i] === 1;
    // Everything that shines goes into the light map first.
    this.lamps(); this.arches(); this.tunnelLights();

    const strip = (i: number, s: number, lat: number, out: Color) => { const d = Math.abs(s * wall(s, i) - lat), c = tunnel(i) ? this.tunnelColor(this.along(i)) : s < 0 ? district(p, i).left : district(p, i).right, e = 0.42 / (0.5 + d * d * 0.32); out.r += c.r * e; out.g += c.g * e; out.b += c.b * e; };
    const lit = (i: number, x: number, y: number, z: number, out: Color) => {
      const lat = (x - p.x[i]) * p.rx[i] + (z - p.z[i]) * p.rz[i];
      lights.sample(i, x, y, z, out);
      strip(i, -1, lat, out); strip(i, 1, lat, out);
    };
    const h = (i: number, lat: number, up = 0) => [lat, p.crossHeight(i, lat) + up] as const;
    const lanes = [-1, -0.72, -0.45, -0.2, 0, 0.2, 0.45, 0.72, 1];
    this.add(ribbon(p, (i) => lanes.map((k) => [...h(i, k * HW), (k + 1) / 2] as const), { tile: 16, glow: lit, tint: (_i, _x, _y, _z, out) => { out.setRGB(0.62, 0.64, 0.72); } }), streetLit(roadMaterial(T.asphaltSurface(), { normalScale: new Vector2(0.14, 0.14), envMapIntensity: 0.45 }, 1)));
    const slab = streetLit(roadMaterial(T.concreteSurface(), { envMapIntensity: 0.45 }, 0));
    for (const s of [-1, 1]) this.add(ribbon(p, (i) => {
      const w = wall(s, i) + 0.2, a = [...h(i, s * HW), 0] as const, m = [...h(i, s * (HW + 1)), 0.2] as const, b = [...h(i, s * w), w / 7] as const;
      return s < 0 ? [b, m, a] : [a, m, b];
    }, { tile: 7, glow: lit, tint: (_i, _x, _y, _z, out) => { out.setRGB(0.42, 0.44, 0.52); } }), slab);

    // Barriers: angular dark shells with a light strip on each side, plus a line at the kerb.
    const shellMat = streetLit(plain({ flatShading: true, roughness: 0.42, metalness: 0.4 })), dark: RibbonOptions['tint'] = (i, _x, _y, _z, out) => { out.set(i % 8 < 4 ? 0x3a4152 : 0x2c3140); };
    const side = (s: number, low: number, high: number, off: number) => ribbon(p, (i) => { const w = wall(s, i) + off, g = p.crossHeight(i, s * w), q = [[s * w, g + low, 0], [s * w, g + high, 1]] as Array<readonly [number, number, number]>; return s < 0 ? q.reverse() : q; }, { tile: 8, tint: (i, _x, _y, _z, out) => { out.copy(tunnel(i) ? this.tunnelColor(this.along(i)) : s < 0 ? district(p, i).left : district(p, i).right); } }, true);
    for (const s of [-1, 1]) {
      this.add(ribbon(p, (i) => {
        const w = wall(s, i), g = p.crossHeight(i, s * w), q: Array<readonly [number, number, number]> = [[s * w, g - 0.1, 0], [s * (w - 0.12), g + 0.42, 0.3], [s * (w + 0.1), g + 0.62, 0.5], [s * (w + 0.12), g + 0.98, 0.8], [s * (w + 0.62), g + 1.04, 1], [s * (w + 0.9), g + 0.2, 0]];
        return s < 0 ? q.reverse() : q;
      }, { tile: 8, only: (i) => !tunnel(i), tint: dark, glow: lit }, true), shellMat);
      this.add(side(s, 0.5, 0.6, -0.03), tubes(2.6), false);
      this.add(ribbon(p, (i) => { const a = [...h(i, s * (HW + 0.16), 0.025), 0] as const, b = [...h(i, s * (HW + 0.3), 0.025), 1] as const; return s < 0 ? [b, a] : [a, b]; }, { tile: 8, tint: (i, _x, _y, _z, out) => { out.copy(s < 0 ? district(p, i).left : district(p, i).right); } }), tubes(1.5), false);
      // Outer edge of the deck: far stretches of the lap read as lines of light.
      this.add(ribbon(p, (i) => { const w = wall(s, i) + 0.93, g = p.crossHeight(i, s * w), q = [[s * w, g - 0.75, 0], [s * w, g - 0.55, 1]] as Array<readonly [number, number, number]>; return s < 0 ? q : q.reverse(); }, { tile: 8, only: (i) => !tunnel(i), tint: (i, _x, _y, _z, out) => { out.copy(s < 0 ? district(p, i).right : district(p, i).left); } }, true), tubes(2.2), false);
    }
    // Deck and pillars.
    const under = plain({ flatShading: true, roughness: 0.6 }), wL = (i: number) => p.wallL[i] + 0.9, wR = (i: number) => p.wallR[i] + 0.9;
    this.add(ribbon(p, (i) => [[wR(i), p.crossHeight(i, wR(i)) + 0.2, 0], [wR(i), -1.5, 0], [wR(i) - 3, -2.6, 0], [-wL(i) + 3, -2.6, 0], [-wL(i), -1.5, 0], [-wL(i), p.crossHeight(i, -wL(i)) + 0.2, 0]], { tile: 8, tint: (_i, _x, _y, _z, out) => { out.set(0x262a35); } }), under);
    const pillar = new GeoBuilder().color(0x20242e).hexa([[-2.4, DEEP - 40, -1.6], [2.4, DEEP - 40, -1.6], [2.4, DEEP - 40, 1.6], [-2.4, DEEP - 40, 1.6]], [[-3.2, -2.4, -1.2], [3.2, -2.4, -1.2], [3.2, -2.4, 1.2], [-3.2, -2.4, 1.2]]).build();
    this.group.add(alongTrack(p, pillar, under, Array.from({ length: Math.floor(p.n / 22) }, (_, k) => ({ i: k * 22, lat: 0, h: 0 }))));

    this.corners(); this.tunnel(lit); this.start();
  }

  private add(geometry: BufferGeometry, material: Material, shadow = true) { const m = new Mesh(geometry, material); m.castShadow = m.receiveShadow = shadow; this.group.add(m); return m; }
  private wall(s: number, i: number) { return (s < 0 ? this.path.wallL : this.path.wallR)[i]; }
  private light(i: number, lat: number, h: number, c: Color, power: number) { const [x, y, z] = at(this.path, i, lat, h); this.lights.add(i, x, y, z, c, power); }

  private lamps() {
    const p = this.path, posts: Array<{ i: number; lat: number; h: number; turn: number }> = [], heads: Array<{ i: number; lat: number; h: number; turn: number; color: Color }> = [];
    for (let i = 6, k = 0; i < p.n - 4; i += 17, k++) {
      if (p.tunnel[i] || p.tunnel[(i + 3) % p.n]) continue;
      const s = k % 2 ? 1 : -1, w = this.wall(s, i), c = (s < 0 ? district(p, i).left : district(p, i).right).clone().lerp(C.white, 0.45), item = { i, lat: s * (w + 0.55), h: 0, turn: s < 0 ? 0 : Math.PI };
      posts.push(item); heads.push({ ...item, color: c });
      this.light(i, s * (w - 2.4), 7.6, c, 34);
    }
    const post = new GeoBuilder().color(0x2a2f3c).hexa([[-0.14, 0, -0.14], [0.14, 0, -0.14], [0.14, 0, 0.14], [-0.14, 0, 0.14]], [[0.02, 7.6, -0.07], [0.16, 7.6, -0.07], [0.16, 7.6, 0.07], [0.02, 7.6, 0.07]])
      .hexa([[0, 7.5, -0.08], [3.3, 7.95, -0.14], [3.3, 7.95, 0.14], [0, 7.5, 0.08]], [[0, 7.66, -0.08], [3.3, 8.05, -0.14], [3.3, 8.05, 0.14], [0, 7.66, 0.08]]).build();
    this.group.add(alongTrack(p, post, plain({ roughness: 0.4, metalness: 0.5 }), posts));
    const head = new GeoBuilder().color(0xffffff).box(2.6, 7.86, 0, 1.3, 0.05, 0.22).box(0.2, 2.6, 0, 0.05, 1.6, 0.05).build();
    this.group.add(alongTrack(p, head, tubes(7), heads));
    // Light shafts in the rain under each lamp.
    const cone = new GeoBuilder(), R = 3.6, N = 14;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * 6.2832, b = ((k + 1) / N) * 6.2832;
      const top = (t: number): P3 => [2.6 + Math.cos(t) * 0.45, 7.8, Math.sin(t) * 0.16], low = (t: number): P3 => [2.6 + Math.cos(t) * R, 0.4, Math.sin(t) * R * 0.8];
      cone.quad(top(a), top(b), low(b), low(a), [[0, 1], [0, 1], [0, 0], [0, 0]]);
    }
    const shaft = patch(new MeshBasicMaterial({ ...GLOW, side: DoubleSide, fog: false, color: new Color(1, 1, 1), opacity: 0.11 }), 'shaft', (s) => {
      s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying float vT; varying float vF;'], ['project_vertex', '#include <project_vertex>\nvT=uv.y; { vec3 q=normalize(normalMatrix*mat3(instanceMatrix)*normal); vF=abs(dot(q,normalize(mvPosition.xyz)))*smoothstep(1.5,9.,-mvPosition.z); }']]);
      s.fragmentShader = replace(s.fragmentShader, [['common', '#include <common>\nvarying float vT; varying float vF;'], ['map_fragment', 'diffuseColor.a*=vT*vT*vF*vF;']]);
    });
    this.group.add(alongTrack(p, cone.build(), shaft, heads));
  }

  /** Neon portals over the straights, one colour after another. */
  private arches() {
    const p = this.path, g = new GeoBuilder(), t = new GeoBuilder(), c = new Color();
    const spans: Array<[number, number, number]> = [[150, 272, 15], [655, 790, 19], [2985, 3055, 15]];
    for (const [a, b, step] of spans) for (let s = a, k = 0; s < b; s += step, k++) {
      const i = p.indexAt(s), w = Math.max(p.wallL[i], p.wallR[i]) + 1.1;
      const outline: Array<[number, number]> = k % 2 ? [[-w, 0], [-w - 0.8, 4.2], [-w + 3.4, 9.2], [w - 3.4, 9.2], [w + 0.8, 4.2], [w, 0]] : [[-w, 0], [-w, 6.4], [-w + 2, 8.4], [w - 2, 8.4], [w, 6.4], [w, 0]];
      c.setHSL(0.5 + ((s - a) / (b - a)) * 0.42, 1, 0.55);
      const hex = c.getHex(), f: P3 = [p.rz[i], 0, -p.rx[i]];
      for (let j = 0; j < outline.length - 1; j++) {
        const [l0, h0] = outline[j], [l1, h1] = outline[j + 1], n = Math.hypot(l1 - l0, h1 - h0), nx = -(h1 - h0) / n, ny = (l1 - l0) / n;
        const beam = (q: GeoBuilder, r0: number, r1: number, d: number) => {
          const v = (l: number, h: number, r: number, z: number): P3 => { const o = at(p, i, l + nx * r, h + ny * r); return [o[0] + f[0] * z, o[1], o[2] + f[2] * z]; };
          q.hexa([v(l0, h0, r0, -d), v(l0, h0, r1, -d), v(l0, h0, r1, d), v(l0, h0, r0, d)], [v(l1, h1, r0, -d), v(l1, h1, r1, -d), v(l1, h1, r1, d), v(l1, h1, r0, d)]);
        };
        beam(g.color(0x222734), 0.02, 0.5, 0.3); beam(t.color(hex), -0.09, 0.01, 0.12);
      }
      for (const l of [-w + 2, 0, w - 2]) this.light(i, l, 8, c, 13);
    }
    this.add(g.build(), plain({ flatShading: true, roughness: 0.4, metalness: 0.5 })); this.add(t.build(), tubes(3.6), false);
  }

  private tunnelLights() {
    const p = this.path;
    for (const [a, b] of p.tunnels) for (let i = a; i <= b; i += 4) this.light(i, 0, 5.6, this.tunnelColor((i - a) / (b - a)), 26);
  }
  private along(i: number) { for (const [a, b] of this.path.tunnels) if (i >= a && i <= b) return (i - a) / (b - a); return 0; }
  private tunnelColor(t: number) { return new Color().setHSL(0.52 + t * 0.4, 1, 0.56); }

  /** Hexagonal tube with running rings of light. */
  private tunnel(lit: RibbonOptions['glow']) {
    const p = this.path, w = HW + 1.6, hexagon: Array<[number, number]> = [[w, -0.3], [w + 1.5, 2.7], [w - 1.8, 6.6], [-w + 1.8, 6.6], [-w - 1.5, 2.7], [-w, -0.3]];
    const inside = (i: number) => p.tunnel[i] === 1 && p.tunnel[(i + 1) % p.n] === 1;
    const panel: RibbonOptions['tint'] = (i, _x, _y, _z, out) => { out.set(i % 4 < 2 ? 0x4a5164 : 0x39404f); };
    this.add(ribbon(p, () => hexagon.map(([l, h], k) => [l, h, k * 0.6] as const), { tile: 7, only: inside, tint: panel, glow: lit }), streetLit(pbr(T.concreteSurface(), { side: FrontSide, roughness: 0.45, metalness: 0.3 })));
    this.add(ribbon(p, () => hexagon.map(([l, h], k) => [l * 1.12, h > 0 ? h * 1.1 + 0.3 : h, k * 0.6] as const).reverse(), { tile: 7, only: inside, tint: panel }), plain({ roughness: 0.4, metalness: 0.5 }));
    const ring = new GeoBuilder().color(0xffffff), frame = new GeoBuilder().color(0x272c39);
    for (let k = 0; k < hexagon.length - 1; k++) {
      const [l0, h0] = hexagon[k], [l1, h1] = hexagon[k + 1], quad = (g: GeoBuilder, r0: number, r1: number, d: number) => { const v = (l: number, h: number, r: number, z: number): P3 => [l * (1 - r / w), 3 + (h - 3) * (1 - r / 3.8), z]; g.hexa([v(l0, h0, r0, -d), v(l0, h0, r1, -d), v(l0, h0, r1, d), v(l0, h0, r0, d)], [v(l1, h1, r0, -d), v(l1, h1, r1, -d), v(l1, h1, r1, d), v(l1, h1, r0, d)]); };
      quad(frame, 0, 0.2, 0.3); quad(ring, 0.2, 0.27, 0.13);
    }
    const spots: Array<{ i: number; lat: number; h: number; color: Color }> = [];
    for (const [a, b] of p.tunnels) for (let i = a; i <= b; i += 4) spots.push({ i, lat: 0, h: 0, color: this.tunnelColor((i - a) / (b - a)) });
    const pulse = patch(tubes(3), 'pulse', (s) => { s.uniforms.uTime = clock; s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nuniform float uTime;'], ['color_vertex', '#include <color_vertex>\nvColor.rgb*=.55+1.1*pow(.5+.5*sin(uTime*7.-instanceMatrix[3].z*.09),6.);']]); });
    this.group.add(alongTrack(p, frame.build(), plain({ roughness: 0.4, metalness: 0.5 }), spots), alongTrack(p, ring.build(), pulse, spots));
    // Mouths: thick bright frames.
    const mouth = new GeoBuilder().color(0xffffff);
    for (let k = 0; k < hexagon.length - 1; k++) { const [l0, h0] = hexagon[k], [l1, h1] = hexagon[k + 1], v = (l: number, h: number, r: number, z: number): P3 => [l * r, h > 0 ? h * r : h, z]; mouth.hexa([v(l0, h0, 1.02, -0.4), v(l0, h0, 1.09, -0.4), v(l0, h0, 1.09, 0.4), v(l0, h0, 1.02, 0.4)], [v(l1, h1, 1.02, -0.4), v(l1, h1, 1.09, -0.4), v(l1, h1, 1.09, 0.4), v(l1, h1, 1.02, 0.4)]); }
    this.group.add(alongTrack(p, mouth.build(), tubes(4), p.tunnels.flatMap(([a, b]) => [{ i: a, lat: 0, h: 0, color: this.tunnelColor(0) }, { i: b, lat: 0, h: 0, color: this.tunnelColor(1) }])));
  }

  /** Arrows of light running along the outside wall of the corners. */
  private corners() {
    const p = this.path, map = arrowTexture();
    for (const dir of [-1, 1]) {
      const s = -dir, only = (i: number) => p.curvature[i] * dir > 1 / 150 && !p.tunnel[i];
      const m = patch(new MeshBasicMaterial({ ...GLOW, map, vertexColors: true, color: new Color(3, 3, 3), fog: false, side: DoubleSide }), 'run', (q) => {
        q.uniforms.uTime = clock;
        q.vertexShader = replace(q.vertexShader, [['common', '#include <common>\nuniform float uTime;'], ['uv_vertex', '#include <uv_vertex>\nvMapUv.x-=uTime*1.6;']]);
      });
      const g = ribbon(p, (i) => { const w = this.wall(s, i) + 0.34, h = p.crossHeight(i, s * w), q = [[s * w, h + 1.2, 0], [s * (w + 0.25), h + 2.5, 1]] as Array<readonly [number, number, number]>; return s < 0 ? q.reverse() : q; }, { tile: 3.4, only, tint: (_i, _x, _y, _z, out) => { out.copy(C.amber); } }, true);
      this.add(g, m, false);
    }
  }

  private start() {
    const p = this.path, line = new GeoBuilder().color(0xffffff);
    line.quad(at(p, 0, -HW + 0.4, 0.03), at(p, 0, HW - 0.4, 0.03), at(p, 1, HW - 0.4, 0.03), at(p, 1, -HW + 0.4, 0.03), [[0, 0], [2, 0], [2, 1], [0, 1]]);
    this.add(line.build(), new MeshStandardMaterial({ map: T.checkerTexture(), emissive: 0x6688aa, emissiveIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  }
}
