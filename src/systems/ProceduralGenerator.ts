import { BIOME_LENGTH, DIFFICULTY, PHYSICS, WORLD } from '../core/Config';
import { Rng, clamp, lerp, noise1 } from '../core/Random';
import { BIOMES, biomeAt } from '../biomes/biomes';
import { ColliderType, makeCCW } from './Collision';
import { type Obstacle, type ObstacleType, type Piece, addCollider, addPiece } from './ObstacleTypes';

export interface Difficulty {
  speed: number;
  gap: number;
  spacing: number;
}

/** Difficulty curve as a function of the number of gates already generated / passed. */
export function difficultyAt(gate: number, out: Difficulty = { speed: 0, gap: 0, spacing: 0 }): Difficulty {
  const t = clamp(gate / DIFFICULTY.rampGates, 0, 1);
  // Ease-out: difficulty rises quickly at first and then flattens.
  const e = 1 - (1 - t) * (1 - t);
  out.speed = lerp(DIFFICULTY.speedStart, DIFFICULTY.speedMax, e);
  out.gap = lerp(DIFFICULTY.gapStart, DIFFICULTY.gapMin, e);
  out.spacing = lerp(DIFFICULTY.spacingStart, DIFFICULTY.spacingMin, e);
  return out;
}

/** Smooth cave ceiling / floor shared by collisions and visuals. */
export class CaveProfile {
  seed = 0;
  ceil(x: number): number {
    return WORLD.ceilY + WORLD.profileAmp * noise1(x * 0.13, this.seed);
  }
  floor(x: number): number {
    return WORLD.floorY + WORLD.profileAmp * noise1(x * 0.11 + 50, this.seed + 7);
  }
}

interface TypeRule {
  type: ObstacleType;
  minGate: number;
  weight: number;
}

/** Obstacles are introduced progressively so new players are not overwhelmed. */
export const TYPE_RULES: TypeRule[] = [
  { type: 'spikes', minGate: 0, weight: 3 },
  { type: 'column', minGate: 4, weight: 2 },
  { type: 'crystals', minGate: 8, weight: 2 },
  { type: 'plants', minGate: 12, weight: 1.6 },
  { type: 'boulder', minGate: 16, weight: 1.6 },
  { type: 'web', minGate: 22, weight: 1.3 },
  { type: 'moving', minGate: 28, weight: 1.4 },
  { type: 'passage', minGate: 36, weight: 1 },
  { type: 'creatures', minGate: 44, weight: 1.3 },
];

/**
 * Deterministic generator of obstacle "gates". Every gate has a safe corridor
 * (gapY ± gapSize/2). Consecutive corridors are constrained by the bat's
 * physical climb / dive capabilities so every course is beatable.
 */
export class ProceduralGenerator {
  readonly rng = new Rng(1);
  readonly profile = new CaveProfile();
  startBiome = 0;
  /** First-run assistance: wider corridors for the first gates. */
  assist = false;
  gateIndex = 0;
  nextX = 0;
  lastGapY = 0;
  lastRightEdge = 0;
  lastMoveAmp = 0;
  private lastType: ObstacleType | null = null;
  private sameTypeCount = 0;
  private gatesSinceOrb = 0;
  private diff: Difficulty = { speed: 0, gap: 0, spacing: 0 };
  private weights: number[] = new Array(TYPE_RULES.length).fill(0);

  reset(seed: number, startX: number, startBiome = 0, assist = false): void {
    this.assist = assist;
    this.rng.reseed(seed);
    this.profile.seed = (seed % 997) + 3;
    this.startBiome = startBiome;
    this.gateIndex = 0;
    this.nextX = startX;
    this.lastGapY = 0;
    this.lastRightEdge = startX - 4;
    this.lastMoveAmp = 0;
    this.lastType = null;
    this.sameTypeCount = 0;
    this.gatesSinceOrb = 0;
  }

  private chooseType(biome: number): ObstacleType {
    const bias = BIOMES[biome].bias;
    let total = 0;
    for (let i = 0; i < TYPE_RULES.length; i++) {
      const r = TYPE_RULES[i];
      let w = this.gateIndex >= r.minGate ? r.weight * (bias[r.type] ?? 1) : 0;
      // A freshly unlocked type is showcased once, right when it unlocks.
      if (this.gateIndex === r.minGate && r.minGate > 0) w += 1000;
      if (r.type === this.lastType && this.sameTypeCount >= 2) w = 0;
      this.weights[i] = w;
      total += w;
    }
    let roll = this.rng.next() * total;
    for (let i = 0; i < TYPE_RULES.length; i++) {
      roll -= this.weights[i];
      if (roll <= 0 && this.weights[i] > 0) return TYPE_RULES[i].type;
    }
    return 'spikes';
  }

