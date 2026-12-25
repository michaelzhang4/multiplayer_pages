// Is the choice in Gatecrashers real? Bots play thousands of runs, two of a kind together, all on the same seeds.
//   node dev/gatecrashers-bots.mjs [--runs=600] [--workers=2] [--bots=random,safe,self,both,greed] [--from=0]
// Every run goes on to the last day, however many hearts it has cost by then: no bot looks at the hearts, so one measurement answers for any number of them.
//
//   safe    hires whoever would hurt most today
//   self    hires whoever is best for its own line on the days to come, whatever that costs today
//   both    weighs the two against each other
//   greed   hires what grows or evolves, and pays with hearts
//   random  hires and arranges at random
//
// They all arrange their lines equally well, so only the hiring differs. If `both` is not clearly the best, the choice is empty.
// A day has no dilemma if the most dangerous monster is the best hire anyway, or if nobody pays for taking the other one.
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { fight } from '../js/games/gatecrashers/fight.js';
import * as rules from '../js/games/gatecrashers/logic.js';
import { IDS, KINDS } from '../js/games/gatecrashers/roster.js';

const { BOSS, CROWD, DAYS, EVOLVE, HEARTS, PLACES, WILD, dressed, grow, isBoss, reduce, setup, twinOf, welcome } = rules;

// ---------------------------------------------------------------- looking ahead

let TRIES = 4;        // orders a bot thinks through when it hires, and
const CAREFUL = 8;    // when it puts its line in order. People do not try them all either
let SAMPLES = 2;      // crowds it imagines for each day it looks ahead to
const PLENTY = 999;   // hearts, so that no run ends early
let FADE = 0.75;      // a day further away counts this much less: the line will have changed by then
const EDGE = 0.004;   // hearts are what counts; the health left at the end only breaks ties. For the days to come
const FEED = 0.055;    // hearts that one more attack and health are worth for each day that is left, see --worth
const BLUR = 0.025;   // it counts more, because nobody knows yet who will stand there

