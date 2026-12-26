import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  DEFAULT_FLIGHT, DICE, FLIGHTS, LAST_ROUND, MAX_COFFEE, MAX_PLANES, MAX_TILT, SLOTS, TRAFFIC_DIE, accepts, airportSpace, altitude, holdUpTo, isOver, oneUpTo, reduce,
  roleOf, seatOf, setup, spaceOf, spacesFor, starterOf, stopUpTo, view,
} from '../../js/games/landing/logic.js';
import { ENDINGS } from '../../js/games/landing/endings.js';
import game from '../../js/games/landing/index.js';
import { REASONS, vet } from '../../js/games/landing/vet.js';
import { fly } from './landing-bot.mjs';

// ---------------------------------------------------------------- helpers

const start = (seed = 1, options = {}, startingSeat = 0) => setup({ seed: String(seed), options, startingSeat });
const act = (state, action, seat = state.turn) => reduce(state, action, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const hand = (...values) => values.map((value, id) => ({ id, value, n: 0 }));

/** A position in the middle of a round. Seat 0 is the pilot. `dice` are plain numbers, `placed` is { slot: value }. */
function at({ dice = [[3], [3]], placed = {}, ...rest } = {}) {
  const pilot = rest.pilot ?? 0;
  return freeze({
    ...start(), phase: 'place', rolled: [true, true], traffic: [0, 0, 0, 0, 0, 0, 0], ...rest,
    dice: dice.map((d) => hand(...d)),
    placed: Object.fromEntries(Object.entries(placed).map(([id, value], i) => [id, { seat: SLOTS[id].role ? seatOf({ pilot }, SLOTS[id].role) : 0, die: 9 + i, value }])),
  });
}
const put = (state, slot, die = 0, value = state.dice[state.turn].find((d) => d.id === die).value) => act(state, { type: 'place', die, slot, value });
const roll = (state) => [0, 1].reduce((s, seat) => act(s, { type: 'roll' }, seat), state);
const FULL = { gear: [true, true, true], flaps: 4, brakes: 3 };

// ---------------------------------------------------------------- the numbers of the original

/**
 * The tracks as they are printed, written down a second time from the lists of the online version and counted from 1: the planes of each space, how many
 * traffic dice it shows, and the positions of the axis it allows. Nothing here may be changed to make a flight easier.
 */
const ORIGINAL = {
  'yul-green': { code: 'YUL', planes: [0, 0, 1, 2, 1, 3, 2], dice: {}, axis: {} },
  'lhr-green': { code: 'LHR', planes: [0, 1, 1, 2, 2, 2], dice: { 1: 1, 3: 1, 5: 1 }, axis: {} },
  'hnd-green': { code: 'HND', planes: [0, 1, 1, 2, 1, 0, 2, 1], dice: { 1: 2 }, axis: { 3: [0, -1], 5: [-1, -2], 6: [0, -1, -2] } },
};
const REROLLS = { green: [6000, 2000], yellow: [6000, 2000], red: [6000], black: [6000] };

test('the flights have the tracks of the original', () => {
  assert.deepEqual(Object.keys(FLIGHTS), Object.keys(ORIGINAL));
  for (const [id, { code, planes, dice, axis }] of Object.entries(ORIGINAL)) {
    const { spaces, level, ...rest } = FLIGHTS[id];
    assert.deepEqual([rest.code, `${code.toLowerCase()}-${level}`], [code, id]);
    assert.deepEqual(spaces.map((x) => x.planes), planes, `${id}: planes`);
    assert.deepEqual(spaces.map((x) => x.dice), planes.map((_, i) => dice[i + 1] ?? 0), `${id}: traffic dice`);
    assert.deepEqual(spaces.map((x) => x.curve && [...x.curve].sort()), planes.map((_, i) => (axis[i + 1] ? [...axis[i + 1]].sort() : null)), `${id}: axis`);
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
  ].sort());
  // The markers begin between 4 and 5 and between 8 and 9, and end between 7 and 8 and behind 12. The one of the brakes is always behind the number of the brake.
  assert.deepEqual([holdUpTo(start()), oneUpTo(start()), holdUpTo(at(FULL)), oneUpTo(at(FULL))], [4, 8, 7, 12]);
  assert.deepEqual([0, 1, 2, 3].map((brakes) => stopUpTo({ brakes })), [0, 2, 4, 6]);
});

