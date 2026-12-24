import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { CELLS, COLOURS, H, PAIRS, W, canSwap, collapse, decode, encode, isDead, matches, matching, newBoard, swapped, swaps } from '../../js/games/monsters/board.js';
import { growCard, moveCard } from '../../js/games/monsters/about.js';
import { EFFECTS, kindOf, people, wordsFor } from '../../js/games/monsters/effects.js';
import { BERRY_ROOM, EVOLVE_COST, HEAD_START, HEALTH, MEAL, RED_MOON, SWAPS, canFire, canGrow, isOver, legal, pickOrder, reduce, setup } from '../../js/games/monsters/logic.js';
import { IDS, ROSTER, effectsOf } from '../../js/games/monsters/roster.js';
import { pastCard } from '../../js/games/monsters/signs.js';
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
  return s;
}
const fill = (s, seat, m) => { const mon = s.players[seat].team[m]; mon.charge = { ...ROSTER[mon.id].room }; return s; };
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

test('charge stops at what the dearer move costs, berries at their limit', () => {
  const s = arena(['kilnling', 'nebkit'], ['finlet', 'coilbit']);
  s.players[0].team[0].charge.F = ROSTER.kilnling.room.F - 1;
  const next = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(steps(next, 'clear')[0].gain[0][2], 1);
  assert.equal(next.players[0].team[0].charge.F, ROSTER.kilnling.room.F);
  const b = arena(['nebkit', 'coilbit'], ['finlet', 'cinderpaw'], { board: QUIET.replaceAll('F', '?').replaceAll('B', 'F').replaceAll('?', 'B'), me: { berries: BERRY_ROOM - 1 } });
  assert.equal(act(b, { type: 'swap', a: 0, b: 7 }).players[0].berries, BERRY_ROOM);
});

/** Plays the same swap on many boards until one gives what is wanted. */
function hunt(board, a, b, wanted, change = {}) {
  for (let i = 0; i < 400; i++) {
    const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { ...change, board, seed: `hunt ${i}` }), next = act(s, { type: 'swap', a, b });
    if (next !== s && wanted(next)) return [s, next];
  }
  throw new Error('no such board');
}
const calm = (n) => (s) => steps(s, 'clear').length === n;

