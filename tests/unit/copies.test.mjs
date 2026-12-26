// Coming back to a game from anywhere: what each browser keeps of a room, and whose game counts. Virtual time, in-memory transport, one storage per browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COPY_LIMIT, KEEP_MS, claimOf, copyKey, purgeSnapshots, readStored, roomKey, scramble, stampOf, store, unscramble } from '../../js/core/copies.js';
import { createSession } from '../../js/core/session.js';
import * as drawing from '../../js/games/drawguess/logic.js';
import * as hanabiLogic from '../../js/games/hanabi/logic.js';

const DAY = 24 * 60 * 60 * 1000, START = 1_800_000_000_000;

/** Marks on a sheet, everybody sees everything. `at` shows whose clock the match runs on. */
const marks = {
  id: 'marks', predict: true, options: [{ key: 'size', type: 'range', min: 4, max: 64, step: 1, default: 16 }],
  logic: {
    setup: ({ seed, options }) => ({ seed, size: options.size, list: [], done: false, startedAt: 0, last: { n: 0 } }),
    reduce: (s, a, { seat, now }) => (a.type === 'end' ? { ...s, done: true, last: { n: s.last.n + 1 } }
      : a.type === 'mark' ? { ...s, startedAt: s.startedAt || now, list: [...s.list, [seat, a.what]], last: { n: s.last.n + 1 } } : s),
    view: (s) => s,
    isOver: (s) => s.done,
  },
};
const cards = { id: 'cards', predict: false, options: [], logic: { ...hanabiLogic, setup: (o) => hanabiLogic.setup({ ...o, options: { fuses: '3' } }) } };
const DEFS = { marks, cards };

function memoryStorage(limit = Infinity) {
  const map = {};
  Object.defineProperties(map, {
    getItem: { value: (k) => (Object.hasOwn(map, k) ? map[k] : null) },
    setItem: { value: (k, v) => {
      const others = Object.entries(map).reduce((n, [key, text]) => n + (key === k ? 0 : text.length), 0);
      if (others + String(v).length > limit) throw new Error('QuotaExceededError');
      map[k] = String(v);
    } },
    removeItem: { value: (k) => { delete map[k]; } },
  });
  return map;
}

/** Two players, each in a browser of their own. `open(role, …)` is a new page, `meet()` connects the two that are open. */
function world({ lag = 50 } = {}) {
  let time = START, epoch = 0, order = 0, queue = [];
  const ends = {}, tick = () => new Promise((r) => setImmediate(r));
  const w = { wire: [], errors: [], get time() { return time; }, wait(ms) { time += ms; } };

  w.open = async (role, storage, { skew = 0, ...extra } = {}) => {
    w[role]?.session.close();
    const subs = { message: new Set(), peer: new Set(), status: new Set() };
    const end = ends[role] = {
      status: { phase: 'waiting', path: null, rtt: null, detail: '' },
      fire(type, v) { for (const fn of [...subs[type]]) fn(v); },
      on(type, fn) { subs[type].add(fn); return () => subs[type].delete(fn); },
      send(msg) { const text = JSON.stringify(msg); w.wire.push({ from: role, msg, text }); queue.push({ at: time + lag, order: order++, epoch, from: end, text }); },
      close() {},
    };
    const session = createSession({
      transport: end, role, room: 'r', gameIds: ['marks', 'cards'], loadGame: async (id) => { await tick(); return DEFS[id]; },
      profile: { name: role, color: '#ff7a66', flag: 'classic' }, storage, clock: () => time + skew, ...extra,
    });
    const page = w[role] = { session, end, storage, left: false, mounts: 0, versions: 0 };
    session.on('left', () => { page.left = true; });
    session.on('match', (m) => { if (m) page.mounts++; });
    session.on('version', () => { page.versions++; });
    await tick(); await tick(); await tick();
    return page;
  };
  w.meet = async () => {
    queue = []; epoch++;
    for (const [role, id] of [['host', 'g'], ['guest', 'h']]) { const end = ends[role]; end.status = { phase: 'connected', path: 'p2p', rtt: 1, detail: '' }; end.fire('status', end.status); end.fire('peer', { clientId: id }); }
    await w.run();
  };
  w.run = async () => {
    for (;;) {
      for (let i = 0; i < 4; i++) await tick();
      queue.sort((a, b) => a.at - b.at || a.order - b.order);
      const m = queue.shift();
      if (!m) return;
      time = Math.max(time, m.at);
      if (m.epoch !== epoch) continue;
      const to = m.from === ends.host ? ends.guest : ends.host;
      if (m.from === ends.host || m.from === ends.guest) to.fire('message', JSON.parse(m.text));
    }
  };
  /** The host's page is hidden, or the moment after a change has passed: it stores the game and gives the guest his copy. */
  w.settle = async () => { w.host.session.flush(); await w.run(); };
  w.act = async (role, action) => { w[role].session.dispatch(action); await w.run(); };
  w.start = async (game = 'marks') => { w.host.session.pick(game); w.host.session.start(); await w.run(); };
  return w;
}
/** They play in their own browsers and stop. */
async function evening(game = 'marks', o = {}) {
  const w = world(o), mine = memoryStorage(), his = memoryStorage();
  await w.open('host', mine); await w.open('guest', his, o.guest);
  await w.meet(); await w.start(game);
  if (game === 'marks') { await w.act('host', { type: 'mark', what: 'a' }); await w.act('guest', { type: 'mark', what: 'b' }); }
  await w.settle();
  return { w, mine, his };
}
const list = (page) => page.session.state?.list.map(([seat, what]) => `${seat}${what}`).join(' ');

