// Skybloom's conductor: one Game object owns the run state (title, play, win,
// lose), the HUD, block actions, seed planting, the sun clock and the loop.

import { GAME, SPAWN, HOTBAR, START_INVENTORY } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Renderer } from './render.js';
import { Growth } from './growth.js';
import { AudioKit } from './audio.js';
import { Input } from './input.js';
import { stageShot } from './shots.js';
import { AIR, CRYSTAL, GRASS, SOIL, BLOOM, LEAF, BLOCKS, BLOCK_BY_KEY } from './blocks.js';

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

class Game {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.canvas = document.getElementById('world');
    this.ui = {
      hud: document.getElementById('hud'),
      hotbar: document.getElementById('hotbar'),
      shardCount: document.getElementById('shardCount'),
      seedCount: document.getElementById('seedCount'),
      livesRow: document.getElementById('livesRow'),
      sunTime: document.getElementById('sunTime'),
      sunCard: document.getElementById('sunCard'),
      title: document.getElementById('title'),
      play: document.getElementById('play'),
      pause: document.getElementById('pause'),
      end: document.getElementById('end'),
      endEyebrow: document.getElementById('endEyebrow'),
      endTitle: document.getElementById('endTitle'),
      endReason: document.getElementById('endReason'),
      endScore: document.getElementById('endScore'),
      endTime: document.getElementById('endTime'),
      endShards: document.getElementById('endShards'),
      restart: document.getElementById('restart'),
      toast: document.getElementById('toast'),
    };

    this.state = 'title';
    this.paused = false;
    this.shotMode = null;
    this.shotPose = null;
    this.shotFrames = 0;
    this.target = null;
    this.slot = 0;
    this.hudCache = {};

    this.inventory = { ...START_INVENTORY };
    this.seeds = GAME.startSeeds;
    this.shards = 0;
    this.lives = GAME.lives;
    this.timeLeft = GAME.sunSeconds;
    this.elapsed = 0;

    this.world = new World(this.seed);
    this.renderer = new Renderer(this.canvas, this.world);
    this.player = new Player(this.world, SPAWN);
    this.audio = new AudioKit();
    this.growth = new Growth(this.world, this.renderer, this.growthHooks());
    this.input = new Input(this.canvas, this);

    this.buildHotbar();
    this.bindUI();
    this.refreshHud();

