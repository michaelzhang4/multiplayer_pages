// Is pairing in Better Halves a real puzzle, or just sorting the best head onto the best body? And how hard is a run?
//   node dev/halves-bots.mjs puzzle [--sets=8] [--packs=50] [--pairs=120] [--seed=1]
//   node dev/halves-bots.mjs runs [--runs=400] [--looks=12] [--seed=1]     whole runs: difficulty, the stop, and which halves win
//   node dev/halves-bots.mjs pairs [--fights=60000] [--seed=1]             what every half and every pair is worth on average
// Five heads and five bodies make 14,400 arrangements: 120 ways to pair them, times 120 orders. In `puzzle` all of them fight every pack,
// without the stop. `--pairs=20` takes only so many of the 120 pairings, for a quick look.
import { constants, setPriority } from 'node:os';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createRng } from '../js/core/rng.js';
import { playTime } from '../js/games/halves/beats.js';
import { animal, newFight, run } from '../js/games/halves/fight.js';
import { BODY_IDS, HEAD_IDS } from '../js/games/halves/halves.js';
import { FIGHTS, enemyOf, kindOf, lineOf, reduce, setup, swapped, whole } from '../js/games/halves/logic.js';
import { BOSS_IDS, ROUNDS, packOf } from '../js/games/halves/packs.js';

const arg = (name, other) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? Number(a.split('=')[1]) : other; };
const percent = (x) => `${(100 * x).toFixed(1).padStart(5)} %`;
const mean = (list) => { let sum = 0; for (const x of list) sum += Number(x); return sum / (list.length || 1); };
const perms = (n) => (n === 0 ? [[]] : perms(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])));
const PERMS = perms(5);

const lined = (line) => line.map(({ head, hl = 1, body, bl = 1 }) => animal(head, body, { hl, bl }));
const health = (line) => line.reduce((n, x) => n + x.hp, 0);
/** How a fight ends if nobody does anything at the stop. More than 0: it is won, with this much health to spare. */
const outcome = (f) => { let end = run(f); if (end === 'stop') end = run(f); return end === 'won' ? 1 + health(f.lines[0]) : -1 - health(f.lines[1]); };
const forecast = (ours, theirs) => outcome(newFight(lined(ours), lined(theirs)));
export const beats = (ours, theirs) => forecast(ours, theirs) > 0;

const ALL = { heads: HEAD_IDS, bodies: BODY_IDS };
const pickSet = (rng) => ({ heads: rng.shuffle(HEAD_IDS).slice(0, 5), bodies: rng.shuffle(BODY_IDS).slice(0, 5) });
const pickPack = (rng, i) => packOf(ROUNDS[1][i % 3], rng, ALL); // the three kinds in turn, as in the second round of a run

// ---------------------------------------------------------------- the player who only sorts

/** What every pair and every place is worth on average, from many fights of any five against any pack. This player knows all 144 animals by heart, but never looks at the pack. */
async function learn(name, games) {
  const parts = await spread('watch', Array.from({ length: 8 }, (_, i) => ({ seed: `${name} ${i}`, games: Math.ceil(games / 8) })));
  const read = (key) => { const all = {}; for (const part of parts) for (const [k, [w, n]] of Object.entries(part[key])) { const t = (all[k] ??= [0, 0]); t[0] += w; t[1] += n; } return Object.fromEntries(Object.entries(all).map(([k, [w, n]]) => [k, w / n])); };
  return { pair: read('pair'), place: read('place') };
}
function watch({ seed, games }) {
  const rng = createRng(seed), pair = {}, place = {}, note = (table, key, won) => { const t = (table[key] ??= [0, 0]); t[0] += won; t[1]++; };
  for (let i = 0; i < games; i++) {
    const { heads, bodies } = pickSet(rng), won = Number(beats(heads.map((head, k) => ({ head, body: bodies[k] })), pickPack(rng, i)));
    heads.forEach((h, k) => { note(pair, `${h} ${bodies[k]}`, won); note(place, `${h} ${k}`, won); note(place, `${bodies[k]} ${k}`, won); });
  }
  return { pair, place };
}

// ---------------------------------------------------------------- one set of halves against all packs

