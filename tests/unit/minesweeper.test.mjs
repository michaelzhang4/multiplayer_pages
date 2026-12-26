import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOM, FLAG, HIDDEN, LIMITS, MINE, OPEN, SIZES,
  away, boardSize, by, chordTargets, endsWithout, isBoom, isFlag, isOpen, isOver, minesLeft, neighbours, reduce, seatOf, setup,
} from '../../js/games/minesweeper/logic.js';
import { createAim } from '../../js/games/minesweeper/aim.js';
import { createField, solve } from '../../js/games/minesweeper/board.js';
import minesweeper from '../../js/games/minesweeper/index.js';
import { vetted } from '../../js/games/minesweeper/vet.js';
import { createRng } from '../../js/core/rng.js';
import { GAMES } from '../../js/games/registry.js';

const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const start = (size = 'small', seed = 's', extra = {}) => freeze(setup({ seed, options: { size, ...extra }, startingSeat: 0 }));
let clock = 1000;
const act = (state, seat, action) => freeze(reduce(state, action, { seat, now: (clock += 100) }));
const reveal = (s, seat, i) => act(s, seat, { type: 'reveal', i });
const flag = (s, seat, i, on = true) => act(s, seat, { type: 'flag', i, on });
const chord = (s, seat, i, cells) => act(s, seat, { type: 'chord', i, ...(cells && { cells }) });
const go = (s, seat, gone = true) => freeze(away(s, seat, gone, { now: (clock += 100) }));

