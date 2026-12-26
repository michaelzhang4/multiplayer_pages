import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { CELLS, COLOURS, GEMS, GEM_NAMES, H, PAIRS, W, canSwap, collapse, decode, encode, isDead, matches, matching, newBoard, swapped, swaps } from '../../js/games/monsters/board.js';
import { arenaCard, bonuses, evolveCard, growCards, homeCard, isAtHome, lastCard, moveCard, redeemCard, startLine } from '../../js/games/monsters/about.js';
import { ARENAS, ARENA_IDS, swapsToGrow } from '../../js/games/monsters/arenas.js';
import { SIGNS } from '../../js/games/monsters/art.js';
import { EFFECTS, EXPLAINS, everyTurn, kindOf, people, phraseFor, wordsFor } from '../../js/games/monsters/effects.js';
import { EVOLVE_COST, FIRST_STRIKE, HEAD_START, HEALTH, MAX_SHIELD, RED_MOON, REWARD_FROM, START_SWAPS, SWAPS, canFire, canGrow, isOver, legal, pickOrder, reduce, setup } from '../../js/games/monsters/logic.js';
import { heap } from '../../js/games/monsters/piles.js';
import { RACES, goalOf, raceLine } from '../../js/games/monsters/races.js';
import { IDS, LAST_FORM, ROSTER, effectsOf } from '../../js/games/monsters/roster.js';
import { pastCard, signCard, signsOf } from '../../js/games/monsters/signs.js';
import { vetted } from '../../js/games/monsters/vet.js';
import { decide } from '../../dev/monsters-balance.mjs';

const clone = (x) => structuredClone(x);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** Every state in these tests is deeply frozen, so a rule that changes its input would throw. */
const act = (s, action, seat = s.turn) => freeze(reduce(freeze(s), freeze(action), { seat, now: 0 }));
const steps = (s, t) => s.last.steps.filter((e) => e.t === t);

/** Most tests are about something else, so in this file no arena has a race, a colour at home or more health. Only a `racing` test finds all of that where it belongs. */
const WHOLE = ARENA_IDS.map((id) => ({ ...ARENAS[id] }));
const races = (on) => ARENA_IDS.forEach((id, i) => { for (const k of ['race', 'home', 'health']) if (on && k in WHOLE[i]) ARENAS[id][k] = WHOLE[i][k]; else delete ARENAS[id][k]; });
races(false);
const racing = (name, run) => test(name, async () => { races(true); try { await run(); } finally { races(false); } });

/** Nothing matches here; swapping cells 0 and 7 lines up three fire gems in the top row, and few new gems join in. */
const QUIET = ['WFFLECB', 'FLECWLE', 'LECWBEC', 'ECBLFCW', 'CWLFWBF', 'WLEBLFE'].join('');

/** Not even two swaps match anything here. */
const DEAD = 'FWLECBFLECBFWLCBFWLECFWLECBFLECBFWLCBFWLEC';

/** A battle with these monsters. Seat 0 is to move, with all of its swaps, and has attacked already, so nothing is added to its hits. Everything else can be changed afterwards. */
function arena(mine, theirs, change = {}) {
  let s = clone(setup({ seed: change.seed ?? 'arena', options: { arena: change.arena ?? 'springs' }, startingSeat: 1 }));
  s.offer = [...new Set([...mine, ...theirs, ...IDS])].slice(0, 6);
  for (const id of [theirs[0], ...mine, theirs[1]]) s = act(s, { type: 'pick', id });
  s = clone(s);
  assert.equal(s.turn, 0);
  s.board = change.board ?? QUIET;
  Object.assign(s.players[0], change.me); Object.assign(s.players[1], change.foe);
  s.swaps = change.swaps ?? SWAPS;
  if (change.turns) s.turns = change.turns;
  s.arena = change.arena ?? 'springs';
  s.fresh = change.fresh ?? 0;
  s.race = change.race ?? [0, 0];
  return s;
}
/** Enough for either move, or so many times that. */
const fill = (s, seat, m, times = 1) => { const mon = s.players[seat].team[m]; mon.charge = Object.fromEntries(Object.entries(ROSTER[mon.id].full).map(([g, n]) => [g, n * times])); return s; };
const other = (id, n = 1) => IDS.filter((x) => x !== id).slice(0, n);
/** Any swap, but mostly one that matches something, as people do it. */
const someSwap = (s, rng) => { const cells = decode(s.board), good = rng.next() < 0.75 ? matching(cells) : []; return rng.pick(good.length ? good : swaps(cells)); };

// ---------------------------------------------------------------- the board

test('a new board has no match, a choice of swaps and every kind of gem comes up', () => {
  const rng = createRng('boards'), seen = new Set();
  for (let i = 0; i < 300; i++) {
    const cells = newBoard(() => rng.int(6));
    assert.equal(matches(cells).length, 0);
    assert.ok(matching(cells).length >= 4);
    cells.forEach((c) => seen.add(c));
  }
  assert.equal(seen.size, 6);
});

test('the board as text and as numbers is the same board', () => {
  const text = 'FWLECB*fwlecb'.padEnd(CELLS, 'WLF');
  assert.equal(encode(decode(text)), text);
  assert.equal(decode('?').length, CELLS, 'a broken text still gives a board');
});

test('three or more in a line match, touching lines of one colour count as one group', () => {
  const at = (rows) => matches(decode(rows.join('')));
  const plain = ['LECWLEC', 'CWLECWL', 'LECWLEC', 'CWLECWL', 'LECWLEC', 'CWLECWL'];
  assert.deepEqual(at(plain), []);
  assert.deepEqual(at(['FFFWLEC', ...plain.slice(1)]), [{ gem: 'F', cells: [0, 1, 2] }]);
  const five = at(['FFFWLEC', 'FWLECWL', 'FECWLEC', ...plain.slice(3)]);
  assert.deepEqual(five, [{ gem: 'F', cells: [0, 1, 2, 7, 14] }], 'an L shape is one group of five');
  assert.equal(at(['FFWFFEC', ...plain.slice(1)]).length, 0, 'a gap is a gap');
});

test('a rainbow gem stands in for any colour, for two colours at once too', () => {
  const plain = ['LECWLEC', 'CWLECWL', 'LECWLEC', 'CWLECWL', 'LECWLEC', 'CWLECWL'];
  const groups = matches(decode(['FF*WWEC', ...plain.slice(1)].join('')));
  assert.deepEqual(groups.map((g) => [g.gem, g.cells]), [['F', [0, 1, 2]], ['W', [2, 3, 4]]]);
  assert.equal(matches(decode(['***WLEC', 'CWLECWL', ...plain.slice(2)].join(''))).filter((g) => g.gem === 'F').length, 0, 'three rainbow gems alone are no fire match');
});

test('gems fall into the gaps, new ones come from the top, and nothing changes the board that was handed in', () => {
  const cells = Object.freeze(decode(QUIET)), next = collapse(cells, [14, 15, 35], () => 5);
  assert.equal(next[35], cells[28]);
  assert.equal(next[21 + 0], cells[7]);
  assert.equal(next[0], 5); assert.equal(next[7], 5);
  assert.equal(next[1], 5); assert.equal(next[8], cells[1]);
  assert.equal(next[36], cells[36]);
});

test('any two neighbours can be swapped, unless one is frozen or both are the same', () => {
  const cells = decode(QUIET);
  assert.equal(PAIRS.length, W * (H - 1) + H * (W - 1));
  assert.deepEqual(swaps(cells), PAIRS.filter(([a, b]) => QUIET[a] !== QUIET[b]));
  assert.ok(canSwap(cells, 4, 3) && canSwap(cells, 3, 4) && canSwap(cells, 0, 7));
  for (const [a, b] of [[1, 2], [0, 0], [6, 7], [0, 8], [0, 2], [0, 14]]) assert.equal(canSwap(cells, a, b), false, `${a} and ${b}`);
  for (const [a, b] of PAIRS) assert.equal(matching(cells).some(([p, q]) => p === a && q === b), matches(swapped(cells, a, b)).length > 0, `${a} and ${b}`);
});

test('frozen gems cannot be swapped, but they fall and match', () => {
  assert.ok(!swaps(decode(QUIET.replace('WFFLECBF', 'wFFLECBF'))).some(([a, b]) => a === 0 || b === 0));
  assert.deepEqual(matches(decode(`fFF${QUIET.slice(3)}`))[0], { gem: 'F', cells: [0, 1, 2] });
});

test('a board is dead only if not even two swaps in a row could match anything', () => {
  const rng = createRng('dead'), hope = (cells) => matching(cells).length > 0 || swaps(cells).some(([a, b]) => matching(swapped(cells, a, b)).length > 0);
  let dead = 0;
  for (let i = 0; i < 400; i++) {
    const ice = i % 5 < 4 ? 0.7 + 0.07 * (i % 5) : 0, cells = decode([...encode(newBoard(() => rng.int(6)))].map((c) => (rng.next() < ice ? c.toLowerCase() : c)).join('')); // with that much ice it happens
    assert.equal(isDead(cells), !hope(cells));
    dead += isDead(cells);
  }
  assert.ok(dead > 20 && dead < 300, `${dead} of 400`);
  assert.equal(isDead(decode(DEAD)), true);
});

// ---------------------------------------------------------------- choosing

test('six different monsters with at least four colours, and other ones in the next match', () => {
  const seen = new Set(), offers = new Set();
  for (let i = 0; i < 400; i++) {
    const { offer } = setup({ seed: `offer ${i}`, options: {}, startingSeat: 0 });
    assert.equal(new Set(offer).size, 6);
    assert.ok(new Set(offer.filter((id) => ROSTER[id].gems.length < 5).flatMap((id) => ROSTER[id].gems)).size >= 4, offer.join());
    offer.forEach((id) => seen.add(id)); offers.add(offer.join());
  }
  assert.equal(seen.size, IDS.length);
  assert.ok(offers.size > 390);
});

test('the arena comes from the seed or from the option, and is there from the first pick on', () => {
  const at = (seed, options) => setup({ seed, options, startingSeat: 0 }), seen = {};
  for (let i = 0; i < 600; i++) { const { arena } = at(`arena ${i}`, {}); seen[arena] = (seen[arena] ?? 0) + 1; }
  assert.deepEqual(Object.keys(seen).sort(), [...ARENA_IDS].sort());
  assert.ok(Object.values(seen).every((n) => n > 600 / ARENA_IDS.length / 2), JSON.stringify(seen));
  for (const id of ARENA_IDS) {
    const chosen = at('any', { arena: id });
    assert.equal(chosen.arena, id);
    assert.deepEqual(chosen.offer, at('any', {}).offer, 'the option changes nothing but the arena');
  }
  for (const odd of [undefined, 'random', 'constructor', '__proto__', 7, null, {}, ['lava']]) assert.equal(at('any', { arena: odd }).arena, at('any', {}).arena);
});

test('every arena has a name, a sign and a reward of a kind of its own, and never berries', () => {
  assert.ok(ARENA_IDS.length >= 5 && ARENA_IDS.length <= 7);
  const same = (pick) => new Set(ARENA_IDS.map(pick)).size;
  assert.deepEqual([same((id) => ARENAS[id].name), same((id) => signsOf(ARENAS[id].reward)[0][0]), same((id) => kindOf(ARENAS[id].reward[0]))], Array(3).fill(ARENA_IDS.length));
  for (const id of ARENA_IDS) {
    const { name, reward } = ARENAS[id];
    assert.ok(reward.length && reward.every((e) => kindOf(e) && !e.steal && !e.clear), `${name}: berries are the price`);
    assert.ok(wordsFor(reward).length <= 24, `${name}: "${wordsFor(reward)}" fits on the plate`);
    assert.deepEqual(signsOf(reward).map(([, text, turns]) => [Number(text.replace(/\D/g, '')), turns]), reward.map((e) => [e.n ?? e[kindOf(e)], e.turns]), 'the numbers beside the signs are the real ones');
  }
});

test('picks go one, two, one, and the second picker starts the battle', () => {
  for (const first of [0, 1]) {
    let s = setup({ seed: 'order', options: {}, startingSeat: first });
    const order = [];
    while (s.phase === 'pick') {
      order.push(s.turn);
      assert.equal(act(s, { type: 'pick', id: s.offer[0] }, 1 - s.turn), s, 'not out of turn');
      const taken = s.players.flatMap((p) => p.team.map((m) => m.id));
      if (taken.length) assert.equal(act(s, { type: 'pick', id: taken[0] }), s, 'nobody can have a monster twice');
      s = act(s, { type: 'pick', id: s.offer.find((id) => !taken.includes(id)) });
    }
    assert.deepEqual(order, pickOrder(first));
    assert.deepEqual(order, [first, 1 - first, 1 - first, first]);
    assert.equal(s.turn, 1 - first);
    // Whoever starts is ahead. That is why it has fewer swaps in the very first turn, and the other one more health.
    assert.deepEqual([s.players[1 - first].hp, s.players[first].hp, s.players[first].max], [HEALTH.normal, HEALTH.normal + HEAD_START, HEALTH.normal + HEAD_START]);
    const second = act(s, { type: 'end' });
    assert.deepEqual([s, second, act(second, { type: 'end' })].map((x) => [x.swaps, steps(x, 'turn')[0].swaps]), [[START_SWAPS, START_SWAPS], [SWAPS, SWAPS], [SWAPS, SWAPS]]);
  }
  assert.ok(START_SWAPS > 0 && START_SWAPS <= SWAPS);
  for (const [mine, who, whose] of [[true, 'You start', 'Ben has'], [false, 'Ben starts', 'you have']]) {
    const [title, words] = startLine(mine, 'Ben');
    assert.equal(title, who);
    assert.equal(/with (\d+) swaps?\b/.exec(words)?.[1], START_SWAPS < SWAPS ? String(START_SWAPS) : undefined);
    assert.equal(words.includes(`${whose} ${HEAD_START} more health`), HEAD_START > 0, 'nothing is said about what is not given');
  }
});

test('the option sets the health, and nonsense means normal', () => {
  const hp = (health) => setup({ seed: 1, options: { health }, startingSeat: 0 }).players[0].hp;
  assert.ok(hp('short') < hp('normal') && hp('normal') < hp('long'));
  for (const odd of [undefined, 'constructor', 7, null]) assert.equal(hp(odd), HEALTH.normal);
  assert.equal(setup({ seed: 1, startingSeat: 0 }).players[0].hp, HEALTH.normal);
});

// ---------------------------------------------------------------- swaps and charge

test('a swap that matches nothing stays as it is and counts all the same', () => {
  const s = arena(['cinderpaw', 'kilnling'], ['fusling', 'embercrow']);
  assert.equal(act(s, { type: 'swap', a: 1, b: 2 }), s, 'two of the same are no swap');
  const next = act(s, { type: 'swap', a: 3, b: 4 });
  assert.equal(next.board, `WFFEL${QUIET.slice(5)}`);
  assert.deepEqual([next.swaps, next.turn, next.last.steps], [SWAPS - 1, 0, [{ t: 'swap', a: 3, b: 4, board: next.board }]]);
  assert.deepEqual(next.players, s.players);
  const last = act(next, { type: 'swap', a: 4, b: 3 });
  assert.deepEqual([last.board, last.turn, last.swaps], [QUIET, 1, SWAPS], 'back again, and that was the turn');
});

test('two swaps build a match of four, which gives one more', () => {
  const s = arena(['cinderpaw', 'kilnling'], ['finlet', 'nebkit'], { board: ['FFWLFCB', 'WLFCWLE', ...QUIET.match(/.{7}/g).slice(2)].join('') });
  const ready = act(s, { type: 'swap', a: 3, b: 4 }); // FFWFL: nothing yet
  assert.deepEqual(ready.last.steps.map((e) => e.t), ['swap']);
  const next = act(ready, { type: 'swap', a: 2, b: 9 });
  assert.deepEqual(steps(next, 'clear')[0].groups, [['F', [0, 1, 2, 3]]]);
  assert.ok(next.swaps >= 1 && next.turn === 0);
});

test('matched gems charge my monsters and nobody else', () => {
  const s = arena(['cinderpaw', 'kilnling'], ['fusling', 'embercrow']);
  const next = act(s, { type: 'swap', a: 0, b: 7 }), first = steps(next, 'clear')[0];
  assert.deepEqual(first.groups, [['F', [0, 1, 2]]]);
  assert.deepEqual(first.gain, [[0, 'F', 3], [1, 'F', 3]], 'both of mine that use fire get all three');
  assert.equal(next.swaps, 1);
  assert.equal(sum(next.players[1].team[0].charge) + sum(next.players[1].team[1].charge), 0);
  assert.notEqual(next.board, s.board);
  assert.equal(matches(decode(next.board)).length, 0);
});

test('nothing is lost: gems and berries pile up, however many there are', () => {
  for (const had of [0, 4, 9, 40, 200]) {
    const s = arena(['kilnling', 'cinderpaw'], ['finlet', 'coilbit']);
    for (const mon of s.players[0].team) mon.charge.F = had;
    const next = act(s, { type: 'swap', a: 0, b: 7 }), came = (m) => steps(next, 'clear').flatMap((e) => e.gain).reduce((n, [of, g, k]) => n + (of === m && g === 'F' ? k : 0), 0);
    assert.deepEqual(steps(next, 'clear')[0].gain, [[0, 'F', 3], [1, 'F', 3]], 'two that share a colour both get all of it');
    assert.deepEqual(next.players[0].team.map((mon) => mon.charge.F), [had + came(0), had + came(1)]);
    const b = arena(['nebkit', 'coilbit'], ['finlet', 'cinderpaw'], { board: QUIET.replaceAll('F', '?').replaceAll('B', 'F').replaceAll('?', 'B'), me: { berries: had } }), more = act(b, { type: 'swap', a: 0, b: 7 });
    assert.equal(steps(more, 'clear')[0].berries, 3);
    assert.equal(more.players[0].berries, had + steps(more, 'clear').reduce((n, e) => n + e.berries, 0));
  }
});

