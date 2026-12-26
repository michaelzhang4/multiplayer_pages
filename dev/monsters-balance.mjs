// Is every monster worth picking, and every arena fair? Two sensible bots play thousands of Monster Match games with random teams.
//   node dev/monsters-balance.mjs [--games=20000] [--health=normal] [--workers=3] [--only=narlet,finlet] [--arena=lava]
// Run it after adding a monster or an arena or changing a number in js/games/monsters/roster.js or arenas.js. Every monster should win
// 43-57 % of its games, and at least 55 % in the arena that suits it best, but nowhere more than about 70 %; the player who starts 46-54 %.
// Pairs should lie far apart: finding two that belong together is half the game. `--only` lists all partners of those monsters, `--arena`
// plays in that one only. This bot is quick, but it looks no further than two swaps: before a number is changed for good, ask the stronger
// player of monsters-matrix.mjs, whose games the numbers come from.
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ARENAS, ARENA_IDS, keepsCharge, raceOf } from '../js/games/monsters/arenas.js';
import { CELLS, COLOURS, GEMS, PAIRS, RAINBOW, W, collapse, decode, isFrozen, matches } from '../js/games/monsters/board.js';
import { kindOf } from '../js/games/monsters/effects.js';
import { EVOLVE_COST, FIRST_STRIKE, MAX_SHIELD, RED_MOON, REWARD_FROM, canFire, canGrow, idle, isOver, reduce, setup } from '../js/games/monsters/logic.js';
import { IDS, LAST_FORM, ROSTER, effectsOf, priceOf } from '../js/games/monsters/roster.js';

// ---------------------------------------------------------------- the bot

const STYLES = ['quick', 'big', 'pair'];
const SPARE = { keeps: 0.6, fades: 0.2 }; // what a gem is worth that no move is waiting for yet: where charge stays, and where it is gone when the turn ends
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const costOf = ({ cost }) => sum(cost);
/** How far a monster is from a full charge. */
const lacking = (mon) => Object.entries(ROSTER[mon.id].full).reduce((n, [g, most]) => n + Math.max(0, most - mon.charge[g]), 0);
const chargeOf = (player) => player.team.reduce((n, mon) => n + sum(mon.charge), 0);
/** Does its pile pay for two big moves? */
const twice = (mon) => Object.entries(ROSTER[mon.id].moves[1].cost).every(([g, n]) => mon.charge[g] >= 2 * n);

const hitsOf = (effects) => effects.reduce((n, e) => n + (e.hit ? e.times ?? 1 : 0), 0);
/** The most hits one attack of this team has: that is the one to save a bonus for. */
const mostHits = (me) => Math.max(1, ...me.team.flatMap((mon) => [0, 1].map((k) => hitsOf(effectsOf(mon, k)))));
const usualHits = (me) => me.team.reduce((n, mon) => n + Math.max(1, hitsOf(effectsOf(mon, 0))) + Math.max(1, hitsOf(effectsOf(mon, 1))), 0) / 4;
/** Does this count as an attack? */
const attacks = (effects) => effects.some((e) => e.hit || e.payback || e.echo);
/** Gems that a move takes off the board. */
const gemsOf = (effects) => effects.reduce((n, e) => n + (e.clear ? { column: 6, bottom: 7, rows: 7 * e.n, area: e.n * e.n, random: e.n, colour: 7 }[e.clear] : 0), 0);

