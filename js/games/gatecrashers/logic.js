// Gatecrashers rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// Every day a crowd stands at each player's gate. First both hire: { type: 'hire', u } takes one from the crowd at the OTHER gate, and
// { type: 'wish', u } shows the partner whom I would like to see gone from mine. Then both put their lines in order: { type: 'swap', a, b }.
// { type: 'ready', on, day, phase } ends a step once both have said it. Until then either can take it back, and changing something does.
// Then both battles are fought (fight.js) and the next day begins. On a boss day nobody can be hired.
//
// Monsters are { u, id, evolved, atk, hp }. `u` is a number of its own for each of them. Rows are front first.
import { createRng } from '../../core/rng.js';
import { fight } from './fight.js';
import { IDS, KINDS, abilityOf } from './roster.js';

export const DAYS = 8;
export const HEARTS = 12;
export const CROWD = 4;           // monsters at each gate
export const PLACES = 5;          // in a line
export const START = 3;           // monsters each player begins with
export const LEFT_OUT = 3;        // of the twelve kinds, different ones in every run
export const EVOLVE = 3;          // a second one of a kind, and every further one: this much more attack and health
export const BOSS = { 4: 6, 8: 8 }; // day -> how many come
/** The crowd is wild: on each day it has this much more attack and health than in roster.js. Whoever is hired calms down. */
export const WILD = [0, 2, 4, 7, 8, 10, 13, 15, 16];

export const isBoss = (day) => Object.hasOwn(BOSS, day);
const clone = (m) => ({ ...m });

// ---------------------------------------------------------------- the crowds

/** Everything that is left to chance on a day comes from the seed and the day, so both runs of a seed meet the same crowds. */
const rngFor = (s, day) => createRng(`gatecrashers:${s.seed}:${day}`);

const hitsByHealth = (id) => !!KINDS[id].can[0].ox;

function newcomer(s, id, more = 0, evolved = false) {
  const { atk, hp } = KINDS[id], n = more + (evolved ? EVOLVE : 0);
  return { u: s.next++, id, evolved, atk: hitsByHealth(id) ? 0 : atk + n, hp: hp + n };
}

/** The same monster without the wildness of the crowd it stands in. */
export const calm = (m) => ({ ...m, atk: hitsByHealth(m.id) ? 0 : KINDS[m.id].atk + (m.evolved ? EVOLVE : 0), hp: KINDS[m.id].hp + (m.evolved ? EVOLVE : 0) });

/** The kinds that took the most hearts come back evolved. If they are too few, others come along as they are. */
export const wanted = (taken) => Object.entries(taken).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id);
function bossCrowd(s, day, rng) {
  const most = BOSS[day], back = wanted(s.taken).slice(0, most), all = back.map((id) => newcomer(s, id, WILD[day], true));
  for (const id of rng.shuffle(s.kinds.filter((id) => !back.includes(id)))) if (all.length < most) all.push(newcomer(s, id, WILD[day]));
  const mixed = rng.shuffle(all);
  return [0, 1].map((gate) => mixed.filter((_, i) => i % 2 === gate));
}

function morning(s) {
  const rng = rngFor(s, s.day);
  if (isBoss(s.day)) s.crowds = bossCrowd(s, s.day, rng);
  else { const ids = rng.shuffle(s.kinds); s.crowds = [0, 1].map((gate) => ids.slice(gate * CROWD, (gate + 1) * CROWD).map((id) => newcomer(s, id, WILD[s.day]))); }
  s.phase = isBoss(s.day) ? 'arrange' : 'hire';
  s.hires = [null, null];
  s.wishes = [null, null];
  s.ready = [false, false];
}

// ---------------------------------------------------------------- the run

export function setup({ seed, startingSeat = 0 } = {}) {
  const rng = createRng(`gatecrashers:${seed}:run`), kinds = rng.shuffle(IDS).slice(LEFT_OUT);
  const s = {
    seed: String(seed),
    kinds,
    first: startingSeat === 1 ? 1 : 0,
    day: 1,
    phase: 'hire',          // hire | arrange | over
    hearts: HEARTS,
    taken: {},              // kind -> hearts it has taken
    lines: [[], []],        // by seat. While arranging there can be a sixth: that one leaves
    crowds: [[], []],       // by the seat whose gate it is
    hires: [null, null],    // whom each wants from the crowd at the other gate
    wishes: [null, null],   // whom each would like the partner to hire away
    ready: [false, false],
    next: 1,
    fight: null,            // the last battle, see `battle`
    won: null,
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0 },
  };
  const own = rng.shuffle(kinds);
  s.lines = [0, 1].map((seat) => own.slice(seat * START, (seat + 1) * START).map((id) => newcomer(s, id)));
  morning(s);
  return s;
}

export const twinOf = (line, id) => line.find((m) => m.id === id) ?? null;

/**
 * The line once `m` has joined, straight from the crowd. Nobody stands in a line twice: a second one of a kind makes the first one evolve and
 * grow, every further one makes it grow again. If all places are taken, the one with the least attack and health steps out and stands sixth.
 */
