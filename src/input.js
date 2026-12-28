/**
 * Keyboard input. Desktop-complete: WASD/arrows, E, F, Shift, P, M, R, H.
 */
export function createInput() {
  /** @type {Set<string>} */
  const down = new Set();
  /** @type {Set<string>} */
  const pressed = new Set();

  const keyMap = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    KeyW: 'up',
    KeyS: 'down',
    KeyA: 'left',
    KeyD: 'right',
    KeyE: 'interact',
    KeyF: 'ability',
    ShiftLeft: 'dash',
    ShiftRight: 'dash',
    KeyP: 'pause',
    KeyM: 'mute',
    KeyR: 'restart',
    KeyH: 'help',
    Enter: 'confirm',
    Space: 'confirm',
    Escape: 'pause',
  };

  function onKeyDown(e) {
    const action = keyMap[e.code];
    if (!action) return;
    e.preventDefault();
    if (!down.has(action)) pressed.add(action);
    down.add(action);
  }

  function onKeyUp(e) {
    const action = keyMap[e.code];
    if (!action) return;
    e.preventDefault();
    down.delete(action);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    isDown(action) {
      return down.has(action);
    },
    /** Consumes edge-triggered press. */
    consume(action) {
      if (pressed.has(action)) {
        pressed.delete(action);
        return true;
      }
      return false;
    },
    peek(action) {
      return pressed.has(action);
    },
    endFrame() {
      pressed.clear();
    },
    moveVector() {
      let x = 0;
      let y = 0;
      if (down.has('left')) x -= 1;
      if (down.has('right')) x += 1;
      if (down.has('up')) y -= 1;
      if (down.has('down')) y += 1;
      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.SQRT2;
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
  };
}
