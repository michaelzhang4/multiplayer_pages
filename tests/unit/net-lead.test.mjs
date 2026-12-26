// Two pages of one room that came out with the same role: who leads? Real connections over brokers that live in this file, in virtual time: a minute takes
// no time, and a busy computer changes nothing. All of it runs side by side.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { after, describe, it } from 'node:test';
import { createBrokers } from '../../js/core/net/brokers.js';
import { MQTT_BROKERS, TIMING } from '../../js/core/net/config.js';
import { createConnection } from '../../js/core/net/connection.js';
import { deriveSecrets, seal, unseal } from '../../js/core/net/crypto.js';
import { createParser, encodePublish } from '../../js/core/net/mqtt.js';

// ---------------------------------------------------------------- time

const real = { WebSocket: globalThis.WebSocket, setTimeout, clearTimeout, setInterval, clearInterval, now: Date.now, clock: performance.now, turn: setImmediate };
const START = Date.now(), timers = new Map();
let now = 0, count = 0, busy = 0, over = false; // busy: keys are derived in threads of their own, and time stands still until that is done
const plan = (fn, ms, every) => { const here = AsyncLocalStorage.snapshot(); timers.set(++count, { at: now + Math.max(1, ms || 0), fn: () => here(fn), every }); return count; };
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
// Encryption has its own tests (net-wire). Here it would only cost time
replace('encrypt', async (how, key, bytes) => { const out = new Uint8Array(bytes.length + 16); out.set(bytes); return out; });
replace('decrypt', async (how, key, bytes) => bytes.slice(0, -16));
const turn = () => new Promise((ok) => real.turn(ok));
async function drive() {
  while (!over) {
    do { await turn(); await turn(); } while (busy);
    let next = null;
    for (const [id, t] of timers) if (!next || t.at < next[1].at) next = [id, t];
    if (!next) continue;
    const [id, t] = next;
    now = Math.max(now, t.at);
    if (t.every) t.at = now + t.every; else timers.delete(id);
    try { t.fn(); } catch (err) { console.error(err); }
  }
}
drive();
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------------------------------------------------------------- brokers

const online = new Set();
const owner = new AsyncLocalStorage(); // the page that opens the socket, also when it does that later
class FakeSocket {
  constructor(url) {
    Object.assign(this, { url, readyState: 0, topics: new Set(), page: owner.getStore() });
    if (!/mqtt/.test(url)) return; // the backup relays are not reachable here
    setTimeout(() => { if (this.readyState) return; this.readyState = 1; online.add(this); this.onopen?.(); }, 3);
    this.parse = createParser((type, body) => {
      const name = (at) => { const n = (body[at] << 8) | body[at + 1]; return [Buffer.from(body.subarray(at + 2, at + 2 + n)).toString(), at + 2 + n]; };
      if (type === 1) this.arrive(new Uint8Array([0x20, 2, 0, 0]));
      if (type === 12) this.arrive(new Uint8Array([0xd0, 0]));
      if (type === 8) { let n = 0; for (let at = 2; at < body.length; n++) { const [topic, end] = name(at); this.topics.add(topic); at = end + 1; } this.arrive(new Uint8Array([0x90, 2 + n, body[0], body[1], ...Array(n).fill(0)])); }
      if (type === 10) this.topics.delete(name(2)[0]);
      if (type === 3) { const [topic, end] = name(0), bytes = encodePublish(topic, body.slice(end)); for (const s of online) if (s.url === this.url && s.topics.has(topic)) s.arrive(bytes); }
    });
  }
  arrive(bytes) { setTimeout(() => { if (this.readyState === 1 && !this.page?.cut) this.onmessage?.({ data: bytes.slice().buffer }); }, 4); }
  send(bytes) { if (this.readyState === 1 && !this.page?.cut) this.parse(new Uint8Array(bytes)); }
  close() { this.readyState = 3; online.delete(this); }
}
globalThis.WebSocket = FakeSocket;
after(() => { over = true; });

