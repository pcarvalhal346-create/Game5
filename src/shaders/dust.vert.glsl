// Ambient particles (dust, spores, snow, embers...). Positions wrap around the
// camera inside the vertex shader, so the CPU never touches them.
attribute vec4 aData; // x: random, y: random, z: size, w: phase

uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;        // wrap box size
uniform vec2 uDrift;      // global drift velocity (biome style)
uniform float uSwirl;
uniform float uPointScale;
uniform float uSizeScale;

varying float vAlpha;
varying vec3 vWorld;
varying float vPhase;

void main() {
  vec3 p = position;
  float t = uTime;
  p.x += uDrift.x * t + sin(t * 0.3 + aData.w * 6.28) * uSwirl;
  p.y += uDrift.y * t + cos(t * 0.4 + aData.x * 6.28) * uSwirl;
  // Wrap inside a box centred on the camera (with parallax by depth).
  vec3 c = uCam * vec3(1.0, 0.5, 0.0);
  p.xy = mod(p.xy - c.xy + uBox.xy * 0.5, uBox.xy) - uBox.xy * 0.5 + c.xy;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vPhase = aData.w;
  vec4 mv = viewMatrix * world;
  gl_Position = projectionMatrix * mv;
  float size = aData.z * uSizeScale * 0.035;
  gl_PointSize = size * uPointScale / max(0.5, -mv.z);
  vAlpha = 0.35 + 0.65 * aData.y;
}
