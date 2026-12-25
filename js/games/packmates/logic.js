// Packmates rules. Pure: no DOM, no clock, no Math.random. Both browsers run this and must agree.
//
// A run goes up three floors, the sea, the volcano and the sky. Each has three fights: an easy one, an elite and a boss. Both players share the hearts.
// A lost fight costs one, and after a new morning the same fight comes again.
//
// state = {
//   seed, level,                    1 to 5
//   phase                           'starter' and 'relic' (each picks one), 'camp', 'half' (half-time of a boss fight), 'spoils' (each picks one), 'over'
//   day                             0 to 8, the fight that comes next. In 'spoils' it is the next one already, battle.day is the one that was won
//   morning                         counts the camps. A lost fight comes again, so there can be more of them than days
//   hearts, won                     won: true or false at the end, null before
//   route: [{ region, boss, rules: [rule, …], fights: [easy, elite, boss], turned: [bool, …] }]     three floors, all known from the start
//   starters: [id, id, id], cast: [[id, …], [id, …], [id, …]]                                       the pets of this run: tier 1, 2 and 3
//   offer: [id, …], picks: [id | null, id | null]                                                   what lies there to be picked, and who wants what
//   finds: null | { egg: item, basket: [item, item], honey: item, soup: item, berry: [item, item, item] }     after an easy fight: what is in the things that may lie there
//   teams: [team, team]             by seat
//   beach: item | null              at the sea: one thing, for whoever takes it first
//   foes: { together, boards: [[foe], [foe]] }                                                      the next fight. together: the same creature on both boards
//   half: null | { lines: [[pet], [pet]], foes, snacks: [[item, item], [item, item]], fed: [null | { id, to }, …] }     only in 'half', see halfTime()
//   battle: null | { …what fight() takes, morning, won, hearts, stars: [u | null, u | null], star, trophy }     the last fight. won is null at half-time.
//                                   hearts: after it. stars: the best pet of each gets star/star for good. trophy: null | { id, seat, blow }, the power of a boss
//                                   and who has got it: whoever landed the last blow, or if that was nobody's pet (blow: false) whoever did more damage
//   tally: [{ … }, { … }]           by seat, for the awards, see TALLY
//   log, count, last
// }
// team = { gold, line: [pet], relics: [{ id, sent, used, n }], shop: { n, pets: [item | null], foods: [item | null], eggs: [item], treats: [item] }, ready, wish, offer, gifted, saved }
//        line      front first. The fifth place is for one that rests
//        shop      n: how often it was rolled. eggs and treats cost nothing and stay until they are taken: pets (three at most), and food
//        relics    n: only the dragon egg counts, the matches on its side
//        offer     null | { u, for }: a pet of mine that I offer for one of my partner's
//        gifted    the land has given on this side today: at the volcano for the first match, in the sky for the first pet that has come over. saved: coins that Squoak keeps for tomorrow
// pet  = { u, id, steps, atk, hp, chili, nut, as, sent, used }      chili, nut: how many it has eaten. as: the type it has on top tonight, or null. used: its once a day is done
// item = { u, id, pinned?, atk?, hp?, steps? }                      a pet if isPet(id), else a food
// foe  = { u, id, atk, hp }
//
// `u` is the name of a thing and depends only on where it came from. So a late click never means something else.
//
// ACTIONS. In 'starter', 'relic' and 'spoils':
//   { type: 'pick', id }                                        what the partner has not. Until both have one, everybody can change their mind
// In the camp:
//   { type: 'buy', u, seat, at } or { type: 'buy', u, onto }    a pet from my shop, an egg, one from the beach. Into a line (both are open to me), or onto its match
//   { type: 'move', u, seat, at } or { type: 'move', u, onto }  the same with a pet of my line. Each can go over to the partner once a day
//   { type: 'offer', u, for }                                   a pet of my line for one of my partner's. The same one again takes the offer back
//   { type: 'swap', u, for }                                    yes to what the partner offers: u is mine, for is theirs. They change places, and both have come over today
//   { type: 'feed', u, to }                                     food from my shop, a treat, or from the beach, for any pet
//   { type: 'sell', u }                                         a pet of my line, or an egg: one coin for each form
//   { type: 'roll', n }   { type: 'pin', u }   { type: 'coin', morning }   { type: 'give', id }   { type: 'please', u }
//   { type: 'ready', on, morning }                              once both have said it: evening, battle
// At half-time:
//   { type: 'move', u, seat, at }                               a pet that stands on my side. Each can go over once
//   { type: 'feed', u, to }                                     one of my two snacks, for any pet
//   { type: 'ready', on, morning, half: true }                  once both have said it: the second half
//
// `log` holds the last few actions with what they did, in the order in which it happened, so that both pages can show it:
// { id, type, seat, u, to, did: [{ by, to, atk, hp, form? } | { by, gold, seat, full? } | { by, egg, seat }] }. `by` is a pet, a relic, a food, a gift of the
// land, 'match', 'evolve' (then with the new form), or 'egg' (from the spoils). egg: the name of the one that now lies in the shop of `seat`. full: there was no
// room for an egg, so its owner got gold. `id` counts the actions of one player, so it stays the same when the host puts one of the partner's actions first.
import { createRng } from '../../core/rng.js';
import { PLACES, fight, snack } from './fight.js';
import {
  CHILI, EGGS, EVOLVE, FIGHT_IDS, FINDS, FOODS, FORGE, HARDER, MAX, REGIONS, RELICS, RIPE, SIMPLE, SLOW, SNACKS, SOUP, SPOILS, STARTERS, STEPS, TAILWIND, TIERS, WILD,
  boardsOf, born, evening, formOf, grown, helpings, isFood, isPet, isRelic, kept, larder, power, wildOf,
} from './roster.js';

