// Heads and Tails, pure rules: no DOM, no clock, no Math.random. One player owns the heads, the other the tails; every animal is one of each.
//
// The run: four fights and a boss. choose → plan → (first half) → half → (second half) → reward → choose …
//
// Actions: { type: 'vote', k }         choose: the opponent I would like, 0 or 1. Settled when both want the same
//          { type: 'swap', a, b }      plan, half: two of my halves change places. 0 to 3 is the team, from 4 on the bench
//          { type: 'buy', k }          reward: number k of my offer
//          { type: 'ready', on }       plan, half, reward. It can be taken back until the other one is ready too
//
// A seat never receives what it may not know: the other half of an opponent's ability, the partner's offer, what is still to come.
import { createRng } from '../../core/rng.js';
import { HALF, ROUNDS, TEAM, advance, newFight } from './fight.js';
import { boss, candidates } from './foes.js';
import { HEADS, HEAD_IDS, MOST, TAILS, TAIL_IDS } from './halves.js';

export const STOPS = 5; // the last one is the boss
export const HEARTS = 3;
export const HEALTH = 60;
export const COINS = 6;
const IN_RUN = 8, OFFER = 3;

export const isBoss = (stop) => stop === STOPS - 1;
/** 0: this seat owns the heads, 1: the tails. */
export const partOf = (state, seat) => (seat === state.heads ? 0 : 1);
export const TABLE = [HEADS, TAILS];

// ---------------------------------------------------------------- setup

const STARTERS = ['rooster', 'owl', 'hedgehog']; // they do not need anybody else to begin
const DUMMY = { hp: 9999, attack: 8, times: 1, abilities: [] }, TIMES = [0, 1, 2, 3];
const ORDERS = TIMES.flatMap((a) => TIMES.flatMap((b) => TIMES.flatMap((c) => TIMES.filter((d) => new Set([a, b, c, d]).size === TEAM).map((d) => [a, b, c, d]))));

/** How many animals the longest chain of the first round has, against somebody without abilities. */
function longest(own) {
  const steps = [];
  advance(newFight(DUMMY, HEALTH), teamOf(own), DUMMY, 1, steps);
  return Math.max(...steps.map((e) => (e.t === 'stop' ? e.k : 0)));
}

/** Four heads and four tails for each, in an order that wakes at most one other animal, although three or more could follow each other. */
function deal(rng) {
  for (;;) {
    const heads = rng.shuffle(HEAD_IDS).slice(0, IN_RUN), tails = rng.shuffle(TAIL_IDS).slice(0, IN_RUN);
    const own = [heads, tails].map((ids) => ids.slice(0, TEAM).map((id) => ({ id, lv: 1 }))), hits = own[1].filter((h) => TAILS[h.id].does === 'hit').length;
    if (heads.filter((id) => STARTERS.includes(id)).length < 2 || hits < 2 || hits === TEAM || longest(own) > 2) continue;
    if (ORDERS.some((o) => longest([own[0], o.map((i) => own[1][i])]) >= 3)) return { pools: [heads, tails], own };
  }
}

export function setup({ seed, startingSeat = 0 } = {}) {
  const key = `headstails:${seed}`, { pools, own } = deal(createRng(`${key}:deal`));
  return meet({
    seed: key,                       // hidden: every offer and every opponent comes from it
    heads: startingSeat === 1 ? 1 : 0, // the seat that owns the heads; a rematch swaps
    phase: 'choose',                 // choose | plan | half | reward | over
    stop: 0, hearts: HEARTS, tries: 0,
    pools,                           // hidden: the 8 heads and 8 tails of this run
    own,                             // [heads, tails], each { id, lv }: the first four are the team, the rest the bench
    coins: [0, 0], offers: [null, null], // by part; an offer is only shown to its owner
    votes: [null, null], ready: [false, false], swapped: [null, null], // by seat
    foes: null, foe: null, boss: boss(createRng(`${key}:boss`)),
    fights: 0,                       // how many halves of fights have been fought, in the whole run
    fight: null,                     // { n, second, from, steps, team, foe, known, now }: what the view plays, and the fight at half-time
    won: null,
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0 },
  });
}

