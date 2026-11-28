// Headless mechanic checks for Skybloom, driven through a real Chrome page and
// the game's own public test API. Usage: node scripts/mechanics.mjs

import { launch, openPage, evaluate, close } from './cdp.mjs';

const browser = await launch({ port: 9344 });
const { logs } = await openPage(browser.session, 'http://127.0.0.1:8080/?seed=7');

let passed = 0;
function check(name, value, detail = '') {
  if (!value) throw new Error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  passed++;
  console.log(`ok ${passed} — ${name}${detail ? ` (${detail})` : ''}`);
}

try {
  const boot = await evaluate(browser.session, `new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      if (window.__skybloom) resolve('ready');
      else if (Date.now() - start > 15000) resolve('timeout');
      else setTimeout(tick, 60);
    };
    tick();
  })`);
  check('page boots', boot === 'ready', String(boot));

  const state = await evaluate(browser.session, `(() => { window.__skybloom.app.begin(); return window.__skybloom.state(); })()`);
  check('game starts in playing state', state === 'playing', state);

  const breakPlace = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    const world = g.world;
    const y = world.topSolid(6, 6);
    const before = world.get(6, y, 6);
    const grassBefore = app.inventory.grass || 0;
    const broke = app.breakAt(6, y, 6);
    const afterBreak = world.get(6, y, 6);
    const grassAfter = app.inventory.grass;
    const stoneBefore = app.inventory.stone;
    const placed = app.placeAt(6, y, 6, 'stone');
    return { before, broke, afterBreak, grassBefore, grassAfter, placed, afterPlace: world.get(6, y, 6), stoneBefore, stoneAfter: app.inventory.stone };
  })()`);
  check('break removes a solid block', breakPlace.broke && breakPlace.afterBreak === 0, JSON.stringify(breakPlace));
  check('breaking grass adds it to the inventory', breakPlace.grassAfter === breakPlace.grassBefore + 1);
  check('place puts the selected block back', breakPlace.placed && breakPlace.afterPlace === 3);
  check('placing spends one block', breakPlace.stoneAfter === breakPlace.stoneBefore - 1);

  const planted = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    const world = g.world;
    let spot = null;
    for (let x = -5; x <= 5 && !spot; x++) {
      for (let z = -5; z <= 5 && !spot; z++) {
        const y = world.topSolid(x, z);
        if (world.isPlantableAt(x, y, z) && !world.isSolid(x, y + 1, z)) spot = { x, y, z };
      }
    }
    app.seeds = 5;
    const tree = app.growth.plantAt(spot.x, spot.y, spot.z);
    if (!tree) return { error: 'no tree', spot };
    const seedBlock = world.get(spot.x, spot.y + 1, spot.z);
    app.growth.advance(tree, tree.duration + 0.1);
    const wood = world.get(spot.x, spot.y + 2, spot.z);
    const leaves = world.get(spot.x + 1, spot.y + tree.height, spot.z);
    const climbable = window.__skybloom.app.world.get(spot.x, spot.y + 3, spot.z);
    return {
      spot, tree: { height: tree.height, duration: tree.duration, stage: tree.stage },
      seedBlock, wood, leaves, climbable,
      stems: tree.height,
    };
  })()`);
  check('seed becomes a seedling immediately', planted.seedBlock === 9, JSON.stringify(planted));
  check('seed grows into a full bloomtree', planted.tree?.stage === 4 && planted.wood === 4 && planted.leaves === 5, JSON.stringify(planted.tree));
  check('growth takes 20–40 seconds', planted.tree?.duration >= 20 && planted.tree?.duration <= 40, String(planted.tree?.duration));

  const climbed = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    const p = g.player;
    const spot = ${JSON.stringify(planted.spot)};
    const locale = (x, z) => {
      for (let y = 60; y >= 0; y--) {
        const id = app.world.get(x, y, z);
        if (id === 1 || id === 2 || id === 3 || id === 8) return y;
      }
      return 40;
    };
    const startY = locale(spot.x + 1, spot.z) + 1.03;
    app.teleport(spot.x + 1.4, startY, spot.z + 0.5);
    p.yaw = Math.PI / 2;
    p.pitch = 0;
    app.input.forward = 1;
    app.input.jump = false;
    const before = p.pos.y;
    for (let i = 0; i < 30; i++) app.step(0.05);
    const after = p.pos.y;
    app.input.forward = 0;
    return { before, after, climbing: p.climbing, trunk: app.world.get(spot.x, spot.y + 2, spot.z), lives: app.lives };
  })()`);
  check('holding forward against the trunk climbs the tree', climbed.after > climbed.before + 1, JSON.stringify(climbed));

  const fall = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    app.teleport(0, -30, 0);
    const livesBefore = app.lives;
    app.step(0.05);
    return { livesBefore, livesAfter: app.lives, pos: { ...g.player.pos }, state: app.state };
  })()`);
  check('falling off an island loses one life', fall.livesAfter === fall.livesBefore - 1, JSON.stringify(fall));
  check('after a fall the player respawns on the home island', fall.pos.y > 30 && Math.abs(fall.pos.x) < 20, JSON.stringify(fall.pos));

  const won = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    const shards = g.world.shards;
    for (const shard of shards) {
      app.teleport(shard.x, shard.y - 0.9, shard.z);
      app.step(0.05);
      app.player.vel = { x: 0, y: 0, z: 0 };
    }
    return { state: app.state, shards: app.shardsCollected, lives: app.lives, score: app.score(), endVisible: !document.getElementById('end').classList.contains('hide') };
  })()`);
  check('collecting all 12 sunshards wins', won.state === 'won' && won.shards === 12, JSON.stringify(won));
  check('win screen is visible with a score', won.endVisible && won.score > 0, String(won.score));

  const restarted = await evaluate(browser.session, `(() => {
    const g = window.__skybloom;
    const app = g.app;
    app.restart();
    return { state: app.state, lives: app.lives, shards: app.shardsCollected, seeds: app.seeds, sunLeft: app.sunLeft, titleHidden: document.getElementById('title').classList.contains('hide'), endHidden: document.getElementById('end').classList.contains('hide') };
  })()`);
  check('restart resets lives, shards and timer', restarted.state === 'playing' && restarted.lives === 3 && restarted.shards === 0 && restarted.sunLeft > 470, JSON.stringify(restarted));
  check('restart hides the end screen', restarted.endHidden && restarted.titleHidden);

  const errors = logs.filter((line) => line.type === 'error');
  check('no console errors', errors.length === 0, errors.map((e) => e.text).join(' | '));
  console.log(`\n${passed} checks passed`);
} catch (error) {
  console.error(error.message);
  const errors = logs.filter((line) => line.type === 'error');
  for (const line of errors.slice(0, 5)) console.error('console:', line.text);
  process.exitCode = 1;
} finally {
  await close(browser);
}