function study({ seed, packs: count, pairs: most, tables }) {
  const rng = createRng(seed), { heads, bodies } = pickSet(rng), packs = Array.from({ length: count }, (_, i) => pickPack(rng, i));
  /** Head i gets body pairing[i], and the animals stand in this order. */
  const lineOf = (pairing, order) => order.map((i) => ({ head: heads[i], body: bodies[pairing[i]] }));
  const value = (line) => line.reduce((sum, { head, body }, k) => sum + (tables.pair[`${head} ${body}`] ?? 0) + (tables.place[`${head} ${k}`] ?? 0) + (tables.place[`${body} ${k}`] ?? 0), 0);
  let top = null;
  for (const pairing of PERMS) for (const order of PERMS) { const v = value(lineOf(pairing, order)); if (!top || v > top.v) top = { v, pairing, order }; }
  const pairings = [top.pairing, ...rng.shuffle(PERMS.filter((p) => p !== top.pairing))].slice(0, most), P = pairings.length, sorted = PERMS.indexOf(top.order); // number 0 is how the sorter pairs them
  const wins = packs.map((pack) => { const w = new Uint8Array(P * 120); for (let p = 0; p < P; p++) for (let o = 0; o < 120; o++) w[p * 120 + o] = Number(beats(lineOf(pairings[p], PERMS[o]), pack)); return w; });

  const best = (n, score) => { let k = 0; for (let i = 1; i < n; i++) if (score(i) > score(k)) k = i; return k; };
  const range = (n) => Array.from({ length: n }, (_, i) => i), sum = (list, k) => list.reduce((n, w) => n + w[k], 0);
  const byPair = wins.map((w) => Uint8Array.from(range(P), (p) => Number(range(120).some((o) => w[p * 120 + o])))); // can these pairs win in some order?
  const byOrder = wins.map((w) => Uint8Array.from(range(120), (o) => Number(range(P).some((p) => w[p * 120 + o])))); // can this order of heads win with some pairs?
  /** Whatever is best against one half of the packs, tried on the other half: what somebody gets who has found it and keeps it. */
  const kept = (table, n) => { const by = [0, 1].map((side) => { const seen = table.filter((_, i) => i % 2 !== side); return best(n, (k) => sum(seen, k)); }); return mean(table.map((w, i) => w[by[i % 2]])); };
  const can = wins.map((w) => w.some(Boolean)), beatable = (list) => list.filter((_, i) => can[i]);
  const total = range(P * 120).map((k) => sum(wins, k)), fixed = best(P * 120, (k) => total[k]);
  let rest = beatable(wins), needed = 0; // how many arrangements it takes to beat every pack that can be beaten
  while (rest.length) { const k = best(P * 120, (i) => sum(rest, i)); rest = rest.filter((w) => !w[k]); needed++; }
  return {
    heads, bodies, random: mean(wins.map(mean)), sorted: mean(wins.map((w) => w[sorted])), sortedPairs: mean(byPair.map((w) => w[0])), kept: kept(wins, P * 120), fixed: total[fixed] / count,
    keptPairs: kept(byPair, P), keptOrder: kept(byOrder, 120), any: mean(can), most: mean(total.map((n) => n > count / 2)), needed,
    narrow: mean(beatable(wins).map((w) => mean(w) < 0.1)), pairsThatCan: mean(beatable(byPair).map(mean)), ordersThatCan: mean(beatable(byOrder).map(mean)),
  };
}

// ---------------------------------------------------------------- whole runs

/** The state after an action. It throws if the rules refuse it. */
function acted(s, seat, action, now = 0) {
  const next = reduce(s, { ...action, k: s.k }, { seat, now });
  if (next === s) throw new Error(`refused: ${JSON.stringify(action)} in ${s.phase}`);
  return next;
}
/** How the rest of a fight ends if these are the swaps at the stop. */
function after(s, swaps) {
  const { lines, clash, next, front } = s.fight;
  return outcome({ lines: [swapped(lines[0], swaps, s.first), lines[1].map((x) => ({ ...x }))], clash, begun: true, stopped: true, fallen: true, next, front: [...front] });
}
/** Every swap that one of them can make at the stop, and none. */
const swapsAt = (s) => { const live = whole(s.fight.lines[0]).map((x) => x.u); return [null, ...live.flatMap((a, i) => live.slice(i + 1).map((b) => [a, b]))]; };

