// The animals cut in two that Better Halves and Heads and Tails share. Whether they look right is for the eye; this checks what both games count on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHICK_SVG, HEADS, TAILS, animalSVG, headArt, isHead, isTail, tailArt } from '../../js/games/_animals/animals.js';

const HALVES = [...HEADS.map((id) => ({ id, art: headArt(id), svg: animalSVG(id, null, { owners: [0, 1] }) })), ...TAILS.map((id) => ({ id, art: tailArt(id), svg: animalSVG(null, id, { owners: [0, 1] }) }))];
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`);

/** Throws unless every tag is closed in the right order and every element, attribute and value is one that a drawing needs. */
const NUMBER = /^-?\d*\.?\d+$/, COLOUR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|none|var\(--p[01]\))$/;
const VALUES = {
  class: /^animal( [\w -]+)?$/, 'data-half': /^(head|tail)$/, viewBox: /^\d+ 0 \d+ \d+$/, 'aria-hidden': /^true$/, transform: /^matrix\(-1 0 0 1 520 0\)$/, d: /^[MLHVCQZ\d. -]+$/,
  style: /^width:\d+px;height:300px;overflow:hidden$/, fill: COLOUR, stroke: COLOUR, 'stroke-linejoin': /^round$/, 'stroke-linecap': /^round$/,
  ...Object.fromEntries(['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'stroke-width'].map((k) => [k, NUMBER])),
};
function parse(markup) {
  const open = [], all = [];
  let end = 0;
  for (const m of markup.matchAll(/<(\/?)([a-z]+)((?: [\w:-]+="[^"<>]*")*)(\/?)>/g)) {
    assert.equal(m.index, end, `not a tag: ${markup.slice(end, end + 80)}`);
    end = m.index + m[0].length;
    if (m[1]) { assert.equal(open.pop(), m[2], `</${m[2]}> closes the wrong element`); continue; }
    assert.match(m[2], /^(svg|g|path|circle|ellipse)$/);
    const list = [...m[3].matchAll(/ ([\w:-]+)="([^"]*)"/g)], at = Object.fromEntries(list.map((a) => [a[1], a[2]]));
    assert.equal(list.length, Object.keys(at).length, `an attribute is there twice: ${m[0]}`);
    for (const [key, value] of Object.entries(at)) assert.match(value, VALUES[key] ?? /(?!)/, `${key}="${value}"`);
    all.push({ name: m[2], at });
    if (!m[4]) open.push(m[2]);
  }
  assert.equal(end, markup.length, `not a tag: ${markup.slice(end, end + 80)}`);
  assert.deepEqual(open, [], 'everything is closed');
  return all;
}

/** The outline of an element as lists of points. Our paths use only M L H V C Q Z. */
function outline({ name, at }) {
  if (name !== 'path') {
    const rx = +(at.r ?? at.rx), ry = +(at.r ?? at.ry);
    return [Array.from({ length: 49 }, (_, i) => [+at.cx + rx * Math.cos(i * Math.PI / 24), +at.cy + ry * Math.sin(i * Math.PI / 24)])];
  }
  const lines = [];
  let line, x, y;
  const go = (...p) => {
    const from = [x, y], n = p.length;
    [x, y] = p.at(-1);
    if (n === 1) { line.push([x, y]); return; }
    for (let i = 1; i <= 16; i++) {
      const t = i / 16, u = 1 - t, w = n === 2 ? [u * u, 2 * u * t, t * t] : [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
      line.push([0, 1].map((k) => [from, ...p].reduce((sum, q, j) => sum + q[k] * w[j], 0)));
    }
  };
  for (const [, c, rest] of at.d.matchAll(/([MLHVCQZ])([^MLHVCQZ]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number), size = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 1 }[c];
    assert.ok(n.length % size === 0 && (n.length > 0) === (c !== 'Z'), `${c}${rest}`);
    if (c === 'Z') line.push(line[0]);
    for (let i = 0; i < n.length; i += size) {
      if (c === 'M' && !i) { [x, y] = n; line = [[x, y]]; lines.push(line); } else if (c === 'H') go([n[i], y]); else if (c === 'V') go([x, n[i]]);
      else go(...Array.from({ length: size / 2 }, (_, k) => [n[i + k * 2], n[i + k * 2 + 1]]));
    }
  }
  return lines;
}
const inside = (lines, x, y) => lines.reduce((odd, line) => line.reduce((o, [ax, ay], i) => {
  const [bx, by] = line[(i + 1) % line.length];
  return (ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay) ? !o : o;
}, odd), false);
const onLine = (lines, x, y, reach) => lines.some((line) => line.some(([bx, by], i) => {
  const [ax, ay] = line[i && i - 1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2 <= reach * reach;
}));
/** The elements of a drawing with their outline, as they are painted inside a group with these settings. */
const painted = (nodes, group) => nodes.filter((n) => 'd' in n.at || 'cx' in n.at).map((n) => ({ ...group, ...n.at, lines: outline(n) }));
const INK = { fill: '#000', stroke: '#12151d', 'stroke-width': 6 };

test('there are 12 heads and 12 tails, and every one has a drawing of its own', () => {
  assert.equal(HEADS.length, 12); assert.equal(TAILS.length, 12);
  assert.equal(new Set(HALVES.map((h) => h.art)).size, 24, 'no two halves share a drawing, so none is a placeholder');
  for (const { id, art } of HALVES) {
    const nodes = parse(art), colours = new Set(nodes.flatMap((n) => [n.at.fill, n.at.stroke]).filter((c) => c && c !== 'none'));
    assert.ok(nodes.length >= 3 && colours.size >= 2, `${id} is only a sketch`);
  }
  assert.ok(HEADS.every((id) => isHead(id) && !isTail(id)) && TAILS.every((id) => isTail(id) && !isHead(id)));
});

test('all 144 animals and all single halves are complete markup without ids', () => {
  for (const h of [...HEADS, null]) for (const t of [...TAILS, null]) for (const options of [undefined, { owners: [0, 1] }, { owners: [1, 0], flip: true, cls: 'big one' }]) {
    const nodes = parse(animalSVG(h, t, options));
    assert.deepEqual(nodes.map((n) => n.at['data-half']).filter(Boolean), [t && 'tail', h && 'head'].filter(Boolean));
    assert.equal(nodes[0].at.viewBox, '0 0 520 300');
  }
  parse(CHICK_SVG);
});

test('the borders use the colours of their owners', () => {
  const colours = (...args) => { const svg = animalSVG(...args); return ['head', 'tail'].map((half) => svg.split(`data-half="${half}"`)[1]?.split('data-half')[0].match(/var\(--p\d\)|#f5f0e6(?=" stroke-width="22")/g)?.join()); };
  assert.deepEqual(colours('wolf', 'gecko', { owners: [0, 1] }), ['var(--p0)', 'var(--p1)']);
  assert.deepEqual(colours('wolf', 'gecko', { owners: [1, 1] }), ['var(--p1)', 'var(--p1)']);
  assert.deepEqual(colours('wolf', 'gecko', { owners: [2, null] }), ['#f5f0e6', '#f5f0e6']);
  assert.deepEqual(colours('wolf', 'gecko'), [undefined, undefined]);
});

test('odd ids and options change nothing and get nowhere into the markup', () => {
  const odd = ['"><script>alert(1)</script>', '__proto__', 'constructor', 'toString', 'Wolf', 'wolf ', '', 0, 1, NaN, true, {}, [], ['wolf'], { toString: () => 'wolf' }, undefined, () => 'wolf'];
  for (const id of odd) {
    assert.ok(!isHead(id) && !isTail(id));
    assert.equal(headArt(id), headArt(HEADS[0])); assert.equal(tailArt(id), tailArt(TAILS[0]));
    assert.equal(animalSVG(id, id), animalSVG(HEADS[0], TAILS[0]));
  }
  const plain = animalSVG('wolf', 'gecko'), pale = animalSVG('wolf', 'gecko', { owners: [2, 2] });
  for (const options of [null, undefined, 0, 'x', [], {}, { cls: '"><b>' }, { cls: 'a"b' }, { cls: 'a\nb' }, { cls: ['big'] }, { cls: { toString: () => 'big' } }, { cls: 5 }, { cls: null }, { owners: null }, { flip: 0 }]) assert.equal(animalSVG('wolf', 'gecko', options), plain);
  for (const owners of [['"><b>', '"><b>'], ['0', '1'], [{}, []], [[0], [1]], [true, NaN], [-1, 1.5], {}, 'ab', true, 7]) assert.equal(animalSVG('wolf', 'gecko', { owners }), pale);
  assert.equal(animalSVG('wolf', 'gecko', { flip: '"><b>' }), animalSVG('wolf', 'gecko', { flip: true }));
  assert.equal(animalSVG(), animalSVG(HEADS[0], TAILS[0]));
});

test('every half fills the middle from the back at 120 to the belly at 225, and runs on beyond it', () => {
  for (const { id, art } of HALVES) {
    const out = isHead(id) ? 1 : -1, parts = painted(parse(art), INK);
    // A tail goes on under the head. If it ended at the middle, the page would shine through between the two as a thin light line.
    for (const x of isHead(id) ? [259.9] : [260.1, 252, 244.1]) {
      const here = parts.filter((p) => p.fill !== 'none' && p.lines.some((line) => line.some(([a]) => a <= x) && line.some(([a]) => a >= x)));
      const full = Array.from({ length: 521 }, (_, i) => 100 + i / 4).filter((y) => here.some((p) => inside(p.lines, x, y)));
      near(full[0], 120, .5, `${id}, back at ${x}`); near(full.at(-1), 225, .5, `${id}, belly at ${x}`);
      assert.equal(full.length, (full.at(-1) - full[0]) * 4 + 1, `${id} has a gap at ${x}`);
    }
    // On its own side the outline may leave at once, as the first spike of the crocodile does. On the other side it has to run on straight.
    for (const y of [120, 225]) for (const [x, reach] of [[260 - 2 * out, 3], [260 + 15 * out, .5]]) assert.ok(parts.some((p) => p.stroke === INK.stroke && onLine(p.lines, x, y, reach)), `${id}: no outline at ${x}, ${y}`);
  }
});

test('every half stands on the ground and stays in its box, border included', () => {
  for (const { id, svg } of HALVES) {
    const nodes = parse(svg), from = nodes.findIndex((n) => n.at['stroke-width'] === '22'), to = nodes.findIndex((n, i) => i > from && !('d' in n.at || 'cx' in n.at));
    const lines = painted(nodes.slice(from, to), { 'stroke-width': 22 });
    const all = lines.flatMap((p) => p.lines.flat().map(([x, y]) => [x, y, p['stroke-width'] / 2]));
    const [left, top, right, bottom] = [Math.min(...all.map(([x, , w]) => x - w)), Math.min(...all.map(([, y, w]) => y - w)), Math.max(...all.map(([x, , w]) => x + w)), Math.max(...all.map(([, y, w]) => y + w))];
    assert.ok(top >= 0 && (isHead(id) ? left >= 0 : right <= 520), `${id} leaves the box: ${[left, top, right].map(Math.round)}`);
    near(bottom, 280, 4, `${id}, lower edge of its feet`);
    // The side of the other half: only the body may go there.
    const over = lines.flatMap((p) => p.lines.flat()).filter(([x, y]) => (isHead(id) ? x > 260 : x < 260) && Math.abs(y - 120) > .1 && Math.abs(y - 225) > .1);
    assert.deepEqual(over, [], `${id} reaches into the other half`);
  }
});

test('the border runs around everything that is drawn', () => {
  for (const { id, art, svg } of HALVES) {
    const parts = painted(parse(art), INK), nodes = parse(svg), from = nodes.findIndex((n) => n.at['stroke-width'] === '22');
    const border = painted(nodes.slice(from, nodes.findIndex((n, i) => i > from && !('d' in n.at || 'cx' in n.at))), { 'stroke-width': 22 });
    // The border comes first: it is nearly always the answer.
    const covered = (x, y) => (isHead(id) ? x > 257 : x < 263) || border.some((p) => onLine(p.lines, x, y, p['stroke-width'] / 2))
      || parts.some((p) => (p.fill !== 'none' && inside(p.lines, x, y)) || (p.stroke !== 'none' && onLine(p.lines, x, y, p['stroke-width'] / 2)));
    for (const p of parts) if (p.stroke !== 'none') for (const line of p.lines) for (let i = 0; i < line.length; i += 4) for (let a = 0; a < 8; a++) {
      const r = p['stroke-width'] / 2 + 7, x = line[i][0] + r * Math.cos(a * Math.PI / 4), y = line[i][1] + r * Math.sin(a * Math.PI / 4);
      assert.ok(covered(x, y), `${id}: no border at ${Math.round(x)}, ${Math.round(y)}`);
    }
  }
});

test('the module is small and fetches nothing', () => {
  const source = readFileSync(new URL('../../js/games/_animals/animals.js', import.meta.url), 'utf8');
  assert.ok(Buffer.byteLength(source) < 45_000, `${Buffer.byteLength(source)} bytes`);
  assert.doesNotMatch(source, /\bimport\b|https?:|url\(|<style|<image|<use|\bdocument\b|\bwindow\b|Math\.random|\bDate\b/);
});
