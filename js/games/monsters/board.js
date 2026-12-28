// The gem board: matching, falling, refilling. Pure, over a small array of numbers; the state keeps it as a string.
export const W = 7, H = 6, CELLS = W * H;
export const SWAPS = 2;               // in a turn
export const LARGE = 4;               // a match of so many gems brings one more swap, and sets off the arena

/** Fire, water, leaf, electric, cosmic: what moves are paid with. */
export const COLOURS = ['F', 'W', 'L', 'E', 'C'];
export const BERRY = 'B';
export const GEMS = [...COLOURS, BERRY];
export const GEM_NAMES = { F: 'fire', W: 'water', L: 'leaf', E: 'electric', C: 'cosmic', B: 'berry', '*': 'rainbow' };
export const RAINBOW = GEMS.length;   // counts as any gem
export const ICE = 8;                 // added to a frozen gem: whoever it holds up cannot swap it, but it still falls and matches
export const THIN = 16;               // added on top of that to ice that melts when this turn ends. The text of a board does not show it

const CHARS = `${GEMS.join('')}*`;    // lower case: frozen
const CODES = new Map([...CHARS].flatMap((char, i) => [[char.toLowerCase(), i + ICE], [char, i]]));
/** 'FWb*…' to numbers. Anything unknown becomes a fire gem, so that a broken board is still a board. */
export function decode(text) {
  const cells = new Array(CELLS);
  for (let i = 0; i < CELLS; i++) cells[i] = CODES.get(text[i]) ?? 0;
  return cells;
}
export const encode = (cells) => cells.map((c) => (c >= ICE ? CHARS[c % ICE].toLowerCase() : CHARS[c])).join('');

const plain = (c) => (c >= ICE ? c % ICE : c);
export const isFrozen = (c) => c >= ICE;
/** The same board without its ice. */
export const melted = (cells) => cells.map(plain);
/** The gem in a cell as its letter; '*' for a rainbow gem. */
export const gemAt = (cells, i) => CHARS[plain(cells[i])];

export const areNeighbours = (a, b) => (Math.abs(a - b) === W) || (Math.abs(a - b) === 1 && Math.floor(a / W) === Math.floor(b / W));

/** How many cells in a row from i in one direction are gem g (or rainbow), without i itself. */
function reach(cells, i, g, step, left) {
  let n = 0;
  for (let j = i + step; left-- > 0; j += step) {
    const c = plain(cells[j]);
    if (c !== g && c !== RAINBOW) break;
    n++;
  }
  return n;
}
/** Does cell i take part in three or more in a line? */
function lines(cells, i) {
  const own = plain(cells[i]), x = i % W, y = (i - x) / W;
  for (let g = own === RAINBOW ? 0 : own; g < RAINBOW; g++) {
    if (reach(cells, i, g, -1, x) + reach(cells, i, g, 1, W - 1 - x) >= 2) return true;
    if (reach(cells, i, g, -W, y) + reach(cells, i, g, W, H - 1 - y) >= 2) return true;
    if (own !== RAINBOW) break;
  }
  return false;
}

