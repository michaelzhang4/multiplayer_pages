// Plays Seven or Bust through the real screen: node tests/e2e/seven.mjs [part ...] [--shots=dir] [--headed] [--at-once=2] [--size=360x592,1280x672]
// Two, three and four play in the harness, through the real room. Tables that are stacked for a rule are on a page of their own: pages/seven.html.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { choose } from '../../dev/seven-bots.mjs';
import { TONE } from '../../js/games/seven/art.js';
import { BONUS, COPIES, FLIP_THREE, FREEZE, SECOND_CHANCE, SEVEN, TWICE, canStay, points } from '../../js/games/seven/logic.js';
import { SHOUT } from '../../js/games/seven/words.js';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`))?.split('=')[1];
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--')), shots = flag('shots') ?? null, AT_ONCE = Number(flag('at-once') ?? 2);
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(0), base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const GUARD_MS = 260; // a click right after a card was shown was meant for the moment before. So long the buttons wait, and say so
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

const FRAMES = ['host', 'guest', 'third', 'fourth'];
/** One to four players in the harness: one page, so none of them is a tab in the background that the browser slows down. Bots take the seats after them. */
async function open(t, { seats = 2, bots = 0, seed = 's1', lag = 0, goal = '100', width = seats > 2 ? 470 : 700, height = 640, ...how } = {}) {
  const page = await newPage(t, { width: seats * width, height, ...how });
  await page.goto(`${base}/dev/harness.html?game=seven&seats=${seats}&seed=${seed}&lag=${lag}&opts=${encodeURIComponent(JSON.stringify({ goal, ...(bots && { seats: seats + bots }) }))}`);
  await page.addStyleTag({ content: `nav { display: none !important; } body { overflow: hidden; } main { display: block !important; position: relative; padding: 0 !important; }
    iframe { position: absolute; top: 0; left: 0; width: ${width}px !important; height: ${height}px !important; border: 0 !important; border-radius: 0 !important; } ${FRAMES.map((name, i) => `#${name} { left: ${i * width}px; }`).join(' ')}` });
  const g = { page, lag, frames: [], names: ['Ana', 'Ben', 'Cem', 'Dia'], gone: new Set() };
  for (let seat = 0; seat < seats; seat++) await seated(g, seat);
  if (bots) g.names = await g.frames[0].evaluate(() => window.__mp.api.players.map((p) => p.name));
  return g;
}
/** Somebody closes their page, and later they open it again. */
const button = (g, seat, k) => g.page.evaluate((i) => document.querySelectorAll('#pages button')[i].click(), seat * 2 + k);
async function closes(g, seat) { g.gone.add(seat); await button(g, seat, 1); }
async function returns(g, seat) { await button(g, seat, 0); await seated(g, seat); g.gone.delete(seat); }
/** The page of this seat shows the game: at the start, and again after a reload. */
async function seated(g, seat) {
  for (const end = Date.now() + 40000; ; await pause(50)) {
    const frame = g.page.frame({ name: FRAMES[seat] });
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
const screensOf = (g) => g.shown ?? g.frames.flatMap((_, seat) => (g.gone.has(seat) ? [] : [seat]));

/** The state all of them have seen, once event number `n` has happened. */
async function now(g, n = 0, timeout = 15000) {
  if (g.bench) { await g.page.waitForFunction((n) => bench.state.last.n >= n, n, { timeout }); return g.page.evaluate(() => bench.state); }
  for (const end = Date.now() + timeout; ; await pause(15)) {
    const all = await Promise.all(screensOf(g).map((seat) => g.frames[seat].evaluate(() => window.__mp.state)));
    const open = all.map(({ seed, shuffles, pile, used, todo, ...rest }) => JSON.stringify(rest)); // the page that runs the game also has what nobody may know
    if (all[0].last.n >= n && new Set(open).size === 1) return JSON.parse(open[0]);
    if (Date.now() > end) assert.fail(`the seats never agreed on event ${n}: ${all.map((s) => s.last.n)}`);
  }
}

/** Runs in the page: everything one screen says. */
const read = (sb) => {
  const q = (name) => sb.querySelector(`[data-testid="${name}"]`), there = (n) => !!n && n.checkVisibility({ checkVisibilityCSS: true }) && n.getClientRects().length > 0;
  const seats = [...sb.querySelectorAll('.sb-seat')].map((n) => Number(n.dataset.testid.slice(5))).sort();
  return {
    hands: seats.map((s) => ({ cards: [...q(`seat-${s}`).querySelectorAll('.sb-slot')].map((n) => n.dataset.card).filter(Boolean).map(Number), extras: [...q(`seat-${s}`).querySelectorAll('.sb-extra')].map((n) => Number(n.dataset.card)),
      out: q(`seat-${s}`).dataset.out || null, equal: [...q(`seat-${s}`).querySelectorAll('.is-double')].map((n) => Number(n.dataset.card)), sum: q(`sum-${s}`).textContent, score: Number(q(`score-${s}`).textContent) })),
    left: Number(q('left').textContent), sign: there(q('sign')) ? q('sign').textContent : '', turn: sb.dataset.turn, open: sb.querySelector('.sb-top').dataset.look,
    can: ['more', 'stay', 'next', ...seats.map((s) => `give-${s}`)].filter((name) => q(name).getAttribute('aria-disabled') !== 'true').map((name) => (there(q(name)) ? name : `${name}, but it is not there`)), stay: there(q('stay')) ? q('stay').textContent : null,
    moving: sb.querySelectorAll('.sb-fx > *, .is-coming').length,
  };
};
/** The same, worked out from the state. */
function wanted(s, me, names) {
  const { phase, ask, turn, hands, score, left } = s, actor = phase === 'play' ? ask?.seat ?? turn : null, mine = actor === me;
  return {
    hands: hands.map((h, seat) => {
      const extras = [...h.extras, ...(h.chance ? [SECOND_CHANCE] : []), ...h.kept], bust = h.double !== null;
      if (ask?.seat === seat) extras.splice(ask.card === SECOND_CHANCE ? extras.lastIndexOf(SECOND_CHANCE) : extras.indexOf(ask.card), 1); // it lies on the pile, for all to see
      return { cards: bust ? [...h.cards, h.double] : h.cards, extras, out: h.out, equal: bust ? [h.double, h.double] : [], sum: bust ? 'Bust' : `${phase === 'play' ? '' : '+'}${points(h)}`, score: score[seat] };
    }),
    left: sumOf(left), sign: phase === 'over' ? '' : phase === 'pause' ? 'Round over' : !mine ? `${names[actor]}’s turn` : ask ? { [FREEZE]: 'Who has to stay?', [FLIP_THREE]: 'Who takes three cards?', [SECOND_CHANCE]: 'Who gets this one?' }[ask.card] : 'Your turn', turn: actor === null ? 'none' : mine ? 'me' : 'other', open: ask ? 'front' : 'none',
    can: phase === 'pause' ? ['next'] : phase === 'over' || !mine ? [] : ask ? hands.flatMap((_, seat) => (ask.to.includes(seat) ? [`give-${seat}`] : [])) : ['more', ...(canStay(s, me) ? ['stay'] : [])],
    stay: phase !== 'play' || (ask && mine) ? null : `Stay${hands[me].out === 'bust' || !canStay(s, me) ? '' : ` +${points(hands[me])}`}`,
    moving: 0,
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

/** The button is there and says that it can be pressed: from this moment on a press counts. */
const ready = async (g, seat, name) => { const button = id(g, seat, name); await button.and(rootOf(g, seat).locator('[aria-disabled="false"]')).waitFor({ timeout: 12000 }); return button; };
/** A person's click. */
const press = async (g, seat, name) => (await ready(g, seat, name)).click({ timeout: 8000 });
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
  const full = Array.from({ length: s.seats }, (_, seat) => ({ cards: [], extras: [], chance: false, kept: [], got: [], double: null, out: null, ...hands[seat] })), steps = more.steps ?? [];
  for (const h of full) { [...h.cards, ...h.extras, ...h.kept, ...h.got].forEach(take); if (h.chance) take(21); if (h.double !== null) take(h.double); }
  const pile = next.map(take).reverse(), used = more.empty ? all.splice(0) : [], left = Array(22).fill(0);
  delete more.empty;
  delete more.steps;
  for (const card of [...all, ...pile]) left[card]++;
  bench.set({ ...s, phase: 'play', turn: 0, ask: null, todo: [], won: null, winner: null, hands: full, pile: [...all, ...pile], used, left, ...more, last: { n: s.last.n + 1, type: 'card', seat: 0, at: Date.now() - 9000, steps } });
  return bench.state;
}, { hands, next, more, COPIES });
const box = (n) => n.boundingBox();
/** The bots play by themselves until a person has something to do: the state then, which stays as it is until somebody presses something. */
async function upToUs(g, n = 0) {
  for (const end = Date.now() + 90000; ; await pause(25)) {
    const s = await now(g, n);
    if (s.phase !== 'play' || (s.ask?.seat ?? s.turn) < g.frames.length) return s;
    if (Date.now() > end) assert.fail(`no bot moves after event ${s.last.n}: ${JSON.stringify(s.last)}`);
  }
}
/** Whoever of us has to do something does it. Then the bots go on, and the state is the one after them. */
async function andOn(g, s) {
  const seat = s.phase === 'pause' ? screensOf(g)[s.last.n % screensOf(g).length] : s.ask?.seat ?? s.turn, act = s.phase === 'pause' ? { type: 'next' } : choose(s, seat, 'gut');
  await press(g, seat, { card: 'more', stay: 'stay', next: 'next', give: `give-${act.to}` }[act.type]);
  return upToUs(g, s.last.n + 1);
}

// ---------------------------------------------------------------- the parts

const PARTS = {
  async 'two play a whole game with real clicks, and then another one'(t) {
    const g = await open(t, { seed: 'whole2', lag: 30 });
    let s = await shows(g, await now(g)), moves = 0;
    assert.equal(await rootOf(g, 0).locator('.sb-flag').count(), 0, 'with two there is no need for flags');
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
      return [...document.querySelectorAll('.g-seven .sb-slot:not(.is-empty), .g-seven .sb-total, .g-seven .sb-round')].filter((n) => hits(box(n))).map((n) => n.className);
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
    t.note(`${apart.length} cards: turned up ${mid(apart)} ms apart in the middle, ${top(apart)} at most. My own breath: ${breaths.map((b) => `${Math.round(b.ms)}${b.risk ? '' : ' (safe)'}`).join(', ')} ms. The next one can press ${mid(waits)} ms after the card begins to turn, ${top(waits)} at most`);
    assert.ok(apart.length >= 6);
    assert.ok(mid(apart) < 60, 'both see it at the same moment');
    for (const b of breaths) assert.ok(b.ms < (b.risk ? 900 : 480), `a breath of ${b.ms} ms`);
    assert.ok(mid(waits) < GUARD_MS + 190 && top(waits) < GUARD_MS + 320, 'the card can be read 120 ms after it begins to turn, and only the moment in which a click would be too soon goes by until the next one can press');
  },

  async 'one click is one card, however often one presses'(t) {
    const g = await open(t, { seed: 'twice', lag: 60 });
    let s = await shows(g, await now(g));
    while (s.ask || s.phase !== 'play') s = await shows(g, await move(g, s));
    const seat = s.turn;
    await (await ready(g, seat, 'more')).evaluate((n) => { for (let i = 0; i < 6; i++) n.click(); });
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
    await (await ready(b, 0, 'more')).evaluate((n) => new Promise((ok) => {
      n.click();
      new MutationObserver((_, watch) => { if (document.querySelector('.sb-top').dataset.look === 'front') { watch.disconnect(); setTimeout(() => { n.click(); ok(); }, 40); } }).observe(n.closest('.g-seven'), { subtree: true, attributes: true, attributeFilter: ['data-look'] });
    }));
    assert.equal(await rootOf(b, 0).locator('.sb-top').getAttribute('data-look'), 'front', 'the card stays there for a look, although it is my turn again');
    assert.equal(await id(b, 0, 'more').getAttribute('aria-disabled'), 'true', 'and the button says that it is too soon');
    await pause(500);
    assert.equal(await left(), 2, 'too soon');
    await press(b, 0, 'more');
    await shows(b, await now(b, s.last.n + 2));
    assert.equal(await left(), 3, 'and now it counts');
  },

  async 'Freeze, Flip Three and Second Chance: who gets them is one click, on the name or on the row of cards'(t) {
    const g = await bench(t, { seats: 3, w: 420, h: 700 }), tip = rootOf(g, 0).locator('.sb-tip');
    // Freeze, to somebody by name
    let s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [FREEZE]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.ask.card, s.ask.to], [FREEZE, [0, 1, 2]]);
    await snap(g, 'ask');
    for (const other of [1, 2]) assert.equal(await id(g, other, 'more').getAttribute('aria-disabled'), 'true', 'the others wait');
    await press(g, 0, 'give-1');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[1].out, s.turn], ['freeze', 2]);
    assert.equal(await id(g, 2, 'news').textContent(), 'Freeze: Ben stays with 19');
    // Flip Three, by a click on the cards of the other one. Three cards come, one after the other
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [FLIP_THREE, 2, 3, 4]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    await ready(g, 0, 'give-2');
    await rootOf(g, 0).locator('[data-testid="seat-2"] .sb-slot').first().click();
    assert.ok(await tip.isHidden(), 'the click was a move, and no text opens');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[2].cards, s.turn], [[12, 2, 3, 4], 1], 'three cards for Cleo, and it goes on after me');
    // Flip Three for myself, by a click on my own row, with a double at the second card: then the third does not come
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [FLIP_THREE, 2, 5, 4]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    await ready(g, 0, 'give-0');
    await rootOf(g, 0).locator('.is-me .sb-slot').nth(4).click();
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].cards, s.hands[0].out, s.hands[0].double], [[5, 11, 2], 'bust', 5]);
    await snap(g, 'bust');
    // Another Second Chance: only who has none can get it
    s = await table(g, [{ cards: [5, 11], chance: true }, { cards: [9, 10] }, { cards: [12] }], [SECOND_CHANCE]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.ask.card, s.ask.to], [SECOND_CHANCE, [1, 2]]);
    assert.ok(!(await id(g, 0, 'give-0').isVisible()));
    const { n } = s.last;
    await ready(g, 0, 'give-1');
    await rootOf(g, 0).locator('.is-me .sb-slot').first().click();
    await pause(300);
    assert.equal((await now(g)).last.n, n, 'I have one, so a click on my row gives it to nobody');
    await press(g, 0, 'give-2');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual(s.hands.map((h) => h.chance), [true, false, true]);
    // Nobody else is there: it is mine, without a question
    s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10], out: 'stay' }, { cards: [12], out: 'stay' }], [FREEZE]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.phase, s.won], ['pause', [16, 19, 12]]);
  },

  async 'a double, a Second Chance that saves, seven, and the last card of the pile'(t) {
    const g = await bench(t, { seats: 3, w: 420, h: 700 });
    let s = await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [11]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].out, s.turn], ['bust', 1]);
    for (const me of [0, 1, 2]) assert.equal(await id(g, me, 'news').textContent(), me ? 'Two 11s: Ada is bust' : 'Two 11s: you are bust');
    s = await table(g, [{ cards: [5, 11], chance: true, extras: [TWICE] }, { cards: [9, 10] }, { cards: [12] }], [11]);
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.hands[0].cards, s.hands[0].chance, s.hands[0].out, s.turn], [[5, 11], false, null, 1], 'both cards are gone, and it goes on');
    assert.equal(await id(g, 1, 'news').textContent(), 'Two 11s: the Second Chance saves Ada');
    s = await table(g, [{ cards: [5, 11, 1, 2, 3, 4], extras: [TWICE, 14] }, { cards: [9, 10] }, { cards: [12, 6], out: 'bust', double: 12 }], [0], { score: [10, 20, 30] });
    await shows(g, s);
    await press(g, 0, 'more');
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.phase, s.won, s.score], ['pause', [71, 19, 0], [81, 39, 30]], 'seven ends it for everybody');
    assert.equal(await id(g, 1, 'news').textContent(), 'Flip 7: 15 points more for Ada');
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

  async 'the large words: in whose row, how large, for how long, and nothing that counts is under them'(t) {
    const SCREENS = [[360, 592, 2], [1280, 672, 2], [667, 327, 3], [360, 592, 4]];
    const said = [];
    for (const [w, h, seats] of SCREENS) {
      const g = await bench(t, { seats, show: [0], w, h, width: w, height: h, lag: 0 });
      for (const seat of [0, seats - 1]) for (const [kind, { hand, next, gives }] of Object.entries(WORDS)) {
        const what = `${kind} for seat ${seat} of ${seats}, ${w} × ${h}`, hands = [{ cards: [12, 3, 8] }, { cards: [10, 7] }, { cards: [9, 6, 2] }, { cards: [1] }].slice(0, seats);
        hands[seat] = hand;
        let s = await shows(g, await table(g, hands, next, { turn: seat, first: seat }));
        await g.page.evaluate(watchWords);
        await g.page.evaluate(([seat, n]) => bench.act(seat, { type: 'card', n }), [seat, s.last.n]);
        s = await now(g, s.last.n + 1);
        if (gives) { await rootOf(g, 0).locator('.sb-top[data-look="front"]').waitFor(); await pause(350); await g.page.evaluate(([seat, n]) => bench.act(seat, { type: 'give', to: seat, n }), [seat, s.last.n]); s = await now(g, s.last.n + 1); }
        await g.page.waitForFunction(() => window.words.some((x) => x.at !== 'loud'), null, { timeout: 6000 });
        await g.page.waitForFunction(() => !document.querySelector('.sb-big'), null, { timeout: 6000 });
        const seen = await g.page.evaluate(() => window.words), loud = seen.filter((x) => x.at === 'loud'), low = seen.filter((x) => x.at !== 'loud'), last = low.at(-1);
        assert.deepEqual([...new Set(seen.map((x) => x.text))].sort(), kind === 'seven' ? [SHOUT.seven, `${SHOUT.seven}+${BONUS}`].sort() : [SHOUT[kind]], what);
        assert.deepEqual([...new Set(low.map((x) => x.at))], [seat], `${what}: it stands in their row and in no other`);
        assert.ok(kind === 'freeze' || seen.every((x) => x.color === last.color), what); // that one is white until it is stiff
        assert.equal(last.color, `rgb(${[1, 3, 5].map((i) => parseInt(TONE[kind].slice(i, i + 2), 16)).join(', ')})`, what);
        if (kind === 'bust' || kind === 'seven') {
          assert.ok(loud.length, `${what}: large at first`);
          const [wide, high] = [Math.max(...loud.map((x) => x.wide)), Math.max(...loud.map((x) => x.size))];
          assert.ok(wide > .8 * w || high > .36 * h, `${what}: ${Math.round(wide)} wide, letters of ${Math.round(high)}`);
          assert.ok(loud.every((x) => x.hits), `${what}: a click goes through it`);
        } else assert.equal(loud.length, 0, what);
        const over = [...new Set(seen.flatMap((x) => x.over))];
        assert.deepEqual(over, [], `${what}: something that counts is under it`);
        const ms = last.t - seen[0].t;
        assert.ok(ms > 700 && ms < 3200, `${what}: it stands for ${Math.round(ms)} ms`);
        said.push(ms);
        s = await shows(g, s);
        if (kind === 'seven') assert.equal(await id(g, 0, `sum-${seat}`).textContent(), `+${points(s.hands[seat])}`, `${what}: the ${BONUS} points are counted`);
      }
      await g.page.context().close();
    }
    t.note(`${said.length} words, for ${Math.round(Math.min(...said))} to ${Math.round(Math.max(...said))} ms`);
  },

  async 'nobody waits for a word: the next press counts at once, and puts it where it belongs'(t) {
    const g = await bench(t, { seats: 2, show: [0], w: 420, h: 700, lag: 0 }), loud = rootOf(g, 0).locator('.sb-loud .sb-big'), word = (seat) => id(g, 0, `word-${seat}`).innerText();
    // Ben is bust, and I take my card while the word is still large
    let s = await shows(g, await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }], [9, 7, 3], { turn: 1 }));
    await g.page.evaluate((n) => bench.act(1, { type: 'card', n }), s.last.n);
    await loud.waitFor();
    const at = await g.page.evaluate(() => performance.now()), more = await ready(g, 0, 'more');
    assert.ok(await loud.count(), 'my button counts before the large word is gone');
    await more.click();
    await g.page.waitForFunction(() => !document.querySelector('.sb-loud'), null, { polling: 'raf', timeout: 2000 });
    t.note(`${Math.round(await g.page.evaluate((at) => performance.now() - at, at))} ms from the word to my next card`);
    assert.match(await word(1), /Bust!/);
    s = await shows(g, await now(g, s.last.n + 2));
    assert.deepEqual(s.hands[0].cards, [5, 11, 7]);
    // Seven, and "Next round" while the points are still being counted: the new round has nothing left of it
    s = await shows(g, await table(g, [{ cards: [5, 11, 1, 2, 3, 4] }, { cards: [9, 10], out: 'stay' }], [8, 6, 12]));
    await press(g, 0, 'more');
    await press(g, 0, 'next');
    s = await shows(g, await now(g, s.last.n + 2));
    assert.deepEqual([s.round, await rootOf(g, 0).locator('.sb-big').count(), await rootOf(g, 0).locator('.is-saying').count()], [2, 0, 0]);
    assert.ok(!(await rootOf(g, 0).evaluate((sb) => sb.classList.contains('is-loud'))));
    // The page comes back from sleep in the middle of it: no word stays behind
    s = await shows(g, await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }], [11, 7, 3]));
    await press(g, 0, 'more');
    await loud.waitFor();
    await g.page.evaluate(() => bench.set({ ...bench.state, last: { ...bench.state.last, n: bench.state.last.n + 3 } }));
    await pause(80);
    assert.deepEqual([await rootOf(g, 0).locator('.sb-big').count(), await rootOf(g, 0).evaluate((sb) => sb.classList.contains('is-loud'))], [0, false]);
    await shows(g, await now(g));
  },

  async 'what is still in the pile, and every card in full, by mouse and by finger'(t) {
    const g = await bench(t, { seats: 2, show: [0], w: 420, h: 700, lag: 0 });
    const s = await table(g, [{ cards: [5, 11, 12], extras: [14, TWICE], chance: true }, { cards: [9, 10] }], [8, 8, 8]), tip = rootOf(g, 0).locator('.sb-tip'), hover = async (node) => { const b = await box(node); await g.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await pause(260); };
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
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-round')), /This round: 60\s+\(5 \+ 11 \+ 12\) × 2 \+ 4/);
    assert.match(await say(rootOf(g, 0).locator('.is-me .sb-extras')), /\+4[^]*×2[^]*Second Chance/);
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
      await ready(g, seat, name);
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
    let q = await table(b, [{ cards: [5] }, { cards: [9] }, { cards: [12] }], [FREEZE]);
    await shows(b, q);
    const focused = () => b.page.evaluate(() => document.activeElement?.dataset?.testid ?? null);
    await (await ready(b, 0, 'more')).focus();
    await b.page.keyboard.press('Enter');
    q = await shows(b, await now(b, q.last.n + 1));
    assert.equal(await focused(), 'give-0', 'the first name has it now');
    await ready(b, 0, 'give-0');
    await b.page.keyboard.press('ArrowRight'); await b.page.keyboard.press('ArrowRight');
    assert.equal(await focused(), 'give-2');
    await b.page.keyboard.press('Enter');
    q = await shows(b, await now(b, q.last.n + 1));
    assert.deepEqual([q.hands[2].out, await focused()], ['freeze', 'more']);
  },

  async 'a finger on a small phone'(t) {
    const g = await open(t, { seed: 'finger', width: 360, height: 640, touch: true });
    let s = await shows(g, await now(g));
    const tap = async (g, seat, name) => {
      const b = await box(await ready(g, seat, name));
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
    await ready(g, 1, 'more');
    await g.frames[1].evaluate(() => { const { transport } = window.__mp, off = transport.on('message', (m) => { if (m.t !== 'match') return; off(); setTimeout(() => document.querySelector('.g-seven [data-testid="more"]').click(), 60); }); });
    await g.frames[0].evaluate(() => location.reload());
    await pause(300);
    await seated(g, 0);
    s = await shows(g, await now(g, s.last.n + 1), [0, 1], 20000);
    // And exactly while a card is being turned
    while (s.phase !== 'play' || s.ask || s.hands[s.turn].cards.length < 2) s = await shows(g, await move(g, s, 'brave'));
    await press(g, s.turn, 'more');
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

  async 'three play a whole game in a real room, with a reload, and the third one starts the next'(t) {
    const g = await open(t, { seats: 3, seed: 'room3', lag: 40 });
    let s = await shows(g, await now(g)), moves = 0;
    const { first } = s;
    assert.equal(s.seats, 3);
    for (const f of g.frames) { // on a phone the bar of the page shows only the flags, so they are at the names as well
      const flags = await f.evaluate(() => [0, 1, 2].map((seat) => [`.g-seven [data-testid="seat-${seat}"] .sb-flag svg`, `[data-testid="player-${seat}"] svg`].map((sel) => document.querySelector(sel)?.innerHTML)));
      for (const [here, there] of flags) assert.ok(here && here === there, 'the same flag as in the bar');
      assert.equal(new Set(flags.map(([here]) => here)).size, 3, 'and everybody has another one');
    }
    if (shots) { await pause(400); await snap(g, 'room-3'); }
    while (s.phase !== 'over') {
      if (moves === 7 || moves === 16) { // one of the others loads the page again, and it is the same table
        const seat = moves === 7 ? 2 : 1;
        await g.frames[seat].evaluate(() => { window.__old = true; location.reload(); });
        await g.frames[seat].waitForFunction(() => !window.__old && window.__mp?.state, null, { timeout: 30000 });
        await seated(g, seat);
        const again = await shows(g, await now(g, s.last.n));
        assert.deepEqual([again.hands, again.score, again.left, again.turn, again.away], [s.hands, s.score, s.left, s.turn, [false, false, false]], 'the same table');
      }
      s = await shows(g, await move(g, s, moves % 6 === 4 ? 'brave' : 'gut'));
      moves++;
    }
    t.note(`${s.score.join(', ')} after ${s.round} rounds and ${moves} clicks`);
    await ends(g, s);
    await pause(900); await snap(g, 'room-3-over');
    await g.frames[2].locator('[data-testid="play-again"]').click();
    for (const f of g.frames) await f.waitForFunction(() => window.__mp.state.phase !== 'over' && window.__mp.state.last.n === 0, null, { timeout: 20000 });
    s = await shows(g, await now(g));
    assert.deepEqual([s.score, s.round, s.first], [[0, 0, 0], 1, (first + 1) % 3], 'from the beginning, and the next one starts');
    for (let i = 0; i < 4; i++) s = await shows(g, await move(g, s));
  },

  async 'four play on small phones: one closes their page, the others go on without them, and they come back'(t) {
    const g = await open(t, { seats: 4, seed: 'room4', lag: 40, goal: '200', width: 360, height: 640 });
    const inPlace = async (what) => { for (const seat of screensOf(g)) assert.deepEqual(await g.frames[seat].evaluate(crowded), [], `seat ${seat}, ${what}`); };
    let s = await shows(g, await now(g));
    if (shots) { await pause(400); await snap(g, 'room-4'); }
    await inPlace('at the start');
    while (s.phase !== 'play' || s.ask || s.turn !== 3 || s.hands[3].out || !s.hands[3].cards.length) s = await shows(g, await move(g, s)); // it is their turn, and they have something to lose
    const mine = s.hands[3], sum = points(mine), at = Date.now();
    await closes(g, 3);
    const [ana, ben] = g.frames;
    await ben.locator('[data-testid="go-on"]').waitFor({ timeout: 40000 });
    const waited = Date.now() - at;
    await snap(g, 'room-4-gone');
    await inPlace('while the message is there');
    assert.deepEqual(await Promise.all([0, 1, 2].map((seat) => rootOf(g, seat).evaluate(crowdedByABanner))), [[], [], []], 'the message covers nothing');
    await ben.locator('[data-testid="go-on"]').click();
    s = await shows(g, await now(g, s.last.n + 1));
    assert.deepEqual([s.away, s.hands[3].out, points(s.hands[3])], [[false, false, false, true], 'away', sum], 'they stay with what they have');
    await ana.locator('[data-testid="go-on"]').waitFor({ state: 'hidden', timeout: 8000 });
    let without = 0;
    for (const { round } = s; s.round === round || without < 12;) {
      assert.ok(s.phase === 'pause' || (s.ask?.seat ?? s.turn) !== 3, 'it is never the turn of somebody who is away');
      if (s.ask) assert.ok(!s.ask.to.includes(3), 'and nobody can give them anything');
      s = await shows(g, await move(g, s));
      without++;
    }
    assert.ok(s.score[3] >= sum, 'the points of that round are theirs');
    const before = s.last.n;
    await returns(g, 3);
    s = await shows(g, await now(g, before + 1, 20000));
    assert.deepEqual(s.away, [false, false, false, false]);
    for (let i = 0; i < 60 && !(s.phase === 'play' && !s.ask && s.turn === 3); i++) s = await shows(g, await move(g, s));
    assert.equal(s.turn, 3, 'dealt in again, and on turn');
    s = await shows(g, await move(g, s));
    assert.equal(s.last.seat, 3);
    t.note(`${without} clicks without them. The button came after ${(waited / 1000).toFixed(0)} s`);
  },

  async 'whoever runs the game closes their page: nothing is lost, and nobody gets to know the pile'(t) {
    const g = await open(t, { seats: 4, seed: 'room5', lag: 40, goal: '200' });
    let s = await shows(g, await now(g));
    for (let i = 0; i < 5; i++) s = await shows(g, await move(g, s));
    const runs = async () => (await Promise.all(screensOf(g).map((seat) => g.frames[seat].evaluate(() => window.__mp.session.isHost).then((yes) => (yes ? seat : null))))).filter((x) => x !== null);
    /** Only the page that runs the game knows the order of the pile. */
    const secret = async () => { for (const seat of screensOf(g)) assert.deepEqual(await g.frames[seat].evaluate(() => (window.__mp.session.isHost ? [] : ['seed', 'shuffles', 'pile', 'used', 'todo'].filter((k) => k in window.__mp.state))), [], `what seat ${seat} knows`); };
    const [who] = await runs();
    await secret();
    for (let i = 0; i < 40 && !(s.phase === 'play' && !s.ask && s.turn !== who); i++) s = await shows(g, await move(g, s));
    await closes(g, who);
    const at = Date.now();
    for (; ; await pause(50)) { const now = await runs(); if (now.length === 1) break; assert.ok(Date.now() - at < 30000, `somebody else runs the game: ${now}`); }
    const took = Date.now() - at;
    const again = await shows(g, await now(g, s.last.n));
    assert.deepEqual([again.hands, again.score, again.left, again.turn, again.round], [s.hands, s.score, s.left, s.turn, s.round], 'the same table');
    s = await shows(g, await move(g, again));
    assert.ok(s.last.n > again.last.n, 'and it goes on');
    await secret();
    await returns(g, who);
    s = await shows(g, await now(g, s.last.n));
    await secret();
    for (let i = 0; i < 6; i++) s = await shows(g, await move(g, s));
    t.note(`somebody else ran it after ${(took / 1000).toFixed(1)} s`);
  },

  async 'somebody at the table sends junk, and moves for the others'(t) {
    const g = await open(t, { seats: 4, seed: 'room6', lag: 20, goal: '200' });
    let s = await shows(g, await now(g));
    for (let i = 0; i < 40 && !(s.phase === 'play' && !s.ask && s.turn !== 2 && i > 3); i++) s = await shows(g, await move(g, s));
    await g.frames[2].evaluate((n) => {
      const EVIL = '"><img src=x onerror="window.pwned=1">', { api } = window.__mp;
      for (const type of ['card', 'stay', 'give', 'next', 'deal', 'leave', 'away', 'back', '__proto__', EVIL, null, 5]) for (const to of [undefined, 0, 1, 2, 3, -1, 9, EVIL, null, [0]]) for (const at of [n, n + 1, String(n), EVIL, undefined]) api.dispatch({ type, to, n: at, seat: 0 });
      for (const a of [EVIL, null, 5, [], {}, { type: { toString: 1 }, n }]) api.dispatch(a);
    }, s.last.n);
    await pause(1500);
    assert.deepEqual(await now(g), s, 'none of it counts');
    for (const f of g.frames) assert.deepEqual(await f.evaluate(() => [window.pwned ?? 0, document.images.length]), [0, 0]);
    for (let i = 0; i < 4; i++) s = await shows(g, await move(g, s));
  },

  async 'three on my own page, and one of them goes and comes back'(t) { await group(t, 3, 'three', 160); },
  async 'four on my own page, and one of them goes and comes back'(t) { await group(t, 4, 'four', 160); },

  async 'one person against three bots: a whole match on a phone, and another one'(t) {
    const g = await open(t, { seats: 1, bots: 3, seed: 'bots', width: 390, height: 844, touch: true });
    let s = await shows(g, await upToUs(g)), rested = false, clicks = 0;
    assert.equal(s.seats, 4);
    assert.deepEqual(await g.frames[0].evaluate(() => window.__mp.api.players.map((p) => p.bot)), [false, true, true, true]);
    assert.equal(new Set(g.names).size, 4, `everybody has a name of their own: ${g.names}`);
    const flags = await g.frames[0].evaluate(() => window.__mp.api.players.map(({ seat, flag }) => [flag === 'bot', ...[`.g-seven [data-testid="seat-${seat}"] .sb-flag svg`, `[data-testid="player-${seat}"] svg`].map((sel) => document.querySelector(sel)?.innerHTML)]));
    for (const [seat, [head, here, there]] of flags.entries()) { assert.equal(head, seat > 0, 'three heads of robots, and my flag'); assert.ok(here && here === there, 'the same as in the bar'); }
    const waits = [];
    while (s.phase !== 'over') {
      if (s.phase === 'pause' && !rested) { rested = true; await pause(3500); assert.deepEqual(await now(g), s, 'no bot ends the break'); }
      const at = Date.now(), before = s;
      s = await shows(g, await andOn(g, s));
      clicks++;
      if (before.phase === 'play' && s.phase === 'play' && s.round === before.round && s.last.n > before.last.n + 1 && !before.ask) waits.push(Date.now() - at);
    }
    const mean = Math.round(waits.reduce((a, b) => a + b, 0) / waits.length);
    t.note(`${s.score.join(', ')} after ${s.round} rounds and ${clicks} clicks of mine. From one of my turns to the next: ${mean} ms on average, ${Math.max(...waits)} at most`);
    assert.ok(mean < 7000, 'nobody waits for long');
    await ends(g, s);
    await pause(900); await snap(g, 'bots-over');
    await g.frames[0].locator('[data-testid="play-again"]').click();
    await g.frames[0].waitForFunction((names) => window.__mp.state.phase !== 'over' && window.__mp.state.last.n < 9 && window.__mp.api.players.map((p) => p.name).join() === names, g.names.join(), { timeout: 20000 });
    s = await shows(g, await upToUs(g));
    assert.deepEqual([s.score, s.round, s.first], [[0, 0, 0, 0], 1, 1], 'against the same ones, and now the next one starts');
    for (let i = 0; i < 3; i++) s = await shows(g, await andOn(g, s));
  },

  async 'two people and two bots: whoever runs the game closes their page, and the bots go on'(t) {
    const g = await open(t, { seats: 2, bots: 2, seed: 'bots2', lag: 40, goal: '200', width: 470 });
    let s = await shows(g, await upToUs(g));
    for (let i = 0; i < 5; i++) s = await shows(g, await andOn(g, s));
    const runs = () => Promise.all([0, 1].map((seat) => (g.gone.has(seat) ? false : g.frames[seat].evaluate(() => window.__mp.session.isHost)))), who = (await runs()).indexOf(true), other = 1 - who;
    while (!(s.phase === 'play' && (s.ask?.seat ?? s.turn) === other)) s = await shows(g, await andOn(g, s));
    await closes(g, who);
    for (const end = Date.now() + 30000; !(await runs())[other]; await pause(50)) assert.ok(Date.now() < end, 'the other page runs the game');
    // My move, and then it is up to a bot or to whoever has gone. The bots know what to do on this page as well
    const { n } = s.last, bots = () => g.frames[other].evaluate(() => { const { last, turn, ask, phase } = window.__mp.state; return { n: last.n, seat: last.seat, up: phase === 'play' ? ask?.seat ?? turn : null }; });
    const act = choose(s, other, 'gut');
    await press(g, other, { card: 'more', stay: 'stay', give: `give-${act.to}` }[act.type]);
    for (const end = Date.now() + 30000; ; await pause(50)) { const at = await bots(); if (at.n > n && (at.up === null || at.up < 2)) break; assert.ok(Date.now() < end, `the bots go on: ${JSON.stringify(at)}`); }
    await returns(g, who);
    s = await shows(g, await upToUs(g, n + 1));
    for (let i = 0; i < 5 && s.phase !== 'over'; i++) s = await shows(g, await andOn(g, s));
  },

  async 'a host that sends nonsense, and then the truth again'(t) {
    const g = await bench(t, { seats: 3, show: [0, 1], lag: 0 });
    const s = await shows(g, await table(g, [{ cards: [5, 11] }, { cards: [9, 10] }, { cards: [12] }], [7]));
    const n = await g.page.evaluate(() => {
      const EVIL = '"><img src=x onerror="window.pwned=1">', many = (v, k = 900) => Array(k).fill(v), step = { k: 'card', seat: 0, card: 5, as: 'new' };
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      window.lies = [(v) => leaves(v), () => null, () => EVIL, () => [], () => ({}), (v) => ({ ...v, hands: many(EVIL) }), (v) => ({ ...v, hands: v.hands.map(() => ({ cards: many(5), extras: many(18), kept: many(20), got: many(19), chance: EVIL, double: 5, out: EVIL })) }),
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
    const LONG = 'Bartholomew the Great 99,Wilhelmina von Hohenstein,Ω≈ç√∫˜µ≤≥÷åß∂ƒ©˙∆˚¬,WWWWWWWWWWWWWWWWWWWWWWWW', full = (cards, more) => ({ cards, extras: [14, 13], chance: true, ...more });
    const SIZES = [[360, 504], [667, 279], [768, 888], /* with a message above the game */ [360, 592], [360, 640], [390, 740], [430, 830], [667, 327], [844, 340], [600, 552], [784, 720], [768, 976], [900, 820], [1024, 700], [1280, 672], [1920, 1032], [2560, 1392], [2560, 1000]];
    const SCENES = {
      full: [[full([5, 11, 12, 9, 8, 10], { extras: [14, 18, 17] }), full([12, 3, 8, 7, 10, 9], { extras: [13] }), full([10, 7, 11, 2, 6, 12], { extras: [16, 15], out: 'freeze', chance: false }), { cards: [9, 12], out: 'bust', double: 12 }], {}],
      give: [[{ cards: [5, 11], kept: [FREEZE] }, { cards: [12] }, { cards: [10] }, { cards: [9] }], { turn: 0, ask: { seat: 0, card: FREEZE, to: [0, 1, 2, 3] } }],
      pause: [[{ cards: [5, 11, 12, 9, 8, 10, 4] }, { cards: [12, 3] }, { cards: [10], out: 'freeze' }, { cards: [], out: 'away' }], { phase: 'pause', turn: null }],
      over: [[{ cards: [5, 11, 12, 9, 8, 10, 4] }, { cards: [12, 3] }, { cards: [10], out: 'freeze' }, { cards: [], out: 'away' }], { phase: 'over', turn: null, winner: 1, score: [199, 204, 187, 140] }],
    };
    const bad = [], only = flag('size')?.split(',').map((size) => size.split('x').map(Number)); // any size, also one that is not in the list
    let looked = 0;
    for (const [w, h] of only ?? SIZES) for (const seats of [2, 3, 4]) {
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
        if (shots && (only || w === 360 || w === 1280)) await snap(g, `size-${w}x${h}-${seats}-${scene}`);
        looked++;
      }
      await g.page.context().close();
    }
    t.note(`${looked} screens`);
    assert.deepEqual(bad, []);
  },

  async 'names of up to twelve letters can be read to the end, on every phone, for two, three and four'(t) {
    const LISTS = ['Ana,Ben,Cem,Dia', 'Player 1,Player 2,Player 3,Player 4', 'Franzisk,Wilhelma,Hermione,Gwendoly', 'Bartholomews,Christabelle,Montgomeryan,MAXIMILIANUS'].map((list) => list.split(','));
    const SIZES = [[360, 592], [390, 796], [430, 884], [844, 342]]; // 360 × 640, 390 × 844, 430 × 932 and 844 × 390, without the bar of the page
    const HANDS = [{ cards: [5, 11] }, { cards: [9, 10, 3], extras: [14, 17] }, { cards: [12, 1], chance: true }, { cards: [8, 7], extras: [13, 16] }];
    const bad = [], only = flag('size')?.split(',').map((size) => size.split('x').map(Number));
    let looked = 0;
    for (const [w, h] of only ?? SIZES) for (const seats of [2, 3, 4]) {
      const g = await bench(t, { seats, show: [0], w, h, lag: 0, width: w, height: h }), hands = HANDS.slice(0, seats), all = hands.map((_, seat) => seat), last = seats - 1;
      const scenes = [
        ...all.map((seat) => [`the turn of ${seat}`, hands, { turn: seat, steps: [{ k: 'card', seat, card: 12, as: 'saved' }] }]), // the longest of the news
        ['a Freeze', [{ cards: [5, 11], kept: [FREEZE] }, ...hands.slice(1)], { ask: { seat: 0, card: FREEZE, to: all } }],
        ['the break', hands.map((hand, seat) => (seat === last ? { cards: [9], out: 'bust', double: 9 } : { ...hand, out: 'stay' })), { phase: 'pause', turn: null, won: all.map(() => 0), steps: [{ k: 'card', seat: last, card: 9, as: 'double' }, { k: 'end', won: all.map(() => 0), seven: null }] }],
      ];
      for (const names of LISTS) for (const [scene, there, more] of scenes) {
        await g.page.evaluate((names) => bench.players.forEach((p, seat) => { p.name = names[seat]; }), names);
        await table(g, there, [], more);
        await pause(90);
        const wrong = [...await g.page.evaluate(crowded), ...await g.page.evaluate(cutNames)], said = await id(g, 0, 'news').textContent(), sign = await id(g, 0, 'sign').textContent();
        if (scene === 'the break') { if (sign !== 'Round over' || said !== `Two 9s: ${names[last]} is bust`) wrong.push(`the break says "${sign}" and "${said}"`); } // that it is over is said once, and below it why
        bad.push(...wrong.map((what) => `${w} × ${h}, ${seats} players, ${names[1]}, ${scene}: ${what}`));
        if (shots) await snap(g, `names-${w}x${h}-${seats}-${names[1].length}-${scene.replaceAll(' ', '-')}`);
        looked++;
      }
      await g.page.context().close();
    }
    t.note(`${looked} screens`);
    assert.deepEqual(bad, []);
  },
};

/** Everybody is told who has won, and where they are themselves. */
async function ends(g, s) {
  const order = s.score.map((_, seat) => seat).sort((a, b) => s.score[b] - s.score[a]), second = order.find((seat) => seat !== s.winner);
  for (const seat of screensOf(g)) {
    const panel = g.frames[seat].locator('[data-testid="result"]'), at = 1 + s.score.filter((n, x) => x !== seat && n > s.score[seat]).length;
    await panel.locator('h2').waitFor({ timeout: 8000 });
    assert.equal(await panel.locator('h2').innerText(), s.winner === seat ? `You win with ${s.score[seat]}` : `${g.names[s.winner]} wins with ${s.score[s.winner]}`);
    const sub = await panel.locator('.result-sub').innerText();
    assert.equal(sub, s.winner === seat ? `${g.names[second]} is second with ${s.score[second]}.` : `You are ${at === s.seats ? 'last' : ['first', 'second', 'third'][at - 1]} with ${s.score[seat]}.`);
  }
}
/** Runs in the page: what the message about somebody who is gone covers, or pushes out of the window. */
function crowdedByABanner(sb) {
  const banner = document.querySelector('[data-testid="partner-away"]')?.getBoundingClientRect(), out = [];
  if (!banner?.width) return ['there is no banner'];
  for (const n of sb.querySelectorAll('.sb-acts button, .sb-slot, .sb-round, .sb-total, .sb-sign, .sb-pile')) {
    const b = n.getBoundingClientRect();
    if (!b.width) continue;
    if (Math.min(b.right, banner.right) - Math.max(b.left, banner.left) > 1 && Math.min(b.bottom, banner.bottom) - Math.max(b.top, banner.top) > 1) out.push(`it covers ${n.className}`);
    if (b.bottom > innerHeight + 1 || b.right > innerWidth + 1) out.push(`${n.className} is outside`);
  }
  return out;
}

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

/** How each large word comes about: the cards of whoever it happens to, and what comes next. */
const WORDS = {
  bust: { hand: { cards: [5, 11, 4, 0], extras: [14] }, next: [11] }, seven: { hand: { cards: [5, 11, 4, 0, 8, 10], extras: [14] }, next: [12] }, chance: { hand: { cards: [5, 11, 4], chance: true }, next: [11] },
  freeze: { hand: { cards: [5, 11, 4] }, next: [FREEZE], gives: true }, three: { hand: { cards: [5, 11] }, next: [FLIP_THREE, 0, 4, 12], gives: true },
};
/** Runs in the page: notes every word in every frame, and what lies under its letters. */
function watchWords() {
  const sb = document.querySelector('.g-seven'), rect = (n) => n.getBoundingClientRect(), run = (window.watching = (window.watching ?? 0) + 1), seat = (n) => Number(n.closest('.sb-seat').dataset.testid.slice(5));
  window.words = [];
  const look = () => {
    if (window.watching !== run) return;
    for (const big of sb.querySelectorAll('.sb-big')) {
      const loud = !!big.closest('.sb-loud'), size = parseFloat(getComputedStyle(big).fontSize) * (loud ? big.offsetWidth && rect(big.firstChild).width / big.firstChild.offsetWidth : 1), coming = loud && (big.closest('.sb-loud').getAnimations().length > 0 || [...big.querySelectorAll('i')].some((n) => n.getAnimations().some((a) => /slam|jump/.test(a.animationName) && a.playState === 'running'))); // it falls into its place, or is on the way to the row
      // A line is higher than its letters: a little above and below them is free
      const ink = [...big.querySelectorAll('i, em')].filter((n) => Number(getComputedStyle(n).opacity) > .2 && Number(getComputedStyle(n.closest('.sb-big__word') ?? n).opacity) > .2).map((n) => { const r = rect(n), deep = n.textContent === 'p' ? 0 : .22; return { l: r.left, r: r.right, t: r.top + .2 * r.height, b: r.bottom - deep * r.height }; });
      const under = [...sb.querySelectorAll('.sb-slot:not(.is-empty), .sb-total, .sb-name, .sb-btn')].filter((n) => n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }));
      const covered = (n) => { const r = rect(n), least = .18 * Math.min(r.height, size); return ink.some((k) => Math.min(k.r, r.right) - Math.max(k.l, r.left) > 2 && Math.min(k.b, r.bottom) - Math.max(k.t, r.top) > least); };
      const on = sb.querySelector('.sb-pile'), p = rect(on);
      window.words.push({ t: performance.now(), at: loud ? 'loud' : seat(big), text: big.textContent, color: getComputedStyle(big).color, size, wide: rect(big.firstChild).width, over: coming ? [] : under.filter(covered).map((n) => n.dataset.testid ?? `${n.className} of ${n.closest('.sb-seat')?.dataset.testid}`),
        hits: !loud || on.contains(document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2)) });
    }
    requestAnimationFrame(look);
  };
  look();
}

/** Runs in the page: what sticks out, lies on top of each other or is too small. */
function crowded() {
  const sb = document.querySelector('.g-seven'), frame = sb.getBoundingClientRect(), wrong = [], rect = (n) => n.getBoundingClientRect(), there = (n) => n && n.checkVisibility({ checkVisibilityCSS: true }) && rect(n).width > 0;
  const all = (sel) => [...sb.querySelectorAll(sel)].filter(there), name = (n) => n.dataset.testid ?? n.className, inside = (n, r) => { const a = rect(n); return a.left >= r.left - 1 && a.top >= r.top - 1 && a.right <= r.right + 1 && a.bottom <= r.bottom + 1; };
  for (const n of all('.sb-seat, .sb-pile, .sb-stack, .sb-count, .sb-sign, .sb-btn, .sb-news')) if (!inside(n, frame)) wrong.push(`${name(n)} sticks out: ${[rect(n).left, rect(n).top, rect(n).right, rect(n).bottom].map(Math.round)}`);
  for (const n of all('.sb-total, .sb-points, .sb-sum, .sb-how, .sb-btn--more, .sb-btn--stay, .sb-count')) if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth) wrong.push(`${name(n)} is cut: ${n.scrollWidth} in ${n.clientWidth}`);
  const hit = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return x > 1.5 && y > 1.5; };
  const apart = (parts, where) => parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { if (hit(rect(a), rect(b))) wrong.push(`${name(a)} lies on ${name(b)}${where}`); }));
  apart(all('.sb-seat, .sb-pile, .sb-sign, .sb-news, .sb-count, .sb-acts'), '');
  for (const seat of all('.sb-seat')) {
    const parts = [...seat.querySelectorAll('.sb-who, .sb-points, .sb-bar, .sb-cards, .sb-how, .sb-sum, .sb-extra')].filter(there), card = rect(seat.querySelector('.sb-slot')).width, least = seat.matches('.is-me') ? 34 : 23;
    apart(parts, ` (${name(seat)})`);
    for (const n of parts) if (!inside(n, rect(seat))) wrong.push(`${name(n)} leaves ${name(seat)}`);
    if (card < least) wrong.push(`the cards of ${name(seat)} are only ${card.toFixed(1)} wide`);
  }
  for (const n of all('*')) if (!n.closest('svg, .sb-slot') && [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && parseFloat(getComputedStyle(n).fontSize) < 11.9) wrong.push(`"${n.textContent.slice(0, 20)}" is only ${getComputedStyle(n).fontSize} high`);
  const you = sb.querySelector('.is-me .sb-name');
  if (you.scrollWidth > you.clientWidth + 1) wrong.push(`"You" is cut: ${you.scrollWidth} in ${you.clientWidth}`);
  for (const b of all('.sb-btn')) if (rect(b).height < 43 || rect(b).width < 60) wrong.push(`${name(b)} is only ${rect(b).width.toFixed(0)} × ${rect(b).height.toFixed(0)}`);
  return [...new Set(wrong)];
}
/** Runs in the page: what cannot be read to the end. A word stands on one line, and only a name on a button may be broken in the middle. */
function cutNames() {
  const sb = document.querySelector('.g-seven'), wrong = [], range = document.createRange(), texts = document.createTreeWalker(sb.querySelector('.sb-layout'), NodeFilter.SHOW_TEXT);
  for (let n; (n = texts.nextNode());) {
    const at = n.parentElement, on = at.closest('.sb-name, .sb-sign, .sb-news, .sb-count, .sb-btn');
    if (!on || !n.data.trim() || !on.checkVisibility({ checkVisibilityCSS: true }) || (on.matches('.sb-news') && sb.matches('.is-asked'))) continue; // then the question has its place
    const lines = (from, to) => { range.setStart(n, from); range.setEnd(n, to); return [...range.getClientRects()].filter((r) => r.width > .5); }, count = (rects) => new Set(rects.map((r) => Math.round(r.top))).size, all = lines(0, n.length);
    for (let box = at; box !== sb.parentElement; box = box.parentElement) {
      if (getComputedStyle(box).overflowX === 'visible' && !box.matches('.sb-btn, .sb-text')) continue;
      const b = box.getBoundingClientRect(), out = all.find((r) => r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 3 || r.bottom > b.bottom + 3);
      if (out) { wrong.push(`"${n.data}" is cut: ${Math.round(out.left)} to ${Math.round(out.right)} in ${Math.round(b.left)} to ${Math.round(b.right)} of ${box.dataset.testid ?? box.className}`); break; }
    }
    if (count(all) > (on.matches('.sb-name, .sb-count, .sb-btn:not(.sb-btn--name)') ? 1 : on.matches('.sb-news') ? 3 : 2)) wrong.push(`"${n.data}" has ${count(all)} lines`);
    if (!on.matches('.sb-btn')) for (const word of n.data.matchAll(/\S+/g)) if (count(lines(word.index, word.index + word[0].length)) > 1) wrong.push(`"${word[0]}" is broken on ${on.className}`);
  }
  const { width, height } = sb.getBoundingClientRect(), sign = sb.querySelector('.sb-sign'), size = parseFloat(getComputedStyle(sign.querySelector('.sb-fit > span') ?? sign).fontSize), least = height > width ? Math.max(21, Math.min(.064 * width, .044 * height)) : 21;
  if (sb.matches('[data-turn="me"]') && size < least - .1) wrong.push(`"${sign.textContent}" is only ${size} px high, and not ${least.toFixed(1)}`);
  return [...new Set(wrong)];
}
/** The same at the end: the panel is there, inside, and covers neither cards nor scores. */
function crowdedAtTheEnd() {
  const sb = document.querySelector('.g-seven'), panel = document.querySelector('[data-testid="result"]'), rect = (n) => n.getBoundingClientRect();
  if (!panel) return ['no result'];
  const f = rect(sb), r = rect(panel), wrong = [];
  if (r.left < f.left - 1 || r.top < f.top - 1 || r.right > f.right + 1 || r.bottom > f.bottom + 1) wrong.push(`the result sticks out: ${[r.left, r.top, r.right, r.bottom].map(Math.round)} of ${f.width} × ${f.height}`);
  if (panel.scrollHeight > panel.clientHeight + 1) wrong.push(`the result scrolls: ${panel.scrollHeight} in ${panel.clientHeight}`);
  for (const n of sb.querySelectorAll('.sb-slot:not(.is-empty), .sb-total, .sb-round, .sb-name')) { const a = rect(n); if (a.width && a.left < r.right - 1.5 && a.right > r.left + 1.5 && a.top < r.bottom - 1.5 && a.bottom > r.top + 1.5) wrong.push(`the result covers ${n.className}`); }
  return [...new Set(wrong)];
}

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
console.log(problems.length ? `\n${problems.length} parts failed` : '\nSeven or Bust works for two, three and four');
process.exit(problems.length ? 1 : 0);
