// Rendering: a gradient sky, soft clouds, meshed voxel islands, glowing
// sunshards, a block highlight and a small particle system. All of it is
// procedural, so the game needs no images and no network.

import * as THREE from '../vendor/three.min.js';
import { PALETTE, PHYSICS } from './config.js';
import { FACES, DEFS, BLOCKS, faceColor, isSolid, srgbToLinear } from './blocks.js';
import { hash3 } from './random.js';

const CLOUD_COUNT = 34;
const PARTICLE_CAP = 520;

function radialTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Renderer {
  constructor(canvas, world) {
    this.world = world;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(PALETTE.fog, 90, 300);
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 900);
    this.camera.rotation.order = 'YXZ';

    this.islandMeshes = new Map();
    this.clouds = [];
    this.shards = [];
    this.particles = [];
    this.sparkTexture = radialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.25, 'rgba(180,245,255,0.95)'],
      [0.6, 'rgba(120,220,255,0.35)'],
      [1, 'rgba(120,220,255,0)'],
    ]);

    this.buildSky();
    this.buildLights();
    this.buildClouds();
    this.buildIslands();
    this.buildShards();
    this.buildHighlight();
    this.buildParticles();
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(600, 32, 20);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(PALETTE.skyTop) },
        uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        uLow: { value: new THREE.Color(PALETTE.skyLow) },
        uSun: { value: new THREE.Vector3(-0.42, 0.62, -0.66).normalize() },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uLow; uniform vec3 uSun;
        varying vec3 vPos;
        void main() {
          vec3 dir = normalize(vPos);
          float h = dir.y;
          vec3 col = mix(uHorizon, uTop, smoothstep(0.02, 0.62, h));
          col = mix(uLow, col, smoothstep(-0.28, 0.06, h));
          float glow = pow(max(dot(dir, uSun), 0.0), 18.0);
          col += vec3(1.0, 0.9, 0.68) * glow * 0.42;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(geometry, material);
    this.scene.add(this.sky);

    const sunTexture = radialTexture([
      [0, 'rgba(255,252,230,1)'],
      [0.35, 'rgba(255,240,180,0.95)'],
      [0.7, 'rgba(255,220,140,0.25)'],
      [1, 'rgba(255,210,120,0)'],
    ]);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture, transparent: true, depthWrite: false, fog: false }));
    sun.position.set(-180, 250, -420);
    sun.scale.set(120, 120, 1);
    this.scene.add(sun);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xd6efff, 0x6c7d6a, 1.85);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.3);
    sun.position.set(-70, 110, -60);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xbfd8ff, 0.6);
    fill.position.set(60, -30, 40);
    this.scene.add(fill);
  }

  buildClouds() {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: PALETTE.cloud, transparent: true, opacity: 0.88, fog: true });
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const rng = hash3(i, 3, 9, this.world.seed);
      const angle = rng * Math.PI * 2;
      const distance = 52 + hash3(i, 7, 2, this.world.seed) * 110;
      const group = new THREE.Group();
      const puffs = 2 + Math.floor(hash3(i, 1, 5, this.world.seed) * 4);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(geometry, material);
        const sx = 4 + hash3(i, p, 11, this.world.seed) * 9;
        puff.scale.set(sx, 1.2 + hash3(i, p, 12, this.world.seed) * 1.8, sx * (0.45 + hash3(i, p, 13, this.world.seed) * 0.5));
        puff.position.set((p - puffs / 2) * sx * 0.55, hash3(i, p, 14, this.world.seed) * 2, hash3(i, p, 15, this.world.seed) * 5 - 2.5);
        group.add(puff);
      }
      group.position.set(Math.cos(angle) * distance, 12 + hash3(i, 4, 8, this.world.seed) * 34, Math.sin(angle) * distance);
      group.userData.drift = 0.5 + hash3(i, 2, 6, this.world.seed) * 0.9;
      this.clouds.push(group);
      this.scene.add(group);
    }
  }

  buildIslandGeometry(island) {
    const positions = [];
    const normals = [];
    const colors = [];
    const world = this.world;

    const pushPlant = (x, y, z, def, jitter, height, width) => {
      const color = faceColor(def, [0, 1, 0], jitter);
      const planes = [
        [[0.5 - width / 2, 0, 0.5], [0.5 + width / 2, 0, 0.5], [0.5 + width / 2, height, 0.5], [0.5 - width / 2, height, 0.5]],
        [[0.5, 0, 0.5 - width / 2], [0.5, 0, 0.5 + width / 2], [0.5, height, 0.5 + width / 2], [0.5, height, 0.5 - width / 2]],
      ];
      for (const quad of planes) {
        for (const index of [0, 1, 2, 0, 2, 3]) {
          const corner = quad[index];
          positions.push(x + corner[0], y + corner[1], z + corner[2]);
          normals.push(0, 1, 0);
          colors.push(color[0], color[1], color[2]);
        }
      }
    };
    for (let x = island.minX; x <= island.maxX; x++) {
      for (let z = island.minZ; z <= island.maxZ; z++) {
        for (let y = island.minY; y <= island.maxY; y++) {
          const id = world.get(x, y, z);
          if (!id) continue;
          const def = DEFS[id];
          if (!def) continue;
          const jitter = 0.93 + hash3(x, y, z, world.seed) * 0.13;
          if (id === BLOCKS.bloom) {
            pushPlant(x, y, z, def, jitter, 0.5, 0.34);
            continue;
          }
          if (id === BLOCKS.seed) {
            pushPlant(x, y, z, def, jitter, 0.36, 0.26);
            continue;
          }
          if (!isSolid(id)) continue;
          for (const face of FACES) {
            const nx = x + face.normal[0];
            const ny = y + face.normal[1];
            const nz = z + face.normal[2];
            if (isSolid(world.get(nx, ny, nz))) continue;
            const color = faceColor(def, face.normal, jitter);
            const shade = face.shade;
            for (const index of [0, 1, 2, 0, 2, 3]) {
              const corner = face.corners[index];
              positions.push(x + corner[0], y + corner[1], z + corner[2]);
              normals.push(face.normal[0], face.normal[1], face.normal[2]);
              colors.push(color[0] * shade, color[1] * shade, color[2] * shade);
            }
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }

  buildIslands() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.islandMaterial = material;
    for (const island of this.world.islands) {
      const geometry = this.buildIslandGeometry(island);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = island.id;
      mesh.frustumCulled = true;
      this.islandMeshes.set(island.id, mesh);
      this.scene.add(mesh);
    }
  }

  rebuildIslands(ids) {
    for (const id of ids) {
      const island = this.world.islands.find((entry) => entry.id === id);
      const old = this.islandMeshes.get(id);
      if (!island || !old) continue;
      const geometry = this.buildIslandGeometry(island);
      old.geometry.dispose();
      old.geometry = geometry;
    }
  }

  rebuildAll() {
    for (const [id, mesh] of this.islandMeshes) {
      const island = this.world.islands.find((entry) => entry.id === id);
      if (!island) continue;
      mesh.geometry.dispose();
      mesh.geometry = this.buildIslandGeometry(island);
    }
    this.syncShards();
  }

  buildShards() {
    const geometry = new THREE.OctahedronGeometry(0.5, 0);
    for (let i = 0; i < this.world.shards.length; i++) {
      const shard = this.world.shards[i];
      const material = new THREE.MeshStandardMaterial({
        color: 0xd8fbff,
        emissive: PALETTE.shardGlow,
        emissiveIntensity: 2.6,
        roughness: 0.12,
        metalness: 0.05,
      });
      const crystal = new THREE.Mesh(geometry, material);
      crystal.position.set(shard.x, shard.y, shard.z);
      crystal.scale.set(0.7, 1.2, 0.7);

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.sparkTexture,
        color: 0xa8f4ff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.95,
        fog: false,
      }));
      glow.scale.set(1.15, 1.15, 1);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.sparkTexture,
        color: 0x6fdcff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.45,
        fog: false,
      }));
      halo.scale.set(2.1, 2.1, 1);

      const group = new THREE.Group();
      group.position.set(shard.x, shard.y, shard.z);
      group.add(crystal);
      group.add(glow);
      group.add(halo);
      this.scene.add(group);
      this.shards.push({ group, crystal, glow, halo, baseY: shard.y, phase: shard.phase, index: i, taken: false });
    }
  }

  syncShards() {
    for (const visual of this.shards) {
      const shard = this.world.shards[visual.index];
      visual.taken = Boolean(shard?.taken);
      visual.group.visible = !visual.taken;
    }
  }

  buildHighlight() {
    this.highlight = new THREE.Group();
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
      new THREE.LineBasicMaterial({ color: 0x10212e, transparent: true, opacity: 0.75 })
    );
    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(1.004, 1.004, 1.004),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false })
    );
    this.highlight.add(edges);
    this.highlight.add(fill);
    this.highlight.visible = false;
    this.scene.add(this.highlight);
  }

  buildParticles() {
    const positions = new Float32Array(PARTICLE_CAP * 3).fill(-9999);
    const colors = new Float32Array(PARTICLE_CAP * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.16, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, sizeAttenuation: true,
    });
    this.particleSystem = new THREE.Points(geometry, material);
    this.particleSystem.frustumCulled = false;
    this.scene.add(this.particleSystem);
    this.freeParticles = [];
    for (let i = 0; i < PARTICLE_CAP; i++) this.freeParticles.push(i);
  }

  burst(x, y, z, color, count = 8, options = {}) {
    const spread = options.spread ?? 1.6;
    const rise = options.rise ?? 2.2;
    const gravity = options.gravity ?? 9;
    const size = options.size ?? 0.07;
    const r = srgbToLinear(((color >> 16) & 255) / 255);
    const g = srgbToLinear(((color >> 8) & 255) / 255);
    const b = srgbToLinear((color & 255) / 255);
    const positionAttr = this.particleSystem.geometry.getAttribute('position');
    const colorAttr = this.particleSystem.geometry.getAttribute('color');
    for (let i = 0; i < count; i++) {
      const slot = this.freeParticles.pop();
      if (slot === undefined) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * spread;
      this.particles.push({
        slot,
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + (Math.random() - 0.5) * 0.5,
        z: z + (Math.random() - 0.5) * 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.random() * rise,
        vz: Math.sin(angle) * speed,
        life: 0.8 + Math.random() * 0.9,
        gravity,
        size,
      });
      positionAttr.setXYZ(slot, x, y, z);
      colorAttr.setXYZ(slot, r, g, b);
    }
    positionAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    this.particleSystem.material.size = size;
  }

  updateParticles(dt) {
    const positionAttr = this.particleSystem.geometry.getAttribute('position');
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        positionAttr.setXYZ(p.slot, -9999, -9999, -9999);
        this.freeParticles.push(p.slot);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      positionAttr.setXYZ(p.slot, p.x, p.y, p.z);
    }
    positionAttr.needsUpdate = true;
  }

  update(dt, time) {
    for (const cloud of this.clouds) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 180) cloud.position.x = -180;
    }
    for (const visual of this.shards) {
      if (visual.taken) continue;
      visual.crystal.rotation.y = time * 0.9 + visual.phase;
      visual.crystal.rotation.x = Math.sin(time * 0.7 + visual.phase) * 0.18;
      visual.group.position.y = visual.baseY + Math.sin(time * 1.15 + visual.phase) * 0.16;
      visual.glow.material.opacity = 0.8 + Math.sin(time * 1.6 + visual.phase) * 0.15;
      if (visual.halo) visual.halo.material.opacity = 0.26 + Math.sin(time * 1.1 + visual.phase) * 0.08;
    }
    this.updateParticles(dt);
    const dirty = this.world.takeDirty();
    if (dirty.length) this.rebuildIslands(dirty);
  }

  follow(player) {
    this.camera.position.set(player.pos.x, player.pos.y + PHYSICS.eye, player.pos.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  }

  orbit(time, center = { x: 0, y: 52, z: 0 }, radius = 38, height = 26, speed = 0.06, shift = 0) {
    const angle = time * speed + 0.9;
    this.camera.position.set(
      center.x + Math.cos(angle) * radius,
      center.y + height + Math.sin(time * 0.3) * 1.6,
      center.z + Math.sin(angle) * radius
    );
    const target = new THREE.Vector3(center.x, center.y + 2, center.z);
    if (shift) {
      const forward = new THREE.Vector3().subVectors(target, this.camera.position).normalize();
      const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
      target.addScaledVector(right, shift);
    }
    this.camera.lookAt(target);
  }

  setHighlight(hit) {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
