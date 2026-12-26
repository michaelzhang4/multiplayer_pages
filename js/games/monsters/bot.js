// Somebody to play against for whoever is alone: like a friend who knows the game well. These are its rules, and there are no others:
//
//   It picks monsters that do well in the arena, and for the second one it likes a colour of the first.
//   If what is ready is enough to win, it attacks.
//   Matches of four or more come first, because they give the swap back.
//   Then it evolves, if that is worth the swap it takes. A last form always is.
//   Of the other matches it takes the one with the most gems its monsters have room for. It likes it when a second one falls out of the first, and when
//   the enemy needs those gems too.
//   After its swaps come its moves: those that help first, then the big ones. A quick one only if it makes about as much of its gems.
//   Nobody likes to wait: when its turn gets long, it thinks faster, then leaves the swaps, uses one or two moves that bring the most, and ends it.
//
// It thinks no further than its next action, and never looks at `state.rng`, which knows the gems to come. Pure, like logic.js.
import { ARENAS, homeOf, keepsCharge, raceOf, swapsToGrow } from './arenas.js';
import { BERRY, collapse, decode, matches, matching, swapped, swaps } from './board.js';
import { kindOf } from './effects.js';
import { EVOLVE_COST, FIRST_STRIKE, MAX_SHIELD, RED_MOON, REWARD_FROM, canFire, canGrow } from './logic.js';
import { LAST_FORM, ROSTER, effectsOf } from './roster.js';

const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
/** The one with the highest score, or undefined. */
const best = (list, score) => list.reduce(([most, top], x) => { const n = score(x); return n > most ? [n, x] : [most, top]; }, [-Infinity])[1];
const chargeOf = (player) => sum(player.team, (mon) => sum(Object.values(mon.charge), (n) => n));

// ---------------------------------------------------------------- picking

/** Who does well in an arena, and who does badly: from the games of dev/monsters-matrix.mjs. After a change of the balance, look there again. */
const KNOWN = {
  springs: ['finlet narlet inkpip snaplet voltray prismite tockling', 'beatkin coilbit cinderpaw voidling nebkit snipkin embercrow'],
  lava: ['cinderpaw kilnling embercrow coilbit fusling', 'finlet voidling beatkin twigator nebkit snipkin'],
  castle: ['coilbit snipkin narlet voltray tockling prismite', 'cinderpaw finlet beatkin nebkit kilnling embercrow'],
  crystals: ['sporling prismite fusling inkpip twigator', 'tockling narlet coilbit embercrow finlet'],
  aurora: ['nebkit tockling voidling prismite sporling', 'finlet cinderpaw snipkin voltray'],
  swamp: ['voidling twigator prismite sporling nebkit voltray embercrow', 'coilbit snipkin inkpip fusling kilnling tockling'],
};

function pick(s, me, random) {
  const left = s.offer.filter((id) => !s.players.some((p) => p.team.some((mon) => mon.id === id))), [good, bad] = KNOWN[s.arena] ?? ['', ''];
  const shares = (id) => me.team.some((mon) => ROSTER[id].gems.some((g) => g in mon.charge));
  return { type: 'pick', id: best(left, (id) => 2 * good.includes(id) - 2 * bad.includes(id) + shares(id) + random()) };
}

// ---------------------------------------------------------------- what something is worth, in points of damage

const damage = (e, { me, foe }) => (e.hit ? (e.hit + me.rage) * (e.times ?? 1) + (e.plus ? me.shield : 0) + (e.feast ?? 0) * chargeOf(foe) : e.payback ? Math.min(e.payback, me.hurt) : 0);
const part = (n, of) => (n === 'all' ? of : Math.min(n, of));

