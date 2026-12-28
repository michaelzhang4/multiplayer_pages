// Monster Match rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// Actions: { type: 'pick', id }                 while choosing monsters
//          { type: 'swap', a, b }               two neighbouring cells, whether that matches anything or not
//          { type: 'fire', m, k }               monster m (0 or 1) uses its quick (0) or big (1) move
//          { type: 'evolve', m }                for berries and a swap, up to twice
//          { type: 'end' }
//
// One action resolves completely: falling gems, chain reactions, effects, and the start of the next turn.
// `last.steps` tells the view what happened, in order. Every step carries the values it leads to:
//   clear   { by, groups: [[gem, cells]], gain: [[m, gem, n]], berries, chain, board }     by: 'match' or the pattern of a move. For matches also `matched`: so many there
//     were in this turn by now. By 'eaten': nobody gets anything out of them, so `gain` is empty and `berries` 0
//   swap {a, b, board}   paint {gem, cells, by, board}: by 'bottom' if it is only for the lowest row
//   renew {board}: nothing could be matched any more, so all gems are new
//   ice {cells, board}   thaw {cells, board}: its time is over. Whose ice it is stands in the state: `frost`. A deep freeze is a `clear` by 'ice' that
//     is `whole`, right behind `turn`: all of it has shattered by itself, see `gifts()`
//   fire {m, k, id, evolved, used, paid}: `paid` is what it really cost, `used` how often it was used before   echo: the attack that is repeated, see `lastMove`
//   evolve {m, id, form}, then what it brings once, then `every`, and only after all of that gems match
//   every {m, id, form}: what this form brings every turn follows, when it evolves and at the start or at the end of every turn of its own. It is no attack, whatever it does
//   hit {seat, n, block, hp, shield, why, stopped, saved, at}: why: 'move' for every strike of an attack, 'spikes' right behind it for what it costs whoever strikes, 'self'
//     for health that is paid, 'burn' at the start of a turn, 'arena', 'every', 'zap' for a match, right behind its `clear`: `at` is a cell of it.
//     `stopped`: a strike that does nothing, because a bridge was up. What a strike brings follows behind it, and gems match after the last one
//     `saved`: that would have been the end, but there was a last stand. Then comes   stand {seat, n, hp}: back with so much health. The sign is gone
//   heal {seat, n, hp, food}: `food` if it comes from berries   max {seat, n, hp, max}   shield {seat, n, shield}
//   shoot {n, spikes}: so many spikes fly off, and so many are left. The hit they make follows. If there are none, there is no such step
//   steal {n, berries: [mine, theirs]}   drain {lost: [[m, gem, n]], got: [[m, gem, n]]}: `got` if it is stolen: what mine have kept of it
//   charge {gain: [[m, gem, n]], cells}: `cells` are the gems it comes from, if any. They stay
//   status {seat, key, n}: what it has come to. For burn and spikes that are new also `add`: how many came, and `from`: 'berries' or 'hit' if burn comes from one of these,
//     'grow' if the pile gets larger by itself at the start of a turn, 'swap' for spikes that a swap has given to the other side, right behind that `swap`
//   used {m, n}: so many uses in a row its move has now, for one that grows with them. 0 if a turn ends without it
//   swaps {n, left}
//   fade {lost: [[m, gem, n]]}: more charge than a monster keeps
//   turn {seat, swaps, less, again, status: [of seat 0, of seat 1]}: with what is running as the turn begins. Burn is what it was before it hurts. `less`: swaps that
//     anchors have taken. Somebody without any swap or move has no turn: then the next `turn` follows
//   power {at, size}: a match of so many gems at that cell has set off the arena. Every step of what it does then has `arena: true`
//
// `log` remembers the turns for the history panel, oldest first. It is written from the same steps, see `book()`:
//   { n, seat, gems: { F: 6 }, burn, zap, fed, heat, acts: [{ kind: 'fire' | 'evolve' | 'every' | 'power' | 'ice' | 'stand', id, k, evolved, seat, dmg, heal, shield, times, signs: [[key, n]] }] }
//   Zeros are left out. `evolved`: the form that made the move, the one that came out, or the one that brings it every turn. `heal` is what the act did
//   to one's own health, so it can be negative. A key is a status, 'steal', 'drain', 'rob', 'ice', 'charge', 'swaps', 'gems' or the letter gems have turned into.
//   'power': all that the arena did in that turn, for `times` matches. 'ice': it has shattered by itself. 'stand': the last stand of `seat`, which brought `heal`. `fed`: health from berries, `heat`: burn
//   from them, `zap`: damage from matches after a swap, `ticks`: spikes that the other side got for the swaps.
import { createRng } from '../../core/rng.js';
import { ARENA_IDS, isArena, keepsCharge, powerOf } from './arenas.js';
import { BERRY, CELLS, GEMS, ICE, LARGE, SWAPS, THIN, canSwap, collapse, decode, encode, gemAt, isDead, isFrozen, matches, matching, melted, newBoard, swapped, swaps } from './board.js';
import { EFFECTS, MAX_BURN, attacks, counted, depends, kindOf, standsWith } from './effects.js';
import { IDS, LAST_FORM, ROSTER, effectsOf, everyOf, isMonster, priceOf, repeatOf, roomOf, storeOf } from './roster.js';

