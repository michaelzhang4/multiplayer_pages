import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  CARDS, COLOURS, EXTRA_MS, LIGHTS, PAUSE_MS, PLACES, SHAPES, START_MS, TABLE, TURN_MS, WAIT_MS,
  face, findTrio, isOver, isTrio, reduce, setup, third, view,
} from '../../js/games/lanterns/logic.js';
import lanterns from '../../js/games/lanterns/index.js';
import { describe, mismatch } from '../../js/games/lanterns/words.js';
import { vetted } from '../../js/games/lanterns/vet.js';

// ---------------------------------------------------------------- helpers

const T0 = 1_700_000_000_000; // the host's clock
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const act = (state, seat, action, now) => freeze(reduce(freeze(state), action, { seat, now }));
const lying = (state) => state.table.filter((c) => c !== null);
const fresh = (seed = 1) => freeze(setup({ seed: String(seed), options: {}, startingSeat: 0 }));
const ALL = Array.from({ length: CARDS }, (_, card) => card);

/** A running game. All cards are up long before T0, and the guest's page has answered in `trip` ms. */
function play({ seed = 1, trip = 40, ...rest } = {}) {
  const s = fresh(seed);
  return freeze({ ...s, phase: 'play', ready: [true, true], up: s.table.map(() => T0 - 60_000), asked: { id: 1, at: T0 - 60_000, done: true }, trip, ...rest });
}
/** A running game with exactly these cards on the table, and the deck in the order in which it will be dealt. */
const table = (cards, deck = [], rest = {}) => play({ table: cards, up: cards.map(() => T0 - 60_000), deck: deck.slice().reverse(), ...rest });
const claim = (state, seat, cards, at, now = at) => act(state, seat, { type: 'claim', cards, at }, now);
const answer = (state, now) => act(state, 1, { type: 'seen', id: state.asked.id }, now);
const wrongThree = (cards) => { for (const a of cards) for (const b of cards) for (const c of cards) if (new Set([a, b, c]).size === 3 && !isTrio([a, b, c])) return [a, b, c]; return null; };
const allTrios = (cards) => cards.flatMap((a, i) => cards.slice(i + 1).flatMap((b, j) => cards.slice(i + j + 2).filter((c) => isTrio([a, b, c])).map((c) => [a, b, c])));

/** The rule as people say it, without any arithmetic. */
const plainRule = (cards) => ['count', 'shape', 'colour', 'light'].every((k) => new Set(cards.map((c) => face(c)[k])).size !== 2);

// ---------------------------------------------------------------- deck and rule

test('the deck has 81 different cards, one for every mix of the four properties', () => {
  const seen = new Set(ALL.map((c) => Object.values(face(c)).join()));
  assert.equal(seen.size, 3 ** 4);
  for (const c of ALL) {
    const f = face(c);
    assert.ok([1, 2, 3].includes(f.count) && SHAPES.includes(f.shape) && COLOURS.includes(f.colour) && LIGHTS.includes(f.light));
  }
  const s = fresh();
  assert.deepEqual([...lying(s), ...s.deck].sort((a, b) => a - b), ALL);
  assert.deepEqual(fresh(5), fresh(5), 'the same seed deals the same cards');
  assert.notDeepEqual(fresh(5).table, fresh(6).table);
});

test('three cards are a trio exactly if every property is all the same or all different', () => {
  let trios = 0;
  for (let a = 0; a < CARDS; a++) for (let b = a + 1; b < CARDS; b++) {
    const c = third(a, b);
    assert.ok(c !== a && c !== b && isTrio([a, b, c]) && c === third(b, a));
    for (let x = b + 1; x < CARDS; x++) {
      const yes = isTrio([a, b, x]);
      if (yes !== plainRule([a, b, x])) assert.fail(`${a} ${b} ${x}`);
      if (yes) { trios++; assert.equal(x, c, 'two cards ask for exactly one third'); }
    }
  }
  assert.equal(trios, (81 * 80) / 6);
  assert.equal(isTrio([4, 4, 4]), false, 'one card three times is no trio');
  assert.equal(isTrio([0, 1]), false);
  assert.equal(isTrio([0, 1, 2, 3]), false);
});

