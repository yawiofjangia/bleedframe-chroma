import { SAVE_KEY } from './constants.js';

/**
 * @typedef {{
 *   paletteMask: number,
 *   roomId: string,
 *   x: number,
 *   y: number,
 *   burnedSeals: string[],
 *   vineGrown: boolean,
 *   hasPrism: boolean,
 *   timeSec: number,
 *   caught: number,
 *   bestTime: number|null,
 * }} SaveData
 */

/**
 * @param {Storage} [storage]
 * @returns {SaveData|null}
 */
export function loadSave(storage = globalThis.localStorage) {
  try {
    if (!storage) return null;
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * @param {Partial<SaveData>} data
 * @param {Storage} [storage]
 */
export function writeSave(data, storage = globalThis.localStorage) {
  try {
    if (!storage) return false;
    const prev = loadSave(storage) || {};
    const next = { ...prev, ...data };
    storage.setItem(SAVE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** @param {Storage} [storage] */
export function clearSave(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

/** @param {Storage} [storage] */
export function hasSave(storage = globalThis.localStorage) {
  return !!loadSave(storage);
}
