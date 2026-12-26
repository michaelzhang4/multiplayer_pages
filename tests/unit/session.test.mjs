// The match on a room of two: what one does and the others see. Who runs the room and who gets which place is in rooms.test.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { hashState, normalizeOptions } from '../../js/core/values.js';
import { claim, memoryStorage, secret, world } from './world.mjs';

/** Two people in one room. Ana's page runs it, so she sits on seat 0. */
async function two(options = {}) {
  const w = world(options), store = { ana: memoryStorage(), ben: memoryStorage() }, skew = options.skew ?? 0;
  w.ana = w.open('Ana', { storage: store.ana, first: true, wanted: 0 });
  w.ben = w.open('Ben', { storage: store.ben, first: false, skew });
  w.reload = async (who, extra = {}) => { w.close(w[who]); w[who] = w.open(who === 'ana' ? 'Ana' : 'Ben', { storage: store[who], first: who === 'ana', wanted: who === 'ana' ? 0 : 1, skew: who === 'ben' ? skew : 0, ...extra }); await w.run(); };
  w.start = async (game = 'claim', o) => { w.ana.session.pick(game); if (o) w.ana.session.setOptions(game, o); w.ana.session.start(); await w.run(); };
  await w.run();
  return w;
}
async function playing(game = 'claim', o, options) { const w = await two(options); await w.start(game, o); return w; }
const same = (w) => assert.deepEqual(w.ben.state, w.ana.state);
/** Something Ben's page sends, whatever Ben's session thinks of it, and the other way round. */
const forge = (from, to, msg) => from.transport.send(msg, { to: to.id });

test('both meet, and see the same people', async () => {
  const w = await two();
  assert.ok(w.ana.session.isHost && !w.ben.session.isHost);
  assert.deepEqual(w.ben.session.people.map((p) => p && { ...p, me: 0 }), w.ana.session.people.map((p) => p && { ...p, me: 0 }));
  const [a, b] = w.ana.session.people;
  assert.deepEqual([a.name, b.name, a.me, b.me, a.connected, b.connected], ['Ana', 'Ben', true, false, true, true]);
  assert.notEqual(a.color, b.color);
  assert.deepEqual([w.ana.session.place, w.ben.session.place], [0, 1]);
});

test('a click shows at once and settles after the round trip', async () => {
  const w = await playing(), before = w.ben.updates.length;
  w.ben.session.dispatch({ type: 'claim', i: 3 });
  assert.equal(w.ben.updates.length, before + 1, 're-rendered synchronously');
  assert.equal(w.ben.state.cells[3], 1);
  assert.equal(w.ben.updates.at(-1).info.pending, 1);
  assert.equal(w.ana.state.cells[3], null);
  await w.run();
  assert.equal(w.ben.updates.at(-1).info.pending, 0);
  same(w);
});

test('conflict: the order of the host wins and the losing click leaves the pending list', async () => {
  const w = await playing();
  w.ana.session.dispatch({ type: 'claim', i: 5 });
  w.ben.session.dispatch({ type: 'claim', i: 5 });
  assert.equal(w.ben.state.cells[5], 1, 'optimistic');
  await w.run();
  assert.equal(w.ben.state.cells[5], 0);
  assert.equal(w.ben.updates.at(-1).info.pending, 0);
  same(w);
});

test('an action arriving in between keeps my unconfirmed one visible', async () => {
  const w = await playing();
  w.ana.session.dispatch({ type: 'claim', i: 1 });
  await w.run(30);
  w.ben.session.dispatch({ type: 'claim', i: 2 });
  await w.run(30); // hers has arrived, the confirmation has not
  assert.deepEqual([w.ben.state.cells[1], w.ben.state.cells[2], w.ben.updates.at(-1).info.pending], [0, 1, 1]);
  await w.run();
  same(w);
});

