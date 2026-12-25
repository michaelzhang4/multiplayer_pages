import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from '../../dev/gatecrashers-bots.mjs';
import { createRng } from '../../js/core/rng.js';
import { abilityLine, bossCard, cardOf, dayCard, nameOf, signOf, tally, tallyWords } from '../../js/games/gatecrashers/about.js';
import { SIGNS } from '../../js/games/gatecrashers/art.js';
import { LAST_CLASH, attackOf, fight } from '../../js/games/gatecrashers/fight.js';
import { BOSS, CROWD, DAYS, EVOLVE, HEARTS, LEFT_OUT, PLACES, START, WILD, calm, dressed, grow, heartsOf, isBoss, isOver, reduce, setup, view, wanted, welcome } from '../../js/games/gatecrashers/logic.js';
import { IDS, KINDS } from '../../js/games/gatecrashers/roster.js';
import { vetted } from '../../js/games/gatecrashers/vet.js';

const clone = (x) => structuredClone(x);
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** Every state in these tests is deeply frozen, so a rule that changes its input would throw. */
const act = (s, seat, action) => freeze(reduce(freeze(s), freeze(action), { seat, now: 0 }));
const start = (seed = 'test', startingSeat = 0) => freeze(setup({ seed, options: {}, startingSeat }));

let serial = 1000;
const mon = (id, atk, hp, evolved = false) => ({ u: ++serial, id, evolved, atk, hp });
/** Somebody whose ability does nothing in a battle. */
const plain = (atk, hp) => mon('twigator', atk, hp);
const battle = (here, there = [[], []], boss = false) => fight(freeze({ lines: [here[0], there[0]], crowds: [here[1], there[1]], boss }));
const of = (f, t) => f.steps.filter((e) => e.t === t);
const health = (row) => row.map((m) => m.hp);

// ---------------------------------------------------------------- the worked example

/** The friend's line and the crowd at the friend's gate, as in the pitch. */
const example = () => ({
  line: { Turtle: plain(2, 7), Boar: plain(4, 4), Fox: plain(2, 3) },
  crowd: { Wolf: plain(3, 3), Rhino: plain(5, 9), Goat: plain(2, 3), Drummer: mon('beatkin', 1, 4) },
});
function without(name) {
  const { line, crowd } = example(), left = Object.entries(crowd).filter(([k]) => k !== name).map(([, m]) => m), f = battle([Object.values(line), left]);
  const names = new Map([...Object.entries(line), ...Object.entries(crowd)].map(([k, m]) => [m.u, k])), who = (row) => Object.fromEntries(row.map((m) => [names.get(m.u), m.hp]));
  return { line: who(f.rows[0][0]), crowd: who(f.rows[1][0]) };
}

test('worked example: whoever hires the Goat leaves the Rhino, and it gets in with the Drummer', () => {
  assert.deepEqual(without('Goat'), { line: {}, crowd: { Rhino: 1, Drummer: 4 } });
});

test('worked example: whoever hires the Rhino saves the gate, with the Fox on its last health', () => {
  assert.deepEqual(without('Rhino'), { line: { Fox: 1 }, crowd: {} });
});

test('the Drummer of the example is the one of the game: two more attack for the one in front', () => {
  assert.equal(KINDS.beatkin.can[0].drum, 2);
});

// ---------------------------------------------------------------- the abilities, each as it is at first and evolved

test('drum: only the one right in front of the drummer hits harder', () => {
  for (const [evolved, more] of [[false, 2], [true, 5]]) {
    const row = [plain(1, 9), mon('beatkin', 3, 5, evolved)], foe = plain(1, 60), f = battle([row, [foe]]);
    assert.equal(attackOf(row), 1 + more);
    assert.deepEqual(of(f, 'clash')[0].hits[0], { by: row[0].u, to: foe.u, n: 1 + more, hp: 59 - more, drum: row[1].u });
  }
  assert.equal(attackOf([plain(1, 9), plain(1, 9), mon('beatkin', 3, 5)]), 1, 'not from the third place');
  assert.equal(attackOf([mon('beatkin', 3, 5), plain(1, 9)]), 3, 'not for the drummer itself');
});

test('ox: it hits for as much as it has health, and weaker once it is hurt', () => {
  const f = battle([[mon('kilnling', 0, 6)], [plain(2, 60)]]);
  assert.deepEqual(of(f, 'clash').slice(0, 3).map((e) => e.hits[0].n), [6, 4, 2]);
});

test('split: its strikes also hit those behind the first', () => {
  const crowd = () => [plain(0, 9), plain(0, 9), plain(0, 9), plain(0, 9)];
  assert.deepEqual(of(battle([[mon('snaplet', 2, 5)], crowd()]), 'clash')[0].hits.filter((h) => h.n).map((h) => h.hp), [7, 7]);
  assert.deepEqual(of(battle([[mon('snaplet', 2, 5, true)], crowd()]), 'clash')[0].hits.filter((h) => h.n).map((h) => h.hp), [7, 7, 7]);
});

