// The partner's page reloads while I am in the middle of something. Their page then sends everything once more, and mine must not
// drop what I was doing: a gem I have taken, a raised card or die, half a word, a line I am drawing.
//   node tests/e2e/comeback.mjs [game ...]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { findTrio } from '../../js/games/lanterns/logic.js';
import { decode, matching } from '../../js/games/monsters/board.js';

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer(0), base = `http://localhost:${server.address().port}/index.html`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const problems = [];

const stateOf = (page) => page.evaluate(() => window.__mp.state);
const act = (page, action) => page.evaluate((a) => window.__mp.api.dispatch(a), action);
const id = (page, name) => page.locator(`[data-testid="${name}"]`);
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 });
/** Both pages have seen action n. */
const reached = (pages, n) => Promise.all(pages.map((p) => until(p, (n) => window.__mp?.state?.last?.n >= n, n)));

/** Each brings the guest into the middle of something and returns a function that checks it, and finishes it. */
const MIDDLE = {
  async monsters({ pages, guest }) {
    for (const page of pages) await page.evaluate(() => { window.__mp.speed = 12; });
    let s = await stateOf(guest);
    while (s.phase === 'pick' || s.turn !== 1) {
      const taken = s.players.flatMap((p) => p.team.map((m) => m.id));
      await act(pages[s.turn], s.phase === 'pick' ? { type: 'pick', id: s.offer.find((o) => !taken.includes(o)) } : { type: 'end' });
      await reached(pages, s.last.n + 1);
      s = await stateOf(guest);
    }
    await until(guest, () => document.querySelector('.g-monsters').dataset.awake === 'true' && document.querySelector('.g-monsters').dataset.turn === 'mine');
    const [a, b] = matching(decode(s.board))[0], gem = (cell) => guest.locator(`.g-monsters [data-cell="${cell}"]`);
    await gem(a).click();
    const picked = () => guest.evaluate(() => [...document.querySelectorAll('.g-monsters .is-picked')].map((n) => Number(n.dataset.cell)));
    assert.deepEqual(await picked(), [a]);
    await guest.evaluate(() => { const game = document.querySelector('.g-monsters'); window.__deaf = 0; new MutationObserver(() => { if (game.dataset.awake !== 'true') window.__deaf++; }).observe(game, { attributeFilter: ['data-awake'] }); });
    return async () => {
      assert.equal(await guest.evaluate(() => window.__deaf), 0, 'my clicks count all the while');
      assert.deepEqual(await picked(), [a], 'the gem is still taken');
      await gem(b).click();
      await reached(pages, s.last.n + 1);
      const { last } = await stateOf(guest);
      assert.deepEqual([last.type, last.seat], ['swap', 1], 'and the second click is the swap');
    };
  },

  async metals({ guest }) {
    await guest.waitForTimeout(500);
    await id(guest, 'hand-1').click();
    const raised = () => guest.locator('.g-metals .is-up').evaluateAll((all) => all.map((n) => n.dataset.testid));
    assert.deepEqual(await raised(), ['hand-1']);
    return async () => assert.deepEqual(await raised(), ['hand-1'], 'the metal is still raised');
  },

  async caravan({ pages, host, guest }) {
    if ((await stateOf(host)).turn === 0) { await act(host, { type: 'play', card: '+11', n: 0 }); await reached(pages, 1); }
    const s = await stateOf(guest), load = () => guest.evaluate(() => [0, 1, 2, 3].map((k) => document.querySelectorAll(`.g-caravan .cv-mine .cv-piece[data-kind="${k}"]`).length));
    await guest.waitForTimeout(900);
    await id(guest, 'card-1').click();
    await id(guest, 'pick-0').click();
    const half = [s.players[1].spices[0] - 1, s.players[1].spices[1] + 1, 0, 0];
    assert.deepEqual(await load(), half);
    return async () => {
      assert.deepEqual(await load(), half, 'one spice is raised, and I may raise another');
      await id(guest, 'pick-1').click();
      await reached(pages, s.last.n + 1);
      const { last } = await stateOf(guest);
      assert.deepEqual([last.type, last.seat, last.card, last.ups], ['play', 1, '^2', [0, 1]]);
    };
  },

  async landing({ pages, guest }) {
    for (const page of pages) await act(page, { type: 'roll' });
    await reached(pages, 2);
    await guest.waitForTimeout(900);
    const dice = guest.locator('.g-landing .lp-die--mine'), raised = () => dice.evaluateAll((all) => all.findIndex((n) => n.classList.contains('is-picked')));
    const other = (await raised()) === 2 ? 1 : 2;
    await dice.nth(other).click();
    assert.equal(await raised(), other);
    return async () => assert.equal(await raised(), other, 'the die is still raised');
  },

  async wordspies({ guest }) {
    await id(guest, 'clue-input').pressSequentially('zigz');
    return async () => {
      await id(guest, 'clue-input').pressSequentially('ag');
      assert.equal(await id(guest, 'clue-input').inputValue(), 'zigzag', 'the word goes on where it was');
    };
  },

  async lanterns({ guest }) {
    const up = () => until(guest, () => document.querySelectorAll('.g-lanterns [data-look="face"]').length >= 12);
    await up();
    await guest.waitForTimeout(300); // a click right after a card was turned up does not count
    const { table } = await stateOf(guest), places = findTrio(table).map((card) => table.indexOf(card)), raised = () => guest.locator('.g-lanterns [aria-pressed="true"]').evaluateAll((all) => all.map((n) => Number(n.dataset.testid.slice(6))));
    const two = places.slice(0, 2).sort((a, b) => a - b);
    for (const p of two) await id(guest, `place-${p}`).click();
    assert.deepEqual(await raised(), two);
    return async () => {
      await up(); // they lie face down while the host is away
      assert.deepEqual(await raised(), two, 'both cards are still raised');
      await id(guest, `place-${places[2]}`).click();
      await until(guest, () => window.__mp.state.score[1] === 1);
    };
  },

  async seven({ pages, guest }) {
    let s = await stateOf(guest);
    while (s.phase !== 'play' || s.ask || s.turn !== 1) { // until it is my turn
      await act(pages[s.phase === 'pause' ? 0 : s.ask?.seat ?? s.turn], { type: s.phase === 'pause' ? 'next' : s.ask ? 'give' : 'card', to: s.ask?.to[0], n: s.last.n });
      await reached(pages, s.last.n + 1);
      s = await stateOf(guest);
    }
    await until(guest, () => document.querySelector('.g-seven [data-testid="more"]').getAttribute('aria-disabled') === 'false');
    await id(guest, 'pile').click();
    const open = () => guest.locator('.g-seven .sb-tip').innerText();
    const before = await open(), left = s.left.reduce((a, b) => a + b, 0);
    assert.match(before, new RegExp(`^${left} cards in the pile`));
    return async () => {
      assert.equal(await open(), before, 'what I was looking at is still open');
      await guest.waitForTimeout(400);
      await id(guest, 'more').click();
      await reached(pages, s.last.n + 1);
      const { last } = await stateOf(guest);
      assert.deepEqual([last.type, last.seat], ['card', 1], 'and it is still my turn');
    };
  },

  async hanabi({ guest }) {
    await id(guest, 'history-button').or(id(guest, 'history')).first().click();
    const open = () => guest.evaluate(() => document.querySelector('.g-hanabi .hb-history:not([hidden])') !== null);
    assert.ok(await open());
    return async () => assert.ok(await open(), 'the history is still open');
  },

  async drawguess({ pages, host, guest }) {
    // The host draws first, the guest finds it, and then it is the guest's drawing.
    await host.bringToFront();
    await host.waitForTimeout(500);
    await id(host, 'dg-card-0').click();
    await until(host, () => window.__mp.state.phase === 'draw');
    const { word } = await stateOf(host);
    await guest.bringToFront();
    await id(guest, 'dg-input').fill(word);
    await id(guest, 'dg-input').press('Enter');
    await until(guest, () => window.__mp.state.phase === 'choose' && window.__mp.state.artist === 1);
    await guest.waitForTimeout(3500); // the finished drawing goes to the wall
    await id(guest, 'dg-card-0').click();
    await until(guest, () => window.__mp.state.phase === 'draw');
    await guest.waitForTimeout(600);
    const { mouse } = guest, b = await id(guest, 'dg-paper').boundingBox(), at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
    const ink = () => guest.evaluate(() => { const c = document.querySelector('[data-testid="dg-ink"]'), copy = new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true }); copy.drawImage(c, 0, 0); const { data } = copy.getImageData(0, 0, c.width, c.height), paper = data.slice(0, 3).join(); let n = 0; for (let i = 0; i < data.length; i += 4) if (data.slice(i, i + 3).join() !== paper) n++; return n; });
    await id(guest, 'dg-colour-5').click();
    await id(guest, 'dg-size-3').click();
    await mouse.move(...at(0.2, 0.3)); await mouse.down(); await mouse.move(...at(0.4, 0.3), { steps: 8 });
    await guest.waitForTimeout(150);
    const half = await ink();
    assert.ok(half > 100, 'a line is on the paper');
    return async () => {
      await mouse.move(...at(0.8, 0.3), { steps: 12 }); await mouse.up();
      await guest.waitForTimeout(200);
      const whole = await ink();
      assert.ok(whole > half * 1.8, `the line goes on: ${half} dots, then ${whole}`);
      await id(guest, 'dg-eraser').click();
      return async () => assert.equal(await id(guest, 'dg-eraser').getAttribute('aria-pressed'), 'true', 'the eraser is still in my hand');
    };
  },
};

