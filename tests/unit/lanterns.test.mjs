import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  CARDS, COLOURS, EXTRA_MS, LATE_MS, LIGHTS, LONG_MS, PAUSE_MS, PLACES, SHAPES, START_MS, TABLE, TURN_MS, WAIT_MS,
  away, face, findTrio, isOver, isTrio, reduce, setup, third, view,
} from '../../js/games/lanterns/logic.js';
import lanterns from '../../js/games/lanterns/index.js';
import { describe, mismatch } from '../../js/games/lanterns/words.js';
import { vetted } from '../../js/games/lanterns/vet.js';

// ---------------------------------------------------------------- helpers

const T0 = 1_700_000_000_000; // the clock of the room
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const step = (state, seat, action, now) => freeze(reduce(freeze(state), action, { seat, now }));
/** Seat 0 is the host: their page runs the game. It is asked like every other one, and answers at once. */
const home = (state, now) => { let s = state; while (s.phase === 'play' && s.heard[0] < s.asked.id) s = step(s, 0, { type: 'seen', id: s.asked.id }, now); return s; };
const act = (state, seat, action, now) => home(step(state, seat, action, now), now);
const lying = (state) => state.table.filter((c) => c !== null);
const fresh = (seed = 1, seats = 2) => freeze(setup({ seed: String(seed), options: {}, startingSeat: 0, ...(seats !== 2 && { seats }) }));
const ALL = Array.from({ length: CARDS }, (_, card) => card);

/** A running game. All cards are up long before T0, and the pages of the guests have answered in `trip` ms. */
function play({ seed = 1, seats = 2, trip = 40, ...rest } = {}) {
  const s = fresh(seed, seats), each = (value) => Array(seats).fill(value);
  return freeze({ ...s, phase: 'play', ready: each(true), up: s.table.map(() => T0 - 60_000), asked: { id: 1, at: T0 - 60_000 }, heard: each(1), trip: s.trip.map((_, seat) => (seat ? trip : 0)), runner: seats > 2 ? 0 : null, ...rest });
}
/** A running game with exactly these cards on the table, and the deck in the order in which it will be dealt. */
const table = (cards, deck = [], rest = {}) => play({ table: cards, up: cards.map(() => T0 - 60_000), deck: deck.slice().reverse(), ...rest });
const claim = (state, seat, cards, at, now = at) => act(state, seat, { type: 'claim', cards, at }, now);
const answer = (state, now, seat = 1) => act(state, seat, { type: 'seen', id: state.asked.id }, now);
/** The trio of this seat that is not decided yet. */
const openOf = (state, seat) => state.open.find((c) => c.seat === seat) ?? null;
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
    assert.deepEqual(t.last, { n: s.last.n + 1, type: 'take', seat: 1, when: T0, places, cards: places.map((p) => s.table[p]), at: T0, lead: null, second: null, more: t.last.more });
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

const two = (seats = 2) => { // two trios that share one card, and one that shares none with the first
  for (let i = 0; ; i++) {
    const s = play({ seed: `pair${i}`, seats }), all = allTrios(s.table);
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
  assert.deepEqual(openOf(host, 0).wait, [1], 'the page of the host has answered already');
  const done = answer(host, T0 + 80);
  assert.deepEqual(done.score, [1, 0]);
  assert.equal(done.trip[1], 80);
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
    assert.deepEqual([late.last.seat, late.last.lead, late.last.second, late.open], [1, 70, 0, []]);
    assert.equal(answer(late, T0 + 40).score[0], 0, 'the host gets nothing for it');
    const slow = claim(host, 1, other, T0 + 70, T0 + 95);
    assert.deepEqual(slow.score, [1, 0]);
    assert.deepEqual([slow.last.seat, slow.last.lead, slow.last.second, slow.open], [0, 70, 1, []]);
    assert.deepEqual(slow.last.cards, slow.last.places.map((p) => s.table[p]));
    assert.deepEqual(slow.rest, [0, 0], 'being beaten to it is no mistake');
  }
});

