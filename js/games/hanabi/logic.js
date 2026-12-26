// Hanabi for two to four, pure rules. Three or four play the standard game: once the last card is drawn, everybody has one more turn.
// Two play without that final round. When the deck runs out their hands simply shrink, and the show ends once the score equals
// the best score that is still possible.
import { createRng } from '../../core/rng.js';

export const SUITS = ['red', 'yellow', 'green', 'blue', 'white'];
export const RANKS = [1, 2, 3, 4, 5];
export const COPIES = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 };
export const handSize = (seats) => (seats > 3 ? 4 : 5);
export const MAX_CLUES = 8;
export const FUSES = 3;
export const PERFECT = 25;

const untold = () => ({ suit: null, rank: null }); // what clues have said about a card
const face = ({ id, suit, rank }) => ({ id, suit, rank });

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat, seats } = {}) {
  const n = seats === 3 || seats === 4 ? seats : 2, dealt = n * handSize(n);
  const cards = [];
  for (const suit of SUITS) for (const rank of RANKS) for (let i = 0; i < COPIES[rank]; i++) cards.push({ suit, rank });
  // Ids are handed out after the shuffle (they are the draw order), so an id says nothing about the card.
  const deck = createRng(`hanabi:${seed}`).shuffle(cards).map((c, id) => ({ id, ...c }));

  const first = Number.isInteger(startingSeat) && startingSeat > 0 && startingSeat < n ? startingSeat : 0;
  const hands = Array.from({ length: n }, () => []);
  for (let i = 0; i < dealt; i++) hands[(first + i) % n].unshift({ ...deck[i], know: untold() }); // newest first, like every later draw

  const last = { n: 0, type: 'deal', seat: first };
  return {
    fuseLimit: options?.fuses === 'none' ? null : FUSES, // null: misplays are only counted
    turn: first,
    hands,
    deck: deck.slice(dealt), // next draw first
    fireworks: Object.fromEntries(SUITS.map((s) => [s, 0])),
    discard: [],
    clues: MAX_CLUES,
    strikes: 0,
    over: null, // { reason: 'perfect' | 'maximum' | 'fuses' | 'last', score, max }
    last,
    log: [last],
    // Only with three or four: who has left the room, and once the deck is empty the seats that still have their last turn.
    ...(n > 2 && { away: Array(n).fill(false), final: null }),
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

/** Kinds of action open to `seat` if it is their turn. Passing exists only for a player who can do nothing else. */
export function legal(state, seat) {
  const mine = state.hands[seat].length > 0;
  const clue = state.clues > 0 && state.hands.some((hand, s) => s !== seat && hand.length > 0);
  return { clue, play: mine, discard: mine && state.clues < MAX_CLUES, pass: !mine && !clue };
}

/** Ids of the cards in `hand` (identities visible) that a clue would touch. */
export const touched = (hand, kind, value) =>
  hand.filter((c) => (kind === 'colour' ? c.suit === value : c.rank === value)).map((c) => c.id);

// ---------------------------------------------------------------- actions
// { type: 'clue', kind: 'colour', value: 'red' }   { type: 'clue', kind: 'rank', value: 3 }   with three or four also `to`, a seat
// { type: 'play', card: id }   { type: 'discard', card: id }   { type: 'pass' }

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || seat !== state.turn || state.away?.[seat]) return state;
  const can = legal(state, seat);
  switch (action.type) {
    case 'clue': return can.clue ? clue(state, seat, action) : state;
    case 'play': return can.play ? play(state, seat, action.card) : state;
    case 'discard': return can.discard ? discard(state, seat, action.card) : state;
    case 'pass': return can.pass ? commit(state, seat, {}, { type: 'pass' }) : state;
    default: return state;
  }
}

