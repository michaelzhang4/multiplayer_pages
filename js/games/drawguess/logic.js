// Draw and Guess, pure rules. Two players take turns as the artist until the wall is full. Nobody scores and nobody loses.
// The state never holds a line of ink: that travels on its own channel (sync.js) under the number of the drawing.
import { createRng } from '../../core/rng.js';
import { matches, sameGuess, tidy } from './guess.js';
import { EASY, HARD, SITUATIONS, SUBJECTS, lookup } from './words.js';

export const TWISTS = ['line', 'blind', 'mirror', 'big', 'straight', 'ink', 'flip', 'dots', 'wobble', 'rainbow'];
export const TOTALS = [6, 10, 16];
export const MAX_GUESSES = 80;  // per drawing; after that the oldest plain ones make room
const BEST = 3;                 // wrong guesses kept with a drawing on the wall
const KINDS = ['easy', 'hard', 'silly'];

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat } = {}) {
  const total = TOTALS.find((n) => String(n) === String(options?.drawings)) ?? 10;
  const rng = createRng(`drawguess:${seed}:twists`);
  const state = {
    seed: String(seed),
    tag: createRng(`drawguess:${seed}:tag`).int(2 ** 31), // names this match on the ink channel
    total,
    limit: ({ 60: 60_000, 90: 90_000 })[options?.timer] ?? 0,
    twists: planTwists(rng, total, options?.twists),
    first: startingSeat === 1 ? 1 : 0,
    phase: 'choose',            // 'choose' | 'draw' | 'over'
    artist: startingSeat === 1 ? 1 : 0,
    at: { easy: 0, hard: 0, who: 0, what: 0 }, // how far each shuffled list has been dealt
    deal: 0,
    cards: null,                // the artist's three cards
    d: 0,                       // number of the drawing on the easel, or of the last one. Never used twice
    word: null,                 // the card being drawn
    found: [],                  // for each part of it
    guesses: [],                // [{ id, text, hot, hit }] for drawing d. hit: bit 1 and bit 2 for the parts it found
    ids: 0,
    endsAt: null,
    wall: [],                   // [{ d, artist, kind, text, twist, lit, best }]
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0 },
  };
  return deal(state);
}

/** Which drawings get a twist. The first one never does in "some", and both artists get equally many. */
function planTwists(rng, total, mode) {
  const plan = Array(total).fill(null);
  if (mode === 'off') return plan;
  const kinds = [];
  while (kinds.length < total) {
    const next = rng.shuffle(TWISTS);
    if (next[0] === kinds.at(-1)) next.push(next.shift());
    kinds.push(...next);
  }
  let where = plan.map((_, i) => i);
  if (mode !== 'always') {
    const each = Math.max(1, Math.round(total / 5.5));
    const pick = (list) => rng.shuffle(list).slice(0, each);
    where = [...pick(where.filter((i) => i % 2 === 0 && i > 0)), ...pick(where.filter((i) => i % 2))].sort((a, b) => a - b);
  }
  where.forEach((i, k) => { plan[i] = kinds[k]; });
  return plan;
}

// ---------------------------------------------------------------- cards

/** Three new cards. A name that was dealt once does not come back, in no form, until its list has run out. */
function deal(state) {
  const order = (list, key) => createRng(`drawguess:${state.seed}:${key}`).shuffle(list.map((w) => w.name));
  const easy = order(EASY, 'easy'), hard = order(HARD, 'hard'), who = order(SUBJECTS, 'who'), what = order(SITUATIONS, 'what');
  const at = { ...state.at };
  const seen = new Set([...easy.slice(0, at.easy), ...hard.slice(0, at.hard), ...who.slice(0, at.who), ...what.slice(0, at.what)]);
  const drawn = new Set([...state.wall, ...(state.word ? [state.word] : [])].flatMap((w) => [w.name, w.extra]).filter(Boolean));
  const next = (list, key) => {
    for (const taken of [(name) => seen.has(name) || drawn.has(name), (name) => drawn.has(name)]) {
      for (let k = 0; k < list.length; k++) {
        const name = list[(at[key] + k) % list.length];
        if (taken(name)) continue;
        at[key] += k + 1;
        seen.add(name);
        return name;
      }
    }
    return list[at[key]++ % list.length];
  };
  const cards = [
    { kind: 'easy', name: next(easy, 'easy') },
    { kind: 'hard', name: next(hard, 'hard') },
    { kind: 'silly', name: next(who, 'who'), extra: next(what, 'what') },
  ];
  return { ...state, at, cards, deal: state.deal + 1 };
}

// ---------------------------------------------------------------- actions
// Artist:  { type: 'cards', deal }           three other cards
//          { type: 'pick', deal, card }      start drawing card 0, 1 or 2
//          { type: 'back', d }               drop this drawing, three new cards
//          { type: 'tick', d, id, part }     accept a guess (part: 0, or 1 for the second half of a silly combination)
//          { type: 'flame', d, id }          make a guess glow, or stop it. Also just after the drawing is finished
// Guesser: { type: 'guess', d, text }        { type: 'giveup', d }
// Either:  { type: 'time', d }               the clock has run out

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.phase === 'over' || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  const artist = seat === state.artist, now = Number.isFinite(ctx.now) ? ctx.now : 0;

  if (action.type === 'flame') return flame(state, action, seat);
  if (state.phase === 'choose') {
    if (!artist || action.deal !== state.deal) return state;
    if (action.type === 'cards') return done(deal(state), { type: 'cards', seat });
    return action.type === 'pick' ? pick(state, action.card, seat, now) : state;
  }
  if (action.d !== state.d) return state; // meant for a drawing that is finished by now
  switch (action.type) {
    case 'back': return artist ? back(state, seat) : state;
    case 'tick': return artist ? tick(state, action, seat) : state;
    case 'guess': return artist ? state : guess(state, action.text, seat);
    case 'giveup': return artist ? state : finish(state, false, { how: 'giveup', seat });
    case 'time': return state.endsAt !== null && now >= state.endsAt ? finish(state, false, { how: 'time', seat }) : state;
    default: return state;
  }
}