test('howl: when a friend beside it falls, the front friend at the other gate strikes again', () => {
  for (const [evolved, times] of [[false, 1], [true, 2]]) {
    const howler = mon('embercrow', 2, 4, evolved), striker = plain(3, 90), foe = plain(1, 90), f = battle([[plain(1, 1), howler], [plain(5, 90)]], [[striker], [foe]]);
    assert.deepEqual(of(f, 'howl').slice(0, times).map((e) => [e.by, e.who, e.hits]), Array.from({ length: times }, (_, i) => [howler.u, striker.u, [{ by: striker.u, to: foe.u, n: 3, hp: 84 - 3 * i }]]));
    assert.equal(of(f, 'howl').length, times);
  }
  const far = battle([[plain(1, 1), plain(1, 900), mon('embercrow', 2, 4)], [plain(5, 900)]], [[plain(3, 90)], [plain(1, 90)]]);
  assert.equal(of(far, 'howl').length, 0, 'not for somebody two places away');
});

test('over: after two clashes it flies to the other gate, and evolved it strikes as it lands', () => {
  for (const evolved of [false, true]) {
    const flyer = mon('voltray', 3, 4, evolved), foe = plain(1, 90), f = battle([[plain(1, 90), flyer], [plain(1, 90)]], [[plain(1, 90)], [foe]]);
    const at = f.steps.findIndex((e) => e.t === 'over');
    assert.deepEqual(f.steps[at], { t: 'over', who: [flyer.u], gate: 1, why: 'fly' });
    assert.equal(f.steps.slice(0, at).filter((e) => e.t === 'clash').length, 2);
    assert.deepEqual(of(f, 'dive'), evolved ? [{ t: 'dive', by: flyer.u, hits: [{ by: flyer.u, to: foe.u, n: 3, hp: 85 }] }] : []);
    assert.ok(f.rows[0][1].some((m) => m.u === flyer.u) && !f.rows[0][0].some((m) => m.u === flyer.u));
  }
});

test('over: a crowd uses it as well, and two of them can change places', () => {
  const a = mon('voltray', 1, 50), b = mon('voltray', 1, 50), f = battle([[plain(0, 9)], [plain(0, 9), a]], [[plain(0, 9)], [plain(0, 9), b]]);
  assert.deepEqual(f.rows[1].map((row) => row.map((m) => m.u).filter((u) => u === a.u || u === b.u)), [[b.u], [a.u]]);
});

test('inn: whoever joins during a battle is a treat for the whole line, until the evening', () => {
  for (const [evolved, more] of [[false, 1], [true, 2]]) {
    const host = mon('snipkin', 2, 4, evolved), front = plain(1, 90), flyer = mon('voltray', 3, 4), f = battle([[plain(1, 90), flyer], [plain(1, 90)]], [[front, host], [plain(1, 90)]]);
    assert.deepEqual(of(f, 'inn'), [{ t: 'inn', by: host.u, n: more, all: [[front.u, 1 + more, 88 + more], [host.u, 2 + more, 4 + more], [flyer.u, 3 + more, 4 + more]] }]);
    assert.deepEqual(f.grown, {});
  }
});

test('inn: on a morning with a hire everybody in its line has more, on a boss day nobody', () => {
  const line = [plain(1, 5), mon('snipkin', 2, 4), mon('kilnling', 0, 6)], numbers = (row) => row.map((m) => [m.atk, m.hp]);
  assert.deepEqual(numbers(dressed(line, 1)), [[2, 6], [3, 5], [0, 7]]);
  assert.deepEqual(numbers(dressed(line, 4)), numbers(line));
  assert.deepEqual(numbers(dressed([line[0], { ...line[1], evolved: true }], 1)), [[3, 7], [4, 6]]);
});

test('heal: it heals itself first, the rest goes to the front friend at the other gate', () => {
  for (const [evolved, more] of [[false, 1], [true, 3]]) {
    const healer = mon('sporling', 1, 6, evolved), friend = plain(1, 20), f = battle([[healer], [plain(2, 90)]], [[friend], [plain(3, 90)]]);
    assert.deepEqual(of(f, 'heal')[0], { t: 'heal', by: healer.u, n: 2, hp: 6, to: friend.u, more, toHp: 17 + more });
  }
  const alone = battle([[mon('sporling', 1, 6)], [plain(2, 90)]]);
  assert.deepEqual(of(alone, 'heal')[0], { t: 'heal', by: of(alone, 'heal')[0].by, n: 2, hp: 6 }, 'nobody at the other gate');
});

