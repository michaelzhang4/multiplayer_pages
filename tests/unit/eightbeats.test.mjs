import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { NOTHING, carryOf, play, rowOf, stage } from '../../js/games/eightbeats/beats.js';
import { BOSS, CAMP, HEALTH, MOST_MONSTERS, OFFER, REST, forecast, isOver, legal, reduce, rested, setup, tally, view } from '../../js/games/eightbeats/logic.js';
import { BEATS, ENEMIES, HELPERS, IDS, MONSTERS, RELICS, RELIC_IDS, STOPS, nameOf } from '../../js/games/eightbeats/roster.js';
import { moment } from '../../js/games/eightbeats/moment.js';
import { vetted } from '../../js/games/eightbeats/vet.js';
import * as words from '../../js/games/eightbeats/words.js';
import { ways } from '../../dev/eightbeats-plans.mjs';

const clone = (x) => structuredClone(x);
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** Every state in these tests is deeply frozen, so a rule that changes its input would throw. */
const act = (s, seat, action, now = 0) => freeze(reduce(freeze(s), freeze({ r: s.r, ...action }), { seat, now }));
const mon = (id, change = {}) => ({ id, evolved: false, tired: false, ...change });
const team = (...ids) => ids.map((id) => (typeof id === 'string' ? mon(id) : mon(...id)));

/** A round on its own. Rows are given as { monster: [move, beat] }, 0 is the quick move and 1 the big one. */
function round(foe, mine, theirs, change = {}) {
  const teams = [mine, theirs].map((row) => team(...Object.keys(row).map((id) => (change.evolved?.includes(id) ? [id, { evolved: true }] : id))));
  const w = stage({ foe, hp: ENEMIES[foe].hp, round: 0, carry: NOTHING, teams, relics: [], health: HEALTH, ...change });
  const rows = [mine, theirs].map((row) => Object.values(row).map(([k, at], m) => ({ m, k, at })).filter((x) => x.at)), steps = [];
  const out = { ...play(w, rowOf(teams[0], rows[0]), rowOf(teams[1], rows[1]), steps) };
  return { ...out, steps, carry: carryOf(w), of: (t) => steps.filter((e) => e.t === t), teams, rows };
}
const hitOn = (r, b) => r.of('hit').find((e) => e.b === b);

/** A run whose teams, enemy and so on are set by the test. */
function arena(mine, theirs, change = {}) {
  const s = clone(setup({ seed: change.seed ?? 'arena' })), foe = change.foe ?? 'prismadrake', stop = STOPS.findIndex((foes) => foes.includes(foe));
  s.teams = [team(...mine), team(...theirs)];
  s.path[stop] = foe; s.stop = stop === 3 ? BOSS : stop;
  s.fight = { foe, hp: change.hp ?? ENEMIES[foe].hp, max: ENEMIES[foe].hp, round: change.round ?? 0, carry: change.carry ?? NOTHING };
  s.relics = (change.relics ?? []).map((id, i) => ({ id, seat: i % 2 }));
  s.health = change.health ?? HEALTH;
  return freeze(s);
}
const lay = (s, seat, ...moves) => moves.reduce((x, [m, k, at]) => act(x, seat, { type: 'lay', m, k, at }), s);
const both = (s, now) => act(act(s, 0, { type: 'ready', on: true }, now), 1, { type: 'ready', on: true }, now);
/** Plays with random but legal actions. `see` gets every state. */
function wander(seed, see = () => {}, change = {}, most = 5000) {
  let s = { ...setup({ seed }), ...change }, n = 0;
  const rng = createRng(`w${seed}`);
  while (!isOver(s) && n++ < most) {
    const seat = rng.int(2), all = legal(s, seat);
    if (!all.length) continue;
    const next = reduce(s, rng.next() < 0.3 ? all.find((a) => a.type === 'ready') ?? rng.pick(all) : rng.pick(all), { seat, now: n * 900 });
    assert.notEqual(next, s, 'a legal action does something');
    see(s = next);
  }
  return s;
}

// ---------------------------------------------------------------- the examples of the pitch

test('Ironclam: the two big moves on one beat do 48, 38 after the shell, and the 30 is off', () => {
  const r = round('prismadrake', { narlet: [0, 2], coilbit: [1, 6] }, { snipkin: [0, 2], cinderpaw: [1, 6] }, { hp: 90 });
  assert.deepEqual([hitOn(r, 6).raw, hitOn(r, 6).n, r.hp], [48, 38, 52]);
  const twelves = r.of('attack').find((e) => e.b === 6);
  assert.deepEqual([twelves.n, twelves.wall], [24, [1, 0]], 'both 12s arrive on beat 6 as one, and the wall stops them');
  assert.deepEqual(r.of('off').map((e) => [e.at, e.n, e.why]), [[8, 30, 'lost']]);
  assert.equal(r.loss, 0);
});

