import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  BLOOM_PRIZE, BONUSES, HAND_LIMIT, JELLY, LOG_LIMIT, METALS, PRECIOUS, PRICES, SUPPLY,
  canGather, canSell, canSwap, canTake, isOver, reduce, setup, view, worth,
} from '../../js/games/metals/logic.js';
import { vet } from '../../js/games/metals/view.js';
import metals from '../../js/games/metals/index.js';

// ---------------------------------------------------------------- helpers

const CARDS = [...METALS, JELLY];
const start = (seed = 1, match = 'three', startingSeat = 0) => setup({ seed: String(seed), options: { match }, startingSeat });
const act = (state, action, seat = state.turn) => reduce(state, { n: state.last.n, ...action }, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const sum = (list) => list.reduce((a, b) => a + b, 0);
const count = (list, card) => list.filter((c) => c === card).length;

const CODE = { Cu: 'copper', Co: 'cobalt', Ti: 'titanium', Ag: 'silver', Au: 'gold', Ir: 'iridium', J: JELLY, _: null };
const cards = (codes) => codes.split(' ').filter(Boolean).map((c) => CODE[c]);
const none = () => Object.fromEntries(METALS.map((m) => [m, []]));

/** A position from short codes: table({ market: 'Cu J Au Ag Ir', hands: ['Cu Cu', 'Ti'], jellies: [2, 0], deck: 'Co Co' }) */
function table({ market = 'Cu Co Ti Ag Au', hands = ['', ''], deck = 'Cu Cu Cu Cu Cu Cu', prices = {}, coins = [{}, {}], ...rest } = {}) {
  return freeze({
    ...start(), turn: 0, jellies: [0, 0], ...rest,
    market: cards(market), hands: hands.map(cards), deck: cards(deck),
    prices: { ...PRICES, ...prices }, coins: coins.map((c) => ({ ...none(), ...c })),
  });
}

/** One legal action at random. Exchanges are tried rather than listed, which keeps thousands of games quick. */
function anyMove(s, rng, sellOften = false) {
  if (s.tally) return { type: 'next' };
  const seat = s.turn, hand = s.hands[seat], own = { market: s.market, hand, jellies: s.jellies[seat] };
  const sales = METALS.flatMap((metal) => [1, 2, 3, 4, 5, 6, 7].filter((n) => canSell(own, metal, n)).map((n) => ({ type: 'sell', metal, count: n })));
  if (sellOften && sales.length && rng.int(2)) return rng.pick(sales);
  if (rng.int(2)) for (let i = 0; i < 6; i++) {
    const slots = rng.shuffle([0, 1, 2, 3, 4]).slice(0, 2 + rng.int(4));
    const give = rng.shuffle([...hand, ...Array(own.jellies).fill(JELLY)]).slice(0, slots.length);
    if (canSwap(own, slots, give)) return { type: 'swap', slots, give };
  }
  const plain = [...[0, 1, 2, 3, 4].filter((slot) => canTake(own, slot)).map((slot) => ({ type: 'take', slot })), ...(canGather(own) ? [{ type: 'gather' }] : []), ...sales];
  assert.ok(plain.length, 'there is always a move');
  return rng.pick(plain);
}

/** Every legal action of the player to move. */
function moves(s) {
  if (s.tally) return s.over ? [] : [{ type: 'next' }];
  const seat = s.turn, hand = s.hands[seat], own = { market: s.market, hand, jellies: s.jellies[seat] }, out = [];
  s.market.forEach((_, slot) => { if (canTake(own, slot)) out.push({ type: 'take', slot }); });
  if (canGather(own)) out.push({ type: 'gather' });
  for (const metal of METALS) for (let n = 1; n <= count(hand, metal); n++) if (canSell(own, metal, n)) out.push({ type: 'sell', metal, count: n });
  const goods = s.market.flatMap((c, i) => (METALS.includes(c) ? [i] : []));
  for (let mask = 1; mask < 1 << goods.length; mask++) {
    const slots = goods.filter((_, i) => mask & (1 << i));
    if (slots.length < 2) continue;
    const seen = new Set();
    const pick = (from, give) => {
      if (give.length === slots.length) {
        const key = give.join();
        if (!seen.has(key) && canSwap(own, slots, give)) { seen.add(key); out.push({ type: 'swap', slots, give }); }
        return;
      }
      CARDS.slice(from).forEach((card, i) => { if (count(give, card) < (card === JELLY ? own.jellies : count(hand, card))) pick(from + i, [...give, card]); });
    };
    pick(0, []);
  }
  return out;
}

/** Cards, chips and bonuses are only ever moved around. */
function invariants(s) {
  for (const metal of METALS) {
    const sold = sum([0, 1].map((k) => s.coins[k][metal].length));
    const live = count(s.market, metal) + count(s.deck, metal) + sum(s.hands.map((h) => count(h, metal)));
    assert.ok(live <= SUPPLY[metal] && live + sold <= SUPPLY[metal], `${metal}: ${live} cards and ${sold} chips`);
    assert.deepEqual([...s.coins[0][metal], ...s.coins[1][metal], ...s.prices[metal]].sort(), [...PRICES[metal]].sort(), `${metal} chips are conserved`);
    assert.deepEqual(s.prices[metal], [...PRICES[metal]].slice(PRICES[metal].length - s.prices[metal].length), 'the best prices go first');
  }
  assert.equal(count(s.market, JELLY) + count(s.deck, JELLY) + sum(s.jellies), SUPPLY[JELLY], 'jellyfish never leave the game');
  for (const size of [3, 4, 5]) assert.deepEqual([...s.bonuses[size], ...s.extras.flat().filter((b) => b.size === size).map((b) => b.value)].sort(), [...BONUSES[size]].sort(), 'bonuses are conserved');
  for (const hand of s.hands) {
    assert.ok(hand.length <= HAND_LIMIT);
    assert.ok(hand.every((c) => METALS.includes(c)), 'no jellyfish in a hand');
    assert.deepEqual(hand, METALS.flatMap((m) => hand.filter((c) => c === m)), 'hands stay sorted');
  }
  assert.equal(s.market.length, 5);
  assert.ok(s.jellies.every((d) => d >= 0));
  if (!s.tally) assert.ok(s.market.every((c) => CARDS.includes(c)), 'five cards while a round runs');
  const out = METALS.filter((m) => !s.prices[m].length).length;
  assert.equal(!!s.tally, out >= 3 || s.market.includes(null), 'a round is over exactly when it should be');
  assert.equal(isOver(s), !!s.tally && (s.best === 1 || Math.max(...s.wins) === 2));
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain JSON');
}

// ---------------------------------------------------------------- setup

test('deal: 55 cards, three jellyfish and two more in the market, five each with the jellyfish set aside', () => {
  assert.equal(sum(Object.values(SUPPLY)), 55);
  assert.deepEqual(SUPPLY, { copper: 10, cobalt: 8, titanium: 8, silver: 6, gold: 6, iridium: 6, jelly: 11 });
  for (let seed = 0; seed < 200; seed++) {
    const s = start(seed);
    assert.deepEqual(s.market.slice(0, 3), [JELLY, JELLY, JELLY]);
    assert.equal(s.market.length, 5);
    assert.equal(s.deck.length, 55 - 3 - 10 - 2);
    for (const k of [0, 1]) assert.equal(s.hands[k].length + s.jellies[k], 5);
    for (const card of CARDS) assert.equal(count([...s.market, ...s.deck, ...s.hands.flat()], card) + (card === JELLY ? sum(s.jellies) : 0), SUPPLY[card]);
    invariants(s);
  }
});

test('chips: 38 for metals and 18 bonuses, with the right values', () => {
  assert.equal(sum(METALS.map((m) => PRICES[m].length)), 38);
  assert.equal(sum([3, 4, 5].map((n) => BONUSES[n].length)), 18);
  assert.deepEqual(METALS.map((m) => sum(PRICES[m])), [15, 17, 17, 25, 27, 29]);
  for (const m of METALS) assert.deepEqual(PRICES[m], [...PRICES[m]].sort((a, b) => b - a));
  assert.deepEqual([3, 4, 5].map((n) => [Math.min(...BONUSES[n]), Math.max(...BONUSES[n])]), [[1, 3], [4, 6], [8, 10]]);
});

test('setup: deterministic by seed, startingSeat begins, odd options are tolerated', () => {
  assert.deepEqual(start('a'), start('a'));
  assert.notDeepEqual(start('a').deck, start('b').deck);
  assert.equal(start(1, 'three', 1).turn, 1);
  assert.equal(start(1, 'three', 0).turn, 0);
  assert.deepEqual([start(1, 'one').best, start(1, 'three').best, start(1, '__proto__').best, setup({ seed: 'x' }).best], [1, 3, 3, 3]);
  assert.equal(setup({ seed: 'x' }).turn, 0);
  assert.deepEqual(start(3, 'three', 0).hands, start(3, 'three', 1).hands.toReversed(), 'the first card always goes to whoever begins');
});

test('bonus piles are shuffled', () => {
  const seen = new Set();
  for (let i = 0; i < 40; i++) { const s = start(i); seen.add(s.bonuses[3].join() + s.bonuses[4].join() + s.bonuses[5].join()); }
  assert.ok(seen.size > 35);
});

// ---------------------------------------------------------------- taking

test('take: one metal, replaced from the top of the deck, and the turn passes', () => {
  const s = table({ market: 'Cu J Au Ag Ir', hands: ['Ti', 'Co'], deck: 'Co Ir' });
  const a = act(s, { type: 'take', slot: 2 });
  assert.deepEqual(a.hands, [cards('Ti Au'), cards('Co')]);
  assert.deepEqual(a.market, cards('Cu J Co Ag Ir'));
  assert.deepEqual(a.deck, cards('Ir'));
  assert.equal(a.turn, 1);
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'take', slot: 2, metal: 'gold' });
});

