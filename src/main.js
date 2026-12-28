import { createGame } from './game.js';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game'));
if (!canvas) throw new Error('Missing #game canvas');

const api = createGame(canvas);
window.__BLEEDFRAME__ = api;