export const HEALTH = { short: 140, normal: 210, long: 280 };
export { LARGE, SWAPS };
export const START_SWAPS = 1;    // in the very first turn, because whoever has it is ahead
export const USES = 2;           // so often each move can be used in a turn, because some of them pay for themselves. Infinity would be no limit
export const EVOLVE_COST = [3, 6]; // berries, for its first evolution and for its second. Each takes a swap as well
export const BERRY_HEALS = 2;    // health for every berry, once both monsters have their last form
export const FIRST_STRIKE = 8;   // extra damage for the first hit of every turn
const OFFER = 6, MIN_COLOURS = 4;
const BERRY_SHARE = 1 / 6;       // of all new gems
export const RED_MOON = 30;      // from this turn on every attack deals double damage, so that no battle lasts all night
/** What can be running for a player, see `setup()`. */
export const STATUS = ['next', 'rage', 'sparks', 'zaps', 'spikes', 'ticks', 'bridge', 'stand', 'firm', 'burn', 'grows', 'hot', 'slow', 'held', 'again', 'double'];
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
    next: 0, rage: 0, sparks: 0, // what every hit has on top: damage for the next attack, for all attacks, and burn
    zaps: 0,                   // damage from every match of four or more, and from every one that falls by itself
    spikes: 0, ticks: 0,       // what every hit of the enemy costs it, and how many more of them there are for every swap it makes
    bridge: 0,                 // whether its first hit of a turn does nothing: 1, or 2 once that hit has come
    stand: 0, firm: 0,         // a last stand that is still to come, with so many per cent of the health; whether the ice stays
    burn: 0, grows: 0, hot: 0, // damage at the start of the next turn; one less every turn after that, or so many more; burn from every berry it collects
    slow: 0, held: 0, again: 0, double: 0, // fewer swaps next turn; turns without moves; another turn; double gems
    matched: 0,                // matches in this turn
    gained: 0,                 // maximum health from this battle
  });
  return {
    rng: rng.int(4294967296),
    phase: 'pick', // pick | battle | over
    first: startingSeat === 1 ? 1 : 0, turn: startingSeat === 1 ? 1 : 0,
    offer: offer(rng),
    arena: isArena(options?.arena) ? options.arena : rng.pick(ARENA_IDS),
    players: [player(), player()],
    board: '', swaps: 0, less: 0, // swaps left in this turn, and how many of them anchors have taken
    fresh: 1,                     // whether the first hit of this turn is still to come
    frost: null, thin: [],        // whose ice it is: it holds up the other one. And the cells where it melts when this turn ends
    lastMove: null,               // the last attack, for Encore: { id, k, evolved, used, paid, shot, was }. `was`: how much there was of everything that it counts
    turns: 0, winner: null, log: [],
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0, steps: [] },
  };
}

