// The block palette: Skybloom's eight living and dead materials, their look,
// whether they hold you up, and whether a bloomtree can be climbed.
// Every colour is our own: turf, loam, slate, bough, canopy, petal, dune, shard.

export const AIR = 0;
export const GRASS = 1;
export const SOIL = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAF = 5;
export const BLOOM = 6;
export const SAND = 7;
export const CRYSTAL = 8;

// top/side/bottom are the three face colours, gently shaded by the mesher.
export const BLOCKS = {
  [GRASS]: {
    id: GRASS,
    name: 'Meadow turf',
    top: 0x79c94f,
    side: 0x5aa544,
    bottom: 0x8a5a3a,
    solid: true,
    climbable: false,
    seeds: 1,
    breakParticle: 0x6fbf49,
  },
  [SOIL]: {
    id: SOIL,
    name: 'Warm loam',
    top: 0x91603c,
    side: 0x8a5a3a,
    bottom: 0x7a4c31,
    solid: true,
    climbable: false,
    seeds: 1,
    breakParticle: 0x9a6842,
  },
  [STONE]: {
    id: STONE,
    name: 'Pale slate',
    top: 0xa2abb8,
    side: 0x8d97a6,
    bottom: 0x7c8592,
    solid: true,
    climbable: false,
    seeds: 0,
    breakParticle: 0x9aa4b2,
  },
  [WOOD]: {
    id: WOOD,
    name: 'Bough',
    top: 0xc49a6c,
    side: 0x9a6a45,
    bottom: 0x8a5c3b,
    solid: true,
    climbable: true,
    seeds: 0,
    breakParticle: 0xa97750,
  },
  [LEAF]: {
    id: LEAF,
    name: 'Canopy',
    top: 0x63c765,
    side: 0x4fae58,
    bottom: 0x469a4f,
    solid: false, // you can push up through a canopy
    climbable: true,
    seeds: 0,
    breakParticle: 0x57b85e,
  },
  [BLOOM]: {
    id: BLOOM,
    name: 'Petal bloom',
    top: 0xff9ecb,
    side: 0xf07fb4,
    bottom: 0xdf6da4,
    solid: true,
    climbable: true,
    seeds: 2,
    breakParticle: 0xffa9d2,
  },
  [SAND]: {
    id: SAND,
    name: 'Dune dust',
    top: 0xf0e0ac,
    side: 0xe9d9a2,
    bottom: 0xdbc98f,
    solid: true,
    climbable: false,
    seeds: 0,
    breakParticle: 0xe9d9a2,
  },
  [CRYSTAL]: {
    id: CRYSTAL,
    name: 'Sunshard',
    top: 0xa8f6ff,
    side: 0x7fe6ff,
    bottom: 0x67d8f5,
    solid: false,
    climbable: false,
    seeds: 0,
    unbreakable: true,
    breakParticle: 0x9ff3ff,
  },
};

// The six blocks you can hold; the hotbar keys 1-6 map straight onto this list.
export const HOTBAR = [SOIL, STONE, WOOD, LEAF, BLOOM, SAND];

export function blockDef(id) {
  return BLOCKS[id] ?? null;
}

export function isSolid(id) {
  const def = BLOCKS[id];
  return Boolean(def && def.solid);
}

export function isClimbable(id) {
  const def = BLOCKS[id];
  return Boolean(def && def.climbable);
}

export function isOpaque(id) {
  return isSolid(id);
}

export function seedsFrom(id, rng) {
  const def = BLOCKS[id];
  if (!def || !def.seeds) return 0;
  let n = 0;
  for (let i = 0; i < def.seeds; i++) if (rng() < 0.9) n++;
  return n;
}

export function faceColor(id, face) {
  const def = BLOCKS[id];
  if (!def) return 0xffffff;
  if (face === 'top') return def.top;
  if (face === 'bottom') return def.bottom;
  return def.side;
}
