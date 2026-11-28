// Everything you see: the three.js scene, the voxel mesher, the graded sky, the
// drifting clouds, the glow around each sunshard, the block-outline cursor, and
// the little particle fields for leaves, debris and sparkles.

import { AIR, blockDef, isOpaque } from './blocks.js';
import { CONFIG, PALETTE } from './config.js';
import { Rng, hashString } from './random.js';

const FACES = [
  { key: 'top', n: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { key: 'bottom', n: [0, -1, 0], shade: 0.52, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { key: 'side', n: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { key: 'side', n: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { key: 'side', n: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { key: 'side', n: [0, 0, -1], shade: 0.68, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const jitterOf = (x, y, z) => {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = (h ^ (h >>> 13)) >>> 0;
  return (h % 100) / 100;
};

function softDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(220,255,255,0.95)');
  gradient.addColorStop(0.25, 'rgba(150,240,255,0.55)');
  gradient.addColorStop(0.6, 'rgba(110,210,255,0.18)');
  gradient.addColorStop(1, 'rgba(90,180,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

class ParticleField {
  constructor(scene, max = 460) {
    this.max = max;
    this.particles = [];
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('color', colAttr);
    this.material = new THREE.PointsMaterial({
      size: 0.2,
      map: softDotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      alphaTest: 0.02,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  burst(x, y, z, options = {}) {
    const count = options.count ?? 10;
    const color = new THREE.Color(options.color ?? 0xffffff).convertSRGBToLinear();
    const speed = options.speed ?? 2.4;
    const life = options.life ?? 0.9;
    const gravity = options.gravity ?? 11;
    const up = options.up ?? 2.2;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.max) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random();
      const tint = 0.75 + Math.random() * 0.35;
      this.particles.push({
        x: x + (Math.random() - 0.5) * (options.spread ?? 0.7),
        y: y + (Math.random() - 0.5) * (options.spread ?? 0.7),
        z: z + (Math.random() - 0.5) * (options.spread ?? 0.7),
        vx: Math.cos(angle) * radius * speed,
        vy: up + Math.random() * speed * 0.7,
        vz: Math.sin(angle) * radius * speed,
        life: life * (0.6 + Math.random() * 0.6),
        maxLife: life,
        gravity,
        colorR: Math.min(1, color.r * tint),
        colorG: Math.min(1, color.g * tint),
        colorB: Math.min(1, color.b * tint),
      });
    }
    this.points.visible = true;
  }

  update(dt) {
    if (this.particles.length === 0) {
      this.points.visible = false;
      return;
    }
    const alive = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      alive.push(p);
    }
    this.particles = alive;
    this.points.visible = alive.length > 0;
    for (let i = 0; i < alive.length; i++) {
      const p = alive[i];
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.colorR;
      this.colors[i * 3 + 1] = p.colorG;
      this.colors[i * 3 + 2] = p.colorB;
    }
    this.geometry.setDrawRange(0, alive.length);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(new THREE.Color(PALETTE.fog).convertSRGBToLinear(), 55, 210);
    this.camera = new THREE.PerspectiveCamera(CONFIG.fov, 1, 0.08, 900);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGround, 0.62);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(PALETTE.sunLight, 0.86);
    sun.position.set(48, 90, 32);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xbfe4ff, 0.24);
    rim.position.set(-60, 24, -50);
    this.scene.add(rim);

    this.sky = this.buildSky();
    this.scene.add(this.sky);
    this.sunSprite = this.buildSun();
    this.scene.add(this.sunSprite);

    this.clouds = new THREE.Group();
    this.scene.add(this.clouds);

    this.particles = new ParticleField(this.scene);

    this.glowTexture = glowTexture();
    this.shardSprites = new Map();

    this.blockMesh = null;
    this.blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.worldRevision = -1;

    this.highlight = this.buildHighlight();
    this.scene.add(this.highlight);

    this.held = this.buildHeld();
    this.camera.add(this.held);

    this.elapsed = 0;
    this.resize();
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(600, 32, 18);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(PALETTE.skyTop) },
        horizonColor: { value: new THREE.Color(PALETTE.skyHorizon) },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        varying vec3 vWorld;
        void main() {
          vec3 dir = normalize(vWorld - cameraPosition);
          float h = clamp(dir.y, -1.0, 1.0);
          float t = pow(clamp(h * 3.0 + 0.22, 0.0, 1.0), 0.78);
          vec3 color = mix(horizonColor, topColor, t);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  buildSun() {
    const material = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xfff6d6,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(38, 38, 1);
    sprite.position.set(150, 250, -170);
    return sprite;
  }

  buildClouds(seed) {
    while (this.clouds.children.length > 0) {
      const child = this.clouds.children.pop();
      child.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) node.material.dispose();
      });
    }
    const rng = new Rng(hashString(`clouds:${seed}`));
    const material = new THREE.MeshBasicMaterial({
      color: PALETTE.cloud,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      fog: true,
    });
    this.cloudData = [];
    for (let i = 0; i < 26; i++) {
      const group = new THREE.Group();
      const angle = rng.float(0, Math.PI * 2);
      const dist = rng.float(18, 96);
      group.position.set(Math.cos(angle) * dist, rng.float(4, 30), Math.sin(angle) * dist);
      const puffs = rng.int(2, 5);
      for (let p = 0; p < puffs; p++) {
        const box = new THREE.BoxGeometry(rng.float(3, 8), rng.float(0.8, 1.6), rng.float(2.5, 6));
        const mesh = new THREE.Mesh(box, material);
        mesh.position.set(rng.float(-4, 4), rng.float(-0.4, 0.6), rng.float(-3, 3));
        group.add(mesh);
      }
      group.rotation.y = rng.float(0, Math.PI);
      this.clouds.add(group);
      this.cloudData.push({ group, speed: rng.float(0.25, 0.9) });
    }
  }

  buildHighlight() {
    const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    const material = new THREE.LineBasicMaterial({ color: PALETTE.highlight, transparent: true, opacity: 0.95 });
    const lines = new THREE.LineSegments(geometry, material);
    lines.visible = false;
    return lines;
  }

  buildHeld() {
    const geometry = new THREE.BoxGeometry(0.17, 0.17, 0.17);
    const material = new THREE.MeshLambertMaterial({ color: 0x8a5a3a });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0.34, -0.3, -0.62);
    mesh.rotation.set(0.2, -0.5, 0.1);
    return mesh;
  }

  setHeldColor(color) {
    this.held.material.color.setHex(color).convertSRGBToLinear();
  }

  setWorld(world) {
    this.world = world;
    this.buildClouds(world.seed);
    this.rebuildBlocks(world);
    this.rebuildShards(world);
    this.worldRevision = world.revision;
  }

  rebuildShards(world) {
    for (const sprite of this.shardSprites.values()) {
      this.scene.remove(sprite);
      sprite.material.dispose();
    }
    this.shardSprites.clear();
    world.shards.forEach((shard) => {
      const material = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: PALETTE.shardGlow,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
      sprite.scale.set(2.6, 2.6, 1);
      this.scene.add(sprite);
      this.shardSprites.set(shard.id, sprite);
    });
  }

  rebuildBlocks(world) {
    const positions = [];
    const normals = [];
    const colors = [];
    const color = new THREE.Color();

    for (const [key, id] of world.blocks) {
      if (id === AIR) continue;
      const first = key.indexOf(',');
      const second = key.indexOf(',', first + 1);
      const x = Number(key.slice(0, first));
      const y = Number(key.slice(first + 1, second));
      const z = Number(key.slice(second + 1));
      const def = blockDef(id);
      if (!def) continue;
      const jitter = 0.94 + jitterOf(x, y, z) * 0.12;

      for (const face of FACES) {
        const nx = x + face.n[0];
        const ny = y + face.n[1];
        const nz = z + face.n[2];
        if (isOpaque(world.get(nx, ny, nz))) continue;
        const base = face.key === 'top' ? def.top : face.key === 'bottom' ? def.bottom : def.side;
        color.setHex(base).convertSRGBToLinear();
        const shade = face.shade * jitter;
        const r = color.r * shade;
        const g = color.g * shade;
        const b = color.b * shade;
        const c = face.corners;
        const verts = [c[0], c[1], c[2], c[0], c[2], c[3]];
        for (const v of verts) {
          positions.push(x + v[0], y + v[1], z + v[2]);
          normals.push(face.n[0], face.n[1], face.n[2]);
          colors.push(r, g, b);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();

    if (this.blockMesh) {
      this.scene.remove(this.blockMesh);
      this.blockMesh.geometry.dispose();
    }
    this.blockMesh = new THREE.Mesh(geometry, this.blockMaterial);
    this.scene.add(this.blockMesh);
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setView(position, target) {
    this.camera.position.set(position.x, position.y, position.z);
    this.camera.lookAt(target.x, target.y, target.z);
  }

  // The playing camera: follows the walker, adds a small step bob, and marks the
  // block under the crosshair.
  update(dt, state) {
    this.elapsed += dt;
    const { player, world, target } = state;

    if (state.title) {
      this.sky.position.copy(this.camera.position);
      this.updateAmbient(dt, world);
      return;
    }

    const bob = player.onGround ? Math.sin(player.walkPhase * 1.7) * Math.min(player.speed / CONFIG.walkSpeed, 1) * 0.045 : 0;
    const eye = player.eye;
    this.camera.position.set(eye.x, eye.y + bob, eye.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0);

    this.sky.position.copy(this.camera.position);
    if (this.sunSprite) this.sunSprite.position.set(this.camera.position.x + 150, 250, this.camera.position.z - 170);

    if (target && world.get(target.x, target.y, target.z) !== AIR) {
      this.highlight.visible = true;
      this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    } else {
      this.highlight.visible = false;
    }

    const sway = Math.sin(player.walkPhase * 1.2) * Math.min(player.speed / CONFIG.walkSpeed, 1) * 0.01;
    this.held.position.set(0.34 + sway, -0.3 + Math.abs(sway), -0.62);
    this.updateAmbient(dt, world);
  }

  updateAmbient(dt, world) {
    if (world && world.revision !== this.worldRevision) {
      this.worldRevision = world.revision;
      this.rebuildBlocks(world);
    }
    if (this.cloudData) {
      for (const cloud of this.cloudData) {
        cloud.group.position.x += cloud.speed * dt;
        if (cloud.group.position.x > 110) cloud.group.position.x = -110;
      }
    }
    this.particles.update(dt);
    if (world) {
      for (const shard of world.shards) {
        const sprite = this.shardSprites.get(shard.id);
        if (!sprite) continue;
        sprite.visible = !shard.collected;
        if (!shard.collected) {
          const bob = Math.sin(this.elapsed * 1.6 + shard.id * 1.3) * 0.16;
          sprite.position.set(shard.x + 0.5, shard.y + 0.5 + bob, shard.z + 0.5);
          const pulse = 2.5 + Math.sin(this.elapsed * 2.1 + shard.id) * 0.22;
          sprite.scale.set(pulse, pulse, 1);
        }
      }
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  burstAt(x, y, z, options) {
    this.particles.burst(x + 0.5, y + 0.5, z + 0.5, options);
  }
}
