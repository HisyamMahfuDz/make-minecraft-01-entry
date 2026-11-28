// The voxel world: three floating islands grown from a seed, a sparse block
// map, the sunshard anchors hovering above them, and the ray the player aims.

import { ISLANDS, SHARD_SPOTS, RULES, DEFAULT_SEED } from './config.js';
import { BLOCKS, isSolid, isPlantable } from './blocks.js';
import { makeRng, noise2, hash3 } from './random.js';

export class World {
  constructor(seed = DEFAULT_SEED) {
    this.seed = seed >>> 0;
    this.blocks = new Map();
    this.islands = [];
    this.shards = [];
    this.dirty = new Set();
    this.spawn = { x: 0.5, y: 50, z: 0.5 };
    this.generate();
  }

  key(x, y, z) {
    return `${x},${y},${z}`;
  }

  get(x, y, z) {
    return this.blocks.get(this.key(x, y, z)) ?? BLOCKS.air;
  }

  set(x, y, z, id) {
    const key = this.key(x, y, z);
    if (id === BLOCKS.air) {
      if (!this.blocks.has(key)) return false;
      this.blocks.delete(key);
    } else {
      if (this.blocks.get(key) === id) return false;
      this.blocks.set(key, id);
    }
    for (const island of this.islands) {
      if (
        x >= island.minX && x <= island.maxX && z >= island.minZ && z <= island.maxZ &&
        y >= island.minY && y <= island.maxY
      ) {
        this.dirty.add(island.id);
        break;
      }
    }
    return true;
  }

  takeDirty() {
    const ids = [...this.dirty];
    this.dirty.clear();
    return ids;
  }