test('random play with jittery latency always converges', async () => {
  for (let round = 0; round < 25; round++) {
    const rng = createRng(`stress-${round}`), w = await playing('claim', { size: 40 }, { lag: () => 5 + rng.int(300) });
    await w.run(3000);
    for (let k = 0; k < 60; k++) { (rng.int(2) ? w.ana : w.ben).session.dispatch({ type: 'claim', i: rng.int(40) }); await w.run(rng.int(60)); }
    await w.run(3000);
    same(w);
    assert.equal(w.ben.updates.at(-1).info.pending, 0);
    assert.ok(!w.wire.some((m) => m.text.includes('"t":"sync"')), 'no resync was needed');
  }
});

test('dispatch inside update is safe', async () => {
  const w = await playing();
  for (const p of [w.ana, w.ben]) {
    const base = p === w.ana ? 0 : 8;
    p.onUpdate = (state) => { const i = state.cells.indexOf(null, base); if (i >= 0 && i < base + 4) p.session.dispatch({ type: 'claim', i }); };
  }
  w.ana.session.dispatch({ type: 'claim', i: 6 });
  w.ben.session.dispatch({ type: 'claim', i: 14 });
  await w.run();
  same(w);
  assert.deepEqual(w.ana.state.cells.slice(0, 4), [0, 0, 0, 0]);
  assert.deepEqual(w.ana.state.cells.slice(8, 12), [1, 1, 1, 1]);
});

test('illegal actions do nothing; malformed messages are ignored', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = await playing(), before = w.ben.updates.length, m = w.ana.session.match.id;
  w.ben.session.dispatch({ type: 'nonsense' });
  w.ben.session.dispatch(null);
  assert.equal(w.ben.updates.length, before);
  const junk = [null, 5, 'x', [], {}, { t: 'act' }, { t: 'act', m, n: 1, a: 'x' }, { t: 'want', k: 'pick', game: '../evil' }, { t: 'want', k: 'start', w: 1 }, { t: 'want', k: 'start', w: 2, game: '../evil' }, { t: 'want', k: 'sit' }, { t: 'want', k: 'sit', m, seat: 99 }, { t: 'want', k: 'without', m, seat: -1 }, { t: 'want' },
    { t: 'profile', profile: { name: { toString: 1 }, color: 'url(x)', flag: '<b>' } }, { t: 'side', y: 7 }, { t: 'tell' }, { t: 'tell', k: 7 }, { t: 'tell', k: 'x'.repeat(21), p: 1 }, { t: 'do' }, { t: 'do', m, v: 1, s: 9, a: {} }, { t: 'room', people: 'x' },
    { t: 'room' }, { t: 'match' }, { t: 'match', id: 'zzzz', game: 'claim', state: {}, v: 0, seats: [0, 0] }, { t: 'copy' }, { t: 'copy', copy: { at: 9e15 } }, { t: 'host' }, { t: 'host', term: 'x', id: {} }, { t: 'full' }, { t: 'choose', seats: 'x' }, { t: 'whole' }, { t: 'answer' }, { t: 'ask' }, { t: 'cancel' }];
  for (const msg of junk) { forge(w.ben, w.ana, msg); if (!['room', 'full', 'choose', 'match'].includes(msg?.t)) forge(w.ana, w.ben, msg); }
  await w.run(5000);
  assert.equal(w.ana.session.people[1].name, 'Ben', 'his page has seen that he is called something else, and says it again');
  assert.match(w.ana.session.people[1].color, /^#[0-9a-f]{6}$/);
  w.ana.session.dispatch({ type: 'claim', i: 0 });
  await w.run();
  same(w);
});

test('what is said beside the game reaches the other page, not the game, and needs no match', async () => {
  const w = await two(), heard = { ana: [], ben: [] };
  for (const who of ['ana', 'ben']) { w[who].session.on('tell', (kind, p, place) => heard[who].push([kind, p, place])); w[who].session.on('side', () => heard[who].push('side')); }
  w.ben.session.tell('chat', { id: 'abcd', text: 'Hello' });
  w.ana.session.tell('react', '😛');
  await w.run();
  assert.deepEqual(heard, { ana: [['chat', { id: 'abcd', text: 'Hello' }, 1]], ben: [['react', '😛', 0]] });
});

