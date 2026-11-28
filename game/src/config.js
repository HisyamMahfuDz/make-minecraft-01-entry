// Skybloom — tuning and world layout. Every number the game leans on lives here:
// the sun timer, the sunshard goal, the three floating islands and where the
// twelve sunshards hang, so the rest of the code can stay about behaviour.

export const GAME = {
  title: 'Skybloom',
  lives: 3,
  shardGoal: 12,
  sunSeconds: 8 * 60,
  reach: 6.2,
  voidY: -14,
  startSeeds: 3,
  gravity: 26,
  jumpSpeed: 8.6,
  walkSpeed: 5.1,
  climbSpeed: 3.6,
  eyeHeight: 1.62,
  playerHalf: 0.3,
  playerHeight: 1.8,
  pickupRadius: 1.25,
};

// The home island the player wakes up on. `top` is the y of its highest solid
// block, so the player's feet start at top + 1.
export const ISLANDS = [
  { id: 'hearth', name: 'Hearth Isle', x: 28, z: 56, top: 26, rx: 14, rz: 12, depth: 10, seed: 11 },
  { id: 'crosswind', name: 'Crosswind', x: 52, z: 42, top: 34, rx: 10, rz: 9, depth: 8, seed: 23 },
  { id: 'crown', name: 'Crown', x: 32, z: 26, top: 44, rx: 9.5, rz: 8, depth: 7, seed: 37 },
];

export const ISLETS = [
  { id: 'west', name: 'West Shelf', x: 14, z: 40, top: 29, rx: 4.4, rz: 4, depth: 4, seed: 51 },
  { id: 'east', name: 'East Perch', x: 60, z: 64, top: 30, rx: 4, rz: 3.4, depth: 4, seed: 67 },
  { id: 'north', name: 'North Nub', x: 18, z: 22, top: 36, rx: 4, rz: 4, depth: 4, seed: 71 },
];

export const SPAWN = {
  x: ISLANDS[0].x + 0.5,
  y: ISLANDS[0].top + 1.02,
  z: ISLANDS[0].z + 0.5,
  yaw: -0.9,
  pitch: 0.02,
};

// A sunshard sits in one block cell. If there is ground below it the world grows
// a stone pillar up to it; over open sky it gets a small floating plinth.
export const SUNSHARDS = [
  { x: 20, y: 33, z: 50 },
  { x: 35, y: 31, z: 62 },
  { x: 16, y: 34, z: 62 },
  { x: 47, y: 42, z: 38 },
  { x: 58, y: 39, z: 46 },
  { x: 52, y: 48, z: 41 },
  { x: 27, y: 51, z: 22 },
  { x: 38, y: 54, z: 28 },
  { x: 33, y: 50, z: 20 },
  { x: 40, y: 40, z: 50 },
  { x: 42, y: 48, z: 34 },
  { x: 16, y: 34, z: 38 },
];

// Ancient trees are part of the scenery: hand-built living wood the player can
// climb from the very first minute, so the twist is legible before planting.
export const ANCIENT_TREES = [
  { x: 22, z: 58, height: 8, seed: 3 },
  { x: 34, z: 52, height: 7, seed: 9 },
  { x: 24, z: 63, height: 6, seed: 17 },
  { x: 57, z: 38, height: 8, seed: 29 },
  { x: 46, z: 45, height: 7, seed: 41 },
  { x: 30, z: 30, height: 7, seed: 53 },
];

export const GROWTH = {
  minSeconds: 22,
  maxSeconds: 38,
  trunkMin: 6,
  trunkMax: 9,
  canopyRadius: 2.7,
  saplingHeight: 1.1,
};

export const CLOUDS = {
  count: 46,
  minY: 5,
  maxY: 18,
  spread: 150,
  drift: 0.45,
};

export const HOTBAR = [
  { block: 'soil', label: 'Soil' },
  { block: 'stone', label: 'Stone' },
  { block: 'wood', label: 'Wood' },
  { block: 'leaf', label: 'Leaf' },
  { block: 'bloom', label: 'Bloom' },
  { block: 'sand', label: 'Sand' },
];

export const START_INVENTORY = { soil: 12, stone: 18, wood: 6, leaf: 4, bloom: 0, sand: 4 };
