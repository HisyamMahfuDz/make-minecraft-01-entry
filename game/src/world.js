// The sky itself: a voxel grid holding three floating islands, two islets and twelve sunshards.
// Generation is seeded, so the same seed always gives the same sky; edits only mark their chunk dirty.

import { AIR, CRYSTAL, DIRT, GRASS, SAND, STONE, BLOCKS } from './blocks.js';
import { CHUNK, ISLANDS, SHARDS, SPAWN, WORLD } from './config.js';
import { buildBloomtree } from './growth.js';
import { hashUnit, valueNoise2 } from './random.js';

/** Old bloomtrees already rooted on the islands, kept clear of the sunshard spires. */
const ANCIENT_TREES = [
  { x: 20, z: 52, seed: 411, height: 6 },
  { x: 56, z: 37, seed: 421, height: 7 },
  { x: 31, z: 34, seed: 431, height: 6 },
  { x: 40, z: 30, seed: 432, height: 5 },
];

export class World {
  constructor(seed = 7) {
    this.sx = WORLD.sx;
    this.sy = WORLD.sy;
    this.sz = WORLD.sz;
    this.blocks = new Uint8Array(this.sx * this.sy * this.sz);
    this.crystals = [];
    this.dirty = new Set();
    this.spawn = { x: SPAWN.x, y: 30, z: SPAWN.z };
    this.generate(seed);
  }

  /** The flat index of a cell. */
  index(x, y, z) {
    return x + this.sx * (z + this.sz * y);
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, block) {
    if (!this.inside(x, y, z)) return false;
    const i = this.index(x, y, z);
    if (this.blocks[i] === block) return false;
    this.blocks[i] = block;
    this.markDirty(x, y, z);
    return true;
  }

  /** Whether a cell stops the player and hides the faces around it. */
  solid(x, y, z) {
    return BLOCKS[this.get(x, y, z)].solid;
  }

