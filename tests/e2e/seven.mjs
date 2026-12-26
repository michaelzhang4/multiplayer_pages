// Plays Seven or Bust through the real screen: node tests/e2e/seven.mjs [part ...] [--shots=dir] [--headed] [--at-once=2]
// Two play in the harness, through the real room. Three and four, and tables that are stacked for a rule, are on a page of their own: pages/seven.html.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { choose } from '../../dev/seven-bots.mjs';
import { COPIES, KNOT, PATCH, PUMP, SEVEN, TWICE, canStay, points } from '../../js/games/seven/logic.js';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`))?.split('=')[1];
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--')), shots = flag('shots') ?? null, AT_ONCE = Number(flag('at-once') ?? 2);
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(0), base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const GUARD_MS = 260, GUARD = GUARD_MS + 40; // a click right after a card was shown was meant for the moment before, and does not count
const sumOf = (list) => list.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- opening it

async function newPage(t, { width, height, touch = false, calm = false }) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: calm ? 'reduce' : 'no-preference' });
  t.contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon/.test(m.location().url)) t.problems.push(`console: ${m.text()}`); });
  return page;
}

/** Two players in the harness: one page, so neither of them is a tab in the background that the browser slows down. */
async function open(t, { seed = 's1', lag = 0, goal = '100', width = 700, height = 640, ...how } = {}) {
  const page = await newPage(t, { width: 2 * width, height, ...how });
  await page.goto(`${base}/dev/harness.html?game=seven&seed=${seed}&lag=${lag}&opts=${encodeURIComponent(JSON.stringify({ goal }))}`);
  await page.addStyleTag({ content: `nav { display: none !important; } body { overflow: hidden; } main { display: block !important; position: relative; padding: 0 !important; }
    iframe { position: absolute; top: 0; left: 0; width: ${width}px !important; height: ${height}px !important; border: 0 !important; border-radius: 0 !important; } #guest { left: ${width}px; }` });
  const g = { page, lag, frames: [], names: ['Ana', 'Ben'] };
  for (const seat of [0, 1]) await seated(g, seat);
  return g;
}
/** The page of this seat shows the game: at the start, and again after a reload. */
async function seated(g, seat) {
  for (const end = Date.now() + 40000; ; await pause(50)) {
    const frame = g.page.frame({ name: seat ? 'guest' : 'host' });
    if (frame && await frame.evaluate(() => !!window.__mp?.state && !!document.querySelector('.g-seven')).catch(() => false)) { g.frames[seat] = frame; return; }
    if (Date.now() > end) assert.fail(`seat ${seat} never showed the game`);
  }
}
/** 2 to 4 players on one page, with a small host in it. `show` are the seats that have a screen. */
async function bench(t, { seats = 3, show = null, w = 420, h = 700, lag = 40, goal = '200', seed = 'x', first = 0, names = 'Ada,Ben,Cleo,Dan', width, height, ...how } = {}) {
  const all = show ?? Array.from({ length: seats }, (_, s) => s), page = await newPage(t, { width: width ?? all.length * (w + 12), height: height ?? h, ...how });
  await page.goto(`${base}/tests/e2e/pages/seven.html?seats=${seats}&show=${all}&w=${w}&h=${h}&lag=${lag}&goal=${goal}&seed=${seed}&first=${first}&names=${encodeURIComponent(names)}`);
  await page.waitForFunction(() => window.bench && document.querySelector('.g-seven'));
  await page.evaluate(() => document.fonts.ready);
  return { page, lag, shown: all, names: names.split(','), bench: true };
}
const snap = async (g, name) => { if (shots) await g.page.screenshot({ path: `${shots}/${name}.png` }); };

// ---------------------------------------------------------------- what is there, and what the screens say

const rootOf = (g, seat) => (g.bench ? g.page.locator(`#box${seat} .g-seven`) : g.frames[seat].locator('.g-seven'));
const id = (g, seat, name) => rootOf(g, seat).locator(`[data-testid="${name}"]`);
const screensOf = (g) => g.shown ?? [0, 1];

/** The state all of them have seen, once event number `n` has happened. */
async function now(g, n = 0, timeout = 15000) {
  if (g.bench) { await g.page.waitForFunction((n) => bench.state.last.n >= n, n, { timeout }); return g.page.evaluate(() => bench.state); }
  for (const end = Date.now() + timeout; ; await pause(15)) {
    const [a, b] = await Promise.all(g.frames.map((f) => f.evaluate(() => window.__mp.state)));
    const { seed, shuffles, pile, used, todo, ...open } = a; // the host's page also has what nobody may know
    if (a.last.n >= n && JSON.stringify(open) === JSON.stringify(b)) return b;
    if (Date.now() > end) assert.fail(`the seats never agreed on event ${n}: ${a.last.n} and ${b.last.n}`);
  }
}

