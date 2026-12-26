// Coming back to a game from anywhere: what each browser keeps of a room, and whose game counts. Virtual time, one storage per browser, see world.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEEP, createShelf, purgeCopies } from '../../js/core/copy.js';
import * as drawing from '../../js/games/drawguess/logic.js';
import * as hanabiLogic from '../../js/games/hanabi/logic.js';
import { discord, memoryStorage, noStorage, world } from './world.mjs';

const DAY = 24 * 60 * 60 * 1000, KEY = 'mp:room:r';

/** Marks on a sheet, everybody sees everything. `startedAt` shows whose clock the match runs on. */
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
/** Nobody has to see the whole state, and it can be of any size. */
const heap = { ...marks, id: 'heap', predict: false, logic: { ...marks.logic, view: (s, seat) => ({ last: s.last, mine: s.list.filter(([x]) => x === seat).length }) } };
const DEFS = { marks, cards, heap }, GAMES = { gameIds: Object.keys(DEFS), seatsOf: () => [2, 2], loadGame: async (id) => DEFS[id] };
const NOBODY = { profile: { name: '', color: null, flag: null } };

/** Two people. `open(name, storage)` is a page in the browser with that storage, and whoever is not in their own browser is nobody the room knows. */
function room() {
  const w = world(), ids = new Map();
  Object.assign(w, { mine: memoryStorage(), his: memoryStorage() });
  w.enter = (name, storage, extra = {}) => {
    const own = storage === { Ana: w.mine, Ben: w.his }[name];
    if (!ids.has(storage)) ids.set(storage, own ? name : `browser${ids.size}`);
    const p = w.open(name, { storage, ...GAMES, pid: ids.get(storage), wanted: Number(name !== 'Ana'), ...(own ? {} : NOBODY), ...extra });
    p.session.on('identity', (pid) => ids.set(storage, pid));
    return p;
  };
  w.play = async (game) => { const [a] = w.pages; a.session.pick(game); a.session.start(); await w.run(1500); };
  return w;
}
const act = async (w, p, action) => { p.session.dispatch(action); await w.run(500); };
/** They play in their own browsers and stop: the pages are closed. */
async function evening(game = 'marks', { stay = false, ...extra } = {}) {
  const w = room(), ana = w.enter('Ana', w.mine, extra); await w.run(500);
  const ben = w.enter('Ben', w.his, extra); await w.run(3000);
  await w.play(game);
  if (game !== 'cards') { await act(w, ana, { type: 'mark', what: 'a' }); await act(w, ben, { type: 'mark', what: 'b' }); }
  w.was = [ana.session.state, ben.session.state];
  if (!stay) { w.close(ana); await w.run(100); w.close(ben); await w.run(60_000); }
  return { w, ana, ben, mine: w.mine, his: w.his };
}
/** Both open the link, in these browsers. */
async function meet(w, a, b, extra) { const ana = w.enter('Ana', a, extra); await w.run(700); const ben = w.enter('Ben', b, extra); await w.run(6000); return [ana, ben]; }
const list = (p) => p.session.state?.list.map(([seat, what]) => `${seat}${what}`).join(' ');
const stored = (s) => createShelf(s, 'r').read();
const stamp = (s) => stored(s)?.at ?? 0;
const names = (p) => p.session.players.map((x) => x.name);
const seats = (...pages) => pages.map((p) => p.session.seat);

test('everybody keeps the whole game, and nothing is sent or written anew when nothing has changed', async () => {
  const { w, ana, mine, his } = await evening('marks', { stay: true });
  assert.deepEqual([stored(mine).match.state, stamp(mine)], [stored(his).match.state, stamp(his)]);
  const from = w.wire.length, at = stamp(his);
  await w.run(60_000);
  assert.deepEqual([...new Set(w.wire.slice(from).map((m) => JSON.parse(m.text).t))].sort(), ['ping', 'pong']);
  ana.session.setProfile({ name: 'Anna', color: null, flag: null }); await w.run(1000);
  assert.deepEqual([stamp(his), stored(his).people[0].name], [at, 'Anna'], 'a new name is no other game');
  await act(w, ana, { type: 'mark', what: 'c' });
  assert.ok(stamp(his) > at && stamp(his) === stamp(mine));
});

