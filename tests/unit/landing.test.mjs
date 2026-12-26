import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  CARDS, DEFAULT_FLIGHT, DICE, FLIGHTS, FUEL, HELD, ICE_SPEED, IDLE_BURN, LAST_ROUND, MAX_COFFEE, MAX_PLANES, MAX_REROLLS, MAX_TILT, RING, ROUND_MS, SLOTS, TRAFFIC_DIE, WIND, accepts, airportSpace, altitude, canUse,
  hasBoard, holdUpTo, internFor, isOver, isThere, oneUpTo, reduce, roleOf, seatOf, setup, spaceOf, spacesFor, spareRerolls, starterOf, stopUpTo, stuck, view, windOf,
} from '../../js/games/landing/logic.js';
import { LEVELS } from '../../js/games/landing/flights.js';
import { ENDINGS } from '../../js/games/landing/endings.js';
import { logLanding } from '../../js/games/landing/log.js';
import game from '../../js/games/landing/index.js';
import { REASONS, vet } from '../../js/games/landing/vet.js';
import { fly, optionsOf } from './landing-bot.mjs';

// ---------------------------------------------------------------- helpers

const start = (seed = 1, flight = DEFAULT_FLIGHT, startingSeat = 0) => setup({ seed: String(seed), options: optionsOf(flight), startingSeat });
const act = (state, action, seat = state.turn, now = 0) => reduce(state, action, { seat, now });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const hand = (...values) => values.map((value, id) => ({ id, value, n: 0 }));

/** A position in the middle of a round. Seat 0 is the pilot. `dice` are plain numbers, `placed` is { slot: value }. */
function at({ dice = [[3], [3]], placed = {}, flight = DEFAULT_FLIGHT, ...rest } = {}) {
  const pilot = rest.pilot ?? 0;
  return freeze({
    ...start(1, flight), phase: 'place', rolled: [true, true], arrivals: [], traffic: FLIGHTS[flight].spaces.map(() => 0), ...rest,
    dice: dice.map((d) => hand(...d)),
    placed: Object.fromEntries(Object.entries(placed).map(([id, value], i) => [id, { seat: SLOTS[id].role ? seatOf({ pilot }, SLOTS[id].role) : 0, die: 9 + i, value, by: null }])),
  });
}
const put = (state, slot, die = 0, value = state.dice[state.turn].find((d) => d.id === die).value) => act(state, { type: 'place', die, slot, value });
/** Puts down the piece somebody has to place first. */
const settle = (state, slot, value = state.held.value) => act(state, { type: 'place', die: HELD, slot, value }, state.held.seat);
const roll = (state) => [0, 1].reduce((s, seat) => act(s, { type: 'roll' }, seat), state);
/** Both take the same cards. */
const take = (state, ...cards) => [0, 1].reduce((s, seat) => cards.reduce((x, card) => act(x, { type: 'card', card }, seat), s), state);
const FULL = { gear: [true, true, true], flaps: 4, brakes: 3 };

// ---------------------------------------------------------------- the numbers of the original

/**
 * The tracks as they are printed, written down a second time from the lists of the online version and counted from 1: the planes of each space, how many
 * traffic dice it shows, and the positions of the axis it allows. Nothing here may be changed to make a flight easier.
 */
const ORIGINAL = {
  'yul-green': { planes: [0, 0, 1, 2, 1, 3, 2], dice: {}, axis: {}, boards: [], cards: 0 },
  'lhr-green': { planes: [0, 1, 1, 2, 2, 2], dice: { 1: 1, 3: 1, 5: 1 }, axis: {}, boards: [], cards: 0 },
  'hnd-green': { planes: [0, 1, 1, 2, 1, 0, 2, 1], dice: { 1: 2 }, axis: { 3: [-1, 0], 5: [-2, -1], 6: [-2, -1, 0] }, boards: [], cards: 0 },
  'osl-green': { planes: [0, 0, 1, 0, 1, 1, 1, 0], dice: { 1: 2, 4: 1 }, axis: {}, boards: ['kerosene'], cards: 0 },
  'atl-green': { planes: [0, 0, 0, 0, 1, 2, 1, 2], dice: { 1: 4, 3: 1, 5: 1, 6: 1 }, axis: {}, boards: ['intern'], cards: 0 },
  'prg-green': { planes: [0, 0, 1, 1, 0, 1, 1, 1], dice: { 1: 1, 3: 1, 6: 1 }, axis: { 2: [-1, 0], 4: [1, 2] }, boards: ['kerosene'], cards: 2 },
  'lhr-yellow': { planes: [1, 1, 1, 2, 1, 2], dice: { 1: 2, 3: 1, 4: 1, 5: 1 }, axis: {}, boards: ['intern'], cards: 0 },
  'tgu-yellow': { planes: [0, 1, 1, 1, 1], dice: { 1: 3 }, axis: { 2: [-2, -1], 3: [-1, 0], 4: [-2, -1] }, boards: ['kerosene'], cards: 2 },
  'gig-yellow': { planes: [0, 0, 2, 1, 2, 3, 1], dice: { 1: 2, 4: 1, 5: 1 }, axis: {}, boards: ['winds'], cards: 1 },
  'kef-yellow': { planes: [0, 0, 1, 1, 1, 0], dice: { 1: 2, 3: 1, 5: 1 }, axis: {}, boards: ['ice brakes'], cards: 1 },
  'prg-yellow': { planes: [0, 0, 1, 3, 0, 3, 2, 3], dice: { 4: 1, 6: 1 }, axis: {}, boards: ['kerosene leak'], cards: 2 },
  'kul-yellow': { planes: [0, 0, 1, 1, 0, 1, 1, 1], dice: { 1: 2, 4: 1 }, axis: { 2: [1, 2], 4: [0, 1], 5: [1, 2], 7: [1, 2] }, boards: ['kerosene'], cards: 1 },
  'atl-yellow': { planes: [0, 1, 0, 2, 2, 1, 3, 1], dice: { 1: 1, 2: 1, 4: 2, 5: 1 }, axis: { 3: [-1, 0, 1], 7: [1, 2] }, boards: ['kerosene leak'], cards: 1 },
  'pbh-red': { planes: [0, 1, 1, 1, 1, 1], dice: { 1: 3, 4: 1 }, axis: { 3: [-2, -1], 4: [-2, -1, 0], 5: [1, 2] }, boards: ['kerosene', 'real time'], cards: 2 },
  'hnd-red': { planes: [1, 0, 1, 1, 1, 2, 1, 1], dice: { 1: 3, 4: 1, 5: 1, 6: 1 }, axis: { 2: [-1, 0], 4: [-2, -1], 5: [-1, 0], 7: [-2, -1] }, boards: ['kerosene', 'intern'], cards: 1 },
  'gig-red': { planes: [0, 1, 2, 2, 1, 1, 2], dice: { 1: 3, 3: 1, 5: 1 }, axis: {}, boards: ['winds', 'kerosene leak'], cards: 2 },
  'osl-red': { planes: [1, 0, 1, 0, 0, 1, 0, 0], dice: { 1: 3, 3: 1, 5: 1, 7: 1 }, axis: {}, boards: ['kerosene leak', 'ice brakes'], cards: 2 },
  'tgu-red': { planes: [0, 1, 1, 1, 2], dice: { 1: 3, 3: 2 }, axis: { 2: [-2, -1], 3: [-1, 0], 4: [-2, -1] }, boards: ['kerosene', 'winds'], cards: 2 },
  'kef-black': { planes: [0, 0, 2, 1, 1, 0], dice: { 1: 2, 3: 1 }, axis: { 2: [-2, -1, 0], 4: [0, 1, 2], 5: [-1, 0, 1] }, boards: ['winds', 'ice brakes'], cards: 2 },
  'kul-black': { planes: [0, 0, 1, 0, 1, 1, 1, 1], dice: { 1: 3, 3: 1, 6: 1 }, axis: { 2: [0, 1], 4: [-2], 5: [-1, 0], 6: [0, 1], 7: [1, 2] }, boards: ['kerosene', 'real time'], cards: 2 },
  'pbh-black': { planes: [1, 0, 1, 1, 1, 1], dice: { 1: 3, 3: 1, 4: 1, 5: 1 }, axis: { 3: [-2, -1], 4: [-2, -1], 5: [2] }, boards: ['kerosene', 'real time'], cards: 2 },
};
const AIRPORTS = { YUL: 'Montréal', LHR: 'London', HND: 'Tokyo', OSL: 'Oslo', ATL: 'Atlanta', PRG: 'Prague', TGU: 'Tegucigalpa', GIG: 'Rio de Janeiro', KEF: 'Keflavík', KUL: 'Kuala Lumpur', PBH: 'Paro' };
const BOARDS = { kerosene: 'fuel', 'kerosene leak': 'leak', intern: 'intern', winds: 'wind', 'ice brakes': 'ice', 'real time': 'clock' };
const REROLLS = { green: [6000, 2000], yellow: [6000, 2000], red: [6000], black: [6000] };

test('the flights have the tracks of the original', () => {
  assert.deepEqual(Object.keys(FLIGHTS), Object.keys(ORIGINAL));
  assert.deepEqual(Object.fromEntries(Object.keys(LEVELS).map((level) => [level, Object.keys(FLIGHTS).filter((id) => id.endsWith(level)).length])), { green: 6, yellow: 7, red: 5, black: 3 }, 'as many as on the three pages');
  assert.deepEqual(Object.values(LEVELS).map((x) => x.name), ['Easy', 'Tricky', 'Hard', 'Heroic']);
  for (const [id, { planes, dice, axis, boards, cards }] of Object.entries(ORIGINAL)) {
    const { spaces, level, code, name, rerolls, first } = FLIGHTS[id];
    assert.deepEqual([`${code.toLowerCase()}-${level}`, name, first], [id, AIRPORTS[code], 0]);
    assert.deepEqual([[...FLIGHTS[id].boards].sort(), FLIGHTS[id].cards], [boards.map((b) => BOARDS[b]).sort(), cards], `${id}: boards and cards`);
    assert.deepEqual(rerolls.map((x) => x * 1000), REROLLS[level], `${id}: rerolls`);
    assert.deepEqual(spaces.map((x) => x.planes), planes, `${id}: planes`);
    assert.deepEqual(spaces.map((x) => x.dice), planes.map((_, i) => dice[i + 1] ?? 0), `${id}: traffic dice`);
    assert.deepEqual(spaces.map((x) => x.curve), planes.map((_, i) => axis[i + 1] ?? null), `${id}: axis`);
    assert.ok(planes.reduce((a, b) => a + b) <= MAX_PLANES, `${id}: enough planes`);
    assert.ok(spaces.length - 1 <= 2 * LAST_ROUND, `${id}: within reach`);
  }
  assert.deepEqual([DEFAULT_FLIGHT, FLIGHTS[DEFAULT_FLIGHT].code], ['yul-green', 'YUL'], 'the first flight of the rulebook');
});