/** Runs in the page: everything one screen says. */
const read = (sb) => {
  const q = (name) => sb.querySelector(`[data-testid="${name}"]`), there = (n) => !!n && n.checkVisibility({ checkVisibilityCSS: true }) && n.getClientRects().length > 0;
  const seats = [...sb.querySelectorAll('.sb-seat')].map((n) => Number(n.dataset.testid.slice(5))).sort();
  return {
    hands: seats.map((s) => ({ cards: [...q(`seat-${s}`).querySelectorAll('.sb-slot')].map((n) => n.dataset.card).filter(Boolean).map(Number), extras: [...q(`seat-${s}`).querySelectorAll('.sb-extra')].map((n) => Number(n.dataset.card)),
      out: q(`seat-${s}`).dataset.out || null, double: q(`seat-${s}`).querySelectorAll('.sb-twin').length, sum: q(`sum-${s}`).textContent, score: Number(q(`score-${s}`).textContent) })),
    left: Number(q('left').textContent), sign: there(q('sign').firstChild) ? q('sign').textContent : '', turn: sb.dataset.turn, open: sb.querySelector('.sb-top').dataset.look,
    can: ['more', 'stay', 'next', ...seats.map((s) => `give-${s}`)].filter((name) => there(q(name)) && q(name).getAttribute('aria-disabled') !== 'true'), stay: there(q('stay')) ? q('stay').textContent : null, ask: there(q('ask')) ? q('ask').textContent : null,
    moving: sb.querySelectorAll('.sb-fx > *, .is-coming').length,
  };
};
/** The same, worked out from the state. */
function wanted(s, me, names) {
  const { phase, ask, turn, hands, score, left } = s, actor = phase === 'play' ? ask?.seat ?? turn : null, mine = actor === me;
  return {
    hands: hands.map((h, seat) => {
      const extras = [...h.extras, ...(h.patch ? [PATCH] : []), ...h.kept], sum = points(h);
      if (ask?.seat === seat) extras.splice(ask.card === PATCH ? extras.lastIndexOf(PATCH) : extras.indexOf(ask.card), 1); // it lies on the pile, for all to see
      return { cards: h.cards, extras, out: h.out, double: h.double === null ? 0 : 1, sum: h.out === 'bust' ? 'Bust' : h.out === 'away' && !sum ? 'Away' : `${phase === 'play' ? '' : '+'}${sum}`, score: score[seat] };
    }),
    left: sumOf(left), sign: phase === 'over' ? '' : phase === 'pause' ? 'Round over' : mine ? 'Your turn' : `${names[actor]}’s turn`, turn: actor === null ? 'none' : mine ? 'me' : 'other', open: ask ? 'front' : 'none',
    can: phase === 'pause' ? ['next'] : phase === 'over' || !mine ? [] : ask ? hands.flatMap((_, seat) => (ask.to.includes(seat) ? [`give-${seat}`] : [])) : ['more', ...(canStay(s, me) ? ['stay'] : [])],
    stay: phase !== 'play' || (ask && mine) ? null : `Stay${hands[me].out === 'bust' || !canStay(s, me) ? '' : ` +${points(hands[me])}`}`,
    ask: ask && mine ? { [KNOT]: 'Who has to stay?', [PUMP]: 'Who takes three cards?', [PATCH]: 'Who gets the spare Patch?' }[ask.card] : null, moving: 0,
  };
}
/** Every screen has come to rest and shows this state, and nothing else. */
async function shows(g, s, seats = screensOf(g), timeout = 12000) {
  for (const me of seats) {
    const want = JSON.stringify(wanted(s, me, g.names)); let got = '';
    for (const end = Date.now() + timeout; ; await pause(25)) {
      got = JSON.stringify(await rootOf(g, me).evaluate(read));
      if (got === want) break;
      if (Date.now() > end) assert.deepEqual(JSON.parse(got), JSON.parse(want), `the screen of seat ${me}, event ${s.last.n}: ${JSON.stringify(s.last.steps)}`);
    }
  }
  return s;
}

// ---------------------------------------------------------------- playing

/** A person's click: they see that they may, and then press. */
async function press(g, seat, name) {
  const button = id(g, seat, name);
  await button.and(rootOf(g, seat).locator('[aria-disabled="false"]')).waitFor({ timeout: 12000 });
  await pause(GUARD);
  await button.click({ timeout: 8000 });
}
/** Whoever has to do something does it, the way a bot thinks. Returns the state after it. */
async function move(g, s, bot = 'gut', by = press) {
  const seat = s.phase === 'pause' ? s.last.n % s.seats : s.ask?.seat ?? s.turn, act = s.phase === 'pause' ? { type: 'next' } : choose(s, seat, bot);
  const who = s.phase === 'pause' && !screensOf(g).includes(seat) ? screensOf(g)[0] : seat;
  await by(g, who, { card: 'more', stay: 'stay', next: 'next', give: `give-${act.to}` }[act.type]);
  const next = await now(g, s.last.n + 1);
  assert.equal(next.last.n, s.last.n + 1, 'one click, one move');
  return next;
}
/** The bench: these hands lie there, these cards come next, and it is seat 0's turn. */
const table = (g, hands, next = [], more = {}) => g.page.evaluate(({ hands, next, more, COPIES }) => {
  const s = structuredClone(bench.state), all = COPIES.flatMap((n, card) => Array(n).fill(card)), take = (card) => { const i = all.indexOf(card); if (i < 0) throw new Error(`no card ${card} left`); all.splice(i, 1); return card; };
  const full = Array.from({ length: s.seats }, (_, seat) => ({ cards: [], extras: [], patch: false, saved: 0, kept: [], got: [], double: null, out: null, ...hands[seat] }));
  for (const h of full) { [...h.cards, ...h.extras, ...h.kept, ...h.got].forEach(take); if (h.patch) take(21); if (h.double !== null) take(h.double); }
  const pile = next.map(take).reverse(), used = more.empty ? all.splice(0) : [], left = Array(22).fill(0);
  delete more.empty;
  for (const card of [...all, ...pile]) left[card]++;
  bench.set({ ...s, phase: 'play', turn: 0, ask: null, todo: [], won: null, winner: null, hands: full, pile: [...all, ...pile], used, left, ...more, last: { n: s.last.n + 1, type: 'card', seat: 0, at: Date.now() - 9000, steps: [] } });
  return bench.state;
}, { hands, next, more, COPIES });
const box = (n) => n.boundingBox();

// ---------------------------------------------------------------- the parts