test('take: not a jellyfish, not with seven in hand, not out of range', () => {
  const s = table({ market: 'Cu J Au Ag Ir', hands: ['Ti', ''] });
  for (const slot of [1, -1, 5, 1.5, '0', null, undefined, NaN, [0], {}]) assert.equal(act(s, { type: 'take', slot }), s, String(slot));
  const full = table({ hands: ['Ti Ti Ti Ti Ti Ti Ti', ''], jellies: [4, 0] });
  assert.equal(act(full, { type: 'take', slot: 0 }), full);
  const six = table({ hands: ['Ti Ti Ti Ti Ti Ti', ''], jellies: [9, 0] });
  assert.equal(act(six, { type: 'take', slot: 0 }).hands[0].length, 7, 'jellyfish do not count');
});

test('gather: all jellyfish at once, even with a full hand', () => {
  const s = table({ market: 'J Cu J Ag J', hands: ['Ti Ti Ti Ti Ti Ti Ti', ''], jellies: [1, 0], deck: 'Co Ir Au J' });
  const a = act(s, { type: 'gather' });
  assert.deepEqual(a.jellies, [4, 0]);
  assert.deepEqual(a.market, cards('Co Cu Ir Ag Au'));
  assert.deepEqual(a.hands[0].length, 7);
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'gather', slots: [0, 2, 4], count: 3 });
  const dry = table({ market: 'Cu Co Ti Ag Au' });
  assert.equal(act(dry, { type: 'gather' }), dry);
});

