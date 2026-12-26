// High Card: the smallest game for two to four with hidden hands. Rules only: no DOM, no Date, no Math.random.
import { createRng } from '../../core/rng.js';

export const HAND = 4;

export function setup({ seed, startingSeat, seats }) {
  const deck = createRng(seed).shuffle(Array.from({ length: 20 }, (_, i) => i + 1));
  return {
    hands: Array.from({ length: seats }, (_, i) => deck.slice(i * HAND, (i + 1) * HAND).sort((a, b) => a - b)),
    table: Array(seats).fill(null), // what everybody has put down this round
    turn: startingSeat,
    points: Array(seats).fill(0),
    away: Array(seats).fill(false), // the game passes over these seats
    won: null,                       // the round before: { seat, cards }
    over: false,
    last: { n: 0, type: 'setup' },
  };
}

/** Whoever is next: has not played this round, has a card and is there. Null if there is nobody. */
function next(s, from) {
  for (let i = 0; i < s.hands.length; i++) { const seat = (from + i) % s.hands.length; if (!s.away[seat] && s.table[seat] === null && s.hands[seat].length) return seat; }
  return null;
}

/** The round is over once everybody who can has played: the highest card takes it and leads the next one. Without a card for the next one the game is over. */
function settle(s, from) {
  let turn = next(s, from);
  if (turn !== null) return { ...s, turn };
  const best = Math.max(...s.table), seat = s.table.indexOf(best);
  if (best) s = { ...s, points: s.points.map((p, i) => p + (i === seat)), table: s.table.map(() => null), won: { seat, cards: s.table } };
  turn = next(s, best ? seat : from);
  return { ...s, turn: turn ?? s.turn, over: turn === null && s.away.includes(false) }; // with nobody there the game waits
}

export function reduce(state, action, { seat }) {
  if (action?.type !== 'play' || state.over || state.turn !== seat || state.table[seat] !== null || !state.hands[seat].includes(action.card)) return state;
  return settle({
    ...state,
    hands: state.hands.map((h, i) => (i === seat ? h.filter((c) => c !== action.card) : h)),
    table: state.table.map((c, i) => (i === seat ? action.card : c)),
    last: { n: state.last.n + 1, type: 'play', seat, card: action.card },
  }, seat + 1);
}

/** Somebody is gone, or back: with three or four the others go on. */
export function away(state, seat, gone) {
  const s = { ...state, away: state.away.map((a, i) => (i === seat ? gone : a)), last: { n: state.last.n + 1, type: 'away', seat, gone } };
  return s.over ? s : settle(s, s.turn);
}

/** Nobody sees the cards of somebody else, only how many there are. */
export const view = ({ hands, ...state }, seat) => ({ ...state, hand: hands[seat] ?? [], left: hands.map((h) => h.length) });

export const isOver = (state) => state.over;
