// The rules of Packmates. Numbers come from roster.js, so that balancing does not break anything here that is still right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import * as about from '../../js/games/packmates/about.js';
import { fight } from '../../js/games/packmates/fight.js';
import { nearly } from '../../js/games/packmates/moments/awards.js';
import { CAST, DAYS, LEVELS, NEST, NO_ROOM, OFFER, PLACES, PRICE, PURSE, ROLL, ROOM, STAR, STOCK, canMatch, floorOf, foesOf, goldOf, heartsOf, isOver, kindsOf, reduce, setup, stock, view } from '../../js/games/packmates/logic.js';
import {
  APPLE, BEATS, CHILI, EVOLVE, FIGHTS, FIGHT_IDS, FINDS, FOODS, FOOD_IDS, FORGE, GIFTS, GROW, HARDER, IDS, MAX, PETS, REGIONS, RELICS, RELIC_IDS, RIPE, RULES, RULE_IDS, SIMPLE, SLOW, SNACKS, SOUP, SPOILS, STARTERS, STEPS, STRONG, TAILWIND, TIERS, TYPES, WILD, WILD_IDS,
  boardsOf, born, evening, formOf, isStrong, kept, larder, power, timesOf, wildOf,
} from '../../js/games/packmates/roster.js';
import { vetted } from '../../js/games/packmates/vet.js';

// ---------------------------------------------------------------- pieces

const freeze = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const act = (s, seat, a) => reduce(freeze(s), a, { seat, now: 0 });
/** The action has to count. */
const ok = (s, seat, a) => { const next = act(s, seat, a); assert.notEqual(next, s, `refused: ${JSON.stringify(a)}`); return next; };
/** It must not, and the state is the very same object. */
const no = (s, seat, a, why) => assert.equal(act(s, seat, a), s, why ?? JSON.stringify(a));

let serial = 0;
/** A pet. Without numbers it is a new one. */
const pet = (id, atk, hp, more = {}) => ({ u: `p90.0.0.${++serial}`, id, steps: 0, atk: atk ?? PETS[id].atk, hp: hp ?? PETS[id].hp, chili: 0, nut: 0, as: null, sent: false, used: false, ...more });
const foe = (atk, hp, id = 'rascoot') => ({ u: `w9.0.${++serial}`, id, atk, hp });
const relic = (id, more = {}) => ({ id, sent: false, used: false, n: 0, ...more });
const goods = (id, more = {}) => ({ u: `${PETS[id] ? 'p' : 'f'}91.0.0.${++serial}`, id, ...(PETS[id] && { ...born(id, 0), steps: 0 }), pinned: false, ...more });
const forms = [[0, 1], [STEPS[1], 2], [MAX, 3]];
const body = (p) => [p.atk, p.hp];
/** Nobody here is strong against anybody: Leaf pets and Dark wild ones would be, so both sides are Stone unless a test wants something else. */
const plain = (atk, hp, more) => pet('kilnling', atk, hp, more), rock = (atk, hp) => foe(atk, hp, 'hogsidian');

/** The first camp after everybody has picked. */
function start(seed = 'test', options = {}) {
  let s = setup({ seed, options, startingSeat: 0 });
  for (const phase of ['starter', 'relic']) { assert.equal(s.phase, phase); for (const seat of [0, 1]) s = ok(s, seat, { type: 'pick', id: s.offer.filter((x) => !s.picks.includes(x))[0] }); }
  return s;
}
/** A camp with exactly these teams: { line, relics, gold, pets, foods, eggs, treats }, by seat. */
function camp(mine = {}, theirs = {}, more = {}) {
  const s = structuredClone(start());
  s.beach = null;
  [mine, theirs].forEach(({ line = [], relics = [], gold = 9, pets = [], foods = [], eggs = [], treats = [] }, i) => {
    Object.assign(s.teams[i], { line: structuredClone(line), relics: relics.map((r) => (typeof r === 'string' ? relic(r) : r)), gold });
    const make = (x) => (typeof x === 'string' ? goods(x) : x);
    s.teams[i].shop = { n: 0, pets: pets.map(make), foods: foods.map(make), eggs: eggs.map(make), treats: treats.map(make) };
  });
  Object.assign(s, more);
  if (more.day !== undefined) s.foes = foesOf(s, s.day);
  return s;
}
const line = (s, seat) => s.teams[seat].line;
const ready = (s, half) => { for (const seat of [0, 1]) s = ok(s, seat, { type: 'ready', on: true, morning: s.morning, ...(half && { half }) }); return s; };
const shop = (s, seat, id) => [...s.teams[seat].shop.pets, ...s.teams[seat].shop.foods, ...s.teams[seat].shop.eggs, ...s.teams[seat].shop.treats].find((x) => x?.id === id).u;
const did = (s) => s.log.at(-1).did;

/** A battle with two lines against two lines. */
const split = (lines, boards, more = {}) => fight({ lines, evening: [[], []], relics: [[], []], foes: { together: false, boards }, rules: [], day: 0, half: null, ...more });
/** Two lines against one creature on both boards. */
const both = (lines, one, more = {}) => fight({ lines, evening: [[], []], relics: [[], []], foes: { together: true, boards: [[one], [{ ...one }]] }, rules: WILD[one.id].rule ? [WILD[one.id].rule] : [], day: 2, half: null, ...more });
const told = (r, t, key) => r.steps.filter((e) => e.t === t && (key === undefined || (e.key ?? e.relic ?? e.rule ?? e.why) === key));
const clash = (r, n) => r.steps.find((e) => e.t === 'clash' && e.n === n);
/** What somebody did in a clash: [[n, …how], …]. */
const blows = (r, n, by) => clash(r, n).hits.filter((h) => h.by === by.u).map((h) => [h.n, ...(h.how ?? [])]);
const strong = (n, more = STRONG) => Math.round(n * (1 + more));
const FAR = 1000;

// ---------------------------------------------------------------- the cast

test('24 pets, 8 foods, 29 relics and 3 for the album, 27 wild ones and as many fights', () => {
  assert.equal(IDS.length, 24);
  assert.deepEqual(STARTERS.map((three) => three.length), [3, 3, 3]);
  assert.deepEqual(TIERS.map((five) => five.length), [5, 5, 5]);
  assert.equal(new Set([...STARTERS.flat(), ...TIERS.flat()]).size, 24);
  assert.equal(new Set(IDS.map((id) => Object.keys(PETS[id].can)[0])).size, 24, 'each has an ability of its own');
  assert.equal(FOOD_IDS.filter((id) => id !== 'apple').length, 8);
  assert.equal(RELIC_IDS.length, 32);
  assert.ok(FINDS.length === 23 && [...SIMPLE, ...SLOW].every((id) => FINDS.includes(id)));
  assert.equal(WILD_IDS.length, 27);
  assert.equal(new Set([...FINDS, ...WILD_IDS.map((id) => WILD[id].trophy).filter(Boolean)]).size, 32, 'every relic is found somewhere');
  for (const region of REGIONS) {
    assert.deepEqual(['small', 'elite', 'boss'].map((kind) => wildOf(region, kind).length), [3, 3, 3]);
    const easy = FIGHT_IDS.filter((id) => id.startsWith(`${region}-`)), elites = wildOf(region, 'elite');
    assert.equal(easy.length, 3);
    for (const id of easy) { const { together, boards } = boardsOf(id); assert.ok(!together && boards.length === 2 && boards.flat().every((m) => WILD[m.id].kind === 'small' && WILD[m.id].region === region), id); assert.notEqual(WILD[boards[0][0].id].type, WILD[boards[1][0].id].type, `${id}: the boards ask for different types`); }
    assert.equal(elites.filter((id) => boardsOf(id).together).length, 1, 'one elite is fought together');
    for (const id of elites) { const { boards } = boardsOf(id); assert.deepEqual(boards[0].map((m) => m.id), [id]); assert.ok(!boards[1] || boards[1].every((m) => WILD[m.id].kind === 'small')); assert.equal(Object.keys(WILD[id].can).length, 1, 'one trick each'); }
    for (const id of wildOf(region, 'boss')) { assert.ok(boardsOf(id).together); assert.equal(RULES[WILD[id].rule].boss, id); }
  }
  assert.equal(FIGHT_IDS.length, 27);
  for (const id of FIGHT_IDS) for (const m of boardsOf(id).boards.flat()) assert.ok(WILD[m.id] && m.atk >= 1 && m.hp >= 1, `${id} ${FIGHTS[id]}`);
});

test('every type beats two others and is beaten by two', () => {
  assert.equal(TYPES.length, 7);
  for (const type of TYPES) { assert.equal(BEATS[type].length, 2); assert.equal(TYPES.filter((x) => BEATS[x].includes(type)).length, 2, type); assert.ok(!BEATS[type].includes(type)); }
});

// ---------------------------------------------------------------- the beginning

test('one fire, one water and one leaf starter lie there, then four relics, and each takes one', () => {
  let s = setup({ seed: 'a', startingSeat: 1 });
  assert.deepEqual([s.phase, s.day, s.morning, s.hearts, s.level, s.last.seat], ['starter', 0, 0, 3, 1, 1]);
  assert.deepEqual(s.offer.map((id) => PETS[id].type), ['fire', 'water', 'leaf']);
  assert.deepEqual(s.offer, s.starters);
  const [fire, water, leaf] = s.offer;
  s = ok(s, 1, { type: 'pick', id: water });
  no(s, 0, { type: 'pick', id: water }, 'the partner has it');
  s = ok(s, 1, { type: 'pick', id: leaf });
  s = ok(s, 1, { type: 'pick', id: water });
  for (const id of ['tockling', 'piggy', '', null, 7, '__proto__', undefined]) no(s, 0, { type: 'pick', id });
  s = ok(s, 0, { type: 'pick', id: fire });
  assert.equal(s.phase, 'relic');
  assert.deepEqual(s.teams.map((t) => t.line.map((p) => [p.u, p.id, p.atk, p.hp, p.steps])), [fire, water].map((id, i) => [[`s${i}`, id, PETS[id].atk, PETS[id].hp, 0]]));
  assert.ok(s.offer.length === OFFER && new Set(s.offer).size === OFFER && s.offer.every((id) => SIMPLE.includes(id)), 'only what explains itself');
  const [a, b] = [s.offer[1], s.offer[3]];
  s = ok(s, 0, { type: 'pick', id: a });
  no(s, 1, { type: 'pick', id: a });
  no(s, 1, { type: 'ready', on: true, morning: 0 }, 'nothing else can be done meanwhile');
  s = ok(s, 1, { type: 'pick', id: b });
  assert.deepEqual([s.phase, s.day, s.morning, s.offer, s.picks], ['camp', 0, 1, [], [null, null]]);
  assert.deepEqual(s.teams.map((t) => t.relics.map((r) => r.id)), [[a], [b]]);
});

test('the route is known from the start: three floors with three fights each, and it needs no seed to look ahead', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const s = setup({ seed: `r${i}` });
    assert.deepEqual(s.route, setup({ seed: `r${i}` }).route);
    assert.deepEqual(s.route.map((f) => f.region), REGIONS);
    s.route.forEach((f, floor) => {
      assert.deepEqual(f.fights.map((id) => (id.includes('-') ? 'easy' : WILD[id].kind)), ['easy', 'elite', 'boss']);
      assert.ok(f.fights[2] === f.boss && f.fights.every((id) => id.startsWith(f.region) || WILD[id].region === f.region));
      assert.deepEqual(f.rules, [WILD[f.boss].rule]);
      f.fights.forEach((id, step) => {
        seen.add(id);
        const foes = foesOf({ route: s.route, level: s.level }, floor * 3 + step), names = foes.boards.flat().map((m) => m.u);
        assert.equal(foes.together, foes.boards[0][0].u === foes.boards[1][0].u);
        if (!foes.together) assert.equal(new Set(names).size, names.length);
        assert.deepEqual(foes.boards[f.turned[step] ? 1 : 0].map(({ id: x, atk, hp }) => ({ id: x, atk, hp })), boardsOf(id).boards[0]);
      });
    });
  }
  assert.equal(seen.size, 27, 'every fight turns up');
});

test('a run has its three starters and four of the five pets of each tier', () => {
  const all = new Set();
  for (let i = 0; i < 40; i++) {
    const s = setup({ seed: `c${i}` });
    s.cast.forEach((ids, i2) => { assert.equal(ids.length, CAST); assert.ok(ids.every((id) => TIERS[i2].includes(id))); });
    kindsOf(s, 2).forEach((id) => all.add(id));
    assert.deepEqual(kindsOf(s, 0), [...s.starters, ...s.cast[0]]);
  }
  assert.equal(all.size, 24);
});

test('levels: stronger wild ones, less gold, a second ruler, fewer hearts', () => {
  assert.equal(LEVELS, 5);
  assert.deepEqual([1, 2, 3, 4, 5].map(goldOf), [7, 6, 5, 5, 5]);
  assert.deepEqual([1, 2, 3, 4, 5].map(heartsOf), [3, 3, 3, 3, 2]);
  for (const level of [1, 2, 3, 4, 5]) {
    const s = start('lvl', { level });
    assert.equal(s.level, level);
    for (const seat of [0, 1]) assert.equal(s.teams[seat].gold, goldOf(level) + (s.teams[seat].relics[0].id === 'piggy' ? RELICS.piggy : 0));
    s.route.forEach((f) => { assert.equal(f.rules.length, level >= 3 ? 2 : 1); assert.equal(f.rules[0], WILD[f.boss].rule); assert.ok(f.rules.every((r) => WILD[RULES[r].boss].region === f.region) && new Set(f.rules).size === f.rules.length); });
    const [one] = foesOf(s, 8).boards[0], [raw] = boardsOf(s.route[2].fights[2]).boards[0];
    assert.deepEqual([one.atk, one.hp], [raw.atk, raw.hp].map((n) => Math.round(n * HARDER[level - 1])));
    if (level < 4) for (const id of FIGHT_IDS) for (const m of boardsOf(id).boards.flat()) assert.ok(Math.round(m.hp * HARDER[level - 1]) < 1000, `${id}: no number with four digits`);
  }
  for (const [level, is] of [['3', 3], [0, 1], [9, 1], [-2, 1], ['x', 1], [null, 1], [undefined, 1], [2.7, 2], [{}, 1], [NaN, 1]]) assert.equal(setup({ seed: 'x', options: { level } }).level, is, String(level));
  assert.equal(setup({ seed: 'x' }).level, 1);
});

// ---------------------------------------------------------------- the shops

test('shops follow the floors: more on the shelves, new kinds, stronger pets', () => {
  const s = start('shops');
  for (let floor = 0; floor < 3; floor++) {
    const seen = new Set(), eaten = new Set(), at = { ...s, day: floor * 3 };
    for (let n = 0; n < 200; n++) {
      const x = stock(at, n % 2, n), plus = s.teams[n % 2].relics.some((r) => r.id === 'chart') ? RELICS.chart : 0;
      assert.deepEqual([x.n, x.pets.length, x.foods.length], [n, STOCK[floor].pets + plus, STOCK[floor].foods + plus]);
      for (const p of x.pets) { seen.add(p.id); assert.deepEqual({ atk: p.atk, hp: p.hp }, born(p.id, floor)); assert.equal(p.steps, 0); }
      for (const f of x.foods) eaten.add(f.id);
      assert.deepEqual(x, stock(at, n % 2, n), 'the same place in the seed, the same shop');
    }
    assert.deepEqual([...seen].sort(), kindsOf(s, floor).sort(), `floor ${floor}`);
    assert.deepEqual([...eaten].sort(), larder(floor).sort());
  }
  assert.deepEqual(larder(0).sort(), ['berry', 'chili', 'nut', 'seaweed']);
  assert.deepEqual(larder(2).sort(), ['berry', 'candy', 'chili', 'honey', 'nut', 'soup']);
  assert.deepEqual(born('finlet', 2), { atk: PETS.finlet.atk + 2 * GROW, hp: PETS.finlet.hp + 2 * GROW });
  assert.deepEqual(born('voidling', 2), { atk: PETS.voidling.atk, hp: PETS.voidling.hp });
});

test('buying costs, puts the pet where it was meant to go, and leaves a gap', () => {
  let s = camp({ line: [pet('finlet'), pet('sporling')], pets: ['cinderpaw', 'tockling', 'finlet'], gold: PRICE * 2 });
  const [first, second] = s.teams[0].shop.pets;
  s = ok(s, 0, { type: 'buy', u: first.u, seat: 0, at: 1 });
  assert.deepEqual(line(s, 0).map((p) => p.id), ['finlet', 'cinderpaw', 'sporling']);
  assert.deepEqual([line(s, 0)[1].u, line(s, 0)[1].sent, s.teams[0].gold, s.teams[0].shop.pets[0]], [first.u, false, PRICE, null]);
  no(s, 0, { type: 'buy', u: first.u, seat: 0, at: 0 }, 'it is gone from the shop');
  for (const bad of [{ seat: 0, at: 4 }, { seat: 0, at: -1 }, { seat: 0, at: 1.5 }, { seat: 2, at: 0 }, { seat: 0 }, {}, { onto: line(s, 0)[0].u }, { onto: 'nobody' }]) no(s, 0, { type: 'buy', u: second.u, ...bad });
  no(s, 1, { type: 'buy', u: second.u, seat: 1, at: 0 }, 'not from the shop of the partner');
  s = ok(s, 0, { type: 'buy', u: second.u, seat: 0, at: 3 });
  no(s, 0, { type: 'buy', u: s.teams[0].shop.pets[2].u, seat: 0, at: 0 }, 'no gold left');
});

test('a line has room for five. A match still fits into a full one, and so does whoever is already in it', () => {
  const five = ['finlet', 'sporling', 'kilnling', 'tockling', 'embercrow'].map((id) => pet(id)), guest = pet('cinderpaw');
  const s = camp({ line: five, pets: ['cinderpaw', 'finlet'] }, { line: [guest, pet('kilnling')] }), [stranger, twin] = s.teams[0].shop.pets;
  assert.equal(ROOM, five.length);
  for (const at of [0, 2, 5]) no(s, 0, { type: 'buy', u: stranger.u, seat: 0, at });
  no(s, 1, { type: 'move', u: guest.u, seat: 0, at: 0 }, 'nor one that comes over');
  assert.equal(line(ok(s, 0, { type: 'buy', u: twin.u, onto: five[0].u }), 0).length, ROOM);
  assert.equal(line(ok(s, 1, { type: 'move', u: line(s, 1)[1].u, onto: five[2].u }), 0).length, ROOM);
  for (let from = 0; from < ROOM; from++) for (let to = 0; to < ROOM; to++) { // everybody can go anywhere, the very last place included
    const a = { type: 'move', u: five[from].u, seat: 0, at: to };
    if (from === to) no(s, 0, a); else assert.equal(line(ok(s, 0, a), 0)[to].u, five[from].u, `from ${from} to ${to}`);
  }
});

test('rolling costs a coin and brings a new shop, and a second click on the old one does nothing', () => {
  const s = camp({ gold: ROLL, pets: ['cinderpaw'] }), next = ok(s, 0, { type: 'roll', n: 0 });
  assert.deepEqual([next.teams[0].gold, next.teams[0].shop.n], [0, 1]);
  assert.notDeepEqual(next.teams[0].shop.pets, s.teams[0].shop.pets);
  assert.deepEqual(next.teams[1], s.teams[1], 'the other shop stays');
  for (const n of [0, 2, '1', null, undefined]) no(next, 0, { type: 'roll', n });
  no(next, 0, { type: 'roll', n: 1 }, 'no gold');
});