test('trios that share no card go to both', () => {
  const { s, a, c } = two();
  const host = claim(s, 0, a, T0), both = claim(host, 1, c, T0 + 5, T0 + 60);
  assert.deepEqual(both.score, [0, 1]);
  assert.deepEqual(both.open.map((c) => c.cards), [a], 'the host still waits for the answer');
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
    const host = claim({ ...s, trip: [0, trip] }, 0, a, T0);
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
  assert.equal(openOf(host, 0).at, T0 - 100);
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
    assert.deepEqual(t.last, { n: s.last.n + 1, type: 'miss', seat, when: T0 + 30 });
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
    { type: 'seen' }, { type: 'seen', id: null }, { type: 'seen', id: 99 }, { type: 'seen', id: 0 }, { type: 'settle' },
    ...[undefined, 9, '1', -1, null].map((who) => ({ type: 'lost', who })),
  ];
  for (const seats of [2, 3, 4]) { const x = play({ seats }); for (const action of bad) for (let seat = 0; seat < seats; seat++) assert.equal(reduce(x, action, { seat, now: T0 }), x, JSON.stringify(action)); }
  assert.equal(reduce(s, { type: 'lost', who: 1 }, { seat: 0, now: T0 }), s, 'two have nobody to go on without');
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

// ---------------------------------------------------------------- three and four

const answers = (state, now, ...seats) => seats.reduce((s, seat) => answer(s, now, seat), state);

test('four want the same card: whoever clicked first gets it, in whatever order it comes in', () => {
  const { s, a, b } = two(4), at = [T0, T0 + 25, T0 - 90, T0 + 10], want = [a, b, b, a];
  for (const order of [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 2, 3, 1], [0, 3, 1, 2], [0, 3, 2, 1], [2, 0, 1, 3], [2, 0, 3, 1]]) { // the host's own click is there at once
    let t = s;
    for (const [k, seat] of order.entries()) {
      assert.deepEqual(t.score, [0, 0, 0, 0], 'nothing is decided before everybody has spoken');
      t = claim(t, seat, want[seat], at[seat], seat ? T0 + (k ? 30 + k : -40) : T0);
    }
    assert.deepEqual([t.score, t.last.seat, t.last.at, t.open], [[0, 0, 1, 0], 2, T0 - 90, []]);
    assert.deepEqual([t.last.lead, t.last.second], [90, 0], 'and whom it beat by how much');
    assert.deepEqual(t.taken, [2]);
  }
});

test('a trio waits for the answers of all the others, not only of whoever is quick', () => {
  const { s, a, c } = two(4), one = claim(s, 0, a, T0);
  assert.deepEqual(openOf(one, 0).wait, [1, 2, 3]);
  const most = answers(one, T0 + 60, 3, 1);
  assert.deepEqual([most.score, openOf(most, 0).wait], [[0, 0, 0, 0], [2]]);
  assert.deepEqual(answer(most, T0 + 90, 2).score, [1, 0, 0, 0]);
  const other = claim(most, 2, c, T0 - 20, T0 + 90);
  assert.deepEqual([openOf(other, 0).wait, openOf(other, 2).wait], [[2], [1, 3]], 'a trio without a card in common has a question of its own');
  const both = answers(other, T0 + 130, 1, 3);
  assert.deepEqual([both.score, openOf(both, 0).wait], [[0, 0, 1, 0], [2]], 'and is not in the way');
  assert.deepEqual(answer(both, T0 + 150, 2).score, [1, 0, 1, 0]);
});

test('whoever does not answer is waited for once, and again as soon as they say something', () => {
  const { s, a } = two(3), one = answer(claim(s, 0, a, T0), T0 + 40);
  assert.deepEqual(one.score, [0, 0, 0]);
  assert.equal(act(one, 1, { type: 'settle' }, T0 + WAIT_MS - 1), one);
  const done = act(one, 1, { type: 'settle' }, T0 + WAIT_MS);
  assert.deepEqual([done.score, done.silent], [[1, 0, 0], [false, false, true]], 'any page may say that the time is up');
  const next = claim(done, 0, findTrio(lying(done)), T0 + 5000);
  assert.deepEqual(openOf(next, 0).wait, [1], 'nobody waits for the phone that sleeps');
  assert.deepEqual(answer(next, T0 + 5040).score, [2, 0, 0]);
  for (const back of [{ type: 'ready' }, { type: 'seen', id: done.asked.id }]) assert.deepEqual(act(done, 2, back, T0 + 9000).silent, [false, false, false]);
  const awake = claim(done, 2, findTrio(lying(done)), T0 + 9000);
  assert.deepEqual([awake.silent, openOf(awake, 2).wait], [[false, false, false], [1]], 'their own trio waits for the others as well');
});