const dice = (seed) => { let x = (seed ^ 0x9e3779b9) >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
const ordered = (row, keys) => row.map((m, i) => [keys[i], m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const keysOf = (random) => Array.from({ length: PLACES + 1 }, random);
const health = (row) => row.reduce((n, m) => n + m.hp, 0);
const size = (m) => (KINDS[m.id].can[0].ox ? 2 * m.hp : m.atk + m.hp);

/** A full line that somebody has joined: the weaker of the newcomer and the one it has pushed out stands sixth, and goes home. */
function sixth(line) {
  if (line.length <= PLACES) return line;
  const i = line.reduce((a, m, k) => (m.u > line[a].u ? k : a), 0), out = line[PLACES]; // the newcomer has the highest number
  return size(line[i]) < size(out) ? line.map((m, k) => (k === i ? out : k === PLACES ? line[i] : m)) : line;
}
const join = (line, m) => sixth(welcome(line, m));

/** Hearts lost at each gate, how clear it was, and what somebody has gained for good. */
function outcome(lines, crowds, boss, weight, feed) {
  const { rows, grown } = fight({ lines, crowds, boss }, false);
  const lost = rows[1].map((row) => row.reduce((n, m) => n + (m.can.hearts ?? 1), 0)), edge = rows[0].map((row, g) => health(row) - health(rows[1][g]));
  return { lost, grown, cost: lost.map((n, g) => n - weight * edge[g] - (feed ? feed * lines[g].reduce((sum, m) => sum + (grown[m.u] ?? 0), 0) : 0)) };
}
const total = (r) => r.cost[0] + r.cost[1];

/**
 * The best of a few orders for both lines. What happens at one gate hardly depends on the other, so each gate remembers its own best order, and
 * the two of them are tried together at the end.
 */
function best(lines, crowds, day, orders, weight = EDGE, feed = 0) {
  const boss = isBoss(day);
  let top = null;
  const own = [null, null], attempt = (tried) => {
    const r = outcome(tried.map((line) => dressed(line, day)), crowds, boss, weight, feed), v = total(r);
    if (!top || v < top.v) top = { v, r, lines: tried };
    for (const g of [0, 1]) if (!own[g] || r.cost[g] < own[g].cost) own[g] = { cost: r.cost[g], line: tried[g] };
  };
  for (const keys of orders) attempt(lines.map((line, seat) => (keys ? ordered(line.slice(0, PLACES), keys[seat]) : line.slice(0, PLACES))));
  if (orders.length > 1 && (own[0].line !== top.lines[0] || own[1].line !== top.lines[1])) attempt([own[0].line, own[1].line]);
  return top;
}

/** The next morning: a battle has fed some of them, and some grow overnight. */
const overnight = (lines, grown) => lines.map((line) => grow(line.map((m) => (grown[m.u] ? { ...m, atk: m.atk + grown[m.u], hp: m.hp + grown[m.u] } : m))));

/**
 * What both lines can expect of the days after this one, by gate, in hearts. Every sample is a chain of days, so that whatever grows in a battle or
 * overnight has grown by the next one. Today's battle comes first and only feeds: its hearts are counted elsewhere. The same crowds for every
 * hire that is compared.
 */
function dream(s, random) {
  const chains = Array.from({ length: SAMPLES }, () => {
    const gone = [0, 1].map(() => Math.floor(random() * CROWD)), links = [{ day: s.day, boss: false, weight: 0, crowds: s.crowds.map((crowd, g) => crowd.filter((_, i) => i !== gone[g])), orders: [null, [keysOf(random), keysOf(random)]] }];
    for (let day = s.day + 1, weight = 1 / SAMPLES; day <= DAYS; day++, weight *= FADE) {
      const boss = isBoss(day), each = boss ? BOSS[day] / 2 : CROWD - 1, ids = ordered(s.kinds, s.kinds.map(random));
      let n = -1;
      const come = (id) => { const { atk, hp, can } = KINDS[id], evolved = boss && (!!s.taken[id] || random() < 0.4), more = WILD[day] + (evolved ? EVOLVE : 0); return { u: n--, id, evolved, atk: can[0].ox ? 0 : atk + more, hp: hp + more }; };
      links.push({ day, boss, weight, crowds: [0, 1].map((gate) => ids.slice(gate * each, (gate + 1) * each).map(come)), orders: [null, [keysOf(random), keysOf(random)]] });
    }
    return links;
  });
  return (lines) => {
    const sum = [0, 0];
    for (const links of chains) {
      let now = lines.map((line) => line.slice(0, PLACES));
      for (const { day, boss, weight, crowds, orders } of links) {
        const { r, lines: fought } = best(now, crowds, day, orders, BLUR);
        if (weight) for (const g of [0, 1]) sum[g] += weight * (boss ? total(r) / 2 : r.cost[g]); // on a boss day there is only one gate
        now = overnight(fought, r.grown);
      }
    }
    return sum;
  };
}

// ---------------------------------------------------------------- the bots

/** How much the days to come count for each of them, against today. `w3` is a bot that lets them count three times as much. */
const WEIGHT = { safe: 0, both: 1, self: Infinity };
const weightOf = (kind) => WEIGHT[kind] ?? Number(kind.slice(1));
const PLAIN = ['random', 'greed']; // they do not look ahead at all

/**
 * Everything a bot knows when both hire: for each pair of hires what today costs and what it is worth later. What a hire does for the days to
 * come is worked out for each player alone and then added up. A bot that does not look at one of the two does not pay for it.
 */
function table(s, random, now, then) {
  const orders = [null, ...Array.from({ length: TRIES }, () => [keysOf(random), keysOf(random)])], as = s.crowds[1], bs = s.crowds[0];
  const la = as.map((m) => join(s.lines[0], m)), lb = bs.map((m) => join(s.lines[1], m)), none = { lost: [0, 0], cost: [0, 0] };
  const later = then && dream(s, random), still = then && later(s.lines), va = then && la.map((l) => later([l, s.lines[1]])), vb = then && lb.map((l) => later([s.lines[0], l]));
  return as.map((a, i) => bs.map((b, j) => ({
    today: now ? best([la[i], lb[j]], [bs.filter((m) => m !== b), as.filter((m) => m !== a)], s.day, orders).r : none,
    later: then ? [0, 1].map((g) => va[i][g] + vb[j][g] - still[g]) : [0, 0],
  })));
}
const sum = (pair) => pair[0] + pair[1];

/** Both hires. They talk to each other: each answers what the other has in mind, until neither wants to change. */
function hires(s, kinds, random) {
  const thinkers = kinds.filter((k) => !PLAIN.includes(k)).map(weightOf), t = table(s, random, thinkers.some((w) => w < Infinity), thinkers.some((w) => w > 0));
  const value = (kind, seat, a, b) => {
    const { today, later } = t[a][b], w = weightOf(kind);
    if (kind === 'greed') { const m = s.crowds[1 - seat][seat ? b : a]; return -(['grow', 'charge', 'eat'].some((k) => KINDS[m.id].can[0][k]) ? 100 : 0) - (twinOf(s.lines[seat], m.id) ? 50 : 0) - m.atk - m.hp; }
    return w === Infinity ? later[seat] : sum(today.cost) + w * sum(later); // `self` looks at its own gate only
  };
  const pick = [Math.floor(random() * CROWD), Math.floor(random() * CROWD)];
  for (let round = 0; round < 4; round++) {
    const was = String(pick);
    for (const seat of [0, 1]) {
      if (kinds[seat] === 'random') continue;
      let top = Infinity;
      for (let i = 0; i < CROWD; i++) { const v = value(kinds[seat], seat, seat ? pick[0] : i, seat ? i : pick[1]); if (v < top) { top = v; pick[seat] = i; } }
    }
    if (String(pick) === was) break;
  }
  return { pick, t };
}

/** The dilemma of a day, seen by one player whose partner has already chosen: what would be safest, what would be best for the own line, and what it costs to take that. */
function dilemma(t, seat, pick) {
  const at = (i) => (seat ? t[pick[0]][i] : t[i][pick[1]]), all = Array.from({ length: CROWD }, (_, i) => at(i));
  const least = (f) => all.reduce((a, _, i) => (f(all[i]) < f(all[a]) ? i : a), 0), safe = least((x) => sum(x.today.cost)), self = least((x) => x.later[seat]);
  return { same: safe === self, price: sum(all[self].today.lost) - sum(all[safe].today.lost), safe, self };
}

function arrange(s, random, careful = CAREFUL) {
  return best(s.lines.map(sixth), s.crowds, s.day, [null, ...Array.from({ length: careful }, () => [keysOf(random), keysOf(random)])], EDGE, FEED * (DAYS - s.day)).lines;
}

/** What two bots that weigh both would do now: whom each hires, or the order of both lines. tests/e2e/gatecrashers.mjs plays like this. */
export function advise(s, seed = 1) {
  const random = dice(seed);
  if (s.phase === 'hire') return hires(s, ['both', 'both'], random).pick.map((i, seat) => s.crowds[1 - seat][i].u);
  return arrange(s, random).map((line) => line.map((m) => m.u));
}

/** What two more attack and health on one monster of a line are worth to it, in hearts per point and day that is left. FEED comes from here. */
export function worth(runs) {
  const sum = Array.from({ length: DAYS + 1 }, () => [0, 0]);
  for (let seed = 0; seed < runs; seed++) play(9000 + seed, ['both', 'both'], { spy(s, random) {
    if (s.phase !== 'hire') return;
    const later = dream(s, random), still = later(s.lines);
    for (const seat of [0, 1]) for (const i of s.lines[seat].slice(0, PLACES).keys()) {
      const fed = s.lines.map((line, k) => (k === seat ? line.map((m, j) => (j === i ? { ...m, atk: m.atk + 2, hp: m.hp + 2 } : m)) : line));
      sum[s.day][0] += (still[seat] - later(fed)[seat]) / 2 / (DAYS - s.day); sum[s.day][1]++;
    }
  } });
  sum.forEach(([v, n], day) => { if (n) console.log(`day ${day}: ${(v / n).toFixed(4)} hearts per point and day (${n} monsters)`); });
}

/** One run with two bots, through the same rules as the game. `lost` is what it has cost in all eight days. */
export function play(seed, kinds, { careful = CAREFUL, hearts = PLENTY, spy = null } = {}) {
  const random = dice(seed * 7919 + 13), days = [];
  let s = { ...setup({ seed: `bots-${seed}`, options: {}, startingSeat: 0 }), hearts };
  const act = (seat, action) => { const next = reduce(s, action, { seat, now: 0 }); if (next === s) throw new Error(`illegal: ${JSON.stringify(action)} on day ${s.day}, ${s.phase}`); s = next; };
  const ready = () => { const { day, phase } = s; for (const seat of [0, 1]) act(seat, { type: 'ready', on: true, day, phase }); };
  const count = {};
  while (s.phase !== 'over') {
    const { day } = s, note = { day };
    spy?.(s, random);
    if (s.phase === 'hire') {
      const { pick, t } = hires(s, kinds, random);
      if (kinds.includes('both')) note.dilemma = [0, 1].map((seat) => { const d = dilemma(t, seat, pick), crowd = s.crowds[1 - seat]; return { ...d, safe: crowd[d.safe].id, self: crowd[d.self].id, took: crowd[pick[seat]].id, twin: !!twinOf(s.lines[seat], crowd[pick[seat]].id) }; });
      for (const seat of [0, 1]) act(seat, { type: 'hire', u: s.crowds[1 - seat][pick[seat]].u });
      ready();
    }
    const want = arrange(s, random, careful);
    for (const seat of [0, 1]) {
      if (kinds[seat] === 'random') continue;
      want[seat].forEach((m, i) => { const now = s.lines[seat][i]; if (now.u !== m.u) act(seat, { type: 'swap', a: now.u, b: m.u }); });
    }
    note.lines = s.lines.map((line) => line.slice(0, PLACES).map((m) => ({ id: m.id, evolved: m.evolved, size: m.atk + m.hp })));
    ready();
    Object.assign(note, { lost: s.fight.hearts[0] - s.fight.hearts[1], left: s.hearts, clashes: s.fight.clashes, steps: s.fight.steps.length });
    for (const e of s.fight.steps) count[e.t] = (count[e.t] ?? 0) + 1;
    days.push(note);
  }
  return { lost: hearts - s.hearts, days, count, kinds: s.kinds };
}

// ---------------------------------------------------------------- many runs

/** Other numbers, for trying something out: --set='{"twigator":{"hp":4,"can":[{"grow":1},{"grow":3}]}}' --wild=0,1,2,3,4,5,6,7,8 (from day 0) --hearts=8 */
function patch({ set, wild, samples, tries, fade }) {
  if (fade) FADE = fade;
  if (samples) SAMPLES = samples;
  if (tries) TRIES = tries;
  for (const [id, more] of Object.entries(set ?? {})) Object.assign(KINDS[id], more);
  if (wild) WILD.splice(0, WILD.length, ...wild);
}

if (!isMainThread) {
  const { from, to, bots, other } = workerData;
  patch(other);
  parentPort.postMessage(Object.fromEntries(bots.map((bot) => [bot, Array.from({ length: to - from }, (_, i) => play(from + i, [bot, bot], other))])));
}

export async function measure({ runs, workers, bots, from = 0, other = {} }) {
  const parts = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { bots, other, from: from + Math.floor((runs * i) / workers), to: from + Math.floor((runs * (i + 1)) / workers) } });
    w.once('message', ok); w.once('error', fail);
  })));
  return Object.fromEntries(bots.map((bot) => [bot, parts.flatMap((p) => p[bot])]));
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const pct = (n, of) => `${((100 * n) / Math.max(1, of)).toFixed(1).padStart(5)} %`;

