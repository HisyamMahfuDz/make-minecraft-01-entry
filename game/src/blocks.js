// Skybloom's block palette. Every block is a plain data record: what it looks
// like, whether it stops the player, whether it can be climbed, what it drops.

const HEX = (value) => `#${value.toString(16).padStart(6, '0')}`;

export const BLOCKS = {
  air: 0,
  grass: 1,
  soil: 2,
  stone: 3,
  wood: 4,
  leaf: 5,
  bloom: 6,
  crystal: 7,
  sand: 8,
  seed: 9,
};

export const DEFS = {
  1: {
    id: 1, key: 'grass', name: 'Grass', solid: true, climb: false, plantable: true,
    top: 0x7fd15f, side: 0x6fae51, bottom: 0x6b4a32, drop: 'grass',
  },
  2: {
    id: 2, key: 'soil', name: 'Soil', solid: true, climb: false, plantable: true,
    top: 0x8a5a38, side: 0x815335, bottom: 0x6b4a32, drop: 'soil',
  },
  3: {
    id: 3, key: 'stone', name: 'Stone', solid: true, climb: false, plantable: false,
    top: 0x9aa3b2, side: 0x848d9c, bottom: 0x6f7785, drop: 'stone',
  },
  4: {
    id: 4, key: 'wood', name: 'Bloomwood', solid: true, climb: true, plantable: false,
    top: 0xc5a06b, side: 0xa97e4e, bottom: 0x8f6a40, drop: 'wood',
  },
  5: {
    id: 5, key: 'leaf', name: 'Leaves', solid: true, climb: false, plantable: false,
    top: 0x79d377, side: 0x5fbb66, bottom: 0x4f9f58, drop: 'leaf',
  },
  6: {
    id: 6, key: 'bloom', name: 'Bloom', solid: false, climb: false, plantable: false,
    top: 0xff9ecb, side: 0xff8cc0, bottom: 0xe4739f, drop: 'bloom',
  },
  7: {
    id: 7, key: 'crystal', name: 'Crystal', solid: true, climb: false, plantable: false,
    top: 0xa9f2ff, side: 0x7fdcff, bottom: 0x5ec3ef, drop: 'crystal',
  },
  8: {
    id: 8, key: 'sand', name: 'Sand', solid: true, climb: false, plantable: true,
    top: 0xf3e2a8, side: 0xe6d094, bottom: 0xcbb277, drop: 'sand',
  },
  9: {
    id: 9, key: 'seed', name: 'Seedling', solid: false, climb: false, plantable: false,
    top: 0xb4ef7f, side: 0x9bdd6a, bottom: 0x84c457, drop: 'seed',
  },
};

for (const def of Object.values(DEFS)) {
  def.css = { top: HEX(def.top), side: HEX(def.side), bottom: HEX(def.bottom) };
}

const BY_KEY = {};
for (const def of Object.values(DEFS)) BY_KEY[def.key] = def;

export function blockDef(id) {
  return DEFS[id] ?? null;
}

export function blockId(key) {
  return BY_KEY[key]?.id ?? 0;
}

export function isSolid(id) {
  return Boolean(DEFS[id]?.solid);
}

export function isPlantable(id) {
  return Boolean(DEFS[id]?.plantable);
}

export function isClimbable(id) {
  return Boolean(DEFS[id]?.climb);
}

export function blockName(id) {
  return DEFS[id]?.name ?? 'Air';
}

export function blockCss(key) {
  return BY_KEY[key]?.css.side ?? '#888';
}

// Face order: +x, -x, +y, -y, +z, -z.
export const FACES = [
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.82 },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.78 },
  { normal: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.58 },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.7 },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.66 },
];

const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));

export function srgbToLinear(value) {
  return toLinear(value);
}

export function faceColor(def, normal, jitter = 1) {
  const axis = normal[1] > 0 ? 'top' : normal[1] < 0 ? 'bottom' : 'side';
  const base = def[axis];
  const r = toLinear(Math.min(255, ((base >> 16) & 255) * jitter) / 255);
  const g = toLinear(Math.min(255, ((base >> 8) & 255) * jitter) / 255);
  const b = toLinear(Math.min(255, (base & 255) * jitter) / 255);
  return [r, g, b];
}
