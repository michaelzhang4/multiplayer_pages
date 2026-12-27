// The arenas. Every battle takes place in one of them, and each does something of its own with the board: for every match of four gems, and twice
// as much for five or more. It is for whoever made the match, and always about gems or charge, so that every monster has something of it. A new one
// takes an entry here, a scene in scenes.js and its look on the board in powers.js. Then run dev/monsters-balance.mjs: it shows how often each monster
// wins in it.
//
// name     as players read it
// power    what it does: the name of that, and for a match of four and for a larger one a list of effects from effects.js. The match says where that
//          happens and of which colour it is. Careful with everything that brings the next one closer: some turns did not end any more. A unit test
//          looks for such turns in every arena
// keeps    so many times as much charge a monster keeps here when the turn ends
//
// All numbers of an arena are in here and nowhere else: rules, texts and pictures take them from here.

export const ARENAS = {
  springs: { name: 'Hot Springs', power: { name: 'Geyser', four: [{ clear: 'columns', n: 1 }], five: [{ clear: 'columns', n: 2 }] } },
  lava: { name: 'Lava Field', power: { name: 'Explosion', four: [{ clear: 'blast', n: 1 }], five: [{ clear: 'blast', n: 2 }] } },
  castle: { name: 'Old Castle', power: { name: 'Cannonball', four: [{ clear: 'rows', n: 1 }], five: [{ clear: 'rows', n: 2 }] } },
  crystals: { name: 'Crystal Ridge', power: { name: 'Power surge', four: [{ charge: 2 }], five: [{ charge: 4 }] }, keeps: 3 },
  aurora: { name: 'Aurora Valley', power: { name: 'Northern light', four: [{ paint: '*', n: 1 }], five: [{ paint: '*', n: 2 }] } },
  swamp: { name: 'Misty Swamp', power: { name: 'Spores', four: [{ paint: 'same', n: 3 }], five: [{ paint: 'same', n: 6 }] } },
};

export const ARENA_IDS = Object.keys(ARENAS);
export const isArena = (id) => typeof id === 'string' && Object.hasOwn(ARENAS, id);
/** What a match of so many gems sets off there. Nothing for an arena that there is not: the rules also run on whatever the other page sends. */
export const powerOf = (id, size) => (isArena(id) && size > 3 ? ARENAS[id].power[size > 4 ? 'five' : 'four'] : []);
/** For how many of its big moves a monster keeps charge there when the turn ends. */
export const keepsCharge = (id) => (isArena(id) && ARENAS[id].keeps) || 1;