export { PLACES };
export const ROOM = PLACES + 1;    // the last place is for a pet that rests
export const DAYS = 9;
export const LEVELS = 5;
export const PRICE = 3;            // of any pet
export const ROLL = 1;
export const OFFER = 4;            // relics to choose from. Each player takes one
export const PURSE = 5;            // the coins among the spoils
export const CAST = 3;             // so many of the five pets of a tier are in a run
export const NEST = 3;             // so many eggs lie in a shop at most
export const NO_ROOM = 2;          // the coins for one more
export const STAR = [1, 1, 2];     // by floor: what the best pet of a fight gains
export const STOCK = [{ pets: 3, foods: 1 }, { pets: 3, foods: 2 }, { pets: 4, foods: 2 }]; // by floor
/** Level 2: one coin less, stronger wild ones. 3: one coin less again, a second ruler, stronger ones again. 4: even stronger ones. 5: fewer hearts. Each one has all that comes before it. */
export const goldOf = (level) => Math.max(5, 8 - level);
export const heartsOf = (level) => (level >= 5 ? 2 : 3);
const TOLD = 8;                    // actions in the log
const FLOTSAM = ['berry', 'chili', 'nut', 'seaweed', 'honey', 'soup'];

const SEATS = [0, 1];
export const floorOf = (day) => Math.floor(day / 3);
export const stepOf = (day) => day % 3;
const rngFor = (s, ...what) => createRng(`packmates:${s.seed}:${what.join(':')}`);
const holds = (team, id) => team.relics.some((r) => r.id === id);
/** A relic that does something once a day, if it has not done it yet. */
const fresh = (team, id) => team.relics.find((r) => r.id === id && !r.used);

// ---------------------------------------------------------------- what the seed brings

function routeOf(s, floor) {
  const rng = rngFor(s, 'route', floor), region = REGIONS[floor], bosses = rng.shuffle(wildOf(region, 'boss'));
  const fights = [rng.pick(FIGHT_IDS.filter((id) => id.startsWith(`${region}-`))), rng.pick(wildOf(region, 'elite')), bosses[0]];
  return { region, boss: bosses[0], rules: bosses.slice(0, s.level >= 3 ? 2 : 1).map((id) => WILD[id].rule), fights, turned: [rng.int(2) === 1, rng.int(2) === 1, false] };
}

/** Who waits at a fight. It needs nothing but the route and the level, so everybody can look ahead. */
export function foesOf({ route, level }, day) {
  const { fights, turned } = route[floorOf(day)], { together, boards } = boardsOf(fights[stepOf(day)]), more = HARDER[level - 1];
  const named = boards.map((row, b) => row.map((m, i) => ({ u: `w${day}.${b}.${i}`, id: m.id, atk: Math.round(m.atk * more), hp: Math.round(m.hp * more) })));
  return { together, boards: together ? [named[0], named[0].map((m) => ({ ...m }))] : turned[stepOf(day)] ? [named[1], named[0]] : named };
}

/** What the shops of a floor can have. */
export const kindsOf = (s, floor) => [...s.starters, ...s.cast.slice(0, floor + 1).flat()];
const petItem = (u, id, floor, steps = 0) => ({ u, id, ...born(id, floor, steps), steps });

/** The shop of a player after `n` rolls. What is pinned stays in its place. */
export function stock(s, seat, n) {
  const rng = rngFor(s, 'shop', s.morning, seat, n), floor = floorOf(s.day), { shop } = s.teams[seat], more = holds(s.teams[seat], 'chart') ? RELICS.chart : 0;
  const fill = (row, count, ids, make) => {
    const size = Math.max(count + more, row.findLastIndex((x) => x?.pinned) + 1);
    return Array.from({ length: size }, (_, i) => { const id = rng.pick(ids); return row[i]?.pinned ? row[i] : { ...make(i, id), pinned: false }; });
  };
  return {
    n,
    pets: fill(shop.pets, STOCK[floor].pets, kindsOf(s, floor), (i, id) => petItem(`p${s.morning}.${seat}.${n}.${i}`, id, floor)),
    foods: fill(shop.foods, STOCK[floor].foods, larder(floor), (i, id) => ({ u: `f${s.morning}.${seat}.${n}.${i}`, id })),
    eggs: shop.eggs, treats: shop.treats,
  };
}

/** Flotsam: a pet or something to eat. */
function washedUp(s) {
  if (REGIONS[floorOf(s.day)] !== 'sea') return null;
  const rng = rngFor(s, 'beach', s.morning), u = `b${s.morning}`;
  return rng.int(2) ? petItem(u, rng.pick(kindsOf(s, 0)), 0) : { u, id: rng.pick(FLOTSAM) };
}