test('from a game to itself: with the seat it came from', async () => {
  const w = await playing(), got = [];
  w.ana.session.on('side', (...v) => got.push(v));
  w.ben.session.send('point', { x: 1 });
  w.ben.session.send('point', { x: 2 }, { volatile: true });
  await w.run();
  assert.deepEqual(got, [['point', { x: 1 }, 1], ['point', { x: 2 }, 1]]);
});

test('hidden information is on nobody\'s screen', async () => {
  const w = await playing('secret', undefined, { seed: 'top-secret-seed' }), full = secret.logic.setup({ seed: 'top-secret-seed', options: {}, startingSeat: 0 });
  assert.deepEqual(w.ben.state, secret.logic.view(full, 1));
  assert.deepEqual(w.ana.state, secret.logic.view(full, 0));
  w.ana.session.dispatch({ type: 'play', i: 0 });
  await w.run();
  w.ben.session.dispatch({ type: 'play', i: 1 });
  assert.equal(w.ben.updates.at(-1).info.pending, 1);
  await w.run();
  assert.equal(w.ben.updates.at(-1).info.pending, 0);
  assert.equal(w.ben.state.played.length, 2);
  for (const [p, seat] of [[w.ana, 0], [w.ben, 1]]) for (const { state } of p.updates) assert.ok(state.hands[seat].every((c) => c === null) && typeof state.deck === 'number', 'my own hand and the deck stay hidden');
  w.ben.session.dispatch({ type: 'play', i: 0 }); // not my turn: acknowledged as a no-op
  await w.run();
  assert.equal(w.ben.updates.at(-1).info.pending, 0);
});

test('the copy of a game with hidden information is as good as the one of the host', async () => {
  const w = await playing('secret');
  for (let k = 0; k < 4; k++) { w[k % 2 ? 'ben' : 'ana'].session.dispatch({ type: 'play', i: 0 }); await w.run(); }
  for (const p of [w.ana, w.ben]) p.session.flush();
  assert.ok(!w.wire.some((m) => m.text.includes('"whole"')), 'it never had to ask for all of it');
  const before = w.ana.state.played;
  w.close(w.ana);
  await w.run(20_000);
  assert.ok(w.ben.session.isHost);
  assert.deepEqual(w.ben.state.played, before);
  w.ana = w.open('Ana', { storage: null, first: true, wanted: 0 }); // she comes back with nothing
  await w.run(2000);
  assert.deepEqual([w.ana.state.played, w.ana.session.seat, w.ana.state.hands[0]], [before, 0, [null, null]]);
  w.ana.session.dispatch({ type: 'play', i: 0 });
  await w.run();
  assert.equal(w.ben.state.played.length, 5);
});

test('a desync is noticed and repaired from a snapshot', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const w = await playing();
  let tampered = 0;
  w.tamper = (to, msg) => { if (msg.t === 'do' && !tampered++) msg.a.i = 9; }; // Ben's page replays a different action, once
  w.ana.session.dispatch({ type: 'claim', i: 7 });
  await w.run();
  assert.equal(w.wire.filter((m) => m.text.includes('"t":"sync"')).length, 1);
  same(w);
  assert.equal(w.ben.updates.at(-1).info.initial, true, 'the repair is painted without effects');
  w.ana.session.dispatch({ type: 'claim', i: 8 });
  await w.run();
  same(w);
});

test('a copy that went wrong is repaired without touching the screen', async () => {
  const w = await playing('secret');
  let tampered = 0;
  w.tamper = (to, msg) => { if (msg.t === 'view' && !tampered++) msg.h ^= 1; };
  const n = w.ben.updates.length;
  w.ana.session.dispatch({ type: 'play', i: 0 });
  await w.run();
  assert.equal(w.ben.updates.length, n + 1);
  assert.equal(w.ben.updates.at(-1).info.initial, false);
  w.ben.session.dispatch({ type: 'play', i: 0 });
  await w.run();
  w.close(w.ana);
  await w.run(20_000);
  assert.equal(w.ben.state.played.length, 2, 'and Ben can go on from it');
  w.ben.session.repaint();
  assert.equal(w.ben.state.deck, 6);
});