test('a trio on the table is always found, and only a real one', () => {
  const rng = createRng('find');
  for (let i = 0; i < 3000; i++) {
    const cards = rng.shuffle(ALL).slice(0, 3 + rng.int(PLACES - 2)), found = findTrio(cards);
    assert.equal(!!found, allTrios(cards).length > 0);
    if (found) assert.ok(isTrio(found) && found.every((c) => cards.includes(c)));
    if (cards.length === PLACES) assert.ok(found, 'twenty-one cards always hold one');
  }
  assert.equal(findTrio([]), null);
  assert.equal(findTrio([7, 8]), null);
});

// ---------------------------------------------------------------- dealing

test('the first table holds a trio, and more than twelve cards only if fewer held none', () => {
  const sizes = new Set();
  for (let i = 0; i < 2500; i++) {
    const s = fresh(i ? `deal${i}` : 's1656'), cards = lying(s); // eighteen come once in two thousand games
    sizes.add(cards.length);
    assert.equal(cards.length, s.table.length);
    assert.ok(cards.length >= TABLE && cards.length <= PLACES && cards.length % 3 === 0 && findTrio(cards));
    for (let k = TABLE; k < cards.length; k += 3) assert.equal(findTrio(cards.slice(0, k)), null);
  }
  assert.ok(sizes.has(12) && sizes.has(15) && sizes.has(18));
});

test('it starts when both pages show the game, and the cards are turned up a moment later', () => {
  const s = fresh();
  assert.equal(claim(s, 0, findTrio(s.table), T0), s, 'nobody can click before');
  assert.ok(view(s, 0).table.every((c) => c === null), 'and nobody is told the cards');
  const one = act(s, 1, { type: 'ready' }, T0);
  assert.equal(one.phase, 'ready');
  assert.equal(act(one, 1, { type: 'ready' }, T0 + 5), one);
  const both = act(one, 0, { type: 'ready' }, T0 + 900);
  assert.equal(both.phase, 'play');
  assert.ok(both.up.every((t) => t === T0 + 900 + START_MS));
  assert.equal(both.last.n, 0, 'this is not a move');
  const cards = findTrio(both.table);
  assert.equal(claim(both, 0, cards, T0 + 900 + START_MS - 1), both, 'too early');
  assert.notEqual(claim(both, 0, cards, T0 + 900 + START_MS), both);
});

test('new cards go to the places that became free and nothing else moves', () => {
  for (let i = 0; i < 200; i++) {
    const s = play({ seed: `refill${i}` }), cards = findTrio(s.table), t = claim(s, 1, cards, T0);
    const places = s.table.flatMap((c, p) => (cards.includes(c) ? [p] : []));
    s.table.forEach((c, p) => { if (!cards.includes(c)) { assert.equal(t.table[p], c); assert.equal(t.up[p], s.up[p]); } });
    assert.deepEqual(t.last, { n: s.last.n + 1, type: 'take', seat: 1, places, cards: places.map((p) => s.table[p]), at: T0, lead: null, more: t.last.more });
    assert.equal(t.last.more > 0, t.deck.length < s.deck.length - 3 || (t.deck.length < s.deck.length && s.table.length > TABLE));
    if (s.table.length === TABLE && t.table.length === TABLE) {
      const next = s.deck.slice(-3).reverse();
      assert.deepEqual(places.map((p) => t.table[p]), next);
      assert.ok(places.every((p) => t.up[p] === T0 + TURN_MS));
    }
    assert.ok(findTrio(lying(t)));
  }
});

test('with more than twelve on the table nothing is refilled, and free places are used before new ones', () => {
  const s = play({ seed: 's17' }); // fifteen at the start
  assert.equal(s.table.length, 15);
  const one = claim(s, 0, findTrio(s.table), T0), t = answer(one, T0 + 20);
  assert.equal(t.score[0], 1);
  if (lying(t).length === 12) assert.equal(t.deck.length, s.deck.length);
  for (let i = 0, seen = 0; i < 4000 && seen < 40; i++) {
    let x = play({ seed: `more${i}` });
    if (x.table.length !== 15) continue;
    seen++;
    for (let k = 0; k < 6 && x.phase === 'play'; k++) {
      const now = T0 + (k + 1) * 10_000, before = x, cards = findTrio(lying(x));
      x = claim(x, 1, cards, now);
      const left = lying(before).length - 3, dealt = before.deck.length - x.deck.length;
      if (left >= TABLE && findTrio(lying(before).filter((c) => !cards.includes(c)))) assert.equal(dealt, 0);
      else assert.ok(dealt >= 3);
      if (x.table.length > before.table.length) assert.ok(!x.table.includes(null), 'a new place only when none is free');
    }
  }
});

