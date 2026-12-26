// Who runs a room, and who gets which seat: the whole way from the relay to the session. Whole pages (connection, session and the copy in the browser)
// meet over brokers that live in this file, in virtual time: a minute takes no time, and a busy computer changes nothing. All of it runs side by side.
// The finer points of the session, with thousands of random rooms, are in rooms.test.mjs.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { after, describe, it } from 'node:test';
import { PROTOCOL } from '../../js/config.js';
import { createSession } from '../../js/core/session.js';
import { DEFS, SEATS, discord, memoryStorage } from './world.mjs';

// ---------------------------------------------------------------- time

const real = { turn: setImmediate };
const START = Date.now(), timers = new Map();
const owner = new AsyncLocalStorage(); // the page that something belongs to: a timer, a socket and all that follows from them
let now = 0, count = 0, busy = 0, over = false; // busy: keys are derived in threads of their own, and time stands still until that is done
const plan = (fn, ms, every) => { const page = owner.getStore(); timers.set(++count, { at: now + Math.max(1, ms || 0), fn: () => owner.run(page, fn), every, page }); return count; };
globalThis.setTimeout = (fn, ms, ...args) => plan(() => fn(...args), ms);
globalThis.setInterval = (fn, ms) => plan(fn, ms, ms);
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
Date.now = () => START + now;
performance.now = () => now;
const { subtle } = crypto, replace = (name, value) => Object.defineProperty(subtle, name, { configurable: true, value });
for (const name of ['deriveBits', 'deriveKey', 'importKey']) {
  const does = subtle[name];
  replace(name, (how, ...rest) => { busy++; return does.call(subtle, how.iterations ? { ...how, iterations: 1 } : how, ...rest).finally(() => { busy--; }); });
}
// Encryption and packing have their own tests (net-wire). Here they would only cost time
replace('encrypt', async (how, key, bytes) => { const out = new Uint8Array(bytes.length + 16); out.set(bytes); return out; });
replace('decrypt', async (how, key, bytes) => bytes.slice(0, -16));
globalThis.CompressionStream = undefined;
const { createBrokers } = await import('../../js/core/net/brokers.js'), { MQTT_BROKERS, TIMING } = await import('../../js/core/net/config.js');
const { createTransport } = await import('../../js/core/net/connection.js'), { deriveSecrets, seal, unseal } = await import('../../js/core/net/crypto.js');
const { createParser, encodePublish } = await import('../../js/core/net/mqtt.js');

const turn = () => new Promise((ok) => real.turn(ok));
async function drive() {
  while (!over) {
    do { await turn(); await turn(); } while (busy);
    let next = null;
    for (const [id, t] of timers) if (!next || t.at < next[1].at) next = [id, t];
    if (!next) continue;
    const [id, t] = next;
    now = Math.max(now, t.at);
    if (t.every && !t.page?.asleep) t.at = now + t.every; else timers.delete(id);
    if (t.page?.asleep) { t.page.held.push([id, t]); continue; }
    try { t.fn(); } catch (err) { console.error(err); }
  }
}
drive();
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------------------------------------------------------------- brokers

const online = new Set(), outside = (fn, ms) => owner.run(undefined, () => setTimeout(fn, ms)); // what is on its way belongs to nobody
class FakeSocket {
  constructor(url) {
    Object.assign(this, { url, readyState: 0, topics: new Set(), page: owner.getStore() });
    if (!/mqtt/.test(url)) return; // the backup relays are not reachable here
    this.page?.sockets?.push(this);
    outside(() => { if (this.readyState) return; this.readyState = 1; online.add(this); this.says('onopen'); }, 3);
    this.parse = createParser((type, body) => {
      const name = (at) => { const n = (body[at] << 8) | body[at + 1]; return [Buffer.from(body.subarray(at + 2, at + 2 + n)).toString(), at + 2 + n]; };
      if (type === 1) this.arrive(new Uint8Array([0x20, 2, 0, 0]));
      if (type === 12) this.arrive(new Uint8Array([0xd0, 0]));
      if (type === 8) { let n = 0; for (let at = 2; at < body.length; n++) { const [topic, end] = name(at); this.topics.add(topic); at = end + 1; } this.arrive(new Uint8Array([0x90, 2 + n, body[0], body[1], ...Array(n).fill(0)])); }
      if (type === 10) this.topics.delete(name(2)[0]);
      if (type === 3) { const [topic, end] = name(0), bytes = encodePublish(topic, body.slice(end)); for (const s of online) if (s.url === this.url && s.topics.has(topic)) s.arrive(bytes); }
    });
  }
  says(what, event) { owner.run(this.page, () => this[what]?.(event)); }
  arrive(bytes) { outside(() => { if (this.readyState === 1 && !this.page?.cut) this.says('onmessage', { data: bytes.slice().buffer }); }, 4); }
  send(bytes) { if (this.readyState === 1 && !this.page?.cut) this.parse(new Uint8Array(bytes)); }
  close() { this.readyState = 3; online.delete(this); }
}
globalThis.WebSocket = FakeSocket;
after(() => { over = true; });

