// Plays complete Hanabi games through the real UI on both seats: node tests/e2e/hanabi.mjs [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { botAction, slowAction } from './hanabi-bot.mjs';

const PORT = Number(process.env.HANABI_PORT ?? 5105);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [];

async function open({ width, height, query = '', reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, deviceScaleFactor: width < 700 ? 2 : 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=hanabi${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    await frame.waitForSelector('.g-hanabi .hb-card', { timeout: 15000 });
    seats.push(frame);
  }
  return { page, seats, close: () => context.close() };
}

/** Only with --shots: waits for animations to settle first. */
async function snap(page, name) { if (shots) { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${name}.png` }); } }

const stateOf = (frame) => frame.evaluate(() => window.__mp?.state ?? null);

/** Both players' views laid over each other give the bot every hand. Waits until they agree on the last action. */
async function merged(seats, atLeast = 0) {
  for (let i = 0; i < 200; i++) {
    const [a, b] = await Promise.all(seats.map(stateOf));
    if (a && b && a.last.n === b.last.n && a.last.n >= atLeast) return { ...a, hands: [b.hands[0], a.hands[1]], deck: [], views: [a, b] };
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`the two seats never agreed on action ${atLeast}`);
}

const click = (frame, testid) => frame.click(`.g-hanabi [data-testid="${testid}"]`, { timeout: 5000 });
const clickCard = (frame, id) => frame.click(`.g-hanabi [data-card-id="${id}"]`, { timeout: 5000, position: { x: 14, y: 40 } });

async function perform(state, seats, action) {
  const me = seats[state.turn];
  if (action.type === 'pass') return click(me, 'pass');
  if (action.type !== 'clue') { await clickCard(me, action.card); return click(me, action.type); }
  if (state.last.n % 3 === 1) { // via one of the partner's cards
    const card = state.hands[1 - state.turn].find((c) => (action.kind === 'rank' ? c.rank : c.suit) === action.value);
    await clickCard(me, card.id);
    await click(me, `offer-${action.kind}`);
  } else await click(me, `clue-${action.kind}-${action.value}`);
  const ringed = await me.$$eval('.g-hanabi .is-target', (n) => n.map((x) => Number(x.dataset.cardId)));
  const expected = state.hands[1 - state.turn].filter((c) => (action.kind === 'rank' ? c.rank : c.suit) === action.value).map((c) => c.id);
  assert.deepEqual(ringed, expected, 'the preview rings exactly the cards the clue touches');
  return click(me, 'clue-confirm');
}

async function checkScreen(state, seats) {
  for (const [seat, frame] of seats.entries()) {
    const seen = await frame.evaluate(() => {
      const text = (id) => document.querySelector(`.g-hanabi [data-testid="${id}"]`)?.textContent;
      const box = document.querySelector('.g-hanabi');
      return {
        score: text('score'), max: text('max-score'), clues: text('clues'), deck: text('deck'),
        note: document.querySelector('.g-hanabi [data-testid="deck-empty"]:not([hidden])')?.textContent ?? null,
        own: [...document.querySelectorAll('.hb-zone--mine .hb-card')].map((n) => n.getAttribute('aria-label')),
        overflow: Math.max(document.documentElement.scrollHeight - innerHeight, box.scrollHeight - box.clientHeight, document.documentElement.scrollWidth - innerWidth),
      };
    });
    assert.deepEqual([seen.score, seen.max, seen.clues, seen.deck], [state.score, state.max, state.clues, state.views[0].deck].map(String));
    assert.equal(seen.note, !state.over && !state.views[0].deck ? `Deck is empty. Keep going until you reach ${state.max}.` : null);
    assert.equal(seen.own.length, state.views[seat].hands[seat].length);
    assert.ok(seen.overflow <= 0, `page scrolls by ${seen.overflow}px`);
  }
}

async function playOut({ page, seats }, label, { until = Infinity, choose = botAction } = {}) {
  let state = await merged(seats);
  while (!state.over && state.last.n < until) {
    await perform(state, seats, choose(state));
    state = await merged(seats, state.last.n + 1);
    await checkScreen(state, seats);
    if ([6, 30].includes(state.last.n)) await snap(page, `${label}-${state.last.n}`);
  }
  return state;
}

try {
  // 1. A perfect show, then a rematch, side by side on a desktop.
  const desk = await open({ width: 1440, height: 900, query: '&seed=1&lag=30' });
  await snap(desk.page, 'desk-0');
  let end = await playOut(desk, 'desk');
  assert.equal(end.over.reason, 'perfect');
  assert.equal(end.views[1].hands[1].every((c) => c.suit), true, 'hands are open at the end');
  for (const frame of desk.seats) await frame.waitForFunction(() => document.body.innerText.includes('Perfect show'), null, { timeout: 8000 });
  await snap(desk.page, 'desk-end');
  console.log(`ok  perfect show through the UI in ${end.last.n} actions`);

  await desk.seats[1].click('[data-testid="result"] [data-testid="play-again"]');
  for (let i = 0; i < 200 && (await stateOf(desk.seats[0]))?.over; i++) await desk.page.waitForTimeout(50);
  let again = await merged(desk.seats);
  assert.equal(again.last.n, 0); assert.equal(again.over, null); assert.equal(again.score, 0);
  again = await playOut(desk, 'again', { until: 4 });
  assert.equal(again.last.n, 4);
  console.log('ok  play again starts a fresh deal for both');

  // Either page can be refreshed mid-game, and everything works from the keyboard.
  await desk.page.click('#rg');
  await desk.page.waitForTimeout(300);
  desk.seats[1] = await (await desk.page.waitForSelector('#guest')).contentFrame();
  await desk.seats[1].waitForSelector('.g-hanabi .hb-card', { timeout: 15000 });
  again = await merged(desk.seats, 4);
  await checkScreen(again, desk.seats);
  const me = desk.seats[again.turn], rank = again.hands[1 - again.turn][0].rank;
  await me.locator(`[data-testid="clue-rank-${rank}"]`).press('Enter');
  assert.equal((await merged(desk.seats)).last.n, 4, 'choosing a clue does not give it yet');
  assert.equal(await me.evaluate(() => document.activeElement.dataset.testid), 'clue-confirm');
  await me.locator('[data-testid="clue-confirm"]').press('Enter');
  again = await merged(desk.seats, 5);
  assert.equal(again.last.type, 'clue');
  assert.deepEqual(await desk.seats[again.turn].$$eval('.hb-zone--mine .is-told', (n) => n.map((x) => Number(x.dataset.cardId))), again.last.cards);
  await playOut(desk, 'refreshed', { until: 8 });
  console.log('ok  refresh mid-game and keyboard clue');
  await desk.close();

  // 2. Reckless play burns the third fuse: a loss that names the score.
  const lose = await open({ width: 1440, height: 900, query: '&seed=2', reducedMotion: 'reduce' });
  end = await playOut(lose, 'lose', { choose: (s) => ({ type: 'play', card: s.hands[s.turn].toSorted((a, b) => b.rank - a.rank)[0].id }) });
  assert.equal(end.over.reason, 'fuses');
  for (const frame of lose.seats) await frame.waitForFunction(() => document.body.innerText.includes('Out of fuses'), null, { timeout: 8000 });
  await snap(lose.page, 'lose-end');
  console.log('ok  third fuse ends the show');
  await lose.close();

  // 3. No fuse limit and a 5 thrown away early: finishes below 25, long after the deck ran out.
  const opts = encodeURIComponent(JSON.stringify({ fuses: 'none' }));
  const low = await open({ width: 1440, height: 900, query: `&seed=3&opts=${opts}` });
  let wasted = 0, afterDeck = 0;
  end = await playOut(low, 'low', { choose: (s) => {
    const five = s.hands[s.turn].find((c) => c.rank === 5 && s.fireworks[c.suit] < 4);
    if (five && wasted < 4) { wasted++; return { type: 'play', card: five.id }; }
    if (!s.views[0].deck) afterDeck++;
    return slowAction(s);
  } });
  assert.equal(end.over.reason, 'maximum'); assert.ok(end.strikes >= 3 && end.max < 25);
  assert.ok(afterDeck > 4, `the game went on for ${afterDeck} turns after the deck ran out`);
  for (const frame of low.seats) await frame.waitForFunction((n) => document.body.innerText.includes(`${n}, the most this deal still allowed`), end.max, { timeout: 8000 });
  await snap(low.page, 'low-end');
  console.log(`ok  finished at the lowered maximum of ${end.max} with ${end.strikes} misplays, ${afterDeck} turns after the deck ran out`);
  await low.close();

  assert.deepEqual(problems, []);
  console.log('hanabi e2e passed');
} finally {
  await browser.close();
  server.close();
}
