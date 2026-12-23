// The BroadcastChannel transport works in Node as well.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalTransport } from '../../js/core/net/local.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) { if (Date.now() > end) throw new Error('timed out'); await wait(10); }
}

function open(room, role, clientId, lag = 0) {
  const t = createLocalTransport({ room, role, clientId, lag });
  const log = { got: [], peers: [] };
  t.on('message', (m) => log.got.push(m));
  t.on('peer', (p) => log.peers.push(p.clientId));
  return Object.assign(log, { t });
}

test('connects, keeps order under lag, and reports peers', async () => {
  const h = open('a', 'host', 'A', 20), g = open('a', 'guest', 'B', 20);
  await until(() => h.t.status.phase === 'connected' && g.t.status.phase === 'connected');
  assert.deepEqual([h.peers, g.peers], [['B'], ['A']]);
  for (let i = 0; i < 50; i++) h.t.send({ i });
  await until(() => g.got.length === 50);
  assert.deepEqual(g.got.map((m) => m.i), Array.from({ length: 50 }, (_, i) => i));
  h.t.close(); g.t.close();
});

test('third player is told the room is full; the same client gets its seat back', async () => {
  const h = open('b', 'host', 'A'), g = open('b', 'guest', 'B');
  await until(() => g.t.status.phase === 'connected');
  const x = open('b', 'guest', 'C');
  await until(() => x.t.status.phase === 'full');
  x.t.close();
  g.t.close();
  await until(() => h.t.status.phase === 'reconnecting');
  const again = open('b', 'guest', 'B');
  await until(() => again.t.status.phase === 'connected' && h.peers.length === 2);
  assert.deepEqual(h.peers, ['B', 'B']);
  h.t.close(); again.t.close();
});
