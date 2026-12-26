// Land the Plane, pure rules. A pilot and a co-pilot share one cockpit: each rolls four dice in secret, then they take turns
// putting one die on the panel. Seven rounds take them from 6000 ft down to the runway.
import { createRng } from '../../core/rng.js';
import { DEFAULT_FLIGHT, FLIGHTS, REROLLS_AT } from './flights.js';

export { DEFAULT_FLIGHT, FLIGHTS };
export const LAST_ROUND = 6; // rounds 0 to 6; the altitude in thousands of feet is LAST_ROUND - round
export const DICE = 4;
export const MAX_COFFEE = 3;
export const MAX_TILT = 2; // one mark further and the plane rolls over
export const MAX_PLANES = 12; // as many as there are: when all of them are on the approach, no other one comes
export const TRAFFIC_DIE = Object.freeze([2, 3, 3, 4, 4, 5]);

/** Every place a die can go. `takes` is null for any number. Flaps and brakes go in the order of `step`. */
const slot = (kind, role, takes = null, step = 0) => Object.freeze({ kind, role, takes, step });
export const SLOTS = Object.freeze({
  'axis-p': slot('axis', 'pilot'), 'axis-c': slot('axis', 'copilot'),
  'engine-p': slot('engine', 'pilot'), 'engine-c': slot('engine', 'copilot'),
  'gear-1': slot('gear', 'pilot', [1, 2], 0), 'gear-2': slot('gear', 'pilot', [3, 4], 1), 'gear-3': slot('gear', 'pilot', [5, 6], 2),
  'brakes-1': slot('brakes', 'pilot', [2], 0), 'brakes-2': slot('brakes', 'pilot', [4], 1), 'brakes-3': slot('brakes', 'pilot', [6], 2),
  'flaps-1': slot('flaps', 'copilot', [1, 2], 0), 'flaps-2': slot('flaps', 'copilot', [2, 3], 1),
  'flaps-3': slot('flaps', 'copilot', [4, 5], 2), 'flaps-4': slot('flaps', 'copilot', [5, 6], 3),
  'radio-p': slot('radio', 'pilot'), 'radio-c1': slot('radio', 'copilot'), 'radio-c2': slot('radio', 'copilot'),
  'coffee-1': slot('coffee', null), 'coffee-2': slot('coffee', null), 'coffee-3': slot('coffee', null),
});

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat } = {}) {
  const flight = typeof options?.flight === 'string' && Object.hasOwn(FLIGHTS, options.flight) ? options.flight : DEFAULT_FLIGHT;
  const pilot = startingSeat === 1 ? 1 : 0;
  return newTraffic({
    seed: String(seed), // hidden: every roll comes from it
    flight,
    pilot,           // the seat that flies; the pilot also starts, so roles swap with each rematch
    round: 0,
    phase: 'roll',   // 'roll' until both have rolled, then 'place'
    turn: pilot,
    rolled: [false, false],
    dice: [[], []],  // unplaced dice, { id, value, n }: hidden from the partner. `n` counts how often it was rolled again this round
    asked: null,     // the seat that still has to say which dice it rolls again, after the partner used a reroll
    placed: {},      // slot -> { seat, die, value }; a player's dice stay on the panel until they pick them up to roll
    tilt: 0,         // marks towards the co-pilot (positive) or the pilot (negative)
    speed: null,     // sum of this round's engines
    gear: [false, false, false],
    flaps: 0,
    brakes: 0,
    coffee: 0,
    rerolls: rerollAt(flight, 0),
    traffic: FLIGHTS[flight].spaces.map((space) => space.planes),
    arrivals: [],    // the traffic dice of this round, { value, space }: where each new plane went, null when there was none left
    pos: 0,          // our space on the approach
    over: null,      // { won, reason }
    last: { n: 0, type: 'setup' },
  });
}

