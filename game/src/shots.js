// Screenshot staging. Each ?shot= scene poses a frozen camera, sets the HUD and
// world into a representative state, and lets the live renderer draw the frame.

import { SPAWN } from './config.js';

function poseLookingAt(px, py, pz, tx, ty, tz) {
  const dx = tx - px;
  const dy = ty - py;
  const dz = tz - pz;
  const dist = Math.hypot(dx, dy, dz) || 1;
  return {
    x: px,
    y: py,
    z: pz,
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.asin(Math.max(-1, Math.min(1, dy / dist))),
  };
}

function clearSet(game) {
  game.ui.title.classList.add('hidden');
  game.ui.end.classList.add('hidden');
  game.ui.pause.classList.add('hidden');
  game.setHudVisible(false);
  game.player.reset(SPAWN);
}

export function stageShot(game, kind) {
  clearSet(game);
  game.state = 'title';

  if (kind === 'start') {
    game.state = 'title';
    game.ui.title.classList.remove('hidden');
    game.shotPose = poseLookingAt(47, 34.5, 79, 31.5, 29.5, 47);
    return;
  }

  if (kind === 'play') {
    game.state = 'play';
    game.shards = 6;
    game.seeds = 4;
    game.lives = 3;
    game.timeLeft = 408;
    game.elapsed = 72;
    game.setHudVisible(true);

    const plant = game.growth.plant(30, 26, 46);
    if (plant) game.growth.forceProgress(plant, 0.86);

    game.shotPose = poseLookingAt(41.2, 33.6, 36.8, 29.9, 29.8, 44.8);
    return;
  }

  if (kind === 'grow') {
    game.state = 'play';
    game.shards = 4;
    game.seeds = 2;
    game.lives = 3;
    game.timeLeft = 332;
    game.elapsed = 148;
    game.setHudVisible(true);

    const plant = game.growth.plant(18, 26, 50);
    if (plant) game.growth.completeNow(plant);

    // Mid-climb, with the sunshard in front of the canopy and the perch below.
    game.shotPose = poseLookingAt(25.6, 32.4, 52.6, 20.5, 33.3, 50.4);
    return;
  }

  if (kind === 'win') {
    game.state = 'play';
    game.shards = 12;
    game.seeds = 5;
    game.lives = 2;
    game.elapsed = 312;
    game.timeLeft = 168;
    game.shotPose = poseLookingAt(50, 42, 84, 30, 31, 46);
    game.finish(true, { text: 'Every sunshard is yours. The islands bloom into the night.' });
    game.setHudVisible(false);
    return;
  }

  game.state = 'title';
  game.ui.title.classList.remove('hidden');
}
