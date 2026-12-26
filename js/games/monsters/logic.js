// Monster Match rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// Actions: { type: 'pick', id }                 while choosing monsters
//          { type: 'swap', a, b }               two neighbouring cells, whether that matches anything or not
//          { type: 'fire', m, k }               monster m (0 or 1) uses its quick (0) or big (1) move
//          { type: 'evolve', m }                for berries and mostly a swap, up to twice. The second time the reward of the arena comes with it, and
//                                               after that they buy the reward alone
//          { type: 'end' }
//
// One action resolves completely: falling gems, chain reactions, effects, and the start of the next turn.
// `last.steps` tells the view what happened, in order. Every step carries the values it leads to:
//   clear   { by, groups: [[gem, cells]], gain: [[m, gem, n]], berries, chain, board }     by: 'match' or the pattern of a move
//   swap {a, b, board}   paint {gem, cells, board}   ice {cells, board}   thaw {board}   renew {board}
//   fire {m, k, id, evolved}   echo {id, k}   evolve {m, id, form}   redeem {m, id}
//   every {m, id}: what a last form brings follows, when it evolves and at the start of every turn of its own. It is no attack, whatever it does
//   hit {seat, n, block, hp, shield, why}   heal {seat, n, hp}   max {seat, n, hp, max}   shield {seat, n, shield}
//   steal {n, berries: [mine, theirs]}   drain {lost: [[m, gem, n]]}   fill {m, charge}   charge {gain: [[m, gem, n]]}
//   status {seat, key, n}   swaps {n, left}   fade {lost: [[m, gem, n]]}: more charge than anybody keeps
//   turn {seat, swaps, again, race, rest, status: [of seat 0, of seat 1]}: with what is running as the turn begins
//   race {seat, n}: so far in the race of the arena   won {seat}: the first to be there, and nothing counts until the other one's turn
//   reward {}: the arena gives its reward. Every step of what it gives, now or as the prize of its race, has `arena: true`
//
// `log` remembers the turns for the history panel, oldest first. It is written from the same steps, see `book()`:
//   { n, seat, gems: { F: 6 }, burn, acts: [{ kind: 'fire' | 'evolve' | 'redeem' | 'every' | 'match' | 'won', id, k, evolved, dmg, heal, shield, signs: [[key, n]] }] }
//   Zeros are left out. `evolved`: the form that made the move, or the one that came out. `heal` is what the act did to one's own health, so it
//   can be negative. A key is a status, 'steal', 'drain', 'ice', 'charge', 'swaps', 'gems' or the letter gems have turned into. 'match': all rewards
//   for matches of that turn. 'won': the race of the arena and its prize.
import { createRng } from '../../core/rng.js';
import { ARENA_IDS, homeOf, isArena, keepsCharge, moreHealth, raceOf, rewardOf, swapsToGrow } from './arenas.js';
import { BERRY, CELLS, GEMS, ICE, canSwap, collapse, decode, encode, gemAt, isDead, isFrozen, matches, newBoard, swapped, swaps } from './board.js';
import { EFFECTS, kindOf } from './effects.js';
import { RACES } from './races.js';
import { IDS, LAST_FORM, ROSTER, effectsOf, isMonster, priceOf } from './roster.js';

export const HEALTH = { short: 110, normal: 170, long: 230 };
export const SWAPS = 2;
export const START_SWAPS = 1;    // in the very first turn, because whoever has it is ahead
export const HEAD_START = 10;    // extra health for whoever moves second, for the same reason
export const EVOLVE_COST = 4;    // berries, for the reward of the arena as well
export const FIRST_STRIKE = 8;   // extra damage for the first hit of every turn
export const REWARD_FROM = 5;    // so many gems at once get it, too
const OFFER = 6, MIN_COLOURS = 4;
const BERRY_SHARE = 1 / 6;       // of all new gems
export const RED_MOON = 30;      // from this turn on every attack deals double damage, so that no battle lasts all night
export const MAX_SHIELD = 40;
/** What can be running for a player, see `setup()`. */
export const STATUS = ['next', 'rage', 'burning', 'slow', 'haste', 'held', 'again', 'double'];
const MAX_CHAIN = 40, MAX_LOG = 60;

