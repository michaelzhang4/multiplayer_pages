import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { CARDS, FIRST, ORDERS, SPICES, TRADERS, WORTH, card, goods, pieces, worth } from '../../js/games/caravan/cards.js';
import { GOLD, ROOM, ROW, SILVER, START, TAGS, away, canDeliver, canUse, coinAt, isOver, raised, reduce, setup, times, totals, view } from '../../js/games/caravan/logic.js';
import { vet } from '../../js/games/caravan/vet.js';
import { cardWords, eventWords, goodsWords, orderWords } from '../../js/games/caravan/words.js';

// ---------------------------------------------------------------- helpers

const start = (seats = 2, { seed = 1, game = 'full', startingSeat = 0 } = {}) => setup({ seed: String(seed), options: { game }, startingSeat, seats });
const act = (state, action, seat = state.turn) => reduce(state, { n: state.last.n, ...action }, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const sum = (list) => list.reduce((a, b) => a + b, 0);
const text = (spices) => spices.map((n, k) => String(k + 1).repeat(n)).join('');

/** A position from short codes: table(3, { bags: ['1122', '', '4'], hands: ['+11 ^2* 3>22'], row: '+4/11 4>222' }). A star is a used card, digits behind a stroke lie on the card. */
function table(seats, { bags = [], hands = [], row, orders, done = [], ...rest } = {}) {
  const s = start(seats);
  const lie = (code) => { const [id, on = ''] = code.split('/'); return { id, on: goods(on) }; };
  return freeze({
    ...s, ...rest,
    ...(row === undefined ? {} : { row: row.split(' ').filter(Boolean).map(lie) }),
    ...(orders === undefined ? {} : { orders: orders.split(' ').filter(Boolean) }),
    players: s.players.map((p, i) => ({
      ...p,
      ...(bags[i] === undefined ? {} : { spices: goods(bags[i]) }),
      ...(hands[i] === undefined ? {} : { cards: hands[i].split(' ').map((c) => ({ id: c.replace('*', ''), used: c.endsWith('*') })) }),
      ...(done[i] === undefined ? {} : { done: done[i].split(' ').filter(Boolean).map((id) => ({ id, coin: 0 })) }),
    })),
  });
}
const same = (state, action, seat) => assert.equal(act(state, action, seat), state, `${JSON.stringify(action)} must change nothing`);
const bag = (state, seat = 0) => text(state.players[seat].spices);

// ---------------------------------------------------------------- the cards

test('cards: no two are alike, every trade gains, and none gives and wants the same spice', () => {
  assert.equal(new Set([...FIRST, ...TRADERS]).size, FIRST.length + TRADERS.length);
  for (const id of TRADERS) {
    const c = CARDS[id];
    if (c.kind === 'trade') {
      assert.ok(worth(c.get) > worth(c.give), `${id} is a bad trade`);
      assert.ok(c.give.every((n, i) => !n || !c.get[i]), `${id} has a spice on both sides`);
    } else if (c.kind === 'take') assert.ok(worth(c.get) > worth(CARDS['+11'].get), `${id} is no better than the first card`);
    else assert.ok(c.steps > CARDS['^2'].steps, `${id} is no better than the first card`);
    assert.ok(pieces(c.get) <= 5 && pieces(c.give) <= 5, `${id} has to fit on a card`);
  }
});

/**
 * The cards of Century: Spice Road, written as in the two lists they were checked against (the referee of CodinGame's Fall Challenge 2020 and the
 * table of github.com/NikhilMittal/century-spice-road, which goes back to the lists on BoardGameGeek): yellow, red, green, brown.
 * A trade is what it takes away and what it brings, summed up. An order has its points at the end.
 */
const ORIGINAL = {
  spices: [[1, 1, 0, 0], [1, 0, 1, 0], [2, 1, 0, 0], [3, 0, 0, 0], [4, 0, 0, 0], [0, 2, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]],
  trades: [
    [-3, 0, 0, 1], [3, -1, 0, 0], [2, 3, -2, 0], [2, 1, -2, 1], [3, 0, 1, -1], [3, -2, 1, 0], [2, -3, 2, 0], [2, 2, 0, -1], [-4, 0, 2, 0], [-2, 0, 1, 0], [-1, -1, 0, 1], [0, 2, -1, 0],
    [2, -2, 0, 1], [-3, 1, 1, 0], [0, 2, -2, 1], [1, -3, 1, 1], [0, 3, 0, -1], [0, -3, 0, 2], [1, 1, 1, -1], [1, 2, -1, 0], [4, 1, -1, 0], [-5, 0, 0, 2], [-4, 0, 1, 1], [0, 3, 2, -2],
    [1, 1, 3, -2], [-5, 0, 3, 0], [-2, 0, -1, 2], [0, 0, -3, 3], [0, -3, 3, 0], [-3, 3, 0, 0], [-2, 2, 0, 0], [0, 0, -2, 2], [0, -2, 2, 0], [0, 0, 2, -1],
  ],
  orders: [
    [2, 2, 0, 0, 6], [3, 2, 0, 0, 7], [0, 4, 0, 0, 8], [2, 0, 2, 0, 8], [2, 3, 0, 0, 8], [3, 0, 2, 0, 9], [0, 2, 2, 0, 10], [0, 5, 0, 0, 10], [2, 0, 0, 2, 10], [2, 0, 3, 0, 11], [3, 0, 0, 2, 11], [0, 0, 4, 0, 12],
    [0, 2, 0, 2, 12], [0, 3, 2, 0, 12], [0, 2, 3, 0, 13], [0, 0, 2, 2, 14], [0, 3, 0, 2, 14], [2, 0, 0, 3, 14], [0, 0, 5, 0, 15], [0, 0, 0, 4, 16], [0, 2, 0, 3, 16], [0, 0, 3, 2, 17], [0, 0, 2, 3, 18], [0, 0, 0, 5, 20],
    [2, 1, 0, 1, 9], [0, 2, 1, 1, 12], [1, 0, 2, 1, 12], [2, 2, 2, 0, 13], [2, 2, 0, 2, 15], [2, 0, 2, 2, 17], [0, 2, 2, 2, 19], [1, 1, 1, 1, 12], [3, 1, 1, 1, 14], [1, 3, 1, 1, 16], [1, 1, 3, 1, 18], [1, 1, 1, 3, 20],
  ],
};
const alike = (a, b, what) => assert.deepEqual(a.map(String).sort(), b.map(String).sort(), what);

test('cards: the numbers are the original\'s, card by card', () => {
  const of = (kind) => TRADERS.map((id) => CARDS[id]).filter((c) => c.kind === kind);
  assert.deepEqual([ORIGINAL.spices.length, ORIGINAL.trades.length, ORIGINAL.orders.length, TRADERS.length], [8, 34, 36, 43]);
  alike(of('take').map((c) => c.get), ORIGINAL.spices, 'the cards that bring spices');
  alike(of('trade').map((c) => c.get.map((n, i) => n - c.give[i])), ORIGINAL.trades, 'the cards that trade');
  assert.deepEqual(of('raise').map((c) => c.steps), [3]);
  assert.deepEqual(FIRST, ['+11', '^2']);
  alike(Object.values(ORDERS).map((o) => [...o.need, o.points]), ORIGINAL.orders, 'the orders and what they pay');
  assert.deepEqual([GOLD, SILVER, ROOM, ROW, TAGS, WORTH], [3, 1, 10, 6, 5, [1, 2, 3, 4]]);
});

test('cards: the short names say what a card does', () => {
  assert.deepEqual(card('+112'), { id: '+112', kind: 'take', give: [0, 0, 0, 0], get: [2, 1, 0, 0], steps: 0 });
  assert.deepEqual(card('^3'), { id: '^3', kind: 'raise', give: [0, 0, 0, 0], get: [0, 0, 0, 0], steps: 3 });
  assert.deepEqual(card('111>23'), { id: '111>23', kind: 'trade', give: [3, 0, 0, 0], get: [0, 1, 1, 0], steps: 0 });
  assert.equal(worth(goods('1234')), 10);
  assert.equal(SPICES.length, 4);
});

test('orders: no two want the same, all can be carried, and each pays the worth of its spices and a little more for many kinds', () => {
  const wants = Object.values(ORDERS).map((o) => text(o.need));
  assert.equal(new Set(wants).size, wants.length);
  for (const o of Object.values(ORDERS)) {
    assert.ok(pieces(o.need) >= 4 && pieces(o.need) <= 6, o.id);
    assert.equal(o.points, worth(o.need) + Math.max(0, o.need.filter(Boolean).length - 2), `${o.id} pays ${o.points}`);
  }
});

// ---------------------------------------------------------------- setup

test('setup: six traders, five orders, two coins of each metal for everybody, and the first two cards', () => {
  for (const seats of [2, 3, 4]) {
    const s = start(seats);
    assert.equal(s.players.length, seats);
    assert.deepEqual([s.row.length, s.orders.length, s.coins], [ROW, TAGS, [2 * seats, 2 * seats]]);
    assert.equal(s.row.length + s.deck.length, TRADERS.length);
    assert.equal(s.orders.length + s.tags.length, Object.keys(ORDERS).length);
    assert.deepEqual(s.players.map((p) => p.cards.map((c) => c.id)), Array(seats).fill(FIRST));
    assert.equal(s.goal, seats === 4 ? 5 : 6, 'the original: six orders with two or three players, five with four');
    assert.deepEqual(s, JSON.parse(JSON.stringify(s)), 'plain JSON');
  }
  assert.deepEqual([2, 3, 4].map((seats) => start(seats, { game: 'short' }).goal), [3, 3, 3]);
});

test('setup: whoever begins, and what each has at the start goes by the place in turn order', () => {
  assert.deepEqual(START.map(text), ['111', '1111', '1111', '1112'], 'three yellow, then twice four, then three and a red: as in the original');
  for (const seats of [2, 3, 4]) for (let startingSeat = 0; startingSeat < seats; startingSeat++) {
    const s = start(seats, { startingSeat });
    assert.equal(s.turn, startingSeat);
    for (let place = 0; place < seats; place++) assert.deepEqual(s.players[(startingSeat + place) % seats].spices, START[place]);
  }
});

test('setup: the same seed deals the same, another one something else', () => {
  assert.deepEqual(start(4, { seed: 7 }), start(4, { seed: 7 }));
  assert.notDeepEqual(start(4, { seed: 7 }).row, start(4, { seed: 8 }).row);
});

test('setup: nonsense becomes an ordinary game for two', () => {
  for (const x of [undefined, {}, { seats: 9 }, { seats: '3' }, { seats: 1, startingSeat: 5 }, { startingSeat: -1, options: null }, { options: { game: '__proto__' } }]) {
    const s = setup(x);
    assert.deepEqual([s.players.length, s.turn, s.goal], [2, 0, 6]);
  }
});

// ---------------------------------------------------------------- playing cards

test('take: the spices are mine, the card is used, and it is the next one\'s turn', () => {
  const s = table(3, { bags: ['1'], hands: ['+11 ^2 +112'] }), next = act(s, { type: 'play', card: '+112' });
  assert.equal(bag(next), '1112');
  assert.deepEqual(next.players[0].cards.map((c) => c.used), [false, false, true]);
  assert.deepEqual([next.turn, next.last.type, next.last.card, next.last.seat, next.last.n], [1, 'play', '+112', 0, s.last.n + 1]);
  assert.deepEqual(next.players[0].did, { type: 'play', card: '+112', drop: [0, 0, 0, 0] });
});

test('a used card cannot be played again before a rest', () => {
  const s = table(2, { bags: ['1'], hands: ['+11* ^2'] });
  same(s, { type: 'play', card: '+11' });
  same(s, { type: 'play', card: '+4' });
});

test('trade: as often as the spices last, all in one turn', () => {
  const s = table(2, { bags: ['1111112'], hands: ['+11 11>22'] });
  assert.equal(times(s.players[0].spices, CARDS['11>22']), 3);
  assert.equal(bag(act(s, { type: 'play', card: '11>22', times: 1 })), '1111222');
  assert.equal(bag(act(s, { type: 'play', card: '11>22', times: 3 })), '2222222');
  for (const often of [0, 4, -1, 1.5, '2', NaN, null, undefined, Infinity]) same(s, { type: 'play', card: '11>22', times: often });
  same(table(2, { bags: ['1'], hands: ['+11 11>22'] }), { type: 'play', card: '11>22', times: 1 });
});

test('raise: one spice twice, two spices once, or fewer steps than the card has', () => {
  const s = table(2, { bags: ['112'], hands: ['+11 ^2'] }), up = (...ups) => act(s, { type: 'play', card: '^2', ups });
  assert.equal(bag(up(0, 1)), '123', 'the chilli that was there or the one just made: the same');
  assert.equal(bag(up(0, 0)), '222');
  assert.equal(bag(up(1, 2)), '114');
  assert.equal(bag(up(1)), '113');
  for (const ups of [[], [0, 0, 0], [3], [2], [1, 1], [-1], ['0'], 'x', null, undefined, [0, null]]) same(s, { type: 'play', card: '^2', ups });
  assert.equal(raised(goods('4'), [3]), null);
});

test('what a card can do right now', () => {
  assert.equal(canUse(goods(''), '+11'), true);
  assert.equal(canUse(goods('4444'), '^2'), false, 'nothing is above clove');
  assert.equal(canUse(goods('34'), '^2'), true);
  assert.equal(canUse(goods('112'), '222>134'), false);
  assert.equal(canUse(goods('2222'), '222>134'), true);
});

// ---------------------------------------------------------------- ten spices

test('more than ten: exactly those too many stay behind, and I choose which', () => {
  const s = table(2, { bags: ['111112222'], hands: ['+112 ^2'] }), play = (drop) => act(s, { type: 'play', card: '+112', drop });
  assert.equal(bag(play([2, 0, 0, 0])), '1111122222');
  assert.equal(bag(play([0, 2, 0, 0])), '1111111222');
  assert.deepEqual(play([1, 1, 0, 0]).last.drop, [1, 1, 0, 0]);
  for (const drop of [undefined, null, [1, 0, 0, 0], [3, 0, 0, 0], [0, 0, 0, 2], [2, 0, 0], [2, 0, 0, 0, 0], [3, -1, 0, 0], [1.5, 0.5, 0, 0], ['2', 0, 0, 0], {}, 'x']) same(s, { type: 'play', card: '+112', drop });
});

test('nothing stays behind while there is room', () => {
  const s = table(2, { bags: ['11'], hands: ['+11 ^2'] });
  same(s, { type: 'play', card: '+11', drop: [1, 0, 0, 0] });
  assert.equal(bag(act(s, { type: 'play', card: '+11', drop: [0, 0, 0, 0] })), '1111');
});

test('ten is counted at the end of the turn: a trade may go through more in between', () => {
  const s = table(2, { bags: ['1111444444'], hands: ['+11 4>1122'] }), next = act(s, { type: 'play', card: '4>1122', times: 6, drop: [16, 2, 0, 0] });
  assert.equal(bag(next), '2222222222');
});

// ---------------------------------------------------------------- traders

test('buy: the first is free, any other costs a spice on each card before it', () => {
  const s = table(2, { bags: ['1123'], row: '+4 11>22 3>22 +111 ^3 +13' });
  const free = act(s, { type: 'buy', slot: 0, pay: [] });
  assert.equal(bag(free), '1123');
  assert.deepEqual(free.players[0].cards.map((c) => c.id), [...FIRST, '+4']);
  assert.deepEqual(free.row.map((c) => c.id), ['11>22', '3>22', '+111', '^3', '+13', s.deck[0]], 'the row closes up and a new card comes');
  assert.equal(free.deck.length, s.deck.length - 1);
  const third = act(s, { type: 'buy', slot: 2, pay: [0, 2] });
  assert.equal(bag(third), '12');
  assert.deepEqual(third.row.slice(0, 2), [{ id: '+4', on: goods('1') }, { id: '11>22', on: goods('3') }]);
  assert.deepEqual([third.last.card, third.last.slot, third.last.pay, third.last.fresh], ['3>22', 2, [0, 2], s.deck[0]]);
});

test('buy: what others have left on a card comes along with it', () => {
  const s = table(2, { bags: ['1'], row: '+4/113 11>22/2 3>22' });
  const first = act(s, { type: 'buy', slot: 0, pay: [] });
  assert.equal(bag(first), '1113');
  assert.deepEqual(first.last.got, goods('113'));
  const second = act(s, { type: 'buy', slot: 1, pay: [0] });
  assert.equal(bag(second), '2');
  assert.deepEqual(second.row[0].on, goods('1113'), 'and more is laid on the first');
});

test('buy: too few spices, the wrong number of them or nonsense', () => {
  const s = table(2, { bags: ['12'], row: '+4 11>22 3>22 +111' });
  for (const a of [
    { slot: 3, pay: [0, 1, 0] }, { slot: 2, pay: [0, 0] }, { slot: 2, pay: [0] }, { slot: 2, pay: [0, 1, 1] }, { slot: 1, pay: [] }, { slot: 0, pay: [0] }, { slot: 1, pay: [3] }, { slot: 1, pay: ['0'] },
    { slot: 4, pay: [] }, { slot: -1, pay: [] }, { slot: 0.5, pay: [] }, { slot: '0', pay: [] }, { slot: 'length', pay: [] }, { slot: 0 }, { slot: 1, pay: { length: 1, 0: 0 } }, {},
  ]) same(s, { type: 'buy', ...a });
});

test('buy: with more than ten something stays behind here too', () => {
  const s = table(2, { bags: ['1111111112'], row: '+4/33 11>22' });
  same(s, { type: 'buy', slot: 0, pay: [] });
  assert.equal(bag(act(s, { type: 'buy', slot: 0, pay: [], drop: [2, 0, 0, 0] })), '1111111233');
});

test('buy: when no traders are left the row gets shorter, and then it is empty', () => {
  let s = table(2, { row: '+4 11>22', deck: [] });
  s = act(s, { type: 'buy', slot: 1, pay: [0] });
  assert.deepEqual([s.row.length, s.last.fresh], [1, null]);
  s = act(s, { type: 'buy', slot: 0, pay: [] });
  assert.equal(s.row.length, 0);
  assert.equal(bag(s, 1), '11111');
  same(s, { type: 'buy', slot: 0, pay: [] });
});

// ---------------------------------------------------------------- orders and coins

test('deliver: the spices go, the points and the coin stay, and a new order comes', () => {
  const s = table(2, { bags: ['11223'], orders: '1122 2222 1133 1144 1234' }), next = act(s, { type: 'deliver', slot: 0 });
  assert.equal(bag(next), '3');
  assert.deepEqual(next.players[0].done, [{ id: '1122', coin: GOLD }]);
  assert.deepEqual(next.orders, ['2222', '1133', '1144', '1234', s.tags[0]]);
  assert.deepEqual(next.coins, [3, 4]);
  assert.deepEqual([next.last.order, next.last.slot, next.last.coin, next.last.fresh], ['1122', 0, GOLD, s.tags[0]]);
  same(s, { type: 'deliver', slot: 1 });
  for (const slot of [5, -1, '0', null, undefined, 'length']) same(s, { type: 'deliver', slot });
  assert.equal(canDeliver(goods('1123'), '1122'), false);
});

test('coins: gold on the first order, silver on the second, and silver moves up when the gold is gone', () => {
  assert.deepEqual([0, 1, 2, 4].map((slot) => coinAt([2, 2], slot)), [GOLD, SILVER, 0, 0]);
  assert.deepEqual([0, 1, 2].map((slot) => coinAt([0, 2], slot)), [SILVER, 0, 0]);
  assert.deepEqual([0, 1].map((slot) => coinAt([2, 0], slot)), [GOLD, 0]);
  assert.deepEqual([0, 1].map((slot) => coinAt([0, 0], slot)), [0, 0]);
  const last = table(2, { bags: ['1122'], orders: '1122 2222 1133', coins: [1, 1] }), next = act(last, { type: 'deliver', slot: 0 });
  assert.deepEqual([next.coins, next.players[0].done[0].coin], [[0, 1], GOLD]);
  const silver = act({ ...last, coins: [0, 1] }, { type: 'deliver', slot: 0 });
  assert.deepEqual([silver.coins, silver.players[0].done[0].coin], [[0, 0], SILVER]);
  const second = act(table(2, { bags: ['1122'], orders: '2222 1122', coins: [1, 1] }), { type: 'deliver', slot: 1 });
  assert.deepEqual([second.coins, second.players[0].done[0].coin], [[1, 0], SILVER]);
});

// ---------------------------------------------------------------- rest

test('rest: all used cards come back, and without any there is nothing to rest from', () => {
  const s = table(2, { hands: ['+11* ^2 +4*'] }), next = act(s, { type: 'rest' });
  assert.deepEqual(next.players[0].cards.map((c) => c.used), [false, false, false]);
  assert.deepEqual([next.last.type, next.last.back, next.turn], ['rest', 2, 1]);
  same(table(2, { hands: ['+11 ^2 +4'] }), { type: 'rest' });
});

// ---------------------------------------------------------------- taking back

test('undo: my last move comes back until somebody else acts', () => {
  const s = table(3, { bags: ['1111'], hands: ['+11 11>22'] }), played = act(s, { type: 'play', card: '11>22', times: 2 }), back = act(played, { type: 'undo' }, 0);
  assert.deepEqual([bag(back), back.turn, back.players, back.row], ['1111', 0, s.players, s.row]);
  assert.deepEqual([back.last.type, back.last.what, back.last.n], ['undo', 'play', s.last.n + 2]);
  same(back, { type: 'undo' }, 0);
  same(played, { type: 'undo' }, 1);
  same(played, { type: 'undo' }, 2);
  const after = act(played, { type: 'play', card: '+11' });
  same(after, { type: 'undo' }, 0);
  assert.equal(act(after, { type: 'undo' }, 1).turn, 1);
});

test('undo: a rest too, but nothing that has shown a new card', () => {
  const s = table(2, { bags: ['1122'], hands: ['+11* ^2'], orders: '1122 2222' });
  assert.deepEqual(act(act(s, { type: 'rest' }), { type: 'undo' }, 0).players[0].cards, s.players[0].cards);
  same(act(s, { type: 'buy', slot: 0, pay: [] }), { type: 'undo' }, 0);
  same(act(s, { type: 'deliver', slot: 0 }), { type: 'undo' }, 0);
  const empty = { ...s, deck: [], tags: [] };
  assert.equal(act(act(empty, { type: 'buy', slot: 1, pay: [0] }), { type: 'undo' }, 0).row.length, s.row.length, 'nothing came to light');
  assert.equal(act(act(empty, { type: 'deliver', slot: 0 }), { type: 'undo' }, 0).orders.length, 2);
});

test('undo: the table that is kept has no older one inside', () => {
  let s = start(2);
  for (let i = 0; i < 12; i++) { s = act(s, { type: 'play', card: '+11', drop: undefined }) === s ? act(s, { type: 'rest' }) : act(s, { type: 'play', card: '+11' }); assert.equal(s.undo.table.undo, null); }
  assert.ok(JSON.stringify(s).length < 6000, 'the state does not grow');
});

// ---------------------------------------------------------------- the end

/** Everybody is one order short, and it is the turn of `turn`. */
const nearlyDone = (seats, turn, over = {}) => { const done = Object.keys(ORDERS).slice(10, 10 + start(seats).goal - 1).join(' '); return table(seats, { turn, first: 0, orders: '1122 2222 1133 1144 1234', bags: Array(seats).fill('1122'), done: Array(seats).fill(done), hands: Array(seats).fill('+11 ^2'), ...over }); };

test('end: after the last order everybody up to the first player has one more turn', () => {
  let s = act(nearlyDone(4, 1), { type: 'deliver', slot: 0 });
  assert.deepEqual([s.finale, s.over, s.turn], [1, null, 2]);
  s = act(s, { type: 'play', card: '+11' });
  assert.deepEqual([s.over, s.turn], [null, 3]);
  s = act(s, { type: 'play', card: '+11' });
  assert.ok(isOver(s), 'it would be up to the first player again');
  assert.equal(s.undo, null);
  same(s, { type: 'undo' }, 3);
  same(s, { type: 'play', card: '+11' }, 0);
  assert.equal(s.over.winner, 1);
  assert.deepEqual(s.over.ranking.slice(0, 1), [1]);
});

test('end: the last in turn order ends it at once, the first gives everybody a turn', () => {
  assert.ok(isOver(act(nearlyDone(3, 2), { type: 'deliver', slot: 0 })));
  let s = act(nearlyDone(3, 0), { type: 'deliver', slot: 0 });
  for (const seat of [1, 2]) { assert.equal(isOver(s), false); assert.equal(s.turn, seat); s = act(s, { type: 'play', card: '+11' }); }
  assert.ok(isOver(s));
});

test('end: a second last order in the same round changes nothing about who began the end', () => {
  let s = act(nearlyDone(2, 0, { orders: '1122 2222 1133 1144 1234' }), { type: 'deliver', slot: 0 });
  s = act({ ...s, orders: ['1122', ...s.orders.slice(1)] }, { type: 'deliver', slot: 0 });
  assert.equal(s.finale, 0);
  assert.ok(isOver(s));
});

test('end: another first player, another last turn', () => {
  let s = act(nearlyDone(3, 1, { first: 2 }), { type: 'deliver', slot: 0 });
  assert.ok(isOver(s), 'seat 1 is the last when seat 2 has begun');
  s = act(nearlyDone(3, 2, { first: 2 }), { type: 'deliver', slot: 0 });
  assert.deepEqual([isOver(s), s.turn], [false, 0]);
});

test('points: orders, coins, and one for every spice but mustard', () => {
  assert.deepEqual(totals({ done: [{ id: '1122', coin: 3 }, { id: '4444', coin: 1 }], spices: [3, 2, 0, 1] }), { orders: ORDERS['1122'].points + ORDERS['4444'].points, coins: 4, spices: 3, sum: ORDERS['1122'].points + ORDERS['4444'].points + 7 });
  assert.deepEqual(totals({ done: [], spices: [10, 0, 0, 0] }).sum, 0);
});

test('a tie goes to whoever had their turn later', () => {
  for (const [first, winner] of [[0, 2], [1, 0], [2, 1]]) {
    // Nobody has anything to deliver but the last in turn order, and all end up with the same points.
    const turn = (first + 2) % 3, done = '2222 3333 4444 1234 1133';
    const s = table(3, { first, turn, orders: '1122', tags: [], coins: [0, 0], done: [0, 1, 2].map((i) => (i === turn ? done : `${done} 1122`)), bags: [0, 1, 2].map((i) => (i === turn ? '1122' : '')) });
    const next = act(s, { type: 'deliver', slot: 0 });
    assert.ok(isOver(next));
    assert.equal(new Set(next.over.scores.map((x) => x.sum)).size, 1);
    assert.equal(next.over.winner, winner);
    assert.deepEqual(next.over.ranking, [winner, (winner + 2) % 3, (winner + 1) % 3]);
  }
});

// ---------------------------------------------------------------- somebody is gone

test('away: the turn passes over them, and they play on when they are back', () => {
  let s = away(start(3), 1, true, { now: 0 });
  assert.deepEqual([s.away, s.turn, s.last.type, s.last.seat], [[false, true, false], 0, 'away', 1]);
  s = act(s, { type: 'play', card: '+11' });
  assert.equal(s.turn, 2);
  same(s, { type: 'play', card: '+11' }, 1);
  s = away(s, 1, false, { now: 0 });
  assert.deepEqual([s.away, s.turn, s.last.type], [[false, false, false], 2, 'back']);
  s = act(act(s, { type: 'play', card: '+11' }), { type: 'rest' });
  assert.equal(s.turn, 1);
});

test('away: on their own turn it goes on at once, and their last move stays made', () => {
  const s = act(start(3), { type: 'play', card: '+11' }), gone = away(s, 1, true, { now: 0 });
  assert.equal(gone.turn, 2);
  same(gone, { type: 'undo' }, 0);
  assert.equal(bag(gone), '11111');
});

test('away: when nobody is there it waits, and whoever is back first goes on', () => {
  let s = start(3);
  for (const seat of [0, 1, 2]) s = away(s, seat, true, { now: 0 });
  assert.deepEqual([s.away, s.over], [[true, true, true], null]);
  for (const seat of [0, 1, 2]) same(s, { type: 'play', card: '+11' }, seat);
  s = away(s, 1, false, { now: 0 });
  assert.equal(s.turn, 1);
  assert.notEqual(act(s, { type: 'play', card: '+11' }), s);
});

test('away: the end comes without them too', () => {
  let s = away(nearlyDone(3, 0), 2, true, { now: 0 });
  s = act(act(s, { type: 'deliver', slot: 0 }), { type: 'play', card: '+11' });
  assert.ok(isOver(s));
  s = act(nearlyDone(3, 1), { type: 'deliver', slot: 0 });
  assert.ok(isOver(away(s, 2, true, { now: 0 })), 'the one who still had a turn has gone');
  s = act(away(nearlyDone(3, 1), 0, true, { now: 0 }), { type: 'deliver', slot: 0 });
  assert.equal(isOver(s), false);
  assert.ok(isOver(act(s, { type: 'play', card: '+11' })), 'also when the first player is the one who has gone');
});

test('away: nothing to say twice, and nonsense changes nothing', () => {
  const s = start(3), gone = away(s, 1, true, { now: 0 }), over = act(nearlyDone(3, 2), { type: 'deliver', slot: 0 });
  assert.equal(away(gone, 1, true, { now: 0 }), gone);
  for (const [seat, is] of [[1, false], [3, true], [-1, true], ['1', true], [null, true], [1, 1], [1, 'true'], [1, undefined]]) assert.equal(away(s, seat, is, { now: 0 }), s);
  assert.equal(away(over, 1, true, { now: 0 }), over);
});

// ---------------------------------------------------------------- what is refused, what is hidden

test('only the player to move, only on the newest table', () => {
  const s = start(4);
  for (const seat of [1, 2, 3, 4, -1, '0', null, undefined]) same(s, { type: 'play', card: '+11' }, seat ?? 'x');
  assert.equal(reduce(s, { type: 'play', card: '+11', n: s.last.n - 1 }, { seat: 0, now: 0 }), s);
  assert.equal(reduce(s, { type: 'play', card: '+11' }, { seat: 0, now: 0 }), s);
  assert.equal(reduce(s, { type: 'play', card: '+11', n: s.last.n }, undefined), s);
});

test('nonsense never throws and never changes anything', () => {
  const s = freeze(start(4)), odd = [undefined, null, 0, 1, -1, 1.5, NaN, Infinity, '', '0', '+11', '^2', 'constructor', '__proto__', true, [], {}, [0], [[]], { length: 3 }, () => 1, Symbol('x')];
  const rng = createRng('junk');
  for (let i = 0; i < 6000; i++) {
    const a = { n: s.last.n, type: rng.pick(['play', 'buy', 'deliver', 'rest', 'undo', 'deal', ...odd]) };
    for (const key of ['card', 'slot', 'pay', 'times', 'ups', 'drop']) if (rng.int(2)) a[key] = rng.pick(odd);
    const next = reduce(s, a, { seat: rng.pick([0, 0, 0, 1, 2, ...odd]), now: 0 });
    if (next !== s) assert.ok(['+11', '^2'].includes(a.card) || (a.type === 'buy' && a.slot === 0), JSON.stringify(a));
  }
  for (const a of odd) assert.equal(reduce(s, a, { seat: 0, now: 0 }), s);
  assert.equal(reduce(undefined, { type: 'rest' }, { seat: 0 }), undefined);
});

test('view: everything lies open but what is still in the two piles', () => {
  const s = act(start(3), { type: 'play', card: '+11' }), v = view(s, 0);
  assert.equal(v.deck, s.deck.length);
  assert.equal(v.tags, s.tags.length);
  assert.deepEqual([v.undo, view(s, 1).undo, v.seat], [true, false, 0]);
  for (const id of [...s.deck, ...s.tags]) assert.equal(JSON.stringify(v).includes(`"${id}"`), false, `${id} is still a secret`);
  assert.deepEqual([v.players, v.row, v.orders, v.coins], [s.players, s.row, s.orders, s.coins]);
  assert.deepEqual(v, JSON.parse(JSON.stringify(v)));
});

// ---------------------------------------------------------------- whole games

/** Any move that is allowed. Orders are delivered when they can be, or else it would take for ever. */
function anyMove(s, rng) {
  const me = s.players[s.turn], left = (spices) => { const drop = [0, 0, 0, 0]; for (let over = pieces(spices) - ROOM; over > 0; over--) { const k = rng.pick([0, 1, 2, 3].filter((i) => spices[i] > drop[i])); drop[k]++; } return drop; };
  const ready = s.orders.map((id, slot) => ({ id, slot })).filter((o) => canDeliver(me.spices, o.id));
  if (ready.length && rng.int(4)) return { type: 'deliver', slot: rng.pick(ready).slot };
  const fresh = me.cards.filter((c) => !c.used && canUse(me.spices, c.id));
  if (s.row.length && me.cards.length < 12 && rng.int(5) === 0) {
    const slot = rng.int(Math.min(s.row.length, pieces(me.spices) + 1)), purse = rng.shuffle(me.spices.flatMap((n, k) => Array(n).fill(k))), pay = purse.slice(0, slot), now = me.spices.map((n, k) => n - pay.filter((x) => x === k).length + s.row[slot].on[k]);
    return { type: 'buy', slot, pay, drop: left(now) };
  }
  if (!fresh.length || (me.cards.some((c) => c.used) && rng.int(8) === 0)) return { type: 'rest' };
  const { id } = rng.pick(fresh), c = CARDS[id];
  if (c.kind === 'take') return { type: 'play', card: id, drop: left(me.spices.map((n, k) => n + c.get[k])) };
  if (c.kind === 'trade') { const often = 1 + rng.int(times(me.spices, c)); return { type: 'play', card: id, times: often, drop: left(me.spices.map((n, k) => n + often * (c.get[k] - c.give[k]))) }; }
  const ups = [];
  for (let i = 0, now = me.spices; i < c.steps; i++) { const can = [0, 1, 2].filter((k) => now[k]); if (!can.length) break; ups.push(rng.pick(can)); now = raised(me.spices, ups); }
  return { type: 'play', card: id, ups };
}

/** Cards, orders and coins are only ever moved around. */
function invariants(s) {
  const cards = [...s.row.map((c) => c.id), ...s.deck, ...s.players.flatMap((p) => p.cards.map((c) => c.id).filter((id) => !FIRST.includes(id)))];
  assert.deepEqual(cards.sort(), [...TRADERS].sort());
  const orders = [...s.orders, ...s.tags, ...s.players.flatMap((p) => p.done.map((d) => d.id))];
  assert.deepEqual(orders.sort(), Object.keys(ORDERS).sort());
  const coins = s.players.flatMap((p) => p.done.map((d) => d.coin)), n = s.players.length;
  assert.deepEqual(s.coins, [2 * n - coins.filter((c) => c === GOLD).length, 2 * n - coins.filter((c) => c === SILVER).length]);
  for (const p of s.players) {
    assert.ok(p.spices.length === 4 && p.spices.every((x) => Number.isInteger(x) && x >= 0) && sum(p.spices) <= ROOM, `carries ${p.spices}`);
    assert.deepEqual(p.cards.slice(0, 2).map((c) => c.id), FIRST);
  }
  assert.ok(s.row.length === Math.min(ROW, s.row.length + s.deck.length) && s.orders.length === Math.min(TAGS, s.orders.length + s.tags.length));
}

test('whole games at random: nobody is ever stuck, nothing gets lost, and they end', () => {
  let ended = 0;
  for (let g = 0; g < 60; g++) {
    const rng = createRng(`walk${g}`), seats = 2 + (g % 3);
    let s = freeze(start(seats, { seed: g, game: g % 4 ? 'short' : 'full', startingSeat: g % seats })), turns = 0;
    for (; !s.over && turns < 4000; turns++) {
      if (g % 5 === 0 && rng.int(30) === 0) { const seat = rng.int(seats); s = freeze(away(s, seat, !s.away[seat], { now: 0 })); if (s.over) break; }
      if (s.away[s.turn]) { assert.ok(s.away.every(Boolean), 'it waits only when nobody is there'); s = freeze(away(s, rng.int(seats), false, { now: 0 })); continue; }
      const a = anyMove(s, rng), seat = s.turn, next = freeze(act(s, a));
      assert.notEqual(next, s, `refused: ${JSON.stringify(a)} for ${text(s.players[seat].spices)}`);
      assert.equal(next.last.n, s.last.n + 1);
      if (rng.int(6) === 0 && next.undo) { const back = act(next, { type: 'undo' }, seat); assert.deepEqual([back.players, back.row, back.orders, back.turn], [s.players, s.row, s.orders, seat]); }
      s = next;
      if (turns % 7 === 0) invariants(s);
    }
    invariants(s);
    if (s.over) {
      ended++;
      const { winner, ranking, scores } = s.over;
      assert.equal(ranking[0], winner);
      assert.deepEqual([...ranking].sort(), scores.map((_, i) => i));
      for (let i = 1; i < ranking.length; i++) assert.ok(scores[ranking[i - 1]].sum >= scores[ranking[i]].sum);
      assert.ok(s.players[s.finale].done.length >= s.goal);
    }
  }
  assert.ok(ended >= 55, `${ended} of 60 came to an end`);
});

// ---------------------------------------------------------------- what the page makes of it

/** Some tables from a game at random, each as the page of one player gets it. */
function* seen(seed, seats, game = 'short') {
  const rng = createRng(`seen${seed}`);
  let s = start(seats, { seed, game, startingSeat: seed % seats });
  for (let turns = 0; !s.over && turns < 900; turns++) {
    if (turns % 9 === 0 || s.last.type === 'deliver') yield JSON.parse(JSON.stringify(view(s, turns % seats)));
    s = s.away[s.turn] ? away(s, s.turn, false) : rng.int(60) === 0 ? away(s, rng.int(seats), true) : act(s, anyMove(s, rng));
  }
  yield JSON.parse(JSON.stringify(view(s, 0)));
}

test('the page takes every honest table as it is', () => {
  let looked = 0, ends = 0;
  for (let seed = 0; seed < 12; seed++) for (const v of seen(seed, 2 + (seed % 3))) {
    const got = vet(v, v.players.length), events = (e) => e && Object.fromEntries(['type', 'card', 'order', 'slot', 'coin', 'times', 'ups', 'pay', 'drop', 'got', 'back', 'what'].filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
    looked++;
    for (const key of ['first', 'turn', 'goal', 'row', 'orders', 'deck', 'tags', 'coins', 'away', 'finale', 'undo']) assert.deepEqual(got[key], v[key], key);
    v.players.forEach((p, i) => {
      assert.deepEqual([got.players[i].spices, got.players[i].cards, got.players[i].done], [p.spices, p.cards, p.done]);
      const want = events(p.did);
      if (want) for (const k of Object.keys(want)) assert.deepEqual(got.players[i].did[k], want[k], `did.${k}`); else assert.equal(got.players[i].did, null);
    });
    assert.deepEqual([got.last.n, got.last.seat, got.last.type], [v.last.n, v.last.seat, v.last.type]);
    assert.deepEqual(got.over?.ranking, v.over?.ranking);
    if (v.over) { ends++; assert.equal(got.over.winner, v.over.winner); }
    assert.ok(typeof eventWords(got.last) === 'string');
  }
  assert.ok(looked > 100 && ends > 5, `${looked} tables, ${ends} ends`);
});

/** What the drawing relies on, whatever was sent. */
function drawable(v, seats) {
  const count = (list, max) => { assert.ok(Array.isArray(list) && list.length === 4 && list.every((n) => Number.isInteger(n) && n >= 0) && sum(list) <= max, `spices ${list}`); };
  const event = (e) => {
    assert.ok(typeof e.type === 'string' && Number.isInteger(e.seat) && e.seat >= 0 && e.seat < seats);
    if (['play', 'buy'].includes(e.type)) assert.ok(Object.hasOwn(CARDS, e.card)); if (e.type === 'deliver') assert.ok(Object.hasOwn(ORDERS, e.order));
    assert.ok([0, 1, 3].includes(e.coin) && e.ups.length <= 6 && e.pay.length <= ROW && e.times >= 1 && e.times <= ROOM);
    count(e.drop, 160);
    assert.equal(typeof eventWords(e), 'string');
  };
  const unique = (ids) => assert.equal(new Set(ids).size, ids.length);
  assert.ok(v.row.length <= ROW && v.row.every((c) => Object.hasOwn(CARDS, c.id))); v.row.forEach((c) => count(c.on, 160)); unique(v.row.map((c) => c.id));
  assert.ok(v.orders.length <= TAGS && v.orders.every((id) => Object.hasOwn(ORDERS, id))); unique(v.orders);
  assert.equal(v.players.length, seats);
  for (const p of v.players) {
    count(p.spices, ROOM); unique(p.cards.map((c) => c.id)); unique(p.done.map((o) => o.id));
    assert.ok(p.cards.length <= 60 && p.cards.every((c) => Object.hasOwn(CARDS, c.id) && typeof c.used === 'boolean') && p.done.length <= 12 && p.done.every((o) => Object.hasOwn(ORDERS, o.id) && [0, 1, 3].includes(o.coin)));
    if (p.did) event(p.did);
    assert.ok(Number.isInteger(totals(p).sum));
  }
  for (const seat of [v.first, v.turn]) assert.ok(Number.isInteger(seat) && seat >= 0 && seat < seats);
  assert.ok(Number.isInteger(v.goal) && v.goal >= 1 && v.goal <= 8 && v.away.length === seats && v.away.every((x) => typeof x === 'boolean') && typeof v.undo === 'boolean');
  if (v.over) assert.deepEqual([...v.over.ranking].sort(), Array.from({ length: seats }, (_, i) => i));
  assert.ok(Number.isInteger(v.last.n)); event(v.last);
}

test('the page draws something harmless, whatever the host sends', () => {
  const JUNK = [null, undefined, '', '<img src=x onerror=alert(1)>', '__proto__', 'constructor', 'toString', -1, 1e9, 1.5, NaN, Infinity, true, false, [], {}, [[]], { length: 1e9 }, Array(5000).fill('4>33'), Array(5000).fill({ id: '4>33', used: 1, on: Array(9).fill(1e9), coin: 3 }), '4>33', '1234', { id: '__proto__' }];
  for (const any of JUNK) for (const seats of [2, 3, 4]) drawable(vet(any, seats), seats);
  const rng = createRng('junk'), tables = [...seen(3, 2), ...seen(4, 3), ...seen(5, 4)];
  /** The same table with a few of its parts, however deep, turned into something else. */
  const spoil = (v, chance) => (rng.next() < chance ? rng.pick(JUNK) : Array.isArray(v) ? v.map((x) => spoil(x, chance)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, chance)])) : v);
  for (let i = 0; i < 3000; i++) { const v = rng.pick(tables), seats = v.players.length; drawable(vet(spoil(v, [0.02, 0.1, 0.4][i % 3]), seats), seats); }
});

test('the words: every card, order and event can be read out', () => {
  assert.equal(goodsWords([2, 1, 0, 0]), '2 mustard and 1 chilli');
  assert.equal(goodsWords([1, 2, 3, 4]), '1 mustard, 2 chillies, 3 bay and 4 cloves');
  assert.equal(cardWords('+112'), 'Take 2 mustard and 1 chilli');
  assert.equal(cardWords('^3'), 'Raise spices, 3 steps in all');
  assert.equal(cardWords('11>22'), 'Trade 2 mustard for 2 chillies, as often as you like');
  assert.equal(orderWords('1234', 3), `${ORDERS['1234'].points} points and a gold coin, 3 points for 1 mustard, 1 chilli, 1 bay and 1 clove`);
  for (const id of Object.keys(CARDS)) assert.match(cardWords(id), /^(Take|Trade|Raise) [\w ,]+$/);
  assert.equal(eventWords({ type: 'play', card: '^2', ups: [0, 1] }), 'raised mustard and chilli');
  assert.equal(eventWords({ type: 'play', card: '11>22', times: 3 }), 'traded 2 mustard for 2 chillies, 3 times');
  assert.equal(eventWords({ type: 'rest', back: 1 }), 'rested. 1 card back');
});
