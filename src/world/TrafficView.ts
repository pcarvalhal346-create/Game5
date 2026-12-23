import { Color, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { TUNING } from '../config/tuning';
import { GeoBuilder } from '../core/GeoBuilder';
import { clamp, lerp, mod } from '../core/math';
import { SIZES, type Civilian, type Traffic } from '../race/Traffic';
import type { TrackPath } from '../track/TrackPath';
import { tubes } from './city/neon';

const TINTS = [0xc9cdd6, 0xf2b705, 0x3a86a8, 0xb8434e, 0x5a6070, 0x2f7d6b].map((c) => new Color(c));

/** Hover traffic: three shapes, one instanced pair each (body and lights). */
export class TrafficView {
  readonly group = new Group();
  private readonly kinds: Array<{ body: InstancedMesh; lamp: InstancedMesh; list: Civilian[] }> = [];
  private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly e = new Euler(); private readonly v = new Vector3(); private readonly one = new Vector3(1, 1, 1);

  constructor(private path: TrackPath, traffic: Traffic) {
    SIZES.forEach(([l, w], kind) => {
      const list = traffic.list.filter((c) => c.kind === kind);
      if (!list.length) return;
      const g = new GeoBuilder(), t = new GeoBuilder(), dark = 0x171a22, white = 0xffffff;
      const h = [1.25, 2.1, 3.3][kind], f = 0.42; // body height and hover gap
      if (kind === 0) { // taxi: wedge nose, glass bubble, open tail
        g.color(white).hexa([[-w * 0.7, f, -l], [w * 0.7, f, -l], [w, f, -l * 0.3], [-w, f, -l * 0.3]], [[-w * 0.6, f + 0.3, -l], [w * 0.6, f + 0.3, -l], [w, f + 0.62, -l * 0.3], [-w, f + 0.62, -l * 0.3]]);
        g.hexa([[-w, f, -l * 0.3], [w, f, -l * 0.3], [w * 0.92, f + 0.12, l], [-w * 0.92, f + 0.12, l]], [[-w, f + 0.62, -l * 0.3], [w, f + 0.62, -l * 0.3], [w * 0.94, f + 0.74, l], [-w * 0.94, f + 0.74, l]]);
        g.color(0x22303e).hexa([[-w * 0.72, f + 0.42, -l * 0.62], [w * 0.72, f + 0.42, -l * 0.62], [w * 0.8, f + 0.68, l * 0.7], [-w * 0.8, f + 0.68, l * 0.7]], [[-w * 0.5, h + 0.18, -l * 0.08], [w * 0.5, h + 0.18, -l * 0.08], [w * 0.54, h + 0.16, l * 0.34], [-w * 0.54, h + 0.16, l * 0.34]]);
        g.color(white).box(0, h + 0.2, l * 0.13, w * 1.05, 0.05, l * 0.46); for (const s of [-1, 1]) g.hexa([[s * w * 0.9, f + 0.6, l * 0.5], [s * w * 0.95, f + 0.6, l * 0.5], [s * w * 0.95, f + 0.6, l], [s * w * 0.9, f + 0.6, l]], [[s * w * 0.98, f + 1.05, l * 0.8], [s * w * 1.02, f + 1.05, l * 0.8], [s * w * 1.02, f + 1.05, l * 1.04], [s * w * 0.98, f + 1.05, l * 1.04]]);
      } else {
        const cab = kind === 1 ? 0.62 : 0.74;
        g.color(white).hexa([[-w, f, -l], [w, f, -l], [w, f, l], [-w, f, l]], [[-w, f + 0.7, -l], [w, f + 0.7, -l], [w, f + 0.7, l], [-w, f + 0.7, l]]);
        g.color(kind === 2 ? 0x59606e : white).hexa([[-w, f + 0.7, -l * cab], [w, f + 0.7, -l * cab], [w, f + 0.7, l], [-w, f + 0.7, l]], [[-w * 0.94, h, -l * (cab - 0.16)], [w * 0.94, h, -l * (cab - 0.16)], [w * 0.94, h, l], [-w * 0.94, h, l]]);
        g.color(dark).hexa([[-w * 0.92, f + 0.7, -l * 0.98], [w * 0.92, f + 0.7, -l * 0.98], [w * 0.98, f + 0.7, -l * cab], [-w * 0.98, f + 0.7, -l * cab]], [[-w * 0.86, h * 0.86, -l * 0.86], [w * 0.86, h * 0.86, -l * 0.86], [w * 0.9, h * 0.94, -l * cab], [-w * 0.9, h * 0.94, -l * cab]]);
        if (kind === 2) for (let k = 0; k < 5; k++) g.color(0x3c4250).box(0, h * 0.6, -l * 0.4 + k * l * 0.32, w * 2.06, h * 0.7, 0.16);
      }
      g.color(dark).box(0, f - 0.08, 0, w * 1.7, 0.16, l * 1.7);
      // Running strips along the flanks, so the shape reads at night.
      t.color([0x19e3ff, 0xffb02e, 0xff2f7d][kind]); for (const s of [-1, 1]) t.box(s * (w + 0.005), f + 0.36, 0, 0.03, 0.05, l * 1.84);
      if (kind === 2) { t.box(0, h - 0.12, l + 0.02, w * 1.8, 0.05, 0.04); for (const s of [-1, 1]) t.box(s * w * 0.95, h - 0.1, l * 0.12, 0.03, 0.05, l * 1.6); }
      if (kind) { // rear doors: seam, handles and warning stripes
        const z = l + 0.015, y0 = f + 0.62, tall = h - y0 - 0.25;
        g.color(dark).box(0, y0 + tall / 2, z, 0.04, tall, 0.03); for (const s of [-1, 1]) g.color(0x9aa2b2).box(s * w * 0.16, y0 + tall * 0.45, z, 0.05, tall * 0.4, 0.05);
        g.color(dark).box(0, f + 0.2, z, w * 1.9, 0.3, 0.04);
        t.color(0xffa01e); for (let k = -2; k <= 2; k++) { const x = k * w * 0.36; t.quad([x - 0.12, f + 0.1, z + 0.03], [x + 0.02, f + 0.1, z + 0.03], [x + 0.14, f + 0.3, z + 0.03], [x, f + 0.3, z + 0.03]); }
      }
      // Hover pads, tail bar, headlights.
      t.color(0x19b4ff); for (const s of [-1, 1]) for (const z of [-0.6, 0.6]) t.box(s * w * 0.62, f - 0.18, z * l, w * 0.5, 0.05, l * 0.4);
      t.color(0xff1a10); if (kind === 0) for (const s of [-1, 1]) t.box(s * w * 0.62, f + 0.42, l + 0.02, w * 0.62, 0.09, 0.05); else t.box(0, f + 0.42, l + 0.02, w * 1.8, 0.09, 0.05); if (kind) for (const s of [-1, 1]) t.box(s * w * 0.92, h * 0.62, l + 0.02, 0.07, h * 0.45, 0.05);
      t.color(0xfff2d8); for (const s of [-1, 1]) t.box(s * w * 0.62, f + 0.32, -l - 0.01, w * 0.42, 0.1, 0.06);
      if (kind === 0) t.color(0xffb02e).box(0, h + 0.24, l * 0.22, 0.62, 0.14, 0.24);
      const body = new InstancedMesh(g.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2 }), list.length), lamp = new InstancedMesh(t.build(), tubes(2.6), list.length);
      list.forEach((_, i) => body.setColorAt(i, TINTS[(i * 2 + kind * 3) % TINTS.length]));
      body.castShadow = true;
      for (const o of [body, lamp]) { o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; this.group.add(o); }
      this.kinds.push({ body, lamp, list });
    });
  }

  update(alpha: number, time: number) {
    const p = this.path, L = p.length, T = TUNING.traffic;
    for (const { body, lamp, list } of this.kinds) {
      list.forEach((c, i) => {
        const s = c.prevS + (mod(c.hit.s - c.prevS + L / 2, L) - L / 2) * alpha, h = p.headingAt(s), t = c.wreck > 0 ? T.wreck - c.wreck : 0;
        // Swept aside: up and over the barrier, tumbling.
        const out = t * c.push * c.side, lift = t ? Math.max(-30, t * (6 + c.push * 0.5) - 9 * t * t) : Math.sin(time * 2.3 + i * 2) * 0.05;
        p.pointAt(s, c.hit.lat + out, this.v); this.v.y += lift;
        const slope = p.slope[p.indexAt(s)];
        this.e.set(t ? t * 3.1 : Math.atan(slope), -h + t * 2.2 * c.side, t ? -t * 4.6 * c.side : 0, 'YXZ');
        this.m.compose(this.v, this.q.setFromEuler(this.e), this.one.setScalar(t ? clamp(lerp(1.4, 0, t / T.wreck), 0, 1) : 1));
        body.setMatrixAt(i, this.m); lamp.setMatrixAt(i, this.m);
      });
      body.instanceMatrix.needsUpdate = lamp.instanceMatrix.needsUpdate = true;
    }
  }
  dispose() { this.group.removeFromParent(); for (const { body, lamp } of this.kinds) for (const o of [body, lamp]) { o.geometry.dispose(); (o.material as MeshStandardMaterial).dispose(); o.dispose(); } }
}
