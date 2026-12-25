// Better Halves, pure rules. One of you owns heads, the other bodies, and only whole animals fight. Five fights: twice you pick a pack each
// out of three and fight both, then comes the boss. A beaten pack leaves a head and a body, a lost fight costs a heart.
//
// Actions, all with `k`, the number of the decision they are meant for:
//   { type: 'swap', a, b }     two of my halves change places. At the stop: a and b are animals (their `u`), and it is one swap each
//   { type: 'pick', i }        pack i is mine to choose: my pick is fought first or second
//   { type: 'take', i }        the half of animal i of the beaten pack: a head if I have the heads
//   { type: 'ready', on }      it goes on when both are ready
//   { type: 'here' }           my playback has come to the stop. When both are there, the 20 seconds begin
//   { type: 'time' }           the time at the stop is over
import { createRng } from '../../core/rng.js';
import { LIMIT, animal, isChick, newFight, run } from './fight.js';
import { BODY_IDS, HEAD_IDS, MAX_LEVEL } from './halves.js';
import { BOSSES, BOSS_IDS, offersFor } from './packs.js';
import { playTime } from './beats.js';
import { count, newTally } from './tally.js';

export const LINE = 5;        // animals that fight; whatever is left over waits
export const HEARTS = 3;
export const START = 3;       // halves each at the beginning
export const POOL = 8;        // of the twelve heads and twelve bodies are in a run
export const FIGHTS = 5;
export const STOP_MS = 20_000;
const SLACK_MS = 6_000;       // a playback may be that much slower than planned before the time at the stop runs without it

// ---------------------------------------------------------------- setup

export function setup({ seed, startingSeat } = {}) {
  const rng = createRng(`halves:${seed}`), own = (ids) => rng.shuffle(ids).slice(0, START).map((id) => ({ id, lv: 1 }));
  const pool = { heads: rng.shuffle(HEAD_IDS).slice(0, POOL), bodies: rng.shuffle(BODY_IDS).slice(0, POOL) };
  const state = {
    seed: String(seed),
    first: startingSeat === 1 ? 1 : 0, // the seat with the heads. The other one has the bodies
    phase: 'pick',                     // pick | plan | stop | loot | over
    k: 1,                              // counts the decisions, so that a late click does not count for the next one
    pool,
    boss: rng.pick(BOSS_IDS),
    heads: own(pool.heads),            // in the order of the line, from the front. From the sixth on they wait
    bodies: own(pool.bodies),
    hearts: HEARTS,
    results: [],                       // 'won' or 'lost' for every pack so far. The boss is not in it until it is beaten
    offers: [],                        // three packs to choose from. A pack: [{ head, hl, body, bl }], from the front
    picks: [null, null],               // by seat
    road: [],                          // which of them you fight, in this order
    ready: [false, false],
    fight: null,                       // the last fight, see go()
    stop: null,                        // { swaps: [[a, b] | null, …], here: [false, false], until }
    take: [null, null],
    won: null,
    last: { n: 0, type: 'setup', seat: 0 },
  };
  return { ...state, offers: offersFor(state, 0) };
}

// ---------------------------------------------------------------- questions about a state

export const kindOf = (state, seat) => (seat === state.first ? 'heads' : 'bodies');
export const seatOf = (state, kind) => (kind === 'heads' ? state.first : 1 - state.first);
export const roundOf = (state) => Math.min(2, Math.floor(state.results.length / 2));
/** Which seat chooses the first fight of this round. The other one chooses the second, and next time it is the other way round. */
export const firstPicker = (state) => (roundOf(state) % 2 ? 1 - state.first : state.first);
export const atBoss = (state) => state.results.length >= FIGHTS - 1;
/** Who has to be fought next. */
export const enemyOf = (state) => (atBoss(state) ? BOSSES[state.boss].line : state.offers[state.road[state.results.length % 2]] ?? null);
/** The line as it stands: whole animals only. */
export const lineOf = (state) => Array.from({ length: Math.min(LINE, state.heads.length, state.bodies.length) }, (_, i) => ({ head: state.heads[i].id, hl: state.heads[i].lv, body: state.bodies[i].id, bl: state.bodies[i].lv }));

