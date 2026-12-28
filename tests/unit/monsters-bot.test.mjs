// The bot of Monster Match: it plays whole matches by the rules, uses nothing that a person cannot see, and is worth playing against.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { ARENA_IDS } from '../../js/games/monsters/arenas.js';
import { decode, matches, matching, swapped } from '../../js/games/monsters/board.js';
import bot from '../../js/games/monsters/bot.js';
import * as logic from '../../js/games/monsters/logic.js';
import { IDS, ROSTER } from '../../js/games/monsters/roster.js';
import { costOf, playOut } from './bot-play.mjs';

const dice = (text) => createRng(text).next;
const ask = (s, seat = s.turn, seed = 'ask') => bot(s, seat, { random: dice(seed), options: {}, now: 5000, since: 1000 });
const play = (seed, bots, more) => playOut({ logic, predict: true, seed, bots, ...more });

/** Two of them in every arena, twice. `seen`: every position that one of them was asked in, with its answer. */
const seen = [], games = ARENA_IDS.flatMap((arena) => [0, 1].map((seat) => play(`${arena}-${seat}`, [bot, bot], { options: { arena }, startingSeat: seat, watch: ({ before, action, after }) => seen.push({ s: before, action, after }) })));

/** All turns of such matches: { n, s, wins }, how many actions, how many seconds with everything that is shown, and whether the match ends with it. */
function turnsOf(play) {
  const turns = [];
  let now = 1_000_000, turn = null;
  play(({ before, after, now: then }) => {
    if (before.phase === 'battle') { turn ??= { n: 0, s: 0 }; turn.n++; turn.s += (then - now) / 1000; if (after.turns !== before.turns || after.phase === 'over') { turns.push({ ...turn, wins: after.phase === 'over' }); turn = null; } }
    now = then;
  });
  return turns;
}

/** A battle with these monsters in which seat 0 is to move. */
function battle(mine, theirs, change = {}) {
  let s = logic.setup({ seed: 'battle', options: { arena: 'castle' }, startingSeat: 1 });
  s.offer = [...mine, ...theirs];
  for (const id of [theirs[0], ...mine, theirs[1]]) s = logic.reduce(s, { type: 'pick', id }, { seat: s.turn, now: 0 });
  Object.assign(s.players[0], change.me); Object.assign(s.players[1], change.foe);
  return s;
}
const full = (s, seat, m) => { const mon = s.players[seat].team[m]; mon.charge = { ...ROSTER[mon.id].full }; return s; };

/** Somebody who does whatever comes to mind, as long as it does something: a match, a move, an evolution. */
function careless(s, seat, { random }) {
  if (s.phase === 'over' || s.turn !== seat) return null;
  const pairs = s.swaps > 0 ? matching(decode(s.board)).map(([a, b]) => ({ type: 'swap', a, b })) : [], all = logic.legal(s), deeds = s.phase === 'pick' ? all : all.filter((a) => a.type === 'fire' || a.type === 'evolve');
  const list = pairs.length && (!deeds.length || random() < 0.5) ? pairs : deeds;
  return { action: list.length ? list[Math.floor(random() * list.length)] : { type: 'end' }, after: 0 };
}

test('it plays every arena to the end, and no move of its is refused', () => {
  for (const g of games) { assert.ok(g.over && !g.stuck, g.state.arena); assert.deepEqual(g.refused, []); }
});

test('it answers when it is its turn, and only then', () => {
  for (const { s } of seen) { assert.equal(ask(s, 1 - s.turn), null); assert.ok(ask(s)); }
  for (const seat of [0, 1]) assert.equal(ask(games[0].state, seat), null, 'after the end');
});

test('the same position gets the same answer, whatever gems are still to come', () => {
  for (const { s } of seen) assert.deepEqual(ask({ ...s, rng: (s.rng ^ 0x5bd1e995) >>> 0 }), ask(s));
});

test('it wastes nothing: no turn ends while a swap could match something, and a swap that matches nothing prepares a large match', () => {
  for (const { s, action } of seen) {
    const cells = s.phase === 'battle' ? logic.openFor(s, s.turn) : [], pairs = s.swaps > 0 ? matching(cells) : [], { acts, gems } = s.log.at(-1) ?? {}; // the enemy's ice does not move. A swap that gives the enemy spikes may cost more than it brings
    if (action.type === 'end' && pairs.length && !s.players[1 - s.turn].ticks) assert.ok(acts.reduce((n, a) => n + (a.kind === 'power' ? 2 * a.times : 3), 0) + Object.values(gems).reduce((a, b) => a + b, 0) / 2 > 33, 'only a long turn');
    if (action.type !== 'swap' || !pairs.length || pairs.some(([a, b]) => a === action.a && b === action.b)) continue;
    const next = swapped(cells, action.a, action.b);
    assert.ok(s.swaps > 1 && matching(next).some(([a, b]) => matches(swapped(next, a, b)).some((g) => g.cells.length >= logic.LARGE)));
  }
});

test('it takes its chance to win', () => {
  const [{ hit }] = ROSTER.coilbit.moves[1].does, s = full(battle(['coilbit', 'finlet'], ['sporling', 'nebkit'], { foe: { hp: hit + logic.FIRST_STRIKE - 4, shield: 4 } }), 0, 0);
  assert.deepEqual(ask(s).action, { type: 'fire', m: 0, k: 1 }, 'the hit and the first strike are exactly enough, with the shield in the way');
});

