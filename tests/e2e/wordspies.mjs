// Plays complete Word Spies games through the real UI on both seats: node tests/e2e/wordspies.mjs [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { APP_NAME } from '../../js/config.js';
import { SIZE, SPIES, canClue, canGuess, canPick, checkClue, setup } from '../../js/games/wordspies/logic.js';

const PORT = Number(process.env.WORDSPIES_PORT ?? 5108);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const AWAKE = 340; // words take clicks 300 ms after it becomes possible to guess
const every = Array.from({ length: SIZE }, (_, i) => i);

function watch(page) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

/** Both players in the harness, side by side. */
async function open(query = '', { reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  const page = await context.newPage();
  watch(page);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=wordspies${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    await frame.waitForSelector('.g-wordspies .ws-card', { timeout: 15000 });
    seats.push(frame);
  }
  return { page, seats, close: () => context.close() };
}

/** Both players on full screens of their own. */
async function openPair({ width, height, touch }, query, names = ['Ana', 'Maximiliana-Bernadette']) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const seats = [];
  for (const [k, role] of ['host', 'guest'].entries()) {
    const page = await context.newPage();
    watch(page);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=wordspies&role=${role}&cid=${'AB'[k]}&name=${names[k]}${query}#r=size${width}x${height}abcd`);
    seats.push(page);
  }
  for (const page of seats) await page.waitForSelector('.g-wordspies .ws-card', { timeout: 15000 });
  return { context, page: seats[0], seats, close: () => context.close() };
}

/** Only with --shots. Waits for animations to settle first. */
async function snap(page, name, ms = 1400) { if (shots) { await page.bringToFront(); await page.waitForTimeout(ms); await page.screenshot({ path: `${shots}/${name}.png` }); } }

const stateOf = (frame) => frame.evaluate(() => window.__mp?.state ?? null);
const part = (frame, id) => frame.locator(`.g-wordspies [data-testid="${id}"]`);
const has = (frame, id, text) => frame.waitForFunction(([id, text]) => document.querySelector(`[data-testid="${id}"]`)?.innerText.includes(text), [id, text], { timeout: 15000 });

/** Each page knows one key; the test lays the two together. Waits until both agree on the last action. */
async function table(seats, atLeast = 0) {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    const [a, b] = await Promise.all(seats.map(stateOf));
    if (a && b && a.last.n === b.last.n && a.last.n >= atLeast) return { ...a, keys: [a.key, b.key], views: [a, b] };
    await pause(20);
  }
  throw new Error(`the two seats never agreed on action ${atLeast}`);
}

/** Words that are `kind` on the giver's key and that their partner can still guess. */
const open_ = (t, giver, kind) => every.filter((i) => t.keys[giver][i] === kind && t.found[i] === null && !t.tried[i][1 - giver]);
const CLUES = 'zigzag umbrella velvet kangaroo thunder jigsaw waffle yoghurt quartz mystery igloo oxygen wizardry kayaking nostalgia'.split(' ');
const free = (t) => CLUES.find((w) => checkClue(t, w).word && !t.log.some((e) => e.word === w));

async function say(seats, seat, word, count, { enter = false } = {}) {
  const { n } = (await stateOf(seats[seat])).last;
  await part(seats[seat], 'clue-input').fill(enter ? `${word} ${count}` : word);
  if (enter) await part(seats[seat], 'clue-input').press('Enter'); else await part(seats[seat], `number-${count}`).click({ timeout: 9000 });
  const t = await table(seats, n + 1);
  assert.deepEqual([t.last.n, t.clue], [n + 1, { seat, word, count }], 'one click is one clue');
  await pause(AWAKE);
  return t;
}
async function press(seats, seat, id) {
  const { n } = (await stateOf(seats[seat])).last;
  await part(seats[seat], id).click({ timeout: 9000 });
  const t = await table(seats, n + 1);
  assert.equal(t.last.n, n + 1, 'one click is one move');
  return t;
}
const guess = (seats, seat, i) => press(seats, seat, `word-${i}`);
/** Straight to the game, for the parts of a test that are not about the interface. */
async function quick(seats, seat, action) {
  const { n } = (await stateOf(seats[seat])).last;
  await seats[seat].evaluate((a) => window.__mp.api.dispatch(a), action);
  return table(seats, n + 1);
}
/** Plays on without mistakes until `turns` are left. Finds `each` spies per turn. */
async function burn(seats, turns, each = 0) {
  let t = await table(seats);
  while (t.left > turns && !t.over) {
    const giver = t.giver ?? 0;
    if (t.phase === 'clue') t = await quick(seats, giver, { type: 'clue', word: free(t), count: 1 });
    for (let k = 0; k < each && t.phase === 'guess'; k++) t = await quick(seats, 1 - giver, { type: 'guess', i: open_(t, giver, 'agent')[0] });
    if (t.phase === 'guess' && t.clue) t = t.hits ? await quick(seats, 1 - giver, { type: 'stop' }) : await quick(seats, 1 - giver, { type: 'guess', i: open_(t, giver, 'bystander')[0] });
  }
  return t;
}