test('the numbers of the panel are those of the original', () => {
  assert.deepEqual([...TRAFFIC_DIE], [2, 3, 3, 4, 4, 5]);
  assert.deepEqual([MAX_PLANES, MAX_COFFEE, DICE, LAST_ROUND + 1], [12, 3, 4, 7]);
  const spaces = Object.entries(SLOTS).map(([id, { role, takes }]) => [id, role ?? 'both', takes?.join('/') ?? 'any'].join(' ')).sort();
  assert.deepEqual(spaces, [
    'axis-p pilot any', 'axis-c copilot any', 'engine-p pilot any', 'engine-c copilot any', 'radio-p pilot any', 'radio-c1 copilot any', 'radio-c2 copilot any',
    'gear-1 pilot 1/2', 'gear-2 pilot 3/4', 'gear-3 pilot 5/6', 'flaps-1 copilot 1/2', 'flaps-2 copilot 2/3', 'flaps-3 copilot 4/5', 'flaps-4 copilot 5/6',
    'brakes-1 pilot 2', 'brakes-2 pilot 4', 'brakes-3 pilot 6', 'coffee-1 both any', 'coffee-2 both any', 'coffee-3 both any',
    'fuel both any', 'intern-p pilot any', 'intern-c copilot any', 'ice-p1 pilot 2', 'ice-p2 pilot 3', 'ice-p3 pilot 4', 'ice-p4 pilot 5', 'ice-b1 both 2', 'ice-b2 both 3', 'ice-b3 both 4', 'ice-b4 both 5',
  ].sort());
  const extra = (id) => Object.keys(SLOTS).filter((slot) => isThere(start(1, id), slot) !== isThere(start(1), slot)).map((slot) => slot.replace(/-?[pbc]?\d?$/, '')).filter((x, i, all) => all.indexOf(x) === i);
  assert.deepEqual(['osl-green', 'atl-green', 'gig-yellow', 'kef-yellow', 'prg-yellow', 'hnd-red'].map(extra), [['fuel'], ['intern'], [], ['brakes', 'ice'], [], ['fuel', 'intern']], 'every flight has what it needs, and ice covers the brakes');
  assert.deepEqual([FUEL, IDLE_BURN, MAX_REROLLS, ICE_SPEED, ROUND_MS, RING], [20, 6, 3, 5, 60000, 20]);
  // Once around the ring, from the white space at the top: the online version numbers it 10, 11 ... 19, 0, 1 ... 9.
  assert.deepEqual(Array.from({ length: RING }, (_, wind) => windOf({ wind })), [3, 3, 2, 2, 1, 0, -1, -2, -2, -3, -3, -3, -2, -2, -1, 0, 1, 2, 2, 3]);
  assert.equal(WIND.length, RING / 2 + 1);
  // The markers begin between 4 and 5 and between 8 and 9, and end between 7 and 8 and behind 12. The one of the brakes is always behind the number of the brake.
  assert.deepEqual([holdUpTo(start()), oneUpTo(start()), holdUpTo(at(FULL)), oneUpTo(at(FULL))], [4, 8, 7, 12]);
  assert.deepEqual([0, 1, 2, 3].map((brakes) => stopUpTo(at({ brakes }))), [0, 2, 4, 6]);
  assert.deepEqual([0, 1, 2, 3, 4].map((brakes) => stopUpTo(at({ flight: 'kef-yellow', brakes }))), [0, 2, 3, 4, 5], 'on ice the marker stands behind the number of each pair');
});

// ---------------------------------------------------------------- setup and rolling

test('setup: the starting seat flies, the flight comes from a fixed list, nothing is rolled yet', () => {
  const s = start('a');
  assert.deepEqual([s.pilot, s.turn, s.phase, s.round, altitude(s), s.dice, s.flight], [0, 0, 'roll', 0, 6, [[], []], DEFAULT_FLIGHT]);
  assert.deepEqual([start(1, 'yul-green', 1).pilot, start(1, 'yul-green', 1).turn], [1, 1]);
  assert.deepEqual([s.gear, s.flaps, s.brakes, s.coffee, s.tilt, s.speed, s.pos, s.over, s.arrivals, s.asked], [[false, false, false], 0, 0, 0, 0, null, 0, null, [], null]);
  for (const id of Object.keys(FLIGHTS)) {
    const f = start(1, id), has = (...boards) => boards.some((board) => hasBoard(f, board));
    assert.deepEqual([f.flight, f.rerolls, f.phase], [id, 1, FLIGHTS[id].cards ? 'cards' : 'roll'], 'the first reroll lies at 6000 ft');
    assert.deepEqual([f.fuel, f.wind, [...f.interns].sort(), f.deadline, f.held, f.swap, f.cards, f.marks], [has('fuel', 'leak') ? 20 : null, has('wind') ? 0 : null, has('intern') ? [1, 2, 3, 4, 5, 6] : [], null, null, null, [], [[], []]], id);
  }
  const odd = [undefined, null, 'nope', '__proto__', 'constructor', 7, ['lhr-green'], {}];
  for (const x of odd) for (const options of [{ level: x }, { level: 'green', green: x }, { level: x, green: 'lhr-green' }, { level: x, [x]: x }]) assert.equal(setup({ seed: 'x', options }).flight, DEFAULT_FLIGHT);
  assert.equal(setup({ seed: 'x', options: { level: 'red', green: 'lhr-green', red: 'osl-red' } }).flight, 'osl-red', 'the airport of the chosen level');
  assert.equal(setup({ seed: 'x' }).flight, DEFAULT_FLIGHT, 'missing options are tolerated');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain JSON');
});

test('traffic die: falls at the start of a round for every sign on our space, and the plane goes where it says', () => {
  const seen = Array(7).fill(0), planes = ORIGINAL['hnd-green'].planes;
  for (let i = 0; i < 900; i++) {
    const s = start(`sky-${i}`, 'hnd-green');
    assert.deepEqual(s.arrivals.map((a) => a.space), s.arrivals.map((a) => a.value - 1), 'our own space counts as 1');
    assert.equal(s.arrivals.length, 2);
    assert.deepEqual(s.traffic, planes.map((n, space) => n + s.arrivals.filter((a) => a.space === space).length));
    for (const { value } of s.arrivals) seen[value]++;
  }
  for (const [value, sides] of [[1, 0], [2, 1], [3, 2], [4, 2], [5, 1], [6, 0]]) assert.ok(Math.abs(seen[value] / 1800 - sides / 6) < .05, `${value} came up ${seen[value]} times`);
  assert.deepEqual([start(1).arrivals, start(1).traffic], [[], ORIGINAL['yul-green'].planes], 'none without a sign');
  assert.deepEqual(start('x', 'hnd-green').arrivals, start('x', 'hnd-green').arrivals, 'the seed decides');
});

test('traffic die: again in every round we stay, not for a space we fly through, at most to the airport, and only while there are planes', () => {
  const next = (rest) => put(at({ flight: 'lhr-green', traffic: [0, 0, 0, 0, 0, 0], turn: 1, dice: [[], [3]], placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 }, ...rest }), 'axis-c');
  const stay = next({ arrivals: [{ value: 5, space: 4 }] });
  assert.deepEqual([stay.pos, stay.round, stay.arrivals.length, stay.traffic.reduce((a, b) => a + b)], [0, 1, 1, 1]);
  assert.deepEqual([next({ pos: 1 }).arrivals, next({ pos: 1 }).traffic], [[], [0, 0, 0, 0, 0, 0]], 'no sign on the second space');
  const through = next({ pos: 1, placed: { 'axis-p': 3, 'axis-c': 3, 'engine-p': 5 }, dice: [[], [5]] });
  assert.equal(through.arrivals.length, 0, 'the last die is still to come');
  const flown = put(at({ flight: 'lhr-green', traffic: [0, 0, 0, 0, 0, 0], pos: 1, turn: 1, dice: [[], [5]], placed: { 'axis-p': 3, 'axis-c': 3, 'engine-p': 5 } }), 'engine-c');
  assert.deepEqual([flown.pos, flown.round, flown.arrivals], [3, 1, []], 'the sign on the third space was only passed');
  for (let i = 0; i < 40; i++) { // from the fifth space the airport is the second: every number goes there
    const { arrivals, traffic } = next({ seed: `far-${i}`, pos: 4 });
    assert.deepEqual([arrivals.length, arrivals[0].space, traffic], [1, 5, [0, 0, 0, 0, 0, 1]]);
  }
  const full = next({ traffic: [0, 0, 3, 3, 3, 3] });
  assert.deepEqual([full.arrivals.map((a) => a.space), full.traffic], [[null], [0, 0, 3, 3, 3, 3]], 'all twelve are in the air');
  const over = next({ round: 5, pos: 4 });
  assert.deepEqual([over.over.reason, over.arrivals], ['short', []], 'nothing falls after the end');
});

test('roll: four dice each, once a round, in any order; placing waits for both', () => {
  const s = freeze(start('roll'));
  const a = freeze(act(s, { type: 'roll' }, 1));
  assert.deepEqual([a.rolled, a.phase, a.dice[0].length, a.dice[1].length], [[false, true], 'roll', 0, DICE]);
  assert.equal(act(a, { type: 'roll' }, 1), a, 'only once');
  assert.equal(act(a, { type: 'place', die: 0, slot: 'coffee-1', value: a.dice[1][0].value }, 1), a, 'the partner still looks at the board');
  const b = act(a, { type: 'roll' }, 0);
  assert.deepEqual([b.phase, b.turn, b.dice.map((d) => d.map((x) => x.id))], ['place', 0, [[0, 1, 2, 3], [0, 1, 2, 3]]]);
  assert.ok(b.dice.flat().every(({ value }) => Number.isInteger(value) && value >= 1 && value <= 6));
  assert.equal(act(b, { type: 'roll' }, 0), b);
});

test('rolls: the same for a seed, different for each seat, round and seed, and fair', () => {
  const values = (seed) => roll(start(seed)).dice.map((d) => d.map((x) => x.value).join(''));
  assert.deepEqual(values('a'), values('a'));
  const seen = new Set(), count = Array(7).fill(0);
  for (let i = 0; i < 1500; i++) for (const row of values(i)) { seen.add(row); for (const v of row) count[v]++; }
  assert.ok(seen.size > 1000, 'about 1290 different hands of four');
  for (let v = 1; v <= 6; v++) assert.ok(Math.abs(count[v] / 12000 - 1 / 6) < .015, `${v} came up ${count[v]} times`);
});

// ---------------------------------------------------------------- turns

test('turns: one die each, the pilot starts even rounds, the co-pilot odd ones, for both seats', () => {
  for (const pilot of [0, 1]) {
    const s = start('t', 'yul-green', pilot);
    assert.deepEqual(Array.from({ length: 7 }, (_, r) => starterOf(s, r)), [0, 1, 0, 1, 0, 1, 0].map((c) => (c ? 1 - pilot : pilot)));
    assert.deepEqual([roleOf(s, pilot), roleOf(s, 1 - pilot), seatOf(s, 'pilot')], ['pilot', 'copilot', pilot]);
  }
  let s = at({ dice: [[1, 2], [3, 4]] });
  assert.equal(act(s, { type: 'place', die: 0, slot: 'coffee-1', value: 3 }, 1), s, 'not your turn');
  s = put(s, 'coffee-1'); assert.equal(s.turn, 1);
  s = put(s, 'coffee-2'); assert.equal(s.turn, 0);
  const alone = put(at({ dice: [[1, 2], []] }), 'coffee-1');
  assert.equal(alone.turn, 0, 'a partner without dice is skipped');
});

test('a slot takes one die, of the right colour and number', () => {
  const s = at({ dice: [[2], [2]], placed: { 'radio-p': 4 } });
  const takes = (id) => [1, 2, 3, 4, 5, 6].filter((v) => accepts(s, seatOf(s, SLOTS[id].role ?? 'pilot'), id, v)).join('');
  assert.equal(takes('radio-p'), '', 'taken');
  for (const id of ['axis-p', 'axis-c', 'engine-p', 'engine-c', 'radio-c1', 'radio-c2', 'coffee-1', 'coffee-2', 'coffee-3']) assert.equal(takes(id), '123456', id);
  assert.deepEqual(['gear-1', 'gear-2', 'gear-3'].map(takes), ['12', '34', '56']);
  assert.deepEqual(['flaps-1', 'flaps-2', 'flaps-3', 'flaps-4'].map(takes), ['12', '', '', ''], 'in order');
  assert.deepEqual(['brakes-1', 'brakes-2', 'brakes-3'].map(takes), ['2', '', ''], 'in order');
  const lit = at({ gear: [true, false, true], flaps: 2, brakes: 1 });
  const again = (id) => [1, 2, 3, 4, 5, 6].filter((v) => accepts(lit, seatOf(lit, SLOTS[id].role), id, v)).join('');
  assert.deepEqual(['gear-1', 'gear-2', 'gear-3'].map(again), ['12', '34', '56'], 'gear that is out still takes a die');
  assert.deepEqual(['flaps-1', 'flaps-2', 'flaps-3', 'flaps-4'].map(again), ['12', '23', '45', ''], 'so do flaps');
  assert.deepEqual(['brakes-1', 'brakes-2', 'brakes-3'].map(again), ['', '4', ''], 'a brake does not');
  for (const [id, { role }] of Object.entries(SLOTS)) if (role) assert.equal(accepts(s, seatOf(s, role === 'pilot' ? 'copilot' : 'pilot'), id, 2), false, `${id} belongs to the ${role}`);
});

