// Living blocks. A planted seed becomes a bloomtree over 20-40 seconds: first a
// sprout, then a bough rising block by block, then a canopy, then pink petal
// blooms whose seeds you can harvest. Growth is deterministic per plant, so the
// same seed and spot always makes the same tree.

import { CONFIG } from './config.js';
import { AIR, GRASS, SOIL, WOOD, LEAF, BLOOM } from './blocks.js';
import { Rng, hashString } from './random.js';

const isSoil = (id) => id === GRASS || id === SOIL;

export class Growth {
  constructor(world, hooks = {}) {
    this.world = world;
    this.trees = [];
    this.hooks = hooks;
    this.counter = 0;
  }

  setWorld(world) {
    this.world = world;
    this.trees = [];
  }

  // Plant at the top face of the soil block (x,y,z); the seed sits at y+1.
  plant(x, y, z) {
    if (!isSoil(this.world.get(x, y, z))) return null;
    if (this.world.get(x, y + 1, z) !== AIR) return null;
    if (this.spaceTooSmall(x, y, z)) return null;

    this.counter++;
    const rng = new Rng(hashString(`bloom:${this.world.seed}:${x}:${y}:${z}:${this.counter}`));
    const height = rng.int(4, 7);
    const duration = rng.float(CONFIG.growMin, CONFIG.growMax);
    const placements = [];

    // Trunk, one bough per placement, climbing from the soil upwards.
    for (let i = 1; i <= height; i++) {
      placements.push({
        x,
        y: y + i,
        z,
        id: WOOD,
        at: duration * (0.06 + 0.5 * (i / height)),
        kind: 'trunk',
      });
    }

    // Canopy: a loose two-block-wide crown around the trunk top, plus a cap.
    const topY = y + height;
    const canopy = [];
    for (let dy = -1; dy <= 2; dy++) {
      const radius = dy === 2 ? 1 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx === 0 && dz === 0) continue;
          const d = Math.hypot(dx, dz);
          if (d > radius + 0.3) continue;
          const keep = dy === 2 ? rng.chance(0.8) : rng.chance(0.92 - d * 0.18);
          if (!keep) continue;
          const spot = { x: x + dx, y: topY + dy, z: z + dz, id: LEAF, kind: 'leaf' };
          canopy.push(spot);
          placements.push({ ...spot, at: duration * (0.62 + 0.2 * rng.float(0, 1)) });
        }
      }
    }

    // Petal blooms growing out of the crown: the harvestable seed pods.
    const bloomCount = rng.int(3, 5);
    const shuffled = canopy.filter((spot) => Math.abs(spot.y - topY) <= 1).sort(() => rng.float(0, 1) - 0.5);
    for (let i = 0; i < bloomCount && i < shuffled.length; i++) {
      const spot = shuffled[i];
      placements.push({
        x: spot.x,
        y: spot.y,
        z: spot.z,
        id: BLOOM,
        at: duration * (0.86 + 0.12 * rng.float(0, 1)),
        kind: 'bloom',
      });
    }

    placements.sort((a, b) => a.at - b.at);

    const tree = {
      x,
      y,
      z,
      age: 0,
      duration,
      height,
      placements,
      next: 0,
      complete: false,
      lastChime: -10,
      seed: rng.seed,
      full: false,
    };
    this.trees.push(tree);
    this.hooks.onPlant?.(tree);
    return tree;
  }

  spaceTooSmall(x, y, z) {
    // A tree needs at least the trunk column and one block of headroom.
    for (let i = 1; i <= 3; i++) {
      const id = this.world.get(x, y + i, z);
      if (id !== AIR && id !== LEAF) return true;
    }
    return false;
  }

  update(dt) {
    const world = this.world;
    for (const tree of this.trees) {
      if (tree.complete) continue;
      if (!isSoil(world.get(tree.x, tree.y, tree.z))) {
        tree.complete = true;
        tree.removed = true;
        continue;
      }
      tree.age += dt;
      let grew = false;
      while (tree.next < tree.placements.length && tree.placements[tree.next].at <= tree.age) {
        const p = tree.placements[tree.next++];
        const existing = world.get(p.x, p.y, p.z);
        if (existing === AIR || existing === LEAF) {
          world.set(p.x, p.y, p.z, p.id);
          grew = true;
          this.hooks.onGrowBlock?.(p, tree);
        }
      }
      if (grew && tree.age - tree.lastChime > 3.4) {
        tree.lastChime = tree.age;
        this.hooks.onChime?.(tree);
      }
      if (tree.next >= tree.placements.length) {
        tree.complete = true;
        tree.full = true;
        this.hooks.onMature?.(tree);
      }
    }
    this.trees = this.trees.filter((t) => !t.removed);
  }

  // Used by the shot scenes and by tests to jump a tree to a fraction of its life.
  fastForward(fraction) {
    for (const tree of this.trees) {
      if (!tree.complete) tree.age = Math.max(tree.age, tree.duration * fraction);
    }
    this.update(0);
  }

  progressOf(tree) {
    return Math.min(1, tree.age / tree.duration);
  }
}