test('if no page ran the game for a while, nobody is blamed for that: all are asked again', () => {
  const { s, a, b } = two(3), one = claim(s, 0, a, T0), late = T0 + WAIT_MS + 5000;
  const again = step(one, 1, { type: 'settle' }, late); // the first thing that another page does as it takes over
  assert.deepEqual([again.score, again.silent, again.asked.id], [[0, 0, 0], [false, false, false], one.asked.id + 1]);
  assert.ok(view(again, 0).until >= late + WAIT_MS, 'with time to answer');
  const first = act(again, 2, { type: 'claim', cards: b, at: T0 - 50 }, late + 80); // it was on its way all the time, and could not be delivered
  assert.deepEqual(first.score, [0, 0, 0]);
  const sure = answer(act(first, 2, { type: 'seen', id: first.asked.id, sure: true }, late + 160), late + 200);
  assert.deepEqual([sure.score, sure.last.at], [[0, 0, 1], T0 - 50]);
  const end = act(again, 1, { type: 'settle' }, view(again, 0).until);
  assert.deepEqual([end.score, end.silent], [[1, 0, 0], [false, true, true]], 'and in the end it goes on without an answer');
});

test('a time that is not believed is asked for, and the answer of an honest page counts', () => {
  const { s, a, b } = two(3), old = T0 - 400; // much longer on its way than ever before
  const late = claim(claim(s, 0, a, T0 - 200), 2, b, old, T0);
  assert.equal(openOf(late, 2).at, T0 - 140);
  assert.equal(view(late, 2).open.doubt, T0, 'its page is told when it came in');
  assert.ok(openOf(late, 2).wait.includes(2) && openOf(late, 0).wait.includes(2), 'and the others wait for what it says');
  const say = (sure) => answer(act(late, 2, { type: 'seen', id: late.asked.id, sure }, T0 + 90), T0 + 95);
  assert.deepEqual([say(true).score, say(true).last.at], [[0, 0, 1], old]);
  for (const other of [undefined, false, 1, 'yes']) assert.deepEqual(say(other).score, [1, 0, 0], 'without that it counts from as far back as is usual');
  const pair = two(), guest = claim(claim(pair.s, 0, pair.a, T0 - 100), 1, pair.a, T0 - 5000, T0 + 50);
  assert.deepEqual([guest.score, guest.last.seat], [[1, 0], 0], 'two do without that, as they always did');
});

test('when another page runs the game, all get more time once', () => {
  const { s, a } = two(4), one = step(s, 0, { type: 'claim', cards: a, at: T0 }, T0);
  assert.equal(view(one, 0).until, T0 + WAIT_MS);
  const other = step(one, 3, { type: 'seen', id: one.asked.id }, T0 + 1); // at once: it must be the page of seat 3 now
  assert.equal(other.runner, 3);
  assert.equal(view(other, 0).until, T0 + 1 + LONG_MS);
  const usual = step(one, 0, { type: 'seen', id: one.asked.id }, T0 + 1), near = step(usual, 1, { type: 'seen', id: one.asked.id }, T0 + 3);
  assert.deepEqual([near.runner, near.calm], [0, 0], 'somebody in the same house is not taken for it');
});

