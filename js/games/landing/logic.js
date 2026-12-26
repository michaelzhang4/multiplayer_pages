// Land the Plane, pure rules. A pilot and a co-pilot share one cockpit: each rolls four dice in secret, then they take turns
// putting one die on the panel. Seven rounds take them from 6000 ft down to the runway. Harder flights add boards and ability cards.
import { createRng } from '../../core/rng.js';
import { DEFAULT_FLIGHT, FLIGHTS, flightOf } from './flights.js';

export { DEFAULT_FLIGHT, FLIGHTS };
export const LAST_ROUND = 6; // rounds 0 to 6; the altitude in thousands of feet is LAST_ROUND - round
export const DICE = 4;
export const HELD = DICE; // the id of a piece that is no die of my own: an intern's number, or the traffic die of a card
export const MAX_COFFEE = 3;
export const MAX_REROLLS = 3; // as many tokens as there are, those that still lie at an altitude included
export const MAX_TILT = 2; // one mark further and the plane rolls over
export const MAX_PLANES = 12; // as many as there are: when all of them are on the approach, no other one comes
export const TRAFFIC_DIE = Object.freeze([2, 3, 3, 4, 4, 5]);
export const FUEL = 20;
export const IDLE_BURN = 6; // what a round costs when nobody has put a die on the kerosene
export const ICE_SPEED = 5; // ice brakes hold up to this speed, once all of them are out
export const ROUND_MS = 60000; // a round against the clock
/** The wind by how far our nose is turned away from it, 0 to 10 of the 20 places around the ring. */
export const WIND = Object.freeze([3, 3, 2, 2, 1, 0, -1, -2, -2, -3, -3]);
export const RING = 20;
export const CARDS = Object.freeze(['anticipation', 'adaptation', 'mastery', 'synchronisation', 'together', 'control']);