test('a pile pays for the same move again and again, and every time only the price is gone', () => {
  const { cost, does: [{ hit }] } = ROSTER.finlet.moves[0];
  let s = arena(['finlet', 'cinderpaw'], ['coilbit', 'nebkit']);
  s.players[0].team[0].charge.W = 3 * cost.W + 1;
  for (const left of [2, 1, 0]) {
    const { hp } = s.players[1];
    s = act(s, { type: 'fire', m: 0, k: 0 });
    assert.deepEqual([s.players[0].team[0].charge.W, hp - s.players[1].hp, s.turn, s.swaps], [left * cost.W + 1, hit, 0, SWAPS]);
  }
  assert.equal(act(s, { type: 'fire', m: 0, k: 0 }), s, 'one gem is not enough');
});

/** Plays the same swap on many boards until one gives what is wanted. */
function hunt(board, a, b, wanted, change = {}) {
  for (let i = 0; i < 400; i++) {
    const s = arena(change.mine ?? ['cinderpaw', 'finlet'], change.theirs ?? ['coilbit', 'nebkit'], { ...change, board, seed: `hunt ${i}` }), next = act(s, { type: 'swap', a, b });
    if (next !== s && wanted(next)) return [s, next];
  }
  throw new Error('no such board');
}
const calm = (n) => (s) => steps(s, 'clear').length === n;
/** The same swap makes a match of four here. */
const FOUR = ['WFFFECB', 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');

test('every match of four or more gives one more swap, again and again', () => {
  let [, s] = hunt(FOUR, 0, 7, calm(1));
  assert.equal(steps(s, 'clear')[0].groups[0][1].length, 4);
  assert.equal(s.swaps, SWAPS, 'it cost one and brought one');
  for (let i = 0; i < 12; i++) {
    const next = act({ ...clone(s), board: FOUR }, { type: 'swap', a: 0, b: 7 }), large = steps(next, 'clear').filter((e) => e.groups.some(([, at]) => at.length > 3)).length;
    assert.ok(large >= 1 && next.turn === 0);
    assert.equal(steps(next, 'swaps').length, large);
    assert.equal(next.swaps, s.swaps - 1 + large);
    s = next;
  }
  const [, plain] = hunt(QUIET, 0, 7, calm(1));
  assert.equal(plain.swaps, SWAPS - 1);
});

const row = (top) => [top, 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');
test('five or more give the reward of the arena, once, and six bring nothing on top', () => {
  assert.equal(REWARD_FROM, 5);
  for (const arena of ARENA_IDS) for (const board of [row('WFFFFCB'), row('WFFFFFB')]) {
    const [before, s] = hunt(board, 0, 7, calm(1), { arena, me: { hp: 50 } }), n = steps(s, 'clear')[0].groups[0][1].length, part = (kind) => ARENAS[arena].reward.reduce((all, e) => all + (e[kind] ?? 0), 0);
    assert.equal(n, board === row('WFFFFCB') ? 5 : 6);
    assert.deepEqual(s.last.steps.map((e) => e.t).slice(0, 4), ['swap', 'clear', 'swaps', 'reward'], `${arena}: ${n} gems`);
    assert.equal(steps(s, 'reward').length, 1);
    assert.ok(s.last.steps.slice(4).length && s.last.steps.slice(4).every((e) => e.arena), 'what it gives is marked');
    assert.equal(s.swaps, SWAPS, 'and the swap back, as for four');
    prove(before, s, ARENAS[arena].reward, 0);
    assert.deepEqual([s.players[0].shield, s.players[0].hp, s.players[1].hp, s.players[1].burning, s.players[1].slow], [part('shield'), 50 + part('heal'), before.players[1].hp - part('blast'), part('turns'), part('slow')], 'nothing of the other arenas');
  }
  for (const arena of ARENA_IDS) assert.equal(steps(hunt(row('WFFFECB'), 0, 7, calm(1), { arena, me: { hp: 50 } })[1], 'reward').length, 0, 'four are not enough');
});

test('two rewards for two large matches, one after the other', () => {
  // Five fire gems below each other vanish, and the drop on top of them falls right between four others.
  const [before, s] = hunt('LECWBLE ECLFEBC CLBFCEL BEFLBCE LCEFLBC EWWFWWB'.replaceAll(' ', ''), 23, 24, calm(2), { arena: 'castle' }), [{ shield }, { blast }] = ARENAS.castle.reward;
  assert.deepEqual(steps(s, 'clear').map((e) => [e.groups[0][0], e.groups[0][1].length]), [['F', 5], ['W', 5]]);
  assert.deepEqual([s.players[0].shield, before.players[1].hp - s.players[1].hp, s.swaps], [2 * shield, 2 * blast, SWAPS + 1]);
});

test('chain reactions go on until nothing matches, and all of it counts', () => {
  const [, s] = hunt(QUIET, 0, 7, (x) => steps(x, 'clear').length >= 3 && x.turn === 0);
  steps(s, 'clear').forEach((e, i) => assert.equal(e.chain, i));
  const gained = steps(s, 'clear').flatMap((e) => e.gain).reduce((n, g) => n + g[2], 0);
  assert.equal(gained, sum(s.players[0].team[0].charge) + sum(s.players[0].team[1].charge));
  assert.equal(matches(decode(s.board)).length, 0);
});

test('a board is only replaced when not even two swaps could match anything, for it may be a plan', () => {
  const rng = createRng('quiet');
  let plan = null; // no swap matches anything here, but two do
  while (!plan) { const cells = newBoard(() => rng.int(6), 0); if (!matching(cells).length && !isDead(cells)) plan = encode(cells); }
  for (const board of [plan, DEAD]) {
    const s = fill(arena(['tockling', 'cinderpaw'], ['finlet', 'coilbit'], { board, swaps: 1 }), 0, 0); // Overtime does not touch the board
    const next = act(s, { type: 'fire', m: 0, k: 1 });
    assert.equal(steps(next, 'renew').length, board === DEAD ? 1 : 0);
    if (board === DEAD) assert.ok(matching(decode(next.board)).length >= 4); else assert.equal(next.board, plan);
  }
});

// ---------------------------------------------------------------- turns

test('the turn passes by itself when nothing is left to do, and stays while a move is ready', () => {
  const [, s] = hunt(QUIET, 0, 7, calm(1), { swaps: 1, mine: ['finlet', 'coilbit'], theirs: ['cinderpaw', 'nebkit'] });
  assert.equal(s.turn, 1, 'three gems that nobody can use pay for nothing');
  assert.equal(s.swaps, SWAPS);
  const ready = fill(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { swaps: 1 }), 0, 0), mine = act(ready, { type: 'swap', a: 0, b: 7 });
  assert.equal(mine.turn, 0);
  assert.equal(mine.swaps, 0);
  assert.equal(act(mine, { type: 'end' }).turn, 1);
});

test('charge, shield and berries stay over the turns', () => {
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { me: { shield: 7, berries: 3 } });
  s.players[0].team[0].charge.F = 2;
  const later = act(act(s, { type: 'end' }), { type: 'end' });
  assert.equal(later.turn, 0);
  assert.deepEqual([later.players[0].shield, later.players[0].berries, later.players[0].team[0].charge.F], [7, 3, 2]);
});

test('from the red moon on attacks deal double damage', () => {
  const blow = (turns) => { const s = fill(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { turns }), 0, 0); return s.players[1].hp - act(s, { type: 'fire', m: 0, k: 0 }).players[1].hp; };
  assert.equal(blow(RED_MOON - 1), ROSTER.cinderpaw.moves[0].does[0].hit);
  assert.equal(blow(RED_MOON), 2 * ROSTER.cinderpaw.moves[0].does[0].hit);
});

// ---------------------------------------------------------------- moves: every one of them, from the same data the cards are written from

/** What each effect has to change. `b` is the state before, `a` after, `me`/`foe` before, `me2`/`foe2` after. */
const PROOF = {
  hit({ e, me, me2, foe, foe2, hits }) {
    const each = e.hit + (e.plus ? me.shield : 0) + (e.feast ? e.feast * sum(foe.team[0].charge) + e.feast * sum(foe.team[1].charge) : 0);
    assert.equal(hits.length, e.times ?? 1);
    hits.forEach((h) => assert.equal(h.n, each));
    assert.equal(foe.hp + foe.shield - foe2.hp - foe2.shield, each * hits.length);
    if (e.pierce) assert.equal(foe2.shield, foe.shield, 'goes past the shield'); else assert.equal(foe2.shield, Math.max(0, foe.shield - each * hits.length));
    if (e.leech) assert.equal(me2.hp, me.hp + e.leech * hits.length);
    if (e.feast) assert.equal(sum(foe2.team[0].charge) + sum(foe2.team[1].charge), 0);
  },
  self: ({ e, me, me2 }) => assert.equal(me2.hp + me2.shield, me.hp + me.shield - e.self),
  burn: ({ e, foe2 }) => assert.deepEqual([foe2.burning, foe2.burn], [e.turns, e.burn]),
  heal: ({ e, me, me2 }) => assert.equal(me2.hp, Math.min(me.max, me.hp + e.heal)),
  max: ({ e, me, me2 }) => assert.deepEqual([me2.max, me2.hp], [me.max + e.max, me.hp + e.max]),
  shield: ({ e, me, me2 }) => assert.equal(me2.shield, me.shield + e.shield),
  payback: ({ e, me, me2, hits }) => { assert.equal(me2.hp, me.hp + Math.min(e.payback, me.hurt)); assert.equal(hits[0].n, Math.min(e.payback, me.hurt)); },
  rewind: ({ e, me, me2 }) => assert.equal(me2.hp, me.past.at(-1 - e.rewind) ?? me.past[0]),
  clear({ e, b, a }) {
    const [step] = steps(a, 'clear'), cells = step.groups.flatMap(([, at]) => at).sort((x, y) => x - y), n = { column: H, bottom: W, rows: e.n * W, random: e.n, area: e.n ** 2, colour: [...b.board].filter((c) => c === e.gem).length }[e.clear];
    assert.equal(step.by, e.clear);
    assert.equal(cells.length, n);
    assert.equal(new Set(cells).size, n);
    if (e.clear === 'column') assert.equal(new Set(cells.map((i) => i % W)).size, 1);
    if (e.clear === 'bottom') assert.ok(cells.every((i) => i >= CELLS - W));
    if (e.clear === 'rows') assert.equal(new Set(cells.map((i) => Math.floor(i / W))).size, e.n);
    if (e.clear === 'area') assert.deepEqual([new Set(cells.map((i) => i % W)).size, new Set(cells.map((i) => Math.floor(i / W))).size], [e.n, e.n]);
    if (e.clear === 'colour') assert.ok(cells.every((i) => b.board[i] === e.gem));
    for (const [gem, at] of step.groups) at.forEach((i) => assert.equal(b.board[i].toUpperCase(), gem));
  },
  paint({ e, b, a }) {
    const [{ cells, board }] = steps(a, 'paint');
    assert.equal(cells.length, e.n);
    cells.forEach((i) => { assert.notEqual(b.board[i], e.paint); assert.equal(board[i], e.paint); });
  },
  freeze({ e, a }) { const [{ cells, board }] = steps(a, 'ice'); assert.equal(cells.length, e.freeze); cells.forEach((i) => assert.match(board[i], /[a-z]/)); assert.equal(board.replace(/[^a-z]/g, '').length, e.freeze); },
  double: ({ me2 }) => assert.equal(me2.double, 1),
  steal({ e, me, me2, foe, foe2 }) { const n = e.steal === 'all' ? foe.berries : Math.min(e.steal, foe.berries); assert.deepEqual([me2.berries, foe2.berries], [me.berries + n, foe.berries - n]); },
  drain({ e, foe, foe2 }) { const had = sum(foe.team[0].charge) + sum(foe.team[1].charge), has = sum(foe2.team[0].charge) + sum(foe2.team[1].charge); assert.equal(has, e.drain === 'all' ? 0 : had - e.drain); },
  slow: ({ e, foe2 }) => assert.equal(foe2.slow, e.slow),
  hold: ({ e, foe2 }) => assert.equal(foe2.held, Math.min(3, e.hold)),
  swaps: ({ e, b, a, cost }) => assert.equal(a.swaps, b.swaps - cost + e.swaps + (steps(a, 'swaps').length - 1)),
  haste: ({ e, me2 }) => assert.equal(me2.haste, e.haste),
  again: ({ me2 }) => assert.equal(me2.again, 1),
  next: ({ e, me2 }) => assert.equal(me2.next, e.next),
  rage: ({ e, me2 }) => assert.equal(me2.rage, e.rage),
  fill: ({ mon, mon2 }) => assert.deepEqual(mon2.charge, Object.fromEntries(Object.entries(ROSTER[mon.id].full).map(([g, n]) => [g, Math.max(n, mon.charge[g])]))),
  repeat({ e, a, m }) {
    const s = fill(clone(a), a.turn, m), foe = s.players[1 - s.turn];
    foe.shield = 0;
    const next = act(s, { type: 'fire', m, k: 0 });
    assert.equal(steps(next, 'hit').filter((h) => h.why === 'move').length, e.repeat);
    assert.equal(foe.hp - next.players[1].hp, e.repeat * ROSTER[s.players[0].team[m].id].moves[0].does[0].hit);
  },
  blast({ e, a, foe, foe2, why }) {
    assert.deepEqual(steps(a, 'hit').map((h) => [h.seat, h.n, h.why]), [[1, e.blast, why === 'every' ? why : 'arena']]);
    assert.deepEqual([foe2.shield, foe.hp + foe.shield - foe2.hp - foe2.shield], [Math.max(0, foe.shield - e.blast), e.blast]);
  },
  charge({ e, a, me, me2 }) {
    const [{ gain }] = steps(a, 'charge'), of = (list, m) => list.reduce((n, g) => n + (g[0] === m ? g[2] : 0), 0);
    me2.team.forEach((mon, m) => assert.deepEqual([of(gain, m), sum(mon.charge) - sum(me.team[m].charge)], [e.charge, e.charge + of(steps(a, 'clear').flatMap((x) => x.gain), m)]));
  },
  echo({ b, a }) { assert.deepEqual(steps(a, 'echo').map(({ id, k }) => [id, k]), [[b.lastMove.id, b.lastMove.k]]); assert.equal(steps(a, 'hit')[0].n, ROSTER[b.lastMove.id].moves[b.lastMove.k].does[0].hit); },
};

/** A long way from the end for both, the enemy fully charged, berries on both sides: every effect has something to work on. */
function ring(id, seed) {
  const [p, q, r] = other(id, 3), s = arena([id, p], [q, r], { seed, me: { hp: 60, berries: 5, shield: 4, hurt: 6, past: [90, 85, 80, 60], max: 120 }, foe: { hp: 118, berries: 3, shield: 2 } });
  fill(fill(s, 1, 0), 1, 1);
  s.lastMove = { id: 'cinderpaw', k: 1, evolved: 0, used: 0 };
  return s;
}
function prove(b, a, effects, m, cost = 0, why = 'move') {
  const me = b.players[0], me2 = a.players[0], foe = b.players[1], foe2 = a.players[1], hits = steps(a, 'hit').filter((h) => h.seat === 1 && h.why === why);
  for (const e of effects) PROOF[kindOf(e)]({ e, b, a, m, me, me2, foe, foe2, mon: me.team[m], mon2: me2.team[m], hits, cost, why });
}
/** On some boards new gems happen to match and bring the reward of the arena as well. Those are left out here. */
const still = (s) => !s.last.steps.some((e, i, all) => e.t === 'reward' && !['redeem', 'evolve'].includes(all[i - 1].t)) && s.turn === 0;

racing('every effect has words, a proof in this file, and is used', () => {
  assert.deepEqual(Object.keys(PROOF).sort(), Object.keys(EFFECTS).sort());
  const used = new Set([...Object.values(ROSTER).flatMap((m) => [...m.moves.flatMap((x) => x.does), ...m.evolve, ...m.every]), ...Object.values(ARENAS).flatMap((a) => [...a.reward, ...a.race.prize])].map(kindOf));
  assert.deepEqual([...used].sort(), Object.keys(EFFECTS).sort());
});

for (const id of IDS) {
  const { moves, evolve, every, names } = ROSTER[id];
  test(`${names[0]}: ${moves[0].name}, ${moves[1].name}, becoming ${names[1]} and then ${names[2]}`, () => {
    for (const k of [0, 1]) {
      const { cost } = moves[k];
      let done = 0;
      for (let i = 0; i < 40 && done < 4; i++) {
        const s = fill(ring(id, `${id} ${k} ${i}`), 0, 0), mon = s.players[0].team[0];
        assert.ok(canFire(s, 0, k));
        const next = act(s, { type: 'fire', m: 0, k });
        assert.notEqual(next, s);
        if (!still(next)) continue;
        assert.equal(next.swaps, s.swaps + steps(next, 'swaps').length, 'a move costs no swap');
        if (!next.last.steps.some((e) => e.t === 'clear')) assert.equal(sum(next.players[0].team[0].charge), sum(mon.charge) - sum(cost));
        prove(s, next, moves[k].does, 0);
        // One gem short, and it cannot be used.
        const [[g, n]] = Object.entries(cost), poor = clone(s);
        poor.players[0].team[0].charge[g] = n - 1;
        assert.equal(canFire(poor, 0, k), false);
        assert.equal(act(poor, { type: 'fire', m: 0, k }), poor);
        done++;
      }
      assert.equal(done, 4, `${moves[k].name} could be checked`);
    }
    let done = 0;
    for (let i = 0; i < 60 && done < 4; i++) {
      const s = ring(id, `${id} evolves ${i}`), next = act(s, { type: 'evolve', m: 0 });
      assert.notEqual(next, s);
      assert.deepEqual([next.players[0].team[0].evolved, next.last.steps[0]], [1, { t: 'evolve', m: 0, id, form: 1 }]);
      if (!still(next)) continue;
      if (!evolve.some((e) => e.steal) && !steps(next, 'clear').length) assert.equal(next.players[0].berries, s.players[0].berries - EVOLVE_COST);
      if (!steps(next, 'swaps').length) assert.equal(next.swaps, s.swaps - 1);
      const after = clone(s); after.players[0].berries -= EVOLVE_COST; // berries are paid first
      if (evolve.some((e) => e.steal) && steps(next, 'clear').length) continue;
      prove(after, next, evolve, 0, 1);
      done++;
    }
    assert.equal(done, 4, 'evolving could be checked');
    // The second time, in the arena whose reward gets into the way of nothing. That comes first, and then what every turn begins with from now on.
    done = 0;
    for (let i = 0; i < 60 && done < 4; i++) {
      const s = ring(id, `${id} evolves again ${i}`), paid = clone(s);
      s.arena = 'swamp'; s.players[0].team[0].evolved = 1;
      const next = act(s, { type: 'evolve', m: 0 }), kinds = next.last.steps.map((e) => e.t);
      assert.deepEqual([next.players[0].team[0].evolved, next.last.steps[0], ...kinds.slice(1, 4)], [LAST_FORM, { t: 'evolve', m: 0, id, form: LAST_FORM }, 'reward', 'status', 'every']);
      if (!still(next)) continue;
      paid.players[0].berries -= EVOLVE_COST;
      if (every.some((e) => e.steal) && steps(next, 'clear').length) continue;
      prove(paid, next, [...ARENAS.swamp.reward, ...every], 0, 0, 'every');
      done++;
    }
    assert.equal(done, 4, 'evolving again could be checked');
  });
}

