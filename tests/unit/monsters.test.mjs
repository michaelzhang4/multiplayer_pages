import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { CELLS, COLOURS, GEMS, GEM_NAMES, H, PAIRS, W, canSwap, collapse, decode, encode, isDead, matches, matching, newBoard, swapped, swaps } from '../../js/games/monsters/board.js';
import { allCards, arenaCard, arenaLine, berryCard, bonuses, evolveCard, growCards, hasLine, lastCard, moveCard, moveLine, nextLine, startLine, stingOf } from '../../js/games/monsters/about.js';
import { ARENAS, ARENA_IDS, keepsCharge, powerOf } from '../../js/games/monsters/arenas.js';
import { SIGNS } from '../../js/games/monsters/art.js';
import { ALWAYS, EFFECTS, attacks, kindOf, people, pile, times, wordsFor } from '../../js/games/monsters/effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, HEALTH, LARGE, RED_MOON, START_SWAPS, STATUS, SWAPS, USES, canFire, canGrow, grown, isOver, legal, matchesLeft, mostOf, pickOrder, reduce, setup } from '../../js/games/monsters/logic.js';
import { heap } from '../../js/games/monsters/piles.js';
import { IDS, LAST_FORM, ROSTER, askOf, effectsOf, everyOf, movesOf, roomOf, storeOf } from '../../js/games/monsters/roster.js';
import { pastCard, signsOf } from '../../js/games/monsters/signs.js';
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

test('every arena has a name and a power of a kind of its own, twice as much of it for five or more, and it is never one-sided', () => {
  assert.equal(ARENA_IDS.length, 6);
  const same = (pick) => new Set(ARENA_IDS.map(pick)).size;
  assert.deepEqual([same((id) => ARENAS[id].name), same((id) => ARENAS[id].power.name), same((id) => signsOf(ARENAS[id].power.four)[0][0])], Array(3).fill(ARENA_IDS.length));
  for (const id of ARENA_IDS) {
    const { name, power: { four: [four, ...more], five: [five, ...none] }, keeps = 1 } = ARENAS[id], of = (e) => e.n ?? e.charge;
    assert.deepEqual([more, none, kindOf(four), { ...four, n: 0, charge: 0 }], [[], [], kindOf(five), { ...five, n: 0, charge: 0 }], `${name} does one thing`);
    assert.equal(of(five), 2 * of(four), `${name}: twice as much`);
    assert.ok(['clear', 'paint', 'charge'].includes(kindOf(four)), `${name}: gems and charge are for every monster, health and shields only for some`);
    assert.deepEqual([keepsCharge(id), [LARGE - 1, LARGE, LARGE + 1, LARGE + 2, 42].map((n) => powerOf(id, n))], [keeps, [[], [four], [five], [five], [five]]]);
    for (const e of [four, five]) { const [[, text]] = signsOf([e]); assert.equal(Number(text.replace(/\D/g, '') || 1), of(e), 'the number beside the sign is the real one'); }
  }
  for (const odd of [undefined, null, 'constructor', '__proto__', 7, {}, ['lava']]) assert.deepEqual([powerOf(odd, 5), keepsCharge(odd)], [[], 1]);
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
    // Whoever starts is ahead. That is why it has fewer swaps in the very first turn, and both have the same health.
    for (const p of s.players) assert.deepEqual([p.hp, p.max], [HEALTH.normal, HEALTH.normal]);
    const second = act(s, { type: 'end' });
    assert.deepEqual([s, second, act(second, { type: 'end' })].map((x) => [x.swaps, steps(x, 'turn')[0].swaps]), [[START_SWAPS, START_SWAPS], [SWAPS, SWAPS], [SWAPS, SWAPS]]);
  }
  assert.ok(START_SWAPS > 0 && START_SWAPS <= SWAPS);
  for (const [mine, who] of [[true, 'You start'], [false, 'Ben starts']]) {
    const [title, words] = startLine(mine, 'Ben');
    assert.equal(title, who);
    assert.equal(/with (\d+) swaps?\b/.exec(words)?.[1], START_SWAPS < SWAPS ? String(START_SWAPS) : undefined);
  }
});

test('the option sets the health, the same for both and in every arena, and nonsense means normal', () => {
  const hp = (health, arena) => setup({ seed: 1, options: { health, arena }, startingSeat: 0 }).players.map((p) => p.hp);
  assert.ok(HEALTH.short < HEALTH.normal && HEALTH.normal < HEALTH.long);
  for (const at of ARENA_IDS) for (const [health, n] of Object.entries(HEALTH)) assert.deepEqual(hp(health, at), [n, n]);
  for (const odd of [undefined, 'constructor', 7, null]) assert.deepEqual(hp(odd), [HEALTH.normal, HEALTH.normal]);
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
  const { cost, does: [{ hit }] } = ROSTER.coilbit.moves[0];
  let s = arena(['coilbit', 'cinderpaw'], ['finlet', 'nebkit']);
  const often = Math.min(USES, 3), left = cost.E - 1;
  s.players[0].team[0].charge.E = often * cost.E + left;
  for (let n = often - 1; n >= 0; n--) {
    const { hp } = s.players[1];
    s = act(s, { type: 'fire', m: 0, k: 0 });
    assert.deepEqual([s.players[0].team[0].charge.E, hp - s.players[1].hp, s.turn, s.swaps], [n * cost.E + left, hit, 0, SWAPS]);
  }
  const fresh = clone(s); fresh.players[0].team[0].fired = [0, 0];
  assert.equal(act(fresh, { type: 'fire', m: 0, k: 0 }), fresh, 'one gem less is not enough');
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
  let [, s] = hunt(FOUR, 0, 7, calm(1), { arena: 'crystals' });
  assert.equal(steps(s, 'clear')[0].groups[0][1].length, 4);
  assert.equal(s.swaps, SWAPS, 'it cost one and brought one');
  for (let i = 0; i < 12; i++) {
    const next = act({ ...clone(s), board: FOUR }, { type: 'swap', a: 0, b: 7 }), large = steps(next, 'clear').filter((e) => e.groups.some(([, at]) => at.length >= LARGE)).length;
    assert.ok(large >= 1 && next.turn === 0);
    assert.equal(steps(next, 'swaps').length, large);
    assert.equal(next.swaps, s.swaps - 1 + large);
    s = next;
  }
  const [, plain] = hunt(QUIET, 0, 7, calm(1));
  assert.equal(plain.swaps, SWAPS - 1);
});

const row = (top) => [top, 'FLECWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');
/** The same swap makes a match of so many gems in the top row, from its left end on. */
const LINES = { 3: row('WFFLECB'), 4: row('WFFFECB'), 5: row('WFFFFCB'), 6: row('WFFFFFB') };
const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i)), byNumber = (list) => [...list].sort((x, y) => x - y);
const cellsOf = (e) => byNumber(e.groups.flatMap(([, at]) => at)), LINE = { springs: (i) => i % W, castle: (i) => Math.floor(i / W) };
/** The cells an arena collects for a match at that place, straight from what the players are told. For five or more there is as much again somewhere else: `rest`. */
const AREA = {
  springs: (at) => range(CELLS).filter((i) => LINE.springs(i) === LINE.springs(at)),
  castle: (at) => range(CELLS).filter((i) => LINE.castle(i) === LINE.castle(at)),
  lava: (at) => { const x = Math.max(0, Math.min(W - 3, (at % W) - 1)), y = Math.max(0, Math.min(H - 3, Math.floor(at / W) - 1)); return range(9, (i) => (y + Math.floor(i / 3)) * W + x + (i % 3)); },
};
/** What the arena did after step `i`, which has set it off: exactly what it is there for, on the board that was there, and marked as its own. */
function proveArena(before, s, i) {
  const all = s.last.steps, { at, size } = all[i], n = size > LARGE ? 2 : 1, e = all[i + 1], board = all.slice(0, i).findLast((x) => x.board).board, said = `${s.arena}, ${size} gems at ${at}`;
  const [gem] = all.slice(0, i).findLast((x) => x.t === 'clear').groups.find(([, cells]) => cells.includes(at) && cells.length === size) ?? [];
  assert.ok(gem, `${said}: there was such a match`);
  assert.equal(e.arena, true, said);
  if (s.arena === 'crystals') { assert.deepEqual([e.t, ...[0, 1].map((m) => sum(e.gain.filter((g) => g[0] === m).map((g) => g[2])))], ['charge', 2 * n, 2 * n], said); return gem; }
  if (s.arena === 'aurora' || s.arena === 'swamp') {
    const [to, many] = s.arena === 'aurora' ? ['*', n] : [gem, 3 * n];
    assert.deepEqual([e.t, e.gem, e.cells.length], ['paint', to, many], said);
    for (const c of range(CELLS)) assert.equal(e.board[c], e.cells.includes(c) ? to : board[c], said);
    for (const c of e.cells) assert.ok(![to, '*'].includes(board[c].toUpperCase()), `${said}: only gems that were something else`);
    return gem;
  }
  const got = cellsOf(e), area = AREA[s.arena](at), rest = got.filter((c) => !area.includes(c));
  assert.deepEqual([e.t, e.by], ['clear', { springs: 'columns', lava: 'blast', castle: 'rows' }[s.arena]], said);
  assert.ok(area.every((c) => got.includes(c)), said);
  if (n === 1) assert.deepEqual(rest, [], said);
  else if (s.arena !== 'lava') assert.deepEqual([rest.length, new Set(rest.map(LINE[s.arena])).size], [area.length, 1], `${said}: another whole one`);
  else { // the second one is a square of its own, and shares as few gems with the first one as the board allows: at most the one in the corner
    const squares = [...new Set(range(CELLS, (i) => String(AREA.lava(i))))].map((x) => x.split(',').map(Number)), shared = (x) => x.filter((c) => area.includes(c)).length, least = Math.min(...squares.map(shared));
    assert.ok(least <= 1 && squares.some((x) => shared(x) === least && rest.every((c) => x.includes(c)) && x.every((c) => got.includes(c))), said);
    assert.equal(rest.length, 9 - least, said);
  }
  for (const [g, cells] of e.groups) for (const c of cells) assert.equal(board[c].toUpperCase(), g, 'and each gem counts as what it was');
  return gem;
}

test('a match of four sets off the arena, and a larger one twice as much of it, with one more swap each time', () => {
  for (const arena of ARENA_IDS) for (const n of [3, 4, 5, 6]) {
    const [before, s] = hunt(LINES[n], 0, 7, (x) => steps(x, 'power').length === (n < LARGE ? 0 : 1) && x.turn === 0, { arena }), kinds = s.last.steps.map((e) => e.t), what = `${arena}: ${n} gems`;
    assert.deepEqual(steps(s, 'clear')[0].groups, [['F', range(n)]], what);
    if (n < LARGE) { assert.deepEqual([steps(s, 'swaps'), s.last.steps.filter((e) => e.arena), s.swaps], [[], [], SWAPS - 1], what); continue; }
    assert.deepEqual([kinds.slice(0, 4), s.last.steps[3]], [['swap', 'clear', 'swaps', 'power'], { t: 'power', at: 0, size: n }], what);
    assert.equal(s.swaps, SWAPS, `${what}: the swap is back`);
    assert.equal(proveArena(before, s, 3), 'F');
    assert.equal(s.last.steps.filter((e) => e.arena).length, 1, `${what}: once, and that is all of it`);
    assert.deepEqual([s.players[0].hp, s.players[0].shield, s.players[1]], [before.players[0].hp, 0, before.players[1]], `${what}: nothing happens to anybody's health`);
    assert.equal(matches(decode(s.board)).length, 0);
  }
});

test('the second column and the second row are anywhere, but never the same one twice', () => {
  for (const [at, most] of [['springs', W], ['castle', H]]) for (const top of [5, 6]) {
    const seen = Array(most).fill(0);
    for (let i = 0; i < 400; i++) {
      const s = act(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { arena: at, board: LINES[top], seed: `second ${i}` }), { type: 'swap', a: 0, b: 7 }), e = s.last.steps.find((x) => x.arena), own = LINE[at](s.last.steps.find((x) => x.t === 'power').at);
      for (const line of new Set(cellsOf(e).map(LINE[at]))) if (line !== own) seen[line]++;
      assert.equal(own, 0);
    }
    assert.equal(seen[0], 0);
    assert.equal(sum(seen), 400, 'one more each time');
    for (const n of seen.slice(1)) assert.ok(Math.abs(n - 400 / (most - 1)) < 4.5 * Math.sqrt(400 / (most - 1)), `${at}: each of them about as often: ${seen}`);
  }
});

test('it happens where the gem was moved to, in the middle of a match that fell into place, and for the largest match alone', () => {
  const rng = createRng('places'), seen = { moved: 0, fallen: 0, many: 0 };
  for (let g = 0; g < 900; g++) {
    const at = ARENA_IDS[g % ARENA_IDS.length], s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { arena: at, board: encode(newBoard(() => rng.int(6))), seed: `place ${g}` });
    const cells = decode(s.board), large = matching(cells).filter(([a, b]) => matches(swapped(cells, a, b)).some((x) => x.cells.length >= LARGE));
    if (!large.length) continue;
    const [a, b] = rng.pick(large), [from, to] = rng.int(2) ? [a, b] : [b, a], next = act(s, { type: 'swap', a: from, b: to }), all = next.last.steps;
    let first = true;
    for (const [i, e] of all.entries()) {
      if (e.t !== 'clear' || e.by !== 'match') continue;
      const most = Math.max(...e.groups.map(([, x]) => x.length));
      if (most < LARGE) { assert.notEqual(all[i + 1]?.t, 'power'); first = false; continue; }
      assert.deepEqual([all[i + 1].t, all[i + 1].n, all[i + 2].t, all[i + 2].size], ['swaps', 1, 'power', most], 'one swap and one power, however many match at once');
      proveArena(s, next, i + 2);
      const [, group] = e.groups.filter(([, x]) => x.length === most).sort((x, y) => x[1][0] - y[1][0])[0], moved = first ? [to, from].find((x) => group.includes(x)) : undefined;
      assert.equal(all[i + 2].at, moved ?? group[group.length >> 1]);
      seen[moved === undefined ? 'fallen' : 'moved']++;
      seen.many += e.groups.filter(([, x]) => x.length >= LARGE).length > 1;
      first = false;
    }
  }
  assert.ok(seen.moved > 100 && seen.fallen > 30 && seen.many > 0, JSON.stringify(seen));
  // Four fire gems and five water gems with one swap: the five count, wherever the hand has put which gem.
  const both = ['FFWFLEC', 'WWFWWLE', ...QUIET.match(/.{7}/g).slice(2)].join('');
  for (const [a, b] of [[2, 9], [9, 2]]) {
    const next = act(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit'], { arena: 'swamp', board: both }), { type: 'swap', a, b }), [, clear, swap, power, paint] = next.last.steps;
    assert.deepEqual([clear.groups, swap.t, swap.n, power, paint.t, paint.gem, paint.cells.length], [[['F', [0, 1, 2, 3]], ['W', [7, 8, 9, 10, 11]]], 'swaps', 1, { t: 'power', at: 9, size: 5 }, 'paint', 'W', 6]);
  }
});