test('the guest keeps a copy, and gets a new one only when something has changed', async () => {
  const { w, mine, his } = await evening();
  const copies = () => w.wire.filter((m) => m.msg.t === 'copy').length;
  assert.equal(copies(), 1);
  assert.equal(stampOf(his, copyKey('r')), stampOf(mine, roomKey('r')));
  assert.ok(stampOf(mine, roomKey('r')) > START);
  await w.settle(); await w.settle();
  assert.equal(copies(), 1, 'nothing has changed');
  w.host.session.setProfile({ name: 'Anna', color: '#41cdbb', flag: 'classic' });
  await w.settle();
  assert.equal(copies(), 1, 'a new name is no other game');
  await w.act('host', { type: 'mark', what: 'c' });
  await w.settle();
  assert.equal(copies(), 2);
  assert.deepEqual([claimOf(mine, 'r') > 0, claimOf(his, 'r') < 0], [true, true]);
});

test('nobody can read the copy by accident: neither in the storage nor on the way', async () => {
  const { w, his } = await evening('cards');
  const { hands, deck } = JSON.parse(w.host.storage[roomKey('r')]).match.state;
  assert.ok(hands[1].length && deck.length);
  const mine = hands[1].map((c) => JSON.stringify(c));
  for (const text of [his[copyKey('r')], ...w.wire.filter((m) => m.from === 'host').map((m) => m.text)]) for (const card of mine) assert.ok(!text.includes(card), card);
  assert.equal(unscramble(scramble('Zoë 🂡 "x"', 'r'), 'r'), 'Zoë 🂡 "x"');
  assert.notEqual(scramble('same', 'r'), scramble('same', 'q'));
});

test('the host comes back in another browser: the same game, the same sides, the same name', async () => {
  for (const game of ['marks', 'cards']) {
    const { w, his } = await evening(game), was = [w.host.session.state, w.guest.session.state];
    await w.open('guest', his);
    w.wait(3 * DAY);
    await w.open('host', memoryStorage(), { profile: { name: '', color: '#ff7a66', flag: 'classic' } });
    assert.equal(w.host.session.match, null);
    await w.meet();
    assert.deepEqual([w.host.session.state, w.guest.session.state], was, game);
    assert.deepEqual([w.host.session.seat, w.guest.session.seat, w.host.session.players[0].name, w.guest.session.players[0].name], [0, 1, 'host', 'host']);
    if (game === 'cards') assert.ok(w.guest.session.state.hands[1].every((c) => !c.suit && !c.rank), 'my own cards are still hidden from me');
    else { await w.act('guest', { type: 'mark', what: 'c' }); assert.deepEqual([list(w.host), list(w.guest)], ['0a 1b 1c', '0a 1b 1c']); }
    await w.settle();
    assert.ok(stampOf(w.host.storage, roomKey('r')) > 0, 'from now on this browser has it too');
  }
});

test('the guest comes back in another browser and keeps his name. When he has left for good, the next one is somebody new', async () => {
  const { w } = await evening(), unknown = { profile: { name: '', color: '#ff7a66', flag: 'classic' } }, names = () => [w.host, w.guest].map((p) => p.session.players[1].name);
  await w.open('guest', memoryStorage(), unknown); await w.meet();
  assert.deepEqual([list(w.guest), ...names()], ['0a 1b', 'guest', 'guest']);
  await w.meet(); // the line drops: the same page says hello again
  assert.deepEqual(names(), ['guest', 'guest']);
  w.guest.session.setProfile({ name: 'Ben', color: '#ff7a66', flag: 'classic' }); await w.run();
  assert.deepEqual(names(), ['Ben', 'Ben']);
  w.guest.session.leave(); await w.run();
  assert.equal(w.host.left, true);
  await w.open('guest', memoryStorage(), unknown); await w.meet();
  assert.deepEqual(names(), ['Player 2', 'Player 2']);
});

