import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOM, FLAG, HIDDEN, LIMITS, MINE, OPEN, SIZES,
  boardSize, chordTargets, isBoom, isFlag, isOpen, isOver, minesLeft, neighbours, reduce, setup,
} from '../../js/games/minesweeper/logic.js';
import { createField, solve } from '../../js/games/minesweeper/board.js';
import { createRng } from '../../js/core/rng.js';

const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const start = (size = 'small', seed = 's', extra = {}) => freeze(setup({ seed, options: { size, ...extra }, startingSeat: 0 }));
let clock = 1000;
const act = (state, seat, action) => freeze(reduce(state, action, { seat, now: (clock += 100) }));
const reveal = (s, seat, i) => act(s, seat, { type: 'reveal', i });
const flag = (s, seat, i, on = true) => act(s, seat, { type: 'flag', i, on });
const chord = (s, seat, i) => act(s, seat, { type: 'chord', i });

/** A running game on a hand-drawn board: '*' is a mine. Nothing is open yet. */
function custom(...rows) {
  const w = rows[0].length, h = rows.length, chars = rows.join('').split('');
  const near = neighbours(w, h);
  const field = chars.map((c, i) => (c === '*' ? MINE : near[i].filter((j) => chars[j] === '*').length));
  const mines = chars.filter((c) => c === '*').length;
  return freeze({
    ...setup({ seed: 'x', options: { size: 'small' }, startingSeat: 0 }), w, h, mines, field, origin: 0, phase: 'playing',
    cells: chars.map(() => HIDDEN), safeLeft: w * h - mines, startedAt: 1,
  });
}

test('a board that cannot be is refused at once, for a table can come from the partner', () => {
  const s = start('small', 'a');
  for (const [w, h] of [[1e9, 1e9], [1, 1e9], [1e-300, 1e300], [9.5, 9], ['9', 9], [null, 9], [0, 9], [-9, -9]]) assert.throws(() => reduce({ ...s, w, h }, { type: 'reveal', i: 40 }, { seat: 0, now: 1 }), RangeError, `${w} x ${h}`);
});

test('the first click is safe and opens an area, from every cell on several seeds', () => {
  for (const seed of ['a', 'b', 'c', 'd']) {
    for (const size of ['small', 'medium']) {
      const s = start(size, seed);
      for (let i = 0; i < s.cells.length; i++) {
        const next = reveal(s, i % 2, i);
        assert.deepEqual(next.alive, [true, true]);
        assert.equal(next.field[i], 0, `cell ${i} should have no mine next to it`);
        assert.ok(next.last.opened.length >= 4);
        assert.equal(next.field.filter((n) => n === MINE).length, s.mines);
      }
    }
  }
  for (const size of ['large', 'marathon']) {
    const s = start(size, 'z');
    for (let i = 0; i < s.cells.length; i += 7) assert.equal(reveal(s, 0, i).field[i], 0);
  }
});

test('the first click is still safe when the board is too dense to open an area', () => {
  for (let i = 0; i < 25; i++) {
    const field = createField({ seed: 'dense', w: 5, h: 5, mines: 24, origin: i });
    assert.notEqual(field[i], MINE);
    assert.equal(field.filter((n) => n === MINE).length, 24);
  }
});

test('board sizes and clamping', () => {
  assert.deepEqual(SIZES.medium, { w: 16, h: 16, mines: 40 });
  assert.deepEqual(boardSize({}), SIZES.medium);
  assert.deepEqual(boardSize({ size: 'nope' }), SIZES.medium);
  assert.deepEqual(boardSize({ size: 'custom', w: 1, h: 1e9, mines: 1e9 }), { w: LIMITS.w[0], h: LIMITS.h[1], mines: 5 * 30 - 9 });
  assert.deepEqual(boardSize({ size: 'custom', w: 'x', h: null, mines: NaN }), { w: 16, h: 16, mines: 40 });
  assert.equal(boardSize({ size: 'custom', w: 10, h: 10, mines: -4 }).mines, 1);
  const s = start('custom', 'c', { w: 12, h: 7, mines: 20 });
  const next = reveal(s, 0, 40);
  assert.equal(next.field.filter((n) => n === MINE).length, 20);
  assert.equal(next.cells.length, 84);
});

