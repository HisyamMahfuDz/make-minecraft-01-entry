// Skybloom's conductor: one run from title to win or sunset, wiring the seeded world, the walker,
// the growing seeds, the scene, the HUD and the procedural sounds together.

import { AIR, BLOCKS, BLOOM, CRYSTAL, DIRT, GRASS, HOTBAR, LEAVES, SAND, STONE, WOOD } from './blocks.js';
import { BEST_KEY, GAME, START_BLOCKS, START_SEEDS } from './config.js';
import { Growth } from './growth.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { SkyView } from './render.js';
import { Sfx } from './audio.js';
import { World } from './world.js';
import { stageShot } from './shots.js';
import { makeRng } from './random.js';

const canvas = document.getElementById('game');
const dom = {
  title: document.getElementById('title-screen'),
  play: document.getElementById('play-button'),
  hud: document.getElementById('hud'),
  crosshair: document.getElementById('crosshair'),
  hint: document.getElementById('hint'),
  toast: document.getElementById('toast'),
  shardCount: document.getElementById('shard-count'),
  seedCount: document.getElementById('seed-count'),
  timer: document.getElementById('timer'),
  timerStat: document.getElementById('timer-stat'),
  lives: document.getElementById('lives'),
  hotbar: document.getElementById('hotbar'),
  end: document.getElementById('end-screen'),
  endKicker: document.getElementById('end-kicker'),
  endTitle: document.getElementById('end-title'),
  endCopy: document.getElementById('end-copy'),
  endStats: document.getElementById('end-stats'),
  restart: document.getElementById('restart-button'),
  pause: document.getElementById('pause-screen'),
  resume: document.getElementById('resume-button'),
  best: document.getElementById('best-score'),
};

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function readBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* a private window simply forgets the best score */
  }
}

class Game {
  constructor(seed, shotMode = false) {
    this.seed = seed;
    this.shotMode = shotMode;
    this.shotFrames = 0;
    this.world = new World(seed);
    this.growth = new Growth();
    this.player = new Player(this.world);
    this.view = new SkyView(canvas, this.world);
    this.sfx = new Sfx();
    this.best = readBest();
    this.clock = 0;
    this.titleAngle = 2.2;
    this.target = null;
    this.lastBreak = -99;
    this.lastPlace = -99;
    this.messageTimer = 0;
    this.wasLocked = false;
    this.rng = makeRng((seed * 31 + 7) >>> 0);
    this.buildHotbar();
    this.reset(seed);
    this.input = new Input(canvas, {
      plant: () => this.tryPlant(),
      breakBlock: () => this.tryBreak(),
      placeBlock: () => this.tryPlace(),
      slot: (index) => { this.slot = index; this.refreshHud(); },
      cycleSlot: (dir) => { this.slot = (this.slot + dir + HOTBAR.length) % HOTBAR.length; this.refreshHud(); },
      restart: () => this.restart(),
      enter: () => this.enterPressed(),
      lockChange: (locked) => this.onLockChange(locked),
    });
    this.bindUi();
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
  }

  // ---------------------------------------------------------------- setup

  buildHotbar() {
    this.slotEls = [];
    dom.hotbar.innerHTML = '';
    HOTBAR.forEach((id, i) => {
      const block = BLOCKS[id];
      const el = document.createElement('div');
      el.className = 'slot';
      el.innerHTML = `<span class="key">${i + 1}</span><div class="swatch" style="background:${block.color}"></div><span class="name">${block.name}</span><span class="count">0</span>`;
      dom.hotbar.appendChild(el);
      this.slotEls.push(el);
    });
    this.livesEls = [];
    dom.lives.innerHTML = '';
    for (let i = 0; i < GAME.lives; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'life';
      dom.lives.appendChild(dot);
      this.livesEls.push(dot);
    }
  }

