import { COLORS } from './constants.js';
import { isMonochrome, isStolen, stolenCount } from './palette.js';

/** Musical role of each stolen-color layer. */
export const LAYER_ROLES = {
  red: 'pulse',
  blue: 'arpeggio',
  green: 'pluck',
  ivory: 'shimmer',
};

/** Win chord restores the last color carried out of the gallery. */
export const RESTORED_WIN_LAYER = 'ivory';

/**
 * Adaptive score snapshot — pure logic, no AudioContext.
 * Each stolen color permanently removes that layer (and marks it detuned).
 * Four stolen → near-silence + heartbeat; alarm raises the pulse rate.
 * Win restores one layer (ivory) for the resolution chord.
 *
 * @param {number} mask
 * @param {{ alarm?: boolean, win?: boolean }} [opts]
 */
export function scoreState(mask, opts = {}) {
  const alarm = !!opts.alarm;
  const win = !!opts.win;
  const stolen = stolenCount(mask);
  /** @type {Record<string, {
   *   id: string,
   *   role: string,
   *   present: boolean,
   *   detuned: boolean,
   *   detuneCents: number,
   *   restored: boolean,
   *   gain: number,
   * }>} */
  const layers = {};
  for (const color of COLORS) {
    const gone = isStolen(mask, color);
    if (win) {
      const restored = color === RESTORED_WIN_LAYER;
      layers[color] = {
        id: color,
        role: LAYER_ROLES[color],
        present: restored,
        detuned: false,
        detuneCents: 0,
        restored,
        gain: restored ? 1 : 0,
      };
    } else {
      layers[color] = {
        id: color,
        role: LAYER_ROLES[color],
        present: !gone,
        detuned: gone,
        detuneCents: gone ? -40 : 0,
        restored: false,
        gain: gone ? 0 : 1,
      };
    }
  }
  const nearSilence = !win && (isMonochrome(mask) || stolen === 4);
  return {
    layers,
    stolen,
    nearSilence,
    heartbeat: nearSilence || alarm,
    heartbeatHz: alarm ? 1.45 : nearSilence ? 0.85 : 0,
    alarm,
    win,
    restoredLayer: win ? RESTORED_WIN_LAYER : null,
  };
}

/** @param {ReturnType<typeof scoreState>} state */
export function presentLayerIds(state) {
  return COLORS.filter((c) => state.layers[c].present);
}