test('nobody can read the hidden cards by accident: neither in the storage nor on the screen', async () => {
  const { w, ana, ben, mine, his } = await evening('cards', { stay: true });
  const { hands, deck } = stored(mine).match.state;
  assert.ok(hands[1].length && deck.length);
  const all = [...hands.flat(), ...deck].map((c) => JSON.stringify(c));
  for (const s of [mine, his]) for (const card of all) assert.ok(!s.getItem(KEY).includes(card), card);
  for (const [seat, p] of [ana, ben].entries()) for (const card of hands[seat]) assert.ok(!JSON.stringify([p.updates, p.session.state, p.session.match]).includes(JSON.stringify(card)), `seat ${seat} sees ${JSON.stringify(card)}`);
  const s = memoryStorage(), write = (code, state) => { createShelf(s, code).write({ at: 1, protocol: 1, match: { state } }, true); return JSON.parse(s.getItem(`mp:room:${code}`)).match.state; };
  assert.notEqual(write('r', { x: 'Zoë 🂡 "x"' }), write('q', { x: 'Zoë 🂡 "x"' }));
  assert.deepEqual(createShelf(s, 'r').read().match.state, { x: 'Zoë 🂡 "x"' });
  assert.equal(w.wire.filter((m) => /"t":"copy"/.test(m.text)).length, 0, 'whoever has seen it all does not have to be sent a copy');
});

test('whoever made the room comes back in another browser: the same game, the same sides, the same name', async () => {
  for (const game of ['marks', 'cards']) {
    const { w, his } = await evening(game), phone = memoryStorage();
    await w.run(3 * DAY);
    const [ana, ben] = await meet(w, phone, his);
    assert.deepEqual([ana.session.state, ben.session.state], w.was, game);
    assert.deepEqual([seats(ana, ben), names(ana), names(ben)], [[0, 1], ['Ana', 'Ben'], ['Ana', 'Ben']]);
    if (game === 'cards') assert.ok(ben.session.state.hands[1].every((c) => !c.suit && !c.rank), 'my own cards are still hidden from me');
    else { await act(w, ben, { type: 'mark', what: 'c' }); assert.deepEqual([list(ana), list(ben)], ['0a 1b 1c', '0a 1b 1c']); }
    assert.equal(stamp(phone), stamp(his), 'from now on this browser has it too');
  }
});

test('the other one comes back in another browser and keeps his name. When he has left for good, the next one is somebody new', async () => {
  const { w, ana, ben } = await evening('marks', { stay: true });
  w.close(ben); await w.run(8000);
  let next = w.enter('Ben', memoryStorage()); await w.run(6000);
  assert.deepEqual([list(next), names(ana), names(next)], ['0a 1b', ['Ana', 'Ben'], ['Ana', 'Ben']]);
  w.online(next, false); await w.run(30_000); w.online(next, true); await w.run(5000); // the line drops
  assert.deepEqual(names(ana), ['Ana', 'Ben']);
  next.session.setProfile({ name: 'Benno', color: null, flag: null }); await w.run(1000);
  assert.deepEqual([names(ana), names(next)], [['Ana', 'Benno'], ['Ana', 'Benno']]);
  next.session.leave(); await w.run(10_000);
  next = w.enter('Ben', memoryStorage()); await w.run(6000);
  assert.deepEqual([names(ana), names(next)], [['Ana', 'Player 2'], ['Ana', 'Player 2']]);
});

test('his page stays open while the one who ran the room changes the browser: its board stays, and a move made meanwhile counts once', async () => {
  const { w, ana, ben } = await evening('marks', { stay: true });
  assert.ok(ana.session.isHost);
  w.close(ana); await w.run(300);
  await act(w, ben, { type: 'mark', what: 'late' }); // nobody hears that
  const { length } = ben.mounts;
  await w.run(9000);
  const phone = w.enter('Ana', memoryStorage()); await w.run(6000);
  assert.deepEqual([list(phone), list(ben), seats(phone, ben)], ['0a 1b 1late', '0a 1b 1late', [0, 1]]);
  assert.equal(ben.mounts.length, length, 'the board was not built again');
  w.online(phone, false); await w.run(20_000); w.online(phone, true); await w.run(6000); // the line drops once more
  assert.deepEqual([list(phone), list(ben)], ['0a 1b 1late', '0a 1b 1late']);
});