/**
 * What two bots do in the decision that is on the table: [[seat, action], …], without their Ready. `looks`: so many line-ups they think
 * through for each fight. They change two halves at a time and keep what is not worse. At the stop they think through a third of that.
 * With 0 looks everything is left to chance. `values`: what a half is worth on average, for the choice among the loot.
 */
export function decide(s, { rng, looks, values = {} }) {
  if (s.phase === 'pick') {
    const order = looks ? [0, 1, 2].map((i) => ({ i, v: forecast(lineOf(s), s.offers[i]) })).sort((a, b) => b.v - a.v).map((x) => x.i) : rng.shuffle([0, 1, 2]);
    return [[0, { type: 'pick', i: order[0] }], [1, { type: 'pick', i: order[1] }]];
  }
  if (s.phase === 'plan') {
    const enemy = enemyOf(s), done = [];
    let best = looks ? forecast(lineOf(s), enemy) : 0;
    for (let i = 1; i < (looks || 12); i++) {
      const seat = rng.int(2), size = s[kindOf(s, seat)].length, a = rng.int(size), b = rng.int(size);
      if (a === b) continue;
      const move = [seat, { type: 'swap', a, b }], next = acted(s, ...move), v = looks ? forecast(lineOf(next), enemy) : 0;
      if (looks && v < best) continue;
      best = v; s = next; done.push(move);
    }
    return done;
  }
  if (s.phase === 'stop') {
    const options = swapsAt(s);
    let best = { v: after(s, [null, null]), swaps: [null, null] };
    for (let i = 0; i < Math.round(looks / 3); i++) { const swaps = [rng.pick(options), rng.pick(options)], v = after(s, swaps); if (v > best.v) best = { v, swaps }; }
    return best.swaps.flatMap((pair, seat) => (pair ? [[seat, { type: 'swap', a: pair[0], b: pair[1] }]] : []));
  }
  if (s.phase !== 'loot' || s.fight.end !== 'won') return [];
  return [0, 1].map((seat) => { // something that merges, then a high level, then whatever is worth more on average
    const heads = kindOf(s, seat) === 'heads', pack = enemyOf(s).map((x) => (heads ? { id: x.head, lv: x.hl } : { id: x.body, lv: x.bl })), own = s[kindOf(s, seat)];
    return [seat, { type: 'take', i: !looks ? rng.int(pack.length) : pack.map((x, i) => ({ i, v: (own.some((y) => y.id === x.id && y.lv < 3) ? 0.05 : 0) + 0.03 * x.lv + (values[x.id] ?? 0) })).sort((a, b) => b.v - a.v)[0].i }];
  });
}

/** Two bots play one run through the rules of the game. */
function playRun({ seed, looks, values }) {
  const rng = createRng(`bots ${seed}`), out = { boss: 0, fights: [], stops: 0, lost: 0, could: 0, saved: 0, ms: 0 }; // `fights`: [round, won, clashes, animals against us, ms of playback]
  let shown = 0;
  let s = setup({ seed, startingSeat: rng.int(2) });
  for (let now = 60_000; ; now += 60_000) {
    const { phase } = s, round = s.results.length >= FIGHTS - 1 ? 2 : Math.floor(s.results.length / 2), moves = decide(s, { rng, looks, values });
    if (phase === 'plan' && round === 2) out.boss++;
    if (phase === 'stop') {
      out.stops++;
      if (after(s, [null, null]) < 0) { const all = swapsAt(s), done = [0, 1].map((seat) => { const m = moves.find((x) => x[0] === seat); return m ? [m[1].a, m[1].b] : null; }); out.lost++; out.could += Number(all.some((x) => all.some((y) => after(s, [x, y]) > 0))); out.saved += Number(after(s, done) > 0); }
    }
    for (const seat of [0, 1]) moves.push([seat, { type: 'ready', on: true }]);
    for (const [seat, action] of moves) s = acted(s, seat, action, now);
    if (phase !== 'plan' && phase !== 'stop') continue;
    shown += playTime(s.fight.steps);
    if (s.phase !== 'stop') { out.fights.push([round, s.fight.end === 'won', s.fight.clash, enemyOf(s).length, shown]); out.ms += shown; shown = 0; }
    if (s.phase === 'over') return { ...out, won: s.won, hearts: s.hearts, bossId: s.boss, pool: s.pool, line: lineOf(s) };
  }
}
const many = ({ from, to, ...rest }) => Array.from({ length: to - from }, (_, i) => playRun({ ...rest, seed: `${rest.seed} ${from + i}` }));

