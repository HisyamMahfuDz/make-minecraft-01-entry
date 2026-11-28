// The ?shot= scenes. Each one stages the same game the player gets, then
// freezes it and sets window.__shotReady once a few frames have rendered.

import { SHOT_STATS } from './config.js';
import { BLOCKS } from './blocks.js';

export function plantingSpot(world, x, z, radius = 6) {
  const direct = world.topSolid(x, z);
  if (world.isPlantableAt(x, direct, z)) return { x, y: direct, z };
  for (let r = 1; r <= radius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = x + dx;
        const pz = z + dz;
        const y = world.topSolid(px, pz);
        if (world.isPlantableAt(px, y, pz)) return { x: px, y, z: pz };
      }
    }
  }
  return null;
}

function grow(world, growth, x, z, progress = 1) {
  const spot = plantingSpot(world, x, z);
  if (!spot) return null;
  const tree = growth.plantAt(spot.x, spot.y, spot.z, 24);
  if (!tree) return null;
  if (progress >= 1) growth.growFully(tree);
  else growth.advance(tree, tree.duration * progress);
  return tree;
}

function stand(world, player, x, z, height = 1.02) {
  const y = world.topSolid(Math.floor(x), Math.floor(z));
  player.pos = { x, y: y + height, z };
  player.vel = { x: 0, y: 0, z: 0 };
  player.onGround = true;
}

function lookAt(player, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

export function stageShot(app, name) {
  const { world, growth, player } = app;
  app.frozen = true;
  app.clearToast();

  if (name === 'start') {
    app.showTitleScreen();
    for (const [x, z] of [[-6, 4], [5, -4], [4, 7], [-2, -8], [8, 3]]) grow(world, growth, x, z, 1);
    app.clearToast();
    app.orbitConfig = { center: { x: 0, y: 48, z: 0 }, radius: 44, height: 19, speed: 0.045, shift: -16 };
    return true;
  }

  if (name === 'play') {
    app.startState(SHOT_STATS.play);
    const tree = grow(world, growth, 7, 6, 1);
    stand(world, player, -2.5, 1.5);
    const target = { x: 7.5, y: (tree ? tree.y + tree.height * 0.5 : 48), z: 6.5 };
    lookAt(player, player.eye, target);
    player.pitch = 0.24;
    app.syncStats(SHOT_STATS.play);
    app.markShards([1, 2, 3, 4, 5, 9]);
    app.toast('The bloomtree is reaching for the shard');
    return true;
  }

  if (name === 'grow') {
    app.startState(SHOT_STATS.grow);
    const tree = grow(world, growth, -4, -5, 1);
    grow(world, growth, 1, 4, 1);
    const shard = world.shards[3];
    if (tree) {
      stand(world, player, -4.5, 3.2);
      player.yaw = Math.atan2(-(shard.x - player.eye.x), -(shard.z - player.eye.z)) + 0.14;
      player.pitch = 0.32;
    }
    app.syncStats(SHOT_STATS.grow);
    app.markShards([0, 1, 2, 4, 5, 6, 7, 8, 9]);
    app.toast('Hold W against the bloomwood to climb');
    return true;
  }

  if (name === 'win') {
    app.showWinScreen(SHOT_STATS.win);
    for (const [x, z] of [[-7, 4], [5, -4], [4, 7], [-3, -8], [9, 2], [0, 9]]) grow(world, growth, x, z, 1);
    app.clearToast();
    app.markShards(world.shards.map((shard) => shard.index));
    app.orbitConfig = { center: { x: 0, y: 48, z: 0 }, radius: 31, height: 17, speed: 0.03, shift: 19 };
    return true;
  }

  return false;
}
