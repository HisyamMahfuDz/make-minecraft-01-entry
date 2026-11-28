// Deterministic randomness for Skybloom: one seed in, the same sky every time. A small counter-based
// generator for ordered draws, and a smooth value noise for island shapes.

/** A 32-bit generator from a seed (mulberry32). Each call returns a float in [0, 1). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable integer hash of a cell and a salt, so terrain noise needs no stored table. */
export function hash2(x, z, salt) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(salt | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A stable float in [0, 1) for a cell and a salt. */
export function hashUnit(x, z, salt) {
  return hash2(x, z, salt) / 4294967296;
}

/** A smooth 2D value noise in [0, 1): four cell corners, smoothstep between them. */
export function valueNoise2(x, z, salt) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hashUnit(x0, z0, salt);
  const b = hashUnit(x0 + 1, z0, salt);
  const c = hashUnit(x0, z0 + 1, salt);
  const d = hashUnit(x0 + 1, z0 + 1, salt);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

/** A whole number in [min, max] from an rng. */
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** One of a list, from an rng. */
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}
