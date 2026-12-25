import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { aboutAnimal, deeds, whatWords, whenWords } from '../../js/games/halves/about.js';
import { beatsOf, playTime } from '../../js/games/halves/beats.js';
import { LIMIT, animal, newFight, run } from '../../js/games/halves/fight.js';
import { BODIES, BODY_IDS, HEADS, HEAD_IDS } from '../../js/games/halves/halves.js';
import { FIGHTS, HEARTS, LINE, POOL, START, STOP_MS, enemyOf, isOver, kindOf, lineOf, reduce, seatOf, setup, swapped, view } from '../../js/games/halves/logic.js';
import { BOSSES, BOSS_IDS } from '../../js/games/halves/packs.js';
import { newTally } from '../../js/games/halves/tally.js';
import { vetted } from '../../js/games/halves/vet.js';

const plain = (atk, hp) => ({ u: 0, s: 0, head: null, hl: 1, body: null, bl: 1, hp, atk, n: 0, guard: 0 });
/** Fights from start to end without touching anything. `at` collects the lines at the stop and at the end. */
function fight(ours, theirs) {
  const f = newFight(ours, theirs), log = [], at = [];
  for (;;) { const end = run(f, log); at.push({ end, clash: f.clash, ours: f.lines[0].map((x) => `${x.head} ${x.atk}/${x.hp}`), theirs: f.lines[1].map((x) => `${x.atk}/${x.hp}`) }); if (end !== 'stop') return { end, log, at, clash: f.clash, lines: f.lines }; }
}
const pair = (head, body, o) => animal(head, body, o);
const reacts = (log, u) => log.filter((e) => e.t === 'react' && e.u === u);
const freeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };

// ---------------------------------------------------------------- the example of the pitch

test('the example: Hedgehog on Hen and Vulture on Porcupine kill the bear before it has fought', () => {
  const { at, end, log } = fight([pair('hedgehog', 'hen'), pair('vulture', 'porcupine')], [plain(3, 8), plain(6, 9)]); // boar in front, bear at the back
  assert.deepEqual([HEADS.hedgehog.hp[0], HEADS.vulture.hp[0], BODIES.hen.atk[0], BODIES.porcupine.atk[0]], [7, 4, 1, 2]);
  const bear = log.findIndex((e) => e.t === 'fall' && e.u === 12), clashes = log.slice(0, bear).filter((e) => e.t === 'clash');
  assert.equal(clashes.length, 5, 'the bear dies in the fifth clash');
  assert.ok(clashes.every((e) => e.b === 11), 'without having fought');
  assert.equal(at[0].end, 'stop'); // the first animal of ours has fallen, chicks do not count
  assert.equal(end, 'won');
});

test('the example with the bodies swapped: the boar dies, but the bear arrives with 3 health', () => {
  const { at, end, log } = fight([pair('hedgehog', 'porcupine'), pair('vulture', 'hen')], [plain(3, 8), plain(6, 9)]);
  const boar = log.findIndex((e) => e.t === 'fall' && e.u === 11), before = log.slice(0, boar), hurt = before.filter((e) => e.t === 'hit' && e.u === 12);
  assert.ok(boar > 0);
  assert.equal(before.some((e) => e.t === 'fall' && e.u === 12), false);
  assert.equal(hurt.at(-1).hp, 3, 'the bear arrives with 3 health');
  assert.equal(at[0].end, 'stop');
  assert.equal(end, 'lost');
});

test('the chick mill of the pitch: every fallen chick wakes the Vulture', () => {
  const { log } = fight([pair('hedgehog', 'hen'), pair('vulture', 'porcupine')], [plain(3, 8), plain(6, 9)]);
  const mill = reacts(log, 2);
  assert.ok(mill.every((e) => e.why === 'fall'));
  assert.ok(mill.filter((e) => e.by >= 20).length >= 2);
});

