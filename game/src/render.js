// Everything the player sees: the sky dome and sun, drifting clouds, one merged mesh per voxel chunk
// painted from the block atlas, glowing sunshards, swaying sprouts and a small particle sky.

import { BLOCKS, CRYSTAL, TILE, ATLAS_COLUMNS, buildAtlasCanvas, tileFor } from './blocks.js';
import { CHUNK } from './config.js';
import { makeRng } from './random.js';

const FACE_DEFS = [
  { name: 'up', normal: [0, 1, 0], tangent: [[1, 0, 0], [0, 0, 1]], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { name: 'down', normal: [0, -1, 0], tangent: [[1, 0, 0], [0, 0, 1]], shade: 0.46, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { name: 'px', normal: [1, 0, 0], tangent: [[0, 0, 1], [0, 1, 0]], shade: 0.82, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { name: 'nx', normal: [-1, 0, 0], tangent: [[0, 0, 1], [0, 1, 0]], shade: 0.7, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { name: 'pz', normal: [0, 0, 1], tangent: [[1, 0, 0], [0, 1, 0]], shade: 0.9, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { name: 'nz', normal: [0, 0, -1], tangent: [[1, 0, 0], [0, 1, 0]], shade: 0.62, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const AO_STEPS = [1.0, 0.84, 0.7, 0.58];

/** How enclosed a face corner is by neighbouring blocks (0 open, 3 deep): cheap voxel soft shadows. */
function cornerAO(world, x, y, z, face, corner) {
  const [tu, tv] = face.tangent;
  const dir = [corner[0] * 2 - 1, corner[1] * 2 - 1, corner[2] * 2 - 1];
  const su = dir[0] * tu[0] + dir[1] * tu[1] + dir[2] * tu[2];
  const sv = dir[0] * tv[0] + dir[1] * tv[1] + dir[2] * tv[2];
  const bx = x + face.normal[0];
  const by = y + face.normal[1];
  const bz = z + face.normal[2];
  const side1 = world.solid(bx + tu[0] * su, by + tu[1] * su, bz + tu[2] * su) ? 1 : 0;
  const side2 = world.solid(bx + tv[0] * sv, by + tv[1] * sv, bz + tv[2] * sv) ? 1 : 0;
  if (side1 && side2) return 3;
  const diagonal = world.solid(bx + tu[0] * su + tv[0] * sv, by + tu[1] * su + tv[1] * sv, bz + tu[2] * su + tv[2] * sv) ? 1 : 0;
  return side1 + side2 + diagonal;
}

const SUN_DIR = { x: -0.52, y: 0.66, z: -0.54 };

/** A deterministic tiny hash for tinting one block. */
function tintOf(x, y, z) {
  let h = Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(z + 7, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return 0.94 + ((h ^ (h >>> 16)) >>> 0) % 1000 / 1000 * 0.1;
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(150,245,255,0.8)');
  grad.addColorStop(0.55, 'rgba(90,220,255,0.28)');
  grad.addColorStop(1, 'rgba(60,200,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

export class SkyView {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xcfe9f5, 0.0068);
    this.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 420);
    this.camera.rotation.order = 'YXZ';

    this.world = world;
    this.chunks = new Map();
    this.chunkGroup = new THREE.Group();
    this.scene.add(this.chunkGroup);

    this.glowTexture = new THREE.CanvasTexture(makeGlowTexture());
    this.glowTexture.encoding = THREE.sRGBEncoding;
    this.gemGeometry = new THREE.OctahedronGeometry(0.46, 0);
    this.gemGeometry.scale(1, 1.75, 1);
    this.gemMaterial = new THREE.MeshLambertMaterial({ color: 0x7fe3fb, emissive: 0x116f8c, emissiveIntensity: 0.7 });
    this.saplings = new Map();
    this.saplingGroup = new THREE.Group();
    this.scene.add(this.saplingGroup);
    this.crystalGlows = [];

    this.buildSky();
    this.buildLights();
    this.buildClouds(world.seed);
    this.buildAtlas();
    this.buildParticles();
    this.buildHighlight();
    this.buildSproutAssets();

    this.setWorld(world);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  buildAtlas() {
    const canvas = buildAtlasCanvas();
    this.atlas = new THREE.CanvasTexture(canvas);
    this.atlas.magFilter = THREE.NearestFilter;
    this.atlas.minFilter = THREE.NearestFilter;
    this.atlas.generateMipmaps = false;
    this.atlas.encoding = THREE.sRGBEncoding;
    this.material = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true });
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(260, 32, 18);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x3f93dc) },
        midColor: { value: new THREE.Color(0xa9dcf5) },
        lowColor: { value: new THREE.Color(0xd8effb) },
        sunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 lowColor;
        uniform vec3 sunDir;
        varying vec3 vWorld;
        void main() {
          vec3 d = normalize(vWorld - cameraPosition);
          float up = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(lowColor, midColor, smoothstep(-0.12, 0.28, up));
          col = mix(col, topColor, smoothstep(0.22, 0.95, up));
          float sun = pow(max(dot(d, sunDir), 0.0), 380.0);
          float halo = pow(max(dot(d, sunDir), 0.0), 12.0);
          col += vec3(1.0, 0.82, 0.55) * sun * 1.3;
          col += vec3(1.0, 0.85, 0.6) * halo * 0.1;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(geometry, material));

    const sunCanvas = document.createElement('canvas');
    sunCanvas.width = 64;
    sunCanvas.height = 64;
    const ctx = sunCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,252,230,1)');
    grad.addColorStop(0.3, 'rgba(255,230,160,0.85)');
    grad.addColorStop(1, 'rgba(255,210,120,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const sunTex = new THREE.CanvasTexture(sunCanvas);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sun.position.set(SUN_DIR.x * 190, SUN_DIR.y * 190, SUN_DIR.z * 190);
    sun.scale.set(34, 34, 1);
    this.scene.add(sun);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xe4f6ff, 0x54606b, 0.95);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff2d6, 1.05);
    dir.position.set(SUN_DIR.x * 60, SUN_DIR.y * 60, SUN_DIR.z * 60);
    this.scene.add(dir);
    const fill = new THREE.DirectionalLight(0x9fd4ff, 0.28);
    fill.position.set(40, 20, 60);
    this.scene.add(fill);
  }

  buildClouds(seed) {
    if (this.cloudGroup) {
      this.scene.remove(this.cloudGroup);
      this.cloudGroup.traverse((o) => o.geometry?.dispose?.());
    }
    const rng = makeRng((seed + 991) >>> 0);
    this.cloudGroup = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.66, fog: true, depthWrite: false });
    this.clouds = [];
    for (let i = 0; i < 26; i += 1) {
      const puff = new THREE.Group();
      const pieces = 3 + Math.floor(rng() * 4);
      for (let p = 0; p < pieces; p += 1) {
        const mesh = new THREE.Mesh(geometry, material);
        const sx = 3.5 + rng() * 5.5;
        mesh.scale.set(sx, 0.7 + rng() * 1.1, 2.6 + rng() * 4.2);
        mesh.position.set((rng() - 0.5) * 8, (rng() - 0.5) * 1.2, (rng() - 0.5) * 6);
        puff.add(mesh);
      }
      const layer = i < 17 ? 0 : 1;
      puff.position.set(rng() * 150 - 27, layer === 0 ? -1 + rng() * 14 : 40 + rng() * 14, rng() * 150 - 27);
      const scale = 0.7 + rng() * 1.1;
      puff.scale.setScalar(scale);
      this.cloudGroup.add(puff);
      this.clouds.push({ group: puff, speed: 0.25 + rng() * 0.5 });
    }
    this.scene.add(this.cloudGroup);
  }

  setWorld(world) {
    this.world = world;
    for (const mesh of this.chunks.values()) {
      this.chunkGroup.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    for (const entry of this.crystalGlows) this.scene.remove(entry.group);
    this.crystalGlows = [];
    this.buildClouds(world.seed);
    world.markEverythingDirty();
    this.rebuildDirty();
    this.buildCrystalGlows(world);
    this.clearSaplings();
    this.particles = [];
  }

  buildCrystalGlows(world) {
    for (const crystal of world.crystals) {
      const group = new THREE.Group();
      group.position.set(crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5);
      const gem = new THREE.Mesh(this.gemGeometry, this.gemMaterial);
      gem.rotation.set(0.12, Math.random() * Math.PI, 0.08);
      group.add(gem);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0x9df6ff,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      sprite.scale.set(1.75, 1.75, 1);
      group.add(sprite);
      this.scene.add(group);
      this.crystalGlows.push({ group, gem, sprite });
    }
  }

  rebuildDirty() {
    for (const key of this.world.dirty) {
      const [cx, cy, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cy, cz);
    }
    this.world.dirty.clear();
  }

  rebuildChunk(cx, cy, cz) {
    const key = `${cx},${cy},${cz}`;
    const old = this.chunks.get(key);
    if (old) {
      this.chunkGroup.remove(old);
      old.geometry.dispose();
      this.chunks.delete(key);
    }
    const geometry = this.chunkGeometry(cx, cy, cz);
    if (geometry === null) return;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.chunkGroup.add(mesh);
    this.chunks.set(key, mesh);
  }

  /** Merge every exposed face of one 16-cubed chunk into a single painted geometry. */
  chunkGeometry(cx, cy, cz) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const world = this.world;
    const x0 = cx * CHUNK;
    const y0 = cy * CHUNK;
    const z0 = cz * CHUNK;
    const insetU = 0.35 / (ATLAS_COLUMNS * TILE);
    const insetV = 0.35 / TILE;

    for (let ly = 0; ly < CHUNK; ly += 1) {
      for (let lz = 0; lz < CHUNK; lz += 1) {
        for (let lx = 0; lx < CHUNK; lx += 1) {
          const x = x0 + lx;
          const y = y0 + ly;
          const z = z0 + lz;
          const block = world.get(x, y, z);
          if (block === 0 || block === CRYSTAL) continue;
          const def = BLOCKS[block];
          const tint = tintOf(x, y, z);
          for (const face of FACE_DEFS) {
            const nx = x + face.normal[0];
            const ny = y + face.normal[1];
            const nz = z + face.normal[2];
            if (world.solid(nx, ny, nz)) continue;
            const tile = tileFor(block, face.name === 'up' ? 'up' : face.name === 'down' ? 'down' : 'side');
            const u0 = tile / ATLAS_COLUMNS + insetU;
            const u1 = (tile + 1) / ATLAS_COLUMNS - insetU;
            const v0 = 1 - 1 + insetV;
            const v1 = 1 - insetV;
            const bright = face.shade * tint * (def.glow ? 1.16 : 1);
            const base = positions.length / 3;
            const faceUvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
            for (let i = 0; i < 4; i += 1) {
              const c = face.corners[i];
              const ao = AO_STEPS[cornerAO(this.world, x, y, z, face, c)] * bright;
              positions.push(x + c[0], y + c[1], z + c[2]);
              normals.push(face.normal[0], face.normal[1], face.normal[2]);
              uvs.push(faceUvs[i][0], faceUvs[i][1]);
              colors.push(ao, ao, ao);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    if (positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  buildSproutAssets() {
    this.stemGeometry = new THREE.CylinderGeometry(0.07, 0.11, 1, 5);
    this.stemGeometry.translate(0, 0.5, 0);
    this.stemMaterial = new THREE.MeshLambertMaterial({ color: 0x4b8f46 });
    this.budGeometry = new THREE.IcosahedronGeometry(0.26, 0);
    this.budMaterial = new THREE.MeshLambertMaterial({ color: 0xff8fd6, emissive: 0x7a2b5c });
    this.leafBitGeometry = new THREE.IcosahedronGeometry(0.12, 0);
    this.leafBitMaterial = new THREE.MeshLambertMaterial({ color: 0x63c470 });
  }

  /** A sprout grows through three little meshes: stem, bud and a pair of first leaves. */
  updateSaplings(growth, time) {
    const live = new Set();
    for (const plant of growth.plants) {
      if (plant.mature) continue;
      live.add(plant.id);
      let group = this.saplings.get(plant.id);
      if (!group) {
        group = new THREE.Group();
        const stem = new THREE.Mesh(this.stemGeometry, this.stemMaterial);
        const bud = new THREE.Mesh(this.budGeometry, this.budMaterial);
        const leafL = new THREE.Mesh(this.leafBitGeometry, this.leafBitMaterial);
        const leafR = new THREE.Mesh(this.leafBitGeometry, this.leafBitMaterial);
        group.add(stem, bud, leafL, leafR);
        group.userData = { stem, bud, leafL, leafR };
        this.saplings.set(plant.id, group);
        this.saplingGroup.add(group);
      }
      const { stem, bud, leafL, leafR } = group.userData;
      const p = plant.progress;
      const height = 0.2 + p * 1.45;
      stem.scale.set(1 + p * 0.5, height, 1 + p * 0.5);
      bud.position.y = height + 0.08;
      const budScale = 0.35 + p * 1.05;
      bud.scale.setScalar(budScale);
      bud.rotation.y = time * 0.8 + plant.id;
      leafL.position.set(-0.16 - p * 0.12, height * 0.65, 0);
      leafL.rotation.z = 0.6;
      leafL.scale.setScalar(0.55 + p * 0.8);
      leafR.position.set(0.16 + p * 0.12, height * 0.8, 0);
      leafR.rotation.z = -0.6;
      leafR.scale.setScalar(0.5 + p * 0.75);
      const sway = Math.sin(time * 1.7 + plant.id * 1.3) * 0.05;
      group.rotation.z = sway;
      group.position.set(plant.x + 0.5, plant.y + 1.001, plant.z + 0.5);
    }
    for (const [id, group] of this.saplings) {
      if (live.has(id)) continue;
      this.saplingGroup.remove(group);
      this.saplings.delete(id);
    }
  }

  clearSaplings() {
    for (const group of this.saplings.values()) this.saplingGroup.remove(group);
    this.saplings.clear();
  }

  buildParticles() {
    this.particleMax = 520;
    this.particles = [];
    const geometry = new THREE.BufferGeometry();
    this.particlePositions = new Float32Array(this.particleMax * 3);
    this.particleColors = new Float32Array(this.particleMax * 3);
    this.particleAlpha = new Float32Array(this.particleMax);
    this.particleSize = new Float32Array(this.particleMax);
    geometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.particleAlpha, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.particleSize, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: {},
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (420.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.12, d) * vAlpha;
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });
    this.particlePoints = new THREE.Points(geometry, material);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);
    this.particleGeometry = geometry;
    this.particleTime = 0;
  }

  /**
   * Throw a burst of particles from each point. `kind` picks the feel: debris, leaves or sparkle.
   */
  burst(points, kind = 'debris', color = '#ffffff', countPer = 10) {
    const palette = {
      debris: [color, color, '#ffffff'],
      leaves: ['#4fbf6a', '#7ddc8b', '#2f8f4e', '#ff9ade'],
      sparkle: ['#c8fbff', '#ffffff', '#8ff2ff', '#ffe9a8'],
    }[kind] ?? [color];
    const tuning = {
      debris: { speed: 3.4, up: 2.6, gravity: 22, life: 0.85, size: 0.16 },
      leaves: { speed: 1.4, up: 1.6, gravity: 2.2, life: 2.6, size: 0.2 },
      sparkle: { speed: 2.8, up: 2.4, gravity: -0.6, life: 1.3, size: 0.18 },
    }[kind];
    for (const point of points) {
      for (let i = 0; i < countPer; i += 1) {
        if (this.particles.length >= this.particleMax) this.particles.shift();
        const c = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
        this.particles.push({
          x: point[0] + (Math.random() - 0.5) * 0.8,
          y: point[1] + (Math.random() - 0.5) * 0.8,
          z: point[2] + (Math.random() - 0.5) * 0.8,
          vx: (Math.random() - 0.5) * tuning.speed,
          vy: Math.random() * tuning.up + tuning.up * 0.2,
          vz: (Math.random() - 0.5) * tuning.speed,
          r: c.r,
          g: c.g,
          b: c.b,
          gravity: tuning.gravity,
          life: tuning.life * (0.7 + Math.random() * 0.6),
          maxLife: tuning.life,
          size: tuning.size * (0.7 + Math.random() * 0.8),
        });
      }
    }
  }

  updateParticles(dt) {
    const alive = [];
    const positions = this.particlePositions;
    const colors = this.particleColors;
    const alphas = this.particleAlpha;
    const sizes = this.particleSize;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      alive.push(p);
    }
    this.particles = alive;
    for (let i = 0; i < this.particleMax; i += 1) {
      const p = alive[i];
      if (p === undefined) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      colors[i * 3] = p.r;
      colors[i * 3 + 1] = p.g;
      colors[i * 3 + 2] = p.b;
      alphas[i] = Math.min(1, p.life / (p.maxLife * 0.5));
      sizes[i] = p.size;
    }
    this.particleGeometry.attributes.position.needsUpdate = true;
    this.particleGeometry.attributes.color.needsUpdate = true;
    this.particleGeometry.attributes.aAlpha.needsUpdate = true;
    this.particleGeometry.attributes.aSize.needsUpdate = true;
  }

  buildHighlight() {
    const box = new THREE.BoxGeometry(1.005, 1.005, 1.005);
    const edges = new THREE.EdgesGeometry(box);
    this.highlight = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xfff3bf, transparent: true, opacity: 0.85 }));
    this.highlight.visible = false;
    this.scene.add(this.highlight);
  }

  setHighlight(target) {
    if (!target) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  }

  /** Place the camera at a player's eye; yaw and pitch use three.js's YXZ order. */
  follow(player) {
    const eye = player.eye();
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  }

  /** A free camera for title screens and screenshots. */
  poseCamera(position, look) {
    this.camera.position.set(position[0], position[1], position[2]);
    this.camera.lookAt(look[0], look[1], look[2]);
  }

  update(dt, game) {
    this.rebuildDirty();
    this.updateSaplings(game.growth, game.clock);
    for (let i = 0; i < this.crystalGlows.length; i += 1) {
      const crystal = this.world.crystals[i];
      const entry = this.crystalGlows[i];
      if (!crystal || crystal.taken) {
        entry.group.visible = false;
        continue;
      }
      entry.group.visible = true;
      entry.gem.rotation.y += dt * 1.1;
      entry.gem.position.y = Math.sin(game.clock * 1.6 + i) * 0.08;
      const pulse = 1 + Math.sin(game.clock * 2.4 + i) * 0.12;
      entry.sprite.scale.set(1.75 * pulse, 1.75 * pulse, 1);
      entry.sprite.material.opacity = 0.62 + Math.sin(game.clock * 2.4 + i) * 0.12;
    }
    for (const cloud of this.clouds) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > 150) cloud.group.position.x = -40;
    }
    this.updateParticles(dt);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }
}
