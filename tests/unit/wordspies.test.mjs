import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  CLUE_LENGTH, KINDS, SIZE, SPIES, TURNS, canClue, canGuess, canMark, canPick, canStop, checkClue, isOver, parseClue, reduce, setup, spies, view, visible,
} from '../../js/games/wordspies/logic.js';
import { vetted } from '../../js/games/wordspies/vet.js';
import { WORDS } from '../../js/games/wordspies/words.js';

// ---------------------------------------------------------------- helpers

const start = (seed = 1, options = {}) => setup({ seed: String(seed), options, startingSeat: 0 });
const act = (state, seat, action) => reduce(state, action, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const range = Array.from({ length: SIZE }, (_, i) => i);
const of = (state, a, b) => range.filter((i) => state.keys[0][i] === a && (b === undefined || state.keys[1][i] === b));
const CLUE = { type: 'clue', word: 'qqq', count: 2 }; // no word in the list contains it
const guess = (i) => ({ type: 'guess', i });
/** Words the guesser `seat` should pick, by what they are on the partner's key. */
const picks = (state, seat, kind) => range.filter((i) => canPick(state, seat, i) && state.keys[1 - seat][i] === kind);

/** Plays one whole turn: a clue, `hits` right guesses, then a stop or a bystander. */
function turn(state, hits = 1, ending = 'stop') {
  const giver = state.giver ?? 0, seat = 1 - giver;
  let s = act(state, giver, CLUE);
  assert.notEqual(s, state);
  for (let k = 0; k < hits && s.phase === 'guess'; k++) s = act(s, seat, guess(picks(s, seat, 'agent')[0]));
  if (s.phase !== 'guess') return s;
  return act(s, seat, ending === 'stop' ? { type: 'stop' } : guess(picks(s, seat, ending)[0]));
}
/** The state once the turns have run out. */
function dawn(seed = 1) {
  let s = act(start(seed), 0, CLUE);
  s = act(s, 1, guess(picks(s, 1, 'bystander')[0]));
  while (s.phase !== 'sudden') s = turn(s, 0, 'bystander');
  return freeze(s);
}

// ---------------------------------------------------------------- words

test('words: at least 500, unique, plain, short enough for a small phone', () => {
  assert.ok(WORDS.length >= 500, `${WORDS.length}`);
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const w of WORDS) assert.match(w, /^[a-z]{3,8}$/);
  assert.ok(WORDS.filter((w) => w.length === 3).length < 30, 'very short words hide inside too many clues');
});

test('setup: 25 different words that do not contain each other, deterministic by seed, plain JSON', () => {
  const seen = new Set();
  for (let seed = 0; seed < 300; seed++) {
    const { words } = start(seed);
    assert.equal(words.length, SIZE);
    words.forEach((a, i) => words.forEach((b, j) => { if (i !== j) assert.ok(!a.includes(b), `${a} contains ${b}`); }));
    words.forEach((w) => { assert.ok(WORDS.includes(w)); seen.add(w); });
  }
  assert.ok(seen.size > WORDS.length * 0.95, 'every word gets its turn');
  assert.deepEqual(start('a'), start('a'));
  assert.notDeepEqual(start('a').words, start('b').words);
  assert.deepEqual(JSON.parse(JSON.stringify(start('a'))), start('a'));
  assert.ok(!JSON.stringify(start('secretseed')).includes('secretseed'), 'the seed is not kept');
});

test('keys: 9 agents, 3 assassins and 13 bystanders each, overlapping the right way, spread over the board', () => {
  const where = range.map(() => 0);
  for (let seed = 0; seed < 2000; seed++) {
    const s = start(seed);
    for (const key of s.keys) assert.deepEqual(KINDS.map((k) => key.filter((x) => x === k).length), [9, 13, 3]);
    const count = (a, b) => of(s, a, b).length;
    assert.deepEqual([
      count('agent', 'agent'), count('agent', 'bystander'), count('bystander', 'agent'), count('agent', 'assassin'), count('assassin', 'agent'),
      count('assassin', 'assassin'), count('assassin', 'bystander'), count('bystander', 'assassin'), count('bystander', 'bystander'),
    ], [3, 5, 5, 1, 1, 1, 1, 1, 7]);
    assert.equal(range.filter((i) => s.keys.some((k) => k[i] === 'agent')).length, SPIES);
    s.keys[0].forEach((k, i) => { if (k === 'agent') where[i]++; });
  }
  for (const n of where) assert.ok(n > 600 && n < 840, `an agent lies anywhere equally often (720 expected, got ${n})`);
});

