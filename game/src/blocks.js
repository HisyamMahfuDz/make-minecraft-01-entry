// Block catalogue and the procedural pixel atlas. Eight original block types,
// each with its own painted 16x16 tiles: no external images, no Minecraft assets.

const TILE = 16;
const COLS = 8;
const ROWS = 4;
const WIDTH = TILE * COLS;
const HEIGHT = TILE * ROWS;

export const ATLAS = { tile: TILE, cols: COLS, rows: ROWS, width: WIDTH, height: HEIGHT };

export const AIR = 0;
export const GRASS = 1;
export const SOIL = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAF = 5;
export const BLOOM = 6;
export const CRYSTAL = 7;
export const SAND = 8;

// Order matters: BLOCKS is indexed by block id.
export const BLOCKS = [
  { id: AIR, key: 'air', name: 'Air', solid: false },
  { id: GRASS, key: 'grass', name: 'Grass', solid: true, tiles: [0, 1, 2], climbs: false },
  { id: SOIL, key: 'soil', name: 'Soil', solid: true, tiles: [2, 2, 2] },
  { id: STONE, key: 'stone', name: 'Stone', solid: true, tiles: [3, 3, 3] },
  { id: WOOD, key: 'wood', name: 'Living Wood', solid: true, tiles: [5, 4, 5], climbs: true },
  { id: LEAF, key: 'leaf', name: 'Leaf', solid: true, tiles: [6, 6, 6], climbs: true },
  { id: BLOOM, key: 'bloom', name: 'Bloom', solid: true, tiles: [7, 7, 7], climbs: true, glow: true },
  { id: CRYSTAL, key: 'crystal', name: 'Sunshard', solid: true, tiles: [9, 9, 9], hidden: true },
  { id: SAND, key: 'sand', name: 'Sand', solid: true, tiles: [8, 8, 8] },
];

export const BLOCK_BY_KEY = Object.fromEntries(BLOCKS.map((b) => [b.key, b.id]));

export function isSolid(id) {
  const b = BLOCKS[id];
  return !!(b && b.solid);
}

export function climbs(id) {
  const b = BLOCKS[id];
  return !!(b && b.climbs);
}

export function blockName(id) {
  return BLOCKS[id] ? BLOCKS[id].name : 'Air';
}

// Facets of the atlas. A handful of painterly helpers keep tiles readable at a
// distance: speckles for rock and soil, stripes for wood, petals for bloom.
function speckle(ctx, x, y, rng, colors, count) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    const px = x + Math.floor(rng() * TILE);
    const py = y + Math.floor(rng() * TILE);
    const w = rng() < 0.35 ? 2 : 1;
    const h = rng() < 0.35 ? 2 : 1;
    ctx.fillRect(px, py, w, h);
  }
}

function paintTile(ctx, index, painter, seed) {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  const x = col * TILE;
  const y = row * TILE;
  let s = seed;
  const rng = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, TILE, TILE);
  ctx.clip();
  painter(ctx, x, y, rng);
  ctx.restore();
}

