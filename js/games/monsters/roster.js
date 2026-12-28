// The monsters. A new one takes an entry here and its drawing in art/<id>.js, nothing else. Then run dev/monsters-balance.mjs:
// it plays thousands of games and shows how often each monster wins.
//
// names   its three forms
// moves   the quick one and the big one. Both are paid from the same charge.
//           cost  gems by letter: F fire, W water, L leaf, E electric, C cosmic. `most`: of the colour it has the most of at that moment
//           all   it always takes all the charge there is, and `cost` is the least it needs
//           does  effects from effects.js
//           fx    what it looks like, a name from fx.js
// evolve  what its two evolutions bring, each any mixture of these. What the first one brings goes on after the second
//           once    effects that happen when it evolves
//           every   effects that come then, and from then on at the start of every turn of its own. They need a sign in signs.js
//           later   they begin with its next turn
//           ends    they come as a turn ends, and not as it begins
//           always  what is different from then on: a stronger or another move, more room for charge. See ALWAYS in effects.js
// store   how much charge it can keep if that is more than its big move costs
//
// A number can depend on the moment, for example { base: 4, plus: 3, per: 'charge' }: see PER in effects.js. `from`, in a lasting effect of a move: so much
// of it is there from the start of the battle, and every use adds to that.
import { COLOURS } from './board.js';
import { ALWAYS, kindOf } from './effects.js';