test('without a trio three more cards follow, a little later than the others', () => {
  let found = 0;
  for (let i = 0; i < 3000 && found < 25; i++) {
    const s = play({ seed: `extra${i}` });
    if (s.table.length !== TABLE) continue;
    const cards = findTrio(s.table), t = claim(s, 1, cards, T0);
    if (t.table.length === TABLE) continue;
    found++;
    const old = t.table.filter((_, p) => t.up[p] <= T0 + TURN_MS), extra = t.up.filter((u) => u > T0 + TURN_MS);
    assert.equal(findTrio(old), null, 'they come only because there was none');
    assert.ok(extra.length % 3 === 0 && extra.every((u) => (u - T0 - TURN_MS) % EXTRA_MS === 0));
    assert.ok(t.table.slice(0, TABLE).every((c) => c !== null));
  }
  assert.ok(found >= 25);
});

// ---------------------------------------------------------------- who was first

const two = () => { // two trios that share one card, and one that shares none with the first
  for (let i = 0; ; i++) {
    const s = play({ seed: `pair${i}` }), all = allTrios(s.table);
    for (const a of all) {
      const b = all.find((t) => t.filter((c) => a.includes(c)).length === 1), c = all.find((t) => !t.some((x) => a.includes(x)));
      if (b && c) return { s, a, b, c };
    }
  }
};

test('a trio of the guest counts at once, one of the host after the guest has answered', () => {
  const { s, a } = two();
  const guest = claim(s, 1, a, T0, T0 + 30);
  assert.deepEqual(guest.score, [0, 1]);
  assert.deepEqual(guest.won[1], guest.last.cards);
  const host = claim(s, 0, a, T0);
  assert.deepEqual(host.score, [0, 0]);
  assert.equal(host.last, s.last, 'an open claim is no event yet');
  assert.equal(claim(host, 0, a, T0 + 10), host, 'one at a time');
  assert.equal(act(host, 1, { type: 'seen', id: host.asked.id - 1 }, T0 + 50), host, 'an older answer says nothing');
  assert.equal(act(host, 0, { type: 'seen', id: host.asked.id }, T0 + 50), host, 'the host does not answer itself');
  const done = answer(host, T0 + 80);
  assert.deepEqual(done.score, [1, 0]);
  assert.equal(done.trip, 80);
  assert.equal(act(done, 1, { type: 'seen', id: host.asked.id }, T0 + 90), done);
});

test('a guest who does not answer keeps nobody waiting for long', () => {
  const { s, a } = two(), host = claim(s, 0, a, T0);
  assert.equal(act(host, 0, { type: 'settle' }, T0 + WAIT_MS - 1), host);
  assert.deepEqual(act(host, 0, { type: 'settle' }, T0 + WAIT_MS).score, [1, 0]);
  assert.equal(act(s, 0, { type: 'settle' }, T0 + 99_999), s, 'nothing is open');
});

test('both want the same card: the earlier click wins, whichever arrives first', () => {
  const { s, a, b } = two();
  for (const other of [a, b]) {
    const host = claim(s, 0, a, T0);
    const late = claim(host, 1, other, T0 - 70, T0 + 25); // clicked before the host, arrives after
    assert.deepEqual(late.score, [0, 1]);
    assert.deepEqual([late.last.seat, late.last.lead, late.open], [1, 70, null]);
    assert.equal(answer(late, T0 + 40).score[0], 0, 'the host gets nothing for it');
    const slow = claim(host, 1, other, T0 + 70, T0 + 95);
    assert.deepEqual(slow.score, [1, 0]);
    assert.deepEqual([slow.last.seat, slow.last.lead, slow.open], [0, 70, null]);
    assert.deepEqual(slow.last.cards, slow.last.places.map((p) => s.table[p]));
    assert.deepEqual(slow.rest, [0, 0], 'being beaten to it is no mistake');
  }
});

