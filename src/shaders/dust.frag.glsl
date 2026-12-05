varying float vAlpha;
varying vec3 vWorld;
varying float vPhase;

uniform vec3 uColor;
uniform float uSquare;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = uSquare > 0.5 ? max(abs(c.x), abs(c.y)) * 1.4 : length(c);
  float a = smoothstep(0.5, 0.0, d);
  vec4 echo = echoLight(vWorld, 0.4, 0.35);
  float twinkle = 0.6 + 0.4 * sin(uTime * 2.0 + vPhase * 40.0);
  float base = 0.12 + uGlobalReveal * 0.2;
  vec3 col = uColor * (base * twinkle + echo.a * 1.6) + echo.rgb * 0.6;
  col *= a * vAlpha;
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
