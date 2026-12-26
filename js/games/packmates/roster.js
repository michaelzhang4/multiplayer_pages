// The cast of Packmates: the pets, their food, the relics, 27 wild ones in their three lands, and every fight there is. Numbers only. about.js says it
// in words, logic.js and fight.js carry it out.

/** Who is strong against whom. Strong means double damage, and nothing is ever weaker. */
export const BEATS = {
  fire: ['leaf', 'dark'], water: ['fire', 'stone'], leaf: ['water', 'stone'], spark: ['water', 'sky'], stone: ['spark', 'sky'], sky: ['fire', 'dark'], dark: ['leaf', 'spark'],
};
export const TYPES = Object.keys(BEATS);
export const STRONG = 1;           // so much more
export const isType = (id) => typeof id === 'string' && Object.hasOwn(BEATS, id);
/** The type of a pet or a wild one. Obscuram gets another one in the middle of its fight, and carries it with it. */
export const typeOf = (x) => x.type ?? PETS[x.id]?.type ?? WILD[x.id]?.type ?? SPROUT.type;
/** Would a hit of `by` on `to` be a strong one? Pets and wild ones, in either direction. `by.prism`: it has copied what Prismite can. */
export const isStrong = (by, to) => { const type = typeOf(to); return BEATS[typeOf(by)].includes(type) || (isType(by.as) && BEATS[by.as].includes(type)) || !!(PETS[by.id]?.can.prism || by.prism); };

// ---------------------------------------------------------------- the pets

/**
 * tier      the floor from which on it is in the shops, or 0 for a starter: that one is only in the shop of whoever has chosen it
 * atk, hp   of a new one. After its first floor it gains GROW of each with every floor
 * can       one thing each, with its number in the first form. The second form does twice as much, the last one three times, see timesOf
 *           In the camp and in the evening, for good:
 *   bloom   every evening it gains this much attack and health
 *   hoard   keeps up to so many coins for tomorrow, and gains one attack and health for each
 *   evening every evening the pet ahead gains this much attack and health
 *   visit   when it comes over, everybody there gains this much health
 *   coins   the first guest here each day brings this much gold
 *   bake    whoever eats here first each day gains this much health more
 *   gourmet its first food each day gives it so many times more attack and health
 *   sold    whoever sells it gets so many coins more, and the partner as many
 *   fruit   when it comes over, the pet ahead of it there eats so many berries
 *   glow    when it evolves, every other pet on both sides gains this much attack and health. A last form does it with each further match, but only by one
 *   dawn    every morning the partner gets so many coins more
 *           When a battle begins, until it is over:
 *   howl    its whole line gains this much attack
 *   charge  the partner's whole line gains this much attack
 *   rocket  every wild one on its board takes this much damage
 *   freeze  battle begins: damage to the first wild one on its board, which misses its first hit. One hit, in every form: a ruler shall never stand still for long
 *   dam     the first pet on both sides gains this much health
 *   dazzle  every wild one on both boards loses this much attack, but nobody goes below one
 *   mimic   it can do what the pet ahead of it can, so many times as well. In a battle only: what counts in the camp it cannot copy
 *           In every clash:
 *   warm    a hit gives it this much attack
 *   jab     hits a second time for this much
 *   arc     also hits the second wild one for this much
 *   ink     its hit takes this much attack away
 *   prism   strong against everybody, with this much more damage (times STRONG)
 *   scales  every hit on it does this much less
 *   mend    the partner's first gains this much health
 *   drum    the partner's first gains this much attack
 *   huddle  every hit on the pet ahead of it does this much less
 *   rev     when the pet ahead of it hits, it gains this much attack and health
 *   shade   when it is hit, the pet behind it gains this much attack and health
 *   dive    while it waits in line, it hits the last wild one on its board for this much
 *           Sometimes:
 *   ambush  its first hit does this much more
 *   feast   when it beats a wild one, it gains this much attack and health
 *   lives   so many times it stays with 1 health instead of falling
 *   boom    when it falls, the first wild one on both boards takes this much damage
 *   spore   when it falls, a sprout with this much attack and health stands up
 *   rally   when it falls, everybody else in its line gains this much attack and health
 *   curl    when the pet ahead of it falls, it gains this much attack, and the next hit on it does nothing
 *   guard   so many times a pet of the partner stays with 1 health instead of falling, as long as this one stands
 */