test('trios that share no card go to both', () => {
  const { s, a, c } = two();
  const host = claim(s, 0, a, T0), both = claim(host, 1, c, T0 + 5, T0 + 60);
  assert.deepEqual(both.score, [0, 1]);
  assert.deepEqual(both.open.cards, a, 'the host still waits for the answer');
  assert.equal(both.asked.id, host.asked.id, 'to the question that is already on its way');
  const done = answer(both, T0 + 90);
  assert.deepEqual(done.score, [1, 1]);
  assert.deepEqual(done.last.cards.slice().sort(), a.slice().sort());
});

test('at the very same moment it goes to whoever has fewer trios, then to each in turn', () => {
  const { s, a, b } = two();
  const at = (score, n = 0) => claim(claim({ ...s, score, last: { ...s.last, n } }, 0, a, T0), 1, b, T0, T0 + 20).last.seat;
  assert.equal(at([3, 2]), 1);
  assert.equal(at([2, 3]), 0);
  assert.notEqual(at([2, 2], 4), at([2, 2], 5));
});

test('a false stamp gains little: it reaches back as far as a message can have travelled, and no further', () => {
  const { s, a } = two();
  const beats = (trip, early, stamp) => { // the host clicked `early` ms before the guest's message came in
    const host = claim({ ...s, trip }, 0, a, T0);
    return claim(host, 1, a, stamp, T0 + early).last.seat === 1;
  };
  assert.equal(beats(40, 139, -1e15), true);
  assert.equal(beats(40, 141, -1e15), false, 'on a quick connection a tenth of a second and the way');
  assert.equal(beats(300, 399, 0), true);
  assert.equal(beats(300, 401, 0), false);
  assert.equal(beats(WAIT_MS, WAIT_MS - 1, 0), true);
  assert.equal(beats(WAIT_MS, WAIT_MS + 1, 0), false, 'never more than this');
  assert.equal(beats(40, 30, T0 + 1e12), false, 'a stamp from the future counts as now');
  for (const at of [NaN, Infinity, -Infinity, null, '5', undefined, {}, [T0]]) assert.equal(claim(s, 1, a, at, T0), s);
});

test('nobody claims a card before it could be seen', () => {
  const s = play({ seed: 3 }), cards = findTrio(s.table), t = { ...s, up: s.up.map(() => T0) };
  assert.equal(claim(t, 1, cards, T0 - 50, T0 - 1), t);
  assert.equal(claim(t, 1, cards, T0 - 50, T0 + 20).last.at, T0, 'a stamp from before counts from when they were turned up');
});

test('the host cannot reach back either', () => {
  const { s, a } = two(), host = claim(s, 0, a, T0 - 5000, T0);
  assert.equal(host.open.at, T0 - 100);
});

// ---------------------------------------------------------------- mistakes

test('a wrong three costs a short pause and nothing else', () => {
  const s = play(), wrong = wrongThree(s.table), cards = findTrio(s.table);
  for (const seat of [0, 1]) {
    const t = claim(s, seat, wrong, T0, T0 + 30);
    assert.deepEqual(t.table, s.table);
    assert.deepEqual(t.score, [0, 0]);
    assert.equal(t.rest[seat], T0 + PAUSE_MS);
    assert.equal(t.rest[1 - seat], 0);
    assert.deepEqual(t.last, { n: s.last.n + 1, type: 'miss', seat });
    assert.equal(claim(t, seat, cards, T0 + PAUSE_MS - 1), t, 'clicks do not count meanwhile');
    assert.notEqual(claim(t, seat, cards, T0 + PAUSE_MS), t);
    assert.notEqual(claim(t, 1 - seat, cards, T0 + 100), t, 'the other one goes on');
  }
});

test('clicking blindly does not pay', () => {
  const rng = createRng('blind');
  let s = play({ seed: 'blind' }), now = T0, tries = 0;
  for (; now < T0 + 600_000 && s.phase === 'play'; now += 400) { // ten minutes, more than two trios of clicks a second
    const cards = rng.shuffle(lying(s)).slice(0, 3), t = claim(s, 1, cards, now);
    if (t !== s) tries++;
    s = t;
  }
  assert.ok(tries < 200 && s.score[1] <= 8, `${s.score[1]} trios in ten minutes`);
});

