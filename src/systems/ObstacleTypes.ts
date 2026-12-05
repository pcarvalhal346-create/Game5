import { type Collider, createCollider } from './Collision';

export type ObstacleType =
  | 'spikes'
  | 'column'
  | 'crystals'
  | 'plants'
  | 'boulder'
  | 'web'
  | 'moving'
  | 'passage'
  | 'creatures';

/** Visual + physical building blocks of an obstacle. */
export type PieceKind = 'spike' | 'column' | 'crystal' | 'boulder' | 'slab' | 'vine' | 'mushroom' | 'web' | 'creature';

export interface Piece {
  kind: PieceKind;
  variant: number;
  /** Anchor (base) position. For boulders / creatures / slabs this is the centre. */
  x: number;
  y: number;
  /** Rotation around Z. 0 = grows upwards (+Y), PI = hangs downwards. */
  angle: number;
  /** Radius / half width. */
  sx: number;
  /** Length / half height. */
  sy: number;
  moving: boolean;
  /** Bit mask of echo waves that already touched this piece. */
  pingMask: number;
  /** Render slot handle (owned by the renderer), -1 if none. */
  slot: number;
  /** Per-piece random value used for shading variation. */
  seed: number;
}

export interface Pickup {
  active: boolean;
  x: number;
  y: number;
  moving: boolean;
  slot: number;
}

export interface Obstacle {
  id: number;
  type: ObstacleType;
  gateIndex: number;
  biome: number;
  x: number;
  halfWidth: number;
  gapY: number;
  gapSize: number;
  moveAmp: number;
  moveFreq: number;
  movePhase: number;
  moveOffset: number;
  pieces: Piece[];
  pieceCount: number;
  colliders: Collider[];
  colliderCount: number;
  crystal: Pickup;
  powerup: Pickup;
  passed: boolean;
  centerChecked: boolean;
  /** Whether the bat crossed the gate centre line close to the corridor centre. */
  perfect: boolean;
  minClearance: number;
  /** A web of this obstacle already caught the bat. */
  webbed: boolean;
  active: boolean;
}

export function createPiece(): Piece {
  return { kind: 'spike', variant: 0, x: 0, y: 0, angle: 0, sx: 1, sy: 1, moving: false, pingMask: 0, slot: -1, seed: 0 };
}

export function createObstacle(id: number): Obstacle {
  return {
    id,
    type: 'spikes',
    gateIndex: 0,
    biome: 0,
    x: 0,
    halfWidth: 0,
    gapY: 0,
    gapSize: 0,
    moveAmp: 0,
    moveFreq: 0,
    movePhase: 0,
    moveOffset: 0,
    pieces: [],
    pieceCount: 0,
    colliders: [],
    colliderCount: 0,
    crystal: { active: false, x: 0, y: 0, moving: false, slot: -1 },
    powerup: { active: false, x: 0, y: 0, moving: false, slot: -1 },
    passed: false,
    centerChecked: false,
    perfect: false,
    minClearance: Infinity,
    webbed: false,
    active: false,
  };
}

/** Reuses pooled piece objects inside an obstacle. */
export function addPiece(o: Obstacle): Piece {
  if (o.pieceCount >= o.pieces.length) o.pieces.push(createPiece());
  const p = o.pieces[o.pieceCount++];
  p.pingMask = 0;
  p.slot = -1;
  p.moving = false;
  p.angle = 0;
  p.variant = 0;
  return p;
}

export function addCollider(o: Obstacle): Collider {
  if (o.colliderCount >= o.colliders.length) o.colliders.push(createCollider());
  const c = o.colliders[o.colliderCount++];
  c.moving = false;
  c.soft = false;
  return c;
}

/** Current vertical offset of moving parts at time t. */
export function obstacleOffset(o: Obstacle, t: number): number {
  return o.moveAmp === 0 ? 0 : o.moveAmp * Math.sin(t * o.moveFreq * Math.PI * 2 + o.movePhase);
}