export function paintAtlas(canvas) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  // 0 — grass top: sun-bleached green with darker clumps.
  paintTile(ctx, 0, (c, x, y, rng) => {
    c.fillStyle = '#6dbb4d';
    c.fillRect(x, y, TILE, TILE);
    speckle(c, x, y, rng, ['#5aa63e', '#7fce5c', '#4f9638', '#8ad86a'], 46);
    c.fillStyle = '#8ddf6f';
    c.fillRect(x + 2, y + 3, 2, 1);
    c.fillRect(x + 10, y + 9, 3, 1);
  }, 101);

  // 1 — grass side: soil with a ragged green cap.
  paintTile(ctx, 1, (c, x, y, rng) => {
    c.fillStyle = '#8a5a35';
    c.fillRect(x, y, TILE, TILE);
    speckle(c, x, y, rng, ['#744a2a', '#9c6a3f', '#663f22'], 40);
    c.fillStyle = '#6dbb4d';
    c.fillRect(x, y, TILE, 4);
    for (let i = 0; i < TILE; i += 2) {
      const dip = rng() < 0.5 ? 2 : 0;
      c.fillRect(x + i, y + 4, 2, 1 + dip);
    }
    c.fillStyle = '#8ddf6f';
    c.fillRect(x + 3, y + 1, 2, 1);
    c.fillRect(x + 11, y + 2, 2, 1);
  }, 202);

  // 2 — soil.
  paintTile(ctx, 2, (c, x, y, rng) => {
    c.fillStyle = '#8a5a35';
    c.fillRect(x, y, TILE, TILE);
    speckle(c, x, y, rng, ['#744a2a', '#9c6a3f', '#663f22', '#a87548'], 56);
    c.fillStyle = '#5d3a20';
    c.fillRect(x + 4, y + 12, 3, 1);
    c.fillRect(x + 11, y + 5, 2, 1);
  }, 303);

  // 3 — stone.
  paintTile(ctx, 3, (c, x, y, rng) => {
    c.fillStyle = '#8d939c';
    c.fillRect(x, y, TILE, TILE);
    speckle(c, x, y, rng, ['#767d87', '#a5abb4', '#69707a', '#b6bcc4'], 52);
    c.strokeStyle = '#666c76';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x + 2, y + 11);
    c.lineTo(x + 7, y + 9);
    c.lineTo(x + 9, y + 4);
    c.stroke();
  }, 404);

  // 4 — wood side: bark stripes.
  paintTile(ctx, 4, (c, x, y, rng) => {
    c.fillStyle = '#8a6038';
    c.fillRect(x, y, TILE, TILE);
    for (let i = 0; i < TILE; i += 3) {
      c.fillStyle = rng() < 0.5 ? '#754d2b' : '#a17244';
      c.fillRect(x + i, y, 1 + Math.floor(rng() * 2), TILE);
    }
    speckle(c, x, y, rng, ['#5f3d22', '#b38253'], 18);
  }, 505);

  // 5 — wood top: rings.
  paintTile(ctx, 5, (c, x, y, rng) => {
    c.fillStyle = '#a97845';
    c.fillRect(x, y, TILE, TILE);
    c.strokeStyle = '#7c5330';
    c.lineWidth = 1;
    for (let r = 2; r < 8; r += 2) {
      c.beginPath();
      c.ellipse(x + 8, y + 8, r + 0.5, r * 0.8 + 0.5, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#c79a63';
    c.fillRect(x + 7, y + 7, 2, 2);
    speckle(c, x, y, rng, ['#8a6038'], 8);
  }, 606);

  // 6 — leaf: clumped, slightly translucent-looking foliage.
  paintTile(ctx, 6, (c, x, y, rng) => {
    c.fillStyle = '#3f8f3b';
    c.fillRect(x, y, TILE, TILE);
    for (let i = 0; i < 34; i++) {
      c.fillStyle = ['#2f7530', '#58a84f', '#246628', '#6cbe5e'][Math.floor(rng() * 4)];
      const px = x + Math.floor(rng() * TILE);
      const py = y + Math.floor(rng() * TILE);
      c.fillRect(px, py, 2, 2);
    }
    c.fillStyle = '#7ed06c';
    c.fillRect(x + 4, y + 4, 1, 2);
    c.fillRect(x + 11, y + 10, 1, 2);
  }, 707);

  // 7 — bloom: a bright flower-face on deep green, the signature "living" tile.
  paintTile(ctx, 7, (c, x, y, rng) => {
    c.fillStyle = '#2d6b34';
    c.fillRect(x, y, TILE, TILE);
    const petal = ['#e2538f', '#f07ab0', '#c93d79', '#ff9cc8'];
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const px = x + 8 + Math.cos(angle) * 4.2;
      const py = y + 8 + Math.sin(angle) * 4.2;
      c.fillStyle = petal[i % petal.length];
      c.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 5);
    }
    c.fillStyle = '#ffd166';
    c.fillRect(x + 6, y + 6, 4, 4);
    c.fillStyle = '#fff1b8';
    c.fillRect(x + 7, y + 7, 2, 2);
    speckle(c, x, y, rng, ['#3d8442', '#245a29'], 12);
  }, 808);

  // 8 — sand.
  paintTile(ctx, 8, (c, x, y, rng) => {
    c.fillStyle = '#e3d29c';
    c.fillRect(x, y, TILE, TILE);
    speckle(c, x, y, rng, ['#cbb87f', '#f0e2b4', '#b9a56d'], 44);
    c.fillStyle = '#f7ecc9';
    c.fillRect(x + 6, y + 4, 2, 1);
  }, 909);

  // 9 — crystal (the atlas tile behind a sunshard; the gem itself is 3D).
  paintTile(ctx, 9, (c, x, y) => {
    c.fillStyle = '#7fe6ff';
    c.fillRect(x, y, TILE, TILE);
    c.fillStyle = '#d6fbff';
    c.beginPath();
    c.moveTo(x + 8, y + 1);
    c.lineTo(x + 14, y + 8);
    c.lineTo(x + 8, y + 15);
    c.lineTo(x + 2, y + 8);
    c.closePath();
    c.fill();
    c.fillStyle = '#3ec3e8';
    c.beginPath();
    c.moveTo(x + 8, y + 1);
    c.lineTo(x + 8, y + 15);
    c.lineTo(x + 2, y + 8);
    c.closePath();
    c.fill();
  }, 111);

  return ctx;
}

export function makeAtlasCanvas() {
  const canvas = document.createElement('canvas');
  paintAtlas(canvas);
  return canvas;
}

const INSET = 0.6 / WIDTH;
const INSET_Y = 0.6 / HEIGHT;

// UVs for one tile, with a hair of inset to stop atlas bleeding at distance.
export function tileUV(index) {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  const u0 = (col * TILE) / WIDTH + INSET;
  const u1 = ((col + 1) * TILE) / WIDTH - INSET;
  const v1 = 1 - (row * TILE) / HEIGHT - INSET_Y;
  const v0 = 1 - ((row + 1) * TILE) / HEIGHT + INSET_Y;
  return { u0, v0, u1, v1 };
}
