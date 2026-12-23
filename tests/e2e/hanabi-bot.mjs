// A cheating Hanabi player for tests: it reads the full state, hidden cards included. Never shipped to players.
import { COPIES, SUITS, legal, suitMax, touched } from '../../js/games/hanabi/logic.js';

const count = (cards, c) => cards.filter((x) => x.suit === c.suit && x.rank === c.rank).length;

/** Still needed, and every other copy is already in the discard pile. */
const isLastCopy = (state, c) => c.rank > state.fireworks[c.suit] && c.rank <= suitMax(state, c.suit)
  && count(state.discard, c) === COPIES[c.rank] - 1;

/** The next action for whoever's turn it is. Aims for 25; with no final round there is no hurry. */
export function botAction(state) {
  const seat = state.turn, can = legal(state, seat);
  const mine = state.hands[seat], theirs = state.hands[1 - seat];
  if (can.pass) return { type: 'pass' };

  const playable = mine.filter((c) => c.rank === state.fireworks[c.suit] + 1).sort((a, b) => a.rank - b.rank);
  if (playable.length) return { type: 'play', card: playable[0].id };

  const useless = mine.filter((c) => c.rank <= state.fireworks[c.suit] || c.rank > suitMax(state, c.suit));
  if (can.discard && useless.length) return { type: 'discard', card: useless[0].id };
  const spare = mine.filter((c) => count(mine, c) + count(theirs, c) > 1);
  if (can.discard && spare.length) return { type: 'discard', card: spare[0].id };
  if (can.clue) return anyClue(theirs);

  // Forced to let something go: prefer a card with another copy still in the deck, then the highest rank.
  const byLoss = [...mine].sort((a, b) => count(state.deck, b) - count(state.deck, a) || b.rank - a.rank);
  return { type: can.discard ? 'discard' : 'play', card: byLoss[0].id };
}

/** Same goal, but burns through spare copies first, so the deck runs out long before the show is over. */
export function slowAction(state) {
  const can = legal(state, state.turn), hand = state.hands[state.turn];
  const spare = hand.filter((c) => !isLastCopy(state, c)).sort((a, b) => b.rank - a.rank);
  if (spare.length && can.discard) return { type: 'discard', card: spare[0].id };
  if (spare.length && can.clue) return anyClue(state.hands[1 - state.turn]);
  return botAction(state);
}

function anyClue(hand) {
  for (const value of [1, 2, 3, 4, 5]) if (touched(hand, 'rank', value).length) return { type: 'clue', kind: 'rank', value };
  for (const value of SUITS) if (touched(hand, 'colour', value).length) return { type: 'clue', kind: 'colour', value };
  return null;
}
