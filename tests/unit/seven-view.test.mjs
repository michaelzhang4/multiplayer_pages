// Seven or Bust, what stands between the rules and the screen: a host that sends nonsense, the words, and the drawings. The rules are in seven.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { BONUS, COPIES, FLIP_THREE, FREEZE, GOALS, KINDS, SECOND_CHANCE, SEVEN, TWICE, apply, away, isOver, points, reduce, setup, view } from '../../js/games/seven/logic.js';
import { vetted } from '../../js/games/seven/vet.js';
import { SEVENTH, SHOUT, about, breakable, cardName, formula, news, question } from '../../js/games/seven/words.js';
import { TONE, backSVG, cardSVG, extraText, signSVG } from '../../js/games/seven/art.js';
import { PALETTE } from '../../js/config.js';

const NAMES = ['Anna', 'Ben', 'Cleo', 'Dan'];

/** Every state of a few games at random, with people who come and go. `visit(state)` sees each of them. */
function wander(seats, seed, visit, most = 220) {
  const rng = createRng(`wander${seats}${seed}`);
  let state = setup({ seed: `w${seed}`, seats, startingSeat: seed % seats, options: { goal: seed % 2 ? '100' : '200' } });
  visit(state);
  for (let i = 0; i < most && !isOver(state); i++) {
    const { phase, ask, turn, last: { n } } = state, here = Array.from({ length: seats }, (_, s) => s).filter((s) => !state.away[s]);
    if (rng.next() < .03 || !here.length) state = away(state, rng.int(0, seats - 1), here.length === seats, { now: i });
    else if (phase === 'pause') state = reduce(state, { type: 'next', n }, { seat: here[0], now: i });
    else if (ask) state = reduce(state, { type: 'give', to: rng.pick(ask.to), n }, { seat: ask.seat, now: i });
    else state = reduce(state, { type: rng.next() < .22 ? 'stay' : 'card', n }, { seat: turn, now: i });
    visit(state);
  }
}

// ---------------------------------------------------------------- the host may send anything

test('what a real host sends stays exactly as it is, for 2, 3 and 4 players', () => {
  let seen = 0;
  for (const seats of [2, 3, 4]) for (let seed = 0; seed < 40; seed++) wander(seats, seed, (state) => {
    for (let seat = 0; seat < seats; seat++) { const v = view(state, seat); assert.deepEqual(vetted(structuredClone(v), seats), v); }
    seen++;
  });
  assert.ok(seen > 3000, `${seen} states`);
});