// ---------------------------------------------------------------- chance: a generator small enough to live in the state

function draw(s) {
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const freshGem = (s) => { const x = draw(s); return x < BERRY_SHARE ? GEMS.length - 1 : Math.floor(((x - BERRY_SHARE) / (1 - BERRY_SHARE)) * (GEMS.length - 1)); };

// ---------------------------------------------------------------- picking

function offer(rng) {
  for (;;) {
    const ids = rng.shuffle(IDS).slice(0, OFFER);
    const colours = new Set(ids.flatMap((id) => (ROSTER[id].gems.length > 2 ? [] : ROSTER[id].gems))); // one that takes everything does not count
    if (colours.size >= MIN_COLOURS) return ids;
  }
}

/** First one, then two for the other player, then the last one. */
export const pickOrder = (first) => [first, 1 - first, 1 - first, first];
export const picksMade = (state) => state.players[0].team.length + state.players[1].team.length;

export function setup({ seed, options, startingSeat = 0 }) {
  const rng = createRng(seed), hp = Object.hasOwn(HEALTH, options?.health) ? HEALTH[options.health] : HEALTH.normal;
  const player = () => ({
    hp, max: hp, shield: 0, berries: 0, team: [],
    next: 0, rage: 0,          // extra damage of every hit: of the next attack, of all attacks
    burning: 0, burn: 0,       // turns left on fire, and the damage of each
    slow: 0, haste: 0, held: 0, again: 0, double: 0, // fewer swaps next turn; turns with one more; turns without moves; another turn; double gems
    hurt: 0, past: [],         // health lost since the enemy's last turn began, and health at the start of my last turns
  });
  return {
    rng: rng.int(4294967296),
    phase: 'pick', // pick | battle | over
    first: startingSeat === 1 ? 1 : 0, turn: startingSeat === 1 ? 1 : 0,
    offer: offer(rng),
    arena: isArena(options?.arena) ? options.arena : rng.pick(ARENA_IDS),
    players: [player(), player()],
    board: '', swaps: 0,
    fresh: 1, overtime: 0,        // whether the first hit of this turn is still to come; whether this is an extra turn, which cannot bring another
    race: [0, 0], rest: 0,        // how far both are in the race of the arena; after a prize it rests until the turn goes to the other player
    iceFor: null, lastMove: null, // whose turn melts the ice; the last attack, for Encore
    turns: 0, winner: null, log: [],
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0, steps: [] },
  };
}

function pick(s, id) {
  if (!s.offer.includes(id) || !isMonster(id) || s.players.some((p) => p.team.some((m) => m.id === id))) return false;
  s.players[s.turn].team.push({ id, evolved: 0, used: 0, charge: Object.fromEntries(ROSTER[id].gems.map((g) => [g, 0])) });
  s.last.id = id;
  const made = picksMade(s);
  if (made < 4) { s.turn = pickOrder(s.first)[made]; return true; }
  s.players.forEach((p, seat) => { const more = moreHealth(s.arena) + (seat === s.first ? HEAD_START : 0); p.hp += more; p.max += more; }); // the second picker moves first
  s.board = encode(newBoard(() => freshGem(s)));
  s.phase = 'battle';
  begin(s, 1 - s.first);
  return true;
}

// ---------------------------------------------------------------- turns

const note = (s, t, values) => { s.last.steps.push({ t, ...values }); };

function hurt(s, player, n, { pierce = false, why = 'move' } = {}) {
  const block = pierce ? 0 : Math.min(player.shield, n), lost = Math.min(player.hp, n - block);
  player.shield -= block;
  player.hp -= lost;
  if (why !== 'self') player.hurt += lost;
  const seat = s.players.indexOf(player);
  note(s, 'hit', { seat, n, block, hp: player.hp, shield: player.shield, why });
  if (player.hp === 0) { s.winner = 1 - seat; s.phase = 'over'; }
}

