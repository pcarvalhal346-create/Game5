/**
 * 2D collision primitives used by the gameplay simulation.
 * All distances are *signed*: negative values mean the point is inside the shape.
 */
export const enum ColliderType {
  Circle = 0,
  Capsule = 1,
  Polygon = 2,
}

export interface Collider {
  type: ColliderType;
  /** Circle centre / capsule start. */
  ax: number;
  ay: number;
  /** Capsule end. */
  bx: number;
  by: number;
  r: number;
  /** Convex polygon (counter-clockwise), up to 4 vertices: x0,y0,x1,y1... */
  pts: Float64Array;
  n: number;
  /** True when the collider follows the obstacle's vertical motion. */
  moving: boolean;
  /** Soft colliders (spider webs) slow the bat down instead of killing it. */
  soft: boolean;
  /** Index of the piece this collider belongs to (for echo contact effects). */
  piece: number;
}

export function createCollider(): Collider {
  return { type: ColliderType.Circle, ax: 0, ay: 0, bx: 0, by: 0, r: 0, pts: new Float64Array(8), n: 0, moving: false, soft: false, piece: 0 };
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return Math.sqrt(dx * dx + dy * dy);
}

/** Signed distance from a point to a convex CCW polygon. */
export function distToPolygon(px: number, py: number, pts: Float64Array, n: number): number {
  let inside = true;
  let minD = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2];
    const ay = pts[i * 2 + 1];
    const bx = pts[j * 2];
    const by = pts[j * 2 + 1];
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (cross < 0) inside = false;
    const d = distToSegment(px, py, ax, ay, bx, by);
    if (d < minD) minD = d;
  }
  return inside ? -minD : minD;
}

/** Signed distance from point to collider surface. `offsetY` is applied to moving colliders. */
export function colliderDistance(c: Collider, px: number, py: number, offsetY: number): number {
  const y = c.moving ? py - offsetY : py;
  switch (c.type) {
    case ColliderType.Circle: {
      const dx = px - c.ax;
      const dy = y - c.ay;
      return Math.sqrt(dx * dx + dy * dy) - c.r;
    }
    case ColliderType.Capsule:
      return distToSegment(px, y, c.ax, c.ay, c.bx, c.by) - c.r;
    default:
      return distToPolygon(px, y, c.pts, c.n);
  }
}

/** Approximate centre of a collider (used for echo contact effects). */
export function colliderCenterX(c: Collider): number {
  if (c.type === ColliderType.Circle) return c.ax;
  if (c.type === ColliderType.Capsule) return (c.ax + c.bx) * 0.5;
  let s = 0;
  for (let i = 0; i < c.n; i++) s += c.pts[i * 2];
  return s / c.n;
}

export function colliderCenterY(c: Collider): number {
  if (c.type === ColliderType.Circle) return c.ay;
  if (c.type === ColliderType.Capsule) return (c.ay + c.by) * 0.5;
  let s = 0;
  for (let i = 0; i < c.n; i++) s += c.pts[i * 2 + 1];
  return s / c.n;
}

/** Ensures polygon vertices are counter-clockwise (in place). */
export function makeCCW(pts: Float64Array, n: number): void {
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  if (area >= 0) return;
  for (let i = 0, j = n - 1; i < j; i++, j--) {
    const tx = pts[i * 2];
    const ty = pts[i * 2 + 1];
    pts[i * 2] = pts[j * 2];
    pts[i * 2 + 1] = pts[j * 2 + 1];
    pts[j * 2] = tx;
    pts[j * 2 + 1] = ty;
  }
}