export const ROSTER = {
  cinderpaw: {
    names: ['Cinderpaw', 'Bruinder', 'Ursuvius'],
    moves: [
      { name: 'Magma Maul', cost: { F: 3 }, does: [{ hit: 4, times: 2, each: [{ burn: 2 }] }], fx: 'slam' },
      { name: 'Volcano Slam', cost: { F: 7 }, does: [{ hit: 28 }, { clear: 'column' }], fx: 'eruption' },
    ],
    evolve: [{ once: [{ grows: 1 }] }, { once: [{ sparks: 2 }] }],
  },
  finlet: {
    names: ['Finlet', 'Sharkour', 'Tidalodon'],
    moves: [
      { name: 'Toothy Nip', cost: { W: 4 }, does: [{ hit: 6 }, { paint: 'W', n: 1, low: 1 }], fx: 'nip' },
      { name: 'Tidal Chomp', cost: { W: 8 }, does: [{ hit: { base: 16, plus: 7, per: 'W', low: 1 } }, { eat: true, low: 1 }], fx: 'tide' },
    ],
    evolve: [{ every: [{ paint: 'W', n: 1, low: 1 }] }, { once: [{ paint: 'W', n: 'all', low: 1 }], always: [{ more: 'low', by: 1, k: 1 }] }],
  },
  sporling: {
    names: ['Sporling', 'Truffighter', 'Mushogun'],
    moves: [
      { name: 'Boot Camp', cost: { L: 3 }, does: [{ hit: 7, each: [{ paint: 'L', n: 1 }] }], fx: 'drill' },
      { name: 'Thorn Volley', cost: { L: 6 }, does: [{ hit: 10, times: 3 }], fx: 'thorns' },
    ],
    evolve: [{ always: [{ more: 'times', by: 1 }] }, { always: [{ more: 'times', plus: 1, per: 'L', of: 3, k: 1 }] }],
  },
  coilbit: {
    names: ['Coilbit', 'Scarabolt', 'Coilossus'],
    moves: [
      { name: 'Static Shell', cost: { E: 3 }, does: [{ hit: 4 }, { shield: 12 }], fx: 'arc' },
      { name: 'Coil Cannon', cost: { E: 10 }, does: [{ hit: 47 }], fx: 'cannon' },
    ],
    evolve: [{ every: [{ charge: 1 }] }, { once: [{ tap: 'E' }] }], // `tap` works in `every` as well
  },
  nebkit: {
    names: ['Nebkit', 'Prowlaris', 'Constellion'],
    moves: [
      { name: 'Star Scratch', cost: { E: 4, C: 2 }, does: [{ hit: 3, times: { base: 1, plus: 1, per: 'used' }, streak: true }], fx: 'scratch' }, // without `streak` it goes on for the whole battle
      { name: 'Comet Call', cost: { C: 12 }, does: [{ hit: 22 }, { clear: 'colour', gem: 'E' }], fx: 'comet' },
    ],
    evolve: [{ every: [{ clear: 'some', n: 2 }] }, { once: [{ again: true }] }],
  },
  fusling: {
    names: ['Fusling', 'Dynadder', 'Bombaclat'],
    moves: [
      { name: 'Fizz Bite', cost: { F: 2, E: 2 }, does: [{ self: 4 }, { hit: 5, times: 2 }, { burn: 2 }], fx: 'fizz' },
      { name: 'Kaboom', cost: { F: 5, E: 6 }, does: [{ self: 8 }, { burn: { base: 4, plus: 1, per: 'missing', of: 20 } }, { hit: 20 }], fx: 'kaboom' }, // burn first, so that the card knows how much
    ],
    evolve: [{ every: [{ paint: 'E', n: 1 }] }, { once: [{ stand: 25 }] }],
  },
  embercrow: {
    names: ['Embercrow', 'Rookindle', 'Ravenova'],
    moves: [
      { name: 'Cheeky Peck', cost: { F: 3 }, does: [{ hit: 3, times: 3 }, { steal: 1 }], fx: 'peck' },
      { name: 'Midnight Dive', cost: { F: 5, C: 5 }, does: [{ burn: 6 }, { hit: { base: 0, plus: 1, per: 'burn' } }], fx: 'dive' },
    ],
    evolve: [{ every: [{ steal: 2 }] }, { once: [{ hot: 3 }], always: [{ more: 'hit', plus: 1, k: 1 }] }],
  },
  inkpip: {
    names: ['Inkpip', 'Tentadet', 'Octomiral'],
    moves: [
      { name: 'Ink Squirt', cost: { W: 4 }, does: [{ hit: 6 }, { drain: 2 }], fx: 'ink' },
      { name: 'Anchor Drop', cost: { W: 8, C: 10 }, does: [{ hit: 32 }, { slow: 1 }], fx: 'anchor' },
    ],
    evolve: [{ every: [{ drain: 2, keep: true }] }, { once: [{ drain: 'all', keep: true }] }],
  },
  twigator: {
    names: ['Twigator', 'Loggerjaw', 'Evergator'],
    moves: [
      { name: 'Bark Bite', cost: { L: 4 }, does: [{ hit: { base: 5, plus: 7, per: 'max' } }], fx: 'bark' },
      { name: 'Log Roll', cost: { L: 8 }, does: [{ hit: 28 }, { clear: 'rows', n: 1 }], fx: 'log' },
    ],
    evolve: [{ every: [{ max: 7 }] }, { once: [{ max: { base: 0, plus: 1, per: 'gained' } }] }],
  },
  voltray: {
    names: ['Voltray', 'Mantamp', 'Tempestray'],
    moves: [
      { name: 'Tail Zap', cost: { E: 6 }, does: [{ zaps: 1, from: 1 }], fx: 'zap' },
      { name: 'Storm Glide', cost: { E: 6, W: 9 }, does: [{ hit: { base: 12, plus: 2, per: 'matched' } }], fx: 'storm' },
    ],
    evolve: [{ once: [{ swaps: 1 }, { zaps: 1 }] }, { every: [{ swaps: 1 }], later: true }],
  },
  tockling: {
    names: ['Tockling', 'Quarthoot', 'Eternowl'],
    moves: [
      { name: 'Spike', cost: { C: 4 }, does: [{ spikes: 2 }], fx: 'spikes' },
      { name: 'Quill Storm', cost: { C: 7 }, does: [{ shoot: 'half' }, { hit: { base: 24, plus: 9, per: 'shot' } }], fx: 'quills' },
    ],
    evolve: [{ every: [{ blast: { base: 0, plus: 1, per: 'spikes' } }] }, { once: [{ ticks: 2 }] }],
  },
  snipkin: {
    names: ['Snipkin', 'Clawdel', 'Crabelot'],
    moves: [
      { name: 'Sand Wall', cost: { W: 2, L: 2 }, does: [{ shield: 12 }], fx: 'wall' },
      { name: 'Castle Crush', cost: { W: 4, L: 4 }, does: [{ hit: { base: 10, plus: 1, per: 'shield' } }], fx: 'crush' },
    ],
    evolve: [{ every: [{ shield: 7 }] }, { once: [{ bridge: true }] }],
  },
  snaplet: {
    names: ['Snaplet', 'Chomposy', 'Gargantulip'],
    moves: [
      { name: 'Nibble', cost: { L: 3 }, does: [{ hit: 5, each: [{ heal: 3 }] }], fx: 'bite' },
      { name: 'Snapdragon', cost: { L: 4, C: 3 }, does: [{ hit: 11, times: 2, each: [{ heal: 5 }] }], fx: 'snap' },
    ],
    evolve: [{ always: [{ more: 'times', by: 1 }] }, { always: [{ more: 'heal', by: 5 }] }],
  },
  beatkin: {
    names: ['Beatkin', 'Grooveti', 'Decibeast'],
    moves: [
      { name: 'Bass Drop', cost: { L: 2 }, does: [{ heal: 14 }], fx: 'bass' },
      { name: 'Encore', cost: { E: 3, L: 4 }, does: [{ echo: true }], fx: 'encore' },
    ],
    evolve: [{ always: [{ more: 'heal', by: 8, k: 0 }] }, { once: [{ double: true }] }],
  },
  prismite: {
    names: ['Prismite', 'Shardrake', 'Kaleidragon'],
    moves: [
      { name: 'Glint', cost: { most: 3 }, does: [{ trade: 2 }], fx: 'glint' },
      { name: 'Full Spectrum', cost: { F: 3, W: 3, L: 3, E: 3, C: 3 }, does: [{ hit: 28 }], fx: 'spectrum' },
    ],
    evolve: [{ always: [{ store: 2 }] }, { once: [{ paint: '*', n: 4 }], every: [{ paint: '*', n: 1 }], later: true }],
  },
  voidling: {
    names: ['Voidling', 'Gulpulsar', 'Oblivore'],
    moves: [
      { name: 'Gulp', cost: { C: 3 }, does: [{ clear: 'area', n: 2, gem: 'C' }], fx: 'hole' },
      { name: 'Event Horizon', cost: { C: 6 }, all: true, does: [{ hit: { base: 6, plus: 3, per: 'charge' } }], fx: 'horizon' },
    ],
    evolve: [{ every: [{ clear: 'some', n: 1, gem: 'C' }] }, { once: [{ clear: 'colour', gem: 'C' }], always: [{ more: 'hit', plus: 1, k: 1 }] }],
    store: { C: 30 },
  },
  narlet: {
    names: ['Narlet', 'Jousticle', 'Excalibrine'],
    moves: [
      { name: 'Cold Front', cost: { W: 3 }, does: [{ hit: 6, times: 2 }, { freeze: 3 }], fx: 'shards' },
      { name: 'Frost Charge', cost: { W: 9 }, does: [{ hit: { base: 20, plus: 2, per: 'ice' }, pierce: true }, { clear: 'ice' }], fx: 'lance' },
    ],
    evolve: [{ every: [{ freeze: 3 }], ends: true }, { once: [{ hold: 1 }, { firm: true }] }],
  },
  kilnling: {
    names: ['Kilnling', 'Stovine', 'Crucibull'],
    moves: [
      { name: 'Stoke', cost: { F: 3 }, does: [{ next: 5 }], fx: 'stoke' },
      { name: 'Furnace Blast', cost: { F: 3, L: 3 }, does: [{ burn: { base: 0, plus: 2, per: 'bonus' }, spend: true }], fx: 'furnace' },
    ],
    evolve: [{ once: [{ rage: 2 }, { max: 35 }] }, { once: [{ max: 40 }], every: [{ rage: 1 }] }],
  },
};