test('what makes no sense changes nothing', () => {
  const s = play(), [a, b, c] = findTrio(s.table), gone = s.deck[0];
  const bad = [
    null, undefined, 7, 'claim', [], {}, { type: 'toString' }, { type: 'claim' }, { type: 'claim', cards: 'abc', at: T0 }, { type: 'claim', cards: [], at: T0 },
    { type: 'claim', cards: [a, b], at: T0 }, { type: 'claim', cards: [a, b, c, c], at: T0 }, { type: 'claim', cards: [a, a, a], at: T0 }, { type: 'claim', cards: [a, b, gone], at: T0 },
    { type: 'claim', cards: [a, b, null], at: T0 }, { type: 'claim', cards: [a, b, `${c}`], at: T0 }, { type: 'claim', cards: [a, b, 1e9], at: T0 }, { type: 'claim', cards: [a, b, -1], at: T0 },
    { type: 'claim', cards: { length: 3, 0: a, 1: b, 2: c }, at: T0 }, { type: 'claim', cards: [a, b, 1.5], at: T0 },
    { type: 'seen' }, { type: 'seen', id: null }, { type: 'seen', id: 99 }, { type: 'settle' }, { type: 'ready' },
  ];
  for (const action of bad) for (const seat of [0, 1]) assert.equal(reduce(s, action, { seat, now: T0 }), s, JSON.stringify(action));
  const good = { type: 'claim', cards: [a, b, c], at: T0 };
  for (const ctx of [undefined, null, {}, { seat: 2, now: T0 }, { seat: '1', now: T0 }, { seat: 1 }, { seat: 1, now: NaN }]) assert.equal(reduce(s, good, ctx), s);
  assert.equal(claim({ ...s, phase: 'over' }, 1, [a, b, c], T0).phase, 'over');
  const hole = table([a, null, b, null, c]);
  assert.equal(reduce(hole, { type: 'claim', cards: [a, b, null], at: T0 }, { seat: 1, now: T0 }), hole);
});

// ---------------------------------------------------------------- the end

test('it is over when the deck is used up and no trio is left', () => {
  const s = table([0, 1, 2, 4], [], { score: [1, 0] });
  assert.equal(isOver(s), false);
  const t = claim(s, 1, [0, 1, 2], T0);
  assert.deepEqual([t.phase, t.winner, isOver(t)], ['over', null, true], 'one each is a draw');
  assert.deepEqual(lying(t), [4], 'the rest stays where it is');
  assert.equal(claim({ ...s, score: [0, 0] }, 1, [0, 1, 2], T0).winner, 1);
  assert.equal(answer(claim({ ...s, score: [0, 0] }, 0, [0, 1, 2], T0), T0 + 30).winner, 0);
  assert.equal(claim(t, 0, [0, 1, 2], T0 + 50), t);
  assert.equal(act(t, 1, { type: 'seen', id: t.asked.id }, T0 + 50), t);
});

test('cards that are left in the deck can still save the game', () => {
  const s = table([0, 1, 2, 4], [39, 40, 41]), t = claim(s, 1, [0, 1, 2], T0);
  assert.equal(t.phase, 'play');
  assert.deepEqual(lying(t).sort((a, b) => a - b), [4, 39, 40, 41]);
  assert.equal(claim(table([0, 1, 2, 4], [40, 41, 42]), 1, [0, 1, 2], T0).phase, 'over', 'or not');
});

test('the last trio of the host keeps the game open until it is settled', () => {
  const s = table([0, 1, 2, 9, 10, 11]), host = claim(s, 0, [0, 1, 2], T0), t = claim(host, 1, [9, 10, 11], T0 + 10, T0 + 30);
  assert.equal(t.phase, 'play');
  const end = answer(t, T0 + 50);
  assert.deepEqual([end.phase, end.score, end.winner], ['over', [1, 1], null]);
});

// ---------------------------------------------------------------- what each seat may see