test('Ironclam: apart the same two moves do only 28, and the 30 lands', () => {
  const r = round('prismadrake', { narlet: [0, 2], coilbit: [1, 6] }, { snipkin: [0, 2], cinderpaw: [1, 8] }, { hp: 90 });
  assert.equal(90 - r.hp, 28);
  assert.equal(r.of('off').length, 0);
  assert.equal(r.loss, 30);
});

test('Unison: with the Tuning Fork 26 and 22 on one beat make 70', () => {
  const r = round('beatkin', { coilbit: [1, 4] }, { cinderpaw: [1, 4] }, { relics: ['fork'] });
  assert.equal(hitOn(r, 4).raw, 70);
});

test('Canon: 26 on beat 4, Encore repeats it on 5, and the Drum makes 16 of the quick 8 on 6', () => {
  const r = round('beatkin', { coilbit: [1, 4], finlet: [0, 6] }, { snipkin: [0, 2] }, { relics: ['encore', 'drum'] });
  assert.deepEqual([4, 5, 6].map((b) => hitOn(r, b).raw), [26, 26, 16]);
});

test("Stoke: 6 more on every hit of the partner's next move, so four hits of 5 make 44 and not 20", () => {
  const stoked = round('beatkin', { kilnling: [0, 2] }, { sporling: [1, 6] }), plain = round('beatkin', { kilnling: [0, 0] }, { sporling: [1, 6] });
  assert.deepEqual([hitOn(stoked, 6).raw, hitOn(plain, 6).raw], [44, 20]);
  assert.equal(hitOn(round('beatkin', { kilnling: [0, 2], sporling: [1, 6] }, { snipkin: [0, 0] }), 6).raw, 20, 'one\'s own move gets nothing');
});

test('three monsters that are not tired can be laid in 283 ways', () => {
  assert.equal(ways(team('coilbit', 'narlet', 'finlet')).length, 283);
});

// ---------------------------------------------------------------- moves

