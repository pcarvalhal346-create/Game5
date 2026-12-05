import * as THREE from 'three';
import particleVert from '../shaders/particle.vert.glsl?raw';
import particleFrag from '../shaders/particle.frag.glsl?raw';

/**
 * CPU particle system rendered as a single Points draw call.
 * Fixed capacity, struct-of-arrays storage, zero allocations per frame.
 */
export class ParticleSystem {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private sa: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private cursor = 0;
  private alive = 0;
  readonly material: THREE.ShaderMaterial;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private saAttr: THREE.BufferAttribute;
  /** Global multiplier, lowered in "reduced effects" / low quality. */
  density = 1;

  constructor(readonly capacity: number) {
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.sa = new Float32Array(capacity * 2);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.saAttr = new THREE.BufferAttribute(this.sa, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aColor', this.colAttr);
    g.setAttribute('aSizeAlpha', this.saAttr);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPointScale: { value: 1000 } },
      vertexShader: particleVert,
      fragmentShader: particleFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, drag = 1.5, gravity = 0): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.col[i3] = r;
    this.col[i3 + 1] = g;
    this.col[i3 + 2] = b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.drag[i] = drag;
    this.grav[i] = gravity;
  }

  /** Radial burst. */
  burst(x: number, y: number, count: number, speed: number, life: number, size: number, r: number, g: number, b: number, gravity = 0, spread = Math.PI * 2, dir = 0): void {
    const n = Math.max(1, Math.round(count * this.density));
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.spawn(x, y, (Math.random() - 0.5) * 0.4, Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * s * 0.4, life * (0.6 + Math.random() * 0.4), size * (0.6 + Math.random() * 0.6), r, g, b, 2, gravity);
    }
  }

  update(dt: number): void {
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) {
        if (this.sa[i * 2 + 1] !== 0) {
          this.sa[i * 2] = 0;
          this.sa[i * 2 + 1] = 0;
        }
        continue;
      }
      alive++;
      this.life[i] -= dt;
      const i3 = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= k;
      this.vel[i3 + 1] = this.vel[i3 + 1] * k + this.grav[i] * dt;
      this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.sa[i * 2] = this.size[i] * (0.4 + 0.6 * t);
      this.sa[i * 2 + 1] = t * t;
    }
    if (alive > 0 || this.alive > 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      this.saAttr.needsUpdate = true;
    }
    this.alive = alive;
  }

  clear(): void {
    this.life.fill(0);
    this.cursor = 0;
  }

  set pointScale(v: number) {
    this.material.uniforms.uPointScale.value = v;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
