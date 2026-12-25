// Does one long chain always win, and are heads as interesting as tails? Bots play Heads and Tails through its real rules.
//   node dev/headstails-bots.mjs [chains] [matchups] [parts] [difficulty] [--runs=1200] [--workers=2] [--seed=1]
//
//   chains      good bots play whole runs: how many different teams win, how much the most common chains take, what every half is worth
//   matchups    the same halves against two opponents: how often does the other one ask for another arrangement?
//   parts       a good bot on one side and a random one on the other, both ways round: do heads decide as much as tails?
//   difficulty  two sensible bots, two good ones, two random ones: how often they reach the boss, how often they win, how long it plays
//   sensible    only the first line of that, which is quick
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createRng } from '../js/core/rng.js';
import { beatsOf, lengthOf } from '../js/games/headstails/beats.js';
import { HALF, ROUNDS, TEAM, advance, copyFight, newFight } from '../js/games/headstails/fight.js';
import { FOE_TAILS, candidates } from '../js/games/headstails/foes.js';
import { HEADS, TAILS } from '../js/games/headstails/halves.js';
import { HEALTH, STOPS, isOver, partOf, priceOf, reduce, setup, teamOf } from '../js/games/headstails/logic.js';

// ---------------------------------------------------------------- what a bot thinks of a team

/** The rest of the fight, as far as one can know it. The opponent's second ability is unknown before half-time, to the bots as well. */
export function judge(own, foe, from = null) {
  const f = from ? copyFight(from) : newFight(foe, HEALTH);
  advance(f, teamOf(own), foe, ROUNDS);
  if (f.over.won) return 1000 + f.hp * 2 + (ROUNDS - f.round) * 30;
  return 600 * (1 - f.foe.hp / f.foe.max) + f.round * 10 + f.hp;
}

const swapped = (list, a, b) => { const next = list.slice(); [next[a], next[b]] = [list[b], list[a]]; return next; };
const exchanges = (list) => { const out = []; for (let a = 0; a < TEAM; a++) for (let b = a + 1; b < list.length; b++) out.push([a, b]); return out; };
const replace = (own, part, list) => own.map((x, p) => (p === part ? list : x));
const shuffled = (own, part, rng) => replace(own, part, rng.shuffle(own[part]));

/** Climbs from one arrangement to a better one until no exchange of two halves helps. `parts`: whose halves may move. */
export function climb(own, parts, value) {
  let best = own, top = value(own), idle = 0;
  const moves = parts.flatMap((part) => exchanges(own[part]).map(([a, b]) => [part, a, b]));
  for (let i = 0; idle < moves.length; i = (i + 1) % moves.length) {
    const [part, a, b] = moves[i], tried = replace(best, part, swapped(best[part], a, b)), v = value(tried);
    if (v > top + 1e-9) { top = v; best = tried; idle = 0; } else idle++;
  }
  return { own: best, value: top };
}

/**
 * How well a side plays. `tries`: Infinity climbs to the best arrangement it can find, a number looks at so many random ones and takes
 * the best, 0 takes any.
 */
export const GOOD = Infinity, RANDOM = 0;

/** Finds an arrangement for both. A side that plays at random is arranged first; the other one sees that. */
export function arrange(own, skill, value, rng) {
  let start = own;
  for (const part of [0, 1]) if (skill[part] === RANDOM) start = shuffled(start, part, rng);
  const parts = [0, 1].filter((p) => skill[p] !== RANDOM);
  if (!parts.length) return start;
  if (parts.some((p) => skill[p] === GOOD)) {
    let best = climb(start, parts, value);
    for (let i = 0; i < 2; i++) { const again = climb(parts.reduce((o, p) => shuffled(o, p, rng), start), parts, value); if (again.value > best.value) best = again; }
    return best.own;
  }
  let best = start, top = value(start);
  for (let i = 1; i < Math.max(...parts.map((p) => skill[p])); i++) { const tried = parts.reduce((o, p) => shuffled(o, p, rng), start), v = value(tried); if (v > top) { top = v; best = tried; } }
  return best;
}

