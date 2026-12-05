import * as THREE from 'three';
import { clamp, damp } from '../core/Random';
import { radialTexture } from './ProceduralGeometry';

export interface BatSkinColors {
  body: number;
  belly: number;
  wing: number;
  glow: number;
  iris: number;
  ear: number;
}

export type Expression = 'idle' | 'happy' | 'focused' | 'scared' | 'dead' | 'sleepy';

/**
 * Fully procedural, stylised bat: round body, big expressive eyes, triangular
 * ears and two articulated wings (arm + hand segments) animated procedurally.
 */
export class BatModel {
  readonly root = new THREE.Group();
  private pivot = new THREE.Group();
  private squash = new THREE.Group();
  private model = new THREE.Group();
  private wings: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  private eyes: THREE.Group[] = [];
  private pupils: THREE.Mesh[] = [];
  private deadMarks: THREE.Group[] = [];
  private glow: THREE.Sprite;
  private mats: {
    body: THREE.MeshStandardMaterial;
    belly: THREE.MeshStandardMaterial;
    wing: THREE.MeshStandardMaterial;
    bone: THREE.MeshStandardMaterial;
    ear: THREE.MeshStandardMaterial;
    iris: THREE.MeshBasicMaterial;
  };
  private geometries: THREE.BufferGeometry[] = [];

  // Animation state
  private time = 0;
  private flapPhase = 0;
  private flapBoost = 0;
  private tilt = 0;
  private squashPos = 0;
  private squashVel = 0;
  private blinkTimer = 2;
  private blink = 0;
  private eyeOpen = 1;
  private pupilScale = 1;
  expression: Expression = 'idle';
  private expressionTimer = 0;
  private deadSpin = 0;