test('selling gives back one coin for each form', () => {
  for (const [steps, form] of [[0, 1], [1, 1], [STEPS[1], 2], [4, 2], [MAX, 3]]) {
    const p = pet('finlet', 5, 5, { steps }), s = ok(camp({ line: [p, pet('sporling')], gold: 0 }), 0, { type: 'sell', u: p.u });
    assert.deepEqual([s.teams[0].gold, line(s, 0).map((x) => x.id)], [form, ['sporling']]);
  }
  const s = camp({ line: [pet('finlet')] }, { line: [pet('sporling')] });
  no(s, 0, { type: 'sell', u: line(s, 1)[0].u }, 'not one of the partner');
  no(s, 0, { type: 'sell', u: 'p1' });
});

test('a pin keeps a thing in its place, through rolls and through the night, until it is taken off', () => {
  let s = camp({ line: [pet('finlet', 90, 90)], pets: ['kilnling', 'finlet', 'kilnling'], foods: ['berry'], gold: 5 }, { line: [pet('finlet', 90, 90)] });
  const [, middle] = s.teams[0].shop.pets, [berry] = s.teams[0].shop.foods;
  for (const u of [middle.u, berry.u]) s = ok(s, 0, { type: 'pin', u });
  no(s, 1, { type: 'pin', u: middle.u }, 'only the owner of the shop');
  for (const u of ['nothing', null, 5, line(s, 0)[0].u]) no(s, 0, { type: 'pin', u });
  s = ok(s, 0, { type: 'roll', n: 0 });
  assert.deepEqual([s.teams[0].shop.pets[1], s.teams[0].shop.foods[0]], [{ ...middle, pinned: true }, { ...berry, pinned: true }]);
  assert.equal(s.teams[0].gold, 4, 'the pins cost nothing');
  s = ready(s);
  for (const seat of [0, 1]) s = ok(s, seat, { type: 'pick', id: s.offer[seat] });
  assert.deepEqual([s.morning, s.teams[0].shop.pets[1].u, s.teams[0].shop.foods[0].u], [2, middle.u, berry.u]);
  s = ok(s, 0, { type: 'pin', u: middle.u });
  assert.equal(s.teams[0].shop.pets[1].pinned, false);
  assert.notEqual(ok(s, 0, { type: 'roll', n: 0 }).teams[0].shop.pets[1].u, middle.u);
  assert.equal(ok(ok(s, 0, { type: 'ready', on: true, morning: 2 }), 0, { type: 'pin', u: middle.u }).teams[0].ready, true, 'a pin does not change the team');
});

// ---------------------------------------------------------------- matches, evolutions and eggs

test('two of a kind become one: the better numbers, one more of each, and one step', () => {
  const [a, b] = [pet('finlet', 4, 9), pet('finlet', 6, 2)], s = ok(camp({ line: [a, pet('sporling'), b] }), 0, { type: 'move', u: b.u, onto: a.u });
  assert.equal(line(s, 0).length, 2);
  assert.deepEqual([line(s, 0)[0].u, ...body(line(s, 0)[0]), line(s, 0)[0].steps], [a.u, 7, 10, 1]);
  const other = camp({ line: [a, pet('sporling'), b] });
  no(other, 0, { type: 'move', u: b.u, onto: line(other, 0)[1].u }, 'only the same kind');
  no(other, 0, { type: 'move', u: a.u, onto: a.u }, 'not onto itself');
});