test('boom: whoever is in front of it goes with it, and one bang can set off the next', () => {
  assert.deepEqual(health(battle([[mon('fusling', 3, 2)], [plain(2, 10)]]).rows[1][0]), [3]);
  assert.deepEqual(health(battle([[mon('fusling', 3, 2, true)], [plain(2, 10)]]).rows[1][0]), []);
  const first = mon('fusling', 1, 1), second = mon('fusling', 1, 4), last = plain(1, 9), f = battle([[first, last], [second]]);
  assert.deepEqual(of(f, 'boom').map((e) => [e.by, e.hits[0].to, e.hits[0].hp]), [[first.u, second.u, 0], [second.u, last.u, 5]]);
  assert.deepEqual(health(f.rows[0][0]), [5]);
});

test('eat: the first one it defeats in a battle makes it stronger for good, the second one does not', () => {
  for (const [evolved, more] of [[false, 2], [true, 4]]) {
    const eater = mon('voidling', 3, 9, evolved), f = battle([[eater], [plain(1, 3), plain(1, 3), plain(1, 3)]]);
    assert.deepEqual(of(f, 'grow'), [{ t: 'grow', who: eater.u, n: more, atk: 3 + more, hp: 8 + more }]);
    assert.deepEqual(f.grown, { [eater.u]: more });
    assert.equal(f.rows[1][0].length, 0);
  }
});

test('grow and charge: every morning, for itself and for the one in front', () => {
  const goat = plain(2, 3), beetle = mon('coilbit', 3, 3), numbers = (row) => grow(row).map((m) => [m.atk, m.hp]);
  assert.deepEqual(numbers([goat]), [[4, 5]]);
  assert.deepEqual(numbers([{ ...goat, evolved: true }]), [[5, 6]]);
  assert.deepEqual(numbers([goat, beetle]), [[6, 7], [3, 3]], 'both at once');
  assert.deepEqual(numbers([goat, { ...beetle, evolved: true }]), [[7, 8], [3, 3]]);
  assert.deepEqual(numbers([beetle, goat]), [[3, 3], [4, 5]], 'nobody stands in front of it');
  assert.deepEqual(numbers([mon('kilnling', 0, 6), beetle]), [[0, 8], [3, 3]], 'who hits by health only needs health');
});

test('hearts: Cinderpaw costs two of them, everybody else one', () => {
  assert.deepEqual(IDS.filter((id) => heartsOf(mon(id, 1, 1)) === 2), ['cinderpaw']);
  assert.ok(IDS.every((id) => id === 'cinderpaw' || heartsOf(mon(id, 1, 1)) === 1));
});

// ---------------------------------------------------------------- battles

test('both battles run on one clock, and both sides strike before anybody falls', () => {
  const f = battle([[plain(5, 5)], [plain(5, 5)]], [[plain(1, 2)], [plain(1, 2)]]);
  assert.deepEqual(f.steps.map((e) => e.t), ['clash', 'fall', 'clash', 'fall']);
  assert.equal(f.steps[0].hits.length, 4);
  assert.deepEqual(f.rows, [[[], []], [[], []]]);
});

test('a battle that goes nowhere ends, and whoever is still there has made it', () => {
  const f = battle([[plain(0, 5)], [plain(0, 5)]]);
  assert.equal(f.clashes, LAST_CLASH);
  assert.equal(f.rows[1][0].length, 1);
});

test('on a boss day whoever has nobody left to fight goes where the fighting is, on both sides', () => {
  const helper = plain(9, 50), f = battle([[helper], [plain(1, 5)]], [[plain(1, 90)], [plain(1, 90)]], true);
  assert.deepEqual(of(f, 'over'), [{ t: 'over', who: [helper.u], gate: 1, why: 'free' }]);
  const winner = plain(9, 50), g = battle([[plain(1, 5)], [winner]], [[plain(1, 90)], [plain(1, 90)]], true);
  assert.deepEqual(of(g, 'over'), [{ t: 'over', who: [winner.u], gate: 1, why: 'free' }]);
  assert.equal(of(battle([[plain(9, 50)], [plain(1, 5)]], [[plain(1, 90)], [plain(1, 90)]]), 'over').length, 0, 'on other days everybody stays');
});

