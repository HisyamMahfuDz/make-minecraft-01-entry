// Screenshot scenes: ?shot=start|play|grow|win&seed=N stages a composed view of
// the real game and sets window.__shotReady once it has rendered a frame.

import { CONFIG, SHOTS, ISLANDS } from './config.js';

export function readShotParams() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name) return null;
  const raw = Number(params.get('seed'));
  return { name, seed: Number.isFinite(raw) && raw !== 0 ? raw : CONFIG.defaultSeed };
}

// Build a complete bloomtree at (x,z) without waiting: plant it, then run the
// growth clock forward. Only used by the staged screenshot scenes.
function growNow(game, x, z, fraction = 1) {
  const world = game.world;
  const top = world.topAt(x, z);
  if (game.growth.plant(x, top, z) === null) return null;
  game.growth.fastForward(fraction);
  const tree = game.growth.trees[game.growth.trees.length - 1];
  return { x, y: top, z, height: tree.height, tree };
}

// Find a nearby turf column with open sky above it, for staging a tree.
function plantableNear(game, cx, cz, min = 1, max = 4) {
  for (let r = min; r <= max; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = cx + dx;
        const z = cz + dz;
        const top = game.world.topAt(x, z);
        const id = game.world.get(x, top, z);
        if (id !== 1 && id !== 2) continue;
        let clear = true;
        for (let y = top + 1; y <= top + 8; y++) if (game.world.get(x, y, z) !== 0) clear = false;
        if (clear) return { x, z, top };
      }
    }
  }
  return null;
}

function clearOverlays(game) {
  game.el.title.classList.add('hidden');
  game.el.end.classList.add('hidden');
}

function showHud(game, values) {
  game.el.hud.classList.remove('hidden');
  game.el.crosshair.classList.remove('hidden');
  game.setHudValues(values);
}

export function stageShot(game, name, seed) {
  game.startRun(seed);
  game.shotMode = true;
  game.testMode = true;
  clearOverlays(game);

  if (name === 'start') {
    game.state = 'title';
    game.el.hud.classList.add('hidden');
    game.el.crosshair.classList.add('hidden');
    game.el.title.classList.remove('hidden');
    game.el.end.classList.add('hidden');
    // Show the twist on the title screen too: three trees already in bloom.
    const home = ISLANDS[0];
    growNow(game, home.cx - 6, home.cz - 4, 1);
    growNow(game, home.cx + 3, home.cz + 5, 1);
    growNow(game, home.cx - 9, home.cz + 2, 1);
    game.titleAngle = 0.98;
    game.titleHeight = 39;
    return;
  }

  if (name === 'play') {
    game.beginPlay();
    game.state = 'playing';
    const home = ISLANDS[0];
    const tree = growNow(game, home.cx - 6, home.cz - 5, 0.92);
    // A second, finished tree further out so the skyline reads as cultivated.
    growNow(game, home.cx - 10, home.cz + 1, 1);
    const px = home.cx + 1;
    const pz = home.cz + 2;
    const eye = { x: px + 0.5, y: game.world.topAt(px, pz) + 1.05 + 1.62, z: pz + 0.5 };
    // Clear any loose seed pods right in front of the staged viewpoint.
    for (let dx = -6; dx <= 6; dx++) {
      for (let dz = -6; dz <= 6; dz++) {
        for (let dy = -3; dy <= 2; dy++) {
          const x = Math.round(eye.x) + dx;
          const z = Math.round(eye.z) + dz;
          const y = Math.round(eye.y) + dy;
          if (game.world.get(x, y, z) !== 6) continue;
          const below = game.world.get(x, y - 1, z);
          if (below !== 1 && below !== 2) continue;
          if (Math.hypot(x + 0.5 - eye.x, z + 0.5 - eye.z) < 6) game.world.remove(x, y, z);
        }
      }
    }
    game.player.spawnAt({ x: eye.x, y: eye.y - 1.62, z: eye.z });
    if (tree) game.player.lookAt(tree.x + 0.5, tree.y + 3.6, tree.z + 0.5);
    game.player.pitch += 0.02;
    game.inventory.seeds = SHOTS.play.seeds;
    showHud(game, SHOTS.play);
    game.renderer.setHeldColor(0x8a5a3a);
    return;
  }

  if (name === 'grow') {
    game.beginPlay();
    game.state = 'playing';
    // Find a shard hanging high over its island, then grow a tree close enough
    // to its crown that the climb reaches the light.
    const ranked = game.world.shards
      .map((shard) => ({ shard, clearance: shard.y - game.world.topAt(shard.x, shard.z, shard.y - 1) }))
      .sort((a, b) => b.clearance - a.clearance);
    let chosen = null;
    let attempts = 0;
    for (const candidate of ranked) {
      for (let r = 2; r <= 3; r++) {
        const spot = plantableNear(game, candidate.shard.x, candidate.shard.z, r, r);
        if (!spot) continue;
        const tree = growNow(game, spot.x, spot.z, 1);
        attempts++;
        if (!tree) continue;
        const room = candidate.clearance - tree.height;
        if (!chosen || room > chosen.room) chosen = { shard: candidate.shard, tree, room };
        if (room >= 3) break;
        if (attempts >= 4) break;
      }
      if ((chosen && chosen.room >= 3) || attempts >= 4) break;
    }
    if (chosen) {
      const { shard, tree } = chosen;
      // Look from beyond the shard back at the tree: the crown meets the light.
      const dx = shard.x + 0.5 - (tree.x + 0.5);
      const dz = shard.z + 0.5 - (tree.z + 0.5);
      const len = Math.hypot(dx, dz) || 1;
      const ground = game.world.topAt(shard.x, shard.z, shard.y - 1);
      const camX = shard.x + 0.5 + (dx / len) * 7.4;
      const camZ = shard.z + 0.5 + (dz / len) * 7.4;
      game.player.spawnAt({ x: camX, y: ground + 3.0 - 1.62, z: camZ });
      game.player.lookAt(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
      game.shotTree = tree;
      game.shotShard = shard;
    }
    showHud(game, SHOTS.grow);
    game.renderer.setHeldColor(0x9a6a45);
    return;
  }

  if (name === 'win') {
    game.beginPlay();
    game.state = 'win';
    game.el.hud.classList.add('hidden');
    game.el.crosshair.classList.add('hidden');
    game.el.title.classList.add('hidden');
    game.el.end.classList.remove('hidden');
    game.el.endEyebrow.textContent = 'The sky is yours';
    game.el.endTitle.textContent = 'Skybloom in full';
    game.el.endText.textContent =
      'Twelve sunshards gathered from the crowns of your own trees. The isles are in bloom and the sun is still up.';
    game.el.endScore.textContent = SHOTS.win.score.toLocaleString('en-US');
    game.el.endTime.textContent = SHOTS.win.time;
    game.el.endShards.textContent = '12/12';
    game.inventory.shards = 12;
    game.inventory.time = 168;
    game.inventory.lives = 2;
    // A finished run leaves a skyline of flowering trees behind the card.
    const home = ISLANDS[0];
    growNow(game, home.cx - 5, home.cz - 3, 1);
    growNow(game, home.cx + 4, home.cz + 2, 1);
    growNow(game, home.cx - 9, home.cz + 3, 1);
    growNow(game, home.cx + 2, home.cz - 8, 1);
    game.renderer.held.visible = false;
    game.stagedView = {
      position: { x: 6, y: 37, z: 10 },
      target: { x: -2, y: 34, z: -2 },
    };
    return;
  }

  // Unknown scene: fall back to the title.
  stageShot(game, 'start', seed);
}