/** Whatever comes out must be something the screen can show without a second thought. */
function sane(v, seats) {
  const seat = (s, or = false) => assert.ok((or && s === null) || (Number.isInteger(s) && s >= 0 && s < seats), `a seat, not ${s}`), whole = (n) => assert.ok(Number.isInteger(n) && n >= 0, `a number, not ${n}`);
  assert.equal(v.seats, seats);
  assert.ok(GOALS.includes(v.goal) && ['play', 'pause', 'over'].includes(v.phase));
  whole(v.round); whole(v.first); seat(v.turn, true); seat(v.winner, true);
  if (v.ask) { seat(v.ask.seat); assert.ok([FREEZE, FLIP_THREE, SECOND_CHANCE].includes(v.ask.card) && v.ask.to.length); v.ask.to.forEach((s) => seat(s)); }
  for (const list of [v.hands, v.score, v.away, ...(v.won ? [v.won] : [])]) assert.equal(list.length, seats);
  v.score.forEach(whole); v.won?.forEach(whole);
  assert.ok(v.away.every((x) => typeof x === 'boolean'));
  assert.equal(v.left.length, KINDS);
  v.left.forEach((n, card) => assert.ok(Number.isInteger(n) && n >= 0 && n <= COPIES[card]));
  for (const h of v.hands) {
    assert.ok(h.cards.length <= SEVEN && new Set(h.cards).size === h.cards.length && h.cards.every((c) => Number.isInteger(c) && c >= 0 && c <= 12));
    assert.ok(new Set(h.extras).size === h.extras.length && h.extras.every((c) => Number.isInteger(c) && c > 12 && c <= TWICE));
    for (const c of [...h.kept, ...h.got]) assert.ok(c >= FREEZE && c < KINDS);
    assert.ok(h.double === null || h.cards.includes(h.double));
    assert.ok([null, 'stay', 'freeze', 'bust', 'away'].includes(h.out) && typeof h.chance === 'boolean');
    whole(points(h));
  }
  whole(v.last.n); seat(v.last.seat); assert.ok(Number.isFinite(v.last.at) && typeof v.last.type === 'string' && v.last.steps.length <= 60);
  const table = structuredClone(v);
  for (const step of v.last.steps) { // and following it must work, and can be put into words
    apply(table, step);
    assert.doesNotMatch(news(step, { name: (s) => NAMES[s], me: 0, sum: 0 }), /undefined|NaN|null|\[object/);
  }
}

const JUNK = [null, undefined, true, '', 'x', '7', -1, 3, 1e9, 1.5, NaN, Infinity, -Infinity, [], [null], [[]], Array(5000).fill(7), {}, { length: 9 }, { k: 'card' }, () => 1, 10n, Symbol('x')];

test('junk instead of the whole view, or at any place in it', () => {
  for (const junk of JUNK) for (const seats of [2, 3, 4]) sane(vetted(junk, seats), seats);
  const real = [];
  for (const seats of [2, 3, 4]) for (let seed = 0; seed < 6; seed++) wander(seats, seed, (state) => { if (state.last.n % 23 === 0 || (state.ask && state.last.n % 5 === 0)) real.push(view(state, 0)); }, 90);
  /** Puts junk in the place of everything, one after the other. */
  const paths = (o, at = []) => (o && typeof o === 'object' ? Object.keys(o).flatMap((key) => [[...at, key], ...paths(o[key], [...at, key])]) : []);
  let tried = 0;
  for (const [i, v] of real.entries()) for (const [j, path] of paths(v).entries()) {
    const copy = structuredClone(v), last = path.at(-1), place = path.slice(0, -1).reduce((o, key) => o[key], copy), junk = JUNK[(i * 7 + j) % JUNK.length];
    place[last] = junk;
    sane(vetted(copy, v.seats), v.seats);
    delete place[last];
    sane(vetted(copy, v.seats), v.seats);
    tried += 2;
  }
  assert.ok(tried > 10000, `${tried} places`);
});

test('a host that talks about more people than there are, or sends things that no page may take over', () => {
  const v = view(setup({ seed: 'x', seats: 4, startingSeat: 0, options: {} }), 0);
  sane(vetted(v, 2), 2);
  const bad = vetted({ ...v, last: { n: 3, at: 5, type: '<b>', steps: [{ k: '__proto__' }, { k: 'constructor', seat: 0 }, { k: 'card', seat: 0, card: 5, as: 'toString' }, { k: 'card', seat: 9, card: 5, as: 'new' }] }, extra: { deep: 1 } }, 4);
  assert.deepEqual(bad.last.steps, []);
  assert.ok(!('extra' in bad), 'nothing that is not known comes through');
});

// ---------------------------------------------------------------- the words

test('everything that happens can be said, to whoever it happens and to the others', () => {
  const said = new Set();
  for (const seats of [2, 4]) for (let seed = 0; seed < 40; seed++) wander(seats, seed, (state) => {
    for (const step of state.last.steps) for (const me of step.k === 'win' ? [] : [0, 1]) { // who has won is said by the panel at the end
      const words = news(step, { name: (s) => NAMES[s], me, sum: 23 });
      said.add(step.k + (step.as ?? '') + (step.card >= FREEZE ? step.card : '') + (step.seat === me));
      if (step.k === 'round' || (step.k === 'end' && step.seven === null)) { assert.equal(words, '', 'the sign says it already, and once is enough'); continue; }
      assert.ok(words && words.length < 60, words);
      assert.doesNotMatch(words, /undefined|NaN|null|\[object|  /);
      assert.doesNotMatch(words, /\byou (has|is|takes|stays|turns)\b/i, words);
      assert.doesNotMatch(words, /(Anna|Ben|Cleo|Dan) (have|are|take|stay|turn)\b/, words);
    }
  });
  for (const as of ['new', 'extra', 'chance', 'saved', 'double']) for (const mine of [true, false]) assert.ok([...said].some((s) => s.startsWith(`card${as}`) && s.endsWith(String(mine))), `${as} ${mine}`);
  for (const k of ['give19', 'give20', 'give21', 'drop', 'stay', 'leave', 'back', 'shuffle', 'end', 'round']) assert.ok([...said].some((s) => s.startsWith(k)), k);
  assert.equal(news({ k: 'nonsense' }, { name: String, me: 0 }), '');
});

test('a long name may be broken in the middle, and nothing else is changed', () => {
  for (const [name, broken] of [['Ana', 'Ana'], ['Player 2', 'Player 2'], ['Franzisk', 'Franzisk'], ['Bartholomews', 'Bartho-lomews'], ['Maximilian the 2nd', 'Maxim-ilian the 2nd'], ['Константинополь', 'Констант-инополь'], ['一二三四五六七八九十', '一二三四五六七八九十'], ['👩‍👩‍👧‍👦👩‍👩‍👧‍👦👩‍👩‍👧‍👦', '👩‍👩‍👧‍👦👩‍👩‍👧‍👦👩‍👩‍👧‍👦'], ['', '']]) {
    assert.equal(breakable(name).replaceAll('\u00ad', '-'), broken);
    assert.equal(breakable(name).replaceAll('\u00ad', ''), name);
  }
});

test('how the points come about, in signs, is what the rules count', () => {
  const rng = createRng('formula');
  for (let i = 0; i < 3000; i++) {
    const cards = rng.shuffle(Array.from({ length: 13 }, (_, c) => c)).slice(0, rng.int(0, 7)), extras = rng.shuffle([13, 14, 15, 16, 17, TWICE]).slice(0, rng.int(0, 4)), words = formula({ cards, extras, out: null });
    if (!cards.length && extras.every((c) => c === TWICE)) { assert.equal(words, 'Nothing yet.'); continue; }
    const sum = words.replaceAll('×', '*').replace(`${BONUS} for seven`, String(BONUS));
    assert.match(sum, /^[\d+*() ]+$/);
    assert.equal(Function(`return ${sum}`)(), points({ cards, extras, out: null }), words);
  }
  assert.equal(formula({ cards: [5, 5], extras: [], out: 'bust' }), 'Bust: no points in this round.');
});

test('every card has a name and a full text, and the text knows how many are left', () => {
  for (let card = 0; card < KINDS; card++) for (let n = 0; n <= COPIES[card]; n++) {
    const { title, text } = about(card, n);
    assert.ok(title && text && !/undefined|NaN/.test(title + text));
    if (card <= 12 && COPIES[card] > 1) assert.ok(text.includes(n === 0 ? 'None is left' : n === 1 ? '1 is still' : `${n} are still`), text);
  }
  assert.equal(new Set(Array.from({ length: KINDS }, (_, card) => cardName(card))).size, KINDS, 'no two have the same name');
  for (const card of [FREEZE, FLIP_THREE, SECOND_CHANCE]) assert.match(question(card), /\?$/);
  assert.ok(SEVENTH.text.includes(String(BONUS)));
});

// ---------------------------------------------------------------- the drawings

test('every drawing is there and complete, and the back tells nothing', () => {
  for (const svg of [...Array.from({ length: KINDS }, (_, card) => cardSVG(card)), backSVG(), ...[FREEZE, FLIP_THREE, SECOND_CHANCE].map((card) => signSVG(card))]) {
    assert.match(svg, /^<svg[^>]*viewBox="[-\d. ]+"/);
    assert.doesNotMatch(svg, /undefined|NaN|\[object/);
    assert.equal((svg.match(/<(?!\/)[a-z]+(?:\s[^<>]*[^/<>]|)>/gi) ?? []).length, (svg.match(/<\/[a-z]+>/gi) ?? []).length, 'everything is closed');
  }
  assert.doesNotMatch(backSVG(), /<text/, 'no number on the back: it would look like the next card');
});

test('a card says what it is: the number alone, or the sign and the name', () => {
  const written = (card) => [...cardSVG(card).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(' ');
  for (let card = 0; card <= 12; card++) assert.equal(written(card), String(card));
  for (let card = 13; card <= TWICE; card++) assert.equal(written(card), extraText(card));
  for (const card of [FREEZE, FLIP_THREE, SECOND_CHANCE]) assert.equal(written(card), cardName(card));
});

test('a large word for each big moment, in a colour that no player can have', () => {
  assert.deepEqual(Object.keys(SHOUT).sort(), Object.keys(TONE).sort());
  for (const text of Object.values(SHOUT)) assert.match(text, /^[A-Z][a-z7 ]+!$/);
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  /** OKLab, in which equal distances look equally large. */
  const lab = (hex) => {
    const [r, g, b] = light(hex), [l, m, s] = [[.4122, .5363, .0514], [.2119, .6807, .1074], [.0883, .2817, .63]].map(([x, y, z]) => Math.cbrt(x * r + y * g + z * b));
    return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
  };
  const apart = (a, b) => 100 * Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])), bright = (hex) => { const [r, g, b] = light(hex); return .2126 * r + .7152 * g + .0722 * b; };
  const all = Object.entries(TONE);
  for (const [kind, tone] of all) {
    for (const { name, hex } of PALETTE) assert.ok(apart(tone, hex) > 8.5, `${kind} looks like a player in ${name}: ${apart(tone, hex).toFixed(1)}`);
    for (const [other, hex] of all) if (other !== kind) assert.ok(apart(tone, hex) > 12, `${kind} looks like ${other}`);
    for (const ground of ['#191f2d', '#232a3b', '#2f3950']) assert.ok((bright(tone) + .05) / (bright(ground) + .05) > 3, `${kind} can be read on ${ground}`); // large letters
  }
});