test('every card says something, with its numbers', () => {
  for (const { moves, evolve, every } of Object.values(ROSTER)) {
    assert.ok(everyTurn(every).length <= 36, everyTurn(every)); // on the plate below its picture
    for (const list of [moves[0].does, moves[1].does, evolve, every]) {
      const text = wordsFor(list, { quick: moves[0].name });
      assert.match(text, /^[A-Z+\d]/);
      assert.doesNotMatch(text, /undefined|NaN|\[object/);
      assert.ok(text.length <= 62, `${text} (${text.length})`);
    }
  }
});

/** The hits a full text announces, one number each. */
function announced(text) {
  const many = text.match(/Hits (?:twice|(\d+) times) for (\d+) damage each(?:[^.]*, the first time for (\d+))?/);
  if (many) return Array(Number(many[1] ?? 2)).fill(Number(many[2])).with(0, Number(many[3] ?? many[2]));
  const one = text.match(/Deals (\d+) damage(?:[^.]*: (\d+) now)?/) ?? text.match(/Right now it heals \d+ and deals (\d+)/) ?? text.match(/up to (\d+)\.\nDeals the same damage/);
  return one ? [Number(one[2] ?? one[1])] : [];
}
/**
 * What happened between two states and is not in the text, by name. `who`: { mine, name } of the player who acted, as the reader sees it.
 * A kind of step that this does not know fails, so a new effect cannot slip through.
 */
function gaps(text, before, after, m, who) {
  const p = people(who.mine, who.name), was = before.players[before.turn], foe = before.players[1 - before.turn], missing = [];
  const need = (change, ...parts) => { if (!parts.every((x) => (x instanceof RegExp ? x.test(text) : text.includes(x)))) missing.push(change); };
  const hits = steps(after, 'hit').filter((h) => h.why === 'move' || h.why === 'every');
  if (hits.length && String(announced(text)) !== String(hits.map((h) => h.n))) missing.push('damage');
  if (hits.length && !hits[0].block && foe.shield) need('past the shield', 'straight through a shield');
  const ahead = (n, own) => (n > 1 ? `each of ${own} next ${n} turns` : `${own} next turn`);
  const STATUS = {
    burning: (n) => need('burning', `on fire: ${after.players[1 - before.turn].burn} damage at the start of ${ahead(n, p.their)}`),
    slow: (n) => need('fewer swaps', `${p.Foe} `, `${n > 1 ? `${n} swaps` : '1 swap'} less in ${p.their} next turn${n > 1 ? ', but at least one' : ''}.`),
    haste: (n) => need('more swaps', `1 more swap in ${ahead(n, p.own)}`),
    held: (n) => need('moves frozen', `For ${n > 1 ? `${n} turns` : 'a turn'} ${p.foes} monsters cannot use any moves`),
    again: () => need('another turn', 'another one'),
    double: () => need('double matches', 'every matched gem counts twice', 'charge', 'berries', 'this turn ends'),
    next: (n) => (n ? need('the next attack', `Every hit of ${p.your} next attack deals `, new RegExp(`(deals|already:) ${n}\\b`)) : need('the bonus used up', /includes .*for the next attack/)),
    rage: (n) => need('every attack', `From now on every hit of ${p.your} monsters deals ${n - was.rage} more damage`),
  };
  const STEP = {
    hit: (e) => { if (e.why === 'self') need('own damage', `${p.You} ${p.take} ${e.n} damage`); if (e.why === 'arena') need('damage of the arena', `Deals ${e.n} damage to ${p.foe}.`); },
    heal: (e) => need('healing', /[Hh]eals|health back to/, new RegExp(`\\b(${e.n}|${e.hp})\\b`)),
    max: (e) => need('a higher maximum', `Adds ${e.n} to ${p.your} health and to its maximum`),
    shield: (e) => need('shield', `Gives ${p.you} ${e.n} shield`),
    steal: (e) => need('berries stolen', /^Steals/m, `${p.foes} berries`, new RegExp(`\\b${e.n}\\b`)),
    drain: (e) => need('charge lost', /monsters lose .*charge|Then all of that charge is gone/, new RegExp(`all of that|\\b${sum(e.lost.map((l) => l[2]))}\\b`)),
    clear: (e) => {
      if (e.by === 'match') return need('matches that follow', /matches, they count for|so do the matches that follow/);
      const taken = sum(e.groups.map((g) => g[1].length)), side = Math.sqrt(taken);
      need('gems taken', /^Takes .* off the board/m, e.by === 'area' ? `${side}×${side} square` : new RegExp(`\\b${taken}\\b`));
      if (e.gain.length) need('charge from the gems taken', `They charge ${p.your} monsters`);
      if (e.berries) need('berries from the gems taken', 'bring berries');
    },
    paint: (e) => need('gems turned', RegExp(`^Turns ${e.cells.length} random gems? into`, 'm'), e.gem === '*' ? /match(es)? with any colour/ : `into ${GEM_NAMES[e.gem]} gems`),
    ice: (e) => need('gems frozen', `Freezes ${e.cells.length} random gems until ${p.foes} next turn is over`, 'Nobody can swap a frozen gem'),
    status: (e) => STATUS[e.key](e.n),
    swaps: (e, i) => { if (after.last.steps[i - 1]?.t !== 'clear') need('swaps', new RegExp(`\\b${e.n} more swaps? this turn`)); },
    fill: () => need('charge topped up', 'Tops up this monster\'s charge until it can pay for either of its moves'),
    charge: (e) => need('charge for both', `Each of ${p.your} monsters gets ${sum(e.gain.filter((g) => g[0] === 0).map((g) => g[2]))} charge`),
    echo: (e) => need('which move is repeated', ROSTER[e.id].moves[e.k].name),
    fire() {}, evolve() {}, redeem() {}, every() {},
    reward: (_, i) => { if (after.last.steps[i - 1].t === 'evolve') need('the reward of the arena', `Plus the reward of the arena: ${phraseFor(ARENAS[before.arena].reward)}.`); },
  };
  after.last.steps.forEach((e, i) => { assert.ok(STEP[e.t], `the test does not know "${e.t}"`); STEP[e.t](e, i); });
  const [mon, mon2] = [was, after.players[before.turn]].map((x) => x.team[m]);
  for (const k of [0, 1]) if (JSON.stringify(effectsOf(mon, k)) !== JSON.stringify(effectsOf(mon2, k))) need('a move that has changed for good', /From now on .* hits|Every use makes it/);
  return [...new Set(missing)];
}
const READERS = [{ seat: 0, mine: true }, { seat: 0, mine: false, name: 'Ben' }];

test('the full text names everything that happens, for every move, every evolution and every reward', () => {
  const seen = new Set();
  for (const [id, how] of [...IDS.flatMap((id) => [[id, 0], [id, 1], [id, 'evolve'], [id, 'last']]), ...ARENA_IDS.map((arena) => ['snipkin', arena])]) for (const strong of [false, true]) {
    let done = 0;
    for (let i = 0; i < 60 && done < 3; i++) {
      const s = ring(id, `full ${id} ${how} ${i}`), me = s.players[0], action = typeof how === 'number' ? { type: 'fire', m: 0, k: how } : { type: 'evolve', m: 0 };
      if (typeof how === 'number') fill(s, 0, 0);
      if (how in ARENAS) { me.team[0].evolved = LAST_FORM; s.arena = how; }
      if (how === 'last') { me.team[0].evolved = 1; s.arena = 'swamp'; }
      if (strong) { Object.assign(me, { next: 7, rage: 3 }); Object.assign(s.players[1], { hp: 900, max: 900, burning: 2, burn: 5 }); s.turns = RED_MOON; s.fresh = 1; }
      if (how === 'last') { me.next = 0; s.players[1].burning = 0; } // that card is about every turn from now on, so it does not add what is there right now
      const next = act(s, action);
      if (!still(next)) continue;
      done++;
      for (const who of READERS) {
        const { lines, title } = how === 'evolve' ? evolveCard(me.team[0], s, who) : how === 'last' ? lastCard(me.team[0], s, who) : how in ARENAS ? redeemCard(how, s, who) : moveCard(me.team[0], how, s, who), text = lines.join('\n');
        assert.doesNotMatch(text, /undefined|NaN|\[object|false|null/);
        assert.ok(lines.every((line, i) => (how === 'last' && !i ? /^Now, and at the start of each of [^\n]* turns:$/ : /^[A-Z][^\n]*\.$/).test(line) && line.length <= 112), text);
        assert.deepEqual(gaps(text, s, next, 0, who).filter((x) => how !== 'last' || x !== 'fewer swaps'), [], `${title}, ${who.mine ? 'mine' : 'theirs'}${strong ? ', with every bonus' : ''}:\n${text}`);
      }
      next.last.steps.forEach((e) => seen.add(e.t === 'status' ? e.key : e.t));
    }
    assert.ok(done, `${ROSTER[id].names[0]} ${how} could be checked`);
  }
  assert.deepEqual(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'clear', 'paint', 'ice', 'swaps', 'fill', 'echo', 'redeem', 'reward', 'every', 'charge', 'burning', 'slow', 'haste', 'held', 'again', 'double', 'next', 'rage'].filter((x) => !seen.has(x)), [], 'all of these came up');
});

test('a text that keeps quiet about something is caught', () => {
  const s = fill(ring('voidling', 'quiet card'), 0, 0), [who] = READERS;
  const horizon = act(s, { type: 'fire', m: 0, k: 1 }), { lines } = moveCard(s.players[0].team[0], 1, s, who);
  assert.deepEqual(gaps('Deals 6 damage, plus 2 for every charge the enemy\'s monsters hold: 30 now.', s, horizon, 0, who).includes('charge lost'), true);
  assert.ok(gaps('6 damage, +2 per enemy charge', s, horizon, 0, who).includes('charge lost'), 'what the card of Event Horizon used to say');
  assert.deepEqual(gaps(lines.filter((x) => !x.includes('gone')).join('\n'), s, horizon, 0, who), ['charge lost']);
  const gulp = act(s, { type: 'fire', m: 0, k: 0 }), text = moveCard(s.players[0].team[0], 0, s, who).lines;
  assert.deepEqual(gaps(text.slice(1).join('\n'), s, gulp, 0, who), ['damage']);
  assert.equal(gaps(text.filter((x) => !x.startsWith('They charge')).join('\n'), s, gulp, 0, who)[0], 'charge from the gems taken');
});

test('while choosing the full text is there too, without numbers of a battle', () => {
  for (const id of IDS) for (const card of [moveCard({ id }, 0, null, { mine: true }), moveCard({ id }, 1, null, { mine: true }), evolveCard({ id }, null, { mine: true }), lastCard({ id }, null, { mine: true, arena: 'lava' })]) {
    assert.ok(card.title && card.lines.length && Object.keys(card.cost).length);
    assert.doesNotMatch(card.lines.join(' '), /undefined|NaN|\bnow\b(?! on)/);
  }
});

test('the cards of a monster say at any time what both evolutions bring or brought, what it does every turn, and what berries bring at last', () => {
  const figures = (text) => (text.match(/\d+/g) ?? []).map(Number);
  for (const id of IDS) for (const who of READERS) {
    const { moves: [quick], names: [, name, last], evolve, every } = ROSTER[id], s = arena([id, other(id)[0]], other(id, 3).slice(1), { arena: 'lava' }), mon = s.players[0].team[0], p = people(who.mine, who.name), price = [{ B: EVOLVE_COST }, 1];
    const [first, second, ...none] = growCards(mon, s, who);
    assert.deepEqual([first.title, first.cost, first.swap, second.title, second.cost, second.swap, none], [name, ...price, last, ...price, []]);
    assert.deepEqual([second.lines[0], second.lines.at(-1)], [`Now, and at the start of each of ${p.your} turns:`, `Plus the reward of the arena: ${phraseFor(ARENAS.lava.reward)}.`]);
    mon.evolved = 1;
    const [did, will, ...more] = growCards(mon, s, who), text = did.lines.join(' ');
    assert.deepEqual([did.title, did.cost, did.swap, will, more], [name, undefined, undefined, lastCard(mon, s, who), []], 'what is done has no price any more');
    assert.deepEqual(second.lines, will.lines.filter((x) => !EXPLAINS.test(x) || !first.lines.includes(x)), 'what is to come is the same as before, but nothing is explained twice');
    mon.evolved = LAST_FORM;
    const [past, now, gets, ...end] = growCards(mon, s, who);
    assert.deepEqual([past, now, end], [did, { title: last, lines: [`At the start of each of ${p.your} turns:`, ...will.lines.slice(1, -1)] }, []]);
    assert.ok(every.flatMap((e) => Object.values(e)).filter((n) => Number.isInteger(n) && n > 1).every((n) => figures(now.lines.join(' ')).includes(n)), now.lines.join(' '));
    assert.deepEqual([gets.title, gets.cost, gets.swap, gets.lines], [ARENAS.lava.name, { B: EVOLVE_COST }, 1, [`Sets ${p.foe} on fire: ${ARENAS.lava.reward[0].burn} damage at the start of each of ${p.their} next ${ARENAS.lava.reward[0].turns} turns.`]]);
    // Said as something that has happened, and what lasts as something that has been so since.
    assert.ok(did.lines.length && did.lines.every((x) => /^(Evolving|Since (evolving,|then)) .*\.$/.test(x) && x.length <= 112), text);
    assert.doesNotMatch(text, /\bnow\b|this turn|next|will|until this|undefined|NaN|\[object/i);
    const lasting = evolve.filter((e) => e.rage || e.repeat).length;
    assert.deepEqual([did.lines.filter((x) => x.startsWith('Since')).length, did.lines.some((x) => x.startsWith('Evolving'))], [lasting, evolve.length > lasting], text);
    if (evolve.some((e) => e.repeat)) assert.ok(text.includes(quick.name));
    // Every number in it is one of the roster, so none of them can be out of date, and none is missing.
    const known = evolve.flatMap((e) => Object.values(e)).filter(Number.isInteger);
    assert.deepEqual(figures(text).filter((n) => !known.includes(n)), [], text);
    assert.ok(known.every((n) => figures(text).includes(n) || (n === 2 && /twice/.test(text)) || n === 1), text);
    // Whatever happens afterwards, it says the same.
    const later = clone(s);
    Object.assign(later.players[0], { hp: 7, rage: 9, next: 4, past: [1, 2] }); Object.assign(later.players[1], { berries: 6 }); fill(later, 1, 0); later.turns = RED_MOON;
    assert.deepEqual(growCards(later.players[0].team[0], later, who), [did, now, gets]);
  }
});

racing('the card of the arena names its race, what counts, the prize, its reward and both ways to it, and what is allowed only there', () => {
  for (const id of ARENA_IDS) {
    const { name, race, reward, home, health, keeps, free } = ARENAS[id], { title, lines, signs } = arenaCard(id);
    assert.equal(title, name);
    assert.deepEqual(lines, [
      `${goalOf(race)}. ${RACES[race.by].counts}.`,
      `Prize: ${phraseFor(race.prize)}. Both start again next turn.`,
      `Reward: ${phraseFor(reward)}. For a match of ${REWARD_FROM} or more, a second evolution, and then for ${EVOLVE_COST} berries${free ? '' : ' and a swap'}.`,
      ...(home ? [`${{ F: 'Fire', W: 'Water', L: 'Leaf', E: 'Electric', C: 'Cosmic' }[home]} gems count double here.`] : []), ...(health ? [`Everybody has ${health} more health here.`] : []),
      ...(keeps ? [`Monsters keep charge for up to ${keeps} big moves here.`] : []), ...(free ? ['Evolving and the reward take no swap here.'] : []),
    ]);
    assert.equal(signs.length, lines.length);
    assert.ok(signs.every((x) => Object.hasOwn(SIGNS, x) || GEMS.includes(x) || x === '*') && signs.includes(home ?? signs[0]), 'a picture beside every line, and that of the gem beside the one about it');
    assert.deepEqual(signs.slice(0, 3), [RACES[race.by].sign, signsOf(race.prize)[0][0], signsOf(reward)[0][0]], 'the first two are those of the bar');
    assert.ok(lines.every((x) => x.length <= 112) && !/undefined|NaN|\bnow\b/.test(lines.join()), lines.join('\n'));
  }
});

test('where evolving takes no swap, none has to be left for it, and the turn waits for whoever can still evolve', (t) => {
  const was = ARENA_IDS.map((id) => ARENAS[id].free);
  t.after(() => ARENA_IDS.forEach((id, i) => { if (was[i]) ARENAS[id].free = true; else delete ARENAS[id].free; }));
  const cells = decode(QUIET), good = matching(cells).map(String), [a, b] = swaps(cells).find((x) => !good.includes(String(x))), who = { seat: 0, mine: true, name: 'Ben' };
  for (const free of [false, true]) for (const at of ARENA_IDS) {
    ARENAS[at].free = free;
    const start = arena(['snipkin', 'cinderpaw'], ['coilbit', 'nebkit'], { arena: at, swaps: 1, me: { berries: 2 * EVOLVE_COST } }), [mon] = start.players[0].team;
    // Its price is on the card, in the battle and before it.
    assert.deepEqual([evolveCard, lastCard].flatMap((card) => [card(mon, start, who), card({ id: mon.id }, null, { mine: true, arena: at })]).concat(redeemCard(at, start, who)).map((x) => [x.cost, x.swap]), Array(5).fill([{ B: EVOLVE_COST }, free ? 0 : 1]));
    let s = act(start, { type: 'swap', a, b });
    assert.deepEqual([s.turn, steps(s, 'clear').length], [free ? 0 : 1, 0], `${at}: no swap and no move is left`);
    if (!free) continue;
    for (const m of [0, 1]) {
      assert.deepEqual([s.turn, s.swaps, canGrow(s, m), legal(s).some((x) => x.type === 'evolve' && x.m === m)], [0, 0, 'evolve', true]);
      s = act(s, { type: 'evolve', m });
      assert.deepEqual([s.players[0].team[m].evolved, s.players[0].berries], [1, (1 - m) * EVOLVE_COST]);
    }
    assert.equal(s.turn, 1, 'now nothing is left to do, and it passes by itself');
  }
});

// ---------------------------------------------------------------- effects that reach into later turns

test('a bonus counts for every hit: the one for the next attack once, lasting strength always', () => {
  const s = fill(fill(arena(['kilnling', 'sporling'], ['coilbit', 'nebkit']), 0, 0), 0, 1), { next: plus } = ROSTER.kilnling.moves[0].does[0], hit = ROSTER.sporling.moves[1].does[0];
  const stoked = act(s, { type: 'fire', m: 0, k: 0 });
  assert.equal(stoked.players[0].next, plus);
  const struck = act(stoked, { type: 'fire', m: 1, k: 1 });
  assert.deepEqual(steps(struck, 'hit').map((h) => h.n), Array(hit.times).fill(hit.hit + plus));
  assert.equal(struck.players[0].next, 0);
  let angry = clone(s); angry.players[0].rage = 3;
  for (let i = 0; i < 2; i++) {
    angry = act({ ...angry, players: [{ ...angry.players[0], team: s.players[0].team }, angry.players[1]] }, { type: 'fire', m: 1, k: 1 });
    assert.deepEqual(steps(angry, 'hit').map((h) => h.n), Array(hit.times).fill(hit.hit + 3));
  }
});

test('a move that hits and gives a bonus uses up what was waiting and leaves its own', () => {
  const [{ hit }, { next: plus }] = ROSTER.cinderpaw.moves[0].does, s = fill(arena(['cinderpaw', 'kilnling'], ['coilbit', 'nebkit'], { me: { next: 5 } }), 0, 0), [who] = READERS;
  const after = act(s, { type: 'fire', m: 0, k: 0 });
  assert.equal(steps(after, 'hit')[0].n, hit + 5);
  assert.equal(after.players[0].next, plus);
  const text = moveCard(s.players[0].team[0], 0, s, who).lines.join(' '), stoke = moveCard(s.players[0].team[1], 0, s, who).lines.join(' ');
  assert.match(text, new RegExp(`Deals ${hit + 5} damage.* deals ${plus} more damage`));
  assert.doesNotMatch(text, /already/, 'nothing is left of the old one');
  assert.match(stoke, new RegExp(`already: ${ROSTER.kilnling.moves[0].does[0].next + 5}\\.`), 'without a hit both wait together');
});

test('a move takes one row or two, any of them', () => {
  const e = ROSTER.twigator.moves[1].does.find((x) => x.clear === 'rows'), was = e.n;
  try {
    for (e.n of [1, 2]) {
      const seen = new Set();
      for (let i = 0; i < 80; i++) {
        const [{ groups }] = steps(act(fill(arena(['twigator', 'finlet'], ['coilbit', 'nebkit'], { seed: `rows ${i}` }), 0, 0), { type: 'fire', m: 0, k: 1 }), 'clear'), cells = groups.flatMap(([, at]) => at).sort((a, b) => a - b);
        assert.deepEqual(cells, Array.from({ length: e.n * W }, (_, j) => cells[0] + j));
        assert.equal(cells[0] % W, 0);
        seen.add(cells[0] / W);
      }
      assert.equal(seen.size, H + 1 - e.n);
      assert.match(moveCard({ id: 'twigator' }, 1, null, { mine: true }).lines.join(' '), new RegExp(`${e.n === 1 ? 'a random row' : '2 rows'} .*: ${e.n * W} gems`));
    }
  } finally { e.n = was; }
});

test('burning hurts at the start of the next turns and then stops', () => {
  const s = fill(arena(['embercrow', 'finlet'], ['coilbit', 'nebkit']), 0, 0), { burn, turns } = ROSTER.embercrow.moves[1].does[1];
  let now = act(s, { type: 'fire', m: 0, k: 1 });
  const lost = [];
  for (let i = 0; i < turns + 2; i++) {
    if (now.turn === 1) now = act(now, { type: 'end' });
    const before = now.players[1].hp;
    now = act(now, { type: 'end' });
    lost.push(before - now.players[1].hp);
  }
  assert.deepEqual(lost, [...Array(turns).fill(burn), 0, 0]);
});

test('fewer swaps once, but at least one, and one more for a few turns', () => {
  const { slow } = ROSTER.inkpip.moves[1].does[1], { haste } = ROSTER.voltray.moves[1].does[1];
  for (const often of [1, 2, 3]) {
    let s = fill(arena(['inkpip', 'finlet'], ['coilbit', 'nebkit']), 0, 0, 3);
    for (let i = 0; i < often; i++) s = act(s, { type: 'fire', m: 0, k: 1 });
    s = act(s, { type: 'end' });
    assert.deepEqual([s.turn, s.swaps], [1, Math.max(1, SWAPS - often * slow)]);
    assert.equal(act(act(s, { type: 'end' }), { type: 'end' }).swaps, SWAPS, 'only once');
  }
  let fast = act(fill(arena(['voltray', 'finlet'], ['coilbit', 'nebkit']), 0, 0), { type: 'fire', m: 0, k: 1 });
  const swapsOfMine = [];
  for (let i = 0; i < haste + 2; i++) { fast = act(act(fast, { type: 'end' }), { type: 'end' }); swapsOfMine.push(fast.swaps); }
  assert.deepEqual(swapsOfMine, [...Array(haste).fill(SWAPS + 1), SWAPS, SWAPS]);
});

test('ice lasts for the enemy turn, frozen moves for as long as the card says', () => {
  const s = fill(arena(['narlet', 'finlet'], ['coilbit', 'nebkit']), 0, 0), iced = act(s, { type: 'fire', m: 0, k: 0 });
  const n = (x) => x.board.replace(/[^a-z]/g, '').length;
  assert.equal(n(iced), ROSTER.narlet.moves[0].does[1].freeze);
  const theirs = act(iced, { type: 'end' });
  assert.equal(n(theirs), n(iced));
  assert.equal(n(act(theirs, { type: 'end' })), 0);

  const e = arena(['narlet', 'finlet'], ['coilbit', 'nebkit'], { me: { berries: 4 } });
  fill(e, 1, 0);
  let held = act(e, { type: 'evolve', m: 0 });
  for (let i = 0; i < Math.min(3, ROSTER.narlet.evolve.find((x) => x.hold).hold); i++) {
    held = act(held, { type: 'end' });
    assert.equal(held.turn, 1);
    assert.equal(canFire(held, 0, 0), false, `turn ${i + 1}`);
    held = act(held, { type: 'end' });
  }
  held = act(held, { type: 'end' });
  assert.equal(canFire(held, 0, 0), true);
});

test('ice melts before it leaves nothing to match', () => {
  let thawed = 0;
  for (let i = 0; i < 200; i++) {
    const s = fill(arena(['narlet', 'finlet'], ['coilbit', 'nebkit'], { seed: `ice ${i}` }), 0, 0);
    s.board = [...QUIET].map((c, j) => (j < 14 ? c : c.toLowerCase())).join(''); // two rows are free, before six more gems freeze
    s.iceFor = 1;
    const next = act(s, { type: 'fire', m: 0, k: 0 });
    thawed += steps(next, 'thaw').length;
    assert.equal(steps(next, 'renew').length, 0);
    assert.equal(isDead(decode(next.board)), false);
    assert.equal(isDead(decode(act(next, { type: 'end' }).board)), false);
  }
  assert.ok(thawed > 10 && thawed < 190, `${thawed} of 200`);
});

test('another turn comes once: it cannot be paid for twice, and an extra turn brings no further one', () => {
  const OVERTIME = { type: 'fire', m: 0, k: 1 }, [who] = READERS, said = (s) => moveCard(s.players[0].team[0], 1, s, who).lines;
  const s = fill(arena(['tockling', 'nebkit'], ['coilbit', 'finlet'], { me: { berries: EVOLVE_COST } }), 0, 0, 3), paid = act(s, OVERTIME);
  assert.deepEqual([paid.players[0].again, said(s).length], [1, 1]);
  assert.deepEqual([canFire(paid, 0, 1), act(paid, OVERTIME)], [false, paid]);
  assert.match(said(paid).at(-1), /^You have one already, so it cannot be used\.$/);
  // Evolving is possible all the same, but it brings no turn on top of that, and its card says so before.
  const brings = (x) => evolveCard(x.players[0].team[1], x, who).lines, grow = (x) => act(x, { type: 'evolve', m: 1 }), extra = act(paid, { type: 'end' });
  assert.deepEqual([extra.turn, extra.swaps, extra.overtime, extra.players[0].again], [0, SWAPS, 1, 0]);
  assert.deepEqual([brings(s).length, brings(paid).at(-1), brings(extra).at(-1)], [1, 'You have one already, so that brings none.', 'This is an extra turn already, so that brings none.']);
  for (const x of [paid, extra]) assert.deepEqual([grow(x).players[0].team[1].evolved, grow(x).players[0].again, steps(grow(x), 'status')], [1, x.players[0].again, []]);
  const full = fill(clone(extra), 0, 0);
  assert.deepEqual([canFire(full, 0, 1), act(full, OVERTIME)], [false, full]);
  assert.match(said(full).at(-1), /^This is an extra turn already, so it cannot be used\.$/);
  // After a turn of the enemy it is possible again.
  const theirs = act(extra, { type: 'end' }), mine = act(theirs, { type: 'end' });
  assert.deepEqual([theirs.turn, theirs.overtime, mine.turn, canFire(fill(clone(mine), 0, 0), 0, 1), canFire(fill(clone(theirs), 0, 0), 0, 1)], [1, 0, 0, true, false]);
  assert.equal(said(theirs).length, 1, 'and the card does not speak of a turn that is not mine');
});

test('turning back works on the damage of the last turn only', () => {
  const s = arena(['tockling', 'finlet'], ['cinderpaw', 'nebkit']);
  s.players[0].team[0].charge.C = 9;
  assert.equal(canFire(s, 0, 0), false, 'nothing happened yet');
  fill(s, 1, 0);
  const hit = act(act(s, { type: 'end' }), { type: 'fire', m: 0, k: 0 }), mine = act(hit, { type: 'end' }), n = Math.min(ROSTER.tockling.moves[0].does[0].payback, ROSTER.cinderpaw.moves[0].does[0].hit + FIRST_STRIKE);
  assert.equal(mine.turn, 0);
  const back = act(mine, { type: 'fire', m: 0, k: 0 });
  assert.equal(back.players[0].hp, mine.players[0].hp + n);
  assert.equal(back.players[1].hp, mine.players[1].hp - n - FIRST_STRIKE, 'and that is an attack as well');
  const later = act(act(mine, { type: 'end' }), { type: 'end' });
  assert.equal(canFire(later, 0, 0), false);
});

test('what has been paid back is gone: a second time there is only what is left', () => {
  const { payback } = ROSTER.tockling.moves[0].does[0];
  let s = fill(arena(['tockling', 'finlet'], ['cinderpaw', 'nebkit'], { me: { hp: 50, hurt: payback + 6 } }), 0, 0, 2);
  const dealt = [];
  while (canFire(s, 0, 0)) { s = act(s, { type: 'fire', m: 0, k: 0 }); dealt.push(steps(s, 'hit')[0].n); }
  assert.deepEqual(dealt, [payback, 6]);
  assert.equal(s.players[0].hp, 50 + payback + 6);
  assert.ok(s.players[0].team[0].charge.C >= ROSTER.tockling.moves[0].cost.C, 'and not for want of charge');
});

test('a move that grows with use, and one that repeats the last attack', () => {
  let s = arena(['beatkin', 'finlet'], ['cinderpaw', 'nebkit']);
  const { hit, grow } = ROSTER.beatkin.moves[0].does[0], dealt = [];
  for (let i = 0; i < 3; i++) { s = act(fill(clone(s), 0, 0), { type: 'fire', m: 0, k: 0 }); dealt.push(steps(s, 'hit')[0].n); }
  assert.deepEqual(dealt, [hit, hit + grow, hit + 2 * grow]);
  s = fill(clone(s), 0, 0);
  const echo = act(s, { type: 'fire', m: 0, k: 1 });
  assert.equal(steps(echo, 'hit')[0].n, hit + 2 * grow, 'as strong as it was');
  assert.deepEqual(echo.lastMove, s.lastMove, 'an echo is not a move of its own');
  const nothing = fill(arena(['beatkin', 'finlet'], ['cinderpaw', 'nebkit']), 0, 0);
  assert.equal(canFire(nothing, 0, 1), false, 'there is nothing to repeat yet');
});

test('Gulp and Encore work as often as they are paid, one after the other in one turn', () => {
  let s = fill(fill(arena(['voidling', 'beatkin'], ['coilbit', 'nebkit']), 0, 0), 0, 1, 4), last = null;
  const side = ROSTER.voidling.moves[0].does.find((e) => e.clear).n, times = (m, k, n) => Array.from({ length: n }, () => [m, k]);
  assert.equal(canFire(s, 1, 1), false, 'no attack yet that Encore could repeat');
  for (const [m, k] of [...times(0, 0, 2), ...times(1, 1, 1), ...times(1, 0, 1), ...times(1, 1, 2), ...times(0, 0, 1), ...times(1, 1, 1)]) {
    const before = clone(s), mon = before.players[0].team[m], { cost } = ROSTER[mon.id].moves[k], again = m === 1 && k === 1;
    for (const [g, n] of Object.entries(cost)) mon.charge[g] = Math.max(mon.charge[g], n);
    s = act(before, { type: 'fire', m, k });
    assert.notEqual(s, before);
    assert.equal(s.turn, 0);
    if (!again) last = mon.id;
    assert.deepEqual(steps(s, 'echo').map((e) => [e.id, e.k]), again ? [[last, 0]] : [], 'both of them are attacks');
    assert.deepEqual(steps(s, 'clear').filter((e) => e.by === 'area').map((e) => sum(e.groups.map((x) => x[1].length))), last === 'voidling' ? [side ** 2] : [], 'Encore takes gems, too, if that is what it repeats');
    for (const [g, n] of Object.entries(s.players[0].team[m].charge)) {
      const came = steps(s, 'clear').flatMap((e) => e.gain).reduce((all, [of, c, k2]) => all + (of === m && c === g ? k2 : 0), 0);
      assert.equal(n, mon.charge[g] - (cost[g] ?? 0) + came);
    }
  }
});

test('Encore repeats attacks only: what does no damage could go on for ever', () => {
  for (const id of IDS.filter((x) => x !== 'beatkin')) for (const k of [0, 1]) {
    const s = fill(fill(arena([id, 'beatkin'], other(id, 2)), 0, 0), 0, 1), attack = ROSTER[id].moves[k].does.some((e) => e.hit);
    const next = act(s, { type: 'fire', m: 0, k });
    assert.deepEqual(next.lastMove && [next.lastMove.id, next.lastMove.k], attack ? [id, k] : null, ROSTER[id].moves[k].name);
    if (!isOver(next)) assert.equal(canFire(next, 1, 1), attack);
  }
});

test('what picks the best gems of the board costs more than it brings, or one turn could go on for minutes', () => {
  for (const id of IDS) for (const { name, cost, does } of ROSTER[id].moves) for (const e of does) if (e.clear === 'area') assert.ok(sum(Object.values(cost)) > 1.4 * e.n ** 2, name);
});

/** Bots that never save anything: whatever is ready goes off at once. One of them does not care what, the other begins with what brings gems and turns. */
const HASTY = [() => 0, ({ does }) => (does.some((e) => e.clear || e.again) ? 0 : does[0].echo ? 1 : 2)];
/** The two monsters that can go on the longest: Gulp brings gems for the next Gulp, and Overtime another turn. Everything that an arena gives makes their turns longer. */
racing('no turn goes on for ever and nobody keeps the turn, whatever the arena gives and whoever plays with whom', () => {
  const rng = createRng('long turns');
  for (const at of ARENA_IDS) {
    const goes = [];
    for (const [i, focus] of ['voidling', 'tockling'].entries()) for (const [j, mate] of IDS.filter((id) => id !== focus).entries()) {
      const [a, b] = rng.shuffle(IDS.filter((id) => id !== focus && id !== mate)), rank = HASTY[(i + j) % 2]; // each bot gets the two of them together once
      let s = { ...setup({ seed: `long turn ${focus} ${mate}`, options: { health: 'short', arena: at }, startingSeat: 1 }), offer: [a, focus, mate, b] }, moves = 0, turns = 1;
      for (const id of s.offer) s = reduce(s, { type: 'pick', id }, { seat: s.turn, now: 0 });
      if (j % 2) for (const p of s.players) for (const mon of p.team) mon.evolved = LAST_FORM; // the longest turns there can be, from the first one on
      while (!isOver(s)) {
        const mine = s.players[s.turn].team, ready = [0, 1].flatMap((m) => [0, 1].filter((k) => canFire(s, m, k)).map((k) => ({ type: 'fire', m, k, first: rank(ROSTER[mine[m].id].moves[k]) + rng.next() / 2 })));
        const action = ready.sort((x, y) => x.first - y.first)[0] ?? decide(s, () => 'quick', () => rng.next()), next = reduce(s, action, { seat: s.turn, now: 0 });
        assert.notEqual(next, s);
        if (action.type === 'fire') moves++;
        if (next.turn !== s.turn || isOver(next)) { goes.push([moves, `${focus} and ${mate}`]); moves = 0; turns = 1; } else if (next.turns !== s.turns) turns++; // an extra turn is still the same go
        assert.ok(moves < 200 && turns < 3, `${at}: ${focus} and ${mate} do not come to an end`);
        s = next;
      }
    }
    goes.sort((x, y) => y[0] - x[0]);
    const [n] = goes[Math.floor(goes.length / 100)];
    assert.ok(goes[0][0] > 1 && n <= 40, `${at}: one go in a hundred has ${n} moves or more, the longest ${goes.slice(0, 3).map((g) => `${g[0]} (${g[1]})`).join(', ')}`);
  }
});

racing('a colour that is at home in the arena counts double in every match, with doubled matches three times, and never when a move collects it', () => {
  const doubles = IDS.find((id) => ROSTER[id].evolve.some((e) => e.double)), who = { seat: 0, mine: true };
  assert.ok(ARENA_IDS.some((id) => ARENAS[id].home) && ARENA_IDS.some((id) => !ARENAS[id].home), 'both can be found');
  for (const at of ARENA_IDS) {
    const { home } = ARENAS[at], times = (g, double) => 1 + double + (g === home ? 1 : 0);
    assert.ok(home === undefined || COLOURS.includes(home), 'berries and rainbow gems are nowhere at home');
    const counted = (s, double) => {
      for (const e of steps(s, 'clear')) {
        const all = (g) => sum(e.groups.filter(([gem]) => gem === g || gem === '*').map(([gem, cells]) => cells.length * (e.by === 'match' ? times(gem, double) : 1)));
        for (const g of COLOURS) assert.equal(sum(e.gain.filter((x) => x[0] === 1 && x[1] === g).map((x) => x[2])), all(g), `${at}: ${g} by ${e.by}`);
        assert.equal(e.berries, all('B'));
      }
      return steps(s, 'clear');
    };
    for (const double of [0, 1]) {
      const team = (id, change) => arena([id, 'prismite'], ['coilbit', 'nebkit'], { arena: at, me: { double }, ...change }); // the second one takes every colour
      for (const g of GEMS) for (const second of [g, '*']) {
        const board = [...QUIET.replace(RegExp(`[F${g}]`, 'g'), (c) => (c === 'F' ? g : 'F'))].with(1, second).join('');
        const [first] = counted(act(team('finlet', { board }), { type: 'swap', a: 0, b: 7 }), double);
        assert.deepEqual([first.groups[0][0], g === 'B' ? first.berries : first.gain.find((x) => x[0] === 1)[2]], [g, 3 * times(g, double)], 'with a rainbow gem in it as well');
      }
      for (const [id, k] of [['voidling', 0], ['cinderpaw', 1]]) {
        let followed = 0;
        for (let i = 0; i < 60 && followed < 3; i++) { const [took, ...after] = counted(act(fill(team(id, { seed: `home ${i}` }), 0, 0), { type: 'fire', m: 0, k }), double); assert.notEqual(took.by, 'match'); followed += after.length; }
        assert.ok(followed > 0, 'matches that follow were among them');
      }
    }
    // The card of whoever doubles matches knows it, before, while and after it does.
    const s = arena([doubles, 'finlet'], ['coilbit', 'nebkit'], { arena: at }), mon = s.players[0].team[0], name = GEM_NAMES[home];
    for (const { lines } of [evolveCard(mon, s, who), evolveCard(mon, null, { mine: true, arena: at }), signCard('double', 1, { mine: true, home })]) assert.equal(/(\w+) gems count three times here\./.exec(lines.join(' '))?.[1].toLowerCase(), name, lines.join(' '));
    assert.equal(/\((\w+) gems three times\)/.exec(evolveCard({ ...mon, evolved: 1 }, s, who).lines[0])?.[1], name);
    // The mark is for monsters of that colour. One that takes every colour has none of its own.
    for (const id of IDS) assert.equal(isAtHome(id, at), !!home && ROSTER[id].gems.length < COLOURS.length && ROSTER[id].gems.includes(home), `${id} in ${at}`);
    if (home) assert.deepEqual(homeCard(at), { title: ARENAS[at].name, signs: [home], lines: arenaCard(at).lines.filter((x) => x.includes('count double')) });
  }
});

racing('in some arenas both have more health, whoever starts', () => {
  assert.ok(ARENA_IDS.some((id) => ARENAS[id].health) && ARENA_IDS.some((id) => !ARENAS[id].health), 'both can be found');
  for (const at of ARENA_IDS) for (const first of [0, 1]) for (const [health, n] of Object.entries(HEALTH)) {
    const { health: more = 0 } = ARENAS[at];
    assert.ok(Number.isInteger(more) && more >= 0);
    let s = setup({ seed: 'health', options: { arena: at, health }, startingSeat: first });
    while (s.phase === 'pick') s = act(s, legal(s)[0]);
    assert.deepEqual(s.players.map((p) => [p.hp, p.max]), [0, 1].map((seat) => Array(2).fill(n + more + (seat === first ? HEAD_START : 0))), `${at}, ${health}`);
  }
});

test('double counts every matched gem of this turn twice, but not what a move collects', () => {
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { me: { double: 1 } }), next = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(steps(next, 'clear')[0].gain[0][2], 6);
  assert.equal(act(next, { type: 'end' }).players[0].double, 0);
  for (const [k, id] of [[0, 'voidling'], [1, 'cinderpaw']]) {
    const [took, ...after] = steps(act(fill(arena([id, 'prismite'], ['coilbit', 'nebkit'], { me: { double: 1 } }), 0, 0), { type: 'fire', m: 0, k }), 'clear'), size = (e, g) => sum(e.groups.filter(([gem]) => gem === g).map(([, cells]) => cells.length));
    assert.notEqual(took.by, 'match');
    assert.deepEqual([took.berries, took.gain.filter(([m]) => m === 1).every(([, g, n]) => n === size(took, g))], [size(took, 'B'), true], 'once');
    for (const e of after) assert.deepEqual([e.by, e.berries], ['match', 2 * size(e, 'B')], 'and the matches that follow twice again');
  }
});

test('a monster in its last form gets the reward of the arena for berries, and in most arenas a swap', () => {
  for (const at of ARENA_IDS) {
    let done = 0;
    for (let i = 0; i < 40 && done < 4; i++) {
      const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: at, seed: `redeem ${i}`, me: { hp: 60, berries: 5, next: 6, rage: 2 }, foe: { shield: 4 }, turns: RED_MOON });
      s.players[0].team[0].evolved = LAST_FORM;
      assert.deepEqual([canGrow(s, 0), canGrow(s, 1)], ['redeem', 'evolve']);
      const next = act(s, { type: 'evolve', m: 0 });
      assert.deepEqual(next.last.steps.slice(0, 2), [{ t: 'redeem', m: 0, id: 'snipkin' }, { t: 'reward' }]);
      if (!still(next)) continue;
      const came = steps(next, 'clear'), paid = clone(s); paid.players[0].berries -= EVOLVE_COST;
      assert.deepEqual([next.players[0].berries, next.swaps], [5 - EVOLVE_COST + came.reduce((n, e) => n + e.berries, 0), SWAPS - swapsToGrow(at) + steps(next, 'swaps').length]);
      assert.equal(next.players[0].next, 6, 'no attack, so the bonus for the next one stays, and neither that nor the red moon changes the number');
      prove(paid, next, ARENAS[at].reward, 0);
      done++;
    }
    assert.equal(done, 4, at);
  }
  for (const at of ARENA_IDS) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: at, me: { berries: EVOLVE_COST, hp: 60 } });
    s.players[0].team[0].evolved = LAST_FORM;
    assert.deepEqual([canGrow(s, 0), canGrow({ ...clone(s), swaps: 0 }, 0)], ['redeem', swapsToGrow(at) ? null : 'redeem'], 'whether it takes a swap');
    s.players[0].berries--;
    assert.deepEqual([canGrow(s, 0), act(s, { type: 'evolve', m: 0 })], [null, s]);
  }
});

