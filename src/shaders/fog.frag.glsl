// Drifting volumetric-looking fog sheets. They brighten when echo waves pass,
// giving the impression that sound is lighting up the air itself.
varying vec2 vUv;
varying vec3 vWorldPos;

uniform float uDensity;
uniform float uSeed;

void main() {
  vec2 p = vWorldPos.xy * 0.22;
  float t = uTime * 0.05;
  float n = fbm(vec3(p.x + t * 2.0 + uSeed, p.y * 1.6 - t, t + uSeed));
  n = smoothstep(0.35, 0.85, n);
  float band = smoothstep(-7.0, -2.0, vWorldPos.y) * 0.5 + smoothstep(6.0, 1.0, vWorldPos.y) * 0.5;
  vec4 echo = echoLight(vWorldPos, 0.3, 0.12);
  vec3 col = mix(uFogColor * 2.0, uRim, 0.1) * n * band;
  col += echo.rgb * n * 0.22;
  col += uAccent * uGlobalReveal * 0.05 * n;
  // Soft fade on the plane edges.
  float edge = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
  gl_FragColor = vec4(col * uDensity * edge, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
