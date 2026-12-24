// Metal Market, pure rules. Two traders face one market of five cards. Six metals sell at prices that only ever fall,
// jellyfish have no price but make big exchanges possible, and the richer trader wins the round.
import { createRng } from '../../core/rng.js';

export const METALS = ['copper', 'cobalt', 'titanium', 'silver', 'gold', 'iridium']; // common to precious: the order of hands and prices
export const JELLY = 'jelly';
export const SUPPLY = { copper: 10, cobalt: 8, titanium: 8, silver: 6, gold: 6, iridium: 6, jelly: 11 };
export const PRICES = {
  copper: [4, 3, 2, 1, 1, 1, 1, 1, 1], cobalt: [5, 3, 3, 2, 2, 1, 1], titanium: [5, 3, 3, 2, 2, 1, 1],
  silver: [5, 5, 5, 5, 5], gold: [6, 6, 5, 5, 5], iridium: [7, 7, 5, 5, 5],
};
export const BONUSES = { 3: [3, 3, 2, 2, 2, 1, 1], 4: [6, 6, 5, 5, 4, 4], 5: [10, 10, 9, 8, 8] }; // by number of cards sold, 5 means 5 or more
export const PRECIOUS = ['silver', 'gold', 'iridium']; // sold two or more at a time
export const SLOTS = 5;
export const DEALT = 5;
export const HAND_LIMIT = 7;
export const BLOOM_PRIZE = 5; // for the larger group of jellyfish
export const SOLD_OUT = 3;    // this many metals without a price left end the round
export const LOG_LIMIT = 99;  // moves of this round that are kept, so that endless exchanges cannot make the state grow

const sum = (list) => list.reduce((a, b) => a + b, 0);
const count = (list, card) => list.filter((c) => c === card).length;
const sorted = (cards) => METALS.flatMap((m) => cards.filter((c) => c === m));
const replace = (pair, seat, value) => pair.map((v, s) => (s === seat ? value : v));

/** `cards` without the ones in `gone`, or null if it does not hold them all. */
function without(cards, gone) {
  const left = cards.slice();
  for (const card of gone) {
    const at = left.indexOf(card);
    if (at < 0) return null;
    left.splice(at, 1);
  }
  return left;
}

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat } = {}) {
  return deal({
    seed: String(seed),                    // later rounds are shuffled from it, so it never leaves the host
    best: options?.match === 'one' ? 1 : 3,
    round: 0,
    wins: [0, 0],
    over: null,                            // { winner: 0 | 1 | null }
    last: { n: -1 },
  }, startingSeat === 1 ? 1 : 0);
}

function deal(state, starter) {
  const round = state.round + 1, rng = createRng(`metals:${state.seed}:${round}`);
  const cards = Object.entries(SUPPLY).flatMap(([card, n]) => Array(card === JELLY ? n - 3 : n).fill(card)); // three jellyfish wait in the market
  const deck = rng.shuffle(cards);
  const dealt = [0, 1].map((k) => deck.slice(0, DEALT * 2).filter((_, i) => i % 2 === k)); // one by one, the starter first
  if (starter === 1) dealt.reverse();
  return {
    ...state,
    round,
    starter,
    turn: starter,
    market: [JELLY, JELLY, JELLY, ...deck.slice(DEALT * 2, DEALT * 2 + 2)],
    deck: deck.slice(DEALT * 2 + 2),       // next card first
    hands: dealt.map(sorted),
    jellies: dealt.map((hand) => count(hand, JELLY)),
    prices: PRICES,                        // what is left of each, best first
    bonuses: { 3: rng.shuffle(BONUSES[3]), 4: rng.shuffle(BONUSES[4]), 5: rng.shuffle(BONUSES[5]) }, // face down, next first
    coins: [0, 1].map(() => Object.fromEntries(METALS.map((m) => [m, []]))),
    extras: [[], []],                      // bonuses won: { size, value }
    tally: null,                           // set when the round is over
    log: [],                               // the moves of this round, as both players saw them
    last: { n: state.last.n + 1, type: 'deal', seat: starter, round },
  };
}

