// The voxel world: three seeded sky islands (plus islets), ancient climbable
// trees, sunshard pillars and a 16^3 chunk store with a DDA block raycast.

import { BLOCKS, AIR, GRASS, SOIL, STONE, WOOD, LEAF, BLOOM, CRYSTAL, SAND, isSolid } from './blocks.js';
import { ISLANDS, ISLETS, ANCIENT_TREES, SUNSHARDS, GAME } from './config.js';
import { makeRng, randInt, fbm2, noise2 } from './random.js';

const CHUNK = 16;
const MAX_Y = 96;

export class World {
  constructor(seed = 1) {
    this.seed = seed >>> 0;
    this.chunks = new Map();
    this.dirty = new Set();
    this.shards = SUNSHARDS.map((s, i) => ({ ...s, index: i, key: `${s.x},${s.y},${s.z}` }));
    this.generate();
  }

  static get CHUNK() {
    return CHUNK;
  }

  chunkKey(cx, cy, cz) {
    return `${cx},${cy},${cz}`;
  }

  ensureChunk(cx, cy, cz) {
    const key = this.chunkKey(cx, cy, cz);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = { cx, cy, cz, key, data: new Uint8Array(CHUNK * CHUNK * CHUNK) };
      this.chunks.set(key, chunk);
    }
    return chunk;
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= MAX_Y) return AIR;
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const chunk = this.chunks.get(this.chunkKey(cx, cy, cz));
    if (!chunk) return AIR;
    const lx = x - cx * CHUNK;
    const ly = y - cy * CHUNK;
    const lz = z - cz * CHUNK;
    return chunk.data[(lx * CHUNK + lz) * CHUNK + ly];
  }

  setBlock(x, y, z, id) {
    if (y < 0 || y >= MAX_Y) return false;
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const chunk = this.ensureChunk(cx, cy, cz);
    const lx = x - cx * CHUNK;
    const ly = y - cy * CHUNK;
    const lz = z - cz * CHUNK;
    const index = (lx * CHUNK + lz) * CHUNK + ly;
    if (chunk.data[index] === id) return false;
    chunk.data[index] = id;
    this.dirty.add(chunk.key);
    // Neighbouring chunks need a remesh when a block on their border changes.
    if (lx === 0) this.dirty.add(this.chunkKey(cx - 1, cy, cz));
    if (lx === CHUNK - 1) this.dirty.add(this.chunkKey(cx + 1, cy, cz));
    if (ly === 0) this.dirty.add(this.chunkKey(cx, cy - 1, cz));
    if (ly === CHUNK - 1) this.dirty.add(this.chunkKey(cx, cy + 1, cz));
    if (lz === 0) this.dirty.add(this.chunkKey(cx, cy, cz - 1));
    if (lz === CHUNK - 1) this.dirty.add(this.chunkKey(cx, cy, cz + 1));
    return true;
  }

  isSolidAt(x, y, z) {
    return isSolid(this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  surfaceY(x, z, startY = MAX_Y - 1) {
    for (let y = startY; y >= 0; y--) {
      if (this.getBlock(x, y, z) !== AIR) return y;
    }
    return null;
  }

  // --- generation -----------------------------------------------------------

  generate() {
    for (const island of ISLANDS) this.buildIsland(island, false);
    for (const islet of ISLETS) this.buildIsland(islet, true);
    for (const tree of ANCIENT_TREES) this.buildAncientTree(tree);
    for (const shard of this.shards) this.buildShardPerch(shard);
  }

  buildIsland(island, small) {
    const { x: cxp, z: czp, top, rx, rz, depth } = island;
    const rng = makeRng(this.seed, 'island', island.id);
    const wobbleSeed = island.seed + (this.seed % 97);

    for (let layer = 0; layer < depth; layer++) {
      const t = layer / depth;
      // Broad shoulders, a narrow keel: sqrt keeps the rim full for longer.
      const shrink = Math.sqrt(Math.max(0, 1 - Math.pow(t, 1.45)));
      const y = top - layer;
      if (shrink <= 0.02) continue;
      const ex = rx * shrink;
      const ez = rz * shrink;
      for (let dx = -Math.ceil(ex) - 1; dx <= Math.ceil(ex) + 1; dx++) {
        for (let dz = -Math.ceil(ez) - 1; dz <= Math.ceil(ez) + 1; dz++) {
          const nx = dx / ex;
          const nz = dz / ez;
          const dist = nx * nx + nz * nz;
          const ragged = 1 + (fbm2((cxp + dx) * 0.16, (czp + dz) * 0.16, wobbleSeed) - 0.5) * 0.3;
          if (dist > ragged) continue;
          const x = cxp + dx;
          const z = czp + dz;
          let id = STONE;
          if (layer === 0) {
            id = GRASS;
            const sandPatch = fbm2(x * 0.12, z * 0.12, wobbleSeed + 13);
            if (island.id === 'east' || sandPatch > 0.68) id = SAND;
          } else if (layer < (small ? 1 : 3)) {
            id = SOIL;
          }
          if (layer === depth - 1 && rng() < 0.5) id = STONE;
          this.setBlock(x, y, z, id);
        }
      }
    }

    // A couple of stone drips under the keel make the silhouette feel mined.
    for (let i = 0; i < (small ? 1 : 3); i++) {
      const ax = cxp + Math.round((rng() - 0.5) * rx * 0.5);
      const az = czp + Math.round((rng() - 0.5) * rz * 0.5);
      const ground = this.surfaceY(ax, az, top);
      if (ground === null) continue;
      const len = 1 + Math.floor(rng() * 3);
      for (let d = 1; d <= len; d++) this.setBlock(ax, ground - d, az, STONE);
    }
  }

  buildAncientTree(tree) {
    const ground = this.surfaceY(tree.x, tree.z, 70);
    if (ground === null) return;
    const rng = makeRng(this.seed, 'ancient', tree.seed);
    const base = ground + 1;
    const height = tree.height;

    for (let i = 0; i < height; i++) {
      if (this.getBlock(tree.x, base + i, tree.z) === AIR) this.setBlock(tree.x, base + i, tree.z, WOOD);
    }
    // Two short roots flare the trunk base so it reads as a tree, not a post.
    const roots = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [ox, oz] of roots) {
      if (rng() < 0.7 && this.getBlock(tree.x + ox, ground, tree.z + oz) === GRASS) {
        this.setBlock(tree.x + ox, ground, tree.z + oz, WOOD);
      }
    }

    const cy = base + height;
    const radius = 2.5 + rng() * 0.7;
    for (let dy = -2; dy <= 2; dy++) {
      const rr = radius * Math.sqrt(Math.max(0.2, 1 - Math.abs(dy) / 3.1));
      for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
        for (let dz = -Math.ceil(rr); dz <= Math.ceil(rr); dz++) {
          if (dx * dx + dz * dz > rr * rr) continue;
          if (rng() < 0.12) continue;
          const x = tree.x + dx;
          const y = cy + dy;
          const z = tree.z + dz;
          if (this.getBlock(x, y, z) === AIR) this.setBlock(x, y, z, LEAF);
        }
      }
    }
    // A crown of bloom marks the ancients as living, harvestable wood.
    for (let i = 0; i < 5; i++) {
      const dx = randInt(rng, -2, 2);
      const dz = randInt(rng, -2, 2);
      const y = cy + randInt(rng, 0, 2);
      if (this.getBlock(tree.x + dx, y, tree.z + dz) === LEAF) {
        this.setBlock(tree.x + dx, y, tree.z + dz, BLOOM);
      }
    }
    this.setBlock(tree.x, cy + 2, tree.z, BLOOM);
  }

  buildShardPerch(shard) {
    const { x, y, z } = shard;
    // Clear a one-block pocket so the crystal is not buried.
    this.setBlock(x, y, z, AIR);
    const ground = this.surfaceY(x, z, y - 1);
    if (ground !== null && y - ground <= 24) {
      for (let yy = ground + 1; yy < y; yy++) {
        if (this.getBlock(x, yy, z) === AIR) this.setBlock(x, yy, z, STONE);
      }
      this.setBlock(x, ground, z, STONE);
    } else {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          this.setBlock(x + dx, y - 1, z + dz, STONE);
        }
      }
      this.setBlock(x, y - 2, z, STONE);
      this.setBlock(x, y - 3, z, STONE);
    }
    this.setBlock(x, y, z, CRYSTAL);
  }

  // --- raycast --------------------------------------------------------------

  // Amanatides & Woo voxel traversal. Returns the first solid cell hit, the face
  // normal to place against, and the distance.
  raycast(origin, dir, maxDist = 6) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
    const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
    const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
    const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);
    let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
    let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
    let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;

    if (!isSolid(this.getBlock(x, y, z))) {
      while (t <= maxDist) {
        if (tMaxX < tMaxY && tMaxX < tMaxZ) {
          x += stepX;
          t = tMaxX;
          tMaxX += tDeltaX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else if (tMaxY < tMaxZ) {
          y += stepY;
          t = tMaxY;
          tMaxY += tDeltaY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          z += stepZ;
          t = tMaxZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
        if (t > maxDist) return null;
        if (isSolid(this.getBlock(x, y, z))) break;
      }
    }
    if (!isSolid(this.getBlock(x, y, z))) return null;
    return {
      x,
      y,
      z,
      normal: { x: nx, y: ny, z: nz },
      distance: t,
      block: this.getBlock(x, y, z),
    };
  }

  // True when a living block (wood, leaf, bloom) is close enough to grip.
  livingNear(px, py, pz, radius = 1.05) {
    const x0 = Math.floor(px - radius);
    const x1 = Math.floor(px + radius);
    const z0 = Math.floor(pz - radius);
    const z1 = Math.floor(pz + radius);
    const y0 = Math.floor(py + 0.2);
    const y1 = Math.floor(py + GAME.playerHeight - 0.1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const id = this.getBlock(x, y, z);
          if (BLOCKS[id] && BLOCKS[id].climbs) {
            // Closer check against the cell's box so bare walls do not grip.
            const cx = x + 0.5;
            const cz = z + 0.5;
            if (Math.abs(px - cx) < radius + 0.5 && Math.abs(pz - cz) < radius + 0.5) return true;
          }
        }
      }
    }
    return false;
  }
}

export { CHUNK, MAX_Y };