// The complete vocabulary of the table. Anything else on screen would be advice, a caption or a note.
const NAME = '(?:You|Ana|Ben|Wolfgang|Maximiliana-Bern\\w*)', WORD = '[A-Z]{3,10}';
const ALLOWED = [
  /^\d+$/, /^of 15$/, /^of$/, /^15$/, /^spies$/, /^turns?$/, /^Clues$/, /^Stop$/, /^✕$/, /^Sudden death$/, /^Your$/, /^Their$/, /^Your clue$/,
  new RegExp(`^${NAME}(?:'s)?$`), /^'s clue$/, new RegExp(`^(?:found ${WORD}|tried ${WORD}|stopped|met the assassin)$`),
  new RegExp(`^${WORD} is on the board$`), /^One word only$/, /^Too long$/,
];

async function checkScreen(t, seats) {
  for (const [seat, frame] of seats.entries()) {
    const view = t.views[seat];
    const seen = await frame.evaluate(() => {
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish(); // things on their way would count as overflow
      const root = document.querySelector('.g-wordspies'), $ = (q) => root.querySelector(q), text = (id) => $(`[data-testid="${id}"]`)?.textContent ?? '';
      const words = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility() && !n.parentElement.closest('.ws-dock')) words.push(n.data.trim());
      return {
        phase: root.dataset.phase, turn: root.dataset.turn, turns: text('turns'), says: text('turn'), clue: $('.ws-clue').hidden ? null : text('clue'), words,
        cards: [...root.querySelectorAll('.ws-card')].map((n) => ({ word: n.querySelector('.ws-word').textContent, face: n.dataset.face, key: n.dataset.key, pick: n.dataset.pick === 'yes', off: n.getAttribute('aria-disabled') === 'true', marked: n.querySelector('.ws-mark').classList.contains('is-on'), tokens: n.querySelectorAll('.ws-token').length })),
        controls: [...root.querySelectorAll('.ws-number, .ws-stop, .ws-input')].filter((n) => n.checkVisibility()).length,
        overflow: Math.max(document.documentElement.scrollHeight - innerHeight, root.scrollHeight - root.clientHeight, root.scrollTop, root.scrollLeft, document.documentElement.scrollWidth - innerWidth),
      };
    });
    assert.deepEqual([seen.phase, seen.turns], [view.phase, String(view.left)]);
    assert.equal(seen.clue, view.clue ? `${view.clue.word}${view.clue.count}` : view.phase === 'sudden' ? 'Sudden death' : null);
    assert.equal(seen.controls, view.over ? 0 : 12, 'field, ten numbers and Stop are always there');
    const mine = canClue(view, seat) || canGuess(view, seat), partner = await frame.evaluate(() => window.__mp.session.players[1 - window.__mp.api.seat].name);
    const says = view.over ? '' : mine ? 'Your turn' : partner.length > 8 ? 'Their turn' : `${partner}'s turn`;
    assert.deepEqual([seen.turn, seen.says], [view.over ? 'over' : mine ? 'me' : 'partner', says]);
    for (const i of every) {
      const card = seen.cards[i], kinds = view.keys ? [view.keys[0][i], view.keys[1][i]] : [view.key[i]];
      assert.equal(card.word, view.words[i]);
      assert.equal(card.key, ['agent', 'assassin'].find((k) => kinds.includes(k)) ?? 'bystander', 'my key, and both once the game is over');
      const fatal = view.over && !view.over.won && view.over.i === i, turned = view.last.kind === 'bystander' && view.last.i === i; // shows a face for a moment
      const face = fatal ? (view.over.reason === 'assassin' ? 'assassin' : 'passer') : view.found[i] !== null ? 'spy' : view.tried[i].every(Boolean) || turned ? 'passer' : 'word';
      if (!(turned && card.face === 'word')) assert.equal(card.face, face, `${view.words[i]} after ${view.last.type}`);
      assert.deepEqual([card.pick, card.off], [canPick(view, seat, i), !canPick(view, seat, i)]);
      assert.equal(card.marked, view.marks.includes(i));
      assert.equal(card.tokens, view.tried[i].filter(Boolean).length);
    }
    assert.ok(seen.overflow <= 0, `page scrolls by ${seen.overflow}px`);
    await becomes(async () => (await Promise.all(['found-0', 'found-1', 'spies'].map((id) => part(frame, id).textContent()))).map(Number),
      [...[0, 1].map((s) => view.found.filter((by) => by === s).length), view.found.filter((by) => by !== null).length], 'who found how many, the same for both');
    const known = new Set([...view.words, ...view.log.filter((e) => e.word).map((e) => e.word)]);
    for (const w of seen.words) assert.ok(known.has(w) || ALLOWED.some((r) => r.test(w)), `unexpected text on the table: "${w}"`);
    if (!view.over) assert.deepEqual([view.keys, 'seed' in view, view.key.filter((k) => k === 'agent').length], [null, false, 9], 'my key and nothing more');
  }
}

