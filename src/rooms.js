import { TILE } from './constants.js';
import { isStolen } from './palette.js';

/** Sticky r3 objective stages — advance only on stage events, never regress. */
export const R3_OBJECTIVES = {
  A: 'Cut the viridian [E] in the conservatory.',
  B: 'Sprout past the guard [F], then grow the vine across the chasm.',
  C: 'Cut the ivory [E] in the dark wing.',
  D: 'Follow lantern marks to the cart.',
};

/**
 * Derive sticky r3 objective from run state (palette + vine).
 * @param {number} mask
 * @param {boolean} vineGrown
 */
export function r3ObjectiveFor(mask, vineGrown) {
  if (!isStolen(mask, 'green')) return R3_OBJECTIVES.A;
  if (!vineGrown) return R3_OBJECTIVES.B;
  if (!isStolen(mask, 'ivory')) return R3_OBJECTIVES.C;
  return R3_OBJECTIVES.D;
}

/**
 * Room schema (data-driven):
 * - id, name, w, h (tiles)
 * - spawn {x,y} world px
 * - walls: axis-aligned rects {x,y,w,h}
 * - paintings: {id, color, x, y, stolen?}
 * - guards: {x,y, waypoints:[{x,y}], speed?}
 * - covers: {x,y,r, kind:'pedestal'|'statue'|'bush'}
 * - carpets / redZones: {x,y,w,h}
 * - water: {x,y,w,h, deep:true}
 * - gaps: {x,y,w,h} — need dash
 * - seals: {x,y} wax seals (need ember)
 * - plants: {x,y,r} green cover (wither when green stolen)
 * - lights: {x,y,r} safe light pools (vanish with ivory)
 * - hiddenMarks: {x,y} visible with lantern
 * - chasms: {x,y,w,h, vine?:bool} — vine bridge after sprout nearby
 * - cart: {x,y} escape / deposit
 * - doors: {x,y,w,h, to, spawnX, spawnY}
 * - signs: {x,y, text}
 * - wetPaint: {x,y,w,h, color}
 * - prism: {x,y} finale last color
 */

const T = TILE;

/**
 * @returns {Record<string, object>}
 */
