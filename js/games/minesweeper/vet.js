// A state can come from the page of somebody else, or from a copy that a browser has kept for weeks. This leaves only what the view can show: known
// words, plain numbers in range, and tiles that belong to somebody who plays. An honest state stays as it is.
import { HIDDEN, MINE, isFlag, neighbours, seatOf } from './logic.js';

const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const time = (v) => (Number.isFinite(v) ? v : null);
const LAST_CELL = 12;

/** What the view uses of it. Throws if there is no such board. @param {number} seats  how many play */
export function vetted(v, seats) {
  const size = neighbours(v?.w, v?.h).length, all = (list, fn) => Array.from({ length: size }, (_, i) => fn(list?.[i])), each = (list, fn) => Array.from({ length: seats }, (_, seat) => fn(list?.[seat]));
  const field = Array.isArray(v.field) ? all(v.field, (n) => int(n, MINE, 8, 0)) : null;
  const cell = (c) => (int(c, 0, LAST_CELL) && seatOf(c) < seats && (field || isFlag(c)) ? c : HIDDEN); // before the first click there are only flags
  return {
    w: v.w, h: v.h, field, cells: all(v.cells, cell),
    mines: int(v.mines, 0, size),
    phase: ['ready', 'playing', 'won', 'lost'].includes(v.phase) ? v.phase : 'ready',
    origin: int(v.origin, -1, size - 1),
    safeLeft: int(v.safeLeft, 0, size),
    alive: each(v.alive, (yes) => yes === true),
    away: each(v.away, (gone) => gone === true),
    startedAt: time(v.startedAt), endedAt: time(v.endedAt),
    last: { n: int(v.last?.n, 0, 1e9), type: ['reveal', 'chord', 'flag', 'away'].includes(v.last?.type) ? v.last.type : 'setup', seat: int(v.last?.seat, 0, seats - 1), i: int(v.last?.i, 0, size - 1, null) },
  };
}
