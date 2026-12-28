// What do strong players of Monster Match find? This one looks ahead: it tries every action that makes sense, several times with other gems to
// come, lets the planner of monsters-balance.mjs finish the turn, and takes the one after which it stands best. How good a position is it has
// learned from battles of the planner. It plays by the real rules, so nobody has to teach it a new one.
//   node dev/monsters-ahead.mjs [--games=600] [--workers=3] [--with=finlet,sporling] [--against=planner] [--arena=lava] [--mind=<file>]
// A battle takes it one to three seconds of one processor, so first find numbers that suit the quicker players, and then ask this one. `--with`:
// this monster or this pair on one side, against everybody. `--against=planner`: against that one, with the same pairs, to see how much stronger it
// is. `--mind`: it keeps what it has learned in this file, and the next time it knows it at once, as long as the rules are the same.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ARENA_IDS } from '../js/games/monsters/arenas.js';
import { W, decode, matching } from '../js/games/monsters/board.js';
import { EVOLVE_COST, isOver, legal, matchesLeft, openFor, reduce, setup } from '../js/games/monsters/logic.js';
import { IDS, ROSTER, movesOf } from '../js/games/monsters/roster.js';
import { decide, healthOf, measure, suddenly } from './monsters-balance.mjs';

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
/** A small generator for whatever happens by chance outside of the rules. */
const dice = (n) => () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), n | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const squash = (x) => 1 / (1 + Math.exp(-x));

// ---------------------------------------------------------------- what a position is worth

const FORMS = 3 * IDS.length, PLAIN = 28, SIDE = PLAIN + 2 * FORMS, SHARED = 7;
/** A position at the start of a turn as numbers: what whoever moves has more than the other one, and what is so for both. */
function describe(s) {
  const x = new Float32Array(SIDE + SHARED), seats = [s.players[s.turn], s.players[1 - s.turn]], body = seats.map((p) => p.hp + p.shield), long = Math.min(1, Math.min(...body) / 150);
  seats.forEach((p, i) => {
    const sign = i ? -1 : 1, add = (at, n) => { x[at] += sign * n; }, has = p.hp + p.shield;
    [p.hp / 100, p.shield / 100, Math.min(1, has / 40), Math.min(1, has / 90), p.max / 100, p.next / 10, p.rage / 5, p.sparks, p.zaps / 3, p.spikes / 3, p.bridge ? 1 : 0, p.stand / 25, p.firm, p.burn / 10, (p.burn * p.burn) / 400, p.grows ? 1 + p.burn / 10 : 0, p.hot, p.slow, p.held, p.gained / 20, p.ticks * long].forEach((n, at) => add(at, n));
    const need = sum(p.team, (mon) => sum(EVOLVE_COST.slice(mon.evolved), (n) => n));
    add(21, Math.min(p.berries, need) / 6);
    p.team.forEach((mon) => {
      const [quick, big] = ROSTER[mon.id].moves.map(({ cost }) => (cost.most ? Math.min(1, Math.max(...Object.values(mon.charge)) / cost.most) : Math.min(...Object.entries(cost).map(([g, n]) => Math.min(1, mon.charge[g] / n))))), form = 3 * IDS.indexOf(mon.id) + mon.evolved;
      add(22, quick); add(23, big); add(24, big === 1 ? 1 : 0); add(25, sum(Object.values(mon.charge), (n) => n) / 10); add(26, mon.used / 3);
      for (const { does: [{ hit }] } of movesOf(mon)) if (hit?.low) add(27, sum([...s.board.slice(-hit.low * W)], (g) => +(g.toUpperCase() === hit.per)) / 5); // so much there is for it to bite
      add(PLAIN + form, 1); add(PLAIN + FORMS + form, long);
    });
  });
  const ice = s.frost === null ? 0 : s.board.replace(/[^a-z]/g, '').length / 10, left = s.frost === null ? 99 : matchesLeft(s);
  x.set([1, s.swaps - 2, s.frost === s.turn ? ice : 0, s.frost === 1 - s.turn ? ice : 0, s.frost === null ? 0 : (s.frost === s.turn ? 1 : -1) / (1 + left), long, s.board.split('*').length - 1], SIDE);
  return x;
}
/** How likely whoever moves is to win, by weights that it has learned. */
const judge = (s, w) => { const x = describe(s); let n = 0; for (let i = 0; i < x.length; i++) n += w[i] * x[i]; return squash(n); };
/** Learns those from positions and who has won: [[numbers, 1 or 0], …] */
function learn(rows, random, rounds = 12) {
  const w = new Float32Array(SIDE + SHARED);
  for (let r = 0; r < rounds; r++) {
    const rate = 0.03 / (1 + r / 3);
    for (let k = 0; k < rows.length; k++) {
      const [x, won] = rows[Math.floor(random() * rows.length)];
      let n = 0;
      for (let i = 0; i < x.length; i++) n += w[i] * x[i];
      const off = won - squash(n);
      for (let i = 0; i < x.length; i++) if (x[i]) w[i] += rate * (off * x[i] - 0.0004 * w[i]);
    }
  }
  return w;
}