  /** Fills `o` with the next gate. */
  next(o: Obstacle): void {
    const rng = this.rng;
    const biome = biomeAt(this.startBiome, this.gateIndex, BIOME_LENGTH);
    const bdef = BIOMES[biome];
    const type = this.chooseType(biome);
    if (type === this.lastType) this.sameTypeCount++;
    else this.sameTypeCount = 1;
    this.lastType = type;

    difficultyAt(this.gateIndex, this.diff);
    const speed = difficultyAt(this.gateIndex + 1).speed;
    let gap = this.diff.gap * rng.range(0.97, 1.08);
    if (this.assist && this.gateIndex < 12) gap += 0.45 * (1 - this.gateIndex / 12);
    let halfWidth = 0.9;
    let moveAmp = 0;
    if (type === 'passage') {
      halfWidth = rng.range(1.3, 1.9);
      gap += 0.3;
    } else if (type === 'boulder') {
      halfWidth = 1.1;
    } else if (type === 'moving') {
      moveAmp = rng.range(0.45, 0.85);
      gap += 0.15;
    } else if (type === 'creatures') {
      moveAmp = rng.range(0.25, 0.4);
      gap += 0.2;
    } else if (type === 'web') {
      halfWidth = 1.1;
    }

    const spacing = this.diff.spacing * rng.range(0.95, 1.12);
    const x = Math.max(this.nextX, this.lastRightEdge + spacing + halfWidth);

    // --- Feasible vertical corridor --------------------------------------------------
    const ceil = Math.min(this.profile.ceil(x - halfWidth), this.profile.ceil(x), this.profile.ceil(x + halfWidth));
    const floor = Math.max(this.profile.floor(x - halfWidth), this.profile.floor(x), this.profile.floor(x + halfWidth));
    const margin = 0.75;
    const lo = floor + gap / 2 + margin + moveAmp;
    const hi = ceil - gap / 2 - margin - moveAmp;
    const travelTime = (x - halfWidth - this.lastRightEdge) / speed;
    const slack = moveAmp + this.lastMoveAmp;
    const maxUp = Math.max(0.2, DIFFICULTY.safeClimbRate * travelTime - slack);
    const maxDown = Math.max(0.2, DIFFICULTY.safeDropRate * travelTime - slack);
    const first = this.gateIndex === 0;
    let target: number;
    if (first) {
      target = rng.range(-0.6, 0.6);
    } else {
      // Prefer bigger jumps as the run progresses: makes the line more interesting.
      const swing = lerp(1.2, 3.2, clamp(this.gateIndex / 40, 0, 1));
      target = this.lastGapY + rng.range(-swing, swing);
    }
    let gapY = clamp(target, this.lastGapY - maxDown, this.lastGapY + maxUp);
    gapY = clamp(gapY, lo, hi);

    // --- Fill obstacle -----------------------------------------------------------------
    o.type = type;
    o.gateIndex = this.gateIndex;
    o.biome = biome;
    o.x = x;
    o.halfWidth = halfWidth;
    o.gapY = gapY;
    o.gapSize = gap;
    o.moveAmp = moveAmp;
    o.moveFreq = moveAmp > 0 ? rng.range(0.32, 0.5) : 0;
    o.movePhase = rng.range(0, Math.PI * 2);
    o.moveOffset = 0;
    o.pieceCount = 0;
    o.colliderCount = 0;
    o.passed = false;
    o.centerChecked = false;
    o.perfect = false;
    o.minClearance = Infinity;
    o.webbed = false;
    o.crystal.active = false;
    o.powerup.active = false;

    const top = gapY + gap / 2;
    const bottom = gapY - gap / 2;
    const ceilAt = this.profile.ceil(x) + 0.35;
    const floorAt = this.profile.floor(x) - 0.35;
    const v = bdef.variants;

    switch (type) {
      case 'spikes':
      case 'moving': {
        const moving = type === 'moving';
        const spikeV = rng.pick(v.spike);
        this.spike(o, x + rng.range(-0.15, 0.15), ceilAt + (moving ? moveAmp : 0), -1, top, rng.range(0.6, 0.9), spikeV, moving);
        this.spike(o, x + rng.range(-0.15, 0.15), floorAt - (moving ? moveAmp : 0), 1, bottom, rng.range(0.6, 0.9), spikeV, moving);
        // Smaller companion spikes give the cluster an organic look but never enter the corridor.
        if (rng.chance(0.75)) this.companionSpike(o, x, ceilAt, -1, top, spikeV, moving);
        if (rng.chance(0.75)) this.companionSpike(o, x, floorAt, 1, bottom, spikeV, moving);
        break;
      }
      case 'column': {
        const cv = rng.pick(v.column);
        const w = rng.range(0.5, 0.72);
        this.column(o, x, ceilAt, -1, top, w, cv);
        this.column(o, x, floorAt, 1, bottom, w, cv);
        break;
      }
      case 'crystals': {
        const kv = rng.pick(v.crystal);
        this.crystalCluster(o, x, ceilAt, -1, top, kv);
        this.crystalCluster(o, x, floorAt, 1, bottom, kv);
        break;
      }
      case 'plants': {
        const vines = rng.int(2, 3);
        for (let i = 0; i < vines; i++) {
          const vx = x + (i - (vines - 1) / 2) * 0.42 + rng.range(-0.08, 0.08);
          const reach = i === Math.floor(vines / 2) ? 0 : rng.range(0.2, 0.9);
          this.vine(o, vx, ceilAt, top + reach);
        }
        this.mushroom(o, x + rng.range(-0.2, 0.2), floorAt, bottom, rng.range(0.55, 0.8));
        if (rng.chance(0.6)) this.mushroom(o, x + rng.sign() * rng.range(0.55, 0.75), floorAt, bottom - rng.range(0.5, 1.2), rng.range(0.3, 0.45));
        break;
      }
      case 'boulder': {
        const r = rng.range(0.75, 1.05);
        const bv = rng.pick(v.boulder);
        const below = gapY - (ceil + floor) / 2 > 0 ? true : gapY - (ceil + floor) / 2 < 0 ? false : rng.chance(0.5);
        // `below`: the rock floats under the corridor, otherwise it hangs above it.
        if (below) {
          const cy = bottom - r;
          this.boulder(o, x, cy, r, bv);
          this.spike(o, x + rng.range(-0.1, 0.1), ceilAt, -1, top, rng.range(0.6, 0.85), rng.pick(v.spike), false);
          if (cy - r - floorAt > 1.6) this.spike(o, x + rng.range(-0.3, 0.3), floorAt, 1, cy - r - rng.range(0.6, 1.1), rng.range(0.45, 0.6), rng.pick(v.spike), false);
        } else {
          const cy = top + r;
          this.boulder(o, x, cy, r, bv);
          this.vine(o, x + rng.range(-0.15, 0.15), ceilAt, cy + r * 0.6);
          this.spike(o, x + rng.range(-0.1, 0.1), floorAt, 1, bottom, rng.range(0.6, 0.85), rng.pick(v.spike), false);
        }
        break;
      }
      case 'web': {
        this.web(o, x, ceilAt, top, rng.range(0.95, 1.2));
        this.spike(o, x + rng.range(-0.15, 0.15), floorAt, 1, bottom, rng.range(0.6, 0.85), rng.pick(v.spike), false);
        break;
      }
      case 'passage': {
        this.slab(o, x, (top + ceilAt + 0.6) / 2, halfWidth, (ceilAt + 0.6 - top) / 2, rng.pick([0, 1]));
        this.slab(o, x, (bottom + floorAt - 0.6) / 2, halfWidth, (bottom - floorAt + 0.6) / 2, rng.pick([0, 1]));
        break;
      }
      case 'creatures': {
        const cr = 0.42;
        const spikeV = rng.pick(v.spike);
        this.creature(o, x, top + cr + 0.02, cr);
        this.creature(o, x, bottom - cr - 0.02, cr);
        this.spike(o, x, ceilAt, -1, top + 2 * cr + moveAmp + 0.12, 0.7, spikeV, false);
        this.spike(o, x, floorAt, 1, bottom - 2 * cr - moveAmp - 0.12, 0.7, spikeV, false);
        if (rng.chance(0.5)) this.creature(o, x + rng.sign() * 0.9, rng.chance(0.5) ? top + cr * 2.6 : bottom - cr * 2.6, cr * 0.8);
        break;
      }
    }

    // --- Pickups -------------------------------------------------------------------------
    if (!first && rng.chance(0.38)) {
      o.crystal.active = true;
      o.crystal.x = x;
      o.crystal.y = gapY;
      o.crystal.moving = moveAmp > 0;
    }
    this.gatesSinceOrb++;
    if (this.gateIndex >= 10 && this.gatesSinceOrb >= 16 && rng.chance(0.3)) {
      // Super Echo orb sits on the straight line between two corridors: always reachable.
      o.powerup.active = true;
      o.powerup.x = (this.lastRightEdge + x - halfWidth) / 2;
      o.powerup.y = (this.lastGapY + gapY) / 2;
      o.powerup.moving = false;
      this.gatesSinceOrb = 0;
    }

    this.lastGapY = gapY;
    this.lastRightEdge = x + halfWidth;
    this.lastMoveAmp = moveAmp;
    this.nextX = x + halfWidth + this.diff.spacing;
    this.gateIndex++;
  }

