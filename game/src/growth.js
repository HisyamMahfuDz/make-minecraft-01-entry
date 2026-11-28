// The twist. A seed planted on soil or grass becomes a seedling block, then
// grows in four visible stages into a climbable bloomwood tree with a canopy
// and bloom pods that can be harvested for more seeds.

import { RULES } from './config.js';
import { BLOCKS } from './blocks.js';
import { makeRng } from './random.js';

export class Growth {
  constructor(world, hooks = {}) {
    this.world = world;
    this.hooks = hooks;
    this.trees = [];
  }

  treeAt(x, y, z) {
    return this.trees.find((tree) => tree.x === x && tree.y === y && tree.z === z) ?? null;
  }

  plantAt(x, y, z, duration) {
    if (!this.world.isPlantableAt(x, y, z)) return null;
    if (this.treeAt(x, y, z)) return null;
    const rng = makeRng(((x * 73856093) ^ (z * 19349663) ^ (y * 83492791) ^ this.world.seed) >>> 0);
    const height = RULES.minTree + Math.floor(rng() * (RULES.maxTree - RULES.minTree + 1));
    const span = duration ?? RULES.growMin + rng() * (RULES.growMax - RULES.growMin);
    const tree = {
      x, y, z,
      height,
      duration: span,
      t: 0,
      stage: 0,
      rng,
      bloom: 0,
    };
    this.world.set(x, y + 1, z, BLOCKS.seed);
    this.trees.push(tree);
    this.hooks.onPlant?.(tree);
    return tree;
  }

  update(dt) {
    for (const tree of this.trees) {
      if (tree.stage >= 4) continue;
      if (this.world.get(tree.x, tree.y, tree.z) === BLOCKS.air) continue;
      this.advance(tree, dt);
    }
  }

  advance(tree, seconds) {
    tree.t += seconds;
    const target = Math.min(4, Math.floor((tree.t / tree.duration) * 4 + 1e-6));
    while (tree.stage < target) this.applyStage(tree);
    return tree;
  }

  growFully(tree) {
    while (tree.stage < 4) this.applyStage(tree);
    tree.t = tree.duration;
    return tree;
  }

  applyStage(tree) {
    tree.stage += 1;
    const world = this.world;
    const placed = [];
    const put = (x, y, z, id) => {
      const current = world.get(x, y, z);
      if (current === BLOCKS.air || current === BLOCKS.seed ||
          (id === BLOCKS.wood && (current === BLOCKS.leaf || current === BLOCKS.bloom)) ||
          (id === BLOCKS.bloom && (current === BLOCKS.leaf || current === BLOCKS.seed))) {
        if (world.set(x, y, z, id)) placed.push({ x, y, z, id });
      }
    };

    const { x, y, z, height } = tree;
    const trunkTo = [0, Math.ceil(height * 0.4), Math.ceil(height * 0.75), height, height][tree.stage];
    for (let k = 1; k <= trunkTo; k++) put(x, y + k, z, BLOCKS.wood);

    const top = y + trunkTo;
    if (tree.stage >= 2) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, top, z + dz, BLOCKS.leaf);
      put(x, top + 1, z, BLOCKS.leaf);
    }
    if (tree.stage >= 3) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > 2) continue;
          if (dx === 0 && dz === 0) continue;
          put(x + dx, top, z + dz, BLOCKS.leaf);
          if (Math.abs(dx) + Math.abs(dz) <= 1) put(x + dx, top + 1, z + dz, BLOCKS.leaf);
        }
      }
      put(x, top + 2, z, BLOCKS.leaf);
      put(x + 2, top, z, BLOCKS.leaf);
      put(x - 2, top, z, BLOCKS.leaf);
      put(x, top, z + 2, BLOCKS.leaf);
      put(x, top, z - 2, BLOCKS.leaf);
    }
    if (tree.stage >= 4) {
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        put(x + dx, top + 1, z + dz, BLOCKS.bloom);
      }
      put(x, top + 3, z, BLOCKS.bloom);
      put(x + 2, top + 1, z, BLOCKS.bloom);
      put(x - 2, top + 1, z, BLOCKS.bloom);
      tree.bloom = 7;
    }

    this.hooks.onStage?.(tree, tree.stage, placed);
    if (tree.stage >= 4) this.hooks.onGrown?.(tree, placed);
  }

  // Breaking grown bloom is the renewable seed source.
  harvestBloom(x, y, z) {
    for (const tree of this.trees) {
      if (Math.abs(tree.x - x) > 3 || Math.abs(tree.z - z) > 3) continue;
      if (Math.abs(tree.y + tree.height - y) > 2) continue;
      if (tree.bloom > 0) tree.bloom -= 1;
      return 1 + Math.floor(tree.rng() * 2);
    }
    return 1;
  }

  clear() {
    this.trees = [];
  }
}
