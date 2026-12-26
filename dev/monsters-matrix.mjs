// Which pairs of monsters are strong in Monster Match, and why? All of them play against all others, equally often and from both sides.
//   node dev/monsters-matrix.mjs --out=<folder> [--size=1] [--workers=3] [--steps=plain,learn,…] [--from=<net.bin of an earlier run>]
// Run it after a change of the rules, each time with a new folder. All of it takes an hour or more on a PC that has nothing else to do, with
// `--size=0.2` about a quarter of that. Every step keeps what it has done in the folder: a run that was stopped goes on where it was, and a
// small one can grow. The end is results.json, which explains its own fields. For the names of the steps see STEPS; `--steps=none` only
// writes that file again. After a new rule the player who looks ahead has to be taught it first, and says so. With `--from` it goes on from
// what it knew about the rules before, instead of learning everything anew.
//
// Five players show whether a result is about the monsters or about whoever plays them:
//   novice  the bot of monsters-balance.mjs, but it thinks of one swap at a time, as long as that matches anything
//   plain   the bot of monsters-balance.mjs
//   ahead   looks ahead, and has learned from many games what a state is worth. See monsters-ahead.mjs
//   saver   thinks like `ahead`, but the way a determined person plays a big plan: makes shields, saves all charge, and attacks only once
//           that ends the game in one turn
//   stacker the same, but it makes its shields as early as it can, until it has 40
// Eight more have only one aim each: what the race of an arena can count (see races.js), attacks, fruit, burst, gems, shield, health or
// large, and rush, which wants berries until one monster has its last form. They think like `ahead` and overrate their aim. With monsters that
// suit it (SUITS) that is a plan, and the step `plans` shows which one is good in which arena. `prizes` plays games on from the first race
// that somebody wins, with its prize and without it.
import { constants, setPriority } from 'node:os';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ARENAS, ARENA_IDS } from '../js/games/monsters/arenas.js';
import { FIRST_STRIKE, HEAD_START, RED_MOON, isOver, legal, reduce, setup } from '../js/games/monsters/logic.js';
import { IDS, ROSTER, effectsOf } from '../js/games/monsters/roster.js';
import { COUNTED, ROWS, WEIGHTS, actionOf, allowed, differs, imagine, judge, learn, newNet, numberOf, practise, see, think, turnsOf } from './monsters-ahead.mjs';
import { decide, measure } from './monsters-balance.mjs';

// ---------------------------------------------------------------- who meets whom

/** Every pair of monsters, and every two pairs without a monster in common. */
const DUOS = IDS.flatMap((a, i) => IDS.slice(i + 1).map((b) => [a, b]));
const MEETINGS = DUOS.flatMap((p, i) => DUOS.slice(i + 1).flatMap((q, j) => (p.some((id) => q.includes(id)) ? [] : [[i, i + 1 + j]])));
const ROUND = 2 * MEETINGS.length; // games in which every meeting takes place twice, once with either side starting
const CHUNK = Math.ceil(ROUND / 180) * 2; // so many of them go into one file, or half of that if somebody has to think
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** All of a list, so many times, in an order in which any part of a round is a fair sample, too. */
function scattered(list, rounds) {
  let step = Math.round(list.length * 0.438);
  while (gcd(step, list.length) > 1) step++;
  return Array.from({ length: Math.round(rounds * list.length) }, (_, n) => list[(n * step + Math.floor(n / list.length) * 7) % list.length]);
}
/** Meetings of these pairs with everybody. */
const against = (duos) => duos.flatMap((p) => DUOS.flatMap((d, q) => (d.some((id) => DUOS[p].includes(id)) ? [] : [[p, q]])));

/** Meetings as games: [number, pair of seat 0, pair of seat 1, who picks first]. Two in a row are the same meeting on the same first board, with the other side starting. */
const inTwos = (meetings) => meetings.flatMap(([p, q], i) => [0, 1].map((first) => [2 * i + first, p, q, first]));
/** Only one game for each, on a board of its own: that is what even numbers do. */
const inOnes = (meetings) => meetings.map(([p, q], i) => [2 * i, p, q, i & 1]);
const seedOf = (tag, n) => `${tag} ${n >> 1}`;

/** The battle between two pairs, picked by the real rules from an offer that has them. */
function battle({ duos, first }, seed, health = 'normal') {
  let s = setup({ seed, options: { health }, startingSeat: first });
  const teams = duos.map((d) => DUOS[d]);
  s.offer = teams.flat();
  while (s.phase === 'pick') s = act(s, { type: 'pick', id: teams[s.turn].find((id) => !s.players[s.turn].team.some((m) => m.id === id)) });
  return s;
}
function act(s, action) {
  const next = reduce(s, action, { seat: s.turn, now: 0 });
  if (next === s) throw new Error(`not allowed: ${JSON.stringify(action)}`);
  return next;
}

