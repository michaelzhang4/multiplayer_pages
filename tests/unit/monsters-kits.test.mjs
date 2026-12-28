// What each of the 18 monsters can do: a test for each move and each evolution, and then the odd cases all of them share.
// Prices and numbers come from the roster, so that they can be balanced without touching this file. What a kit does is written down here once more.
// The rules in general (board, picks, burn, ice, history, cards) are in monsters.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import { hashState } from '../../js/core/values.js';
import { allCards, evolveCard, hasLine, lastCard, moveCard, moveLine, nextLine, stingOf } from '../../js/games/monsters/about.js';
import { ARENA_IDS } from '../../js/games/monsters/arenas.js';
import { CELLS, H, LARGE, W, decode, encode, isFrozen, matches, matching, newBoard } from '../../js/games/monsters/board.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, RED_MOON, SWAPS, USES, canFire, legal, mostOf, openFor, reduce, setup } from '../../js/games/monsters/logic.js';
import { IDS, LAST_FORM, ROSTER, askOf, effectsOf, movesOf } from '../../js/games/monsters/roster.js';
import { vetted } from '../../js/games/monsters/vet.js';

// ---------------------------------------------------------------- helpers

const clone = (x) => structuredClone(x);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** States and actions are frozen, so a rule that changed them in place would throw. */
const act = (s, action, seat = s.turn) => freeze(reduce(freeze(s), freeze(action), { seat, now: 0 }));

/** Nothing matches here, there are 8 electric, 8 leaf and 7 cosmic gems, and few new gems join in. Swapping cells 0 and 7 lines up three fire gems. */
const QUIET = ['WFFLECB', 'FLECWLE', 'LECWBEC', 'ECBLFCW', 'CWLFWBF', 'WLEBLFE'].join('');
/** Swapping cells 2 and 9 lines up four fire gems. */
const FOUR = ['FFWFECB', 'WLFCWLE', ...QUIET.slice(14).match(/.{7}/g)].join('');
/** Swapping cells 30 and 37 lines up three fire gems below, and three electric ones fall into place after them. */
const CHAIN = ['WFFLECB', 'FLECWLE', 'LECWBEC', 'ECBLFCW', 'LEFCWBF', 'FFEELFC'].join('');
/** Swapping cells 0 and 7 lines up three berries. */
const BERRIES = QUIET.replaceAll('F', 'b').replaceAll('B', 'F').toUpperCase();
/** So many swaps match something here that a dozen frozen gems cannot be in the way of all of them. */
const OPEN = ['BLECEEC', 'LELECCB', 'ELECWCC', 'FEFWCWC', 'FFWBWBW', 'BFFWLWW'].join('');
const count = (board, gem, rows = H) => [...board.slice(CELLS - rows * W)].filter((c) => c.toUpperCase() === gem).length;
const frozen = (board) => [...board].flatMap((c, i) => (/[a-z]/.test(c) ? [i] : []));
const ice = (board, cells) => [...board].map((c, i) => (cells.includes(i) ? c.toLowerCase() : c)).join('');

/** Two that never get in the way: no burn, no spikes, no ice. */
const FOES = ['coilbit', 'snipkin'];
/**
 * A battle in the middle of a turn of seat 0, which has attacked already, so that nothing is added to its hits. Monsters as an id or as { id, evolved, used, charge }.
 * `change`: { me, foe } for the players, and anything of the state.
 */
function battle(mine, theirs = FOES, { me, foe, ...change } = {}) {
  const teams = [mine, theirs].map((team) => team.map((x) => (typeof x === 'string' ? { id: x } : x))), ids = teams.map((team) => team.map((x) => x.id));
  let s = clone(setup({ seed: 'kits', options: { arena: change.arena ?? 'springs' }, startingSeat: 1 }));
  s.offer = [...new Set([...ids.flat(), ...IDS])].slice(0, 6);
  for (const id of [ids[1][0], ...ids[0], ids[1][1]]) s = act(s, { type: 'pick', id });
  s = clone(s);
  teams.forEach((team, seat) => team.forEach(({ charge, ...more }, m) => { const mon = s.players[seat].team[m]; Object.assign(mon, more); Object.assign(mon.charge, charge); }));
  Object.assign(s.players[0], me); Object.assign(s.players[1], foe);
  Object.assign(s, { board: QUIET, swaps: SWAPS, turns: 5, fresh: 0 }, change);
  return Object.assign(s, { log: [{ n: s.turns, seat: 0, gems: {}, acts: [] }] });
}
const change = (s, how) => { const t = clone(s); how(t, t.players[t.turn], t.players[1 - t.turn]); return t; };
/** Uses a move, with just what it costs, and sees to it that the rules let it. */
function use(s, m, k) {
  const ready = change(s, (_, me) => { const mon = me.team[m]; for (const [g, n] of Object.entries(askOf(mon, k).pay)) mon.charge[g] = Math.max(mon.charge[g], n); }), n = act(ready, { type: 'fire', m, k });
  assert.notEqual(n, ready, `${s.players[s.turn].team[m].id} can use move ${k}`);
  return n;
}
/** Evolves a monster, with the berries for it, and with a swap left, so that the turn goes on. */
function evolve(s, m) {
  const ready = change(s, (t, me) => { me.berries = EVOLVE_COST[me.team[m].evolved]; t.swaps = Math.max(2, t.swaps); }), n = act(ready, { type: 'evolve', m });
  assert.notEqual(n, ready);
  return n;
}
const end = (s) => act(s, { type: 'end' });
/** Both turns are over and it is the same player's again, who has attacked already: the bonus of the first attack is out of the way. */
const round = (s) => { const { turn } = s; let n = end(s); while (n.turn !== turn) n = end(n); return change(n, (t) => { t.fresh = 0; }); };
const swap = (s, a, b) => act(s, { type: 'swap', a, b });
/** Uses up a swap for nothing: one that matches no gems. */
const idle = (s) => { const good = matching(openFor(s, s.turn)).map(String); return act(s, legal(s).find((x) => x.type === 'swap' && !good.includes(`${x.a},${x.b}`))); };

const steps = (s, t, test = () => true) => s.last.steps.filter((e) => e.t === t && test(e));
/** The damage of every hit of an attack. */
const hits = (s) => steps(s, 'hit', (e) => e.why === 'move').map((e) => e.n);
/** Everything in what happened that has this key, for example each `status` of burn. */
const status = (s, key) => steps(s, 'status', (e) => e.key === key);
/** The numbers of a move, or of an evolution, as they are in the roster: numbers(id, 0).hit. */
const flat = (list) => Object.assign({}, ...list.flatMap((e) => [e, ...(e.each ?? [])]));
const numbers = (id, k) => flat(ROSTER[id].moves[k].does);
const gain = (id, form) => flat(Object.values(ROSTER[id].evolve[form - 1]).filter(Array.isArray).flat());
/** What a number comes to that depends on the moment, like { base: 10, plus: 1, per: 'shield' }: `many` is how much there is of it. */
const worth = ({ base = 0, plus, of = 1 }, many) => Math.round(base + plus * Math.floor(many / of));
/** What an evolution changes for good, for example lasting('snaplet', 1, 'times').by. */
const lasting = (id, form, what) => ROSTER[id].evolve[form - 1].always.find((x) => x.more === what);
/** The gems a step takes off the board, as cells. */
const cellsOf = (e) => e.groups.flatMap(([, cells]) => cells).sort((a, b) => a - b);
/** All that somebody has collected went to whoever uses it, once for each of their monsters, and the berries are theirs. Eaten gems are not collected. `before`: with the price still in it. */
function counts(before, after, seat = before.turn) {
  const paid = steps(after, 'fire')[0], double = (e) => (e.by === 'match' && before.players[seat].double ? 2 : 1), all = (gem) => sum(steps(after, 'clear', (e) => e.by !== 'eaten').map((e) => double(e) * sum(e.groups.filter(([g]) => g === gem || g === '*').map(([, cells]) => cells.length))));
  before.players[seat].team.forEach((mon, m) => { for (const g of Object.keys(mon.charge)) assert.equal(after.players[seat].team[m].charge[g], mon.charge[g] - (paid?.m === m ? paid.paid[g] ?? 0 : 0) + all(g), `${mon.id} gets its ${g}`); });
  assert.equal(after.players[seat].berries, before.players[seat].berries + all('B'), 'berries');
}
/** The state a move was used in: `use` had to add its price. */
const priced = (s, m, k) => change(s, (_, me) => { const mon = me.team[m]; for (const [g, n] of Object.entries(askOf(mon, k).pay)) mon.charge[g] = Math.max(mon.charge[g], n); });

test('the boards of these tests are what they say', () => {
  assert.equal(matching(decode(QUIET)).some(([a, b]) => a === 0 && b === 7), true);
  assert.equal(steps(swap(battle(['tockling', 'kilnling'], FOES, { board: FOUR }), 2, 9), 'clear')[0].groups[0][1].length, 4);
  const chain = steps(swap(battle(['tockling', 'kilnling'], FOES, { board: CHAIN }), 30, 37), 'clear');
  assert.deepEqual([cellsOf(chain[0]), chain[1].groups.some(([g, cells]) => g === 'E' && cells.join() === '36,37,38'), chain[1].chain], [[35, 36, 37], true, 1]);
});

// ---------------------------------------------------------------- Cinderpaw: hits that burn, and a fire that grows

test('Cinderpaw, Magma Maul: every one of its hits adds burn', () => {
  const { hit, times, burn } = numbers('cinderpaw', 0), n = use(battle(['cinderpaw', 'tockling'], FOES, { foe: { burn: 3 } }), 0, 0);
  assert.deepEqual(hits(n), Array(times).fill(hit));
  assert.deepEqual(n.last.steps.slice(1, 1 + 2 * times).map((e) => e.key ?? e.t), Array(times).fill(['hit', 'burn']).flat(), 'the burn comes with the hit');
  assert.equal(n.players[1].burn, 3 + times * burn, 'on top of what is burning');
});

test('Cinderpaw, Volcano Slam: damage, and a whole column is collected', () => {
  const s = battle(['cinderpaw', 'embercrow']), n = use(s, 0, 1), [first] = steps(n, 'clear'), cells = cellsOf(first);
  assert.deepEqual(hits(n), [numbers('cinderpaw', 1).hit]);
  assert.deepEqual([cells.length, new Set(cells.map((i) => i % W)).size], [H, 1]);
  counts(priced(s, 0, 1), n);
});

test('Cinderpaw, first evolution: burn on the enemy goes up after it has hurt, and none stays none', () => {
  const s = evolve(battle(['cinderpaw', 'tockling'], FOES), 0), { grows } = gain('cinderpaw', 1), none = end(s);
  assert.equal(none.players[1].burn, 0);
  assert.equal(steps(none, 'hit').length, 0);
  let n = end(change(s, (_, me, foe) => { foe.burn = 5; }));
  assert.deepEqual([steps(n, 'hit')[0].n, n.players[1].burn], [5, 5 + grows]);
  n = end(end(n));
  assert.deepEqual([steps(n, 'hit')[0].n, n.players[1].burn], [5 + grows, 5 + 2 * grows], 'and so on');
  const mine = end(end(change(s, (_, me) => { me.burn = 5; })));
  assert.equal(mine.players[0].burn, 4, 'burn on its own side goes out as always');
});

test('Cinderpaw, last form: every hit of both monsters adds burn, and what is no hit does not', () => {
  const { sparks } = gain('cinderpaw', 2), s = evolve(battle([{ id: 'cinderpaw', evolved: 1 }, 'sporling']), 0), volley = use(s, 1, 1), maul = use(s, 0, 0);
  assert.equal(volley.players[1].burn, hits(volley).length * sparks, 'its partner');
  assert.equal(maul.players[1].burn, hits(maul).length * (numbers('cinderpaw', 0).burn + sparks), 'its own burn goes along');
  const quills = round(evolve(evolve(battle([{ id: 'cinderpaw', evolved: 1 }, 'tockling'], FOES, { me: { spikes: 4 } }), 0), 1));
  assert.deepEqual([steps(quills, 'hit', (e) => e.why === 'every').length, quills.players[1].burn], [1, 0], 'damage of every turn');
});

// ---------------------------------------------------------------- Finlet: the bottom row

test('Finlet, Toothy Nip: a hit, and gems in the bottom row turn into water', () => {
  const s = battle(['finlet', 'tockling']), { hit, n: many } = numbers('finlet', 0), n = use(s, 0, 0), [{ gem, cells }] = steps(n, 'paint');
  assert.deepEqual(hits(n), [hit]);
  assert.deepEqual([gem, cells.length], ['W', many]);
  assert.ok(cells.every((i) => i >= CELLS - W && QUIET[i] !== 'W'), 'only there, and only gems that are no water yet');
  const one = use(battle(['finlet', 'tockling'], FOES, { board: `${QUIET.slice(0, 35)}WWFWWEW` }), 0, 0);
  assert.deepEqual(steps(one, 'paint')[0].cells.slice().sort(), [37, 40].slice(0, many), 'water that is there already is not chosen');
});

const ROW = [35, 36, 37, 38, 39, 40, 41];
test('Finlet, Tidal Chomp: eats the bottom row, stronger for the water in it, and nobody gets anything out of those gems', () => {
  const { hit } = numbers('finlet', 1);
  for (const [row, water, groups] of [['WWFWWBW', 5, [['W', [35, 36, 38, 39, 41]], ['F', [37]], ['B', [40]]]], ['FLEBLFE', 0, [['F', [35, 40]], ['L', [36, 39]], ['E', [37, 41]], ['B', [38]]]]]) {
    const s = battle(['finlet', 'snipkin'], ['coilbit', 'tockling'], { board: QUIET.slice(0, 35) + row }), n = use(s, 0, 1), [, blow, eaten] = n.last.steps;
    assert.deepEqual([hits(n), blow.t], [[worth(hit, water)], 'hit']);
    assert.deepEqual([{ ...eaten, board: 0 }, eaten.board.slice(7)], [{ t: 'clear', by: 'eaten', groups, gain: [], berries: 0, chain: 0, board: 0 }, QUIET.slice(0, 35)], 'the hit first, then all of the row, and everything else falls');
    counts(priced(s, 0, 1), n);
    assert.equal(sum(Object.values(n.log.at(-1).gems)), sum(steps(n, 'clear', (e) => e.by === 'match').map((e) => cellsOf(e).length)), 'nor does the history say that they were collected');
  }
});

