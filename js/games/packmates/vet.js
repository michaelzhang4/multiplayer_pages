// The state comes from the host's page, and nobody has to believe that page. Whatever is drawn goes through here first: everything known is copied
// field by field, everything else is left out. The seed does not come along either: what is drawn cannot tell what the next shop will bring.
import { DAYS, LEVELS, NEST, OFFER, PLACES, ROOM } from './logic.js';
import { IDS, MAX, REGIONS, RELIC_IDS, RULE_IDS, SPOILS, SPROUT, TYPES, WILD, isFight, isFood, isPet, isRelic, isType, isWild, wildOf } from './roster.js';

const PHASES = ['starter', 'relic', 'camp', 'half', 'spoils', 'over'], ACTS = ['pick', 'buy', 'move', 'feed', 'sell', 'roll', 'pin', 'coin', 'give', 'please', 'offer', 'swap', 'ready'];
const MOST = 9999, CROWD = 6, SHELF = 8, FREE = 12, HEARTS = 3;

const int = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.trunc(v))) : lo);
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : []);
const pair = (v, make) => [0, 1].map((i) => make(Array.isArray(v) ? v[i] : undefined, i));
const thing = (v) => (v && typeof v === 'object' ? v : {});
const all = (v, most, known) => [...new Set(list(v, most).filter(known))];
/** A name on the table: a letter, a number, and whatever has grown out of it. */
const isName = (v) => typeof v === 'string' && /^[a-z]\d[\da-z.]{0,40}$/.test(v);
const isAnything = (v) => isName(v) || isRelic(v) || isPet(v) || SPOILS.includes(v) || v === 'coin';

/** Every name stands for one thing only. */
const once = (seen) => (v) => { const x = thing(v); if (!isName(x.u) || seen.has(x.u)) return false; seen.add(x.u); return true; };

const as = (v) => (isType(v) ? v : null);
const body = (v) => ({ u: v.u, id: v.id, steps: int(v.steps, 0, MAX), atk: int(v.atk, 0, MOST), hp: int(v.hp, 1, MOST) });
const pet = (v) => ({ ...body(v), chili: int(v.chili, 0, 99), nut: int(v.nut, 0, 99), as: as(v.as), sent: v.sent === true, used: v.used === true });
const foe = (v) => ({ u: v.u, id: v.id, atk: int(v.atk, 0, MOST), hp: int(v.hp, 1, MOST) });
/** Something in a shop, on the beach or among the spoils. */
const item = (v) => ({ ...(isPet(v.id) ? body(v) : { u: v.u, id: v.id }), ...(typeof v.pinned === 'boolean' && { pinned: v.pinned }) });
const line = (v, fresh) => list(v, ROOM).filter((x) => isPet(thing(x).id) && fresh(x)).map(pet);
const goods = (v, most, known, fresh) => list(v, most).filter((x) => known(thing(x).id) && fresh(x)).map(item);

/** One creature on both boards, or a line on each. Whoever stands on both has to be alone there. */
function foes(v, fresh) {
  const { together, boards } = thing(v);
  if (together !== true) return { together: false, boards: pair(boards, (row) => list(row, CROWD).filter((x) => isWild(thing(x).id) && fresh(x)).map(foe)) };
  const one = thing(list(thing(boards)[0], 1)[0]), big = isWild(one.id) && isName(one.u) && fresh(one) ? foe(one) : null;
  return big ? { together: true, boards: [[big], [{ ...big }]] } : { together: false, boards: [[], []] };
}

/** Three floors, each with an easy fight, an elite and its boss. Where one is not like that, the first of its land stands there: a map always has a way up. */
const floors = (v) => REGIONS.map((region, i) => {
  const f = thing(list(v, 3)[i]), bosses = wildOf(region, 'boss'), elites = wildOf(region, 'elite'), [easy, elite, last] = list(f.fights, 3);
  const fine = bosses.includes(f.boss) && isFight(easy) && easy.startsWith(`${region}-`) && elites.includes(elite) && last === f.boss, boss = fine ? f.boss : bosses[0], rules = fine ? all(f.rules, 2, (x) => RULE_IDS.includes(x)) : [];
  return { region, boss, rules: rules.length ? rules : [WILD[boss].rule], fights: fine ? [easy, elite, last] : [`${region}-1`, elites[0], boss], turned: [0, 1, 2].map((k) => list(f.turned, 3)[k] === true) };
});

