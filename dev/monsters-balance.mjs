// Is every monster worth picking, and every arena fair? Two sensible bots play thousands of Monster Match games with random teams.
//   node dev/monsters-balance.mjs [--games=20000] [--health=normal] [--workers=3] [--only=narlet,finlet] [--arena=lava] [--player=site]
// Run it after adding a monster or an arena or changing a number in js/games/monsters/roster.js or arenas.js, once as it is and once with
// `--player=site`, where the bot of the site plays: people play in many ways, and a monster should suit all of them. It should win 44-58 % of
// its games, some more in an arena that suits it, but nowhere more than about 70 %; the player who starts 46-54 %. Finding two that belong
// together is half the game, so pairs lie apart, but none should win much more than 63 %. Nobody likes to lose almost all of their health in one
// turn: about 3 % of the battles may end like that, and 8 % of the wins of a single monster. `--only` lists all partners of those monsters,
// `--arena` plays in that one only. This bot is quick, but it looks no further than two swaps: before a number is changed for good, ask the
// stronger player of monsters-ahead.mjs as well.
import { constants, setPriority } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ARENAS, ARENA_IDS, powerOf } from '../js/games/monsters/arenas.js';
import bot from '../js/games/monsters/bot.js';
import { CELLS, COLOURS, GEMS, H, PAIRS, RAINBOW, W, collapse, decode, isFrozen, matches } from '../js/games/monsters/board.js';
import { bringsOf, kindOf, sized, standsWith } from '../js/games/monsters/effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, LARGE, RED_MOON, USES, canFire, canGrow, grown, isOver, matchesLeft, mostOf, reduce, setup } from '../js/games/monsters/logic.js';
import { IDS, LAST_FORM, ROSTER, askOf, effectsOf, everyOf, movesOf, priceOf } from '../js/games/monsters/roster.js';

// ---------------------------------------------------------------- the bot

const STYLES = ['quick', 'big', 'pair'];
const SPARE = { keeps: 0.6, fades: 0.2 }; // what a gem is worth that no move is waiting for yet: where charge stays, and where it is gone when the turn ends
const CHARGE = 2.6, FRUIT = 4; // what one charge and one berry are worth, in points of damage, wherever nothing better is known
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
/** What a move costs: all there is for one that takes everything, if it can be paid. */
const costOf = (mon, k) => sum(priceOf(mon, k) ?? askOf(mon, k).pay);
const chargeOf = (player) => player.team.reduce((n, mon) => n + sum(mon.charge), 0);
/** Does its pile pay for two big moves? */
const twice = (mon) => Object.entries(movesOf(mon)[1].cost).every(([g, n]) => mon.charge[g] >= 2 * n);

/** What a move does, with every number as it is right now. Encore does what was done last. `used` and `paid` for one that is not the next. */
function doing(s, mon, k, used = mon.used, paid = priceOf(mon, k) ?? askOf(mon, k).pay) {
  const effects = effectsOf(mon, k), last = s.lastMove, at = { me: s.players[s.turn], foe: s.players[1 - s.turn], board: s.board, move: { used, paid } };
  return !effects[0].echo ? sized(effects, at) : last ? sized(effectsOf(last, last.k), { ...at, move: last }) : [];
}
/** How often an attack hits. While a number depends on the moment, at least so often. */
const strikes = (e) => (e.hit === undefined ? 0 : e.times?.base ?? e.times ?? 1);
const hitsOf = (effects) => effects.reduce((n, e) => n + strikes(e), 0);
const usualHits = (player) => player.team.reduce((n, mon) => n + Math.max(1, hitsOf(effectsOf(mon, 0))) + Math.max(1, hitsOf(effectsOf(mon, 1))), 0) / 4;
/** Is this an attack? */
const attacks = (effects) => effects.some((e) => e.hit !== undefined);
const helps = (kind) => (effects) => effects.some((e) => e[kind] !== undefined);

