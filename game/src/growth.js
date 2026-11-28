// The living-block twist. A planted seed becomes a bloomtree over 22-38 seconds:
// first a trunk of living wood, then leaf clusters, then glowing bloom. Growth
// only fills air, so it never overwrites the work the player has already built.

import { AIR, WOOD, LEAF, BLOOM, GRASS, SOIL } from './blocks.js';
import { GROWTH } from './config.js';
import { makeRng, randInt } from './random.js';

export class Growth {
  constructor(world, renderer, hooks = {}) {
    this.world = world;
    this.renderer = renderer;
    this.hooks = hooks;
    this.plants = new Map();
    this.serial = 0;
  }

  plantKey(x, y, z) {
    return `${x + 0.5},${y + 1},${z + 0.5}`;
  }

  canPlant(x, y, z) {
    const ground = this.world.getBlock(x, y, z);
    if (ground !== GRASS && ground !== SOIL) return false;
    return this.world.getBlock(x, y + 1, z) === AIR;
  }

  // (x, y, z) is the soil/grass block. The sapling sits on top of it.
  plant(x, y, z) {
    if (!this.canPlant(x, y, z)) return null;
    const key = this.plantKey(x, y, z);
    if (this.plants.has(key)) return null;
    const rng = makeRng(this.world.seed, 'bloomtree', x, y, z, this.serial++);
    const duration = GROWTH.minSeconds + rng() * (GROWTH.maxSeconds - GROWTH.minSeconds);
    const trunkHeight = randInt(rng, GROWTH.trunkMin, GROWTH.trunkMax);
    const blocks = this.planTree(rng, x, y, z, trunkHeight);

    const plant = {
      key,
      x,
      y,
      z,
      elapsed: 0,
      duration,
      trunkHeight,
      blocks,
      cursor: 0,
      complete: false,
    };
    this.plants.set(key, plant);
    this.renderer.addSapling(key, x + 0.5, y + 1, z + 0.5);
    if (this.hooks.onPlant) this.hooks.onPlant(plant);
    return plant;
  }

  // Build the whole tree up front with a timestamp for each block, so growth is
  // deterministic and can be previewed at any progress for screenshots.
  planTree(rng, x, y, z, trunkHeight) {
    const blocks = [];
    const trunkTop = y + trunkHeight;
    for (let i = 1; i <= trunkHeight; i++) {
      blocks.push({ x, y: y + i, z, id: WOOD, at: 0.04 + (i / trunkHeight) * 0.38 });
    }

    const radius = GROWTH.canopyRadius + (rng() - 0.5) * 0.5;
    for (let dy = -1; dy <= 2; dy++) {
      const rr = radius * Math.sqrt(Math.max(0.25, 1 - Math.abs(dy + 0.3) / 3.4));
      for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
        for (let dz = -Math.ceil(rr); dz <= Math.ceil(rr); dz++) {
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          if (dx * dx + dz * dz > rr * rr) continue;
          if (rng() < 0.16) continue;
          blocks.push({
            x: x + dx,
            y: trunkTop + dy,
            z: z + dz,
            id: LEAF,
            at: 0.34 + rng() * 0.38,
          });
        }
      }
    }

    // Two branches out of the trunk carry extra leaf and a bloom at the tip.
    for (let b = 0; b < 2; b++) {
      const height = y + Math.max(3, Math.round(trunkHeight * (0.55 + b * 0.2)));
      const angle = rng() * Math.PI * 2;
      const reach = 2 + Math.floor(rng() * 2);
      for (let step = 1; step <= reach; step++) {
        const bx = x + Math.round(Math.cos(angle) * step);
        const bz = z + Math.round(Math.sin(angle) * step);
        blocks.push({ x: bx, y: height + Math.floor(step / 2), z: bz, id: WOOD, at: 0.25 + step * 0.05 });
        if (step === reach) {
          blocks.push({ x: bx, y: height + 1, z: bz, id: LEAF, at: 0.6 + b * 0.06 });
          blocks.push({ x: bx, y: height + 2, z: bz, id: BLOOM, at: 0.82 + b * 0.05 });
        }
      }
    }

    blocks.push({ x, y: trunkTop + 2, z, id: BLOOM, at: 0.9 });
    for (let i = 0; i < 4; i++) {
      const dx = randInt(rng, -2, 2);
      const dz = randInt(rng, -2, 2);
      blocks.push({ x: x + dx, y: trunkTop + randInt(rng, -1, 1), z: z + dz, id: BLOOM, at: 0.84 + rng() * 0.12 });
    }

    blocks.sort((a, b) => a.at - b.at);
    return blocks;
  }

  apply(plant, progress) {
    let placed = 0;
    while (plant.cursor < plant.blocks.length) {
      const block = plant.blocks[plant.cursor];
      if (block.at > progress) break;
      plant.cursor++;
      if (this.world.getBlock(block.x, block.y, block.z) !== AIR) continue;
      this.world.setBlock(block.x, block.y, block.z, block.id);
      placed++;
      if (this.hooks.onBlock) this.hooks.onBlock(block, plant);
    }
    this.renderer.setSaplingProgress(plant.key, progress);
    return placed;
  }

  forceProgress(plant, progress) {
    plant.elapsed = plant.duration * progress;
    this.apply(plant, progress);
    if (progress >= 1) this.finish(plant);
  }

  completeNow(plant) {
    this.forceProgress(plant, 1);
  }

  finish(plant) {
    if (plant.complete) return;
    plant.complete = true;
    this.renderer.removeSapling(plant.key);
    if (this.hooks.onComplete) this.hooks.onComplete(plant);
  }

  update(dt) {
    for (const plant of this.plants.values()) {
      if (plant.complete) continue;
      plant.elapsed += dt;
      const progress = Math.min(1, plant.elapsed / plant.duration);
      this.apply(plant, progress);
      if (progress >= 1) this.finish(plant);
    }
  }

  plantAt(x, y, z) {
    return this.plant(x, y, z);
  }

  get count() {
    return [...this.plants.values()].filter((p) => !p.complete).length;
  }
}