/** Follows the steps like the view does. They have to tell the whole story, or the playback ends somewhere else than the rules. */
function replay({ lines, crowds, steps }) {
  const rows = [lines, crowds].map((side) => side.map((row) => row.map(clone))), all = () => rows.flat(2), unit = (u) => all().find((m) => m.u === u) ?? assert.fail(`${u} is not there any more`);
  const land = (hits) => { for (const h of hits) { const m = unit(h.to); unit(h.by); assert.equal(h.hp, Math.max(0, m.hp - h.n)); m.hp = h.hp; } };
  const drop = (us) => rows.forEach((side) => side.forEach((row, gate) => { side[gate] = row.filter((m) => !us.includes(m.u)); }));
  let gone = [];
  steps.forEach((e, i) => {
    if (e.t !== 'boom' && e.t !== 'grow') { drop(gone); gone = []; }
    if (e.t === 'clash' || e.t === 'dive') land(e.hits);
    else if (e.t === 'howl') { unit(e.by); unit(e.who); land(e.hits); }
    else if (e.t === 'boom') land(e.hits);
    else if (e.t === 'fall') { for (const u of e.who) assert.equal(unit(u).hp, 0); gone = e.who; }
    else if (e.t === 'grow') Object.assign(unit(e.who), { atk: e.atk, hp: e.hp });
    else if (e.t === 'heal') { unit(e.by).hp = e.hp; if (e.to) unit(e.to).hp = e.toHp; }
    else if (e.t === 'over') { const side = rows[0].flat().some((m) => e.who.includes(m.u)) ? 0 : 1, who = e.who.map(unit); drop(e.who); rows[side][e.gate].push(...who); }
    else if (e.t === 'inn') for (const [u, atk, hp] of e.all) Object.assign(unit(u), { atk, hp });
    else assert.fail(`step ${i}: ${e.t}`);
  });
  drop(gone);
  return rows;
}

// ---------------------------------------------------------------- the run

test('a run begins with nine of the twelve kinds, three monsters each, and four at every gate', () => {
  const s = start();
  assert.equal(new Set(s.kinds).size, IDS.length - LEFT_OUT);
  assert.deepEqual([s.day, s.phase, s.hearts], [1, 'hire', HEARTS]);
  assert.deepEqual(s.lines.map((l) => l.length), [START, START]);
  assert.deepEqual(s.crowds.map((c) => c.length), [CROWD, CROWD]);
  assert.equal(new Set(s.crowds.flat().map((m) => m.id)).size, 2 * CROWD, 'nobody twice');
  for (const m of s.lines.flat()) assert.equal(m.hp, KINDS[m.id].hp);
  for (const m of s.crowds.flat()) assert.equal(m.hp, KINDS[m.id].hp + WILD[1], 'the crowd is wild');
  assert.ok([...s.lines, ...s.crowds].flat().every((m) => s.kinds.includes(m.id)));
  assert.equal(start('x', 1).first, 1);
});

test('the same seed is the same run, whoever plays it and however it goes, another seed is another one', () => {
  assert.deepEqual(start('one'), start('one'));
  assert.notDeepEqual(start('one').crowds, start('two').crowds);
  const run = (pick) => { let s = start('one'); s = hireBoth(s, pick); return fightDay(s); }, ids = (s) => s.crowds.map((c) => c.map((m) => m.id));
  assert.deepEqual(ids(run([0, 0])), ids(run([3, 2])), 'the crowds do not depend on who was hired');
});

const ready = (s, on = true) => ({ type: 'ready', on, day: s.day, phase: s.phase });
/** Both hire and are ready. */
function hireBoth(s, pick = [0, 0]) {
  for (const seat of [0, 1]) s = act(s, seat, { type: 'hire', u: s.crowds[1 - seat][pick[seat]].u });
  for (const seat of [0, 1]) s = act(s, seat, ready(s));
  assert.equal(s.phase, 'arrange');
  return s;
}
function fightDay(s) { const { day, phase } = s; for (const seat of [0, 1]) s = act(s, seat, { type: 'ready', on: true, day, phase }); return s; }

test('hiring: from the crowd at the other gate only, and it can be changed until both are ready', () => {
  let s = start();
  assert.equal(act(s, 0, { type: 'hire', u: s.crowds[0][0].u }), s, 'not from my own gate');
  assert.equal(act(s, 0, ready(s)), s, 'not ready without a hire');
  s = act(s, 0, { type: 'hire', u: s.crowds[1][0].u });
  s = act(s, 0, ready(s));
  assert.deepEqual(s.ready, [true, false]);
  s = act(s, 0, ready(s, false));
  assert.deepEqual(s.ready, [false, false], 'taken back');
  s = act(act(s, 0, ready(s)), 0, { type: 'hire', u: s.crowds[1][1].u });
  assert.deepEqual([s.hires[0], s.ready[0]], [s.crowds[1][1].u, false], 'another one takes it back, too');
  s = act(s, 1, { type: 'hire', u: s.crowds[0][2].u });
  s = act(s, 1, ready(s));
  const crowds = s.crowds, done = act(s, 0, ready(s));
  assert.equal(done.phase, 'arrange');
  assert.deepEqual(done.crowds.map((c) => c.map((m) => m.u)), [crowds[0].filter((_, i) => i !== 2), crowds[1].filter((_, i) => i !== 1)].map((c) => c.map((m) => m.u)), 'whoever was hired does not attack');
});

