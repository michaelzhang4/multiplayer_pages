// Everything Packmates says about its pets, their food, the relics, the wild ones and the lands. One short sentence each, and every number in it comes
// from roster.js. What the code calls wild is an enemy in every sentence. Each sentence is said to the one who looks: `owner` is whoever has the thing, `friend` is the partner of the owner. One of them is 'you', the
// other one a name.
import { BEATS, CHILI, FOODS, FORGE, GIFTS, HARDER, MAX, PETS, RELICS, RIPE, RULES, SOUP, SPROUT, STEPS, STRONG, TAILWIND, WILD, abilityOf, formOf, isPet, isWild, power, typeOf } from './roster.js';
import { NO_ROOM, PURSE, ROLL, ROOM, canMatch, heartsOf, offered, reduce } from './logic.js';

const NAMES = {
  cinderpaw: ['Cinderpaw', 'Bruinder', 'Ursuvius'], fizzlet: ['Fizzlet', 'Pandazzle', 'Pandemonium'], tindino: ['Tindino', 'Raptorch', 'Velocinder'],
  finlet: ['Finlet', 'Sharkour', 'Tidalodon'], foalm: ['Foalm', 'Surgallop', 'Maelsteed'], lapup: ['Lapup', 'Surfur', 'Howltide'],
  sporling: ['Sporling', 'Truffighter', 'Mushogun'], rosebuddy: ['Rosebuddy', 'Florampage', 'Citadahlia'], squoak: ['Squoak', 'Oakrobat', 'Oakdrasil'],
  snipkin: ['Snipkin', 'Clawdel', 'Crabelot'], beatkin: ['Beatkin', 'Grooveti', 'Decibeast'], twigator: ['Twigator', 'Loggerjaw', 'Evergator'],
  fusling: ['Fusling', 'Dynadder', 'Kaboomslang'], embercrow: ['Embercrow', 'Rookindle', 'Ravenova'],
  nuggoink: ['Nuggoink', 'Boarnanza', 'Midaswine'], berribat: ['Berribat', 'Fangrove', 'Noctorchard'], bulbug: ['Bulbug', 'Wattabug', 'Lampyrion'], dambino: ['Dambino', 'Dambition', 'Damageddon'],
  inkpip: ['Inkpip', 'Tentadet', 'Octomiral'], snaplet: ['Snaplet', 'Chomposy', 'Gargantulip'], kilnling: ['Kilnling', 'Stovine', 'Crucibull'],
  nebkit: ['Nebkit', 'Prowlaris', 'Constellion'], voltray: ['Voltray', 'Mantamp', 'Tempestray'],
  emberant: ['Emberant', 'Flamboyant', 'Combustant'], pinecurl: ['Pinecurl', 'Pangopine', 'Conifortress'], brrdling: ['Brrdling', 'Coolescent', 'Majesticicle'],
  fuzzap: ['Fuzzap', 'Joltontail', 'Harebringer'], dawnling: ['Dawnling', 'Swanrise', 'Cygnificent'],
  narlet: ['Narlet', 'Jousticle', 'Excalibrine'], coilbit: ['Coilbit', 'Scarabolt', 'Coilossus'], tockling: ['Tockling', 'Quarthoot', 'Eternowl'],
  voidling: ['Voidling', 'Gulpulsar', 'Oblivore'], prismite: ['Prismite', 'Shardrake', 'Kaleidragon'],
  peaglow: ['Peaglow', 'Flauntail', 'Borealord'], flickeleon: ['Flickeleon', 'Chameneon', 'Neonstrosity'], sprunk: ['Elesprig', 'Elefrond', 'Tuskanopy'],
  hearthpup: ['Hearthpup', 'Dualmatian', 'Cerburst'], flamselfly: ['Flamselfly', 'Scorchaser', 'Dragonpyre'],
  [SPROUT.id]: ['Sprout'],
};
/** Pets have a name for each form, the wild ones are called what their id says. */
export const nameOf = (id, form = 1) => NAMES[id]?.[form - 1] ?? NAMES[id]?.[0] ?? (isWild(id) ? id[0].toUpperCase() + id.slice(1) : '');

