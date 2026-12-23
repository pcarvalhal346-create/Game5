import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, LineSegments, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type HemisphereLight, type Material } from 'three';
import { GeoBuilder, type P3 } from '../../core/GeoBuilder';
import { damp, rng } from '../../core/math';
import { clock, GLOW, patch, plain, replace } from '../../render/materials';
import { newHit, type TrackPath } from '../../track/TrackPath';
import { at } from '../kit';
import { signTexture } from '../textures';
import type { Watch } from '../World';
import { INK_RGB, posters, signAtlas } from './art';
import { CityRoad } from './CityRoad';
import { C, district, hologram, LightMap, signMaterial, towerMaterial, tubes } from './neon';

/** Openings in the first row, so the lap breathes: from, to, side. */
const VISTAS = [[612, 690, -1], [1478, 1632, -1], [1990, 2110, -1], [2300, 2400, 1], [2690, 2765, -1]] as const;
const STREET = -46, BASE = -78; // street level far below the viaduct; where the towers start, lost in the smog
const UP = new Vector3(0, 1, 0);
interface Tower { x: number; z: number; w: number; d: number; low: number; top: number; yaw: number; neon: Color; round: number }

/** Neo Alfama: towers, signs, holograms, air traffic and rain around the elevated circuit. */
export class City {
  readonly group = new Group();
  private readonly lights: LightMap;
  private readonly towers: Tower[] = [];
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly glow = new Color();
  private readonly sum = new Color();

  constructor(private path: TrackPath, private street: HemisphereLight) {
    this.lights = new LightMap(path);
    this.canyon();
    this.skyline();
    this.buildTowers();
    this.streets();
    this.holograms();
    this.festoons();
    this.air();
    this.gantry();
    this.group.add(new CityRoad(path, this.lights).group, (this.rain = this.makeRain()));
  }

  setDetail(k: number) { this.rain.geometry.setDrawRange(0, Math.floor(RAIN * (0.35 + 0.65 * k)) * 2); }

  /** Rain follows the car; the street light on the cars takes the colour of the nearest signs. */
  update(w: Watch) {
    const p = w.position, u = this.rain.material.uniforms, inside = this.path.tunnel[w.index] === 1;
    u.uAt.value.set(p.x + Math.sin(w.heading) * 9, p.y + 5, p.z - Math.cos(w.heading) * 9);
    u.uWind.value.set(-w.vx * 0.016, -0.62, -w.vz * 0.016);
    u.uOn.value = damp(u.uOn.value as number, inside ? 0 : 1, 9, 1 / 60);
    this.lights.sample(w.index, p.x, p.y + 1, p.z, this.sum.setRGB(0.06, 0.06, 0.1));
    this.glow.lerp(this.sum, 0.08);
    this.street.color.copy(this.glow).multiplyScalar(1.5);
    this.street.groundColor.copy(this.glow).multiplyScalar(0.35);
  }