/** The pet in an egg is one tier above the floor. */
const hatchling = (s, u, floor, steps = 0) => petItem(u, rngFor(s, 'egg', u).pick(s.cast[Math.min(2, floor + 1)]), floor, steps);
/** An egg comes to a player. If there is no room for it, coins do: nothing that somebody gives is ever lost. */
function lay(s, seat, egg, by, did) {
  const t = s.teams[seat], { eggs } = t.shop;
  t.ready = false;
  if (eggs.length < NEST) { eggs.push(egg); did.push({ by, egg: egg.u, seat }); } else { t.gold += NO_ROOM; did.push({ by, gold: NO_ROOM, seat, full: true }); }
}

/**
 * The relics that lie there to choose from, `turn` 0 at home and then 1 to 5. All of them are in one pile from the start, so nothing comes twice and no two runs are
 * alike. The first four are simple ones, the last four help at once. The pile is one short: that place is for one of the first four, which nobody has taken.
 */
function pile(s, turn) {
  const rng = rngFor(s, 'relics'), first = rng.shuffle(SIMPLE).slice(0, OFFER), rest = rng.shuffle(FINDS.filter((id) => !first.includes(id))), last = rest.filter((id) => !SLOW.includes(id)).slice(0, OFFER);
  const free = (id) => !s.teams.some((t) => t.relics.some((x) => x.id === id));
  return [...first, ...rest.filter((id) => !last.includes(id)), first.find(free), ...last].slice(turn * OFFER, (turn + 1) * OFFER).filter((id) => id && free(id));
}

/** What lies there after a fight that was won. `s.day` is the next one already. */
function spoils(s) {
  const { day, morning } = s.battle, floor = floorOf(day);
  s.phase = 'spoils';
  s.picks = [null, null];
  if (stepOf(day) === 0) {
    const rng = rngFor(s, 'spoils', day), treat = (i, id) => ({ u: `x${morning}.${i}`, id }), foods = larder(floor).filter((id) => id !== 'honey'), basket = [treat(1, rng.pick(foods)), treat(2, rng.pick(foods))], drawn = rng.shuffle(SPOILS).slice(0, OFFER);
    s.offer = SPOILS.filter((id) => drawn.includes(id));
    s.finds = { egg: hatchling(s, `x${morning}.0`, floor), basket, honey: treat(3, 'honey'), soup: treat(4, 'soup'), berry: [5, 6, 7].map((i) => treat(i, 'berry')) };
  } else s.offer = pile(s, 2 * floor + stepOf(day));
}

// ---------------------------------------------------------------- the run

const petOf = ({ u, id, atk, hp, steps = 0 }) => ({ u, id, steps, atk, hp, chili: 0, nut: 0, as: null, sent: false, used: false });
const relicOf = (id) => ({ id, sent: false, used: false, n: 0 });
/**
 * For the awards. best: the biggest hit. strong: how many strong ones. downs: how often each kind of its pets fell. last: the closest fight that was won with one
 * single pet left, { id, steps, hp }. rescues: how often this team came over to help. found: what it got for nothing. The rest are numbers of things.
 */
const TALLY = () => ({ damage: 0, best: null, strong: 0, beaten: 0, fallen: 0, downs: {}, last: null, rescues: 0, gifts: { pet: 0, coin: 0, food: 0, relic: 0 }, matches: 0, evolutions: 0, rolls: 0, found: [] });

export function setup({ seed, options, startingSeat = 0 } = {}) {
  const wanted = Math.trunc(Number(options?.level)), s = {
    seed: String(seed),
    level: wanted >= 1 && wanted <= LEVELS ? wanted : 1,
    phase: 'starter',
    day: 0,
    morning: 0,
    hearts: 0,
    won: null,
    route: [], starters: [], cast: [],
    offer: [], picks: [null, null], finds: null,
    teams: SEATS.map(() => ({ gold: 0, line: [], relics: [], shop: { n: 0, pets: [], foods: [], eggs: [], treats: [] }, ready: false, wish: null, offer: null, gifted: false, saved: 0 })),
    beach: null,
    foes: { together: false, boards: [[], []] },
    half: null,
    battle: null,
    tally: SEATS.map(TALLY),
    log: [],
    count: [0, 0],                 // actions of each player
    last: { n: 0, type: 'setup', seat: startingSeat === 1 ? 1 : 0 },
  };
  s.hearts = heartsOf(s.level);
  s.route = REGIONS.map((_, floor) => routeOf(s, floor));
  s.starters = STARTERS.map((three, i) => rngFor(s, 'starter', i).pick(three));
  s.cast = TIERS.map((five, i) => { const drawn = rngFor(s, 'cast', i).shuffle(five).slice(0, CAST); return five.filter((id) => drawn.includes(id)); });
  s.offer = s.starters.slice();
  s.foes = foesOf(s, 0);
  return s;
}

/** A new morning: gold, new shops, and what the night has brought. `gained`: by seat, more gold. */
function dawn(s, gained, did) {
  s.morning++;
  s.phase = 'camp';
  s.offer = [];
  s.picks = [null, null];
  s.finds = null;
  s.foes = foesOf(s, s.day);
  for (const seat of SEATS) {
    const t = s.teams[seat], egg = t.relics.find((r) => r.id === 'dragonegg');
    t.line.forEach((pet, i) => { Object.assign(pet, { chili: 0, nut: 0, as: null, sent: false, used: false }); if (i >= PLACES && holds(t, 'pillow')) { pet.atk += RELICS.pillow; pet.hp += RELICS.pillow; } });
    const hatches = egg && egg.n >= RELICS.dragonegg;
    if (hatches) t.relics = t.relics.filter((r) => r !== egg);
    for (const r of t.relics) { r.sent = false; r.used = false; }
    Object.assign(t, { gold: goldOf(s.level) + (holds(t, 'piggy') ? RELICS.piggy : 0) + t.saved + gained[seat], saved: 0, ready: false, wish: null, offer: null, gifted: false });
    t.shop = stock(s, seat, 0);
    if (hatches) lay(s, seat, hatchling(s, `d${s.morning}`, 2, STEPS[2]), 'dragonegg', did);
  }
  s.beach = washedUp(s);
}