/** A test with rooms of its own. `room()` returns open(role, clientId, …) for one page. `cut` loses everything on its way in and out, as if the phone slept. */
let rooms = 0;
const scene = (play) => async () => {
  const pages = [];
  const room = () => {
    const code = `room${++rooms}`;
    const open = (role, clientId, { stamp = 0, hidden = false, ...extra } = {}) => {
      const page = { role, cut: false, hidden, stamp, peers: [], leads: 0, yields: 0, got: [] };
      page.link = owner.run(page, () => createConnection({ room: code, role, clientId, mode: 'relay', claim: () => page.stamp, isHidden: () => page.hidden, ...extra }));
      page.link.on('peer', (p) => page.peers.push(p));
      page.link.on('lead', () => { page.leads++; });
      page.link.on('yield', () => { page.yields++; });
      page.link.on('message', (m) => page.got.push(m));
      page.close = () => page.link.close();
      pages.push(page);
      return page;
    };
    /** A guest with a page from before 26 December: it calls nobody but the host, and does not say what it knows. */
    open.old = async (clientId) => {
      const { key, toHost, toGuest } = await deriveSecrets(code), f = `old${clientId}`, page = { welcomes: 0, close() { clearInterval(calls); lines.close(); } };
      const lines = createBrokers({ mqtt: MQTT_BROKERS, nostr: [] }, { onOpen() {}, onClose() {} }), say = async (packet) => lines.publish(toHost, await seal(key, JSON.stringify({ f, ...packet })));
      const hello = () => say({ t: 'hello', r: 'guest', c: clientId, at: START }), calls = setInterval(hello, TIMING.helloFast);
      lines.subscribe(toGuest, async (bytes) => { const p = JSON.parse(await unseal(key, bytes)); if (p.t === 'welcome' && p.o === f) page.welcomes++; });
      pages.push(page);
      return page;
    };
    return open;
  };
  try { await play(room); } finally { for (const p of pages) p.close(); }
};
const phase = (page) => page.link.status.phase, moved = (page) => page.link.status.moved;
async function until(what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (what()) return true;
  return false;
}
const together = (...pair) => until(() => pair.every((p) => phase(p) === 'connected'));
/** They must hear each other, not only believe it. */
async function talk(a, b) {
  for (let i = 0; i < 20; i++) {
    const n = Math.random(), has = (p) => p.got.some((m) => m.n === n);
    a.link.send({ n }); b.link.send({ n });
    if (await until(() => has(a) && has(b), 1000)) return true;
  }
  return false;
}

// ----------------------------------------------------------------