  // --- Piece builders: each one creates the visual piece and a matching (slightly smaller) collider ---

  private spike(o: Obstacle, x: number, baseY: number, dir: number, tipY: number, radius: number, variant: number, moving: boolean): Piece {
    const p = addPiece(o);
    p.kind = 'spike';
    p.variant = variant;
    p.x = x;
    p.y = baseY;
    p.angle = dir > 0 ? 0 : Math.PI;
    p.sx = radius;
    p.sy = Math.max(0.3, (tipY - baseY) * dir);
    p.moving = moving;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Polygon;
    c.moving = moving;
    c.piece = o.pieceCount - 1;
    c.n = 3;
    const hw = radius * 0.72;
    const back = baseY - dir * 0.6;
    c.pts[0] = x - hw;
    c.pts[1] = back;
    c.pts[2] = x + hw;
    c.pts[3] = back;
    c.pts[4] = x;
    c.pts[5] = baseY + dir * p.sy * 0.95;
    makeCCW(c.pts, 3);
    return p;
  }

  private companionSpike(o: Obstacle, x: number, baseY: number, dir: number, edgeY: number, variant: number, moving: boolean): void {
    const maxLen = (edgeY - baseY) * dir;
    const len = maxLen * this.rng.range(0.25, 0.6);
    if (len < 0.4) return;
    const side = this.rng.sign();
    this.spike(o, x + side * this.rng.range(0.55, 0.85), baseY, dir, baseY + dir * len, this.rng.range(0.3, 0.45), variant, moving);
  }

