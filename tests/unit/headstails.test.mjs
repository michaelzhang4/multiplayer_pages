// The rules of Heads and Tails: node --test tests/unit/headstails.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { beatsOf, lengthOf, temposOf } from '../../js/games/headstails/beats.js';
import { HALF, ROUNDS, TEAM, advance, newFight } from '../../js/games/headstails/fight.js';
import { BOSSES, FOE_HEADS, FOE_TAILS, LEVELS, ability, boss, candidates, fits as together } from '../../js/games/headstails/foes.js';
import { EVENTS, HEADS, HEAD_IDS, MOST, RISE, TAILS, TAIL_IDS } from '../../js/games/headstails/halves.js';
import { COINS, HEALTH, HEARTS, STOPS, isOver, partOf, priceOf, reduce, setup, view } from '../../js/games/headstails/logic.js';
import { sign, tailSigns } from '../../js/games/headstails/signs.js';
import { vetted } from '../../js/games/headstails/vet.js';
import { NAMES, cardOf, fits, foeWhat, foeWhen, nowOf, outcomeText, shortOf, textsOf, upgrade, whyStopped } from '../../js/games/headstails/words.js';
import { createRng } from '../../js/core/rng.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
const unit = (pair) => { const [head, tail, hl = 1, tl = 1] = pair.split(' ').map((x) => (/^\d$/.test(x) ? Number(x) : x)); return { head, tail, hl, tl }; };
const dummy = (o = {}) => ({ hp: 999, attack: 8, times: 1, abilities: [], ...o });
/** Fights so many rounds and returns the fight and its steps. */
function fight(team, foe = dummy(), rounds = 1, health = HEALTH) {
  const steps = [], f = newFight(foe, health);
  advance(f, team.map(unit), foe, rounds, steps);
  return { f, steps };
}
const of = (steps, t) => steps.filter((e) => e.t === t);
/** The chains of a fight, as "by: places that acted". */
const chains = (steps) => { const out = []; for (const e of steps) if (e.t === 'chain') out.push([e.by, []]); else if (e.t === 'act') out.at(-1)[1].push(e.i + 1); return out.map(([by, who]) => `${by}: ${who.join('')}`); };

// ---------------------------------------------------------------- the example the owner has seen

const BITE = { head: 'wolf', tail: 'crocodile', on: 'heal', does: 'hit', n: 6 };

test('the round from the pitch: 4 shield, 7 damage, 7 healing, the bite, 14 damage, 8 damage', () => {
  const { f, steps } = fight(['rooster pangolin', 'tortoise crocodile', 'wolf gecko', 'hedgehog scorpion'], dummy({ abilities: [BITE] }));
  const [first, second] = [steps.slice(0, steps.findIndex((e) => e.t === 'attack')), steps.slice(steps.findIndex((e) => e.t === 'attack'))];
  assert.deepEqual(of(first, 'act').map(({ i, k, plus }) => [i + 1, k, plus]), [[1, 1, 0], [2, 2, 2], [3, 3, 4], [4, 4, 6]]);
  assert.deepEqual(of(first, 'shield').map((e) => e.n), [4]);
  assert.deepEqual(of(first, 'hit').map((e) => e.n), [7, 14]);
  assert.deepEqual(of(first, 'heal').map((e) => e.n), [7]);
  assert.deepEqual(of(first, 'wake').map(({ i, ev, by }) => [i + 1, ev, by]), [[1, 'start', 'start'], [2, 'shield', 0], [3, 'hit', 1], [4, 'hurt', 'a0']]);
  assert.deepEqual(of(first, 'foe').map(({ a, ev, by }) => [a, ev, by]), [[0, 'heal', 2]]);
  assert.deepEqual(of(first, 'hurt').map(({ n, block }) => [n, block]), [[6, 4]], 'four of the bite are blocked');
  assert.equal(of(second, 'hit')[0].n, 8, 'its normal attack wakes the Hedgehog once more');
  assert.equal(999 - f.foe.hp, 29);
});

test('the same round with the Scorpion behind the Wolf: 7 and 12', () => {
  const { f, steps } = fight(['rooster pangolin', 'tortoise crocodile', 'wolf scorpion', 'hedgehog gecko'], dummy({ abilities: [BITE] }));
  assert.deepEqual(of(steps, 'hit').map((e) => e.n), [7, 12]);
  assert.equal(999 - f.foe.hp, 19);
});

// ---------------------------------------------------------------- chains