test('two matches bring the second form, three more the last one, and steps are brought along', () => {
  assert.deepEqual(STEPS, [0, 2, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(formOf), [1, 1, 2, 2, 2, 3]);
  for (let a = 0; a < MAX; a++) for (let b = 0; b < MAX; b++) {
    const [stays, comes] = [pet('finlet', 10, 20, { steps: a }), pet('finlet', 3, 3, { steps: b })], s = ok(camp({ line: [stays, comes] }), 0, { type: 'move', u: comes.u, onto: stays.u }), want = Math.min(MAX, a + b + 1);
    const news = [2, 3].filter((f) => f > Math.max(formOf(a), formOf(b)) && f <= formOf(want)), more = news.reduce((x, f) => x + EVOLVE[f], 0), [both] = line(s, 0);
    assert.equal(both.steps, want, `${a} onto ${b}`);
    assert.deepEqual(body(both), [11 + more, 21 + more]);
    assert.deepEqual(did(s).filter((g) => g.by === 'evolve').map((g) => g.form), news);
    assert.equal(s.teams[1].shop.eggs.length, news.length);
  }
});

test('a last form still grows with every match, and more than the others', () => {
  for (const [stays, comes] of [[MAX, 0], [0, MAX], [MAX, 4]]) {
    const [a, b] = [pet('finlet', 9, 9, { steps: stays }), pet('finlet', 3, 12, { steps: comes })], s = ok(camp({ line: [a, b] }), 0, { type: 'move', u: b.u, onto: a.u });
    assert.deepEqual([line(s, 0)[0].steps, ...body(line(s, 0)[0]), s.teams[1].shop.eggs.length], [MAX, 9 + RIPE, 12 + RIPE, 0], 'without another egg');
  }
  assert.ok(!canMatch(pet('finlet', 9, 9, { steps: MAX }), pet('finlet', 9, 9, { steps: MAX })), 'two last forms stay two');
  const s = camp({ line: [pet('finlet', 5, 5, { steps: MAX })], foods: ['honey'], gold: 9 });
  assert.deepEqual(body(line(ok(s, 0, { type: 'feed', u: shop(s, 0, 'honey'), to: line(s, 0)[0].u }), 0)[0]), [5 + RIPE, 5 + RIPE], 'with honey, too');
  assert.ok(about.petCard(line(s, 0)[0], 'you').lines.includes(`Each further match: +${RIPE}/+${RIPE}.`));
});

test('when a pet evolves, the partner gets an egg: one tier above the floor, and from a last form one in its second form', () => {
  for (let floor = 0; floor < 3; floor++) for (const [steps, form] of [[STEPS[1] - 1, 2], [MAX - 1, 3]]) {
    const [a, b] = [pet('finlet', 5, 5, { steps }), pet('finlet', 1, 1)], base = camp({ line: [a, b] }, { line: [pet('sporling')] }, { day: floor * 3 });
    base.teams.forEach((t) => { t.gifted = true; });
    let s = ok(base, 0, { type: 'move', u: b.u, onto: a.u });
    assert.deepEqual([s.teams[0].shop.eggs.length, s.teams[1].shop.eggs.length], [0, 1], 'it is for the partner');
    const [egg] = s.teams[1].shop.eggs;
    assert.equal(about.eggFrom(egg.u, [...line(s, 0), ...line(s, 1)], 'Mia'), `From Mia: ${about.nameOf('finlet', form - 1)} evolved.`);
    assert.equal(PETS[egg.id].tier, Math.min(3, floor + 2));
    assert.ok(s.cast[PETS[egg.id].tier - 1].includes(egg.id));
    assert.deepEqual([egg.u, egg.steps, egg.atk, egg.hp], [`${a.u}e${form}`, form === 3 ? STEPS[1] : 0, ...body(born(egg.id, floor, form === 3 ? STEPS[1] : 0))]);
    assert.deepEqual(did(s).at(-1), { by: a.u, egg: egg.u, seat: 1 });
    s = ok(s, 1, { type: 'roll', n: 0 });
    assert.equal(s.teams[1].shop.eggs[0], egg, 'it stays until it is taken');
    const gold = s.teams[1].gold;
    s = ok(s, 1, { type: 'buy', u: egg.u, seat: 1, at: 0 });
    assert.deepEqual([s.teams[1].gold, line(s, 1)[0].u, line(s, 1)[0].steps, s.teams[1].shop.eggs], [gold, egg.u, egg.steps, []], 'and costs nothing');
    assert.deepEqual(s.tally[1].found, [egg.id]);
  }
  // Across the wall it is the partner's pet that evolves, so the egg is for me
  const [mine, theirs] = [pet('finlet'), pet('finlet', 5, 5, { steps: 1 })], s = ok(camp({ line: [mine] }, { line: [theirs] }), 0, { type: 'move', u: mine.u, onto: theirs.u });
  assert.deepEqual([s.teams[0].shop.eggs.length, s.teams[1].shop.eggs.length], [1, 0]);
});

test('three eggs at most lie in a shop. For one more its owner gets coins, wherever it comes from', () => {
  const nest = (n) => Array.from({ length: n }, () => goods('kilnling')), [a, b] = [pet('finlet', 5, 5, { steps: STEPS[1] - 1 }), pet('finlet', 1, 1)], evolve = (n) => {
    const s = ok(camp({ line: [a, b] }, { eggs: nest(n), gold: 0, line: [pet('sporling')] }), 1, { type: 'ready', on: true, morning: 1 });
    return ok(s, 0, { type: 'move', u: b.u, onto: a.u });
  };
  for (let n = 0; n < NEST; n++) assert.deepEqual([evolve(n).teams[1].shop.eggs.length, evolve(n).teams[1].gold, evolve(n).teams[1].ready], [n + 1, 0, false], 'whoever gets an egg can still do something with it');
  const full = evolve(NEST);
  assert.deepEqual([full.teams[1].shop.eggs.length, full.teams[1].gold, full.teams[1].ready, did(full).at(-1)], [NEST, NO_ROOM, false, { by: a.u, gold: NO_ROOM, seat: 1, full: true }]);
  // Two eggs at once, and room for one of them
  const both = ok(camp({ line: [pet('finlet', 5, 5, { steps: 1 }), pet('finlet', 5, 5, { steps: 3 })] }, { eggs: nest(NEST - 1), gold: 0 }), 0, { type: 'move', u: `p90.0.0.${serial - NEST + 1}`, onto: `p90.0.0.${serial - NEST}` });
  assert.deepEqual([both.teams[1].shop.eggs.length, both.teams[1].gold], [NEST, 0]);
  // From the spoils and from the dragon, on the next morning
  const dawn = (more) => { const s = ready(camp({ line: [plain(9e3, 9e3)], eggs: nest(NEST), ...more }, { line: [plain(9e3, 9e3)] })); return take(s, 'egg', 'honey'); };
  assert.deepEqual([dawn().teams[0].gold, dawn().teams[0].shop.eggs.length, did(dawn())], [goldOf(1) + NO_ROOM, NEST, [{ by: 'egg', gold: NO_ROOM, seat: 0, full: true }]]);
  const hatched = dawn({ relics: [relic('dragonegg', { n: RELICS.dragonegg })] });
  assert.deepEqual([hatched.teams[0].gold, did(hatched).map((g) => g.by)], [goldOf(1) + 2 * NO_ROOM, ['dragonegg', 'egg']]);
});

test('an egg can be sold like a pet, for the same coins, and only by its owner', () => {
  const [small, large] = [goods('kilnling'), goods('kilnling', { steps: STEPS[1] })], s = camp({ line: [pet('finlet')], eggs: [small, large], gold: 0 });
  no(s, 1, { type: 'sell', u: small.u });
  const one = ok(s, 0, { type: 'sell', u: small.u }), two = ok(one, 0, { type: 'sell', u: large.u });
  assert.deepEqual([one.teams[0].gold, one.teams[0].shop.eggs.map((x) => x.u), two.teams[0].gold, two.teams[0].shop.eggs, line(two, 0).length], [1, [large.u], 3, [], 1]);
  no(two, 0, { type: 'sell', u: small.u }, 'gone');
  const stall = camp({ line: [pet('finlet')], pets: ['kilnling'], foods: ['berry'], treats: ['honey'] });
  for (const u of [stall.teams[0].shop.pets[0].u, stall.teams[0].shop.foods[0].u, stall.teams[0].shop.treats[0].u]) no(stall, 0, { type: 'sell', u }, 'nothing else from the shop');
});

test('what a pet has eaten today stays with the one that is left', () => {
  const [a, b] = [pet('finlet', 1, 1, { chili: 1 }), pet('finlet', 1, 1, { chili: 2, nut: 1, as: 'leaf' })], s = ok(camp({ line: [a, b] }), 0, { type: 'move', u: b.u, onto: a.u });
  assert.deepEqual([line(s, 0)[0].chili, line(s, 0)[0].nut, line(s, 0)[0].as], [3, 1, 'leaf']);
});

// ---------------------------------------------------------------- food

test('every food does what it says, for any pet on either side', () => {
  for (const there of [0, 1]) {
    const eater = pet('finlet', 5, 6), friend = pet('sporling', 1, 1), sides = [{ line: [], foods: FOOD_IDS.filter((id) => id !== 'apple'), gold: 99 }, { line: [] }];
    sides[there].line = [eater, friend];
    const s = camp(...sides), feed = (id, x = s, to = eater.u) => ok(x, 0, { type: 'feed', u: shop(x, 0, id), to }), after = (id) => line(feed(id), there);
    assert.deepEqual(body(after('berry')[0]), [6, 7]);
    assert.deepEqual([after('chili')[0].chili, ...body(after('chili')[0])], [1, 5, 6], 'only tonight, so its own numbers stay');
    assert.equal(after('nut')[0].nut, 1);
    assert.deepEqual([after('honey')[0].steps, ...body(after('honey')[0])], [1, 6, 7], 'counts as a match');
    assert.deepEqual(after('soup').map(body), [[5, 6 + SOUP], [1, 1 + SOUP]]);
    for (const [id, as] of [['seaweed', 'leaf'], ['icepop', 'water'], ['candy', 'stone']]) { assert.equal(after(id)[0].as, as); no(feed(id), 0, { type: 'feed', u: shop(s, 0, id), to: eater.u }, 'eaten is eaten'); }
    assert.equal(feed('honey').teams[0].gold, 99 - FOODS.honey.cost);
    assert.equal(feed('honey', feed('chili')).teams[0].gold, 99 - FOODS.honey.cost - FOODS.chili.cost);
  }
  const full = pet('finlet', 5, 5, { steps: MAX }), s = camp({ line: [full], foods: ['honey', 'berry'], gold: 0 });
  no(s, 0, { type: 'feed', u: shop(s, 0, 'berry'), to: full.u }, 'no gold');
  no(camp({ line: [full], foods: ['berry'] }), 0, { type: 'feed', u: 'f1', to: full.u });
  no(camp({ line: [full], foods: ['apple'] }), 0, { type: 'feed', u: shop(camp({ foods: ['apple'] }), 0, 'apple'), to: full.u });
});

test('honey can bring an evolution, with its egg', () => {
  const s = camp({ line: [pet('finlet', 5, 5, { steps: STEPS[1] - 1 })], foods: ['honey'] }), next = ok(s, 0, { type: 'feed', u: shop(s, 0, 'honey'), to: line(s, 0)[0].u });
  assert.deepEqual([formOf(line(next, 0)[0].steps), ...body(line(next, 0)[0])], [2, 6 + EVOLVE[2], 6 + EVOLVE[2]]);
  assert.equal(next.teams[1].shop.eggs.length, 1);
});

test('chili, nutshell and the three with a type work tonight, and the next morning they are gone', () => {
  const hot = plain(10, 90, { chili: 2, nut: 1 }), r = split([[hot], []], [[rock(20, 500)], []]);
  assert.deepEqual(told(r, 'start', 'chili')[0].gives, [{ by: 'chili', to: hot.u, atk: 2 * CHILI, hp: 0 }]);
  assert.deepEqual(clash(r, 1).hits.map((h) => [h.n, ...(h.how ?? [])]), [[10 + 2 * CHILI], [10, 'nut']], 'the first hit does half');
  assert.equal(clash(r, 2).hits[1].n, 20, 'the second one all of it');
  for (const id of ['seaweed', 'icepop', 'candy']) {
    const { as } = FOODS[id], [weak] = BEATS[as], other = foe(1, FAR, WILD_IDS.find((x) => WILD[x].type === weak && !WILD[x].can)), eater = pet(BEATS.fire.includes(weak) ? 'kilnling' : 'cinderpaw', 10, FAR, { as });
    const [hit] = clash(split([[eater], []], [[other], []]), 1).hits;
    assert.deepEqual([hit.n, hit.strong], [strong(10), true], `${id} against ${weak}`);
  }
  const s = ready(camp({ line: [pet('finlet', 90, 90, { chili: 1, nut: 1, as: 'leaf' })] }, { line: [pet('finlet', 90, 90)] }));
  for (const seat of [0, 1]) act(s, seat, { type: 'pick', id: s.offer[seat] });
  const next = [0, 1].reduce((x, seat) => ok(x, seat, { type: 'pick', id: x.offer[seat] }), s), [p] = line(next, 0);
  assert.deepEqual([p.chili, p.nut, p.as], [0, 0, null]);
});

// ---------------------------------------------------------------- what pets do in the camp and in the evening

test('Kilnling (bake): the first food here each day gives more health, also when the partner has bought it', () => {
  for (const [steps, form] of forms) {
    const cook = pet('kilnling', 1, 1, { steps }), eater = pet('sporling', 1, 1), n = PETS.kilnling.can.bake * form;
    let s = camp({ foods: ['berry'] }, { line: [eater, cook], foods: ['berry'] });
    s = ok(s, 0, { type: 'feed', u: shop(s, 0, 'berry'), to: eater.u });
    assert.deepEqual(body(line(s, 1)[0]), [2, 2 + n]);
    s = ok(s, 1, { type: 'feed', u: shop(s, 1, 'berry'), to: eater.u });
    assert.deepEqual(body(line(s, 1)[0]), [3, 3 + n], 'once a day');
  }
});

test('Snaplet (gourmet): the first food each day gives it two, three or four times the attack and health', () => {
  for (const [steps, form] of forms) {
    const n = 1 + PETS.snaplet.can.gourmet * form, eater = pet('snaplet', 5, 5, { steps }), friend = pet('finlet', 1, 1), s = camp({ line: [eater, friend], foods: ['berry', 'chili', 'nut', 'soup', 'honey'], gold: 99 });
    const after = (id) => line(ok(s, 0, { type: 'feed', u: shop(s, 0, id), to: eater.u }), 0);
    assert.deepEqual(body(after('berry')[0]), [5 + n, 5 + n]);
    assert.equal(after('chili')[0].chili, n);
    assert.deepEqual([after('nut')[0].nut, after('nut')[0].used], [1, false], 'a nutshell gives neither, so it is still hungry');
    assert.deepEqual(after('soup').map(body), [[5, 5 + SOUP * n], [1, 1 + SOUP]], 'soup is for the whole line, and for the gourmet more often');
    const [sweet] = after('honey'), each = n * (steps === MAX ? RIPE : 1);
    assert.deepEqual([sweet.steps, ...body(sweet), sweet.used], [Math.min(MAX, steps + 1), 5 + each, 5 + each, true], 'honey is one match for everybody');
    const again = ok(ok(s, 0, { type: 'feed', u: shop(s, 0, 'soup'), to: friend.u }), 0, { type: 'feed', u: shop(s, 0, 'berry'), to: eater.u });
    assert.deepEqual(body(line(again, 0)[0]), [6, 6 + SOUP * n], 'then it is full, whatever it was');
    assert.ok(about.petCard(line(again, 0)[0], 'Mia').lines.includes('It has eaten today.'));
  }
  // At half-time it is the same day
  for (const used of [false, true]) {
    const eater = pet('snaplet', 1, 900, { used }), r = both([[eater], [plain(9, 900)]], foe(5, 60, 'beamouth'), { half: { lines: [[eater.u], []], fed: [{ id: 'chili', to: eater.u }, null] } });
    assert.equal(told(r, 'again')[0].gives[0].atk, CHILI * (used ? 1 : 1 + PETS.snaplet.can.gourmet));
  }
  const early = camp({ line: [pet('snaplet', 5, 5)], foods: ['seaweed', 'berry'], gold: 9 }), as_ = ok(early, 0, { type: 'feed', u: shop(early, 0, 'seaweed'), to: line(early, 0)[0].u });
  assert.deepEqual(body(line(ok(as_, 0, { type: 'feed', u: shop(as_, 0, 'berry'), to: line(as_, 0)[0].u }), 0)[0]), [7, 7], 'what cannot count twice does not fill it');
});

test('Embercrow (visit): when it comes over, everybody there gains health, but not the crow', () => {
  for (const [steps, form] of forms) {
    const crow = pet('embercrow', 1, 1, { steps }), n = PETS.embercrow.can.visit * form, there = [pet('finlet', 1, 1), pet('sporling', 1, 1)];
    const s = ok(camp({ line: [crow, pet('finlet', 1, 1)] }, { line: there }), 0, { type: 'move', u: crow.u, seat: 1, at: 1 });
    assert.deepEqual(line(s, 1).map(body), [[1, 1 + n], [1, 1], [1, 1 + n]]);
    assert.deepEqual(line(s, 0).map(body), [[1, 1]], 'nobody at home gets anything');
  }
  const s = camp({ pets: ['embercrow'] }, { line: [pet('finlet', 1, 1)] });
  assert.deepEqual(body(line(ok(s, 0, { type: 'buy', u: shop(s, 0, 'embercrow'), seat: 1, at: 0 }), 1)[1]), [1, 1 + PETS.embercrow.can.visit], 'straight from the shop counts as well');
});

test('Snipkin (coins): the first guest each day brings gold, other gifts do not', () => {
  for (const [steps, form] of forms) {
    const n = PETS.snipkin.can.coins * form, crab = pet('snipkin', 1, 1, { steps }), guests = [pet('finlet'), pet('sporling')], sides = [{ line: [crab], gold: 0 }, { line: guests, relics: ['lid', 'chime'], foods: ['berry'], pets: ['tindino'] }];
    const gifts = { coin: [(s) => ({ type: 'coin', morning: s.morning }), 1], relic: [() => ({ type: 'give', id: 'lid' }), 0], food: [(s) => ({ type: 'feed', u: shop(s, 1, 'berry'), to: crab.u }), 0], pet: [() => ({ type: 'move', u: guests[0].u, seat: 0, at: 0 }), n], bought: [(s) => ({ type: 'buy', u: shop(s, 1, 'tindino'), seat: 0, at: 0 }), n] };
    for (const [name, [a, gold]] of Object.entries(gifts)) {
      const s = camp(...sides), next = ok(s, 1, a(s));
      assert.equal(next.teams[0].gold, gold, `${name}, form ${form}`);
      assert.equal(next.tally[1].gifts[name === 'bought' ? 'pet' : name], 1);
    }
    let s = camp(...sides);
    for (const g of guests) s = ok(s, 1, { type: 'move', u: g.u, seat: 0, at: 0 });
    assert.equal(s.teams[0].gold, n, 'once a day');
  }
  const three = [pet('snipkin'), pet('snipkin', 1, 1, { steps: STEPS[1] }), pet('snipkin')], comes = pet('finlet'), many = ok(camp({ line: three, gold: 0 }, { line: [comes] }), 1, { type: 'move', u: comes.u, seat: 0, at: 0 });
  assert.deepEqual([many.teams[0].gold, did(many)], [2 * PETS.snipkin.can.coins, [{ by: three[1].u, gold: 2 * PETS.snipkin.can.coins, seat: 0 }]], 'of several only the best one');
  const s = camp({ line: [pet('snipkin')], pets: ['finlet'], gold: 5 });
  assert.equal(ok(s, 0, { type: 'buy', u: shop(s, 0, 'finlet'), seat: 0, at: 0 }).teams[0].gold, 5 - PRICE, 'my own pet is no guest');
});

test('Tockling (evening) and Rosebuddy (bloom): they give every evening, for good, and it counts in the battle already', () => {
  for (const [steps, form] of forms) {
    const n = PETS.tockling.can.evening * timesOf('evening', form), friend = plain(50, 50), clock = pet('tockling', 50, 50, { steps }), after = (s) => line(ready(s), 0).map(body).map(([a, h]) => [a - 50, h - 50]);
    assert.deepEqual(evening([friend, clock]), [{ by: clock.u, to: friend.u, atk: n, hp: n }]);
    assert.deepEqual(after(camp({ line: [friend, clock] }, { line: [pet('finlet', 90, 90)] })).map(([a]) => a >= n), [true, form === 0]);
    const m = PETS.rosebuddy.can.bloom * timesOf('bloom', form), bud = pet('rosebuddy', 50, 50, { steps }), r = split([[bud], []], [[rock(1, FAR)], []], { evening: [evening([bud]), []] });
    assert.deepEqual(told(r, 'evening')[0].gives, [{ by: bud.u, to: bud.u, atk: m, hp: m }]);
    assert.equal(clash(r, 1).hits[0].n, strong(50 + m), 'Leaf is strong against Stone');
  }
  assert.deepEqual(evening([pet('tockling'), pet('finlet')]), [], 'whoever stands first has nobody ahead');
  assert.equal(evening(['finlet', 'finlet', 'finlet', 'sporling', 'tockling'].map((id) => pet(id, 1, 1))).length, 1, 'it also works from the resting place');
});

test('Squoak (hoard): keeps coins for tomorrow, and grows for each', () => {
  for (const [steps, form] of forms) {
    const n = PETS.squoak.can.hoard * timesOf('hoard', form), tree = pet('squoak', 90, 90, { steps });
    for (const gold of [0, 1, 2, 3, 9]) {
      const keeps = Math.min(n, gold);
      assert.equal(kept([tree], gold), keeps);
      let s = ready(camp({ line: [tree], gold }, { line: [plain(90, 90)], gold: 4 }));
      assert.equal(s.teams[0].saved, keeps);
      s = take(s, 'honey', 'basket');
      assert.deepEqual(s.teams.map((t) => t.gold), [goldOf(1) + keeps, goldOf(1)], 'what nobody keeps is gone');
      const star = s.battle.stars[0] === tree.u ? s.battle.star : 0;
      assert.deepEqual(body(line(s, 0)[0]), [90 + keeps + star, 90 + keeps + star]);
    }
  }
  assert.deepEqual(evening([pet('squoak'), pet('squoak', 1, 1, { steps: MAX })], 2).map((g) => g.atk), [1, 1], 'a coin is kept only once');
});

// ---------------------------------------------------------------- what pets do in battle

test('Fizzlet (rocket): when the battle begins, every wild one on its board is hurt', () => {
  for (const [steps, form] of forms) {
    const p = pet('fizzlet', 1, FAR, { steps }), n = PETS.fizzlet.can.rocket * form, foes = [rock(1, 50), rock(1, 50), rock(1, 50)], r = split([[p], [plain(1, FAR)]], [foes, [rock(1, 50)]]);
    assert.deepEqual(told(r, 'start', 'rocket')[0].hits, foes.map((m) => ({ by: p.u, to: m.u, n, how: ['rocket'] })));
  }
  assert.deepEqual(told(split([[pet('fizzlet', 1, 9)], []], [[foe(1, 50, 'ottangle')], []]), 'start', 'rocket')[0].hits[0].n, strong(PETS.fizzlet.can.rocket), 'it is of its type, as every hit');
  assert.equal(split([[pet('fizzlet', 1, 9)], []], [[rock(1, 1)], []]).clashes, 0, 'that can be enough');
});

test('Lapup (howl): its own line gets attack. Coilbit (charge): the line of the partner', () => {
  for (const [steps, form] of forms) for (const [id, key] of [['lapup', 'howl'], ['coilbit', 'charge']]) {
    const helper = pet(id, 1, 900, { steps }), mine = [helper, plain(3, 900), plain(3, 900), plain(3, 900), plain(3, 900)], theirs = [plain(4, 900), plain(4, 900)], n = PETS[id].can[key] * form;
    const [step] = told(split([mine, theirs], [[rock(1, 50)], [rock(1, 50)]]), 'start', key);
    assert.deepEqual(step.gives, (id === 'lapup' ? mine.slice(0, PLACES) : theirs).map((p) => ({ by: helper.u, to: p.u, atk: n, hp: 0 })), 'whoever rests is not in the battle');
  }
});

test('Narlet (freeze): it hurts the first wild one, which misses its first hit, in every form one', () => {
  for (const [steps, form] of forms) {
    const p = pet('narlet', 1, FAR, { steps }), m = foe(7, 500, 'rascoot'), r = split([[p], []], [[m, foe(1, 500, 'rascoot')], []]), n = PETS.narlet.can.freeze * form;
    assert.deepEqual(told(r, 'start', 'freeze')[0], { t: 'start', key: 'freeze', by: p.u, board: 0, who: [m.u], n: 1, hits: [{ by: p.u, to: m.u, n, how: ['freeze'] }] });
    assert.deepEqual([1, 2, 3].map((k) => [clash(r, k).miss, blows(r, k, m)]), [[[m.u], []], [[], [[7]]], [[], [[7]]]]);
    const hot = foe(7, 500, 'magmalade');
    assert.deepEqual(told(split([[p], []], [[hot], []]), 'start', 'freeze')[0].hits, [{ by: p.u, to: hot.u, n: 2 * n, how: ['freeze'], strong: true }], 'it is a hit, and Water is strong against Fire');
  }
});

test('a ruler misses its first hit once, however many things make it miss', () => {
  const lines = [0, 1].map(() => [pet('narlet', 1, FAR, { steps: MAX }), pet('narlet', 1, FAR)]);
  for (const relics of [[[], []], [['rod', 'lighthouse'], ['rod']]]) assert.deepEqual([1, 2, 3].map((k) => clash(both(lines, foe(7, FAR, 'beamouth'), { rules: [], relics }), k).miss.length), [1, 0, 0]);
});

test('Cinderpaw (warm): every hit it deals gives it attack', () => {
  for (const [steps, form] of forms) {
    const p = pet('cinderpaw', 5, FAR, { steps }), r = split([[p], []], [[rock(1, FAR)], []]), n = PETS.cinderpaw.can.warm * form;
    assert.deepEqual([1, 2, 3].map((k) => clash(r, k).hits[0].n), [5, 5 + n, 5 + 2 * n]);
    assert.deepEqual(told(r, 'gain', 'warm')[0].gives, [{ by: p.u, to: p.u, atk: n, hp: 0 }]);
  }
});

test('Tindino (jab) hits a second time, Voltray (arc) also hits the second one', () => {
  for (const [steps, form] of forms) {
    const p = pet('tindino', 7, FAR, { steps });
    assert.deepEqual(blows(split([[p], []], [[rock(1, FAR)], []]), 1, p), [[7], [PETS.tindino.can.jab * form, 'jab']]);
    const ray = pet('voltray', 7, FAR, { steps }), foes = [rock(1, FAR), rock(1, FAR), rock(1, FAR)], r = split([[ray], []], [foes, []]);
    assert.deepEqual(clash(r, 1).hits.filter((h) => h.by === ray.u).map((h) => [h.to, h.n]), [[foes[0].u, 7], [foes[1].u, PETS.voltray.can.arc * form]]);
  }
  const ray = pet('voltray', 7, FAR);
  assert.equal(blows(split([[ray], []], [[rock(1, FAR)], []]), 1, ray).length, 1, 'if there is one');
});

test('Inkpip (ink): each hit takes attack away, but never all of it', () => {
  for (const [steps, form] of forms) {
    const p = pet('inkpip', 1, FAR, { steps }), m = foe(8, FAR, 'rascoot'), r = split([[p], []], [[m], []]), n = PETS.inkpip.can.ink * form;
    assert.deepEqual([1, 2, 3, 4].map((k) => blows(r, k, m)[0][0]), [0, 1, 2, 3].map((k) => Math.max(1, 8 - k * n)));
    assert.deepEqual(told(r, 'gain', 'ink')[0].gives, [{ by: p.u, to: m.u, atk: -n, hp: 0 }]);
  }
});

test('Prismite (prism): strong against everybody, twice, three and four times the damage', () => {
  for (const [steps, form] of forms) for (const id of ['hogsidian', 'kitewake']) {
    const p = pet('prismite', 10, FAR, { steps }), [hit] = clash(split([[p], []], [[foe(1, FAR, id)], []]), 1).hits;
    assert.deepEqual([hit.n, hit.strong], [strong(10, STRONG * form), true]);
  }
});

test('Finlet (scales): every hit on it does less, but never nothing', () => {
  for (const [steps, form] of forms) {
    const p = pet('finlet', 1, 99, { steps }), n = PETS.finlet.can.scales * form, taken = (atk) => { const m = rock(atk, 5); return blows(split([[p], []], [[m], []]), 1, m)[0]; };
    assert.deepEqual([taken(20), taken(1)], [[20 - n, 'scales'], [1, 'scales']]);
  }
});

test('Foalm (mend) and Beatkin (drum): in every clash the partner\'s first gets something, as long as they stand', () => {
  for (const [id, key, at] of [['foalm', 'mend', 1], ['beatkin', 'drum', 0]]) for (const [steps, form] of forms) {
    const n = PETS[id].can[key] * form, helper = pet(id, 1, 60, { steps }), first = plain(1, 900), second = plain(1, 900), r = split([[plain(1, 900), helper], [first, second]], [[rock(1, 12)], [rock(1, 12)]]), gives = told(r, 'help').flatMap((e) => e.gives);
    assert.ok(gives.length > 1 && gives.every((g) => g.by === helper.u && g.to === first.u && g[['atk', 'hp'][at]] === n && g[['atk', 'hp'][1 - at]] === 0));
    assert.deepEqual(told(split([[helper], [first]], [[rock(99, 500)], [rock(1, 9)]]), 'help'), [], 'whoever has fallen helps nobody');
  }
});

test('Twigator (ambush): only its first hit does more', () => {
  for (const [steps, form] of forms) {
    const p = pet('twigator', 5, FAR, { steps }), r = split([[p], []], [[foe(1, FAR, 'kitewake')], []]);
    assert.deepEqual([blows(r, 1, p), blows(r, 2, p)], [[[5 + PETS.twigator.can.ambush * form, 'ambush']], [[5]]]);
  }
});

test('Voidling (feast): beating a wild one makes it stronger until the battle is over', () => {
  for (const [steps, form] of forms) {
    const p = pet('voidling', 50, 900, { steps }), n = PETS.voidling.can.feast * form, r = split([[p], []], [[rock(1, 5), rock(1, 5), rock(1, 5)], []]);
    assert.deepEqual(told(r, 'gain', 'feast').map((e) => e.gives), Array(3).fill([{ by: p.u, to: p.u, atk: n, hp: n }]));
    assert.equal(clash(r, 3).hits[0].n, 50 + 2 * n);
  }
});

test('Nebkit (lives): one, two or three times it stays with 1 health instead of falling', () => {
  for (const [steps, form] of forms) {
    const p = pet('nebkit', 1, 5, { steps }), r = split([[p], []], [[rock(50, 500)], []]);
    assert.equal(told(r, 'stays').length, form);
    assert.deepEqual([r.clashes, r.won], [form + 1, false]);
  }
});

test('Fusling (boom): when it falls, the first wild one on both boards is hurt', () => {
  for (const [steps, form] of forms) {
    const p = pet('fusling', 1, 1, { steps }), n = PETS.fusling.can.boom * form, foes = [[rock(9, 500)], [rock(1, 500), rock(1, 500)]], r = split([[p], [plain(1, 900)]], foes);
    assert.deepEqual(told(r, 'boom')[0], { t: 'boom', by: p.u, hits: foes.map(([m]) => ({ by: p.u, to: m.u, n, how: ['boom'] })) });
  }
  const last = split([[pet('fusling', 1, 1)], []], [[rock(9, 1 + PETS.fusling.can.boom)], []]);
  assert.equal(last.won, true, 'it can take the last one along');
});

test('Sporling (spore): when it falls, a sprout stands up in its place', () => {
  for (const [steps, form] of forms) {
    const p = pet('sporling', 1, 1, { steps }), next = plain(1, 900), n = PETS.sporling.can.spore * form, r = split([[p, next], []], [[rock(9, 500)], []]), [rise] = told(r, 'rise', 'spore');
    assert.deepEqual([rise.by, rise.units, rise.order], [p.u, [{ u: `${p.u}s1`, id: 'sprout', form: 1, type: 'leaf', atk: n, hp: n }], [{ side: 'pets', board: 0, us: [`${p.u}s1`, next.u] }]]);
    assert.equal(clash(r, 2).hits[0].n, strong(n));
  }
});

// ---------------------------------------------------------------- relics

test('Piggy bank: a coin more every morning', () => {
  const s = ready(camp({ line: [plain(90, 90)], relics: ['piggy'] }, { line: [plain(90, 90)] }, { hearts: 3 })), next = take(s, 'honey', 'basket');
  assert.deepEqual(next.teams.map((t) => t.gold), [goldOf(1) + RELICS.piggy, goldOf(1)]);
});

test('Lucky dice: the first roll each day costs nothing', () => {
  const s = ok(camp({ gold: 0, relics: ['dice'] }), 0, { type: 'roll', n: 0 });
  assert.deepEqual([s.teams[0].gold, s.teams[0].relics[0].used], [0, true]);
  no(s, 0, { type: 'roll', n: 1 }, 'and only the first one');
});

test('Welcome mat: the first guest each day grows, from the line or straight from the shop', () => {
  const guests = [pet('finlet', 1, 1), pet('sporling', 1, 1)], n = RELICS.mat;
  let s = camp({ relics: ['mat'] }, { line: guests, pets: ['kilnling'] });
  assert.deepEqual(body(line(ok(s, 1, { type: 'buy', u: shop(s, 1, 'kilnling'), seat: 0, at: 0 }), 0)[0]), [PETS.kilnling.atk + n, PETS.kilnling.hp + n]);
  for (const g of guests) s = ok(s, 1, { type: 'move', u: g.u, seat: 0, at: 0 });
  assert.deepEqual(line(s, 0).map(body), [[1, 1], [1 + n, 1 + n]], 'only the first one');
  const [twin, comes] = [pet('finlet', 5, 5), pet('finlet', 1, 1)];
  s = ok(camp({ line: [twin], relics: ['mat'] }, { line: [comes] }), 1, { type: 'move', u: comes.u, onto: twin.u });
  assert.deepEqual(line(s, 0).map(body), [[6 + n, 6 + n]], 'also if it becomes one with somebody here');
});

test('Cocoon: whoever evolves here grows more. Anvil: with every match here both neighbours do', () => {
  const [a, b, c, d] = [pet('finlet', 5, 5, { steps: STEPS[1] - 1 }), pet('finlet', 1, 1), pet('sporling', 1, 1), pet('foalm', 1, 1)];
  for (const seat of [0, 1]) {
    const sides = (id) => { const x = [{ line: [d, a, b, c] }, {}]; x[seat].relics = [id]; return x; }, after = (id) => line(ok(camp(...sides(id)), 0, { type: 'move', u: b.u, onto: a.u }), 0).map(body), here = seat === 0;
    assert.deepEqual(after('cocoon').slice(1), [[6 + EVOLVE[2] + (here ? RELICS.cocoon : 0), 6 + EVOLVE[2] + (here ? RELICS.cocoon : 0)], [1, 1]]);
    const beside = 1 + (here ? RELICS.anvil : 0);
    assert.deepEqual(after('anvil'), [[beside, beside], [6 + EVOLVE[2], 6 + EVOLVE[2]], [beside, beside]]);
  }
});

test('Pot lid: the first hit here does nothing, and a nutshell waits for the next one', () => {
  const p = plain(1, 900, { nut: 1 }), m = rock(20, 500), r = split([[p], []], [[m], []], { relics: [['lid'], []] });
  assert.deepEqual(Array.from({ length: RELICS.lid + 2 }, (_, i) => blows(r, i + 1, m)[0]), [...Array(RELICS.lid).fill([0, 'lid']), [10, 'nut'], [20]]);
});

test('Long spear: the second pet hits too, half as hard', () => {
  const [a, b, c] = [plain(4, 900), plain(9, 900), plain(50, 900)], r = split([[a, b, c], []], [[rock(1, FAR)], []], { relics: [['spear'], []] });
  assert.deepEqual([a, b, c].map((p) => blows(r, 1, p)), [[[4]], [[Math.floor(9 * RELICS.spear), 'spear']], []]);
});

test('Torch: whoever falls leaves half its attack to the next. Kite: the first hit of the next counts double', () => {
  const [a, b] = [plain(9, 1), plain(2, 900)], left = Math.floor(9 * RELICS.torch), lit = split([[a, b], []], [[rock(5, 500)], []], { relics: [['torch'], []] });
  assert.deepEqual(told(lit, 'relic', 'torch')[0].gives, [{ by: a.u, to: b.u, atk: left, hp: 0 }]);
  assert.equal(clash(lit, 2).hits[0].n, 2 + left);
  const flown = split([[a, b], []], [[rock(5, 500)], []], { relics: [['kite'], []] });
  assert.deepEqual(told(flown, 'relic', 'kite')[0].who, [b.u]);
  assert.deepEqual([2, 3].map((k) => blows(flown, k, b)[0]), [[2 * RELICS.kite, 'kite'], [2]]);
  const seed = pet('sporling', 9, 1), sprouting = split([[seed, b], []], [[rock(5, 500)], []], { relics: [['torch'], []] });
  assert.equal(told(sprouting, 'relic', 'torch')[0].gives[0].to, b.u, 'the next pet, not the sprout in between');
});

test('Megaphone: in battle, help for the partner counts twice', () => {
  for (const [id, key, step] of [['foalm', 'mend', 'help'], ['beatkin', 'drum', 'help'], ['coilbit', 'charge', 'start']]) {
    const lines = [[plain(1, 900), pet(id, 1, 900)], [plain(1, 900)]], sum = (relics) => { const g = told(split(lines, [[rock(1, 50)], [rock(1, 50)]], { relics }), step)[0].gives[0]; return g.atk + g.hp; };
    assert.deepEqual([sum([[], []]), sum([['mega'], []]), sum([[], ['mega']])], [PETS[id].can[key], RELICS.mega * PETS[id].can[key], PETS[id].can[key]]);
  }
});

test('Message in a bottle: the first thing I send each day brings me coins', () => {
  const sends = { coin: () => ({ type: 'coin', morning: 1 }), pet: (s) => ({ type: 'move', u: line(s, 0)[0].u, seat: 1, at: 0 }), food: (s) => ({ type: 'feed', u: shop(s, 0, 'berry'), to: line(s, 1)[0].u }), relic: () => ({ type: 'give', id: 'lid' }) };
  for (const [name, a] of Object.entries(sends)) {
    let s = camp({ line: [pet('finlet')], relics: ['bottle', 'lid'], foods: ['berry'], gold: 5 }, { line: [pet('sporling')], gold: 0 });
    const paid = { coin: 1, food: FOODS.berry.cost }[name] ?? 0;
    s = ok(s, 0, a(s));
    assert.equal(s.teams[0].gold, 5 - paid + RELICS.bottle, name);
    assert.equal(ok(s, 0, name === 'relic' ? { type: 'coin', morning: 1 } : { type: 'give', id: 'lid' }).teams[0].gold, 5 - (name === 'relic' ? 1 : 0) - paid + RELICS.bottle, 'once a day');
  }
});

test('Shell phone: the shop of the partner is open to me, and the first thing there each day is cheap', () => {
  let s = camp({ line: [pet('finlet')], gold: 9 }, { pets: ['sporling', 'kilnling'], foods: ['berry', 'berry'] });
  no(s, 0, { type: 'buy', u: shop(s, 1, 'sporling'), seat: 0, at: 0 }, 'not without it');
  s = camp({ line: [pet('finlet', 1, 1)], relics: ['phone'], gold: 9 }, { pets: ['sporling', 'kilnling'], foods: ['berry', 'berry'], eggs: ['kilnling'] });
  s = ok(s, 0, { type: 'buy', u: shop(s, 1, 'sporling'), seat: 0, at: 0 });
  assert.deepEqual([s.teams[0].gold, s.teams[1].shop.pets[0], line(s, 0)[0].id], [9 - RELICS.phone, null, 'sporling']);
  s = ok(s, 0, { type: 'feed', u: s.teams[1].shop.foods[0].u, to: line(s, 0)[1].u });
  assert.deepEqual([s.teams[0].gold, body(line(s, 0)[1])], [9 - RELICS.phone - FOODS.berry.cost, [2, 2]]);
  no(s, 0, { type: 'buy', u: s.teams[1].shop.eggs[0].u, seat: 0, at: 0 }, 'an egg belongs to whoever has got it');
});

test('Anchor: my first pet hits with its health, as long as that is more. Nobody else does', () => {
  const [a, b, c] = [plain(4, 20), plain(30, 900), plain(1, 50)], m = rock(8, 9000), r = split([[a, b], [c]], [[m], [rock(1, 900)]], { relics: [['anchor'], []] });
  assert.deepEqual([1, 2, 3].map((k) => blows(r, k, a)[0]), [[20, 'anchor'], [12, 'anchor'], [4]], 'what it has now, not what it had');
  assert.deepEqual([blows(r, 4, b)[0], blows(r, 1, c)[0]], [[900, 'anchor'], [1]]);
  const [x, y] = [plain(1, 900), plain(2, 900)], both_ = split([[x, y], []], [[rock(1, FAR)], []], { relics: [['anchor', 'spear'], []] });
  assert.deepEqual([blows(both_, 1, x), blows(both_, 1, y)], [[[900, 'anchor']], [[1, 'spear']]], 'the second one with its spear hits as before');
  const strong_ = split([[pet('finlet', 5, 40)], []], [[foe(1, FAR, 'pyrantula')], []], { relics: [['anchor'], []] });
  assert.equal(clash(strong_, 1).hits[0].n, strong(40), 'the types come on top');
});

test('Rubber duck: the last one standing here hits twice as hard', () => {
  const [a, b] = [plain(5, 1), plain(5, 900)], r = split([[a, b], [plain(1, 900)]], [[rock(5, 500)], [rock(1, 900)]], { relics: [['duck'], []] });
  assert.deepEqual([blows(r, 1, a), blows(r, 2, b)], [[[5]], [[5 * RELICS.duck, 'duck']]]);
});

test('Fishing rod: the last wild one on my side comes to the front and misses its first hit. Lighthouse lamp: on both boards', () => {
  const foes = () => [[rock(5, 50), rock(6, 50)], [rock(7, 50), rock(8, 50)]], lines = [[plain(1, 900)], [plain(1, 900)]];
  for (const [id, boards] of [['rod', [1]], ['lighthouse', [0, 1]]]) {
    const them = foes(), r = split(lines, them, { relics: [[], [id]] }), [step] = told(r, 'start', id);
    assert.deepEqual([step.seat, step.who, step.order], [1, boards.map((b) => them[b][1].u), boards.map((b) => ({ side: 'foes', board: b, us: [them[b][1].u, them[b][0].u] }))]);
    assert.deepEqual(clash(r, 1).miss, step.who);
    assert.deepEqual(clash(r, 2).miss, []);
  }
});

test('Lava lamp: in every clash every wild one here loses health for each Fire pet. Rock drum: in every third clash all of them do', () => {
  const foes = [[rock(1, 500), rock(3, 500)], [rock(2, 500)]], run = (id, fires) => split([[plain(1, 900), ...Array.from({ length: fires }, () => pet('fusling', 1, 900))], [pet('fusling', 1, 900)]], foes, { relics: [[id], []] });
  for (const n of [1, 3]) assert.deepEqual(told(run('lavalamp', n), 'relic', 'lavalamp')[0].hits, foes[0].map((m) => ({ by: 'lavalamp', to: m.u, n: n * RELICS.lavalamp })), 'only those on this board count');
  assert.deepEqual(told(run('lavalamp', 0), 'relic'), [], 'without such a pet nothing happens');
  const r = run('rockdrum', 0), at = r.steps.indexOf(told(r, 'relic', 'rockdrum')[0]);
  assert.equal(r.steps.slice(0, at).filter((e) => e.t === 'clash').length, 3);
  assert.deepEqual(r.steps[at].hits, foes.flat().map((m) => ({ by: 'rockdrum', to: m.u, n: RELICS.rockdrum })));
  const [hero, slow] = [pet('fusling', 900, 900), plain(1, 900)], far = split([[hero], [slow]], [[rock(1, 5)], [rock(1, 5000)]], { relics: [['lavalamp'], []] });
  assert.equal(told(far, 'relic', 'lavalamp')[0].hits[0].to, clash(far, 2).hits[0].to, 'the lamp goes along when its team walks over');
});

test('Storm jar: after every third strong hit of my pets lightning strikes the wild one with the most attack', () => {
  const foes = () => [[rock(1, FAR), rock(9, 900)], [rock(2, 900)]], strikes = (line, relics = [['jar'], []]) => { const r = split([line, [pet('finlet', 1, 900)]], foes(), { relics }); return r.steps.map((e, i) => (e.relic === 'jar' ? [r.steps.slice(0, i).filter((x) => x.t === 'clash').length, e.seat, e.hits.map((h) => [h.to, h.n])] : null)).filter(Boolean); };
  const once = strikes([pet('finlet', 1, 900)]), top = once[0][2][0][0];
  assert.deepEqual(once.slice(0, 2), [[3, 0, [[top, RELICS.jar]]], [6, 0, [[top, RELICS.jar]]]], 'Water is strong against Stone');
  assert.equal(strikes([pet('finlet', 1, 900), pet('finlet', 5, 900)], [['jar', 'spear'], []])[0][0], 2, 'every kind of hit counts');
  assert.deepEqual(strikes([pet('cinderpaw', 1, 900)]), [], 'Fire is not');
  assert.equal(strikes([pet('cinderpaw', 1, 900)], [[], ['jar']])[0][1], 1, 'each team fills its own');
});

test('Obsidian mirror: the first hit here in each battle goes back', () => {
  const p = plain(1, 900), m = rock(20, 500), r = split([[p], []], [[m], []], { relics: [['mirror'], []] });
  assert.deepEqual(clash(r, 1).hits.slice(1), [{ by: m.u, to: p.u, n: 0, how: ['mirror'] }, { by: p.u, to: m.u, n: 20, how: ['mirror'] }]);
  assert.deepEqual(blows(r, 2, m), [[20]]);
});

test('Hot sauce: chili that is eaten here lasts for good', () => {
  for (const seat of [0, 1]) {
    const sides = [{ foods: ['chili'] }, {}];
    sides[seat].line = [pet('finlet', 1, 1)];
    sides[seat].relics = ['sauce'];
    const s = camp(...sides), [p] = line(ok(s, 0, { type: 'feed', u: shop(s, 0, 'chili'), to: line(s, seat)[0].u }), seat);
    assert.deepEqual([p.atk, p.chili], [1 + CHILI, 0]);
  }
});

test('Dragon egg: after some matches on its side it hatches in the night, a pet of the last tier in its last form', () => {
  const big = plain(5000, 5000), crab = pet('snipkin', 1, 1);
  let s = camp({ line: [big, crab], relics: [relic('dragonegg', { n: RELICS.dragonegg - 2 })], foods: ['honey'], gold: 9 }, { line: [plain(5000, 5000), pet('foalm')], pets: ['snipkin', 'foalm'], gold: 9 }, { day: 6 });
  s = ok(s, 1, { type: 'buy', u: shop(s, 1, 'foalm'), onto: line(s, 1)[1].u });
  assert.equal(s.teams[0].relics[0].n, RELICS.dragonegg - 2, 'not those of the partner over there');
  s = ok(s, 1, { type: 'buy', u: shop(s, 1, 'snipkin'), onto: crab.u });
  s = ready(ok(s, 0, { type: 'feed', u: shop(s, 0, 'honey'), to: crab.u }));
  assert.equal(s.teams[0].relics[0].n, RELICS.dragonegg, 'but whatever the partner brings here, and honey');
  s = take(s, 'honey', 'basket');
  const [egg] = s.teams[0].shop.eggs;
  assert.deepEqual([s.teams[0].relics.length, egg.steps, PETS[egg.id].tier, egg.atk], [0, STEPS[2], 3, born(egg.id, 2, STEPS[2]).atk]);
});

test('Wind chime: each pet that I send over grows for good, bought or from my line', () => {
  const n = RELICS.chime, [a, b, c] = [pet('finlet', 5, 5), pet('foalm', 5, 5), pet('sporling', 5, 5)];
  let s = camp({ line: [a, b], relics: ['chime'], pets: ['tindino'], gold: 9 }, { line: [c], relics: ['mat'] });
  s = ok(ok(s, 0, { type: 'move', u: a.u, seat: 1, at: 0 }), 0, { type: 'buy', u: shop(s, 0, 'tindino'), seat: 1, at: 1 });
  assert.deepEqual(line(s, 1).slice(0, 2).map(body), [[5 + n + RELICS.mat, 5 + n + RELICS.mat], [PETS.tindino.atk + n, PETS.tindino.hp + n]]);
  s = ok(ok(s, 0, { type: 'offer', u: b.u, for: c.u }), 1, { type: 'swap', u: c.u, for: b.u });
  assert.deepEqual([body(line(s, 1).at(-1)), body(line(s, 0)[0])], [[5 + n, 5 + n], [5, 5]], 'those that the partner sends get nothing from it');
  no(s, 1, { type: 'move', u: b.u, seat: 0, at: 0 }, 'not back today');
});

test('Cloud pillow: whoever rested here overnight grows for good', () => {
  const five = Array.from({ length: ROOM }, () => plain(900, 900)), s = ready(camp({ line: five, relics: ['pillow'] }, { line: [plain(900, 900)] })), next = take(s, 'honey', 'basket');
  assert.deepEqual(body(line(next, 0)[4]), [900 + RELICS.pillow, 900 + RELICS.pillow]);
  assert.equal(line(next, 0).filter((p) => p.atk >= 900 + RELICS.pillow).length, 1);
});

test('Star chart: one more pet and one more food in my shop', () => {
  const s = camp({ relics: ['chart'], gold: 5 }, { gold: 5 });
  assert.deepEqual([0, 1].map((seat) => ok(s, seat, { type: 'roll', n: 0 }).teams[seat].shop).map((x) => [x.pets.length, x.foods.length]), [[STOCK[0].pets + RELICS.chart, STOCK[0].foods + RELICS.chart], [STOCK[0].pets, STOCK[0].foods]]);
});

test('Whirl shell: every fourth clash the first wild one on my board gets dizzy, and misses its next hit', () => {
  const [m, other] = [rock(5, 900), rock(5, 900)], r = split([[plain(1, 900)], [plain(1, 900)]], [[m], [other]], { relics: [['whirlshell'], []] }), steps = told(r, 'relic', 'whirlshell');
  assert.ok(steps.length > 2 && steps.every((e) => e.seat === 0 && e.who.length === 1 && e.who[0] === m.u));
  for (let k = 1; k < 14; k++) assert.deepEqual(clash(r, k).miss, k > 1 && k % RELICS.whirlshell === 1 ? [m.u] : [], `clash ${k}`);
});

test('Turtle pearl: the first hit on each of my pets does half', () => {
  const [a, b] = [plain(1, 10), plain(1, 10)], m = rock(20, 900), r = split([[a, b], []], [[m], []], { relics: [['pearl'], []] });
  assert.deepEqual(told(r, 'start', 'pearl')[0].who, [a.u, b.u]);
  assert.deepEqual([1, 2].map((k) => blows(r, k, m)[0]), [[10, 'pearl'], [10, 'pearl']]);
  const nutty = plain(1, 100, { nut: 1 }), s = split([[nutty], []], [[m], []], { relics: [['pearl'], []] });
  assert.deepEqual([1, 2].map((k) => blows(s, k, m)[0]), [[5, 'pearl', 'nut'], [20]], 'a nutshell halves it once more');
});

test('Phoenix feather: the first of mine to fall rises again with half its health', () => {
  const [a, b] = [plain(3, 9), plain(1, 5)], r = split([[a, b], []], [[rock(50, 900)], []], { relics: [['feather'], []] }), [rise] = told(r, 'rise', 'feather');
  assert.deepEqual([rise.units.map((x) => [x.u, x.atk, x.hp]), rise.order[0].us], [[[a.u, 3, Math.ceil(9 * RELICS.feather)]], [a.u, b.u]]);
  assert.equal(r.clashes, 3, 'and only the first one');
});

test('Eclipse horn: my strong hits do triple', () => {
  const p = pet('cinderpaw', 10, 900), leaf = foe(1, 900, 'ottangle'), hit = (relics) => clash(split([[p], []], [[leaf], []], { relics }), 1).hits[0].n;
  assert.deepEqual([hit([[], []]), hit([['horn'], []]), hit([[], ['horn']])], [strong(10), 10 * RELICS.horn, strong(10)]);
});

// ---------------------------------------------------------------- the rules of the bosses

test('Lure: the last of each line comes to the front, on both sides', () => {
  const mine = [plain(1, 90), plain(2, 90), plain(3, 90), plain(4, 90), plain(5, 90)], them = [rock(1, 50), rock(2, 50)], r = split([mine, [plain(1, 90)]], [them, [rock(3, 50)]], { rules: ['lure'] }), [step] = told(r, 'rule', 'lure');
  assert.deepEqual(step.order, [{ side: 'pets', board: 0, us: [mine[3], mine[0], mine[1], mine[2]].map((p) => p.u) }, { side: 'foes', board: 0, us: [them[1].u, them[0].u] }], 'whoever rests is not lured');
});

test('Whirlpool: after the first clash and every second one from there the first of each line goes to the back, on both sides', () => {
  const mine = [plain(1, 900), plain(1, 900), plain(1, 900)], them = [rock(1, 900), rock(1, 900)], r = split([mine, []], [them, []], { rules: ['whirl'] });
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((k) => clash(r, k).hits[0]).map((h) => [mine.findIndex((p) => p.u === h.by), them.findIndex((m) => m.u === h.to)]), [[0, 0], [1, 1], [1, 1], [2, 0], [2, 0], [0, 1], [0, 1]]);
});