test('the wake-up call: Rooster on Elephant behind Owl on Monkey fires three times', () => {
  const { log } = fight([pair('rooster', 'monkey'), pair('owl', 'monkey'), pair('rooster', 'elephant')], [plain(1, 90)]);
  assert.equal(reacts(log, 3).length, 3);
  assert.equal(log.slice(0, log.findIndex((e) => e.t === 'clash')).filter((e) => e.t === 'hit' && e.by === 3).length, 3, 'all of them before the first clash');
});

// ---------------------------------------------------------------- the rules of a fight

test('both front animals hit at the same time, and an empty field is a win', () => {
  const { end, clash } = fight([plain(5, 5)], [plain(5, 5)]);
  assert.deepEqual([end, clash], ['won', 1]);
});

test('an animal reacts at most three times, and the blow that kills is not "hurt"', () => {
  const long = fight([pair('hedgehog', 'gecko', { hl: 3 }), pair('sloth', 'crocodile', { hl: 3 })], [plain(1, 60)]);
  assert.equal(reacts(long.log, 1).length, LIMIT);
  const once = fight([pair('hedgehog', 'elephant')], [plain(7, 50)]);
  assert.equal(reacts(once.log, 1).length, 0);
});

test('the fight stops once, when the first animal falls. A chick does not stop it', () => {
  const f = newFight([pair('rooster', 'hen'), pair('shark', 'crocodile')], [plain(9, 40)]), log = [];
  assert.equal(run(f, log), 'stop');
  const falls = log.filter((e) => e.t === 'fall').map((e) => e.u);
  assert.equal(falls[0], 20, 'the chick fell first');
  assert.ok(falls.includes(1));
  assert.equal(run(f, log), 'lost'); // the second one falls as well, without another stop
});

test('every head can wake its animal, and every body does something that is seen', () => {
  const seen = new Set(), did = new Set(), rng = createRng('all');
  const effect = { chick: 'chick', last: 'hit', front: 'hit', roar: 'atk', stink: 'atk', guard: 'guard', drag: 'drag', grow: 'hp', sting: 'hit', feed: 'hp' };
  for (let i = 0; i < 400; i++) {
    const make = () => { const h = rng.shuffle(HEAD_IDS), b = rng.shuffle(BODY_IDS); return h.slice(0, 5).map((id, k) => pair(id, b[k], { hl: 1 + rng.int(3), bl: 1 + rng.int(3) })); };
    const ours = make(), theirs = make(), who = new Map([...ours.map((x, k) => [k + 1, x]), ...theirs.map((x, k) => [k + 11, x])]);
    const { log, end } = fight(ours, theirs);
    assert.ok(end === 'won' || end === 'lost');
    log.forEach((e, k) => {
      if (e.t !== 'react') return;
      const x = who.get(e.u);
      if (e.why !== 'nudge') seen.add(x.head);
      const next = log[k + 1], { what } = BODIES[x.body];
      if (effect[what] && next?.t === effect[what]) did.add(x.body);
      if (what === 'behind' && log.some((y) => y.t === 'react' && y.why === 'nudge' && y.by === e.u)) did.add(x.body);
      if (what === 'copy' && next && next.t !== 'react' && next.t !== 'clash') did.add(x.body);
      assert.ok(e.n <= LIMIT);
    });
    for (const line of [ours, theirs]) for (const x of line) assert.ok(x.atk >= 1 && x.hp >= 0);
  }
  assert.deepEqual(HEAD_IDS.filter((id) => !seen.has(id)), []);
  assert.deepEqual(BODY_IDS.filter((id) => !did.has(id)), []);
});

