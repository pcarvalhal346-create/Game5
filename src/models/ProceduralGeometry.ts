import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/Random';

/**
 * Procedural geometry for every obstacle and prop. All shapes are generated in
 * "unit" space (radius 1, length 1) and scaled per instance, so a handful of
 * shared geometries covers every obstacle in the game.
 */

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux), uy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux), uy),
    uz,
  ) * 2 - 1;
}

/** Lathe-like tapered shape with noise. profile(t) returns radius at height t (0..1). */
function tapered(
  radial: number,
  rings: number,
  y0: number,
  y1: number,
  profile: (t: number) => number,
  jag: number,
  seed: number,
  bend = 0,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const y = y0 + (y1 - y0) * t;
    const rad = profile(t);
    const bx = bend * t * t;
    for (let s = 0; s < radial; s++) {
      const a = (s / radial) * Math.PI * 2 + (r % 2) * (Math.PI / radial) * 0.5;
      const n = noise3(Math.cos(a) * 1.7 + seed, y * 2.6, Math.sin(a) * 1.7 - seed);
      const rr = rad * (1 + n * jag);
      pos.push(Math.cos(a) * rr + bx, y, Math.sin(a) * rr);
    }
  }
  // Tip vertex.
  const tip = pos.length / 3;
  pos.push(bend, y1 + 0.001, 0);
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radial; s++) {
      const a = r * radial + s;
      const b = r * radial + ((s + 1) % radial);
      const c = (r + 1) * radial + s;
      const d = (r + 1) * radial + ((s + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  }
  for (let s = 0; s < radial; s++) idx.push(rings * radial + s, tip, rings * radial + ((s + 1) % radial));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function spikeGeometry(variant: number): THREE.BufferGeometry {
  const seed = variant * 13.37 + 1;
  if (variant === 3) {
    // Icicle: smooth, glassy, very sharp.
    return tapered(10, 10, -0.6, 1, (t) => (t < 0.375 ? 1.05 : Math.pow(1 - (t - 0.375) / 0.625, 1.25) * 1.05), 0.06, seed);
  }
  const jag = [0.22, 0.32, 0.18][variant] ?? 0.22;
  const radial = [7, 6, 9][variant] ?? 7;
  const bend = [0.06, -0.1, 0.12][variant] ?? 0;
  return tapered(radial, 9, -0.6, 1, (t) =>
    t < 0.375 ? 1.1 : Math.pow(1 - (t - 0.375) / 0.625, 0.95) * (1 + 0.08 * Math.sin(t * 20 + variant)), jag, seed, bend);
}

export function columnGeometry(variant: number): THREE.BufferGeometry {
  const seed = variant * 7.1 + 3;
  if (variant === 2) {
    // Ancient ruin pillar: fluted shaft with stacked drums and a capital.
    const parts: THREE.BufferGeometry[] = [];
    const shaft = new THREE.CylinderGeometry(0.82, 0.82, 1.5, 12, 6, false);
    const p = shaft.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const a = Math.atan2(z, x);
      const flute = 1 - 0.07 * Math.max(0, Math.cos(a * 12));
      const drum = 1 - 0.05 * Math.pow(Math.abs(Math.sin((y + 0.75) * Math.PI * 2.5)), 8);
      const chip = 1 + noise3(x * 3, y * 3, z * 3) * 0.05;
      p.setXYZ(i, x * flute * drum * chip, y, z * flute * drum * chip);
    }
    shaft.translate(0, 0.15, 0);
    parts.push(shaft.toNonIndexed());
    const capital = new THREE.BoxGeometry(2.1, 0.22, 2.1, 2, 1, 2);
    capital.translate(0, 0.89, 0);
    parts.push(capital.toNonIndexed());
    const base = new THREE.CylinderGeometry(1.0, 1.05, 0.2, 12);
    base.translate(0, -0.5, 0);
    parts.push(base.toNonIndexed());
    for (const g of parts) g.deleteAttribute('uv');
    const merged = mergeGeometries(parts.map((g) => { g.deleteAttribute('normal'); return g; }));
    merged.computeVertexNormals();
    return merged;
  }
  const g = tapered(10, 8, -0.6, 1, (t) => (t > 0.94 ? 0.9 : 1 + 0.08 * Math.sin(t * 14 + seed)), variant === 1 ? 0.2 : 0.12, seed);
  // Broken, jagged end.
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.95) p.setY(i, 1 + noise3(p.getX(i) * 4, 0, p.getZ(i) * 4) * 0.06 - 0.03);
  }
  g.computeVertexNormals();
  return g;
}

export function crystalGeometry(variant: number): THREE.BufferGeometry {
  const sides = variant === 0 ? 6 : 5;
  const shaftTop = variant === 0 ? 0.72 : 0.6;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -0.4), new THREE.Vector2(1, -0.4), new THREE.Vector2(1, shaftTop), new THREE.Vector2(0, 1)];
  const g = new THREE.LatheGeometry(pts, sides);
  const ng = g.toNonIndexed();
  ng.deleteAttribute('uv');
  ng.computeVertexNormals();
  return ng;
}

