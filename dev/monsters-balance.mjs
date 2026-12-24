// Is every monster worth picking? Two sensible bots play thousands of Monster Match games with random teams.
//   node dev/monsters-balance.mjs [--games=6000] [--health=normal] [--workers=3] [--only=narlet,finlet]
// Run it after adding a monster or changing a number in js/games/monsters/roster.js. Every monster should win 40-60 % of its games
// and the player who starts 46-54 %. `--only` shows how the evolution, the partner and both styles of play do for those monsters.
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { CELLS, COLOURS, GEMS, PAIRS, RAINBOW, W, collapse, decode, isFrozen, matches } from '../js/games/monsters/board.js';
import { kindOf } from '../js/games/monsters/effects.js';
import { EVOLVE_COST, canFire, canGrow, isOver, reduce, setup } from '../js/games/monsters/logic.js';
import { IDS, ROSTER, effectsOf } from '../js/games/monsters/roster.js';

// ---------------------------------------------------------------- the bot

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const costOf = ({ cost }) => cost.any ?? sum(cost);

/** What an effect is worth to whoever moves, in points of damage. Rough, but the same for everybody. */
function worthOf(e, s, first = true) {
  const me = s.players[s.turn], foe = s.players[1 - s.turn], missing = me.max - me.hp;
  const enemyCharge = foe.team.reduce((n, m) => n + sum(m.charge), 0);
  switch (kindOf(e)) {
    case 'hit': return e.hit * (e.times ?? 1) + (first ? me.next + me.rage : 0) + (e.plus ? me.shield : 0) + (e.feast ? (e.feast + 1.5) * enemyCharge : 0) + Math.min(missing, (e.leech ?? 0) * (e.times ?? 1)) * 0.9;
    case 'self': return -0.9 * e.self;
    case 'burn': return 0.95 * e.burn * e.turns;
    case 'heal': return 0.9 * Math.min(e.heal, missing);
    case 'max': return 0.95 * e.max;
    case 'shield': return 0.95 * e.shield;
    case 'payback': return 1.9 * Math.min(e.payback, me.hurt);
    case 'rewind': return 0.9 * Math.max(0, (me.past.at(-1 - e.rewind) ?? me.past[0] ?? 0) - me.hp);
    case 'clear': return { column: 7, bottom: 8, rows: 16, area: 14, random: 1.3 * e.n, colour: 14 }[e.clear];
    case 'paint': return e.paint === '*' ? 14 : 1.6 * e.n;
    case 'freeze': return 0.6 * e.freeze;
    case 'double': return 6;
    case 'steal': return e.steal === 'all' ? 6 * foe.berries : 5 * Math.min(e.steal, foe.berries);
    case 'drain': return 1.7 * Math.min(enemyCharge, e.drain === 'all' ? 99 : e.drain);
    case 'slow': return 7 * e.slow;
    case 'hold': return 9 * e.hold;
    case 'swaps': return 7 * e.swaps;
    case 'haste': return 7 * e.haste;
    case 'again': return 17;
    case 'next': return 0.95 * e.next;
    case 'rage': return 5 * e.rage;
    case 'repeat': return 8 * (e.repeat - 1);
    case 'echo': return s.lastMove ? worth(effectsOf(s.lastMove, s.lastMove.k), s) : 0;
    default: return 0;
  }
}
const worth = (effects, s) => effects.reduce((n, e, i) => n + worthOf(e, s, i === 0), 0);
const damage = (effects, s) => effects.reduce((n, e, i) => n + (e.hit ? (e.hit * (e.times ?? 1)) + (i === 0 ? s.players[s.turn].next + s.players[s.turn].rage : 0) + (e.plus ? s.players[s.turn].shield : 0) : 0), 0);

// ---------------------------------------------------------------- the board as the bot sees it: this swap, and the one after it

