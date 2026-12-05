// Underground lake: dark, glossy, with fake reflections of the glowing cave and
// circular ripples triggered by echo waves.
varying vec2 vUv;
varying vec3 vWorldPos;

uniform vec3 uWater;

void main() {
  vec2 p = vWorldPos.xz;
  float depth = -vWorldPos.z;
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Animated ripple normal from two noise octaves.
  float t = uTime * 0.35;
  float n1v = vnoise(vec3(p * vec2(0.9, 2.4), t));
  float n2v = vnoise(vec3(p * vec2(2.1, 5.0) + 7.0, t * 1.7));
  vec3 N = normalize(vec3((n1v - 0.5) * 0.35 + (n2v - 0.5) * 0.15, 1.0, (n2v - 0.5) * 0.25));
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);

  vec3 col = uWater * 0.18;

  // Reflected streaks of distant glows (vertical smears, broken by ripples).
  float sx = vWorldPos.x * 0.35 + (n1v - 0.5) * 0.9;
  float cell = floor(sx);
  float f = fract(sx) - 0.5;
  float h = hash11(cell * 3.7 + 1.0);
  float streak = step(0.6, h) * exp(-f * f * 60.0) * (0.5 + 0.5 * sin(uTime * 1.3 + h * 40.0));
  vec3 refl = mix(uAccent, uAccent2, h) * streak * 0.55;
  refl += mix(uFogColor, uRim, 0.3) * 0.25;

  col += refl * (0.35 + fres * 1.4);

  // Echo ripples on the surface.
  float ripple = 0.0;
  for (int i = 0; i < MAX_ECHOES; i++) {
    vec4 e = uEchoA[i];
    if (e.w <= 0.002) continue;
    float d = length(vec2(vWorldPos.x - e.x, vWorldPos.z * 1.6));
    float x = (d - e.z * 0.85) / 0.35;
    ripple += exp(-x * x) * e.w * (0.6 + 0.4 * sin(d * 9.0 - uTime * 6.0));
    col += uEchoB[i].rgb * exp(-x * x) * e.w * 0.6;
  }
  col += uRim * ripple * 0.25;
  col += uWater * uGlobalReveal * 0.4;

  col = applyFog(col, vWorldPos);
  float edgeFade = smoothstep(1.4, 2.6, depth) * smoothstep(11.6, 9.0, depth);
  gl_FragColor = vec4(col, edgeFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