const thaw = (s) => { s.iceFor = null; if (/[a-z]/.test(s.board)) { s.board = s.board.toUpperCase(); note(s, 'thaw', { board: s.board }); } };

function begin(s, seat, again = false) {
  const me = s.players[seat], foe = s.players[1 - seat];
  s.turn = seat;
  s.turns++;
  s.fresh = 1;
  s.overtime = again ? 1 : 0;
  if (!again) s.rest = 0;
  if (RACES[raceOf(s.arena)?.by]?.oneTurn) s.race = [0, 0];
  s.swaps = s.turns === 1 ? START_SWAPS : Math.max(1, SWAPS - me.slow + (me.haste ? 1 : 0));
  me.slow = 0;
  if (me.haste) me.haste--;
  me.past = [...me.past.slice(-4), me.hp];
  foe.hurt = 0;
  const fire = me.burning ? me.burn : 0;
  if (fire) me.burning--;
  note(s, 'turn', { seat, swaps: s.swaps, again, race: s.race, rest: s.rest, status: s.players.map((p) => Object.fromEntries(STATUS.map((k) => [k, p[k]]))) });
  if (fire) hurt(s, me, fire, { why: 'burn' });
}

/** What the last forms bring as a turn of theirs begins: both at once, and only then gems match. */
function rise(s) {
  const last = s.players[s.turn].team.filter((mon) => mon.evolved === LAST_FORM);
  if (s.phase === 'over' || !last.length) return;
  const c = turn(s), from = s.last.steps.length;
  for (const mon of last) if (!c.over) c.every(mon);
  c.settle();
  c.race(from);
  c.keep();
}

/** So much charge a monster keeps when the turn ends, of every colour: the price of its dearer move, or a multiple of that. */
export const mostOf = (arena, id) => Object.fromEntries(Object.entries(ROSTER[id].full).map(([g, n]) => [g, n * keepsCharge(arena)]));
/** Full is full: what it has beyond that, as { F: 3 }, is gone then. */
export const surplus = (arena, { id, charge }) => Object.fromEntries(Object.entries(mostOf(arena, id)).filter(([g, n]) => charge[g] > n).map(([g, n]) => [g, charge[g] - n]));
function fade(s, { team }) {
  const lost = team.flatMap((mon, m) => Object.entries(surplus(s.arena, mon)).map(([g, n]) => { mon.charge[g] -= n; return [m, g, n]; }));
  if (lost.length) note(s, 'fade', { lost });
}

function pass(s) {
  const me = s.players[s.turn], again = me.again > 0;
  me.double = 0;
  fade(s, me);
  if (me.held) me.held--;
  me.again = 0;
  if (s.iceFor === s.turn) thaw(s);
  begin(s, again ? s.turn : 1 - s.turn, again);
  rise(s);
}

/** Would nothing at all happen? */
export const idle = (effects, c) => effects.every((e) => EFFECTS[kindOf(e)].idle?.(c, e));