/** What an effect is worth to whoever moves, in points of damage. Rough, but the same for everybody. */
function worthOf(e, s) {
  const me = s.players[s.turn], foe = s.players[1 - s.turn], missing = me.max - me.hp, enemyCharge = chargeOf(foe);
  switch (kindOf(e)) {
    case 'hit': return (e.hit + me.next + me.rage) * (e.times ?? 1) + (e.plus ? me.shield : 0) + (e.feast ? (e.feast + 1.5) * enemyCharge : 0) + Math.min(missing, (e.leech ?? 0) * (e.times ?? 1)) * 0.9;
    case 'blast': return e.blast;
    case 'self': return -0.9 * e.self;
    case 'burn': return 0.95 * e.burn * e.turns;
    case 'heal': return 0.9 * Math.min(e.heal, missing);
    case 'max': return 0.95 * e.max;
    case 'shield': return 0.95 * Math.min(e.shield, MAX_SHIELD - me.shield);
    case 'payback': return 1.9 * Math.min(e.payback, me.hurt);
    case 'rewind': return 0.9 * Math.max(0, (me.past.at(-1 - e.rewind) ?? me.past[0] ?? 0) - me.hp);
    case 'clear': return { column: 7, bottom: 8, rows: 8 * e.n, area: 1.55 * e.n * e.n, random: 1.3 * e.n, colour: 5 + 2 * [...s.board.toUpperCase()].filter((g) => g === e.gem).length }[e.clear];
    case 'paint': return (e.paint === '*' ? 3.6 : 2.2) * e.n;
    case 'freeze': return 0.6 * e.freeze;
    case 'double': return 11 * (s.swaps - 1) + 0.9 * me.team.reduce((n, mon, m) => n + Math.max(...[0, 1].map((k) => (canFire(s, m, k) ? gemsOf(effectsOf(mon, k)) : 0))), 0);
    case 'steal': return e.steal === 'all' ? 6 * foe.berries : 5 * Math.min(e.steal, foe.berries);
    case 'drain': return 1.7 * Math.min(enemyCharge, e.drain === 'all' ? 99 : e.drain);
    case 'slow': return 7 * e.slow;
    case 'hold': return 9 * e.hold;
    case 'swaps': return 7 * e.swaps;
    case 'haste': return 7 * e.haste;
    case 'again': return 17;
    case 'next': return 0.95 * e.next * mostHits(me);
    case 'rage': return 8 * e.rage * usualHits(me); // this and the next one last
    case 'repeat': return 20 * (e.repeat - 1);
    case 'charge': return e.charge * me.team.reduce((n, mon) => n + worth(effectsOf(mon, 1), s) / costOf(ROSTER[mon.id].moves[1]), 0);
    case 'echo': return s.lastMove ? worth(effectsOf(s.lastMove, s.lastMove.k), s) : 0;
    default: return 0;
  }
}
const worth = (effects, s) => effects.reduce((n, e) => n + worthOf(e, s), 0);
/** What a last form brings with every turn, in points: on average, not only for the state of this moment. */
function perTurn(id, s) {
  const hits = usualHits(s.players[s.turn]);
  return ROSTER[id].every.reduce((n, e) => {
    switch (kindOf(e)) {
      case 'heal': return n + 0.9 * e.heal;
      case 'shield': return n + 0.9 * e.shield;
      case 'payback': return n + 1.8 * e.payback;
      case 'steal': return n + 4 * e.steal;
      case 'drain': return n + 1.6 * e.drain;
      case 'paint': return n + (e.paint === '*' ? 6 : 1.9) * e.n;
      case 'swaps': return n + 8 * e.swaps;
      case 'charge': return n + 3.2 * e.charge;
      case 'next': return n + 0.9 * e.next * Math.max(1, hits);
      case 'rage': return n + 0.8 * e.rage * hits * turnsLeft(s); // it adds up
      default: return n + worthOf(e, s);
    }
  }, 0);
}
/** Own turns that are probably still to come after this one. */
const turnsLeft = (s) => Math.min(9, Math.min(...s.players.map((p) => p.hp + p.shield)) / 20);
/** Evolutions that are still ahead of a team. */
const ahead = (p) => p.team.reduce((n, mon) => n + LAST_FORM - mon.evolved, 0);
/**
 * The reward of the arena, with so many swaps `left` after it. Gems that match anything are worth what the next swap makes of them, and that
 * may be the enemy's. A swap less for the enemy is worth about as much as one of mine.
 */