describe('who leads', { concurrency: true }, () => {
  it('two guests and no host: the one who was not the guest in the newest game, and only one of them', scene(async (room) => {
    const ways = [[-5000, 0], [-5000, -1], [-9000, -5000], [-5000, 7000], [0, 0], [-1, -1]];
    await Promise.all(ways.map(async ([a, b]) => {
      const open = room(), one = open('guest', 'A', { stamp: a }), two = open('guest', 'B', { stamp: b });
      assert.ok(await until(() => one.leads + two.leads > 0), `${a} and ${b}: nobody leads`);
      await sleep(5000);
      assert.deepEqual([one.leads, two.leads].sort(), [0, 1]);
      if (a !== b) assert.equal(two.leads, 1, `${a} and ${b}`);
    }));
  }));

  it('three guests: still only one', scene(async (room) => {
    const open = room(), all = [open('guest', 'A', { stamp: -5000 }), open('guest', 'B'), open('guest', 'C')];
    assert.ok(await until(() => all.some((p) => p.leads)));
    await sleep(5000);
    assert.deepEqual([all[0].leads, all[1].leads + all[2].leads], [0, 1]);
  }));

  it('two guests, and one of them still has the page from before: the other one leads, and is heard', scene(async (room) => {
    const open = room(), me = open('guest', 'A'), old = await open.old('B'), topics = (page) => [...online].filter((s) => s.page === page).map((s) => s.topics.size);
    assert.ok(await until(() => me.leads));
    assert.ok(topics(me).length && topics(me).every((n) => n === 2));
    me.close();
    const host = open('host', 'A');
    assert.ok(await until(() => old.welcomes && phase(host) === 'connected'));
    // Whoever has a host does not listen to what others say to him
    const other = room(), waiting = other('guest', 'C');
    await sleep(8000);
    assert.ok(topics(waiting).every((n) => n === 2));
    const late = other('host', 'D');
    assert.ok(await together(late, waiting));
    await sleep(2000);
    assert.ok(topics(waiting).length && topics(waiting).every((n) => n === 1));
  }));

  it('a guest who is alone does not lead, and neither do two tabs of one browser', scene(async (room) => {
    const [here, there] = [room(), room()], pages = [here('guest', 'A', { stamp: -5000 }), there('guest', 'B'), there('guest', 'B')];
    await sleep(35_000);
    assert.deepEqual(pages.map((p) => p.leads), [0, 0, 0]);
  }));

  it('the host opens the link last: nobody else leads', scene(async (room) => {
    const open = room(), friend = open('guest', 'A', { stamp: -5000 }), other = open('guest', 'B');
    await sleep(3000);
    const host = open('host', 'H', { stamp: 5000 });
    assert.ok(await together(host, friend));
    await sleep(35_000);
    assert.deepEqual([friend.leads, other.leads, phase(other)], [0, 0, 'full']);
  }));

  it('a host who reloads gets his place back, although somebody else waits at the door: also on a slow phone', scene(async (room) => {
    const open = room(), first = open('host', 'H', { stamp: 5000 }), friend = open('guest', 'A');
    assert.ok(await together(first, friend));
    const other = open('guest', 'B');
    assert.ok(await until(() => phase(other) === 'full'));
    first.close();
    await sleep(12_000); // measured: 5 to 9 s
    const again = open('host', 'H', { stamp: 5000 });
    assert.ok(await together(again, friend) && await talk(again, friend));
    await sleep(35_000);
    assert.deepEqual([friend.leads, other.leads, phase(other), phase(again)], [0, 0, 'full', 'connected']);
  }));

  it('a host who is gone for good is replaced: soon after a goodbye or when nobody was looking at his page, later after a dropout', scene(async (room) => {
    await Promise.all([['goodbye', TIMING.leadLeft], ['hidden', TIMING.leadLeft], ['dropout', TIMING.leadLost]].map(async ([how, wait]) => {
      const open = room(), host = open('host', 'H', { stamp: 5000, hidden: how === 'hidden' }), friend = open('guest', 'A');
      assert.ok(await together(host, friend));
      await sleep(5000);
      friend.stamp = -5000;
      if (how === 'goodbye') host.close(); else host.cut = true;
      const gone = Date.now(), other = open('guest', 'B');
      assert.ok(await until(() => other.leads + friend.leads > 0, 60_000), how);
      assert.deepEqual([other.leads, friend.leads], [1, 0]);
      const took = Date.now() - gone;
      assert.ok(took > wait - 3500 && took < wait + 3000, `${how}: ${took} ms`); // the last sign of him may be a little old
    }));
  }));

  it('the page that leads now is found, and an old host that wakes up steps back without disturbing them', scene(async (room) => {
    const open = room(), old = open('host', 'H', { stamp: 5000 }), friend = open('guest', 'A');
    assert.ok(await together(old, friend));
    old.cut = true;
    assert.ok(await until(() => phase(friend) === 'reconnecting'));
    friend.stamp = -5000;
    const now = open('host', 'N', { stamp: 5000 });
    assert.ok(await together(now, friend) && await talk(now, friend));
    const { length } = friend.peers;
    old.cut = false;
    assert.ok(await until(() => moved(old) === 'browser'), 'he is told');
    assert.ok(await talk(now, friend));
    assert.deepEqual([friend.peers.length, phase(now), old.yields], [length, 'connected', 0]);
  }));

  it('that page only reloads: the old one does not jump in. It is gone: the old one leads again', scene(async (room) => {
    const open = room(), now = open('host', 'N', { stamp: 9000 }), friend = open('guest', 'A', { stamp: -9000 });
    assert.ok(await together(now, friend));
    const old = open('host', 'H', { stamp: 5000 });
    assert.ok(await until(() => phase(old) === 'full'));
    now.close();
    await sleep(8000);
    const again = open('host', 'N', { stamp: 9000 });
    assert.ok(await together(again, friend) && await talk(again, friend));
    await sleep(35_000);
    assert.deepEqual([moved(old), old.yields], ['browser', 0]);
    again.close();
    assert.ok(await until(() => phase(old) === 'connected' && phase(friend) === 'connected', 30_000) && await talk(old, friend), 'the way back');
  }));

  it('two hosts and nobody else: the newer game leads, and the other one is told that he is welcome as the guest', scene(async (room) => {
    for (const [a, b] of [[5000, 9000], [0, 5000]]) {
      const open = room(), one = open('host', 'A', { stamp: a }), two = open('host', 'B', { stamp: b });
      assert.ok(await until(() => one.yields > 0));
      assert.equal(two.yields, 0);
      one.close();
      const guest = open('guest', 'G', { stamp: a, home: 'A' });
      assert.ok(await together(two, guest));
      one.close(); two.close();
    }
  }));

  it('two hosts: the page that somebody looks at comes before one in the background with a newer game', scene(async (room) => {
    const open = room(), back = open('host', 'A', { stamp: 9000, hidden: true }), front = open('host', 'B', { stamp: 5000 });
    assert.ok(await until(() => back.yields > 0));
    assert.equal(front.yields, 0);
  }));

  it('chosen by hand: that page leads, and the friend comes along', scene(async (room) => {
    const open = room(), now = open('host', 'N', { stamp: 9000 }), friend = open('guest', 'A', { stamp: -9000 });
    assert.ok(await together(now, friend));
    const old = open('host', 'H', { stamp: 5000 });
    assert.ok(await until(() => phase(old) === 'full'));
    const { at } = old.link.status;
    old.close();
    const again = open('host', 'H', { stamp: 5000, byHand: true, after: at });
    assert.ok(await until(() => moved(now) === 'browser') && await together(again, friend) && await talk(again, friend));
    assert.deepEqual([now.yields, again.yields], [0, 0]);
  }));

  it('one browser: the newest tab leads', scene(async (room) => {
    const open = room(), old = open('host', 'H', { stamp: 9000 }), friend = open('guest', 'A');
    assert.ok(await together(old, friend));
    await sleep(20);
    const tab = open('host', 'H', { stamp: 5000 });
    assert.ok(await together(tab, friend) && await talk(tab, friend));
    assert.deepEqual([moved(old), old.yields, tab.yields], ['tab', 0, 0]);
  }));
});

