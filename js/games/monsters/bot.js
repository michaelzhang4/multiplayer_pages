// Somebody to play against for whoever is alone: like a friend who knows the game well. These are its rules, and there are no others:
//
//   It picks monsters that do well in the arena, and for the second one it likes a colour of the first.
//   If what is ready is enough to win, it attacks.
//   Matches of four or more come first, because they give the swap back and set off the arena. With two swaps it can prepare one with the first.
//   Then it evolves, if that is worth the swap it takes. A last form always is.
//   Of the other matches it takes the one with the most gems its monsters have room for. It likes it when a second one falls out of the first, and when
//   the enemy needs those gems too. It breaks the enemy's ice, and all the more when there is hardly a match left. Its own ice it keeps, once it stays.
//   Where a swap gives the enemy spikes, it leaves those that bring less than that costs.
//   What paints, collects or eats gems it uses before its other swaps, because new matches come out of it. After its swaps come the other moves: those that
//   help first, then the big ones. A quick one only if it makes about as much of its gems, or if a row of uses would end without it.
//   A bonus that waits for the next attack goes to the one that hits most often. Encore waits for a good attack. Spikes are shot when the battle is nearly over.
//   Nobody likes to wait: when its turn gets long, it thinks faster, then leaves the swaps, uses one or two moves that bring the most, and ends it.
//
// It thinks no further than its next action, and never looks at `state.rng`, which knows the gems to come. Pure, like logic.js.
import { BERRY, SWAPS, W, collapse, decode, isFrozen, matches, matching, swapped, swaps } from './board.js';
import { EFFECTS, attacks, bringsOf, kindOf, pile, sized, standsWith } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, LARGE, RED_MOON, USES, canFire, canGrow, grown, matchesLeft, mostOf, openFor } from './logic.js';
import { LAST_FORM, ROSTER, askOf, effectsOf, priceOf, repeatOf } from './roster.js';

const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
/** The one with the highest score, or undefined. */
const best = (list, score) => list.reduce(([most, top], x) => { const n = score(x); return n > most ? [n, x] : [most, top]; }, [-Infinity])[1];
const chargeOf = (player) => sum(player.team, (mon) => sum(Object.values(mon.charge), (n) => n));

// ---------------------------------------------------------------- picking

/** Who does well in an arena, and who does badly: 54 % or more and 46 % or less, on average over the two players of dev/monsters-balance.mjs. After a change of the balance, look there again. */
const KNOWN = {
  springs: ['prismite', 'narlet voidling'],
  lava: ['prismite', 'narlet'],
  castle: ['snaplet prismite', 'narlet'],
  crystals: ['cinderpaw sporling beatkin snaplet twigator', 'voltray embercrow kilnling nebkit tockling'],
  aurora: ['voltray tockling', 'narlet finlet'],
  swamp: ['cinderpaw embercrow tockling twigator coilbit', 'voidling narlet nebkit beatkin'],
};

function pick(s, me, random) {
  const left = s.offer.filter((id) => !s.players.some((p) => p.team.some((mon) => mon.id === id))), [good, bad] = KNOWN[s.arena] ?? ['', ''];
  const shares = (id) => me.team.some((mon) => ROSTER[id].gems.some((g) => g in mon.charge));
  return { type: 'pick', id: best(left, (id) => 2 * good.includes(id) - 2 * bad.includes(id) + shares(id) + random()) };
}

// ---------------------------------------------------------------- what something is worth, in points of damage

/** Hits of an attack that count: the first one of the turn does nothing if the enemy has its bridge up. */
const hits = (e, { foe }) => (e.times ?? 1) - (foe.bridge === 1 ? 1 : 0);
const damage = (e, about) => (e.hit === undefined ? 0 : (e.hit + about.me.rage) * hits(e, about));
const part = (n, of) => (n === 'all' ? of : Math.min(n, of));
const on = (board, gem) => [...board.toUpperCase()].filter((g) => g === gem).length;
/** More burn on top of what is there. Some of it will be left when the battle is over, unless it grows: then all of it burns every turn. */
const burnt = (n, foe) => (foe.grows ? 5 * n + (foe.burn ? 0 : 10) : n * Math.min(foe.burn, 6) + pile(Math.min(n, 8)));
/** So many more of what lasts and hurts a little every time. The longer the battle goes on, the more often it will. */
const chips = (n, { me, foe }) => (n * Math.min(me.hp, foe.hp)) / 15;

