// Coming back. Nothing leaves this computer.
// 1. The partner's page reloads while I am in the middle of something. Their page then sends everything once more, and mine must not
//    drop what I was doing: a gem I have taken, a raised card or die, half a word, a line I am drawing.
// 2. Both stop and come back with the same link, each in any browser and any tab: the same game and the same sides (see "Coming back" in ARCHITECTURE.md).
//   node tests/e2e/comeback.mjs [game or part of a way ...]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { findTrio } from '../../js/games/lanterns/logic.js';
import { decode, matching } from '../../js/games/monsters/board.js';
import { broker } from './broker.mjs';

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer(0), base = `http://localhost:${server.address().port}/index.html`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const problems = [];

const stateOf = (page) => page.evaluate(() => window.__mp.state);
const act = (page, action) => page.evaluate((a) => window.__mp.api.dispatch(a), action);
const id = (page, name) => page.locator(`[data-testid="${name}"]`);
const PATIENCE = 40_000; // a busy computer takes its time
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: PATIENCE });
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

// ---------------------------------------------------------------- with the same link, from anywhere

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** People with browsers of their own. `sit(browser)` opens the link there, `sit(browser, '')` the home page. */
function guests(name) {
  const relay = broker(), all = [], t = { link: '', pages: [] };
  t.browser = async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    all.push(c);
    await c.routeWebSocket(/^wss:/, relay.join);
    await c.addInitScript(() => { delete AbortSignal.timeout; }); // as on an iPhone with iOS 15
    return c;
  };
  t.sit = async (context, hash = t.link) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${name}: page error: ${e.message}`));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/WebSocket/.test(m.text())) problems.push(`${name}: ${m.type()}: ${m.text()}`); });
    t.pages.push(page);
    await page.goto(`${base}?net=relay&debug=1${hash}`);
    return page;
  };
  /** Ann makes the room, Ben opens the link, and they have begun to play. */
  t.evening = async (game, moves = 4) => {
    t.ann = await t.browser(); t.ben = await t.browser();
    const a = await t.sit(t.ann, '');
    await id(a, 'profile-name').fill('Ann');
    await id(a, 'create-room').click();
    await id(a, 'invite-link').waitFor();
    t.link = await a.evaluate(() => location.hash);
    const pages = [a, await t.sit(t.ben)];
    await together(pages);
    await id(pages[1], 'profile-name').fill('Ben');
    if (!game) return pages;
    await a.evaluate((g) => { window.__mp.session.pick(g); window.__mp.session.start(); }, game);
    await playing(pages);
    for (let n = 0; n < moves; n++) await move(pages, game, n);
    t.board = await boards(pages);
    return pages;
  };
  t.close = () => Promise.all(all.map((c) => c.close()));
  return t;
}
const together = (pages) => Promise.all(pages.map((p) => until(p, () => window.__mp?.session?.partnerOnline === true)));
const playing = (pages) => Promise.all(pages.map((p) => until(p, () => window.__mp?.session?.partnerOnline && window.__mp.api && window.__mp.session.state && document.querySelector('.game-root')?.childElementCount)));
const boards = (pages) => Promise.all(pages.map((p) => p.evaluate(() => JSON.stringify(window.__mp.session.state))));
/** The page tells the player so, as soon as it knows. */
const reads = (page, text) => page.waitForFunction((text) => document.querySelector('[data-testid="message"] h1')?.innerText === text, text, { timeout: PATIENCE }).catch(async () => assert.fail(`it should read "${text}", but: ${await says(page)}`));
const says = (page) => page.evaluate(() => [window.__mp?.session?.role, document.querySelector('.room')?.dataset.screen, document.querySelector('[data-testid="message"] h1')?.innerText].filter(Boolean).join(': '));
const stored = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /^mp:(room|copy|guest):/.test(k)).map((k) => k.split(':')[1]).sort().join(' '));
const hurry = (pages, times) => Promise.all(pages.map((p) => p.evaluate((times) => import('./js/core/net/config.js').then(({ TIMING }) => { Object.assign(TIMING, times); }), times)));
const NEXT = { // whose move it is, and one that he can make
  hanabi: ([a, b]) => [a.turn, { type: 'clue', kind: 'rank', value: [a, b][a.turn].hands[1 - a.turn].find((c) => c.rank).rank }],
  minesweeper: ([a], n) => [n % 2, n ? { type: 'flag', i: a.cells.findIndex((c, i) => c === 0 && i > n * 9), on: true } : { type: 'reveal', i: 40 }],
  monsters: ([a]) => [a.turn, a.phase === 'pick' ? { type: 'pick', id: a.offer.find((o) => !a.players.some((p) => p.team.some((m) => m.id === o))) } : { type: 'end' }],
};
async function move(pages, game, n) {
  const all = (await boards(pages)).map((s) => JSON.parse(s)), [who, action] = NEXT[game](all, n);
  await act(pages[who], action);
  await Promise.all(pages.map((p) => until(p, (n) => window.__mp.session.state?.last?.n > n, all[0].last.n)));
}
/** The same board on the same sides, and it goes on. */
async function same(t, pages, game) {
  await playing(pages);
  assert.deepEqual(await boards(pages), t.board);
  assert.deepEqual(await Promise.all(pages.map((p) => p.evaluate(() => [window.__mp.session.role, ...window.__mp.session.players.map((x) => x.name)].join(' ')))), ['host Ann Ben', 'guest Ann Ben']);
  await move(pages, game, 5); await move(pages, game, 6);
  t.board = await boards(pages);
}
const leave = async (pages) => { for (const p of pages) { await p.goto('about:blank'); await p.close(); } }; // close() alone would not let them store the game

const WAYS = {
  async 'both at home: Ann in another browser, her cards and his stay hidden'(t) {
    const pages = await t.evening('hanabi');
    await sleep(2500); // on a relay the copy takes a moment
    await leave(pages);
    const back = [await t.sit(await t.browser()), await t.sit(t.ben)];
    await same(t, back, 'hanabi');
    const hidden = async (page, seat) => (await stateOf(page)).hands[seat].every((c) => !c.suit && !c.rank);
    assert.deepEqual([await hidden(back[0], 0), await hidden(back[1], 1)], [true, true]);
    assert.equal(await back[1].evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('mp:copy:') && /suit|hands/.test(v))), false, 'and nobody can read them in his browser');
  },

  async 'Draw and Guess: the drawings are still there, on the wall and on the easel'(t) {
    const [a, b] = await t.evening('drawguess', 0), look = { wall: '[data-testid="dg-frame-0"] canvas', easel: '[data-testid="dg-ink"]' };
    const ink = (page, what) => page.evaluate((what) => { const c = document.querySelector(what), copy = new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true }); copy.drawImage(c, 0, 0); const { data } = copy.getImageData(0, 0, c.width, c.height); let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) n++; return n; }, look[what]);
    const draw = async (page) => {
      await page.bringToFront();
      await until(page, () => window.__mp.state.phase === 'choose' && window.__mp.state.cards);
      await sleep(3500); // the last drawing goes to the wall, and a card that has just appeared does not count yet
      await id(page, 'dg-card-0').click();
      await until(page, () => window.__mp.state.phase === 'draw');
      await sleep(600);
      const { x, y, width, height } = await id(page, 'dg-paper').boundingBox();
      await page.mouse.move(x + width * 0.2, y + height * 0.3); await page.mouse.down(); await page.mouse.move(x + width * 0.8, y + height * 0.6, { steps: 12 }); await page.mouse.up();
      await until(page === a ? b : a, () => window.__mp.state.phase === 'draw');
      return (await stateOf(page)).word;
    };
    const find = async (page, word) => { await page.bringToFront(); await id(page, 'dg-input').fill(word); await id(page, 'dg-input').press('Enter'); };
    await find(b, await draw(a));
    const word = await draw(b);
    await sleep(2500);
    const board = await boards([a, b]), seen = [await ink(b, 'wall'), await ink(b, 'easel')];
    assert.ok(seen.every((n) => n > 100), `both have ink: ${seen}`);
    await leave([a, b]);
    const back = [await t.sit(await t.browser()), await t.sit(t.ben)];
    await playing(back);
    assert.deepEqual(await boards(back), board);
    for (const page of back) {
      await page.bringToFront();
      for (const [i, what] of ['wall', 'easel'].entries()) for (let n = 0; await ink(page, what) !== seen[i]; n++) { assert.ok(n < 80, `the ${what}: ${await ink(page, what)} dots of ${seen[i]}`); await sleep(100); }
    }
    await find(back[0], word);
    await until(back[1], () => window.__mp.state.wall.length === 2);
  },

  async 'Ann goes to another browser while Ben stays, comes back to the old one, and takes it over there'(t) {
    const [a, b] = await t.evening('monsters');
    await sleep(2500);
    await hurry([b], { leadLeft: 4000, leadLost: 4000 });
    await leave([a]);
    const phone = await t.sit(await t.browser());
    await same(t, [phone, b], 'monsters');
    await sleep(2500);
    // The old browser: it has an older game, and somebody else leads. The message comes first, and then the game that is stored there
    await t.ann.route('**/games/monsters/index.js', async (route) => { await sleep(3000); await route.continue(); });
    const old = await t.sit(t.ann);
    await reads(old, 'This game is open in another browser');
    await until(old, () => window.__mp.session.match);
    await sleep(300);
    await reads(old, 'This game is open in another browser');
    await playing([phone, b]);
    assert.deepEqual(await boards([phone, b]), t.board, 'nothing has happened to the two');
    await id(old, 'play-here').click();
    await same(t, [old, b], 'monsters');
    await reads(phone, 'This game is open in another browser');
  },

  async 'her old tab is asleep: a new one takes its place, and the old one does not disturb'(t) {
    const [a, b] = await t.evening('minesweeper');
    const cdp = await t.ann.newCDPSession(a);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    const tab = await t.sit(t.ann);
    await same(t, [tab, b], 'minesweeper');
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    await reads(a, 'This game is open in another tab');
    await sleep(1500);
    assert.deepEqual(await boards([tab, b]), t.board);
    await tab.reload();
    await same(t, [tab, b], 'minesweeper');
    await id(a, 'play-here').click(); // and back again
    await same(t, [a, b], 'minesweeper');
    await reads(tab, 'This game is open in another tab');
  },

  async 'a second tab of either of them, while everybody is awake'(t) {
    const [a, b] = await t.evening('minesweeper');
    const his = await t.sit(t.ben);
    await same(t, [a, his], 'minesweeper');
    await reads(b, 'This game is open in another tab');
    const hers = await t.sit(t.ann);
    await same(t, [hers, his], 'minesweeper');
    await reads(a, 'This game is open in another tab');
    await leave([hers, his]);
    await same(t, [await t.sit(t.ann), await t.sit(t.ben)], 'minesweeper');
  },

  async 'Ben closes his page and goes to another browser. Later both take their phones, and the other pages stay open'(t) {
    const [a, b] = await t.evening('minesweeper');
    await leave([b]);
    const tablet = await t.sit(await t.browser());
    await same(t, [a, tablet], 'minesweeper');
    /** The room is full. A click in the very moment when that appears was meant for something else. */
    const full = async (hasty) => {
      const context = await t.browser();
      await context.addInitScript((hasty) => new MutationObserver((_, watch) => { const b = document.querySelector(`[data-testid="${hasty}"]`); if (b) { watch.disconnect(); b.click(); window.__hasty = true; } }).observe(document, { childList: true, subtree: true }), hasty);
      const page = await t.sit(context);
      await until(page, () => window.__hasty);
      await sleep(1000);
      assert.match(await id(page, 'message').innerText(), /^This room is full\s+Ann and Ben are playing here\. Are you one of them\?\s+I am Ann\s+I am Ben\s+Go home$/);
      return page;
    };
    const his = await full('i-am-guest');
    await id(his, 'i-am-guest').click();
    await same(t, [a, his], 'minesweeper');
    await reads(tablet, 'This game is open in another browser');
    const hers = await full('i-am-host');
    await id(hers, 'i-am-host').click();
    await same(t, [hers, his], 'minesweeper');
    await reads(a, 'This game is open in another browser');
    await id(tablet, 'play-here').click();
    await same(t, [hers, tablet], 'minesweeper');
  },

  async 'both in other browsers: a new lobby together. Then both at the old places: the old game'(t) {
    const pages = await t.evening('monsters');
    await sleep(2500);
    await leave(pages);
    const others = [await t.sit(await t.browser()), await t.sit(await t.browser())];
    await together(others);
    assert.deepEqual((await Promise.all(others.map(says))).sort(), ['guest: lobby', 'host: lobby']);
    await leave(others);
    await same(t, [await t.sit(t.ann), await t.sit(t.ben)], 'monsters');
  },

  async 'Ann opens her own link first: the friend gets the seat, not her second tab'(t) {
    t.ann = await t.browser();
    const a = await t.sit(t.ann, '');
    await id(a, 'create-room').click();
    await id(a, 'invite-link').waitFor();
    t.link = await a.evaluate(() => location.hash);
    const tab = await t.sit(t.ann);
    await together([a, tab]);
    const b = await t.sit(await t.browser());
    await together([a, b]);
    await reads(tab, 'This room is full');
    assert.deepEqual([await says(a), await says(b)], ['host: lobby', 'guest: lobby']);
  },

  async 'a third person clicks the link while Ann reloads'(t) {
    const [a, b] = await t.evening('minesweeper'), c = await t.sit(await t.browser());
    await reads(c, 'This room is full');
    await hurry([b, c], { leadNew: 1000 });
    const place = await t.browser();
    await a.goto('about:blank');
    const late = await t.sit(place); // and a fourth one, who has never heard Ann
    await hurry([late], { leadNew: 1000 });
    await sleep(3000);
    await a.goto(`${base}?net=relay&debug=1${t.link}`);
    await same(t, [a, b], 'minesweeper');
    for (const page of [c, late]) await reads(page, 'This room is full');
  },

  async 'Ann closes the room: both browsers forget it, and the link leads to a fresh one'(t) {
    const [a, b] = await t.evening('minesweeper');
    await sleep(2500);
    assert.deepEqual([await stored(a), await stored(b)], ['room', 'copy guest']);
    if (!(await id(a, 'leave-room').isVisible())) await id(a, 'menu').click();
    await id(a, 'leave-room').click();
    await id(a, 'confirm-leave').click();
    await reads(b, 'Ann closed the room');
    assert.deepEqual([await stored(a), await stored(b)], ['', '']);
    const back = [await t.sit(t.ann), await t.sit(t.ben)];
    await together(back);
    assert.deepEqual(await Promise.all(back.map(says)), ['host: lobby', 'guest: lobby']);
  },

  async 'the site was updated between two evenings: a clean lobby together'(t) {
    const pages = await t.evening('hanabi');
    await sleep(2500);
    await leave(pages);
    const other = await t.browser();
    for (const c of [t.ann, t.ben, other]) await c.route('**/js/config.js', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace(/PROTOCOL = \d+/, 'PROTOCOL = 999') }); });
    for (const ann of [other, t.ann]) {
      const back = [await t.sit(ann), await t.sit(t.ben)];
      await together(back);
      await sleep(1000);
      assert.deepEqual(await Promise.all(back.map(says)), ['host: lobby', 'guest: lobby']);
      await leave(back);
    }
  },
};
async function comeBack(way) {
  const t = guests(way);
  try { await WAYS[way](t); } catch (err) {
    for (const [i, p] of t.pages.entries()) if (!p.isClosed()) problems.push(`page ${i + 1} shows ${await says(p).catch(() => 'nothing')} ${await p.evaluate(() => JSON.stringify([window.__mp?.transport?.status, window.__mp?.transport?.debug?.info?.().partner])).catch(() => '')}`);
    throw err;
  } finally { await t.close(); }
}

const jobs = [...Object.keys(MIDDLE).map((name) => [name, play]), ...Object.keys(WAYS).map((name) => [name, comeBack])].filter(([name]) => !wanted.length || wanted.some((w) => name.includes(w)));
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) {
    const [name, run] = jobs.shift(), at = Date.now();
    try { await run(name); console.log(`PASS  ${name}  (${Date.now() - at} ms)`); } catch (err) { problems.push(`${name}: ${err.stack ?? err}`); console.log(`FAIL  ${name}  (${Date.now() - at} ms)`); }
  }
}));
await browser.close();
server.close();
for (const problem of problems) console.log(problem);
console.log(problems.length ? `\n${problems.length} problems` : 'Nothing gets lost when the partner comes back');
process.exit(problems.length ? 1 : 0);
