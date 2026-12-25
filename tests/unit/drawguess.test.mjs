import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { MAX_GUESSES, TOTALS, TWISTS, isOver, reduce, setup, view } from '../../js/games/drawguess/logic.js';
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