/** Every place a die can go. `takes` is null for any number. Flaps, brakes and ice brakes go in the order of `step`. `board`: only on flights that have it. */
const slot = (kind, role, takes = null, step = 0, board = null) => Object.freeze({ kind, role, takes, step, board });
export const SLOTS = Object.freeze({
  'axis-p': slot('axis', 'pilot'), 'axis-c': slot('axis', 'copilot'),
  'engine-p': slot('engine', 'pilot'), 'engine-c': slot('engine', 'copilot'),
  'gear-1': slot('gear', 'pilot', [1, 2], 0), 'gear-2': slot('gear', 'pilot', [3, 4], 1), 'gear-3': slot('gear', 'pilot', [5, 6], 2),
  'brakes-1': slot('brakes', 'pilot', [2], 0), 'brakes-2': slot('brakes', 'pilot', [4], 1), 'brakes-3': slot('brakes', 'pilot', [6], 2),
  'flaps-1': slot('flaps', 'copilot', [1, 2], 0), 'flaps-2': slot('flaps', 'copilot', [2, 3], 1),
  'flaps-3': slot('flaps', 'copilot', [4, 5], 2), 'flaps-4': slot('flaps', 'copilot', [5, 6], 3),
  'radio-p': slot('radio', 'pilot'), 'radio-c1': slot('radio', 'copilot'), 'radio-c2': slot('radio', 'copilot'),
  'coffee-1': slot('coffee', null), 'coffee-2': slot('coffee', null), 'coffee-3': slot('coffee', null),
  fuel: slot('fuel', null, null, 0, 'fuel'),
  'intern-p': slot('intern', 'pilot', null, 0, 'intern'), 'intern-c': slot('intern', 'copilot', null, 0, 'intern'),
  // Two of the same number for each ice brake: the upper one from the pilot, the lower one from either.
  'ice-p1': slot('ice', 'pilot', [2], 0, 'ice'), 'ice-p2': slot('ice', 'pilot', [3], 1, 'ice'), 'ice-p3': slot('ice', 'pilot', [4], 2, 'ice'), 'ice-p4': slot('ice', 'pilot', [5], 3, 'ice'),
  'ice-b1': slot('ice', null, [2], 0, 'ice'), 'ice-b2': slot('ice', null, [3], 1, 'ice'), 'ice-b3': slot('ice', null, [4], 2, 'ice'), 'ice-b4': slot('ice', null, [5], 3, 'ice'),
});

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat } = {}) {
  const id = flightOf(options), flight = FLIGHTS[id], pilot = startingSeat === 1 ? 1 : 0;
  const state = {
    seed: String(seed), // hidden: every roll comes from it
    flight: id,
    pilot,           // the seat that flies; the pilot also starts, so roles swap with each rematch
    round: flight.first,
    phase: flight.cards ? 'cards' : 'roll', // 'cards' until both have marked the same ones, 'roll' until both have rolled, then 'place'
    turn: starterOf({ pilot }, flight.first),
    rolled: [false, false],
    dice: [[], []],  // unplaced dice, { id, value, n }: hidden from the partner. `n` counts how often it was rolled again this round
    asked: null,     // the seat that still has to say which dice it rolls again, after the partner used a reroll
    swap: null,      // { seat, die, value }: the die somebody offers for one of the partner's, who has to answer
    held: null,      // { seat, kind, value }: a piece to be placed before anything else, an 'intern' number or the 'traffic' die
    placed: {},      // slot -> { seat, die, value, by }; a player's dice stay on the panel until they pick them up to roll
    tilt: 0,         // marks towards the co-pilot (positive) or the pilot (negative)
    speed: null,     // sum of this round's engines, and the wind
    gear: [false, false, false],
    flaps: 0,
    brakes: 0,       // on ice, how many of the four
    coffee: 0,
    rerolls: 0,
    marks: [[], []], // the cards each of us would take
    cards: [],
    spent: [],       // the cards that have done their work in this round
    flipped: [false, false], // who has turned a die over: once a flight
    fuel: flight.boards.some((b) => b === 'fuel' || b === 'leak') ? FUEL : null,
    wind: flight.boards.includes('wind') ? 0 : null, // how far our nose is turned to the right, 0 to 19: at first the wind comes straight from behind
    interns: flight.boards.includes('intern') ? createRng(`landing:${seed}:interns`).shuffle([1, 2, 3, 4, 5, 6]) : [], // the pilot takes from the left, the co-pilot from the right
    deadline: null,  // when a round against the clock is over, on the host's clock
    traffic: flight.spaces.map((space) => space.planes),
    arrivals: [],    // the traffic dice of this round, { value, space }: where each new plane went, null when there was none left
    pos: 0,          // our space on the approach
    over: null,      // { won, reason }
    last: { n: 0, type: 'setup' },
  };
  state.rerolls = rerollAt(state, state.round);
  return state.phase === 'cards' ? state : newTraffic(state);
}

const rerollAt = (state, round) => (FLIGHTS[state.flight].rerolls.includes(LAST_ROUND - round) ? 1 : 0);

/** A round begins: the traffic die falls once for each of its signs on our space. The new plane comes in that many spaces ahead, ours being the first. */
function newTraffic(state) {
  const traffic = state.traffic.slice(), airport = traffic.length - 1;
  const rng = createRng(`landing:${state.seed}:${state.round}:traffic`);
  const arrivals = Array.from({ length: spaceOf(state).dice }, () => {
    const value = rng.pick(TRAFFIC_DIE), space = traffic.reduce((a, b) => a + b) < MAX_PLANES ? Math.min(state.pos + value - 1, airport) : null;
    if (space !== null) traffic[space]++;
    return { value, space };
  });
  return { ...state, traffic, arrivals };
}

// ---------------------------------------------------------------- questions about a position
// These read public fields only, so they accept a full state as well as a view.