// ---------------------------------------------------------------- exchanging

test('swap: metals, jellyfish or both, each into the place it was given for', () => {
  const s = table({ market: 'Au J Ag Ir Cu', hands: ['Cu Cu Ti', ''], jellies: [2, 3] });
  const a = act(s, { type: 'swap', slots: [3, 0, 2], give: cards('J Ti Cu') });
  assert.deepEqual(a.hands[0], cards('Cu Ag Au Ir'));
  assert.deepEqual(a.market, cards('Ti J Cu J Cu'));
  assert.deepEqual(a.jellies, [1, 3]);
  assert.deepEqual(a.deck, s.deck, 'nothing comes from the deck');
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'swap', slots: [3, 0, 2], took: cards('Ir Au Ag'), gave: cards('J Ti Cu') });
  assert.equal(a.turn, 1);
});

test('swap: refuses one for one, uneven sides, the same metal both ways, jellyfish from the market and cards not held', () => {
  const s = table({ market: 'Au J Ag Ir Cu', hands: ['Cu Cu Ti Ti', ''], jellies: [2, 3] });
  const bad = {
    'one for one': [[0], 'Ti'], 'more taken': [[0, 2], 'Ti'], 'more given': [[0, 2], 'Ti Ti J'], nothing: [[], ''],
    'same metal both ways': [[0, 4], 'Cu Ti'], 'a jellyfish from the market': [[0, 1], 'Ti Ti'], 'the same place twice': [[0, 0], 'Ti Ti'],
    'cards not held': [[0, 2], 'Co Co'], 'more than held': [[0, 2, 3], 'Ti Ti Ti'], 'more jellyfish than owned': [[0, 2, 3], 'J J J'], 'out of range': [[0, 7], 'Ti Ti'],
  };
  for (const [name, [slots, give]] of Object.entries(bad)) assert.equal(act(s, { type: 'swap', slots, give: cards(give) }), s, name);
  for (const slots of [null, 'ab', { length: 2 }, ['0', '2'], [0, null], [0, 2.5]]) assert.equal(act(s, { type: 'swap', slots, give: cards('Ti Ti') }), s);
  for (const give of [null, 'ab', { length: 2 }, ['Ti', 'Ti'], [null, null], [{}, []], ['__proto__', 'titanium']]) assert.equal(act(s, { type: 'swap', slots: [0, 2], give }), s);
});

test('swap: at most seven cards afterwards, because jellyfish turn into cards', () => {
  const s = table({ market: 'Au Au Ag Ir Ir', hands: ['Cu Cu Co Ti Ti Ti', ''], jellies: [3, 0] });
  assert.equal(act(s, { type: 'swap', slots: [0, 1], give: cards('J J') }), s, 'eight');
  assert.equal(act(s, { type: 'swap', slots: [0, 1], give: cards('J Cu') }).hands[0].length, 7);
  assert.equal(act(s, { type: 'swap', slots: [0, 1, 2, 3, 4], give: cards('Cu Cu Ti Ti Co') }).hands[0].length, 6);
  const full = table({ market: 'Au Au Ag Ir Ir', hands: ['Cu Cu Co Co Ti Ti Ti', ''], jellies: [3, 0] });
  assert.equal(act(full, { type: 'swap', slots: [0, 1], give: cards('J Cu') }), full);
  assert.equal(act(full, { type: 'swap', slots: [0, 1], give: cards('Co Cu') }).hands[0].length, 7);
});

// ---------------------------------------------------------------- selling

test('sell: best prices first, any number of a common metal', () => {
  const s = table({ hands: ['Cu Cu Cu Ti', ''] });
  const a = act(s, { type: 'sell', metal: 'copper', count: 2 });
  assert.deepEqual(a.hands[0], cards('Cu Ti'));
  assert.deepEqual(a.coins[0].copper, [4, 3]);
  assert.deepEqual(a.prices.copper, [2, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(a.extras, [[], []]);
  assert.deepEqual(a.market, s.market); assert.deepEqual(a.deck, s.deck);
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'sell', metal: 'copper', count: 2, coins: [4, 3], bonus: null });
  assert.equal(act(s, { type: 'sell', metal: 'titanium', count: 1 }).coins[0].titanium[0], 5);
});

test('sell: silver, gold and iridium need two, even when one price is left', () => {
  assert.deepEqual(PRECIOUS, ['silver', 'gold', 'iridium']);
  for (const metal of PRECIOUS) {
    const code = Object.keys(CODE).find((k) => CODE[k] === metal);
    const one = table({ hands: [code, ''] });
    assert.equal(act(one, { type: 'sell', metal, count: 1 }), one);
    const last = table({ hands: [`${code} ${code}`, ''], prices: { [metal]: [5] } });
    assert.equal(act(last, { type: 'sell', metal, count: 1 }), last);
    assert.deepEqual(act(last, { type: 'sell', metal, count: 2 }).coins[0][metal], [5]);
  }
});

