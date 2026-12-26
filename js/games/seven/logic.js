// Seven or Bust, pure rules for 2 to 4 players. 94 cards: take one more, or stay and bank what you have. The same number twice and the round is
// lost, seven different ones end it for everybody and bring 15 points more.
//
// Whatever happens is written down as small steps, and only `apply` changes the table. The view shows the steps one after the other with the same
// function, so what it shows on the way is what the rules did.
import { createRng } from '../../core/rng.js';

// A card is a number: 0 to 12 are the number cards themselves, then come the others.
export const PLUS = { 13: 2, 14: 4, 15: 6, 16: 8, 17: 10 };
export const TWICE = 18, FREEZE = 19, FLIP_THREE = 20, SECOND_CHANCE = 21, KINDS = 22;
/** How often each card is in the pile: a 12 twelve times, a 1 once, and one 0. */
export const COPIES = Array.from({ length: KINDS }, (_, card) => (card <= 12 ? Math.max(1, card) : card <= TWICE ? 1 : 3));
export const SEVEN = 7, BONUS = 15, THREE = 3, GOALS = [100, 200], SEATS = [2, 4];

export const isNumber = (card) => card <= 12;
export const isExtra = (card) => card > 12 && card <= TWICE;

/** What a hand is worth. ×2 counts for the numbers only, the plus cards and the bonus come on top. */
export function points({ cards, extras, out }) {
  if (out === 'bust') return 0;
  const sum = cards.reduce((n, card) => n + card, 0) * (extras.includes(TWICE) ? 2 : 1);
  return extras.reduce((n, card) => n + (PLUS[card] ?? 0), sum) + (cards.length >= SEVEN ? BONUS : 0);
}

const newHand = (out = null) => ({
  cards: [],     // numbers, in the order they came
  extras: [],    // +2 … +10 and ×2
  chance: false, // a Second Chance: saves from one double
  kept: [],      // special cards that have still to be given to somebody
  got: [],       // the Freeze and every Flip Three that was given to this seat
  double: null,  // the number that was one too many
  out,           // null: still in | 'stay' | 'freeze' | 'bust' | 'away'
});

// ---------------------------------------------------------------- the table, step by step

/**
 * Changes the table the way one step does.
 *   card { seat, card, as }     turned up. as: new, extra, chance, saved, double, or a special card: special if it is given at once, kept if after a Flip Three
 *   give { by, seat, card }     `seat` gets the special card
 *   drop { seat, card }         a special card goes away unused
 *   stay { seat }, leave { seat }, back { seat }
 *   shuffle { left }            the used cards are the new pile
 *   end { won, seven }          the round is over. seven: who had seven, or null
 *   win { seat }
 *   round { round, first }      the next one begins
 */
export function apply(table, step) {
  const { k, seat, card } = step, hand = table.hands[seat];
  const without = (list) => { const i = list.indexOf(card); return list.filter((_, at) => at !== i); };
  switch (k) {
    case 'card':
      table.left[card]--;
      if (step.as === 'new') hand.cards.push(card);
      if (step.as === 'extra') hand.extras.push(card);
      if (step.as === 'chance') hand.chance = true;
      if (step.as === 'saved') hand.chance = false;
      if (step.as === 'double') { hand.double = card; hand.out = 'bust'; }
      if (step.as === 'special' || step.as === 'kept') hand.kept.push(card);
      break;
    case 'give':
      table.hands[step.by].kept = without(table.hands[step.by].kept);
      if (card === SECOND_CHANCE) hand.chance = true; else hand.got.push(card);
      if (card === FREEZE) hand.out = 'freeze';
      break;
    case 'drop': hand.kept = without(hand.kept); break;
    case 'stay': hand.out = 'stay'; break;
    case 'leave': table.away[seat] = true; hand.out ??= 'away'; break;
    case 'back': table.away[seat] = false; break;
    case 'shuffle': table.left = step.left.slice(); break;
    case 'end':
      table.won = step.won.slice();
      table.score = table.score.map((n, s) => n + step.won[s]);
      table.phase = 'pause';
      break;
    case 'win': table.winner = seat; table.phase = 'over'; break;
    case 'round':
      Object.assign(table, { round: step.round, first: step.first, phase: 'play', won: null, hands: table.away.map((gone) => newHand(gone ? 'away' : null)) });
      break;
    default:
  }
  return table;
}