function prizeOf(reward, s, left) {
  const c = { s, me: s.players[s.turn], foe: s.players[1 - s.turn] };
  return reward.reduce((n, e) => n + (idle([e], c) ? 0 : e.slow ? 13 * e.slow : e.paint !== '*' ? worthOf(e, s) : left > 0 ? 6.5 * e.n : 0), 0);
}
/**
 * What `n` more of what `by` counts would bring in the race of the arena: the whole prize for whoever gets there with it, and a part of it for
 * every step on the way.
 */
function inRace(s, by, n, left = s.swaps) {
  const race = raceOf(s.arena);
  if (race?.by !== by || s.rest || !(n > 0)) return 0;
  const prize = prizeOf(race.prize, s, left);
  return n >= race.n - s.race[s.turn] ? prize : (0.6 * prize * n) / race.n;
}
/** What the last evolution of a monster is worth right now: the reward of the arena, and what comes with this turn and every one after it. */
const growing = (mon, s) => prizeOf(ARENAS[s.arena].reward, s, s.swaps - 1) + perTurn(mon.id, s) * (1 + turnsLeft(s));
/** What a move is worth right now, with the first strike of the turn and with what it does for the race. */
function useOf(effects, s) {
  const me = s.players[s.turn], total = (f) => effects.reduce((n, e) => n + (f(e) || 0), 0), hits = attacks(effects);
  const heals = total((e) => (e.heal ?? 0) + (e.leech ?? 0) * (e.times ?? 1) + (e.payback ? Math.min(e.payback, me.hurt) : 0));
  return worth(effects, s) + (hits && s.fresh ? FIRST_STRIKE : 0) + inRace(s, 'attacks', +hits) + inRace(s, 'gems', gemsOf(effects))
    + inRace(s, 'shield', Math.min(MAX_SHIELD - me.shield, total((e) => e.shield))) + inRace(s, 'health', Math.min(me.max - me.hp, heals) + total((e) => e.max));
}
/** What one use of a move takes from the enemy. The bonus for the next attack is not in it, because only one attack has it. */
function damage(effects, s, feast = chargeOf(s.players[1 - s.turn])) {
  const me = s.players[s.turn];
  const raw = effects.reduce((n, e) => n + (e.hit ? (e.hit + me.rage) * (e.times ?? 1) + (e.plus ? me.shield : 0) + (e.feast ?? 0) * feast : 0), 0);
  return raw * (s.turns >= RED_MOON ? 2 : 1);
}
/** The most a monster can do with all it has stored: some big moves, then as many quick ones as are left. `k` is where to begin, `moves` how many that are. */
function spree(s, m) {
  const mon = s.players[s.turn].team[m], each = [0, 1].map((k) => (canFire(s, m, k) ? damage(effectsOf(mon, k), s) : 0));
  const later = each[1] && damage(effectsOf(mon, 1), s, 0); // there is something to swallow only once
  let best = { all: 0, k: 0, moves: 0 };
  for (let charge = { ...mon.charge }, big = 0; big < 40; big++) {
    const rest = { ...charge };
    let quick = 0;
    if (each[0]) for (let p; quick < 40 && (p = priceOf({ ...mon, charge: rest }, 0)); quick++) for (const g of Object.keys(p)) rest[g] -= p[g];
    const all = (big ? each[1] + (big - 1) * later : 0) + quick * each[0];
    if (all > best.all) best = { all, k: big ? 1 : 0, moves: big + quick };
    const p = each[1] && priceOf({ ...mon, charge }, 1);
    if (!p) break;
    charge = { ...charge };
    for (const g of Object.keys(p)) charge[g] -= p[g];
  }
  return best;
}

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
 * One action for whoever's turn it is. `style(id)` says how a monster is played: 'quick' likes to fire at once, 'big' saves up for the big
 * move, 'pair' for two of them in one turn. The first two give way when the other move is clearly the better deal right now.
 * `plans`: how many swaps it plans at once. `habit`: spare berries bring the reward of the arena when it is worth more than the swap it takes
 * ('weigh'), or 'always', or 'never'.
 */