// ---------------------------------------------------------------- people, browsers, pages

let rooms = 0, browsers = 0;
/** Somebody in a browser of theirs. Without a name it is one in which they have never been here. */
const browser = (name = '', more = {}) => ({ name, pid: `person${++browsers}`, storage: memoryStorage(), ...more });

/** A test with rooms of its own. `room()` returns open(browser, options) for one page. `cut` loses everything on its way in and out, and `asleep` stops its clocks as well, like a phone does. */
const scene = (play) => async () => {
  const pages = [];
  const room = () => {
    const code = `room${++rooms}`;
    const open = (who, { skew = 0, me = undefined, ...extra } = {}) => { // me: the id of the page. Of two the smaller one names the pairing
      const page = { who, open: true, cut: false, asleep: false, held: [], sockets: [], state: null, matches: 0, versions: 0, get frozen() { return page.cut; } };
      owner.run(page, () => {
        const transport = page.transport = createTransport({ room: code, me, mode: 'relay' });
        page.id = `${who.name || 'somebody'} (${transport.me})`;
        page.session = createSession({
          transport, room: code, pid: who.pid, wanted: who.name === 'Ana' ? 0 : 1, profile: { name: who.name, color: null, flag: null }, storage: who.storage,
          gameIds: Object.keys(DEFS), seatsOf: (id) => SEATS[id], loadGame: async (id) => DEFS[id], clock: () => Date.now() + skew, ...extra,
        });
      });
      page.session.on('identity', (pid) => { who.pid = pid; });
      page.session.on('state', (state) => { page.state = state; });
      page.session.on('match', () => { page.matches++; });
      page.session.on('version', () => { page.versions++; });
      page.close = () => { if (page.open) { page.open = page.asleep = false; owner.run(page, () => page.session.close()); } };
      page.sleep = () => { page.asleep = page.cut = true; };
      page.wake = () => {
        page.asleep = page.cut = false;
        for (const s of page.sockets.splice(0)) if (s.readyState === 1) { s.close(); s.says('onclose'); } // that line is long dead
        for (const [id, t] of page.held.splice(0)) timers.set(id, { ...t, at: now + 1 });
      };
      pages.push(page);
      return page;
    };
    open.pages = () => pages.filter((p) => p.open && p.session?.room === code);
    /** A page from before a room was for four. It knows two roles, and each has a topic of its own. */
    open.old = async (role) => {
      const { key, toHost, toGuest } = await deriveSecrets(code), f = `old${role}${code}`, page = { got: [], close() { clearInterval(calls); lines.close(); } };
      const mine = role === 'host' ? toHost : toGuest, theirs = role === 'host' ? toGuest : toHost;
      const lines = createBrokers({ mqtt: MQTT_BROKERS, nostr: [] }, { onOpen() {}, onClose() {} }), say = async (packet) => lines.publish(theirs, await seal(key, JSON.stringify({ f, ...packet })));
      let x = null; // the pairing
      const hello = () => { if (!x) say({ t: 'hello', r: role, c: f, at: START }); }, calls = setInterval(hello, 1000);
      page.leave = () => { clearInterval(calls); return say({ t: 'bye' }); };
      lines.subscribe(mine, async (bytes) => {
        const p = JSON.parse(await unseal(key, bytes));
        if (role === 'host' && p.t === 'hello' && p.r === 'guest' && !x) { x = 'pairing1'; await say({ t: 'welcome', o: p.f, x, c: f, at: START }); }
        if (role === 'guest' && p.t === 'welcome' && p.o === f) x = p.x;
        if (p.t === 'd' && p.x === x) page.got.push(...p.m);
      });
      pages.push(page);
      return page;
    };
    return open;
  };
  try { await play(room); } finally { for (const p of pages) p.close(); }
};

