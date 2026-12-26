// Is Spice Caravan fair, and does more than one plan win? Bots play whole games through the real rules and tell what happened.
//   node dev/caravan-bots.mjs [--seats=4] [--games=200] [--from=0] [--game=short] [--minds=steady,sprinter,collector,builder] [--mix] [--out=file.json]
//                             [--seconds=600] [--traders="+111,11>3,..."] [--orders="1122,..."] [--pay="worth(need) + 2"] [--start="[[3,0,0,0],...]"] [--goals="{ full: 5, short: 3 }"] [--mind='{"count":2}'] [--likes=file.json]
//   node dev/caravan-bots.mjs --read=file.json,file.json     adds up what earlier runs have written
//
// Every bot thinks alike: it looks several of its own turns ahead (which card, how often, what to buy, when to rest, what to deliver) and keeps the
// best ways of going on. They only want different things:
//   steady      no preference: points, and the way there
//   sprinter    many orders quickly, whatever they pay: hardly any cards of its own
//   collector   only orders that pay well
//   builder     a large hand first, orders later
//   coins       the first two orders, for the gold and the silver on them
//   casual      a friend in the evening: looks two turns ahead, and is often wrong about what is best
//   random      anything that is allowed
// --mix: each game draws its minds from the list, so that every plan meets every other one. Without it seat i always gets mind i.
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { constants, setPriority } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '../js/core/rng.js';

const asked = fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? ''); // or is it only here for its advice?
const arg = (name, fallback) => { const x = asked && process.argv.find((a) => a.startsWith(`--${name}=`)); return x ? x.slice(name.length + 3) : fallback; };

// Other numbers can be tried without touching the game: they are changed in the text of its files, before anybody reads them.
const swaps = [
  arg('traders') && [/export const TRADERS = \[[^]*?\];/, `export const TRADERS = ${JSON.stringify(arg('traders').split(','))};`],
  arg('orders') && [/const TAGS = \[[^]*?\];/, `const TAGS = ${JSON.stringify(arg('orders').split(','))};`],
  arg('pay') && [/export const pay = .*?;\r?\n/, `export const pay = (need) => ${arg('pay')};\n`],
  arg('start') && [/export const START = .*?;\r?\n/, `export const START = ${arg('start')};\n`],
  arg('goals') && [/export const GOALS = .*?;/, `export const GOALS = ${arg('goals')};`],
].filter(Boolean);
if (swaps.length) registerHooks({ load(url, context, next) { const got = next(url, context); return /games\/caravan\/(cards|logic)\.js$/.test(url) ? { ...got, source: swaps.reduce((s, [a, b]) => s.replace(a, () => b), String(got.source)) } : got; } });

const { CARDS, ORDERS, WORTH, pieces } = await import('../js/games/caravan/cards.js');
const { ROOM, coinAt, reduce, setup, times, totals, view } = await import('../js/games/caravan/logic.js');

// ---------------------------------------------------------------- spices as one number
// There are 1001 ways to load an animal. What a card makes of each of them is worked out once.

const ALL = [], AT = new Int16Array(11 ** 4).fill(-1), key4 = (a, b, c, d) => ((a * 11 + b) * 11 + c) * 11 + d;
for (let a = 0; a <= ROOM; a++) for (let b = 0; a + b <= ROOM; b++) for (let c = 0; a + b + c <= ROOM; c++) for (let d = 0; a + b + c + d <= ROOM; d++) { AT[key4(a, b, c, d)] = ALL.length; ALL.push([a, b, c, d]); }
const VALUE = Int16Array.from(ALL, (s) => s[0] + 2 * s[1] + 3 * s[2] + 4 * s[3]), COUNT = Int8Array.from(ALL, (s) => s[0] + s[1] + s[2] + s[3]), RICH = Int8Array.from(ALL, (s) => s[1] + s[2] + s[3]);
const at = (s) => AT[key4(s[0], s[1], s[2], s[3])];