const PARTS = {
  async 'two play a whole game with real clicks, and then another one'(t) {
    const g = await open(t, { seed: 'whole2', lag: 30 });
    let s = await shows(g, await now(g)), moves = 0;
    const first = JSON.stringify(s.hands), dealer = s.first, seen = new Set(), at = Date.now();
    while (s.phase !== 'over') {
      s = await shows(g, await move(g, s, moves % 7 === 3 ? 'brave' : 'gut'));
      for (const step of s.last.steps) seen.add(step.as ?? step.k);
      moves++;
    }
    t.note(`${s.score.join(' to ')} after ${s.round} rounds, ${moves} clicks, ${Math.round((Date.now() - at) / 1000)} s without thinking. It had: ${[...seen].join(', ')}`);
    assert.ok(Math.max(...s.score) >= 100 && s.score[s.winner] === Math.max(...s.score));
    for (const seat of [0, 1]) {
      const title = g.frames[seat].locator('[data-testid="result"] h2');
      await title.waitFor({ timeout: 8000 });
      assert.equal(await title.innerText(), s.winner === seat ? `You win with ${s.score[seat]}` : `${g.names[s.winner]} wins with ${s.score[s.winner]}`);
    }
    await pause(900); await snap(g, 'over');
    /** The cards of the last round and both scores can still be seen beside the result. */
    const free = (seat) => g.frames[seat].evaluate(() => {
      const box = (n) => n.getBoundingClientRect(), r = box(document.querySelector('[data-testid="result"]')), hits = (a) => a.width && a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
      return [...document.querySelectorAll('.g-seven .sb-slot:not(.is-empty), .g-seven .sb-total, .g-seven .sb-base')].filter((n) => hits(box(n))).map((n) => n.className);
    });
    for (const seat of [0, 1]) assert.deepEqual(await free(seat), [], 'the result covers nothing that counts');
    await g.frames[1].evaluate(() => { window.__old = true; location.reload(); });
    await g.frames[1].waitForFunction(() => !window.__old && document.querySelector('[data-testid="result"] h2')?.textContent, null, { timeout: 30000 });
    await seated(g, 1);
    await shows(g, s);
    assert.deepEqual(await free(1), [], 'nor after a reload');
    await g.frames[1].locator('[data-testid="play-again"]').click();
    for (const f of g.frames) await f.waitForFunction(() => window.__mp.state.phase !== 'over' && window.__mp.state.last.n === 0, null, { timeout: 20000 });
    s = await shows(g, await now(g));
    assert.notEqual(JSON.stringify(s.hands), first, 'other cards');
    assert.notEqual(s.first, dealer, 'and the other one begins');
    assert.deepEqual([s.score, s.round, s.goal], [[0, 0], 1, 100]);
    for (let i = 0; i < 4; i++) s = await shows(g, await move(g, s));
  },

  async 'both hold their breath at the same time, and nobody waits for a show'(t) {
    const g = await open(t, { seed: 'breath', lag: 90, goal: '200' });
    let s = await shows(g, await now(g));
    for (const f of g.frames) await f.evaluate(() => {
      window.__log = [];
      const sb = document.querySelector('.g-seven'), top = sb.querySelector('.sb-top'), n = () => window.__mp.state.last.n, can = () => sb.querySelector('[data-testid="more"]').getAttribute('aria-disabled') === 'false';
      let look = 'none', could = can();
      new MutationObserver(() => {
        if (top.dataset.look !== look) { look = top.dataset.look; window.__log.push({ at: performance.timeOrigin + performance.now(), what: look, n: n() }); }
        if (can() !== could) { could = can(); window.__log.push({ at: performance.timeOrigin + performance.now(), what: could ? 'can' : 'cannot', n: n() }); }
      }).observe(sb, { subtree: true, attributes: true, attributeFilter: ['data-look', 'aria-disabled'] });
    });
    const apart = [], breaths = [], waits = [];
    for (let i = 0; i < 16; i++) {
      const before = s, seat = s.ask?.seat ?? s.turn, risk = seat === null ? 0 : s.hands[seat].cards.reduce((n, c) => n + s.left[c], 0);
      for (const f of g.frames) await f.evaluate(() => { window.__log.length = 0; });
      s = await move(g, s, 'gut');
      await shows(g, s);
      if (s.last.type !== 'card' || before.phase !== 'play' || before.ask) continue;
      const [a, b] = await Promise.all(g.frames.map((f) => f.evaluate(() => window.__log)));
      const front = (log) => log.find((e) => e.what === 'front')?.at, back = [a, b][seat].find((e) => e.what === 'back').at;
      apart.push(Math.abs(front(a) - front(b)));
      breaths.push({ risk: risk > 0, ms: front([a, b][seat]) - back });
      const next = s.phase === 'play' && !s.ask ? [a, b][s.turn].filter((e) => e.what === 'can').at(-1)?.at : null;
      if (next && s.last.steps.length === 1) waits.push(next - front([a, b][s.turn]));
    }
    const top = (list) => Math.round(Math.max(...list)), mid = (list) => Math.round(list.slice().sort((x, y) => x - y)[Math.floor(list.length / 2)]);
    t.note(`${apart.length} cards: turned up ${mid(apart)} ms apart in the middle, ${top(apart)} at most. My own breath: ${breaths.map((b) => `${Math.round(b.ms)}${b.risk ? '' : ' (safe)'}`).join(', ')} ms. The buttons of the next one light up ${mid(waits)} ms after the card begins to turn, ${top(waits)} at most, and a click counts ${GUARD_MS} ms after that`);
    assert.ok(apart.length >= 6);
    assert.ok(mid(apart) < 60, 'both see it at the same moment');
    for (const b of breaths) assert.ok(b.ms < (b.risk ? 1100 : 480), `a breath of ${b.ms} ms`);
    assert.ok(mid(waits) < 190 && top(waits) < 320, 'the buttons of the next one are there as soon as the card can be read, and that is 120 ms after it begins to turn');
  },

  async 'one click is one card, however often one presses'(t) {
    const g = await open(t, { seed: 'twice', lag: 60 });
    let s = await shows(g, await now(g));
    while (s.ask || s.phase !== 'play') s = await shows(g, await move(g, s));
    const seat = s.turn, more = id(g, seat, 'more');
    await pause(GUARD);
    await more.evaluate((n) => { for (let i = 0; i < 6; i++) n.click(); });
    await pause(1600);
    const after = await now(g, s.last.n + 1);
    assert.equal(after.last.n, s.last.n + 1, 'six clicks, one card');
    await shows(g, after);
    // Somebody who is not on turn can press what they like
    const idle = after.phase === 'play' ? 1 - (after.ask?.seat ?? after.turn) : null;
    if (idle !== null) {
      for (const name of ['more', 'stay']) await id(g, idle, name).evaluate((n) => n.click());
      await pause(500);
      assert.equal((await now(g)).last.n, after.last.n);
    }
    // The other one has stayed, so it is my turn again right after each of my cards. A second press that comes too soon was meant for the first card, and later it counts
    const b = await bench(t, { seats: 2, show: [0], lag: 0 }), left = () => b.page.evaluate(() => bench.state.hands[0].cards.length);
    s = await shows(b, await table(b, [{ cards: [5] }, { cards: [9], out: 'stay' }], [7, 3, 1]));
    await pause(GUARD);
    await id(b, 0, 'more').evaluate((n) => new Promise((ok) => {
      n.click();
      new MutationObserver((_, watch) => { if (document.querySelector('.sb-top').dataset.look === 'front') { watch.disconnect(); setTimeout(() => { n.click(); ok(); }, 40); } }).observe(n.closest('.g-seven'), { subtree: true, attributes: true, attributeFilter: ['data-look'] });
    }));
    assert.equal(await rootOf(b, 0).locator('.sb-top').getAttribute('data-look'), 'front', 'the card stays there for a look, although it is my turn again');
    await pause(500);
    assert.equal(await left(), 2, 'too soon');
    await id(b, 0, 'more').click();
    await shows(b, await now(b, s.last.n + 2));
    assert.equal(await left(), 3, 'and now it counts');
  },

  async 'a Knot, a Pump and a Patch: who gets them is one click, on the name or on the balloon'(t) {
    const g = await bench(t, { seats: 3, w: 420, h: 700 });
    // The Knot, to somebody by name
    let s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [KNOT]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.ask.card, s.ask.to], [KNOT, [0, 1, 2]]);
    await snap(g, 'ask');
    for (const other of [1, 2]) assert.equal(await id(g, other, 'more').getAttribute('aria-disabled'), 'true', 'the others wait');
    await press(g, 0, 'give-1');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[1].out, s.turn], ['knot', 2]);
    assert.equal(await id(g, 2, 'news').textContent(), 'The Knot: Ben stays with 19');
    // The Pump, by a click on the balloon of the other one. Three cards come, one after the other
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [PUMP, 2, 3, 4]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    await pause(GUARD);
    const other = await box(id(g, 0, 'seat-2'));
    await g.page.mouse.click(other.x + other.width / 2, other.y + other.height * .3);
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[2].cards, s.turn], [[12, 2, 3, 4], 1], 'three cards for Cleo, and it goes on after me');
    // The Pump for myself, by a click on my own balloon, with a double at the second card: then the third does not come
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [PUMP, 2, 5, 4]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    await pause(GUARD);
    await rootOf(g, 0).locator('.is-me .sb-air').click({ position: { x: 60, y: 60 } });
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].cards, s.hands[0].out, s.hands[0].double], [[5, 11, 2], 'bust', 5]);
    await snap(g, 'bust');
    // A second Patch: only who has none can get it
    s = await table(g, [{ cards: [5, 11], patch: true }, { cards: [9, 10] }, { cards: [12] }], [PATCH]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.ask.card, s.ask.to], [PATCH, [1, 2]]);
    assert.ok(!(await id(g, 0, 'give-0').isVisible()));
    await press(g, 0, 'give-2');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual(s.hands.map((h) => h.patch), [true, false, true]);
    // Nobody else is there: it is mine, without a question
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10], out: 'stay' }, { cards: [12], out: 'stay' }], [KNOT]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.phase, s.won], ['pause', [16, 19, 12]]);
  },

  async 'a double, a Patch that saves, seven, and the last card of the pile'(t) {
    const g = await bench(t, { seats: 3, w: 420, h: 700 });
    let s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [11]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].out, s.turn], ['bust', 1]);
    for (const me of [0, 1, 2]) assert.equal(await id(g, me, 'news').textContent(), me ? 'Two 11s: Ada is out' : 'Two 11s: you are out');
    s = await table(g, [{ cards: [5, 11], patch: true, extras: [TWICE] }, { cards: [9, 10] }, { cards: [12] }], [11]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].cards, s.hands[0].patch, s.hands[0].out, s.turn], [[5, 11], false, null, 1], 'both cards are gone, and it goes on');
    assert.equal(await rootOf(g, 1).locator('[data-testid="seat-0"] .plaster').count(), 1, 'the plaster can be seen on the balloon');
    s = await table(g, [{ cards: [5, 11, 1, 2, 3, 4], extras: [TWICE, 14] }, { cards: [9, 10] }, { cards: [12, 6], out: 'bust', double: 12 }], [0], { score: [10, 20, 30] });
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.phase, s.won, s.score], ['pause', [71, 19, 0], [81, 39, 30]], 'seven ends it for everybody');
    assert.match(await id(g, 1, 'news').textContent(), /^Seven for Ada/);
    await snap(g, 'seven');
    await press(g, 2, 'next');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.round, s.first, s.phase], [2, 1, 'play'], 'anybody may deal, and the next one begins');
    // One card is left. When it is gone, the used ones are the new pile, and the number says so
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [8], { empty: true });
    assert.equal(sumOf(s.left), 1);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.last.steps.map((x) => x.k), sumOf(s.left)], [['card', 'shuffle'], 94 - 6]);
  },

  async 'what is still in the pile, and every card in full, by mouse and by finger'(t) {
    const g = await bench(t, { seats: 2, show: [0], w: 420, h: 700, lag: 0 });
    const s = await table(g, [{ cards: [5, 11, 12], extras: [14, TWICE], patch: true }, { cards: [9, 10] }], [8, 8, 8]), tip = rootOf(g, 0).locator('.sb-tip'), hover = async (node) => { const b = await box(node); await g.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await pause(260); };
    await shows(g, s);
    assert.ok(await tip.isHidden());
    await hover(id(g, 0, 'pile'));
    assert.ok(await tip.isVisible());
    await snap(g, 'pile');
    for (let card = 0; card < 22; card++) {
      const n = id(g, 0, `left-${card}`);
      assert.equal(await n.locator('b').innerText(), String(s.left[card]), `card ${card}`);
      if (card <= 12) assert.equal(await n.locator('.sb-left__dots i:not(.is-gone)').count(), s.left[card]);
    }
    assert.deepEqual(await rootOf(g, 0).locator('.is-mine').evaluateAll((all) => all.map((n) => n.dataset.testid)), ['left-5', 'left-11', 'left-12'], 'what I have has a ring');
    const say = async (node) => { await hover(node); assert.ok(await tip.isVisible()); return tip.innerText(); };
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-slot').nth(1)), /^Number 11\s+The game has eleven of them\. 10 are still in the pile\./);
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-slot').nth(6)), /15 points more/);
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-base')), /This round: 60\s+\(5 \+ 11 \+ 12\) × 2 \+ 4/);
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-extras')), /\+4[^]*×2[^]*Patch/);
    assert.match(await say(rootOf(g, 0).locator('[data-testid="seat-1"] .sb-slot').first()), /^Number 9/);
    await g.page.mouse.move(2, 2);
    await tip.waitFor({ state: 'hidden', timeout: 3000 });
    // The same with a finger, on a small phone: a tap opens it, another tap anywhere closes it
    const f = await bench(t, { seats: 4, show: [0], w: 360, h: 592, lag: 0, touch: true }), tap = async (node) => { const b = await box(node); await f.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await pause(120); }, card = rootOf(f, 0).locator('.sb-tip');
    await shows(f, await table(f, [{ cards: [5, 11, 12] }, { cards: [9, 10] }, { cards: [3], extras: [13, 14, 15, 16] }, { cards: [12] }]));
    for (const node of [id(f, 0, 'pile'), rootOf(f, 0).locator('.is-me .sb-slot').first(), rootOf(f, 0).locator('[data-testid="seat-2"] .sb-extras')]) {
      await tap(node);
      assert.ok(await card.isVisible(), 'a tap opens it');
      const b = await box(card);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= 360 && b.y + b.height <= 592, `it stays on the screen: ${JSON.stringify(b)}`);
      await tap(node);
      assert.ok(await card.isHidden(), 'and a second one closes it');
    }
    await tap(id(f, 0, 'pile')); await snap(f, 'pile-phone');
    await tap(id(f, 0, 'news'));
    assert.ok(await card.isHidden());
  },

  async 'the keyboard alone, for a whole round'(t) {
    const g = await open(t, { seed: 'keys', width: 800, height: 640 }), { keyboard } = g.page;
    let s = await shows(g, await now(g)), rounds = 0;
    const at = (seat) => g.frames[seat].evaluate(() => document.activeElement?.dataset?.testid ?? null);
    await id(g, 0, 'more').focus();
    await g.page.keyboard.press('Shift+Tab');
    assert.equal(await at(0), 'pile', 'the pile comes before the buttons');
    await pause(200);
    assert.ok(await rootOf(g, 0).locator('.sb-tip').isVisible(), 'and opens for the keyboard as well');
    await keyboard.press('Escape');
    assert.ok(await rootOf(g, 0).locator('.sb-tip').isHidden());
    assert.notEqual(await g.frames[0].evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none', 'where I am can be seen');
    /** Gets to the button with the arrows, from wherever the focus is among them, and presses it. */
    const byKeys = async (g, seat, name) => {
      const wanted = id(g, seat, name);
      await wanted.and(rootOf(g, seat).locator('[aria-disabled="false"]')).waitFor({ timeout: 12000 });
      await pause(GUARD);
      const here = await at(seat);
      if (!here || !(await id(g, seat, 'acts').evaluate((acts) => acts.contains(document.activeElement)))) await id(g, seat, 'acts').locator('button:visible').first().focus();
      for (let k = 0; k < 5 && await at(seat) !== name; k++) await keyboard.press('ArrowRight');
      assert.equal(await at(seat), name);
      await keyboard.press(s.last.n % 2 ? 'Enter' : 'Space');
    };
    for (let i = 0; i < 60 && rounds < 2; i++) {
      const phase = s.phase;
      s = await shows(g, await move(g, s, 'gut', byKeys));
      if (phase === 'pause') rounds++;
      if (s.phase === 'over') break;
    }
    assert.ok(rounds >= 1);
    // The buttons change under the focus: it does not fall out of the game
    const b = await bench(t, { seats: 3, show: [0], lag: 0 });
    let q = await table(b, [{ cards: [5] }, { cards: [9] }, { cards: [12] }], [KNOT]);
    await shows(b, q);
    const focused = () => b.page.evaluate(() => document.activeElement?.dataset?.testid ?? null);
    await id(b, 0, 'more').focus(); await pause(GUARD);
    await b.page.keyboard.press('Enter');
    q = await shows(b, await now(b, q.last.n + 1));
    assert.equal(await focused(), 'give-0', 'the first name has it now');
    await pause(GUARD);
    await b.page.keyboard.press('ArrowRight'); await b.page.keyboard.press('ArrowRight');
    assert.equal(await focused(), 'give-2');
    await b.page.keyboard.press('Enter');
    q = await shows(b, await now(b, q.last.n + 1));
    assert.deepEqual([q.hands[2].out, await focused()], ['knot', 'more']);
  },

  async 'a finger on a small phone'(t) {
    const g = await open(t, { seed: 'finger', width: 360, height: 640, touch: true });
    let s = await shows(g, await now(g));
    const tap = async (g, seat, name) => {
      const button = id(g, seat, name);
      await button.and(rootOf(g, seat).locator('[aria-disabled="false"]')).waitFor({ timeout: 12000 });
      await pause(GUARD);
      const b = await box(button);
      assert.ok(b.width >= 100 && b.height >= 44, `${name} is large enough: ${b.width} × ${b.height}`);
      await g.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const place = async () => Promise.all([0, 1].map((seat) => box(id(g, seat, 'acts')))), before = await place();
    for (let i = 0; i < 14 && s.phase !== 'over'; i++) { s = await shows(g, await move(g, s, 'gut', tap)); if (s.phase !== 'over') assert.deepEqual(await place(), before, 'the buttons are always in the same place'); }
    await snap(g, 'phone');
  },

  async 'a reload on either side in the middle of a round'(t) {
    const g = await open(t, { seed: 'reload', lag: 20, goal: '200' });
    let s = await shows(g, await now(g));
    for (let i = 0; i < 3; i++) s = await shows(g, await move(g, s));
    for (const seat of [1, 0, 1]) {
      const stays = 1 - seat, src = await g.frames[seat].evaluate(() => location.href), go = (url) => g.page.evaluate(([name, url]) => { document.getElementById(name).src = url; }, [seat ? 'guest' : 'host', url]);
      await go('about:blank');
      await pause(700);
      await go(src);
      await seated(g, seat);
      const again = await now(g, s.last.n);
      assert.deepEqual([again.hands, again.score, again.left, again.turn, again.ask], [s.hands, s.score, s.left, s.turn, s.ask], 'the same table');
      await shows(g, again);
      const heard = await g.frames[stays].evaluate(() => document.querySelectorAll('.g-seven').length);
      assert.equal(heard, 1);
      s = await shows(g, await move(g, again));
      s = await shows(g, await move(g, s));
    }
    // The table comes once more when the other page is back. Who is just about to press then is not held up by it
    while (s.turn !== 1 || s.phase !== 'play' || s.ask) s = await shows(g, await move(g, s));
    await pause(GUARD);
    await g.frames[1].evaluate(() => { const { transport } = window.__mp, off = transport.on('message', (m) => { if (m.t !== 'match') return; off(); setTimeout(() => document.querySelector('.g-seven [data-testid="more"]').click(), 60); }); });
    await g.frames[0].evaluate(() => location.reload());
    await pause(300);
    await seated(g, 0);
    s = await shows(g, await now(g, s.last.n + 1), [0, 1], 20000);
    // And exactly while a card is being turned
    while (s.phase !== 'play' || s.ask || s.hands[s.turn].cards.length < 2) s = await shows(g, await move(g, s, 'brave'));
    await pause(GUARD);
    await id(g, s.turn, 'more').click();
    await g.frames[1].evaluate(() => location.reload());
    await pause(300);
    await seated(g, 1);
    s = await shows(g, await now(g, s.last.n + 1), [0, 1], 20000);
    await shows(g, await move(g, s));
  },

  async 'without motion nothing moves, and everything still happens'(t) {
    const g = await open(t, { seed: 'calm', calm: true });
    let s = await shows(g, await now(g));
    for (const f of g.frames) await f.evaluate(() => { window.__moved = 0; const look = () => { window.__moved = Math.max(window.__moved, document.querySelector('.g-seven')?.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect.getKeyframes().some((k) => k.transform || k.scale || k.translate || k.rotate)).length ?? 0); requestAnimationFrame(look); }; look(); });
    for (let i = 0; i < 14 && s.phase !== 'over'; i++) s = await shows(g, await move(g, s, 'brave'));
    for (const f of g.frames) assert.equal(await f.evaluate(() => window.__moved), 0);
  },

  async 'three play a whole game, and one of them goes and comes back'(t) { await group(t, 3, 'three', 160); },
  async 'four play a whole game, and one of them goes and comes back'(t) { await group(t, 4, 'four', 160); },

  async 'a host that sends nonsense, and then the truth again'(t) {
    const g = await bench(t, { seats: 3, show: [0, 1], lag: 0 });
    const s = await shows(g, await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [7]));
    const n = await g.page.evaluate(() => {
      const EVIL = '"><img src=x onerror="window.pwned=1">', many = (v, k = 900) => Array(k).fill(v), step = { k: 'card', seat: 0, card: 5, as: 'new' };
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      window.lies = [(v) => leaves(v), () => null, () => EVIL, () => [], () => ({}), (v) => ({ ...v, hands: many(EVIL) }), (v) => ({ ...v, hands: v.hands.map(() => ({ cards: many(5), extras: many(18), kept: many(20), got: many(19), patch: EVIL, saved: 1e9, double: 5, out: EVIL })) }),
        (v) => ({ ...v, score: [1e9, -4, EVIL], goal: 7, round: EVIL }), (v) => ({ ...v, left: many(1e9), turn: 99 }), (v) => ({ ...v, turn: 0, ask: { seat: 0, card: 20, to: many(1) } }), (v) => ({ ...v, turn: null, ask: { seat: 0, card: EVIL, to: [EVIL] } }), (v) => ({ ...v, turn: 1, ask: { seat: 0, card: 19, to: [2, 9, -1, 2, 1] } }),
        (v, k) => ({ ...v, last: { ...v.last, n: k, at: 1e300, steps: many(step, 5000) } }), (v, k) => ({ ...v, last: { n: k, type: EVIL, seat: EVIL, at: EVIL, steps: [leaves(step), { k: EVIL }, { k: '__proto__' }, { ...step, seat: 9 }, { ...step, as: 'constructor' }, { k: 'end', won: EVIL, seven: 7 }, { k: 'shuffle', left: EVIL }, { k: 'give', by: 5, seat: 1, card: 5 }] } }),
        (v, k) => ({ ...v, phase: 'pause', turn: null, won: many(EVIL), last: { ...v.last, n: k, steps: [{ k: 'end', won: [1, 1e300, EVIL], seven: 0 }, { k: 'round', round: 1e300, first: EVIL }, { k: 'back', seat: 0 }, { k: 'leave', seat: 2 }] } })];
      return window.lies.length;
    });
    for (let k = 0; k < n; k++) {
      await g.page.evaluate((k) => { for (const p of bench.pages.values()) p.lie = (v) => window.lies[k](v, v.last.n + 1); bench.send(0); bench.send(1); bench.send(0, true); }, k);
      await pause(260);
      for (const me of [0, 1]) await id(g, me, 'more').evaluate((b) => b.click());
      assert.deepEqual(await g.page.evaluate(() => [window.pwned ?? 0, document.images.length, document.querySelectorAll('.g-seven *').length < 6000]), [0, 0, true], `lie ${k}`);
    }
    await g.page.evaluate(() => { for (const p of bench.pages.values()) p.lie = null; bench.set({ ...bench.state, last: { ...bench.state.last, n: bench.state.last.n + 5 } }); });
    await shows(g, await now(g, s.last.n + 5));
    // The end, told in lies: the panel shows it as text
    await g.page.evaluate(() => { const p = bench.pages.get(0); p.lie = (v) => ({ ...v, phase: 'over', turn: null, winner: 1, score: [3, '<b>9</b>', 1e9], last: { ...v.last, n: v.last.n + 1, steps: [{ k: 'win', seat: 1 }] } }); bench.send(0); });
    await g.page.locator('#box0 [data-testid="result"]').waitFor({ timeout: 6000 });
    assert.deepEqual(await g.page.evaluate(() => [window.pwned ?? 0, document.images.length, document.querySelectorAll('#box0 h2 b').length]), [0, 0, 0]);
  },

  async 'everything has its place in every size, for two, three and four'(t) {
    const LONG = 'Bartholomew the Great 99,Wilhelmina von Hohenstein,Ω≈ç√∫˜µ≤≥÷åß∂ƒ©˙∆˚¬,WWWWWWWWWWWWWWWWWWWWWWWW', full = (cards, more) => ({ cards, extras: [14, 13], patch: true, ...more });
    const SIZES = [[360, 592], [360, 640], [390, 740], [430, 830], [667, 327], [844, 340], [600, 552], [784, 720], [768, 976], [900, 820], [1024, 700], [1280, 672], [1920, 1032], [2560, 1392], [2560, 1000]];
    const SCENES = {
      full: [[full([5, 11, 12, 9, 8, 10], { extras: [14, 18, 17] }), full([12, 3, 8, 7, 10, 9], { extras: [13], saved: 2 }), full([10, 7, 11, 2, 6, 12], { extras: [16, 15], out: 'knot', patch: false }), { cards: [9, 12], out: 'bust', double: 12 }], {}],
      give: [[{ cards: [5, 11], kept: [KNOT] }, { cards: [12] }, { cards: [10] }, { cards: [9] }], { turn: 0, ask: { seat: 0, card: KNOT, to: [0, 1, 2, 3] } }],
      pause: [[{ cards: [5, 11, 12, 9, 8, 10, 4] }, { cards: [12, 3] }, { cards: [10], out: 'knot' }, { cards: [], out: 'away' }], { phase: 'pause', turn: null }],
      over: [[{ cards: [5, 11, 12, 9, 8, 10, 4] }, { cards: [12, 3] }, { cards: [10], out: 'knot' }, { cards: [], out: 'away' }], { phase: 'over', turn: null, winner: 1, score: [199, 204, 187, 140] }],
    };
    const bad = [];
    let looked = 0;
    for (const [w, h] of SIZES) for (const seats of [2, 3, 4]) {
      const g = await bench(t, { seats, show: [0], w, h, lag: 0, names: LONG, width: w, height: h });
      for (const [scene, [hands, more]] of Object.entries(SCENES)) {
        const state = { ...more };
        for (const key of ['score']) if (state[key]) state[key] = state[key].slice(0, seats);
        if (state.ask) state.ask = { ...state.ask, to: state.ask.to.filter((x) => x < seats) };
        if (state.phase) state.won = hands.slice(0, seats).map((x) => points({ extras: [], out: null, ...x }));
        await table(g, hands.slice(0, seats), [], state);
        await pause(scene === 'over' ? 1750 : 90); // the panel comes a moment later, and rises
        const wrong = await g.page.evaluate(scene === 'over' ? crowdedAtTheEnd : crowded);
        bad.push(...wrong.map((what) => `${w} × ${h}, ${seats} players, ${scene}: ${what}`));
        if (shots && (w === 360 || w === 1280)) await snap(g, `size-${w}x${h}-${seats}-${scene}`);
        looked++;
      }
      await g.page.context().close();
    }
    t.note(`${looked} screens`);
    assert.deepEqual(bad, []);
  },
};