/** Both are ready: evening, then the battle. */
function night(s, did) {
  const input = {
    lines: s.teams.map((t) => t.line.map((p) => ({ ...p }))), evening: s.teams.map((t) => evening(t.line, t.gold)), relics: s.teams.map((t) => t.relics.map((r) => r.id)),
    foes: s.foes, rules: s.route[floorOf(s.day)].rules, day: s.day, half: null,
  };
  s.teams.forEach((t, seat) => { t.saved = kept(t.line, t.gold); t.gold = 0; t.line = grown(t.line, input.evening[seat]); t.ready = false; t.wish = null; t.offer = null; });
  s.beach = null;
  const r = fight(input);
  s.battle = { ...input, morning: s.morning, won: null, hearts: s.hearts, stars: [null, null], star: 0, trophy: null };
  if (r.half) halfTime(s, r); else after(s, r, did);
}

/** The boss has lost half of its health. Whoever still stands does so with what it has now, and can be moved and fed. After the battle all of this is forgotten. */
function halfTime(s, r) {
  const stands = ({ u, id, steps, atk, hp, full, nut, as, shell, lives, seat, used }) => ({ u, id, steps, atk, hp, full, nut, as, shell: shell > 0, lives, home: seat, sent: false, used });
  const foe = ({ u, id, type, atk, hp, full }) => ({ u, id, type, atk, hp, full });
  s.phase = 'half';
  s.half = {
    lines: r.pets.map((line) => line.map(stands)), foes: { together: true, boards: SEATS.map(() => r.foes.map(foe)) },
    snacks: SEATS.map((seat) => rngFor(s, 'snacks', s.morning, seat).shuffle(SNACKS).slice(0, 2).map((id, i) => ({ u: `a${s.morning}.${seat}.${i}`, id }))), fed: [null, null],
  };
}

/** The battle is over. */
function after(s, r, did) {
  const { battle } = s, { won } = r, floor = floorOf(s.day), was = s.tally.map((t) => t.damage);
  count(s, r);
  s.half = null;
  if (won) {
    battle.star = STAR[floor];
    battle.stars = SEATS.map((seat) => { const u = best(battle.lines[seat], r.steps); const pet = s.teams[seat].line.find((p) => p.u === u); if (pet) { pet.atk += battle.star; pet.hp += battle.star; } return u; });
    if (stepOf(s.day) === 2 && s.day < DAYS - 1) {
      const by = striker(battle, r.steps), [mine, yours] = s.tally.map((t, i) => t.damage - was[i]);
      battle.trophy = { id: WILD[s.route[floor].boss].trophy, seat: by ?? (yours > mine ? 1 : 0), blow: by !== null };
      s.teams[battle.trophy.seat].relics.push(relicOf(battle.trophy.id));
    }
  } else s.hearts--;
  battle.won = won;
  battle.hearts = s.hearts;
  for (const t of s.teams) t.ready = false;
  if (!s.hearts || (won && s.day === DAYS - 1)) { s.phase = 'over'; s.won = won; return; }
  if (won) { s.day++; spoils(s); } else dawn(s, [0, 0], did);
}

const hitsOf = (steps) => steps.flatMap((e) => e.hits ?? []);
/** What a sprout does, whoever has left it behind has done: `p1.0.0s2` is `p1.0.0`. The two starters are called `s0` and `s1` themselves. */
const parentOf = (u) => u.replace(/(.)s\d+$/, '$1');
/** Whose pet has beaten the last wild one, 0 or 1. null if it was a relic or the ruler's own power. */
function striker({ lines, foes }, steps) {
  const wild = new Set(foes.boards.flat().map((m) => m.u)), blows = steps.flatMap((e) => (e.t === 'fall' ? e.who.map((u, i) => [u, e.by[i]]) : [])).filter(([u]) => wild.has(u.replace(/[ab]$/, ''))), by = blows.at(-1)?.[1] ?? null;
  const seat = by === null ? -1 : lines.findIndex((line) => line.some((p) => p.u === parentOf(by)));
  return seat < 0 ? null : seat;
}
/** The pet of a line that took the most health from wild ones, or null. */
function best(line, steps) {
  const sum = new Map(line.map((p) => [p.u, 0]));
  for (const { by, n } of hitsOf(steps)) if (sum.has(by)) sum.set(by, sum.get(by) + n);
  let top = null;
  for (const [u, n] of sum) if (n > 0 && (top === null || n > sum.get(top))) top = u;
  return top;
}
function count(s, r) {
  const { lines } = s.battle, home = new Map(lines.flatMap((line, seat) => line.map((p) => [p.u, { seat, id: p.id, steps: p.steps }]))), names = new Map(s.battle.foes.boards.flat().map((m) => [m.u, m.id]));
  const whose = (u) => home.get(parentOf(u));
  for (const { by, to, n, strong } of hitsOf(r.steps)) {
    const pet = whose(by), t = pet && s.tally[pet.seat];
    if (!pet || home.has(to)) continue;
    t.damage += n;
    if (strong) t.strong++;
    if (home.has(by) && n > (t.best?.n ?? 0)) t.best = { n, id: pet.id, steps: pet.steps, to: names.get(to.replace(/[ab]$/, '')) ?? null };
  }
  for (const e of r.steps) {
    if (e.t === 'fall') e.who.forEach((u, i) => {
      const pet = whose(u), by = e.by[i] && whose(e.by[i]), t = pet && s.tally[pet.seat];
      if (pet) { t.fallen++; if (home.has(u)) t.downs[pet.id] = (t.downs[pet.id] ?? 0) + 1; } else if (by) s.tally[by.seat].beaten++;
    });
    if (e.t === 'walk' && e.side === 'pets') s.tally[1 - e.to].rescues++;
  }
  const left = r.pets.flat(), hero = r.won && left.length === 1 && home.get(left[0].u), t = hero && s.tally[hero.seat];
  if (hero && !(t.last?.hp <= left[0].hp)) t.last = { id: hero.id, steps: hero.steps, hp: left[0].hp };
}