test('rematch: fresh seed, next round, other seat starts, and a double click restarts once', async () => {
  const w = await playing(), first = w.ana.session.match, { seed } = w.ana.state;
  assert.deepEqual([first.round, first.startingSeat], [1, 0]);
  w.ana.session.dispatch({ type: 'finish' });
  await w.run();
  w.ben.session.dispatch({ type: 'claim', i: 0 });
  assert.equal(w.ben.session.rematch(), 'now');
  assert.equal(w.ana.session.rematch(), 'now');
  await w.run();
  const second = w.ben.session.match;
  assert.deepEqual([second.round, second.startingSeat], [2, 1]);
  assert.notEqual(w.ana.state.seed, seed);
  assert.equal(w.ben.state.done, false);
  same(w);
});

test('rematch with other options: either player may ask for them, and they stay for the one after that', async () => {
  const w = await playing(), size = () => [w.ana.state.cells.length, w.ana.session.match.options.size, w.ben.session.match.options.size];
  assert.deepEqual(size(), [16, 16, 16]);
  w.ana.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.ben.session.rematch({ size: 20 }), 'now');
  assert.equal(w.ben.session.rematch({ size: 24 }), 'now');
  await w.run();
  assert.deepEqual([...size(), w.ben.session.match.round], [20, 20, 20, 2], 'the second click came too late');
  w.ben.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.ana.session.rematch(), 'now');
  await w.run();
  assert.deepEqual([...size(), w.ben.session.match.round], [20, 20, 20, 3]);
  w.ben.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.ana.session.rematch({ size: 8 }), 'now');
  await w.run();
  assert.deepEqual([...size(), w.ben.session.match.round], [8, 8, 8, 4]);
  same(w);
});

test('rematch with other options: junk leaves everything as it was', async () => {
  const w = await playing();
  let round = 1;
  for (const o of [{ size: 'big' }, { size: 1e9 }, { size: 7.3 }, { size: null, more: 5 }, { size: { value: 8 } }, JSON.parse('{"__proto__":{"size":8}}'), [8], 'size', 8, { ['x'.repeat(400)]: 1 }]) {
    w.ana.session.dispatch({ type: 'finish' });
    await w.run();
    forge(w.ben, w.ana, { t: 'want', w: ++round, k: 'rematch', m: w.ana.session.match.id, o });
    await w.run();
    assert.deepEqual([w.ana.session.match.round, w.ana.session.match.options, w.ben.session.match.options], [round, { size: 16 }, { size: 16 }], JSON.stringify(o));
  }
  same(w);
});

test('rematch with other options: in the middle of a game nothing happens', async () => {
  const w = await playing(), { id } = w.ana.session.match;
  w.ben.session.dispatch({ type: 'claim', i: 3 });
  await w.run();
  assert.equal(w.ben.session.rematch({ size: 8 }), 'none');
  assert.equal(w.ana.session.rematch({ size: 8 }), 'none');
  forge(w.ben, w.ana, { t: 'want', w: 5, k: 'rematch', m: id, o: { size: 8 } });
  await w.run();
  assert.deepEqual([w.ana.session.match.id, w.ben.session.match.id, w.ana.session.match.options.size, w.ana.ask, w.ben.ask], [id, id, 16, null, null]);
  assert.equal(w.ben.state.cells[3], 1, 'the game goes on');
  same(w);
});

test('messages from an earlier match are ignored', async () => {
  const w = await playing(), old = w.ana.session.match.id;
  w.ben.session.dispatch({ type: 'claim', i: 1 });
  w.ana.session.dispatch({ type: 'finish' });
  w.ana.session.rematch();
  await w.run();
  forge(w.ben, w.ana, { t: 'act', m: old, n: 99, a: { type: 'claim', i: 2 } });
  forge(w.ana, w.ben, { t: 'do', m: old, v: 1, s: 0, a: { type: 'claim', i: 2 }, at: 1, h: 0 });
  await w.run();
  assert.ok(w.ana.state.cells.every((c) => c === null));
  same(w);
});

