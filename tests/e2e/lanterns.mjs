// Plays Lantern Rush through the real UI with one to four players, and against bots: node tests/e2e/lanterns.mjs [part ...] [--races=6] [--shots=dir] [--headed] [--at-once=3]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { PAUSE_MS, findTrio, isTrio } from '../../js/games/lanterns/logic.js';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--')), RACES = Number(flag('races')?.split('=')[1] ?? 6), AT_ONCE = Number(flag('at-once')?.split('=')[1] ?? 3);
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(Number(process.env.LANTERNS_PORT ?? 0)), base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LOCKED = 230; // a card that was turned up this short a time ago cannot be clicked yet
const FRAMES = ['host', 'guest', 'third', 'fourth'], NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];

// ---------------------------------------------------------------- opening it

async function newPage(t, { width, height, touch = false, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion });
  t.contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) t.problems.push(`console: ${m.text()}`); });
  return page;
}
/** One to four players in the harness: one page, so none of them is a tab in the background that the browser slows down. */
async function open(t, { seats = 2, bots = 0, query = '', seed = 's0', lag = 0, width = 1440, height = 900, ...how } = {}) {
  const page = await newPage(t, { width: seats * width, height, ...how });
  await page.goto(`${base}/dev/harness.html?game=lanterns&seed=${seed}${seats !== 2 ? `&seats=${seats}` : ''}${bots ? `&bots=${bots}` : ''}${lag ? `&lag=${lag}` : ''}${query}`);
  await page.addStyleTag({ content: `nav { display: none !important; } body { overflow: hidden; } main { display: block !important; position: relative; padding: 0 !important; }
    iframe { position: absolute; top: 0; left: 0; width: ${width}px !important; height: ${height}px !important; border: 0 !important; border-radius: 0 !important; } ${FRAMES.map((name, i) => `#${name} { left: ${i * width}px; }`).join(' ')}` });
  const g = { page, width, height, lag, seats: [], gone: new Set() };
  for (let seat = 0; seat < seats; seat++) await seated(g, seat);
  return g;
}
/** Somebody closes their page, and later they open it again. */
const button = (g, seat, k) => g.page.evaluate((i) => document.querySelectorAll('#pages button')[i].click(), seat * 2 + k);
async function closes(g, seat) { g.gone.add(seat); await button(g, seat, 1); }
async function returns(g, seat) { await button(g, seat, 0); await seated(g, seat); g.gone.delete(seat); }
/** One table with three or four at it and no network, so that anything can be shown there. */
async function bench(t, { seats = 4, w = 420, h = 700, names = 'Ada,Ben,Cleo,Dan', seed = 's17', ...how } = {}) {
  const page = await newPage(t, { width: w, height: h, ...how });
  await page.goto(`${base}/tests/e2e/pages/lanterns.html?seats=${seats}&show=0&w=${w}&h=${h}&seed=${seed}&names=${encodeURIComponent(names)}`);
  await page.waitForFunction(() => window.bench && document.querySelector('.g-lanterns'));
  return page;
}
/** The page of this seat shows a game: at the start, and again after a reload. */
async function seated(g, seat) {
  for (const end = Date.now() + 30000; ; await pause(50)) {
    const frame = g.page.frame({ name: FRAMES[seat] });
    if (frame && await frame.evaluate(() => !!window.__mp?.state && !!document.querySelector('.g-lanterns')).catch(() => false)) { g.seats[seat] = frame; return; }
    if (Date.now() > end) assert.fail(`seat ${seat} never showed the game`);
  }
}
const snap = async (g, name) => { if (shots) await g.page.screenshot({ path: `${shots}/${name}.png` }); };

// ---------------------------------------------------------------- watching

const stateOf = (frame) => frame.evaluate(() => window.__mp.state);
const shared = ({ open: _, asked: __, ready: ___, ...rest }) => JSON.stringify(rest); // these three are for one seat only
const here = (g) => g.seats.filter((_, seat) => !g.gone.has(seat));
/** Waits until all have seen event number `n`, and returns what all of them know. */
async function both(g, n = 0, timeout = 15000) {
  for (const end = Date.now() + timeout; ; await pause(10)) {
    const [a, ...more] = await Promise.all(here(g).map(stateOf));
    if (a.last.n >= n && more.every((b) => shared(a) === shared(b)) && a.phase !== 'ready') return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on event ${n}: ${[a, ...more].map((s) => s.last.n)}`);
  }
}
/** Every card of the state lies face up on all screens and can be clicked, and nothing is on its way any more. */
async function awake(g) {
  await Promise.all(here(g).map((f) => f.waitForFunction((locked) => {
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
/** What all screens say about scores, piles and deck, against the state. */
async function shows(g, s) {
  for (const frame of here(g)) {
    await frame.waitForFunction(([deck, ...score]) => { const text = (id) => document.querySelector(`.g-lanterns [data-testid="${id}"]`).textContent; return score.every((n, seat) => text(`score-${seat}`) === n) && text('deck') === deck; }, [s.deck, ...s.score].map(String), { timeout: 5000 });
    const piles = await frame.evaluate((seats) => seats.map((seat) => document.querySelectorAll(`[data-testid="pile-${seat}"] svg`).length), [...s.score.keys()]);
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

/** Three or four go for the same trio. `late`: how much later than the first each of them clicks the third card. */
async function rush(g, late) {
  const s = await both(g); await awake(g);
  const [a, b, c] = trioIn(s);
  for (const f of g.seats) await f.evaluate((two) => { for (const p of two) document.querySelector(`[data-testid="place-${p}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); }, [a, b]);
  const at = Date.now() + 250, all = await Promise.all(g.seats.map((f, seat) => f.evaluate(clickAt, { place: c, at: at + late[seat] })));
  const after = await both(g, s.last.n + 1), { seat } = after.last, order = all.map((x, k) => [x.real, k]).sort((x, y) => x[0] - y[0]);
  assert.equal(after.last.n, s.last.n + 1, 'one trio, one winner, and no penalty for the others');
  assert.deepEqual(after.rest, s.rest);
  assert.deepEqual(after.score, s.score.map((n, k) => n + (k === seat)));
  return { first: order[0][1], ahead: order[1][0] - order[0][0], seat, took: all[seat].took };
}
/** Everything that shines from now on, in the order in which it is taken: whose it is, by name and by flag. */
const watchTakes = (frame) => frame.evaluate(() => {
  window.__takes = [];
  new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) window.__takes.push([n.querySelector('.lr-tag').textContent, n.querySelectorAll('.lr-tag .lr-flag svg').length]); }).observe(document.querySelector('.lr-fly'), { childList: true });
});
const saying = (frame, text, timeout = 15_000) => frame.waitForFunction((text) => document.querySelector('[data-testid="say"]').textContent === text, text, { timeout, polling: 20 });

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

  async 'four at one table: a whole game, everybody sees who took what, and who has won'(t) {
    const g = await open(t, { seats: 4, width: 420, height: 640 });
    let s = await both(g), takes = 0;
    assert.equal(s.score.length, 4);
    await Promise.all(g.seats.map(watchTakes));
    while (s.phase === 'play') {
      await awake(g);
      const seat = [3, 1, 2, 2, 0, 1, 3, 2][takes % 8], me = g.seats[seat], places = trioIn(s), before = s, looks = takes < 4 && g.seats.map((f, k) => saying(f, k === seat ? 'You took a trio' : `${NAMES[seat]} took a trio`));
      for (const p of places.slice(0, 2)) await press(me, p);
      if (takes < 2) for (const f of g.seats) same(await raised(f), f === me ? places.slice(0, 2) : [], 'nobody else sees what I have picked');
      await press(me, places[2]);
      s = await both(g, before.last.n + 1);
      assert.deepEqual([s.last.type, s.last.seat, s.taken.length], ['take', seat, takes + 1]);
      if (looks) {
        await Promise.all(looks);
        for (const f of g.seats) assert.ok(await f.locator('[data-testid="say"] .lr-flag svg').count(), 'with their flag in front');
        if (takes === 2) await snap(g, 'four');
      }
      for (const [k, f] of g.seats.entries()) assert.deepEqual(await f.evaluate(() => window.__takes.splice(0)), Array(3).fill([k === seat ? 'You' : NAMES[seat], 1]), 'the three cards shine with name and flag');
      await shows(g, s);
      before.table.forEach((c, p) => { if (!places.includes(p)) assert.equal(s.table[p], c, 'no other card moves'); });
      takes++;
    }
    assert.equal(takes * 3 + cardsOf(s).length + s.deck, 81, 'no card is lost');
    const best = Math.max(...s.score), first = NAMES.filter((_, k) => s.score[k] === best);
    t.note(`${s.score.join(', ')}, ${cardsOf(s).length} cards left`);
    for (const [k, f] of g.seats.entries()) {
      await f.locator('[data-testid="result"]').waitFor({ timeout: 8000 });
      const mine = first.includes(NAMES[k]), who = [...(mine ? ['You'] : []), ...first.filter((n) => n !== NAMES[k])];
      const title = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)} win with ${best} each` : mine ? `You win with ${best}` : `${who[0]} wins with ${best}`;
      assert.equal(await f.locator('[data-testid="result"] h2').innerText(), title);
      if (!mine) assert.match(await f.locator('[data-testid="result"]').innerText(), new RegExp(`You are (second|third|last) with ${s.score[k]}\\.`));
    }
    await pause(1500); await snap(g, 'four-over');
    await g.seats[2].locator('[data-testid="play-again"]').click();
    for (const f of g.seats) await f.waitForFunction(() => window.__mp.state.phase !== 'over' && window.__mp.state.last.n === 0, null, { timeout: 15000 });
    s = await both(g);
    assert.deepEqual([s.score, s.taken], [[0, 0, 0, 0], []]);
    await awake(g);
    for (const p of trioIn(s)) await press(g.seats[3], p);
    assert.deepEqual((await both(g, 1)).score, [0, 0, 0, 1], 'and it goes on');
  },

  async 'three and four: the earliest click wins, for every pair of them'(t) {
    for (const [seats, lag] of [[3, 0], [4, 130]]) {
      const g = await open(t, { seats, lag, width: 400, height: 600, seed: `rush${seats}` }), all = [];
      const pairs = Array.from({ length: seats }, (_, a) => Array.from({ length: seats }, (_, b) => [a, b])).flat().filter(([a, b]) => a !== b);
      for (const [a, b] of pairs) { let k = 2; all.push(await rush(g, g.seats.map((_, seat) => (seat === a ? 0 : seat === b ? 45 : 45 * k++)))); }
      const wrong = all.filter((r) => r.seat !== r.first);
      for (const r of wrong) assert.ok(r.ahead <= 25, `${seats} people, ${lag} ms: seat ${r.first} was ${r.ahead} ms earlier than anybody else, and seat ${r.seat} got it`);
      t.note(`${seats} people, ${lag} ms each way: ${all.length - wrong.length} of ${all.length} right, decided after ${Math.round(Math.max(...all.map((r) => r.took)))} ms at most`);
      for (const r of all) assert.ok(r.took < 2 * lag + 650, `decided after ${Math.round(r.took)} ms`);
      await g.page.close();
    }
  },

  async 'with four, a wrong three stops only whoever made it, and all can see who that is'(t) {
    const g = await open(t, { seats: 4, width: 420, height: 640 }), [, , me] = g.seats, others = g.seats.filter((f) => f !== me);
    let s = await both(g); await awake(g);
    for (const p of wrongIn(s)) await press(me, p);
    await Promise.all([saying(others[0], 'Cem picked a wrong three'), ...others.map((f) => f.waitForFunction(() => document.querySelector('[data-testid="seat-2"]').hasAttribute('data-out')))]);
    await snap(g, 'four-wrong');
    s = await both(g, 1);
    for (const f of g.seats) assert.equal(await f.evaluate(() => document.querySelectorAll('.lr-box[data-out]').length), 1);
    await pressInVain(me, trioIn(s)[0]);
    same(await raised(me), []);
    for (const k of [0, 3]) { for (const p of trioIn(s)) await press(g.seats[k], p); s = await both(g, s.last.n + 1); if (!k) await awake(g); }
    assert.deepEqual(s.score, [1, 0, 0, 1], 'the others play on');
    for (const f of g.seats) await f.waitForFunction(() => !document.querySelector('.lr-box[data-out]'), null, { timeout: PAUSE_MS + 2000 });
    await awake(g);
    for (const p of trioIn(s)) await press(me, p);
    assert.deepEqual((await both(g, s.last.n + 1)).score, [1, 0, 1, 1], 'then they do as well');
  },

  async 'somebody goes and comes back: the race goes on, also without the page that ran it, but never for one alone'(t) {
    const g = await open(t, { seats: 3, width: 420, height: 640, lag: 30 });
    let s = await both(g);
    const take = async (seat) => { await awake(g); const from = s.last.n, at = Date.now(); for (const p of trioIn(s)) await press(g.seats[seat], p); s = await both(g, from + 1, 20000); assert.equal(s.last.seat, seat); return Date.now() - at; };
    const away = (seat, yes) => Promise.all(here(g).map((f) => f.waitForFunction(([seat, yes]) => document.querySelector(`[data-testid="seat-${seat}"]`).hasAttribute('data-away') === yes, [seat, yes], { timeout: 20000 })));
    await take(1);
    await closes(g, 2); await away(2, true);
    await snap(g, 'three-away');
    assert.equal(await g.seats[0].evaluate(() => document.querySelectorAll('.lr-place[data-look="back"]').length), 0, 'the cards stay as they are');
    for (const seat of [0, 1, 0]) await take(seat);
    await returns(g, 2); await away(2, false);
    s = await both(g, s.last.n, 20000);
    assert.equal(await g.seats[2].evaluate(() => document.querySelectorAll('.lr-fly > *').length), 0, 'whoever comes back sees the table as it is');
    await shows(g, s);
    await take(2);
    await closes(g, 0); await away(0, true); // this page has run the game until now
    t.note(`without the page that ran the game, the next trio is decided after ${await take(1)} ms, clicks included`);
    await take(2);
    await closes(g, 1);
    const last = g.seats[2];
    await last.waitForFunction(() => document.querySelectorAll('.lr-place[data-look="back"]').length >= 12, null, { timeout: 20000 });
    assert.equal(await id(last, 'say').innerText(), 'The cards wait for the others');
    await snap(g, 'one-left');
    await returns(g, 0);
    s = await both(g, s.last.n, 20000);
    assert.deepEqual(s.score, [2, 3, 2]);
    await take(0); await take(2);
    await returns(g, 1); await take(1);
    assert.deepEqual(s.score, [3, 4, 3]);
  },

  async 'a phone that was asleep shows the table as it is now, without the cards of the last minutes'(t) {
    for (const seats of [2, 4]) {
      const page = await bench(t, { seats, w: 390, h: 740 });
      const seen = (age) => page.evaluate(async (age) => {
        const { state: s, now, logic } = bench, cards = logic.findTrio(s.table.filter((c) => c !== null)), places = cards.map((c) => s.table.indexOf(c)), t = now();
        const play = s.phase === 'play' ? s : { ...s, phase: 'play', up: s.table.map(() => t - 60000) };
        if (play !== s) bench.set(play);
        const deck = play.deck.slice(), table = play.table.map((c, p) => (places.includes(p) && deck.length ? deck.pop() : c));
        bench.set({ ...play, deck, table, up: play.up.map((u, p) => (places.includes(p) ? t - age + 900 : u)), score: play.score.map((n, k) => n + (k === 1)), won: play.won.map((w, k) => (k === 1 ? cards : w)), taken: [...play.taken, 1], last: { n: play.last.n + 1, type: 'take', seat: 1, when: t - age, places, cards, at: t - age, lead: null, second: null, more: 0 } }, false);
        await new Promise((ok) => setTimeout(ok, 60));
        return { flying: document.querySelectorAll('.lr-fly > *').length, say: document.querySelector('[data-testid="say"]').textContent, score: document.querySelector('[data-testid="score-1"]').textContent, up: document.querySelectorAll('.lr-place[data-look="face"]').length === table.length };
      }, age);
      assert.deepEqual(await seen(60000), { flying: 0, say: '', score: '1', up: true });
      assert.deepEqual(await seen(3500), { flying: 0, say: '', score: '2', up: true });
      const fresh = await seen(100);
      assert.deepEqual([fresh.flying, fresh.say], [3, 'Ben took a trio'], 'what happens now is shown');
    }
  },

  async 'alone: all the trios there are, a wrong three, a refresh, and the time at the end'(t) {
    const g = await open(t, { seats: 1, seed: 'alone', width: 390, height: 844, touch: true }), [me] = g.seats, said = [];
    let s = await both(g), takes = 0;
    assert.deepEqual([s.score, s.began > 0], [[0], true]);
    await me.evaluate(() => { const say = document.querySelector('[data-testid="say"]'); window.__said = []; new MutationObserver(() => { const text = say.textContent.trim(); if (text) window.__said.push(text); }).observe(say, { subtree: true, childList: true, characterData: true }); });
    const { began } = s;
    while (s.phase === 'play') {
      await awake(g);
      if (takes === 3) { // three seconds without a click, as with others
        for (const p of wrongIn(s)) await press(me, p);
        await me.locator('[data-testid="say"]').filter({ hasText: 'Not a trio: ' }).waitFor({ timeout: 4000 });
        await snap(g, 'alone-wrong');
        await pressInVain(me, trioIn(s)[0]);
        same(await raised(me), [], 'no card can be picked now');
        await me.locator('[data-testid="say"]').filter({ hasText: 'Not a trio' }).waitFor({ state: 'hidden', timeout: PAUSE_MS + 3000 }).catch(() => {});
        await pause(300);
      }
      if (takes === 9) {
        said.push(...await me.evaluate(() => window.__said));
        await me.evaluate(() => { window.__old = true; location.reload(); });
        await me.waitForFunction(() => !window.__old && window.__mp?.state, null, { timeout: 30000 });
        await seated(g, 0);
        assert.deepEqual(shared(await both(g)), shared(s), 'the same table, and the same time');
        await awake(g);
      }
      const { n } = (await stateOf(me)).last, places = trioIn(s);
      for (const p of places) await press(me, p);
      s = await both(g, n + 1);
      assert.deepEqual([s.last.type, s.score, s.taken.length], ['take', [++takes], takes]);
      await shows(g, s);
      if (s.phase === 'play') assert.equal(await me.locator('.lr-cord .lr-lamp.is-on').count(), takes, 'a lantern for each');
    }
    assert.equal(takes * 3 + cardsOf(s).length + s.deck, 81, 'no card is lost');
    assert.equal(s.began, began);
    const ms = s.last.when - began, clock = `${Math.floor(Math.round(ms / 1000) / 60)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`, result = me.locator('[data-testid="result"]');
    await result.waitFor({ timeout: 8000 });
    assert.equal(await result.locator('h2').innerText(), `${takes} trios in ${clock}`);
    assert.match(await result.innerText(), cardsOf(s).length ? new RegExp(`The last ${cardsOf(s).length} cards hold no trio\\.`) : /Not a single card is left/);
    for (const text of said) assert.match(text, /^(Not a trio: .+|No trio here: .+ more cards)$/, `nobody is told what they do themselves, but it says "${text}"`);
    assert.equal(await me.getByText(/partner|Waiting for|undefined/).count(), 0);
    await pause(1500); await snap(g, 'alone-over');
    t.note(`${takes} trios in ${clock}, ${cardsOf(s).length} cards left. It said: ${[...new Set(said)].join(' | ')}`);
    await result.locator('[data-testid="play-again"]').click();
    await me.waitForFunction(() => window.__mp.state.phase !== 'over' && window.__mp.state.last.n === 0, null, { timeout: 15000 });
    s = await both(g);
    assert.deepEqual([s.score, s.taken], [[0], []]);
    await awake(g);
    for (const p of trioIn(s)) await press(me, p);
    assert.deepEqual((await both(g, 1)).score, [1], 'and it goes on');
  },

  async 'against three bots: they find trios by themselves, never a wrong one, and nothing waits for them'(t) {
    const g = await open(t, { seats: 1, bots: 3, seed: 'bots', width: 390, height: 844, touch: true }), [me] = g.seats;
    const names = await me.evaluate(() => window.__mp.api.players.map((p) => p.name)), waits = [], at = Date.now();
    let s = await both(g), theirs = 0;
    assert.deepEqual([s.score, s.missing, names.length, new Set(names).size], [[0, 0, 0, 0], [], 4, 4]);
    while (s.phase === 'play') {
      await awake(g);
      const { n } = (await stateOf(me)).last;
      // For the first ones I look on until a bot has taken one. That can last a minute if the table is a hard one
      if (theirs < 3) {
        s = await both(g, n + 1, 180_000);
        assert.deepEqual([s.last.type, s.last.seat > 0], ['take', true]);
        await me.locator('[data-testid="say"]').filter({ hasText: `${names[s.last.seat]} took a trio` }).waitFor({ timeout: 6000 });
        if (!theirs++) await snap(g, 'bots-took');
        await shows(g, s);
        continue;
      }
      s = await stateOf(me);
      if (s.phase !== 'play') break;
      const places = trioIn(s);
      try { for (const p of places) await id(me, `place-${p}`).click({ timeout: 1500 }); } catch { continue; } // a bot was faster
      const clicked = Date.now();
      s = await both(g, s.last.n + 1);
      if (s.last.seat === 0) waits.push(Date.now() - clicked);
    }
    assert.equal(s.taken.length * 3 + cardsOf(s).length + s.deck, 81, 'no card is lost');
    assert.equal(s.score.slice(1).reduce((a, b) => a + b, 0) >= 3, true);
    assert.ok(waits.sort((a, b) => a - b)[waits.length >> 1] < 400, `my trio counts at once: ${waits}`);
    const best = Math.max(...s.score), result = me.locator('[data-testid="result"]');
    await result.waitFor({ timeout: 8000 });
    assert.match(await result.locator('h2').innerText(), s.score[0] === best ? /^You (win with \d+|and .+ win with \d+ each)$/ : / win/);
    await pause(1500); await snap(g, 'bots-over');
    t.note(`${names.map((name, k) => `${name} ${s.score[k]}`).join(', ')} in ${Math.round((Date.now() - at) / 1000)} s. A trio of mine counted after ${waits[waits.length >> 1]} ms`);
    await result.locator('[data-testid="play-again"]').click();
    await me.waitForFunction(() => window.__mp.state.phase === 'play' && window.__mp.state.last.n === 0, null, { timeout: 15000 });
    assert.deepEqual(await me.evaluate(() => window.__mp.api.players.map((p) => p.name)), names, 'against the same ones');
  },

  async 'one person fits into every window'(t) {
    for (const [w, h] of [[360, 592], [360, 300], [412, 860], [667, 327], [500, 480], [820, 1130], [784, 720], [1159, 640], [1280, 672], [2560, 1392]]) {
      const page = await bench(t, { seats: 1, w, h, names: 'Maximilian-Alexand' });
      await page.evaluate(() => bench.later(9000)); // it has begun by itself, and by now the cards are turned up
      for (const scene of ['play', 'over']) assert.deepEqual(await page.evaluate(async (scene) => {
        const { state: s, now } = bench, t = now(), first = window.first ??= s, all = first.deck;
        const mid = { ...first, phase: 'play', began: t - 400_000, up: first.table.map(() => t - 9000), score: [24], won: [all.slice(0, 3)], taken: Array(24).fill(0), last: { n: 30, type: 'take', seat: 0, when: t - 9000, places: [0, 1, 2], cards: all.slice(0, 3), at: t - 9000, lead: null, beaten: null, second: null, more: 0 } };
        bench.set(scene === 'over' ? { ...mid, phase: 'over', deck: [], winner: 0 } : mid);
        await new Promise((ok) => setTimeout(ok, 60));
        document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.cancel(); } });
        await new Promise((ok) => setTimeout(ok, 40));
        const out = [], box = (x) => x.getBoundingClientRect(), root = box(document.querySelector('.stage')), there = (x) => x.checkVisibility({ checkVisibilityCSS: true }) && box(x).width > 0, name = (x) => x.dataset.testid ?? String(x.getAttribute('class'));
        const all_ = (sel) => [...document.querySelectorAll(sel)].filter(there), on = (a, b) => { const x = box(a), y = box(b); return Math.min(x.right, y.right) - Math.max(x.left, y.left) > .6 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > .6; };
        const big = all_('.lr-side, .lr-deck, .lr-place, .result, .lr-cord > svg');
        for (const x of big) { const b = box(x); if (b.left < root.left - .6 || b.top < root.top - .6 || b.right > root.right + .6 || b.bottom > root.bottom + .6) out.push(`${name(x)} sticks out`); }
        if (scene === 'play') big.forEach((x, i) => big.slice(i + 1).forEach((y) => { if (on(x, y)) out.push(`${name(x)} lies on ${name(y)}`); }));
        if (all_('.lr-score').length !== 1 || all_('.lr-place').length < 9) out.push(`something is missing: ${all_('.lr-score').length} scores, ${all_('.lr-place').length} cards`);
        return out.slice(0, 5);
      }, scene), [], `${w} x ${h}, ${scene}`);
      await snap({ page }, `alone-${w}x${h}`);
      await page.context().close();
    }
  },

  async 'three and four fit into every window, with the longest names'(t) {
    const names = 'Maximilian-Alexand,Wolfgang Amadeus,Bartholomew J.,Christopher M.';
    for (const [seats, w, h] of [[4, 360, 592], [3, 360, 592], [4, 360, 300], [4, 412, 860], [4, 667, 327], [4, 820, 1130], [4, 784, 720], [3, 1024, 700], [4, 1159, 640], [4, 1280, 672], [4, 2560, 1392]]) {
      const page = await bench(t, { seats, w, h, names });
      for (const scene of ['play', 'away', 'over']) {
        const bad = await page.evaluate(async (scene) => {
          const { state: s, now } = bench, t = now(), first = window.first ??= s, n = s.score.length, score = [11, 10, 12, 9].slice(0, n), all = first.deck;
          const mid = { ...first, phase: 'play', up: first.table.map(() => t - 9000), score, won: score.map((_, k) => all.slice(k * 3, k * 3 + 3)), taken: Array.from({ length: 24 }, (_, k) => k % n), last: { n: 30, type: 'take', seat: 1, when: t - 9000, places: [0, 1, 2], cards: all.slice(0, 3), at: t - 9000, lead: null, second: null, more: 0 } };
          bench.connected(2, scene !== 'away');
          bench.set(scene === 'over' ? { ...mid, phase: 'over', deck: [], winner: 2 } : mid);
          await new Promise((ok) => setTimeout(ok, 60));
          document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.cancel(); } });
          await new Promise((ok) => setTimeout(ok, 40));
          const out = [], box = (x) => x.getBoundingClientRect(), root = box(document.querySelector('.stage')), there = (x) => x.checkVisibility({ checkVisibilityCSS: true }) && box(x).width > 0;
          const on = (a, b) => { const x = box(a), y = box(b); return Math.min(x.right, y.right) - Math.max(x.left, y.left) > .6 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > .6; };
          const all_ = (sel) => [...document.querySelectorAll(sel)].filter(there), name = (x) => x.dataset.testid ?? x.className;
          for (const x of all_('.lr-box, .lr-deck, .lr-place, .result')) { const b = box(x); if (b.left < root.left - .6 || b.top < root.top - .6 || b.right > root.right + .6 || b.bottom > root.bottom + .6) out.push(`${name(x)} sticks out`); }
          const big = all_('.lr-box, .lr-deck, .lr-place, .result'); big.forEach((x, i) => big.slice(i + 1).forEach((y) => { if (on(x, y)) out.push(`${name(x)} lies on ${name(y)}`); }));
          for (const b of all_('.lr-box')) for (const x of [...b.querySelectorAll('.lr-score, .lr-flag, .lr-off')].filter(there)) { const r = box(x), q = box(b); if (r.left < q.left || r.right > q.right || r.top < q.top || r.bottom > q.bottom) out.push(`${name(x)} leaves the box`); }
          if (all_('.lr-score').length !== n) out.push('a score is missing');
          return out.slice(0, 4);
        }, scene);
        assert.deepEqual(bad, [], `${seats} people, ${w} x ${h}, ${scene}`);
      }
      await page.context().close();
    }
  },
};

// ---------------------------------------------------------------- running them

const jobs = onlyNamed(Object.entries(PARTS), filters), problems = [];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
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
console.log(problems.length ? `\n${problems.length} parts failed` : '\nLantern Rush works on every seat');
process.exit(problems.length ? 1 : 0);
