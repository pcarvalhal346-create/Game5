import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, Points, ShaderMaterial } from 'three';
import { TUNING } from '../config/tuning';
import type { Vehicle } from '../vehicle/Vehicle';

const MAX = 360, MARKS = 720;
const SMOKE = new Color('#d8d3cd'), DUST = new Color('#c4a67a'), CHIPS = new Color('#8d8a55'), SPARK = new Color(14, 7, 2);

/** Fixed-size pools: tyre smoke, dust, sparks and skid marks. Nothing is allocated while racing. */
export class Effects {
  readonly group = new Group();
  private readonly pos = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 3);
  private readonly look = new Float32Array(MAX * 2); // size, alpha
  private readonly life = new Float32Array(MAX);
  private readonly full = new Float32Array(MAX);
  private readonly size = new Float32Array(MAX);
  private readonly heavy = new Uint8Array(MAX);
  private next = 0;
  private readonly points: Points<BufferGeometry, ShaderMaterial>;

  private readonly mark = new Float32Array(MARKS * 12);
  private readonly marks: Mesh<BufferGeometry, MeshBasicMaterial>;
  private markNext = 0;
  private readonly last: Float32Array; // per car, two wheels: active, x, y, z, rx, rz
  private readonly emit: Float32Array;

  constructor(cars: number) {
    const g = new BufferGeometry();
    for (const [name, arr, n] of [['position', this.pos, 3], ['color', this.col, 3], ['look', this.look, 2]] as const) g.setAttribute(name, new BufferAttribute(arr, n).setUsage(DynamicDrawUsage));
    this.points = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { scale: { value: 400 } },
      vertexShader: 'attribute vec3 color; attribute vec2 look; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC=color; vA=look.y; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(look.x*scale/max(.1,-m.z),scale*.8); }',
      // Soft puffs, brighter on the sunlit side.
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p=gl_PointCoord-.5; float d=dot(p,p)*4.; if(d>1.||vA<=0.) discard; float a=vA>=1.?1.-d:vA*(1.-d)*(1.-d); gl_FragColor=vec4(vC*(.85-.5*p.y-.25*p.x),a);\n#include <colorspace_fragment>\n}',
    }));
    this.points.frustumCulled = false;
    const m = new BufferGeometry();
    m.setAttribute('position', new BufferAttribute(this.mark, 3).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    m.setIndex(index);
    this.marks = new Mesh(m, new MeshBasicMaterial({ color: 0x14151c, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.marks.frustumCulled = false;
    this.last = new Float32Array(cars * 2 * 6);
    this.emit = new Float32Array(cars);
    this.group.add(this.marks, this.points);
  }

  setScale(pixels: number) { this.points.material.uniforms.scale.value = pixels; }

  reset() {
    this.life.fill(0); this.look.fill(0); this.mark.fill(0); this.last.fill(0); this.emit.fill(0);
    this.marks.geometry.attributes.position.needsUpdate = true;
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: Color, heavy: boolean) {
    const i = this.next; this.next = (i + 1) % MAX;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.life[i] = this.full[i] = life; this.size[i] = size; this.heavy[i] = heavy ? 1 : 0;
  }

  sparks(x: number, y: number, z: number, strength: number) {
    for (let k = 0, n = Math.min(16, 3 + strength); k < n; k++) this.spawn(x, y + 0.5, z, (Math.random() - 0.5) * 9, 1.5 + Math.random() * 4, (Math.random() - 0.5) * 9, 0.25 + Math.random() * 0.35, 0.09, SPARK, true);
  }

  car(index: number, car: Vehicle, dt: number) {
    const surface = car.hit.surface, loose = surface === 'grass' || surface === 'gravel';
    const sliding = !car.airborne && car.speed > 6 && (Math.abs(car.slip) > 0.16 || (car.controls.handbrake && car.speed > 8) || (car.controls.brake > 0.8 && car.forward > 18));
    const launch = car.forward > 0.3 && car.forward < 7 && car.controls.throttle > 0.8;
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
    this.emit[index] += dt * (loose ? Math.min(40, car.speed * 1.3) : sliding ? 46 : launch ? 40 : 0);
    while (this.emit[index] >= 1) {
      this.emit[index]--;
      const s = Math.random() < 0.5 ? -1 : 1;
      const x = car.x - sin * 1.35 + cos * s * 0.8, z = car.z + cos * 1.35 + sin * s * 0.8;
      this.spawn(x, car.y + 0.15, z, car.vx * 0.22 + (Math.random() - 0.5) * 2, 0.7 + Math.random() * 1.3, car.vz * 0.22 + (Math.random() - 0.5) * 2, loose ? 0.55 : 0.8, (loose ? 0.8 : 1) * (0.7 + Math.random() * 0.8), loose ? (surface === 'grass' ? CHIPS : DUST) : SMOKE, false);
    }
    // Skid marks: one quad per ~0.6 m travelled.
    for (let w = 0; w < 2; w++) {
      const o = (index * 2 + w) * 6, s = w ? 1 : -1, l = this.last;
      if (!sliding || loose) { l[o] = 0; continue; }
      const x = car.x - sin * TUNING.collision.carAxle + cos * s * 0.78, z = car.z + cos * TUNING.collision.carAxle + sin * s * 0.78;
      const bank = -(car.hit.nx * cos + car.hit.nz * sin) * s * 0.78;
      const y = car.y + 0.035 + bank;
      if (l[o] && (x - l[o + 1]) ** 2 + (z - l[o + 3]) ** 2 < 0.36) continue;
      if (l[o]) {
        const k = this.markNext * 12, m = this.mark, hx = cos * 0.11, hz = sin * 0.11;
        this.markNext = (this.markNext + 1) % MARKS;
        m[k] = l[o + 1] - l[o + 4]; m[k + 1] = l[o + 2]; m[k + 2] = l[o + 3] - l[o + 5];
        m[k + 3] = l[o + 1] + l[o + 4]; m[k + 4] = l[o + 2]; m[k + 5] = l[o + 3] + l[o + 5];
        m[k + 6] = x - hx; m[k + 7] = y; m[k + 8] = z - hz;
        m[k + 9] = x + hx; m[k + 10] = y; m[k + 11] = z + hz;
        this.marks.geometry.attributes.position.needsUpdate = true;
      }
      l[o] = 1; l[o + 1] = x; l[o + 2] = y; l[o + 3] = z; l[o + 4] = cos * 0.11; l[o + 5] = sin * 0.11;
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.look[i * 2 + 1] = 0; continue; }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.full[i]);
      if (this.heavy[i]) this.vel[i * 3 + 1] -= 14 * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      this.look[i * 2] = this.size[i] * (this.heavy[i] ? 1 : 1 + (1 - t) * 1.9);
      this.look[i * 2 + 1] = this.heavy[i] ? 1 : t * 0.2;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.look.needsUpdate = true;
  }
}