export const PETS = {
  cinderpaw: { type: 'fire', tier: 0, atk: 3, hp: 5, can: { warm: 2 } },
  fizzlet: { type: 'fire', tier: 0, atk: 3, hp: 5, can: { rocket: 2 } },
  tindino: { type: 'fire', tier: 0, atk: 2, hp: 6, can: { jab: 2 } },
  finlet: { type: 'water', tier: 0, atk: 2, hp: 7, can: { scales: 1 } },
  foalm: { type: 'water', tier: 0, atk: 2, hp: 5, can: { mend: 2 } },
  lapup: { type: 'water', tier: 0, atk: 3, hp: 5, can: { howl: 1 } },
  sporling: { type: 'leaf', tier: 0, atk: 3, hp: 4, can: { spore: 2 } },
  rosebuddy: { type: 'leaf', tier: 0, atk: 2, hp: 5, can: { bloom: 1 } },
  squoak: { type: 'leaf', tier: 0, atk: 3, hp: 5, can: { hoard: 1 } },
  snipkin: { type: 'stone', tier: 1, atk: 2, hp: 6, can: { coins: 1 } },
  beatkin: { type: 'spark', tier: 1, atk: 2, hp: 5, can: { drum: 1 } },
  twigator: { type: 'leaf', tier: 1, atk: 3, hp: 5, can: { ambush: 3 } },
  fusling: { type: 'fire', tier: 1, atk: 4, hp: 3, can: { boom: 3 } },
  embercrow: { type: 'sky', tier: 1, atk: 3, hp: 4, can: { visit: 1 } },
  nuggoink: { type: 'stone', tier: 1, atk: 4, hp: 4, can: { sold: 1 } },
  berribat: { type: 'dark', tier: 1, atk: 2, hp: 5, can: { fruit: 1 } },
  bulbug: { type: 'spark', tier: 1, atk: 2, hp: 5, can: { glow: 1 } },
  dambino: { type: 'water', tier: 1, atk: 2, hp: 6, can: { dam: 3 } },
  inkpip: { type: 'water', tier: 2, atk: 4, hp: 8, can: { ink: 1 } },
  snaplet: { type: 'leaf', tier: 2, atk: 5, hp: 8, can: { gourmet: 1 } },
  kilnling: { type: 'stone', tier: 2, atk: 4, hp: 8, can: { bake: 2 } },
  nebkit: { type: 'dark', tier: 2, atk: 8, hp: 4, can: { lives: 1 } },
  voltray: { type: 'sky', tier: 2, atk: 7, hp: 7, can: { arc: 4 } },
  emberant: { type: 'fire', tier: 2, atk: 6, hp: 5, can: { rally: 2 } },
  pinecurl: { type: 'leaf', tier: 2, atk: 4, hp: 8, can: { curl: 3 } },
  brrdling: { type: 'water', tier: 2, atk: 4, hp: 9, can: { huddle: 2 } },
  fuzzap: { type: 'spark', tier: 2, atk: 5, hp: 6, can: { rev: 2 } },
  dawnling: { type: 'sky', tier: 2, atk: 4, hp: 7, can: { dawn: 1 } },
  narlet: { type: 'water', tier: 3, atk: 5, hp: 8, can: { freeze: 8 } },
  coilbit: { type: 'spark', tier: 3, atk: 7, hp: 10, can: { charge: 2 } },
  tockling: { type: 'dark', tier: 3, atk: 6, hp: 9, can: { evening: 2 } },
  voidling: { type: 'dark', tier: 3, atk: 12, hp: 12, can: { feast: 4 } },
  prismite: { type: 'stone', tier: 3, atk: 6, hp: 9, can: { prism: 1 } },
  peaglow: { type: 'sky', tier: 3, atk: 6, hp: 9, can: { dazzle: 2 } },
  flickeleon: { type: 'spark', tier: 3, atk: 7, hp: 9, can: { mimic: 1 } },
  sprunk: { type: 'leaf', tier: 3, atk: 5, hp: 14, can: { shade: 3 } },
  hearthpup: { type: 'fire', tier: 3, atk: 8, hp: 10, can: { guard: 1 } },
  flamselfly: { type: 'fire', tier: 3, atk: 7, hp: 7, can: { dive: 5 } },
};
export const IDS = Object.keys(PETS);
export const isPet = (id) => typeof id === 'string' && Object.hasOwn(PETS, id);
/** Three of each lie there at the beginning of a run: one fire, one water, one leaf. */
export const STARTERS = ['fire', 'water', 'leaf'].map((type) => IDS.filter((id) => PETS[id].tier === 0 && PETS[id].type === type));
export const TIERS = [1, 2, 3].map((tier) => IDS.filter((id) => PETS[id].tier === tier));
/** What Sporling leaves behind. It can do nothing but hit. */
export const SPROUT = { id: 'sprout', type: 'leaf' };

