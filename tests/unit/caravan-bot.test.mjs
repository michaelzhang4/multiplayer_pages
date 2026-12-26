import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import bot from '../../js/games/caravan/bot.js';
import { CARDS, goods, pieces } from '../../js/games/caravan/cards.js';
import * as logic from '../../js/games/caravan/logic.js';
import { options } from '../../dev/caravan-bots.mjs';
import { costOf, duel, playOut } from './bot-play.mjs';

const { away, reduce, setup, view } = logic;
const ask = (state, seat = state.turn, row = 'row') => bot(JSON.parse(JSON.stringify(view(state, seat))), seat, { random: createRng(row).next, options: {}, now: 0, since: 0 });

/** Somebody who knows the rules and has no idea: anything at random that is not absurd. Cards are used as fully as they can be, and nothing is thrown away without need. */
function weak(v, seat, { random }) {
  if (v.over || v.turn !== seat) return null;
  const me = v.players[seat], all = options(v, seat), used = me.cards.filter((c) => c.used).length;
  const sound = all.filter(({ action: a }) => {
    if (a.type === 'deliver') return true;
    if (a.type === 'rest') return used * 2 >= me.cards.length;
    if (a.type === 'buy') return a.slot < 4 && me.cards.length < 10 && !pieces(a.drop);
    const c = CARDS[a.card];
    return pieces(a.drop) < 2 && (c.kind !== 'trade' || a.times === logic.times(me.spices, c)) && (c.kind !== 'raise' || a.ups.length === c.steps);
  });
  const orders = sound.filter((o) => o.action.type === 'deliver'), from = orders.length ? orders : sound.length ? sound : all;
  return { action: { ...from[Math.floor(random() * from.length)].action, n: v.last.n }, after: 0 };
}

/** A table for two from short codes. The bot sits on the first seat, and it is its turn. A star is a used card, and behind a stroke is what lies on a trader. */
function table({ bag = '', hand = '+11 ^2', theirs = '', row = '3>22 +4 4>222 ^3 +22 +3', orders = '1122 2222 3333 4444 1234', done = ['', ''], ...rest }) {
  const s = setup({ seed: 'table', options: {}, startingSeat: 0, seats: 2 }), won = (list) => list.split(' ').filter(Boolean).map((id) => ({ id, coin: 0 }));
  return {
    ...s, ...rest, turn: 0, row: row.split(' ').filter(Boolean).map((code) => { const [id, on = ''] = code.split('/'); return { id, on: goods(on) }; }), orders: orders.split(' '),
    players: s.players.map((p, i) => ({ ...p, spices: goods(i ? theirs : bag), done: won(done[i]), ...(i ? {} : { cards: hand.split(' ').map((c) => ({ id: c.replace('*', ''), used: c.endsWith('*') })) }) })),
  };
}

test('whole matches with two, three and four seats end, and no move is ever refused', () => {
  for (const seats of [2, 3, 4]) for (const game of ['full', 'short']) {
    const r = playOut({ logic, bots: Array(seats).fill(bot), options: { game }, seed: `whole ${seats}`, startingSeat: seats - 1 });
    assert.ok(r.over && !r.stuck, `${seats} seats, ${game}: it never ends`);
    assert.deepEqual(r.refused, []);
    assert.ok(r.moves < 90 * seats, `${seats} seats, ${game}: ${r.moves} moves`);
  }
});

test('the same position gets the same answer, and what lies hidden in the piles changes nothing', () => {
  let looked = 0;
  playOut({ logic, bots: [bot, bot, bot], seed: 'same', watch: ({ before: s, seat }) => {
    if (looked++ % 9) return;
    const other = { ...s, deck: createRng('deck').shuffle(s.deck), tags: createRng('tags').shuffle(s.tags), undo: null }, first = ask(s, seat);
    assert.deepEqual(ask(s, seat), first);
    assert.deepEqual(ask(other, seat), first);
    for (let k = 0; k < 3; k++) if (k !== s.turn) assert.equal(ask(s, k), null, 'it is not their turn');
  } });
  assert.ok(looked > 60);
});

test('it goes on when somebody leaves and comes back', () => {
  let s = setup({ seed: 'away', options: {}, seats: 3 });
  for (let i = 0; i < 400 && !s.over; i++) {
    if (i === 30) s = away(s, 1, true);
    if (i === 90) s = away(s, 1, false);
    const next = reduce(s, ask(s, s.turn, `row ${i}`).action, { seat: s.turn, now: 0 });
    assert.notEqual(next, s, `refused at ${i}`);
    s = next;
  }
  assert.ok(s.over);
});

test('it delivers what it can, and in the last round it takes what counts', () => {
  assert.deepEqual(ask(table({ bag: '112234', orders: '3333 1122 1234 4444 2222' })).action.type, 'deliver');
  const last = { finale: 1, done: ['', '1122 11122 1133 2222 11222 1124'] }, hard = '3333 4444 1234 2222 22222';
  assert.equal(ask(table({ ...last, bag: '1122', orders: '1122 3333 4444 1234 2222' })).action.slot, 0);
  assert.equal(ask(table({ ...last, bag: '1', hand: '+11 +22 ^2', orders: hard })).action.card, '+22', 'mustard counts nothing at the end');
  assert.equal(ask(table({ ...last, bag: '1', hand: '+11* +22 ^2* 3>22* 4>33* +4* +3* 11>3*', orders: hard })).action.card, '+22', 'and neither does a rest');
});

