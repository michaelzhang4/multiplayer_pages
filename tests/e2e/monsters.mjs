// Plays Monster Match through the real UI on both seats: node tests/e2e/monsters.mjs [part ...] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { decide } from '../../dev/monsters-balance.mjs';
import { startServer } from '../../dev/serve.mjs';
import { allCards, growCard, moveCard } from '../../js/games/monsters/about.js';
import { PAIRS, decode, encode, matching, swapped, swaps } from '../../js/games/monsters/board.js';
import { canFire, canGrow } from '../../js/games/monsters/logic.js';
import { ROSTER } from '../../js/games/monsters/roster.js';
import { STATUS } from '../../js/games/monsters/vet.js';

const PORT = Number(process.env.MONSTERS_PORT ?? 5114);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SPEED = 12; // the playback, see pace.js
const ROOT = '.g-monsters';

// ---------------------------------------------------------------- opening it

function watch(page, problems) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}
/** Runs in both pages: a fast playback, and a comparison of what it led to with the state it was playing. */
const prepare = (speed) => {
  window.__drift = [];
  const seen = (s) => ({ board: s.board, swaps: s.swaps, turn: s.turn, turns: s.turns, players: s.players.map(({ hurt, past, burn, team, ...p }) => ({ ...p, burn: p.burning ? burn : 0, team: team.map(({ used, ...m }) => m) })) });
  const wait = setInterval(() => {
    if (!window.__mp) return;
    clearInterval(wait);
    window.__mp.speed = speed;
    window.__mp.audit = (shown, next) => {
      if (next.phase === 'pick' || next.last.type === 'pick' || next.phase === 'over') return;
      const [a, b] = [seen(shown), seen(next)].map((x) => JSON.stringify(x));
      if (a !== b) window.__drift.push(`${JSON.stringify(next.last)}\n   shown ${a}\n   rules ${b}`);
    };
  }, 5);
};
const ready = (seat) => seat.waitForSelector(ROOT, { timeout: 20000 });