const UNKNOWN = 7, MOST = 13; // a gem that has not fallen yet; more than one line and one column never match at once
/** How many gems g would go with one in cell i, itself included. 0: no match. */
function lined(cells, i, g) {
  const fits = (j) => { const c = cells[j] & 7; return c === g || c === RAINBOW; }, row = i - (i % W);
  let n = 1, all = 0;
  for (let j = i - 1; j >= row && fits(j); j--) n++;
  for (let j = i + 1; j < row + W && fits(j); j++) n++;
  if (n > 2) all = n;
  n = 1;
  for (let j = i - W; j >= 0 && fits(j); j -= W) n++;
  for (let j = i + W; j < CELLS && fits(j); j += W) n++;
  return n > 2 ? all + n - (all ? 1 : 0) : all;
}
/** What gem g is worth in cell i. `prices[g][n]`: n of them at once. */
function worthAt(cells, i, g, prices) {
  if (g !== RAINBOW) return prices[g][lined(cells, i, g)];
  let most = 0;
  for (let k = 0; k < RAINBOW; k++) most = Math.max(most, prices[k][lined(cells, i, k)]);
  return most;
}
/** The best swap with `left` of them to go. One that matches nothing is worth what the next one can make of it; after a match new gems fall, and there is `usual`ly something. */
function bestSwap(cells, left, prices, { later, usual, random } = {}) {
  let top = 0, choice = null;
  for (const [a, b] of PAIRS) {
    const p = cells[a], q = cells[b];
    if (p === q || isFrozen(p) || isFrozen(q)) continue;
    cells[a] = q; cells[b] = p;
    let v = worthAt(cells, a, q, prices) + worthAt(cells, b, p, prices);
    if (left > 1) v += v > 0 ? Math.max(0.9 * usual, bestSwap(collapse(cells, matches(cells).flatMap((m) => m.cells), () => UNKNOWN), 1, later).value) : 0.97 * bestSwap(cells, 1, prices).value;
    cells[a] = p; cells[b] = q;
    if (random && v > 0) v += random() * 0.4;
    if (v > top) { top = v; choice = [a, b]; }
  }
  return { value: top, choice };
}

/**
 * One action for whoever's turn it is. `style(id)` says how a monster is played: 'quick' likes to fire at once, 'big' likes to save up.
 * Either gives way when the other move is clearly the better deal right now. `ahead`: how many swaps it plans at once.
 */
export function decide(s, style, random, ahead = 2) {
  if (s.phase === 'pick') { const left = s.offer.filter((id) => !s.players.some((p) => p.team.some((m) => m.id === id))); return { type: 'pick', id: left[Math.floor(random() * left.length)] }; }
  const me = s.players[s.turn], foe = s.players[1 - s.turn];
  const ready = [];
  me.team.forEach((mon, m) => [0, 1].forEach((k) => { if (canFire(s, m, k)) ready.push({ m, k, mon, effects: effectsOf(mon, k) }); }));

  // Enough on the table to finish it?
  const best = me.team.map((_, m) => ready.filter((r) => r.m === m).map((r) => [damage(r.effects, s), r]).sort((a, b) => b[0] - a[0])[0]).filter((x) => x?.[0] > 0);
  if (best.reduce((n, [d]) => n + d, 0) >= foe.hp + foe.shield) return { type: 'fire', m: best[0][1].m, k: best[0][1].k };

  // A move that is due, helpers before attacks. Ice comes last, because it would be in my own way too.
  const due = ready.filter(({ k, mon, effects }) => {
    if (effects[0].freeze === undefined && effects.some((e) => e.freeze) && s.swaps > 0) return false;
    if (effects[0].payback) return me.hurt >= 0.7 * effects[0].payback || k === 1;
    if (effects[0].echo && worth(effects, s) < 12) return false;
    if (k === 1) return true;
    const { moves } = ROSTER[mon.id], deal = (j, e) => worth(e, s) / costOf(moves[j]);
    return deal(0, effects) >= (style(mon.id) === 'quick' ? 0.5 : 1.05) * deal(1, effectsOf(mon, 1));
  }).sort((a, b) => (damage(a.effects, s) > 0) - (damage(b.effects, s) > 0) || b.k - a.k);
  if (due.length) return { type: 'fire', m: due[0].m, k: due[0].k };

  // Evolving, when it does something for me now. Nobody waits for ever.
  if (me.berries >= EVOLVE_COST) {
    const grow = me.team.map((mon, m) => {
      const how = canGrow(s, m);
      if (how === 'evolve') {
        const e = ROSTER[mon.id].evolve, now = worth(e, s) + (e[0].fill ? 1.8 * (sum(ROSTER[mon.id].room) - sum(mon.charge)) : 0);
        return { m, now: now + (me.berries > EVOLVE_COST + 1 ? 12 : 0), least: 15 };
      }
      return { m, now: how === 'eat' ? 9 : 0, least: 9 };
    }).filter((g) => g.now >= g.least).sort((a, b) => b.now - a.now);
    if (grow.length) return { type: 'evolve', m: grow[0].m };
  }

  if (s.swaps > 0) {
    // What one more gem of each colour is worth to a player.
    const price = (p, seat) => p.team.map((mon) => {
      const { moves, room } = ROSTER[mon.id], k = style(mon.id) === 'quick' ? 0 : 1, cost = costOf(moves[k]);
      const each = Math.max(seat === s.turn ? worth(effectsOf(mon, k), s) : 14, 6) / cost;
      return { each: each * (1 + (0.4 * sum(mon.charge)) / sum(room)), left: Object.fromEntries(Object.keys(room).map((g) => [g, room[g] - mon.charge[g]])) };
    });
    const mine = price(me, s.turn), theirs = price(foe, 1 - s.turn);
    const berry = (p) => (p.team.some((m) => !m.evolved) ? 5.5 : 1.6);
    const one = (gem, n) => {
      if (gem === 'B') return Math.min(n, 8 - me.berries) * berry(me) + 0.25 * n * berry(foe);
      let v = 0;
      for (const { each, left } of mine) if (gem in left) v += each * Math.min(n, left[gem]);
      for (const { each, left } of theirs) if (gem in left) v += 0.2 * each * Math.min(n, left[gem]); // gone before they get it
      return v;
    };
    const falls = 1.2 * GEMS.reduce((n, g) => n + one(g, 1), 0) / GEMS.length; // what comes down afterwards matches now and then, too
    const table = (extra) => Array.from({ length: 8 }, (_, g) => Array.from({ length: MOST }, (_, n) => (n < 3 || !GEMS[g] ? 0
      : one(GEMS[g], n) + falls + (n >= 4 ? extra : 0) + (n >= 5 ? 0.9 * Math.min(5, me.max - me.hp) : 0) + (n >= 6 ? 5 : 0))));
    const cells = decode(s.board), later = table(0), usual = bestSwap(cells, 1, later).value;
    const { choice } = bestSwap(cells, Math.min(ahead, s.swaps), s.extra ? later : table(0.9 * usual), { later, usual, random });
    if (choice) return { type: 'swap', a: choice[0], b: choice[1] };
  }
  return { type: 'end' };
}