// ---------------------------------------------------------------- axis

test('axis: tilts by the difference towards the higher die and keeps the tilt', () => {
  const both = (p, c, tilt = 0) => put(put(at({ dice: [[p, 1], [c, 1]], tilt }), 'axis-p'), 'axis-c');
  assert.equal(put(at({ dice: [[6], [1, 1]] }), 'axis-p').tilt, 0, 'one die alone does nothing');
  assert.deepEqual([both(3, 3).tilt, both(3, 5).tilt, both(5, 4).tilt], [0, 2, -1]);
  assert.deepEqual([both(4, 3, 2).tilt, both(1, 3, -2).tilt], [1, 0], 'counted from where it was');
  for (const [p, c, tilt] of [[1, 4, 0], [6, 1, 0], [3, 4, 2], [4, 3, -2]]) assert.deepEqual(both(p, c, tilt).over, { won: false, reason: 'spin' }, `${p}, ${c} from ${tilt}`);
  assert.equal(both(1, 3).over, null, `${MAX_TILT} marks are still fine`);
});

// ---------------------------------------------------------------- engines

test('engines: the markers decide between staying, one space and two', () => {
  const s = at();
  assert.deepEqual([holdUpTo(s), oneUpTo(s)], [4, 8]);
  assert.deepEqual([2, 4, 5, 8, 9, 12].map((v) => spacesFor(s, v)), [0, 0, 1, 1, 2, 2]);
  const full = at(FULL);
  assert.deepEqual([holdUpTo(full), oneUpTo(full)], [7, 12]);
  assert.deepEqual([7, 8, 12].map((v) => spacesFor(full, v)), [0, 1, 1]);
  const go = (p, c, rest = {}) => put(at({ dice: [[6, 1], [c, 1]], turn: 1, placed: { 'engine-p': p }, ...rest }), 'engine-c');
  assert.deepEqual([go(2, 2), go(2, 3), go(4, 5)].map((r) => [r.speed, r.pos, r.last.moved, r.over]), [[4, 0, 0, null], [5, 1, 1, null], [9, 2, 2, null]]);
});

test('engines: leaving a space with a plane is a collision, arriving in one is not', () => {
  const go = (traffic, p, c, pos = 0) => put(at({ dice: [[6, 1], [c, 1]], turn: 1, placed: { 'engine-p': p }, traffic, pos }), 'engine-c');
  assert.deepEqual(go([1, 0, 0], 2, 3).over, { won: false, reason: 'collision' });
  assert.deepEqual([go([0, 2, 0], 2, 3).over, go([0, 2, 0], 2, 3).pos], [null, 1]);
  const second = go([0, 1, 0, 0], 5, 5);
  assert.deepEqual([second.over.reason, second.pos, second.last.moved], ['collision', 1, 1], 'moved one space, hit in the second');
  assert.equal(go([1, 0, 0], 2, 2).over, null, 'staying is safe');
});

test('engines: flying past the airport loses, waiting there does not', () => {
  const go = (p, c, pos) => put(at({ dice: [[6, 1], [c, 1]], turn: 1, placed: { 'engine-p': p }, pos }), 'engine-c');
  assert.equal(go(2, 3, 6).over.reason, 'overshoot');
  assert.deepEqual([go(5, 5, 5).over.reason, go(5, 5, 5).pos], ['overshoot', 6]);
  assert.equal(go(2, 2, 6).over, null);
  assert.equal(go(5, 5, 4).over, null);
});

test('curves: a space with a curve is only left with the axis in one of its positions, and so is the one flown through', () => {
  const go = (pos, tilt, p, c, rest = {}) => put(at({ flight: 'hnd-green', traffic: Array(8).fill(0), pos, tilt, turn: 1, dice: [[6, 1], [c, 1]], placed: { 'engine-p': p }, ...rest }), 'engine-c');
  const allowed = (pos) => [-2, -1, 0, 1, 2].filter((tilt) => !go(pos, tilt, 2, 3).over);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(allowed), [[-2, -1, 0, 1, 2], [-2, -1, 0, 1, 2], [-1, 0], [-2, -1, 0, 1, 2], [-2, -1], [-2, -1, 0], [-2, -1, 0, 1, 2]]);
  assert.deepEqual([go(2, 1, 2, 3).over, go(2, 1, 2, 3).pos], [{ won: false, reason: 'curve' }, 2]);
  assert.deepEqual([go(2, 1, 2, 2).over, go(4, 2, 1, 1).over], [null, null], 'staying needs nothing');
  assert.deepEqual([go(1, 1, 2, 3).over, go(1, 1, 2, 3).pos], [null, 2], 'nor does arriving');
  assert.deepEqual([go(1, 1, 5, 5).over.reason, go(1, 1, 5, 5).pos, go(1, 0, 5, 5).pos], ['curve', 2, 3], 'flown through');
  assert.deepEqual([go(4, 0, 5, 5).over.reason, go(4, -1, 5, 5).pos], ['curve', 6], 'both spaces count');
  assert.equal(go(2, 1, 2, 3, { traffic: [0, 0, 1, 0, 0, 0, 0, 0] }).over.reason, 'curve', 'the curve comes before the plane');
  // The axis counts as it is when the engines work: a die that lies on the axis alone has not moved it yet.
  const early = go(2, 1, 2, 3, { placed: { 'engine-p': 2, 'axis-p': 3 } });
  assert.equal(early.over.reason, 'curve');
});

// ---------------------------------------------------------------- radio, switches, coffee

test('radio: sends away one plane at the distance of the die, 1 is our own space', () => {
  const s = at({ dice: [[1, 4], [3, 6]], traffic: [0, 2, 0, 1, 2, 1, 1], pos: 1 });
  const a = put(s, 'radio-p');
  assert.deepEqual([a.traffic, a.last.cleared], [[0, 1, 0, 1, 2, 1, 1], 1]);
  const b = put(a, 'radio-c1');
  assert.deepEqual([b.traffic, b.last.cleared], [[0, 1, 0, 0, 2, 1, 1], 3]);
  assert.deepEqual([put(b, 'coffee-1', 1).turn, put(b, 'radio-p', 1)], [1, b], 'the pilot has one radio');
  const c = put(put(b, 'coffee-1', 1), 'radio-c2', 1);
  assert.deepEqual([c.traffic, c.last.cleared], [b.traffic, 6].map((x, i) => (i ? 6 : [0, 1, 0, 0, 2, 1, 0])), 'the co-pilot has two');
  const miss = put(at({ dice: [[2], [1]], traffic: [1, 0, 1] }), 'radio-p');
  assert.deepEqual([miss.traffic, miss.last.cleared], [[1, 0, 1], null]);
  assert.deepEqual(put(at({ dice: [[6], [1]], traffic: [0, 0, 1], pos: 1 }), 'radio-p').traffic, [0, 0, 1], 'beyond the airport');
});

test('gear: any order, each switch moves the first marker once', () => {
  let s = at({ dice: [[6, 1, 5], [1, 1, 1]] });
  s = put(s, 'gear-3'); assert.deepEqual([s.gear, holdUpTo(s), s.last.on], [[false, false, true], 5, true]);
  s = put(s, 'coffee-1');
  assert.equal(put(s, 'gear-2', 1), s, 'a 1 does not fit 3 4');
  s = put(s, 'gear-1', 1); assert.deepEqual([s.gear, holdUpTo(s)], [[true, false, true], 6]);
  const lit = put(at({ dice: [[1], [1]], gear: [true, false, false] }), 'gear-1');
  assert.deepEqual([lit.gear, lit.last.on], [[true, false, false], false], 'a switch that is on stays on');
});

test('flaps: strictly in order, each moves the second marker', () => {
  let s = at({ dice: [[1, 1, 1, 1], [2, 3, 5, 6]], turn: 1 });
  assert.equal(put(s, 'flaps-2'), s); assert.equal(put(s, 'flaps-3', 2), s);
  for (const [slot, die] of [['flaps-1', 0], ['flaps-2', 1], ['flaps-3', 2], ['flaps-4', 3]]) {
    s = put(s, slot, die); assert.equal(s.last.on, true, slot);
    if (s.turn === 0) s = { ...s, turn: 1 };
  }
  assert.deepEqual([s.flaps, oneUpTo(s)], [4, 12]);
  assert.equal(put(at({ dice: [[1], [1]], turn: 1, flaps: 1 }), 'flaps-1').flaps, 1, 'again on the first: nothing');
});

test('brakes: 2, 4, 6 in order', () => {
  let s = at({ dice: [[4, 2, 6], [1, 1, 1]] });
  assert.equal(put(s, 'brakes-2'), s); assert.equal(put(s, 'brakes-3', 2), s);
  assert.equal(act(s, { type: 'place', die: 0, slot: 'brakes-1', value: 4 }), s);
  const powers = [stopUpTo(s)];
  for (const [slot, die] of [['brakes-1', 1], ['brakes-2', 0], ['brakes-3', 2]]) { s = { ...put(s, slot, die), turn: 0 }; powers.push(stopUpTo(s)); }
  assert.deepEqual(powers, [0, 2, 4, 6]);
  const out = at({ dice: [[2], [1]], brakes: 1 });
  assert.equal(put(out, 'brakes-1'), out, 'a brake that is out takes no second die');
});

test('coffee: at most three, each changes a die by one, never past 1 or 6', () => {
  let s = at({ dice: [[5, 5], [5, 5]] });
  s = put(s, 'coffee-1'); s = put(s, 'coffee-3');
  assert.equal(s.coffee, 2);
  assert.equal(put(s, 'coffee-3', 1), s, 'that cup is taken');
  s = put(s, 'coffee-2', 1); assert.deepEqual([s.coffee, s.last.on], [3, true]);
  s = put(at({ coffee: 3 }), 'coffee-1'); assert.deepEqual([s.coffee, s.last.on], [MAX_COFFEE, false], 'a fourth is lost');
  const two = at({ dice: [[4, 1], [1, 1]], coffee: 2 });
  const value = (v) => act(two, { type: 'place', die: 0, slot: 'axis-p', value: v });
  assert.deepEqual([2, 3, 4, 5, 6].map((v) => [value(v).coffee, value(v).placed['axis-p'].value, value(v).last.cups]), [[0, 2, 2], [1, 3, 1], [2, 4, 0], [1, 5, 1], [0, 6, 2]]);
  assert.equal(value(1), two, 'three cups away');
  const low = at({ dice: [[1], [1]], coffee: 3 });
  for (const v of [0, -1, 7]) assert.equal(act(low, { type: 'place', die: 0, slot: 'axis-p', value: v }), low);
  assert.equal(act(low, { type: 'place', die: 0, slot: 'brakes-1', value: 2 }).brakes, 1, 'the changed number counts for the slot');
});

// ---------------------------------------------------------------- rerolls