/** A small generator for whatever the players do by chance. */
function dice(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- the players

const nets = new Map();
const netOf = (file) => nets.get(file) ?? nets.set(file, new Float32Array(new Uint8Array(readFileSync(file)).buffer)).get(file);
/** The old bot, every monster in one of the styles that suit it. */
const bot = (swaps) => (team, random, { styles }) => {
  const style = Object.fromEntries(team.map((id) => [id, styles[id][Math.floor(random() * styles[id].length)]]));
  const next = (s, n) => { const a = decide(s, (id) => style[id], random, n); return a.type === 'end' && s.swaps > 0 && n < 2 ? next(s, 2) : a; };
  return Object.assign((s) => next(s, swaps), { note: team.map((id) => style[id][0]).join('') });
};
const AIMS = [...COUNTED, 'rush']; // by the number of their style, see RUSH
const thinker = (options) => (team, random, { net }) => { const mind = netOf(net); return (s) => actionOf(think(see(s), mind, random, options)); };
/** name: (team, random, tools) => (state) => action */
const PLAYERS = {
  novice: bot(1), plain: bot(2), ahead: thinker({}), saver: thinker({ style: COUNTED.indexOf('burst') + 1, least: Infinity }), stacker: thinker({ style: COUNTED.indexOf('burst') + 1, least: Infinity, stacks: 40 }),
  ...Object.fromEntries(AIMS.map((aim, i) => [aim, thinker({ style: i + 1 })])),
};

// ---------------------------------------------------------------- playing and keeping games

const MOST = 4000; // actions
const mark = (i) => String.fromCharCode(i < 93 ? 33 + i : 256 + i); // one letter for every action there is
const unmark = (c) => (c < 256 ? c - 33 : c - 256);

/** Plays games of a set and returns them as text: a line with what the letters mean, then one line for each game. */
function playGames(set, list) {
  const actions = [], known = new Map(), lines = [];
  for (const [n, a, b, first] of list) {
    const random = dice(`${set.tag} ${n}`), sides = (n >> 1) % 2 && !set.fixed ? set.sides.slice().reverse() : set.sides;
    const minds = [a, b].map((d, seat) => PLAYERS[sides[seat]](DUOS[d], random, set));
    let s = battle({ duos: [a, b], first }, seedOf(set.tag, n), set.health), moves = '';
    while (!isOver(s) && s.last.n < MOST) {
      const x = minds[s.turn](s), key = JSON.stringify(x);
      if (!known.has(key)) { known.set(key, actions.length); actions.push(x); }
      moves += mark(known.get(key));
      s = act(s, x);
    }
    lines.push([n, a, b, first, ...sides, ...minds.map((f) => f.note || '-'), s.winner ?? '-', s.arena, s.turns, moves].join(' '));
  }
  return `${JSON.stringify({ tag: set.tag, health: set.health, actions })}\n${lines.join('\n')}\n`;
}

/** All games of a file. `moves` stays text until somebody asks for `movesOf`. */
function readGames(file) {
  const [head, ...lines] = readFileSync(file, 'utf8').trimEnd().split('\n'), { tag, health, actions } = JSON.parse(head);
  return lines.map((line) => { const [n, a, b, first, p, q, , , winner, arena, turns, moves] = line.split(' '); return { n: +n, duos: [+a, +b], first: +first, sides: [p, q], winner: winner === '-' ? null : +winner, arena, turns: +turns, moves, tag, health, actions }; });
}
const movesOf = ({ moves, actions }) => Array.from(moves, (c) => actions[unmark(c.charCodeAt(0))]);
const filesOf = (folder) => (existsSync(folder) ? readdirSync(folder).filter((f) => !f.endsWith('.part')).sort().map((f) => join(folder, f)) : []);
/** Every game once: when a run has grown, a file that was not full is there next to the full one. */
const once = (list) => [...new Map(list.map((g) => [g.n, g])).values()];
const gamesOf = (at, set) => once(filesOf(join(at.out, 'games', set)).flatMap(readGames));

/** Sets of games: how often everybody meets everybody, and who plays either side (in every other meeting the other way round). */
const SETS = {
  plain: { rounds: 4, sides: ['plain', 'plain'] },
  novice: { rounds: 1, sides: ['novice', 'novice'] },
  versus: { rounds: 0.5, sides: ['ahead', 'plain'] },
  ahead: { rounds: 2, sides: ['ahead', 'ahead'] },
  saver: { rounds: 1, sides: ['saver', 'ahead'] },
  savers: { rounds: 0.5, sides: ['saver', 'plain'] },
  resolved: { rounds: 2.5, sides: ['saver', 'ahead'], fixed: true }, // the saver is always seat 0, and always has a shield pair
  walled: { rounds: 2.5, sides: ['stacker', 'ahead'], fixed: true }, // the same, with the shield before everything else
  stacked: { rounds: 2.5, sides: ['saver', 'ahead'], fixed: true }, // the saver with the pairs that add damage to many hits
  unaware: { rounds: 2.5, sides: ['saver', 'plain'], fixed: true }, // full shield and many hits against somebody who does not look ahead
  short: { rounds: 0.5, sides: ['plain', 'plain'], health: 'short' },
  long: { rounds: 0.5, sides: ['plain', 'plain'], health: 'long' },
  again: { rounds: 1.25, sides: ['ahead', 'ahead'] }, // the best pairs of ahead and some others once more, in seat 0
  borrowed: { rounds: 2.5, sides: ['plain', 'ahead'], fixed: true }, // the best pairs of plain, always in seat 0
  drafted: { sides: ['ahead', 'ahead'] }, // both have drafted well
  outdrafted: { sides: ['ahead', 'ahead'] }, // seat 0 has drafted well, seat 1 at random
  ...Object.fromEntries(AIMS.map((aim) => [`${aim}Plan`, { rounds: 2, sides: [aim, 'ahead'], fixed: true }])), // seat 0 has one aim and two monsters that suit it
};

// ---------------------------------------------------------------- how a game went: playing it again

/** What every hit of an action is made of, before the red moon doubles it: [{ 'one hit': 18, shield: 40 }, …] */
function recipe(s, action) {
  if (action.type !== 'fire' && action.type !== 'evolve') return [];
  const me = s.players[s.turn], mon = me.team[action.m], bonus = me.next + me.rage, hits = [];
  let fresh = s.fresh;
  const add = (effects, used, repeated) => {
    for (const e of effects) {
      if (e.echo && s.lastMove) add(effectsOf(s.lastMove, s.lastMove.k), s.lastMove.used, true);
      const made = {}, give = (what, n) => { if (n) made[what] = (made[what] ?? 0) + n; };
      if (e.payback) give('paid back', Math.min(e.payback, me.hurt));
      if (e.hit) {
        const grown = (e.grow ?? 0) * used;
        give(repeated ? 'repeated' : action.type === 'evolve' ? 'evolving' : (e.times ?? 1) > 1 ? 'many hits' : 'one hit', e.hit - grown);
        give(repeated ? 'repeated' : 'grown by use', grown);
        if (e.plus) give(repeated ? 'repeated' : 'shield', me.shield);
        if (e.feast) give('charge eaten', e.feast * chargeOf(s.players[1 - s.turn]));
      }
      if (made['paid back'] || e.hit) { give('bonus per hit', bonus); for (let i = 0; i < (e.times ?? 1); i++) { hits.push(fresh ? { ...made, 'first strike': FIRST_STRIKE } : made); fresh = 0; } }
    }
  };
  add(action.type === 'evolve' ? (mon.evolved ? [] : ROSTER[mon.id].evolve) : effectsOf(mon, action.k), mon.used, false);
  return hits;
}
const chargeOf = (p) => p.team.reduce((n, m) => n + Object.values(m.charge).reduce((a, b) => a + b, 0), 0);
const more = (o, k, n) => { o[k] = (o[k] ?? 0) + n; };

/** Seconds a person takes, as in monsters-balance.mjs. */
const PACE = { start: 25, turn: 1.5, swap: 7, plan: 11, fire: 3.6, evolve: 5 };
/** Plays a kept game again by the real rules. Damage is what was really taken off, from the shield or from the health. */
function anatomy(g, net) {
  let s = battle(g, seedOf(g.tag, g.n), g.health), turn = null, end = null;
  const dealt = [0, 1].map(() => ({ moves: {}, parts: {}, blow: 0 })), turns = [], lead = [], chance = [], rewards = { matches: 0, evolutions: 0, berries: 0 }, FOR = { evolve: 'evolutions', redeem: 'berries' }, attacks = { quick: 0, big: 0 };
  let seconds = PACE.start, races = '';
  const open = (seat, hp) => { const foe = s.players[1 - seat]; turns.push(turn = { seat, health: hp[1 - seat], max: foe.max, stored: chargeOf(s.players[seat]), guard: s.players[seat].shield, dealt: 0, attacks: 0 }); };
  const look = () => { const [a, b] = s.players, p = judge(see(s), net); lead.push(a.hp + a.shield - b.hp - b.shield - (s.first === 0 ? HEAD_START : -HEAD_START)); chance.push(s.turn === 0 ? p : 1 - p); };
  open(s.turn, s.players.map((p) => p.hp));
  look();
  for (const action of movesOf(g)) {
    const seat = s.turn, hits = recipe(s, action), moon = s.turns >= RED_MOON ? 2 : 1, health = s.players.map((p) => p.hp), id = action.m === undefined ? '' : s.players[seat].team[action.m].id;
    let hit = 0, blow = 0, passed = false;
    if (action.type === 'fire' && ROSTER[id].moves[action.k].does.some((e) => e.hit || e.payback || e.echo)) attacks[action.k ? 'big' : 'quick']++;
    s = act(s, action);
    seconds += PACE[action.type === 'swap' && s.last.steps[1]?.t !== 'clear' ? 'plan' : action.type] ?? 0;
    for (const [i, e] of s.last.steps.entries()) {
      if (e.t === 'won') races += e.seat;
      if (e.t === 'reward') rewards[FOR[s.last.steps[i - 1]?.t] ?? 'matches']++;
      if (e.t === 'turn') { passed = true; seconds += PACE.turn; if (blow) turn.attacks++; open(e.seat, health); }
      if (e.t === 'heal' || e.t === 'max') health[e.seat] = e.hp;
      if (e.t !== 'hit') continue;
      const took = e.block + health[e.seat] - e.hp, by = e.why === 'move' || e.why === 'arena' ? seat : 1 - e.seat;
      health[e.seat] = e.hp;
      if (e.hp === 0) end = e.why;
      if (e.why === 'self') continue;
      const { moves, parts } = dealt[by];
      if (e.why !== 'move') { more(moves, e.why, took); more(parts, { burn: 'burn', every: 'every turn' }[e.why] ?? 'reward', took); if (e.why !== 'burn') turn.dealt += took; continue; }
      more(moves, `${id} ${action.type === 'evolve' ? 'evolves' : action.k}`, took);
      const made = hits[hit++] ?? {}, all = Object.values(made).reduce((a, b) => a + b, 0) * moon;
      for (const [k, n] of Object.entries(made)) more(parts, k, (took * n * moon) / (all || 1)); // more than was left counts only as far as it was
      turn.dealt += took; blow += took;
      dealt[by].blow = Math.max(dealt[by].blow, blow);
    }
    if (blow && !passed) turn.attacks++;
    if (passed && !isOver(s)) look();
  }
  const w = s.winner;
  if (w === null || w !== g.winner) return null;
  const mine = turns.filter((t) => t.seat === w), last = mine.at(-1);
  /** How often the lead changes. Only a clear one counts. */
  const changes = (list, least) => { let side = 0, n = 0; for (const x of list) if (Math.abs(x) > least) { if (side && Math.sign(x) !== side) n++; side = Math.sign(x); } return n; };
  return {
    n: g.n, arena: g.arena, races, firstRace: races ? +races[0] === w : null, quick: attacks.quick, big: attacks.big, duo: g.duos[w], loser: g.duos[1 - w], player: g.sides[w], turns: s.turns, end, own: turns.at(-1) === last && ['move', 'arena', 'every'].includes(end), // or fire, or the loser's own bomb
    from: last.health / last.max, health: last.health, last: last.dealt, attacks: last.attacks, stored: last.stored, guard: last.guard, share: last.dealt / Object.values(dealt[w].parts).reduce((a, b) => a + b, 0), blow: dealt[w].blow, quiet: mine.filter((t) => !t.dealt).length / mine.length,
    rewards, minutes: +(seconds / 60).toFixed(1), parts: dealt[w].parts, moves: dealt[w].moves, leads: changes(lead, 5), favourites: changes(chance.map((p) => p - 0.5), 0.1), hope: chance.slice(-6).map((p) => +(w === 0 ? p : 1 - p).toFixed(3)),
  };
}

/** Plays a kept game until somebody wins a race, and on from there with the prize and without it, both times with the same luck. Null: nobody ever did. */
function twice(g, net) {
  const on = (s) => { const random = dice(`${g.tag} on ${g.n}`); while (!isOver(s) && s.last.n < MOST) s = act(s, actionOf(think(see(s), net, random))); return s.winner; };
  let s = battle(g, seedOf(g.tag, g.n), g.health);
  for (const action of movesOf(g)) {
    const seat = s.turn, next = act(s, action);
    if (next.last.steps.some((e) => e.t === 'won')) return { n: g.n, arena: g.arena, seat, with: on(next), without: on({ ...act({ ...s, rest: 1 }, action), race: [0, 0] }) }; // while the race rests nobody can win it
    s = next;
  }
  return null;
}

// ---------------------------------------------------------------- three at a time

const write = (file, what) => { writeFileSync(`${file}.part`, what); renameSync(`${file}.part`, file); }; // never half a file
const JOBS = {
  games(set, list, file) { write(file, playGames(set, list)); },
  /** Games of `ahead` against itself, as it imagines them. */
  practise(net, tag, from, to, file) {
    const rows = [];
    for (let g = from; g < to; g++) {
      const random = dice(`${tag} ${g}`), duos = MEETINGS[Math.floor(random() * MEETINGS.length)];
      rows.push(...practise(see(battle({ duos, first: g & 1 }, `${tag} ${g}`)), netOf(net), random));
    }
    const all = new Int16Array(rows.length * ROWS);
    rows.forEach((row, i) => all.set(row, i * ROWS));
    write(file, all);
  },
  /** Learns from kept games (`per` turns of each) and from practice, beginning with a net or from nothing. */
  study(start, played, per, practised, how, file) {
    const random = dice(`study ${practised.length}`), parts = [];
    for (const f of played) {
      const rows = [];
      for (const g of readGames(f)) if (g.winner !== null) { const list = turnsOf(see(battle(g, seedOf(g.tag, g.n), g.health)), movesOf(g).map(numberOf), g.winner); for (const row of list) if (random() < per / list.length) rows.push(row); }
      const all = new Int16Array(rows.length * ROWS);
      rows.forEach((row, i) => all.set(row, i * ROWS));
      parts.push(all);
    }
    for (const f of practised) parts.push(new Int16Array(new Uint8Array(readFileSync(f)).buffer));
    const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0)), net = start ? netOf(start).slice() : newNet(random);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const off = learn(net, all, { ...how, random });
    write(file, Buffer.from(net.buffer));
    return { states: all.length / ROWS, off };
  },
  prizes(from, net, file) { write(file, JSON.stringify(readGames(from).map((g) => twice(g, netOf(net))).filter(Boolean))); },
  replay(from, net, file) { write(file, JSON.stringify(readGames(from).map((g) => anatomy(g, netOf(net))).filter(Boolean))); },
};
if (!isMainThread && workerData?.matrix) parentPort.postMessage({ result: JOBS[workerData.matrix.job](...workerData.matrix.args) });

