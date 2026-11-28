// The four staged views behind ?shot=start|play|grow|win&seed=N. Each one builds a deterministic
// little scene out of the real world and real growth code, then poses the real camera for the shot.

import { AIR, DIRT, GRASS, SAND, STONE, WOOD } from './blocks.js';
import { buildBloomtree } from './growth.js';

function top(world, x, z) {
  return world.surfaceY(x, z);
}

/** Grow a full bloomwood tree on the surface at (x, z) and return what it planted. */
function growTree(world, x, z, seed, height) {
  const ground = top(world, x, z);
  if (ground < 0) return null;
  return buildBloomtree(world, x, ground, z, seed, { height, radius: 2 });
}

/** Stage a sprout at a chosen point in its growth, using the game's own growth entry. */
function stageSprout(game, x, z, progress) {
  const ground = top(game.world, x, z);
  if (ground < 0) return null;
  const plant = game.growth.plant(x, ground, z);
  plant.progress = progress;
  plant.time = plant.duration * progress;
  plant.stage = progress < 0.34 ? 0 : progress < 0.67 ? 1 : 2;
  return plant;
}

/** Take a sunshard without the pickup fanfare, for a scene that starts part-way through a run. */
function quietlyTake(game, index) {
  const crystal = game.world.crystals[index];
  if (!crystal || crystal.taken) return;
  crystal.taken = true;
  game.world.set(crystal.x, crystal.y, crystal.z, AIR);
  game.shards += 1;
}

function smallBuild(world) {
  const stones = [
    [34, 57, 2],
    [35, 56, 1],
    [36, 56, 1],
    [36, 55, 2],
    [37, 54, 1],
  ];
  for (const [x, z, height] of stones) {
    const ground = top(world, x, z);
    if (ground < 0) continue;
    for (let i = 1; i <= height; i += 1) world.set(x, ground + i, z, STONE);
  }
  const soil = [[33, 58, DIRT], [32, 59, GRASS], [35, 58, DIRT], [36, 60, SAND]];
  for (const [x, z, block] of soil) {
    const ground = top(world, x, z);
    if (ground >= 0) world.set(x, ground, z, block);
  }
}

/** A high, wide view of all three islands for the win screen. */
function widePose(game) {
  game.view.poseCamera([6, 36, 90], [37, 31, 43]);
}

/** The title cover: the home island's grove in front, the middle terrace and high crown beyond. */
function titlePose(game) {
  game.view.poseCamera([46, 31, 76], [27, 33, 48]);
}

export function stageShot(name, game) {
  const world = game.world;
  game.shotMode = true;
  game.target = null;
  game.toast('', 0);

  if (name === 'start') {
    game.state = 'title';
    growTree(world, 24, 52, 9101, 8);
    growTree(world, 34, 48, 9203, 7);
    growTree(world, 21, 60, 9307, 6);
    stageSprout(game, 29, 57, 0.55);
    smallBuild(world);
    game.shards = 4;
    for (const index of [6, 7, 8, 9]) quietlyTake(game, index);
    game.timeLeft = 401;
    titlePose(game);
    game.afterStage();
    return;
  }

  if (name === 'play') {
    game.state = 'play';
    const ground = top(world, 32, 63);
    game.player.teleport(32.5, ground + 1, 63.5, 0.35, 0.05);
    growTree(world, 24, 52, 1101, 7);
    stageSprout(game, 28, 56, 0.72);
    stageSprout(game, 30, 58, 0.6);
    smallBuild(world);
    game.shards = 3;
    for (const index of [6, 7, 8]) quietlyTake(game, index);
    game.seeds = 3;
    game.timeLeft = 372;
    game.inventory[STONE] = 14;
    game.inventory[WOOD] = 4;
    game.view.follow(game.player);
    game.target = game.computeTarget();
    game.toast('A bloomtree is budding. Give it time, then climb.', 99);
    game.afterStage();
    return;
  }

  if (name === 'grow') {
    game.state = 'play';
    const ground = top(world, 28, 54);
    const tree = growTree(world, 28, 54, 2101, 8);
    growTree(world, 23, 60, 2203, 6);
    stageSprout(game, 30, 57, 0.8);
    stageSprout(game, 26, 58, 0.4);
    game.player.teleport(31.5, (top(world, 31, 65) >= 0 ? top(world, 31, 65) : ground) + 1, 65.5, 0.22, -0.03);
    game.shards = 2;
    for (const index of [6, 7]) quietlyTake(game, index);
    game.seeds = 2;
    game.timeLeft = 390;
    game.view.poseCamera([36.5, 31.5, 68], [28, 30, 56]);
    if (tree) {
      const points = tree.placed.slice(0, 18).map(([x, y, z]) => [x + 0.5, y + 0.5, z + 0.5]);
      game.view.burst(points, 'leaves', '#7fdc8f', 2);
      game.view.burst(points, 'sparkle', '#c8fbff', 1);
    }
    game.toast('Bloomwood grows on its own. Hold Space beside it to climb.', 99);
    game.afterStage();
    return;
  }

  // win: every sunshard gathered, the run over, the whole sky in view.
  game.state = 'play';
  growTree(world, 24, 52, 3101, 8);
  growTree(world, 34, 48, 3203, 7);
  growTree(world, 21, 60, 3307, 6);
  growTree(world, 47, 42, 3401, 6);
  growTree(world, 36, 31, 3501, 5);
  smallBuild(world);
  game.shards = 0;
  for (let index = 0; index < world.crystals.length; index += 1) quietlyTake(game, index);
  game.lives = 3;
  game.timeLeft = 168;
  game.seeds = 5;
  const ground = top(world, 31, 62);
  game.player.teleport(31.5, ground + 1, 62.5, -1.02, -0.02);
  widePose(game);
  game.finish(true, 'shards');
  widePose(game);
  game.afterStage();
}
