// Deterministic randomness: a small seeded generator plus smooth value noise, so
// every island and every planted tree looks the same for a given seed.

export function hashString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(...parts) {
  return mulberry32(hashString(parts.join(':')));
}

export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

// Hash a block coordinate to 0..1. Used for per-block colour variation so the
// world does not look like flat plastic.
export function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Cheap 2D value noise. Two octaves are enough for island silhouettes.
export function noise2(x, z, seed = 0) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = smooth(x - xi);
  const zf = smooth(z - zi);
  const a = hash3(xi, seed, zi);
  const b = hash3(xi + 1, seed, zi);
  const c = hash3(xi, seed, zi + 1);
  const d = hash3(xi + 1, seed, zi + 1);
  const top = a + (b - a) * xf;
  const bottom = c + (d - c) * xf;
  return top + (bottom - top) * zf;
}

export function fbm2(x, z, seed = 0) {
  return noise2(x, z, seed) * 0.65 + noise2(x * 2.13, z * 2.13, seed + 91) * 0.35;
}
