// Land the Plane, pure rules. A pilot and a co-pilot share one cockpit: each rolls four dice in secret, then they take turns
// putting one die on the panel. Seven rounds take them from 6000 ft down to the runway.
import { createRng } from '../../core/rng.js';

export const LAST_ROUND = 6; // rounds 0 to 6; the altitude in thousands of feet is LAST_ROUND - round
export const DICE = 4;
export const MAX_COFFEE = 3;
export const MAX_TILT = 2; // one mark further and the plane rolls over

/**
 * Airports are this game's own. `traffic` counts the other planes in each space, from where we start to the airport itself.
 * `rerolls` lists the altitudes (in thousands of feet) that bring a reroll.
 */
export const AIRPORTS = {
  lantern: { name: 'Lantern Bay', traffic: [0, 1, 0, 2, 1, 2, 1], rerolls: [6, 2] },
  juniper: { name: 'Juniper Pass', traffic: [0, 1, 1, 2, 1, 2, 2, 1, 2], rerolls: [6] },
  thimble: { name: 'Cape Thimble', traffic: [0, 2, 3, 2, 3, 3], rerolls: [5] },
};
export const DEFAULT_AIRPORT = 'lantern';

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
  const airport = typeof options?.airport === 'string' && Object.hasOwn(AIRPORTS, options.airport) ? options.airport : DEFAULT_AIRPORT;
  const pilot = startingSeat === 1 ? 1 : 0;
  return {
    seed: String(seed), // hidden: every roll comes from it
    airport,
    pilot,           // the seat that flies; the pilot also starts, so roles swap with each rematch
    round: 0,
    phase: 'roll',   // 'roll' until both have rolled, then 'place'
    turn: pilot,
    rolled: [false, false],
    dice: [[], []],  // unplaced dice, { id, value }: hidden from the partner
    times: [Array(DICE).fill(0), Array(DICE).fill(0)], // how often each die was rolled again this round
    again: [[], []], // ids of the dice each player may still roll again on the reroll that was used
    placed: {},      // slot -> { seat, die, value }; a player's dice stay on the panel until they pick them up to roll
    tilt: 0,         // marks towards the co-pilot (positive) or the pilot (negative)
    speed: null,     // sum of this round's engines
    gear: [false, false, false],
    flaps: 0,
    brakes: 0,
    coffee: 0,
    rerolls: AIRPORTS[airport].rerolls.includes(LAST_ROUND) ? 1 : 0,
    traffic: AIRPORTS[airport].traffic.slice(),
    pos: 0,          // our space on the approach
    over: null,      // { won, reason }
    last: { n: 0, type: 'setup' },
  };
}

// ---------------------------------------------------------------- questions about a position
// These read public fields only, so they accept a full state as well as a view.

export const roleOf = (state, seat) => (seat === state.pilot ? 'pilot' : 'copilot');
export const seatOf = (state, role) => (role === 'pilot' ? state.pilot : 1 - state.pilot);
/** The pilot starts the even rounds, the co-pilot the odd ones. */
export const starterOf = (state, round = state.round) => (round % 2 ? 1 - state.pilot : state.pilot);
export const altitude = (state) => LAST_ROUND - state.round;
export const airportSpace = (state) => state.traffic.length - 1;

/** Up to this speed the plane stays where it is. Every landing gear switch raises it. */
export const holdUpTo = (state) => 4 + state.gear.filter(Boolean).length;
/** Up to this speed it moves one space, above it two. Every flap raises it. */
export const oneUpTo = (state) => 8 + state.flaps;
export const spacesFor = (state, speed) => (speed > oneUpTo(state) ? 2 : speed > holdUpTo(state) ? 1 : 0);
/** On the runway the speed has to be lower than this. */
export const brakePower = (state) => state.brakes * 2;