/** Does all jobs, a few at a time, and says how far it is. Each has a new worker: on a busy PC Windows lets some threads wait for very long, and that is over with the job. */
async function work(what, jobs, workers) {
  const left = jobs.map((_, i) => i), out = [], began = Date.now();
  let done = 0;
  const one = (i) => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { matrix: jobs[i] } });
    w.on('message', (m) => {
      if (!m || !Object.hasOwn(m, 'result')) return; // monsters-balance.mjs says something, too, when a worker loads it
      out[i] = m.result; done++;
      const s = (Date.now() - began) / 1000;
      console.log(`${what}: ${done} of ${jobs.length}${jobs[i].name ? ` (${jobs[i].name})` : ''}, ${s.toFixed(0)} s, about ${((s / done) * (jobs.length - done)).toFixed(0)} s to go`);
      w.terminate();
      ok();
    });
    w.on('error', fail);
  });
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, async () => { for (let i; (i = left.shift()) !== undefined;) await one(i); }));
  return out;
}

/** Reads a file with results, or makes it. */
async function kept(file, make) {
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const made = await make();
  write(file, JSON.stringify(made, null, 1));
  return made;
}
const folderOf = (at, ...names) => { const folder = join(at.out, ...names); mkdirSync(folder, { recursive: true }); return folder; };
const number = (i) => String(i).padStart(4, '0');

/** What is missing of a set, as jobs. */
function missing(name, at, list = PLANNED[name] ? inOnes(scattered(against(PLANNED[name]), SETS[name].rounds * at.size)) : inTwos(scattered(MEETINGS, SETS[name].rounds * at.size))) {
  const set = { tag: name, health: 'normal', styles: at.styles, net: at.net, ...SETS[name] }, folder = folderOf(at, 'games', name), jobs = [], size = set.sides.some((x) => x === 'ahead' || x === 'saver') ? CHUNK / 2 : CHUNK;
  for (let from = 0, i = 0; from < list.length; from += size, i++) {
    const part = list.slice(from, from + size), file = join(folder, `${number(i)}${part.length < size ? `-${part.length}` : ''}.txt`);
    if (!existsSync(file)) jobs.push({ job: 'games', name, args: [set, part, file] });
  }
  return jobs;
}
/** All sets in one queue, so that nobody waits for the end of one. */
const play = (names, at) => work('games', names.flatMap((name) => missing(name, at)), at.workers);

// ---------------------------------------------------------------- the player who looks ahead

/** Does it still know the rules? Random games, action by action. */
function check(count = 40) {
  let actions = 0;
  for (let g = 0; g < count; g++) {
    const random = dice(`check ${g}`), health = ['short', 'normal', 'long'][g % 3];
    let s = battle({ duos: MEETINGS[Math.floor(random() * MEETINGS.length)], first: g % 2 }, `check ${g}`, health);
    const S = see(s), plain = bot(2)([...s.players[0].team, ...s.players[1].team].map((m) => m.id), random, { styles: Object.fromEntries(IDS.map((id) => [id, ['quick', 'big', 'pair']])) }), wild = random();
    while (!isOver(s) && s.last.n < MOST) {
      const list = legal(s), known = allowed(S);
      if (list.length !== known.length || list.some((a, i) => numberOf(a) !== known[i])) return `${g}: other actions are allowed than it thinks`;
      const deeds = list.filter((a) => a.type !== 'swap'), a = random() > wild ? plain(s) : random() < 0.5 ? deeds[Math.floor(random() * deeds.length)] : list[Math.floor(random() * list.length)];
      s = act(s, a);
      imagine(S, numberOf(a));
      actions++;
      const d = differs(S, s);
      if (d) return `${g}: after ${JSON.stringify(a)} number ${d.at} of the state is ${d.real} and not ${d.imagined}`;
    }
  }
  console.log(`the player who looks ahead knows the rules: ${actions} actions in ${count} games, no difference`);
  return null;
}

/** First it learns from the games of `plain`, then from so many games against itself. After that it beats `plain` in 60 to 70 % of games with the same pairs. */
const LESSONS = [6000];
async function school(at) {
  if (existsSync(at.net)) return;
  if (at.from && readFileSync(at.from).length !== 4 * WEIGHTS) throw new Error('the net of --from is of another shape, so everything has to be learned anew');
  const folder = folderOf(at, 'school'), played = filesOf(join(at.out, 'games', 'plain')).slice(0, 360), report = [];
  const net = (i) => join(folder, `net${i}.bin`), lesson = (i) => filesOf(folderOf(at, 'school', `lesson${i}`));
  if (at.from && !existsSync(net(0))) copyFileSync(at.from, net(0));
  if (!existsSync(net(0))) report.push(...await work('learning from the games of plain', [{ job: 'study', args: [null, played, 6, [], { passes: 3, rate: 0.002 }, net(0)] }], 1));
  for (let i = 1; i <= LESSONS.length; i++) {
    if (existsSync(net(i))) continue;
    const count = Math.max(30, Math.round(LESSONS[i - 1] * at.size)), piece = Math.max(10, Math.min(100, Math.ceil(count / 12))), jobs = [];
    for (let from = 0, k = 0; from < count; from += piece, k++) {
      const file = join(folderOf(at, 'school', `lesson${i}`), `${number(k)}.bin`);
      if (!existsSync(file)) jobs.push({ job: 'practise', args: [net(i - 1), `lesson ${i}`, from, Math.min(count, from + piece), file] });
    }
    await work(`practice ${i}`, jobs, at.workers);
    report.push(...await work(`learning from practice ${i}`, [{ job: 'study', args: [net(i - 1), played.filter((_, k) => k % 4 === 0), 8, Array.from({ length: i }, (_, k) => lesson(k + 1)).flat(), { passes: 3, rate: 0.001 }, net(i)] }], 1));
  }
  for (const { states, off } of report) console.log(`learned from ${states} states, off by ${off.map((x) => x.toFixed(4)).join(', ')}`);
  copyFileSync(net(LESSONS.length), at.net);
}

// ---------------------------------------------------------------- numbers out of games

/** 95 % interval of a share (Wilson). */
function interval(won, of) {
  if (!of) return [null, null];
  const z = 1.96, p = won / of, mid = (p + (z * z) / (2 * of)) / (1 + (z * z) / of), half = (z * Math.sqrt((p * (1 - p)) / of + (z * z) / (4 * of * of))) / (1 + (z * z) / of);
  return [mid - half, mid + half];
}
const round = (x, n = 4) => (x === null || x === undefined || Number.isNaN(x) ? null : +x.toFixed(n));
const counted = ({ won, of } = { won: 0, of: 0 }) => { const [low, high] = interval(won, of); return { games: of, wins: won, rate: of ? round(won / of) : null, low: round(low), high: round(high) }; };
/** Wins and games by what `key` makes of either side of every game. Null: that side does not count. */
function tally(list, key) {
  const out = new Map();
  for (const g of list) if (g.winner !== null) for (let seat = 0; seat < 2; seat++) {
    const k = key(g, seat);
    if (k === null) continue;
    const t = out.get(k) ?? out.set(k, { won: 0, of: 0 }).get(k);
    t.of++;
    if (g.winner === seat) t.won++;
  }
  return out;
}

/**
 * What each pair adds beyond its two monsters. Every monster gets the strength that explains its pairs best (least squares, in points of the
 * win rate), and the synergy is what is left. `fair` and `synergyFair` are moved towards the middle by as much as the differences are chance.
 */
