// Monster Match rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// Actions: { type: 'pick', id }                 while choosing monsters
//          { type: 'swap', a, b }               two neighbouring cells, whether that matches anything or not
//          { type: 'fire', m, k }               monster m (0 or 1) uses its quick (0) or big (1) move
//          { type: 'evolve', m }                for four berries and a swap. An evolved monster eats them for charge
//          { type: 'end' }
//
// One action resolves completely: falling gems, chain reactions, effects, and the start of the next turn.
// `last.steps` tells the view what happened, in order. Every step carries the values it leads to:
//   clear   { by, groups: [[gem, cells]], gain: [[m, gem, n]], berries, chain, board }     by: 'match' or the pattern of a move
//   swap {a, b, board}   paint {gem, cells, board}   ice {cells, board}   thaw {board}   shuffle {board}   renew {board}
//   fire {m, k, id, evolved}   echo {id, k}   evolve {m}   eat {m, charge}
//   hit {seat, n, block, hp, shield, why}   heal {seat, n, hp}   max {seat, n, hp, max}   shield {seat, n, shield}
//   steal {n, berries: [mine, theirs]}   drain {lost: [[m, gem, n]]}   fill {m, charge}   status {seat, key, n}   swaps {n, left}
//   turn {seat, swaps, again}
//
// `log` remembers the turns for the history panel, oldest first. It is written from the same steps, see `book()`:
//   { n, seat, gems: { F: 6 }, burn, acts: [{ kind: 'fire' | 'evolve' | 'eat' | 'match', id, k, dmg, heal, shield, signs: [[key, n]] }] }
//   Zeros are left out. `heal` is what the act did to one's own health, so it can be negative.
import { createRng } from '../../core/rng.js';
import { BERRY, CELLS, GEMS, ICE, canSwap, collapse, decode, encode, gemAt, isDead, isFrozen, matches, newBoard, swapped, swaps } from './board.js';
import { EFFECTS, kindOf } from './effects.js';
import { IDS, ROSTER, effectsOf, isMonster, priceOf } from './roster.js';

export const HEALTH = { short: 80, normal: 120, long: 170 };
export const HEAD_START = 8;     // extra health for whoever moves second
export const SWAPS = 2;
export const EVOLVE_COST = 4;    // berries
export const BERRY_ROOM = 8;
export const MEAL = 4;           // charge an evolved monster gets out of four berries
const OFFER = 6, MIN_COLOURS = 4;
const BERRY_SHARE = 1 / 6;       // of all new gems
export const RED_MOON = 30;      // from this turn on every attack deals double damage, so that no battle lasts all night
const MAX_CHAIN = 40, MAX_SHIELD = 50, MAX_LOG = 60;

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
    next: 0, rage: 0,          // extra damage: for the next attack, for all of them
    burning: 0, burn: 0,       // turns left on fire, and the damage of each
    slow: 0, haste: 0, held: 0, again: 0, double: 0, // fewer swaps next turn; turns with one more; turns without moves; another turn; double gems
    hurt: 0, past: [],         // health lost since the enemy's last turn began, and health at the start of my last turns
  });
  return {
    rng: rng.int(4294967296),
    phase: 'pick', // pick | battle | over
    first: startingSeat === 1 ? 1 : 0, turn: startingSeat === 1 ? 1 : 0,
    offer: offer(rng),
    players: [player(), player()],
    board: '', swaps: 0, extra: false, // `extra`: the bonus swap of this turn is used up
    iceFor: null, lastMove: null,
    turns: 0, winner: null, log: [],
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0, steps: [] },
  };
}

function pick(s, id) {
  if (!s.offer.includes(id) || !isMonster(id) || s.players.some((p) => p.team.some((m) => m.id === id))) return false;
  s.players[s.turn].team.push({ id, evolved: false, used: 0, spent: 0, charge: Object.fromEntries(ROSTER[id].gems.map((g) => [g, 0])) });
  s.last.id = id;
  const made = picksMade(s);
  if (made < 4) { s.turn = pickOrder(s.first)[made]; return true; }
  const second = s.players[s.first]; // the second picker moves first
  second.hp += HEAD_START;
  second.max += HEAD_START;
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
  s.extra = false;
  s.swaps = Math.max(1, SWAPS - me.slow + (me.haste ? 1 : 0));
  me.slow = 0;
  if (me.haste) me.haste--;
  me.past = [...me.past.slice(-4), me.hp];
  foe.hurt = 0;
  note(s, 'turn', { seat, swaps: s.swaps, again });
  if (me.burning) { me.burning--; hurt(s, me, me.burn, { why: 'burn' }); }
}