/** Three or four in a game: one of them goes in the middle, the others play on, and they come back. */
async function group(t, seats, seed, most) {
  const g = await bench(t, { seats, w: 380, h: 640, lag: 45, goal: '100', seed, width: seats * 392 });
  let s = await shows(g, await now(g)), moves = 0, without = 0;
  while (s.phase !== 'over' && moves < most) {
    if (moves === 9 || moves === 24) { // they come back a while later
      await g.page.evaluate(([seat, gone]) => bench.away(seat, gone), [seats - 1, moves === 9]);
      s = await now(g, s.last.n + 1);
      await shows(g, s);
      if (moves === 9) assert.ok(s.away[seats - 1] && s.hands[seats - 1].out);
    }
    if (s.phase === 'over') break;
    if (s.away[seats - 1]) { without++; assert.notEqual(s.turn, seats - 1, 'it is never the turn of somebody who is away'); }
    s = await shows(g, await move({ ...g, shown: g.shown.filter((x) => !s.away[x]) }, s, moves % 5 === 2 ? 'brave' : 'gut'));
    moves++;
  }
  assert.equal(s.phase, 'over', `a game to 100 is over after ${moves} clicks`);
  assert.ok(without > 5, 'the others played on');
  await g.page.waitForFunction((n) => new Set(bench.results.map((r) => r.seat)).size === n, seats, { timeout: 8000 });
  const results = await g.page.evaluate(() => bench.results);
  for (const seat of g.shown) assert.equal(results.find((r) => r.seat === seat).title, s.winner === seat ? `You win with ${s.score[seat]}` : `${g.names[s.winner]} wins with ${s.score[s.winner]}`);
  assert.deepEqual(await g.page.evaluate(() => bench.refused), [], 'no click was in vain');
  t.note(`${s.score.join(', ')} after ${s.round} rounds and ${moves} clicks, ${without} of them while one was away`);
  await snap(g, `group-${seats}`);
}