test('the guest\'s page stays open while the host changes his browser: its board stays, and an unconfirmed move counts once', async () => {
  const { w } = await evening();
  w.host.session.close();
  w.guest.session.dispatch({ type: 'mark', what: 'late' }); // nobody hears that
  const { mounts } = w.guest;
  await w.open('host', memoryStorage());
  await w.meet();
  assert.deepEqual([list(w.host), list(w.guest)], ['0a 1b 1late', '0a 1b 1late']);
  assert.equal(w.guest.mounts, mounts, 'the board was not built again');
  await w.meet(); // the line drops once more
  assert.equal(list(w.host), '0a 1b 1late');
});

test('the old browser of the host is opened again: the newer game counts, also after moves he made there alone', async () => {
  const { w, mine, his } = await evening(), phone = memoryStorage();
  await w.open('host', phone); await w.meet();
  await w.act('host', { type: 'mark', what: 'phone' });
  await w.settle();
  w.wait(DAY);
  await w.open('host', mine);
  assert.equal(list(w.host), '0a 1b');
  await w.act('host', { type: 'mark', what: 'alone' });
  assert.equal(list(w.host), '0a 1b 0alone');
  await w.open('guest', his); await w.meet();
  assert.deepEqual([list(w.host), list(w.guest)], ['0a 1b 0phone', '0a 1b 0phone']);
  await w.act('guest', { type: 'mark', what: 'on' });
  await w.settle();
  w.wait(DAY);
  await w.open('host', phone); await w.open('guest', his); await w.meet(); // and the other way round
  assert.deepEqual([list(w.host), list(w.guest)], ['0a 1b 0phone 1on', '0a 1b 0phone 1on']);
});

test('a page that falls behind does not write over the newer game of the same browser', async () => {
  const { w, mine } = await evening(), old = w.host.session;
  delete w.host; // it stays open, asleep
  await w.open('host', mine); await w.meet();
  await w.act('host', { type: 'mark', what: 'new' });
  await w.settle();
  const text = mine[roomKey('r')];
  old.flush(); old.close();
  assert.equal(mine[roomKey('r')], text);
});

test('closed on purpose: both forget it, and the copy of a friend who was not there does not bring it back', async () => {
  const { w, mine, his } = await evening();
  w.guest.session.close(); delete w.guest;
  const { stamp } = w.host.session;
  w.host.session.leave();
  assert.equal(mine[roomKey('r')], undefined);
  assert.ok(his[copyKey('r')]);
  delete w.host;
  await w.open('host', mine, { floor: stamp }); await w.open('guest', his); await w.meet();
  assert.deepEqual([w.host.session.match, w.guest.session.match], [null, null]);
  await w.start(); await w.act('host', { type: 'mark', what: 'fresh' }); await w.settle();
  assert.equal(list(w.guest), '0fresh');
  assert.ok(stampOf(his, copyKey('r')) > stamp);
  w.host.session.leave(); await w.run(); // this time he is there
  assert.equal(w.guest.left, true);
  assert.deepEqual([mine[roomKey('r')], his[copyKey('r')]], [undefined, undefined]);
});

test('the site was updated between two evenings: a clean lobby together, no error, and the next game is kept again', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { w, mine, his } = await evening(), next = { protocol: 99 };
  assert.equal(claimOf(his, 'r', 99), 0, 'an old copy is worth nothing');
  for (const [m, h] of [[mine, his], [memoryStorage(), his]]) {
    await w.open('host', m, next); await w.open('guest', h, next); await w.meet();
    assert.deepEqual([w.host.session.match, w.guest.session.match, w.host.session.partnerOnline, w.guest.session.partnerOnline, w.host.versions], [null, null, true, true, 0]);
  }
  await w.start(); await w.act('guest', { type: 'mark', what: 'x' }); await w.settle();
  assert.ok(claimOf(w.host.storage, 'r', 99) > 0 && claimOf(his, 'r', 99) < 0);
  await w.open('host', memoryStorage(), next); await w.meet();
  assert.equal(list(w.host), '1x');
  assert.equal(errors.mock.callCount(), 0);
});