function synergies(duos) {
  const rate = duos.map((d) => d.won / d.of), n = IDS.length, all = rate.reduce((a, b) => a + b, 0), of = IDS.map((id) => DUOS.reduce((sum, d, i) => sum + (d.includes(id) ? rate[i] : 0), 0));
  const mean = all / DUOS.length, own = of.map((x) => (n * x - 2 * all) / (n * (n - 2)));
  const extra = DUOS.map(([a, b], i) => rate[i] - mean - own[IDS.indexOf(a)] - own[IDS.indexOf(b)]);
  const chance = duos.map((d, i) => { const q = Math.min(0.98, Math.max(0.02, rate[i])); return (q * (1 - q)) / d.of; }), noise = chance.reduce((a, b) => a + b, 0) / DUOS.length;
  const left = (n - 3) / (n - 1), real = Math.max(1e-9, rate.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (rate.length - 1) - noise), realExtra = Math.max(1e-9, extra.reduce((sum, x) => sum + x * x, 0) / (DUOS.length - n) - noise);
  return {
    monsters: own, mean, spread: Math.sqrt(real), synergySpread: Math.sqrt(realExtra), noise: Math.sqrt(noise),
    duos: rate.map((r, i) => {
      const s = Math.sqrt(chance[i] * left);
      return { fair: round(mean + ((r - mean) * real) / (real + chance[i])), synergy: round(extra[i]), synergyLow: round(extra[i] - 1.96 * s), synergyHigh: round(extra[i] + 1.96 * s), synergyFair: round((extra[i] * realExtra) / (realExtra + chance[i] * left)) };
    }),
  };
}

/**
 * How likely the first picker is to win each meeting. There are far more meetings than any run can play often enough, so this learns from all
 * games at once: the strength of every pair, and how much every monster likes every enemy. Both are held back (`tight`, `tighter`) as far as
 * that foretells other games best.
 */
function foretell(list, { tight = 12, tighter = 25, turns = 25 } = {}) {
  const N = IDS.length, duo = new Float64Array(DUOS.length), like = new Float64Array(N * N), members = DUOS.map((d) => d.map((id) => IDS.indexOf(id))), cells = new Map();
  let first = 0;
  for (const { duos: [a, b], first: f, winner } of list) if (winner !== null) { // seen from the one who picked first
    const [p, q] = f === 0 ? [a, b] : [b, a], key = p * DUOS.length + q, c = cells.get(key) ?? cells.set(key, { p, q, won: 0, of: 0, sum: 0 }).get(key);
    c.of++; if (winner === f) c.won++;
  }
  const all = [...cells.values()], by = DUOS.map(() => []), pairs = Array.from({ length: N * N }, () => []);
  for (const c of all) { by[c.p].push([c, 1]); by[c.q].push([c, -1]); for (const x of members[c.p]) for (const y of members[c.q]) if (x < y) pairs[x * N + y].push([c, 1]); else pairs[y * N + x].push([c, -1]); }
  const step = (of, was, hold) => { let g = -hold * was, h = hold; for (const [c, sign] of of) { const p = 1 / (1 + Math.exp(-c.sum)); g += sign * (c.won - c.of * p); h += c.of * p * (1 - p); } const d = g / h; for (const [c, sign] of of) c.sum += sign * d; return was + d; };
  const every = all.map((c) => [c, 1]);
  for (let t = 0; t < turns; t++) {
    first = step(every, first, 0.01);
    for (let d = 0; d < DUOS.length; d++) duo[d] = step(by[d], duo[d], tight);
    for (let x = 0; x < N; x++) for (let y = x + 1; y < N; y++) like[x * N + y] = step(pairs[x * N + y], like[x * N + y], tighter);
  }
  const chance = new Float64Array(DUOS.length ** 2);
  for (let p = 0; p < DUOS.length; p++) for (let q = 0; q < DUOS.length; q++) { let sum = first + duo[p] - duo[q]; for (const x of members[p]) for (const y of members[q]) sum += x < y ? like[x * N + y] : x > y ? -like[y * N + x] : 0; chance[p * DUOS.length + q] = 1 / (1 + Math.exp(-sum)); }
  return (p, q) => chance[p * DUOS.length + q];
}

// ---------------------------------------------------------------- the draft

const duoOf = (() => { const at = new Map(DUOS.map(([a, b], i) => [`${a} ${b}`, i])); return (a, b) => at.get(IDS.indexOf(a) < IDS.indexOf(b) ? `${a} ${b}` : `${b} ${a}`); })();
/** One takes a monster, the other two, the first the last one, and both know how every meeting goes: `chance(p, q)` is how likely the first picker wins with pair p against q. */
function drafted(offer, chance) {
  const last = (x, y, z) => { let best = { v: -1 }; for (const w of offer) if (w !== x && w !== y && w !== z) { const p = duoOf(x, w), v = chance(p, duoOf(y, z)); if (v > best.v) best = { v, p }; } return best; };
  const middle = (x) => { let best = { v: 2 }; for (const y of offer) for (const z of offer) if (y < z && y !== x && z !== x) { const { v, p } = last(x, y, z); if (v < best.v) best = { v, p, q: duoOf(y, z) }; } return best; };
  let best = { v: -1 };
  for (const x of offer) { const m = middle(x); if (m.v > best.v) best = { ...m, x }; }
  return best;
}
const offers = (count) => Array.from({ length: count }, (_, i) => setup({ seed: `offer ${i}`, options: {} }).offer);

/** Two pairs from every offer, and games between them. */
async function draft(at) {
  const chance = foretell(gamesOf(at, 'ahead')), count = Math.max(2, Math.round(3060 * at.size)), good = [], mixed = [], random = dice('random draft');
  for (const [i, offer] of offers(count).entries()) {
    const { p, q } = drafted(offer, chance), n = 2 * i; // an even number, so every game has its own gems
    good.push(i % 2 ? [n, q, p, 1] : [n, p, q, 0]);
    const x = offer.slice(); for (let k = 0; k < 4; k++) { const j = k + Math.floor(random() * (6 - k)); [x[k], x[j]] = [x[j], x[k]]; }
    mixed.push([n, ...outdrafted(offer, x, chance, i % 2), i % 2]);
  }
  await work('games', [...missing('drafted', at, good), ...missing('outdrafted', at, mixed)], at.workers);
}
/** Seat 0 drafts well and seat 1 at random, in the order of `x`. `first`: who picks first. */
function outdrafted(offer, x, chance, first) {
  const free = (taken) => offer.filter((id) => !taken.includes(id)), wild = (taken, n) => x.concat(offer).filter((id, i, all) => all.indexOf(id) === i && !taken.includes(id)).slice(0, n);
  if (first === 0) { // well, random, random, well: the best that can be expected of the first monster is what it is worth on average
    const all = offer.map((a) => { const rest = free([a]), pairs = rest.flatMap((y, i) => rest.slice(i + 1).map((z) => [y, z])); return { a, v: pairs.reduce((sum, [y, z]) => sum + Math.max(...free([a, y, z]).map((w) => chance(duoOf(a, w), duoOf(y, z)))), 0) }; });
    const { a } = all.sort((p, q) => q.v - p.v)[0], [y, z] = wild([a], 2), w = free([a, y, z]).sort((p, q) => chance(duoOf(a, q), duoOf(y, z)) - chance(duoOf(a, p), duoOf(y, z)))[0];
    return [duoOf(a, w), duoOf(y, z)];
  }
  const [a] = wild([], 1), rest = free([a]), pairs = rest.flatMap((y, i) => rest.slice(i + 1).map((z) => [y, z]));
  const { y, z } = pairs.map(([y, z]) => ({ y, z, v: free([a, y, z]).reduce((sum, w) => sum + chance(duoOf(a, w), duoOf(y, z)), 0) })).sort((p, q) => p.v - q.v)[0];
  return [duoOf(y, z), duoOf(a, wild([a, y, z], 1)[0])];
}

// ---------------------------------------------------------------- kinds of play

const everything = (id) => [...[0, 1].flatMap((k) => [0, 1].flatMap((evolved) => effectsOf({ id, evolved, used: 0 }, k))), ...ROSTER[id].evolve, ...ROSTER[id].every];
/** What a monster can do with either move, in any form, by evolving, or every turn. */
const TRAITS = {
  'attacks with its shield': (e) => e.plus,
  'makes shield': (e) => e.shield,
  'adds damage to every hit': (e) => e.next || e.rage,
  'hits several times': (e) => e.hit && e.times > 1,
  'repeats an attack': (e) => e.echo,
  'more turns or swaps': (e) => e.again || e.haste || e.swaps,
  'takes or stops': (e) => e.drain || e.steal || e.slow || e.hold || e.feast,
};
const traitsOf = Object.fromEntries(IDS.map((id) => [id, Object.keys(TRAITS).filter((t) => everything(id).some(TRAITS[t]))]));
const has = (id, t) => traitsOf[id].includes(t);
const each = ([a, b], one, other) => (has(a, one) && has(b, other)) || (has(b, one) && has(a, other));
/** The kind of a pair is the first one that fits. */
const KINDS = [
  { name: 'shield', rule: 'one attacks with its shield, and the other makes shield', test: (d) => each(d, 'attacks with its shield', 'makes shield') },
  { name: 'half shield', rule: 'one does both by itself, and the other neither', test: (d) => d.some((id) => has(id, 'attacks with its shield') && has(id, 'makes shield')) },
  { name: 'many hits', rule: 'one adds damage to every hit, and the other hits several times', test: (d) => each(d, 'adds damage to every hit', 'hits several times') },
  { name: 'repeat', rule: 'one repeats the last attack (Encore)', test: (d) => d.some((id) => has(id, 'repeats an attack')) },
  { name: 'turns', rule: 'one gives more turns or swaps', test: (d) => d.some((id) => has(id, 'more turns or swaps')) },
  { name: 'deny', rule: 'one takes berries or charge, or slows or stops the enemy', test: (d) => d.some((id) => has(id, 'takes or stops')) },
  { name: 'plain', rule: 'none of these', test: () => true },
];
const kindOf = DUOS.map((d) => KINDS.findIndex((k) => k.test(d)));
const duosOf = (...kinds) => DUOS.flatMap((_, d) => (kinds.includes(KINDS[kindOf[d]].name) ? [d] : [])), SHIELDS = duosOf('shield', 'half shield');
/** Monsters that suit an aim: the six that did best with it in the arena whose race counts it, all pairs tried. */
const SUITS = {
  attacks: ['cinderpaw', 'embercrow', 'kilnling', 'coilbit', 'tockling', 'beatkin'],
  fruit: ['voltray', 'snaplet', 'sporling', 'voidling', 'twigator', 'snipkin'],
  burst: ['beatkin', 'snaplet', 'prismite', 'snipkin', 'twigator', 'fusling'],
  gems: ['voidling', 'nebkit', 'finlet', 'twigator', 'cinderpaw', 'prismite'], // no arena has this race now, so these are the ones whose moves collect gems or use every colour
  shield: ['coilbit', 'voltray', 'prismite', 'tockling', 'twigator', 'fusling'],
  health: ['narlet', 'finlet', 'inkpip', 'tockling', 'voltray', 'kilnling'],
  large: ['nebkit', 'tockling', 'prismite', 'voidling', 'embercrow', 'snipkin'],
  rush: ['voidling', 'nebkit', 'finlet', 'voltray', 'prismite', 'sporling'],
};
/** Sets in which seat 0 only has pairs that its plan is made for. */
const PLANNED = {
  resolved: SHIELDS, walled: SHIELDS, stacked: duosOf('many hits'), unaware: duosOf('shield', 'many hits'),
  ...Object.fromEntries(AIMS.map((aim) => [`${aim}Plan`, DUOS.flatMap((d, i) => (d.every((id) => SUITS[aim].includes(id)) ? [i] : []))])),
};

