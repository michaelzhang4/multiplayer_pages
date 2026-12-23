// Two-player Hanabi, pure rules. One change from the standard game: there is no final round. When the deck runs out
// the hands simply shrink, and the show ends once the score equals the best score that is still possible.
import { createRng } from '../../core/rng.js';

export const SUITS = ['red', 'yellow', 'green', 'blue', 'white'];
export const RANKS = [1, 2, 3, 4, 5];
export const COPIES = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 };
export const HAND_SIZE = 5;
export const MAX_CLUES = 8;
export const FUSES = 3;
export const PERFECT = 25;

const blankKnowledge = () => ({ suit: null, rank: null, notSuits: [], notRanks: [] });
const face = ({ id, suit, rank }) => ({ id, suit, rank });

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat } = {}) {
  const cards = [];
  for (const suit of SUITS) for (const rank of RANKS) for (let i = 0; i < COPIES[rank]; i++) cards.push({ suit, rank });
  // Ids are handed out after the shuffle (they are the draw order), so an id says nothing about the card.
  const deck = createRng(`hanabi:${seed}`).shuffle(cards).map((c, id) => ({ id, ...c }));

  const first = startingSeat === 1 ? 1 : 0;
  const hands = [[], []];
  for (let i = 0; i < HAND_SIZE * 2; i++) hands[(first + i) % 2].push({ ...deck[i], know: blankKnowledge() });

  const last = { n: 0, type: 'deal', seat: first };
  return {
    fuseLimit: options?.fuses === 'none' ? null : FUSES, // null: misplays are only counted
    turn: first,
    hands,
    deck: deck.slice(HAND_SIZE * 2), // next draw first
    fireworks: Object.fromEntries(SUITS.map((s) => [s, 0])),
    discard: [],
    clues: MAX_CLUES,
    strikes: 0,
    over: null, // { reason: 'perfect' | 'maximum' | 'fuses', score, max }
    last,
    log: [last],
  };
}

// ---------------------------------------------------------------- questions about a position
// These read only public fields, so they accept a full state as well as a view.

export const score = (state) => SUITS.reduce((sum, s) => sum + state.fireworks[s], 0);

const goneCount = (state, suit, rank) => state.discard.filter((c) => c.suit === suit && c.rank === rank).length;

/** Highest rank this suit can still reach. */
export function suitMax(state, suit) {
  let top = state.fireworks[suit];
  while (top < 5 && goneCount(state, suit, top + 1) < COPIES[top + 1]) top++;
  return top;
}

export const maxScore = (state) => SUITS.reduce((sum, s) => sum + suitMax(state, s), 0);

/** Still needed, and every other copy is already in the discard pile. */
export function isLastCopy(state, { suit, rank }) {
  return rank > state.fireworks[suit] && rank <= suitMax(state, suit)
    && goneCount(state, suit, rank) === COPIES[rank] - 1;
}

/** Kinds of action open to `seat` if it is their turn. Passing exists only for a player who can do nothing else. */
export function legal(state, seat) {
  const mine = state.hands[seat].length > 0;
  const clue = state.clues > 0 && state.hands[1 - seat].length > 0;
  return { clue, play: mine, discard: mine && state.clues < MAX_CLUES, pass: !mine && !clue };
}

/** Ids of the cards in `hand` (identities visible) that a clue would touch. */
export const touched = (hand, kind, value) =>
  hand.filter((c) => (kind === 'colour' ? c.suit === value : c.rank === value)).map((c) => c.id);

/** What clues alone still allow for a card. */
export function possible(know) {
  return {
    suits: know.suit ? [know.suit] : SUITS.filter((s) => !know.notSuits.includes(s)),
    ranks: know.rank ? [know.rank] : RANKS.filter((r) => !know.notRanks.includes(r)),
  };
}

// ---------------------------------------------------------------- actions
// { type: 'clue', kind: 'colour', value: 'red' }   { type: 'clue', kind: 'rank', value: 3 }
// { type: 'play', card: id }   { type: 'discard', card: id }   { type: 'pass' }

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || seat !== state.turn) return state;
  const can = legal(state, seat);
  switch (action.type) {
    case 'clue': return can.clue ? clue(state, seat, action) : state;
    case 'play': return can.play ? play(state, seat, action.card) : state;
    case 'discard': return can.discard ? discard(state, seat, action.card) : state;
    case 'pass': return can.pass ? commit(state, seat, {}, { type: 'pass' }) : state;
    default: return state;
  }
}