/** What waits at the next stop. */
function meet(s) {
  if (isBoss(s.stop)) return { ...s, phase: 'plan', foe: s.boss, foes: null };
  return { ...s, phase: 'choose', foe: null, foes: candidates(createRng(`${s.seed}:foes:${s.stop}`), s.stop) };
}

// ---------------------------------------------------------------- questions about a position

/** The four animals as fight.js wants them. */
export const teamOf = (own) => Array.from({ length: TEAM }, (_, i) => ({ head: own[0][i].id, tail: own[1][i].id, hl: own[0][i].lv, tl: own[1][i].lv }));
export const priceOf = (part, id) => TABLE[part][id].cost;

// ---------------------------------------------------------------- actions

const pair = (list, i, v) => list.map((x, k) => (k === i ? v : x));
const inside = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

function vote(s, seat, k) {
  if (s.phase !== 'choose' || !inside(k, 2) || s.votes[seat] === k) return null;
  const votes = pair(s.votes, seat, k);
  if (votes[0] !== votes[1]) return { ...s, votes };
  return { ...s, votes: [null, null], phase: 'plan', foe: s.foes[k], foes: null };
}

const same = (x, a, b) => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a);

function swap(s, seat, a, b) {
  const part = partOf(s, seat), mine = s.own[part];
  if ((s.phase !== 'plan' && s.phase !== 'half') || !inside(a, mine.length) || !inside(b, mine.length) || a === b || (a >= TEAM && b >= TEAM)) return null;
  let { swapped } = s;
  if (s.phase === 'half') { // only one exchange, but it can be taken back
    if (swapped[seat] && !same(swapped[seat], a, b)) return null;
    swapped = pair(swapped, seat, swapped[seat] ? null : [a, b]);
  }
  const next = mine.slice();
  [next[a], next[b]] = [mine[b], mine[a]];
  return { ...s, swapped, own: pair(s.own, part, next), ready: pair(s.ready, seat, false) };
}

function buy(s, seat, k) {
  const part = partOf(s, seat), offer = s.offers[part];
  if (s.phase !== 'reward' || !offer || !inside(k, offer.length) || offer[k].sold) return null;
  const { id } = offer[k], cost = priceOf(part, id), mine = s.own[part], at = mine.findIndex((h) => h.id === id);
  if (cost > s.coins[part] || (at >= 0 && mine[at].lv >= MOST)) return null;
  const next = at < 0 ? [...mine, { id, lv: 1 }] : mine.map((h, i) => (i === at ? { id, lv: h.lv + 1 } : h));
  return {
    ...s, own: pair(s.own, part, next), coins: pair(s.coins, part, s.coins[part] - cost), ready: pair(s.ready, seat, false),
    offers: pair(s.offers, part, offer.map((o, i) => (i === k ? { ...o, sold: true } : o))),
  };
}

function ready(s, seat, on) {
  if (!['plan', 'half', 'reward'].includes(s.phase) || typeof on !== 'boolean' || s.ready[seat] === on) return null;
  const next = { ...s, ready: pair(s.ready, seat, on) };
  if (!next.ready[0] || !next.ready[1]) return next;
  next.ready = [false, false];
  if (s.phase === 'reward') return meet({ ...next, stop: s.stop + 1, offers: [null, null], fight: null });
  return clash(next);
}

