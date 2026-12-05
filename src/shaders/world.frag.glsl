// Material for every gameplay surface. One shader, several looks via defines:
// ROCK (default), CRYSTAL, ORGANIC, CREATURE, WEB.
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vObj;
varying float vSeed;
varying float vTint;

uniform float uOpacity;

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.6);

  vec4 echo = echoLight(vWorldPos, 0.6, 0.55);
  vec3 toBat = uBatPos - vWorldPos;
  float db = length(toBat);
  float batAtt = 1.0 / (1.0 + db * db * 0.55);
  float batDiff = max(dot(N, toBat / max(db, 1e-3)), 0.0) * 0.75 + 0.25;
  vec3 batLight = uBatLight * batAtt * batDiff;
  float ambient = 0.032 + uGlobalReveal * 0.55;
  // Soft "key" from above so shapes always read a little.
  float key = max(N.y, 0.0) * 0.06 + max(N.z, 0.0) * 0.04;

  vec3 col;
  float alpha = 1.0;

#if defined(CRYSTAL)
  float facet = abs(sin(vObj.y * 9.0 + vSeed * 40.0)) * 0.3 + 0.7;
  vec3 tint = mix(uAccent, uAccent2, fract(vSeed * 7.31));
  float inner = 0.16 + 0.12 * sin(uTime * 1.7 + vSeed * 30.0);
  col = tint * (inner * facet + fres * 0.9) * (0.6 + uSilhouette);
  col += tint * echo.a * (0.6 + fres * 1.8);
  col += batLight * tint * 1.2;
  col += tint * uGlobalReveal * 0.5;
#elif defined(CREATURE)
  float pulse = 0.5 + 0.5 * sin(uTime * 3.0 + vSeed * 30.0);
  vec3 tint = mix(uAccent2, uAccent, 0.35);
  col = tint * (0.35 + 0.55 * pulse) * (0.4 + fres * 1.6);
  col += vec3(1.0) * smoothstep(0.55, 0.95, ndv) * 0.35 * pulse;
  col += tint * echo.a * 1.4;
#elif defined(WEB)
  col = mix(uRim, vec3(0.85), 0.5) * (uSilhouette * 0.55 + echo.a * 2.2 + uGlobalReveal * 0.6);
  col += batLight * 0.9;
  alpha = clamp(0.2 + echo.a * 1.6 + uGlobalReveal * 0.5 + batAtt * 0.6, 0.0, 1.0);
#else
  // ROCK / ORGANIC share the procedural rock body.
  vec3 sp = vObj * 2.2 + vSeed * 17.0;
  float n = fbm(sp);
  vec3 albedo = mix(uRock, uRock2, smoothstep(0.35, 0.75, n));
  float strata = smoothstep(0.42, 0.5, fract(vWorldPos.y * 1.3 + n * 0.8));
  albedo *= 0.8 + 0.25 * strata;
#ifdef ORGANIC
  albedo = mix(albedo, uAccent2 * 0.25, 0.35);
#endif
  col = albedo * (ambient + key + batLight * 1.6 + echo.rgb * 0.9);
  col += uRim * fres * uSilhouette * 0.7 * vTint;
  col += echo.rgb * fres * 1.15;
  // Emissive veins (ice glow, lava cracks...).
  float veinMask = smoothstep(0.45, 0.75, vnoise(vObj * 0.9 + vSeed * 5.0 + 3.0));
  float vein = smoothstep(0.025, 0.0, abs(n - 0.52)) * uVein * mix(0.25, 1.0, veinMask);
  col += uAccent * vein * (0.55 + echo.a * 1.5);
#ifdef ORGANIC
  // Bioluminescent spots.
  float spots = smoothstep(0.78, 0.86, vnoise(vObj * 9.0 + vSeed * 31.0));
  float glow = 0.45 + 0.35 * sin(uTime * 2.0 + vSeed * 12.0);
  col += uAccent * spots * glow * 1.4;
#endif
  col *= vTint;
#endif

  col = applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, alpha * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