test('nobody can pay for a reward that would do nothing, and a match just brings none', () => {
  const { burn } = ARENAS.lava.reward[0];
  for (const [at, works, me, foe] of [['springs', false, { hp: 120, max: 120 }], ['springs', true, { hp: 119, max: 120 }], ['lava', true], ['lava', false, {}, { burning: 9, burn }], ['lava', true, {}, { burning: 9, burn: burn - 1 }], ['castle', true], ['crystals', true], ['aurora', true], ['swamp', true], ['swamp', false, {}, { slow: 1 }], ['swamp', true, {}, { slow: 1, haste: 2 }]]) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: at, me: { ...me, berries: 8 }, foe }), what = `${at} ${JSON.stringify([me, foe])}`;
    s.players[0].team[0].evolved = LAST_FORM;
    assert.deepEqual([canGrow(s, 0), canGrow(s, 1)], [works ? 'redeem' : null, 'evolve'], what);
    assert.equal(legal(s).filter((a) => a.type === 'evolve').length, works ? 2 : 1);
    if (!works) assert.equal(act(s, { type: 'evolve', m: 0 }), s);
    for (const who of READERS) assert.equal(redeemCard(at, s, who).lines.at(-1) === 'Right now it would do nothing, so it cannot be used.', !works, 'and the card says why');
    const [, big] = hunt(row('WFFFFCB'), 0, 7, calm(1), { arena: at, me, foe });
    assert.equal(steps(big, 'reward').length, works ? 1 : 0, what);
  }
});