// ---------------------------------------------------------------- what is allowed
// Each takes only what the player can see, so the page can ask before it sends.

export const canTake = ({ market, hand }, slot) => Number.isInteger(slot) && METALS.includes(market[slot]) && hand.length < HAND_LIMIT;
export const canGather = ({ market }) => market.includes(JELLY);
export const canSell = ({ hand }, metal, n) => METALS.includes(metal) && Number.isInteger(n) && n >= (PRECIOUS.includes(metal) ? 2 : 1) && n <= count(hand, metal);

/** `give[i]` goes to the place of market card `slots[i]`. */
export function canSwap({ market, hand, jellies }, slots, give) {
  if (!Array.isArray(slots) || !Array.isArray(give) || slots.length < 2 || slots.length > SLOTS || slots.length !== give.length) return false;
  if (new Set(slots).size !== slots.length || !slots.every((s) => Number.isInteger(s) && METALS.includes(market[s]))) return false;
  if (slots.some((s) => give.includes(market[s]))) return false; // never the same metal both ways
  const freed = count(give, JELLY), metals = give.filter((c) => c !== JELLY);
  return freed <= jellies && hand.length + freed <= HAND_LIMIT && without(hand, metals) !== null;
}

// ---------------------------------------------------------------- actions
// { type: 'take', slot }   { type: 'gather' } for all jellyfish   { type: 'swap', slots: [0, 3], give: ['copper', 'jelly'] }
// { type: 'sell', metal, count }   { type: 'next' } after a round
// Each also carries `n`, the last action number its player had seen: a late click can never hit a newer table.

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1) || action.n !== state.last.n) return state;
  if (state.tally) return action.type === 'next' ? deal(state, state.tally.winner === null ? 1 - state.starter : 1 - state.tally.winner) : state;
  if (seat !== state.turn) return state;
  const table = { market: state.market, hand: state.hands[seat], jellies: state.jellies[seat] };
  switch (action.type) {
    case 'take': return canTake(table, action.slot) ? take(state, seat, action.slot) : state;
    case 'gather': return canGather(table) ? gather(state, seat) : state;
    case 'swap': return canSwap(table, action.slots, action.give) ? swap(state, seat, action) : state;
    case 'sell': return canSell(table, action.metal, action.count) ? sell(state, seat, action) : state;
    default: return state;
  }
}

function take(state, seat, slot) {
  const metal = state.market[slot];
  return commit(state, seat, { hands: replace(state.hands, seat, sorted([...state.hands[seat], metal])), ...refill(state, [slot]) }, { type: 'take', slot, metal });
}

function gather(state, seat) {
  const slots = state.market.flatMap((c, i) => (c === JELLY ? [i] : []));
  return commit(state, seat, { jellies: replace(state.jellies, seat, state.jellies[seat] + slots.length), ...refill(state, slots) }, { type: 'gather', slots, count: slots.length });
}

function swap(state, seat, { slots, give }) {
  const took = slots.map((s) => state.market[s]), freed = count(give, JELLY);
  const hand = without(state.hands[seat], give.filter((c) => c !== JELLY));
  return commit(state, seat, {
    hands: replace(state.hands, seat, sorted([...hand, ...took])),
    jellies: replace(state.jellies, seat, state.jellies[seat] - freed),
    market: state.market.map((c, i) => (slots.includes(i) ? give[slots.indexOf(i)] : c)),
  }, { type: 'swap', slots: slots.slice(), took, gave: give.slice() });
}