test('Finlet, Tidal Chomp: ice and rainbow gems go with the row, and what matches after it counts as always', () => {
  const { hit } = numbers('finlet', 1);
  for (const [cells, left] of [[[36, 40], []], [[36, 3], [10]]]) {
    const n = use(battle(['finlet', 'coilbit'], ['narlet', 'tockling'], { board: ice(`${QUIET.slice(0, 35)}CWBC*WF`, cells), frost: 1 }), 0, 1), [eaten] = steps(n, 'clear');
    assert.deepEqual([hits(n), cellsOf(eaten), eaten.groups.find(([g]) => g === '*'), eaten.gain, eaten.berries], [[worth(hit, 2)], ROW, ['*', [39]], [], 0], 'a rainbow gem is no water, and is good for nothing else either');
    assert.deepEqual([frozen(eaten.board), frozen(n.board).length ? 1 : null], [left, n.frost], 'what is frozen elsewhere stays so');
  }
  let chains = 0;
  for (let i = 0; i < 60; i++) {
    const s = battle(['finlet', 'voltray'], FOES, { rng: 1000 + i }), n = use(s, 0, 1), [eaten, ...after] = steps(n, 'clear'), matched = sum(after.filter((e) => e.by === 'match').map((e) => e.groups.length));
    counts(priced(s, 0, 1), n);
    assert.deepEqual([steps(n, 'hit', (e) => e.why === 'zap').map((e) => e.n), n.players[0].matched], [Array(matched).fill(s.players[0].zaps), matched], 'the row is no match, and all that match after it are a chain reaction');
    chains += sum(after.map((e) => e.gain.length));
    assert.ok(eaten.by === 'eaten' && after.every((e) => e.by !== 'eaten'));
  }
  assert.ok(chains > 0);
});

test('Finlet, Tidal Chomp with Encore: as strong as it was, and it eats the row that lies there now', () => {
  const { hit } = numbers('finlet', 1), first = use(battle(['finlet', 'beatkin'], FOES, { board: `${QUIET.slice(0, 35)}WWFWWEW` }), 0, 1);
  for (const row of ['FWFLEBW', 'FLEBLFE']) {
    const s = change(first, (t) => { t.board = QUIET.slice(0, 35) + row; }), n = use(s, 1, 1), [eaten] = steps(n, 'clear');
    assert.deepEqual([hits(n), eaten.by, cellsOf(eaten), eaten.gain], [[worth(hit, 5)], 'eaten', ROW, []]);
    counts(priced(s, 1, 1), n);
  }
});

test('Finlet, Tidal Chomp: berries it eats neither burn nor heal, those that match after it do', () => {
  let after = 0;
  for (let i = 0; i < 40; i++) {
    const board = `${QUIET.slice(0, 28)}CWLBWBFBWWBFWB`, later = (n) => sum(steps(n, 'clear', (e) => e.by !== 'eaten').map((e) => e.groups.filter(([g]) => 'B*'.includes(g)).flatMap(([, cells]) => cells).length));
    const hot = use(battle(['finlet', 'cinderpaw'], ['embercrow', 'tockling'], { board, rng: 2000 + i, me: { hot: 2 } }), 0, 1);
    assert.deepEqual([count(board, 'B', 1), hot.players[0].burn, hot.players[0].berries], [3, 2 * later(hot), later(hot)]);
    const grown = use(battle(['finlet', 'cinderpaw'].map((id) => ({ id, evolved: LAST_FORM })), FOES, { board, rng: 3000 + i, me: { hp: 50 } }), 0, 1);
    assert.equal(grown.players[0].hp, 50 + BERRY_HEALS * later(grown));
    after += later(hot) + later(grown);
  }
  assert.ok(after > 0);
});

test('Finlet, Tidal Chomp: a bite that a bridge stops still eats the row, but nothing is eaten once the battle is over', () => {
  const team = ['finlet', 'cinderpaw'], board = `${QUIET.slice(0, 35)}WWFWWEW`, blow = worth(numbers('finlet', 1).hit, 5), stopped = use(battle(team, FOES, { board, foe: { bridge: 1 } }), 0, 1);
  assert.deepEqual([hits(stopped), steps(stopped, 'clear')[0].by], [[0], 'eaten']);
  for (const [foe, me, winner] of [[{ hp: blow }, {}, 0], [{ spikes: 3 }, { hp: 3 }, 1]]) {
    const n = use(battle(team, FOES, { board, foe, me }), 0, 1);
    assert.deepEqual([n.phase, n.winner, steps(n, 'clear'), n.board], ['over', winner, [], board], 'the hit is the end, for one or the other');
  }
  for (const [foe, left] of [[{ hp: blow + 1 }, 1], [{ hp: blow, max: 200, stand: 40 }, 80]]) {
    const n = use(battle(team, FOES, { board, foe }), 0, 1);
    assert.deepEqual([n.players[1].hp, steps(n, 'clear')[0].by], [left, 'eaten'], 'whoever is still there, or there again');
  }
});

test('Finlet, Tidal Chomp in the last form with Encore: as many rows, and a page that joins sees them eaten too', () => {
  const rows = 1 + lasting('finlet', 2, 'low').by, s = use(battle([{ id: 'finlet', evolved: LAST_FORM }, 'beatkin'], FOES), 0, 1), n = use(change(s, (t) => { t.board = QUIET; }), 1, 1), top = CELLS - rows * W;
  assert.deepEqual([hits(n), cellsOf(steps(n, 'clear')[0])], [[worth(numbers('finlet', 1).hit, count(QUIET, 'W', rows))], Array.from({ length: rows * W }, (_, i) => top + i)]);
  for (const x of [s, n]) assert.deepEqual(steps(vetted(clone(x)), 'clear'), steps(x, 'clear'));
  assert.notEqual(steps(vetted(change(n, (t) => { t.last.steps.find((e) => e.t === 'clear').by = 'bottom'; })), 'clear')[0].by, 'bottom', 'that does not exist');
});

test('Finlet, first evolution: at once and then every turn gems of the bottom row turn into water', () => {
  const s = battle(['finlet', 'tockling']), once = evolve(s, 0), next = round(once), { n: many } = gain('finlet', 1);
  for (const n of [once, next]) { const [e] = steps(n, 'paint'); assert.equal(e.cells.length, Math.min(many, 7)); assert.ok(e.gem === 'W' && e.cells.every((i) => i >= 35)); }
  assert.equal(steps(end(once), 'paint').length, 0, 'not in the turn of the enemy');
});

test('Finlet, last form: the whole bottom row turns into water and is a match of seven, and Tidal Chomp eats more rows from then on', () => {
  const n = evolve(battle([{ id: 'finlet', evolved: 1 }, 'tockling']), 0), [first] = steps(n, 'clear');
  assert.deepEqual([first.by, cellsOf(first)], ['match', [35, 36, 37, 38, 39, 40, 41]]);
  assert.ok(steps(n, 'power')[0].size === 7 && steps(n, 'swaps')[0].n === 1, 'with all that such a match brings');
  const board = `${QUIET.slice(0, 28)}WLWFWBFFLWBLFW`, chomp = use(change(n, (t) => { t.board = board; }), 0, 1), top = 42 - W * (1 + lasting('finlet', 2, 'low').by);
  assert.deepEqual(hits(chomp), [worth(numbers('finlet', 1).hit, count(board.slice(top), 'W'))], 'water counts in all of them');
  assert.deepEqual([steps(chomp, 'clear')[0].by, cellsOf(steps(chomp, 'clear')[0])], ['eaten', Array.from({ length: 42 - top }, (_, i) => top + i)]);
  assert.ok(steps(use(change(n, (t) => { t.board = board; }), 0, 0), 'paint')[0].cells.every((i) => i >= 35), 'the quick move stays in the lowest row');
});

// ---------------------------------------------------------------- Sporling: many hits

test('Sporling, Boot Camp: a small hit, and gems turn into leaf with every one of its hits', () => {
  const { hit, n: many } = numbers('sporling', 0), first = use(battle(['sporling', 'tockling']), 0, 0), more = use(battle([{ id: 'sporling', evolved: 1 }, 'tockling']), 0, 0);
  assert.deepEqual(hits(first), [hit]);
  for (const n of [first, more]) {
    const painted = steps(n, 'paint'), order = n.last.steps.map((e) => e.t);
    assert.deepEqual(painted.map((e) => [e.gem, e.cells.length]), hits(n).map(() => ['L', many]));
    assert.ok(!order.includes('clear') || order.indexOf('clear') > order.lastIndexOf('paint'), 'gems match only after the last hit');
  }
});

test('Sporling, Thorn Volley: several hits', () => {
  const { hit, times } = numbers('sporling', 1);
  assert.ok(times > 1);
  assert.deepEqual(hits(use(battle(['sporling', 'tockling']), 0, 1)), Array(times).fill(hit));
});

test('Sporling, first evolution: both moves hit more often, by the same number', () => {
  const s = battle(['sporling', 'tockling']), e = evolve(s, 0), more = [0, 1].map((k) => hits(use(e, 0, k)).length - hits(use(s, 0, k)).length);
  assert.ok(more[0] > 0 && more[0] === more[1], `${more}`);
});

test('Sporling, last form: Thorn Volley hits once more for every two leaf gems on the board', () => {
  const s = battle([{ id: 'sporling', evolved: 1 }, 'tockling']), before = hits(use(s, 0, 1)).length, leafless = QUIET.replaceAll('L', 'B').replace('B', 'W');
  const at = (board) => hits(use(change(evolve(s, 0), (t) => { t.board = board; t.players[1].hp = t.players[1].max = 5000; }), 0, 1)).length, more = lasting('sporling', 2, 'times');
  assert.equal(at(leafless.replaceAll('L', 'F')), before);
  for (const board of [QUIET, QUIET.replace('L', 'B')]) assert.equal(at(board), before + worth(more, count(board, 'L')), 'half a pair is none');
  assert.equal(hits(use(change(evolve(s, 0), (t) => { t.board = QUIET; }), 0, 0)).length, hits(use(s, 0, 0)).length, 'Boot Camp does not');
});

// ---------------------------------------------------------------- Coilbit: charge

test('Coilbit, Static Shell and Coil Cannon: a hit with a shield, and one large hit', () => {
  const small = use(battle(['coilbit', 'tockling'], ['snipkin', 'narlet'], { me: { shield: 90 } }), 0, 0), { hit, shield } = numbers('coilbit', 0);
  assert.deepEqual([hits(small), small.players[0].shield], [[hit], 90 + shield], 'shields have no limit');
  assert.deepEqual(hits(use(battle(['coilbit', 'tockling'], ['snipkin', 'narlet']), 0, 1)), [numbers('coilbit', 1).hit]);
});

test('Coilbit, first evolution: each monster gets charge at once and every turn, where it lacks the most', () => {
  const s = battle(['coilbit', { id: 'nebkit', charge: { E: 0, C: 5 } }], ['snipkin', 'narlet']), { charge } = gain('coilbit', 1), once = evolve(s, 0), next = round(once);
  for (const n of [once, next]) assert.deepEqual([0, 1].map((m) => sum(steps(n, 'charge')[0].gain.filter((g) => g[0] === m).map((g) => g[2]))), [charge, charge]);
  assert.equal(steps(once, 'charge')[0].gain.find((g) => g[0] === 1)[1], 'E', 'Nebkit has cosmic charge, but no electric one');
});

test('Coilbit, last form: charge for every electric gem on the board, for each monster that uses it, and the gems stay', () => {
  const s = battle([{ id: 'coilbit', evolved: 1 }, 'beatkin'], ['snipkin', 'narlet']), n = evolve(s, 0), many = count(QUIET, 'E');
  assert.deepEqual(n.players[0].team.map((mon) => mon.charge.E), [many, many]);
  assert.equal(n.players[0].team[1].charge.L, 0);
  assert.equal(n.board, QUIET);
  assert.equal(evolve(battle([{ id: 'coilbit', evolved: 1 }, 'finlet'], ['snipkin', 'narlet']), 0).players[0].team[1].charge.W, 0, 'a partner that does not use it gets nothing');
});

// ---------------------------------------------------------------- Nebkit: one more hit with every use

test('Nebkit, Star Scratch: hits once more with every use, and starts again after a turn without it', () => {
  const { hit, times } = numbers('nebkit', 0), row = (n) => Array(worth(times, n)).fill(hit), one = use(battle(['nebkit', 'tockling']), 0, 0), two = use(one, 0, 0), three = use(round(two), 0, 0);
  assert.ok(row(1).length > row(0).length);
  assert.deepEqual([one, two, three].map(hits), [row(0), row(1), row(2)], 'also in the next turn');
  assert.deepEqual(hits(use(round(round(three)), 0, 0)), row(0), 'a turn has passed without it');
  assert.deepEqual(hits(use(use(three, 0, 1), 0, 0)), row(3), 'other moves in between do no harm');
});

test('Nebkit, Comet Call: damage, and every electric gem is collected', () => {
  const s = battle(['nebkit', 'beatkin'], ['snipkin', 'narlet']), n = use(s, 0, 1), [first] = steps(n, 'clear');
  assert.deepEqual(hits(n), [numbers('nebkit', 1).hit]);
  assert.deepEqual([first.groups.map((g) => g[0]), cellsOf(first)], [['E'], [...QUIET].flatMap((c, i) => (c === 'E' ? [i] : []))]);
  counts(priced(s, 0, 1), n);
});

test('Nebkit, first evolution: collects random gems at once and every turn', () => {
  const s = battle(['nebkit', 'tockling']), once = evolve(s, 0), next = round(once), { n: many } = gain('nebkit', 1);
  for (const n of [once, next]) assert.deepEqual([steps(n, 'clear')[0].by, cellsOf(steps(n, 'clear')[0]).length], ['some', many]);
  counts(change(s, () => {}), once);
});

test('Nebkit, last form: another turn, once', () => {
  const n = evolve(battle([{ id: 'nebkit', evolved: 1 }, 'tockling']), 0), extra = end(n);
  assert.deepEqual([extra.turn, steps(extra, 'turn')[0].again], [0, true]);
  assert.deepEqual([end(extra).turn, end(end(end(extra))).turn], [1, 1]);
});

