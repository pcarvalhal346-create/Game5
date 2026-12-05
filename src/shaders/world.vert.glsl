// Generic vertex shader for rocks, crystals, organics and creatures.
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vObj;
varying float vSeed;
varying float vTint;

#ifdef INSTANCED_ATTRS
attribute float aSeed;
attribute float aTint;
#endif



void main() {
  vec3 pos = position;
  vec3 nrm = normal;
  float seed = 0.0;
  float tint = 1.0;
#ifdef INSTANCED_ATTRS
  seed = aSeed;
  tint = aTint;
#endif

#ifdef SWAY
  // Gentle sway for vines and webs: more motion further from the anchor.
  float k = clamp(abs(pos.y), 0.0, 1.0);
  pos.x += sin(uTime * 1.3 + seed * 20.0 + pos.y * 3.0) * 0.06 * k;
#endif
#ifdef CREATURE
  float pulse = sin(uTime * 3.0 + seed * 30.0);
  pos *= 1.0 + 0.06 * pulse;
  pos.y += sin(uTime * 2.0 + pos.x * 5.0 + seed * 9.0) * 0.04 * step(pos.y, 0.0);
#endif

  vec4 p = vec4(pos, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  nrm = mat3(instanceMatrix) * nrm;
#endif
  vec4 world = modelMatrix * p;
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * nrm);
  vObj = position;
  vSeed = seed;
  vTint = tint;
  gl_Position = projectionMatrix * viewMatrix * world;
}
