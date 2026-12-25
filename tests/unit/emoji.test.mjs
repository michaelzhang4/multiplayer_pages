// The emoji on offer, and the check on what a partner's page calls an emoji.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUPS, QUICK, countUse, findEmoji, isEmoji, quickRow } from '../../js/core/emoji.js';

test('everything on offer is one emoji, shown as a picture, and offered once', () => {
  const all = GROUPS.flatMap(([, list]) => list);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 400);
  for (const e of [...all, ...QUICK]) {
    assert.ok(isEmoji(e), e);
    assert.ok(/\p{Emoji_Presentation}|\uFE0F/u.test(e), `${e} would show as plain text`);
  }
  assert.ok(QUICK.every((e) => all.includes(e)));
  assert.ok(['😛', '😜', '🤪', '😝'].every((e) => QUICK.includes(e)), 'faces with the tongue out');
});

test('any emoji a phone can type is one', () => {
  for (const e of ['😛', '❤️', '❤', '👍🏽', '🇩🇪', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '1️⃣', '#️⃣', '👩‍🚀', '👩🏿‍🚀', '👨‍👩‍👧‍👦', '🧑🏻‍❤️‍💋‍🧑🏿', '🏳️‍🌈', '🏴‍☠️', '🐦‍🔥', '🙂‍↔️', '🏃🏽‍♀️‍➡️', '⁉️', '🫩']) assert.ok(isEmoji(e), e);
});

test('nothing else is', () => {
  for (const v of ['', ' ', 'a', '1', '#', '123', ':)', '<b>', '<img src=x onerror=alert(1)>', 'javascript:alert(1)', '😛a', 'a😛', '😛 ', ' 😛', '😛\n', '😛😛', '🇩', '\uFE0F', '\u200D', '\u200D😛', '😛\u200D', '\uD83D', '\uDE1B',
    '\u202E😛', '😛\u202E', `😛${'\uFE0F'.repeat(3)}`, `😛${'\u0301'.repeat(30)}`, Array(20).fill('😛').join('\u200D'), '\u{E0061}\u{E007F}', `🏴${'\u{E0061}'.repeat(30)}\u{E007F}`,
    null, undefined, 0, 5, true, {}, [], ['😛'], { length: 2 }, Object('😛')]) assert.ok(!isEmoji(v), JSON.stringify(v));
});

test('emoji are picked out of what was typed', () => {
  assert.deepEqual(findEmoji('hi 😛there 👩‍🚀!1 🇩🇪❤️'), ['😛', '👩‍🚀', '🇩🇪', '❤️']);
  assert.deepEqual(findEmoji('only words, 100%'), []);
  assert.ok(findEmoji('😛'.repeat(100_000)).length <= 400);
});

test('what is used most comes first, and habits may change', () => {
  assert.deepEqual(quickRow(), QUICK);
  let used = {};
  for (const e of ['🎂', '😛', '😛', '🦖', '🦖', '🦖']) used = countUse(used, e);
  const row = quickRow(used);
  assert.deepEqual(row.slice(0, 5), ['🦖', '😛', '🎂', '😂', '😜']);
  assert.equal(row.length, QUICK.length);
  assert.equal(new Set(row).size, row.length);
  for (let i = 0; i < 500; i++) used = countUse(used, '🦖');
  for (let i = 0; i < 45; i++) used = countUse(used, '🍕');
  assert.equal(quickRow(used)[0], '🍕');
  assert.ok(Object.values(used).every((n) => n < 40));
  assert.deepEqual(quickRow({ '<b>': 9, constructor: 5, '🎂': 'many', '😎': 2 }), ['😎', ...QUICK.filter((e) => e !== '😎')], 'what somebody else wrote into the storage does not matter');
});