export function createRooms() {
  return {
    r1: {
      id: 'r1',
      name: 'Entry Gallery',
      w: 22,
      h: 14,
      spawn: { x: 2.5 * T, y: 7 * T },
      walls: [
        { x: 0, y: 0, w: 22 * T, h: T },
        { x: 0, y: 13 * T, w: 22 * T, h: T },
        { x: 0, y: 0, w: T, h: 14 * T },
        { x: 21 * T, y: 0, w: T, h: 5 * T },
        { x: 21 * T, y: 9 * T, w: T, h: 5 * T },
        // interior pillar wall near exit
        { x: 15 * T, y: 3 * T, w: T * 0.6, h: 3 * T },
        { x: 15 * T, y: 8 * T, w: T * 0.6, h: 3 * T },
      ],
      paintings: [{ id: 'p_red', color: 'red', x: 8 * T, y: 2.2 * T }],
      guards: [
        {
          id: 'g1',
          x: 17 * T,
          y: 7 * T,
          waypoints: [
            { x: 17 * T, y: 4.5 * T },
            { x: 17 * T, y: 9.5 * T },
          ],
          speed: 55,
        },
      ],
      covers: [
        { x: 5 * T, y: 5 * T, r: 18, kind: 'pedestal' },
        { x: 5 * T, y: 9 * T, r: 18, kind: 'statue' },
        { x: 11 * T, y: 7 * T, r: 16, kind: 'pedestal' },
      ],
      // Non-stealable color decor — progressive loss reads full → nored → mono
      plants: [
        { x: 3.2 * T, y: 10.5 * T, r: 16 },
        { x: 12.8 * T, y: 10.8 * T, r: 18 },
        { x: 13.5 * T, y: 4.2 * T, r: 14 },
      ],
      lights: [
        { x: 8 * T, y: 3.6 * T, r: 72 },
        { x: 12 * T, y: 3.8 * T, r: 48 },
        { x: 5 * T, y: 8.5 * T, r: 40 },
      ],
      decor: [
        { kind: 'vase', color: 'blue', x: 3 * T, y: 5.6 * T },
        { kind: 'wallPaint', color: 'blue', x: 12 * T, y: 2.2 * T },
        { kind: 'banner', color: 'green', x: 1.55 * T, y: 6.5 * T },
        { kind: 'banner', color: 'blue', x: 14.2 * T, y: 2.8 * T },
        { kind: 'books', x: 13.2 * T, y: 11.4 * T },
      ],
      carpets: [
        { x: 16 * T, y: 5.5 * T, w: 4 * T, h: 3 * T },
        { x: 11.5 * T, y: 10 * T, w: 3.5 * T, h: 2 * T },
      ],
      seals: [{ id: 'seal1', x: 19.2 * T, y: 7 * T }],
      cart: { x: 20.2 * T, y: 7 * T },
      signs: [
        { x: 3.5 * T, y: 3.6 * T, text: 'WASD move · Cut red [E]' },
        { x: 8 * T, y: 5.5 * T, text: 'Steal the vermillion' },
        { x: 16.5 * T, y: 3.5 * T, text: 'Red carpet = unseen' },
        { x: 19 * T, y: 5.2 * T, text: 'Burn seal [F]' },
      ],
      wetPaint: [{ x: 8.5 * T, y: 10.2 * T, w: 2.2 * T, h: 1.4 * T, color: 'red' }],
      doors: [{ x: 21 * T, y: 5 * T, w: T, h: 4 * T, to: 'r2', spawnX: 2 * T, spawnY: 7 * T }],
      objective: 'Cut the red painting [E], slip the carpet, burn the seal, reach the cart.',
    },

    r2: {
      id: 'r2',
      name: 'Blue Wing',
      w: 24,
      h: 14,
      spawn: { x: 2 * T, y: 7 * T },
      walls: [
        { x: 0, y: 0, w: 24 * T, h: T },
        { x: 0, y: 13 * T, w: 24 * T, h: T },
        { x: 0, y: 0, w: T, h: 5 * T },
        { x: 0, y: 9 * T, w: T, h: 5 * T },
        { x: 23 * T, y: 0, w: T, h: 5 * T },
        { x: 23 * T, y: 9 * T, w: T, h: 5 * T },
        { x: 10 * T, y: 1 * T, w: T, h: 4 * T },
        { x: 10 * T, y: 9 * T, w: T, h: 4 * T },
      ],
      paintings: [{ id: 'p_blue', color: 'blue', x: 6 * T, y: 2.2 * T }],
      water: [{ x: 11 * T, y: 5 * T, w: 4 * T, h: 4 * T, deep: true }],
      gaps: [{ x: 16.5 * T, y: 6 * T, w: 2.2 * T, h: 2 * T }],
      carpets: [{ x: 18.8 * T, y: 8.8 * T, w: 2.8 * T, h: 2.2 * T }],
      guards: [
        {
          id: 'g2',
          x: 19 * T,
          y: 4 * T,
          waypoints: [
            { x: 19 * T, y: 3.5 * T },
            { x: 19 * T, y: 10.5 * T },
            { x: 21 * T, y: 10.5 * T },
            { x: 21 * T, y: 3.5 * T },
          ],
          speed: 65,
        },
      ],
      covers: [
        { x: 4 * T, y: 5 * T, r: 16, kind: 'pedestal' },
        { x: 8 * T, y: 10 * T, r: 18, kind: 'statue' },
        { x: 14 * T, y: 3.5 * T, r: 14, kind: 'pedestal' },
      ],
      cart: { x: 21.5 * T, y: 7 * T },
      signs: [
        { x: 3 * T, y: 4 * T, text: 'Deep water blocks' },
        { x: 6 * T, y: 4 * T, text: 'Cut ultramarine [E]' },
        { x: 13 * T, y: 3 * T, text: 'Shallows after theft' },
        { x: 17 * T, y: 4.5 * T, text: 'Tide dash [Shift]' },
      ],
      wetPaint: [{ x: 7 * T, y: 8 * T, w: 2 * T, h: 1.8 * T, color: 'blue' }],
      doors: [
        { x: 0, y: 5 * T, w: T, h: 4 * T, to: 'r1', spawnX: 20 * T, spawnY: 7 * T },
        { x: 23 * T, y: 5 * T, w: T, h: 4 * T, to: 'r2b', spawnX: 2 * T, spawnY: 7 * T },
      ],
      objective: 'Steal blue, walk the shallows, dash the gap, reach the cart.',
    },

    r2b: {
      id: 'r2b',
      name: 'Flooded Annex',
      w: 24,
      h: 14,
      spawn: { x: 2 * T, y: 7 * T },
      walls: [
        { x: 0, y: 0, w: 24 * T, h: T },
        { x: 0, y: 13 * T, w: 24 * T, h: T },
        { x: 0, y: 0, w: T, h: 5 * T },
        { x: 0, y: 9 * T, w: T, h: 5 * T },
        { x: 23 * T, y: 0, w: T, h: 5 * T },
        { x: 23 * T, y: 9 * T, w: T, h: 5 * T },
        // water channel divider
        { x: 7.5 * T, y: 1 * T, w: 0.7 * T, h: 4.2 * T },
        { x: 7.5 * T, y: 8.8 * T, w: 0.7 * T, h: 4.2 * T },
        // gap divider forcing tide dash
        { x: 11.5 * T, y: 1 * T, w: 0.7 * T, h: 5 * T },
        { x: 11.5 * T, y: 8 * T, w: 0.7 * T, h: 5 * T },
      ],
      water: [{ x: 4.5 * T, y: 5 * T, w: 3 * T, h: 4 * T, deep: true }],
      gaps: [{ x: 10.5 * T, y: 6 * T, w: 2.2 * T, h: 2 * T }],
      carpets: [{ x: 14 * T, y: 5.5 * T, w: 4.8 * T, h: 3 * T }],
      seals: [{ id: 'seal2b', x: 20 * T, y: 7 * T }],
      guards: [
        {
          id: 'g2b',
          x: 16.5 * T,
          y: 3.5 * T,
          waypoints: [
            { x: 16.5 * T, y: 3 * T },
            { x: 16.5 * T, y: 11 * T },
          ],
          speed: 65,
        },
      ],
      covers: [
        { x: 3.5 * T, y: 4 * T, r: 16, kind: 'pedestal' },
        { x: 14 * T, y: 3.5 * T, r: 16, kind: 'statue' },
        { x: 19 * T, y: 10.5 * T, r: 16, kind: 'pedestal' },
      ],
      wetPaint: [{ x: 14.5 * T, y: 9.8 * T, w: 2.5 * T, h: 1.5 * T, color: 'green' }],
      cart: { x: 21.5 * T, y: 7 * T },
      signs: [
        { x: 4.5 * T, y: 3.5 * T, text: 'Red + Blue pair' },
        { x: 11.5 * T, y: 4.5 * T, text: 'Tide dash [Shift]' },
        { x: 16.5 * T, y: 4.2 * T, text: 'Carpet hides you' },
        { x: 20 * T, y: 5 * T, text: 'Ember seal [F]' },
      ],
      doors: [
        { x: 0, y: 5 * T, w: T, h: 4 * T, to: 'r2', spawnX: 21.5 * T, spawnY: 7 * T },
        { x: 23 * T, y: 5 * T, w: T, h: 4 * T, to: 'r3', spawnX: 2 * T, spawnY: 8 * T },
      ],
      objective: 'Dash the flooded gap [Shift], slip the carpet, burn the seal [F], reach the cart.',
    },

    r3: {
      id: 'r3',
      name: 'Green & Ivory Wing',
      w: 26,
      h: 16,
      spawn: { x: 2 * T, y: 8 * T },
      walls: [
        { x: 0, y: 0, w: 26 * T, h: T },
        { x: 0, y: 15 * T, w: 26 * T, h: T },
        { x: 0, y: 0, w: T, h: 6 * T },
        { x: 0, y: 10 * T, w: T, h: 6 * T },
        { x: 25 * T, y: 0, w: T, h: 6 * T },
        { x: 25 * T, y: 10 * T, w: T, h: 6 * T },
        // conservatory / dark-wing divider — gap at chasm band
        { x: 12 * T, y: 1 * T, w: 0.7 * T, h: 5 * T },
        { x: 12 * T, y: 10 * T, w: 0.7 * T, h: 5 * T },
      ],
      paintings: [
        { id: 'p_green', color: 'green', x: 5 * T, y: 2.4 * T },
        { id: 'p_ivory', color: 'ivory', x: 18 * T, y: 2.4 * T },
      ],
      // South plant lane withers after green theft → forces sprout cover
      plants: [
        { x: 7 * T, y: 11 * T, r: 20 },
        { x: 9 * T, y: 12 * T, r: 18 },
        { x: 10.5 * T, y: 10.2 * T, r: 16 },
        { x: 6.2 * T, y: 9.5 * T, r: 14 },
      ],
      lights: [
        { x: 5 * T, y: 4 * T, r: 48 },
        { x: 16 * T, y: 5 * T, r: 55 },
        { x: 20 * T, y: 10 * T, r: 50 },
        { x: 22.5 * T, y: 7.5 * T, r: 40 },
      ],
      // Lantern corridor marks (east half, mid band)
      hiddenMarks: [
        { x: 15.5 * T, y: 8 * T },
        { x: 17.5 * T, y: 8 * T },
        { x: 20 * T, y: 8 * T },
        { x: 22.5 * T, y: 8 * T },
      ],
      chasms: [{ x: 13.5 * T, y: 7 * T, w: 2.5 * T, h: 2 * T, vine: true }],
      guards: [
        {
          // Conservatory: pressures green exit + both chasm approaches
          id: 'g3a',
          x: 9 * T,
          y: 5 * T,
          waypoints: [
            { x: 8 * T, y: 4.2 * T },
            { x: 10.5 * T, y: 6.0 * T },
            { x: 9.0 * T, y: 11.0 * T },
            { x: 7.2 * T, y: 8.8 * T },
          ],
          speed: 55,
        },
        {
          // Dark wing: loops the lantern-marks corridor (safe windows at corners)
          id: 'g3b',
          x: 16.5 * T,
          y: 5 * T,
          waypoints: [
            { x: 16.5 * T, y: 4.8 * T },
            { x: 21.2 * T, y: 5.2 * T },
            { x: 22 * T, y: 10.8 * T },
            { x: 16.5 * T, y: 11 * T },
          ],
          speed: 62,
        },
      ],
      covers: [
        { x: 3.5 * T, y: 5 * T, r: 16, kind: 'pedestal' },
        { x: 4.2 * T, y: 12.2 * T, r: 18, kind: 'statue' },
        { x: 16.2 * T, y: 5.2 * T, r: 16, kind: 'pedestal' },
        { x: 17.2 * T, y: 11.2 * T, r: 18, kind: 'statue' },
        { x: 21.2 * T, y: 10.8 * T, r: 16, kind: 'pedestal' },
      ],
      // South red-blind carpet = safer alternate to chasm (slower than north wet-paint line).
      // Extends to the divider-gap approach so the player stays hidden until the last step.
      carpets: [{ x: 3.2 * T, y: 9.2 * T, w: 8.5 * T, h: 3.4 * T }],
      decor: [
        { kind: 'vase', color: 'green', x: 3.2 * T, y: 6.6 * T },
        { kind: 'banner', color: 'green', x: 1.55 * T, y: 7.5 * T },
        { kind: 'wallPaint', color: 'green', x: 8.5 * T, y: 2.2 * T },
        { kind: 'books', x: 11 * T, y: 13.2 * T },
        { kind: 'vase', color: 'ivory', x: 22.8 * T, y: 5.2 * T },
        { kind: 'banner', color: 'ivory', x: 24.35 * T, y: 7.5 * T },
        { kind: 'wallPaint', color: 'ivory', x: 20.5 * T, y: 2.2 * T },
        { kind: 'books', x: 23.2 * T, y: 12.5 * T },
      ],
      cart: { x: 23.5 * T, y: 8 * T },
      // Signs in traversal order, each BEFORE the obstacle it teaches
      signs: [
        { x: 3.8 * T, y: 4.2 * T, text: 'Cut viridian [E]' },
        { x: 6.8 * T, y: 5.2 * T, text: 'Sprout cover [F]' },
        { x: 12.1 * T, y: 5.6 * T, text: 'Vine bridge [F]' },
        { x: 16 * T, y: 3.8 * T, text: 'Cut ivory [E]' },
        { x: 19.2 * T, y: 5.6 * T, text: 'Lantern reveals marks' },
      ],
      // Wet paint threatens the faster north shortcuts (not random floor)
      wetPaint: [
        { x: 8.5 * T, y: 5.2 * T, w: 2.2 * T, h: 1.3 * T, color: 'green' },
        { x: 19.5 * T, y: 5 * T, w: 2.4 * T, h: 1.3 * T, color: 'ivory' },
      ],
      doors: [
        { x: 0, y: 6 * T, w: T, h: 4 * T, to: 'r2b', spawnX: 21.5 * T, spawnY: 7 * T },
        { x: 25 * T, y: 6 * T, w: T, h: 4 * T, to: 'r4', spawnX: 2 * T, spawnY: 7 * T },
      ],
      // Stage A default; game.js overrides sticky A→B→C→D from run state
      objective: 'Cut the viridian [E] in the conservatory.',
    },

    r4: {
      id: 'r4',
      name: 'Monochrome Ruin',
      w: 24,
      h: 14,
      spawn: { x: 2 * T, y: 7 * T },
      walls: [
        { x: 0, y: 0, w: 24 * T, h: T },
        { x: 0, y: 13 * T, w: 24 * T, h: T },
        { x: 0, y: 0, w: T, h: 5 * T },
        { x: 0, y: 9 * T, w: T, h: 5 * T },
        { x: 23 * T, y: 0, w: T, h: 14 * T },
        // wax-seal divider wall
        { x: 8.5 * T, y: 1 * T, w: 0.7 * T, h: 4.5 * T },
        { x: 8.5 * T, y: 8.5 * T, w: 0.7 * T, h: 4.5 * T },
        // tide-dash gap divider wall
        { x: 12.2 * T, y: 1 * T, w: 0.7 * T, h: 5 * T },
        { x: 12.2 * T, y: 8 * T, w: 0.7 * T, h: 5 * T },
      ],
      prism: { x: 6.5 * T, y: 7 * T },
      seals: [{ id: 'seal4', x: 9.2 * T, y: 7 * T }],
      gaps: [{ x: 11.4 * T, y: 6 * T, w: 2.2 * T, h: 2 * T }],
      hiddenMarks: [
        { x: 10.4 * T, y: 7 * T },
        { x: 14.5 * T, y: 7 * T },
        { x: 17.5 * T, y: 7 * T },
        { x: 20 * T, y: 7 * T },
      ],
      guards: [
        {
          id: 'g4',
          x: 16.5 * T,
          y: 3.5 * T,
          waypoints: [
            { x: 16.5 * T, y: 3.2 * T },
            { x: 16.5 * T, y: 10.8 * T },
          ],
          speed: 85,
          alarmSpeed: 110,
          finale: true,
        },
        {
          id: 'g4b',
          x: 19.5 * T,
          y: 10.8 * T,
          waypoints: [
            { x: 19.5 * T, y: 10.8 * T },
            { x: 19.5 * T, y: 3.2 * T },
          ],
          speed: 90,
          alarmOnly: true,
          finale: true,
        },
      ],
      covers: [
        { x: 4.5 * T, y: 4.5 * T, r: 16, kind: 'statue' },
        { x: 4.5 * T, y: 9.5 * T, r: 16, kind: 'pedestal' },
        { x: 15.2 * T, y: 4 * T, r: 14, kind: 'pedestal' },
        { x: 15.2 * T, y: 10 * T, r: 14, kind: 'statue' },
      ],
      cart: { x: 21.5 * T, y: 7 * T },
      signs: [
        { x: 3 * T, y: 4 * T, text: 'Carry the last color' },
        { x: 6.5 * T, y: 5 * T, text: 'Take prism [E] — ALARM' },
        { x: 10.3 * T, y: 4.5 * T, text: 'Burn [F] · Dash [Shift]' },
        { x: 17.5 * T, y: 4.5 * T, text: 'Sprout [F] · Follow marks' },
      ],
      wetPaint: [{ x: 17.5 * T, y: 10.5 * T, w: 2 * T, h: 1.4 * T, color: 'red' }],
      doors: [{ x: 0, y: 5 * T, w: T, h: 4 * T, to: 'r3', spawnX: 23.5 * T, spawnY: 8 * T }],
      objective: 'Take the prism [E], survive the alarm, use all 4 abilities to reach the cart.',
    },
  };
}

