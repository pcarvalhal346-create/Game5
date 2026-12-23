import { BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, type IUniform } from 'three';
import { GeoBuilder, type P3 } from '../core/GeoBuilder';
import { rng } from '../core/math';
import { natural } from '../render/materials';
import { AIR, COMPOSE } from '../weather/sky.glsl';
import { FARMS, LOOKOUT, STATION, TOWERS, VILLAGE, type Road, type WorldGenerator } from './WorldGenerator';

const WALLS = [0xe8e0d0, 0xd9c7a8, 0xf0ebe0, 0xc9b59a], ROOFS = [0xa4553a, 0x8d4a34, 0xb5633f];

/** Roads, lakes, buildings, poles and everything people left on the land. */
export class Scenery {
  readonly group = new Group();
  private readonly spinners: Array<{ mesh: Mesh; axis: 'x' | 'y' | 'z'; rate: number }> = [];
  private readonly glow: MeshBasicMaterial;
  private readonly beacon: MeshBasicMaterial;
  readonly marker = new Group();
  private readonly markerMat: MeshBasicMaterial;

  constructor(private world: WorldGenerator, sky: Record<string, IUniform>) {
    const solid = natural(new MeshLambertMaterial({ vertexColors: true }), 'solid', { colour: 'diffuseColor.rgb*=mix(1.,.78,uWet);' });
    this.glow = natural(new MeshBasicMaterial({ color: 0x223040 }), 'window');
    this.beacon = natural(new MeshBasicMaterial({ color: 0xff2010 }), 'beacon');
    for (const r of world.roads) this.group.add(this.road(r));
    this.group.add(this.water(sky));
    const g = new GeoBuilder(), lit = new GeoBuilder();
    this.station(g, lit); FARMS.forEach((_f, i) => this.farm(g, lit, i)); this.village(g, lit); this.poles(g); this.lookout(g);
    for (const t of TOWERS) this.tower(g, t.x, t.z, 26);
    for (const [b, m, shadow] of [[g, solid, true], [lit, this.glow, false]] as const) { const mesh = new Mesh(b.build(), m); mesh.castShadow = shadow; mesh.receiveShadow = shadow; this.group.add(mesh); }
    this.group.add(this.bales(solid));
    this.markerMat = natural(new MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, side: 2 }), 'marker', { head: 'varying vec2 vMk;', vertex: 'vMk=uv;', colour: 'diffuseColor.a*=pow(1.-vMk.y,1.8)*(.35+.15*sin(uClock*2.+vMk.y*14.));' });
    const beam = new GeoBuilder(), n = 24; for (let i = 0; i < n; i++) { const p = (k: number, y: number): P3 => [Math.cos((k / n) * 6.2832) * 5, y, Math.sin((k / n) * 6.2832) * 5]; beam.quad(p(i, 0), p(i + 1, 0), p(i + 1, 26), p(i, 26), [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    this.marker.add(new Mesh(beam.build(), this.markerMat)); this.marker.visible = false; this.group.add(this.marker);
  }

  private road(r: Road) {
    const wide = r.half, lats = r.kind === 'asfalto' ? [-wide - 1.4, -wide, -wide * 0.5, 0, wide * 0.5, wide, wide + 1.4] : [-wide - 0.7, -wide * 0.55, 0, wide * 0.55, wide + 0.7], m = lats.length, rows = r.closed ? r.n + 1 : r.n;
    const pos = new Float32Array(rows * m * 3), uv = new Float32Array(rows * m * 2), index: number[] = []; let s = 0;
    for (let i = 0, k = 0; i < rows; i++) {
      const a = i % r.n, b = r.closed ? (a + 1) % r.n : Math.min(a + 1, r.n - 1), c = r.closed ? (a - 1 + r.n) % r.n : Math.max(a - 1, 0), dx = r.x[b] - r.x[c], dz = r.z[b] - r.z[c], q = Math.hypot(dx, dz);
      if (i) { const p = r.closed ? (i - 1) % r.n : i - 1; s += Math.hypot(r.x[a] - r.x[p], r.z[a] - r.z[p]); }
      for (const l of lats) { const x = r.x[a] - (dz / q) * l, z = r.z[a] + (dx / q) * l, edge = Math.abs(l) > wide; pos[k * 3] = x; pos[k * 3 + 1] = this.world.height(x, z) + (edge ? -0.12 : r.kind === 'asfalto' ? 0.06 : 0.035); pos[k * 3 + 2] = z; uv[k * 2] = l; uv[k * 2 + 1] = s; k++; }
      if (i) for (let j = 0; j < m - 1; j++) { const p = (i - 1) * m + j, o = p + m; index.push(p, p + 1, o, p + 1, o + 1, o); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    const tar = r.kind === 'asfalto';
    const mat = natural(new MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: tar ? -4 : -2, transparent: !tar }), tar ? 'tar' : 'dirt', {
      head: 'varying vec2 vR;', vertex: 'vR=uv;',
      colour: tar ? /* glsl */ `
        vec4 n1=texture2D(tGrain,vWPos.xz/3.1), n2=texture2D(tGrain,vWPos.xz/47.); float al=abs(vR.x), fw=fwidth(vR.x)+.01;
        vec3 c=mix(vec3(.083,.083,.09),vec3(.15,.147,.142),n2.r)*(.78+.5*n1.b); c*=1.-.16*smoothstep(.55,.0,abs(al-1.75)); // worn wheel tracks
        c=mix(c,c*.55,smoothstep(.035,.0,abs(sin(vR.y*.031+n2.g*3.)*3.4-vR.x+n1.g*.8)*.12)*.8); // repairs and cracks
        float dash=smoothstep(.075+fw,.075,al)*step(fract(vR.y/9.),.42), side=smoothstep(.06+fw,.06,abs(al-3.42));
        c=mix(c,vec3(.62,.6,.54)*(.7+.4*n1.g),max(dash,side)*(.55+.4*n1.g));
        c=mix(c,vec3(.27,.225,.15)*(.7+.5*n1.g),smoothstep(3.6,3.95,al+n1.g*.35));
        float pud=smoothstep(.62-.24*uWet,.72-.2*uWet,n2.a+.12*n1.r)*smoothstep(.3,.9,uWet)*step(al,3.7);
        diffuseColor.rgb=c*mix(1.,.55,uWet);` : /* glsl */ `
        vec4 n1=texture2D(tGrain,vWPos.xz/4.3), n2=texture2D(tGrain,vWPos.xz/39.); float al=abs(vR.x);
        vec3 c=mix(vec3(.36,.25,.15),vec3(.47,.35,.22),n2.r)*(.62+.7*n1.g); c=mix(c,vec3(.2,.24,.09)*(.7+.6*n1.b),smoothstep(.55,.2,al)*smoothstep(.35,.6,n1.g+n2.g*.4)); c*=1.-.2*smoothstep(.5,.0,abs(al-1.05));
        float pud=smoothstep(.6-.2*uWet,.7-.16*uWet,n2.a+.1*n1.r)*smoothstep(.25,.9,uWet);
        diffuseColor=vec4(c*mix(1.,.58,uWet),smoothstep(2.75,1.9,al+(n1.g-.5)*1.1));`,
      // Wet surfaces mirror the sky, puddles more so; rings show that it is still raining.
      finish: /* glsl */ `
        { vec3 v=normalize(vWPos-cameraPosition); vec2 q=vWPos.xz*2.4; vec2 ci=floor(q), cf=fract(q)-.5; float h=fract(sin(dot(ci,vec2(12.9,78.2)))*43758.5), ph=fract(uClock*1.6+h), rr=length(cf), ring=sin((rr-ph*.5)*50.)*smoothstep(.09,.0,abs(rr-ph*.5))*(1.-ph)*step(h,uFallen);
          vec3 n=normalize(vec3((n1.g-.5)*.10*(1.-pud)+cf.x*ring*1.4,1.,(n1.b-.5)*.10*(1.-pud)+cf.y*ring*1.4)); vec3 rf=reflect(v,n); rf.y=max(rf.y,.02);
          float fr=.03+.97*pow(1.-max(-v.y,0.),4.); vec3 e=textureLod(tEnv,pano(rf),0.).rgb;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,e,fr*uWet*mix(.5,.95,pud)); }`,
    });
    const mesh = new Mesh(g, mat); mesh.receiveShadow = true; return mesh;
  }

  private water(sky: Record<string, IUniform>) {
    const m = natural(new MeshBasicMaterial({ color: 0xffffff }), 'water', {
      uniforms: sky, head: '', colour: '',
      finish: /* glsl */ `{ vec3 v=vWPos-cameraPosition; float d=length(v); v/=d; float w=.35+length(uWind)*.055, t=uClock;
        vec2 a=texture2D(tGrain,vWPos.xz/13.+uWind*t*.002).ag, b=texture2D(tGrain,vWPos.zx/5.3-uWind.yx*t*.004).ga; vec2 k=(a+b-1.)*w*.42/(1.+d*.006); k+=(texture2D(tGrain,vWPos.xz/1.4+t*.13).rb-.5)*uFallen*.22;
        vec3 n=normalize(vec3(k.x,1.,k.y)), r=reflect(v,n); r.y=abs(r.y)+.004; float fr=.04+.96*pow(1.-max(dot(-v,n),0.),4.);
        vec3 deep=mix(vec3(.012,.05,.055),vec3(.04,.1,.085),a.x)*(uZenith.b*1.4+.08)*(.4+.6*vShade), s=skyAt(normalize(r));
        s+=uGlow*pow(max(dot(normalize(r),uSun),0.),260.)*14.*vShade*cloudsAt(uSun).a; gl_FragColor=vec4(mix(deep,s,fr),1.); }`,
    });
    const extra = `${AIR}${COMPOSE}`, compile = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { compile.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('vec3 unpano(vec2 uv)', 'vec3 unused_(vec2 uv)').replace('void main() {', `${extra}\nvoid main() {`); };
    const g = new Group(); for (const l of this.world.lakes) { const mesh = new Mesh(new CircleGeometry(l.r * 1.3, 48).rotateX(-Math.PI / 2), m); mesh.position.set(l.x, l.y, l.z); g.add(mesh); }
    return g;
  }

  /** Low wall of solid posts around a box, so nothing drives through a building. */
  private block(x: number, z: number, turn: number, w: number, d: number, top: number) {
    const r = Math.min(w, d) / 2, long = Math.max(w, d) - 2 * r, n = Math.max(1, Math.ceil(long / r)), c = Math.cos(turn), s = Math.sin(turn);
    for (let i = 0; i <= n; i++) { const t = -long / 2 + (long * i) / n, [a, b] = w > d ? [t, 0] : [0, t]; this.world.addSolid({ x: x + a * c + b * s, z: z - a * s + b * c, r: r * 1.02, top }); }
  }
  private house(g: GeoBuilder, lit: GeoBuilder, x: number, z: number, turn: number, w: number, d: number, h: number, wall: number, roof: number, windows = true) {
    const y = this.world.height(x, z) - 0.3, k = h * 0.42 + 1; for (const b of [g, lit]) b.place(x, y, z, turn);
    g.color(wall).box(0, h / 2 + 0.15, 0, w, h + 0.3, d).color(0x8a8378).box(0, 0.25, 0, w + 0.12, 0.5, d + 0.12);
    const e = 0.45, a = w / 2 + e, b = d / 2 + e, top = h + k + 0.3, low = h + 0.12;
    g.color(wall).tri([-w / 2, h + 0.3, d / 2], [w / 2, h + 0.3, d / 2], [0, top - 0.25, d / 2]).tri([w / 2, h + 0.3, -d / 2], [-w / 2, h + 0.3, -d / 2], [0, top - 0.25, -d / 2]);
    g.color(roof).hexa([[-a, low - 0.1, -b], [0, top - 0.18, -b], [0, top - 0.18, b], [-a, low - 0.1, b]], [[-a, low + 0.1, -b], [0, top, -b], [0, top, b], [-a, low + 0.1, b]]).hexa([[a, low - 0.1, -b], [0, top - 0.18, -b], [0, top - 0.18, b], [a, low - 0.1, b]], [[a, low + 0.1, -b], [0, top, -b], [0, top, b], [a, low + 0.1, b]]);
    if (windows) {
      g.color(0x6e4b34).box(0, 1.35, d / 2 + 0.03, 1, 2.1, 0.08).color(0xb9b1a2).box(w * 0.28, top - 0.4, -d * 0.2, 0.7, 1.5, 0.7);
      for (const s of [-1, 1]) for (const wx of w > 7 ? [-0.32, 0.32] : [-0.3]) { g.color(0xf4efe4).box(wx * w, 1.9, s * (d / 2 + 0.02), 1.3, 1.4, 0.06); lit.box(wx * w, 1.9, s * (d / 2 + 0.05), 1.06, 1.16, 0.04); }
      for (const s of [-1, 1]) { g.color(0xf4efe4).box(s * (w / 2 + 0.02), 1.9, 0, 0.06, 1.4, 1.3); lit.box(s * (w / 2 + 0.05), 1.9, 0, 0.04, 1.16, 1.06); }
    }
    for (const q of [g, lit]) q.place(); this.block(x, z, turn, w, d, h + k);
  }
  private spin(b: GeoBuilder, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', rate: number, turn = 0) { const m = new Mesh(b.build(), natural(new MeshLambertMaterial({ vertexColors: true, side: 2 }), 'spinner')); m.position.set(x, y, z); m.rotation.order = 'YXZ'; m.rotation.y = turn; this.spinners.push({ mesh: m, axis, rate }); this.group.add(m); }
  private tower(g: GeoBuilder, x: number, z: number, h: number) {
    const y = this.world.height(x, z); g.place(x, y, z);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.2832, b = ((k + 1) / 3) * 6.2832, at = (t: number, q: number): P3 => { const r = 1.1 * (1 - q) + 0.22 * q; return [Math.cos(t) * r, q * h, Math.sin(t) * r]; };
      const bar = (p: P3, q: P3, w = 0.05) => g.hexa([[p[0] - w, p[1], p[2] - w], [p[0] + w, p[1], p[2] - w], [p[0] + w, p[1], p[2] + w], [p[0] - w, p[1], p[2] + w]], [[q[0] - w, q[1], q[2] - w], [q[0] + w, q[1], q[2] - w], [q[0] + w, q[1], q[2] + w], [q[0] - w, q[1], q[2] + w]]);
      for (let i = 0; i < 6; i++) { g.color(i % 2 ? 0xe9e6df : 0xc4452f); bar(at(a, i / 6), at(a, (i + 1) / 6), 0.07); bar(at(a, i / 6), at(b, (i + 1) / 6)); } }
    g.color(0xd8d8d8).box(0, h + 1, 0, 0.09, 2.2, 0.09).box(0, h * 0.62, 0.7, 0.9, 0.7, 0.4).color(0x9aa0a6).box(0.9, h - 1, 0, 1.6, 0.06, 0.06).place();
    this.world.addSolid({ x, z, r: 1.2, top: h });
    const cup = new GeoBuilder(); cup.color(0x2c3138); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.2832; cup.place(0, 0, 0, a).box(0.35, 0, 0, 0.7, 0.04, 0.04).blob(0.75, 0, 0, 0.16, 0.16, 6, 4); } this.spin(cup, x, y + h + 2.2, z, 'y', 0.55);
    const lamp = new Mesh(new GeoBuilder().box(0, 0, 0, 0.3, 0.3, 0.3).build(), this.beacon); lamp.position.set(x, y + h + 1.75, z); this.group.add(lamp);
  }
  private farm(g: GeoBuilder, lit: GeoBuilder, i: number) {
    const f = FARMS[i], c = Math.cos(f.turn), s = Math.sin(f.turn), at = (a: number, b: number) => [f.x + a * c + b * s, f.z - a * s + b * c] as const, w = this.world;
    this.house(g, lit, ...at(-14, 4), f.turn, 10, 7, 3.4, WALLS[i % 4], ROOFS[i % 3]);
    this.house(g, lit, ...at(13, -6), f.turn + 1.5708, 17, 10, 5, [0x9c3f2e, 0x7c5a42, 0xa84a35, 0x6f6458][i], 0x6b6f73, false);
    { const [x, z] = at(13, -6), y = w.height(x, z) - 0.3; g.place(x, y, z, f.turn + 1.5708).color(0xeee6d8).box(0, 2, 5.03, 4.2, 4, 0.08).color(0x5b3226).box(-1, 1.9, 5.07, 1.9, 3.7, 0.08).box(1, 1.9, 5.07, 1.9, 3.7, 0.08).place(); }
    for (const k of [0, 1]) { const [x, z] = at(24 + k * 4.6, 7), y = w.height(x, z) - 0.2; g.place(x, y, z).color(0xc9cdd1).frustum(0, 0, 0, 2, 2, 9 + k * 2, 14, false).color(0xaab0b6).frustum(0, 9 + k * 2, 0, 2.05, 0.25, 1.6, 14).place(); w.addSolid({ x, z, r: 2.1, top: 11 }); }
    const [px, pz] = at(-4, -20), py = w.height(px, pz); this.pump(g, px, py, pz, f.turn);
    // Fence around the yard, open toward the track.
    for (let k = 0; k < 22; k++) { const a = (k / 26) * 6.2832 + f.turn + 0.7, x = f.x + Math.cos(a) * 36, z = f.z + Math.sin(a) * 36, a2 = ((k + 1) / 26) * 6.2832 + f.turn + 0.7, x2 = f.x + Math.cos(a2) * 36, z2 = f.z + Math.sin(a2) * 36; const r = w.roadAt(x, z, 8), r2 = w.roadAt((x + x2) / 2, (z + z2) / 2, 8); if (r || r2) continue; const y = w.height(x, z), y2 = w.height(x2, z2); g.place().color(0xa89a84).box(x, y + 0.5, z, 0.14, 1.3, 0.14); for (const h of [0.5, 0.95]) g.hexa([[x, y + h, z], [x2, y2 + h, z2], [x2, y2 + h, z2 + 0.05], [x, y + h, z + 0.05]], [[x, y + h + 0.1, z], [x2, y2 + h + 0.1, z2], [x2, y2 + h + 0.1, z2 + 0.05], [x, y + h + 0.1, z + 0.05]]); }
  }
  /** Wind pump: the rotor turns with the wind. */
  private pump(g: GeoBuilder, x: number, y: number, z: number, turn: number) {
    g.place(x, y, z).color(0x8d9299); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.hexa([[a, 0, b], [a + 0.12, 0, b], [a + 0.12, 0, b + 0.12], [a, 0, b + 0.12]], [[a * 0.15, 9, b * 0.15], [a * 0.15 + 0.1, 9, b * 0.15], [a * 0.15 + 0.1, 9, b * 0.15 + 0.1], [a * 0.15, 9, b * 0.15 + 0.1]]);
    for (const h of [2.5, 5]) { const q = 1 - h / 10.5; g.box(0, h, q, q * 2, 0.07, 0.07).box(0, h, -q, q * 2, 0.07, 0.07).box(q, h, 0, 0.07, 0.07, q * 2).box(-q, h, 0, 0.07, 0.07, q * 2); } g.place();
    const r = new GeoBuilder(); r.color(0xdfe3e6); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.2832, b = a + 0.3, p = (t: number, q: number, d = 0): P3 => [Math.cos(t) * q, Math.sin(t) * q, d]; r.quad(p(a, 0.5), p(b, 0.5, 0.15), p(b, 1.9, 0.35), p(a, 1.9)); } r.color(0x555b61).box(0, 0, 0, 0.4, 0.4, 0.5);
    this.spin(r, x, y + 9.4, z, 'z', 0.22, turn); this.world.addSolid({ x, z, r: 1.3, top: 9 });
  }
  private village(g: GeoBuilder, lit: GeoBuilder) {
    const r = rng(31), w = this.world, road = w.roads[0]; let made = 0;
    for (let i = 0; i < road.n && made < 12; i += 4) {
      if (Math.hypot(road.x[i] - VILLAGE.x, road.z[i] - VILLAGE.z) > 125) continue;
      const j = (i + 1) % road.n, dx = road.x[j] - road.x[i], dz = road.z[j] - road.z[i], q = Math.hypot(dx, dz), side = made % 2 ? 1 : -1, d = 13 + r() * 3, x = road.x[i] - (dz / q) * d * side, z = road.z[i] + (dx / q) * d * side;
      this.house(g, lit, x, z, Math.atan2(dz / q * side, -dx / q * side) + (side > 0 ? 0 : 0), 7.5 + r() * 3, 6.5 + r(), 3 + Math.floor(r() * 2) * 1.6, WALLS[made % 4], ROOFS[made % 3]); made++;
    }
    const x = VILLAGE.x - 34, z = VILLAGE.z + 6, y = w.height(x, z); // bell tower
    g.place(x, y, z, 0.3).color(0xf1ece1).box(0, 6, 0, 4, 12.6, 4).color(0xc9b591).box(0, 9, 0, 4.2, 0.35, 4.2).box(0, 12.2, 0, 4.5, 0.4, 4.5).color(0x46403a).box(0, 10.6, 0, 4.06, 1.9, 1.3).box(0, 10.6, 0, 1.3, 1.9, 4.06).color(0xa4553a).frustum(0, 12.4, 0, 3.1, 0.05, 3.4, 4).place(); this.block(x, z, 0.3, 4, 4, 14);
  }
  private station(g: GeoBuilder, lit: GeoBuilder) {
    const { x, z } = STATION, w = this.world, y = w.height(x, z) - 0.05, white = 0xe9ecec, steel = 0x7d8a92, deck = 0xb4b7b3; for (const b of [g, lit]) b.place(x, y, z);
    g.color(deck).box(-4, 0.06, 4, 46, 0.14, 32);
    // Laboratory: long low volume, raised observation room, open garage.
    g.color(white).box(-2, 1.9, -9, 20, 3.8, 9).color(steel).box(-2, 3.95, -9, 21, 0.35, 10).color(white).box(-7, 5.6, -10, 8, 3, 6.4).color(steel).box(-7, 7.3, -10, 8.8, 0.3, 7.2);
    g.color(0xd2653a).box(-2, 0.75, -4.46, 20.04, 0.3, 0.06).color(0x3a444c).box(4.5, 1.35, -4.46, 1.5, 2.5, 0.08);
    lit.box(-5.5, 2.1, -4.45, 11, 1.2, 0.06).box(-7, 5.8, -6.78, 7, 1.6, 0.06).box(-11.02, 5.8, -10, 0.06, 1.6, 5.4).box(-2.98, 5.8, -10, 0.06, 1.6, 5.4);
    g.color(white).box(14.2, 2.1, -9, 0.4, 4.2, 9).box(22.8, 2.1, -9, 0.4, 4.2, 9).box(18.5, 2.1, -13.3, 9, 4.2, 0.4).color(steel).box(18.5, 4.35, -9, 9.8, 0.35, 10).color(0x565f66).box(18.5, 0.16, -9, 8.4, 0.06, 8.6); lit.box(18.5, 3.95, -9, 5, 0.08, 0.4);
    g.color(0xaeb4b8).frustum(2.5, 4.1, -10, 1.1, 0.9, 1.6, 12).color(white).blob(2.5, 7.1, -10, 1.9, 1.9, 14, 9); // radar dome
    for (const [a, b] of [[-19, 8], [-16, 12]]) g.color(0xf5f5f2).box(a, 1.25, b, 0.7, 0.8, 0.7).color(0x9da3a6).box(a, 0.5, b, 0.1, 1, 0.1); // instrument shelters
    g.color(0x8b9196).box(12, 1.6, 15, 0.12, 3.2, 0.12).box(18, 1.6, 15, 0.12, 3.2, 0.12); for (const b of [g, lit]) b.place();
    this.block(x - 2, z - 9, 0, 20, 9, 8); this.block(x + 14.2, z - 9, 0, 0.6, 9, 4); this.block(x + 22.8, z - 9, 0, 0.6, 9, 4); this.block(x + 18.5, z - 13.3, 0, 9, 0.6, 4);
    const sign = new Mesh(new PlaneGeometry(6, 1.5), natural(new MeshLambertMaterial({ map: label('ESTAÇÃO ZÉFIRO', 'OBSERVATÓRIO DE TEMPESTADES'), side: 2 }), 'sign')); sign.position.set(x + 15, y + 2.9, z + 15); this.group.add(sign);
    this.tower(g, x - 21, z - 10, 19);
  }
  private lookout(g: GeoBuilder) {
    const { x, z } = LOOKOUT, w = this.world, y = w.height(x, z); g.place(x, y, z, -0.5).color(0x9d8f78);
    for (let k = -3; k <= 3; k++) { g.box(k * 2, 0.45, -9, 0.16, 1.1, 0.16); } g.box(0, 0.9, -9, 12.2, 0.1, 0.1).box(0, 0.5, -9, 12.2, 0.08, 0.08).color(0x7e6a50).box(6, 0.5, -4, 2.2, 0.1, 0.5).box(5.2, 0.24, -4, 0.12, 0.48, 0.45).box(6.8, 0.24, -4, 0.12, 0.48, 0.45).place();
    const s = new Mesh(new PlaneGeometry(3, 0.75), natural(new MeshLambertMaterial({ map: label('EIRA VELHA', 'MIRADOURO'), side: 2 }), 'sign')); s.position.set(x - 9, y + 1.9, z - 4); s.rotation.y = -0.6; this.group.add(s); g.place(x - 9, y, z - 4).color(0x7e6a50).box(0, 0.8, 0, 0.1, 1.6, 0.1).place();
  }
  private poles(g: GeoBuilder) {
    const w = this.world, r = w.roads[0], wire: number[] = []; let last: number[][] | null = null;
    for (let i = 0; i < r.n; i += 7) {
      const j = (i + 1) % r.n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], q = Math.hypot(dx, dz), x = r.x[i] + (dz / q) * -7.4, z = r.z[i] + (dx / q) * 7.4, y = w.height(x, z), t = Math.atan2(-dz, dx);
      g.place(x, y, z, t).color(0x6f5b49).frustum(0, -0.4, 0, 0.17, 0.11, 8.4, 6).box(0, 7.4, 0, 0.12, 0.14, 2.2).color(0xcfd6d8); for (const o of [-0.95, 0, 0.95]) g.box(0, 7.58, o, 0.09, 0.2, 0.09); g.place(); w.addSolid({ x, z, r: 0.25, top: 8 });
      const tips = [-0.95, 0, 0.95].map((o) => [x + Math.sin(t) * o, y + 7.68, z + Math.cos(t) * o]);
      if (last) tips.forEach((b, k) => { const a = last![k]; for (let s = 0; s < 6; s++) for (const v of [s / 6, (s + 1) / 6]) wire.push(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v - 0.75 * 4 * v * (1 - v), a[2] + (b[2] - a[2]) * v); });
      last = tips;
    }
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(wire), 3)); this.group.add(new LineSegments(geo, natural(new LineBasicMaterial({ color: 0x1b1d20 }), 'wire')));
  }
  private bales(m: MeshLambertMaterial) {
    const g = new GeoBuilder(), w = this.world, r = rng(12), list: Matrix4[] = []; g.color(0xc7a45e); const n = 12, p = (i: number, x: number): P3 => [x, Math.cos((i / n) * 6.2832) * 0.85 + 0.8, Math.sin((i / n) * 6.2832) * 0.85];
    g.center = [0, 0.8, 0]; for (let i = 0; i < n; i++) { g.color(i % 2 ? 0xc7a45e : 0xb9954f).quad(p(i, -0.7), p(i + 1, -0.7), p(i + 1, 0.7), p(i, 0.7)); g.color(0xd9bb78).tri([-0.7, 0.8, 0], p(i, -0.7), p(i + 1, -0.7)).tri([0.7, 0.8, 0], p(i, 0.7), p(i + 1, 0.7)); }
    for (let k = 0; k < 9000 && list.length < 260; k++) { const x = (r() - 0.5) * 2900, z = (r() - 0.5) * 2900; if (w.field(x, z) !== 'restolho' || w.forest(x, z) > 0 || !w.free(x, z, 9)) continue; const t = r() * 6.28; list.push(new Matrix4().makeRotationY(t).setPosition(x, w.height(x, z), z)); w.addSolid({ x, z, r: 0.95, top: 1.6 }); }
    const mesh = new InstancedMesh(g.build(), m, list.length); list.forEach((x, i) => mesh.setMatrixAt(i, x)); mesh.castShadow = true; mesh.frustumCulled = false; return mesh;
  }

  /** Column of light over the place to go. */
  mark(at: { x: number; z: number } | null) { this.marker.visible = !!at; if (at) this.marker.position.set(at.x, this.world.height(at.x, at.z), at.z); }
  update(dt: number, wind: number, dark: number, clock: number) {
    for (const s of this.spinners) s.mesh.rotation[s.axis] += dt * wind * s.rate * 1.6;
    this.glow.color.lerpColors(GLASS, WARM, dark); this.beacon.color.setRGB(3.2, 0.12, 0.06).multiplyScalar(0.12 + (clock % 2 < 1 ? 1 : 0) * (0.35 + dark));
    this.markerMat.color.set(0xffb347).multiplyScalar(1.4 - dark * 0.7);
  }
}
const GLASS = new Color(0x24333d), WARM = new Color(2.6, 1.7, 0.85);


function label(title: string, small: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#1f3a45'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#e8e2d0'; g.lineWidth = 4; g.strokeRect(8, 8, 496, 112); g.fillStyle = '#f2ecdc'; g.textAlign = 'center'; g.font = '700 50px "Avenir Next","Helvetica Neue",Arial,sans-serif'; g.fillText(title, 256, 66); g.font = '500 22px "Avenir Next","Helvetica Neue",Arial,sans-serif'; g.fillStyle = '#f0a860'; g.fillText(small, 256, 100);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