// ---------------------------------------------------------------- growing and giving. All of these change the copy they get

/** A copy of the state that an action may change. */
const copy = (s) => ({
  ...s,
  teams: s.teams.map((t) => ({ ...t, line: t.line.map((p) => ({ ...p })), relics: t.relics.map((r) => ({ ...r })), shop: { ...t.shop, pets: t.shop.pets.slice(), foods: t.shop.foods.slice(), eggs: t.shop.eggs.slice(), treats: t.shop.treats.slice() } })),
  tally: s.tally.map((t) => ({ ...t, gifts: { ...t.gifts }, downs: { ...t.downs }, found: t.found.slice() })),
});

/** Two of a kind, but never two last forms: one of them would be lost. */
export const canMatch = (a, b) => a.id === b.id && a.u !== b.u && (a.steps < MAX || b.steps < MAX);
export const canEat = (pet, id) => (FOODS[id].as ? pet.as !== FOODS[id].as : id !== 'apple');

function gain(pet, by, atk, hp, did, more) {
  if (!atk && !hp) return;
  did.push({ by, to: pet.u, atk, hp, ...more });
  pet.atk += atk;
  pet.hp += hp;
}

/**
 * Two of a kind become one. The one that stays takes the better numbers, one more of each, the steps of the other one and one more. A last form has no more steps
 * to go, so it gains more. Honey does the same without another one. Every evolution puts an egg into the shop of the partner, also when somebody `young`, from an
 * egg has brought the form. One from a line has had its egg already.
 */
function match(s, seat, pet, comes, by, did, { young = false, times = 1 } = {}) {
  const team = s.teams[seat], was = formOf(pet.steps), form = Math.max(was, formOf(comes?.steps ?? 0)), hot = REGIONS[floorOf(s.day)] === 'volcano' && !team.gifted, more = times * (form === 3 ? RIPE : 1);
  gain(pet, by, Math.max(pet.atk, comes?.atk ?? 0) + more - pet.atk, Math.max(pet.hp, comes?.hp ?? 0) + more - pet.hp, did);
  if (hot) { team.gifted = true; gain(pet, 'forge', FORGE, FORGE, did); }
  if (holds(team, 'anvil')) { const i = team.line.indexOf(pet); for (const p of [team.line[i - 1], team.line[i + 1]]) if (p) gain(p, 'anvil', RELICS.anvil, RELICS.anvil, did); }
  pet.steps = Math.min(MAX, pet.steps + (comes?.steps ?? 0) + 1);
  if (comes) { pet.chili += comes.chili; pet.nut += comes.nut; pet.as ??= comes.as; }
  s.tally[seat].matches++;
  for (const x of team.relics) if (x.id === 'dragonegg') x.n++;
  for (let f = (young ? was : form) + 1; f <= formOf(pet.steps); f++) {
    gain(pet, 'evolve', EVOLVE[f], EVOLVE[f], did, { form: f });
    if (holds(team, 'cocoon')) gain(pet, 'cocoon', RELICS.cocoon, RELICS.cocoon, did);
    lay(s, 1 - seat, hatchling(s, `${pet.u}e${f}`, floorOf(s.day), EGGS[f]), pet.u, did);
    s.tally[seat].evolutions++;
  }
}

/** Something has gone over from one player to the other. That brings gold once a day, to either of them, if somebody waits for it. */
function gift(s, from, kind, did) {
  const me = s.teams[from], other = s.teams[1 - from], bottle = fresh(me, 'bottle');
  other.ready = false;
  s.tally[from].gifts[kind]++;
  const crabs = kind === 'pet' ? other.line.filter((p) => !p.used && power(p, 'coins')) : [], n = Math.max(0, ...crabs.map((p) => power(p, 'coins')));
  if (n) { // however many of them wait there, the best one gets it for all
    did.push({ by: crabs.find((p) => power(p, 'coins') === n).u, gold: n, seat: 1 - from });
    other.gold += n;
    for (const p of crabs) p.used = true;
  }
  if (!bottle) return;
  bottle.used = true;
  me.gold += RELICS.bottle;
  did.push({ by: 'bottle', gold: RELICS.bottle, seat: from });
}