test('numbers count the mines around them and the timer starts on the first reveal', () => {
  const s = start('large', 'n');
  assert.equal(s.startedAt, null);
  assert.equal(flag(s, 0, 3).startedAt, null);
  const next = freeze(reduce(s, { type: 'reveal', i: 200 }, { seat: 1, now: 777 }));
  assert.equal(next.startedAt, 777);
  assert.equal(next.endedAt, null);
  const near = neighbours(next.w, next.h);
  next.field.forEach((n, i) => { if (n !== MINE) assert.equal(n, near[i].filter((j) => next.field[j] === MINE).length); });
});

test('flood fill opens the whole empty area and its rim, once', () => {
  const s = custom('....*', '.....', '.....', '*....');
  const next = reveal(s, 1, 6);
  assert.equal(next.last.opened.length, 18);
  assert.equal(new Set(next.last.opened).size, next.last.opened.length);
  assert.ok(next.last.opened.every((i) => next.cells[i] === OPEN + 1));
  assert.equal(next.phase, 'won');
  assert.equal(next.safeLeft, 0);
});

test('flags block opening, flooding and chording over them', () => {
  let s = custom('.....', '.....', '.....', '....*');
  s = flag(s, 0, 7);
  assert.equal(reveal(s, 0, 7), s, 'own flag blocks');
  assert.equal(reveal(s, 1, 7), s, 'partner flag blocks');
  s = reveal(s, 1, 0);
  assert.equal(s.cells[7], FLAG);
  assert.equal(s.safeLeft, 1);
  assert.equal(s.phase, 'playing');
  s = flag(s, 1, 7, false);
  assert.equal(s.cells[7], HIDDEN, 'either player may remove any flag');
  assert.equal(reveal(s, 0, 7).phase, 'won');
});

test('flags belong to whoever placed them; flagging twice at once leaves one flag', () => {
  let s = start();
  s = flag(s, 1, 4);
  assert.equal(s.cells[4], FLAG + 1);
  assert.equal(flag(s, 0, 4), s, 'second flag is a no-op, not a toggle');
  assert.equal(flag(s, 1, 4), s);
  assert.equal(minesLeft(s), 9);
  s = flag(s, 0, 4, false);
  assert.equal(flag(s, 1, 4, false), s);
  assert.equal(minesLeft(s), 10);
});

test('chording uses flags from both players', () => {
  let s = custom('*.*', '...', '...');
  s = reveal(s, 0, 4);
  assert.equal(s.field[4], 2);
  assert.equal(chord(s, 0, 4), s, 'not enough flags');
  s = flag(s, 0, 0);
  assert.equal(chord(s, 0, 4), s);
  s = flag(s, 1, 2);
  assert.deepEqual(chordTargets(s, 4).sort(), [1, 3, 5, 6, 7, 8]);
  s = chord(s, 1, 4);
  assert.equal(s.phase, 'won');
  assert.deepEqual(s.alive, [true, true]);
});

test('chording needs an open number', () => {
  let s = custom('*..', '...', '...', '...');
  assert.equal(chord(s, 0, 4), s, 'hidden cell');
  s = flag(s, 0, 0);
  assert.equal(chord(s, 0, 0), s, 'flag');
  s = reveal(s, 0, 11);
  assert.equal(isOpen(s.cells[11]), true);
  assert.equal(chord(s, 0, 11), s, 'empty cell');
});

test('a chord on a wrong flag costs the player who chorded their life', () => {
  let s = custom('*..', '...', '..*', '...');
  s = reveal(s, 0, 1);
  s = flag(s, 1, 2);
  s = chord(s, 0, 1);
  assert.deepEqual(s.alive, [false, true]);
  assert.equal(s.cells[0], BOOM);
  assert.deepEqual(s.last.boom, [0]);
  assert.equal(isOpen(s.cells[4]), true, 'the safe neighbours still open');
  assert.equal(s.cells[2], FLAG + 1);
  assert.equal(s.phase, 'playing');
});