export function boulderGeometry(variant: number): THREE.BufferGeometry {
  if (variant === 3) {
    const g = new THREE.OctahedronGeometry(1.05, 0);
    g.computeVertexNormals();
    return g;
  }
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seed = variant * 5.3;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise3(x * 1.6 + seed, y * 1.6, z * 1.6) * 0.18 + noise3(x * 4 + seed, y * 4, z * 4) * 0.06;
    const flat = variant === 1 ? 0.85 : 1;
    const k = 1.06 + n;
    p.setXYZ(i, x * k, y * k * flat, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function slabGeometry(variant: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(2, 2, 2, 10, 10, 3);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seed = variant * 3.1 + 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise3(x * 2.2 + seed, y * 2.2, z * 2.2) * 0.07 + noise3(x * 6, y * 6 + seed, z * 6) * 0.025;
    p.setXYZ(i, x * (1.03 + n), y * (1.03 + n), z * (0.9 + n));
  }
  g.computeVertexNormals();
  return g;
}

export function vineGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(77 + variant);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector3(Math.sin(t * 7 + variant * 2) * 0.6 * t, -t, Math.cos(t * 5) * 0.3));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.TubeGeometry(curve, 24, 1, 5, false);
  tube.deleteAttribute('uv');
  // Taper the tube towards its end and add knots.
  const p = tube.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = -y;
    const c = curve.getPointAt(Math.min(1, Math.max(0, t)));
    const k = (1 - t * 0.45) * (1 + 0.35 * Math.max(0, Math.sin(t * 40 + rng.next())));
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, y, c.z + (p.getZ(i) - c.z) * k);
  }
  tube.computeVertexNormals();
  // Bulb at the end.
  const bulb = new THREE.SphereGeometry(1.9, 8, 6);
  bulb.deleteAttribute('uv');
  const end = curve.getPointAt(1);
  bulb.scale(1, 0.12, 1);
  bulb.translate(end.x, -0.94, end.z);
  const merged = mergeGeometries([tube.toNonIndexed(), bulb.toNonIndexed()]);
  merged.computeVertexNormals();
  return merged;
}

export function mushroomGeometry(variant: number): THREE.BufferGeometry {
  const stem = tapered(8, 6, -0.4, 0.8, (t) => 0.26 - 0.08 * t + 0.04 * Math.sin(t * 9), 0.1, variant);
  const capPts: THREE.Vector2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 0.5;
    capPts.push(new THREE.Vector2(Math.cos(a) * (variant === 0 ? 1 : 0.85), 0.74 + Math.sin(a) * (variant === 0 ? 0.26 : 0.32)));
  }
  capPts.unshift(new THREE.Vector2(0.25, 0.7));
  capPts.unshift(new THREE.Vector2(0.0, 0.7));
  capPts.reverse();
  const cap = new THREE.LatheGeometry(capPts, 14);
  cap.deleteAttribute('uv');
  const merged = mergeGeometries([stem.toNonIndexed(), cap.toNonIndexed()].map((g) => { g.deleteAttribute('normal'); return g; }));
  merged.computeVertexNormals();
  return merged;
}

/** Spider web as thin ribbons: radial threads plus a spiral. Unit triangle: top edge y=0 (x ±1), tip y=-1. */
export function webGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(300 + variant);
  const pos: number[] = [];
  const ribbon = (ax: number, ay: number, bx: number, by: number, w: number) => {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * w, ny = (dx / len) * w;
    pos.push(ax - nx, ay - ny, 0, bx - nx, by - ny, 0, bx + nx, by + ny, 0);
    pos.push(ax - nx, ay - ny, 0, bx + nx, by + ny, 0, ax + nx, ay + ny, 0);
  };
  const hubX = 0, hubY = -0.55;
  const spokes = 9;
  const ends: Array<[number, number]> = [];
  for (let i = 0; i < spokes; i++) {
    const t = i / (spokes - 1);
    // Spokes go to the triangle border.
    let ex: number, ey: number;
    if (t < 0.5) {
      const u = t * 2;
      ex = -1 + u * 2;
      ey = 0.35;
    } else {
      const u = (t - 0.5) * 2;
      ex = u < 0.5 ? -1 + u * 2 * 1 : 1 - (u - 0.5) * 2;
      ey = -1 + Math.abs(ex) * 1.0;
    }
    ex += rng.range(-0.05, 0.05);
    ends.push([ex, ey]);
    ribbon(hubX, hubY, ex, ey, 0.012);
  }
  ends.push([hubX, -1]);
  ribbon(hubX, hubY, hubX, -1.02, 0.012);
  // Spiral threads.
  for (let ring = 1; ring <= 6; ring++) {
    const k = ring / 6.5;
    for (let i = 0; i < ends.length - 1; i++) {
      const [ax, ay] = ends[i];
      const [bx, by] = ends[(i + 1) % ends.length];
      const sag = 0.03 * ring;
      ribbon(hubX + (ax - hubX) * k, hubY + (ay - hubY) * k - sag * 0.2, hubX + (bx - hubX) * k, hubY + (by - hubY) * k - sag * 0.2, 0.007);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Bioluminescent jellyfish-like creature. */
export function creatureGeometry(): THREE.BufferGeometry {
  const dome = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  dome.deleteAttribute('uv');
  const parts: THREE.BufferGeometry[] = [dome.toNonIndexed()];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const t = new THREE.ConeGeometry(0.1, 1.1, 5);
    t.deleteAttribute('uv');
    t.rotateX(Math.PI);
    t.translate(Math.cos(a) * 0.55, -0.4, Math.sin(a) * 0.55);
    parts.push(t.toNonIndexed());
  }
  const merged = mergeGeometries(parts.map((g) => { g.deleteAttribute('normal'); return g; }));
  merged.computeVertexNormals();
  return merged;
}

export function pickupGeometry(): THREE.BufferGeometry {
  const g = new THREE.OctahedronGeometry(1, 0);
  g.scale(0.7, 1.15, 0.7);
  g.computeVertexNormals();
  return g;
}

export function orbGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.computeVertexNormals();
  return g;
}

/** Radial gradient texture used for glows and sprites (generated, no image assets). */
export function radialTexture(size = 128, inner = 0.0, falloff = 2.2): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const v = Math.pow(Math.max(0, 1 - Math.max(0, d - inner) / (1 - inner)), falloff);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(v * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
