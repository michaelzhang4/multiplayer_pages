// Rules only. Pure functions over plain JSON: no DOM, no Date, no Math.random. Runs in Node, so it is easy to test.

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/** First state of a match. Use createRng(seed) from core/rng.js when a game needs chance. */
export function setup({ startingSeat }) {
  return {
    cells: Array(9).fill(null), // null | 0 | 1  (the seat that owns the square)
    turn: startingSeat,
    winner: null,               // null | 0 | 1 | 'draw'
    line: null,                 // the three winning squares
    last: { n: 0, type: 'setup' }, // n grows by one per applied action: views play effects when it does
  };
}

/** Apply one action. Illegal actions return the SAME state object, which tells the session that nothing happened. */
export function reduce(state, action, { seat }) {
  if (action?.type !== 'place') return state;
  const { cell } = action;
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) return state;
  if (state.winner !== null || state.turn !== seat || state.cells[cell] !== null) return state;

  const cells = state.cells.slice(); // never change the state you were given
  cells[cell] = seat;
  const line = LINES.find((l) => l.every((i) => cells[i] === seat)) ?? null;
  const full = cells.every((c) => c !== null);
  return {
    ...state,
    cells,
    turn: 1 - seat,
    winner: line ? seat : full ? 'draw' : null,
    line,
    last: { n: state.last.n + 1, type: 'place', seat, cell },
  };
}

/** What one player may see. Only used when the game sets predict: false. Nothing is hidden here. */
export const view = (state) => state;

export const isOver = (state) => state.winner !== null;
