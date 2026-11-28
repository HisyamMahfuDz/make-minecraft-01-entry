// The eight living blocks of Skybloom and the little painted atlas that gives them their faces.
// Nothing here touches the world: it says what a block is and how it looks.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const WOOD = 5;
export const LEAVES = 6;
export const BLOOM = 7;
export const CRYSTAL = 8;

/** Atlas columns: sixteen 16-pixel tiles in a row. */
export const TILE = 16;
export const ATLAS_COLUMNS = 16;

export const TILES = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  sand: 4,
  woodSide: 5,
  woodTop: 6,
  leaves: 7,
  bloom: 8,
  crystal: 9,
};

/**
 * Every block kind: its name, its colour, whether it stops the player, and which atlas tile each face
 * uses. Bloom and crystal glow: they are drawn brighter than the light falling on them.
 */
export const BLOCKS = [
  { id: AIR, name: 'Air', solid: false, color: '#000000', tiles: null },
  { id: GRASS, name: 'Grass', solid: true, color: '#6fcf5f', glow: false, tiles: { up: TILES.grassTop, side: TILES.grassSide, down: TILES.dirt } },
  { id: DIRT, name: 'Soil', solid: true, color: '#8b5b39', glow: false, tiles: { up: TILES.dirt, side: TILES.dirt, down: TILES.dirt } },
  { id: STONE, name: 'Stone', solid: true, color: '#8e97a8', glow: false, tiles: { up: TILES.stone, side: TILES.stone, down: TILES.stone } },
  { id: SAND, name: 'Sand', solid: true, color: '#e7d49a', glow: false, tiles: { up: TILES.sand, side: TILES.sand, down: TILES.sand } },
  { id: WOOD, name: 'Bloomwood', solid: true, color: '#82583a', glow: false, tiles: { up: TILES.woodTop, side: TILES.woodSide, down: TILES.woodTop } },
  { id: LEAVES, name: 'Leaves', solid: true, color: '#3fa65c', glow: false, tiles: { up: TILES.leaves, side: TILES.leaves, down: TILES.leaves } },
  { id: BLOOM, name: 'Bloom', solid: true, color: '#ff7fd2', glow: true, tiles: { up: TILES.bloom, side: TILES.bloom, down: TILES.bloom } },
  { id: CRYSTAL, name: 'Sunshard', solid: true, color: '#8ff2ff', glow: true, tiles: { up: TILES.crystal, side: TILES.crystal, down: TILES.crystal } },
];

/** The nine blocks that fill the sky (air is the tenth entry above and is never placed by hand). */
export const SOLID_BLOCKS = BLOCKS.slice(1);

/** The six blocks in the pouch, in hotbar order. */
export const HOTBAR = [GRASS, DIRT, STONE, SAND, WOOD, LEAVES];

/** The atlas tile a block shows on the given face ('up', 'down', 'side'). */
export function tileFor(block, face) {
  const tiles = BLOCKS[block].tiles;
  if (tiles === null) return 0;
  if (face === 'up') return tiles.up;
  if (face === 'down') return tiles.down;
  return tiles.side;
}

