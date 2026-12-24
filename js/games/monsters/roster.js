// The monsters. A new one takes an entry here and its drawing in art/<id>.js, nothing else. Then run dev/monsters-balance.mjs:
// it plays thousands of games and shows how often each monster wins.
//
// names   base form and evolved form
// moves   the quick one and the big one. Both are paid from the same charge.
//           cost  gems by letter (F fire, W water, L leaf, E electric, C cosmic); { any: 3 } is one each of three colours
//           does  effects from effects.js
//           fx    what it looks like, a name from fx.js
//           once  works once per turn: for a move that can bring back its own price, or a turn might never end
// evolve  what happens once when it evolves
import { COLOURS } from './board.js';

export const ROSTER = {
  cinderpaw: {
    names: ['Cinderpaw', 'Moltursa'],
    moves: [
      { name: 'Magma Maul', cost: { F: 4 }, does: [{ hit: 8 }], fx: 'claws' },
      { name: 'Volcano Slam', cost: { F: 9 }, does: [{ hit: 20 }, { clear: 'column' }], fx: 'eruption' },
    ],
    evolve: [{ max: 30 }],
  },
  finlet: {
    names: ['Finlet', 'Tsunamaw'],
    moves: [
      { name: 'Toothy Nip', cost: { W: 4 }, does: [{ hit: 8 }], fx: 'bite' },
      { name: 'Tidal Chomp', cost: { W: 9 }, does: [{ hit: 23 }, { clear: 'bottom' }], fx: 'wave' },
    ],
    evolve: [{ paint: 'W', n: 8 }],
  },
  sporling: {
    names: ['Sporling', 'Shroomurai'],
    moves: [
      { name: 'Twig Slash', cost: { L: 3 }, does: [{ hit: 6 }], fx: 'slash' },
      { name: 'Five Thorns', cost: { L: 9 }, does: [{ hit: 6, times: 5 }], fx: 'thorns' },
    ],
    evolve: [{ repeat: 2 }],
  },
  coilbit: {
    names: ['Coilbit', 'Teslatitan'],
    moves: [
      { name: 'Static Shell', cost: { E: 4 }, does: [{ hit: 6 }, { shield: 5 }], fx: 'arc' },
      { name: 'Coil Cannon', cost: { E: 10 }, does: [{ hit: 34 }], fx: 'cannon' },
    ],
    evolve: [{ fill: true }],
  },
  nebkit: {
    names: ['Nebkit', 'Nebulynx'],
    moves: [
      { name: 'Star Scratch', cost: { C: 4 }, does: [{ hit: 9 }], fx: 'claws' },
      { name: 'Comet Call', cost: { C: 8 }, does: [{ hit: 16 }, { clear: 'random', n: 8 }], fx: 'comet' },
    ],
    evolve: [{ again: true }],
  },
  fusling: {
    names: ['Fusling', 'Boomconda'],
    moves: [
      { name: 'Fizz Bite', cost: { F: 2, E: 2 }, does: [{ hit: 7 }], fx: 'bite' },
      { name: 'Kaboom', cost: { F: 5, E: 5 }, does: [{ hit: 32 }, { self: 8 }], fx: 'bomb' },
    ],
    evolve: [{ hit: 22 }],
  },
  embercrow: {
    names: ['Embercrow', 'Pyraven'],
    moves: [
      { name: 'Cheeky Peck', cost: { F: 3 }, does: [{ hit: 5 }, { steal: 1 }], fx: 'peck' },
      { name: 'Midnight Dive', cost: { F: 4, C: 4 }, does: [{ hit: 16 }, { burn: 5, turns: 3 }], fx: 'dive' },
    ],
    evolve: [{ steal: 'all' }],
  },
  inkpip: {
    names: ['Inkpip', 'Krakenaut'],
    moves: [
      { name: 'Ink Squirt', cost: { W: 3, C: 2 }, does: [{ hit: 5 }, { drain: 3 }], fx: 'ink' },
      { name: 'Anchor Drop', cost: { W: 6, C: 4 }, does: [{ hit: 18 }, { slow: 1 }], fx: 'anchor' },
    ],
    evolve: [{ drain: 'all' }],
  },
  twigator: {
    names: ['Twigator', 'Barkodile'],
    moves: [
      { name: 'Bark Bite', cost: { L: 4 }, does: [{ hit: 9 }], fx: 'bite' },
      { name: 'Log Roll', cost: { L: 9 }, does: [{ hit: 12 }, { clear: 'rows' }], fx: 'log' },
    ],
    evolve: [{ heal: 35 }],
  },
  voltray: {
    names: ['Voltray', 'Stormanta'],
    moves: [
      { name: 'Tail Zap', cost: { E: 3 }, does: [{ hit: 6 }], fx: 'bolt' },
      { name: 'Storm Glide', cost: { E: 4, W: 4 }, does: [{ hit: 12 }, { haste: 2 }], fx: 'storm' },
    ],
    evolve: [{ swaps: 3 }],
  },
  tockling: {
    names: ['Tockling', 'Chronowl'],
    moves: [
      { name: 'Turn Back', cost: { C: 5 }, does: [{ payback: 10 }], fx: 'clock' },
      { name: 'Overtime', cost: { C: 9 }, does: [{ again: true }], fx: 'clock' },
    ],
    evolve: [{ rewind: 3 }],
  },
  snipkin: {
    names: ['Snipkin', 'Castellaw'],
    moves: [
      { name: 'Sand Wall', cost: { W: 2, L: 2 }, does: [{ shield: 8 }], fx: 'wall' },
      { name: 'Castle Crush', cost: { W: 4, L: 4 }, does: [{ hit: 14, plus: 'shield' }], fx: 'crush' },
    ],
    evolve: [{ shield: 25 }],
  },
  snaplet: {
    names: ['Snaplet', 'Hydrapetal'],
    moves: [
      { name: 'Nibble', cost: { L: 4 }, does: [{ hit: 4, leech: 2 }], fx: 'bite' },
      { name: 'Triple Snap', cost: { L: 5, C: 3 }, does: [{ hit: 5, times: 3, leech: 3 }], fx: 'snap' },
    ],
    evolve: [{ repeat: 3 }],
  },
  beatkin: {
    names: ['Beatkin', 'Bassquatch'],
    moves: [
      { name: 'Bass Drop', cost: { E: 3 }, does: [{ hit: 4, grow: 1 }], fx: 'sonic' },
      { name: 'Encore', cost: { E: 4, L: 3 }, once: true, does: [{ echo: true }], fx: 'encore' },
    ],
    evolve: [{ double: true }, { shuffle: true }],
  },
  prismite: {
    names: ['Prismite', 'Prismadrake'],
    moves: [
      { name: 'Glint', cost: { any: 3 }, does: [{ hit: 4 }], fx: 'glint' },
      { name: 'Full Spectrum', cost: { F: 2, W: 2, L: 2, E: 2, C: 2 }, does: [{ hit: 22 }], fx: 'spectrum' },
    ],
    evolve: [{ paint: '*', n: 5 }],
  },
  voidling: {
    names: ['Voidling', 'Singulurk'],
    moves: [
      { name: 'Gulp', cost: { C: 4 }, once: true, does: [{ clear: 'area' }], fx: 'hole' },
      { name: 'Event Horizon', cost: { C: 9 }, does: [{ hit: 4, feast: 2 }], fx: 'horizon' },
    ],
    evolve: [{ clear: 'colour', gem: 'C' }],
  },
  narlet: {
    names: ['Narlet', 'Lancetide'],
    moves: [
      { name: 'Cold Front', cost: { W: 3 }, does: [{ hit: 6 }, { freeze: 6 }], fx: 'shards' },
      { name: 'Frost Charge', cost: { W: 9 }, does: [{ hit: 30, pierce: true }], fx: 'lance' },
    ],
    evolve: [{ shield: 15 }, { hold: 2 }],
  },
  kilnling: {
    names: ['Kilnling', 'Furnox'],
    moves: [
      { name: 'Stoke', cost: { F: 3 }, does: [{ next: 7 }], fx: 'stoke' },
      { name: 'Furnace Ram', cost: { F: 5, L: 3 }, does: [{ hit: 18 }], fx: 'ram' },
    ],
    evolve: [{ max: 15 }, { rage: 3 }],
  },
};