/** Nothing overlaps, nothing sticks out, every word can be read, and fingers have room. */
async function checkLayout(seats, { touch }, label) {
  for (const [seat, frame] of seats.entries()) {
    const bad = await frame.evaluate((touch) => {
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish();
      const root = document.querySelector('.g-wordspies'), out = [], all = root.getBoundingClientRect(), low = all.height <= 500;
      const inside = (a, b, by = 1) => a.left >= b.left - by && a.right <= b.right + by && a.top >= b.top - by && a.bottom <= b.bottom + by;
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const ink = (node) => { const r = document.createRange(); r.selectNodeContents(node); return r.getBoundingClientRect(); };
      const letters = (r) => ({ left: r.left, right: r.right, top: r.top + r.height * .2, bottom: r.bottom - r.height * .2 }); // without the air above and below them
      const boxes = [['sign', '.ws-sign'], ['board', '.ws-board'], ['desk', '.ws-desk'], ['result', '.ws-dock'], ['clues', '.ws-log']].map(([n, q]) => [n, root.querySelector(q)])
        .filter(([, n]) => n.checkVisibility()).map(([n, x]) => [n, x.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      boxes.forEach(([n, a], i) => {
        if (!inside(a, all)) out.push(`${n} sticks out`);
        for (const [m, b] of boxes.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
      });
      if (!low && root.querySelector('.ws-city').getBoundingClientRect().height < 96) out.push('there is no room for the city');
      const cards = [...root.querySelectorAll('.ws-card')];
      cards.forEach((card, i) => {
        const a = card.getBoundingClientRect(), up = card.dataset.face === 'word', word = card.querySelector(up ? '.ws-word' : '.ws-name'), r = ink(word);
        if (!inside(a, all)) out.push(`card ${i} sticks out`);
        if (!inside(r, a, 0)) out.push(`"${word.textContent}" does not fit its card`);
        if (up && parseFloat(getComputedStyle(word).fontSize) < (all.width < 600 ? 9.5 : 13)) out.push(`"${word.textContent}" is only ${getComputedStyle(word).fontSize}`);
        if (up) for (const s of card.querySelectorAll('.ws-key svg, .ws-token')) if (s.checkVisibility() && hit(s.getBoundingClientRect(), letters(r))) out.push(`a symbol covers "${word.textContent}"`);
        if (touch && !low && Math.min(a.width, a.height) < 44) out.push(`card ${i} is smaller than 44 px`);
        for (const b of cards.slice(i + 1)) if (hit(a, b.getBoundingClientRect())) out.push(`cards ${i} overlap`);
      });
      const sign = ['.ws-turn', '.ws-clue', '.ws-news', '.ws-log-btn'].map((q) => root.querySelector(q)).filter((n) => n.checkVisibility() && n.textContent).map((n) => { const r = letters(ink(n)), b = n.getBoundingClientRect(); return [n.className, { ...r, left: Math.max(r.left, b.left), right: Math.min(r.right, b.right) }]; });
      sign.forEach(([n, a], i) => { if (!inside(a, root.querySelector('.ws-sign').getBoundingClientRect())) out.push(`${n} leaves the sign`); if (a.right - a.left < 20) out.push(`${n} is squeezed`); for (const [m, b] of sign.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`); });
      const said = root.querySelector('.ws-turn'), px = parseFloat(getComputedStyle(said).fontSize);
      if (root.dataset.turn === 'me' && px < (all.width < 560 || low ? 19 : 26)) out.push(`"Your turn" is only ${px} px high`);
      const buttons = [...root.querySelectorAll('.ws-number, .ws-stop, .ws-input')].filter((n) => n.checkVisibility()).map((n) => [n.dataset.testid, n.getBoundingClientRect()]);
      buttons.forEach(([n, a], i) => {
        if (!inside(a, all, 0)) out.push(`${n} sticks out`);
        if (touch && !low && Math.min(a.width, a.height) < 44) out.push(`${n} is smaller than 44 px`);
        for (const [m, b] of buttons.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
      });
      const end = root.querySelector('.ws-dock > *');
      if (end && !inside(end.getBoundingClientRect(), all)) out.push('the result sticks out');
      return out;
    }, touch);
    assert.deepEqual(bad, [], `${label}, seat ${seat}`);
  }
}

/** Keeps a list of everything this seat tells the other page beside its moves, and of every sound. */
const spyOn = (frame) => frame.evaluate(async () => {
  const { api } = window.__mp, send = api.send, { sound } = await import('/js/core/sound.js'), play = sound.play.bind(sound);
  window.sent = []; window.heard = []; window.woke = [];
  document.querySelector('.ws-turn').addEventListener('animationstart', (e) => window.woke.push(Math.round(e.elapsedTime + parseFloat(getComputedStyle(e.target).animationDuration) * 1000)));
  api.send = (type, payload, opts) => { window.sent.push([type, payload]); return send(type, payload, opts); };
  sound.play = (name) => { window.heard.push(name); play(name); };
});
const shown = (frame, id) => part(frame, id).isVisible();
const count = (frame, name) => frame.evaluate((name) => window.heard.filter((x) => x === name).length, name);
const hears = (frames, name, n = 1) => Promise.all(frames.map((f) => becomes(() => count(f, name), n, `the sound "${name}"`)));
/** What these seats hear from now on. */
const since = async (frames) => { const from = await Promise.all(frames.map((f) => f.evaluate(() => window.heard.length))); return () => Promise.all(frames.map((f, k) => f.evaluate((n) => window.heard.slice(n), from[k]))); };
const becomes = async (what, want, text) => { for (const end = Date.now() + 9000; Date.now() < end;) { if (JSON.stringify(await what()) === JSON.stringify(want)) return; await pause(25); } assert.deepEqual(await what(), want, text); };

try {
  // 1. A whole game on a desk, both seats, through the interface alone.
  let desk = await open('&seed=5&lag=20'), { page, seats } = desk, [ana, ben] = seats;
  let t = await table(seats);
  await checkScreen(t, seats);
  await checkLayout(seats, {}, 'harness at the start');
  for (const f of seats) await spyOn(f);
  assert.deepEqual([t.phase, t.giver, t.left], ['clue', null, 9]);
  const busy = await ana.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations === Infinity).map(({ effect: { target, pseudoElement } }) => [target.tagName, pseudoElement, target.ownerSVGElement]).filter(([, , inside]) => inside));
  assert.deepEqual(busy, [], 'nothing inside the big drawing moves all the time: that would keep a phone awake');

  await part(ben, 'clue-input').fill('river'); // drafting ahead
  await part(ana, 'clue-input').pressSequentially('zig');
  await ben.waitForSelector('[data-testid="typing"]:not([hidden])', { timeout: 9000 });
  assert.equal(await ben.evaluate(() => document.body.innerText.toLowerCase().includes('zig')), false, 'a sign that they type, never what');
  // The sign also woke up when the game began. On a busy PC the first frame, and with it that event, comes late.
  for (const f of seats) await f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { window.woke = []; r(); }))));
  t = await say(seats, 0, free(t), 3);
  await checkScreen(t, seats);
  assert.deepEqual(await Promise.all(seats.map((f) => part(f, 'clue').getAttribute('data-by'))), ['me', 'partner']);
  await hears(seats, 'morse');
  const wakes = (want) => Promise.all(seats.map((f, k) => becomes(() => f.evaluate(() => window.woke), want[k], 'the sign wakes up once when the turn comes')));
  await wakes([[], [620]]);
  assert.equal(await part(ana, 'clue-input').inputValue(), '', 'my field is free again');
  assert.equal(await part(ben, 'clue-input').inputValue(), 'river', 'the draft stays');
  assert.equal(await shown(ben, 'typing'), false);
  assert.deepEqual(await part(ben, 'stop').getAttribute('aria-disabled'), 'true', 'nobody may stop before the first right guess');

  // The one who guesses thinks aloud: flags for both to see, and the giver sees where they point. Never the other way round.
  const spots = open_(t, 0, 'agent');
  await part(ben, `word-${spots[1]}`).click({ button: 'right' });
  await part(ben, `word-${spots[2]}`).click({ button: 'right' });
  await part(ben, `word-${spots[2]}`).click({ button: 'right' });
  await becomes(async () => (await table(seats)).marks, [spots[1]]);
  await checkScreen(await table(seats), seats);
  await part(ben, `word-${spots[3]}`).hover();
  await ana.waitForSelector(`[data-testid="partner-pointer"][data-at="${spots[3]}"]:not([hidden])`, { timeout: 9000 });
  await snap(page, 'harness-thinking', 500);
  for (const i of [spots[0], spots[4], 12]) await part(ana, `word-${i}`).hover();
  const quiet = await since([ana]);
  await part(ana, `word-${spots[0]}`).click({ button: 'right', force: true });
  await part(ana, `word-${spots[0]}`).click({ force: true });
  await pause(350);
  assert.equal(await shown(ana, 'partner-pointer'), false, 'it goes when they look elsewhere');
  assert.equal(await shown(ben, 'partner-pointer'), false);
  const told = (await ana.evaluate(() => window.sent)).map(([type]) => type);
  assert.deepEqual([...new Set(told)], ['ws.typing'], 'where the giver points never leaves their page');
  assert.deepEqual((await table(seats)).marks, [spots[1]], 'and the giver cannot set flags or guess');
  assert.deepEqual(await quiet(), [[]], 'and nothing is heard either');
  console.log('ok  typing sign, kept draft, flags for both, pointer in one direction only');

  const right = await since(seats);
  t = await guess(seats, 1, spots[0]);
  await checkScreen(t, seats);
  await hears(seats, 'lamp');
  assert.deepEqual(await right(), [['lamp'], ['lamp']], 'all there is to hear is the light going on');
  assert.equal(await part(ben, 'news').textContent(), `You found ${t.words[spots[0]].toUpperCase()}`);
  assert.equal(await part(ana, 'news').textContent(), `Ben found ${t.words[spots[0]].toUpperCase()}`);
  await part(ben, `word-${spots[2]}`).hover();
  await part(ben, `word-${spots[1]}`).click();
  t = await table(seats, t.last.n + 1);
  await part(ben, `word-${spots[3]}`).hover();
  await ana.waitForSelector(`[data-testid="partner-pointer"][data-at="${spots[3]}"]:not([hidden])`, { timeout: 9000 });
  t = await press(seats, 1, 'stop');
  assert.deepEqual([t.phase, t.giver, t.left, t.marks, t.clue], ['clue', 1, 8, [], null], 'flags go with the turn, and the roles swap');
  await checkScreen(t, seats);
  assert.equal(await shown(ana, 'partner-pointer'), false);
  await becomes(() => ben.evaluate(() => window.heard.filter((x) => x === 'turn').length), 1, 'a chime when it becomes my turn');
  await wakes([[], [620]]); // still Ben's turn: now he gives the clue

  // A passer-by ends the turn and stays marked for the one who tried. The other one may still guess that word.
  const both = open_(t, 0, 'agent').find((i) => t.keys[1][i] === 'bystander');
  t = await say(seats, 1, 'river', 2, { enter: true });
  await wakes([[620], [620]]);
  t = await guess(seats, 0, both);
  assert.deepEqual([t.phase, t.giver, t.tried[both]], ['clue', 0, [true, false]]);
  await hears(seats, 'passer');
  assert.equal(await part(ben, 'news').textContent(), `Ana tried ${t.words[both].toUpperCase()}`);
  await pause(1300);
  assert.deepEqual(await Promise.all(seats.map((f) => count(f, 'bell'))), [1, 1], 'the clock struck when Ben stopped, not for a passer-by');
  await checkScreen(t, seats);
  t = await say(seats, 0, free(t), 9);
  t = await guess(seats, 1, both);
  assert.equal(t.found[both], 1);

  // The rest without mistakes. When Ana's key is empty, Ben gives every clue that is left.
  while (open_(t, 0, 'agent').length) t = await guess(seats, 1, open_(t, 0, 'agent')[0]);
  assert.deepEqual([t.phase, t.done, t.giver], ['clue', [true, false], 1], 'the turn ends by itself when nothing is left to find');
  t = await say(seats, 1, free(t), 1);
  t = await guess(seats, 0, open_(t, 1, 'agent')[0]);
  t = await press(seats, 0, 'stop');
  assert.deepEqual([t.giver, t.phase], [1, 'clue'], 'Ana has no clues left to give');
  await checkScreen(t, seats);
  await becomes(async () => (await Promise.all(seats.map((f) => part(f, 'spies').textContent()))).map(Number), [15 - open_(t, 1, 'agent').length, 15 - open_(t, 1, 'agent').length]);
  t = await say(seats, 1, free(t), 0, { enter: true });
  while (!t.over) t = await guess(seats, 0, open_(t, 1, 'agent')[0]);
  assert.deepEqual([t.over.won, t.over.reason, t.over.spies], [true, 'all', SPIES]);
  for (const f of seats) await has(f, 'result', 'All 15 spies found');
  assert.deepEqual(await Promise.all(seats.map((f) => f.$$eval('.ws-win.is-lit', (n) => n.length))), [15, 15], 'every window is lit');
  await checkScreen(t, seats);
  await checkLayout(seats, {}, 'harness at the end');
  await hears(seats, 'win');
  await hears(seats, 'lamp', 14); // the last one is the win
  await part(ana, 'clues').click();
  assert.deepEqual(await part(ana, 'log').locator('.ws-said > span').allTextContents(), t.log.filter((e) => e.type === 'clue').map((e) => e.word).reverse(), 'every clue is still there');
  assert.equal(await part(ana, 'log').locator('.ws-guesses > span').count(), t.log.filter((e) => e.type === 'guess').length);
  await part(ana, 'clues').press('Escape').catch(() => ana.press('.ws-close', 'Escape'));
  await snap(page, 'harness-win', 300);
  console.log(`ok  a win through the interface, ${t.last.n} moves`);

  await ben.click('[data-testid="result"] [data-testid="play-again"]');
  await becomes(async () => (await table(seats)).last.n, 0);
  t = await table(seats);
  await checkScreen(t, seats);
  assert.deepEqual([t.over, t.log, await part(ana, 'spies').textContent(), await part(ana, 'news').textContent()], [null, [], '0', '']);
  console.log('ok  play again deals a new table to both');

  // 2. Clues that are not allowed: a shake and a few words. The draft stays, nothing is sent.
  const word = t.words[7], longest = t.words.toSorted((a, b) => b.length - a.length)[0];
  await ana.evaluate(() => { window.heard = []; });
  for (const [text, reason] of [[word, `${word.toUpperCase()} is on the board`], [`${word}s`, `${word.toUpperCase()} is on the board`], [`Super${word}`, `${word.toUpperCase()} is on the board`], [longest.slice(0, -1), `${longest.toUpperCase()} is on the board`],
    ['two words', 'One word only'], ['?!', 'One word only'], ['a'.repeat(28), 'Too long']]) {
    await part(ana, 'clue-input').fill(text);
    assert.deepEqual(await ana.evaluate(() => { // in one go: the shake is short
      const $ = (q) => document.querySelector(`.g-wordspies ${q}`);
      $('[data-testid="number-2"]').click();
      return [$('[data-testid="refused"]').textContent, $('.ws-field').classList.contains('is-shaking'), $('.ws-input').value];
    }), [reason, true, text.slice(0, 32)]);
  }
  await part(ana, 'clue-input').fill('');
  await part(ana, 'number-2').click();
  assert.equal(await part(ana, 'refused').textContent(), '', 'an empty field only shakes');
  await part(ana, 'clue-input').fill('<b>zig</b>');
  await part(ana, 'clue-input').press('Enter');
  await pause(200);
  assert.equal((await table(seats)).last.n, 0);
  assert.deepEqual(await ana.evaluate(() => window.heard), [], 'seeing it is enough');

  // 3. Quick fingers: a double click is one clue, and a click in the first 300 ms was aimed at the moment before.
  await part(ana, 'clue-input').fill(free(t));
  const early = ben.evaluate(() => new Promise((done) => {
    const root = document.querySelector('.g-wordspies'), n = () => window.__mp.state.last.n;
    const watcher = new MutationObserver(() => {
      if (root.dataset.phase !== 'guess') return;
      watcher.disconnect();
      const from = performance.now(), all = () => { if (performance.now() - from < 270) root.querySelectorAll('.ws-card').forEach((c) => c.click()); }; // a busy PC may be late
      const mouse = (type) => root.querySelector('.ws-card').dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, detail: 1, pointerType: 'mouse' }));
      all();
      for (const ms of [60, 150, 240]) setTimeout(all, ms);
      setTimeout(() => mouse('pointerdown'), 200); // a press that begins too early does not count either
      setTimeout(() => mouse('click'), 420);
      setTimeout(() => done(n()), 700);
    });
    watcher.observe(root, { attributes: true, attributeFilter: ['data-phase'] });
  }));
  await part(ana, 'number-1').dblclick();
  assert.equal(await early, 1, 'one clue and no guess');
  await ana.evaluate(() => document.querySelectorAll('.g-wordspies .ws-number, .g-wordspies .ws-stop, .g-wordspies .ws-card').forEach((n) => n.click()));
  await pause(200);
  t = await table(seats);
  assert.equal(t.last.n, 1, 'out of turn nothing does anything');
  console.log('ok  refused clues, double clicks, early clicks and clicks out of turn change nothing');

  // 4. Either page can be refreshed in the middle of a turn, and everything works from the keyboard.
  await part(ana, 'clue-input').fill('halfway');
  await part(ben, `word-${open_(t, 0, 'agent')[0]}`).click({ button: 'right' });
  t = await table(seats, 2);
  for (const [button, id, k] of [['#rh', '#host', 0], ['#rg', '#guest', 1]]) {
    await page.click(button);
    await pause(250);
    seats[k] = await (await page.waitForSelector(id)).contentFrame();
    await seats[k].waitForSelector('.g-wordspies .ws-card', { timeout: 15000 });
    const now = await table(seats, t.last.n);
    assert.deepEqual([now.words, now.keys, now.clue, now.marks, now.last.n], [t.words, t.keys, t.clue, t.marks, t.last.n]);
    await checkScreen(now, seats);
  }
  [ana, ben] = seats;
  assert.equal(await part(ana, 'clue-input').inputValue(), 'halfway', 'the draft survives a refresh');
  await ana.waitForFunction(() => window.__mp.session.partnerOnline);
  await ben.waitForFunction(() => window.__mp.session.partnerOnline);
  await pause(AWAKE);
  const target = open_(t, 0, 'agent')[0], from = target % 5 ? target - 1 : target + 1;
  await part(ben, `word-${from}`).focus();
  await part(ben, `word-${from}`).press(target % 5 ? 'ArrowRight' : 'ArrowLeft');
  await ana.waitForSelector(`[data-testid="partner-pointer"][data-at="${target}"]:not([hidden])`, { timeout: 9000 });
  await part(ben, `word-${target}`).press('f');
  await becomes(async () => (await table(seats)).marks, []);
  await part(ben, `word-${target}`).press('Enter');
  t = await table(seats, t.last.n + 2);
  assert.equal(t.found[target], 1);
  console.log('ok  refresh on both sides in mid-turn, draft kept, playable from the keyboard');

  // 5. The assassin.
  for (const f of seats) await spyOn(f); // these pages are new
  t = await guess(seats, 1, open_(t, 0, 'assassin')[0]);
  assert.deepEqual([t.over.won, t.over.reason, t.over.spies], [false, 'assassin', 1]);
  await hears(seats, 'sting');
  for (const f of seats) await has(f, 'result', 'The assassin');
  await checkScreen(t, seats);
  assert.equal(await part(ana, 'news').textContent(), 'Ben met the assassin');
  await snap(page, 'harness-assassin');
  await desk.close();
  console.log('ok  the assassin ends it for both');

  // 6. Sudden death, lost and won. Motion off.
  for (const [seed, win] of [[11, false], [12, true]]) {
    desk = await open(`&seed=${seed}`, { reducedMotion: 'reduce' });
    ({ page, seats } = desk);
    t = await burn(seats, 0, win ? 1 : 0);
    assert.deepEqual([t.phase, t.giver, t.clue, t.left], ['sudden', null, null, 0]);
    await pause(AWAKE);
    await checkScreen(t, seats);
    await checkLayout(seats, {}, 'sudden death');
    if (win) {
      for (let k = 0; !t.over; k++) { const seat = open_(t, k % 2, 'agent').length ? 1 - (k % 2) : k % 2; t = await guess(seats, seat, open_(t, 1 - seat, 'agent')[0]); }
      assert.deepEqual([t.over.won, t.over.reason], [true, 'all']);
      for (const f of seats) await has(f, 'result', 'At dawn');
    } else {
      t = await guess(seats, 1, open_(t, 0, 'agent')[0]);
      t = await guess(seats, 0, open_(t, 1, 'bystander')[0]);
      assert.deepEqual([t.over.won, t.over.reason], [false, 'dawn']);
      for (const f of seats) await has(f, 'result', 'Caught at dawn');
      assert.equal(await seats[0].locator('.ws-list .by-both .ws-said').textContent(), 'Sudden death');
    }
    await checkScreen(t, seats);
    await desk.close();
  }
  console.log('ok  sudden death, lost and won');

  // 7. Every size, with the widest words, a long name and the longest clue. A phone taps, holds and types.
  const width = (s) => setup({ seed: String(s) }).words.filter((w) => w.length === 8).length;
  const wide = Array.from({ length: 300 }, (_, s) => s).sort((a, b) => width(b) - width(a))[0];
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 717, height: 854 }, { width: 390, height: 844, touch: true }, { width: 360, height: 640, touch: true }, { width: 768, height: 1024, touch: true }, { width: 844, height: 390, touch: true }]) {
    const label = `${size.width}x${size.height}`, pair = await openPair(size, `&seed=${wide}`, size.width === 360 || size.width === 717 ? ['Wolfgang', 'Ben'] : undefined);
    ({ seats } = pair);
    t = await table(seats);
    assert.deepEqual(t.words, setup({ seed: String(wide) }).words);
    await checkLayout(seats, size, `${label} at the start`);
    const place = () => Promise.all(seats.map((f) => f.$$eval('.ws-desk, .ws-sign', (all) => all.map((n) => { const r = n.getBoundingClientRect(), s = n.querySelector('.ws-turn')?.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, s?.x ?? 0, s ? s.y + s.height / 2 : 0].map(Math.round).join(); }).join(' | '))));
    const where = await place();
    t = await quick(seats, 0, { type: 'clue', word: 'counterrevolutionaries', count: 9 });
    await checkLayout(seats, size, `${label} with a long clue`);
    await checkScreen(t, seats);
    if (size.touch) {
      await pause(AWAKE);
      const cdp = await pair.context.newCDPSession(seats[1]), [first, second] = open_(t, 0, 'agent');
      const spot = async (i) => { const b = await part(seats[1], `word-${i}`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      await seats[1].bringToFront();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await spot(first)] });
      await seats[0].waitForSelector(`[data-testid="partner-pointer"][data-at="${first}"]:not([hidden])`, { timeout: 9000 });
      await pause(520);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      t = await table(seats, 2);
      assert.deepEqual([t.marks, t.hits], [[first], 0], 'holding a word flags it, and does not guess');
      await pause(150);
      await part(seats[1], `word-${second}`).tap();
      t = await table(seats, 3);
      assert.equal(t.found[second], 1, 'a tap guesses');
    } else t = await quick(seats, 1, { type: 'guess', i: open_(t, 0, 'agent')[0] });
    await quick(seats, 1, { type: 'mark', i: open_(t, 0, 'agent')[1], on: true });
    await checkLayout(seats, size, `${label} while guessing`);
    await snap(seats[1], `${label}-guessing`);
    await snap(seats[0], `${label}-watching`, 200);
    t = await burn(seats, 3, 1);
    await checkLayout(seats, size, `${label} late at night`);
    assert.deepEqual(await place(), where, 'the controls and the sign never move');
    if (await shown(seats[0], 'clues')) {
      await part(seats[0], 'clues').click();
      assert.equal(await part(seats[0], 'log').isVisible(), true);
      await snap(seats[0], `${label}-clues`, 400);
      await seats[0].click('.ws-close');
    } else assert.equal(await part(seats[0], 'log').isVisible(), true, 'every clue stays in view');
    if (size.touch && size.height > 500) {
      // The keyboard opens: everything a clue needs is above it.
      const giver = t.giver, phone = seats[giver];
      await phone.bringToFront();
      for (const seen of [size.height - 330, 348]) {
        await phone.evaluate((h) => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => h }); visualViewport.dispatchEvent(new Event('resize')); }, seen);
        await phone.waitForFunction((h) => document.getElementById('app').getBoundingClientRect().height === h, seen);
        await pause(60);
        await checkLayout([phone], size, `${label} with ${seen} px above the keyboard`);
        await checkScreen({ ...t, views: [t.views[giver]] }, [phone]).catch((err) => { if (!/page scrolls/.test(err.message)) throw err; });
      }
      await part(phone, 'clue-input').tap();
      await part(phone, 'clue-input').fill(`${free(t)}`);
      await snap(phone, `${label}-keyboard`, 300);
      await part(phone, 'number-2').tap();
      t = await table(seats, t.last.n + 1);
      assert.equal(t.phase, 'guess');
      assert.equal(await phone.evaluate(() => document.activeElement?.tagName), 'BODY', 'the keyboard closes');
      await phone.evaluate(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); });
      assert.deepEqual(await place(), where);
      t = await quick(seats, 1 - giver, { type: 'guess', i: open_(t, giver, 'agent')[0] });
    }
    while (!t.over) {
      if (t.phase === 'clue') t = await quick(seats, t.giver ?? 0, { type: 'clue', word: free(t), count: 1 });
      const seat = [0, 1].find((s) => open_(t, 1 - s, 'agent').some((i) => canPick(t, s, i)));
      t = await quick(seats, seat, { type: 'guess', i: open_(t, 1 - seat, 'agent')[0] });
    }
    for (const f of seats) await has(f, 'result', 'All 15 spies found');
    await checkLayout(seats, size, `${label} at the end`);
    await snap(seats[0], `${label}-win`);
    await pair.close();
    console.log(`ok  ${label}: nothing overlaps, every word fits${size.touch ? ', holding, tapping and typing work' : ''}`);
  }

  // 8. Rematches leave nothing behind.
  const long = await openPair({ width: 900, height: 700 }, '&seed=3', ['Ana', 'Ben']);
  ({ seats } = long);
  const cdps = await Promise.all(seats.map((p) => long.context.newCDPSession(p)));
  const listeners = async () => (await Promise.all(cdps.map(async (c) => { await c.send('HeapProfiler.collectGarbage'); return (await c.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSEventListeners').value; })));
  for (const c of cdps) await c.send('Performance.enable');
  const rounds = async (n) => {
    for (let k = 0; k < n; k++) {
      t = await table(seats);
      const round = await seats[0].evaluate(() => window.__mp.api.round);
      t = await quick(seats, 0, { type: 'clue', word: free(t), count: 1 });
      t = await quick(seats, 1, { type: 'guess', i: open_(t, 0, 'assassin')[0] });
      await seats[0].evaluate(() => window.__mp.api.rematch());
      for (const p of seats) await p.waitForFunction((r) => window.__mp.api.round === r + 1 && window.__mp.state.last.n === 0, round, { timeout: 9000 });
    }
    await pause(2600); // results that were still on their way
  };
  await rounds(2);
  const first = await listeners();
  await rounds(6);
  const later = await listeners();
  assert.ok(later.every((n, k) => n <= first[k] + 12), `listeners grew from ${first} to ${later}`);
  for (const p of seats) assert.deepEqual([await p.locator('.g-wordspies').count(), await p.locator('[data-testid="result"]').count()], [1, 0], 'and no old result opens over the new table');
  await long.close();
  console.log('ok  rematches leave nothing behind');

  // 9. Somebody who looks at another tab is called back.
  const away = await openPair({ width: 900, height: 700 }, '&seed=3', ['Ana', 'Ben']);
  ({ seats } = away);
  const hide = (f, on) => f.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  for (const f of seats) await spyOn(f);
  t = await table(seats);
  await hide(seats[1], true);
  assert.equal(await seats[1].title(), '● Your turn', 'either may start');
  t = await quick(seats, 1, { type: 'clue', word: free(t), count: 1 });
  await becomes(() => seats[1].title(), APP_NAME);
  t = await quick(seats, 0, { type: 'guess', i: open_(t, 1, 'bystander')[0] });
  await becomes(() => seats[1].title(), APP_NAME);
  t = await quick(seats, 0, { type: 'clue', word: free(t), count: 1 });
  await becomes(() => seats[1].title(), '● Your turn');
  await becomes(() => seats[1].evaluate(() => window.heard.filter((x) => x === 'turn').length), 1);
  await hide(seats[1], false);
  assert.equal(await seats[1].title(), APP_NAME);
  await away.close();
  console.log('ok  tab title and chime when it becomes my turn');

  assert.deepEqual(problems, []);
  console.log('wordspies e2e passed');
} finally {
  await browser.close();
  server.close();
}
