// Plays Lantern Rush through the real UI on both seats: node tests/e2e/lanterns.mjs [part ...] [--races=6] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { PAUSE_MS, findTrio, isTrio } from '../../js/games/lanterns/logic.js';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--')), RACES = Number(flag('races')?.split('=')[1] ?? 6);
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(Number(process.env.LANTERNS_PORT ?? 0)), base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LOCKED = 230; // a card that was turned up this short a time ago cannot be clicked yet

// ---------------------------------------------------------------- opening it

/** Both players in the harness: one page, so neither of them is a tab in the background that the browser slows down. */
async function open(t, { query = '', seed = 's0', lag = 0, width = 1440, height = 900, touch = false, reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 2 * width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion });
  t.contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) t.problems.push(`console: ${m.text()}`); });
  await page.goto(`${base}/dev/harness.html?game=lanterns&seed=${seed}${lag ? `&lag=${lag}` : ''}${query}`);
  await page.addStyleTag({ content: `nav { display: none !important; } body { overflow: hidden; } main { display: block !important; position: relative; padding: 0 !important; }
    iframe { position: absolute; top: 0; left: 0; width: ${width}px !important; height: ${height}px !important; border: 0 !important; border-radius: 0 !important; } #guest { left: ${width}px; }` });
  const g = { page, width, height, lag, seats: [] };
  for (const seat of [0, 1]) await seated(g, seat);
  return g;
}
/** The page of this seat shows a game: at the start, and again after a reload. */
async function seated(g, seat) {
  for (const end = Date.now() + 30000; ; await pause(50)) {
    const frame = g.page.frame({ name: seat ? 'guest' : 'host' });
    if (frame && await frame.evaluate(() => !!window.__mp?.state && !!document.querySelector('.g-lanterns')).catch(() => false)) { g.seats[seat] = frame; return; }
    if (Date.now() > end) assert.fail(`seat ${seat} never showed the game`);
  }
}
const snap = async (g, name) => { if (shots) await g.page.screenshot({ path: `${shots}/${name}.png` }); };

// ---------------------------------------------------------------- watching