test('options: 9, 10 or 11 turns, anything else is the standard game', () => {
  for (const n of TURNS) assert.equal(start(1, { turns: String(n) }).left, n);
  for (const turns of [undefined, null, '8', 99, 'x', {}, -1]) assert.equal(start(1, { turns }).left, 9);
  assert.equal(setup({ seed: 'x' }).left, 9);
});

// ---------------------------------------------------------------- turns

test('either player may give the first clue, and only one of them does', () => {
  const s = freeze(start());
  assert.deepEqual([canClue(s, 0), canClue(s, 1), canGuess(s, 0), canGuess(s, 1)], [true, true, false, false]);
  for (const seat of [0, 1]) {
    const a = act(s, seat, CLUE);
    assert.deepEqual([a.phase, a.giver, a.clue, a.left], ['guess', seat, { seat, word: 'qqq', count: 2 }, 9]);
    assert.equal(act(a, 1 - seat, CLUE), a, 'the second one comes too late');
    assert.equal(act(a, seat, guess(0)), a, 'the giver does not guess');
  }
});

test('an agent is found for both and guessing goes on without a limit', () => {
  let s = act(start(), 0, { ...CLUE, count: 1 });
  for (const [k, i] of picks(s, 1, 'agent').slice(0, 6).entries()) {
    s = freeze(act(s, 1, guess(i)));
    assert.deepEqual([s.found[i], s.hits, s.phase, s.left], [1, k + 1, 'guess', 9], 'also beyond the number in the clue');
    assert.equal(act(s, 1, guess(i)), s, 'a found word is out of the game');
  }
});

test('the giver\'s key decides, not the guesser\'s', () => {
  const s = act(start(), 0, CLUE);
  const [mineOnly] = of(s, 'bystander', 'agent'); // an agent on the guesser's own key only
  const a = act(s, 1, guess(mineOnly));
  assert.deepEqual([a.found[mineOnly], a.tried[mineOnly], a.phase, a.giver, a.left], [null, [false, true], 'clue', 1, 8]);
});

test('a bystander ends the turn and stays open for the other player only', () => {
  let s = act(start(), 0, CLUE);
  const [i] = of(s, 'bystander', 'agent');
  s = freeze(act(s, 1, guess(i)));
  assert.equal(visible(s, i), true);
  s = act(s, 1, CLUE);
  assert.equal(canPick(s, 0, i), true, 'the other player may still find it');
  assert.equal(act(s, 0, guess(i)).found[i], 0);
  // Tried by both: out of the game.
  s = act(start(), 0, CLUE);
  const [j] = of(s, 'bystander', 'bystander');
  s = act(act(act(s, 1, guess(j)), 1, CLUE), 0, guess(j));
  assert.deepEqual([s.tried[j], visible(s, j)], [[true, true], false]);
  s = act(s, 0, CLUE);
  assert.equal(act(s, 1, guess(j)), s);
});

test('an assassin ends the game at once', () => {
  const s = act(start(), 1, CLUE);
  const [i] = picks(s, 0, 'assassin');
  const a = act(s, 0, guess(i));
  assert.deepEqual([a.phase, a.over, isOver(a)], ['over', { won: false, reason: 'assassin', i, spies: 0 }, true]);
  for (const seat of [0, 1]) for (const action of [CLUE, guess(3), { type: 'stop' }, { type: 'mark', i: 3, on: true }]) assert.equal(act(a, seat, action), a);
});

