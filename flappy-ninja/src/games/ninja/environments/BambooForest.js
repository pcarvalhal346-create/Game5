import { HEX } from '../config/palette.js';

/**
 * Bamboo Forest environment: parallax layers, moon, mist and ambient particles.
 * Environments share this interface so later phases can swap / cross-fade them:
 *   constructor(scene, layer, { width, height, groundY, quality })
 *   update(dt, speed)   – scroll by world speed (px/s)
 *   setQuality(q)       – 0..1, scales ambient particle density
 *   destroy()
 */
export class BambooForest {
  static id = 'bamboo';
  static displayName = 'Bamboo Forest';
  static gateTexture = 'bf-pillar';

  constructor(scene, layer, { width, height, groundY, quality = 1 }) {
    this.scene = scene;
    this.width = width;
    this.height = height;
    this.groundY = groundY;
    this.time = 0;
    const add = (obj) => {
      layer.add(obj);
      return obj;
    };

    add(scene.add.image(0, 0, 'bf-sky').setOrigin(0));
    this.moonGlow = add(scene.add.image(520, 250, 'bf-moonglow').setBlendMode('ADD').setAlpha(0.75));
    this.moon = add(scene.add.image(520, 250, 'bf-moon').setScale(0.82));

    // Parallax layers: [texture, y, factor, alpha]
    const defs = [
      ['bf-mountains', groundY - 560, 0.05, 1],
      ['bf-mist', groundY - 520, 0.09, 0.8],
      ['bf-bamboo-far', groundY - 960, 0.18, 1],
      ['bf-mist', groundY - 330, 0.28, 0.9],
      ['bf-bamboo-mid', groundY - 1080, 0.42, 1],
      ['bf-mist', groundY - 190, 0.6, 0.6],
    ];
    this.layers = defs.map(([key, y, factor, alpha]) => {
      const tex = scene.textures.get(key).getSourceImage();
      const ts = add(scene.add.tileSprite(0, y, width, tex.height, key).setOrigin(0).setAlpha(alpha));
      return { ts, factor };
    });

    // Fireflies (ADD blended, wandering).
    this.fireflies = add(
      scene.add.particles(0, 0, 'fx-dot', {
        x: { min: 0, max: width },
        y: { min: 200, max: groundY - 40 },
        lifespan: { min: 3000, max: 6000 },
        speedX: { min: -60, max: -20 },
        speedY: { min: -12, max: 12 },
        scale: { start: 0.05, end: 0.18, ease: 'Sine.easeInOut' },
        alpha: { onEmit: () => 0, onUpdate: (particle, key, t) => Math.sin(t * Math.PI) * 0.9 },
        tint: [HEX.gold, HEX.goldPale, 0xc6ff9a],
        blendMode: 'ADD',
        frequency: 420,
        quantity: 1,
      }),
    );

    // Ground strip.
    this.ground = add(scene.add.tileSprite(0, groundY - 16, width, 170, 'bf-ground').setOrigin(0));
    this.groundFactor = 1;

    // Falling cherry blossom petals and bamboo leaves (in front of the action but sparse).
    this.petals = scene.add.particles(0, 0, 'fx-petal', {
      x: { min: 0, max: width + 200 },
      y: -20,
      lifespan: 9000,
      speedX: { min: -140, max: -60 },
      speedY: { min: 40, max: 90 },
      rotate: { min: 0, max: 360 },
      scale: { min: 0.5, max: 1 },
      alpha: { min: 0.55, max: 0.95 },
      frequency: 380,
      quantity: 1,
    });
    this.petals.setDepth(20);
    add(this.petals);
    this.leaves = scene.add.particles(0, 0, 'fx-leaf', {
      x: { min: 0, max: width + 200 },
      y: -20,
      lifespan: 9000,
      speedX: { min: -180, max: -90 },
      speedY: { min: 60, max: 120 },
      rotate: { start: 0, end: 540 },
      scale: { min: 0.6, max: 1 },
      alpha: 0.7,
      tint: 0x9fb8c8,
      frequency: 1300,
      quantity: 1,
    });
    this.leaves.setDepth(20);
    add(this.leaves);

    // Foreground silhouettes.
    this.fgGrass = add(scene.add.tileSprite(0, height - 150, width, 150, 'bf-grass-fg').setOrigin(0).setDepth(30));
    this.fgLeaves = add(scene.add.tileSprite(0, 0, width, 170, 'bf-leaves-top').setOrigin(0).setDepth(30).setAlpha(0.95));
    this.setQuality(quality);
  }

  setQuality(q) {
    this.fireflies.frequency = 420 / Math.max(0.3, q);
    this.petals.frequency = 380 / Math.max(0.3, q);
  }

  update(dt, speed) {
    this.time += dt;
    for (const { ts, factor } of this.layers) ts.tilePositionX += speed * factor * dt;
    this.ground.tilePositionX += speed * dt;
    this.fgGrass.tilePositionX += speed * 1.35 * dt;
    this.fgLeaves.tilePositionX += speed * 1.25 * dt;
    const pulse = 0.72 + Math.sin(this.time * 0.8) * 0.05;
    this.moonGlow.setAlpha(pulse).setScale(1 + Math.sin(this.time * 0.5) * 0.03);
  }

  destroy() {}
}
