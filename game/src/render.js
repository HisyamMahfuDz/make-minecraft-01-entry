// Everything the player sees. Builds one merged mesh per 16^3 chunk (with baked
// face shading and vertex AO), then the sky, sun, drifting clouds, sunshard
// gems, sapling props, particles and the targeted-block highlight.

import { BLOCKS, AIR, CRYSTAL, ATLAS, tileUV, makeAtlasCanvas, isSolid } from './blocks.js';
import { hash3 } from './random.js';
import { CLOUDS } from './config.js';

const THREE = window.THREE;
const CHUNK = 16;

// Six faces, each corner in the same winding order so a single index pattern
// makes both triangles. UVs are assigned bottom-left, bottom-right, top-right,
// top-left.
const FACES = [
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], shade: 0.83, tile: 1 },
  { n: [-1, 0, 0], corners: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]], shade: 0.78, tile: 1 },
  { n: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], shade: 1.0, tile: 0 },
  { n: [0, -1, 0], corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]], shade: 0.58, tile: 2 },
  { n: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9, tile: 1 },
  { n: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.86, tile: 1 },
];

const UV_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_STEPS = [0.5, 0.68, 0.85, 1.0];

function cornerAO(world, bx, by, bz, face, corner) {
  const ax = face.n[0] !== 0 ? 1 : 0;
  const ay = face.n[1] !== 0 ? 1 : 0;
  const az = face.n[2] !== 0 ? 1 : 0;
  const axes = [0, 1, 2].filter((a) => [ax, ay, az][a] === 0);
  const signs = axes.map((a) => (corner[a] ? 1 : -1));
  const cells = [];
  // Side one.
  cells.push([
    bx + face.n[0] + (axes[0] === 0 ? signs[0] : 0),
    by + face.n[1] + (axes[0] === 1 ? signs[0] : 0),
    bz + face.n[2] + (axes[0] === 2 ? signs[0] : 0),
  ]);
  // Side two.
  cells.push([
    bx + face.n[0] + (axes[1] === 0 ? signs[1] : 0),
    by + face.n[1] + (axes[1] === 1 ? signs[1] : 0),
    bz + face.n[2] + (axes[1] === 2 ? signs[1] : 0),
  ]);
  // Diagonal.
  cells.push([
    bx + face.n[0] + (axes[0] === 0 ? signs[0] : 0) + (axes[1] === 0 ? signs[1] : 0),
    by + face.n[1] + (axes[0] === 1 ? signs[0] : 0) + (axes[1] === 1 ? signs[1] : 0),
    bz + face.n[2] + (axes[0] === 2 ? signs[0] : 0) + (axes[1] === 2 ? signs[1] : 0),
  ]);
  const s1 = isSolid(world.getBlock(...cells[0])) ? 1 : 0;
  const s2 = isSolid(world.getBlock(...cells[1])) ? 1 : 0;
  if (s1 && s2) return 0;
  const c = isSolid(world.getBlock(...cells[2])) ? 1 : 0;
  return 3 - (s1 + s2 + c);
}