// ---------------------------------------------------------------- setup and rolling

test('setup: the starting seat flies, the flight comes from a fixed list, nothing is rolled yet', () => {
  const s = start('a');
  assert.deepEqual([s.pilot, s.turn, s.phase, s.round, altitude(s), s.dice, s.flight], [0, 0, 'roll', 0, 6, [[], []], DEFAULT_FLIGHT]);
  assert.deepEqual([start(1, {}, 1).pilot, start(1, {}, 1).turn], [1, 1]);
  assert.deepEqual([s.gear, s.flaps, s.brakes, s.coffee, s.tilt, s.speed, s.pos, s.over, s.arrivals, s.asked], [[false, false, false], 0, 0, 0, 0, null, 0, null, [], null]);
  for (const id of Object.keys(FLIGHTS)) assert.deepEqual([start(1, { flight: id }).flight, start(1, { flight: id }).rerolls], [id, 1], 'the first reroll lies at 6000 ft');
  for (const flight of [undefined, null, 'nope', '__proto__', 'constructor', 7, ['lhr-green'], {}]) assert.equal(start(1, { flight }).flight, DEFAULT_FLIGHT);
  assert.equal(setup({ seed: 'x' }).flight, DEFAULT_FLIGHT, 'missing options are tolerated');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain JSON');
});

test('traffic die: falls at the start of a round for every sign on our space, and the plane goes where it says', () => {
  const seen = Array(7).fill(0), planes = ORIGINAL['hnd-green'].planes;
  for (let i = 0; i < 900; i++) {
    const s = start(`sky-${i}`, { flight: 'hnd-green' });
    assert.deepEqual(s.arrivals.map((a) => a.space), s.arrivals.map((a) => a.value - 1), 'our own space counts as 1');
    assert.equal(s.arrivals.length, 2);
    assert.deepEqual(s.traffic, planes.map((n, space) => n + s.arrivals.filter((a) => a.space === space).length));
    for (const { value } of s.arrivals) seen[value]++;
  }
  for (const [value, sides] of [[1, 0], [2, 1], [3, 2], [4, 2], [5, 1], [6, 0]]) assert.ok(Math.abs(seen[value] / 1800 - sides / 6) < .05, `${value} came up ${seen[value]} times`);
  assert.deepEqual([start(1).arrivals, start(1).traffic], [[], ORIGINAL['yul-green'].planes], 'none without a sign');
  assert.deepEqual(start('x', { flight: 'hnd-green' }).arrivals, start('x', { flight: 'hnd-green' }).arrivals, 'the seed decides');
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
    const s = start('t', {}, pilot);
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

// ---------------------------------------------------------------- nobody gets stuck, and bad input

test('nobody gets stuck: wherever the first three dice went, some slot takes the fourth, without coffee', () => {
  const coffee = { 'coffee-1': 1, 'coffee-2': 1, 'coffee-3': 1 }, three = (ids) => ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b, j) => ids.slice(i + j + 2).map((c) => [a, b, c])));
  for (const [seat, role] of ['pilot', 'copilot'].entries()) for (const taken of three(Object.keys(SLOTS).filter((id) => SLOTS[id].role === role))) {
    const s = at({ turn: seat, placed: { ...coffee, ...Object.fromEntries(taken.map((id) => [id, 1])) } });
    for (let value = 1; value <= 6; value++) assert.ok(Object.keys(SLOTS).some((id) => accepts(s, seat, id, value)), `${role} with ${value} after ${taken}`);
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
  let compared = 0;
  for (let game = 0; game < 120; game++) {
    let s = freeze(start(`leak-${game}`, { flight: random.pick(Object.keys(FLIGHTS)) }, game % 2));
    while (!s.over) {
      s = freeze(step(s, random, .95));
      for (const seat of [0, 1]) {
        const v = view(s, seat), text = JSON.stringify(v);
        assert.deepEqual(JSON.parse(text), v, 'plain JSON');
        assert.ok(!/seed|leak-/.test(text));
        assert.deepEqual(v.dice[1 - seat], s.dice[1 - seat].map(({ id }) => ({ id })), 'ids only, also after the end');
        assert.deepEqual(v.dice[seat], s.dice[seat]);
        const twin = { ...s, seed: 'other', secret: 1, dice: s.dice.map((d, who) => (who === seat ? d : d.map((x) => ({ ...x, value: 7 - x.value, n: x.n + 1 })))) };
        assert.deepEqual(view(twin, seat), v);
        compared++;
      }
      if (s.last.type === 'reroll') assert.deepEqual(Object.keys(s.last).sort(), ['count', 'n', 'seat', 'type', 'used'], 'how many dice, but neither which ones nor what came up');
    }
  }
  assert.ok(compared > 3000, `only ${compared} views compared`);
});

