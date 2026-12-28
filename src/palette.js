import { ALL_STOLEN, COLOR_BITS, COLORS } from './constants.js';

/**
 * Full-color role table. Stolen roles resolve to drained variants via
 * precomputed maps keyed by paletteMask — never per-pixel every frame.
 */
export const FULL_ROLES = {
  red: '#c23a2b',
  redDark: '#8a281c',
  redLight: '#e07060',
  blue: '#2a4f9a',
  blueDark: '#1a3266',
  blueLight: '#5a7ec4',
  green: '#2f6b45',
  greenDark: '#1e4630',
  greenLight: '#5a9a6a',
  ivory: '#f0e6d0',
  ivoryDark: '#d4c4a0',
  ivoryLight: '#fff8e8',
  wood: '#6b4a32',
  woodLight: '#8a6540',
  floor: '#c4a078',
  floorLight: '#dcc09a',
  wall: '#f2ebe0',
  wallShadow: '#d4c4a8',
  frame: '#b8943a',
  frameDark: '#7a6220',
  carpet: '#a82820',
  water: '#2a5a9a',
  waterShallow: '#6a9aba',
  plant: '#3a7a48',
  plantDead: '#6a5a48',
  wax: '#c84030',
  ink: '#1a1410',
  // Player darker + colder than guard so mono silhouettes stay distinct
  player: '#1e1a18',
  guard: '#4a4650',
  gold: '#d4a84a',
  vignette: '#0a0806',
};

/** Drained replacements when that hue is stolen. */
export const DRAINED = {
  red: '#6a5a50',
  redDark: '#4a4038',
  redLight: '#8a7a70',
  blue: '#5a5a62',
  blueDark: '#3a3a42',
  blueLight: '#7a7a82',
  green: '#5a5850',
  greenDark: '#3e3c36',
  greenLight: '#726e64',
  ivory: '#4a4844',
  ivoryDark: '#343230',
  ivoryLight: '#5e5c58',
  carpet: '#5a5048',
  water: '#5a5a62',
  waterShallow: '#7a7a82',
  plant: '#6a5a48',
  wax: '#6a5a50',
};

const HUE_GROUPS = {
  red: ['red', 'redDark', 'redLight', 'carpet', 'wax'],
  blue: ['blue', 'blueDark', 'blueLight', 'water', 'waterShallow'],
  green: ['green', 'greenDark', 'greenLight', 'plant'],
  ivory: ['ivory', 'ivoryDark', 'ivoryLight'],
};

/** @type {Map<number, Record<string, string>>} */
const mapCache = new Map();

/**
 * @param {number} mask
 * @returns {Record<string, string>}
 */
export function buildPaletteMap(mask) {
  const cached = mapCache.get(mask);
  if (cached) return cached;

  /** @type {Record<string, string>} */
  const map = { ...FULL_ROLES };

  for (const color of COLORS) {
    if (mask & COLOR_BITS[color]) {
      for (const role of HUE_GROUPS[color]) {
        map[role] = DRAINED[role] ?? DRAINED[color] ?? '#5a5850';
      }
    }
  }

  // Ivory theft also darkens walls / ambient light pools.
  // Keep floorLight vs floor value gap so plank grain survives mono.
  if (mask & COLOR_BITS.ivory) {
    map.wall = '#3a3834';
    map.wallShadow = '#2a2824';
    map.floor = '#322c24';
    map.floorLight = '#52483c';
    map.wood = '#2e2820';
    map.woodLight = '#4e463a';
    map.player = '#141210';
    map.guard = '#5a565e';
  }

  mapCache.set(mask, Object.freeze(map));
  return map;
}

/**
 * @param {number} mask
 * @param {string} role
 */
export function resolveColor(mask, role) {
  return buildPaletteMap(mask)[role] ?? FULL_ROLES[role] ?? '#888888';
}

/**
 * @param {number} mask
 * @param {import('./constants.js').ColorId} color
 */
export function isStolen(mask, color) {
  return (mask & COLOR_BITS[color]) !== 0;
}

/**
 * @param {number} mask
 * @param {import('./constants.js').ColorId} color
 */
export function stealColor(mask, color) {
  return mask | COLOR_BITS[color];
}

/**
 * Ability flags derived from stolen palette.
 * @param {number} mask
 */
export function abilityFlags(mask) {
  return {
    ember: isStolen(mask, 'red'),
    tideStep: isStolen(mask, 'blue'),
    sprout: isStolen(mask, 'green'),
    lantern: isStolen(mask, 'ivory'),
    redBlind: isStolen(mask, 'red'),
    waterWalkable: isStolen(mask, 'blue'),
    plantsWithered: isStolen(mask, 'green'),
    darkWorld: isStolen(mask, 'ivory'),
  };
}

/**
 * @param {number} mask
 */
export function isMonochrome(mask) {
  return (mask & ALL_STOLEN) === ALL_STOLEN;
}

/**
 * Count of stolen colors (0–4).
 * @param {number} mask
 */
export function stolenCount(mask) {
  let n = 0;
  for (const c of COLORS) if (isStolen(mask, c)) n += 1;
  return n;
}

/**
 * Parse screenshot / debug URL state into a mask.
 * @param {string|null|undefined} state
 */
export function maskFromStateParam(state) {
  if (!state) return 0;
  switch (state.toLowerCase()) {
    case 'full':
      return 0;
    case 'nored':
      return COLOR_BITS.red;
    case 'mono':
      return ALL_STOLEN;
    default:
      return 0;
  }
}

export function clearPaletteCache() {
  mapCache.clear();
}