test('sell: not what I do not hold, and only sane numbers', () => {
  const s = table({ hands: ['Cu Cu', 'Ti Ti'] });
  for (const [metal, n] of [['copper', 3], ['copper', 0], ['copper', -1], ['copper', 1.5], ['copper', '2'], ['copper', null], ['copper', Infinity], ['titanium', 1], ['jelly', 1], ['__proto__', 1], [null, 1], [{}, 1]])
    assert.equal(act(s, { type: 'sell', metal, count: n }), s, `${metal} ${n}`);
  const afloat = table({ hands: ['Cu', ''], jellies: [4, 0] });
  assert.equal(act(afloat, { type: 'sell', metal: JELLY, count: 2 }), afloat, 'jellyfish cannot be sold');
});

test('sell: 3, 4 and 5 or more cards earn the next bonus of that size', () => {
  const s = table({ hands: ['Cu Cu Cu Cu Cu Cu Cu', ''] });
  for (const [n, size] of [[1, 0], [2, 0], [3, 3], [4, 4], [5, 5], [6, 5], [7, 5]]) {
    const a = act(s, { type: 'sell', metal: 'copper', count: n });
    assert.deepEqual(a.extras[0], size ? [{ size, value: s.bonuses[size][0] }] : []);
    if (size) assert.deepEqual(a.bonuses[size], s.bonuses[size].slice(1));
    assert.equal(sum([3, 4, 5].map((k) => a.bonuses[k].length)), size ? 17 : 18);
  }
});

test('sell: the bonus counts cards, not chips, and an empty bonus pile pays nothing', () => {
  const short = act(table({ hands: ['Cu Cu Cu Cu', ''], prices: { copper: [1] } }), { type: 'sell', metal: 'copper', count: 4 });
  assert.deepEqual(short.coins[0].copper, [1]);
  assert.equal(short.extras[0][0].size, 4);
  const gone = act(table({ hands: ['Cu Cu Cu', ''], prices: { copper: [] } }), { type: 'sell', metal: 'copper', count: 3 });
  assert.deepEqual(gone.coins[0].copper, []);
  assert.equal(gone.extras[0][0].size, 3, 'a metal without a price can still be sold for the bonus');
  const dry = act(table({ hands: ['Cu Cu Cu', ''], bonuses: { 3: [], 4: [4], 5: [8] } }), { type: 'sell', metal: 'copper', count: 3 });
  assert.deepEqual(dry.extras, [[], []]);
  assert.equal(dry.last.bonus, null);
});

// ---------------------------------------------------------------- the end of a round

test('the round ends at once when three prices are gone, not at two', () => {
  const two = act(table({ hands: ['Cu', 'Ti'], prices: { silver: [], copper: [1] } }), { type: 'sell', metal: 'copper', count: 1 });
  assert.equal(two.tally, null);
  const three = act(table({ hands: ['Cu', 'Ti'], prices: { silver: [], gold: [], copper: [1] } }), { type: 'sell', metal: 'copper', count: 1 });
  assert.equal(three.tally.reason, 'prices');
  assert.equal(three.tally.winner, 0);
  assert.equal(three.last.type, 'sell');
});

test('the round ends when the deck cannot fill the market, and what is left is still laid out', () => {
  const s = table({ market: 'J Cu J Ag J', deck: 'Co Ir', jellies: [0, 1] });
  const a = act(s, { type: 'gather' });
  assert.equal(a.tally.reason, 'deck');
  assert.deepEqual(a.market, cards('Co Cu Ir Ag _'));
  const exact = act(table({ market: 'J Cu J Ag J', deck: 'Co Ir Au' }), { type: 'gather' });
  assert.equal(exact.tally, null, 'an empty deck alone does not end it');
  assert.equal(exact.deck.length, 0);
  const swapped = act({ ...exact, hands: [[], cards('Ti Ti')] }, { type: 'swap', slots: [0, 1], give: cards('Ti Ti') });
  assert.equal(swapped.tally, null, 'an exchange needs no deck');
  assert.equal(act(exact, { type: 'take', slot: 0 }).tally.reason, 'deck');
});

/** Seat 0 sells its last copper and that ends the round. */
const finish = (extra) => act(table({ hands: ['Cu', ''], prices: { silver: [], gold: [], copper: [1] }, ...extra }), { type: 'sell', metal: 'copper', count: 1 });

test('tally: chips, bonuses and 5 for more jellyfish; the same number pays nobody', () => {
  const s = finish({ coins: [{ gold: [6, 6] }, { iridium: [7] }], extras: [[{ size: 3, value: 2 }], [{ size: 5, value: 9 }]], jellies: [2, 4] });
  assert.deepEqual(s.tally, { reason: 'prices', bloom: 1, totals: [15, 21], winner: 1, by: 'credits' });
  assert.deepEqual(s.wins, [0, 1]);
  assert.equal(BLOOM_PRIZE, 5);
  const even = finish({ coins: [{ gold: [6, 6] }, { iridium: [7] }], jellies: [4, 4] });
  assert.deepEqual([even.tally.bloom, even.tally.totals], [null, [13, 7]]);
  assert.equal(finish({ jellies: [1, 0] }).tally.bloom, 0);
});