test('a Lyrebird body does what the animal right ahead of it does, also behind another Lyrebird and when it has just fallen', () => {
  const two = fight([pair('tortoise', 'gecko'), pair('rooster', 'lyrebird', { bl: 3 }), pair('rooster', 'lyrebird')], [plain(1, 30)]);
  assert.deepEqual(two.log.filter((e) => e.t === 'hp').map((e) => [e.us[0], e.n]).slice(0, 3), [[2, BODIES.gecko.n[2]], [3, BODIES.gecko.n[0]], [1, BODIES.gecko.n[0]]], 'each at its own level');
  const alone = fight([pair('rooster', 'lyrebird'), pair('rooster', 'lyrebird')], [plain(1, 3)]);
  assert.equal(alone.log.filter((e) => e.t === 'react').length, 2, 'with nobody ahead of them they do nothing');
  const fallen = fight([pair('sloth', 'elephant'), pair('possum', 'lyrebird')], [plain(1, 40), pair('rooster', 'porcupine', { bl: 3 }), pair('rooster', 'porcupine', { bl: 1 })]);
  const at = fallen.log.findIndex((e) => e.t === 'react' && e.u === 2);
  assert.deepEqual([fallen.log[at].why, fallen.log[at + 1].t, fallen.log[at + 1].n], ['fall', 'hit', BODIES.elephant.n[0]], 'it fell behind the Sloth on Elephant');
});

test('fights end with any halves: doubles, any level, any swap at the stop', () => {
  const rng = createRng('any'), make = () => Array.from({ length: 1 + rng.int(5) }, () => pair(rng.pick(HEAD_IDS), rng.pick(BODY_IDS), { hl: 1 + rng.int(3), bl: 1 + rng.int(3) }));
  for (let i = 0; i < 4000; i++) {
    const f = newFight(make(), make()), log = [];
    let end = run(f, log);
    if (end === 'stop') { const live = f.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u), two = () => rng.shuffle(live).slice(0, 2); if (live.length > 1) f.lines[0] = swapped(f.lines[0], [two(), two()], rng.int(2)); end = run(f, log); }
    assert.ok((end === 'won' || end === 'lost') && log.length < 1500, `${end} after ${log.length} steps`); // the vetting keeps 1500
  }
});

test('after the stop, health and reactions go with the head, attack goes with the body, and both animals react at once', () => {
  const line = [{ ...pair('hedgehog', 'crocodile'), u: 2, hp: 2, n: 3, hi: 1, bi: 1 }, { ...pair('sloth', 'hen'), u: 3, hp: 11, n: 0, hi: 2, bi: 2 }];
  const heads = swapped(line, [[2, 3], null], 0), bodies = swapped(line, [null, [2, 3]], 0);
  assert.deepEqual(heads.map((x) => [x.head, x.hp, x.n, x.body, x.atk]), [['sloth', 11, 0, 'crocodile', 4], ['hedgehog', 2, 3, 'hen', 1]]);
  assert.deepEqual(bodies.map((x) => [x.head, x.hp, x.n, x.body, x.atk]), [['hedgehog', 2, 3, 'hen', 1], ['sloth', 11, 0, 'crocodile', 4]]);
  assert.equal(line[0].head, 'hedgehog', 'the line itself is not changed');
  const f = { lines: [bodies, [{ ...plain(1, 50), u: 11, s: 1 }]], clash: 3, begun: true, stopped: true, fallen: true, next: 20, front: [null, '11null'] }, log = [];
  run(f, log);
  assert.deepEqual([log[0].t, log[0].u, log[0].why], ['react', 3, 'fresh']); // the hedgehog has already reacted three times
});

test('a state that a hostile host made up cannot keep a fight from ending', () => {
  for (const n of [-1e9, NaN, undefined, '-5', null]) {
    const line = (u, length) => Array.from({ length }, (_, i) => ({ ...pair(i ? 'oyster' : 'sloth', 'gecko'), u: u + i, n })), lines = [line(1, 2000), line(5001, 2000)];
    const s = { ...start(), phase: 'stop', fight: { k: 1, part: 1, from: lines, steps: [], lines, clash: 1, next: 20, front: [null, null], end: 'stop', tally: newTally([], []) }, stop: { swaps: [null, null], here: [true, true], until: 0 } };
    assert.ok(both(s).fight.steps.length < 5000);
  }
});

