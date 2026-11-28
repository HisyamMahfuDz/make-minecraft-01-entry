// Headless mechanic checks against the real game in Chrome:
// break/place, plant + climb a bloomtree, fall and lose a life, gather all
// shards to win, and restart with R. Run with the dev server on :8080.

import { launch, openPage, waitFor, evaluate, close } from './cdp.mjs';

const browser = await launch({ port: 9334 });
const { logs } = await openPage(browser.session, 'http://127.0.0.1:8080/?seed=7');

const results = [];
async function check(name, body) {
  try {
    const value = await body();
    const pass = value && value.pass !== false;
    results.push({ name, pass, detail: value?.detail ?? value });
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${value?.detail ? ` — ${value.detail}` : ''}`);
  } catch (err) {
    results.push({ name, pass: false, detail: err.message });
    console.log(`FAIL ${name} — ${err.message}`);
  }
}

await waitFor(browser.session, 'Boolean(window.__skybloom)');
await evaluate(
  browser.session,
  `(() => { const g = window.__skybloom; g.testMode = true; g.shotMode = false; g.beginPlay(); return true; })()`,
);

const click = async (button) => {
  const base = { x: 720, y: 450, button: button === 2 ? 'right' : 'left', clickCount: 1 };
  await browser.session.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
  await browser.session.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
};

const key = async (code, keyValue) => {
  await browser.session.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    code,
    key: keyValue,
    windowsVirtualKeyCode: keyValue.toUpperCase().charCodeAt(0),
  });
  await browser.session.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyValue });
};

await check('break a block with a left click, then place with a right click', async () => {
  const ready = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.startRun(7);
      g.beginPlay();
      g.testMode = true;
      g.input.locked = true; // the headless page has no pointer lock gesture
      const top = g.world.topAt(2, 2);
      g.player.spawnAt({ x: 2.5, y: top + 2.4, z: 4.5 });
      g.player.lookAt(2.5, top + 0.5, 2.5);
      g.updateTarget();
      return { top, id: g.world.get(2, top, 2), target: g.target && { ...g.target, normal: { ...g.target.normal } }, seeds: g.inventory.seeds };
    })()`,
  );
  await click(0);
  const afterBreak = await evaluate(
    browser.session,
    `(() => { const g = window.__skybloom; return { id: g.world.get(2, ${ready.top}, 2), seeds: g.inventory.seeds }; })()`,
  );
  // Aim down at a solid block from above so the placed block lands on its top face.
  const aim = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.selectSlot(1, true); // Pale slate
      const x = 5, z = 4;
      const top = g.world.topAt(x, z);
      g.player.spawnAt({ x: x + 0.5, y: top + 4.2, z: z + 0.5 });
      g.player.lookAt(x + 0.5, top + 0.5, z + 0.5);
      g.updateTarget();
      return { top, target: g.target && { x: g.target.x, y: g.target.y, z: g.target.z, n: { ...g.target.normal } } };
    })()`,
  );
  await click(2);
  const afterPlace = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      const t = ${JSON.stringify(aim.target)};
      const pos = { x: t.x + t.n.x, y: t.y + t.n.y, z: t.z + t.n.z };
      return { pos, id: g.world.get(pos.x, pos.y, pos.z), selected: g.selected };
    })()`,
  );
  const pass =
    ready.id !== 0 &&
    afterBreak.id === 0 &&
    afterPlace.id === 3 &&
    afterPlace.selected === 1 &&
    afterBreak.seeds >= ready.seeds;
  return {
    pass,
    detail: `broke id ${ready.id} at (2,${ready.top},2); placed slate ${afterPlace.id} at ${JSON.stringify(afterPlace.pos)}; seeds ${ready.seeds}->${afterBreak.seeds}`,
  };
});