/** Deterministic value noise for painting, in [0, 1). */
function paintNoise(x, y, salt) {
  let h = Math.imul(x + salt * 17, 374761393) ^ Math.imul(y - salt * 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Fill a 16-pixel tile, then drop a seeded scatter of lighter and darker pixels over it. */
function speckle(ctx, col, base, light, dark, salt, count = 46) {
  const ox = col * TILE;
  ctx.fillStyle = base;
  ctx.fillRect(ox, 0, TILE, TILE);
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(paintNoise(i, 1, salt) * TILE);
    const y = Math.floor(paintNoise(i, 2, salt) * TILE);
    ctx.fillStyle = paintNoise(i, 3, salt) > 0.45 ? light : dark;
    ctx.fillRect(ox + x, y, 1, 1);
  }
}

/** Paint one 16 by 16 tile of the atlas. */
function paintTile(ctx, col) {
  const ox = col * TILE;
  const line = (x1, y1, x2, y2, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox + x1 + 0.5, y1 + 0.5);
    ctx.lineTo(ox + x2 + 0.5, y2 + 0.5);
    ctx.stroke();
  };

  if (col === TILES.grassTop) {
    speckle(ctx, col, '#6fcf5f', '#8bea77', '#4ea344', 101);
  } else if (col === TILES.grassSide) {
    speckle(ctx, col, '#8b5b39', '#a06a43', '#6e4529', 102, 30);
    ctx.fillStyle = '#6fcf5f';
    ctx.fillRect(ox, 0, TILE, 4);
    ctx.fillStyle = '#58b34c';
    ctx.fillRect(ox, 4, TILE, 1);
    for (let x = 0; x < TILE; x += 1) {
      if (paintNoise(x, 4, 103) > 0.55) ctx.fillRect(ox + x, 5, 1, 2);
    }
  } else if (col === TILES.dirt) {
    speckle(ctx, col, '#8b5b39', '#a46c45', '#6b4127', 104);
  } else if (col === TILES.stone) {
    speckle(ctx, col, '#8e97a8', '#a6aebd', '#747d8d', 105, 58);
    line(2, 11, 7, 8, '#6d7686');
    line(7, 8, 12, 10, '#6d7686');
    line(10, 3, 13, 6, '#aab2c0');
  } else if (col === TILES.sand) {
    speckle(ctx, col, '#e7d49a', '#f4e6b7', '#cdb97e', 106, 38);
  } else if (col === TILES.woodSide) {
    ctx.fillStyle = '#82583a';
    ctx.fillRect(ox, 0, TILE, TILE);
    ctx.fillStyle = '#744d31';
    for (let x = 2; x < TILE; x += 4) ctx.fillRect(ox + x, 0, 1, TILE);
    ctx.fillStyle = '#95694a';
    for (const [x, y, h] of [[4, 3, 5], [9, 8, 6], [13, 1, 4], [6, 11, 4], [11, 2, 3]]) ctx.fillRect(ox + x, y, 1, h);
  } else if (col === TILES.woodTop) {
    ctx.fillStyle = '#a3743f';
    ctx.fillRect(ox, 0, TILE, TILE);
    ctx.strokeStyle = '#7d5730';
    for (let r = 2; r <= 6; r += 2) {
      ctx.beginPath();
      ctx.arc(ox + 8, 8, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#6f4c2a';
    ctx.fillRect(ox + 7, 7, 2, 2);
  } else if (col === TILES.leaves) {
    speckle(ctx, col, '#3fa65c', '#64c87d', '#267a41', 107, 70);
    ctx.fillStyle = '#1f6d38';
    for (const [x, y] of [[3, 4], [11, 3], [7, 9], [13, 12], [2, 12]]) ctx.fillRect(ox + x, y, 2, 2);
  } else if (col === TILES.bloom) {
    speckle(ctx, col, '#ff7fd2', '#ffb7e7', '#e253ac', 108, 30);
    ctx.fillStyle = '#ffe3f5';
    ctx.fillRect(ox + 6, 6, 4, 4);
    ctx.fillRect(ox + 7, 5, 2, 6);
    ctx.fillRect(ox + 5, 7, 6, 2);
    ctx.fillStyle = '#fff6b0';
    ctx.fillRect(ox + 7, 7, 2, 2);
  } else if (col === TILES.crystal) {
    speckle(ctx, col, '#8ff2ff', '#d8fcff', '#4bc9e8', 109, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + 4, 3, 1, 10);
    ctx.fillRect(ox + 11, 5, 1, 7);
    ctx.fillRect(ox + 7, 1, 2, 3);
    ctx.fillStyle = '#bff8ff';
    ctx.fillRect(ox + 2, 9, 2, 5);
    ctx.fillRect(ox + 12, 2, 2, 3);
  }
}

/** Paint the whole atlas: sixteen tiles in a row, on a canvas the renderer turns into a texture. */
export function buildAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let col = 0; col < ATLAS_COLUMNS; col += 1) paintTile(ctx, col);
  return canvas;
}
