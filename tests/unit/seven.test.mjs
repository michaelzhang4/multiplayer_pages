// Seven or Bust: every rule and every special case, with piles that are stacked for it, and thousands of games played at random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { BONUS, COPIES, FLIP_THREE, FREEZE, GOALS, KINDS, SECOND_CHANCE, SEVEN, TWICE, apply, away, canStay, isOver, points, reduce, setup, view } from '../../js/games/seven/logic.js';

// ---------------------------------------------------------------- helpers

const T0 = 1_700_000_000_000; // the host's clock
const P2 = 13, P4 = 14, P6 = 15, P8 = 16, P10 = 17;
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const act = (state, seat, type, more = {}) => freeze(reduce(freeze(state), { type, n: state.last.n, ...more }, { seat, now: T0 }));
const count = (cards) => { const left = Array(KINDS).fill(0); for (const c of cards) left[c]++; return left; };
const ALL = COPIES.flatMap((copies, card) => Array(copies).fill(card));

/** Exactly these cards come next, in this order. Everything else lies on the used cards, or below them if `more` is true. */
function stacked(state, cards, more = true) {
  const rest = [...state.pile, ...state.used], pile = cards.slice().reverse();
  for (const card of cards) { const i = rest.indexOf(card); assert.ok(i >= 0, `card ${card} is not there any more`); rest.splice(i, 1); }
  const next = { ...state, pile: more ? [...rest, ...pile] : pile, used: more ? [] : rest };
  return freeze({ ...next, left: count(next.pile) });
}
/** A game in which the round before the first one has just ended: the next deal gives exactly these cards. */
function deal(cards, { seats = 3, first = 0, score = [], goal = 200, gone = [] } = {}) {
  const s = setup({ seed: 'deal', options: { goal: String(goal) }, startingSeat: 0, seats }), empty = { cards: [], extras: [], chance: false, kept: [], got: [], double: null, out: 'stay' };
  const paused = { ...s, phase: 'pause', turn: null, ask: null, todo: [], first: (first + seats - 1) % seats, hands: Array.from({ length: seats }, () => structuredClone(empty)), pile: ALL.slice(), used: [], left: COPIES.slice(),
    score: Array.from({ length: seats }, (_, i) => score[i] ?? 0), won: Array(seats).fill(0), away: Array.from({ length: seats }, (_, i) => gone.includes(i)) };
  return act(stacked(paused, cards), gone.includes(0) ? 1 : 0, 'next');
}
const steps = (state) => state.last.steps.map(({ k, ...s }) => (k === 'card' ? `${s.seat}:${s.as} ${s.card}` : k === 'give' ? `${s.by}>${s.seat} ${s.card}` : k === 'drop' ? `${s.seat} drops ${s.card}` : k === 'stay' ? `${s.seat} stays` : k === 'end' ? `end ${s.won}` : k));
const holds = (state) => state.hands.flatMap(({ cards, extras, kept, got, chance, double }) => [...cards, ...extras, ...kept, ...got, ...(chance ? [SECOND_CHANCE] : []), ...(double === null ? [] : [double])]);
const everything = (state) => [...state.pile, ...state.used, ...holds(state)].sort((a, b) => a - b);

/** What is always true. */
function sound(state, before = null) {
  assert.deepEqual(everything(state), ALL, 'all 94 cards are there, and no other');
  assert.deepEqual(state.left, count(state.pile), 'the numbers beside the pile are right');
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state, 'plain JSON');
  const { phase, turn, ask, hands, seats, score, won, goal, winner } = state, playing = hands.flatMap((h, s) => (h.out ? [] : [s]));
  for (const h of hands) {
    assert.equal(new Set(h.cards).size, h.cards.length, 'no number twice');
    assert.ok(h.cards.length <= SEVEN && h.got.every((c) => c === FREEZE || c === FLIP_THREE));
    assert.equal(h.out === 'bust', h.double !== null);
    if (h.double !== null) assert.ok(h.cards.includes(h.double));
  }
  if (phase === 'play') {
    assert.equal(won, null);
    assert.ok(playing.length > 0 && hands.every((h) => h.cards.length < SEVEN));
    if (ask) assert.ok(ask.to.length > 1 && ask.to.every((s) => playing.includes(s)) && hands[ask.seat].kept.includes(ask.card) && !state.away[ask.seat]);
    else assert.ok(playing.includes(turn) && state.todo.length === 0 && hands.every((h) => !h.kept.length), 'somebody who is still in has the turn');
  } else {
    assert.deepEqual([turn, ask, state.todo], [null, null, []]);
    assert.deepEqual(won, hands.map(points));
    const best = Math.max(...score), first = score.filter((n) => n === best).length;
    assert.equal(phase === 'over', best >= goal && first === 1);
    assert.equal(winner, phase === 'over' ? score.indexOf(best) : null);
  }
  assert.equal(hands.length, seats);
  if (!before) return state;
  assert.equal(state.last.n, before.last.n + 1);
  // The view gets from one state to the next with the steps alone.
  const table = structuredClone(view(before));
  for (const step of state.last.steps) apply(table, step);
  for (const key of ['hands', 'left', 'score', 'won', 'away', 'winner', 'phase', 'round', 'first']) assert.deepEqual(table[key], state[key], `the steps lead to the same ${key}`);
  return state;
}
const go = (state, seat, type, more) => { const next = act(state, seat, type, more); assert.notEqual(next, state, `${type} of seat ${seat} is allowed`); return sound(next, state); };
const no = (state, seat, type, more) => assert.equal(act(state, seat, type, more), state, `${type} of seat ${seat} is not allowed`);

// ---------------------------------------------------------------- cards and points