/** Every match is a step. The second one is the first evolution, three more bring the last form. */
export const STEPS = [0, 2, 5];
export const MAX = STEPS[2];
export const RIPE = 2;              // so much attack and health does a last form gain with every further match. Any other match gives one of each
export const formOf = (steps) => (steps >= STEPS[2] ? 3 : steps >= STEPS[1] ? 2 : 1);
/** What a pet can do counts so many times in each form. What it gives every evening counts more: whoever has looked after it for so long wants to see a giant. */
export const TIMES = [0, 1, 2, 3], LATE = [0, 1, 3, 5], GLOW = [0, 1, 2, 1];
export const timesOf = (key, form) => (['bloom', 'hoard', 'evening'].includes(key) ? LATE : key === 'glow' ? GLOW : TIMES)[form];
/** What an evolution gives on top, in attack and in health: into the second form, into the last one. */
export const EVOLVE = [0, 0, 2, 5];
/** The steps of a pet from an egg that somebody's second or last form has brought. */
export const EGGS = [0, 0, 0, STEPS[1]];
export const GROW = 1;

/** What a new one has on a floor (0, 1, 2). One that comes in its second form has made its two matches already. */
export function born(id, floor, steps = 0) {
  const { atk, hp, tier } = PETS[id], more = GROW * Math.max(0, floor - Math.max(0, tier - 1)) + (steps >= STEPS[1] ? STEPS[1] + EVOLVE[2] : 0);
  return { atk: atk + more, hp: hp + more };
}

const KEY = Object.fromEntries(IDS.map((id) => [id, Object.keys(PETS[id].can)[0]]));
/** What it can do in the form it has: { key: 'warm', n: 2 }. */
export const abilityOf = (pet) => { const key = KEY[pet.id]; return { key, n: PETS[pet.id].can[key] * timesOf(key, formOf(pet.steps)) }; };
/** The same as a number, 0 if it is about something else. */
export const power = (pet, key) => (PETS[pet.id].can[key] ?? 0) * timesOf(key, formOf(pet.steps));

/** What a team gains when evening comes, for good: [{ by, to, atk, hp }]. It counts in the battle already. `gold` is what has not been spent. */
export function evening(line, gold = 0) {
  const gives = [];
  for (let i = 0; i < line.length; i++) {
    const pet = line[i], key = KEY[pet.id], give = (to, n) => gives.push({ by: pet.u, to: to.u, atk: n, hp: n });
    if (key === 'evening' && i) give(line[i - 1], power(pet, key));
    if (key === 'bloom') give(pet, power(pet, key));
    if (key === 'hoard' && gold) { const n = Math.min(power(pet, key), gold); gold -= n; give(pet, n); }
  }
  return gives;
}
/** The coins that are still there tomorrow. */
export const kept = (line, gold) => Math.min(gold, line.reduce((sum, pet) => sum + power(pet, 'hoard'), 0));
export const grown = (line, gives) => (gives.length ? line.map((pet) => gives.reduce((p, g) => (g.to === p.u ? { ...p, atk: p.atk + g.atk, hp: p.hp + g.hp } : p), pet)) : line);

// ---------------------------------------------------------------- food

/** `floor`: from which on it is in the shops. `land`: only there. `as`: its hits count as that type, too, tonight. */
export const FOODS = {
  berry: { cost: 1, floor: 0 },                       // one more attack and health, for good
  chili: { cost: 1, floor: 0 },                       // more attack tonight
  nut: { cost: 1, floor: 0 },                         // the first hit tonight does half as much
  honey: { cost: 3, floor: 1 },                       // counts as a match
  soup: { cost: 3, floor: 1 },                        // everybody on that side gains health for good
  seaweed: { cost: 2, land: 'sea', as: 'leaf' },      // these three answer the types that live there
  icepop: { cost: 2, land: 'volcano', as: 'water' },
  candy: { cost: 2, land: 'sky', as: 'stone' },
};
export const FOOD_IDS = Object.keys(FOODS);
export const CHILI = 3;
export const SOUP = 2;
export const isFood = (id) => typeof id === 'string' && Object.hasOwn(FOODS, id);
/** What the shops of a floor have to eat. */
export const larder = (floor) => FOOD_IDS.filter((id) => FOODS[id].floor <= floor || FOODS[id].land === REGIONS[floor]);
/** How often the attack and the health of a food count for this pet. */
export const helpings = (pet) => 1 + (isPet(pet.id) && !pet.used ? power(pet, 'gourmet') : 0);

