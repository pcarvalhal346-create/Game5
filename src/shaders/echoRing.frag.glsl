// The visible sound waves themselves: thin luminous rings with trailing
// echoes, wobbling slightly as they travel. Rendered additively in HDR so the
// bloom pass makes them glow.
varying vec2 vUv;
varying vec3 vWorldPos;

uniform float uIntensity;

void main() {
  vec3 col = vec3(0.0);
  vec2 p = vWorldPos.xy;
  for (int i = 0; i < MAX_ECHOES; i++) {
    vec4 e = uEchoA[i];
    if (e.w <= 0.002) continue;
    vec2 d2 = p - e.xy;
    float ang = atan(d2.y, d2.x);
    float wob = (vnoise(vec3(ang * 3.0, e.z * 0.7, uTime)) - 0.5) * 0.12 * e.z / 8.0;
    float d = length(d2) + wob;
    float w = 0.05 + uEchoB[i].w * 0.08;
    float x0 = (d - e.z) / w;
    float ring = exp(-x0 * x0);
    // Soft halo around the crisp front.
    float xh = (d - e.z) / (w * 5.0);
    ring += exp(-xh * xh) * 0.1;
    float x1 = (d - (e.z - 0.4)) / (w * 0.9);
    ring += exp(-x1 * x1) * 0.28;
    // Faint fill inside the wave front.
    float fill = d < e.z ? 0.02 * exp(-(e.z - d) * 0.9) : 0.0;
    // Dashed arcs (sound "segments").
    float dash = 0.7 + 0.3 * smoothstep(-0.2, 0.6, sin(ang * 18.0 + e.z * 2.0));
    col += uEchoB[i].rgb * (ring * dash * 0.95 + fill) * e.w;
  }
  gl_FragColor = vec4(col * uIntensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
