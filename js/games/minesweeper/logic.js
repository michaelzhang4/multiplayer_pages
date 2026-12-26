// Minesweeper rules for one to four. Pure: no DOM, no clock, no Math.random. All browsers run this and must agree.
// Everybody has one life, and the game is lost when nobody is left. So for one alone it is the original: the first mine ends it.
//
// Actions: { type: 'reveal', i, o? }  { type: 'chord', i, o?, cells? }  { type: 'flag', i, on: boolean }
// Everybody plays at the same time, so a click can land on a board that is no longer the one it was aimed at. That never costs a life:
// `o` is the origin (first opened cell, -1 before that) of the board the player was looking at. If several players make the first click at the
// same moment, all but one were looking at a layout that does not exist, and hit no mine.
// `cells` are the tiles a chord was meant to open. If somebody moves a flag around that number at the same moment, it opens none.
import { MINE, createField, neighbours } from './board.js';

export { MINE, neighbours };

export const SIZES = {
  small: { w: 9, h: 9, mines: 10 },
  medium: { w: 16, h: 16, mines: 40 },
  large: { w: 30, h: 16, mines: 99 },
  marathon: { w: 40, h: 22, mines: 180 },
};
export const LIMITS = { w: [5, 40], h: [5, 30], mines: [1, 400] };

// A cell is HIDDEN or by(FLAG | OPEN | BOOM, seat): 1 to 6 for the first two seats, 7 to 12 for the other two.
export const HIDDEN = 0, FLAG = 1, OPEN = 3, BOOM = 5;
export const by = (kind, seat) => kind + (seat % 2) + 6 * Math.floor(seat / 2);
const isA = (kind) => (c) => c > 0 && (c - 1) % 6 >> 1 === (kind - 1) / 2;
export const isFlag = isA(FLAG), isOpen = isA(OPEN), isBoom = isA(BOOM);
export const seatOf = (c) => 2 * Math.floor((c - 1) / 6) + ((c - 1) % 2);

const whole = (v, [lo, hi], fallback) => {
  const n = Math.round(Number(v ?? fallback));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function boardSize(options = {}) {
  if (options?.size !== 'custom') return SIZES[options?.size] ?? SIZES.medium;
  const w = whole(options.w, LIMITS.w, 16), h = whole(options.h, LIMITS.h, 16);
  // Leaving nine cells free means the first click always opens an area.
  return { w, h, mines: Math.min(whole(options.mines, LIMITS.mines, 40), w * h - 9) };
}

export function setup({ seed, options, startingSeat = 0, seats = 2 }) {
  const { w, h, mines } = boardSize(options), each = (value) => new Array(seats).fill(value);
  return {
    seed: String(seed), w, h, mines,
    noGuess: options?.noGuess === true,
    phase: 'ready',                       // ready | playing | won | lost
    origin: -1,                           // first opened cell; mines are placed around it
    field: null,                          // MINE or 0..8 per cell, once placed
    cells: new Array(w * h).fill(HIDDEN),
    safeLeft: w * h - mines,
    alive: each(true),
    away: each(false),                    // the others go on without them
    startedAt: null, endedAt: null,
    last: { n: 0, type: 'setup', seat: startingSeat },
  };
}

export const isOver = (state) => state.phase === 'won' || state.phase === 'lost';
export const view = (state) => state;
export const minesLeft = (state) => state.cells.reduce((left, c) => left - (isFlag(c) || isBoom(c) ? 1 : 0), state.mines);

/** Cells a chord on `i` would open, or [] when the number is not satisfied yet. */
export function chordTargets(state, i) {
  if (!state.field || !isOpen(state.cells[i]) || state.field[i] < 1) return [];
  const around = neighbours(state.w, state.h)[i];
  const known = around.filter((j) => isFlag(state.cells[j]) || isBoom(state.cells[j])).length;
  return known === state.field[i] ? around.filter((j) => state.cells[j] === HIDDEN) : [];
}

export function reduce(state, action, { seat, now }) {
  if (isOver(state) || state.alive[seat] !== true) return state;
  if (!action || typeof action !== 'object') return state;
  const { type, i, o } = action;
  if (!Number.isInteger(i) || i < 0 || i >= state.cells.length) return state;
  if (type === 'flag') return flag(state, i, action.on, seat);
  const otherBoard = state.field !== null && o !== undefined && o !== state.origin;
  if (type === 'chord') {
    const targets = otherBoard ? [] : chordTargets(state, i), { cells } = action;
    if (Array.isArray(cells) && !targets.every((t) => cells.includes(t))) return state;
    return targets.length ? open(state, targets, { type, i, seat, now }) : state;
  }
  if (type === 'reveal') {
    if (state.cells[i] !== HIDDEN || (otherBoard && state.field[i] === MINE)) return state;
    const board = state.field ? state : { ...state, origin: i, field: createField({ ...state, origin: i }), startedAt: now };
    return open(board, [i], { type, i, seat, now });
  }
  return state;
}

/**
 * The others go on without somebody, or they are back. Their life and their flags stay, and nobody has to wait for them anyway. Only when nobody
 * who is there can open a tile any more, the game is lost. Whoever plays alone finds the board as they left it: there is nobody to go on.
 */
export function away(state, seat, gone, { now }) {
  if (isOver(state) || state.alive.length < 2 || typeof state.away[seat] !== 'boolean' || state.away[seat] === gone) return state;
  const next = { ...state, away: state.away.map((v, s) => (s === seat ? gone : v)) };
  return canGoOn(next.alive, next.away) ? next : { ...next, phase: 'lost', endedAt: now, last: { n: state.last.n + 1, type: 'away', seat } };
}
const canGoOn = (alive, away = []) => alive.some((yes, seat) => yes && !away[seat]);
/** Would the game be over if the others went on without these seats? */
export const endsWithout = (state, seats) => !isOver(state) && state.alive.length > 1 && !canGoOn(state.alive, state.alive.map((_, seat) => state.away?.[seat] || seats.includes(seat)));

function flag(state, i, on, seat) {
  const cell = state.cells[i];
  if (!(on === true && cell === HIDDEN) && !(on === false && isFlag(cell))) return state;
  const cells = state.cells.slice();
  cells[i] = on ? by(FLAG, seat) : HIDDEN;
  return { ...state, cells, last: { n: state.last.n + 1, type: 'flag', seat, i, on } };
}

function open(state, targets, { type, i, seat, now }) {
  const near = neighbours(state.w, state.h);
  const cells = state.cells.slice(), opened = [], boom = [];
  for (const t of targets) {
    if (state.field[t] === MINE) { cells[t] = by(BOOM, seat); boom.push(t); }
  }
  // Breadth first, so `opened` runs outwards from the click. Flags are not HIDDEN and therefore stop the flood.
  const queue = targets.filter((t) => cells[t] === HIDDEN), mine = by(OPEN, seat);
  for (const t of queue) cells[t] = mine;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    opened.push(c);
    if (state.field[c] !== 0) continue;
    for (const j of near[c]) if (cells[j] === HIDDEN) { cells[j] = mine; queue.push(j); }
  }

  const safeLeft = state.safeLeft - opened.length;
  const alive = boom.length ? state.alive.map((a, s) => a && s !== seat) : state.alive;
  const phase = safeLeft === 0 ? 'won' : canGoOn(alive, state.away) ? 'playing' : 'lost';
  return {
    ...state, cells, safeLeft, alive, phase,
    endedAt: phase === 'playing' ? null : now,
    last: { n: state.last.n + 1, type, seat, i, opened, boom },
  };
}