test('reroll: one token lets both roll any of their remaining dice again, once and in one go', () => {
  const s = freeze({ ...roll(start('again')), rerolls: 1 });
  const a = freeze(act(s, { type: 'reroll', dice: [2, 0] }, 1)); // out of turn is fine
  assert.deepEqual([a.rerolls, a.asked, a.turn, a.last.used, a.last.count], [0, 0, 0, true, 2]);
  assert.deepEqual([a.dice[1][1], a.dice[1][3]], [s.dice[1][1], s.dice[1][3]], 'only the chosen dice');
  assert.deepEqual([a.dice[1].map((d) => d.n), a.dice[0]], [[1, 0, 1, 0], s.dice[0]]);
  for (const [action, seat] of [[{ type: 'reroll', dice: [1] }, 1], [{ type: 'place', die: 0, slot: 'coffee-1', value: a.dice[0][0].value }, 0]]) assert.equal(act(a, action, seat), a, 'first the partner answers');
  const b = freeze(act(a, { type: 'reroll', dice: [3] }, 0));
  assert.deepEqual([b.rerolls, b.asked, b.turn, b.last.used, b.last.count, b.dice[0].map((d) => d.n)], [0, null, 0, false, 1, [0, 0, 0, 1]], 'and it is the same player\'s turn as before');
  for (const seat of [0, 1]) assert.equal(act(b, { type: 'reroll', dice: [1] }, seat), b, 'that was all');
  assert.notEqual(act(b, { type: 'place', die: 0, slot: 'coffee-1', value: b.dice[0][0].value }, 0), b);
  const keep = act(a, { type: 'reroll', dice: [] }, 0);
  assert.deepEqual([keep.asked, keep.dice, keep.last.count], [null, a.dice, 0], 'the partner may keep everything');
  const both = act(act(freeze({ ...b, rerolls: 1 }), { type: 'reroll', dice: [] }, 0), { type: 'reroll', dice: [2] }, 1);
  assert.deepEqual([both.rerolls, both.dice[0], both.dice[1].map((d) => d.n)], [0, b.dice[0], [1, 0, 2, 0]], 'a second one works the same way, also for the partner alone');
});

test('reroll: a partner without dice is not asked, one without dice may still use the token for the other', () => {
  const s = at({ rerolls: 1, dice: [[], [3, 4]], turn: 1 });
  const mine = act(s, { type: 'reroll', dice: [1] }, 1);
  assert.deepEqual([mine.asked, mine.rerolls, mine.dice[1][1].n], [null, 0, 1]);
  const theirs = act(s, { type: 'reroll', dice: [] }, 0);
  assert.deepEqual([theirs.asked, theirs.rerolls], [1, 0]);
  const nobody = act(s, { type: 'reroll', dice: [] }, 1);
  assert.equal(nobody, s, 'a token is not spent when nobody would roll');
});

test('reroll: needs a token, own unplaced dice, and a round that has begun', () => {
  const none = freeze({ ...roll(start('no')), rerolls: 0 });
  assert.equal(act(none, { type: 'reroll', dice: [0] }, 0), none);
  const s = freeze({ ...none, rerolls: 1, dice: [hand(1, 2).slice(1), hand(3)] });
  for (const dice of [[0], [2], [4], [-1], ['1'], [null], [1, 1], [1, 0], 1, '1', null, undefined, {}, { length: 1, 0: 1 }]) assert.equal(act(s, { type: 'reroll', dice }, 0), s, JSON.stringify(dice));
  const before = start('early');
  assert.equal(act(before, { type: 'reroll', dice: [0] }, 0), before);
  const half = act(before, { type: 'roll' }, 0);
  assert.equal(act(half, { type: 'reroll', dice: [0] }, 0), half, 'the partner still thinks');
  const seen = new Set();
  for (let i = 0; i < 80; i++) seen.add(act(freeze({ ...roll(start(i)), rerolls: 1 }), { type: 'reroll', dice: [0] }, 0).dice[0][0].value);
  assert.equal(seen.size, 6, 'any number can come up');
});

test('rerolls arrive with the altitudes of the track', () => {
  for (const [flight, { level }] of Object.entries(FLIGHTS)) for (let round = 0; round < LAST_ROUND - 1; round++) {
    const s = put(at({ flight, traffic: FLIGHTS[flight].spaces.map(() => 0), round, turn: 1, dice: [[], [3]], placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 }, rerolls: 0 }), 'axis-c');
    assert.deepEqual([s.round, s.rerolls], [round + 1, REROLLS[level].includes(altitude(s) * 1000) ? 1 : 0], `${flight} at ${altitude(s)}`);
  }
});

// ---------------------------------------------------------------- the end of a round

const lastDie = (rest) => at({ turn: 1, dice: [[], [3]], placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 }, ...rest });

test('end of a round: down a thousand feet, dice stay on the panel until their owner rolls', () => {
  const s = freeze(put(lastDie({ round: 2, coffee: 2, speed: 2, tilt: 0 }), 'axis-c'));
  assert.deepEqual([s.round, altitude(s), s.phase, s.turn, s.rolled, s.coffee, Object.keys(s.placed).length], [3, 3, 'roll', 1, [false, false], 2, 4]);
  const a = act(s, { type: 'roll' }, 0);
  assert.deepEqual([Object.keys(a.placed), a.speed, a.dice[0].length, a.dice[1].length], [['engine-c', 'axis-c'], null, 4, 0]);
  const b = act(a, { type: 'roll' }, 1);
  assert.deepEqual([b.placed, b.phase, b.turn], [{}, 'place', 1]);
});

test('an empty axis or engine at the end of a round loses', () => {
  for (const [missing, reason] of [['axis-p', 'axis'], ['engine-p', 'engines'], ['engine-c', 'engines']]) {
    const placed = { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 };
    delete placed[missing];
    assert.deepEqual(put(lastDie({ placed }), 'axis-c').over, { won: false, reason }, missing);
  }
  assert.equal(put(lastDie({}), 'radio-c1').over.reason, 'axis', 'the co-pilot forgot');
});

test('0 ft away from the airport is a crash, at the airport the last round begins', () => {
  assert.deepEqual([put(lastDie({ round: 5, pos: 5 }), 'axis-c').over, put(lastDie({ round: 5, pos: 5 }), 'axis-c').round], [{ won: false, reason: 'short' }, 6]);
  const there = put(lastDie({ round: 5, pos: 6 }), 'axis-c');
  assert.deepEqual([there.over, there.round, altitude(there)], [null, 6, 0]);
});

// ---------------------------------------------------------------- the last round

test('last round: the brakes hold up to 2, 4 and 6, and the plane does not move', () => {
  const go = (p, c, brakes) => put(at({ ...FULL, brakes, round: 6, pos: 6, turn: 1, dice: [[1], [c, 1]], placed: { 'engine-p': p } }), 'engine-c');
  for (const [p, c, brakes, lost] of [[1, 1, 0, true], [1, 1, 1, false], [1, 2, 1, true], [1, 2, 2, false], [2, 2, 2, false], [2, 3, 2, true], [2, 3, 3, false], [3, 3, 3, false], [3, 4, 3, true], [6, 6, 3, true]]) {
    const s = go(p, c, brakes);
    assert.deepEqual([s.over?.reason ?? null, s.pos, s.speed], [lost ? 'overrun' : null, 6, p + c], `speed ${p + c}, brakes ${brakes * 2}`);
  }
});

test('landing: everything has to be right', () => {
  const land = (rest = {}, value = 3) => { const s = at({ ...FULL, round: 6, pos: 6, turn: 1, dice: [[], [value]], placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 2 }, speed: 3, ...rest }); return put(s, 'axis-c'); };
  assert.deepEqual(land().over, { won: true, reason: 'landed' });
  assert.equal(isOver(land()), true);
  assert.deepEqual(land({ traffic: [0, 0, 0, 0, 0, 0, 1] }).over, { won: false, reason: 'traffic' });
  for (const gear of [[false, true, true], [true, false, true], [true, true, false]]) assert.deepEqual(land({ gear }).over, { won: false, reason: 'gear' });
  assert.deepEqual(land({ flaps: 3 }).over, { won: false, reason: 'flaps' });
  assert.deepEqual([land({}, 4).over.reason, land({}, 1).over.reason, land({ tilt: 1 }, 2).over.reason], ['tilt', 'tilt', 'landed']);
  const over = land();
  for (const action of [{ type: 'roll' }, { type: 'reroll', dice: [0] }, { type: 'reroll', dice: [] }, { type: 'place', die: 0, slot: 'coffee-1', value: 3 }]) for (const seat of [0, 1]) assert.equal(act(over, action, seat), over, 'nothing moves after the end');
});

// ---------------------------------------------------------------- the extra boards

test('kerosene: a die of any number from either of us burns that much at once, and a round without one costs six', () => {
  const s = at({ flight: 'osl-green', dice: [[3, 1], [6, 1]] });
  const a = put(s, 'fuel');
  assert.deepEqual([s.fuel, a.fuel, a.last.burnt, a.turn], [20, 17, 3, 1]);
  assert.equal(put(a, 'fuel'), a, 'one die in a round');
  assert.equal(put({ ...s, turn: 1 }, 'fuel').fuel, 14, 'the co-pilot can do it as well');
  assert.deepEqual([put(at({ flight: 'osl-green', fuel: 3 }), 'fuel').fuel, put(at({ flight: 'osl-green', fuel: 3 }), 'fuel').over], [0, null], '0 is still flying');
  assert.deepEqual(put(at({ flight: 'osl-green', fuel: 2 }), 'fuel').over, { won: false, reason: 'fuel' });
  const end = (rest) => put(lastDie({ flight: 'osl-green', ...rest }), 'axis-c');
  assert.deepEqual([end({}).fuel, end({ placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1, fuel: 1 } }).fuel], [14, 20], 'at the end of the round, unless a die lies there');
  assert.deepEqual([end({ fuel: 6 }).fuel, end({ fuel: 6 }).over, end({ fuel: 5 }).over], [0, null, { won: false, reason: 'fuel' }]);
  const land = (fuel, placed = {}) => put(at({ ...FULL, flight: 'osl-green', round: 6, pos: 7, turn: 1, dice: [[], [3]], fuel, speed: 3, placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 2, ...placed } }), 'axis-c').over;
  assert.deepEqual([land(6), land(5), land(0, { fuel: 2 })], [{ won: true, reason: 'landed' }, { won: false, reason: 'fuel' }, { won: true, reason: 'landed' }], 'in the last round too');
  assert.equal(accepts(at(), 0, 'fuel', 3), false, 'only on flights with the board');
  assert.equal(end({ round: 5, pos: 3, fuel: 2 }).over.reason, 'short', 'the altitude comes before the kerosene');
});

test('kerosene leak: the difference of the engines and one more, before the plane moves, and nothing else', () => {
  const go = (p, c, rest = {}) => put(at({ flight: 'prg-yellow', turn: 1, dice: [[1, 1], [c, 1]], placed: { 'engine-p': p }, ...rest }), 'engine-c');
  assert.deepEqual([go(6, 3).fuel, go(6, 3).last.burnt], [16, 4], 'the example of the booklet');
  assert.deepEqual([go(2, 2).fuel, go(1, 6).fuel, go(6, 1).fuel], [19, 14, 14]);
  assert.deepEqual([go(4, 4, { fuel: 1 }).fuel, go(4, 4, { fuel: 1 }).over, go(4, 5, { fuel: 1 }).over], [0, null, { won: false, reason: 'fuel' }]);
  assert.equal(go(4, 6, { fuel: 1, traffic: [1, 0, 0, 0, 0, 0, 0, 0] }).over.reason, 'fuel', 'before anything else happens');
  assert.equal(accepts(go(2, 2), 0, 'fuel', 1), false, 'no die goes there');
  assert.equal(put(lastDie({ flight: 'prg-yellow' }), 'axis-c').fuel, 20, 'and an end of a round costs nothing');
  const last = go(1, 3, { ...FULL, round: 6, pos: 7 });
  assert.deepEqual([last.fuel, last.over], [17, null], 'the last round leaks as well');
  assert.equal(go(1, 3, { ...FULL, round: 6, pos: 7, fuel: 2 }).over.reason, 'fuel');
});

