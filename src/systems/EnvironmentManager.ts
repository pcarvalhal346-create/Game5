import * as THREE from 'three';
import dustVert from '../shaders/dust.vert.glsl?raw';
import dustFrag from '../shaders/dust.frag.glsl?raw';
import common from '../shaders/common.glsl?raw';
import { BIOMES, type BiomeDef, type ParticleStyle } from '../biomes/biomes';
import { Rng, noise1 } from '../core/Random';
import type { MaterialLibrary, SharedUniforms } from '../render/Materials';
import { InstancePool } from '../render/ObstacleRenderer';
import { crystalGeometry, noise3, spikeGeometry } from '../models/ProceduralGeometry';
import type { CaveProfile } from './ProceduralGenerator';

const CHUNK_W = 10;
const SEGMENTS = 40;
/** Cross-section of the cave wall: [distance outward from the corridor edge, depth z]. */
const SECTION: Array<[number, number]> = [
  [6.0, -8],
  [2.6, -4.2],
  [0.9, -2.0],
  [0.18, -0.7],
  [0.0, 0.2],
  [0.3, 0.9],
  [1.1, 1.5],
  [7.0, 2.1],
];

interface WallChunk {
  mesh: THREE.Mesh;
  x0: number;
  dir: number;
  index: number;
}

const PARTICLE_STYLES: Record<ParticleStyle, { drift: [number, number]; swirl: number; size: number; square: boolean }> = {
  dust: { drift: [0.06, 0.02], swirl: 0.3, size: 1.1, square: false },
  shards: { drift: [0.0, -0.06], swirl: 0.35, size: 1.3, square: true },
  spores: { drift: [0.02, 0.16], swirl: 0.6, size: 1.6, square: false },
  snow: { drift: [-0.3, -0.55], swirl: 0.25, size: 1.3, square: false },
  embers: { drift: [0.12, 0.7], swirl: 0.45, size: 1.0, square: false },
  motes: { drift: [0.04, 0.06], swirl: 0.5, size: 1.2, square: false },
  void: { drift: [0.0, 0.0], swirl: 0.9, size: 1.2, square: true },
};

/**
 * Everything that is not gameplay: cave walls, parallax layers, the lake,
 * fog sheets, ambient particles, decoration, and biome palettes / transitions.
 */
export class EnvironmentManager {
  readonly group = new THREE.Group();
  /**
   * Far scenery (sky + parallax layers, lake, distant fog) lives in its own
   * scene, rendered at reduced resolution into `backgroundTarget` and used as
   * the main scene background. Those layers cover the whole screen, so this
   * divides their fragment cost by ~4 with no visible loss (they are soft).
   */
  readonly bgScene = new THREE.Scene();
  private target: THREE.WebGLRenderTarget | null = null;
  private bgScale = 0.5;
  private bgWidth = 1;
  private bgHeight = 1;
  private chunks: WallChunk[] = [];
  private bgLayers: THREE.Mesh[] = [];
  private fogLayers: THREE.Mesh[] = [];
  private water: THREE.Mesh;
  readonly echoPlane: THREE.Mesh;
  private dust: THREE.Points;
  private dustMat: THREE.ShaderMaterial;
  private decoCrystals: InstancePool;
  private decoSpikes: InstancePool;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpQ2 = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private rng = new Rng(9);
  private axisZ = new THREE.Vector3(0, 0, 1);
  private axisX = new THREE.Vector3(1, 0, 0);
  readonly maxDust = 420;

  // Biome palette transition
  private biome = 0;
  private from = this.paletteFrom(BIOMES[0]);
  private to = this.paletteFrom(BIOMES[0]);
  private blend = 1;
  onBiomeVisual: ((b: BiomeDef) => void) | null = null;