function team(v, fresh) {
  const t = thing(v), shop = thing(t.shop), relics = new Set();
  const stall = (row, known) => list(row, SHELF).map((x) => (known(thing(x).id) && fresh(x) ? item(x) : null));
  return {
    gold: int(t.gold, 0, 999),
    line: line(t.line, fresh),
    relics: list(t.relics, RELIC_IDS.length).filter((r) => isRelic(thing(r).id) && !relics.has(r.id) && relics.add(r.id)).map((r) => ({ id: r.id, sent: r.sent === true, used: r.used === true, n: int(r.n, 0, 99) })),
    shop: { n: int(shop.n, 0, 9999), pets: stall(shop.pets, isPet), foods: stall(shop.foods, isFood), eggs: goods(shop.eggs, NEST, isPet, fresh), treats: goods(shop.treats, FREE, isFood, fresh) },
    ready: t.ready === true,
    wish: isAnything(t.wish) ? t.wish : null,
    offer: isName(thing(t.offer).u) && isName(t.offer.for) ? { u: t.offer.u, for: t.offer.for } : null,
    gifted: t.gifted === true,
    saved: int(t.saved, 0, 99),
  };
}

const gives = (v) => list(v, 24).map(gain).filter((g) => g?.to);
const fed = (v) => pair(v, (f) => (isFood(thing(f).id) && isName(f.to) ? { id: f.id, to: f.to } : null));

function battle(v) {
  if (!v || typeof v !== 'object') return null;
  const fresh = once(new Set()), half = thing(v.half), lines = pair(v.lines, (x) => line(x, fresh)), against = foes(v.foes, fresh);
  if (!against.boards.some((row) => row.length)) return null; // nobody there: nothing to be seen
  return {
    lines, evening: pair(v.evening, gives), relics: pair(v.relics, (x) => all(x, RELIC_IDS.length, isRelic)), foes: against,
    rules: all(v.rules, 2, (x) => RULE_IDS.includes(x)), day: int(v.day, 0, DAYS - 1), half: v.half ? { lines: pair(half.lines, (x) => all(x, 2 * ROOM, isName)), fed: fed(half.fed) } : null,
    morning: int(v.morning, 0, 99), won: typeof v.won === 'boolean' ? v.won : null, hearts: int(v.hearts, 0, HEARTS), stars: pair(v.stars, (u) => (isName(u) ? u : null)), star: int(v.star, 0, 99),
    trophy: isRelic(thing(v.trophy).id) ? { id: v.trophy.id, seat: v.trophy.seat === 1 ? 1 : 0, blow: v.trophy.blow === true } : null,
  };
}

function halfTime(v, fresh) {
  if (!v || typeof v !== 'object') return null;
  const stands = (x) => ({ ...body(x), full: int(x.full, 1, MOST), nut: int(x.nut, 0, 99), as: as(x.as), shell: x.shell === true, lives: int(x.lives, 0, 9), home: x.home === 1 ? 1 : 0, sent: x.sent === true, used: x.used === true });
  const { boards } = foes(v.foes, fresh), type = as(thing(thing(thing(v.foes).boards)[0]?.[0]).type), full = int(thing(thing(thing(v.foes).boards)[0]?.[0]).full, 1, MOST);
  if (!boards[0].length) return null;
  const big = { ...boards[0][0], type: type ?? WILD[boards[0][0].id].type, full };
  return {
    lines: pair(v.lines, (x) => list(x, ROOM).filter((y) => (isPet(thing(y).id) || thing(y).id === SPROUT.id) && fresh(y)).map(stands)),
    foes: { together: true, boards: [[big], [{ ...big }]] },
    snacks: pair(v.snacks, (x) => goods(x, 2, isFood, fresh)), fed: fed(v.fed),
  };
}

