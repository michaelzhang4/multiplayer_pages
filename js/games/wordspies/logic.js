// Word Spies, pure rules: two players, 25 words, and two keys that overlap. Each player sees only their own key and
// gives clues for it; the partner guesses. 15 spies have to be found before the turns run out.
import { createRng } from '../../core/rng.js';
import { WORDS } from './words.js';

export const SIZE = 25;
export const SPIES = 15;        // different words that are a spy on at least one key
export const KINDS = ['agent', 'bystander', 'assassin'];
export const TURNS = [9, 10, 11];
export const MAX_COUNT = 9;     // highest number in a clue; 0 is allowed too
export const CLUE_LENGTH = 24;

/** How the two keys overlap: [how many words, what they are on key 0, what they are on key 1]. */
const OVERLAP = [
  [3, 'agent', 'agent'], [5, 'agent', 'bystander'], [5, 'bystander', 'agent'],
  [1, 'agent', 'assassin'], [1, 'assassin', 'agent'], [1, 'assassin', 'assassin'],
  [1, 'assassin', 'bystander'], [1, 'bystander', 'assassin'], [7, 'bystander', 'bystander'],
];

// ---------------------------------------------------------------- setup

export function setup({ seed, options } = {}) {
  // Words and keys come from separate streams, so the words on the table say nothing about the keys.
  const words = [];
  for (const w of createRng(`wordspies:words:${seed}`).shuffle(WORDS)) {
    if (!words.some((x) => x.includes(w) || w.includes(x))) words.push(w);
    if (words.length === SIZE) break;
  }
  const pairs = createRng(`wordspies:keys:${seed}`).shuffle(OVERLAP.flatMap(([n, a, b]) => Array.from({ length: n }, () => [a, b])));
  const wanted = Number(options?.turns);
  const turns = TURNS.includes(wanted) ? wanted : TURNS[0];
  return {
    words,
    keys: [0, 1].map((s) => pairs.map((p) => p[s])), // keys[seat][i]: what word i is for the partner of `seat`
    turns,
    left: turns,
    phase: 'clue',       // 'clue' | 'guess' | 'sudden' | 'over'
    giver: null,         // who gives the current clue; null: either may (first turn), or nobody does (sudden death)
    clue: null,          // { seat, word, count } while it is being guessed
    hits: 0,             // right guesses in this turn
    found: Array(SIZE).fill(null),                              // null | the seat that found this spy
    tried: Array.from({ length: SIZE }, () => [false, false]),  // tried[i][seat]: seat guessed i and met a bystander
    marks: [],           // words the guesser is thinking about
    done: [false, false], // done[seat]: every spy on that key is found, so that player has no clues left to give
    over: null,          // { won, reason: 'all' | 'assassin' | 'dawn', i, spies }
    last: { n: 0, type: 'deal' },
    log: [],             // clues, guesses and stops, oldest first
  };
}

// ---------------------------------------------------------------- questions about a position
// These read only public fields, so they accept a full state as well as a view.

const isSeat = (s) => s === 0 || s === 1;
const isIndex = (i) => Number.isInteger(i) && i >= 0 && i < SIZE;
export const spies = (state) => state.found.filter((f) => f !== null).length;

/** Is the word still in play, for either player? */
export const visible = (state, i) => state.found[i] === null && !(state.tried[i][0] && state.tried[i][1]);

export const canClue = (state, seat) => state.phase === 'clue' && (state.giver === null || state.giver === seat);

/** In sudden death only somebody with spies left to find may guess: for the other one every word would be wrong. */
export const canGuess = (state, seat) => (state.phase === 'guess' ? state.giver === 1 - seat : state.phase === 'sudden' && !state.done[1 - seat]);

export const canPick = (state, seat, i) => canGuess(state, seat) && state.found[i] === null && !state.tried[i][seat];
export const canMark = (state, seat, i) => state.phase === 'guess' && canPick(state, seat, i);
export const canStop = (state, seat) => state.phase === 'guess' && canGuess(state, seat) && state.hits > 0;

// ---------------------------------------------------------------- clues

const ONE_WORD = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’.-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u;
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** "river 3" becomes { word: 'river', count: 3 }, "river" becomes { word: 'river', count: null }. */
export function parseClue(text) {
  const s = String(text ?? '').trim();
  const m = /^(.*\S)\s+(\d)$/su.exec(s);
  return m ? { word: m[1], count: Number(m[2]) } : { word: s, count: null };
}