test('one chord through several mines costs one life', () => {
  let s = custom('**..', '....', '....', '...*');
  s = reveal(s, 1, 5);
  s = flag(s, 0, 8); s = flag(s, 0, 9);
  s = chord(s, 1, 5);
  assert.deepEqual(s.alive, [true, false]);
  assert.deepEqual(s.last.boom, [0, 1]);
  assert.equal(s.cells[0], BOOM + 1);
  assert.equal(s.cells[1], BOOM + 1);
  assert.equal(s.phase, 'playing');
});

test('an exploded mine counts as known when chording', () => {
  let s = custom('*.*', '...', '...', '...');
  s = reveal(s, 1, 4);
  s = reveal(s, 0, 0);
  assert.deepEqual(s.alive, [false, true]);
  assert.equal(minesLeft(s), 1);
  s = flag(s, 1, 2);
  s = chord(s, 1, 4);
  assert.deepEqual(s.alive, [false, true]);
  s = reveal(s, 1, 9);
  assert.equal(s.phase, 'won');
});

test('a ghost can do nothing; the partner can still win', () => {
  let s = custom('*....', '.....', '....*');
  s = reveal(s, 0, 0);
  assert.deepEqual(s.alive, [false, true]);
  assert.equal(s.phase, 'playing');
  for (const type of ['reveal', 'flag', 'chord']) for (let i = 0; i < 15; i++) assert.equal(act(s, 0, { type, i, on: true }), s);
  s = reveal(s, 1, 7);
  assert.equal(s.phase, 'won');
  assert.ok(isOver(s));
  assert.ok(s.endedAt > 0);
  assert.deepEqual(s.alive, [false, true]);
});

test('lost only when both are out, and then nothing moves', () => {
  let s = custom('*...*', '.....', '.....');
  s = reveal(s, 1, 4);
  assert.equal(isOver(s), false);
  s = reveal(s, 0, 0);
  assert.equal(s.phase, 'lost');
  assert.ok(isOver(s));
  assert.equal(reveal(s, 0, 7), s);
  assert.equal(flag(s, 1, 7), s);
});

test('both first clicks at the same moment: the second one is never fatal', () => {
  const s = start('medium', 'race');
  const board = reveal(s, 0, 0);
  let blocked = 0;
  for (let i = 0; i < board.cells.length; i++) {
    if (board.cells[i] !== HIDDEN) continue;
    const next = act(board, 1, { type: 'reveal', i, o: -1 });
    assert.deepEqual(next.alive, [true, true]);
    if (board.field[i] === MINE) { assert.equal(next, board); blocked++; } else assert.ok(isOpen(next.cells[i]));
    if (board.field[i] === MINE) assert.deepEqual(act(board, 1, { type: 'reveal', i, o: 0 }).alive, [true, false]);
  }
  assert.equal(blocked, 40);
});

test('malformed actions return the same state', () => {
  const s = reveal(start(), 0, 40);
  const bad = [null, undefined, 0, 'reveal', [], {}, { type: 'reveal' }, { type: 'reveal', i: -1 }, { type: 'reveal', i: 81 },
    { type: 'reveal', i: 1.5 }, { type: 'reveal', i: '1' }, { type: 'reveal', i: NaN }, { type: 'flag', i: 0 },
    { type: 'flag', i: 0, on: 'yes' }, { type: 'nope', i: 0 }, { type: 'chord', i: null }, { type: '__proto__', i: 0 }];
  for (const action of bad) assert.equal(act(s, 0, action), s, JSON.stringify(action));
  assert.equal(act(s, 2, { type: 'flag', i: 0, on: true }), s);
  assert.equal(act(s, undefined, { type: 'flag', i: 0, on: true }), s);
});