export function swapped(cells, a, b) {
  const next = cells.slice();
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** All neighbours as [a, b] with a < b. */
export const PAIRS = Array.from({ length: CELLS }, (_, i) => [[i, i + 1], [i, i + W]]).flat().filter(([a, b]) => b < CELLS && areNeighbours(a, b));

const free = (cells, a, b) => cells[a] !== cells[b] && !isFrozen(cells[a]) && !isFrozen(cells[b]);

/** May these two change places? Any two neighbours may, match or not. Only ice holds a gem, and two of the same would change nothing. */
export const canSwap = (cells, a, b) => areNeighbours(a, b) && free(cells, a, b);

/** Every swap that is allowed. */
export const swaps = (cells) => PAIRS.filter(([a, b]) => free(cells, a, b));

/** Runs `look` on the board with these two swapped, and puts everything back. */
function tried(cells, a, b, look) {
  const p = cells[a], q = cells[b];
  cells[a] = q; cells[b] = p;
  const found = look();
  cells[a] = p; cells[b] = q;
  return found;
}
const pays = (cells, a, b) => free(cells, a, b) && tried(cells, a, b, () => lines(cells, a) || lines(cells, b));

/** The swaps that match something at once. */
export function matching(cells) { const board = cells.slice(); return PAIRS.filter(([a, b]) => pays(board, a, b)); }

/** Could not even two swaps in a row match anything? */
export function isDead(cells) {
  const board = cells.slice(), pays1 = () => PAIRS.some(([a, b]) => pays(board, a, b));
  return !pays1() && !PAIRS.some(([a, b]) => free(board, a, b) && tried(board, a, b, pays1));
}

/** Do these three match? A rainbow gem goes with any other, but there has to be another one. */
const alike = (a, b, c) => { const g = a !== RAINBOW ? a : b !== RAINBOW ? b : c; return g !== RAINBOW && (a === g || a === RAINBOW) && (b === g || b === RAINBOW) && (c === g || c === RAINBOW); };
/** Is there no match at all? Most boards that are asked have none, and this is much quicker than looking for groups. */
function quiet(cells) {
  for (let i = 0; i < CELLS; i++) {
    const c = plain(cells[i]);
    if (i % W < W - 2 && alike(c, plain(cells[i + 1]), plain(cells[i + 2]))) return false;
    if (i < CELLS - 2 * W && alike(c, plain(cells[i + W]), plain(cells[i + 2 * W]))) return false;
  }
  return true;
}
/** Everything that matches now, as groups of touching gems of one colour: [{ gem: 'F', cells: [3, 4, 5] }]. */
export function matches(cells) {
  const groups = [];
  if (quiet(cells)) return groups;
  for (let g = 0; g < RAINBOW; g++) {
    let hit = null;
    const run = (start, step, length) => {
      for (let k = 0; k < length;) {
        let n = 0, real = false;
        for (; k + n < length; n++) {
          const c = plain(cells[start + (k + n) * step]);
          if (c === g) real = true; else if (c !== RAINBOW) break;
        }
        if (n >= 3 && real) { hit ??= new Set(); for (let j = 0; j < n; j++) hit.add(start + (k + j) * step); }
        k += n + 1;
      }
    };
    for (let y = 0; y < H; y++) run(y * W, 1, W);
    for (let x = 0; x < W; x++) run(x, W, H);
    while (hit?.size) {
      const [first] = hit, group = [first];
      hit.delete(first);
      for (const i of group) for (const j of [i - W, i - 1, i + 1, i + W]) if (hit.has(j) && areNeighbours(i, j)) { hit.delete(j); group.push(j); }
      groups.push({ gem: GEMS[g], cells: group.sort((p, q) => p - q) });
    }
  }
  return groups;
}

/** Takes gems out, lets the ones above fall and fills up from the top. `fresh()` returns the number of a new gem. */
export function collapse(cells, gone, fresh) {
  const out = new Set(gone), next = new Array(CELLS);
  for (let x = 0; x < W; x++) {
    let to = x + (H - 1) * W;
    for (let i = to; i >= 0; i -= W) if (!out.has(i)) { next[to] = cells[i]; to -= W; }
    for (; to >= 0; to -= W) next[to] = fresh();
  }
  return next;
}

/** A full board without matches and with at least `least` swaps that make one. */
export function newBoard(fresh, least = 4) {
  for (;;) {
    const cells = [];
    for (let i = 0; i < CELLS; i++) {
      do cells[i] = fresh(); while ((i % W > 1 && cells[i - 1] === cells[i] && cells[i - 2] === cells[i]) || (i >= 2 * W && cells[i - W] === cells[i] && cells[i - 2 * W] === cells[i]));
    }
    if (matching(cells).length >= least) return cells;
  }
}