/** By kind of effect, see effects.js, with its numbers as they are right now. Rough ones, the way people would say them. */
const WORTH = {
  hit: (e, about) => damage(e, about) + hits(e, about) * worth(bringsOf(e, about.me), about) + (e.streak ? 3 * e.hit : 0), // a row makes the next ones stronger
  blast: (e) => e.blast,
  self: (e, { me }) => (me.hp > e.self + 10 ? -e.self : -99),
  burn: (e, { foe }) => burnt(e.burn, foe),
  grows: (e, { foe }) => 20 + 5 * foe.burn,
  sparks: () => 30,
  hot: (e) => 15 * e.hot,
  heal: (e, { me }) => part(e.heal, me.max - me.hp),
  max: (e) => e.max / 2,
  shield: (e) => e.shield,
  spikes: (e, about) => chips(e.spikes, about),
  shoot: (e, about) => -chips(Math.ceil(about.me.spikes / 2), about),
  bridge: () => 40,
  stand: (e, { me }) => standsWith(me.max, e.stand),
  steal: (e, { foe }) => 5 * part(e.steal, foe.berries),
  drain: (e, { foe }) => (e.keep ? 3 : 2) * part(e.drain, chargeOf(foe)),
  slow: (e, { foe }) => 12 * part(e.slow, SWAPS - foe.slow),
  hold: () => 12,
  swaps: (e) => 10 * e.swaps,
  double: (e, { s }) => 5 * s.swaps,
  again: () => 40,
  next: (e) => 1.5 * e.next,
  rage: (e) => 8 * e.rage,
  clear: (e, { s, me }) => 2 * (e.clear === 'colour' ? on(s.board, e.gem) : e.clear === 'some' ? e.n : e.clear === 'area' ? e.n * e.n : e.clear === 'ice' ? s.board.replace(/[^a-z]/g, '').length : 6) * (e.gem ? sum(me.team, (mon) => e.gem in mon.charge) : 1),
  paint: (e) => (e.paint === '*' ? 5 : e.low ? 4 : 2) * part(e.n, W),
  freeze: (e) => 2 * e.freeze,
  firm: () => 20,
  zaps: (e, about) => chips(e.zaps, about),
  charge: (e) => 6 * e.charge,
  tap: (e, { s, me }) => 3 * on(s.board, e.tap) * me.team.filter((mon) => e.tap in mon.charge).length,
  trade: (e, { mon }) => { // good for the other move, as soon as only this colour is missing for it
    const { full } = ROSTER[mon.id], { pay, get } = askOf(mon, 0), [[from, n]] = Object.entries(pay), [[to]] = Object.entries(get);
    return mon.charge[to] < full[to] && mon.charge[from] - n >= full[from] ? 6 * e.trade : 0;
  },
};
const worth = (effects, about) => sum(effects, (e) => WORTH[kindOf(e)]?.(e, about));

