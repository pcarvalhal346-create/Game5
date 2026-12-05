import * as THREE from 'three';
import { ECHO } from '../core/Config';
import type { SharedUniforms } from '../render/Materials';
import { colliderCenterX, colliderCenterY, colliderDistance } from './Collision';
import type { Obstacle } from './ObstacleTypes';

const WHITE = new THREE.Color(1, 1, 1);

interface Wave {
  active: boolean;
  x: number;
  y: number;
  age: number;
  life: number;
  maxR: number;
  strength: number;
  radius: number;
  intensity: number;
  color: THREE.Color;
  width: number;
  wallPinged: number;
}

export interface EchoContact {
  x: number;
  y: number;
  strength: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Echolocation waves. Each wave is a radial front that expands with an
 * ease-out curve and fades. The waves are uploaded to shared shader uniforms
 * (every world material reveals itself where the waves pass) and the system
 * reports contact points with obstacles so particles / sounds can be emitted.
 */
export class EchoSystem {
  private waves: Wave[] = [];
  private cursor = 0;
  readonly color = new THREE.Color(0x36e0ff);
  /** Echo energy (0..1). See ECHO.energyRegen / energyKeep. */
  energy = 1;
  /** Strength (0..1) of the last normal pulse, for audio / UI. */
  lastPower = 1;
  /** Super Echo reveal (0..1) and its remaining time. */
  reveal = 0;
  superTime = 0;
  private autoPulse = 0;
  onContact: ((c: EchoContact) => void) | null = null;
  private contact: EchoContact = { x: 0, y: 0, strength: 0, r: 0, g: 0, b: 0 };

  constructor(private uniforms: SharedUniforms) {
    for (let i = 0; i < ECHO.maxWaves; i++) {
      this.waves.push({
        active: false,
        x: 0,
        y: 0,
        age: 0,
        life: 1,
        maxR: 1,
        strength: 0,
        radius: 0,
        intensity: 0,
        color: new THREE.Color(),
        width: 0.5,
        wallPinged: 0,
      });
    }
  }

  /** Emits a wave. Reuses the oldest slot when all are busy. */
  emit(x: number, y: number, kind: 'normal' | 'super' | 'combo' = 'normal', obstacles?: readonly Obstacle[]): number {
    let slot = -1;
    for (let i = 0; i < this.waves.length; i++) {
      if (!this.waves[i].active) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      slot = this.cursor;
      this.cursor = (this.cursor + 1) % this.waves.length;
    }
    const w = this.waves[slot];
    w.active = true;
    w.x = x;
    w.y = y;
    w.age = 0;
    w.wallPinged = 0;
    if (kind === 'super') {
      w.life = ECHO.superLifetime;
      w.maxR = ECHO.superRadius;
      w.strength = 1.6;
      w.width = 1.1;
      w.color.setRGB(1.0, 0.85, 0.55);
    } else if (kind === 'combo') {
      w.life = ECHO.lifetime * 1.3;
      w.maxR = ECHO.maxRadius * 1.5;
      w.strength = 1.35;
      w.width = 0.8;
      w.color.copy(this.color).lerp(WHITE, 0.35);
    } else {
      // Power depends on stored energy: patience is rewarded with a far-reaching echo.
      const e = this.energy;
      this.lastPower = e;
      w.life = ECHO.lifetime * (0.6 + 0.4 * e);
      w.maxR = ECHO.maxRadius * (0.35 + 0.65 * e);
      w.strength = 0.3 + 0.75 * e;
      w.width = 0.45 + 0.15 * e;
      w.color.copy(this.color);
      this.energy *= ECHO.energyKeep;
    }
    // Clear the contact bit of this slot on every live piece.
    if (obstacles) {
      const bit = ~(1 << slot);
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        for (let p = 0; p < o.pieceCount; p++) o.pieces[p].pingMask &= bit;
      }
    }
    return slot;
  }

  /** Restores full energy (menu, new run). */
  refill(): void {
    this.energy = 1;
  }

  startSuper(): void {
    this.superTime = ECHO.superDuration;
    this.autoPulse = 0;
  }

  clear(): void {
    for (const w of this.waves) w.active = false;
    this.energy = 1;
    this.superTime = 0;
    this.reveal = 0;
  }

