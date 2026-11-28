// Skybloom's voxel world: three floating islands of turf, loam and slate, a ring
// of loose rocks in the sky, and twelve sunshards hanging above the high ground.
// The world owns the block map; meshing lives in render.js.

import { CONFIG, ISLANDS } from './config.js';
import { AIR, GRASS, SOIL, STONE, BLOOM, SAND, CRYSTAL, isSolid, isClimbable } from './blocks.js';
import { Rng, hashString, valueNoise } from './random.js';

const keyOf = (x, y, z) => `${x},${y},${z}`;

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.blocks = new Map();
    this.shards = [];
    this.spawn = { x: 0.5, y: 40, z: 0.5 };
    this.revision = 0;
    this.islands = ISLANDS;
    this.generate();
  }

  // ---------------------------------------------------------------- block map

  get(x, y, z) {
    return this.blocks.get(keyOf(x, y, z)) ?? AIR;
  }

  set(x, y, z, id) {
    if (id === AIR) {
      if (this.blocks.delete(keyOf(x, y, z))) this.revision++;
      return;
    }
    this.blocks.set(keyOf(x, y, z), id);
    this.revision++;
  }

  remove(x, y, z) {
    return this.set(x, y, z, AIR);
  }

  solidAt(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  climbableAt(x, y, z) {
    return isClimbable(this.get(x, y, z));
  }

  // Highest block in a column, searching down from the sky.
  topAt(x, z, fromY = 72) {
    for (let y = fromY; y > -8; y--) {
      if (this.get(x, y, z) !== AIR) return y;
    }
    return -7;
  }

  countBlocks() {
    return this.blocks.size;
  }

  // ---------------------------------------------------------------- generation

  generate() {
    const base = hashString(`skybloom:${this.seed}`);
    this.islands.forEach((island, index) => {
      this.buildIsland(island, base + index * 7919, index);
    });
    this.buildSkyRocks(base + 424242);
    this.placeShards(base + 9001);
    this.placePods(base + 7331);

    const home = ISLANDS[0];
    const top = this.topAt(home.cx, home.cz);
    this.spawn = { x: home.cx + 0.5, y: top + 1.05, z: home.cz + 0.5 };
    // Keep the first step clear of any pod that generation dropped nearby.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 1; dy <= 3; dy++) {
          if (this.get(home.cx + dx, top + dy, home.cz + dz) === BLOOM) {
            this.remove(home.cx + dx, top + dy, home.cz + dz);
          }
        }
      }
    }
  }

  buildIsland(island, seed, index) {
    const rng = new Rng(seed);
    const radius = island.radius;
    const span = Math.ceil(radius) + 3;
    const wobbleSeed = seed + 101;
    const rollSeed = seed + 202;
    const sandSeed = seed + 303;
    const depthScale = 0.55 + rng.float(0, 0.35);

    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const d = Math.hypot(dx, dz);
        const wobble = (valueNoise(dx * 0.17, dz * 0.17, wobbleSeed) - 0.5) * 3.2;
        const edge = radius + wobble;
        if (d > edge) continue;
        // A ragged lip: skip some blocks right at the rim so the underside reads as torn rock.
        const rim = edge - d;
        if (rim < 0.9 && valueNoise(dx * 0.7, dz * 0.7, wobbleSeed + 9) < 0.34) continue;

        const roll = valueNoise(dx * 0.22, dz * 0.22, rollSeed);
        let surface = island.top + Math.round((roll - 0.5) * 2.2);
        if (rim < 1.4) surface -= 1;
        if (rim < 0.7) surface -= 1;

        const taper = 1 - Math.min(1, d / Math.max(edge, 1));
        const depth = 2 + Math.round(taper * island.depth * depthScale);
        const sandy = rim < 2.4 && valueNoise(dx * 0.55 + 17, dz * 0.55 - 9, sandSeed) > 0.62;
        const topBlock = sandy ? SAND : GRASS;

        this.set(island.cx + dx, surface, island.cz + dz, topBlock);
        for (let k = 1; k <= depth; k++) {
          const id = k <= 2 ? (sandy ? SAND : SOIL) : STONE;
          this.set(island.cx + dx, surface - k, island.cz + dz, id);
        }
      }
    }

    // A few pale boulders on the larger islands to break up the meadow.
    if (index === 0) {
      const rocks = rng.int(3, 5);
      for (let i = 0; i < rocks; i++) {
        const a = rng.float(0, Math.PI * 2);
        const d = rng.float(radius * 0.35, radius * 0.72);
        const x = Math.round(island.cx + Math.cos(a) * d);
        const z = Math.round(island.cz + Math.sin(a) * d);
        const top = this.topAt(x, z);
        if (this.get(x, top, z) === CRYSTAL) continue;
        this.set(x, top + 1, z, STONE);
        if (rng.chance(0.6)) this.set(x + 1, top + 1, z, STONE);
        if (rng.chance(0.4)) this.set(x, top + 2, z, STONE);
      }
    }
  }

  // Small stone clumps drifting between the islands: scenery, not platforms.
  buildSkyRocks(seed) {
    const rng = new Rng(seed);
    for (let i = 0; i < 9; i++) {
      const a = rng.float(0, Math.PI * 2);
      const dist = rng.float(16, 46);
      const cx = Math.round(Math.cos(a) * dist);
      const cz = Math.round(Math.sin(a) * dist);
      const cy = rng.int(16, 27);
      const n = rng.int(2, 5);
      for (let k = 0; k < n; k++) {
        const x = cx + rng.int(-1, 1);
        const z = cz + rng.int(-1, 1);
        const y = cy + rng.int(0, 1);
        if (this.get(x, y, z) === AIR) this.set(x, y, z, STONE);
      }
    }
  }

  placeShards(seed) {
    const rng = new Rng(seed);
    this.shards = [];
    const heights = [
      [5, 6, 7, 8],
      [5, 6, 7, 8],
      [4, 5, 6, 7],
    ];
    ISLANDS.forEach((island, index) => {
      const angles = [0.6, 2.1, 3.5, 5.1];
      heights[index].forEach((height, slot) => {
        const a = angles[slot] + rng.float(-0.24, 0.24);
        const d = island.radius * rng.float(0.34, 0.68);
        const x = Math.round(island.cx + Math.cos(a) * d);
        const z = Math.round(island.cz + Math.sin(a) * d);
        const ground = this.topAt(x, z);
        const y = ground + height;
        this.set(x, y, z, CRYSTAL);
        this.shards.push({
          id: this.shards.length,
          x,
          y,
          z,
          island: island.name,
          collected: false,
        });
      });
    });
  }

  placePods(seed) {
    const rng = new Rng(seed);
    ISLANDS.forEach((island, index) => {
      const pods = index === 0 ? 2 : 1;
      for (let i = 0; i < pods; i++) {
        const a = rng.float(0, Math.PI * 2);
        const d = island.radius * rng.float(0.2, 0.55);
        const x = Math.round(island.cx + Math.cos(a) * d);
        const z = Math.round(island.cz + Math.sin(a) * d);
        const top = this.topAt(x, z);
        if (this.get(x, top + 1, z) !== AIR) continue;
        this.set(x, top + 1, z, BLOOM);
      }
    });
  }

  // ---------------------------------------------------------------- picking

  // Voxel DDA: walk the ray block by block and report the first non-air hit with
  // the face it entered through.
  raycast(origin, direction, maxDist = CONFIG.reach) {
    const dir = direction;
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);

    let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let travel = 0;

    for (let guard = 0; guard < 160; guard++) {
      const id = this.get(x, y, z);
      if (id !== AIR) return { x, y, z, id, normal: { x: nx, y: ny, z: nz }, distance: travel };
      if (travel > maxDist) break;
      if (maxX <= maxY && maxX <= maxZ) {
        x += stepX;
        travel = maxX;
        maxX += deltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (maxY <= maxZ) {
        y += stepY;
        travel = maxY;
        maxY += deltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        travel = maxZ;
        maxZ += deltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (travel > maxDist) break;
    }
    return null;
  }

  shardNear(point, radius = CONFIG.shardRadius) {
    for (const shard of this.shards) {
      if (shard.collected) continue;
      const dx = shard.x + 0.5 - point.x;
      const dy = shard.y + 0.5 - point.y;
      const dz = shard.z + 0.5 - point.z;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) return shard;
    }
    return null;
  }

  collectShard(shard) {
    if (!shard || shard.collected) return false;
    shard.collected = true;
    this.remove(shard.x, shard.y, shard.z);
    return true;
  }

  collectedCount() {
    return this.shards.filter((s) => s.collected).length;
  }
}