export const IDS = Object.keys(ROSTER);
export const isMonster = (id) => typeof id === 'string' && Object.hasOwn(ROSTER, id);
/** The forms of a monster: `mon.evolved` counts how often it has evolved. */
export const LAST_FORM = 2;

// ---- worked out once from the entries above

for (const m of Object.values(ROSTER)) {
  /** The dearer price of each colour: with that much it can pay for either move. */
  m.full = {};
  for (const g of COLOURS) {
    const most = Math.max(...m.moves.map(({ cost }) => cost[g] ?? 0));
    if (most) m.full[g] = most;
  }
  m.gems = Object.keys(m.full);
  m.streak = m.moves.some(({ does }) => does.some((e) => e.streak));
  m.evolve = m.evolve.map(({ once = [], every = [], always = [], later = false, ends = false }) => ({ once, every, always, later, ends }));
  /** What it is in each of its forms: both moves, what comes every turn as [{ form, does, ends }], how much charge it can keep, and how many times as much both of its team can because of it. */
  let now = { moves: m.moves, every: [], store: { ...m.full, ...m.store }, room: 1 };
  m.forms = [now, ...m.evolve.map(({ every, always, ends }, i) => { now = always.reduce((form, u) => ALWAYS[kindOf(u, ALWAYS)].on(form, u), { ...now, every: every.length ? [...now.every, { form: i + 1, does: every, ends }] : now.every }); return now; })];
}