function pass(s) {
  const me = s.players[s.turn], again = me.again > 0;
  me.double = 0;
  for (const mon of me.team) mon.spent = 0;
  if (me.held) me.held--;
  if (again) me.again--;
  if (s.iceFor === s.turn) thaw(s);
  begin(s, again ? s.turn : 1 - s.turn, again);
}

/** The turn in progress, as effects.js sees it. `cells` is the board as numbers until `done()` writes it back. */
function turn(s) {
  const me = s.players[s.turn], foe = s.players[1 - s.turn];
  let bonus = true, chain = 0;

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
      const extra = bonus ? me.next + me.rage : 0;
      bonus = false;
      if (me.next && extra) c.status(me, 'next', 0);
      hurt(s, foe, (n + extra) * (s.turns >= RED_MOON ? 2 : 1), how);
    },
    hurt: (player, n) => { if (!c.over) hurt(s, player, n, { why: 'self' }); },
    mend(n) {
      const got = Math.min(n, me.max - me.hp);
      if (got <= 0) return;
      me.hp += got;
      note(s, 'heal', { seat: s.turn, n: got, hp: me.hp });
    },
    grow(n) { me.max += n; me.hp += n; note(s, 'max', { seat: s.turn, n, hp: me.hp, max: me.max }); },
    guard(n) { me.shield = Math.min(MAX_SHIELD, me.shield + n); note(s, 'shield', { seat: s.turn, n, shield: me.shield }); },
    status(player, key, n) { player[key] = n; note(s, 'status', { seat: s.players.indexOf(player), key, n }); },
    swaps(n) { s.swaps += n; note(s, 'swaps', { n, left: s.swaps }); },
    steal(want) {
      const n = Math.min(want, foe.berries);
      foe.berries -= n;
      me.berries = Math.min(BERRY_ROOM, me.berries + n);
      note(s, 'steal', { n, berries: [me.berries, foe.berries] });
    },
    /** Takes charge from the enemy, always from where there is most of it. */
    drain(want) {
      const lost = [];
      for (let left = want === 'all' ? Infinity : want; left > 0; left--) {
        let top = null;
        foe.team.forEach((mon, m) => { for (const g of Object.keys(mon.charge)) if (mon.charge[g] > (top ? foe.team[top.m].charge[top.g] : 0)) top = { m, g }; });
        if (!top) break;
        foe.team[top.m].charge[top.g]--;
        const same = lost.find(([m, g]) => m === top.m && g === top.g);
        if (same) same[2]++; else lost.push([top.m, top.g, 1]);
      }
      note(s, 'drain', { lost });
    },
    fill() { c.mon.charge = { ...ROSTER[c.mon.id].room }; note(s, 'fill', { m: me.team.indexOf(c.mon), charge: c.mon.charge }); },

    // ---- moves
    run(effects) { for (const e of effects) { if (c.over) break; EFFECTS[kindOf(e)].run(c, e); } },
    echo() { if (!s.lastMove) return; note(s, 'echo', { id: s.lastMove.id, k: s.lastMove.k }); c.run(effectsOf(s.lastMove, s.lastMove.k)); },

    // ---- the board
    board(t, values) { note(s, t, { ...values, board: encode(c.cells) }); },
    /** Gems leave the board and count for whoever's turn it is, whatever took them. */
    collect(groups, by) {
      const gain = [], add = (mon, g, n) => {
        const got = Math.min(n, ROSTER[mon.id].room[g] - mon.charge[g]);
        if (got > 0) { mon.charge[g] += got; gain.push([me.team.indexOf(mon), g, got]); }
      };
      let berries = 0;
      for (const { gem, cells } of groups) {
        const n = cells.length * (me.double ? 2 : 1);
        for (const mon of me.team) for (const g of gem === '*' ? Object.keys(mon.charge) : [gem]) if (g in mon.charge) add(mon, g, n);
        if (gem === BERRY || gem === '*') berries += n;
      }
      berries = Math.min(berries, BERRY_ROOM - me.berries);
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
      for (let i = 0; i < MAX_CHAIN && !c.over; i++) {
        const groups = matches(c.cells);
        if (!groups.length) return;
        c.collect(groups, 'match');
        const size = Math.max(...groups.map((g) => g.cells.length));
        if (size >= 4 && !s.extra) { s.extra = true; c.swaps(1); }
        if (size >= 5) c.mend(5);
        if (size >= 6) hurt(s, foe, 5, { why: 'match' });
      }
    },

    /**
     * Writes the board back. The turn passes by itself when there is nothing left to do.
     * A board without a match is somebody's plan, so new gems come only when not even two swaps could match anything. Ice melts before that.
     */
    done() {
      const dead = !c.over && isDead(c.cells);
      if (dead && isDead(c.cells.map((x) => (isFrozen(x) ? x - ICE : x)))) { c.cells = newBoard(() => freshGem(s)); c.board('renew'); }
      s.board = encode(c.cells);
      if (dead) thaw(s);
      if (!c.over && s.swaps === 0 && !me.team.some((_, m) => canFire(s, m, 0) || canFire(s, m, 1))) pass(s);
      return true;
    },
  };
  return c;
}

