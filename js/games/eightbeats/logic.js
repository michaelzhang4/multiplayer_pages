// Eight Beats rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree. What a round does is in beats.js.
//
// Actions, all with `r`, the number of the decision they are meant for, because the next one can begin while one is on its way:
//   { type: 'look', r }             my page shows the board: from here on planning is timed
//   { type: 'lay', r, m, k, at }    monster m plays its quick (0) or big (1) move so that it lands on beat `at`. What is in the way goes back
//   { type: 'take', r, m }          takes it back
//   { type: 'pick', r, i }          after a win: one of my three offers. At the camp: 0 rest, 1 + m evolve monster m. The same again: none
//   { type: 'ready', r, on }        when both are ready, it happens
//
// A round is worked out in one go. `state.shown` is what it was and what happened, for the playback:
//   { r, foe, stop, round, hp, max, health, carry, teams, relics, rows, steps, won, lost }     steps: see beats.js
import { createRng } from '../../core/rng.js';
import { NOTHING, carryOf, lengthOf, play, rowOf, stage } from './beats.js';
import { BEATS, ENEMIES, HELPERS, HITTERS, RELIC_IDS, STOPS } from './roster.js';

export const HEALTH = 60;
export const REST = 16;          // health for each of you who rests at the camp
export const OFFER = 3, MOST_MONSTERS = 5;
const LEFT_OUT = { monsters: 2, relics: 2 }; // a run goes without them, so that no two are alike
const MOST_MS = 10 * 60 * 1000;  // whoever takes longer went for a walk

/** The stops of a run: fights 0, 1, 2, the camp, the boss. */
export const CAMP = 3, BOSS = 4;
export const foeAt = (state, stop) => state.path[stop === BOSS ? 3 : stop];

export function setup({ seed }) {
  const rng = createRng(seed), helpers = rng.shuffle(HELPERS), hitters = rng.shuffle(HITTERS);
  const teams = [0, 1].map(() => [helpers.pop(), hitters.pop(), hitters.pop()].map((id) => ({ id, evolved: false, tired: false })));
  const kin = (id) => ENEMIES[id].look[0], path = [];
  for (const foes of STOPS) path.push(rng.pick(foes.filter((id) => ENEMIES[id].boss || !path.some((p) => kin(p) === kin(id)))));
  const state = {
    seed: String(seed), phase: 'plan', r: 1, stop: 0, path,
    health: HEALTH, max: HEALTH,
    teams, relics: [],
    pool: { monsters: rng.shuffle([...helpers, ...hitters]).slice(LEFT_OUT.monsters), relics: rng.shuffle(RELIC_IDS).slice(LEFT_OUT.relics) },
    fight: null, rows: [[], []], offers: null, picks: [null, null], ready: [false, false],
    since: null, times: [],       // when planning began; { stop, round, ms } of every round so far
    tally: [], shown: null, won: false,
    last: { n: 0, type: 'setup', seat: 0 },
  };
  return begin(state);
}

/** A new enemy. */
const begin = (s) => {
  const foe = foeAt(s, s.stop), { hp } = ENEMIES[foe];
  return { ...s, phase: 'plan', fight: { foe, hp, max: hp, round: 0, carry: NOTHING }, teams: s.teams.map((team) => team.map((mon) => ({ ...mon, tired: false }))), rows: [[], []], offers: null, picks: [null, null], tally: [] };
};

/** Three things for each, none of them twice. The more there is to choose from, the fewer monsters: they make planning longer. */
function offers(s) {
  const rng = createRng(`${s.seed}/offer${s.stop}`), pool = { monster: rng.shuffle(s.pool.monsters), relic: rng.shuffle(s.pool.relics) };
  const room = s.teams.map((team) => team.length < MOST_MONSTERS), want = room.map((yes) => (!yes ? 0 : s.stop === 0 ? 2 : 1));
  // Where relics run short, whoever has room for it sees one more monster instead.
  while (2 * OFFER - want[0] - want[1] > pool.relic.length && want[0] + want[1] < pool.monster.length) {
    const seat = [0, 1].filter((x) => room[x] && want[x] < OFFER).sort((a, b) => want[a] - want[b])[0];
    if (seat === undefined) break;
    want[seat]++;
  }
  const out = s.teams.map(() => []), take = (seat, kind) => { if (pool[kind].length) out[seat].push({ kind, id: pool[kind].pop() }); };
  for (const seat of [0, 1]) for (let i = 0; i < want[seat]; i++) take(seat, 'monster');
  for (let i = 0; i < OFFER; i++) for (const seat of [0, 1]) if (out[seat].length < OFFER) take(seat, 'relic');
  return out;
}

// ---------------------------------------------------------------- a round

const world = (s) => stage({ foe: s.fight.foe, hp: s.fight.hp, round: s.fight.round, carry: s.fight.carry, teams: s.teams, relics: s.relics.map((r) => r.id), health: s.health });