test('Shells: the first hit on everybody does nothing, whatever kind of hit it is', () => {
  const [a, b] = [pet('tindino', 7, 900), pet('fizzlet', 1, 900)], m = rock(5, 900), n = rock(5, 900), r = split([[a], [b]], [[m], [n]], { rules: ['shell'] });
  assert.deepEqual(told(r, 'rule', 'shell')[0].who, [a.u, b.u, m.u, n.u]);
  assert.deepEqual([blows(r, 1, a), blows(r, 1, m), blows(r, 2, m)], [[[0, 'shell'], [PETS.tindino.can.jab, 'jab']], [[0, 'shell']], [[5]]]);
  assert.deepEqual([told(r, 'start', 'rocket')[0].hits[0].n, blows(r, 1, b)], [0, [[1]]], 'a rocket breaks it');
});

test('Rebirth: the first to fall in each line rises again with half its health, on both sides', () => {
  const [a, b] = [plain(1, 9), plain(1, 9)], [m, n] = [rock(50, 1), rock(50, 1)], r = split([[a, b], []], [[m, n], []], { rules: ['rebirth'] });
  assert.deepEqual(told(r, 'rise', 'rebirth').map((e) => [e.by, e.units[0].hp, e.order[0].us]), [[a.u, 5, [a.u, b.u]], [m.u, 1, [m.u, n.u]]]);
  const seed = pet('fusling', 1, 1), twice = split([[seed], []], [[rock(9, 500)], []], { rules: ['rebirth'] });
  assert.equal(told(twice, 'boom').length, 2, 'whoever does something when it falls does it again');
});

test('Eclipse: strong hits do triple, on both sides', () => {
  const p = pet('cinderpaw', 10, 900), m = foe(9, 900, 'rascoot'), t = pet('beatkin', 10, 900), n = foe(9, 900, 'rascoot'), r = split([[p], [t]], [[m], [n]], { rules: ['eclipse'] });
  assert.deepEqual([blows(r, 1, p), blows(r, 1, n), blows(r, 1, m)], [[[30]], [[27]], [[9]]]);
});