// ---------------------------------------------------------------- results.json

const nameOf = (id) => ROSTER[id].names[0];
const quantiles = (list, qs = [0.1, 0.5, 0.9]) => { const l = list.slice().sort((a, b) => a - b); return qs.map((q) => round(l[Math.floor(q * (l.length - 1))], 3)); };
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const shares = (o) => { const all = Object.values(o).reduce((a, b) => a + b, 0); return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, round(n / all)])); };
/** How many equally common things there would be to be as varied as this. */
const variety = (o) => { const all = Object.values(o).reduce((a, b) => a + b, 0); return Math.exp(-Object.values(o).reduce((sum, n) => sum + (n ? (n / all) * Math.log(n / all) : 0), 0)); };
const orderly = (list) => { const order = list.map((_, i) => i).sort((a, b) => list[a] - list[b]), out = []; order.forEach((i, r) => { out[i] = r; }); return out; };
const correlation = (x, y) => { const a = mean(x), b = mean(y); let p = 0, q = 0, r = 0; x.forEach((v, i) => { p += (v - a) * (y[i] - b); q += (v - a) ** 2; r += (y[i] - b) ** 2; }); return p / Math.sqrt(q * r); };

/** One player against another, all pairs together. Both games of a meeting have the pairs and the board in common, so the meetings are what is counted. */
function duel(list, player) {
  const by = new Map();
  for (const g of list) if (g.winner !== null) { const m = by.get(g.n >> 1) ?? by.set(g.n >> 1, []).get(g.n >> 1); m.push(g.sides[g.winner] === player ? 1 : 0); }
  const all = [...by.values()].map(mean), p = mean(all), s = Math.sqrt(mean(all.map((x) => (x - p) ** 2)) / all.length), won = [...by.values()].flat();
  return { games: won.length, wins: won.reduce((a, b) => a + b, 0), rate: round(p), low: round(p - 1.96 * s), high: round(p + 1.96 * s) };
}

/** How games went. Damage counts as far as there was health or shield to take. */
function story(list) {
  const parts = {}, moves = {}, own = list.filter((g) => g.own);
  for (const g of list) { for (const [k, n] of Object.entries(g.parts)) more(parts, k, n); for (const [k, n] of Object.entries(g.moves)) more(moves, k, n); }
  const share = (test, of = list) => (of.length ? round(of.filter(test).length / of.length) : null), names = (k) => { const [id, x] = k.split(' '); return !ROSTER[id] ? k : x === 'evolves' ? `${nameOf(id)} evolves` : ROSTER[id].moves[x].name; };
  const topMoves = Object.fromEntries(Object.entries(shares(moves)).slice(0, 15).map(([k, v]) => [names(k), v])), order = Object.values(shares(moves));
  return {
    games: list.length, turns: quantiles(list.map((g) => g.turns)), minutes: quantiles(list.map((g) => g.minutes)), rewardsForMatches: round(mean(list.map((g) => g.rewards.matches)), 2), rewardsForEvolutions: round(mean(list.map((g) => g.rewards.evolutions)), 2), rewardsForBerries: round(mean(list.map((g) => g.rewards.berries)), 2), redMoon: share((g) => g.turns >= RED_MOON),
    endedByOwnAttack: share((g) => g.own), lastTurnDamage: quantiles(own.map((g) => g.last)), lastTurnDamageHistogram: Array.from({ length: 16 }, (_, i) => own.filter((g) => Math.min(15, Math.floor(g.last / 10)) === i).length),
    lastTurnShareOfDamage: round(mean(own.map((g) => g.share))), lastTurnAttacks: round(mean(own.map((g) => g.attacks)), 2), storedBeforeLastTurn: quantiles(own.map((g) => g.stored)), shieldBeforeLastTurn: quantiles(own.map((g) => g.guard)), biggestAttack: quantiles(list.map((g) => g.blow)),
    fromMoreThanHalf: share((g) => g.own && g.from > 0.5), fromMoreThanThreeQuarters: share((g) => g.own && g.from > 0.75), fromMoreThanThird: share((g) => g.own && g.from > 1 / 3),
    turnsWithoutDamage: round(mean(list.map((g) => g.quiet))), damageBy: shares(parts), damageByMove: topMoves, topFiveMoves: round(order.slice(0, 5).reduce((a, b) => a + b, 0)), movesInUse: round(variety(moves), 1),
    mainMoveShare: round(mean(list.map((g) => { const l = Object.values(g.moves); return Math.max(...l) / l.reduce((a, b) => a + b, 0); }))),
    leadChanges: round(mean(list.map((g) => g.leads)), 2), noLeadChange: share((g) => !g.leads), favouriteChanges: round(mean(list.map((g) => g.favourites)), 2), noFavouriteChange: share((g) => !g.favourites),
    winnerWasBehind: Object.fromEntries([[1, 'at the start of the last turn'], [2, 'one turn earlier'], [4, 'three turns earlier'], [6, 'five turns earlier']].map(([i, k]) => [k, share((g) => g.hope.at(-i) < 0.5, list.filter((g) => g.hope.length >= i))])),
  };
}

/** What is where in the file. */
const ABOUT = {
  file: 'Monster Match, every pair of monsters against every other. Rates are shares of games won, from 0 to 1; low and high are the 95 % interval; `fair` is the rate without the luck of the draw (moved towards the middle by as much as the differences are chance). Made by dev/monsters-matrix.mjs.',
  players: 'novice: the bot of monsters-balance.mjs with one swap in mind. plain: that bot. ahead: looks ahead and has learned what states are worth. saver: like ahead, but makes shields, saves charge and attacks only when that ends the game in one turn. stacker: like saver, but makes shields as early as it can, until it has 40.',
  sets: 'The games behind the numbers: who played either side, how many games, and how many of them did not end.',
  pairs: 'All 153. kind: see kinds. by: the results of the pair for each player: against the field, every pair without a common monster equally often, both sides starting equally often. saver plays against ahead. synergy: points of win rate beyond what its two monsters explain, with interval, and synergyFair without the luck of the draw. halves: rate in the first and in the second half of the games of plain, which are independent. draft: how often both of its monsters are on offer, and how often good drafters end up with the pair then (chance: 2 of 15). way: what most damage of its wins came from.',
  retest: 'The ten best and the ten worst pairs by the first half of the games of plain, and how they did in the other half, which had no say in choosing them.',
  again: 'The twelve best and three worst pairs of ahead and all shield pairs once more, against everybody and with new gems: rate is from these games only, before and fairBefore from the games that chose them.',
  borrowed: 'The twelve best pairs of plain in its own hands against everybody as ahead plays them, and next to it how ahead does with these pairs against the same. Where plain does better, ahead does not get everything out of a pair, and the pair is stronger than its results say.',
  resolved: 'The plan of a determined player: the saver with every shield pair and with every pair that adds damage to many hits, against the whole field, which ahead plays. stacker: the same with the shield first. ahead: how ahead itself does with these pairs. against: by kind of the enemy. againstPlain: the same plan against a field that plain plays.',
  monsters: 'rate: all games with it. strength: points of win rate it adds to any partner. best and worst partner by fair. traits: what it can do.',
  kinds: 'rule: the first that fits decides. by: average of its pairs against the field for each player, the average of their synergy, how many of them are above 55 % by fair, and the best three. table: rows and columns in the order of `kinds`, how often the row wins against the column (a kind against itself is 50 % of course).',
  table: 'For each player: see kinds.',
  spread: 'Standard deviations in win rate, without chance: of the pairs, of their synergy, of the strength of single monsters. chance: how far off the rate of a pair is by luck.',
  duels: 'Players against each other with the same pairs on average. byKind: how often the first player wins with a pair of that kind.',
  skill: 'agreement: correlation of the win rates of all pairs between two players; without chance: divided by how well either agrees with itself.',
  withBoth: 'Pairs that win more than 55 % (or less than 45 %) by fair, whether plain or ahead plays them.',
  length: 'Average win rate of each kind of pair for the health a game is set to, and by how many turns it took.',
  draft: 'Offers of six as in the game. Both drafters know how strong each pair is against each other one and choose the best for themselves. taken: share of all drafted pairs that are of this kind; offered: share they would have by chance; field: how they do against everybody by the forecast that the drafters use. plain, ahead: from the games of that player. planned: shield pairs as the saver plays them, all others as ahead does. played: such meetings really played, by ahead. againstRandom: ahead against ahead, when only one side drafts well.',
  games: 'How games go, for each set, for each kind of the winning pair. minutes: estimated, as monsters-balance.mjs does. rewardsForMatches, rewardsForEvolutions, rewardsForBerries: how often the arena gave its reward in a game, both sides together. turns, lastTurnDamage, biggestAttack, storedBeforeLastTurn (charge of the winner), shieldBeforeLastTurn: 10 %, 50 %, 90 % of games. lastTurnShareOfDamage: of all damage the winner dealt. damageBy: where the damage of the winners comes from. leadChanges: by health and shield, more than 5 points, without the extra health of whoever moves second. favouriteChanges: by the chance to win, more than 60 to 40. lastTurnDamageHistogram: steps of 10, the last is 150 and more. movesInUse: how many equally common moves would be as varied. mainMoveShare: how much of the damage of a winner comes from the one move that does most in that game. winnerWasBehind: how often the chance to win was below 50 % then.',
  ways: 'Ways to win among the pairs that win most: what most of their damage comes from.',
  starter: 'How often whoever moves first wins, for each set in which both sides play alike.',
  plans: 'For each aim: the monsters that suit it, and how often a player who has only that aim and two of these monsters wins against ahead with all pairs, over all and by arena.',
  races: 'By arena, from replayed games of ahead against itself: how many races are won in a game, spread (none, 1, 2, 3, 4, more), how often whoever wins the first one wins the game, how many of all attacks are quick moves, games that end in one turn from more than half health, minutes. prize: the same games played on from the first won race with its prize and without it, how often whoever won the race wins then, and what the prize adds (with 95 % margin). Without a prize that is still more than half, because whoever is ahead anyway gets there first.',
  arenas: 'By arena, for the games of plain and of ahead against themselves: games, how often the starter wins, turns (10 %, 50 %, 90 %), kinds: average win rate of each kind there, monsters: of each monster there.',
};

