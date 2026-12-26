// Session engine over an in-memory transport with virtual time, so latency and conflicts are exact and repeatable.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { createSession, hashState, normalizeOptions } from '../../js/core/session.js';
import { purgeSnapshots } from '../../js/core/copies.js';

// ------------------------------------------------------------------ test world

/** Claim squares; the first one to reach the host gets it. Keeps timestamps so both sides must agree on time too. */
const claim = {
  id: 'claim', predict: true, options: [{ key: 'size', type: 'range', min: 4, max: 64, step: 1, default: 16 }],
  logic: {
    setup: ({ seed, options, startingSeat }) => ({ seed, startingSeat, cells: Array(options.size).fill(null), at: 0, done: false, last: { n: 0 } }),
    reduce(s, a, { seat, now }) {
      if (s.done) return s;
      if (a.type === 'finish') return { ...s, done: true, last: { n: s.last.n + 1, type: 'finish', seat } };
      if (a.type !== 'claim' || s.cells[a.i] !== null) return s;
      return { ...s, at: now, cells: s.cells.map((c, i) => (i === a.i ? seat : c)), last: { n: s.last.n + 1, type: 'claim', seat, i: a.i } };
    },
    view: (s) => s,
    isOver: (s) => s.done,
  },
};

/** Hidden information: each player may see only the other hand. */
const secret = {
  id: 'secret', predict: false, options: [],
  logic: {
    setup: ({ seed, startingSeat }) => {
      const cards = createRng(seed).shuffle(Array.from({ length: 12 }, (_, i) => `card-${i}`));
      return { deck: cards.slice(4), hands: [cards.slice(0, 2), cards.slice(2, 4)], turn: startingSeat, played: [], last: { n: 0 } };
    },
    reduce(s, a, { seat }) {
      if (a.type !== 'play' || s.turn !== seat || !s.hands[seat][a.i]) return s;
      const hands = s.hands.map((h, k) => (k === seat ? h.filter((_, i) => i !== a.i).concat(s.deck[0]) : h));
      return { ...s, hands, deck: s.deck.slice(1), turn: 1 - seat, played: [...s.played, s.hands[seat][a.i]], last: { n: s.last.n + 1, seat } };
    },
    view: (s, seat) => ({ ...s, deck: s.deck.length, hands: s.hands.map((h, k) => (k === seat ? h.map(() => null) : h)) }),
    isOver: (s) => s.played.length >= 6,
  },
};
const DEFS = { claim, secret };

function memoryStorage() {
  const map = {};
  Object.defineProperties(map, {
    getItem: { value: (k) => (Object.hasOwn(map, k) ? map[k] : null) },
    setItem: { value: (k, v) => { map[k] = String(v); } },
    removeItem: { value: (k) => { delete map[k]; } },
  });
  return map;
}