test('stopping takes at least one right guess, and costs a turn', () => {
  let s = freeze(act(start(), 0, CLUE));
  assert.equal(canStop(s, 1), false);
  assert.equal(act(s, 1, { type: 'stop' }), s);
  s = freeze(act(s, 1, guess(picks(s, 1, 'agent')[0])));
  assert.equal(act(s, 0, { type: 'stop' }), s, 'only the guesser stops');
  s = act(s, 1, { type: 'stop' });
  assert.deepEqual([s.phase, s.giver, s.left, s.clue, s.hits], ['clue', 1, 8, null, 0]);
});

test('every turn costs one of the turns, then roles swap', () => {
  let s = start();
  const givers = [];
  for (let k = 0; k < 8; k++) {
    const before = s.left;
    s = turn(s, 1, k % 2 ? 'stop' : 'bystander');
    assert.equal(s.left, before - 1);
    givers.push(s.giver);
  }
  assert.deepEqual(givers, [1, 0, 1, 0, 1, 0, 1, 0]);
});

test('a player whose nine agents are all found gives no more clues', () => {
  let s = act(start(), 0, CLUE);
  for (const i of picks(s, 1, 'agent')) s = act(s, 1, guess(i)); // all nine of key 0 in one go
  assert.deepEqual([spies(s), s.done, s.phase, s.giver, s.left], [9, [true, false], 'clue', 1, 8], 'and the turn is over by itself');
  s = turn(s, 1);
  assert.deepEqual([s.giver, s.left, canClue(s, 0)], [1, 7, false], 'the other one gives all remaining clues');
  s = act(s, 1, CLUE);
  for (const i of picks(s, 0, 'agent')) s = act(s, 0, guess(i));
  assert.deepEqual(s.over, { won: true, reason: 'all', i: s.last.i, spies: 15 });
});

test('all 15 found wins, also with the very last guess of the last turn', () => {
  let s = act(start(4), 0, CLUE);
  for (const i of picks(s, 1, 'agent')) s = act(s, 1, guess(i));
  while (s.left > 1) s = turn(s, 0, 'bystander');
  s = act(s, 1, CLUE);
  for (const i of picks(s, 0, 'agent')) s = act(s, 0, guess(i));
  assert.deepEqual([s.over.won, s.left], [true, 1]);
});

// ---------------------------------------------------------------- sudden death

test('sudden death: no clues, no stopping, no marks, either player guesses', () => {
  const s = dawn();
  assert.deepEqual([s.left, s.giver, s.clue, s.over], [0, null, null, null]);
  for (const seat of [0, 1]) {
    assert.equal(canGuess(s, seat), true);
    assert.equal(act(s, seat, CLUE), s);
    assert.equal(act(s, seat, { type: 'stop' }), s);
    assert.equal(act(s, seat, { type: 'mark', i: picks(s, seat, 'agent')[0], on: true }), s);
    const a = act(s, seat, guess(picks(s, seat, 'agent')[0]));
    assert.deepEqual([spies(a), a.phase], [spies(s) + 1, 'sudden']);
  }
});

test('sudden death: any wrong guess loses, a right one for everybody wins', () => {
  const s = dawn();
  assert.equal(act(s, 0, guess(picks(s, 0, 'bystander')[0])).over.reason, 'dawn');
  assert.equal(act(s, 1, guess(picks(s, 1, 'assassin')[0])).over.reason, 'assassin');
  let w = s;
  while (!w.over) { const seat = picks(w, 0, 'agent').length ? 0 : 1; w = act(w, seat, guess(picks(w, seat, 'agent')[0])); }
  assert.deepEqual([w.over.won, w.over.spies, w.left], [true, 15, 0]);
});

test('sudden death: a player with nothing left to find cannot guess, and own mistakes stay closed', () => {
  let s = dawn();
  const [closed] = range.filter((i) => s.tried[i][0]);
  assert.equal(act(s, 0, guess(closed)), s);
  while (picks(s, 1, 'agent').length) s = act(s, 1, guess(picks(s, 1, 'agent')[0]));
  assert.deepEqual([s.done[0], canGuess(s, 1), canGuess(s, 0)], [true, false, true]);
  assert.equal(act(s, 1, guess(picks(s, 0, 'agent')[0])), s);
});

// ---------------------------------------------------------------- clues