/** Both players in the harness, side by side. */
async function harness(t, { query = '', width = 1440, height = 900, speed = SPEED } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  const page = await context.newPage();
  watch(page, t.problems);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=monsters${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) { const frame = await (await page.waitForSelector(`#${id}`)).contentFrame(); await ready(frame); seats.push(frame); }
  return { page, seats, pageOf: () => page, frameOf: async (seat) => { const f = await (await page.waitForSelector(seat ? '#guest' : '#host')).contentFrame(); await ready(f); seats[seat] = f; } };
}
/** Both players on screens of their own. */
async function pair(t, { width, height, touch = false, query = '', reducedMotion = 'no-preference', speed = SPEED }) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  const code = Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join(''), seats = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Maximiliana-Bernadette']]) {
    const page = await context.newPage();
    watch(page, t.problems);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=monsters&role=${role}&cid=${cid}&name=${name}${query}#r=${code}`);
    seats.push(page);
  }
  for (const page of seats) await ready(page);
  return { seats, pageOf: (seat) => seats[seat] };
}
const snap = async (page, name) => { if (shots) { await page.bringToFront(); await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${name}.png` }); } };

// ---------------------------------------------------------------- watching and playing

const stateOf = (seat) => seat.evaluate(() => window.__mp?.state ?? null);
/** Waits until both have the same state after action number `atLeast`. */
async function both(g, atLeast = 0, timeout = 15000) {
  for (const end = Date.now() + timeout; ; await pause(15)) {
    const [a, b] = await Promise.all(g.seats.map((s) => stateOf(s).catch(() => null)));
    if (a && b && a.last.n >= atLeast && JSON.stringify(a) === JSON.stringify(b)) return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
  }
}
/** The playback is through, clicks count, and every gem lies still. On a busy PC the pictures lag behind the clock. */
const awake = (seat) => seat.waitForFunction(() => document.querySelector('.g-monsters[data-awake="true"]') && !document.querySelector('.g-monsters .mm-board').getAnimations({ subtree: true }).length, null, { timeout: 20000 });
const settled = (g) => Promise.all(g.seats.map(awake));
const click = (seat, id, more) => seat.click(`${ROOT} [data-testid="${id}"]`, { timeout: 8000, ...more });
const IN_VAIN = { force: true }; // on something that is not to be used right now
const text = (seat, id) => seat.locator(`${ROOT} [data-testid="${id}"]`).innerText();
async function middle(seat, cell) { const b = await seat.locator(`${ROOT} [data-cell="${cell}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b.width]; }

const gestures = {
  async drag(page, seat, a, b) {
    const [x, y, size] = await middle(seat, a), [tx, ty] = await middle(seat, b), k = size * 0.75 / Math.hypot(tx - x, ty - y);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + (tx - x) * k * 0.5, y + (ty - y) * k * 0.5); await page.mouse.move(x + (tx - x) * k, y + (ty - y) * k);
    await page.mouse.up();
  },
  async clicks(page, seat, a, b) { for (const i of [a, b]) { const [x, y] = await middle(seat, i); await page.mouse.click(x, y); } },
  /** Takes a and moves it by a part of a cell towards b, without letting go. Gives back a function to move on. */
  async pull(page, seat, a, b, part) {
    const [x, y] = await middle(seat, a), [tx, ty] = await middle(seat, b), to = (k) => page.mouse.move(x + (tx - x) * k, y + (ty - y) * k, { steps: 4 });
    await page.mouse.move(x, y); await page.mouse.down();
    await to(part);
    return to;
  },
  async swipe(page, seat, a, b) {
    const cdp = (page.cdp ??= await page.context().newCDPSession(page)), [x, y] = await middle(seat, a), [tx, ty] = await middle(seat, b);
    const at = (k) => [{ x: x + (tx - x) * k, y: y + (ty - y) * k }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (const k of [0.3, 0.6, 0.9]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  },
  async taps(page, seat, a, b) { for (const i of [a, b]) { const [x, y] = await middle(seat, i); await page.touchscreen.tap(x, y); } },
};

/** One action through the page of whoever's turn it is. */
async function play(g, s, action, gesture = 'drag') {
  const seat = g.seats[s.turn], page = g.pageOf(s.turn);
  await awake(seat);
  if (action.type === 'pick') await click(seat, `pick-${action.id}`);
  else if (action.type === 'swap') await gestures[gesture](page, seat, action.a, action.b);
  else if (action.type === 'fire') await click(seat, `move-${action.m}-${action.k}`);
  else if (action.type === 'evolve') await click(seat, `evolve-${action.m}`);
  else await click(seat, 'end-turn');
  const next = await both(g, s.last.n + 1).catch((err) => { throw new Error(`${err.message}\nafter ${gesture} ${JSON.stringify(action)}`); });
  assert.deepEqual([next.last.type, next.last.seat, next.last.n], [action.type, s.turn, s.last.n + 1], `the click did what it should: ${JSON.stringify(action)}`);
  return next;
}
const bot = (seed) => { let x = seed; const random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; const style = {}; return (s) => decide(s, (id) => (style[id] ??= random() < 0.5 ? 'quick' : 'big'), random); };
/** As many actions as wanted, without the mouse. */
async function skip(g, choose, enough) {
  let s = await both(g);
  while (!enough(s) && s.phase !== 'over') { await g.seats[s.turn].evaluate((a) => window.__mp.api.dispatch(a), choose(s)); s = await both(g, s.last.n + 1); }
  return s;
}

/** What is on screen is what the state says. */
async function compare(g, s) {
  await settled(g);
  for (const [me, seat] of g.seats.entries()) {
    const seen = await seat.evaluate(() => {
      const q = (id) => document.querySelector(`.g-monsters [data-testid="${id}"]`), lit = (side) => [0, 1].map((m) => [0, 1].map((k) => [...q(`${side}move-${m}-${k}`).querySelectorAll('.mm-marks > i')].filter((i) => !i.querySelector('.is-empty')).length));
      return { board: [...document.querySelectorAll('.g-monsters [data-cell]')].sort((a, b) => a.dataset.cell - b.dataset.cell).map((n) => (n.querySelector('.mm-ice') ? n.dataset.gem.toLowerCase() : n.dataset.gem)).join(''), hp: [q('hp-mine').textContent, q('hp-theirs').textContent].map(Number), shield: ['shield-mine', 'shield-theirs'].map((id) => (q(id).hidden ? 0 : Number(q(id).textContent))), forms: [...document.querySelectorAll('.g-monsters .mm-side.is-mine .mm-mon, .g-monsters .mm-side.is-theirs .mm-mon')].map((n) => `${n.dataset.monster} ${n.dataset.form}`), turn: q('turn').textContent, marks: lit(''), gems: document.querySelectorAll('.g-monsters .mm-gem').length,
        running: ['mine', 'theirs'].map((side) => [...document.querySelectorAll(`.mm-hud.is-${side} .mm-chip`)].map((n) => `${n.className.split('is-')[1]} ${n.querySelectorAll('.mm-dots i').length}`)), frozen: ['mine', 'theirs'].map((side) => document.querySelectorAll(`.mm-side.is-${side} .mm-frost:not([hidden]) .mm-dots i`).length) };
    });
    const mine = s.players[me], theirs = s.players[1 - me];
    assert.equal(seen.gems, 42, 'no gem is left over');
    assert.equal(seen.board, s.board);
    assert.deepEqual(seen.hp, [mine.hp, theirs.hp]);
    assert.deepEqual(seen.shield, [mine.shield, theirs.shield]);
    const left = { burning: (n) => n, haste: (n) => n, held: (n) => n, slow: () => 1 }; // a dot for every turn it still lasts
    assert.deepEqual(seen.running, [mine, theirs].map((p) => STATUS.filter((k) => p[k]).map((k) => `${k} ${left[k]?.(p[k]) ?? 0}`)));
    assert.deepEqual(seen.frozen, [2 * mine.held, 2 * theirs.held], 'on both monsters');
    assert.deepEqual(seen.forms, [...mine.team, ...theirs.team].map((m) => `${m.id} ${m.evolved ? 'evolved' : 'base'}`));
    if (s.phase === 'battle') assert.equal(seen.turn, s.turn === me ? 'Your turn' : `${s.turn === 0 ? 'Ana' : g.name ?? 'Ben'}'s turn`);
    if (s.phase === 'battle' && s.turn === me) for (const m of [0, 1]) for (const k of [0, 1]) assert.equal(await seat.locator(`${ROOT} [data-testid="move-${m}-${k}"]`).getAttribute('aria-disabled'), String(!canFire(s, m, k)));
  }
}
async function result(g, s) {
  for (const [me, seat] of g.seats.entries()) {
    const panel = seat.locator('[data-testid="result"]');
    await panel.waitFor({ timeout: 20000 });
    assert.equal(/^You win/.test(await panel.innerText()), s.winner === me);
  }
}

// ---------------------------------------------------------------- the parts

const parts = {
  /** Every kind of click there is, 150 ms apart, both sides reloading in the middle, and a second match. */
  async 'a whole match with the mouse'(t) {
    const g = await harness(t, { query: '&seed=16&lag=150&opts={"health":"short"}', speed: 40 }), choose = bot(5), count = {};
    let s = await both(g), reloads = 0;
    const first = s.offer;
    await snap(g.page, 'picking');
    while (s.phase !== 'over') {
      const a = choose(s), way = a.type === 'swap' && s.last.n % 2 ? 'clicks' : 'drag', by = s.turn;
      s = await play(g, s, a, way);
      const kind = a.type === 'swap' ? way : a.type === 'fire' ? `move ${a.k}` : a.type;
      count[kind] = (count[kind] ?? 0) + 1;
      if (s.phase === 'pick') for (const seat of g.seats) await seat.waitForSelector(`${ROOT} [data-testid="pick-${a.id}"][data-owner="${seat === g.seats[by] ? 'mine' : 'theirs'}"]`);
      if (s.phase === 'battle' && s.last.n % 9 === 0) await compare(g, s);
      if (s.phase === 'battle' && reloads < 2 && s.turns > 3 + reloads * 3) {
        await g.page.click(reloads ? '#rg' : '#rh');
        await pause(400);
        await g.frameOf(reloads++);
        s = await both(g, s.last.n);
        await compare(g, s);
        await snap(g.page, `reload-${reloads}`);
      }
    }
    t.note(`${s.turns} turns, ${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(', ')}`);
    for (const kind of ['pick', 'drag', 'clicks', 'move 0', 'move 1', 'evolve']) assert.ok(count[kind], `${kind} was used`);
    assert.equal(reloads, 2);
    await result(g, s);
    await snap(g.page, 'result');
    await g.seats[1].click('[data-testid="play-again"]');
    for (const seat of g.seats) await seat.waitForFunction(() => window.__mp.state?.phase === 'pick' && window.__mp.state.last.n === 0, null, { timeout: 10000 });
    s = await both(g);
    assert.notDeepEqual(s.offer, first, 'other monsters');
    assert.equal(s.first, 1, 'the other one picks first');
    for (let i = 0; i < 6; i++) s = await play(g, s, choose(s));
    await compare(g, s);
  },

  async 'two phones: swipes and taps'(t) {
    const g = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=8&lag=60&opts={"health":"short"}' }), choose = bot(11);
    g.name = 'Maximiliana-Bern'; // names end after 16 characters
    let s = await both(g), swapped = 0;
    while (s.phase === 'pick') s = await play(g, s, choose(s));
    while (swapped < 8 && s.phase !== 'over') { const a = choose(s); s = await play(g, s, a, swapped % 2 ? 'taps' : 'swipe'); swapped += a.type === 'swap'; }
    await compare(g, s);
    // A tap on one of theirs shows its card, and the next tap puts it away.
    await click(g.seats[0], 'enemy-1');
    await g.seats[0].waitForSelector('.mm-look .mm-card');
    await snap(g.seats[0], 'phone-card');
    await g.seats[0].touchscreen.tap(200, 700);
    await g.seats[0].waitForSelector('.mm-look', { state: 'hidden' });
    s = await skip(g, choose, () => false);
    await settled(g);
    await result(g, s);
    for (const [i, page] of g.seats.entries()) await snap(page, `phone-result-${i}`);
  },

  async 'the keyboard is enough'(t) {
    const g = await pair(t, { width: 1280, height: 720, query: '&seed=3' }), choose = bot(2);
    let s = await both(g);
    while (s.phase === 'pick') { await awake(g.seats[s.turn]); await g.seats[s.turn].focus(`[data-testid="pick-${choose(s).id}"]`).catch(() => {}); const { id } = choose(s); await g.seats[s.turn].focus(`[data-testid="pick-${id}"]`); await g.seats[s.turn].keyboard.press('Enter'); s = await both(g, s.last.n + 1); }
    const page = g.seats[s.turn], [a, b] = matching(decode(s.board))[0];
    await awake(page);
    await page.focus('[data-testid="board"]');
    await page.keyboard.press('ArrowUp');
    const at = () => page.evaluate(() => { const [, x, y] = document.querySelector('.mm-cursor').style.transform.match(/([-\d.]+)%, ([-\d.]+)%/); return x / 100 + (y / 100) * 7; });
    for (let i = await at(); i !== a; i = await at()) await page.keyboard.press(i % 7 < a % 7 ? 'ArrowRight' : i % 7 > a % 7 ? 'ArrowLeft' : i < a ? 'ArrowDown' : 'ArrowUp');
    await page.keyboard.press('Space');
    await page.keyboard.press(b - a === 1 ? 'ArrowRight' : 'ArrowDown');
    s = await both(g, s.last.n + 1);
    assert.deepEqual([s.last.type, s.last.steps[0].a, s.last.steps[0].b], ['swap', a, b]);
    await awake(page);
    await page.focus('[data-testid="end-turn"]');
    await page.keyboard.press('Enter');
    s = await both(g, s.last.n + 1);
    assert.equal(s.last.type, 'end');
  },

  /** Any two neighbours change places, match or not. Every swap counts, so only a clear move onto the neighbour is one. */
  async 'a swap that matches nothing'(t) {
    const g = await harness(t, { query: '&seed=5' }), choose = bot(3), { mouse } = g.page;
    let s = await skip(g, choose, (x) => x.phase === 'battle');
    await settled(g);
    const seat = g.seats[s.turn], cells = decode(s.board), good = new Set(matching(cells).map(String)), quiet = swaps(cells).filter((x) => !good.has(String(x)));
    const [a, b] = quiet[0], [c, d] = quiet.find(([c, d]) => ![a, b, a - 1, b + 1, a + 7, b + 7].some((i) => i === c || i === d)), same = async (why) => { await pause(200); assert.deepEqual(await both(g), s, why); };
    /** Where b is as seen from a, in percent of a cell. */
    const apart = (percent, why) => seat.waitForFunction(([a, b, percent]) => {
      const [x, y] = [a, b].map((i) => document.querySelector(`.g-monsters [data-cell="${i}"]`).getBoundingClientRect());
      return Math.abs((y.x - x.x + y.y - x.y) / x.width * 100 - percent) < 3;
    }, [a, b, percent], { timeout: 5000 }).catch(() => assert.fail(why));
    await gestures.pull(g.page, seat, a, b, 0.4);
    await apart(20, 'both follow the finger');
    await mouse.up();
    await same('not far enough');
    const to = await gestures.pull(g.page, seat, a, b, 0.7);
    await apart(-100, 'they click into place');
    assert.equal(await seat.locator('.mm-gem.is-armed').count(), 1);
    await to(0.2);
    await apart(60, 'and come out again');
    await mouse.up();
    await same('dragged back');
    await apart(100, 'back where they were');
    const twin = PAIRS.find(([x, y]) => cells[x] === cells[y]);
    if (twin) { await gestures.drag(g.page, seat, ...twin); await same('two of the same'); }
    // A clear move: it stays, costs one swap, and both see it.
    s = await play(g, s, { type: 'swap', a, b });
    assert.deepEqual([s.board, s.swaps, s.last.steps.map((e) => e.t)], [encode(swapped(cells, a, b)), 1, ['swap']]);
    await compare(g, s);
    // The same with two clicks. That was the last swap, so the turn passes.
    s = await play(g, s, { type: 'swap', a: c, b: d }, 'clicks');
    assert.equal(s.last.steps.filter((e) => e.t === 'clear').length, 0);
    await compare(g, s);
  },

  /** Two gems that are the same do not swap, a dark button shakes, and neither my partner's turn nor its first moments take a click. */
  async 'what does not count'(t) {
    const g = await harness(t, { query: '&seed=5', speed: 1 }), choose = bot(3);
    let s = await both(g);
    const other = g.seats[1 - s.turn];
    await awake(other);
    await click(other, `pick-${s.offer[2]}`, IN_VAIN);
    await pause(150);
    assert.equal((await both(g)).last.n, 0, 'it is not their pick');
    for (const seat of g.seats) await seat.evaluate(() => { window.__mp.speed = 12; });
    while (s.phase === 'pick') s = await play(g, s, choose(s));
    await settled(g);
    for (const seat of g.seats) await seat.evaluate(() => { window.__mp.speed = 1; });
    const me = g.seats[s.turn], them = g.seats[1 - s.turn], cells = decode(s.board), twins = PAIRS.find(([a, b]) => cells[a] === cells[b]);
    for (const way of ['drag', 'clicks']) { await gestures[way](g.page, me, ...twins); await pause(200); }
    await click(me, 'move-0-1', IN_VAIN); await click(me, 'evolve-0', IN_VAIN);
    await me.waitForSelector(`${ROOT} .mm-move.is-no`);
    for (const id of ['end-turn', 'board']) await click(them, id, IN_VAIN);
    await gestures.drag(g.page, them, ...swaps(decode(s.board))[0]);
    await pause(250);
    assert.deepEqual(await both(g), s, 'nothing happened');
    // The turn passes: a click that comes with it is lost, one a little later counts.
    await click(me, 'end-turn');
    await them.waitForFunction(() => document.querySelector('.g-monsters').dataset.turn === 'mine');
    await them.click('[data-testid="end-turn"]', { force: true });
    await pause(120);
    assert.equal((await both(g)).last.n, s.last.n + 1);
    await awake(them);
    await click(them, 'end-turn');
    assert.equal((await both(g, s.last.n + 2)).turn, s.turn);
  },

  /** Whose turn it is can be seen without reading, and stands on the frame of the board: large, always in the same place, and in nobody's way. */
  async 'whose turn it is'(t) {
    for (const [width, height, least] of [[1440, 900, 26], [390, 844, 19]]) {
      const g = await pair(t, { width, height, query: '&seed=5' }), choose = bot(3);
      g.name = 'Maximiliana-Bern';
      const look = (page) => page.evaluate(() => {
        const q = (id) => document.querySelector(`.g-monsters [data-testid="${id}"]`), box = (n) => n.getBoundingClientRect(), n = q('turn').offsetParent ? q('turn') : q('pick-title'), style = getComputedStyle(n), b = box(n), light = (side) => Number(getComputedStyle(document.querySelector(`.mm-lamp.is-${side}`)).opacity);
        return { text: n.textContent, size: parseFloat(style.fontSize), own: style.fontFamily === getComputedStyle(document.querySelector('.g-monsters .mm-card__name, .g-monsters .mm-mon__name')).fontFamily, at: [Math.round(b.left + b.width / 2), Math.round(b.top)], light: ['mine', 'theirs'].map(light),
          ready: document.querySelectorAll('.g-monsters button.mm-move.is-ready, .g-monsters .mm-mon__body.is-ready').length, end: getComputedStyle(q('end-turn')).opacity, over: n.dataset.testid === 'turn' ? b.bottom - box(q('board')).top : 0 };
      });
      let s = await both(g);
      const check = async (mine, theirs) => {
        await settled(g);
        await pause(500); // the light takes a moment
        const seen = await Promise.all(g.seats.map(look)), [m, th] = s.turn ? [seen[1], seen[0]] : seen, name = s.turn ? g.name : 'Ana';
        assert.deepEqual([m.text, th.text], [mine, theirs(name)]);
        for (const x of seen) assert.ok(x.size >= least && x.own && x.over <= 0, JSON.stringify(x));
        assert.deepEqual([m.light, th.light], [[1, 0], [0, 1]], 'the light is on the side of whoever plays');
        assert.equal(th.ready, 0, 'nothing of mine calls while they play');
        if (s.phase === 'battle') assert.deepEqual([m.end, Number(th.end) < 0.6], ['1', true]);
        return seen.map((x) => x.at);
      };
      await check('Your pick', (name) => `${name} picks`);
      s = await skip(g, choose, (x) => x.phase === 'battle' && x.turns > 6 && x.players.some((p, i) => i === x.turn && p.team.some((_, m) => canFire(x, m, 0))));
      const before = await check('Your turn', (name) => `${name}'s turn`);
      // Now slowly: the plate wakes up once and is through within 700 ms.
      const next = g.seats[1 - s.turn];
      await next.evaluate(() => { window.__mp.speed = 1; window.__woke = []; const n = document.querySelector('[data-testid="turn"]'), animate = n.animate; n.animate = function (f, o) { window.__woke.push([this.textContent, o.duration + (o.delay ?? 0), o.iterations ?? 1]); return animate.call(this, f, o); }; });
      s = await play(g, s, { type: 'end' });
      assert.deepEqual(await check('Your turn', (name) => `${name}'s turn`), before, 'always in the same place');
      const woke = await next.evaluate(() => window.__woke);
      assert.equal(woke.length, 1);
      assert.ok(woke[0][0] === 'Your turn' && woke[0][1] <= 700 && woke[0][2] === 1, String(woke[0]));
    }
  },

  /** The full text of every move, evolution and sign: the mouse, the keyboard and a long press bring it up, and it is never in the way. */
  async 'everything about moves and evolutions'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=2' }), card = (page) => page.locator('.g-monsters .mm-tip');
    let s = await both(g);
    /** Title and lines of some cards, as they have to be on the screen. `of`: the state, the seat that looks and the seat whose monster it is. */
    const wording = (...cards) => cards.flat().flatMap(({ title, lines }) => [title, ...lines]), of = (s, me, seat) => [s, { seat, mine: seat === me, name: seat ? 'Maximiliana-Bern' : 'Ana' }], mine = [null, { mine: true }];
    /** The card is open, says this, lies beside what it is about and inside the window. */
    const opened = async (page, selector, ...words) => {
      for (const end = Date.now() + 3000; ; await pause(30)) { // the one before may still be there for a moment
        const said = (await card(page).isVisible()) ? await card(page).innerText() : '', missing = words.find((w) => !(w.test ? w.test(said) : said.includes(w)));
        if (said && !missing) break;
        assert.ok(Date.now() < end, `${selector}: "${missing}" is missing in: "${said}"`);
      }
      const [a, b] = [await card(page).boundingBox(), await page.locator(selector).first().boundingBox()], { width, height } = page.viewportSize();
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height, `${selector}: inside the window`);
      assert.ok(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 0.5 || Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 0.5, `${selector}: not over what it explains`);
    };
    const gone = (page) => card(page).waitFor({ state: 'hidden', timeout: 3000 });
    const hover = async (page, selector, ...words) => { await page.locator(selector).first().hover(); await opened(page, selector, ...words); await page.mouse.move(720, 890); await gone(page); };
    const at = (id) => `${ROOT} [data-testid="${id}"]`;
    // While choosing: each line of a card, evolving included, and with the keyboard all three.
    await settled(g);
    const [first, second] = [g.seats[s.turn], g.seats[1 - s.turn]];
    for (const page of [first, second]) for (const id of ['voidling', s.offer[0]]) for (const [row, about] of [moveCard({ id }, 0, ...mine), moveCard({ id }, 1, ...mine), growCard({ id }, ...mine)].entries()) {
      await page.locator(`${at(`pick-${id}`)} .mm-row > span:last-child`).nth(row).hover();
      await opened(page, at(`pick-${id}`), ...wording(about));
    }
    for (const page of [first, second]) { await page.mouse.move(720, 890); await gone(page); }
    await first.focus(at(`pick-${s.offer[0]}`));
    await first.keyboard.press('Tab'); await first.keyboard.press('Shift+Tab');
    await opened(first, at(`pick-${s.offer[0]}`), ...wording(allCards({ id: s.offer[0] }, ...mine)));
    await first.keyboard.press('Escape');
    await gone(first);
    // In the battle, on both sides, whoever's turn it is, charged or not: right away, when nobody has evolved, and some turns later.
    s = await play(g, s, { type: 'pick', id: 'voidling' });
    while (s.phase === 'pick') s = await play(g, s, { type: 'pick', id: s.offer.find((id) => !s.players.some((p) => p.team.some((m) => m.id === id))) });
    for (const later of [false, true]) {
      if (later) s = await skip(g, bot(7), (x) => x.turns > 5);
      await settled(g);
      for (const [me, page] of g.seats.entries()) for (const [seat, own] of [[me, ''], [1 - me, 'enemy-']]) for (const m of [0, 1]) {
        const mon = s.players[seat].team[m];
        assert.ok(later || !mon.evolved);
        for (const k of later ? [0, 1] : []) await hover(page, at(`${own}move-${m}-${k}`), ...wording(moveCard(mon, k, ...of(s, me, seat))));
        await hover(page, at(own ? `enemy-${m}` : `evolve-${m}`), ...wording(growCard(mon, ...of(s, me, seat))));
      }
    }
    const [voids] = s.players.flatMap((p, seat) => p.team.flatMap((m, i) => (m.id === 'voidling' ? [[seat, i]] : [])));
    await hover(g.seats[voids[0]], at(`move-${voids[1]}-1`), 'charge the enemy\'s monsters hold', / now\./, 'all of that charge is gone');
    await hover(g.seats[1 - voids[0]], at(`enemy-move-${voids[1]}-1`), 'charge your monsters hold', / now\./, 'all of that charge is gone');
    await hover(g.seats[0], at('moon'), 'double damage');
    // A click on the button closes it, and a drag on the board does too.
    const page = g.seats[s.turn], [a, b] = matching(decode(s.board))[0];
    await page.locator(at('move-0-0')).focus();
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    await opened(page, at('move-0-0'));
    const to = await gestures.pull(page, page, a, b, 0.5);
    await gone(page);
    await to(0); await page.mouse.up();
    // A finger: held down it brings the card and nothing is chosen, used or evolved. A tap does that.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2' });
    const held = async (page, id, ...words) => {
      const cdp = (page.cdp ??= await page.context().newCDPSession(page)), box = await page.locator(at(id)).boundingBox(), finger = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
      await opened(page, at(id), ...words);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await pause(250);
      assert.deepEqual([(await both(phones)).last.n, await card(page).isVisible()], [s.last.n, true], `${id}: it only explained`);
      return () => page.touchscreen.tap(finger.x, finger.y);
    };
    s = await both(phones);
    await settled(phones);
    for (const page of phones.seats) await held(page, 'pick-voidling', ...wording(allCards({ id: 'voidling' }, ...mine)));
    s = await skip(phones, bot(7), (x) => x.phase === 'battle');
    await settled(phones);
    for (const [me, page] of phones.seats.entries()) for (const m of [0, 1]) {
      await held(page, `evolve-${m}`, ...wording(growCard(s.players[me].team[m], ...of(s, me, me))));
      await held(page, `enemy-${m}`, ...wording(allCards(s.players[1 - me].team[m], ...of(s, me, 1 - me))));
    }
    for (const [type, can] of [['evolve', (x) => [0, 1].flatMap((m) => (canGrow(x, m) === 'evolve' ? [[m, `evolve-${m}`, growCard]] : []))], ['fire', (x) => [0, 1].flatMap((m) => [0, 1].flatMap((k) => (canFire(x, m, k) ? [[m, `move-${m}-${k}`, (mon, ...rest) => moveCard(mon, k, ...rest)]] : [])))]]) {
      s = await skip(phones, bot(7), (x) => can(x).length > 0);
      await settled(phones);
      const me = s.turn, [[m, id, about]] = can(s), tap = await held(phones.seats[me], id, ...wording(about(s.players[me].team[m], ...of(s, me, me))));
      await tap();
      s = await both(phones, s.last.n + 1);
      assert.deepEqual([s.last.type, s.last.steps[0].m], [type, m]);
      await gone(phones.seats[me]);
    }
  },

  /** Gulp works once per turn. Used, it looks used on both screens until the turn is over, and a click only shakes it. */
  async 'a move that works once per turn'(t) {
    const g = await harness(t, { query: '&seed=2' }), at = (x) => x.players.flatMap((p, seat) => p.team.flatMap((mon, m) => (mon.id === 'voidling' ? [[seat, m]] : [])))[0];
    let s = await play(g, await both(g), { type: 'pick', id: 'voidling' });
    s = await skip(g, bot(7), (x) => x.phase === 'battle' && x.turn === at(x)[0] && x.swaps > 0 && canFire(x, at(x)[1], 0));
    await settled(g);
    const [seat, m] = at(s), screens = [[g.seats[seat], `move-${m}-0`], [g.seats[1 - seat], `enemy-move-${m}-0`]];
    const looks = async (used) => { await settled(g); for (const [page, id] of screens) assert.deepEqual([await page.locator(`${ROOT} [data-testid="${id}"].is-spent`).count(), /used this turn$/m.test(await text(page, id)), /once per turn$/m.test(await text(page, id))], used ? [1, true, false] : [0, false, true], id); };
    await looks(false);
    s = await play(g, s, { type: 'fire', m, k: 0 });
    await looks(true);
    await click(g.seats[seat], `move-${m}-0`, IN_VAIN);
    await pause(200);
    assert.deepEqual(await both(g), s, 'not twice');
    s = await play(g, s, { type: 'end' });
    await looks(false);
  },

  async 'a hidden tab shows what it missed'(t) {
    const g = await harness(t, { query: '&seed=9' }), choose = bot(4), [host, guest] = g.seats;
    let s = await skip(g, choose, (x) => x.phase === 'battle' && x.turn === 0);
    await settled(g);
    await guest.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__away }); window.__away = true; window.__drift = []; });
    const before = await text(guest, 'news'), board = s.board;
    s = await skip(g, choose, (x) => x.turn === 1);
    await awake(host);
    await pause(150);
    assert.equal(await guest.evaluate(() => [...document.querySelectorAll('.g-monsters [data-cell]')].sort((a, b) => a.dataset.cell - b.dataset.cell).map((n) => n.dataset.gem).join('')), board.toUpperCase(), 'nothing moved while nobody was looking');
    assert.equal(await text(guest, 'news'), before);
    await guest.evaluate(() => { window.__away = false; document.dispatchEvent(new Event('visibilitychange')); });
    await compare(g, s);
  },

  /** The panel with the past turns: complete, newest first, beside the board where there is room, and it stays open. */
  async 'the past turns'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=31&opts={"health":"long"}', speed: 60 }), choose = bot(9), [page] = g.seats;
    await skip(g, choose, (s) => s.phase === 'battle' && s.turns > 1);
    await settled(g);
    await click(page, 'history');
    let s = await skip(g, choose, (x) => x.turns > 16 && x.players.every((p) => p.team.some((m) => m.evolved)));
    const complete = async () => {
      await settled(g);
      const seen = await page.$$eval('.g-monsters .mm-turn-of', (all) => all.map((n) => ({ n: Number(n.dataset.turnN), mine: n.classList.contains('is-mine'), gems: [...n.querySelectorAll('[data-gem]')].map((x) => `${x.dataset.gem}${x.textContent}`).sort().join(' '), acts: n.querySelectorAll('.mm-act').length, hurt: [...n.querySelectorAll('.mm-sum.is-hurt')].map((x) => Number(x.textContent.replace('−', ''))) })));
      assert.deepEqual(seen, s.log.map((x) => ({ n: x.n, mine: x.seat === 0, gems: Object.entries(x.gems).map(([k, n]) => k + n).sort().join(' '), acts: x.acts.length, hurt: x.acts.filter((a) => a.dmg).map((a) => a.dmg) })).reverse());
    };
    await complete();
    for (const [width, height] of [[1440, 900], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const [board, panel] = await Promise.all(['board', 'history-panel'].map((id) => page.locator(`${ROOT} [data-testid="${id}"]`).boundingBox()));
      assert.ok(board.x + board.width <= panel.x, 'it does not cover the board');
      assert.deepEqual(await page.evaluate(layout), [], `with the past turns at ${width}×${height}`);
      await snap(page, `history-${width}`);
    }
    s = await play(g, s, s.turn === 0 ? choose(s) : { type: 'end' }); // still open, and it goes on
    await complete();
    await page.reload();
    await ready(page);
    await settled(g);
    await click(page, 'history');
    await complete();
    await page.setViewportSize({ width: 390, height: 844 });
    await snap(page, 'history-390');
    await click(page, 'history-close');
    assert.equal(await page.locator('[data-testid="history-panel"]').isVisible(), false);
    await click(page, 'history');
    await page.focus('[data-testid="history-close"]');
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [document.querySelector('[data-testid="history-panel"]').hidden, document.activeElement.dataset.testid]), [true, 'history']);
  },

  async 'less motion'(t) {
    const g = await pair(t, { width: 1280, height: 720, query: '&seed=12&opts={"health":"short"}', reducedMotion: 'reduce', speed: 30 }), choose = bot(6);
    g.name = 'Maximiliana-Bern'; // names end after 16 characters
    let s = await both(g), moving = 0;
    while (s.phase !== 'over') {
      s = await play(g, s, choose(s), 'clicks');
      moving += await g.seats[0].evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.g-monsters')).length);
      if (s.phase === 'battle' && s.last.n % 12 === 0) await compare(g, s);
    }
    assert.equal(moving, 0, 'nothing moves');
    assert.ok(await g.seats[0].evaluate(() => document.querySelector('.mm-fx').hidden), 'nothing flies');
    await settled(g);
    await result(g, s);
  },

  /** The same battle at every size: nothing overlaps, sticks out, is cut off or too small to hit, and the page never scrolls. */
  async 'every screen size'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=21&opts={"health":"long"}', speed: 60 }), choose = bot(8);
    const SIZES = [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [716, 851], [390, 844], [360, 640], [844, 390], [667, 375]];
    const measure = async (what) => {
      for (const [width, height] of SIZES) {
        for (const page of g.seats) await page.setViewportSize({ width, height });
        for (const [i, page] of g.seats.entries()) {
          const wrong = await page.evaluate(layout);
          assert.deepEqual(wrong, [], `${what} at ${width}×${height}, seat ${i}`);
        }
        await snap(g.seats[0], `${what}-${width}x${height}`);
      }
    };
    await skip(g, choose, (s) => s.last.n === 2);
    await settled(g);
    await measure('picking');
    // Until the battle has everything: evolved monsters, signs, shields.
    await skip(g, choose, (s) => s.phase === 'battle' && s.turns > 6 && s.players.some((p) => p.shield || p.burning || p.next || p.slow || p.haste || p.held) && s.players.every((p) => p.team.some((m) => m.evolved)));
    await settled(g);
    await measure('battle');
    const s = await skip(g, choose, () => false);
    await settled(g);
    await result(g, s);
    await measure('result');
  },
};