test('tie-breaks: more bonuses, then more chips, then nobody', () => {
  const bonuses = finish({ coins: [{ gold: [6] }, { gold: [5], copper: [1] }], extras: [[], [{ size: 3, value: 1 }]] });
  assert.deepEqual(bonuses.tally.totals, [7, 7]);
  assert.deepEqual([bonuses.tally.winner, bonuses.tally.by], [1, 'bonuses']);
  const against = finish({ coins: [{ gold: [6], cobalt: [1, 1] }, { iridium: [7] }], extras: [[], [{ size: 3, value: 2 }]] });
  assert.deepEqual([against.tally.totals, against.tally.winner, against.tally.by], [[9, 9], 1, 'bonuses'], 'more chips do not help against more bonuses');
  const chips = finish({ coins: [{ copper: [4, 2] }, { iridium: [7] }] });
  assert.deepEqual([chips.tally.totals, chips.tally.winner, chips.tally.by], [[7, 7], 0, 'chips']);
  const both = finish({ coins: [{ gold: [6] }, { gold: [6], copper: [1] }] });
  assert.deepEqual([both.tally.totals, both.tally.winner, both.tally.by, both.wins], [[7, 7], null, null, [0, 0]]);
  const bloom = finish({ coins: [{}, { gold: [6] }], jellies: [3, 2] });
  assert.deepEqual([bloom.tally.totals, bloom.tally.by], [[6, 6], null], 'the 5 for jellyfish count as credits, not as a chip');
});

test('no move is possible between rounds, and either player starts the next one', () => {
  const s = finish({ hands: ['Cu', 'Ti Ti'], jellies: [0, 1] });
  assert.equal(isOver(s), false);
  for (const seat of [0, 1]) for (const a of [{ type: 'take', slot: 0 }, { type: 'gather' }, { type: 'sell', metal: 'titanium', count: 1 }]) assert.equal(act(s, a, seat), s);
  for (const seat of [0, 1]) {
    const next = act(s, { type: 'next' }, seat);
    assert.equal(next.round, 2);
    assert.equal(next.tally, null);
    assert.deepEqual(next.wins, s.wins);
    assert.deepEqual(next.last, { n: s.last.n + 1, type: 'deal', seat: next.starter, round: 2 });
    assert.equal(act(next, { type: 'next' }), next, 'not in the middle of a round');
    assert.equal(reduce(next, { type: 'next', n: s.last.n }, { seat: 1 - seat, now: 0 }), next, 'when both press, one round begins');
  }
});

test('the loser starts the next round; after a round nobody won, the other player does', () => {
  for (const [coins, first] of [[[{ gold: [6] }, {}], 1], [[{}, { gold: [6, 6] }], 0]]) assert.equal(act(finish({ coins }), { type: 'next' }).turn, first);
  const drawn = finish({ coins: [{ gold: [6] }, { gold: [6], copper: [1] }] });
  assert.equal(act({ ...drawn, starter: 0 }, { type: 'next' }).turn, 1);
  assert.equal(act({ ...drawn, starter: 1 }, { type: 'next' }).turn, 0);
});

test('every round is a new deal', () => {
  const s = act(finish({}), { type: 'next' });
  assert.notDeepEqual(s.deck, start().deck);
  assert.deepEqual(s.prices, PRICES);
  assert.deepEqual([s.coins, s.extras], [[none(), none()], [[], []]]);
  invariants(s);
});

test('match: two rounds of three, or a single one', () => {
  const win = { coins: [{ gold: [6] }, {}] };
  const first = finish({ ...win, wins: [0, 1] });
  assert.deepEqual([first.wins, first.over], [[1, 1], null]);
  const second = finish({ ...win, wins: [1, 1] });
  assert.deepEqual([second.wins, second.over], [[2, 1], { winner: 0 }]);
  assert.equal(act(second, { type: 'next' }), second, 'the match is over');
  const single = finish({ ...win, best: 1 });
  assert.deepEqual([single.over, isOver(single)], [{ winner: 0 }, true]);
  const drawn = finish({ coins: [{ gold: [6] }, { gold: [6], copper: [1] }], best: 1 });
  assert.deepEqual(drawn.over, { winner: null });
});

// ---------------------------------------------------------------- robustness

test('wrong seat, stale number and junk change nothing', () => {
  const s = freeze(start(4)), { n } = s.last;
  const ok = { type: 'gather', n };
  assert.notEqual(reduce(s, ok, { seat: 0, now: 0 }), s);
  for (const seat of [1, 2, -1, '0', null, undefined, NaN]) assert.equal(reduce(s, ok, { seat, now: 0 }), s, `seat ${seat}`);
  for (const stale of [n - 1, n + 1, String(n), null, undefined, NaN]) assert.equal(reduce(s, { ...ok, n: stale }, { seat: 0, now: 0 }), s, `n ${stale}`);
  for (const junk of [null, undefined, 0, '', 'take', [], {}, { n }, { n, type: null }, { n, type: '__proto__' }, { n, type: 'constructor' }, { n, type: ['take'] }, { n, type: 'take' }, { n, type: 'swap' }, { n, type: 'sell' }, { n, type: 'next' }])
    assert.equal(reduce(s, junk, { seat: 0, now: 0 }), s);
  assert.equal(reduce(s, ok), s); assert.equal(reduce(null, ok, { seat: 0 }), null);
  assert.equal(isOver(null), false);
});