  markDirty(x, y, z) {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cy},${cz}`);
    // A face on a chunk border is meshed by the chunk on the other side too.
    const near = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [ox, oy, oz] of near) {
      const nx = x + ox;
      const ny = y + oy;
      const nz = z + oz;
      if (!this.inside(nx, ny, nz)) continue;
      this.dirty.add(`${Math.floor(nx / CHUNK)},${Math.floor(ny / CHUNK)},${Math.floor(nz / CHUNK)}`);
    }
  }

  markEverythingDirty() {
    this.dirty.clear();
    for (let cy = 0; cy < this.sy / CHUNK; cy += 1) {
      for (let cz = 0; cz < this.sz / CHUNK; cz += 1) {
        for (let cx = 0; cx < this.sx / CHUNK; cx += 1) this.dirty.add(`${cx},${cy},${cz}`);
      }
    }
  }

  /** A fresh seeded sky: islands first, then a stone pillar under each sunshard. */
  generate(seed = 7) {
    this.seed = seed;
    this.blocks.fill(AIR);
    this.crystals = [];
    this.dirty.clear();

    for (const island of ISLANDS) this.buildIsland(island, seed);

    for (const tree of ANCIENT_TREES) {
      const ground = this.surfaceY(tree.x, tree.z);
      if (ground < 0) continue;
      buildBloomtree(this, tree.x, ground, tree.z, (seed * 7919 + tree.seed) >>> 0, { height: tree.height, radius: 2 });
    }

    for (const spec of SHARDS) {
      const island = ISLANDS.find((i) => i.id === spec.island);
      if (!island) continue;
      const top = this.surfaceY(spec.x, spec.z);
      if (top < 0) continue;
      if (spec.lift > 1) {
        for (let y = top + 1; y < top + spec.lift; y += 1) this.set(spec.x, y, spec.z, STONE);
      }
      const y = top + spec.lift;
      if (this.set(spec.x, y, spec.z, CRYSTAL)) {
        this.crystals.push({ x: spec.x, y, z: spec.z, taken: false });
      }
    }

    const ground = this.surfaceY(Math.floor(SPAWN.x), Math.floor(SPAWN.z));
    this.spawn = { x: SPAWN.x, y: ground + 1, z: SPAWN.z };
    this.markEverythingDirty();
  }

  /** One island: a rounded disc whose top domes up and whose underside tapers to hanging stone. */
  buildIsland(island, seed) {
    const { x: cx, y: base, z: cz, rx, rz, salt, islet } = island;
    const x0 = Math.floor(cx - rx - 3);
    const x1 = Math.ceil(cx + rx + 3);
    const z0 = Math.floor(cz - rz - 3);
    const z1 = Math.ceil(cz + rz + 3);
    const dome = islet ? 1.2 : 2.4;

    for (let x = Math.max(0, x0); x <= Math.min(this.sx - 1, x1); x += 1) {
      for (let z = Math.max(0, z0); z <= Math.min(this.sz - 1, z1); z += 1) {
        const nx = (x + 0.5 - cx) / rx;
        const nz = (z + 0.5 - cz) / rz;
        const wobble = (valueNoise2(x * 0.19, z * 0.19, seed + salt) - 0.5) * 0.24;
        const d = Math.sqrt(nx * nx + nz * nz) + wobble;
        if (d > 1) continue;

        const bulge = Math.cos(Math.min(1, d) * Math.PI * 0.5);
        const topNoise = (valueNoise2(x * 0.4, z * 0.4, seed + salt + 9) - 0.5) * 1.3;
        const top = base + Math.round(bulge * dome + topNoise);
        const depth = 2 + Math.round(bulge * (islet ? 2.5 : 4.8) + (valueNoise2(x * 0.3, z * 0.3, seed + salt + 3) - 0.5) * 1.4);

        for (let y = top - depth; y <= top; y += 1) {
          if (y < 0 || y >= this.sy) continue;
          let block = STONE;
          if (y === top) {
            const rim = d > 0.82 && hashUnit(x, z, seed + salt + 5) > 0.35;
            block = rim ? SAND : GRASS;
          } else if (y >= top - 2) {
            block = DIRT;
          } else if (y === top - 3 && hashUnit(x, z, seed + salt + 7) > 0.55) {
            block = DIRT;
          }
          this.set(x, y, z, block);
        }

        // A few stony roots stretch down under the thicker middle of every island.
        if (d < 0.78 && hashUnit(x, z, seed + salt + 11) > 0.9) {
          const root = 1 + Math.floor(hashUnit(x, z, seed + salt + 13) * (islet ? 2 : 5));
          for (let k = 1; k <= root; k += 1) {
            const y = top - depth - k;
            if (y >= 0 && !this.solid(x, y, z)) this.set(x, y, z, STONE);
          }
        }
      }
    }
  }

  /** The topmost solid cell in a column, or -1 when the column is empty sky. */
  surfaceY(x, z) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return -1;
    for (let y = this.sy - 1; y >= 0; y -= 1) if (this.solid(x, y, z)) return y;
    return -1;
  }

  /** The sunshards still standing. */
  shardsLeft() {
    return this.crystals.filter((c) => !c.taken).length;
  }

  /**
   * Voxel ray march (Amanatides and Woo): the first solid cell along a ray, with the face it was hit on.
   * Returns null when the ray reaches maxDist through air.
   */
  raycast(origin, dir, maxDist) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(dir.x);
    const stepY = Math.sign(dir.y);
    const stepZ = Math.sign(dir.z);
    const invX = stepX === 0 ? Infinity : 1 / Math.abs(dir.x);
    const invY = stepY === 0 ? Infinity : 1 / Math.abs(dir.y);
    const invZ = stepZ === 0 ? Infinity : 1 / Math.abs(dir.z);
    let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * invX;
    let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * invY;
    let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * invZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;

    if (this.solid(x, y, z)) return { x, y, z, block: this.get(x, y, z), nx, ny, nz, dist: 0 };

    while (t <= maxDist) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += invX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += invY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += invZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (t > maxDist) break;
      const block = this.get(x, y, z);
      if (BLOCKS[block].solid) return { x, y, z, block, nx, ny, nz, dist: t };
    }
    return null;
  }
}