function clue(state, seat, { kind, value, to }) {
  if (!(kind === 'colour' && SUITS.includes(value)) && !(kind === 'rank' && RANKS.includes(value))) return state;
  const many = state.hands.length > 2, other = many ? to : 1 - seat;
  if (!Number.isInteger(other) || other === seat || !state.hands[other]) return state;
  const cards = touched(state.hands[other], kind, value);
  if (!cards.length) return state;
  const told = kind === 'colour' ? { suit: value } : { rank: value };
  const hand = state.hands[other].map((c) => (cards.includes(c.id) ? { ...c, know: { ...c.know, ...told } } : c));
  return commit(state, seat, { hands: withHand(state, other, hand), clues: state.clues - 1 }, { type: 'clue', kind, value, cards, ...(many && { to }) });
}

function play(state, seat, id) {
  const slot = state.hands[seat].findIndex((c) => c.id === id);
  if (slot < 0) return state;
  const card = face(state.hands[seat][slot]);
  const ok = card.rank === state.fireworks[card.suit] + 1;
  const complete = ok && card.rank === 5;
  return commit(state, seat, {
    ...takeAndDraw(state, seat, slot),
    ...(ok ? { fireworks: { ...state.fireworks, [card.suit]: card.rank } }
      : { discard: [...state.discard, card], strikes: state.strikes + 1 }),
    clues: Math.min(MAX_CLUES, state.clues + (complete ? 1 : 0)),
  }, { type: 'play', card, ok, complete });
}

function discard(state, seat, id) {
  const slot = state.hands[seat].findIndex((c) => c.id === id);
  if (slot < 0) return state;
  const card = face(state.hands[seat][slot]);
  return commit(state, seat,
    { ...takeAndDraw(state, seat, slot), discard: [...state.discard, card], clues: state.clues + 1 },
    { type: 'discard', card });
}

const withHand = (state, seat, hand) => state.hands.map((h, s) => (s === seat ? hand : h));

/** The replacement joins at the front and the others keep their order, so slot 0 is always the newest card. */
function takeAndDraw(state, seat, slot) {
  const hand = state.hands[seat].filter((_, i) => i !== slot);
  const [next, ...deck] = state.deck;
  if (next) hand.unshift({ ...next, know: untold() });
  return { hands: withHand(state, seat, hand), deck };
}

function commit(state, seat, changes, event) {
  const last = { n: state.last.n + 1, seat, ...event };
  const next = { ...state, ...changes, last, log: [...state.log, last] };
  if (state.final) next.final = state.final.filter((s) => s !== seat);
  else if (state.away && !next.deck.length) next.final = state.hands.map((_, s) => s); // the last card is drawn: one more turn for everybody
  return onward(next, seat);
}

/** On to the next one after `from` who is there and still has a turn, or to the end. */
function onward(state, from) {
  const n = state.hands.length, order = state.hands.map((_, i) => (from + 1 + i) % n);
  const turn = order.find((s) => !state.away?.[s] && (!state.final || state.final.includes(s)));
  const next = { ...state, turn: turn ?? state.turn, over: ending(state) };
  // If the only last turns left belong to somebody who is gone, the show is over. If nobody at all is there, it waits.
  if (turn === undefined && !next.over && !state.away.every(Boolean)) next.over = { reason: 'last', score: score(state), max: maxScore(state) };
  return next;
}

/**
 * With three or four: somebody has left the room, or is back. Their turns are passed over and cost nothing.
 * In the final round their last turn waits for them until everybody else has had theirs.
 */
export function away(state, seat, gone) {
  if (!state?.away || state.over || !Number.isInteger(seat) || !state.hands[seat] || typeof gone !== 'boolean' || state.away[seat] === gone) return state;
  const last = { n: state.last.n + 1, seat, type: gone ? 'away' : 'back' }, n = state.hands.length;
  const next = { ...state, away: state.away.map((a, s) => (s === seat ? gone : a)), last, log: [...state.log, last] };
  return next.away[state.turn] ? onward(next, (state.turn + n - 1) % n) : next;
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
    hands: state.hands.map((hand, s) => (s !== seat || open ? hand : hand.map((c) => ({ id: c.id, know: c.know })))),
    over: state.over,
    last: state.last,
    log: state.log,
    ...(state.away && { away: state.away, final: state.final }),
  };
}
