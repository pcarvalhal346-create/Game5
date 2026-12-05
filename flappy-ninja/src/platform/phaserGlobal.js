/**
 * Used only by the "artifact" build (vite.artifact.config.js): Phaser is loaded
 * from a pinned CDN <script> as the global `Phaser` instead of being bundled.
 * Re-exports the namespaces the game imports via `import * as Phaser from 'phaser'`.
 */
const P = globalThis.Phaser;
if (!P) throw new Error('Phaser failed to load from the CDN.');

export default P;
export const Game = P.Game;
export const Scene = P.Scene;
export const Scale = P.Scale;
export const WEBGL = P.WEBGL;
export const Geom = P.Geom;
export const GameObjects = P.GameObjects;
export const TintModes = P.TintModes;
const MathNS = P.Math;
export { MathNS as Math };