test('94 cards: every number as often as its value, one 0, six that change the score, three of each special card', () => {
  assert.equal(ALL.length, 94);
  assert.deepEqual(COPIES, [1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 1, 1, 1, 1, 1, 3, 3, 3]);
  const s = setup({ seed: 1, options: {}, startingSeat: 0, seats: 4 });
  assert.deepEqual(everything(s), ALL);
  assert.deepEqual(setup({ seed: 5, seats: 3 }), setup({ seed: 5, seats: 3 }), 'the same seed deals the same cards');
  assert.notDeepEqual(setup({ seed: 5, seats: 3 }).pile, setup({ seed: 6, seats: 3 }).pile);
});

test('what a hand is worth: numbers, ×2 for the numbers only, then the plus cards, then the bonus', () => {
  const worth = (cards, extras = [], out = 'stay') => points({ cards, extras, out });
  assert.equal(worth([5, 11, 12], [P4]), 32);
  assert.equal(worth([0, 3, 10, 11, 12], [TWICE]), 72);
  assert.equal(worth([0, 3, 10, 11, 12], [P10]), 46);
  assert.equal(worth([10, 5], [TWICE, P4, P10]), 44, 'first twice, then plus');
  assert.equal(worth([10, 5], [P4, P10, TWICE]), 44, 'in whatever order they came');
  assert.equal(worth([], [TWICE]), 0, '×2 alone is worth nothing');
  assert.equal(worth([], [P8]), 8, 'a plus card alone is');
  assert.equal(worth([0, 1, 2, 3, 4, 5, 6]), 21 + BONUS);
  assert.equal(worth([6, 7, 8, 9, 10, 11, 12], [TWICE, P2, P4, P6, P8, P10]), 63 * 2 + 30 + 15, 'the most there is: the bonus is not doubled');
  assert.equal(worth([12, 11], [P10], 'bust'), 0);
  assert.equal(worth([12, 11], [], 'freeze'), 23);
  assert.equal(worth([12, 11], [], 'away'), 23);
  assert.equal(worth([]), 0);
});

// ---------------------------------------------------------------- a round

test('one card each, then in turn: one more card or stay', () => {
  let s = deal([5, 9, 12, /* */ 7, 3, 12], { first: 1 });
  sound(s);
  assert.deepEqual([s.hands.map((h) => h.cards), s.turn, s.round, s.first], [[[12], [5], [9]], 1, 2, 1], 'the first player gets the first card, and the first turn');
  no(s, 0, 'card'); no(s, 2, 'card'); no(s, 0, 'stay'); no(s, 1, 'next'); no(s, 1, 'give', { to: 0 });
  s = go(s, 1, 'card');
  assert.deepEqual([s.hands[1].cards, s.turn], [[5, 7], 2], 'one card, then it is the next one');
  s = go(s, 2, 'stay');
  assert.deepEqual([s.hands[2].out, s.turn], ['stay', 0]);
  s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].cards, s.turn], [[12, 3], 1]);
  s = go(s, 1, 'card'); // a double 12? no: seat 1 has 5 and 7
  assert.deepEqual([s.hands[1].cards, s.turn], [[5, 7, 12], 0], 'whoever has stayed is passed over');
  s = go(s, 0, 'stay');
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'play', 'the last one may go on alone');
  s = go(s, 1, 'stay');
  assert.deepEqual([s.phase, s.won, s.score], ['pause', [15, 24, 9], [15, 24, 9]]);
});

test('the same number twice: out, and nothing for this round', () => {
  let s = deal([5, 9, /* */ 5], { seats: 2, score: [40, 30] });
  s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].out, s.hands[0].double, s.hands[0].cards, s.turn], ['bust', 5, [5], 1]);
  s = go(s, 1, 'stay');
  assert.deepEqual([s.won, s.score], [[0, 9], [40, 39]]);
});

test('zero is a number as well, and there is only one', () => {
  let s = deal([0, 9, /* */ 4], { seats: 2 });
  assert.ok(canStay(s, 0));
  s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].cards, points(s.hands[0])], [[0, 4], 4]);
});

test('plus cards and ×2 never bust and do not count towards seven', () => {
  let s = deal([1, 9, /* */ P2, P4, P6, P8, P10, TWICE, 2, 3, 4, 5, 6], { seats: 2 });
  s = go(s, 0, 'card'); s = go(s, 1, 'stay'); // +2 for the first one, the other one is out
  for (let i = 0; i < 9; i++) s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].cards, s.hands[0].extras.length, s.phase], [[1, 2, 3, 4, 5], 6, 'play']);
  s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].cards.length, s.phase], [6, 'play']);
  assert.equal(points(s.hands[0]), 21 * 2 + 30);
});

test('staying takes a card to stay with', () => {
  let s = deal([FREEZE, /* to seat 1 */ 7, /* */ P4], { seats: 3 });
  assert.deepEqual([s.ask, s.turn], [{ seat: 0, card: FREEZE, to: [0, 1, 2] }, null]);
  s = go(s, 0, 'give', { to: 1 });
  assert.deepEqual([s.hands.map((h) => [h.cards, h.out]), s.turn], [[[[], null], [[], 'freeze'], [[7], null]], 0], 'seat 1 is out before it had a card, and seat 0 has none either');
  assert.equal(canStay(s, 0), false);
  no(s, 0, 'stay');
  s = go(s, 0, 'card'); s = go(s, 2, 'stay');
  assert.ok(canStay(s, 0), 'a plus card is enough');
  s = go(s, 0, 'stay');
  assert.deepEqual(s.won, [4, 0, 7]);
});

test('a Second Chance alone is a card to stay with', () => {
  let s = deal([SECOND_CHANCE, 7], { seats: 2 });
  assert.deepEqual([s.hands[0].chance, s.ask], [true, null], 'whoever gets the first one keeps it, without a question');
  assert.ok(canStay(s, 0));
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  assert.deepEqual(s.won, [0, 7]);
});