test('the longest fights, five against five, are shown in 15 to 35 seconds', () => {
  const rng = createRng('time'), all = [];
  for (let i = 0; i < 60; i++) {
    const make = () => { const h = rng.shuffle(HEAD_IDS), b = rng.shuffle(BODY_IDS); return h.slice(0, 5).map((id, k) => pair(id, b[k])); }, f = newFight(make(), make());
    let ms = 0, log = [], end = run(f, log);
    ms += playTime(log);
    assert.equal(beatsOf(log).flatMap((b) => b.steps).length, log.length);
    if (end === 'stop') { log = []; end = run(f, log); ms += playTime(log); }
    all.push(ms);
  }
  assert.ok(Math.min(...all) > 15000 && Math.max(...all) < 35000, `${Math.min(...all)} to ${Math.max(...all)}`);
});

// ---------------------------------------------------------------- the run

const start = (seed = 's', startingSeat = 0) => setup({ seed, startingSeat });
const act = (s, seat, action, now = 0) => reduce(s, { k: s.k, ...action }, { seat, now });
const both = (s, now = 0) => act(act(s, 0, { type: 'ready', on: true }, now), 1, { type: 'ready', on: true }, now);
/** Two bots that choose by chance, but legally. Calls `look` with every state. */
function playRun(seed, look = () => {}) {
  const rng = createRng(`play ${seed}`);
  let s = freeze(start(seed, rng.int(2))), now = 0;
  const go = (seat, action) => { const next = act(s, seat, action, now); assert.notEqual(next, s, `refused ${JSON.stringify(action)} in ${s.phase}`); s = freeze(next); look(s); };
  look(s);
  for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
    now += 60000;
    if (s.phase === 'pick') { const [a, b] = rng.shuffle([0, 1, 2]); go(0, { type: 'pick', i: a }); go(1, { type: 'pick', i: b }); }
    if (s.phase === 'plan') for (const seat of [0, 1]) { const n = s[kindOf(s, seat)].length; if (n > 1) { const [a, b] = rng.shuffle([...Array(n).keys()]); go(seat, { type: 'swap', a, b }); } }
    if (s.phase === 'stop') { const live = s.fight.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u), [a, b] = rng.shuffle(live); go(rng.int(2), { type: 'swap', a, b }); }
    if (s.phase === 'loot' && s.fight.end === 'won') for (const seat of [0, 1]) go(seat, { type: 'take', i: rng.int(enemyOf(s).length) });
    go(0, { type: 'ready', on: true }); go(1, { type: 'ready', on: true });
  }
  return s;
}

test('a run begins with three halves each, three packs on show and one of three bosses', () => {
  const s = start();
  assert.deepEqual([s.heads.length, s.bodies.length, s.offers.length, s.hearts, s.phase], [START, START, 3, HEARTS, 'pick']);
  assert.deepEqual([s.pool.heads.length, s.pool.bodies.length], [POOL, POOL]);
  assert.ok(BOSS_IDS.includes(s.boss));
  for (const pack of s.offers) for (const x of pack) assert.ok(s.pool.heads.includes(x.head) && s.pool.bodies.includes(x.body));
  assert.deepEqual([kindOf(s, 0), kindOf(s, 1), kindOf(start('s', 1), 0), seatOf(s, 'heads')], ['heads', 'bodies', 'bodies', 0], 'the jobs swap in a rematch');
});

test('the same seed gives the same run, another seed another one', () => {
  assert.deepEqual(start('a'), start('a'));
  assert.deepEqual(playRun('same'), playRun('same'));
  const all = Array.from({ length: 30 }, (_, i) => JSON.stringify([start(`x${i}`).pool, start(`x${i}`).offers]));
  assert.equal(new Set(all).size, 30);
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => start(`b${i}`).boss)).size, 3);
});

test('whole runs come to an end, stay plain JSON, and never change an old state', () => {
  const ends = new Set();
  for (let i = 0; i < 60; i++) {
    let n = -1;
    const s = playRun(`run ${i}`, (x) => {
      assert.equal(x.last.n, n + 1); n = x.last.n;
      assert.deepEqual(JSON.parse(JSON.stringify(x)), x);
      assert.ok(x.hearts >= 0 && x.hearts <= HEARTS && x.results.length <= FIGHTS - 1 && lineOf(x).length <= LINE);
      assert.equal(view(x, 0), x);
    });
    assert.ok(isOver(s) && s.phase === 'over');
    assert.equal(s.won, s.fight.end === 'won');
    if (!s.won) assert.equal(s.hearts, 0);
    ends.add(s.results.length);
  }
  assert.ok(ends.size > 1);
});