/** Where a pet would go: { seat, at } or { seat, onto }, or null if it cannot go there. `gone` is the pet itself, if it stands in a line. */
function target(s, pet, { seat, at, onto }, gone) {
  if (onto !== undefined) {
    const there = SEATS.find((i) => s.teams[i].line.some((p) => p.u === onto)), other = there === undefined ? null : s.teams[there].line.find((p) => p.u === onto);
    return other && canMatch(other, pet) ? { seat: there, onto } : null;
  }
  if (seat !== 0 && seat !== 1) return null;
  const many = s.teams[seat].line.length - (gone && s.teams[seat].line.includes(gone) ? 1 : 0);
  return Number.isInteger(at) && at >= 0 && at <= many && many < ROOM ? { seat, at } : null;
}

/** A pet joins a line, or one of its kind. */
function land(s, pet, to, mine, did, young = false) {
  const team = s.teams[to.seat], over = to.seat !== mine, visit = power(pet, 'visit');
  let here = pet;
  if (over) pet.sent = true;
  if (to.onto === undefined) team.line.splice(to.at, 0, pet); else { here = team.line.find((p) => p.u === to.onto); match(s, to.seat, here, pet, 'match', did, { young }); }
  if (!over) return;
  team.ready = false;
  welcome(s, mine, here, visit, did);
}

/** Somebody has come over from the partner, and may have become one with a pet that was there already. Whatever waits on that side does its part. */
function welcome(s, from, here, visit, did) {
  const team = s.teams[1 - from], mat = fresh(team, 'mat');
  if (REGIONS[floorOf(s.day)] === 'sky' && !team.gifted) { team.gifted = true; gain(here, 'tailwind', TAILWIND, TAILWIND, did); }
  if (mat) { mat.used = true; gain(here, 'mat', RELICS.mat, RELICS.mat, did); }
  if (holds(s.teams[from], 'chime')) gain(here, 'chime', RELICS.chime, RELICS.chime, did);
  if (visit) for (const p of team.line) if (p !== here) gain(p, here.u, 0, visit, did);
  gift(s, from, 'pet', did);
}

/** What I may take, wherever it lies: { item, cost, out(copy) }, or null. */
export function offered(s, seat, u) {
  if (typeof u !== 'string') return null;
  const { shop } = s.teams[seat], other = s.teams[1 - seat].shop, phone = s.teams[seat].relics.find((r) => r.id === 'phone'), found = (t, id) => { const { found } = t.tally[seat]; if (found.length < 40) found.push(id); };
  for (const [side, stall] of [[seat, shop], [1 - seat, other]]) for (const row of ['pets', 'foods']) {
    const i = stall[row].findIndex((x) => x?.u === u);
    if (i < 0 || (side !== seat && !phone)) continue;
    const item = stall[row][i], cost = row === 'pets' ? PRICE : FOODS[item.id].cost, cheap = side !== seat && !phone.used;
    return { item, cost: cheap ? Math.min(cost, RELICS.phone) : cost, out: (t) => { t.teams[side].shop[row][i] = null; if (side !== seat) t.teams[seat].relics.find((r) => r.id === 'phone').used = true; } };
  }
  for (const row of ['eggs', 'treats']) { const i = shop[row].findIndex((x) => x.u === u); if (i >= 0) return { item: shop[row][i], cost: 0, out: (t) => { t.teams[seat].shop[row].splice(i, 1); found(t, shop[row][i].id); } }; }
  return s.beach?.u === u ? { item: s.beach, cost: 0, out: (t) => { t.beach = null; found(t, s.beach.id); } } : null;
}

// ---------------------------------------------------------------- actions

/** Illegal and malformed actions return the SAME state object. */
export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || !action || typeof action !== 'object' || (seat !== 0 && seat !== 1)) return state;
  const can = Object.hasOwn(DO, state.phase) ? DO[state.phase] : null, type = action.type === 'offer' && answers(state, action, seat) ? 'swap' : action.type;
  if (!can || typeof type !== 'string' || !Object.hasOwn(can, type)) return state;
  const did = [], next = can[type](state, action, seat, did);
  if (next === state) return state;
  const many = state.count.map((n, i) => (i === seat ? n + 1 : n)), told = { id: `${seat}.${many[seat]}`, type, seat, u: action.u ?? action.id ?? null, to: action.onto ?? action.to ?? action.for ?? null, did };
  return { ...next, teams: tidy(next.teams), count: many, log: [...state.log.slice(1 - TOLD), told], last: { n: state.last.n + 1, type, seat } };
}

const onSide = (team, u) => team.line.some((p) => p.u === u) || team.relics.some((r) => r.id === u) || [team.shop.pets, team.shop.foods, team.shop.eggs, team.shop.treats].some((row) => row.some((x) => x?.u === u));
/** A wish is gone as soon as its thing is. */
const open = (teams, i) => teams[i].wish === null || teams[i].wish === 'coin' || onSide(teams[1 - i], teams[i].wish);
/** Whether a pet of this team may go over today. */
const goes = (team, u) => team.line.some((p) => p.u === u && !p.sent);
/** An offer is gone as soon as one of the two is gone, or cannot go over any more. */
const stands = (teams, i) => teams[i].offer === null || (goes(teams[i], teams[i].offer.u) && goes(teams[1 - i], teams[i].offer.for));
/** Whether that is just what the partner offers, seen from the other side. */
const answers = ({ teams }, { u, for: other }, seat) => { const { offer } = teams[1 - seat]; return !!offer && offer.u === other && offer.for === u; };
const tidy = (teams) => (SEATS.every((i) => open(teams, i) && stands(teams, i)) ? teams : teams.map((t, i) => ({ ...t, wish: open(teams, i) ? t.wish : null, offer: stands(teams, i) ? t.offer : null })));
const change = (teams, seat, patch) => teams.map((t, i) => (i === seat ? { ...t, ...patch } : t));

