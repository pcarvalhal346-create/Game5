import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { GeoBuilder, type P3 } from '../core/GeoBuilder';
import { rampHeight, type Bottle } from '../track/stunts';
import type { TrackPath } from '../track/TrackPath';

const BLUE = new Color(0.25, 2.2, 5), PINK = new Color(4.6, 0.5, 2.6), Y = new Vector3(0, 1, 0);

/** Ramps with running chevrons, and the floating nitro bottles. */
export class Stunts {
  readonly group = new Group();
  private readonly arrows: Array<{ m: MeshBasicMaterial; k: number; base: Color }> = [];
  private readonly shells: InstancedMesh; private readonly cores: InstancedMesh;
  private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly p = new Vector3(); private readonly one = new Vector3();

  constructor(path: TrackPath, bottles: readonly Bottle[]) {
    const RAMPS = path.def.ramps, solid = new GeoBuilder(), at = (s: number, lat: number, lift: number): P3 => { const o = path.pointAt(s, lat, { x: 0, y: 0, z: 0 }); return [o.x, o.y + lift, o.z]; };
    const paint: GeoBuilder[] = Array.from({ length: 5 * RAMPS.length }, () => new GeoBuilder().color(0xffffff));
    RAMPS.forEach((r, n) => {
      const N = 12, s0 = r.s, a = r.lat - r.half, b = r.lat + r.half, h = (k: number) => rampHeight(r, k / N);
      const mid = at(s0 + r.length * 0.55, r.lat, -1);
      solid.center = mid;
      for (let k = 0; k < N; k++) {
        const s = s0 + (k / N) * r.length, e = s0 + ((k + 1) / N) * r.length, u = h(k), v = h(k + 1);
        solid.color(0x1a1d25).quad(at(s, a, u), at(s, b, u), at(e, b, v), at(e, a, v));
        for (const [x, y] of [[a, 1], [b, -1]] as const) {
          solid.color(0x3a404d).quad(at(s, x, -0.1), at(s, x, u), at(e, x, v), at(e, x, -0.1));
          solid.color(k % 2 ? 0xffc21a : 0x101218).quad(at(s, x, u + 0.012), at(s, x + 0.22 * y, u + 0.012), at(e, x + 0.22 * y, v + 0.012), at(e, x, v + 0.012));
        }
      }
      const e = s0 + r.length;
      solid.center = at(e - 1, r.lat, 0.6);
      solid.color(0x101218).quad(at(e, a, -0.1), at(e, b, -0.1), at(e, b, h(N)), at(e, a, h(N)));
      for (let k = 0; k < 5; k++) { // chevrons painted on the deck
        const g = paint[n * 5 + k], t0 = 0.1 + k * 0.17, w = r.half * 0.62;
        const q = (t: number, lat: number) => at(s0 + t * r.length, r.lat + lat, rampHeight(r, t) + 0.03);
        g.center = mid;
        for (const y of [-1, 1]) g.quad(q(t0, y * w), q(t0 + 0.07, y * w), q(t0 + 0.15, 0), q(t0 + 0.08, 0));
      }
    });
    const body = new Mesh(solid.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 }));
    body.castShadow = body.receiveShadow = true;
    this.group.add(body);
    paint.forEach((g, i) => { const base = RAMPS[Math.floor(i / 5)].roll ? PINK : BLUE, m = new MeshBasicMaterial({ color: base.clone() }); this.arrows.push({ m, k: i % 5, base }); this.group.add(new Mesh(g.build(), m)); });

    const shell = new GeoBuilder().color(0x2b303b).frustum(0, -0.62, 0, 0.27, 0.27, 0.14, 14).frustum(0, 0.4, 0, 0.27, 0.12, 0.16, 14).color(0xc9ced8).frustum(0, 0.56, 0, 0.09, 0.09, 0.16, 10).color(0x2b303b).frustum(0, -0.02, 0, 0.275, 0.275, 0.07, 14);
    const core = new GeoBuilder().color(0xffffff).frustum(0, -0.48, 0, 0.25, 0.25, 0.88, 14);
    this.shells = new InstancedMesh(shell.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.8 }), bottles.length);
    this.cores = new InstancedMesh(core.build(), new MeshBasicMaterial({ color: BLUE }), bottles.length);
    for (const i of [this.shells, this.cores]) { i.instanceMatrix.setUsage(DynamicDrawUsage); i.frustumCulled = false; this.group.add(i); }
  }

  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); } if (o instanceof InstancedMesh) o.dispose(); }); }

  update(time: number, bottles: readonly Bottle[]) {
    for (const a of this.arrows) a.m.color.copy(a.base).multiplyScalar(0.35 + 0.9 * Math.max(0, Math.sin(time * 9 - a.k * 1.1)));
    bottles.forEach((b, i) => {
      const k = b.wait > 0 ? 0 : 1.15;
      this.p.set(b.x, b.y + Math.sin(time * 2.6 + i) * 0.1, b.z); this.q.setFromAxisAngle(Y, time * 2.4 + i); this.one.setScalar(k);
      this.m.compose(this.p, this.q, this.one);
      this.shells.setMatrixAt(i, this.m); this.cores.setMatrixAt(i, this.m);
    });
    this.shells.instanceMatrix.needsUpdate = this.cores.instanceMatrix.needsUpdate = true;
  }
}
