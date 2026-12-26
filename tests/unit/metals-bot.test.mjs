import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import bot from '../../js/games/metals/bot.js';
import * as logic from '../../js/games/metals/logic.js';
import { choices } from './metals-bot.mjs';
import { costOf, duel, playOut } from './bot-play.mjs';

const { JELLY, PRICES, setup, view } = logic;
const ask = (state, seat = state.turn, row = 'row') => bot(JSON.parse(JSON.stringify(view(state, seat))), seat, { random: createRng(row).next, options: {}, now: 0, since: 0 });
/** The bot leaves the button for the next round to the person, so in these matches somebody has to press it. */
const pressing = (b) => (v, seat, more) => (v.tally && !v.over ? (seat ? null : { action: { type: 'next', n: v.last.n }, after: 0 }) : b(v, seat, more));
/** Somebody who knows the rules and has no idea: any kind of move, and for that the most natural example. */
const weak = (v, seat, { random }) => { if (v.over || v.tally || v.turn !== seat) return null; const all = Object.values(choices(v)); return { action: { ...all[Math.floor(random() * all.length)], n: v.last.n }, after: 0 }; };
/** A round that has just begun, with other cards. The bot has the first turn. */
const table = ({ hand = [], jellies = 0, market = [], ...rest }) => { const s = setup({ seed: 'table', options: { match: 'one' }, startingSeat: 0 }); return { ...s, hands: [hand, s.hands[1]], jellies: [jellies, s.jellies[1]], market, ...rest }; };

test('whole matches end, over one round and over three, and no move is ever refused', () => {
  for (const match of ['one', 'three']) for (let g = 0; g < 4; g++) {
    const r = playOut({ logic, bots: [pressing(bot), pressing(bot)], options: { match }, seed: `whole ${g}`, startingSeat: g % 2 });
    assert.ok(r.over && !r.stuck, `${match}, ${g}: it never ends`);
    assert.deepEqual(r.refused, []);
    assert.ok(r.moves < 220, `${match}, ${g}: ${r.moves} moves`);
  }
});

test('the same position gets the same answer, and what it cannot see changes nothing', () => {
  let looked = 0;
  playOut({ logic, bots: [bot, bot], options: { match: 'one' }, seed: 'same', watch: ({ before: s, seat }) => {
    looked++;
    const rng = createRng(`hidden ${looked}`), pile = rng.shuffle([...s.deck, ...s.hands[1 - seat]].filter((c) => c !== JELLY)), theirs = pile.splice(0, s.hands[1 - seat].length);
    const other = { ...s, deck: rng.shuffle([...pile, ...s.deck.filter((c) => c === JELLY)]), hands: seat ? [theirs, s.hands[1]] : [s.hands[0], theirs], bonuses: Object.fromEntries(Object.entries(s.bonuses).map(([k, list]) => [k, rng.shuffle(list)])) }, first = ask(s, seat);
    assert.deepEqual(ask(s, seat), first);
    assert.deepEqual(ask(other, seat), first);
    assert.equal(ask(s, 1 - seat), null, 'it is not their turn');
  } });
  assert.ok(looked > 12);
});

test('how a round has ended stays there until the person goes on', () => {
  const r = playOut({ logic, bots: [bot, bot], seed: 'tally' });
  assert.ok(r.stuck && r.state.tally && !r.state.over);
});

test('large sets are sold, precious metals are taken, and jellyfish and what goes with nothing are given for them', () => {
  const five = ask(table({ hand: Array(5).fill('titanium'), market: [JELLY, 'copper', 'copper', 'cobalt', JELLY] })).action;
  assert.deepEqual([five.type, five.metal, five.count], ['sell', 'titanium', 5]);
  const gold = ask(table({ hand: ['copper', 'cobalt', 'iridium'], market: ['copper', 'iridium', JELLY, 'copper', 'titanium'] })).action;
  assert.deepEqual([gold.type, gold.slot], ['take', 1]);
  const many = ask(table({ hand: ['copper', 'cobalt', 'gold'], jellies: 3, market: ['gold', 'gold', 'gold', 'copper', JELLY] })).action;
  assert.equal(many.type, 'swap');
  assert.deepEqual(many.slots.slice().sort(), [0, 1, 2]);
  // Three gold are better than three jellyfish, and for that it gives the two metals that bring least.
  const third = ask(table({ hand: ['copper', 'cobalt', 'titanium', 'gold', 'iridium'], market: [JELLY, JELLY, JELLY, 'gold', 'gold'] })).action;
  assert.deepEqual([third.type, third.slots, third.give.slice().sort()], ['swap', [3, 4], ['cobalt', 'copper']]);
});

test('it waits for a third card of a common metal, and gives neither precious ones away nor three of a kind', () => {
  const two = ask(table({ hand: ['titanium', 'titanium', 'silver'], market: ['copper', JELLY, 'titanium', 'copper', 'cobalt'] })).action;
  assert.deepEqual([two.type, two.slot], ['take', 2]);
  let swaps = 0;
  for (let g = 0; g < 6; g++) playOut({ logic, bots: [bot, bot], options: { match: 'one' }, seed: `never ${g}`, watch: ({ action }) => { if (action.type === 'swap') { swaps++; for (const m of logic.METALS) assert.ok(action.give.filter((c) => c === m).length <= (logic.PRECIOUS.includes(m) ? 0 : 2), JSON.stringify(action)); } } });
  assert.ok(swaps > 20);
});

test('when the round is about to end it sells what it has', () => {
  const s = table({ hand: ['silver', 'silver', 'copper', 'cobalt'], jellies: 1, market: ['copper', 'cobalt', 'titanium', 'copper', JELLY], prices: { ...PRICES, gold: [], iridium: [], titanium: [1] } });
  assert.equal(ask({ ...s, deck: s.deck.slice(0, 2) }).action.type, 'sell');
  // And a second silver is worth more to it than two jellyfish that will never be the larger group.
  const last = ask(table({ hand: ['cobalt', 'silver', 'iridium'], market: ['silver', 'gold', JELLY, JELLY, 'cobalt'], prices: { ...PRICES, copper: [1], cobalt: [1, 1], titanium: [], silver: [5, 5], gold: [], iridium: [5] } })).action;
  assert.deepEqual([last.type, last.slot], ['take', 0]);
  // What has no price left is no use to anybody.
  for (let i = 0; i < 6; i++) assert.notEqual(ask(table({ market: ['cobalt', 'titanium', 'copper', 'copper', 'cobalt'], prices: { ...PRICES, copper: [], cobalt: [1, 1], gold: [], titanium: [1, 1] } }), 0, `worthless ${i}`).action.slot, 2);
});

test('it takes its time, but never long', () => {
  const r = playOut({ logic, bots: [bot, bot], options: { match: 'one' }, seed: 'pace' }), each = r.lasted / r.moves;
  assert.ok(each > 900 && each < 3200, `${Math.round(each)} ms for each move`);
});

test('it beats somebody without a plan, and thinks quickly', () => {
  const score = (s, seat) => (s.over ? (s.over.winner === seat ? 2 : s.over.winner === null ? 1 : 0) : -1), d = duel({ mine: bot, theirs: weak, games: 20, score, logic, options: { match: 'one' } });
  assert.ok(d.share >= 0.75, `it wins only ${Math.round(100 * d.share)} %`);
  assert.equal(d.stuck + d.refused, 0);
  assert.ok(costOf([playOut({ logic, bots: [bot, bot], options: { match: 'one' }, seed: 'time' })]).average < 25);
});
