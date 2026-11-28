// Skybloom tuning constants: one place for the numbers the rest of the game reads.
// Nothing in here touches the DOM or three.js.

export const CONFIG = {
  defaultSeed: 7,
  shardGoal: 12,
  sunTime: 480, // seconds of daylight before the sky goes dark
  lives: 3,
  startSeeds: 4,

  // movement, in blocks and seconds
  gravity: 26,
  jumpSpeed: 8.4,
  walkSpeed: 4.9,
  sprintSpeed: 6.8,
  climbSpeed: 3.8,
  swimDrag: 0.92,
  eyeHeight: 1.62,
  playerHalf: 0.3,
  playerHeight: 1.78,
  fallLimit: -26,
  walkAccel: 34,

  // interaction
  reach: 5.4,
  shardRadius: 2.0,
  seedDropChance: 0.55,
  seedMaxDrop: 2,

  // living blocks
  growMin: 20,
  growMax: 40,
  bloomSeeds: 2,

  // camera
  fov: 72,
  sensitivity: 0.0021,
  maxPitch: Math.PI / 2 - 0.02,
};

// The three sky islands, roughly in a line climbing north: their tops sit higher
// the further you go, and the gaps are short enough to leap or bridge.
export const ISLANDS = [
  { name: 'Hearth Isle', cx: 0, cz: 0, top: 30, radius: 12, depth: 8 },
  { name: 'Drift Isle', cx: -20, cz: -8, top: 35, radius: 7, depth: 5 },
  { name: 'Crown Isle', cx: -33, cz: -2, top: 42, radius: 6, depth: 4 },
];

export const PALETTE = {
  skyTop: 0x3f7fd4,
  skyHorizon: 0xffe1bd,
  fog: 0xcfe4f4,
  sun: 0xfff2cc,
  cloud: 0xfffaf0,
  hemiSky: 0xcfe8ff,
  hemiGround: 0x8a6f52,
  sunLight: 0xfff0c8,
  highlight: 0xfff1a8,
  shardGlow: 0x8ff3ff,
};

// Shot staging helpers used by shots.js: frozen HUD numbers so screenshots show
// a scene that could really happen.
export const SHOTS = {
  play: { shards: 6, seeds: 5, lives: 3, time: 277 },
  grow: { shards: 9, seeds: 2, lives: 3, time: 158 },
  win: { score: 8079, time: '5:12', shards: 12, seeds: 3, lives: 2 },
};