function results(at) {
  const all = Object.fromEntries(Object.keys(SETS).map((name) => [name, gamesOf(at, name)]).filter(([, list]) => list.length)), out = { about: ABOUT, sets: Object.fromEntries(Object.entries(all).map(([k, l]) => [k, { ...SETS[k], games: l.length, unfinished: l.filter((g) => g.winner === null).length }])) };
  const told = Object.fromEntries(Object.keys(SETS).map((name) => [name, once(filesOf(join(at.out, 'replays', name)).flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))))]).filter(([, list]) => list.length));
  const field = {}, extra = {}; // by player: results of every pair, and what the pair adds
  for (const player of ['novice', 'plain', 'ahead', 'saver']) if (all[player]) {
    const t = tally(all[player], (g, seat) => (g.sides[seat] === player ? g.duos[seat] : null));
    field[player] = DUOS.map((_, d) => t.get(d) ?? { won: 0, of: 0 });
    if (field[player].every((d) => d.of)) extra[player] = synergies(field[player]);
  }
  const names = Object.keys(field), plus = (list) => list.reduce((a, x) => ({ won: a.won + (x?.won ?? 0), of: a.of + (x?.of ?? 0) }), { won: 0, of: 0 }), sumOf = (player, ds) => plus(ds.map((d) => field[player][d])), indexes = DUOS.map((_, d) => d);
  const halves = [0, 1].map((h) => tally((all.plain ?? []).filter((g) => Math.floor(g.n / ROUND) % 2 === h), (g, seat) => g.duos[seat]));

  // drafts
  const byDraft = {};
  const list = offers(20000), offered = new Map();
  for (const offer of list) for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const d = duoOf(offer[i], offer[j]); offered.set(d, (offered.get(d) ?? 0) + 1); }
  const shielded = (g, seat) => kindOf[g.duos[seat]] < 2;
  const planned = all.resolved && all.ahead ? [...all.ahead.filter((g) => !shielded(g, 0) && !shielded(g, 1)), ...(all.saver ?? []).filter((g) => [0, 1].every((seat) => shielded(g, seat) === (g.sides[seat] === 'saver'))), ...all.resolved.filter((g) => !shielded(g, 1))] : null;
  for (const [player, games] of [['plain', all.plain], ['ahead', all.ahead], ['planned', planned]]) if (games && (extra[player] || player === 'planned')) {
    const chance = foretell(games), taken = new Map(), first = [], met = DUOS.map(() => []);
    for (const [p, q] of MEETINGS) { met[p].push((chance(p, q) + 1 - chance(q, p)) / 2); met[q].push((chance(q, p) + 1 - chance(p, q)) / 2); }
    for (const offer of list) { const { v, p, q } = drafted(offer, chance); first.push(v); for (const d of [p, q]) taken.set(d, (taken.get(d) ?? 0) + 1); }
    byDraft[player] = { taken, first: mean(first), one: tally(games, (g, seat) => (seat === g.first ? 'first' : 'second')), rate: met.map(mean) };
  }

  const waysOf = (rows) => { const parts = {}; for (const g of rows) for (const [k, n] of Object.entries(g.parts)) more(parts, k, n); return parts; };
  const wayRows = told.ahead ?? told.plain ?? [], wonBy = indexes.map((d) => wayRows.filter((g) => g.duo === d));
  out.pairs = DUOS.map((ids, d) => ({
    ids, names: ids.map(nameOf), kind: KINDS[kindOf[d]].name,
    by: Object.fromEntries(names.map((p) => [p, { ...counted(field[p][d]), ...extra[p]?.duos[d] }])),
    halves: halves.map((h) => { const t = h.get(d); return t ? round(t.won / t.of) : null; }),
    draft: Object.fromEntries(Object.entries(byDraft).map(([p, { taken }]) => [p, { offered: offered.get(d) ?? 0, taken: taken.get(d) ?? 0, rate: round((taken.get(d) ?? 0) / (offered.get(d) || 1)) }])),
    way: wonBy[d].length ? Object.entries(shares(waysOf(wonBy[d]))).slice(0, 3) : null,
  }));
  if (halves.every((h) => h.size === DUOS.length)) {
    const rate = (h, d) => halves[h].get(d).won / halves[h].get(d).of, order = indexes.slice().sort((a, b) => rate(0, b) - rate(0, a)), tell = (ds) => ({ pairs: ds.map((d) => DUOS[d]), firstHalf: round(mean(ds.map((d) => rate(0, d)))), secondHalf: counted(ds.reduce((a, d) => ({ won: a.won + halves[1].get(d).won, of: a.of + halves[1].get(d).of }), { won: 0, of: 0 })) });
    out.retest = { best10: tell(order.slice(0, 10)), worst10: tell(order.slice(-10)) };
  }
  if (all.resolved || all.stacked) {
    const list = [...(all.resolved ?? []), ...(all.stacked ?? [])], games = tally(list, (g, seat) => (seat ? null : g.duos[0])), enemy = tally(list, (g, seat) => (seat ? null : kindOf[g.duos[0]] * 10 + kindOf[g.duos[1]])), [unaware, walled] = [all.unaware, all.walled].map((l) => tally(l ?? [], (g, seat) => (seat ? null : g.duos[0])));
    out.resolved = KINDS.flatMap(({ name }, k) => { const ds = duosOf(name).filter((d) => games.has(d)); return ds.length ? [{ kind: name, saver: counted(plus(ds.map((d) => games.get(d)))), stacker: k < 2 ? counted(plus(ds.map((d) => walled.get(d)))) : null, ahead: field.ahead ? counted(sumOf('ahead', ds)) : null, againstPlain: counted(plus(ds.map((d) => unaware.get(d)))), against: Object.fromEntries(KINDS.map((x, j) => [x.name, counted(enemy.get(k * 10 + j))])), pairs: ds.map((d) => ({ ids: DUOS[d], ...counted(games.get(d)), stacker: walled.has(d) ? counted(walled.get(d)) : null, againstPlain: unaware.has(d) ? counted(unaware.get(d)) : null })) }] : []; });
  }
  if (all.borrowed && field.ahead) {
    const t = tally(all.borrowed, (g, seat) => (seat ? null : g.duos[0])), ds = [...t.keys()];
    out.borrowed = { plain: counted(plus([...t.values()])), ahead: counted(sumOf('ahead', ds)), pairs: ds.map((d) => ({ ids: DUOS[d], kind: KINDS[kindOf[d]].name, plain: counted(t.get(d)), ahead: counted(field.ahead[d]) })).sort((a, b) => b.plain.rate - a.plain.rate) };
  }
  if (all.again && extra.ahead) {
    const t = tally(all.again, (g, seat) => (seat ? null : g.duos[0])), one = (d) => ({ ids: DUOS[d], kind: KINDS[kindOf[d]].name, before: field.ahead[d].won / field.ahead[d].of, fairBefore: extra.ahead.duos[d].fair, ...counted(t.get(d)) });
    out.again = [...t.keys()].map(one).map((x) => ({ ...x, before: round(x.before) })).sort((a, b) => b.rate - a.rate);
  }
  out.monsters = IDS.map((id, m) => {
    const mine = indexes.filter((d) => DUOS[d].includes(id)), partner = (d) => DUOS[d].find((x) => x !== id);
    return { id, name: nameOf(id), evolved: ROSTER[id].names.slice(1), traits: traitsOf[id], by: Object.fromEntries(names.map((p) => { const order = extra[p] ? mine.slice().sort((a, b) => extra[p].duos[b].fair - extra[p].duos[a].fair) : []; return [p, { ...counted(sumOf(p, mine)), strength: round(extra[p]?.monsters[m]), best: order.slice(0, 3).map((d) => [partner(d), extra[p].duos[d].fair]), worst: order.slice(-3).reverse().map((d) => [partner(d), extra[p].duos[d].fair]) }]; })) };
  });
  const tableOf = (games, player) => { const t = tally(games, (g, seat) => (player && g.sides[seat] !== player ? null : kindOf[g.duos[seat]] * 10 + kindOf[g.duos[1 - seat]])); return KINDS.map((_, i) => KINDS.map((__, j) => counted(t.get(i * 10 + j)))); };
  out.kinds = KINDS.map(({ name, rule }, k) => { const ds = indexes.filter((d) => kindOf[d] === k); const fair = (p, d) => extra[p].duos[d].fair; return { name, rule, pairs: ds.length, by: Object.fromEntries(names.map((p) => [p, { ...counted(sumOf(p, ds)), ...(extra[p] && { synergy: round(mean(ds.map((d) => extra[p].duos[d].synergy))), above55: ds.filter((d) => fair(p, d) > 0.55).length, best: ds.slice().sort((a, b) => fair(p, b) - fair(p, a)).slice(0, 3).map((d) => [DUOS[d], fair(p, d)]) }) }])) }; });
  out.table = Object.fromEntries(names.map((p) => [p, tableOf(all[p], p)]));
  out.spread = Object.fromEntries(names.filter((p) => extra[p]).map((p) => [p, { pairs: round(extra[p].spread), synergy: round(extra[p].synergySpread), chance: round(extra[p].noise), monsters: round(Math.sqrt(mean(extra[p].monsters.map((x) => x * x)))) }]));
  out.duels = Object.fromEntries(['versus', 'saver', 'savers'].filter((s) => all[s]).map((s) => { const [a, b] = SETS[s].sides; const t = tally(all[s], (g, seat) => (g.sides[seat] === a ? kindOf[g.duos[seat]] : null)); return [`${a} against ${b}`, { ...duel(all[s], a), byKind: Object.fromEntries(KINDS.map(({ name }, k) => [name, counted(t.get(k))])) }]; }));

  // who agrees with whom
  const same = (x, y) => { const [a, b] = [x, y].map((p) => field[p].map((d) => d.won / d.of)), sure = (p) => extra[p].spread ** 2 / (extra[p].spread ** 2 + extra[p].noise ** 2); return { players: [x, y], agreement: round(correlation(a, b), 3), ranks: round(correlation(orderly(a), orderly(b)), 3), withoutChance: round(Math.min(1, correlation(a, b) / Math.sqrt(sure(x) * sure(y))), 3) }; };
  out.skill = names.flatMap((x, i) => names.slice(i + 1).map((y) => [x, y])).filter(([x, y]) => extra[x] && extra[y]).map(([x, y]) => same(x, y));

  if (extra.plain && extra.ahead) {
    const both = (d) => [extra.plain.duos[d].fair, extra.ahead.duos[d].fair], list = (test, sign) => indexes.filter((d) => both(d).every(test)).sort((a, b) => sign * (both(b)[0] + both(b)[1] - both(a)[0] - both(a)[1])).map((d) => ({ ids: DUOS[d], kind: KINDS[kindOf[d]].name, plain: both(d)[0], ahead: both(d)[1] }));
    out.withBoth = { strong: list((x) => x > 0.55, 1), weak: list((x) => x < 0.45, -1) };
  }

  // short and long games
  const kindRates = (games, player) => { const t = tally(games, (g, seat) => (player && g.sides[seat] !== player ? null : kindOf[g.duos[seat]])); return Object.fromEntries(KINDS.map(({ name }, k) => [name, counted(t.get(k))])); };
  out.length = { byHealth: Object.fromEntries([['short', all.short], ['normal', all.plain], ['long', all.long]].filter(([, l]) => l).map(([k, l]) => [k, kindRates(l)])) };
  for (const p of ['plain', 'ahead']) if (told[p]) {
    const bands = [[0, 10], [11, 14], [15, 19], [20, 29], [30, 999]]; out.length[`byTurns_${p}`] = bands.map(([from, to]) => { const l = told[p].filter((g) => g.turns >= from && g.turns <= to), won = {}, of = {}; for (const g of l) { more(won, KINDS[kindOf[g.duo]].name, 1); more(of, KINDS[kindOf[g.duo]].name, 1); more(of, KINDS[kindOf[g.loser]].name, 1); } return { turns: [from, to], games: l.length, kinds: Object.fromEntries(KINDS.map(({ name }) => [name, counted({ won: won[name] ?? 0, of: of[name] ?? 0 })])) }; });
  }

  // drafts
  out.draft = Object.fromEntries(Object.entries(byDraft).map(([p, { taken, first, one, rate }]) => {
    const total = [...taken.values()].reduce((a, b) => a + b, 0), could = [...offered.values()].reduce((a, b) => a + b, 0), group = (map, k) => indexes.reduce((n, d) => n + (kindOf[d] === k ? map.get(d) ?? 0 : 0), 0);
    const top = indexes.slice().sort((a, b) => (taken.get(b) ?? 0) - (taken.get(a) ?? 0));
    return [p, {
      offers: list.length, firstPickerWinsWhenBothDraftWell: round(first), firstPickerWinsAtRandom: counted(one.get('first')), pairsInUse: round(variety(Object.fromEntries(taken)), 1), everTaken: taken.size,
      kinds: KINDS.map(({ name }, k) => ({ name, offered: round(group(offered, k) / could), taken: round(group(taken, k) / total), field: round(mean(rate.filter((_, d) => kindOf[d] === k))) })),
      monsters: IDS.map((id) => { const n = indexes.reduce((sum, d) => sum + (DUOS[d].includes(id) ? taken.get(d) ?? 0 : 0), 0); return { id, name: nameOf(id), taken: round(n / list.filter((o) => o.includes(id)).length) }; }).sort((a, b) => b.taken - a.taken),
      mostTaken: top.slice(0, 20).map((d) => ({ ids: DUOS[d], kind: KINDS[kindOf[d]].name, share: round(taken.get(d) / total), whenOffered: round(taken.get(d) / offered.get(d)), field: round(rate[d]) })),
      strongButRare: indexes.filter((d) => rate[d] > 0.58).map((d) => ({ ids: DUOS[d], kind: KINDS[kindOf[d]].name, field: round(rate[d]), whenOffered: round((taken.get(d) ?? 0) / offered.get(d)) })).sort((a, b) => a.whenOffered - b.whenOffered).slice(0, 10),
    }];
  }));
  if (all.drafted) out.draft.played = { games: all.drafted.length, firstPicker: counted(tally(all.drafted, (g, seat) => (seat === g.first ? 1 : 0)).get(1)), kinds: kindRates(all.drafted), table: tableOf(all.drafted) };
  if (all.outdrafted) out.draft.againstRandom = counted(tally(all.outdrafted, (g, seat) => seat).get(0));

  // how games go
  const groups = (rows) => ({ all: story(rows), byKindOfWinner: Object.fromEntries(KINDS.map(({ name }, k) => [name, rows.filter((g) => kindOf[g.duo] === k)]).filter(([, l]) => l.length > 20).map(([name, l]) => [name, story(l)])) });
  out.games = Object.fromEntries(Object.entries(told).map(([name, rows]) => [name, groups(SETS[name].sides[0] === 'saver' ? rows.filter((g) => g.player === 'saver') : rows)]));
  const waysFor = (player, count) => {
    const rows = told[player]; if (!rows || !extra[player]) return null;
    const top = indexes.slice().sort((a, b) => extra[player].duos[b].fair - extra[player].duos[a].fair).slice(0, count), each = top.map((d) => { const parts = shares(waysOf(rows.filter((g) => g.duo === d))); return { ids: DUOS[d], kind: KINDS[kindOf[d]].name, fair: extra[player].duos[d].fair, parts: Object.fromEntries(Object.entries(parts).slice(0, 4)) }; });
    const main = {}, kinds = {}, used = {}; for (const e of each) { more(main, Object.keys(e.parts)[0] ?? 'unknown', 1); more(kinds, e.kind, 1); for (const id of e.ids) more(used, id, 1); }
    return { pairs: count, main, kinds, monsters: Object.fromEntries(Object.entries(used).sort((a, b) => b[1] - a[1])), waysInUse: round(variety(main), 2), monstersInUse: round(variety(used), 1), each };
  };
  out.ways = Object.fromEntries(['plain', 'ahead'].map((p) => [p, waysFor(p, 30)]).filter(([, w]) => w));

  // who moves first, and where
  const starter = (games) => counted(tally(games, (g, seat) => (seat === 1 - g.first ? 1 : 0)).get(1)); // the second to pick moves first
  out.starter = Object.fromEntries(['novice', 'plain', 'ahead', 'short', 'long', 'drafted'].filter((x) => all[x]).map((x) => [x, starter(all[x])]));
  out.arenas = Object.fromEntries(['plain', 'ahead'].filter((x) => all[x]).map((x) => [x, Object.fromEntries(ARENA_IDS.map((id) => {
    const l = all[x].filter((g) => g.arena === id), won = tally(l.flatMap((g) => [0, 1].map((k) => ({ ...g, k }))), (g, seat) => DUOS[g.duos[seat]][g.k]);
    return [id, { name: ARENAS[id].name, games: l.length, starter: starter(l), turns: l.length ? quantiles(l.map((g) => g.turns)) : null, kinds: kindRates(l), monsters: Object.fromEntries(IDS.map((m) => [m, counted(won.get(m))])) }];
  }))]));
  const plans = AIMS.filter((aim) => all[`${aim}Plan`]);
  if (plans.length) out.plans = Object.fromEntries(plans.map((aim) => { const l = all[`${aim}Plan`], won = (games) => counted(tally(games, (g, seat) => seat).get(0)); return [aim, { monsters: SUITS[aim], all: won(l), ...Object.fromEntries(ARENA_IDS.map((id) => [id, won(l.filter((g) => g.arena === id))])) }]; }));
  const twices = once(filesOf(join(at.out, 'prizes')).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')))).filter((g) => g.with !== null && g.without !== null);
  if (told.ahead) out.races = Object.fromEntries(['all', ...ARENA_IDS].map((id) => {
    const l = told.ahead.filter((g) => id === 'all' || g.arena === id), won = l.filter((g) => g.races.length), two = twices.filter((g) => id === 'all' || g.arena === id), quick = l.reduce((n, g) => n + g.quick, 0), adds = two.map((g) => (g.with === g.seat) - (g.without === g.seat)), share = (list, test) => counted({ won: list.filter(test).length, of: list.length });
    return [id, {
      games: l.length, racesPerGame: round(mean(l.map((g) => g.races.length)), 2), spread: [0, 1, 2, 3, 4, 5].map((k) => round(share(l, (g) => Math.min(5, g.races.length) === k).rate)), firstRaceWins: share(won, (g) => g.firstRace),
      quickShare: round(quick / (quick + l.reduce((n, g) => n + g.big, 0))), oneTurnFromMoreThanHalf: share(l, (g) => g.own && g.from > 0.5), minutes: l.length ? quantiles(l.map((g) => g.minutes)) : null,
      prize: two.length ? { games: two.length, with: share(two, (g) => g.with === g.seat), without: share(two, (g) => g.without === g.seat), adds: round(mean(adds)), margin: round(1.96 * Math.sqrt(mean(adds.map((x) => (x - mean(adds)) ** 2)) / adds.length)) } : null,
    }];
  }));
  write(join(at.out, 'results.json'), JSON.stringify(out, null, 1));
  return out;
}