/** The turn in progress, as effects.js sees it. `cells` is the board as numbers until `done()` writes it back. */
function turn(s) {
  const me = s.players[s.turn], foe = s.players[1 - s.turn];
  let bonus = null, chain = 0, settling = false, why = 'arena'; // `bonus`: what every hit of this attack gets on top; `why`: whom damage comes from that is no attack

  const c = {
    s, me, foe, mon: null, cells: decode(s.board),
    get over() { return s.phase === 'over'; },
    r: (n) => Math.floor(draw(s) * n),
    /** Up to n different cells that pass the test, in random order. */
    some(n, test) {
      const from = [];
      for (let i = 0; i < CELLS; i++) if (test(i)) from.push(i);
      for (let i = 0; i < Math.min(n, from.length); i++) { const j = i + c.r(from.length - i); [from[i], from[j]] = [from[j], from[i]]; }
      return from.slice(0, n);
    },

    // ---- players
    strike(n, how) {
      if (why === 'every') return c.blast(n);
      if (bonus === null) { bonus = me.next + me.rage; if (me.next) c.status(me, 'next', 0); }
      const first = s.fresh ? FIRST_STRIKE : 0;
      s.fresh = 0;
      hurt(s, foe, (n + bonus + first) * (s.turns >= RED_MOON ? 2 : 1), how);
    },
    hurt: (player, n) => { if (!c.over) hurt(s, player, n, { why: 'self' }); },
    blast: (n) => hurt(s, foe, n, { why }),
    mend(n) {
      const got = Math.min(n, me.max - me.hp);
      if (got <= 0) return;
      me.hp += got;
      note(s, 'heal', { seat: s.turn, n: got, hp: me.hp });
    },
    grow(n) { me.max += n; me.hp += n; note(s, 'max', { seat: s.turn, n, hp: me.hp, max: me.max }); },
    guard(n) { const was = me.shield; me.shield = Math.min(MAX_SHIELD, was + n); note(s, 'shield', { seat: s.turn, n: me.shield - was, shield: me.shield }); },
    status(player, key, n) { player[key] = n; note(s, 'status', { seat: s.players.indexOf(player), key, n }); },
    swaps(n) { s.swaps += n; note(s, 'swaps', { n, left: s.swaps }); },
    steal(want) {
      const n = Math.min(want, foe.berries);
      foe.berries -= n;
      me.berries += n;
      note(s, 'steal', { n, berries: [me.berries, foe.berries] });
    },
    /** Takes charge from the enemy: all of it, or so much, always from where there is most of it. */
    drain(want) {
      const lost = [], stock = foe.team.flatMap((mon, m) => Object.keys(mon.charge).map((g) => [m, g]));
      const take = ([m, g], n) => { foe.team[m].charge[g] -= n; const same = lost.find((l) => l[0] === m && l[1] === g); if (same) same[2] += n; else lost.push([m, g, n]); };
      const has = ([m, g]) => foe.team[m].charge[g];
      if (want === 'all') for (const at of stock) { if (has(at) > 0) take(at, has(at)); }
      else for (let i = 0; i < want; i++) { const top = stock.reduce((a, b) => (has(b) > has(a) ? b : a)); if (has(top) > 0) take(top, 1); }
      note(s, 'drain', { lost });
    },
    /** Enough for either move. Whatever it has beyond that stays. */
    fill() {
      const { charge, id } = c.mon;
      for (const [g, n] of Object.entries(ROSTER[id].full)) charge[g] = Math.max(charge[g], n);
      note(s, 'fill', { m: me.team.indexOf(c.mon), charge: { ...charge } });
    },
    /** So much for each of my monsters, one by one to whatever it lacks the most. */
    charge(n) {
      const gain = me.team.flatMap(({ id, charge }, m) => {
        const { full } = ROSTER[id], got = {};
        for (let i = 0; i < n; i++) { const [g] = Object.keys(full).sort((x, y) => charge[x] / full[x] - charge[y] / full[y]); charge[g]++; got[g] = (got[g] ?? 0) + 1; }
        return Object.entries(got).map(([g, k]) => [m, g, k]);
      });
      note(s, 'charge', { gain });
    },

    // ---- moves
    run(effects) { for (const e of effects) { if (c.over) break; EFFECTS[kindOf(e)].run(c, e); } },
    /** What the last form of a monster brings. Whoever calls this has to settle the gems. */
    every(mon) {
      c.mon = mon;
      note(s, 'every', { m: me.team.indexOf(mon), id: mon.id });
      settling = true;
      why = 'every';
      c.run(ROSTER[mon.id].every);
      settling = false;
      why = 'arena';
    },
    echo() { if (!s.lastMove) return; note(s, 'echo', { id: s.lastMove.id, k: s.lastMove.k }); c.run(effectsOf(s.lastMove, s.lastMove.k)); },
    /** The arena gives something. If that changes gems, whoever calls this has to settle them. */
    give(effects) {
      const was = settling, from = s.last.steps.length;
      settling = true;
      c.run(effects);
      settling = was;
      for (const e of s.last.steps.slice(from)) e.arena = true;
    },
    /** Its reward, for a match or for berries. */
    reward() {
      const effects = rewardOf(s.arena);
      if (idle(effects, c)) return;
      note(s, 'reward', {});
      c.give(effects);
    },
    /** Its race: counts what this action has done, or its steps from `from` on. Whoever has enough gets the prize, and nothing counts any more until the turn goes to the other one. */
    race(from = 0) {
      const race = raceOf(s.arena), seat = s.turn;
      if (!race || s.rest || c.over) return;
      const n = s.last.steps.slice(from).reduce((sum, e) => sum + RACES[race.by].count(e, seat), 0), have = [0, 1].map((i) => Number(s.race?.[i]) || 0);
      if (!n) return;
      have[seat] += n;
      if (have[seat] < race.n) { s.race = have; note(s, 'race', { seat, n: have[seat] }); return; }
      s.race = [0, 0];
      s.rest = 1;
      note(s, 'won', { seat });
      c.give(race.prize);
      c.settle();
    },

    // ---- the board
    board(t, values) { note(s, t, { ...values, board: encode(c.cells) }); },
    /** Gems leave the board and count for whoever's turn it is, whatever took them. */
    collect(groups, by) {
      const gain = [], home = homeOf(s.arena);
      let berries = 0;
      for (const { gem, cells } of groups) {
        const n = cells.length * (by === 'match' ? 1 + (me.double ? 1 : 0) + (gem === home ? 1 : 0) : 1); // what a move collects counts once: more would pay for the same move again and again
        me.team.forEach(({ charge }, m) => { for (const g of gem === '*' ? Object.keys(charge) : [gem]) if (g in charge) { charge[g] += n; gain.push([m, g, n]); } });
        if (gem === BERRY || gem === '*') berries += n;
      }
      me.berries += berries;
      c.cells = collapse(c.cells, groups.flatMap((g) => g.cells), () => freshGem(s));
      c.board('clear', { by, groups: groups.map((g) => [g.gem, g.cells]), gain, berries, chain: chain++ });
    },
    remove(cells, by) {
      const groups = new Map();
      for (const i of cells) { const gem = gemAt(c.cells, i); if (!groups.has(gem)) groups.set(gem, []); groups.get(gem).push(i); }
      c.collect([...groups].map(([gem, at]) => ({ gem, cells: at })), by);
      c.settle();
    },
    /** Matches vanish, gems fall, new matches form, until nothing moves any more. */
    settle() {
      if (settling) return;
      settling = true;
      for (let i = 0; i < MAX_CHAIN && !c.over; i++) {
        const groups = matches(c.cells);
        if (!groups.length) break;
        c.collect(groups, 'match');
        const size = Math.max(...groups.map((g) => g.cells.length));
        if (size >= 4) c.swaps(1);
        if (size >= REWARD_FROM) c.reward();
      }
      settling = false;
    },

    /** Writes the board back. One without a match is somebody's plan, so new gems come only when not even two swaps could match anything. Ice melts before that. */
    keep() {
      const dead = !c.over && isDead(c.cells);
      if (dead && isDead(c.cells.map((x) => (isFrozen(x) ? x - ICE : x)))) { c.cells = newBoard(() => freshGem(s)); c.board('renew'); }
      s.board = encode(c.cells);
      if (dead) thaw(s);
    },
    /** The end of an action. The turn passes by itself when there is nothing left to do: no swap, no move, and no evolution that takes no swap. */
    done() {
      c.race();
      c.keep();
      if (!c.over && s.swaps === 0 && !me.team.some((_, m) => canFire(s, m, 0) || canFire(s, m, 1) || canGrow(s, m))) pass(s);
      return true;
    },
  };
  return c;
}

