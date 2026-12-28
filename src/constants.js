/** @typedef {'red'|'blue'|'green'|'ivory'} ColorId */

export const COLORS = /** @type {const} */ (['red', 'blue', 'green', 'ivory']);

/** Bit masks for palette theft state. */
export const COLOR_BITS = {
  red: 1,
  blue: 2,
  green: 4,
  ivory: 8,
};

export const ALL_STOLEN = COLOR_BITS.red | COLOR_BITS.blue | COLOR_BITS.green | COLOR_BITS.ivory;

export const COLOR_META = {
  red: {
    name: 'Vermillion',
    icon: 'triangle',
    pattern: 'stripes',
    pitch: 220,
    ability: 'EMBER',
    abilityKey: 'F',
  },
  blue: {
    name: 'Ultramarine',
    icon: 'droplet',
    pattern: 'waves',
    pitch: 330,
    ability: 'TIDE STEP',
    abilityKey: 'Shift',
  },
  green: {
    name: 'Viridian',
    icon: 'leaf',
    pattern: 'dots',
    pitch: 440,
    ability: 'SPROUT',
    abilityKey: 'F',
  },
  ivory: {
    name: 'Ivory',
    icon: 'star',
    pattern: 'rings',
    pitch: 550,
    ability: 'LANTERN',
    abilityKey: 'auto',
  },
};

export const PLAYER_SPEED = 165;
/** Accel toward max speed (px/s²) — weight without changing top speed. */
export const PLAYER_ACCEL = 920;
/** Decel when no input (px/s²). */
export const PLAYER_FRICTION = 1400;
export const PLAYER_RADIUS = 12;
export const DASH_SPEED = 500;
export const DASH_DURATION = 0.26;
export const DASH_COOLDOWN = 0.85;
/** Brief sim freeze on steal / caught (seconds of game time). */
export const HITSTOP_STEAL = 0.055;
export const HITSTOP_CAUGHT = 0.08;

export const GUARD_SPEED = 70;
export const GUARD_SPEED_FINALE = 95;
export const VISION_RANGE = 160;
export const VISION_RANGE_DARK = 95;
export const VISION_FOV = Math.PI * 0.55;
export const DETECT_RATE_BASE = 0.55;
export const DETECT_RATE_CLOSE = 1.35;
export const DETECT_DECAY = 0.7;
export const WET_PAINT_DETECT_MULT = 1.8;
export const WET_PAINT_SLOW = 0.45;
export const WET_TRAIL_DURATION = 3.0;

export const TILE = 40;
export const SAVE_KEY = 'bleedframe_save_v1';

export const ROOM_IDS = ['r1', 'r2', 'r2b', 'r3', 'r4'];