// ---------------------------------------------------------------- whole runs

/** One run through the real rules. `skill`: one per part, [heads, tails]. Returns what is worth counting. */
export function run(seed, skill, random = createRng(`bot:${seed}`)) {
  let s = setup({ seed: String(seed) });
  const act = (part, action) => { const seat = part === 0 ? s.heads : 1 - s.heads, next = reduce(s, action, { seat }); if (next === s) throw new Error(`illegal: ${JSON.stringify(action)} in ${s.phase}`); s = next; };
  /** Moves the halves of a part into the wanted order. */
  const order = (part, list) => { for (let a = 0; a < TEAM; a++) { const b = s.own[part].findIndex((h) => h.id === list[a].id); if (b !== a) act(part, { type: 'swap', a, b }); } };
  const both = () => { act(0, { type: 'ready', on: true }); act(1, { type: 'ready', on: true }); };
  const fights = [];
  let steps = [];
  while (!isOver(s)) {
    if (s.phase === 'choose') {
      const value = s.foes.map((foe) => (skill.every((x) => x === RANDOM) ? random.next() : judge(arrange(s.own, skill.map((x) => Math.min(x, 6)), (o) => judge(o, foe), random), foe)));
      const k = value[1] > value[0] ? 1 : 0;
      act(0, { type: 'vote', k }); act(1, { type: 'vote', k });
    } else if (s.phase === 'plan') {
      const want = arrange(s.own, skill, (o) => judge(o, s.foe), random);
      order(0, want[0]); order(1, want[1]);
      steps = [];
      both();
      steps = s.fight.steps;
    } else if (s.phase === 'half') {
      let best = { v: judge(s.own, s.foe, s.fight.now), moves: [null, null] };
      const lists = [0, 1].map((p) => { const all = [null, ...exchanges(s.own[p])]; return skill[p] === GOOD ? all : skill[p] === RANDOM ? [random.pick(all)] : random.shuffle(all).slice(0, 3); });
      for (const h of lists[0]) for (const t of lists[1]) {
        let own = s.own;
        if (h) own = replace(own, 0, swapped(own[0], ...h));
        if (t) own = replace(own, 1, swapped(own[1], ...t));
        const v = judge(own, s.foe, s.fight.now);
        if (v > best.v || (skill.every((x) => x === RANDOM))) best = { v, moves: [h, t] };
      }
      best.moves.forEach((m, p) => { if (m) act(p, { type: 'swap', a: m[0], b: m[1] }); });
      both();
      steps = [...steps, ...s.fight.steps];
    } else if (s.phase === 'reward') {
      fights.push({ stop: s.stop, won: true, steps, team: s.fight.team, foe: s.foe, rounds: s.fight.now.round, hp: s.fight.now.hp });
      for (const part of [0, 1]) shop(part);
      both();
      continue;
    }
    if (s.fight?.now.over && (s.phase === 'plan' || s.phase === 'over')) { const { won } = s.fight.now.over; fights.push({ stop: s.stop, won, why: s.fight.now.over.why, steps, team: s.fight.team, foe: s.foe, rounds: s.fight.now.round, hp: s.fight.now.hp }); steps = []; if (s.phase === 'plan') s = { ...s, fight: { ...s.fight, now: { ...s.fight.now, over: null } } }; }
  }
  return { won: s.won, stop: s.stop, hearts: s.hearts, fights, own: s.own, pools: s.pools, boss: s.boss.boss };

  /** Buys as long as something helps: against the boss, whom everybody knows from the start. */
  function shop(part) {
    for (;;) {
      const can = s.offers[part].map((o, k) => ({ ...o, k })).filter((o) => !o.sold && priceOf(part, o.id) <= s.coins[part]);
      if (!can.length) return;
      if (skill[part] === RANDOM) { act(part, { type: 'buy', k: random.pick(can).k }); continue; }
      const effort = skill.map((x, p) => (p === part ? Math.min(x, 8) : x === RANDOM ? 1 : 8)), value = (own) => { const v = (o) => judge(o, s.boss); return v(arrange(own, effort.map((e) => Math.max(1, e)), v, random)); };
      const worth = can.map((o) => { const mine = s.own[part], at = mine.findIndex((h) => h.id === o.id), next = at < 0 ? [...mine, { id: o.id, lv: 1 }] : mine.map((h, i) => (i === at ? { ...h, lv: h.lv + 1 } : h)); return { k: o.k, v: value(replace(s.own, part, next)) }; });
      act(part, { type: 'buy', k: worth.reduce((a, b) => (b.v > a.v ? b : a)).k });
    }
  }
}

