// Every guide keeps to the format in ARCHITECTURE.md, "Guide". Whether its pictures look right is checked in tests/e2e/guide.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as signs from '../../js/core/guide-art.js';
import { GAMES } from '../../js/games/registry.js';

const file = (id, name) => new URL(`../../js/games/${id}/${name}`, import.meta.url);
const count = (text) => text.trim().split(/\s+/).length;
const sentences = (text) => text.trim().match(/[.!?]["'’)]?(?=\s+["'‘(]?[\p{Lu}\d]|$)/gu)?.length ?? 1;

/** Throws unless every tag is closed in the right order. Returns the attributes of all elements. */
function parse(svg) {
  const tag = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"<]*"|'[^'<]*'))?)*)\s*(\/?)>/g, open = [], all = [];
  let end = 0;
  for (const m of svg.matchAll(tag)) {
    assert.ok(!svg.slice(end, m.index).includes('<'), `not a tag: ${svg.slice(end, m.index + 40).trim().slice(0, 120)}`);
    end = m.index + m[0].length;
    if (m[1]) assert.equal(open.pop(), m[2], `</${m[2]}> closes the wrong element`);
    else {
      all.push({ name: m[2], attributes: Object.fromEntries([...m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((a) => [a[1], a[2] ?? a[3]])) });
      if (!m[4]) open.push(m[2]);
    }
    if (!open.length) assert.equal(svg.slice(end).trim(), '', 'one <svg> and nothing after it');
  }
  assert.deepEqual(open, [], 'everything is closed');
  return all;
}

function checkPicture(svg) {
  assert.equal(typeof svg, 'string', 'art() returns a string');
  assert.match(svg, /^\s*<svg[^>]*\sviewBox="0 0 480 270"/, 'an <svg> of 480 × 270: use picture()');
  assert.doesNotMatch(svg, /\b(?:undefined|NaN|\[object )/, 'a value is missing');
  const nodes = parse(svg), ids = nodes.map((n) => n.attributes.id).filter(Boolean);
  assert.deepEqual(ids, [...new Set(ids)], 'every id is there once');
  const wanted = [...svg.matchAll(/url\(\s*["']?#([^)"']+)["']?\s*\)|\bhref=["']#([^"']+)["']/g)].map((m) => m[1] ?? m[2]);
  assert.deepEqual(wanted.filter((id) => !ids.includes(id)), [], 'it refers to something that is not in this picture');
  assert.deepEqual(nodes.filter((n) => /^(script|foreignObject|image|iframe)$/i.test(n.name)).map((n) => n.name), [], 'only drawings');
  for (const { attributes } of nodes) for (const [key, value] of Object.entries(attributes)) {
    assert.doesNotMatch(key, /^on/i, 'no handlers');
    if (!key.startsWith('xmlns')) assert.doesNotMatch(value, /(?:https?:)?\/\//, 'nothing is fetched');
  }
}

test('the signs draw complete pictures', () => {
  const { arrow, cross, frame, label, picture, pointer, ring, tick } = signs;
  checkPicture(picture([arrow(10, 20, 200, 60), arrow(10, 20, 10, 90, { bend: .2, color: 'red' }), ring(50, 50, 20), frame(5, 5, 90, 40), pointer(40, 40), tick(9, 9), cross(9, 9, 2), label(100, 100, 'a < b & "c"')].join('')));
  assert.match(label(0, 0, 'x', { size: 9 }), /font-size="18"/, 'a label is never too small to read');
});

for (const { id, name, debug } of GAMES) {
  test(`${name}: the guide keeps to the format`, async () => {
    assert.match(readFileSync(file(id, 'index.js'), 'utf8'), /\bguide:\s*\(\)\s*=>\s*import\('\.\/guide\.js'\)/, 'index.js offers it');
    const pages = (await import(file(id, 'guide.js'))).default;
    assert.ok(Array.isArray(pages) && pages.length >= (debug ? 2 : 5) && pages.length <= 9, `5 to 9 pages, not ${pages?.length}`);
    assert.equal(new Set(pages.map((p) => p.title)).size, pages.length, 'every page has its own title');
    pages.forEach((page, i) => {
      const at = `page ${i + 1}, "${page.title}"`;
      assert.ok(typeof page.title === 'string' && page.title.trim() && typeof page.text === 'string' && page.text.trim(), `${at}: title and text`);
      assert.ok(count(page.title) <= 4, `${at}: the title has at most 4 words`);
      assert.ok(count(page.text) <= 30, `${at}: the text has at most 30 words, not ${count(page.text)}`);
      assert.ok(sentences(page.text) <= 2, `${at}: at most 2 sentences, not ${sentences(page.text)}`);
      try { checkPicture(page.art()); } catch (err) { err.message = `${at}: ${err.message}`; throw err; }
    });
  });
}