const PICK = {
  pick(state, { id }, seat, did) {
    if (!state.offer.includes(id) || state.picks.includes(id)) return state;
    const picks = state.picks.map((x, i) => (i === seat ? id : x));
    if (picks.includes(null)) return { ...state, picks };
    const s = { ...copy(state), picks }, { finds } = s;
    if (s.phase === 'starter') {
      s.teams.forEach((t, i) => { t.line = [petOf({ u: `s${i}`, id: picks[i], ...born(picks[i], 0) })]; });
      s.phase = 'relic';
      s.offer = pile(s, 0);
      s.picks = [null, null];
      return s;
    }
    picks.forEach((x, i) => {
      const { relics, shop } = s.teams[i];
      if (isRelic(x)) relics.push(relicOf(x));
      else if (x !== 'egg') shop.treats.push(...[finds?.[x] ?? []].flat());
    });
    dawn(s, picks.map((x) => (x === 'coins' ? PURSE : 0)), did);
    if (picks.includes('egg')) lay(s, picks.indexOf('egg'), finds.egg, 'egg', did);
    return s;
  },
};

const CAMP = {
  buy(state, action, seat, did) {
    const from = offered(state, seat, action.u);
    if (!from || !isPet(from.item.id) || state.teams[seat].gold < from.cost) return state;
    const pet = petOf(from.item), to = target(state, pet, action);
    if (!to) return state;
    const s = copy(state), me = s.teams[seat];
    me.gold -= from.cost;
    me.ready = false;
    from.out(s);
    land(s, pet, to, seat, did, true);
    return s;
  },

  move(state, action, seat, did) {
    const pet = state.teams[seat].line.find((p) => p.u === action.u);
    if (!pet) return state;
    const to = target(state, pet, action, pet), over = to && to.seat !== seat;
    if (!to || (over && !goes(state.teams[seat], pet.u)) || (!over && to.at === state.teams[seat].line.indexOf(pet))) return state;
    const s = copy(state), me = s.teams[seat], mine = me.line.find((p) => p.u === pet.u);
    me.line = me.line.filter((p) => p !== mine);
    me.ready = false;
    land(s, mine, to, seat, did);
    return s;
  },

  /** Mine for yours, also when both lines are full. The same one again takes it back. */
  offer(state, { u, for: other }, seat) {
    const { teams } = state, { offer } = teams[seat];
    return goes(teams[seat], u) && goes(teams[1 - seat], other) ? { ...state, teams: change(teams, seat, { offer: offer?.u === u && offer.for === other ? null : { u, for: other } }) } : state;
  },

  swap(state, action, seat, did) {
    const { u, for: other } = action;
    if (!answers(state, action, seat)) return state;
    const s = copy(state), two = [[1 - seat, other], [seat, u]].map(([from, name]) => { const at = s.teams[from].line.findIndex((p) => p.u === name), pet = s.teams[from].line[at]; return { from, at, pet }; });
    two.forEach(({ from, pet }, i) => { s.teams[1 - from].line[two[1 - i].at] = pet; pet.sent = true; });
    for (const t of s.teams) { t.ready = false; t.offer = null; }
    for (const { from, pet } of two) welcome(s, from, pet, power(pet, 'visit'), did);
    return s;
  },

  feed(state, { u, to }, seat, did) {
    const from = offered(state, seat, u), there = SEATS.find((i) => state.teams[i].line.some((p) => p.u === to));
    if (!from || !isFood(from.item.id) || there === undefined || state.teams[seat].gold < from.cost || !canEat(state.teams[there].line.find((p) => p.u === to), from.item.id)) return state;
    const s = copy(state), { id } = from.item, team = s.teams[there], pet = team.line.find((p) => p.u === to), n = helpings(pet);
    s.teams[seat].gold -= from.cost;
    s.teams[seat].ready = false;
    from.out(s);
    if (id === 'berry') gain(pet, id, n, n, did);
    if (id === 'chili') { if (holds(team, 'sauce')) gain(pet, 'sauce', CHILI * n, 0, did); else pet.chili += n; }
    if (id === 'nut') pet.nut++;
    if (id === 'soup') for (const p of team.line) gain(p, id, 0, SOUP * helpings(p), did);
    if (id === 'honey') match(s, there, pet, null, id, did, { times: n }); // one match for everybody, only its attack and health count more
    if (!FOODS[id].as && id !== 'nut') for (const p of id === 'soup' ? team.line : [pet]) if (power(p, 'gourmet')) p.used = true; // it is hungry only once a day
    if (FOODS[id].as) pet.as = FOODS[id].as;
    for (const cook of team.line) { const more = cook.used ? 0 : power(cook, 'bake'); if (more) { cook.used = true; gain(pet, cook.u, 0, more, did); } }
    if (there !== seat) gift(s, seat, 'food', did);
    return s;
  },

  sell(state, { u }, seat) {
    const { line, shop } = state.teams[seat], pet = [...line, ...shop.eggs].find((p) => p.u === u);
    if (!pet) return state;
    const s = copy(state), me = s.teams[seat], stay = (row) => row.filter((p) => p.u !== u);
    me.gold += formOf(pet.steps);
    me.line = stay(me.line);
    me.shop.eggs = stay(me.shop.eggs);
    me.ready = false;
    return s;
  },

  /** `n` is the number of the shop that goes, so that a second click does not cost a second coin. */
  roll(state, { n }, seat) {
    const me = state.teams[seat];
    if (n !== me.shop.n || (!fresh(me, 'dice') && me.gold < ROLL)) return state;
    const s = copy(state), t = s.teams[seat], dice = fresh(t, 'dice');
    if (dice) dice.used = true; else t.gold -= ROLL;
    t.shop = stock(s, seat, n + 1);
    t.ready = false;
    s.tally[seat].rolls++;
    return s;
  },

  /** It stays there, whatever is rolled and however many nights go by. The same one again takes the pin off. */
  pin(state, { u }, seat) {
    const { shop } = state.teams[seat], row = ['pets', 'foods'].find((x) => typeof u === 'string' && shop[x].some((y) => y?.u === u));
    return row ? { ...state, teams: change(state.teams, seat, { shop: { ...shop, [row]: shop[row].map((x) => (x?.u === u ? { ...x, pinned: !x.pinned } : x)) } }) } : state;
  },

  coin(state, { morning }, seat, did) {
    if (morning !== state.morning || state.teams[seat].gold < 1) return state;
    const s = copy(state), me = s.teams[seat], other = s.teams[1 - seat];
    me.gold--;
    me.ready = false;
    other.gold++;
    if (other.wish === 'coin') other.wish = null;
    gift(s, seat, 'coin', did);
    return s;
  },

  give(state, { id }, seat, did) {
    const relic = state.teams[seat].relics.find((r) => r.id === id);
    if (!relic || relic.sent) return state;
    const s = copy(state), me = s.teams[seat];
    me.relics = me.relics.filter((r) => r.id !== id);
    me.ready = false;
    s.teams[1 - seat].relics.push({ ...relic, sent: true });
    gift(s, seat, 'relic', did);
    return s;
  },

  /** I would like that thing of yours. The same one again takes the wish back. */
  please(state, { u }, seat) {
    if (typeof u !== 'string' || (u !== 'coin' && !onSide(state.teams[1 - seat], u))) return state;
    return { ...state, teams: change(state.teams, seat, { wish: state.teams[seat].wish === u ? null : u }) };
  },

  ready(state, { on, morning, half }, seat, did) {
    if (typeof on !== 'boolean' || half || morning !== state.morning || state.teams[seat].ready === on) return state; // a click meant for the day before
    const s = copy(state);
    s.teams[seat].ready = on;
    if (s.teams[0].ready && s.teams[1].ready) night(s, did);
    return s;
  },
};

