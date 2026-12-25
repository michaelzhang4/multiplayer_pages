// Reading and cleaning pictures. The files in tests/fixtures were written by Pillow, each with something in it that must not travel: a place, a camera,
// a comment, or text behind the end.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { LIMITS, dataUrl, fits, fromBase64, movingWebp, readPicture, toBase64 } from '../../js/core/picture.js';
import { gif } from '../fixtures/gif.mjs';

const file = (name) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const ALL = { 'photo.jpg': ['image/jpeg', 48, 30, 1], 'still.png': ['image/png', 40, 30, 1], 'still.webp': ['image/webp', 24, 24, 1], 'moving.webp': ['image/webp', 24, 24, 3], 'moving.gif': ['image/gif', 24, 24, 3], 'moving.png': ['image/png', 24, 24, 3] };
const holds = (bytes, text) => Buffer.from(bytes).includes(text);
const join = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p))));

test('kind, size and frames come from the bytes', () => {
  for (const [name, [type, width, height, frames]] of Object.entries(ALL)) {
    const p = readPicture(file(name));
    assert.deepEqual([p.type, p.width, p.height, p.frames], [type, width, height, frames], name);
    assert.ok(fits(p), name);
    assert.ok(dataUrl(p).startsWith(`data:${type};base64,`));
  }
});

test('place, camera, comments and hidden data stay behind', () => {
  let secrets = 0;
  for (const name of Object.keys(ALL)) {
    const raw = file(name), { bytes } = readPicture(raw);
    for (const word of ['SECRET', 'SecretCam', 'Exif', 'EXIF', 'eXIf', 'XMP', 'tEXt', 'iTXt', 'ICCP', '2026:12:24']) { secrets += holds(raw, word); assert.ok(!holds(bytes, word), `${name} still says ${word}`); }
    assert.ok(bytes.length <= raw.length, name);
    assert.deepEqual(readPicture(bytes).bytes, bytes, `${name}: reading it again changes nothing`);
  }
  assert.ok(secrets >= 12, 'the test files do hold secrets');
  const loop = [0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0];
  assert.ok(Buffer.from(readPicture(file('moving.gif')).bytes).includes(Buffer.from(loop)), 'a GIF keeps repeating');
});

test('nothing else passes, whatever it says it is', () => {
  for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', '<!doctype html><img src=x>', 'GIF89a', 'GIF89a<script>1</script>', 'RIFF\x10\0\0\0WEBP', 'RIFF\x10\0\0\0WEBPVP8 ', '\x89PNG\r\n\x1a\n', '\xff\xd8\xff', '\xff\xd8\xff\xd9', 'BM', '%PDF-1.4', ''])
    assert.equal(readPicture(new Uint8Array(Buffer.from(text, 'latin1'))), null, JSON.stringify(text));
  assert.equal(readPicture(join(file('still.png').subarray(0, 8), file('photo.jpg'))), null);
});

test('a file that ends early, or is damaged anywhere, is refused or read, but never breaks anything', () => {
  const rng = createRng('damage');
  for (const name of Object.keys(ALL)) {
    const raw = file(name);
    for (let n = 0; n < raw.length; n++) readPicture(raw.subarray(0, n));
    for (let round = 0; round < 1500; round++) {
      const hurt = raw.slice();
      for (let k = rng.int(4); k >= 0; k--) hurt[rng.int(hurt.length)] = rng.int(256);
      const p = readPicture(hurt);
      if (p) assert.ok(p.bytes.length <= raw.length + 64 && p.width > 0 && p.frames > 0, name);
    }
  }
});

test('limits: side, frames, bytes, and layers in a JPEG', () => {
  assert.ok(fits(readPicture(gif({ width: LIMITS.side, height: 2, frames: 2 }))));
  assert.ok(!fits(readPicture(gif({ width: LIMITS.side + 1, height: 2, frames: 1 }))));
  assert.ok(!fits(readPicture(gif({ width: 2, height: 2, frames: LIMITS.frames + 1 }))));
  const big = readPicture(gif({ width: 400, height: 400, frames: 5 }));
  assert.ok(big.bytes.length > LIMITS.bytes && !fits(big));
  const grown = gif({ width: 40, height: 40, frames: 1 }); // says 40 x 40, but holds a frame at 5000, 0
  grown[grown.indexOf(0x2c, 13 + 768) + 2] = 5000 >> 8;
  assert.ok(readPicture(grown).width > 4000);

  const jpg = readPicture(file('photo.jpg')).bytes, scan = Buffer.from(jpg).indexOf(Buffer.from([0xff, 0xda])), layer = jpg.subarray(scan, -2);
  const layers = (n) => join(jpg.subarray(0, scan), ...Array(n).fill(layer), [0xff, 0xd9]);
  assert.ok(readPicture(layers(12)));
  assert.equal(readPicture(layers(5000)), null);
});

test('still pictures become a moving one', () => {
  const still = file('still.webp'), made = readPicture(movingWebp([{ bytes: still, ms: 40 }, { bytes: still, ms: 66.6 }, { bytes: still, ms: 1000 }], 24, 24));
  assert.deepEqual([made.type, made.width, made.height, made.frames], ['image/webp', 24, 24, 3]);
  const at = Buffer.from(made.bytes).indexOf('ANMF'), next = Buffer.from(made.bytes).indexOf('ANMF', at + 4);
  assert.deepEqual([...made.bytes.subarray(next + 8 + 12, next + 8 + 16)], [67, 0, 0, 2]);
  assert.equal(new DataView(made.bytes.buffer).getUint32(4, true) + 8, made.bytes.length);
});

test('base64, also for large files', () => {
  const rng = createRng('b64'), bytes = Uint8Array.from({ length: 300_001 }, () => rng.int(256));
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});