export const roleOf = (state, seat) => (seat === state.pilot ? 'pilot' : 'copilot');
export const seatOf = (state, role) => (role === 'pilot' ? state.pilot : 1 - state.pilot);
/** The pilot starts the even rounds, the co-pilot the odd ones. */
export function starterOf(state, round = state.round) { return round % 2 ? 1 - state.pilot : state.pilot; }
export const altitude = (state) => LAST_ROUND - state.round;
export const airportSpace = (state) => state.traffic.length - 1;
/** What is printed on a space of the approach: { planes, dice, curve }. */
export const spaceOf = (state, pos = state.pos) => FLIGHTS[state.flight].spaces[pos];
export const hasBoard = (state, board) => FLIGHTS[state.flight].boards.includes(board);
/** Is this slot part of the cockpit on this flight? Ice brakes lie on top of the usual ones. */
export const isThere = (state, id) => (SLOTS[id].kind === 'brakes' ? !hasBoard(state, 'ice') : !SLOTS[id].board || hasBoard(state, SLOTS[id].board));

/** Up to this speed the plane stays where it is. Every landing gear switch raises it. */
export const holdUpTo = (state) => 4 + state.gear.filter(Boolean).length;
/** Up to this speed it moves one space, above it two. Every flap raises it. */
export const oneUpTo = (state) => 8 + state.flaps;
export const spacesFor = (state, speed) => (speed > oneUpTo(state) ? 2 : speed > holdUpTo(state) ? 1 : 0);
/** On the runway the plane stops up to this speed. Without a brake it never does. */
export const stopUpTo = (state) => (hasBoard(state, 'ice') ? state.brakes && state.brakes + 1 : state.brakes * 2);
/** What the wind adds to the engines. */
export const windOf = (state) => (state.wind === null ? 0 : WIND[Math.min(state.wind, RING - state.wind)]);
/** The next number an intern has for this side, or null. */
export const internFor = (state, role) => (role === 'pilot' ? state.interns[0] : state.interns.at(-1)) ?? null;
/** Reroll tokens nobody has and no altitude still brings. */
export const spareRerolls = (state) => MAX_REROLLS - state.rerolls - FLIGHTS[state.flight].rerolls.filter((at) => at < altitude(state)).length;

/** Would this slot take that number from this player right now, as a die or as the piece they have to place first? Whose turn it is does not matter here. */
export function accepts(state, seat, id, value) {
  if (typeof id !== 'string' || !Object.hasOwn(SLOTS, id) || !Number.isInteger(value) || value < 1 || value > 6) return false;
  const { kind, role, takes, step } = SLOTS[id], piece = state.held?.seat === seat ? state.held.kind : null;
  if (!isThere(state, id) || Object.hasOwn(state.placed, id) || (takes && !takes.includes(value))) return false;
  if (role && role !== roleOf(state, seat) && piece !== 'traffic') return false; // the traffic die goes to either side,
  if (piece === 'traffic' && (value < 2 || value > 5)) return false; // but it has no 1 and no 6, also with coffee
  if (kind === 'coffee') return piece !== 'intern';
  if (kind === 'intern') { const next = internFor(state, role); return next !== null && next !== value; }
  // Gear and flaps that are already out still take a matching die, and nothing happens then. A brake does not.
  return kind === 'flaps' ? step <= state.flaps : kind === 'brakes' || kind === 'ice' ? step === state.brakes : true;
}

/** Nothing I could place now fits anywhere, whatever the coffee does. Has to see my dice. */
export function stuck(state, seat) {
  const mine = state.held?.seat === seat ? [state.held] : state.dice[seat], reach = mine[0]?.kind === 'intern' ? 0 : state.coffee;
  return !mine.some(({ value }) => Object.keys(SLOTS).some((id) => [1, 2, 3, 4, 5, 6].some((v) => Math.abs(v - value) <= reach && accepts(state, seat, id, v))));
}