/** Plays games of `ahead` on from the first race that somebody wins, with its prize and without it. */
async function prizes(at) {
  const jobs = [], folder = folderOf(at, 'prizes');
  for (const file of filesOf(join(at.out, 'games', 'ahead')).slice(0, Math.max(1, Math.round(24 * at.size)))) { const out = join(folder, `${basename(file, '.txt')}.json`); if (!existsSync(out)) jobs.push({ job: 'prizes', args: [file, at.net, out] }); }
  await work('prizes', jobs, at.workers);
}

/** The short version, to read at once. */
function show(out) {
  const p = (x) => (x === null || x === undefined ? '  -  ' : (100 * x).toFixed(1).padStart(5)), players = Object.keys(out.kinds[0].by);
  console.log(`\nkind        pairs   ${players.map((x) => `${x.padEnd(16)}`).join('')}wins against the field in %, with 95 % interval`);
  for (const k of out.kinds) console.log(`${k.name.padEnd(11)} ${String(k.pairs).padStart(4)}   ${players.map((x) => `${p(k.by[x].rate)} ±${(50 * (k.by[x].high - k.by[x].low)).toFixed(1).padEnd(9)}`).join('')}`);
  for (const [who, d] of Object.entries(out.starter)) console.log(`${who}: whoever moves first wins ${p(d.rate).trim()} % (${p(d.low).trim()} to ${p(d.high).trim()}) of ${d.games} games`);
  for (const [who, d] of Object.entries(out.duels)) console.log(`${who}: ${p(d.rate).trim()} % (${p(d.low).trim()} to ${p(d.high).trim()}) of ${d.games} games`);
  const row = (name, f) => console.log(`${name.padEnd(18)}${['all', ...ARENA_IDS].map((id) => f(id).padStart(12)).join('')}`), with3 = (x) => (x?.games ? `${(100 * x.rate).toFixed(0)} ±${(50 * (x.high - x.low)).toFixed(0)}` : '-');
  if (out.plans) { row('\nplan against ahead', (id) => id); for (const [aim, x] of Object.entries(out.plans)) row(aim, (id) => with3(x[id])); }
  if (out.races) {
    row('\nraces of ahead', (id) => id); row('a game', (id) => String(out.races[id].racesPerGame)); row('first one wins', (id) => with3(out.races[id].firstRaceWins)); row('quick attacks', (id) => `${(100 * out.races[id].quickShare).toFixed(0)} %`); row('one turn from half', (id) => with3(out.races[id].oneTurnFromMoreThanHalf));
    if (out.races.all.prize) row('a prize adds', (id) => { const x = out.races[id].prize; return x ? `${(100 * x.adds).toFixed(0)} ±${(100 * x.margin).toFixed(0)}` : '-'; });
  }
  for (const x of players) { const l = out.pairs.filter((d) => d.by[x].fair).sort((a, b) => b.by[x].fair - a.by[x].fair), named = (part) => part.map((d) => `${d.ids.join('+')} ${Math.round(100 * d.by[x].fair)}`).join(', '); if (l.length) console.log(`${x}: best ${named(l.slice(0, 8))}\n${' '.repeat(x.length)}  worst ${named(l.slice(-4).reverse())}`); }
}