/** Runs in the page. */
function layout() {
  const wrong = [], root = document.querySelector('.g-monsters'), R = root.getBoundingClientRect(), all = (s) => [...root.querySelectorAll(s)].filter((n) => n.getClientRects().length), name = (n) => `${n.className} "${n.textContent.slice(0, 24)}"`;
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) wrong.push('the page scrolls');
  for (const n of all('.mm-move__name, .mm-mon__name')) if (n.scrollWidth > n.clientWidth + 1) wrong.push(`${name(n)} is cut off`);
  for (const n of all('.mm-card, .mm-card__name, .mm-row, .mm-mon__name, .mm-move, .mm-move__words, .mm-marks, .mm-evolve, .mm-hp, .mm-shield, .mm-board, .mm-end, .mm-pips, .mm-plate, .mm-news, .mm-night, .mm-slot, [data-testid="result"]')) {
    const r = n.getBoundingClientRect();
    if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1) wrong.push(`${name(n)} sticks out`);
    if (n.clientWidth && (n.scrollWidth > n.clientWidth + 5 || (/mm-(move|evolve|card)( |$)/.test(n.className) && n.scrollHeight > n.clientHeight + 6)) && !/plate|name|news/.test(n.className)) wrong.push(`${name(n)} is cut off`);
  }
  const boxes = all('.mm-move, .mm-hp, .mm-board, .mm-end, .mm-pips, .mm-evolve, .mm-hud__name, .mm-shield, .mm-card, .mm-plate, .mm-news, .mm-night, [data-testid="result"]').map((n) => [n, n.getBoundingClientRect()]);
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (a.contains(b) || b.contains(a)) return; const x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (x > 2 && y > 2) wrong.push(`${name(a)} lies on ${name(b)}`); }));
  for (const n of all('button')) { const r = n.getBoundingClientRect(); if (Math.min(r.width, r.height) < 34) wrong.push(`${name(n)} is only ${Math.round(r.width)}×${Math.round(r.height)}`); }
  for (const n of all('.mm-move__words, .mm-evolve__words, .mm-row span, .mm-hud__name, .mm-news, .mm-night')) { const size = parseFloat(getComputedStyle(n).fontSize); if (size < 10.5) wrong.push(`${name(n)} is written in ${size}px`); }
  const cell = root.querySelector('.mm-gem')?.getBoundingClientRect();
  if (cell?.width && cell.width < 36 && root.dataset.phase !== 'over') wrong.push(`gems are only ${cell.width}px`);
  return wrong;
}