test('two large matches one after the other set it off twice', () => {
  // Five fire gems below each other vanish, and the drop on top of them falls right between four others.
  const [before, s] = hunt('LECWBLE ECLFEBC CLBFCEL BEFLBCE LCEFLBC EWWFWWB'.replaceAll(' ', ''), 23, 24, calm(2), { arena: 'crystals', mine: ['snipkin', 'finlet'] });
  assert.deepEqual(steps(s, 'clear').map((e) => [e.groups[0][0], e.groups[0][1].length]), [['F', 5], ['W', 5]]);
  assert.deepEqual([steps(s, 'power').map((e) => e.size), s.swaps], [[5, 5], SWAPS + 1]);
  const { full } = ROSTER.snipkin, [{ charge: got }, { charge: { W: drops } }] = s.players[0].team;
  assert.deepEqual([got.W + got.L, drops, before.players[0].team[0].charge], [5 + 8, 5 + 8, { W: 0, L: 0 }], 'five gems, and twice four charge');
  assert.ok(Math.abs(got.W / full.W - got.L / full.L) <= 1, 'always what it lacks the most');
});

test('chain reactions go on until nothing matches, and all of it counts', () => {
  const [, s] = hunt(QUIET, 0, 7, (x) => steps(x, 'clear').length >= 3 && x.turn === 0, { arena: 'crystals' });
  steps(s, 'clear').forEach((e, i) => assert.equal(e.chain, i));
  const gained = [...steps(s, 'clear'), ...steps(s, 'charge')].flatMap((e) => e.gain).reduce((n, g) => n + g[2], 0);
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
  const blow = (turns) => { const s = fill(arena(['coilbit', 'finlet'], ['cinderpaw', 'nebkit'], { turns }), 0, 0); return s.players[1].hp - act(s, { type: 'fire', m: 0, k: 0 }).players[1].hp; };
  assert.equal(blow(RED_MOON - 1), ROSTER.coilbit.moves[0].does[0].hit);
  assert.equal(blow(RED_MOON), 2 * ROSTER.coilbit.moves[0].does[0].hit);
});

// ---------------------------------------------------------------- what the cards say. What every single kit does is tested in monsters-kits.test.mjs

/** What no evolution does once, so nobody has to say afterwards that it did. */
const UNSAID = new Set(['blast', 'self', 'bleed', 'burn', 'freeze', 'charge', 'slow', 'next', 'echo', 'trade']);
test('every effect and every lasting change has words, and is used', () => {
  for (const [key, { words, full, did, since }] of Object.entries(EFFECTS)) assert.ok(words && full && !(did || since) === UNSAID.has(key), `${key} can be told once it has happened`);
  for (const { words, since, on } of Object.values(ALWAYS)) assert.ok(words && since && on);
  const inside = (e) => [e, ...(e.each ?? [])], used = new Set([...Object.values(ROSTER).flatMap((m) => [...m.moves.flatMap((x) => x.does), ...m.evolve.flatMap((x) => [...x.once, ...x.every])]), ...Object.values(ARENAS).flatMap(({ power: { four, five } }) => [...four, ...five])].flatMap(inside).map((e) => kindOf(e)));
  assert.deepEqual([...used].sort(), Object.keys(EFFECTS).sort());
  assert.deepEqual([...new Set(Object.values(ROSTER).flatMap((m) => m.evolve.flatMap((x) => x.always)).map((u) => kindOf(u, ALWAYS)))].sort(), Object.keys(ALWAYS).sort());
});

/** Any moment in the middle of a battle in which everything can be running, so that every effect has something to work on. Nobody is near 0 or the maximum. */
function moment(id, text, form = 0) {
  const rng = createRng(text), up = (n) => rng.int(n + 1), one = (...from) => rng.pick(from), [mate, p, q] = rng.shuffle(IDS.filter((x) => x !== id));
  const some = (hp) => ({
    hp, max: hp + 900, shield: one(0, 9, 60), berries: up(12), next: one(0, 0, 5), rage: up(3), sparks: one(0, 0, 1), zaps: one(0, 0, 3), spikes: one(0, 0, 3), bridge: one(0, 0, 1, 2),
    burn: up(9), grows: one(0, 0, 1), hot: one(0, 0, 2), firm: one(0, 1), gained: up(40), past: [hp + 90, hp + 60, hp + 40, hp + 20, hp],
  });
  const ice = one(0, 0, 0.1, 0.3), s = arena([id, mate], [p, q], {
    seed: text, arena: rng.pick(ARENA_IDS), board: [...encode(newBoard(() => rng.int(6)))].map((c) => (rng.next() < ice ? c.toLowerCase() : c)).join(''), swaps: 3, turns: one(7, RED_MOON), fresh: rng.int(2),
    me: { ...some(2000), matched: up(4) }, foe: some(3000),
  });
  if (/[a-z]/.test(s.board)) s.frost = rng.int(2);
  for (const player of s.players) for (const mon of player.team) { mon.evolved = up(LAST_FORM); mon.used = ROSTER[mon.id].streak ? up(5) : 0; for (const g of Object.keys(mon.charge)) mon.charge[g] = up(12); }
  s.players[0].team[0].evolved = form;
  const [last, k] = rng.pick(ATTACKS); // somebody has used this one before
  s.lastMove = { id: last, k, evolved: up(LAST_FORM), used: ROSTER[last].streak ? up(5) : 0, paid: askOf({ id: last }, k).pay };
  return s;
}
/** Every attack in the roster, as [id, k]. */
const ATTACKS = IDS.flatMap((id) => [0, 1].filter((k) => attacks(movesOf({ id })[k].does)).map((k) => [id, k]));