test('a connection that is gone is not waited for, if the page that runs the game says so', () => {
  const { s, a } = two(4), one = answers(claim(s, 0, a, T0), T0 + 30, 1, 3);
  for (const seat of [1, 3]) assert.equal(act(one, seat, { type: 'lost', who: 2 }, T0 + 200), one, 'perhaps they were offline themselves');
  const gone = act(one, 0, { type: 'lost', who: 2 }, T0 + 200);
  assert.deepEqual([gone.score, gone.silent], [[1, 0, 0, 0], [false, false, true, false]]);
  assert.equal(act(gone, 0, { type: 'lost', who: 2 }, T0 + 210), gone);
  assert.equal(act(gone, 2, { type: 'ready' }, T0 + 900).silent[2], false, 'until they are back');
  const other = act({ ...one, runner: 3 }, 3, { type: 'lost', who: 0 }, T0 + 200);
  assert.equal(other.silent[0], true, 'it may be anybody, also about who ran it before');
});

test('three and four: it starts when all show the game, or a little later without whoever is missing', () => {
  const s = fresh(7, 4), first = act(s, 2, { type: 'ready' }, T0);
  assert.deepEqual([view(first, 0).missing, view(first, 0).until], [[0, 1, 3], T0 + LATE_MS]);
  assert.equal(act(first, 2, { type: 'settle' }, T0 + 60_000).phase, 'ready', 'never for one alone');
  const more = act(act(first, 0, { type: 'ready' }, T0 + 500), 1, { type: 'ready' }, T0 + 900);
  assert.equal(act(more, 1, { type: 'settle' }, T0 + LATE_MS - 1), more);
  const late = act(more, 1, { type: 'settle' }, T0 + LATE_MS);
  assert.deepEqual([late.phase, late.silent], ['play', [false, false, false, true]]);
  assert.ok(late.up.every((t) => t === T0 + LATE_MS + START_MS));
  const all = act(more, 3, { type: 'ready' }, T0 + 1200);
  assert.deepEqual([all.phase, all.silent, view(all, 0).missing], ['play', [false, false, false, false], []]);
  assert.equal(away(more, 3, true, { now: T0 + 1000 }).phase, 'play', 'or as soon as the others go on without them');
  const pair = act(fresh(7), 0, { type: 'ready' }, T0);
  assert.equal(view(pair, 0).until, null);
  assert.equal(act(pair, 0, { type: 'settle' }, T0 + 60_000), pair, 'two wait for each other');
});

test('the others go on without somebody: the race does not stop, and they play on when they are back', () => {
  const { s, a } = two(3), one = answer(claim({ ...s, score: [2, 1, 4] }, 0, a, T0), T0 + 30);
  const gone = freeze(away(one, 2, true, { now: T0 + 100 }));
  assert.deepEqual([gone.score, gone.away, gone.phase], [[3, 1, 4], [false, false, true], 'play'], 'nobody waits for their answer, and their trios stay theirs');
  assert.equal(away(gone, 2, true, { now: T0 + 200 }), gone);
  assert.deepEqual(claim(gone, 1, findTrio(lying(gone)), T0 + 5000).score, [3, 2, 4], 'nor for the next one');
  const back = freeze(away(gone, 2, false, { now: T0 + 6000 }));
  assert.deepEqual(back.away, [false, false, false]);
  assert.deepEqual(answers(claim(back, 2, findTrio(lying(back)), T0 + 7000), T0 + 7040, 1).score, [3, 1, 5]);
  for (const seat of [9, -1, undefined]) assert.equal(away(s, seat, true, { now: T0 }), s);
  const over = { ...s, phase: 'over' };
  assert.equal(away(over, 1, true, { now: T0 }).phase, 'over');
});

test('at the very same moment, three and four take turns', () => {
  const { s, a } = two(4), at = (score, n) => s.score.reduce((x, _, seat) => claim(x, seat, a, T0, T0 + 20), { ...s, score, last: { ...s.last, n } }).last.seat;
  assert.equal(at([3, 2, 1, 2], 0), 2, 'whoever has fewer trios');
  assert.deepEqual([0, 1, 2, 3].map((n) => at([1, 1, 1, 1], n)).sort(), [0, 1, 2, 3]);
});

