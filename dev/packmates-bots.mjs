// How strong is what in Packmates? Pairs of bots play whole runs through the real rules, all on the same seeds, and tell what has helped them.
//   node dev/packmates-bots.mjs [--bots=good,alone,blind,careless] [--runs=200] [--from=0] [--level=1] [--workers=2] [--seconds=110] [--out=file] [--chance]
//                               [--set="CAST = 3; PETS.finlet.hp = 9; some text ~> another one"] [--love=finlet] [--ban=finlet] [--without=coin,buy,feed,move,relic] [--probe]
//   node dev/packmates-bots.mjs --read=file,file       adds up what earlier ones have written
//
//   good      shares everything, looks ahead to the next fights, knows the types. But overlooks two ideas out of five, as people do
//   best      overlooks nothing and looks twice
//   casual    two friends in the evening: like good, but overlooks three ideas out of four, and is often wrong about what a thing is worth
//   alone     like good, but nothing ever goes over to the partner
//   blind     like good, but does not know that there are types
//   careless  takes what looks big, matches what it sees on both sides, puts helpers behind fighters, feeds anybody, also at half-time, and never looks at
//             the fight, the types, the coins of the partner, or what a relic does
//   helpers, balanced, growth, evolver, late, coins, storm, giant, crowd, food, guests, wall      like good, but in love with a plan from the first day on
//
// How strong two teams are is measured by fighting: the level says how many times stronger the wild ones could be before the fight is lost, as a logarithm.
// The bots buy whatever raises it most for its price, for the next fight and for those they can already see coming, and roll if a new shop promises more.
// Every run is played to its end, however many hearts it takes. Whether it was won with the hearts there are is worked out afterwards.
// --chance: starters and relics are picked by chance, and now and then a relic goes away at once. So one sees what each of them is worth.
// --probe: before every fight each relic that nobody has is lent to one of the teams, and only the fight is measured again: what it does in battle, very precisely.
import { appendFileSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { constants, setPriority } from 'node:os';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createRng } from '../js/core/rng.js';

const arg = (name, fallback) => { const x = process.argv.find((a) => a.startsWith(`--${name}=`)); return x ? x.slice(name.length + 3) : fallback; };
const asked = isMainThread && fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? ''); // or is it only here for its advice?
const options = !isMainThread ? workerData : !asked ? { set: '' } : {
  bots: arg('bots', 'good').split(','), runs: +arg('runs', 200), from: +arg('from', 0), level: +arg('level', 1), workers: +arg('workers', 2), until: Date.now() + 1000 * arg('seconds', 110), out: arg('out', ''), read: arg('read', ''),
  mind: JSON.parse(arg('mind', '{}')), set: arg('set', ''), love: arg('love', ''), ban: arg('ban', '').split(','), without: arg('without', '').split(','), chance: process.argv.includes('--chance'), probe: process.argv.includes('--probe'),
};

// Numbers can be tried out without touching the game: they are changed in the text of its files, before anybody reads them
const changes = options.set.split(/;\s+|;$/).map((x) => x.trim()).filter(Boolean); // inside a text there is no space after a semicolon
if (changes.length) {
  registerHooks({
    load(url, context, next) {
      const got = next(url, context), file = /games\/packmates\/(roster|fight|logic)\.js$/.exec(url)?.[1];
      if (!file) return got;
      let source = String(got.source);
      for (const x of changes) {
        if (x.includes('~>')) { const [a, b] = x.split('~>').map((y) => y.trim()); source = source.replaceAll(a, b); continue; }
        const [, name, whole] = /^(\w+)\s*(=[^=])?/.exec(x) ?? [], here = source.includes(`const ${name} = `);
        if (here && whole) source = source.replace(new RegExp(`const ${name} = .*?;`), `const ${x};`); else if (here || (file === 'roster' && name === 'for')) source += `\n${x};`;
      }
      return { ...got, source };
    },
  });
}
const { FIGHT_IDS, FOODS, IDS, MAX, PETS, RELIC_IDS, RULES, STARTERS, TIERS, WILD, evening, formOf, grown, power } = await import('../js/games/packmates/roster.js');
const { fight } = await import('../js/games/packmates/fight.js');
const { DAYS, PLACES, PRICE, ROLL, ROOM, canEat, canMatch, floorOf, foesOf, heartsOf, reduce, setup } = await import('../js/games/packmates/logic.js');

// ---------------------------------------------------------------- the bots

const HELPERS = new Set(['foalm', 'beatkin', 'coilbit']);
const bulk = (line) => line.reduce((n, p) => n + p.atk + p.hp, 0), helpers = (line) => line.filter((p) => HELPERS.has(p.id)).length;
/**
 * Plans. `like`: so many coins more is it worth to them, for each form. `shape`: what they think of two lines, in coins. `ban`: what they never take.
 * All of them still look at the fights, but only after their own heart.
 */
const PLANS = {
  helpers: { like: { foalm: 3, beatkin: 3, coilbit: 3, mega: 5, prismite: 1, voidling: 1, cinderpaw: 1 }, shape: ([a, b]) => -3 * Math.min(helpers(a) + b.length - helpers(b), helpers(b) + a.length - helpers(a)) }, // all of them there, all fighters here
  balanced: { shape: ([a, b]) => -8 * Math.abs(Math.log((bulk(a) + 5) / (bulk(b) + 5))) },
  growth: { like: { rosebuddy: 3, squoak: 3, tockling: 3, kilnling: 1.5, embercrow: 1.5, pillow: 4, sauce: 3, mat: 3, anvil: 2 } },
  evolver: { like: { cocoon: 5, anvil: 5, honey: 1 }, shape: (lines) => lines.flat().reduce((n, p) => n + (PETS[p.id].tier < 2 ? 1.5 * p.steps : 0), 0) }, // cheap ones that grow up, and what comes out of the eggs
  late: { like: { dragonegg: 5, chart: 2, egg: 4 }, shape: (lines, floor) => lines.reduce((n, l) => n - (floor < 2 ? 2 * Math.max(0, l.length - 3) : 0) + l.reduce((m, p) => m + [0, 0, 1, 2.5][PETS[p.id].tier], 0), 0) },
  coins: { like: { snipkin: 3, squoak: 1.5, piggy: 5, bottle: 4, dice: 4, phone: 3, chart: 1, coins: 2 } },
  storm: { like: { fizzlet: 3, lapup: 2, twigator: 2, coilbit: 3, narlet: 2, jar: 5, rockdrum: 4, lavalamp: 3, rod: 3, lighthouse: 3 } },
  fire: { like: { cinderpaw: 3, fizzlet: 3, tindino: 3, fusling: 3, lavalamp: 6, sauce: 2 } },
  feast: { like: { snaplet: 6, sauce: 5, honey: 1 }, meals: 0.4 },    // one Snaplet, and the best meal of each day for it
  giant: { like: { snaplet: 2, kilnling: 2, tockling: 2, rosebuddy: 1, sauce: 3, duck: 3, pillow: 2 }, shape: (lines) => { const all = lines.flat().map((p) => p.atk + p.hp); return 12 * Math.max(...all) / (20 + all.reduce((a, b) => a + b, 0)); } },
  crowd: { like: { sporling: 3, fusling: 3, nebkit: 3, torch: 5, kite: 4, feather: 4 } },
  food: { like: { kilnling: 3, snaplet: 3, sauce: 5, chart: 3, bottle: 1, basket: 3 }, meals: 1 },
  guests: { like: { embercrow: 3, snipkin: 3, mat: 5, bottle: 4, chime: 3 } },
  wall: { like: { finlet: 3, nebkit: 3, foalm: 2, inkpip: 2, lid: 5, anchor: 4, pearl: 4, mirror: 2 } },
};
const BOTS = { good: {}, casual: { eye: 0.25, blur: 0.8 }, best: { eye: 1, careful: true }, alone: { without: ['coin', 'buy', 'feed', 'move', 'relic'] }, blind: { types: false }, careless: { careless: true }, ...PLANS };
/** Who stands in front of whom, before anybody has looked at the fight. */
const FRONT = {
  finlet: 9, nebkit: 8, voidling: 7, prismite: 6.5, cinderpaw: 6, inkpip: 6, voltray: 5.5, tindino: 5.2, twigator: 5, rosebuddy: 5, snaplet: 4.8, narlet: 4.5, squoak: 4.3, fusling: 4.2, sporling: 4,
  snipkin: 3, kilnling: 3.2, embercrow: 2.5, fizzlet: 2, lapup: 2, coilbit: 1.5, beatkin: 1, foalm: 0.8, tockling: 0.9,
};
/** What a relic will still bring that does not show in a battle, in coins. `left`: fights to come. */
const COINS = { piggy: (left) => left, dice: (left) => left * 0.7, mat: (left) => left * 1.5, cocoon: (left) => left * 0.8, bottle: (left) => left * 1.5, phone: (left) => left * 1.5, anvil: (left) => left * 1.5, sauce: (left) => left * 0.5, dragonegg: (left) => (left > 3 ? 12 : left > 2 ? 8 : 0), chime: (left) => left * 2, chart: (left) => left, pillow: (left) => left * 1.5 };
const TEAMWORK = new Set(['mat', 'bottle', 'phone', 'chime']);
/** The same for what lies there after an easy fight. */
const SPOILS = { coins: 5, egg: 4, basket: 4, honey: 3.5, soup: 3.5, berry: 3 };
/** What a coin is worth in levels on each day. Measured: what the bots get for theirs. */
const COIN = [0.13, 0.11, 0.09, 0.08, 0.065, 0.055, 0.05, 0.04, 0.035];