async function runs() {
  const total = arg('runs', 400), looks = arg('looks', 12), seed = arg('seed', 1), at = Date.now(), values = {};
  const { pair } = await learn(`runs ${seed}`, arg('learn', 16000));
  for (const id of [...HEAD_IDS, ...BODY_IDS]) values[id] = mean(Object.entries(pair).filter(([k]) => k.split(' ').includes(id)).map((x) => x[1]));
  const step = Math.ceil(total / 8), jobs = Array.from({ length: 8 }, (_, i) => ({ seed, looks, values, from: i * step, to: Math.min(total, (i + 1) * step) })).filter((j) => j.to > j.from);
  const all = (await spread('many', jobs)).flat(), n = all.length, sum = (key) => all.reduce((x, r) => x + r[key], 0), there = all.filter((r) => r.boss), won = all.filter((r) => r.won);
  console.log(`${n} runs, ${looks} line-ups thought through for each fight, ${Math.round((Date.now() - at) / 1000)} s`);
  console.log(`reach the boss ${percent(there.length / n)}   win the run ${percent(won.length / n)}   hearts left after a win ${mean(won.map((r) => r.hearts)).toFixed(1)}`);
  for (const [i, name] of ['first round', 'second round', 'boss'].entries()) { const f = all.flatMap((r) => r.fights).filter((x) => x[0] === i); const by = [...new Set(f.map((x) => x[3]))].sort().map((k) => { const g = f.filter((x) => x[3] === k); return `${k} animals ${Math.round(100 * mean(g.map((x) => x[1])))} % of ${g.length}`; }); console.log(`  ${name.padEnd(13)} ${percent(mean(f.map((x) => x[1])))} of the fights won, ${mean(f.map((x) => x[2])).toFixed(1)} clashes   (${by.join(', ')})`); }
  for (const id of BOSS_IDS) { const f = there.filter((r) => r.bossId === id); console.log(`  ${id.padEnd(13)} ${percent(mean(f.map((r) => r.won)))} of the runs that got there won, ${mean(f.map((r) => r.boss)).toFixed(1)} tries`); }
  const fights = all.reduce((x, r) => x + r.fights.length, 0);
  console.log(`the stop comes in ${percent(sum('stops') / fights)} of the fights. ${percent(sum('lost') / sum('stops'))} of these would be lost without a swap. The right swaps would save ${percent(sum('could') / sum('lost'))} of those, the bots saved ${percent(sum('saved') / sum('lost'))}`);
  console.log(`playback ${(sum('ms') / fights / 1000).toFixed(1)} s for a fight, ${(sum('ms') / n / 1000).toFixed(0)} s for a run of ${(fights / n).toFixed(1)} fights`);
  const times = all.flatMap((r) => r.fights.map((x) => x[4] / 1000)).sort((a, b) => a - b);
  console.log(`  the shortest ${times[0].toFixed(0)} s, half of them under ${times[times.length >> 1].toFixed(0)} s, the longest ${times.at(-1).toFixed(0)} s. ${percent(mean(times.map((t) => t < 10)))} under 10 s, ${percent(mean(times.map((t) => t > 30)))} over 30 s`);
  const share = (ids, key, kind) => ids.map((id) => [id, mean(won.filter((r) => r.pool[kind].includes(id)).map((r) => r.line.some((x) => x[key] === id)))]).sort((a, b) => b[1] - a[1]).map(([id, v]) => `${id} ${Math.round(100 * v)}`).join(', ');
  console.log(`in the line that won, in % of the won runs that had this half at all:\n  ${share(HEAD_IDS, 'head', 'heads')}\n  ${share(BODY_IDS, 'body', 'bodies')}`);
}

// ---------------------------------------------------------------- running it, with at most two workers and behind everybody else