test('two packs are chosen, one each, and both are fought before the next choice', () => {
  let s = start('road');
  s = act(s, 0, { type: 'pick', i: 2 });
  assert.equal(act(s, 1, { type: 'pick', i: 2 }), s, 'the pack of the other one is taken');
  assert.equal(act(s, 1, { type: 'ready', on: true }), s, 'no Ready without a pick');
  s = act(s, 1, { type: 'pick', i: 0 });
  s = both(s);
  assert.deepEqual([s.phase, s.road, enemyOf(s)], ['plan', [2, 0], s.offers[2]]);
});

test('Ready can be taken back, a change takes mine back, and an old click does not count for the next decision', () => {
  let s = both(act(act(start('r'), 0, { type: 'pick', i: 0 }), 1, { type: 'pick', i: 1 }));
  s = act(s, 0, { type: 'ready', on: true });
  assert.deepEqual(s.ready, [true, false]);
  assert.deepEqual(act(s, 0, { type: 'ready', on: false }).ready, [false, false]);
  assert.deepEqual(act(s, 0, { type: 'swap', a: 0, b: 1 }).ready, [false, false]);
  assert.deepEqual(act(s, 1, { type: 'swap', a: 0, b: 1 }).ready, [true, false], 'the Ready of the other one stays');
  const old = s.k, next = act(s, 1, { type: 'ready', on: true });
  assert.notEqual(next.phase, 'plan');
  assert.equal(reduce(next, { type: 'ready', on: true, k: old }, { seat: 0, now: 0 }), next);
});

test('I move only my own halves', () => {
  const s = both(act(act(start('own'), 0, { type: 'pick', i: 0 }), 1, { type: 'pick', i: 1 })), a = act(s, 0, { type: 'swap', a: 0, b: 2 }), b = act(s, 1, { type: 'swap', a: 0, b: 2 });
  assert.deepEqual([a.heads.map((x) => x.id), a.bodies], [[s.heads[2], s.heads[1], s.heads[0]].map((x) => x.id), s.bodies]);
  assert.deepEqual([b.heads, b.bodies[0]], [s.heads, s.bodies[2]]);
});

/** Plays on by chance until a state fits. */
function find(want) {
  for (let i = 0; i < 300; i++) { let found = null; playRun(`find ${i}`, (s) => { if (!found && want(s)) found = s; }); if (found) return found; }
  throw new Error('no such state');
}

test('the stop: one swap each, it can be taken back, and it goes on when both are ready or the time is over', () => {
  const s = find((x) => x.phase === 'stop' && !x.stop.swaps[0] && !x.stop.swaps[1] && x.fight.lines[0].filter((y) => y.head !== 'chick').length > 2), [a, b, c] = s.fight.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u);
  const one = act(s, 0, { type: 'swap', a, b });
  assert.deepEqual(one.stop.swaps[0], [a, b]);
  assert.equal(act(one, 0, { type: 'swap', a: b, b: a }).stop.swaps[0], null, 'the same two once more take it back');
  assert.deepEqual(act(one, 0, { type: 'swap', a, b: c }).stop.swaps[0], [a, c], 'another swap takes its place');
  assert.equal(act(s, 0, { type: 'swap', a, b: 11 }), s);
  assert.equal(act(s, 0, { type: 'swap', a, b: 1 === a ? 999 : 1 }), s, 'the fallen are out');
  assert.equal(both(one).fight.part, 2);

  let t = act(s, 0, { type: 'here' }, 1000);
  assert.equal(t.stop.until, s.stop.until, 'the clock waits for the slower playback');
  assert.equal(act(t, 0, { type: 'here' }, 1000), t);
  t = act(t, 1, { type: 'here' }, 2000);
  assert.equal(t.stop.until, Math.min(s.stop.until, 2000 + STOP_MS));
  assert.equal(act(t, 1, { type: 'time' }, t.stop.until - 1), t);
  assert.equal(act(t, 1, { type: 'time' }, t.stop.until).fight.part, 2);
  assert.ok(s.stop.until >= STOP_MS, 'and it runs out even if somebody never comes');
});