const count = (cards) => { const left = Array(KINDS).fill(0); for (const card of cards) left[card]++; return left; };

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat, seats } = {}) {
  const n = Math.min(SEATS[1], Math.max(SEATS[0], Math.trunc(seats) || SEATS[0]));
  const first = Math.abs(Math.trunc(startingSeat) || 0) % n;
  return play({
    seats: n,
    goal: GOALS.includes(Number(options?.goal)) ? Number(options.goal) : GOALS[1],
    seed: String(seed),
    shuffles: 0,
    pile: [],               // the next card is the last one
    used: COPIES.flatMap((copies, card) => Array(copies).fill(card)),
    left: Array(KINDS).fill(0), // how many of each are in the pile. Everybody may know that, but not in which order
    todo: [],               // what has still to happen before the next turn, the next thing last: { deal: seat } | { flip: seat, cards, held } | { card, by }
    round: 0,
    first,                  // gets the first card of the round, and the first turn
    phase: 'play',          // 'play' | 'pause': between two rounds | 'over'
    turn: null,             // takes a card or stays
    ask: null,              // has to say who gets a special card: { seat, card, to: [seats] }
    hands: Array.from({ length: n }, () => newHand()),
    score: Array(n).fill(0),
    won: null,              // points of the round that is over, by seat
    away: Array(n).fill(false),
    winner: null,
    last: { n: -1 },
  }, 'deal', first, 0, ({ begin }) => begin(first));
}

// ---------------------------------------------------------------- actions
// { type: 'card', n }       one more
// { type: 'stay', n }       bank what I have
// { type: 'give', to, n }   this seat gets the special card
// { type: 'next', n }       the round is over, deal the next one. Anybody may
// `n` is the number of the last event I have seen: a click that was meant for the moment before does not count.

const active = ({ hands }) => hands.flatMap((hand, seat) => (hand.out ? [] : [seat]));
/** Staying takes a card to stay with. Any that lies in front of me will do, a used Flip Three as well. */
export const canStay = ({ hands }, seat) => { const { cards, extras, chance, got } = hands[seat]; return cards.length + extras.length + got.length > 0 || chance; };

export function reduce(state, action, ctx) {
  const seat = ctx?.seat, now = ctx?.now;
  if (!state || !action || typeof action !== 'object' || !Number.isInteger(seat) || seat < 0 || seat >= state.seats || !Number.isFinite(now)) return state;
  const { type, to, n } = action, { phase, turn, ask, first, seats } = state;
  if (n !== state.last.n || state.away[seat]) return state;
  if (type === 'next') return phase === 'pause' ? play(state, 'deal', seat, now, ({ begin }) => begin((first + 1) % seats)) : state;
  if (phase !== 'play') return state;
  if (type === 'give') return ask?.seat === seat && ask.to.includes(to) ? play(state, 'give', seat, now, ({ table, give }) => give(table.todo.pop().card, seat, to)) : state;
  if (ask || turn !== seat) return state;
  if (type === 'card') return play(state, 'card', seat, now, ({ turnUp }) => turnUp(seat));
  if (type === 'stay' && canStay(state, seat)) return play(state, 'stay', seat, now, ({ step }) => step('stay', { seat }));
  return state;
}

/**
 * Somebody has gone, or is there again. They stay with what they have, what they would have to give to somebody goes away unused, and they are dealt in
 * again with the next round.
 */
export function away(state, seat, gone, ctx) {
  if (!state || !Number.isInteger(seat) || seat < 0 || seat >= state.seats || state.away[seat] === !!gone) return state;
  const type = gone ? 'leave' : 'back';
  return play(state, type, seat, Number.isFinite(ctx?.now) ? ctx.now : state.last.at, ({ step }) => step(type, { seat }));
}

export const isOver = (state) => state?.phase === 'over';

// ---------------------------------------------------------------- the rules