test('a swap less can be paid for exactly when the enemy would feel it', () => {
  for (const slow of [0, 1, 2, 5]) for (const haste of [0, 1, 3]) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'swamp', me: { berries: 4 }, foe: { slow, haste } }), more = clone(s), swapsOf = (x) => act(x, { type: 'end' }).swaps;
    s.players[0].team[0].evolved = LAST_FORM;
    more.players[1].slow += ARENAS.swamp.reward[0].slow;
    assert.equal(canGrow(s, 0) === 'redeem', swapsOf(more) < swapsOf(s), `${slow} less and ${haste} turns with one more`);
  }
});

test('fire on top of fire: the turns are added, the stronger one counts, and the card says so before', () => {
  const { burn, turns } = ARENAS.lava.reward[0];
  for (const [had, strength, each, n] of [[0, 9, burn, turns], [2, burn + 1, burn + 1, turns + 2], [1, burn - 1, burn, turns + 1], [8, burn, burn, 9]]) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'lava', me: { berries: 4 }, foe: { burning: had, burn: strength } });
    s.players[0].team[0].evolved = LAST_FORM;
    const next = act(s, { type: 'evolve', m: 0 }), theirs = act(next, { type: 'end' });
    assert.deepEqual([next.players[1].burn, next.players[1].burning], [each, n]);
    assert.deepEqual([theirs.players[1].burning, next.players[1].hp - theirs.players[1].hp], [n - 1, each]);
    for (const who of READERS) { const p = people(who.mine, who.name); assert.deepEqual(redeemCard('lava', s, who).lines, [`Sets ${p.foe} on fire: ${each} damage at the start of each of ${p.their} next ${n} turns.`]); }
  }
});

test('the charge of the arena goes to both monsters, where each lacks the most', () => {
  const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'crystals', me: { berries: 4 } }), { full } = ROSTER.snipkin, n = ARENAS.crystals.reward[0].charge;
  fill(s, 0, 0, 7); s.players[0].team[0].evolved = LAST_FORM;
  s.players[0].team[0].charge.L -= n;
  const next = act(s, { type: 'evolve', m: 0 });
  assert.deepEqual(next.players[0].team.map((mon) => mon.charge), [{ W: 7 * full.W, L: 7 * full.L }, { W: n }]);
});

test('damage from the arena: shields take it, and it can end the match', () => {
  const at = (foe) => { const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'castle', me: { berries: 4 }, foe }); s.players[0].team[0].evolved = LAST_FORM; return act(s, { type: 'evolve', m: 0 }); };
  const { blast } = ARENAS.castle.reward[1], blocked = at({ hp: 40, shield: blast + 3 }), end = at({ hp: blast });
  assert.deepEqual([blocked.players[1].hp, blocked.players[1].shield], [40, 3]);
  assert.equal(blocked.lastMove, null, 'nothing that Encore could repeat');
  assert.deepEqual([end.phase, end.winner, end.players[1].hp], ['over', 0, 0]);
  const [, matched] = hunt(row('WFFFFCB'), 0, 7, (x) => steps(x, 'reward').length === 1, { arena: 'castle', foe: { hp: 1 } });
  assert.deepEqual([matched.winner, matched.last.steps.at(-1).t], [0, 'hit'], 'nothing goes on after the end');
});

// ---------------------------------------------------------------- the last form, and what it brings every turn

/** Seat 1 is about to end its turn, and the monsters of seat 0 have these forms. */
const risen = (mine, change = {}, forms = [LAST_FORM, LAST_FORM]) => { const s = arena(mine, change.theirs ?? ['cinderpaw', 'embercrow'], change); forms.forEach((form, m) => { s.players[0].team[m].evolved = form; }); return Object.assign(s, { turn: 1 }); };
const END = { type: 'end' }, given = (id, key) => ROSTER[id].every.reduce((n, e) => n + (e[key] ?? 0), 0);

test('a monster evolves twice, for the same price each time, and after that berries bring the reward of the arena alone', () => {
  for (const at of ARENA_IDS) {
    let s = arena(['kilnling', 'twigator'], ['coilbit', 'nebkit'], { arena: at, swaps: 9, me: { berries: 4 * EVOLVE_COST, hp: 20 }, foe: { haste: 5 } });
    for (const [i, [what, form]] of [['evolve', 1], ['evolve', LAST_FORM], ['redeem', LAST_FORM], ...(at === 'swamp' ? [] : [['redeem', LAST_FORM]])].entries()) { // there the enemy has nothing more to lose
      assert.equal(canGrow(s, 0), what, `${at}, for the ${i + 1}. time`);
      const next = act(s, { type: 'evolve', m: 0 }), came = steps(next, 'clear');
      assert.deepEqual([next.players[0].team.map((mon) => mon.evolved), next.players[0].berries, next.swaps], [[form, 0], s.players[0].berries - EVOLVE_COST + sum(came.map((e) => e.berries)), s.swaps - swapsToGrow(at) + sum(steps(next, 'swaps').map((e) => e.n))]);
      assert.deepEqual([next.last.steps[0].t, steps(next, 'every').length, next.last.steps[1].t === 'reward'], [what, i === 1 ? 1 : 0, i > 0], 'only the second time both come');
      s = next;
    }
  }
});

test('every turn of its own begins with what a last form brings, and no other turn does', () => {
  for (const forms of [[0, 1], [LAST_FORM, 1], [0, LAST_FORM], [LAST_FORM, LAST_FORM]]) {
    const mine = act(risen(['snipkin', 'twigator'], { me: { hp: 50 } }, forms), END), all = ['snipkin', 'twigator'].filter((_, m) => forms[m] === LAST_FORM);
    assert.deepEqual([mine.turn, mine.last.steps[0].t, steps(mine, 'every')], [0, 'turn', all.map((id) => ({ t: 'every', m: id === 'snipkin' ? 0 : 1, id }))]);
    assert.deepEqual([mine.players[0].shield, mine.players[0].hp], [all.includes('snipkin') ? given('snipkin', 'shield') : 0, 50 + (all.includes('twigator') ? given('twigator', 'heal') : 0)]);
    const theirs = act(mine, END), again = act(theirs, END);
    assert.deepEqual([steps(theirs, 'every').length, steps(again, 'every').length], [0, all.length]);
  }
  // An extra turn is a turn as well.
  const s = fill(risen(['tockling', 'snipkin'], { me: { hp: 50 } }), 0, 0), mine = act(s, END), extra = act(act(mine, { type: 'fire', m: 0, k: 1 }), END);
  assert.deepEqual([extra.turn, extra.overtime, extra.players[0].shield], [0, 1, 2 * given('snipkin', 'shield')]);
});

test('both monsters bring theirs before any gems match, and only then all matches come', () => {
  let matched = 0;
  for (let i = 0; i < 60; i++) {
    const next = act(risen(['finlet', 'sporling'], { seed: `both ${i}` }), END), kinds = next.last.steps.map((e) => e.t);
    assert.deepEqual(kinds.slice(0, 5), ['turn', 'every', 'paint', 'every', 'paint']);
    assert.ok(steps(next, 'clear').every((e) => e.by === 'match') && !matches(decode(next.board)).length, 'nothing is left lying there');
    matched += kinds[5] === 'clear';
  }
  assert.ok(matched > 5 && matched < 60, `${matched} of 60`);
});

test('what a last form does is no attack: nothing is added to it, and nothing is used up by it', () => {
  const s = risen(['fusling', 'tockling'], { turns: RED_MOON, me: { next: 5, rage: 3, hurt: 40, hp: 50 } }), next = act(s, END), back = given('tockling', 'payback');
  assert.deepEqual(steps(next, 'hit').map((h) => [h.seat, h.n, h.why]), [[1, given('fusling', 'blast'), 'every'], [1, back, 'every']]);
  assert.deepEqual([next.fresh, next.players[0].next, next.players[0].hp, next.players[0].hurt, next.lastMove], [1, 5, 50 + back, 40 - back, null]);
});

test('fire burns before that, and whoever is beaten by it brings nothing any more', () => {
  const mine = act(risen(['snipkin', 'twigator'], { me: { hp: 9, burning: 2, burn: 4, shield: 1 } }), END), end = act(risen(['snipkin', 'twigator'], { me: { hp: 4, burning: 2, burn: 4 } }), END);
  assert.deepEqual(mine.last.steps.slice(0, 5).map((e) => e.t), ['turn', 'hit', 'every', 'shield', 'every']);
  assert.deepEqual([mine.players[0].hp, end.winner, steps(end, 'every')], [9 - 3 + given('twigator', 'heal'), 1, []]);
  const last = act(risen(['fusling', 'snipkin'], { foe: { hp: given('fusling', 'blast') } }), END);
  assert.deepEqual([last.winner, last.last.steps.map((e) => e.t)], [0, ['turn', 'every', 'hit']], 'and it can win the match');
});

test('the step of a new turn says what is running then, before any of it changes', () => {
  const next = act(risen(['beatkin', 'voltray'], { me: { slow: 1, haste: 2, next: 1 }, foe: { rage: 4 } }), END), [turn] = next.last.steps;
  assert.deepEqual([turn.swaps, next.swaps], [SWAPS, SWAPS + given('voltray', 'swaps')]);
  assert.deepEqual([turn.status[0].next, next.players[0].next, turn.status[0].haste, turn.status[1].rage], [1, 1 + given('beatkin', 'next'), 1, 4]);
  assert.deepEqual([turn.race, turn.rest], [[0, 0], 0]);
});