/**
 * What two players would do next who tell each other what they read. For the browser test, which only has what each page shows.
 * @param {object[]} views  what the owner of the heads sees, and what the owner of the tails sees
 * @returns {{ vote?: number, swaps?: number[][][], buy?: number[] }}  swaps and buys by part
 */
export function decide([heads, tails], skill, random) {
  const whole = (a, b) => ({ ...a, abilities: a.abilities.map((x, i) => { const y = b.abilities[i], { does, pierce } = FOE_TAILS[y.tail]; return { on: HEADS[x.head].on, does, pierce, n: y.n, times: y.times }; }) });
  const { own, phase } = heads;
  if (phase === 'choose') {
    const [a, b] = heads.foes.map((f, k) => { const foe = whole(f, tails.foes[k]); return judge(arrange(own, skill, (o) => judge(o, foe), random), foe); });
    return { vote: b > a ? 1 : 0 };
  }
  if (phase === 'plan') {
    const foe = whole(heads.foe, tails.foe), want = arrange(own, skill, (o) => judge(o, foe), random);
    return { swaps: [0, 1].map((p) => { const list = own[p].map((h) => h.id), out = []; for (let a = 0; a < TEAM; a++) { const b = list.indexOf(want[p][a].id); if (b !== a) { out.push([a, b]); [list[a], list[b]] = [list[b], list[a]]; } } return out; }) };
  }
  if (phase === 'half') {
    const foe = whole(heads.foe, tails.foe), from = { ...heads.fight.now, move: null, saved: false };
    let best = { v: judge(own, foe, from), swaps: [[], []] };
    for (const h of [null, ...exchanges(own[0])]) for (const t of [null, ...exchanges(own[1])]) {
      const tried = [h ? swapped(own[0], ...h) : own[0], t ? swapped(own[1], ...t) : own[1]], v = judge(tried, foe, from);
      if (v > best.v) best = { v, swaps: [h ? [h] : [], t ? [t] : []] };
    }
    return { swaps: best.swaps };
  }
  if (phase === 'reward') return { buy: [heads, tails].map((v, p) => { const can = v.offer.map((o, k) => ({ ...o, k })).filter((o) => !o.sold && priceOf(p, o.id) <= v.coins[p]); return can.length ? random.pick(can).k : null; }) };
  return {};
}

// ---------------------------------------------------------------- what a fight looked like

/** The chains of a fight, each as the places of the team that acted, in order. */
export function chainsOf(steps) {
  const out = [];
  for (const e of steps) { if (e.t === 'chain') out.push({ by: e.by, who: [] }); else if (e.t === 'act') out.at(-1).who.push(e.i); }
  return out.filter((c) => c.who.length);
}
/** The longest chain; of several the one that came most often. As the names of its heads. */
export function signature({ steps, team }, name = (u) => u.head) {
  const count = new Map();
  for (const { who } of chainsOf(steps)) { const key = who.map((i) => name(team[i])).join(' > '); count.set(key, (count.get(key) ?? 0) + 1); }
  return [...count].sort((a, b) => b[0].split(' > ').length - a[0].split(' > ').length || b[1] - a[1])[0]?.[0] ?? '-';
}