// ---------------------------------------------------------------- what whoever's turn it is may do

/** Moves that work once per turn and have been used in this one. `mon.spent` has a bit for each of the two. */
export const isSpent = (mon, k) => ((mon.spent >> k) & 1) === 1;

export function canFire(s, m, k) {
  const me = s.players[s.turn], mon = me.team[m];
  if (s.phase !== 'battle' || !mon || (k !== 0 && k !== 1) || me.held || isSpent(mon, k) || !priceOf(mon, k)) return false;
  return effectsOf(mon, k).some((e) => !EFFECTS[kindOf(e)].idle?.({ s, me })); // not if nothing at all would happen
}
/** 'evolve', 'eat' or null. */
export function canGrow(s, m) {
  const me = s.players[s.turn], mon = me.team[m];
  if (s.phase !== 'battle' || !mon || s.swaps < 1 || me.berries < EVOLVE_COST) return null;
  if (!mon.evolved) return 'evolve';
  return mon.id && Object.entries(ROSTER[mon.id].room).some(([g, n]) => mon.charge[g] < n) ? 'eat' : null;
}

/** Adds what just happened to the history. */
function book(s) {
  const log = s.log.slice(-MAX_LOG), copy = (t) => ({ ...t, gems: { ...t.gems }, acts: t.acts.map((a) => ({ ...a })) });
  if (log.length) log[log.length - 1] = copy(log.at(-1));
  let turn = log.at(-1), act = null;
  const add = (key, n) => {
    if (!turn || !n) return;
    if (!act) { act = turn.acts.find((a) => a.kind === 'match') ?? null; if (!act) { act = { kind: 'match' }; turn.acts.push(act); } } // a match so big that it did something by itself
    act[key] = (act[key] ?? 0) + n;
  };
  const sign = (key, n) => { if (act && n) act.signs = [...(act.signs ?? []), [key, n]]; };
  for (const e of s.last.steps) {
    if (e.t === 'turn') { turn = { n: s.turns, seat: e.seat, gems: {}, acts: [] }; act = null; log.push(turn); }
    else if (e.t === 'fire' || e.t === 'evolve' || e.t === 'eat') { act = { kind: e.t, id: e.id ?? s.players[s.last.seat].team[e.m].id, ...(e.t === 'fire' ? { k: e.k, ...(e.evolved ? { evolved: true } : {}) } : {}) }; turn.acts.push(act); }
    else if (e.t === 'clear') { for (const [gem, cells] of e.groups) turn.gems[gem] = (turn.gems[gem] ?? 0) + cells.length; }
    else if (e.t === 'hit') { if (e.why === 'burn') turn.burn = e.n; else if (e.why === 'self') add('heal', -e.n); else add('dmg', e.n); }
    else if (e.t === 'heal' || e.t === 'max') add('heal', e.n);
    else if (e.t === 'shield') add('shield', e.n);
    else if (e.t === 'steal') sign('steal', e.n);
    else if (e.t === 'drain') sign('drain', e.lost.reduce((n, l) => n + l[2], 0));
    else if (e.t === 'ice') sign('ice', e.cells.length);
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
  if (ROSTER[id].moves[k].once) mon.spent |= 1 << k;
  if (!effects.some((e) => e.echo)) s.lastMove = { id, k, evolved, used };
  return c.done();
}

/** Four berries and a swap. */
function evolve(s, m) {
  const how = canGrow(s, m);
  if (!how) return false;
  const c = turn(s), mon = c.mon = c.me.team[m];
  s.swaps--;
  c.me.berries -= EVOLVE_COST;
  if (how === 'evolve') {
    mon.evolved = true;
    note(s, 'evolve', { m, id: mon.id });
    c.run(ROSTER[mon.id].evolve);
  } else {
    const { room } = ROSTER[mon.id];
    for (let n = 0; n < MEAL; n++) { // one by one into whatever is emptiest
      const [g] = Object.keys(room).filter((x) => mon.charge[x] < room[x]).sort((x, y) => mon.charge[x] / room[x] - mon.charge[y] / room[y]);
      if (g) mon.charge[g]++;
    }
    note(s, 'eat', { m, charge: { ...mon.charge } });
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