  private column(o: Obstacle, x: number, baseY: number, dir: number, endY: number, w: number, variant: number): void {
    const p = addPiece(o);
    p.kind = 'column';
    p.variant = variant;
    p.x = x;
    p.y = baseY;
    p.angle = dir > 0 ? 0 : Math.PI;
    p.sx = w;
    p.sy = (endY - baseY) * dir;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Polygon;
    c.moving = false;
    c.piece = o.pieceCount - 1;
    c.n = 4;
    const hw = w * 0.86;
    const back = baseY - dir * 0.6;
    const end = baseY + dir * p.sy * 0.97;
    c.pts[0] = x - hw;
    c.pts[1] = back;
    c.pts[2] = x + hw;
    c.pts[3] = back;
    c.pts[4] = x + hw;
    c.pts[5] = end;
    c.pts[6] = x - hw;
    c.pts[7] = end;
    makeCCW(c.pts, 4);
  }

  private crystal(o: Obstacle, x: number, baseY: number, angle: number, len: number, radius: number, variant: number): void {
    const p = addPiece(o);
    p.kind = 'crystal';
    p.variant = variant;
    p.x = x;
    p.y = baseY;
    p.angle = angle;
    p.sx = radius;
    p.sy = len;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Capsule;
    c.moving = false;
    c.piece = o.pieceCount - 1;
    const r = radius * 0.72;
    const dx = -Math.sin(angle);
    const dy = Math.cos(angle);
    c.ax = x;
    c.ay = baseY;
    c.bx = x + dx * (len - r);
    c.by = baseY + dy * (len - r);
    c.r = r;
  }

  private crystalCluster(o: Obstacle, x: number, baseY: number, dir: number, edgeY: number, variant: number): void {
    const rng = this.rng;
    // Main crystal: tilted, tip exactly on the corridor edge.
    const tilt = rng.range(-0.32, 0.32);
    const angle = (dir > 0 ? 0 : Math.PI) + tilt;
    const dist = (edgeY - baseY) * dir;
    const len = dist / Math.cos(tilt);
    const bx = x - (-Math.sin(angle)) * len * 0.5; // centre the tip horizontally on the gate
    this.crystal(o, bx, baseY, angle, len, rng.range(0.38, 0.5), variant);
    const extra = rng.int(1, 2);
    for (let i = 0; i < extra; i++) {
      const t2 = (dir > 0 ? 0 : Math.PI) + rng.range(-0.8, 0.8);
      const l2 = dist * rng.range(0.3, 0.55);
      if (l2 < 0.5) continue;
      this.crystal(o, bx + rng.range(-0.7, 0.7), baseY, t2, l2, rng.range(0.22, 0.34), variant);
    }
  }