test('a used Flip Three alone is a card to stay with', () => {
  let s = deal([FLIP_THREE, /* for themselves */ FREEZE, FREEZE, FREEZE, /* one for everybody else */ 7], { seats: 4 });
  for (const to of [0, 1, 2, 3]) s = go(s, 0, 'give', { to });
  assert.deepEqual([s.hands.map((h) => [h.cards, h.got, h.out]), s.turn], [[[[], [FLIP_THREE], null], [[], [FREEZE], 'freeze'], [[], [FREEZE], 'freeze'], [[], [FREEZE], 'freeze']], 0]);
  assert.ok(canStay(s, 0), 'the rulebook: as long as you have a card in front of you');
  s = go(s, 0, 'stay');
  assert.deepEqual([s.phase, s.won], ['pause', [0, 0, 0, 0]]);
});

test('seven different numbers end the round for everybody, with 15 points more', () => {
  let s = deal([1, 12, 5, /* */ 2, 12, 11, /* */ 3, 4, 5, 6, P10, 7], { score: [0, 0, 100] });
  s = go(s, 0, 'card'); s = go(s, 1, 'card'); s = go(s, 2, 'card');
  assert.deepEqual(s.hands.map((h) => h.out), [null, 'bust', null]);
  s = go(s, 0, 'card'); s = go(s, 2, 'card'); // 3 and 4
  s = go(s, 0, 'card'); // 5
  s = go(s, 2, 'card'); // 6
  s = go(s, 0, 'card'); // +10
  assert.deepEqual([s.hands[0].cards, s.hands[0].extras, s.turn], [[1, 2, 3, 5], [P10], 2]);
  s = go(s, 2, 'card'); // 7
  assert.deepEqual(s.hands[2].cards, [5, 11, 4, 6, 7]);
  s = stacked(s, [8, 9, 10, 0]);
  s = go(s, 0, 'card'); s = go(s, 2, 'card'); s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0].cards.length, s.hands[2].cards.length], [6, 6]);
  s = go(s, 2, 'card');
  assert.deepEqual([s.phase, s.hands[2].cards.length, s.last.steps.at(-1).seven], ['pause', 7, 2]);
  assert.deepEqual(s.won, [1 + 2 + 3 + 5 + 8 + 10 + 10, 0, 5 + 11 + 4 + 6 + 7 + 9 + 0 + 15], 'whoever was still in banks as well, whoever has bust does not');
  assert.deepEqual(s.score, [39, 0, 157]);
});

test('the next round: another one begins, the used cards stay out, and anybody may deal', () => {
  let s = deal([5, 9, 12], { first: 2 });
  s = go(s, 2, 'stay'); s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  const left = s.pile.length;
  no(s, 0, 'card'); no(s, 0, 'stay');
  for (const seat of [0, 1, 2]) assert.notEqual(act(s, seat, 'next'), s);
  s = go(stacked(s, [1, 2, 3]), 1, 'next');
  assert.deepEqual([s.first, s.turn, s.hands.map((h) => h.cards)], [0, 0, [[1], [2], [3]]]);
  assert.equal(s.pile.length, left - 3);
  assert.deepEqual([s.used.length, s.score, s.won], [3, [9, 12, 5], null]);
});

// ---------------------------------------------------------------- Freeze

test('a Freeze: somebody of my choice banks and is out for this round', () => {
  const s = go(deal([5, 9, 12, /* */ FREEZE, 8]), 0, 'card');
  assert.deepEqual([s.ask, s.turn, s.hands[0].kept], [{ seat: 0, card: FREEZE, to: [0, 1, 2] }, 0, [FREEZE]]);
  no(s, 0, 'card'); no(s, 0, 'stay'); no(s, 1, 'card'); no(s, 1, 'give', { to: 1 }); no(s, 0, 'give', { to: 3 }); no(s, 0, 'give', { to: null }); no(s, 0, 'give');
  let t = go(s, 0, 'give', { to: 2 });
  assert.deepEqual([t.hands[2].out, t.hands[2].got, t.hands[0].kept, t.turn], ['freeze', [FREEZE], [], 1]);
  t = go(t, 1, 'card');
  assert.equal(t.turn, 0, 'seat 2 is passed over');
  t = go(t, 0, 'stay'); t = go(t, 1, 'stay');
  assert.deepEqual(t.won, [5, 17, 12], 'but it keeps its points');
  t = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([t.hands[0].out, t.turn], ['freeze', 1], 'it may be me');
});

test('a Freeze can only go to somebody who is still in, and a Second Chance does not help against it', () => {
  let s = deal([5, SECOND_CHANCE, 12, /* */ 5, FREEZE]);
  s = go(s, 0, 'card');
  assert.equal(s.hands[0].out, 'bust');
  s = go(s, 1, 'card');
  assert.deepEqual(s.ask.to, [1, 2]);
  no(s, 1, 'give', { to: 0 });
  s = go(s, 1, 'give', { to: 1 });
  assert.deepEqual([s.hands[1].out, s.hands[1].chance, s.turn], ['freeze', true, 2]);
});

test('the last one who is still in gets it without a question', () => {
  let s = deal([5, 9, /* */ FREEZE], { seats: 2 });
  s = go(s, 0, 'stay');
  s = go(s, 1, 'card');
  assert.deepEqual([steps(s), s.phase, s.won], [[`1:special ${FREEZE}`, `1>1 ${FREEZE}`, 'end 5,9'], 'pause', [5, 9]]);
});

// ---------------------------------------------------------------- Flip Three