// ---------------------------------------------------------------- what whoever's turn it is may do

export function canFire(s, m, k) {
  const me = s.players[s.turn], mon = me.team[m];
  if (s.phase !== 'battle' || !mon || (k !== 0 && k !== 1) || me.held || !priceOf(mon, k)) return false;
  return !idle(effectsOf(mon, k), { s, me, foe: s.players[1 - s.turn] });
}
/** 'evolve', 'redeem' or null. */
export function canGrow(s, m) {
  const me = s.players[s.turn], mon = me.team[m];
  if (s.phase !== 'battle' || !mon || s.swaps < swapsToGrow(s.arena) || me.berries < EVOLVE_COST) return null;
  if (mon.evolved < LAST_FORM) return 'evolve';
  return idle(rewardOf(s.arena), { s, me, foe: s.players[1 - s.turn] }) ? null : 'redeem';
}

/** Adds what just happened to the history. */
function book(s) {
  const log = s.log.slice(-MAX_LOG), copy = (t) => ({ ...t, gems: { ...t.gems }, acts: t.acts.map((a) => ({ ...a })) });
  if (log.length) log[log.length - 1] = copy(log.at(-1));
  let turn = log.at(-1) ?? { gems: {}, acts: [] }, act = null, reward = null; // the last two: what the steps of a move, and those from the arena, belong to
  const row = (kind, more) => { const a = { kind, ...more }; turn.acts.push(a); return a; };
  for (const [i, e] of s.last.steps.entries()) {
    const own = e.arena ? reward : act;
    const add = (key, n) => { if (own && n) own[key] = (own[key] ?? 0) + n; };
    const sign = (key, n) => { // older states still hold the same list, so it is never changed in place
      const list = own?.signs ?? [], same = e.arena ? list.findIndex(([k]) => k === key) : -1;
      if (own && n) own.signs = same < 0 ? [...list, [key, n]] : list.with(same, [key, e.t === 'status' ? n : list[same][1] + n]); // a status counts together what it has come to
    };
    if (e.t === 'turn') { turn = { n: s.turns, seat: e.seat, gems: {}, acts: [] }; act = null; log.push(turn); }
    else if (e.t === 'fire') act = row(e.t, { id: e.id, k: e.k, ...(e.evolved ? { evolved: e.evolved } : {}) });
    else if (e.t === 'evolve') act = row(e.t, { id: e.id, evolved: e.form });
    else if (e.t === 'redeem') act = row(e.t, { id: e.id });
    else if (e.t === 'every') act = act?.kind === 'evolve' ? act : row(e.t, { id: e.id });
    else if (e.t === 'reward') reward = ['redeem', 'evolve'].includes(s.last.steps[i - 1]?.t) ? act : turn.acts.find((a) => a.kind === 'match') ?? row('match');
    else if (e.t === 'won') reward = row('won');
    else if (e.t === 'clear') {
      for (const [gem, cells] of e.groups) turn.gems[gem] = (turn.gems[gem] ?? 0) + cells.length;
      if (e.by !== 'match' && act?.kind === 'every') sign('gems', e.groups.reduce((n, [, cells]) => n + cells.length, 0));
    }
    else if (e.t === 'hit') { if (e.why === 'burn') turn.burn = e.n; else if (e.why === 'self') add('heal', -e.n); else add('dmg', e.n); }
    else if (e.t === 'heal' || e.t === 'max') add('heal', e.n);
    else if (e.t === 'shield') add('shield', e.n);
    else if (e.t === 'steal') sign('steal', e.n);
    else if (e.t === 'drain') sign('drain', e.lost.reduce((n, l) => n + l[2], 0));
    else if (e.t === 'ice') sign('ice', e.cells.length);
    else if (e.t === 'paint' && own?.kind !== 'fire') sign(e.gem, e.cells.length);
    else if (e.t === 'swaps' && s.last.steps[i - 1]?.t !== 'clear' && own?.kind !== 'fire') sign('swaps', e.n); // not those for a match of four
    else if (e.t === 'charge') sign('charge', e.gain.reduce((n, g) => n + g[2], 0));
    else if (e.t === 'status' && !(e.key === 'next' && !e.n)) sign(e.key, e.n);
  }
  s.log = log.slice(-MAX_LOG);
}