test('typed clues: a word, or a word and a number', () => {
  const cases = { 'river 3': ['river', 3], '  River   0 ': ['River', 0], river: ['river', null], 'river3': ['river3', null], 'two words 2': ['two words', 2], 3: ['3', null], '': ['', null], 'river 12': ['river 12', null] };
  for (const [text, [word, count]] of Object.entries(cases)) assert.deepEqual(parseClue(text), { word, count });
  assert.deepEqual(parseClue(undefined), { word: '', count: null });
});

test('a clue is one word', () => {
  const s = start();
  for (const w of ['qqq', 'Qéqé', 'qq-qq', 'q’qq', 'q.q', '7qq', 'ЩЩЩ', 'q'.repeat(CLUE_LENGTH)]) assert.deepEqual(checkClue(s, w), { word: w }, w);
  assert.deepEqual(checkClue(s, '  qqq '), { word: 'qqq' });
  for (const w of ['qq qq', '<b>', '77', '-', '--', 'q-', '!', 'qq\nqq', 'qq\u0000', '\u202eqq', 'q/q', '👀', {}, null, 7, ['qqq']]) assert.equal(checkClue(s, w).error, 'word', JSON.stringify(w));
  assert.equal(checkClue(s, ' ').error, 'empty');
  assert.equal(checkClue(s, 'q'.repeat(CLUE_LENGTH + 1)).error, 'long');
  assert.equal(checkClue(s, 'q'.repeat(1e6)).error, 'word');
});

test('a clue may not be, contain or be contained in a visible word', () => {
  const s = freeze({ ...start(), words: ['river', 'candle', ...start().words.slice(2).map((_, i) => 'zz' + String.fromCharCode(97 + i))] });
  for (const [text, at] of [['river', 0], ['RIVERS', 0], ['riverbank', 0], ['ri-ver', 0], ['Rivér', 0], ['can', 1], ['Candle’s', 1], ['iv', 0]]) {
    assert.deepEqual(checkClue(s, text), { error: 'board', at }, text);
    assert.equal(act(s, 0, { type: 'clue', word: text, count: 1 }), s, `${text} is refused by the rules too`);
  }
  assert.deepEqual(checkClue(s, 'water'), { word: 'water' });
  // Found, or tried by both: no longer on the board. Tried by one: still there.
  assert.deepEqual(checkClue({ ...s, found: s.found.with(0, 1) }, 'rivers'), { word: 'rivers' });
  assert.deepEqual(checkClue({ ...s, tried: s.tried.with(0, [true, true]) }, 'rivers'), { word: 'rivers' });
  assert.equal(checkClue({ ...s, tried: s.tried.with(0, [true, false]) }, 'rivers').error, 'board');
});

test('clue numbers go from 0 to 9', () => {
  const s = freeze(start());
  for (let n = 0; n <= 9; n++) assert.equal(act(s, 0, { ...CLUE, count: n }).clue.count, n);
  for (const count of [-1, 10, 1.5, '2', null, undefined, NaN, Infinity]) assert.equal(act(s, 0, { ...CLUE, count }), s);
});

// ---------------------------------------------------------------- marks

test('marks belong to the guesser and go when the turn ends', () => {
  let s = freeze(act(start(), 0, CLUE));
  const [a, b] = picks(s, 1, 'agent'), mark = (i, on = true) => ({ type: 'mark', i, on });
  assert.equal(act(s, 0, mark(a)), s, 'a mark by the giver would give it away');
  s = freeze(act(act(s, 1, mark(a)), 1, mark(b)));
  assert.deepEqual(s.marks, [a, b]);
  assert.equal(s.log.length, 1, 'thinking is not a move');
  assert.equal(act(s, 1, mark(a)), s);
  assert.equal(act(s, 1, { type: 'mark', i: a }), s);
  assert.deepEqual(act(s, 1, mark(a, false)).marks, [b]);
  s = act(s, 1, guess(a));
  assert.deepEqual(s.marks, [b], 'a found word loses its mark');
  assert.equal(act(s, 1, mark(a)), s);
  assert.deepEqual(act(s, 1, { type: 'stop' }).marks, []);
  assert.equal(act(start(), 0, mark(3)).marks.length, 0);
});

