// Procedural parallax layer: cave silhouettes, distant crystals and light shafts.
// The plane follows the camera; content is computed from world X, so moving the
// camera produces correct perspective parallax for free (one draw call per layer).
varying vec2 vUv;
varying vec3 vWorldPos;

uniform vec3 uSkyTop;
uniform vec3 uSkyBottom;
uniform float uLayer;      // 0 = farthest ... 1 = nearest
uniform float uSeed;
uniform float uOpaque;     // farthest layer draws the sky gradient
uniform float uShafts;

float n1(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i + uSeed), hash11(i + 1.0 + uSeed), u);
}

float ridge(float x) {
  return n1(x) * 0.6 + n1(x * 2.3 + 7.0) * 0.3 + n1(x * 5.1 + 3.0) * 0.1;
}

// Spikes (stalactites / stalagmites) as a sawtooth of random heights.
float spikes(float x, float width, float salt) {
  float c = floor(x / width);
  float f = fract(x / width);
  float h = hash11(c * 1.7 + salt + uSeed);
  float shape = 1.0 - abs(f - 0.5) * 2.0;
  shape = pow(shape, 1.6);
  return step(0.35, h) * h * shape;
}

void main() {
  float x = vWorldPos.x;
  float y = vWorldPos.y;
  float depth = -vWorldPos.z;
  float scale = mix(2.0, 1.0, uLayer);
  // Silhouettes are kept outside the gameplay corridor once projected
  // (the nearer the layer, the further out its rocks sit).
  float ceilBase = mix(12.0, 8.2, uLayer);
  float floorBase = -mix(12.5, 8.4, uLayer);
  float spikeLen = mix(6.5, 2.6, uLayer);
  float ceilY = ceilBase - ridge(x * 0.08 / scale) * spikeLen * 0.6;
  float floorY = floorBase + ridge(x * 0.07 / scale + 40.0) * spikeLen * 0.5;
  ceilY -= spikes(x, 1.3 * scale, 1.0) * spikeLen + spikes(x + 0.4, 0.55 * scale, 5.0) * spikeLen * 0.35;
  floorY += spikes(x + 0.6, 1.6 * scale, 9.0) * spikeLen * 0.8;

  // Occasional pillars joining ceiling and floor.
  float pc = floor(x / (14.0 * scale));
  float pf = fract(x / (14.0 * scale));
  float pillar = step(0.55, hash11(pc + uSeed * 3.0)) * (1.0 - smoothstep(0.03, 0.05 + 0.02 * sin(y * 1.3), abs(pf - 0.5)));

  float aa = fwidth(y) * 1.5 + 0.01;
  float solidC = smoothstep(ceilY - aa, ceilY + aa, y);
  float solidF = 1.0 - smoothstep(floorY - aa, floorY + aa, y);
  float solid = max(max(solidC, solidF), pillar);

  // Distance to the silhouette edge, for a faint rim light.
  float edge = min(abs(y - ceilY), abs(y - floorY));
  float rim = exp(-edge * 6.0) * solid;

  vec3 sky = mix(uSkyBottom, uSkyTop, smoothstep(-6.0, 9.0, y));
  vec4 echo = echoLight(vWorldPos, 0.25, 0.08);
  float echoK = mix(0.12, 0.35, uLayer);

  vec3 rockCol = uRock * (0.22 + 0.2 * uLayer) + uRim * rim * uSilhouette * 0.3;
  rockCol += echo.rgb * echoK * (0.4 + rim * 2.0);
  rockCol += uRock2 * uGlobalReveal * 0.3;

  vec3 col = sky;
  // Distant glowing crystals embedded in the silhouettes.
  vec2 cell = floor(vec2(x, y) / (0.9 * scale));
  vec2 cf = fract(vec2(x, y) / (0.9 * scale)) - 0.5;
  float h = hash11(cell.x * 13.1 + cell.y * 71.7 + uSeed);
  float glowMask = step(0.93, h) * solid;
  float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 2.0) + h * 50.0);
  float g = exp(-dot(cf, cf) * 38.0) * glowMask * tw;
  vec3 glowCol = mix(uAccent, uAccent2, fract(h * 13.0));

  // Light shafts falling from cracks in the ceiling (simulated volumetrics).
  float shafts = 0.0;
  if (uShafts > 0.0) {
    float sc = floor((x + y * 0.25) / 7.0);
    float sf = fract((x + y * 0.25) / 7.0) - 0.5;
    float sh = hash11(sc + uSeed * 5.0);
    float flick = 0.7 + 0.3 * sin(uTime * 0.6 + sh * 20.0);
    shafts = step(0.5, sh) * exp(-sf * sf * 90.0) * smoothstep(-6.0, 6.0, y) * flick * uShafts;
  }

  col = mix(col, rockCol, solid);
  col += glowCol * g * mix(0.9, 1.6, uLayer);
  col += mix(uFogColor, uAccent, 0.25) * shafts * 0.35 * (1.0 - solid);
  col += echo.rgb * 0.02 * (1.0 - solid) * uLayer;

  float fogK = 1.0 - exp(-depth * uFogDensity * 0.7);
  col = mix(col, uFogColor, fogK * 0.85);

  float alpha = mix(solid + g, 1.0, uOpaque);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