async function play(game) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), room = Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join(''), pages = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Ben']]) {
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${game}: page error: ${e.message}`));
    await page.goto(`${base}?net=local&debug=1&auto=${game}&seed=7&role=${role}&cid=${cid}&name=${name}#r=${room}`);
    pages.push(page);
  }
  const [host, guest] = pages;
  for (const page of pages) await until(page, () => window.__mp?.state);
  await guest.bringToFront();
  await guest.waitForTimeout(1500);
  let check = await MIDDLE[game]({ pages, host, guest });
  while (check) { // a check can lead into the middle of something else
    await guest.evaluate(() => { let state = window.__mp.state; window.__updates = 0; Object.defineProperty(window.__mp, 'state', { configurable: true, get: () => state, set: (s) => { state = s; window.__updates++; } }); });
    await host.reload();
    await until(host, () => window.__mp?.state && window.__mp.session.partnerOnline);
    await until(guest, () => window.__updates > 0); // everything has come once more
    await guest.waitForTimeout(500);
    check = await check();
  }
  await context.close();
}

const jobs = Object.keys(MIDDLE).filter((g) => !wanted.length || wanted.includes(g));
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) {
    const game = jobs.shift(), at = Date.now();
    try { await play(game); console.log(`PASS  ${game}  (${Date.now() - at} ms)`); } catch (err) { problems.push(`${game}: ${err.stack ?? err}`); console.log(`FAIL  ${game}  (${Date.now() - at} ms)`); }
  }
}));
await browser.close();
server.close();
for (const problem of problems) console.log(problem);
console.log(problems.length ? `\n${problems.length} problems` : 'Nothing gets lost when the partner comes back');
process.exit(problems.length ? 1 : 0);
