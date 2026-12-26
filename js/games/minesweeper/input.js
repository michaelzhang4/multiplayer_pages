// Mouse, touch and keyboard on the board, turned into three intents: open, chord, flag.
const HOLD_MS = 340;      // long press
const SLOP = 10;          // px a finger may drift before it counts as panning
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * @param {object} o
 * @param {HTMLElement} o.grid          the board
 * @param {HTMLElement} o.surface       area around it (no context menu here)
 * @param {(target, type, fn, opts?) => void} o.listen   addEventListener that is undone on destroy
 * @param {(x, y) => number} o.cellAt   client coordinates to cell index, -1 outside
 * @param {() => boolean} o.steady      false: the board has just moved on the screen, so whatever is pressed now was meant for another tile
 * @param {(i) => boolean} o.isNumber   is cell i open?
 * @param {() => boolean} o.canAct
 * @param {(i, at) => void} o.open      primary action on a covered cell. `at`: when the button, the finger or the key came down
 * @param {(i, at, sure: boolean) => void} o.chord   `sure`: the middle button or both, so it was meant
 * @param {(i, how: 'mouse'|'hold'|'key', at) => void} o.flag
 * @param {(i, chord: boolean) => void} o.press   show cell i (or the cells around it) as pressed; -1 clears
 * @param {(dx, dy) => number} o.moveCursor       move the keyboard cursor, returns its cell
 * @param {(on: boolean) => void} o.touching      a finger is resting on the board
 */
export function bindInput({ grid, surface, listen, cellAt, steady, isNumber, canAct, open, chord, flag, press, moveCursor, touching }) {
  // ---- mouse. `buttons` is compared with its last value because a second button does not fire its own pointerdown.
  let mouseDown = false, buttons = 0, held = null; // held = { i, chord, sure, at }

  function mouse(e) {
    const down = e.buttons & ~buttons, up = buttons & ~e.buttons;
    const i = down && !steady() ? -1 : cellAt(e.clientX, e.clientY);
    buttons = e.buttons;
    if (down) {
      const both = (buttons & 3) === 3;
      if (i < 0) held = null;
      else if (both || down & 4) held = { i, chord: true, sure: true, at: e.timeStamp };
      else if (down & 2 || e.ctrlKey) { held = null; flag(i, 'mouse', e.timeStamp); }
      else held = { i, chord: isNumber(i), at: e.timeStamp };
    } else if (up && held) {
      const { i: from, chord: around, sure, at } = held;
      held = null;
      press(-1);
      if (from === i) around ? chord(i, at, sure) : open(i, at);
      return;
    }
    press(held && held.i === i && canAct() ? i : -1, held?.chord);
  }

  // ---- touch and pen. The browser keeps panning; it sends pointercancel when it takes the gesture over.
  let finger = null; // { id, i, x, y, at, chord, timer, used }

  function dropFinger() {
    if (!finger) return;
    clearTimeout(finger.timer);
    finger = null;
    press(-1);
    touching(-1);
  }
  function fingerDown(e) {
    if (finger) return dropFinger(); // a second finger means pan or zoom, not a tap
    const i = steady() ? cellAt(e.clientX, e.clientY) : -1;
    if (i < 0 || !canAct()) return;
    finger = { id: e.pointerId, i, x: e.clientX, y: e.clientY, at: e.timeStamp, chord: isNumber(i), used: false };
    finger.timer = setTimeout(() => {
      if (!finger) return;
      finger.used = true;
      press(-1);
      touching(-1);
      flag(i, 'hold', finger.at);
    }, HOLD_MS);
    press(i, finger.chord);
    if (!finger.chord) touching(i);
  }

  listen(grid, 'pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return fingerDown(e);
    if (!mouseDown) { mouseDown = true; buttons = 0; }
    mouse(e);
  });
  listen(window, 'pointermove', (e) => {
    if (e.pointerType === 'mouse') { if (mouseDown) mouse(e); return; }
    if (finger?.id === e.pointerId && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > SLOP) dropFinger();
  });
  listen(window, 'pointerup', (e) => {
    if (e.pointerType === 'mouse') { if (mouseDown) { mouse(e); mouseDown = false; held = null; } return; }
    if (finger?.id !== e.pointerId) return;
    const { i, at, chord: around, used } = finger;
    dropFinger();
    if (!used) around ? chord(i, at) : open(i, at); // somebody else may have opened it meanwhile
  });
  listen(window, 'pointercancel', () => { dropFinger(); mouseDown = false; held = null; press(-1); });
  listen(window, 'blur', () => { dropFinger(); mouseDown = false; held = null; press(-1); });
  listen(surface, 'contextmenu', (e) => e.preventDefault());
  listen(grid, 'mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll on middle click
  listen(grid, 'auxclick', (e) => e.preventDefault());
  listen(grid, 'dragstart', (e) => e.preventDefault());

  // ---- keyboard. Arrows and F also work while a toolbar button has focus; Space and Enter belong to that button then.
  listen(window, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const at = document.activeElement;
    if (at?.closest?.('input, textarea, select, dialog, [role="dialog"], [contenteditable]') || document.querySelector('dialog[open]')) return;
    const step = ARROWS[e.key], onBoard = !at || at === document.body || at === grid;
    if (step) {
      e.preventDefault();
      grid.focus({ preventScroll: true });
      moveCursor(...(e.shiftKey ? step.map((d) => d * 5) : step));
    } else if (e.key === 'f' || e.key === 'F') {
      if (!e.repeat) flag(moveCursor(0, 0), 'key', e.timeStamp);
    } else if ((e.key === ' ' || e.key === 'Enter') && onBoard) {
      e.preventDefault();
      if (e.repeat) return;
      const i = moveCursor(0, 0);
      isNumber(i) ? chord(i, e.timeStamp) : open(i, e.timeStamp);
    }
  });
}