/** The animals of ours that can still change halves. */
export const whole = (line) => line.filter((x) => !isChick(x));
const HALF = { heads: ['head', 'hl', 'hp', 'n', 'guard', 'hi'], bodies: ['body', 'bl', 'atk', 'bi'] };
/** Our line with the swaps of both. Health, reactions and blocks go with the head, attack goes with the body. Whoever got another half is fresh. */
export function swapped(line, swaps, first) {
  const next = line.map((x) => ({ ...x }));
  swaps.forEach((pair, seat) => {
    const [a, b] = (pair ?? []).map((u) => next.find((x) => x.u === u));
    if (!a || !b) return;
    for (const key of HALF[seat === first ? 'heads' : 'bodies']) [a[key], b[key]] = [b[key], a[key]];
    a.fresh = b.fresh = true;
  });
  return next;
}

// ---------------------------------------------------------------- fighting

/** The guest's page works out fights from what the host sent, and that could be anything. A few animals with an honest count of reactions: then every fight ends. */
const MOST = 40, copy = (lines) => lines.map((line) => line.slice(0, MOST).map((x) => ({ ...x, n: x.n >= 0 ? x.n : LIMIT })));

/** Fights on until the stop or the end. `k` is the decision that led to it, so every part has another one. `steps` is what happens in this part, `from` are the lines it begins with and `lines` those it leads to. */
function go(state, f, tally, part, now) {
  const from = copy(f.lines), steps = [];
  let end = run(f, steps);
  if (end === 'stop' && whole(f.lines[0]).length < 2) end = run(f, steps); // nobody left to change halves with
  const fight = { k: state.k, part, from, steps, lines: copy(f.lines), clash: f.clash, next: f.next, front: f.front, end, tally: count(tally, from, steps) };
  if (end === 'stop') return { ...state, phase: 'stop', fight, stop: { swaps: [null, null], here: [false, false], until: now + playTime(steps) + SLACK_MS + STOP_MS } };
  return settle({ ...state, fight, stop: null });
}

function begin(state, now) {
  const ours = lineOf(state), theirs = enemyOf(state);
  const make = (line) => line.slice(0, LINE).map(({ head, hl, body, bl }, i) => ({ ...animal(head, body, { hl, bl }), hi: i, bi: i }));
  return go(state, newFight(make(ours), make(theirs)), newTally(ours, theirs), 1, now);
}

function goOn(state, now) {
  const { fight, stop } = state, lines = copy(fight.lines);
  lines[0] = swapped(lines[0], stop.swaps, state.first);
  return go(state, { lines, clash: fight.clash, begun: true, stopped: true, fallen: true, next: fight.next, front: [...fight.front] }, fight.tally, 2, now);
}

/** A fight is over: the run is too, or both look at what happened and take something. */
function settle(state) {
  const won = state.fight.end === 'won', hearts = state.hearts - (won ? 0 : 1);
  if (won ? atBoss(state) : hearts === 0) return { ...state, hearts, phase: 'over', won };
  return { ...state, hearts, phase: 'loot', take: [null, null] };
}

// ---------------------------------------------------------------- what comes after a decision

/** One more half. Two alike merge, and the level says how many of them are in it. */
function gain(list, { id, lv }) {
  const at = list.findIndex((x) => x.id === id && x.lv < MAX_LEVEL);
  return at < 0 ? [...list, { id, lv }] : list.map((x, i) => (i === at ? { id, lv: Math.min(MAX_LEVEL, x.lv + lv) } : x));
}