export const IDS = Object.keys(ROSTER);
export const isMonster = (id) => typeof id === 'string' && Object.hasOwn(ROSTER, id);

// ---- worked out once from the entries above

for (const m of Object.values(ROSTER)) {
  /** The most it can store of each colour: whatever its dearer move takes. */
  m.room = {};
  for (const g of COLOURS) {
    const most = Math.max(...m.moves.map(({ cost }) => cost[g] ?? 0));
    if (most) m.room[g] = most;
  }
  m.gems = Object.keys(m.room);
}

const bestStocked = (charge) => COLOURS.filter((g) => charge[g] > 0).sort((a, b) => charge[b] - charge[a]);

/** What a monster would pay for a move right now, as { F: 4 }, or null if it cannot. */
export function priceOf(mon, k) {
  const { cost } = ROSTER[mon.id].moves[k];
  if (cost.any) {
    const from = bestStocked(mon.charge).slice(0, cost.any);
    return from.length === cost.any ? Object.fromEntries(from.map((g) => [g, 1])) : null;
  }
  return Object.entries(cost).every(([g, n]) => mon.charge[g] >= n) ? cost : null;
}

/** The effects of a move as they are now, with everything the monster has gained by evolving or by practice. */
export function effectsOf({ id, evolved, used = 0 }, k) {
  const { moves, evolve } = ROSTER[id], often = k === 0 && evolved ? evolve.find((e) => e.repeat)?.repeat ?? 1 : 1;
  return moves[k].does.map((e) => (e.hit && (often > 1 || e.grow) ? { ...e, hit: e.hit + (e.grow ?? 0) * used, times: (e.times ?? 1) * often } : e));
}