// ---------------------------------------------------------------- players

const planner = (style, random) => (s) => decide(s, (id) => style[id], random);

/** Tries everything there is to do, always with the same gems to come for all of it. `rounds`: so many more times each, and how many of them go on after that. */
function thinker(style, random, w, rounds = [[2, 4], [4, 2], [4, 1]]) {
  const plan = planner(style, random);
  /** My chances with these gems to come, if I begin like that and the planner goes on for me until the turn is over. What happens before the first new gem is the same every time, so `t` keeps it. */
  const after = (t, { turns, turn }, rng) => {
    if (t.sure !== undefined) return t.sure;
    let x = { ...t.at, rng }, { action } = t, same = true;
    for (let k = 0; k < 200; k++) {
      x = reduce(x, action, { seat: turn });
      same &&= x.rng === rng;
      if (isOver(x) || x.turns !== turns) break;
      action = plan(x);
      if (same) Object.assign(t, { at: x, action });
    }
    const won = isOver(x) ? +(x.winner === turn) : x.turn === turn ? judge(x, w) : 1 - judge(x, w);
    if (same) t.sure = won;
    return won;
  };
  return (s) => {
    const alike = (a, b) => a.type === b.type && a.a === b.a && a.b === b.b && a.m === b.m && a.k === b.k;
    const list = [plan(s), ...(s.swaps > 0 ? matching(openFor(s, s.turn, decode(s.board))).map(([a, b]) => ({ type: 'swap', a, b })) : []), ...legal(s).filter((a) => a.type !== 'swap')].filter((a, i, all) => all.findIndex((b) => alike(a, b)) === i);
    let some = list.map((first) => ({ first, at: s, action: first, won: 0 }));
    for (const [times, stay] of rounds) {
      if (some.length === 1) break;
      for (let i = 0; i < times; i++) { const rng = Math.floor(random() * 4294967296); for (const t of some) t.won += after(t, s, rng); }
      some = some.sort((a, b) => b.won - a.won).slice(0, stay);
    }
    return some[0].first;
  };
}

// ---------------------------------------------------------------- battles