// ---------------------------------------------------------------- secrets

const agrees = (state, seat, i) => state.found[i] === seat || state.tried[i][seat]; // `seat` has seen what i is on the partner's key

test('a view is the same for every partner key that fits what is public', () => {
  let compared = 0;
  for (let seed = 0; seed < 150; seed++) {
    const rng = createRng(`leak${seed}`);
    fuzz(seed, rng, (s) => {
      if (s.over) return;
      for (const seat of [0, 1]) {
        const hidden = range.filter((i) => !agrees(s, seat, i)), other = 1 - seat;
        const values = rng.shuffle(hidden.map((i) => s.keys[other][i])), key = s.keys[other].slice();
        hidden.forEach((i, k) => { key[i] = values[k]; });
        if (key.every((k, i) => k !== 'agent' || s.found[i] !== null) !== s.done[other]) continue; // whether a key is complete is announced
        const twin = { ...s, keys: s.keys.with(other, key) };
        assert.deepEqual(view(twin, seat), view(s, seat));
        compared++;
      }
    });
  }
  assert.ok(compared > 2000, `${compared}`);
});

test('a view has my key and nothing about the other one until the end, then both', () => {
  const s = start(9), names = ['clue', 'done', 'found', 'giver', 'hits', 'key', 'keys', 'last', 'left', 'log', 'marks', 'over', 'phase', 'seat', 'tried', 'turns', 'words'];
  for (const seat of [0, 1]) {
    const v = view(s, seat);
    assert.deepEqual(Object.keys(v).sort(), names, 'a new field has to be checked for leaks first');
    assert.deepEqual([v.key, v.keys, v.seat], [s.keys[seat], null, seat]);
  }
  const over = act(act(s, 0, CLUE), 1, guess(picks(act(s, 0, CLUE), 1, 'assassin')[0]));
  assert.deepEqual(view(over, 1).keys, over.keys);
});

// ---------------------------------------------------------------- robustness

/** A whole game of random legal moves. */
function fuzz(seed, rng, each = () => {}) {
  let s = freeze(start(seed, { turns: String(rng.pick(TURNS)) })), moves = 0;
  each(s);
  while (!s.over) {
    assert.ok(++moves < 200, 'games end');
    const seats = [0, 1].filter((x) => canClue(s, x) || canGuess(s, x));
    assert.ok(seats.length, 'somebody can always move');
    const seat = rng.pick(seats);
    let action;
    if (canClue(s, seat)) action = { type: 'clue', word: 'qqq', count: rng.int(10) };
    else if (canStop(s, seat) && rng.int(4) === 0) action = { type: 'stop' };
    else {
      const open = range.filter((i) => canPick(s, seat, i)), good = picks(s, seat, 'agent'), i = rng.pick(rng.int(3) ? good : open);
      action = canMark(s, seat, i) && rng.int(5) === 0 && !s.marks.includes(i) ? { type: 'mark', i, on: true } : guess(i);
    }
    const next = freeze(act(s, seat, action));
    assert.notEqual(next, s, JSON.stringify([s.phase, seat, action]));
    assert.equal(next.last.n, s.last.n + 1);
    s = next;
    each(s);
  }
  return s;
}

test('fuzz: every game ends, input is never changed, and the books always balance', () => {
  const reasons = {};
  for (let seed = 0; seed < 600; seed++) {
    const end = fuzz(seed, createRng(`fuzz${seed}`), (s) => {
      const unfinished = s.phase === 'guess' || (s.over && s.left > 0) ? 1 : 0;
      assert.equal(s.turns - s.left, s.log.filter((e) => e.type === 'clue').length - unfinished, 'one clue, one turn');
      assert.ok(s.left >= 0);
      assert.equal(spies(s), s.log.filter((e) => e.kind === 'agent').length);
      for (const i of range) {
        if (s.found[i] !== null) assert.equal(s.keys[1 - s.found[i]][i], 'agent');
        for (const seat of [0, 1]) if (s.tried[i][seat]) assert.equal(s.keys[1 - seat][i], 'bystander');
      }
      assert.deepEqual(s.done, s.keys.map((key) => key.every((k, i) => k !== 'agent' || s.found[i] !== null)));
      assert.equal(s.phase === 'guess', s.clue !== null && !s.over);
      assert.equal(isOver(s), s.phase === 'over');
      if (s.over) assert.equal(s.over.won, spies(s) === SPIES);
    });
    reasons[end.over.reason] = (reasons[end.over.reason] ?? 0) + 1;
  }
  assert.deepEqual(Object.keys(reasons).sort(), ['all', 'assassin', 'dawn']);
});