/** What does not fit stays behind, the cheapest first. */
export function cheapest(spices, many = spices.reduce((a, b) => a + b, 0) - ROOM) {
  const drop = [0, 0, 0, 0];
  for (let k = 0; k < 4 && many > 0; k++) { drop[k] = Math.min(spices[k], many); many -= drop[k]; }
  return drop;
}
const fit = (s) => { const drop = cheapest(s); return at(s.map((n, k) => n - drop[k])); };
/** Spices after a purchase, with what lay on the card. */
const bagged = (idx, g) => { const s = ALL[idx]; return COUNT[idx] + g[0] + g[1] + g[2] + g[3] <= ROOM ? AT[key4(s[0] + g[0], s[1] + g[1], s[2] + g[2], s[3] + g[3])] : fit(s.map((n, k) => n + g[k])); };

/** All ways to use a card with these spices: { action, to }. */
function uses(id, spices) {
  const card = CARDS[id], out = [], add = (now, how) => { const drop = cheapest(now), to = at(now.map((n, k) => n - drop[k])); if (!out.some((o) => o.to === to)) out.push({ to, action: { type: 'play', card: id, ...how, drop } }); };
  if (card.kind === 'take') add(spices.map((n, k) => n + card.get[k]), {});
  if (card.kind === 'trade') for (let t = times(spices, card); t > 0; t--) add(spices.map((n, k) => n + t * (card.get[k] - card.give[k])), { times: t });
  if (card.kind === 'raise') {
    const climb = (now, ups) => {
      const can = [0, 1, 2].filter((k) => now[k]);
      if (ups.length && (ups.length === card.steps || !can.length)) return add(now, { ups });
      for (const k of can) climb(now.map((n, i) => n - (i === k ? 1 : 0) + (i === k + 1 ? 1 : 0)), [...ups, k]);
    };
    climb(spices, []);
  }
  return out;
}
const tables = {}, needs = {};
const table = (id) => (tables[id] ??= ALL.map((s) => Int16Array.from(uses(id, s), (u) => u.to)));
/** What is left after an order, or -1. */
const after = (id) => (needs[id] ??= Int16Array.from(ALL, (s) => { const left = s.map((n, k) => n - ORDERS[id].need[k]); return left.some((n) => n < 0) ? -1 : at(left); }));
/** Paying n spices with the cheapest ones. */
const PAID = Array.from({ length: 6 }, (_, n) => Int16Array.from(ALL, (s, i) => { if (COUNT[i] < n) return -1; const gone = cheapest(s, n); return at(s.map((v, k) => v - gone[k])); }));

// ---------------------------------------------------------------- the ways of going on, in plain arrays: a game takes millions of them

const MANY = 1 << 15, HASH = 1 << 16, FIELDS = ['idx', 'used', 'got', 'done', 'points', 'score', 'first'];
const layerOf = () => ({ n: 0, stamp: 1, idx: new Int16Array(MANY), used: new Int32Array(MANY), got: new Uint8Array(MANY), done: new Uint8Array(MANY), points: new Float64Array(MANY), score: new Float64Array(MANY), first: new Int16Array(MANY), at: new Int32Array(HASH), when: new Int32Array(HASH) });
const LAYERS = [layerOf(), layerOf()], ORDER = new Float64Array(MANY);
const bits = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
const clear = (l) => { l.n = 0; l.stamp++; return l; };

/** Adds a way, unless an equal one is there that has brought more. */
function push(l, idx, used, got, done, points, first, noise) {
  let h = (Math.imul(idx + 1, 0x9e3779b1) ^ Math.imul(used + 7, 0x85ebca6b) ^ Math.imul(((got << 5) | done) + 3, 0xc2b2ae35)) >>> 16;
  while (l.when[h] === l.stamp) {
    const i = l.at[h];
    if (l.idx[i] === idx && l.used[i] === used && l.got[i] === got && l.done[i] === done) { if (points + noise[first] > l.points[i] + noise[l.first[i]]) { l.points[i] = points; l.first[i] = first; } return; }
    h = (h + 1) & (HASH - 1);
  }
  if (l.n >= MANY) return;
  const i = l.n++;
  l.when[h] = l.stamp; l.at[h] = i;
  l.idx[i] = idx; l.used[i] = used; l.got[i] = got; l.done[i] = done; l.points[i] = points; l.first[i] = first;
}