test('a wish is a sign for the partner and changes nothing else', () => {
  let s = start();
  assert.equal(act(s, 0, { type: 'wish', u: s.crowds[1][0].u }), s, 'only about my own gate');
  const wish = { type: 'wish', u: s.crowds[0][1].u };
  s = act(s, 1, { type: 'hire', u: s.crowds[0][0].u });
  const asked = act(s, 0, wish);
  assert.deepEqual([asked.wishes, asked.hires], [[wish.u, null], s.hires]);
  assert.deepEqual(act(asked, 0, wish).wishes, [null, null]);
});

test('whoever is hired calms down, a second one of a kind evolves the first and every further one makes it grow', () => {
  const line = [plain(2, 3)], wild = (id, more = 9) => ({ ...mon(id, KINDS[id].atk + more, KINDS[id].hp + more) });
  const [, joined] = welcome(line, wild('snaplet'));
  assert.deepEqual([joined.atk, joined.hp, joined.evolved], [KINDS.snaplet.atk, KINDS.snaplet.hp, false]);
  const twice = welcome(line, wild('twigator'));
  assert.deepEqual([twice.length, twice[0].u, twice[0].evolved, twice[0].atk, twice[0].hp], [1, line[0].u, true, 2 + EVOLVE, 3 + EVOLVE]);
  const thrice = welcome(twice, wild('twigator'));
  assert.deepEqual([thrice.length, thrice[0].atk, thrice[0].hp], [1, 2 + 2 * EVOLVE, 3 + 2 * EVOLVE]);
  assert.equal(welcome([mon('kilnling', 0, 6)], wild('kilnling'))[0].atk, 0);
  assert.equal(EVOLVE, 3);
});

test('a sixth one pushes the weakest out, and until both are ready somebody else can go instead', () => {
  let s = clone(start());
  s.lines[0] = ['beatkin', 'cinderpaw', 'snaplet', 'embercrow', 'snipkin'].map((id, i) => ({ ...mon(id, 5, i === 3 ? 4 : 5) }));
  s.crowds[1][0] = mon('voidling', 9, 9);
  s = hireBoth(s);
  assert.deepEqual(s.lines[0].map((m) => m.id), ['beatkin', 'cinderpaw', 'snaplet', 'voidling', 'snipkin', 'embercrow'], 'the new one takes its place');
  const strong = welcome(['beatkin', 'cinderpaw', 'snaplet', 'snipkin'].map((id) => mon(id, 5, 5)).concat(mon('kilnling', 0, 6)), mon('voidling', 9, 9));
  assert.equal(strong[5].id, 'snipkin', 'whoever hits by health counts twice, and of equals the last one goes');
  const [first, , , , , sixth] = s.lines[0];
  s = act(s, 0, { type: 'swap', a: first.u, b: sixth.u });
  assert.equal(s.lines[0][5].id, 'beatkin');
  s = fightDay(s);
  assert.deepEqual(s.lines[0].map((m) => m.id), ['embercrow', 'cinderpaw', 'snaplet', 'voidling', 'snipkin']);
});

test('arranging: my own line only, and it takes my own ready back', () => {
  let s = hireBoth(start());
  const [a, b] = s.lines[0];
  assert.equal(act(s, 1, { type: 'swap', a: a.u, b: b.u }), s, 'not the line of the other');
  assert.equal(act(s, 0, { type: 'swap', a: a.u, b: a.u }), s);
  assert.equal(act(start(), 0, { type: 'swap', a: start().lines[0][0].u, b: start().lines[0][1].u }).last.n, 0, 'not while hiring');
  s = act(act(s, 0, ready(s)), 1, { type: 'swap', a: s.lines[1][0].u, b: s.lines[1][1].u });
  assert.deepEqual(s.ready, [true, false], 'what the partner moves does not count');
  s = act(s, 0, { type: 'swap', a: a.u, b: b.u });
  assert.deepEqual([s.lines[0][0].u, s.lines[0][1].u, s.ready[0]], [b.u, a.u, false]);
});

test('a battle costs a heart for everybody who is still standing, damage does not last, and the next morning comes', () => {
  let s = clone(hireBoth(start()));
  s.lines = [[plain(1, 1)], [mon('voidling', 9, 30)]];
  s.crowds = [[mon('cinderpaw', 9, 90), plain(9, 90)], [plain(1, 3), plain(1, 3)]];
  const f = fightDay(s);
  assert.deepEqual([f.day, f.phase, f.hearts], [2, 'hire', HEARTS - 3], 'two for Cinderpaw and one for the other');
  assert.deepEqual(f.taken, { cinderpaw: 2, twigator: 1 });
  assert.deepEqual(f.fight.hearts, [HEARTS, HEARTS - 3]);
  assert.deepEqual(f.fight.standing, s.crowds[0].map((m) => m.u));
  assert.deepEqual([f.lines[0][0].atk, f.lines[0][0].hp], [3, 3], 'back on its feet, and it grows every morning');
  assert.deepEqual([f.lines[1][0].atk, f.lines[1][0].hp], [11, 32], 'what it has eaten stays, what it has suffered does not');
  assert.deepEqual([f.hires, f.wishes, f.ready], [[null, null], [null, null], [false, false]]);
});