function sell(state, seat, { metal, count: n }) {
  const coins = state.prices[metal].slice(0, n); // fewer when the price runs out; the bonus still counts the cards
  const size = Math.min(n, 5), pile = state.bonuses[size] ?? [];
  const bonus = pile.length ? { size, value: pile[0] } : null;
  return commit(state, seat, {
    hands: replace(state.hands, seat, without(state.hands[seat], Array(n).fill(metal))),
    prices: { ...state.prices, [metal]: state.prices[metal].slice(n) },
    coins: replace(state.coins, seat, { ...state.coins[seat], [metal]: [...state.coins[seat][metal], ...coins] }),
    ...(bonus && { bonuses: { ...state.bonuses, [size]: pile.slice(1) }, extras: replace(state.extras, seat, [...state.extras[seat], bonus]) }),
  }, { type: 'sell', metal, count: n, coins, bonus });
}

/** New cards for these places. A place stays empty (null) when the deck runs out, and that ends the round. */
function refill(state, slots) {
  return {
    market: state.market.map((c, i) => (slots.includes(i) ? state.deck[slots.indexOf(i)] ?? null : c)),
    deck: state.deck.slice(slots.length),
  };
}

function commit(state, seat, changes, event) {
  const { slot, slots, ...deed } = event; // where it lay in the market says nothing later on
  const next = { ...state, ...changes, turn: 1 - seat, last: { n: state.last.n + 1, seat, ...event }, log: [...state.log, { seat, ...deed }].slice(-LOG_LIMIT) };
  const reason = METALS.filter((m) => !next.prices[m].length).length >= SOLD_OUT ? 'prices' : next.market.includes(null) ? 'deck' : null;
  return reason ? settle(next, reason) : next;
}

// ---------------------------------------------------------------- the end of a round

export const worth = (coins, extras) => METALS.reduce((n, m) => n + sum(coins[m]), 0) + sum(extras.map((b) => b.value));
const chips = (coins) => METALS.reduce((n, m) => n + coins[m].length, 0);

function settle(state, reason) {
  const [a, b] = state.jellies;
  const bloom = a === b ? null : a > b ? 0 : 1; // who has the larger group
  const totals = [0, 1].map((s) => worth(state.coins[s], state.extras[s]) + (bloom === s ? BLOOM_PRIZE : 0));
  // More credits, then more bonuses, then more chips. If even those are equal, nobody wins the round.
  const tests = { credits: totals, bonuses: state.extras.map((e) => e.length), chips: state.coins.map(chips) };
  const by = Object.keys(tests).find((k) => tests[k][0] !== tests[k][1]) ?? null;
  const winner = by && (tests[by][0] > tests[by][1] ? 0 : 1);
  const wins = state.wins.map((w, s) => w + (winner === s ? 1 : 0));
  const done = state.best === 1 || Math.max(...wins) === 2;
  return { ...state, wins, tally: { reason, bloom, totals, winner, by }, over: done ? { winner } : null };
}

export const isOver = (state) => !!state?.over;

// ---------------------------------------------------------------- what one player may see
// Hidden: the other hand, how many jellyfish the other player has, the deck and the bonus piles, and what a bonus was
// worth to the other player. After the round everything that was won lies open.

export function view(state, seat) {
  const other = 1 - seat;
  const seen = (move) => (move.bonus && move.seat === other && !state.tally ? { ...move, bonus: { size: move.bonus.size } } : move);
  return {
    seat,
    turn: state.turn,
    best: state.best,
    round: state.round,
    wins: state.wins,
    market: state.market,
    deck: state.deck.length,
    prices: state.prices,
    bonuses: { 3: state.bonuses[3].length, 4: state.bonuses[4].length, 5: state.bonuses[5].length },
    hand: state.hands[seat],
    jellies: state.jellies[seat],
    coins: state.coins[seat],
    extras: state.extras[seat],
    credits: worth(state.coins[seat], state.extras[seat]),
    theirs: { cards: state.hands[other].length, chips: chips(state.coins[other]), extras: state.extras[other].length },
    tally: state.tally && { ...state.tally, books: [0, 1].map((s) => ({ coins: state.coins[s], extras: state.extras[s], jellies: state.jellies[s] })) },
    over: state.over,
    log: state.log.map(seen),
    last: seen(state.last),
  };
}
