// The twist: seeds are alive. A planted seed sprouts in real time through three stages and then
// becomes a climbable bloomwood tree ringed with leaves and bright blooms that can be broken for seeds.

import { AIR, BLOOM, LEAVES, WOOD } from './blocks.js';
import { GROWTH } from './config.js';
import { makeRng, randInt } from './random.js';

/**
 * Raise a full bloomwood tree at (x, z) with its roots in the soil cell at soilY, threading blocks
 * only into open air so it never overwrites the player's building. Returns what it planted.
 */
export function buildBloomtree(world, x, soilY, z, seed, options = {}) {
  const rng = makeRng(seed);
  const height = options.height ?? randInt(rng, GROWTH.trunkMin, GROWTH.trunkMax);
  const placed = [];
  let top = soilY;

  for (let i = 1; i <= height; i += 1) {
    const y = soilY + i;
    if (world.get(x, y, z) !== AIR) break;
    world.set(x, y, z, WOOD);
    placed.push([x, y, z, WOOD]);
    top = y;
  }
  if (top === soilY) return { placed, height: 0, top };

  const radius = options.radius ?? 2 + (rng() > 0.4 ? 1 : 0);
  const leaves = [];
  for (let dy = -1; dy <= radius; dy += 1) {
    const shrink = 1 - Math.abs(dy + 0.5) / (radius + 1.6);
    const rad = radius * Math.max(0.3, shrink);
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (dx * dx + dz * dz > rad * rad) continue;
        if (dx === 0 && dz === 0 && dy <= 0) continue;
        const y = top + dy;
        if (world.get(x + dx, y, z + dz) !== AIR) continue;
        world.set(x + dx, y, z + dz, LEAVES);
        placed.push([x + dx, y, z + dz, LEAVES]);
        leaves.push([x + dx, y, z + dz]);
      }
    }
  }

  // Two glowing blooms sit in the crown: the seeds you can harvest once the tree has grown.
  const blooms = [];
  for (let i = 0; i < 2 && leaves.length > 0; i += 1) {
    const at = Math.floor(rng() * leaves.length);
    const [bx, by, bz] = leaves.splice(at, 1)[0];
    if (world.get(bx, by, bz) === LEAVES) {
      world.set(bx, by, bz, BLOOM);
      placed.push([bx, by, bz, BLOOM]);
      blooms.push([bx, by, bz]);
    }
  }

  return { placed, height: top - soilY, top, blooms };
}

export class Growth {
  constructor() {
    this.plants = [];
    this.rng = makeRng(1);
    this.nextId = 1;
  }

  reset(seed) {
    this.plants = [];
    this.rng = makeRng((seed * 7919 + 13) >>> 0);
    this.nextId = 1;
  }

  /** Plant on the soil cell (x, y, z); the sprout rises from the open cell above it. */
  plant(x, y, z) {
    const duration = GROWTH.min + this.rng() * (GROWTH.max - GROWTH.min);
    const entry = {
      id: this.nextId,
      x,
      y,
      z,
      duration,
      time: 0,
      progress: 0,
      stage: 0,
      mature: false,
      seed: Math.floor(this.rng() * 2147483000),
    };
    this.nextId += 1;
    this.plants.push(entry);
    return entry;
  }

  update(dt, world, events = {}) {
    for (const plant of this.plants) {
      if (plant.mature) continue;
      plant.time += dt;
      plant.progress = Math.min(1, plant.time / plant.duration);
      const stage = plant.progress < 0.34 ? 0 : plant.progress < 0.67 ? 1 : 2;
      if (stage !== plant.stage) {
        plant.stage = stage;
        events.onStage?.(plant);
      }
      if (plant.progress >= 1) {
        plant.mature = true;
        const tree = buildBloomtree(world, plant.x, plant.y, plant.z, plant.seed);
        plant.tree = tree;
        events.onMature?.(plant, tree);
      }
    }
  }

  /** The sprout on a cell, if one is growing or standing there. */
  at(x, y, z) {
    return this.plants.find((p) => p.x === x && p.y === y && p.z === z && !p.mature) ?? null;
  }
}
