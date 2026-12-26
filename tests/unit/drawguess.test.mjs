import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { MAX_GUESSES, TOTALS, TWISTS, away, endsWithout, isOver, reduce, setup, view } from '../../js/games/drawguess/logic.js';
import { MAX_GUESS, matches, sameGuess, stem, tidy, tokens } from '../../js/games/drawguess/guess.js';
import { EASY, HARD, SITUATIONS, SUBJECTS, lookup } from '../../js/games/drawguess/words.js';
import { COLOURS, FLAG, H, MAX, SIZES, W, blank, change, count, inkUsed, isEmpty, parse, point, write, xOf, yOf } from '../../js/games/drawguess/ink.js';
import { Painter } from '../../js/games/drawguess/raster.js';
import { PIECE, createInk } from '../../js/games/drawguess/sync.js';
import game from '../../js/games/drawguess/index.js';
import guide from '../../js/games/drawguess/guide.js';
import { TWIST_NAMES } from '../../js/games/drawguess/art.js';

const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const start = (options = {}, seed = 's1', startingSeat = 0) => freeze(setup({ seed, options: { drawings: '10', twists: 'some', timer: 'off', ...options }, startingSeat }));
const T = 1_700_000_000_000;
const act = (s, seat, action, now = T) => freeze(reduce(s, action, { seat, now }));
const does = (s, seat, action, now) => { const n = act(s, seat, action, now); assert.notEqual(n, s, `refused: ${JSON.stringify(action)}`); assert.equal(n.last.n, s.last.n + 1); return n; };
const refuses = (s, seat, action, now) => assert.equal(act(s, seat, action, now), s, `accepted: ${JSON.stringify(action)}`);
const pick = (s, card = 0, now = T) => does(s, s.artist, { type: 'pick', deal: s.deal, card }, now);
const say = (s, text) => does(s, 1 - s.artist, { type: 'guess', d: s.d, text });
const answers = (s) => lookup(s.word).parts.map((p) => p.name);
const find = (s) => answers(s).reduce((x, text) => (x.phase === 'draw' && x.d === s.d ? say(x, text) : x), s);
const word = (name) => [...EASY, ...HARD, ...SUBJECTS, ...SITUATIONS].find((w) => w.name === name)?.all ?? assert.fail(`no word ${name}`);

// ---------------------------------------------------------------- words