/** A running game on a hand-drawn board: '*' is a mine. Nothing is open yet. */
const custom = (...rows) => table(2, ...rows);
function table(seats, ...rows) {
  const w = rows[0].length, h = rows.length, chars = rows.join('').split('');
  const near = neighbours(w, h);
  const field = chars.map((c, i) => (c === '*' ? MINE : near[i].filter((j) => chars[j] === '*').length));
  const mines = chars.filter((c) => c === '*').length;
  return freeze({
    ...setup({ seed: 'x', options: { size: 'small' }, startingSeat: 0, seats }), w, h, mines, field, origin: 0, phase: 'playing',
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

// ---------------------------------------------------------------- three and four

test('a tile knows whose it is, for each of the four. The numbers of the first two are the old ones', () => {
  const all = [FLAG, OPEN, BOOM].flatMap((kind) => [0, 1, 2, 3].map((seat) => [kind, seat, by(kind, seat)]));
  assert.deepEqual(all.filter(([, seat]) => seat < 2).map(([, , c]) => c), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(all.map(([, , c]) => c)).size, 12);
  for (const [kind, seat, c] of all) assert.deepEqual([isFlag(c), isOpen(c), isBoom(c), seatOf(c)], [kind === FLAG, kind === OPEN, kind === BOOM, seat], `${kind} ${seat}`);
  assert.deepEqual([isFlag(HIDDEN), isOpen(HIDDEN), isBoom(HIDDEN)], [false, false, false]);
});

test('four on one board: each has one life, all flags count, and whoever is left can still win', () => {
  let s = table(4, '*.*.*', '.....', '.....', '....*');
  assert.deepEqual([s.alive, s.away], [[true, true, true, true], [false, false, false, false]]);
  s = reveal(s, 2, 6);
  assert.deepEqual([seatOf(s.cells[6]), s.field[6]], [2, 2]);
  s = flag(s, 3, 0);
  assert.equal(flag(s, 1, 0), s, 'a second flag is no toggle');
  s = reveal(s, 0, 2);                                             // Ana hits the other mine at that number
  s = chord(s, 1, 6);
  assert.deepEqual([s.alive, s.last.boom], [[false, true, true, true], []], 'the flag of one, the hit mine of another, and a third one opens');
  s = reveal(s, 1, 4); s = reveal(s, 3, 19);
  assert.deepEqual([s.alive, s.phase], [[false, false, true, false], 'playing']);
  for (const seat of [0, 1, 3]) for (const type of ['reveal', 'flag', 'chord']) assert.equal(act(s, seat, { type, i: 9, on: true }), s, 'ghosts do nothing');
  while (s.phase === 'playing') s = reveal(s, 2, s.cells.findIndex((c, i) => c === HIDDEN && s.field[i] !== MINE));
  assert.deepEqual([s.phase, s.alive], ['won', [false, false, true, false]]);
  assert.deepEqual([[0, by(FLAG, 3)], [2, by(BOOM, 0)], [4, by(BOOM, 1)], [19, by(BOOM, 3)]].map(([i, c]) => s.cells[i] === c), [true, true, true, true]);
});

test('three or four lose only when all of them are out', () => {
  for (const seats of [3, 4]) {
    let s = table(seats, '****.', '.....', '.....');
    for (let seat = 0; seat < seats; seat++) { assert.equal(s.phase, 'playing'); s = reveal(s, seat, seat); }
    assert.deepEqual([s.phase, s.last.seat, s.alive.includes(true), s.endedAt > 0], ['lost', seats - 1, false, true]);
  }
  assert.equal(act(table(3, '*..', '...'), 3, { type: 'flag', i: 0, on: true }).last.n, 0, 'there is no fourth seat at a table for three');
});

test('opening around a number opens only what whoever clicked has seen covered', () => {
  let s = reveal(custom('*.*', '...', '...'), 0, 4);
  s = flag(flag(s, 0, 0), 1, 2);
  const seen = chordTargets(s, 4);
  assert.equal(chord(s, 0, 4, seen).phase, 'won');
  const moved = flag(flag(s, 1, 2, false), 1, 1);                  // the flag goes from a mine to a safe tile just before the click comes in
  assert.deepEqual(chord(moved, 0, 4).alive, [false, true], 'without that a life would be gone');
  assert.equal(chord(moved, 0, 4, seen), moved);
  const less = reveal(s, 1, 7);                                    // one of them has been opened meanwhile
  assert.deepEqual(chord(less, 0, 4, seen).last.opened.toSorted((a, b) => a - b), [1, 3, 5, 6, 8].filter((i) => less.cells[i] === HIDDEN));
  for (const cells of ['all', 7, null, {}]) assert.equal(chord(s, 0, 4, cells).phase, 'won', 'an older page does not say it');
});

test('somebody goes: nobody waits for them, their flags and their life stay, and they play on when they are back', () => {
  let s = table(3, '*..*', '....', '....', '...*');
  s = flag(s, 2, 0);
  const gone = go(s, 2);
  assert.deepEqual([gone.phase, gone.away, gone.alive, gone.cells, gone.last], ['playing', [false, false, true], s.alive, s.cells, s.last]);
  assert.equal(go(gone, 2), gone, 'they are gone already');
  assert.equal(go(s, 0, false), s, 'they are here');
  assert.equal(go(s, 3), s, 'there is no such seat');
  const back = go(gone, 2, false);
  assert.deepEqual(back, s);
  assert.equal(reveal(back, 2, 5).last.seat, 2);
  s = reveal(reveal(gone, 0, 3), 1, 4);
  assert.deepEqual([s.phase, s.alive], ['playing', [false, true, true]]);
});

test('it is lost when nobody who is there can open a tile, and only if they have really gone', () => {
  let s = table(3, '***.', '....', '....');
  s = reveal(reveal(s, 0, 0), 1, 1);
  assert.deepEqual([s.phase, endsWithout(s, [2]), endsWithout(s, [0]), endsWithout(s, [])], ['playing', true, false, false]);
  assert.deepEqual([minesweeper.goOn(s, [2]), minesweeper.goOn(s, [0, 1])], ['End the game', null], 'the words on the button');
  const end = go(s, 2);
  assert.deepEqual([end.phase, end.alive, end.last.type, end.last.seat, end.last.n, end.endedAt > 0], ['lost', [false, false, true], 'away', 2, s.last.n + 1, true]);
  assert.equal(go(end, 2, false), end, 'it is over');
  assert.equal(endsWithout(end, [2]), false);

  s = go(table(3, '***.', '....', '....'), 2);                     // the third one goes first, then the others hit a mine
  s = reveal(s, 0, 0);
  assert.equal(s.phase, 'playing');
  s = reveal(s, 1, 1);
  assert.deepEqual([s.phase, s.alive], ['lost', [false, false, true]]);

  s = reveal(table(3, '***.', '....', '....'), 0, 0);
  assert.equal(go(go(s, 0), 1).phase, 'playing', 'a ghost and somebody else go, one plays on');
});

test('the definition fits the shell', () => {
  const [fewest, most] = GAMES.find((g) => g.id === 'minesweeper').players;
  assert.ok(fewest <= 2 && most === 4, `for ${fewest} to ${most}`);
  for (let seats = fewest; seats <= most; seats++) assert.equal(setup({ seed: 's', options: {}, startingSeat: 0, seats }).alive.length, seats);
  assert.equal(minesweeper.logic.away, away);
  assert.deepEqual(Object.keys(setup({ seed: 's', options: {}, startingSeat: 1 })).sort(), Object.keys(setup({ seed: 's', options: {}, startingSeat: 1, seats: 4 })).sort());
});

// ---------------------------------------------------------------- one person alone

const alone = (size, seed) => freeze(setup({ seed, options: { size }, startingSeat: 0, seats: 1 }));

test('alone it is the original: the first click is safe and opens an area, and the first mine ends it', () => {
  for (const [size, seed] of [['small', 'a'], ['small', 'b'], ['medium', 'a']]) {
    const s = alone(size, seed);
    for (let i = 0; i < s.cells.length; i++) {
      const next = reveal(s, 0, i);
      assert.deepEqual([next.phase === 'lost', next.alive, next.field[i]], [false, [true], 0]);
      assert.ok(next.last.opened.length >= 4);
    }
    const open = reveal(s, 0, 40), mines = open.field.flatMap((n, i) => (n === MINE ? [i] : []));
    assert.equal(mines.length, s.mines);
    for (const i of mines) {
      const end = reveal(open, 0, i);
      assert.deepEqual([end.phase, end.alive, end.last.boom, end.safeLeft], ['lost', [false], [i], open.safeLeft]);
      assert.ok(end.endedAt > end.startedAt);
      for (const type of ['reveal', 'flag', 'chord']) assert.equal(act(end, 0, { type, i: end.cells.indexOf(HIDDEN), on: true }), end, 'nothing moves any more');
    }
    let won = open;
    while (!isOver(won)) won = reveal(won, 0, won.cells.findIndex((c, i) => c === HIDDEN && won.field[i] !== MINE));
    assert.deepEqual([won.phase, won.alive, won.safeLeft, won.cells.some(isBoom)], ['won', [true], 0, false]);
  }
});

test('alone, a number with all its flags opens the rest, and a wrong flag costs the game', () => {
  let s = reveal(table(1, '*.*', '...', '...'), 0, 4);
  s = flag(s, 0, 0);
  assert.equal(chord(s, 0, 4), s, 'one flag is missing');
  assert.equal(reveal(s, 0, 0), s, 'a flagged tile stays shut');
  assert.equal(chord(flag(s, 0, 2), 0, 4).phase, 'won');
  const end = chord(flag(s, 0, 1), 0, 4);
  assert.deepEqual([end.phase, end.alive, end.last.boom, end.cells[1]], ['lost', [false], [2], FLAG]);
});

test('whoever plays alone finds the board as they left it', () => {
  const s = reveal(alone('small', 'gone'), 0, 40);
  assert.equal(go(s, 0), s);
  assert.deepEqual([endsWithout(s, [0]), minesweeper.goOn(s, [0])], [false, null], 'there is nobody who could go on without them');
});

// ---------------------------------------------------------------- what a click was meant for

/** One screen: `see(state)` shows what somebody else has done, `wait(ms)` lets time pass. My own clicks show at once. */
function screen(me, state) {
  let now = 5000;
  const p = {
    state, wait(ms) { now += ms; }, see(next) { p.aim.update(next, p.state); p.state = next; return next; },
    aim: createAim(me, { watch: () => now, dispatch: (action) => p.see(freeze(reduce(p.state, action, { seat: me, now }))) }),
    open: (i, at) => p.aim.open(p.state, i, at), chord: (i, at, sure) => p.aim.chord(p.state, i, at, sure), flag: (i, at) => p.aim.flag(p.state, i, at),
  };
  p.aim.update(state, null);
  return p;
}
const covered = (s, mine = false) => s.cells.findIndex((c, i) => c === HIDDEN && (s.field[i] === MINE) === mine);

test('a click just after somebody else has laid out the mines was meant for the empty board', () => {
  const empty = start('small', 'aim'), theirs = reveal(empty, 0, 40), other = reveal(empty, 0, 30);
  for (const [ms, o] of [[0, -1], [499, -1], [500, 40]]) {
    const p = screen(1, empty);
    p.see(theirs);
    p.wait(ms);
    assert.deepEqual(p.open(covered(theirs, true)), { type: 'reveal', i: covered(theirs, true), o }, `${ms} ms later`);
    assert.deepEqual(p.state.alive, [true, o === -1]);
  }
  const p = screen(1, empty);
  assert.deepEqual(p.open(40), { type: 'reveal', i: 40, o: -1 });
  assert.equal(p.state.origin, 40);
  assert.equal(p.open(covered(p.state)).o, 40, 'my own first click: I know the board I am looking at');
  p.wait(1000);
  p.see(other);
  assert.equal(p.open(covered(other)).o, -1, 'the board of somebody else takes the place of mine');
  p.wait(1000);
  p.see(reveal(empty, 1, 40));
  assert.equal(p.open(covered(p.state)).o, -1, 'and mine that of somebody else');
});

test('whoever comes a moment too late with a click on a tile does not open what is around it', () => {
  let s = custom('*.*..', '.....', '.....', '....*');
  s = flag(flag(s, 1, 0), 1, 2);
  const open = reveal(s, 1, 6), cells = chordTargets(open, 6), p = screen(0, s);
  assert.equal(cells.length, 6);
  p.see(open);
  p.wait(399);
  assert.deepEqual([p.chord(6), p.open(6), p.state], [null, null, open]);
  p.wait(1);
  assert.deepEqual(p.chord(6), { type: 'chord', i: 6, o: 0, cells });
  const sure = screen(0, s);
  sure.see(open);
  assert.ok(sure.chord(6, undefined, true), 'the middle button never means "open this tile"');
  const own = screen(1, s);
  assert.ok(own.open(6));
  assert.deepEqual(own.chord(6), { type: 'chord', i: 6, o: 0, cells }, 'two quick clicks of my own');
  const later = screen(1, s);                                      // a click of mine that takes effect only now, because of what somebody else has done
  later.see(open);
  assert.equal(later.chord(6), null);
  // I have opened it on my screen, and somebody else according to the page that runs the game.
  const both = screen(0, s);
  both.open(6); both.wait(900); both.see(open);
  assert.ok(both.chord(6));
});

test('a flag that somebody takes away in the last moment opens nothing', () => {
  let s = custom('*.*..', '.....', '.....', '....*');
  s = flag(flag(flag(s, 1, 0), 1, 2), 1, 7);                       // 0 and 2 are right, 7 is not
  s = reveal(s, 1, 6);
  assert.deepEqual(chordTargets(s, 6), []);
  const next = flag(s, 1, 2, false);                               // now the number fits, but with a wrong flag
  assert.ok(chordTargets(next, 6).includes(2));
  for (const what of ['chord', 'open']) for (const [ms, type] of [[399, null], [400, what === 'chord' ? 'chord' : 'reveal']]) {
    const p = screen(0, s);
    p.see(next);
    p.wait(ms);
    assert.equal(p[what](what === 'chord' ? 6 : 2)?.type ?? null, type, `${what}, ${ms} ms later`);
  }
  const p = screen(0, s), sure = p.see(next);
  assert.deepEqual([p.chord(6, undefined, true), p.state], [null, sure], 'with the middle button either');
  const own = screen(1, s);
  assert.deepEqual(own.flag(2), { type: 'flag', i: 2, on: false });
  assert.equal(own.chord(6)?.type, 'chord', 'I have taken it away myself');
});

test('two go for the same flag: the click that comes a moment later meant the same', () => {
  const s = custom('*....', '.....'), theirs = flag(s, 1, 0), p = screen(0, s);
  p.see(theirs);
  p.wait(599);
  assert.equal(p.flag(0), null, 'it is flagged');
  p.wait(1);
  assert.deepEqual(p.flag(0), { type: 'flag', i: 0, on: false });
  const q = screen(0, theirs);
  q.see(flag(theirs, 1, 0, false));
  q.wait(599);
  assert.equal(q.flag(0), null, 'it is gone');
  q.wait(1);
  assert.deepEqual(q.flag(0), { type: 'flag', i: 0, on: true });
  assert.deepEqual(q.flag(0), { type: 'flag', i: 0, on: false }, 'my own at any time');
  assert.deepEqual(q.flag(0), { type: 'flag', i: 0, on: true });
  q.see(reveal(q.state, 1, 4));
  assert.equal(q.flag(4), null, 'an open tile takes no flag');
});

test('a click counts from when the finger came down, however long the page took to look at it', () => {
  let s = custom('*.*..', '.....', '.....', '....*');
  s = flag(flag(s, 1, 0), 1, 2);
  const at = (from, to, what, i, ms) => { const p = screen(0, from); p.see(to); p.wait(3000); return p[what](i, 5000 + ms); }; // it changes at 5000, and the page had much to do
  const open = reveal(s, 1, 6), free = flag(open, 1, 2, false), empty = start('small', 'aim'), board = reveal(empty, 0, 40);
  assert.deepEqual([-10, 0, 399, 400].map((ms) => at(s, open, 'chord', 6, ms)?.type ?? null), [null, null, null, 'chord']);
  assert.deepEqual([-10, 399, 400].map((ms) => at(open, free, 'open', 2, ms)?.type ?? null), [null, null, 'reveal']);
  assert.deepEqual([-10, 599, 600].map((ms) => at(open, free, 'flag', 2, ms)?.on ?? null), [null, null, true]);
  assert.deepEqual([-10, 599, 600].map((ms) => at(free, open, 'flag', 2, ms)?.on ?? null), [null, null, false]);
  assert.deepEqual([-10, 499, 500].map((ms) => at(empty, board, 'open', covered(board), ms).o), [-1, -1, 40]);
  assert.deepEqual([-1e9, 5e3, 1e9, NaN].map((ms) => at(s, open, 'chord', 6, ms)?.type), Array(4).fill('chord'), 'a browser with another clock: it counts from now');
});

test('alone every click counts at once, however fast they come', () => {
  const again = (page) => page.see(freeze(structuredClone(page.state))); // a friend who has come in later may run the room: then it comes back from there
  const p = screen(0, alone('small', 'aim'));
  assert.deepEqual(p.open(40), { type: 'reveal', i: 40, o: -1 });
  while (!isOver(p.state)) {
    again(p);
    const i = covered(p.state), clicks = [() => p.flag(i), () => p.flag(i), () => p.open(i)].map((click) => { const action = click(); again(p); return action; });
    assert.deepEqual(clicks, [{ type: 'flag', i, on: true }, { type: 'flag', i, on: false }, { type: 'reveal', i, o: 40 }]);
  }
  assert.equal(p.state.phase, 'won');

  const q = screen(0, flag(flag(table(1, '*.*..', '.....', '.....', '....*'), 0, 0), 0, 2)), cells = [1, 5, 7, 10, 11, 12];
  assert.ok(q.open(6));
  again(q);
  assert.deepEqual(q.chord(6), { type: 'chord', i: 6, o: 0, cells }, 'a double click on a tile');
});

// ---------------------------------------------------------------- tables from elsewhere

test('the page shows an honest table as it is, with one to four', () => {
  for (const seats of [1, 2, 3, 4]) for (const size of ['small', 'medium']) {
    let s = freeze(setup({ seed: `vet ${seats}`, options: { size }, startingSeat: 0, seats }));
    const same = () => { const v = vetted(JSON.parse(JSON.stringify(s)), seats), { n, type, seat, i = null } = s.last; assert.deepEqual(v, { ...Object.fromEntries(Object.keys(v).map((k) => [k, s[k]])), last: { n, type, seat, i } }); };
    same();
    s = flag(s, seats - 1, 3); same();
    s = reveal(s, 0, 40); same();
    for (let seat = 0; seat < seats; seat++) { s = flag(s, seat, s.cells.findIndex((c, i) => c === HIDDEN && s.field[i] === MINE)); same(); }
    for (let seat = 0; seat < seats; seat++) { s = reveal(s, seat, s.cells.findIndex((c, i) => c === HIDDEN && s.field[i] === MINE)); same(); }
    assert.equal(s.phase, 'lost');
    assert.equal(new Set(s.cells.filter(isBoom).map(seatOf)).size, seats, 'tiles of all of them');
  }
});

test('a table that no honest page would send shows nothing that cannot be, and a board that cannot be is refused', () => {
  const s = JSON.parse(JSON.stringify(reveal(start('small', 'vet'), 0, 40))), look = (change, seats = 2) => vetted({ ...s, ...change }, seats);
  const odd = [13, -1, 1.5, '3', null, NaN, {}, by(OPEN, 2), by(FLAG, 3)], cells = s.cells.map((c, i) => odd[i] ?? c);
  assert.deepEqual(look({ cells }).cells.slice(0, odd.length), odd.map(() => HIDDEN), 'for two');
  assert.deepEqual(look({ cells }, 4).cells.slice(7, 9), [by(OPEN, 2), by(FLAG, 3)], 'for four');
  assert.deepEqual(look({ field: null }).cells.filter((c) => c !== HIDDEN), [], 'nothing is open before there are mines');
  assert.deepEqual(look({ field: s.field.map((n, i) => (i < 4 ? ['x', 9, -7, null][i] : n)) }).field.slice(0, 4), [0, 0, 0, 0]);
  for (const junk of [undefined, null, 7, 'abc', [], {}]) {
    const v = look({ cells: junk, field: junk, mines: junk, phase: junk, origin: junk, safeLeft: junk, alive: junk, away: junk, startedAt: junk, endedAt: junk, last: junk });
    assert.deepEqual([v.cells.length, v.alive.length, v.away.length, typeof v.phase, Number.isInteger(v.origin), Number.isInteger(v.last.seat)], [81, 2, 2, 'string', true, true]);
    assert.doesNotMatch(JSON.stringify(v), /undefined|abc/);
  }
  for (const [w, h] of [[1e9, 1e9], [1e-300, 1e300], [9.5, 9], ['9', 9], [null, 9], [0, 9], [-9, -9]]) assert.throws(() => look({ w, h }), RangeError, `${w} x ${h}`);
  for (const nothing of [null, undefined, 5, 'x', []]) assert.throws(() => vetted(nothing, 2), RangeError);
});

// ---------------------------------------------------------------- whole games

/** Random but mostly sensible play, so games get deep before they end. */
function play(size, seed, seats = 2) {
  const rng = createRng(`fuzz${seed}`);
  let s = freeze(setup({ seed, options: { size, w: 5 + rng.int(36), h: 5 + rng.int(26), mines: rng.int(400) }, startingSeat: 0, seats }));
  const log = [];
  for (let step = 0; step < 6000 && !isOver(s); step++) {
    const seat = rng.int(seats), i = rng.int(s.cells.length), roll = rng.next();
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
    assert.equal(s.phase === 'lost', !s.alive.includes(true) && s.safeLeft > 0);
    assert.equal(s.phase === 'won', s.safeLeft === 0);
  }
  return { state: s, log };
}

test('random games on every size keep every invariant and replay to the same state', () => {
  const ends = { won: 0, lost: 0 };
  for (const size of ['small', 'medium', 'large', 'marathon', 'custom']) {
    for (let k = 0; k < (size === 'small' ? 40 : 6); k++) {
      const seed = `${size}${k}`, seats = 1 + (k % 4), { state, log } = play(size, seed, seats);
      ends[state.phase] = (ends[state.phase] ?? 0) + 1;
      const rng = createRng(`fuzz${seed}`);
      let again = setup({ seed, options: { size, w: 5 + rng.int(36), h: 5 + rng.int(26), mines: rng.int(400) }, startingSeat: 0, seats });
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