  update(dt: number, obstacles: readonly Obstacle[], ceil: (x: number) => number, floor: (x: number) => number, batX: number, batY: number): void {
    // Super echo: big reveal + periodic automatic pulses.
    if (this.superTime > 0) {
      this.superTime -= dt;
      this.autoPulse -= dt;
      if (this.autoPulse <= 0) {
        this.autoPulse = 0.9;
        this.emit(batX, batY, 'combo', obstacles);
      }
    }
    this.energy += (1 - this.energy) * (1 - Math.exp(-ECHO.energyRegen * dt));
    if (this.superTime > 0) this.energy = 1;
    const targetReveal = this.superTime > 0 ? Math.min(1, this.superTime / 0.8) : 0;
    this.reveal += (targetReveal - this.reveal) * Math.min(1, dt * 3);

    const A = this.uniforms.uEchoA.value;
    const B = this.uniforms.uEchoB.value;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (!w.active) {
        A[i].w = 0;
        continue;
      }
      w.age += dt;
      const t = w.age / w.life;
      if (t >= 1) {
        w.active = false;
        A[i].w = 0;
        continue;
      }
      // Ease-out expansion: quick burst that slows down; intensity fades smoothly (no strobe).
      const e = 1 - Math.pow(1 - t, 2.4);
      w.radius = w.maxR * e;
      const fadeIn = Math.min(1, w.age / 0.06);
      w.intensity = w.strength * fadeIn * Math.pow(1 - t, 1.6);
      A[i].set(w.x, w.y, w.radius, w.intensity);
      B[i].set(w.color.r, w.color.g, w.color.b, w.width * (0.7 + t * 0.9));

      if (this.onContact) this.contacts(i, w, obstacles, ceil, floor);
    }
    this.uniforms.uGlobalReveal.value = this.reveal;
  }

  private contacts(slot: number, w: Wave, obstacles: readonly Obstacle[], ceil: (x: number) => number, floor: (x: number) => number): void {
    const bit = 1 << slot;
    const c = this.contact;
    c.r = w.color.r;
    c.g = w.color.g;
    c.b = w.color.b;
    c.strength = w.intensity;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (Math.abs(o.x - w.x) > w.radius + 3) continue;
      for (let k = 0; k < o.colliderCount; k++) {
        const col = o.colliders[k];
        const piece = o.pieces[col.piece];
        if (!piece || piece.pingMask & bit) continue;
        const d = colliderDistance(col, w.x, w.y, o.moveOffset);
        if (d > w.radius) continue;
        piece.pingMask |= bit;
        // Approximate contact point: from the wave origin towards the collider centre.
        const cx = colliderCenterX(col);
        const cy = colliderCenterY(col) + (col.moving ? o.moveOffset : 0);
        const dx = cx - w.x;
        const dy = cy - w.y;
        const len = Math.hypot(dx, dy) || 1;
        const dd = Math.max(0, d);
        c.x = w.x + (dx / len) * dd;
        c.y = w.y + (dy / len) * dd;
        this.onContact!(c);
      }
    }
    // Ceiling and floor directly above / below the origin.
    const up = ceil(w.x) - w.y;
    const down = w.y - floor(w.x);
    if (!(w.wallPinged & 1) && w.radius >= up) {
      w.wallPinged |= 1;
      c.x = w.x;
      c.y = ceil(w.x);
      this.onContact!(c);
    }
    if (!(w.wallPinged & 2) && w.radius >= down) {
      w.wallPinged |= 2;
      c.x = w.x;
      c.y = floor(w.x);
      this.onContact!(c);
    }
  }

  /** Copies wave data projected to screen space for the post-processing distortion. */
  writeScreen(out: THREE.Vector4[], camera: THREE.Camera, tmp: THREE.Vector3): void {
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (!w.active || w.intensity <= 0.002) {
        out[i].w = 0;
        continue;
      }
      tmp.set(w.x, w.y, 0).project(camera);
      const cx = tmp.x * 0.5 + 0.5;
      const cy = tmp.y * 0.5 + 0.5;
      tmp.set(w.x, w.y + w.radius, 0).project(camera);
      const ry = tmp.y * 0.5 + 0.5 - cy;
      out[i].set(cx, cy, ry, w.intensity);
    }
  }
}