// ---------------------------------------------------------------- Fusling: health for damage

test('Fusling, Fizz Bite: costs health, hits twice, then burns', () => {
  const { self, hit, times, burn } = numbers('fusling', 0), n = use(battle(['fusling', 'tockling'], FOES, { me: { shield: 50 }, foe: { burn: 1 } }), 0, 0), [price] = steps(n, 'hit');
  assert.deepEqual([price.why, price.seat, price.n, n.players[0].hp, n.players[0].shield], ['self', 0, self, n.players[0].max - self, 50], 'the shield does not pay');
  assert.deepEqual([hits(n), n.players[1].burn], [Array(times).fill(hit), 1 + burn]);
  for (const hp of [1, self]) { const last = use(battle(['fusling', 'tockling'], FOES, { me: { hp } }), 0, 0); assert.deepEqual([last.players[0].hp, last.phase, steps(last, 'hit', (e) => e.why === 'self').length], [1, 'battle', hp > 1 ? 1 : 0], 'never the last of it'); }
});

test('Fusling, Kaboom: costs health, and burns more the more health both players are missing, then hits', () => {
  const { self, hit, burn } = numbers('fusling', 1);
  for (const [mine, theirs] of [[0, 0], [100, 0], [30, 90]]) {
    const n = use(battle(['fusling', 'tockling'], FOES, { me: { hp: 210 - mine }, foe: { hp: 210 - theirs } }), 0, 1);
    assert.deepEqual(hits(n), [hit]);
    assert.equal(n.players[1].burn, worth(burn, mine + theirs + self), 'what it has just paid counts as well');
    assert.ok(n.last.steps.findIndex((e) => e.key === 'burn') < n.last.steps.findIndex((e) => e.why === 'move'));
  }
});

test('Fusling, first evolution: gems turn into electric ones, at once and every turn, and what matches is collected', () => {
  const { n, paint } = gain('fusling', 1);
  let matched = 0;
  for (let i = 0; i < 60; i++) {
    const s = battle(['fusling', 'tockling'], FOES, { board: OPEN, rng: i * 99991 + 1 }), once = evolve(s, 0), next = round(once);
    for (const [before, x] of [[s, once], [null, next]]) {
      const [first, ...more] = steps(x, 'paint', (e) => !e.arena);
      assert.deepEqual([first.gem, first.cells.length, more.length], ['E', n, 0]);
      assert.equal(paint, 'E');
      if (before) { assert.ok(first.cells.every((at) => before.board[at] !== 'E' && first.board[at] === 'E')); counts(before, x); matched += steps(x, 'clear').length > 0; }
    }
  }
  assert.ok(matched > 0 && matched < 60, `${matched} of 60`);
});

test('Fusling, last form: once, whatever would be the end brings back a part of the maximum', () => {
  const { stand } = gain('fusling', 2), team = [{ id: 'fusling', evolved: 2 }, 'kilnling'], max = 900, back = Math.round((max * stand) / 100);
  assert.equal(evolve(battle([{ id: 'fusling', evolved: 1 }, 'tockling']), 0).players[0].stand, stand);
  const beaten = { // a hit, burn, spikes, and what comes every turn
    hit: () => use(battle(['coilbit', 'finlet'], team, { foe: { hp: 1, max, stand } }), 0, 1), burn: () => end(battle(['coilbit', 'finlet'], team, { foe: { hp: 3, max, stand, burn: 9 } })),
    spikes: () => use(battle([team[0], 'sporling'], FOES, { me: { hp: 2, max, stand }, foe: { spikes: 1 } }), 1, 1), every: () => evolve(battle(['tockling', 'finlet'], team, { me: { spikes: 4 }, foe: { hp: 2, max, stand } }), 0),
  };
  for (const [why, how] of Object.entries(beaten)) {
    const n = how(), [step] = steps(n, 'stand');
    assert.deepEqual([n.phase, step?.n, step && n.players[step.seat].stand], ['battle', back, 0], why);
  }
  const again = use(battle(['coilbit', 'finlet'], team, { foe: { hp: 1, max, stand: 0 } }), 0, 1);
  assert.equal(again.phase, 'over', 'but only once');
  const many = use(battle(['sporling', 'finlet'], team, { foe: { hp: 1, max, stand } }), 0, 1), { hit, times } = numbers('sporling', 1);
  assert.equal(many.players[1].hp, back - (times - 1) * hit, 'the hits that follow count');
});

// ---------------------------------------------------------------- Embercrow: berries and the pile of burn

test('Embercrow, Cheeky Peck: several hits, and it steals a berry if there is one', () => {
  const { hit, times, steal } = numbers('embercrow', 0);
  for (const [had, got] of [[5, steal], [0, 0]]) {
    const n = use(battle(['embercrow', 'tockling'], FOES, { foe: { berries: had } }), 0, 0);
    assert.deepEqual([hits(n), n.players.map((p) => p.berries)], [Array(times).fill(hit), [got, had - got]]);
  }
});

test('Embercrow, Midnight Dive: adds burn, then hits for as much as all that burns, which stays', () => {
  const { burn, hit } = numbers('embercrow', 1);
  for (const pile of [0, 7]) {
    const n = use(battle(['embercrow', 'tockling'], FOES, { foe: { burn: pile } }), 0, 1);
    assert.deepEqual([hits(n), n.players[1].burn], [[worth(hit, pile + burn)], pile + burn]);
  }
});

test('Embercrow, first evolution: steals berries at once and every turn', () => {
  const s = battle(['embercrow', 'tockling'], FOES, { foe: { berries: 9 } }), once = evolve(s, 0), next = round(once), { steal } = gain('embercrow', 1);
  assert.deepEqual([once, next].map((n) => n.players.map((p) => p.berries)), [[steal, 9 - steal], [2 * steal, 9 - 2 * steal]]);
  const none = evolve(battle(['embercrow', 'tockling']), 0);
  assert.deepEqual([none, end(end(none))].map((n) => n.last.steps.filter((e) => e.t === 'every' || e.t === 'steal')), [[], []], 'without berries there is nothing to see');
});

test('Embercrow, last form: every berry the enemy collects burns them, however it comes, and Midnight Dive hits twice as hard', () => {
  const { hot } = gain('embercrow', 2), dive = numbers('embercrow', 1), peck = numbers('embercrow', 0), s = evolve(battle([{ id: 'embercrow', evolved: 1 }, 'tockling'], ['twigator', 'beatkin']), 0);
  assert.deepEqual(hits(use(change(s, (_, me, foe) => { foe.burn = 7; }), 0, 1)), [worth(dive.hit, 7 + dive.burn) + worth(lasting('embercrow', 2, 'hit'), 7 + dive.burn)]);
  assert.equal(s.players[0].hot, 0, 'its own side collects them as always');
  const theirs = change(end(s), (t, me) => { t.board = BERRIES; me.berries = 0; }), row = use(theirs, 0, 1), matched = swap(theirs, 0, 7);
  for (const n of [row, matched]) assert.equal(n.players[1].burn, n.players[1].berries * hot, 'those of a move and of matches');
  assert.ok(matched.players[1].berries >= 3);
  const stolen = use(change(theirs, (t, me, foe) => { foe.berries = 9; t.lastMove = { id: 'embercrow', k: 0, evolved: 2, used: 0, paid: {} }; }), 1, 1);
  assert.deepEqual([stolen.players[1].berries, stolen.players[1].burn], [peck.steal, hot * peck.steal], 'a stolen one, with Encore');
  const healed = swap(change(theirs, (t, me) => { me.team.forEach((mon) => { mon.evolved = 2; }); me.hp = 100; }), 0, 7);
  assert.ok(healed.players[1].hp > 100 && healed.players[1].burn >= 3 * hot, 'one that only heals any more');
});

// ---------------------------------------------------------------- Inkpip: the enemy gets fewer turns

test('Inkpip, Ink Squirt: a hit, and the enemy loses charge from where there is the most', () => {
  const { hit, drain } = numbers('inkpip', 0), foes = [{ id: 'coilbit', charge: { E: drain + 5 } }, { id: 'snipkin', charge: { W: 1, L: 1 } }], n = use(battle(['inkpip', 'tockling'], foes), 0, 0);
  assert.deepEqual([hits(n), n.players[1].team.map((mon) => mon.charge)], [[hit], [{ E: 5 }, { W: 1, L: 1 }]]);
  assert.deepEqual(n.players[0].team.map((mon) => sum(Object.values(mon.charge))), [0, 0], 'nobody gets it');
  assert.equal(sum(use(battle(['inkpip', 'tockling'], ['coilbit', { id: 'snipkin', charge: { W: 1 } }]), 0, 0).players[1].team.map((mon) => sum(Object.values(mon.charge)))), 0, 'no more than there is');
});

test('Inkpip, Anchor Drop: fewer swaps in the next turn of the enemy only, and anchors add up', () => {
  const { hit, slow } = numbers('inkpip', 1), one = use(battle(['inkpip', 'tockling']), 0, 1), two = use(one, 0, 1), swaps = (s) => { const n = end(s); return n.turn === 1 ? n.swaps : 0; };
  assert.deepEqual([hits(one), swaps(one), swaps(two)], [[hit], SWAPS - slow, Math.max(0, SWAPS - 2 * slow)]);
  const later = round(two);
  assert.deepEqual([later.turn, end(later).swaps], [0, SWAPS], 'nothing is left for the turn after that');
  const more = end(battle(['inkpip', 'tockling'], FOES, { foe: { slow: SWAPS } }));
  assert.equal(more.turn, 0, 'nobody can do anything in a turn without swaps and without charge, so it is over at once');
  const ready = end(battle(['inkpip', 'tockling'], [{ id: 'coilbit', charge: { E: 90 } }, 'snipkin'], { foe: { slow: SWAPS } }));
  assert.deepEqual([ready.turn, ready.swaps], [1, 0], 'moves can still be used');
});

test('Inkpip, first evolution: steals charge at once and every turn, and its side keeps what it can use', () => {
  const { drain } = gain('inkpip', 1), had = 2 * drain + 1, s = battle(['inkpip', 'tockling'], [{ id: 'finlet', charge: { W: had } }, 'coilbit'], { arena: 'crystals' }), once = evolve(s, 0), next = round(once); // there is room for all of it
  assert.deepEqual([once, next].map((n) => [n.players[1].team[0].charge.W, n.players[0].team[0].charge.W]), [[had - drain, drain], [had - 2 * drain, 2 * drain]]);
  const useless = evolve(battle(['inkpip', 'tockling'], [{ id: 'coilbit', charge: { E: had } }, 'snipkin']), 0);
  assert.deepEqual([useless.players[1].team[0].charge.E, useless.players[0].team.map((mon) => sum(Object.values(mon.charge)))], [had - drain, [0, 0]], 'the rest is lost');
  const mine = { id: 'inkpip', charge: { W: ROSTER.inkpip.full.W - 1 } }, tight = evolve(battle([mine, 'tockling'], [{ id: 'finlet', charge: { W: had } }, 'coilbit']), 0);
  assert.deepEqual([tight.players[0].team[0].charge.W, tight.players[1].team[0].charge.W], [mostOf('springs', tight.players[0].team[0], tight.players[0].team).W, had - drain], 'there was room for one');
  assert.deepEqual(evolve(battle(['inkpip', 'tockling']), 0).last.steps.filter((e) => e.t === 'every' || e.t === 'drain'), [], 'without charge there is nothing to see');
});

test('Inkpip, last form: steals all charge, as far as there is room for it', () => {
  const foes = [{ id: 'finlet', charge: { W: 30 } }, { id: 'nebkit', charge: { E: 4, C: 5 } }], n = evolve(battle([{ id: 'inkpip', evolved: 1, charge: { W: 1 } }, 'embercrow'], foes), 0), [ink, crow] = n.players[0].team;
  assert.equal(sum(n.players[1].team.map((mon) => sum(Object.values(mon.charge)))), 0);
  const most = mostOf('springs', ink, n.players[0].team);
  assert.deepEqual([ink.charge, crow.charge], [{ W: most.W, C: Math.min(most.C, 5) }, { F: 0, C: Math.min(mostOf('springs', crow, n.players[0].team).C, 5) }]);
});

// ---------------------------------------------------------------- Twigator: the tree that grows

test('Twigator, Bark Bite: a part of its own maximum health, as it is now', () => {
  const { hit } = numbers('twigator', 0), at = (me) => hits(use(battle(['twigator', 'tockling'], FOES, { me }), 0, 0))[0];
  for (const max of [210, 300, 140]) assert.equal(at({ max, hp: 5 }), Math.round(hit.base + (max * hit.plus) / 100), `${max}, however much of it is left`);
});

test('Twigator, Log Roll: damage, and a whole row is collected', () => {
  const s = battle(['twigator', 'snipkin'], ['coilbit', 'narlet']), n = use(s, 0, 1), cells = cellsOf(steps(n, 'clear')[0]), { hit, n: rows } = numbers('twigator', 1);
  assert.deepEqual([hits(n), n.players[0].shield], [[hit], 0]);
  assert.deepEqual([cells.length, new Set(cells.map((i) => Math.floor(i / W))).size], [rows * W, rows]);
  counts(priced(s, 0, 1), n);
});

test('Twigator, first evolution: more maximum health at once and every turn', () => {
  const s = battle(['twigator', 'tockling'], FOES, { me: { hp: 100 } }), once = evolve(s, 0), next = round(once), { max } = gain('twigator', 1);
  assert.deepEqual([once, next].map(({ players: [p] }) => [p.max, p.hp]), [[210 + max, 100 + max], [210 + 2 * max, 100 + 2 * max]]);
});

test('Twigator, last form: all the maximum health gained in this battle, a second time', () => {
  const { max } = gain('twigator', 1), again = (gained) => worth(gain('twigator', 2).max, gained), once = evolve(battle(['twigator', 'kilnling']), 0), grown = round(round(once)), n = evolve(grown, 0);
  assert.equal(n.players[0].max, 210 + 3 * max + again(3 * max));
  const both = evolve(evolve(evolve(battle(['twigator', { id: 'kilnling', evolved: 1 }]), 0), 1), 0);
  const all = max + gain('kilnling', 2).max;
  assert.equal(both.players[0].max, 210 + all + again(all), 'whatever it came from');
});

