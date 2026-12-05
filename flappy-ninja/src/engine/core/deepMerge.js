const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Returns a new object: `base` overridden by `override`, recursively for plain objects.
 * Arrays and primitives are replaced, never merged. Neither input is mutated.
 */
export function deepMerge(base, override) {
  if (!isPlainObject(base)) return override === undefined ? base : override;
  const out = { ...base };
  if (!isPlainObject(override)) return out;
  for (const key of Object.keys(override)) {
    const value = override[key];
    if (value === undefined) continue;
    out[key] = isPlainObject(base[key]) && isPlainObject(value) ? deepMerge(base[key], value) : value;
  }
  return out;
}

/** Recursively freezes a config object so gameplay code cannot mutate shared tuning by accident. */
export function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  }
  return obj;
}