test('the game lives as long as the link: thirty days, for both', async () => {
  for (const [days, stays] of [[29, true], [31, false]]) {
    const { w, mine, his } = await evening();
    for (const role of ['host', 'guest']) { w[role].session.close(); delete w[role]; }
    w.wait(days * DAY);
    for (const s of [mine, his]) purgeSnapshots(s, w.time);
    assert.deepEqual([!!mine[roomKey('r')], !!his[copyKey('r')]], [stays, stays], `${days} days`);
    await w.open('host', mine); await w.open('guest', his); await w.meet();
    assert.equal(list(w.host), stays ? '0a 1b' : undefined);
    assert.equal(list(w.guest), stays ? '0a 1b' : undefined);
  }
  assert.equal(KEEP_MS, 30 * DAY);
});

test('the storage is full: the oldest rooms go first, never the open one, and nothing else is touched', () => {
  const s = memoryStorage(1000), text = (at, n = 300) => JSON.stringify({ stamp: START, at, x: 'x'.repeat(n) });
  s.setItem('mp:profile', 'me');
  s.setItem(roomKey('old'), text(1)); s.setItem(copyKey('r'), text(2)); s.setItem(copyKey('newer'), text(3, 100));
  assert.equal(store(s, roomKey('r'), text(4)), true);
  assert.deepEqual(Object.keys(s).sort(), ['mp:copy:newer', 'mp:copy:r', 'mp:profile', 'mp:room:r']);
  assert.equal(store(s, roomKey('r'), text(5, 5000)), false, 'too large for this browser: the game goes on, it is just not stored');
  assert.deepEqual([s[roomKey('r')], s['mp:profile']], [text(4), 'me']);
  const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.equal(store(blocked, roomKey('r'), 'x'), false);
  assert.deepEqual([stampOf(blocked, roomKey('r')), claimOf(blocked, 'r'), readStored(blocked, roomKey('r'))], [0, 0, null]);
});

test('the largest table of all games still fits into a copy: a full wall in Draw and Guess, and eighty guesses that could not be longer', () => {
  let s = drawing.setup({ seed: 'wall', options: { drawings: '16', twists: 'always' }, startingSeat: 0 });
  const act = (action, seat) => { s = drawing.reduce(s, action, { seat, now: START }); };
  for (let k = 0; k < 16; k++) {
    const { artist } = s;
    act({ type: 'pick', deal: s.deal, card: 2 }, artist);
    for (let n = 0; n < (k < 15 ? 3 : 80); n++) act({ type: 'guess', d: s.d, text: `${n}${'𠀋'.repeat(200)}` }, 1 - artist); // each of these signs takes four bytes
    if (k < 15) act({ type: 'giveup', d: s.d }, 1 - artist);
  }
  assert.deepEqual([s.wall.length, s.wall[14].best.length, s.guesses.length], [15, 3, 80]);
  assert.ok(scramble(JSON.stringify(s), 'r').length + 2500 < COPY_LIMIT, 'with the names, the options and the numbers around it');
});

test('a table that is too large for a copy: the guest keeps the last one that was not, until one fits again', async (t) => {
  const { w, his } = await evening(), kept = stampOf(his, copyKey('r')), warned = t.mock.method(console, 'warn', () => {});
  await w.act('host', { type: 'mark', what: 'x'.repeat(COPY_LIMIT) });
  await w.settle();
  assert.equal(stampOf(his, copyKey('r')), kept);
  assert.equal(warned.mock.callCount(), 1, 'whoever is making a game is told');
  assert.ok(list(w.guest).length > COPY_LIMIT, 'the match itself does not mind');
  await w.act('host', { type: 'end' });
  w.host.session.rematch();
  await w.settle(); await w.settle();
  assert.ok(stampOf(his, copyKey('r')) > kept);
});