function world({ lag = () => 50, skew = 0, storage = memoryStorage(), seed = null } = {}) {
  let time = 1_000_000, order = 0, epoch = 0;
  let queue = [];
  const wire = [];
  const ends = {};
  const tick = () => new Promise((r) => setImmediate(r));

  function transport(role) {
    const subs = { message: new Set(), peer: new Set(), status: new Set() };
    const end = {
      status: { phase: 'waiting', path: null, rtt: null, detail: '' },
      fire: (type, v) => { for (const fn of [...subs[type]]) fn(v); },
      on(type, fn) { subs[type].add(fn); return () => subs[type].delete(fn); },
      send(msg) {
        const text = JSON.stringify(msg);
        wire.push({ from: role, text });
        const at = Math.max(end.lastArrival ?? 0, time + lag());
        end.lastArrival = at;
        queue.push({ at, order: order++, epoch, to: role === 'host' ? 'guest' : 'host', text });
      },
      close() {},
    };
    return end;
  }

  function player(role, extra = {}) {
    const end = transport(role);
    ends[role] = end;
    const p = { end, updates: [], mounts: [], notices: [] };
    p.session = createSession({
      transport: end, role, room: 'r', gameIds: ['claim', 'secret'], loadGame: async (id) => { await tick(); return DEFS[id]; },
      profile: { name: role, color: '#ff7a66', flag: 'classic' }, storage, seed, clock: () => time + (role === 'guest' ? skew : 0), ...extra,
    });
    p.session.on('match', (m) => p.mounts.push(m));
    p.session.on('state', (state, info) => { p.state = state; p.updates.push({ state, info }); p.onUpdate?.(state, info); });
    p.session.on('ask', (a) => { p.ask = a; });
    return p;
  }

  const w = {
    wire, storage, player,
    get time() { return time; },
    host: player('host'), guest: player('guest'),
    connect() {
      queue = []; epoch++;
      for (const role of ['host', 'guest']) {
        ends[role].lastArrival = 0;
        ends[role].status = { phase: 'connected', path: 'local', rtt: 1, detail: '' };
        ends[role].fire('status', ends[role].status);
        ends[role].fire('peer', { clientId: role === 'host' ? 'g' : 'h' });
      }
    },
    drop() { for (const role of ['host', 'guest']) { ends[role].status = { ...ends[role].status, phase: 'reconnecting' }; ends[role].fire('status', ends[role].status); } },
    async run(ms = 500) {
      const end = time + ms;
      for (;;) {
        await tick(); await tick();
        queue.sort((a, b) => a.at - b.at || a.order - b.order);
        if (!queue.length || queue[0].at > end) break;
        const m = queue.shift();
        time = Math.max(time, m.at);
        if (m.epoch !== epoch) continue;
        const msg = JSON.parse(m.text);
        w.tamper?.(m.to, msg);
        ends[m.to].fire('message', msg);
      }
      time = end;
    },
    /** Same browser, new page: a fresh session object, old in-flight messages lost. */
    async reload(role) {
      w[role].session.close();
      w[role] = player(role);
      await tick(); await tick();
      w.connect();
      await w.run();
    },
    async start(game = 'claim', options) {
      w.connect(); await w.run();
      w.host.session.pick(game);
      if (options) w.host.session.setOptions(game, options);
      w.host.session.start();
      await w.run();
    },
  };
  return w;
}

const same = (w) => assert.deepEqual(w.guest.state, w.host.state);

// ------------------------------------------------------------------ tests

test('both players meet, and the guest gives way on a colour clash', async () => {
  const w = world();
  w.connect(); await w.run();
  assert.deepEqual(w.guest.session.players, w.host.session.players);
  const [a, b] = w.host.session.players;
  assert.equal(a.name, 'host'); assert.equal(b.name, 'guest');
  assert.notEqual(a.color, b.color);
  assert.ok(a.connected && b.connected);
});

test('guest clicks show at once and settle after the round trip', async () => {
  const w = world();
  await w.start();
  const before = w.guest.updates.length;
  w.guest.session.dispatch({ type: 'claim', i: 3 });
  assert.equal(w.guest.updates.length, before + 1, 're-rendered synchronously');
  assert.equal(w.guest.state.cells[3], 1);
  assert.equal(w.guest.updates.at(-1).info.pending, 1);
  assert.equal(w.host.state.cells[3], null);
  await w.run();
  assert.equal(w.guest.updates.at(-1).info.pending, 0);
  same(w);
});

test('conflict: the host order wins and the losing click leaves the pending list', async () => {
  const w = world();
  await w.start();
  w.host.session.dispatch({ type: 'claim', i: 5 });
  w.guest.session.dispatch({ type: 'claim', i: 5 });
  assert.equal(w.guest.state.cells[5], 1, 'optimistic');
  await w.run();
  assert.equal(w.guest.state.cells[5], 0);
  assert.equal(w.guest.updates.at(-1).info.pending, 0);
  same(w);
});

test('a host action arriving in between keeps the unconfirmed guest action visible', async () => {
  const w = world();
  await w.start();
  w.host.session.dispatch({ type: 'claim', i: 1 });
  await w.run(30);
  w.guest.session.dispatch({ type: 'claim', i: 2 });
  await w.run(30); // the host action has arrived, the confirmation has not
  assert.equal(w.guest.state.cells[1], 0);
  assert.equal(w.guest.state.cells[2], 1);
  assert.equal(w.guest.updates.at(-1).info.pending, 1);
  await w.run();
  same(w);
});