  private boulder(o: Obstacle, x: number, y: number, r: number, variant: number): void {
    const p = addPiece(o);
    p.kind = 'boulder';
    p.variant = variant;
    p.x = x;
    p.y = y;
    p.angle = this.rng.range(0, Math.PI * 2);
    p.sx = r;
    p.sy = r;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Circle;
    c.moving = false;
    c.piece = o.pieceCount - 1;
    c.ax = x;
    c.ay = y;
    c.r = r * 0.86;
  }

  private vine(o: Obstacle, x: number, baseY: number, endY: number): void {
    const p = addPiece(o);
    p.kind = 'vine';
    p.variant = this.rng.int(0, 1);
    p.x = x;
    p.y = baseY;
    p.angle = Math.PI;
    p.sx = this.rng.range(0.11, 0.15);
    p.sy = Math.max(0.4, baseY - endY);
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Capsule;
    c.moving = false;
    c.piece = o.pieceCount - 1;
    c.r = p.sx * 0.85;
    c.ax = x;
    c.ay = baseY;
    c.bx = x;
    c.by = baseY - p.sy + c.r;
  }

  private mushroom(o: Obstacle, x: number, baseY: number, topY: number, capR: number): void {
    const p = addPiece(o);
    p.kind = 'mushroom';
    p.variant = this.rng.int(0, 1);
    p.x = x;
    p.y = baseY;
    p.angle = 0;
    p.sx = capR;
    p.sy = Math.max(0.6, topY - baseY);
    p.seed = this.rng.next();
    const stem = addCollider(o);
    stem.type = ColliderType.Capsule;
    stem.moving = false;
    stem.piece = o.pieceCount - 1;
    stem.r = capR * 0.28;
    stem.ax = x;
    stem.ay = baseY;
    stem.bx = x;
    stem.by = baseY + p.sy * 0.8;
    // Cap: flattened dome whose top sits exactly at topY.
    const cap = addCollider(o);
    cap.type = ColliderType.Capsule;
    cap.moving = false;
    cap.piece = o.pieceCount - 1;
    const capThick = Math.min(capR * 0.32, p.sy * 0.18);
    cap.r = capThick;
    cap.ax = x - capR * 0.78;
    cap.bx = x + capR * 0.78;
    cap.ay = cap.by = baseY + p.sy - capThick * 1.05;
  }

  private web(o: Obstacle, x: number, baseY: number, tipY: number, halfW: number): void {
    const p = addPiece(o);
    p.kind = 'web';
    p.variant = this.rng.int(0, 1);
    p.x = x;
    p.y = baseY;
    p.angle = Math.PI;
    p.sx = halfW;
    p.sy = baseY - tipY;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Polygon;
    c.moving = false;
    c.soft = true;
    c.piece = o.pieceCount - 1;
    c.n = 3;
    c.pts[0] = x - halfW * 0.8;
    c.pts[1] = baseY + 0.5;
    c.pts[2] = x + halfW * 0.8;
    c.pts[3] = baseY + 0.5;
    c.pts[4] = x;
    c.pts[5] = tipY + 0.06;
    makeCCW(c.pts, 3);
  }

  private slab(o: Obstacle, cx: number, cy: number, hw: number, hh: number, variant: number): void {
    const p = addPiece(o);
    p.kind = 'slab';
    p.variant = variant;
    p.x = cx;
    p.y = cy;
    p.angle = 0;
    p.sx = hw;
    p.sy = Math.max(0.2, hh);
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Polygon;
    c.moving = false;
    c.piece = o.pieceCount - 1;
    c.n = 4;
    const ex = hw * 0.97;
    const ey = p.sy * 0.97;
    c.pts[0] = cx - ex;
    c.pts[1] = cy - ey;
    c.pts[2] = cx + ex;
    c.pts[3] = cy - ey;
    c.pts[4] = cx + ex;
    c.pts[5] = cy + ey;
    c.pts[6] = cx - ex;
    c.pts[7] = cy + ey;
  }

  private creature(o: Obstacle, x: number, y: number, r: number): void {
    const p = addPiece(o);
    p.kind = 'creature';
    p.variant = 0;
    p.x = x;
    p.y = y;
    p.angle = 0;
    p.sx = r;
    p.sy = r;
    p.moving = true;
    p.seed = this.rng.next();
    const c = addCollider(o);
    c.type = ColliderType.Circle;
    c.moving = true;
    c.piece = o.pieceCount - 1;
    c.ax = x;
    c.ay = y;
    c.r = r * 0.8;
  }
}

/** Useful for tests: the minimal vertical clearance the bat must fit through. */
export const MIN_CORRIDOR = DIFFICULTY.gapMin - PHYSICS.batRadius * 2;