/** Every legal action, for tests and bots. */
export function legal(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'pick') return s.offer.filter((id) => !s.players.some((p) => p.team.some((m) => m.id === id))).map((id) => ({ type: 'pick', id }));
  return [
    ...(s.swaps > 0 ? swaps(decode(s.board)).map(([a, b]) => ({ type: 'swap', a, b })) : []),
    ...[0, 1].flatMap((m) => [0, 1].filter((k) => canFire(s, m, k)).map((k) => ({ type: 'fire', m, k }))),
    ...[0, 1].filter((m) => canGrow(s, m)).map((m) => ({ type: 'evolve', m })),
    { type: 'end' },
  ];
}

// ---------------------------------------------------------------- actions

function swap(s, a, b) {
  const inside = (i) => Number.isInteger(i) && i >= 0 && i < CELLS;
  if (s.swaps < 1 || !inside(a) || !inside(b) || !canSwap(decode(s.board), a, b)) return false;
  const c = turn(s);
  s.swaps--;
  c.cells = swapped(c.cells, a, b);
  c.board('swap', { a, b });
  c.settle();
  return c.done();
}

function fire(s, m, k) {
  if (!canFire(s, m, k)) return false;
  const c = turn(s), mon = c.mon = c.me.team[m], { id, evolved, used } = mon;
  for (const [g, n] of Object.entries(priceOf(mon, k))) mon.charge[g] -= n;
  note(s, 'fire', { m, k, id, evolved });
  const effects = effectsOf(mon, k);
  c.run(effects);
  if (effects.some((e) => e.grow)) mon.used++;
  if (effects.some((e) => e.hit)) s.lastMove = { id, k, evolved, used }; // attacks only: Encore is not to bring turns like Overtime, and an attack ends the match some time
  return c.done();
}