export function buildChunkGeometry(world, cx, cy, cz) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const baseX = cx * CHUNK;
  const baseY = cy * CHUNK;
  const baseZ = cz * CHUNK;

  for (let lx = 0; lx < CHUNK; lx++) {
    for (let ly = 0; ly < CHUNK; ly++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        const x = baseX + lx;
        const y = baseY + ly;
        const z = baseZ + lz;
        const id = world.getBlock(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (!def || def.hidden) continue;

        for (const face of FACES) {
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          if (isSolid(world.getBlock(nx, ny, nz))) continue;

          const tile = def.tiles[face.tile];
          const uv = tileUV(tile);
          const variation = 0.93 + hash3(x, y, z) * 0.12;
          const vertexStart = positions.length / 3;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.n[0], face.n[1], face.n[2]);
            const uvc = UV_CORNERS[c];
            uvs.push(uvc[0] ? uv.u1 : uv.u0, uvc[1] ? uv.v1 : uv.v0);
            const ao = AO_STEPS[cornerAO(world, x, y, z, face, corner)];
            const value = Math.min(1.18, ao * face.shade * variation);
            colors.push(value, value, value);
          }
          indices.push(vertexStart, vertexStart + 1, vertexStart + 2);
          indices.push(vertexStart, vertexStart + 2, vertexStart + 3);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(200,248,255,0.95)');
  g.addColorStop(0.45, 'rgba(110,220,255,0.45)');
  g.addColorStop(1, 'rgba(80,190,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

class ParticleField {
  constructor(scene, max, additive) {
    this.max = max;
    this.cursor = 0;
    this.positions = new Float32Array(max * 3);
    this.pcolors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.ttl = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.pcolors, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: `
        attribute vec3 pcolor;
        attribute float size;
        attribute float alpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = pcolor;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (260.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float a = vAlpha * smoothstep(0.5, 0.15, d);
          gl_FragColor = vec4(vColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.geo = geo;
    scene.add(this.points);
  }

  emit(x, y, z, opts = {}) {
    const count = opts.count ?? 8;
    const color = new THREE.Color(opts.color ?? 0xffffff);
    for (let i = 0; i < count; i++) {
      const slot = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const i3 = slot * 3;
      const spread = opts.spread ?? 0.35;
      this.positions[i3] = x + (Math.random() - 0.5) * spread;
      this.positions[i3 + 1] = y + (Math.random() - 0.5) * spread;
      this.positions[i3 + 2] = z + (Math.random() - 0.5) * spread;
      const speed = (opts.speed ?? 1.5) * (0.45 + Math.random());
      const angle = Math.random() * Math.PI * 2;
      const lift = opts.up ?? 1;
      this.vel[i3] = Math.cos(angle) * speed * (opts.flat ?? 1);
      this.vel[i3 + 1] = lift * speed * (0.3 + Math.random());
      this.vel[i3 + 2] = Math.sin(angle) * speed * (opts.flat ?? 1);
      const shade = 0.8 + Math.random() * 0.4;
      this.pcolors[i3] = color.r * shade;
      this.pcolors[i3 + 1] = color.g * shade;
      this.pcolors[i3 + 2] = color.b * shade;
      this.sizes[slot] = (opts.size ?? 0.16) * (0.7 + Math.random() * 0.7);
      this.ttl[slot] = (opts.life ?? 1.1) * (0.7 + Math.random() * 0.6);
      this.life[slot] = this.ttl[slot];
      this.alphas[slot] = 1;
      this.gravity[slot] = opts.gravity ?? 3.2;
      this.drag[slot] = opts.drag ?? 1.6;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }

  update(dt) {
    let alive = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.alphas[i] !== 0) this.alphas[i] = 0;
        continue;
      }
      alive = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      this.vel[i3 + 1] -= this.gravity[i] * dt;
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= damp;
      this.vel[i3 + 2] *= damp;
      this.positions[i3] += this.vel[i3] * dt;
      this.positions[i3 + 1] += this.vel[i3 + 1] * dt;
      this.positions[i3 + 2] += this.vel[i3 + 2] * dt;
      this.alphas[i] = Math.max(0, this.life[i] / this.ttl[i]);
    }
    if (alive) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.alpha.needsUpdate = true;
    }
  }
}

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xbcd8ec);
    this.scene.fog = new THREE.Fog(0xc7ddec, 62, 230);

    this.camera = new THREE.PerspectiveCamera(74, 1, 0.06, 500);
    this.camera.rotation.order = 'YXZ';

    this.three = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.three.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.three.outputEncoding = THREE.sRGBEncoding;
    this.three.setSize(window.innerWidth, window.innerHeight, false);
    this.three.shadowMap.enabled = false;

    this.atlasCanvas = makeAtlasCanvas();
    this.atlasTexture = new THREE.CanvasTexture(this.atlasCanvas);
    this.atlasTexture.magFilter = THREE.NearestFilter;
    this.atlasTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.atlasTexture.generateMipmaps = true;
    this.atlasTexture.anisotropy = Math.min(8, this.three.capabilities.getMaxAnisotropy());
    this.atlasTexture.encoding = THREE.sRGBEncoding;
    this.atlasTexture.needsUpdate = true;

    this.blockMaterial = new THREE.MeshLambertMaterial({
      map: this.atlasTexture,
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    this.chunkMeshes = new Map();
    this.gemGroups = new Map();
    this.saplings = new Map();
    this.time = 0;
    this.cameraOverride = null;

    this.setupLights();
    this.setupSky();
    this.setupClouds();
    this.setupHighlight();
    this.dust = new ParticleField(this.scene, 700, false);
    this.spark = new ParticleField(this.scene, 500, true);
    this.glowTexture = glowTexture();

    this.buildAllChunks();
    this.buildGems();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xd7ecff, 0x4a5a45, 0.72);
    this.scene.add(hemi);
    const ambient = new THREE.AmbientLight(0xa8c4d8, 0.32);
    this.scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff1cf, 1.05);
    sun.position.set(48, 92, 34);
    this.scene.add(sun);
    const bounce = new THREE.DirectionalLight(0x9fc4e8, 0.24);
    bounce.position.set(-40, -18, -30);
    this.scene.add(bounce);
    this.sunLight = sun;
  }

  setupSky() {
    const skyGeo = new THREE.SphereGeometry(360, 28, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x3f80c4) },
        midColor: { value: new THREE.Color(0x9fcbe8) },
        bottomColor: { value: new THREE.Color(0xe7f3fa) },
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
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        varying vec3 vWorld;
        void main() {
          float h = normalize(vWorld).y;
          vec3 c = mix(bottomColor, midColor, smoothstep(-0.05, 0.28, h));
          c = mix(c, topColor, smoothstep(0.2, 0.85, h));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    const sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: 0xfff4d0,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    sunGlow.scale.set(70, 70, 1);
    sunGlow.position.set(120, 170, -150);
    this.scene.add(sunGlow);
    this.sunSprite = sunGlow;
  }

  setupClouds() {
    const puffsPerCloud = 4;
    const count = CLOUDS.count * puffsPerCloud;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({
      color: 0xf7fcff,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });
    this.cloudMesh = new THREE.InstancedMesh(geo, mat, count);
    this.cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cloudMesh.frustumCulled = false;
    this.clouds = [];
    const dummy = new THREE.Object3D();
    let slot = 0;
    for (let i = 0; i < CLOUDS.count; i++) {
      const cloud = {
        x: (Math.random() - 0.5) * CLOUDS.spread * 2,
        y: CLOUDS.minY + Math.random() * (CLOUDS.maxY - CLOUDS.minY),
        z: (Math.random() - 0.5) * CLOUDS.spread * 2 - 20,
        speed: CLOUDS.drift * (0.4 + Math.random() * 0.9),
        puffs: [],
      };
      for (let p = 0; p < puffsPerCloud; p++) {
        cloud.puffs.push({
          ox: (p - 1.5) * (1.6 + Math.random()),
          oy: (Math.random() - 0.4) * 0.8,
          oz: (Math.random() - 0.5) * 2.4,
          sx: 2.6 + Math.random() * 3.4,
          sy: 0.8 + Math.random() * 0.6,
          sz: 2.0 + Math.random() * 2.4,
        });
      }
      cloud.slots = cloud.puffs.map(() => slot++);
      this.clouds.push(cloud);
    }
    this.cloudDummy = dummy;
    this.cloudMesh.count = slot;
    this.scene.add(this.cloudMesh);
    this.updateClouds(0);
  }

  updateClouds(dt) {
    const dummy = this.cloudDummy;
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * dt;
      if (cloud.x > CLOUDS.spread) cloud.x -= CLOUDS.spread * 2;
      cloud.puffs.forEach((puff, i) => {
        dummy.position.set(cloud.x + puff.ox, cloud.y + puff.oy, cloud.z + puff.oz);
        dummy.scale.set(puff.sx, puff.sy, puff.sz);
        dummy.rotation.y = 0;
        dummy.updateMatrix();
        this.cloudMesh.setMatrixAt(cloud.slots[i], dummy.matrix);
      });
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  setupHighlight() {
    this.highlight = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.006, 1.006, 1.006),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      })
    );
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008)),
      new THREE.LineBasicMaterial({ color: 0x1b2a33, transparent: true, opacity: 0.5 })
    );
    this.highlight.add(box, edges);
    this.highlight.visible = false;
    this.highlight.renderOrder = 2;
    this.scene.add(this.highlight);
  }

  buildAllChunks() {
    for (const key of this.chunkMeshes.keys()) {
      const mesh = this.chunkMeshes.get(key);
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunkMeshes.clear();
    for (const chunk of this.world.chunks.values()) {
      const geo = buildChunkGeometry(this.world, chunk.cx, chunk.cy, chunk.cz);
      if (geo.getAttribute('position').count === 0) {
        geo.dispose();
        continue;
      }
      const mesh = new THREE.Mesh(geo, this.blockMaterial);
      mesh.frustumCulled = true;
      mesh.userData.chunk = chunk.key;
      this.scene.add(mesh);
      this.chunkMeshes.set(chunk.key, mesh);
    }
    this.world.dirty.clear();
  }

  syncChunks(budget = 6) {
    let done = 0;
    for (const key of [...this.world.dirty]) {
      if (done >= budget) break;
      this.world.dirty.delete(key);
      done++;
      const old = this.chunkMeshes.get(key);
      if (old) {
        this.scene.remove(old);
        old.geometry.dispose();
        this.chunkMeshes.delete(key);
      }
      const chunk = this.world.chunks.get(key);
      if (!chunk) continue;
      const geo = buildChunkGeometry(this.world, chunk.cx, chunk.cy, chunk.cz);
      if (geo.getAttribute('position').count === 0) {
        geo.dispose();
        continue;
      }
      const mesh = new THREE.Mesh(geo, this.blockMaterial);
      mesh.userData.chunk = key;
      this.scene.add(mesh);
      this.chunkMeshes.set(key, mesh);
    }
  }

  buildGems() {
    for (const group of this.gemGroups.values()) this.scene.remove(group);
    this.gemGroups.clear();
    for (const shard of this.world.shards) {
      if (this.world.getBlock(shard.x, shard.y, shard.z) !== CRYSTAL) continue;
      const group = new THREE.Group();
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.36, 0),
        new THREE.MeshPhongMaterial({
          color: 0xc8f7ff,
          emissive: 0x36bfe4,
          emissiveIntensity: 0.85,
          shininess: 120,
          flatShading: true,
          transparent: true,
          opacity: 0.96,
        })
      );
      gem.scale.set(1, 1.6, 1);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTexture,
          color: 0x9fe9ff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(2.1, 2.1, 1);
      group.add(gem, glow);
      group.position.set(shard.x + 0.5, shard.y + 0.5, shard.z + 0.5);
      group.userData.shard = shard.key;
      group.userData.gem = gem;
      this.scene.add(group);
      this.gemGroups.set(shard.key, group);
    }
  }

  removeGem(key) {
    const group = this.gemGroups.get(key);
    if (group) {
      this.scene.remove(group);
      this.gemGroups.delete(key);
    }
  }

  addSapling(key, x, y, z) {
    const group = new THREE.Group();
    const stemMat = new THREE.MeshLambertMaterial({ color: 0x7c8f45 });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x58a84f });
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.09), stemMat);
    stem.position.y = 0.3;
    const leafA = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.16), leafMat);
    leafA.position.set(0.12, 0.55, 0);
    leafA.rotation.z = -0.4;
    const leafB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.16), leafMat);
    leafB.position.set(-0.12, 0.7, 0);
    leafB.rotation.z = 0.4;
    const bud = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshPhongMaterial({ color: 0xffa8cd, emissive: 0xa83a68, emissiveIntensity: 0.5 })
    );
    bud.position.y = 0.82;
    group.add(stem, leafA, leafB, bud);
    group.position.set(x, y, z);
    group.userData.bud = bud;
    group.userData.phase = Math.random() * 6.28;
    this.scene.add(group);
    this.saplings.set(key, group);
    return group;
  }

  setSaplingProgress(key, progress) {
    const group = this.saplings.get(key);
    if (!group) return;
    // Once the trunk is up, the little sprout should get out of the way.
    group.visible = progress < 0.55;
    const s = 0.6 + Math.min(1, progress) * 1.1;
    group.scale.setScalar(s);
  }

  removeSapling(key) {
    const group = this.saplings.get(key);
    if (group) {
      this.scene.remove(group);
      this.saplings.delete(key);
    }
  }

  burstBlock(x, y, z, id) {
    const def = BLOCKS[id];
    const color = def && def.id === 1 ? 0x6dbb4d : def && def.id === 4 ? 0xa97845 : 0x9a8f7d;
    this.dust.emit(x + 0.5, y + 0.5, z + 0.5, {
      count: 18,
      color,
      speed: 2.4,
      size: 0.13,
      life: 0.75,
      spread: 0.7,
      gravity: 9,
      drag: 2.2,
    });
  }

  placePuff(x, y, z) {
    this.dust.emit(x, y, z, {
      count: 7,
      color: 0xe8e2cf,
      speed: 0.8,
      size: 0.08,
      life: 0.45,
      spread: 0.5,
      gravity: 1.2,
    });
  }

  leafBurst(x, y, z, color = 0x6cbe5e) {
    this.dust.emit(x, y, z, {
      count: 5,
      color,
      speed: 1.1,
      size: 0.12,
      life: 1.6,
      spread: 0.6,
      gravity: 2.0,
      drag: 1.2,
    });
  }

  sparkleBurst(x, y, z) {
    this.spark.emit(x, y, z, {
      count: 26,
      color: 0xa9f0ff,
      speed: 2.6,
      up: 1.4,
      flat: 1,
      size: 0.16,
      life: 0.95,
      spread: 0.3,
      gravity: 1.2,
      drag: 1.4,
    });
  }

  update(dt, target) {
    this.time += dt;
    this.updateClouds(dt);
    for (const group of this.gemGroups.values()) {
      const gem = group.userData.gem;
      gem.rotation.y += dt * 1.5;
      group.position.y += Math.sin(this.time * 1.7 + group.position.x) * dt * 0.11;
    }
    for (const group of this.saplings.values()) {
      const phase = group.userData.phase;
      group.userData.bud.rotation.y += dt * 1.2;
      group.rotation.z = Math.sin(this.time * 1.4 + phase) * 0.045;
    }
    if (target) {
      this.highlight.visible = true;
      this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    } else {
      this.highlight.visible = false;
    }
    this.dust.update(dt);
    this.spark.update(dt);
    this.three.render(this.scene, this.camera);
  }

  // Swap in a fresh world after a restart: drop every chunk mesh, gem and
  // sapling, then rebuild from the new voxel data.
  resetWorld(world) {
    this.world = world;
    for (const mesh of this.chunkMeshes.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunkMeshes.clear();
    for (const group of this.gemGroups.values()) this.scene.remove(group);
    this.gemGroups.clear();
    for (const group of this.saplings.values()) this.scene.remove(group);
    this.saplings.clear();
    this.buildAllChunks();
    this.buildGems();
  }

  // Position the real camera from the player, or from a staged shot pose.
  applyCamera(pose) {
    this.camera.position.set(pose.x, pose.y, pose.z);
    this.camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.three.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    for (const mesh of this.chunkMeshes.values()) mesh.geometry.dispose();
    this.chunkMeshes.clear();
    this.blockMaterial.dispose();
    this.atlasTexture.dispose();
    this.three.dispose();
  }
}