function leave(state) {
  const won = state.fight.end === 'won', pack = enemyOf(state), next = { ...state, take: [null, null] };
  if (won) {
    const [h, b] = ['heads', 'bodies'].map((kind) => pack[state.take[seatOf(state, kind)]]);
    next.heads = gain(state.heads, { id: h.head, lv: h.hl });
    next.bodies = gain(state.bodies, { id: b.body, lv: b.bl });
  }
  if (!atBoss(state)) next.results = [...state.results, won ? 'won' : 'lost'];
  if (atBoss(next) || next.results.length % 2) return { ...next, phase: 'plan' };
  return { ...next, phase: 'pick', offers: offersFor(next, roundOf(next)), picks: [null, null], road: [] };
}

const NEXT = {
  pick: (state) => { const a = firstPicker(state); return { ...state, phase: 'plan', road: [state.picks[a], state.picks[1 - a]] }; },
  plan: begin,
  stop: goOn,
  loot: leave,
};
const onward = (state, now) => { const next = NEXT[state.phase](state, now); return { ...next, ready: [false, false], k: state.k + 1 }; };

// ---------------------------------------------------------------- actions: they give a new state, or null if that is not possible

const put = (pair, seat, value) => pair.map((v, s) => (s === seat ? value : v));
const index = (i, list) => Number.isInteger(i) && i >= 0 && i < list.length;

const ACTIONS = {
  swap(state, { a, b }, seat) {
    if (a === b) return null;
    const kind = kindOf(state, seat), ready = put(state.ready, seat, false);
    if (state.phase === 'pick' || state.phase === 'plan') {
      const list = state[kind];
      if (!index(a, list) || !index(b, list)) return null;
      return { ...state, ready, [kind]: list.map((x, i) => (i === a ? list[b] : i === b ? list[a] : x)) };
    }
    if (state.phase !== 'stop') return null;
    const live = whole(state.fight.lines[0]).map((x) => x.u);
    if (!live.includes(a) || !live.includes(b)) return null;
    const was = state.stop.swaps[seat], same = was && was.includes(a) && was.includes(b); // the same two once more: back again
    return { ...state, ready, stop: { ...state.stop, swaps: put(state.stop.swaps, seat, same ? null : [a, b]) } };
  },
  pick(state, { i }, seat) {
    if (state.phase !== 'pick' || !index(i, state.offers) || state.picks.includes(i)) return null;
    return { ...state, picks: put(state.picks, seat, i), ready: put(state.ready, seat, false) };
  },
  take(state, { i }, seat) {
    if (state.phase !== 'loot' || state.fight.end !== 'won' || !index(i, enemyOf(state)) || state.take[seat] === i) return null;
    return { ...state, take: put(state.take, seat, i), ready: put(state.ready, seat, false) };
  },
  ready(state, { on }, seat, now) {
    if (typeof on !== 'boolean' || state.ready[seat] === on) return null;
    if (on && state.phase === 'pick' && state.picks[seat] === null) return null;
    if (on && state.phase === 'loot' && state.fight.end === 'won' && state.take[seat] === null) return null;
    const next = { ...state, ready: put(state.ready, seat, on) };
    return next.ready[0] && next.ready[1] ? onward(next, now) : next;
  },
  here(state, action, seat, now) {
    if (state.phase !== 'stop' || state.stop.here[seat]) return null;
    const here = put(state.stop.here, seat, true);
    return { ...state, stop: { ...state.stop, here, until: here[0] && here[1] ? Math.min(state.stop.until, now + STOP_MS) : state.stop.until } };
  },
  time(state, action, seat, now) { return state.phase === 'stop' && now >= state.stop.until ? onward(state, now) : null; },
};

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.phase === 'over' || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  if (typeof action.type !== 'string' || !Object.hasOwn(ACTIONS, action.type) || action.k !== state.k) return state;
  const next = ACTIONS[action.type](state, action, seat, Number.isFinite(ctx.now) ? ctx.now : 0);
  return next ? { ...next, last: { n: state.last.n + 1, type: action.type, seat } } : state;
}

export const view = (state) => state;
export const isOver = (state) => state?.phase === 'over';