test('on boss days those who took the most hearts come back evolved, and nobody can be hired', () => {
  for (const day of Object.keys(BOSS).map(Number)) {
    let s = clone(hireBoth(start('boss')));
    const [a, b, c] = s.kinds;
    Object.assign(s, { day: day - 1, taken: { [b]: 1, [a]: 4 }, hearts: 99 });
    s.lines = [[plain(90, 900)], [plain(90, 900)]];
    s = fightDay(s);
    assert.deepEqual([s.day, s.phase, s.crowds.map((x) => x.length)], [day, 'arrange', [BOSS[day] / 2, BOSS[day] / 2]]);
    assert.deepEqual(s.crowds.flat().filter((m) => m.evolved).map((m) => m.id).sort(), [a, b].sort());
    for (const m of s.crowds.flat()) assert.equal(m.hp, KINDS[m.id].hp + WILD[day] + (m.evolved ? EVOLVE : 0));
    assert.equal(act(s, 0, { type: 'hire', u: s.crowds[1][0].u }), s);
    assert.ok(s.kinds.includes(c));
  }
  assert.deepEqual(wanted({ snaplet: 1, twigator: 3, beatkin: 1 }), ['twigator', 'beatkin', 'snaplet'], 'the most hearts first, then by name');
  assert.deepEqual(Object.keys(BOSS), ['4', '8']);
});

test('the run ends when no heart is left, or after the last day', () => {
  let s = clone(hireBoth(start()));
  Object.assign(s, { hearts: 1, lines: [[plain(1, 1)], [plain(1, 1)]] });
  s = fightDay(s);
  assert.deepEqual([s.phase, s.won, s.hearts, s.day, isOver(s)], ['over', false, 0, 1, true]);
  assert.equal(act(s, 0, ready(s)), s, 'nothing goes on after that');
  let t = clone(hireBoth(start()));
  Object.assign(t, { day: DAYS, hearts: 1, lines: [[plain(90, 900)], [plain(90, 900)]] });
  t = fightDay(t);
  assert.deepEqual([t.phase, t.won, t.day, t.hearts], ['over', true, DAYS, 1]);
});

test('everybody sees everything', () => {
  const s = start();
  assert.deepEqual(view(s, 0), s);
  assert.deepEqual(view(s, 1), s);
});

test('whatever is not a legal move gives back the same state and never throws', () => {
  const states = [start(), hireBoth(start()), (() => { let s = start(); while (!isOver(s)) s = fightDay(isBoss(s.day) ? s : hireBoth(s)); return s; })()];
  const odd = [undefined, null, 0, -1, 1.5, NaN, Infinity, '', '1', 'x', [], [1], {}, { u: 1 }, true, () => 1, '__proto__', 1e9];
  for (const s of states) {
    for (const action of odd) assert.equal(reduce(s, action, { seat: 0, now: 0 }), s);
    for (const type of ['hire', 'wish', 'swap', 'ready', 'fight', 'constructor', '__proto__', 'none', ...odd]) for (const x of odd) for (const seat of [0, 1]) {
      assert.equal(reduce(s, { type, u: x, a: x, b: x, on: x === true ? 'yes' : x, day: x, phase: x }, { seat, now: 0 }), s);
    }
    for (const seat of [undefined, null, 2, -1, '0', {}]) assert.equal(reduce(s, ready(s), { seat, now: 0 }), s);
    assert.equal(reduce(s, ready(s), undefined), s);
  }
  const s = hireBoth(start());
  assert.equal(act(s, 0, { type: 'ready', on: true, day: 1, phase: 'hire' }), s, 'a click for the step before');
  assert.equal(act(s, 0, { type: 'ready', on: true, day: 2, phase: 'arrange' }), s);
});

/** Whole runs with random moves. `each` sees every state. */
function wander(seed, each) {
  const rng = createRng(`wander-${seed}`);
  let s = start(`w${seed}`, seed % 2);
  each(s);
  for (let i = 0; !isOver(s); i++) {
    assert.ok(i < 5000, 'a run ends');
    const seat = rng.int(2), line = s.lines[seat], pick = (row) => rng.pick(row).u;
    const actions = s.phase === 'hire' ? [{ type: 'hire', u: pick(s.crowds[1 - seat]) }, { type: 'wish', u: pick(s.crowds[seat]) }] : [{ type: 'swap', a: pick(line), b: pick(line) }];
    const next = act(s, seat, rng.next() < 0.5 ? rng.pick(actions) : ready(s, rng.next() < 0.9));
    if (next === s) continue;
    assert.deepEqual([next.last.n, next.last.seat], [s.last.n + 1, seat]);
    s = next;
    each(s);
  }
  return s;
}