// ---------------------------------------------------------------- the first attack of a turn, and charge that fades

const damage = (s) => steps(s, 'hit').map((h) => h.n);
test('the first hit of a turn is stronger, whichever monster makes it, and only that one', () => {
  const many = ROSTER.sporling.moves[1].does[0], [one] = ROSTER.finlet.moves[0].does, big = { foe: { hp: 900, max: 900 } };
  for (const turns of [5, RED_MOON]) {
    const f = turns === RED_MOON ? 2 : 1;
    let s = fill(fill(arena(['sporling', 'finlet'], ['coilbit', 'nebkit'], { ...big, fresh: 1, turns }), 0, 0), 0, 1);
    s = act(s, { type: 'fire', m: 0, k: 1 });
    assert.deepEqual(damage(s), [many.hit + FIRST_STRIKE, ...Array(many.times - 1).fill(many.hit)].map((n) => n * f));
    s = act(s, { type: 'fire', m: 1, k: 0 });
    assert.deepEqual(damage(s), [one.hit * f]);
    s = act(fill(clone(act(act(s, { type: 'end' }), { type: 'end' })), 0, 1), { type: 'fire', m: 1, k: 0 });
    assert.deepEqual(damage(s), [(one.hit + FIRST_STRIKE) * f], 'and again in the next turn');
  }
  const twice = act(act(fill(arena(['tockling', 'finlet'], ['coilbit', 'nebkit']), 0, 0), { type: 'fire', m: 0, k: 1 }), { type: 'end' });
  assert.deepEqual([twice.turn, damage(act(fill(clone(twice), 0, 1), { type: 'fire', m: 1, k: 0 }))], [0, [one.hit + FIRST_STRIKE]], 'another turn has a first attack of its own');
});

test('only attacks use up the bonus of the first one: moves without damage, the arena and fire do not', () => {
  const [blast] = ARENAS.castle.reward.filter((e) => e.blast), [strike] = ROSTER.fusling.evolve;
  for (const id of IDS) for (const k of [0, 1]) {
    const s = fill(ring(id, `first ${id} ${k}`), 0, 0);
    s.fresh = 1;
    const next = act(s, { type: 'fire', m: 0, k }), hits = steps(next, 'hit').filter((h) => h.why === 'move');
    if (still(next)) assert.equal(next.fresh, hits.length ? 0 : 1, ROSTER[id].moves[k].name);
  }
  const s = arena(['fusling', 'snipkin'], ['coilbit', 'nebkit'], { arena: 'castle', fresh: 1, swaps: 3, me: { berries: 2 * EVOLVE_COST }, foe: { burning: 2, burn: 3 } });
  s.players[0].team[1].evolved = LAST_FORM;
  const gift = act(s, { type: 'evolve', m: 1 });
  assert.deepEqual([damage(gift), gift.fresh], [[blast.blast], 1]);
  const grown = act(gift, { type: 'evolve', m: 0 });
  assert.deepEqual([steps(grown, 'hit').filter((h) => h.why === 'move').map((h) => h.n), grown.fresh], [[strike.hit + FIRST_STRIKE], 0], 'evolving with a hit is one');
});

const [KEEPS] = ARENA_IDS.filter((id) => ARENAS[id].keeps);
test('when my turn ends each of my monsters keeps as much charge as its big move costs, of every colour', () => {
  const f = ROSTER.fusling.full, w = ROSTER.finlet.full;
  const loaded = (change) => { const s = arena(['fusling', 'finlet'], ['coilbit', 'nebkit'], change); s.players[0].team[0].charge = { F: f.F + 3, E: f.E - 1 }; s.players[0].team[1].charge = { W: w.W + 1 }; s.players[1].team[0].charge = { E: 40 }; return s; };
  const s = loaded(), next = act(s, { type: 'end' }), charges = (x, seat) => x.players[seat].team.map((mon) => mon.charge);
  assert.deepEqual(next.last.steps.map((e) => e.t), ['fade', 'turn']);
  assert.deepEqual(steps(next, 'fade')[0].lost, [[0, 'F', 3], [1, 'W', 1]]);
  assert.deepEqual([charges(next, 0), charges(next, 1)], [[{ F: f.F, E: f.E - 1 }, w], charges(s, 1)], 'the enemy has not had a turn yet');
  assert.equal(charges(act(next, { type: 'end' }), 1)[0].E, ROSTER.coilbit.full.E);
  // The same when the turn passes by itself: the last swap is gone, and ice is on the moves.
  const [, passed] = hunt(QUIET, 0, 7, (x) => calm(1)(x) && x.turn === 1, { mine: ['fusling', 'finlet'], swaps: 1, me: { held: 1 } }), [before] = hunt(QUIET, 0, 7, calm(1), { mine: ['fusling', 'finlet'], swaps: 1, me: { held: 1 } });
  assert.deepEqual([steps(passed, 'fade'), passed.last.steps.at(-1).t], [[], 'turn'], 'and nobody loses anything without having too much');
  const rich = clone(before); rich.players[0].team[0].charge.F = f.F;
  assert.deepEqual(act(rich, { type: 'swap', a: 0, b: 7 }).last.steps.map((e) => e.t), ['swap', 'clear', 'fade', 'turn'], 'after everything that the swap has brought');
  // Every arena but one is like that, and there a monster keeps a multiple of it.
  assert.ok(KEEPS);
  for (const id of ARENA_IDS) { const there = loaded({ arena: id }), after = act(there, { type: 'end' }); assert.deepEqual(charges(after, 0), id === KEEPS ? charges(there, 0) : charges(next, 0), id); assert.equal(steps(after, 'fade').length, id === KEEPS ? 0 : 1); }
  const most = ARENAS[KEEPS].keeps * w.W, there = loaded({ arena: KEEPS });
  there.players[0].team[1].charge.W = most + 2;
  assert.deepEqual([steps(act(there, { type: 'end' }), 'fade')[0].lost, charges(act(there, { type: 'end' }), 0)[1].W], [[[1, 'W', 2]], most]);
});

test('what will fade can be read before it does, and it is exactly that', () => {
  for (const id of IDS) for (const who of READERS) {
    const s = arena([id, other(id)[0]], other(id, 3).slice(1)), mon = s.players[0].team[0], { full } = ROSTER[id], said = (x) => growCards(x.players[0].team[0], x, who).at(-1);
    mon.charge = { ...full };
    assert.notEqual(said(s).title, 'Too much charge', 'exactly enough is not too much');
    for (const [i, g] of Object.keys(full).entries()) mon.charge[g] += i + 1;
    const { title, lines } = said(s), [{ lost }] = steps(act(s, { type: 'end' }), 'fade');
    assert.equal(title, 'Too much charge');
    assert.deepEqual((lines[0].match(/\d+/g) ?? []).map(Number), lost.filter(([m]) => !m).map(([, , n]) => n));
    assert.deepEqual(lines.map((x) => /^[A-Z\d][^\n]*\.$/.test(x) && x.length <= 112), [true, true], lines.join(' '));
    // Where they keep more, that stands there from the beginning, whatever form a monster has.
    const { keeps } = ARENAS[KEEPS], [gem] = Object.keys(full), rule = `Here a monster keeps charge for up to ${keeps} big moves.`;
    for (let evolved = 0; evolved <= LAST_FORM; evolved++) {
      const there = { ...clone(s), arena: KEEPS }, at = there.players[0].team[0];
      Object.assign(at, { evolved, charge: Object.fromEntries(Object.keys(at.charge).map((g) => [g, 0])) });
      assert.deepEqual(said(there), { title: 'Charge', lines: [rule] });
      at.charge[gem] = keeps * full[gem] + 1;
      assert.deepEqual(said(there), { title: 'Too much charge', lines: [`1 ${GEM_NAMES[gem]} will fade when the turn ends.`, rule] });
    }
  }
});

// ---------------------------------------------------------------- the races of the arenas

/** `run` while Hot Springs, where these battles take place, has this race. */
const during = (race, run) => { ARENAS.springs.race = race; try { return run(); } finally { delete ARENAS.springs.race; } };
const SWAP = { type: 'swap', a: 0, b: 7 }, QUICK = { type: 'fire', m: 0, k: 0 }, GROW = { type: 'evolve', m: 0 }, FOES = ['coilbit', 'nebkit'];
/** One way to get ahead in every kind of race: a battle, what seat 0 does in it, and how much that is. */
const AHEAD = {
  attacks: () => [fill(arena(['finlet', 'cinderpaw'], FOES), 0, 0), QUICK, 1],
  fruit: () => [arena(['cinderpaw', 'finlet'], FOES, { me: { berries: EVOLVE_COST } }), GROW, 1],
  burst: () => [fill(arena(['finlet', 'cinderpaw'], FOES, { foe: { shield: 3 } }), 0, 0), QUICK, ROSTER.finlet.moves[0].does[0].hit],
  gems: () => [clone(hunt(QUIET, 0, 7, calm(1))[0]), SWAP, 3],
  large: () => [clone(hunt(FOUR, 0, 7, calm(1))[0]), SWAP, 1],
  shield: () => [fill(arena(['snipkin', 'finlet'], FOES), 0, 0), QUICK, ROSTER.snipkin.moves[0].does[0].shield],
  health: () => [arena(['cinderpaw', 'finlet'], FOES, { me: { berries: EVOLVE_COST } }), GROW, ROSTER.cinderpaw.evolve[0].max],
};
const KINDS = Object.keys(RACES), about = (s) => s.last.steps.filter((e) => e.t === 'race' || e.t === 'won');

test('a race is won at its number and not one short of it, and what is more than that is not kept', () => {
  assert.deepEqual(Object.keys(AHEAD), KINDS);
  for (const by of KINDS) during({ by, n: 60, prize: [{ slow: 1 }] }, () => {
    const [s, action, count] = AHEAD[by]();
    for (const [so, won] of [[60 - count - 1, false], [60 - count, true], [59, true]]) {
      const next = act({ ...clone(s), race: [so, 37] }, action);
      assert.deepEqual([next.race, next.rest, about(next), next.players[1].slow], won ? [[0, 0], 1, [{ t: 'won', seat: 0 }], 1] : [[59, 37], 0, [{ t: 'race', seat: 0, n: 59 }], 0], `${by}: ${so} and ${count}`);
      if (won) assert.deepEqual(next.last.steps.slice(-2), [{ t: 'won', seat: 0 }, { t: 'status', seat: 1, key: 'slow', n: 1, arena: true }], 'then comes the prize');
    }
  });
});

test('everything an action does counts together, and the prize comes when all of it is over', () => {
  const prize = [{ slow: 1 }], fits = (by, n, s, action) => during({ by, n, prize }, () => {
    const next = act(clone(s), action), kinds = next.last.steps.map((e) => e.t);
    assert.deepEqual(kinds.slice(-2), ['won', 'status'], by);
    assert.deepEqual(during({ by, n: n + 1, prize }, () => about(act(clone(s), action))), [{ t: 'race', seat: 0, n }], `${by}: one more would have been too many`);
  });
  const [s, chain] = hunt(QUIET, 0, 7, (x) => steps(x, 'clear').length >= 3 && x.turn === 0 && !steps(x, 'reward').length), sizes = steps(chain, 'clear').map((e) => sum(e.groups.map(([, at]) => at.length)));
  assert.ok(sizes[0] < sum(sizes));
  fits('gems', sum(sizes), s, SWAP);
  const { hit, times } = ROSTER.sporling.moves[1].does[0], { leech, times: bites } = ROSTER.snaplet.moves[1].does[0];
  fits('burst', hit * times, fill(arena(['sporling', 'finlet'], FOES), 0, 0), { type: 'fire', m: 0, k: 1 });
  fits('health', leech * bites, fill(arena(['snaplet', 'finlet'], FOES, { me: { hp: 50 } }), 0, 0), { type: 'fire', m: 0, k: 1 });
});

test('what the prize brings counts for nobody, so nothing goes round in circles', () => {
  for (const [by, prize] of [['gems', [{ paint: '*', n: 5 }]], ['burst', [{ blast: 50 }]], ['shield', [{ shield: 40 }]], ['health', [{ max: 40 }]], ['health', [{ heal: 1 }]]]) {
    const [s, action, count] = AHEAD[by]();
    s.players[0].hp = 50;
    during({ by, n: count, prize }, () => {
      const next = act(s, action), after = next.last.steps.slice(next.last.steps.findIndex((e) => e.t === 'won') + 1);
      assert.ok(after.some((e) => RACES[by].count(e, 0) > 0), `${by}: there is something that could count`);
      assert.deepEqual([next.race, about(next).length], [[0, 0], 1], by);
    });
  }
});

test('after a prize nothing counts until the turn goes to the other player, not even in an extra turn', () => {
  during({ by: 'attacks', n: 2, prize: [{ slow: 1 }] }, () => {
    let s = fill(fill(arena(['finlet', 'tockling'], FOES, { race: [1, 1], foe: { hp: 900, max: 900 } }), 0, 0, 9), 0, 1);
    const again = (what) => { s = act(s, QUICK); assert.deepEqual([s.race, s.rest, about(s)], [[0, 0], 1, []], what); };
    s = act(s, QUICK);
    assert.deepEqual([s.race, s.rest, about(s)], [[0, 0], 1, [{ t: 'won', seat: 0 }]]);
    again('one more attack'); again('and the next, which would be enough');
    s = clone(act(act(s, { type: 'fire', m: 1, k: 1 }), { type: 'end' }));
    assert.deepEqual([s.turn, s.overtime], [0, 1]);
    fill(s, 0, 0, 2);
    again('in the extra turn'); again('twice');
    s = clone(act(s, { type: 'end' }));
    assert.deepEqual([s.turn, s.race, s.rest], [1, [0, 0], 0]);
    s = act(fill(s, 1, 0), QUICK);
    assert.deepEqual(s.race, [0, 1], 'now it goes on, and the other one is the first who can count');
  });
});

test('whoever ends the battle wins no race with that any more, but a prize can end it', () => {
  for (const by of ['attacks', 'burst']) {
    const [s, action, count] = AHEAD[by](), left = s.players[1].shield + 1;
    s.players[1].hp = 1;
    during({ by, n: 1, prize: [{ heal: 10 }] }, () => { const end = act({ ...clone(s), race: [0, 0] }, action); assert.deepEqual([end.phase, end.winner, end.race, about(end)], ['over', 0, [0, 0], []], `${by} ${left}`); });
    s.players[1].hp = 40;
    during({ by, n: count, prize: [{ blast: 40 }, { heal: 10 }] }, () => {
      const end = act(clone(s), action);
      assert.deepEqual([end.phase, end.winner, end.players[1].hp, end.last.steps.slice(-2).map((e) => e.t)], ['over', 0, 0, ['won', 'hit']], 'and nothing goes on after that');
    });
  }
});

test('the last swap still counts, before the turn passes by itself', () => {
  const [s] = hunt(QUIET, 0, 7, calm(1), { swaps: 1, mine: ['finlet', 'coilbit'], theirs: ['cinderpaw', 'nebkit'], me: { hp: 50 } }), race = { by: 'gems', n: 3, prize: [{ heal: 5 }] };
  const kinds = (next) => [next.turn, next.last.steps.map((e) => e.t)];
  assert.deepEqual(during(race, () => kinds(act(s, SWAP))), [1, ['swap', 'clear', 'won', 'heal', 'turn']]);
  assert.deepEqual(during({ ...race, n: 4 }, () => kinds(act(s, SWAP))), [1, ['swap', 'clear', 'race', 'turn']]);
  const kept = during({ ...race, prize: [{ charge: 9 }] }, () => act(s, SWAP));
  assert.deepEqual(kinds(kept), [0, ['swap', 'clear', 'won', 'charge']], 'with a move to use there is something left to do');
  assert.ok(canFire(kept, 0, 0));
});

test('how far both are stays over the turns, and only a great blow has to be dealt in one', () => {
  for (const by of KINDS) during({ by, n: 60, prize: [{ slow: 1 }] }, () => assert.deepEqual(act(arena(['finlet', 'cinderpaw'], FOES, { race: [12, 34] }), { type: 'end' }).race, by === 'burst' ? [0, 0] : [12, 34], by));
});