  constructor(private lib: MaterialLibrary, private shared: SharedUniforms, private profile: CaveProfile) {
    const rock = lib.world({ look: 'ROCK', instanced: false, side: THREE.DoubleSide });
    for (const dir of [1, -1]) {
      for (let i = 0; i < 6; i++) {
        const g = new THREE.BufferGeometry();
        const verts = (SEGMENTS + 1) * SECTION.length;
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
        const idx: number[] = [];
        for (let r = 0; r < SECTION.length - 1; r++) {
          for (let s = 0; s < SEGMENTS; s++) {
            const a = r * (SEGMENTS + 1) + s;
            const b = a + 1;
            const c = a + SEGMENTS + 1;
            const d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        }
        g.setIndex(idx);
        const mesh = new THREE.Mesh(g, rock);
        mesh.frustumCulled = false;
        this.group.add(mesh);
        this.chunks.push({ mesh, x0: 0, dir, index: this.chunks.length });
      }
    }

    // Parallax background layers (far -> near). Layer 0 is opaque and draws the sky.
    const layerDefs = [
      { z: -42, layer: 0, seed: 11.3 },
      { z: -24, layer: 0.45, seed: 37.9 },
      { z: -12, layer: 0.85, seed: 71.1 },
    ];
    for (const d of layerDefs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lib.background(d.layer, d.seed, d.layer === 0));
      m.position.z = d.z;
      m.renderOrder = -10 + d.layer;
      m.frustumCulled = false;
      this.bgLayers.push(m);
      this.bgScene.add(m);
    }

    // Underground lake.
    const wg = new THREE.PlaneGeometry(1, 1);
    wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, lib.water());
    this.water.frustumCulled = false;
    this.water.renderOrder = -5;
    this.bgScene.add(this.water);