const phase = (page) => page.session.status.phase, seat = (page) => page.session.seat, runs = (...pages) => pages.filter((p) => p.session.isHost).length;
const board = (page) => page.state?.cells.map((c) => c ?? '.').join('').replace(/\.+$/, '') ?? null;
async function until(what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (what()) return true;
  return false;
}
/** They all are in the room, one of them runs it, and they agree about everything. */
const together = (open, ms = 10_000) => until(() => !discord(open.pages()) && open.pages().every((p) => p.session.partnerOnline || phase(p) === 'moved'), ms);
/** Each of them plays a move, and all of them see it: they hear each other. */
async function play(...pages) {
  for (const p of pages) {
    const i = p.state.cells.indexOf(null);
    p.session.dispatch({ type: 'claim', i });
    if (!await until(() => pages.every((q) => q.state.cells[i] === seat(p)), 5000)) return false;
  }
  return true;
}
async function start(open, game = 'claim') {
  const inside = open.pages().filter((p) => p.session.place !== null), [{ session }] = inside;
  session.setOptions(game, { size: 40 });
  session.pick(game); session.start();
  await until(() => inside.every((p) => p.state));
}
/** Two people in the middle of a game, two moves of each. The first one runs the room. */
async function pair(open, [a, b] = [browser('Ana'), browser('Ben')], ids = []) {
  const one = open(a, { me: ids[0] });
  assert.ok(await until(() => runs(one)));
  const two = open(b, { me: ids[1] });
  assert.ok(await together(open));
  await start(open);
  assert.ok(await play(one, two) && await play(one, two));
  assert.deepEqual([runs(one), seat(one), seat(two), board(one)], [1, 0, 1, '0101']);
  return [one, two];
}
/** Both seats are taken, and then somebody opens the link in a browser that nobody knows, and says who they are. */
async function say(open, who, mine) {
  const page = open(who);
  assert.ok(await until(() => page.session.match && page.session.partnerOnline));
  assert.deepEqual([seat(page), page.session.players.map((p) => p.name)], [null, ['Ana', 'Ben']]);
  page.session.claimSeat(mine);
  return page;
}
/** Everybody closes their page. */
async function goHome(open) { for (const p of open.pages()) p.close(); await sleep(60_000); }

// ----------------------------------------------------------------

