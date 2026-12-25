import assert from 'node:assert/strict';
import test from 'node:test';
import { arrange } from '../../js/core/dom.js';

/** As much of an element as `arrange` needs. It counts how often each child has been taken out or put in. */
function box(...names) {
  const b = { childNodes: [], touched: [] };
  const child = (name) => ({ name, remove() { b.touched.push(name); b.childNodes.splice(b.childNodes.indexOf(this), 1); } });
  b.make = child;
  b.insertBefore = (n, next) => {
    const i = b.childNodes.indexOf(n);
    if (i >= 0) b.childNodes.splice(i, 1);
    b.touched.push(n.name);
    b.childNodes.splice(next ? b.childNodes.indexOf(next) : b.childNodes.length, 0, n);
  };
  b.childNodes = names.map(child);
  b.all = Object.fromEntries(b.childNodes.map((n) => [n.name, n]));
  b.order = () => b.childNodes.map((n) => n.name).join('');
  return b;
}

test('arrange touches only what has to move', () => {
  const to = (from, want, touched) => {
    const b = box(...from), nodes = [...want].map((name) => b.all[name] ?? b.make(name));
    arrange(b, nodes);
    assert.equal(b.order(), want);
    assert.deepEqual(b.touched.sort().join(''), touched, `${from} to ${want}`);
  };
  to('abcde', 'abcde', '');
  to('abcde', 'bcdea', 'a');   // from the front to the back
  to('abcde', 'eabcd', 'e');
  to('abcde', 'cbade', 'ac');  // two change places, whoever stands between them stays
  to('abcde', 'ebcda', 'ae');
  to('abc', 'cba', 'ac');
  to('abcde', 'acde', 'b');    // one leaves
  to('abcde', 'abxcde', 'x');  // one is new
  to('abcde', 'xacdeb', 'bx');
  to('', 'ab', 'ab');
  to('ab', '', 'ab');
});

test('arrange always ends in the order it was given', () => {
  let seed = 1;
  const below = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let round = 0; round < 2000; round++) {
    const from = [...'abcdefgh'].filter(() => below(3)), b = box(...from), pool = [...'abcdefghxyz'].filter(() => below(3));
    const want = pool.map((name) => [below(1000), name]).sort((p, q) => p[0] - q[0]).map(([, name]) => name);
    arrange(b, want.map((name) => b.all[name] ?? b.make(name)));
    assert.equal(b.order(), want.join(''));
    const moved = b.touched.filter((name) => from.includes(name) && want.includes(name)), both = from.filter((name) => want.includes(name));
    // the most that could have stayed: the longest row in the same order on both sides, by trying all of them
    let most = 0;
    for (let bits = 0; bits < 1 << both.length; bits++) {
      const some = both.filter((_, i) => bits & (1 << i));
      if (some.length > most && some.every((name, i) => !i || want.indexOf(some[i - 1]) < want.indexOf(name))) most = some.length;
    }
    assert.equal(moved.length, both.length - most);
  }
});