function clue(state, seat, { kind, value }) {
  if (!(kind === 'colour' && SUITS.includes(value)) && !(kind === 'rank' && RANKS.includes(value))) return state;
  const other = 1 - seat;
  const cards = touched(state.hands[other], kind, value);
  if (!cards.length) return state;
  const hand = state.hands[other].map((c) => ({ ...c, know: learn(c.know, kind, value, cards.includes(c.id)) }));
  const slots = state.hands[other].flatMap((c, i) => (cards.includes(c.id) ? [i] : []));
  return commit(state, seat, { hands: withHand(state, other, hand), clues: state.clues - 1 },
    { type: 'clue', kind, value, cards, slots });
}

function learn(know, kind, value, hit) {
  const [yes, no] = kind === 'colour' ? ['suit', 'notSuits'] : ['rank', 'notRanks'];
  if (hit) return { ...know, [yes]: value };
  return know[no].includes(value) ? know : { ...know, [no]: [...know[no], value] };
}

function play(state, seat, id) {
  const slot = state.hands[seat].findIndex((c) => c.id === id);
  if (slot < 0) return state;
  const card = face(state.hands[seat][slot]);
  const ok = card.rank === state.fireworks[card.suit] + 1;
  const complete = ok && card.rank === 5;
  const token = complete && state.clues < MAX_CLUES;
  return commit(state, seat, {
    ...takeAndDraw(state, seat, slot),
    ...(ok ? { fireworks: { ...state.fireworks, [card.suit]: card.rank } }
      : { discard: [...state.discard, card], strikes: state.strikes + 1 }),
    clues: state.clues + (token ? 1 : 0),
  }, { type: 'play', card, slot, ok, complete, token });
}

function discard(state, seat, id) {
  const slot = state.hands[seat].findIndex((c) => c.id === id);
  if (slot < 0) return state;
  const card = face(state.hands[seat][slot]);
  return commit(state, seat,
    { ...takeAndDraw(state, seat, slot), discard: [...state.discard, card], clues: state.clues + 1 },
    { type: 'discard', card, slot });
}

const withHand = (state, seat, hand) => state.hands.map((h, s) => (s === seat ? hand : h));

/** Older cards keep their order; the replacement always joins at the end, so the newest card is always last. */
function takeAndDraw(state, seat, slot) {
  const hand = state.hands[seat].filter((_, i) => i !== slot);
  const [next, ...deck] = state.deck;
  if (next) hand.push({ ...next, know: blankKnowledge() });
  return { hands: withHand(state, seat, hand), deck };
}

function commit(state, seat, changes, event) {
  const last = { n: state.last.n + 1, seat, ...event };
  const next = { ...state, ...changes, turn: 1 - seat, last, log: [...state.log, last] };
  next.over = ending(next);
  return next;
}

function ending(state) {
  const now = score(state), max = maxScore(state);
  if (state.fuseLimit !== null && state.strikes >= state.fuseLimit) return { reason: 'fuses', score: now, max };
  if (now < max) return null;
  return { reason: now === PERFECT ? 'perfect' : 'maximum', score: now, max };
}

export const isOver = (state) => !!state?.over;

// ---------------------------------------------------------------- what one player may see

export function view(state, seat) {
  const open = isOver(state);
  return {
    seat,
    turn: state.turn,
    fuseLimit: state.fuseLimit,
    strikes: state.strikes,
    clues: state.clues,
    deck: state.deck.length,
    fireworks: state.fireworks,
    discard: state.discard,
    score: score(state),
    max: maxScore(state),
    hands: state.hands.map((hand, s) => hand.map((c) => (s !== seat || open
      ? { ...face(c), know: c.know, lastCopy: isLastCopy(state, c) }
      : { id: c.id, know: c.know }))),
    over: state.over,
    last: state.last,
    log: state.log,
    ...(open ? { undrawn: state.deck.map(face) } : {}),
  };
}