async function spread(kind, jobs) {
  const results = Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(2, arg('workers', 2), jobs.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { kind } });
    const feed = () => { if (next >= jobs.length) { worker.postMessage(null); return done(); } const i = next++; worker.postMessage({ i, job: jobs[i] }); };
    worker.on('message', ({ i, result }) => { results[i] = result; feed(); });
    worker.on('error', fail);
    feed();
  })));
  return results;
}

async function puzzle() {
  const sets = arg('sets', 8), packs = arg('packs', 50), pairs = arg('pairs', 120), seed = arg('seed', 1), at = Date.now();
  const tables = await learn(`tables ${seed}`, arg('learn', 60000));
  const found = await spread('study', Array.from({ length: sets }, (_, i) => ({ seed: `set ${seed} ${i}`, packs, pairs, tables })));
  const show = (name, key) => { const v = found.map((f) => f[key]).sort((a, b) => a - b); console.log(`${name.padEnd(62)} ${percent(mean(v))}   from ${percent(v[0])} to ${percent(v.at(-1))}`); };
  console.log(`${sets} sets of 5 heads and 5 bodies, ${pairs * 120} arrangements each, against ${packs} packs: ${(sets * packs * pairs * 120 / 1e6).toFixed(1)} million fights, ${Math.round((Date.now() - at) / 1000)} s\n`);
  console.log('packs beaten by');
  show('  an arrangement at random', 'random');
  show('  the player who sorts by average values', 'sorted');
  show('  the same pairs, in the best order for each pack', 'sortedPairs');
  show('  one good arrangement, found on other packs and kept', 'kept');
  show('  the arrangement that turned out best for exactly these packs', 'fixed');
  show('  good pairs that are kept, in the best order for each pack', 'keptPairs');
  show('  a good order of heads that is kept, with the best pairs', 'keptOrder');
  show('  the best arrangement for each pack', 'any');
  console.log();
  show('arrangements that beat most packs', 'most');
  show('beatable packs that fewer than 1 arrangement in 10 beats', 'narrow');
  show('pairings that can beat such a pack, in some order', 'pairsThatCan');
  show('orders of the heads that can beat it, with some pairs', 'ordersThatCan');
  console.log(`arrangements it takes to beat every beatable pack: ${mean(found.map((f) => f.needed)).toFixed(1)}\n`);
  worth(tables);
}

/** What every half and every pair is worth on average: how often a line with it wins. */
function worth({ pair }) {
  const values = Object.entries(pair).sort((a, b) => b[1] - a[1]), name = ([k, v]) => `${k.replace(' ', '/')} ${(100 * v).toFixed(0)}`;
  const marginal = (ids, k) => ids.map((id) => [id, mean(values.filter(([key]) => key.split(' ')[k] === id).map((x) => x[1]))]).sort((a, b) => b[1] - a[1]);
  const heads = marginal(HEAD_IDS, 0), bodies = marginal(BODY_IDS, 1), h = Object.fromEntries(heads), b = Object.fromEntries(bodies), all = mean(values.map((x) => x[1]));
  const gap = mean(values.map(([, v]) => (v - all) ** 2)), rest = mean(values.map(([k, v]) => { const [x, y] = k.split(' '); return (v - (h[x] + b[y] - all)) ** 2; }));
  console.log(`strongest pairs: ${values.slice(0, 14).map(name).join(', ')}\nweakest pairs:   ${values.slice(-14).map(name).join(', ')}`);
  console.log(`heads:  ${heads.map(name).join(', ')}\nbodies: ${bodies.map(name).join(', ')}`);
  console.log(`${percent(rest / gap)} of what sets the pairs apart comes from the pair, and not from its two halves`);
}

async function pairs() {
  const fights = arg('fights', 60000), at = Date.now(), tables = await learn(`pairs ${arg('seed', 1)}`, fights);
  console.log(`${fights} fights of any five against a pack of the second round, ${Math.round((Date.now() - at) / 1000)} s`);
  worth(tables);
}

if (!isMainThread) {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const kinds = { study, watch, many };
  parentPort.on('message', (m) => { if (!m) return parentPort.close(); parentPort.postMessage({ i: m.i, result: kinds[workerData.kind](m.job) }); });
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const command = process.argv[2] ?? 'puzzle', commands = { puzzle, pairs, runs };
  if (!Object.hasOwn(commands, command)) { console.error(`Unknown: ${command}`); process.exit(1); }
  await commands[command]();
}