test('a damaged or a made-up copy: they play on with what the host has', async (t) => {
  t.mock.method(console, 'error', () => {});
  const good = JSON.parse(unscramble(readStored((await evening()).his, copyKey('r')).s, 'r')), stamp = START + 5e9;
  const bad = {
    'not base64': '%%%', 'no JSON': scramble('{', 'r'), 'another stamp': scramble(JSON.stringify({ ...good, stamp: 5 }), 'r'),
    'an unknown game': scramble(JSON.stringify({ ...good, stamp, match: { ...good.match, game: 'nope' } }), 'r'),
    'a state that does not fit': scramble(JSON.stringify({ ...good, stamp, match: { ...good.match, game: 'cards', state: { hands: 3 } } }), 'r'),
  };
  for (const [name, s] of Object.entries(bad)) {
    const { w, mine, his } = await evening();
    his.setItem(copyKey('r'), JSON.stringify({ ...readStored(his, copyKey('r')), stamp, s }));
    await w.open('host', mine); await w.open('guest', his); await w.meet();
    assert.deepEqual([w.host.session.partnerOnline, w.guest.session.partnerOnline], [true, true], name);
    if (/base|JSON|stamp/.test(name)) assert.equal(list(w.guest), '0a 1b', name);
    else { assert.equal(w.guest.session.match, null, name); await w.start(); }
    await w.act('guest', { type: 'mark', what: 'z' });
    assert.ok(list(w.host).endsWith('1z') && list(w.guest).endsWith('1z'), name);
  }
});

test('a host on a device with another clock goes on with the time of the match', async () => {
  const w = world(), his = memoryStorage(), HOUR = 3_600_000;
  await w.open('host', memoryStorage(), { skew: HOUR }); await w.open('guest', his, { skew: -HOUR });
  await w.meet(); await w.start();
  for (let i = 0; i < 3; i++) { w.wait(300); await new Promise((r) => setTimeout(r, 210)); await w.run(); } // the guest asks for the time
  w.host.session.dispatch({ type: 'mark', what: 'a' });
  assert.equal(w.host.session.state.startedAt, w.time + HOUR);
  await w.run(); await w.settle();
  assert.ok(Math.abs(w.guest.session.now() - (w.time + HOUR)) < 200, 'the guest knows the time of the match');
  await w.open('host', memoryStorage(), { skew: 0 }); await w.meet();
  assert.ok(Math.abs(w.host.session.now() - (w.time + HOUR)) < 200, `${w.host.session.now() - w.time - HOUR} ms off`);
  await w.settle();
  await w.open('host', w.host.storage, { skew: 0 });
  assert.ok(Math.abs(w.host.session.now() - (w.time + HOUR)) < 200, 'also after a refresh');
});

test('whoever only looks in keeps no copy, and neither does the host\'s own second tab', async () => {
  const { w, mine } = await evening(), stranger = memoryStorage();
  await w.open('guest', stranger); await w.meet();
  await w.act('host', { type: 'mark', what: 'c' }); await w.settle();
  assert.equal(list(w.guest), '0a 1b 0c');
  assert.equal(stranger[copyKey('r')], undefined, 'he has done nothing yet');
  await w.act('guest', { type: 'mark', what: 'd' }); await w.settle();
  assert.equal(stampOf(stranger, copyKey('r')), stampOf(mine, roomKey('r')));

  await w.open('guest', mine, { home: 'h' }); await w.meet();
  await w.act('guest', { type: 'mark', what: 'e' }); await w.settle();
  assert.deepEqual([list(w.host), mine[copyKey('r')]], ['0a 1b 0c 1d 1e', undefined]);
});

test('the match is over or they are back in the lobby: that is kept too', async () => {
  const { w, his } = await evening();
  w.host.session.toLobby(); w.host.session.setOptions('marks', { size: 8 }); await w.settle();
  await w.open('host', memoryStorage()); await w.meet();
  assert.deepEqual([w.host.session.match, w.guest.session.match, w.host.session.lobby.game, w.host.session.lobby.options.marks.size], [null, null, 'marks', 8]);
  await w.start(); await w.act('guest', { type: 'end' }); await w.settle();
  await w.open('host', memoryStorage()); await w.open('guest', his); await w.meet();
  assert.deepEqual([w.host.session.match.over, w.guest.session.match.over, w.host.session.match.options.size], [true, true, 8]);
});

test('the claim: whoever was the guest in the newest game stays the guest', () => {
  const s = memoryStorage(), put = (key, stamp, protocol = 8) => s.setItem(key, JSON.stringify({ stamp, at: 1, protocol }));
  assert.equal(claimOf(s, 'r', 8), 0);
  put(roomKey('r'), 5000); assert.equal(claimOf(s, 'r', 8), 5000);
  put(copyKey('r'), 7000); assert.equal(claimOf(s, 'r', 8), -7000);
  put(roomKey('r'), 7000); assert.equal(claimOf(s, 'r', 8), 7000);
  put(roomKey('r'), 9000, 7); assert.equal(claimOf(s, 'r', 8), -7000);
  s.setItem(copyKey('r'), 'nonsense'); assert.equal(claimOf(s, 'r', 8), 0);
});