/** May this player use that card now? */
export function canUse(state, seat, card) {
  if (!state.cards.includes(card) || state.phase !== 'place' || state.over || state.asked !== null || state.swap || !state.dice[seat].length) return false;
  if (card === 'together') return !state.spent.includes(card) && state.dice[1 - seat].length > 0; // at any time
  if (state.turn !== seat || state.held) return false;
  if (card === 'anticipation') return !state.spent.includes(card) && seat === starterOf(state) && state.dice[seat].length === DICE;
  return card === 'adaptation' && !state.flipped[seat];
}

// ---------------------------------------------------------------- actions
// { type: 'card', card }                    marks a card, or takes the mark back. When both have marked the same ones, the flight begins
// { type: 'roll' }                          my four dice, once per round
// { type: 'place', die: id, slot, value }   value differs from the die by one for each coffee spent. While I hold another piece, its id is HELD
// { type: 'leave', die: id }                puts aside an intern's number I do not want, or a die when none of mine fits anywhere
// { type: 'reroll', dice: [ids] }           uses a reroll and rolls these dice again, in one go. It may be anybody's turn. Then the partner answers with
//                                           the same action, for any of their own dice or none, and nobody places a die before that
// { type: 'again', die: id }                Anticipation: whoever starts the round rolls one die again
// { type: 'flip', die: id }                 Adaptation: turns a die upside down
// { type: 'swap', die: id }                 Working Together: offers a die, or answers with one. The two change their values
// { type: 'time' }                          the clock has run out. Before that it does nothing, after that nothing else counts

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  if (state.deadline !== null && ctx.now >= state.deadline) return action.type === 'time' ? endRound(commit(state, { type: 'time' }), true) : state;
  switch (action.type) {
    case 'card': return mark(state, seat, action.card);
    case 'roll': return roll(state, seat, ctx.now);
    case 'place': return place(state, seat, action);
    case 'leave': return leave(state, seat, action.die);
    case 'reroll': return reroll(state, seat, action.dice);
    case 'again': return change(state, seat, action.die, 'anticipation');
    case 'flip': return change(state, seat, action.die, 'adaptation');
    case 'swap': return trade(state, seat, action.die);
    default: return state;
  }
}

const put = (pair, seat, value) => pair.map((v, s) => (s === seat ? value : v));
const commit = (state, event) => ({ ...state, last: { n: state.last.n + 1, ...event } });
const crash = (reason) => ({ over: { won: false, reason } });

function mark(state, seat, card) {
  const most = FLIGHTS[state.flight].cards, mine = state.marks[seat];
  if (state.phase !== 'cards' || !CARDS.includes(card)) return state;
  const on = !mine.includes(card), now = on ? [...mine, card].slice(-most) : mine.filter((c) => c !== card); // with one too many the first mark goes
  const next = commit({ ...state, marks: put(state.marks, seat, now) }, { type: 'card', seat, card, on });
  if (now.length < most || !now.every((c) => state.marks[1 - seat].includes(c))) return next;
  return newTraffic({ ...next, phase: 'roll', cards: CARDS.filter((c) => now.includes(c)) });
}

/** One die. It depends only on the seed and on which roll this is, so nothing about it has to be stored ahead of time. */
const throwDie = (state, seat, id, times) => ({ id, value: createRng(`landing:${state.seed}:${state.round}:${seat}:${id}:${times}`).int(6) + 1, n: times });

function roll(state, seat, now) {
  if (state.phase !== 'roll' || state.rolled[seat]) return state;
  const rolled = put(state.rolled, seat, true), both = rolled[0] && rolled[1], clock = hasBoard(state, 'clock');
  const four = (who) => Array.from({ length: DICE }, (_, id) => throwDie(state, who, id, 0));
  return commit({
    ...state,
    rolled,
    phase: both ? 'place' : 'roll',
    dice: !clock ? put(state.dice, seat, four(seat)) : both ? [four(0), four(1)] : state.dice, // against the clock both see their dice at the same moment
    deadline: clock && both ? (Number.isFinite(now) ? now : 0) + ROUND_MS : null,
    placed: Object.fromEntries(Object.entries(state.placed).filter(([, d]) => d.seat !== seat)),
    speed: null,
  }, { type: 'roll', seat });
}

