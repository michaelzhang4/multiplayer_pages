import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { CELLS, H, PAIRS, W, canSwap, collapse, decode, encode, isDead, matches, matching, newBoard, swapped, swaps } from '../../js/games/monsters/board.js';
import { arenaCard, evolveCard, growCards, moveCard, redeemCard } from '../../js/games/monsters/about.js';
import { ARENAS, ARENA_IDS } from '../../js/games/monsters/arenas.js';
import { EFFECTS, kindOf, people, wordsFor } from '../../js/games/monsters/effects.js';
import { EVOLVE_COST, HEAD_START, HEALTH, RED_MOON, REWARD_FROM, SWAPS, canFire, canGrow, isOver, legal, pickOrder, reduce, setup } from '../../js/games/monsters/logic.js';
import { heap } from '../../js/games/monsters/piles.js';
import { IDS, ROSTER, effectsOf } from '../../js/games/monsters/roster.js';
import { pastCard, prizesOf } from '../../js/games/monsters/signs.js';
import { vetted } from '../../js/games/monsters/vet.js';
import { decide } from '../../dev/monsters-balance.mjs';

const clone = (x) => structuredClone(x);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** Every state in these tests is deeply frozen, so a rule that changes its input would throw. */
const act = (s, action, seat = s.turn) => freeze(reduce(freeze(s), freeze(action), { seat, now: 0 }));
const steps = (s, t) => s.last.steps.filter((e) => e.t === t);

/** Nothing matches here; swapping cells 0 and 7 lines up three fire gems in the top row, and few new gems join in. */
const QUIET = ['WFFLECB', 'FLECWLE', 'LECWBEC', 'ECBLFCW', 'CWLFWBF', 'WLEBLFE'].join('');

/** Not even two swaps match anything here. */
const DEAD = 'FWLECBFLECBFWLCBFWLECFWLECBFLECBFWLCBFWLEC';

