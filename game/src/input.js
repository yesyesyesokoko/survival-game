// Keyboard and pointer input. Held keys give a movement direction and a held
// gather; one-shot presses (confirm, pause, build menu, eat, build choices,
// attack) are queued as flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MENU = 4;
export const ACTION_EAT = 8;
export const ACTION_ATTACK = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const GATHER = new Set(['KeyE']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MENU = new Set(['KeyB']);
const EAT = new Set(['KeyQ']);
const BUILD_KEYS = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5 };

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let gatherHeld = false;
  let actions = 0;
  /** The last build number pressed (1-5), taken once. 0 means none. */
  let buildChoice = 0;
  /** The last pointer position over the canvas, in logical field coordinates. */
  let pointer = { x: 640, y: 360 };
  let pointerSeen = false;

  function readPointer(event) {
    const rect = target.getBoundingClientRect();
    pointer = {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
    pointerSeen = true;
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (GATHER.has(event.code)) gatherHeld = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MENU.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MENU;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (BUILD_KEYS[event.code] !== undefined) {
      if (!event.repeat) buildChoice = BUILD_KEYS[event.code];
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (GATHER.has(event.code)) gatherHeld = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    gatherHeld = false;
  });
  target.addEventListener('pointermove', readPointer);
  target.addEventListener('pointerdown', (event) => {
    readPointer(event);
    actions |= ACTION_ATTACK;
  });

  return {
    /** Movement direction, each component -1, 0 or 1, normalised to length 1. */
    direction() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    gather() {
      return gatherHeld;
    },
    pointer() {
      return { x: pointer.x, y: pointer.y, seen: pointerSeen };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last build number pressed since the last call (1-5), or 0. */
    takeBuildChoice() {
      const taken = buildChoice;
      buildChoice = 0;
      return taken;
    },
  };
}
