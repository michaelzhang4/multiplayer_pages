// The reliable stream over a link that loses, repeats and reorders packets. Virtual time: fast and repeatable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStream } from '../../js/core/net/stream.js';
import { createRng } from '../../js/core/rng.js';

/** Virtual clock + timers. Microtasks are drained between events, as in a browser. */
function createWorld() {
  let time = 0, id = 0;
  const timers = new Map();
  const world = {
    now: () => time,
    setTimer(fn, ms) { timers.set(++id, { at: time + Math.max(0, ms), fn, id }); return id; },
    clearTimer(t) { timers.delete(t); },
    async run(ms) {
      const end = time + ms;
      await drain();
      for (;;) {
        const next = [...timers.values()].filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!next) break;
        timers.delete(next.id);
        time = next.at;
        next.fn();
        await drain();
      }
      time = end;
    },
    get timers() { return timers.size; },
  };
  const drain = async () => { for (let i = 0; i < 6; i++) await null; };
  return world;
}

/** Two streams joined by a bad link. `link` can be changed while the test runs. */
function createPair(world, link, seed = 1, onDeliver = {}) {
  const rng = createRng(seed);
  const got = { a: [], b: [] };
  const ends = {};
  const stats = { packets: 0 };
  const make = (me, other) => createStream({
    ...world,
    rto: () => 400,
    deliver(msg) { got[me].push(msg); onDeliver[me]?.(msg, ends[me]); },
    transmit(packet) {
      stats.packets++;
      if (link.down) return;
      const copies = 1 + (rng.next() < link.dup ? 1 : 0);
      for (let i = 0; i < copies; i++) {
        if (rng.next() < link.loss) continue;
        world.setTimer(() => {
          const p = JSON.parse(packet);
          if (p.t === 'd') ends[other].onData(p); else ends[other].onAck(p.a, p.g);
        }, 5 + rng.next() * link.jitter);
      }
    },
  });
  ends.a = make('a', 'b');
  ends.b = make('b', 'a');
  return { ...ends, got, stats };
}

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

for (const [name, link] of Object.entries({
  'clean link': { loss: 0, dup: 0, jitter: 0 },
  'duplicating and reordering link': { loss: 0, dup: 0.6, jitter: 300 },
  'lossy link': { loss: 0.3, dup: 0, jitter: 20 },
  'everything at once': { loss: 0.35, dup: 0.4, jitter: 400 },
})) {
  test(`delivers once and in order: ${name}`, async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const world = createWorld();
      const { a, b, got } = createPair(world, link, seed);
      for (let i = 1; i <= 300; i++) {
        a.send({ i });
        if (i % 3 === 0) b.send({ i: i / 3 });
        if (i % 4 === 0) await world.run(15);
      }
      await world.run(120_000);
      assert.deepEqual(got.b.map((m) => m.i), range(300));
      assert.deepEqual(got.a.map((m) => m.i), range(100));
      assert.equal(a.pending + b.pending, 0, 'everything is acknowledged');
      assert.equal(world.timers, 0, 'no timer keeps running once idle');
    }
  });
}

test('a long outage loses nothing, and resend() recovers without waiting for the timeout', async () => {
  const world = createWorld();
  const link = { loss: 0, dup: 0, jitter: 5 };
  const { a, got } = createPair(world, link);
  a.send(1);
  await world.run(50);
  link.down = true;
  for (let i = 2; i <= 40; i++) { a.send(i); await world.run(1000); }
  assert.deepEqual(got.b, [1]);
  link.down = false;
  a.resend();
  await world.run(30);
  assert.deepEqual(got.b, range(40));
});

test('resend() while new messages are queued neither skips nor repeats any', async () => {
  const world = createWorld();
  const { a, got } = createPair(world, { loss: 0, dup: 0, jitter: 0 });
  a.send(1);
  a.send(2);
  a.resend(); // before the first flush
  await world.run(1);
  a.send(3);
  a.resend();
  await world.run(500);
  assert.deepEqual(got.b, [1, 2, 3]);
});

test('messages sent together share one packet, and a reply carries the ack', async () => {
  const world = createWorld();
  const { a, b, got, stats } = createPair(world, { loss: 0, dup: 0, jitter: 0 }, 1, { b: (msg, me) => { if (msg === 5) me.send('ok'); } });
  for (const i of range(5)) a.send(i);
  await world.run(100);
  assert.deepEqual(got.a, ['ok']);
  assert.equal(stats.packets, 3, 'data, data+ack, ack');
  assert.equal(a.pending + b.pending, 0);
});

test('a message is encoded when it is sent, so later changes by the caller do not leak', async () => {
  const world = createWorld();
  const link = { loss: 0, dup: 0, jitter: 0, down: true };
  const { a, got } = createPair(world, link);
  const msg = { cells: [1] };
  a.send(msg);
  await world.run(10);
  msg.cells.push(2);
  link.down = false;
  await world.run(5000);
  assert.deepEqual(got.b, [{ cells: [1] }]);
});

test('big backlogs are split into bounded packets', async () => {
  const world = createWorld();
  const sizes = [];
  const s = createStream({ ...world, rto: () => 400, deliver() {}, transmit: (p) => sizes.push(p.length) });
  for (let i = 0; i < 40; i++) s.send('x'.repeat(5000));
  await world.run(1);
  assert.ok(sizes.length > 1 && Math.max(...sizes) < 60_000, String(sizes));
  s.close();
});

test('garbage from the wire is ignored', async () => {
  const world = createWorld();
  const got = [];
  const s = createStream({ ...world, rto: () => 400, deliver: (m) => got.push(m), transmit() {} });
  s.onData({ t: 'd', s: 'x', m: [1], a: 0 });
  s.onData({ t: 'd', s: 1, m: 'nope', a: null });
  s.onData({ t: 'd', s: 999_999, m: ['far future'], a: 0 });
  s.onAck(undefined);
  s.onData({ t: 'd', s: 1, m: ['fine'], a: 0 });
  await world.run(1);
  assert.deepEqual(got, ['fine']);
  s.close();
});

test('close() stops timers and delivery', async () => {
  const world = createWorld();
  const { a, b, got } = createPair(world, { loss: 0, dup: 0, jitter: 0 });
  a.send(1);
  a.close();
  b.close();
  a.send(2);
  await world.run(1000);
  assert.deepEqual(got.b, []);
  assert.equal(world.timers, 0);
});