  isSolid(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  generate() {
    this.blocks.clear();
    this.islands = [];
    this.shards = [];
    const index = ISLANDS.map((def, i) => ({ ...def, index: i }));

    for (const island of index) {
      const rng = makeRng(this.seed * 31 + island.index * 977 + 13);
      const minY = island.top - island.depth - 6;
      const record = {
        ...island,
        minX: island.cx - island.radius - 1,
        maxX: island.cx + island.radius + 1,
        minZ: island.cz - island.radius - 1,
        maxZ: island.cz + island.radius + 1,
        minY,
        maxY: island.top + 28,
      };

      const surfaceAt = new Map();
      for (let dz = -island.radius; dz <= island.radius; dz++) {
        for (let dx = -island.radius; dx <= island.radius; dx++) {
          const dist = Math.sqrt(dx * dx + dz * dz) / island.radius;
          if (dist > 1) continue;
          const wx = island.cx + dx;
          const wz = island.cz + dz;
          const n = noise2(wx * 0.17 + island.index * 7.3, wz * 0.17 - island.index * 3.1, this.seed);
          const mound = Math.round(n * 2.2 - dist * dist * 2.2);
          const surface = island.top + mound;
          surfaceAt.set(`${dx},${dz}`, surface);
          const thickness = Math.max(2, Math.round((1 - dist * dist) * island.depth + (n - 0.5) * 3));
          const shore = dist > 0.84;
          for (let y = surface; y >= surface - thickness; y--) {
            const depth = surface - y;
            let id = BLOCKS.stone;
            if (depth === 0) id = shore ? BLOCKS.sand : BLOCKS.grass;
            else if (depth <= 2) id = shore ? BLOCKS.sand : BLOCKS.soil;
            this.blocks.set(this.key(wx, y, wz), id);
          }
        }
      }

      record.surfaceAt = surfaceAt;
      this.islands.push(record);

      // Wild bloom flowers: pink dots that make the islands feel alive already.
      for (let i = 0; i < 18; i++) {
        const dx = Math.round((rng() * 2 - 1) * island.radius * 0.82);
        const dz = Math.round((rng() * 2 - 1) * island.radius * 0.82);
        const surface = surfaceAt.get(`${dx},${dz}`);
        if (surface === undefined) continue;
        const wx = island.cx + dx;
        const wz = island.cz + dz;
        if (this.get(wx, surface, wz) === BLOCKS.grass && this.get(wx, surface + 1, wz) === BLOCKS.air) {
          this.blocks.set(this.key(wx, surface + 1, wz), BLOCKS.bloom);
        }
      }

      // A handful of boulders and crystal outcrops so the islands read as places.
      for (let i = 0; i < 5; i++) {
        const dx = Math.round((rng() * 2 - 1) * island.radius * 0.7);
        const dz = Math.round((rng() * 2 - 1) * island.radius * 0.7);
        const surface = surfaceAt.get(`${dx},${dz}`);
        if (surface === undefined) continue;
        const wx = island.cx + dx;
        const wz = island.cz + dz;
        if (island.id === 'high' && i < 3) {
          this.blocks.set(this.key(wx, surface + 1, wz), BLOCKS.crystal);
        } else if (this.get(wx, surface + 1, wz) === BLOCKS.air) {
          this.blocks.set(this.key(wx, surface + 1, wz), BLOCKS.stone);
        }
      }
    }

    this.spawn = this.findSpawn();
    this.placeShards();
  }

  findSpawn() {
    const island = this.islands[0];
    const surface = this.topSolid(0, 0, island.top + 6);
    return { x: 0.5, y: surface + 1.05, z: 0.5 };
  }

  topSolid(x, z, from = 90) {
    for (let y = from; y >= -30; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return from;
  }

  placeShards() {
    const rng = makeRng(this.seed ^ 0x5f3759df);
    SHARD_SPOTS.forEach((spot, i) => {
      const ground = this.topSolid(spot.x, spot.z);
      this.shards.push({
        index: i,
        x: spot.x + 0.5,
        y: ground + 1 + spot.h,
        z: spot.z + 0.5,
        taken: false,
        phase: rng() * Math.PI * 2,
        island: this.islandAt(spot.x, spot.z)?.id ?? 'hearth',
      });
    });
  }

  islandAt(x, z) {
    return this.islands.find((island) => {
      const dx = x - island.cx;
      const dz = z - island.cz;
      return dx * dx + dz * dz <= island.radius * island.radius;
    });
  }

  groundFor(x, z) {
    const y = this.topSolid(Math.floor(x), Math.floor(z));
    return { x, z, y };
  }

  isPlantableAt(x, y, z) {
    return isPlantable(this.get(x, y, z)) && this.get(x, y + 1, z) === BLOCKS.air;
  }

  // A fine-stepping ray is plenty for a 6.5 block reach and never misses a face.
  raycast(origin, dir, maxDist = 6.5) {
    const step = 0.035;
    let dx = Math.floor(origin.x);
    let dy = Math.floor(origin.y);
    let dz = Math.floor(origin.z);
    let last = { x: dx, y: dy, z: dz };
    for (let t = 0; t <= maxDist; t += step) {
      const x = Math.floor(origin.x + dir.x * t);
      const y = Math.floor(origin.y + dir.y * t);
      const z = Math.floor(origin.z + dir.z * t);
      if (x !== dx || y !== dy || z !== dz) {
        const id = this.get(x, y, z);
        if (isSolid(id)) {
          return {
            x, y, z, id, distance: t,
            nx: last.x - x, ny: last.y - y, nz: last.z - z,
          };
        }
        dx = x; dy = y; dz = z;
        last = { x, y, z };
      }
    }
    return null;
  }

  // Can a block-sized box be placed here without touching the player?
  blocksPlayer(x, y, z, pos, radius = 0.32, height = 1.72) {
    return !(
      x + 1 <= pos.x - radius || x >= pos.x + radius ||
      z + 1 <= pos.z - radius || z >= pos.z + radius ||
      y + 1 <= pos.y || y >= pos.y + height
    );
  }

  treeSway(x, y, z) {
    return hash3(x, y, z, this.seed) * 0.04;
  }
}