// ---------------------------------------------------------------- relics

/** What a relic does for the team that holds it. */
export const RELICS = {
  piggy: 1,        // more gold every morning
  dice: 1,         // rolls a day that cost nothing
  mat: 2,          // the first guest each day gains this much attack and health for good
  lid: 1,          // so many hits here do nothing
  spear: 0.5,      // the second pet hits too, with this part of its attack
  torch: 0.5,      // whoever falls leaves this part of its attack to the next
  cocoon: 2,       // whoever evolves here gains this much attack and health for good
  mega: 2,         // what these pets do for the partner in battle counts this many times

  bottle: 2,       // the first thing you send each day brings you this much gold
  phone: 1,        // what is in the partner's shop can be bought, too. The first thing each day costs only this
  anchor: 1,       // whoever of the team stands first hits with its health, if that is more
  duck: 2,         // the last one standing here hits this many times as hard
  rod: 1,          // the last wild one here is pulled to the front when the battle begins, and misses its first hit

  lavalamp: 4,     // every clash every wild one here loses this much health for each Fire pet that stands here
  mirror: 1,       // so many hits here go back in each battle
  sauce: 1,        // chili that is eaten here lasts for good
  anvil: 1,        // each match here gives both neighbours this much attack and health for good
  dragonegg: 4,    // after so many matches here it hatches in the night: a pet of the last tier in its last form

  jar: 30,         // after every third strong hit of the team the wild one with the most attack takes this much damage
  chime: 2,        // each pet that you send over gains this much attack and health for good
  pillow: 3,       // whoever rested here overnight gains this much attack and health for good
  kite: 2,         // when one of yours falls, the first hit of the next one counts this many times
  chart: 1,        // so many more pets and foods in your shop

  lighthouse: 1,   // like the fishing rod, on both boards
  whirlshell: 4,   // every so many clashes the first wild one here gets dizzy, and misses its next hit
  pearl: 1,        // so many hits on each of your pets do half
  feather: 0.5,    // the first of yours to fall rises again with this part of its health
  horn: 3,         // strong hits of yours do so many times the damage
  rockdrum: 15,    // every third clash every wild one on both boards takes this much damage
  raincloud: 0,    // these three are for the album: the run is over when they are won
  antler: 0,
  dragonmoon: 0,
};
export const RELIC_IDS = Object.keys(RELICS);
export const isRelic = (id) => typeof id === 'string' && Object.hasOwn(RELICS, id);
/** These lie there to choose from. The others are the trophies of the bosses. */
export const FINDS = ['piggy', 'dice', 'mat', 'lid', 'spear', 'torch', 'cocoon', 'mega', 'bottle', 'phone', 'anchor', 'duck', 'rod', 'lavalamp', 'mirror', 'sauce', 'anvil', 'dragonegg', 'jar', 'chime', 'pillow', 'kite', 'chart'];
/** The first choice comes before anybody has seen a board. So it is only between those that say all about themselves. */
export const SIMPLE = ['piggy', 'dice', 'lid', 'spear', 'torch', 'duck', 'kite'];
/** These need some days, so nobody finds them on the evening before the last fight. */
export const SLOW = ['piggy', 'dice', 'mat', 'cocoon', 'anvil', 'dragonegg', 'pillow', 'chart'];

/** After an easy fight four of these lie there. */
export const SPOILS = ['coins', 'egg', 'basket', 'honey', 'soup', 'berry'];

// ---------------------------------------------------------------- the lands and who lives there

export const REGIONS = ['sea', 'volcano', 'sky'];
/** The land is always good for you. */
export const GIFTS = { sea: 'flotsam', volcano: 'forge', sky: 'tailwind' };
export const FORGE = 2;            // the first match of each player there gives this much attack and health more
export const TAILWIND = 2;         // the first guest of each player there gains this much attack and health for good

