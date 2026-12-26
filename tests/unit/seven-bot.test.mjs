// Seven or Bust, the bot: whole matches come to an end, it knows only what everybody may see, and it does what a friend at the table would do.
import test from 'node:test';
import assert from 'node:assert/strict';
import bot from '../../js/games/seven/bot.js';
import game from '../../js/games/seven/index.js';
import { FLIP_THREE, FREEZE, SECOND_CHANCE, canStay, points } from '../../js/games/seven/logic.js';
import { costOf, playOut } from './bot-play.mjs';

const { logic } = game;
/** A person on a seat: somebody has to end the break between two rounds, and no bot does. */
const person = (play) => (state, seat, ctx) => (state.phase === 'pause' ? { action: { type: 'next', n: state.last.n }, after: 3000 } : play(state, seat, ctx));
/** Takes a card or stays as chance will have it, but does nothing absurd: it wants ten points, and with a Second Chance it goes on. */
function careless(state, seat, { random }) {
  const { phase, turn, ask, hands, last: { n } } = state;
  if (phase !== 'play' || (ask?.seat ?? turn) !== seat) return null;
  if (ask) return { action: { type: 'give', to: ask.to[Math.floor(random() * ask.to.length)], n }, after: 0 };
  return { action: { type: !canStay(state, seat) || hands[seat].chance || points(hands[seat]) < 10 || random() < .5 ? 'card' : 'stay', n }, after: 0 };
}

const hand = (cards = [], more = {}) => ({ cards, extras: [], chance: false, kept: [], got: [], double: null, out: null, ...more });
/** A table on which seat 0 has the turn, or has to give a special card to somebody. */
function table(hands, { score = hands.map(() => 0), card = null, goal = 200 } = {}) {
  const inside = hands.flatMap((h, seat) => (h.out ? [] : [seat])), to = inside.filter((seat) => card !== SECOND_CHANCE || (seat && !hands[seat].chance));
  return { seats: hands.length, goal, round: 3, first: 0, phase: 'play', turn: 0, ask: card && { seat: 0, card, to }, hands, score, won: null, left: Array(22).fill(3), away: hands.map(() => false), winner: null,
    last: { n: 7, type: 'card', seat: 1, at: 0, steps: [{ k: 'card', seat: 1, card: 5, as: 'new' }] } };
}
/** What it does, whatever chance says: the different answers to a hundred questions. */
const does = (...args) => [...new Set(Array.from({ length: 100 }, (_, i) => { const { action } = bot(table(...args), 0, { random: () => i / 100 }); return action.type === 'give' ? action.to : action.type; }))].sort();

test('whole matches of two, three and four come to an end, without a move that is not allowed', () => {
  const results = [2, 3, 4].flatMap((seats) => [100, 200].flatMap((goal) => [1, 2, 3].map((seed) => {
    const r = playOut({ logic, bots: [person(bot), ...Array(seats - 1).fill(bot)], options: { goal: String(goal) }, seed, startingSeat: seed % seats });
    assert.ok(r.over && !r.stuck && !r.refused.length, `${seats} seats to ${goal}, match ${seed}`);
    return r;
  })));
  const { average, asked } = costOf(results);
  assert.ok(asked > 1000 && average < 5, `${average} ms for a question`);
});

test('it is better than somebody careless', () => {
  let won = 0;
  for (let i = 0; i < 60; i++) if (playOut({ logic, bots: i % 2 ? [person(careless), bot] : [person(bot), careless], seed: `c${i}` }).state.winner === i % 2) won++;
  assert.ok(won > 36, `won ${won} of 60`);
});

test('it acts only when it has the turn, and the break between two rounds is for people', () => {
  const state = table([hand([5]), hand([9, 12]), hand([3])]), ctx = { random: () => .5 };
  assert.deepEqual([0, 1, 2].map((seat) => bot(state, seat, ctx)?.action.type ?? null), ['card', null, null]);
  assert.deepEqual([0, 1, 2].map((seat) => bot({ ...state, phase: 'pause', turn: null }, seat, ctx)), [null, null, null]);
  assert.deepEqual([0, 1, 2].map((seat) => bot({ ...state, ask: { seat: 2, card: FREEZE, to: [0, 1, 2] } }, seat, ctx)?.action.type ?? null), [null, null, 'give']);
});

test('how many of each card are in the pile it does not look up', () => {
  playOut({ logic, bots: [person(bot), bot, bot], seed: 'same', watch: ({ before, seat }) => {
    const seen = logic.view(before, seat), ask = (state) => bot(state, seat, { random: () => .5 });
    assert.deepEqual(ask({ ...seen, left: seen.left.map(() => 0) }), ask(seen));
  } });
});

test('one more card, or stay: it goes by what lies in front of it', () => {
  assert.deepEqual(does([hand(), hand([4])]), ['card'], 'nobody can stay with nothing');
  assert.deepEqual(does([hand([12]), hand([4])]), ['card']);
  assert.deepEqual(does([hand([1, 2, 3, 4]), hand([4])]), ['card'], 'four low numbers are hardly a danger');
  assert.deepEqual(does([hand([12, 11, 10]), hand([4])]), ['stay'], 'three high ones are');
  assert.deepEqual(does([hand([12, 11, 10, 9], { chance: true }), hand([4])]), ['card'], 'a Second Chance saves it');
  assert.deepEqual(does([hand([0, 1, 2, 3, 4, 7]), hand([4])]), ['card'], 'the seventh number brings 15 more');
  assert.deepEqual(does([hand([12, 10, 4]), hand([5])]), ['card', 'stay'], 'about the same: not always the same answer');
});

test('it does not stay to watch somebody else win, and stays when that wins the match', () => {
  assert.deepEqual(does([hand([12, 11, 10]), hand([12, 8], { out: 'stay' })], { score: [150, 185] }), ['card'], '183 against 205');
  assert.deepEqual(does([hand([12, 3]), hand([12, 8])], { score: [190, 150] }), ['stay'], '205 against 170');
});

test('a Freeze goes to whoever is ahead and has little to keep, but nobody shall win by it', () => {
  assert.deepEqual(does([hand([5]), hand([6]), hand([8]), hand([2])], { card: FREEZE, score: [90, 40, 120, 60] }), [2]);
  assert.deepEqual(does([hand([5]), hand([6]), hand([12, 9]), hand([2])], { card: FREEZE, score: [90, 40, 185, 60] }), [3]);
  assert.deepEqual(does([hand([5]), hand([6]), hand([12, 11]), hand([2])], { card: FREEZE }), [1, 3], 'nobody is ahead: not to whoever would keep 23 points');
});

test('a Flip Three goes to itself while there is nothing to lose, otherwise to whoever can lose the most', () => {
  assert.deepEqual(does([hand([5]), hand([6, 12]), hand([8])], { card: FLIP_THREE }), [0]);
  assert.deepEqual(does([hand([5, 9]), hand([6, 12, 10]), hand([8])], { card: FLIP_THREE }), [1]);
  assert.deepEqual(does([hand([5, 9]), hand([6, 12, 10], { chance: true }), hand([8, 11])], { card: FLIP_THREE }), [2], 'not to somebody with a Second Chance');
  assert.deepEqual(does([hand([5, 9]), hand([6, 12, 10]), hand([8])], { card: FLIP_THREE, score: [0, 20, 195] }), [2], 'above all to somebody who would win');
});

test('a Second Chance too many goes to whoever is last', () => {
  assert.deepEqual(does([hand([5], { chance: true }), hand([6]), hand([8]), hand([3])], { card: SECOND_CHANCE, score: [90, 80, 20, 140] }), [2]);
});
