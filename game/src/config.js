// Skybloom — every tunable number and the shape of the world lives here.
// Coordinates: x/z are the ground plane, y points up. One block is one unit.

export const DEFAULT_SEED = 7;

export const PHYSICS = {
  gravity: 27,
  jump: 8.6,
  walk: 5.4,
  sprint: 7.6,
  climb: 3.6,
  radius: 0.32,
  height: 1.72,
  eye: 1.56,
  reach: 6.5,
  terminal: 42,
};

export const RULES = {
  shards: 12,
  lives: 3,
  sunSeconds: 480,
  growMin: 20,
  growMax: 40,
  maxTree: 10,
  minTree: 7,
  seedStart: 6,
  fallY: -14,
};

export const SCORE = {
  shard: 500,
  life: 250,
  second: 4,
};

export const ISLANDS = [
  { id: 'hearth', name: 'Hearth Isle', cx: 0, cz: 0, radius: 15, top: 42, depth: 15 },
  { id: 'drift', name: 'Drift Isle', cx: 33, cz: -9, radius: 10, top: 47, depth: 11 },
  { id: 'high', name: 'High Bloom', cx: -26, cz: 15, radius: 8, top: 55, depth: 10 },
];

// Floating shard anchors: h is the height of the shard above the local ground.
// Low ones reward a jump, high ones need a grown bloomtree to climb.
export const SHARD_SPOTS = [
  { x: 5, z: 3, h: 5 },
  { x: -6, z: 7, h: 8 },
  { x: 9, z: -7, h: 11 },
  { x: -4, z: -9, h: 14 },
  { x: 33, z: -9, h: 6 },
  { x: 37, z: -6, h: 9 },
  { x: 30, z: -13, h: 12 },
  { x: 36, z: -13, h: 15 },
  { x: -26, z: 15, h: 5 },
  { x: -23, z: 18, h: 8 },
  { x: -28, z: 12, h: 11 },
  { x: -24, z: 9, h: 14 },
];

export const HOTBAR = ['soil', 'stone', 'wood', 'leaf', 'sand', 'bloom'];

export const STARTER_BLOCKS = {
  soil: 24,
  stone: 32,
  wood: 16,
  leaf: 12,
  sand: 10,
  bloom: 4,
};

export const PALETTE = {
  skyTop: 0x2d6fd2,
  skyHorizon: 0xcfe9ff,
  skyLow: 0xf4e6d8,
  fog: 0xcfe4f5,
  sun: 0xfff2c4,
  cloud: 0xfffdf8,
  shard: 0x8ef0ff,
  shardGlow: 0x6ad8ff,
};

export const SHOT_STATS = {
  play: { shards: 6, lives: 2, sunLeft: 277, seeds: 9 },
  grow: { shards: 9, lives: 2, sunLeft: 233, seeds: 4 },
  win: { shards: 12, lives: 2, elapsed: 312 },
};