/** What there is to know about a state for all of the estimates below, once for each. */
const known = new WeakMap();
function look(s) {
  if (known.has(s)) return known.get(s);
  const me = s.players[s.turn], foe = s.players[1 - s.turn], board = [...s.board.toUpperCase()], left = Math.min(9, Math.min(...s.players.map((p) => p.hp + p.shield)) / 20); // own turns that are probably still to come after this one
  const users = (g) => me.team.filter((mon) => g in mon.charge).length, gem = Object.fromEntries(GEMS.map((g) => [g, g === 'B' ? (grown(me) ? 1.5 : FRUIT) : CHARGE * users(g)]));
  const it = { me, foe, left, gem, any: sum(gem) / GEMS.length, on: (g, low = H) => board.slice(-low * W).filter((x) => x === g).length, frozen: s.board.replace(/[^a-z]/g, '').length, board, most: 1, blast: null };
  known.set(s, it);
  /** The most hits one attack of this team has: that is the one to save a bonus for. */
  it.most = Math.max(1, ...me.team.flatMap((mon) => [0, 1].map((k) => { const effects = effectsOf(mon, k), often = effects.find((e) => e.times)?.times; return effects[0].echo ? 1 : hitsOf(typeof often === 'object' ? doing(s, mon, k) : effects); })));
  /** Or somebody burns the enemy with it, once there is enough of it. */
  it.blast = me.team.find((mon) => effectsOf(mon, 1)[0].spend) ?? null;
  return it;
}
/** The most gems of a colour that one square of n×n cells has. */
function best(board, g, n) {
  let most = 0;
  for (let y = 0; y <= H - n; y++) for (let x = 0; x <= W - n; x++) { let k = 0; for (let i = 0; i < n * n; i++) { const c = board[(y + Math.floor(i / n)) * W + x + (i % n)]; if (c === g || c === '*') k++; } if (k > most) most = k; }
  return most;
}
/** All that a pile of burn deals in so many turns. It gets smaller by itself, or larger. */
const over = (n, turns, grows = 0) => { const k = grows ? Math.round(turns) : Math.min(n, Math.round(turns)); return n && k * n + ((grows || -1) * k * (k - 1)) / 2; };
const burnt = (n, { foe, left }) => 0.9 * (over(foe.burn + n, left, foe.grows) - over(foe.burn, left, foe.grows));
const swapless = [0, 8, 20]; // the enemy without one swap, and without any

