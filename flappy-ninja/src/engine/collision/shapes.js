/** Pure collision helpers (used by tests, bots and non-physics checks). */

/** Circle vs axis-aligned rectangle overlap. */
export function circleIntersectsRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = cx < rx ? rx : cx > rx + rw ? rx + rw : cx;
  const ny = cy < ry ? ry : cy > ry + rh ? ry + rh : cy;
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Circle vs circle overlap. */
export function circlesOverlap(x1, y1, r1, x2, y2, r2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const rr = r1 + r2;
  return dx * dx + dy * dy < rr * rr;
}

/**
 * Does a circular player at (cx, cy) touch a gate whose solid parts are
 * everything outside [gapTop, gapBottom] within its horizontal extent?
 */
export function circleHitsGate(cx, cy, r, gateX, halfWidth, gapTop, gapBottom) {
  const left = gateX - halfWidth;
  const w = halfWidth * 2;
  return circleIntersectsRect(cx, cy, r, left, -1e5, w, gapTop + 1e5) || circleIntersectsRect(cx, cy, r, left, gapBottom, w, 1e5);
}