/** What a run would have been with so many hearts: did it hold out, and did it get to the last day? */
const wins = (r, hearts) => r.lost < hearts;
const arrives = (r, hearts) => r.days.slice(0, -1).reduce((n, d) => n + d.lost, 0) < hearts;

function report(bot, all, hearts = HEARTS) {
  const n = all.length, won = all.filter((r) => wins(r, hearts)).length, half = 196 * Math.sqrt((won / n) * (1 - won / n) / n);
  const lost = Array.from({ length: DAYS }, (_, i) => mean(all.map((r) => r.days[i].lost)).toFixed(1));
  console.log(`${bot.padEnd(7)} wins ${pct(won, n)} ± ${half.toFixed(1)}   reaches day ${DAYS} ${pct(all.filter((r) => arrives(r, hearts)).length, n)}   hearts lost in eight days ${mean(all.map((r) => r.lost)).toFixed(2)}   by day ${lost.join(' ')}`);
  return won / n;
}

/** Two bots on the same seeds: what the first one gains over the second. The runs are compared in pairs, so what a seed brings does not count. */
function against(a, b, hearts) {
  const of = (f) => { const d = a.map((r, i) => f(r) - f(b[i])), m = mean(d), sd = Math.sqrt(mean(d.map((x) => (x - m) ** 2))); return [m, 1.96 * sd / Math.sqrt(d.length)]; };
  const [w, we] = of((r) => (wins(r, hearts) ? 100 : 0)), [l, le] = of((r) => -r.lost);
  return `${w >= 0 ? '+' : ''}${w.toFixed(1)} ± ${we.toFixed(1)} points of wins, ${l >= 0 ? '+' : ''}${l.toFixed(2)} ± ${le.toFixed(2)} hearts`;
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other;
  if (arg('worth', '')) { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); worth(Number(arg('worth'))); process.exit(0); }
  const began = Date.now(), bots = arg('bots', 'random,safe,self,both,greed').split(',');
  const hearts = Number(arg('hearts', HEARTS)), other = { set: JSON.parse(arg('set', 'null')), wild: arg('wild', '') ? arg('wild').split(',').map(Number) : null, careful: Number(arg('careful', CAREFUL)), samples: Number(arg('samples', 0)), tries: Number(arg('tries', 0)), fade: Number(arg('fade', 0)) };
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // whatever else runs on this PC goes first
  patch(other);
  const runs = Number(arg('runs', 600)), results = await measure({ runs, workers: Math.min(2, Number(arg('workers', 2))), bots, from: Number(arg('from', 0)), other });
  console.log(`${runs} runs each from seed ${arg('from', 0)}, ${hearts} hearts, wild by day ${WILD.slice(1).join(' ')}, ${TRIES} orders, ${SAMPLES} chains of days ahead, each day counts ${FADE} of the one before${other.set ? `, ${JSON.stringify(other.set)}` : ''}\n`);
  for (const bot of bots) report(bot, results[bot], hearts);
  console.log(`\nwins by the number of hearts:\n        ${[6, 7, 8, 9, 10, 11, 12, 14, 16].map((h) => String(h).padStart(6)).join('')}`);
  for (const bot of bots) console.log(`${bot.padEnd(8)}${[6, 7, 8, 9, 10, 11, 12, 14, 16].map((h) => ((100 * results[bot].filter((r) => wins(r, h)).length) / runs).toFixed(0).padStart(6)).join('')}`);
  if (results.both) for (const bot of bots) if (bot !== 'both') console.log(`both against ${bot.padEnd(7)} ${against(results.both, results[bot], hearts)}`);
  if (arg('out', '')) { const { appendFileSync } = await import('node:fs'); appendFileSync(arg('out'), `${JSON.stringify({ hearts, other, from: Number(arg('from', 0)), lost: Object.fromEntries(bots.map((b) => [b, results[b].map((r) => r.lost)])) })}\n`); }
  if (arg('short', null) !== null) { console.log(`${((Date.now() - began) / 1000).toFixed(0)} s`); process.exit(0); }

  const about = results.both ?? results[bots[0]], hired = about.flatMap((r) => r.days.flatMap((d) => (d.dilemma ?? []).map((x) => ({ ...x, day: d.day }))));
  if (hired.length) {
    const kinds = (list) => { const same = list.filter((d) => d.same).length, free = list.filter((d) => !d.same && d.price <= 0).length, real = list.length - same - free; return `most dangerous = best hire ${pct(same, list.length)}   different, but free ${pct(free, list.length)}   a dilemma ${pct(real, list.length)}`; };
    console.log(`\nhires of ${results.both ? 'both' : bots[0]} (${hired.length}): ${kinds(hired)}`);
    for (const day of [...new Set(hired.map((d) => d.day))].sort()) console.log(`  day ${day}: ${kinds(hired.filter((d) => d.day === day))}`);
    const torn = hired.filter((d) => !d.same && d.price > 0);
    console.log(`  in a dilemma the own line costs ${mean(torn.map((d) => d.price)).toFixed(2)} hearts more today; it takes the safest in ${pct(torn.filter((d) => d.took === d.safe).length, torn.length)}, the best for itself in ${pct(torn.filter((d) => d.took === d.self).length, torn.length)}, a third one otherwise`);
    console.log('\nmonster      in the shop it is: the safest   the best for oneself   hired');
    const offered = Object.fromEntries(IDS.map((id) => [id, 0]));
    // Nobody records what else was on offer, so the shares are of all hires.
    for (const id of IDS) { offered[id] = about.filter((r) => r.kinds.includes(id)).length * 6 * 2 * (CROWD / about[0].kinds.length); }
    for (const id of IDS.slice().sort((a, b) => hired.filter((d) => d.took === b).length / offered[b] - hired.filter((d) => d.took === a).length / offered[a])) console.log(`${id.padEnd(12)} ${pct(hired.filter((d) => d.safe === id).length, offered[id])}   ${pct(hired.filter((d) => d.self === id).length, offered[id])}   ${pct(hired.filter((d) => d.took === id).length, offered[id])}`);
  }
  const clashes = about.flatMap((r) => r.days.map((d) => d.clashes)).sort((a, b) => a - b), q = (p) => clashes[Math.floor(p * (clashes.length - 1))];
  console.log(`\nclashes in a battle ${q(0.1)} / ${q(0.5)} / ${q(0.9)}, longest ${clashes.at(-1)}. Events in a run: ${Object.entries(about.reduce((a, r) => { for (const [k, v] of Object.entries(r.count)) a[k] = (a[k] ?? 0) + v; return a; }, {})).map(([k, v]) => `${k} ${(v / about.length).toFixed(1)}`).join(', ')}`);
  console.log(`${((Date.now() - began) / 1000).toFixed(0)} s`);
}