// ---------------------------------------------------------------- Voltray: lightning, and turns with many matches

const zapped = (s) => steps(s, 'hit', (e) => e.why === 'zap').map((e) => [e.seat, e.n]);
/** The matches in what happened: so many zap, and so many are there in all. */
const zapping = (s) => sum(steps(s, 'clear', (e) => e.by === 'match').map((e) => e.groups.filter(([, cells]) => e.chain > 0 || cells.length >= LARGE).length));
const matched = (s) => sum(steps(s, 'clear', (e) => e.by === 'match').map((e) => e.groups.length));
const on = (s, board, a, b) => swap(change(s, (t) => { t.board = board; }), a, b);

test('Voltray, Tail Zap: large matches and those of a chain reaction zap the enemy, from the very start, and every use makes that stronger for good', () => {
  const { zaps, from } = numbers('voltray', 0), s = battle(['voltray', 'cinderpaw']), once = use(s, 0, 0), twice = use(once, 0, 0);
  assert.deepEqual([s, once, twice, round(twice)].map((n) => n.players[0].zaps), [from, from + zaps, from + 2 * zaps, from + 2 * zaps]);
  for (const n of [s, twice]) {
    const [three, four, chain] = [on(n, QUIET, 0, 7), on(n, FOUR, 2, 9), on(n, CHAIN, 30, 37)];
    assert.equal(steps(three, 'clear')[0].groups[0][1].length, 3);
    assert.ok(zapping(four) >= 1 && zapping(chain) >= 1);
    for (const m of [three, four, chain]) assert.deepEqual(zapped(m), Array(zapping(m)).fill([1, n.players[0].zaps]), 'one for each match');
  }
  assert.deepEqual(zapped(on(end(s), FOUR, 2, 9)), [], 'matches of the enemy do not');
});

test('Voltray, Tail Zap: it is no attack, and zaps are no hits', () => {
  const s = battle(['voltray', 'cinderpaw'], ['coilbit', 'beatkin'], { fresh: 1, me: { next: 5, rage: 3, sparks: 1 }, foe: { spikes: 9, bridge: 1, shield: 1 } }), used = use(s, 0, 0), four = on(s, FOUR, 2, 9), [zap] = steps(four, 'hit');
  assert.deepEqual([used.fresh, used.lastMove, used.players[0].next, hits(used)], [1, null, 5, []]);
  assert.deepEqual([zap.why, zap.n, zap.block], ['zap', numbers('voltray', 0).from, 1], 'nothing on top, and a shield takes it');
  assert.deepEqual([four.fresh, four.players[0].hp, four.players[0].next, four.players[1].bridge, four.players[1].burn], [1, 210, 5, 1, 0], 'no spikes, no bonus used up, no bridge, no burn');
});

test('Voltray, Storm Glide: stronger for every match of this turn, also those of a chain reaction and of moves', () => {
  const { hit } = numbers('voltray', 1), s = battle(['voltray', 'cinderpaw'], ['coilbit', 'finlet'], { foe: { hp: 900, max: 900 } }), chain = on(s, CHAIN, 30, 37), slam = use(chain, 1, 1);
  assert.ok(matched(chain) > 1);
  assert.deepEqual([s, chain, slam].map((n) => hits(use(n, 0, 1))), [0, matched(chain), matched(chain) + matched(slam)].map((n) => [worth(hit, n)]));
  assert.deepEqual(hits(use(round(chain), 0, 1)), [worth(hit, 0)], 'a new turn begins without any');
});

test('Voltray, first evolution: more swaps, once, and stronger zaps for good', () => {
  const { from, zaps: use1 } = numbers('voltray', 0), { swaps, zaps } = gain('voltray', 1), s = battle(['voltray', 'tockling']), n = evolve(s, 0), strong = from + zaps, four = on(n, FOUR, 2, 9);
  assert.deepEqual([n.swaps, round(n).swaps], [1 + swaps, SWAPS]);
  assert.ok(zaps > 0 && zapping(four) > 0);
  assert.deepEqual([s, n, round(round(n)), use(n, 0, 0), evolve(round(n), 0)].map((x) => x.players[0].zaps), [from, strong, strong, strong + use1, strong], 'they stay so, uses add to it, and the last form takes nothing away');
  assert.deepEqual(zapped(four), Array(zapping(four)).fill([1, strong]), 'from the very next match on');
  assert.deepEqual([hits(n), n.players[1].hp], [[], s.players[1].hp], 'evolving itself hurts nobody');
});

test('Voltray, last form: one more swap in every turn, also in one that anchors have emptied', () => {
  const n = evolve(battle([{ id: 'voltray', evolved: 1 }, 'tockling']), 0), { swaps } = gain('voltray', 2);
  assert.equal(n.swaps, 1 + (ROSTER.voltray.evolve[1].later ? 0 : swaps), 'at once as well, unless it is said to begin later');
  assert.deepEqual([round(n), round(change(n, (_, me) => { me.slow = SWAPS; }))].map((s) => s.swaps), [SWAPS + swaps, swaps]);
});

// ---------------------------------------------------------------- Tockling: spikes to keep or to shoot

test('Tockling, Spike: every hit of the enemy costs them as much as there are spikes, and spikes add up', () => {
  const { spikes } = numbers('tockling', 0), two = use(use(battle(['tockling', 'finlet'], ['sporling', 'coilbit']), 0, 0), 0, 0), volley = use(end(two), 0, 1);
  assert.equal(two.players[0].spikes, 2 * spikes);
  assert.deepEqual([hits(two).length, volley.players[1].hp], [0, 210 - hits(volley).length * 2 * spikes]);
  const shielded = use(end(change(two, (_, me) => { me.shield = 200; })), 0, 1);
  assert.equal(shielded.players[1].hp, volley.players[1].hp, 'also a hit that a shield takes');
  assert.equal(use(end(change(two, (_, me, foe) => { foe.shield = 200; })), 0, 1).players[1].hp, 210, 'their own shield takes that damage');
});

test('Tockling, Quill Storm: shoots half of the spikes, rounded up, and is a hit like any other', () => {
  const { hit } = numbers('tockling', 1), quills = (spikes, more = {}) => use(battle(['tockling', 'beatkin'], FOES, { me: { spikes }, ...more }), 0, 1);
  for (const [spikes, shot] of [[7, 4], [8, 4], [1, 1], [0, 0]]) {
    const n = quills(spikes);
    assert.deepEqual([hits(n), n.players[0].spikes], [[worth(hit, shot)], spikes - shot]);
    assert.deepEqual(steps(n, 'shoot'), shot ? [{ t: 'shoot', n: shot, spikes: spikes - shot }] : [], 'without spikes none fly off');
  }
  assert.deepEqual(hits(quills(7, { fresh: 1, me: { spikes: 7, next: 5 } })), [worth(hit, 4) + 5 + FIRST_STRIKE]);
  const first = quills(7), again = use(first, 1, 1);
  assert.deepEqual([hits(again), again.players[0].spikes, again.lastMove], [hits(first), 3, first.lastMove], 'Encore repeats it as strong as it was, and uses none up');
  assert.deepEqual(hits(use(first, 0, 1)), [worth(hit, 2)], 'a second one has half of what is left');
  const [gone, copied] = [0, 1].map((m) => moveCard(first.players[0].team[m], 1, first, { seat: 0, mine: true, name: 'Ben' }).lines.join(' '));
  assert.ok(gone.includes('They are gone after that') && !gone.includes('copied'), gone);
  assert.ok(copied.includes('The spikes are copied, so none are used up') && !copied.includes('gone'), copied);
});

test('Tockling, first evolution: as much damage as it has spikes, at once and every turn, and that is no hit', () => {
  const s = battle(['tockling', 'finlet'], ['coilbit', 'embercrow'], { me: { spikes: 6, next: 5 }, foe: { spikes: 9, bridge: 1 } }), once = evolve(s, 0), next = round(once);
  const each = worth(gain('tockling', 1).blast, 6);
  assert.deepEqual([once, next].map((n) => n.players[1].hp), [210 - each, 210 - 2 * each]);
  assert.deepEqual([next.players[0].hp, next.players[0].next, next.players[1].bridge], [210, 5, 1], 'no spikes of the enemy, no bonus, and a bridge does not stop it');
  assert.equal(steps(evolve(battle(['tockling', 'finlet']), 0), 'hit').length, 0, 'without spikes nothing');
});

test('Tockling, last form: more spikes for every swap of the enemy, at once, and for nothing else', () => {
  const { ticks } = gain('tockling', 2), s = evolve(battle([{ id: 'tockling', evolved: 1 }, 'finlet'], ['coilbit', 'embercrow'], { me: { spikes: 3 }, foe: { berries: 9 } }), 0), mine = change(s, (t) => { t.board = QUIET; });
  assert.deepEqual([s.players[0].spikes, idle(mine).players[0].spikes, swap(mine, 0, 7).players[0].spikes], [3, 3, 3], 'nothing for evolving, and nothing for its own swaps');
  const theirs = change(end(s), (t) => { t.board = QUIET; t.fresh = 0; }), none = idle(theirs), match = swap(theirs, 0, 7);
  for (const n of [none, match]) assert.deepEqual([n.players[0].spikes, n.last.steps[1]], [3 + ticks, { t: 'status', seat: 0, key: 'spikes', n: 3 + ticks, add: ticks, from: 'swap' }], 'before any gems match');
  assert.equal(match.last.steps[2].t, 'clear');
  assert.equal(evolve(theirs, 0).players[0].spikes, 3, 'evolving is no swap');
  assert.equal(use(match, 0, 0).players[1].hp, theirs.players[1].hp - (3 + ticks), 'whoever attacks after that runs into them');
  assert.equal(match.log.at(-1).ticks, ticks);
  assert.equal(use(theirs, 0, 0).players[1].hp, theirs.players[1].hp - 3);
});

test('Tockling, Quill Storm: an enemy Beatkin repeats it with all of its spikes, nobody loses any for that, and those that are left cost them', () => {
  const { hit } = numbers('tockling', 1), storm = use(battle(['tockling', 'finlet'], ['beatkin', 'coilbit'], { me: { spikes: 9 } }), 0, 1), again = use(change(end(storm), (t) => { t.fresh = 0; }), 0, 1);
  assert.deepEqual([hits(storm), hits(again)], [[worth(hit, 5)], [worth(hit, 5)]]);
  assert.deepEqual([again.players.map((p) => p.spikes), steps(again, 'shoot').length], [[4, 0], 0]);
  assert.deepEqual(steps(again, 'hit', (e) => e.why === 'spikes').map((e) => [e.seat, e.n]), [[1, 4]]);
});

test('Tockling, Quill Storm into a bridge: the spikes are gone and do nothing, but an Encore of it has them all', () => {
  const storm = use(battle(['tockling', 'beatkin'], ['snipkin', 'coilbit'], { me: { spikes: 6 }, foe: { bridge: 1 } }), 0, 1);
  assert.deepEqual([hits(storm), storm.players[0].spikes, storm.players[1].hp], [[0], 3, 210]);
  assert.deepEqual(hits(use(storm, 1, 1)), [worth(numbers('tockling', 1).hit, 3)]);
});

test('Tockling, last form: every swap counts, also one that a large match has given back, and those of an extra turn', () => {
  const { ticks } = gain('tockling', 2);
  let s = swap(battle(['voltray', 'nebkit'], [{ id: 'tockling', evolved: 2 }, 'finlet'], { board: FOUR, me: { again: 1 }, foe: { ticks } }), 2, 9), n = 1;
  assert.ok(s.swaps >= SWAPS, 'the swap is back');
  while (s.turn === 0) { assert.equal(s.players[1].spikes, n * ticks); if (s.swaps) { s = idle(s); n++; } else s = end(s); }
  assert.ok(n >= 1 + 2 * SWAPS, `${n} swaps in two turns`);
  assert.equal(s.players[1].spikes, n * ticks);
});

test('Tockling, last form: the spikes of the last swap are there as its own turn begins', () => {
  const { ticks } = gain('tockling', 2), n = idle(battle(['coilbit', 'finlet'], [{ id: 'tockling', evolved: 2 }, 'snipkin'], { swaps: 1, foe: { ticks, spikes: 3 } }));
  assert.deepEqual([n.turn, n.players[1].spikes, n.players[0].hp], [1, 3 + ticks, 210 - worth(gain('tockling', 1).blast, 3 + ticks)]);
});

// ---------------------------------------------------------------- Snipkin: the shield

test('Snipkin, Sand Wall and Castle Crush: a shield, and a hit that is stronger with it', () => {
  const wall = use(battle(['snipkin', 'tockling'], ['coilbit', 'finlet'], { me: { shield: 100 } }), 0, 0), { shield } = numbers('snipkin', 0), crush = use(wall, 0, 1);
  assert.deepEqual([wall.players[0].shield, hits(wall)], [100 + shield, []]);
  assert.deepEqual([hits(crush), crush.players[0].shield], [[worth(numbers('snipkin', 1).hit, 100 + shield)], 100 + shield], 'the shield stays');
});

test('Snipkin, first evolution: a shield at once and every turn', () => {
  const once = evolve(battle(['snipkin', 'tockling'], ['coilbit', 'finlet']), 0), { shield } = gain('snipkin', 1);
  assert.deepEqual([once, round(once)].map((n) => n.players[0].shield), [shield, 2 * shield]);
});

test('Snipkin, last form: the first hit in every turn of the enemy does nothing, the others count in full', () => {
  const s = evolve(battle([{ id: 'snipkin', evolved: 1 }, 'tockling'], ['sporling', 'coilbit'], { me: { spikes: 3 } }), 0), theirs = end(change(s, (_, me) => { me.shield = 0; })), { hit, times } = numbers('sporling', 1), volley = use(theirs, 0, 1);
  assert.deepEqual(hits(volley), [0, ...Array(times - 1).fill(hit)], 'the bonus of a first attack is gone with it');
  assert.equal(volley.players[1].hp, 210 - times * 3, 'its spikes count');
  assert.deepEqual(hits(use(volley, 1, 1)), [numbers('coilbit', 1).hit], 'one hit in a turn, not one of every attack');
  const next = end(end(volley));
  assert.equal(hits(use(next, 0, 1))[0], 0, 'and again in their next turn');
  const extra = end(change(volley, (_, me) => { me.again = 1; }));
  assert.deepEqual([extra.turn, hits(use(extra, 0, 1))[0]], [1, 0], 'also if that is an extra one');
});