const stateOf = (frame) => frame.evaluate(() => window.__mp.state);
const shared = ({ open: _, asked: __, ready: ___, ...rest }) => JSON.stringify(rest); // these three are for one seat only
/** Waits until both have seen event number `n`, and returns what both of them know. */
async function both(g, n = 0, timeout = 15000) {
  for (const end = Date.now() + timeout; ; await pause(10)) {
    const [a, b] = await Promise.all(g.seats.map(stateOf));
    if (a.last.n >= n && shared(a) === shared(b) && a.phase !== 'ready') return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on event ${n}: ${a.last.n} and ${b.last.n}`);
  }
}
/** Every card of the state lies face up on both screens and can be clicked, and nothing is on its way any more. */
async function awake(g) {
  await Promise.all(g.seats.map((f) => f.waitForFunction((locked) => {
    const { state, api } = window.__mp, places = [...document.querySelectorAll('.g-lanterns .lr-place')], now = api.now();
    return state.phase === 'play' && state.table.every((c, i) => (c === null ? places[i].dataset.look === 'none' : places[i].dataset.card === String(c) && state.up[i] + locked < now)) && !document.querySelector('.lr-fly > *');
  }, LOCKED, { polling: 15, timeout: 20000 })));
}
const cardsOf = (s) => s.table.filter((c) => c !== null);
const placesOf = (s, cards) => cards.map((c) => s.table.indexOf(c));
const trioIn = (s) => placesOf(s, findTrio(cardsOf(s)));
/** Three places that do not go together. */
const wrongIn = (s) => { const [a, b, ...more] = cardsOf(s); return placesOf(s, [a, b, more.find((c) => !isTrio([a, b, c]))]); };

const id = (frame, name) => frame.locator(`.g-lanterns [data-testid="${name}"]`);
const press = (frame, place) => id(frame, `place-${place}`).click({ timeout: 8000 });
const pressInVain = (frame, place) => id(frame, `place-${place}`).click({ timeout: 8000, force: true }); // without waiting until the card can be used
const raised = (frame) => frame.locator('.g-lanterns [aria-pressed="true"]').evaluateAll((all) => all.map((n) => Number(n.dataset.testid.slice(6))));
const same = (a, b, why) => assert.deepEqual([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y), why);
/** What both screens say about scores, piles and deck, against the state. */
async function shows(g, s) {
  for (const frame of g.seats) {
    await frame.waitForFunction(([a, b, deck]) => { const text = (id) => document.querySelector(`.g-lanterns [data-testid="${id}"]`).textContent; return text('score-0') === a && text('score-1') === b && text('deck') === deck; }, [...s.score, s.deck].map(String), { timeout: 5000 });
    const piles = await frame.evaluate(() => [0, 1].map((seat) => document.querySelectorAll(`[data-testid="pile-${seat}"] svg`).length));
    assert.deepEqual(piles, s.won.map((w) => (w ? 3 : 0)));
  }
}

// ---------------------------------------------------------------- clicks at a planned moment

/** Runs in a page: the finger comes down on this place at that moment, to the millisecond. Says when it did, and how long it took until the trio was decided. */
const clickAt = ({ place, at }) => new Promise((ok) => {
  const { state } = window.__mp, n = state.last.n, node = document.querySelector(`[data-testid="place-${place}"]`);
  setTimeout(() => {
    while (Date.now() < at); // the last few milliseconds
    const real = Date.now(), from = performance.now();
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true }));
    const wait = setInterval(() => { if (window.__mp.state.last.n > n) { clearInterval(wait); ok({ real, took: performance.now() - from, last: window.__mp.state.last }); } }, 1);
  }, at - Date.now() - 6);
});

/** Both go for the same trio, and the guest clicks the third card `gap` ms after the host (before, if negative). */
async function race(g, gap) {
  const s = await both(g); await awake(g);
  const [a, b, c] = trioIn(s);
  for (const f of g.seats) await f.evaluate((two) => { for (const p of two) document.querySelector(`[data-testid="place-${p}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); }, [a, b]);
  for (const f of g.seats) same(await raised(f), [a, b]);
  const at = Date.now() + 200, [host, guest] = await Promise.all(g.seats.map((f, seat) => f.evaluate(clickAt, { place: c, at: at + (seat ? Math.max(gap, 0) : Math.max(-gap, 0)) })));
  const after = await both(g, s.last.n + 1);
  assert.equal(after.last.n, s.last.n + 1, 'one trio, one winner, and no penalty for the other');
  assert.deepEqual(after.rest, s.rest);
  return { gap: guest.real - host.real, seat: after.last.seat, lead: after.last.lead, took: [host, guest][after.last.seat].took };
}

// ---------------------------------------------------------------- the parts

const PARTS = {
  async 'a whole game with real clicks on both seats, and a second one'(t) {
    const g = await open(t, { width: 1100, height: 760 });
    let s = await both(g), takes = 0;
    const first = s.table.join();
    await shows(g, s);
    while (s.phase === 'play') {
      await awake(g);
      const seat = takes % 3 === 2 ? 1 : takes % 2, me = g.seats[seat], places = trioIn(s), before = s;
      for (const p of places.slice(0, 2)) await press(me, p);
      same(await raised(me), places.slice(0, 2), 'two cards are raised');
      same(await raised(g.seats[1 - seat]), [], 'and the other one does not see it');
      await press(me, places[2]);
      s = await both(g, before.last.n + 1);
      assert.deepEqual([s.last.type, s.last.seat, s.last.n], ['take', seat, before.last.n + 1]);
      same(s.last.places, places);
      if (takes === 4) { await pause(120); await snap(g, 'taken'); }
      await shows(g, s);
      before.table.forEach((c, p) => { if (!places.includes(p)) assert.equal(s.table[p], c, 'no other card moves'); });
      takes++;
    }
    assert.equal(s.score[0] + s.score[1], takes);
    assert.equal(takes * 3 + cardsOf(s).length + s.deck, 81, 'no card is lost');
    assert.equal(findTrio(cardsOf(s)), null);
    t.note(`${s.score.join(' to ')}, ${cardsOf(s).length} cards left, ${s.table.length} places`);
    for (const [seat, f] of g.seats.entries()) {
      await f.locator('[data-testid="result"]').waitFor({ timeout: 8000 });
      const title = await f.locator('[data-testid="result"] h2').innerText();
      assert.match(title, s.winner === null ? /^A draw/ : s.winner === seat ? /^You win/ : / wins/);
      for (const n of s.score) assert.ok(title.includes(String(n)));
    }
    await pause(2500); await snap(g, 'over');
    const laid = (f) => f.evaluate(() => { const box = (n) => n.getBoundingClientRect(), { top } = box(document.querySelector('[data-testid="result"]')); return [...document.querySelectorAll('.g-lanterns .lr-place')].map(box).filter((b) => b.width && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= top).length; });
    for (const f of g.seats) assert.equal(await laid(f), cardsOf(s).length, 'the last cards can all be seen, above the result');
    await g.seats[1].evaluate(() => { window.__old = true; location.reload(); });
    await g.seats[1].waitForFunction(() => !window.__old && document.querySelector('.g-lanterns [data-testid="result"]'), null, { timeout: 20000 });
    assert.equal(await laid(g.seats[1]), cardsOf(s).length, 'and after a refresh as well');
    await shows(g, s);
    await g.seats[1].locator('[data-testid="play-again"]').click();
    for (const f of g.seats) await f.waitForFunction(() => window.__mp.state.phase !== 'over' && window.__mp.state.last.n === 0, null, { timeout: 15000 });
    s = await both(g);
    assert.notEqual(s.table.join(), first, 'a new deal');
    assert.deepEqual([s.score, s.won, s.deck + cardsOf(s).length], [[0, 0], [null, null], 81]);
    await awake(g);
    const [a, b, c] = trioIn(s);
    for (const p of [a, b, c]) await press(g.seats[1], p);
    assert.deepEqual((await both(g, 1)).score, [0, 1], 'and it goes on');
  },

  async 'the earlier click wins, whichever way the connection delays it'(t) {
    await Promise.all([0, 150, 300].map(async (lag) => {
      const g = await open(t, { lag, width: 800, height: 620, seed: `race${lag}` }), all = [];
      const gaps = [60, -60, 110, -110, 40, -40, 160, -160, 25, -25];
      for (let k = 0; k < RACES; k++) all.push(await race(g, gaps[k % gaps.length]));
      const wrong = all.filter((r) => r.seat !== (r.gap > 0 ? 0 : 1));
      for (const r of wrong) assert.ok(Math.abs(r.gap) <= 25, `${lag} ms: the ${r.gap > 0 ? 'host' : 'guest'} was ${Math.abs(r.gap)} ms earlier and lost`);
      const took = (seat) => { const list = all.filter((r) => r.seat === seat).map((r) => r.took).sort((a, b) => a - b); return list.length ? `${Math.round(list[Math.floor(list.length / 2)])} ms` : 'never'; };
      t.note(`${lag} ms each way: ${all.length - wrong.length} of ${all.length} right, a trio is decided after ${took(0)} (host) and ${took(1)} (guest)`);
      for (const r of all) assert.ok(r.took < 2 * lag + 450, `${lag} ms: decided after ${Math.round(r.took)} ms`);
    }));
  },

  async 'both take a trio that has nothing to do with the other'(t) {
    const g = await open(t, { lag: 120, width: 800, height: 620, seed: 'pair5' });
    let s = await both(g);
    const two = () => { const cards = cardsOf(s); for (const a of cards) for (const b of cards) if (a < b) { const c = findTrio([a, b, ...cards.filter((x) => isTrio([a, b, x]))]); if (!c) continue; const rest = findTrio(cards.filter((x) => !c.includes(x))); if (rest) return [c, rest]; } return null; };
    while (!two()) { await awake(g); for (const p of trioIn(s)) await press(g.seats[0], p); s = await both(g, s.last.n + 1); assert.notEqual(s.phase, 'over'); }
    await awake(g);
    const [mine, theirs] = two(), before = s;
    await Promise.all([mine, theirs].map((cards, seat) => g.seats[seat].evaluate((places) => { for (const p of places) document.querySelector(`[data-testid="place-${p}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); }, placesOf(s, cards))));
    s = await both(g, before.last.n + 2);
    assert.deepEqual(s.score, before.score.map((n) => n + 1), 'each gets their own');
    same(s.won[0], mine); same(s.won[1], theirs);
    await shows(g, s);
  },

  async 'a wrong three costs a pause, and nothing else'(t) {
    const g = await open(t, { width: 1100, height: 760 }), [me, other] = [g.seats[1], g.seats[0]];
    let s = await both(g); await awake(g);
    const places = wrongIn(s), before = s;
    for (const p of places) await press(me, p);
    const at = Date.now();
    assert.match(await id(me, 'say').innerText(), /^Not a trio: /);
    await snap(g, 'wrong');
    s = await both(g, 1);
    assert.deepEqual([s.last.type, s.last.seat, s.score, s.table], ['miss', 1, [0, 0], before.table]);
    await other.waitForFunction(() => /picked a wrong three/.test(document.querySelector('[data-testid="say"]').textContent), null, { timeout: 3000 });
    const [a, b, c] = trioIn(s);
    await pressInVain(me, a);
    same(await raised(me), [], 'clicks do not count now');
    for (const p of [a, b, c]) await press(other, p);
    s = await both(g, 2);
    assert.deepEqual(s.score, [1, 0], 'the other one plays on');
    await me.waitForFunction(() => !document.querySelector('.g-lanterns').hasAttribute('data-paused'), null, { timeout: PAUSE_MS + 2000 });
    const waited = Date.now() - at;
    assert.ok(waited > PAUSE_MS - 700 && waited < PAUSE_MS + 1200, `the pause took ${waited} ms`);
    await awake(g);
    for (const p of trioIn(s)) await press(me, p);
    assert.deepEqual((await both(g, 3)).score, [1, 1], 'then it goes on');
  },

  async 'a click that was meant for the card before does not count for the new one'(t) {
    const g = await open(t, { width: 900, height: 700 }), [me, other] = g.seats;
    let s = await both(g); await awake(g);
    const places = trioIn(s), old = s.table;
    // I have two of these cards. The partner takes all three, and my finger goes on clicking where they were.
    for (const p of places.slice(0, 2)) await press(me, p);
    await me.evaluate((places) => {
      window.__clicked = 0;
      window.__hasty = setInterval(() => { for (const p of places) { window.__clicked++; document.querySelector(`[data-testid="place-${p}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); } }, 20);
      const look = setInterval(() => { // until 150 ms after the new cards were turned up
        const { state, api } = window.__mp;
        if (state.last.n && places.every((p) => state.up[p] + 150 < api.now())) { clearInterval(window.__hasty); clearInterval(look); window.__done = true; }
      }, 2);
    }, places.slice(0, 2));
    for (const p of places) await press(other, p);
    await me.waitForFunction(() => window.__done, null, { timeout: 8000 });
    s = await both(g, 1);
    assert.deepEqual([s.last.type, s.last.seat], ['take', 1]);
    assert.ok(places.every((p) => s.table[p] !== old[p] && s.table[p] !== null), 'new cards lie there');
    assert.ok(await me.evaluate(() => window.__clicked) > 40);
    same(await raised(me), [], 'nothing is raised');
    await awake(g);
    await press(me, places[0]);
    same(await raised(me), [places[0]], 'and now it can be');
  },

  async 'no page tells the other what is picked'(t) {
    const g = await open(t, { width: 900, height: 700 });
    const s = await both(g); await awake(g);
    for (const [seat, f] of g.seats.entries()) {
      await f.evaluate(() => { const t = window.__mp.transport, real = t.send.bind(t); window.__sent = []; t.send = (m, o) => { if (['act', 'side', 'view'].includes(m?.t)) window.__sent.push(m); return real(m, o); }; });
      const [a, b] = trioIn(s);
      for (const p of [a, b, b, a]) await press(f, p);
      await press(f, a); await press(f, b);
      await pause(300);
      assert.deepEqual(await f.evaluate(() => window.__sent), [], `seat ${seat} keeps it to itself`);
      same(await raised(g.seats[1 - seat]), seat ? [a, b] : []);
    }
  },

  async 'fifteen cards on a small phone, with a finger'(t) {
    const g = await open(t, { touch: true, width: 360, height: 640, seed: 's17' });
    let s = await both(g); await awake(g);
    assert.equal(cardsOf(s).length, 15);
    const box = async (p) => { const b = await id(g.seats[0], `place-${p}`).boundingBox(); return b; };
    const boxes = await Promise.all(s.table.map((_, p) => box(p)));
    for (const b of boxes) assert.ok(b.width >= 100 && b.height >= 88 && b.x >= 0 && b.y >= 0 && b.x + b.width <= 360 && b.y + b.height <= 640, 'large enough, and on the screen');
    for (const p of trioIn(s)) { const b = boxes[p]; await g.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
    s = await both(g, 1);
    assert.deepEqual(s.score, [1, 0]);
    assert.equal(cardsOf(s).length, 12, 'nothing is refilled');
    for (const [p, b] of boxes.entries()) assert.deepEqual(await box(p), b, 'every place stays where it was');
    await snap(g, 'phone');
  },

  async 'in a tall box more cards come on top, and no card moves'(t) {
    const g = await open(t, { touch: true, width: 390, height: 844, seed: 's0' }), [me] = g.seats;
    let s = await both(g);
    while (s.table.length === 12) {
      await awake(g);
      const before = await me.evaluate(() => [...document.querySelectorAll('.lr-place')].slice(0, 12).map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top].map(Math.round); }));
      await me.evaluate((cards) => window.__mp.api.dispatch({ type: 'claim', cards, at: window.__mp.api.now() }), findTrio(cardsOf(s)));
      s = await both(g, s.last.n + 1);
      assert.notEqual(s.phase, 'over', 'this deal needs fifteen places at some point');
      if (s.phase === 'play') await awake(g);
      assert.deepEqual(await me.evaluate(() => [...document.querySelectorAll('.lr-place')].slice(0, 12).map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top].map(Math.round); })), before);
    }
    await me.waitForFunction(() => !document.querySelector('[data-testid="place-14"]').hidden);
  },

  async 'the keyboard alone, with letters and with arrows'(t) {
    const g = await open(t, { width: 1100, height: 760 }), [me] = g.seats, { keyboard } = g.page;
    let s = await both(g); await awake(g);
    const KEYS = 'QAZWSXEDCRFVTGBYHNUJM';
    await me.locator('.g-lanterns').evaluate(() => window.focus());
    assert.equal(await me.locator('.g-lanterns kbd').first().isVisible(), false);
    const [a, b, c] = trioIn(s);
    await keyboard.press(`Key${KEYS[a]}`);
    assert.equal(await me.locator('.g-lanterns kbd').first().isVisible(), true, 'the letters show once a key is used');
    same(await raised(me), [a]);
    await keyboard.press(`Key${KEYS[b]}`); await keyboard.press('Escape');
    same(await raised(me), [], 'Escape puts them back');
    for (const p of [a, b, c]) await keyboard.press(`Key${KEYS[p]}`);
    s = await both(g, 1);
    assert.deepEqual(s.score, [1, 0]);
    await awake(g);
    // Three rows, column by column: where the arrows lead is where the eye goes.
    const at = async () => Number(await me.evaluate(() => document.activeElement.dataset.testid?.slice(6) ?? -1));
    await keyboard.press('ArrowRight');
    assert.equal(await at(), 0);
    for (const [key, place] of [['ArrowRight', 3], ['ArrowDown', 4], ['ArrowDown', 5], ['ArrowDown', 5], ['ArrowLeft', 2], ['ArrowUp', 1]]) { await keyboard.press(key); assert.equal(await at(), place, key); }
    assert.notEqual(await me.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none', 'and it can be seen');
    for (const p of trioIn(s)) {
      for (let k = 0; k < 12 && await at() !== p; k++) { const now = await at(); await keyboard.press(now % 3 !== p % 3 ? (now % 3 < p % 3 ? 'ArrowDown' : 'ArrowUp') : (now < p ? 'ArrowRight' : 'ArrowLeft')); }
      await keyboard.press(p % 2 ? 'Enter' : 'Space');
    }
    assert.deepEqual((await both(g, 2)).score, [2, 0]);
    await snap(g, 'keys');
  },

  async 'a chat opens beside the table: the cards make room, and what is typed stays there'(t) {
    const g = await open(t, { width: 1100, height: 760, seed: 's17' }), [me] = g.seats, { keyboard } = g.page;
    const s = await both(g); await awake(g);
    const [a, b, c] = trioIn(s);
    for (const p of [a, b]) await press(me, p);
    for (const less of [340, 500, 0, 340]) { // the game's own box gets narrower, and the window does not
      assert.ok(await me.evaluate((less) => {
        const box = (n) => n.getBoundingClientRect(), root = document.querySelector('.game-root');
        root.style.right = `${less}px`;
        const r = box(root), all = [...document.querySelectorAll('.lr-place, .lr-side, .lr-deck, .lr-say')].filter((n) => !n.hidden).map(box);
        return Math.round(r.width) === innerWidth - less && all.every((q) => q.left >= r.left && q.top >= r.top && q.right <= r.right + .5 && q.bottom <= r.bottom + .5);
      }, less), `everything fits with ${less} px less`);
      same(await raised(me), [a, b], 'what I had picked is still picked');
    }
    await snap(g, 'chat');
    await me.evaluate(() => { const field = document.body.appendChild(document.createElement('input')); field.id = 'chat'; field.focus(); });
    for (const key of ['KeyQ', 'KeyS', 'ArrowLeft', 'Escape', 'Space']) await keyboard.press(key);
    assert.equal(await me.locator('#chat').inputValue(), 'q s');
    same(await raised(me), [a, b], 'typing picks nothing and puts nothing back');
    await me.evaluate(() => document.querySelector('#chat').remove());
    await press(me, c);
    assert.deepEqual((await both(g, 1)).score, [1, 0]);
  },

  async 'a refresh on either side in the middle of the game'(t) {
    const g = await open(t, { width: 1000, height: 700 });
    let s = await both(g);
    for (const p of trioIn(s)) { await awake(g); await press(g.seats[0], p); }
    s = await both(g, 1);
    for (const seat of [1, 0]) {
      await awake(g);
      const [a, b, c] = trioIn(s), stays = g.seats[1 - seat];
      for (const p of [a, b]) await press(stays, p);
      const src = await g.seats[seat].evaluate(() => location.href), go = (url) => g.page.evaluate(([name, url]) => { document.getElementById(name).src = url; }, [seat ? 'guest' : 'host', url]);
      await go('about:blank');
      await stays.waitForFunction(() => document.querySelectorAll('.g-lanterns [data-look="back"]').length >= 12, null, { timeout: 15000 });
      assert.match(await id(stays, 'say').innerText(), /^The cards wait for /);
      await pressInVain(stays, c);
      assert.equal((await stateOf(stays)).last.n, s.last.n, 'nobody plays alone');
      if (seat) await snap(g, 'away');
      await go(src);
      await seated(g, seat);
      const again = await both(g, s.last.n);
      assert.deepEqual([again.table, again.score, again.won, again.deck], [s.table, s.score, s.won, s.deck], 'the same table');
      await awake(g);
      await shows(g, s);
      same(await raised(stays), [a, b], 'what I had picked is still picked');
      await press(stays, c);
      s = await both(g, s.last.n + 1);
      assert.equal(s.last.seat, 1 - seat);
      await awake(g);
      for (const p of trioIn(s)) await press(g.seats[seat], p);
      s = await both(g, s.last.n + 1);
      assert.equal(s.last.seat, seat, 'and the page that came back plays on');
    }
  },

  async 'a low window, a large one, and no motion'(t) {
    const g = await open(t, { width: 1000, height: 440, reducedMotion: 'reduce' }), [me] = g.seats;
    let s = await both(g); await awake(g);
    const fits = () => me.evaluate(() => [...document.querySelectorAll('.lr-place, .lr-side, .lr-deck, .lr-say')].filter((n) => !n.hidden).map((n) => n.getBoundingClientRect()).every((b) => b.left >= 0 && b.top >= 0 && b.right <= innerWidth + .5 && b.bottom <= innerHeight + .5));
    assert.ok(await fits());
    assert.ok((await id(me, 'place-0').boundingBox()).height > 90);
    for (const p of trioIn(s)) await press(me, p);
    s = await both(g, 1);
    await pause(150);
    assert.equal(await me.evaluate(() => document.querySelector('.g-lanterns').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length), 0, 'nothing moves');
    await shows(g, s);
    await g.page.setViewportSize({ width: 5120, height: 1440 });
    await g.page.addStyleTag({ content: 'iframe { width: 2560px !important; height: 1440px !important; }' });
    await awake(g);
    assert.ok(await fits());
    assert.ok((await id(me, 'place-0').boundingBox()).width > 250);
  },
};

// ---------------------------------------------------------------- running them

const jobs = Object.entries(PARTS).filter(([name]) => !filters.length || filters.some((f) => name.includes(f))), problems = [];
if (!jobs.length) { console.error('No such part'); process.exit(1); }
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) {
    const [name, run] = jobs.shift(), at = Date.now(), notes = [], t = { contexts: [], problems: [], note: (text) => notes.push(text) };
    try { await run(t); assert.deepEqual(t.problems, []); console.log(`PASS  ${name}  (${Date.now() - at} ms)`); }
    catch (err) { problems.push(name); console.log(`FAIL  ${name}  (${Date.now() - at} ms)\n${err.stack ?? err}\n${t.problems.join('\n')}`); }
    for (const text of notes) console.log(`      ${text}`);
    await Promise.all(t.contexts.map((c) => c.close().catch(() => {})));
  }
}));
await browser.close();
server.close();
console.log(problems.length ? `\n${problems.length} parts failed` : '\nLantern Rush works on both seats');
process.exit(problems.length ? 1 : 0);
