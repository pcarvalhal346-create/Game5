/**
 * Tracks the player's passage through a gate to award a pass and detect
 * near misses (how close the hitbox came to the gap edges).
 *
 * Pure and allocation-free per frame: call `updateGatePassage` every frame for
 * each active gate; it returns a result object only on the frame the player
 * leaves the gate.
 */
export function createPassageState() {
  return { inside: false, done: false, minClearance: Infinity };
}

/**
 * @param {{x:number, halfWidth:number, gapTop:number, gapBottom:number, passage:object}} gate
 * @param {{x:number, y:number, radius:number}} player
 * @param {number} nearMissDistance clearance (px) under which a pass counts as a near miss
 * @returns {null | {clearance:number, nearMiss:boolean}}
 */
export function updateGatePassage(gate, player, nearMissDistance) {
  const p = gate.passage;
  if (p.done) return null;
  const left = gate.x - gate.halfWidth - player.radius;
  const right = gate.x + gate.halfWidth + player.radius;
  if (player.x >= left && player.x <= right) {
    p.inside = true;
    const clearance = Math.min(player.y - player.radius - gate.gapTop, gate.gapBottom - (player.y + player.radius));
    if (clearance < p.minClearance) p.minClearance = clearance;
    return null;
  }
  if (player.x > right) {
    p.done = true;
    const clearance = p.inside ? p.minClearance : Infinity;
    return { clearance, nearMiss: clearance >= 0 && clearance <= nearMissDistance };
  }
  return null;
}