export function decide(s, style, random, plans = 2, habit = 'weigh') {
  if (s.phase === 'pick') { const left = s.offer.filter((id) => !s.players.some((p) => p.team.some((m) => m.id === id))); return { type: 'pick', id: left[Math.floor(random() * left.length)] }; }
  const me = s.players[s.turn], foe = s.players[1 - s.turn];
  const bites = (effects) => effects.reduce((n, e) => n + (e.self ?? (e.echo && s.lastMove ? bites(effectsOf(s.lastMove, s.lastMove.k)) : 0)), 0); // what a move does to its own side
  const ready = [];
  me.team.forEach((mon, m) => [0, 1].forEach((k) => {
    const effects = effectsOf(mon, k), cost = bites(effects);
    if (canFire(s, m, k) && (!cost || me.hp > cost + 10)) ready.push({ m, k, mon, effects });
  }));

  // Enough on the table to finish it? The race may have damage as its prize.
  const race = s.rest ? undefined : raceOf(s.arena), lacks = race ? race.n - s.race[s.turn] : Infinity, blast = race ? race.prize.reduce((n, e) => n + (e.blast ?? 0), 0) : 0;
  const best = me.team.map((_, m) => ({ m, ...spree(s, m) })).filter((x) => x.all > 0), [top] = best;
  const most = top ? best.reduce((n, x) => n + x.all, (me.next * hitsOf(effectsOf(me.team[top.m], top.k)) + (s.fresh ? FIRST_STRIKE : 0)) * (s.turns >= RED_MOON ? 2 : 1)) : 0;
  const wins = race?.by === 'attacks' ? best.reduce((n, x) => n + x.moves, 0) >= lacks : race?.by === 'burst' && most >= lacks;
  if (top && most + (wins ? blast : 0) >= foe.hp + foe.shield) return { type: 'fire', m: top.m, k: top.k };

  // A move that is due, helpers before attacks. Ice comes last, because it would be in my own way too.
  const sets = keepsCharge(s.arena), keeps = sets > 1, taker = me.team.find((mon) => effectsOf(mon, 1)[0].plus), helps = ({ effects }) => effects.some((e) => e.shield) && !effects.some((e) => e.plus);
  const due = ready.filter(({ k, mon, effects }) => {
    if (effects[0].freeze === undefined && effects.some((e) => e.freeze) && s.swaps > 0) return false;
    if (race?.by === 'burst' && wins && attacks(effects)) return true; // all of it in this turn
    if (effects[0].payback) return me.hurt >= 0.7 * effects[0].payback || k === 1;
    if (effects[0].echo && worth(effects, s) < Math.max(12, 0.75 * worth(effectsOf(me.team.find((x) => x !== mon), 1), s))) return false; // it waits for the partner's big move
    if (me.next && hitsOf(effects) && hitsOf(effects) < mostHits(me)) return false; // the bonus waits for the attack that hits most often
    if (k === 1 && effectsOf(mon, 0)[0].next && worth(effectsOf(mon, 0), s) / costOf(ROSTER[mon.id].moves[0]) > (1.3 * worth(effects, s)) / costOf(ROSTER[mon.id].moves[1])) return false; // better spent on more of the bonus
    if (taker && mon !== taker && effects.some((e) => e.shield)) return !!priceOf(taker, 1) || me.hp < 0.35 * me.max; // the partner's attack is as strong as the shield
    if (effects[0].feast && chargeOf(foe) < 6 && !twice(mon)) return false; // there is hardly anything to swallow yet
    if (style(mon.id) === 'pair' && keeps) return k === 1 && (twice(mon) || s.log.at(-1).acts.some((a) => a.kind === 'fire' && a.id === mon.id));
    if (k === 1) return true;
    const { moves } = ROSTER[mon.id], deal = (j, e) => useOf(e, s) / costOf(moves[j]);
    return deal(0, effects) >= (style(mon.id) === 'quick' ? 0.5 : 1.05) * deal(1, effectsOf(mon, 1));
  }).sort((a, b) => helps(b) - helps(a) || (damage(a.effects, s) > 0) - (damage(b.effects, s) > 0) || (me.next ? hitsOf(b.effects) - hitsOf(a.effects) : 0) || b.k - a.k);
  if (due.length) return { type: 'fire', m: due[0].m, k: due[0].k };

  // Evolving, when it does something for me now. Nobody waits for ever. In some arenas it takes no swap.
  const free = !!ARENAS[s.arena].free;
  const grow = me.team.map((mon, m) => {
    if (canGrow(s, m) !== 'evolve') return { m, now: 0 };
    const e = ROSTER[mon.id].evolve, now = (mon.evolved ? growing(mon, s) : useOf(e, s) + (e[0].fill ? 1.8 * lacking(mon) : 0)) + inRace(s, 'fruit', 1);
    return { m, now: now + (me.berries > EVOLVE_COST + 1 ? 12 : 0) };
  }).filter((g) => g.now >= (free ? 8 : 15)).sort((a, b) => b.now - a.now);
  if (grow.length) return { type: 'evolve', m: grow[0].m };

  // The reward of the arena, for berries that no evolution needs any more.
  const { reward } = ARENAS[s.arena], ends = reward.some((e) => e.blast >= foe.hp + foe.shield);
  const plenty = habit !== 'never' && me.berries >= EVOLVE_COST * (1 + ahead(me));
  const redeem = plenty || ends ? me.team.findIndex((_, m) => canGrow(s, m) === 'redeem') : -1;
  if (redeem >= 0 && (ends || free || habit === 'always')) return { type: 'evolve', m: redeem };

  if (s.swaps > 0) {
    // What one more gem of each colour is worth to a player. Those that the next move still waits for count in full, the ones after them
    // stay in the pile and count less, or they are gone when the turn ends.
    const spare = keeps ? SPARE.keeps : SPARE.fades;
    const price = (p, seat) => p.team.map((mon) => {
      const { moves, full } = ROSTER[mon.id], k = style(mon.id) === 'quick' ? 0 : 1;
      const each = (Math.max(seat === s.turn ? worth(effectsOf(mon, k), s) : 14, 6) + 0.5 * FIRST_STRIKE + (seat === s.turn ? inRace(s, 'attacks', +attacks(effectsOf(mon, k))) : 0)) / costOf(moves[k]);
      const next = Math.min(sets, Math.floor(Math.min(...Object.keys(full).map((g) => mon.charge[g] / full[g]))) + 1);
      return { each: each * (1 + 0.4 * Math.min(1, sum(mon.charge) / sum(full))), left: Object.fromEntries(Object.keys(full).map((g) => [g, Math.max(0, next * full[g] - mon.charge[g])])) };
    });
    const mine = price(me, s.turn), theirs = price(foe, 1 - s.turn), counts = (n, left) => Math.min(n, left) + spare * Math.max(0, n - left);
    const berries = (p, n) => { const left = Math.max(0, EVOLVE_COST * ahead(p) - p.berries), more = p === me ? inRace(s, 'fruit', 1) / EVOLVE_COST : 0; return (5.5 + more) * Math.min(n, left) + (1.6 + more) * Math.max(0, n - left); };
    const { home } = ARENAS[s.arena]; // the colour whose matches count double here
    const one = (gem, n) => {
      if (gem === 'B') return berries(me, n) + 0.25 * berries(foe, n);
      const got = gem === home ? 2 * n : n;
      let v = 0;
      for (const { each, left } of mine) if (gem in left) v += each * counts(got, left[gem]);
      for (const { each, left } of theirs) if (gem in left) v += 0.2 * each * counts(got, left[gem]); // gone before they get it
      return v;
    };
    const falls = 1.2 * GEMS.reduce((n, g) => n + one(g, 1), 0) / GEMS.length; // what comes down afterwards matches now and then, too
    const total = (f) => reward.reduce((n, e) => n + (f(e) || 0), 0); // what the reward does for the race
    const brings = inRace(s, 'shield', Math.min(MAX_SHIELD - me.shield, total((e) => e.shield))) + inRace(s, 'health', Math.min(me.max - me.hp, total((e) => e.heal)) + total((e) => e.max));
    const prize = prizeOf(reward, s, 1) + brings, table = (extra) => Array.from({ length: 8 }, (_, g) => Array.from({ length: MOST }, (_, n) => (n < 3 || !GEMS[g] ? 0
      : one(GEMS[g], n) + inRace(s, 'gems', n, 1) + (n > 3 ? inRace(s, 'large', 1, 1) : 0) + falls + (n >= 4 ? extra : 0) + (n >= REWARD_FROM ? prize : 0))));
    const cells = decode(s.board), later = table(0), usual = bestSwap(cells, 1, later).value, prices = table(0.9 * usual);
    const { value, choice } = bestSwap(cells, Math.min(plans, s.swaps), prices, { later, usual, random });
    if (redeem >= 0) { // what would this turn bring with one swap less?
      const less = s.swaps > plans ? value - 0.9 * usual : s.swaps > 1 ? bestSwap(cells, 1, prices).value : 0;
      if (prizeOf(reward, s, s.swaps - 1) + brings + inRace(s, 'fruit', 1) > value - less) return { type: 'evolve', m: redeem };
    }
    if (choice) return { type: 'swap', a: choice[0], b: choice[1] };
  }
  return { type: 'end' };
}