/** Keeps the best few. */
function shrink(l, width) {
  if (l.n <= width) return;
  for (let i = 0; i < l.n; i++) ORDER[i] = Math.round((2000 - l.score[i]) * 1000) * MANY + i;
  const rows = Array.from(ORDER.subarray(0, l.n).sort().subarray(0, width), (x) => x % MANY).sort((a, b) => a - b);
  rows.forEach((from, to) => { for (const f of FIELDS) l[f][to] = l[f][from]; });
  l.n = width;
}

// ---------------------------------------------------------------- thinking

/**
 * What somebody wants. `depth`: how many of their own turns they look ahead, `width`: how many ways they keep in mind.
 * `spice`: points for each worth of spices carried, `tired`: what a card costs that has to be rested, `card`: what one more card is worth for later,
 * `most`: more cards than that they never buy, `early`: so many they want at the start, `count`: extra points for each order whatever it pays,
 * `coin`: how much a coin counts, `least`: orders below this are left alone, `hope`: how sure they are that something will still lie there a turn later,
 * `blur`: how wrong they are about how good a position is.
 */
const BASE = { depth: 8, width: 60, spice: 0.72, tired: 0.12, card: 1.5, count: 0, coin: 1, least: 0, hope: 0.95, blur: 0, taste: 1, most: 12, early: 0 };
/** What a card is worth for the rest of the game, in points next to an average one. Found by a regression over games of these bots: what they had at the end
 *  against the cards they had bought at the start. Needs to be learned again when the cards change; other numbers can be read from a file with --likes. */
const LIKES = arg('likes') ? JSON.parse(readFileSync(arg('likes'), 'utf8')) : {
  '2>4': 3.23, '4>222': 2.33, '11>22': 1.94, '3>14': 1.92, '+1111': 1.32, '44>2333': 1.26, '4>33': 1.16, '4>1122': 0.93, '14>223': 0.74, '^4': 0.6, '33>144': 0.57, '22>133': 0.56, '4>23': 0.46, '+23': 0.16,
  '1111>233': 0.13, '222>144': 0.12, '13>24': -0.03, '23>44': -0.06, '333>1444': -0.07, '111>33': -0.08, '+14': -0.1, '2>3': -0.13, '3>22': -0.23, '222>1333': -0.27, '+111': -0.34, '+112': -0.42, '13>222': -0.42, '122>333': -0.52,
  '3>1111': -0.55, '11111>333': -0.64, '11>4': -0.71, '22>33': -0.79, '2>111': -0.82, '+22': -0.83, '2222>3333': -0.84, '33>2222': -0.86, '1111>44': -0.95, '+13': -1.19, '112>34': -1.25, '^3': -1.29, '111>24': -1.29, '+4': -2.37,
};
export const MINDS = {
  steady: {},
  sprinter: { count: 3, card: 0.5, most: 5 },
  collector: { least: 12, count: -2 },
  builder: { card: 2.5, early: 7 },
  coins: { coin: 2.2 },
  casual: { depth: 2, blur: 2.5 },
  random: { random: true },
};
const EXTRA = JSON.parse(arg('mind', '{}'));
const mindOf = (mind) => (typeof mind === 'string' ? { ...BASE, ...MINDS[mind.split(':')[0]], ...EXTRA, ...EXTRA[mind] } : { ...BASE, ...mind });

/** How many turns are left, by whoever is closest to their last order. */
function turnsLeft(v) {
  if (v.finale !== null) return 1;
  return Math.min(...v.players.map((p) => (v.goal - p.done.length - 1) * 3.6 + (v.orders.some((id) => after(id)[at(p.spices)] >= 0) ? 1 : 3.4 - Math.min(1.4, VALUE[at(p.spices)] / 15))));
}

