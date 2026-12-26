// Lantern Rush, pure rules, for one to four. 81 cards, one for every mix of number, shape, colour and light. Nobody has a turn:
// whoever is first to click the third card of a trio gets it. Alone you play until no trio is left, and your time counts.
//
// "First" is when the click was made, not when it was heard of. So a trio waits until every other page has said that whatever was clicked there before is
// here: each is asked and answers by itself, and since messages keep their order, its earlier clicks have arrived once its answer has. The page that runs
// the game answers like all the others, only at once. It may be a different one at any time.
// Nobody waits for long: a trio counts after WAIT_MS without the answers that are missing, and nobody waits for a page that is known to be silent.
import { createRng } from '../../core/rng.js';

export const CARDS = 81;
export const TABLE = 12;       // cards on the table
export const PLACES = 21;      // no more are ever needed: 20 cards can lie there without a trio, 21 cannot
export const START_MS = 2400;  // from both pages being ready to the first cards
export const TURN_MS = 900;    // from a trio being taken to the next cards. Longer than the way to the guest, so both see them at once
export const EXTRA_MS = 700;   // three cards more, because there was no trio, follow this much later
export const PAUSE_MS = 3000;  // after a wrong three
export const WAIT_MS = 700;    // the longest a trio waits for an answer, and the furthest back a click counts
export const LONG_MS = 2500;   // the longest it waits after another page has taken over: they all have to find it first
const AT_ONCE_MS = 6;          // only the page that runs the game answers within this time
const OVERDUE_MS = 1000;       // no page has said for so long that the time is up: nobody ran the game meanwhile
export const LATE_MS = 8000;   // with more than two, the race starts without a page that has not shown the game by then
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
const replace = (list, seat, value) => list.map((v, s) => (s === seat ? value : v));
const share = (a, b) => a.cards.some((card) => b.cards.includes(card));

// ---------------------------------------------------------------- setup