// ---------------------------------------------------------------- one game

/** Seconds a person takes: looking and deciding, plus what the animations take. A swap that prepares the next one takes the most thought. */
const PACE = { turn: 1.5, swap: 7, plan: 11, fire: 3.6, evolve: 5 };

export function play(seed, { health = 'normal', style, random }) {
  const start = seed % 2;
  const count = { swaps: 0, plans: 0, matches: 0, large: 0, huge: 0 };
  let s = setup({ seed: `balance-${seed}`, options: { health }, startingSeat: start }), seconds = 25, finished = [];
  while (!isOver(s) && s.last.n < 4000) {
    const a = decide(s, (id) => style[id], random), next = reduce(s, a, { seat: s.turn, now: 0 });
    if (next === s) throw new Error(`the bot tried something illegal: ${JSON.stringify(a)}`);
    const plan = a.type === 'swap' && next.last.steps[1]?.t !== 'clear';
    if (a.type !== 'pick') seconds += PACE[plan ? 'plan' : a.type] ?? 0;
    if (a.type === 'swap') { count.swaps++; if (plan) count.plans++; }
    for (const e of next.last.steps) if (e.t === 'clear' && e.by === 'match') { count.matches++; const most = Math.max(...e.groups.map((g) => g[1].length)); if (most > 3) count.large++; if (most > 4) count.huge++; }
    if (a.type === 'evolve') finished.push(s.players[s.turn].team[a.m].id);
    s = next;
  }
  return { winner: s.winner, starter: 1 - start, teams: s.players.map((p) => p.team), turns: s.turns, seconds: seconds + s.turns * PACE.turn, count, evolved: finished, left: s.winner === null ? 0 : s.players[s.winner].hp };
}

// ---------------------------------------------------------------- many games

function batch({ from, to, health, styles, seed }) {
  let x = seed;
  const random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const all = [];
  for (let g = from; g < to; g++) {
    const style = Object.fromEntries(IDS.map((id) => [id, styles[id] ?? (random() < 0.5 ? 'quick' : 'big')]));
    const { teams, ...r } = play(g, { health, style, random });
    all.push({ ...r, teams: teams.map((t) => t.map((m) => ({ id: m.id, evolved: m.evolved, style: style[m.id] }))) });
  }
  return all;
}
if (!isMainThread) parentPort.postMessage(batch(workerData));