/**
 * Whoever comes out on top of 153 pairs has been lucky, too. So the best and the worst of `ahead` meet everybody again with new gems, and all
 * shield pairs with them. And does `ahead` get as much out of the best pairs of `plain` as `plain` does? That one plays them against `ahead`, too.
 */
async function again(at) {
  const ranked = (set) => { const t = tally(gamesOf(at, set), (g, seat) => g.duos[seat]), { duos } = synergies(DUOS.map((_, d) => t.get(d) ?? { won: 1, of: 2 })); return DUOS.map((_, d) => d).sort((a, b) => duos[b].fair - duos[a].fair); };
  const picked = await kept(join(at.out, 'again.json'), () => { const order = ranked('ahead'); return { again: [...new Set([...order.slice(0, 12), ...order.slice(-3), ...order.filter((d) => kindOf[d] === 0)])], borrowed: ranked('plain').slice(0, 12) }; });
  const games = (set, how) => missing(set, at, how(scattered(against(picked[set]), SETS[set].rounds * at.size)));
  await work('games', [...games('borrowed', inOnes), ...games('again', inTwos)], at.workers);
}

/** Plays some games of every kind of set again, to see how they went. */
async function replay(at) {
  const jobs = [];
  for (const set of ['resolved', 'ahead', 'plain', 'novice', 'drafted', 'saver']) for (const file of filesOf(join(at.out, 'games', set)).slice(0, set === 'plain' || set === 'novice' ? 9 : 18)) { // 1836 games of each are plenty
    const to = join(folderOf(at, 'replays', set), `${basename(file, '.txt')}.json`);
    if (!existsSync(to)) jobs.push({ job: 'replay', name: set, args: [file, at.net, to] });
  }
  await work('replay', jobs, at.workers);
}

/** Sets that only need what is there after `learn`. */
const PLAYED = ['versus', 'resolved', 'walled', 'stacked', 'unaware', 'ahead', 'saver', 'savers', 'novice', 'short', 'long'];
const STEPS = ['plain', 'learn', ...PLAYED, 'plans', 'again', 'draft', 'replay', 'prizes'];
/** Steps without the player who looks ahead. They work while it does not know a new rule yet. */
const SIMPLE = ['plain', 'novice', 'short', 'long', 'none'];

async function main() {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other;
  const out = arg('out'), at = { out, workers: Math.min(3, Number(arg('workers', 3))), size: Number(arg('size', 1)), net: join(out ?? '', 'net.bin'), from: arg('from') };
  const steps = arg('steps', STEPS.join(',')).split(',');
  if (!out) throw new Error('--out=<folder> is missing');
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // whatever else runs on this PC goes first
  mkdirSync(out, { recursive: true });
  at.styles = await kept(join(out, 'styles.json'), async () => (await measure({ games: 3, workers: at.workers })).styles);
  const wrong = check();
  if (wrong) console.log(`the player who looks ahead does not know the rules any more: game ${wrong}`);
  if (wrong && steps.some((x) => !SIMPLE.includes(x))) throw new Error(`teach imagine() in monsters-ahead.mjs what is new. Until then only --steps=${SIMPLE.slice(0, -1)} make sense`);
  if (steps.includes('plain')) await play(['plain'], at);
  if (steps.includes('learn')) await school(at);
  await play(steps.filter((x) => PLAYED.includes(x)), at);
  if (steps.includes('plans')) await play(AIMS.map((aim) => `${aim}Plan`), at);
  if (steps.includes('again')) await again(at);
  if (steps.includes('draft')) await draft(at);
  if (steps.includes('replay')) await replay(at);
  if (steps.includes('prizes')) await prizes(at);
  show(results(at));
  const { user, system } = process.cpuUsage();
  console.log(`${((user + system) / 1e6).toFixed(0)} s of processor time`);
}
if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) await main();