/** A battle with these monsters. Seat 0 is to move, everything else can be changed afterwards. */
function arena(mine, theirs, change = {}) {
  let s = clone(setup({ seed: change.seed ?? 'arena', options: {}, startingSeat: 1 }));
  s.offer = [...new Set([...mine, ...theirs, ...IDS])].slice(0, 6);
  for (const id of [theirs[0], ...mine, theirs[1]]) s = act(s, { type: 'pick', id });
  s = clone(s);
  assert.equal(s.turn, 0);
  s.board = change.board ?? QUIET;
  Object.assign(s.players[0], change.me); Object.assign(s.players[1], change.foe);
  if (change.swaps !== undefined) s.swaps = change.swaps;
  if (change.turns) s.turns = change.turns;
  s.arena = change.arena ?? 'springs';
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
  assert.deepEqual([same((id) => ARENAS[id].name), same((id) => prizesOf(id)[0][0]), same((id) => kindOf(ARENAS[id].reward[0]))], Array(3).fill(ARENA_IDS.length));
  for (const id of ARENA_IDS) {
    const { name, reward } = ARENAS[id];
    assert.ok(reward.length && reward.every((e) => kindOf(e) && !e.steal && !e.clear), `${name}: berries are the price`);
    assert.ok(wordsFor(reward).length <= 24, `${name}: "${wordsFor(reward)}" fits on the plate`);
    assert.deepEqual(prizesOf(id).map(([, text, turns]) => [Number(text.replace(/\D/g, '')), turns]), reward.map((e) => [e.n ?? e[kindOf(e)], e.turns]), 'the numbers beside the signs are the real ones');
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
    assert.equal(s.players[1 - first].hp, HEALTH.normal);
    assert.equal(s.players[first].hp, HEALTH.normal + HEAD_START);
    assert.equal(s.swaps, SWAPS);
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

test('every match of four or more gives one more swap, again and again', () => {
  const four = ['WFFFECB', 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');
  let [, s] = hunt(four, 0, 7, calm(1));
  assert.equal(steps(s, 'clear')[0].groups[0][1].length, 4);
  assert.equal(s.swaps, SWAPS, 'it cost one and brought one');
  for (let i = 0; i < 12; i++) {
    const next = act({ ...clone(s), board: four }, { type: 'swap', a: 0, b: 7 }), large = steps(next, 'clear').filter((e) => e.groups.some(([, at]) => at.length > 3)).length;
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
  shuffle({ b, a }) { const [{ board }] = steps(a, 'shuffle'); assert.equal([...board].sort().join(''), [...b.board].sort().join('')); assert.notEqual(board, b.board); },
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
  blast({ e, a, foe, foe2 }) {
    assert.deepEqual(steps(a, 'hit').map((h) => [h.seat, h.n, h.why]), [[1, e.blast, 'arena']]);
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
  s.lastMove = { id: 'cinderpaw', k: 1, evolved: false, used: 0 };
  return s;
}
function prove(b, a, effects, m, cost = 0) {
  const me = b.players[0], me2 = a.players[0], foe = b.players[1], foe2 = a.players[1], hits = steps(a, 'hit').filter((h) => h.seat === 1 && h.why === 'move');
  for (const e of effects) PROOF[kindOf(e)]({ e, b, a, m, me, me2, foe, foe2, mon: me.team[m], mon2: me2.team[m], hits, cost });
}
/** On some boards new gems happen to match and bring the reward of the arena as well. Those are left out here. */
const still = (s) => !s.last.steps.some((e, i, all) => e.t === 'reward' && all[i - 1].t !== 'redeem') && s.turn === 0;

test('every effect has words, a proof in this file, and is used', () => {
  assert.deepEqual(Object.keys(PROOF).sort(), Object.keys(EFFECTS).sort());
  const used = new Set([...Object.values(ROSTER).flatMap((m) => [...m.moves.flatMap((x) => x.does), ...m.evolve]), ...Object.values(ARENAS).flatMap((a) => a.reward)].map(kindOf));
  assert.deepEqual([...used].sort(), Object.keys(EFFECTS).sort());
});

for (const id of IDS) {
  const { moves, evolve, names } = ROSTER[id];
  test(`${names[0]}: ${moves[0].name}, ${moves[1].name} and becoming ${names[1]}`, () => {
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
      assert.equal(next.players[0].team[0].evolved, true);
      if (!still(next)) continue;
      if (!evolve.some((e) => e.steal) && !steps(next, 'clear').length) assert.equal(next.players[0].berries, s.players[0].berries - EVOLVE_COST);
      if (!steps(next, 'swaps').length) assert.equal(next.swaps, s.swaps - 1);
      const after = clone(s); after.players[0].berries -= EVOLVE_COST; // berries are paid first
      if (evolve.some((e) => e.steal) && steps(next, 'clear').length) continue;
      prove(after, next, evolve, 0, 1);
      done++;
    }
    assert.equal(done, 4, 'evolving could be checked');
  });
}

test('every card says something, with its numbers', () => {
  for (const { moves, evolve } of Object.values(ROSTER)) {
    for (const list of [moves[0].does, moves[1].does, evolve]) {
      const text = wordsFor(list, { quick: moves[0].name });
      assert.match(text, /^[A-Z+\d]/);
      assert.doesNotMatch(text, /undefined|NaN|\[object/);
      assert.ok(text.length <= 62, `${text} (${text.length})`);
    }
  }
});

/** The hits a full text announces, one number each. */
function announced(text) {
  const many = text.match(/Hits (?:twice|(\d+) times) for (\d+) damage each/);
  if (many) return Array(Number(many[1] ?? 2)).fill(Number(many[2]));
  const one = text.match(/Deals (\d+) damage(?:[^.]*: (\d+) now)?/) ?? text.match(/Right now it heals \d+ and deals (\d+)/);
  return one ? [Number(one[2] ?? one[1])] : [];
}
/**
 * What happened between two states and is not in the text, by name. `who`: { mine, name } of the player who acted, as the reader sees it.
 * A kind of step that this does not know fails, so a new effect cannot slip through.
 */
function gaps(text, before, after, m, who) {
  const p = people(who.mine, who.name), was = before.players[before.turn], foe = before.players[1 - before.turn], missing = [];
  const need = (change, ...parts) => { if (!parts.every((x) => (x instanceof RegExp ? x.test(text) : text.includes(x)))) missing.push(change); };
  const hits = steps(after, 'hit').filter((h) => h.why === 'move');
  if (hits.length && String(announced(text)) !== String(hits.map((h) => h.n))) missing.push('damage');
  if (hits.length && !hits[0].block && foe.shield) need('past the shield', 'straight through a shield');
  const ahead = (n, own) => (n > 1 ? `each of ${own} next ${n} turns` : `${own} next turn`);
  const STATUS = {
    burning: (n) => need('burning', `on fire: ${after.players[1 - before.turn].burn} damage at the start of ${ahead(n, p.their)}`),
    slow: (n) => need('fewer swaps', `${p.Foe} `, `${n > 1 ? `${n} swaps` : '1 swap'} less in ${p.their} next turn${n > 1 ? ', but at least one' : ''}.`),
    haste: (n) => need('more swaps', `1 more swap in ${ahead(n, p.own)}`),
    held: (n) => need('moves frozen', `For ${n > 1 ? `${n} turns` : 'a turn'} ${p.foes} monsters cannot use any moves`),
    again: () => need('another turn', 'another one'),
    double: () => need('double gems', 'every gem counts twice', 'charge', 'berries', 'this turn ends'),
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
      if (e.by === 'match') return need('matches that follow', /matches, they count for|as if .* had matched them/);
      const taken = sum(e.groups.map((g) => g[1].length)), side = Math.sqrt(taken);
      need('gems taken', /^Takes .* off the board/m, e.by === 'area' ? `${side}×${side} square` : new RegExp(`\\b${taken}\\b`));
      if (e.gain.length) need('charge from the gems taken', `They charge ${p.your} monsters`);
      if (e.berries) need('berries from the gems taken', 'bring berries');
    },
    paint: (e) => need('gems turned', `Turns ${e.cells.length} random gems into`, e.gem === '*' ? 'match with any colour' : 'water'),
    ice: (e) => need('gems frozen', `Freezes ${e.cells.length} random gems until ${p.foes} next turn is over`, 'Nobody can swap a frozen gem'),
    shuffle: () => need('the board shuffled', 'Shuffles all gems'),
    status: (e) => STATUS[e.key](e.n),
    swaps: (e, i) => { if (after.last.steps[i - 1]?.t !== 'clear') need('swaps', new RegExp(`\\b${e.n} more swaps? this turn`)); },
    fill: () => need('charge topped up', 'Tops up this monster\'s charge until it can pay for either of its moves'),
    charge: (e) => need('charge for both', `Each of ${p.your} monsters gets ${sum(e.gain.filter((g) => g[0] === 0).map((g) => g[2]))} charge`),
    echo: (e) => need('which move is repeated', ROSTER[e.id].moves[e.k].name),
    fire() {}, evolve() {}, redeem() {}, reward() {},
  };
  after.last.steps.forEach((e, i) => { assert.ok(STEP[e.t], `the test does not know "${e.t}"`); STEP[e.t](e, i); });
  const [mon, mon2] = [was, after.players[before.turn]].map((x) => x.team[m]);
  for (const k of [0, 1]) if (JSON.stringify(effectsOf(mon, k)) !== JSON.stringify(effectsOf(mon2, k))) need('a move that has changed for good', /From now on .* hits|Every use makes it/);
  return [...new Set(missing)];
}
const READERS = [{ seat: 0, mine: true }, { seat: 0, mine: false, name: 'Ben' }];

test('the full text names everything that happens, for every move, every evolution and every reward', () => {
  const seen = new Set();
  for (const [id, how] of [...IDS.flatMap((id) => [[id, 0], [id, 1], [id, 'evolve']]), ...ARENA_IDS.map((arena) => ['snipkin', arena])]) for (const strong of [false, true]) {
    let done = 0;
    for (let i = 0; i < 60 && done < 3; i++) {
      const s = ring(id, `full ${id} ${how} ${i}`), me = s.players[0], action = typeof how === 'number' ? { type: 'fire', m: 0, k: how } : { type: 'evolve', m: 0 };
      if (typeof how === 'number') fill(s, 0, 0);
      if (how in ARENAS) { me.team[0].evolved = true; s.arena = how; }
      if (strong) { Object.assign(me, { next: 7, rage: 3 }); Object.assign(s.players[1], { hp: 900, max: 900, burning: 2, burn: 5 }); s.turns = RED_MOON; }
      const next = act(s, action);
      if (!still(next)) continue;
      done++;
      for (const who of READERS) {
        const { lines, title } = how === 'evolve' ? evolveCard(me.team[0], s, who) : how in ARENAS ? redeemCard(how, s, who) : moveCard(me.team[0], how, s, who), text = lines.join('\n');
        assert.doesNotMatch(text, /undefined|NaN|\[object|false|null/);
        assert.ok(lines.every((line) => /^[A-Z][^\n]*\.$/.test(line) && line.length <= 112), text);
        assert.deepEqual(gaps(text, s, next, 0, who), [], `${title}, ${who.mine ? 'mine' : 'theirs'}${strong ? ', with every bonus' : ''}:\n${text}`);
      }
      next.last.steps.forEach((e) => seen.add(e.t === 'status' ? e.key : e.t));
    }
    assert.ok(done, `${ROSTER[id].names[0]} ${how} could be checked`);
  }
  assert.deepEqual(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'clear', 'paint', 'ice', 'shuffle', 'swaps', 'fill', 'echo', 'redeem', 'reward', 'charge', 'burning', 'slow', 'haste', 'held', 'again', 'double', 'next', 'rage'].filter((x) => !seen.has(x)), [], 'all of these came up');
});

test('a text that keeps quiet about something is caught', () => {
  const s = fill(ring('voidling', 'quiet card'), 0, 0), [who] = READERS;
  const horizon = act(s, { type: 'fire', m: 0, k: 1 }), { lines } = moveCard(s.players[0].team[0], 1, s, who);
  assert.deepEqual(gaps('Deals 6 damage, plus 2 for every charge the enemy\'s monsters hold: 30 now.', s, horizon, 0, who).includes('charge lost'), true);
  assert.ok(gaps('6 damage, +2 per enemy charge', s, horizon, 0, who).includes('charge lost'), 'what the card of Event Horizon used to say');
  assert.deepEqual(gaps(lines.filter((x) => !x.includes('gone')).join('\n'), s, horizon, 0, who), ['charge lost']);
  const gulp = act(s, { type: 'fire', m: 0, k: 0 }), text = moveCard(s.players[0].team[0], 0, s, who).lines;
  assert.deepEqual(gaps(text.slice(0, 1).join('\n'), s, gulp, 0, who).slice(0, 1), ['charge from the gems taken']);
});

test('while choosing the full text is there too, without numbers of a battle', () => {
  for (const id of IDS) for (const card of [moveCard({ id }, 0, null, { mine: true }), moveCard({ id }, 1, null, { mine: true }), evolveCard({ id }, null, { mine: true })]) {
    assert.ok(card.title && card.lines.length && Object.keys(card.cost).length);
    assert.doesNotMatch(card.lines.join(' '), /undefined|NaN|\bnow\b(?! on)/);
  }
});

test('the card of an evolved monster says what evolving did, and what four berries bring now', () => {
  const figures = (text) => (text.match(/\d+/g) ?? []).map(Number);
  for (const id of IDS) for (const who of READERS) {
    const { moves: [quick], names: [, name], evolve } = ROSTER[id], s = arena([id, other(id)[0]], other(id, 3).slice(1), { arena: 'lava' }), mon = s.players[0].team[0], p = people(who.mine, who.name);
    const [will, ...none] = growCards(mon, s, who);
    assert.deepEqual([will.title, will.cost, will.swap, none], [name, { B: EVOLVE_COST }, 1, []]);
    mon.evolved = true;
    const [did, gets, ...more] = growCards(mon, s, who), text = did.lines.join(' ');
    assert.deepEqual([did.title, did.cost, did.swap, more], [name, undefined, undefined, []], 'what is done has no price any more');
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
    assert.deepEqual(growCards(later.players[0].team[0], later, who), [did, gets]);
  }
});

test('the card of the arena names its reward and both ways to it', () => {
  for (const id of ARENA_IDS) {
    const { title, lines } = arenaCard(id), text = lines.join(' ');
    assert.equal(title, ARENAS[id].name);
    assert.ok(text.startsWith(redeemCard(id, null, { mine: true }).lines[0]), text);
    assert.match(text, new RegExp(`match of ${REWARD_FROM} or more gems.*${EVOLVE_COST} berries and a swap`));
    assert.doesNotMatch(text, /undefined|NaN|\bnow\b/);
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

test('another turn after this one for every time it is paid, and no more than that', () => {
  let s = fill(arena(['tockling', 'finlet'], ['coilbit', 'nebkit']), 0, 0, 3);
  for (const paid of [1, 2, 3]) {
    s = act(s, { type: 'fire', m: 0, k: 1 });
    let left = act(s, { type: 'end' }), turns = 0;
    for (; left.turn === 0; turns++) { assert.equal(left.swaps, SWAPS); left = act(left, { type: 'end' }); }
    assert.equal(turns, paid);
  }
});

test('turning back works on the damage of the last turn only', () => {
  const s = arena(['tockling', 'finlet'], ['cinderpaw', 'nebkit']);
  s.players[0].team[0].charge.C = 9;
  assert.equal(canFire(s, 0, 0), false, 'nothing happened yet');
  fill(s, 1, 0);
  const hit = act(act(s, { type: 'end' }), { type: 'fire', m: 0, k: 0 }), mine = act(hit, { type: 'end' }), n = Math.min(ROSTER.tockling.moves[0].does[0].payback, ROSTER.cinderpaw.moves[0].does[0].hit);
  assert.equal(mine.turn, 0);
  const back = act(mine, { type: 'fire', m: 0, k: 0 });
  assert.equal(back.players[0].hp, mine.players[0].hp + n);
  assert.equal(back.players[1].hp, mine.players[1].hp - n);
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
  let s = fill(fill(arena(['voidling', 'beatkin'], ['coilbit', 'nebkit']), 0, 0), 0, 1, 4);
  const side = ROSTER.voidling.moves[0].does[0].n, times = (m, k, n) => Array.from({ length: n }, () => [m, k]);
  assert.equal(canFire(s, 1, 1), false, 'no attack yet that Encore could repeat');
  for (const [m, k] of [...times(0, 0, 2), ...times(1, 0, 1), ...times(1, 1, 2), ...times(0, 0, 1), ...times(1, 1, 1)]) {
    const before = clone(s), mon = before.players[0].team[m], { cost } = ROSTER[mon.id].moves[k];
    for (const [g, n] of Object.entries(cost)) mon.charge[g] = Math.max(mon.charge[g], n);
    s = act(before, { type: 'fire', m, k });
    assert.notEqual(s, before);
    assert.equal(s.turn, 0);
    assert.deepEqual(steps(s, 'echo').map((e) => [e.id, e.k]), m && k ? [['beatkin', 0]] : [], 'Gulp hurts nobody, so it is not what Encore repeats');
    assert.deepEqual(steps(s, 'clear').filter((e) => e.by === 'area').map((e) => sum(e.groups.map((x) => x[1].length))), m ? [] : [side ** 2]);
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

/** Bots that never save anything: whatever is ready goes off at once. `rank` says what goes first. */
const HASTY = { any: () => 0, feeding: ({ does: [e] }) => (e.clear || e.again ? 0 : e.echo ? 1 : 2) };
test('no turn goes on for ever, and nobody keeps the turn for ever, whoever plays with whom', () => {
  const rng = createRng('long turns'), goes = [];
  for (const [focus, health] of [['voidling', 'normal'], ['beatkin', 'long'], ['tockling', 'normal']]) for (const mate of IDS.filter((id) => id !== focus)) for (const rank of Object.values(HASTY)) {
    const [a, b] = rng.shuffle(IDS.filter((id) => id !== focus && id !== mate));
    let s = { ...setup({ seed: `long turn ${focus} ${mate}`, options: { health }, startingSeat: 1 }), offer: [a, focus, mate, b] }, moves = 0, turns = 1;
    for (const id of s.offer) s = reduce(s, { type: 'pick', id }, { seat: s.turn, now: 0 });
    while (!isOver(s)) {
      const mine = s.players[s.turn].team, ready = [0, 1].flatMap((m) => [0, 1].filter((k) => canFire(s, m, k)).map((k) => ({ type: 'fire', m, k, first: rank(ROSTER[mine[m].id].moves[k]) + rng.next() / 2 })));
      const action = ready.sort((x, y) => x.first - y.first)[0] ?? decide(s, () => 'quick', () => rng.next()), next = reduce(s, action, { seat: s.turn, now: 0 });
      assert.notEqual(next, s);
      if (action.type === 'fire') moves++;
      if (next.turn !== s.turn || isOver(next)) { goes.push([moves, turns, `${focus} and ${mate}`]); moves = 0; turns = 1; } else if (next.turns !== s.turns) turns++; // another turn right after this one is still the same go
      assert.ok(moves < 400 && turns < 60, `${focus} and ${mate} do not come to an end`);
      s = next;
    }
  }
  for (const [what, i, rare] of [['moves', 0, 40], ['turns in a row', 1, 6]]) {
    goes.sort((x, y) => y[i] - x[i]);
    const n = goes[Math.floor(goes.length / 100)][i];
    assert.ok(goes[0][i] > 1 && n <= rare, `one go in a hundred has ${n} ${what} or more, the longest ${goes.slice(0, 3).map((g) => `${g[i]} (${g[2]})`).join(', ')}`);
  }
});

test('double counts every gem of this turn twice', () => {
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { me: { double: 1 } }), next = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(steps(next, 'clear')[0].gain[0][2], 6);
  assert.equal(act(next, { type: 'end' }).players[0].double, 0);
});

test('an evolved monster gets the reward of the arena for four berries and a swap', () => {
  for (const at of ARENA_IDS) {
    let done = 0;
    for (let i = 0; i < 40 && done < 4; i++) {
      const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: at, seed: `redeem ${i}`, me: { hp: 60, berries: 5, next: 6, rage: 2 }, foe: { shield: 4 }, turns: RED_MOON });
      s.players[0].team[0].evolved = true;
      assert.deepEqual([canGrow(s, 0), canGrow(s, 1)], ['redeem', 'evolve']);
      const next = act(s, { type: 'evolve', m: 0 });
      assert.deepEqual(next.last.steps.slice(0, 2), [{ t: 'redeem', m: 0, id: 'snipkin' }, { t: 'reward' }]);
      if (!still(next)) continue;
      const came = steps(next, 'clear'), paid = clone(s); paid.players[0].berries -= EVOLVE_COST;
      assert.deepEqual([next.players[0].berries, next.swaps], [1 + came.reduce((n, e) => n + e.berries, 0), SWAPS - 1 + steps(next, 'swaps').length]);
      assert.equal(next.players[0].next, 6, 'no attack, so the bonus for the next one stays, and neither that nor the red moon changes the number');
      prove(paid, next, ARENAS[at].reward, 0);
      done++;
    }
    assert.equal(done, 4, at);
  }
  const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'lava', me: { berries: 4 } });
  s.players[0].team[0].evolved = true;
  assert.equal(canGrow({ ...clone(s), swaps: 0 }, 0), null, 'it takes a swap');
  s.players[0].berries = 3;
  assert.equal(canGrow(s, 0), null);
  assert.equal(act(s, { type: 'evolve', m: 0 }), s);
});

test('nobody can pay for a reward that would do nothing, and a match just brings none', () => {
  const { burn } = ARENAS.lava.reward[0];
  for (const [at, works, me, foe] of [['springs', false, { hp: 120, max: 120 }], ['springs', true, { hp: 119, max: 120 }], ['lava', true], ['lava', false, {}, { burning: 9, burn }], ['lava', true, {}, { burning: 9, burn: burn - 1 }], ['castle', true], ['crystals', true], ['aurora', true], ['swamp', true], ['swamp', false, {}, { slow: 1 }], ['swamp', true, {}, { slow: 1, haste: 2 }]]) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: at, me: { ...me, berries: 8 }, foe }), what = `${at} ${JSON.stringify([me, foe])}`;
    s.players[0].team[0].evolved = true;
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
    s.players[0].team[0].evolved = true;
    more.players[1].slow += ARENAS.swamp.reward[0].slow;
    assert.equal(canGrow(s, 0) === 'redeem', swapsOf(more) < swapsOf(s), `${slow} less and ${haste} turns with one more`);
  }
});

test('fire on top of fire: the turns are added, the stronger one counts, and the card says so before', () => {
  const { burn, turns } = ARENAS.lava.reward[0];
  for (const [had, strength, each, n] of [[0, 9, burn, turns], [2, burn + 1, burn + 1, turns + 2], [1, burn - 1, burn, turns + 1], [8, burn, burn, 9]]) {
    const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'lava', me: { berries: 4 }, foe: { burning: had, burn: strength } });
    s.players[0].team[0].evolved = true;
    const next = act(s, { type: 'evolve', m: 0 }), theirs = act(next, { type: 'end' });
    assert.deepEqual([next.players[1].burn, next.players[1].burning], [each, n]);
    assert.deepEqual([theirs.players[1].burning, next.players[1].hp - theirs.players[1].hp], [n - 1, each]);
    for (const who of READERS) { const p = people(who.mine, who.name); assert.deepEqual(redeemCard('lava', s, who).lines, [`Sets ${p.foe} on fire: ${each} damage at the start of each of ${p.their} next ${n} turns.`]); }
  }
});

test('the charge of the arena goes to both monsters, where each lacks the most', () => {
  const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'crystals', me: { berries: 4 } }), { full } = ROSTER.snipkin, n = ARENAS.crystals.reward[0].charge;
  fill(s, 0, 0, 7); s.players[0].team[0].evolved = true;
  s.players[0].team[0].charge.L -= n;
  const next = act(s, { type: 'evolve', m: 0 });
  assert.deepEqual(next.players[0].team.map((mon) => mon.charge), [{ W: 7 * full.W, L: 7 * full.L }, { W: n }]);
});