/**
 * The rule of a boss holds for all three fights of its floor and for both sides. `angry`: what is different once the boss itself has lost half of its health.
 *   lure       battle begins: the last of each line comes to the front. When the boss roars once more
 *   whirl      after the first clash and every second one from there the first of each line goes to the back. Then after every one
 *   shell      the first hit on everybody does nothing. New shells when the boss roars
 *   rebirth    the first to fall on each side of each board rises again. When the phoenix roars it does so too, and everybody else may once more
 *   eclipse    strong hits do even more. Once it has roared it is Fire
 *   quake      after the first clash and then every so many everybody takes n damage
 *   rain       after every clash whoever waits in line gains n health
 *   lightning  after the first clash and then every so many it strikes whoever has the most attack of all, for n
 *   hunt       whoever beats somebody gains n attack and health
 */
export const RULES = { // heal: this part of its health the boss has again when it roars. The last ones have all of it
  lure: { boss: 'beamouth' },
  whirl: { boss: 'nautilstrom', every: 2, angry: { every: 1 } },
  shell: { boss: 'tortoracle' },
  rebirth: { boss: 'ashcendant', part: 0.5, heal: 0.5 },
  eclipse: { boss: 'obscuram', strong: 2, type: 'fire' },
  quake: { boss: 'rockabilla', every: 3, n: 2, angry: { n: 4 } },
  rain: { boss: 'rocumulus', n: 2, angry: { n: 4 }, heal: 1 },
  lightning: { boss: 'thunderhart', every: 2, n: 8, angry: { every: 1 }, heal: 1 },
  hunt: { boss: 'moonarch', n: 2, angry: { n: 4 }, heal: 1 },
};
export const RULE_IDS = Object.keys(RULES);

/**
 * `can`: one trick at most, of the elites and of one small one.
 *   split      two halves of it stand up when it falls
 *   cap        no hit takes more than this much
 *   regrow     every clash it gains this much health
 *   pierce     its hits go through to the second in line
 *   fireproof  Fire cannot hurt it
 *   weakest    hits whoever has the least health
 *   last       hits the last one in line
 *   triple     its first hit counts this many times
 *   twice      hits twice
 *   back       whoever it hits goes to the back of the line
 */
export const WILD = {
  ottangle: { type: 'leaf', kind: 'small', region: 'sea' },
  grumbuoy: { type: 'water', kind: 'small', region: 'sea' },
  lullamp: { type: 'spark', kind: 'small', region: 'sea' },
  anchorus: { type: 'stone', kind: 'elite', region: 'sea', can: { cap: 4 } },
  regalgae: { type: 'leaf', kind: 'elite', region: 'sea', can: { regrow: 2 } },
  regattack: { type: 'water', kind: 'elite', region: 'sea', can: { pierce: 1 } },
  beamouth: { type: 'spark', kind: 'boss', region: 'sea', rule: 'lure', trophy: 'lighthouse' },
  nautilstrom: { type: 'water', kind: 'boss', region: 'sea', rule: 'whirl', trophy: 'whirlshell' },
  tortoracle: { type: 'stone', kind: 'boss', region: 'sea', rule: 'shell', trophy: 'pearl' },

  magmalade: { type: 'fire', kind: 'small', region: 'volcano', can: { split: 2 } },
  rascoot: { type: 'dark', kind: 'small', region: 'volcano' },
  hogsidian: { type: 'stone', kind: 'small', region: 'volcano' },
  haetaegis: { type: 'stone', kind: 'elite', region: 'volcano', can: { fireproof: 1 } },
  pyrantula: { type: 'fire', kind: 'elite', region: 'volcano', can: { weakest: 1 } },
  wispanther: { type: 'dark', kind: 'elite', region: 'volcano', can: { last: 1 } },
  ashcendant: { type: 'fire', kind: 'boss', region: 'volcano', rule: 'rebirth', trophy: 'feather' },
  obscuram: { type: 'dark', kind: 'boss', region: 'volcano', rule: 'eclipse', trophy: 'horn' },
  rockabilla: { type: 'stone', kind: 'boss', region: 'volcano', rule: 'quake', trophy: 'rockdrum' },

  kitewake: { type: 'sky', kind: 'small', region: 'sky' },
  vaneglory: { type: 'spark', kind: 'small', region: 'sky' },
  cometsune: { type: 'dark', kind: 'small', region: 'sky' },
  stampedo: { type: 'sky', kind: 'elite', region: 'sky', can: { triple: 3 } },
  voltigris: { type: 'spark', kind: 'elite', region: 'sky', can: { twice: 1 } },
  ibexcelsior: { type: 'stone', kind: 'elite', region: 'sky', can: { back: 1 } },
  rocumulus: { type: 'sky', kind: 'boss', region: 'sky', rule: 'rain', trophy: 'raincloud' },
  thunderhart: { type: 'spark', kind: 'boss', region: 'sky', rule: 'lightning', trophy: 'antler' },
  moonarch: { type: 'dark', kind: 'boss', region: 'sky', rule: 'hunt', trophy: 'dragonmoon' },
};
export const WILD_IDS = Object.keys(WILD);
export const isWild = (id) => typeof id === 'string' && Object.hasOwn(WILD, id);
export const wildOf = (region, kind) => WILD_IDS.filter((id) => WILD[id].region === region && WILD[id].kind === kind);

