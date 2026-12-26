// Mine layouts. Pure and deterministic: the same seed and first click give the same field on every machine.
import { createRng } from '../../core/rng.js';

export const MINE = -1;

const LARGEST = 40 * 30; // cells
const sizes = new Map();

/** neighbours(w, h)[i] => indexes around cell i. Cached, treat as read-only. Throws if there is no such board: a table can come from the partner's page. */
export function neighbours(w, h) {
  if (![w, h].every((n) => Number.isInteger(n) && n > 0) || w * h > LARGEST) throw new RangeError('there is no such board');
  const key = w * 1000 + h;
  let list = sizes.get(key);
  if (!list) {
    list = Array.from({ length: w * h }, (_, i) => {
      const x = i % w, y = (i - x) / w, around = [];
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          if (nx !== x || ny !== y) around.push(ny * w + nx);
        }
      }
      return around;
    });
    sizes.set(key, list);
  }
  return list;
}

/** Per cell: MINE, or how many mines touch it. */
function count(mined, near) {
  return mined.map((m, i) => (m ? MINE : near[i].reduce((sum, j) => sum + (mined[j] ? 1 : 0), 0)));
}

/** Random layout: never a mine on `origin`, and none next to it as long as they fit elsewhere. */
function scatter(rng, { w, h, mines, origin }, near) {
  const close = new Set([origin, ...near[origin]]);
  const far = [];
  for (let i = 0; i < w * h; i++) if (!close.has(i)) far.push(i);
  const spots = [...rng.shuffle(far), ...rng.shuffle(near[origin])].slice(0, mines);
  const mined = new Array(w * h).fill(false);
  for (const i of spots) mined[i] = true;
  return mined;
}

/**
 * Open everything pure logic can reach from `origin`: single numbers, pairs of overlapping numbers, and the mine total.
 * Returns the per-cell knowledge: 0 unknown, 1 safe and open, 2 certainly a mine.
 */
export function solve(field, origin, near, mines) {
  const known = new Uint8Array(field.length);
  let unknown = field.length, minesLeft = mines;
  const dirty = new Set();
  const touch = (i) => { if (known[i] === 1 && field[i] > 0) dirty.add(i); for (const j of near[i]) if (known[j] === 1 && field[j] > 0) dirty.add(j); };
  const open = (start) => {
    const queue = [start];
    while (queue.length) {
      const i = queue.pop();
      if (known[i]) continue;
      known[i] = 1; unknown--; touch(i);
      if (field[i] === 0) for (const j of near[i]) if (!known[j]) queue.push(j);
    }
  };
  const mark = (i) => { if (!known[i]) { known[i] = 2; unknown--; minesLeft--; touch(i); } };
  const facts = (i) => {
    const cells = []; let left = field[i];
    for (const j of near[i]) { if (known[j] === 0) cells.push(j); else if (known[j] === 2) left--; }
    return { cells, left };
  };

  open(origin);
  while (unknown > 0) {
    if (dirty.size) {
      const i = dirty.values().next().value;
      dirty.delete(i);
      const a = facts(i);
      if (!a.cells.length) continue;
      if (a.left === 0) { a.cells.forEach(open); continue; }
      if (a.left === a.cells.length) { a.cells.forEach(mark); continue; }
      // Compare with every number that shares a neighbour (they are at most two steps away).
      const others = new Set();
      for (const c of a.cells) for (const j of near[c]) if (j !== i && known[j] === 1 && field[j] > 0) others.add(j);
      for (const j of others) {
        const b = facts(j);
        const onlyA = a.cells.filter((c) => !b.cells.includes(c));
        const onlyB = b.cells.filter((c) => !a.cells.includes(c));
        if (!onlyA.length && !onlyB.length) continue;
        if (a.left - b.left === onlyA.length) { onlyA.forEach(mark); onlyB.forEach(open); }
        else if (b.left - a.left === onlyB.length) { onlyB.forEach(mark); onlyA.forEach(open); }
        else continue;
        dirty.add(i);
        break;
      }
      continue;
    }
    if (minesLeft === 0) { for (let i = 0; i < known.length; i++) if (!known[i]) open(i); continue; }
    break;
  }
  return known;
}

/** Nudge mines away from where the solver gets stuck until the whole board follows from the first click. */
function solvable(rng, spec, near, attempts) {
  let mined = scatter(rng, spec, near);
  const close = new Set([spec.origin, ...near[spec.origin]]);
  for (let round = 0, stale = 0; round < attempts; round++) {
    const field = count(mined, near);
    const known = solve(field, spec.origin, near, spec.mines);
    const edgeMines = [], edgeSafe = [], insideSafe = [];
    let open = 0;
    for (let i = 0; i < known.length; i++) {
      if (known[i] === 1) open++;
      if (known[i]) continue;
      const edge = near[i].some((j) => known[j] === 1);
      if (edge) (mined[i] ? edgeMines : edgeSafe).push(i);
      else if (!mined[i] && !close.has(i)) insideSafe.push(i);
    }
    if (open === known.length - spec.mines) return field;
    // Too few options left to repair this one: start over with a new layout.
    const to = insideSafe.length ? insideSafe : edgeSafe;
    if (!edgeMines.length || !to.length || ++stale > 60) { mined = scatter(rng, spec, near); stale = 0; continue; }
    mined = mined.slice();
    mined[rng.pick(edgeMines)] = false;
    mined[rng.pick(to)] = true;
  }
  return null;
}

let cached = null; // replaying the opening move must not repeat the search

/** @returns {number[]} field: MINE or 0..8 for each cell */
export function createField({ seed, w, h, mines, origin, noGuess = false }) {
  const key = JSON.stringify([seed, w, h, mines, origin, noGuess]);
  if (cached?.key === key) return cached.field;
  const near = neighbours(w, h), spec = { w, h, mines, origin };
  const attempts = Math.min(400, Math.floor(200000 / (w * h)));
  const field = (noGuess && solvable(createRng(`${seed}:logic:${origin}`), spec, near, attempts))
    || count(scatter(createRng(`${seed}:mines`), spec, near), near);
  cached = { key, field };
  return field;
}