test('damage from the arena: shields take it, and it can end the match', () => {
  const at = (foe) => { const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { arena: 'castle', me: { berries: 4 }, foe }); s.players[0].team[0].evolved = true; return act(s, { type: 'evolve', m: 0 }); };
  const { blast } = ARENAS.castle.reward[1], blocked = at({ hp: 40, shield: blast + 3 }), end = at({ hp: blast });
  assert.deepEqual([blocked.players[1].hp, blocked.players[1].shield], [40, 3]);
  assert.equal(blocked.lastMove, null, 'nothing that Encore could repeat');
  assert.deepEqual([end.phase, end.winner, end.players[1].hp], ['over', 0, 0]);
  const [, matched] = hunt(row('WFFFFCB'), 0, 7, (x) => steps(x, 'reward').length === 1, { arena: 'castle', foe: { hp: 1 } });
  assert.deepEqual([matched.winner, matched.last.steps.at(-1).t], [0, 'hit'], 'nothing goes on after the end');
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

test('a hostile state becomes harmless, a real one stays as it is', () => {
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
    raw.players[0].berries = 9; raw.players[0].team[0].evolved = true;
    assert.equal(canGrow(raw, 0), null);
    assert.equal(steps(act(raw, { type: 'swap', a: 0, b: 7 }), 'clear')[0].groups[0][1].length, 5);
  }
  assert.doesNotMatch(JSON.stringify(clean), /<|constructor|__proto__/);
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
    for (const mon of p.team) { mon.used = n; mon.evolved = true; for (const g of Object.keys(mon.charge)) mon.charge[g] = n; }
  }
  return Object.assign(s, { swaps: n, lastMove: { id: 'voidling', k: 1, evolved: true, used: n } });
}
test('absurd numbers from the other page crash nothing, and nothing waits for them', () => {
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
  for (const p of s.players) Object.assign(p, { shield: 50, burning: 9, burn: 5, haste: 6, rage: 3, slow: 12, again: 20 });
  s.swaps = 140;
  s.log.at(-1).acts = Array.from({ length: 160 }, () => ({ kind: 'fire', id: 'voidling', k: 0 }));
  for (const action of [{ type: 'end' }, { type: 'swap', a: 0, b: 7 }, { type: 'fire', m: 0, k: 0 }]) {
    const next = reduce(s, action, { seat: 0, now: 0 }), clean = vetted(next);
    assert.deepEqual([clean.players, clean.swaps, clean.log], [next.players, next.swaps, next.log]);
  }
});