const rerollAt = (flight, round) => (REROLLS_AT[FLIGHTS[flight].level].includes(LAST_ROUND - round) ? 1 : 0);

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
export const starterOf = (state, round = state.round) => (round % 2 ? 1 - state.pilot : state.pilot);
export const altitude = (state) => LAST_ROUND - state.round;
export const airportSpace = (state) => state.traffic.length - 1;
/** What is printed on a space of the approach: { planes, dice, curve }. */
export const spaceOf = (state, pos = state.pos) => FLIGHTS[state.flight].spaces[pos];

/** Up to this speed the plane stays where it is. Every landing gear switch raises it. */
export const holdUpTo = (state) => 4 + state.gear.filter(Boolean).length;
/** Up to this speed it moves one space, above it two. Every flap raises it. */
export const oneUpTo = (state) => 8 + state.flaps;
export const spacesFor = (state, speed) => (speed > oneUpTo(state) ? 2 : speed > holdUpTo(state) ? 1 : 0);
/** On the runway the plane stops up to this speed. Without a brake it never does. */
export const stopUpTo = (state) => state.brakes * 2;

/** Would this slot take that number from this player right now? Whose turn it is does not matter here. */
export function accepts(state, seat, id, value) {
  if (typeof id !== 'string' || !Object.hasOwn(SLOTS, id) || !Number.isInteger(value) || value < 1 || value > 6) return false;
  const { kind, role, takes, step } = SLOTS[id];
  if (Object.hasOwn(state.placed, id) || (role && role !== roleOf(state, seat)) || (takes && !takes.includes(value))) return false;
  // Gear and flaps that are already out still take a matching die, and nothing happens then. A brake does not.
  return kind === 'flaps' ? step <= state.flaps : kind === 'brakes' ? step === state.brakes : true;
}

// ---------------------------------------------------------------- actions
// { type: 'roll' }                          my four dice, once per round
// { type: 'place', die: id, slot, value }   value differs from the die by one for each coffee spent
// { type: 'reroll', dice: [ids] }           uses a reroll and rolls these dice again, in one go. It may be anybody's turn. Then the partner answers with
//                                           the same action, for any of their own dice or none, and nobody places a die before that
// There is no pass: with four dice each, some slot of your own always takes the one you hold.

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  switch (action.type) {
    case 'roll': return roll(state, seat);
    case 'place': return place(state, seat, action);
    case 'reroll': return reroll(state, seat, action.dice);
    default: return state;
  }
}

const swap = (pair, seat, value) => pair.map((v, s) => (s === seat ? value : v));

/** One die. It depends only on the seed and on which roll this is, so nothing about it has to be stored ahead of time. */
const throwDie = (state, seat, id, times) => createRng(`landing:${state.seed}:${state.round}:${seat}:${id}:${times}`).int(6) + 1;

function roll(state, seat) {
  if (state.phase !== 'roll' || state.rolled[seat]) return state;
  const rolled = swap(state.rolled, seat, true);
  return commit({
    ...state,
    rolled,
    phase: rolled[0] && rolled[1] ? 'place' : 'roll',
    dice: swap(state.dice, seat, Array.from({ length: DICE }, (_, id) => ({ id, value: throwDie(state, seat, id, 0), n: 0 }))),
    placed: Object.fromEntries(Object.entries(state.placed).filter(([, d]) => d.seat !== seat)),
    speed: null,
  }, { type: 'roll', seat });
}

function reroll(state, seat, ids) {
  const own = state.dice[seat], other = 1 - seat, answer = state.asked === seat, theirs = state.dice[other].length;
  if (state.phase !== 'place' || (!answer && (state.asked !== null || state.rerolls < 1))) return state;
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !ids.every((id) => own.some((d) => d.id === id))) return state;
  if (!answer && !ids.length && !theirs) return state; // nobody would roll anything
  return commit({
    ...state,
    rerolls: state.rerolls - (answer ? 0 : 1),
    asked: !answer && theirs ? other : null,
    dice: swap(state.dice, seat, own.map((d) => (ids.includes(d.id) ? { id: d.id, value: throwDie(state, seat, d.id, d.n + 1), n: d.n + 1 } : d))),
  }, { type: 'reroll', seat, count: ids.length, used: !answer });
}