test('junk of every kind changes nothing', () => {
  const states = [start(), act(start(), 0, CLUE), dawn()].map(freeze);
  const junk = [undefined, null, 0, 'clue', [], {}, { type: null }, { type: '__proto__' }, { type: 'constructor' }, { type: 'guess' }, { type: 'mark' }, { type: 'clue' },
    ...[-1, 25, 1.5, '3', null, NaN, [3], {}, 1e9].flatMap((i) => [{ type: 'guess', i }, { type: 'mark', i, on: true }]),
    { type: 'clue', word: {}, count: 1 }, { type: 'clue', word: ['qqq'], count: 1 }, { type: 'clue', word: 'qqq' }, { type: 'clue', word: '<img src=x>', count: 1 }, { type: 'mark', i: 3, on: 'yes' }];
  for (const s of states) {
    for (const action of junk) for (const seat of [0, 1]) assert.equal(act(s, seat, action), s, JSON.stringify(action));
    for (const seat of [2, -1, '0', null, undefined]) assert.equal(reduce(s, CLUE, { seat }), s);
    assert.equal(reduce(s, CLUE), s);
  }
});

// ---------------------------------------------------------------- what arrives from the other page

test('vetted: a real view passes through unchanged', () => {
  for (let seed = 0; seed < 120; seed++) {
    fuzz(seed, createRng(`vet${seed}`), (s) => {
      for (const seat of [0, 1]) { const v = view(s, seat); assert.deepEqual(vetted(v), v); }
    });
  }
});

test('vetted: whatever is sent, a complete and plain view comes out', () => {
  const evil = '"><img src=x onerror=alert(1)>', odd = [undefined, null, evil, -1, 1e9, NaN, 2.5, [], {}, [evil], { type: evil }, Array(3000).fill(evil), Array(40).fill(0), true];
  const real = view(turn(start(), 2), 1), over = view(fuzz(1, createRng('vet')), 0);
  const check = (v) => {
    assert.deepEqual(Object.keys(v).sort(), Object.keys(real).sort());
    for (const k of ['words', 'key', 'found', 'tried']) assert.equal(v[k].length, SIZE, k);
    for (const w of v.words) assert.ok(typeof w === 'string' && w.length <= 12);
    for (const k of [...v.key, ...(v.keys ?? []).flat()]) assert.ok(KINDS.includes(k));
    assert.ok(v.left >= 0 && v.left <= v.turns && TURNS.includes(v.turns));
    if (v.phase === 'guess') assert.ok(v.clue && v.giver === v.clue.seat);
    assert.equal(v.phase === 'over', v.over !== null);
    assert.ok(v.log.length <= 400 && v.marks.length <= SIZE);
    for (const e of [v.last, ...v.log]) for (const [k, x] of Object.entries(e)) assert.ok(k === 'word' ? typeof x === 'string' && x.length <= CLUE_LENGTH : ['type', 'kind'].includes(k) ? /^[a-z]+$/.test(x) : typeof x === 'number' || typeof x === 'boolean', `${k}: ${x}`);
    for (const seat of [0, 1]) for (const i of range) { canPick(v, seat, i); canMark(v, seat, i); canStop(v, seat); visible(v, i); } // and the rules can read it
  };
  for (const junk of odd) check(vetted(junk));
  for (const base of [real, over]) for (const field of Object.keys(base)) for (const junk of odd) {
    check(vetted({ ...base, [field]: junk }));
    if (base[field] && typeof base[field] === 'object' && !Array.isArray(base[field])) for (const inner of Object.keys(base[field])) check(vetted({ ...base, [field]: { ...base[field], [inner]: junk } }));
  }
});