  constructor() {
    this.mats = {
      body: new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 0.55, metalness: 0.05 }),
      belly: new THREE.MeshStandardMaterial({ color: 0x4a3f72, roughness: 0.7 }),
      wing: new THREE.MeshStandardMaterial({ color: 0x3b2f5c, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x1a0f33, emissiveIntensity: 0.6 }),
      bone: new THREE.MeshStandardMaterial({ color: 0x1b1630, roughness: 0.6 }),
      ear: new THREE.MeshStandardMaterial({ color: 0xc06bff, roughness: 0.6, emissive: 0x401a60, emissiveIntensity: 0.6 }),
      iris: new THREE.MeshBasicMaterial({ color: 0x36e0ff }),
    };
    this.root.add(this.pivot);
    this.pivot.add(this.squash);
    this.squash.add(this.model);
    // 3/4 view: turn the face towards the camera.
    this.model.rotation.y = -1.0;
    this.build();
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialTexture(128, 0.05, 2.4), color: 0x9a6bff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.glow.scale.setScalar(2.2);
    this.glow.renderOrder = -1;
    this.root.add(this.glow);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private build(): void {
    const m = this.mats;
    const body = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.36, 28, 20)), m.body);
    body.scale.set(1.05, 0.96, 0.95);
    this.model.add(body);
    const belly = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.28, 20, 14)), m.belly);
    belly.position.set(0.12, -0.09, 0);
    belly.scale.set(0.75, 0.85, 0.95);
    this.model.add(belly);

    // Ears
    const earGeo = this.geo(new THREE.ConeGeometry(0.12, 0.34, 10));
    const innerGeo = this.geo(new THREE.ConeGeometry(0.065, 0.22, 8));
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(0.02, 0.3, side * 0.15);
      ear.rotation.set(side * -0.35, 0, -0.15);
      const outer = new THREE.Mesh(earGeo, m.body);
      outer.position.y = 0.12;
      const inner = new THREE.Mesh(innerGeo, m.ear);
      inner.position.set(0.05, 0.1, 0);
      ear.add(outer, inner);
      this.model.add(ear);
    }

    // Eyes
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f1ff });
    const black = new THREE.MeshBasicMaterial({ color: 0x05040a });
    const eyeGeo = this.geo(new THREE.SphereGeometry(0.105, 18, 14));
    const irisGeo = this.geo(new THREE.SphereGeometry(0.068, 14, 10));
    const pupilGeo = this.geo(new THREE.SphereGeometry(0.04, 12, 8));
    const hlGeo = this.geo(new THREE.SphereGeometry(0.018, 8, 6));
    const xGeo = this.geo(new THREE.BoxGeometry(0.02, 0.14, 0.02));
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(0.27, 0.08, side * 0.14);
      eye.rotation.y = side * -0.25;
      const ball = new THREE.Mesh(eyeGeo, white);
      ball.scale.set(0.55, 1, 0.85);
      const iris = new THREE.Mesh(irisGeo, m.iris);
      iris.position.x = 0.035;
      iris.scale.set(0.45, 1, 1);
      const pupil = new THREE.Mesh(pupilGeo, black);
      pupil.position.x = 0.058;
      pupil.scale.set(0.4, 1, 1);
      const hl = new THREE.Mesh(hlGeo, white);
      hl.position.set(0.075, 0.03, 0.02);
      const look = new THREE.Group();
      look.add(iris, pupil, hl);
      eye.add(ball, look);
      const dead = new THREE.Group();
      const a = new THREE.Mesh(xGeo, black);
      a.rotation.x = 0.8;
      const b = new THREE.Mesh(xGeo, black);
      b.rotation.x = -0.8;
      dead.add(a, b);
      dead.position.x = 0.06;
      dead.visible = false;
      eye.add(dead);
      this.model.add(eye);
      this.eyes.push(eye);
      this.pupils.push(pupil);
      this.deadMarks.push(dead);
      (eye.userData as { look: THREE.Group }).look = look;
    }

    // Fangs
    const fangGeo = this.geo(new THREE.ConeGeometry(0.018, 0.05, 6));
    for (const side of [-1, 1]) {
      const fang = new THREE.Mesh(fangGeo, white);
      fang.position.set(0.33, -0.08, side * 0.04);
      fang.rotation.z = Math.PI;
      this.model.add(fang);
    }

    // Wings: shoulder (arm membrane) -> elbow (hand membrane).
    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, 0);
    innerShape.lineTo(0.58, 0.04);
    innerShape.lineTo(0.58, 0.32);
    innerShape.quadraticCurveTo(0.42, 0.22, 0.3, 0.36);
    innerShape.quadraticCurveTo(0.15, 0.26, 0, 0.42);
    innerShape.lineTo(0, 0);
    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, 0);
    outerShape.lineTo(0.72, -0.08);
    outerShape.quadraticCurveTo(0.66, 0.08, 0.68, 0.18);
    outerShape.quadraticCurveTo(0.5, 0.12, 0.42, 0.3);
    outerShape.quadraticCurveTo(0.28, 0.18, 0.18, 0.34);
    outerShape.quadraticCurveTo(0.08, 0.24, 0, 0.32);
    outerShape.lineTo(0, 0);
    const toWing = (g: THREE.BufferGeometry) => {
      // Shape space (span, chord) -> bat space: span along +Z, chord hanging down (-Y),
      // so the membrane faces the camera like a bat seen from the front.
      g.rotateY(-Math.PI / 2);
      g.scale(1, -1, 1);
      return this.geo(g);
    };
    const innerGeo2 = toWing(new THREE.ShapeGeometry(innerShape, 8));
    const outerGeo2 = toWing(new THREE.ShapeGeometry(outerShape, 8));
    const boneGeo = this.geo(new THREE.CylinderGeometry(0.018, 0.012, 1, 6));
    boneGeo.rotateX(Math.PI / 2);
    boneGeo.translate(0, 0, 0.5);
    for (const side of [-1, 1]) {
      const mirror = new THREE.Group();
      mirror.scale.z = side;
      const shoulder = new THREE.Group();
      shoulder.position.set(0.02, 0.06, 0.24);
      const innerMesh = new THREE.Mesh(innerGeo2, m.wing);
      const arm = new THREE.Mesh(boneGeo, m.bone);
      arm.scale.set(1, 1, 0.6);
      shoulder.add(innerMesh, arm);
      const elbow = new THREE.Group();
      elbow.position.set(-0.03, 0, 0.58);
      const outerMesh = new THREE.Mesh(outerGeo2, m.wing);
      const hand = new THREE.Mesh(boneGeo, m.bone);
      hand.scale.set(1, 1, 0.74);
      hand.rotation.y = 0.11;
      elbow.add(outerMesh, hand);
      shoulder.add(elbow);
      mirror.add(shoulder);
      this.model.add(mirror);
      this.wings.push({ shoulder, elbow });
    }

    // Tiny feet
    const footGeo = this.geo(new THREE.SphereGeometry(0.045, 8, 6));
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, m.bone);
      foot.position.set(-0.12, -0.32, side * 0.08);
      this.model.add(foot);
    }
  }

  setSkin(c: BatSkinColors): void {
    this.mats.body.color.setHex(c.body);
    this.mats.belly.color.setHex(c.belly);
    this.mats.wing.color.setHex(c.wing);
    this.mats.wing.emissive.setHex(c.glow).multiplyScalar(0.12);
    this.mats.bone.color.setHex(c.body).multiplyScalar(0.6);
    this.mats.ear.color.setHex(c.ear);
    this.mats.ear.emissive.setHex(c.ear).multiplyScalar(0.3);
    this.mats.iris.color.setHex(c.iris);
    (this.glow.material as THREE.SpriteMaterial).color.setHex(c.glow);
  }

  get glowColor(): THREE.Color {
    return (this.glow.material as THREE.SpriteMaterial).color;
  }

  /** Called when the player taps. */
  flap(): void {
    this.flapBoost = 1;
    this.squashVel -= 7;
    if (this.expression !== 'dead') this.setExpression('happy', 0.35);
  }

  setExpression(e: Expression, duration = 0): void {
    this.expression = e;
    this.expressionTimer = duration;
    const dead = e === 'dead';
    for (let i = 0; i < 2; i++) {
      this.deadMarks[i].visible = dead;
      ((this.eyes[i].userData as { look: THREE.Group }).look).visible = !dead;
    }
    if (!dead) this.deadSpin = 0;
  }

  /** Visual hit reaction. */
  hit(): void {
    this.setExpression('dead');
    this.squashVel += 9;
  }

  reset(): void {
    this.setExpression('idle');
    this.tilt = 0;
    this.pivot.rotation.set(0, 0, 0);
    this.squashPos = this.squashVel = 0;
  }

  /**
   * @param vy vertical velocity (drives tilt and wing amplitude)
   * @param mode 'fly' while playing, 'hover' for menus / ready, 'dead' after a crash
   */
  update(dt: number, vy: number, mode: 'fly' | 'hover' | 'dead'): void {
    this.time += dt;
    if (this.expressionTimer > 0) {
      this.expressionTimer -= dt;
      if (this.expressionTimer <= 0 && this.expression !== 'dead') this.setExpression(mode === 'hover' ? 'idle' : 'focused');
    }

    // Wings
    this.flapBoost = Math.max(0, this.flapBoost - dt * 3.2);
    let freq: number;
    let amp: number;
    let offset: number;
    if (mode === 'dead') {
      freq = 2;
      amp = 0.15;
      offset = -0.9;
    } else if (mode === 'hover') {
      freq = 5.2;
      amp = 0.75;
      offset = -0.1;
    } else {
      const falling = clamp(-vy / 8, 0, 1);
      freq = 6 + this.flapBoost * 9;
      amp = 0.55 + this.flapBoost * 0.55 - falling * 0.25;
      offset = -0.05 - falling * 0.45;
    }
    this.flapPhase += dt * freq * Math.PI * 2;
    const a = Math.sin(this.flapPhase) * amp + offset;
    const fold = Math.sin(this.flapPhase - 0.9) * amp * 0.7 + 0.1;
    for (const w of this.wings) {
      w.shoulder.rotation.x = a;
      w.elbow.rotation.x = fold;
      w.shoulder.rotation.y = 0.15 + this.flapBoost * 0.2;
    }

    // Tilt (pitch): nose up when climbing, down when falling.
    let targetTilt: number;
    if (mode === 'dead') {
      this.deadSpin += dt * 6;
      targetTilt = -1.2 - this.deadSpin * 0.2;
    } else if (mode === 'hover') {
      targetTilt = Math.sin(this.time * 1.6) * 0.08;
    } else {
      targetTilt = clamp(vy * 0.085, -0.75, 0.5);
    }
    this.tilt += (targetTilt - this.tilt) * damp(mode === 'dead' ? 4 : 12, dt);
    this.pivot.rotation.z = this.tilt;

    // Squash & stretch: damped spring.
    const k = 180;
    const c = 14;
    this.squashVel += (-k * this.squashPos - c * this.squashVel) * dt;
    this.squashPos += this.squashVel * dt;
    const breathe = mode === 'hover' ? Math.sin(this.time * 2.6) * 0.03 : 0;
    const s = clamp(this.squashPos * 0.06, -0.22, 0.22);
    this.squash.scale.set(1 + s * 0.6 - breathe * 0.4, 1 - s + breathe, 1 + s * 0.6 - breathe * 0.4);
    if (mode === 'hover') this.squash.position.y = Math.sin(this.time * 2.6) * 0.06;
    else this.squash.position.y *= 1 - damp(10, dt);

    // Eyes: blink + expression.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 1;
      this.blinkTimer = 1.8 + Math.random() * 3.5;
    }
    this.blink = Math.max(0, this.blink - dt * 9);
    let open = 1;
    let pupil = 1;
    switch (this.expression) {
      case 'happy':
        open = 0.72;
        pupil = 1.25;
        break;
      case 'focused':
        open = 0.85;
        pupil = 0.95;
        break;
      case 'scared':
        open = 1.18;
        pupil = 0.65;
        break;
      case 'sleepy':
        open = 0.45;
        break;
      case 'dead':
        open = 1;
        break;
    }
    if (this.expression !== 'dead') open *= 1 - Math.sin(this.blink * Math.PI) * 0.92;
    this.eyeOpen += (open - this.eyeOpen) * damp(20, dt);
    this.pupilScale += (pupil - this.pupilScale) * damp(12, dt);
    const lookY = clamp(vy * 0.006, -0.03, 0.03);
    for (let i = 0; i < 2; i++) {
      this.eyes[i].scale.y = this.eyeOpen;
      this.pupils[i].scale.set(0.4, this.pupilScale, this.pupilScale);
      ((this.eyes[i].userData as { look: THREE.Group }).look).position.y = lookY;
    }

    // Glow breathing.
    const gm = this.glow.material as THREE.SpriteMaterial;
    gm.opacity = (mode === 'dead' ? 0.2 : 0.45) + 0.1 * Math.sin(this.time * 3) + this.flapBoost * 0.25;
    this.glow.scale.setScalar(2.1 + this.flapBoost * 0.5);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    (this.glow.material as THREE.SpriteMaterial).map?.dispose();
    this.glow.material.dispose();
  }
}
