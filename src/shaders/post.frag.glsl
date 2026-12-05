// Final screen pass: subtle refraction around echo wave fronts, gentle
// chromatic split, vignette, film grain and game-over desaturation.
uniform sampler2D tDiffuse;
uniform vec4 uEchoScreen[6]; // xy = uv centre, z = radius (in uv.y units), w = intensity
uniform float uAspect;
uniform float uTime;
uniform float uDistortion;
uniform float uVignette;
uniform float uGrain;
uniform float uSaturation;
uniform float uFlash;
uniform vec3 uFlashColor;
varying vec2 vUv;

void main() {
  vec2 uv = vUv;
  vec2 offset = vec2(0.0);
  float ringSum = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 e = uEchoScreen[i];
    if (e.w <= 0.002) continue;
    vec2 d = uv - e.xy;
    d.x *= uAspect;
    float len = length(d);
    float x = (len - e.z) / 0.018;
    float ring = exp(-x * x) * e.w;
    offset += (d / max(len, 1e-4)) * ring;
    ringSum += ring;
  }
  offset.x /= uAspect;
  uv -= offset * uDistortion;
  float ca = ringSum * uDistortion * 0.6 + 0.0006;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + vec2(ca, 0.0)).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - vec2(ca, 0.0)).b;

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uSaturation);

  vec2 v = vUv - 0.5;
  v.x *= uAspect;
  float vig = smoothstep(0.95, 0.25, length(v));
  col *= mix(1.0, vig, uVignette);

  float g = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * uGrain;
  col += uFlashColor * uFlash;

  gl_FragColor = vec4(col, 1.0);
}