test('nobody is told the deck, and the guest not what the host has clicked', () => {
  const { s, a } = two(), host = claim(s, 0, a, T0);
  const mine = view(host, 0), theirs = view(host, 1);
  assert.equal(mine.deck, 69);
  assert.deepEqual(mine.open, { cards: a, until: T0 + WAIT_MS });
  assert.equal(theirs.open, null);
  assert.equal(theirs.asked, host.asked.id);
  assert.equal(mine.asked, null);
  for (const v of [mine, theirs]) assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.deck.slice(0, 5)).slice(1, -1)));
  const same = (v) => JSON.stringify({ ...v, asked: null });
  assert.equal(same(theirs), same(view(s, 1)), 'only that there is a question');
  assert.equal(view(answer(host, T0 + 30), 1).asked, host.asked.id + 1, 'every trio asks again');
});

test('the definition fits the shell', () => {
  assert.equal(lanterns.id, 'lanterns');
  assert.equal(lanterns.predict, false);
  assert.equal(typeof lanterns.guide, 'function');
  assert.equal(lanterns.options?.length ?? 0, 0);
});

// ---------------------------------------------------------------- whole games over a connection

/**
 * Two bots who look for trios at about the same moment, a connection with delay, and the real rules in between.
 * Returns every click with the time at which it was really made.
 */
function match({ seed, lag, jitter = 0, skew = 0, sloppy = .15 }) {
  const rng = createRng(`match:${seed}`), clicks = [], takes = [], queue = [];
  let state = setup({ seed, startingSeat: 0 }), now = T0, order = 0, guestView = null, answered = 0, away = [0, 0];
  const at = (time, fn) => { queue.push({ time, order: order++, fn }); };
  const travel = (dir, fn) => { away[dir] = Math.max(away[dir], now + lag + rng.next() * jitter); at(away[dir], fn); }; // in order
  const shown = [null, null];

  function apply(seat, action) {
    const before = state, next = reduce(freeze(before), action, { seat, now });
    if (next === before) return;
    state = next;
    assert.deepEqual([...lying(state), ...state.deck].length + 3 * (state.score[0] + state.score[1]), CARDS, 'no card is lost');
    if (state.last.n !== before.last.n && state.last.type === 'take') takes.push({ ...state.last, now, before });
    look(0, view(state, 0));
    const sent = JSON.parse(JSON.stringify(view(state, 1)));
    travel(1, () => { guestView = sent; if (sent.asked && sent.asked !== answered) { answered = sent.asked; travel(0, () => apply(1, { type: 'seen', id: sent.asked })); } look(1, sent); });
    if (view(state, 0).open) at(view(state, 0).open.until, () => apply(0, { type: 'settle' }));
  }
  /** Somebody sees a new table and will click a while after the last card is up. */
  function look(seat, v) {
    const key = JSON.stringify([v.phase, v.table, v.rest[seat]]);
    if (v.phase !== 'play' || shown[seat] === key) return;
    shown[seat] = key;
    const from = Math.max(now, v.rest[seat], ...v.up);
    at(from + 300 + rng.next() * 500, () => {
      if (shown[seat] !== key) return; // the table has changed meanwhile
      if (seat === 0 && state.open) { shown[0] = null; return; } // the page of the host takes one trio at a time
      const cards = v.table.filter((c) => c !== null), wrong = rng.next() < sloppy && wrongThree(rng.shuffle(cards));
      const three = wrong || rng.pick(allTrios(cards));
      if (!three) return;
      const click = { seat, cards: three, time: now, good: !wrong, id: clicks.length };
      clicks.push(click);
      const action = { type: 'claim', cards: three, at: seat ? now + skew : now };
      if (seat) travel(0, () => apply(1, action)); else apply(0, action);
      shown[seat] = null; // looks again as soon as anything changes
    });
  }

  at(T0, () => apply(0, { type: 'ready' }));
  at(T0 + 100, () => travel(0, () => apply(1, { type: 'ready' })));
  let steps = 0;
  while (queue.length && steps++ < 20_000) {
    queue.sort((a, b) => a.time - b.time || a.order - b.order);
    const next = queue.shift();
    now = Math.max(now, next.time);
    next.fn();
    if (!queue.length && state.phase === 'play') { shown[0] = shown[1] = null; look(0, view(state, 0)); if (guestView) look(1, guestView); } // nobody has anything planned
  }
  assert.equal(state.phase, 'over', `game ${seed} ends`);
  return { state, clicks, takes, guestView };
}