/** All four moves of a team: are they ready, and what do they bring for every gem right now? */
function movesFor(about) {
  const { s, me, foe } = about, last = s.lastMove;
  return me.team.flatMap((mon, m) => [0, 1].map((k) => {
    const paid = priceOf(mon, k) ?? askOf(mon, k).pay, cost = Object.entries(paid), at = { ...about, board: s.board, move: { used: mon.used, paid } }, echo = effectsOf(mon, k).some((e) => e.echo);
    const does = echo ? (last ? sized(repeatOf(last), { ...at, move: last }) : []) : sized(effectsOf(mon, k), at), often = sum(does, (e) => (e.hit === undefined ? 0 : e.times ?? 1));
    const hurts = Math.max(0, often * foe.spikes - me.shield), row = !echo && does.find((e) => e.streak); // a streak: one more hit every time, as long as no turn passes without it
    const all = worth(does, { ...about, mon }) - hurts / 2 + (row ? 2 * (row.hit + me.rage) : 0);
    const feeds = does.some((e) => e.clear || e.eat || e.paint || e.each?.some((x) => x.paint));
    return { m, k, cost, echo, often, feeds, now: canFire(s, m, k) && hurts < me.hp, attack: attacks(does), damage: sum(does, (e) => damage(e, about)), all, each: all / sum(cost, ([, n]) => n) };
  }));
}

/** The damage of everything that is ready: of every monster as many big moves as it can use, and then quick ones. */
function readyOf({ s, me, foe }, moves) {
  const first = moves.some((x) => x.now && x.attack) && s.fresh && foe.bridge !== 1 ? FIRST_STRIKE : 0;
  return (s.turns < RED_MOON ? 1 : 2) * me.team.reduce((n, mon, m) => {
    const charge = { ...mon.charge };
    for (const x of [moves[2 * m + 1], moves[2 * m]]) if (x.now) {
      const often = Math.min(USES - mon.fired[x.k], ...x.cost.map(([g, c]) => Math.floor(charge[g] / c)));
      for (const [g, c] of x.cost) charge[g] -= often * c;
      n += often * x.damage;
    }
    return n;
  }, first);
}

// ---------------------------------------------------------------- the turn

const FIRST = 30; // what costs nothing always comes first
/** The best swap that matches something, or undefined: { a, b, n }. n is what it is worth, in gems. */
function match({ s, me, foe }, random) {
  const board = decode(s.board), cells = openFor(s, s.turn, board), cold = board.filter(isFrozen).length > 0, mine = s.frost === s.turn, ice = mine ? (me.firm ? -1 : 0) : matchesLeft(s) < 5 ? 3 : 0.5;
  const most = new Map(me.team.map((mon) => [mon, mostOf(s.arena, mon, me.team)]));
  const berries = sum(me.team, (mon) => sum(EVOLVE_COST.slice(mon.evolved), (n) => n)) - me.berries, healing = Math.min(1, (BERRY_HEALS * (me.max - me.hp)) / 20); // so many it still needs, and what one is worth once it needs none
  const fits = (mon, gem, n) => (gem in mon.charge ? Math.max(n / 4, Math.min(n, most.get(mon)[gem] - mon.charge[gem])) : 0);
  const gain = (gem, n) => (gem === BERRY ? n * (grown(me) ? healing : berries > 0 ? 1 : 0.3) : sum(me.team, (mon) => fits(mon, gem, n)));
  return matching(cells).map(([a, b]) => {
    const after = swapped(cells, a, b), groups = matches(after), size = Math.max(...groups.map((g) => g.cells.length)), use = sum(groups, (g) => gain(g.gem, g.cells.length));
    const again = matches(collapse(after, groups.flatMap((g) => g.cells), () => 99)).length; // of the gems that are there already: nobody knows the new ones
    const theirs = sum(groups, (g) => g.cells.length * foe.team.filter((mon) => g.gem in mon.charge).length), broken = cold ? swapped(board, a, b).filter((x, i) => isFrozen(x) && groups.some((g) => g.cells.includes(i))).length : 0;
    return { a, b, n: use + ice * broken + (size >= LARGE ? FIRST : 0) + (size > LARGE ? 6 : 0) + (again ? 4 : 0) + theirs / 3 + random() / 4 };
  }).sort((x, y) => y.n - x.n)[0];
}

/** A swap that matches nothing yet, but with the next one so many gems at once: [a, b], or undefined. */
const prepared = (cells, many) => swaps(cells).find(([a, b]) => {
  const next = swapped(cells, a, b);
  return !matches(next).length && matching(next).some(([c, d]) => !many || matches(swapped(next, c, d)).some((g) => g.cells.length >= many));
});