test('the second of a chain is 2 stronger, the third 4, the fourth 6, and each acts once', () => {
  const { steps } = fight(['rooster scorpion', 'wolf scorpion', 'shark scorpion', 'vulture scorpion'], dummy({ attack: 0 }));
  const chain = steps.slice(0, steps.findIndex((e) => e.t === 'attack'));
  assert.deepEqual(of(chain, 'hit').map((e) => e.n), [8, 10, 8 + 4 + HEADS.shark.plus, 14]);
  assert.deepEqual(of(chain, 'act').map((e) => e.i), [0, 1, 2, 3]);
  assert.equal(of(chain, 'stop')[0].k, 4);
});

test('of several who are awake the lowest number acts first', () => {
  const { steps } = fight(['wolf gecko', 'rooster scorpion', 'wolf hen', 'owl gecko'], dummy({ attack: 0 }));
  assert.equal(chains(steps)[0], 'start: 213');
});

test('the opponent answers before the next animal, and once per chain', () => {
  const foe = dummy({ attack: 0, abilities: [{ on: 'hit', does: 'hit', n: 3 }] });
  const { steps } = fight(['rooster porcupine', 'wolf porcupine', 'owl gecko', 'sloth gecko'], foe);
  const chain = steps.slice(0, steps.findIndex((e) => e.t === 'attack')).map((e) => e.t).filter((t) => ['act', 'foe'].includes(t));
  assert.deepEqual(chain, ['act', 'foe', 'act']);
});

const TRIGGERS = {
  start: ['rooster', ['owl gecko'], 1], end: ['owl', ['rooster gecko'], 1], shield: ['tortoise', ['rooster pangolin'], 1], heal: ['cat', ['rooster gecko'], 1],
  hit: ['wolf', ['rooster scorpion'], 1], third: ['woodpecker', ['rooster porcupine'], 1], hurt: ['hedgehog', [], 1], stop: ['vulture', ['rooster gecko'], 1], slow: ['sloth', [], 2],
};
for (const [ev, [head, others, rounds]] of Object.entries(TRIGGERS)) {
  test(`the ${NAMES[head]} wakes up at "${ev}"`, () => {
    const rest = ['possum gecko', 'possum gecko', 'possum gecko'].slice(others.length);
    const { steps } = fight([`${head} hen`, ...others, ...rest], dummy({ attack: 4 }), rounds);
    const wakes = of(steps, 'wake').filter((e) => e.i === 0);
    assert.ok(wakes.length > 0 && wakes.every((e) => e.ev === ev));
    if (ev === 'slow') assert.deepEqual(steps.slice(steps.findIndex((e) => e.t === 'wake' && e.i === 0)).length > 0 && of(steps, 'round').length, 2);
  });
}