const done = (state, event) => ({ ...state, last: { n: state.last.n + 1, ...event } });

function pick(state, index, seat, now) {
  const word = Number.isInteger(index) ? state.cards[index] : null;
  if (!word) return state;
  const d = state.d + 1;
  return done({
    ...state, phase: 'draw', d, word, cards: null, found: lookup(word).parts.map(() => false), guesses: [],
    endsAt: state.limit ? now + state.limit : null,
  }, { type: 'pick', seat, d });
}

function back(state, seat) {
  const { d } = state;
  return done({ ...deal(state), phase: 'choose', word: null, found: [], guesses: [], endsAt: null }, { type: 'back', seat, d });
}

function guess(state, raw, seat) {
  const text = tidy(raw);
  if (!text || state.guesses.some((g) => sameGuess(g.text, text))) return state;
  const hit = lookup(state.word).parts.map((part, i) => !state.found[i] && matches(part.all, text));
  const entry = { id: state.ids + 1, text, hot: false, hit: bits(hit) };
  let guesses = [...state.guesses, entry];
  if (guesses.length > MAX_GUESSES) { const plain = guesses.findIndex((g) => !g.hot && !g.hit); guesses = guesses.filter((_, i) => i !== Math.max(0, plain)); }
  return settle({ ...state, guesses, ids: entry.id }, hit, { how: 'guess', seat, id: entry.id });
}

function tick(state, { id, part = 0 }, seat) {
  const at = state.guesses.findIndex((g) => g.id === id);
  if (at < 0 || !Number.isInteger(part) || state.found[part] !== false) return state;
  const hit = state.found.map((_, i) => i === part);
  const guesses = state.guesses.map((g, i) => (i === at ? { ...g, hot: false, hit: g.hit | bits(hit) } : g));
  return settle({ ...state, guesses }, hit, { how: 'tick', seat, id });
}

const bits = (hit) => hit.reduce((sum, on, i) => sum + (on ? 1 << i : 0), 0);

/** After a guess was judged: nothing, a part, or all of it. */
function settle(state, hit, event) {
  const found = state.found.map((f, i) => f || hit[i]);
  if (found.every(Boolean)) return finish({ ...state, found }, true, event);
  return done({ ...state, found }, { ...event, type: hit.some(Boolean) ? 'part' : 'guess', d: state.d });
}

function flame(state, { d, id }, seat) {
  const author = state.phase === 'draw' ? state.artist : state.wall.at(-1)?.artist;
  const g = state.guesses.find((x) => x.id === id);
  if (!g || g.hit || d !== state.d || seat !== author) return state;
  const guesses = state.guesses.map((x) => (x === g ? { ...x, hot: !x.hot } : x));
  const wall = state.phase === 'choose' ? state.wall.map((w, i) => (i === state.wall.length - 1 ? { ...w, best: best(guesses) } : w)) : state.wall;
  return done({ ...state, guesses, wall }, { type: 'flame', seat, d, id, on: !g.hot });
}

/** The wrong guesses worth keeping: the glowing ones first, then the latest, in the order they were made. */
function best(guesses) {
  const wrong = guesses.filter((g) => !g.hit);
  const keep = new Set([...wrong.filter((g) => g.hot), ...wrong.filter((g) => !g.hot).reverse()].slice(0, BEST));
  return wrong.filter((g) => keep.has(g)).map((g) => g.text);
}

/** The drawing goes to the wall, lit or not, and the other player gets three cards straight away. */
function finish(state, lit, event) {
  const { d, artist, word } = state;
  const wall = [...state.wall, { d, artist, ...word, twist: state.twists[state.wall.length], lit, best: best(state.guesses) }];
  const over = wall.length >= state.total;
  const next = { ...state, wall, phase: over ? 'over' : 'choose', artist: over ? artist : 1 - artist, word: null, found: [], endsAt: null };
  return done(over ? { ...next, cards: null } : deal(next), { ...event, type: lit ? 'found' : 'missed', d });
}

export const isOver = (state) => state?.phase === 'over';

// ---------------------------------------------------------------- what one player may see

export function view(state, seat) {
  const mine = seat === state.artist, now = state.word && lookup(state.word);
  return {
    seat,
    tag: state.tag,
    total: state.total,
    limit: state.limit,
    phase: state.phase,
    artist: state.artist,
    twist: state.phase === 'over' ? null : state.twists[state.wall.length],
    d: state.d,
    deal: mine ? state.deal : 0,
    cards: mine && state.cards ? state.cards.map((c) => ({ kind: c.kind, text: lookup(c).text })) : null,
    word: mine && now ? now.text : null,
    parts: now ? now.parts.map((p, i) => ({ found: state.found[i], text: mine || state.found[i] ? p.name : null })) : [],
    guesses: state.guesses,
    endsAt: state.endsAt,
    wall: state.wall.map(({ d, artist, twist, lit, best: wrong, ...word }) => ({ d, artist, twist, lit, best: wrong, kind: word.kind, text: lookup(word).text })),
    last: state.last,
  };
}

export { KINDS };