  /** Distance from the nearest barrier of any part of the circuit. */
  private readonly hit = newHit();
  private clear(x: number, z: number) { this.path.query(x, z, -1, this.hit); const h = this.hit; return Math.abs(h.lat) > 200 ? Math.hypot(x - this.path.x[h.index], z - this.path.z[h.index]) - 12 : Math.abs(h.lat) - (h.lat < 0 ? h.wallL : h.wallR); }
  private corners(t: Pick<Tower, 'x' | 'z' | 'w' | 'd' | 'yaw'>) { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => { const u = (a * t.w) / 2, v = (b * t.d) / 2; return [t.x + u * c + v * s, t.z - u * s + v * c] as const; }); }
  private free(t: Tower, gap: number) {
    const r = Math.hypot(t.w, t.d) / 2;
    if (this.towers.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < (r + Math.hypot(o.w, o.d) / 2) * 0.72)) return false;
    return this.corners(t).every(([x, z]) => this.clear(x, z) > gap);
  }

  /** First row: buildings that face the road and carry the signs. */
  private canyon() {
    const p = this.path, r = rng(2096), boards = new GeoBuilder().color(0xffffff), screens = new GeoBuilder().color(0xffffff), frames = new GeoBuilder();
    for (const side of [-1, 1]) for (let s = 6; s < p.length - 8;) {
      const w = 17 + r() * 17, i = p.indexAt(s + w / 2), d = 16 + r() * 16, gap = 5 + r() * r() * 16;
      s += w + 2.5 + (r() < 0.16 ? 24 + r() * 30 : r() * 5);
      const lat = side * ((side < 0 ? p.wallL : p.wallR)[i] + gap + d / 2), [x, , z] = at(p, i, lat, 0), mood = district(p, i);
      const t: Tower = { x, z, w: d, d: w, low: BASE, top: p.y[i] + 22 + r() ** 1.6 * 120, yaw: -p.heading[i], neon: (r() < 0.5 ? mood.left : mood.right).clone(), round: 0 };
      if (VISTAS.some(([a, b, q]) => q === side && s > a && s - w < b) || !this.free(t, 3)) continue;
      this.towers.push(t);
      if (r() < 0.5) this.towers.push({ ...t, w: d * 0.66, d: w * 0.62, low: t.top, top: t.top + 14 + r() * 50 });
      if (p.tunnel[i]) continue;
      // Facade point: u along the road, h above it, o out from the wall.
      const face = side * ((side < 0 ? p.wallL : p.wallR)[i] + gap), y0 = p.y[i], f = [Math.sin(p.heading[i]), -Math.cos(p.heading[i])];
      const q = (u: number, h: number, o: number): P3 => { const l = face - side * o; return [p.x[i] + p.rx[i] * l + f[0] * u, y0 + h, p.z[i] + p.rz[i] * l + f[1] * u]; };
      const lamp = (h: number, ink: readonly [number, number, number], power: number, o = 2) => { const [a, b, c] = q(0, h, o); this.lights.add(i, a, b, c, this.glow.setRGB(...ink), power); };
      const cell = (k: number, tall: boolean) => { const u0 = tall ? k / 8 : (k % 2) / 2, v1 = tall ? 1 : 0.5 - (k >> 1) / 8, U = tall ? 1 / 8 : 0.5, V = tall ? 0.5 : 1 / 8, e = 0.004; return [[u0 + e, v1 - V + e], [u0 + U - e, v1 - V + e], [u0 + U - e, v1 - e], [u0 + e, v1 - e]] as const; };
      // Upright sign sticking out over the pavement, readable from both directions.
      if (r() < 0.62) {
        const k = Math.floor(r() * 8), h0 = 3.4 + r() * 6, H = 9 + r() * 7, W = H / 4, u = (r() < 0.5 ? -1 : 1) * (w / 2 - 1.2), uv = cell(k, true);
        const o0 = 0.4, o1 = o0 + W, A = q(u, h0, o0), B = q(u, h0, o1), C2 = q(u, h0 + H, o1), D = q(u, h0 + H, o0);
        const along = (P: P3, m: number): P3 => [P[0] + f[0] * m, P[1], P[2] + f[1] * m];
        const [L, R2, RT, LT] = side < 0 ? [A, B, C2, D] : [B, A, D, C2];
        boards.quad(along(L, -0.16), along(R2, -0.16), along(RT, -0.16), along(LT, -0.16), uv);
        boards.quad(along(R2, 0.16), along(L, 0.16), along(LT, 0.16), along(RT, 0.16), uv);
        frames.color(0x1a1e29).hexa([along(A, -0.14), along(B, -0.14), along(B, 0.14), along(A, 0.14)], [along(D, -0.14), along(C2, -0.14), along(C2, 0.14), along(D, 0.14)]);
        lamp(h0 + H * 0.4, INK_RGB[k], 16, 2.4);
      }
      const flat = (g: GeoBuilder, u: number, h: number, W: number, H: number, uv: ReadonlyArray<readonly [number, number]>) => { const a = side < 0 ? -1 : 1, m = (x2: number, y: number, o: number) => q(u + a * x2, h + y, o); g.quad(m(W / 2, 0, 0.5), m(-W / 2, 0, 0.5), m(-W / 2, H, 0.5), m(W / 2, H, 0.5), uv); frames.color(0x141822).hexa([m(-W / 2 - 0.2, -0.2, 0), m(W / 2 + 0.2, -0.2, 0), m(W / 2 + 0.2, -0.2, 0.44), m(-W / 2 - 0.2, -0.2, 0.44)], [m(-W / 2 - 0.2, H + 0.2, 0), m(W / 2 + 0.2, H + 0.2, 0), m(W / 2 + 0.2, H + 0.2, 0.44), m(-W / 2 - 0.2, H + 0.2, 0.44)]); };
      const roll = r();
      if (roll < 0.42) { const k = Math.floor(r() * 8), W = Math.min(w - 2, 12 + r() * 6), H = W / 4; flat(boards, 0, 4 + r() * 5, W, H, cell(k, false)); lamp(6, INK_RGB[(k + 1) % 8], 22); }
      else if (roll < 0.64) { const k = Math.floor(r() * 4), W = Math.min(w - 3, 9 + r() * 5), e = 0.003; flat(screens, 0, 6 + r() * 8, W, W * 2, [[k / 4 + e, 0.005], [(k + 1) / 4 - e, 0.005], [(k + 1) / 4 - e, 0.995], [k / 4 + e, 0.995]]); lamp(12, ([[0.7, 0.1, 0.5], [0.05, 0.5, 0.65], [0.4, 0.1, 0.8], [1, 0.4, 0.1]] as const)[k], 30); }
    }
    this.mesh(boards.build(), signMaterial(signAtlas(), 2.3)); this.mesh(screens.build(), signMaterial(posters(), 1.25)); this.mesh(frames.build(), plain({ flatShading: true, roughness: 0.5 }));
  }

  /** Everything behind the first row, taller toward the middle of the circuit and the horizon. */
  private skyline() {
    const r = rng(77), p = this.path;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.n; i += 8) { x0 = Math.min(x0, p.x[i]); x1 = Math.max(x1, p.x[i]); z0 = Math.min(z0, p.z[i]); z1 = Math.max(z1, p.z[i]); }
    const inks = [C.cyan, C.pink, C.amber, C.violet, C.blue, C.cyan];
    for (let gx = x0 - 460; gx < x1 + 460; gx += 47) for (let gz = z0 - 460; gz < z1 + 460; gz += 47) {
      const x = gx + (r() - 0.5) * 20, z = gz + (r() - 0.5) * 20, w = 20 + r() * 18, d = 20 + r() * 18, away = this.clear(x, z), far = Math.max(0, away - 260);
      if (far > 170 || r() < 0.08) continue;
      if (away < 150 && VISTAS.some(([a, b, q]) => q === Math.sign(this.hit.lat) && this.hit.s > a - 30 && this.hit.s < b + 30)) continue;
      const t: Tower = { x, z, w: w + far * 0.06, d: d + far * 0.06, low: BASE, top: 26 + r() ** 1.8 * 175 + Math.min(away, 220) * 0.2, yaw: Math.floor(r() * 2) * 0.785 + (r() - 0.5) * 0.2, neon: inks[Math.floor(r() * 6)].clone(), round: 0 };
      if (!this.free(t, 9)) continue;
      this.towers.push(t);
      if (r() < 0.55) { const k = 0.5 + r() * 0.25; this.towers.push({ ...t, w: t.w * k, d: t.d * k, low: t.top, top: t.top + 12 + r() * 60 }); if (r() < 0.4) this.towers.push({ ...t, w: 1.2, d: 1.2, low: t.top, top: t.top + 90 }); }
    }
  }

  private buildTowers() {
    const box = new BoxGeometry(1, 1, 1), mat = towerMaterial(STREET + 6), chunks = new Map<string, Tower[]>(), S = 280;
    for (const t of this.towers) { const k = `${Math.floor(t.x / S)},${Math.floor(t.z / S)}`; const l = chunks.get(k); if (l) l.push(t); else chunks.set(k, [t]); }
    const m = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3();
    for (const list of chunks.values()) {
      const mesh = new InstancedMesh(box, mat, list.length);
      list.forEach((t, i) => { mesh.setMatrixAt(i, m.compose(v.set(t.x, (t.low + t.top) / 2, t.z), q.setFromAxisAngle(UP, t.yaw), s.set(t.w, t.top - t.low, t.d))); mesh.setColorAt(i, t.neon); });
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  /** The old city far below: a grid of streets with crawling headlights. */
  private streets() {
    const m = patch(new MeshBasicMaterial({ color: 0xffffff }), 'streets', (s) => {
      s.uniforms.uTime = clock;
      s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nvarying vec2 vP;'], ['begin_vertex', '#include <begin_vertex>\nvP=(modelMatrix*vec4(position,1.)).xz;']]);
      s.fragmentShader = replace(s.fragmentShader, [['common', '#include <common>\nvarying vec2 vP; uniform float uTime; float sh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5); }'], ['map_fragment', `
        { vec2 g=abs(fract(vP/47.)-.5)*47.; vec3 c=vec3(.006,.006,.012);
          for(int k=0;k<2;k++){ vec2 a=k==0?vP:vP.yx; float lane=floor(a.y/47.), off=fract(a.y/47.)*47.-23.5, road=smoothstep(6.,4.,abs(off)), dir=sign(off), run=a.x*dir-uTime*(9.+sh(vec2(lane,dir))*8.), id=floor(run/9.), u=fract(run/9.);
            float car=step(.55,sh(vec2(id,lane*3.+dir)))*exp(-pow((u-.5)*7.,2.)*3.)*smoothstep(1.3,.4,abs(abs(off)-2.2));
            c+=road*vec3(.10,.045,.02)+road*car*(dir>0.?vec3(2.4,2.1,1.6):vec3(2.2,.12,.08)); }
          diffuseColor.rgb=c; }`]]);
    });
    const g = new Mesh(new PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), m), mid = this.path;
    g.position.set((Math.min(...mid.x) + Math.max(...mid.x)) / 2, STREET, (Math.min(...mid.z) + Math.max(...mid.z)) / 2);
    this.group.add(g);
  }

  private holograms() {
    const p = this.path;
    // Giant sardines swimming between the towers.
    const fish = new GeoBuilder(), L = 9, N = 22, M = 14;
    const ring = (k: number, j: number): P3 => { const t = k / N, z = -L + t * 2 * L, r = Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05)) ** 0.72 * (1 - t * 0.35), a = (j / M) * 6.2832; return [Math.cos(a) * r * 1.35, Math.sin(a) * r * 2.5, z]; };
    for (let k = 0; k < N; k++) for (let j = 0; j < M; j++) fish.quad(ring(k, j), ring(k, j + 1), ring(k + 1, j + 1), ring(k + 1, j));
    for (const s of [-1, 1]) fish.quad([0, 0, L * 0.94], [0, s * 0.7, L * 0.98], [0, s * 3.6, L * 1.42], [0, s * 1.1, L * 1.2]);
    fish.tri([0, 2.2, -1.5], [0, 4.1, 1.6], [0, 1.9, 2.6]).tri([0, -2.2, 1], [0, -3.2, 2.6], [0, -1.7, 3]);
    for (const s of [-1, 1]) fish.quad([s * 0.9, 0.7, -7.3], [s * 0.95, 1.2, -7.1], [s * 1, 1.2, -6.6], [s * 1, 0.7, -6.4]);
    const geometry = fish.build();
    const spots: Array<[number, number, number, number, Color]> = [[235, 24, 25, 1.9, C.cyan], [560, 0, 23, 1.5, C.pink], [1130, -22, 27, 2, C.violet], [1420, 18, 21, 1.3, C.amber], [1965, 24, 26, 1.8, C.green], [2350, 20, 23, 1.5, C.pink], [2790, 25, 26, 1.8, C.cyan]];
    spots.forEach(([s, lat, h, k, color], n) => {
      const m = new Mesh(geometry, hologram(color.clone().multiplyScalar(1.5), null, 1)), i = p.indexAt(s);
      m.position.set(...at(p, i, lat, h)); m.rotation.y = -p.heading[i] + (n % 2 ? 0.5 : -0.5) + Math.PI; m.scale.setScalar(k); m.renderOrder = 3;
      this.group.add(m);
    });
    // Projected adverts floating over the road's edge.
    const map = posters();
    for (const [s, side, k] of [[430, -1, 1], [905, 1, 0], [1290, 1, 2], [2140, -1, 3], [2560, 1, 1], [2890, -1, 0]] as const) {
      const i = p.indexAt(s), g = new PlaneGeometry(9, 18), uv = g.attributes.uv, m = new Mesh(g, hologram(new Color(1.3, 1.3, 1.5), map));
      for (let q = 0; q < uv.count; q++) uv.setX(q, (uv.getX(q) + k) / 4);
      g.setAttribute('color', new BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
      m.position.set(...at(p, i, side * ((side < 0 ? p.wallL : p.wallR)[i] + 7), 14)); m.rotation.y = -p.heading[i] - side * 0.45; m.renderOrder = 3;
      this.group.add(m);
    }
  }

  /** Strings of coloured lamps across the road, the way old neighbourhoods dress up in June. */
  private festoons() {
    const p = this.path, r = rng(13), bulbs = new GeoBuilder(), wire = new GeoBuilder().color(0x0b0d13), inks = [0xff2f7d, 0x19e3ff, 0xffb02e, 0x5dff9b, 0xb86bff];
    for (const [a, b] of [[395, 470], [1125, 1230], [2150, 2260], [2540, 2640], [2760, 2860]]) for (let s = a; s < b; s += 15) {
      const i = p.indexAt(s), j = p.indexAt(s + (r() - 0.5) * 14), wl = p.wallL[i] + 3.5, wr = p.wallR[j] + 3.5, h = 10.5 + r() * 2.5, N = 15;
      const pt = (k: number): P3 => { const t = k / N, [x0, y0, z0] = at(p, i, -wl, h), [x1, y1, z1] = at(p, j, wr, h); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * 2.4, z0 + (z1 - z0) * t]; };
      for (let k = 0; k < N; k++) {
        const A = pt(k), B = pt(k + 1);
        wire.quad([A[0], A[1] - 0.02, A[2]], [B[0], B[1] - 0.02, B[2]], [B[0], B[1] + 0.02, B[2]], [A[0], A[1] + 0.02, A[2]]);
        if (k) bulbs.color(inks[(k + Math.floor(s)) % 5]).blob(A[0], A[1] - 0.22, A[2], 0.15, 0.2, 6, 4);
      }
      this.lights.add(i, ...at(p, i, 0, h - 2.4), this.glow.setRGB(0.8, 0.5, 0.6), 9);
    }
    this.mesh(bulbs.build(), tubes(3)); this.mesh(wire.build(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  }

  /** Air lanes: freight, taxis and the yellow line 28, all moved by the graphics card. */
  private air() {
    const p = this.path, r = rng(28);
    const flow = (m: Material, id: string) => patch(m, 'air' + id, (s) => { s.uniforms.uTime = clock; s.vertexShader = replace(s.vertexShader, [['common', '#include <common>\nuniform float uTime;'], ['project_vertex', `
      vec4 mvPosition; { vec4 w=instanceMatrix*vec4(transformed,1.); vec3 dir=normalize(-instanceMatrix[2].xyz); float seed=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071), run=mod(uTime*(20.+seed*14.)+seed*1500.,1500.)-750.; w.xyz+=dir*run; w.y+=sin(uTime*.7+seed*30.)*.4; mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; }`], ['fog_vertex', '#ifdef USE_FOG\nvFogDir=((instanceMatrix*vec4(position,1.)).xyz+normalize(-instanceMatrix[2].xyz)*(mod(uTime*(20.+fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071)*14.)+fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071)*1500.,1500.)-750.))-cameraPosition;\n#endif']]); });
    const car = new GeoBuilder().color(0x2b3140).hexa([[-0.9, -0.5, -2.6], [0.9, -0.5, -2.6], [1.1, -0.5, 2.4], [-1.1, -0.5, 2.4]], [[-0.5, 0.1, -1.6], [0.5, 0.1, -1.6], [0.8, 0.6, 2.2], [-0.8, 0.6, 2.2]]).build();
    const carLight = new GeoBuilder().color(0xffffff).box(0, -0.2, -2.62, 1.6, 0.14, 0.1).color(0xff1a14).box(0, 0.1, 2.44, 2, 0.14, 0.1).color(0x19b4ff).box(-0.9, -0.56, 0.4, 0.2, 0.08, 3).box(0.9, -0.56, 0.4, 0.2, 0.08, 3).build();
    const tram = new GeoBuilder().color(0xf2b705).box(0, -0.6, 0, 2.6, 1.5, 11).color(0xf6efdc).box(0, 0.75, 0, 2.5, 1.2, 10.8).color(0xf2b705).box(0, 1.5, 0, 2.7, 0.3, 11.2).color(0x20242e).box(0, 1.9, 0, 0.6, 0.6, 5).build();
    const tramLight = new GeoBuilder().color(0xffd9a0); for (let k = 0; k < 7; k++) for (const s of [-1, 1]) tramLight.box(s * 1.27, 0.75, -4.4 + k * 1.46, 0.06, 0.8, 1.15); tramLight.color(0xffffff).box(0, -0.3, -5.55, 1.6, 0.2, 0.1).color(0xff1a14).box(0, -0.3, 5.55, 1.8, 0.16, 0.1).color(0xffb02e).box(0, 1.5, -5.65, 1.8, 0.34, 0.06);
    const lanes: Array<{ s: number; turn: number; h: number; n: number; tram: boolean }> = [{ s: 330, turn: 1.45, h: 17, n: 4, tram: true }, { s: 1015, turn: 1.2, h: 19, n: 4, tram: true }, { s: 2480, turn: 1.7, h: 18, n: 4, tram: true }];
    for (let s = 60; s < p.length; s += 128) lanes.push({ s, turn: 0.6 + r() * 1.9, h: 26 + r() * 40, n: 11, tram: false });
    for (const kind of [true, false]) {
      const list = lanes.filter((l) => l.tram === kind), total = list.reduce((a, l) => a + l.n * (kind ? 1 : 2), 0), body = new InstancedMesh(kind ? tram : car, flow(plain({ flatShading: true, roughness: 0.4 }), 'a'), total), lamp = new InstancedMesh(kind ? tramLight.build() : carLight, flow(tubes(kind ? 1.8 : 4), 'b'), total);
      const m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), v = new Vector3(); let k = 0;
      for (const l of list) for (let j = 0; j < l.n * (kind ? 1 : 2); j++) {
        const i = p.indexAt(l.s), back = !kind && j % 2 ? Math.PI : 0, a = p.heading[i] + l.turn, side = back ? 5 : -5;
        q.setFromAxisAngle(UP, -a + back); v.set(p.x[i] + Math.cos(a) * side + (kind ? 0 : (r() - 0.5) * 3), p.y[i] + l.h + (back ? 3 : 0) + (kind ? 0 : r() * 2), p.z[i] + Math.sin(a) * side + (kind ? j * 0.8 : r() * 3));
        m.compose(v, q, one); body.setMatrixAt(k, m); lamp.setMatrixAt(k++, m);
      }
      for (const o of [body, lamp]) { o.frustumCulled = false; this.group.add(o); }
    }
    // Rails for the trams.
    const rail = new GeoBuilder().color(0x2a2f3c);
    for (const l of lanes.filter((o) => o.tram)) { const i = p.indexAt(l.s), a = p.heading[i] + l.turn, f = [Math.sin(a), -Math.cos(a)], c = [p.x[i] - Math.cos(a) * 5, p.y[i] + l.h + 2.6, p.z[i] - Math.sin(a) * 5]; const e = (d: number, x: number, y: number): P3 => [c[0] + f[0] * d + Math.cos(a) * x, c[1] + y, c[2] + f[1] * d + Math.sin(a) * x]; rail.hexa([e(-750, -0.3, -0.35), e(-750, 0.3, -0.35), e(750, 0.3, -0.35), e(750, -0.3, -0.35)], [e(-750, -0.3, 0.2), e(-750, 0.3, 0.2), e(750, 0.3, 0.2), e(750, -0.3, 0.2)]); }
    this.mesh(rail.build(), plain({ flatShading: true, roughness: 0.5 }));
  }

  /** Start gate with a projected banner. */
  private gantry() {
    const p = this.path, w = Math.max(p.wallL[2], p.wallR[2]) + 1.2, g = new GeoBuilder(), t = new GeoBuilder();
    for (const s of [-1, 1]) { const v = (l: number, h: number, d: number): P3 => { const [x, y, z] = at(p, 2, s * (w + l), h); return [x + p.rz[2] * d, y, z - p.rx[2] * d]; }; g.color(0x252a38).hexa([v(-0.5, 0, -1.4), v(1, 0, -1.4), v(1, 0, 1.4), v(-0.5, 0, 1.4)], [v(-2.4, 9.4, -0.5), v(-1.2, 9.4, -0.5), v(-1.2, 9.4, 0.5), v(-2.4, 9.4, 0.5)]); t.color(s < 0 ? 0x19e3ff : 0xff2f7d).hexa([v(-0.62, 0.2, 1.42), v(-0.42, 0.2, 1.42), v(-0.42, 0.2, 1.5), v(-0.62, 0.2, 1.5)], [v(-2.52, 9.4, 0.52), v(-2.32, 9.4, 0.52), v(-2.32, 9.4, 0.6), v(-2.52, 9.4, 0.6)]); }
    this.mesh(g.build(), plain({ flatShading: true, roughness: 0.4, metalness: 0.5 })); this.mesh(t.build(), tubes(3.5));
    const face = new PlaneGeometry(17, 2.6), m = new Mesh(face, new MeshBasicMaterial({ ...GLOW, map: signTexture(256, 40, '#020409', '#8ff4ff', 'NEO ALFAMA 2096', '#c01560'), color: new Color(1.6, 1.6, 1.7), side: DoubleSide, fog: false }));
    m.position.set(...at(p, 2, 0, 8)); m.rotation.y = -p.heading[2]; this.group.add(m);
    this.lights.add(2, ...at(p, 2, 0, 8), this.glow.copy(C.cyan), 20);
  }

  private makeRain() {
    const r = rng(5), pos = new Float32Array(RAIN * 6), end = new Float32Array(RAIN * 2);
    for (let i = 0; i < RAIN; i++) { const a = [r(), r(), r()]; pos.set(a, i * 6); pos.set(a, i * 6 + 3); end[i * 2 + 1] = 1; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('end', new BufferAttribute(end, 1));
    const m = new LineSegments(g, new ShaderMaterial({
      ...GLOW, uniforms: { uTime: clock, uAt: { value: new Vector3() }, uWind: { value: new Vector3() }, uOn: { value: 1 } },
      vertexShader: `attribute float end; uniform float uTime,uOn; uniform vec3 uAt,uWind; varying float vA; void main(){
        vec3 box=vec3(34.,17.,34.), q=position*box; q.y-=uTime*(24.+position.x*8.); q.x+=uTime*1.5; q=mod(q-uAt,box)-box*.5+uAt; q-=uWind*end; vec4 v=viewMatrix*vec4(q,1.); vA=uOn*(.2+.8*end)*smoothstep(.6,3.,-v.z)*smoothstep(24.,9.,-v.z); gl_Position=projectionMatrix*v; }`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(.42,.55,.75,vA*.32); }',
    }));
    m.frustumCulled = false; m.renderOrder = 4;
    return m;
  }

  private mesh(g: BufferGeometry, m: Material) { const o = new Mesh(g, m); this.group.add(o); return o; }
}
const RAIN = 1500;