await check('plant a seed and climb the bloomtree it grows into', async () => {
  const planted = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.startRun(7);
      g.beginPlay();
      g.testMode = true;
      g.input.locked = true;
      // Find open turf near spawn with sky above it.
      let spot = null;
      for (let r = 2; r <= 7 && !spot; r++) {
        for (let dx = -r; dx <= r && !spot; dx++) {
          for (let dz = -r; dz <= r && !spot; dz++) {
            const x = dx, z = dz;
            const top = g.world.topAt(x, z);
            const ground = g.world.get(x, top, z);
            if (ground !== 1 && ground !== 2) continue;
            let clear = true;
            for (let y = top + 1; y <= top + 8; y++) if (g.world.get(x, y, z) !== 0) clear = false;
            if (clear) spot = { x, z, top };
          }
        }
      }
      if (!spot) return { pass: false, detail: 'no open turf near spawn' };
      g.inventory.seeds = 3;
      g.player.spawnAt({ x: spot.x + 0.5, y: spot.top + 4.2, z: spot.z + 0.5 });
      g.player.lookAt(spot.x + 0.5, spot.top + 0.5, spot.z + 0.5);
      g.updateTarget();
      const id = g.world.get(spot.x, spot.top, spot.z);
      return { spot, id, targetId: g.target && g.target.id, seeds: g.inventory.seeds };
    })()`,
  );
  if (!planted.spot) return planted;
  await key('KeyE', 'e');
  const plantedNow = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      const spot = ${JSON.stringify(planted.spot)};
      const trees = g.growth.trees.length;
      g.growth.fastForward(1);
      let wood = 0, leaf = 0, bloom = 0, climbable = 0;
      for (let dx = -3; dx <= 3; dx++) {
        for (let dy = 1; dy <= 12; dy++) {
          for (let dz = -3; dz <= 3; dz++) {
            const id = g.world.get(spot.x + dx, spot.top + dy, spot.z + dz);
            if (id === 4) wood++;
            if (id === 5) leaf++;
            if (id === 6) bloom++;
            if (id === 4 || id === 5 || id === 6) climbable++;
          }
        }
      }
      return { trees, seeds: g.inventory.seeds, wood, leaf, bloom, climbable, spot };
    })()`,
  );
  const climb = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      const spot = ${JSON.stringify(planted.spot)};
      const tree = g.growth.trees[g.growth.trees.length - 1];
      const height = tree ? tree.height : 5;
      g.player.spawnAt({ x: spot.x + 1.34, y: spot.top + 1.05, z: spot.z + 0.5 });
      g.player.lookAt(spot.x + 0.5, spot.top + 2.5, spot.z + 0.5);
      g.heldInputOverride = { forward: true, back: false, left: false, right: false, jump: false, sprint: false };
      const startY = g.player.pos.y;
      for (let i = 0; i < 150; i++) g.tick(1 / 60);
      const endY = g.player.pos.y;
      g.heldInputOverride = null;
      return { startY, endY, gained: endY - startY, climbing: g.player.climbing, height };
    })()`,
  );
  const pass = plantedNow.trees === 1 && plantedNow.wood > 3 && plantedNow.leaf > 3 && plantedNow.bloom >= 3 && climb.gained > 1.5;
  return {
    pass,
    detail: `tree at (${planted.spot.x},${planted.spot.z}) grew ${plantedNow.wood} bough + ${plantedNow.leaf} leaf + ${plantedNow.bloom} bloom; climbed ${climb.gained.toFixed(2)} blocks`,
  };
});

await check('falling off an island costs a life and respawns home', async () => {
  const value = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.startRun(7);
      g.beginPlay();
      g.testMode = true;
      g.heldInputOverride = null;
      const before = g.inventory.lives;
      g.player.spawnAt({ x: 0.5, y: 34, z: 40 });
      for (let i = 0; i < 420; i++) g.tick(1 / 60);
      const spawn = g.world.spawn;
      return {
        before,
        after: g.inventory.lives,
        state: g.state,
        y: g.player.pos.y,
        dx: Math.abs(g.player.pos.x - spawn.x),
        dz: Math.abs(g.player.pos.z - spawn.z),
      };
    })()`,
  );
  const pass = value.after === value.before - 1 && value.state === 'playing' && value.dx < 0.01 && value.dz < 0.01;
  return { pass, detail: `lives ${value.before}->${value.after}, respawned at home (y ${value.y.toFixed(1)})` };
});

await check('three falls end the run', async () => {
  const value = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.startRun(7);
      g.beginPlay();
      g.testMode = true;
      for (let n = 0; n < 3; n++) {
        g.player.spawnAt({ x: 0.5, y: 34, z: 40 });
        for (let i = 0; i < 420; i++) g.tick(1 / 60);
      }
      return { lives: g.inventory.lives, state: g.state, endShown: !g.el.end.classList.contains('hidden') };
    })()`,
  );
  const pass = value.lives === 0 && value.state === 'lose' && value.endShown;
  return { pass, detail: `lives ${value.lives}, state ${value.state}, lose screen ${value.endShown}` };
});

await check('gathering all twelve sunshards wins', async () => {
  const value = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      g.startRun(7);
      g.beginPlay();
      g.testMode = true;
      const total = g.world.shards.length;
      for (const shard of g.world.shards) {
        g.player.spawnAt({ x: shard.x + 0.5, y: shard.y - 0.4, z: shard.z + 0.5 });
        g.tick(0.001);
      }
      return {
        total,
        collected: g.world.collectedCount(),
        hud: g.inventory.shards,
        state: g.state,
        endShown: !g.el.end.classList.contains('hidden'),
        title: g.el.endTitle.textContent,
      };
    })()`,
  );
  const pass = value.total === 12 && value.collected === 12 && value.hud === 12 && value.state === 'win' && value.endShown;
  return { pass, detail: `${value.collected}/${value.total} shards, state ${value.state}, screen "${value.title}"` };
});

await check('R restarts a finished run', async () => {
  await key('KeyR', 'r');
  const value = await evaluate(
    browser.session,
    `(() => {
      const g = window.__skybloom;
      return {
        state: g.state,
        lives: g.inventory.lives,
        shards: g.inventory.shards,
        seeds: g.inventory.seeds,
        time: Math.round(g.inventory.time),
        hidden: g.el.end.classList.contains('hidden'),
        blocks: g.world.countBlocks(),
        trees: g.growth.trees.length,
      };
    })()`,
  );
  const pass =
    value.state === 'playing' &&
    value.lives === 3 &&
    value.shards === 0 &&
    value.time === 480 &&
    value.hidden &&
    value.trees === 0;
  return { pass, detail: `state ${value.state}, ${value.lives} lives, 0 shards, ${value.time}s, ${value.blocks} blocks` };
});

const failed = results.filter((r) => !r.pass);
const pageErrors = logs.filter((l) => l.type === 'error' && !l.text.includes('favicon'));
console.log(`\n${results.length - failed.length}/${results.length} mechanics passed; page errors: ${pageErrors.length}`);
for (const line of pageErrors.slice(0, 8)) console.log(' -', line.text);

await evaluate(browser.session, '(() => { window.__skybloom.input.locked = false; return true; })()').catch(() => {});
await close(browser);
if (failed.length > 0 || pageErrors.length > 0) process.exit(1);