/** Every action that is allowed, except that spices are paid and left behind cheapest first. */
export function options(v, seat) {
  const me = v.players[seat], from = at(me.spices), out = [];
  me.cards.forEach((c, i) => { if (!c.used) for (const u of uses(c.id, me.spices)) out.push({ ...u, card: i }); });
  v.row.forEach((c, slot) => {
    if (PAID[slot][from] < 0) return;
    const gone = cheapest(me.spices, slot), pay = gone.flatMap((n, k) => Array(n).fill(k)), now = me.spices.map((n, k) => n - gone[k] + c.on[k]);
    out.push({ slot, to: fit(now), action: { type: 'buy', slot, pay, drop: cheapest(now) } });
  });
  v.orders.forEach((id, order) => { if (after(id)[from] >= 0) out.push({ order, to: after(id)[from], action: { type: 'deliver', slot: order } }); });
  if (me.cards.some((c) => c.used)) out.push({ rest: true, to: from, action: { type: 'rest' } });
  return out;
}

export function think(v, seat, mind, rng) {
  const m = mindOf(mind), me = v.players[seat], roots = options(v, seat), act = (o) => ({ ...o.action, n: v.last.n });
  if (m.random) return act(rng.pick(roots));
  if (roots.length === 1) return act(roots[0]);
  const left = turnsLeft(v), depth = Math.min(m.depth, Math.max(3, Math.round(left) + 1)), hand = me.cards.length, bought = hand - 2, full = (1 << hand) - 1, goal = v.goal - me.done.length;
  const cards = [...me.cards.map((c) => table(c.id)), ...v.row.map((c) => table(c.id))], gifts = v.row.map((c) => c.on), orders = v.orders.map((id) => ({ left: after(id), points: ORDERS[id].points }));
  const rivals = v.players.filter((_, s) => s !== seat), threatened = v.orders.map((id) => rivals.some((r) => after(id)[at(r.spices)] >= 0));
  const past = totals(me), had = past.orders + past.coins, best = Math.max(...rivals.map((r) => totals(r).sum));
  const later = Math.max(0, left - depth) / 10; // the part of the game this plan does not see
  const liked = v.row.map((c) => LIKES[c.id] ?? 0);
  const worthCard = (n, slot) => (bought + n > m.most ? -6 : (m.card + liked[slot] * m.taste) * (later + 0.15) + (bought + n <= m.early && left > 8 ? 2.5 : 0));
  const noise = Float64Array.from(roots, () => (m.blur ? (rng.next() + rng.next() - 1) * m.blur : 0));
  const coin = (done, slot) => { let before = 0; for (let i = 0; i < slot; i++) if (done & (1 << i)) before++; return coinAt([Math.max(0, v.coins[0] - bits(done)), v.coins[1]], slot - before) * m.coin; };
  const pays = (slot, done, t) => { const p = orders[slot].points; return p < m.least && left > 4 ? -20 : (p + coin(done, slot) + m.count) * (t ? m.hope ** t * (threatened[slot] ? 0.5 : 1) : 1); };
  const rate = (idx, used) => m.spice * VALUE[idx] - m.tired * bits(used);

  // The best way that ends the game: the last order is delivered. Is that good for me?
  const patience = Math.max(-12, 12 - Math.max(0, v.last.n / v.players.length - 38)); // nobody waits for ever, even if it means to lose
  let winScore = -Infinity, winFirst = -1;
  const over = (idx, points, first) => {
    const lead = had + points + RICH[idx] - best - 2, score = points + RICH[idx] + (lead > 0 ? 12 : -patience) + Math.max(-6, Math.min(6, lead)) + noise[first];
    if (score > winScore) { winScore = score; winFirst = first; }
  };

  // Every layer is one more turn. A way of going on: spices, used cards, traders taken, orders delivered, points so far, and the first step.
  let now = clear(LAYERS[0]), next = LAYERS[1];
  const used0 = me.cards.reduce((u, c, i) => (c.used ? u | (1 << i) : u), 0);
  roots.forEach((o, first) => {
    const used = o.rest ? 0 : o.card !== undefined ? used0 | (1 << o.card) : used0, points = o.slot !== undefined ? worthCard(1, o.slot) : o.order !== undefined ? pays(o.order, 0, 0) : 0;
    if ((o.order !== undefined && goal <= 1) || v.finale !== null) return over(o.to, points, first);
    push(now, o.to, used, o.slot !== undefined ? 1 << o.slot : 0, o.order !== undefined ? 1 << o.order : 0, points, first, noise);
  });
  for (let t = 1; t < depth && now.n; t++) {
    clear(next);
    for (let i = 0; i < now.n; i++) {
      const idx = now.idx[i], used = now.used[i], got = now.got[i], done = now.done[i], points = now.points[i], first = now.first[i];
      for (let c = 0, free = (full | (got << hand)) & ~used; free; c++, free >>= 1) if (free & 1) { const to = cards[c][idx]; for (let k = 0; k < to.length; k++) push(next, to[k], used | (1 << c), got, done, points, first, noise); }
      if (used) push(next, idx, 0, got, done, points, first, noise);
      for (let o = 0; o < orders.length; o++) {
        if (done & (1 << o)) continue;
        const to = orders[o].left[idx];
        if (to < 0) continue;
        const p = points + pays(o, done, t);
        if (bits(done) + 1 >= goal) over(to, p, first); else push(next, to, used, got, done | (1 << o), p, first, noise);
      }
      if (t < 3) for (let j = 0, price = 0; j < gifts.length; j++) {
        if (got & (1 << j)) continue;
        const paid = PAID[price++][idx];
        if (paid < 0) break;
        push(next, bagged(paid, gifts[j]), used, got | (1 << j), done, points + worthCard(bits(got) + 1, j) * m.hope ** t, first, noise);
      }
    }
    for (let i = 0; i < next.n; i++) next.score[i] = next.points[i] + rate(next.idx[i], next.used[i]) + noise[next.first[i]];
    shrink(next, m.width);
    [now, next] = [next, now];
  }
  const last = left <= depth + 0.5; // the plan reaches the end of the game: only what counts there is worth something
  let score = winScore, chosen = winFirst;
  for (let i = 0; i < now.n; i++) {
    const r = rate(now.idx[i], now.used[i]), x = now.points[i] + (last ? 0.4 * RICH[now.idx[i]] + 0.6 * r : r) + noise[now.first[i]];
    if (x > score) { score = x; chosen = now.first[i]; }
  }
  if (chosen < 0) throw new Error(`no idea: ${roots.length} ways, ${hand} cards, ${now.n} left`);
  return act(roots[chosen]);
}