// ---------------------------------------------------------------- whole matches

const COMPARED = ['phase', 'turn', 'first', 'offer', 'arena', 'board', 'swaps', 'turns', 'winner', 'log', 'last'];

test('two thousand random matches all end, and both sides always agree', () => {
  let longest = 0, turns = 0;
  for (let g = 0; g < 2000; g++) {
    const rng = createRng(`random ${g}`), options = { health: ['short', 'short', 'normal', 'short', 'short', 'long'][g % 6] };
    let s = setup({ seed: `match ${g}`, options, startingSeat: g % 2 }), mirror = g % 25 === 0 ? clone(s) : null;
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
  assert.deepEqual(s.log.at(-1).acts[1], { kind: 'evolve', id: 'cinderpaw', heal: ROSTER.cinderpaw.evolve[0].max });
  const before = JSON.stringify(s.log);
  let t = clone(s); fill(t, 0, 0);
  t = act(t, { type: 'fire', m: 0, k: 0 });
  assert.equal(t.log.at(-1).acts[2].evolved, true);
  assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  const [hit, burn] = ROSTER.embercrow.moves[1].does;
  t = act(act(t, { type: 'fire', m: 1, k: 1 }), { type: 'end' });
  assert.deepEqual(t.log.at(-2).acts[3], { kind: 'fire', id: 'embercrow', k: 1, dmg: hit.hit + plus, signs: [['burning', burn.turns]] });
  assert.deepEqual(t.log.at(-1), { n: 2, seat: 1, gems: {}, acts: [], burn: burn.burn });
});

test('the history says what came from the arena: all rewards for matches of a turn in one row, and every one that was paid for', () => {
  const NUMBER = { heal: 'heal', blast: 'dmg', shield: 'shield' }; // everything else is a sign
  /** So many rewards in one row. What lasts says what it has come to: `all` of them since the enemy had nothing. */
  const shown = (at, n, all = n) => {
    const a = {}, signs = [];
    for (const e of ARENAS[at].reward) {
      const kind = kindOf(e);
      if (NUMBER[kind]) a[NUMBER[kind]] = n * e[kind];
      else signs.push(e.burn ? ['burning', Math.min(9, all * e.turns)] : e.slow ? ['slow', all * e.slow] : [kind, n * (e.n ?? 2 * e.charge)]); // charge for both monsters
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
    Object.assign(s.players[0], { berries: 8 }); s.players[0].team[1].evolved = true; s.swaps = 3; s.players[1].haste = 1;
    for (let i = 0; i < paid; i++) s = act(s, { type: 'evolve', m: 1 });
    assert.deepEqual(s.log.at(-1).acts, [{ kind: 'match', ...shown(at, 1) }, ...Array.from({ length: paid }, (_, i) => ({ kind: 'redeem', id: 'finlet', ...shown(at, 1, i + 2) }))], at);
    s = clone(s); Object.assign(s, { board: row('WFFFFCB'), swaps: 3 }); Object.assign(s.players[1], { burning: 0, slow: 0 });
    const before = JSON.stringify(s.log), more = act(s, { type: 'swap', a: 0, b: 7 }), n = steps(more, 'reward').length;
    assert.deepEqual(more.log.at(-1).acts[0], { kind: 'match', ...shown(at, 1 + n, n) }, `${at}: one row for all of them`);
    assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  }
});

test('the history adds up: over whole matches it holds all gems and all damage, and never grows without end', () => {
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
  assert.equal(wordsFor([{ hit: 6, times: 5 }], { extra: 3, twice: true }), '5 hits of 18');
  for (const turns of [5, RED_MOON]) for (const id of IDS) for (const k of [0, 1]) {
    const first = ROSTER[id].moves[k].does[0];
    if (!first.hit || first.plus || first.feast) continue;
    const s = fill(arena([id, other(id)[0]], IDS.filter((x) => x !== id).slice(2, 4), { turns, me: { next: 7, rage: 3 }, foe: { hp: 900, max: 900 } }), 0, 0);
    const words = wordsFor(effectsOf(s.players[0].team[0], k), { extra: 10, twice: turns >= RED_MOON }), n = Number(first.times ? words.match(/hits of (\d+)/)[1] : Number.parseInt(words, 10));
    const hits = steps(act(s, { type: 'fire', m: 0, k }), 'hit').filter((h) => h.why === 'move').map((h) => h.n);
    assert.deepEqual(hits, Array(first.times ?? 1).fill(n), `${id}: ${words}`);
  }
});

test('the guide: short pages with whole pictures of the real thing', async () => {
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
  assert.match(guide.map((p) => p.text).join(), new RegExp(`${HEAD_START} more health.*turn ${RED_MOON}`));
});

test('people who know what they are doing need a few dozen turns', () => {
  const lengths = [];
  for (let g = 0; g < 60; g++) {
    const rng = createRng(`bots ${g}`);
    let s = setup({ seed: `bots ${g}`, options: {}, startingSeat: g % 2 });
    while (!isOver(s)) { const next = reduce(s, decide(s, () => 'big', () => rng.next()), { seat: s.turn, now: 0 }); assert.notEqual(next, s); s = next; }
    lengths.push(s.turns);
  }
  lengths.sort((a, b) => a - b);
  assert.ok(lengths[30] >= 10 && lengths[30] <= 34, `the usual match has ${lengths[30]} turns`); // about 14, but rewards that lead to more moves make it shorter
  assert.ok(lengths.at(-1) < 90);
});