const gain = (v) => {
  const g = thing(v), by = typeof g.by === 'string' && /^[a-z][\da-z.]{0,40}$/.test(g.by) ? g.by : '', seat = g.seat === 1 ? 1 : 0;
  if (Number.isFinite(g.gold)) return { by, gold: int(g.gold, 0, 99), seat, ...(g.full === true && { full: true }) };
  if (isName(g.egg)) return { by, egg: g.egg, seat };
  return isName(g.to) ? { by, to: g.to, atk: int(g.atk, 0, MOST), hp: int(g.hp, 0, MOST), ...((g.form === 2 || g.form === 3) && { form: g.form }) } : null;
};
const told = (v) => {
  const e = thing(v);
  if (typeof e.id !== 'string' || !/^[01]\.\d{1,9}$/.test(e.id) || !ACTS.includes(e.type)) return null;
  return { id: e.id, type: e.type, seat: e.id[0] === '1' ? 1 : 0, u: isAnything(e.u) ? e.u : null, to: isName(e.to) ? e.to : null, did: list(e.did, 60).map(gain).filter(Boolean) };
};
function tally(v) {
  const t = thing(v), g = thing(t.gifts), b = thing(t.best), l = thing(t.last), n = (x) => int(x, 0, 1e6);
  return {
    damage: n(t.damage), best: isPet(b.id) ? { n: n(b.n), id: b.id, steps: int(b.steps, 0, MAX), to: isWild(b.to) ? b.to : null } : null, strong: n(t.strong), beaten: n(t.beaten), fallen: n(t.fallen), rescues: n(t.rescues),
    downs: Object.fromEntries(IDS.filter((id) => Object.hasOwn(thing(t.downs), id)).map((id) => [id, n(t.downs[id])])), last: isPet(l.id) ? { id: l.id, steps: int(l.steps, 0, MAX), hp: int(l.hp, 1, MOST) } : null,
    gifts: { pet: n(g.pet), coin: n(g.coin), food: n(g.food), relic: n(g.relic) }, matches: n(t.matches), evolutions: n(t.evolutions), rolls: n(t.rolls), found: list(t.found, 40).filter((id) => isPet(id) || isFood(id)),
  };
}

export function vetted(v) {
  const s = thing(v), phase = PHASES.includes(s.phase) ? s.phase : 'over', fresh = once(new Set()), offered = phase === 'starter' ? isPet : (x) => isRelic(x) || SPOILS.includes(x);
  const offer = phase === 'starter' || phase === 'relic' || phase === 'spoils' ? all(s.offer, OFFER, offered) : [], finds = thing(s.finds), one = (x, known) => goods([x], 1, known, fresh)[0] ?? null;
  const out = {
    level: int(s.level, 1, LEVELS), phase, day: int(s.day, 0, DAYS - 1), morning: int(s.morning, 0, 99), hearts: int(s.hearts, 0, HEARTS), won: typeof s.won === 'boolean' ? s.won : null,
    route: floors(s.route), starters: all(s.starters, 3, isPet), cast: [0, 1, 2].map((i) => all(list(s.cast, 3)[i], 5, isPet)),
    offer, picks: pair(s.picks, (x) => (offer.includes(x) ? x : null)), finds: null,
    teams: pair(s.teams, (t) => team(t, fresh)),
    beach: null, foes: foes(s.foes, fresh), half: null, battle: battle(s.battle),
    tally: pair(s.tally, tally), log: list(s.log, 12).map(told).filter(Boolean),
  };
  out.teams.forEach((t, i) => { if (t.offer && !(t.line.some((p) => p.u === t.offer.u) && out.teams[1 - i].line.some((p) => p.u === t.offer.for))) t.offer = null; });
  out.beach = one(s.beach, (id) => isPet(id) || isFood(id));
  if (s.finds) { const egg = one(finds.egg, isPet), [basket, berry] = [[finds.basket, 2], [finds.berry, 3]].map(([x, n]) => goods(x, n, isFood, fresh)), [honey, soup] = [finds.honey, finds.soup].map((x) => one(x, isFood)); if (egg && honey && soup) out.finds = { egg, basket, honey, soup, berry }; }
  if (phase === 'half') out.half = halfTime(s.half, once(new Set()));
  if (phase === 'half' && !out.half) out.phase = 'over';
  return out;
}
export { PLACES, TYPES };