test('Quake: in the first clash and every third one from there everybody on both boards loses health, and nothing holds that back', () => {
  const lines = [[pet('finlet', 1, 900, { nut: 1 }), plain(1, 900)], [plain(1, 900)]], foes = [[rock(1, 900)], [rock(1, 900), rock(1, 900)]], r = split(lines, foes, { rules: ['quake'], relics: [['pearl'], []] }), [step, next] = told(r, 'rule', 'quake');
  assert.deepEqual(step.hits, [...lines.flat(), ...foes.flat()].map((x) => ({ by: 'quake', to: x.u, n: RULES.quake.n })));
  assert.deepEqual([step, next].map((x) => r.steps.slice(0, r.steps.indexOf(x)).filter((e) => e.t === 'clash').length), [1, 1 + RULES.quake.every]);
});

test('Rain: after each clash everybody who waits in line gains health, on both sides', () => {
  const lines = [[plain(1, 900), plain(1, 900), plain(1, 900)], [plain(1, 900)]], foes = [[rock(1, 900), rock(1, 900)], [rock(1, 900)]], [step] = told(split(lines, foes, { rules: ['rain'] }), 'rule', 'rain');
  assert.deepEqual(step.gives, [lines[0][1], lines[0][2], foes[0][1]].map((x) => ({ by: 'rain', to: x.u, atk: 0, hp: RULES.rain.n })));
});

test('Lightning: from the first clash on it strikes whoever has the most attack of all', () => {
  const [a, b] = [plain(7, 900), plain(3, 900)], [m, n] = [rock(5, 900), rock(9, 900)];
  const whom = (lines, foes) => told(split(lines, foes, { rules: ['lightning'] }), 'rule', 'lightning')[0].hits;
  assert.deepEqual(whom([[b, a], []], [[m], []]), [{ by: 'lightning', to: a.u, n: RULES.lightning.n }], 'a pet, also one that waits');
  assert.equal(whom([[b, a], []], [[m], [n]])[0].to, n.u, 'or a wild one');
  assert.equal(whom([[plain(9, 900)], []], [[n], []])[0].to, n.u, 'if both have as much, it is the wild one');
});

test('Night hunt: whoever beats somebody grows, on both sides', () => {
  const [a, b] = [plain(1, 5), plain(20, 900)], [m, n] = [rock(9, 21), rock(1, 5)], r = split([[a, b], []], [[m, n], []], { rules: ['hunt'] }), k = RULES.hunt.n;
  assert.deepEqual(told(r, 'rule', 'hunt').map((e) => e.gives), [[{ by: 'hunt', to: m.u, atk: k, hp: k }], [{ by: 'hunt', to: b.u, atk: k, hp: k }], [{ by: 'hunt', to: b.u, atk: k, hp: k }]]);
});

// ---------------------------------------------------------------- the tricks of the wild ones

test('Anchorus (cap): one hit never takes more than so much from it', () => {
  const p = pet('tindino', 50, 900), m = foe(1, 90, 'anchorus'), { cap } = WILD.anchorus.can, r = split([[p], []], [[m], []]);
  assert.deepEqual(blows(r, 1, p), [[cap, 'cap'], [PETS.tindino.can.jab, 'jab']], 'so two small hits do more than a large one');
});

test('Regalgae (regrow): in each clash it gains health', () => {
  const m = foe(1, 500, 'regalgae'), r = split([[plain(1, 900)], []], [[m], []]);
  assert.deepEqual(told(r, 'trick', 'regrow')[0].gives, [{ by: m.u, to: m.u, atk: 0, hp: WILD.regalgae.can.regrow }]);
});

test('Regattack (pierce): its hits go through to the second in line', () => {
  const [a, b, c] = [plain(1, 900), plain(1, 900), plain(1, 900)], m = foe(9, 500, 'regattack'), r = split([[a, b, c], []], [[m], []]);
  assert.deepEqual(clash(r, 1).hits.filter((h) => h.by === m.u), [{ by: m.u, to: a.u, n: 9 }, { by: m.u, to: b.u, n: 9, how: ['pierce'] }].map((h) => ({ ...h, n: strong(9), strong: true })).map(({ by, to, n, how, strong: s }) => (how ? { by, to, n, how, strong: s } : { by, to, n, strong: s })));
});

test('Magmalade (split): when it falls, two halves stand up', () => {
  const m = foe(9, 21, 'magmalade'), next = rock(1, 5), r = split([[plain(50, 900)], []], [[m, next], []]), [rise] = told(r, 'rise', 'split');
  assert.deepEqual(rise.units, ['a', 'b'].map((x) => ({ u: m.u + x, id: 'magmalade', form: 1, type: 'fire', atk: 5, hp: 11 })));
  assert.deepEqual(rise.order[0].us, [`${m.u}a`, `${m.u}b`, next.u]);
  assert.equal(told(r, 'rise').length, 1, 'the halves do not split again');
});

test('Haetaegis (fireproof): Fire cannot hurt it, unless it has eaten something else', () => {
  const m = foe(1, 500, 'haetaegis'), hit = (p) => clash(split([[p], []], [[m], []]), 1).hits[0];
  assert.deepEqual([hit(pet('cinderpaw', 20, 900)).n, hit(pet('cinderpaw', 20, 900)).how], [0, ['fireproof']]);
  assert.deepEqual([hit(pet('cinderpaw', 20, 900, { as: 'water' })).n, hit(plain(20, 900)).n], [strong(20), 20]);
});

test('Pyrantula (weakest) bites whoever has the least health, Wispanther (last) the last one in line', () => {
  const [a, b, c] = [plain(1, 90), plain(1, 30), plain(1, 60)], whom = (id) => clash(split([[a, b, c], []], [[foe(9, 500, id)], []]), 1).hits.find((h) => h.by.startsWith('w')).to;
  assert.deepEqual([whom('pyrantula'), whom('wispanther')], [b.u, c.u]);
});

test('Stampedo (triple): only its first hit does triple. Voltigris (twice) hits twice', () => {
  const [bison, tiger] = [foe(9, 500, 'stampedo'), foe(9, 500, 'voltigris')], r = split([[plain(1, 900)], [plain(1, 900)]], [[bison], [tiger]]);
  assert.deepEqual([blows(r, 1, bison), blows(r, 2, bison)], [[[27, 'triple']], [[9]]]);
  assert.deepEqual(blows(r, 1, tiger), [[9], [9, 'twice']]);
});

test('Ibexcelsior (back): whoever it hits goes to the back of the line, on both boards', () => {
  const lines = [[plain(1, 900), plain(1, 900), plain(1, 900)], [plain(1, 900), plain(1, 900)]], r = both(lines, foe(9, 900, 'ibexcelsior'), { rules: [] });
  assert.deepEqual([1, 2, 3, 4].map((k) => clash(r, k).hits.filter((h) => h.by.startsWith('p')).map((h) => lines.map((l) => l.findIndex((p) => p.u === h.by)).join())), [['0,-1', '-1,0'], ['1,-1', '-1,1'], ['2,-1', '-1,0'], ['0,-1', '-1,1']]);
});

// ---------------------------------------------------------------- the lands

test('Flotsam: at the sea one thing lies there every morning, for whoever takes it first', () => {
  const seen = new Set();
  for (let i = 0; i < 80; i++) { const s = start(`beach${i}`), { beach } = s; seen.add(PETS[beach.id] ? 'pet' : beach.id); assert.ok(PETS[beach.id] ? kindsOf(s, 0).includes(beach.id) : FOODS[beach.id]); assert.equal(beach.u, 'b1'); }
  assert.ok(seen.has('pet') && seen.size > 4, [...seen].join());
  const s = camp({ line: [pet('finlet', 1, 1)] }, { line: [pet('sporling', 1, 1)] });
  for (const [beach, a] of [[{ u: 'b1', ...goods('kilnling'), }, (u, seat) => ({ type: 'buy', u, seat, at: 0 })], [goods('berry'), (u, seat) => ({ type: 'feed', u, to: line(s, seat)[0].u })]]) {
    const x = { ...s, beach };
    for (const seat of [0, 1]) { const next = ok(x, seat, a(beach.u, seat)); assert.deepEqual([next.beach, next.teams[seat].gold, next.tally[seat].found], [null, 9, [beach.id]]); no(next, 1 - seat, a(beach.u, 1 - seat), 'gone'); }
  }
  assert.equal(GIFTS.sea, 'flotsam');
  const up = ready(camp({ line: [plain(9e3, 9e3)] }, { line: [plain(9e3, 9e3)] }, { day: 3 }));
  assert.equal([0, 1].reduce((x, seat) => ok(x, seat, { type: 'pick', id: x.offer[seat] }), up).beach, null, 'only at the sea');
});

test('Forge: at the volcano the first match of each player every day gives more', () => {
  const twins = (n) => Array.from({ length: n }, (_, i) => pet('finlet', 5 - i, 5 - i));
  let s = camp({ line: twins(3) }, { line: twins(2) }, { day: 4 });
  const [a, b, c] = line(s, 0);
  s = ok(s, 0, { type: 'move', u: b.u, onto: a.u });
  assert.deepEqual([line(s, 0)[0].steps, ...body(line(s, 0)[0]), s.teams[0].gifted, did(s).at(-1)], [1, 6 + FORGE, 6 + FORGE, true, { by: 'forge', to: a.u, atk: FORGE, hp: FORGE }]);
  s = ok(s, 0, { type: 'move', u: c.u, onto: a.u });
  assert.deepEqual([line(s, 0)[0].steps, ...body(line(s, 0)[0])], [2, 7 + FORGE + EVOLVE[2], 7 + FORGE + EVOLVE[2]], 'the second one is a normal match');
  assert.deepEqual(body(line(ok(s, 1, { type: 'move', u: line(s, 1)[1].u, onto: line(s, 1)[0].u }), 1)[0]), [6 + FORGE, 6 + FORGE], 'the partner has a forge, too');
  assert.equal(ready(s).teams[0].gifted, false, 'and again tomorrow');
  const sea = camp({ line: twins(2) }, {}, { day: 1 });
  assert.deepEqual(body(line(ok(sea, 0, { type: 'move', u: line(sea, 0)[1].u, onto: line(sea, 0)[0].u }), 0)[0]), [6, 6]);
});

test('Tailwind: in the sky the first guest of each player every day grows for good', () => {
  const [p, q, x] = [pet('finlet', 1, 1), pet('finlet', 1, 1), pet('finlet', 1, 1)], s = ok(camp({ line: [p, q] }, { line: [x] }, { day: 6 }), 0, { type: 'move', u: p.u, seat: 1, at: 0 });
  assert.deepEqual([body(line(s, 1)[0]), did(s)], [[1 + TAILWIND, 1 + TAILWIND], [{ by: 'tailwind', to: p.u, atk: TAILWIND, hp: TAILWIND }]]);
  assert.deepEqual(body(line(ok(s, 0, { type: 'move', u: q.u, seat: 1, at: 0 }), 1)[0]), [1, 1], 'the second guest gets nothing');
  assert.deepEqual(body(line(ok(s, 1, { type: 'move', u: x.u, seat: 0, at: 0 }), 0)[0]), [1 + TAILWIND, 1 + TAILWIND], 'the first one on the other side does');
  assert.deepEqual(body(line(ok(camp({ line: [p] }, {}, { day: 5 }), 0, { type: 'move', u: p.u, seat: 1, at: 0 }), 1)[0]), [1, 1]);
});

// ---------------------------------------------------------------- types

test('strong means double damage, in both directions, and isStrong says the same as the battle', () => {
  for (const id of IDS) for (const other of WILD_IDS.filter((x) => WILD[x].kind === 'small')) for (const as of [null, 'leaf', 'water', 'stone']) {
    const p = pet(id, 10, FAR, { as }), m = foe(10, FAR, other), r = split([[p], []], [[m], []]), hit = (x) => !!r.steps.flatMap((e) => (e.t === 'clash' ? e.hits : [])).find((h) => h.by === x.u).strong;
    assert.deepEqual([hit(p), hit(m)], [isStrong(p, m), isStrong(m, p)], `${id} ${as} and ${other}`);
    assert.equal(isStrong(m, p), BEATS[WILD[other].type].includes(PETS[id].type), 'what it has eaten does not make it weaker');
  }
});

// ---------------------------------------------------------------- the battle

test('the two in front hit each other at the same time, and both can fall at once', () => {
  const [a, b] = [plain(3, 4), plain(1, 9)], [x, y] = [rock(4, 3), rock(1, 1)], r = split([[a, b], []], [[x, y], []]);
  assert.deepEqual(clash(r, 1).hits, [{ by: a.u, to: x.u, n: 3 }, { by: x.u, to: a.u, n: 4 }]);
  assert.deepEqual([told(r, 'fall')[0].who, told(r, 'fall')[0].by], [[a.u, x.u], [x.u, a.u]]);
  assert.deepEqual(clash(r, 2).hits.map((h) => [h.by, h.to]), [[b.u, y.u], [y.u, b.u]]);
  assert.equal(r.won, true);
  assert.equal(split([[plain(5, 1)], []], [[rock(5, 1)], []]).won, true, 'if nobody is left, the pets have won');
});

test('the order within a clash: hits, what they bring, falls and what comes of them, places, the ruler, relics, help, walks', () => {
  const mine = [pet('cinderpaw', 5, 1), pet('fusling', 5, 1), pet('sporling', 5, 1), plain(5, 90)], theirs = [plain(5, 900), pet('foalm', 1, 900)];
  const kind = (e) => e.key ?? e.relic ?? e.rule ?? e.why ?? e.t, first = (...rules) => {
    const r = split([mine, theirs], [[foe(9, 60, 'regalgae')], [rock(1, 6)]], { rules, relics: [['torch', 'kite', 'lavalamp', 'jar', 'feather'], []] });
    return r.steps.slice(r.steps.indexOf(clash(r, 1)), r.steps.indexOf(clash(r, 2))).map(kind);
  };
  assert.deepEqual(first('whirl', 'rain', 'hunt', 'lightning'), ['clash', 'fall', 'hunt', 'feather', 'torch', 'kite', 'whirl', 'rain', 'lightning', 'lavalamp', 'help', 'regrow']);
  const all = first('whirl', 'quake', 'rain', 'hunt', 'lightning'); // now more of them fall
  const order = ['clash', 'warm', 'ink', 'stays', 'fall', 'feast', 'hunt', 'boom', 'spore', 'feather', 'torch', 'kite', 'back', 'whirl', 'quake', 'rain', 'lightning', 'lavalamp', 'jar', 'rockdrum', 'whirlshell', 'help', 'regrow', 'walk'];
  assert.ok(all.length > 12 && all.every((k) => order.includes(k)), all.join(' '));
  for (const [before, then] of [['clash', 'fall'], ['fall', 'torch'], ['torch', 'kite'], ['whirl', 'quake'], ['quake', 'rain'], ['rain', 'lightning'], ['lightning', 'help']]) assert.ok(all.includes(before) && all.indexOf(before) < all.indexOf(then), `${before} before ${then}: ${all.join(' ')}`);
});

test('wild ones on a board that nobody holds walk over and queue up, and pets that have beaten their line go to the front of the other', () => {
  const [tank, fallen] = [plain(5, 900), plain(1, 1)], [x, y, z] = [rock(9, 50), rock(9, 50), rock(1, 50)], r = split([[fallen], [tank]], [[x, y], [z]]);
  assert.deepEqual(told(r, 'walk')[0], { t: 'walk', side: 'foes', who: [x.u, y.u], to: 1, order: [{ side: 'foes', board: 1, us: [z.u, x.u, y.u] }] });
  assert.equal(split([[], [tank]], [[x], [z]]).steps[0].t, 'walk', 'at once, if nobody is there');
  const [hero, slow] = [plain(90, 90), plain(1, 900)], help = split([[hero], [slow]], [[rock(1, 5)], [rock(1, 500)]]);
  assert.deepEqual(told(help, 'walk')[0].order, [{ side: 'pets', board: 1, us: [hero.u, slow.u] }]);
  assert.equal(clash(help, 2).hits[0].by, hero.u);
});

test('one big creature stands on both boards: both first pets hit it, and it hits both', () => {
  const [a, b] = [plain(5, 900), plain(7, 900)], m = foe(10, 900, 'anchorus'), r = both([[a], [b]], { ...m, id: 'pyrantula' }, { rules: [] });
  assert.deepEqual(clash(r, 1).hits.map((h) => [h.by, h.to, h.n]), [[a.u, m.u, 5], [m.u, a.u, 10], [b.u, m.u, 7], [m.u, b.u, 10]]);
  assert.equal(told(r, 'walk').length, 0, 'nobody walks');
  assert.equal(both([[plain(90, 900)], []], { ...m, id: 'pyrantula' }, { rules: [] }).won, true, 'also if only one of us is there');
});

test('no pets at all loses, and even two walls of stone come to an end', () => {
  assert.equal(split([[], []], [[rock(1, 1)], []]).won, false);
  const r = split([[plain(1, 9000)], [plain(1, 9000)]], [[rock(1, 90000)], [rock(1, 90000)]]);
  assert.deepEqual([r.won, r.clashes < 81], [false, true]);
  assert.ok(told(r, 'gain', 'fury').length > 5, 'the wild ones lose patience');
  // Numbers that no honest state has: nobody can hurt anybody, and the healer gives more than that
  const cook = pet('foalm', 0, 9999, { steps: MAX }), idle = split([[pet('finlet', 0, 9999), cook], [pet('finlet', 0, 9999), cook]], [[rock(0, 9999)], [rock(0, 9999)]], { relics: [['mega', 'lid'], ['mega']] });
  assert.ok(idle.clashes < 81, `${idle.clashes} clashes`);
});

// ---------------------------------------------------------------- half-time

const bossFight = (id, lines, hp = 100, more = {}) => camp({ line: lines[0], ...more }, { line: lines[1] }, { day: REGIONS.indexOf(WILD[id].region) * 3 + 2, ...more.state });
/** A camp right before this boss, with these numbers. */
function atBoss(id, lines, atk, hp, relics = [[], []]) {
  const floor = REGIONS.indexOf(WILD[id].region), s = structuredClone(bossFight(id, lines));
  s.teams.forEach((t, i) => { t.relics = relics[i].map((x) => relic(x)); });
  s.route[floor] = { ...s.route[floor], boss: id, rules: [WILD[id].rule], fights: [...s.route[floor].fights.slice(0, 2), id] };
  s.foes = { together: true, boards: [0, 1].map(() => [{ u: `w${s.day}.0.0`, id, atk, hp }]) };
  return s;
}
const wall = (n = 2) => Array.from({ length: n }, () => plain(10, 100));