// ---- a monster as it is right now. Each of these takes { id, evolved, used, charge } as it is in the state. While choosing, the id is enough

const formOf = ({ id, evolved = 0 }) => ROSTER[id].forms[evolved] ?? ROSTER[id].forms[0];
/** Its two moves, with everything that evolving has changed. */
export const movesOf = (mon) => formOf(mon).moves;
/** What a move does. */
export const effectsOf = (mon, k) => movesOf(mon)[k].does;
/** What Encore repeats of the last attack, see `lastMove` in logic.js. The spikes that were shot are counted there: nobody loses any for it now. Never Encore itself, or there would be no end to it. */
export const repeatOf = (last) => effectsOf(last, last.k).filter((e) => !e.shoot && !e.echo);
/** What its evolutions bring every turn, as [{ form, does, ends }]. */
export const everyOf = (mon) => formOf(mon).every;
/** How much charge of every colour it can keep on its own, and how many times as much together with this team. See `mostOf` in logic.js, which knows the arena as well. */
export const storeOf = (mon) => formOf(mon).store;
export const roomOf = (team) => team.reduce((n, mon) => n * formOf(mon).room, 1);

/** The colours it has the most and the least of, the first one in the usual order if there are several. They are never the same. */
function ends({ charge }) {
  const all = Object.keys(charge), top = all.reduce((a, b) => (charge[b] > charge[a] ? b : a));
  return [top, all.filter((g) => g !== top).reduce((a, b) => (charge[b] < charge[a] ? b : a))];
}
/**
 * What a move asks for, whether it can be paid or not: `pay`, as { F: 4 }. `all`: at least that, and then everything there is. `health`: so much of that as
 * well, but never the last of it. `get`: the charge it brings. While nobody has any charge, colours that depend on it are called `most` and `least`.
 */
export function askOf(mon, k) {
  const { cost, all, does } = movesOf(mon)[k], health = does.find((e) => e.self)?.self;
  if (!cost.most) return { pay: cost, ...(all && { all }), ...(health && { health }) };
  const [from, to] = mon.charge ? ends(mon) : ['most', 'least'];
  return { pay: { [from]: cost.most }, get: { [to]: does.find((e) => e.trade).trade } };
}
/** What it pays for a move, as { F: 4 }, or null if it cannot right now. */
export function priceOf(mon, k) {
  const { pay, all } = askOf(mon, k);
  if (!Object.entries(pay).every(([g, n]) => mon.charge[g] >= n)) return null;
  return all ? Object.fromEntries(Object.keys(pay).map((g) => [g, mon.charge[g]])) : pay;
}