test('random junk actions never throw and never break a position', () => {
  const rng = createRng('junk'), values = [0, 1, 2, 3, 4, 5, -1, 1.5, '1', null, undefined, NaN, 'copper', 'gold', 'jelly', '__proto__', [], [0, 1], [1, 2, 3], ['copper', 'jelly'], ['jelly', 'jelly'], {}, true];
  let s = freeze(start('junk')), hits = 0;
  for (let i = 0; i < 30000; i++) {
    const action = { type: rng.pick(['take', 'gather', 'swap', 'sell', 'next', 'x']), n: rng.int(9) ? s.last.n : rng.pick(values), slot: rng.pick(values), slots: rng.pick(values), give: rng.pick(values), metal: rng.pick(values), count: rng.pick(values) };
    let next = reduce(s, action, { seat: rng.int(9) ? s.turn : rng.pick(values), now: 0 });
    if (next !== s) hits++;
    else if (i % 40 === 0) next = act(s, anyMove(s, rng)); // junk alone soon gets stuck
    if (next !== s) { invariants(next); s = freeze(isOver(next) ? start(`junk${i}`) : next); }
  }
  assert.ok(hits > 100, String(hits));
});

// ---------------------------------------------------------------- whole games

test('thousands of random legal matches: all end, everything adds up, nothing is mutated', () => {
  const kinds = {}, reasons = {}, ties = {};
  for (let game = 0; game < 2000; game++) {
    const rng = createRng(`game${game}`);
    let s = start(`g${game}`, game % 3 ? 'three' : 'one', game % 2), steps = 0;
    while (!isOver(s)) {
      if (game % 25 === 0) freeze(s);
      const action = anyMove(s, rng, game % 2 === 1); // half of the matches prefer to sell, so every kind of ending turns up
      const next = act(s, action);
      assert.notEqual(next, s, JSON.stringify(action));
      assert.equal(next.last.n, s.last.n + 1);
      if (action.type !== 'next') assert.equal(next.turn, 1 - s.turn);
      kinds[action.type] = (kinds[action.type] ?? 0) + 1;
      if (next.tally && !s.tally) {
        const t = next.tally;
        reasons[t.reason] = (reasons[t.reason] ?? 0) + 1; ties[t.by] = (ties[t.by] ?? 0) + 1;
        assert.deepEqual(t.totals, [0, 1].map((k) => worth(next.coins[k], next.extras[k]) + (t.bloom === k ? 5 : 0)));
        if (t.by === 'credits') assert.ok(t.totals[t.winner] > t.totals[1 - t.winner]);
        else assert.equal(t.totals[0], t.totals[1]);
      }
      if (game % 20 === 0 || next.tally) invariants(next);
      s = next;
      assert.ok(++steps < 5000, 'the match ends');
    }
    if (s.best === 3) assert.ok(Math.max(...s.wins) === 2 && Math.min(...s.wins) < 2);
    assert.equal(s.over.winner, s.best === 3 ? s.wins.indexOf(2) : s.tally.winner);
  }
  for (const kind of ['take', 'gather', 'swap', 'sell', 'next']) assert.ok(kinds[kind] > 500, `${kind}: ${kinds[kind]}`);
  assert.ok(reasons.deck > 50 && reasons.prices > 50, JSON.stringify(reasons));
  assert.ok(ties.bonuses > 5, JSON.stringify(ties));
});

test('refused moves: whatever is not in the list of legal moves changes nothing', () => {
  const rng = createRng('refused');
  let tried = 0, s = start('refused');
  for (let i = 0; i < 400; i++) {
    const key = (a) => JSON.stringify(a.type === 'swap' ? { type: a.type, slots: a.slots, give: [...a.give].sort() } : a);
    const legal = new Set(moves(s).map(key)), slots = [0, 1, 2, 3, 4].filter(() => rng.int(2));
    const tries = [
      ...[0, 1, 2, 3, 4].map((slot) => ({ type: 'take', slot })), { type: 'gather' },
      ...METALS.flatMap((metal) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ type: 'sell', metal, count: n }))),
      ...Array.from({ length: 12 }, () => ({ type: 'swap', slots, give: slots.map(() => rng.pick(CARDS)) })),
    ];
    if (!s.tally) for (const a of tries) { tried++; assert.equal(act(s, a) !== s, legal.has(key(a)), key(a)); }
    s = act(s, rng.pick(moves(s)));
    if (isOver(s)) s = start(`refused${i}`);
  }
  assert.ok(tried > 10000);
});

// ---------------------------------------------------------------- secrets

test('view: no other hand, no count of their jellyfish, no deck, bonus piles or seed, in any position of many games', () => {
  const VIEW = ['seat', 'turn', 'best', 'round', 'wins', 'market', 'deck', 'prices', 'bonuses', 'hand', 'jellies', 'coins', 'extras', 'credits', 'theirs', 'tally', 'over', 'log', 'last'];
  for (let game = 0; game < 150; game++) {
    const rng = createRng(`view${game}`);
    let s = start(`secret-seed-${game}`, 'three', game % 2);
    while (!isOver(s)) {
      for (const seat of [0, 1]) {
        const v = view(s, seat), other = 1 - seat;
        assert.deepEqual(Object.keys(v), VIEW, 'nothing is passed on without a decision');
        assert.ok(!JSON.stringify(v).includes('secret-seed'));
        assert.equal(v.deck, s.deck.length);
        assert.deepEqual(v.bonuses, { 3: s.bonuses[3].length, 4: s.bonuses[4].length, 5: s.bonuses[5].length });
        assert.deepEqual(v.hand, s.hands[seat]);
        assert.deepEqual(v.theirs, { cards: s.hands[other].length, chips: sum(METALS.map((m) => s.coins[other][m].length)), extras: s.extras[other].length });
        assert.equal(v.credits, worth(s.coins[seat], s.extras[seat]));
        assert.equal(v.tally === null, s.tally === null);
      }
      s = act(s, anyMove(s, rng));
    }
  }
});