function reroll(state, seat, ids) {
  const own = state.dice[seat], other = 1 - seat, answer = state.asked === seat, theirs = state.dice[other].length;
  if (state.phase !== 'place' || state.swap || (!answer && (state.asked !== null || state.rerolls < 1))) return state;
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !ids.every((id) => own.some((d) => d.id === id))) return state;
  if (!answer && !ids.length && !theirs) return state; // nobody would roll anything
  return commit({
    ...state,
    rerolls: state.rerolls - (answer ? 0 : 1),
    asked: !answer && theirs ? other : null,
    dice: put(state.dice, seat, own.map((d) => (ids.includes(d.id) ? throwDie(state, seat, d.id, d.n + 1) : d))),
  }, { type: 'reroll', seat, count: ids.length, used: !answer });
}

/** A card that changes one of my own dice. The partner only hears that it was used. */
function change(state, seat, id, card) {
  if (!canUse(state, seat, card) || !state.dice[seat].some((d) => d.id === id)) return state;
  const again = card === 'anticipation', dice = state.dice[seat].map((d) => (d.id !== id ? d : again ? throwDie(state, seat, id, d.n + 1) : { ...d, value: 7 - d.value }));
  return commit({ ...state, dice: put(state.dice, seat, dice), ...(again ? { spent: [...state.spent, card] } : { flipped: put(state.flipped, seat, true) }) }, { type: again ? 'again' : 'flip', seat });
}

/** Two dice change their values. The offer lies open, because after the swap both of us know both numbers anyway. */
function trade(state, seat, id) {
  const own = state.dice[seat].find((d) => d.id === id), { swap } = state;
  if (!own || (swap ? swap.seat === seat : !canUse(state, seat, 'together'))) return state;
  if (!swap) return commit({ ...state, swap: { seat, die: id, value: own.value }, spent: [...state.spent, 'together'] }, { type: 'swap', seat, value: own.value });
  const change = (all, die, value) => all.map((d) => (d.id === die ? { ...d, value } : d));
  const dice = state.dice.map((all, s) => (s === seat ? change(all, id, swap.value) : change(all, swap.die, own.value)));
  return commit({ ...state, dice, swap: null }, { type: 'swap', seat, value: own.value, back: swap.value });
}

/** What this player may put down right now: one of their dice, the piece they have to place first, or nothing. */
function inHand(state, seat, id) {
  if (state.phase !== 'place' || state.asked !== null || state.swap) return null;
  if (state.held) return state.held.seat === seat && id === HELD ? state.held : null;
  return (state.turn === seat && state.dice[seat].find((d) => d.id === id)) || null;
}
const without = (state, seat, id) => ({ ...state, held: null, dice: put(state.dice, seat, state.dice[seat].filter((d) => d.id !== id)) });

function place(state, seat, { die, slot: id, value }) {
  const piece = inHand(state, seat, die), by = state.held?.kind ?? null;
  if (!piece || !accepts(state, seat, id, value)) return state;
  const cups = Math.abs(value - piece.value);
  if (cups > (by === 'intern' ? 0 : state.coffee)) return state;
  const next = { ...without(state, seat, die), placed: { ...state.placed, [id]: { seat, die, value, by } }, coffee: state.coffee - cups };
  const { changes, ...event } = EFFECTS[SLOTS[id].kind](next, value, SLOTS[id], seat);
  return goOn({ ...next, ...changes }, { type: 'place', seat, die, slot: id, value, cups, by, ...event });
}

function leave(state, seat, die) {
  const by = state.held?.kind ?? null;
  if (!inHand(state, seat, die) || (by !== 'intern' && !stuck(state, seat))) return state;
  return goOn(without(state, seat, die), { type: 'leave', seat, by });
}