test('four in a line give one more swap, but only once a turn', () => {
  const four = ['WFFFECB', 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');
  const [, s] = hunt(four, 0, 7, calm(1));
  assert.equal(steps(s, 'clear')[0].groups[0][1].length, 4);
  assert.equal(s.swaps, SWAPS);
  assert.equal(s.extra, true);
  const again = act({ ...clone(s), board: four }, { type: 'swap', a: 0, b: 7 });
  assert.equal(steps(again, 'swaps').length, 0);
  assert.equal(again.swaps, SWAPS - 1);
  const [, plain] = hunt(QUIET, 0, 7, calm(1));
  assert.equal(plain.swaps, SWAPS - 1);
});

test('five also heal 5, six also hurt the enemy', () => {
  const five = ['WFFFFCB', 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join(''), six = five.replace('WFFFFCB', 'WFFFFFB');
  const [, a] = hunt(five, 0, 7, calm(1), { me: { hp: 50 } });
  assert.equal(a.players[0].hp, 55);
  assert.equal(steps(a, 'hit').length, 0);
  const [before, b] = hunt(six, 0, 7, calm(1), { me: { hp: 50 } });
  assert.equal(b.players[0].hp, 55);
  assert.equal(b.players[1].hp, before.players[1].hp - 5);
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
    const s = arena(['tockling', 'cinderpaw'], ['finlet', 'coilbit'], { board, swaps: 1 });
    s.players[0].team[0].charge.C = 9; // Overtime does not touch the board
    const next = act(s, { type: 'fire', m: 0, k: 1 });
    assert.equal(steps(next, 'renew').length, board === DEAD ? 1 : 0);
    if (board === DEAD) assert.ok(matching(decode(next.board)).length >= 4); else assert.equal(next.board, plan);
  }
});

// ---------------------------------------------------------------- turns

test('the turn passes by itself when nothing is left to do, and stays while a move is ready', () => {
  const [, s] = hunt(QUIET, 0, 7, (x) => calm(1)(x), { swaps: 1 });
  assert.equal(s.turn, 1, 'three fire gems do not pay for anything');
  assert.equal(s.swaps, SWAPS);
  const ready = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { swaps: 1 });
  ready.players[0].team[0].charge.F = 3;
  const mine = act(ready, { type: 'swap', a: 0, b: 7 });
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
  rewind: ({ e, me, me2 }) => assert.equal(me2.hp, me.past.at(-1 - e.rewind)),
  clear({ e, b, a }) {
    const [step] = steps(a, 'clear'), cells = step.groups.flatMap(([, at]) => at).sort((x, y) => x - y), n = { column: H, bottom: W, rows: 2 * W, random: e.n, area: 9, colour: [...b.board].filter((c) => c === e.gem).length }[e.clear];
    assert.equal(step.by, e.clear);
    assert.equal(cells.length, n);
    assert.equal(new Set(cells).size, n);
    if (e.clear === 'column') assert.equal(new Set(cells.map((i) => i % W)).size, 1);
    if (e.clear === 'bottom') assert.ok(cells.every((i) => i >= CELLS - W));
    if (e.clear === 'rows') assert.deepEqual([...new Set(cells.map((i) => Math.floor(i / W)))].length, 2);
    if (e.clear === 'area') assert.equal(new Set(cells.map((i) => i % W)).size * new Set(cells.map((i) => Math.floor(i / W))).size, 9);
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
  steal({ e, me, me2, foe, foe2 }) { const n = e.steal === 'all' ? foe.berries : Math.min(e.steal, foe.berries); assert.deepEqual([me2.berries, foe2.berries], [Math.min(BERRY_ROOM, me.berries + n), foe.berries - n]); },
  drain({ e, foe, foe2 }) { const had = sum(foe.team[0].charge) + sum(foe.team[1].charge), has = sum(foe2.team[0].charge) + sum(foe2.team[1].charge); assert.equal(has, e.drain === 'all' ? 0 : had - e.drain); },
  slow: ({ e, foe2 }) => assert.equal(foe2.slow, e.slow),
  hold: ({ e, foe2 }) => assert.equal(foe2.held, e.hold),
  swaps: ({ e, b, a, cost }) => assert.equal(a.swaps, b.swaps - cost + e.swaps + (steps(a, 'swaps').length - 1)),
  haste: ({ e, me2 }) => assert.equal(me2.haste, e.haste),
  again: ({ me2 }) => assert.equal(me2.again, 1),
  next: ({ e, me2 }) => assert.equal(me2.next, e.next),
  rage: ({ e, me2 }) => assert.equal(me2.rage, e.rage),
  fill: ({ mon, mon2 }) => assert.deepEqual(mon2.charge, ROSTER[mon.id].room),
  repeat({ e, a, m }) {
    const s = clone(a), foe = s.players[1 - s.turn];
    s.players[s.turn].team[m].charge = { ...ROSTER[s.players[s.turn].team[m].id].room };
    foe.shield = 0;
    const next = act(s, { type: 'fire', m, k: 0 });
    assert.equal(steps(next, 'hit').filter((h) => h.why === 'move').length, e.repeat);
    assert.equal(foe.hp - next.players[1].hp, e.repeat * ROSTER[s.players[0].team[m].id].moves[0].does[0].hit);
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
/** On some boards new gems happen to match and add health or swaps of their own. Those are left out here. */
const still = (s) => !steps(s, 'heal').some((e) => e.n === 5) && !steps(s, 'hit').some((e) => e.why === 'match') && s.turn === 0;

test('every effect has words, a proof in this file, and is used', () => {
  assert.deepEqual(Object.keys(PROOF).sort(), Object.keys(EFFECTS).sort());
  const used = new Set(Object.values(ROSTER).flatMap((m) => [...m.moves.flatMap((x) => x.does), ...m.evolve]).map(kindOf));
  assert.deepEqual([...used].sort(), Object.keys(EFFECTS).sort());
});

for (const id of IDS) {
  const { moves, evolve, names } = ROSTER[id];
  test(`${names[0]}: ${moves[0].name}, ${moves[1].name} and becoming ${names[1]}`, () => {
    for (const k of [0, 1]) {
      const { cost } = moves[k], price = cost.any ?? sum(cost);
      let done = 0;
      for (let i = 0; i < 40 && done < 4; i++) {
        const s = fill(ring(id, `${id} ${k} ${i}`), 0, 0), mon = s.players[0].team[0];
        assert.ok(canFire(s, 0, k));
        const next = act(s, { type: 'fire', m: 0, k });
        assert.notEqual(next, s);
        if (!still(next)) continue;
        assert.equal(next.swaps, s.swaps + steps(next, 'swaps').length, 'a move costs no swap');
        if (!next.last.steps.some((e) => e.t === 'clear')) assert.equal(sum(next.players[0].team[0].charge), sum(mon.charge) - price);
        prove(s, next, moves[k].does, 0);
        // One gem short, and it cannot be used.
        const [g] = Object.keys(mon.charge), poor = clone(s);
        if (cost.any) { for (const c of COLOURS.slice(0, 3)) poor.players[0].team[0].charge[c] = 0; } else poor.players[0].team[0].charge[Object.keys(cost)[0] ?? g] = cost[Object.keys(cost)[0]] - 1;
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
  const many = text.match(/Hits (?:twice|(\d+) times) for (\d+) damage each/), first = Number(text.match(/The first hit deals (\d+) more/)?.[1] ?? 0);
  if (many) return Array.from({ length: Number(many[1] ?? 2) }, (_, i) => Number(many[2]) + (i ? 0 : first));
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
  const STATUS = {
    burning: (n) => need('burning', `on fire: ${after.players[1 - before.turn].burn} damage at the start of each of`, `next ${n} turns`),
    slow: (n) => need('fewer swaps', `${p.Foe} `, `${n} swap less in ${p.their} next turn`),
    haste: (n) => need('more swaps', `1 more swap in each of ${p.own} next ${n} turns`),
    held: (n) => need('moves frozen', `For ${n} turns ${p.foes} monsters cannot use any moves`),
    again: () => need('another turn', 'another one'),
    double: () => need('double gems', 'every gem counts twice', 'charge', 'berries', 'this turn ends'),
    next: (n) => need('the next attack', 'next attack', n ? String(n) : /includes/),
    rage: (n) => need('every attack', 'From now on', `${n - was.rage} more damage`),
  };
  const STEP = {
    hit: (e) => { if (e.why === 'self') need('own damage', `${p.You} ${p.take} ${e.n} damage`); },
    heal: (e) => need('healing', /[Hh]eals|health back to/, new RegExp(`\\b(${e.n}|${e.hp})\\b`)),
    max: (e) => need('a higher maximum', `Adds ${e.n} to ${p.your} health and to its maximum`),
    shield: (e) => need('shield', `Gives ${p.you} ${e.n} shield`),
    steal: (e) => need('berries stolen', /^Steals/m, `${p.foes} berries`, new RegExp(`\\b${e.n}\\b`)),
    drain: (e) => need('charge lost', /monsters lose .*charge|Then all of that charge is gone/, new RegExp(`all of that|\\b${sum(e.lost.map((l) => l[2]))}\\b`)),
    clear: (e) => {
      if (e.by === 'match') return need('matches that follow', /matches, they count for|as if .* had matched them/);
      need('gems taken', /^Takes .* off the board/m, e.by === 'area' ? '3×3' : new RegExp(`\\b${sum(e.groups.map((g) => g[1].length))}\\b`));
      if (e.gain.length) need('charge from the gems taken', `They charge ${p.your} monsters`);
      if (e.berries) need('berries from the gems taken', 'bring berries');
    },
    paint: (e) => need('gems turned', `Turns ${e.cells.length} random gems into`, e.gem === '*' ? 'match with any colour' : 'water'),
    ice: (e) => need('gems frozen', `Freezes ${e.cells.length} random gems until ${p.foes} next turn is over`, 'Nobody can swap a frozen gem'),
    shuffle: () => need('the board shuffled', 'Shuffles all gems'),
    status: (e) => STATUS[e.key](e.n),
    swaps: (e, i) => { if (after.last.steps[i - 1]?.t !== 'clear') need('swaps', `${e.n} more swaps this turn`); },
    fill: () => need('charge filled up', 'Fills this monster with charge'),
    echo: (e) => need('which move is repeated', ROSTER[e.id].moves[e.k].name),
    fire() {}, evolve() {},
  };
  after.last.steps.forEach((e, i) => { assert.ok(STEP[e.t], `the test does not know "${e.t}"`); STEP[e.t](e, i); });
  const [mon, mon2] = [was, after.players[before.turn]].map((x) => x.team[m]);
  for (const k of [0, 1]) if (JSON.stringify(effectsOf(mon, k)) !== JSON.stringify(effectsOf(mon2, k))) need('a move that has changed for good', /From now on .* hits|Every use makes it/);
  if (mon.spent !== mon2.spent) need('no second time this turn', 'once per turn');
  return [...new Set(missing)];
}
const READERS = [{ seat: 0, mine: true }, { seat: 0, mine: false, name: 'Ben' }];

test('the full text names everything that happens, for every move and every evolution', () => {
  const seen = new Set();
  for (const id of IDS) for (const how of [0, 1, 'evolve']) for (const strong of [false, true]) {
    let done = 0;
    for (let i = 0; i < 60 && done < 3; i++) {
      const s = ring(id, `full ${id} ${how} ${i}`), me = s.players[0], action = how === 'evolve' ? { type: 'evolve', m: 0 } : { type: 'fire', m: 0, k: how };
      if (how !== 'evolve') fill(s, 0, 0);
      if (strong) { Object.assign(me, { next: 7, rage: 3 }); s.turns = RED_MOON; }
      const next = act(s, action);
      if (!still(next)) continue;
      done++;
      for (const who of READERS) {
        const { lines, title } = how === 'evolve' ? growCard(me.team[0], s, who) : moveCard(me.team[0], how, s, who), text = lines.join('\n');
        assert.doesNotMatch(text, /undefined|NaN|\[object|false|null/);
        assert.ok(lines.every((line) => /^[A-Z][^\n]*\.$/.test(line) && line.length <= 112), text);
        assert.deepEqual(gaps(text, s, next, 0, who), [], `${title}, ${who.mine ? 'mine' : 'theirs'}${strong ? ', with every bonus' : ''}:\n${text}`);
      }
      next.last.steps.forEach((e) => seen.add(e.t === 'status' ? e.key : e.t));
    }
    assert.ok(done, `${ROSTER[id].names[0]} ${how} could be checked`);
  }
  assert.deepEqual(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'clear', 'paint', 'ice', 'shuffle', 'swaps', 'fill', 'echo', 'burning', 'slow', 'haste', 'held', 'again', 'double', 'next', 'rage'].filter((x) => !seen.has(x)), [], 'all of these came up');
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
  for (const id of IDS) for (const card of [moveCard({ id }, 0, null, { mine: true }), moveCard({ id }, 1, null, { mine: true }), growCard({ id }, null, { mine: true })]) {
    assert.ok(card.title && card.lines.length && Object.keys(card.cost).length);
    assert.doesNotMatch(card.lines.join(' '), /undefined|NaN|\bnow\b(?! on)/);
  }
});

// ---------------------------------------------------------------- effects that reach into later turns

test('a stronger next attack counts once, for the first hit, and lasting strength always', () => {
  const s = fill(fill(arena(['kilnling', 'sporling'], ['coilbit', 'nebkit']), 0, 0), 0, 1), { next: plus } = ROSTER.kilnling.moves[0].does[0], hit = ROSTER.sporling.moves[1].does[0];
  const stoked = act(s, { type: 'fire', m: 0, k: 0 });
  assert.equal(stoked.players[0].next, plus);
  const struck = act(stoked, { type: 'fire', m: 1, k: 1 });
  assert.deepEqual(steps(struck, 'hit').map((h) => h.n), [hit.hit + plus, ...Array(hit.times - 1).fill(hit.hit)]);
  assert.equal(struck.players[0].next, 0);
  const angry = clone(s); angry.players[0].rage = 3;
  assert.equal(steps(act(angry, { type: 'fire', m: 1, k: 0 }), 'hit')[0].n, ROSTER.sporling.moves[0].does[0].hit + 3);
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

test('one swap fewer, two turns with one more', () => {
  const slow = act(act(fill(arena(['inkpip', 'finlet'], ['coilbit', 'nebkit']), 0, 0), { type: 'fire', m: 0, k: 1 }), { type: 'end' });
  assert.equal(slow.turn, 1);
  assert.equal(slow.swaps, SWAPS - 1);
  assert.equal(act(act(slow, { type: 'end' }), { type: 'end' }).swaps, SWAPS, 'only once');
  let fast = act(fill(arena(['voltray', 'finlet'], ['coilbit', 'nebkit']), 0, 0), { type: 'fire', m: 0, k: 1 });
  const swapsOfMine = [];
  for (let i = 0; i < 4; i++) { fast = act(act(fast, { type: 'end' }), { type: 'end' }); swapsOfMine.push(fast.swaps); }
  assert.deepEqual(swapsOfMine, [SWAPS + 1, SWAPS + 1, SWAPS, SWAPS]);
});

test('ice lasts for the enemy turn, frozen moves for two', () => {
  const s = fill(arena(['narlet', 'finlet'], ['coilbit', 'nebkit']), 0, 0), iced = act(s, { type: 'fire', m: 0, k: 0 });
  const n = (x) => x.board.replace(/[^a-z]/g, '').length;
  assert.equal(n(iced), ROSTER.narlet.moves[0].does[1].freeze);
  const theirs = act(iced, { type: 'end' });
  assert.equal(n(theirs), n(iced));
  assert.equal(n(act(theirs, { type: 'end' })), 0);

  const e = arena(['narlet', 'finlet'], ['coilbit', 'nebkit'], { me: { berries: 4 } });
  fill(e, 1, 0);
  let held = act(e, { type: 'evolve', m: 0 });
  for (let i = 0; i < 2; i++) {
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

test('another turn after this one, and no more than that', () => {
  const s = fill(arena(['tockling', 'finlet'], ['coilbit', 'nebkit']), 0, 0);
  const again = act(act(s, { type: 'fire', m: 0, k: 1 }), { type: 'end' });
  assert.equal(again.turn, 0);
  assert.equal(again.swaps, SWAPS);
  assert.equal(act(again, { type: 'end' }).turn, 1);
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

test('a move that grows with use, and one that repeats whatever came last', () => {
  let s = arena(['beatkin', 'finlet'], ['cinderpaw', 'nebkit']);
  const { hit, grow } = ROSTER.beatkin.moves[0].does[0], dealt = [];
  for (let i = 0; i < 3; i++) { s = clone(s); s.players[0].team[0].charge.E = 3; s = act(s, { type: 'fire', m: 0, k: 0 }); dealt.push(steps(s, 'hit')[0].n); }
  assert.deepEqual(dealt, [hit, hit + grow, hit + 2 * grow]);
  s = fill(clone(s), 0, 0);
  const echo = act(s, { type: 'fire', m: 0, k: 1 });
  assert.equal(steps(echo, 'hit')[0].n, hit + 2 * grow, 'as strong as it was');
  assert.deepEqual(echo.lastMove, s.lastMove, 'an echo is not a move of its own');
  const nothing = fill(arena(['beatkin', 'finlet'], ['cinderpaw', 'nebkit']), 0, 0);
  assert.equal(canFire(nothing, 0, 1), false, 'there is nothing to repeat yet');
});

test('a move that can bring back its own price works once per turn', () => {
  const full = (s) => fill(fill(clone(s), 0, 0), 0, 1), [who] = READERS, about = (x, m, k) => moveCard(x.players[0].team[m], k, x, who).lines.at(-1);
  assert.deepEqual(IDS.flatMap((id) => ROSTER[id].moves.filter((x) => x.once).map((x) => x.name)), ['Encore', 'Gulp']);
  const s = full(arena(['voidling', 'beatkin'], ['coilbit', 'nebkit'], { me: { again: 1 } }));
  assert.equal(about(s, 0, 0), 'It works once per turn.');
  const eaten = full(act(s, { type: 'fire', m: 0, k: 0 }));
  assert.equal(canFire(eaten, 0, 0), false);
  assert.equal(act(eaten, { type: 'fire', m: 0, k: 0 }), eaten);
  assert.match(about(eaten, 0, 0), /has been used in this one/);
  assert.ok(canFire(eaten, 0, 1) && canFire(eaten, 1, 0), 'every other move does not care');
  const echoed = full(act(eaten, { type: 'fire', m: 1, k: 1 }));
  assert.deepEqual(steps(echoed, 'echo').map((e) => e.id), ['voidling'], 'Encore can gulp, too');
  assert.deepEqual([canFire(echoed, 0, 0), canFire(echoed, 1, 1), canFire(echoed, 1, 0)], [false, false, true], 'but only once');
  const next = act(echoed, { type: 'end' });
  assert.ok(next.turn === 0 && canFire(next, 0, 0) && canFire(next, 1, 1), 'another turn brings them back');
  assert.deepEqual(act(echoed, { type: 'end' }).players[0].team.map((m) => m.spent), [0, 0]);
});

test('no turn goes on for ever, not even with the two that feed each other', () => {
  const rng = createRng('long turns');
  let most = 0;
  for (let g = 0; g < 160; g++) {
    let s = setup({ seed: `long turn ${g}`, options: {}, startingSeat: 1 }), fires = 0;
    if (g % 2) { // Encore repeats what brings the most gems
      const partner = g % 4 === 1 ? 'voidling' : 'twigator', [a, b] = rng.shuffle(IDS.filter((id) => id !== partner && id !== 'beatkin')).slice(0, 2);
      s = { ...s, offer: [a, partner, 'beatkin', b] };
      for (const id of s.offer) s = reduce(s, { type: 'pick', id }, { seat: s.turn, now: 0 });
    }
    const style = Object.fromEntries(IDS.map((id) => [id, rng.pick(['quick', 'big'])]));
    while (!isOver(s)) {
      const action = decide(s, (id) => style[id], () => rng.next()), next = reduce(s, action, { seat: s.turn, now: 0 });
      fires = next.turns === s.turns ? fires + (action.type === 'fire') : 0;
      most = Math.max(most, fires);
      s = next;
    }
  }
  assert.ok(most >= 3 && most <= 10, `${most} moves in one turn`);
});

test('double counts every gem of this turn twice', () => {
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { me: { double: 1 } }), next = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(steps(next, 'clear')[0].gain[0][2], 6);
  assert.equal(act(next, { type: 'end' }).players[0].double, 0);
});

test('an evolved monster eats four berries for charge', () => {
  const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { me: { berries: 5 } });
  s.players[0].team[0].evolved = true;
  assert.equal(canGrow(s, 0), 'eat'); assert.equal(canGrow(s, 1), 'evolve');
  const next = act(s, { type: 'evolve', m: 0 });
  assert.equal(sum(next.players[0].team[0].charge), MEAL);
  assert.deepEqual([next.players[0].berries, next.swaps], [1, SWAPS - 1]);
  assert.equal(canGrow(fill(clone(s), 0, 0), 0), null, 'not when it is full');
  assert.equal(canGrow({ ...clone(s), swaps: 0 }, 1), null, 'it takes a swap');
  assert.equal(canGrow(arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { me: { berries: 3 } }), 0), null);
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
  assert.doesNotMatch(JSON.stringify(clean), /<|constructor|__proto__/);
  assert.equal(clean.board.length, CELLS);
  assert.ok(clean.players.every((p) => p.team.length === 2 && Number.isInteger(p.hp)));
  assert.equal(clean.last.steps.length, 3);
  const log = vetted({ ...real, log: [
    { n: evil, seat: evil, burn: evil, gems: { F: 3, W: evil, [evil]: 4 }, acts: [{ kind: 'fire', id: evil, k: 0 }, { kind: evil, id: 'finlet' }, null, { kind: 'fire', id: 'finlet', k: evil, evolved: evil, dmg: 9, heal: evil, signs: [[evil, 1], ['burning', evil], ['steal', 2], ['drain', 0], ['steal', -1], ['ice', 1e9], ['__proto__', 1], 7] }] }, evil, null, ...Array(500).fill({ n: 1 }),
  ] }).log;
  assert.equal(log.length, 60);
  assert.deepEqual(log[0], { n: 0, seat: 0, burn: 0, gems: { F: 3 }, acts: [{ kind: 'fire', id: 'finlet', k: 0, dmg: 9, signs: [['steal', 2]] }] }); // a sign with nothing in it would have no picture
  assert.deepEqual(log[1], { n: 0, seat: 0, gems: {}, acts: [] });
});

// ---------------------------------------------------------------- whole matches

const COMPARED = ['phase', 'turn', 'first', 'offer', 'board', 'swaps', 'turns', 'winner', 'log', 'last'];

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
          assert.ok(p.hp >= 0 && p.hp <= p.max && p.shield >= 0 && p.berries >= 0 && p.berries <= BERRY_ROOM);
          for (const m of p.team) for (const [c, n] of Object.entries(m.charge)) assert.ok(n >= 0 && n <= ROSTER[m.id].room[c]);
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
  assert.deepEqual(s.log.at(-1).acts, [{ kind: 'fire', id: 'cinderpaw', k: 0, dmg: ROSTER.cinderpaw.moves[0].does[0].hit }]);
  s = act(s, { type: 'evolve', m: 0 });
  assert.deepEqual(s.log.at(-1).acts[1], { kind: 'evolve', id: 'cinderpaw', heal: 30 });
  const before = JSON.stringify(s.log);
  let t = clone(s); fill(t, 0, 0);
  t = act(t, { type: 'fire', m: 0, k: 0 });
  assert.equal(t.log.at(-1).acts[2].evolved, true);
  assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  const [hit, burn] = ROSTER.embercrow.moves[1].does;
  t = act(act(t, { type: 'fire', m: 1, k: 1 }), { type: 'end' });
  assert.deepEqual(t.log.at(-2).acts[3], { kind: 'fire', id: 'embercrow', k: 1, dmg: hit.hit, signs: [['burning', burn.turns]] });
  assert.deepEqual(t.log.at(-1), { n: 2, seat: 1, gems: {}, acts: [], burn: burn.burn });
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

test('a card always shows the damage that counts right now', () => {
  assert.equal(wordsFor([{ hit: 8 }], { extra: 7 }), '15 damage');
  assert.equal(wordsFor([{ hit: 8 }], { extra: 7, twice: true }), '30 damage');
  assert.equal(wordsFor([{ hit: 6, times: 5 }], { extra: 3, twice: true }), '5 hits of 12, the first +6');
  assert.equal(wordsFor([{ hit: 8 }, { hit: 8 }], { extra: 7 }), '15 damage, 8 damage', 'the bonus counts once');
  for (const turns of [5, RED_MOON]) for (const id of IDS) for (const k of [0, 1]) {
    const first = ROSTER[id].moves[k].does[0];
    if (!first.hit || first.plus || first.feast) continue;
    const s = fill(arena([id, other(id)[0]], IDS.filter((x) => x !== id).slice(2, 4), { turns, me: { next: 7, rage: 3 }, foe: { hp: 900, max: 900 } }), 0, 0);
    const words = wordsFor(effectsOf(s.players[0].team[0], k), { extra: 10, twice: turns >= RED_MOON }), [n, more = 0] = first.times ? words.match(/hits of (\d+), the first \+(\d+)/).slice(1).map(Number) : [Number.parseInt(words, 10)];
    assert.equal(steps(act(s, { type: 'fire', m: 0, k }), 'hit')[0].n, n + more, `${id}: ${words}`);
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
  assert.ok(lengths[30] >= 14 && lengths[30] <= 34, `the usual match has ${lengths[30]} turns`);
  assert.ok(lengths.at(-1) < 90);
});