// ---------------------------------------------------------------- by hand

/** What has to be pressed for a move, by the names of the buttons, and never one press more. A finger presses twice before something that cannot be taken back. */
export function presses(v, seat, a, finger = false) {
  const me = v.players[seat], card = `card-${me.cards.findIndex((c) => c.id === a.card)}`, leave = a.drop && pieces(a.drop) ? ['go'] : [], twice = (id) => (finger ? [id, id] : [id]);
  if (a.type === 'rest') return ['go'];
  if (a.type === 'deliver') return twice(`order-${a.slot}`);
  if (a.type === 'buy') return [...twice(`trader-${a.slot}`), ...leave];
  const { kind, steps } = CARDS[a.card];
  if (kind === 'take') return [card, ...leave];
  if (kind === 'trade') return [card, ...Array(a.times - 1).fill(v.last.n % 2 ? card : 'more'), ...(a.times < times(me.spices, CARDS[a.card]) ? ['go'] : []), ...leave];
  const after = a.ups.reduce((s, k) => { const t = [...s]; t[k]--; t[k + 1]++; return t; }, me.spices);
  return [card, ...a.ups.map((k) => `pick-${k}`), ...(a.ups.length < steps && pieces(after) > after[3] ? ['go'] : [])];
}

// ---------------------------------------------------------------- whole games