test('view: two positions that differ only in what is hidden look the same', () => {
  // The strongest form of the leak test: change every secret, and the view must not change with it.
  let compared = 0;
  const dearer = (move, seat) => (move.bonus && move.seat === seat ? { ...move, bonus: { ...move.bonus, value: 99 } } : move);
  for (let game = 0; game < 120; game++) {
    const rng = createRng(`twin${game}`);
    let s = start(`twin${game}`, 'three', game % 2);
    while (!isOver(s)) {
      if (!s.tally) for (const seat of [0, 1]) {
        const other = 1 - seat, pool = rng.shuffle([...s.deck, ...s.hands[other]]);
        const twin = {
          ...s, seed: 'other', deck: pool.slice(0, s.deck.length), jellies: s.jellies.map((d, k) => (k === other ? 77 : d)),
          hands: s.hands.map((h, k) => (k === other ? pool.slice(s.deck.length) : h)),
          bonuses: { 3: s.bonuses[3].map(() => 9), 4: s.bonuses[4].map(() => 9), 5: s.bonuses[5].map(() => 9) },
          extras: s.extras.map((e, k) => (k === other ? e.map((b) => ({ ...b, value: 99 })) : e)),
          log: s.log.map((move) => dearer(move, other)), last: dearer(s.last, other),
        };
        assert.deepEqual(view(twin, seat), view(s, seat));
        compared++;
      }
      s = act(s, anyMove(s, rng));
    }
  }
  assert.ok(compared > 10000, String(compared));
});

test('view: a bonus is known to its seller only, until the round is over', () => {
  const s = act(table({ hands: ['Cu Cu Cu', ''], bonuses: { 3: [3, 1], 4: [4], 5: [8] } }), { type: 'sell', metal: 'copper', count: 3 });
  assert.deepEqual(view(s, 0).last.bonus, { size: 3, value: 3 });
  assert.deepEqual(view(s, 0).extras, [{ size: 3, value: 3 }]);
  assert.equal(view(s, 0).credits, 12);
  assert.deepEqual(view(s, 1).last.bonus, { size: 3 });
  assert.deepEqual(view(s, 1).last.coins, [4, 3, 2], 'prices are printed on the board');
  assert.equal(view(s, 1).theirs.extras, 1);
  const done = finish({ extras: [[{ size: 3, value: 3 }], []], jellies: [2, 5] });
  for (const seat of [0, 1]) {
    const { tally } = view(done, seat);
    assert.deepEqual(tally.books.map((b) => [b.jellies, b.extras]), [[2, [{ size: 3, value: 3 }]], [5, []]]);
    assert.deepEqual(tally.books[0].coins.copper, [1]);
  }
});

test('log: the moves of this round in order, a bonus sealed until the round is over, and a clean page for the next round', () => {
  const at = (s, seat) => view(s, seat).log;
  let s = table({ market: 'Cu J J Ag Ag', hands: ['Cu Cu Ti Ti', 'Co Co Co'], jellies: [1, 0], bonuses: { 3: [2, 1], 4: [4], 5: [8] }, deck: 'Cu Cu Cu Cu' });
  assert.deepEqual(s.log, []);
  s = act(s, { type: 'swap', slots: [3, 4], give: ['titanium', JELLY] });
  s = act(s, { type: 'sell', metal: 'cobalt', count: 3 });
  s = act(s, { type: 'gather' });
  s = act(s, { type: 'take', slot: 0 });
  const moves = [
    { seat: 0, type: 'swap', took: ['silver', 'silver'], gave: ['titanium', JELLY] },
    { seat: 1, type: 'sell', metal: 'cobalt', count: 3, coins: [5, 3, 3], bonus: { size: 3, value: 2 } },
    { seat: 0, type: 'gather', count: 3 },
    { seat: 1, type: 'take', metal: 'copper' },
  ];
  assert.deepEqual(at(s, 1), moves);
  assert.deepEqual(at(s, 0), moves.map((move) => (move.bonus ? { ...move, bonus: { size: 3 } } : move)), 'the seller alone knows what it was worth');
  const done = finish({ log: moves });
  for (const seat of [0, 1]) assert.deepEqual(at(done, seat).slice(0, 4), moves, 'after the round both know');
  assert.deepEqual(view(act(done, { type: 'next' }, 0), 0).log, []);
});

test('log: endless exchanges cannot make the state grow', () => {
  let s = table({ market: 'Cu Cu Co Ti Ag', hands: ['Au Au', 'Ir Ir'] });
  for (let i = 0; i < LOG_LIMIT + 30; i++) {
    s = act(s, { type: 'swap', slots: [0, 1], give: s.hands[s.turn].slice(0, 2) });
    assert.equal(s.last.n, i + 1);
    assert.equal(s.log.length, Math.min(i + 1, LOG_LIMIT));
  }
  assert.deepEqual(s.log.at(-1).gave, s.last.gave, 'the latest ones are kept');
});