test('every card says something short, with its numbers', () => {
  const short = (text, most) => { assert.match(text, /^[A-Z+\d]/); assert.doesNotMatch(text, /undefined|NaN|null|\[object/i, text); assert.ok(text.length <= most, `${text} (${text.length})`); };
  for (const id of IDS) for (let evolved = 0; evolved <= LAST_FORM; evolved++) {
    for (const k of [0, 1]) short(moveLine({ id, evolved }, k), 54);
    if (evolved < LAST_FORM) short(nextLine({ id, evolved }), 38); else assert.equal(nextLine({ id, evolved }), '');
    const lasts = ROSTER[id].evolve.slice(0, evolved).some(({ once, every, always }) => every.length || always.length || once.some((e) => EFFECTS[kindOf(e)].since));
    if (lasts) short(hasLine({ id, evolved }), 90); else assert.equal(hasLine({ id, evolved }), '');
    for (let i = 0; i < 8; i++) { // and in the middle of a battle
      const s = moment(id, `short ${id} ${evolved} ${i}`, evolved), [mon] = s.players[0].team;
      for (const k of [0, 1]) short(moveLine(mon, k, s, 0), 62);
      if (evolved < LAST_FORM) short(nextLine(mon, s, 0), 38);
    }
  }
});

/** The hits a full text announces, one number each. */
function announced(text) {
  const many = text.match(/Hits (?:twice|(\d+) times) for (\d+) damage each(?: to you)?(?:, the first time for (\d+))?/), stopped = /The first hit in each of [^.]* turns does nothing at all\./.test(text);
  if (many) return Array(Number(many[1] ?? 2)).fill(Number(many[2])).with(0, stopped ? 0 : Number(many[3] ?? many[2]));
  const one = text.match(/Deals (?:(\d+)|no) damage/), lost = text.match(/Both players lose (\d+) health/);
  return one ? [Number(one[1] ?? 0)] : lost ? [Number(lost[1])] : /Deals as much damage to (the enemy|you) as .* spikes/.test(text) ? ['spikes'] : [];
}
/**
 * What happened between two states and is not in the text, by name. `who`: { mine, name } of the player who acted, as the reader sees it. What runs already
 * and what the arena does stand on other cards. A kind of step that this does not know fails, so a new effect cannot slip through.
 */
function gaps(text, before, after, m, who) {
  const p = people(who.mine, who.name), was = before.players[0], foe = before.players[1], missing = [];
  const need = (change, ...parts) => { if (!parts.every((x) => (x instanceof RegExp ? x.test(text) : text.includes(x)))) missing.push(change); };
  const hits = steps(after, 'hit').filter((h) => ['move', 'every'].includes(h.why)), stings = steps(after, 'hit').filter((h) => h.why === 'spikes'), said = announced(text).map((n) => (n === 'spikes' ? was.spikes : n));
  if (hits.length && String(said) !== String(hits.map((h) => h.n))) missing.push('damage');
  if (hits.length && !hits[0].block && hits[0].n && foe.shield) need('past the shield', /straight through a shield|Shields do not stop that/);
  if (stings.length) need('what spikes cost', stings.length > 1 ? `Every hit costs ${p.you} ${foe.spikes} damage because of ${p.foes} spikes, ${foe.spikes * stings.length} in all.` : `It costs ${p.you} ${foe.spikes} damage because of ${p.foes} spikes.`);
  const STATUS = {
    burn(n, { add, from }) {
      if (from === 'berries') return;
      if (from === 'hit') return need('burn', new RegExp(`(Every hit adds|Adds) ${add} burn to ${p.foe}`));
      need('burn', `Adds ${add} burn to ${p.foe}: ${add} damage at the start of ${p.their} next turn, and ${foe.grows ? `${foe.grows} more` : '1 less'} every turn after that.`, foe.burn ? `Together with what is burning already: ${n}.` : '');
    },
    grows: () => need('burn that grows', new RegExp(`From now on the burn on ${p.foe} deals its damage and then goes up by \\d+`)),
    sparks: (n) => need('burn from every hit', `From now on every hit of ${p.your} monsters adds ${n - was.sparks} burn to ${p.foe}`),
    zaps: (n) => (after.last.type === 'evolve' ? need('zaps', `From now on matches of ${LARGE} or more and chain reactions zap ${p.foe} for ${n - was.zaps} more damage: ${n} then.`)
      : need('zaps', `Every match of ${LARGE} or more that ${p.you} ${who.mine ? 'make' : 'makes'} zaps ${p.foe} for ${was.zaps} damage`, 'every match of a chain reaction', `every use of this move adds ${n - was.zaps} to it: ${n} then.`)),
    stand: (n) => need('a last stand', 'Once in this battle, at 0 health', `${n}% of ${p.own} maximum: ${Math.round((n * was.max) / 100)} now`),
    firm: () => need('ice that stays', 'From now on ice does not melt any more'),
    hot: (n) => need('hot berries', new RegExp(`every berry ${p.foe} collects? adds ${n - foe.hot} burn to`)),
    spikes: (n, e) => need('spikes', `Gives ${p.you} ${e.add} spikes for the whole battle`, new RegExp(`costs (them|you) as much damage as .* spikes: ${n} then`)),
    bridge: (n) => need('a bridge', n === 1 ? new RegExp(`From now on the first hit in each of ${p.foes} turns does nothing at all`) : `The first hit in each of ${p.your} turns does nothing at all`),
    slow: (n) => need('fewer swaps', new RegExp(`^${p.Foe} (has|have) (${n < SWAPS ? `${n} swaps? less` : 'no swaps'}) in ${p.their} next turn\\.`, 'm')),
    held: () => need('moves frozen', new RegExp(`For (a turn|\\d turns) ${p.foes} monsters cannot use any moves`)),
    again: () => need('another turn', 'another one'),
    double: () => need('double matches', 'every matched gem counts twice', 'charge', 'berries', 'this turn ends'),
    next: (n) => (n ? need('the next attack', `Every hit of ${p.your} next attack deals `, new RegExp(`(deals|already:) ${n}\\b`)) : need('the bonus used up', /for the next attack|does nothing at all|What waits for .* next attack is used up/)),
    rage: (n) => need('every attack', `very hit of ${p.your} monsters deals ${n - was.rage} more damage`),
  };
  const STEP = {
    hit: (e) => { if (e.why === 'self') need('health it costs', new RegExp(`(Costs ${p.you}|Both players lose) ${e.n} health`)); },
    heal: (e) => { if (!e.food) need('healing', e.back ? new RegExp(`health back to what it was \\d+ turns ago, if that was more: ${e.hp}\\.`) : new RegExp(`[Hh]eals ${p.you} by ${e.n}\\b`)); },
    max: (e) => need('a higher maximum', new RegExp(`Adds ${e.n} to ${p.your} health and to its maximum|Adds all the maximum health .* a second time: ${e.n} now`)),
    shield: (e) => need('shield', `Gives ${p.you} ${e.n} shield`),
    steal: (e) => need('berries stolen', /^Steals/m, `${p.foes} berries`, new RegExp(`\\b${e.n || '\\d+'}\\b`)),
    drain: (e) => { need('charge lost', `${p.Foes} monsters lose`, new RegExp(`lose all their charge: ${sum(e.lost.map((l) => l[2]))} now|lose \\d+ charge`)); if (e.got) need('charge stolen', `${p.Your} monsters keep what they can use of it`); },
    clear: (e) => {
      if (e.by === 'match') return need('matches that follow', /matches, they count for|so do the matches that follow/);
      const taken = sum(e.groups.map((g) => g[1].length)), side = Math.sqrt(taken);
      need('gems taken', /^Takes .* off the board/m, e.by === 'area' ? `${side}×${side} square` : new RegExp(`\\b${taken}\\b|or as many as there are`));
      if (e.gain.length) need('charge from the gems taken', new RegExp(`(They charge|It charges) ${p.your} monsters`));
      if (e.berries) need('berries from the gems taken', 'bring berries');
    },
    paint: (e) => need('gems turned', e.gem === '*' ? /urns .* into (a )?rainbow gems?, which match(es)? with any colour/ : new RegExp(`urns (all of the bottom row|\\d+ random gems?)( in the bottom row)? into (a )?${GEM_NAMES[e.gem]} gem`)),
    ice: (e) => need('gems frozen', `Freezes ${e.cells.length} random gems${was.firm ? '.' : ` until ${p.your} next turn is over.`}`, `${p.Foe} cannot swap a frozen gem`, 'Deep freeze: if nothing else could match'),
    status: (e) => STATUS[e.key](e.n, e),
    swaps: (e, i) => { if (after.last.steps[i + 1]?.t !== 'power') need('swaps', new RegExp(`\\b${e.n} more swaps? this turn`)); },
    charge: (e) => need('charge', e.cells ? new RegExp(`uses ${GEM_NAMES[e.gain[0]?.[1] ?? 'E']} gets 1 charge for every .* gem on the board: ${e.cells.length} now`) : /Right now that is/.test(text) ? `for ${e.gain[0][2]} ${GEM_NAMES[e.gain[0][1]]}.` : `Each of ${p.your} monsters gets ${sum(e.gain.filter((g) => g[0] === 0).map((g) => g[2]))} charge`),
    echo: (e) => { need('which move is repeated', `Right now that is ${movesOf(e)[e.k].name}`); if (movesOf(e)[e.k].all) need('charge that is not needed again', 'The charge is copied, so none is used up'); },
    used: () => need('a move that grows', 'Every use makes it hit once more'),
    fire(e) { if (movesOf(e)[e.k].all) need('all its charge', 'It always uses all the charge there is'); }, evolve() {}, every() {},
  };
  after.last.steps.forEach((e, i) => { if (e.arena || e.t === 'power') return; assert.ok(STEP[e.t], `the test does not know "${e.t}"`); STEP[e.t](e, i); });
  const [mon, mon2] = [was, after.players[0]].map((x) => x.team[m]);
  for (const k of [0, 1]) if (JSON.stringify(movesOf(mon)[k].does) !== JSON.stringify(movesOf(mon2)[k].does)) need('a move that has changed for good', new RegExp(`^From now on .*(${movesOf(mon)[k].name}|both moves)`, 'm'));
  if (roomOf([mon]) !== roomOf([mon2])) need('more room', `From now on both of ${p.your} monsters keep up to twice as much charge`);
  if (everyOf(mon2).length > everyOf(mon).length) need('something every turn', new RegExp(`at the (start|end) of each of ${p.your} turns:$`, 'm'));
  return [...new Set(missing)];
}
const READERS = [{ seat: 0, mine: true }, { seat: 0, mine: false, name: 'Ben' }];
/** The card that belongs to an action. `how`: the number of a move, or 'grow'. */
const cardOf = (s, how, who) => { const [mon] = s.players[0].team; return how === 'grow' ? (mon.evolved ? lastCard : evolveCard)(mon, s, who) : moveCard(mon, how, s, who); };
/** Such a moment, with enough charge or berries for that action, and the state after it. */
function ready(id, form, how, text) {
  const s = moment(id, text, form), [me] = s.players, [mon] = me.team;
  if (how === 'grow') me.berries = EVOLVE_COST[form] + 3; else for (const [g, n] of Object.entries(askOf(mon, how).pay)) mon.charge[g] = Math.max(mon.charge[g], n);
  return [s, act(s, how === 'grow' ? { type: 'evolve', m: 0 } : { type: 'fire', m: 0, k: how })];
}

test('the full text names everything that happens, for every move of every form and every evolution', () => {
  const seen = new Set();
  let longest = '';
  for (const id of IDS) for (let form = 0; form <= LAST_FORM; form++) for (const how of form < LAST_FORM ? [0, 1, 'grow'] : [0, 1]) for (let i = 0; i < 14; i++) {
    const [s, next] = ready(id, form, how, `full ${id} ${form} ${how} ${i}`);
    for (const who of READERS) {
      const { lines, title } = cardOf(s, how, who), text = lines.join('\n');
      assert.doesNotMatch(text, /undefined|NaN|\[object|false|null/);
      for (const line of lines) { assert.match(line, /^[A-Z].*(\.|turns:)$/); if (line.length > longest.length) longest = line; }
      if (next === s) assert.match(text, /cannot be used/, `${title}: why it cannot be used`); else assert.deepEqual(gaps(text, s, next, 0, who), [], `${title}, ${who.mine ? 'mine' : 'theirs'}, ${JSON.stringify(s.players)}:\n${text}`);
    }
    if (next !== s) for (const e of next.last.steps) seen.add(e.t === 'status' ? e.key : e.t);
  }
  assert.ok(longest.length <= 112, `${longest} (${longest.length})`);
  assert.deepEqual(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'clear', 'paint', 'ice', 'swaps', 'echo', 'every', 'charge', 'used', ...STATUS].filter((x) => !seen.has(x)), [], 'all of these came up');
});

test('a text that keeps quiet about something is caught', () => {
  const [who] = READERS, quiet = (id, form, how, without) => {
    for (let i = 0; ; i++) { const [s, next] = ready(id, form, how, `quiet ${id} ${i}`); if (next !== s) return gaps(cardOf(s, how, who).lines.filter((x) => !x.includes(without)).join('\n'), s, next, 0, who); }
  };
  for (const [id, form, how, without, missing] of [
    ['voidling', 0, 1, 'It always uses', 'all its charge'], ['voidling', 0, 0, 'They charge', 'charge from the gems taken'], ['voidling', 1, 'grow', 'Event Horizon', 'a move that has changed for good'],
    ['inkpip', 1, 'grow', 'keep what', 'charge stolen'], ['snipkin', 1, 'grow', 'From now on', 'a bridge'], ['embercrow', 1, 'grow', 'every berry', 'hot berries'], ['embercrow', 0, 1, 'Adds', 'burn'],
    ['nebkit', 0, 0, 'Every use', 'a move that grows'], ['tockling', 0, 0, 'Gives', 'spikes'], ['fusling', 0, 1, 'Costs', 'health it costs'], ['fusling', 1, 'grow', 'Once', 'a last stand'],
    ['cinderpaw', 0, 'grow', 'goes up', 'burn that grows'], ['voltray', 0, 0, 'every use', 'zaps'], ['narlet', 0, 0, 'Deep freeze', 'gems frozen'], ['prismite', 0, 'grow', 'twice as much', 'more room'],
  ]) assert.ok(quiet(id, form, how, without).includes(missing), `${id}: ${missing}`);
});

test('while choosing the full text is there too, without numbers of a battle', () => {
  for (const id of IDS) for (const card of allCards({ id }, null, { mine: true, arena: 'crystals' })) {
    assert.ok(card.title && card.lines.length && (Object.keys(card.cost ?? {}).length || card.title === 'Charge'));
    assert.doesNotMatch(card.lines.join(' '), /undefined|NaN|null|\bnow\b(?! on)/);
    assert.ok(card.lines.every((x) => x.length <= 112), card.lines.join('\n'));
  }
});

test('the cards of a monster say at any time what both evolutions bring or brought, and what it does every turn', () => {
  const figures = (x) => (x.match(/\d+/g) ?? []).map(Number), numbersIn = (x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(numbersIn) : []);
  for (const id of IDS) for (const who of READERS) {
    const { names: [, name, last], evolve: [one, two] } = ROSTER[id], s = arena([id, other(id)[0]], other(id, 3).slice(1), { arena: 'lava' }), mon = s.players[0].team[0], { your } = people(who.mine, who.name), price = (form) => [{ B: EVOLVE_COST[form] }, 1];
    const [first, second, store, ...none] = growCards(mon, s, who);
    assert.deepEqual([first.title, first.cost, first.swap, second.title, second.cost, second.swap, store.title, none], [name, ...price(0), last, ...price(1), 'Charge', []]);
    for (const [{ lines }, { once, every, later, ends }] of [[first, one], [second, two]]) assert.equal(lines.includes(`${ends || (later && !once.length) ? 'From now on' : later ? 'Then' : 'Now, and'} at the ${ends ? 'end' : 'start'} of each of ${your} turns:`), every.length > 0, `${name}: ${lines}`);
    for (const form of [1, LAST_FORM]) {
      mon.evolved = form;
      const cards = growCards(mon, s, who), done = cards.slice(0, form);
      assert.deepEqual(cards.map((x) => x.title), [name, last, 'Charge']);
      done.forEach(({ cost, swap, lines }, i) => {
        const { once, every, always, ends } = ROSTER[id].evolve[i], at = lines.indexOf(`At the ${ends ? 'end' : 'start'} of each of ${your} turns:`), past = at < 0 ? lines : lines.slice(0, at), gone = lines.join(' ');
        assert.deepEqual([cost, swap, at >= 0], [undefined, undefined, every.length > 0], 'what is done has no price any more');
        // Said as something that has happened, and what lasts as something that has been so since.
        assert.ok(past.every((x) => /^(Evolving|Since (evolving,|then)) .*\.$/.test(x) && x.length <= 112), gone);
        assert.deepEqual([past.filter((x) => x.startsWith('Since')).length, past.some((x) => x.startsWith('Evolving'))], [always.length + once.filter((e) => EFFECTS[kindOf(e)].since).length, once.some((e) => !EFFECTS[kindOf(e)].since)], gone);
        assert.doesNotMatch(past.join(' '), /\bnow\b|this turn|next|will|until this|undefined|NaN|\[object/i);
        // Every number in it is one of the roster, or what that makes of a move, so none of them can be out of date.
        const known = [...numbersIn([once, always, every]), ...numbersIn(movesOf({ id, evolved: i + 1 }).map((x) => x.does)), 0, 1, 2, 3, LARGE];
        assert.deepEqual(figures(gone).filter((n) => !known.includes(n)), [], gone);
        assert.ok(numbersIn(every).filter((n) => n > 1).every((n) => figures(gone).includes(n)), gone);
      });
      // Whatever happens afterwards, it says the same.
      const later = clone(s);
      Object.assign(later.players[0], { hp: 7, rage: 9, next: 4, spikes: 3, gained: 50, past: [1, 2] }); Object.assign(later.players[1], { berries: 6, burn: 5 }); fill(later, 1, 0); later.turns = RED_MOON;
      assert.deepEqual(growCards(later.players[0].team[0], later, who).slice(0, form), done);
    }
  }
});

test('the card of the arena says what a match of four and a larger one bring there, in the same words everywhere', () => {
  const SAID = {
    springs: ['You collect the whole column of the match.', 'You collect 2 whole columns: that of the match and a random one.'],
    lava: ['You collect the 3×3 gems around the match.', 'You collect the 3×3 gems around the match, and 3×3 more somewhere else.'],
    castle: ['You collect the whole row of the match.', 'You collect 2 whole rows: that of the match and a random one.'],
    crystals: ['Each of your monsters gets 2 charge, always where it lacks the most.', 'Each of your monsters gets 4 charge, always where it lacks the most.'],
    aurora: ['Turns 1 random gem into a rainbow gem, which matches with any colour.', 'Turns 2 random gems into rainbow gems, which match with any colour.'],
    swamp: ['Turns 3 random gems into the kind you matched.', 'Turns 6 random gems into the kind you matched.'],
  };
  assert.deepEqual(Object.keys(SAID), ARENA_IDS);
  for (const id of ARENA_IDS) {
    const { name, power, keeps } = ARENAS[id], { title, lines, signs } = arenaCard(id), kept = keeps ? [`Monsters keep ${keeps} times as much charge here.`] : [];
    assert.equal(title, `${name}: ${power.name}`);
    assert.deepEqual(lines, [`Match ${LARGE}. ${SAID[id][0]}`, `Match ${LARGE + 1} or more. ${SAID[id][1]}`, 'One more swap. Both bring that as well.', ...kept]);
    assert.deepEqual([signs.length, signs[0], signs[1]], [lines.length, ...Array(2).fill(signsOf(power.four)[0][0])]);
    assert.ok(signs.every((x) => Object.hasOwn(SIGNS, x) || GEMS.includes(x) || x === '*'), 'a picture beside every line');
    assert.ok(lines.every((x) => x.length <= 112), lines.join('\n'));
    // The numbers are those of the rules, and the short text, for the lobby and for choosing, has the same ones.
    const n = (e) => e.n ?? e.charge, line = arenaLine(id), figures = (text) => (text.match(/\d+/g) ?? []).map(Number);
    for (const [i, [e]] of [power.four, power.five].entries()) assert.ok(n(e) === 1 || figures(SAID[id][i]).includes(n(e)) || (id === 'lava' && SAID[id][i].match(/3×3/g).length === n(e)), SAID[id][i]);
    assert.match(line, new RegExp(`^Match ${LARGE}: [^.]+\\. Match ${LARGE + 1}: [^.]+\\.${keeps ? ` Monsters keep ${keeps} times as much charge here\\.` : ''}$`));
    assert.ok(figures(line).includes(n(power.five[0])) || (n(power.five[0]) === 2 && line.includes('twice')), line);
    assert.ok(line.length <= 140 && !/undefined|NaN|\bnow\b/.test(line + lines.join()), line);
  }
});

test('evolving takes a swap and its price in berries, and nobody can do it without', () => {
  const s = arena(['snipkin', 'cinderpaw'], ['coilbit', 'nebkit'], { me: { berries: sum(EVOLVE_COST) } }), who = { seat: 0, mine: true, name: 'Ben' }, GROWN = { type: 'evolve', m: 0 };
  assert.deepEqual(EVOLVE_COST, [3, 6]);
  assert.deepEqual([evolveCard, lastCard].map((card) => card(s.players[0].team[0], s, who)).map((x) => [x.cost, x.swap]), EVOLVE_COST.map((n) => [{ B: n }, 1]));
  for (const [change, form, can] of [[{ berries: 3 }, 0, true], [{ berries: 2 }, 0, false], [{ berries: 6 }, 1, true], [{ berries: 5 }, 1, false], [{ berries: 99 }, LAST_FORM, false]]) {
    const x = clone(s); Object.assign(x.players[0], change); x.players[0].team[0].evolved = form;
    assert.deepEqual([canGrow(x, 0), legal(x).some((a) => a.type === 'evolve' && a.m === 0), act(x, GROWN) !== x], Array(3).fill(can), JSON.stringify([change, form]));
    const spent = { ...clone(x), swaps: 0 };
    assert.deepEqual([canGrow(spent, 0), act(spent, GROWN) === spent], [false, true], 'and never without a swap');
  }
});

// ---------------------------------------------------------------- berries, once there is nothing left to evolve

test('once both monsters have their last form every berry heals, and before that none does', () => {
  assert.equal(BERRY_HEALS, 2);
  const fruit = QUIET.replaceAll('F', '?').replaceAll('B', 'F').replaceAll('?', 'B'), swap = { type: 'swap', a: 0, b: 7 };
  for (const forms of [[0, 0], [1, 1], [LAST_FORM, 1], [0, LAST_FORM], [LAST_FORM, LAST_FORM]]) for (const hp of [50, 116, 120]) {
    const s = arena(['snipkin', 'cinderpaw'], ['coilbit', 'nebkit'], { arena: 'crystals', board: fruit, me: { hp, max: 120, berries: 1 } });
    forms.forEach((form, m) => { s.players[0].team[m].evolved = form; });
    const next = act(s, swap), full = forms.every((form) => form === LAST_FORM), eaten = sum(steps(next, 'clear').map((e) => e.berries)), all = next.last.steps;
    assert.equal(grown(s.players[0]), full);
    assert.ok(eaten >= 3);
    if (!full) { assert.deepEqual([next.players[0].berries, next.players[0].hp, steps(next, 'heal')], [1 + eaten, hp, []], String(forms)); continue; }
    assert.deepEqual([next.players[0].berries, next.players[0].hp], [1, Math.min(120, hp + BERRY_HEALS * eaten)], 'they heal at once, and never more than up to the maximum');
    if (hp < 120) assert.deepEqual(all[all.findIndex((e) => e.t === 'clear') + 1], { t: 'heal', seat: 0, n: Math.min(120 - hp, 6), hp: Math.min(120, hp + 6), food: true }); else assert.deepEqual(steps(next, 'heal'), []);
  }
});

test('the last evolution of all turns the berries that are left into health, and stolen ones and those of a move heal as well', () => {
  const s = arena(['snipkin', 'twigator'], ['coilbit', 'nebkit'], { swaps: 3, me: { hp: 50, berries: EVOLVE_COST[1] + 4 } });
  Object.assign(s.players[0].team[0], { evolved: 1 }); Object.assign(s.players[0].team[1], { evolved: LAST_FORM });
  const next = act(s, { type: 'evolve', m: 0 });
  assert.deepEqual([next.last.steps[1], next.players[0].berries, grown(next.players[0])], [{ t: 'heal', seat: 0, n: 4 * BERRY_HEALS, hp: 50 + 4 * BERRY_HEALS, food: true }, 0, true]);
  const none = clone(s); none.players[0].berries = EVOLVE_COST[1];
  assert.deepEqual(steps(act(none, { type: 'evolve', m: 0 }), 'heal'), [], 'and where there are none nothing is said');
  // Theirs are gone as well when they are stolen, and mine is health.
  const thief = fill(arena(['embercrow', 'finlet'], ['coilbit', 'nebkit'], { me: { hp: 50 }, foe: { berries: 5 } }), 0, 0), { steal } = ROSTER.embercrow.moves[0].does.find((e) => e.steal);
  for (const mon of thief.players[0].team) mon.evolved = LAST_FORM;
  const took = act(thief, { type: 'fire', m: 0, k: 0 });
  assert.deepEqual([steps(took, 'steal')[0], took.players[0].hp, took.players[0].berries, took.players[1].berries], [{ t: 'steal', n: steal, berries: [0, 5 - steal] }, 50 + steal * BERRY_HEALS, 0, 5 - steal]);
  let picked = 0;
  for (let i = 0; i < 40; i++) {
    const x = fill(arena(['cinderpaw', 'snipkin'], ['coilbit', 'nebkit'], { arena: 'crystals', seed: `fruit ${i}`, me: { hp: 50 } }), 0, 0);
    for (const mon of x.players[0].team) mon.evolved = LAST_FORM;
    const slam = act(x, { type: 'fire', m: 0, k: 1 }), n = sum(steps(slam, 'clear').map((e) => e.berries));
    assert.deepEqual([slam.players[0].hp, slam.players[0].berries], [50 + n * BERRY_HEALS, 0]);
    picked += steps(slam, 'clear')[0].berries > 0;
  }
  assert.ok(picked > 5, 'a column with berries in it');
});

test('the card of the berries says what they are for, and what they do at the end', () => {
  for (const who of READERS) {
    const { your, you } = people(who.mine, who.name), early = berryCard(who, false), late = berryCard(who, true);
    assert.deepEqual(early, { title: 'Berries', lines: [`${EVOLVE_COST[0]} berries and a swap evolve a monster, ${EVOLVE_COST[1]} do it a second time.`, `Once both of ${your} monsters have their last form, every berry heals ${you} by ${BERRY_HEALS}.`] });
    assert.equal(late.title, 'Berries heal');
    assert.match(late.lines.join(' '), new RegExp(`every berry .* heals ${you} by ${BERRY_HEALS}\\.$`));
    for (const x of [...early.lines, ...late.lines]) assert.ok(x.length <= 112 && !/undefined|NaN/.test(x), x);
  }
});

// ---------------------------------------------------------------- effects that reach into later turns

/** Seat 1 is about to end its turn, and the monsters of seat 0 have these forms. */
const risen = (mine, change = {}, forms = [LAST_FORM, LAST_FORM]) => { const s = arena(mine, change.theirs ?? ['cinderpaw', 'embercrow'], change); forms.forEach((form, m) => { s.players[0].team[m].evolved = form; }); return Object.assign(s, { turn: 1 }); };
/** So much of something its last form brings every turn. */
const given = (id, key) => sum(ROSTER[id].evolve.flatMap((x) => x.every).map((e) => e[key] ?? 0));
const END = { type: 'end' }, FIRE = (m, k) => ({ type: 'fire', m, k }), EVOLVE = (m) => ({ type: 'evolve', m });
/** The next turns, ended at once, one after the other: what `look` sees in each. */
function turnsAfter(s, n, look) { const seen = []; for (let i = 0; i < n; i++) { const next = act(s, END); seen.push(look(next, s)); s = next; } return seen; }
/** Monsters whose moves leave the others and the board alone, for whatever is to be tested without them. */
const strikes = (s) => steps(s, 'hit').filter((h) => h.why === 'move').map((h) => h.n);

test('a bonus counts for every hit: the one for the next attack once, lasting strength always', () => {
  const s = fill(fill(arena(['kilnling', 'sporling'], ['coilbit', 'nebkit']), 0, 0), 0, 1), { next: plus } = ROSTER.kilnling.moves[0].does[0], { hit, times } = ROSTER.sporling.moves[1].does[0];
  const stoked = act(s, FIRE(0, 0)), struck = act(stoked, FIRE(1, 1));
  assert.deepEqual([stoked.players[0].next, strikes(struck), struck.players[0].next], [plus, Array(times).fill(hit + plus), 0]);
  let angry = clone(s); angry.players[0].rage = 3;
  for (let i = 0; i < 2; i++) { angry = act({ ...angry, players: [{ ...angry.players[0], team: s.players[0].team }, angry.players[1]] }, FIRE(1, 1)); assert.deepEqual(strikes(angry), Array(times).fill(hit + 3)); }
  // Two of them wait together, and the card says how much that is.
  assert.match(moveCard(stoked.players[0].team[0], 0, stoked, READERS[0]).lines.join(' '), new RegExp(`already: ${2 * plus}\\.`));
  assert.equal(act(fill(clone(stoked), 0, 0), FIRE(0, 0)).players[0].next, 2 * plus);
});

test('burn is one pile: it hurts as the turn of whoever burns begins, is one lower then, and new burn goes on top', () => {
  const burning = (foe) => arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { foe }), lost = (s, n) => turnsAfter(s, 2 * n, (now, was) => was.players[1].hp - now.players[1].hp).filter((_, i) => i % 2 === 0);
  assert.deepEqual(lost(burning({ burn: 4 }), 6), [4, 3, 2, 1, 0, 0]);
  assert.equal(pile(4), 4 + 3 + 2 + 1);
  assert.deepEqual(lost(burning({ burn: 4, grows: 1 }), 5), [4, 5, 6, 7, 8], 'one that grows is one higher every time');
  assert.deepEqual(lost(burning({ grows: 1 }), 3), [0, 0, 0], 'and no pile stays no pile');
  const theirs = act(burning({ burn: 4, shield: 3 }), END);
  assert.deepEqual(theirs.last.steps.slice(-3), [{ ...steps(theirs, 'turn')[0] }, { t: 'hit', seat: 1, n: 4, block: 3, hp: HEALTH.normal - 1, shield: 0, why: 'burn' }, { t: 'status', seat: 1, key: 'burn', n: 3 }], 'a shield takes it like other damage');
  assert.deepEqual([steps(act(burning({ burn: 4, grows: 2 }), END), 'status')[0], act(burning({ burn: 98, grows: 9 }), END).players[1].burn], [{ t: 'status', seat: 1, key: 'burn', n: 6, add: 2, from: 'grow' }, 99]);
  const s = fill(arena(['embercrow', 'finlet'], ['coilbit', 'nebkit'], { foe: { burn: 3 } }), 0, 0), { burn } = ROSTER.embercrow.moves[1].does[0];
  assert.deepEqual(act(s, FIRE(0, 1)).players[1].burn, 3 + burn);
});

test('hits that burn: what a move brings with every hit and what a whole team adds to all of them go together', () => {
  const [{ hit, times, each: [{ burn }] }] = ROSTER.cinderpaw.moves[0].does, s = fill(fill(arena(['cinderpaw', 'coilbit'], ['finlet', 'nebkit'], { me: { sparks: 1 } }), 0, 0), 0, 1);
  const maul = act(s, FIRE(0, 0)), shell = act(maul, FIRE(1, 0));
  assert.deepEqual([strikes(maul), maul.players[1].burn], [Array(times).fill(hit), times * (burn + 1)]);
  assert.deepEqual([shell.players[1].burn, steps(shell, 'status')], [maul.players[1].burn + 1, [{ t: 'status', seat: 1, key: 'burn', n: maul.players[1].burn + 1, add: 1, from: 'hit' }]]);
  assert.match(moveCard(s.players[0].team[1], 0, s, READERS[0]).lines.join(' '), /Adds 1 burn to the enemy\./, 'and the card of a move that brings none itself says it as well');
});

test('hot berries burn whoever collects them, however they come, even if they only heal any more', () => {
  const fruit = QUIET.replaceAll('F', '?').replaceAll('B', 'F').replaceAll('?', 'B');
  for (const forms of [[0, 0], [LAST_FORM, LAST_FORM]]) {
    const s = arena(['snipkin', 'cinderpaw'], ['embercrow', 'nebkit'], { arena: 'crystals', board: fruit, me: { hot: 2, hp: 50 } });
    forms.forEach((form, m) => { s.players[0].team[m].evolved = form; });
    const next = act(s, { type: 'swap', a: 0, b: 7 }), n = sum(steps(next, 'clear').map((e) => e.berries));
    assert.ok(n >= 3);
    assert.deepEqual([next.players[0].burn, next.log.at(-1).heat, steps(next, 'status')[0]], [2 * n, 2 * n, { t: 'status', seat: 0, key: 'burn', n: 2 * steps(next, 'clear')[0].berries, add: 2 * steps(next, 'clear')[0].berries, from: 'berries' }]);
  }
  const thief = act(fill(arena(['embercrow', 'finlet'], ['coilbit', 'nebkit'], { me: { hot: 3 }, foe: { berries: 5 } }), 0, 0), FIRE(0, 0));
  assert.equal(thief.players[0].burn, 3 * steps(thief, 'steal')[0].n, 'stolen ones, too');
});

test('spikes: every hit costs whoever strikes as much, after it has landed, and nothing but a hit does', () => {
  const { hit, times } = ROSTER.sporling.moves[1].does[0], fight = (foe, me) => fill(arena(['sporling', 'finlet'], ['coilbit', 'nebkit'], { me, foe }), 0, 0);
  const s = act(fight({ spikes: 3 }), FIRE(0, 1)), hits = steps(s, 'hit');
  assert.deepEqual(hits.map((h) => [h.seat, h.n, h.why]), Array(times).fill([[1, hit, 'move'], [0, 3, 'spikes']]).flat());
  assert.deepEqual([s.players[0].hp, s.log.at(-1).acts[0].heal, s.log.at(-1).acts[0].dmg], [HEALTH.normal - 3 * times, -3 * times, hit * times]);
  assert.deepEqual([act(fight({ spikes: 3, shield: 900 }), FIRE(0, 1)).players[0].hp, act(fight({ spikes: 3 }, { shield: 2 }), FIRE(0, 1)).players[0].hp], [HEALTH.normal - 3 * times, HEALTH.normal - 3 * times + 2], 'also if a shield takes the hit, and a shield takes them as well');
  // Whoever is at 0 first has lost: the hit comes before its spikes, and a row of hits can end early.
  const won = act(fight({ spikes: 9, hp: hit }, { hp: 1 }), FIRE(0, 1)), lost = act(fight({ spikes: 9 }, { hp: 9 }), FIRE(0, 1));
  assert.deepEqual([[won.winner, steps(won, 'hit').length], [lost.winner, steps(lost, 'hit').length]], [[0, 1], [1, 2]]);
  // No hits are burn, what comes every turn, zaps and what the arena does.
  const quiet = arena(['tockling', 'fusling'], ['coilbit', 'nebkit'], { me: { spikes: 2, zaps: 3 }, foe: { spikes: 5, burn: 4 } });
  quiet.players[0].team.forEach((mon) => { mon.evolved = 1; });
  const round = act(act(quiet, END), END);
  assert.ok(steps(round, 'hit').some((h) => h.seat === 1));
  assert.deepEqual(steps(round, 'hit').filter((h) => h.why === 'spikes'), []);
});

test('what an attack costs because of spikes is known before', () => {
  let paid = 0;
  for (let i = 0; i < 400; i++) {
    const [id, k] = ATTACKS[i % ATTACKS.length], s = moment(id, `sting ${i}`, i % 3), [mon] = s.players[0].team;
    s.players[1].spikes = 1 + (i % 4); if (i % 5 === 0) s.players[1].hp = 20;
    for (const [g, n] of Object.entries(askOf(mon, k).pay)) mon.charge[g] = Math.max(mon.charge[g], n);
    const next = act(s, FIRE(0, k)), cost = sum(steps(next, 'hit').filter((h) => h.why === 'spikes').map((h) => h.n));
    assert.equal(stingOf(mon, k, s, 0), cost, `${id} ${k}: ${JSON.stringify(s.players)}`);
    paid += cost > 0;
  }
  assert.ok(paid > 200);
});

test('where the first hit does nothing its healing and its burn are gone as well, but not the rest of the move', () => {
  const { hit, times, each: [{ heal }] } = ROSTER.snaplet.moves[1].does[0], s = fill(arena(['snaplet', 'embercrow'], ['snipkin', 'nebkit'], { fresh: 1, me: { hp: 50, sparks: 1 }, foe: { bridge: 1, berries: 4, spikes: 1 } }), 0, 0);
  const next = act(s, FIRE(0, 1)), [first, sting, second] = steps(next, 'hit');
  assert.deepEqual([first.n, first.stopped, sting.why, second.n], [0, true, 'spikes', hit], 'the next one counts in full, and the first strike of the turn is used up');
  assert.deepEqual([next.players[0].hp, next.players[1].burn, next.players[1].bridge, next.fresh], [50 + (times - 1) * heal - times, times - 1, 2, 0]);
  const thief = act(fill(arena(['embercrow', 'finlet'], ['snipkin', 'nebkit'], { foe: { bridge: 1, berries: 4 } }), 0, 0), FIRE(0, 0));
  assert.equal(thief.players[0].berries, steps(thief, 'steal')[0].n, 'what the move does besides hitting still happens');
  // One hit each turn: a second attack counts, and in the next turn it is up again.
  const again = act(fill(clone(next), 0, 0), FIRE(0, 0)), later = act(act(again, END), END);
  assert.ok(strikes(again)[0] > 0);
  assert.deepEqual([again.players[1].bridge, later.players[1].bridge], [2, 1]);
  assert.deepEqual([bonuses(s, 0).first, bonuses(s, 0).stopped, bonuses(next, 0).stopped], [0, true, false]);
});

test('anchors take swaps from the next turn of the enemy, down to none, and nothing from a later one', () => {
  const { slow } = ROSTER.inkpip.moves[1].does.find((e) => e.slow);
  for (const often of [1, 2, 3]) {
    let s = fill(arena(['inkpip', 'finlet'], ['coilbit', 'nebkit']), 0, 0, 3);
    for (let i = 0; i < often; i++) s = act(s, FIRE(0, 1));
    fill(s = clone(s), 1, 0); // so that it has something to do
    const theirs = act(s, END), less = Math.min(SWAPS, often * slow), [step] = steps(theirs, 'turn');
    assert.deepEqual([theirs.turn, theirs.swaps, theirs.less, step.swaps, step.less], [1, SWAPS - less, less, SWAPS - less, less]);
    assert.deepEqual([legal(theirs).some((a) => a.type === 'swap'), legal(theirs).some((a) => a.type === 'fire')], [less < SWAPS, true], 'moves can still be used');
    const after = act(act(theirs, END), END);
    assert.deepEqual([after.turn, after.swaps, after.less], [1, SWAPS, 0], 'only once');
  }
  // Without a swap and without a move there is nothing to do, so that turn ends by itself.
  const s = arena(['inkpip', 'finlet'], ['coilbit', 'nebkit'], { foe: { slow: SWAPS } }), next = act(s, END);
  assert.deepEqual([next.turn, next.turns, steps(next, 'turn').map((e) => [e.seat, e.swaps])], [0, s.turns + 2, [[1, 0], [0, SWAPS]]]);
});

/** A board on which these cells are frozen, by seat 0. */
const iced = (s, frozen, board = s.board) => Object.assign(s, { frost: 0, board: [...board].map((c, i) => (frozen(i) ? c.toLowerCase() : c)).join('') });
const ice = (s) => s.board.replace(/[^a-z]/g, '').length;
test('ice holds up the enemy only, and it melts as my next turn ends, unless it stays for good', () => {
  const { freeze } = ROSTER.narlet.moves[0].does.find((e) => e.freeze), s = act(fill(arena(['narlet', 'finlet'], ['coilbit', 'nebkit']), 0, 0), FIRE(0, 0)), theirs = act(s, END), mine = act(theirs, END), over = act(mine, END);
  assert.deepEqual([s, theirs, mine, over].map((x) => [ice(x), x.frost]), [[freeze, 0], [freeze, 0], [freeze, 0], [0, null]]);
  assert.deepEqual([s, theirs, mine, over].map((x) => x.thin.length), [0, 0, freeze, 0], 'one can see where it melts');
  assert.deepEqual(steps(over, 'thaw').map((e) => e.cells.length), [freeze]);
  // For me a frozen gem is one like others, for the other one it does not move.
  const at = [...s.board].findIndex((c, i) => /[a-z]/.test(c) && i % W < W - 1 && s.board[i + 1].toLowerCase() !== c), swap = { type: 'swap', a: at, b: at + 1 };
  assert.notEqual(act(s, swap), s);
  assert.equal(act(theirs, swap), theirs);
  assert.ok(legal(theirs).filter((a) => a.type === 'swap').every(({ a, b }) => /[A-Z*]{2}/.test(theirs.board[a] + theirs.board[b])));
  // Ice that is new in my turn has all of its time still ahead, also where some melts.
  const more = act(fill(clone(mine), 0, 0), FIRE(0, 0)), next = act(more, END);
  assert.deepEqual([ice(next), next.frost], [freeze, 0]);
  const firm = clone(s); firm.players[0].firm = 1;
  assert.deepEqual(turnsAfter(firm, 5, ice), Array(5).fill(freeze));
});

test('whoever collects a frozen gem gets it like any other, and its ice is gone', () => {
  const s = iced(arena(['narlet', 'finlet'], ['cinderpaw', 'nebkit']), (i) => i === 1 || i === 2 || i === 41); s.players[0].firm = 1;
  const theirs = act(s, END), next = act(theirs, { type: 'swap', a: 0, b: 7 }); // a free gem goes beside two frozen ones
  assert.deepEqual([steps(next, 'clear')[0].groups, steps(next, 'clear')[0].gain], [[['F', [0, 1, 2]]], [[0, 'F', 3]]]);
  assert.deepEqual([ice(theirs), ice(next)], [3, 1]);
});

/** Only these six cells of QUIET are free, in the lower left corner: nothing matches with them. */
const STIFF = (i) => i < 28 || i % W > 2;
test('deep freeze: if nothing but ice is left to match as my turn begins, all of it shatters and is mine', () => {
  const s = iced(arena(['narlet', 'finlet'], ['cinderpaw', 'nebkit']), STIFF); s.players[0].firm = 1;
  const theirs = act(s, END), n = ice(s);
  assert.deepEqual([matchesLeft(theirs), theirs.board, steps(theirs, 'renew')], [0, s.board, []], 'nothing helps the enemy: no gem melts, and no board is new');
  assert.ok(legal(theirs).some((a) => a.type === 'swap'), 'though free gems can still move');
  const mine = act(theirs, END), [turn, first] = mine.last.steps;
  assert.deepEqual([turn.t, first.t, first.by, first.whole, sum(first.groups.map(([, at]) => at.length))], ['turn', 'clear', 'ice', true, n]);
  assert.deepEqual([mine.frost, ice(mine), mine.turn], [null, 0, 0]);
  assert.deepEqual(first.gain.reduce((all, [m, g, k]) => ({ ...all, [m + g]: k }), {}), Object.fromEntries([[0, 'W'], [1, 'W']].map(([m, g]) => [m + g, first.groups.find(([gem]) => gem === g)[1].length])));
  assert.deepEqual(mine.log.at(-1).acts[0], { kind: 'ice', signs: [['gems', n]] });
  assert.deepEqual(vetted(mine).last.steps, mine.last.steps);
  // With one match left to the enemy nothing of the kind happens.
  const nearly = iced(arena(['narlet', 'finlet'], ['cinderpaw', 'nebkit']), (i) => i > 9 && STIFF(i)); nearly.players[0].firm = 1;
  const later = act(act(nearly, END), END);
  assert.ok(matchesLeft(nearly) > 0);
  assert.deepEqual([steps(later, 'clear'), later.board], [[], nearly.board]);
  assert.deepEqual([matchesLeft(arena(['narlet', 'finlet'], ['cinderpaw', 'nebkit'])), matchesLeft(nearly)], [null, matching(decode(nearly.board)).length], 'how close he is can be counted');
});

test('while there is ice the board is never new, and without ice only a dead one is', () => {
  for (const frozen of [true, false]) {
    const s = arena(['tockling', 'finlet'], ['coilbit', 'nebkit'], { board: DEAD }); fill(s, 0, 0);
    if (frozen) iced(s, (i) => i === 5);
    const next = act(s, FIRE(0, 0));
    assert.deepEqual([steps(next, 'renew').length, next.board === s.board], frozen ? [0, true] : [1, false]);
  }
  // Ice that melts can leave such a board behind.
  const s = iced(arena(['narlet', 'finlet'], ['coilbit', 'nebkit'], { board: DEAD }), (i) => i === 5); s.thin = [5];
  const next = act(s, END);
  assert.deepEqual([next.last.steps.map((e) => e.t), next.frost, next.board === s.board], [['thaw', 'renew', 'turn'], null, false]);
});

test('whoever cannot use any moves gets that turn back afterwards', () => {
  const s = arena(['narlet', 'finlet'], ['coilbit', 'nebkit'], { foe: { held: 2 } }); fill(s, 1, 0);
  const can = turnsAfter(s, 5, (x) => x.turn === 1 && canFire(x, 0, 0));
  assert.deepEqual(can, [false, false, false, false, true]);
  const theirs = act(s, END);
  assert.ok(legal(theirs).every((a) => a.type !== 'fire') && theirs.swaps === SWAPS);
  assert.match(moveCard(theirs.players[1].team[0], 0, theirs, { seat: 1, mine: true }).lines.at(-1), /^Frozen for 2 more turns: it cannot be used\.$/);
});

test('another turn comes once: it cannot be paid for twice, and an extra turn brings no further one', () => {
  const [who] = READERS, said = (s) => moveCard(s.players[0].team[0], 1, s, who).lines.filter((x) => !/^Used \d/.test(x)), OVERTIME = FIRE(0, 1);
  const s = fill(arena(['tockling', 'nebkit'], ['coilbit', 'finlet'], { me: { berries: EVOLVE_COST[1] } }), 0, 0, 3);
  s.players[0].team[1].evolved = 1;
  const paid = act(s, OVERTIME);
  assert.deepEqual([paid.players[0].again, said(s).length], [1, 1]);
  assert.deepEqual([canFire(paid, 0, 1), act(paid, OVERTIME)], [false, paid]);
  assert.match(said(paid).at(-1), /^You have one already, so it cannot be used\.$/);
  // Evolving is possible all the same, but it brings no turn on top of that, and its card says so before.
  const brings = (x) => lastCard(x.players[0].team[1], x, who).lines, grow = (x) => act(x, EVOLVE(1)), extra = act(paid, END);
  assert.deepEqual([extra.turn, extra.swaps, extra.overtime, extra.players[0].again], [0, SWAPS, 1, 0]);
  assert.deepEqual([brings(s).length, brings(paid).at(-1), brings(extra).at(-1)], [1, 'You have one already, so that brings none.', 'This is an extra turn already, so that brings none.']);
  for (const x of [paid, extra]) assert.deepEqual([grow(x).players[0].team[1].evolved, grow(x).players[0].again, steps(grow(x), 'status')], [LAST_FORM, x.players[0].again, []]);
  const full = fill(clone(extra), 0, 0);
  assert.deepEqual([canFire(full, 0, 1), act(full, OVERTIME)], [false, full]);
  assert.match(said(full).at(-1), /^This is an extra turn already, so it cannot be used\.$/);
  // After a turn of the enemy it is possible again.
  const theirs = act(extra, END), mine = act(theirs, END);
  assert.deepEqual([theirs.turn, theirs.overtime, mine.turn, canFire(fill(clone(mine), 0, 0), 0, 1), canFire(fill(clone(theirs), 0, 0), 0, 1)], [1, 0, 0, true, false]);
  assert.equal(said(theirs).length, 1, 'and the card does not speak of a turn that is not mine');
});

test('turning back the time brings the health of some turns ago, if that was more', () => {
  const { rewind } = ROSTER.tockling.evolve[1].once[0], s = arena(['tockling', 'finlet'], ['cinderpaw', 'nebkit'], { me: { hp: 40, berries: EVOLVE_COST[1], past: [200, 150, 120, 90, 60] } });
  s.players[0].team[0].evolved = 1;
  const back = act(s, EVOLVE(0)), hp = [200, 150, 120, 90, 60].at(-1 - rewind);
  assert.deepEqual([back.players[0].hp, steps(back, 'heal')], [hp, [{ t: 'heal', seat: 0, n: hp - 40, hp, back: true }]]);
  const well = clone(s); well.players[0].hp = 205;
  assert.deepEqual([act(well, EVOLVE(0)).players[0].hp, steps(act(well, EVOLVE(0)), 'heal')], [205, []]);
  assert.deepEqual(turnsAfter(clone(back), 4, (x) => x.players[0].past.at(-1)), [60, hp, hp, hp], 'a turn remembers the health it began with');
});

test('a row of uses: each hits once more, a turn without it ends that, and Encore repeats it as often as it hit', () => {
  const { hit, times: { base, plus } } = ROSTER.nebkit.moves[0].does[0], s = fill(fill(arena(['nebkit', 'beatkin'], ['coilbit', 'finlet'], { foe: { hp: 900, max: 900 } }), 0, 0, 9), 0, 1, 9);
  s.lastMove = null;
  assert.equal(canFire(s, 1, 1), false, 'no attack yet that Encore could repeat');
  let now = s; const often = [];
  for (const action of [FIRE(0, 0), FIRE(0, 0), FIRE(1, 1), END, END, FIRE(0, 0), FIRE(1, 1), FIRE(1, 1)]) { now = act(now, action); if (action === END) continue; assert.equal(strikes(now).at(-1), hit); often.push(strikes(now).length); }
  assert.deepEqual(often, [0, 1, 1, 2, 2, 2].map((n) => base + n * plus), 'an echo does not count as a use');
  const later = act(act(now, END), END);
  assert.deepEqual([later.players[0].team[0].used, strikes(act(fill(clone(later), 0, 0), FIRE(0, 0))).length], [3, base + 3 * plus], 'it goes on in the next turn');
  const idle = act(later, END), after = act(idle, END);
  assert.deepEqual([steps(idle, 'used'), after.players[0].team[0].used], [[{ t: 'used', m: 0, n: 0 }], 0], 'and is over with a turn that has none');
});

test('Encore repeats the last attack of anybody, with what was paid for it, and with the bonuses of now', () => {
  const s = fill(fill(arena(['beatkin', 'voidling'], ['coilbit', 'nebkit'], { me: { rage: 2 }, foe: { hp: 900, max: 900 } }), 0, 0, 4), 0, 1), { charge } = s.players[0].team[1];
  charge.C += 5;
  const { base, plus } = ROSTER.voidling.moves[1].does[0].hit, horizon = act(s, FIRE(1, 1)), echo = act(horizon, FIRE(0, 1));
  assert.deepEqual([strikes(horizon), strikes(echo), echo.players[0].team[1].charge.C], [[base + plus * charge.C + 2], [base + plus * charge.C + 2], 0]);
  assert.deepEqual([echo.lastMove, steps(echo, 'echo')], [horizon.lastMove, [{ t: 'echo', ...horizon.lastMove }]], 'an echo is not a move of its own');
  const theirs = clone(s); theirs.lastMove = { id: 'coilbit', k: 1, evolved: 0, used: 0, paid: {} };
  assert.deepEqual(strikes(act(theirs, FIRE(0, 1))), [ROSTER.coilbit.moves[1].does[0].hit + 2]);
});

test('Encore repeats attacks only: what does no damage could go on for ever', () => {
  for (const id of IDS.filter((x) => x !== 'beatkin')) for (const k of [0, 1]) {
    const s = fill(fill(arena([id, 'beatkin'], other(id, 2), { me: { hp: 100, next: 3, shield: 5 }, foe: { burn: 3 } }), 0, 0), 0, 1), attack = attacks(ROSTER[id].moves[k].does), next = act(s, FIRE(0, k));
    assert.deepEqual(next.lastMove && [next.lastMove.id, next.lastMove.k], attack ? [id, k] : null, ROSTER[id].moves[k].name);
    if (!isOver(next)) assert.equal(canFire(next, 1, 1), attack);
  }
});

test('health that a move costs comes past the shield and is never the last of it; if both lose some, the enemy goes first', () => {
  const [{ self }] = ROSTER.fusling.moves[0].does, bite = (me) => act(fill(arena(['fusling', 'finlet'], ['coilbit', 'nebkit'], { me }), 0, 0), FIRE(0, 0));
  assert.deepEqual([[50, 9], [self, 0], [2, 0], [1, 0]].map(([hp, shield]) => { const s = bite({ hp, shield }); return [s.players[0].hp, s.players[0].shield, s.phase]; }), [[50 - self, 9, 'battle'], [1, 0, 'battle'], [1, 0, 'battle'], [1, 0, 'battle']]);
  assert.deepEqual(bite({ hp: 50 }).last.steps[1], { t: 'hit', seat: 0, n: self, block: 0, hp: 50 - self, shield: 0, why: 'self' });
  const { bleed } = ROSTER.fusling.evolve[0].every[0], lose = (me, foe) => act(risen(['fusling', 'finlet'], { me, foe }, [1, 0]), END);
  assert.deepEqual([lose({ hp: 50, shield: 9 }, { hp: 60, shield: 9 })].map(({ players: [p, q] }) => [p.hp, p.shield, q.hp, q.shield]), [[50 - bleed, 9, 60 - bleed, 9]]);
  assert.deepEqual([lose({ hp: 1 }, { hp: 1 }).winner, lose({ hp: 1 }, { hp: 60 }).winner], [0, 1]);
});

test('a last stand: once, whatever would be the end is not', () => {
  const back = Math.round((25 * HEALTH.normal) / 100), { hit, times } = ROSTER.sporling.moves[1].does[0], s = fill(arena(['sporling', 'finlet'], ['fusling', 'nebkit'], { foe: { hp: hit, stand: 25 } }), 0, 0), next = act(s, FIRE(0, 1));
  const [first, stand, second] = next.last.steps.slice(1);
  assert.deepEqual([first.hp, first.saved, stand, second.hp], [0, true, { t: 'stand', seat: 1, n: back, hp: back }, back - hit], 'the hits after that one count again');
  assert.deepEqual([next.players[1].stand, next.players[1].hp, next.phase, next.log.at(-1).acts[1]], [0, back - (times - 1) * hit, 'battle', { kind: 'stand', seat: 1, heal: back }]);
  const end = clone(s); Object.assign(end.players[1], { hp: hit, stand: 0 });
  assert.deepEqual([act(end, FIRE(0, 1)).phase, vetted(next).last.steps], ['over', next.last.steps]);
  // Burn, spikes and what both lose count as well.
  const burned = act(arena(['sporling', 'finlet'], ['fusling', 'nebkit'], { foe: { hp: 3, burn: 9, stand: 25 } }), END), stung = act(fill(arena(['sporling', 'finlet'], ['fusling', 'nebkit'], { me: { hp: 2, stand: 25 }, foe: { spikes: 4 } }), 0, 0), FIRE(0, 1));
  assert.deepEqual([burned.players[1].hp, stung.players[0].hp], [back, back - 4 * (times - 1)]);
});

test('zaps: matches of four or more and those of a chain reaction hurt the enemy, and that is no attack', () => {
  const s = (top) => ({ arena: 'crystals', board: LINES[top], fresh: 1, me: { zaps: 3, next: 5, rage: 2, sparks: 1 }, foe: { spikes: 4, bridge: 1 } }), after = (top, n) => hunt(LINES[top], 0, 7, calm(n), s(top))[1];
  for (const [top, n] of [[3, 0], [4, 1], [5, 1]]) {
    const next = after(top, 1), zaps = steps(next, 'hit');
    assert.deepEqual(zaps.map((h) => [h.seat, h.n, h.why]), Array(n).fill([1, 3, 'zap']), `${top} gems`);
    if (n) assert.ok(range(top).includes(zaps[0].at));
    assert.deepEqual([next.players[0].hp, next.players[0].next, next.players[1].bridge, next.players[1].burn, next.fresh, next.log.at(-1).zap], [HEALTH.normal, 5, 1, 0, 1, n ? 3 : undefined]);
  }
  const chain = hunt(QUIET, 0, 7, (x) => steps(x, 'clear').length > 1 && steps(x, 'clear').every((e) => e.groups.every(([, at]) => at.length === 3)), s(3))[1], [, ...fell] = steps(chain, 'clear').map((e) => e.groups.length);
  assert.equal(steps(chain, 'hit').length, sum(fell), 'the first match is no part of the chain');
  // Some of it is there from the start of the battle, and every use of the move adds to that.
  const [{ zaps, from }] = ROSTER.voltray.moves[0].does, begin = fill(arena(['voltray', 'finlet'], ['coilbit', 'nebkit']), 0, 0), used = act(begin, FIRE(0, 0));
  assert.deepEqual([begin, used].map((x) => x.players.map((p) => p.zaps)), [[from, 0], [from + zaps, 0]]);
  assert.deepEqual(used.log.at(-1).acts[0].signs, [['zaps', zaps]]);
});

test('the matches of a turn are counted, and start again with the next one', () => {
  const s = arena(['voltray', 'finlet'], ['coilbit', 'nebkit'], { arena: 'crystals' }), first = act(s, { type: 'swap', a: 3, b: 4 }), [, second] = hunt(QUIET, 0, 7, calm(1));
  assert.deepEqual([first.players[0].matched, second.players[0].matched, steps(second, 'clear')[0].matched], [0, 1, 1]);
  assert.deepEqual(act(second, END).players.map((p) => p.matched), [0, 0]);
});

test('stolen charge goes to those who can use it, as far as they have room', () => {
  const [{ drain }] = ROSTER.inkpip.evolve[1].once, s = arena(['inkpip', 'coilbit'], ['nebkit', 'finlet'], { me: { berries: EVOLVE_COST[1] } }), [ink, coil] = s.players[0].team;
  assert.equal(drain, 'all');
  ink.evolved = 1; ink.charge = { W: 0, C: 1 }; coil.charge = { E: ROSTER.coilbit.full.E - 2 };
  s.players[1].team[0].charge = { E: 7, C: 5 }; s.players[1].team[1].charge = { W: 40 };
  const next = act(s, EVOLVE(0)), room = ROSTER.inkpip.full;
  assert.deepEqual(next.players.map((p) => p.team.map((mon) => mon.charge)), [[{ W: room.W, C: Math.min(room.C, 6) }, { E: ROSTER.coilbit.full.E }], [{ E: 0, C: 0 }, { W: 0 }]]);
  assert.deepEqual(steps(next, 'drain')[0].lost, [[0, 'E', 7], [0, 'C', 5], [1, 'W', 40]]);
});

test('Glint takes from the colour it has the most of and gives the one it has the least of, and its card names both', () => {
  const [{ trade }] = ROSTER.prismite.moves[0].does, { most } = ROSTER.prismite.moves[0].cost, [who] = READERS;
  for (const [had, from, to] of [[{ F: 5, W: 1, L: 2, E: 0, C: 4 }, 'F', 'E'], [{ F: 3, W: 3, L: 3, E: 3, C: 3 }, 'F', 'W'], [{ F: 0, W: 0, L: 0, E: 0, C: most }, 'C', 'F']]) {
    const s = arena(['prismite', 'finlet'], ['coilbit', 'nebkit']); s.players[0].team[0].charge = { ...had };
    const next = act(s, FIRE(0, 0));
    assert.deepEqual(next.players[0].team[0].charge, { ...had, [from]: had[from] - most, [to]: had[to] + trade });
    assert.deepEqual([steps(next, 'fire')[0].paid, steps(next, 'charge')], [{ [from]: most }, [{ t: 'charge', gain: [[0, to, trade]] }]]);
    assert.match(moveCard(s.players[0].team[0], 0, s, who).lines.join(' '), new RegExp(`Right now that is ${most} ${GEM_NAMES[from]} for ${trade} ${GEM_NAMES[to]}\\.`));
  }
  const poor = arena(['prismite', 'finlet'], ['coilbit', 'nebkit']); poor.players[0].team[0].charge = Object.fromEntries(COLOURS.map((g) => [g, most - 1]));
  assert.equal(canFire(poor, 0, 0), false);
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

test('every move can be used so often in a turn and no more, an extra turn counts anew, and an echo does not count', () => {
  const [who] = READERS;
  if (USES === Infinity) return;
  for (const id of IDS.filter((x) => x !== 'beatkin')) for (const k of [0, 1]) { // its own moves are at work below
    let s = fill(fill(arena([id, 'beatkin'], other(id, 3).filter((x) => x !== 'beatkin').slice(0, 2), { foe: { hp: 9000, max: 9000 }, me: { hp: 100, next: 5 } }), 0, 0, 9), 0, 1, 9);
    s.lastMove = null;
    for (let n = 0; n < USES; n++) {
      assert.deepEqual([s.players[0].team[0].fired[k], canFire(s, 0, k)], [n, true], `${id} ${k}`);
      assert.ok(moveCard(s.players[0].team[0], k, s, who).lines.includes(`Used ${n} of ${USES} this turn.`));
      assert.doesNotMatch(moveCard(s.players[1].team[0], k, s, { seat: 1, mine: false, name: 'Ben' }).lines.join(' '), /this turn\.$/, 'it is not their turn');
      s = clone(act(s, FIRE(0, k)));
      if (k === 1 && s.players[0].again) break; // Overtime has a limit of its own
      Object.assign(s.players[0], { hp: 100, next: 5 }); for (const g of Object.keys(s.players[0].team[0].charge)) s.players[0].team[0].charge[g] = 90;
    }
    const [mon, beat] = s.players[0].team;
    if (mon.fired[k] < USES) continue;
    assert.ok(canFire(s, 1, 0) && sum(beat.fired) === 0, 'the other one counts for itself');
    assert.deepEqual([canFire(s, 0, k), act(s, FIRE(0, k)), mon.fired[1 - k]], [false, s, 0]);
    assert.equal(moveLine(mon, k, s, 0), `Used ${times(USES)} this turn`, 'the button says why it is dark');
    assert.match(moveCard(mon, k, s, who).lines.at(-1), /^Used (\d+) of \1 this turn, so it cannot be used again before the next one\.$/);
    assert.ok(!legal(s).some((a) => a.type === 'fire' && a.m === 0 && a.k === k));
    if (s.lastMove) { assert.deepEqual(act(s, FIRE(1, 1)).players[0].team.map((x) => x.fired), [mon.fired, [0, 1]], 'Encore repeats it all the same'); }
    const [none, extra] = [0, 1].map((again) => { const x = clone(s); x.players[0].again = again; x.players[1].slow = 0; return x; });
    assert.deepEqual([act(none, END), act(extra, END)].map((x) => [x.turn, x.players[0].team[0].fired]), [[1, [0, 0]], [0, [0, 0]]]);
    assert.deepEqual(vetted(s).players, s.players);
  }
});

/** Bots that never save anything: whatever is ready goes off at once. One does not care what, one begins with what brings gems, swaps and turns, and one with what is cheap. */
const feeds = ({ does }) => does.some((e) => e.clear || e.again || e.paint || e.swaps || e.trade || e.each?.some((x) => x.paint));
const HASTY = [() => 0, (move) => (feeds(move) ? 0 : move.does[0].echo ? 1 : 2), ({ cost }) => sum(cost) / 5];
/** Those that can go on the longest: their moves bring gems, charge, swaps or turns. Everything that an arena does makes such turns longer. */
const LONGEST = [['voidling', 'beatkin'], ['voidling', 'nebkit'], ['finlet', 'voltray'], ['finlet', 'snipkin'], ['sporling', 'snipkin'], ['sporling', 'beatkin'], ['voltray', 'nebkit'], ['voltray', 'coilbit'], ['prismite', 'voidling'], ['prismite', 'sporling'], ['tockling', 'voidling'], ['tockling', 'finlet']];
test('no turn goes on for ever and nobody keeps the turn, whatever the arena gives and whoever plays with whom', () => {
  const rng = createRng('long turns');
  for (const at of ARENA_IDS) {
    const goes = [];
    for (const [i, [a, b]] of LONGEST.entries()) for (const [j, rank] of HASTY.entries()) {
      const next = LONGEST[(i + j + 1) % LONGEST.length], [c, d] = next.includes(a) || next.includes(b) ? rng.shuffle(IDS.filter((id) => id !== a && id !== b)) : next;
      let s = { ...setup({ seed: `long turn ${a} ${b} ${j}`, options: { health: 'normal', arena: at }, startingSeat: 1 }), offer: [c, a, b, d] }, moves = 0, turns = 1;
      for (const id of s.offer) s = reduce(s, { type: 'pick', id }, { seat: s.turn, now: 0 });
      if (j) for (const p of s.players) for (const mon of p.team) mon.evolved = LAST_FORM; // the longest turns there can be, from the first one on
      while (!isOver(s)) {
        const mine = s.players[s.turn].team, ready = [0, 1].flatMap((m) => [0, 1].filter((k) => canFire(s, m, k)).map((k) => ({ type: 'fire', m, k, first: rank(movesOf(mine[m])[k]) + rng.next() / 2 })));
        const action = ready.sort((x, y) => x.first - y.first)[0] ?? decide(s, () => 'quick', () => rng.next()), after = reduce(s, action, { seat: s.turn, now: 0 });
        assert.notEqual(after, s);
        if (action.type === 'fire') moves++;
        if (after.turn !== s.turn || isOver(after)) { goes.push([moves, `${mine[0].id} and ${mine[1].id}`]); moves = 0; turns = 1; } else if (after.turns !== s.turns) turns++; // an extra turn is still the same go
        assert.ok(moves < 200 && turns < 4, `${at}: ${mine[0].id} and ${mine[1].id} do not come to an end`); // three, if the other one has neither a swap nor a move in between
        s = after;
      }
    }
    goes.sort((x, y) => y[0] - x[0]);
    const [n] = goes[Math.floor(goes.length / 100)];
    assert.ok(goes[0][0] > 1 && n <= 40, `${at}: one go in a hundred has ${n} moves or more, the longest ${goes.slice(0, 3).map((g) => `${g[0]} (${g[1]})`).join(', ')}`);
  }
});

test('every arena counts the gems of a match alike, whatever their colour: once, or twice with doubled matches, and never twice when a move collects them', () => {
  for (const at of ARENA_IDS) for (const double of [0, 1]) {
    const team = (id, change) => arena([id, 'prismite'], ['coilbit', 'nebkit'], { arena: at, me: { double }, ...change }); // the second one takes every colour
    const counted = (s) => {
      for (const e of steps(s, 'clear')) {
        const all = (g) => sum(e.groups.filter(([gem]) => gem === g || gem === '*').map(([, cells]) => cells.length * (e.by === 'match' ? 1 + double : 1)));
        for (const g of COLOURS) assert.equal(sum(e.gain.filter((x) => x[0] === 1 && x[1] === g).map((x) => x[2])), all(g), `${at}: ${g} by ${e.by}`);
        assert.equal(e.berries, all('B'));
      }
      return steps(s, 'clear');
    };
    for (const g of GEMS) for (const second of [g, '*']) {
      const board = [...QUIET.replace(RegExp(`[F${g}]`, 'g'), (c) => (c === 'F' ? g : 'F'))].with(1, second).join('');
      const [first] = counted(act(team('finlet', { board }), { type: 'swap', a: 0, b: 7 }));
      assert.deepEqual([first.groups[0][0], g === 'B' ? first.berries : first.gain.find((x) => x[0] === 1)[2]], [g, 3 + 3 * double], 'with a rainbow gem in it as well');
    }
    for (const [id, k] of [['voidling', 0], ['cinderpaw', 1]]) {
      let followed = 0;
      for (let i = 0; i < 60 && followed < 3; i++) { const [took, ...after] = counted(act(fill(team(id, { seed: `alike ${i}` }), 0, 0), { type: 'fire', m: 0, k })); assert.notEqual(took.by, 'match'); followed += after.length; }
      assert.ok(followed > 0, 'matches that follow were among them');
    }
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
    for (const e of after) assert.equal(e.berries, (e.by === 'match' ? 2 : 1) * size(e, 'B'), 'and the matches that follow twice again');
  }
});

test('the charge of the arena goes to both monsters, where each lacks the most', () => {
  const [, plain] = hunt(FOUR, 0, 7, calm(1), { mine: ['snipkin', 'finlet'], arena: 'crystals' }), { full } = ROSTER.snipkin, [{ charge: n }] = powerOf('crystals', 4), rich = clone(plain);
  assert.deepEqual(plain.players[0].team[1].charge, { W: n }, 'four fire gems are nothing to either of them');
  fill(rich, 0, 0, 7); rich.players[0].team[0].charge.L -= n; rich.players[0].team[1].charge.W = 0; rich.board = FOUR;
  const next = act(rich, { type: 'swap', a: 0, b: 7 });
  assert.deepEqual(steps(next, 'charge')[0].gain, [[0, 'L', n], [1, 'W', n]]);
  assert.equal(full.L * 7, next.players[0].team[0].charge.L - sum(steps(next, 'clear').flatMap((e) => e.gain).filter((g) => g[0] === 0 && g[1] === 'L').map((g) => g[2])) - sum(steps(next, 'charge').slice(1).flatMap((e) => e.gain).filter((g) => g[0] === 0 && g[1] === 'L').map((g) => g[2])));
});

// ---------------------------------------------------------------- what evolving brings

test('a monster evolves twice, each time for its own price, and the arena has no part in it', () => {
  assert.ok(EVOLVE_COST.length === LAST_FORM && EVOLVE_COST.every((n) => Number.isInteger(n) && n > 0));
  for (const at of ARENA_IDS) {
    let s = arena(['kilnling', 'twigator'], ['coilbit', 'nebkit'], { arena: at, swaps: 9, me: { berries: sum(EVOLVE_COST) + 5, hp: 20 } });
    for (const [i, form] of [1, LAST_FORM].entries()) {
      assert.equal(canGrow(s, 0), true, `${at}, for the ${i + 1}. time`);
      const next = act(s, { type: 'evolve', m: 0 }), came = steps(next, 'clear');
      assert.deepEqual([next.players[0].team.map((mon) => mon.evolved), next.players[0].berries, next.swaps], [[form, 0], s.players[0].berries - EVOLVE_COST[i] + sum(came.map((e) => e.berries)), s.swaps - 1 + sum(steps(next, 'swaps').map((e) => e.n))]);
      assert.deepEqual([next.last.steps[0].t, steps(next, 'every').length], ['evolve', i]);
      if (!came.length) assert.deepEqual(next.last.steps.filter((e) => e.arena || e.t === 'power'), []);
      s = next;
    }
    s = { ...clone(s), swaps: 9 }; s.players[0].berries = 99;
    assert.deepEqual([canGrow(s, 0), canGrow(s, 1), act(s, { type: 'evolve', m: 0 })], [false, true, s], 'a third time there is none');
  }
});

test('what comes every turn comes when it evolves, as every turn of its own begins, and goes on after the next evolution', () => {
  const shield = given('snipkin', 'shield'), max = given('twigator', 'max');
  for (const forms of [[0, 1], [1, 0], [1, 1], [LAST_FORM, 1], [LAST_FORM, LAST_FORM]]) {
    const mine = act(risen(['snipkin', 'twigator'], { me: { hp: 50 } }, forms), END), all = ['snipkin', 'twigator'].flatMap((id, m) => (forms[m] ? [{ t: 'every', m, id, form: 1 }] : []));
    assert.deepEqual([mine.turn, mine.last.steps[0].t, steps(mine, 'every')], [0, 'turn', all]);
    assert.deepEqual([mine.players[0].shield, mine.players[0].max], [forms[0] ? shield : 0, HEALTH.normal + (forms[1] ? max : 0)]);
    assert.deepEqual(turnsAfter(mine, 2, (x) => steps(x, 'every').length), [0, all.length], 'and in no turn of the other one');
  }
  const s = arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { swaps: 3, me: { berries: sum(EVOLVE_COST) } }), once = act(s, EVOLVE(0));
  assert.deepEqual([once.players[0].shield, act(once, EVOLVE(0)).players[0].shield], [shield, shield], 'the second evolution does not bring the first one again');
  // An extra turn is a turn as well.
  const mine = act(fill(risen(['tockling', 'snipkin'], { me: { hp: 50 } }), 0, 0), END), extra = act(act(mine, FIRE(0, 1)), END);
  assert.deepEqual([extra.turn, extra.overtime, extra.players[0].shield], [0, 1, 2 * shield]);
});

test('some of it begins with the next turn, and some comes as a turn ends', () => {
  for (const id of IDS) for (const [i, { every, later, ends }] of ROSTER[id].evolve.entries()) {
    if (!every.length || !(later || ends)) continue;
    const s = arena([id, 'snipkin'], ['coilbit', 'nebkit'], { me: { berries: EVOLVE_COST[i] } }); s.players[0].team[0].evolved = i;
    const next = act(s, EVOLVE(0)), theirs = act(next, END), mine = act(theirs, END), step = { t: 'every', m: 0, id, form: i + 1 }, has = (x) => x.last.steps.some((e) => e.t === 'every' && e.form === i + 1 && e.id === id);
    assert.deepEqual([has(next), has(theirs), has(mine)], [false, ends, !ends], id);
    const { steps: all } = (ends ? theirs : mine).last;
    assert.equal(all.findIndex((e) => e.t === 'every' && e.form === step.form) < all.findIndex((e) => e.t === 'turn'), ends, 'before the turn of the other one begins, or right after it is mine');
  }
});

test('both monsters bring theirs before any gems match, and only then all matches come', () => {
  let matched = 0;
  for (let i = 0; i < 60; i++) {
    const next = act(risen(['finlet', 'nebkit'], { seed: `both ${i}`, arena: 'crystals' }, [1, 1]), END), [turn, first, paint, second, some, ...rest] = next.last.steps;
    assert.deepEqual([turn, first, paint, second, some].map((e) => e.t), ['turn', 'every', 'paint', 'every', 'clear']);
    assert.ok(some.by === 'some' && rest.every((e) => e.t !== 'clear' || e.by === 'match') && !matches(decode(next.board)).length, 'nothing is left lying there');
    matched += rest.length > 0;
  }
  assert.ok(matched > 0 && matched < 60, `${matched} of 60`);
});

test('what comes every turn is no attack: nothing is added to it, and nothing is used up by it', () => {
  const s = risen(['fusling', 'tockling'], { turns: RED_MOON, me: { next: 5, rage: 3, hp: 50, spikes: 4, sparks: 1 }, foe: { bridge: 1 } }, [1, 1]), next = act(s, END), bleed = given('fusling', 'bleed');
  assert.deepEqual(steps(next, 'hit').map((h) => [h.seat, h.n, h.why]), [[1, bleed, 'every'], [0, bleed, 'self'], [1, 4, 'every']]);
  assert.deepEqual([next.fresh, next.players[0].next, next.players[1].bridge, next.players[1].burn, next.lastMove], [1, 5, 1, 0, null]);
});

test('burn comes before that, and whoever is beaten by it brings nothing any more', () => {
  const max = given('twigator', 'max'), mine = act(risen(['snipkin', 'twigator'], { me: { hp: 9, burn: 4, shield: 1 } }, [1, 1]), END), end = act(risen(['snipkin', 'twigator'], { me: { hp: 4, burn: 4 } }), END);
  assert.deepEqual(mine.last.steps.map((e) => e.t), ['turn', 'hit', 'status', 'every', 'shield', 'every', 'max']);
  assert.deepEqual([mine.players[0].hp, end.winner, steps(end, 'every')], [9 - 3 + max, 1, []]);
  const last = act(risen(['fusling', 'snipkin'], { foe: { hp: given('fusling', 'bleed') } }), END);
  assert.deepEqual([last.winner, last.last.steps.map((e) => e.t)], [0, ['turn', 'every', 'hit']], 'and it can win the match');
});

test('the step of a new turn says what is running then, before any of it changes', () => {
  const next = act(risen(['beatkin', 'voltray'], { me: { slow: 1, held: 2, next: 1, burn: 6, hot: 1 }, foe: { rage: 4 } }), END), [turn] = next.last.steps;
  assert.deepEqual([turn.swaps, turn.less, next.swaps], [SWAPS - 1, 1, SWAPS - 1 + given('voltray', 'swaps')]);
  assert.deepEqual(Object.keys(turn.status[0]).sort(), [...STATUS].sort());
  assert.deepEqual([turn.status[0].next, turn.status[0].held, turn.status[0].burn, turn.status[0].hot, turn.status[1].rage, next.players[0].burn], [1, 2, 6, 1, 4, 5]);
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

test('only attacks use up the bonus of the first one: moves without damage, large matches and evolutions do not', () => {
  for (const id of IDS) for (const k of [0, 1]) for (let i = 0; i < 3; i++) {
    const s = moment(id, `first ${id} ${k} ${i}`), [mon] = s.players[0].team;
    s.fresh = 1; s.players[1].bridge = 0;
    for (const [g, n] of Object.entries(askOf(mon, k).pay)) mon.charge[g] = Math.max(mon.charge[g], n);
    const next = act(s, FIRE(0, k)), effects = effectsOf(mon, k);
    if (next !== s) assert.equal(next.fresh, attacks(effects) || effects[0].echo ? 0 : 1, ROSTER[id].moves[k].name);
  }
  for (const at of ARENA_IDS) assert.equal(hunt(LINES[5], 0, 7, (x) => x.turn === 0, { arena: at, fresh: 1 })[1].fresh, 1, at);
  for (const id of IDS) { const s = arena([id, other(id)[0]], other(id, 3).slice(1), { fresh: 1, me: { berries: EVOLVE_COST[0] } }); assert.equal(act(s, EVOLVE(0)).fresh, 1, id); }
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

test('some keep more: one monster can have more room of its own, and one can make more for both of its team', () => {
  const rooms = IDS.map((id) => [id, ...range(LAST_FORM + 1, (evolved) => roomOf([{ id, evolved }]))]).filter(([, ...n]) => n.some((x) => x !== 1)), [[id, ...room], ...none] = rooms, mate = other(id)[0], { full } = ROSTER[mate];
  assert.deepEqual(none, [], 'there is one of them');
  for (const at of ['lava', KEEPS]) for (let form = 0; form <= LAST_FORM; form++) {
    const s = arena([mate, id], other(id, 3).slice(1), { arena: at }), [mon, big] = s.players[0].team; big.evolved = form;
    for (const g of Object.keys(mon.charge)) mon.charge[g] = 500;
    const after = act(s, END), most = Object.fromEntries(Object.entries(full).map(([g, n]) => [g, n * room[form] * keepsCharge(at)]));
    assert.deepEqual([after.players[0].team[0].charge, mostOf(at, mon, s.players[0].team)], [most, most]);
  }
  for (const x of IDS.filter((y) => ROSTER[y].store)) assert.deepEqual(storeOf({ id: x }), { ...ROSTER[x].full, ...ROSTER[x].store });
});

test('what will fade can be read before it does, and it is exactly that', () => {
  for (const id of IDS) for (const who of READERS) {
    const s = arena([id, other(id)[0]], other(id, 3).slice(1), { arena: 'lava' }), [mon, mate] = s.players[0].team, most = mostOf('lava', mon, [mon, mate]), figures = (text) => (text.match(/\d+/g) ?? []).map(Number), said = (x) => growCards(x.players[0].team[0], x, who).at(-1);
    mon.charge = { ...most };
    assert.deepEqual([said(s).title, said(s).lines.length], ['Charge', 1], 'exactly enough is not too much');
    assert.match(said(s).lines[0], /^When the turn ends it keeps up to \d.*[a-z]\.$/);
    assert.deepEqual([...new Set(figures(said(s).lines[0]))], [...new Set(Object.values(most))]);
    for (const [i, g] of Object.keys(most).entries()) mon.charge[g] += i + 1;
    const { title, lines } = said(s), [{ lost }] = steps(act(s, END), 'fade');
    assert.equal(title, 'Too much charge');
    assert.deepEqual(figures(lines[0]), lost.filter(([m]) => !m).map(([, , n]) => n));
    assert.ok(lines.length === 2 && lines.every((x) => /^[A-Z\d][^\n]*\.$/.test(x) && x.length <= 112), lines.join(' '));
    const there = { ...clone(s), arena: KEEPS };
    assert.match(said(there).lines.at(-1), /, more than anywhere else\.$/);
    assert.deepEqual([...new Set(figures(said(there).lines.at(-1)))], [...new Set(Object.values(mostOf(KEEPS, mon, [mon, mate])))]);
  }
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

test('burn at the start of a turn can end the match too', () => {
  const s = arena(['embercrow', 'finlet'], ['coilbit', 'nebkit'], { foe: { hp: 4, burn: 5 } }), end = act(s, { type: 'end' });
  assert.deepEqual([end.phase, end.winner, end.players[1].hp], ['over', 0, 0]);
});

// ---------------------------------------------------------------- whatever comes in

test('malformed, impossible and wrong-seat actions change nothing', () => {
  const battle = fill(arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit']), 0, 0), choosing = setup({ seed: 'junk', options: {}, startingSeat: 0 });
  const odd = [undefined, null, NaN, -1, 1.5, 42, 1e9, '0', '1', 'length', 'at', '__proto__', 'constructor', {}, [], [0], [1], true];
  const junk = [
    ...odd, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' }, {},
    ...odd.flatMap((x) => [{ type: 'swap', a: x, b: 7 }, { type: 'swap', a: 0, b: x }, { type: 'fire', m: x, k: x }, { type: 'fire', m: 0, k: x }, { type: 'fire', m: x, k: 0 }, { type: 'evolve', m: x }, { type: 'pick', id: x }, { type: x }]),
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
    const raw = { ...clone(real), arena: odd, board: LINES[5] }, next = act(raw, { type: 'swap', a: 0, b: 7 });
    assert.equal(steps(next, 'clear')[0].groups[0][1].length, 5);
    assert.deepEqual(next.last.steps.filter((e) => e.arena), [], 'no arena, nothing from it');
  }
  assert.doesNotMatch(JSON.stringify(clean), /<|constructor|__proto__/);
  assert.deepEqual([clean.fresh, clean.overtime], [0, 0]);
  for (const odd of [undefined, null, evil, 7, {}, [], NaN, -3, Infinity]) { const { fresh, overtime } = vetted({ ...real, fresh: odd, overtime: odd }); assert.ok([fresh, overtime].every((n) => n === 0 || n === 1)); }
  for (const [odd, form] of [[evil, 0], [true, 0], [-1, 0], [1, 1], [LAST_FORM, LAST_FORM], [LAST_FORM + 1, 0], [1.5, 0], [null, 0], [{}, 0]]) {
    const changed = clone(real), [mon] = changed.players[0].team;
    mon.evolved = odd; changed.last.steps = [{ t: 'evolve', m: 0, id: mon.id, form: odd }, { t: 'turn', seat: 0, swaps: 3, status: odd }, { t: 'every', m: odd, id: evil }, { t: 'power', at: odd, size: odd }, { t: 'heal', seat: 0, n: odd, hp: odd, food: odd }];
    const { players: [{ team: [{ evolved }] }], last: { steps: [came, turn, every, power, heal] } } = vetted(changed);
    assert.deepEqual([evolved, came.form, turn.status.length, every.m, IDS.includes(every.id)], [form, form || 1, 2, odd === 1 ? 1 : 0, true], String(odd));
    assert.ok(Number.isInteger(power.at) && power.at >= 0 && power.at < CELLS && power.size === LARGE && Number.isInteger(heal.n) && Number.isInteger(heal.hp), String(odd));
    assert.equal(heal.food, odd === true ? true : undefined);
    assert.ok(turn.status.every((p) => Object.values(p).every((n) => n === 0)));
  }
  assert.equal(clean.board.length, CELLS);
  assert.ok(clean.players.every((p) => p.team.length === 2 && Number.isInteger(p.hp)));
  assert.equal(clean.last.steps.length, 3);
  const log = vetted({ ...real, log: [
    { n: evil, seat: evil, burn: evil, fed: 6, gems: { F: 3, W: evil, [evil]: 4 }, acts: [{ kind: 'fire', id: evil, k: 0 }, { kind: evil, id: 'finlet' }, null, { kind: 'fire', id: 'finlet', k: evil, evolved: evil, dmg: 9, heal: evil, signs: [[evil, 1], ['burning', evil], ['steal', 2], ['drain', 0], ['steal', -1], ['ice', 1e9], ['__proto__', 1], 7] }, { kind: 'power', id: evil, times: 2, signs: [['gems', 9], ['charge', evil]] }, { kind: 'evolve', id: evil }, { kind: 'match', shield: 10 }] }, evil, null, ...Array(500).fill({ n: 1 }),
  ] }).log;
  assert.equal(log.length, 60);
  assert.deepEqual(log[0], { n: 0, seat: 0, burn: 0, fed: 6, gems: { F: 3 }, acts: [{ kind: 'fire', id: 'finlet', k: 0, dmg: 9, signs: [['steal', 2]] }, { kind: 'power', times: 2, signs: [['gems', 9]] }] }); // a sign with nothing in it would have no picture
  assert.deepEqual(log[1], { n: 0, seat: 0, gems: {}, acts: [] });
});

/** A state with these numbers everywhere a player has one. */
function swollen(n) {
  const s = clone(arena(['voidling', 'beatkin'], ['inkpip', 'tockling'], { seed: 'swollen' }));
  for (const p of s.players) {
    for (const key of Object.keys(p)) if (typeof p[key] === 'number' && !['hp', 'max'].includes(key)) p[key] = n;
    for (const mon of p.team) { mon.used = n; mon.evolved = LAST_FORM; for (const g of Object.keys(mon.charge)) mon.charge[g] = n; }
  }
  return Object.assign(s, { swaps: n, lastMove: { id: 'voidling', k: 1, evolved: LAST_FORM, used: n } });
}
test('absurd numbers from the other page crash nothing, and nothing waits for them', () => {
  const sane = (n) => Number.isInteger(n) && n >= 0 && n <= 9999;
  const actions = [{ type: 'swap', a: 0, b: 7 }, { type: 'evolve', m: 0 }, { type: 'evolve', m: 1 }, { type: 'end' }, ...[0, 1].flatMap((m) => [0, 1].map((k) => ({ type: 'fire', m, k })))];
  for (const n of [1e4, 2 ** 31, Number.MAX_SAFE_INTEGER, 1e308, Infinity, -7, 0.5, null, '7', [], {}]) for (const action of actions) {
    let s = swollen(n);
    for (let i = 0; i < 3; i++) s = reduce(s, action, { seat: s.turn, now: 0 });
    const v = vetted(JSON.parse(JSON.stringify(s)));
    for (const p of v.players) {
      for (const key of Object.keys(p)) if (typeof p[key] === 'number') assert.ok(sane(p[key]), `${key} ${p[key]}`);
      for (const mon of p.team) for (const x of [mon.used, ...Object.values(mon.charge)]) assert.ok(sane(x));
    }
    assert.ok(sane(v.swaps));
  }
});

test('a pile as big as nobody ever had stays as it is', () => {
  const s = swollen(300), most = { bridge: 2, burn: 99, hot: 9, slow: 2, held: 3, again: 1, double: 1, sparks: 9, stand: 25, firm: 1, grows: 9 };
  for (const p of s.players) Object.assign(p, most);
  s.swaps = 140;
  s.log.at(-1).acts = Array.from({ length: 160 }, () => ({ kind: 'fire', id: 'voidling', k: 0 }));
  for (const action of [{ type: 'end' }, { type: 'swap', a: 0, b: 7 }, { type: 'fire', m: 0, k: 0 }]) {
    const next = reduce(s, action, { seat: 0, now: 0 }), clean = vetted(next);
    assert.deepEqual([clean.players, clean.swaps, clean.log], [next.players, next.swaps, next.log]);
  }
});

// ---------------------------------------------------------------- whole matches

const COMPARED = ['phase', 'turn', 'first', 'offer', 'arena', 'board', 'swaps', 'turns', 'fresh', 'overtime', 'winner', 'log', 'last'];

test('two thousand random matches all end, and both sides always agree', () => {
  let longest = 0, turns = 0, powers = 0, fed = 0;
  for (let g = 0; g < 2000; g++) {
    const rng = createRng(`random ${g}`), options = { health: ['short', 'short', 'normal', 'short', 'short', 'long'][g % 6] };
    let s = setup({ seed: `match ${g}`, options, startingSeat: g % 2 }), mirror = g % 25 === 0 ? clone(s) : null;
    let extra = 0; // since the other one's turn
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
      powers += steps(next, 'power').length;
      fed += steps(next, 'heal').filter((e) => e.food).length;
      extra += steps(next, 'turn').filter((e) => e.again).length;
      assert.ok(extra < 2, `${extra} extra turns in one go`);
      if (next.turn !== s.turn) extra = 0;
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
          if (next.turn !== s.turn) for (const mon of next.players[s.turn].team) assert.ok(Object.entries(mostOf(next.arena, mon, next.players[s.turn].team)).every(([g, n]) => mon.charge[g] <= n), 'nobody keeps more than there is room for');
          assert.match(next.board, /^[FWLECB*fwlecb]{42}$/);
          const ice = /[a-z]/.test(next.board);
          assert.equal(next.frost !== null, ice, 'ice always belongs to somebody');
          assert.ok(ice || !isDead(decode(next.board)), 'without ice there is always something to match');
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
  assert.ok(powers > 2000 && fed > 200, `even without a plan both happen all the time: ${powers} and ${fed}`);
});

// ---------------------------------------------------------------- what the players see of it

test('the history has every turn: gems, moves, damage, healing, evolutions', () => {
  let s = arena(['cinderpaw', 'snaplet'], ['coilbit', 'nebkit'], { me: { berries: EVOLVE_COST[0] + 1, hp: 50 } });
  assert.deepEqual(s.log, [{ n: 1, seat: 0, gems: {}, acts: [] }]);
  s = act(s, { type: 'swap', a: 0, b: 7 });
  assert.equal(s.log.at(-1).gems.F >= 3, true);
  s = clone(s); fill(s, 0, 0); fill(s, 0, 1); s.swaps = 3;
  s = act(s, FIRE(0, 0));
  const [{ hit: maul, times: often, each: [{ burn }] }] = ROSTER.cinderpaw.moves[0].does, [{ hit: nip, each: [{ heal }] }] = ROSTER.snaplet.moves[0].does;
  assert.deepEqual(s.log.at(-1).acts, [{ kind: 'fire', id: 'cinderpaw', k: 0, dmg: often * maul, signs: [['burn', often * burn]] }], 'burn counts together');
  s = act(s, EVOLVE(0));
  assert.deepEqual(s.log.at(-1).acts[1], { kind: 'evolve', id: 'cinderpaw', evolved: 1, signs: [['grows', ROSTER.cinderpaw.evolve[0].once[0].grows]] });
  const before = JSON.stringify(s.log);
  let t = act(fill(clone(s), 0, 0), FIRE(0, 0));
  assert.equal(t.log.at(-1).acts[2].evolved, 1);
  assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  const { burn: pileUp } = t.players[1];
  t = act(act(t, FIRE(1, 0)), END);
  assert.deepEqual(t.log.at(-2).acts[3], { kind: 'fire', id: 'snaplet', k: 0, dmg: nip, heal });
  assert.deepEqual(t.log.at(-1), { n: 2, seat: 1, gems: {}, acts: [], burn: pileUp });
});

test('the history has a row for what every form brings in every turn, and an evolution has it in its own', () => {
  const s = act(risen(['snipkin', 'twigator'], { me: { hp: 50 } }, [1, LAST_FORM]), END), shield = given('snipkin', 'shield');
  assert.deepEqual(s.log.at(-1).acts, [{ kind: 'every', id: 'snipkin', evolved: 1, shield }, { kind: 'every', id: 'twigator', evolved: 1, heal: given('twigator', 'max') }]);
  const once = act(arena(['snipkin', 'finlet'], ['coilbit', 'nebkit'], { swaps: 3, me: { berries: sum(EVOLVE_COST) } }), EVOLVE(0)), again = act(once, EVOLVE(0));
  assert.deepEqual(again.log.at(-1).acts, [{ kind: 'evolve', id: 'snipkin', evolved: 1, shield }, { kind: 'evolve', id: 'snipkin', evolved: LAST_FORM, signs: [['bridge', 1]] }]);
  // What is counted there has a sign, whatever it is, and a card that says what it was.
  for (const id of IDS) for (let i = 0; i < 6; i++) {
    const state = moment(id, `rows ${id} ${i}`, LAST_FORM); state.turn = 1;
    const { log } = act(act(state, END), END);
    for (const { acts } of log) for (const { signs = [] } of acts) for (const [key, n] of signs) assert.match(pastCard(key, n).title, /^(?!.*(undefined|NaN|null)).*\w{3}/, `${key} ${n}`);
    assert.deepEqual(vetted({ ...clone(state), log }).log, log);
  }
});

test('the history says what came from the arena, all of a turn in one row, and what berries have healed', () => {
  /** What a row shows after matches of these sizes. */
  const shown = (at, sizes) => { const n = sum(sizes.map((size) => (size > LARGE ? 2 : 1))); return { crystals: ['charge', 4 * n], aurora: ['*', n], swamp: ['F', 3 * n], springs: ['gems', H * n], castle: ['gems', W * n], lava: ['gems', 9 * n] }[at]; };
  for (const at of ARENA_IDS) for (const size of [4, 5]) {
    let [, s] = hunt(LINES[size], 0, 7, (x) => steps(x, 'power').length === 1 && x.turn === 0, { arena: at });
    assert.deepEqual(s.log.at(-1).acts, [{ kind: 'power', times: 1, signs: [shown(at, [size])] }], at);
    assert.equal(sum(s.log.at(-1).gems), sum(steps(s, 'clear').flatMap((e) => e.groups.map(([, cells]) => cells.length))));
    // Whatever comes in between, there is one row for all of it.
    s = fill(clone(s), 0, 1); Object.assign(s, { board: LINES[4], swaps: 3 });
    const before = JSON.stringify(s.log), bite = act(s, { type: 'fire', m: 1, k: 0 }), more = act(bite, { type: 'swap', a: 0, b: 7 }), sizes = steps(more, 'power').map((e) => e.size), [power, nip, ...none] = more.log.at(-1).acts;
    assert.deepEqual([power.kind, power.times, nip.kind, nip.id, none], ['power', 1 + sizes.length, 'fire', 'finlet', []], at);
    if (sizes.length === 1) assert.deepEqual(power.signs, [shown(at, [size, 4])], at);
    assert.equal(JSON.stringify(s.log), before, 'an older state keeps its own history');
  }
  const fruit = arena(['snipkin', 'cinderpaw'], ['coilbit', 'nebkit'], { arena: 'crystals', board: QUIET.replaceAll('F', '?').replaceAll('B', 'F').replaceAll('?', 'B'), me: { hp: 50 } });
  for (const mon of fruit.players[0].team) mon.evolved = LAST_FORM;
  const fed = act(fruit, { type: 'swap', a: 0, b: 7 });
  assert.equal(fed.log.at(-1).fed, fed.players[0].hp - 50);
  assert.ok(fed.log.at(-1).acts.every((a) => a.kind !== 'heal'));
});

test('the history adds up: over whole matches it holds all gems and all damage, and never grows without end', () => {
  for (let g = 0; g < 40; g++) {
    const rng = createRng(`history ${g}`), gems = {}, seen = { dmg: 0, burn: 0, zap: 0 };
    let s = setup({ seed: `history ${g}`, options: { health: 'short' }, startingSeat: g % 2 });
    while (!isOver(s)) {
      const all = legal(s), moves = all.filter((a) => a.type === 'fire' || a.type === 'evolve');
      const swap = s.swaps && rng.next() < 0.9 ? someSwap(s, rng) : null;
      s = act(s, moves.length && rng.next() < 0.6 ? rng.pick(moves) : swap ? { type: 'swap', a: swap[0], b: swap[1] } : rng.pick(all));
      for (const e of steps(s, 'clear')) for (const [gem, cells] of e.groups) gems[gem] = (gems[gem] ?? 0) + cells.length;
      for (const e of steps(s, 'hit')) if (e.why === 'burn' || e.why === 'zap') seen[e.why] += e.n; else if (e.why !== 'self' && e.why !== 'spikes') seen.dmg += e.n; // what a move costs its own side is no damage of it
    }
    for (const [key, n] of s.log.flatMap((t) => t.acts.flatMap((a) => a.signs ?? []))) assert.match(pastCard(key, n).title, /^(?!.*(undefined|NaN|null)).*\w{3}/, `${key} ${n}`);
    assert.ok(s.log.length <= 60);
    if (s.turns > 60) continue;
    assert.deepEqual(s.log.map((t) => t.n), Array.from({ length: s.turns }, (_, i) => i + 1));
    const total = (pick) => s.log.reduce((n, t) => n + pick(t), 0);
    assert.deepEqual(Object.fromEntries(Object.keys(gems).map((k) => [k, total((t) => t.gems[k] ?? 0)])), gems);
    const zapped = sum(s.log.flatMap((t) => t.acts.flatMap((a) => (a.signs ?? []).filter(([key]) => key === 'zap').map(([, n]) => n))));
    assert.deepEqual([total((t) => t.acts.reduce((n, a) => n + (a.dmg ?? 0), 0)) + total((t) => t.zap ?? 0) + zapped, total((t) => t.burn ?? 0)], [seen.dmg + seen.zap, seen.burn]);
  }
});

test('a heap of any size is tidy: broad below, never higher than it may be, and no two gems in one place', () => {
  assert.deepEqual(heap(0, 5), { at: [], width: 0, height: 0 });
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
  for (const [id, k] of ATTACKS) for (let i = 0; i < 40; i++) {
    const s = moment(id, `now ${id} ${k} ${i}`, i % 3), [mon] = s.players[0].team;
    for (const [g, n] of Object.entries(askOf(mon, k).pay)) mon.charge[g] = Math.max(mon.charge[g], n);
    const words = moveLine(mon, k, s, 0), hits = strikes(act(s, FIRE(0, k))), [, often, each] = words.match(/(\d+) hits? of\u00a0(\d+)/) ?? [, 1, words.match(/(\d+) damage/)[1]];
    const more = Number(words.match(/(?:first |of\u00a0\d+ )\+(\d+)/)?.[1] ?? 0); // '3 hits of 5, first +8' and '1 hit of 5 +8'
    assert.deepEqual(hits, Array(Number(often)).fill(Number(each)).with(0, / first 0/.test(words) ? 0 : Number(each) + more), `${id}: ${words}`);
  }
  // Theirs will be the first attack of their turn.
  const s = arena(['cinderpaw', 'finlet'], ['coilbit', 'nebkit']);
  assert.deepEqual([0, 1].map((seat) => bonuses(s, seat).first), [0, FIRST_STRIKE]);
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
  assert.match(guide.map((p) => p.text).join(), new RegExp(`${SWAPS} swaps a turn.*use it, ${times(USES)} a turn at most\\..*${FIRST_STRIKE} more damage.*turn ${RED_MOON}.*${EVOLVE_COST[0]} berries and a swap, the second time ${EVOLVE_COST[1]},.*every berry heals you by ${BERRY_HEALS}\\..*match of four gives one more swap and sets off the arena\\. Five or more do the same, with twice as much`));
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
  assert.ok(lengths[30] >= 8 && lengths[30] <= 30, `the usual match has ${lengths[30]} turns`);
  assert.ok(lengths.at(-1) < 90);
});
