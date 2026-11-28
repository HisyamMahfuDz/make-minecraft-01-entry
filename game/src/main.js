// Skybloom's conductor: it builds the run, owns the clock, turns input into
// breaking, placing and planting, counts sunshards and lives, and drives the
// title, win and lose screens. Everything else reports to this file.

import { CONFIG } from './config.js';
import { AIR, GRASS, SOIL, BLOOM, HOTBAR, blockDef } from './blocks.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { Growth } from './growth.js';
import { AudioEngine } from './audio.js';
import { readShotParams, stageShot } from './shots.js';

const formatTime = (seconds) => {
  const clamped = Math.max(0, Math.floor(seconds));
  return `${Math.floor(clamped / 60)}:${String(clamped % 60).padStart(2, '0')}`;
};

class Skybloom {
  constructor() {
    this.canvas = document.getElementById('view');
    this.el = {
      canvas: this.canvas,
      hud: document.getElementById('hud'),
      title: document.getElementById('title'),
      end: document.getElementById('end'),
      crosshair: document.getElementById('crosshair'),
      hotbar: document.getElementById('hotbar'),
      toast: document.getElementById('toast'),
      hint: document.getElementById('hint'),
      shardCount: document.getElementById('shard-count'),
      seedCount: document.getElementById('seed-count'),
      lives: document.getElementById('lives'),
      timer: document.getElementById('timer'),
      sunBadge: document.getElementById('sun-badge'),
      endEyebrow: document.getElementById('end-eyebrow'),
      endTitle: document.getElementById('end-title'),
      endText: document.getElementById('end-text'),
      endScore: document.getElementById('end-score'),
      endTime: document.getElementById('end-time'),
      endShards: document.getElementById('end-shards'),
      play: document.getElementById('play'),
      again: document.getElementById('again'),
    };

    this.renderer = new Renderer(this.canvas);
    this.audio = new AudioEngine();
    this.input = new Input(this.canvas, {
      onBreak: () => this.breakTarget(),
      onPlace: () => this.placeTarget(),
      onPlant: () => this.plantTarget(),
      onRestart: () => this.restart(),
      onMute: () => this.toggleMute(),
      onLook: (dx, dy) => this.player?.turn(dx, dy),
      onHotbar: (index) => this.selectSlot(index),
      onLockChange: (locked) => this.handleLock(locked),
    });

    this.state = 'title';
    this.shotMode = false;
    this.testMode = false;
    this.stagedView = null;
    this.clock = 0;
    this.selected = 0;
    this.target = null;
    this.lastFrame = performance.now();
    this.titleAngle = 0.4;
    this.titleHeight = 41;
    this.toastTimer = null;
    this.hudCache = {};
    this.needsResize = true;

    this.buildLives();
    this.buildHotbar();
    this.bindUi();

    const urlSeed = Number(new URLSearchParams(window.location.search).get('seed'));
    this.seed = Number.isFinite(urlSeed) && urlSeed !== 0 ? urlSeed : CONFIG.defaultSeed;
    this.startRun(this.seed);
    this.showTitle();

    const shot = readShotParams();
    if (shot) {
      this.shotMode = true;
      stageShot(this, shot.name, shot.seed);
      this.armShotReady();
    }

    window.addEventListener('resize', () => {
      this.needsResize = true;
    });
    document.addEventListener('visibilitychange', () => {
      this.lastFrame = performance.now();
    });

    // The transcript check and the mechanic tests drive the game through this.
    window.__skybloom = this;
    window.__shotReady = Boolean(window.__shotReady);
    requestAnimationFrame((now) => this.frame(now));
  }

  // ---------------------------------------------------------------- run setup