function pick(s, id) {
  if (!s.offer.includes(id) || !isMonster(id) || s.players.some((p) => p.team.some((m) => m.id === id))) return false;
  const me = s.players[s.turn];
  me.team.push({ id, evolved: 0, used: 0, warm: 0, fired: [0, 0], charge: Object.fromEntries(ROSTER[id].gems.map((g) => [g, 0])) });
  for (const { does } of ROSTER[id].moves) for (const e of does) if (e.from) me[kindOf(e)] += e.from;
  s.last.id = id;
  const made = picksMade(s);
  if (made < 4) { s.turn = pickOrder(s.first)[made]; return true; }
  s.board = encode(newBoard(() => freshGem(s)));
  s.phase = 'battle';
  begin(s, 1 - s.first); // whoever picked second moves first
  return true;
}

// ---------------------------------------------------------------- turns

const note = (s, t, values) => { s.last.steps.push({ t, ...values }); };

/** Whoever is at 0 first has lost, and the battle is over at once. Only a last stand brings somebody back. `more`: what the step says as well. */
function hurt(s, player, n, { pierce = false, why = 'move', ...more } = {}) {
  const block = pierce ? 0 : Math.min(player.shield, n), seat = s.players.indexOf(player);
  player.shield -= block;
  player.hp -= Math.min(player.hp, n - block);
  const saved = player.hp === 0 && player.stand > 0;
  note(s, 'hit', { seat, n, block, hp: player.hp, shield: player.shield, why, ...more, ...(saved && { saved }) });
  if (saved) {
    player.hp = standsWith(player.max, player.stand);
    player.stand = 0;
    note(s, 'stand', { seat, n: player.hp, hp: player.hp });
  } else if (player.hp === 0) { s.winner = 1 - seat; s.phase = 'over'; }
}

/** The board as a player can swap it: its own ice does not hold it up. */
export const openFor = (s, seat, cells = decode(s.board)) => (s.frost === seat ? melted(cells) : cells);
const frozen = (cells) => cells.flatMap((x, i) => (isFrozen(x) ? [i] : []));
/** The time of some ice is over. */
function thaw(s) {
  const cells = decode(s.board), gone = s.thin.filter((i) => isFrozen(cells[i])); // the other page could name cells that are not there
  if (!gone.length) return;
  for (const i of gone) cells[i] %= ICE;
  Object.assign(s, { board: encode(cells), thin: [], frost: cells.some(isFrozen) ? s.frost : null });
  note(s, 'thaw', { cells: gone, board: s.board });
  if (s.frost === null) turn(s).keep(); // the ice may have hidden that nothing can be matched any more
}

function begin(s, seat, again = false) {
  const me = s.players[seat], foe = s.players[1 - seat];
  s.turn = seat;
  s.turns++;
  s.fresh = 1;
  s.swaps = s.turns === 1 ? START_SWAPS : SWAPS;
  s.less = Math.min(me.slow, s.swaps);
  s.swaps -= s.less;
  me.slow = 0;
  if (foe.bridge) foe.bridge = 1;
  if (s.frost === seat && !again && !me.firm) s.thin = frozen(decode(s.board)); // it has held up the other one, and this turn is its last
  note(s, 'turn', { seat, swaps: s.swaps, less: s.less, again, status: s.players.map((p) => Object.fromEntries(STATUS.map((k) => [k, p[k]]))) });
  if (!me.burn) return;
  hurt(s, me, me.burn, { why: 'burn' });
  if (s.phase === 'over') return;
  const add = Math.min(me.grows, MAX_BURN - me.burn);
  me.burn += me.grows ? add : -1;
  note(s, 'status', { seat, key: 'burn', n: me.burn, ...(add && { add, from: 'grow' }) });
}

/** How many swaps still match something for whoever the ice holds up, or null while there is no ice. */
export const matchesLeft = (s) => (s.frost === null ? null : matching(decode(s.board)).length);
/**
 * What evolving has brought for every turn: all of it as the turn begins, or all that comes as it is `ending`, and only then gems match. Before that comes a deep
 * freeze: if I have frozen so much of the board that no swap of the other gems would match anything, all of the ice shatters and I collect it.
 */
function gifts(s, ending) {
  const due = s.players[s.turn].team.flatMap((mon) => everyOf(mon).filter(({ ends }) => ends === ending).map(({ form }) => [mon, form]));
  const ice = !ending && s.frost === s.turn && matchesLeft(s) === 0;
  if (s.phase === 'over' || !(due.length || ice)) return;
  const c = turn(s);
  c.together(() => { if (ice) c.remove(frozen(c.cells), 'ice', { whole: true }); for (const [mon, form] of due) c.every(mon, form); });
  c.keep();
}