test('a boss that is down to half of its health stops the battle: whoever stands can be moved, sent and fed', () => {
  const lines = [wall(3), wall(2)], before = atBoss('rockabilla', lines, 7, 200);
  let s = ready(before);
  assert.deepEqual([s.phase, s.battle.won, s.day, s.hearts], ['half', null, 5, 3]);
  const first = fight(s.battle);
  assert.ok(first.half && first.steps.at(-1).t === 'half' && first.foes[0].hp <= 100 && first.foes[0].hp > 0);
  assert.deepEqual(s.half.lines.map((l) => l.map((p) => [p.u, p.atk, p.hp])), first.pets.map((l) => l.map((p) => [p.u, p.atk, p.hp])), 'with the health they have left');
  assert.deepEqual([s.half.foes.boards[0][0].hp, s.half.foes.boards[0][0].full], [first.foes[0].hp, 200]);
  for (const two of s.half.snacks) assert.ok(two.length === 2 && two[0].id !== two[1].id && two.every((x) => SNACKS.includes(x.id)));
  for (const a of [{ type: 'roll', n: 0 }, { type: 'coin', morning: s.morning }, { type: 'sell', u: line(s, 0)[0].u }, { type: 'ready', on: true, morning: s.morning }]) no(s, 0, a, 'the camp is closed');
  const [a, b] = s.half.lines[0], [c] = s.half.lines[1];
  for (const x of [{ seat: 0, at: 0 }, { seat: 0, at: 3 }, { seat: 1, at: 3 }, { seat: 2, at: 0 }, {}]) no(s, 0, { type: 'move', u: a.u, ...x });
  no(s, 0, { type: 'move', u: c.u, seat: 0, at: 0 }, 'only my own go anywhere');
  s = ok(s, 0, { type: 'move', u: a.u, seat: 0, at: 1 });
  s = ok(s, 0, { type: 'move', u: b.u, seat: 1, at: 0 });
  assert.deepEqual([s.half.lines[1][0].u, s.half.lines[1][0].sent], [b.u, true]);
  no(s, 1, { type: 'move', u: b.u, seat: 0, at: 0 }, 'over once each');
  const [snack] = s.half.snacks[0], was = s.half.lines[1][1];
  no(s, 1, { type: 'feed', u: snack.u, to: a.u }, 'not mine');
  s = ok(s, 1, { type: 'ready', on: true, morning: s.morning, half: true });
  s = ok(s, 0, { type: 'feed', u: snack.u, to: was.u });
  assert.equal(s.teams[1].ready, false, 'something has changed');
  assert.deepEqual([s.half.snacks[0], s.half.fed[0]], [[], { id: snack.id, to: was.u }], 'one of the two');
  const is = s.half.lines[1][1];
  assert.deepEqual([is.atk - was.atk, is.hp - was.hp, is.nut - was.nut], { apple: [0, APPLE[1], 0], chili: [CHILI, 0, 0], nut: [0, 0, 1] }[snack.id]);
  const order = s.half.lines.map((l) => l.map((p) => p.u)), stood = s.half.lines.flat();
  s = ready(s, true);
  assert.notEqual(s.phase, 'half');
  assert.deepEqual(s.battle.half, { lines: order, fed: [{ id: snack.id, to: was.u }, null] });
  const whole = fight(s.battle), again = whole.steps[whole.mid];
  assert.deepEqual([again.t, again.order.map((o) => o.us), again.fed], ['again', order, [{ id: snack.id, to: was.u }]]);
  assert.deepEqual(whole.steps.slice(0, whole.mid), first.steps, 'the first half is what it was');
  assert.equal(clash(whole, first.clashes + 1).hits[0].by, order[0][0]);
  assert.ok(stood.length > 0 && s.battle.won === whole.won);
  assert.deepEqual(s.teams.map((t) => t.line.map((p) => p.u)), lines.map((l) => l.map((p) => p.u)), 'after the battle everybody is back home');
  assert.ok(line(s, 0).every((p) => p.hp >= 100), 'and well again');
});

test('in the second half the rule of the boss is twice as strong', () => {
  const lines = [wall(3), wall(3)], half = { lines: lines.map((l) => l.map((p) => p.u)), fed: [null, null] };
  const later = (id, atk = 7, hp = 200) => { const r = both(lines, foe(atk, hp, id), { half }); return { r, steps: r.steps.slice(r.mid), rule: r.steps[r.mid + 1] }; };
  assert.deepEqual(later('beamouth').rule.order.map((o) => o.us.length), [3, 3], 'lured again');
  const { r: whirl } = later('nautilstrom', 1);
  assert.ok(told(whirl, 'rule', 'whirl').length > whirl.clashes / 2);
  assert.equal(later('tortoracle').rule.who.length, 7, 'new shells for everybody');
  const phoenix = later('ashcendant');
  assert.deepEqual([phoenix.rule.units[0].hp, phoenix.rule.rule], [100, 'rebirth'], 'it rises with half its health');
  const { rule } = later('obscuram');
  assert.equal(rule.units[0].type, 'fire');
  const sizes = (id, key) => { const { r } = later(id, 1, 300); return [...new Set(told(r, 'rule', WILD[id].rule).filter((e) => e[key]).map((e) => e[key][0][key === 'hits' ? 'n' : 'hp']))]; };
  assert.deepEqual(sizes('rockabilla', 'hits'), [RULES.quake.n, RULES.quake.half.n]);
  assert.deepEqual(sizes('rocumulus', 'gives'), [RULES.rain.n, RULES.rain.half.n]);
  for (const id of ['rocumulus', 'thunderhart', 'moonarch']) assert.equal(later(id).rule.units[0].hp, 200, 'the last ones have all their health again');
  const { steps } = later('thunderhart', 1, 300);
  assert.equal(steps.filter((e) => e.rule === 'lightning' && e.hits).length, steps.filter((e) => e.t === 'clash').length - 1, 'after every clash but the last one');
});

test('a boss that falls from above half in one go gives no half-time', () => {
  const s = ready(atBoss('beamouth', [[plain(900, 900)], [plain(900, 900)]], 5, 200));
  assert.deepEqual([s.phase, s.battle.won, told(fight(s.battle), 'half').length], ['spoils', true, 0]);
  const phoenix = both([[plain(900, 900)], []], foe(5, 200, 'ashcendant'));
  assert.deepEqual([phoenix.won, phoenix.clashes], [true, 1], 'not even the phoenix rises from that');
});

test('whatever is said at half-time, nobody gets lost and nobody doubles', () => {
  const lines = [wall(3), wall(2)], all = lines.flat().map((p) => p.u);
  for (const half of [{ lines: [[], []], fed: [null, null] }, { lines: [all, all], fed: [{ id: 'apple', to: 'nobody' }, null] }, { lines: [['x1', all[4], all[4]], []], fed: [null, { id: 'nut', to: all[0] }] }]) {
    const r = both(lines, foe(7, 200, 'rockabilla'), { half }), us = r.steps[r.mid].order.flatMap((o) => o.us);
    assert.deepEqual(us.toSorted(), all.toSorted());
  }
});

// ---------------------------------------------------------------- what comes after a fight

/** Two of the things that may lie there after an easy fight, whether they lie there today or not. */
function take(s, ...ids) { return ids.reduce((x, id, seat) => ok(x, seat, { type: 'pick', id }), { ...s, offer: [...new Set([...ids, ...s.offer])].slice(0, OFFER) }); }
const strongTeams = (more = {}) => camp({ line: [plain(9e3, 9e3)] }, { line: [plain(9e3, 9e3)] }, more), weakTeams = (more = {}) => camp({ line: [plain(1, 1)] }, { line: [plain(1, 1)] }, more);

test('after an easy fight lie four of six things, not always the same', () => {
  const drawn = Array.from({ length: 80 }, (_, n) => ready(strongTeams({ day: 3 * (n % 3), seed: `gifts${n}` })).offer);
  for (const offer of drawn) assert.ok(offer.length === OFFER && new Set(offer).size === OFFER && offer.every((id) => SPOILS.includes(id)));
  assert.ok(new Set(drawn.map(String)).size > 12 && SPOILS.every((id) => drawn.filter((offer) => offer.includes(id)).length > 30));
});

test('coins, an egg, a basket, a honey, a soup or berries: each takes one', () => {
  for (const day of [0, 3, 6]) {
    let s = ready(strongTeams({ day }));
    assert.deepEqual([s.phase, s.day, s.morning, s.offer, s.battle.won, s.battle.day], ['spoils', day + 1, 1, s.offer, true, day]);
    s = { ...s, offer: SPOILS };
    const { finds } = s;
    assert.equal(PETS[finds.egg.id].tier, Math.min(3, floorOf(day) + 2));
    assert.ok(finds.basket.length === 2 && finds.basket.every((x) => larder(floorOf(day)).includes(x.id)));
    for (const [mine, theirs] of [['coins', 'egg'], ['basket', 'honey'], ['berry', 'soup']]) {
      let x = ok(s, 0, { type: 'pick', id: mine });
      no(x, 1, { type: 'pick', id: mine }, 'nobody can take what the other one has');
      x = ok(x, 1, { type: 'pick', id: theirs });
      assert.deepEqual([x.phase, x.morning, x.finds], ['camp', 2, null]);
      if (mine === 'coins') assert.deepEqual([x.teams[0].gold, x.teams[1].gold, x.teams[1].shop.eggs], [goldOf(1) + PURSE, goldOf(1), [finds.egg]]);
      else assert.deepEqual([x.teams[0].shop.treats, x.teams[1].shop.treats], [finds[mine], [finds[theirs]]]);
      if (mine === 'berry') assert.deepEqual([finds.berry.map((y) => y.id), finds.soup.id], [['berry', 'berry', 'berry'], 'soup']);
      if (theirs === 'honey') { const fed = ok(x, 1, { type: 'feed', u: finds.honey.u, to: line(x, 1)[0].u }); assert.deepEqual([fed.teams[1].gold, fed.teams[1].shop.treats.length], [goldOf(1), 0]); }
    }
    s = ok(ok(s, 0, { type: 'pick', id: 'coins' }), 0, { type: 'pick', id: 'egg' });
    assert.equal(s.picks[0], 'egg', 'until both have one, everybody can change their mind');
  }
});

test('the relics of a run come from one pile: nothing comes twice, and nothing slow before the last fight', () => {
  const firsts = new Set();
  for (let n = 0; n < 60; n++) {
    // Both always take the first two, and win everything
    let s = setup({ seed: `pile${n}`, options: { level: 1 } });
    const seen = [], both_ = (action) => { s = [0, 1].reduce((x, seat) => ok(x, seat, action(x, seat)), s); };
    while (s.phase !== 'over') {
      if (s.offer.length) { if (RELIC_IDS.includes(s.offer[0])) seen.push(s.offer); both_((x, seat) => ({ type: 'pick', id: x.offer[seat] })); continue; }
      const half = s.phase === 'half';
      if (!half) s = { ...s, teams: s.teams.map((t) => ({ ...t, line: [plain(9e3, 9e3)] })) };
      both_((x) => ({ type: 'ready', on: true, morning: x.morning, half }));
    }
    assert.deepEqual([seen.length, new Set(seen.flat()).size, seen.flat().length], [6, 23, 24], 'one of the first four comes back, because the pile is one short');
    assert.ok(seen[0].every((id) => SIMPLE.includes(id)) && !seen[5].some((id) => SLOW.includes(id)));
    firsts.add(seen[1].toSorted().join());
  }
  assert.ok(firsts.size > 50, 'no two runs are alike');
  const most = camp({ line: [plain(9e3, 9e3)], relics: FINDS.slice(0, 12) }, { line: [plain(9e3, 9e3)], relics: FINDS.slice(12) }, { day: 7 });
  assert.deepEqual(ready(most).offer, [], 'nobody is offered what they have, whatever a state from outside says');
});

test('the trophy of a boss goes to whoever landed the last blow, and can go over the next morning', () => {
  for (const day of [2, 5]) for (const seat of [0, 1]) for (const mine of [{}, { u: `s${seat}` }]) { // the starters are called s0 and s1
    const lines = [plain(9e3, 9e3, mine), plain(0, 9e3)], s = ready(camp({ line: [lines[seat]] }, { line: [lines[1 - seat]] }, { day })), { trophy } = WILD[s.route[floorOf(day)].boss];
    assert.deepEqual(s.battle.trophy, { id: trophy, seat, blow: true });
    assert.deepEqual(s.teams.map((x) => x.relics), [0, 1].map((i) => (i === seat ? [relic(trophy)] : [])));
    assert.ok(!s.offer.includes(trophy));
    const next = [0, 1].reduce((x, i) => ok(x, i, { type: 'pick', id: x.offer[i] }), s);
    assert.ok(ok(next, seat, { type: 'give', id: trophy }).teams[1 - seat].relics.some((r) => r.id === trophy));
  }
  for (const day of [0, 1, 3, 4, 6, 7, 8]) assert.equal(ready(strongTeams({ day })).battle.trophy, null, 'no boss, or the run is over');
  assert.equal(ready(weakTeams({ day: 2 })).battle.trophy, null, 'lost');
  const from = (mine, theirs, hp) => {
    const s = camp(mine, theirs, { day: 2 }), boss = { u: 'w2.0.0', id: 'beamouth', atk: 1, hp }, first = (s.route[0] = { ...s.route[0], boss: 'beamouth', rules: ['lure'], fights: [...s.route[0].fights.slice(0, 2), 'beamouth'] }, s.foes = { together: true, boards: [[boss], [{ ...boss }]] }, ready(s));
    return (first.phase === 'half' ? ready(first, true) : first).battle.trophy;
  };
  for (const u of ['s0', 'p1.0.0.0']) assert.deepEqual(from({ line: [pet('sporling', 0, 1, { u, steps: MAX })] }, { line: [plain(0, 9e3)] }, 4), { id: 'lighthouse', seat: 0, blow: true }, 'what a sprout does, its parent has done');
  // A lamp helps, and sometimes it does the last bit: then the trophy goes to whoever has done more. Nobody hits the boss but the pet of the second player
  const ends = Array.from({ length: RELICS.lavalamp + 1 }, (_, i) => from({ line: [pet('fusling', 0, 9e3)], relics: ['lavalamp'] }, { line: [plain(1, 9e3)] }, 9 + i));
  assert.ok(ends.every((x) => x.id === 'lighthouse' && x.seat === 1), JSON.stringify(ends));
  assert.deepEqual([...new Set(ends.map((x) => x.blow))].sort(), [false, true]);
});

test('star of the fight: the pet of each player that did the most damage grows for good', () => {
  for (const day of [0, 3, 6]) {
    const [a, b, c] = [plain(9000, 9000), plain(1, 9000), plain(9000, 9000)], s = ready(camp({ line: [a, b] }, { line: [c] }, { day })), n = STAR[floorOf(day)];
    assert.deepEqual([s.battle.stars, s.battle.star], [[a.u, c.u], n]);
    assert.deepEqual(s.teams.map((t) => t.line.map((p) => p.atk)), [[9000 + n, 1], [9000 + n]]);
  }
  const s = ready(weakTeams());
  assert.deepEqual([s.battle.stars, line(s, 0)[0].atk], [[null, null], 1], 'not after a lost one');
});

test('a lost fight costs a heart and comes again, with new shops and the same wild ones', () => {
  const before = weakTeams({ day: 1 }), s = ready(before);
  assert.deepEqual([s.phase, s.day, s.morning, s.hearts, s.battle.won, s.battle.hearts], ['camp', 1, 2, 2, false, 2]);
  assert.deepEqual(s.foes, before.foes);
  assert.equal(line(s, 0).length, 1, 'whoever fell is back in the morning');
  assert.notDeepEqual(s.teams[0].shop.pets.map((x) => x.u), before.teams[0].shop.pets.map((x) => x.u));
});

test('without a heart the run is over, and after the last boss it is won', () => {
  const s = ready(weakTeams({ hearts: 1 }));
  assert.deepEqual([s.phase, s.won, s.hearts, isOver(s)], ['over', false, 0, true]);
  for (const a of [{ type: 'ready', on: true, morning: s.morning }, { type: 'coin', morning: s.morning }, { type: 'pick', id: 'lid' }]) no(s, 0, a);
  const end = ready(strongTeams({ day: DAYS - 1 }));
  assert.deepEqual([end.phase, end.won, end.day, end.battle.won], ['over', true, DAYS - 1, true]);
});

test('the fight begins when both are ready, and a click for the day before does not count', () => {
  let s = strongTeams();
  for (const a of [{ on: true, morning: 0 }, { on: true, morning: 2 }, { on: 1, morning: 1 }, { on: false, morning: 1 }, { on: true, morning: 1, half: true }, {}]) no(s, 0, { type: 'ready', ...a });
  s = ok(s, 0, { type: 'ready', on: true, morning: 1 });
  assert.deepEqual([s.phase, s.battle], ['camp', null]);
  no(s, 0, { type: 'ready', on: true, morning: 1 });
  assert.equal(ok(s, 0, { type: 'ready', on: false, morning: 1 }).teams[0].ready, false);
  assert.equal(ok(s, 1, { type: 'ready', on: true, morning: 1 }).phase, 'spoils');
});

test('the tally adds up what both have done', () => {
  const [a, b] = [plain(9000, 9000), plain(9000, 9000)], s = ready(camp({ line: [a] }, { line: [b] })), foes = s.battle.foes.boards.flat();
  const hits = foes.map((m) => (isStrong(a, m) ? strong(9000) : 9000));
  assert.equal(s.tally[0].damage + s.tally[1].damage, hits.reduce((x, n) => x + n));
  assert.equal(s.tally[0].beaten + s.tally[1].beaten, foes.length);
  assert.deepEqual([Math.max(...s.tally.map((x) => x.best.n)), s.tally[0].best.id, s.tally[0].best.u, s.tally[0].fallen], [Math.max(...hits), 'kilnling', undefined, 0]);
  assert.ok(s.tally.every((x) => WILD[x.best.to]));
  assert.equal(s.tally[0].strong + s.tally[1].strong, foes.filter((m) => isStrong(a, m)).length);
});

test('for the awards: how often each kind fell, and the closest fight that was won with one single pet left', () => {
  const fight = (hp, more) => ready(camp({ line: [pet('finlet', 1, 1), pet('finlet', 1, 1), pet('sporling', 1, 1)] }, { line: [plain(200, hp)] }, { foes: { together: false, boards: [[foe(5, 900, 'hogsidian')], [foe(5, 900, 'hogsidian')]] }, ...more }));
  const s = fight(900), [mine, theirs] = s.tally, { last } = theirs;
  assert.deepEqual([mine.downs, mine.fallen, mine.last, theirs.downs], [{ finlet: 2, sporling: 1 }, 4, null, {}], 'a sprout is not a Sporling');
  assert.deepEqual([last.id, last.steps, last.hp > 0 && last.hp < 900], ['kilnling', 0, true]);
  assert.equal(fight(9000, { tally: s.tally }).tally[1].last.hp, last.hp, 'the closest one stays');
  assert.ok(fight(300, { tally: s.tally }).tally[1].last.hp < last.hp, 'until there is a closer one');
});

// ---------------------------------------------------------------- sending

test('a pet can go over once a day, and the next morning it may go back', () => {
  const [a, b] = [plain(900, 900), pet('sporling', 900, 900)];
  let s = ok(camp({ line: [a] }, { line: [b] }), 0, { type: 'move', u: a.u, seat: 1, at: 0 });
  assert.deepEqual([line(s, 0).length, line(s, 1).map((p) => [p.u, p.sent])], [0, [[a.u, true], [b.u, false]]]);
  no(s, 0, { type: 'move', u: a.u, seat: 0, at: 0 }, 'it is not mine any more');
  no(s, 1, { type: 'move', u: a.u, seat: 0, at: 0 }, 'and today it stays there');
  assert.equal(line(ok(s, 1, { type: 'move', u: a.u, seat: 1, at: 1 }), 1)[1].u, a.u, 'but it may stand somewhere else');
  s = [0, 1].reduce((x, seat) => ok(x, seat, { type: 'pick', id: x.offer[seat] }), ready(s));
  assert.equal(line(ok(s, 1, { type: 'move', u: a.u, seat: 0, at: 0 }), 0)[0].u, a.u);
});

test('a match can be made across the wall, in both directions', () => {
  const [a, b] = [pet('finlet', 5, 5, { steps: 1 }), pet('finlet', 3, 8)], s = camp({ line: [a] }, { line: [b] }), over = ok(s, 0, { type: 'move', u: a.u, onto: b.u });
  assert.deepEqual([line(over, 0).length, line(over, 1)[0].u, line(over, 1)[0].steps, ...body(line(over, 1)[0])], [0, b.u, 2, 6 + EVOLVE[2], 9 + EVOLVE[2]]);
  no(s, 0, { type: 'move', u: b.u, onto: a.u }, 'only my own go anywhere');
});