/** The next three rounds. */
function clash(s) {
  const second = s.phase === 'half', team = teamOf(s.own), foe = s.foe, steps = [];
  const now = second ? structuredClone(s.fight.now) : newFight(foe, HEALTH);
  const from = { round: now.round, hp: now.hp, max: now.max, shield: now.shield, hits: now.hits, foe: { ...now.foe } };
  advance(now, team, foe, second ? ROUNDS : HALF, steps);
  const known = foe.known.map((k, a) => k || steps.some((e) => e.t === 'foe' && e.a === a));
  const next = {
    ...s, swapped: [null, null], fights: s.fights + 1, foe: { ...foe, known },
    fight: { n: s.fights + 1, second, from, steps, team, foe: { ...foe, known }, known: foe.known, now },
  };
  if (!now.over) return { ...next, phase: 'half', foe: { ...next.foe, abilities: [foe.abilities[0], foe.next], met: true } };
  if (now.over.won) {
    if (isBoss(s.stop)) return { ...next, phase: 'over', won: true };
    return { ...next, phase: 'reward', tries: 0, coins: s.coins.map((c) => c + COINS), offers: [0, 1].map((part) => offer(s, part)) };
  }
  const hearts = s.hearts - 1, tries = s.tries + 1;
  if (!hearts) return { ...next, hearts, tries, phase: 'over', won: false };
  return { ...next, hearts, tries, phase: 'plan', foe: { ...next.foe, abilities: [foe.abilities[0]] } }; // once more, from the beginning
}

/** Three of the run's halves, among them none that is as strong as it gets. */
function offer(s, part) {
  const rng = createRng(`${s.seed}:offer:${part}:${s.stop}`);
  return rng.shuffle(s.pools[part].filter((id) => (s.own[part].find((h) => h.id === id)?.lv ?? 0) < MOST)).slice(0, OFFER).map((id) => ({ id, sold: false }));
}

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.phase === 'over' || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  const { type } = action;
  const next = type === 'vote' ? vote(state, seat, action.k) : type === 'swap' ? swap(state, seat, action.a, action.b)
    : type === 'buy' ? buy(state, seat, action.k) : type === 'ready' ? ready(state, seat, action.on) : null;
  return next ? { ...next, last: { n: state.last.n + 1, type, seat } } : state;
}

export const isOver = (state) => state?.phase === 'over';

// ---------------------------------------------------------------- what one player may see

/** Whoever owns the heads reads the head of an ability, the other one its tail, until it has happened in the fight. */
function abilityFor(x, part, known) {
  const head = known || part === 0, tail = known || part === 1; // what I may not know is empty
  return { head: head ? x.head : null, tail: tail ? x.tail : null, n: tail ? x.n : 0, times: tail ? x.times ?? 1 : 1 };
}
const foeFor = (foe, part) => foe && {
  hp: foe.hp, attack: foe.attack, times: foe.times, boss: foe.boss ?? null, known: foe.known,
  abilities: foe.abilities.map((x, a) => abilityFor(x, part, foe.known[a])),
  later: foe.met && foe.abilities.length < 2 ? abilityFor(foe.next, part, foe.known[1]) : null, // it has been there before, in a fight you lost
};

/** An explicit list, so that a new field stays private until somebody adds it here. */
export function view(state, seat) {
  const part = partOf(state, seat), { fight } = state, over = isOver(state);
  const seen = (foe) => foeFor(over && foe ? { ...foe, known: [true, true] } : foe, part); // at the end there are no secrets left
  return {
    seat, heads: state.heads, phase: state.phase, stop: state.stop, hearts: state.hearts, tries: state.tries,
    own: state.own, coins: state.coins, offer: state.offers[part],
    votes: state.votes, ready: state.ready, swapped: state.swapped,
    foes: state.foes?.map(seen) ?? null, foe: seen(state.foe), boss: seen(state.boss),
    // Whatever is in the steps has happened, so both may know it.
    fight: fight && {
      n: fight.n, second: fight.second, from: fight.from, steps: fight.steps, team: fight.team, foe: seen(fight.foe), known: fight.known,
      now: { round: fight.now.round, hp: fight.now.hp, max: fight.now.max, shield: fight.now.shield, foe: fight.now.foe, hits: fight.now.hits, grown: fight.now.grown, over: fight.now.over, tally: fight.now.tally },
    },
    won: state.won, last: state.last,
  };
}