/** So much charge a monster keeps when the turn ends, of every colour. `team`: the one it is in, because one of them can make more room for both. */
export const mostOf = (arena, mon, team = []) => { const f = keepsCharge(arena) * roomOf(team); return Object.fromEntries(Object.entries(storeOf(mon)).map(([g, n]) => [g, n * f])); };
/** Full is full: what it has beyond that, as { F: 3 }, is gone then. */
export const surplus = (arena, mon, team) => Object.fromEntries(Object.entries(mostOf(arena, mon, team)).filter(([g, n]) => mon.charge[g] > n).map(([g, n]) => [g, mon.charge[g] - n]));
function fade(s, { team }) {
  const lost = team.flatMap((mon, m) => Object.entries(surplus(s.arena, mon, team)).map(([g, n]) => { mon.charge[g] -= n; return [m, g, n]; }));
  if (lost.length) note(s, 'fade', { lost });
}

/** Nothing left to do: no swap and no move. */
const stuck = (s) => s.phase !== 'over' && s.swaps === 0 && !s.players[s.turn].team.some((_, m) => canFire(s, m, 0) || canFire(s, m, 1));

function pass(s) {
  do {
    const me = s.players[s.turn], again = me.again > 0;
    me.team.forEach((mon, m) => { if (ROSTER[mon.id].streak && !mon.warm && mon.used) { mon.used = 0; note(s, 'used', { m, n: 0 }); } Object.assign(mon, { warm: 0, fired: [0, 0] }); });
    me.double = 0;
    fade(s, me);
    if (me.held) me.held--;
    thaw(s);
    gifts(s, true);
    if (s.phase === 'over') return;
    me.again = me.matched = 0;
    begin(s, again ? s.turn : 1 - s.turn, again);
    gifts(s, false);
  } while (stuck(s)); // somebody without any swap, because of anchors
}

/** Have both monsters of a player their last form? */
export const grown = ({ team }) => team.every((mon) => mon.evolved === LAST_FORM);
/** Would nothing at all happen? */
const idle = (effects, at) => effects.every((e) => (e.echo && at.s.lastMove ? idle(repeatOf(at.s.lastMove), { ...at, move: at.s.lastMove }) : EFFECTS[kindOf(e)].idle?.(at, e)));