/** Runs in the page: what sticks out, lies on top of each other or is too small. */
function crowded() {
  const sb = document.querySelector('.g-seven'), frame = sb.getBoundingClientRect(), wrong = [], rect = (n) => n.getBoundingClientRect(), there = (n) => n && n.checkVisibility({ checkVisibilityCSS: true }) && rect(n).width > 0;
  const all = (sel) => [...sb.querySelectorAll(sel)].filter(there), name = (n) => n.dataset.testid ?? n.className;
  for (const n of all('.sb-seat:not(.is-me), .sb-head, .sb-name, .sb-total, .sb-base, .sb-sum, .sb-slot, .sb-extra, .sb-pile, .sb-stack, .sb-count, .sb-sign, .sb-btn, .sb-ask, .sb-news')) {
    const r = rect(n);
    if (r.left < frame.left - 1 || r.top < frame.top - 1 || r.right > frame.right + 1 || r.bottom > frame.bottom + 1) wrong.push(`${name(n)} sticks out: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
  }
  for (const n of all('.sb-total, .sb-sum, .sb-btn--more, .sb-btn--stay, .sb-ask, .sb-count')) if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth) wrong.push(`${name(n)} is cut: ${n.scrollWidth} in ${n.clientWidth}`);
  const hit = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return x > 1.5 && y > 1.5; };
  const mine = [...all('.is-me > .sb-head'), ...all('.is-me > .sb-cards'), ...all('.is-me > .sb-fig > .sb-base'), ...all('.sb-pile'), ...all('.sb-sign'), ...all('.sb-acts'), ...all('.sb-others'), ...all('.sb-news')];
  mine.forEach((a, i) => mine.slice(i + 1).forEach((b) => { if (hit(rect(a), rect(b))) wrong.push(`${name(a)} lies on ${name(b)}`); }));
  for (const seat of all('.sb-seat:not(.is-me)')) {
    const parts = [seat.querySelector('.sb-head'), seat.querySelector('.sb-cards'), seat.querySelector('.sb-base')].filter(there), r = rect(seat);
    parts.forEach((a, i) => { if (rect(a).bottom > r.bottom + 1 || rect(a).right > r.right + 1) wrong.push(`${name(a)} leaves its box`); parts.slice(i + 1).forEach((b) => { if (hit(rect(a), rect(b))) wrong.push(`${name(a)} lies on ${name(b)} (${name(seat)})`); }); });
    const card = rect(seat.querySelector('.sb-slot')), air = rect(seat.querySelector('.sb-fig'));
    if (card.width < 17) wrong.push(`the cards of ${name(seat)} are only ${card.width.toFixed(1)} wide`);
    if (air.height < 44) wrong.push(`the balloon of ${name(seat)} has only ${air.height.toFixed(0)}`);
  }
  const card = rect(sb.querySelector('.is-me .sb-slot'));
  if (card.width < 34) wrong.push(`my cards are only ${card.width.toFixed(1)} wide`);
  for (const b of all('.sb-btn')) if (rect(b).height < 43 || rect(b).width < 60) wrong.push(`${name(b)} is only ${rect(b).width.toFixed(0)} × ${rect(b).height.toFixed(0)}`);
  return wrong;
}
/** The same at the end: the panel is there, inside, and covers neither cards nor scores. */
function crowdedAtTheEnd() {
  const sb = document.querySelector('.g-seven'), panel = document.querySelector('[data-testid="result"]'), rect = (n) => n.getBoundingClientRect();
  if (!panel) return ['no result'];
  const f = rect(sb), r = rect(panel), wrong = [];
  if (r.left < f.left - 1 || r.top < f.top - 1 || r.right > f.right + 1 || r.bottom > f.bottom + 1) wrong.push(`the result sticks out: ${[r.left, r.top, r.right, r.bottom].map(Math.round)} of ${f.width} × ${f.height}`);
  if (panel.scrollHeight > panel.clientHeight + 1) wrong.push(`the result scrolls: ${panel.scrollHeight} in ${panel.clientHeight}`);
  for (const n of sb.querySelectorAll('.sb-slot:not(.is-empty), .sb-total, .sb-base')) { const a = rect(n); if (a.width && a.left < r.right - 1.5 && a.right > r.left + 1.5 && a.top < r.bottom - 1.5 && a.bottom > r.top + 1.5) wrong.push(`the result covers ${n.className}`); }
  return [...new Set(wrong)];
}

// ---------------------------------------------------------------- running them

const jobs = Object.entries(PARTS).filter(([name]) => !filters.length || filters.some((f) => name.includes(f))), problems = [];
if (!jobs.length) { console.error('No such part'); process.exit(1); }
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
console.log(problems.length ? `\n${problems.length} parts failed` : '\nSeven or Bust works for two, three and four');
process.exit(problems.length ? 1 : 0);