/** Clicks that were overtaken: made earlier than the one that got the card, with all three cards still there at that moment. */
function robbed({ clicks, takes }, margin) {
  const taken = new Map(); // card -> when its winner clicked
  for (const t of takes) for (const c of t.cards) taken.set(c, t.at);
  const lost = clicks.filter((c) => c.good && !takes.some((t) => t.seat === c.seat && t.cards.every((x) => c.cards.includes(x))));
  return lost.filter((c) => c.cards.every((x) => !taken.has(x) || taken.get(x) > c.time + margin));
}

test('three hundred complete games by random bots', () => {
  let photo = 0, games = 0;
  for (let i = 0; i < 300; i++) {
    const lag = [0, 20, 75, 150, 200, 300][i % 6], g = match({ seed: `bots${i}`, lag, jitter: i % 2 ? 40 : 0 });
    const { state, takes, guestView } = g;
    games++;
    assert.equal(state.deck.length, 0);
    assert.equal(findTrio(lying(state)), null);
    assert.equal(state.score[0] + state.score[1], takes.length);
    assert.equal(state.winner, state.score[0] === state.score[1] ? null : state.score[0] > state.score[1] ? 0 : 1);
    assert.ok(state.table.length <= PLACES);
    for (const t of takes) assert.ok(isTrio(t.cards));
    assert.equal(new Set(takes.flatMap((t) => t.cards)).size, 3 * takes.length, 'no card twice');
    assert.deepEqual([guestView.phase, guestView.score], ['over', state.score], 'the guest has seen the end');
    photo += takes.filter((t) => t.lead !== null).length;
  }
  assert.equal(games, 300);
  assert.ok(photo > 300, `both wanted the same card ${photo} times`);
});

test('the earlier click always wins, up to three hundred milliseconds of delay each way', () => {
  for (const lag of [0, 50, 100, 150, 200, 300]) {
    const wins = [0, 0];
    for (let i = 0; i < 60; i++) {
      const g = match({ seed: `fair${i}`, lag, sloppy: 0 });
      assert.deepEqual(robbed(g, .001), [], `delay ${lag}, game ${i}`);
      g.state.score.forEach((s, k) => { wins[k] += s; });
    }
    const share = wins[1] / (wins[0] + wins[1]);
    assert.ok(share > .45 && share < .55, `delay ${lag}: the guest gets ${Math.round(share * 100)} %`);
  }
});

test('a clock that is off by as much as a message varies decides nothing else', () => {
  for (const skew of [-15, 15]) for (let i = 0; i < 30; i++) {
    assert.deepEqual(robbed(match({ seed: `skew${i}`, lag: 80, jitter: 30, skew, sloppy: 0 }), 15.001), []);
  }
});

test('a trio of the host waits for one round trip, never longer than the limit', () => {
  for (const [lag, most] of [[0, 1], [30, 61], [150, 301], [300, 601], [2000, WAIT_MS + 1]]) {
    const { takes } = match({ seed: `wait${lag}`, lag, sloppy: 0 });
    const waits = takes.filter((t) => t.seat === 0).map((t) => t.now - t.at);
    assert.ok(waits.length > 2 && Math.max(...waits) <= most, `delay ${lag}: ${Math.max(...waits)} ms`);
  }
});

// ---------------------------------------------------------------- what the page says, and what it believes

test('every card has a name of its own, and a wrong three is explained', () => {
  assert.equal(new Set(ALL.map(describe)).size, CARDS);
  assert.equal(describe(0), 'One lit gold round lantern');
  assert.equal(describe(1 + 3 + 9 + 27), 'Two striped blue square lanterns');
  const card = (count, shape, colour, light) => count - 1 + 3 * SHAPES.indexOf(shape) + 9 * COLOURS.indexOf(colour) + 27 * LIGHTS.indexOf(light);
  assert.equal(mismatch([card(1, 'box', 'blue', 'lit'), card(2, 'box', 'blue', 'lit'), card(3, 'box', 'gold', 'lit')]), 'two blue, one gold');
  assert.equal(mismatch([card(3, 'ball', 'rose', 'dark'), card(3, 'box', 'gold', 'lit'), card(1, 'star', 'blue', 'striped')]), 'two cards with 3, one with 1');
  assert.equal(mismatch([card(1, 'star', 'rose', 'dark'), card(2, 'star', 'gold', 'lit'), card(3, 'ball', 'blue', 'striped')]), 'two star-shaped, one round');
  for (const a of ALL) for (let b = a + 1; b < CARDS; b++) for (let c = b + 1; c < CARDS; c++) assert.equal(mismatch([a, b, c]) === '', isTrio([a, b, c]));
});

