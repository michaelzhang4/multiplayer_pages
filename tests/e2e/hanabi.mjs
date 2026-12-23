// Plays complete Hanabi games through the real UI on both seats: node tests/e2e/hanabi.mjs [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { RANKS, SUITS, touched } from '../../js/games/hanabi/logic.js';
import { botAction, slowAction } from './hanabi-bot.mjs';

const PORT = Number(process.env.HANABI_PORT ?? 5105);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function watch(page) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

/** Both players in the harness, side by side. */
async function open({ query = '', reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  const page = await context.newPage();
  watch(page);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=hanabi${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    await frame.waitForSelector('.g-hanabi .hb-card', { timeout: 15000 });
    seats.push(frame);
  }
  return { page, seats, close: () => context.close() };
}

/** Both players on full screens of their own. */
async function openPair({ width, height, touch }, query) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const seats = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Maximiliana-Bernadette']]) {
    const page = await context.newPage();
    watch(page);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=hanabi&role=${role}&cid=${cid}&name=${name}${query}#r=size${width}x${height}abcd`);
    seats.push(page);
  }
  for (const page of seats) await page.waitForSelector('.g-hanabi .hb-card', { timeout: 15000 });
  return { page: seats[0], seats, close: () => context.close() };
}

/** Only with --shots: waits for animations to settle first. */
async function snap(page, name) { if (shots) { await page.bringToFront(); await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${name}.png` }); } }

const stateOf = (frame) => frame.evaluate(() => window.__mp?.state ?? null);

/** Both players' views laid over each other give the bot every hand. Waits until they agree on the last action. */
async function merged(seats, atLeast = 0) {
  for (let i = 0; i < 200; i++) {
    const [a, b] = await Promise.all(seats.map(stateOf));
    if (a && b && a.last.n === b.last.n && a.last.n >= atLeast) return { ...a, hands: [b.hands[0], a.hands[1]], deck: [], views: [a, b] };
    await pause(25);
  }
  throw new Error(`the two seats never agreed on action ${atLeast}`);
}

/** Every move is this one click. */
const control = (action) => (action.type === 'pass' ? 'pass' : action.type === 'clue' ? `clue-${action.kind}-${action.value}` : `${action.type}-${action.card}`);
const click = (frame, testid) => frame.click(`.g-hanabi [data-testid="${testid}"]`, { timeout: 5000 });

// The complete vocabulary of the table. Anything else on screen would be advice, a caption or a note.
const NAME = '(?:You|Ana|Ben|Maximiliana-Bern\\w*)';
const CARD = `(?:${SUITS.join('|')}) [1-5]`;
const ALLOWED = [
  /^\d+$/, /^of$/, /^score$/, /^(?:clue|fuse|misplay|card)s?$/, /^Play$/, /^Discard$/, /^Pass$/, /^History$/,
  /^Your hand$/, /^Your turn$/, /^Their turn$/, new RegExp(`^${NAME}'s (?:hand|turn)$`),
  new RegExp(`^${NAME} (?:hinted (?:${SUITS.join('|')}|[1-5])|(?:played|misplayed|discarded) ${CARD}|passed)$`),
];

async function checkScreen(state, seats) {
  for (const [seat, frame] of seats.entries()) {
    const seen = await frame.evaluate(() => {
      const root = document.querySelector('.g-hanabi'), $ = (q) => root.querySelector(q), text = (id) => $(`[data-testid="${id}"]`)?.textContent;
      const ids = (q) => [...root.querySelectorAll(q)].map((n) => Number(n.dataset.cardId));
      const words = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility() && !n.parentElement.closest('.hb-dock, .hb-fx')) words.push(n.data.trim());
      return {
        numbers: ['score', 'max-score', 'clues', 'deck'].map(text), words, turn: root.dataset.turn,
        mine: ids('.hb-zone--mine .hb-card'), theirs: ids('.hb-zone--partner .hb-card'), glowing: ids('.is-told').sort((a, b) => a - b),
        told: [...root.querySelectorAll('.hb-told')].map((n) => n.textContent + (n.querySelector('i')?.className ?? '')),
        controls: [...root.querySelectorAll('[data-testid^="clue-"]')].filter((n) => n.checkVisibility()).length,
        overflow: Math.max(document.documentElement.scrollHeight - innerHeight, root.scrollHeight - root.clientHeight, root.scrollLeft, root.scrollTop, document.documentElement.scrollWidth - innerWidth),
      };
    });
    const view = state.views[seat];
    assert.deepEqual(seen.numbers, [state.score, state.max, state.clues, view.deck].map(String));
    assert.deepEqual([seen.mine, seen.theirs], [view.hands[seat], view.hands[1 - seat]].map((h) => h.map((c) => c.id)), 'cards lie in hand order');
    for (const hand of [seen.mine, seen.theirs]) assert.deepEqual(hand, [...hand].sort((a, b) => b - a), 'newest on the left');
    assert.deepEqual(seen.glowing, state.last.type === 'clue' && !state.over ? [...state.last.cards].sort((a, b) => a - b) : []);
    assert.deepEqual(seen.told, view.hands[1 - seat].map(({ know }) => (know.rank ?? '') + (know.suit ? `suit-${know.suit}` : '')), 'under a partner card: what they were told, or nothing');
    assert.equal(seen.controls, state.over ? 0 : 10, 'the hint pad is always there');
    assert.ok(seen.overflow <= 0, `page scrolls by ${seen.overflow}px`);
    for (const w of seen.words) assert.ok(ALLOWED.some((r) => r.test(w)), `unexpected text on the table: "${w}"`);
  }
}