test('mid-game restart needs the partner to agree, either way round', async () => {
  const w = await playing(), id = () => w.ana.session.match.id, first = id();
  assert.equal(w.ben.session.rematch(), 'asked');
  await w.run();
  assert.equal(w.ana.ask.mine, false);
  w.ana.session.answer(false);
  await w.run();
  assert.equal(id(), first);
  assert.deepEqual(w.ben.log.filter(([t]) => t === 'answer'), [['answer', { yes: false, place: 0 }]]);
  w.ben.session.rematch(); await w.run(); w.ana.session.answer(true); await w.run();
  const second = id();
  assert.notEqual(second, first);
  w.ana.session.rematch(); await w.run(); w.ben.session.answer(true); await w.run();
  assert.notEqual(id(), second);
  same(w);
});

test('both ask for a restart at the same moment: one new match', async () => {
  const w = await playing(), { round } = w.ana.session.match;
  w.ana.session.rematch();
  w.ben.session.rematch();
  await w.run();
  assert.equal(w.ana.session.match.round, round + 1);
  assert.equal(w.ben.session.match.id, w.ana.session.match.id);
  same(w);
});

test('a restart prompt disappears when the player who asked is gone', async () => {
  const w = await playing();
  w.ben.session.rematch();
  await w.run();
  assert.equal(w.ana.ask.mine, false);
  await w.reload('ben');
  assert.equal(w.ana.ask, null);
});

test('guest refresh: same seat, current state', async () => {
  const w = await playing();
  w.ben.session.dispatch({ type: 'claim', i: 1 });
  w.ana.session.dispatch({ type: 'claim', i: 2 });
  await w.run();
  await w.reload('ben');
  assert.equal(w.ben.session.seat, 1);
  assert.equal(w.ben.state.cells[1], 1);
  same(w);
  w.ben.session.dispatch({ type: 'claim', i: 3 });
  await w.run();
  assert.equal(w.ana.state.cells[3], 1, 'numbering starts over for the new page');
  same(w);
});

test('host refresh: the match goes on, and an action nobody had processed counts exactly once', async () => {
  const w = await playing();
  w.ben.session.dispatch({ type: 'claim', i: 1 });
  await w.run();
  const { id } = w.ana.session.match, mounts = w.ben.mounts.length;
  w.ben.session.dispatch({ type: 'claim', i: 4 }); // on its way when her page closes
  await w.reload('ana');
  await w.run();
  assert.equal(w.ana.session.match.id, id);
  assert.equal(w.ben.mounts.length, mounts, 'his screen is not built again');
  assert.equal(w.ana.state.cells[4], 1);
  assert.equal(w.ana.state.last.n, 2);
  same(w);
});

test('a refresh after an update: a match of another version is not resumed', async () => {
  const w = await playing();
  w.ana.session.dispatch({ type: 'claim', i: 1 });
  await w.run();
  w.close(w.ben);
  await w.reload('ana', { protocol: 99 });
  await w.reload('ben', { protocol: 99 });
  assert.equal(w.ana.session.match, null, 'back in the lobby instead of loading a state it may not understand');
  assert.equal(w.ben.session.match, null);
  assert.equal(w.ana.session.lobby.game, 'claim', 'the choice of game is kept');
  assert.deepEqual([w.ana.session.place, w.ben.session.place], [0, 1], 'and so are the people');
  w.ana.session.start();
  await w.run();
  same(w);
});

