// Relay connections that die without closing. A fake broker, virtual time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrokers } from '../../js/core/net/brokers.js';
import { encodePublish } from '../../js/core/net/mqtt.js';

/** A broker behind every socket. `answers`: replies to pings. `accepts`: lets new connections in. */
function fakeBroker(t) {
  const broker = { sockets: [], answers: true, accepts: true };
  class FakeSocket {
    constructor() { this.readyState = 0; this.pings = 0; this.published = 0; broker.sockets.push(this); if (broker.accepts) queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    reply(...bytes) { // never synchronous, like the real thing
      const arrive = () => this.onmessage?.({ data: new Uint8Array(bytes).buffer });
      if (broker.delay) setTimeout(arrive, broker.delay); else queueMicrotask(arrive);
    }
    send(bytes) {
      const type = bytes[0] >> 4;
      if (type === 1) this.reply(0x20, 2, 0, 0);
      if (type === 8) this.reply(0x90, 3, bytes[2], bytes[3], 0);
      if (type === 3) this.published++;
      if (type === 12) { this.pings++; if (broker.answers) this.reply(0xd0, 0); }
    }
    close() { this.readyState = 3; }
    deliver(topic) { const p = encodePublish(topic, new Uint8Array([1, 2, 3])); this.onmessage?.({ data: p.buffer.slice(p.byteOffset, p.byteOffset + p.length) }); }
    get isOpen() { return this.readyState < 2; }
  }
  const real = globalThis.WebSocket;
  globalThis.WebSocket = FakeSocket;
  t.after(() => { globalThis.WebSocket = real; });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  broker.run = async (ms) => { for (let i = 0; i < ms; i += 100) { t.mock.timers.tick(100); for (let k = 0; k < 8; k++) await null; } };
  return broker;
}

async function start(t) {
  const broker = fakeBroker(t);
  const seen = { opens: 0, closes: 0, messages: 0 };
  const brokers = createBrokers({ mqtt: ['wss://example.test/mqtt'], nostr: [] }, { onOpen() { seen.opens++; }, onClose() { seen.closes++; } });
  brokers.subscribe('room', () => { seen.messages++; });
  await broker.run(100);
  assert.equal(brokers.openCount, 1);
  t.after(() => brokers.close());
  return { broker, brokers, seen };
}

test('a connection that still receives but no longer sends is replaced', async (t) => {
  const { broker, brokers, seen } = await start(t);
  const [old] = broker.sockets;
  broker.answers = false; // what we send is lost; the partner's messages keep coming in
  for (let i = 0; i < 40; i++) { await broker.run(1000); old.deliver('room'); if (broker.sockets.length > 1) break; }
  assert.equal(broker.sockets.length, 2, 'incoming messages must not count as an answer');
  broker.answers = true;
  await broker.run(200);
  assert.equal(old.isOpen, false, 'the dead one is closed');
  assert.equal(brokers.openCount, 1);
  brokers.publish('room', new Uint8Array(3));
  assert.equal(broker.sockets[1].published, 1);
  broker.sockets[1].deliver('room');
  assert.ok(seen.messages > 0 && seen.closes === 0, 'the replacement is subscribed, and there was no gap');
});

test('check() finds a dead connection within a few seconds', async (t) => {
  const { broker, brokers } = await start(t);
  await broker.run(3000);
  broker.answers = false;
  for (let s = 0; s < 4; s++) { brokers.check(); await broker.run(1000); }
  assert.equal(broker.sockets.length, 2);
});

test('a slow connection stays in use until its replacement works, and is kept if it answers after all', async (t) => {
  const { broker, brokers } = await start(t);
  const [slow] = broker.sockets;
  broker.answers = false;
  broker.accepts = false; // nothing new gets through either
  await broker.run(3000);
  for (let s = 0; s < 8; s++) { brokers.check(); await broker.run(1000); }
  assert.ok(broker.sockets.length >= 2);
  assert.ok(slow.isOpen && brokers.openCount === 1, 'still in use');
  slow.reply(0xd0, 0); // the late answer
  broker.answers = true;
  await broker.run(6000);
  assert.ok(slow.isOpen && brokers.openCount === 1);
  assert.equal(broker.sockets.filter((s) => s.isOpen).length, 1, 'no spare connection is left behind');
});

test('a replacement can itself reconnect later', async (t) => {
  const { broker, brokers, seen } = await start(t);
  broker.answers = false;
  await broker.run(17_000);
  broker.answers = true;
  await broker.run(1000);
  const second = broker.sockets.at(-1);
  assert.ok(second !== broker.sockets[0] && second.isOpen);
  second.readyState = 3;
  second.onclose?.();
  assert.equal(brokers.openCount, 0);
  assert.equal(seen.closes, 1);
  await broker.run(2000);
  assert.equal(brokers.openCount, 1);
  assert.equal(broker.sockets.filter((s) => s.isOpen).length, 1);
});

test('close() ends everything, replacements included', async (t) => {
  const { broker, brokers } = await start(t);
  broker.answers = false;
  broker.accepts = false;
  await broker.run(17_000);
  assert.ok(brokers.inUse >= 2);
  brokers.close();
  const count = broker.sockets.length;
  await broker.run(60_000);
  assert.equal(broker.sockets.length, count, 'no new attempts');
  assert.equal(broker.sockets.filter((s) => s.isOpen).length, 0);
});

test('wake() connects at once, whatever the backoff was', async (t) => {
  const { broker, brokers } = await start(t);
  broker.accepts = false;
  broker.sockets[0].readyState = 3;
  broker.sockets[0].onclose();
  const refuse = () => { const last = broker.sockets.at(-1); if (last.isOpen) { last.readyState = 3; last.onclose?.(); } };
  for (let s = 0; s < 60; s++) { refuse(); await broker.run(1000); } // again and again
  refuse(); // the last attempt may have started in the last second, and one that is so young is left alone
  const before = broker.sockets.length;
  await broker.run(300);
  broker.accepts = true;
  brokers.wake();
  await broker.run(100);
  assert.equal(broker.sockets.length, before + 1);
  assert.equal(brokers.openCount, 1);
});

test('on a network that is always slow, connections are not replaced over and over', async (t) => {
  const { broker, brokers } = await start(t);
  broker.delay = 2600; // every answer, also while connecting
  for (let s = 0; s < 120; s++) { brokers.check(); await broker.run(1000); }
  assert.ok(broker.sockets.length <= 3, `${broker.sockets.length} connections in two minutes`);
  assert.equal(brokers.openCount, 1);
});