test('whoever shares the first place shares the win', () => {
  const end = (score, seat) => { const n = score.length, s = freeze({ ...table([0, 1, 2, 4], [], { seats: n }), score }); return answers(claim(s, seat, [0, 1, 2], T0), T0 + 40, ...score.keys()); };
  const won = (score, seat) => { const t = end(score, seat); assert.equal(t.phase, 'over'); return t.winner; };
  assert.equal(won([3, 5, 5], 1), 1);
  assert.equal(won([3, 5, 4], 2), null);
  assert.equal(won([7, 2, 2, 1], 3), 0, 'who shares the second place does not matter');
  assert.equal(won([4, 4, 4, 3], 3), null);
  assert.equal(won([4, 4, 4, 4], 2), 2);
});

test('a page that is loaded again is asked again, and the way to it is measured anew', () => {
  for (const seats of [2, 3, 4]) {
    const s = play({ seats }), t = act(s, 1, { type: 'ready' }, T0);
    assert.deepEqual([t.asked, t.trip[1], t.last], [{ id: s.asked.id + 1, at: T0 }, WAIT_MS, s.last]);
    assert.equal(t.calm, seats > 2 ? T0 + LONG_MS : 0, 'perhaps another page runs the game now, then all the others have to find it first');
    assert.equal(answer(t, T0 + 130).trip[1], 130);
  }
});

// ---------------------------------------------------------------- what each seat may see

test('alone: every trio counts at once, until none is left, and the time runs from the first cards to the last trio', () => {
  for (let seed = 0; seed < 20; seed++) {
    let s = fresh(`alone${seed}`, 1), now = T0;
    assert.deepEqual([s.phase, s.score, s.began], ['ready', [0], null]);
    s = act(s, 0, { type: 'ready' }, now);
    assert.deepEqual([s.phase, s.began, Math.min(...s.up)], ['play', T0 + START_MS, T0 + START_MS]);
    now += START_MS + 4000;
    const wrong = claim(s, 0, wrongThree(lying(s)), now), good = findTrio(lying(s));
    assert.equal(wrong.rest[0], now + PAUSE_MS);
    assert.equal(claim(wrong, 0, good, now + PAUSE_MS - 1), wrong, 'the pause after a wrong three is the same as with others');
    for (; !isOver(s); now += 9000) {
      const n = s.score[0];
      s = claim(s, 0, findTrio(lying(s)), now);
      assert.deepEqual([s.score[0], s.open.length], [n + 1, 0]);
    }
    assert.deepEqual([s.deck.length, findTrio(lying(s)), s.score[0] * 3 + lying(s).length, s.winner], [0, null, CARDS, 0]);
    assert.equal(s.last.when - view(s, 0).began, 4000 + 9000 * (s.score[0] - 1));
  }
});

test('nobody is told the deck, and the guest not what the host has clicked', () => {
  const { s, a } = two(), host = claim(s, 0, a, T0);
  const mine = view(host, 0), theirs = view(host, 1);
  assert.equal(mine.deck, 69);
  assert.deepEqual(mine.open, { cards: a, doubt: null });
  assert.equal(theirs.open, null);
  assert.equal(mine.until, T0 + WAIT_MS);
  assert.equal(theirs.asked, host.asked.id);
  assert.equal(mine.asked, null);
  for (const v of [mine, theirs]) assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.deck.slice(0, 5)).slice(1, -1)));
  const same = (v) => JSON.stringify({ ...v, asked: null, until: null });
  assert.equal(same(theirs), same(view(s, 1)), 'only that there is a question, and how long it waits');
  assert.equal(view(answer(host, T0 + 30), 1).asked, host.asked.id + 1, 'every trio asks again');
});

test('the definition fits the shell', () => {
  assert.equal(lanterns.id, 'lanterns');
  assert.equal(lanterns.predict, false);
  assert.equal(typeof lanterns.guide, 'function');
  assert.equal(lanterns.options?.length ?? 0, 0);
  assert.equal(typeof lanterns.logic.away, 'function');
});

// ---------------------------------------------------------------- whole games over a connection