test('what counts in each race, and what does not', () => {
  const so = (by, s, action = QUICK) => during({ by, n: 900, prize: [{ slow: 1 }] }, () => act(clone(s), action).race[0]), done = (by, id, action, change) => so(by, fill(arena([id, other(id)[0]], other(id, 3).slice(1), change), 0, 0), action);
  // Every move that deals damage by itself is an attack, an echo or damage that is given back as well. Evolving is none.
  for (const id of IDS) for (const k of [0, 1]) for (let i = 0; i < 40; i++) {
    const s = fill(ring(id, `counts ${id} ${k} ${i}`), 0, 0), action = { type: 'fire', m: 0, k }, next = act(clone(s), action);
    if (!still(next)) continue;
    assert.equal(so('attacks', s, action), Number(steps(next, 'hit').some((h) => h.why === 'move')), ROSTER[id].moves[k].name);
    break;
  }
  const berries = { me: { berries: EVOLVE_COST } }, { evolve: [{ hit }], moves: [, { does: [boom] }] } = ROSTER.fusling;
  assert.deepEqual([done('attacks', 'fusling', GROW, berries), done('burst', 'fusling', GROW, berries), done('fruit', 'fusling', GROW, berries)], [0, hit, 1]);
  assert.equal(done('burst', 'fusling', { type: 'fire', m: 0, k: 1 }), boom.hit, 'not what it costs oneself');
  const again = arena(['snipkin', 'finlet'], FOES, berries); again.players[0].team[0].evolved = LAST_FORM; again.players[0].hp = 50;
  assert.equal(so('fruit', again, GROW), 1, 'the reward of the arena costs berries, too');
  // Only what has really been added.
  const { shield } = ROSTER.snipkin.moves[0].does[0];
  for (const [had, n] of [[0, shield], [MAX_SHIELD - 3, 3], [MAX_SHIELD, 0]]) assert.equal(done('shield', 'snipkin', QUICK, { me: { shield: had } }), n);
  for (const less of [0, 3, 60]) assert.equal(done('health', 'twigator', GROW, { me: { berries: EVOLVE_COST, hp: 120 - less, max: 120 } }), Math.min(less, ROSTER.twigator.evolve[0].heal));
  // Every gem once: one that belongs to two matches, and one that counts twice for charge.
  const [s] = hunt(['FFEWWCB', 'LC*LECF', ...QUIET.match(/.{7}/g).slice(2)].join(''), 2, 9, (x) => calm(1)(x) && steps(x, 'clear')[0].groups.length === 2);
  assert.equal(so('gems', s, { type: 'swap', a: 2, b: 9 }), 5);
  const [twice, action, count] = AHEAD.gems(); twice.players[0].double = 1;
  assert.equal(so('gems', twice, action), count);
  assert.equal(done('gems', 'voidling', QUICK) >= ROSTER.voidling.moves[0].does.find((e) => e.clear).n ** 2, true, 'and what a move takes');
  // Four in one match, and more than that is still one match. A column of six that a move collects is none.
  const takes = { type: 'fire', m: 0, k: 1 }, swap = (board) => so('large', hunt(board, 0, 7, calm(1))[0], SWAP);
  assert.deepEqual([QUIET, FOUR, 'WFFFFCBFLECWLELECWBECECBLFCWCWLFWBFWLEBLFE'].map(swap), [0, 1, 1]);
  const alone = Array.from({ length: 40 }, (_, i) => fill(arena(['cinderpaw', 'finlet'], FOES, { seed: `column ${i}` }), 0, 0)).find((x) => calm(1)(act(clone(x), takes)));
  assert.deepEqual([so('gems', alone, takes), so('large', alone, takes)], [H, 0]);
  // Matches that follow by themselves, and shield that the arena gives.
  const [chain] = hunt(QUIET, 0, 7, (x) => steps(x, 'clear').map((e) => e.groups.filter(([, at]) => at.length > 3).length).join() === '0,1');
  assert.equal(so('large', chain, SWAP), 1);
  const castle = { ...again, arena: 'castle' }, { shield: given } = ARENAS.castle.reward.find((e) => e.shield) ?? {};
  if (given) { ARENAS.castle.race = { by: 'shield', n: 900, prize: [] }; assert.equal(act(castle, GROW).race[0], given); delete ARENAS.castle.race; }
});

test('what last forms bring counts in the race, except as an attack', () => {
  const so = (by, mine, change) => during({ by, n: 900, prize: [{ slow: 1 }] }, () => act(risen(mine, change), END).race[0]);
  assert.deepEqual([so('attacks', ['fusling', 'tockling'], { me: { hurt: 9 } }), so('burst', ['fusling', 'snipkin'])], [0, given('fusling', 'blast')]);
  assert.deepEqual([so('shield', ['snipkin', 'narlet']), so('health', ['twigator', 'snaplet'], { me: { hp: 50 } })], [given('snipkin', 'shield') + given('narlet', 'shield'), given('twigator', 'heal') + given('snaplet', 'max')]);
  assert.ok(so('gems', ['voidling', 'nebkit']) >= ROSTER.voidling.every[0].n ** (ROSTER.voidling.every[0].clear === 'area' ? 2 : 1) + ROSTER.nebkit.every[0].n);
  const won = during({ by: 'shield', n: 3, prize: [{ blast: 7 }] }, () => act(risen(['snipkin', 'finlet'], { race: [0, 2] }, [LAST_FORM, 0]), END));
  assert.deepEqual([won.race, won.rest, won.last.steps.slice(-2)], [[0, 0], 1, [{ t: 'won', seat: 0 }, { t: 'hit', seat: 1, n: 7, block: 0, hp: won.players[1].hp, shield: 0, why: 'arena', arena: true }]]);
});

/** The same battle with both sides exchanged. */
const flip = (s) => ({ ...clone(s), turn: 1 - s.turn, first: 1 - s.first, players: clone(s.players).reverse(), race: [...s.race].reverse(), winner: s.winner === null ? null : 1 - s.winner, log: s.log.map((t) => ({ ...t, seat: 1 - t.seat })), last: { ...s.last, seat: 1 - s.last.seat, steps: s.last.steps.map((e) => ('seat' in e ? { ...e, seat: 1 - e.seat } : e)) } });

racing('in every arena its own race can be won by either side, and the prize is what was promised', () => {
  for (const id of ARENA_IDS) {
    const { race } = ARENAS[id], [s, action] = AHEAD[race.by]();
    s.players[0].hp = 50; fill(fill(s, 1, 0), 1, 1);
    const start = { ...s, arena: id, race: [race.n - 1, race.n - 1] }, next = act(start, action), from = next.last.steps.findIndex((e) => e.t === 'won');
    assert.deepEqual([next.race, next.last.steps[from]], [[0, 0], { t: 'won', seat: 0 }], id);
    assert.ok(next.last.steps.length > from + 1 && next.last.steps.slice(from + 1).every((e) => e.arena || ['clear', 'swaps', 'reward', 'turn'].includes(e.t)));
    assert.deepEqual(act(flip(start), action, 1), flip(next), `${id}: the other side`);
    // Without the race everything else is the same, so the difference is the prize.
    races(false);
    const plain = act(start, action);
    races(true);
    if (!isOver(next)) prove(plain, { ...next, last: { ...next.last, steps: next.last.steps.slice(from + 1) } }, race.prize, 0);
  }
});

racing('every arena has a race of a kind of its own, and says so in one line', () => {
  assert.equal(new Set(ARENA_IDS.map((id) => ARENAS[id].race.by)).size, ARENA_IDS.length);
  for (const id of ARENA_IDS) {
    const { race } = ARENAS[id], line = raceLine(race);
    assert.ok(Object.hasOwn(RACES, race.by) && Number.isInteger(race.n) && race.n > 0, id);
    assert.ok(race.prize.length && race.prize.every((e) => kindOf(e)), id);
    assert.equal(line, `${goalOf(race)}: ${phraseFor(race.prize)}`);
    assert.match(line, /^First to [a-z][^.]*: \S/);
    assert.ok(({ 1: /\b(once|a|1)\b/, 2: /\b(twice|2)\b/ }[race.n] ?? RegExp(`\\b${race.n}\\b`)).test(line) && line.length <= 62 && !/undefined|NaN/.test(line), line);
    assert.equal(signsOf(race.prize).length, race.prize.length);
  }
  // Another prize takes no other change than the one in arenas.js: whatever a monster can do beyond an attack has a sign and a phrase that fits.
  const own = ['hit', 'self', 'payback', 'rewind', 'echo', 'repeat', 'fill'];
  for (const e of IDS.flatMap((id) => [...ROSTER[id].evolve, ...ROSTER[id].moves.flatMap((m) => m.does)]).filter((e) => !own.includes(kindOf(e)))) {
    const [[sign, text]] = signsOf([e]);
    assert.ok((Object.hasOwn(SIGNS, sign) || GEMS.includes(sign) || sign === '*') && typeof text === 'string' && !/undefined|NaN/.test(text), JSON.stringify(e));
    assert.ok(phraseFor([e]).length <= 36, phraseFor([e]));
  }
});

racing('the history has a row for every race that was won, with the prize beside it', () => {
  for (const id of ARENA_IDS) {
    const { race } = ARENAS[id], [s, action] = AHEAD[race.by]();
    s.players[0].hp = 50; fill(s, 1, 0); // so that every prize has something to do
    const next = act({ ...s, arena: id, race: [race.n - 1, 0] }, action), acts = next.log.at(-1).seat ? next.log.at(-2).acts : next.log.at(-1).acts, won = acts.filter((a) => a.kind === 'won');
    assert.equal(won.length, 1, id);
    const [{ kind, ...brought }] = won, { signs = [], ...numbers } = brought, all = [...Object.values(numbers), ...signs.map(([, n]) => n)];
    assert.ok(kind && all.length >= race.prize.length && all.every((n) => n > 0), `${id}: ${JSON.stringify(brought)}`);
    for (const e of race.prize) if (e.blast || e.max || e.shield) assert.ok(all.includes(e.blast ?? e.max ?? e.shield));
    assert.deepEqual(vetted(next).log, next.log);
  }
  // What the prize does is not put down to the move before it.
  const { hit } = ROSTER.finlet.moves[0].does[0], strike = act({ ...AHEAD.attacks()[0], arena: 'lava', race: [ARENAS.lava.race.n - 1, 0] }, QUICK);
  if (ARENAS.lava.race.by === 'attacks') assert.deepEqual(strike.log.at(-1).acts[0], { kind: 'fire', id: 'finlet', k: 0, dmg: hit });
});

// ---------------------------------------------------------------- the end

test('at 0 health it is over and nobody can do anything', () => {
  const s = fill(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { foe: { hp: 3 } }), 0, 0), end = act(s, { type: 'fire', m: 0, k: 1 });
  assert.equal(isOver(end), true);
  assert.deepEqual([end.winner, end.players[1].hp, end.phase], [0, 0, 'over']);
  assert.equal(steps(end, 'turn').length, 0);
  for (const seat of [0, 1]) for (const a of [{ type: 'end' }, { type: 'swap', a: 0, b: 7 }, { type: 'fire', m: 0, k: 0 }]) assert.equal(act(end, a, seat), end);
  assert.deepEqual(legal(end), []);
});

test('a blast that would finish both: the enemy goes down first', () => {
  const s = fill(arena(['fusling', 'finlet'], ['coilbit', 'nebkit'], { me: { hp: 2 }, foe: { hp: 2 } }), 0, 0), end = act(s, { type: 'fire', m: 0, k: 1 });
  assert.deepEqual([end.winner, end.players[0].hp, end.players[1].hp], [0, 2, 0]);
  const lonely = act(fill(arena(['fusling', 'finlet'], ['coilbit', 'nebkit'], { me: { hp: 2 } }), 0, 0), { type: 'fire', m: 0, k: 1 });
  assert.deepEqual([lonely.winner, lonely.players[0].hp], [1, 0], 'without that it costs me the match');
});

test('fire at the start of a turn can end the match too', () => {
  const s = arena(['embercrow', 'finlet'], ['coilbit', 'nebkit'], { foe: { hp: 4, burning: 2, burn: 5 } }), end = act(s, { type: 'end' });
  assert.deepEqual([end.phase, end.winner, end.players[1].hp], ['over', 0, 0]);
});

// ---------------------------------------------------------------- whatever comes in