/** What an effect is worth to whoever moves, in points of damage. Rough, but the same for everybody. Its numbers are those of `doing`. */
function worthOf(e, s) {
  const it = look(s), { me, foe, left, gem, any, on, board, most } = it, missing = me.max - me.hp;
  switch (kindOf(e)) {
    case 'hit': {
      const all = strikes(e), n = Math.max(0, all - (foe.bridge === 1 ? 1 : 0));
      return n * (e.hit + me.next + me.rage) + bringsOf(e, me).reduce((sum, x) => sum + (x.heal ? 0.9 * Math.min(missing, n * x.heal) : x.burn ? burnt(n * x.burn, it) : n * worthOf(x, s)), 0) - 0.9 * foe.spikes * all;
    }
    case 'blast': return e.blast;
    case 'self': return -0.8 * e.self;
    case 'bleed': return (0.5 + (me.hp - foe.hp) / 120) * e.bleed * left; // the one with more health gains by it
    case 'burn': return burnt(e.burn, it) - (e.spend ? 0.6 * me.next * most : 0);
    case 'grows': return 0.9 * (over(Math.max(3, foe.burn), left, e.grows) - over(Math.max(3, foe.burn), left)); // some will be burning, now or soon
    case 'sparks': return 0.4 * e.sparks * usualHits(me) * left * (foe.grows ? left : 4);
    case 'stand': return 0.9 * standsWith(me.max, e.stand);
    case 'firm': return 4 * left;
    case 'zaps': return 1.1 * e.zaps * left;
    case 'hot': return 0.35 * (2 * e.hot - 1) * left * (left + 1); // two berries a turn, and somebody who wants none of them any more finds fewer
    case 'heal': return 0.9 * Math.min(e.heal, missing);
    case 'max': return 0.95 * e.max;
    case 'shield': return 0.95 * e.shield;
    case 'spikes': return 0.9 * e.spikes * left * (1.2 * usualHits(foe) + (me.team.some((mon) => everyOf(mon).some(({ does }) => does.some((x) => x.blast?.per === 'spikes'))) ? 1 : 0.4));
    case 'bridge': return 14 * left;
    case 'rewind': return 0.9 * Math.max(0, (me.past.at(-1 - e.rewind) ?? me.past[0] ?? 0) - me.hp);
    case 'clear': { // and one more match now and then
      if (e.clear === 'colour') return 3 + on(e.gem) * gem[e.gem];
      if (e.clear === 'area') { const n = best(board, e.gem, e.n); return 2 + n * gem[e.gem] + (e.n * e.n - n) * any; }
      return e.gem ? Math.min(e.n, on(e.gem)) * gem[e.gem] + 1 : 1.5 + any * { column: 6, columns: 6 * e.n, bottom: 7 * e.low, rows: 7 * e.n, blast: 9 * e.n, some: e.n, ice: it.frozen }[e.clear];
    }
    case 'paint': { // whoever bites the bottom row likes it there
      if (!e.low) return (e.paint === '*' ? 3.6 : e.paint === 'same' ? 2.2 : 0.9 * gem[e.paint]) * e.n;
      const n = e.n === 'all' ? W * e.low - on(e.paint, e.low) : e.n;
      return n * (0.9 * gem[e.paint] + 2) + (e.n === 'all' ? 10 : 0); // seven in a row
    }
    case 'freeze': return e.freeze * (me.team.some((mon) => effectsOf(mon, 1).some((x) => x.clear === 'ice')) ? 1.8 : 0.8);
    case 'double': return 11 * (s.swaps - 1);
    case 'steal': return e.steal === 'all' ? 6 * foe.berries : 5 * Math.min(e.steal, foe.berries);
    case 'drain': return (e.keep ? 2.6 : 1.7) * Math.min(chargeOf(foe), e.drain === 'all' ? 99 : e.drain);
    case 'slow': return swapless[Math.min(2, foe.slow + e.slow)] - swapless[foe.slow];
    case 'hold': return 9 * e.hold;
    case 'swaps': return 7 * e.swaps;
    case 'again': return 22;
    case 'next': return 0.95 * e.next * most;
    case 'rage': return 1.2 * e.rage * usualHits(me) * (left + 0.5); // this and the next one last
    case 'charge': return CHARGE * e.charge * me.team.length;
    case 'tap': return 0.8 * on(e.tap) * gem[e.tap];
    default: return 0;
  }
}
const worth = (effects, s) => effects.reduce((n, e) => n + worthOf(e, s), 0);
/** What a form brings with every turn, in points: on average, not only for the state of this moment. */
function perTurn(every, s) {
  const { me, left, gem, any } = look(s), hits = usualHits(me);
  return every.reduce((n, e) => {
    switch (kindOf(e)) {
      case 'heal': return n + 0.9 * e.heal;
      case 'steal': return n + 4 * e.steal;
      case 'drain': return n + (e.keep ? 2.4 : 1.6) * e.drain;
      case 'paint': return n + (e.paint === '*' ? 6 : 0.9 * gem[e.paint]) * e.n;
      case 'swaps': return n + 8 * e.swaps;
      case 'clear': return n + e.n * (e.gem ? gem[e.gem] : any);
      case 'blast': return n + (e.blast.per ? me.spikes + left / 2 : e.blast);
      case 'burn': return n + (e.burn - 1) * (left / 2) + e.burn; // the pile grows by that much every turn
      case 'bleed': return n + worthOf(e, s) / left;
      case 'next': return n + 0.9 * e.next * Math.max(1, hits);
      case 'rage': return n + 0.8 * e.rage * hits * left; // it adds up
      default: return n + worthOf(e, s);
    }
  }, 0);
}
/** The berries for all evolutions that are still ahead of a team. */
const needs = (p) => sum(p.team.flatMap((mon) => EVOLVE_COST.slice(mon.evolved)));
/** What the arena does for a match of so many gems. Gems that match anything are worth what the next swap makes of them. */
const powerOfMatch = (s, size) => powerOf(s.arena, size).reduce((n, e) => n + (e.paint === '*' ? 6.5 * e.n : worthOf(e, s)), 0);
/** What a monster gets out of one charge, at best. */
const strength = (mon, s) => Math.max(...[0, 1].map((k) => (effectsOf(mon, k)[0].echo ? 0 : worth(doing(s, mon, k), s) / costOf(mon, k))));
/** Does a number of this move still go up while its player swaps? */
const waits = (mon, k) => effectsOf(mon, k).some((e) => e.hit?.per === 'matched');
/** What evolving is worth right now: at once, with this turn and every one after it, and because its moves are better from then on. It gets about five charge a turn. */
function growing(mon, s) {
  const { left } = look(s), { once, every, always, later } = ROSTER[mon.id].evolve[mon.evolved], at = { me: s.players[s.turn], foe: s.players[1 - s.turn], board: s.board, move: { used: 0, paid: {} } };
  return useOf(sized(once, at), s) + perTurn(every, s) * (later ? left : 1 + left) + (always.length ? 5 * left * Math.max(0, strength({ ...mon, evolved: mon.evolved + 1 }, s) - strength(mon, s)) + (always.some((u) => u.store) ? 3 * left : 0) : 0);
}
/** What a move is worth right now, with the first strike of the turn. */
const useOf = (effects, s) => worth(effects, s) + (attacks(effects) && s.fresh && s.players[1 - s.turn].bridge !== 1 ? FIRST_STRIKE : 0);
/** What one use of a move takes from the enemy. The bonus for the next attack is not in it, because only one attack has it. */
const damage = (effects, s) => effects.reduce((n, e) => n + (e.hit !== undefined ? (e.hit + s.players[s.turn].rage) * strikes(e) : 0), 0) * (s.turns >= RED_MOON ? 2 : 1);
/** The most a monster can do with all it has stored: some big moves, then as many quick ones as are left. `k` is where to begin, `moves` how many that are. */
function spree(s, m) {
  const mon = s.players[s.turn].team[m], can = [0, 1].map((k) => canFire(s, m, k) && damage(doing(s, mon, k), s) > 0), often = mon.fired.map((n) => Math.min(40, USES - n));
  let top = { all: 0, k: 0, moves: 0 }, charge = { ...mon.charge }, done = 0;
  const pay = (from, k) => { const p = priceOf({ ...mon, charge: from }, k); if (p) for (const g of Object.keys(p)) from[g] -= p[g]; return p; };
  for (let big = 0; big <= often[1]; big++) {
    const rest = { ...charge };
    let all = done, quick = 0;
    if (can[0]) for (let p; quick < often[0] && (p = pay(rest, 0)); quick++) all += damage(doing(s, mon, 0, mon.used + quick, p), s);
    if (all > top.all) top = { all, k: big ? 1 : 0, moves: big + quick };
    const p = can[1] && big < often[1] && pay(charge, 1);
    if (!p) break;
    done += damage(doing(s, mon, 1, mon.used, p), s);
  }
  return top;
}
/** So much charge a monster of all colours is short of for its big move. */
const short = (charge) => Object.values(charge).reduce((n, x) => n + Math.max(0, 3 - x), 0);