/**
 * Two to four bots who look for trios at about the same moment, a connection with delay, and the real rules in between. Seat 0 is the host.
 * `lag`: how long a message takes, the same for all or one number for every guest. Returns every click with the time at which it was really made.
 */
function match({ seed, seats = 2, lag, jitter = 0, skew = 0, sloppy = .15 }) {
  const rng = createRng(`match:${seed}`), clicks = [], takes = [], queue = [], guests = Array.from({ length: seats - 1 }, (_, k) => k + 1), long = (seat) => (Array.isArray(lag) ? lag[seat - 1] : lag);
  let state = setup({ seed, startingSeat: 0, ...(seats > 2 && { seats }) }), now = T0, order = 0;
  const views = Array(seats).fill(null), shown = Array(seats).fill(null), held = Array(seats).fill(null), rests = Array(seats).fill(0), answered = Array(seats).fill(0), last = {};
  const at = (time, fn) => { queue.push({ time, order: order++, fn }); };
  const travel = (seat, up, fn) => { const way = `${seat} ${up}`; last[way] = Math.max(last[way] ?? 0, now + long(seat) + rng.next() * jitter); at(last[way], fn); }; // in order

  function apply(seat, action) {
    const before = state, next = reduce(freeze(before), action, { seat, now });
    if (next === before) return;
    state = next;
    assert.deepEqual([...lying(state), ...state.deck].length + 3 * state.score.reduce((a, b) => a + b), CARDS, 'no card is lost');
    if (state.last.n !== before.last.n && state.last.type === 'take') takes.push({ ...state.last, now, before });
    get(0, view(state, 0));
    for (const guest of guests) { const sent = view(state, guest); travel(guest, false, () => get(guest, sent)); }
    const { until } = view(state, 0);
    if (until !== null) at(until, () => apply(0, { type: 'settle' }));
  }
  const say = (seat, action) => { if (seat) travel(seat, true, () => apply(seat, action)); else apply(0, action); };
  /** A page gets the table. It answers by itself. */
  function get(seat, v) {
    views[seat] = v;
    if (v.asked && v.asked !== answered[seat]) { answered[seat] = v.asked; if (seat) say(seat, { type: 'seen', id: v.asked }); else at(now, () => apply(0, { type: 'seen', id: v.asked })); }
    look(seat, v);
  }
  /** Somebody sees a new table and will click a while after the last card is up. */
  function look(seat, v) {
    if (v.phase !== 'play' || shown[seat] === v.table) return;
    const { table } = v;
    shown[seat] = table;
    const from = Math.max(now, rests[seat], ...v.up);
    at(from + 300 + rng.next() * 500, () => {
      if (shown[seat] !== table) return; // it has changed meanwhile
      if (held[seat]?.every((c) => views[seat].table.includes(c))) { shown[seat] = null; return; } // a page takes one trio at a time
      const cards = lying(v), wrong = rng.next() < sloppy && wrongThree(rng.shuffle(cards));
      const three = wrong || rng.pick(allTrios(cards));
      if (!three) return;
      held[seat] = wrong ? null : three;
      if (wrong) rests[seat] = now + PAUSE_MS;
      clicks.push({ seat, cards: three, time: now, good: !wrong, id: clicks.length });
      say(seat, { type: 'claim', cards: three, at: seat ? now + skew : now });
      shown[seat] = null; // looks again as soon as anything changes
    });
  }

  at(T0, () => apply(0, { type: 'ready' }));
  at(T0 + 100, () => guests.forEach((seat) => say(seat, { type: 'ready' })));
  let steps = 0;
  while (queue.length && steps++ < 60_000) {
    queue.sort((a, b) => a.time - b.time || a.order - b.order);
    const next = queue.shift();
    now = Math.max(now, next.time);
    next.fn();
    if (!queue.length && state.phase === 'play') { shown.fill(null); views[0] = view(state, 0); views.forEach((v, seat) => v && look(seat, v)); } // nobody has anything planned
  }
  assert.equal(state.phase, 'over', `game ${seed} ends`);
  return { state, clicks, takes, views };
}