/** The turn in progress, as effects.js sees it. `cells` is the board as numbers until `done()` writes it back. */
function turn(s) {
  const me = s.players[s.turn], foe = s.players[1 - s.turn];
  let bonus = null, chain = 0, settling = false, why = 'arena'; // `bonus`: what every hit of this attack gets on top; `why`: whom damage comes from that is no attack

  const c = {
    s, me, foe, mon: null, cells: decode(s.board).map((x, i) => (s.thin.includes(i) ? x + THIN : x)), place: undefined, tone: undefined,
    move: { used: 0, paid: {} }, was: {}, from: undefined, // how often this move was used before, what was paid for it, and how many spikes it has `shot`; what it has counted; see `status` above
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
    /** One hit of an attack. False if a bridge has stopped it: then all that it would have brought is gone, but not the spikes. */
    strike(n, { pierce }) {
      if (why === 'every') { c.blast(n); return true; }
      if (bonus === null) { bonus = me.next + me.rage; if (me.next) c.status(me, 'next', 0); }
      const stopped = foe.bridge === 1;
      hurt(s, foe, stopped ? 0 : (n + bonus + (s.fresh ? FIRST_STRIKE : 0)) * (s.turns >= RED_MOON ? 2 : 1), { pierce, ...(stopped && { stopped }) });
      s.fresh = 0;
      if (stopped) c.status(foe, 'bridge', 2);
      if (foe.spikes && !c.over) hurt(s, me, foe.spikes, { why: 'spikes' });
      return !stopped;
    },
    /** A price in health, and not in shield, but never the last of it. */
    pay(n) { const left = Math.min(n, me.hp - 1); if (left > 0) hurt(s, me, left, { pierce: true, why: 'self' }); },
    blast: (n) => hurt(s, foe, n, { why }),
    burn(player, n, from) { const add = Math.min(n, MAX_BURN - player.burn); c.status(player, 'burn', player.burn + add, add, from); },
    /** `how`: { food }, see `heal` above. */
    mend(n, how) {
      const got = Math.min(n, me.max - me.hp);
      if (got <= 0) return;
      me.hp += got;
      note(s, 'heal', { seat: s.turn, n: got, hp: me.hp, ...how });
    },
    grow(n) { me.max += n; me.hp += n; me.gained += n; note(s, 'max', { seat: s.turn, n, hp: me.hp, max: me.max }); },
    guard(n) { me.shield += n; note(s, 'shield', { seat: s.turn, n, shield: me.shield }); },
    shoot(n) { c.move.shot = n; if (n) note(s, 'shoot', { n, spikes: me.spikes -= n }); },
    status(player, key, n, add, from) { player[key] = n; note(s, 'status', { seat: s.players.indexOf(player), key, n, ...(add !== undefined && { add }), ...(from && { from }) }); },
    swaps(n) { s.swaps += n; note(s, 'swaps', { n, left: s.swaps }); },
    /** Berries are for the next evolution. Once there is none any more, they are health. */
    eat(n) { if (grown(me)) c.mend(n * BERRY_HEALS, { food: true }); else me.berries += n; },
    /** New ones, wherever they come from. Hot ones burn whoever collects them. */
    pick(n) { c.eat(n); if (me.hot && n) c.burn(me, me.hot * n, 'berries'); },
    steal(want) {
      const n = Math.min(want, foe.berries);
      if (!n && why === 'every') return;
      foe.berries -= n;
      note(s, 'steal', { n, berries: [grown(me) ? 0 : me.berries + n, foe.berries] });
      c.pick(n);
    },
    /** Takes charge from the enemy: all of it, or so much, always from where there is most of it. `keep`: every monster of mine gets what it uses of that, as far as it can keep it. */
    drain(want, keep) {
      const lost = [], stock = foe.team.flatMap((mon, m) => Object.keys(mon.charge).map((g) => [m, g]));
      const take = ([m, g], n) => { foe.team[m].charge[g] -= n; const same = lost.find((l) => l[0] === m && l[1] === g); if (same) same[2] += n; else lost.push([m, g, n]); };
      const has = ([m, g]) => foe.team[m].charge[g];
      if (want === 'all') for (const at of stock) { if (has(at) > 0) take(at, has(at)); }
      else for (let i = 0; i < want; i++) { const top = stock.reduce((a, b) => (has(b) > has(a) ? b : a)); if (has(top) > 0) take(top, 1); }
      if (!lost.length && why === 'every') return;
      if (!keep) return note(s, 'drain', { lost });
      const sum = {}, got = [];
      for (const [, g, n] of lost) sum[g] = (sum[g] ?? 0) + n;
      me.team.forEach((mon, m) => { const most = mostOf(s.arena, mon, me.team); for (const [g, n] of Object.entries(sum)) { const room = Math.min(n, (most[g] ?? 0) - (mon.charge[g] ?? 0)); if (room > 0) { mon.charge[g] += room; got.push([m, g, room]); } } });
      note(s, 'drain', { lost, got });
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
    /** One for every gem of a colour that is on the board, for each of my monsters that uses it. */
    tap(gem) {
      const cells = c.cells.flatMap((_, i) => (gemAt(c.cells, i) === gem ? [i] : [])), gain = [];
      if (!cells.length) return;
      me.team.forEach(({ charge }, m) => { if (gem in charge) { charge[gem] += cells.length; gain.push([m, gem, cells.length]); } });
      note(s, 'charge', { gain, cells });
    },
    /** The acting monster has paid with one colour and gets another one for that: what it has the least of. */
    trade(n) {
      const { charge } = c.mon, gem = Object.keys(charge).filter((g) => !(g in c.move.paid)).reduce((a, b) => (charge[b] < charge[a] ? b : a));
      charge[gem] += n;
      note(s, 'charge', { gain: [[me.team.indexOf(c.mon), gem, n]] });
    },

    // ---- moves
    run(effects, from) { c.from = from; for (const e of effects) { if (c.over) break; Object.assign(c.was, counted(e, c)); EFFECTS[kindOf(e)].run(c, e); } c.from = undefined; },
    /** Gems match only when all of this is done. */
    together(what) { const was = settling; settling = true; what(); settling = was; c.settle(); },
    /** What a form of a monster brings every turn. */
    every(mon, form) {
      if (c.over) return;
      c.mon = mon;
      note(s, 'every', { m: me.team.indexOf(mon), id: mon.id, form });
      why = 'every';
      c.run(ROSTER[mon.id].evolve[form - 1].every);
      why = 'arena';
      if (s.last.steps.at(-1).t === 'every') s.last.steps.pop(); // there was nothing to do
    },
    /** The last attack once more, as strong as it was. */
    echo() {
      if (!s.lastMove) return;
      note(s, 'echo', s.lastMove);
      c.move = s.lastMove;
      c.run(repeatOf(s.lastMove));
    },
    /** The arena does what it does for a match of so many gems: `place` is a cell of that, and `tone` its gem. Whoever calls this has to settle the gems. */
    power(place, tone, size) {
      const from = s.last.steps.length;
      note(s, 'power', { at: place, size });
      Object.assign(c, { place, tone });
      c.run(powerOf(s.arena, size));
      Object.assign(c, { place: undefined, tone: undefined });
      for (const e of s.last.steps.slice(from + 1)) e.arena = true;
    },

    // ---- the board
    board(t, values) { note(s, t, { ...values, board: encode(c.cells) }); },
    /** Gems leave the board and count for whoever's turn it is, whatever took them. Only what a move has eaten does not. */
    collect(groups, by, more) {
      const gain = [];
      let berries = 0;
      if (by !== 'eaten') for (const { gem, cells } of groups) {
        const n = cells.length * (by === 'match' && me.double ? 2 : 1); // what a move collects counts once: more would pay for the same move again and again
        me.team.forEach(({ charge }, m) => { for (const g of gem === '*' ? Object.keys(charge) : [gem]) if (g in charge) { charge[g] += n; gain.push([m, g, n]); } });
        if (gem === BERRY || gem === '*') berries += n;
      }
      c.cells = collapse(c.cells, groups.flatMap((g) => g.cells), () => freshGem(s));
      if (by === 'match') me.matched += groups.length;
      c.board('clear', { by, groups: groups.map((g) => [g.gem, g.cells]), gain, berries, chain: chain++, ...(by === 'match' && { matched: me.matched }), ...more });
      c.pick(berries);
    },
    remove(cells, by, more) {
      if (!cells.length) return; // there is none of that colour
      const groups = new Map();
      for (const i of cells) { const gem = gemAt(c.cells, i); if (!groups.has(gem)) groups.set(gem, []); groups.get(gem).push(i); }
      c.collect([...groups].map(([gem, at]) => ({ gem, cells: at })), by, more);
      c.settle();
    },
    /** Matches vanish, gems fall, new matches form, until nothing moves any more. The largest of them can set off the arena: where a gem was `moved` to, or else in its middle. */
    settle(moved = []) {
      if (settling) return;
      settling = true;
      for (let i = 0; i < MAX_CHAIN && !c.over; i++, moved = []) {
        const groups = matches(c.cells);
        if (!groups.length) break;
        const { gem, cells } = groups.reduce((a, b) => (b.cells.length > a.cells.length || (b.cells.length === a.cells.length && b.cells[0] < a.cells[0]) ? b : a)), falling = chain > 0;
        c.collect(groups, 'match');
        if (me.zaps) for (const { cells: at } of groups) if ((falling || at.length >= LARGE) && !c.over) hurt(s, foe, me.zaps, { why: 'zap', at: at[at.length >> 1] });
        if (cells.length < LARGE || c.over) continue;
        c.swaps(1);
        c.power(moved.find((x) => cells.includes(x)) ?? cells[cells.length >> 1], gem, cells.length);
      }
      settling = false;
    },

    /** My ice does not melt any more. */
    firm() { c.status(me, 'firm', 1); c.cells = c.cells.map((x) => x % THIN); },
    /**
     * Writes the board back. One without a match is somebody's plan, so new gems come only when not even two swaps could match anything. Never while there is ice:
     * whoever it holds up has to do without a match, and in the end it shatters.
     */
    keep() {
      const ice = c.cells.some(isFrozen);
      if (!c.over && !ice && isDead(c.cells)) { c.cells = newBoard(() => freshGem(s)); c.board('renew'); }
      Object.assign(s, { board: encode(c.cells), thin: c.cells.flatMap((x, i) => (x >= THIN ? [i] : [])), frost: ice ? s.frost : null });
    },
    /** The end of an action. The turn passes by itself when there is nothing left to do. */
    done() { c.keep(); if (stuck(s)) pass(s); return true; },
  };
  return c;
}

// ---------------------------------------------------------------- what whoever's turn it is may do. `mon.fired`: how often each of its moves was used in this turn

const either = (x) => x === 0 || x === 1; // of its two monsters or moves. The other page can send anything
export function canFire(s, m, k) {
  if (s.phase !== 'battle' || !either(m) || !either(k)) return false;
  const me = s.players[s.turn], mon = me.team[m], paid = !me.held && mon.fired[k] < USES && priceOf(mon, k);
  return !!paid && !idle(effectsOf(mon, k), { s, me, foe: s.players[1 - s.turn], move: { used: mon.used, paid }, board: s.board });
}
export function canGrow(s, m) {
  if (s.phase !== 'battle' || !either(m)) return false;
  const me = s.players[s.turn], mon = me.team[m];
  return mon.evolved < LAST_FORM && s.swaps > 0 && me.berries >= EVOLVE_COST[mon.evolved];
}

/** Adds what just happened to the history. */
function book(s) {
  const log = s.log.slice(-MAX_LOG), copy = (t) => ({ ...t, gems: { ...t.gems }, acts: t.acts.map((a) => ({ ...a })) });
  if (log.length) log[log.length - 1] = copy(log.at(-1));
  let turn = log.at(-1) ?? { gems: {}, acts: [] }, act = null, power = null, passed = s.last.steps.filter((e) => e.t === 'turn').length; // `act` and `power`: what the steps of a move, and those from the arena, belong to. A turn can pass by itself, so there may be more than one
  const row = (kind, more) => { const a = { kind, ...more }; turn.acts.push(a); return a; };
  for (const [i, e] of s.last.steps.entries()) {
    const own = e.arena ? power : act;
    const add = (key, n) => { if (own && n && !(own[key] = (own[key] ?? 0) + n)) delete own[key]; }; // as much healed as lost is nothing
    const sign = (key, n) => { // older states still hold the same list, so it is never changed in place
      const list = own?.signs ?? [], same = list.findIndex(([k]) => k === key);
      if (own && n) own.signs = same < 0 ? [...list, [key, n]] : list.with(same, [key, e.t === 'status' && !e.add ? n : list[same][1] + n]); // a status counts together what it has come to
    };
    if (e.t === 'turn') { turn = { n: s.turns - --passed, seat: e.seat, gems: {}, acts: [] }; act = null; log.push(turn); }
    else if (e.t === 'fire') act = row(e.t, { id: e.id, k: e.k, ...(e.evolved ? { evolved: e.evolved } : {}) });
    else if (e.t === 'evolve') act = row(e.t, { id: e.id, evolved: e.form });
    else if (e.t === 'every') act = act?.kind === 'evolve' ? act : row(e.t, { id: e.id, evolved: e.form });
    else if (e.t === 'power') { power = turn.acts.find((a) => a.kind === 'power') ?? row('power', { times: 0 }); power.times++; }
    else if (e.t === 'clear') {
      if (e.whole) row('ice', { signs: [['gems', e.groups.reduce((n, [, cells]) => n + cells.length, 0)]] });
      if (e.by !== 'eaten') for (const [gem, cells] of e.groups) turn.gems[gem] = (turn.gems[gem] ?? 0) + cells.length;
      if (e.by !== 'match' && (e.arena || act?.kind === 'every')) sign('gems', e.groups.reduce((n, [, cells]) => n + cells.length, 0));
    }
    else if (e.t === 'hit') { if (e.why === 'burn') turn.burn = e.n; else if (e.why === 'zap' && !own) turn.zap = (turn.zap ?? 0) + e.n; else if (e.why === 'self' || e.why === 'spikes') add('heal', -e.n); else add('dmg', e.n); }
    else if (e.t === 'stand') row(e.t, { seat: e.seat, heal: e.n });
    else if (e.food) turn.fed = (turn.fed ?? 0) + e.n;
    else if (e.t === 'heal' || e.t === 'max') add('heal', e.n);
    else if (e.t === 'shield') add('shield', e.n);
    else if (e.t === 'steal') sign('steal', e.n);
    else if (e.t === 'drain') sign(e.got ? 'rob' : 'drain', e.lost.reduce((n, l) => n + l[2], 0));
    else if (e.t === 'ice') sign('ice', e.cells.length);
    else if (e.t === 'paint' && own?.kind !== 'fire') sign(e.gem, e.cells.length);
    else if (e.t === 'swaps' && s.last.steps[i + 1]?.t !== 'power' && own?.kind !== 'fire') sign('swaps', e.n); // not those for a large match: they set off the arena
    else if (e.t === 'charge') sign('charge', e.gain.reduce((n, g) => n + g[2], 0));
    else if (e.from === 'berries') { if (e.add) turn.heat = (turn.heat ?? 0) + e.add; }
    else if (e.from === 'swap') turn.ticks = (turn.ticks ?? 0) + e.add;
    else if (e.t === 'status' && !(e.key === 'bridge' && e.n > 1)) sign(e.key, e.add ?? e.n);
  }
  s.log = log.slice(-MAX_LOG);
}

/** Every legal action, for tests and bots. */
export function legal(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'pick') return s.offer.filter((id) => !s.players.some((p) => p.team.some((m) => m.id === id))).map((id) => ({ type: 'pick', id }));
  return [
    ...(s.swaps > 0 ? swaps(openFor(s, s.turn)).map(([a, b]) => ({ type: 'swap', a, b })) : []),
    ...[0, 1].flatMap((m) => [0, 1].filter((k) => canFire(s, m, k)).map((k) => ({ type: 'fire', m, k }))),
    ...[0, 1].filter((m) => canGrow(s, m)).map((m) => ({ type: 'evolve', m })),
    { type: 'end' },
  ];
}