/** For berries, and in most arenas a swap. The first time brings something once, the second time the reward of the arena and something for every turn. */
function evolve(s, m) {
  const how = canGrow(s, m);
  if (!how) return false;
  const c = turn(s), mon = c.mon = c.me.team[m];
  s.swaps -= swapsToGrow(s.arena);
  c.me.berries -= EVOLVE_COST;
  if (how === 'evolve') note(s, 'evolve', { m, id: mon.id, form: ++mon.evolved }); else note(s, 'redeem', { m, id: mon.id });
  if (how === 'evolve' && mon.evolved < LAST_FORM) c.run(ROSTER[mon.id].evolve);
  else {
    c.reward();
    if (how === 'evolve' && !c.over) c.every(mon);
    c.settle();
  }
  return c.done();
}

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, { seat }) {
  if (state.phase === 'over' || seat !== state.turn || !action || typeof action !== 'object') return state;
  const s = {
    ...state,
    players: state.players.map((p) => ({ ...p, team: p.team.map((m) => ({ ...m, charge: { ...m.charge } })) })),
    last: { n: state.last.n + 1, type: action.type, seat, steps: [] },
  };
  let ok = false;
  if (s.phase === 'pick') ok = action.type === 'pick' && pick(s, action.id);
  else if (action.type === 'swap') ok = swap(s, action.a, action.b);
  else if (action.type === 'fire') ok = fire(s, action.m, action.k);
  else if (action.type === 'evolve') ok = evolve(s, action.m);
  else if (action.type === 'end') { pass(s); ok = true; }
  if (!ok) return state;
  book(s);
  return s;
}

export const view = (state) => state;
export const isOver = (state) => state.phase === 'over';