/** What a die does once it lies in its slot. Each returns the changed fields and what the event should tell. */
const EFFECTS = {
  axis(state) {
    const p = state.placed['axis-p'], c = state.placed['axis-c'];
    if (!p || !c) return {};
    const tilt = state.tilt + c.value - p.value; // it stays tilted into the next round
    if (Math.abs(tilt) > MAX_TILT) return { changes: { tilt, ...crash('spin') }, tilt };
    const changes = { tilt, wind: state.wind === null ? null : (state.wind + tilt + RING) % RING }; // the nose turns by the tilt, also if that has not changed
    if (p.value !== c.value || !state.cards.includes('control')) return { changes, tilt };
    const room = state.coffee < MAX_COFFEE;
    return { changes: { ...changes, coffee: state.coffee + (room ? 1 : 0) }, tilt, gain: room ? 'coffee' : 'none' };
  },
  engine(state) {
    const p = state.placed['engine-p'], c = state.placed['engine-c'];
    if (!p || !c) return {};
    const speed = p.value + c.value + windOf(state), changes = { speed }, tell = { speed, moved: 0 };
    if (p.value === c.value && state.cards.includes('mastery')) {
      tell.gain = spareRerolls(state) > 0 ? 'reroll' : 'none';
      if (tell.gain === 'reroll') changes.rerolls = state.rerolls + 1;
    }
    if (hasBoard(state, 'leak')) {
      tell.burnt = Math.abs(p.value - c.value) + 1;
      changes.fuel = state.fuel - tell.burnt;
      if (changes.fuel < 0) return { changes: { ...changes, ...crash('fuel') }, ...tell };
    }
    if (state.round === LAST_ROUND) return { changes: { ...changes, ...(speed > (hasBoard(state, 'ice') ? ICE_SPEED : stopUpTo(state)) ? crash('overrun') : {}) }, ...tell };
    let { pos } = state, end = {};
    for (let left = spacesFor(state, speed); left > 0 && !end.over; left--) { // a space is only left when nothing there forbids it
      const { curve } = spaceOf(state, pos);
      if (curve && !curve.includes(state.tilt)) end = crash('curve');
      else if (state.traffic[pos] > 0) end = crash('collision');
      else if (pos === airportSpace(state)) end = crash('overshoot');
      else pos++;
    }
    return { changes: { ...changes, pos, ...end }, ...tell, moved: pos - state.pos };
  },
  radio(state, value) {
    const space = state.pos + value - 1; // 1 is the space we are in
    if (!(state.traffic[space] > 0)) return { cleared: null };
    return { changes: { traffic: state.traffic.map((n, i) => (i === space ? n - 1 : n)) }, cleared: space };
  },
  gear: (state, value, { step }) => (state.gear[step] ? { on: false } : { changes: { gear: state.gear.map((on, i) => on || i === step) }, on: true }),
  flaps: (state, value, { step }) => (step < state.flaps ? { on: false } : { changes: { flaps: step + 1 }, on: true }),
  brakes: (state) => ({ changes: { brakes: state.brakes + 1 }, on: true }),
  coffee: (state) => (state.coffee < MAX_COFFEE ? { changes: { coffee: state.coffee + 1 }, on: true } : { on: false }),
  fuel: (state, value) => ({ changes: { fuel: state.fuel - value, ...(state.fuel < value ? crash('fuel') : {}) }, burnt: value }),
  /** Whoever placed the die gets the number, also when it was the traffic die on the other side. */
  intern(state, value, { role }, seat) {
    const token = internFor(state, role);
    return { changes: { interns: role === 'pilot' ? state.interns.slice(1) : state.interns.slice(0, -1), held: { seat, kind: 'intern', value: token } }, token };
  },
  /** One alone does nothing. If the other one does not follow in the same round, it was in vain. */
  ice(state, value, { step }) {
    return state.placed[`ice-p${step + 1}`] && state.placed[`ice-b${step + 1}`] ? { changes: { brakes: state.brakes + 1 }, on: true } : { on: false };
  },
};