test('a beaten pack leaves a head and a body, a lost fight costs a heart and leaves nothing', () => {
  const won = find((x) => x.phase === 'loot' && x.fight.end === 'won' && x.take[0] === null && x.take[1] === null), pack = enemyOf(won), h = seatOf(won, 'heads'), b = 1 - h;
  assert.equal(act(won, 0, { type: 'ready', on: true }), won, 'first take something');
  let s = act(act(won, h, { type: 'take', i: 0 }), b, { type: 'take', i: 1 });
  s = both(s);
  assert.equal(s.hearts, won.hearts);
  const levels = (list) => list.reduce((n, x) => n + x.lv, 0), had = (list, id) => list.some((x) => x.id === id);
  assert.ok(had(s.heads, pack[0].head) && had(s.bodies, pack[1].body));
  assert.ok(levels(s.heads) > levels(won.heads) && levels(s.bodies) > levels(won.bodies));
  assert.equal(s.heads.length, won.heads.length + (had(won.heads, pack[0].head) ? 0 : 1), 'two alike merge');

  const lost = find((x) => x.phase === 'loot' && x.fight.end === 'lost'), on = both(lost);
  assert.equal(act(lost, 0, { type: 'take', i: 0 }), lost);
  assert.deepEqual([on.heads, on.bodies, on.hearts], [lost.heads, lost.bodies, lost.hearts]);
  assert.equal(on.results.at(-1), 'lost');
});

test('the boss can be tried again as long as there are hearts', () => {
  const s = find((x) => x.phase === 'loot' && x.results.length === FIGHTS - 1), again = both(s);
  assert.equal(s.fight.end, 'lost');
  assert.deepEqual([again.phase, enemyOf(again)], ['plan', BOSSES[again.boss].line]);
});

test('what both can see: nothing is hidden, and the tally counts what was in the steps', () => {
  const s = find((x) => x.phase === 'loot' && x.fight.part === 2), { tally } = s.fight;
  assert.equal(view(s, 0), view(s, 1));
  for (const side of tally) { for (const x of side.heads) assert.ok(x.n >= 0 && x.lost >= 0); for (const x of side.bodies) assert.ok(Object.values(x).every((n) => Number.isInteger(n) && n >= 0)); }
  assert.ok(tally[0].bodies.some((x) => x.hit > 0));
  const did = deeds('bodies', { hit: 4, dmg: 9, chicks: 0, atk: 0, hp: 0, less: 0, guard: 0, drag: 0, woke: 0 });
  assert.equal(did, '13 damage');
});

test('malformed and illegal actions return the same state and never throw', () => {
  const states = [start('bad'), find((x) => x.phase === 'plan'), find((x) => x.phase === 'stop'), find((x) => x.phase === 'loot'), find((x) => x.phase === 'over')];
  const junk = [null, undefined, 0, 'swap', [], {}, { type: null }, { type: 'constructor' }, { type: '__proto__' }, { type: 'toString' }, { type: 'swap' }, { type: 'swap', a: 0, b: 0 }, { type: 'swap', a: -1, b: 0 }, { type: 'swap', a: 0, b: 99 }, { type: 'swap', a: '0', b: 1 }, { type: 'swap', a: 0.5, b: 1 },
    { type: 'swap', a: NaN, b: 1 }, { type: 'pick', i: 3 }, { type: 'pick', i: -1 }, { type: 'pick' }, { type: 'take', i: 9 }, { type: 'take', i: {} }, { type: 'ready' }, { type: 'ready', on: 'yes' }, { type: 'ready', on: false }];
  for (const s of states) {
    freeze(s);
    for (const a of junk) for (const seat of [0, 1]) for (const k of [s.k]) { const action = a && typeof a === 'object' && !Array.isArray(a) ? { ...a, k } : a; assert.equal(reduce(s, action, { seat, now: 0 }), s, JSON.stringify(a)); }
    assert.equal(reduce(s, { type: 'ready', on: true, k: s.k }, { seat: 2, now: 0 }), s);
    assert.equal(reduce(s, { type: 'ready', on: true, k: s.k }, undefined), s);
    assert.equal(reduce(s, { type: 'ready', on: true, k: s.k + 1 }, { seat: 0, now: 0 }), s);
  }
});