  startRun(seed) {
    this.seed = seed >>> 0;
    this.world = new World(this.seed);
    this.player = new Player(this.world);
    this.player.spawnAt(this.world.spawn);
    this.player.yaw = 1.14;
    this.player.pitch = -0.04;

    this.growth = new Growth(this.world, {
      onPlant: (tree) => {
        this.renderer.burstAt(tree.x, tree.y + 1, tree.z, {
          color: 0xa8e27a,
          count: 8,
          speed: 1.3,
          up: 1.8,
          life: 0.8,
        });
      },
      onGrowBlock: (spot) => {
        if (Math.random() < 0.4) {
          this.renderer.burstAt(spot.x, spot.y, spot.z, {
            color: spot.id === BLOOM ? 0xffb7d8 : 0x8bdd7a,
            count: 2,
            speed: 1.1,
            up: 1.4,
            life: 0.7,
            spread: 0.5,
          });
        }
      },
      onChime: (tree) => {
        if (!this.shotMode) this.audio.play('grow', { pitch: tree.height });
      },
      onMature: (tree) => {
        if (this.shotMode) return;
        this.audio.play('grow', { pitch: tree.height + 4 });
        this.renderer.burstAt(tree.x, tree.y + tree.height, tree.z, {
          color: 0xffc2dd,
          count: 16,
          speed: 2.2,
          up: 2.4,
          life: 1.1,
          spread: 1.2,
        });
        this.toast('Your bloomtree has flowered — climb it.');
      },
    });

    this.renderer.setWorld(this.world);
    this.renderer.held.visible = false;
    this.inventory = {
      shards: 0,
      seeds: CONFIG.startSeeds,
      lives: CONFIG.lives,
      time: CONFIG.sunTime,
    };
    this.selected = 0;
    this.target = null;
    this.stagedView = null;
    this.clock = 0;
    this.selectSlot(0, true);
    this.updateHud(true);
    this.el.end.classList.add('hidden');
  }

  beginPlay() {
    this.state = 'playing';
    this.el.title.classList.add('hidden');
    this.el.end.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
    this.el.crosshair.classList.remove('hidden');
    this.renderer.held.visible = !this.shotMode;
    this.input.enabled = true;
    this.updateHud(true);
    if (!this.shotMode && !this.testMode) {
      this.audio.ensure();
      this.toast('Break turf for seeds · E plants · push into a bough to climb', 3600);
    }
  }

  showTitle() {
    this.state = 'title';
    this.el.hud.classList.add('hidden');
    this.el.crosshair.classList.add('hidden');
    this.el.title.classList.remove('hidden');
    this.el.end.classList.add('hidden');
    this.renderer.held.visible = false;
    this.input.enabled = true;
    this.input.releaseLock();
  }

  restart() {
    if (this.state === 'title' && !this.shotMode) {
      this.beginPlay();
      return;
    }
    this.startRun(this.seed);
    this.beginPlay();
    if (!this.shotMode && !this.testMode) {
      this.audio.play('click');
      this.input.requestLock();
    }
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.toast(muted ? 'Sound off' : 'Sound on');
  }