test('the Shark only wakes for a hit of 10 or more', () => {
  assert.equal(of(fight(['rooster scorpion', 'shark gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'wake').some((e) => e.i === 1), false);
  assert.equal(of(fight(['rooster scorpion 1 2', 'shark gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'wake').some((e) => e.i === 1), true);
});

test('the Oyster wakes when the last of our shield is gone, not when there was none', () => {
  const armed = fight(['rooster pangolin', 'oyster gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 9 })), bare = fight(['rooster gecko', 'oyster gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 9 }));
  assert.equal(of(armed.steps, 'wake').some((e) => e.i === 1 && e.ev === 'break'), true);
  assert.equal(of(bare.steps, 'wake').some((e) => e.i === 1), false);
});

test('the Possum gets us up again once per fight', () => {
  const { f, steps } = fight(['possum scorpion', 'owl gecko', 'owl gecko', 'owl gecko'], dummy({ attack: 200 }), 6);
  assert.equal(of(steps, 'saved').length, 1);
  assert.equal(of(steps, 'hurt')[0].hp, RISE);
  assert.equal(of(steps, 'hit')[0].n, TAILS.scorpion.n + HEADS.possum.plus);
  assert.deepEqual(f.over, { won: false, why: 'health' });
});

// ---------------------------------------------------------------- tails

test('the Crocodile goes through a shield, others do not', () => {
  const through = (tail) => { const foe = dummy({ attack: 0 }), f = newFight(foe, HEALTH), steps = []; f.foe.shield = 50; advance(f, [`rooster ${tail}`, 'possum gecko', 'possum gecko', 'possum gecko'].map(unit), foe, 1, steps); return 999 - f.foe.hp; };
  assert.equal(through('crocodile'), 5);
  assert.equal(through('scorpion'), 0);
});
test('a bonus goes on the first of the Porcupine\'s three hits', () => {
  const { steps } = fight(['rooster gecko', 'cat porcupine', 'possum gecko', 'possum gecko'], dummy({ attack: 0 }));
  assert.deepEqual(of(steps, 'hit').map((e) => e.n), [2 + 2 + HEADS.cat.plus, 2, 2]);
});
test('the Elephant grows with every time it acts', () => assert.deepEqual(of(fight(['rooster elephant', 'possum gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 0 }), 3).steps, 'hit').map((e) => e.n), [3, 5, 7]));
test('after the Lion everyone in the chain is stronger', () => assert.deepEqual(of(fight(['rooster lion', 'wolf scorpion', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'hit').map((e) => e.n), [2, 8 + 2 + 4]));
test('the Monkey wakes the next number, and nobody after the last one', () => {
  assert.equal(chains(fight(['rooster monkey', 'possum scorpion', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps)[0], 'start: 12');
  assert.equal(chains(fight(['possum gecko', 'possum gecko', 'possum gecko', 'rooster monkey'], dummy({ attack: 0 })).steps)[0], 'start: 4');
});
test('the Skunk keeps the opponent\'s abilities quiet until the round is over', () => {
  const foe = dummy({ attack: 1, abilities: [{ on: 'hit', does: 'hit', n: 3 }] });
  assert.equal(of(fight(['rooster skunk', 'tortoise scorpion', 'owl scorpion', 'possum gecko'], foe).steps, 'foe').length, 0);
  assert.equal(of(fight(['rooster pangolin', 'tortoise scorpion', 'owl scorpion', 'possum gecko'], foe).steps, 'foe').length, 2);
});
test('the Beaver hits for all the shield we have and uses it up', () => {
  const { f, steps } = fight(['rooster pangolin', 'tortoise beaver', 'possum gecko', 'possum gecko'], dummy({ attack: 0 }));
  assert.deepEqual(of(steps, 'hit').map((e) => e.n), [4 + TAILS.beaver.n + 2]);
  assert.equal(f.shield, 0);
});
test('the Hen heals more after others', () => assert.deepEqual(of(fight(['rooster scorpion', 'wolf hen', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'heal').map((e) => e.n), [2 + 2 + 2]));
test('the Lyrebird repeats the last move with its own bonus, and does nothing before anybody has moved', () => {
  assert.deepEqual(of(fight(['rooster scorpion', 'wolf lyrebird', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'hit').map((e) => e.n), [8, 10]);
  const { steps } = fight(['rooster lyrebird', 'possum gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 0 }));
  assert.equal(of(steps, 'act').length, 1);
  assert.equal(of(steps, 'hit').length, 0);
});
test('copies make a half stronger', () => {
  const hit = (pair) => of(fight([pair, 'possum gecko', 'possum gecko', 'possum gecko'], dummy({ attack: 0 })).steps, 'hit')[0].n;
  assert.deepEqual([hit('rooster scorpion'), hit('rooster scorpion 1 3'), hit('rooster scorpion 3 1')], [8, 14, 14]);
});

// ---------------------------------------------------------------- opponents

const FOES = {
  mute: [{ on: 'hit', does: 'mute', n: 0 }, (s) => assert.equal(chains(s)[0], 'start: 1')],
  steal: [{ on: 'shield', does: 'steal', n: 0 }, (s, f) => assert.equal(f.foe.shield > 0 && f.shield === 0, true)],
  rage: [{ on: 'start', does: 'rage', n: 5 }, (s) => assert.equal(of(s, 'hurt')[0].n, 8 + 5)],
  shield: [{ on: 'start', does: 'shield', n: 6 }, (s, f) => assert.equal(of(s, 'hit')[0].block, 6)],
  heal: [{ on: 'hit', does: 'heal', n: 6 }, (s) => assert.equal(of(s, 'fheal')[0].hp - of(s, 'hit')[0].hp, 6)],
  echo: [{ on: 'hit', does: 'echo', n: 0 }, (s) => assert.equal(of(s, 'hurt')[0].n, 8)],
};
for (const [does, [x, check]] of Object.entries(FOES)) {
  test(`an opponent can ${does}`, () => {
    const team = does === 'steal' ? ['rooster pangolin', 'possum gecko', 'possum gecko', 'possum gecko'] : ['rooster scorpion', 'wolf scorpion', 'possum gecko', 'possum gecko'];
    const { f, steps } = fight(team, dummy({ abilities: [x] }));
    check(steps, f);
  });
}

test('every opponent of a run has two abilities that fit, with different halves', () => {
  for (let i = 0; i < 300; i++) {
    const rng = createRng(`foes${i}`), two = i % 5 === 4 ? [boss(rng)] : candidates(rng, i % 4);
    for (const foe of two) {
      const pairs = [...foe.abilities, foe.next];
      assert.equal(new Set(pairs.flatMap((x) => [x.head, x.tail])).size, 4);
      for (const x of pairs) { assert.ok(foe.boss || together(x.head, x.tail), 'a boss is a pair made by hand'); assert.ok(Number.isInteger(x.n) && x.n >= 0); assert.equal(x.on, HEADS[x.head].on); }
      assert.ok(foe.hp > 0 && foe.attack > 0 && [1, 2].includes(foe.times));
    }
    if (two.length === 2) assert.equal(new Set(two.flatMap((f) => [f.abilities[0].head, f.abilities[0].tail])).size, 4, 'two different ones to choose from');
  }
  assert.equal(LEVELS.length, STOPS);
  assert.equal(BOSSES.length, 3);
});

test('a fight ends when one side is down, or after six rounds', () => {
  assert.deepEqual(fight(['rooster scorpion', 'possum gecko', 'possum gecko', 'possum gecko'], dummy({ hp: 5 }), 6).f.over, { won: true, why: 'down' });
  assert.deepEqual(fight(['possum gecko', 'possum gecko', 'possum gecko', 'cat gecko'], dummy({ attack: 0 }), 6).f.over, { won: false, why: 'time' });
  assert.deepEqual(fight(['owl gecko', 'owl gecko', 'owl gecko', 'owl gecko'], dummy({ attack: 90 }), 6).f.over, { won: false, why: 'health' });
});

test('three rounds and three more are the same as six in one go', () => {
  for (let i = 0; i < 60; i++) {
    const rng = createRng(`half${i}`), foe = candidates(rng, i % 4)[0], h = rng.shuffle(HEAD_IDS), t = rng.shuffle(TAIL_IDS), team = [0, 1, 2, 3].map((k) => unit(`${h[k]} ${t[k]}`));
    const a = [], b = [], f = newFight(foe, HEALTH), g = newFight(foe, HEALTH);
    advance(f, team, foe, HALF, a); advance(f, team, foe, ROUNDS, a); advance(g, team, foe, ROUNDS, b);
    assert.deepEqual([f, a], [g, b]);
  }
});

// ---------------------------------------------------------------- the run

const act = (s, seat, action) => reduce(s, action, { seat });
/** Both want the same, or both are ready. */
const both = (s, action) => act(act(s, 0, action), 1, action);
/** Plays on without thinking until a phase comes. */
function until(s, phase, most = 60) { for (let i = 0; i < most && s.phase !== phase && !isOver(s); i++) s = both(s, s.phase === 'choose' ? { type: 'vote', k: 0 } : { type: 'ready', on: true }); return s; }
/** A run whose team is so strong that it wins every fight. */
function strong(seed = 1, startingSeat = 0) {
  const s = setup({ seed, startingSeat }), team = [['rooster', 'scorpion'], ['wolf', 'porcupine'], ['shark', 'lion'], ['vulture', 'elephant']];
  return { ...s, boss: { ...s.boss, hp: 90 }, own: [0, 1].map((p) => team.map((x) => ({ id: x[p], lv: 3 }))), pools: [[...team.map((x) => x[0]), 'owl', 'cat', 'sloth', 'oyster'], [...team.map((x) => x[1]), 'gecko', 'hen', 'monkey', 'skunk']] };
}

test('the same seed gives the same run, another one a different run', () => {
  assert.deepEqual(setup({ seed: 'a' }), setup({ seed: 'a' }));
  assert.notDeepEqual(setup({ seed: 'a' }).own, setup({ seed: 'b' }).own);
  assert.deepEqual(until(setup({ seed: 'a' }), 'over'), until(setup({ seed: 'a' }), 'over'));
});

test('every run has 8 of 12 heads and tails, and four of each that can wake three', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const s = setup({ seed: `deal${i}` });
    for (const p of [0, 1]) {
      assert.equal(new Set(s.pools[p]).size, 8);
      assert.deepEqual(s.own[p].map((h) => h.id), s.pools[p].slice(0, TEAM));
      s.pools[p].forEach((id) => seen.add(id));
    }
    const best = Math.max(...permutations([0, 1, 2, 3]).map((o) => Math.max(...of(fight(o.map((t, h) => `${s.own[0][h].id} ${s.own[1][t].id}`)).steps, 'stop').map((e) => e.k))));
    assert.ok(best >= 3, 'three can follow each other');
    assert.ok(Math.max(...of(fight([0, 1, 2, 3].map((h) => `${s.own[0][h].id} ${s.own[1][h].id}`)).steps, 'stop').map((e) => e.k)) <= 2, 'but not as they are dealt');
  }
  assert.equal(seen.size, 24);
});
function permutations(list) { return list.length < 2 ? [list] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])); }

test('the opponent is settled when both want the same one', () => {
  let s = setup({ seed: 1 });
  s = act(s, 0, { type: 'vote', k: 0 });
  s = act(s, 1, { type: 'vote', k: 1 });
  assert.deepEqual([s.phase, s.votes], ['choose', [0, 1]]);
  const [, wanted] = s.foes;
  s = act(s, 0, { type: 'vote', k: 1 });
  assert.equal(s.phase, 'plan');
  assert.deepEqual(s.foe, wanted);
});

test('each moves only their own halves, and moving takes Ready back', () => {
  let s = until(setup({ seed: 1 }), 'plan');
  const [heads, tails] = s.own;
  s = act(s, 0, { type: 'swap', a: 0, b: 2 });
  assert.deepEqual(s.own[0].map((h) => h.id), [heads[2], heads[1], heads[0], heads[3]].map((h) => h.id));
  assert.deepEqual(s.own[1], tails);
  s = act(s, 1, { type: 'ready', on: true });
  s = act(s, 1, { type: 'swap', a: 1, b: 3 });
  assert.deepEqual(s.ready, [false, false]);
  assert.deepEqual(s.own[1].map((h) => h.id), [tails[0], tails[3], tails[2], tails[1]].map((h) => h.id));
});

test('Ready can be taken back until the other one is ready too', () => {
  let s = until(setup({ seed: 1 }), 'plan');
  s = act(s, 0, { type: 'ready', on: true });
  s = act(s, 0, { type: 'ready', on: false });
  s = act(s, 1, { type: 'ready', on: true });
  assert.equal(s.phase, 'plan');
  s = act(s, 0, { type: 'ready', on: true });
  assert.notEqual(s.phase, 'plan');
  assert.deepEqual(s.ready, [false, false]);
});

test('at half-time one exchange for each, which can be taken back', () => {
  const s = until(setup({ seed: 5 }), 'half');
  assert.equal(s.phase, 'half');
  assert.equal(s.foe.abilities.length, 2, 'a second head and tail');
  const once = act(s, 0, { type: 'swap', a: 0, b: 1 });
  assert.notEqual(once, s);
  assert.equal(act(once, 0, { type: 'swap', a: 1, b: 2 }), once, 'no second one');
  const undone = act(once, 0, { type: 'swap', a: 1, b: 0 });
  assert.deepEqual(undone.own, s.own);
  assert.notEqual(act(undone, 0, { type: 'swap', a: 1, b: 2 }), undone, 'and now another one');
  assert.notEqual(act(once, 1, { type: 'swap', a: 2, b: 3 }), once, 'the other player still has theirs');
});

test('a won fight brings coins and an offer, a second copy makes a half stronger', () => {
  let s = until(strong(), 'reward');
  assert.deepEqual([s.phase, s.stop, s.hearts], ['reward', 0, HEARTS]);
  assert.deepEqual(s.coins, [COINS, COINS]);
  for (const p of [0, 1]) { assert.equal(new Set(s.offers[p].map((o) => o.id)).size, s.offers[p].length); for (const o of s.offers[p]) assert.ok(s.pools[p].includes(o.id) && !(s.own[p].find((h) => h.id === o.id)?.lv >= MOST)); }
  const { id } = s.offers[0][0], price = priceOf(0, id);
  const bought = act(s, 0, { type: 'buy', k: 0 });
  assert.equal(bought.coins[0], COINS - price);
  assert.equal(bought.own[0].at(-1).id, id);
  assert.equal(act(bought, 0, { type: 'buy', k: 0 }), bought, 'only once');
  const again = { ...s, own: [[...s.own[0], { id, lv: 1 }], s.own[1]] };
  assert.equal(act(again, 0, { type: 'buy', k: 0 }).own[0].at(-1).lv, 2);
  s = both(s, { type: 'ready', on: true });
  assert.deepEqual([s.phase, s.stop], ['choose', 1]);
});

test('a lost fight costs a heart, and the same opponent comes again', () => {
  let s = until(setup({ seed: 3 }), 'plan');
  s = { ...s, foe: { ...s.foe, hp: 9999 } };
  const again = until({ ...s, phase: 'half', fight: { ...until(s, 'half').fight }, foe: until(s, 'half').foe }, 'plan');
  assert.deepEqual([again.phase, again.hearts, again.stop, again.tries], ['plan', HEARTS - 1, 0, 1]);
  assert.equal(again.foe.hp, 9999);
  assert.equal(again.foe.abilities.length, 1, 'it has its second pair again only at half-time');
  const end = until(again, 'over');
  assert.deepEqual([end.phase, end.won, end.hearts], ['over', false, 0]);
});

test('a whole run: four opponents and the boss, seen from the start', () => {
  let s = strong();
  const first = s.boss.boss, stops = [];
  for (let i = 0; i < 80 && !isOver(s); i++) { if (s.phase === 'plan' && stops.at(-1) !== s.stop) stops.push(s.stop); s = both(s, s.phase === 'choose' ? { type: 'vote', k: 1 } : { type: 'ready', on: true }); }
  assert.deepEqual(stops, [0, 1, 2, 3, 4]);
  assert.deepEqual([s.phase, s.won, s.foe.boss], ['over', true, first]);
});

test('the rematch swaps the jobs', () => {
  assert.deepEqual([partOf(setup({ seed: 1, startingSeat: 0 }), 0), partOf(setup({ seed: 1, startingSeat: 1 }), 0)], [0, 1]);
  const s = until(setup({ seed: 1, startingSeat: 1 }), 'plan'), next = act(s, 0, { type: 'swap', a: 0, b: 1 });
  assert.deepEqual(next.own[0], s.own[0], 'seat 0 now owns the tails');
  assert.notDeepEqual(next.own[1], s.own[1]);
});

test('illegal and malformed actions return the same state', () => {
  const start = setup({ seed: 1 }), plan = until(start, 'plan'), reward = until(strong(), 'reward'), over = until(strong(), 'over');
  const junk = [null, undefined, 1, 'ready', [], {}, { type: 'nope' }, { type: '__proto__' }, { type: 'vote', k: 2 }, { type: 'vote', k: -1 }, { type: 'vote', k: '0' }, { type: 'vote' }, { type: 'swap', a: 0, b: 0 }, { type: 'swap', a: 0, b: 9 }, { type: 'swap', a: -1, b: 0 }, { type: 'swap', a: 0.5, b: 1 }, { type: 'swap', a: '0', b: 1 }, { type: 'swap', a: NaN, b: 1 },
    { type: 'buy', k: 3 }, { type: 'buy', k: null }, { type: 'ready', on: 1 }, { type: 'ready' }, { type: 'ready', on: false }];
  for (const s of [start, plan, reward, over]) for (const a of junk) assert.equal(act(s, 0, a), s, JSON.stringify(a));
  for (const s of [start, plan]) for (const seat of [2, -1, null, '0', undefined]) assert.equal(reduce(s, { type: 'ready', on: true }, { seat }), s);
  assert.equal(reduce(start, { type: 'vote', k: 0 }), start, 'no context');
  assert.equal(act(start, 0, { type: 'ready', on: true }), start, 'choosing needs no Ready');
  assert.equal(act(start, 0, { type: 'swap', a: 0, b: 1 }), start, 'nothing moves before the opponent is chosen');
  assert.equal(act(plan, 0, { type: 'buy', k: 0 }), plan);
  assert.equal(act({ ...reward, coins: [0, 0] }, 0, { type: 'buy', k: 0 }).own[0].length, reward.own[0].length, 'no coins');
  assert.equal(act({ ...plan, own: [[...plan.own[0], { id: 'owl', lv: 1 }, { id: 'cat', lv: 1 }], plan.own[1]] }, 0, { type: 'swap', a: 4, b: 5 }).last.n, plan.last.n, 'the bench has no order');
});

test('the state is never changed and stays plain JSON', () => {
  let s = strong(4);
  for (let i = 0; i < 40 && !isOver(s); i++) {
    const before = copy(s), next = act(s, i % 2, s.phase === 'choose' ? { type: 'vote', k: 0 } : { type: 'ready', on: true });
    assert.deepEqual(s, before);
    assert.deepEqual(copy(next), next);
    s = next === s ? act(s, 1 - (i % 2), s.phase === 'choose' ? { type: 'vote', k: 0 } : { type: 'ready', on: true }) : next;
  }
});

// ---------------------------------------------------------------- what a seat may see

/** Calls fn with every state of some runs. */
function everywhere(fn) {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    let s = seed % 2 ? setup({ seed, startingSeat: seed % 4 === 1 ? 0 : 1 }) : strong(seed);
    fn(s);
    for (let i = 0; i < 90 && !isOver(s); i++) {
      if (s.phase === 'reward') { s = act(s, 0, { type: 'buy', k: i % 3 }); s = act(s, 1, { type: 'buy', k: (i + 1) % 3 }); fn(s); }
      if (s.phase === 'plan') { s = act(s, i % 2, { type: 'swap', a: i % 4, b: (i + 1) % s.own[0].length }); fn(s); }
      const a = s.phase === 'choose' ? { type: 'vote', k: seed % 2 } : { type: 'ready', on: true };
      s = act(s, 0, a); fn(s);
      s = act(s, 1, a); fn(s);
    }
  }
}

test('a seat gets no half of an ability it may not read, no offer of the partner and nothing that is still to come', () => {
  everywhere((s) => {
    for (const seat of [0, 1]) {
      const v = view(s, seat), part = partOf(s, seat), text = JSON.stringify(v);
      for (const key of ['seed', 'pools', 'next', 'offers', 'on', 'does']) assert.equal(text.includes(`"${key}":`), false, key);
      assert.deepEqual(v.offer, s.offers[part]);
      const seen = [...(v.foes ?? []), v.foe, v.boss, v.fight?.foe].filter(Boolean);
      for (const foe of seen) [...foe.abilities, ...(foe.later ? [foe.later] : [])].forEach((x, a) => {
        const known = foe.known[foe.later && a === foe.abilities.length ? 1 : a];
        if (known) assert.ok(x.head && x.tail);
        else assert.deepEqual([x.head === null, x.tail === null], part === 0 ? [false, true] : [true, false]);
        if (!known && part === 0) assert.deepEqual([x.n, x.times], [0, 1], 'numbers belong to the tail');
      });
      // Only what has happened tells the other half. The steps say who acted, so an ability that acted is known.
      for (const e of v.fight?.steps ?? []) if (e.t === 'foe') assert.equal(v.fight.foe.known[e.a], true);
    }
  });
});

test('two opponents that differ only in what I may not read look the same to me', () => {
  const s = setup({ seed: 9 }), other = copy(s);
  other.foes[0].abilities[0] = ability(s.foes[0].abilities[0].head, Object.keys(FOE_TAILS).find((t) => t !== s.foes[0].abilities[0].tail && together(s.foes[0].abilities[0].head, t)), 6);
  other.foes[0].next = ability('owl', 'scorpion', 6);
  assert.deepEqual(view(other, s.heads), view(s, s.heads));
  assert.notDeepEqual(view(other, 1 - s.heads), view(s, 1 - s.heads));
});

test('a real view passes the vetting unchanged', () => everywhere((s) => { for (const seat of [0, 1]) { const v = copy(view(s, seat)); assert.deepEqual(vetted(v), v); } }));

// ---------------------------------------------------------------- a hostile host

const EVIL = '<img src=x onerror="window.pwned=1">';
/** Every value of a view replaced by something else, one kind at a time. */
function poison(v, bad) { return Array.isArray(v) ? v.map((x) => poison(x, bad)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, poison(x, bad)])) : bad; }
/** Words and numbers that are allowed anywhere in a vetted view. */
const WORDS = new Set([...HEAD_IDS, ...TAIL_IDS, ...EVENTS, 'pull', 'choose', 'plan', 'half', 'reward', 'over', 'setup', 'vote', 'swap', 'buy', 'ready', 'down', 'health', 'time', 'a', 'b', 'c', 'a0', 'a1', 'attack',
  'round', 'chain', 'wake', 'act', 'foe', 'hit', 'hurt', 'shield', 'heal', 'fshield', 'fheal', 'rage', 'rouse', 'slam', 'hush', 'mute', 'saved', 'steal', 'stop']);
function clean(v, path = 'view') {
  if (Array.isArray(v)) { assert.ok(v.length <= 500, path); v.forEach((x, i) => clean(x, `${path}.${i}`)); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) clean(x, `${path}.${k}`);
  else assert.ok(v === null || typeof v === 'boolean' || Number.isInteger(v) || WORDS.has(v), `${path} = ${JSON.stringify(v)}`);
}

test('whatever a host sends comes out as a view that can be drawn', () => {
  const views = [];
  everywhere((s) => { if (views.length < 40 || s.phase === 'over') views.push(view(s, 0)); });
  const bads = [EVIL, -5, 1e99, NaN, null, undefined, {}, [], [[EVIL]], { id: EVIL }, true, '__proto__', 'constructor'];
  for (const v of views) for (const bad of bads) {
    clean(vetted(poison(v, bad)));
    for (const key of Object.keys(v)) clean(vetted({ ...v, [key]: bad }));
    for (const key of Object.keys(v.fight ?? {})) clean(vetted({ ...v, fight: { ...v.fight, [key]: bad } }));
  }
  for (const junk of [null, undefined, 5, 'x', [], { phase: 'reward' }, { phase: 'half', fight: 7 }, { phase: 'over', won: 'yes' }, { own: [[{ id: 'wolf' }, { id: 'wolf' }], 3] }, { foes: [null, null] }, { fight: { steps: Array(9000).fill({ t: 'hit' }) } }]) clean(vetted(junk));
});

test('a vetted view always has what its phase needs', () => {
  for (const phase of ['choose', 'plan', 'half', 'reward', 'over']) {
    const v = vetted({ phase });
    assert.equal(v.own.every((list) => list.length >= TEAM && new Set(list.map((h) => h.id)).size === list.length), true);
    if (phase === 'choose') assert.equal(v.foes.length, 2); else assert.ok(v.foe.abilities.length);
    if (['half', 'reward', 'over'].includes(phase)) assert.equal(v.fight.team.length, TEAM);
  }
});

// ---------------------------------------------------------------- words, signs, playback

test('every half has a name, a sign and full sentences with its own numbers', () => {
  for (const [part, ids] of [[0, HEAD_IDS], [1, TAIL_IDS]]) for (const id of ids) {
    assert.ok(NAMES[id]);
    for (let lv = 1; lv <= MOST; lv++) {
      const { lines } = cardOf(part, id, lv), text = lines.join(' ');
      assert.match(text, /^[A-Z].*\.$/);
      assert.doesNotMatch(text, /undefined|NaN|null/);
      assert.doesNotMatch(shortOf(part, id, lv), /undefined|NaN|null/);
      assert.ok(shortOf(part, id, lv).length <= 44, `${id}: ${shortOf(part, id, lv)}`);
      if (lv < MOST) assert.match(upgrade(part, id, lv), /\d/);
    }
  }
  for (const head of HEAD_IDS) for (const tail of TAIL_IDS) for (const text of Object.values(textsOf({ head, tail, hl: 2, tl: 3 }))) assert.ok(text.length <= 46 && !/undefined|NaN/.test(text), text);
  for (const id of TAIL_IDS) for (const s of tailSigns(id)) assert.match(sign(s), /^<svg/);
  for (const ev of EVENTS) assert.match(sign(ev), /^<svg/);
});

test('the opponent\'s abilities read as one sentence from both halves', () => {
  for (const head of FOE_HEADS) for (const tail of Object.keys(FOE_TAILS)) if (together(head, tail)) { const x = ability(head, tail, 10); assert.doesNotMatch(`${foeWhen(head)}: ${foeWhat(x)}`, /undefined|NaN| 0\b/); }
});

test('a tail fits the heads it can wake', () => {
  assert.equal(fits('pangolin', 'tortoise'), true);
  assert.equal(fits('pangolin', 'wolf'), false);
  assert.equal(fits('beaver', 'tortoise') && fits('beaver', 'wolf'), true);
  assert.equal(fits('gecko', 'cat') && fits('porcupine', 'woodpecker'), true);
});

test('what an animal says while it acts is the number it really does', () => {
  const { steps } = fight(['rooster pangolin', 'tortoise crocodile', 'wolf gecko', 'hedgehog scorpion'], dummy({ abilities: [BITE] }));
  const team = ['rooster pangolin', 'tortoise crocodile', 'wolf gecko', 'hedgehog scorpion'].map(unit);
  const said = steps.flatMap((e, p) => (e.t === 'act' ? [nowOf(team[e.i], steps[p + 1].n, steps[p + 1].t)] : []));
  assert.deepEqual(said.slice(0, 4), ['Gain 4 shield', 'Hit for 7, through shield', 'Heal 7', 'Hit for 14']);
});

test('the end of a chain has a reason', () => {
  assert.equal(whyStopped({ k: 4, muted: false, last: 'hit' }), 'All four have acted');
  assert.equal(whyStopped({ k: 2, muted: true, last: 'hit' }), 'It ended the chain');
  assert.equal(whyStopped({ k: 2, muted: false, last: 'heal' }), 'The healing wakes nobody else');
  assert.match(outcomeText({ won: false, why: 'time' }, { round: 6, foe: { hp: 12 } }), /12 health left/);
});

test('three rounds take at most 15 seconds, a fight that is over before half-time 20, and nothing that happened is left out', () => {
  let longest = 0;
  everywhere((s) => {
    if (!s.fight) return;
    const beats = beatsOf(s.fight.steps), ms = lengthOf(beats);
    longest = Math.max(longest, ms);
    assert.ok(ms <= (s.fight.from.round === 0 && s.fight.now.over ? 20001 : 15001), `${ms}`);
    const shown = beats.flatMap((b) => (b.t === 'wakes' ? b.list : [b])).filter((b) => !['chain', 'stop'].includes(b.t)).length;
    assert.equal(shown, s.fight.steps.filter((e) => !['chain', 'stop'].includes(e.t)).length);
  });
  assert.ok(longest > 4000);
});

test('when time is short, a chain that was already shown goes faster than a new one', () => {
  const chain = (i) => [{ t: 'chain', by: 'start' }, { t: 'wake', i, ev: 'start', by: 'start' }, { t: 'act', i, k: 1, plus: 0 }, { t: 'hit', n: 1 }, { t: 'stop', k: 1 }], long = beatsOf([{ t: 'round', n: 4 }, ...chain(0), ...Array(20).fill(chain(1)).flat()]);
  const tempo = temposOf(long), start = (n) => long.findIndex((b, i) => b.t === 'chain' && long.slice(0, i).filter((x) => x.t === 'chain').length === n);
  assert.equal(tempo[start(0)], tempo[start(1)], 'both are new');
  assert.ok(tempo[start(2)] < tempo[start(1)], 'the third one repeats the second');
  assert.deepEqual([...new Set(temposOf(long.slice(0, 11)))], [1], 'and with enough time nothing hurries');
  assert.ok(Math.abs(lengthOf(long) - 15000) < 1);
});