const spread = (games, workers, options) => Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok, fail) => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ...options, from: options.start + Math.floor((games * i) / workers), to: options.start + Math.floor((games * (i + 1)) / workers), seed: options.start + i + 1 } });
  w.once('message', ok); w.once('error', fail);
}))).then((parts) => parts.flat());

const percent = (won, of) => (of ? `${((100 * won) / of).toFixed(1).padStart(5)} %` : '      –');
function tally(results, key) {
  const out = {};
  for (const r of results) r.teams.forEach((team, seat) => team.forEach((mon, i) => {
    const k = key(mon, team[1 - i], r);
    if (k === null) return;
    const t = (out[k] ??= { won: 0, of: 0 });
    t.of++;
    if (r.winner === seat) t.won++;
  }));
  return out;
}

export async function measure({ games = 6000, workers = 3, health = 'normal' } = {}) {
  // First every monster is played in both styles, then in the better one, or still in both if they do about equally well.
  const trial = tally(await spread(games, workers, { start: 0, health, styles: {} }), (m) => `${m.id} ${m.style}`);
  const rate = (k) => (trial[k] ? trial[k].won / trial[k].of : 0);
  const styles = Object.fromEntries(IDS.map((id) => { const more = rate(`${id} big`) - rate(`${id} quick`); return [id, Math.abs(more) < 0.04 ? null : more > 0 ? 'big' : 'quick']; }));
  const results = await spread(games, workers, { start: 1e6, health, styles });
  return { results, styles, trial };
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
  const began = Date.now(), only = arg('only', '').split(',').filter(Boolean);
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // whatever else runs on this PC goes first
  const { results, styles, trial } = await measure({ games: Number(arg('games', 6000)), workers: Math.min(3, Number(arg('workers', 3))), health: arg('health', 'normal') });
  const each = tally(results, (m) => m.id), grown = tally(results, (m) => (m.evolved ? m.id : null));
  console.log('monster      wins      played as  (quick / big)          evolves  wins then');
  for (const id of IDS.slice().sort((a, b) => each[b].won / each[b].of - each[a].won / each[a].of)) {
    const t = each[id], both = ['quick', 'big'].map((k) => trial[`${id} ${k}`] ?? { won: 0, of: 0 });
    console.log(`${id.padEnd(11)} ${percent(t.won, t.of)}  ${(styles[id] ?? 'either').padEnd(9)} (${both.map((x) => percent(x.won, x.of)).join(' /')})   ${percent(grown[id]?.of ?? 0, t.of)}  ${percent(grown[id]?.won ?? 0, grown[id]?.of ?? 0)}${t.won / t.of < 0.4 || t.won / t.of > 0.6 ? '   <- outside 40-60 %' : ''}`);
  }
  for (const id of only) {
    const pairs = tally(results, (m, partner) => (m.id === id ? partner.id : null));
    console.log(`\n${id} together with: ${Object.entries(pairs).sort((a, b) => b[1].won / b[1].of - a[1].won / a[1].of).map(([k, t]) => `${k} ${percent(t.won, t.of).trim()}`).join(', ')}`);
  }
  const n = results.length, by = (f) => results.map(f).sort((a, b) => a - b), at = (list, q) => list[Math.floor(q * (n - 1))];
  const turns = by((r) => r.turns), minutes = by((r) => r.seconds / 60);
  console.log(`\nstarting player wins ${percent(results.filter((r) => r.winner === r.starter).length, n).trim()}, unfinished ${results.filter((r) => r.winner === null).length}`);
  console.log(`turns ${at(turns, 0.1)} / ${at(turns, 0.5)} / ${at(turns, 0.9)}, minutes between people about ${[0.1, 0.5, 0.9].map((q) => at(minutes, q).toFixed(1)).join(' / ')} (short, usual, long)`);
  const all = (k) => results.reduce((a, r) => a + r.count[k], 0), share = (a, b) => `${((100 * all(a)) / all(b)).toFixed(0)} %`;
  console.log(`swaps that only prepare the next one ${share('plans', 'swaps')}, matches of four or more ${share('large', 'matches')}, of five or more ${share('huge', 'matches')}`);
  console.log(`${n} games in ${((Date.now() - began) / 1000).toFixed(0)} s. ${COLOURS.length} colours, ${IDS.length} monsters.`);
}