  bindUi() {
    dom.play.addEventListener('click', (event) => {
      event.stopPropagation();
      this.start();
    });
    dom.restart.addEventListener('click', () => this.restart());
    dom.resume.addEventListener('click', () => this.resume());
    canvas.addEventListener('mousedown', () => {
      if (this.state === 'paused') this.resume();
    });
  }

  spawnYaw() {
    return -1.02;
  }

  reset(seed) {
    this.seed = seed;
    this.world.generate(seed);
    this.view.setWorld(this.world);
    this.player.reset(this.world.spawn, this.spawnYaw());
    this.growth.reset(seed);
    this.rng = makeRng((seed * 31 + 7) >>> 0);
    this.inventory = { ...START_BLOCKS };
    this.seeds = START_SEEDS;
    this.lives = GAME.lives;
    this.shards = 0;
    this.timeLeft = GAME.sunSeconds;
    this.slot = 0;
    this.state = 'title';
    this.target = null;
    this.clock = 0;
    this.titleAngle = 2.2;
    this.lastBreak = -99;
    this.lastPlace = -99;
    if (this.input) this.input.clear();
    this.view.setHighlight(null);
    this.view.follow(this.player);
    this.updateTitleCamera(0);
    this.showScreens();
    this.refreshHud();
    this.toast('', 0);
  }

  // ---------------------------------------------------------------- run flow

  start() {
    if (this.state === 'won' || this.state === 'lost') this.reset(this.seed);
    this.state = 'play';
    this.sfx.ensure();
    this.showScreens();
    this.refreshHud();
    if (!this.shotMode) this.input.requestLock();
    this.toast('Gather 12 sunshards. E plants a seed on grass or soil.', 4.5);
  }

  restart() {
    if (this.shotMode) return;
    this.reset(this.seed);
    this.start();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'play';
    this.showScreens();
    this.input.requestLock();
  }

  pause() {
    if (this.state !== 'play' || this.shotMode) return;
    this.state = 'paused';
    this.input.clear();
    this.showScreens();
  }

  enterPressed() {
    if (this.state === 'title') this.start();
    else if (this.state === 'won' || this.state === 'lost') this.restart();
    else if (this.state === 'paused') this.resume();
  }

  onLockChange(locked) {
    if (this.shotMode) return;
    if (locked) {
      this.wasLocked = true;
      if (this.state === 'paused') {
        this.state = 'play';
        this.showScreens();
      }
    } else if (this.wasLocked && this.state === 'play') {
      this.pause();
    }
  }

  showScreens() {
    dom.title.classList.toggle('hidden', this.state !== 'title');
    dom.hud.classList.toggle('hidden', this.state === 'title');
    dom.end.classList.toggle('hidden', !(this.state === 'won' || this.state === 'lost'));
    dom.pause.classList.toggle('hidden', this.state !== 'paused');
    const playing = this.state === 'play';
    dom.crosshair.classList.toggle('hidden', !playing);
    dom.hint.classList.toggle('hidden', !playing);
  }

  // ---------------------------------------------------------------- per-frame play

  frame(now) {
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = this.shotMode ? 0 : Math.min(0.05, Math.max(0, raw || 0.016));
    if (!this.shotMode) {
      this.clock += dt;
      if (this.state === 'play') this.step(dt);
      if (this.state === 'title') this.updateTitleCamera(dt);
      this.target = this.state === 'play' ? this.computeTarget() : null;
      if (this.state === 'play' || this.state === 'paused' || this.state === 'won' || this.state === 'lost') this.view.follow(this.player);
      if (this.messageTimer > 0) {
        this.messageTimer -= dt;
        if (this.messageTimer <= 0) dom.toast.classList.remove('show');
      }
    }
    this.view.setHighlight(this.target);
    this.view.update(dt, this);
    if (this.shotMode) {
      this.shotFrames += 1;
      if (this.shotFrames >= 3) window.__shotReady = true;
    }
    requestAnimationFrame((next) => this.frame(next));
  }

