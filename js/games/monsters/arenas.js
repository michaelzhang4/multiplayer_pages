// The arenas. Every battle takes place in one of them, and they differ in the reward they give: for every match of five or more gems, and
// for four berries and a swap to an evolved monster. A new one takes an entry here and a scene in scenes.js. Then run
// dev/monsters-balance.mjs: it shows how often each monster wins in it, and whether its reward is worth the price.
//
// name     as players read it
// reward   effects from effects.js. Never berries, because they are what it is paid with. And careful with everything that brings the next
//          reward closer: with one more swap, or three rainbow gems instead of two, some turns did not end any more.

export const ARENAS = {
  springs: { name: 'Hot Springs', reward: [{ heal: 10 }] },
  lava: { name: 'Lava Field', reward: [{ burn: 4, turns: 3 }] },
  castle: { name: 'Old Castle', reward: [{ shield: 6 }, { blast: 6 }] },
  crystals: { name: 'Crystal Ridge', reward: [{ charge: 2 }] },
  aurora: { name: 'Aurora Valley', reward: [{ paint: '*', n: 2 }] },
  swamp: { name: 'Misty Swamp', reward: [{ slow: 1 }] },
};

export const ARENA_IDS = Object.keys(ARENAS);
export const isArena = (id) => typeof id === 'string' && Object.hasOwn(ARENAS, id);
/** Nothing for an arena that there is not: the rules also run on whatever the other page sends. */
export const rewardOf = (id) => (isArena(id) ? ARENAS[id].reward : []);