test('the old browser of one of them is opened again: the game that both played on counts, also after moves made there alone', async () => {
  const { w, mine, his } = await evening(), phone = memoryStorage();
  let [ana, ben] = await meet(w, phone, his);
  await act(w, ana, { type: 'mark', what: 'phone' });
  w.close(ana); w.close(ben); await w.run(DAY);
  ana = w.enter('Ana', mine); await w.run(5000);
  assert.equal(list(ana), '0a 1b');
  await act(w, ana, { type: 'mark', what: 'alone' });
  assert.equal(list(ana), '0a 1b 0alone');
  ben = w.enter('Ben', his); await w.run(6000);
  assert.deepEqual([list(ana), list(ben)], ['0a 1b 0phone', '0a 1b 0phone']);
  await act(w, ben, { type: 'mark', what: 'on' });
  w.close(ana); w.close(ben); await w.run(DAY);
  [ana, ben] = await meet(w, phone, his); // and the other way round
  assert.deepEqual([list(ana), list(ben)], ['0a 1b 0phone 1on', '0a 1b 0phone 1on']);
});

test('a page that falls behind does not write over the newer game of the same browser', async () => {
  const { w, ana, mine } = await evening('marks', { stay: true });
  w.freeze(ana); await w.run(20_000);
  const tab = w.enter('Ana', mine); await w.run(6000);
  await act(w, tab, { type: 'mark', what: 'new' });
  const text = JSON.stringify(stored(mine).match);
  ana.session.flush(); ana.session.close(); await w.run(1000);
  assert.equal(JSON.stringify(stored(mine).match), text);
});

test('left on purpose: the match is over for both, and the copy of a friend who was not there does not bring it back', async () => {
  const { w, ana, ben, mine, his } = await evening('marks', { stay: true });
  w.close(ben); await w.run(8000);
  ana.session.leave(); await w.run(60_000);
  assert.deepEqual([stored(mine).match, stored(his).match.state.list.length], [null, 2], 'he still has it');
  let [a, b] = await meet(w, mine, his);
  assert.deepEqual([a.session.match, b.session.match], [null, null]);
  await w.play('marks'); await act(w, a, { type: 'mark', what: 'fresh' });
  assert.equal(list(b), '0fresh');
  a.session.leave(); await w.run(2000); // this time he is there
  assert.deepEqual([b.log.at(-1), b.session.match, stored(his).match], [['left', { place: 0, name: 'Ana' }], null, null]);
  b.session.close(); await w.run(1000);
  [a, b] = await meet(w, mine, his);
  assert.deepEqual([a.session.match, b.session.match, a.session.partnerOnline], [null, null, true], 'the link still brings them together');
});

test('the site was updated between two evenings: a clean lobby together, no error, and the next game is kept again', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { w, mine, his } = await evening(), next = { protocol: 9999 };
  for (const m of [mine, memoryStorage()]) {
    const [a, b] = await meet(w, m, his, next);
    assert.deepEqual([a.session.match, b.session.match, a.session.partnerOnline, b.session.partnerOnline, a.log.filter(([k]) => k === 'version').length], [null, null, true, true, 0]);
    w.close(a); w.close(b); await w.run(20_000);
  }
  const [a, b] = await meet(w, mine, his, next);
  await w.play('marks'); await act(w, b, { type: 'mark', what: 'x' });
  w.close(a); w.close(b); await w.run(20_000);
  const [c] = await meet(w, memoryStorage(), his, next);
  assert.equal(list(c), '1x');
  assert.equal(errors.mock.callCount(), 0);
});

test('the game lives as long as the link: thirty days, for both', async () => {
  for (const [days, stays] of [[29, true], [31, false]]) {
    const { w, mine, his } = await evening();
    await w.run(days * DAY);
    for (const s of [mine, his]) purgeCopies(s, w.time);
    assert.deepEqual([!!mine[KEY], !!his[KEY]], [stays, stays], `${days} days`);
    const [ana, ben] = await meet(w, mine, his);
    assert.deepEqual([list(ana), list(ben)], stays ? ['0a 1b', '0a 1b'] : [undefined, undefined]);
  }
  assert.equal(KEEP.ms, 30 * DAY);
});

