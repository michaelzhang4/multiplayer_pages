// MQTT framing and relay encryption.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createParser, encodePublish } from '../../js/core/net/mqtt.js';
import { deriveSecrets, packetId, seal, unseal } from '../../js/core/net/crypto.js';

const topicOf = (body) => new TextDecoder().decode(body.subarray(2, 2 + ((body[0] << 8) | body[1])));

test('MQTT packets survive any split of the byte stream', () => {
  const sizes = [0, 1, 100, 127, 128, 5000, 20_000]; // 1, 2 and 3 byte length fields
  const packets = sizes.map((n, i) => encodePublish(`t/${i}`, new Uint8Array(n).fill(i)));
  const all = new Uint8Array(packets.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of packets) { all.set(p, at); at += p.length; }
  for (const step of [1, 2, 3, 7, 1000, all.length]) {
    const got = [];
    const parse = createParser((type, body) => got.push([type, topicOf(body), body.length - 5]));
    for (let i = 0; i < all.length; i += step) parse(all.slice(i, i + step));
    assert.deepEqual(got, sizes.map((n, i) => [3, `t/${i}`, n]), `step ${step}`);
  }
});

test('both players derive the same secrets, other rooms do not, and nothing shows the room code', async () => {
  const [a, b, c] = await Promise.all(['abcdefghjkmn', 'abcdefghjkmn', 'abcdefghjkmp'].map(deriveSecrets));
  for (const k of ['toHost', 'toGuest', 'p2pRoom', 'p2pPassword']) {
    assert.equal(a[k], b[k]);
    assert.notEqual(a[k], c[k]);
    assert.match(a[k], /^[0-9a-f]{40,64}$/);
  }
  assert.equal(new Set([a.toHost, a.toGuest, a.p2pRoom, a.p2pPassword]).size, 4);
  const sealed = await seal(a.key, '{"hello":"wörld"}');
  assert.equal(await unseal(b.key, sealed), '{"hello":"wörld"}');
  await assert.rejects(unseal(c.key, sealed), 'another room cannot read it');
  sealed[20] ^= 1;
  await assert.rejects(unseal(b.key, sealed), 'tampering is detected');
});

test('every sealed packet has its own id, copies share it', async () => {
  const { key } = await deriveSecrets('abcdefghjkmn');
  const [x, y] = [await seal(key, 'same'), await seal(key, 'same')];
  assert.notEqual(packetId(x), packetId(y));
  assert.equal(packetId(x), packetId(x.slice()));
});