/** By kind of effect, see effects.js. Rough numbers, the way people would say them. */
const WORTH = {
  hit: (e, about) => damage(e, about) + part((e.leech ?? 0) * (e.times ?? 1), about.me.max - about.me.hp),
  payback: (e, about) => 2 * damage(e, about),
  blast: (e) => e.blast,
  self: (e, { me }) => (me.hp > e.self + 10 ? -e.self : -99),
  burn: (e) => (e.burn * (e.turns + 1)) / 2,
  heal: (e, { me }) => part(e.heal, me.max - me.hp),
  max: (e) => e.max / 2,
  shield: (e, { me }) => part(e.shield, MAX_SHIELD - me.shield),
  rewind: (e, { me }) => (me.past.at(-1 - e.rewind) ?? me.past[0]) - me.hp,
  steal: (e, { foe }) => 5 * part(e.steal, foe.berries),
  drain: (e, { foe }) => 2 * part(e.drain, chargeOf(foe)),
  slow: () => 12,
  hold: () => 12,
  swaps: (e) => 10 * e.swaps,
  haste: (e) => 6 * e.haste,
  double: (e, { s }) => 5 * s.swaps,
  again: () => 30,
  repeat: () => 25,
  next: (e) => 1.5 * e.next,
  rage: (e) => 8 * e.rage,
  clear: () => 12,
  paint: (e) => (e.paint === '*' ? 5 : 2) * e.n,
  freeze: () => 6,
  charge: (e) => 6 * e.charge,
  fill: (e, { mon }) => 3 * sum(Object.entries(ROSTER[mon.id].full), ([g, n]) => Math.max(0, n - mon.charge[g])),
};
const worth = (effects, about) => sum(effects, (e) => WORTH[kindOf(e)]?.(e, about));

/** All four moves of a team: are they ready, and what do they bring for every gem right now? */
function movesOf(about) {
  const { s, me } = about;
  return me.team.flatMap((mon, m) => [0, 1].map((k) => {
    const cost = Object.entries(ROSTER[mon.id].moves[k].cost), does = effectsOf(mon, k).flatMap((e) => (e.echo && s.lastMove ? effectsOf(s.lastMove, s.lastMove.k) : [e]));
    const all = worth(does, { ...about, mon });
    return {
      m, k, cost, now: canFire(s, m, k) && sum(does, (e) => e.self) < me.hp, attack: does.some((e) => e.hit || e.payback),
      damage: sum(does, (e) => damage(e, about)), all, each: all / sum(cost, ([, n]) => n),
    };
  }));
}

/** The damage of everything that is ready: of every monster as many big moves as it can pay, and then quick ones. */
function readyOf({ s, me }, moves) {
  const first = moves.some((x) => x.now && x.attack) && s.fresh ? FIRST_STRIKE : 0;
  return (s.turns < RED_MOON ? 1 : 2) * me.team.reduce((n, mon, m) => {
    const charge = { ...mon.charge };
    for (const x of [moves[2 * m + 1], moves[2 * m]]) if (x.now) {
      const often = Math.min(...x.cost.map(([g, c]) => Math.floor(charge[g] / c)));
      for (const [g, c] of x.cost) charge[g] -= often * c;
      n += often * x.damage;
    }
    return n;
  }, first);
}

// ---------------------------------------------------------------- the turn

const LARGE = 30; // four gems or more always come first
/** The best swap that matches something, or undefined: { a, b, n }. n is what it is worth, in gems. */
function match({ s, me, foe }, random) {
  const cells = decode(s.board), home = homeOf(s.arena), room = keepsCharge(s.arena), race = s.rest ? undefined : raceOf(s.arena);
  const berries = EVOLVE_COST * sum(me.team, (mon) => LAST_FORM - mon.evolved) - me.berries; // so many it still needs
  const fits = ({ id, charge }, gem, n) => (gem in charge ? Math.max(n / 4, Math.min(n, room * ROSTER[id].full[gem] - charge[gem])) : 0);
  const gain = (gem, n) => (gem === BERRY ? n * (berries > 0 ? 1 : 0.3) * (race?.by === 'fruit' ? 1.5 : 1) : sum(me.team, (mon) => fits(mon, gem, gem === home ? 2 * n : n)));
  return matching(cells).map(([a, b]) => {
    const after = swapped(cells, a, b), groups = matches(after), most = Math.max(...groups.map((g) => g.cells.length)), use = sum(groups, (g) => gain(g.gem, g.cells.length));
    const again = matches(collapse(after, groups.flatMap((g) => g.cells), () => 99)).length; // of the gems that are there already: nobody knows the new ones
    const theirs = sum(groups, (g) => g.cells.length * foe.team.filter((mon) => g.gem in mon.charge).length);
    return { a, b, n: use + (most > 3 ? LARGE : 0) + (most >= REWARD_FROM ? 3 : 0) + (again ? 4 : 0) + theirs / 3 + random() / 4 };
  }).sort((x, y) => y.n - x.n)[0];
}