/** From so many seconds on it swaps no more, and ends its turn. With what is still going on by then, one turn in ten takes longer than 32, and one in a hundred longer than 40. */
const LONG = 80, ENOUGH = 120;
/** About how many seconds this turn has taken, from what the state knows of it: a few to begin with, three for each move and evolution, two for each time the arena was set off, and some for each match. */
const soFar = ({ log, players, turn }) => 5 + sum(log.at(-1).acts, (a) => (a.kind === 'power' ? 2 * a.times : a.kind === 'every' ? 0 : 3.2)) + 0.6 * players[turn].matched;

function turn(s, me, foe, random) {
  const about = { s, me, foe }, moves = movesFor(about), fire = ({ m, k }) => ({ type: 'fire', m, k }), late = soFar(s) > LONG;
  if (readyOf(about, moves) >= foe.hp + foe.shield) return fire(best(moves.filter((x) => x.now && x.attack), (x) => x.damage));

  // It keeps what would bring next to nothing now, or much more soon.
  const due = moves.filter((x) => {
    const mon = me.team[x.m], partner = moves[2 * (1 - x.m) + 1];
    if (!x.now || x.each < 1.2) return false;
    if (x.echo) return x.all >= 0.7 * partner.all || !partner.attack || partner.cost.some(([g, n]) => me.team[partner.m].charge[g] < n / 2); // it waits for the big move of the other one, if that is not far away
    if (me.firm && s.frost === s.turn && matchesLeft(s) < 4 && effectsOf(mon, x.k).some((e) => e.clear === 'ice')) return false; // very soon all of it shatters
    const big = moves[2 * x.m + 1], shared = sum(x.cost, ([g, n]) => (big.cost.some((c) => c[0] === g) ? n : 0)); // what the big move does not need costs nothing
    return x.k || x.all >= 0.8 * shared * big.each || (ROSTER[mon.id].streak && mon.used > 1 && !mon.warm);
  });
  const rank = (x) => (late ? x.all : !x.attack ? 200 : me.next ? x.often * me.next : x.echo ? 0.5 : x.k);
  const go = (list) => (list.length && soFar(s) <= ENOUGH ? fire(best(list, rank)) : undefined);

  const found = s.swaps > 0 && !late ? match(about, random) : undefined, swap = ([a, b]) => ({ type: 'swap', a, b }), costs = chips(foe.ticks, about) / 2.5; // so many gems the spikes are worth that the enemy gets for a swap
  if (found?.n >= FIRST) return swap([found.a, found.b]);

  // What comes with every turn or stays for good is always worth it. Everything else has to be worth the swap it takes. With many berries it sooner is, but not
  // the last swap of the turn.
  const use = (m) => {
    const mon = me.team[m], { once, every, always } = ROSTER[mon.id].evolve[mon.evolved];
    return every.length + always.length || once.some((e) => EFFECTS[kindOf(e)].since) ? 99 : worth(sized(once, { ...about, board: s.board, move: { used: 0, paid: {} } }), { ...about, mon }) + (s.swaps > 1 ? 4 * (me.berries - EVOLVE_COST[mon.evolved]) : 0);
  };
  const m = best([0, 1].filter((i) => !late && canGrow(s, i)), use);
  if (m !== undefined && use(m) >= 15) return { type: 'evolve', m };

  if (s.swaps > 0 && !me.next) { const first = go(due.filter((x) => x.feeds)); if (first) return first; }

  const ahead = s.swaps > 1 && !late ? prepared(openFor(s, s.turn), found ? LARGE : 0) : undefined;
  if (found ? found.n > costs : ahead && 2 * costs < 4) return swap(ahead ?? [found.a, found.b]);

  return go(due) ?? { type: 'end' };
}

// ---------------------------------------------------------------- its pace