test('two hundred random runs keep every promise, and the steps of every battle lead to its outcome', () => {
  let battles = 0;
  const seen = new Set(), ends = [0, 0];
  for (let seed = 0; seed < 200; seed++) {
    let last = null;
    const end = wander(seed, (s) => {
      const all = [...s.lines, ...s.crowds].flat();
      assert.equal(new Set(all.map((m) => m.u)).size, all.length, 'everybody stands in one place');
      for (const line of s.lines) { assert.equal(new Set(line.map((m) => m.id)).size, line.length, 'a kind only once in a line'); assert.ok(line.length <= PLACES + (s.phase === 'arrange' ? 1 : 0)); }
      for (const m of all) assert.ok(Number.isInteger(m.atk) && Number.isInteger(m.hp) && m.hp > 0 && m.atk >= 0);
      assert.ok(s.hearts >= 0 && s.hearts <= HEARTS);
      if (!s.fight || s.fight === last) return;
      const f = last = s.fight, rows = replay(f), cost = f.crowds.flat().filter((m) => f.standing.includes(m.u)).reduce((n, m) => n + heartsOf(m), 0);
      battles++;
      f.steps.forEach((e) => seen.add(e.t));
      assert.deepEqual(rows[1].flat().map((m) => m.u).sort(), [...f.standing].sort());
      assert.equal(f.hearts[1], Math.max(0, f.hearts[0] - cost));
      assert.equal(s.hearts, f.hearts[1]);
      const sum = tally(f), total = (k) => Object.values(sum).reduce((n, t) => n + t[k], 0);
      assert.equal(total('dealt') + total('helped'), total('took'), 'every bit of damage has exactly one source');
      assert.equal(total('out'), f.steps.filter((e) => e.t === 'fall').flatMap((e) => e.who).length);
    });
    assert.deepEqual(JSON.parse(JSON.stringify(end)), end, 'plain JSON');
    ends[end.won ? 1 : 0]++;
  }
  assert.deepEqual([...seen].sort(), ['boom', 'clash', 'dive', 'fall', 'grow', 'heal', 'howl', 'inn', 'over'], 'everything has happened');
  assert.ok(battles > 400);
  assert.ok(ends[0] > ends[1] * 5, `random play should lose: ${ends}`);
});

// ---------------------------------------------------------------- words

test('every monster says in a sentence what it can do, in both forms, and has a sign', () => {
  for (const id of IDS) {
    const said = [false, true].map((evolved) => abilityLine(mon(id, 1, 1, evolved)));
    for (const line of said) assert.match(line, /^[A-Z].*\.$/);
    assert.ok(SIGNS[signOf(mon(id, 1, 1))]?.startsWith('<svg'));
    assert.equal(said[0] !== said[1], !['ox', 'hearts'].includes(signOf(mon(id, 1, 1))), `${id} gets better when it evolves`);
  }
});

test('the card of somebody in a crowd says what it would be in the line', () => {
  const crowd = (id, evolved = false) => ({ ...mon(id, KINDS[id].atk + 5, KINDS[id].hp + 5, evolved) }), line = [mon('fusling', 3, 2)];
  assert.equal(cardOf(crowd('twigator'), { line }).lines[1], 'Hired, it has 2 attack and 3 health.');
  assert.equal(cardOf(crowd('fusling'), { line }).lines[1], 'Yours evolves into Boomconda with 6 attack and 5 health, and does 8 damage when it falls.');
  assert.equal(cardOf(crowd('fusling'), { line, mine: false }).lines[1].slice(0, 27), 'Theirs evolves into Boomcon');
  assert.equal(cardOf(crowd('fusling'), { line: [mon('fusling', 6, 5, true)] }).lines[1], 'Yours grows to 9 attack and 8 health.');
  assert.equal(cardOf(crowd('kilnling'), { line }).lines[1], 'Hired, it has 6 attack and 6 health.');
  assert.equal(cardOf(mon('twigator', 2, 3)).lines.length, 1);
  for (const id of IDS) for (const mine of [true, false]) for (const twin of [[], [mon(id, 3, 3)], [mon(id, 6, 6, true)]]) {
    const { title, lines } = cardOf(crowd(id), { line: twin, mine });
    assert.equal(title, nameOf({ id, evolved: false }));
    assert.ok(lines.length === 2 && lines.every((x) => /^[A-Z].*\.$/.test(x) && !/undefined|NaN|null/.test(x)), lines.join(' '));
    assert.ok(lines.join(' ').length <= 190, `too long for a phone: ${lines.join(' ')}`);
  }
});