// ---------------------------------------------------------------- what the screen accepts from the partner's page

test('vet: a real view comes through as it is', () => {
  const random = createRng('vet');
  for (let game = 0; game < 40; game++) {
    let s = start(`vet-${game}`, { flight: random.pick(Object.keys(FLIGHTS)) }, game % 2);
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
  const random = createRng('poison'), EVIL = '"><img src=x onerror=alert(1)>', real = view(roll(start('p')), 1);
  const bad = () => random.pick([EVIL, '__proto__', 'constructor', null, true, -1, 1.5, 1e300, NaN, Infinity, [], {}, [[EVIL]], { length: 9 }, Array(300).fill(EVIL), Array(300).fill({ id: 1, value: EVIL }), { [EVIL]: EVIL }, { 'axis-p': EVIL, 'coffee-1': { seat: EVIL, die: 1e9, value: '3' } }, [EVIL, Array(50).fill({ id: 2, value: 3 })], { won: 'yes', reason: EVIL }]);
  const words = new Set([...Object.keys(FLIGHTS), ...Object.keys(SLOTS), ...REASONS, 'roll', 'place', 'reroll', 'setup']);
  for (let i = 0; i < 4000; i++) {
    const raw = i % 9 ? Object.fromEntries(Object.entries(real).map(([k, v]) => [k, random.next() < .5 ? bad() : v])) : bad();
    if (i % 3 === 0 && raw && typeof raw === 'object') raw.last = Object.fromEntries(Object.keys(real.last).concat('slot', 'value', 'speed').map((k) => [k, bad()]));
    const w = vet(raw), text = JSON.stringify(w);
    assert.ok(text.length < 1600, 'bounded');
    for (const [, word] of text.matchAll(/:"([^"]*)"/g)) assert.ok(words.has(word), word);
    assert.deepEqual(vet(w), w, 'nothing left to correct');
    assert.ok(w.traffic.length === FLIGHTS[w.flight].spaces.length && w.pos < w.traffic.length && w.dice.length === 2 && w.dice.flat().every((d) => d.id < DICE && d.value <= 6));
    assert.ok(w.traffic.every((n) => n >= 0 && n <= MAX_PLANES) && w.arrivals.length <= 3 && w.arrivals.every((x) => x.value >= 2 && x.value <= 5 && (x.space === null || x.space < w.traffic.length)));
    for (const seat of [0, 1]) for (const slot of Object.keys(SLOTS)) assert.equal(typeof accepts(w, seat, slot, 3), 'boolean'); // and the rules can be asked about it
  }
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
  if (s.phase === 'roll') return act(s, { type: 'roll' }, s.rolled[0] ? 1 : s.rolled[1] ? 0 : random.int(2));
  const some = (seat) => s.dice[seat].filter(() => random.next() < .5).map((d) => d.id);
  if (s.asked !== null) return act(s, { type: 'reroll', dice: some(s.asked) }, s.asked);
  if (random.next() < .08) { const seat = random.int(2), next = act(s, { type: 'reroll', dice: some(seat) }, seat); if (next !== s) return next; }
  let options = [];
  for (const { id: die, value } of s.dice[s.turn]) for (const slot of Object.keys(SLOTS)) for (let v = value - s.coffee; v <= value + s.coffee; v++) if (accepts(s, s.turn, slot, v)) options.push({ type: 'place', die, slot, value: v });
  assert.ok(options.length, 'there is always a slot');
  const must = Object.keys(SLOTS).filter((id) => ['axis', 'engine'].includes(SLOTS[id].kind) && roleOf(s, s.turn) === SLOTS[id].role && !s.placed[id]);
  if (must.length >= s.dice[s.turn].length && random.next() < care) options = options.filter((o) => must.includes(o.slot));
  for (const a of random.shuffle(options).slice(0, 14)) { const next = act(s, a); assert.notEqual(next, s, 'every accepted placement is played'); if (next.over && !next.over.won && random.next() < care) continue; return next; }
  return act(s, random.pick(options));
}

/** The start of a round late in the descent, so random crews get to see the runway as well. */
function late(game, random) {
  const s = start(`late-${game}`, { flight: random.pick(Object.keys(FLIGHTS)) }, game % 2), end = airportSpace(s), round = 4 + random.int(3), clear = random.next() < .8;
  return { ...s, round, turn: starterOf(s, round), pos: end - (round === LAST_ROUND ? 0 : random.int(3)), traffic: s.traffic.map((n) => (clear ? 0 : n)), arrivals: [], tilt: random.int(3) - 1,
    gear: [0, 1, 2].map(() => random.next() < .9), flaps: random.next() < .8 ? 4 : random.int(4), brakes: random.next() < .8 ? 3 : random.int(3), coffee: random.int(4), rerolls: random.int(2) };
}

test('fuzz: random games always end, keep to the limits and never change their input', () => {
  const random = createRng('fuzz'), reasons = {}, kinds = {};
  for (let game = 0; game < 2500; game++) {
    let s = freeze(game % 8 < 4 ? start(`fuzz-${game}`, { flight: random.pick(Object.keys(FLIGHTS)) }, game % 2) : late(game, random)), steps = 0;
    const care = [0, .9, .99, 1][game % 4];
    while (!s.over) {
      assert.ok(++steps < 90, 'terminates');
      const next = freeze(step(s, random, care));
      assert.notEqual(next, s, 'never stuck');
      assert.equal(next.last.n, s.last.n + 1);
      kinds[next.last.type] = (kinds[next.last.type] ?? 0) + 1;
      assert.ok(next.coffee >= 0 && next.coffee <= MAX_COFFEE && next.rerolls >= 0 && next.rerolls <= 2);
      assert.ok(Math.abs(next.tilt) <= MAX_TILT || next.over.reason === 'spin');
      assert.ok(next.pos >= s.pos && next.pos <= airportSpace(next) && next.pos - s.pos <= 2);
      const came = next.round > s.round || next === s ? next.arrivals : []; // planes only ever come with the traffic die
      assert.ok(next.traffic.every((n, i) => n >= 0 && n <= s.traffic[i] + came.filter((x) => x.space === i).length));
      assert.ok(next.traffic.reduce((x, y) => x + y) <= MAX_PLANES && came.length === (next.round > s.round && next.over?.reason !== 'short' ? spaceOf(next).dice : 0));
      assert.ok(next.flaps >= s.flaps && next.brakes >= s.brakes && s.gear.every((on, i) => !on || next.gear[i]), 'switches stay on');
      if (next.phase === 'place') assert.equal(Object.keys(next.placed).length + next.dice.flat().length <= 2 * DICE, true);
      s = next;
    }
    reasons[s.over.reason] = (reasons[s.over.reason] ?? 0) + 1;
  }
  for (const reason of REASONS) assert.ok(reasons[reason] > 5, `${reason}: ${JSON.stringify(reasons)}`);
  assert.ok(kinds.reroll > 200 && kinds.place > 5000, JSON.stringify(kinds));
});

test('every flight can be landed by a crew that sees all dice', () => {
  const least = { 'yul-green': .7, 'lhr-green': .4, 'hnd-green': .3 }, games = 12;
  for (const flight of Object.keys(FLIGHTS)) {
    let won = 0;
    for (let i = 0; i < games; i++) if (fly(`crew-${i}`, flight, i % 2).over.won) won++;
    assert.ok(won / games >= least[flight], `${flight}: ${won} of ${games}`);
  }
});