test('it does not end a game that somebody else would win', () => {
  const five = '1122 11122 1133 2222 11222', orders = '1124 3333 4444 1234 22222';
  const behind = ask(table({ bag: '1124', orders, done: [five, '44444 123444 1144'] })).action, hopeless = ask(table({ bag: '1124', orders, done: [five, '44444 123444 223344 33444'] })).action, ahead = ask(table({ bag: '1124', orders, done: [five, '1122'] })).action;
  assert.notEqual(behind.type, 'deliver', '49 points against 50, a better order could still win');
  assert.equal(ahead.type, 'deliver');
  assert.equal(hopeless.type, 'deliver', 'no order is worth that much, so it does not keep anybody waiting');
});

test('it pays with what it needs least, and leaves that behind too', () => {
  const pays = (orders) => { const { action: a } = ask(table({ bag: '1122', hand: '44>12333 33>44', row: '2>111 +1111/22', orders })); return [a.type, a.slot, ...a.pay ?? []]; }, leaves = (bag, orders) => ask(table({ bag, hand: '+4 ^2*', row: '', orders })).action;
  assert.deepEqual(pays('2244 2233 2234 33333 3344'), ['buy', 1, 0], 'mustard is the cheapest');
  assert.deepEqual(pays('1144 1133 11444 33333 3344'), ['buy', 1, 1], 'but not when the order wants mustard');
  assert.deepEqual(leaves('1112222222', '2244 2234 2233 1234 1334').drop, [1, 0, 0, 0]);
  assert.deepEqual(leaves('1122222222', '1144 1133 1124 1234 1334').drop, [0, 1, 0, 0]);
});

test('it collects traders first, mostly those that cost nothing', () => {
  const took = [0, 0], paid = [0, 0], turns = [0, 0];
  playOut({ logic, bots: [bot, bot], seed: 'start', watch: ({ seat, action: a }) => { if (turns[seat]++ < 8 && a.type === 'buy') { took[seat]++; paid[seat] += a.slot; } } });
  for (const seat of [0, 1]) assert.ok(took[seat] >= 4 && paid[seat] <= 4, `seat ${seat} took ${took[seat]} in its first eight turns and paid ${paid[seat]}`);
});

test('it rests sooner when a used card would complete an order, or when it can play none of the others', () => {
  const at = (first, orders) => ask(table({ bag: '24444', hand: `${first} ^2* 11111>44* 11111>333* 22>1113* 1111>33* 222>333 33>44 113>44 111>23 222>44`, orders, done: ['1122 1133 2222', '1122 1133'] })).action.type, other = '3333 1122 22244 223344 22233';
  assert.equal(at('+11', '3333 44444 22244 223344 22233'), 'rest', 'the upgrade makes five cardamoms of it');
  assert.equal(at('+11', other), 'play');
  assert.equal(at('+11*', other), 'rest');
});

test('it does not sit on the dearest spice when nobody wants it', () => {
  // Two of them once went on like this for ever, both with ten cardamoms.
  const { action: a } = ask(table({ bag: '4444444444', hand: '+11* ^2* 4>33 33>44 33>11222 33>224 +3 4>1122 222>1133 44>12333', row: '', orders: '2222 112233 22233 11333 33333', done: ['1122 1133', '1122 1133 2222 11222'] }));
  assert.ok(a.type === 'play' && CARDS[a.card].give[3], JSON.stringify(a));
  // And one of them would not throw a cardamom away for the mustard it lacked, though that made an order of twenty points.
  const { action: b } = ask(table({ bag: '2344444444', hand: '+11 ^2* 11111>333 4>1113 4>33 +12 333>444 3>122 +22 22>33 44>12333 +1111 222>1133 11>22', orders: '122234 1124 1334 11144 123444', done: ['1144 123334', '223344'] }));
  assert.ok(['+11', '+12', '+1111'].includes(b.card) && b.drop, JSON.stringify(b));
});

test('it takes its time, but never long, and never moves while the last move is still shown', () => {
  const r = playOut({ logic, bots: [bot, bot], seed: 'pace' }), each = r.lasted / r.moves;
  assert.ok(each > 900 && each < 2500, `${Math.round(each)} ms for each move`);
  const four = playOut({ logic, bots: [bot, bot, bot, bot], seed: 'pace' });
  assert.ok(four.lasted / four.moves < each, 'with four it goes quicker');
});

test('it beats somebody without a plan, and thinks quickly', () => {
  const score = (s, seat) => (s.over ? -s.over.ranking.indexOf(seat) : -9), d = duel({ mine: bot, theirs: weak, games: 12, score, logic });
  assert.ok(d.share >= 0.75, `it wins only ${Math.round(100 * d.share)} %`);
  assert.equal(d.stuck + d.refused, 0);
  assert.ok(costOf([playOut({ logic, bots: [bot, bot, bot, bot], seed: 'time' })]).average < 25);
});