test('it evolves when it has the berries and that is worth a swap, and what stays for good always is', () => {
  const does = (mine, berries, form = 0, foe = {}) => { const s = battle(mine, ['sporling', 'nebkit'], { me: { berries }, foe }); s.swaps = 2; s.players[0].team.forEach((mon, m) => { mon.evolved = m ? 2 : form; }); return ask(s).action.type; };
  const [first, second] = logic.EVOLVE_COST;
  for (const id of ['cinderpaw', 'snaplet', 'tockling']) assert.deepEqual([does([id, 'finlet'], first), does([id, 'finlet'], first - 1)], ['evolve', 'swap'], id);
  const emptied = (charge) => (berries) => { const s = battle(['inkpip', 'finlet'], ['sporling', 'nebkit'], { me: { berries } }); s.swaps = 2; s.players[0].team.forEach((mon, m) => { mon.evolved = m ? 2 : 1; }); s.players[1].team[1].charge = { E: charge, C: charge }; return ask(s).action.type; };
  assert.equal(emptied(0)(second), 'swap', 'nobody steals charge that is not there');
  assert.equal(emptied(9)(second), 'evolve');
  assert.equal(emptied(0)(second + 4), 'evolve', 'with so many berries nobody waits');
});

test('where a swap gives the enemy spikes, it leaves those that bring less than that costs', () => {
  const does = (ticks, hp = 210) => { const s = battle(['coilbit', 'finlet'], ['tockling', 'nebkit'], { me: { hp }, foe: { hp, ticks } }); s.players[0].team.forEach((mon) => { mon.evolved = 2; }); return ask(s).action.type; };
  assert.deepEqual([does(0), does(1), does(9), does(9, 20)], ['swap', 'swap', 'end', 'swap'], 'also when so much of the battle is left, or hardly any');
});

test('it does not save up for one blow, but keeps its own ice when that is nearly everywhere', () => {
  const does = (berries, form) => { const s = full(battle(['voidling', 'finlet'], ['sporling', 'nebkit'], { me: { berries } }), 0, 0); s.swaps = 0; Object.assign(s.players[0].team[0], { evolved: form, fired: [2, 0] }); return ask(s).action; }, [, second] = logic.EVOLVE_COST, BIG = { type: 'fire', m: 0, k: 1 };
  assert.deepEqual([does(0, 1), does(second - 1, 1), does(0, 2)], [BIG, BIG, BIG], 'all the charge it has, also when the form that makes it stronger is near');
  const cold = (frozen) => { const s = full(battle(['narlet', 'coilbit'], ['sporling', 'nebkit'], { me: { firm: 1 } }), 0, 0); s.swaps = 0; s.frost = 0; s.players[0].team[0].evolved = 2; s.players[0].team[0].fired = [2, 0]; s.board = [...s.board].map((c, i) => (i < frozen ? c.toLowerCase() : c)).join(''); return ask(s).action; };
  assert.deepEqual(cold(7), BIG);
  assert.notDeepEqual(cold(41), BIG);
});

test('it picks what goes well with the arena, and not always the same', () => {
  const picked = new Map(ARENA_IDS.map((id) => [id, new Map(IDS.map((x) => [x, 0]))]));
  for (let i = 0; i < 600; i++) { const s = logic.setup({ seed: `offer ${i}`, options: {}, startingSeat: 0 }), { action } = ask(s, 0, i), n = picked.get(s.arena); assert.ok(s.offer.includes(action.id)); n.set(action.id, n.get(action.id) + 1); }
  for (const [arena, strong] of [['springs', 'prismite'], ['castle', 'snaplet'], ['swamp', 'cinderpaw']]) assert.ok(picked.get(arena).get(strong) > 5, `${strong} in ${arena}`);
  for (const n of picked.values()) assert.ok([...n.values()].filter((x) => x > 0).length > 5);
});

test('it waits until everybody has seen what happened, and longer for more of it', () => {
  const s = seen.find((x) => x.s.phase === 'battle').s, after = (steps) => ask({ ...s, last: { ...s.last, type: 'fire', steps } }).after, hit = { t: 'hit', seat: 1, n: 7 };
  assert.ok(after([hit, hit, hit]) > after([hit]));
  assert.ok(after([{ t: 'evolve', m: 0, id: 'finlet', form: 2 }]) > after([{ t: 'evolve', m: 0, id: 'finlet', form: 1 }]));
  for (const x of seen) { const ms = ask(x.s).after; assert.ok(ms >= 1000 && ms < 30000, `${ms}`); }
});

test('nobody waits for minutes, not even where one move pays for the next', () => {
  const six = ['voidling', 'beatkin', 'voltray', 'finlet', 'prismite', 'nebkit'], long = { ...logic, setup: (how) => ({ ...logic.setup(how), offer: six }) }; // they have the longest turns
  const turns = ['aurora', 'swamp', 'crystals'].flatMap((arena) => Array.from({ length: 14 }, (_, i) => turnsOf((watch) => play(`long ${i}`, [bot, bot], { logic: long, options: { arena }, startingSeat: i % 2, watch }))).flat());
  for (const t of turns) if (!t.wins) assert.ok(t.n <= 18 && t.s < 70, `${t.n} actions in ${t.s.toFixed(0)} s`);
  const over = turns.filter((t) => t.s > 40).length;
  assert.ok(over < turns.length / 25, `${over} of ${turns.length} take longer than 40 s`);
});

test('whoever acts at random hardly ever wins', () => {
  let won = 0;
  for (let i = 0; i < 30; i++) won += play(`random ${i}`, i % 2 ? [careless, bot] : [bot, careless]).state.winner === i % 2;
  assert.ok(won >= 24, `${won} of 30`);
});

test('it costs next to nothing', () => {
  const { average } = costOf(games);
  assert.ok(average < 25, `${average.toFixed(2)} ms on average`);
});
