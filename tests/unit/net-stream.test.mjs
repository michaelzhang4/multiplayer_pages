// The reliable stream over a link that loses, repeats and reorders packets. Virtual time: fast and repeatable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStream, patience } from '../../js/core/net/stream.js';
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
  const stats = { packets: 0, longest: 0 };
  const make = (me, other) => createStream({
    ...world,
    rto: () => 400,
    deliver(msg) { got[me].push(msg); onDeliver[me]?.(msg, ends[me]); },
    transmit(packet) {
      stats.packets++;
      stats.longest = Math.max(stats.longest, packet.length);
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

/** Two streams on a line like connection.js uses them. Everything takes `delay` ms, and what is sent waits until everything before it has gone through (`rate`: bytes per ms). */
function createSlowPair(world, { delay, rate, known = null }) {
  const got = { a: [], b: [] }, ends = {}, sent = [], free = { a: 0, b: 0 }, lose = { next: 0 };
  const make = (me, other) => {
    let rtt = known, trip = 0;
    return createStream({
      ...world,
      rto: () => patience('relay', rtt, trip),
      onTrip(ms) { trip = Math.max(ms, trip * 0.8); rtt ??= ms; },
      deliver: (msg) => got[me].push(msg.n),
      transmit(packet, again) {
        const p = JSON.parse(packet), size = 2 * (packet.length + 150); // over two relays
        if (p.t === 'd') sent.push({ at: world.now(), from: me, again });
        free[me] = Math.max(free[me], world.now()) + size / rate;
        if (p.t === 'd' && lose.next > 0) { lose.next--; return; }
        world.setTimer(() => { if (p.t === 'd') ends[other].onData(p); else ends[other].onAck(p.a, p.g); }, free[me] - world.now() + delay);
      },
    });
  };
  ends.a = make('a', 'b');
  ends.b = make('b', 'a');
  return { ...ends, got, sent, lose, again: () => sent.filter((s) => s.again > 0).length };
}
const text = (n, size) => ({ n, text: 'x'.repeat(size) });

test('mobile data: a confirmation takes more than a second, and yet nothing goes out twice', async () => {
  for (const [delay, rate] of [[500, 16], [900, 50], [300, 8]]) {
    const world = createWorld(), { a, b, got, again } = createSlowPair(world, { delay, rate });
    a.send(text(1, 1200)); await world.run(3000);
    for (let n = 2; n <= 40; n++) { a.send(text(n, n % 3 ? 300 : 4000)); if (n % 2) b.send(text(n, 80)); await world.run(2500); }
    await world.run(10_000);
    assert.deepEqual(got.a.length, 19);
    assert.deepEqual(got.b, range(40));
    assert.ok(again() <= 2, `${again()} of 59 went out twice with ${delay} ms and ${rate} bytes per ms`);
  }
});

test('many messages at once on a slow line wait their turn: that is no reason to send them again', async () => {
  const world = createWorld(), { a, got, sent, again } = createSlowPair(world, { delay: 500, rate: 16 });
  a.send(text(1, 500)); await world.run(3000);
  for (let n = 2; n <= 21; n++) { a.send(text(n, 1500)); await world.run(150); } // three seconds of play, eight seconds on the line
  await world.run(60_000);
  assert.deepEqual(got.b, range(21));
  assert.ok(again() <= 20, `${again()} of ${sent.length} packets were repeated`);
});

test('what really got lost is sent again soon: on a fast line in less than a second', async () => {
  for (const [known, limit] of [[80, 900], [null, 1600]]) {
    const world = createWorld(), { a, got, lose } = createSlowPair(world, { delay: 40, rate: 1000, known });
    lose.next = 1;
    a.send(text(1, 200)); await world.run(limit);
    assert.deepEqual(got.b, [1], `rtt ${known}`);
  }
});

test('how long to wait for a confirmation', () => {
  assert.deepEqual([patience('relay', null), patience('relay', 100), patience('relay', 1100), patience('relay', 200, 3000)], [1500, 800, 4400, 4500]);
  assert.deepEqual([patience('p2p', null), patience('p2p', 30), patience('p2p', 5000), patience('p2p', 30, 1400)], [1200, 1200, 2500, 2100]);
  assert.equal(patience(null, null), 1500);
});

test('resend(ms) leaves alone what has only just been sent: its confirmation may still come', async () => {
  const world = createWorld(), { a, got, sent } = createSlowPair(world, { delay: 200, rate: 1000, known: 400 });
  a.send(text(1, 10)); await world.run(300);
  a.send(text(2, 10)); await world.run(50);
  a.resend(200); await world.run(0);
  assert.deepEqual(sent.map((s) => s.at), [0, 300, 350], 'only the first one again');
  assert.equal(sent[2].again, 0, 'on this path it is the first time');
  await world.run(5000);
  assert.deepEqual(got.b, [1, 2]);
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

test('a message that is too long for one packet goes in pieces: it arrives whole, once and in its order, also on a bad line', async () => {
  const world = createWorld(), { a, got, stats } = createPair(world, { loss: 0.25, dup: 0.2, jitter: 300 }, 5);
  const long = { t: 'copy', text: 'a "quote", a \\ and \u{1F98A}'.repeat(20_000), list: Array.from({ length: 5000 }, (_, i) => [i, null, true]) }; // a picture may be cut in two by a piece
  const sent = [{ n: 1 }, long, { n: 2 }, { ...long, n: 3 }, { n: 4 }];
  for (const msg of sent) a.send(msg);
  await world.run(120_000);
  assert.ok(JSON.stringify(long).length > 400_000);
  assert.deepEqual(got.b, sent);
  assert.ok(stats.longest < 64_000, `the longest packet has ${stats.longest} characters`); // public brokers take no more
});

test('pieces that make no sense, or never end, are dropped, and what comes after them still arrives', async () => {
  const world = createWorld(), { a, b, got } = createPair(world, { loss: 0, dup: 0, jitter: 1 });
  let s = 0;
  const wire = (...m) => b.onData({ t: 'd', s: s + 1, m, a: 0 }, s += m.length);
  wire({ $: '{"n":', e: 1 }, { $: '', e: 1 }, { n: 1 });
  wire({ $: '{"n"' }, { $: ':2}', e: 1 });
  for (let i = 0; i < 150; i++) wire({ $: 'x'.repeat(30_000) });
  wire({ $: 'x', e: 1 }, { n: 3 });
  await world.run(100);
  assert.deepEqual(got.b, [{ n: 1 }, { n: 2 }, { n: 3 }]);
  a.close(); b.close();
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