/** How long the page plays a fight at normal speed, in seconds, both halves together. */
export function secondsOf(steps) {
  const cut = steps.findIndex((e) => e.t === 'round' && e.n === HALF + 1), halves = cut < 0 ? [steps] : [steps.slice(0, cut), steps.slice(cut)];
  return halves.reduce((sum, part) => sum + lengthOf(beatsOf(part)), 0) / 1000;
}

// ---------------------------------------------------------------- jobs, in workers

const JOBS = {
  runs({ from, to, skill, seed, keep }) {
    const out = [];
    for (let i = from; i < to; i++) {
      const r = run(`${seed}:${i}`, skill), last = r.fights.at(-1);
      const lengths = [0, 0, 0, 0, 0], damage = [0, 0, 0, 0, 0];
      for (const f of r.fights) { let k = 0, all = 0; const done = () => { if (k) { lengths[k]++; damage[k] += all; } k = 0; all = 0; }; for (const e of f.steps) { if (e.t === 'chain') done(); else if (e.t === 'act') k = e.k; else if (e.t === 'hit') all += e.n; } done(); }
      out.push({
        won: r.won, stop: r.stop, hearts: r.hearts, pools: r.pools, boss: r.boss, lengths, damage,
        tried: r.fights.map((f) => [f.stop, f.won, f.why ?? '', f.rounds, f.hp, f.steps.filter((e) => ['act', 'foe', 'attack'].includes(e.t)).length, secondsOf(f.steps)]),
        ...(keep && last.won ? { heads: signature(last), pairs: signature(last, (u) => `${u.head}+${u.tail}`), team: last.team.map((u) => `${u.head}+${u.tail}`).sort(), starts: chainsOf(last.steps).reduce((m, c) => { const h = last.team[c.who[0]].head; m[h] = (m[h] ?? 0) + 1; return m; }, {}) } : {}),
      });
    }
    return out;
  },
  /** Halves of a random run at a random stop, and two opponents of that stop. */
  matchups({ from, to, seed }) {
    const out = [];
    for (let i = from; i < to; i++) {
      const rng = createRng(`match:${seed}:${i}`), stop = rng.int(STOPS - 1), { pools } = setup({ seed: `m${seed}:${i}` });
      const own = pools.map((ids) => ids.slice(0, TEAM + Math.min(2, stop)).map((id) => ({ id, lv: rng.int(4) < stop ? 2 : 1 })));
      const foes = candidates(rng, stop), best = foes.map((foe) => climbHard(own, (o) => judge(o, foe), rng));
      const [a, b] = [judge(best[0].own, foes[1]), judge(best[1].own, foes[0])]; // the arrangement for one against the other
      out.push({ stop, own: best.map((x) => x.value), moved: [b, a], same: String(teamOf(best[0].own).map((u) => u.head + u.tail)) === String(teamOf(best[1].own).map((u) => u.head + u.tail)) });
    }
    return out;
  },
};
function climbHard(own, value, rng) {
  let best = climb(own, [0, 1], value);
  for (let i = 0; i < 5; i++) { const again = climb(shuffled(shuffled(own, 0, rng), 1, rng), [0, 1], value); if (again.value > best.value) best = again; }
  return best;
}