// ---------------------------------------------------------------- actions

function swap(s, a, b) {
  const inside = (i) => Number.isInteger(i) && i >= 0 && i < CELLS;
  if (s.swaps < 1 || !inside(a) || !inside(b) || !canSwap(openFor(s, s.turn), a, b)) return false;
  const c = turn(s), { ticks, spikes } = c.foe;
  s.swaps--;
  c.cells = swapped(c.cells, a, b);
  c.board('swap', { a, b });
  if (ticks) c.status(c.foe, 'spikes', spikes + ticks, ticks, 'swap');
  c.settle([b, a]);
  return c.done();
}

function fire(s, m, k) {
  if (!canFire(s, m, k)) return false;
  const c = turn(s), mon = c.mon = c.me.team[m], { id, evolved, used } = mon, paid = priceOf(mon, k), effects = effectsOf(mon, k);
  for (const [g, n] of Object.entries(paid)) mon.charge[g] -= n;
  note(s, 'fire', { m, k, id, evolved, used, paid });
  c.move = { used, paid };
  mon.fired = mon.fired.with(k, mon.fired[k] + 1);
  c.run(effects);
  if (effects.some((e) => depends(e, 'used'))) { mon.used++; mon.warm = 1; note(s, 'used', { m, n: mon.used }); }
  if (attacks(effects)) s.lastMove = { id, k, evolved, ...c.move, was: c.was }; // attacks only: what hurts nobody could be repeated for ever
  return c.done();
}

/** For berries and a swap. */
function evolve(s, m) {
  if (!canGrow(s, m)) return false;
  const c = turn(s), mon = c.mon = c.me.team[m], { once, every, later, ends } = ROSTER[mon.id].evolve[mon.evolved];
  s.swaps--;
  c.me.berries -= EVOLVE_COST[mon.evolved];
  note(s, 'evolve', { m, id: mon.id, form: ++mon.evolved });
  if (grown(c.me)) { const left = c.me.berries; c.me.berries = 0; c.eat(left); }
  c.together(() => { c.run(once); if (every.length && !later && !ends) c.every(mon, mon.evolved); });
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