test('intern: my die takes the next number from my side, and I put it down in the same turn', () => {
  const s = at({ flight: 'atl-green', interns: [4, 2, 6, 1, 5, 3], dice: [[1, 4], [6, 3]] });
  assert.deepEqual([internFor(s, 'pilot'), internFor(s, 'copilot')], [4, 3]);
  assert.equal(put(s, 'intern-p', 1), s, 'not with the number itself');
  assert.deepEqual([1, 2, 3, 4, 5, 6].filter((v) => accepts(s, 1, 'intern-c', v)), [1, 2, 4, 5, 6]);
  assert.equal(accepts(s, 0, 'intern-c', 1), false, 'each has a side');
  const a = freeze(put(s, 'intern-p'));
  assert.deepEqual([a.interns, a.held, a.turn, a.last.token], [[2, 6, 1, 5, 3], { seat: 0, kind: 'intern', value: 4 }, 0, 4]);
  for (const [action, seat] of [[{ type: 'place', die: 1, slot: 'radio-p', value: 4 }, 0], [{ type: 'place', die: 0, slot: 'radio-c1', value: 6 }, 1], [{ type: 'place', die: HELD, slot: 'radio-c1', value: 4 }, 1], [{ type: 'leave', die: HELD }, 1], [{ type: 'leave', die: 1 }, 0]]) assert.equal(act(a, action, seat), a, 'first the number');
  const b = settle(a, 'gear-2');
  assert.deepEqual([b.gear, b.held, b.turn, b.placed['gear-2'], b.last.by], [[false, true, false], null, 1, { seat: 0, die: HELD, value: 4, by: 'intern' }, 'intern'], 'it works like a die, and then it is the other one\'s turn');
  const c = settle(put(b, 'intern-c'), 'radio-c1');
  assert.deepEqual([c.interns, c.turn], [[2, 6, 1, 5], 0], 'the co-pilot takes from the other end');
  assert.equal(put(c, 'intern-p', 1, 4), c, 'once in a round');
});

test('intern: no coffee for the number and none from it, but it may be left, and all six have to be trained', () => {
  const a = freeze({ ...put(at({ flight: 'atl-green', interns: [4, 2, 6], dice: [[1, 4], [6]] }), 'intern-p'), coffee: 3 });
  assert.equal(settle(a, 'coffee-1'), a);
  for (const v of [3, 5]) assert.equal(settle(a, 'radio-p', v), a);
  assert.equal(settle(a, 'axis-c'), a, 'on my side only');
  const left = act(a, { type: 'leave', die: HELD }, 0);
  assert.deepEqual([left.held, left.interns, left.turn, left.last.type], [null, [2, 6], 1, 'leave']);
  const none = at({ flight: 'atl-green', interns: [] });
  assert.deepEqual([accepts(none, 0, 'intern-p', 1), accepts(none, 1, 'intern-c', 1)], [false, false]);
  const one = at({ flight: 'atl-green', interns: [5], dice: [[1], [1]] });
  assert.equal(accepts(settle(put(one, 'intern-p'), 'radio-p'), 1, 'intern-c', 1), false, 'the last one is gone for both');
  const land = (interns) => put(at({ ...FULL, flight: 'atl-green', round: 6, pos: 7, turn: 1, dice: [[], [3]], interns, speed: 3, placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 2 } }), 'axis-c').over;
  assert.deepEqual([land([]), land([3])], [{ won: true, reason: 'landed' }, { won: false, reason: 'intern' }]);
  const seen = new Set(Array.from({ length: 200 }, (_, i) => start(`tokens-${i}`, 'atl-green').interns.join('')));
  assert.ok(seen.size > 150, 'in any order');
});

test('wind: the nose turns by the tilt right after the axis, and the number it points at is added to the engines', () => {
  const turn = (p, c, rest = {}) => put(at({ flight: 'gig-yellow', turn: 1, dice: [[1, 1], [c, 1]], placed: { 'axis-p': p }, ...rest }), 'axis-c');
  assert.deepEqual([turn(3, 5).wind, turn(5, 3).wind, windOf(turn(5, 3))], [2, 18, 2], 'to the right for the co-pilot, to the left for the pilot');
  assert.deepEqual([turn(3, 2, { tilt: -1 }).tilt, turn(3, 2, { tilt: -1 }).wind], [-2, 18], 'one mark moved, but two off centre: two spaces, as in the example of the booklet');
  assert.deepEqual([turn(3, 3, { tilt: 1, wind: 19 }).wind, turn(3, 3, { wind: 7 }).wind], [0, 7], 'also if the axis did not move');
  const go = (p, c, rest = {}) => put(at({ flight: 'gig-yellow', turn: 1, dice: [[1, 1], [c, 1]], placed: { 'engine-p': p }, ...rest }), 'engine-c');
  const example = go(4, 4, { wind: 18 });
  assert.deepEqual([example.speed, example.pos], [10, 2], 'eight and a wind of two: two spaces instead of one');
  assert.deepEqual([go(1, 1, { wind: 10 }).speed, go(1, 1, { wind: 10 }).pos, go(6, 6).speed], [-1, 0, 15]);
  const last = (wind, p, c) => go(p, c, { ...FULL, round: 6, pos: 6, wind }).over?.reason ?? null;
  assert.deepEqual([last(0, 1, 2), last(0, 2, 2), last(10, 4, 5), last(10, 5, 5)], [null, 'overrun', null, 'overrun'], 'in the last round too');
});

test('ice brakes: two of the same number in the same round, 2 3 4 5 in order, the upper one from the pilot', () => {
  const ice = (rest) => at({ flight: 'kef-yellow', ...rest });
  assert.deepEqual(['brakes-1', 'ice-p1', 'ice-b1'].map((id) => accepts(ice(), 0, id, 2)), [false, true, true]);
  assert.deepEqual(['ice-p1', 'ice-b1', 'ice-b2'].map((id) => accepts(ice(), 1, id, 2)), [false, true, false], 'either of us below');
  assert.deepEqual(['ice-p2', 'ice-b2'].map((id) => accepts(ice(), 0, id, 3)), [false, false], 'one after the other');
  let s = put(ice({ dice: [[2, 3, 1], [2, 3, 1]] }), 'ice-p1');
  assert.deepEqual([s.brakes, stopUpTo(s), s.last.on], [0, 0, false], 'one alone does nothing');
  s = put(s, 'ice-b1');
  assert.deepEqual([s.brakes, stopUpTo(s), s.last.on], [1, 2, true]);
  s = put(put(s, 'ice-b2', 1), 'ice-p2', 1);
  assert.deepEqual([s.brakes, s.turn], [1, 1], 'the upper one is the pilot\'s');
  s = put({ ...s, turn: 0, dice: [hand(3), hand(1)] }, 'ice-p2');
  assert.deepEqual([s.brakes, stopUpTo(s)], [2, 3], 'more than one in a round');
  // One that finds no partner in its round is lost.
  let lost = put(at({ flight: 'kef-yellow', turn: 1, dice: [[], [3]], brakes: 1, placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1, 'ice-p2': 3 } }), 'axis-c');
  assert.deepEqual([lost.round, lost.brakes], [1, 1]);
  lost = roll(lost);
  assert.deepEqual([lost.placed, accepts(lost, 1, 'ice-b2', 3)], [{}, true]);
  const last = (p, c, brakes) => put(at({ ...FULL, flight: 'kef-yellow', brakes, round: 6, pos: 5, turn: 1, dice: [[1], [c, 1]], placed: { 'engine-p': p } }), 'engine-c').over?.reason ?? null;
  assert.deepEqual([last(2, 3, 4), last(3, 3, 4), last(2, 3, 3)], [null, 'overrun', null], 'the speed has to stay below the marker behind the 5, which may still get there');
  const land = (brakes) => put(at({ ...FULL, flight: 'kef-yellow', brakes, round: 6, pos: 5, turn: 1, dice: [[], [3]], speed: 5, placed: { 'axis-p': 3, 'engine-p': 2, 'engine-c': 3 } }), 'axis-c').over;
  assert.deepEqual([land(4), land(3)], [{ won: true, reason: 'landed' }, { won: false, reason: 'ice' }]);
});

test('real time: a minute from the moment both have their dice, then the round ends as it stands', () => {
  let s = take(start('clock', 'pbh-red'), 'control', 'mastery');
  s = freeze(act(s, { type: 'roll' }, 0, 5000));
  assert.deepEqual([s.deadline, s.dice, s.rolled], [null, [[], []], [true, false]], 'nobody sees dice before the clock runs');
  s = freeze(act(s, { type: 'roll' }, 1, 9000));
  assert.deepEqual([s.deadline, s.dice.map((d) => d.length), s.phase], [69000, [4, 4], 'place']);
  for (const now of [0, 9000, 68999, undefined, NaN]) assert.equal(reduce(s, { type: 'time' }, { seat: 0, now }), s, 'not yet');
  const go = { type: 'place', die: 0, slot: 'coffee-1', value: s.dice[0][0].value };
  assert.notEqual(act(s, go, 0, 68999), s);
  for (const action of [go, { type: 'reroll', dice: [0] }]) assert.equal(act(s, action, 0, 69000), s, 'too late');
  assert.deepEqual([act(s, { type: 'time' }, 1, 69000).over, act(s, { type: 'time' }, 0, 1e9).over], Array(2).fill({ won: false, reason: 'time' }), 'without axis and engines it is lost');
  const near = at({ flight: 'pbh-red', deadline: 100, dice: [[1, 2], [3]], placed: { 'axis-p': 3, 'axis-c': 3, 'engine-p': 1, 'engine-c': 1 }, asked: 1, cards: ['control', 'mastery'] });
  const next = act(near, { type: 'time' }, 1, 100);
  assert.deepEqual([next.over, next.round, next.dice, next.asked, next.deadline, next.fuel, next.phase], [null, 1, [[], []], null, null, 14, 'roll'], 'what lay in the trays does not count, and the round costs what it costs');
  assert.equal(act({ ...near, placed: { 'axis-p': near.placed['axis-p'], 'axis-c': near.placed['axis-c'] } }, { type: 'time' }, 1, 100).over.reason, 'time');
  assert.equal(put(at({ flight: 'pbh-red', deadline: 100, turn: 1, dice: [[], [3]], placed: { 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 } }), 'axis-c').deadline, null, 'a round that is done stops the clock');
  assert.equal(roll(start(1)).deadline, null, 'no clock on other flights');
});

// ---------------------------------------------------------------- ability cards

test('cards: the flight begins when both have marked the same ones, and only then the traffic die falls', () => {
  let s = freeze(start('cards', 'tgu-yellow'));
  assert.deepEqual([s.phase, s.arrivals, act(s, { type: 'roll' }, 0)], ['cards', [], s]);
  const pick = (seat, card) => { s = freeze(act(s, { type: 'card', card }, seat)); };
  pick(0, 'mastery'); pick(1, 'control'); pick(1, 'together');
  assert.deepEqual([s.marks, s.phase, s.last], [[['mastery'], ['control', 'together']], 'cards', { n: 3, type: 'card', seat: 1, card: 'together', on: true }]);
  pick(1, 'mastery');
  assert.deepEqual(s.marks[1], ['together', 'mastery'], 'one too many, and the first mark goes');
  pick(1, 'together'); pick(1, 'control'); pick(0, 'control');
  assert.deepEqual([s.phase, s.cards, s.arrivals.length, s.turn], ['roll', ['mastery', 'control'], 3, 0]);
  for (const card of ['mastery', 'nope', '__proto__', null, 3, ['mastery']]) { assert.equal(act(s, { type: 'card', card }, 0), s); const t = start(1, 'tgu-yellow'); if (card !== 'mastery') assert.equal(act(t, { type: 'card', card }, 0), t); }
  const one = take(start(1, 'kef-yellow'), 'adaptation');
  assert.deepEqual([one.cards, one.phase], [['adaptation'], 'roll']);
  assert.deepEqual([...CARDS].sort(), ['adaptation', 'anticipation', 'control', 'mastery', 'synchronisation', 'together']);
});