test('a move takes its beats and lands on the last; evolved, the big one takes three', () => {
  let s = arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']);
  assert.equal(reduce(s, { type: 'lay', r: s.r, m: 0, k: 0, at: 1 }, { seat: 0, now: 0 }), s, 'a quick move cannot land on beat 1');
  assert.equal(reduce(s, { type: 'lay', r: s.r, m: 0, k: 1, at: 3 }, { seat: 0, now: 0 }), s, 'a big one not before beat 4');
  s = lay(s, 0, [0, 1, 4]);
  assert.deepEqual(s.rows, [[{ m: 0, k: 1, at: 4 }], []]);
  const e = arena([['coilbit', { evolved: true }], 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']);
  assert.equal(lay(e, 0, [0, 1, 3]).rows[0].length, 1);
});

test('laying over one\'s own moves sends them back, and a monster plays once', () => {
  let s = lay(arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']), 0, [0, 0, 2], [1, 0, 4], [2, 0, 6]);
  s = lay(s, 0, [0, 1, 5]);
  assert.deepEqual(s.rows[0], [{ m: 0, k: 1, at: 5 }], 'beats 2 to 5 are taken: all three quick moves go, its own included');
  s = act(s, 0, { type: 'take', m: 0 });
  assert.deepEqual(s.rows[0], []);
});

test('whoever changes the row is not ready any more, and only both together start the round', () => {
  let s = arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']);
  s = act(s, 0, { type: 'ready', on: true });
  assert.deepEqual([s.ready, s.phase], [[true, false], 'plan']);
  assert.deepEqual(act(s, 0, { type: 'ready', on: false }).ready, [false, false]);
  assert.deepEqual(lay(s, 0, [0, 0, 2]).ready, [false, false]);
  assert.deepEqual(lay(s, 1, [0, 0, 2]).ready, [true, false], 'the partner\'s row is theirs');
  const next = act(s, 1, { type: 'ready', on: true });
  assert.equal(next.r, s.r + 1);
  assert.equal(next.fight.round, 1);
  assert.deepEqual([next.ready, next.rows], [[false, false], [[], []]]);
});

test('after a big move a monster has only its quick one in the next round, and then both again', () => {
  let s = both(lay(arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit'], { health: 500 }), 0, [0, 1, 8], [1, 0, 2]));
  assert.deepEqual(s.teams[0].map((x) => x.tired), [true, false, false]);
  assert.equal(reduce(s, { type: 'lay', r: s.r, m: 0, k: 1, at: 8 }, { seat: 0, now: 0 }), s);
  assert.ok(!legal(s, 0).some((a) => a.type === 'lay' && a.m === 0 && a.k === 1));
  s = both(lay(s, 0, [0, 0, 2]));
  assert.deepEqual(s.teams[0].map((x) => x.tired), [false, false, false]);
});

test('extra damage: alone on the beat, right after the partner, after a free beat, for every beat so far', () => {
  const one = (mine, theirs = { snipkin: [0, 0] }, b) => hitOn(round('beatkin', mine, theirs), b)?.raw;
  const scratch = MONSTERS.nebkit[0], zap = MONSTERS.voltray[0], bite = MONSTERS.twigator[0], comet = MONSTERS.nebkit[1];
  assert.equal(one({ nebkit: [0, 4] }, undefined, 4), scratch.dmg + scratch.alone);
  assert.equal(one({ nebkit: [0, 4] }, { finlet: [0, 4] }, 4), scratch.dmg + MONSTERS.finlet[0].dmg);
  assert.equal(one({ voltray: [0, 5] }, { finlet: [0, 4] }, 5), zap.dmg + zap.chain);
  assert.equal(one({ voltray: [0, 5] }, { finlet: [0, 3] }, 5), zap.dmg);
  assert.equal(one({ twigator: [0, 4], finlet: [0, 2] }, undefined, 4), bite.dmg);
  assert.equal(one({ twigator: [0, 5], finlet: [0, 2] }, undefined, 5), bite.dmg + bite.rest);
  assert.equal(one({ twigator: [0, 2] }, undefined, 2), bite.dmg, 'nothing is free before beat 1');
  for (const at of [4, 6, 8]) assert.equal(one({ nebkit: [1, at] }, undefined, at), comet.late * at);
});

test('a hit that comes again, one that doubles the next beat, and one nothing can weaken', () => {
  const dive = round('beatkin', { embercrow: [1, 4] }, { snipkin: [0, 0] }), [first, ...more] = [MONSTERS.embercrow[1].dmg, ...MONSTERS.embercrow[1].next];
  assert.deepEqual([4, 5, 6, 7].map((b) => hitOn(dive, b).raw), [first, ...more]);
  const glide = round('beatkin', { voltray: [1, 4] }, { finlet: [0, 5] });
  assert.equal(hitOn(glide, 5).raw, 2 * MONSTERS.finlet[0].dmg);
  const charge = round('prismadrake', { narlet: [1, 4] }, { finlet: [0, 4] });
  assert.equal(hitOn(charge, 4).n, MONSTERS.narlet[1].dmg + MONSTERS.finlet[0].dmg, 'the whole beat goes through the shell');
});

test('walls stop one attack of any size and stand on their beat and the next four; less damage goes to the next attack', () => {
  const [[[early]]] = ENEMIES.prismadrake.bars, same = round('prismadrake', { snipkin: [0, early] }, { finlet: [0, 0] });
  assert.deepEqual([same.of('attack')[0].b, same.of('attack')[0].wall], [early, [0, 0]], 'on its own beat as well');
  assert.deepEqual(moment({ foe: 'prismadrake', round: 0, hp: 120, health: HEALTH, carry: NOTHING, teams: same.teams, rows: same.rows }, same.steps).walls.map((x) => [x.from, x.to, x.used]), [[early, early + 4, early]], 'and that is how it is drawn');
  const r = round('prismadrake', { snipkin: [0, 2] }, { inkpip: [0, 2] }), [a, b] = ENEMIES.prismadrake.bars[0];
  assert.deepEqual(r.of('attack').slice(0, 2).map((e) => [e.b, e.n, !!e.wall]), [[a[0], a[1] - Math.min(a[1], MONSTERS.inkpip[0].cut), false], [b[0], b[1], true]], 'a weakened 0 needs no wall');
  const late = round('prismadrake', { snipkin: [0, 2] }, { finlet: [0, 0] });
  assert.equal(late.of('attack').filter((e) => e.wall).length, 1, 'one wall, one attack');
  assert.equal(round('snaplet', { snipkin: [0, 3] }, { finlet: [0, 0] }).of('attack').find((e) => e.b === 8).wall, null, 'gone after four beats');
});

test('what is pushed past beat 8 opens the next round, with everything else that is not over yet', () => {
  let s = lay(arena(['narlet', 'embercrow', 'finlet'], ['snipkin', 'kilnling', 'nebkit'], { hp: 130 }), 0, [0, 0, 7], [1, 1, 5]);
  s = both(lay(s, 1, [0, 0, 8], [1, 0, 2]));
  const { carry } = s.fight, eight = ENEMIES.prismadrake.bars[0][2];
  assert.deepEqual(carry.attacks, [{ at: 2, n: eight[1], need: eight[2] - (130 - s.fight.hp), beat: 0, cut: 0 }], 'on beat 10, less what it has lost already');
  assert.deepEqual(carry.walls, [{ until: 4, seat: 1, m: 0 }]);
  assert.deepEqual(carry.stoke, [0, 0], 'Midnight Dive has used it');
  const again = forecast(s);
  assert.deepEqual(again.steps.filter((e) => e.t === 'attack')[0], { t: 'attack', b: 2, n: eight[1], wall: [1, 0], health: s.health }, 'on top of the next plan, and the wall still stands');
  const burn = both(lay(arena(['embercrow', 'narlet', 'finlet'], ['snipkin', 'kilnling', 'nebkit']), 0, [0, 1, 8]));
  assert.deepEqual(burn.fight.carry.later.map((x) => [x.at, x.n]), MONSTERS.embercrow[1].next.map((n, i) => [i + 1, n]));
  const stoked = both(lay(arena(['embercrow', 'narlet', 'finlet'], ['snipkin', 'kilnling', 'nebkit']), 1, [1, 0, 8]));
  assert.deepEqual(stoked.fight.carry.stoke, [MONSTERS.kilnling[0].stoke, 0]);
});

// ---------------------------------------------------------------- enemies

test('every kind of enemy asks for something else', () => {
  const none = { snipkin: [0, 0] }, hit = (foe, mine, theirs = none, change) => round(foe, mine, theirs, change);
  assert.equal(hitOn(hit('prismite', { finlet: [0, 2] }), 2).n, Math.max(0, MONSTERS.finlet[0].dmg - ENEMIES.prismite.shell));
  assert.equal(hitOn(hit('snaplet', { coilbit: [1, 4] }), 4).n, ENEMIES.snaplet.cap);
  const quiet = hit('fusling', none), [at, n] = ENEMIES.fusling.bars[0][0];
  assert.equal(quiet.of('attack')[0].n, n + at * ENEMIES.fusling.fuse, 'every beat without a hit makes the next attack stronger');
  assert.equal(hit('fusling', { finlet: [0, 2] }).of('attack')[0].n, n + (at - 1) * ENEMIES.fusling.fuse);
  const twice = hit('tockling', { finlet: [0, 2] }, { cinderpaw: [0, 3] });
  assert.deepEqual([2, 3].map((b) => hitOn(twice, b).n), [MONSTERS.finlet[0].dmg, 2 * MONSTERS.cinderpaw[0].dmg]);
  const gulp = hit('voidling', { finlet: [0, 2], cinderpaw: [0, 6] }, { sporling: [0, 4] });
  assert.deepEqual([2, 4, 6].map((b) => hitOn(gulp, b).n), [0, MONSTERS.sporling[0].dmg * 2, 0], 'the first and then every other hit');
  const feast = hit('singulurk', { finlet: [0, 2] }, none, { hp: 100 });
  assert.equal(feast.hp, 100 + MONSTERS.finlet[0].dmg, 'the big one heals by it');
  assert.equal(hit('singulurk', { finlet: [0, 2] }).hp, ENEMIES.singulurk.hp, 'but not over the top');
});

test('an attack is off if enough lands on its very beat, not a beat earlier', () => {
  const one = MONSTERS.finlet[0].dmg, both = one + MONSTERS.cinderpaw[0].dmg; // an attack that one quick move does not stop, but two do
  const [turn, at, n] = ENEMIES.beatkin.bars.flatMap((bar, i) => bar.filter((x) => x[3] > one && x[3] <= both).map((x) => [i, ...x]))[0];
  const two = (a, b) => round('beatkin', { finlet: [0, a] }, { cinderpaw: [0, b] }, { round: turn }).of('off').map((e) => [e.at, e.n, e.why]);
  assert.deepEqual(two(at, at), [[at, n, 'beat']]);
  assert.deepEqual(two(at, at - 1), []);
  assert.deepEqual(two(at - 1, at - 1), []);
});

test('the enemy strikes back only as long as it lives, and nobody loses more health than there is', () => {
  const r = round('prismadrake', { coilbit: [1, 4] }, { cinderpaw: [1, 4] }, { hp: 30 });
  assert.deepEqual([r.won, r.hp, r.loss, r.of('attack').length], [true, 0, 0, 0], 'it falls on the beat of its attack, before it');
  const s = both(arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit'], { health: 5 }));
  assert.deepEqual([s.phase, s.health, s.won, isOver(s)], ['over', 0, false, true]);
});

// ---------------------------------------------------------------- relics

test('relics', () => {
  const none = { snipkin: [0, 0] };
  const beats = round('beatkin', { finlet: [0, 2], cinderpaw: [0, 4], sporling: [0, 6], coilbit: [0, 8] }, none, { relics: ['metronome'] });
  assert.deepEqual([2, 4, 6, 8].map((b) => hitOn(beats, b).raw), [MONSTERS.finlet[0].dmg, MONSTERS.cinderpaw[0].dmg + RELICS.metronome.n, MONSTERS.sporling[0].dmg * 2, MONSTERS.coilbit[0].dmg + RELICS.metronome.n]);
  assert.equal(hitOn(round('beatkin', { sporling: [0, 2] }, none, { relics: ['whistle'] }), 2).raw, 2 * (MONSTERS.sporling[0].dmg + RELICS.whistle.n));
  const [at, n] = ENEMIES.prismadrake.bars[0][0];
  const cold = round('prismadrake', { narlet: [0, 2] }, none, { relics: ['icicle'] }).of('attack');
  assert.equal(cold[0].b, at + 2);
  assert.equal(cold[0].n, n + ENEMIES.prismadrake.bars[0][1][1] - RELICS.icicle.n, 'only the pushed one loses');
  const back = round('prismadrake', { snipkin: [0, 2] }, { finlet: [0, 0] }, { relics: ['mirror'] });
  assert.equal(back.hp, ENEMIES.prismadrake.hp - Math.floor(n / 2));
  const encore = round('beatkin', { cinderpaw: [1, 8] }, { coilbit: [1, 4] }, { relics: ['encore'] });
  assert.deepEqual(encore.of('later').map((e) => [e.b, e.n, e.why]), [[5, MONSTERS.coilbit[1].dmg, 'echo']], 'the first big move only');
});

test('the Hourglass keeps the last big move of a round awake', () => {
  const teams = [team('coilbit', 'finlet'), team('cinderpaw')], rows = [[{ m: 0, k: 1, at: 4 }, { m: 1, k: 1, at: 8 }], [{ m: 0, k: 1, at: 8 }]];
  assert.deepEqual(rested(teams, rows, false).map((t) => t.map((x) => x.tired)), [[true, true], [true]]);
  assert.deepEqual(rested(teams, rows, true).map((t) => t.map((x) => x.tired)), [[true, false], [false]]);
  assert.deepEqual(rested(teams, [[{ m: 0, k: 0, at: 2 }], []], true).map((t) => t.map((x) => x.tired)), [[false, false], [false]]);
});

// ---------------------------------------------------------------- a run

test('everybody starts with three monsters, one of them a helper, and none exists twice', () => {
  const met = new Set();
  for (let i = 0; i < 200; i++) {
    const s = setup({ seed: `s${i}` }), ids = s.teams.flat().map((x) => x.id);
    assert.deepEqual(s.teams.map((t) => [t.length, t.filter((x) => HELPERS.includes(x.id)).length]), [[3, 1], [3, 1]]);
    assert.equal(new Set([...ids, ...s.pool.monsters]).size, ids.length + s.pool.monsters.length);
    assert.equal(ids.length + s.pool.monsters.length, IDS.length - 2, 'a run leaves out two');
    assert.equal(s.pool.relics.length, RELIC_IDS.length - 2);
    assert.equal(s.path.length, 4);
    s.path.forEach((foe, n) => { assert.ok(STOPS[n].includes(foe)); met.add(foe); });
    assert.equal(new Set(s.path.slice(0, 3).map((foe) => ENEMIES[foe].look[0])).size, 3, 'three different kinds before the boss');
    assert.deepEqual([s.phase, s.stop, s.health, s.fight.foe], ['plan', 0, HEALTH, s.path[0]]);
  }
  assert.equal(met.size, Object.keys(ENEMIES).length, 'every enemy comes up');
  assert.equal(setup({ seed: 'x' }).path.join(), setup({ seed: 'x' }).path.join());
});

/** Wins the fight at once: the enemy has one health left, and one move each is enough. */
function win(s) {
  const weak = freeze({ ...s, health: HEALTH, fight: { ...s.fight, hp: 1, carry: NOTHING } }), moves = (seat) => legal(weak, seat).filter((x) => x.type === 'lay');
  for (const x of moves(0)) for (const y of moves(1)) { const laid = act(act(weak, 0, x), 1, y); if (forecast(laid).won) return both(laid); }
  return assert.fail('one health left, and nothing takes it');
}
const choose = (s, a, b) => both(act(act(s, 0, { type: 'pick', i: a }), 1, { type: 'pick', i: b }));

test('a win: each picks one of three of their own, then it goes on to the camp and the boss', () => {
  for (let i = 0; i < 60; i++) {
    let s = freeze(setup({ seed: `run${i}` }));
    for (let stop = 0; stop < 3; stop++) {
      assert.deepEqual([s.phase, s.stop, s.fight.foe, s.fight.round], ['plan', stop, s.path[stop], 0]);
      s = win(s);
      assert.equal(s.phase, 'reward');
      const all = s.offers.flat();
      assert.deepEqual(s.offers.map((o) => o.length), [OFFER, OFFER]);
      assert.equal(new Set(all.map((x) => x.id)).size, all.length, 'nothing is offered twice');
      for (const x of all) assert.ok(x.kind === 'monster' ? !s.teams.flat().some((y) => y.id === x.id) : !s.relics.some((y) => y.id === x.id), 'nothing they already have');
      assert.equal(reduce(s, { type: 'ready', r: s.r, on: true }, { seat: 0, now: 0 }), s, 'not without a pick');
      // The first 32 runs: every way to take monsters and relics after the first two fights, so also those that leave few relics.
      const wish = (seat) => (i < 32 && stop < 2 ? Math.max(0, s.offers[seat].findIndex((o) => o.kind === ((i >> (seat * 2 + stop)) & 1 ? 'monster' : 'relic'))) : (i + seat * stop) % 3);
      const a = wish(0), b = wish(1), got = [s.offers[0][a], s.offers[1][b]], before = s;
      s = choose(s, a, b);
      got.forEach((x, seat) => assert.ok(x.kind === 'monster' ? s.teams[seat].at(-1).id === x.id : s.relics.some((y) => y.id === x.id && y.seat === seat)));
      assert.equal(s.teams.flat().length + s.relics.length, before.teams.flat().length + before.relics.length + 2);
      assert.ok(s.teams.every((t) => t.length <= MOST_MONSTERS && t.every((x) => !x.tired)));
    }
    assert.deepEqual([s.phase, s.stop], ['camp', CAMP]);
    s = freeze({ ...clone(s), health: 20 });
    const s2 = choose(s, 0, 2);
    assert.deepEqual([s2.phase, s2.stop, s2.fight.foe, s2.health], ['plan', BOSS, s.path[3], 20 + REST]);
    assert.deepEqual(s2.teams.map((t) => t.map((x) => x.evolved)), [s.teams[0].map(() => false), s.teams[1].map((_, m) => m === 1)]);
    assert.equal(choose({ ...clone(s), health: HEALTH - 3 }, 0, 0).health, HEALTH, 'no more than full');
    const end = win(s2);
    assert.deepEqual([end.phase, end.won, end.fight.hp], ['over', true, 0]);
    assert.deepEqual(legal(end, 0), []);
    assert.equal(end.times.length, 4);
  }
});

test('the same pick again takes it back, and picking is not ready', () => {
  let s = act(win(freeze(setup({ seed: 'p' }))), 0, { type: 'pick', i: 1 });
  s = act(s, 0, { type: 'ready', on: true });
  assert.deepEqual([s.picks, s.ready], [[1, null], [true, false]]);
  s = act(s, 0, { type: 'pick', i: 2 });
  assert.deepEqual([s.picks, s.ready], [[2, null], [false, false]]);
  assert.deepEqual(act(s, 0, { type: 'pick', i: 2 }).picks, [null, null]);
});

test('planning is timed from the moment the board is open, by the clock of the host', () => {
  let s = arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']);
  s = act(s, 1, { type: 'look' }, 10_000);
  assert.equal(act(s, 0, { type: 'look' }, 14_000), s, 'the first one counts');
  s = act(s, 0, { type: 'ready', on: true }, 40_000);
  s = act(s, 1, { type: 'ready', on: true }, 58_000);
  assert.deepEqual(s.times, [{ stop: 2, round: 0, ms: 48_000 }]);
  assert.equal(s.since, null);
});

test('the board shows what the round will do: every step, the health lost, and what the enemy has left', () => {
  let rounds = 0;
  for (let i = 0; i < 15; i++) {
    let before = null, seen = null;
    wander(`f${i}`, (s) => {
      if (before && s.shown && s.shown.r === before.r && s.r === before.r + 1) {
        rounds++;
        assert.deepEqual(s.shown.steps, seen.steps);
        assert.equal(s.health, Math.max(0, before.health - seen.loss));
        if (s.phase === 'plan') assert.equal(s.fight.hp, seen.hp);
      }
      before = s; seen = s.phase === 'plan' ? forecast(s) : null;
    }, { health: 400, max: 400 });
  }
  assert.ok(rounds > 60);
});

test('the picture of a round, step by step, ends where the rules do', () => {
  let rounds = 0, carried = 0;
  for (let i = 0; i < 40; i++) {
    let last = null;
    wander(`m${i}`, (s) => {
      if (!s.shown || s.shown === last) return;
      const { shown } = s, end = moment(shown, shown.steps);
      last = shown; rounds++;
      assert.equal(end.won, shown.won); assert.equal(end.lost, shown.lost);
      assert.equal(end.health, s.health);
      for (let n = 0; n <= shown.steps.length; n++) { const m = moment(shown, shown.steps, n); assert.ok(m.hp >= 0 && m.attacks.every((a) => a.n >= 0 && a.at > 0)); }
      if (s.phase !== 'plan' || s.fight.round === 0) return;
      const { carry } = s.fight, go = end.attacks.filter((a) => a.state === 'waiting');
      assert.equal(end.hp, s.fight.hp);
      assert.deepEqual(go.map((a) => [a.at - BEATS, a.full, a.need, a.beat, a.cut]), carry.attacks.map((a) => [a.at, a.n, a.need, a.beat, a.cut]));
      assert.deepEqual(end.walls.filter((w) => !w.used && w.to > BEATS).map((w) => [w.to - BEATS, w.seat, w.m]).sort(), carry.walls.map((w) => [w.until, w.seat, w.m]).sort());
      assert.deepEqual([end.fuse, end.stoke, end.coming.length], [carry.fuse, carry.stoke, 0]);
      carried += carry.attacks.length + carry.walls.length;
    }, { health: 800, max: 800 });
  }
  assert.ok(rounds > 300 && carried > 40, `${rounds} rounds, ${carried} carried over`);
});

test('what every piece has done adds up to what the enemy has lost', () => {
  let fights = 0;
  for (let i = 0; i < 25; i++) {
    let last = null;
    wander(`t${i}`, (s) => {
      if (s.shown && s.shown !== last) {
        const { shown } = s;
        const gone = tally([], shown).reduce((n, x) => n + x.hit, 0), hits = shown.steps.filter((e) => e.t === 'hit' || e.t === 'mirror');
        let hp = shown.hp, down = 0;
        for (const e of hits) { down += Math.max(0, hp - e.hp); hp = e.hp; }
        assert.equal(gone, down);
        fights++;
        last = shown;
      }
    }, { health: 600, max: 600 });
  }
  assert.ok(fights > 100);
});

// ---------------------------------------------------------------- the house rules

test('illegal and malformed actions change nothing', () => {
  const plan = arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']), reward = win(freeze(setup({ seed: 'q' })));
  const bad = [null, undefined, 1, 'ready', [], {}, { type: 'lay' }, { type: 'lay', m: 0, k: 0, at: 1 }, { type: 'lay', m: 9, k: 0, at: 4 }, { type: 'lay', m: -1, k: 0, at: 4 }, { type: 'lay', m: 0, k: 2, at: 4 }, { type: 'lay', m: 0, k: 0, at: 9 },
    { type: 'lay', m: 0.5, k: 0, at: 4 }, { type: 'lay', m: '0', k: 0, at: 4 }, { type: 'lay', m: 0, k: 0, at: '4' }, { type: 'lay', m: '__proto__', k: 0, at: 4 }, { type: 'take', m: 0 }, { type: 'take' }, { type: 'pick', i: 0 }, { type: 'ready' }, { type: 'ready', on: 1 },
    { type: 'ready', on: false }, { type: 'constructor' }, { type: '__proto__' }, { type: 'ready', on: true, r: plan.r - 1 }];
  for (const seat of [0, 1]) for (const a of bad) assert.equal(reduce(plan, a && typeof a === 'object' && !('r' in a) ? { r: plan.r, ...a } : a, { seat, now: 0 }), plan, JSON.stringify(a));
  for (const a of [{ type: 'pick', i: 3 }, { type: 'pick', i: -1 }, { type: 'pick', i: '0' }, { type: 'pick' }, { type: 'lay', m: 0, k: 0, at: 4 }, { type: 'look' }, { type: 'ready', on: true }]) assert.equal(reduce(reward, { r: reward.r, ...a }, { seat: 0, now: 0 }), reward, JSON.stringify(a));
  assert.equal(reduce(plan, { type: 'ready', on: true, r: plan.r }, { seat: 2, now: 0 }), plan);
  const evolved = { ...clone(setup({ seed: 'z' })), phase: 'camp', stop: CAMP, fight: null };
  evolved.teams[0][1].evolved = true;
  assert.equal(reduce(freeze(evolved), { type: 'pick', i: 2, r: evolved.r }, { seat: 0, now: 0 }), evolved, 'nobody evolves twice');
  assert.doesNotThrow(() => { for (const now of [NaN, undefined, null, 'x']) reduce(plan, { type: 'ready', on: true, r: plan.r }, { seat: 0, now }); });
});

test('the same seed and the same actions make the same run, and the state is plain JSON', () => {
  for (let i = 0; i < 12; i++) {
    const a = [], b = [];
    wander(`d${i}`, (s) => a.push(JSON.stringify(s)), { health: 300, max: 300 });
    wander(`d${i}`, (s) => { b.push(JSON.stringify(s)); assert.deepEqual(JSON.parse(JSON.stringify(s)), s); }, { health: 300, max: 300 });
    assert.deepEqual(a, b);
  }
  assert.notEqual(JSON.stringify(setup({ seed: 'a' })), JSON.stringify(setup({ seed: 'b' })));
});

test('nothing is hidden: both seats see everything', () => {
  const s = lay(arena(['coilbit', 'narlet', 'finlet'], ['snipkin', 'cinderpaw', 'nebkit']), 0, [0, 1, 4]);
  assert.deepEqual(view(s, 0), view(s, 1));
  assert.equal(view(s, 1).rows[0].length, 1, 'the partner\'s row while it is being laid');
});

test('every legal action does something, and a run comes to an end', () => {
  for (let i = 0; i < 30; i++) assert.ok(isOver(wander(`e${i}`)));
});

// ---------------------------------------------------------------- never trust the partner's page

test('cleaning leaves a real state as it is, in every phase', () => {
  const phases = new Set();
  for (let i = 0; i < 12; i++) wander(`v${i}`, (s) => { phases.add(s.phase); assert.deepEqual(vetted(s), s); }, { health: 900, max: 900 }, 1500);
  assert.deepEqual([...phases].sort(), ['camp', 'over', 'plan', 'reward']);
});

/** Every text that comes out must be one of ours. */
const OURS = new Set([...IDS, ...RELIC_IDS, ...Object.keys(ENEMIES), ...IDS.flatMap((id) => [`0${id}`, `1${id}`]), 'plan', 'reward', 'camp', 'over', 'monster', 'relic', 'setup', 'look', 'lay', 'take', 'pick', 'ready',
  'land', 'later', 'boost', 'hit', 'off', 'wall', 'push', 'cut', 'stoke', 'fuse', 'attack', 'mirror', 'won', 'lost', 'next', 'echo', 'beat', 'alone', 'chain', 'rest', 'whistle', 'tock', 'gulp', 'feast', 'cap', 'shell', 'pierce']);
function clean(v, path = '') {
  if (typeof v === 'string') { if (path !== '.seed') assert.ok(OURS.has(v), `${path}: ${v.slice(0, 80)}`); return; }
  if (typeof v === 'number') { assert.ok(Number.isFinite(v), `${path}: ${v}`); return; }
  if (v && typeof v === 'object') { assert.ok(!Array.isArray(v) || v.length <= 200, `${path}: ${v.length} entries`); for (const [k, x] of Object.entries(v)) clean(x, `${path}.${k}`); }
}
/** Whatever the view does with a state first: it must not throw on a clean one. */
function usable(s) {
  clean(s);
  assert.deepEqual(vetted(s), s, 'clean once is clean');
  if (s.phase === 'plan') { const f = forecast(s); assert.ok(f.steps.every((e) => Object.values(e).every((x) => typeof x !== 'number' || Number.isFinite(x)))); }
  for (const t of s.teams) { assert.ok(t.length); for (const x of t) words.monsterCard(x, { me: true }, 'Ben'); }
  if (s.shown) tally([], s.shown);
  if (s.phase === 'reward') assert.ok(s.offers.every((o) => o.length));
  for (const seat of [0, 1]) legal(s, seat);
}

test('a poisoned state comes out clean', () => {
  const evil = '<img src=x onerror=alert(1)>', junk = [evil, null, undefined, NaN, Infinity, -1, 1e99, 0.5, true, {}, [], [[]], { id: evil }, '__proto__', 'constructor', 'toString', () => 1];
  for (const x of [...junk, { phase: evil }, { teams: evil }, { teams: [[{ id: 'constructor' }], [{ id: '__proto__' }]] }]) usable(vetted(x));
  const rng = createRng('poison'), states = [];
  for (let i = 0; i < 6; i++) wander(`p${i}`, (s) => { if (rng.next() < 0.03) states.push(s); }, { health: 900, max: 900 }, 1200);
  assert.ok(states.length > 60);
  // One value after the other is replaced, anywhere in the state.
  let changed = 0;
  for (const s of states) for (let n = 0; n < 25; n++) {
    const x = clone(s), at = [];
    const walk = (o) => { for (const k of Object.keys(o)) { at.push([o, k]); if (o[k] && typeof o[k] === 'object') walk(o[k]); } };
    walk(x);
    for (let j = 0; j <= rng.int(4); j++) { const [o, k] = rng.pick(at); o[k] = rng.pick(junk); changed++; }
    usable(vetted(x));
  }
  assert.ok(changed > 2000);
  const long = clone(states[0]);
  long.shown = { ...clone(states.find((s) => s.shown).shown), steps: Array.from({ length: 1e5 }, () => ({ t: 'hit', b: 3, raw: 1, n: 1, how: Array(1e3).fill('cap'), hp: 1 })) };
  long.tally = Array(1e5).fill({ key: '0finlet', hit: 1, stop: 0, push: 0 }); long.times = Array(1e5).fill({ stop: 1, round: 1, ms: 1 });
  usable(vetted(long));
});

// ---------------------------------------------------------------- words

test('every piece explains itself in full sentences with its own numbers', () => {
  const cards = [];
  for (const id of IDS) for (const evolved of [false, true]) for (const tired of [false, true]) for (const who of [{ me: true }, { name: 'Ben' }]) {
    const x = mon(id, { evolved, tired });
    cards.push(words.monsterCard(x, who, 'Ben'), words.moveCard(x, 0, who, 'Ben'), words.moveCard(x, 1, who, 'Ben'), words.evolveCard(x));
  }
  for (const id of RELIC_IDS) { cards.push(words.relicCard(id)); assert.ok(words.relicShort(id).length < 48); }
  for (const foe of Object.keys(ENEMIES)) {
    cards.push(words.enemyCard(foe));
    assert.ok(words.traitOf(foe).length > 20, foe);
    for (const [at, n, need, beat] of ENEMIES[foe].bars.flat()) cards.push(words.attackCard({ at, n, need, beat }, nameOf(...ENEMIES[foe].look)));
  }
  for (const { title, lines } of cards) {
    assert.ok(title && !/undefined|NaN|null|\[object/.test(title), title);
    assert.ok(lines.length);
    for (const line of lines) assert.match(line, /^[A-Z0-9][^<>]*[.]$/, line);
    assert.ok(!/undefined|NaN|null|\[object/.test(lines.join(' ')), lines.join(' '));
  }
  assert.match(words.moveCard(mon('coilbit'), 1, { me: true }, 'Ben').lines.join(' '), new RegExp(`\\b${MONSTERS.coilbit[1].dmg}\\b`));
  assert.match(words.traitOf('prismadrake'), /10/);
});

test('the enemies are the six monsters nobody can have', () => {
  const foes = new Set(Object.values(ENEMIES).map((e) => e.look[0]));
  assert.equal(foes.size, 6);
  for (const id of foes) assert.ok(!IDS.includes(id));
  assert.equal(IDS.length, 12);
  for (const e of Object.values(ENEMIES)) for (const bar of e.bars) for (const [at, n, need, beat] of bar) assert.ok(at >= 1 && at <= BEATS && n > 0 && need >= 0 && beat >= 0);
});