test('everything can go over, as much as I like: each pet and each relic once a day', () => {
  let s = camp({ gold: 9, line: [pet('finlet'), pet('sporling')], pets: ['tindino'], foods: ['berry', 'chili'], relics: ['lid', 'torch'] }, { line: [pet('rosebuddy')] });
  const { u } = line(s, 1)[0], pets = line(s, 0);
  for (const a of [{ type: 'move', u: pets[0].u, seat: 1, at: 0 }, { type: 'move', u: pets[1].u, seat: 1, at: 0 }, { type: 'buy', u: shop(s, 0, 'tindino'), seat: 1, at: 0 }, { type: 'feed', u: shop(s, 0, 'berry'), to: u }, { type: 'feed', u: shop(s, 0, 'chili'), to: u }]) s = ok(s, 0, a);
  for (let i = 0; i < 2; i++) s = ok(s, 0, { type: 'coin', morning: s.morning });
  for (const id of ['lid', 'torch']) { s = ok(s, 0, { type: 'give', id }); no(s, 1, { type: 'give', id }, 'not back today'); }
  for (const p of pets) no(s, 1, { type: 'move', u: p.u, seat: 0, at: 0 }, 'not back today');
  assert.deepEqual([s.tally[0].gifts, line(s, 1).length], [{ pet: 3, coin: 2, food: 2, relic: 2 }, 4]);
});

test('offer and swap: mine for one of yours, also when both sides are full', () => {
  const kinds = ['finlet', 'sporling', 'kilnling', 'cinderpaw', 'snaplet'], [a, b] = [0, 1].map(() => kinds.map((id, i) => pet(id, 5, 5 + i))), [mine, theirs] = [a[1], b[3]], names = (s) => s.teams.map((x) => x.line.map((p) => p.u));
  const s = camp({ line: a, relics: ['bottle'], gold: 3 }, { line: b, relics: ['mat'], gold: 3 }), offer = { type: 'offer', u: mine.u, for: theirs.u }, asked = ok(s, 0, offer);
  no(s, 0, { type: 'move', u: mine.u, seat: 1, at: 0 }, 'both are full');
  assert.deepEqual([asked.teams.map((x) => x.offer), names(asked), asked.log.at(-1).type], [[{ u: mine.u, for: theirs.u }, null], names(s), 'offer'], 'nobody has moved yet');
  assert.equal(ok(asked, 0, offer).teams[0].offer, null, 'the same again takes it back');
  assert.deepEqual(ok(asked, 0, { ...offer, u: a[2].u }).teams[0].offer, { u: a[2].u, for: theirs.u }, 'a new one replaces the old one');
  no(s, 1, { type: 'swap', u: theirs.u, for: mine.u }, 'nothing has been offered');
  no(asked, 0, { type: 'swap', u: mine.u, for: theirs.u }, 'nobody says yes to themselves');
  no(asked, 1, { type: 'swap', u: b[2].u, for: mine.u }, 'that is not what was offered');
  for (const x of [{ u: theirs.u, for: mine.u }, { u: mine.u, for: a[2].u }, { u: mine.u }, { u: null, for: null }, { u: {}, for: [] }]) no(s, 0, { type: 'offer', ...x });
  for (const type of ['swap', 'offer']) {
    const next = ok(ok(asked, 0, { type: 'ready', on: true, morning: 1 }), 1, { type, u: theirs.u, for: mine.u }), at = [line(next, 0)[1], line(next, 1)[3]], e = next.log.at(-1);
    assert.deepEqual(names(next), [a.map((p) => (p === mine ? theirs : p).u), b.map((p) => (p === theirs ? mine : p).u)], 'each in the place of the other one');
    assert.deepEqual([at.map((p) => p.sent), next.teams.flatMap((x) => x.line).filter((p) => p.sent).length, next.teams.map((x) => [x.offer, x.ready])], [[true, true], 2, [[null, false], [null, false]]]);
    assert.deepEqual([e.type, e.seat, e.u, e.to], ['swap', 1, theirs.u, mine.u]);
    assert.deepEqual([body(at[0]), body(at[1]), next.teams.map((x) => x.gold), next.tally.map((x) => x.gifts.pet)], [[5, 8], [5 + RELICS.mat, 6 + RELICS.mat], [3 + RELICS.bottle, 3], [1, 1]], 'both have come over, and are welcomed');
    no(next, 0, { type: 'offer', u: theirs.u, for: b[0].u }, 'not twice a day');
    no(next, 0, { type: 'offer', u: a[0].u, for: mine.u }, 'not twice a day');
  }
  // It goes with one of the two, not with their places
  for (const [seat, x] of [[0, { type: 'sell', u: mine.u }], [1, { type: 'sell', u: theirs.u }]]) assert.equal(ok(asked, seat, x).teams[0].offer, null);
  assert.deepEqual(ok(asked, 0, { type: 'move', u: mine.u, seat: 0, at: 0 }).teams[0].offer, { u: mine.u, for: theirs.u });
  const few = camp({ line: a.slice(0, 2) }, { line: b.slice(3, 4) }), open = ok(few, 0, offer);
  assert.equal(ok(open, 0, { type: 'move', u: mine.u, seat: 1, at: 0 }).teams[0].offer, null, 'it has gone over without it');
  assert.equal(line(ok(open, 1, { type: 'swap', u: theirs.u, for: mine.u }), 1)[0].u, mine.u, 'there may be room, too');
  assert.equal(ready(ok(camp({ line: [plain(1, 1)] }, { line: [plain(1, 1)] }), 0, { type: 'offer', u: `p90.0.0.${serial - 1}`, for: `p90.0.0.${serial}` })).teams[0].offer, null, 'and with the night');
});

test('whoever comes over is welcomed on that side, however it comes: also as a match, an evolution, or out of an egg', () => {
  const crab = () => pet('snipkin', 5, 9, { steps: STEPS[1] }), n = power({ id: 'snipkin', steps: STEPS[1] }, 'coins'), relics = ['mat'];
  for (const day of [1, 4, 7]) for (const steps of [0, 1, MAX - 1, MAX]) {
    const here = pet('fizzlet', 50, 50, { steps }), s = camp({ line: [crab(), here], relics }, { line: [pet('foalm')], pets: ['fizzlet'] }, { day }), next = ok(s, 1, { type: 'buy', u: shop(s, 1, 'fizzlet'), onto: here.u });
    assert.deepEqual([next.teams[0].gold, did(next).filter((d) => ['mat', 'tailwind'].includes(d.by)).length], [9 + n, day === 7 ? 2 : 1], `day ${day}, ${steps} steps`);
  }
  for (const steps of [0, STEPS[1]]) {
    const s = camp({ line: [crab()], relics }, { eggs: [goods('nebkit', { steps })] }), next = ok(s, 1, { type: 'buy', u: shop(s, 1, 'nebkit'), seat: 0, at: 1 });
    assert.deepEqual([next.teams[0].gold, body(line(next, 0)[1])], [9 + n, [PETS.nebkit.atk + RELICS.mat, PETS.nebkit.hp + RELICS.mat]]);
  }
  // The forge is for the first match on each side, whoever brings it
  const s = camp({ line: [pet('finlet', 5, 5), pet('foalm', 5, 5)], pets: ['foalm'] }, { line: [pet('lapup', 5, 5)], pets: ['finlet', 'lapup'] }, { day: 3 }), first = ok(s, 1, { type: 'buy', u: shop(s, 1, 'finlet'), onto: line(s, 0)[0].u });
  assert.ok(did(first).some((d) => d.by === 'forge'));
  assert.ok(!did(ok(first, 0, { type: 'buy', u: shop(first, 0, 'foalm'), onto: line(first, 0)[1].u })).some((d) => d.by === 'forge'), 'it has given there today');
  assert.ok(did(ok(first, 1, { type: 'buy', u: shop(first, 1, 'lapup'), onto: line(first, 1)[0].u })).some((d) => d.by === 'forge'), 'and still waits here');
});

test('one from an egg brings its form to the pet that it joins, and that is an evolution like every other', () => {
  const small = pet('nebkit', 20, 20), s = camp({ line: [small], eggs: [goods('nebkit', { steps: STEPS[1] })] }), next = ok(s, 0, { type: 'buy', u: shop(s, 0, 'nebkit'), onto: small.u });
  assert.deepEqual([did(next).filter((d) => d.form).map((d) => d.form), ...body(line(next, 0)[0]), next.teams[1].shop.eggs.length], [[2], 21 + EVOLVE[2], 21 + EVOLVE[2], 1]);
  const two = camp({ line: [pet('nebkit', 20, 20), pet('nebkit', 9, 9, { steps: STEPS[1] })] }), moved = ok(two, 0, { type: 'move', u: line(two, 0)[1].u, onto: line(two, 0)[0].u });
  assert.deepEqual([did(moved).some((d) => d.form), ...body(line(moved, 0)[0]), moved.teams[1].shop.eggs.length], [false, 21, 21, 0], 'one from a line has had all that already');
});

test('a no has its reason, in one short sentence', () => {
  const full = (id) => Array.from({ length: ROOM }, () => pet(id)), s = camp({ line: [pet('finlet', 5, 5, { sent: true }), pet('lapup', 5, 5, { steps: MAX }), pet('foalm', 5, 5, { as: 'leaf' })], relics: [relic('lid', { sent: true })], gold: 0, pets: ['finlet', 'kilnling'], foods: ['soup', 'seaweed'] }, { line: [...full('sporling').slice(1), pet('lapup', 5, 5, { steps: MAX })] });
  const why = (a, x = s, seat = 0) => { assert.equal(act(x, seat, a), x); return about.refusal(x, a, { seat }); }, [f, l, h] = line(s, 0), there = line(s, 1);
  assert.equal(why({ type: 'move', u: f.u, seat: 1, at: 0 }), 'It has come over today.');
  assert.equal(why({ type: 'offer', u: f.u, for: there[0].u }), 'Finlet has come over today.');
  assert.equal(why({ type: 'offer', u: there[0].u, for: f.u }, s, 1), 'Finlet has come over today.');
  assert.equal(why({ type: 'move', u: h.u, seat: 1, at: 0 }), 'No room there.');
  assert.equal(why({ type: 'move', u: l.u, onto: there.at(-1).u }), 'Both are in their last form.');
  assert.equal(why({ type: 'move', u: h.u, onto: there[0].u }), 'Not of the same kind.');
  assert.equal(why({ type: 'buy', u: shop(s, 0, 'kilnling'), seat: 0, at: 0 }), `It costs ${PRICE} coins.`);
  assert.equal(why({ type: 'buy', u: shop(s, 0, 'kilnling'), seat: 1, at: 0 }), 'No room there.');
  assert.equal(why({ type: 'buy', u: shop(s, 0, 'kilnling'), onto: f.u }), 'Not of the same kind.');
  assert.equal(why({ type: 'feed', u: shop(s, 0, 'soup'), to: f.u }), `It costs ${FOODS.soup.cost} coins.`);
  assert.equal(why({ type: 'feed', u: shop(s, 0, 'seaweed'), to: h.u }), 'It counts as Leaf already.');
  assert.equal(why({ type: 'give', id: 'lid' }), 'It has come over today.');
  assert.equal(why({ type: 'roll', n: 0 }), 'No coins left.');
  assert.equal(why({ type: 'coin', morning: 1 }), 'No coins left.');
  for (const a of [{ type: 'move', u: f.u, seat: 0, at: 0 }, { type: 'move', u: 'nobody', seat: 0, at: 0 }, { type: 'buy', u: 'nothing', seat: 0, at: 0 }, { type: 'sell', u: 'x' }, { type: 'pin', u: 'x' }, { type: 'please', u: 'x' }, {}, null]) assert.equal(about.refusal(s, a, { seat: 0 }), '', JSON.stringify(a));
  assert.equal(about.refusal(s, { type: 'sell', u: f.u }, { seat: 0 }), '', 'that can be done');
});

test('a coin goes over one at a time, a relic once a day', () => {
  let s = camp({ gold: 1, relics: ['lid', 'torch'], line: [plain(900, 900)] }, { gold: 5, relics: ['spear'], line: [plain(900, 900)] });
  for (const m of [0, 2, null, undefined, '1']) no(s, 0, { type: 'coin', morning: m });
  s = ok(s, 0, { type: 'coin', morning: 1 });
  assert.deepEqual(s.teams.map((t) => t.gold), [0, 6]);
  no(camp({ gold: 0 }, {}), 0, { type: 'coin', morning: 1 }, 'nothing there to give');
  s = ok(s, 0, { type: 'give', id: 'lid' });
  assert.deepEqual(s.teams.map((t) => t.relics.map((r) => r.id)), [['torch'], ['spear', 'lid']]);
  no(s, 1, { type: 'give', id: 'lid' }, 'not back today');
  no(s, 0, { type: 'give', id: 'spear' }, 'not one that I do not have');
  s = [0, 1].reduce((x, seat) => ok(x, seat, { type: 'pick', id: x.offer[seat] }), ready(s));
  assert.deepEqual(ok(s, 1, { type: 'give', id: 'lid' }).teams[0].relics.map((r) => r.id), ['torch', 'lid']);
});

test('whoever gets something is not ready any more, and neither is whoever changes something', () => {
  const s = camp({ line: [pet('finlet'), pet('sporling')], relics: ['lid'], pets: ['kilnling'], foods: ['berry'] }, { line: [pet('finlet')] }), on = (seat) => ok(s, seat, { type: 'ready', on: true, morning: 1 });
  const [a, b] = line(s, 0), stall = s.teams[0].shop;
  for (const x of [{ type: 'buy', u: stall.pets[0].u, seat: 0, at: 0 }, { type: 'move', u: b.u, seat: 0, at: 0 }, { type: 'feed', u: stall.foods[0].u, to: a.u }, { type: 'sell', u: a.u }, { type: 'roll', n: 0 }, { type: 'coin', morning: 1 }, { type: 'give', id: 'lid' }]) assert.equal(ok(on(0), 0, x).teams[0].ready, false, x.type);
  for (const x of [{ type: 'coin', morning: 1 }, { type: 'give', id: 'lid' }, { type: 'move', u: b.u, seat: 1, at: 0 }, { type: 'buy', u: stall.pets[0].u, seat: 1, at: 0 }, { type: 'feed', u: stall.foods[0].u, to: line(s, 1)[0].u }]) assert.equal(ok(on(1), 0, x).teams[1].ready, false, x.type);
  assert.equal(ok(on(1), 0, { type: 'roll', n: 0 }).teams[1].ready, true, 'my roll is none of their business');
});

test('"Please" marks one thing of the partner, a second time takes it back, and it goes when the thing does', () => {
  const s = camp({ line: [pet('finlet')] }, { line: [pet('sporling')], relics: ['lid'], pets: ['kilnling'], foods: ['berry'], eggs: ['tockling'], treats: ['honey'] });
  for (const u of [line(s, 1)[0].u, 'lid', 'coin', s.teams[1].shop.pets[0].u, s.teams[1].shop.foods[0].u, s.teams[1].shop.eggs[0].u, s.teams[1].shop.treats[0].u]) {
    const asked = ok(s, 0, { type: 'please', u });
    assert.equal(asked.teams[0].wish, u);
    assert.equal(ok(asked, 0, { type: 'please', u }).teams[0].wish, null);
  }
  for (const u of [line(s, 0)[0].u, 'torch', 'nothing', null, 5, {}]) no(s, 0, { type: 'please', u });
  assert.equal(ok(ok(s, 0, { type: 'please', u: 'lid' }), 1, { type: 'give', id: 'lid' }).teams[0].wish, null, 'granted');
  assert.equal(ok(ok(s, 0, { type: 'please', u: 'coin' }), 1, { type: 'coin', morning: 1 }).teams[0].wish, null);
  assert.equal(ok(ok(s, 0, { type: 'please', u: s.teams[1].shop.pets[0].u }), 1, { type: 'roll', n: 0 }).teams[0].wish, null, 'rolled away');
});

// ---------------------------------------------------------------- both browsers

/** Goes through what happened and keeps the books, as the page does: numbers, places, and who is there. */
function replay(input, steps) {
  const all = new Map(), lines = { pets: input.lines.map((l) => l.slice(0, PLACES).map((p) => p.u)), foes: input.foes.boards.map((b) => b.map((m) => m.u)) };
  for (const p of input.lines.flat()) all.set(p.u, [p.atk, p.hp]);
  for (const m of input.foes.boards.flat()) all.set(m.u, [m.atk, m.hp]);
  for (const e of steps) {
    for (const g of e.gives ?? []) { const x = all.get(g.to); assert.ok(x, `${e.t}: nobody called ${g.to}`); all.set(g.to, [x[0] + g.atk, x[1] + g.hp]); }
    for (const h of e.hits ?? []) { const x = all.get(h.to); assert.ok(x, `${e.t}: nobody called ${h.to}`); all.set(h.to, [x[0], x[1] - h.n]); }
    if (e.t === 'stays') for (const u of e.who) all.set(u, [all.get(u)[0], 1]);
    if (e.t === 'fall') for (const u of e.who) { assert.ok(all.get(u)[1] <= 0); for (const side of ['pets', 'foes']) lines[side] = lines[side].map((l) => l.filter((x) => x !== u)); }
    for (const x of e.units ?? []) all.set(x.u, [x.atk, x.hp]);
    if (e.t === 'walk') lines[e.side][1 - e.to] = [];
    for (const o of e.order ?? []) lines[o.side][o.board] = o.us;
  }
  return { numbers: [...new Set([...lines.pets.flat(), ...lines.foes.flat()])].map((u) => [u, ...all.get(u)]).sort(), pets: lines.pets };
}

/** Two players who do anything that is allowed, but mostly sensible things. Every state on the way. */
function run(seed, { level = 1, wild = false } = {}) {
  const rng = createRng(`play:${seed}`), states = [setup({ seed, options: { level } })], acts = [];
  const go = (seat, a) => { const s = states.at(-1), next = act(s, seat, a); if (next === s) return false; states.push(next); acts.push([seat, a]); return true; };
  for (let i = 0; !isOver(states.at(-1)); i++) {
    assert.ok(i < 4000, 'it comes to an end');
    const s = states.at(-1), seat = rng.int(2), t = s.teams[seat], some = (list) => (list.length ? rng.pick(list) : undefined), all = s.teams.flatMap((x) => x.line);
    if (s.offer.length) { go(seat, { type: 'pick', id: rng.pick(s.offer) }); continue; }
    if (s.phase === 'half') {
      const a = rng.pick([{ type: 'move', u: some(s.half.lines[seat])?.u, seat: rng.int(2), at: rng.int(4) }, { type: 'feed', u: some(s.half.snacks[seat])?.u, to: some(s.half.lines.flat())?.u }, { type: 'ready', on: true, morning: s.morning, half: true }]);
      go(seat, a);
      continue;
    }
    const pets = [...t.shop.pets, ...t.shop.eggs, s.beach].filter((x) => x && PETS[x.id]), foods = [...t.shop.foods, ...t.shop.treats, s.beach].filter((x) => x && FOODS[x.id]), x = some(pets), twin = x && all.find((p) => p.id === x.id && p.steps < MAX);
    if (!wild && twin && go(seat, { type: 'buy', u: x.u, onto: twin.u })) continue;
    if (!wild && t.line.length < PLACES && go(seat, { type: 'buy', u: x?.u, seat, at: rng.int(t.line.length + 1) })) continue;
    const where = () => (rng.int(3) ? { seat: rng.int(2), at: rng.int(6) } : { onto: some(all)?.u }), asked = s.teams[1 - seat].offer;
    if (asked && rng.int(2) && go(seat, { type: 'swap', u: asked.for, for: asked.u })) continue;
    go(seat, rng.pick([
      { type: 'buy', u: x?.u, ...where() }, { type: 'move', u: some(t.line)?.u, ...where() }, { type: 'feed', u: some(foods)?.u, to: some(all)?.u }, { type: 'feed', u: some(foods)?.u, to: some(all)?.u }, { type: 'sell', u: wild && !rng.int(4) ? some([...t.line, ...t.shop.eggs])?.u : null },
      { type: 'roll', n: t.shop.n }, { type: 'pin', u: some(t.shop.pets.filter(Boolean))?.u }, { type: 'coin', morning: s.morning }, { type: 'give', id: some(t.relics)?.id }, { type: 'please', u: rng.pick(['coin', some(s.teams[1 - seat].line)?.u]) },
      { type: 'offer', u: some(t.line)?.u, for: some(s.teams[1 - seat].line)?.u },
      { type: 'ready', on: !t.ready, morning: s.morning }, ...(t.gold < 2 ? [{ type: 'ready', on: true, morning: s.morning }, { type: 'ready', on: true, morning: s.morning }] : []),
    ]));
  }
  return { states, acts };
}

