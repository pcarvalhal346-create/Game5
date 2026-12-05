attribute vec3 aColor;
attribute vec2 aSizeAlpha;
// Pixels per world unit at distance 1 (drawing-buffer height / (2 tan(fov/2))).
uniform float uPointScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aSizeAlpha.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSizeAlpha.x * uPointScale / max(0.5, -mv.z);
}