  bindUi() {
    this.el.play.addEventListener('click', () => {
      this.audio.ensure();
      this.audio.play('click');
      this.beginPlay();
      this.input.requestLock();
    });
    this.el.again.addEventListener('click', () => {
      this.audio.play('click');
      this.restart();
      this.input.requestLock();
    });
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.shotMode) this.input.requestLock();
    });
    this.el.hotbar.addEventListener('click', (event) => {
      const slot = event.target.closest('.slot');
      if (slot) this.selectSlot(Number(slot.dataset.index));
    });
  }

  handleLock(locked) {
    if (this.shotMode || this.testMode) return;
    if (!locked && this.state === 'playing') {
      this.toast('Click the world to look around again', 2400);
    }
  }

  buildLives() {
    this.el.lives.innerHTML = '';
    this.heartNodes = [];
    for (let i = 0; i < CONFIG.lives; i++) {
      const heart = document.createElement('span');
      heart.className = 'heart';
      this.el.lives.appendChild(heart);
      this.heartNodes.push(heart);
    }
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slotNodes = [];
    HOTBAR.forEach((id, index) => {
      const def = blockDef(id);
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'slot';
      slot.dataset.index = String(index);
      slot.title = def.name;
      slot.innerHTML = `
        <span class="key">${index + 1}</span>
        <span class="swatch" style="background: linear-gradient(160deg, ${hex(def.top)}, ${hex(def.side)} 58%, ${hex(def.bottom)})"></span>
        <span class="name">${def.name}</span>`;
      this.el.hotbar.appendChild(slot);
      this.slotNodes.push(slot);
    });
  }

  selectSlot(index, quiet = false) {
    if (!Number.isInteger(index) || index < 0 || index >= HOTBAR.length) return;
    this.selected = index;
    this.slotNodes.forEach((node, i) => node.classList.toggle('active', i === index));
    const def = blockDef(HOTBAR[index]);
    this.renderer.setHeldColor(def.top);
    if (!quiet) {
      this.audio.play('click');
      this.updateHud(true);
    }
  }

  // ---------------------------------------------------------------- interactions

  aimTarget() {
    const eye = this.player.eye;
    return this.world.raycast(eye, this.player.forwardVector(), CONFIG.reach);
  }

  updateTarget() {
    this.target = this.aimTarget();
    const hot = Boolean(this.target) && this.target.id !== AIR && this.target.id !== 8;
    this.el.crosshair.classList.toggle('hot', hot);
  }

  breakTarget() {
    if (this.state !== 'playing') return false;
    const hit = this.target ?? this.aimTarget();
    if (!hit) return false;
    const def = blockDef(hit.id);
    if (!def || def.unbreakable) return false;

    this.world.remove(hit.x, hit.y, hit.z);
    this.renderer.burstAt(hit.x, hit.y, hit.z, {
      color: def.breakParticle,
      count: 12,
      speed: 2.6,
      up: 2.2,
      life: 0.85,
    });
    if (!this.shotMode) this.audio.play('break');

    let dropped = 0;
    if (hit.id === BLOOM) {
      dropped = 1 + (Math.random() < 0.6 ? 1 : 0);
    } else if (def.seeds > 0 && Math.random() < CONFIG.seedDropChance) {
      dropped = 1;
    }
    if (dropped > 0) {
      this.inventory.seeds += dropped;
      if (!this.shotMode) {
        this.audio.play('seed');
        this.toast(`+${dropped} seed${dropped > 1 ? 's' : ''}`);
      }
    }
    this.updateHud(true);
    return true;
  }

  placeTarget() {
    if (this.state !== 'playing') return false;
    const hit = this.target ?? this.aimTarget();
    if (!hit) return false;
    if (hit.normal.x === 0 && hit.normal.y === 0 && hit.normal.z === 0) return false;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (this.world.get(x, y, z) !== AIR) return false;
    if (y > 68 || y < -10) return false;
    if (this.player.intersectsBlock(x, y, z)) return false;

    const id = HOTBAR[this.selected];
    this.world.set(x, y, z, id);
    this.renderer.burstAt(x, y, z, {
      color: blockDef(id).top,
      count: 5,
      speed: 1.4,
      up: 1.2,
      life: 0.5,
      spread: 0.3,
    });
    if (!this.shotMode) this.audio.play('place');
    return true;
  }

  plantTarget() {
    if (this.state !== 'playing') return false;
    const hit = this.target ?? this.aimTarget();
    if (!hit) return false;
    if (hit.id !== GRASS && hit.id !== SOIL) {
      if (!this.shotMode) this.toast('Seeds only take in turf or warm loam');
      return false;
    }
    if (this.inventory.seeds <= 0) {
      if (!this.shotMode) this.toast('No seeds — break turf or a petal bloom');
      return false;
    }
    const tree = this.growth.plant(hit.x, hit.y, hit.z);
    if (!tree) {
      if (!this.shotMode) this.toast('Something is already growing here');
      return false;
    }
    this.inventory.seeds -= 1;
    if (!this.shotMode) {
      this.audio.play('plant');
      this.toast('Planted — it will climb out of the soil on its own', 2600);
    }
    this.updateHud(true);
    return true;
  }

  // ---------------------------------------------------------------- simulation

  tick(dt) {
    if (this.state !== 'playing' || this.shotMode) return;
    const move = this.heldInputOverride ?? this.input.movement();
    this.player.update(dt, move);
    this.growth.update(dt);
    this.updateTarget();

    const shard = this.world.shardNear(this.player.center, CONFIG.shardRadius);
    if (shard) this.collectShard(shard);

    this.inventory.time -= dt;
    if (this.inventory.time <= 0) {
      this.inventory.time = 0;
      this.lose('sun');
    } else if (this.player.pos.y < CONFIG.fallLimit) {
      this.fall();
    }
    this.updateHud();
  }

  collectShard(shard) {
    if (!this.world.collectShard(shard)) return;
    this.inventory.shards += 1;
    this.renderer.burstAt(shard.x, shard.y, shard.z, {
      color: 0xbdf6ff,
      count: 22,
      speed: 2.6,
      up: 2.8,
      life: 1.2,
      spread: 0.9,
    });
    if (!this.shotMode) {
      this.audio.play('pickup');
      this.toast(`Sunshard ${this.inventory.shards}/${CONFIG.shardGoal} — ${shard.island} light gathered`, 2200);
    }
    this.updateHud(true);
    if (this.inventory.shards >= CONFIG.shardGoal) this.win();
  }

  fall() {
    this.inventory.lives -= 1;
    this.audio.play('fall');
    if (this.inventory.lives <= 0) {
      this.lose('fall');
      return;
    }
    this.player.spawnAt(this.world.spawn);
    this.player.yaw = 1.14;
    this.player.pitch = -0.04;
    this.audio.play('life');
    this.renderer.burstAt(this.world.spawn.x, this.world.spawn.y + 1, this.world.spawn.z, {
      color: 0xffd2e2,
      count: 14,
      speed: 1.6,
      up: 2,
      life: 0.9,
    });
    this.toast(`You fell through the clouds — ${this.inventory.lives} ${this.inventory.lives === 1 ? 'life' : 'lives'} left`, 2800);
    this.updateHud(true);
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'win';
    this.input.releaseLock();
    this.audio.play('win');
    const elapsed = CONFIG.sunTime - this.inventory.time;
    const score = this.inventory.shards * 500 + Math.round(this.inventory.time) * 10 + this.inventory.lives * 250;
    this.showEnd({
      eyebrow: 'The sky is yours',
      title: 'Skybloom in full',
      text: `Twelve sunshards gathered from the crowns of your own trees, in ${formatTime(elapsed)}. The isles are still blooming behind you.`,
      score,
      time: formatTime(elapsed),
      shards: `${this.inventory.shards}/${CONFIG.shardGoal}`,
    });
  }

  lose(reason) {
    if (this.state !== 'playing') return;
    this.state = 'lose';
    this.input.releaseLock();
    this.audio.play('lose');
    const elapsed = CONFIG.sunTime - this.inventory.time;
    const score = this.inventory.shards * 500 + Math.round(this.inventory.time) * 10;
    const text =
      reason === 'sun'
        ? 'The sun sank below the islands before the last shard was yours. Plant earlier, climb sooner.'
        : 'The last of your lives slipped into the clouds. The island keeps growing; give it another go.';
    this.showEnd({
      eyebrow: reason === 'sun' ? 'The sun has set' : 'Lost to the clouds',
      title: reason === 'sun' ? 'Skybloom faded' : 'A long way down',
      text,
      score,
      time: formatTime(elapsed),
      shards: `${this.inventory.shards}/${CONFIG.shardGoal}`,
    });
  }

  showEnd({ eyebrow, title, text, score, time, shards }) {
    this.el.endEyebrow.textContent = eyebrow;
    this.el.endTitle.textContent = title;
    this.el.endText.textContent = text;
    this.el.endScore.textContent = score.toLocaleString('en-US');
    this.el.endTime.textContent = time;
    this.el.endShards.textContent = shards;
    this.el.end.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.crosshair.classList.add('hidden');
    this.renderer.held.visible = false;
  }

  // ---------------------------------------------------------------- HUD

  setHudValues(values) {
    if (!values) return;
    if (values.shards !== undefined) this.inventory.shards = values.shards;
    if (values.seeds !== undefined) this.inventory.seeds = values.seeds;
    if (values.lives !== undefined) this.inventory.lives = values.lives;
    if (values.time !== undefined) this.inventory.time = values.time;
    this.updateHud(true);
  }

  updateHud(force = false) {
    const inv = this.inventory;
    const values = {
      shards: `${inv.shards}/${CONFIG.shardGoal}`,
      seeds: String(inv.seeds),
      time: formatTime(inv.time),
      lives: inv.lives,
      low: inv.time <= 60,
    };
    if (!force && this.hudCache.time === values.time && this.hudCache.shards === values.shards &&
        this.hudCache.seeds === values.seeds && this.hudCache.lives === values.lives &&
        this.hudCache.low === values.low) {
      return;
    }
    this.hudCache = values;
    this.el.shardCount.textContent = values.shards.split('/')[0];
    this.el.seedCount.textContent = values.seeds;
    this.el.timer.textContent = values.time;
    this.el.sunBadge.classList.toggle('low', values.low);
    this.heartNodes.forEach((heart, i) => heart.classList.toggle('lost', i >= values.lives));
  }

  toast(text, ms = 1800) {
    if (this.shotMode) return;
    const node = this.el.toast;
    node.textContent = text;
    node.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => node.classList.remove('show'), ms);
  }

  // ---------------------------------------------------------------- frame loop

  frame(now) {
    const raw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, raw));
    this.clock += dt;

    if (this.needsResize) {
      this.needsResize = false;
      this.renderer.resize();
    }

    if (!this.testMode) this.tick(dt);
    this.renderScene(dt);
    this.renderer.render();
    requestAnimationFrame((next) => this.frame(next));
  }

  renderScene(dt) {
    const renderer = this.renderer;
    if (this.stagedView) {
      renderer.setView(this.stagedView.position, this.stagedView.target);
      renderer.sky.position.copy(renderer.camera.position);
      renderer.highlight.visible = false;
      renderer.updateAmbient(dt, this.world);
      return;
    }
    if (this.state === 'title') {
      const angle = this.titleAngle + this.clock * 0.035;
      const radius = 28;
      renderer.setView(
        {
          x: Math.cos(angle) * radius,
          y: this.titleHeight + Math.sin(this.clock * 0.22) * 1.2,
          z: Math.sin(angle) * radius,
        },
        { x: -6, y: 33, z: -5 },
      );
      renderer.sky.position.copy(renderer.camera.position);
      renderer.highlight.visible = false;
      renderer.held.visible = false;
      renderer.updateAmbient(dt, this.world);
      return;
    }
    renderer.update(dt, {
      player: this.player,
      world: this.world,
      target: this.state === 'playing' ? this.target : null,
      title: false,
    });
  }

  armShotReady() {
    let frames = 0;
    const ready = () => {
      frames += 1;
      if (frames > 3) {
        this.renderer.resize();
        this.renderer.render();
        window.__shotReady = true;
        return;
      }
      requestAnimationFrame(ready);
    };
    requestAnimationFrame(ready);
    if (document.fonts?.ready) document.fonts.ready.then(() => this.renderer.resize());
  }
}

function hex(value) {
  return `#${value.toString(16).padStart(6, '0')}`;
}

export function boot() {
  return new Skybloom();
}

boot();