// ---------------------------------------------------------------- Snaplet: health with every hit

test('Snaplet, Nibble and Snapdragon: every hit heals', () => {
  for (const k of [0, 1]) {
    const { hit, times = 1, heal } = numbers('snaplet', k), n = use(battle(['snaplet', 'tockling'], FOES, { me: { hp: 50 } }), 0, k);
    assert.deepEqual([hits(n), n.players[0].hp], [Array(times).fill(hit), 50 + times * heal]);
    assert.equal(use(battle(['snaplet', 'tockling'], FOES, { me: { hp: 209 } }), 0, k).players[0].hp, 210, 'up to the maximum');
  }
});

test('Snaplet, first evolution: both moves hit more often, each time with their healing', () => {
  const s = evolve(battle(['snaplet', 'tockling'], FOES, { me: { hp: 50 } }), 0);
  for (const k of [0, 1]) {
    const n = use(s, 0, k), { hit, times = 1, heal } = numbers('snaplet', k), many = times + lasting('snaplet', 1, 'times').by;
    assert.ok(many > times);
    assert.deepEqual([hits(n), n.players[0].hp], [Array(many).fill(hit), 50 + many * heal]);
  }
});

test('Snaplet, last form: every hit of both moves heals more', () => {
  const { by } = lasting('snaplet', 2, 'heal'), s = evolve(battle([{ id: 'snaplet', evolved: 1 }, 'tockling'], FOES, { me: { hp: 50 } }), 0);
  for (const k of [0, 1]) { const n = use(s, 0, k); assert.equal(n.players[0].hp, 50 + hits(n).length * (numbers('snaplet', k).heal + by)); }
});

// ---------------------------------------------------------------- Beatkin: once more

test('Beatkin, Bass Drop: heals, is no attack, and is of no use at full health', () => {
  const { heal } = numbers('beatkin', 0), s = battle(['beatkin', 'tockling'], FOES, { me: { hp: 50 }, fresh: 1 }), n = use(s, 0, 0);
  assert.deepEqual([n.players[0].hp, n.lastMove, n.fresh], [50 + heal, null, 1]);
  assert.equal(canFire(battle([{ id: 'beatkin', charge: { L: 9 } }, 'tockling']), 0, 0), false);
});

test('Beatkin, Encore: repeats the last attack of anybody, not a move without damage', () => {
  const none = battle([{ id: 'beatkin', charge: { E: 20, L: 20 } }, 'tockling'], ['coilbit', 'embercrow']);
  assert.equal(canFire(none, 0, 1), false, 'nobody has attacked yet');
  const theirs = use(end(none), 0, 1), mine = use(end(theirs), 0, 1);
  assert.deepEqual([hits(mine), steps(mine, 'echo')[0].id], [[numbers('coilbit', 1).hit + FIRST_STRIKE], 'coilbit'], 'the last one of the enemy, with the bonuses of now');
  const spiked = use(mine, 1, 0);
  assert.equal(spiked.lastMove.id, 'coilbit', 'spikes are no attack, and Encore itself is not what it repeats');
});

test('Encore counts what the enemy had for their attack, and not what I have', () => {
  const crush = use(battle(['snipkin', 'coilbit'], ['beatkin', 'narlet'], { me: { shield: 40 }, foe: { shield: 7 } }), 0, 1), theirs = change(end(crush), (t) => { t.fresh = 0; });
  assert.deepEqual([crush.lastMove.was, hits(crush)], [{ shield: 40 }, [worth(numbers('snipkin', 1).hit, 40)]]);
  assert.deepEqual([theirs.turn, theirs.players[1].shield, hits(use(theirs, 0, 1))], [1, 0, hits(crush)], 'their own shield is gone by now');
});

test('Encore: what every hit gets on top is that of whoever repeats it, now', () => {
  const s = battle(['snipkin', 'cinderpaw'], ['beatkin', 'finlet'], { fresh: 1, me: { shield: 40, next: 9, rage: 4, sparks: 2 }, foe: { next: 6, rage: 1 } }), crush = use(s, 0, 1), own = worth(numbers('snipkin', 1).hit, 40);
  assert.deepEqual([hits(crush), status(crush, 'burn').length], [[own + 9 + 4 + FIRST_STRIKE], 1]);
  const again = use(end(crush), 0, 1), moon = use(end(change(crush, (t) => { t.turns = RED_MOON - 1; })), 0, 1);
  assert.deepEqual([hits(again), status(again, 'burn').length], [[own + 6 + 1 + FIRST_STRIKE], 0]);
  assert.deepEqual(hits(moon), hits(again).map((n) => 2 * n), 'and the red moon is that of now as well');
  assert.deepEqual(hits(use(again, 0, 1)), [own + 1], 'the first attack is over, and nothing is waiting any more');
});

test('Encore repeats Event Horizon with the charge it had, and uses up none', () => {
  const s = battle(['beatkin', { id: 'voidling', charge: { C: 20 } }], FOES, { foe: { hp: 900, max: 1000 } }), first = act(s, { type: 'fire', m: 1, k: 1 }), who = { seat: 0, mine: true, name: 'Ben' };
  assert.equal(first.players[0].team[1].charge.C, 0, 'all of it is gone');
  assert.equal(canFire(first, 1, 1), false, 'so Voidling cannot use it again');
  const ready = change(first, (_, me) => { Object.assign(me.team[0].charge, { E: 3, L: 3 }); }), again = act(ready, { type: 'fire', m: 0, k: 1 }), words = moveCard(ready.players[0].team[0], 1, ready, who).lines.join(' ');
  assert.deepEqual(hits(again), hits(first), 'as strong as it was');
  assert.match(words, new RegExp(`Deals ${hits(first)[0]} damage.*for 20 charge.*The charge is copied, so none is used up`));
  assert.doesNotMatch(words, /uses all the charge/);
});

test('Beatkin, first evolution: Bass Drop heals more', () => {
  const s = battle(['beatkin', 'tockling'], FOES, { me: { hp: 50 } }), { by } = lasting('beatkin', 1, 'heal');
  assert.equal(use(evolve(s, 0), 0, 0).players[0].hp, 50 + numbers('beatkin', 0).heal + by);
});

test('Beatkin, last form: until this turn ends every matched gem counts twice, but not what a move collects', () => {
  const s = evolve(battle([{ id: 'beatkin', evolved: 1 }, 'cinderpaw']), 0), fire = swap(change(s, (t) => { t.board = QUIET; t.swaps = 2; }), 0, 7);
  assert.deepEqual(steps(fire, 'clear')[0].gain, [[1, 'F', 6]]);
  counts(change(s, (t) => { t.board = QUIET; t.swaps = 2; }), fire);
  const slam = use(s, 1, 1), [column] = steps(slam, 'clear');
  assert.equal(sum(column.gain.filter(([m, g]) => m === 1 && g === 'F').map((g) => g[2])), sum(column.groups.filter(([g]) => g === 'F').map(([, cells]) => cells.length)));
  counts(priced(s, 1, 1), slam);
  assert.equal(end(s).players[0].double, 0);
});

// ---------------------------------------------------------------- Prismite: all colours

test('Prismite, Glint: some of what it has the most of becomes what it has the least of', () => {
  const { trade } = numbers('prismite', 0), { most } = ROSTER.prismite.moves[0].cost, after = (charge) => act(battle([{ id: 'prismite', charge }, 'tockling']), { type: 'fire', m: 0, k: 0 }).players[0].team[0].charge;
  assert.deepEqual(after({ F: 9, W: 1, L: 0, E: 2, C: 3 }), { F: 9 - most, W: 1, L: trade, E: 2, C: 3 });
  assert.deepEqual(after({ F: 5, W: 5, L: 5, E: 5, C: 5 }), { F: 5 - most, W: 5 + trade, L: 5, E: 5, C: 5 }, 'the first of several, and never the one it pays with');
  assert.equal(canFire(battle([{ id: 'prismite', charge: { F: most - 1, W: most - 1 } }, 'tockling']), 0, 0), false);
});

test('Prismite, Full Spectrum: one large hit for some of every colour', () => {
  assert.deepEqual(Object.keys(ROSTER.prismite.moves[1].cost), ['F', 'W', 'L', 'E', 'C']);
  assert.deepEqual(hits(use(battle(['prismite', 'tockling']), 0, 1)), [numbers('prismite', 1).hit]);
});

test('Prismite, first evolution: both monsters keep twice as much charge, also Voidling and in Crystal Ridge', () => {
  for (const arena of ['springs', 'crystals']) {
    const s = battle(['prismite', { id: 'voidling', charge: { C: 999 } }], FOES, { arena, me: {} }), plain = end(s).players[0].team, full = change(s, (_, me) => { for (const g of 'FWLEC') me.team[0].charge[g] = 999; }), before = end(full).players[0].team, after = end(evolve(full, 0)).players[0].team;
    assert.equal(after[1].charge.C, 2 * plain[1].charge.C);
    for (const g of 'FWLEC') assert.equal(after[0].charge[g], 2 * before[0].charge[g]);
  }
  assert.equal(end(battle(['prismite', { id: 'voidling', charge: { C: 999 } }], FOES, { arena: 'crystals' })).players[0].team[1].charge.C, 3 * end(battle(['prismite', { id: 'voidling', charge: { C: 999 } }])).players[0].team[1].charge.C);
});

test('Prismite, last form: rainbow gems at once, and one more every turn from the next turn on', () => {
  const [many, later] = ['once', 'every'].map((x) => ROSTER.prismite.evolve[1][x].find((e) => e.paint === '*').n), n = evolve(battle([{ id: 'prismite', evolved: 1 }, 'tockling']), 0), next = round(n);
  assert.deepEqual(steps(n, 'paint').filter((e) => !e.arena).map((e) => [e.gem, e.cells.length]), [['*', many]]);
  assert.deepEqual(steps(next, 'paint').filter((e) => !e.arena).map((e) => [e.gem, e.cells.length]), [['*', later]]);
});

// ---------------------------------------------------------------- Voidling: saves for one huge shot

test('Voidling, Gulp: collects the 2×2 gems with the most cosmic ones, and is no attack', () => {
  const s = battle(['voidling', 'tockling'], FOES, { board: ['WFFLECB', 'FLECWLE', 'LECWBEC', 'ECCLFCW', 'CWLFWBF', 'WLEBLFE'].join(''), fresh: 1 }), n = use(s, 0, 0);
  assert.deepEqual([cellsOf(steps(n, 'clear')[0]), n.fresh, n.lastMove, hits(n)], [[15, 16, 22, 23], 1, null, []], 'three of them are cosmic');
  counts(priced(s, 0, 0), n);
});

test('Voidling, Event Horizon: all its charge at once, and damage for each', () => {
  const { hit } = numbers('voidling', 1), price = ROSTER.voidling.moves[1].cost.C;
  for (const C of [price, price + 9]) { const n = act(battle([{ id: 'voidling', charge: { C } }, 'finlet']), { type: 'fire', m: 0, k: 1 }); assert.deepEqual([hits(n), n.players[0].team[0].charge.C], [[worth(hit, C)], 0]); }
  assert.equal(canFire(battle([{ id: 'voidling', charge: { C: price - 1 } }, 'finlet']), 0, 1), false);
  assert.ok(mostOf('springs', { id: 'voidling' }).C > price, 'it can keep more than that');
});

test('Voidling, first evolution: collects cosmic gems at once and every turn, as far as there are any', () => {
  const s = battle(['voidling', 'finlet']), { n: many } = gain('voidling', 1), once = evolve(s, 0), next = round(change(once, (t) => { t.board = QUIET; }));
  for (const n of [once, next]) assert.deepEqual([steps(n, 'clear')[0].groups[0][0], cellsOf(steps(n, 'clear')[0]).length], ['C', many]);
  const one = evolve(battle(['voidling', 'finlet'], FOES, { board: QUIET.replaceAll('C', 'B').replace('B', 'C').replace('BB', 'BL') }), 0);
  assert.equal(cellsOf(steps(one, 'clear')[0]).length, 1);
});

test('Voidling, last form: collects every cosmic gem, and Event Horizon deals more for each charge', () => {
  const n = evolve(battle([{ id: 'voidling', evolved: 1 }, 'finlet']), 0), [first] = steps(n, 'clear'), { hit } = numbers('voidling', 1);
  assert.deepEqual(cellsOf(first), [...QUIET].flatMap((c, i) => (c === 'C' ? [i] : [])));
  assert.deepEqual(hits(act(change(n, (_, me) => { me.team[0].charge.C = 20; }), { type: 'fire', m: 0, k: 1 })), [worth(hit, 20) + worth(lasting('voidling', 2, 'hit'), 20)]);
});

// ---------------------------------------------------------------- Narlet: freezes the board

test('Narlet, Cold Front: hits, and freezes gems that the enemy cannot swap until its next turn is over', () => {
  const { hit, times, freeze: many } = numbers('narlet', 0), n = use(battle(['narlet', 'tockling'], FOES, { board: OPEN }), 0, 0), cold = frozen(n.board), theirs = end(n), mine = end(theirs);
  assert.deepEqual([hits(n), cold.length], [Array(times).fill(hit), many]);
  assert.ok(legal(theirs).filter((a) => a.type === 'swap').every(({ a, b }) => !cold.includes(a) && !cold.includes(b)));
  assert.ok(legal(mine).some((a) => a.type === 'swap' && (cold.includes(a.a) || cold.includes(a.b))), 'its own side can');
  assert.deepEqual([theirs, mine, end(mine)].map((s) => frozen(s.board)), [cold, cold, []]);
});

