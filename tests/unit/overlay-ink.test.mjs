import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_POINTS, REACH, damp, fromWire, inkWidth, isStrokeNo, readPoints, smooth, strokePath, toWire, touches } from '../../js/core/overlay/ink.js';

test('coordinates survive the wire and stay in reach', () => {
  for (const v of [0, 1, .5, .12345, -.2, 1.3]) assert.ok(Math.abs(fromWire(toWire(v)) - v) < 1e-5);
  assert.equal(fromWire(1e300), 1 + REACH);
  assert.equal(fromWire(-1e300), -REACH);
  for (const bad of [NaN, Infinity, '5', null, undefined, {}, []]) assert.equal(fromWire(bad), null);
});

test('readPoints rejects junk and caps length', () => {
  for (const bad of [null, undefined, 'abc', 7, {}, { length: 4 }]) assert.deepEqual(readPoints(bad), []);
  assert.deepEqual(readPoints([0, 50000, 'x', 1, 100000, 0, 9]), [0, .5, 1, 0]);
  assert.equal(readPoints(new Array(1e5).fill(1)).length, MAX_POINTS * 2);
  assert.deepEqual(readPoints([1, 2, 3, 4], -5), []);
});

test('stroke numbers', () => {
  assert.ok(isStrokeNo(Date.now()));
  for (const bad of [0, -1, 1.5, '1', null, NaN, 2 ** 60]) assert.equal(isStrokeNo(bad), false);
});

test('strokePath gives finite closed shapes for awkward input', () => {
  assert.equal(strokePath([], 4), '');
  const cases = [[5, 5], [5, 5, 5, 5], [0, 0, 100, 0], [0, 0, 50, 0, 0, 0], [0, 0, 50, 0, 50, 0, 50, 50], [0, 0, 40, 0, 40, 40, 0, 40, 0, 0]];
  for (const px of cases) for (const done of [true, false]) {
    const d = strokePath(px, 4, done);
    assert.match(d, /^M/); assert.match(d, /Z$/);
    assert.doesNotMatch(d, /NaN|Infinity|undefined/);
  }
});

test('smooth keeps both ends and never strays far from a straight line', () => {
  const out = smooth([0, 0, 10, 0, 20, 0, 90, 0]);
  assert.deepEqual(out.slice(0, 2), [0, 0]);
  assert.deepEqual(out.slice(-2), [90, 0]);
  for (let i = 1; i < out.length; i += 2) assert.ok(Math.abs(out[i]) < 1e-9);
});

test('eraser hits along its whole path, also at speed', () => {
  const line = [0, 50, 100, 50];
  assert.ok(touches(line, 50, 0, 50, 100, 5));
  assert.ok(touches(line, 50, 45, 50, 45, 6));
  assert.ok(!touches(line, 50, 0, 50, 40, 6));
  assert.ok(touches([10, 10], 12, 10, 12, 10, 4), 'a dot');
});

test('line width stays sensible from phone to desktop', () => {
  for (const [w, h] of [[120, 120], [360, 360], [1800, 1000], [5000, 4000]]) { const v = inkWidth(w, h); assert.ok(v >= 3 && v <= 6.5); }
});

test('cursor spring settles without overshoot', () => {
  let v = 0, speed = 0, top = 0;
  for (let i = 0; i < 60; i++) { [v, speed] = damp(v, 1, speed, .07, 1 / 60); top = Math.max(top, v); }
  assert.ok(Math.abs(v - 1) < .001); assert.ok(top < 1.001);
});
