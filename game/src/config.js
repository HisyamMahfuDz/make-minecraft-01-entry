// Skybloom's tuning numbers in one place: the world's size, the three sky islands and their
// satellite islets, where the twelve sunshards stand, and how the player's body moves.

/** The voxel grid, in blocks. x runs east, y up, z south. */
export const WORLD = { sx: 96, sy: 64, sz: 96 };
/** Chunks are meshed separately so breaking one block never rebuilds the whole sky. */
export const CHUNK = 16;

export const GAME = {
  lives: 3,
  shardGoal: 12,
  /** The sun sets after eight minutes. */
  sunSeconds: 480,
  /** Below this y the player has fallen out of the sky. */
  voidY: -12,
  reach: 6,
  breakCooldown: 0.16,
  placeCooldown: 0.16,
  clickPickup: 1.9,
};

export const PLAYER = {
  half: 0.32,
  height: 1.8,
  eye: 1.58,
  walk: 6.0,
  sprint: 8.6,
  jump: 8.8,
  gravity: 26,
  maxFall: 38,
  climbSpeed: 3.7,
  stepUp: 1.02,
  sensitivity: 0.0021,
};

/** The home island, the middle terrace and the high crown, plus two small islets between them. */
export const ISLANDS = [
  { id: 'home', x: 28, y: 24, z: 56, rx: 12, rz: 11, salt: 11 },
  { id: 'middle', x: 51, y: 33, z: 42, rx: 9, rz: 8, salt: 23 },
  { id: 'high', x: 34, y: 44, z: 28, rx: 8, rz: 8, salt: 37 },
  { id: 'islet-a', x: 40, y: 25, z: 54, rx: 3.5, rz: 3, salt: 53, islet: true },
  { id: 'islet-b', x: 40, y: 38, z: 35, rx: 3.5, rz: 3, salt: 71, islet: true },
];

/** A shard's footprint: centred on (x, z), standing `lift` blocks above the island's surface. */
export const SHARDS = [
  { island: 'home', x: 31, z: 59, lift: 1 },
  { island: 'home', x: 23, z: 60, lift: 3 },
  { island: 'home', x: 34, z: 50, lift: 5 },
  { island: 'middle', x: 47, z: 39, lift: 1 },
  { island: 'middle', x: 55, z: 45, lift: 4 },
  { island: 'middle', x: 46, z: 46, lift: 6 },
  { island: 'high', x: 36, z: 29, lift: 1 },
  { island: 'high', x: 31, z: 25, lift: 3 },
  { island: 'high', x: 38, z: 23, lift: 5 },
  { island: 'high', x: 28, z: 30, lift: 7 },
  { island: 'islet-a', x: 40, z: 54, lift: 1 },
  { island: 'islet-b', x: 40, z: 35, lift: 1 },
];

/** Where the player wakes: the middle of the home island. */
export const SPAWN = { x: 28.5, z: 56.5 };

/** How long a planted seed takes, and how tall the bloomwood it becomes. */
export const GROWTH = { min: 22, max: 38, trunkMin: 8, trunkMax: 11 };

/** Starting blocks in the six-slot pouch, keyed by block id. */
export const START_BLOCKS = { 1: 10, 2: 16, 3: 20, 4: 8, 5: 6, 6: 6 };
/** Seeds at the start of a run. */
export const START_SEEDS = 4;

export const BEST_KEY = 'skybloom-best-score';
