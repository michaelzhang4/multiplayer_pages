// Co-op minesweeper rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// Actions: { type: 'reveal', i, o? }  { type: 'chord', i, o? }  { type: 'flag', i, on: boolean }
// `o` is the origin (first opened cell, -1 before that) of the board the player was looking at. If both players make the
// first click at the same moment, one of them was looking at a layout that no longer exists; that click never costs a life.
import { MINE, createField, neighbours } from './board.js';

export { MINE, neighbours };

export const SIZES = {
  small: { w: 9, h: 9, mines: 10 },
  medium: { w: 16, h: 16, mines: 40 },
  large: { w: 30, h: 16, mines: 99 },
  marathon: { w: 40, h: 22, mines: 180 },
};
export const LIMITS = { w: [5, 40], h: [5, 30], mines: [1, 400] };

// A cell is exactly one of these. FLAG, OPEN and BOOM have the acting seat (0 or 1) added to them.
export const HIDDEN = 0, FLAG = 1, OPEN = 3, BOOM = 5;
export const isFlag = (c) => c === FLAG || c === FLAG + 1;
export const isOpen = (c) => c === OPEN || c === OPEN + 1;
export const isBoom = (c) => c >= BOOM;
export const seatOf = (c) => (c - 1) & 1;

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

export function setup({ seed, options, startingSeat = 0 }) {
  const { w, h, mines } = boardSize(options);
  return {
    seed: String(seed), w, h, mines,
    noGuess: options?.noGuess === true,
    phase: 'ready',                       // ready | playing | won | lost
    origin: -1,                           // first opened cell; mines are placed around it
    field: null,                          // MINE or 0..8 per cell, once placed
    cells: new Array(w * h).fill(HIDDEN),
    safeLeft: w * h - mines,
    alive: [true, true],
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
  if (isOver(state) || (seat !== 0 && seat !== 1) || !state.alive[seat]) return state;
  if (!action || typeof action !== 'object') return state;
  const { type, i, o } = action;
  if (!Number.isInteger(i) || i < 0 || i >= state.cells.length) return state;
  const otherBoard = state.field !== null && o !== undefined && o !== state.origin;

  if (type === 'flag') return flag(state, i, action.on, seat);
  if (type === 'chord') {
    const targets = otherBoard ? [] : chordTargets(state, i);
    return targets.length ? open(state, targets, { type, i, seat, now }) : state;
  }
  if (type === 'reveal') {
    if (state.cells[i] !== HIDDEN || (otherBoard && state.field[i] === MINE)) return state;
    const board = state.field ? state : { ...state, origin: i, field: createField({ ...state, origin: i }), startedAt: now };
    return open(board, [i], { type, i, seat, now });
  }
  return state;
}

function flag(state, i, on, seat) {
  const cell = state.cells[i];
  if (!(on === true && cell === HIDDEN) && !(on === false && isFlag(cell))) return state;
  const cells = state.cells.slice();
  cells[i] = on ? FLAG + seat : HIDDEN;
  return { ...state, cells, last: { n: state.last.n + 1, type: 'flag', seat, i, on } };
}

function open(state, targets, { type, i, seat, now }) {
  const near = neighbours(state.w, state.h);
  const cells = state.cells.slice(), opened = [], boom = [];
  for (const t of targets) {
    if (state.field[t] === MINE) { cells[t] = BOOM + seat; boom.push(t); }
  }
  // Breadth first, so `opened` runs outwards from the click. Flags are not HIDDEN and therefore stop the flood.
  const queue = targets.filter((t) => cells[t] === HIDDEN);
  for (const t of queue) cells[t] = OPEN + seat;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    opened.push(c);
    if (state.field[c] !== 0) continue;
    for (const j of near[c]) if (cells[j] === HIDDEN) { cells[j] = OPEN + seat; queue.push(j); }
  }

  const safeLeft = state.safeLeft - opened.length;
  const alive = boom.length ? state.alive.map((a, s) => a && s !== seat) : state.alive;
  const phase = safeLeft === 0 ? 'won' : alive.includes(true) ? 'playing' : 'lost';
  return {
    ...state, cells, safeLeft, alive, phase,
    endedAt: phase === 'playing' ? null : now,
    last: { n: state.last.n + 1, type, seat, i, opened, boom },
  };
}