test('the storage is full: the oldest rooms go first, never the open one, and nothing else is touched', async () => {
  const s = memoryStorage(1000), copy = (kept, n = 300) => ({ at: 5, protocol: 1, kept, x: 'x'.repeat(n) }), put = (code, c) => s.setItem(`mp:room:${code}`, JSON.stringify(c));
  s.setItem('mp:profile', 'me');
  put('old', copy(1)); put('newer', copy(3, 100)); s.setItem('mp:copy:q', JSON.stringify({ stamp: 9, at: 9, protocol: 10, s: 'x'.repeat(200) })); // of the version before
  createShelf(s, 'r').write({ ...copy(4), at: 1 });
  assert.deepEqual(Object.keys(s).sort(), ['mp:profile', 'mp:room:newer', 'mp:room:old', 'mp:room:r']);
  createShelf(s, 'r').write({ ...copy(5, 600), at: 2 });
  assert.deepEqual(Object.keys(s).sort(), ['mp:profile', 'mp:room:newer', 'mp:room:r']);
  createShelf(s, 'r').write({ ...copy(6, 5000), at: 3 });
  assert.deepEqual([createShelf(s, 'r').read().at, s['mp:profile']], [2, 'me'], 'too large for this browser: the game goes on, it is just not stored');
  // That is all there is to it when nothing can be stored
  const w = room(), full = memoryStorage(10), a = w.enter('Ana', full), b = w.enter('Ben', noStorage); await w.run(4000);
  await w.play('marks'); await act(w, a, { type: 'mark', what: 'a' });
  assert.deepEqual([list(b), Object.keys(full)], ['0a', []]);
});

test('the largest table of all games goes on in another browser: a full wall in Draw and Guess, and eighty guesses that could not be longer', async () => {
  let s = drawing.setup({ seed: 'wall', options: { drawings: '16', twists: 'always' }, startingSeat: 0 });
  const draw = (action, seat) => { s = drawing.reduce(s, action, { seat, now: 1_700_000_000_000 }); };
  for (let k = 0; k < 16; k++) {
    const { artist } = s;
    draw({ type: 'pick', deal: s.deal, card: 2 }, artist);
    for (let n = 0; n < (k < 15 ? 3 : 80); n++) draw({ type: 'guess', d: s.d, text: `${n}${'𠀋'.repeat(200)}` }, 1 - artist); // each of these signs takes four bytes
    if (k < 15) draw({ type: 'giveup', d: s.d }, 1 - artist);
  }
  assert.deepEqual([s.wall.length, s.wall[14].best.length, s.guesses.length], [15, 3, 80]);
  const wall = { id: 'wall', predict: false, options: [], logic: { ...drawing, setup: () => s } }, more = { gameIds: ['wall'], loadGame: async () => wall };
  const { w, his } = await evening('wall', more);
  const [ana, ben] = await meet(w, memoryStorage(), his, more);
  assert.deepEqual([ana.session.state, ben.session.state], w.was);
  assert.ok(ana.session.match && his.getItem(KEY).length < 70_000, `${his.getItem(KEY).length} characters`);
});

test('no table is too large to be kept: whoever comes back in another browser has it, however long it is', async () => {
  for (const game of ['marks', 'heap']) {
    const { w, ana, ben, his } = await evening(game, { stay: true });
    for (let i = 0; i < 4; i++) await act(w, i % 2 ? ben : ana, { type: 'mark', what: `${i}`.repeat(60_000) });
    w.close(ana); w.close(ben); await w.run(DAY);
    const phone = memoryStorage(), [a, b] = await meet(w, phone, his);
    await act(w, a, { type: 'end' });
    assert.deepEqual([stored(phone).match.state.list.map(([, what]) => what.length), a.session.match.over, b.session.match.over], [[1, 1, 60_000, 60_000, 60_000, 60_000], true, true], game);
  }
});

test('a damaged or a made-up copy: they play on with what the other one has', async (t) => {
  t.mock.method(console, 'error', () => {});
  const ahead = 5e6, bad = {
    'not base64': (c) => ({ ...c, at: c.at + ahead, match: { ...c.match, state: '%%%' } }), 'no copy': () => 'junk', 'years ahead': (c) => ({ ...c, at: c.at + 5e12, match: { ...c.match, state: 5 } }),
    'an unknown game': (c) => ({ ...c, at: c.at + ahead, match: { ...c.match, game: 'nope' } }), 'a state that does not fit': (c) => ({ ...c, at: c.at + ahead, match: { ...c.match, game: 'cards', state: { hands: 3 } } }),
    'seats that do not exist': (c) => ({ ...c, at: c.at + ahead, match: { ...c.match, seats: [0, 9] } }),
  };
  for (const [name, spoil] of Object.entries(bad)) {
    for (const who of ['mine', 'his']) {
      const { w, mine, his } = await evening(), copy = JSON.parse(w[who].getItem(KEY));
      w[who].setItem(KEY, JSON.stringify(spoil(copy)));
      const [ana, ben] = await meet(w, mine, his);
      assert.deepEqual([list(ana), list(ben), discord(w.pages)], ['0a 1b', '0a 1b', ''], `${name}, ${who}`);
      await act(w, ben, { type: 'mark', what: 'z' });
      assert.deepEqual([list(ana), list(ben)], ['0a 1b 1z', '0a 1b 1z'], name);
      assert.equal(stored(w[who]).match.state.list.length, 3, `${name}: from now on that browser has the good one`);
    }
  }
});

