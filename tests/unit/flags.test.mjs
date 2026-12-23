import test from 'node:test';
import assert from 'node:assert/strict';
import { FLAG_STYLES, flagSVG, safeColor } from '../../js/core/flags.js';
import { sound } from '../../js/core/sound.js';

test('at least 8 styles with unique ids, names and shapes', () => {
  assert.ok(FLAG_STYLES.length >= 8);
  for (const key of ['id', 'name']) assert.equal(new Set(FLAG_STYLES.map((s) => s[key])).size, FLAG_STYLES.length);
  const shapes = FLAG_STYLES.map((s) => flagSVG(s.id, '#112233').replace(/class="[^"]*"/, ''));
  assert.equal(new Set(shapes).size, FLAG_STYLES.length);
});

test('markup is complete and uses the 24 box', () => {
  for (const { id } of FLAG_STYLES) for (const c of ['#abc', '#A1B2C3']) {
    const svg = flagSVG(id, c);
    assert.match(svg, /^<svg [^>]*viewBox="0 0 24 24"/); assert.match(svg, /<\/svg>$/);
    assert.doesNotMatch(svg, /undefined|NaN|null/);
  }
});

test('colours and ids are untrusted', () => {
  for (const bad of ['red', '#12', '#12345', '#1234567', '"><script>', '#fff"onload="x', null, undefined, 5, {}, ['#fff']]) {
    assert.equal(safeColor(bad, '#000000'), '#000000');
    assert.doesNotMatch(flagSVG('star', bad), /script|onload/);
  }
  assert.equal(flagSVG('"><b>', '#ffffff'), flagSVG(FLAG_STYLES[0].id, '#ffffff'));
  assert.equal(flagSVG(undefined, '#ffffff'), flagSVG(FLAG_STYLES[0].id, '#ffffff'));
});

test('sound never throws without audio, and ignores unknown names', () => {
  for (const name of ['click', 'pop', 'flag', 'unflag', 'boom', 'win', 'lose', 'card', 'clue', 'error', 'turn', 'ghost', 'ping', 'nope', 'constructor', undefined, null]) sound.play(name);
  sound.setMuted(true); assert.equal(sound.muted, true);
  sound.setMuted(false); assert.equal(sound.muted, false);
});