/** Nothing overlaps, nothing sticks out, and fingers have room. */
async function checkLayout(seats, { touch }, label) {
  for (const frame of seats) {
    const bad = await frame.evaluate((touch) => {
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish(); // cards still sliding into place
      const root = document.querySelector('.g-hanabi'), out = [], all = root.getBoundingClientRect();
      const boxes = [['partner hand', '.hb-zone--partner .hb-hand'], ['pad', '.hb-pad'], ['partner head', '.hb-zone--partner .hb-head'], ['stats', '.hb-stats'], ['sky', '.hb-sky'], ['news', '.hb-news'],
        ['my head', '.hb-zone--mine .hb-head'], ['my hand', '.hb-zone--mine .hb-hand'], ['result', '.hb-dock']].map(([n, q]) => [n, root.querySelector(q).getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      boxes.forEach(([n, a], i) => {
        if (a.left < all.left - 1 || a.right > all.right + 1 || a.top < all.top - 1 || a.bottom > all.bottom + 1) out.push(`${n} sticks out`);
        for (const [m, b] of boxes.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
      });
      const buttons = [...root.querySelectorAll('.hb-hint, .hb-act')].filter((n) => n.checkVisibility()).map((n) => [n.dataset.testid, n.getBoundingClientRect(), n]);
      buttons.forEach(([n, a, node], i) => {
        if (a.bottom > all.bottom || a.right > all.right || a.left < all.left) out.push(`${n} sticks out`);
        if (node.scrollWidth > node.clientWidth + 1) out.push(`${n} is too narrow for its label`);
        if (touch && node.matches('.hb-hint') && Math.min(a.width, a.height) < 44) out.push(`${n} is smaller than 44 px`);
        for (const [m, b] of buttons.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
      });
      const [play, discard] = ['play', 'discard'].map((k) => root.querySelector(`.hb-act[data-testid^="${k}-"]`)?.getBoundingClientRect());
      if (touch && play?.height && discard.top - play.bottom < 9) out.push('Play and Discard are too close for a thumb');
      const burst = root.querySelector('.hb-fw__burst').getBoundingClientRect();
      if (Math.min(burst.width, burst.height) < 44) out.push(`fireworks are only ${Math.round(burst.height)} px high`);
      return out;
    }, touch);
    assert.deepEqual(bad, [], label);
  }
}

async function playOut({ page, seats }, label, { until = Infinity, choose = botAction, each, quick = false } = {}) {
  let state = await merged(seats);
  while (!state.over && state.last.n < until) {
    const { n } = state.last;
    const action = choose(state), me = seats[state.turn];
    if (quick) await me.evaluate((a) => window.__mp.api.dispatch(a), action); else await click(me, control(action));
    state = await merged(seats, n + 1);
    assert.equal(state.last.n, n + 1, 'one click is one move');
    await checkScreen(state, seats);
    await each?.(state);
    if ([6, 30].includes(state.last.n)) await snap(page, `${label}-${state.last.n}`);
  }
  return state;
}

try {
  // 1. A perfect show, then a rematch, side by side on a desktop.
  const desk = await open({ query: '&seed=1&lag=30' });
  await snap(desk.page, 'desk-0');
  let end = await playOut(desk, 'desk');
  assert.equal(end.over.reason, 'perfect');
  assert.equal(end.views[1].hands[1].every((c) => c.suit), true, 'hands are open at the end');
  for (const frame of desk.seats) await frame.waitForFunction(() => document.querySelector('[data-testid="result"]')?.innerText.includes('Perfect show'), null, { timeout: 8000 });
  await snap(desk.page, 'desk-end');
  console.log(`ok  perfect show through the UI in ${end.last.n} clicks`);

  await desk.seats[1].click('[data-testid="result"] [data-testid="play-again"]');
  for (let i = 0; i < 200 && (await stateOf(desk.seats[0]))?.over; i++) await desk.page.waitForTimeout(50);
  let again = await merged(desk.seats);
  assert.equal(again.last.n, 0); assert.equal(again.over, null); assert.equal(again.score, 0);
  await checkScreen(again, desk.seats);
  assert.equal(await desk.seats[0].textContent('[data-testid="news"]'), '', 'nothing has happened yet, so nothing is said');
  console.log('ok  play again starts a fresh deal for both');

  // 2. A hint for something they do not hold: a shake, and nothing else.
  let me = desk.seats[again.turn], theirs = again.hands[1 - again.turn];
  const empty = [...SUITS.map((v) => ['colour', v]), ...RANKS.map((v) => ['rank', v])].filter(([k, v]) => !touched(theirs, k, v).length);
  assert.ok(empty.length, 'this deal has a colour or number to miss');
  for (const [kind, value] of empty) {
    const before = JSON.stringify(await stateOf(me));
    assert.equal(await me.$eval('[data-testid="hint-pad"]', (n) => new Set([...n.children].map((x) => { const { opacity, cursor } = getComputedStyle(x); return [opacity, cursor, x.disabled, x.getAttribute('aria-disabled')].join(); })).size), 1, 'no button gives away that it would miss');
    await click(me, `clue-${kind}-${value}`);
    assert.equal(await me.$eval(`[data-testid="clue-${kind}-${value}"]`, (n) => n.classList.contains('is-no')), true, 'it shakes');
    await pause(450);
    assert.equal(JSON.stringify(await stateOf(me)), before, 'and costs nothing');
    assert.equal(await me.$eval(`[data-testid="clue-${kind}-${value}"]`, (n) => n.classList.contains('is-no')), false);
  }
  again = await playOut(desk, 'again', { until: 4 });
  console.log(`ok  ${empty.length} hints that touch nothing change nothing`);

  // 3. A click in the first 300 ms of my turn was aimed at the moment before it.
  me = desk.seats[1 - again.turn];
  const early = me.evaluate(() => new Promise((done) => {
    const root = document.querySelector('.g-hanabi'), n = () => window.__mp.state.last.n;
    const watcher = new MutationObserver(() => {
      if (root.dataset.turn !== 'me') return;
      watcher.disconnect();
      const at = n(), press = () => root.querySelectorAll('[data-testid^="play-"], [data-testid^="clue-"]').forEach((b) => b.click());
      press();
      for (const ms of [60, 150, 240]) setTimeout(press, ms);
      // A press that begins too early does not count either, however late it ends.
      const b = root.querySelector('[data-testid^="play-"]'), mouse = (type) => b.dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, detail: 1 }));
      setTimeout(() => mouse('pointerdown'), 200);
      setTimeout(() => mouse('click'), 420);
      setTimeout(() => done({ at, now: n(), turn: root.dataset.turn }), 700);
    });
    watcher.observe(root, { attributes: true, attributeFilter: ['data-turn'] });
  }));
  await click(desk.seats[again.turn], control(botAction(again)));
  const outcome = await early;
  assert.deepEqual([outcome.now, outcome.turn], [outcome.at, 'me'], 'early clicks are ignored');
  again = await playOut(desk, 'again', { until: again.last.n + 3 });
  // And while it is not my turn, nothing I press does anything.
  const waiting = desk.seats[1 - again.turn];
  await waiting.evaluate(() => document.querySelectorAll('.g-hanabi .hb-hint, .g-hanabi .hb-act').forEach((b) => b.click()));
  await pause(300);
  assert.equal((await merged(desk.seats)).last.n, again.last.n);
  console.log('ok  early clicks and clicks out of turn are ignored');

  // 4. Either page can be refreshed mid-game, and everything works from the keyboard.
  await desk.page.click('#rg');
  await pause(300);
  desk.seats[1] = await (await desk.page.waitForSelector('#guest')).contentFrame();
  await desk.seats[1].waitForSelector('.g-hanabi .hb-card', { timeout: 15000 });
  again = await merged(desk.seats, again.last.n);
  await checkScreen(again, desk.seats);
  const rank = again.hands[1 - again.turn][0].rank, clues = again.clues;
  await desk.seats[again.turn].waitForSelector(`[data-testid="clue-rank-${rank}"][aria-disabled="false"]`);
  await desk.seats[again.turn].locator(`[data-testid="clue-rank-${rank}"]`).press('Enter');
  again = await merged(desk.seats, again.last.n + 1);
  assert.deepEqual([again.last.type, again.last.value, again.clues], ['clue', rank, clues - 1]);
  await checkScreen(again, desk.seats);
  await desk.seats[0].click('[data-testid="history"]');
  const log = await desk.seats[0].$$eval('.hb-log li', (n) => n.map((x) => x.textContent));
  assert.equal(log.length, again.last.n);
  for (const line of log) assert.ok(ALLOWED.at(-1).test(line), `history: "${line}"`);
  await desk.seats[0].press('.hb-close', 'Escape');
  assert.equal(await desk.seats[0].isVisible('[data-testid="history-panel"]'), false);
  await playOut(desk, 'refreshed', { until: again.last.n + 3 });
  console.log('ok  refresh mid-game, keyboard hint, short history');
  await desk.close();

  // 5. Reckless play burns the third fuse: a loss that names the score.
  const lose = await open({ query: '&seed=2', reducedMotion: 'reduce' });
  end = await playOut(lose, 'lose', { choose: (s) => ({ type: 'play', card: s.hands[s.turn].toSorted((a, b) => b.rank - a.rank)[0].id }) });
  assert.equal(end.over.reason, 'fuses');
  for (const frame of lose.seats) await frame.waitForFunction(() => document.querySelector('[data-testid="result"]')?.innerText.includes('Out of fuses'), null, { timeout: 8000 });
  await snap(lose.page, 'lose-end');
  console.log('ok  third fuse ends the show');
  await lose.close();

  // 6. Every size, whole games (tapped through on one phone, otherwise dispatched to save time): no fuse limit and two 5s thrown away, so the show ends below 25 long after the deck ran out.
  const opts = encodeURIComponent(JSON.stringify({ fuses: 'none' }));
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 717, height: 854 }, { width: 390, height: 844, touch: true }, { width: 360, height: 640, touch: true }, { width: 768, height: 1024, touch: true }]) {
    const label = `${size.width}x${size.height}`, low = await openPair(size, `&seed=3&opts=${opts}`);
    await checkLayout(low.seats, size, `${label} at the start`);
    const pad = () => Promise.all(low.seats.map((f) => f.$eval('.hb-pad', (n) => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); })));
    const where = await pad();
    let wasted = 0, afterDeck = 0;
    end = await playOut(low, label, {
      quick: size.width !== 390,
      choose: (s) => {
        const five = s.hands[s.turn].find((c) => c.rank === 5 && s.fireworks[c.suit] < 4);
        if (five && wasted < 2) { wasted++; return { type: 'play', card: five.id }; }
        if (!s.views[0].deck) afterDeck++;
        return slowAction(s);
      },
      each: async (s) => { if (s.over) return; assert.deepEqual(await pad(), where, 'the pad never moves'); if (s.last.n % 9 && s.views[0].deck) return; await checkLayout(low.seats, size, `${label} after ${s.last.n}`); },
    });
    assert.equal(end.over.reason, 'maximum'); assert.ok(end.max < 25 && afterDeck > 4, `${end.max}, ${afterDeck}`);
    for (const frame of low.seats) await frame.waitForFunction((t) => document.querySelector('[data-testid="result"]')?.innerText.includes(t), `${end.max} of ${end.max}`, { timeout: 8000 });
    await pause(900);
    await checkLayout(low.seats, size, `${label} at the end`);
    await snap(low.page, `${label}-end`);
    console.log(`ok  ${label}: ${end.max} of ${end.max}, ${afterDeck} moves after the deck ran out, layout holds throughout`);
    await low.close();
  }

  assert.deepEqual(problems, []);
  console.log('hanabi e2e passed');
} finally {
  await browser.close();
  server.close();
}