/** From so many seconds on it thinks half as long, swaps no more, and ends its turn. With what is still going on by then, one turn in a hundred takes longer than 45. */
const FASTER = 12, LONG = 26, ENOUGH = 32;
/** About how many seconds this turn has taken, from its history: three for each move, and half a one for each gem. */
const soFar = ({ log }) => { const { acts, gems } = log.at(-1); return 3 * acts.length + sum(Object.values(gems), (n) => n) / 2; };

function turn(s, me, foe, random) {
  const about = { s, me, foe }, moves = movesOf(about), fire = ({ m, k }) => ({ type: 'fire', m, k }), late = soFar(s) > LONG;
  if (readyOf(about, moves) >= foe.hp + foe.shield) return fire(best(moves.filter((x) => x.now && x.attack), (x) => x.damage));

  const found = s.swaps > 0 && !late ? match(about, random) : undefined, swap = ([a, b]) => ({ type: 'swap', a, b });
  if (found?.n >= LARGE) return swap([found.a, found.b]); // it costs nothing: the swap comes back

  // The last form brings something with every turn: that is always worth it. Everything else has to be worth the swap it takes. With many berries it sooner is, but not
  // the last swap of the turn.
  const use = (m) => { const mon = me.team[m]; return mon.evolved === 1 ? 99 : worth(mon.evolved ? ARENAS[s.arena].reward : ROSTER[mon.id].evolve, { ...about, mon }) + (s.swaps > 1 ? 4 * (me.berries - EVOLVE_COST) : 0); };
  const m = best([0, 1].filter((i) => !late && canGrow(s, i)), use);
  if (m !== undefined && use(m) >= (swapsToGrow(s.arena) ? 15 : 5)) return { type: 'evolve', m };

  if (found) return swap([found.a, found.b]);
  if (s.swaps > 1 && !late) { // ice is in the way of all matches: one swap to prepare the next
    const cells = decode(s.board), first = swaps(cells).find(([a, b]) => matching(swapped(cells, a, b)).length);
    if (first) return swap(first);
  }

  const due = moves.filter((x) => x.now && x.each >= 1.2 && (x.k || x.each >= 0.8 * moves[2 * x.m + 1].each)); // it keeps what would bring next to nothing now
  return due.length && soFar(s) <= ENOUGH ? fire(best(due, (x) => (late ? x.all : x.attack ? x.k : 2))) : { type: 'end' };
}

// ---------------------------------------------------------------- its pace

/** How long a page shows a step, in ms: at least what play.js takes for it, or nobody could follow. `next` is the step after it. */
const SHOWN = {
  swap: (e, next) => (next?.t === 'clear' ? 800 : 1150), clear: ({ by }) => (by === 'match' ? 760 : 1100), paint: ({ cells }) => 420 + 45 * cells.length, ice: 700, thaw: 60, renew: 900,
  fire: ({ k }) => (k ? 1800 : 1050), echo: 1200, hit: (e, next) => (next?.t === 'hit' ? 240 : 560),
  heal: 400, max: 400, shield: 600, steal: 720, drain: 500, fade: 500, status: 640, swaps: 500, charge: 750, fill: 900,
  evolve: ({ form }) => 2550 + 1200 * form, redeem: 650, every: 400, reward: 600, won: 2450, turn: 650,
};
const shown = ({ steps }) => sum(steps, (e) => { const ms = SHOWN[e.t]; return typeof ms === 'function' ? ms(e, steps[steps.indexOf(e) + 1]) : ms; });
/** How long it thinks after that. */
const THINKS = { pick: [1500, 2500], swap: [900, 1800], fire: [700, 1200], evolve: [900, 1500], end: [700, 1000] };

/** See `bot` in ARCHITECTURE.md. */
export default function bot(state, seat, { random }) {
  if (state.phase === 'over' || state.turn !== seat) return null;
  const me = state.players[seat], foe = state.players[1 - seat], { last } = state;
  const action = state.phase === 'pick' ? pick(state, me, random) : turn(state, me, foe, random), [least, most] = THINKS[action.type];
  const pace = state.phase === 'battle' && soFar(state) > FASTER ? 0.5 : 1;
  return { action, after: 420 + (last.type === 'pick' ? (state.phase === 'pick' ? 0 : 2500) : shown(last)) + pace * (least + (most - least) * random()) };
}