/** Works on a copy: first what the action does, then everything that follows by itself, until somebody has to decide again. */
function play(before, type, seat, now, act) {
  const table = structuredClone(before), steps = [];
  const step = (k, more) => { steps.push({ k, ...more }); apply(table, steps.at(-1)); };

  /** An empty pile is filled again at once, with everything that does not lie in front of somebody. So it can always be seen what may come next. */
  function refill() {
    if (table.pile.length || !table.used.length) return;
    table.pile = createRng(`seven:${table.seed}:${table.shuffles++}`).shuffle(table.used);
    table.used = [];
    step('shuffle', { left: count(table.pile) });
  }

  /** `held`: during a Flip Three, what has to wait until it is over is collected here. */
  function turnUp(seat, held = null) {
    refill();
    const card = table.pile.pop(), { cards, chance } = table.hands[seat];
    if (card === undefined) return step('stay', { seat }); // cannot happen: four hands never hold all the cards
    let as = 'extra';
    if (isNumber(card)) as = !cards.includes(card) ? 'new' : chance ? 'saved' : 'double';
    else if (card === SECOND_CHANCE) as = chance ? 'special' : 'chance';
    else if (!isExtra(card)) as = held ? 'kept' : 'special';
    step('card', { seat, card, as });
    if (as === 'saved') table.used.push(card, SECOND_CHANCE);
    if (as === 'special') table.todo.push({ card, by: seat });
    if (as === 'kept') held.push(card);
    if (cards.length < SEVEN) refill();
  }

  function give(card, by, seat) {
    step('give', { by, seat, card });
    if (card === FLIP_THREE) table.todo.push({ flip: seat, cards: THREE, held: [] });
  }

  function drop(card, seat) { step('drop', { seat, card }); table.used.push(card); }

  function begin(first) {
    for (const { cards, extras, chance, kept, got, double } of table.hands) table.used.push(...cards, ...extras, ...kept, ...got, ...(chance ? [SECOND_CHANCE] : []), ...(double === null ? [] : [double]));
    step('round', { round: table.round + 1, first });
    table.turn = null;
    table.todo = table.hands.map((_, i) => ({ deal: (first + i) % table.seats })).reverse();
    refill();
  }

  function end(seven) {
    Object.assign(table, { turn: null, todo: [] });
    step('end', { won: table.hands.map(points), seven });
    const best = Math.max(...table.score), leaders = table.score.flatMap((n, s) => (n === best ? [s] : []));
    if (best >= table.goal && leaders.length === 1) step('win', { seat: leaders[0] }); // with two in front, everybody plays another round
  }

  /** Does the next thing on the list. True: somebody has to decide first. */
  function next() {
    const task = table.todo.pop(), { deal, flip, cards, held, card, by } = task;
    if (deal !== undefined) { if (!table.hands[deal].out) turnUp(deal); return false; }
    if (flip !== undefined) {
      if (table.hands[flip].out) for (const c of held) drop(c, flip);
      else if (cards > 0) { table.todo.push({ flip, cards: cards - 1, held }); turnUp(flip, held); }
      else table.todo.push(...held.map((c) => ({ card: c, by: flip })).reverse()); // whichever came first is given first
      return false;
    }
    // Nobody has two of a Second Chance: the next one goes to somebody who has none. Whoever has bust or left gives nothing to anybody.
    const mute = table.hands[by].out === 'bust' || table.away[by];
    const to = mute ? [] : active(table).filter((s) => card !== SECOND_CHANCE || (s !== by && !table.hands[s].chance));
    if (!to.length) drop(card, by);
    else if (to.length === 1) give(card, by, to[0]); // nothing to decide
    else { table.todo.push(task); table.ask = { seat: by, card, to }; return true; }
    return false;
  }

  table.ask = null;
  act({ table, step, begin, turnUp, give });
  while (table.phase === 'play') {
    const seven = table.hands.findIndex((hand) => hand.cards.length >= SEVEN);
    if (seven >= 0 || !active(table).length) { end(seven < 0 ? null : seven); break; }
    if (table.todo.length) { if (next()) break; continue; }
    // The turn goes on from whoever had it, no matter who got a Flip Three in between. If only somebody else has come or gone, it stays where it is.
    const { turn, first, seats, hands } = table, stays = (type === 'leave' || type === 'back') && !before.ask && turn !== null && !hands[turn].out;
    if (!stays) table.turn = hands.map((_, i) => ((turn ?? first - 1) + 1 + i + seats) % seats).find((s) => !hands[s].out);
    break;
  }
  table.last = { n: before.last.n + 1, type, seat, at: now, steps };
  return table;
}

// ---------------------------------------------------------------- what everybody may see

/** Everything but the order of the cards that are still to come. */
export function view(state) {
  const { seats, goal, round, first, phase, turn, ask, hands, score, won, left, away: gone, winner, last } = state;
  return { seats, goal, round, first, phase, turn, ask, hands, score, won, left, away: gone, winner, last };
}
