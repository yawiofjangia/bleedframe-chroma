import {
  DETECT_DECAY,
  DETECT_RATE_BASE,
  DETECT_RATE_CLOSE,
  VISION_FOV,
  VISION_RANGE,
  VISION_RANGE_DARK,
  WET_PAINT_DETECT_MULT,
} from './constants.js';
import { abilityFlags } from './palette.js';

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 */
export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

/**
 * @param {number} fromX
 * @param {number} fromY
 * @param {number} toX
 * @param {number} toY
 * @param {number} facing
 * @param {number} fov
 * @param {number} range
 */
export function inVisionCone(fromX, fromY, toX, toY, facing, fov = VISION_FOV, range = VISION_RANGE) {
  const d = dist(fromX, fromY, toX, toY);
  if (d > range || d < 0.001) return false;
  const angle = Math.atan2(toY - fromY, toX - fromX);
  let delta = angle - facing;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) <= fov * 0.5;
}

/**
 * Segment vs circle occlusion (covers / pedestals / bushes).
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {{x:number,y:number,r:number}[]} covers
 */
export function lineBlocked(x0, y0, x1, y1, covers) {
  for (const c of covers) {
    if (segmentHitsCircle(x0, y0, x1, y1, c.x, c.y, c.r * 0.9)) return true;
  }
  return false;
}

/**
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 */
export function segmentHitsCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0 || a === 0) return false;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
}

/**
 * Red-blind: guards cannot detect player standing on red carpet / red zones
 * after red is stolen.
 * @param {number} paletteMask
 * @param {boolean} onRedZone
 */
export function isRedBlindHidden(paletteMask, onRedZone) {
  const flags = abilityFlags(paletteMask);
  return flags.redBlind && onRedZone;
}

/**
 * Advance detection meter. Pure function for tests.
 * @param {object} args
 * @param {number} args.meter 0..1
 * @param {boolean} args.canSee
 * @param {number} args.distance
 * @param {number} args.range
 * @param {number} args.dt
 * @param {boolean} [args.onWetPaint]
 * @param {boolean} [args.hidden]
 */
export function tickDetection({
  meter,
  canSee,
  distance,
  range,
  dt,
  onWetPaint = false,
  hidden = false,
}) {
  if (hidden || !canSee) {
    return clamp01(meter - DETECT_DECAY * dt);
  }
  const closeness = 1 - Math.min(1, distance / Math.max(range, 1));
  let rate = DETECT_RATE_BASE + closeness * (DETECT_RATE_CLOSE - DETECT_RATE_BASE);
  if (onWetPaint) rate *= WET_PAINT_DETECT_MULT;
  return clamp01(meter + rate * dt);
}

/**
 * Effective vision range given ivory/dark state.
 * @param {number} paletteMask
 */
export function visionRangeFor(paletteMask) {
  return abilityFlags(paletteMask).darkWorld ? VISION_RANGE_DARK : VISION_RANGE;
}

/**
 * Full see check used by guards.
 * @param {object} g
 * @param {object} player
 * @param {{x:number,y:number,r:number}[]} covers
 * @param {number} paletteMask
 * @param {boolean} onRedZone
 * @param {boolean} inSproutCover
 */
export function guardCanSee(g, player, covers, paletteMask, onRedZone, inSproutCover) {
  if (inSproutCover) return false;
  if (isRedBlindHidden(paletteMask, onRedZone)) return false;
  const range = visionRangeFor(paletteMask);
  if (!inVisionCone(g.x, g.y, player.x, player.y, g.facing, VISION_FOV, range)) return false;
  if (lineBlocked(g.x, g.y, player.x, player.y, covers)) return false;
  return true;
}

/** @param {number} v */
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Rating from clear time (seconds) and caught count.
 * @param {number} timeSec
 * @param {number} caught
 * @param {number} colorsStolen
 */
export function computeRating(timeSec, caught, colorsStolen) {
  let score = 100;
  score -= Math.floor(timeSec / 15) * 5;
  score -= caught * 12;
  score += colorsStolen * 8;
  if (score >= 90) return 'Master Thief';
  if (score >= 70) return 'Gallery Ghost';
  if (score >= 50) return 'Palette Picker';
  return 'Wet Paint';
}