  step(dt) {
    const look = this.input.takeLook();
    const move = this.input.move();
    this.player.update(dt, { ...move, lookX: look.x, lookY: look.y });
    this.growth.update(dt, this.world, {
      onStage: (plant) => {
        this.view.burst([[plant.x + 0.5, plant.y + 1.4, plant.z + 0.5]], 'leaves', '#7fdc8f', 3);
      },
      onMature: (plant, tree) => {
        if (!this.shotMode) this.sfx.play('grow');
        const points = tree.placed.slice(0, 8).map(([x, y, z]) => [x + 0.5, y + 0.5, z + 0.5]);
        this.view.burst(points, 'leaves', '#7fdc8f', 5);
        this.toast('A bloomtree has grown — climb it, or break its blooms for seeds.', 4);
      },
    });
    this.checkCrystals();
    this.timeLeft -= dt;
    this.updateTimer();
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish(false, 'sun');
      return;
    }
    if (this.player.position.y < GAME.voidY) this.fall();
  }

  updateTitleCamera(dt) {
    if (this.shotMode) return;
    this.titleAngle += dt * 0.032;
    const a = this.titleAngle;
    const pos = [37 + Math.cos(a) * 47, 40 + Math.sin(a * 0.7) * 2.4, 44 + Math.sin(a) * 47];
    this.view.poseCamera(pos, [38, 32, 37]);
  }

  computeTarget() {
    return this.world.raycast(this.player.eye(), this.player.look(), GAME.reach);
  }

  // ---------------------------------------------------------------- actions

  tryBreak() {
    if (this.state !== 'play' || this.clock - this.lastBreak < GAME.breakCooldown) return;
    const target = this.computeTarget();
    if (!target) return;
    this.lastBreak = this.clock;
    if (target.block === CRYSTAL) {
      const crystal = this.world.crystals.find((c) => !c.taken && c.x === target.x && c.y === target.y && c.z === target.z);
      if (crystal) {
        this.takeCrystal(crystal);
        return;
      }
    }
    this.world.set(target.x, target.y, target.z, AIR);
    this.sfx.play('break');
    this.view.burst([[target.x + 0.5, target.y + 0.5, target.z + 0.5]], 'debris', BLOCKS[target.block].color, 12);

    let seeds = 0;
    switch (target.block) {
      case GRASS:
        this.addBlock(DIRT, 1);
        if (this.rng() < 0.34) seeds = 1;
        break;
      case DIRT:
        this.addBlock(DIRT, 1);
        if (this.rng() < 0.18) seeds = 1;
        break;
      case STONE:
        this.addBlock(STONE, 1);
        break;
      case SAND:
        this.addBlock(SAND, 1);
        break;
      case WOOD:
        this.addBlock(WOOD, 1);
        break;
      case LEAVES:
        if (this.rng() < 0.4) this.addBlock(LEAVES, 1);
        break;
      case BLOOM:
        seeds = 2;
        break;
      default:
        break;
    }
    if (seeds > 0) {
      this.addSeeds(seeds);
      this.toast(seeds === 1 ? 'A seed! E plants it on grass or soil.' : 'Two seeds from the bloom!', 2.2);
      this.sfx.play('seed');
    }
    this.refreshHud();
  }

  tryPlace() {
    if (this.state !== 'play' || this.clock - this.lastPlace < GAME.placeCooldown) return;
    const target = this.computeTarget();
    if (!target) return;
    const x = target.x + target.nx;
    const y = target.y + target.ny;
    const z = target.z + target.nz;
    if (!this.world.inside(x, y, z)) return;
    if (this.world.get(x, y, z) !== AIR) return;
    if (this.blockOverlapsPlayer(x, y, z)) {
      this.toast('No room for that block here.', 1.6);
      return;
    }
    const block = HOTBAR[this.slot];
    if ((this.inventory[block] ?? 0) <= 0) {
      this.toast(`No ${BLOCKS[block].name} left — break some with the left button.`, 2.2);
      return;
    }
    this.world.set(x, y, z, block);
    this.inventory[block] -= 1;
    this.lastPlace = this.clock;
    this.sfx.play('place');
    this.view.burst([[x + 0.5, y + 0.62, z + 0.5]], 'debris', BLOCKS[block].color, 5);
    this.refreshHud();
  }

  blockOverlapsPlayer(x, y, z) {
    const p = this.player.position;
    const half = 0.32;
    return x + 1 > p.x - half && x < p.x + half && y + 1 > p.y && y < p.y + 1.8 && z + 1 > p.z - half && z < p.z + half;
  }

  tryPlant() {
    if (this.state !== 'play') return;
    if (this.seeds <= 0) {
      this.toast('Out of seeds. Break grass, soil or a pink bloom to find more.', 2.6);
      return;
    }
    const target = this.computeTarget();
    let sx;
    let sy;
    let sz;
    if (target && (target.block === GRASS || target.block === DIRT)) {
      sx = target.x;
      sy = target.y;
      sz = target.z;
    } else {
      const fx = Math.floor(this.player.position.x);
      const fy = Math.floor(this.player.position.y - 0.06);
      const fz = Math.floor(this.player.position.z);
      const below = this.world.get(fx, fy, fz);
      if (below !== GRASS && below !== DIRT) {
        this.toast('Aim at grass or soil, or stand on it, to plant.', 2.2);
        return;
      }
      sx = fx;
      sy = fy;
      sz = fz;
    }
    if (this.world.get(sx, sy + 1, sz) !== AIR) {
      this.toast('There is no open sky above that soil.', 2.2);
      return;
    }
    if (this.growth.plants.some((p) => !p.mature && p.x === sx && p.y === sy && p.z === sz)) {
      this.toast('Something is already growing here.', 1.8);
      return;
    }
    this.growth.plant(sx, sy, sz);
    this.seeds -= 1;
    this.sfx.play('plant');
    this.view.burst([[sx + 0.5, sy + 1.2, sz + 0.5]], 'leaves', '#7fdc8f', 6);
    this.toast('A seed is planted. It will grow on its own.', 2.8);
    this.refreshHud();
  }

  addBlock(id, n) {
    this.inventory[id] = (this.inventory[id] ?? 0) + n;
  }

  addSeeds(n) {
    this.seeds += n;
  }

  // ---------------------------------------------------------------- sunshards, falls, endings

  checkCrystals() {
    const px = this.player.position.x;
    const py = this.player.position.y + 0.9;
    const pz = this.player.position.z;
    for (const crystal of this.world.crystals) {
      if (crystal.taken) continue;
      const dx = crystal.x + 0.5 - px;
      const dy = crystal.y + 0.5 - py;
      const dz = crystal.z + 0.5 - pz;
      if (dx * dx + dy * dy + dz * dz <= GAME.clickPickup * GAME.clickPickup) {
        this.takeCrystal(crystal);
        if (this.state !== 'play') return;
      }
    }
  }

  takeCrystal(crystal) {
    if (crystal.taken) return;
    crystal.taken = true;
    this.world.set(crystal.x, crystal.y, crystal.z, AIR);
    this.shards += 1;
    this.sfx.play('pickup');
    this.view.burst([[crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5]], 'sparkle', '#8ff2ff', 20);
    this.toast(`Sunshard ${this.shards}/${GAME.shardGoal}`, 2.4);
    this.refreshHud();
    if (this.shards >= GAME.shardGoal) this.finish(true, 'shards');
  }

  fall() {
    this.lives -= 1;
    this.sfx.play('fall');
    if (this.lives <= 0) {
      this.lives = 0;
      this.refreshHud();
      this.finish(false, 'fall');
      return;
    }
    this.player.reset(this.world.spawn, this.spawnYaw());
    this.view.follow(this.player);
    this.toast(`You fell into the clouds. ${this.lives} ${this.lives === 1 ? 'life' : 'lives'} left.`, 3.6);
    this.refreshHud();
  }

  computeScore(won) {
    const timeBonus = won ? Math.max(0, Math.round(this.timeLeft)) * 6 : 0;
    return Math.round(this.shards * 220 + this.lives * 260 + timeBonus);
  }

  finish(won, reason) {
    if (this.state !== 'play') return;
    this.state = won ? 'won' : 'lost';
    if (!this.shotMode) {
      this.input.releaseLock();
      this.sfx.play(won ? 'win' : 'lose');
    }
    const used = Math.max(0, GAME.sunSeconds - this.timeLeft);
    const score = this.computeScore(won);
    if (score > this.best) {
      this.best = score;
      writeBest(score);
    }
    dom.endKicker.textContent = won ? 'THE SKY BLOOMS' : reason === 'sun' ? 'THE SUN HAS SET' : 'LOST TO THE CLOUDS';
    dom.endTitle.textContent = won ? 'Skybloom!' : 'The sky keeps you';
    dom.endTitle.className = won ? 'win' : 'lose';
    dom.endCopy.textContent = won
      ? 'All twelve sunshards sing in your pouch. The islands are in bloom, and the highest sky is finally yours to stand on.'
      : reason === 'sun'
        ? 'The last light slips under the clouds. The sunshards are still out there, waiting for a faster climb.'
        : 'Three falls and the clouds have you. The bloomtrees will grow again, and so will you.';
    dom.endStats.innerHTML = [
      ['Sunshards', `${this.shards}/12`],
      ['Time', formatTime(used)],
      ['Lives', `${this.lives}`],
      ['Score', score.toLocaleString('en-US')],
    ].map(([k, v]) => `<div class="stat-card"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
    this.showScreens();
    this.refreshHud();
    dom.best.textContent = `seed ${this.seed} · best ${this.best}`;
  }

  // ---------------------------------------------------------------- HUD

  refreshHud() {
    dom.shardCount.textContent = `${this.shards}/${GAME.shardGoal}`;
    dom.seedCount.textContent = String(this.seeds);
    dom.timer.textContent = formatTime(this.timeLeft);
    dom.timerStat.classList.toggle('urgent', this.state === 'play' && this.timeLeft <= 60);
    this.livesEls.forEach((el, i) => el.classList.toggle('lost', i >= this.lives));
    this.slotEls.forEach((el, i) => {
      const count = this.inventory[HOTBAR[i]] ?? 0;
      el.classList.toggle('selected', i === this.slot);
      el.classList.toggle('empty', count === 0);
      el.querySelector('.count').textContent = String(count);
    });
    dom.best.textContent = `seed ${this.seed} · best ${this.best}`;
  }

  updateTimer() {
    dom.timer.textContent = formatTime(this.timeLeft);
    dom.timerStat.classList.toggle('urgent', this.timeLeft <= 60);
  }

  toast(text, seconds = 3) {
    if (!text) {
      dom.toast.classList.remove('show');
      this.messageTimer = 0;
      return;
    }
    dom.toast.textContent = text;
    dom.toast.classList.add('show');
    this.messageTimer = seconds;
  }

  // ---------------------------------------------------------------- staged screenshots

  afterStage() {
    this.view.rebuildDirty();
    this.view.updateSaplings(this.growth, 0);
    this.view.updateParticles(0.016);
    this.view.setHighlight(this.target);
    this.refreshHud();
    this.showScreens();
    this.view.renderer.render(this.view.scene, this.view.camera);
  }
}

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : Math.floor(Math.random() * 900000) + 1000;
const shotName = params.get('shot');
window.__shotReady = false;
const game = new Game(seed, Boolean(shotName));
if (shotName) stageShot(shotName, game);