/** The battle number g: which monsters, and who begins. Two in a row have the same monsters and the same board, with the sides changed. */
function begin(g, { pair, arena }) {
  const random = dice((g >> 1) * 7919 + 17), deck = IDS.filter((id) => !pair?.includes(id)).map((id) => [random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), four = [...(pair ?? []), ...deck].slice(0, 4);
  const teams = g & 1 ? [four.slice(2), four.slice(0, 2)] : [four.slice(0, 2), four.slice(2)];
  let s = setup({ seed: `ahead ${g >> 1}`, options: { arena: arena ?? ARENA_IDS[(g >> 1) % ARENA_IDS.length] }, startingSeat: (g >> 1) & 1 });
  s.offer = four;
  while (s.phase === 'pick') s = reduce(s, { type: 'pick', id: teams[s.turn].find((id) => !s.players[s.turn].team.some((m) => m.id === id)) }, { seat: s.turn });
  return { s, teams, random };
}
const styled = (styles, random) => Object.fromEntries(IDS.map((id) => { const from = styles[id] ?? ['quick', 'big', 'pair']; return [id, from[Math.floor(random() * from.length)]]; }));

const JOBS = {
  /** Positions of the planner's battles, and who has won. */
  watch({ from, to, styles }) {
    const rows = [];
    for (let g = from; g < to; g++) {
      let { s, random } = begin(2 * g, {}), turn = -1; const seen = [], plan = planner(styled(styles, random), random);
      for (let k = 0; !isOver(s) && k < 4000; k++) { if (s.turns !== turn) { turn = s.turns; seen.push([describe(s), s.turn]); } s = reduce(s, plan(s), { seat: s.turn }); }
      if (isOver(s)) for (const [x, seat] of seen) rows.push([x, +(s.winner === seat)]);
    }
    return rows;
  },
  /** Its own battles. Against the planner it has the first pair, and the other one when the sides are changed. */
  battles({ from, to, styles, weights, pair, arena, against }) {
    const out = [];
    for (let g = from; g < to; g++) {
      let { s, teams, random } = begin(g, { pair, arena }); const style = styled(styles, random), minds = [0, 1].map((seat) => (against === 'planner' && seat ? planner(style, random) : thinker(style, random, weights)));
      const used = {}; let turn = -1, health;
      for (let k = 0; !isOver(s) && k < 4000; k++) { if (s.turns !== turn) { turn = s.turns; health = healthOf(s); } const a = minds[s.turn](s); if (a.type === 'fire') { const u = used[s.players[s.turn].team[a.m].id] ??= [0, 0]; u[a.k]++; } s = reduce(s, a, { seat: s.turn }); }
      out.push({ g, teams, winner: s.winner, stood: health[1 - s.winner], turns: s.turns, arena: s.arena, forms: s.players.map((p) => p.team.map((mon) => mon.evolved)), used });
      if (!isMainThread) parentPort.postMessage({ done: 1 });
    }
    return out;
  },
};
if (!isMainThread && workerData?.ahead) parentPort.postMessage({ result: JOBS[workerData.ahead](workerData) });

const share = (job, from, to, workers, more, said) => Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok, fail) => {
  const at = (k) => from + 2 * Math.floor(((to - from) / 2) * (k / workers)), w = new Worker(fileURLToPath(import.meta.url), { workerData: { ahead: job, from: at(i), to: at(i + 1), ...more } });
  w.on('message', (m) => { if (m?.result) ok(m.result); else if (m?.done) said?.(); }); w.on('error', fail); // monsters-balance.mjs says something, too, when a worker loads it
}))).then((parts) => parts.flat());

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const games = 2 * Math.ceil(Number(arg('games', 600)) / 2), workers = Number(arg('workers', 3)), pair = arg('with')?.split(','), against = arg('against'), arena = arg('arena'), began = Date.now();
  const file = arg('mind'), mind = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!mind.weights) {
    mind.styles = (await measure({ games: 10, workers })).styles;
    const rows = await share('watch', 0, Number(arg('lessons', 4000)), workers, { styles: mind.styles });
    mind.weights = [...learn(rows, dice(1))];
    if (file) writeFileSync(file, JSON.stringify(mind));
    console.log(`it has learned from ${rows.length} positions in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  }
  let done = 0; const from = Date.now(), all = await share('battles', 0, games, workers, { ...mind, pair, arena, against }, () => { if (++done % 50 === 0) console.log(`${done} of ${games}, ${((Date.now() - from) / 1000).toFixed(0)} s`); });
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ rows: all }));
  const percent = (won, of) => `${((100 * won) / Math.max(1, of)).toFixed(0)} %`, spread = (of) => `+-${(98 / Math.sqrt(Math.max(1, of))).toFixed(0)}`;
  if (against) { const n = all.length, won = all.filter((r) => r.winner === 0).length; console.log(`it beats the ${against} in ${percent(won, n)} of ${n} battles (${spread(n)})`); }
  const count = (key) => { const t = {}; for (const r of all) r.teams.forEach((team, seat) => { if (against && seat) return; for (const k of key(team, r, seat)) { const x = t[k] ??= [0, 0]; x[1]++; x[0] += r.winner === seat; } }); return Object.entries(t).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]); };
  const line = (list) => list.map(([k, [won, of]]) => `${k} ${percent(won, of)}`).join(', ');
  const single = count((team) => team); console.log(`every monster (${spread(single[0][1][1])}): ${line(single)}`);
  const last = {}; for (const r of all) r.teams.forEach((team, seat) => team.forEach((id, m) => { const x = last[id] ??= [0, 0]; x[1]++; x[0] += r.forms[seat][m] === 2; })); console.log(`in its last form: ${line(Object.entries(last).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]))}`);
  const pairs = count((team) => [[...team].sort().join('+')]).filter(([, [, of]]) => of >= 6); if (pairs.length) console.log(`best pairs (few battles each): ${line(pairs.slice(0, 12))}`);
  if (pair?.length > 1) console.log(`against: ${line(count((team, r, seat) => (team.includes(pair[0]) ? r.teams[1 - seat] : [])))}`);
  console.log(suddenly(all));
  const turns = all.map((r) => r.turns).sort((a, b) => a - b); console.log(`turns ${turns[Math.floor(turns.length * 0.1)]} / ${turns[turns.length >> 1]} / ${turns[Math.floor(turns.length * 0.9)]}, ${all.length} battles in ${((Date.now() - from) / 1000).toFixed(0)} s`);
  process.exit(0);
}