describe('who runs the room', { concurrency: true }, () => {
  it('two come back at the same time, whoever of them ran it before: exactly one of them does, and the game goes on', scene(async (room) => {
    const ways = [
      ['both in the same browser', (a, b) => [a, b], '0101'],
      ['Ben on his new phone', (a) => [a, browser('Ben')], '0101'],
      ['Ana on her new phone', (a, b) => [browser('Ana'), b], '0101'],
      ['Ana on a phone that does not know her name', (a, b) => [browser(), b], '0101'],
      ['both on new phones', () => [browser('Ana'), browser('Ben')], null], // nobody has a copy
    ];
    await Promise.all(ways.map(async ([how, back, cells]) => {
      const open = room(), [ana, ben] = await pair(open);
      await goHome(open);
      const [a, b] = back(ana.who, ben.who).map((who) => open(who));
      assert.ok(await together(open), `${how}: ${discord(open.pages())}`);
      await sleep(5000);
      assert.equal(runs(a, b), 1, how);
      if (!cells) await start(open);
      assert.deepEqual([seat(a), seat(b), board(a)], [0, 1, cells ?? ''], how);
      assert.ok(await play(a, b), how);
    }));
  }));

  it('three come at the same time: still only one', scene(async (room) => {
    const open = room(), all = [open(browser('Ana')), open(browser('Ben')), open(browser('Cem'))];
    assert.ok(await together(open), discord(open.pages()));
    await sleep(5000);
    assert.equal(runs(...all), 1);
    await start(open);
    assert.ok(await play(...all));
  }));

  it('somebody still has a page from before: it is told that there is a newer one, and disturbs nobody', scene(async (room) => {
    await Promise.all([['guest', true], ['host', true], ['guest', false], ['host', false]].map(async ([role, first]) => {
      const open = room(), old = first ? await open.old(role) : null;
      if (first) await sleep(5000);
      const [ana, ben] = await pair(open), late = old ?? await open.old(role);
      assert.ok(await until(() => late.got.length), `an old ${role} hears nothing`);
      assert.deepEqual(late.got[0], { t: 'version', v: PROTOCOL });
      assert.ok(await play(ana, ben));
      assert.deepEqual([phase(ana), phase(ben), ana.versions, ben.versions], ['connected', 'connected', 0, 0]);
      // Whoever has heard it says so in the lobby, until it is gone. It is silent as soon as it knows, so somebody who comes in later does not hear it.
      const said = () => [ana, ben].map((p) => p.session.status.old);
      assert.ok(said().includes(true), `nobody has heard the old ${role}`);
      late.leave();
      assert.ok(await until(() => !said().includes(true)), `the old ${role} has gone: ${said()}`);
      assert.deepEqual([phase(ana), phase(ben)], ['connected', 'connected']);
    }));
  }));

  it('whoever is alone runs the room, but nobody is here. A second tab of the same browser is nobody else', scene(async (room) => {
    const [here, there] = [room(), room()], me = browser('Ben'), alone = here(browser('Ana')), first = there(me), second = there(me);
    await sleep(35_000);
    assert.deepEqual([runs(alone), phase(alone), alone.session.partnerOnline], [1, 'waiting', false]);
    assert.deepEqual([first, second].map(phase).sort(), ['moved', 'waiting']);
    assert.deepEqual([runs(first, second), ...[first, second].map((p) => p.session.partnerOnline)], [1, false, false]);
  }));

  it('whoever has the newest game opens the link last: it goes on, with the same people on the same seats', scene(async (room) => {
    const open = room(), [ana] = await pair(open);
    await goHome(open);
    const other = open(browser('Cem')), friend = open(browser('Ben')); // on another computer
    assert.ok(await together(open));
    await start(open);
    assert.ok(await play(other, friend));
    other.session.toLobby();
    await sleep(3000);
    const host = open(ana.who);
    assert.ok(await until(() => runs(host, friend, other) === 1 && !discord(open.pages())), discord(open.pages()));
    await sleep(35_000);
    assert.equal(runs(host, friend, other), 1);
    assert.ok([null, '0101'].includes(board(host)));
  }));

  it('whoever runs the room reloads and gets the seat back, although somebody else is at the door: also on a slow phone', scene(async (room) => {
    const open = room(), [first, friend] = await pair(open), other = open(browser('Cem'));
    assert.ok(await together(open));
    assert.equal(seat(other), null);
    first.close();
    await sleep(12_000); // measured: 5 to 9 s
    const again = open(first.who);
    assert.ok(await together(open) && await play(again, friend));
    await sleep(35_000);
    assert.deepEqual([seat(again), seat(friend), seat(other), friend.session.players.map((p) => p.connected)], [0, 1, null, [true, true]]);
  }));

  it('the same with somebody at the door who has never told their name', scene(async (room) => {
    const open = room(), [first, friend] = await pair(open), other = open(browser());
    assert.ok(await together(open));
    first.close();
    await sleep(12_000);
    const again = open(first.who);
    assert.ok(await together(open) && await play(again, friend), discord(open.pages()));
    assert.deepEqual([seat(again), seat(friend), seat(other), other.who.pid === first.who.pid], [0, 1, null, false]);
  }));

  it('whoever runs the room is gone for good: the others go on, very soon after a goodbye and a little later after a dropout. Nothing they do meanwhile is lost', scene(async (room) => {
    await Promise.all([['goodbye', 4000], ['dropout', TIMING.lost + 8000], ['asleep', TIMING.lost + 8000]].map(async ([how, most]) => {
      const open = room(), [ana, ben, cem] = [browser('Ana'), browser('Ben'), browser('Cem')].map((who) => open(who));
      assert.ok(await together(open));
      await start(open);
      assert.ok(await play(ana, ben, cem));
      const all = [ana, ben, cem], host = all.find((p) => p.session.isHost), rest = all.filter((p) => p !== host), gone = Date.now();
      if (how === 'goodbye') host.close(); else if (how === 'dropout') host.cut = true; else host.sleep();
      rest.forEach((p, k) => p.session.dispatch({ type: 'claim', i: 10 + k }));
      assert.ok(await until(() => runs(...rest) === 1 && !discord(rest) && rest.every((p, k) => rest.every((q) => q.state.cells[10 + k] === seat(p))), 60_000), how);
      assert.ok(Date.now() - gone < most, `${how}: ${Date.now() - gone} ms`);
      assert.ok(await play(...rest));
    }));
  }));

  it('an old page that wakes up is told where the game goes on, and disturbs nobody', scene(async (room) => {
    await Promise.all([browser('Ana'), browser()].map(async (phone) => {
      const open = room(), [old, friend] = await pair(open);
      old.sleep();
      assert.ok(await until(() => phase(friend) === 'reconnecting'));
      const next = open(phone);
      assert.ok(await together(open) && await play(next, friend));
      assert.deepEqual([seat(next), seat(friend)], [0, 1]);
      const { matches } = friend;
      await sleep(60_000);
      old.wake();
      assert.ok(await until(() => phase(old) === 'moved'), phase(old));
      assert.ok(await play(next, friend));
      assert.deepEqual([friend.matches, phase(next), seat(next), seat(old)], [matches, 'connected', 0, null], 'the board of the friend was not built anew');
    }));
  }));

  it('a phone sleeps with the page open, also for so long that the other page has given up on it: they go on together, whichever of them names the pairing', scene(async (room) => {
    const ways = [['aaaaaaaaaa', 'zzzzzzzzzz'], ['zzzzzzzzzz', 'aaaaaaaaaa']].flatMap((ids) => [0, 1].flatMap((who) => [20_000, TIMING.forget - 5000, TIMING.forget + 20_000, 600_000].map((ms) => [ids, who, ms])));
    await Promise.all(ways.map(async ([ids, who, ms]) => {
      const open = room(), pages = await pair(open, undefined, ids), how = `${who ? 'the friend' : 'the one who runs the room'} (${ids[who]}) for ${ms / 1000} s`;
      pages[who].sleep();
      await sleep(ms);
      pages[who].wake();
      const woke = Date.now();
      assert.ok(await together(open), `${how}: ${discord(open.pages())}`);
      assert.ok(Date.now() - woke < 3000, `${how}: ${Date.now() - woke} ms`);
      assert.ok(await play(...pages) && await play(...pages), how);
      await sleep(30_000);
      assert.ok(await together(open, 1) && await play(...pages), `${how}: it does not last`);
    }));
  }));

  it('three play, and one of them sleeps for ten minutes: all three go on', scene(async (room) => {
    await Promise.all([['a', 'm', 'z'], ['m', 'a', 'z'], ['z', 'm', 'a']].flatMap((ids) => [0, 1, 2].map(async (who) => {
      const open = room(), all = [];
      for (const [i, name] of ['Ana', 'Ben', 'Cem'].entries()) { all.push(open(browser(name), { me: ids[i].repeat(10) })); await sleep(3000); }
      assert.ok(await together(open));
      await start(open);
      assert.ok(await play(...all));
      all[who].sleep();
      await sleep(300_000);
      const rest = all.filter((p) => p !== all[who]);
      assert.ok(await play(...rest));
      await sleep(300_000);
      all[who].wake();
      assert.ok(await together(open), `${ids}, ${who}: ${discord(open.pages())}`);
      assert.ok(await play(...all), `${ids}, ${who}`);
    })));
  }));

  it('somebody opens the link and goes straight back to the other app: the pairing has a name, but nothing of it was ever confirmed', scene(async (room) => {
    await Promise.all([0, 3, 6].flatMap((more) => [60_000, TIMING.forget + 60_000].map(async (ms) => {
      const open = room(), ana = open(browser('Ana'), { me: 'zzzzzzzzzz' });
      assert.ok(await until(() => runs(ana)));
      const ben = open(browser('Ben'), { me: 'aaaaaaaaaa' });
      while (!ben.transport.links.length) await sleep(1);
      if (more) await sleep(more);
      ben.sleep();
      await sleep(ms);
      ben.wake();
      const woke = Date.now();
      assert.ok(await together(open), `${more} ms, ${ms / 1000} s: ${discord(open.pages())}`);
      assert.ok(Date.now() - woke < 3000, `${more} ms, ${ms / 1000} s: together after ${Date.now() - woke} ms`);
      await start(open);
      assert.ok(await play(ana, ben));
    })));
  }));

  it('that page only reloads: the old one does not jump in. It is gone: the old one goes on', scene(async (room) => {
    const open = room(), [old, friend] = await pair(open), phone = browser('Ana'), first = await say(open, phone, 0);
    assert.ok(await until(() => phase(old) === 'moved' && seat(first) === 0) && await play(first, friend));
    first.close();
    await sleep(8000);
    assert.equal(phase(old), 'moved');
    const again = open(phone);
    assert.ok(await until(() => seat(again) === 0) && await play(again, friend));
    await sleep(35_000);
    assert.deepEqual([phase(old), seat(again)], ['moved', 0]);
    again.close();
    assert.ok(await until(() => phase(old) === 'connected', 30_000) && await play(old, friend), 'the way back');
    assert.equal(board(old), '010101' + '01' + '01');
  }));

  it('two who both ran the room and played on alone: the newer game counts, and both have their seats', scene(async (room) => {
    for (const newer of [0, 1]) {
      const open = room(), pages = await pair(open), last = pages[newer], other = pages[1 - newer];
      for (const p of pages) p.cut = true;
      assert.ok(await until(() => runs(...pages) === 2, 40_000), 'each of them goes on alone');
      other.session.dispatch({ type: 'claim', i: 20 });
      await sleep(5000);
      last.session.dispatch({ type: 'claim', i: 20 }); last.session.dispatch({ type: 'claim', i: 21 });
      await sleep(2000);
      const who = pages.map((p) => { p.close(); return p.who; });
      const [a, b] = who.map((w) => open(w));
      assert.ok(await together(open), discord(open.pages()));
      assert.equal(a.state.cells[21], newer);
      assert.deepEqual([runs(a, b), seat(a), seat(b)], [1, 0, 1]);
      assert.ok(await play(a, b));
      await goHome(open);
    }
  }));

  it('an old page in the background has the newer game, and somebody opens the link elsewhere: the new page has the seat, and the newer game', scene(async (room) => {
    const open = room(), [ana, ben] = await pair(open), phone = browser('Ana'), there = await say(open, phone, 0);
    assert.ok(await until(() => seat(there) === 0));
    there.close(); // the phone has a copy, but the computer goes on
    assert.ok(await until(() => phase(ana) === 'connected', 30_000) && await play(ana, ben) && await play(ana, ben));
    const newest = board(ana);
    ben.close();
    ana.cut = true;
    await sleep(60_000);
    const again = open(phone);
    assert.ok(await until(() => seat(again) === 0));
    assert.equal(board(again), '0101', 'nobody else is here');
    ana.cut = false;
    assert.ok(await until(() => phase(ana) === 'moved' && board(again) === newest), `${phase(ana)} ${board(again)}`);
  }));

  it('"Play here": that page has the seat, the other one is told, and the friend comes along', scene(async (room) => {
    const open = room(), [old, friend] = await pair(open), next = await say(open, browser(), 0);
    assert.ok(await until(() => phase(old) === 'moved' && seat(next) === 0) && await play(next, friend));
    const { newest } = old.session;
    old.close();
    const again = open(old.who, { after: newest });
    assert.ok(await until(() => phase(next) === 'moved' && seat(again) === 0) && await play(again, friend));
    await sleep(35_000);
    assert.deepEqual([phase(next), phase(again), runs(next, again, friend)], ['moved', 'connected', 1]);
  }));

  it('one browser: the newest tab has the seat', scene(async (room) => {
    const open = room(), [old, friend] = await pair(open);
    await sleep(20);
    const tab = open(old.who);
    assert.ok(await until(() => phase(old) === 'moved' && seat(tab) === 0) && await play(tab, friend));
    assert.equal(board(friend), '010101');
  }));
});