/** Would this slot take that number from this player right now? Whose turn it is does not matter here. */
export function accepts(state, seat, id, value) {
  if (typeof id !== 'string' || !Object.hasOwn(SLOTS, id) || !Number.isInteger(value) || value < 1 || value > 6) return false;
  const { kind, role, takes, step } = SLOTS[id];
  if (Object.hasOwn(state.placed, id) || (role && role !== roleOf(state, seat)) || (takes && !takes.includes(value))) return false;
  // A switch that is already on still takes a matching die; nothing happens then.
  return kind === 'flaps' || kind === 'brakes' ? step <= state[kind] : true;
}

// ---------------------------------------------------------------- actions
// { type: 'roll' }                                  my four dice, once per round
// { type: 'place', die: id, slot, value }           value differs from the die by one for each coffee spent
// { type: 'reroll', die: id }                       the first one uses a token, then both may roll each unplaced die again once
// There is no pass: with four dice each, some slot of your own always takes the one you hold.

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  switch (action.type) {
    case 'roll': return roll(state, seat);
    case 'place': return place(state, seat, action);
    case 'reroll': return reroll(state, seat, action.die);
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
    dice: swap(state.dice, seat, Array.from({ length: DICE }, (_, id) => ({ id, value: throwDie(state, seat, id, 0) }))),
    placed: Object.fromEntries(Object.entries(state.placed).filter(([, d]) => d.seat !== seat)),
    speed: null,
  }, { type: 'roll', seat });
}

function reroll(state, seat, id) {
  const own = state.dice[seat].find((d) => d.id === id);
  if (state.phase !== 'place' || !own) return state;
  const free = state.again[seat].includes(id);
  if (!free && state.rerolls < 1) return state;
  const again = free ? state.again : state.dice.map((dice) => dice.map((d) => d.id));
  const times = state.times[seat][id] + 1;
  const value = throwDie(state, seat, id, times);
  return commit({
    ...state,
    rerolls: state.rerolls - (free ? 0 : 1),
    again: swap(again, seat, again[seat].filter((x) => x !== id)),
    times: swap(state.times, seat, swap(state.times[seat], id, times)),
    dice: swap(state.dice, seat, state.dice[seat].map((d) => (d.id === id ? { id, value } : d))),
  }, { type: 'reroll', seat, die: id, used: !free });
}

function place(state, seat, { die, slot: id, value }) {
  if (state.phase !== 'place' || state.turn !== seat) return state;
  const own = state.dice[seat].find((d) => d.id === die);
  if (!own || !accepts(state, seat, id, value)) return state;
  const cups = Math.abs(value - own.value);
  if (cups > state.coffee) return state;
  const next = {
    ...state,
    dice: swap(state.dice, seat, state.dice[seat].filter((d) => d.id !== die)),
    again: swap(state.again, seat, []), // placing a die ends the chance to roll the others again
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
    if (state.round === LAST_ROUND) return { changes: { speed, ...(speed < brakePower(state) ? {} : crash('overrun')) }, speed, moved: 0 };
    let { pos } = state, end = {};
    for (let left = spacesFor(state, speed); left > 0 && !end.over; left--) {
      if (state.traffic[pos] > 0) end = crash('collision');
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
  brakes: (state, value, { step }) => (step < state.brakes ? { on: false } : { changes: { brakes: step + 1 }, on: true }),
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
    times: state.times.map((t) => t.map(() => 0)),
    again: [[], []],
    rerolls: state.rerolls + (AIRPORTS[state.airport].rerolls.includes(LAST_ROUND - round) ? 1 : 0),
  };
  return round === LAST_ROUND && next.pos !== airportSpace(next) ? { ...next, ...crash('short') } : next;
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
    airport: state.airport,
    pilot: state.pilot,
    round: state.round,
    phase: state.phase,
    turn: state.turn,
    rolled: state.rolled,
    dice: state.dice.map((dice, s) => (s === seat ? dice : dice.map(({ id }) => ({ id })))),
    again: state.again,
    placed: state.placed,
    tilt: state.tilt,
    speed: state.speed,
    gear: state.gear,
    flaps: state.flaps,
    brakes: state.brakes,
    coffee: state.coffee,
    rerolls: state.rerolls,
    traffic: state.traffic,
    pos: state.pos,
    over: state.over,
    last: state.last,
  };
}
