import { Color, Vector3 } from 'three';
import { clamp, keyed, lerp, smoothstep } from '../core/math';
import type { Conditions } from './WeatherSystem';

export const SUNRISE = 6.2, SUNSET = 20.2;
/** height of the sun | zenith | horizon | glow around the sun | sunlight | light from the sky */
const DAY = [
  [-0.3, 0.0035, 0.006, 0.017, 0.011, 0.016, 0.032, 0, 0, 0, 0, 0, 0, 0.018, 0.026, 0.055],
  [-0.1, 0.012, 0.026, 0.085, 0.1, 0.085, 0.15, 0.32, 0.1, 0.09, 0, 0, 0, 0.05, 0.06, 0.12],
  [0.0, 0.045, 0.1, 0.24, 0.5, 0.27, 0.24, 1.7, 0.55, 0.16, 1.1, 0.34, 0.1, 0.19, 0.18, 0.26],
  [0.1, 0.075, 0.17, 0.38, 0.62, 0.43, 0.33, 1.7, 0.85, 0.32, 3.0, 1.55, 0.62, 0.32, 0.33, 0.42],
  [0.3, 0.09, 0.225, 0.5, 0.56, 0.57, 0.56, 1.0, 0.72, 0.42, 3.9, 2.85, 1.75, 0.44, 0.52, 0.64],
  [0.75, 0.085, 0.24, 0.57, 0.46, 0.62, 0.74, 0.5, 0.48, 0.42, 4.1, 3.7, 3.15, 0.5, 0.62, 0.78],
] as const;
const row: number[] = [];

/** Colours and directions of the light for a moment of the day and a kind of weather. */
export class Daylight {
  readonly sun = new Vector3(); readonly moon = new Vector3();
  /** Whichever of the two is lighting the ground. */
  readonly key = new Vector3();
  readonly zenith = new Color(); readonly horizon = new Color(); readonly glow = new Color();
  readonly sunlight = new Color(); readonly keyLight = new Color(); readonly ambient = new Color(); readonly ground = new Color();
  night = 0;

  update(time: number, w: Conditions) {
    const up = time > SUNRISE && time < SUNSET, a = up ? ((time - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI : Math.PI + (((time - SUNSET + 24) % 24) / (24 - SUNSET + SUNRISE)) * Math.PI;
    this.sun.set(Math.cos(a), Math.sin(a) * 0.9, 0.5 * Math.sin(a)).normalize();
    this.moon.set(-Math.cos(a) * 0.8, -Math.sin(a) * 0.75 + 0.12, 0.45).normalize();
    keyed(DAY, this.sun.y, row);
    this.zenith.setRGB(row[0], row[1], row[2]); this.horizon.setRGB(row[3], row[4], row[5]); this.glow.setRGB(row[6], row[7], row[8]);
    this.sunlight.setRGB(row[9], row[10], row[11]); this.ambient.setRGB(row[12], row[13], row[14]);
    this.night = smoothstep(0.02, -0.16, this.sun.y);
    // Overcast skies lose their colour and most of their light.
    const grey = smoothstep(0.5, 1, w.cover) * lerp(0.55, 1, w.thick), dim = 1 - grey * 0.5;
    for (const [c, k] of [[this.zenith, 0.75], [this.horizon, 0.62], [this.glow, 0.8]] as const) { const l = (c.r + c.g + c.b) / 3; c.lerp(GREY.setRGB(l * 0.86, l * 0.98, l * 1.1), grey * k).multiplyScalar(lerp(1, 0.62, grey)); }
    this.sunlight.multiplyScalar(1 - grey * 0.93);
    this.ambient.multiplyScalar(dim * lerp(1, 0.8, w.thick * grey));
    const moon = this.night * clamp(this.moon.y * 3, 0, 1) * (1 - grey * 0.85);
    const day = this.sunlight.r > 0.12;
    this.key.copy(day ? this.sun : this.moon); if (this.key.y < 0.06) { this.key.y = 0.06; this.key.normalize(); }
    this.keyLight.copy(day ? this.sunlight : MOON).multiplyScalar(day ? smoothstep(0.1, 0.5, this.sunlight.r) : moon);
    this.ground.copy(this.ambient).lerp(this.keyLight, 0.06).multiplyScalar(0.55);
  }
}
const GREY = new Color(), MOON = new Color(0.12, 0.17, 0.3);
