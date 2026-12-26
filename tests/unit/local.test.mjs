// The BroadcastChannel transport works in Node as well: up to four pages, and each has a link of its own to every other one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalTransport } from '../../js/core/net/local.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what, ms = 8000) {
  const end = Date.now() + ms;
  while (!check()) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await wait(10); }
}

function open(room, me, lag = 0) {
  const t = createLocalTransport({ room, me, lag });
  const log = { t, got: [], events: [] };
  t.on('message', (m, from) => log.got.push([m, from]));
  t.on('peer', ({ id }) => log.events.push(`peer ${id}`));
  t.on('gone', ({ id, why }) => log.events.push(`gone ${id} ${why}`));
  t.on('link', ({ id, live }) => log.events.push(`link ${id} ${live}`));
  return log;
}
const live = (p) => p.t.links.filter((l) => l.live).map((l) => l.id).sort().join('');

test('four pages find each other, whoever is first, and every message comes with its sender', async (t) => {
  const pages = ['A', 'B', 'C', 'D'].map((id) => open('four', id, 20)), [a, b, c, d] = pages;
  t.after(() => pages.forEach((p) => p.t.close()));
  await until(() => [live(a), live(b), live(c), live(d)].join() === 'BCD,ACD,ABD,ABC', 'all links');
  assert.deepEqual(pages.map((p) => p.events.filter((e) => e.startsWith('peer')).length), [3, 3, 3, 3]);
  assert.deepEqual(pages.map((p) => p.t.status.phase), Array(4).fill('connected'));

  for (let i = 0; i < 50; i++) a.t.send({ i });
  b.t.send('only you', { to: 'C' });
  b.t.send('nobody', { to: 'X' });
  await until(() => [b, c, d].every((p) => p.got.filter(([, from]) => from === 'A').length === 50) && c.got.length === 51, 'the messages');
  for (const p of [b, c, d]) assert.deepEqual(p.got.filter(([, from]) => from === 'A').map(([m]) => m.i), Array.from({ length: 50 }, (_, i) => i));
  assert.deepEqual(c.got.filter(([, from]) => from === 'B'), [['only you', 'B']]);
  assert.deepEqual([a.got.length, d.got.length], [0, 50]);
});

test('whoever leaves says so; whoever comes back is a new page', async (t) => {
  const a = open('bye', 'A'), b = open('bye', 'B');
  t.after(() => a.t.close());
  await until(() => live(a) === 'B' && live(b) === 'A', 'the link');
  b.t.close();
  await until(() => a.events.includes('gone B bye'), 'the goodbye');
  assert.equal(a.t.status.phase, 'waiting');
  const again = open('bye', 'B2');
  t.after(() => again.t.close());
  await until(() => live(a) === 'B2', 'the new page');
  assert.equal(a.t.status.phase, 'connected');
});

test('a page that stands still is noticed, sooner if somebody asks, and is there again when it wakes up', async (t) => {
  const a = open('still', 'A'), b = open('still', 'B'), asleep = new BroadcastChannel('mp-local:still'); // this one says hello and then answers nothing
  t.after(() => { a.t.close(); b.t.close(); asleep.close(); });
  asleep.postMessage({ k: 'hello', from: 'S' });
  await until(() => live(a) === 'BS' && live(b) === 'AS', 'three pages');
  const from = performance.now();
  a.t.check('nobody'); // no such page: nothing happens
  a.t.check('B');
  a.t.check('S');
  await until(() => live(a) === 'B', 'the silence is noticed');
  const asked = performance.now() - from;
  await until(() => live(b) === 'A', 'and without a question as well');
  const waited = performance.now() - from;
  assert.ok(asked > 1400 && asked < 2600, `asked: ${asked} ms`);
  assert.ok(waited > 3000 && waited < 6000, `not asked: ${waited} ms`);
  assert.equal(a.t.status.phase, 'connected'); // B is still there
  asleep.postMessage({ k: 'pong', from: 'S', to: 'A' });
  await until(() => live(a) === 'BS', 'it woke up');
  assert.deepEqual(a.events.slice(-2), ['link S false', 'link S true']);
  assert.deepEqual(a.events.filter((e) => /B (true|false)/.test(e)), [], 'the page that answers was never away');
});