const HALF = {
  move(state, { u, seat: side, at }, seat) {
    const { half } = state, pet = half.lines[seat].find((p) => p.u === u), over = side !== seat;
    if (!pet || (side !== 0 && side !== 1) || (over && pet.sent)) return state;
    const lines = half.lines.map((line) => line.filter((p) => p !== pet));
    if (!Number.isInteger(at) || at < 0 || at > lines[side].length || (over && lines[side].length >= ROOM) || (!over && at === half.lines[seat].indexOf(pet))) return state;
    lines[side].splice(at, 0, over ? { ...pet, sent: true } : pet);
    return { ...state, half: { ...half, lines }, teams: state.teams.map((t, i) => (t.ready && (i === seat || i === side) ? { ...t, ready: false } : t)) };
  },

  /** One of my two snacks, and then the other one is gone, too. */
  feed(state, { u, to }, seat, did) {
    const { half } = state, item = half.snacks[seat].find((x) => x.u === u), there = SEATS.find((i) => half.lines[i].some((p) => p.u === to));
    if (!item || half.fed[seat] || there === undefined) return state;
    const lines = half.lines.map((line) => line.map((p) => {
      if (p.u !== to) return p;
      const { atk, hp, nut } = snack(item.id, p, state.day), q = { ...p, nut: p.nut + nut };
      gain(q, item.id, atk, hp, did);
      return { ...q, full: q.full + hp };
    }));
    return { ...state, half: { ...half, lines, snacks: half.snacks.map((two, i) => (i === seat ? [] : two)), fed: half.fed.map((f, i) => (i === seat ? { id: item.id, to } : f)) }, teams: state.teams.map((t) => (t.ready ? { ...t, ready: false } : t)) };
  },

  ready(state, { on, morning, half }, seat, did) {
    if (typeof on !== 'boolean' || half !== true || morning !== state.morning || state.teams[seat].ready === on) return state;
    const teams = change(state.teams, seat, { ready: on });
    if (!teams[0].ready || !teams[1].ready) return { ...state, teams };
    const s = copy({ ...state, teams });
    s.battle = { ...s.battle, half: { lines: s.half.lines.map((line) => line.map((p) => p.u)), fed: s.half.fed } };
    after(s, fight(s.battle), did);
    return s;
  },
};

const DO = { starter: PICK, relic: PICK, spoils: PICK, camp: CAMP, half: HALF };

export const view = (state) => state; // nothing is hidden: you always see what your partner does
export const isOver = (state) => state.phase === 'over';