export function welcome(line, m) {
  const twin = twinOf(line, m.id);
  if (twin) return line.map((x) => (x === twin ? { ...x, evolved: true, atk: hitsByHealth(x.id) ? 0 : x.atk + EVOLVE, hp: x.hp + EVOLVE } : clone(x)));
  if (line.length < PLACES) return [...line.map(clone), calm(m)];
  const worth = (x) => (hitsByHealth(x.id) ? 2 * x.hp : x.atk + x.hp), weakest = line.reduce((a, b) => (worth(b) <= worth(a) ? b : a));
  return [...line.map((x) => (x === weakest ? calm(m) : clone(x))), clone(weakest)];
}

const more = (m, n) => (n ? { ...m, atk: hitsByHealth(m.id) ? 0 : m.atk + n, hp: m.hp + n } : m);

/** What a player's line looks like the next morning. */
export const grow = (line) => line.map((m, i) => more(m, (abilityOf(m).grow ?? 0) + (line[i + 1] ? abilityOf(line[i + 1]).charge ?? 0 : 0)));

/** The line as it fights today. Somebody has joined it, unless it is a boss day, and an innkeeper in it treats everybody to that. */
export function dressed(line, day) {
  const five = line.slice(0, PLACES), treat = isBoss(day) ? 0 : five.reduce((n, m) => n + (abilityOf(m).inn ?? 0), 0);
  return treat ? five.map((m) => more(m, treat)) : five;
}

function hireBoth(s) {
  const crowds = s.crowds;
  s.lines = s.lines.map((line, seat) => welcome(line, crowds[1 - seat].find((m) => m.u === s.hires[seat])));
  s.crowds = crowds.map((crowd, gate) => crowd.filter((m) => m.u !== s.hires[1 - gate]));
  s.phase = 'arrange';
  s.hires = [null, null];
  s.wishes = [null, null];
  s.ready = [false, false];
}

/** What it costs if this one is still standing at the end. */
export const heartsOf = (m) => abilityOf(m).hearts ?? 1;

/** Both battles, the hearts they cost, and the next morning. */
function battle(s) {
  const five = s.lines.map((line) => line.slice(0, PLACES)), lines = five.map((line) => dressed(line, s.day)), boss = isBoss(s.day), before = s.hearts;
  const { rows, clashes, grown, steps } = fight({ lines, crowds: s.crowds, boss });
  const left = new Set(rows[1].flat().map((m) => m.u)), standing = s.crowds.flat().filter((m) => left.has(m.u));
  s.hearts = Math.max(0, s.hearts - standing.reduce((n, m) => n + heartsOf(m), 0));
  s.taken = { ...s.taken };
  for (const m of standing) s.taken[m.id] = (s.taken[m.id] ?? 0) + heartsOf(m);
  s.fight = { day: s.day, boss, lines, crowds: s.crowds, steps, clashes, standing: standing.map((m) => m.u), hearts: [before, s.hearts] };
  s.lines = five.map((line) => line.map((m) => more(m, grown[m.u] ?? 0)));
  if (!s.hearts || s.day === DAYS) { s.phase = 'over'; s.won = s.hearts > 0; s.ready = [false, false]; return; }
  s.day++;
  s.lines = s.lines.map(grow);
  morning(s);
}

// ---------------------------------------------------------------- actions

const put = (pair, seat, v) => pair.map((x, i) => (i === seat ? v : x));

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.phase === 'over' || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  const next = ACTIONS[typeof action.type === 'string' && Object.hasOwn(ACTIONS, action.type) ? action.type : 'none'](state, action, seat);
  return next === state ? state : { ...next, last: { n: state.last.n + 1, type: action.type, seat } };
}

const ACTIONS = {
  none: (state) => state,

  hire(state, { u }, seat) {
    if (state.phase !== 'hire' || state.hires[seat] === u || !state.crowds[1 - seat].some((m) => m.u === u)) return state;
    return { ...state, hires: put(state.hires, seat, u), ready: put(state.ready, seat, false) };
  },

  /** The same one again takes the wish back. */
  wish(state, { u }, seat) {
    if (state.phase !== 'hire' || !state.crowds[seat].some((m) => m.u === u)) return state;
    return { ...state, wishes: put(state.wishes, seat, state.wishes[seat] === u ? null : u) };
  },

  swap(state, { a, b }, seat) {
    const line = state.lines[seat], [i, j] = [a, b].map((u) => line.findIndex((m) => m.u === u));
    if (state.phase !== 'arrange' || i < 0 || j < 0 || i === j) return state;
    const order = line.slice();
    [order[i], order[j]] = [order[j], order[i]];
    return { ...state, lines: put(state.lines, seat, order), ready: put(state.ready, seat, false) };
  },

  ready(state, { on, day, phase }, seat) {
    if (typeof on !== 'boolean' || state.ready[seat] === on || day !== state.day || phase !== state.phase) return state; // a click meant for the step before
    if (state.phase === 'hire' && state.hires[seat] === null) return state;
    const s = { ...state, ready: put(state.ready, seat, on) };
    if (s.ready[0] && s.ready[1]) { if (s.phase === 'hire') hireBoth(s); else battle(s); }
    return s;
  },
};

export const view = (state) => state; // nothing is hidden: you always see what your partner is about to do
export const isOver = (state) => state.phase === 'over';