/** After a die has done its work: whoever holds another piece now goes on with it. Only when that is done it is the other one's turn. */
function goOn(state, event) {
  const next = commit(state, event), lies = (kind) => Object.keys(next.placed).some((id) => SLOTS[id].kind === kind);
  if (next.over) return { ...next, deadline: null };
  if (next.held) return next;
  if (next.cards.includes('synchronisation') && !next.spent.includes('synchronisation') && lies('gear') && lies('flaps')) {
    const value = createRng(`landing:${next.seed}:${next.round}:synchronisation`).pick(TRAFFIC_DIE);
    return { ...next, spent: [...next.spent, 'synchronisation'], held: { seat: seatOf(next, 'copilot'), kind: 'traffic', value }, last: { ...next.last, sky: value } };
  }
  const { turn } = next, other = 1 - turn;
  if (next.dice[other].length) return { ...next, turn: other };
  return next.dice[turn].length ? next : endRound(next);
}

/** `late`: the clock has ended it. What still lay in the trays does not count. */
function endRound(state, late = false) {
  const end = { ...state, dice: [[], []], asked: null, swap: null, held: null, spent: [], deadline: null };
  if (!state.placed['axis-p'] || !state.placed['axis-c']) return { ...end, ...crash(late ? 'time' : 'axis') };
  if (!state.placed['engine-p'] || !state.placed['engine-c']) return { ...end, ...crash(late ? 'time' : 'engines') };
  if (hasBoard(state, 'fuel') && !state.placed.fuel) end.fuel -= IDLE_BURN;
  const dry = end.fuel !== null && end.fuel < 0 ? crash('fuel') : null;
  if (state.round === LAST_ROUND) return { ...end, ...(dry ?? { over: touchDown(state) }) };
  const round = state.round + 1;
  const next = {
    ...end,
    round,
    phase: 'roll',
    turn: starterOf(state, round),
    rolled: [false, false],
    rerolls: state.rerolls + rerollAt(state, round),
    arrivals: [],
  };
  if (round === LAST_ROUND && next.pos !== airportSpace(next)) return { ...next, ...crash('short') };
  return dry ? { ...next, ...dry } : newTraffic(next);
}

/** The speed was already compared with the brakes when the second engine die was placed. */
function touchDown(state) {
  const reason = state.traffic.some((n) => n > 0) ? 'traffic'
    : !state.gear.every(Boolean) ? 'gear'
      : state.flaps < 4 ? 'flaps'
        : state.tilt !== 0 ? 'tilt'
          : hasBoard(state, 'ice') && state.brakes < 4 ? 'ice'
            : state.interns.length ? 'intern' : null;
  return { won: !reason, reason: reason ?? 'landed' };
}

export const isOver = (state) => !!state?.over;

// ---------------------------------------------------------------- what one player may see

/** An explicit list, so a new field stays private until somebody adds it here. The partner's dice are ids without values, always. */
export function view(state, seat) {
  return {
    seat,
    flight: state.flight,
    pilot: state.pilot,
    round: state.round,
    phase: state.phase,
    turn: state.turn,
    rolled: state.rolled,
    dice: state.dice.map((dice, s) => (s === seat ? dice : dice.map(({ id }) => ({ id })))),
    asked: state.asked,
    swap: state.swap,
    held: state.held,
    placed: state.placed,
    tilt: state.tilt,
    speed: state.speed,
    gear: state.gear,
    flaps: state.flaps,
    brakes: state.brakes,
    coffee: state.coffee,
    rerolls: state.rerolls,
    marks: state.marks,
    cards: state.cards,
    spent: state.spent,
    flipped: state.flipped,
    fuel: state.fuel,
    wind: state.wind,
    interns: state.interns,
    deadline: state.deadline,
    traffic: state.traffic,
    arrivals: state.arrivals,
    pos: state.pos,
    over: state.over,
    last: state.last,
  };
}