    // Fog sheets.
    for (const [z, seed, density] of [
      [-9, 3.1, 0.55],
      [-3.5, 8.7, 0.4],
      [1.2, 15.2, 0.16],
    ] as Array<[number, number, number]>) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lib.fog(seed, density));
      m.position.z = z;
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.fogLayers.push(m);
      // Distant sheets go to the low-res background, the near one stays sharp.
      (z < 0 ? this.bgScene : this.group).add(m);
    }

    // Echo wave overlay.
    this.echoPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lib.echoRings());
    this.echoPlane.position.z = 0.05;
    this.echoPlane.renderOrder = 10;
    this.echoPlane.frustumCulled = false;
    this.group.add(this.echoPlane);

    // Ambient particles (GPU-animated).
    const dg = new THREE.BufferGeometry();
    const p = new Float32Array(this.maxDust * 3);
    const data = new Float32Array(this.maxDust * 4);
    for (let i = 0; i < this.maxDust; i++) {
      p[i * 3] = (Math.random() - 0.5) * 34;
      p[i * 3 + 1] = (Math.random() - 0.5) * 18;
      p[i * 3 + 2] = -9 + Math.random() * 11;
      data[i * 4] = Math.random();
      data[i * 4 + 1] = Math.random();
      data[i * 4 + 2] = 0.6 + Math.random() * 1.4;
      data[i * 4 + 3] = Math.random();
    }
    dg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    dg.setAttribute('aData', new THREE.BufferAttribute(data, 4));
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uCam: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(34, 18, 1) },
        uDrift: { value: new THREE.Vector2(0.06, 0.02) },
        uSwirl: { value: 0.3 },
        uPointScale: { value: 1000 },
        uSizeScale: { value: 1.1 },
        uColor: { value: new THREE.Color(0x9ad8ff) },
        uSquare: { value: 0 },
      },
      vertexShader: dustVert,
      fragmentShader: common + '\n' + dustFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(dg, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 4;
    this.group.add(this.dust);

    // Decoration: glowing crystals on the walls and dim mid-ground stalactites.
    const cg = crystalGeometry(0);
    this.decoCrystals = new InstancePool(cg, lib.world({ look: 'CRYSTAL', instanced: true }), this.chunks.length * 6);
    cg.dispose();
    const sg = spikeGeometry(1);
    this.decoSpikes = new InstancePool(sg, lib.world({ look: 'ROCK', instanced: true }), this.chunks.length * 5);
    sg.dispose();
    for (let i = 0; i < this.chunks.length * 6; i++) this.decoCrystals.acquire(Math.random(), 1);
    for (let i = 0; i < this.chunks.length * 5; i++) this.decoSpikes.acquire(Math.random(), 0.45);
    this.group.add(this.decoCrystals.mesh, this.decoSpikes.mesh);

    this.applyPalette(1);
  }

  /** Positions all wall chunks around x (used on reset). */
  reset(x: number): void {
    let iTop = 0;
    let iBottom = 0;
    for (const c of this.chunks) {
      const k = c.dir > 0 ? iTop++ : iBottom++;
      c.x0 = x - CHUNK_W * 2 + k * CHUNK_W;
      this.buildChunk(c);
    }
  }

  private buildChunk(c: WallChunk): void {
    const pos = c.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const seed = this.profile.seed;
    for (let r = 0; r < SECTION.length; r++) {
      const [dy, z] = SECTION[r];
      for (let s = 0; s <= SEGMENTS; s++) {
        const x = c.x0 + (s / SEGMENTS) * CHUNK_W;
        const base = c.dir > 0 ? this.profile.ceil(x) : this.profile.floor(x);
        // Roughness only pushes the visual edge outwards so it never covers the safe corridor.
        const rough = 0.04 + 0.14 * Math.abs(noise1(x * 2.3, seed + c.dir)) + 0.08 * Math.abs(noise1(x * 6.1, seed + 5));
        const n = noise3(x * 0.8, r * 1.7, c.dir * 3 + seed);
        const out = dy + (r === 4 ? rough : rough + n * 0.35 * Math.min(1, dy + 0.3));
        const i = (r * (SEGMENTS + 1) + s) * 3;
        arr[i] = x + (r === 4 ? 0 : n * 0.15);
        arr[i + 1] = base + c.dir * out;
        arr[i + 2] = z + n * 0.3;
      }
    }
    pos.needsUpdate = true;
    c.mesh.geometry.computeVertexNormals();

    // Decorations belonging to this chunk.
    const rng = this.rng;
    rng.reseed(Math.floor(c.x0 * 13.7) ^ (c.dir > 0 ? 0x55 : 0xaa));
    for (let k = 0; k < 6; k++) {
      const slot = c.index * 6 + k;
      const x = c.x0 + rng.range(0, CHUNK_W);
      const base = c.dir > 0 ? this.profile.ceil(x) : this.profile.floor(x);
      const z = rng.range(-2.2, -0.4);
      const tilt = rng.range(-0.6, 0.6);
      this.tmpQ.setFromAxisAngle(this.axisZ, (c.dir > 0 ? Math.PI : 0) + tilt);
      this.tmpQ2.setFromAxisAngle(this.axisX, rng.range(-0.5, 0.5));
      this.tmpQ.multiply(this.tmpQ2);
      const s = rng.range(0.08, 0.2);
      const len = rng.range(0.3, 0.8) * (z < -1 ? 1.6 : 1);
      this.tmpP.set(x, base + c.dir * (0.5 + (-z) * 0.35), z);
      this.tmpS.set(s, len, s);
      this.decoCrystals.set(slot, this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS));
    }
    for (let k = 0; k < 5; k++) {
      const slot = c.index * 5 + k;
      const x = c.x0 + rng.range(0, CHUNK_W);
      const z = rng.range(-6.5, -3.5);
      const base = (c.dir > 0 ? this.profile.ceil(x) : this.profile.floor(x)) + c.dir * 2.6;
      this.tmpQ.setFromAxisAngle(this.axisZ, c.dir > 0 ? Math.PI : 0);
      const len = rng.range(1.5, 4.2);
      this.tmpP.set(x, base, z);
      this.tmpS.set(rng.range(0.4, 0.9), len, rng.range(0.4, 0.9));
      this.decoSpikes.set(slot, this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS));
    }
  }

  /** Size of the low-resolution background target (in drawing-buffer pixels). */
  setSize(width: number, height: number, scale: number): void {
    this.bgScale = scale;
    this.bgWidth = Math.max(16, Math.round(width * scale));
    this.bgHeight = Math.max(16, Math.round(height * scale));
    this.target?.setSize(this.bgWidth, this.bgHeight);
  }

  /** Renders far scenery into its target. Returns the texture to use as scene background. */
  renderBackground(renderer: THREE.WebGLRenderer, camera: THREE.Camera): THREE.Texture {
    if (!this.target) {
      const ext = renderer.extensions;
      const hdr = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
      this.target = new THREE.WebGLRenderTarget(this.bgWidth, this.bgHeight, {
        type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer: true,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    }
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.bgScene, camera);
    renderer.setRenderTarget(prev);
    return this.target.texture;
  }

  /** Drops GPU targets (context restore / quality change); recreated lazily. */
  resetTargets(): void {
    this.target?.dispose();
    this.target = null;
  }

  get backgroundScale(): number {
    return this.bgScale;
  }

  setQuality(level: number): void {
    this.dust.geometry.setDrawRange(0, level === 0 ? 140 : level === 1 ? 260 : this.maxDust);
    this.fogLayers[0].visible = level > 0;
    this.fogLayers[2].visible = level > 1;
    this.bgLayers[1].visible = level > 0;
    this.decoSpikes.mesh.visible = level > 0;
  }

  setPointScale(v: number): void {
    this.dustMat.uniforms.uPointScale.value = v;
  }

  // --- Biomes -------------------------------------------------------------------------

  private paletteFrom(b: BiomeDef) {
    return {
      rock: new THREE.Color(b.rock),
      rock2: new THREE.Color(b.rock2),
      rim: new THREE.Color(b.rim),
      accent: new THREE.Color(b.accent),
      accent2: new THREE.Color(b.accent2),
      fog: new THREE.Color(b.fog),
      skyTop: new THREE.Color(b.skyTop),
      skyBottom: new THREE.Color(b.skyBottom),
      water: new THREE.Color(b.water),
      particle: new THREE.Color(b.particle),
      silhouette: b.silhouette,
      vein: b.veinGlow,
    };
  }

  private copyPalette(dst: ReturnType<EnvironmentManager['paletteFrom']>, b: BiomeDef): void {
    dst.rock.setHex(b.rock);
    dst.rock2.setHex(b.rock2);
    dst.rim.setHex(b.rim);
    dst.accent.setHex(b.accent);
    dst.accent2.setHex(b.accent2);
    dst.fog.setHex(b.fog);
    dst.skyTop.setHex(b.skyTop);
    dst.skyBottom.setHex(b.skyBottom);
    dst.water.setHex(b.water);
    dst.particle.setHex(b.particle);
    dst.silhouette = b.silhouette;
    dst.vein = b.veinGlow;
  }

  get currentBiome(): number {
    return this.biome;
  }

  /** Starts a smooth palette transition (or instant). */
  setBiome(index: number, instant = false): void {
    if (index === this.biome && this.blend >= 1 && !instant) return;
    // Start from whatever is currently displayed.
    const u = this.shared;
    this.from.rock.copy(u.uRock.value);
    this.from.rock2.copy(u.uRock2.value);
    this.from.rim.copy(u.uRim.value);
    this.from.accent.copy(u.uAccent.value);
    this.from.accent2.copy(u.uAccent2.value);
    this.from.fog.copy(u.uFogColor.value);
    this.from.skyTop.copy(u.uSkyTop.value);
    this.from.skyBottom.copy(u.uSkyBottom.value);
    this.from.water.copy(u.uWater.value);
    this.from.particle.copy(this.dustMat.uniforms.uColor.value);
    this.from.silhouette = u.uSilhouette.value;
    this.from.vein = u.uVein.value;
    this.biome = index;
    const b = BIOMES[index];
    this.copyPalette(this.to, b);
    this.blend = instant ? 1 : 0;
    this.applyParticleStyle(b.particleStyle);
    if (instant) this.applyPalette(1);
    this.onBiomeVisual?.(b);
  }

  private applyParticleStyle(style: ParticleStyle): void {
    const s = PARTICLE_STYLES[style];
    const u = this.dustMat.uniforms;
    u.uDrift.value.set(s.drift[0], s.drift[1]);
    u.uSwirl.value = s.swirl;
    u.uSizeScale.value = s.size;
    u.uSquare.value = s.square ? 1 : 0;
  }

  private applyPalette(t: number): void {
    const u = this.shared;
    const f = this.from;
    const to = this.to;
    u.uRock.value.copy(f.rock).lerp(to.rock, t);
    u.uRock2.value.copy(f.rock2).lerp(to.rock2, t);
    u.uRim.value.copy(f.rim).lerp(to.rim, t);
    u.uAccent.value.copy(f.accent).lerp(to.accent, t);
    u.uAccent2.value.copy(f.accent2).lerp(to.accent2, t);
    u.uFogColor.value.copy(f.fog).lerp(to.fog, t);
    u.uSkyTop.value.copy(f.skyTop).lerp(to.skyTop, t);
    u.uSkyBottom.value.copy(f.skyBottom).lerp(to.skyBottom, t);
    u.uWater.value.copy(f.water).lerp(to.water, t);
    this.dustMat.uniforms.uColor.value.copy(f.particle).lerp(to.particle, t);
    u.uSilhouette.value = f.silhouette + (to.silhouette - f.silhouette) * t;
    u.uVein.value = f.vein + (to.vein - f.vein) * t;
  }

  /** Per-frame update: recycle walls, keep planes in front of the camera, biome blend. */
  update(dt: number, camera: THREE.PerspectiveCamera, silhouetteBoost: number): void {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 2.5);
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      this.applyPalette(e);
    }
    this.shared.uSilhouette.value = this.blend >= 1 ? this.to.silhouette * silhouetteBoost : this.shared.uSilhouette.value;

    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const aspect = camera.aspect;
    const fit = (m: THREE.Mesh, extra = 1.25, followY = 1) => {
      const dist = camZ - m.position.z;
      const h = 2 * tanHalf * dist * extra;
      m.scale.set(h * aspect, h, 1);
      m.position.x = camX;
      m.position.y = camY * followY;
    };
    for (const l of this.bgLayers) fit(l, 1.3);
    for (const f of this.fogLayers) fit(f, 1.4);
    fit(this.echoPlane, 1.2);

    // Water: horizontal plane from just behind the play area to the far layer.
    const halfW = tanHalf * (camZ + 12) * aspect * 1.3;
    this.water.scale.set(halfW * 2, 1, 10.5);
    this.water.position.set(camX, this.profile.floor(camX) - 0.55, -6.6);

    this.dustMat.uniforms.uCam.value.copy(camera.position);

    // Recycle wall chunks.
    const viewHalf = tanHalf * camZ * aspect + 3;
    for (const c of this.chunks) {
      if (c.x0 + CHUNK_W < camX - viewHalf - 2) {
        let maxX = -Infinity;
        for (const o of this.chunks) if (o.dir === c.dir) maxX = Math.max(maxX, o.x0);
        c.x0 = maxX + CHUNK_W;
        this.buildChunk(c);
      }
    }
  }

  dispose(): void {
    for (const c of this.chunks) c.mesh.geometry.dispose();
    for (const m of [...this.bgLayers, ...this.fogLayers, this.water, this.echoPlane]) m.geometry.dispose();
    this.dust.geometry.dispose();
    this.dustMat.dispose();
    this.decoCrystals.dispose();
    this.decoSpikes.dispose();
    this.target?.dispose();
    void this.lib;
  }
}