// ---------------------------------------------------------------- the board as the bot sees it: this swap, and the one after it

const UNKNOWN = 7, MOST = 13; // a gem that has not fallen yet; more than one line and one column never match at once
let iced = 0; // so many frozen gems were in the last match that `lined` has found
/** How many gems g would go with one in cell i, itself included. 0: no match. */
function lined(cells, i, g) {
  const fits = (j) => { const c = cells[j] & 7; return c === g || c === RAINBOW; }, cold = (j) => (cells[j] > 7 ? 1 : 0), row = i - (i % W);
  let n = 1, all = 0, ice = 0;
  iced = cold(i);
  for (let j = i - 1; j >= row && fits(j); j--) { n++; ice += cold(j); }
  for (let j = i + 1; j < row + W && fits(j); j++) { n++; ice += cold(j); }
  if (n > 2) { all = n; iced += ice; }
  n = 1; ice = 0;
  for (let j = i - W; j >= 0 && fits(j); j -= W) { n++; ice += cold(j); }
  for (let j = i + W; j < CELLS && fits(j); j += W) { n++; ice += cold(j); }
  if (n > 2) iced += ice;
  return n > 2 ? all + n - (all ? 1 : 0) : all;
}
/** What gem g is worth in cell i. `prices[g][n]`: n of them at once, `prices.ice`: every frozen one of them on top. */
function worthAt(cells, i, g, prices) {
  let most = 0;
  for (let k = g === RAINBOW ? 0 : g; k < RAINBOW; k++) { const n = lined(cells, i, k); if (n) most = Math.max(most, prices[k][n] + iced * prices.ice); if (g !== RAINBOW) break; }
  return most;
}
/** The best swap with `left` of them to go. One that matches nothing is worth what the next one can make of it; after a match new gems fall, and there is `usual`ly something. */
function bestSwap(cells, left, prices, { later, usual, random } = {}) {
  let top = 0, choice = null;
  for (const [a, b] of PAIRS) {
    const p = cells[a], q = cells[b];
    if ((p & 7) === (q & 7) || (!prices.mine && (isFrozen(p) || isFrozen(q)))) continue;
    cells[a] = q; cells[b] = p;
    let v = worthAt(cells, a, q & 7, prices) + worthAt(cells, b, p & 7, prices);
    if (left > 1) v += v > 0 ? Math.max(0.9 * usual, bestSwap(collapse(cells, matches(cells).flatMap((m) => m.cells), () => UNKNOWN), 1, later).value) : 0.97 * bestSwap(cells, 1, prices).value;
    cells[a] = p; cells[b] = q;
    if (random && v > 0) v += random() * 0.4;
    if (v > top) { top = v; choice = [a, b]; }
  }
  return { value: top, choice };
}