export function playGame({ seed, minds, game = 'full', startingSeat = 0, each = null, cap = 600 }) {
  const rng = createRng(`minds:${seed}`), seats = minds.length;
  let s = setup({ seed, options: { game }, startingSeat, seats }), turns = 0;
  while (!s.over && turns < cap) {
    const seat = s.turn, action = think(view(s, seat), seat, minds[seat], rng), next = reduce(s, action, { seat, now: 0 });
    if (next === s) throw new Error(`refused: ${JSON.stringify(action)} at ${turns} of ${seed}`);
    each?.(s, action, next, seat);
    s = next;
    turns++;
  }
  return { state: s, turns };
}

// ---------------------------------------------------------------- what came of it

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN);
const pct = (x) => `${(100 * x).toFixed(1)} %`.padStart(7);

if (asked && arg('read')) report(arg('read').split(',').flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))));
else if (asked) {
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* then as it is */ }
  const seats = +arg('seats', 4), names = arg('minds', 'steady').split(','), mix = process.argv.includes('--mix'), games = [];
  const started = Date.now(), from = +arg('from', 0), many = +arg('games', 200), limit = started + 1000 * +arg('seconds', 1e9);
  for (let g = from; g < from + many && Date.now() < limit; g++) {
    const rng = createRng(`draw:${g}`), pool = rng.shuffle(names), minds = Array.from({ length: seats }, (_, i) => (mix ? pool[i % pool.length] : names[i % names.length]));
    const buys = [], idle = {}, plays = {}, tags = [], birth = new Map(), startingSeat = g % seats;
    let count = 0;
    const each = (s, a, next, seat) => {
      count++;
      if (a.type === 'buy') { const c = s.row[a.slot]; buys.push({ id: c.id, slot: a.slot, on: c.on.reduce((x, n, k) => x + n * WORTH[k], 0), seat, turn: Math.floor(count / seats) }); }
      if (a.type === 'play') plays[`${seat}:${a.card}`] = (plays[`${seat}:${a.card}`] ?? 0) + (a.times ?? 1);
      if (a.type === 'deliver') tags.push({ id: s.orders[a.slot], slot: a.slot, seat, turn: Math.floor(count / seats), age: count - (birth.get(s.orders[a.slot]) ?? 0) });
      for (const id of next.orders) if (!birth.has(id)) birth.set(id, count);
      for (const c of next.row) idle[c.id] = (idle[c.id] ?? 0) + 1;
    };
    const { state, turns } = playGame({ seed: `${g}`, minds, game: arg('game', 'full'), startingSeat, each });
    if (!state.over) { console.log(`no end after ${turns} turns: game ${g}`); continue; }
    games.push({ g, minds, first: startingSeat, turns, winner: state.over.winner, scores: state.over.scores, done: state.players.map((p) => p.done.length), hands: state.players.map((p) => p.cards.length), coins: state.players.map((p) => p.done.reduce((a, o) => a + o.coin, 0)), finale: state.finale, buys, idle, plays, tags, row: state.row.map((c) => c.id), orders: state.orders });
  }
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(games));
  report(games, (Date.now() - started) / 1000);
}

