// Lantern Rush, pure rules. 81 cards, one for every mix of number, shape, colour and light. Nobody has a turn:
// whoever is first to click the third card of a trio gets it.
//
// "First" is when the click was made, not when the host heard of it. A click of the guest can be judged the moment it
// arrives, because every earlier click of the host is known by then. A click of the host has to wait: an earlier one of
// the guest may still be on its way. So the host asks, the guest's page answers by itself, and since messages keep their
// order, whatever the guest clicked before is here once the answer is.
import { createRng } from '../../core/rng.js';

export const CARDS = 81;
export const TABLE = 12;       // cards on the table
export const PLACES = 21;      // no more are ever needed: 20 cards can lie there without a trio, 21 cannot
export const START_MS = 2400;  // from both pages being ready to the first cards
export const TURN_MS = 900;    // from a trio being taken to the next cards. Longer than the way to the guest, so both see them at once
export const EXTRA_MS = 700;   // three cards more, because there was no trio, follow this much later
export const PAUSE_MS = 3000;  // after a wrong three
export const WAIT_MS = 700;    // the longest a click of the host waits, and the furthest a click of the guest reaches back
const SLACK_MS = 100;          // messages are not all equally fast

export const SHAPES = ['ball', 'box', 'star'];
export const COLOURS = ['gold', 'blue', 'rose'];
export const LIGHTS = ['lit', 'striped', 'dark'];

const traits = (card) => [card % 3, Math.floor(card / 3) % 3, Math.floor(card / 9) % 3, Math.floor(card / 27)];

/** What a card shows. */
export function face(card) {
  const [count, shape, colour, light] = traits(card);
  return { count: count + 1, shape: SHAPES[shape], colour: COLOURS[colour], light: LIGHTS[light] };
}

/** Each property all the same or all different: counted from 0 to 2, exactly then the three add up to a multiple of 3. */
export function isTrio(cards) {
  const [a, b, c] = cards.map(traits);
  return cards.length === 3 && new Set(cards).size === 3 && a.every((x, k) => (x + b[k] + c[k]) % 3 === 0);
}

/** The one card that makes a trio with these two. */
export function third(a, b) {
  const other = traits(b);
  return traits(a).reduce((card, x, k) => card + ((6 - x - other[k]) % 3) * 3 ** k, 0);
}

/** A trio among these cards, or null. */
export function findTrio(cards) {
  const here = new Set(cards);
  for (const a of here) for (const b of here) if (a < b && here.has(third(a, b))) return [a, b, third(a, b)];
  return null;
}

const lying = (table) => table.filter((card) => card !== null);
const replace = (pair, seat, value) => pair.map((v, s) => (s === seat ? value : v));

// ---------------------------------------------------------------- setup

export function setup({ seed, startingSeat } = {}) {
  return deal({
    phase: 'ready',              // until both pages show the game | 'play' | 'over'
    ready: [false, false],
    deck: createRng(`lanterns:${seed}`).shuffle(Array.from({ length: CARDS }, (_, card) => card)),
    table: [],                   // by place: a card, or null
    up: [],                      // when the card there is turned up, on the host's clock
    score: [0, 0],               // trios
    won: [null, null],           // the last trio of each seat
    rest: [0, 0],                // after a wrong three: clicks count again from here
    open: null,                  // the host's trio while it waits: { cards, at }
    asked: { id: 0, at: 0, done: true }, // the last question to the guest's page
    trip: WAIT_MS,               // how long its last answer took
    winner: null,                // 0 | 1, null for a draw
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0 },
  }, 0);
}

/** Back to twelve, then three more at a time until there is a trio. No card ever changes its place. */
function deal(state, now, freed = []) {
  const deck = state.deck.slice(), table = state.table.slice(), up = state.up.slice();
  let when = now + TURN_MS, more = 0;
  const put = (count) => {
    for (; count > 0 && deck.length; count--) {
      const hole = freed.find((p) => table[p] === null) ?? table.indexOf(null), place = hole < 0 ? table.length : hole;
      table[place] = deck.pop();
      up[place] = when;
    }
  };
  put(TABLE - lying(table).length);
  while (deck.length && !findTrio(lying(table))) { when += EXTRA_MS; more += 3; put(3); }
  const next = { ...state, deck, table, up, last: { ...state.last, more } };
  if (findTrio(lying(table))) return next;
  const [a, b] = state.score;
  return { ...next, phase: 'over', winner: a === b ? null : a > b ? 0 : 1 };
}

// ---------------------------------------------------------------- actions
// { type: 'ready' }              my page shows the game
// { type: 'claim', cards, at }   I clicked the third card, at this time on the host's clock
// { type: 'seen', id }           the guest's page answers a question
// { type: 'settle' }             the answer took too long