// ---------------------------------------------------------------- run

let failed = 0;
const started = Date.now();
const chosen = Object.entries(parts).filter(([name]) => !filters.length || filters.some((f) => name.includes(f)));
if (!chosen.length) { console.error('No such part'); process.exit(2); }
/** Two at a time: they do not share anything but the server. */
await Promise.all([0, 1].map(async (lane) => {
  for (let i; (i = chosen.findIndex((c) => c)) >= 0;) {
    const [name, run] = chosen[i];
    chosen[i] = null;
    if (lane) await pause(300);
    const t = { problems: [], contexts: [], notes: [], note(x) { this.notes.push(x); } }, at = Date.now();
    try {
      await run(t);
      for (const c of t.contexts) for (const page of c.pages()) for (const f of page.frames()) t.problems.push(...await f.evaluate(() => window.__drift ?? []).catch(() => []));
      assert.deepEqual(t.problems, []);
      console.log(`PASS  ${name}  (${((Date.now() - at) / 1000).toFixed(1)} s${t.notes.length ? `; ${t.notes.join('; ')}` : ''})`);
    } catch (err) {
      failed++;
      console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 24).join('\n      ')}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
      if (shots) for (const [k, c] of t.contexts.entries()) for (const [j, p] of c.pages().entries()) await p.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}-${k}${j}.png` }).catch(() => {});
    }
    for (const c of t.contexts) await c.close();
  }
}));
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : `\nMonster Match works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