/** What the rows on the board would do. The board shows these numbers while moves are being laid, and the round then comes out like that. */
export function forecast(s) {
  const w = world(s), steps = [], { hp, loss, won, lost, b } = play(w, rowOf(s.teams[0], s.rows[0]), rowOf(s.teams[1], s.rows[1]), steps);
  return { steps, hp, loss, won, lost, b, carry: carryOf(w) };
}

function fight(s, now) {
  const { steps, hp, loss, won, lost, carry } = forecast(s), { foe, max, round } = s.fight;
  const ms = Math.min(MOST_MS, Math.max(0, now - (s.since ?? now)));
  const shown = { r: s.r, foe, stop: s.stop, round, hp: s.fight.hp, max, health: s.health, carry: s.fight.carry, teams: s.teams, relics: s.relics, rows: s.rows, steps, won, lost };
  const next = { ...s, r: s.r + 1, health: Math.max(0, s.health - loss), rows: [[], []], ready: [false, false], since: null, times: [...s.times, { stop: s.stop, round, ms }], tally: tally(s.tally, shown), shown };
  if (lost) return { ...next, phase: 'over', won: false, fight: { ...s.fight, hp } };
  if (won && s.stop === BOSS) return { ...next, phase: 'over', won: true, fight: { ...s.fight, hp: 0 } };
  if (won) return { ...next, phase: 'reward', fight: null, offers: offers(next) };
  return {
    ...next,
    fight: { ...s.fight, hp, round: round + 1, carry },
    teams: rested(s.teams, s.rows, s.relics.some((r) => r.id === 'hourglass')),
  };
}

/** Who has only the quick move left in the next round: everybody who has just played the big one. With the Hourglass not the last of them. */
export function rested(teams, rows, hourglass) {
  const last = hourglass ? Math.max(0, ...rows.flat().filter((x) => x.k === 1).map((x) => x.at)) : 0;
  return teams.map((team, seat) => team.map((mon, m) => ({ ...mon, tired: rows[seat].some((x) => x.m === m && x.k === 1 && x.at !== last) })));
}

/** Shares n out by weight, in whole numbers. */
function shares(n, weights) {
  const all = weights.reduce((a, b) => a + b, 0) || 1, out = weights.map((x) => Math.floor((n * x) / all));
  let left = n - out.reduce((a, b) => a + b, 0);
  for (const i of weights.map((_, i) => i).sort((a, b) => ((n * weights[b]) % all) - ((n * weights[a]) % all))) if (left > 0 && weights[i]) { out[i]++; left--; }
  return out;
}

/** What every piece has done in this fight so far: damage, damage stopped, damage pushed back. Whoever makes others stronger gets the difference. */
export function tally(before, shown) {
  const all = before.map((x) => ({ ...x }));
  const of = (key) => { let x = all.find((y) => y.key === key); if (!x) all.push(x = { key, hit: 0, stop: 0, push: 0 }); return x; };
  const mon = (seat, m) => `${seat}${shown.teams[seat][m]?.id ?? ''}`;
  let hp = shown.hp, parts = [];
  const stokers = [null, null]; // whose Stoke waits for the hits of a seat
  for (const e of shown.steps) {
    if (e.t === 'land') {
      const stoke = e.plus.find((p) => p[0] === 'stoke')?.[1] ?? 0, whistle = e.plus.find((p) => p[0] === 'whistle')?.[1] ?? 0;
      parts.push([mon(e.seat, e.m), e.n - (stokers[e.seat] ? stoke : 0) - whistle]);
      if (whistle) parts.push(['whistle', whistle]);
      if (stoke && stokers[e.seat]) { parts.push([stokers[e.seat], stoke]); stokers[e.seat] = null; }
    } else if (e.t === 'later') parts.push([e.why === 'echo' ? 'encore' : mon(e.seat, e.m), e.n]);
    else if (e.t === 'relic') parts.push([e.id, e.n]);
    else if (e.t === 'boost') parts.push([mon(e.seat, e.m), e.n]);
    else if (e.t === 'hit') { shares(Math.max(0, hp - e.hp), parts.map((p) => p[1])).forEach((n, i) => { of(parts[i][0]).hit += n; }); hp = e.hp; parts = []; } // healed by a hit: nobody's doing
    else if (e.t === 'mirror') { of('mirror').hit += hp - e.hp; hp = e.hp; }
    else if (e.t === 'stoke') stokers[1 - e.seat] = mon(e.seat, e.m);
    else if (e.t === 'attack' && e.wall) of(mon(...e.wall)).stop += e.n;
    else if (e.t === 'cut' && e.at) of(mon(e.seat, e.m)).stop += e.n;
    else if (e.t === 'push' && e.from) of(mon(e.seat, e.m)).push += e.n;
  }
  return all;
}

// ---------------------------------------------------------------- after a win, and at the camp

/** What a seat may choose from now. */
export const choices = (s, seat) => (s.phase === 'reward' ? s.offers[seat].length : s.phase === 'camp' ? 1 + s.teams[seat].length : 0);
const canPick = (s, seat, i) => Number.isInteger(i) && i >= 0 && i < choices(s, seat) && !(s.phase === 'camp' && i && s.teams[seat][i - 1].evolved);