test('random play with jittery latency always converges', async () => {
  for (let round = 0; round < 25; round++) {
    const rng = createRng(`stress-${round}`);
    const w = world({ lag: () => 5 + rng.int(300) });
    await w.start('claim', { size: 40 });
    for (let k = 0; k < 60; k++) {
      (rng.int(2) ? w.host : w.guest).session.dispatch({ type: 'claim', i: rng.int(40) });
      await w.run(rng.int(60));
    }
    await w.run(3000);
    same(w);
    assert.equal(w.guest.updates.at(-1).info.pending, 0);
    assert.ok(!w.wire.some((m) => m.text.includes('"t":"sync"')), 'no resync was needed');
  }
});

test('dispatch inside update is safe', async () => {
  const w = world();
  await w.start();
  for (const p of [w.host, w.guest]) {
    const base = p === w.host ? 0 : 8;
    p.onUpdate = (state) => { const i = state.cells.indexOf(null, base); if (i >= 0 && i < base + 4) p.session.dispatch({ type: 'claim', i }); };
  }
  w.host.session.dispatch({ type: 'claim', i: 6 });
  w.guest.session.dispatch({ type: 'claim', i: 14 });
  await w.run();
  same(w);
  assert.deepEqual(w.host.state.cells.slice(0, 4), [0, 0, 0, 0]);
  assert.deepEqual(w.host.state.cells.slice(8, 12), [1, 1, 1, 1]);
});

test('illegal actions do nothing; malformed messages are ignored', async () => {
  const w = world();
  await w.start();
  const before = w.guest.updates.length;
  w.guest.session.dispatch({ type: 'nonsense' });
  w.guest.session.dispatch(null);
  assert.equal(w.guest.updates.length, before);
  for (const junk of [null, 5, 'x', [], {}, { t: 'act' }, { t: 'act', m: w.host.session.match.id, n: 1, a: 'x' }, { t: 'want', k: 'pick', game: '../evil' },
    { t: 'hello', profile: { name: { toString: 1 }, color: 'url(x)', flag: '<b>' } }, { t: 'side', y: 7 }, { t: 'tell' }, { t: 'tell', k: 7 }, { t: 'tell', k: 'x'.repeat(21), p: 1 }, { t: 'do' }, { t: 'room', players: 'x' }]) {
    w.host.end.fire('message', junk);
    w.guest.end.fire('message', junk);
  }
  await w.run();
  assert.equal(w.host.session.players[1].name, 'Player 2');
  assert.match(w.host.session.players[1].color, /^#[0-9a-f]{6}$/);
  w.host.session.dispatch({ type: 'claim', i: 0 });
  await w.run();
  same(w);
});

test('what is said beside the game reaches the other page, not the game, and needs no match', async () => {
  const w = world(), heard = { host: [], guest: [] };
  for (const role of ['host', 'guest']) { w[role].session.on('tell', (kind, p) => heard[role].push([kind, p])); w[role].session.on('side', () => heard[role].push('side')); }
  w.connect();
  await w.run();
  w.guest.session.tell('chat', { id: 'abcd', text: 'Hello' });
  w.host.session.tell('react', '😛');
  await w.run();
  assert.deepEqual(heard, { host: [['chat', { id: 'abcd', text: 'Hello' }]], guest: [['react', '😛']] });
  for (const k of [7, null, {}, 'x'.repeat(21)]) w.host.end.fire('message', { t: 'tell', k, p: 1 });
  assert.equal(heard.host.length, 1);
});

test('hidden information never crosses the wire', async () => {
  const w = world({ seed: 'top-secret-seed' });
  await w.start('secret');
  const full = secret.logic.setup({ seed: 'top-secret-seed', options: {}, startingSeat: 0 });
  assert.deepEqual(w.guest.state, secret.logic.view(full, 1));
  assert.deepEqual(w.host.state, secret.logic.view(full, 0), 'the host interface gets a redacted view too');
  w.host.session.dispatch({ type: 'play', i: 0 });
  await w.run();
  w.guest.session.dispatch({ type: 'play', i: 1 });
  assert.equal(w.guest.updates.at(-1).info.pending, 1);
  await w.run();
  assert.equal(w.guest.updates.at(-1).info.pending, 0);
  assert.equal(w.guest.state.played.length, 2);
  const toGuest = w.wire.filter((m) => m.from === 'host').map((m) => m.text).join('\n');
  const hidden = [full.hands[1][0], ...full.deck.slice(1)]; // a card the guest never played, and the undrawn deck
  for (const card of hidden) assert.ok(!toGuest.includes(`"${card}"`), `${card} leaked`);
  assert.ok(!toGuest.includes('top-secret-seed'), 'seed leaked');
  w.guest.session.dispatch({ type: 'play', i: 0 }); // not my turn: acknowledged as a no-op
  await w.run();
  assert.equal(w.guest.updates.at(-1).info.pending, 0);
});

test('a desync is noticed and repaired from a snapshot', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const w = world();
  await w.start();
  let tampered = 0;
  w.tamper = (to, msg) => { if (msg.t === 'do' && !tampered++) msg.a.i = 9; }; // the guest replays a different action, once
  w.host.session.dispatch({ type: 'claim', i: 7 });
  await w.run();
  assert.equal(w.wire.filter((m) => m.text.includes('"t":"sync"')).length, 1);
  same(w);
  assert.equal(w.guest.updates.at(-1).info.initial, true, 'the repair is painted without effects');
  w.host.session.dispatch({ type: 'claim', i: 8 });
  await w.run();
  same(w);
});