/** How long play.js shows a step to the one who watches, in ms, if nothing else happens beside it. `next`: the step after it. `second`: the same move has been there before in this turn. */
const HIT = { zap: 0, self: 0, spikes: 560, burn: 320, every: 1020 }, CLEAR = { some: 980, ice: 1000, eaten: 400 };
const SHOWN = {
  swap: (e, next) => (next?.t === 'clear' ? 740 : 1080), clear: ({ by, arena, chain, whole }) => (arena ? 950 : by === 'match' ? 760 * (1 - 0.09 * Math.min(4, Math.max(0, chain - 1))) : whole ? 1950 : CLEAR[by] ?? 1150),
  paint: 780, ice: 800, thaw: 230, renew: 900, fire: ({ k }, next, second) => (!k ? 940 : second ? 1200 : 1720), echo: 1180, hit: ({ why }) => HIT[why] ?? 660, stand: 1600, max: 610, shield: 800,
  heal: ({ arena }) => (arena ? 0 : 560), shoot: 160, charge: ({ arena }) => (arena ? 320 : 900), steal: ({ n }) => (n ? 900 : 100), drain: ({ lost }) => (lost.length ? 920 : 100), fade: 320, status: ({ from }) => (from === 'grow' ? 100 : 700),
  swaps: (e, next) => (next?.t === 'power' || next?.key === 'zaps' ? 0 : 680), used: 200, evolve: ({ form }, next) => (form === LAST_FORM ? 2900 : 1700) + (next ? 0 : 180), turn: (e, next) => (next ? 380 : 590),
};
/**
 * How long it shows an action: at least what play.js really takes, or nobody could follow. Three things happen at once there: the hits of a row are faster and faster, and what they bring comes
 * along with the next one. The gifts of both monsters come together, only the board takes one after the other.
 */
export function shown({ steps: all }, second = false) {
  const steps = all.filter((e) => e.from !== 'swap'), final = steps.findLastIndex((e) => e.why === 'move'), brought = new Set();
  let ms = 200, hits = 0, gifts = []; // it waits a little before and after
  const open = () => { if (gifts.length) ms += Math.max(...gifts.map((g) => g.all), sum(gifts, (g) => g.board)); gifts = []; };
  steps.forEach((e, i) => {
    const own = SHOWN[e.t], takes = typeof own === 'function' ? own(e, steps[i + 1], second) : own ?? 0, kind = e.key ?? e.why ?? e.t;
    if (e.t === 'every') return gifts.push({ all: 0, board: 0 });
    if (gifts.length && e.t !== 'turn' && e.by !== 'match') { gifts.at(-1).all += takes; gifts.at(-1).board += e.board ? takes : 0; return; }
    open();
    if (kind === 'move') ms += hits++ ? 165 * 0.85 ** (hits - 2) : takes;
    else if (hits && i < final && e.t !== 'stand') brought.add(kind);
    else if (!brought.delete(kind)) ms += takes;
  });
  open();
  return ms;
}
/** How long it thinks after that. From about the third action of a turn on it knows what it wants: whoever plays against it only watches in that time. */
const THINKS = { pick: [1500, 2500], swap: [900, 1500], fire: [700, 1100], evolve: [900, 1400], end: [600, 900] };

/** See `bot` in ARCHITECTURE.md. */
export default function bot(state, seat, { random }) {
  if (state.phase === 'over' || state.turn !== seat) return null;
  const me = state.players[seat], foe = state.players[1 - seat], { last } = state;
  const action = state.phase === 'pick' ? pick(state, me, random) : turn(state, me, foe, random), [least, most] = THINKS[action.type];
  const pace = state.phase === 'battle' ? Math.max(0.3, Math.min(1, 1.6 - soFar(state) / 8)) : 1, [e] = last.steps, second = e?.t === 'fire' && state.players[last.seat].team[e.m].fired[e.k] > 1;
  return { action, after: (last.type === 'pick' ? (state.phase === 'pick' ? 420 : 2920) : shown(last, second)) + pace * (least + (most - least) * random()) };
}