test('a Flip Three: three cards for somebody of my choice, then the turn goes on from me', () => {
  let s = go(deal([5, 9, 12, /* */ FLIP_THREE, 1, 2, 3, /* */ 4]), 0, 'card');
  assert.deepEqual(s.ask, { seat: 0, card: FLIP_THREE, to: [0, 1, 2] });
  s = go(s, 0, 'give', { to: 2 });
  assert.deepEqual([s.hands[2].cards, s.hands[2].got, s.turn], [[12, 1, 2, 3], [FLIP_THREE], 1], 'it is the one after me, not after whoever got it');
  s = go(s, 1, 'card');
  assert.deepEqual([s.hands[1].cards, s.turn], [[9, 4], 2]);
});

test('a Flip Three for myself, and for the last one who is still in', () => {
  let s = go(deal([5, 9, /* */ FLIP_THREE, 1, P8, 3], { seats: 2 }), 0, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([s.hands[0].cards, s.hands[0].extras, s.turn], [[5, 1, 3], [P8], 1], 'plus cards count as one of the three');
  s = go(s, 1, 'stay');
  s = go(stacked(s, [FLIP_THREE, 2, 4, 6]), 0, 'card');
  assert.deepEqual([s.ask, s.hands[0].cards, s.turn], [null, [5, 1, 3, 2, 4, 6], 0], 'nobody else is there, so nobody is asked');
});

test('a Flip Three ends with a double, and with seven', () => {
  let s = go(deal([5, 9, /* */ FLIP_THREE, 9, 3, 4], { seats: 2 }), 0, 'card');
  s = go(s, 0, 'give', { to: 1 });
  assert.deepEqual([steps(s), s.hands[1].out, s.pile.at(-1), s.turn], [[`0>1 ${FLIP_THREE}`, '1:double 9'], 'bust', 3, 0], 'the other two cards stay in the pile');

  s = deal([1, 9, /* */ 2, 10, 3, 11, 4, 12, 5, 8, FLIP_THREE, 6, 7, 8], { seats: 2 });
  for (const seat of [0, 1, 0, 1, 0, 1, 0, 1, 0]) s = go(s, seat, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([s.phase, s.hands[0].cards.length, s.pile.at(-1), s.won], ['pause', 7, 8, [28 + 15, 50]]);
});

test('a Second Chance saves from a double during a Flip Three too, also one that has just come', () => {
  let s = go(deal([5, 9, /* */ FLIP_THREE, SECOND_CHANCE, 5, 7, /* */ 3], { seats: 2 }), 0, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([steps(s).slice(1), s.hands[0].cards, s.hands[0].chance, s.hands[0].out, s.turn], [[`0:chance ${SECOND_CHANCE}`, '0:saved 5', '0:new 7'], [5, 7], false, null, 1]);
  assert.ok(s.used.includes(5) && s.used.includes(SECOND_CHANCE), 'both are used up');
});

test('special cards that come during a Flip Three wait until its three cards are there', () => {
  let s = go(deal([5, 9, 12, /* */ FLIP_THREE, FREEZE, FLIP_THREE, 7, /* the second Flip Three */ 1, 2, 3]), 0, 'card');
  s = go(s, 0, 'give', { to: 1 });
  assert.deepEqual([steps(s), s.hands[1].cards, s.hands[1].kept], [[`0>1 ${FLIP_THREE}`, `1:kept ${FREEZE}`, `1:kept ${FLIP_THREE}`, '1:new 7'], [9, 7], [FREEZE, FLIP_THREE]]);
  assert.deepEqual(s.ask, { seat: 1, card: FREEZE, to: [0, 1, 2] }, 'whoever got the Flip Three gives them away, the first one first');
  no(s, 0, 'give', { to: 1 });
  s = go(s, 1, 'give', { to: 1 });
  assert.deepEqual([s.hands[1].out, s.ask], ['freeze', { seat: 1, card: FLIP_THREE, to: [0, 2] }], 'even if they are out by then, as long as they did not bust');
  s = go(s, 1, 'give', { to: 2 });
  assert.deepEqual([s.hands[2].cards, s.turn], [[12, 1, 2, 3], 2], 'and then it goes on after seat 0, who had the turn');
});

test('they are gone if the Flip Three ends with a double or with seven', () => {
  let s = go(deal([5, 9, 12, /* */ FLIP_THREE, FREEZE, 9]), 0, 'card');
  s = go(s, 0, 'give', { to: 1 });
  assert.deepEqual([steps(s).slice(1), s.hands[1].kept, s.ask, s.turn], [[`1:kept ${FREEZE}`, '1:double 9', `1 drops ${FREEZE}`], [], null, 2]);
  assert.ok(s.used.includes(FREEZE));

  s = deal([1, 9, /* */ 2, 10, 3, 11, 4, 12, 5, 8, FLIP_THREE, FREEZE, 6, 7], { seats: 2 });
  for (const seat of [0, 1, 0, 1, 0, 1, 0, 1, 0]) s = go(s, seat, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([s.phase, s.ask, s.hands[0].cards.length, s.hands[1].out], ['pause', null, 7, null], 'nobody is tied off any more');
});

test('a bust with a second Flip Three takes what is still waiting along', () => {
  let s = go(deal([5, 9, /* */ FLIP_THREE, FLIP_THREE, FREEZE, 7, /* */ 5], { seats: 2 }), 0, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([s.ask.card, s.hands[0].kept], [FLIP_THREE, [FLIP_THREE, FREEZE]]);
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([steps(s), s.hands[1].out, s.turn], [[`0>0 ${FLIP_THREE}`, '0:double 5', `0 drops ${FREEZE}`], null, 1]);
});

test('if nobody is left to take it, a special card goes away unused', () => {
  let s = deal([5, 9, /* */ FLIP_THREE, FREEZE, FLIP_THREE, 7], { seats: 2 });
  s = go(s, 0, 'stay');
  s = go(s, 1, 'card');
  assert.deepEqual([steps(s), s.phase, s.won], [[`1:special ${FLIP_THREE}`, `1>1 ${FLIP_THREE}`, `1:kept ${FREEZE}`, `1:kept ${FLIP_THREE}`, '1:new 7', `1>1 ${FREEZE}`, 'end 5,16'], 'pause', [5, 16]], 'a round ends with the Freeze, and nobody pumps any more');
});

// ---------------------------------------------------------------- Second Chance

test('a Second Chance saves from one double: both cards go, the turn is over, and the round goes on', () => {
  let s = deal([5, 9, /* */ SECOND_CHANCE, 1, 5, 2, 5], { seats: 2 });
  s = go(s, 0, 'card'); s = go(s, 1, 'card');
  assert.equal(s.hands[0].chance, true);
  s = go(s, 0, 'card');
  assert.deepEqual([s.hands[0], s.turn], [{ cards: [5], extras: [], chance: false, kept: [], got: [], double: null, out: null }, 1]);
  s = go(s, 1, 'card'); s = go(s, 0, 'card');
  assert.equal(s.hands[0].out, 'bust', 'only once');
});

test('another Second Chance goes to somebody else who has none', () => {
  let s = deal([5, 9, 12, 8, /* */ SECOND_CHANCE, 1, 2, 3, SECOND_CHANCE, SECOND_CHANCE], { seats: 4 });
  for (const seat of [0, 1, 2, 3]) s = go(s, seat, 'card');
  s = go(s, 0, 'card');
  assert.deepEqual([s.ask, s.hands[0].chance, s.hands[0].kept], [{ seat: 0, card: SECOND_CHANCE, to: [1, 2, 3] }, true, [SECOND_CHANCE]]);
  no(s, 0, 'give', { to: 0 });
  s = go(s, 0, 'give', { to: 2 });
  assert.deepEqual([s.hands.map((h) => h.chance), s.turn], [[true, false, true, false], 1]);
  s = go(s, 1, 'card'); s = go(s, 2, 'stay'); s = go(s, 3, 'stay');
  assert.deepEqual(s.hands.map((h) => h.chance), [true, true, true, false]);
});

test('with two players another Second Chance goes to the other one, or away', () => {
  let s = deal([SECOND_CHANCE, 9, /* */ SECOND_CHANCE, 1, SECOND_CHANCE], { seats: 2 });
  s = go(s, 0, 'card');
  assert.deepEqual([steps(s), s.ask, s.hands.map((h) => h.chance)], [[`0:special ${SECOND_CHANCE}`, `0>1 ${SECOND_CHANCE}`], null, [true, true]], 'only one can get it');
  s = go(s, 1, 'card'); s = go(s, 0, 'card');
  assert.deepEqual([steps(s), s.hands.map((h) => h.chance), s.turn], [[`0:special ${SECOND_CHANCE}`, `0 drops ${SECOND_CHANCE}`], [true, true], 1], 'and if they have one, nobody');
});

test('another Second Chance during a Flip Three is given at once, then the Flip Three goes on', () => {
  let s = go(deal([SECOND_CHANCE, 9, 12, /* */ FLIP_THREE, 3, SECOND_CHANCE, 4, /* */ 8]), 0, 'card');
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([steps(s), s.ask], [[`0>0 ${FLIP_THREE}`, '0:new 3', `0:special ${SECOND_CHANCE}`], { seat: 0, card: SECOND_CHANCE, to: [1, 2] }]);
  s = go(s, 0, 'give', { to: 1 });
  assert.deepEqual([steps(s), s.hands[0].cards, s.turn], [[`0>1 ${SECOND_CHANCE}`, '0:new 4'], [3, 4], 1]);
});

// ---------------------------------------------------------------- special cards in the first deal

test('special cards in the first deal are given at once, then the deal goes on', () => {
  let s = deal([5, FLIP_THREE, /* to seat 2 */ 1, 2, 3, /* seat 2 gets its own card as well */ 4]);
  assert.deepEqual([s.ask, s.turn, s.hands.map((h) => h.cards)], [{ seat: 1, card: FLIP_THREE, to: [0, 1, 2] }, null, [[5], [], []]]);
  no(s, 0, 'card'); no(s, 1, 'card'); no(s, 1, 'stay');
  s = go(s, 1, 'give', { to: 2 });
  assert.deepEqual([s.hands.map((h) => h.cards), s.turn], [[[5], [], [1, 2, 3, 4]], 0]);
});

test('whoever is out before their first card gets none, whoever busts in the deal is out', () => {
  let s = deal([FREEZE, FLIP_THREE, /* */ 6, 6], { seats: 4 });
  s = go(s, 0, 'give', { to: 3 });
  assert.deepEqual(s.ask, { seat: 1, card: FLIP_THREE, to: [0, 1, 2] });
  s = go(stacked(s, [6, 6, 8]), 1, 'give', { to: 0 });
  assert.deepEqual([s.hands.map((h) => h.out), s.hands[2].cards, s.turn], [['bust', null, null, 'freeze'], [8], 1], 'the first one is out, so the next one begins');
});

test('even seven are possible in the first deal', () => {
  let s = deal([FLIP_THREE, /* */ FLIP_THREE, FLIP_THREE, 1, /* */ 2, 3, 4, /* */ 5, 6, 7], { seats: 2 });
  for (let i = 0; i < 3; i++) s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([s.phase, s.won, s.last.steps.at(-1).seven], ['pause', [28 + 15, 0], 0]);
});

test('everybody can be out before the first turn', () => {
  let s = deal([FREEZE, FREEZE], { seats: 2 });
  s = go(s, 0, 'give', { to: 0 });
  assert.deepEqual([steps(s), s.phase, s.score], [[`0>0 ${FREEZE}`, `1:special ${FREEZE}`, `1>1 ${FREEZE}`, 'end 0,0'], 'pause', [0, 0]]);
  s = go(s, 1, 'next');
  assert.equal(s.round, 3);
});

// ---------------------------------------------------------------- the pile

test('an empty pile is filled again at once with the used cards, not with what lies in front of anybody', () => {
  let s = deal([5, 9, 12]);
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay'); s = go(s, 2, 'stay');
  s = go(stacked(s, [5, 9, 12, 7], false), 0, 'next');
  assert.deepEqual([s.pile, s.turn], [[7], 1]);
  s = go(s, 1, 'card');
  assert.deepEqual([steps(s), s.hands.map((h) => h.cards)], [['1:new 7', 'shuffle'], [[12], [5, 7], [9]]]);
  assert.equal(s.pile.length, 94 - 4);
  assert.deepEqual([s.used, s.left[7], s.left[12]], [[], 6, 11]);
});

test('it can run out in the middle of a Flip Three, and a double that was saved is among the used cards', () => {
  let s = deal([5, SECOND_CHANCE, /* */ FLIP_THREE, 9, 9, 3], { seats: 2 });
  s = go(s, 0, 'card');
  s = go(stacked(s, [9, 9], false), 0, 'give', { to: 1 });
  assert.deepEqual([steps(s).slice(0, 4), s.hands[1].cards.length + s.hands[1].extras.length + s.hands[1].kept.length + (s.hands[1].out === 'bust' ? 1 : 0) + (s.hands[1].chance ? 1 : 0) >= 1], [[`0>1 ${FLIP_THREE}`, '1:new 9', '1:saved 9', 'shuffle'], true]);
  assert.equal(s.left.reduce((a, b) => a + b) + holds(s).length + s.used.length, 94);
});

test('the same cards never come back in the same order', () => {
  let s = deal([5, 9, 12]);
  const orders = new Set();
  for (let i = 0; i < 4; i++) {
    while (s.phase === 'play') s = go(s, s.turn, 'stay');
    s = go(stacked(s, [12, 11, 10], false), 0, 'next');
    orders.add(s.pile.join());
  }
  assert.equal(orders.size, 4);
});

// ---------------------------------------------------------------- the end

test('the game ends with the round in which somebody gets there, and the most points win', () => {
  let s = deal([5, 9, 12, /* */ 8, 11], { score: [190, 195, 120] });
  s = go(s, 0, 'card'); s = go(s, 1, 'stay');
  assert.deepEqual([s.phase, isOver(s)], ['play', false], 'seat 1 has enough, but the round goes on');
  s = go(s, 2, 'card'); s = go(s, 0, 'stay'); s = go(s, 2, 'stay');
  assert.deepEqual([s.score, s.phase, s.winner, isOver(s)], [[203, 204, 143], 'over', 1, true]);
  no(s, 1, 'next'); no(s, 1, 'card'); no(s, 0, 'stay');
});

test('whoever gets there first can still be overtaken in the same round', () => {
  let s = deal([12, 11, /* */ 10], { seats: 2, score: [188, 180] });
  s = go(s, 0, 'stay'); s = go(s, 1, 'card'); s = go(s, 1, 'stay');
  assert.deepEqual([s.score, s.winner], [[200, 201], 1]);
});

test('two in front with the same points: everybody plays another round, until one is ahead', () => {
  let s = deal([5, 10, 12], { score: [200, 195, 100] });
  for (const seat of [0, 1, 2]) s = go(s, seat, 'stay');
  assert.deepEqual([s.score, s.phase, s.winner], [[205, 205, 112], 'pause', null]);
  s = go(stacked(s, [3, 4, 5]), 2, 'next');
  for (const seat of [1, 2, 0]) s = go(s, seat, 'stay');
  assert.deepEqual([s.score, s.phase, s.winner], [[210, 208, 116], 'over', 0]);
});

test('199 is not enough, and a short game is over at 100', () => {
  let s = deal([12, 1], { seats: 2, score: [187, 3] });
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  assert.deepEqual([s.score[0], s.phase], [199, 'pause']);
  s = deal([12, 1], { seats: 2, score: [88, 3], goal: 100 });
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  assert.deepEqual([s.score[0], s.phase, s.winner], [100, 'over', 0]);
});

// ---------------------------------------------------------------- somebody is gone

test('whoever goes stays with what they have, and the round goes on without them', () => {
  let s = deal([5, 9, 12, /* */ 8, 7]);
  s = go(s, 0, 'card');
  const t = freeze(away(s, 1, true, { now: T0 }));
  sound(t, s);
  assert.deepEqual([t.hands[1].out, t.away, t.turn], ['away', [false, true, false], 2], 'it was their turn: now it is the next one');
  assert.equal(away(t, 1, true, { now: T0 }), t, 'the same again changes nothing');
  no(t, 1, 'card');
  let u = go(t, 2, 'stay'); u = go(u, 0, 'stay');
  assert.deepEqual(u.won, [13, 9, 12], 'what they had counts');
  no(u, 1, 'next');
  u = go(stacked(u, [1, 2, 3]), 0, 'next');
  assert.deepEqual([u.hands.map((h) => [h.cards, h.out]), u.first, u.turn], [[[[2], null], [[], 'away'], [[1], null]], 1, 2], 'and they get no card in the next round');
});

test('if somebody else goes, it stays my turn', () => {
  const s = deal([5, 9, 12]), t = away(s, 2, true, { now: T0 });
  assert.deepEqual([t.turn, t.hands[2].out], [0, 'away']);
  const back = away(t, 2, false, { now: T0 });
  sound(back, t);
  assert.deepEqual([back.turn, back.hands[2].out, back.away], [0, 'away', [false, false, false]], 'back again, they wait for the next round');
});

test('whoever is back plays on with the next round', () => {
  let s = away(deal([5, 9, 12]), 2, true, { now: T0 });
  s = go(s, 0, 'stay'); s = away(s, 2, false, { now: T0 }); s = go(s, 1, 'stay');
  assert.deepEqual(s.won, [5, 9, 12]);
  s = go(s, 2, 'next');
  assert.ok(s.hands[2].out !== 'away');
});

test('what they would have to give to somebody goes away unused', () => {
  for (const card of [FREEZE, FLIP_THREE]) {
    const s = go(deal([5, 9, 12, /* */ card]), 0, 'card'), t = away(s, 0, true, { now: T0 });
    sound(t, s);
    assert.deepEqual([steps(t), t.ask, t.turn, t.hands[1].out, t.hands[2].out], [['leave', `0 drops ${card}`], null, 1, null, null]);
    assert.ok(t.used.includes(card));
  }
});

test('if one goes who could have got it, the others still can', () => {
  const s = go(deal([5, 9, 12, /* */ FREEZE]), 0, 'card'), t = away(s, 1, true, { now: T0 });
  sound(t, s);
  assert.deepEqual([t.ask, t.turn], [{ seat: 0, card: FREEZE, to: [0, 2] }, 0]);
  const u = away(t, 2, true, { now: T0 });
  sound(u, t);
  assert.deepEqual([steps(u), u.phase], [['leave', `0>0 ${FREEZE}`, 'end 5,9,12'], 'pause'], 'with nobody else there it is for me');
});

test('in the middle of a Flip Three that waits for an answer, and after a Freeze with a card still to give', () => {
  let s = go(deal([SECOND_CHANCE, 9, 12, /* */ FLIP_THREE, 3, SECOND_CHANCE, 4]), 0, 'card');
  s = go(s, 0, 'give', { to: 0 });
  let t = away(s, 0, true, { now: T0 });
  sound(t, s);
  assert.deepEqual([steps(t), t.hands[0].cards, t.turn], [['leave', `0 drops ${SECOND_CHANCE}`], [3], 1], 'the third card is not drawn any more');

  s = go(deal([5, 9, 12, /* */ FLIP_THREE, FREEZE, FLIP_THREE, 7]), 0, 'card');
  s = go(s, 0, 'give', { to: 1 }); s = go(s, 1, 'give', { to: 1 });
  assert.deepEqual([s.ask.seat, s.hands[1].out], [1, 'freeze']);
  t = away(s, 1, true, { now: T0 });
  sound(t, s);
  assert.deepEqual([steps(t), t.ask, t.turn, t.hands[1].out], [['leave', `1 drops ${FLIP_THREE}`], null, 2, 'freeze']);
});

test('during the first deal', () => {
  const s = deal([5, FREEZE, /* */ 7, 8], { seats: 4 }), t = away(s, 1, true, { now: T0 });
  sound(t, s);
  assert.deepEqual([t.hands.map((h) => h.cards), t.turn], [[[5], [], [7], [8]], 0]);
  const u = away(s, 3, true, { now: T0 });
  assert.deepEqual([u.ask.to, u.hands[3].out], [[0, 1, 2], 'away']);
});

test('all of them can be gone: nothing loops, and whoever comes back goes on', () => {
  for (const seats of [2, 3, 4]) for (const cards of [[5, 9, 12, 7], [FREEZE, 9, 12, 7]]) {
    let s = deal(cards.slice(0, seats), { seats });
    for (let seat = 0; seat < seats; seat++) { const t = away(s, seat, true, { now: T0 }); sound(t, s); s = t; }
    assert.deepEqual([s.phase, s.away.every(Boolean)], ['pause', true]);
    for (let seat = 0; seat < seats; seat++) no(s, seat, 'next');
    s = away(s, 1, false, { now: T0 });
    s = go(s, 1, 'next');
    assert.deepEqual(s.hands.map((h) => h.out === 'away'), s.away);
    while (s.phase === 'play' && !s.ask) s = go(s, 1, canStay(s, 1) ? 'stay' : 'card');
  }
});

test('gone and back between two rounds and after the end', () => {
  let s = deal([12, 1], { seats: 2, score: [150, 3] });
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  let t = away(s, 0, true, { now: T0 });
  sound(t, s);
  assert.deepEqual([t.phase, t.away, t.score], ['pause', [true, false], [162, 4]]);
  t = away(t, 0, false, { now: T0 });
  assert.deepEqual([t.phase, t.away], ['pause', [false, false]]);
  s = deal([12, 1], { seats: 2, score: [190, 3] });
  s = go(s, 0, 'stay'); s = go(s, 1, 'stay');
  assert.equal(s.phase, 'over');
  t = away(s, 1, true, { now: T0 });
  assert.deepEqual([t.phase, t.winner, t.last.n], ['over', 0, s.last.n + 1]);
});

// ---------------------------------------------------------------- junk

test('seats, goal and first player are kept within their limits', () => {
  for (const [seats, want] of [[2, 2], [3, 3], [4, 4], [undefined, 2], [1, 2], [0, 2], [9, 4], ['3', 3], [2.9, 2], [NaN, 2], [{}, 2]]) assert.equal(setup({ seed: 1, seats }).seats, want, `seats: ${seats}`);
  for (const [goal, want] of [['100', 100], ['200', 200], [100, 100], ['5', 200], [undefined, 200], [{}, 200], [1e9, 200]]) assert.equal(setup({ seed: 1, options: { goal } }).goal, want);
  assert.deepEqual(GOALS, [100, 200]);
  for (const [startingSeat, want] of [[0, 0], [2, 2], [3, 0], [undefined, 0], [-1, 1], ['1', 1], [{}, 0]]) assert.equal(setup({ seed: 1, seats: 3, startingSeat }).first, want, `first: ${startingSeat}`);
  for (const first of [0, 1, 2, 3]) { const s = sound(setup({ seed: 'x', seats: 4, startingSeat: first })); assert.equal(s.turn ?? s.ask.seat, first); }
  assert.doesNotThrow(() => setup());
});

test('junk and moves that are not theirs change nothing', () => {
  const asked = go(deal([5, 9, 12, /* */ FREEZE]), 0, 'card'), plain = deal([5, 9, 12]), paused = [0, 1, 2].reduce((s, seat) => go(s, seat, 'stay'), plain);
  const EVIL = [null, undefined, 0, 'card', [], {}, { type: null }, { type: '__proto__', n: 0 }, { type: 'constructor', n: 0 }, { type: 'draw', n: 0 }, Symbol('x'), () => {}];
  for (const s of [asked, plain, paused]) {
    for (const seat of [0, 1, 2]) {
      for (const a of EVIL) assert.equal(reduce(s, a, { seat, now: T0 }), s);
      for (const n of [undefined, null, s.last.n - 1, s.last.n + 1, String(s.last.n), NaN]) for (const type of ['card', 'stay', 'next', 'give']) assert.equal(reduce(s, { type, n, to: 1 }, { seat, now: T0 }), s, 'a click that was meant for another moment');
      for (const to of [-1, 3, 1.5, '1', null, [1], { a: 1 }, NaN, Infinity]) no(s, seat, 'give', { to });
    }
    for (const seat of [-1, 3, 1.5, '0', null, undefined, NaN, {}]) for (const type of ['card', 'stay', 'next', 'give']) assert.equal(reduce(s, { type, n: s.last.n, to: 1 }, { seat, now: T0 }), s, `seat ${seat}`);
    for (const now of [undefined, null, NaN, 'x']) assert.equal(reduce(s, { type: 'card', n: s.last.n }, { seat: 0, now }), s);
    assert.equal(reduce(s, { type: 'card', n: s.last.n }), s);
    for (const seat of [-1, 3, '1', null, undefined]) assert.equal(away(s, seat, true, { now: T0 }), s);
    assert.equal(away(s, 1, false, { now: T0 }), s);
  }
  assert.equal(reduce(null, { type: 'card' }, { seat: 0, now: T0 }), null);
  for (const seat of [1, 2]) for (const type of ['card', 'stay', 'give']) no(asked, seat, type, { to: 1 });
});

test('a number of seats that cannot be does not keep the page busy, for a table can come from the partner', () => {
  const s = setup({ seed: 'seats', startingSeat: 0, seats: 2 });
  for (const seats of [1e9, 2 ** 31, 1e300]) try { reduce({ ...s, seats }, { type: 'card', n: s.last.n }, { seat: s.turn, now: T0 }); } catch { /* the session does the same */ }
});

test('nobody is sent the order of the cards that are still to come', () => {
  const s = go(deal([5, 9, 12, /* */ FREEZE]), 0, 'card');
  for (const seat of [0, 1, 2]) {
    const v = view(s, seat), text = JSON.stringify(v);
    for (const key of ['pile', 'used', 'seed', 'todo', 'shuffles']) assert.ok(!(key in v), key);
    assert.ok(!text.includes('"deal"') || v.last.type === 'deal');
    assert.equal(v.left.reduce((a, b) => a + b), s.pile.length);
  }
  assert.equal(setup({ seed: 'secret', seats: 2 }).seed, 'secret');
  assert.ok(!JSON.stringify(view(setup({ seed: 'secret', seats: 2 }))).includes('secret'));
});

// ---------------------------------------------------------------- everything together

test('a thousand games at random, with people who come and go: every rule holds at every step', () => {
  const seen = { shuffle: 0, seven: 0, bust: 0, saved: 0, kept: 0, special: 0, drop: 0, tie: 0, away: 0 }, rng = createRng('random');
  for (let g = 0; g < 1000; g++) {
    const seats = 2 + (g % 3), wild = g % 5 === 4;
    let s = sound(setup({ seed: `g${g}`, options: { goal: g % 2 ? '100' : '200' }, startingSeat: g % seats, seats })), guard = 0;
    while (!isOver(s)) {
      assert.ok(++guard < 4000, 'a game comes to its end');
      const before = s;
      if (wild && rng.next() < .06) { const seat = rng.int(seats); s = away(s, seat, !s.away[seat], { now: T0 }); seen.away++; }
      else if (s.phase === 'pause') {
        const here = s.away.flatMap((gone, seat) => (gone ? [] : [seat]));
        if (here.length) s = reduce(s, { type: 'next', n: s.last.n }, { seat: rng.pick(here), now: T0 }); else s = away(s, rng.int(seats), false, { now: T0 });
      } else if (s.ask) s = reduce(s, { type: 'give', to: rng.pick(s.ask.to), n: s.last.n }, { seat: s.ask.seat, now: T0 });
      else { const { turn } = s, stays = canStay(s, turn) && s.hands[turn].cards.length > 1 + rng.int(6); s = reduce(s, { type: stays ? 'stay' : 'card', n: s.last.n }, { seat: turn, now: T0 }); }
      assert.notEqual(s, before, 'somebody can always go on');
      if (g < 100) sound(s, before);
      for (const step of s.last.steps) {
        if (step.k === 'shuffle' && s.last.n > 0) seen.shuffle++;
        if (step.k === 'drop') seen.drop++;
        if (step.k === 'card' && step.as in seen) seen[step.as]++;
        if (step.k === 'card' && step.as === 'double') seen.bust++;
        if (step.k === 'end') { if (step.seven !== null) seen.seven++; const best = Math.max(...s.score); if (best >= s.goal && s.phase === 'pause') seen.tie++; }
      }
    }
    sound(s);
  }
  for (const [what, times] of Object.entries(seen)) assert.ok(times > 0, `${what} has happened`);
});