/**
 * One action for whoever's turn it is. `style(id)` says how a monster is played: 'quick' likes to fire at once, 'big' saves up for the big
 * move, 'pair' for two of them in one turn, if it can keep so much. The first two give way when the other move is clearly the better deal right now.
 */
export function decide(s, style, random) {
  if (s.phase === 'pick') { const left = s.offer.filter((id) => !s.players.some((p) => p.team.some((m) => m.id === id))); return { type: 'pick', id: left[Math.floor(random() * left.length)] }; }
  const me = s.players[s.turn], foe = s.players[1 - s.turn], { most: mostHits, left, blast, frozen } = look(s), up = foe.bridge === 1;
  const ready = [];
  me.team.forEach((mon, m) => [0, 1].forEach((k) => {
    if (!canFire(s, m, k)) return;
    const effects = doing(s, mon, k), cost = effects.reduce((n, e) => n + (e.self ?? 0), 0) + Math.max(0, hitsOf(effects) * foe.spikes - me.shield); // what the move does to its own side
    if (!cost || me.hp > cost + 10) ready.push({ m, k, mon, effects });
  }));

  // Enough on the table to finish it? A bridge takes the first hit.
  const all = me.team.map((_, m) => ({ m, ...spree(s, m) })).filter((x) => x.all > 0), [top] = all, uses = all.reduce((n, x) => n + x.moves, 0), begin = up ? ready.filter((x) => attacks(x.effects)).sort((a, b) => damage(a.effects, s) / hitsOf(a.effects) - damage(b.effects, s) / hitsOf(b.effects))[0] : null;
  const together = top ? all.reduce((n, x) => n + x.all, (me.next * hitsOf(doing(s, me.team[top.m], top.k)) + (s.fresh && !up ? FIRST_STRIKE : 0)) * (s.turns >= RED_MOON ? 2 : 1)) - (begin ? damage(begin.effects, s) / hitsOf(begin.effects) : 0) : 0;
  if (top && together >= foe.hp + foe.shield) { const x = begin ?? top; if (ready.some((r) => r.m === x.m && r.k === x.k)) return { type: 'fire', m: x.m, k: x.k }; }

  // A move that is due, helpers before attacks.
  const taker = me.team.find((mon) => effectsOf(mon, 1)[0].hit?.per === 'shield'), shields = helps('shield'), first = ({ effects }) => !attacks(effects);
  const due = ready.filter(({ k, mon, effects }) => {
    const [e] = effectsOf(mon, k), keeps = Object.entries(mostOf(s.arena, mon, me.team)).every(([g, n]) => n > ROSTER[mon.id].full[g]);
    if (waits(mon, k) && s.swaps > 0) return false;
    if (up && attacks(effects) && hitsOf(effects) === 1 && (uses < 2 || (k === 1 && begin.k === 0))) return false; // one hit alone would be lost
    if (e.echo) return worth(effects, s) >= Math.max(12, 0.75 * worth(doing(s, me.team.find((x) => x !== mon), 1), s)); // it waits for the partner's big move
    if (e.trade) { const { pay, get } = askOf(mon, k), after = { ...mon.charge }; for (const [g, n] of Object.entries(pay)) after[g] -= n; for (const [g, n] of Object.entries(get)) after[g] += n; return short(after) < short(mon.charge); }
    if (e.spend) return worth(effects, s) >= { quick: 12, big: 30, pair: 60 }[style(mon.id)] || left < 2; // the longer it waits, the more it burns
    if (me.next && attacks(effects) && (hitsOf(effects) < mostHits || (blast && burnt(me.next + me.rage, look(s)) > 1.2 * me.next * mostHits && left > 2 && priceOf(blast, 1)))) return false; // the bonus waits for the attack that hits most often, or for the fire
    if (e.hit?.low && effects[0].hit < 14 && left > 1.5) return false; // nothing to bite yet
    if (e.hit?.per === 'ice' && me.firm && left > 2 && style(mon.id) !== 'quick') return style(mon.id) === 'big' && frozen < 12 && matchesLeft(s) > 5; // shatter now, or go for the whole board
    if (taker && mon !== taker && shields(effects)) return !!priceOf(taker, 1) || me.hp < 0.35 * me.max; // the partner's attack is as strong as the shield
    if (e.streak && !mon.warm && mon.used > 1) return true; // one turn without it, and it begins again
    if (movesOf(mon)[k].all) { // everything at once: 'big' waits until there is more of it, 'pair' until it has its last form
      const has = sum(mon.charge), room = sum(mostOf(s.arena, mon, me.team));
      return has >= room - 3 || style(mon.id) === 'quick' || (style(mon.id) === 'big' ? has >= 14 : mon.evolved === LAST_FORM || left < 2);
    }
    if (style(mon.id) === 'pair' && keeps) return k === 1 && (twice(mon) || s.log.at(-1).acts.some((a) => a.kind === 'fire' && a.id === mon.id));
    if (k === 1) return true;
    const row = e.streak ? 0.6 * left * (e.hit + me.rage) : 0, other = doing(s, mon, 1); // one more hit for every use after this one
    return (useOf(effects, s) + row) / costOf(mon, 0) >= ((style(mon.id) === 'quick' ? 0.5 : 1.05) * useOf(other, s)) / costOf(mon, 1) && worth(effects, s) + row >= 0.8 * costOf(mon, 0);
  }).sort((a, b) => (up ? (a === begin) - (b === begin) : 0) || first(b) - first(a) || (damage(a.effects, s) > 0) - (damage(b.effects, s) > 0) || (me.next ? hitsOf(b.effects) - hitsOf(a.effects) : 0) || b.k - a.k);
  if (due.length) return { type: 'fire', m: due[0].m, k: due[0].k };

  // Evolving, when it does something for me now. Nobody waits for ever.
  const grow = me.team.map((mon, m) => ({ m, now: canGrow(s, m) ? growing(mon, s) + (me.berries > EVOLVE_COST[mon.evolved] + 1 ? 12 : 0) : 0 })).filter((g) => g.now >= 15).sort((a, b) => b.now - a.now);
  if (grow.length) return { type: 'evolve', m: grow[0].m };

  if (s.swaps > 0) {
    // What one more gem of each colour is worth to a player. Those that the next move still waits for count in full, the ones after them
    // stay in the pile and count less, or they are gone when the turn ends.
    const price = (p, seat) => p.team.map((mon) => {
      const { full } = ROSTER[mon.id], most = mostOf(s.arena, mon, p.team), k = style(mon.id) === 'quick' && !effectsOf(mon, 0)[0].trade ? 0 : 1, sets = Math.min(...Object.keys(full).map((g) => Math.floor(most[g] / full[g]))), { all } = movesOf(mon)[1];
      const each = (Math.max(seat === s.turn ? worth(doing(s, mon, k), s) : 14, 6) + 0.5 * FIRST_STRIKE) / costOf(mon, k);
      const next = Math.min(sets, Math.floor(Math.min(...Object.keys(full).map((g) => mon.charge[g] / full[g]))) + 1);
      return { each: each * (1 + 0.4 * Math.min(1, sum(mon.charge) / sum(full))), spare: sets > 1 ? SPARE.keeps : SPARE.fades, left: Object.fromEntries(Object.keys(full).map((g) => [g, Math.max(0, (all ? most[g] : next * full[g]) - mon.charge[g])])) };
    });
    const ours = price(me, s.turn), theirs = price(foe, 1 - s.turn), counts = (n, { left, spare }, g) => Math.min(n, left[g]) + spare * Math.max(0, n - left[g]);
    // Berries are for the evolutions ahead, and health once there are none. Hot ones burn whoever collects them.
    const berries = (p, n) => { const lacks = Math.max(0, needs(p) - p.berries); return (grown(p) ? 0.9 * Math.min(BERRY_HEALS * n, p.max - p.hp) : 5.5 * Math.min(n, lacks) + BERRY_HEALS * Math.max(0, n - lacks)) - (p.hot ? 0.9 * (over(p.burn + p.hot * n, left) - over(p.burn, left)) : 0); };
    const one = (gem, n) => {
      if (gem === 'B') return berries(me, n) + 0.25 * berries(foe, n);
      let v = 0;
      for (const x of ours) if (gem in x.left) v += x.each * counts(n, x, gem);
      for (const x of theirs) if (gem in x.left) v += 0.2 * x.each * counts(n, x, gem); // gone before they get it
      return v;
    };
    const falls = 1.2 * GEMS.reduce((n, g) => n + one(g, 1), 0) / GEMS.length; // what comes down afterwards matches now and then, too
    const [four, five] = [LARGE, LARGE + 1].map((n) => powerOfMatch(s, n) + me.zaps), table = (extra) => Array.from({ length: 8 }, (_, g) => Array.from({ length: MOST }, (_, n) => (n < 3 || !GEMS[g] ? 0
      : one(GEMS[g], n) + falls + (n > LARGE ? extra + five : n === LARGE ? extra + four : 0))));
    // Ice of my own is worth keeping once it stays, and somebody else's is worth breaking, the more so the closer the whole board is to being frozen.
    const mine = s.frost === s.turn, close = matchesLeft(s) ?? 99, stays = s.players[s.frost ?? 0].firm, ice = !frozen || s.frost === null ? 0 : mine ? (stays ? -1.5 : 0) : stays ? (close < 3 ? 9 : close < 6 ? 4 : 1.5) : 0.5;
    const cells = decode(s.board), priced = (extra) => Object.assign(table(extra), { ice, mine }), later = priced(0), usual = bestSwap(cells, 1, later).value, prices = priced(0.9 * usual);
    const { choice } = bestSwap(cells, Math.min(2, s.swaps), prices, { later, usual, random });
    if (choice) return { type: 'swap', a: choice[0], b: choice[1] };
  }
  return { type: 'end' };
}