// ---------------------------------------------------------------- one game

/** Seconds a person takes: looking and deciding, plus what the animations take. A swap that prepares the next one takes the most thought. */
const PACE = { turn: 1.5, swap: 7, plan: 11, fire: 3.6, evolve: 5 };

export function play(seed, { health = 'normal', arena = 'random', style, random, habits = [] }) {
  const start = seed % 2;
  const count = { swaps: 0, plans: 0, matches: 0, large: 0, huge: 0, rewards: 0, redeemed: 0, twice: 0 }, could = new Set(), did = new Set(); // turns with a redemption
  let s = setup({ seed: `balance-${seed}`, options: { health, arena }, startingSeat: start }), seconds = 25, finished = [];
  while (!isOver(s) && s.last.n < 4000) {
    const a = decide(s, (id) => style[id], random, 2, habits[s.turn]), next = reduce(s, a, { seat: s.turn, now: 0 });
    if (next === s) throw new Error(`the bot tried something illegal: ${JSON.stringify(a)}`);
    if ([0, 1].some((m) => canGrow(s, m) === 'redeem')) could.add(s.turns);
    const plan = a.type === 'swap' && next.last.steps[1]?.t !== 'clear';
    if (a.type !== 'pick') seconds += PACE[plan ? 'plan' : a.type] ?? 0;
    if (a.type === 'swap') { count.swaps++; if (plan) count.plans++; }
    for (const e of next.last.steps) if (e.t === 'clear' && e.by === 'match') { count.matches++; const most = Math.max(...e.groups.map((g) => g[1].length)); if (most > 3) count.large++; if (most > 4) count.huge++; }
    if (a.type === 'evolve') { const { id, evolved } = s.players[s.turn].team[a.m]; finished.push(id); if (evolved === LAST_FORM) { count.redeemed++; did.add(s.turns); } else count.twice += evolved; }
    count.rewards += next.last.steps.filter((e) => e.t === 'reward').length;
    s = next;
  }
  Object.assign(count, { could: could.size, did: did.size });
  return { arena: s.arena, winner: s.winner, starter: 1 - start, teams: s.players.map((p) => p.team), turns: s.turns, seconds: seconds + s.turns * PACE.turn, count, evolved: finished, left: s.winner === null ? 0 : s.players[s.winner].hp };
}