export const TYPE = { fire: 'Fire', water: 'Water', leaf: 'Leaf', spark: 'Spark', stone: 'Stone', sky: 'Sky', dark: 'Dark' };
export const typeName = (type) => TYPE[type] ?? '';
export const strongLine = (type) => `Strong against ${BEATS[type].map((id) => TYPE[id]).join(' and ')}.`;
const damage = (times) => `${['no', 'normal', 'double', 'triple', 'four times the', 'five times the'][times]} damage`;
export const STRONG_LINE = `Strong hits do ${damage(1 + STRONG)}.`;

const whose = (who) => (who === 'you' ? 'your' : `${who}'s`), Whose = (who) => (who === 'you' ? 'Your' : `${who}'s`);
/** `starter`: whose starter it is, 'you' or a name. Only their shop ever has it. */
export const tierName = (id, starter = '') => (PETS[id].tier ? `Tier ${PETS[id].tier}` : starter ? `${Whose(starter)} starter` : 'Starter');
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const OFTEN = ['', 'twice', 'three times', 'four times', 'five times'];

// ---------------------------------------------------------------- pets

const CAN = {
  warm: (n) => `Each hit gives it +${n} attack.`,
  rocket: (n) => `Battle begins: ${n} damage to every enemy on its side.`,
  jab: (n) => `Hits a second time for ${n}.`,
  scales: (n) => `Every hit on it does ${n} less.`,
  mend: (n, friend) => `Each clash: ${whose(friend)} first gets +${n} health.`,
  howl: (n) => `Battle begins: all pets in its line get +${n} attack.`,
  spore: (n) => `Falls: a sprout with ${n}/${n} stands up in its place.`,
  bloom: (n) => `Every evening it gets +${n}/+${n} for good.`,
  hoard: (n) => (n === 1 ? 'Keeps 1 coin for tomorrow, and gets +1/+1 for good.' : `Keeps up to ${n} coins for tomorrow. Each one gives it +1/+1 for good.`),
  coins: (n) => `The first pet that comes over to its side each day brings ${many(n, 'coin')}.`,
  drum: (n, friend) => `Each clash: ${whose(friend)} first gets +${n} attack.`,
  ambush: (n) => `Its first hit does ${n} more.`,
  boom: (n) => `Falls: ${n} damage to the first enemy on both boards.`,
  visit: (n) => `Comes over: all pets there get +${n} health for good.`,
  ink: (n) => `Each hit takes ${n} attack from whoever it hits.`,
  gourmet: (n) => `Its first food each day gives ${OFTEN[n]} the attack and health.`,
  bake: (n) => `The first food eaten on its side each day gives +${n} health more.`,
  lives: (n) => (n === 1 ? 'The first time it would fall, it stays with 1 health.' : `The first ${n} times it would fall, it stays with 1 health.`),
  arc: (n) => `Also hits the second enemy for ${n}.`,
  freeze: (n) => `Battle begins: ${n} damage to the first enemy, which misses its first hit.`,
  charge: (n, friend) => `Battle begins: ${whose(friend)} pets get +${n} attack.`,
  evening: (n) => `Every evening the pet ahead of it gets +${n}/+${n} for good.`,
  feast: (n) => `Beats an enemy: gets +${n}/+${n}.`,
  prism: (n) => `Strong against every type: ${damage(1 + n * STRONG)}.`,
  sold: (n) => `Sold: each of you gets ${many(n, 'coin')} more.`,
  fruit: (n) => `Comes over: the pet ahead of it eats ${many(n, 'berry', 'berries')} (+${n}/+${n} for good).`,
  glow: (n, friend, form) => `${form < 3 ? 'Evolves' : 'Each further match'}: all other pets on both sides get +${n}/+${n} for good.`,
  dawn: (n, friend) => `Every morning ${friend} ${friend === 'you' ? 'get' : 'gets'} ${many(n, 'coin')} more.`,
  dam: (n) => `Battle begins: the first pet on both sides gets +${n} health.`,
  dazzle: (n) => `Battle begins: all enemies on both boards lose ${n} attack.`,
  mimic: (n) => `Battle begins: copies what the pet ahead does in battle, as a ${['first', 'second', 'last'][n - 1]} form.`,
  huddle: (n) => `Every hit on the pet ahead of it does ${n} less.`,
  rev: (n) => `Gets +${n}/+${n} each time the pet ahead of it hits.`,
  shade: (n) => `Each hit on it gives the pet behind it +${n}/+${n}.`,
  dive: (n) => `While it waits in line, it hits the last enemy for ${n} each clash.`,
  rally: (n) => `Falls: all other pets in its line get +${n}/+${n}.`,
  curl: (n) => `When the pet ahead falls, it gets +${n} attack and ignores the next hit.`,
  guard: (n, friend) => `The first ${n === 1 ? 'time' : `${n} times`} one of ${whose(friend)} pets would fall, it keeps 1 health.`,
};
/** What an evolution has just brought to everybody, as the form before had it on its card. The new form says already what the next one will bring. '' for a pet that does not glow. */
export const glowLine = (id, form) => { const n = power({ id, steps: STEPS[form - 2] }, 'glow'); return n ? `All other pets on both sides get +${n}/+${n} for good.` : ''; };
export const ability = (pet, friend = 'your partner') => { const { key, n } = abilityOf(pet); return CAN[key](n, friend, formOf(pet.steps)); };