// ---------------------------------------------------------------- one game

/** Seconds a person takes: looking and deciding, plus what the animations take. A swap that prepares the next one takes the most thought. */
const PACE = { turn: 1.5, swap: 7, plan: 11, fire: 3.6, evolve: 5 };

/** Which share of its health each player has. */
export const healthOf = (s) => s.players.map((p) => p.hp / p.max);
export function play(seed, { health = 'normal', arena = 'random', player, style, random }) {
  const start = seed % 2;
  const count = { swaps: 0, plans: 0, matches: 0, large: 0, huge: 0, powers: 0 };
  let s = setup({ seed: `balance-${seed}`, options: { health, arena }, startingSeat: start }), seconds = 25, turn = -1, health0;
  while (!isOver(s) && s.last.n < 4000) {
    if (s.turns !== turn) { turn = s.turns; health0 = healthOf(s); }
    const a = player === 'site' && s.phase === 'battle' ? bot(s, s.turn, { random }).action : decide(s, (id) => style[id], random), next = reduce(s, a, { seat: s.turn, now: 0 });
    if (next === s) throw new Error(`the bot tried something illegal: ${JSON.stringify(a)}`);
    const plan = a.type === 'swap' && next.last.steps[1]?.t !== 'clear';
    if (a.type !== 'pick') seconds += PACE[plan ? 'plan' : a.type] ?? 0;
    if (a.type === 'swap') { count.swaps++; if (plan) count.plans++; }
    for (const e of next.last.steps) if (e.t === 'clear' && e.by === 'match') { count.matches++; const most = Math.max(...e.groups.map((g) => g[1].length)); if (most >= LARGE) count.large++; if (most > LARGE) count.huge++; }
    count.powers += next.last.steps.filter((e) => e.t === 'power').length;
    s = next;
  }
  return { arena: s.arena, winner: s.winner, starter: 1 - start, teams: s.players.map((p) => p.team), turns: s.turns, seconds: seconds + s.turns * PACE.turn, count, left: s.winner === null ? 0 : s.players[s.winner].hp, stood: s.winner === null ? 0 : health0[1 - s.winner] };
}