test('word lists: large enough, no answer twice, every silly combination is valid', () => {
  assert.ok(EASY.length >= 350 && HARD.length >= 250 && SUBJECTS.length >= 60 && SITUATIONS.length >= 60);
  const seen = new Map();
  for (const w of [...EASY, ...HARD]) {
    assert.match(w.name, /^[a-z][a-z' -]*$/, w.name);
    for (const v of w.all) {
      const key = stem(tokens(v).join(''));
      assert.ok(!seen.has(key) || seen.get(key) === w.name, `${v} belongs to ${w.name} and ${seen.get(key)}`);
      seen.set(key, w.name);
    }
  }
  for (const list of [SUBJECTS, SITUATIONS]) assert.equal(new Set(list.map((w) => w.name)).size, list.length);
  for (const a of SUBJECTS) for (const b of SITUATIONS) {
    const card = lookup({ kind: 'silly', name: a.name, extra: b.name });
    assert.equal(card.parts.length, 2);
    assert.match(card.text, /^an? [a-z]/);
    assert.ok(card.text.includes(a.name) && card.text.includes(b.name) && card.text.length <= 60, card.text);
    assert.ok(!matches(b.all, a.name) && !matches(a.all, b.name), `${card.text}: one answer finds both`);
  }
  assert.equal(lookup({ kind: 'easy', name: 'constructor' }), null);
});

test('guesses that count', () => {
  for (const [w, text] of [
    ['penguin', 'Penguin'], ['penguin', 'PENGUINS!!'], ['penguin', 'a penguin'], ['penguin', 'is it the penguin?'], ['penguin', 'pengiun'], ['penguin', 'pengin'], ['penguin', 'penguinn'],
    ['ice cream', 'icecream'], ['ice cream', 'ice-creams'], ['ice cream', 'an Ice  Cream cone'], ['snowman', 'snow man'], ['snowman', 'snow-men'], ['cherry', 'cherries'], ['cookie', 'biscuits'],
    ['potato', 'potatoes'], ['mouse', 'mice'], ['tooth', 'teeth'], ['box', 'boxes'], ['house', 'houses'], ['sofa', 'couch'], ['airplane', 'aeroplane'], ['moustache', 'mustache'], ['cactus', 'cacti'],
    ['hot air balloon', 'hot-air balloon'], ['hot air balloon', 'hotair baloon'], ['treehouse', 'tree house'], ['yo yo', 'yoyo'], ['shirt', 't-shirt'], ['hot dog', 'hotdogs'], ['bow and arrow', 'bow & arrow'],
    ['omelette', 'Omelètte'], ['pizza', 'pìzza'], ['elephant', 'elephnat'], ['zebra', 'zerba'], ['trampoline', 'jumping on a trampoline'], ['dice', 'die'], ['knife', 'knives'], ['nest', "bird's nest"],
  ]) assert.ok(matches(word(w), tidy(text)), `"${text}" should count for ${w}`);
});

test('the exact answer always counts: every way to say it, and every silly combination', () => {
  for (const [kind, list] of [['easy', EASY], ['hard', HARD]]) for (const { name, all } of list) for (const text of all) assert.ok(matches(lookup({ kind, name }).parts[0].all, text), `"${text}" should count for ${name}`);
  for (const a of SUBJECTS) for (const b of SITUATIONS) {
    const { text, parts } = lookup({ kind: 'silly', name: a.name, extra: b.name });
    assert.ok(parts.every((p) => matches(p.all, text)), `"${text}" should count`);
  }
});

test('guesses that do not count', () => {
  for (const [w, text] of [
    ['dog', 'hot dog'], ['snowman', 'snow'], ['star', 'starfish'], ['bridge', 'fridge'], ['fridge', 'bridge'], ['parrot', 'carrot'], ['clown', 'crown'], ['cat', 'caterpillar'], ['cat', 'car'], ['bat', 'cat'],
    ['tiger', 'timer'], ['candle', 'handle'], ['castle', 'cattle'], ['ball', 'football'], ['ball', 'crystal ball'], ['nose', 'no idea'], ['shoe', 'show'], ['ant', 'an'], ['ant', 'elephant'], ['monkey', 'money'],
    ['monkey', 'donkey'], ['wizard', 'lizard'], ['mountain', 'fountain'], ['pencil', 'pen'], ['pen', 'pencil'], ['rain', 'rainbow'], ['rainbow', 'rain'], ['house', 'dog house'], ['house', 'treehouse'],
    ['penguin', ''], ['penguin', '???'], ['penguin', 'bird'], ['mouse', 'computer mouse'], ['planet', 'plane'], ['book', 'cookbook'],
  ]) assert.ok(!matches(word(w), tidy(text)), `"${text}" should not count for ${w}`);
});

test('typed text is made harmless', () => {
  assert.equal(tidy('  a\n\tb\u0000\u202e c '), 'a b c');
  assert.equal([...tidy('😀'.repeat(200))].length, MAX_GUESS);
  assert.ok(tidy(`a${'\u0301'.repeat(300)}`).length <= 4);
  for (const bad of [null, 5, {}, ['x'], undefined]) assert.equal(tidy(bad), '');
  assert.ok(sameGuess('Snow man', 'snowmen') && !sameGuess('snow', 'snowman') && !sameGuess('?', '!'));
});

// ---------------------------------------------------------------- rules

test('options: number of drawings, twists, timer', () => {
  for (const n of TOTALS) assert.equal(start({ drawings: String(n) }).total, n);
  assert.equal(start({ drawings: '999' }).total, 10);
  for (let i = 0; i < 60; i++) for (const total of TOTALS) {
    const plan = (twists) => start({ drawings: String(total), twists }, `t${i}`).twists;
    assert.deepEqual(plan('off'), Array(total).fill(null));
    assert.ok(plan('always').every((t, k, all) => TWISTS.includes(t) && t !== all[k - 1]));
    const some = plan('some'), used = some.filter(Boolean);
    assert.equal(some[0], null);
    assert.equal(new Set(used).size, used.length);
    assert.ok(used.length >= 2 && used.length <= total / 2);
    assert.equal(some.filter((t, k) => t && k % 2).length * 2, used.length); // both artists get equally many
  }
  assert.equal(start().limit, 0);
  assert.equal(start({ timer: '90' }).limit, 90_000);
  assert.equal(start({ timer: '60' }).limit, 60_000);
  assert.equal(setup({ seed: 1 }).total, 10); // options missing
  assert.equal(start({}, 's', 1).artist, 1);
});

test('the lobby options and rules are complete', () => {
  assert.equal(game.id, 'drawguess');
  assert.equal(game.predict, false);
  const defaults = Object.fromEntries(game.options.map((o) => [o.key, o.default]));
  assert.deepEqual(defaults, { drawings: '10', twists: 'some', timer: 'off' });
  for (const o of game.options) for (const c of o.choices) assert.ok(isOver(play({ ...defaults, [o.key]: c.value }, `o${c.value}`)));
});

/** A whole match with quick answers. */
function play(options, seed) {
  let s = start(options, seed);
  while (!isOver(s)) s = find(pick(s, s.wall.length % 3));
  return s;
}

test('a match: the artists take turns, every drawing hangs lit, then the exhibition', () => {
  let s = start({ drawings: '6', twists: 'always' });
  for (let i = 0; i < 6; i++) {
    assert.equal(s.artist, i % 2);
    assert.equal(s.cards.length, 3);
    s = pick(s, i % 3);
    assert.equal(s.d, i + 1);
    s = find(say(s, `wrong ${i}`));
    assert.equal(s.last.type, 'found');
    assert.deepEqual(s.wall[i].best, [`wrong ${i}`]);
    assert.ok(s.wall[i].lit && s.wall[i].artist === i % 2 && TWISTS.includes(s.wall[i].twist));
  }
  assert.ok(isOver(s));
  for (const seat of [0, 1]) for (const type of ['pick', 'cards', 'guess', 'time', 'giveup', 'back', 'tick', 'flame']) refuses(s, seat, { type, d: s.d, deal: s.deal, card: 0, id: 1, text: 'x' });
});

test('no word comes back within a match, however often new cards are dealt', () => {
  let s = start({ drawings: '16' }, 'again');
  const names = [];
  while (!isOver(s)) {
    for (let k = 0; k < 3; k++) { names.push(...s.cards.flatMap((c) => [c.name, c.extra]).filter(Boolean)); s = does(s, s.artist, { type: 'cards', deal: s.deal }); }
    names.push(...s.cards.flatMap((c) => [c.name, c.extra]).filter(Boolean));
    s = find(pick(s, 2));
  }
  assert.equal(names.length, 16 * 4 * 4);
  assert.equal(new Set(names).size, names.length);
  // dealing for ever only ever repeats what was not drawn
  let t = pick(start({}, 'long'), 0);
  const drawn = t.word.name;
  t = find(t);
  for (let k = 0; k < 900; k++) { t = does(t, 1, { type: 'cards', deal: t.deal }); assert.ok(t.cards.every((c) => c.name !== drawn && lookup(c))); }
});

test('a silly combination has two parts, and the artist can accept either with a tick', () => {
  let s = pick(start(), 2);
  const [who, what] = answers(s);
  s = say(s, what);
  assert.deepEqual([s.found, s.last.type, s.guesses[0].hit, s.phase], [[false, true], 'part', 2, 'draw']);
  assert.deepEqual(view(s, 1).parts, [{ found: false, text: null }, { found: true, text: what }]);
  s = say(s, 'some creature');
  refuses(s, 0, { type: 'tick', d: s.d, id: 2, part: 1 }); // found already
  refuses(s, 0, { type: 'tick', d: s.d, id: 2, part: 2 });
  refuses(s, 1, { type: 'tick', d: s.d, id: 2, part: 0 }); // not the artist
  s = does(s, 0, { type: 'tick', d: s.d, id: 2, part: 0 });
  assert.deepEqual([s.last.type, s.last.how, s.phase, s.artist], ['found', 'tick', 'choose', 1]);
  assert.ok(s.wall[0].lit && s.wall[0].best.length === 0);
  // both in one sentence
  let both = pick(start({}, 'both'), 2);
  both = say(both, answers(both).join(' and '));
  assert.equal(both.last.type, 'found');
});

test('a flame glows for both and picks the guesses that stay with the drawing', () => {
  let s = pick(start());
  for (const t of ['one', 'two', 'three', 'four', 'five']) s = say(s, `zz${t}`);
  refuses(s, 1, { type: 'flame', d: s.d, id: 1 });
  s = does(s, 0, { type: 'flame', d: s.d, id: 1 });
  assert.ok(view(s, 1).guesses[0].hot);
  s = does(does(s, 0, { type: 'flame', d: s.d, id: 2 }), 0, { type: 'flame', d: s.d, id: 2 }); // on and off again
  s = find(s);
  assert.deepEqual(s.wall[0].best, ['zzone', 'zzfour', 'zzfive']);
  s = does(s, 0, { type: 'flame', d: s.d, id: 3 }); // still possible while the next cards are out
  assert.deepEqual(s.wall[0].best, ['zzone', 'zzthree', 'zzfive']);
  refuses(s, 1, { type: 'flame', d: s.d, id: 3 });
  refuses(s, 0, { type: 'flame', d: s.d, id: 6 }); // the right answer
  refuses(pick(s), 0, { type: 'flame', d: s.d, id: 3 });
});

test('giving up, going back, running out of time', () => {
  let s = pick(start({ timer: '60' }));
  assert.equal(s.endsAt, T + 60_000);
  refuses(s, 0, { type: 'giveup', d: s.d });
  refuses(s, 1, { type: 'giveup', d: s.d + 1 });
  const up = does(s, 1, { type: 'giveup', d: s.d });
  assert.deepEqual([up.wall[0].lit, up.last.type, up.last.how, up.artist, up.endsAt], [false, 'missed', 'giveup', 1, null]);
  refuses(s, 1, { type: 'back', d: s.d });
  const back = does(s, 0, { type: 'back', d: s.d });
  assert.deepEqual([back.wall.length, back.phase, back.artist, back.deal, back.word], [0, 'choose', 0, s.deal + 1, null]);
  assert.equal(pick(back).d, s.d + 1); // a dropped drawing keeps its number for itself
  refuses(s, 1, { type: 'time', d: s.d }, T + 59_999);
  for (const seat of [0, 1]) assert.equal(does(s, seat, { type: 'time', d: s.d }, T + 60_000).last.how, 'time');
  refuses(pick(start()), 1, { type: 'time', d: 1 }, T + 1e9); // no timer in this match
});

test('malformed and wrong-seat actions change nothing', () => {
  const choose = start(), draw = say(pick(choose), 'zzz');
  const junk = [null, undefined, 5, 'pick', [], {}, { type: null }, { type: 'nope' }, { type: 'constructor' }, { type: 'pick' }, { type: 'pick', deal: 1, card: 3 }, { type: 'pick', deal: 1, card: '0' }, { type: 'pick', deal: 1, card: 0.5 },
    { type: 'pick', deal: '1', card: 0 }, { type: 'cards' }, { type: 'cards', deal: 2 }, { type: 'guess', d: 1 }, { type: 'guess', d: 1, text: {} }, { type: 'guess', d: 1, text: '   ' }, { type: 'guess', d: 1, text: 'ZZZ' }, { type: 'guess', d: '1', text: 'x' },
    { type: 'tick', d: 1 }, { type: 'tick', d: 1, id: 1, part: '0' }, { type: 'tick', d: 1, id: 1, part: 'length' }, { type: 'tick', d: 1, id: 1, part: -1 }, { type: 'tick', d: 1, id: 99, part: 0 }, { type: 'flame', d: 1, id: '1' }, { type: 'flame', d: 0, id: 1 }, { type: 'time', d: 1 }];
  for (const s of [choose, draw]) for (const seat of [0, 1]) for (const a of junk) refuses(s, seat, a);
  for (const seat of [2, -1, '0', null, undefined]) { refuses(choose, seat, { type: 'pick', deal: 1, card: 0 }); refuses(draw, seat, { type: 'guess', d: 1, text: 'cat' }); }
  refuses(choose, 1, { type: 'pick', deal: 1, card: 0 });
  refuses(choose, 1, { type: 'cards', deal: 1 });
  refuses(draw, 0, { type: 'guess', d: 1, text: 'cat' }); // the artist does not guess
  for (const a of junk) assert.equal(reduce(draw, a, undefined), draw);
});

test('the guesser never receives the word, the cards or the seed; the state stays small', () => {
  const rng = createRng('leaks');
  let largest = 0;
  for (let g = 0; g < 120; g++) {
    let s = start({ drawings: rng.pick(['6', '10', '16']), twists: rng.pick(['off', 'some', 'always']), timer: rng.pick(['off', '60']) }, `SECRETSEED${g}`, g % 2);
    for (let k = 0; k < 400 && !isOver(s); k++) {
      const guesser = 1 - s.artist, seen = view(s, guesser), text = JSON.stringify(seen);
      largest = Math.max(largest, text.length, JSON.stringify(view(s, s.artist)).length);
      assert.ok(!text.includes('SECRETSEED') && !JSON.stringify(view(s, s.artist)).includes('SECRETSEED'));
      assert.deepEqual([seen.cards, seen.word, seen.deal], [null, null, 0]);
      const keys = Object.keys(seen).join();
      assert.equal(keys, 'seat,tag,total,limit,phase,artist,twist,d,deal,cards,word,parts,guesses,endsAt,wall,last');
      if (s.phase === 'draw') seen.parts.forEach((p, i) => assert.equal(p.text, s.found[i] ? answers(s)[i] : null));
      const roll = rng.next();
      if (s.phase === 'choose') s = roll < 0.3 ? does(s, s.artist, { type: 'cards', deal: s.deal }) : pick(s, rng.int(3));
      else if (roll < 0.62) s = act(s, guesser, { type: 'guess', d: s.d, text: `${'x'.repeat(rng.int(70))} ${k}` });
      else if (roll < 0.72) s = act(s, s.artist, { type: 'flame', d: s.d, id: rng.pick(s.guesses)?.id });
      else if (roll < 0.78) s = act(s, s.artist, { type: 'tick', d: s.d, id: rng.pick(s.guesses)?.id, part: rng.int(2) });
      else if (roll < 0.9) s = act(s, guesser, { type: 'guess', d: s.d, text: rng.pick(answers(s)) });
      else if (roll < 0.95) s = does(s, guesser, { type: 'giveup', d: s.d });
      else s = does(s, s.artist, { type: 'back', d: s.d });
    }
  }
  assert.ok(largest < 20_000, `${largest} characters`);
});

test('no more than 80 guesses are kept, and the glowing ones stay', () => {
  let s = pick(start());
  s = does(say(s, 'keep me please'), 0, { type: 'flame', d: 1, id: 1 });
  for (let i = 0; i < 200; i++) s = say(s, `${'long '.repeat(12)} ${i}`.slice(-58));
  assert.equal(s.guesses.length, MAX_GUESSES);
  assert.equal(s.guesses[0].text, 'keep me please');
  assert.ok(JSON.stringify(view(s, 0)).length < 20_000);
});

// ---------------------------------------------------------------- three and four

const crew = (seats, options = {}, seed = 's1', startingSeat = 0) => freeze(setup({ seed, options: { drawings: '10', twists: 'some', timer: 'off', ...options }, startingSeat, seats }));
const leaves = (s, seat, gone = true) => { const n = freeze(away(s, seat, gone, { now: T })); assert.notEqual(n, s, `seat ${seat} ${gone ? 'leaves' : 'is back'}`); assert.equal(n.last.n, s.last.n + 1); return n; };
const rest = (s) => s.away.flatMap((gone, seat) => (gone || seat === s.artist ? [] : [seat]));
const saysOf = (s, seat, text) => does(s, seat, { type: 'guess', d: s.d, text });
const findsIt = (s, seat) => answers(s).reduce((x, text) => (x.phase === 'draw' && x.d === s.d ? saysOf(x, seat, text) : x), s);

test('three and four: the easel goes round in the order of the seats, all the others guess, and the wall says who found it', () => {
  for (const seats of [3, 4]) for (let first = 0; first < seats; first++) for (const drawings of TOTALS) {
    let s = crew(seats, { drawings: String(drawings), twists: 'some' }, `round${first}`, first);
    for (let k = 0; k < drawings; k++) {
      assert.equal(s.artist, (first + k) % seats);
      s = pick(s, k % 3);
      refuses(s, s.artist, { type: 'guess', d: s.d, text: answers(s)[0] });
      const [one, two] = rest(s).slice(k % (seats - 2)), d = s.d;
      s = saysOf(s, one, 'a talking sandwich');
      s = saysOf(s, two, 'my uncle');
      refuses(s, one, { type: 'guess', d, text: 'My uncle!' }); // said already, by somebody else
      s = does(s, s.artist, { type: 'flame', d, id: s.ids });
      if (answers(s).length > 1) s = saysOf(s, one, answers(s)[0]);
      s = saysOf(s, two, answers(s).at(-1));
      const e = s.wall.at(-1);
      assert.deepEqual([e.lit, e.finders, e.best, e.who], [true, e.kind === 'silly' ? [one, two] : [two], ['a talking sandwich', 'my uncle'], [one, two]]);
    }
    assert.equal(s.phase, 'over');
  }
});

test('three and four: with a tick whoever made the guess has found it', () => {
  let s = pick(crew(4), 2);
  s = saysOf(saysOf(s, 3, 'some kind of blob'), 1, 'and that');
  s = does(s, 0, { type: 'tick', d: s.d, id: 1, part: 1 });
  assert.deepEqual([s.found, s.finders], [[false, true], [null, 3]]);
  s = does(s, 0, { type: 'tick', d: s.d, id: 2, part: 0 });
  assert.deepEqual([s.wall[0].lit, s.wall[0].finders, s.wall[0].best], [true, [1, 3], []]);
});

test('three and four: twists are shared out evenly, and never in the first drawing', () => {
  for (const seats of [3, 4]) for (const drawings of TOTALS) for (let k = 0; k < 60; k++) {
    const s = crew(seats, { drawings: String(drawings) }, `twist${k}`), each = Array(seats).fill(0);
    s.twists.forEach((t, i) => { if (t) each[i % seats]++; });
    assert.equal(s.twists[0], null);
    assert.equal(each.reduce((a, b) => a + b), 2 * Math.max(1, Math.round(drawings / 5.5)));
    assert.ok(Math.max(...each) - Math.min(...each) <= 1, `${seats} seats, ${drawings} drawings: ${each}`);
  }
});

test('three and four: giving up takes everybody who guesses, and can be taken back', () => {
  for (const seats of [3, 4]) {
    let s = pick(crew(seats));
    const all = rest(s), up = (seat, want = true) => ({ type: 'giveup', d: s.d, want });
    refuses(s, 0, up(0));
    refuses(s, all[0], up(all[0], false));
    for (const seat of all.slice(0, -1)) { s = does(s, seat, up(seat)); assert.equal(s.phase, 'draw'); refuses(s, seat, up(seat)); }
    assert.deepEqual([s.quit, view(s, 0).quit, view(s, all.at(-1)).quit], [all.slice(0, -1), all.slice(0, -1), all.slice(0, -1)], 'everybody sees who wants it');
    s = does(s, all[0], up(all[0], false));
    s = does(s, all.at(-1), up(all.at(-1)));
    assert.equal(s.phase, 'draw');
    const before = s;
    s = does(s, all[0], up(all[0]));
    assert.deepEqual([s.phase, s.wall[0].lit, s.last.how, s.quit, s.artist], ['choose', false, 'giveup', [], 1]);
    // A new drawing, and cards in the middle of it, begin without any wish.
    assert.deepEqual(pick(does(before, 0, { type: 'back', d: before.d })).quit, []);
    // Whoever still thinks about it leaves: all the others wanted it already.
    s = leaves(before, all[0]);
    assert.deepEqual([s.phase, s.last.type, s.last.how, s.wall[0].lit], ['choose', 'missed', 'giveup', false]);
  }
});

test('three and four: the artist leaves. That drawing is over and shows its word, and the easel passes over them until they are back', () => {
  for (const seats of [3, 4]) {
    let s = saysOf(pick(crew(seats)), 1, 'a boat');
    const { word } = s;
    s = leaves(s, 0);
    assert.deepEqual([s.phase, s.last.type, s.last.how, s.last.seat, s.artist, s.wall.length], ['choose', 'missed', 'away', 0, 1, 1]);
    assert.deepEqual([s.wall[0].name, s.wall[0].lit, s.wall[0].best, s.wall[0].who], [word.name, false, ['a boat'], [1]]);
    for (const a of [{ type: 'guess', d: s.d, text: 'x' }, { type: 'pick', deal: s.deal, card: 0 }]) refuses(s, 0, a);
    const order = [];
    for (let k = 0; k < 4; k++) { order.push(s.artist); s = pick(s); s = findsIt(s, rest(s)[0]); }
    assert.deepEqual(order, seats === 3 ? [1, 2, 1, 2] : [1, 2, 3, 1]);
    s = leaves(s, 0, false);
    assert.deepEqual([s.last.type, s.phase], ['back', 'choose']);
    s = pick(s);
    s = findsIt(s, 0);
    assert.deepEqual(s.wall.at(-1).finders, answers({ word: s.wall.at(-1) }).map(() => 0));
    // While they choose: the next one gets three cards, and nothing hangs on the wall for it.
    const c = crew(seats), n = leaves(c, 0);
    assert.deepEqual([n.phase, n.artist, n.wall.length, n.last.type], ['choose', 1, 0, 'away']);
    assert.ok(n.cards.every((card) => !c.cards.some((x) => x.name === card.name)));
  }
});

test('three and four: a guesser leaves, and nobody waits. With one person left the exhibition opens, but not an empty one', () => {
  let s = pick(crew(4));
  s = leaves(s, 2);
  assert.deepEqual([s.phase, s.away, s.artist], ['draw', [false, false, true, false], 0]);
  s = findsIt(s, 1);
  assert.equal(s.artist, 1);
  s = leaves(pick(s), 0);
  s = findsIt(s, 3);
  assert.equal(s.artist, 3, 'past seat 2');
  assert.deepEqual([[0], [1], [3], [0, 1], [1, 3]].map((gone) => endsWithout(s, gone)), [false, true, true, true, true]);
  const over = leaves(s, 1);
  assert.deepEqual([over.phase, over.wall.length, over.cards, isOver(over)], ['over', 2, null, true]);
  assert.equal(away(over, 1, false, { now: T }), over, 'nothing changes any more');
  // In the middle of a drawing it hangs there, too.
  s = leaves(pick(s), 1);
  assert.deepEqual([s.phase, s.wall.length, s.last.how], ['over', 3, 'away']);
  // Nothing on the wall yet: whoever is left waits, with cards in their hand, and goes on as soon as somebody is back.
  s = leaves(leaves(crew(3), 0), 1);
  assert.deepEqual([s.phase, s.artist, s.wall.length, endsWithout(leaves(crew(3), 0), [1])], ['choose', 2, 0, false]);
  s = pick(leaves(s, 1, false));
  assert.equal(findsIt(s, 1).artist, 1);
  // The only one who could guess goes from the very first drawing: it stays on the easel. When the artist goes, too, it is over.
  s = leaves(leaves(pick(crew(3)), 1), 2);
  assert.deepEqual([s.phase, s.wall.length], ['draw', 0]);
  assert.equal(findsIt(leaves(s, 2, false), 2).wall.length, 1);
  for (const bad of [[s, 0, 1], [s, 5, true], [s, -1, true], [s, '1', false], [s, 1, true], [null, 0, true], [start(), 0, true]]) assert.equal(away(...bad, { now: T }), bad[0]);
});

test('three and four: nobody who guesses receives the word, whatever happens, and the state is plain and small', () => {
  const rng = createRng('leaks for four');
  let largest = 0;
  for (let g = 0; g < 160; g++) {
    const seats = 3 + (g % 2), junk = [null, 5, 'x', [], {}, { type: 'giveup' }, { type: 'giveup', d: 1, want: 'no' }, { type: 'guess', d: 1, text: { a: 1 } }, { type: 'tick', d: 1, id: 1, part: -1 }];
    let s = crew(seats, { drawings: rng.pick(['6', '10', '16']), twists: rng.pick(['off', 'some', 'always']), timer: rng.pick(['off', '60']) }, `SECRETSEED${g}`, g % seats);
    for (let k = 0; k < 500 && !isOver(s); k++) {
      assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
      assert.ok(!s.away[s.artist] || s.away.filter((x) => !x).length === 0, 'the easel stands in front of somebody who is here');
      for (let seat = 0; seat < seats; seat++) {
        const seen = view(s, seat), text = JSON.stringify(seen);
        largest = Math.max(largest, text.length);
        assert.deepEqual(JSON.parse(text), seen);
        assert.ok(!text.includes('SECRETSEED'));
        assert.equal(Object.keys(seen).join(), 'seat,tag,total,limit,phase,artist,twist,d,deal,cards,word,parts,guesses,endsAt,wall,last,away,quit');
        if (seat === s.artist) continue;
        assert.deepEqual([seen.cards, seen.word, seen.deal], [null, null, 0]);
        if (s.phase === 'draw') seen.parts.forEach((p, i) => assert.equal(p.text, s.found[i] ? answers(s)[i] : null));
      }
      const roll = rng.next(), seat = rng.int(seats), id = rng.pick(s.guesses)?.id;
      if (roll < 0.05) { const gone = !s.away[seat]; if (!gone || s.away.filter((x) => !x).length > 1) s = leaves(s, seat, gone); } else if (roll < 0.1) for (const a of junk) assert.equal(typeof act(s, seat, a).last.n, 'number');
      else if (s.phase === 'choose') s = roll < 0.3 ? act(s, seat, { type: 'cards', deal: s.deal }) : act(s, s.artist, { type: 'pick', deal: s.deal, card: rng.int(3) });
      else if (roll < 0.6) s = act(s, seat, { type: 'guess', d: s.d, text: `${'x'.repeat(rng.int(70))} ${k}` });
      else if (roll < 0.7) s = act(s, seat, { type: 'flame', d: s.d, id });
      else if (roll < 0.76) s = act(s, seat, { type: 'tick', d: s.d, id, part: rng.int(2) });
      else if (roll < 0.84) s = act(s, seat, { type: 'guess', d: s.d, text: rng.pick(answers(s)) });
      else if (roll < 0.94) s = act(s, seat, { type: 'giveup', d: s.d, want: rng.int(3) > 0 });
      else if (roll < 0.97) s = act(s, seat, { type: 'time', d: s.d }, T + 70_000);
      else s = act(s, seat, { type: 'back', d: s.d });
      for (const e of s.wall) assert.ok(e.finders.every((x) => (e.lit ? Number.isInteger(x) : x === null || Number.isInteger(x))) && e.who.length === e.best.length);
    }
  }
  assert.ok(largest < 21_000, `${largest} characters`);
});

test('the largest state there can be stays under 60,000 characters as a copy, for two, three and four', () => {
  for (const seats of [2, 3, 4]) {
    let s = setup({ seed: 'wall', options: { drawings: '16', twists: 'always' }, startingSeat: 0, seats }), largest = 0;
    for (let k = 0; k < 16; k++) {
      s = pick(s, 2);
      const all = s.away ? rest(s) : [1 - s.artist];
      for (let n = 0; n < (k < 15 ? 3 : MAX_GUESSES); n++) s = does(s, all[n % all.length], { type: 'guess', d: s.d, text: `${n}${'\u{2000B}'.repeat(200)}` }); // each of these signs takes four bytes
      for (const seat of k < 15 ? all : all.slice(1)) s = does(s, seat, { type: 'giveup', d: s.d });
      largest = Math.max(largest, Math.ceil(Buffer.byteLength(JSON.stringify(s)) / 3) * 4); // base64
    }
    assert.deepEqual([s.phase, s.wall.length, s.guesses.length], ['draw', 15, MAX_GUESSES]);
    assert.ok(largest < 49_000, `${seats} seats: ${largest} characters`);
  }
});

// ---------------------------------------------------------------- ink

const circle = (x, y, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => point(x + r * Math.cos(i / n * 6.4), y + r * Math.sin(i / n * 6.4))).join('');
const pixels = (drawing) => { const p = new Painter(); p.open(drawing); p.step(); return p.raster; };
const sameInk = (a, b) => ['top', 'cover'].every((k) => Buffer.compare(Buffer.from(a[k]), Buffer.from(b[k])) === 0);
/** A drawing with a bit of everything. */
function sample() {
  const d = blank();
  const stroke = (c, s, f, p) => { assert.ok(change.begin(d, c, s, f, p.slice(0, 4))); if (p.length > 4) assert.ok(change.more(d, p.slice(4))); assert.ok(change.end(d)); };
  stroke(1, 1, 0, circle(400, 400, 200));
  assert.ok(change.fill(d, 6, point(400, 400)));
  stroke(4, 2, FLAG.mirror, circle(200, 200, 60));
  stroke(5, 1, FLAG.rainbow, circle(800, 600, 180));
  stroke(12, 3, FLAG.straight, point(50, 850) + point(900, 850));
  stroke(13, 1, FLAG.dots, circle(900, 200, 90, 12));
  stroke(0, 2, 0, circle(420, 420, 90));
  assert.ok(change.fill(d, 10, point(1190, 890)));
  return d;
}

test('ink: points survive the trip, the paper has a margin, the rest is refused', () => {
  for (const [x, y] of [[0, 0], [W, H], [-40, 910], [600.33, 450.66]]) { const p = point(x, y); assert.ok(Math.abs(xOf(p, 0) - x) < 0.2 && Math.abs(yOf(p, 0) - y) < 0.2); }
  const far = point(1e9, -1e9);
  assert.ok(xOf(far, 0) <= W + 90 && yOf(far, 0) >= -90);
  const d = blank();
  for (const args of [[99, 0, 0, 'AAAA'], [1, 9, 0, 'AAAA'], [1, 0, 99, 'AAAA'], [1.5, 0, 0, 'AAAA'], ['1', 0, 0, 'AAAA'], [1, 0, 0, 'AAA'], [1, 0, 0, ''], [1, 0, 0, '<b>!'], [1, 0, 0, null], [1, 0, 0, ['AAAA']], [-1, 0, 0, 'AAAA'], [null, 0, 0, 'AAAA']]) assert.equal(change.begin(d, ...args), false);
  for (const args of [[0, 'AAAA'], [1, 'AAAAAAAA'], [20, 'AAAA'], [1, 5]]) assert.equal(change.fill(d, ...args), false);
  assert.ok(!change.more(d, 'AAAA') && !change.end(d) && !change.undo(d) && !change.clear(d));
  assert.deepEqual(d, blank());
});

test('ink: a drawing as text comes back the same; broken text does not', () => {
  const d = sample(), text = write(d);
  assert.deepEqual(parse(text), d);
  assert.deepEqual(parse(''), blank());
  for (const bad of [null, 5, {}, 'x', 's', 'sB', 'sB00', 'sB00AAA', 'sz00AAAA', 'sB90AAAA', 'fA', 'fAAAAA', 'c.c.', `${text}.x`, `oB0AAAAA.${text}`, 'cc', 'sB0AAA\u0100A']) assert.equal(parse(bad), null, String(bad).slice(0, 20));
  assert.equal(parse('s'.repeat(1e7)), null);
});

test('ink: undo and a clean sheet', () => {
  const d = sample(), before = write(d);
  assert.ok(change.clear(d) && isEmpty(d) && !change.clear(d));
  assert.ok(change.undo(d));
  assert.equal(write(d), before);
  while (change.undo(d));
  assert.deepEqual(d, blank());
  const used = blank();
  change.begin(used, 1, 1, 0, point(100, 100)); change.more(used, point(200, 100)); change.end(used);
  assert.ok(Math.abs(inkUsed(used) - (16 * 16 + 100 * 16)) < 20);
});

test('ink: a drawing cannot grow without end', () => {
  const strokes = blank(), long = blank(), fills = blank(), big = blank();
  let n = 0;
  while (change.begin(strokes, 1, 0, 0, point(5, 5))) { change.end(strokes); n++; }
  assert.equal(n, MAX.ops);
  assert.ok(change.begin(long, 1, 0, 0, point(5, 5)));
  while (change.more(long, point(5, 6).repeat(500)));
  assert.ok(long.points <= MAX.points && long.points > MAX.points - 500);
  n = 0;
  while (change.fill(fills, 1 + (n % 14), point(5, 5))) n++;
  assert.equal(n, MAX.fills);
  change.begin(big, 1, 3, FLAG.mirror, point(0, 0));
  n = 0;
  while (change.more(big, point(n % 2 ? 0 : W, n % 3 ? 0 : H))) n++;
  assert.ok(n < 2000 && big.work <= MAX.work);
  assert.ok(change.end(big) && change.end(long));
  for (const d of [strokes, long, fills, big]) { assert.ok(change.clear(d)); assert.ok(change.begin(d, 1, 0, 0, point(5, 5)), 'room for a new drawing'); }
});

test('raster: the same pixels at any pace, after undo, and from a copy', () => {
  const d = sample(), whole = pixels(d);
  const slow = new Painter(); slow.open(d); while (!slow.step(3));
  assert.ok(sameInk(whole, slow.raster));
  assert.ok(sameInk(whole, pixels(parse(write(d)))));
  const undone = new Painter(); undone.open(d); undone.step();
  change.fill(d, 4, point(400, 400)); undone.step(); assert.ok(!sameInk(whole, undone.raster));
  change.undo(d); undone.step(); assert.ok(sameInk(whole, undone.raster));
  change.undo(d); assert.equal(undone.rewind(), true); assert.equal(undone.rewind(), false); undone.step(); assert.ok(sameInk(pixels(d), undone.raster));
  change.fill(d, 10, point(1190, 890)); undone.step(); assert.ok(sameInk(whole, undone.raster));
  change.clear(d); undone.step(); assert.ok(undone.raster.cover.every((v, i) => !undone.raster.top[i] || v === 0));
  change.undo(d); undone.step(); assert.ok(sameInk(whole, undone.raster));
  assert.equal(undone.behind, 0);
});

test('raster: paint stays inside an outline with a small gap, and runs out of a wide one', () => {
  const ring = (gap) => { const d = blank(), r = 200, from = gap / r; change.begin(d, 1, 1, 0, point(600 + r * Math.cos(from), 450 + r * Math.sin(from))); for (let a = from; a < Math.PI * 2; a += 0.05) change.more(d, point(600 + r * Math.cos(a), 450 + r * Math.sin(a))); change.end(d); change.fill(d, 4, point(600, 450)); return pixels(d); };
  const at = (r, x, y) => (r.cover[y * W + x] ? r.top[y * W + x] : 0);
  for (const gap of [0, 20, 26]) { const r = ring(gap); assert.equal(at(r, 600, 450), 4); assert.equal(at(r, 60, 60), 0, `leaked through ${gap - 16} px`); }
  assert.equal(at(ring(60), 60, 60), 4);
});

// ---------------------------------------------------------------- ink between two pages

/** Two pages with a clock of their own and a link that can be cut. */
function pair() {
  let now = 0, id = 0;
  const jobs = [], sent = [], shelves = [new Map(), new Map()];
  const world = {
    sent, pages: [null, null], online: true, slow: 0, free: 0, state: { tag: 7, drawing: null, wall: [] }, // slow: ms that a piece of a whole drawing takes
    open(me, keep = true) {
      if (!keep) shelves[me].clear();
      const store = { get: (k) => shelves[me].get(k) ?? null, set: (k, v) => { shelves[me].set(k, v); }, reset: () => shelves[me].clear() };
      const page = createInk({ me, store, clock: () => now, later: (fn, ms) => { jobs.push({ at: now + ms, fn, id: ++id }); return id; }, cancel: (x) => { const i = jobs.findIndex((j) => j.id === x); if (i >= 0) jobs.splice(i, 1); },
        send: (m) => { sent.push(m); const text = JSON.stringify(m); assert.ok(text.length < 40_000, `${text.length} characters`); const to = world.pages[1 - me], at = m.k === 'snap' && world.slow ? world.free = Math.max(world.free, now) + world.slow : now + 5; if (world.online && to) jobs.push({ at, id: ++id, fn: () => { if (world.pages[1 - me] === to) to.receive(JSON.parse(text)); } }); } });
      world.pages[me] = page;
      page.follow(world.state);
      page.hello();
      world.pages[1 - me]?.hello();
      return page;
    },
    follow(state) { Object.assign(world.state, state); for (const p of world.pages) p?.follow(world.state); },
    run(ms = 5000) { const end = now + ms; for (let k = 0; k < 1e5; k++) { jobs.sort((a, b) => a.at - b.at || a.id - b.id); if (!jobs.length || jobs[0].at > end) break; const j = jobs.shift(); now = Math.max(now, j.at); j.fn(); } now = end; },
    same(d) { const [a, b] = world.pages.map((p) => write(p.get(d))); assert.ok(a.length > 0); assert.equal(a, b); return a; },
  };
  world.open(0); world.open(1);
  world.follow({ drawing: { d: 1, by: 0 } });
  world.run();
  return world;
}
const scribble = (page, n = 30, y = 100) => { assert.ok(page.draw.begin(1, 1, 0, point(10, y))); for (let i = 1; i < n; i++) page.draw.more(point(10 + i * 7, y + (i % 5))); };

test('sync: lines, fills, undo and a clean sheet arrive', () => {
  const w = pair(), [a, b] = w.pages;
  scribble(a); a.draw.end();
  a.draw.fill(4, point(600, 600));
  scribble(a, 20, 300); a.draw.end(); a.draw.undo();
  w.run(); w.same(1);
  a.draw.clear(); w.run(); assert.ok(isEmpty(b.get(1)));
  a.draw.undo(); w.run(); w.same(1);
  assert.equal(b.version(1), a.version(1));
  // only the artist draws
  assert.equal(b.draw.begin(1, 1, 0, point(5, 5)), false);
  b.receive({ k: 'b', g: 7, d: 1, v: b.version(1) + 1, c: 1, s: 1, f: 0, p: 'AAAA' }); // from the artist: fine
  a.receive({ k: 'b', g: 7, d: 1, v: a.version(1) + 1, c: 1, s: 1, f: 0, p: 'AAAA' }); // from the guesser: ignored
  assert.equal(count(a.get(1).ops.at(-1).p ?? 'AAAA'), 1);
  assert.notEqual(write(a.get(1)), write(b.get(1)));
});

test('sync: lost messages are noticed and the drawing is complete again', () => {
  const w = pair(), [a] = w.pages;
  scribble(a); w.run(100);
  w.online = false; for (let i = 0; i < 9; i++) { a.draw.more(point(300 + i, 500)); w.run(100); } w.online = true;
  a.draw.more(point(400, 400)); w.run(100); a.draw.end();
  w.run(); w.same(1);
});

test('sync: a refresh of the guesser, of the artist and of both, in the middle of a line', () => {
  const w = pair();
  scribble(w.pages[0], 60); w.run(300);
  w.open(1, false); w.run(50);              // guesser is back with nothing
  scribbleOn(w.pages[0]); w.run(); w.same(1);
  w.pages[0].draw.end(); w.run();
  scribble(w.pages[0], 40, 500); w.run(100);
  w.open(0, false); w.run();                // artist is back with nothing: the partner's copy counts
  const text = w.same(1);
  assert.equal(parse(text).ops.length, 2);
  scribble(w.pages[0], 10, 700); w.pages[0].draw.end(); w.run();
  assert.equal(parse(w.same(1)).ops.length, 3);
  w.pages.forEach((p) => p.save());
  w.pages = [null, null];
  w.open(0); w.open(1); w.run();            // both: this browser's own copy
  assert.equal(parse(w.same(1)).ops.length, 3);
  w.pages[0].draw.undo(); w.run(); assert.equal(parse(w.same(1)).ops.length, 2);
});
const scribbleOn = (page) => { for (let i = 0; i < 20; i++) page.draw.more(point(500 + i * 5, 600)); };

test('sync: an artist who comes back alone can go on, and the partner follows', () => {
  const w = pair();
  scribble(w.pages[0]); w.pages[0].draw.end(); w.run();
  w.pages = [null, null];
  const a = w.open(0, false);
  assert.equal(a.ready(), false);
  w.run(2000);
  assert.equal(a.ready(), true);
  scribble(a, 12, 640); a.draw.end(); w.run();
  w.open(1); w.run();
  assert.equal(parse(w.same(1)).ops.length, 1);
});

test('sync: every drawing of the match is kept, and dropped ones are forgotten', () => {
  const w = pair();
  for (let d = 1; d <= 16; d++) {
    const by = (d - 1) % 2, wall = w.state.wall;
    w.follow({ drawing: { d, by } }); w.run(200);
    scribble(w.pages[by], 25, 40 * d);           // the pen is still down when the word is found
    w.follow({ drawing: null, wall: [...wall, { d, by }] }); w.run(200);
    w.same(d);
    assert.ok(!w.pages[by].get(d).ops.at(-1).open);
  }
  w.open(0, false); w.run(20_000);
  for (let d = 1; d <= 16; d++) w.same(d);
  w.follow({ drawing: { d: 17, by: 0 } }); w.run(100); scribble(w.pages[0]); w.run(100);
  w.follow({ drawing: { d: 18, by: 0 } }); w.run(100);
  assert.equal(w.pages[1].get(17), null);
  w.follow({ tag: 8, wall: [], drawing: { d: 1, by: 1 } });
  assert.equal(write(w.pages[0].get(1)), '');
});

test('sync: the longest drawing goes out in small messages', () => {
  const w = pair(), [a] = w.pages;
  a.draw.begin(1, 0, 0, point(1, 1));
  let n = 1;
  while (a.draw.more([0, 1, 2, 3, 4, 5, 6].map((k) => point((n + k) % W, ((n + k) * 7) % H)).join("")) || a.draw.more(point(n % W, n % H))) { n = a.get(1).points; if (n % 40 < 7) w.run(40); }
  a.draw.end(); w.run();
  assert.equal(n, MAX.points);
  w.same(1);
  w.sent.length = 0;
  w.open(1, false); w.run();
  w.same(1);
  const snaps = w.sent.filter((m) => m.k === 'snap');
  assert.ok(snaps.length >= 8 && snaps.every((m) => m.s.length <= PIECE));
});

test('sync: a slow line brings every drawing back in the end, and is not filled with copies', () => {
  for (const [slow, copies] of [[1000, 1], [2500, 3]]) {
    const w = pair(), wall = [];
    for (let d = 1; d <= 10; d++) {
      w.follow({ drawing: { d, by: 0 }, wall: [...wall] });
      for (let k = 0; k < 5; k++) { scribble(w.pages[0], 1200, 100 + k * 90); w.pages[0].draw.end(); }
      w.run(2000);
      wall.push({ d, by: 0 });
    }
    w.follow({ drawing: null, wall });
    w.run();
    const pieces = wall.reduce((n, { d }) => n + Math.ceil(write(w.pages[0].get(d)).length / PIECE), 0);
    w.sent.length = 0;
    w.slow = slow;
    w.open(1, false);                                        // the other page has lost everything
    w.run(pieces * slow / 2);
    assert.equal(w.pages[1].version(1), 0, 'it takes a while');
    w.run(pieces * slow / 2 + 5000);
    for (const { d } of wall) w.same(d);
    const sent = w.sent.filter((m) => m.k === 'snap').length;
    assert.ok(sent >= pieces && sent <= pieces * copies, `${sent} pieces sent, ${pieces} needed, one every ${slow} ms`);
  }
});

test('sync: a hostile partner cannot replace my drawing or break the page', () => {
  const w = pair(), [a, b] = w.pages;
  scribble(a); a.draw.end(); w.run();
  const mine = w.same(1);
  const evil = [null, 5, 'x', [], {}, { k: 'constructor' }, { k: '__proto__' }, { k: 'have' }, { k: 'have', l: 'x' }, { k: 'have', l: Array(1e5).fill([1, 1e9]) }, { k: 'have', l: [[1, 1e15], [2, 5], null, ['a', NaN]] }, { k: 'want', d: 1 }, { k: 'want', d: 'toString' },
    { k: 'snap', d: 1, v: 1e9, i: 0, n: 1, s: 'c' }, { k: 'snap', d: 1, v: 1e9, i: 0, n: 1e9, s: '' }, { k: 'u', d: 1, v: a.version(1) + 1 }, { k: 'c', d: 1, v: a.version(1) + 1 }, { k: 'p', d: 1, v: a.version(1) + 1, p: 'AAAA' }];
  for (let i = 0; i < 300; i++) for (const m of evil) a.receive(m && typeof m === 'object' ? { g: 7, ...m } : m);
  assert.equal(write(a.get(1)), mine);
  w.sent.length = 0; w.run(1000);
  assert.ok(w.sent.length < 40, `answered ${w.sent.length} times`);
  // hostile artist
  const v = () => b.version(1) + 1;
  for (const m of [{ k: 'b', c: 99, s: 0, f: 0, p: 'AAAA' }, { k: 'b', c: 1, s: 0, f: 0, p: '<img' }, { k: 'b', c: 1, s: 0, f: 0, p: 'A'.repeat(4e6) }, { k: 'f', c: 0, p: 'AAAA' }, { k: 'f', c: 1, p: {} }, { k: 'p', p: 'AAAA' }, { k: 'e' }]) b.receive({ g: 7, d: 1, v: v(), ...m });
  assert.equal(write(b.get(1)), mine);
  b.receive({ k: 'snap', g: 7, d: 1, v: 1e9, i: 0, n: 1, s: 'fB' + 'AAAA' }); // never asked for
  assert.equal(write(b.get(1)), mine);
  assert.ok(COLOURS.length === 15 && SIZES.length === 4);
});

// ---------------------------------------------------------------- ink between three or four pages

/**
 * Three or four pages with one virtual clock, each in a browser of its own. Any of them can go, come back, change the browser or lose the connection to all others.
 * slow(from, to, message): how many ms more that one takes. lose(from, to, message): it never arrives.
 */
function crowd(n, { seed = 'crowd', slow = () => 0, lose = () => false } = {}) {
  let now = 0, id = 0;
  const jobs = [], shelves = Array.from({ length: n }, () => new Map()), seats = [...Array(n).keys()], rng = createRng(seed);
  const w = {
    pages: seats.map(() => null), up: seats.map(() => true), sent: [], vain: [], slow, lose, state: { tag: 7, drawing: null, wall: [] }, known: seats.map(() => null),
    reach: (a, b) => a !== b && !!w.pages[a] && !!w.pages[b] && w.up[a] && w.up[b],
    later(fn, ms) { jobs.push({ at: now + ms, fn, id: ++id }); return id; },
    open(me, keep = true) {
      if (!keep) shelves[me].clear();
      const shelf = shelves[me], store = { get: (k) => shelf.get(k) ?? null, set: (k, v) => { shelf.set(k, v); }, reset: () => shelf.clear() };
      const page = createInk({ me, others: seats.filter((s) => s !== me), here: () => seats.filter((s) => w.reach(me, s)), store, clock: () => now, later: w.later, cancel: (x) => { const i = jobs.findIndex((j) => j.id === x); if (i >= 0) jobs.splice(i, 1); },
        send: (m, to) => {
          const text = JSON.stringify(m);
          if (to !== undefined && !w.pages[to]) w.vain.push([me, to, m]);
          for (const s of to === undefined ? seats : [to]) if (w.reach(me, s)) { const there = w.pages[s]; w.sent.push([me, s, m]); if (w.lose(me, s, m)) continue; w.later(() => { if (w.pages[s] === there && w.up[me] && w.up[s]) there.receive(JSON.parse(text), me); }, 5 + 7 * ((me + 2 * s) % 3) + w.slow(me, s, m)); }
        } });
      w.pages[me] = page;
      w.known[me] = w.state;
      page.follow(w.state);
      page.hello();
      for (const s of seats) if (w.reach(me, s)) w.pages[s].met(me);
      return page;
    },
    close(me) { w.pages[me].destroy(); w.pages[me] = null; for (const s of seats) if (w.pages[s] && w.up[s] && w.up[me]) w.pages[s].lost(me); },
    /** The line of this page to all the others. What happens meanwhile it only hears when it is back. */
    line(me, on) {
      if (w.up[me] === on) return;
      const others = seats.filter((s) => s !== me && w.pages[s] && w.up[s]);
      w.up[me] = on;
      if (!w.pages[me]) return;
      if (on && w.known[me] !== w.state) { w.known[me] = w.state; w.pages[me].follow(w.state, true); }
      for (const s of others) { if (on) { w.pages[s].met(me); w.pages[me].met(s); } else { w.pages[s].lost(me); w.pages[me].lost(s); } }
    },
    follow(state, first = null) {
      w.state = { ...w.state, ...state };
      for (const s of seats) if (w.pages[s] && w.up[s]) { const { state } = w, hear = () => { if (w.pages[s] && w.up[s] && w.state === state) { w.known[s] = state; w.pages[s].follow(state); } }; if (first === null || s === first) hear(); else w.later(hear, 60); }
    },
    run(ms = 5000) { const end = now + ms; for (let k = 0; k < 1e6; k++) { jobs.sort((a, b) => a.at - b.at || a.id - b.id); if (!jobs.length || jobs[0].at > end) break; const j = jobs.shift(); now = Math.max(now, j.at); j.fn(); } now = end; },
    /** Drawing d, by this seat: some lines, and the pen still down if it is found. */
    draw(d, by, lines = 3) { w.follow({ drawing: { d, by } }); w.run(200); for (let k = 0; k < lines; k++) { scribble(w.pages[by], 8 + rng.int(20), 40 + ((d * 97 + k * 31) % 800)); if (k < lines - 1) w.pages[by].draw.end(); w.run(60); } },
    hang() { const { drawing, wall } = w.state; w.follow({ drawing: null, wall: [...wall, drawing] }); },
    text: (s, d) => { const x = w.pages[s]?.get(d); return x ? write(x) : null; },
    /** Everybody has all of it. */
    all(note, ds = w.state.wall.map((x) => x.d)) { for (const d of ds) { const texts = seats.filter((s) => w.pages[s]).map((s) => w.text(s, d)); assert.ok(texts[0], `${note}: drawing ${d} is empty`); assert.equal(new Set(texts).size, 1, `${note}: drawing ${d} differs, ${texts.map((t) => t?.length)}`); } },
    rng, seats,
  };
  for (const s of seats) w.open(s);
  w.run(100);
  return w;
}

test('three and four pages: every drawing of a match is everywhere, also when somebody is offline for one of them, whoever it is', () => {
  for (const n of [3, 4]) for (let lacks = 0; lacks < n; lacks++) {
    const w = crowd(n);
    for (let d = 1; d <= 8; d++) {
      const by = (d - 1) % n, away = d % 3 === 2 && by !== lacks;
      if (away) w.line(lacks, false);
      w.draw(d, by);
      w.hang(); w.run(300);
      if (away) { w.line(lacks, true); w.run(1500); }
    }
    w.run(3000);
    w.all(`${n} pages, seat ${lacks} was offline`);
  }
});

test('three and four pages: whoever comes in another browser gets every drawing from any single page that is left', () => {
  for (const n of [3, 4]) for (let lacks = 0; lacks < n; lacks++) for (let has = 0; has < n; has++) {
    if (has === lacks) continue;
    const w = crowd(n);
    for (let d = 1; d <= 6; d++) { w.draw(d, (d - 1) % n); w.hang(); w.run(200); }
    w.run(2000);
    const was = w.seats.map((d) => w.text(has, d + 1));
    for (const s of w.seats) if (s !== has) w.close(s);
    w.run(1000);
    w.open(lacks, false); w.run(3000);
    w.all(`${n} pages, seat ${lacks} gets it from seat ${has}`);
    for (const d of w.seats) assert.equal(w.text(lacks, d + 1), was[d]);
    for (const s of w.seats) if (!w.pages[s]) w.open(s, false); // the others too, all at once
    w.run(4000);
    w.all(`${n} pages, all the others have it from seats ${has} and ${lacks}`);
  }
});

test('three and four pages: the artist goes in the middle of a line, and the others end up with the most that anybody has', () => {
  for (const n of [3, 4]) for (let slow = 1; slow < n; slow++) {
    const w = crowd(n);
    w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
    scribble(w.pages[0], 20); w.run(100);
    w.line(slow, false);                        // one of them misses the next lines
    scribbleOn(w.pages[0]); w.pages[0].draw.end(); w.run(60);
    const most = w.text(slow === 1 ? 2 : 1, 1);
    w.close(0);
    w.line(slow, true); w.run(300);
    w.hang(); w.run(3000);
    w.all(`${n} pages, seat ${slow} had less`);
    assert.equal(w.text(slow, 1), most);
    // The artist is back in another browser, and even their own drawing comes from the others.
    w.open(0, false); w.run(3000);
    w.all('the artist is back');
    assert.equal(w.text(0, 1), most);
  }
});

test('three and four pages: an artist who comes back in the middle of a drawing goes on with the newest copy, and all follow', () => {
  for (const n of [3, 4]) for (const keep of [true, false]) for (const gone of [null, 1, n - 1]) {
    const w = crowd(n), note = `${n} pages, ${keep ? 'the same' : 'another'} browser, ${gone === null ? 'all are here' : `seat ${gone} is offline`}`;
    w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
    scribble(w.pages[0], 20); w.pages[0].draw.end(); w.run(100);
    if (gone !== null) w.line(gone, false);
    scribble(w.pages[0], 30, 300); w.run(60);
    const before = parse(w.text(gone === 1 ? 2 : 1, 1)).ops.length;
    assert.equal(before, 2, note);
    w.close(0); w.run(500);
    const a = w.open(0, keep);
    assert.equal(a.ready(), false, note);
    w.run(200);
    assert.equal(a.ready(), true, `${note}: all who are here have answered, so nobody has to wait any longer`);
    scribble(a, 12, 640); a.draw.end(); w.run(400);
    if (gone !== null) w.line(gone, true);
    w.run(3000);
    w.all(note, [1]);
    assert.equal(parse(w.text(0, 1)).ops.length, 3, `${note}: nothing is lost`);
    scribble(a, 12, 700); a.draw.end(); w.run(300);
    w.all(`${note}, and on`, [1]);
  }
});

test('three pages: somebody who is not here yet had more than the artist who is back. Two versions never mix', () => {
  const w = crowd(3);
  w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
  scribble(w.pages[0], 10); w.pages[0].draw.end(); w.run(1000); // saved by everybody
  w.line(1, false);
  scribble(w.pages[0], 10, 300); w.pages[0].draw.end(); w.run(60); // only Cem has this one, and the artist's browser crashes before it is saved
  const { save } = w.pages[0]; assert.ok(save);
  w.pages[0].destroy = () => {}; w.line(2, false); w.close(0);
  w.line(1, true);
  const a = w.open(0, false);
  w.run(300);
  assert.equal(a.ready(), true);
  scribble(a, 14, 500); a.draw.end(); w.run(200);
  w.line(2, true); w.run(100);
  scribble(a, 14, 600); a.draw.end(); w.run(4000);
  w.all('after all', [1]);
});

test('three pages: the artist is back. The first one to answer has an older copy, or no more than they have, and the second one has the newest', () => {
  for (const keep of [true, false]) {
    const w = crowd(3);
    w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
    scribble(w.pages[0], 10); w.pages[0].draw.end(); w.run(1000); // saved by everybody
    w.line(1, false);
    scribble(w.pages[0], 10, 300); w.pages[0].draw.end(); w.run(60); // only Cem has this one, and the artist's browser crashes before it is saved
    const whole = w.text(2, 1);
    w.pages[0].destroy = () => {}; w.close(0);
    w.lose = (from, to) => from + to === 3; // Ben and Cem do not hear each other
    w.slow = (from, to, m) => (from === 2 && m.k === 'have' ? 400 : from === 1 && m.k === 'snap' ? 700 : 0); // and Cem says what they have while Ben's old copy is on its way
    w.line(1, true); w.run(100);
    assert.notEqual(w.text(1, 1), whole);
    const a = w.open(0, keep);
    w.run(250);
    assert.equal(a.ready(), false, 'Cem has not answered yet');
    w.run(1200);
    assert.deepEqual([a.ready(), w.text(0, 1)], [true, whole]);
    w.lose = () => false;
    scribble(a, 12, 600); a.draw.end(); w.run(4000);
    w.all('after all', [1]);
  }
});

test('three and four pages: the very last drawing ends, and one page hears nothing of it but the news. It asks by itself', () => {
  for (const n of [3, 4]) {
    const w = crowd(n);
    w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
    scribble(w.pages[0], 10); w.pages[0].draw.end(); w.run(200);
    w.line(1, false); w.run(50); w.line(1, true); w.run(500); // so everybody has said what they have of it, while it was on the easel
    w.lose = (from, to) => to === 1;
    scribble(w.pages[0], 10, 300); w.run(100);
    w.hang(); w.run(2000);
    w.lose = () => false;
    assert.notEqual(w.text(1, 1), w.text(0, 1));
    w.run(3000);
    w.all(`${n} pages`);
  }
});

test('three and four pages: lines that are quicker than the news of the drawing are not lost', () => {
  for (const n of [3, 4]) {
    const w = crowd(n);
    w.follow({ drawing: { d: 1, by: 0 } }, 0);     // the artist knows it 60 ms before the others
    scribble(w.pages[0], 9); w.pages[0].draw.end();
    w.run(3000);
    w.all(`${n} pages`, [1]);
  }
});

test('three and four pages: whoever sends nothing, or goes in the middle of it, does not keep the drawing from anybody', () => {
  for (const n of [3, 4]) {
    const w = crowd(n);
    for (let d = 1; d <= 4; d++) { w.draw(d, 0); w.hang(); w.run(200); }
    w.run(2000);
    const was = w.text(0, 2);
    w.close(n - 1);
    w.lose = (from, to, m) => from === 0 && m.k === 'snap'; // the artist says that they have them, and never sends any
    w.open(n - 1, false); w.run(9000);
    w.all('one of them never answers');
    w.lose = () => false;
    w.close(n - 1); w.open(n - 1, false); w.run(20);
    const from = w.sent.filter(([me, , m]) => me === n - 1 && m.k === 'want').at(-1)[1];
    w.close(from); w.run(500);
    w.all('the one that was asked is gone, and the next one is asked at once');
    assert.equal(w.text(n - 1, 2), was);
  }
});

test('three and four pages: whatever happens, in the end everybody has the newest copy that anybody had', () => {
  for (let g = 0; g < 160; g++) {
    const n = 3 + (g % 2), w = crowd(n, { seed: `storm${g}`, slow: (from, to, m) => (g % 5 === 0 && m.k === 'snap' ? 400 : 0) }), { rng } = w;
    let d = 0;
    for (let k = 0; k < 60; k++) {
      const roll = rng.next(), s = rng.int(n), page = w.pages[s], { drawing } = w.state, alone = w.seats.filter((x) => w.pages[x] && w.up[x]).length < 2;
      if (roll < 0.2) { if (page && !alone) { if (rng.int(2)) w.close(s); else w.line(s, false); } else if (!w.up[s]) w.line(s, true); else if (!page) w.open(s, rng.int(3) > 0); }
      else if (!drawing) { const by = w.seats.find((x) => w.pages[x] && w.up[x] && (x + d) % n >= rng.int(n)); if (by !== undefined && w.state.wall.length < 12) w.follow({ drawing: { d: ++d, by } }, rng.int(2) ? by : null); }
      else if (roll < 0.35) w.hang();
      else { const pen = w.pages[drawing.by]; if (pen && w.known[drawing.by].drawing?.d === drawing.d && pen.ready() && pen.draw.begin(1, 1, 0, point(20 + 9 * k, 50 + 8 * k))) { for (let i = 0; i < rng.int(30); i++) pen.draw.more(point(100 + i * 5, 90 + 7 * k)); if (rng.int(4)) pen.draw.end(); } }
      w.run(rng.int(500));
    }
    if (w.state.drawing) w.hang();
    for (const s of w.seats) { if (!w.up[s]) w.line(s, true); if (!w.pages[s]) w.open(s); }
    w.run(40_000);
    for (const { d, by } of w.state.wall) {
      const texts = w.seats.map((s) => w.text(s, d)), versions = w.seats.map((s) => w.pages[s].version(d));
      assert.equal(new Set(texts).size, 1, `storm ${g}, drawing ${d} of seat ${by}: versions ${versions}, lengths ${texts.map((t) => t.length)}`);
    }
    const from = w.sent.length;
    w.run(120_000);
    assert.ok(w.sent.length - from < 30, `storm ${g}: ${w.sent.length - from} messages although nothing happens`);
  }
});

test('three and four pages: a gap that nobody has noticed. Whatever is missing is there at once, before the picture is on the wall', () => {
  for (const n of [3, 4]) {
    const w = crowd(n), last = n - 1;
    // Seat 1 hears nothing for a moment, and then the artist goes: only the others can tell that there is more.
    w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
    scribble(w.pages[0], 10); w.pages[0].draw.end(); w.run(100);
    w.lose = (from, to) => to === 1;
    scribble(w.pages[0], 10, 300); w.pages[0].draw.end(); w.run(100);
    w.lose = () => false;
    const most = w.text(last, 1);
    assert.notEqual(w.text(1, 1), most);
    w.close(0); w.hang(); w.run(500);
    w.all(`${n} pages, the last lines`, [1]);
    // A whole drawing goes by, and what was told at its end, too. Then the page gets everything that has happened, once more.
    w.open(0); w.run(3000);
    w.lose = (from, to) => to === 1;
    w.draw(2, 2); w.hang(); w.run(200);
    w.lose = () => false;
    w.pages[1].follow(w.state, true); w.run(500);
    w.all(`${n} pages, a whole drawing`);
  }
});

test('three and four pages: messages get lost all the time, also those that say what somebody has', () => {
  for (let g = 0; g < 24; g++) {
    const n = 3 + (g % 2), rng = createRng(`lost${g}`), w = crowd(n, { lose: () => rng.next() < 0.3 });
    for (let d = 1; d <= 6; d++) { w.draw(d, (d - 1) % n); w.hang(); w.run(400); }
    w.run(400_000);
    w.all(`lost ${g}`);
  }
});

test('three and four pages: many large drawings from one single page. None goes out twice, and nothing goes to somebody who has left again', () => {
  for (const n of [3, 4]) {
    const w = crowd(n);
    for (let d = 1; d <= 6; d++) { w.follow({ drawing: { d, by: 0 } }); w.run(100); for (let k = 0; k < 5; k++) { const a = w.pages[0].draw; assert.ok(a.begin(1 + k, 1, 0, point(9, 9 + k))); for (let i = 0; i < 2500; i++) a.more(point((i * 37 + d) % 1190, (i * 53 + k * 90) % 890)); a.end(); } w.run(200); w.hang(); w.run(100); }
    w.run(5000);
    const pieces = w.state.wall.reduce((sum, { d }) => sum + Math.ceil(w.text(0, d).length / PIECE), 0), others = w.seats.slice(1);
    assert.ok(pieces > 20, `${pieces} pieces`);
    for (const s of others) w.close(s);
    const from = w.sent.length, snaps = (to) => w.sent.slice(from).filter(([, s, m]) => s === to && m.k === 'snap').length;
    for (const s of others) w.open(s, false);
    w.run(300);
    w.close(n - 1);                                       // had just asked for all of them
    w.run(200);
    if (n === 4) for (const { d } of w.state.wall) if (!w.text(2, d)) w.pages[0].receive({ g: 7, k: 'want', d }, 2); // and this one is impatient: theirs are still waiting
    w.run((pieces * (n - 2) + 20) * 45);
    w.all(`${n} pages`);
    assert.equal(w.vain.length, 0);
    for (const s of others.slice(0, -1)) assert.ok(snaps(s) <= pieces, `seat ${s}: ${snaps(s)} pieces instead of ${pieces}`);
  }
});

test('three and four pages: one gets the drawings late, and the page they came from is gone before the next one has them', () => {
  for (const n of [3, 4]) {
    const w = crowd(n);
    for (let d = 1; d <= 3; d++) { w.draw(d, 0); w.hang(); w.run(200); }
    w.run(2000);
    for (const s of w.seats.slice(1)) w.close(s);
    w.slow = (from, to, m) => (m.k !== 'snap' ? 0 : to === 1 ? 300 : 1e6);  // only seat 1 gets them in time
    for (const s of w.seats.slice(1)) w.open(s, false);
    w.run(1100);
    w.close(0);
    w.slow = () => 0;
    w.run(3000);
    w.all(`${n} pages`);
  }
});

test('three and four pages: only one side notices that somebody is back', () => {
  for (const n of [3, 4]) for (const deaf of [true, false]) {
    const w = crowd(n);
    w.line(1, false);
    w.draw(1, 0); w.hang(); w.run(200);
    const silent = deaf ? [w.pages[1]] : w.seats.filter((s) => s !== 1).map((s) => w.pages[s]), was = silent.map((page) => page.met);
    for (const page of silent) page.met = () => {};
    w.known[1] = w.state; w.pages[1].follow(w.state);
    w.line(1, true); w.run(500);
    silent.forEach((page, i) => { page.met = was[i]; });
    w.all(`${n} pages, ${deaf ? 'the page itself' : 'the others'} did not notice`);
  }
});

test('three and four pages: I have gone on with my drawing on another page. This one gets it back, and never puts its older copy in the place of the newer one', () => {
  for (const n of [3, 4]) for (const known of [true, false]) for (const over of [true, false]) {
    const w = crowd(n), note = `${n} pages, ${known ? 'begun here' : 'begun there'}, ${over ? 'finished there' : 'not finished'}`, asleep = w.pages[0];
    if (known) { w.follow({ drawing: { d: 1, by: 0 } }); w.run(200); scribble(asleep, 9); asleep.draw.end(); w.run(100); }
    w.line(0, false); w.pages[0] = null; w.up[0] = true;
    const phone = w.open(0, false);
    if (!known) w.follow({ drawing: { d: 1, by: 0 } });
    w.run(2000);
    scribble(phone, 12, 300); phone.draw.end(); scribble(phone, 12, 420); phone.draw.end(); w.run(100);
    const most = w.text(0, 1), lines = parse(most).ops.length;
    assert.equal(lines, known ? 3 : 2, note);
    if (over) w.hang();
    w.run(100);
    w.close(0); w.pages[0] = asleep; w.up[0] = false; w.known[0] = null;
    w.line(0, true); w.run(1000);
    w.all(note, [1]);
    assert.equal(w.text(0, 1), most, note);
    if (over) continue;
    scribble(asleep, 7, 600); asleep.draw.end(); w.run(300);
    w.all(`${note}, and on`, [1]);
    assert.equal(parse(w.text(1, 1)).ops.length, lines + 1, note);
  }
});

test('three pages: twice an artist came back while nobody was there. What they see on their own paper is what counts', () => {
  const w = crowd(3), lines = (s) => parse(w.text(s, 1)).ops.length;
  w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
  scribble(w.pages[0], 9); w.pages[0].draw.end(); w.run(100);
  w.line(1, false); w.close(0);
  const second = w.open(0, false); w.run(300);           // seat 2 is here, seat 1 is not: a new count begins
  scribble(second, 9, 200); second.draw.end(); scribble(second, 9, 300); second.draw.end(); scribble(second, 9, 400); second.draw.end(); w.run(100);
  assert.equal(lines(2), 4);
  w.line(2, false); w.close(0);
  const third = w.open(0, false); w.run(2000);           // nobody is here
  scribble(third, 9, 500); third.draw.end(); w.run(100);
  w.line(2, true); w.run(100);
  scribble(third, 9, 600); third.draw.end(); w.run(100);
  w.line(1, true); w.run(2000);
  w.all('all of them', [1]);
  assert.equal(lines(0), 2, 'the two lines on the paper of the artist');
});

test('three and four pages: the same number, but somebody else draws. The old lines are gone', () => {
  const w = crowd(3);
  w.follow({ drawing: { d: 1, by: 0 } }); w.run(200);
  scribble(w.pages[0], 9); w.run(100);
  assert.ok(w.text(1, 1));
  w.pages[1].follow({ ...w.state, drawing: { d: 1, by: 2 } });      // the page that runs the room is gone, and the next one has not heard of the first drawing
  assert.equal(w.text(1, 1), '');
  for (const s of [0, 2]) w.pages[s].hello(); // they still have the old one, and say so
  w.run(3000);
  assert.equal(w.text(1, 1), '', 'nor do they come back from the others');
});

test('three and four pages: a hostile one cannot draw for the artist, replace what is mine, or make the others send without end', () => {
  const w = crowd(4), [a, b, c] = w.pages;
  scribble2(w); w.run(500);
  const mine = w.text(0, 1);
  const v = () => b.version(1) + 1;
  for (const m of [{ k: 'b', c: 1, s: 1, f: 0, p: 'AAAA' }, { k: 'f', c: 2, p: 'AAAA' }, { k: 'u' }, { k: 'c' }]) { b.receive({ g: 7, d: 1, v: v(), ...m }, 2); a.receive({ g: 7, d: 1, v: a.version(1) + 1, ...m }, 2); }
  for (const from of [0, 4, -1, null, '2', NaN]) a.receive({ g: 7, k: 'u', d: 1, v: a.version(1) + 1 }, from);
  assert.deepEqual([w.text(0, 1), w.text(1, 1)], [mine, mine], 'lines of somebody who is not the artist');
  b.receive({ k: 'have', g: 7, l: [[1, b.version(1) + 9, 0]], q: 0 }, 3);                                                 // b asks seat 3 …
  b.receive({ k: 'snap', g: 7, d: 1, v: b.version(1) + 9, i: 0, n: 1, s: 'fBAAAA' }, 2);                                    // … and seat 2 answers
  assert.equal(w.text(1, 1), mine, 'a whole drawing from somebody who was not asked');
  a.receive({ k: 'have', g: 7, l: [[1, 5e6, 0]], q: 0 }, 2); a.receive({ k: 'snap', g: 7, d: 1, v: 5e6, i: 0, n: 1, s: 'fBAAAA' }, 2);
  w.run(3000);
  assert.deepEqual([w.text(0, 1), w.text(1, 1), w.text(3, 1)], [mine, mine, mine]);
  const from = w.sent.length;
  for (let i = 0; i < 300; i++) for (const m of [{ k: 'want', d: 1 }, { k: 'have', l: Array(1e4).fill([1, 1e9 + 1e7 * i, 0]), q: 1 }, { k: 'have', l: [[1, 1e15], [2, 5], null, ['a', NaN]] }]) c.receive({ g: 7, ...m }, 3);
  w.run(1000);
  assert.ok(w.sent.slice(from).filter(([, , m]) => m.k !== 'have').length < 12, `${w.sent.length - from} messages`);
  for (let i = 0; i < 300; i++) a.receive({ g: 7, k: 'have', l: [[1, a.version(1) + 5e7, 0]] }, 3);
  assert.ok(a.version(1) < 1e9, 'nor drive my versions up until there are none left');
  scribble(a, 9, 700); a.draw.end(); w.run(4000);
  assert.notEqual(w.text(0, 1), mine);
  assert.deepEqual([w.text(1, 1), w.text(2, 1)], [w.text(0, 1), w.text(0, 1)], 'the artist goes on, and the others follow');
});
const scribble2 = (w) => { w.follow({ drawing: { d: 1, by: 0 } }); w.run(100); scribble(w.pages[0]); w.pages[0].draw.end(); };

test('guide: short pages with whole pictures, and every twist is in one of them', async () => {
  assert.equal((await game.guide()).default, guide);
  assert.ok(guide.length >= 5 && guide.length <= 8);
  for (const { title, text, art } of guide) {
    assert.ok(title.split(' ').length <= 4, title);
    assert.ok(text.split(/\s+/).length <= 30 && text.match(/[.!?](?= |$)/g).length <= 2, text);
    const svg = art();
    assert.match(svg, /^<svg viewBox="0 0 480 270"/);
    assert.doesNotMatch(svg, /undefined|NaN|null|\[object/, title);
    for (const [, size] of svg.matchAll(/font-size="([\d.]+)"/g)) assert.ok(Number(size) >= 17, `${title}: ${size}`);
  }
  const all = guide.map((p) => p.art()).join('');
  for (const id of TWISTS) assert.ok(all.includes(`>${TWIST_NAMES[id]}<`), id);
});