function report(games, seconds) {
  const seats = games[0].minds.length, all = games.flatMap((g) => g.minds.map((mind, seat) => ({ mind, seat, place: (seat - g.first + seats) % seats, won: g.winner === seat, score: g.scores[seat], done: g.done[seat], hand: g.hands[seat], coins: g.coins[seat], ended: g.finale === seat, g })));
  console.log(`${games.length} games, ${seats} seats${seconds ? `, ${(seconds / games.length).toFixed(2)} s each` : ''}`);
  const rounds = games.map((g) => g.turns / seats).sort((a, b) => a - b);
  console.log(`turns each: ${mean(rounds).toFixed(1)} on average, ${rounds[Math.floor(rounds.length * 0.1)].toFixed(0)} to ${rounds[Math.floor(rounds.length * 0.9)].toFixed(0)} in most games`);
  console.log(`winner ${mean(games.map((g) => g.scores[g.winner].sum)).toFixed(1)} points, everybody ${mean(all.map((a) => a.score.sum)).toFixed(1)}, second behind by ${mean(games.map((g) => { const x = g.scores.map((s) => s.sum).sort((a, b) => b - a); return x[0] - x[1]; })).toFixed(1)}; whoever ends it wins ${pct(mean(games.map((g) => (g.finale === g.winner ? 1 : 0))))}`);
  console.log(`by place in turn order: ${Array.from({ length: seats }, (_, p) => pct(mean(all.filter((a) => a.place === p).map((a) => (a.won ? 1 : 0))))).join('')}   (${pct(1 / seats).trim()} would be fair)`);
  const minds = [...new Set(all.map((a) => a.mind))].sort();
  for (const m of minds) { const x = all.filter((a) => a.mind === m); console.log(`  ${String(m).padEnd(10)} wins ${pct(mean(x.map((a) => (a.won ? 1 : 0))))} of ${String(x.length).padStart(4)}  points ${mean(x.map((a) => a.score.sum)).toFixed(1)}  orders ${mean(x.map((a) => a.done)).toFixed(1)} (${mean(x.map((a) => a.score.orders / Math.max(1, a.done))).toFixed(1)} each)  coins ${mean(x.map((a) => a.coins)).toFixed(1)}  spices ${mean(x.map((a) => a.score.spices)).toFixed(1)}  cards ${mean(x.map((a) => a.hand)).toFixed(1)}  ends it ${pct(mean(x.map((a) => (a.ended ? 1 : 0))))}`); }
  if (process.argv.includes('--brief')) return;

  // Cards. `seen`: games in which it lay in the row. `taken`: part of those in which somebody took it. `slot`: where, `net`: spices paid less the worth that lay on it.
  const cards = {}, blank = () => ({ seen: 0, taken: [], wins: [], idle: [], uses: [] });
  for (const g of games) {
    for (const id of new Set([...Object.keys(g.idle), ...g.buys.map((b) => b.id)])) (cards[id] ??= blank()).seen++;
    for (const b of g.buys) { const c = cards[b.id]; c.taken.push(b); c.wins.push(g.winner === b.seat ? 1 : 0); c.uses.push(g.plays[`${b.seat}:${b.id}`] ?? 0); }
    for (const [id, n] of Object.entries(g.idle)) cards[id].idle.push(n / seats);
  }
  console.log('card          seen   taken   slot    net  rounds in row  uses  wins with it');
  for (const [id, c] of Object.entries(cards).sort((a, b) => mean(b[1].taken.map((x) => x.slot - x.on)) - mean(a[1].taken.map((x) => x.slot - x.on))))
    console.log(`${id.padEnd(13)} ${String(c.seen).padStart(4)} ${pct(c.taken.length / c.seen)} ${mean(c.taken.map((x) => x.slot)).toFixed(1).padStart(6)} ${mean(c.taken.map((x) => x.slot - x.on)).toFixed(1).padStart(6)} ${mean(c.idle).toFixed(1).padStart(10)} ${mean(c.uses).toFixed(1).padStart(9)} ${pct(mean(c.wins)).padStart(10)}`);
  const orders = {};
  for (const g of games) { for (const t of g.tags) { const o = (orders[t.id] ??= { n: 0, age: [], wins: [], slot: [], stay: 0 }); o.n++; o.age.push(t.age / seats); o.wins.push(g.winner === t.seat ? 1 : 0); o.slot.push(t.slot); } for (const id of g.orders) (orders[id] ??= { n: 0, age: [], wins: [], slot: [], stay: 0 }).stay++; }
  console.log('order     points  worth  delivered  rounds waiting  slot  wins with it');
  for (const [id, o] of Object.entries(orders).sort((a, b) => ORDERS[a[0]].points - ORDERS[b[0]].points)) console.log(`${id.padEnd(9)} ${String(ORDERS[id].points).padStart(5)} ${String([...id].reduce((n, d) => n + +d, 0)).padStart(6)} ${pct(o.n / (o.n + o.stay)).padStart(9)} ${mean(o.age).toFixed(1).padStart(12)} ${mean(o.slot).toFixed(1).padStart(8)} ${pct(mean(o.wins)).padStart(10)}`);
}