// ---------------------------------------------------------------- many games

function batch({ from, to, health, arena, player, styles, seed }) {
  let x = seed;
  const random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const all = [];
  for (let g = from; g < to; g++) {
    const style = Object.fromEntries(IDS.map((id) => { const from = styles[id] ?? STYLES; return [id, from[Math.floor(random() * from.length)]]; }));
    const { teams, ...r } = play(g, { health, arena, player, style, random });
    all.push({ ...r, teams: teams.map((t) => t.map((m) => ({ id: m.id, evolved: m.evolved, style: style[m.id] }))) });
  }
  return all;
}
if (!isMainThread && workerData?.balance) parentPort.postMessage(batch(workerData)); // others load this file in workers of their own

const spread = (games, workers, options) => Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok, fail) => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { balance: true, ...options, from: options.start + Math.floor((games * i) / workers), to: options.start + Math.floor((games * (i + 1)) / workers), seed: options.start + i + 1 } });
  w.once('message', ok); w.once('error', fail);
}))).then((parts) => parts.flat());

/** How often a battle ended in one turn, although the loser had almost all of its health as that turn began (`stood`), and for whom most often. */
export function suddenly(battles) {
  const each = {}, end = battles.filter((r) => r.winner !== null);
  for (const { winner, stood, teams } of end) for (const m of teams[winner]) { const x = each[m.id ?? m] ??= [0, 0]; x[0] += stood >= 0.75; x[1]++; }
  const most = Object.entries(each).map(([id, [n, of]]) => [id, n / of]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `beaten in one turn from 75 % of the health or more: ${percent(end.filter((r) => r.stood >= 0.75).length, end.length).trim()} of the battles. Of the wins with ${most.map(([id, x]) => `${id} ${(100 * x).toFixed(0)} %`).join(', ')}`;
}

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

export async function measure({ games = 20000, workers = 3, health = 'normal', arena, player } = {}) {
  // First every monster is played in all styles, then in the best one, and in every other that does about equally well. The bot of the site has only one.
  const trial = player === 'site' ? {} : tally(await spread(TRIAL, workers, { start: 0, health, arena, styles: {} }), (m) => `${m.id} ${m.style}`);
  const rate = (k) => (trial[k] ? trial[k].won / trial[k].of : 0);
  const styles = Object.fromEntries(IDS.map((id) => { const best = Math.max(...STYLES.map((x) => rate(`${id} ${x}`))); return [id, STYLES.filter((x) => best - rate(`${id} ${x}`) < 0.04)]; }));
  const results = await spread(games, workers, { start: 1e6, health, arena, player, styles });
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
  row('set off per turn', (list) => (mean(list, (r) => r.count.powers) / mean(list, (r) => r.turns)).toFixed(2));
  row('games', (list) => list.length);
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const arg = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
  const began = Date.now(), only = arg('only', '').split(',').filter(Boolean);
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // whatever else runs on this PC goes first
  const { results, styles, trial } = await measure({ games: Number(arg('games', 20000)), workers: Math.min(3, Number(arg('workers', 3))), health: arg('health', 'normal'), arena: arg('arena'), player: arg('player') });
  const each = tally(results, (m) => m.id), grown = [1, LAST_FORM].map((form) => tally(results, (m) => (m.evolved >= form ? m.id : null)));
  console.log(`monster      wins      played as        (${STYLES.join(' / ')})            evolves  wins then     twice  wins then`);
  const order = IDS.slice().sort((a, b) => each[b].won / each[b].of - each[a].won / each[a].of);
  for (const id of order) {
    const t = each[id], tried = STYLES.map((k) => trial[`${id} ${k}`] ?? { won: 0, of: 0 });
    console.log(`${id.padEnd(11)} ${percent(t.won, t.of)}  ${(arg('player') === 'site' ? 'by the site' : styles[id].join(', ')).padEnd(15)} (${tried.map((x) => percent(x.won, x.of)).join(' /')})   ${grown.map((f) => `${percent(f[id]?.of ?? 0, t.of)}  ${percent(f[id]?.won ?? 0, f[id]?.of ?? 0)}`).join('   ')}${t.won / t.of < 0.44 || t.won / t.of > 0.58 ? '   <- outside 44-58 %' : ''}`);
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
  console.log(suddenly(results));
  const all = (k) => results.reduce((a, r) => a + r.count[k], 0), share = (a, b) => `${((100 * all(a)) / all(b)).toFixed(0)} %`;
  console.log(`swaps that only prepare the next one ${share('plans', 'swaps')}, matches of four or more ${share('large', 'matches')}, of five or more ${share('huge', 'matches')}`);
  byArena(results, order);
  console.log(`\n${n} games in ${((Date.now() - began) / 1000).toFixed(0)} s. ${COLOURS.length} colours, ${IDS.length} monsters.`);
}