test('a boss day says who comes back', () => {
  assert.match(bossCard(4, {}).lines[0], /nobody has/);
  assert.match(bossCard(4, { twigator: 2, fusling: 1 }).lines[0], /Barkodile \(2\), Boomconda \(1\)/);
  assert.match(bossCard(4, { twigator: 2, fusling: 1 }).lines[1], /^Four others/);
  assert.match(bossCard(8, Object.fromEntries(IDS.slice(0, 7).map((id) => [id, 1]))).lines[1], /^One other comes/);
  assert.match(dayCard(3).lines[0], new RegExp(`${WILD[3]} more attack`));
});

test('what everybody contributed: the drummer gets the credit for its part', () => {
  const front = plain(1, 9), drummer = mon('beatkin', 2, 5), foe = plain(1, 7), lines = [[front, drummer], []], crowds = [[foe], []], f = { lines, crowds, ...fight({ lines, crowds }) }, sum = tally(f);
  assert.deepEqual([sum[front.u].dealt, sum[drummer.u].helped, sum[foe.u].took, sum[front.u].out], [3, 4, 7, 1], 'three clashes of 1 + 2, the last one only needs 1');
  assert.deepEqual(tallyWords(sum[drummer.u]), ['helped with 4']);
  assert.deepEqual(tallyWords(sum[drummer.u], true), ['helped 4']);
  assert.deepEqual(tallyWords(sum[front.u]), ['3 damage', 'beat 1', 'took 3']);
  assert.deepEqual(tallyWords({}), []);
});

// ---------------------------------------------------------------- a state from a page that cannot be trusted

const shown = ({ seed, next, ...rest }) => rest;

test('a real state passes the vet as it is', () => {
  for (let seed = 0; seed < 25; seed++) wander(seed, (s) => assert.deepEqual(vetted(clone(s)), shown(s)));
});

/** Every place in a state, as a path. */
const paths = (v, at = []) => [at, ...(v && typeof v === 'object' ? Object.keys(v).flatMap((k) => paths(v[k], [...at, k])) : [])];
/** What the view does with a state before it draws it. */
function read(s) {
  const v = vetted(s), texts = [], walk = (x) => { if (typeof x === 'string') texts.push(x); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { texts.push(k); walk(y); } else assert.ok(x === null || typeof x === 'boolean' || Number.isInteger(x), `${x}`); };
  walk(v);
  for (const t of texts) assert.match(t, /^\w{1,12}$/, 'only known words');
  const everybody = [...v.lines, ...v.crowds, ...(v.fight ? [...v.fight.lines, ...v.fight.crowds] : [])].flat();
  for (const m of everybody) for (const line of v.lines) cardOf(m, { line });
  assert.equal(new Set([...v.lines, ...v.crowds].flat().map((m) => m.u)).size, [...v.lines, ...v.crowds].flat().length);
  if (v.fight) tally(v.fight);
  for (const day of [1, 4, 8]) if (isBoss(day)) bossCard(day, v.taken);
  v.lines.forEach((line) => { dressed(line, v.day); grow(line); line.map(calm); });
  return v;
}

test('a poisoned state is cleaned, whatever is wrong with it', () => {
  const states = [];
  wander(3, (s) => { if (s.fight && s.fight.steps.length > 8) states.push(s); });
  const real = clone(states.at(-1)), hiring = clone(states.find((s) => s.phase === 'hire' && s.hires[0])), bad = '<img src=x onerror="window.pwned=1">';
  const poison = [bad, null, undefined, -1, 1e99, NaN, 1.5, '7', [], [bad], {}, { u: bad, id: bad }, { length: 1e9 }, true, '__proto__', 'constructor'];
  let n = 0;
  for (const x of poison) read(x);
  for (const s of [real, hiring]) for (const path of paths(s).slice(1)) for (let i = 0; i < 3; i++) { // every place in it, each time with other values
    const forged = clone(s);
    path.slice(0, -1).reduce((o, k) => o[k], forged)[path.at(-1)] = poison[n++ % poison.length];
    read(forged);
  }
  assert.ok(n > 1500, `${n} forged states`);
  const twice = clone(real);
  twice.lines[1] = clone(twice.lines[0]);
  assert.equal(read(twice).lines[1].length, 0, 'nobody stands in two places');
  const crowded = clone(real);
  crowded.crowds[0] = Array.from({ length: 5000 }, () => mon('twigator', 1, 1));
  assert.ok(read(crowded).crowds[0].length <= 6);
});

// ---------------------------------------------------------------- the bots

test('the bots play by the rules: a run of each', () => {
  for (const bot of ['random', 'safe', 'self', 'both', 'greed']) {
    const run = play(1, [bot, bot], { careful: 2 });
    assert.equal(run.days.length, DAYS);
    assert.ok(run.lost >= 0);
  }
});