const PRECISE = 0.05; // how exactly a level is measured
/** What a good player believes. All of it was tried out: --mind='{"hope":0.5}' plays with another belief. */
const MIND = {
  safe: 0.25, beyond: 0.6,           // a fight that is won by that much is won. More counts for this part
  boss: 0.8, next: 0.5,              // how much the boss of the floor counts today, and the one after it
  hope: 0.4,                         // a new shop brings something that is worth this part of what coins usually bring
  egg: [6, 6, 4],                    // what somebody gives for an egg, by floor
  blur: 0,                           // how wrong it is about what a thing is worth: 0.7 means half or double, most of the time
  rounds: 3,                         // how often it goes through its lines before it is content with their order
  crab: 0.5,                         // so often somebody comes over and brings a coin
  kind: 1,                           // a kind that nobody has yet: more of what comes will be a match
  steps: [0, 2.2, 0, 1.5, 3.3, 0],   // on the way to an evolution
  ...options.mind,
};
const CALM = { lines: [[], []], fed: [null, null] }; // a half-time in which nobody does anything
const weaker = (p) => p.atk + p.hp + 5 * formOf(p.steps) + 2 * p.steps; // the weakest one has to go
const health = (rows, many = Infinity) => { let n = 0; for (const row of rows) for (let i = 0; i < row.length && i < many; i++) if (row[i].hp > 0) n += row[i].hp; return n; };
/** The same wild ones, exp(x) times as strong. */
const stronger = ({ together, boards }, x) => { const f = Math.exp(x / 2); return { together, boards: boards.map((row) => row.map((m) => ({ ...m, atk: m.atk * f, hp: m.hp * f }))) }; };
/** How much stronger the wild ones could be: that is what everything is measured with. It starts looking at `x`. */
function levelOf(input, x = 0) {
  const wins = (y) => fight({ ...input, foes: stronger(input.foes, y) }, false).won;
  let lo, hi, step = 0.2;
  if (wins(x)) { do { lo = x; x += step; step *= 2; } while (x < 7 && wins(x)); hi = x; } else { do { hi = x; x -= step; step *= 2; } while (x > -7 && !wins(x)); lo = x; }
  while (hi - lo > PRECISE) { const mid = (lo + hi) / 2; if (wins(mid)) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** From 1, nobody was hurt, to -1, the wild ones were not. */
function margin(input) {
  const r = fight(input, false), { together, boards } = input.foes;
  return r.won ? Math.min(1, health(r.pets) / health(input.lines, PLACES)) : -Math.min(1, health([r.foes]) / health(together ? [boards[0]] : boards));
}
const namesOf = (s) => s.teams.map((t) => t.relics.map((r) => r.id));
const linesOf = (s) => s.teams.map((t) => t.line), purse = (s) => s.teams[0].gold + s.teams[1].gold;
const go = (s, moves) => { for (const [seat, a] of moves) { const n = reduce(s, a, { seat }); if (n === s) return null; s = n; } return s; };

/**
 * Somebody who plays both sides. `tell(seat, action, before, after)` hears of everything that is really done, `weigh(state, u, action, worth)` what a thing is
 * worth when it is seen for the first time: how many times more than an average thing for the same price. `choose(state, kinds)`: before each coin that is spent,
 * the best of what could be done, by kind.
 */
function player(name, rng, tell = () => {}, weigh = null, choose = null, leave = []) {
  const bot = BOTS[name], { eye = 0.6, careful = false } = bot, no = new Set([...(bot.without ?? []), ...(options.without ?? []), ...leave]), sends = !no.has('buy') || !no.has('move'), generous = sends || !no.has('coin') || !no.has('feed'), like = { ...bot.like, ...(options.love && { [options.love]: 4 }) }, banned = (id) => !!bot.ban?.(id) || !!options.ban?.includes(id);
  let list = [], trial = [], levels = [], slope = [], turn = 0; // turn: goes up whenever the teams change
  const notices = () => eye >= 1 || rng.next() < eye;
  /** People have a feeling for what a thing is worth, and it is often wrong. */
  const blur = bot.blur ?? MIND.blur, feels = () => (blur && !careful ? Math.exp(blur * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next())) : 1);
  const really = (s, moves) => { for (const [seat, a] of moves) { const n = reduce(s, a, { seat }); if (n === s) return s; tell(seat, a, s, n); s = n; } return s; };

  // ---------------------------------------------------------------- how good it looks

  /** The fights it thinks of: this one, the boss of the floor (or the fight after it), and the next boss. */
  function ahead(s) {
    const out = [], add = (day, w) => { if (day < DAYS && !out.some((f) => f.day === day)) out.push({ day, days: day - s.day, w, rules: s.route[floorOf(day)].rules, foes: day === s.day ? s.foes : foesOf(s, day) }); }, boss = floorOf(s.day) * 3 + 2;
    add(s.day, 1);
    add(boss > s.day ? boss : s.day + 1, MIND.boss);
    add(boss + 3, MIND.next);
    return out;
  }
  const input = (lines, relics, f, foes) => ({ lines: bot.types === false ? lines.map((l) => l.map((p) => (p.as ? { ...p, as: null } : p))) : lines, evening: lines.map((l) => evening(l, 3)), relics, foes, rules: f.rules, day: f.day, half: CALM });
  /** The lines as they will have grown in so many days, if nothing else happens. */
  function later(lines, days) {
    if (!days) return lines;
    const visits = sends ? lines.flat().reduce((n, p) => n + power(p, 'visit'), 0) * days * 0.5 : 0;
    return lines.map((line) => {
      const meals = line.reduce((n, p) => n + power(p, 'bake'), 0) * days * 0.6;
      for (let i = 0; i < days; i++) line = grown(line, evening(line, 3));
      return visits || meals ? line.map((p, i) => ({ ...p, hp: p.hp + visits + (i ? 0 : meals) })) : line;
    });
  }
  const reach = (lines, relics, f, x) => levelOf(input(lines, relics, f, f.foes), x);

  /** What does not show in a battle, in coins: gold and pets to come, and steps on the way to an evolution. */
  function promise(s) {
    const left = DAYS - 1 - s.day;
    let n = 0;
    for (const t of s.teams) {
      if (sends) n += left * MIND.crab * t.line.reduce((m, p) => Math.max(m, power(p, 'coins')), 0);
      for (const p of t.line) n += MIND.steps[p.steps];
      n += MIND.egg[floorOf(s.day)] * t.shop.eggs.length;
      if (left && MIND.kind) n += MIND.kind * new Set(t.line.filter((p) => p.steps < MAX).map((p) => p.id)).size;
      n += 1.5 * t.shop.treats.length;
      for (const r of t.relics) if (generous || !TEAMWORK.has(r.id)) n += COINS[r.id]?.(left) ?? 0;
    }
    return n;
  }
  /** How much it likes what it sees, beyond what it is worth, in coins. */
  const taste = (s) => (bot.shape?.(linesOf(s), floorOf(s.day)) ?? 0) + s.teams.reduce((n, t) => n + t.line.reduce((m, p) => m + (like[p.id] ?? 0) * formOf(p.steps), 0) + t.relics.reduce((m, r) => m + (like[r.id] ?? 0), 0), 0);
  const beside = (s) => (promise(s) + taste(s)) * COIN[s.day];

  /** Finds the level of a fight, so that from now on a single battle at that level says whether something helps. */
  function aim(s, i) {
    const f = list[i];
    levels[i] = reach(later(linesOf(s), f.days), namesOf(s), f, levels[i] ?? 0);
    trial[i] = stronger(f.foes, levels[i]);
    slope[i] = f.w * (!i && levels[i] > MIND.safe ? MIND.beyond : 1);
  }
  const test = (s, i) => margin(input(later(linesOf(s), list[i].days), namesOf(s), list[i], trial[i]));
  function roughly(s) {
    let all = beside(s);
    for (let i = 0; i < list.length; i++) all += slope[i] * 0.6 * test(s, i);
    return all;
  }
  /** The same for the teams as they are now. Where they have become too strong for their measure, it takes a new one. */
  function stand(s) {
    let all = beside(s);
    for (let i = 0; i < list.length; i++) { let m = trial[i] ? test(s, i) : 1; if (Math.abs(m) > 0.3) { aim(s, i); m = test(s, i); } all += slope[i] * 0.6 * m; }
    return all;
  }
  function exactly(s) {
    const lines = linesOf(s), relics = namesOf(s);
    let all = beside(s);
    list.forEach((f, i) => { const x = reach(later(lines, f.days), relics, f, levels[i]); all += f.w * (i ? x : Math.min(x, MIND.safe) + MIND.beyond * Math.max(0, x - MIND.safe)); });
    return all;
  }
  const think = (s) => { list = ahead(s); levels = []; trial = []; turn++; };

  // ---------------------------------------------------------------- what could be done

  /** What a team can spend: a hoarder keeps a little for tomorrow, as long as there are days to come. */
  const spare = (s, seat) => { const t = s.teams[seat]; return Math.max(0, t.gold - (s.day < DAYS - 2 ? t.line.reduce((n, p) => n + power(p, 'hoard'), 0) : 0)); };
  /** Coins that seat has to get first, or null if they are not there. */
  function lend(s, seat, cost) {
    const short = cost - spare(s, seat);
    if (short <= 0) return [];
    if (no.has('coin') || spare(s, 1 - seat) < short) return null;
    return Array.from({ length: short }, () => [1 - seat, { type: 'coin', morning: s.morning }]);
  }
  const place = (line, id) => { const i = line.findIndex((p) => FRONT[p.id] < FRONT[id]); return i < 0 ? line.length : i; };
  /** Everything that lies there for seat: [thing, cost]. */
  function* things(s, seat) {
    const { shop, relics } = s.teams[seat], phone = generous && relics.find((r) => r.id === 'phone');
    for (const x of [...shop.eggs, ...shop.treats]) yield [x, 0]; // an egg is there to be hatched or sold, so it loses nothing: see price()
    if (s.beach) yield [s.beach, 0];
    for (const x of [...shop.pets, ...shop.foods]) if (x) yield [x, PETS[x.id] ? PRICE : FOODS[x.id].cost];
    if (phone && !phone.used) for (const x of [...s.teams[1 - seat].shop.pets, ...s.teams[1 - seat].shop.foods]) if (x) yield [x, 1];
  }
  const near = (p) => (p.steps === 1 || p.steps === 4 ? 100 : p.steps === 3 ? 50 : 0) + weaker(p);
  /** Everything worth thinking about right now: [cost, moves, kind]. */
  function* ideas(s) {
    for (const seat of [0, 1]) {
      const seen = new Set();
      for (const [x, cost] of things(s, seat)) {
        const sides = no.has(PETS[x.id] ? 'buy' : 'feed') ? [seat] : [seat, 1 - seat];
        const key = `${x.id}${cost}${x.steps ?? ''}`;
        if (seen.has(key) || banned(x.id)) continue;
        seen.add(key);
        const coins = lend(s, seat, cost);
        if (PETS[x.id]) for (const side of sides) {
          const { line } = s.teams[side];
          if (coins) for (const p of line) if (canMatch(p, x)) yield [cost, [...coins, [seat, { type: 'buy', u: x.u, onto: p.u }]], 'match'];
          if (line.length < ROOM) { if (coins) yield [cost, [...coins, [seat, { type: 'buy', u: x.u, seat: side, at: place(line, x.id) }]], 'new']; continue; }
          for (const out of line.toSorted((a, b) => weaker(a) - weaker(b)).slice(0, 2)) { // the weakest one may be at home for its coins, so the next one, too
            const back = formOf(out.steps), more = lend(s, seat, cost - (side === seat ? back : 0)), rest = line.filter((p) => p !== out);
            if (more && out.id !== x.id) yield [cost - back, [...more, [side, { type: 'sell', u: out.u }], [seat, { type: 'buy', u: x.u, seat: side, at: place(rest, x.id) }]], 'new'];
          }
        }
        else if (coins) {
          const mouths = sides.flatMap((side) => s.teams[side].line.map((p) => [p, side])).filter(([p]) => canEat(p, x.id));
          const some = x.id === 'soup' ? sides.map((side) => mouths.find(([, i]) => i === side)).filter(Boolean) : mouths.sort(([a], [b]) => (x.id === 'honey' ? near(b) - near(a) : weaker(b) - weaker(a))).slice(0, 5);
          for (const [p] of some) yield [Math.max(0.5, cost - (bot.meals ?? 0)), [...coins, [seat, { type: 'feed', u: x.u, to: p.u }]], x.id === 'honey' ? 'match' : 'food'];
        }
      }
    }
  }
  /** Two of a kind at home, and pets that would be worth more on the other side, one alone or two against each other: an offer and a yes where both sides are full. */
  function* moves(s) {
    for (const seat of [0, 1]) { const { line } = s.teams[seat]; for (const p of line) for (const q of line) if (p.u < q.u && canMatch(p, q)) yield [0, [[seat, { type: 'move', u: p.u, onto: q.u }]]]; }
    if (no.has('move')) return;
    const can = [0, 1].map((seat) => s.teams[seat].line.filter((p) => !p.sent)), room = s.teams.map((t) => ROOM - t.line.length), over = (seat, p, without) => [seat, { type: 'move', u: p.u, seat: 1 - seat, at: place(s.teams[1 - seat].line.filter((q) => q !== without), p.id) }];
    for (const seat of [0, 1]) for (const p of can[seat]) {
      if (room[1 - seat] > 0) yield [0, [over(seat, p)]];
      for (const q of s.teams[1 - seat].line) if (canMatch(p, q)) yield [0, [[seat, { type: 'move', u: p.u, onto: q.u }]]];
    }
    if (room[0] > 0 || room[1] > 0) for (const p of can[0]) for (const q of can[1]) if (p.id !== q.id) yield [0, room[1] > 0 ? [over(0, p), over(1, q, p)] : [over(1, q), over(0, p, q)]];
    if (room[0] <= 0 && room[1] <= 0 && !no.has('swap')) for (const p of can[0]) for (const q of can[1]) if (p.id !== q.id) yield [0, [[0, { type: 'offer', u: p.u, for: q.u }], [1, { type: 'swap', u: q.u, for: p.u }]]];
  }
  /**
   * What helps most for its price: { gain, moves, cost }, or null. Every idea is looked at once, or overlooked, and that is kept in `known`. When the teams
   * have changed, only those that seemed best are looked at again.
   */
  function best(s, all, known) {
    const now = stand(s), found = [], fresh = new Map(), coin = COIN[s.day], gold = purse(s);
    // Per coin. An egg is there to be hatched, so what it was worth in its shell does not count against that. Coins that come back do count
    const price = (x, next, more) => { more += coin * ((x.egg && MIND.egg[floorOf(s.day)] - x.egg) + Math.max(0, purse(next) - gold + x.cost)); return x.cost > 0 ? more / x.cost : more - x.cost * coin; };
    const look = (x) => { const next = go(s, x.moves); x.turn = turn; x.gain = next ? price(x, next, roughly(next) - now) : -1; if (x.gain > 0) x.gain *= x.feel; };
    for (const [cost, moves_, kind] of all) {
      const a = moves_.at(-1)[1], key = `${a.type}${a.u}${a.onto ?? a.to ?? a.seat}${moves_.length > 1 ? moves_.at(-2)[1].u : ''}`;
      let x = known.get(key);
      if (x === undefined) { x = notices() ? { cost, moves: moves_, kind, feel: feels(), egg: s.teams.reduce((n, t) => n + (t.shop.eggs.some((e) => e.u === a.u) ? formOf(t.shop.eggs.find((e) => e.u === a.u).steps) : 0), 0) } : null; known.set(key, x); if (x) { look(x); if (!(fresh.get(a.u)?.gain > x.gain)) fresh.set(a.u, x); } }
      if (x) { x.cost = cost; x.moves = moves_; found.push(x); }
    }
    for (const [u, x] of fresh) weigh?.(s, u, x.moves.at(-1)[1], x.gain / coin);
    for (const x of found) if (known.kinds) known.kinds[x.kind] = Math.max(known.kinds[x.kind] ?? 0, x.gain);
    if (!found.length) return null;
    const top = () => found.reduce((a, b) => (b.gain > a.gain ? b : a));
    for (let i = 0; i < 4 && top().turn !== turn; i++) look(top());
    if (!careful) return top();
    const sure = exactly(s), few = found.sort((a, b) => b.gain - a.gain).slice(0, 4).map((x) => { const next = go(s, x.moves); return { ...x, gain: next ? price(x, next, exactly(next) - sure) : -1 }; });
    return few.reduce((a, b) => (b.gain > a.gain ? b : a));
  }

  // ---------------------------------------------------------------- a morning

  /** Puts everybody where they do most tonight. */
  function arrange(s, rounds) {
    const f = list[0], relics = namesOf(s), lines = linesOf(s).map((l) => l.slice()), left = DAYS - 1 - s.day;
    const look = () => 0.6 * margin(input(lines, relics, f, trial[0])) + (left ? 0.02 * lines.reduce((n, l) => n + evening(l, 3).reduce((m, g) => m + g.atk, 0), 0) : 0);
    let now = look();
    for (let round = 0; round < rounds; round++) {
      let moved = false;
      for (const seat of [0, 1]) for (const p of lines[seat].slice()) for (let at = 0; at < lines[seat].length; at++) {
        const was = lines[seat], from = was.indexOf(p);
        if (at === from || !notices()) continue;
        const line = was.toSpliced(from, 1);
        line.splice(at, 0, p);
        lines[seat] = line;
        const v = look();
        if (v > now + 0.004) { now = v; moved = true; } else lines[seat] = was;
      }
      if (!moved) break;
    }
    for (const seat of [0, 1]) lines[seat].forEach((p, at) => { s = go(s, [[seat, { type: 'move', u: p.u, seat, at }]]) ?? s; });
    return s;
  }
  function settle(s) {
    const known = new Map();
    for (let i = 0; i < 4; i++) { const x = best(s, moves(s), known); if (!x || x.gain < 0.02) break; s = really(s, x.moves); turn++; }
    return s;
  }

  function camp(s) {
    think(s);
    const known = new Map(), pool = () => spare(s, 0) + spare(s, 1), bare = (seat) => s.teams[seat].shop.pets.filter((x) => !x).length;
    if (!no.has('coin')) for (const seat of [0, 1]) if (s.teams[seat].relics.some((r) => r.id === 'bottle')) s = really(s, [[seat, { type: 'coin', morning: s.morning }]]);
    s = settle(s); // whoever is welcome over there goes first, that may bring coins
    for (let i = 0; i < 40; i++) {
      known.kinds = {};
      const x = best(s, ideas(s), known), gain = x?.gain ?? 0, free = [0, 1].find((seat) => s.teams[seat].relics.some((r) => r.id === 'dice' && !r.used));
      const roller = free ?? [0, 1].sort((a, b) => bare(b) - bare(a) || spare(s, b) - spare(s, a)).find((seat) => spare(s, seat) >= ROLL), rest = pool() - (free === undefined ? ROLL : 0), hope = rest >= 3 ? MIND.hope : rest >= 2 ? 0.3 : 0;
      if (hope) choose?.(s, { ...known.kinds, ...(roller !== undefined && { roll: COIN[s.day] * hope }) });
      if (roller !== undefined && hope && gain < COIN[s.day] * hope) { s = really(s, [[roller, { type: 'roll', n: s.teams[roller].shop.n }]]); continue; }
      if (gain > 0) { s = really(s, x.moves); turn++; continue; }
      // An egg that nobody wants is good for a coin
      const seat = [0, 1].find((i) => s.teams[i].shop.eggs.length);
      if (seat === undefined) break;
      s = really(s, [[seat, { type: 'sell', u: s.teams[seat].shop.eggs.reduce((a, b) => (weaker(b) < weaker(a) ? b : a)).u }]]);
    }
    s = settle(s);
    // What would be a match tomorrow gets a pin
    for (const seat of [0, 1]) for (const x of s.teams[seat].shop.pets) if (x && !x.pinned && (no.has('buy') ? [s.teams[seat]] : s.teams).some((t) => t.line.some((p) => canMatch(p, x)))) s = really(s, [[seat, { type: 'pin', u: x.u }]]);
    // The last hour: only tonight counts. Every relic goes where it is worth most, every line gets its best order
    for (let round = 0; round < (careful ? 3 : 1); round++) {
      aim(s, 0);
      if (!no.has('relic')) for (const seat of [0, 1]) for (const r of s.teams[seat].relics) {
        const next = notices() && go(s, [[seat, { type: 'give', id: r.id }]]);
        if (next && margin(input(linesOf(next), namesOf(next), list[0], trial[0])) > margin(input(linesOf(s), namesOf(s), list[0], trial[0])) + 0.03) s = really(s, [[seat, { type: 'give', id: r.id }]]);
      }
      s = arrange(s, careful ? 3 : MIND.rounds);
    }
    return s;
  }

  // ---------------------------------------------------------------- half-time, and what lies there to be picked

  function half(s) {
    const { morning, won, hearts, stars, star, ...battle } = s.battle, look = (x) => margin({ ...battle, half: { lines: x.half.lines.map((l) => l.map((p) => p.u)), fed: x.half.fed } });
    let now = look(s);
    for (let round = 0; round < 6; round++) {
      let top = null;
      for (const seat of [0, 1]) {
        const { lines, snacks } = s.half, sides = no.has('move') ? [seat] : [seat, 1 - seat], all = [];
        for (const p of lines[seat]) for (const side of sides) for (let at = 0; at <= lines[side].length; at++) all.push({ type: 'move', u: p.u, seat: side, at });
        for (const x of snacks[seat]) for (const side of sides) for (const p of lines[side]) all.push({ type: 'feed', u: x.u, to: p.u });
        for (const a of all) { const next = notices() && go(s, [[seat, a]]); if (!next) continue; const v = look(next); if (v > now + 0.005) { now = v; top = [seat, a]; } }
      }
      if (!top) break;
      s = really(s, [top]);
    }
    return s;
  }

  /** A starter is what one likes. A relic is looked at, but nobody can tell exactly what it will bring. */
  function pick(s) {
    const taken = [], today = { ...s, day: Math.min(s.day, DAYS - 1), battle: null }, bare = { ...today, foes: foesOf(today, today.day) }, plain = options.chance || s.phase === 'starter';
    let now = 0;
    if (!plain) { think(bare); now = stand(bare); }
    for (const seat of [0, 1]) {
      const worth = (id) => (like[id] ?? 0) + (plain ? rng.next() : 3 * rng.next() + (SPOILS[id] ?? (roughly({ ...bare, teams: bare.teams.map((t, i) => (i === seat ? { ...t, relics: [...t.relics, { id }] } : t)) }) - now) / COIN[bare.day] - (like[id] ?? 0)));
      const id = s.offer.filter((x) => !taken.includes(x)).map((x) => [x, worth(x)]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      taken.push(id);
      s = really(s, [[seat, { type: 'pick', id }]]);
    }
    return s;
  }

  /** Whoever does not know that there are types sees only Stone everywhere. */
  function blindly(fn) {
    if (bot.types !== false) return fn;
    return (s) => {
      const all = [...Object.values(PETS), ...Object.values(WILD)], was = all.map((x) => x.type);
      for (const x of all) x.type = 'stone';
      try { return fn(s); } finally { all.forEach((x, i) => { x.type = was[i]; }); }
    };
  }
  return { camp: blindly(camp), half: blindly(half), pick };
}

/** Fills its line with whatever looks big, and never thinks about the fight. */
function careless(rng, tell) {
  const really = (s, seat, a) => { const n = reduce(s, a, { seat }); if (n !== s) tell(seat, a, s, n); return n; };
  return {
    camp(s) {
      for (const seat of [0, 1]) for (let i = 0; i < 25; i++) {
        const t = s.teams[seat], pets = [...t.shop.eggs, ...t.shop.pets, s.beach].filter((x) => x && PETS[x.id]), foods = [...t.shop.treats, ...t.shop.foods, s.beach].filter((x) => x && FOODS[x.id]);
        const twinOf = (x) => t.line.find((p) => canMatch(p, x)) ?? s.teams[1 - seat].line.find((p) => canMatch(p, x)), x = pets.find(twinOf) ?? (pets.length ? pets.reduce((a, b) => (b.atk + b.hp > a.atk + a.hp ? b : a)) : null), twin = x && twinOf(x), place = (line) => { const i = line.findIndex((p) => FRONT[p.id] < FRONT[x.id]); return i < 0 ? line.length : i; };
        let next = s;
        const weak = t.line.length ? t.line.reduce((a, b) => (weaker(b) < weaker(a) ? b : a)) : null;
        if (twin) next = really(s, seat, { type: 'buy', u: x.u, onto: twin.u });
        else if (x && t.line.length < PLACES) next = really(s, seat, { type: 'buy', u: x.u, seat, at: place(t.line) });
        else if (x && t.gold + formOf(weak.steps) >= PRICE && x.atk + x.hp > weak.atk + weak.hp + 3) next = really(really(s, seat, { type: 'sell', u: weak.u }), seat, { type: 'buy', u: x.u, seat, at: place(t.line.filter((p) => p !== weak)) });
        else if (foods.length && t.line.length && rng.int(2)) next = really(s, seat, { type: 'feed', u: rng.pick(foods).u, to: rng.pick(t.line).u });
        else if (t.gold) next = really(s, seat, { type: 'roll', n: t.shop.n });
        if (next === s && !t.gold) break;
        s = next;
      }
      return s;
    },
    half(s) { for (const seat of [0, 1]) if (s.half.lines[seat].length) s = really(s, seat, { type: 'feed', u: rng.pick(s.half.snacks[seat]).u, to: rng.pick(s.half.lines[seat]).u }); return s; },
    pick(s) { for (const [seat, id] of rng.shuffle(s.offer).slice(0, 2).entries()) s = really(s, seat, { type: 'pick', id }); return s; },
  };
}
const meet = (name, rng, ...hears) => (BOTS[name].careless ? careless(rng, hears[0]) : player(name, rng, ...hears));

/**
 * What a good player would do now, in any phase but the last: { acts: [[seat, action], …], lines: [[u, …], [u, …]] | null }, the actions in their order, and
 * after them the order in which the two lines of the camp should stand. Both players still have to say that they are ready. The tests play whole runs with it.
 * `without`: what it never does ('buy', 'move', 'swap', 'feed', 'coin', 'relic': for the partner). A swap takes both players, so it has to be asked for with [].
 */
export function advise(s, name = 'good', without = ['swap']) {
  const acts = [], bot = meet(name, createRng(`advice:${s.seed}:${s.morning}:${s.phase}`), (seat, a) => acts.push([seat, a]), null, null, without);
  if (s.offer.length) { bot.pick(s); return { acts, lines: null }; }
  if (s.phase === 'half') { bot.half(s); return { acts, lines: null }; }
  return { acts, lines: linesOf(bot.camp(s)).map((l) => l.map((p) => p.u)) };
}

// ---------------------------------------------------------------- a run

const MANY = 10; // whoever has lost so many fights does not get to the end

/** How hard the big one was: for each half its clashes, its hits that did harm, what they took, and what made the others come to nothing. */
const HALF = () => ({ clashes: 0, hits: 0, harm: 0, ice: 0, shell: 0, pearl: 0, lid: 0, mirror: 0 });
function bites(steps, u) {
  const halves = [HALF()];
  for (const e of steps) {
    if (e.t === 'again') halves.push(HALF());
    const x = halves.at(-1);
    if (e.t === 'clash') { x.clashes++; if (e.miss.includes(u)) x.ice++; }
    for (const h of e.hits ?? []) if (h.by === u) { if (h.n > 0) { x.hits++; x.harm += h.n; } else for (const k of h.how ?? []) if (k in x) x[k]++; }
  }
  return halves;
}
function run(seed, name, level) {
  const r = { seed, name, level, starters: [], picks: [], fights: [], bought: {}, matched: {}, seen: {}, evolved: [], ate: {}, sent: { pet: 0, coin: 0, relic: 0, food: 0 }, rolls: 0, sold: 0, swaps: 0, pins: 0, waste: 0, eggs: [], hatched: 0, eggsSold: 0, noRoom: 0, worth: {}, kinds: {}, torn: [0, 0], looks: [] };
  const bump = (box, id, n = 1) => { box[id] = (box[id] ?? 0) + n; }, look = (row) => { for (const x of row) if (x) bump(r.seen, x.id); }, fate = createRng(`fate:${seed}`);
  const tell = (seat, a, was, is) => {
    const { did } = is.log.at(-1);
    if (a.type === 'buy') bump(a.onto ? r.matched : r.bought, is.teams.flatMap((t) => t.line).find((p) => p.u === (a.onto ?? a.u)).id);
    if (a.type === 'feed' && was.phase === 'camp') bump(r.ate, [...was.teams.flatMap((t) => [...t.shop.foods, ...t.shop.treats]), was.beach].find((x) => x?.u === a.u).id);
    if (a.type === 'roll') { r.rolls++; look([...is.teams[seat].shop.pets, ...is.teams[seat].shop.foods].filter((x) => x && !x.pinned)); }
    const egg = was.teams[seat].shop.eggs.some((x) => x.u === a.u);
    if (a.type === 'sell') { if (egg) r.eggsSold++; else r.sold++; } else if (egg) r.hatched++;
    if (a.type === 'pin') r.pins++;
    if (a.type === 'swap') r.swaps++;
    if (a.type === 'pick') { if (was.phase === 'starter') r.starters.push(a.id); else r.picks.push([was.phase === 'relic' ? -1 : was.battle.day, a.id]); }
    for (const g of did) { if (g.by === 'evolve') r.evolved.push([was.day, g.form]); if (g.full) r.noRoom++; }
  };
  const weigh = (s_, u, a, x) => {
    const lies = s_.teams.flatMap((t) => [...t.shop.pets, ...t.shop.foods]).find((y) => y?.u === u);
    if (!lies) return; // only what has a price
    const w = (r.worth[`${a.onto ? 'match' : PETS[lies.id] ? 'new' : 'food'} ${lies.id} ${floorOf(s_.day)}`] ??= [0, 0]);
    w[0] += Math.max(0, x);
    w[1]++;
  };
  // Torn: something of another kind would have been nearly as good
  const choose = (s_, kinds) => { const [a, b] = Object.entries(kinds).sort((x, y) => y[1] - x[1]); if (!a || a[1] <= 0) return; bump(r.kinds, a[0]); r.torn[1]++; if (b && b[1] > 0.7 * a[1]) r.torn[0]++; };
  const bot = meet(name, createRng(`bots:${seed}:${name}`), tell, weigh, choose);
  let s = { ...setup({ seed: `bots${seed}`, options: { level } }), hearts: 99 }, met = -1, level_ = 0, helped = null;
  while (s.phase !== 'over' && r.fights.filter((f) => !f.won).length < MANY) {
    if (s.offer.length) {
      const picks = r.picks.length;
      s = bot.pick(s);
      // Without this one could only see which relics are better than others, and not whether they are any good
      if (options.chance) for (let i = picks; i < r.picks.length; i++) if (s.teams[i - picks].relics.at(-1)?.id === r.picks[i][1] && !fate.int(6)) { r.picks[i][1] = 'none'; s = { ...s, teams: s.teams.map((t, k) => (k === i - picks ? { ...t, relics: t.relics.slice(0, -1) } : t)) }; }
      continue;
    }
    const half = s.phase === 'half';
    if (half) { s = bot.half(s); helped = fight({ ...s.battle, half: CALM }, false).won; } else {
      if (met !== s.morning) { met = s.morning; for (const t of s.teams) look([...t.shop.pets, ...t.shop.foods].filter((x) => x && !x.pinned)); }
      s = bot.camp(s);
      helped = null;
      r.waste += s.teams[0].gold + s.teams[1].gold;
      r.eggs.push(Math.max(...s.teams.map((t) => t.shop.eggs.length)));
      r.looks.push(s.teams.map((t) => t.line.map((p) => p.id + formOf(p.steps)).sort().join()).join('|'));
      const input = { lines: linesOf(s), evening: s.teams.map((t) => evening(t.line, t.gold)), relics: namesOf(s), foes: s.foes, rules: s.route[floorOf(s.day)].rules, day: s.day, half: CALM };
      level_ = levelOf(input);
      if (options.probe) for (const id of RELIC_IDS) if (!input.relics.flat().includes(id)) (r.lent ??= []).push([id, s.day, levelOf({ ...input, relics: input.relics.map((l, i) => (i === (s.morning + id.length) % 2 ? [...l, id] : l)) }, level_) - level_]);
    }
    const { day, morning } = s, { fights, rules } = s.route[floorOf(day)];
    for (const seat of [0, 1]) s = reduce(s, { type: 'ready', on: true, morning, half }, { seat });
    if (s.phase === 'half') continue;
    const x = fight(s.battle), left = x.pets.flat(), { lines, foes } = s.battle, only = (list, seat) => [0, 1].map((i) => (i === seat ? list[i] : []));
    // Would each of them have beaten its own board?
    const alone = foes.together ? null : [0, 1].map((seat) => fight({ ...s.battle, lines: only(lines, seat), foes: { together: false, boards: only(foes.boards, seat) } }, false).won);
    r.fights.push({
      day, id: fights[day % 3], rules: rules.join('+'), won: s.battle.won, clashes: x.clashes, half, level: Math.round(level_ * 100) / 100, left: left.length,
      saved: alone && x.won && alone.includes(false),
      turned: helped === null ? null : s.battle.won && !helped,
      ...(foes.together && { bites: bites(x.steps, foes.boards[0][0].u) }),
    });
    // The trophy of a boss is picked by nobody. It has a place of its own in the list, between the days
    const { trophy } = s.battle;
    if (trophy) {
      const away = options.chance && !fate.int(6);
      r.picks.push([day + 0.5, away ? 'none' : trophy.id]);
      if (away) s = { ...s, teams: s.teams.map((t) => ({ ...t, relics: t.relics.filter((x_) => x_.id !== trophy.id) })) };
    }
  }
  for (const t of s.tally) for (const kind of ['pet', 'coin', 'food', 'relic']) r.sent[kind] += t.gifts[kind];
  return { ...r, cast: s.cast.flat(), route: s.route.map((f) => f.boss), offered: s.starters, end: s.teams.map((t) => t.line.map((p) => [p.id, formOf(p.steps), p.atk, p.hp])) };
}

// ---------------------------------------------------------------- what comes out

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN), percent = (x) => (Number.isFinite(x) ? `${Math.round(100 * x)}` : '-'), error = (p, n) => Math.sqrt(Math.max(p * (1 - p), 0.0001) / n);
const spread = (list) => { const m = mean(list); return Math.sqrt(mean(list.map((x) => (x - m) ** 2)) / list.length); }, signed = (x, digits = 0) => `${x >= 0 ? '+' : ''}${x.toFixed(digits)}`;
const at = (list, q) => { const x = list.toSorted((a, b) => a - b); return x.length ? x[Math.min(x.length - 1, Math.floor(q * x.length))] : NaN; }, days = Array.from({ length: DAYS }, (_, d) => d);
/** The fight that took the last heart, -1 if there was none. */
const deadAt = (r) => { let hearts = heartsOf(r.level); return r.fights.findIndex((f) => !f.won && !--hearts); };
const won = (r) => (deadAt(r) < 0 && r.fights.at(-1).day === DAYS - 1 ? 1 : 0), wins = (rows) => mean(rows.map(won)), first = (r, day) => r.fights.find((f) => f.day === day);
/** The fights that were really fought, before the hearts were gone. */
const fought = (r) => { const i = deadAt(r); return i < 0 ? r.fights : r.fights.slice(0, i + 1); };
/** How strong a run was, over all first tries. It says the same as winning, with much less luck in it. */
const force = (r) => mean(days.map((d) => first(r, d)?.level).filter((x) => x !== undefined));
const put = (label, text) => console.log(`  ${label.padEnd(22)}${text}`);

function report(all, name) {
  const rows = all.filter((r) => r.name === name), n = rows.length, w = wins(rows), nights = rows.reduce((x, r) => x + r.fights.length, 0), fights = rows.flatMap((r) => r.fights), daily = (f) => (rows.reduce((x, r) => x + f(r), 0) / nights).toFixed(1), ends = rows.map((r) => { const i = deadAt(r); return i < 0 ? DAYS : r.fights[i].day; });
  console.log(`\n${name}, level ${rows[0].level}: wins ${percent(w)} % ± ${(100 * error(w, n)).toFixed(1)} of ${n}, force ${mean(rows.map(force)).toFixed(3)} ± ${spread(rows.map(force)).toFixed(3)}. Lost on floor 1: ${percent(mean(ends.map((d) => (d < 3 ? 1 : 0))))} %, 2: ${percent(mean(ends.map((d) => (d >= 3 && d < 6 ? 1 : 0))))} %, 3: ${percent(mean(ends.map((d) => (d >= 6 && d < 9 ? 1 : 0))))} %`);
  put('first try lost, %', days.map((d) => percent(mean(rows.map((r) => first(r, d)).filter(Boolean).map((f) => (f.won ? 0 : 1)))).padStart(4)).join('  '));
  put('runs that end there, %', days.map((d) => percent(mean(ends.map((x) => (x === d ? 1 : 0)))).padStart(4)).join('  '));
  for (const q of [0.1, 0.5]) put(`level, ${q === 0.5 ? 'half of them' : 'one in ten'}`, days.map((d) => at(rows.map((r) => first(r, d)?.level).filter((x) => x !== undefined), q).toFixed(2).padStart(5)).join(' '));
  put('clashes 1/10 1/2 9/10', days.map((d) => [0.1, 0.5, 0.9].map((q) => at(fights.filter((f) => f.day === d).map((f) => f.clashes), q)).join(' ')).join(' | '));
  const early = (d) => rows.map((r) => r.evolved.filter(([x]) => x === d).length);
  put('evolutions', `${mean(rows.map((r) => r.evolved.filter(([d]) => d < DAYS - 1).length)).toFixed(1)} before the last boss, last forms ${mean(rows.map((r) => r.evolved.filter(([, f]) => f === 3).length)).toFixed(1)}. By day ${days.map((d) => mean(early(d)).toFixed(1)).join(' ')}. One on floor 1 in ${percent(mean(rows.map((r) => (r.evolved.some(([d]) => d < 3) ? 1 : 0))))} %`);
  put('last forms by day', `${days.map((d) => mean(rows.map((r) => r.evolved.filter(([x, f]) => x === d && f === 3).length)).toFixed(1)).join(' ')}. The first one before the volcano ends in ${percent(mean(rows.map((r) => (r.evolved.some(([d, f]) => f === 3 && d < 6) ? 1 : 0))))} %, two or more in ${percent(mean(rows.map((r) => (r.evolved.filter(([d, f]) => f === 3 && d < 6).length > 1 ? 1 : 0))))} %`);
  put('eggs a run', `hatched ${mean(rows.map((r) => r.hatched)).toFixed(1)}  sold ${mean(rows.map((r) => r.eggsSold)).toFixed(1)}  no room ${mean(rows.map((r) => r.noRoom)).toFixed(2)}  lying there in the evening: ${[0, 1, 2, 3].map((k) => `${k}: ${percent(mean(rows.flatMap((r) => r.eggs.map((x) => (x === k ? 1 : 0)))))} %`).join('  ')}`);
  put('a day', `rolls ${daily((r) => r.rolls)}  gold left ${daily((r) => r.waste)}  sent: pets ${daily((r) => r.sent.pet)} coins ${daily((r) => r.sent.coin)} food ${daily((r) => r.sent.food)} relics ${daily((r) => r.sent.relic)}  swaps ${daily((r) => r.swaps)}  sold ${daily((r) => r.sold)}  pins ${daily((r) => r.pins)}  ms ${mean(rows.map((r) => r.ms ?? 0)).toFixed(0)}`);
  thrills(rows);
}
/** Is it exciting? Only fights that were really fought count here. */
function thrills(rows) {
  const fights = rows.flatMap(fought), share = (list, f) => percent(mean(list.map((x) => (f(x) ? 1 : 0)))), split = fights.filter((f) => f.saved !== null), bosses = fights.filter((f) => f.turned !== null), triumphs = rows.filter(won);
  put('close', `three pets or fewer left in ${share(fights, (f) => f.left <= 3)} % of the fights, in ${share(fights.filter((f) => f.won), (f) => f.left <= 3)} % of those that were won. Left by day ${days.map((d) => mean(fights.filter((f) => f.day === d && f.won).map((f) => f.left)).toFixed(1)).join(' ')}. 6 to 14 clashes: ${share(fights, (f) => f.clashes >= 6 && f.clashes <= 14)} %`);
  put('rescues', `one team wins it for the other, who would have lost its own board, in ${share(split, (f) => f.saved)} % of the split fights. Half-time turns ${share(bosses, (f) => f.turned)} % of the boss fights around`);
  // Only fights that were won: did the big one bite at all?
  const beaten = fights.filter((f) => f.won && f.bites?.some((h) => h.clashes)), half = (l, i) => l.map((f) => f.bites[i]).filter(Boolean), sums = (l, k) => mean(l.map((h) => h[k]));
  for (const [what, step] of [['elites', 1], ['bosses', 2]]) {
    const each = [0, 1, 2].map((floor) => beaten.filter((f) => f.day === 3 * floor + step)).filter((l) => l.length > 4);
    put(`${what} bite`, each.map((l) => [0, 1].map((i) => half(l, i)).filter((h) => h.length).map((h) => `${sums(h, 'clashes').toFixed(1)} clashes ${sums(h, 'hits').toFixed(1)} hits, under two in ${share(h, (x) => x.hits < 2)} %, ${sums(h, 'harm').toFixed(0)} harm (ice ${sums(h, 'ice').toFixed(1)} ${['shell', 'pearl', 'lid', 'mirror'].map((k) => `${k} ${sums(h, k).toFixed(1)}`).join(' ')})`).join(' / ')).join('  |  '));
  }
  const looks = rows.flatMap((r) => r.looks.slice(2).map((x, i) => x === r.looks[i] && x === r.looks[i + 1])), kinds = {};
  for (const r of rows) for (const [k, n] of Object.entries(r.kinds)) kinds[k] = (kinds[k] ?? 0) + n;
  const sum = Object.values(kinds).reduce((a, b) => a + b, 0);
  put('variety', `the same teams for three days: ${share(looks, (x) => x)} %. Different pets in a team that has won: ${mean(triumphs.map((r) => new Set(r.end.flat().map(([id]) => id)).size)).toFixed(1)}, all together ${new Set(triumphs.flatMap((r) => r.end.flat().map(([id]) => id))).size} of ${IDS.length}`);
  if (sum) put('choices', `best was ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${percent(n / sum)} %`).join(', ')}. Another kind nearly as good: ${percent(rows.reduce((x, r) => x + r.torn[0], 0) / rows.reduce((x, r) => x + r.torn[1], 0))} %`);
}
/** Fight by fight, and the rulers. */
function places(rows) {
  const fights = rows.flatMap((r) => days.map((d) => first(r, d)).filter(Boolean));
  for (const day of days) {
    const here = fights.filter((f) => f.day === day);
    put(`day ${day}`, FIGHT_IDS.filter((id) => here.some((f) => f.id === id)).map((id) => { const x = here.filter((f) => f.id === id), lost = mean(x.map((f) => (f.won ? 0 : 1))); return `${id} lost ${percent(lost)}±${percent(error(lost, x.length))} level ${mean(x.map((f) => f.level)).toFixed(2)} clashes ${mean(x.map((f) => f.clashes)).toFixed(0)}${day % 3 === 2 ? ` half-time ${percent(mean(x.map((f) => (f.half ? 1 : 0))))}` : ''}`; }).join('   '));
  }
  put('hearts by ruler', [0, 1, 2].map((floor) => Object.keys(RULES).filter((rule) => WILD[RULES[rule].boss].region === ['sea', 'volcano', 'sky'][floor]).map((rule) => { const x = rows.map((r) => r.fights.filter((f) => floorOf(f.day) === floor)).filter((y) => y[0]?.rules.split('+')[0] === rule).map((y) => y.filter((f) => !f.won).length); return `${rule} ${mean(x).toFixed(2)}±${spread(x).toFixed(2)}`; }).join('  ')).join('  |  '));
}
/** What each starter, pet and relic is worth. Points: how much more often a run is won, worked out from its force. */
function things(rows) {
  // How many points a level is worth
  const x = rows.map(force), y = rows.map(won), mx = mean(x), my = mean(y), slope = x.reduce((n, a, i) => n + (a - mx) * (y[i] - my), 0) / x.reduce((n, a) => n + (a - mx) ** 2, 0), points = (d) => signed(100 * slope * d);
  put('worth of a level', `${percent(slope)} points`);
  const show = (label, ids, has) => put(label, ids.map((id) => { const a = rows.filter((r) => has(r, id)).map(force), b = rows.filter((r) => !has(r, id)).map(force); return a.length > 4 ? `${id} ${points(mean(a) - mean(b))}±${percent(slope * Math.hypot(spread(a), spread(b)))}` : ''; }).join('  '));
  show('with starter', STARTERS.flat(), (r, id) => r.starters.includes(id));
  show('in the cast', TIERS.flat(), (r, id) => r.cast.includes(id));
  // A relic is compared with nothing at the same place of the run, over the fights that were still to come
  const later = (r, d) => mean(days.filter((day) => day > d).map((day) => first(r, day)?.level).filter((v) => v !== undefined)), slots = [...new Set(rows.flatMap((r) => r.picks.map(([d]) => d)))];
  const base = Object.fromEntries(slots.map((d) => { const l = rows.flatMap((r) => r.picks.filter(([day, id]) => day === d && id === 'none').map(() => later(r, d))); return [d, l.length > 4 ? [mean(l), spread(l)] : null]; }));
  const all = Object.fromEntries(slots.map((d) => { const l = rows.filter((r) => r.picks.some(([day]) => day === d)).map((r) => later(r, d)); return [d, [mean(l), 0]]; }));
  const plus = (ids, from) => ids.map((id) => { const l = rows.flatMap((r) => r.picks.filter(([d, y_]) => y_ === id && d < DAYS - 1 && from[d]).map(([d]) => [later(r, d) - from[d][0], (DAYS - 1 - Math.floor(d)) / DAYS, from[d][1]])); return l.length > 4 ? `${id} ${points(mean(l.map(([v, k]) => v * k)))}±${percent(slope * Math.hypot(spread(l.map(([v, k]) => v * k)), mean(l.map(([, k, e]) => e * k))))}` : ''; }).filter(Boolean).join('  ');
  put('with spoils', plus(Object.keys(SPOILS), all));
  put(base[-1] ? 'relic against none' : 'with relic', plus(RELIC_IDS, base[-1] ? base : all));
  const lent = rows.flatMap((r) => r.lent ?? []);
  if (lent.length) put('in battle, levels x 100', RELIC_IDS.map((id) => [id, [0, 1, 2].map((floor) => lent.filter(([x_, day]) => x_ === id && floorOf(day) === floor).map(([, , gain]) => 100 * gain))]).filter(([, by]) => by.flat().some(Boolean)).sort((p, q) => mean(q[1].flat()) - mean(p[1].flat())).map(([id, by]) => `${id} ${by.map((l) => mean(l).toFixed(0)).join('/')}`).join('  '));
}
/** What is bought and what is left. */
function goods(rows) {
  const total = (key, id) => rows.reduce((x, r) => x + (r[key][id] ?? 0), 0);
  const worth = (kind, ids) => ids.map((id) => `${id} ${[0, 1, 2].map((floor) => { let sum = 0, k = 0; for (const r of rows) { const w = r.worth[`${kind} ${id} ${floor}`]; if (w) { sum += w[0]; k += w[1]; } } return k > 9 ? (sum / k).toFixed(1) : '-'; }).join('/')}`).join('  ');
  put('worth as a new one', worth('new', IDS));
  put('worth as a match', worth('match', IDS));
  put('worth as food', worth('food', Object.keys(FOODS)));
  put('new ones taken, %', IDS.map((id) => `${id} ${percent(total('bought', id) / total('seen', id))}`).join('  '));
  put('as a match, %', IDS.map((id) => `${id} ${percent(total('matched', id) / total('seen', id))}`).join('  '));
  put('food taken, %', Object.keys(FOODS).filter((id) => total('seen', id)).map((id) => `${id} ${percent(total('ate', id) / total('seen', id))}`).join('  '));
  put('there at the end, %', IDS.map((id) => { const could = rows.filter((r) => won(r) && (r.cast.includes(id) || PETS[id].tier === 0)); return `${id} ${[1, 3].map((f) => percent(mean(could.map((r) => (r.end.flat().some(([x, form]) => x === id && form >= f) ? 1 : 0))))).join('/')}`; }).join('  '));
}
/** On the same seeds, how many points more the first one wins. */
function versus(all, a, b) {
  const other = new Map(all.filter((r) => r.name === b).map((r) => [r.seed, r])), both = all.filter((r) => r.name === a && other.has(r.seed)).map((r) => [r, other.get(r.seed)]), x = both.map(([p, q]) => won(p) - won(q)), f = both.map(([p, q]) => force(p) - force(q));
  if (x.length) console.log(`${a} against ${b}: ${signed(100 * mean(x), 1)} points ± ${(100 * spread(x)).toFixed(1)}, level ${signed(mean(f), 2)} ± ${spread(f).toFixed(2)}`);
}
/** Where each plan is at its best: how much stronger than the other plans it is with this boss, this starter on offer, or this pet in the run. */
function plans(all) {
  const names = Object.keys(PLANS).filter((name) => all.some((r) => r.name === name)), seeds = [...new Set(all.map((r) => r.seed))].map((seed) => all.filter((r) => r.seed === seed && PLANS[r.name])).filter((l) => l.length === names.length);
  if (names.length < 3) return;
  const conditions = { ...Object.fromEntries(Object.values(RULES).map(({ boss }) => [boss, (r) => r.route.includes(boss)])), ...Object.fromEntries(STARTERS.flat().map((id) => [id, (r) => r.offered.includes(id)])), ...Object.fromEntries(TIERS.flat().map((id) => [id, (r) => r.cast.includes(id)])) };
  console.log(`\nplans, on ${seeds.length} seeds`);
  const table = names.map((name) => {
    const rows = all.filter((r) => r.name === name), more = (l) => l.map((group) => force(group.find((r) => r.name === name)) - mean(group.map(force)));
    const places_ = Object.entries(conditions).map(([id, is]) => { const here = seeds.filter((g) => is(g[0])), mine = mean(more(here)); return { id, mine, rank: 1 + names.filter((other) => other !== name && mean(here.map((g) => force(g.find((r) => r.name === other)) - mean(g.map(force)))) > mine).length }; }).sort((a, b) => a.rank - b.rank || b.mine - a.mine);
    return { name, w: wins(rows), n: rows.length, f: mean(rows.map(force)), places_ };
  }).sort((a, b) => b.f - a.f);
  for (const { name, w, n, f, places_ } of table) put(name, `wins ${percent(w).padStart(3)} % ± ${percent(error(w, n))}   level ${f.toFixed(2)}   best place ${places_.slice(0, 4).map((c) => `${c.id} (${c.rank}.)`).join(', ')}`);
}
function tellAll(all) {
  const names = [...new Set(all.map((r) => r.name))];
  for (const name of names) report(all, name);
  const good = all.filter((r) => r.name === 'good');
  if (good.length) { console.log('\ngood, in detail'); places(good); things(good); goods(good); }
  plans(all);
  console.log('');
  for (const name of names) if (name !== 'good') versus(all, name, 'good');
}

if (asked && options.read) tellAll(options.read.split(',').flatMap((file) => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x))));
else if (asked) {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const t = Date.now(), all = [], jobs = Array.from({ length: options.runs }, (_, i) => options.bots.map((name) => [options.from + i, name]));
  await Promise.all(Array.from({ length: options.workers }, (_, w) => new Promise((done, fail) => {
    new Worker(fileURLToPath(import.meta.url), { workerData: { ...options, jobs: jobs.filter((_, i) => i % options.workers === w) } }).on('message', (r) => all.push(r)).on('error', fail).on('exit', done);
  })));
  if (options.out) appendFileSync(options.out, all.map((r) => `${JSON.stringify(r)}\n`).join(''));
  tellAll(all);
  console.log(`${((Date.now() - t) / 1000).toFixed(0)} s`);
} else if (!isMainThread) {
  for (const seed of options.jobs) { // a seed is played by all of them or by none
    if (Date.now() > options.until) break;
    for (const r of seed.map(([i, name]) => { const from = Date.now(), x = run(i, name, options.level); return { ...x, ms: Date.now() - from }; })) parentPort.postMessage(r);
  }
}