test('rematch: fresh seed, next round, other seat starts, and a double click restarts once', async () => {
  const w = world();
  await w.start();
  const first = w.host.session.match;
  assert.equal(first.round, 1); assert.equal(first.startingSeat, 0);
  const seed1 = w.host.state.seed;
  w.host.session.dispatch({ type: 'finish' });
  await w.run();
  w.guest.session.dispatch({ type: 'claim', i: 0 });
  assert.equal(w.guest.session.rematch(), 'now');
  assert.equal(w.host.session.rematch(), 'now');
  await w.run();
  const second = w.guest.session.match;
  assert.equal(second.round, 2); assert.equal(second.startingSeat, 1);
  assert.notEqual(w.host.state.seed, seed1);
  assert.equal(w.guest.state.done, false);
  same(w);
});

test('rematch with other options: either player may ask for them, and they stay for the one after that', async () => {
  const w = world(), size = () => [w.host.state.cells.length, w.host.session.match.options.size, w.guest.session.match.options.size];
  await w.start();
  assert.deepEqual(size(), [16, 16, 16]);
  w.host.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.guest.session.rematch({ size: 20 }), 'now');
  assert.equal(w.guest.session.rematch({ size: 24 }), 'now');
  await w.run();
  assert.deepEqual([...size(), w.guest.session.match.round], [20, 20, 20, 2], 'the second click came too late');
  w.guest.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.host.session.rematch(), 'now');
  await w.run();
  assert.deepEqual([...size(), w.guest.session.match.round], [20, 20, 20, 3]);
  w.guest.session.dispatch({ type: 'finish' });
  await w.run();
  assert.equal(w.host.session.rematch({ size: 8 }), 'now');
  await w.run();
  assert.deepEqual([...size(), w.guest.session.match.round], [8, 8, 8, 4]);
  same(w);
});

test('rematch with other options: junk leaves everything as it was', async () => {
  const w = world();
  await w.start();
  let round = 1;
  for (const o of [{ size: 'big' }, { size: 1e9 }, { size: 7.3 }, { size: null, more: 5 }, { size: { value: 8 } }, JSON.parse('{"__proto__":{"size":8}}'), [8], 'size', 8, { ['x'.repeat(400)]: 1 }]) {
    w.host.session.dispatch({ type: 'finish' });
    await w.run();
    w.host.end.fire('message', { t: 'want', w: ++round, k: 'rematch', m: w.host.session.match.id, o });
    await w.run();
    assert.deepEqual([w.host.session.match.round, w.host.session.match.options, w.guest.session.match.options], [round, { size: 16 }, { size: 16 }], JSON.stringify(o));
  }
  same(w);
});

test('rematch with other options: in the middle of a game nothing happens', async () => {
  const w = world();
  await w.start();
  const { id } = w.host.session.match;
  w.guest.session.dispatch({ type: 'claim', i: 3 });
  await w.run();
  assert.equal(w.guest.session.rematch({ size: 8 }), 'none');
  assert.equal(w.host.session.rematch({ size: 8 }), 'none');
  w.host.end.fire('message', { t: 'want', w: 5, k: 'rematch', m: id, o: { size: 8 } });
  await w.run();
  assert.deepEqual([w.host.session.match.id, w.guest.session.match.id, w.host.session.match.options.size, w.host.ask ?? null, w.guest.ask ?? null], [id, id, 16, null, null]);
  assert.equal(w.guest.state.cells[3], 1, 'the game goes on');
  same(w);
});