describe('whose seat', { concurrency: true }, () => {
  it('tabs of one browser take no place from a friend', scene(async (room) => {
    const open = room(), me = browser('Ana'), tabs = [open(me)];
    for (let i = 0; i < 3; i++) { await sleep(2000); tabs.push(open(me)); }
    await sleep(4000);
    assert.deepEqual(tabs.map(phase), ['moved', 'moved', 'moved', 'waiting']);
    const friend = open(browser('Ben'));
    assert.ok(await until(() => tabs[3].session.partnerOnline && friend.session.partnerOnline));
    assert.deepEqual(friend.session.people.map((x) => x?.name ?? null), ['Ana', 'Ben', null, null]);
    await start(open);
    assert.ok(await play(tabs[3], friend));
  }));

  it('whoever ran the room reloads while somebody else opens the link: the friend keeps the seat, although the other one was quicker', scene(async (room) => {
    await Promise.all([browser('Cem'), browser()].map(async (stranger) => {
      const open = room(), [first, friend] = await pair(open);
      first.close();
      const other = open(stranger);
      await sleep(1000);
      friend.cut = true;
      const again = open(first.who);
      assert.ok(await until(() => again.session.partnerOnline && other.session.partnerOnline));
      await sleep(4000);
      friend.cut = false;
      assert.ok(await until(() => !discord(open.pages()) && seat(friend) === 1 && seat(again) === 0, 30_000) && await play(again, friend), discord(open.pages()));
      assert.equal(seat(other), null);
    }));
  }));

  it('whoever played gets the seat back from somebody who has just come, but not from their own newer page', scene(async (room) => {
    const open = room(), [host, friend] = await pair(open);
    friend.close();
    const stranger = open(browser('Cem'));
    assert.ok(await until(() => stranger.session.partnerOnline));
    await sleep(30_000);
    const back = open(friend.who);
    assert.ok(await until(() => seat(back) === 1 && seat(host) === 0) && await play(host, back));
    assert.equal(seat(stranger), null);

    const there = room(), [leader, asleep] = await pair(there);
    asleep.cut = true;
    assert.ok(await until(() => phase(leader) === 'reconnecting'));
    const phone = there(browser()); // the same person, but nobody knows that
    assert.ok(await until(() => seat(phone) === 1));
    await sleep(20_000); // longer than a dropout or a refresh takes
    asleep.cut = false;
    assert.ok(await until(() => phase(asleep) === 'moved'), phase(asleep));
    assert.ok(await play(leader, phone));
  }));

  it('both seats are taken, but I am one of the two: they are named, and the page where I was gives me the place', scene(async (room) => {
    const open = room(), a = browser('Ana'), b = browser('Ben'), host = open(a);
    assert.ok(await until(() => runs(host)));
    const computer = open(b, { skew: 60_000 }); // its clock is a minute ahead
    assert.ok(await together(open));
    await start(open);
    assert.ok(await play(host, computer));
    const phone = await say(open, browser('Benny'), 1);
    assert.ok(await until(() => phase(computer) === 'moved' && seat(phone) === 1) && await play(host, phone));
    await sleep(40_000);
    assert.ok(await play(host, phone), 'and it stays there');
    const { newest } = computer.session;
    computer.close();
    const back = open(b, { skew: 60_000, after: newest });
    assert.ok(await until(() => phase(phone) === 'moved' && seat(back) === 1) && await play(host, back));
    phone.close();
    const ann = await say(open, browser(), 0);
    assert.ok(await until(() => phase(host) === 'moved' && seat(ann) === 0) && await play(ann, back));
  }));
});