/** { word } if this may be said, otherwise { error: 'empty' | 'word' | 'long' | 'board', at?: index of the word it is too close to }. */
export function checkClue(state, text) {
  if (typeof text !== 'string' || text.length > 200) return { error: 'word' };
  const word = text.normalize('NFC').trim();
  if (!word) return { error: 'empty' };
  if (!ONE_WORD.test(word) || !/\p{L}/u.test(word)) return { error: 'word' };
  if ([...word].length > CLUE_LENGTH) return { error: 'long' };
  const said = fold(word);
  if (!said) return { error: 'word' };
  const at = state.words.findIndex((w, i) => visible(state, i) && (said.includes(w) || w.includes(said)));
  return at < 0 ? { word } : { error: 'board', at };
}

// ---------------------------------------------------------------- actions
// { type: 'clue', word: 'river', count: 3 }   { type: 'guess', i }   { type: 'stop' }   { type: 'mark', i, on }

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || !isSeat(seat)) return state;
  switch (action.type) {
    case 'clue': return clue(state, seat, action);
    case 'guess': return isIndex(action.i) && canPick(state, seat, action.i) ? guess(state, seat, action.i) : state;
    case 'stop': return canStop(state, seat) ? commit(state, endTurn(state), { type: 'stop', seat }) : state;
    case 'mark': return isIndex(action.i) ? mark(state, seat, action) : state;
    default: return state;
  }
}

function clue(state, seat, { word: text, count }) {
  if (!canClue(state, seat) || !Number.isInteger(count) || count < 0 || count > MAX_COUNT) return state;
  const { word } = checkClue(state, text);
  if (!word) return state;
  return commit(state, { phase: 'guess', giver: seat, clue: { seat, word, count }, hits: 0 }, { type: 'clue', seat, word, count });
}

function guess(state, seat, i) {
  const kind = state.keys[1 - seat][i]; // the partner's key decides
  const event = { type: 'guess', seat, i, kind };
  if (kind === 'agent') {
    const found = state.found.with(i, seat);
    const next = {
      found, hits: state.hits + 1, marks: state.marks.filter((m) => m !== i),
      done: state.keys.map((key) => key.every((k, j) => k !== 'agent' || found[j] !== null)),
    };
    if (next.done[0] && next.done[1]) return finish(state, next, event, { won: true, reason: 'all' });
    // Nothing is left on that key, so there is nothing more to guess in this turn.
    const spent = state.phase === 'guess' && next.done[1 - seat];
    return commit(state, spent ? { ...next, ...endTurn({ ...state, ...next }) } : next, event);
  }
  if (kind === 'assassin') return finish(state, {}, event, { won: false, reason: 'assassin' });
  const tried = state.tried.with(i, state.tried[i].with(seat, true));
  if (state.phase === 'sudden') return finish(state, { tried }, event, { won: false, reason: 'dawn' });
  return commit(state, { tried, ...endTurn(state) }, event);
}

function mark(state, seat, { i, on }) {
  if (!canMark(state, seat, i) || typeof on !== 'boolean' || state.marks.includes(i) === on) return state;
  return commit(state, { marks: on ? [...state.marks, i] : state.marks.filter((m) => m !== i) }, { type: 'mark', seat, i, on });
}

/** Roles swap, unless the next player has no clues left to give. After the last turn comes sudden death. */
function endTurn(state) {
  const left = state.left - 1, next = 1 - state.giver;
  return {
    left, clue: null, hits: 0, marks: [],
    ...(left ? { phase: 'clue', giver: state.done[next] ? state.giver : next } : { phase: 'sudden', giver: null }),
  };
}

function finish(state, changes, event, over) {
  const next = commit(state, { ...changes, phase: 'over', marks: [] }, event);
  return { ...next, over: { ...over, i: event.i, spies: spies(next) } };
}

function commit(state, changes, event) {
  const last = { n: state.last.n + 1, ...event };
  return { ...state, ...changes, last, log: event.type === 'mark' ? state.log : [...state.log, last] };
}

export const isOver = (state) => !!state?.over;

// ---------------------------------------------------------------- what one player may see

/** Everything public plus my own key. The partner's key follows only when the game is over. */
export function view(state, seat) {
  const { words, turns, left, phase, giver, clue: said, hits, found, tried, marks, done, over, last, log } = state;
  return { seat, words, key: state.keys[seat], keys: over ? state.keys : null, turns, left, phase, giver, clue: said, hits, found, tried, marks, done, over, last, log };
}