if (!isMainThread) {
  parentPort.on('message', ({ job, args }) => parentPort.postMessage(JOBS[job](args)));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

async function main() {
  const flag = (name, otherwise) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? otherwise);
  const what = process.argv.slice(2).filter((a) => !a.startsWith('--')), runs = flag('runs', 1200), seed = flag('seed', 1);
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const workers = Array.from({ length: Math.min(2, flag('workers', 2)) }, () => new Worker(new URL(import.meta.url)));
  const ask = (w, msg) => new Promise((ok, fail) => { w.once('message', (m) => { w.removeListener('error', fail); ok(m); }); w.once('error', fail); w.postMessage(msg); });
  /** Splits n pieces of work among the workers. */
  async function share(job, n, args) {
    const size = Math.max(10, Math.ceil(n / workers.length / 12)), parts = [];
    for (let from = 0; from < n; from += size) parts.push({ from, to: Math.min(n, from + size) });
    const out = [];
    await Promise.all(workers.map(async (w) => { while (parts.length) out.push(...await ask(w, { job, args: { ...args, ...parts.shift() } })); }));
    return out;
  }
  const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)} %`;
  const wants = (name) => !what.length || what.includes(name), started = Date.now();
  const summary = (name, all) => {
    const won = all.filter((r) => r.won).length, boss = all.filter((r) => r.stop === STOPS - 1).length;
    console.log(`${name.padEnd(34)} reach the boss ${pct(boss, all.length).padStart(7)}   win ${pct(won, all.length).padStart(7)}   (${all.length} runs)`);
    return won / all.length;
  };

  if (wants('difficulty') || what.includes('sensible')) {
    console.log('\n== Difficulty');
    for (const [name, skill, n] of [['sensible (best of 10)', [10, 10], runs], ['good (climbs)', [GOOD, GOOD], runs / 3], ['random', [RANDOM, RANDOM], runs]].slice(0, wants('difficulty') ? 3 : 1)) {
      const all = await share('runs', Math.round(n), { skill, seed });
      summary(name, all);
      const by = Array.from({ length: STOPS }, (_, stop) => all.flatMap((r) => r.tried.filter((f) => f[0] === stop)));
      console.log(`   won per attempt, by stop: ${by.map((f) => pct(f.filter((x) => x[1]).length, f.length)).join('  ')}`);
      console.log(`   rounds: ${by.map((f) => (f.reduce((n, x) => n + x[3], 0) / f.length).toFixed(1)).join('  ')}   moves shown: ${by.map((f) => (f.reduce((n, x) => n + x[5], 0) / f.length).toFixed(0)).join('  ')}   lost by time: ${by.map((f) => pct(f.filter((x) => x[2] === 'time').length, f.filter((x) => !x[1]).length)).join('  ')}`);
      const at = (list, q) => list[Math.floor(q * (list.length - 1))]?.toFixed(1), sorted = (list) => list.sort((a, b) => a - b), whole = sorted(all.map((r) => r.tried.reduce((n, x) => n + x[6], 0)));
      console.log(`   playback of a fight in seconds, middle one (and the shortest and longest tenth): ${by.map((f) => { const l = sorted(f.map((x) => x[6])); return `${at(l, 0.5)} (${at(l, 0.1)}-${at(l, 0.9)})`; }).join('  ')}   of a whole run: ${at(whole, 0.5)} (${at(whole, 0.1)}-${at(whole, 0.9)}), in ${(all.reduce((n, r) => n + r.tried.length, 0) / all.length).toFixed(1)} fights`);
      const bosses = {}; for (const r of all) if (r.stop === STOPS - 1) { const b = bosses[r.boss] ??= [0, 0]; b[1]++; b[0] += r.won; }
      console.log(`   bosses: ${Object.entries(bosses).sort().map(([b, [w, n]]) => `${b} ${pct(w, n)}`).join('  ')}`);
    }
  }

  if (wants('chains')) {
    console.log('\n== Does one long chain always win?');
    const skill = flag('tries', GOOD), all = await share('runs', runs, { skill: [skill, skill], seed: `c${seed}`, keep: true }), won = all.filter((r) => r.won);
    summary(skill === GOOD ? 'two good bots' : `two sensible bots (best of ${skill})`, all);
    const top = (key, n = 8) => { const m = new Map(); for (const r of won) m.set(String(r[key]), (m.get(String(r[key])) ?? 0) + 1); return { kinds: m.size, list: [...m].sort((a, b) => b[1] - a[1]).slice(0, n), all: [...m.values()].sort((a, b) => b - a) }; };
    const heads = top('heads'), pairs = top('pairs', 3), teams = top('team', 3), cum = (l, n) => l.slice(0, n).reduce((a, b) => a + b, 0);
    console.log(`   ${won.length} wins with ${teams.kinds} different teams (most common: ${pct(teams.all[0], won.length)}) and ${pairs.kinds} different longest chains of whole animals`);
    console.log(`   longest chains, by their heads: ${heads.kinds} kinds. The most common takes ${pct(heads.all[0], won.length)}, the first five ${pct(cum(heads.all, 5), won.length)}, the first ten ${pct(cum(heads.all, 10), won.length)}`);
    for (const [k, n] of heads.list) console.log(`      ${pct(n, won.length).padStart(7)}  ${k}`);
    const len = (list, key) => { const sum = [0, 0, 0, 0, 0]; for (const r of list) r[key].forEach((n, i) => { sum[i] += n; }); const total = sum.reduce((a, b) => a + b, 0); return sum.slice(1).map((n) => pct(n, total)).join('  '); };
    console.log(`   chains of 1, 2, 3, 4 animals: ${len(won, 'lengths')}   and their share of the damage: ${len(won, 'damage')}`);
    const starts = {}; for (const r of won) for (const [h, n] of Object.entries(r.starts)) starts[h] = (starts[h] ?? 0) + n;
    const total = Object.values(starts).reduce((a, b) => a + b, 0);
    console.log(`   who starts chains in the last fight: ${Object.entries(starts).sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h} ${pct(n, total)}`).join('  ')}`);
    const base = won.length / all.length;
    for (const [part, table] of [[0, HEADS], [1, TAILS]]) {
      const rows = Object.keys(table).map((id) => { const there = all.filter((r) => r.pools[part].includes(id)), w = there.filter((r) => r.won), used = w.filter((r) => r.team.some((p) => p.split('+')[part] === id)).length; return { id, lift: w.length / there.length - base, used: used / w.length }; }).sort((a, b) => b.used - a.used);
      console.log(`   ${part ? 'tails' : 'heads'}, in the winning team when the run has them (and what that does to the chance of winning):`);
      console.log(`      ${rows.map((r) => `${r.id} ${(100 * r.used).toFixed(0)} % (${r.lift >= 0 ? '+' : ''}${(100 * r.lift).toFixed(0)})`).join('   ')}`);
    }
  }

  if (wants('matchups')) {
    console.log('\n== Does another opponent ask for another arrangement?');
    const all = await share('matchups', runs, { seed }), pairs = all.flatMap((m) => [0, 1].map((i) => [m.own[i], m.moved[i]]));
    const worse = pairs.filter(([own, moved]) => moved < own - 1).length, lost = pairs.filter(([own, moved]) => own >= 1000 && moved < 1000).length, winnable = pairs.filter(([own]) => own >= 1000).length;
    console.log(`   ${pct(all.filter((m) => !m.same).length, all.length)} of the best arrangements differ. The best one for the other opponent is worse here in ${pct(worse, pairs.length)}, and loses a fight that could be won in ${pct(lost, winnable)} (${all.length} pairs of opponents)`);
  }

  if (wants('parts')) {
    console.log('\n== Do heads decide as much as tails?');
    const n = runs;
    const a = summary('good heads, random tails', await share('runs', n, { skill: [GOOD, RANDOM], seed: `p${seed}` }));
    const b = summary('random heads, good tails', await share('runs', n, { skill: [RANDOM, GOOD], seed: `p${seed}` }));
    console.log(`   heads : tails = ${(a / Math.max(1e-9, b)).toFixed(2)}`);
  }
  console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s`);
  await Promise.all(workers.map((w) => w.terminate()));
}