    this.loop = this.loop.bind(this);
    this.last = performance.now();
    window.__shotReady = false;
    requestAnimationFrame(this.loop);
  }

  // --- setup ---------------------------------------------------------------

  buildHotbar() {
    this.hotbarSlots = HOTBAR.map((item, index) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `<span class="key">${index + 1}</span><span class="swatch ${item.block}"></span><span class="count">0</span>`;
      this.ui.hotbar.appendChild(slot);
      return { el: slot, count: slot.querySelector('.count'), block: item.block };
    });
  }

  bindUI() {
    this.ui.play.addEventListener('click', () => this.start());
    this.ui.restart.addEventListener('click', () => this.restart());
    this.ui.pause.addEventListener('click', () => this.requestLock());
    this.ui.end.addEventListener('click', (event) => {
      if (event.target === this.ui.end) this.restart();
    });
  }

  growthHooks() {
    return {
      onBlock: (block) => {
        if ((block.id === BLOOM || block.id === LEAF) && Math.random() < 0.2) {
          this.renderer.leafBurst(
            block.x + 0.5,
            block.y + 0.5,
            block.z + 0.5,
            block.id === BLOOM ? 0xff9cc8 : 0x6cbe5e
          );
        }
        if (Math.random() < 0.035) this.audio.growPulse();
      },
      onComplete: (plant) => {
        this.audio.growDone();
        this.renderer.sparkleBurst(plant.x + 0.5, plant.y + plant.trunkHeight + 0.5, plant.z + 0.5);
        this.toast('The bloomtree is grown — climb it');
      },
    };
  }

  requestLock() {
    const result = this.canvas.requestPointerLock?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }

  onPointerLockChange(locked) {
    if (this.shotMode || this.state !== 'play') return;
    this.paused = !locked;
    this.ui.pause.classList.toggle('hidden', locked);
  }

  canControl() {
    return this.state === 'play' && !this.paused && !this.shotMode;
  }

  // --- run flow ------------------------------------------------------------

  start() {
    if (this.state === 'play') return;
    this.audio.init();
    this.audio.click();
    this.state = 'play';
    this.paused = false;
    this.ui.title.classList.add('hidden');
    this.ui.end.classList.add('hidden');
    this.ui.pause.classList.add('hidden');
    this.setHudVisible(true);
    this.last = performance.now();
    this.requestLock();
    this.toast('Break soil for seeds · press E to plant');
  }

  restart() {
    this.world = new World(this.seed);
    this.player = new Player(this.world, SPAWN);
    this.renderer.resetWorld(this.world);
    this.growth = new Growth(this.world, this.renderer, this.growthHooks());
    this.inventory = { ...START_INVENTORY };
    this.seeds = GAME.startSeeds;
    this.shards = 0;
    this.lives = GAME.lives;
    this.timeLeft = GAME.sunSeconds;
    this.elapsed = 0;
    this.slot = 0;
    this.target = null;
    this.state = 'play';
    this.paused = false;
    this.shotMode = null;
    this.shotPose = null;
    this.ui.end.classList.add('hidden');
    this.ui.title.classList.add('hidden');
    this.ui.pause.classList.add('hidden');
    this.setHudVisible(true);
    this.hudCache = {};
    this.refreshHud();
    this.last = performance.now();
    this.audio.init();
    this.audio.click();
    this.requestLock();
    this.toast('A fresh sky. Plant a seed and climb.');
  }

  finish(win, reason) {
    if (this.state === 'won' || this.state === 'lost') return;
    this.state = win ? 'won' : 'lost';
    this.paused = false;
    this.target = null;
    if (document.pointerLockElement) document.exitPointerLock();
    this.setHudVisible(false);
    this.ui.title.classList.add('hidden');
    this.ui.pause.classList.add('hidden');
    this.ui.end.classList.remove('hidden');
    this.ui.endEyebrow.textContent = win ? 'THE SKY REMEMBERS' : 'THE LIGHT RUNS OUT';
    this.ui.endTitle.textContent = win ? 'Skybloom!' : reason && reason.fall ? 'Down you go' : 'Sunset';
    this.ui.endReason.textContent = reason && reason.text ? reason.text : 'You gathered every sunshard.';
    const score = this.score();
    this.ui.endScore.textContent = score.toLocaleString('en-US');
    this.ui.endTime.textContent = formatTime(this.elapsed);
    this.ui.endShards.textContent = `${this.shards} / ${GAME.shardGoal}`;
    if (win) this.audio.win();
    else this.audio.lose();
  }

  score() {
    return (
      this.shards * 500 +
      this.lives * 250 +
      this.seeds * 15 +
      Math.floor(this.timeLeft) * 3 +
      (this.state === 'won' ? 1000 : 0)
    );
  }

  loseLife(reason = 'fall') {
    if (this.state !== 'play' || this.shotMode) return;
    this.lives -= 1;
    this.audio.fall();
    this.renderer.dust.emit(this.player.x, this.player.y, this.player.z, {
      count: 20,
      color: 0xdfe9ef,
      speed: 3.2,
      size: 0.16,
      life: 0.9,
      gravity: 2,
    });
    if (this.lives <= 0) {
      this.finish(false, { text: 'The islands let you fall three times. The sky keeps its shards.', fall: true });
      return;
    }
    this.player.reset(SPAWN);
    this.player.y += 0.2;
    this.toast(`A gust catches you — ${this.lives} ${this.lives === 1 ? 'life' : 'lives'} left`);
  }

  toast(text) {
    this.ui.toast.textContent = text;
    this.ui.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.ui.toast.classList.remove('show'), 2400);
  }

  // --- actions -------------------------------------------------------------

  pickBlock() {
    const eye = this.player.eyePosition();
    const dir = this.player.lookDirection();
    const hit = this.world.raycast(eye, dir, GAME.reach);
    if (!hit) return null;
    return hit;
  }

  addItem(key, amount) {
    this.inventory[key] = Math.min(99, (this.inventory[key] || 0) + amount);
  }

  breakBlock() {
    if (!this.canControl()) return;
    const hit = this.pickBlock();
    if (!hit) return;
    const id = this.world.getBlock(hit.x, hit.y, hit.z);
    if (id === AIR) return;

    if (id === CRYSTAL) {
      this.collectShard(hit.x, hit.y, hit.z);
      return;
    }

    this.world.setBlock(hit.x, hit.y, hit.z, AIR);
    this.renderer.burstBlock(hit.x, hit.y, hit.z, id);
    this.audio.breakBlock(id);

    if (id === GRASS || id === SOIL) {
      this.addItem('soil', 1);
      this.seeds += 1;
      this.toast('A seed falls loose — press E on soil to plant');
    } else if (id === BLOCKS[3].id) {
      this.addItem('stone', 1);
    } else if (id === BLOCKS[4].id) {
      this.addItem('wood', 1);
    } else if (id === BLOCKS[5].id) {
      this.addItem('leaf', 1);
      if (Math.random() < 0.28) this.seeds += 1;
    } else if (id === BLOOM) {
      this.addItem('bloom', 1);
      this.seeds += 2;
      this.toast('The bloom bursts into two seeds');
    } else if (id === BLOCKS[8].id) {
      this.addItem('sand', 1);
    }
  }

  overlapsPlayer(x, y, z) {
    const half = GAME.playerHalf;
    const p = this.player;
    return (
      x + 1 > p.x - half &&
      x < p.x + half &&
      z + 1 > p.z - half &&
      z < p.z + half &&
      y + 1 > p.y &&
      y < p.y + GAME.playerHeight
    );
  }

  placeBlock() {
    if (!this.canControl()) return;
    const hit = this.pickBlock();
    if (!hit) return;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (this.world.getBlock(x, y, z) !== AIR) return;
    if (this.overlapsPlayer(x, y, z)) {
      this.toast('Step back — you are standing there');
      return;
    }
    const key = HOTBAR[this.slot].block;
    const id = BLOCK_BY_KEY[key];
    if ((this.inventory[key] || 0) <= 0) {
      this.toast(`No ${key} left — break some first`);
      return;
    }
    this.world.setBlock(x, y, z, id);
    this.inventory[key] -= 1;
    this.renderer.placePuff(x + 0.5, y + 0.5, z + 0.5);
    this.audio.place();
  }

  plantSeed() {
    if (!this.canControl()) return;
    const hit = this.pickBlock();
    if (!hit) {
      this.toast('Aim at soil or grass to plant a seed');
      return;
    }
    if (this.seeds <= 0) {
      this.toast('No seeds — break soil or bloom for more');
      return;
    }
    const ground = this.world.getBlock(hit.x, hit.y, hit.z);
    if (ground !== GRASS && ground !== SOIL) {
      this.toast('Seeds only take root in soil or grass');
      return;
    }
    if (this.world.getBlock(hit.x, hit.y + 1, hit.z) !== AIR) {
      this.toast('No room above — clear a space first');
      return;
    }
    const plant = this.growth.plant(hit.x, hit.y, hit.z);
    if (!plant) {
      this.toast('Something is already growing here');
      return;
    }
    this.seeds -= 1;
    this.audio.plant();
    this.renderer.placePuff(hit.x + 0.5, hit.y + 1.1, hit.z + 0.5);
    this.toast('A bloomtree seed takes root');
  }

  selectSlot(index) {
    if (index < 0 || index >= HOTBAR.length) return;
    this.slot = index;
    this.audio.click();
    this.toast(`${HOTBAR[index].label} selected`);
  }

  collectNearbyShards() {
    const cx = this.player.x;
    const cy = this.player.y + GAME.playerHeight / 2;
    const cz = this.player.z;
    for (const shard of this.world.shards) {
      if (this.world.getBlock(shard.x, shard.y, shard.z) !== CRYSTAL) continue;
      const dx = shard.x + 0.5 - cx;
      const dy = shard.y + 0.5 - cy;
      const dz = shard.z + 0.5 - cz;
      if (dx * dx + dy * dy + dz * dz <= GAME.pickupRadius * GAME.pickupRadius) {
        this.collectShard(shard.x, shard.y, shard.z);
      }
    }
  }

  collectShard(x, y, z) {
    const shard = this.world.shards.find((s) => s.x === x && s.y === y && s.z === z);
    if (!shard) return;
    if (this.world.getBlock(x, y, z) !== CRYSTAL) return;
    this.world.setBlock(x, y, z, AIR);
    this.renderer.removeGem(shard.key);
    this.renderer.sparkleBurst(x + 0.5, y + 0.5, z + 0.5);
    this.audio.pickup();
    this.shards += 1;
    if (this.shards >= GAME.shardGoal) {
      this.finish(true, { text: 'Every sunshard is yours. The islands bloom into the night.' });
    } else {
      this.toast(`Sunshard ${this.shards} / ${GAME.shardGoal}`);
    }
  }

  setHudVisible(visible) {
    this.ui.hud.classList.toggle('hidden', !visible);
  }

  refreshHud() {
    const shardText = `${this.shards} / ${GAME.shardGoal}`;
    if (this.hudCache.shards !== shardText) {
      this.ui.shardCount.textContent = shardText;
      this.hudCache.shards = shardText;
    }
    const seedText = String(this.seeds);
    if (this.hudCache.seeds !== seedText) {
      this.ui.seedCount.textContent = seedText;
      this.hudCache.seeds = seedText;
    }
    const hearts = '♥'.repeat(Math.max(0, this.lives)) + '♡'.repeat(Math.max(0, GAME.lives - this.lives));
    if (this.hudCache.hearts !== hearts) {
      this.ui.livesRow.textContent = hearts;
      this.hudCache.hearts = hearts;
    }
    const sunText = formatTime(this.timeLeft);
    if (this.hudCache.sun !== sunText) {
      this.ui.sunTime.textContent = sunText;
      this.hudCache.sun = sunText;
    }
    this.ui.sunCard.classList.toggle('warn', this.timeLeft <= 60);
    this.hotbarSlots.forEach((slot, i) => {
      const count = this.inventory[slot.block] || 0;
      if (slot.count.textContent !== String(count)) slot.count.textContent = String(count);
      slot.el.classList.toggle('empty', count <= 0);
      slot.el.classList.toggle('selected', i === this.slot);
    });
  }

  // --- screenshots ---------------------------------------------------------

  beginShot(kind) {
    this.shotMode = kind;
    this.shotFrames = 0;
    this.paused = false;
    this.shotPose = null;
    this.setHudVisible(false);
    this.ui.title.classList.add('hidden');
    this.ui.end.classList.add('hidden');
    this.ui.pause.classList.add('hidden');
    document.body.dataset.shot = kind;
    stageShot(this, kind);
    this.refreshHud();
    window.__shotReady = false;
  }

  // --- loop ----------------------------------------------------------------

  loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.step(dt);
    requestAnimationFrame(this.loop);
  }

  step(dt) {
    if (this.state === 'play' && !this.paused && !this.shotMode) {
      this.elapsed += dt;
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.player.update(dt, this.input.movement(), this.world);
      this.growth.update(dt);
      this.collectNearbyShards();
      if (this.player.y < GAME.voidY) this.loseLife('fall');
      if (this.timeLeft <= 0) {
        this.finish(false, { text: 'The sun slipped below the clouds with shards still flying.' });
      }
      const hit = this.pickBlock();
      this.target = hit && hit.block !== CRYSTAL ? hit : null;
    } else if (this.shotMode) {
      this.growth.update(dt);
      this.target = null;
    } else {
      this.target = null;
    }

    const pose = this.shotMode && this.shotPose ? this.shotPose : this.player.pose();
    this.renderer.applyCamera(pose);
    this.renderer.syncChunks();
    this.renderer.update(dt, this.target);
    this.refreshHud();

    if (this.shotMode) {
      this.shotFrames += 1;
      if (this.shotFrames >= 42) window.__shotReady = true;
    }
  }
}

const params = new URLSearchParams(window.location.search);
const requestedSeed = Number(params.get('seed'));
const shot = params.get('shot');
const seed = Number.isFinite(requestedSeed) && requestedSeed > 0
  ? Math.floor(requestedSeed)
  : shot
    ? 7
    : 1 + Math.floor(Math.random() * 900000);

const game = new Game(seed);
window.__skybloom = game;
if (shot) game.beginShot(shot);