// ---------------------------------------------------------------- words, and a state from a hostile host

test('every half has its words in every size, with the numbers of its level', () => {
  for (const id of HEAD_IDS) for (const size of ['tiny', 'card', 'full']) for (const mine of [true, false]) assert.ok(whenWords(id, size, mine).length > 4);
  assert.deepEqual([whenWords('shark', 'card', true), whenWords('shark', 'card', false)], ['When an enemy falls', 'When one of yours falls']);
  for (const id of BODY_IDS) for (const lv of [1, 2, 3]) for (const mine of [true, false]) {
    for (const size of ['tiny', 'card', 'full']) assert.doesNotMatch(whatWords(id, lv, size, mine), /undefined|NaN/);
    if (new Set(BODIES[id].n).size === 3 && BODIES[id].what !== 'behind') assert.match(whatWords(id, lv, 'full', mine), new RegExp(BODIES[id].n[lv - 1] === 1 ? '1|blow' : String(BODIES[id].n[lv - 1])));
  }
  const about = aboutAnimal(pair('hedgehog', 'porcupine'), { mine: false });
  assert.match(about.halves[1].text, /your last animal/);
  assert.equal(about.facts, '2 attack, 7 health');
});

test('a real state goes through the vet unchanged, whatever the phase', () => {
  for (let i = 0; i < 12; i++) playRun(`vet ${i}`, (s) => {
    const v = vetted(s), cut = (t) => t.map((side, i) => ({ heads: side.heads.slice(0, s.fight.tally[i].heads.length), bodies: side.bodies.slice(0, s.fight.tally[i].bodies.length) })); // the vet fills it up to five places
    const without = ({ fight, ...rest }) => ({ ...rest, fight: fight && { ...fight, tally: cut(fight.tally), front: null, from: fight.from.map((l) => l.map(({ when, fresh, ...x }) => x)), lines: fight.lines.map((l) => l.map(({ when, fresh, ...x }) => x)) } });
    assert.deepEqual(without(v), without(s));
  });
});

test('a poisoned state becomes a harmless one', () => {
  const evil = '<img src=x onerror="window.hacked=1">', base = find((x) => x.phase === 'loot' && x.fight.end === 'won');
  const paths = (v, path = []) => (v && typeof v === 'object' ? Object.keys(v).flatMap((k) => [[...path, k], ...paths(v[k], [...path, k])]) : []);
  const set = (v, [k, ...rest], x) => { const copy = Array.isArray(v) ? [...v] : { ...v }; copy[k] = rest.length ? set(v[k], rest, x) : x; return copy; };
  const every = paths(base).filter((p) => p[0] !== 'seed');
  for (const bad of [evil, null, -5, 1e99, {}, [], [evil], { id: evil, u: evil }]) {
    for (const path of every) assert.doesNotMatch(JSON.stringify(vetted(set(base, path, bad))), /onerror/, path.join('.'));
  }
  for (const junk of [null, undefined, 7, evil, [], { phase: 'stop' }, { phase: 'loot', fight: {} }, { phase: 'plan', heads: [{ id: 'cat', lv: 99 }], bodies: [{ id: 'constructor' }] }]) {
    const v = vetted(junk);
    assert.equal(v.phase, 'over');
    assert.doesNotMatch(JSON.stringify(v), /onerror|constructor/);
  }
  assert.equal(vetted({ ...base, seed: 'x'.repeat(999) }).seed.length, 80);
});