test('Anticipation: whoever starts the round may roll one die again before their first one', () => {
  for (const round of [0, 1]) {
    const s = freeze({ ...roll({ ...start('early'), round }), cards: ['anticipation'], round, turn: round }), first = round;
    assert.equal(act(s, { type: 'again', die: 2 }, 1 - first), s, 'only the first player');
    const a = freeze(act(s, { type: 'again', die: 2 }, first));
    assert.deepEqual([a.dice[first].map((d) => d.n), a.spent, a.turn, a.last], [[0, 0, 1, 0], ['anticipation'], first, { n: s.last.n + 1, type: 'again', seat: first }]);
    assert.equal(act(a, { type: 'again', die: 1 }, first), a, 'one die');
    const placed = put(s, 'coffee-1');
    assert.equal(act({ ...placed, turn: first }, { type: 'again', die: 1 }, first).last.type, 'place', 'not after the first die');
  }
  assert.deepEqual(put(lastDie({ cards: ['anticipation'], spent: ['anticipation'] }), 'axis-c').spent, [], 'again in the next round');
  const bare = freeze(roll(start('early')));
  for (const type of ['again', 'flip', 'swap']) assert.equal(act(bare, { type, die: 0 }, 0), bare, 'not without the card');
});

test('Adaptation: once in the flight each of us turns a die upside down', () => {
  const s = at({ cards: ['adaptation'], dice: [[1, 5], [2, 4]] });
  const a = freeze(act(s, { type: 'flip', die: 1 }, 0));
  assert.deepEqual([a.dice[0].map((d) => d.value), a.flipped, a.turn, a.coffee], [[1, 2], [true, false], 0, 0]);
  assert.equal(act(a, { type: 'flip', die: 0 }, 0), a);
  assert.equal(act(a, { type: 'flip', die: 0 }, 1), a, 'in your own turn');
  const b = act(put(a, 'coffee-1'), { type: 'flip', die: 0 }, 1);
  assert.deepEqual([b.dice[1].map((d) => d.value), b.flipped], [[5, 4], [true, true]]);
  assert.deepEqual(put(lastDie({ cards: ['adaptation'], flipped: [true, false] }), 'axis-c').flipped, [true, false], 'for the whole flight');
  for (const die of [2, -1, '0', null, HELD, undefined]) assert.equal(act(s, { type: 'flip', die }, 0), s);
});

test('Mastery: two equal dice on the engines bring a reroll, as long as one of the three is left', () => {
  const go = (flight, round, rerolls, c = 3) => put(at({ flight, round, rerolls, cards: ['mastery'], turn: 1, dice: [[1], [c, 1]], placed: { 'engine-p': 3 }, brakes: 3 }), 'engine-c');
  // Two of the three lie at 6000 and at 2000 ft, so there is one to win until the second one has come down; with 6000 ft alone there are two.
  assert.deepEqual([go('yul-green', 0, 1), go('yul-green', 1, 2), go('yul-green', 1, 1), go('yul-green', 4, 2), go('yul-green', 4, 3)].map((s) => [s.rerolls, s.last.gain]), [[2, 'reroll'], [2, 'none'], [2, 'reroll'], [3, 'reroll'], [3, 'none']]);
  assert.deepEqual([go('gig-red', 0, 1), go('gig-red', 0, 2), go('gig-red', 0, 3)].map((s) => [s.rerolls, s.last.gain]), [[2, 'reroll'], [3, 'reroll'], [3, 'none']]);
  assert.deepEqual([spareRerolls(start(1)), spareRerolls(start(1, 'pbh-red')), spareRerolls({ ...start(1), rerolls: 0 }), spareRerolls({ ...start(1), rerolls: 2 })], [1, 2, 2, 0], 'a used one goes back');
  assert.deepEqual([go('yul-green', 0, 1, 4).rerolls, go('yul-green', 0, 1, 4).last.gain], [1, undefined], 'only for equal ones');
  assert.equal(go('yul-green', 6, 0).last.gain, 'reroll', 'in the last round as well');
  assert.equal(put(at({ turn: 1, rerolls: 1, dice: [[1], [3, 1]], placed: { 'engine-p': 3 } }), 'engine-c').rerolls, 1, 'not without the card');
});

test('Control: two equal dice on the axis bring a coffee', () => {
  const go = (coffee, c = 3, cards = ['control']) => put(at({ cards, coffee, turn: 1, dice: [[1], [c, 1]], placed: { 'axis-p': 3 } }), 'axis-c');
  assert.deepEqual([go(0), go(2), go(3), go(0, 4), go(0, 3, [])].map((s) => [s.coffee, s.last.gain]), [[1, 'coffee'], [3, 'coffee'], [3, 'none'], [0, undefined], [0, undefined]]);
});

test('Synchronisation: a die on the gear and one on the flaps, and the co-pilot places the traffic die anywhere', () => {
  const s = at({ cards: ['synchronisation'], dice: [[1, 4], [2, 5]], coffee: 1, traffic: [0, 1, 1, 1, 1, 0, 0] });
  const a = put(s, 'gear-1');
  assert.deepEqual([a.held, a.turn], [null, 1]);
  const b = freeze(put(a, 'flaps-1')), { value } = b.held;
  assert.deepEqual([b.held, b.last.sky, b.turn, b.spent], [{ seat: 1, kind: 'traffic', value }, value, 1, ['synchronisation']]);
  assert.ok(TRAFFIC_DIE.includes(value));
  assert.equal(act(b, { type: 'leave', die: HELD }, 1), b, 'it has to go somewhere');
  assert.equal(act(b, { type: 'place', die: 0, slot: 'axis-p', value: 4 }, 0), b);
  assert.ok(accepts(b, 1, 'radio-p', value) && accepts(b, 1, 'axis-p', value) && accepts(b, 1, 'axis-c', value) && accepts(b, 1, 'coffee-3', value), 'on any colour');
  assert.equal(accepts({ ...b, held: null }, 1, 'radio-p', value), false);
  const pilotRadio = settle(b, 'radio-p');
  assert.deepEqual([pilotRadio.traffic[value - 1], pilotRadio.turn, pilotRadio.held, pilotRadio.placed['radio-p']], [0, 0, null, { seat: 1, die: HELD, value, by: 'traffic' }], 'it was the co-pilot\'s turn, so the pilot goes on');
  assert.equal(put({ ...pilotRadio, dice: [hand(4), hand(5)] }, 'gear-2').held, null, 'once in a round');
  // With coffee, but no 1 and no 6.
  const five = freeze({ ...b, held: { ...b.held, value: 5 }, coffee: 3 }), two = freeze({ ...b, held: { ...b.held, value: 2 }, coffee: 3 });
  assert.deepEqual([settle(five, 'radio-p', 6), settle(two, 'radio-p', 1)], [five, two]);
  assert.deepEqual([settle(five, 'radio-p', 4).coffee, settle(five, 'coffee-1', 5).coffee], [2, 3]);
  const other = put(at({ cards: ['synchronisation'], dice: [[1, 4], [5]], placed: { 'flaps-1': 1 } }), 'gear-1');
  assert.deepEqual([other.held.seat, other.turn, settle(other, 'coffee-1').turn], [1, 0, 1], 'after the pilot\'s die it is the co-pilot\'s turn, as it would have been');
});

test('Synchronisation: with the very last die of a round the round neither ends early nor loses a turn', () => {
  const last = put(at({ cards: ['synchronisation'], turn: 1, dice: [[], [1]], placed: { 'axis-p': 3, 'axis-c': 3, 'engine-p': 1, 'engine-c': 1, 'gear-1': 1 } }), 'flaps-1');
  assert.deepEqual([last.round, last.phase, last.held.kind, last.over], [0, 'place', 'traffic', null], 'the round waits for the traffic die');
  const done = settle(last, 'coffee-1');
  assert.deepEqual([done.round, done.phase, done.turn, done.coffee], [1, 'roll', 1, 1]);
  const lost = put(at({ cards: ['synchronisation'], turn: 1, dice: [[], [1]], placed: { 'axis-p': 3, 'axis-c': 3, 'engine-p': 1, 'gear-1': 1 } }), 'flaps-1');
  assert.deepEqual([settle(lost, 'engine-c').over, settle(lost, 'engine-c').round, settle(lost, 'radio-c1').over], [null, 1, { won: false, reason: 'engines' }], 'it can even fill what was still empty');
  // One hand is empty already: the player who has dice goes on.
  const alone = put(at({ cards: ['synchronisation'], turn: 0, dice: [[1, 3], []], placed: { 'flaps-1': 1 } }), 'gear-1');
  assert.deepEqual([alone.held.seat, settle(alone, 'coffee-1').turn], [1, 0]);
});

test('Synchronisation and the intern: a number counts as a die, and the traffic die on the intern sends the co-pilot on', () => {
  const s = at({ flight: 'hnd-red', cards: ['synchronisation'], interns: [1, 6, 5, 4, 3, 2], dice: [[3, 5], [4, 6]], placed: { 'flaps-1': 1 } });
  const a = settle(put(s, 'intern-p'), 'gear-1');
  assert.deepEqual([a.held.kind, a.turn, a.gear[0]], ['traffic', 0, true], 'the 1 of the intern lies on the gear');
  const b = settle({ ...a, placed: { 'flaps-1': a.placed['flaps-1'], 'gear-1': a.placed['gear-1'] } }, 'intern-p', a.held.value);
  assert.deepEqual([b.held, b.interns, b.turn], [{ seat: 1, kind: 'intern', value: 6 }, [5, 4, 3, 2], 0], 'the next number from the pilot\'s side goes to whoever placed the die');
  assert.equal(settle(b, 'radio-p'), b, 'who has only their own side for it');
  assert.deepEqual([settle(b, 'radio-c1').turn, act(b, { type: 'leave', die: HELD }, 1).turn], [1, 1], 'then it goes on after the pilot');
});

test('Working Together: once in a round, at any time, two dice change their values', () => {
  const s = at({ cards: ['together'], dice: [[1, 2], [5, 6]] });
  const a = freeze(act(s, { type: 'swap', die: 1 }, 1)); // it is not even my turn
  assert.deepEqual([a.swap, a.turn, a.last], [{ seat: 1, die: 1, value: 6 }, 0, { n: s.last.n + 1, type: 'swap', seat: 1, value: 6 }]);
  assert.equal(act(a, { type: 'swap', die: 0 }, 1), a);
  for (const action of [{ type: 'place', die: 0, slot: 'coffee-1', value: 1 }, { type: 'reroll', dice: [] }, { type: 'leave', die: 0 }]) assert.equal(act({ ...a, rerolls: 1 }, action, 0).last.n, a.last.n, 'first the answer');
  const b = freeze(act(a, { type: 'swap', die: 0 }, 0));
  assert.deepEqual([b.dice.map((d) => d.map((x) => x.value)), b.swap, b.turn, b.last.value, b.last.back], [[[6, 2], [5, 1]], null, 0, 1, 6]);
  assert.equal(act(b, { type: 'swap', die: 0 }, 0), b, 'once in a round');
  const empty = at({ cards: ['together'], dice: [[1], []] });
  assert.equal(act(empty, { type: 'swap', die: 0 }, 0), empty, 'it takes two');
});

test('a die that fits nowhere may be put aside, and no other one', () => {
  const taken = Object.fromEntries(['axis-p', 'engine-p', 'radio-p', 'coffee-1', 'coffee-2', 'coffee-3', 'gear-1'].map((id) => [id, 1]));
  const s = at({ dice: [[1, 1], [3]], placed: taken });
  assert.equal(stuck(s, 0), true);
  const a = act(s, { type: 'leave', die: 1 }, 0);
  assert.deepEqual([a.dice[0].map((d) => d.id), a.turn, a.last], [[0], 1, { n: s.last.n + 1, type: 'leave', seat: 0, by: null }]);
  for (const other of [at({ dice: [[1, 1], [3]], placed: taken, coffee: 1 }), at({ dice: [[1, 3], [3]], placed: taken }), at({ dice: [[1], [3]] })]) assert.equal(act(other, { type: 'leave', die: 0 }, 0), other, 'with coffee it is a 2 for the brakes');
});