export function setup({ seed, startingSeat, seats } = {}) {
  const count = [1, 3, 4].includes(seats) ? seats : 2, each = (value) => Array(count).fill(value);
  return deal({
    phase: 'ready',              // until all pages show the game | 'play' | 'over'
    ready: each(false),
    bots: each(false),           // a bot sits there: it has no page, so nobody ever waits for an answer from it
    start: null,                 // with more than two: from then on it goes without whoever is still missing
    began: null,                 // when the first cards are turned up
    deck: createRng(`lanterns:${seed}`).shuffle(Array.from({ length: CARDS }, (_, card) => card)),
    table: [],                   // by place: a card, or null
    up: [],                      // when the card there is turned up, on the clock of the room
    score: each(0),              // trios
    won: each(null),             // the last trio of each seat
    taken: [],                   // whose the trios were, one after the other
    rest: each(0),               // after a wrong three: clicks count again from here
    open: [],                    // trios that are not decided: { seat, cards, at, said, ask, since, wait }. wait: the seats whose answer is missing
    asked: { id: 0, at: 0 },     // the last question to all pages
    heard: each(0),              // the last one that each of them has answered
    trip: each(WAIT_MS),         // how long that took
    silent: each(false),         // with more than two: it did not answer in time, or has no connection. Nobody waits for it again until it says something
    runner: null,                // with more than two: whose page answers at once, because it runs the game
    calm: 0,                     // that has just changed, or it looks like it: until then nobody is taken for silent
    away: each(false),           // the others go on without them
    winner: null,                // a seat, or null if somebody shares the first place
    last: { n: 0, type: 'setup', seat: Number.isInteger(startingSeat) && startingSeat > 0 && startingSeat < count ? startingSeat : 0 },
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
  const most = Math.max(...state.score), first = state.score.indexOf(most);
  return { ...next, phase: 'over', winner: state.score.lastIndexOf(most) === first ? first : null };
}

// ---------------------------------------------------------------- actions
// { type: 'ready', bot }         my page shows the game: at the start, and again whenever it is shown anew or another page runs the game. bot: there is no page
// { type: 'claim', cards, at }   I clicked the third card, at this time on the clock of the room
// { type: 'seen', id, sure }     my page answers a question. sure: my trio really was on its way for that long, so its time is right
// { type: 'settle' }             the time is up
// { type: 'lost', who }          the connection of this seat is gone

export function reduce(state, action, ctx) {
  const seat = ctx?.seat, now = ctx?.now;
  if (!state || !action || typeof action !== 'object' || !Number.isInteger(seat) || seat < 0 || seat >= state.score.length || !Number.isFinite(now)) return state;
  if (state.phase === 'over') return state;
  switch (action.type) {
    case 'ready': return ready(state, seat, now, action.bot === true);
    case 'settle': return state.phase === 'ready' ? begin(state, now) : settle(state, now);
    case 'claim': return state.phase === 'play' ? claim(state, action, seat, now) : state;
    case 'seen': return state.phase === 'play' ? seen(state, action, seat, now) : state;
    case 'lost': return state.phase === 'play' ? lost(state, action, seat, now) : state;
    default: return state;
  }
}

/** The others go on without somebody, or they are back. A race does not stop for anybody, so there is only the start and an answer that nobody waits for now. */
export function away(state, seat, gone, { now } = {}) {
  if (typeof state?.away?.[seat] !== 'boolean' || state.away[seat] === gone) return state;
  const next = { ...state, away: replace(state.away, seat, gone === true) };
  if (!gone || state.phase === 'over') return next;
  return state.phase === 'ready' ? begin(next, now) : decide(excuse(next, [seat]), now);
}

const many = (state) => state.score.length > 2;
const ask = (state, now) => ({ ...state, asked: { id: state.asked.id + 1, at: now } });
/** This page has said something, so it is awake. */
const hear = (state, seat) => ({ ...state, silent: replace(state.silent, seat, false) });
/** Nobody waits for the answers of these seats, to questions up to this one. */
const excuse = (state, seats, id = Infinity) => ({ ...state, open: state.open.map((c) => (c.ask > id ? c : { ...c, wait: c.wait.filter((s) => !seats.includes(s)) })) });

function ready(state, seat, now, bot) {
  const next = { ...hear(state, seat), ready: replace(state.ready, seat, true), bots: replace(state.bots, seat, bot) };
  if (state.phase === 'play') return ask({ ...next, trip: replace(state.trip, seat, WAIT_MS), ...(many(state) && { calm: now + LONG_MS }) }, now); // the way to it may be another one now
  return state.ready[seat] ? state : begin({ ...next, start: state.start ?? (many(state) ? now + LATE_MS : null) }, now);
}

/** It starts when every page shows the game. With more than two, nobody waits for long. */
function begin(state, now) {
  const { ready, bots, away, start, table } = state;
  if (!ready.some((yes, s) => yes && !bots[s])) return state; // not before somebody can see it
  if (!ready.every((yes, s) => yes || away[s]) && !(ready.filter(Boolean).length > 1 && start !== null && now >= start)) return state;
  return ask({ ...state, phase: 'play', start: null, began: now + START_MS, up: table.map(() => now + START_MS), silent: ready.map((yes) => !yes) }, now);
}

function claim(state, { cards, at }, seat, now) {
  const { table, up, open, rest, bots, silent, away } = state;
  if (!Array.isArray(cards) || cards.length !== 3 || !cards.every(Number.isInteger) || new Set(cards).size !== 3 || !Number.isFinite(at)) return state;
  if (open.some((c) => c.seat === seat)) return state; // one at a time
  const places = cards.map((card) => table.indexOf(card));
  if (places.some((p) => p < 0 || up[p] > now)) return state; // one of them is gone, or not turned up yet
  // The time is only believed as far back as a message can have travelled, and never before the cards could be seen.
  const said = Math.min(now, Math.max(at, ...places.map((p) => up[p]))), mine = Math.max(said, now - Math.min(WAIT_MS, state.trip[seat] + SLACK_MS));
  if (mine < rest[seat]) return state;
  if (!isTrio(cards)) return { ...state, rest: replace(rest, seat, mine + PAUSE_MS), last: { n: state.last.n + 1, type: 'miss', seat, when: now } };
  // With more than two, a time that is not believed is a question to its own page as well: while no page ran the game, or a connection was gone for a moment,
  // a click can have been on its way for long. Until the answer comes, nobody knows who was earlier.
  const doubt = many(state) && mine > said, known = (s) => open.some((c) => c.seat === s && !c.wait.includes(s)); // whoever has a trio waiting clicks no other one
  const wait = rest.flatMap((_, s) => (!bots[s] && (s === seat ? doubt : !silent[s] && !away[s] && !known(s)) ? [s] : []));
  const heard = hear(state, seat), next = wait.length ? ask(heard, now) : heard, one = { seat, cards, at: mine, said, ask: next.asked.id, since: now, wait };
  // Whoever wants one of the same cards has said by that when they clicked. If their time is in doubt, only the answer to this question does.
  const others = open.map((c) => (!c.wait.includes(seat) || !share(c, one) ? c : doubt ? { ...c, ask: one.ask } : { ...c, wait: c.wait.filter((s) => s !== seat) }));
  return decide({ ...next, open: [...others, one] }, now);
}

/** Whatever was clicked there before the question is here now. */
function seen(state, { id, sure }, seat, now) {
  const { asked, heard, trip } = state;
  if (!Number.isInteger(id) || id <= heard[seat] || id > asked.id) return state;
  const latest = id === asked.id, took = now - asked.at;
  const other = many(state) && latest && took < AT_ONCE_MS && !heard.includes(id) && state.runner !== seat; // the first to answer, and at once: it runs the game now, and did not before
  const next = excuse({
    ...hear(state, seat), heard: replace(heard, seat, id), trip: latest ? replace(trip, seat, Math.min(WAIT_MS, took)) : trip,
    ...(other && { runner: seat, calm: now + LONG_MS }),
  }, [seat], id);
  return decide(sure === true && many(state) ? { ...next, open: next.open.map((c) => (c.seat === seat && c.ask <= id ? { ...c, at: c.said } : c)) } : next, now);
}

/** Only the page that runs the game sees that for itself. The others have it from there, later, and whoever was offline themselves would say it of everybody. */
function lost(state, { who }, seat, now) {
  if (!many(state) || seat !== state.runner || !Number.isInteger(who) || state.silent[who] !== false) return state;
  return decide(excuse({ ...state, silent: replace(state.silent, who, true) }, [who]), now);
}

const limit = ({ calm }, { since }) => Math.max(since + WAIT_MS, calm);
/** Whoever has not answered by now is not waited for. */
function settle(state, now) {
  const up = state.open.filter((c) => c.wait.length && now >= limit(state, c)), missing = [...new Set(up.flatMap((c) => c.wait))];
  if (!up.length) return decide(state, now);
  if (many(state) && now >= Math.min(...up.map((c) => limit(state, c))) + OVERDUE_MS) return ask({ ...state, calm: now + LONG_MS }, now); // what was clicked in that time is still on its way
  if (many(state)) return decide(excuse({ ...state, silent: state.silent.map((s, k) => s || missing.includes(k)) }, missing), now);
  return decide({ ...state, open: state.open.map((c) => (up.includes(c) ? { ...c, wait: [] } : c)) }, now);
}
/** When that is, if something is waiting. */
function dueAt(state) {
  const { phase, start, open, asked } = state, waiting = open.filter((c) => c.wait.length);
  if (phase !== 'play' || !open.length) return phase === 'ready' ? start : null;
  return waiting.length ? Math.min(...waiting.map((c) => limit(state, c))) : asked.at;
}

/**
 * Takes the first trio that is certain: every answer is here, and no earlier one wants a card of it. Only one at a time, so that every page sees each of them.
 * At the very same moment it goes to whoever has fewer trios, or else to each in turn.
 */
function decide(state, now) {
  const { score, last } = state, turn = (seat) => (seat + last.n) % score.length;
  const line = state.open.slice().sort((a, b) => a.at - b.at || score[a.seat] - score[b.seat] || turn(a.seat) - turn(b.seat));
  const first = line.find((c, i) => !c.wait.length && !line.slice(0, i).some((d) => share(c, d)));
  return first ? take(state, first, line.filter((c) => c !== first), now) : state;
}

/** `lead` says how many milliseconds later the next one clicked who wanted one of these cards, `second` who that was, `more` how many cards came because there was no trio. */
function take(state, { seat, cards, at }, others, now) {
  const places = cards.map((card) => state.table.indexOf(card)).sort((a, b) => a - b), second = others.find((c) => share(c, { cards }));
  const next = deal({
    ...state,
    open: others.filter((c) => !share(c, { cards })),
    table: state.table.map((card, p) => (places.includes(p) ? null : card)),
    score: replace(state.score, seat, state.score[seat] + 1),
    taken: [...state.taken, seat],
    won: replace(state.won, seat, places.map((p) => state.table[p])),
    last: { n: state.last.n + 1, type: 'take', seat, when: now, places, cards: places.map((p) => state.table[p]), at, lead: second ? second.at - at : null, second: second?.seat ?? null },
  }, now, places);
  // The way to everybody is measured again each time. And if another trio is certain already, the first answer brings it.
  return next.phase === 'over' || (next.open.length && next.open.every((c) => c.wait.length)) ? next : ask(next, now);
}

export const isOver = (state) => state?.phase === 'over';

// ---------------------------------------------------------------- what one player may see

/** Never the deck, and never what somebody else has clicked: only that this page should answer, and when the time is up. */
export function view(state, seat) {
  const { phase, began, table, up, score, won, taken, rest, open, asked, away, winner, last } = state, mine = open.find((c) => c.seat === seat);
  return {
    phase,
    began,
    table: phase === 'ready' ? table.map(() => null) : table,
    up,
    deck: state.deck.length,
    score,
    won,
    taken,
    rest,
    away,
    open: mine ? { cards: mine.cards, doubt: mine.wait.includes(seat) ? mine.since : null } : null, // doubt: it came in then, and the time I gave is not believed
    until: dueAt(state),
    asked: phase === 'play' && state.heard[seat] < asked.id ? asked.id : null,
    ready: state.ready[seat],
    missing: phase === 'ready' ? state.ready.flatMap((yes, s) => (yes ? [] : [s])) : [], // whose page does not show the game yet
    winner,
    last,
  };
}