test('random players use everything there is', () => {
  const kinds = new Set(['one', 'two', 'three'].flatMap((seed) => run(seed).acts.map(([, a]) => a.type)));
  assert.deepEqual([...kinds].sort(), ['buy', 'coin', 'feed', 'give', 'move', 'offer', 'pick', 'pin', 'please', 'ready', 'roll', 'swap']);
});

test('whoever works a run out gets the same, on either side and after a journey as text', () => {
  for (const [seed, level] of [['same', 1], ['again', 3], ['more', 5]]) {
    const { states, acts } = run(seed, { level }), again = acts.reduce((s, [seat, a]) => JSON.parse(JSON.stringify(reduce(s, a, { seat }))), setup({ seed, options: { level } }));
    assert.deepEqual(again, states.at(-1));
    for (const s of states) assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain data');
  }
});

test('what is shown of a battle adds up to what happened, with and without a log', () => {
  let fights = 0, halves = 0;
  for (let k = 0; k < 25; k++) {
    const { states } = run(`show${k}`, { level: 1 + (k % 5) }), seen = new Set();
    for (const s of states) {
      if (!s.battle || seen.has(s.battle)) continue;
      seen.add(s.battle);
      const full = fight(s.battle), short = fight(s.battle, false), shown = replay(s.battle, full.steps);
      assert.deepEqual([full.won, full.half, full.clashes], [short.won, short.half, short.clashes]);
      assert.deepEqual(short.steps, []);
      assert.deepEqual([full.half ? null : full.won, full.half], [s.battle.won, s.phase === 'half' && s.battle === states.findLast((x) => x.battle === s.battle).battle && s.battle.won === null]);
      assert.deepEqual(shown.numbers, [...full.pets.flat(), ...full.foes].map((x) => [x.u, x.atk, x.hp]).sort());
      assert.deepEqual(shown.pets, full.pets.map((l) => l.map((p) => p.u)), 'and everybody stands where they should');
      fights++;
      if (s.battle.half) halves++;
    }
  }
  assert.ok(fights > 150 && halves > 15, `${fights} fights, ${halves} with half-time`);
});

test('the log says what every action did, under a name that stays when the partner was faster', () => {
  const a = pet('finlet', 5, 5), crow = pet('embercrow', 1, 1), s = camp({ line: [a, crow] }, { line: [pet('snipkin', 1, 1), pet('finlet', 2, 2, { steps: 1 })] }), mine = { type: 'move', u: crow.u, seat: 1, at: 0 };
  const first = ok(s, 0, mine), late = ok(ok(s, 1, { type: 'please', u: a.u }), 0, mine), e = first.log.at(-1), n = PETS.embercrow.can.visit;
  assert.deepEqual(e, late.log.at(-1));
  assert.deepEqual([e.type, e.seat, e.u, e.to], ['move', 0, crow.u, null]);
  assert.deepEqual(e.did, [{ by: crow.u, to: line(s, 1)[0].u, atk: 0, hp: n }, { by: crow.u, to: line(s, 1)[1].u, atk: 0, hp: n }, { by: line(s, 1)[0].u, gold: PETS.snipkin.can.coins, seat: 1 }], 'in the order in which it happens');
  // Every change of a number in a camp is in there
  for (const seed of ['told', 'tell', 'tale']) {
    const { states } = run(seed);
    for (let i = 1; i < states.length; i++) {
      const [was, is] = [states[i - 1], states[i]], gained = is.log.at(-1).did;
      assert.equal(is.last.n, was.last.n + 1);
      if (is.morning !== was.morning || is.phase !== 'camp') continue;
      const before = new Map([...was.teams.flatMap((t) => [...t.line, ...t.shop.pets, ...t.shop.eggs]), was.beach].filter((x) => x?.hp).map((p) => [p.u, p]));
      for (const p of is.teams.flatMap((t) => t.line)) assert.deepEqual(gained.filter((g) => g.to === p.u).reduce((x, g) => [x[0] + g.atk, x[1] + g.hp], body(before.get(p.u))), body(p), `${is.log.at(-1).type} ${p.id}`);
    }
  }
});

test('junk is refused, never thrown at anybody, and nothing is changed by a refusal', () => {
  const odd = [undefined, null, 0, -1, 1e9, NaN, '', 'x', '__proto__', 'constructor', true, [], {}, [[]], { length: 5 }, () => 1], types = ['pick', 'buy', 'move', 'feed', 'sell', 'roll', 'pin', 'coin', 'give', 'please', 'ready', '__proto__', 'toString', 'steal'], rng = createRng('junk');
  const { states } = run('junk'), half = states.find((s) => s.phase === 'half') ?? ready(atBoss('rockabilla', [wall(3), wall(2)], 7, 200));
  for (const state of [camp({ line: [pet('finlet'), pet('sporling')], relics: ['lid'], pets: ['kilnling'], foods: ['berry'] }, { line: [pet('tockling')] }), setup({ seed: 'junk' }), half, states.find((s) => s.phase === 'spoils'), states.at(-1)]) {
    for (const a of odd) no(state, 0, a);
    for (const seat of odd) if (seat !== 0) assert.equal(reduce(state, { type: 'coin', morning: state.morning }, { seat }), state);
    assert.equal(reduce(state, { type: 'coin', morning: state.morning }), state);
    for (let i = 0; i < 3000; i++) no(state, rng.int(2), { type: rng.pick(types), u: rng.pick(odd), onto: rng.pick(odd), to: rng.pick(odd), id: rng.pick(odd), seat: rng.pick(odd), at: rng.pick(odd), n: rng.pick(odd.filter((x) => x !== 0)), morning: rng.pick(odd), on: rng.pick(odd), half: rng.pick(odd) });
  }
});

test('whatever two players do, the books stay in order and the run ends', () => {
  for (let k = 0; k < 60; k++) for (const s of run(`wild${k}`, { level: 1 + (k % 5), wild: k % 2 === 0 }).states) {
    const names = [...s.teams.flatMap((x) => [...x.line, ...x.shop.pets, ...x.shop.foods, ...x.shop.eggs, ...x.shop.treats]), s.beach].filter(Boolean).map((x) => x.u), relics = s.teams.flatMap((x) => x.relics.map((r) => r.id));
    assert.equal(new Set(names).size, names.length, 'every name once');
    assert.equal(new Set(relics).size, relics.length);
    for (const t of s.teams) {
      assert.ok(Number.isInteger(t.gold) && t.gold >= 0 && t.line.length <= ROOM && t.shop.eggs.length <= NEST);
      for (const p of t.line) assert.ok(Number.isInteger(p.atk) && Number.isInteger(p.hp) && p.atk > 0 && p.hp > 0 && p.steps >= 0 && p.steps <= MAX);
    }
    assert.ok(s.hearts >= 0 && s.hearts <= heartsOf(s.level) && s.day >= 0 && s.day < DAYS && s.morning <= DAYS + 2 && s.log.length <= 8);
  }
});

test('view hides nothing, because there is nothing to hide', () => { const s = start(); assert.equal(view(s, 0), s); });

// ---------------------------------------------------------------- the words

test('an egg says which form is in it', () => {
  const [id] = IDS, says = (steps) => about.eggCard({ id, steps }).lines.join(' ');
  assert.deepEqual([undefined, 0, STEPS[1], STEPS[2], MAX].map(says), ['A pet, for nothing.', 'A pet, for nothing.', 'A pet in its second form, for nothing.', 'A pet in its last form, for nothing.', 'A pet in its last form, for nothing.']);
});
test('an egg says why it lies there, also when nobody is left who could tell', () => {
  const says = (u) => about.eggFrom(u, [pet('finlet', 1, 1, { u: 's1', steps: STEPS[2] }), pet('voltray', 1, 1, { u: 's1e2' })], 'Mia');
  assert.deepEqual(['s1e2', 's1e3', 's1e2e2', 'p3.0.1.2e2', 'x4.0', 'x4.0e2', 'd7', 'q1'].map(says), [`From Mia: ${about.nameOf('finlet', 1)} evolved.`, `From Mia: ${about.nameOf('finlet', 2)} evolved.`, `From Mia: ${about.nameOf('voltray')} evolved.`, 'From Mia: a pet evolved.', 'Won in a fight.', 'From Mia: a pet evolved.', 'From the relic Dragon egg.', '']);
  assert.equal(about.eggCard({ id: IDS[0], steps: 0 }, says('d7')).lines.length, 2);
});
test('after a lost run the last page says who was still standing', () => {
  const says = (...foes) => nearly({ battle: { ...lost, foes: { together: false, boards: [foes, []] } } }), lost = { lines: [[plain(10, 1)], [plain(10, 1)]], evening: [[], []], relics: [[], []], rules: [], day: 0, half: null, won: false }, name = about.nameOf('hogsidian');
  assert.equal(says(rock(5, 500)), `${name} was too strong.`);
  assert.equal(says(rock(5, 22)), `${name} had 2 health left.`);
  assert.equal(says(rock(5, 500), rock(5, 500)), '2 enemies were still standing.');
  assert.equal(says(...Array.from({ length: 4 }, () => rock(5, 500))), '');
  assert.equal(nearly({ battle: { won: true } }), '');
});
test('every pet says one short sentence, the same in every form with other numbers', () => {
  const short = (text, most, what) => { assert.ok(text.split(/\s+/).length <= most, `${what}: ${text}`); assert.doesNotMatch(text, /undefined|NaN|null|!|\bwild\b|\u2013|\u2014/i); };
  for (const id of IDS) {
    const texts = forms.map(([steps]) => about.ability({ id, steps }, 'Mia'));
    texts.forEach((t) => short(t, 14, id));
    assert.equal(new Set(texts).size, 3, 'and one sees that it grows');
    assert.equal(new Set([1, 2, 3].map((f) => about.nameOf(id, f))).size, 3);
    for (let steps = 0; steps <= MAX; steps++) for (const o of [{}, { shop: true }, { half: true }]) { const card = about.petCard(pet(id, 1, 1, { steps, chili: 1, nut: 2, as: 'leaf', sent: true }), 'you', o); assert.ok(card.title === about.nameOf(id, formOf(steps)) && card.lines.every((x) => typeof x === 'string' && x.length > 5 && !/undefined|NaN/.test(x))); }
    for (const [steps, form] of forms) assert.ok(!JSON.stringify(about.eggCard({ id, steps })).includes(about.nameOf(id, form)), 'an egg does not say who is in it');
  }
  for (const id of FOOD_IDS) { short(about.foodLine(id, 1), 10, id); assert.equal(about.foodCard(id).title, about.FOOD[id][0]); }
  for (const id of RELIC_IDS) {
    const [mine, theirs] = [about.relicCard(relic(id, { n: 1 }), 'Mia').lines[0], about.relicCard(relic(id, { n: 1 }), 'you', 'Mia').lines[0]];
    for (const text of [mine, theirs]) short(text, 16, id);
    if (!WILD_IDS.some((w) => WILD[w].region === 'sky' && WILD[w].trophy === id)) assert.ok(!/\byou\b|\byour\b/i.test(theirs) || ['mega', 'phone'].includes(id), `Mia's own: ${theirs}`);
  }
  for (const id of RULE_IDS) { assert.equal(about.RULE[id].length, 3); short(about.ruleLine(id), 16, id); short(about.ruleLine(id, true), 12, id); }
  for (const id of WILD_IDS) { const { title, lines } = about.foeCard({ id, atk: 1, hp: 1 }); assert.equal(lines.length, WILD[id].kind === 'small' && !WILD[id].can ? 0 : 1, id); assert.equal(title.toLowerCase(), id); lines.forEach((t) => short(t, 16, id)); }
  for (const region of REGIONS) { assert.ok(about.regionName(region)); short(about.GIFT[region][1], 13, region); }
  for (let level = 1; level <= LEVELS; level++) short(about.LEVEL[level], 12, `level ${level}`);
  for (const id of SPOILS) assert.equal(about.SPOIL[id].length, 2);
  assert.equal(about.NO_ROOM_LINE, `No room: +${NO_ROOM} coins.`);
  assert.equal(new Set([...IDS.flatMap((id) => [1, 2, 3].map((f) => about.nameOf(id, f))), ...WILD_IDS.map((id) => about.nameOf(id))]).size, 99, '72 forms and 27 wild ones');
});

test('the numbers in the sentences are the numbers of the rules', () => {
  for (const id of IDS) for (const [steps, form] of forms) { const [[key, n]] = Object.entries(PETS[id].can), text = about.ability({ id, steps }); const now = n * timesOf(key, form); assert.equal(power({ id, steps }, key), now); if (!['gourmet', 'prism', 'lives'].includes(key)) assert.ok(text.includes(String(now)), text); }
  assert.deepEqual([about.STRONG_LINE, about.ruleLine('eclipse'), about.relicLine('horn')], ['Strong hits do double damage.', 'Strong hits do triple damage, yours and theirs.', 'Your strong hits do triple damage.']);
  assert.deepEqual([[], [pet('squoak')], [pet('squoak', 1, 1, { steps: MAX }), pet('finlet')]].map((l) => about.purseCard(l).lines[0].match(/\d+/)?.[0] ?? '0'), [0, 1, timesOf('hoard', 3)].map(String));
  assert.equal(about.trophyLine('Mia', false), "Mia did the most damage. It is on Mia's side now.");
  assert.equal(about.swapLine('Mia', pet('finlet', 1, 1, { steps: MAX }), pet('squoak')), 'Mia offers Tidalodon for Squoak.');
  assert.deepEqual(forms.map(([steps]) => about.ability({ id: 'prismite', steps })), ['double', 'triple', 'four times the'].map((x) => `Strong against every type: ${x} damage.`));
  assert.deepEqual([RELICS.lid, about.relicLine('lid')], [1, 'The first hit on your pets does nothing.']);
  for (const [id, n] of [['mat', 'mat'], ['cocoon', 'cocoon'], ['lavalamp', 'lavalamp'], ['jar', 'jar'], ['rockdrum', 'rockdrum'], ['pillow', 'pillow'], ['bottle', 'bottle'], ['chime', 'chime'], ['dragonegg', 'dragonegg']]) assert.ok(about.relicLine(id).includes(String(RELICS[n])), id);
});

// ---------------------------------------------------------------- what comes from the partner's page

test('what is drawn is the state without the seed', () => {
  for (const [seed, level] of [['vet', 1], ['vets', 4], ['veto', 5]]) for (const s of run(seed, { level }).states) {
    const v = vetted(s), { seed: secret, count, last, ...rest } = s;
    assert.ok(secret && count && last);
    assert.deepEqual(v, rest);
    assert.deepEqual(vetted(v), v, 'vetting twice changes nothing');
  }
});

test('a floor that cannot be is mended, the others stay as they are, and a battle with nobody to fight is none', () => {
  const s = ready(strongTeams()), { route } = s, [sea, volcano, sky] = route, whole = vetted(s).route;
  assert.deepEqual(whole, route);
  for (const bad of [null, {}, { ...sea, boss: 'moonarch' }, { ...sea, fights: [] }, { ...sea, fights: [sea.fights[1], sea.fights[0], sea.fights[2]] }, { ...sea, fights: [...sea.fights.slice(0, 2), sea.boss === 'beamouth' ? 'nautilstrom' : 'beamouth'] }]) {
    const [first, ...rest] = vetted({ ...s, route: [bad, volcano, sky] }).route;
    assert.deepEqual(first, { region: 'sea', boss: 'beamouth', rules: ['lure'], fights: ['sea-1', 'anchorus', 'beamouth'], turned: bad?.turned ?? [false, false, false] });
    assert.deepEqual(rest, whole.slice(1));
  }
  assert.deepEqual(vetted({ ...s, route: [] }).route.map((f) => [f.region, f.fights.length]), REGIONS.map((region) => [region, 3]));
  assert.ok(vetted(s).battle);
  assert.equal(vetted({ ...s, battle: { ...s.battle, foes: { together: false, boards: [[], []] } } }).battle, null);
});

test('no state from outside breaks it, and nothing but known things comes through', () => {
  const EVIL = '"><img src=x onerror="window.pwned=1">', good = [...run('poison').states, ...run('poisons', { level: 3 }).states], rng = createRng('poison'), odd = [EVIL, null, undefined, -1, 1e300, NaN, Infinity, {}, [], [EVIL], { u: EVIL, id: EVIL }, '__proto__', 'constructor', true, Array(3000).fill({ u: 'p1', id: 'finlet' })];
  const spoil = (v, chance) => (rng.int(100) < chance ? rng.pick(odd) : Array.isArray(v) ? v.map((x) => spoil(x, chance)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, chance)])) : v);
  const words = new Set([...IDS, ...WILD_IDS, ...FOOD_IDS, ...RELIC_IDS, ...RULE_IDS, ...FIGHT_IDS, ...TYPES, ...REGIONS, 'sprout', 'starter', 'relic', 'camp', 'half', 'spoils', 'over', 'coins', 'egg', 'basket']);
  const check = (v) => {
    const leaves = []; let size = 0;
    (function walk(x) { size++; if (x && typeof x === 'object') Object.values(x).forEach(walk); else leaves.push(x); })(v);
    assert.ok(size < 4000, `${size} things`);
    for (const x of leaves) if (typeof x === 'string') assert.ok(!x || words.has(x) || /^[a-z\d][\da-z.]{0,41}$/.test(x), x); else assert.ok(x === null || typeof x === 'boolean' || (Number.isInteger(x) && x >= 0 && x <= 1e6), String(x));
    const names = [...v.teams.flatMap((t) => [...t.line, ...t.shop.pets, ...t.shop.foods, ...t.shop.eggs, ...t.shop.treats]), ...v.foes.boards[0], ...(v.foes.together ? [] : v.foes.boards[1]), v.beach].filter(Boolean).map((x) => x.u);
    assert.equal(new Set(names).size, names.length, 'nobody is there twice');
    if (v.battle) { fight(v.battle); assert.ok(v.battle.foes.boards.some((row) => row.length), 'there is always somebody to fight'); }
    for (const t of v.teams) { evening(t.line, t.gold); for (const p of t.line) about.petCard(p, 'you'); for (const r of t.relics) about.relicCard(r, 'you'); }
    v.teams.forEach((t, i) => { about.purseCard(t.line); if (t.offer) about.swapLine('Mia', t.line.find((p) => p.u === t.offer.u), v.teams[1 - i].line.find((p) => p.u === t.offer.for)); });
    if (v.phase === 'half') { assert.equal(v.half.foes.boards[0].length, 1); for (const p of v.half.lines.flat()) about.petCard(p, 'you', { half: true }); }
    for (let day = 0; day < DAYS; day++) assert.ok(foesOf(v, day).boards.every((row) => row.length), 'the whole way up is there');
    for (const m of v.foes.boards.flat()) about.foeCard(m);
  };
  for (const x of odd) check(vetted(x));
  for (let i = 0; i < 2500; i++) check(vetted(spoil(rng.pick(good), rng.pick([1, 3, 10, 40]))));
});
