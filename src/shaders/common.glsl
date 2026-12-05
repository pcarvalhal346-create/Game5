// ---------------------------------------------------------------------------
// Shared uniforms and helpers for every world material of ECHO BAT.
// Echo waves are evaluated per fragment so walls, crystals, fog and dust all
// react to the same sound pulses.
// ---------------------------------------------------------------------------
#define MAX_ECHOES 6

uniform float uTime;
uniform vec4 uEchoA[MAX_ECHOES];   // xy = origin, z = radius, w = intensity
uniform vec4 uEchoB[MAX_ECHOES];   // rgb = colour, w = ring width
uniform float uGlobalReveal;       // Super Echo: lights the whole cave
uniform vec3 uBatPos;
uniform vec3 uBatLight;            // colour * intensity of the bat glow
uniform vec3 uRock;
uniform vec3 uRock2;
uniform vec3 uRim;
uniform vec3 uAccent;
uniform vec3 uAccent2;
uniform vec3 uFogColor;
uniform float uSilhouette;
uniform float uVein;
uniform float uFogDensity;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z);
}

float fbm(vec3 p) {
#ifdef LOW_QUALITY
  return vnoise(p);
#else
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return s / 0.875;
#endif
}

// Returns rgb = echo light, a = total reveal amount at world position wp.
// depthDelay makes waves reach far layers later (and weaker).
vec4 echoLight(vec3 wp, float depthDelay, float behindK) {
  vec3 col = vec3(0.0);
  float reveal = 0.0;
  float wobble = (vnoise(vec3(wp.xy * 2.2, uTime * 0.8)) - 0.5) * 0.18;
  for (int i = 0; i < MAX_ECHOES; i++) {
    vec4 e = uEchoA[i];
    if (e.w <= 0.002) continue;
    float d = length(wp.xy - e.xy) + abs(wp.z) * depthDelay + wobble;
    float w = uEchoB[i].w;
    float x = (d - e.z) / w;
    float front = exp(-x * x);
    // Area already swept by the wave keeps glowing and fades with "time since hit".
    float behind = d < e.z ? exp(-(e.z - d) * 0.42) : 0.0;
    float a = (front * 1.5 + behind * behindK) * e.w;
    col += uEchoB[i].rgb * a;
    reveal += a;
  }
  return vec4(col, reveal);
}

vec3 applyFog(vec3 col, vec3 wp) {
  float depth = max(0.0, -wp.z);
  float f = 1.0 - exp(-depth * uFogDensity);
  // Denser fog near the bottom of the cave (cold air pooling over the water).
  f = clamp(f + smoothstep(-3.0, -6.5, wp.y) * 0.25 * smoothstep(0.0, 4.0, depth), 0.0, 1.0);
  return mix(col, uFogColor, f);
}
