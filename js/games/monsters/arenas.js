// The arenas. Every battle takes place in one of them. Each has its own race, so in each of them something else is worth doing, and its own
// reward: for every match of five or more gems, and for berries to an evolved monster. A new one takes an entry here and a
// scene in scenes.js. Then run dev/monsters-balance.mjs: it shows how often each monster wins in it.
//
// name     as players read it
// reward   effects from effects.js. Never berries, because they are what it is paid with. And careful with everything that brings the next
//          reward closer: with one more swap, or three rainbow gems, some turns did not end any more. A unit test looks for such turns in
//          every arena
// race     whoever has `n` of what `by` counts first (see races.js) gets the `prize`: effects again, any that signs.js has a sign for. There is
//          one prize in a turn at most, so nothing goes round in circles. Charge as a prize pays for the next blow of the same turn
// home     a colour that counts double here in every match. One of those that moves are paid with, so never berries
// health   so much more health for both
// keeps    so many times as much charge a monster keeps here when the turn ends
// free     true: here evolving takes no swap, and neither does the reward for berries
//
// All numbers of an arena are in here and nowhere else: rules, texts and pictures take them from here.

export const ARENAS = {
  springs: { name: 'Hot Springs', reward: [{ heal: 10 }], race: { by: 'health', n: 18, prize: [{ blast: 17 }] }, home: 'W' },
  lava: { name: 'Lava Field', reward: [{ burn: 4, turns: 3 }], race: { by: 'attacks', n: 3, prize: [{ blast: 12 }] }, home: 'F' },
  castle: { name: 'Old Castle', reward: [{ shield: 6 }, { blast: 6 }], race: { by: 'shield', n: 14, prize: [{ blast: 18 }] } },
  crystals: { name: 'Crystal Ridge', reward: [{ charge: 2 }], race: { by: 'burst', n: 60, prize: [{ shield: 40 }] }, health: 40, keeps: 3 },
  aurora: { name: 'Aurora Valley', reward: [{ paint: '*', n: 1 }], race: { by: 'large', n: 3, prize: [{ drain: 6 }] }, home: 'C' },
  swamp: { name: 'Misty Swamp', reward: [{ slow: 1 }], race: { by: 'fruit', n: 2, prize: [{ hold: 1 }] }, home: 'L', free: true },
};

export const ARENA_IDS = Object.keys(ARENAS);
export const isArena = (id) => typeof id === 'string' && Object.hasOwn(ARENAS, id);
/** Nothing for an arena that there is not: the rules also run on whatever the other page sends. */
export const rewardOf = (id) => (isArena(id) ? ARENAS[id].reward : []);
export const raceOf = (id) => (isArena(id) ? ARENAS[id].race : undefined);
/** The letter of the colour that counts double there. */
export const homeOf = (id) => (isArena(id) ? ARENAS[id].home : undefined);
export const moreHealth = (id) => (isArena(id) && ARENAS[id].health) || 0;
/** For how many of its big moves a monster keeps charge there when the turn ends. */
export const keepsCharge = (id) => (isArena(id) && ARENAS[id].keeps) || 1;
/** How many swaps it takes to evolve there, or to get the reward for berries. */
export const swapsToGrow = (id) => (isArena(id) && ARENAS[id].free ? 0 : 1);