/**
 * Every fight, with attack/health. `|` stands between the two boards, front first. Without it one creature stands on both.
 * An elite that is alone on its board has small helpers on the other.
 */
export const FIGHTS = {
  'sea-1': 'ottangle 2/18, ottangle 2/18 | grumbuoy 3/28',
  'sea-2': 'grumbuoy 2/21, grumbuoy 2/21 | lullamp 2/12, lullamp 2/12',
  'sea-3': 'lullamp 3/36 | ottangle 1/15, ottangle 1/15, ottangle 1/15',
  anchorus: 'anchorus 5/50',
  regalgae: 'regalgae 5/46 | lullamp 3/21, lullamp 3/21, grumbuoy 3/22',
  regattack: 'regattack 5/54 | ottangle 2/25, ottangle 2/25, lullamp 2/20',
  beamouth: 'beamouth 6/183',
  nautilstrom: 'nautilstrom 6/253',
  tortoracle: 'tortoracle 9/302',

  'volcano-1': 'magmalade 9/31, magmalade 9/31 | rascoot 8/47, rascoot 8/47, rascoot 8/47',
  'volcano-2': 'rascoot 8/57, rascoot 8/57, rascoot 8/57 | hogsidian 9/78, hogsidian 9/78',
  'volcano-3': 'hogsidian 8/50, hogsidian 8/50, hogsidian 8/50 | magmalade 11/41, magmalade 9/18',
  haetaegis: 'haetaegis 24/152 | magmalade 12/36, rascoot 12/36, magmalade 12/36',
  pyrantula: 'pyrantula 18/539',
  wispanther: 'wispanther 20/211 | hogsidian 11/68, magmalade 11/57, hogsidian 11/68',
  ashcendant: 'ashcendant 28/687',
  obscuram: 'obscuram 24/627',
  rockabilla: 'rockabilla 21/662',

  'sky-1': 'kitewake 17/101, kitewake 17/101, kitewake 17/101 | vaneglory 17/149, vaneglory 17/149, vaneglory 17/149',
  'sky-2': 'vaneglory 16/135, vaneglory 16/135, vaneglory 16/135 | cometsune 23/173, cometsune 23/173',
  'sky-3': 'cometsune 17/121, cometsune 17/121, cometsune 17/121 | kitewake 23/185, kitewake 23/185',
  stampedo: 'stampedo 38/360 | vaneglory 23/144, cometsune 23/144, vaneglory 23/144',
  voltigris: 'voltigris 17/447 | kitewake 16/159, cometsune 16/159, kitewake 16/159',
  ibexcelsior: 'ibexcelsior 34/784',
  rocumulus: 'rocumulus 47/830',
  thunderhart: 'thunderhart 30/830',
  moonarch: 'moonarch 26/830',
};
export const FIGHT_IDS = Object.keys(FIGHTS);
export const isFight = (id) => typeof id === 'string' && Object.hasOwn(FIGHTS, id);
export const HARDER = [1, 1.08, 1.14, 1.21, 1.21]; // by level: how much stronger the wild ones are

/** The fight as numbers: { together, boards: [[{ id, atk, hp }], [...]] }. */
export function boardsOf(id) {
  const boards = FIGHTS[id].split('|').map((board) => board.split(',').map((one) => { const [, who, atk, hp] = /(\w+) (\d+)\/(\d+)/.exec(one); return { id: who, atk: +atk, hp: +hp }; }));
  return { together: boards.length === 1, boards };
}
