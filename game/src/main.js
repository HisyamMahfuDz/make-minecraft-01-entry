// Skybloom's game loop. Everything the player does flows through here: state
// transitions, input, physics, growth, shards, lives, the sun timer and the
// screens that frame the whole thing.

import { World } from './world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { Growth } from './growth.js';
import { AudioKit } from './audio.js';
import { stageShot } from './shots.js';
import { BLOCKS, DEFS, blockId, isSolid } from './blocks.js';
import { RULES, SCORE, STARTER_BLOCKS, DEFAULT_SEED, PHYSICS, HOTBAR, PALETTE } from './config.js';
import { clamp } from './random.js';

const canvas = document.getElementById('view');

function params() {
  const search = new URLSearchParams(window.location.search);
  return {
    seed: parseInt(search.get('seed') || DEFAULT_SEED, 10) || DEFAULT_SEED,
    shot: search.get('shot') || '',
  };
}

const query = params();
const seed = query.seed;

class App {
  constructor() {
    this.seed = seed;
    this.shot = query.shot;
    this.frozen = false;
    this.shotReady = false;
    this.shotReadyFrames = 0;

    this.world = new World(seed);
    this.renderer = new Renderer(canvas, this.world);
    this.audio = new AudioKit();
    this.growth = new Growth(this.world, {
      onPlant: () => { this.audio.plant(); },
      onStage: (tree, stage, placed) => {
        this.audio.grow(stage);
        for (const p of placed) {
          const color = stage >= 4 ? 0xff9ecb : 0x8dd97a;
          this.renderer.burst(p.x + 0.5, p.y + 0.5, p.z + 0.5, color, 3, { spread: 1.1, rise: 1.4 });
        }
      },
      onGrown: (tree) => {
        this.renderer.burst(tree.x + 0.5, tree.y + tree.height + 0.7, tree.z + 0.5, 0xffffff, 10, { spread: 2.0, rise: 2.4 });
        this.toast('A bloomtree has grown — climb it');
      },
    });
    this.player = new Player(this.world);
    this.input = new Input(canvas, {
      canPlay: () => this.state === 'playing',
      onBreak: () => this.useTarget('break'),
      onPlace: () => this.useTarget('place'),
      onPlant: () => this.useTarget('plant'),
      onSelect: (index) => { this.selected = index; this.updateHud(); },
      onRestart: () => this.restart(),
      onLockChange: (locked) => {
        if (!locked && this.state === 'playing' && !this.shot) {
          this.toast('Click to look around again');
        }
      },
    });

    this.state = 'title';
    this.lives = RULES.lives;
    this.seeds = RULES.seedStart;
    this.inventory = { ...STARTER_BLOCKS };
    this.selected = 0;
    this.shardsCollected = 0;
    this.sunLeft = RULES.sunSeconds;
    this.elapsed = 0;
    this.target = null;
    this.toastTimer = 0;
    this.toastText = '';
    this.frames = 0;
    this.time = 0;
    this.hudAccumulator = 0;
    this.orbitConfig = { center: { x: 0, y: 50, z: 0 }, radius: 42, height: 14, speed: 0.05, shift: 0 };

    this.ui = {
      hud: document.getElementById('hud'),
      title: document.getElementById('title'),
      end: document.getElementById('end'),
      endKicker: document.getElementById('endKicker'),
      endTitle: document.getElementById('endTitle'),
      endSub: document.getElementById('endSub'),
      endScore: document.getElementById('endScore'),
      endTime: document.getElementById('endTime'),
      endShards: document.getElementById('endShards'),
      shardCount: document.getElementById('shardCount'),
      shardPips: document.getElementById('shardPips'),
      seedCount: document.getElementById('seedCount'),
      livesChip: document.getElementById('livesChip'),
      sunTime: document.getElementById('sunTime'),
      sunChip: document.getElementById('sunChip'),
      hotbar: document.getElementById('hotbar'),
      toast: document.getElementById('toast'),
      hint: document.getElementById('hint'),
      flash: document.getElementById('flash'),
      playButton: document.getElementById('playButton'),
      againButton: document.getElementById('againButton'),
    };

    this.buildPips();
    this.buildHotbar();
    this.updateHud();

    this.ui.playButton.addEventListener('click', () => this.begin());
    this.ui.againButton.addEventListener('click', () => this.restart());

    window.addEventListener('resize', () => this.renderer.resize());

    this.buildTestApi();
    window.__skybloom = this.testApi;

    if (this.shot) {
      stageShot(this, this.shot);
      this.frozen = true;
    }

    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  buildPips() {
    const container = this.ui.shardPips;
    container.innerHTML = '';
    for (let i = 0; i < RULES.shards; i++) {
      const span = document.createElement('span');
      span.className = 'pip';
      container.appendChild(span);
    }
  }

  buildHotbar() {
    const container = this.ui.hotbar;
    container.innerHTML = '';
    for (let i = 0; i < HOTBAR.length; i++) {
      const key = HOTBAR[i];
      const def = DEFS[blockId(key)];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.index = String(i);
      slot.innerHTML = `
        <div class="key">${i + 1}</div>
        <div class="swatch" style="background:${def.css.side};"></div>
        <div class="count" data-count>0</div>
        <div class="name" data-name>${def.name}</div>
      `;
      slot.addEventListener('click', () => { this.selected = i; this.updateHud(); });
      container.appendChild(slot);
    }
  }

  begin() {
    this.audio.ensure();
    this.resetRun();
    this.state = 'playing';
    this.showTitleScreen(false);
    this.showEndScreen(false);
    this.ui.hud.classList.remove('hide');
    this.ui.hud.classList.add('on');
    this.input.requestLock();
    this.toast('Grow the way up');
  }

  resetRun() {
    this.world.generate();
    this.renderer.rebuildAll();
    this.growth.clear();
    this.player.reset(this.world.spawn);
    this.lives = RULES.lives;
    this.seeds = RULES.seedStart;
    this.inventory = { ...STARTER_BLOCKS };
    this.selected = 0;
    this.shardsCollected = 0;
    this.sunLeft = RULES.sunSeconds;
    this.elapsed = 0;
    this.target = null;
    this.frozen = false;
    this.updateHud();
  }

  startState(stats) {
    this.state = 'playing';
    this.showTitleScreen(false);
    this.showEndScreen(false);
    this.ui.hud.classList.remove('hide');
    this.ui.hud.classList.add('on');
    this.resetRun();
    if (stats) {
      this.shardsCollected = stats.shards;
      this.lives = stats.lives;
      this.seeds = stats.seeds;
      this.sunLeft = stats.sunLeft;
      this.elapsed = RULES.sunSeconds - stats.sunLeft;
      this.markShards(stats.shards >= RULES.shards ? this.world.shards.map((s) => s.index) : this.world.shards.slice(0, stats.shards).map((s) => s.index));
    }
    this.updateHud();
  }

  showTitleScreen(show = true) {
    this.ui.title.classList.toggle('hide', !show);
    if (show) {
      this.ui.hud.classList.remove('on');
      this.ui.hud.classList.add('hide');
    }
  }

  showEndScreen(show = true) {
    this.ui.end.classList.toggle('hide', !show);
  }

  showWinScreen(stats) {
    this.state = 'won';
    this.frozen = true;
    this.showTitleScreen(false);
    this.ui.hud.classList.remove('on');
    this.ui.hud.classList.add('hide');
    this.shardsCollected = RULES.shards;
    this.lives = stats.lives;
    this.markShards(this.world.shards.map((s) => s.index));
    this.elapsed = stats.elapsed;
    this.sunLeft = RULES.sunSeconds - stats.elapsed;
    this.updateHud();
    this.renderEnd(true, stats);
    this.showEndScreen(true);
  }

  renderEnd(won, stats = {}) {
    this.ui.end.classList.toggle('lost', !won);
    this.ui.end.classList.toggle('won', won);
    if (won) {
      this.ui.endKicker.textContent = 'The sky is in bloom';
      this.ui.endTitle.textContent = 'Skybloom in full';
      this.ui.endSub.textContent = 'Every sunshard gathered before the sun set.';
    } else {
      this.ui.endKicker.textContent = 'The sky went dark';
      this.ui.endTitle.textContent = 'The garden wilts';
      this.ui.endSub.textContent = stats.reason || 'You ran out of lives or sunlight.';
    }
    this.ui.endScore.textContent = this.score().toLocaleString('en-US');
    const minutes = Math.floor(this.elapsed / 60);
    const seconds = Math.floor(this.elapsed % 60).toString().padStart(2, '0');
    this.ui.endTime.textContent = `${minutes}:${seconds}`;
    this.ui.endShards.textContent = `${this.shardsCollected}/${RULES.shards}`;
  }

  markShards(indices) {
    const set = new Set(indices);
    for (const shard of this.world.shards) {
      shard.taken = set.has(shard.index);
    }
    this.shardsCollected = this.world.shards.filter((s) => s.taken).length;
    this.renderer.syncShards();
  }

  syncStats(stats) {
    this.shardsCollected = stats.shards;
    this.lives = stats.lives;
    this.seeds = stats.seeds;
    this.sunLeft = stats.sunLeft;
    this.elapsed = RULES.sunSeconds - stats.sunLeft;
    this.markShards(stats.shards >= RULES.shards ? this.world.shards.map((s) => s.index) : this.world.shards.slice(0, stats.shards).map((s) => s.index));
    this.updateHud();
  }

  score() {
    const remaining = Math.max(0, this.sunLeft);
    return this.shardsCollected * SCORE.shard + this.lives * SCORE.life + Math.floor(remaining) * SCORE.second;
  }

  step(dt) {
    if (this.state !== 'playing' || this.frozen) return;
    dt = Math.min(dt, 0.05);

    const fell = this.player.update(dt, this.input);
    if (fell) this.loseLife();

    this.growth.update(dt);

    this.elapsed += dt;
    this.sunLeft = Math.max(0, RULES.sunSeconds - this.elapsed);
    if (this.sunLeft <= 0) {
      this.lose('The sun set before the last shard was gathered.');
      return;
    }

    this.collectShards();
    this.target = this.aim();

    this.hudAccumulator += dt;
    if (this.hudAccumulator >= 0.12) {
      this.hudAccumulator = 0;
      this.updateHud();
    }
  }

  loop(timeMs) {
    const now = timeMs;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frames++;

    if (this.state === 'playing' && !this.frozen) {
      const look = this.input.takeLook();
      this.player.yaw -= look.x;
      this.player.pitch = clamp(this.player.pitch - look.y, -1.45, 1.45);
      this.step(dt);
    } else if (this.state !== 'playing') {
      this.input.clearLook();
    }

    this.renderer.update(dt, this.time || (this.time = 0));
    this.time = (this.time || 0) + dt;

    if (this.state === 'title' || this.state === 'won' || this.state === 'lost') {
      const cfg = this.orbitConfig;
      this.renderer.orbit(this.time, cfg.center, cfg.radius, cfg.height, cfg.speed, cfg.shift || 0);
    } else {
      this.renderer.follow(this.player);
    }

    this.renderer.setHighlight(this.target);
    this.renderer.render();

    this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.toastTimer <= 0) this.ui.toast.classList.remove('on');

    if (this.shot && !this.shotReady && this.frames >= 6) {
      this.shotReady = true;
      window.__shotReady = true;
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  aim() {
    if (this.state !== 'playing') return null;
    const eye = this.player.eye;
    const dir = this.player.forwardVector();
    return this.world.raycast(eye, dir, PHYSICS.reach);
  }

  useTarget(action) {
    if (this.state !== 'playing' || this.frozen) return;
    const hit = this.aim();
    if (!hit) {
      if (action === 'plant') this.toast('Aim at soil or grass');
      return;
    }
    if (action === 'break') this.breakAt(hit.x, hit.y, hit.z);
    else if (action === 'place') this.placeAt(hit.x + hit.nx, hit.y + hit.ny, hit.z + hit.nz);
    else if (action === 'plant') this.plantAt(hit.x, hit.y, hit.z);
  }

  breakAt(x, y, z) {
    const id = this.world.get(x, y, z);
    if (!id) return false;
    const def = DEFS[id];
    if (!def) return false;
    this.world.set(x, y, z, BLOCKS.air);
    this.audio.breakBlock(def.key === 'grass' || def.key === 'soil' || def.key === 'sand');
    this.renderer.burst(x + 0.5, y + 0.5, z + 0.5, def.top, 11, { spread: 1.9, rise: 1.8 });

    const key = def.key;
    if (key === 'grass' || key === 'soil') {
      this.inventory[key] = (this.inventory[key] || 0) + 1;
      if (Math.random() < 0.42) { this.seeds++; this.toast('Found a seed'); }
    } else if (key === 'stone') {
      this.inventory.stone = (this.inventory.stone || 0) + 1;
    } else if (key === 'wood') {
      this.inventory.wood = (this.inventory.wood || 0) + 1;
    } else if (key === 'leaf') {
      this.inventory.leaf = (this.inventory.leaf || 0) + 1;
    } else if (key === 'sand') {
      this.inventory.sand = (this.inventory.sand || 0) + 1;
    } else if (key === 'bloom') {
      const amount = this.growth.harvestBloom(x, y, z);
      this.seeds += amount;
      this.toast(`Harvested ${amount} seed${amount > 1 ? 's' : ''}`);
    } else if (key === 'seed') {
      this.seeds++;
    } else if (key === 'crystal') {
      this.toast('Crystal dust sparkles');
    }
    this.updateHud();
    return true;
  }

  placeAt(x, y, z, keyOverride) {
    const key = keyOverride || HOTBAR[this.selected];
    const id = blockId(key);
    if (!id) return false;
    if (this.inventory[key] <= 0) {
      this.toast(`No ${key} left`);
      return false;
    }
    if (this.world.get(x, y, z) !== BLOCKS.air) return false;
    if (this.world.blocksPlayer(x, y, z, this.player.pos)) return false;
    if (this.world.set(x, y, z, id)) {
      this.inventory[key]--;
      this.audio.place();
      this.renderer.burst(x + 0.5, y + 0.5, z + 0.5, DEFS[id].top, 4, { spread: 0.7, rise: 0.6, gravity: 6 });
      this.updateHud();
      return true;
    }
    return false;
  }

  plantAt(x, y, z) {
    if (this.seeds <= 0) {
      this.toast('No seeds left — mine soil or grass');
      return false;
    }
    if (!this.world.isPlantableAt(x, y, z)) {
      this.toast('Plant on soil or grass');
      return false;
    }
    const tree = this.growth.plantAt(x, y, z);
    if (!tree) return false;
    this.seeds--;
    this.audio.plant();
    this.toast('Seedling planted — give it sunlight');
    this.updateHud();
    return true;
  }

  collectShards() {
    for (const shard of this.world.shards) {
      if (shard.taken) continue;
      const dx = this.player.pos.x - shard.x;
      const dy = (this.player.pos.y + 0.9) - shard.y;
      const dz = this.player.pos.z - shard.z;
      if (dx * dx + dy * dy + dz * dz < 1.45 * 1.45) {
        shard.taken = true;
        this.shardsCollected++;
        this.audio.shard();
        this.renderer.burst(shard.x, shard.y, shard.z, PALETTE.shard, 16, { spread: 2.4, rise: 2.8 });
        this.toast(`Sunshard ${this.shardsCollected}/12`);
        this.renderer.syncShards();
        if (this.shardsCollected >= RULES.shards) {
          this.win();
          return;
        }
      }
    }
  }

  loseLife() {
    if (this.state !== 'playing') return;
    this.lives = Math.max(0, this.lives - 1);
    this.ui.flash.classList.add('on');
    setTimeout(() => this.ui.flash.classList.remove('on'), 220);
    this.audio.fall();
    if (this.lives <= 0) {
      this.lose('You fell too many times.');
    } else {
      this.player.reset(this.world.spawn);
      this.toast(`You fell — ${this.lives} life${this.lives > 1 ? 's' : ''} left`);
    }
    this.updateHud();
  }

  win() {
    this.state = 'won';
    this.frozen = true;
    this.audio.win();
    this.showEndScreen(true);
    this.renderEnd(true);
    this.ui.hud.classList.remove('on');
    this.ui.hud.classList.add('hide');
    document.exitPointerLock?.();
  }

  lose(reason) {
    this.state = 'lost';
    this.frozen = true;
    this.audio.lose();
    this.renderEnd(false, { reason });
    this.showEndScreen(true);
    this.ui.hud.classList.remove('on');
    this.ui.hud.classList.add('hide');
    document.exitPointerLock?.();
  }

  restart() {
    if (this.state === 'title') {
      this.begin();
      return;
    }
    this.resetRun();
    this.state = 'playing';
    this.showTitleScreen(false);
    this.showEndScreen(false);
    this.ui.hud.classList.remove('hide');
    this.ui.hud.classList.add('on');
    this.input.requestLock();
    this.toast('A fresh garden grows');
  }

  teleport(x, y, z) {
    this.player.pos = { x, y, z };
    this.player.vel = { x: 0, y: 0, z: 0 };
  }

  toast(text) {
    this.toastText = text;
    this.ui.toast.textContent = text;
    this.ui.toast.classList.add('on');
    this.toastTimer = 2.4;
  }

  clearToast() {
    this.toastTimer = 0;
    this.ui.toast.classList.remove('on');
  }

  updateHud() {
    this.ui.shardCount.textContent = this.shardsCollected;
    const pips = this.ui.shardPips.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('on', i < this.shardsCollected);
    }
    this.ui.seedCount.textContent = this.seeds;

    const hearts = [];
    for (let i = 0; i < RULES.lives; i++) {
      hearts.push(`<span class="heart${i < this.lives ? '' : ' lost'}">♥</span>`);
    }
    this.ui.livesChip.innerHTML = hearts.join(' ');

    const minutes = Math.floor(this.sunLeft / 60);
    const seconds = Math.floor(this.sunLeft % 60).toString().padStart(2, '0');
    this.ui.sunTime.textContent = `${minutes}:${seconds}`;
    this.ui.sunChip.classList.toggle('low', this.sunLeft < 60);

    const slots = this.ui.hotbar.querySelectorAll('.slot');
    slots.forEach((slot, index) => {
      const key = HOTBAR[index];
      const count = this.inventory[key] || 0;
      slot.classList.toggle('active', index === this.selected);
      slot.classList.toggle('empty', count <= 0);
      const countEl = slot.querySelector('[data-count]');
      if (countEl) countEl.textContent = count;
    });
  }

  buildTestApi() {
    const self = this;
    this.testApi = {
      app: self,
      state: () => self.state,
      shards: () => self.shardsCollected,
      lives: () => self.lives,
      seeds: () => self.seeds,
      sunLeft: () => self.sunLeft,
      elapsed: () => self.elapsed,
      inventory: () => ({ ...self.inventory }),
      position: () => ({ ...self.player.pos }),
      score: () => self.score(),
      breakAt: (x, y, z) => self.breakAt(x, y, z),
      placeAt: (x, y, z, key) => self.placeAt(x, y, z, key),
      plantAt: (x, y, z) => self.plantAt(x, y, z),
      step: (dt) => self.step(dt || 0.05),
      restart: () => self.restart(),
      teleport: (x, y, z) => self.teleport(x, y, z),
      collectShard: (index) => {
        const shard = self.world.shards[index];
        if (!shard || shard.taken) return false;
        shard.taken = true;
        self.shardsCollected++;
        self.renderer.syncShards();
        self.updateHud();
        return true;
      },
      collectAll: () => {
        for (const shard of self.world.shards) {
          if (!shard.taken) {
            shard.taken = true;
            self.shardsCollected++;
          }
        }
        self.renderer.syncShards();
        self.updateHud();
      },
      setInput: (values) => { Object.assign(self.input, values); },
      ground: (x, z) => self.world.topSolid(Math.floor(x), Math.floor(z)),
      world: self.world,
      player: self.player,
      growth: self.growth,
      renderer: self.renderer,
      input: self.input,
    };
  }
}

const app = new App();
window.__skybloom = app.testApi;
export default app;