test('Narlet, Frost Charge: goes through shields, is stronger for every frozen gem, and collects all of them', () => {
  const { hit } = numbers('narlet', 1), cold = [0, 8, 20, 33], foes = ['coilbit', 'finlet'], s = battle(['narlet', 'snipkin'], foes, { board: ice(QUIET, cold), frost: 0, foe: { shield: 100 } }), n = use(s, 0, 1);
  assert.deepEqual([hits(n), n.players[1].shield, n.players[1].hp], [[worth(hit, 4)], 100, 210 - worth(hit, 4)]);
  assert.deepEqual([cellsOf(steps(n, 'clear')[0]), n.frost, frozen(n.board)], [cold, null, []]);
  counts(priced(s, 0, 1), n);
  const without = use(battle(['narlet', 'snipkin'], foes), 0, 1);
  assert.deepEqual([hits(without), steps(without, 'clear')], [[worth(hit, 0)], []], 'without ice it is a hit');
});

test('Narlet, first evolution: gems freeze as each of its turns ends', () => {
  const s = evolve(battle(['narlet', 'tockling'], FOES, { board: OPEN }), 0), { freeze: many } = gain('narlet', 1), theirs = end(s), later = end(end(theirs));
  assert.deepEqual([s, theirs].map((n) => frozen(n.board).length), [0, many], 'not at once');
  assert.deepEqual(later.last.steps.map((e) => e.t).filter((t) => ['thaw', 'ice', 'turn'].includes(t)), ['thaw', 'ice', 'turn'], 'the old ones melt, then new ones freeze');
  assert.equal(frozen(later.board).length, many);
});

test('Narlet, last form: the enemy cannot use moves in the next turn, and ice stays until its gem is gone', () => {
  const n = evolve(battle([{ id: 'narlet', evolved: 1 }, 'tockling'], [{ id: 'coilbit', charge: { E: 90 } }, 'snipkin'], { board: ice(OPEN, [3, 9]), frost: 0, thin: [3, 9] }), 0), theirs = end(n), next = end(end(theirs)), { freeze: many } = gain('narlet', 1);
  assert.deepEqual([0, 1].map((k) => canFire(theirs, 0, k)), [false, false]);
  assert.ok(legal(theirs).some((a) => a.type === 'swap'), 'swapping still works');
  assert.equal(canFire(next, 0, 1), true, 'only for one turn');
  assert.equal(frozen(next.board).length, 2 + 2 * many, 'nothing has melted');
});

test('Narlet, deep freeze: if nothing but ice is left to match as his turn begins, all of it shatters and is his', () => {
  const all = QUIET.toLowerCase(), s = battle(['coilbit', 'finlet'], ['narlet', 'cinderpaw'], { board: all, frost: 1 }), n = end(s), [first] = steps(n, 'clear');
  assert.deepEqual([first.by, first.whole, cellsOf(first).length], ['ice', true, CELLS]);
  counts(change(s, (t) => { t.turn = 1; }), n, 1);
  const free = end(battle(['coilbit', 'finlet'], ['narlet', 'cinderpaw'], { board: ice(QUIET, [30, 31]), frost: 1 }));
  assert.equal(frozen(free.board).length, 2, 'not while the enemy had a match');
});

// ---------------------------------------------------------------- Kilnling: sharpens every hit

test('Kilnling, Stoke: every hit of the next attack is stronger, whichever monster makes it, and it adds up', () => {
  const { next } = numbers('kilnling', 0), { hit, times } = numbers('sporling', 1), s = use(use(battle(['kilnling', 'sporling']), 0, 0), 0, 0), volley = use(s, 1, 1);
  assert.equal(s.players[0].next, 2 * next);
  assert.deepEqual([hits(volley), volley.players[0].next], [Array(times).fill(hit + 2 * next), 0], 'then it is used up');
  assert.equal(round(s).players[0].next, 2 * next, 'it waits as long as it takes');
});

test('Kilnling, Furnace Blast: burns for so many times what every hit gets on top, uses up what waits, and is no attack', () => {
  const s = battle([{ id: 'kilnling', charge: { F: 20, L: 20 } }, 'sporling'], FOES, { me: { next: 9, rage: 4 }, foe: { burn: 2 } }), n = act(s, { type: 'fire', m: 0, k: 1 });
  assert.deepEqual([n.players[1].burn, n.players[0].next, n.players[0].rage, hits(n), n.lastMove], [2 + worth(numbers('kilnling', 1).burn, 13), 0, 4, [], null]);
  assert.equal(canFire(battle([{ id: 'kilnling', charge: { F: 20, L: 20 } }, 'sporling']), 0, 1), false, 'without a bonus it cannot be used');
});

test('Kilnling, first evolution: every hit of both monsters is stronger for good, and more maximum health', () => {
  const s = evolve(battle(['kilnling', 'sporling'], FOES, { me: { hp: 100 } }), 0), { rage, max } = gain('kilnling', 1), { hit, times } = numbers('sporling', 1), volley = use(s, 1, 1);
  assert.deepEqual([s.players[0].max, s.players[0].hp], [210 + max, 100 + max]);
  assert.deepEqual(hits(volley), Array(times).fill(hit + rage));
  assert.deepEqual(hits(use(volley, 1, 1)), Array(times).fill(hit + rage));
});

test('Kilnling, last form: more maximum health, and every hit gets stronger at once and every turn', () => {
  const start = evolve(battle(['kilnling', 'sporling'], FOES, { me: { hp: 100 } }), 0), once = evolve(start, 0), next = round(once), { max } = flat(ROSTER.kilnling.evolve[1].once), { rage } = flat(ROSTER.kilnling.evolve[1].every), first = start.players[0].rage;
  assert.deepEqual([once.players[0].max, once.players[0].hp], [start.players[0].max + max, start.players[0].hp + max]);
  assert.deepEqual([once, next].map((n) => n.players[0].rage), [first + rage, first + 2 * rage]);
});

// ---------------------------------------------------------------- what is true for all of them

/** More than enough charge for everybody. */
const loaded = (s) => change(s, (t) => t.players.forEach((p) => p.team.forEach((mon) => { for (const g of Object.keys(mon.charge)) mon.charge[g] = 200; })));
/** A state in which every move of everybody is of some use. */
const useful = (mine) => loaded(battle(mine, ['coilbit', 'snipkin', 'embercrow', 'narlet'].filter((id) => !mine.includes(id)).slice(0, 2), { lastMove: { id: 'coilbit', k: 1, evolved: 0, used: 0, paid: { E: 1 } }, me: { hp: 2500, max: 5000, rage: 1 }, foe: { hp: 5000, max: 5000, berries: 9 } }));

test('every move can be used twice in a turn and not more often, whatever charge there is, and in an extra turn again', () => {
  for (const id of IDS) for (const k of [0, 1]) {
    const move = { type: 'fire', m: 0, k };
    let s = useful([id, id === 'tockling' ? 'finlet' : 'tockling']);
    for (let n = 0; n < USES; n++) { const next = act(s, move); assert.notEqual(next, s, `${id} ${k}: use ${n + 1}`); s = loaded(next); }
    assert.equal(act(s, move), s, `${id} ${k}: once more changes nothing`);
    assert.ok(!legal(s).some((a) => a.type === 'fire' && a.m === 0 && a.k === k));
    assert.deepEqual(s.players[0].team[0].fired, [0, 1].map((x) => (x === k ? USES : 0)));
    const extra = loaded(end(change(s, (_, me) => { me.again = 1; })));
    assert.deepEqual([extra.turn, extra.players[0].team[0].fired], [0, [0, 0]]);
    assert.ok(canFire(extra, 0, k), `${id} ${k}`);
  }
});

test('a turn goes on as long as any one move can still be used, and after that it is over by itself', () => {
  for (const [m, k] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const s = change(battle(['voltray', 'snipkin'], ['coilbit', 'finlet'], { swaps: 1 }), (_, me) => me.team.forEach((mon, i) => { for (const g of Object.keys(mon.charge)) mon.charge[g] = i === m ? 90 : 0; mon.fired = [USES, USES].with(k, USES - 1); })); // moves that leave the board as it is
    const last = idle(s), over = act(last, { type: 'fire', m, k });
    assert.deepEqual([last.turn, last.swaps, steps(last, 'turn').length], [0, 0, 0], 'no swap is left, but this move');
    assert.deepEqual([over.turn, steps(over, 'turn').length], [1, 1], 'nothing is left');
  }
});

test('whoever is beaten by spikes in the middle of a row of hits has lost, and after a last stand the row goes on', () => {
  const { hit, times } = numbers('sporling', 1), row = (me, foe) => use(battle(['sporling', 'finlet'], ['tockling', 'coilbit'], { me, foe: { spikes: 9, ...foe } }), 0, 1), hp = 9 * (times - 1);
  const beaten = row({ hp }), saved = row({ hp, max: 400, stand: 25 }), first = row({ hp }, { hp: hit * (times - 1) });
  assert.ok(times > 1);
  assert.deepEqual([beaten.phase, beaten.winner, hits(beaten).length], ['over', 1, times - 1]);
  assert.deepEqual([saved.phase, saved.players[0].hp, saved.players[0].stand, hits(saved).length], ['battle', 100 - 9, 0, times]);
  assert.deepEqual([first.winner, first.players[0].hp], [0, 9], 'a hit lands before its spikes do');
});

test('an Encore counts as a use of Encore, not of the move it repeats', () => {
  let s = useful(['beatkin', 'sporling']);
  for (const m of [1, 0, 0, 1]) { const n = act(change(loaded(s), (t) => { t.board = QUIET; }), { type: 'fire', m, k: 1 }); assert.equal(hits(n).length, numbers('sporling', 1).times); s = n; }
  assert.deepEqual(s.players[0].team.map((mon) => mon.fired), [[0, USES], [0, USES]]);
});

test('Encore repeats every attack there is as it was, in every form', () => {
  let many = 0;
  for (const id of IDS) for (const evolved of [0, 1, 2]) for (const k of [0, 1]) {
    const mon = { id, evolved, used: 2 }, same = { me: { hp: 150, shield: 12, spikes: 7 }, foe: { hp: 900, max: 1000, burn: 4 }, board: ice(QUIET, [1, 9, 30]), frost: 0 };
    if (!effectsOf(mon, k).some((e) => 'hit' in e)) continue;
    const s = battle(['beatkin', mon], ['coilbit', 'snipkin'].map((x) => (x === id ? 'embercrow' : x)), same), first = act(change(s, (_, me) => { for (const g of Object.keys(me.team[1].charge)) me.team[1].charge[g] = 17; }), { type: 'fire', m: 1, k });
    const again = use(change(s, (t) => { t.lastMove = first.lastMove; }), 0, 1);
    assert.ok(hits(first).length > 0);
    assert.deepEqual([hits(again), again.lastMove, again.players[0].spikes], [hits(first), first.lastMove, 7], `${id} ${evolved} ${k}`);
    // Right after it as well, when the ice, the water or the spikes that it counted are gone, and there is more burn and less health.
    const ready = priced(first, 0, 1), next = act(ready, { type: 'fire', m: 0, k: 1 }), added = (n) => status(n, 'burn').map((e) => e.add);
    assert.deepEqual([hits(next), added(next), next.lastMove], [hits(first), added(first), first.lastMove], `${id} ${evolved} ${k}, right after it`);
    const all = hits(first), says = moveCard(ready.players[0].team[0], 1, ready, { seat: 0, mine: true, name: 'Ben' }).lines.join(' ');
    assert.ok(says.includes(all.length > 1 ? `for ${all[0]} damage each` : `Deals ${all[0]} damage`), says);
    assert.doesNotMatch(says, /That is \d+, and \d+ more/, 'what it counted then is not what there is now');
    many++;
  }
  assert.ok(many > 60, `${many} attacks`);
});

test('only an attack can be the last one, whatever the other page sends', () => {
  const s = battle(['beatkin', 'coilbit'], FOES.map((x) => (x === 'coilbit' ? 'narlet' : x)), { me: { hp: 100 } }), more = { evolved: 0, used: 0, paid: {}, was: {} };
  for (const [id, k] of [['beatkin', 1], ['beatkin', 0], ['prismite', 0], ['tockling', 0], ['kilnling', 1], ['nobody', 0]]) {
    const forged = priced({ ...s, lastMove: { id, k, ...more } }, 0, 1), clean = vetted(forged);
    assert.equal(clean.lastMove, null, `${id} ${k}`);
    assert.ok(!canFire(clean, 0, 1) && moveCard(clean.players[0].team[0], 1, clean, { seat: 0, mine: true, name: 'Ben' }).lines.length);
    if (id === 'beatkin' && k) assert.ok(!canFire(forged, 0, 1), 'and Encore never repeats itself, so the rules come to an end as well');
    assert.deepEqual(vetted({ ...s, last: { ...s.last, steps: [{ t: 'echo', id, k, ...more }] } }).last.steps, []);
  }
  const { lastMove } = vetted({ ...s, lastMove: { ...more, id: 'nebkit', k: 0, used: 5000, was: { used: 5000, L: 43, ice: 42 } } });
  assert.deepEqual([lastMove.used, lastMove.was], [99, { ice: 42 }], 'nobody has to watch thousands of hits');
});

// ---------------------------------------------------------------- the words