test('whoever goes on with the room on a device with another clock goes on with the time of the match', async () => {
  const HOUR = 3_600_000, w = room(), a = w.enter('Ana', w.mine, { skew: HOUR, first: true }); await w.run(500);
  const b = w.enter('Ben', w.his, { skew: -HOUR }); await w.run(4000);
  await w.play('marks'); await act(w, a, { type: 'mark', what: 'a' });
  const off = (p) => Math.abs(p.session.now() - (w.time + HOUR));
  assert.ok(Math.abs(a.session.state.startedAt - w.time - HOUR) < 1000);
  assert.ok(off(b) < 200, 'the other one knows the time of the match');
  w.close(a); await w.run(20_000);
  const phone = memoryStorage(); let next = w.enter('Ana', phone, { skew: 0, first: true }); await w.run(8000);
  assert.ok(next.session.isHost && off(next) < 200 && off(b) < 200, `${off(next)} ms off`);
  w.close(next); w.close(b); await w.run(DAY);
  next = w.enter('Ana', phone, { skew: 0 }); await w.run(5000);
  assert.ok(off(next) < 200, 'also after a refresh');
});

test('whoever only looks in has no part in it: neither their copy nor a second tab of my own browser gets a seat', async () => {
  const { w, ana, ben, mine, his } = await evening('marks', { stay: true }), other = memoryStorage();
  const cem = w.enter('Cem', other); await w.run(6000);
  assert.deepEqual([cem.session.seat, seats(ana, ben)], [null, [0, 1]]);
  const tab = w.enter('Ben', his); await w.run(3000);
  assert.deepEqual([seats(ana, tab), ben.session.status.phase, ana.session.people.filter(Boolean).length], [[0, 1], 'moved', 3]);
  for (const p of [ana, ben, tab, cem]) w.close(p);
  await w.run(DAY);
  const again = w.enter('Cem', other); await w.run(8000); // the first one to come back is the one who only looked
  const [a, b] = await meet(w, mine, his);
  assert.deepEqual([seats(a, b), again.session.seat, list(a), list(b)], [[0, 1], null, '0a 1b', '0a 1b']);
  await act(w, b, { type: 'mark', what: 'c' });
  assert.equal(list(a), '0a 1b 1c');
});

test('the match is over or they are back in the lobby: that is kept too', async () => {
  const { w, ana, ben, his } = await evening('marks', { stay: true });
  ana.session.toLobby(); await w.run(500); ana.session.setOptions('marks', { size: 8 }); await w.run(1000);
  w.close(ana); w.close(ben); await w.run(20_000);
  let [a, b] = await meet(w, memoryStorage(), his);
  assert.deepEqual([a.session.match, b.session.match, a.session.lobby.game, a.session.lobby.options.marks.size], [null, null, 'marks', 8]);
  await w.play('marks'); await act(w, b, { type: 'end' });
  w.close(a); w.close(b); await w.run(20_000);
  [a, b] = await meet(w, memoryStorage(), his);
  assert.deepEqual([a.session.match.over, b.session.match.over, a.session.match.options.size], [true, true, 8]);
});

test('the seats: whoever had the second seat in the newest game has it again, whichever browser comes first', async () => {
  for (const [first, second] of [['Ana', 'Ben'], ['Ben', 'Ana']]) {
    const { w, mine, his } = await evening(), store = { Ana: mine, Ben: his };
    // An evening later they play in the browser that was his, and he made that room: nothing about who made it matters.
    const [ana, ben] = await meet(w, mine, his, { wanted: 1 });
    await act(w, ben, { type: 'mark', what: 'c' });
    w.close(ana); w.close(ben); await w.run(DAY);
    const one = w.enter(first, store[first]); await w.run(20_000);
    const two = w.enter(second, store[second]); await w.run(6000);
    assert.deepEqual([seats(...(first === 'Ana' ? [one, two] : [two, one])), list(one), list(two)], [[0, 1], '0a 1b 1c', '0a 1b 1c']);
  }
});