/** Clicks that were overtaken: made earlier than the one that got the card, with all three cards still there at that moment. */
function robbed({ clicks, takes }, margin) {
  const taken = new Map(); // card -> when its winner clicked
  for (const t of takes) for (const c of t.cards) taken.set(c, t.at);
  const lost = clicks.filter((c) => c.good && !takes.some((t) => t.seat === c.seat && t.cards.every((x) => c.cards.includes(x))));
  return lost.filter((c) => c.cards.every((x) => !taken.has(x) || taken.get(x) > c.time + margin));
}

test('five hundred complete games by random bots', () => {
  let photo = 0, games = 0;
  for (const [seats, most] of [[2, 300], [3, 100], [4, 100]]) for (let i = 0; i < most; i++) {
    const lag = [0, 20, 75, 150, 200, 300][i % 6], g = match({ seed: `bots${i}`, seats, lag, jitter: i % 2 ? 40 : 0 });
    const { state, takes, views } = g, best = state.score.flatMap((n, seat) => (n === Math.max(...state.score) ? [seat] : []));
    games++;
    assert.equal(state.deck.length, 0);
    assert.equal(findTrio(lying(state)), null);
    assert.equal(state.score.reduce((a, b) => a + b), takes.length);
    assert.deepEqual(state.taken, takes.map((t) => t.seat), 'one after the other');
    assert.equal(state.winner, best.length > 1 ? null : best[0]);
    assert.ok(state.table.length <= PLACES);
    for (const t of takes) assert.ok(isTrio(t.cards));
    assert.equal(new Set(takes.flatMap((t) => t.cards)).size, 3 * takes.length, 'no card twice');
    for (const v of views) assert.deepEqual([v.phase, v.score], ['over', state.score], 'everybody has seen the end');
    photo += takes.filter((t) => t.lead !== null).length;
  }
  assert.equal(games, 500);
  assert.ok(photo > 700, `more than one wanted the same card ${photo} times`);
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

test('three and four, each with a way of their own: the earlier click always wins, and nobody has an advantage', () => {
  for (const [seats, lag] of [[3, [20, 290]], [3, [300, 60]], [4, [5, 5, 5]], [4, [10, 120, 300]], [4, [300, 300, 1]]]) {
    const wins = Array(seats).fill(0);
    for (let i = 0; i < 24; i++) {
      const g = match({ seed: `many${i}`, seats, lag, sloppy: 0 });
      assert.deepEqual(robbed(g, .001), [], `delays ${lag}, game ${i}`);
      g.state.score.forEach((s, k) => { wins[k] += s; });
    }
    const all = wins.reduce((a, b) => a + b);
    for (const n of wins) assert.ok(Math.abs(n / all - 1 / seats) < .07, `delays ${lag}: ${wins}`);
  }
});

test('a clock that is off by as much as a message varies decides nothing else', () => {
  for (const skew of [-15, 15]) for (let i = 0; i < 30; i++) {
    for (const seats of [2, 4]) assert.deepEqual(robbed(match({ seed: `skew${i}`, seats, lag: 80, jitter: 30, skew, sloppy: 0 }), 15.001), []);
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
function sane(v, seats = 2) {
  const card = (c) => Number.isInteger(c) && c >= 0 && c < CARDS, three = (w) => w.length === 3 && w.every(card) && new Set(w).size === 3, cards = lying(v), seat = (s) => Number.isInteger(s) && s >= 0 && s < seats;
  assert.deepEqual(Object.keys(v).sort(), ['asked', 'away', 'began', 'deck', 'last', 'missing', 'open', 'phase', 'ready', 'rest', 'score', 'table', 'taken', 'until', 'up', 'winner', 'won']);
  assert.ok(['ready', 'play', 'over'].includes(v.phase) && typeof v.ready === 'boolean');
  assert.ok(v.table.length >= TABLE && v.table.length <= PLACES && v.table.length % 3 === 0);
  assert.ok(cards.every(card) && new Set(cards).size === cards.length, 'no card twice');
  assert.ok(v.up.length === v.table.length && v.up.every(Number.isFinite));
  assert.ok(Number.isInteger(v.deck) && v.deck >= 0 && v.deck <= CARDS);
  assert.ok(v.score.length === seats && v.score.every((n) => Number.isInteger(n) && n >= 0 && n <= 27));
  assert.ok(v.won.length === seats && v.won.every((w) => w === null || three(w)));
  assert.ok(v.rest.length === seats && v.rest.every(Number.isFinite));
  assert.ok(v.away.length === seats && v.away.every((x) => typeof x === 'boolean'));
  assert.ok(v.missing.length <= seats && v.missing.every(seat) && v.taken.length <= 27 && v.taken.every(seat));
  assert.ok([v.until, v.began].every((t) => t === null || Number.isFinite(t)));
  assert.ok(v.open === null || ((v.open.doubt === null || Number.isFinite(v.open.doubt)) && (v.open.cards.length === 0 || three(v.open.cards))));
  assert.ok((v.asked === null || Number.isInteger(v.asked)) && (v.winner === null || seat(v.winner)));
  assert.ok(Number.isInteger(v.last.n) && ['setup', 'take', 'miss'].includes(v.last.type) && seat(v.last.seat) && Number.isInteger(v.last.more) && Number.isFinite(v.last.when));
  if (v.last.type === 'take') assert.ok(three(v.last.cards) && v.last.places.length === 3 && new Set(v.last.places).size === 3 && v.last.places.every((p) => Number.isInteger(p) && p >= 0 && p < PLACES) && Number.isFinite(v.last.at) && (v.last.second === null || seat(v.last.second)) && (v.last.lead === null || (v.last.lead >= 0 && v.last.lead <= 1e4)));
}

test('an honest table passes the check as it is, through whole games', () => {
  for (const seats of [1, 2, 3, 4]) for (let seed = 0; seed < 8; seed++) {
    let s = fresh(`vet${seed}`, seats), now = T0;
    const look = () => { for (const seat of s.score.keys()) { const v = view(s, seat), clean = seats === 2 ? vetted(v) : vetted(v, seats); sane(clean, seats); assert.deepEqual(clean, { ...v, last: { more: 0, when: 0, ...v.last } }); } };
    look();
    for (const seat of s.score.keys()) { s = act(s, seat, { type: 'ready' }, now); look(); }
    for (let k = 0; !isOver(s); k++) {
      now += 5000;
      s = claim(s, k % seats, k % 7 === 3 ? wrongThree(lying(s)) : findTrio(lying(s)), now); look();
      for (let seat = 1; seat < seats; seat++) { s = answer(s, now + 80, seat); look(); }
      if (k === 9 && seats > 2) { s = away(s, 1, true, { now }); look(); }
    }
    assert.ok(s.taken.length > 20);
  }
});

test('whatever else a host sends becomes a table that can be shown', () => {
  const rng = createRng('vet'), EVIL = '"><img src=x onerror=alert(1)>';
  const junk = [EVIL, null, true, -1, .5, 1e9, 1e300, NaN, Infinity, '3', '__proto__', [], {}, [EVIL], [[1]], { valueOf: () => 3 }, { length: 1e9 }, Array(5000).fill(7), Array(40).fill(EVIL)];
  const good = [1, 2, 3, 4].flatMap((seats) => {
    const start = play({ seed: 3, seats }), open = claim(start, 0, findTrio(lying(start)), T0), taken = start.score.reduce((s, _, seat) => (seat ? answer(s, T0 + 90, seat) : s), open);
    assert.equal(taken.last.type, 'take');
    return [view(open, 0), view(open, seats - 1), view(taken, seats - 1)].map((v) => [v, seats]);
  });
  const spoil = (v, odds) => (rng.next() < odds ? rng.pick(junk) : Array.isArray(v) ? v.map((x) => spoil(x, odds)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, odds)])) : v);
  for (const v of junk) for (const seats of [1, 2, 3, 4]) sane(vetted(v, seats), seats);
  sane(vetted(undefined));
  for (let k = 0; k < 9000; k++) { const [v, seats] = rng.pick(good); sane(vetted(spoil(v, [.02, .1, .4][k % 3]), seats), seats); }
});