/** Everything the view module relies on. */
function sane(v) {
  const card = (c) => Number.isInteger(c) && c >= 0 && c < CARDS, three = (w) => w.length === 3 && w.every(card) && new Set(w).size === 3, cards = lying(v), seat = (s) => s === 0 || s === 1;
  assert.deepEqual(Object.keys(v).sort(), ['asked', 'deck', 'last', 'open', 'phase', 'ready', 'rest', 'score', 'table', 'up', 'winner', 'won']);
  assert.ok(['ready', 'play', 'over'].includes(v.phase) && typeof v.ready === 'boolean');
  assert.ok(v.table.length >= TABLE && v.table.length <= PLACES && v.table.length % 3 === 0);
  assert.ok(cards.every(card) && new Set(cards).size === cards.length, 'no card twice');
  assert.ok(v.up.length === v.table.length && v.up.every(Number.isFinite));
  assert.ok(Number.isInteger(v.deck) && v.deck >= 0 && v.deck <= CARDS);
  assert.ok(v.score.length === 2 && v.score.every((n) => Number.isInteger(n) && n >= 0 && n <= 27));
  assert.ok(v.won.length === 2 && v.won.every((w) => w === null || three(w)));
  assert.ok(v.rest.length === 2 && v.rest.every(Number.isFinite));
  assert.ok(v.open === null || (Number.isFinite(v.open.until) && (v.open.cards.length === 0 || three(v.open.cards))));
  assert.ok((v.asked === null || Number.isInteger(v.asked)) && (v.winner === null || seat(v.winner)));
  assert.ok(Number.isInteger(v.last.n) && ['setup', 'take', 'miss'].includes(v.last.type) && seat(v.last.seat) && Number.isInteger(v.last.more));
  if (v.last.type === 'take') assert.ok(three(v.last.cards) && v.last.places.length === 3 && new Set(v.last.places).size === 3 && v.last.places.every((p) => Number.isInteger(p) && p >= 0 && p < PLACES) && Number.isFinite(v.last.at) && (v.last.lead === null || (v.last.lead >= 0 && v.last.lead <= 1e4)));
}

test('an honest table passes the check as it is, through whole games', () => {
  for (let seed = 0; seed < 12; seed++) {
    let s = fresh(`vet${seed}`), now = T0;
    const look = () => { for (const seat of [0, 1]) { const v = view(s, seat); sane(vetted(v)); assert.deepEqual(vetted(v), { ...v, last: { more: 0, ...v.last } }); } };
    look();
    for (const seat of [0, 1]) { s = act(s, seat, { type: 'ready' }, now); look(); }
    for (let k = 0; !isOver(s); k++) {
      now += 5000;
      s = claim(s, k % 2, k % 7 === 3 ? wrongThree(lying(s)) : findTrio(lying(s)), now); look();
      s = answer(s, now + 80); look();
    }
  }
});

test('whatever else a host sends becomes a table that can be shown', () => {
  const rng = createRng('vet'), EVIL = '"><img src=x onerror=alert(1)>';
  const junk = [EVIL, null, true, -1, .5, 1e9, 1e300, NaN, Infinity, '3', '__proto__', [], {}, [EVIL], [[1]], { valueOf: () => 3 }, { length: 1e9 }, Array(5000).fill(7), Array(40).fill(EVIL)];
  const start = play({ seed: 3 }), open = claim(start, 0, findTrio(lying(start)), T0), taken = answer(open, T0 + 90);
  assert.equal(taken.last.type, 'take');
  const good = [view(open, 0), view(open, 1), view(taken, 1)];
  const spoil = (v, odds) => (rng.next() < odds ? rng.pick(junk) : Array.isArray(v) ? v.map((x) => spoil(x, odds)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, odds)])) : v);
  for (const v of junk) sane(vetted(v));
  sane(vetted(undefined));
  for (let k = 0; k < 6000; k++) sane(vetted(spoil(rng.pick(good), [.02, .1, .4][k % 3])));
});