// ---------------------------------------------------------------- many games

function batch({ from, to, health, arena, styles, seed }) {
  let x = seed;
  const random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const all = [];
  for (let g = from; g < to; g++) {
    const style = Object.fromEntries(IDS.map((id) => { const from = styles[id] ?? STYLES; return [id, from[Math.floor(random() * from.length)]]; }));
    const { teams, ...r } = play(g, { health, arena, style, random });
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

/**
 * Every pair, the best first. `fair` is how often it wins without the luck of the draw: even equal pairs would not win equally often in so
 * few games, so each is moved towards the middle by as much as the differences between them are chance.
 */
function pairsOf(results) {
  const pairs = Object.entries(tally(results, (m, partner) => (m.id < partner.id ? `${m.id} ${partner.id}` : null))).map(([ids, { won, of }]) => ({ ids: ids.split(' '), of, rate: won / of }));
  const games = pairs.reduce((n, p) => n + p.of, 0), mean = pairs.reduce((n, p) => n + p.of * p.rate, 0) / games;
  const chance = ({ rate, of }) => { const q = Math.min(0.98, Math.max(0.02, rate)); return (q * (1 - q)) / of; };
  const real = Math.max(0, pairs.reduce((n, p) => n + p.of * ((p.rate - mean) ** 2 - chance(p)), 0) / games);
  return pairs.map((p) => ({ ...p, fair: mean + ((p.rate - mean) * real) / (real + chance(p)) })).sort((a, b) => b.fair - a.fair);
}

const TRIAL = 6000; // games. With fewer of them chance picks the styles, and a monster looks weaker than it is.

export async function measure({ games = 20000, workers = 3, health = 'normal', arena } = {}) {
  // First every monster is played in all styles, then in the best one, and in every other that does about equally well.
  const trial = tally(await spread(TRIAL, workers, { start: 0, health, arena, styles: {} }), (m) => `${m.id} ${m.style}`);
  const rate = (k) => (trial[k] ? trial[k].won / trial[k].of : 0);
  const styles = Object.fromEntries(IDS.map((id) => { const best = Math.max(...STYLES.map((x) => rate(`${id} ${x}`))); return [id, STYLES.filter((x) => best - rate(`${id} ${x}`) < 0.04)]; }));
  const results = await spread(games, workers, { start: 1e6, health, arena, styles });
  return { results, styles, trial };
}

/** Every monster in every arena, and what the arena makes of a game. */
function byArena(results, order) {
  const lists = ARENA_IDS.map((id) => results.filter((r) => r.arena === id)).filter((list) => list.length), won = lists.map((list) => tally(list, (m) => m.id));
  const row = (name, cell) => console.log(`${name.padEnd(26)}${lists.map((list, i) => String(cell(list, i)).padStart(15)).join('')}`), mean = (list, f) => list.reduce((n, r) => n + f(r), 0) / list.length, usual = (list, f) => list.map(f).sort((a, b) => a - b)[list.length >> 1];
  const rate = (x, lo, hi) => `${x < lo || x > hi ? '-> ' : ''}${(100 * x).toFixed(1)} %`; // the arrow: further from the middle than it should be
  console.log('');
  row('arena', ([r]) => ARENAS[r.arena].name);
  for (const id of order) row(id, (_, i) => { const { won: n, of } = won[i][id] ?? { won: 0, of: 1 }; return rate(n / of, 0, 0.7); });
  const best = order.map((id) => [id, Math.max(...won.map((w) => (w[id] ? w[id].won / w[id].of : 0)))]).filter(([, x]) => x < 0.55);
  if (lists.length > 1) console.log(`nowhere 55 %: ${best.map(([id, x]) => `${id} (${(100 * x).toFixed(1)})`).join(', ') || 'nobody'}`);
  row('starting player', (list) => rate(mean(list, (r) => r.winner === r.starter), 0.46, 0.54));
  row('turns, minutes', (list) => `${usual(list, (r) => r.turns)}, ${usual(list, (r) => r.seconds / 60).toFixed(1)}`);
  row('rewards for matches', (list) => mean(list, (r) => r.count.rewards - r.count.redeemed - r.count.twice).toFixed(2));
  row('rewards for evolutions', (list) => mean(list, (r) => r.count.twice).toFixed(2));
  row('rewards for berries', (list) => mean(list, (r) => r.count.redeemed).toFixed(2));
  row('  turns that allow it', (list) => mean(list, (r) => r.count.could).toFixed(1));
  row('  of them used', (list) => `${((100 * mean(list, (r) => r.count.did)) / mean(list, (r) => r.count.could)).toFixed(0)} %`);
  row('games', (list) => list.length);
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
  const began = Date.now(), only = arg('only', '').split(',').filter(Boolean);
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // whatever else runs on this PC goes first
  const { results, styles, trial } = await measure({ games: Number(arg('games', 20000)), workers: Math.min(3, Number(arg('workers', 3))), health: arg('health', 'normal'), arena: arg('arena') });
  const each = tally(results, (m) => m.id), grown = [1, LAST_FORM].map((form) => tally(results, (m) => (m.evolved >= form ? m.id : null)));
  console.log(`monster      wins      played as        (${STYLES.join(' / ')})            evolves  wins then     twice  wins then`);
  const order = IDS.slice().sort((a, b) => each[b].won / each[b].of - each[a].won / each[a].of);
  for (const id of order) {
    const t = each[id], tried = STYLES.map((k) => trial[`${id} ${k}`] ?? { won: 0, of: 0 });
    console.log(`${id.padEnd(11)} ${percent(t.won, t.of)}  ${styles[id].join(', ').padEnd(15)} (${tried.map((x) => percent(x.won, x.of)).join(' /')})   ${grown.map((f) => `${percent(f[id]?.of ?? 0, t.of)}  ${percent(f[id]?.won ?? 0, f[id]?.of ?? 0)}`).join('   ')}${t.won / t.of < 0.43 || t.won / t.of > 0.57 ? '   <- outside 43-57 %' : ''}`);
  }
  const pairs = pairsOf(results), whole = (p) => `${Math.round(100 * p.fair)} %`, listed = (list) => list.map((p) => `${p.ids.join(' + ')} ${whole(p)}`).join(', ');
  const apart = IDS.map((id) => pairs.filter((p) => p.ids.includes(id))).filter((mine) => mine.length).map((mine) => mine[0].fair - mine.at(-1).fair);
  console.log(`\npairs, without the luck of the draw: ${(100 * apart.reduce((a, b) => a + b, 0) / apart.length).toFixed(0)} points between a monster's best and worst partner on average`);
  console.log(`  best:  ${listed(pairs.slice(0, 5))}\n  worst: ${listed(pairs.slice(-5).reverse())}`);
  for (const id of only) console.log(`  ${id} together with: ${pairs.filter((p) => p.ids.includes(id)).map((p) => `${p.ids.find((x) => x !== id)} ${whole(p)}`).join(', ')}`);
  const n = results.length, by = (f) => results.map(f).sort((a, b) => a - b), at = (list, q) => list[Math.floor(q * (n - 1))];
  const turns = by((r) => r.turns), minutes = by((r) => r.seconds / 60);
  const first = results.filter((r) => r.winner === r.starter).length;
  console.log(`\nstarting player wins ${percent(first, n).trim()}${first / n < 0.46 || first / n > 0.54 ? ' <- outside 46-54 %' : ''}, unfinished ${results.filter((r) => r.winner === null).length}`);
  console.log(`turns ${at(turns, 0.1)} / ${at(turns, 0.5)} / ${at(turns, 0.9)}, minutes between people about ${[0.1, 0.5, 0.9].map((q) => at(minutes, q).toFixed(1)).join(' / ')} (short, usual, long)`);
  const all = (k) => results.reduce((a, r) => a + r.count[k], 0), share = (a, b) => `${((100 * all(a)) / all(b)).toFixed(0)} %`;
  console.log(`swaps that only prepare the next one ${share('plans', 'swaps')}, matches of four or more ${share('large', 'matches')}, of five or more ${share('huge', 'matches')}`);
  byArena(results, order);
  console.log(`\n${n} games in ${((Date.now() - began) / 1000).toFixed(0)} s. ${COLOURS.length} colours, ${IDS.length} monsters.`);
}