test('state survives JSON and `last.n` grows by one per applied action', () => {
  let s = start('small', 'json');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  const a = reveal(s, 0, 40), b = flag(a, 1, a.cells.indexOf(HIDDEN));
  assert.deepEqual([s.last.n, a.last.n, b.last.n], [0, 1, 2]);
  assert.deepEqual(JSON.parse(JSON.stringify(b)), b);
});

/** Random but mostly sensible play, so games get deep before they end. */
function play(size, seed) {
  const rng = createRng(`fuzz${seed}`);
  let s = freeze(setup({ seed, options: { size, w: 5 + rng.int(36), h: 5 + rng.int(26), mines: rng.int(400) }, startingSeat: 0 }));
  const log = [];
  for (let step = 0; step < 6000 && !isOver(s); step++) {
    const seat = rng.int(2), i = rng.int(s.cells.length), roll = rng.next();
    let action = { type: roll < 0.5 ? 'reveal' : roll < 0.75 ? 'chord' : 'flag', i, on: rng.next() < 0.7 };
    if (s.field && action.type !== 'chord' && rng.next() < 0.97) action = s.field[i] === MINE ? { type: 'flag', i, on: true } : isFlag(s.cells[i]) ? { type: 'flag', i, on: false } : { type: 'reveal', i };
    const before = s, now = step * 50;
    s = freeze(reduce(s, action, { seat, now }));
    log.push([action, seat, now]);
    if (s === before) continue;
    assert.equal(s.last.n, before.last.n + 1);
    assert.equal(s.safeLeft, s.cells.filter((c, k) => s.field?.[k] !== MINE && !isOpen(c)).length - (s.field ? 0 : s.mines));
    s.cells.forEach((c, k) => {
      if (isOpen(c)) assert.notEqual(s.field[k], MINE);
      if (isBoom(c)) assert.equal(s.field[k], MINE);
      if (isOpen(before.cells[k]) || isBoom(before.cells[k])) assert.equal(c, before.cells[k]);
    });
    assert.equal(s.phase === 'lost', !s.alive[0] && !s.alive[1] && s.safeLeft > 0);
    assert.equal(s.phase === 'won', s.safeLeft === 0);
  }
  return { state: s, log };
}

test('random games on every size keep every invariant and replay to the same state', () => {
  const ends = { won: 0, lost: 0 };
  for (const size of ['small', 'medium', 'large', 'marathon', 'custom']) {
    for (let k = 0; k < (size === 'small' ? 40 : 6); k++) {
      const seed = `${size}${k}`, { state, log } = play(size, seed);
      ends[state.phase] = (ends[state.phase] ?? 0) + 1;
      const rng = createRng(`fuzz${seed}`);
      let again = setup({ seed, options: { size, w: 5 + rng.int(36), h: 5 + rng.int(26), mines: rng.int(400) }, startingSeat: 0 });
      for (const [action, seat, now] of log) again = reduce(again, action, { seat, now });
      assert.deepEqual(again, state);
    }
  }
  assert.ok(ends.won > 0 && ends.lost > 0, JSON.stringify(ends));
});

test('"No guessing" boards follow from the first click by logic alone, quickly and deterministically', () => {
  for (const size of ['small', 'medium', 'large']) {
    const { w, h, mines } = SIZES[size];
    let solved = 0;
    for (let k = 0; k < 12; k++) {
      const spec = { seed: `ng${k}`, w, h, mines, origin: (k * 37) % (w * h), noGuess: true };
      const t = performance.now(), field = createField(spec), ms = performance.now() - t;
      assert.ok(ms < 1500, `${size} took ${ms.toFixed(0)} ms`);
      assert.equal(field.filter((n) => n === MINE).length, mines);
      assert.equal(field[spec.origin], 0);
      createField({ ...spec, seed: 'evict the cache' });
      assert.deepEqual(createField(spec), field);
      const known = solve(field, spec.origin, neighbours(w, h), mines);
      if (known.filter((v) => v === 1).length === w * h - mines) solved++;
    }
    assert.ok(solved >= 11, `${size}: ${solved}/12 solvable`);
  }
});