function settle(s) {
  const next = { ...s, r: s.r + 1, ready: [false, false], picks: [null, null], since: null };
  if (s.phase === 'camp') {
    const resting = s.picks.filter((i) => i === 0).length;
    const teams = s.teams.map((team, seat) => team.map((mon, m) => (s.picks[seat] === m + 1 ? { ...mon, evolved: true } : mon)));
    return begin({ ...next, stop: BOSS, health: Math.min(s.max, s.health + REST * resting), teams });
  }
  const got = s.picks.map((i, seat) => s.offers[seat][i]), taken = got.map((x) => x.id);
  const teams = s.teams.map((team, seat) => [...team.map((mon) => ({ ...mon, tired: false })), ...(got[seat].kind === 'monster' ? [{ id: got[seat].id, evolved: false, tired: false }] : [])]);
  const relics = [...s.relics, ...got.flatMap((x, seat) => (x.kind === 'relic' ? [{ id: x.id, seat }] : []))];
  const pool = { monsters: s.pool.monsters.filter((id) => !taken.includes(id)), relics: s.pool.relics.filter((id) => !taken.includes(id)) };
  const on = { ...next, teams, relics, pool, stop: s.stop + 1, offers: null, tally: [] };
  return on.stop === CAMP ? { ...on, phase: 'camp' } : begin(on);
}

// ---------------------------------------------------------------- actions

const changed = (list, seat, value) => list.map((x, i) => (i === seat ? value : x));

/** The row of a seat with one more move in it, or null if that is not possible. */
export function laid(s, seat, m, k, at) {
  const mon = s.teams[seat]?.[m];
  if (s.phase !== 'plan' || !Number.isInteger(m) || !mon || (k !== 0 && k !== 1) || !Number.isInteger(at) || at > BEATS || (k === 1 && mon.tired)) return null;
  const from = at - lengthOf(mon, k) + 1, row = s.rows[seat];
  if (from < 1 || row.some((x) => x.m === m && x.k === k && x.at === at)) return null;
  const stays = row.filter((x) => x.m !== m && (x.at < from || x.at - lengthOf(s.teams[seat][x.m], x.k) + 1 > at));
  return [...stays, { m, k, at }].sort((a, b) => a.at - b.at);
}

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, { seat, now }) {
  if (state.phase === 'over' || (seat !== 0 && seat !== 1) || !action || typeof action !== 'object' || action.r !== state.r) return state;
  const at = Number.isFinite(now) ? now : 0, done = (values) => ({ ...state, ...values, last: { n: state.last.n + 1, type: action.type, seat } });
  const { phase } = state, since = phase === 'plan' ? state.since ?? at : null;
  if (action.type === 'look') return phase === 'plan' && state.since === null ? done({ since }) : state;
  if (action.type === 'lay') {
    const row = laid(state, seat, action.m, action.k, action.at);
    return row ? done({ since, rows: changed(state.rows, seat, row), ready: changed(state.ready, seat, false) }) : state;
  }
  if (action.type === 'take') {
    const row = state.rows[seat].filter((x) => x.m !== action.m);
    return phase === 'plan' && row.length < state.rows[seat].length ? done({ since, rows: changed(state.rows, seat, row), ready: changed(state.ready, seat, false) }) : state;
  }
  if (action.type === 'pick') {
    if (!canPick(state, seat, action.i)) return state;
    return done({ picks: changed(state.picks, seat, state.picks[seat] === action.i ? null : action.i), ready: changed(state.ready, seat, false) });
  }
  if (action.type === 'ready') {
    if (typeof action.on !== 'boolean' || action.on === state.ready[seat] || (phase !== 'plan' && action.on && state.picks[seat] === null)) return state;
    const s = done({ since, ready: changed(state.ready, seat, action.on) });
    if (!s.ready[0] || !s.ready[1]) return s;
    return phase === 'plan' ? fight(s, at) : settle(s);
  }
  return state;
}

/** Every legal action of a seat, for tests and bots. */
export function legal(s, seat) {
  if (s.phase === 'over') return [];
  const { r } = s, out = [{ type: 'ready', r, on: !s.ready[seat] }];
  if (s.phase === 'plan') {
    s.teams[seat].forEach((_, m) => { for (const k of [0, 1]) for (let at = 1; at <= BEATS; at++) if (laid(s, seat, m, k, at)) out.push({ type: 'lay', r, m, k, at }); });
    for (const x of s.rows[seat]) out.push({ type: 'take', r, m: x.m });
  } else for (let i = 0; i < choices(s, seat); i++) if (canPick(s, seat, i)) out.push({ type: 'pick', r, i });
  return s.phase !== 'plan' && s.picks[seat] === null ? out.slice(1) : out;
}

export const view = (state) => state;
export const isOver = (state) => state.phase === 'over';