test('messages from an earlier match are ignored', async () => {
  const w = world();
  await w.start();
  const old = w.host.session.match.id;
  w.guest.session.dispatch({ type: 'claim', i: 1 });
  w.host.session.dispatch({ type: 'finish' });
  w.host.session.rematch();
  await w.run();
  w.host.end.fire('message', { t: 'act', m: old, n: 99, a: { type: 'claim', i: 2 } });
  w.guest.end.fire('message', { t: 'do', m: old, v: 1, s: 0, a: { type: 'claim', i: 2 }, at: 1, h: 0 });
  await w.run();
  assert.ok(w.host.state.cells.every((c) => c === null));
  same(w);
});

test('mid-game restart needs the partner to agree, either way round', async () => {
  const w = world();
  await w.start();
  const id = () => w.host.session.match.id;
  const first = id();
  assert.equal(w.guest.session.rematch(), 'asked');
  await w.run();
  assert.equal(w.host.ask.mine, false);
  w.host.session.answer(false);
  await w.run();
  assert.equal(id(), first);
  w.guest.session.rematch(); await w.run(); w.host.session.answer(true); await w.run();
  const second = id();
  assert.notEqual(second, first);
  w.host.session.rematch(); await w.run(); w.guest.session.answer(true); await w.run();
  assert.notEqual(id(), second);
  same(w);
});

test('guest refresh: same seat, current state', async () => {
  const w = world();
  await w.start();
  w.guest.session.dispatch({ type: 'claim', i: 1 });
  w.host.session.dispatch({ type: 'claim', i: 2 });
  await w.run();
  await w.reload('guest');
  assert.equal(w.guest.session.seat, 1);
  assert.equal(w.guest.state.cells[1], 1);
  same(w);
  w.guest.session.dispatch({ type: 'claim', i: 3 });
  await w.run();
  assert.equal(w.host.state.cells[3], 1, 'numbering starts over for the new page');
  same(w);
});

test('host refresh after an update: a game saved by another version is not resumed', async () => {
  const w = world();
  await w.start();
  w.host.session.dispatch({ type: 'claim', i: 1 });
  await w.run();
  for (const role of ['host', 'guest']) { w[role].session.close(); w[role] = w.player(role, { protocol: 99 }); }
  w.connect();
  await w.run();
  assert.equal(w.host.session.match, null, 'back in the lobby instead of loading a state it may not understand');
  assert.equal(w.guest.session.match, null);
  assert.equal(w.host.session.lobby.game, 'claim', 'the choice of game is kept');
  w.host.session.start();
  await w.run();
  same(w);
});

test('host refresh: match resumes and an unprocessed guest action is delivered exactly once', async () => {
  const w = world();
  await w.start();
  w.guest.session.dispatch({ type: 'claim', i: 1 });
  await w.run();
  w.drop();
  w.guest.session.dispatch({ type: 'claim', i: 4 }); // lost with the old host page
  const id = w.host.session.match.id;
  const mounts = w.guest.mounts.length;
  await w.reload('host');
  await w.run();
  assert.equal(w.host.session.match.id, id);
  assert.equal(w.guest.mounts.length, mounts, 'the guest is not remounted');
  assert.equal(w.host.state.cells[4], 1);
  assert.equal(w.host.state.last.n, 2);
  same(w);
});

test('lobby: either player picks a game, edits options and starts', async () => {
  const w = world();
  w.connect(); await w.run();
  w.guest.session.pick('secret');
  w.guest.session.pick('claim');
  w.guest.session.setOptions('claim', { size: 9999, junk: { deep: 1 } });
  assert.equal(w.guest.session.lobby.game, 'claim', 'shown at once');
  await w.run();
  assert.equal(w.host.session.lobby.game, 'claim');
  w.guest.session.start();
  await w.run();
  assert.equal(w.host.state.cells.length, 64, 'clamped');
  same(w);
  w.guest.session.toLobby();
  await w.run();
  assert.equal(w.host.session.match, null);
  assert.equal(w.guest.session.match, null);
});