export function reduce(state, action, ctx) {
  const seat = ctx?.seat, now = ctx?.now;
  if (!state || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1) || !Number.isFinite(now)) return state;
  if (action.type === 'ready') return ready(state, seat, now);
  if (state.phase !== 'play') return state;
  switch (action.type) {
    case 'claim': return claim(state, action, seat, now);
    case 'seen': return seat === 1 ? seen(state, action.id, now) : state;
    case 'settle': return state.open && now >= state.asked.at + WAIT_MS ? take(state, state.open, 0, null, now) : state;
    default: return state;
  }
}

const ask = (state, now) => ({ ...state, asked: { id: state.asked.id + 1, at: now, done: false } });

function ready(state, seat, now) {
  if (state.phase !== 'ready' || state.ready[seat]) return state;
  const next = { ...state, ready: replace(state.ready, seat, true) };
  return next.ready.every(Boolean) ? ask({ ...next, phase: 'play', up: next.table.map(() => now + START_MS) }, now) : next;
}

function claim(state, { cards, at }, seat, now) {
  const { table, up, open, rest } = state;
  if (!Array.isArray(cards) || cards.length !== 3 || !cards.every(Number.isInteger) || new Set(cards).size !== 3 || !Number.isFinite(at)) return state;
  if (seat === 0 && open) return state;
  const places = cards.map((card) => table.indexOf(card));
  if (places.some((p) => p < 0 || up[p] > now)) return state; // one of them is gone, or not turned up yet
  // The stamp is only believed as far back as a message can have travelled, and never before the cards could be seen.
  const reach = seat === 0 ? SLACK_MS : Math.min(WAIT_MS, state.trip + SLACK_MS);
  const mine = { cards, at: Math.min(now, Math.max(at, now - reach, ...places.map((p) => up[p]))) };
  if (mine.at < rest[seat]) return state;
  if (!isTrio(cards)) return { ...state, rest: replace(rest, seat, mine.at + PAUSE_MS), last: { n: state.last.n + 1, type: 'miss', seat } };
  if (seat === 0) return ask({ ...state, open: mine }, now);
  if (!open?.cards.some((card) => cards.includes(card))) return take(state, mine, 1, null, now); // a trio of the host beside it stays open
  const lead = Math.abs(open.at - mine.at);
  return hostFirst(state, open.at, mine.at) ? take(state, open, 0, lead, now) : take({ ...state, open: null }, mine, 1, lead, now);
}

/** Both wanted the same card. At the very same moment it goes to whoever has fewer trios, or else to each in turn. */
function hostFirst({ score: [a, b], last }, host, guest) {
  if (host !== guest) return host < guest;
  return a === b ? last.n % 2 === 0 : a < b;
}

function seen(state, id, now) {
  const { asked, open } = state;
  if (id !== asked.id || asked.done) return state;
  const next = { ...state, asked: { ...asked, done: true }, trip: Math.min(WAIT_MS, now - asked.at) };
  return open ? take(next, open, 0, null, now) : next;
}

/** `lead` says how many milliseconds later the other one clicked, if that is known, `more` how many cards came because there was no trio. */
function take(state, { cards, at }, seat, lead, now) {
  const places = cards.map((card) => state.table.indexOf(card)).sort((a, b) => a - b);
  const next = deal({
    ...state,
    open: seat === 0 ? null : state.open,
    table: state.table.map((card, p) => (places.includes(p) ? null : card)),
    score: replace(state.score, seat, state.score[seat] + 1),
    won: replace(state.won, seat, places.map((p) => state.table[p])),
    last: { n: state.last.n + 1, type: 'take', seat, places, cards: places.map((p) => state.table[p]), at, lead },
  }, now, places);
  return next.open || next.phase === 'over' ? next : ask(next, now); // the way to the guest is measured again each time
}

export const isOver = (state) => state?.phase === 'over';

// ---------------------------------------------------------------- what one player may see

/** Never the deck, and never what the other one has clicked: only that the guest's page should answer. */
export function view(state, seat) {
  const { phase, table, up, score, won, rest, open, asked, winner, last } = state;
  return {
    phase,
    table: phase === 'ready' ? table.map(() => null) : table,
    up,
    deck: state.deck.length,
    score,
    won,
    rest,
    open: seat === 0 && open ? { cards: open.cards, until: asked.at + WAIT_MS } : null,
    asked: seat === 1 && !asked.done ? asked.id : null,
    ready: state.ready[seat],
    winner,
    last,
  };
}