// ---------------------------------------------------------------- nobody gets stuck, and bad input

test('nobody gets stuck: wherever the first three dice went, some slot takes the fourth, without coffee and without any extra board', () => {
  const coffee = { 'coffee-1': 1, 'coffee-2': 1, 'coffee-3': 1 }, three = (ids) => ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b, j) => ids.slice(i + j + 2).map((c) => [a, b, c])));
  for (const [seat, role] of ['pilot', 'copilot'].entries()) for (const taken of three(Object.keys(SLOTS).filter((id) => SLOTS[id].role === role && !SLOTS[id].board))) {
    const s = at({ turn: seat, placed: { ...coffee, ...Object.fromEntries(taken.map((id) => [id, 1])) } });
    for (let value = 1; value <= 6; value++) assert.ok(Object.keys(SLOTS).some((id) => SLOTS[id].kind !== 'brakes' && accepts(s, seat, id, value)), `${role} with ${value} after ${taken}`);
  }
});

test('malformed actions and wrong seats change nothing and never throw', () => {
  const s = freeze(roll(start('bad'))), { value } = s.dice[0][0];
  const odd = [null, undefined, 0, '', 'x', -1, 1.5, NaN, Infinity, [], {}, [0], true, '__proto__', 'constructor', 'toString', { valueOf: () => 0 }];
  for (const a of [...odd, ...odd.map((type) => ({ type }))]) assert.equal(act(s, a), s);
  for (const x of odd) {
    if (x !== 0) assert.equal(act(s, { type: 'place', die: x, slot: 'coffee-1', value }), s, 'die');
    assert.equal(act(s, { type: 'place', die: 0, slot: x, value }), s, 'slot');
    if (x !== value) assert.equal(act(s, { type: 'place', die: 0, slot: 'coffee-1', value: x }), s, 'value');
  }
  assert.equal(act(s, { type: 'place', die: 0, slot: 'coffee-1', value: String(value) }), s);
  for (const x of odd) if (!Array.isArray(x) || x.length > 1) for (const seat of [0, 1]) assert.equal(act(s, { type: 'reroll', dice: x }, seat), s, 'dice');
  for (const list of [[[]], [{}], [NaN], ['0'], [0, 0], Array(5000).fill(0), [0, 1, 2, 3, 4]]) assert.equal(act(s, { type: 'reroll', dice: list }), s, 'dice');
  for (const seat of [1, 2, -1, '0', null, undefined, NaN, {}]) assert.equal(reduce(s, { type: 'place', die: 0, slot: 'coffee-1', value }, { seat, now: 0 }), s);
  assert.equal(reduce(s, { type: 'roll' }), s); assert.equal(reduce(null, { type: 'roll' }, { seat: 0 }), null);
});

// ---------------------------------------------------------------- hidden information

/** A twin world: the partner's unplaced dice and the seed differ, everything public is the same. It has to look identical. */
test('view: never the partner\'s dice, the seed or anything a future roll could be read from', () => {
  const random = createRng('leaks');
  let compared = 0, cards = 0;
  for (let game = 0; game < 120; game++) {
    let s = freeze(start(`leak-${game}`, random.pick(Object.keys(FLIGHTS)), game % 2));
    while (!s.over) {
      s = freeze(step(s, random, .95));
      for (const seat of [0, 1]) {
        const v = view(s, seat), text = JSON.stringify(v);
        assert.deepEqual(JSON.parse(text), v, 'plain JSON');
        assert.ok(!/seed|leak-/.test(text));
        assert.deepEqual(v.dice[1 - seat], s.dice[1 - seat].map(({ id }) => ({ id })), 'ids only, also after the end');
        assert.deepEqual(v.dice[seat], s.dice[seat]);
        const offered = s.swap?.seat, twin = { ...s, seed: 'other', secret: 1, dice: s.dice.map((d, who) => (who === seat ? d : d.map((x) => ({ ...x, value: 7 - x.value, n: x.n + 1 })))) };
        if (offered === 1 - seat) assert.equal(v.swap.value, s.dice[offered].find((d) => d.id === s.swap.die).value, 'only the die on offer lies open');
        assert.deepEqual(view(twin, seat), v);
        compared++;
      }
      if (s.last.type === 'reroll') assert.deepEqual(Object.keys(s.last).sort(), ['count', 'n', 'seat', 'type', 'used'], 'how many dice, but neither which ones nor what came up');
      if (['again', 'flip'].includes(s.last.type)) { assert.deepEqual(Object.keys(s.last).sort(), ['n', 'seat', 'type'], 'that a card was used, and nothing else'); cards++; }
    }
  }
  assert.ok(compared > 3000 && cards > 15, `only ${compared} views compared, ${cards} after a card`);
});

// ---------------------------------------------------------------- what the screen accepts from the partner's page

test('a match that comes from another page may be spoiled anywhere: the rules answer or throw, but never run on for ever, and nobody\'s dice get out', () => {
  const random = createRng('copy'), bad = ['x', null, -1, 7, 5e4, 1e9, 1e300, .5, '__proto__', true, [], {}, { length: 1e9 }, Array(400).fill('x'), Array(400).fill(1e9)];
  const honest = [roll(start()), roll(take(start(1, 'hnd-red'), 'anticipation')), roll(take(start(1, 'kef-black'), 'together', 'adaptation')), roll(take(start(1, 'pbh-red'), 'synchronisation', 'mastery')),
    at({ flight: 'atl-green', held: { seat: 0, kind: 'intern', value: 3 } })];
  const actions = [{ type: 'leave', die: 0 }, { type: 'leave', die: HELD }, { type: 'place', die: 0, slot: 'coffee-1', value: 3 }, { type: 'place', die: HELD, slot: 'radio-p', value: 3 }, { type: 'reroll', dice: [0] }, { type: 'again', die: 0 },
    { type: 'flip', die: 0 }, { type: 'swap', die: 0 }, { type: 'card', card: 'control' }, { type: 'roll' }, { type: 'time' }];
  const attempt = (fn) => { try { return fn(); } catch (err) { assert.ok(err instanceof Error); return null; } };
  for (let i = 0; i < 3000; i++) {
    const s = structuredClone(honest[i % honest.length]);
    for (let times = 1 + random.int(3); times; times--) for (let box = s; ;) {
      const key = random.pick(Object.keys(box)), deeper = box[key] && typeof box[key] === 'object' && Object.keys(box[key]).length;
      if (deeper && random.next() < .75) { box = box[key]; continue; }
      box[key] = structuredClone(random.pick(bad));
      break;
    }
    for (const seat of [0, 1]) {
      for (const action of actions) attempt(() => reduce(s, action, { seat, now: 5e4 }));
      const shown = attempt(() => view(s, seat));
      if (shown) assert.ok((shown.dice[1 - seat] ?? []).every((d) => Object.keys(d).join() === 'id'), 'only ids of the partner');
      attempt(() => stuck(s, seat));
      vet(shown);
    }
  }
  assert.deepEqual([[3], [1e300]].map((die) => stuck(at({ coffee: 1e9, dice: [die, [3]] }), 0)), [false, true], 'no number of cups is counted one by one');
});

test('vet: a real view comes through as it is', () => {
  const random = createRng('vet');
  for (let game = 0; game < 40; game++) {
    let s = start(`vet-${game}`, random.pick(Object.keys(FLIGHTS)), game % 2);
    for (;;) {
      for (const seat of [0, 1]) {
        const v = view(s, seat), w = vet(v), { seat: _, last, dice, tilt, ...rest } = v;
        for (const [key, value] of Object.entries(rest)) assert.deepEqual(w[key], value, key);
        assert.equal(w.tilt, Math.max(-MAX_TILT - 1, Math.min(MAX_TILT + 1, tilt)));
        assert.deepEqual([w.dice[seat], w.dice[1 - seat]], [dice[seat], dice[1 - seat].map(({ id }) => ({ id, value: 0, n: 0 }))]);
        for (const [key, value] of Object.entries(w.last)) if (key in last) assert.deepEqual(value, last[key], `last.${key}`);
      }
      if (s.over) break;
      s = step(s, random, .97);
    }
  }
});

test('vet: whatever else arrives becomes a well-formed view with nothing foreign in it', () => {
  const random = createRng('poison'), EVIL = '"><img src=x onerror=alert(1)>', reals = Object.keys(FLIGHTS).map((id) => { const s = roll(take(start('p', id), ...CARDS.slice(0, FLIGHTS[id].cards))); return view({ ...s, held: { seat: 1, kind: 'intern', value: 3 }, swap: { seat: 0, die: 1, value: 2 }, spent: ['together'] }, 1); });
  const bad = () => random.pick([EVIL, '__proto__', 'constructor', null, true, -1, 1.5, 1e300, NaN, Infinity, [], {}, [[EVIL]], { length: 9 }, Array(300).fill(EVIL), Array(300).fill({ id: 1, value: EVIL }), { [EVIL]: EVIL }, { 'axis-p': EVIL, 'coffee-1': { seat: EVIL, die: 1e9, value: '3' } }, [EVIL, Array(50).fill({ id: 2, value: 3 })], { won: 'yes', reason: EVIL }]);
  const words = new Set([...Object.keys(FLIGHTS), ...Object.keys(SLOTS), ...REASONS, ...CARDS, 'cards', 'roll', 'place', 'leave', 'reroll', 'again', 'flip', 'swap', 'time', 'card', 'setup', 'traffic', 'coffee', 'none']);
  for (let i = 0; i < 4000; i++) {
    const real = reals[i % reals.length], raw = i % 9 ? Object.fromEntries(Object.entries(real).map(([k, v]) => [k, random.next() < .5 ? bad() : v])) : bad();
    if (i % 3 === 0 && raw && typeof raw === 'object') raw.last = Object.fromEntries(Object.keys(real.last).concat('slot', 'value', 'speed').map((k) => [k, bad()]));
    const w = vet(raw), text = JSON.stringify(w);
    assert.ok(text.length < 2900, `bounded, not ${text.length}`);
    for (const [, word] of text.matchAll(/:"([^"]*)"/g)) assert.ok(words.has(word), word);
    assert.deepEqual(vet(w), w, 'nothing left to correct');
    assert.ok(w.traffic.length === FLIGHTS[w.flight].spaces.length && w.pos < w.traffic.length && w.dice.length === 2 && w.dice.flat().every((d) => d.id < DICE && d.value <= 6));
    assert.ok(w.traffic.every((n) => n >= 0 && n <= MAX_PLANES) && w.arrivals.length <= 4 && w.arrivals.every((x) => x.value >= 2 && x.value <= 5 && (x.space === null || x.space < w.traffic.length)));
    for (const seat of [0, 1]) for (const slot of Object.keys(SLOTS)) assert.equal(typeof accepts(w, seat, slot, 3), 'boolean'); // and the rules can be asked about it
  }
  // A cockpit has only the slots of its flight, so nothing may name another one.
  for (const flight of Object.keys(FLIGHTS)) for (const slot of Object.keys(SLOTS)) {
    const there = isThere({ flight }, slot), w = vet({ flight, placed: { [slot]: { seat: 1, die: 2, value: 3 } }, last: { type: 'place', slot } });
    assert.deepEqual([w.last.slot, Object.keys(w.placed)], [there ? slot : null, there ? [slot] : []], `${flight} ${slot}`);
  }
});