const plain = (words) => words.replaceAll('\u00a0', ' ');
/** The hits a line promises: '4 hits of 3, first +8', '1 hit of 3 +8' or '21 damage'. */
function promised(line) {
  const [, n, one, more, none] = plain(line).match(/(\d+) hits? of (\d+)(?:(?:, first)? \+(\d+)|, first (0))?/) ?? [], [, single] = plain(line).match(/(\d+) damage(?! back)/) ?? [];
  return n ? Array.from({ length: Number(n) }, (_, i) => (i ? Number(one) : none ? 0 : Number(one) + Number(more ?? 0))) : single ? [Number(single)] : [];
}
/** So many random battles, each in a state that comes up in one. */
function* somewhere(many, seed) {
  for (let i = 0; i < many; i++) {
    const rng = createRng(`${seed} ${i}`), ids = rng.shuffle([...IDS]), form = () => rng.int(3), team = (x) => x.map((id) => ({ id, evolved: form(), used: rng.int(4) }));
    const numbers = () => ({ hp: 40 + rng.int(170), shield: rng.int(2) * rng.int(40), next: rng.int(2) * rng.int(14), rage: rng.int(2) * rng.int(6), spikes: rng.int(2) * rng.int(8), burn: rng.int(2) * rng.int(12), bridge: rng.int(3) ? 0 : 1, sparks: rng.int(3) ? 0 : 1, matched: rng.int(2) * rng.int(6), berries: rng.int(9) });
    const s = battle(team(ids.slice(0, 2)), team(ids.slice(2, 4)), { arena: rng.pick(ARENA_IDS), board: encode(newBoard(() => rng.int(6))), fresh: rng.int(2), turns: rng.int(4) ? 8 : RED_MOON, me: numbers(), foe: numbers() });
    s.players.forEach((p) => p.team.forEach((mon) => { for (const [g, n] of Object.entries(mostOf(s.arena, mon, p.team))) mon.charge[g] = rng.int(2) ? n : rng.int(n + 1); }));
    if (rng.int(2)) { s.board = ice(s.board, Array.from({ length: rng.int(20) }, () => rng.int(CELLS))); s.frost = frozen(s.board).length ? rng.int(2) : null; }
    if (rng.int(2)) { const id = rng.pick(['sporling', 'nebkit', 'kilnling', 'narlet']); s.lastMove = { id, k: id === 'nebkit' ? 0 : 1, evolved: 2, used: 3, paid: {} }; if (id === 'kilnling') s.lastMove = null; }
    yield s;
  }
}

test('the line on a move and its card promise the price, the hits and the damage that then come, and what the spikes cost', () => {
  let compared = 0;
  for (const s of somewhere(400, 'words')) for (const [m, mon] of s.players[0].team.entries()) for (const k of [0, 1]) {
    if (!canFire(s, m, k)) continue;
    const n = act(s, { type: 'fire', m, k }), line = moveLine(mon, k, s, 0), card = moveCard(mon, k, s, { seat: 0, mine: true, name: 'Ben' }), real = hits(n), what = `${mon.id} ${mon.evolved} ${k}: ${line}`, repeats = 'echo' in effectsOf(mon, k)[0];
    if (!repeats) assert.deepEqual(n.phase === 'over' ? promised(line).slice(0, real.length) : promised(line), real, what);
    assert.deepEqual(card.all ? Object.keys(card.cost) : card.cost, card.all ? Object.keys(steps(n, 'fire')[0].paid) : steps(n, 'fire')[0].paid, what);
    if (n.phase !== 'over' && !steps(n, 'stand').length) assert.equal(stingOf(mon, k, s, 0), sum(steps(n, 'hit', (e) => e.why === 'spikes').map((e) => e.n)), what);
    compared++;
  }
  assert.ok(compared > 500, `${compared}`);
});

const COLOURS = { fire: 'F', water: 'W', leaf: 'L', electric: 'E', cosmic: 'C' };
/** What a move or an evolution did by itself: all until the turn is over, without what the arena adds. */
function own(n) {
  const all = n.last.steps, stop = all.findIndex((e) => ['turn', 'fade', 'thaw'].includes(e.t)), list = (stop < 0 ? all : all.slice(0, stop)).filter((e) => !e.arena), match = list.findIndex((e) => e.t === 'clear' && e.by === 'match');
  const of = (t, test = () => true, from = list) => from.filter((e) => e.t === t && test(e)), status = (key) => of('status', (e) => e.key === key && e.from !== 'berries'), cells = (groups = []) => sum(groups.map((g) => g[1].length));
  return { of, status, burn: status('burn').filter((e) => e.from !== 'hit'), lit: status('burn').filter((e) => e.from === 'hit').map((e) => e.add), healed: of('heal', (e) => !e.food), painted: sum(of('paint', undefined, match < 0 ? list : list.slice(0, match)).map((e) => e.cells.length)), took: cells(of('clear', (e) => e.by !== 'match')[0]?.groups), lost: sum(of('drain').flatMap((e) => e.lost.map((x) => x[2]))) };
}
/** Several times the same number, said once. */
const once = (list) => [...new Set(list)];
/** Numbers in the words of a move, and what has to come of them. `me` and `foe`: the players before it. The first ones stand on the move itself, the others on its card. */
const LINES = [
  [/(?:^|, )(\d+) burn/, ({ burn, lit }) => sum(burn.length ? burn.map((e) => e.add) : lit)],
  [/hits.*each adds (\d+) burn/, ({ lit }) => once(lit)],
  [/damage, heals (\d+)|^Heals (\d+)/, ({ healed }, { me }, [n]) => (me.max - me.hp < n ? n : sum(healed.map((e) => e.n)))],
  [/each heals (\d+)/, ({ healed }, { me }, [n]) => once(healed.filter((e) => e.hp < me.max).map((e) => e.n).concat(n))],
  [/(?:^|, )(\d+) shield/, ({ of }) => sum(of('shield').map((e) => e.n))],
  [/(\d+) gems? turns? into/, ({ painted }) => painted],
  [/freezes (\d+) gems?/, ({ of }) => sum(of('ice').map((e) => e.cells.length))],
  [/enemy loses (\d+) charge/, ({ lost }, { foe }, [n]) => (sum(foe.team.flatMap((mon) => Object.values(mon.charge))) < n ? n : lost)],
  [/enemy gets (\d+) swaps? less/, ({ status }, { foe }) => status('slow').map((e) => e.n - foe.slow)],
  [/^Shoots (\d+) spikes?/, ({ of }) => of('shoot')[0].n],
  [/^(No) spikes to shoot/, ({ of }) => of('shoot').length || NaN],
  [/\+(\d+) spikes?: (\d+) damage back/, ({ status }) => status('spikes').flatMap((e) => [e.add, e.n])],
  [/Next attack \+(\d+) per hit/, ({ status }, { me }) => status('next').map((e) => e.n - me.next)],
  [/zap for (\d+), \+(\d+) per use/, ({ status }, { me }) => status('zaps').flatMap((e) => [me.zaps, e.add])],
  [/^Turns (\d+) \w+ into (\d+)/, ({ of }) => [sum(Object.values(of('fire')[0].paid)), of('charge')[0].gain[0][2]]],
];
const CARDS = [
  [/Costs you (\d+) health/, ({ of }) => sum(of('hit', (e) => e.why === 'self').map((e) => e.n))],
  [/half of your spikes, rounded up: (\d+) now/, ({ of }) => of('shoot')[0]?.n ?? 0],
  [/Adds (\d+) burn to the enemy: (\d+) damage/, ({ burn }) => [burn[0].add, burn[0].add]],
  [/what is burning already: (\d+)/, ({ burn }) => burn[0].n],
  [/what is waiting already: (\d+)/, ({ status }) => status('next')[0].n],
  [/off the board: (\d+)/, ({ took }) => took],
  [/That is \d+, and \d+ more for every \d+ health the two players are missing: (\d+) now/, ({ burn }, { base }) => burn[0].add - base],
  [/adds (\d+) to it: (\d+) then/, ({ status }) => [status('zaps')[0].add, status('zaps')[0].n]],
  [/as you have spikes: (\d+) then/, ({ status }) => status('spikes')[0].n],
  [/That includes \d+ for (\d+) spikes?/, ({ of }) => of('shoot')[0].n],
  [/That includes \d+ for (\d+) charge/, ({ of }) => sum(Object.values(of('fire')[0].paid))],
  [/That includes \d+ for (\d+) match/, (_, { me }) => me.matched],
  [/leaf gems on the board: (\d+) more now/, ({ of }) => of('hit', (e) => e.why === 'move').length - numbers('sporling', 1).times - lasting('sporling', 1, 'times').by],
];
/** The same for the card of the next evolution. */
const GROWN = [
  [/for every electric gem on the board: (\d+) now/, ({ of }) => of('charge')[0]?.cells.length ?? 0],
  [/lose all their charge: (\d+) now/, ({ lost }) => lost],
  [/% of your maximum: (\d+) now/, ({ status }, { me }) => Math.round((me.max * status('stand')[0].n) / 100)],
  [/every cosmic gem off the board: (\d+) now/, ({ took }) => took],
  [/a second time: (\d+) now/, ({ of }) => sum(of('max').map((e) => e.n))],
  [/Turns (\d+) random gems? into (?:an? )?(?:rainbow|electric) gem/, ({ painted }) => painted],
  [/zap the enemy for (\d+) more damage: (\d+) then/, ({ status }) => [status('zaps')[0].add, status('zaps')[0].n]],
  [/(?<!of your turns: )You have (\d+) more swap/, ({ of }) => of('swaps')[0].n], // not what begins with a later turn
];

test('all the other numbers in the words come true as well: burn, healing, shields, gems, charge, spikes, and what an evolution brings', () => {
  const met = new Map([...LINES, ...CARDS, ...GROWN].map(([words]) => [words, 0]));
  const compare = (list, text, came, about) => { for (const [words, real] of list) { const found = plain(text).match(words)?.slice(1).filter((x) => x !== undefined).map(Number); if (!found) continue; assert.deepEqual([real(came, about, found)].flat(), found, `${about.what}: ${text}`); met.set(words, met.get(words) + 1); } };
  for (const s of somewhere(500, 'numbers')) for (const [m, mon] of s.players[0].team.entries()) {
    const [me, foe] = s.players, who = { seat: 0, mine: true, name: 'Ben' }, ends = (n) => n.phase === 'over' || steps(n, 'stand').length > 0;
    for (const k of [0, 1]) {
      const n = canFire(s, m, k) && act(s, { type: 'fire', m, k }), about = { me, foe, what: `${mon.id} ${mon.evolved} ${k}`, base: numbers(mon.id, k).burn?.base };
      if (n && !ends(n)) { compare(LINES, moveLine(mon, k, s, 0), own(n), about); compare(CARDS, moveCard(mon, k, s, who).lines.join(' '), own(n), about); }
    }
    const n = act(s, { type: 'evolve', m });
    if (n !== s && !ends(n)) compare(GROWN, (mon.evolved ? lastCard : evolveCard)(mon, s, who).lines.join(' '), own(n), { me, foe, what: `${mon.id} to ${mon.evolved + 1}` });
  }
  assert.deepEqual([...met].filter(([, n]) => n < 2).map(([words]) => String(words)), [], 'each of them has been met, so the words are still the ones that this test looks for');
});

test('the line on Tidal Chomp says which rows it eats, while choosing and in battle, and the last form promises as many as it then eats', () => {
  const rows = (text) => (/\bbottom row\b/.test(text) ? 1 : Number(plain(text).match(/(\d+) (?:lowest )?rows/)?.[1])), who = { seat: 0, mine: true, name: 'Ben' }, eats = [0, 1, LAST_FORM].map((evolved) => {
    const s = battle([{ id: 'finlet', evolved }, 'tockling']), mon = s.players[0].team[0], many = cellsOf(steps(use(s, 0, 1), 'clear')[0]).length / W;
    for (const text of [s, undefined].flatMap((at) => [moveLine(mon, 1, at, 0), moveCard(mon, 1, at, who).lines.find((line) => line.endsWith(` ${many * W} gems.`)) ?? ''])) assert.ok(/\beats\b/i.test(text) && rows(text) === many, `${many}: ${text}`);
    return many;
  });
  assert.deepEqual([eats, [nextLine({ id: 'finlet', evolved: 1 }), lastCard({ id: 'finlet', evolved: 1 }, null, who).lines.at(-1)].map(rows)], [[1, 1, 1 + lasting('finlet', LAST_FORM, 'low').by], [eats[2], eats[2]]]);
});

test('while choosing, the line and the card of every move say all of its numbers, and no other ones', () => {
  const figures = (text) => (plain(text).match(/\d+/g) ?? []).map(Number), inside = (x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(inside) : []);
  for (const id of IDS) for (const evolved of [0, 1, 2]) for (const k of [0, 1]) {
    const all = effectsOf({ id, evolved }, k), line = moveLine({ id, evolved }, k), card = moveCard({ id, evolved }, k, null, { mine: true }).lines.join(' ');
    for (const [text, list] of [[line, all.filter((e) => !('self' in e))], [card, all]]) { // the price in health stands beside the line, not in it
      const says = figures(text), what = `${id} ${evolved} ${k}: ${text}`, known = [LARGE, ...(text === card ? [H, W, 2 * W, 3 * W] : [])]; // a column, and whole rows
      for (const { each = [], ...e } of list) for (const [numbers, times] of [[inside(e), 1], [inside(each), e.times ?? 1]]) for (const n of numbers) { // what every hit brings can be said for all of them together
        assert.ok(n < 2 || says.includes(n) || says.includes(n * times) || (n === 2 && /\btwice\b/.test(text)), `${n} is missing in ${what}`);
        known.push(n, n * times);
      }
      for (const n of says) assert.ok(n < 2 || known.includes(n), `${n} is not from the roster in ${what}`);
    }
  }
});