function place(state, seat, { die, slot: id, value }) {
  if (state.phase !== 'place' || state.turn !== seat || state.asked !== null) return state;
  const own = state.dice[seat].find((d) => d.id === die);
  if (!own || !accepts(state, seat, id, value)) return state;
  const cups = Math.abs(value - own.value);
  if (cups > state.coffee) return state;
  const next = {
    ...state,
    dice: swap(state.dice, seat, state.dice[seat].filter((d) => d.id !== die)),
    placed: { ...state.placed, [id]: { seat, die, value } },
    coffee: state.coffee - cups,
  };
  const { changes, ...event } = EFFECTS[SLOTS[id].kind](next, value, SLOTS[id]);
  return endTurn({ ...next, ...changes }, { type: 'place', seat, die, slot: id, value, cups, ...event });
}

const crash = (reason) => ({ over: { won: false, reason } });

/** What a die does once it lies in its slot. Each returns the changed fields and what the event should tell. */
const EFFECTS = {
  axis(state) {
    const p = state.placed['axis-p'], c = state.placed['axis-c'];
    if (!p || !c) return {};
    const tilt = state.tilt + c.value - p.value; // it stays tilted into the next round
    return { changes: { tilt, ...(Math.abs(tilt) > MAX_TILT ? crash('spin') : {}) }, tilt };
  },
  engine(state) {
    const p = state.placed['engine-p'], c = state.placed['engine-c'];
    if (!p || !c) return {};
    const speed = p.value + c.value;
    if (state.round === LAST_ROUND) return { changes: { speed, ...(speed > stopUpTo(state) ? crash('overrun') : {}) }, speed, moved: 0 };
    let { pos } = state, end = {};
    for (let left = spacesFor(state, speed); left > 0 && !end.over; left--) { // a space is only left when nothing there forbids it
      const { curve } = spaceOf(state, pos);
      if (curve && !curve.includes(state.tilt)) end = crash('curve');
      else if (state.traffic[pos] > 0) end = crash('collision');
      else if (pos === airportSpace(state)) end = crash('overshoot');
      else pos++;
    }
    return { changes: { speed, pos, ...end }, speed, moved: pos - state.pos };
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
};

const commit = (state, event) => ({ ...state, last: { n: state.last.n + 1, ...event } });

function endTurn(state, event) {
  const next = commit(state, event), other = 1 - event.seat;
  if (next.over) return next;
  if (next.dice[other].length) return { ...next, turn: other };
  return next.dice[event.seat].length ? next : endRound(next);
}

function endRound(state) {
  if (!state.placed['axis-p'] || !state.placed['axis-c']) return { ...state, ...crash('axis') };
  if (!state.placed['engine-p'] || !state.placed['engine-c']) return { ...state, ...crash('engines') };
  if (state.round === LAST_ROUND) return { ...state, over: touchDown(state) };
  const round = state.round + 1;
  const next = {
    ...state,
    round,
    phase: 'roll',
    turn: starterOf(state, round),
    rolled: [false, false],
    rerolls: state.rerolls + rerollAt(state.flight, round),
    arrivals: [],
  };
  return round === LAST_ROUND && next.pos !== airportSpace(next) ? { ...next, ...crash('short') } : newTraffic(next);
}

/** The speed was already compared with the brakes when the second engine die was placed. */
function touchDown(state) {
  const reason = state.traffic.some((n) => n > 0) ? 'traffic'
    : !state.gear.every(Boolean) ? 'gear'
      : state.flaps < 4 ? 'flaps'
        : state.tilt !== 0 ? 'tilt' : null;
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
    placed: state.placed,
    tilt: state.tilt,
    speed: state.speed,
    gear: state.gear,
    flaps: state.flaps,
    brakes: state.brakes,
    coffee: state.coffee,
    rerolls: state.rerolls,
    traffic: state.traffic,
    arrivals: state.arrivals,
    pos: state.pos,
    over: state.over,
    last: state.last,
  };
}
