// What was a click meant for? Everybody plays on the same board at the same time, so somebody else can change a tile in the last moment before my
// click lands on it, and nobody reacts faster than this. Such a click must not do what it was not meant to do. No DOM: the tests play with exactly this.
import { HIDDEN, chordTargets, isFlag, isOpen, seatOf } from './logic.js';

const BOARD_MS = 500;    // the mines have been laid out by the first click of somebody else
const TILE_MS = 400;     // this tile has been opened, or a flag has been taken away
const FLAG_MS = 600;     // somebody else has flagged this tile, or taken their flag away. Meant was the same
const OLD_MS = 10_000;   // no page takes longer to look at a click

/**
 * Turns the clicks of this seat into actions. Each returns its action, or null if the click meant something that is gone by now.
 * `at` is when the finger or the button came down, on the clock of `watch`.
 */
export function createAim(me, { dispatch = () => {}, watch = () => performance.now() } = {}) {
  let board = -Infinity;                                              // when that happened on my screen
  const opened = new Map(), flagged = new Map(), freed = new Map();   // the same, by tile
  let acting = false;                                                 // what changes now comes from my own click, and I know about it
  /** The time of a click can be nonsense, if a browser counts it in another way. Then it counts from now. */
  const made = (at, now = watch()) => (at <= now && at > now - OLD_MS ? at : now);
  const isNew = (change, ms, at) => made(at) - (change ?? -Infinity) < ms;
  /** The board I was looking at, see `o` in logic.js. */
  const origin = (state, at) => (isNew(board, BOARD_MS, at) ? -1 : state.origin);
  function act(action) {
    acting = true;
    try { dispatch(action); } finally { acting = false; }
    return action;
  }

  return {
    /** The screen shows `next` now, and it was `prev` before. */
    update(next, prev) {
      if (!prev) return;
      const now = watch();
      if (next.origin >= 0 && next.origin !== prev.origin && !(acting && prev.origin < 0)) board = now;
      if (acting) return;
      next.cells.forEach((c, i) => {
        const was = prev.cells[i];
        if (c === was) return;
        if (c === HIDDEN) { if (isFlag(was)) freed.set(i, now); } else if (isFlag(c)) flagged.set(i, now); else if (isOpen(c) && !isOpen(was)) opened.set(i, now);
      });
    },
    open: (state, i, at) => (state.cells[i] === HIDDEN && !isNew(freed.get(i), TILE_MS, at) ? act({ type: 'reveal', i, o: origin(state, at) }) : null),
    /**
     * Open around a number. Whoever wanted to open a covered tile, and was a moment too late, did not mean that. With `sure` they did: the middle
     * button, or both, can mean nothing else.
     */
    chord(state, i, at, sure = false) {
      const cells = chordTargets(state, i);
      if (!cells.length || (!sure && isNew(opened.get(i), TILE_MS, at)) || cells.some((t) => isNew(freed.get(t), TILE_MS, at))) return null;
      return act({ type: 'chord', i, o: origin(state, at), cells });
    },
    /** Two go for the same mine: the click that comes a moment later meant "flag it", not "take their flag away". The same with a flag that is wrong. */
    flag(state, i, at) {
      const c = state.cells[i], on = c === HIDDEN;
      if (on ? isNew(freed.get(i), FLAG_MS, at) : !isFlag(c) || (seatOf(c) !== me && isNew(flagged.get(i), FLAG_MS, at))) return null;
      return act({ type: 'flag', i, on });
    },
  };
}