test('lobby: either player picks a game, edits options and starts', async () => {
  const w = await two();
  w.ben.session.pick('secret');
  w.ben.session.pick('claim');
  w.ben.session.setOptions('claim', { size: 9999, junk: { deep: 1 } });
  assert.equal(w.ben.session.lobby.game, 'claim', 'shown at once');
  await w.run();
  assert.equal(w.ana.session.lobby.game, 'claim');
  w.ben.session.start();
  await w.run();
  assert.equal(w.ana.state.cells.length, 64, 'clamped');
  same(w);
  w.ben.session.toLobby();
  await w.run();
  assert.equal(w.ana.session.match, null);
  assert.equal(w.ben.session.match, null);
});

test('everybody follows the clock of the room, also when another page takes over', async () => {
  const w = await playing('claim', undefined, { skew: -7_200_000, lag: () => 40 });
  await w.run(3000);
  assert.ok(Math.abs(w.ben.session.now() - w.ana.session.now()) <= 2);
  const before = w.ben.session.now(), { time } = w;
  w.close(w.ana);
  await w.run(30_000);
  assert.ok(w.ben.session.isHost);
  assert.ok(Math.abs(w.ben.session.now() - before - (w.time - time)) <= 2, 'his own clock is two hours behind, the one of the room goes on');
  await w.reload('ben');
  assert.ok(Math.abs(w.ben.session.now() - before - (w.time - time)) <= 2, 'also after a refresh');
});

test('different versions: both sides are told, nothing starts, and a refresh fixes it', async () => {
  const w = world(), ana = w.open('Ana', { first: true }), ben = w.open('Ben', { protocol: 999 });
  await w.run(10_000);
  assert.deepEqual([ana, ben].map((p) => p.log.filter(([t]) => t === 'version').length), [1, 1]);
  assert.ok(!ana.session.partnerOnline && !ben.session.partnerOnline);
  ana.session.start(); await w.run();
  assert.equal(ana.session.match, null);
  w.close(ben);
  const again = w.open('Ben');
  await w.run();
  assert.ok(ana.session.partnerOnline && again.session.partnerOnline);
});

test('one bad message does not hold up the ones that waited behind it', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = await two();
  let seen = 0;
  w.ben.session.on('tell', () => { seen++; });
  w.ben.fire('message', { t: 'match', id: 'm1', game: 'claim', options: {}, round: 1, v: 0, seats: [0, 1], state: claim.logic.setup({ seed: 'x', options: { size: 16 }, startingSeat: 0 }) }, w.ana.id);
  w.ben.fire('message', { t: 'room', get people() { throw new Error('boom'); } }, w.ana.id); // these two wait while the game is being fetched
  w.ben.fire('message', { t: 'tell', k: 'x', p: 1 }, w.ana.id);
  await w.run();
  assert.equal(w.ben.session.match.id, 'm1');
  assert.equal(seen, 1);
});

test('repaint shows the current state to a view that was just built', async () => {
  const w = await playing(), n = w.ana.updates.length;
  w.ana.session.repaint();
  assert.equal(w.ana.updates.length, n + 1);
  assert.deepEqual([w.ana.updates.at(-1).state, w.ana.updates.at(-1).info.initial], [w.ana.state, true]);
});

test('option defaults, clamping and unknown values', () => {
  const defs = [{ key: 's', type: 'select', default: 'a', choices: [{ value: 'a' }, { value: 'b' }] }, { key: 'r', type: 'range', min: 2, max: 10, step: 2, default: 4 }, { key: 't', type: 'toggle', default: true }];
  assert.deepEqual(normalizeOptions(defs, {}), { s: 'a', r: 4, t: true });
  assert.deepEqual(normalizeOptions(defs, { s: 'zzz', r: 99, t: 'yes', x: 1 }), { s: 'a', r: 10, t: true });
  assert.deepEqual(normalizeOptions(defs, { s: 'b', r: 5.2, t: false }), { s: 'b', r: 6, t: false });
});

test('state hash ignores key order but not content', () => {
  assert.equal(hashState({ a: 1, b: [1, 2] }), hashState({ b: [1, 2], a: 1 }));
  assert.notEqual(hashState({ a: [1, 2] }), hashState({ a: [12] }));
  assert.notEqual(hashState({ a: '1' }), hashState({ a: 1 }));
});