describe('whose seat', { concurrency: true }, () => {
  it('a second tab of the host gives way to a friend, and the friend does not give way to it', scene(async (room) => {
    const open = room(), host = open('host', 'H'), tab = open('guest', 'T', { home: 'H' });
    assert.ok(await together(host, tab));
    assert.equal(host.peers[0].own, true);
    const friend = open('guest', 'A');
    assert.ok(await together(host, friend) && await until(() => phase(tab) === 'full'));
    assert.equal(host.peers.at(-1).own, false);
    const again = open('guest', 'T2', { home: 'H' });
    assert.ok(await until(() => phase(again) === 'full'));
    assert.ok(await talk(host, friend));
  }));

  it('the host reloads while somebody else opens the link: the friend gets his seat back, although the other one was quicker', scene(async (room) => {
    const open = room(), first = open('host', 'H', { stamp: 9000 }), friend = open('guest', 'A', { stamp: -9000 });
    assert.ok(await together(first, friend));
    first.close();
    const other = open('guest', 'S');
    await sleep(1000);
    friend.cut = true;
    const again = open('host', 'H', { stamp: 9000 });
    assert.ok(await together(again, other));
    friend.cut = false;
    assert.ok(await until(() => phase(other) === 'full') && await together(again, friend) && await talk(again, friend));
  }));

  it('whoever has the copy of the newest game gets his seat from somebody who has just come, but not from his own newer page', scene(async (room) => {
    const open = room(), host = open('host', 'H', { stamp: 9000 }), stranger = open('guest', 'S');
    assert.ok(await together(host, stranger));
    await sleep(20);
    const friend = open('guest', 'A', { stamp: -9000 });
    assert.ok(await together(host, friend) && await until(() => phase(stranger) === 'full'));
    const third = open('guest', 'C');
    assert.ok(await until(() => phase(third) === 'full'));
    assert.ok(await talk(host, friend));

    const there = room(), leader = there('host', 'H', { stamp: 9000 }), asleep = there('guest', 'A', { stamp: -9000 });
    assert.ok(await together(leader, asleep));
    asleep.cut = true;
    assert.ok(await until(() => phase(leader) === 'reconnecting'));
    const phone = there('guest', 'P'); // the same person, but nobody knows that
    assert.ok(await together(leader, phone));
    asleep.cut = false;
    assert.ok(await until(() => phase(asleep) === 'full'));
    assert.ok(await talk(leader, phone));
  }));

  it('the room is full, but I am one of the two: they are named, and the page where I was gives me the place', scene(async (room) => {
    const names = () => ['Ann', 'Ben'], open = room(), host = open('host', 'H', { names }), computer = open('guest', 'B', { stamp: -9000, after: Date.now() + 60_000 }); // its clock is a minute ahead
    assert.ok(await together(host, computer));
    /** The room is full, and then somebody says who he is. */
    const say = async (role, clientId) => {
      const page = open('guest', clientId, { names });
      assert.ok(await until(() => phase(page) === 'full'));
      const { names: who, at } = page.link.status;
      assert.deepEqual([who, moved(page)], [['Ann', 'Ben'], null]);
      page.close();
      return open(role, clientId, { names, byHand: true, after: at });
    };
    const phone = await say('guest', 'P');
    assert.ok(await together(host, phone) && await until(() => moved(computer) === 'browser'));
    await sleep(40_000);
    assert.ok(await talk(host, phone), 'and it stays there');
    const { at } = computer.link.status;
    computer.close();
    const back = open('guest', 'B', { stamp: -9000, byHand: true, after: at });
    assert.ok(await together(host, back) && await until(() => moved(phone) === 'browser'));
    phone.close();
    const ann = await say('host', 'N');
    assert.ok(await together(ann, back) && await until(() => moved(host) === 'browser') && await talk(ann, back));
  }));
});