test('the lobby: every flight stands under its level, says what it needs, and has a tick once we have landed there', () => {
  const [levels, ...rows] = game.options, of = (id) => rows.flatMap((row) => row.choices).find((x) => x.value === id);
  assert.deepEqual(levels.choices.map((x) => x.value), rows.map((row) => row.key));
  assert.deepEqual(rows.flatMap((row) => row.choices.map((x) => x.value)), Object.keys(FLIGHTS));
  for (const row of rows) {
    assert.deepEqual(rows.filter((other) => other.showIf({ level: row.key })), [row], 'one row at a time');
    assert.ok(row.choices.every((x) => x.value.endsWith(row.key)) && row.choices.some((x) => x.value === row.default));
  }
  assert.deepEqual(['yul-green', 'kef-black', 'pbh-red'].map((id) => of(id).hint), [
    '6 spaces, 9 planes', '5 spaces, 4 planes, traffic dice, curves, wind, ice on the runway, 2 ability cards', '5 spaces, 5 planes, traffic dice, curves, fuel, one minute a round, 2 ability cards',
  ]);
  const NEEDS = { kerosene: 'fuel', 'kerosene leak': 'a fuel leak', intern: 'an intern', winds: 'wind', 'ice brakes': 'ice on the runway', 'real time': 'one minute a round' };
  for (const [id, { planes, dice, axis, boards, cards }] of Object.entries(ORIGINAL)) { // the same from the numbers of the original, in any order
    const all = [`${planes.length - 1} spaces`, `${planes.reduce((a, b) => a + b)} planes`, Object.keys(dice).length && 'traffic dice', Object.keys(axis).length && 'curves', ...boards.map((b) => NEEDS[b]), cards && `${cards} ability card${cards === 1 ? '' : 's'}`].filter(Boolean);
    assert.deepEqual(of(id).hint.split(', ').sort(), all.sort(), id);
  }
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } });
  try {
    assert.equal(of('lhr-green').label, 'London');
    logLanding('lhr-green'); logLanding('pbh-black'); logLanding('lhr-green');
    assert.deepEqual([of('lhr-green').label, of('lhr-yellow').label, of('pbh-black').label], ['London ✓', 'London', 'Paro ✓']);
    assert.deepEqual([...kept.values()].map((x) => JSON.parse(x)), [['lhr-green', 'pbh-black']], 'each flight once');
    for (const broken of ['', '{', 'null', '7', '{"length":5}', '["__proto__",3,null,"lhr-green"]']) { kept.set([...kept.keys()][0], broken); assert.equal(of('lhr-green').label, broken.includes('lhr') ? 'London ✓' : 'London', broken); }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('not allowed'); } });
    logLanding('lhr-green');
    assert.equal(of('lhr-green').label, 'London', 'without a storage there are no ticks, and nothing breaks');
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
});

test('guide: nine short pages, each with a whole picture', async () => {
  const pages = (await game.guide()).default;
  assert.equal(pages.length, 9);
  for (const { title, text, art } of pages) {
    assert.ok(title.split(' ').length <= 4 && text.split(/\s+/).length <= 30 && text.match(/[.!?](?= |$)/g).length <= 2, title);
    assert.match(art(), /^<svg viewBox="0 0 480 270"[^>]*>.*<\/svg>$/s);
    assert.doesNotMatch(art(), /NaN|undefined|\[object/, title);
    assert.equal((art().match(/<g[ >]/g) ?? []).length, (art().match(/<\/g>/g) ?? []).length, title);
  }
});

test('every way to end has its own picture and words', () => {
  assert.deepEqual(Object.keys(ENDINGS).sort(), [...REASONS].sort());
  assert.equal(new Set(Object.values(ENDINGS).map((e) => e.title)).size, REASONS.length);
});

// ---------------------------------------------------------------- whole games

/** One random action for whoever may act. `care` is how likely they fill the axis and engines in time and avoid a move that loses at once. */
function step(s, random, care = 0) {
  if (s.phase === 'cards') { // mostly one of the partner's, so they come together
    const seat = random.int(2), theirs = s.marks[1 - seat].filter((card) => !s.marks[seat].includes(card));
    return act(s, { type: 'card', card: random.pick(theirs.length && random.next() < .7 ? theirs : CARDS) }, seat);
  }
  if (s.phase === 'roll') return act(s, { type: 'roll' }, s.rolled[0] ? 1 : s.rolled[1] ? 0 : random.int(2));
  if (s.deadline !== null && random.next() < .004) return reduce(s, { type: 'time' }, { seat: random.int(2), now: s.deadline });
  if (s.swap) return act(s, { type: 'swap', die: random.pick(s.dice[1 - s.swap.seat]).id }, 1 - s.swap.seat);
  const some = (seat) => s.dice[seat].filter(() => random.next() < .5).map((d) => d.id);
  if (s.asked !== null) return act(s, { type: 'reroll', dice: some(s.asked) }, s.asked);
  if (random.next() < .08) { const seat = random.int(2), next = act(s, { type: 'reroll', dice: some(seat) }, seat); if (next !== s) return next; }
  for (const [card, type] of [['anticipation', 'again'], ['adaptation', 'flip'], ['together', 'swap']]) if (random.next() < .2) {
    const seat = random.int(2), die = random.pick(s.dice[seat])?.id, next = act(s, { type, die }, seat);
    assert.equal(next !== s, canUse(s, seat, card), `${card} works exactly when it may`);
    if (next !== s) return next;
  }
  const seat = s.held?.seat ?? s.turn, reach = s.held?.kind === 'intern' ? 0 : s.coffee;
  let options = [];
  for (const { id: die = HELD, value } of s.held ? [s.held] : s.dice[seat]) for (const slot of Object.keys(SLOTS)) for (let v = value - reach; v <= value + reach; v++) if (accepts(s, seat, slot, v)) options.push({ type: 'place', die, slot, value: v });
  assert.equal(stuck(s, seat), !options.length);
  if (!options.length || (s.held?.kind === 'intern' && random.next() < .1)) return act(s, { type: 'leave', die: s.held ? HELD : s.dice[seat][0].id }, seat);
  assert.equal(act(s, { type: 'leave', die: s.held ? HELD : s.dice[seat][0].id }, seat) === s, s.held?.kind !== 'intern', 'only a number of the intern may be left');
  const must = Object.keys(SLOTS).filter((id) => ['axis', 'engine'].includes(SLOTS[id].kind) && roleOf(s, seat) === SLOTS[id].role && !s.placed[id]);
  if (!s.held && must.length >= s.dice[seat].length && random.next() < care) options = options.filter((o) => must.includes(o.slot));
  for (const a of random.shuffle(options).slice(0, 14)) { const next = act(s, a, seat); assert.notEqual(next, s, 'every accepted placement is played'); if (next.over && !next.over.won && random.next() < care) continue; return next; }
  return act(s, random.pick(options), seat);
}

/** The start of a round late in the descent, so random crews get to see the runway as well. Every fourth time only the ice and the interns are still to be done. */
function late(game, random) {
  const special = random.next() < .35, id = random.pick(Object.keys(FLIGHTS).filter((f) => !special || ['ice', 'intern'].some((b) => FLIGHTS[f].boards.includes(b))));
  const s = take(start(`late-${game}`, id, game % 2), ...random.shuffle(CARDS).slice(0, FLIGHTS[id].cards)), ice = hasBoard(s, 'ice'), most = ice ? 4 : 3, end = airportSpace(s), round = special ? LAST_ROUND : 4 + random.int(3), clear = special || random.next() < .8;
  const done = (chance) => special || random.next() < chance;
  return { ...s, round, turn: starterOf(s, round), pos: end - (round === LAST_ROUND ? 0 : random.int(3)), traffic: s.traffic.map((n) => (clear ? 0 : n)), arrivals: [], tilt: special ? 0 : random.int(3) - 1,
    gear: [0, 1, 2].map(() => done(.9)), flaps: done(.8) ? 4 : random.int(4), brakes: random.next() < (special ? .4 : .8) ? most : random.int(most), coffee: random.int(4), rerolls: random.int(2),
    fuel: s.fuel === null ? null : random.int(14), wind: s.wind === null ? null : random.int(RING), interns: random.next() < (special ? .3 : .6) ? [] : s.interns.slice(0, 1 + random.int(3)) };
}

test('fuzz: random games always end, keep to the limits and never change their input', () => {
  const random = createRng('fuzz'), reasons = {}, kinds = {};
  for (let game = 0; game < 5000; game++) {
    let s = freeze(game % 8 < 4 ? start(`fuzz-${game}`, random.pick(Object.keys(FLIGHTS)), game % 2) : late(game, random)), steps = 0;
    const care = [0, .9, .99, 1][game % 4];
    while (!s.over) {
      assert.ok(++steps < 170, 'terminates');
      const next = freeze(step(s, random, care));
      assert.notEqual(next, s, 'never stuck');
      assert.equal(next.last.n, s.last.n + 1);
      kinds[next.last.type] = (kinds[next.last.type] ?? 0) + 1;
      assert.ok(next.coffee >= 0 && next.coffee <= MAX_COFFEE && next.rerolls >= 0 && spareRerolls(next) >= 0, `${next.rerolls} rerolls at ${altitude(next)}`);
      assert.ok(Math.abs(next.tilt) <= MAX_TILT || next.over.reason === 'spin');
      assert.ok(next.pos >= s.pos && next.pos <= airportSpace(next) && next.pos - s.pos <= 2);
      const begins = next.round > s.round || (s.phase === 'cards' && next.phase === 'roll'), came = begins ? next.arrivals : []; // planes only ever come with the traffic die
      assert.ok(next.traffic.every((n, i) => n >= 0 && n <= s.traffic[i] + came.filter((x) => x.space === i).length));
      assert.ok(next.traffic.reduce((x, y) => x + y) <= MAX_PLANES && came.length === (begins && !next.over ? spaceOf(next).dice : 0));
      assert.ok(next.flaps >= s.flaps && next.brakes >= s.brakes && s.gear.every((on, i) => !on || next.gear[i]), 'switches stay on');
      if (next.phase === 'place') assert.ok(Object.values(next.placed).filter((d) => !d.by).length + next.dice.flat().length <= 2 * DICE);
      assert.ok(Object.keys(next.placed).every((id) => isThere(next, id)) && next.interns.length <= s.interns.length && next.interns.length >= s.interns.length - 1);
      assert.equal(next.fuel === null, s.fuel === null); if (next.fuel !== null) assert.ok(next.fuel <= s.fuel && (next.fuel >= 0 || ['fuel', 'short'].includes(next.over?.reason)));
      assert.equal(next.deadline !== null, hasBoard(next, 'clock') && next.phase === 'place' && !next.over, 'the clock runs from the moment both have rolled to the end of the round');
      s = next;
    }
    reasons[s.over.reason] = (reasons[s.over.reason] ?? 0) + 1;
  }
  for (const reason of REASONS) assert.ok(reasons[reason] > 5, `${reason}: ${JSON.stringify(reasons)}`);
  assert.ok(kinds.reroll > 200 && kinds.place > 5000 && kinds.leave > 40 && kinds.again > 40 && kinds.flip > 40 && kinds.swap > 80, JSON.stringify(kinds));
});

test('all 21 flights can be landed by a crew that sees all dice', () => {
  const SEEDS = { 'yul-green': 0, 'lhr-green': 0, 'hnd-green': 1, 'osl-green': 0, 'atl-green': 0, 'prg-green': 0, 'lhr-yellow': 1, 'tgu-yellow': 1, 'gig-yellow': 1, 'kef-yellow': 1, 'prg-yellow': 0, 'kul-yellow': 0, 'atl-yellow': 0, 'pbh-red': 1, 'hnd-red': 2, 'gig-red': 2, 'osl-red': 0, 'tgu-red': 5, 'kef-black': 1, 'kul-black': 0, 'pbh-black': 33 };
  assert.deepEqual(Object.keys(SEEDS), Object.keys(FLIGHTS));
  for (const [flight, seed] of Object.entries(SEEDS)) assert.deepEqual(fly(`crew-${seed}`, flight, seed % 2).over, { won: true, reason: 'landed' }, flight);
});