test('no line is too long for a phone, no card has a hole in it, and nothing says "1 gems", "3 gem" or "a electric"', () => {
  const holes = /\ba [aeio]|\ban [^aeio]|undefined|NaN|null|\[object| {2}| \.|,,|(?<!\d)1 (?!gem turns)(\w+ )?(hits|gems|swaps|berries|spikes|turns|matches|times)\b|(?<!\d)(0|[2-9]|\d{2,}) (random |cosmic |leaf |water )?(hit|gem|swap|berry|spike|turn|match)\b|(?<!\d)0 (fire|water|leaf|electric|cosmic)\b/;
  for (const s of somewhere(250, 'lines')) for (const [seat, p] of s.players.entries()) for (const mon of p.team) {
    for (const k of [0, 1]) for (const line of [moveLine(mon, k, s, seat), moveLine(mon, k)]) assert.ok(line.length > 0 && line.length <= 50 && !holes.test(line), `${line.length}: ${line}`);
    for (const line of [nextLine(mon, s, seat), nextLine(mon), hasLine(mon)]) assert.ok(!holes.test(line), line);
    for (const line of [nextLine(mon, s, seat), nextLine(mon)]) assert.ok(line.length <= 38, `${line.length}: ${line}`);
    for (const mine of [true, false]) for (const { title, lines } of allCards(mon, s, { seat, mine, name: 'Ben' })) { assert.ok(title && lines.length); for (const line of lines) assert.ok(/^[A-Z+\d].*[.:]$/.test(line) && !holes.test(line), line); }
  }
});

// ---------------------------------------------------------------- whole battles

test('evolving takes a swap, also the last one, and the berries. What is left of them after both last forms heals', () => {
  const s = battle([{ id: 'kilnling', evolved: 1 }, { id: 'snipkin', evolved: 2, charge: { W: 90, L: 90 } }], ['coilbit', 'finlet'], { swaps: 1, me: { hp: 50, berries: EVOLVE_COST[1] + 3 } }), n = act(s, { type: 'evolve', m: 0 }), [me] = n.players;
  assert.deepEqual([n.swaps, me.team[0].evolved, me.berries, me.hp], [0, LAST_FORM, 0, 50 + 3 * BERRY_HEALS + gain('kilnling', 2).max]);
  for (const without of [{ swaps: 0 }, { me: { berries: EVOLVE_COST[1] - 1 } }]) { const poor = battle([{ id: 'kilnling', evolved: 1 }, { id: 'snipkin', charge: { W: 90, L: 90 } }], ['coilbit', 'finlet'], { me: { berries: EVOLVE_COST[1] }, ...without }); assert.equal(act(poor, { type: 'evolve', m: 0 }), poor); }
});

test('a match of four gives the swap back and sets off the arena, a match of three does not', () => {
  const four = swap(battle(['tockling', 'kilnling'], FOES, { board: FOUR }), 2, 9), three = swap(battle(['tockling', 'kilnling']), 0, 7);
  assert.deepEqual([four, three].map((n) => [n.swaps, steps(n, 'power').map((e) => e.size)]), [[SWAPS, [LARGE]], [SWAPS - 1, []]]);
});

/** Everything that has to be so in any state, or the two pages could come apart or a battle could hang. */
function sound(s, before) {
  const { rng, ...seen } = s, whole = (n) => Number.isInteger(n) && n >= 0;
  assert.ok(Number.isInteger(rng));
  if (s.last.n % 5 === 0 || s.phase === 'over') assert.deepEqual(vetted(seen), { ...seen, last: { id: null, ...seen.last } }, 'the other page lets it in as it is');
  assert.ok(/^[FWLECB*fwlecb]{42}$/.test(s.board), s.board);
  if (s.phase === 'battle') assert.equal(matches(decode(s.board)).length, 0, 'every match is collected');
  assert.equal(s.frost === null, frozen(s.board).length === 0);
  for (const p of s.players) {
    assert.ok(whole(p.hp) && p.hp <= p.max && ['shield', 'berries', 'burn', 'spikes', 'next', 'rage', 'zaps', 'gained', 'matched'].every((key) => whole(p[key])), JSON.stringify(p));
    for (const mon of p.team) assert.ok(Object.values(mon.charge).every(whole) && mon.fired.every((n) => whole(n) && n <= USES), JSON.stringify(mon));
    if (p.team.every((mon) => mon.evolved === LAST_FORM)) assert.equal(p.berries, 0, 'nothing is left to evolve, so every berry has healed');
  }
  assert.equal(s.phase === 'over', s.players.some((p) => p.hp === 0));
  const all = legal(s);
  assert.equal(all.some((a) => a.type === 'end'), s.phase === 'battle');
  if (s.phase === 'battle') assert.ok(s.swaps > 0 || all.some((a) => a.type === 'fire'), 'there is something to do, or the turn would be over');
  if (before) assert.ok(s.last.n === before.last.n + 1 && s.log.at(-1).n === s.turns && s.log.every((x, i) => i === 0 || x.n === s.log[i - 1].n + 1), 'the history keeps count');
}

/** Plays with whatever `pick` chooses, and with what has happened. */
function play(s, pick, most) {
  const path = [];
  while (s.phase === 'battle' && path.length < most) { const a = pick(s), n = act(s, a); assert.notEqual(n, s, JSON.stringify(a)); sound(n, s); path.push(a); s = n; }
  return { s, path };
}
/** Somebody who likes to match, now and then uses what there is, and sometimes does anything at all. */
const somehow = (rng) => (s) => {
  const all = legal(s), does = all.filter((a) => a.type === 'fire' || a.type === 'evolve'), good = s.swaps ? matching(openFor(s, s.turn)).map(([a, b]) => ({ type: 'swap', a, b })) : [], luck = rng.next();
  return does.length && luck < 0.4 ? rng.pick(does) : good.length && luck < 0.93 ? rng.pick(good) : rng.pick(all);
};

/** What the history says about the health and the shield of both players, all of it together. */
function told(log) {
  const n = [0, 0];
  for (const { seat, fed = 0, burn = 0, zap = 0, acts } of log) { n[seat] += fed - burn; n[1 - seat] -= zap; for (const { heal = 0, shield = 0, dmg = 0 } of acts) { n[seat] += heal + shield; n[1 - seat] -= dmg; } }
  return n;
}

test('all 153 pairs play to the end by the rules, both pages come to the same state, and the history adds up', () => {
  const pairs = IDS.flatMap((a, i) => IDS.slice(i + 1).map((b) => [a, b]));
  assert.equal(pairs.length, 153);
  for (const [i, pair] of pairs.entries()) {
    const rng = createRng(`pair ${i}`), rest = rng.shuffle(IDS.filter((id) => !pair.includes(id))), late = i % 3, health = (hp) => ({ hp, max: 210, berries: late * 4 });
    const start = freeze(battle(pair, rest.slice(0, 2), { arena: ARENA_IDS[i % ARENA_IDS.length], board: encode(newBoard(() => rng.int(6))), fresh: 1, turns: late === 2 ? 24 : 1, me: health(210 - 50 * late), foe: health(210 - 50 * late) })), { s, path } = play(start, somehow(rng), 1500);
    assert.equal(s.phase, 'over', `${pair} came to an end after ${path.length} actions`);
    let there = JSON.parse(JSON.stringify(start)), whole = true; // the other page: the state as text, and then the same actions
    for (const a of JSON.parse(JSON.stringify(path))) {
      there = reduce(there, a, { seat: there.turn, now: 1e12 });
      whole &&= there.phase === 'battle' && there.log.length < 50 && !steps(there, 'stand').length; // what goes past 0 health is in the history, but not in the health
      if (whole) assert.deepEqual(told(there.log), there.players.map((p, seat) => p.hp + p.shield - start.players[seat].hp - start.players[seat].shield));
    }
    assert.equal(hashState(there), hashState(s));
    assert.deepEqual(there, s);
  }
});

test('no match is overlooked, and none is made up, whatever rainbow gems and ice are there', () => {
  const lines = [...Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => y * W + x)), ...Array.from({ length: W }, (_, x) => Array.from({ length: H }, (__, y) => y * W + x))];
  let none = 0;
  for (let i = 0; i < 3000; i++) {
    const rng = createRng(`match ${i}`), any = () => 'FWLECB*'[rng.int(7)], is = {}; // every other board has no match, but for a few new gems
    const board = [...(i % 2 ? Array.from({ length: CELLS }, any) : encode(newBoard(() => rng.int(6))))].map((c) => (i % 2 || rng.int(20) ? c : any())).map((c) => (rng.int(4) ? c : c.toLowerCase())).join('');
    const kind = (at) => board[at]?.toUpperCase();
    for (const gem of 'FWLECB') for (const line of lines) {
      let row = []; // of this colour or of any: three or more of them match, if one is really of this colour
      for (const at of [...line, CELLS]) { if (kind(at) === gem || kind(at) === '*') row.push(at); else { if (row.length > 2 && row.some((x) => kind(x) === gem)) row.forEach((x) => (is[gem] ??= new Set()).add(x)); row = []; } }
    }
    const found = {}; for (const { gem, cells } of matches(decode(board))) found[gem] = [...(found[gem] ?? []), ...cells];
    assert.deepEqual(Object.entries(found).map(([gem, cells]) => [gem, cells.sort((a, b) => a - b)]).sort(), Object.entries(is).map(([gem, cells]) => [gem, [...cells].sort((a, b) => a - b)]).sort(), board);
    none += !Object.keys(is).length;
  }
  assert.ok(none > 100 && none < 2900, `${none} of 3000 without a match`);
});

test('a turn comes to an end, even for somebody who only wants to go on with everything they have', () => {
  const pairs = IDS.flatMap((a, i) => IDS.slice(i + 1).map((b) => [a, b]));
  let longest = 0;
  for (const [i, pair] of pairs.entries()) for (const evolved of [1, 2]) {
    const start = battle(pair.map((id) => ({ id, evolved, used: id === 'nebkit' ? 3 : 0 })), pair.includes('coilbit') || pair.includes('snipkin') ? ['tockling', 'finlet', 'cinderpaw', 'sporling'].filter((id) => !pair.includes(id)).slice(0, 2) : FOES, { arena: ARENA_IDS[(i + evolved) % ARENA_IDS.length], swaps: 3, me: { berries: 12 }, foe: { hp: 9000, max: 9000 } });
    start.players[0].team.forEach((mon) => Object.assign(mon.charge, mostOf(start.arena, mon, start.players[0].team)));
    // moves and evolutions first, then the largest match there is
    const on = (s) => { const [does] = legal(s).filter((a) => a.type === 'fire' || a.type === 'evolve'); if (does) return does; const cells = openFor(s, 0), size = ([a, b]) => { const c = cells.slice(); [c[a], c[b]] = [c[b], c[a]]; return Math.max(...matches(c).map((g) => g.cells.length)); }, [best] = s.swaps ? matching(cells).sort((x, y) => size(y) - size(x)) : []; return best ? { type: 'swap', a: best[0], b: best[1] } : { type: 'end' }; };
    let s = freeze(start), n = 0;
    while (s.phase === 'battle' && s.turns === start.turns && n < 100) { s = act(s, on(s)); n++; }
    longest = Math.max(longest, n);
    assert.ok(n < 60, `${pair}: ${n} actions`);
  }
  assert.ok(longest > 12, `${longest}`);
});

test('when a turn ends, all thin ice melts, and if no swap would match anything then, there is a new board', () => {
  const dead = Array.from({ length: CELLS }, (_, i) => 'FWLEC'[((i % W) + 2 * Math.floor(i / W)) % 5]).join(''), all = Array.from({ length: CELLS }, (_, i) => i);
  assert.deepEqual([matches(decode(dead)), matching(decode(dead))], [[], []]);
  const n = end(battle(['narlet', 'tockling'], ['coilbit', 'finlet'], { board: ice(dead, all), frost: 0, thin: all }));
  assert.deepEqual([n.turn, n.frost, frozen(n.board)], [1, null, []]);
  assert.ok(matching(decode(n.board)).length > 0 && n.board !== dead);
  const other = battle(['narlet', 'tockling'], ['coilbit', 'finlet'], { board: ice(QUIET, all), frost: 0, thin: all }), later = idle(other);
  assert.equal(end(other).board, QUIET, 'otherwise it stays as it is');
  assert.deepEqual([frozen(later.board), later.board.toLowerCase() === other.board.toLowerCase()], [all, false], 'a swap does not melt it');
  assert.equal(end(later).board, later.board.toUpperCase(), 'also after something else has happened in this turn');
});

test('ice that the other page names where there is none does not hold up anything', () => {
  const s = act(battle(['narlet', 'finlet'], FOES, { frost: 0, board: ice(QUIET, [3]), thin: [3, 5, 1e9] }), { type: 'end' });
  assert.deepEqual([s.board, s.frost], [QUIET, null]);
});

test('on a frozen board the battle goes on: whoever froze it always has a match, at most two swaps away', () => {
  let shattered = 0;
  for (let i = 0; i < 120; i++) {
    const rng = createRng(`ice ${i}`), cells = encode(newBoard(() => rng.int(6))), share = [0.5, 0.8, 0.95, 1][i % 4], owner = i % 2, foes = rng.shuffle(IDS.filter((id) => id !== 'narlet')), cold = [{ id: 'narlet', evolved: rng.int(3) }, foes[0]], other = foes.slice(1, 3), firm = cold[0].evolved === 2 ? 1 : 0;
    const board = [...cells].map((c) => (rng.next() < share ? c.toLowerCase() : c)).join(''), s = battle(owner ? other : cold, owner ? cold : other, { arena: ARENA_IDS[i % ARENA_IDS.length], board, frost: owner, [owner ? 'foe' : 'me']: { firm }, thin: owner || firm ? [] : frozen(board) });
    const mine = owner ? end(s) : end(end(s)); // whoever froze it begins, after a turn in which the other one could do nothing
    sound(mine);
    if (mine.phase === 'over') continue;
    assert.ok(legal(mine).some((a) => a.type === 'swap'));
    const open = openFor(mine, mine.turn), within = matching(open).length > 0 || legal(mine).some((a) => a.type === 'swap' && matching(openFor(act(mine, a), mine.turn)).length > 0);
    assert.ok(within, 'a match, at most two swaps away');
    shattered += steps(mine, 'clear', (e) => e.whole).length;
    play(mine, somehow(rng), 30);
  }
  assert.ok(shattered > 10, `${shattered}`);
});

test('what is not allowed changes nothing, whatever the other page sends', () => {
  const s = freeze(battle(['cinderpaw', 'finlet']));
  const nonsense = [null, undefined, 7, 'end', [], {}, { type: 'swap' }, { type: 'swap', a: 0, b: 2 }, { type: 'swap', a: -1, b: 0 }, { type: 'swap', a: 6, b: 7 }, { type: 'swap', a: 0.5, b: 1 }, { type: 'swap', a: '0', b: '7' }, { type: 'swap', a: 0, b: 42 }, { type: 'swap', a: 1, b: 2 },
    { type: 'fire', m: 0, k: 0 }, { type: 'fire', m: 2, k: 0 }, { type: 'fire', m: '0', k: 0 }, { type: 'fire', m: [0], k: [1] }, { type: 'fire', m: 0, k: 'length' }, { type: 'evolve', m: 0 }, { type: 'evolve', m: '__proto__' }, { type: 'evolve' }, { type: 'pick', id: 'narlet' }, { type: 'constructor' }, { type: 'toString' }];
  for (const a of nonsense) assert.equal(reduce(s, a, { seat: 0, now: 0 }), s, JSON.stringify(a));
  for (const a of legal(s)) assert.equal(reduce(s, a, { seat: 1, now: 0 }), s, 'not out of turn');
});