test('the guest estimates the host clock', async () => {
  const w = world({ skew: -7_200_000, lag: () => 40 });
  await w.start();
  assert.ok(Math.abs(w.guest.session.now() - w.host.session.now()) <= 2);
});

test('leaving deletes the snapshot; stale ones are purged', async () => {
  const w = world();
  await w.start();
  w.host.session.flush();
  assert.equal(Object.keys(w.storage).length, 1);
  let left = null;
  w.guest.session.on('left', (e) => { left = e; });
  w.host.session.leave();
  await w.run();
  assert.equal(Object.keys(w.storage).length, 0);
  assert.deepEqual(left, { seat: 0 });
  const s = memoryStorage();
  s.setItem('mp:room:old', JSON.stringify({ at: 1 }));
  s.setItem('mp:room:new', JSON.stringify({ at: Date.now() }));
  s.setItem('other', 'x');
  purgeSnapshots(s);
  assert.deepEqual(Object.keys(s).sort(), ['mp:room:new', 'other']);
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

// ------------------------------------------------------------------ found by playing over the real network

test('after a host refresh the guest still follows the lobby', async () => {
  const w = world();
  w.connect(); await w.run();
  w.guest.session.pick('secret');
  w.guest.session.setOptions('claim', { size: 8 });
  await w.run();
  assert.equal(w.host.session.lobby.game, 'secret');
  await w.reload('host');
  w.host.session.pick('claim');
  await w.run();
  assert.equal(w.guest.session.lobby.game, 'claim');
  w.guest.session.pick('secret');
  await w.run();
  assert.deepEqual([w.host.session.lobby.game, w.guest.session.lobby.game], ['secret', 'secret']);
});

test('different versions: both sides are told, nothing starts, and a refresh fixes it', async () => {
  const w = world();
  const told = { host: 0, guest: 0 };
  w.guest.session.close();
  w.guest = w.player('guest', { protocol: 999 });
  for (const role of ['host', 'guest']) w[role].session.on('version', () => { told[role]++; });
  w.connect(); await w.run(10_000);
  assert.deepEqual(told, { host: 1, guest: 1 });
  assert.equal(w.host.session.partnerOnline, false);
  assert.equal(w.guest.session.partnerOnline, false);
  w.host.session.start(); await w.run();
  assert.equal(w.host.session.match, null);
  await w.reload('guest'); // now with the same version
  assert.ok(w.host.session.partnerOnline && w.guest.session.partnerOnline);
});

test('both ask for a restart at the same moment: one new match', async () => {
  const w = world();
  await w.start();
  const { round } = w.host.session.match;
  w.host.session.rematch();
  w.guest.session.rematch();
  await w.run();
  assert.equal(w.host.session.match.round, round + 1);
  assert.equal(w.guest.session.match.id, w.host.session.match.id);
  same(w);
});

test('a restart prompt disappears when the player who asked is gone', async () => {
  const w = world();
  await w.start();
  w.guest.session.rematch();
  await w.run();
  assert.equal(w.host.ask.mine, false);
  await w.reload('guest');
  assert.equal(w.host.ask, null);
});

test('one bad message does not hold up the ones that waited behind it', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = world();
  w.connect(); await w.run();
  let seen = 0;
  w.guest.session.on('side', () => { seen++; });
  // All three wait while the game module is being fetched.
  w.guest.end.fire('message', { t: 'match', id: 'm1', game: 'claim', options: {}, round: 1, v: 0, state: claim.logic.setup({ seed: 'x', options: { size: 16 }, startingSeat: 0 }) });
  w.guest.end.fire('message', { t: 'room', get players() { throw new Error('boom'); } });
  w.guest.end.fire('message', { t: 'side', y: 'x', p: 1 });
  await w.run();
  assert.equal(w.guest.session.match.id, 'm1');
  assert.equal(seen, 1);
});

test('repaint shows the current state to a view that was just built', async () => {
  const w = world();
  await w.start();
  const n = w.host.updates.length;
  w.host.session.repaint();
  assert.equal(w.host.updates.length, n + 1);
  assert.deepEqual([w.host.updates.at(-1).state, w.host.updates.at(-1).info.initial], [w.host.state, true]);
});