// ---------------------------------------------------------------- food

const as = (id) => `Its hits count as ${TYPE[FOODS[id].as]} too, tonight.`;
export const FOOD = {
  berry: ['Berry', () => '+1/+1 for good.'],
  chili: ['Chili', () => `+${CHILI} attack tonight.`],
  nut: ['Nutshell', () => 'The first hit on it tonight does half.'],
  honey: ['Honey', () => 'Counts as a match.'],
  soup: ['Soup', () => `All pets in that line get +${SOUP} health for good.`],
  seaweed: ['Seaweed roll', () => as('seaweed')],
  icepop: ['Ice pop', () => as('icepop')],
  candy: ['Rock candy', () => as('candy')],
};
export const foodLine = (id) => FOOD[id][1]();

// ---------------------------------------------------------------- relics

const nth = (n) => `${n}${n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`, from = (every) => `${[0, 1, 2].map((i) => 1 + i * every).join(', ')}…`, side = (who) => `on ${whose(who)} side`, R = RELICS;
export const RELIC = {
  piggy: ['Piggy bank', () => `+${many(R.piggy, 'coin')} every morning.`],
  dice: ['Lucky dice', () => 'The first roll each day is free.'],
  mat: ['Welcome mat', (friend, owner) => `The first pet that comes over to ${owner} each day gets +${R.mat}/+${R.mat} for good.`],
  lid: ['Pot lid', (friend, owner) => `The first hit on ${whose(owner)} pets does nothing.`],
  spear: ['Long spear', (friend, owner) => `${Whose(owner)} second pet hits too, half as hard.`],
  torch: ['Torch', (friend, owner) => `When one of ${whose(owner)} pets falls, the next gets half its attack.`],
  cocoon: ['Cocoon', (friend, owner) => `Each evolution ${side(owner)} gives +${R.cocoon}/+${R.cocoon} more.`],
  mega: ['Megaphone', (friend, owner) => `What ${whose(owner)} pets do for ${whose(friend)} pets in battle counts ${OFTEN[R.mega - 1]}.`],
  bottle: ['Message in a bottle', (friend, owner) => `The first thing ${owner} ${owner === 'you' ? 'send' : 'sends'} each day brings ${owner} ${many(R.bottle, 'coin')}.`],
  phone: ['Shell phone', (friend, owner) => `${owner === 'you' ? 'Buy' : `${owner} can buy`} in ${whose(friend)} shop too. The first each day costs ${R.phone}.`],
  anchor: ['Anchor', (friend, owner) => `${Whose(owner)} first pet hits with its health, if that is more.`],
  duck: ['Rubber duck', (friend, owner) => `${Whose(owner)} last pet standing hits twice as hard.`],
  rod: ['Fishing rod', (friend, owner) => `The last enemy ${side(owner)} comes to the front and misses its first hit.`],
  lavalamp: ['Lava lamp', (friend, owner) => `Each clash all enemies ${side(owner)} lose ${R.lavalamp} health for each Fire pet there.`],
  mirror: ['Obsidian mirror', (friend, owner) => `The first hit on ${whose(owner)} pets goes back to whoever did it.`],
  sauce: ['Hot sauce', (friend, owner) => `Chili eaten ${side(owner)} lasts for good.`],
  anvil: ['Anvil', (friend, owner) => `Each match ${side(owner)} gives both neighbours +${R.anvil}/+${R.anvil} for good.`],
  dragonegg: ['Dragon egg', (friend, owner) => `After ${R.dragonegg} matches ${side(owner)} it leaves an egg: a pet in its last form.`],
  jar: ['Storm jar', (friend, owner) => `Every 3rd strong hit of ${owner === 'you' ? 'yours' : `${owner}'s`} brings ${R.jar} damage to the strongest enemy.`],
  chime: ['Wind chime', (friend, owner) => `Each pet that ${owner} ${owner === 'you' ? 'send' : 'sends'} over gets +${R.chime}/+${R.chime} for good.`],
  pillow: ['Cloud pillow', (friend, owner) => `The pet that rests ${side(owner)} gets +${R.pillow}/+${R.pillow} every night, for good.`],
  kite: ['Kite', (friend, owner) => `When one of ${whose(owner)} pets falls, the first hit of the next does double.`],
  chart: ['Star chart', (friend, owner) => `One more pet and one more food in ${whose(owner)} shop.`],
  lighthouse: ['Lighthouse lamp', () => 'On both sides the last enemy comes to the front and misses its first hit.'],
  whirlshell: ['Whirl shell', (friend, owner) => `Every ${nth(R.whirlshell)} clash the first enemy ${side(owner)} gets dizzy and misses.`],
  pearl: ['Turtle pearl', (friend, owner) => `The first hit on each of ${whose(owner)} pets does half.`],
  feather: ['Phoenix feather', (friend, owner) => `The first of ${whose(owner)} pets to fall rises with half its health.`],
  horn: ['Eclipse horn', (friend, owner) => `${Whose(owner)} strong hits do ${damage(R.horn)}.`],
  rockdrum: ['Rock drum', () => `Every 3rd clash: ${R.rockdrum} damage to every enemy.`],
  raincloud: ['Rain cloud', () => 'You have beaten Rocumulus together.'],
  antler: ['Antler of light', () => 'You have beaten Thunderhart together.'],
  dragonmoon: ['Dragon moon', () => 'You have beaten Moonarch together.'],
};
export const relicLine = (id, friend = 'your partner', owner = friend === 'you' ? 'your partner' : 'you') => RELIC[id][1](friend, owner);

// ---------------------------------------------------------------- the lands, their rulers and the wild ones

export const LAND = { sea: 'The sea', volcano: 'The volcano', sky: 'The sky' };
export const regionName = (region) => LAND[region] ?? '';
const LANDS = {
  flotsam: ['Flotsam', 'Every morning one thing lies on the beach, for whoever takes it.'],
  forge: ['Forge', `The first match on each side each day gives +${FORGE}/+${FORGE} more.`],
  tailwind: ['Tailwind', `On each side the first pet that comes over each day gets +${TAILWIND}/+${TAILWIND}.`],
};
/** What the land gives, by region and by the name of the gift: [name, sentence]. */
export const GIFT = { ...LANDS, ...Object.fromEntries(Object.entries(GIFTS).map(([region, gift]) => [region, LANDS[gift]])) };

/** The rule of a boss: [name, sentence, what changes when the boss has lost half of its health, see angryLine]. It holds for all four lines, ours and theirs, and says so. */
const { whirl, quake, rain, lightning, hunt, eclipse } = RULES;
export const RULE = {
  lure: ['Lure', 'Battle begins: the last in every line, enemies too, comes to the front.', 'The last ones come to the front again.'],
  whirl: ['Whirlpool', `After clash ${from(whirl.every)} the first in line, enemies too, goes to the back.`, 'The whirlpool turns after every clash.'],
  shell: ['Shells', 'The first hit on every pet and every enemy does nothing.', 'All get new shells.'],
  rebirth: ['Rebirth', 'The first to fall in every line, enemies too, rises with half its health.', 'It rises, and every line can rise once more.'],
  eclipse: ['Eclipse', `Strong hits do ${damage(1 + eclipse.strong)}, yours and theirs.`, `It turns into ${TYPE[eclipse.type]}.`],
  quake: ['Quake', `After clash ${from(quake.every)} all pets and enemies take ${quake.n} damage.`, `Each quake does ${quake.angry.n} damage.`],
  rain: ['Rain', `After each clash all who wait in line, enemies too, get +${rain.n} health.`, `It is healed. The rain gives +${rain.angry.n} health.`],
  lightning: ['Lightning', `After clash ${from(lightning.every)} whoever has the most attack, pet or enemy, takes ${lightning.n} damage.`, 'It is healed. Lightning strikes after every clash.'],
  hunt: ['Night hunt', `Whoever beats somebody, pet or enemy, gets +${hunt.n}/+${hunt.n}.`, `It is healed. Whoever beats somebody gets +${hunt.angry.n}/+${hunt.angry.n}.`],
};

const TRICK = {
  split: () => 'Falls: splits in two.',
  cap: (n) => `One hit never takes more than ${n} from it.`,
  regrow: (n) => `Each clash it gets +${n} health.`,
  pierce: () => 'Its hits go through to the second in line.',
  fireproof: () => 'Fire cannot hurt it.',
  weakest: () => 'Bites whoever has the least health.',
  last: () => 'Jumps over the line and hits the last one.',
  triple: () => 'Its first hit does triple damage.',
  twice: () => 'Hits twice.',
  back: () => 'Whoever it hits goes to the back of the line.',
};
/** What a wild one can do, or null. Bosses have their rule instead. */
export const trickLine = (id) => { const [[key, n] = []] = Object.entries(WILD[id]?.can ?? {}); return key ? TRICK[key](n) : null; };
/** What is different once the boss has lost half of its health. `when`: 'Now', or whose half that is. */
export const angryLine = (rule, when = 'At half its health:') => `${when} ${RULE[rule][2][0].toLowerCase()}${RULE[rule][2].slice(1)}`;

// ---------------------------------------------------------------- what is won, and the levels

export const SPOIL = {
  coins: [`${PURSE} coins`, 'They are yours tomorrow.'],
  egg: ['Egg', 'A rare pet, for nothing.'],
  basket: ['Basket', 'Two foods for nothing.'],
  honey: ['Honey', 'Counts as a match.'],
  soup: ['Soup', `All pets in one line get +${SOUP} health for good.`],
  berry: ['Berries', 'Three of them. Each gives +1/+1 for good.'],
};
export const EGG_LINE = 'A pet of yours evolves: your partner gets an egg.';
/** Where the power of a boss has gone, see battle.trophy. `who`: 'you' or a name. */
export const trophyLine = (who, blow = true) => `${who === 'you' ? 'You' : who} ${blow ? 'landed the last blow' : 'did the most damage'}. It is on ${whose(who)} side now.`;
/** An offer: `by` is 'you' or a name, the other two are pets. */
export const swapLine = (by, u, other) => `${by === 'you' ? 'You offer' : `${by} offers`} ${nameOf(u.id, formOf(u.steps))} for ${nameOf(other.id, formOf(other.steps))}.`;
/** What becomes of the coins that nobody has spent. `line`: my pets. */
export const purseCard = (line) => {
  const keeps = line.reduce((n, pet) => n + power(pet, 'hoard'), 0);
  return { title: 'Your coins', lines: [keeps ? `In the evening ${keeps === 1 ? '1 is' : `up to ${keeps} are`} kept for tomorrow. The rest is gone.` : 'What is left in the evening is gone.'] };
};
/** Three eggs lie in the shop already, and one more has come. */
export const NO_ROOM_LINE = `No room: +${NO_ROOM} coins.`;
export const starLine = (n) => `Star of the fight: +${n}/+${n} for good.`;
export const REST_LINE = 'Only a fifth pet rests here.';
export const PIN_LINE = 'Stays in the shop until you take the pin off.';
const stronger = (level) => Math.round((HARDER[level - 1] - 1) * 100);
/** What each level adds to the ones before it. */
export const LEVEL = {
  1: 'The first way up.', 2: `Enemies are ${stronger(2)} % stronger.`, 3: `Two bosses rule each land, and enemies are ${stronger(3)} % stronger.`, 4: `Enemies are ${stronger(4)} % stronger.`, 5: `${heartsOf(5)} hearts.`,
};

// ---------------------------------------------------------------- cards: { title, type?, tier?, note?, atk?, hp?, lines }

/**
 * @param {string} friend  the partner of whoever has it: 'you', or a name
 * @param {boolean} shop   not mine yet. fighting: it is in the middle of a fight. starter: see tierName
 */
export function petCard(pet, friend, { shop = false, fighting = false, starter = '' } = {}) {
  if (!isPet(pet.id)) return { title: nameOf(pet.id), type: SPROUT.type, atk: pet.atk, hp: pet.hp, lines: [] };
  const steps = pet.steps ?? 0, form = formOf(steps), left = STEPS[form] - steps, lines = [ability({ id: pet.id, steps }, friend)];
  if (!shop && !fighting) lines.push(form < 3 ? `${left === 1 ? 'One match' : `${left} matches`} to ${nameOf(pet.id, form + 1)}.` : `Each further match: +${RIPE}/+${RIPE}${PETS[pet.id].can.glow ? ' for itself' : ''}.`);
  if (pet.used && !shop && power(pet, 'gourmet')) lines.push('It has eaten today.');
  if (pet.chili) lines.push(`Chili: +${CHILI * pet.chili} attack tonight.`);
  if (pet.nut) lines.push(`Nutshell: the ${pet.nut === 1 ? 'next hit does' : `next ${pet.nut} hits do`} half.`);
  if (pet.as) lines.push(`Its hits count as ${TYPE[pet.as]} too, tonight.`);
  if (pet.sent) lines.push(CAME);
  return { title: nameOf(pet.id, form), type: PETS[pet.id].type, tier: PETS[pet.id].tier, note: tierName(pet.id, starter), atk: pet.atk, hp: pet.hp, lines };
}
const CAME = 'It has come over today. It can go back tomorrow.';
const IN_EGG = ['A pet, for nothing.', 'A pet in its second form, for nothing.', 'A pet in its last form, for nothing.'];
/** Who is in it stays a secret until somebody takes it. `from`: why it lies there. */
export const eggCard = (item, from = '') => ({ title: 'Egg', type: PETS[item.id].type, tier: PETS[item.id].tier, note: tierName(item.id), lines: [IN_EGG[formOf(item.steps ?? 0) - 1], from].filter(Boolean) });
/** Why an egg lies there: its own name tells it (see `lay` in logic.js). Out of an evolution on the other side, out of the spoils, or out of a relic. `pets`: everybody on both sides. `friend`: whose pet has evolved. */
export function eggFrom(u, pets, friend) {
  const [, parent, form] = /^(.+)e([23])$/.exec(u) ?? [], pet = pets.find((p) => p.u === parent);
  if (parent) return `From ${friend}: ${pet ? nameOf(pet.id, form - 1) : 'a pet'} evolved.`;
  return u.startsWith('d') ? 'From the relic Dragon egg.' : u.startsWith('x') ? 'Won in a fight.' : '';
}
/** `cost`: what it costs right here. Nothing for a treat, and for what lies on the beach. */
export const foodCard = (id, cost = FOODS[id].cost) => ({ title: FOOD[id][0], note: cost ? many(cost, 'coin') : '', lines: [foodLine(id)] });
export const relicCard = (relic, friend, owner) => ({
  title: RELIC[relic.id][0],
  lines: [relicLine(relic.id, friend, owner), relic.id === 'dragonegg' && relic.n > 0 && (relic.n < R.dragonegg ? `${relic.n} of ${R.dragonegg} matches so far.` : 'Tomorrow its egg lies in the shop.'), relic.sent && CAME, !relic.sent && relic.used && 'Used today.'].filter(Boolean),
});
/** A wild one. A boss tells its rule and what will change it, or has changed it already (`angry`), an elite its trick. */
export function foeCard(foe) {
  const { rule } = WILD[foe.id], trick = trickLine(foe.id);
  return { title: nameOf(foe.id), type: typeOf(foe), atk: foe.atk, hp: foe.hp, lines: rule ? [RULE[rule][1], angryLine(rule, foe.angry ? 'Now' : undefined)] : trick ? [trick] : [] };
}

// ---------------------------------------------------------------- no

const WHY = {
  coins: (n) => `It costs ${many(n, 'coin')}.`, none: 'No coins left.', room: 'No room there.', sent: (pet) => `${pet ? nameOf(pet.id, formOf(pet.steps)) : 'It'} has come over today.`,
  other: 'Not of the same kind.', last: 'Both are in their last form.', type: (as) => `It counts as ${TYPE[as]} already.`,
};
/** Why something in the camp cannot be done: one short sentence. '' if it can be done, or if there is nothing to say (the same place, no such thing). */
export function refusal(state, action, { seat } = {}) {
  if (state?.phase !== 'camp' || !action || (seat !== 0 && seat !== 1) || reduce(state, action, { seat }) !== state) return '';
  const { teams } = state, me = teams[seat], { type, u, to, onto } = action, there = (x) => teams.flatMap((t) => t.line).find((p) => p.u === x);
  const joins = (pet) => { const other = there(onto); return onto === undefined ? teams[action.seat]?.line.length >= ROOM && WHY.room : other && !canMatch(other, pet) && (other.id === pet.id ? other.u !== pet.u && WHY.last : WHY.other); };
  if (type === 'coin' || type === 'roll') return me.gold < ROLL ? WHY.none : '';
  if (type === 'give') return me.relics.find((r) => r.id === action.id)?.sent ? WHY.sent() : '';
  if (type === 'offer' || type === 'swap') { const pet = [[me, u], [teams[1 - seat], action.for]].map(([team, x]) => team.line.find((p) => p.u === x && p.sent)).find(Boolean); return pet ? WHY.sent(pet) : ''; }
  if (type === 'move') { const pet = me.line.find((p) => p.u === u), side = onto === undefined ? action.seat : teams.findIndex((t) => t.line.some((p) => p.u === onto)); return pet ? (side !== seat && pet.sent ? WHY.sent() : joins(pet) || '') : ''; }
  if (type !== 'buy' && type !== 'feed') return '';
  const from = offered(state, seat, u), eats = type === 'feed' && there(to);
  if (!from || isPet(from.item.id) !== (type === 'buy')) return '';
  if (type === 'buy') { const no = joins(from.item); if (no) return no; } else if (eats && FOODS[from.item.id].as && eats.as === FOODS[from.item.id].as) return WHY.type(eats.as);
  return me.gold < from.cost ? WHY.coins(from.cost) : '';
}

/** Whether the next match brings a new form. */
export const evolves = (steps, more = 1) => formOf(Math.min(MAX, steps + more)) > formOf(steps);
