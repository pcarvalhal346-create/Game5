/**
 * Pure target selection and aiming for auto-attacks.
 * Targets are objects with { x, y, vx?, vy?, alive, targetable }.
 */

/** Nearest valid target ahead of the shooter within [minRange, maxRange] horizontally. */
export function pickTarget(shooter, targets, { minRange = 40, maxRange = 600, maxVertical = 520 } = {}) {
  let best = null;
  let bestScore = Infinity;
  for (const t of targets) {
    if (!t.alive || t.targetable === false) continue;
    const dx = t.x - shooter.x;
    const dy = Math.abs(t.y - shooter.y);
    if (dx < minRange || dx > maxRange || dy > maxVertical) continue;
    const score = dx + dy * 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/**
 * Direction to hit a target moving with constant velocity (first-order lead).
 * @returns {{x:number, y:number}} unit vector
 */
export function leadDirection(shooter, target, projectileSpeed) {
  let px = target.x;
  let py = target.y;
  for (let i = 0; i < 3; i++) {
    const t = Math.hypot(px - shooter.x, py - shooter.y) / projectileSpeed;
    px = target.x + (target.vx ?? 0) * t;
    py = target.y + (target.vy ?? 0) * t;
  }
  const dx = px - shooter.x;
  const dy = py - shooter.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}