test('view: does not change the state', () => {
  const s = freeze(start(9)), before = JSON.stringify(s);
  view(s, 0); view(s, 1);
  assert.equal(JSON.stringify(s), before);
});

// ---------------------------------------------------------------- what the page accepts from a host

test('vetted: a real view passes through unchanged', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = createRng(`vet ${seed}`);
    let s = start(seed, 'three', seed % 2);
    for (let i = 0; i < 400 && !s.over; i++) {
      s = act(s, anyMove(s, rng, true), s.tally ? 0 : s.turn);
      for (const seat of [0, 1]) {
        const v = view(s, seat), seen = vet(v);
        for (const k of ['turn', 'best', 'wins', 'market', 'deck', 'prices', 'bonuses', 'hand', 'jellies', 'coins', 'extras', 'credits', 'theirs', 'over']) assert.deepEqual(seen[k], v[k], k);
        for (const k of Object.keys(v.last)) if (k !== 'round' && k !== 'bonus') assert.deepEqual(seen.last[k], v.last[k], k);
        assert.deepEqual(seen.last.bonus && { size: seen.last.bonus.size, value: seen.last.bonus.value ?? undefined }, v.last.bonus ? { size: v.last.bonus.size, value: v.last.bonus.value } : null);
        assert.equal(seen.log.length, v.log.length);
        v.log.forEach((move, k) => {
          for (const [key, value] of Object.entries(move)) assert.deepEqual(seen.log[k][key], key === 'bonus' && value ? { size: value.size, value: value.value ?? null } : value, key);
        });
        if (v.tally) assert.deepEqual([seen.tally.bloom, seen.tally.winner, seen.tally.totals, seen.tally.books], [v.tally.bloom, v.tally.winner, v.tally.totals, v.tally.books]);
        else assert.equal(seen.tally, null);
      }
    }
  }
});

test('vetted: whatever is sent, only known names and small numbers come out', () => {
  const EVIL = '"><img src=x onerror=alert(1)>', rng = createRng('poison');
  const junk = [EVIL, null, true, -1, 1.5, 1e308, NaN, '7', [], {}, [EVIL], { gold: EVIL }, '__proto__', 'constructor', Array(5000).fill('gold'), Array(5000).fill(EVIL), { length: 9 }];
  const known = new Set([...CARDS, 'credits', 'bonuses', 'chips', 'deal', 'take', 'gather', 'swap', 'sell']);
  const poison = (v, share) => (rng.next() < share ? rng.pick(junk) : Array.isArray(v) ? v.map((x) => poison(x, share)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, poison(x, share)])) : v);
  const check = (v) => {
    if (Array.isArray(v)) { assert.ok(v.length <= LOG_LIMIT, `a list of ${v.length}`); return v.forEach(check); }
    if (v && typeof v === 'object') return Object.values(v).forEach(check);
    assert.ok(v === null || known.has(v) || (Number.isInteger(v) && v >= 0 && v < 1000), String(v));
  };
  let s = start(3);
  const states = [];
  while (!s.over) { s = act(s, anyMove(s, rng, true), s.tally ? 0 : s.turn); states.push(view(s, 0)); }
  const shape = Object.keys(vet(states[0])).join();
  for (const v of [...junk, undefined, ...Array.from({ length: 6000 }, () => poison(rng.pick(states), rng.pick([0.02, 0.1, 0.4])))]) {
    const seen = vet(v);
    assert.equal(Object.keys(seen).join(), shape);
    assert.ok(Number.isInteger(seen.last.n));
    check({ ...seen, last: { ...seen.last, n: 0 } });
    assert.equal(seen.market.length, 5);
    assert.ok(seen.hand.length <= HAND_LIMIT && !seen.hand.includes(JELLY));
  }
});

// ---------------------------------------------------------------- how to play

test('guide: five to eight short pages, each with a picture that stands on its own', async () => {
  const { default: pages } = await metals.guide();
  assert.ok(pages.length >= 5 && pages.length <= 8);
  for (const { title, text, art } of pages) {
    assert.ok(title.split(' ').length <= 4, title);
    assert.ok(text.split(/\s+/).length <= 30 && text.match(/[.!?](\s|$)/g).length <= 2, text);
    const svg = art();
    assert.ok(svg.startsWith('<svg viewBox="0 0 480 270"') && svg.endsWith('</svg>'), title);
    for (const [, id] of svg.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) assert.ok(svg.includes(`id="${id}"`), `${title}: ${id} is not in the picture`);
    for (const [, size] of svg.matchAll(/font-size="([\d.]+)"/g)) assert.ok(Number(size) >= 18, `${title}: writing of ${size}`);
    assert.ok(!/NaN|undefined|null/.test(svg), title);
  }
  // What it says about numbers is what the rules do.
  const all = pages.map((p) => p.text + p.art()).join(' ');
  for (const pays of Object.values(BONUSES)) assert.ok(all.includes(`+${Math.min(...pays)} to ${Math.max(...pays)}`));
  assert.ok(all.includes(`up to ${HAND_LIMIT} in`) && all.includes(`gets ${BLOOM_PRIZE} credits`));
});