/**
 * World pixel bounds for a room.
 * @param {object} room
 */
export function roomPixelSize(room) {
  return { w: room.w * TILE, h: room.h * TILE };
}

/**
 * @param {object} room
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
export function hitsWall(room, x, y, r) {
  for (const w of room.walls || []) {
    if (circleRect(x, y, r, w.x, w.y, w.w, w.h)) return true;
  }
  return false;
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} rx
 * @param {number} ry
 * @param {number} rw
 * @param {number} rh
 */
export function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = Math.max(rx, Math.min(cx, rx + rw));
  const ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/**
 * @param {number} px
 * @param {number} py
 * @param {{x:number,y:number,w:number,h:number}} rect
 */
export function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

/**
 * Deep water is solid until blue stolen (then shallow / walkable).
 * Gaps are solid unless dashing (or after crossing logic in game).
 * Chasms solid unless vineGrown.
 * @param {object} room
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {object} flags abilityFlags
 * @param {object} extras { dashing, vineGrown, carryingPrism }
 */
export function blockedByHazards(room, x, y, r, flags, extras = {}) {
  if (!flags.waterWalkable) {
    for (const w of room.water || []) {
      if (w.deep && circleRect(x, y, r, w.x, w.y, w.w, w.h)) return true;
    }
  }
  if (!extras.dashing) {
    for (const g of room.gaps || []) {
      if (circleRect(x, y, r, g.x, g.y, g.w, g.h)) return true;
    }
  }
  for (const c of room.chasms || []) {
    const open = extras.vineGrown && c.vine;
    if (!open && circleRect(x, y, r, c.x, c.y, c.w, c.h)) return true;
  }
  // Sealed door: cart area blocked until seal burned (R1)
  if (room.seals) {
    for (const s of room.seals) {
      if (!s.burned) {
        // thin barrier in front of cart
        if (circleRect(x, y, r, s.x - 8, s.y - 28, 16, 56)) return true;
      }
    }
  }
  return false;
}

/**
 * @param {object} room
 * @param {number} x
 * @param {number} y
 */
export function onRedZone(room, x, y) {
  for (const c of room.carpets || []) {
    if (pointInRect(x, y, c)) return true;
  }
  return false;
}

/**
 * @param {object} room
 * @param {number} x
 * @param {number} y
 * @param {number} mask
 * @param {(mask:number,c:string)=>boolean} isStolenFn
 */
export function wetPaintAt(room, x, y, mask, isStolenFn) {
  for (const p of room.wetPaint || []) {
    if (pointInRect(x, y, p) && !isStolenFn(mask, p.color)) return p;
  }
  return null;
}