test('malformed, impossible and wrong-seat actions change nothing', () => {
  const battle = fill(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit']), 0, 0), choosing = setup({ seed: 'junk', options: {}, startingSeat: 0 });
  const odd = [undefined, null, NaN, -1, 1.5, 42, 1e9, '0', '__proto__', 'constructor', {}, [], [0], true];
  const junk = [
    ...odd, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' }, {},
    ...odd.flatMap((x) => [{ type: 'swap', a: x, b: 7 }, { type: 'swap', a: 0, b: x }, { type: 'fire', m: x, k: x }, { type: 'evolve', m: x }, { type: 'pick', id: x }, { type: x }]),
    { type: 'swap', a: 6, b: 7 }, { type: 'swap', a: 0, b: 14 }, { type: 'swap', a: 0, b: 0 },
  ];
  for (const s of [battle, choosing]) {
    freeze(s);
    for (const a of junk) assert.equal(reduce(s, a, { seat: s.turn, now: 0 }), s, JSON.stringify(a));
    for (const seat of [1 - s.turn, 2, null, undefined, '0']) for (const a of legal(s)) assert.equal(reduce(s, a, { seat, now: 0 }), s);
  }
  assert.equal(reduce(battle, { type: 'fire', m: 1, k: 0 }, { seat: 0, now: 0 }), battle, 'not charged');
  assert.equal(reduce(battle, { type: 'pick', id: 'narlet' }, { seat: 0, now: 0 }), battle);
});

racing('a hostile state becomes harmless, a real one stays as it is', () => {
  const evil = '<img src=x onerror=alert(1)>', wrong = [undefined, null, 7, evil, [], {}, { players: evil }, { players: [{ team: [{ id: evil }, { id: '../../../x' }] }] }];
  for (const x of wrong) { const v = vetted(x); assert.equal(v.phase, 'pick'); assert.equal(v.players.length, 2); assert.doesNotMatch(JSON.stringify(v), /<|\.\./); }
  const real = clone(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'])), poisoned = clone(real);
  const spoil = (o) => { for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') spoil(o[k]); else if (k !== 'phase' && !(k === 'id' && typeof o[k] === 'string')) o[k] = evil; };
  spoil(poisoned);
  poisoned.last.steps = [{ t: evil }, { t: 'constructor' }, { t: 'clear', by: evil, groups: [[evil, [evil, -1, 99]]], board: evil }, { t: 'fire', id: evil }, { t: 'status', key: '__proto__', n: evil }, null, 5];
  const clean = vetted(poisoned);
  assert.ok(ARENA_IDS.includes(clean.arena));
  for (const odd of [evil, '__proto__', 'constructor', 7, null, {}, ['lava']]) {
    assert.ok(ARENA_IDS.includes(vetted({ ...real, arena: odd }).arena));
    // My own page runs the rules on what was sent, before anything is cleaned.
    const raw = { ...clone(real), arena: odd, board: row('WFFFFCB') };
    raw.players[0].berries = 9; raw.players[0].team[0].evolved = LAST_FORM;
    assert.equal(canGrow(raw, 0), null);
    assert.equal(steps(act(raw, { type: 'swap', a: 0, b: 7 }), 'clear')[0].groups[0][1].length, 5);
  }
  assert.doesNotMatch(JSON.stringify(clean), /<|constructor|__proto__/);
  assert.deepEqual([clean.race, clean.fresh, clean.overtime, clean.rest], [[0, 0], 0, 0, 0]);
  for (const race of [undefined, null, evil, 7, {}, [], [evil, evil], [NaN, -3], ['4', null], [1e308, Infinity], [[2], {}]]) {
    const { race: [a, b], fresh, overtime, rest } = vetted({ ...real, race, fresh: race, overtime: race, rest: race });
    assert.ok([a, b].every((n) => Number.isInteger(n) && n >= 0 && n <= 999) && [fresh, overtime, rest].every((n) => n === 0 || n === 1));
    for (const at of ARENA_IDS) { const next = act({ ...clone(real), arena: at, race, board: row('WFFFFCB') }, { type: 'swap', a: 0, b: 7 }); assert.ok(next.last.steps.length > 1 && (next.race === race || next.race.every((n) => typeof n === 'number' && n >= -3)), `${at} ${JSON.stringify(race)}`); }
  }
  for (const [odd, form] of [[evil, 0], [true, 0], [-1, 0], [1, 1], [LAST_FORM, LAST_FORM], [LAST_FORM + 1, 0], [1.5, 0], [null, 0], [{}, 0]]) {
    const changed = clone(real), [mon] = changed.players[0].team;
    mon.evolved = odd; changed.last.steps = [{ t: 'evolve', m: 0, id: mon.id, form: odd }, { t: 'turn', seat: 0, swaps: 3, race: odd, rest: odd, status: odd }, { t: 'every', m: odd, id: evil }];
    const { players: [{ team: [{ evolved }] }], last: { steps: [grown, turn, every] } } = vetted(changed);
    assert.deepEqual([evolved, grown.form, turn.race, turn.status.length, every.m, IDS.includes(every.id)], [form, form || 1, [0, 0], 2, odd === 1 ? 1 : 0, true], String(odd));
    assert.ok(turn.status.every((p) => Object.values(p).every((n) => n === 0)));
  }
  assert.equal(clean.board.length, CELLS);
  assert.ok(clean.players.every((p) => p.team.length === 2 && Number.isInteger(p.hp)));
  assert.equal(clean.last.steps.length, 3);
  const log = vetted({ ...real, log: [
    { n: evil, seat: evil, burn: evil, gems: { F: 3, W: evil, [evil]: 4 }, acts: [{ kind: 'fire', id: evil, k: 0 }, { kind: evil, id: 'finlet' }, null, { kind: 'fire', id: 'finlet', k: evil, evolved: evil, dmg: 9, heal: evil, signs: [[evil, 1], ['burning', evil], ['steal', 2], ['drain', 0], ['steal', -1], ['ice', 1e9], ['__proto__', 1], 7] }, { kind: 'match', id: evil, shield: 10 }, { kind: 'redeem', id: evil }] }, evil, null, ...Array(500).fill({ n: 1 }),
  ] }).log;
  assert.equal(log.length, 60);
  assert.deepEqual(log[0], { n: 0, seat: 0, burn: 0, gems: { F: 3 }, acts: [{ kind: 'fire', id: 'finlet', k: 0, dmg: 9, signs: [['steal', 2]] }, { kind: 'match', shield: 10 }] }); // a sign with nothing in it would have no picture
  assert.deepEqual(log[1], { n: 0, seat: 0, gems: {}, acts: [] });
});

/** A state with these numbers everywhere a player has one. */
function swollen(n) {
  const s = clone(arena(['voidling', 'beatkin'], ['inkpip', 'tockling'], { seed: 'swollen' }));
  for (const p of s.players) {
    for (const key of ['shield', 'berries', 'next', 'rage', 'burning', 'burn', 'slow', 'haste', 'again', 'hurt']) p[key] = n;
    for (const mon of p.team) { mon.used = n; mon.evolved = LAST_FORM; for (const g of Object.keys(mon.charge)) mon.charge[g] = n; }
  }
  return Object.assign(s, { swaps: n, lastMove: { id: 'voidling', k: 1, evolved: LAST_FORM, used: n } });
}
racing('absurd numbers from the other page crash nothing, and nothing waits for them', () => {
  const actions = [{ type: 'swap', a: 0, b: 7 }, { type: 'evolve', m: 0 }, { type: 'evolve', m: 1 }, { type: 'end' }, ...[0, 1].flatMap((m) => [0, 1].map((k) => ({ type: 'fire', m, k })))];
  for (const n of [1e4, 2 ** 31, Number.MAX_SAFE_INTEGER, 1e308, Infinity, -7, 0.5, null, '7', [], {}]) for (const action of actions) {
    let s = swollen(n);
    for (let i = 0; i < 3; i++) s = reduce(s, action, { seat: s.turn, now: 0 });
    const v = vetted(JSON.parse(JSON.stringify(s)));
    for (const p of v.players) {
      for (const key of Object.keys(p)) if (typeof p[key] === 'number') assert.ok(Number.isInteger(p[key]) && p[key] >= 0 && p[key] <= 999, `${key} ${p[key]}`);
      for (const mon of p.team) for (const x of Object.values(mon.charge)) assert.ok(Number.isInteger(x) && x >= 0 && x <= 999);
    }
    assert.ok(Number.isInteger(v.swaps) && v.swaps >= 0 && v.swaps <= 999);
  }
});

test('a pile as big as nobody ever had stays as it is', () => {
  const s = swollen(300);
  for (const p of s.players) Object.assign(p, { shield: 50, burning: 9, burn: 5, haste: 6, rage: 3, slow: 12, again: 1 });
  s.swaps = 140;
  s.log.at(-1).acts = Array.from({ length: 160 }, () => ({ kind: 'fire', id: 'voidling', k: 0 }));
  for (const action of [{ type: 'end' }, { type: 'swap', a: 0, b: 7 }, { type: 'fire', m: 0, k: 0 }]) {
    const next = reduce(s, action, { seat: 0, now: 0 }), clean = vetted(next);
    assert.deepEqual([clean.players, clean.swaps, clean.log], [next.players, next.swaps, next.log]);
  }
});

// ---------------------------------------------------------------- whole matches

const COMPARED = ['phase', 'turn', 'first', 'offer', 'arena', 'board', 'swaps', 'turns', 'fresh', 'overtime', 'race', 'rest', 'winner', 'log', 'last'];

racing('two thousand random matches all end, and both sides always agree', () => {
  let longest = 0, turns = 0, races = 0;
  for (let g = 0; g < 2000; g++) {
    const rng = createRng(`random ${g}`), options = { health: ['short', 'short', 'normal', 'short', 'short', 'long'][g % 6] };
    let s = setup({ seed: `match ${g}`, options, startingSeat: g % 2 }), mirror = g % 25 === 0 ? clone(s) : null;
    let prizes = 0, extra = 0; // since the other one's turn
    const deep = g % 100 === 0;
    while (!isOver(s)) {
      assert.ok(s.last.n < 2500, `match ${g} goes on for ever`);
      let next = s, action = null;
      for (let i = 0; next === s; i++) {
        const x = rng.next();
        if (s.phase === 'pick') action = { type: 'pick', id: rng.pick(s.offer) };
        else if (i > 30 || x < 0.02) action = i > 30 ? { type: 'end' } : rng.pick(legal(s));
        else if (x < 0.25) action = { type: 'fire', m: rng.int(2), k: rng.int(2) };
        else if (x < 0.32) action = { type: 'evolve', m: rng.int(2) };
        else if (s.swaps) { const [a, b] = someSwap(s, rng); action = rng.int(2) ? { type: 'swap', a, b } : { type: 'swap', a: b, b: a }; }
        next = deep ? act(s, action) : reduce(s, action, { seat: s.turn, now: 0 });
      }
      assert.equal(next.last.n, s.last.n + 1);
      const won = steps(next, 'won').length;
      races += won; prizes += won; extra += steps(next, 'turn').filter((e) => e.again).length;
      assert.ok(prizes < 2 && extra < 2, `${prizes} prizes and ${extra} extra turns in one go`);
      if (next.turn !== s.turn) { prizes = 0; extra = 0; }
      if (mirror) { mirror = reduce(JSON.parse(JSON.stringify(mirror)), JSON.parse(JSON.stringify(action)), { seat: s.turn, now: 12345 }); assert.deepEqual(mirror, next); }
      if (deep) {
        const text = JSON.stringify(next);
        longest = Math.max(longest, text.length);
        const clean = vetted(next);
        for (const k of COMPARED) assert.deepEqual(clean[k], k === 'last' ? { id: null, ...next.last } : next[k], k);
        assert.deepEqual(clean.players, next.players.map((p) => ({ ...p })));
        for (const p of next.players) {
          assert.ok(p.hp >= 0 && p.hp <= p.max && p.shield >= 0 && Number.isInteger(p.berries) && p.berries >= 0);
          for (const m of p.team) { assert.deepEqual(Object.keys(m.charge), ROSTER[m.id].gems); assert.ok(Object.values(m.charge).every((n) => Number.isInteger(n) && n >= 0)); }
        }
        if (next.phase === 'battle') {
          assert.ok(next.race.every((n) => Number.isInteger(n) && n >= 0 && n < ARENAS[next.arena].race.n), `${next.arena} ${next.race}`);
          if (next.turn !== s.turn) for (const { id, charge } of next.players[s.turn].team) assert.ok(Object.entries(ROSTER[id].full).every(([g, n]) => charge[g] <= n * (ARENAS[next.arena].keeps ?? 1)), 'nobody keeps more than a big move costs, or a multiple of that');
          assert.match(next.board, /^[FWLECB*fwlecb]{42}$/);
          assert.equal(isDead(decode(next.board)), false, 'there is always something to match');
          assert.ok(legal(next).every((a) => reduce(next, a, { seat: next.turn, now: 0 }) !== next), 'what is offered is allowed');
        }
      }
      s = next;
    }
    assert.ok(s.players[1 - s.winner].hp === 0 && s.players[s.winner].hp > 0);
    turns += s.turns;
  }
  assert.ok(longest < 16000, `the biggest state has ${longest} characters`); // relays refuse packets of more than 40,000
  assert.ok(turns / 2000 > 10);
  assert.ok(races > 500, `even without a plan somebody wins a race now and then: ${races}`);
});

// ---------------------------------------------------------------- what the players see of it

test('the history has every turn: gems, moves, damage, healing, evolutions', () => {
  let s = arena(['cinderpaw', 'embercrow'], ['coilbit', 'nebkit'], { me: { berries: 4, hp: 50 } });
  assert.deepEqual(s.log, [{ n: 1, seat: 0, gems: {}, acts: [] }]);
  s = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(s.log.at(-1).gems.F >= 3, true);
  s = clone(s); fill(s, 0, 0); fill(s, 0, 1); s.swaps = 3;
  s = act(s, { type: 'fire', m: 0, k: 0 });
  const [{ hit: maul }, { next: plus }] = ROSTER.cinderpaw.moves[0].does;
  assert.deepEqual(s.log.at(-1).acts, [{ kind: 'fire', id: 'cinderpaw', k: 0, dmg: maul, signs: [['next', plus]] }]);
  s = act(s, { type: 'evolve', m: 0 });
  assert.deepEqual(s.log.at(-1).acts[1], { kind: 'evolve', id: 'cinderpaw', evolved: 1, heal: ROSTER.cinderpaw.evolve[0].max });
  const before = JSON.stringify(s.log);
  let t = clone(s); fill(t, 0, 0);
  t = act(t, { type: 'fire', m: 0, k: 0 });
  assert.equal(t.log.at(-1).acts[2].evolved, 1);
  assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  const [hit, burn] = ROSTER.embercrow.moves[1].does;
  t = act(act(t, { type: 'fire', m: 1, k: 1 }), { type: 'end' });
  assert.deepEqual(t.log.at(-2).acts[3], { kind: 'fire', id: 'embercrow', k: 1, dmg: hit.hit + plus, signs: [['burning', burn.turns]] });
  assert.deepEqual(t.log.at(-1), { n: 2, seat: 1, gems: {}, acts: [], burn: burn.burn });
});

test('the history has a row for every last form in every turn, and the second evolution has the reward with it', () => {
  const s = act(risen(['snipkin', 'twigator'], { me: { hp: 50 } }), END);
  assert.deepEqual(s.log.at(-1).acts, [{ kind: 'every', id: 'snipkin', shield: given('snipkin', 'shield') }, { kind: 'every', id: 'twigator', heal: given('twigator', 'heal') }]);
  const grown = act(arena(['snipkin', 'finlet'], FOES, { arena: 'castle', swaps: 3, me: { berries: 2 * EVOLVE_COST } }), GROW), again = act(grown, GROW), [{ shield }, { blast }] = ARENAS.castle.reward;
  assert.deepEqual(again.log.at(-1).acts, [{ kind: 'evolve', id: 'snipkin', evolved: 1, shield: ROSTER.snipkin.evolve[0].shield }, { kind: 'evolve', id: 'snipkin', evolved: LAST_FORM, dmg: blast, shield: Math.min(MAX_SHIELD - ROSTER.snipkin.evolve[0].shield, shield + given('snipkin', 'shield')) }]);
  // What is counted there has a sign, whatever it is, and a card that says what it was.
  for (const id of IDS) {
    const { log } = act(risen([id, other(id)[0]], { me: { hp: 50, hurt: 9 }, foe: { berries: 9 }, theirs: other(id, 3).slice(1) }, [LAST_FORM, 0]), END), [{ kind, id: who, ...brought }] = log.at(-1).acts;
    assert.deepEqual([kind, who, Object.keys(brought).length > 0 || ROSTER[id].every.some((e) => e.drain)], ['every', id, true], id);
    for (const [key, n] of brought.signs ?? []) assert.match(pastCard(key, n).title, /^(?!.*(undefined|NaN|null)).*\w{3}/, `${key} ${n}`);
    assert.deepEqual(vetted({ ...clone(s), log }).log, log);
  }
});

test('the history says what came from the arena: all rewards for matches of a turn in one row, and every one that was paid for', () => {
  const NUMBER = { heal: 'heal', blast: 'dmg', shield: 'shield' }; // everything else is a sign
  /** So many rewards in one row. What lasts says what it has come to: `all` of them since the enemy had nothing. */
  const shown = (at, n, all = n) => {
    const a = {}, signs = [];
    for (const e of ARENAS[at].reward) {
      const kind = kindOf(e);
      if (NUMBER[kind]) a[NUMBER[kind]] = n * e[kind];
      else signs.push(e.burn ? ['burning', Math.min(9, all * e.turns)] : e.slow ? ['slow', all * e.slow] : e.paint ? [e.paint, n * e.n] : [kind, n * 2 * e.charge]); // charge for both monsters
    }
    return signs.length ? { ...a, signs } : a;
  };
  for (const at of ARENA_IDS) {
    let [, s] = hunt(row('WFFFFCB'), 0, 7, calm(1), { arena: at, me: { hp: 20 } });
    assert.deepEqual(s.log.at(-1).acts, [{ kind: 'match', ...shown(at, 1) }], at);
    assert.deepEqual(s.log.at(-1).gems, { F: 5 });
    if (at === 'aurora') continue; // what its gems match later is chance
    const paid = at === 'swamp' ? 1 : 2; // with one more swap the enemy has two to lose
    s = clone(s);
    Object.assign(s.players[0], { berries: 8 }); s.players[0].team[1].evolved = LAST_FORM; s.swaps = 3; s.players[1].haste = 1;
    for (let i = 0; i < paid; i++) s = act(s, { type: 'evolve', m: 1 });
    assert.deepEqual(s.log.at(-1).acts, [{ kind: 'match', ...shown(at, 1) }, ...Array.from({ length: paid }, (_, i) => ({ kind: 'redeem', id: 'finlet', ...shown(at, 1, i + 2) }))], at);
    s = clone(s); Object.assign(s, { board: row('WFFFFCB'), swaps: 3 }); Object.assign(s.players[1], { burning: 0, slow: 0 });
    const before = JSON.stringify(s.log), more = act(s, { type: 'swap', a: 0, b: 7 }), n = steps(more, 'reward').length;
    assert.deepEqual(more.log.at(-1).acts[0], { kind: 'match', ...shown(at, 1 + n, n) }, `${at}: one row for all of them`);
    assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  }
});

racing('the history adds up: over whole matches it holds all gems and all damage, and never grows without end', () => {
  for (let g = 0; g < 40; g++) {
    const rng = createRng(`history ${g}`), gems = {}, seen = { dmg: 0, burn: 0 };
    let s = setup({ seed: `history ${g}`, options: { health: 'short' }, startingSeat: g % 2 });
    while (!isOver(s)) {
      const all = legal(s), moves = all.filter((a) => a.type === 'fire' || a.type === 'evolve');
      const swap = s.swaps && rng.next() < 0.9 ? someSwap(s, rng) : null;
      s = act(s, moves.length && rng.next() < 0.6 ? rng.pick(moves) : swap ? { type: 'swap', a: swap[0], b: swap[1] } : rng.pick(all));
      for (const e of steps(s, 'clear')) for (const [gem, cells] of e.groups) gems[gem] = (gems[gem] ?? 0) + cells.length;
      for (const e of steps(s, 'hit')) if (e.why === 'burn') seen.burn += e.n; else if (e.why !== 'self') seen.dmg += e.n;
    }
    for (const [key, n] of s.log.flatMap((t) => t.acts.flatMap((a) => a.signs ?? []))) assert.match(pastCard(key, n).title, /^(?!.*(undefined|NaN|null)).*\w{3}/, `${key} ${n}`);
    assert.ok(s.log.length <= 60);
    if (s.turns > 60) continue;
    assert.deepEqual(s.log.map((t) => t.n), Array.from({ length: s.turns }, (_, i) => i + 1));
    const total = (pick) => s.log.reduce((n, t) => n + pick(t), 0);
    assert.deepEqual(Object.fromEntries(Object.keys(gems).map((k) => [k, total((t) => t.gems[k] ?? 0)])), gems);
    assert.deepEqual([total((t) => t.acts.reduce((n, a) => n + (a.dmg ?? 0), 0)), total((t) => t.burn ?? 0)], [seen.dmg, seen.burn]);
  }
});

test('a heap of any size is tidy: broad below, never higher than it may be, and no two gems in one place', () => {
  assert.deepEqual(heap(0, 5), { at: [], width: 0 });
  for (const rows of [3, 5]) for (let n = 1, was = 0; n <= 60; n++) {
    const { at, width } = heap(n, rows), levels = [...new Set(at.map(([, y]) => y))], inRow = levels.map((y) => at.filter((p) => p[1] === y).length);
    assert.equal(at.length, n);
    assert.equal(new Set(at.map(String)).size, n);
    assert.ok(at.every(([x, y]) => x > -1e-9 && x + 1 < width + 1e-9 && y >= 0));
    assert.ok(levels.length <= rows && inRow.every((k, i) => !i || k < inRow[i - 1]), `${n} gems: ${inRow}`);
    assert.ok(width >= was, 'one more never makes it narrower');
    was = width;
  }
});

test('a card always shows the damage that counts right now', () => {
  assert.equal(wordsFor([{ hit: 8 }], { extra: 7 }), '15 damage');
  assert.equal(wordsFor([{ hit: 8 }], { extra: 7, twice: true }), '30 damage');
  assert.equal(wordsFor([{ hit: 6, times: 5 }], { extra: 3, twice: true }), '5 hits of\u00a018');
  assert.deepEqual([wordsFor([{ hit: 8 }], { first: 5 }), wordsFor([{ hit: 6, times: 5 }], { first: 5, twice: true })], ['13 damage', '5 hits of\u00a012, first +10']);
  for (const turns of [5, RED_MOON]) for (const fresh of [0, 1]) for (const id of IDS) for (const k of [0, 1]) {
    const first = ROSTER[id].moves[k].does[0];
    if (!first.hit || first.plus || first.feast) continue;
    const s = fill(arena([id, other(id)[0]], IDS.filter((x) => x !== id).slice(2, 4), { turns, fresh, me: { next: 7, rage: 3 }, foe: { hp: 900, max: 900 } }), 0, 0);
    const words = wordsFor(effectsOf(s.players[0].team[0], k), bonuses(s, 0)), n = Number(first.times ? words.match(/hits of\s(\d+)/)[1] : Number.parseInt(words, 10)), more = Number(words.match(/first \+(\d+)/)?.[1] ?? 0);
    const hits = steps(act(s, { type: 'fire', m: 0, k }), 'hit').filter((h) => h.why === 'move').map((h) => h.n);
    assert.deepEqual([hits, more > 0], [Array(first.times ?? 1).fill(n).with(0, n + more), !!first.times && !!fresh], `${id}: ${words}`);
  }
  // Theirs will be the first attack of their turn.
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit']);
  assert.deepEqual([0, 1].map((seat) => bonuses(s, seat).first), [0, FIRST_STRIKE]);
});

racing('the guide: short pages with whole pictures of the real thing', async () => {
  const { default: game } = await import('../../js/games/monsters/index.js'), { default: guide } = await game.guide();
  assert.ok(guide.length >= 5 && guide.length <= 9);
  for (const { title, text, art } of guide) {
    assert.ok(title.split(' ').length <= 4, title);
    assert.ok(text.split(/\s+/).length <= 30 && text.split(/[.!?](?:\s|$)/).filter(Boolean).length <= 2, text);
    const svg = art();
    assert.match(svg, /^<svg viewBox="0 0 480 270"/);
    assert.equal(svg.split(/<svg[\s>]/).length, svg.split('</svg>').length);
    assert.doesNotMatch(svg, /undefined|NaN|\[object/);
    for (const [, size] of svg.matchAll(/<text[^>]*font-size="([\d.]+)"/g)) assert.ok(size >= 18, `${title}: ${size}`);
  }
  assert.match(guide.map((p) => p.text).join(), new RegExp(`${SWAPS} swaps a turn.*on ${ARENAS[KEEPS].name} ${ARENAS[KEEPS].keeps} times that\\..*${FIRST_STRIKE} more damage.*turn ${RED_MOON}.*${EVOLVE_COST} berries`));
});

racing('people who know what they are doing need a few dozen turns', () => {
  const lengths = [];
  for (let g = 0; g < 60; g++) {
    const rng = createRng(`bots ${g}`);
    let s = setup({ seed: `bots ${g}`, options: {}, startingSeat: g % 2 });
    while (!isOver(s)) { const next = reduce(s, decide(s, () => 'big', () => rng.next()), { seat: s.turn, now: 0 }); assert.notEqual(next, s); s = next; }
    lengths.push(s.turns);
  }
  lengths.sort((a, b) => a - b);
  assert.ok(lengths[30] >= 6 && lengths[30] <= 34, `the usual match has ${lengths[30]} turns`); // about 9; rewards and prizes with damage in them make it shorter
  assert.ok(lengths.at(-1) < 90);
});
