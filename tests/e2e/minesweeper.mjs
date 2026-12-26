// Minesweeper with one, two, three and four players in real browser frames.
//   node tests/e2e/minesweeper.mjs [--url=http://localhost:5104] [--lag=0,150] [--shots=<dir>] [--only=<part of a name>]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
let server = null, base = arg('url');
if (!base) { server = await startServer(0); base = `http://localhost:${server.address().port}`; }
const shots = arg('shots');
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];
let failed = 0;

const FRAMES = ['host', 'guest', 'third', 'fourth'], NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];

/** Two players lie side by side as in the harness. Three or four each get a window of 640 x 760. */
async function open({ lag = 0, seed = 'e2e', opts = { size: 'small' }, viewport = { width: 1500, height: 860 }, phone = false, seats = 2 } = {}) {
  const context = await browser.newContext({ viewport: seats > 2 ? { width: 640 * seats, height: 760 } : viewport, hasTouch: phone, isMobile: phone });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.stack));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404|favicon/.test(m.text())) problems.push(m.text()); });
  await page.goto(`${base}/dev/harness.html?game=minesweeper&lag=${lag}&seed=${seed}&opts=${encodeURIComponent(JSON.stringify(opts))}${phone ? '&phone=1' : ''}${seats > 2 ? `&seats=${seats}` : ''}`);
  if (seats > 2) await page.addStyleTag({ content: `nav { display: none !important; } main { display: flex !important; gap: 0 !important; padding: 0 !important; } iframe { flex: none; width: 640px !important; height: 760px !important; border: 0 !important; border-radius: 0 !important; }` });
  const g = { page, context, all: [], gone: new Set(), lag, close: () => context.close(), get host() { return g.all[0]; }, get guest() { return g.all[1]; } };
  for (let seat = 0; seat < seats; seat++) await seated(g, seat);
  return g;
}
/** The page of this seat shows the board: at the start, and again when somebody is back. */
async function seated(g, seat) {
  const frame = await (await g.page.waitForSelector(`#${FRAMES[seat]}`)).contentFrame();
  await frame.waitForSelector('[data-testid=board] [data-cell]', { timeout: 20000 });
  await frame.evaluate(() => { // a click from inside the page, for everything that depends on the moment
    window.__press = (i, right = false) => {
      const cell = document.querySelector(`[data-cell="${i}"]`), r = cell.getBoundingClientRect(), e = { bubbles: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: right ? 2 : 0 };
      cell.dispatchEvent(new PointerEvent('pointerdown', { ...e, buttons: right ? 2 : 1 }));
      cell.dispatchEvent(new PointerEvent('pointerup', { ...e, buttons: 0 }));
    };
  });
  g.all[seat] = player(g.page, frame);
  g.gone.delete(seat);
}
/** Somebody closes the page, and later they open the link again. */
const button = (g, n) => g.page.evaluate((i) => document.querySelectorAll('#pages button')[i].click(), n);
const closes = async (g, seat) => { g.gone.add(seat); await button(g, 2 * seat + 1); };
const returns = async (g, seat) => { await button(g, 2 * seat); await seated(g, seat); };

function player(page, frame) {
  const cell = (i) => frame.locator(`[data-cell="${i}"]`);
  return {
    frame, cell,
    state: () => frame.evaluate(() => window.__mp.state),
    open: (i) => cell(i).click({ timeout: 4000 }),
    flag: (i) => cell(i).click({ button: 'right', timeout: 4000 }),
    middle: (i) => cell(i).click({ button: 'middle', timeout: 4000 }),
    look: (i) => cell(i).evaluate((n) => ({ state: n.dataset.state, by: n.dataset.by ?? null, n: n.dataset.n ?? null, look: n.dataset.look, svg: n.querySelector('svg')?.outerHTML ?? null })),
    text: (id) => frame.locator(`[data-testid="${id}"]`).innerText(),
    until: (fn, value) => frame.waitForFunction(fn, value, { timeout: 8000 }),
    /** At once, or at a certain moment, whatever the mouse is doing. */
    press: (i, when = 0) => frame.evaluate(([i, when]) => new Promise((ok) => setTimeout(() => ok(window.__press(i)), Math.max(0, when - Date.now()))), [i, when]),
    pressRight: (i) => frame.evaluate((i) => window.__press(i, true), i),
    /** The ring where somebody else has acted: on which tile, and whether their flag is on it. Null if it has faded. */
    ring: (seat) => frame.evaluate((seat) => {
      const ring = [...document.querySelectorAll('.ms-mark')].find((m) => m.style.getPropertyValue('--c') === `var(--p${seat})`);
      if (!ring || Number(getComputedStyle(ring).opacity) < .5) return null;
      const badge = ring.querySelector('.ms-icon');
      return { tile: Number(ring.style.getPropertyValue('--y')) * window.__mp.state.w + Number(ring.style.getPropertyValue('--x')), flag: badge && getComputedStyle(badge).display !== 'none' ? badge.innerHTML : null };
    }, seat),
    ghosts: () => frame.evaluate(() => [...document.querySelectorAll('[data-testid^=ms-player-]')].flatMap((x, seat) => (x.dataset.alive === 'false' ? [seat] : []))),
    inBar: () => frame.locator('.tag[data-mark="ghost"]').count(),
    says: (text, timeout = 8000) => frame.waitForFunction((t) => document.querySelector('[data-testid=ms-status]').textContent === t, text, { timeout }),
    /** Centre of a cell in page coordinates. */
    async at(i) { const b = await cell(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; },
  };
}

const MINE = -1, HIDDEN = 0;
const minesOf = (s) => s.field.flatMap((n, i) => (n === MINE ? [i] : []));
const around = (s, i) => {
  const x = i % s.w, y = Math.floor(i / s.w), out = [];
  for (let ny = y - 1; ny <= y + 1; ny++) for (let nx = x - 1; nx <= x + 1; nx++) if ((nx !== x || ny !== y) && nx >= 0 && ny >= 0 && nx < s.w && ny < s.h) out.push(ny * s.w + nx);
  return out;
};
const hiddenSafe = (s) => s.cells.flatMap((c, i) => (c === HIDDEN && s.field[i] !== MINE ? [i] : []));
const agree = async (g) => { // all pages end on the same state
  for (let k = 0; k < 60; k++) {
    const [a, ...rest] = (await Promise.all(g.all.filter((_, seat) => !g.gone.has(seat)).map((who) => who.state()))).map((s) => JSON.stringify(s));
    if (rest.every((b) => a === b)) return JSON.parse(a);
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail('the pages never agreed');
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const hiddenMines = (s) => minesOf(s).filter((i) => s.cells[i] === HIDDEN);
const isOpen = (c) => c > 0 && (c - 1) % 6 >> 1 === 1;
const shot = async (g, name) => { if (shots) await g.page.screenshot({ path: `${shots}/${name}.png` }); };

async function clearBoard(who) {
  for (;;) {
    const s = await who.state();
    const next = hiddenSafe(s)[0];
    if (s.phase !== 'playing' || next === undefined) return;
    await who.open(next);
  }
}

const scenarios = {
  async 'both play: flags per player, chords, one dies, the other finishes, play again'(lag) {
    const g = await open({ lag });
    const { host, guest } = g;
    await shot(g, `ready-${lag}`);
    await host.open(40);
    let s = await agree(g);
    assert.equal(s.phase, 'playing');
    assert.ok(s.last.opened.length > 4);
    assert.equal(await guest.text('ms-time') !== '', true);

    const mines = minesOf(s);
    await guest.flag(mines[0]);
    await host.flag(mines[1]);
    s = await agree(g);
    for (const who of [host, guest]) {
      const a = await who.look(mines[0]), b = await who.look(mines[1]);
      assert.deepEqual([a.state, a.by, b.state, b.by], ['flag', '1', 'flag', '0']);
      assert.notEqual(a.svg, b.svg, 'each player has their own flag');
      assert.equal(await who.text('mines-left'), '8');
    }
    await guest.open(mines[1]); // a flagged tile cannot be opened
    assert.equal((await agree(g)).alive[1], true);

    // Both flag the same mine at the same moment: it stays flagged.
    await Promise.all([host.flag(mines[2]), guest.flag(mines[2])]);
    s = await agree(g);
    assert.ok([1, 2].includes(s.cells[mines[2]]));

    // Flag everything around a number and chord with it: guest by left click, host by middle click.
    for (const [who, how] of [[guest, 'open'], [host, 'middle']]) {
      s = await agree(g);
      const i = s.cells.findIndex((c, k) => c >= 3 && c < 5 && s.field[k] > 0 && around(s, k).some((j) => s.cells[j] === HIDDEN && s.field[j] !== MINE));
      if (i < 0) break;
      for (const j of around(s, i)) if (s.field[j] === MINE && s.cells[j] === HIDDEN) await guest.flag(j);
      await agree(g);
      const targets = around(s, i).filter((j) => s.field[j] !== MINE);
      await who[how](i);
      s = await agree(g);
      assert.ok(targets.every((j) => s.cells[j] >= 3), `chord by ${how}`);
      assert.deepEqual(s.alive, [true, true]);
    }

    // The host hits a mine and becomes a ghost.
    if (s.phase === 'playing') {
      const boom = minesOf(s).find((i) => s.cells[i] === HIDDEN) ?? mines[1];
      if (s.cells[boom] !== HIDDEN) await host.flag(boom);
      await host.open(boom);
      await guest.until((i) => document.querySelector(`[data-cell="${i}"]`).dataset.state === 'boom', boom);
      await g.page.waitForTimeout(350);
      await shot(g, `ghost-${lag}`);
      s = await agree(g);
      assert.deepEqual(s.alive, [false, true]);
      assert.match(await host.text('ms-status'), /ghost/i);
      assert.match(await guest.text('ms-status'), /last one alive/i);
      assert.equal(await guest.frame.locator('[data-testid=ms-player-0]').getAttribute('data-alive'), 'false');

      // A ghost's clicks do nothing to the board; dragging draws.
      const [x, y] = await host.at(hiddenSafe(s)[0] ?? 0);
      await g.page.mouse.click(x, y);
      await g.page.mouse.move(x, y); await g.page.mouse.down(); await g.page.mouse.move(x + 60, y + 40, { steps: 6 }); await g.page.mouse.up();
      assert.equal((await agree(g)).last.n, s.last.n);
      await guest.frame.waitForSelector('.mpo-ink path', { state: 'attached', timeout: 4000 });

      await clearBoard(guest);
      s = await agree(g);
      assert.equal(s.phase, 'won');
      await g.page.waitForTimeout(1500);
      await shot(g, `won-board-${lag}`);
      await host.frame.waitForSelector('[data-testid=result]');
      await guest.frame.waitForSelector('[data-testid=result]');
      assert.equal(await host.text('result-title'), 'Ben finished it alone');
      assert.equal(await guest.text('result-title'), 'You finished it alone');
      await shot(g, `won-${lag}`);
    }

    // Play again gives a fresh board with both alive.
    await guest.frame.click('[data-testid=play-again]');
    for (const who of [host, guest]) await who.until(() => window.__mp.state?.phase === 'ready' && document.querySelectorAll('[data-cell][data-state=hidden]').length === 81);
    assert.equal(await host.frame.locator('[data-testid=result]').count(), 0);
    await guest.open(0);
    assert.equal((await agree(g)).phase, 'playing');
    await g.close();
  },

  async 'both die: lost, mines shown, wrong flag crossed out'(lag) {
    const g = await open({ lag, seed: 'loss' });
    const { host, guest } = g;
    await guest.open(20);
    await g.page.waitForTimeout(600); // for 500 ms after the partner opened the board a click cannot kill (both may have clicked first)
    let s = await agree(g);
    const [a, b] = minesOf(s), wrong = hiddenSafe(s)[0];
    await guest.flag(wrong);
    await host.open(a);
    await guest.open(b);
    s = await agree(g);
    assert.equal(s.phase, 'lost');
    for (const who of [host, guest]) {
      await who.until((n) => document.querySelectorAll('[data-state=mine], [data-state=boom]').length === n, s.mines);
      assert.equal((await who.look(wrong)).look, 'wrong');
      assert.deepEqual([(await who.look(a)).by, (await who.look(b)).by], ['0', '1']);
    }
    await g.page.waitForTimeout(1700);
    await shot(g, `lost-board-${lag}`);
    await host.frame.waitForSelector('[data-testid=result]');
    assert.match(await host.text('result-title'), /both hit a mine/i);
    await host.frame.click('[data-testid=play-again]');
    await guest.until(() => window.__mp.state?.phase === 'ready');
    await g.close();
  },

  async 'cleared together'(lag) {
    const g = await open({ lag, seed: 'team' });
    await g.host.open(0);
    await agree(g);
    for (let turn = 0; ; turn++) {
      const s = await agree(g), next = hiddenSafe(s);
      if (!next.length) break;
      await [g.host, g.guest][turn % 2].open(next[0]);
    }
    for (const who of [g.host, g.guest]) {
      await who.frame.waitForSelector('[data-testid=result]');
      assert.equal(await who.text('result-title'), 'Cleared together');
      assert.equal(await who.frame.locator('[data-state=flag]').count(), 10);
    }
    await g.close();
  },

  async 'both make the first click at the same moment'(lag) {
    for (const seed of ['r1', 'r2', 'r3']) {
      const g = await open({ lag, seed, opts: { size: 'custom', w: 12, h: 12, mines: 60 } });
      await Promise.all([g.host.open(13), g.guest.open(130)]);
      await g.page.waitForTimeout(lag * 2 + 100);
      const s = await agree(g);
      assert.deepEqual(s.alive, [true, true]);
      assert.equal(s.phase, 'playing');
      await g.close();
    }
  },

  async 'mouse and keyboard details'(lag) {
    const g = await open({ lag, seed: 'keys' });
    const { host, page } = g;
    // Sliding off a tile cancels the click.
    const [x, y] = await host.at(40), [x2, y2] = await host.at(42);
    await page.mouse.move(x, y); await page.mouse.down();
    assert.equal(await host.frame.locator('.ms-cell.is-down').count(), 1);
    await page.mouse.move(x2, y2);
    assert.equal(await host.frame.locator('.ms-cell.is-down').count(), 0);
    await page.mouse.up();
    assert.equal((await host.state()).phase, 'ready');

    // With the pen on, clicks draw instead of opening; D toggles it.
    await page.mouse.move(x, y);
    await page.keyboard.press('d');
    assert.match(await host.text('ms-status'), /drawing/i);
    await page.mouse.down(); await page.mouse.up();
    assert.equal((await host.state()).phase, 'ready');
    await page.keyboard.press('d');
    assert.doesNotMatch(await host.text('ms-status'), /drawing/i);
    assert.equal(await host.frame.locator('[data-testid=overlay-pen]').getAttribute('aria-pressed'), 'false', 'the pen is off again');

    // Keyboard: the cursor starts in the middle.
    await host.frame.locator('[data-testid=board]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    let s = await agree(g);
    assert.equal(s.origin, 40);
    const mine = minesOf(s)[0];
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    for (let k = 0; k < 9; k++) await page.keyboard.press('ArrowLeft');
    for (let k = 0; k < mine % 9; k++) await page.keyboard.press('ArrowRight');
    for (let k = 0; k < Math.floor(mine / 9); k++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('f');
    s = await agree(g);
    assert.equal(s.cells[mine], 1, 'F flags the tile under the cursor');

    // Left and right together chord, and show the tiles they would open.
    const i = s.cells.findIndex((c, k) => c >= 3 && s.field[k] > 0 && around(s, k).some((j) => s.cells[j] === HIDDEN && s.field[j] !== MINE));
    for (const j of around(s, i)) if (s.field[j] === MINE && s.cells[j] === HIDDEN) await host.flag(j);
    const [cx, cy] = await host.at(i);
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'left' }); await page.mouse.down({ button: 'right' });
    assert.ok(await host.frame.locator('.ms-cell.is-down').count() > 0);
    await page.mouse.up({ button: 'right' }); await page.mouse.up({ button: 'left' });
    s = await agree(g);
    assert.ok(around(s, i).every((j) => s.field[j] === MINE || s.cells[j] >= 3));
    assert.deepEqual(s.alive, [true, true]);
    await g.close();
  },

  async 'a refresh on either side keeps the game'(lag) {
    const g = await open({ lag, seed: 'refresh' });
    await g.host.open(40);
    const s = await agree(g);
    await g.guest.flag(minesOf(s)[0]);
    const before = await agree(g);
    for (const seat of [1, 0]) {
      await g.page.waitForTimeout(400);
      await g.page.locator('#pages button').nth(2 * seat).click();
      await g.page.waitForTimeout(300);
      for (const k of [0, 1]) { await seated(g, k); await g.all[k].frame.waitForSelector('[data-cell][data-state=open]', { timeout: 15000 }); }
      assert.deepEqual(await agree(g), before);
    }
    await g.close();
  },

  async 'phone: tap, long press, flag mode, panning board'(lag) {
    const g = await open({ lag, seed: 'phone', opts: { size: 'medium' }, viewport: { width: 740, height: 720 }, phone: true });
    const { host, guest, page } = g;
    const width = (await host.cell(0).boundingBox()).width;
    assert.ok(width >= 34, `tiles are tappable (${width}px)`);
    const tap = async (who, i) => { await who.cell(i).scrollIntoViewIfNeeded(); await page.touchscreen.tap(...await who.at(i)); };
    const touch = await g.context.newCDPSession(page);
    const hold = async (who, i, ms) => {
      await who.cell(i).scrollIntoViewIfNeeded();
      const [x, y] = await who.at(i);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(ms);
      if (shots && ms > 300) await shot(g, `phone-hold-${lag}`);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await tap(host, 119);
    let s = await agree(g);
    assert.equal(s.phase, 'playing');
    await page.waitForTimeout(500);
    await shot(g, `phone-open-${lag}`);

    const near = minesOf(s).filter((i) => s.cells[i] === HIDDEN).sort((a, b) => Math.abs(a - 119) - Math.abs(b - 119));
    await hold(host, near[0], 480);
    s = await agree(g);
    assert.equal(s.cells[near[0]], 1, 'long press flags');
    await tap(host, near[0]);
    assert.equal((await agree(g)).last.n, s.last.n, 'tapping a flag does nothing');

    await guest.frame.locator('[data-testid=mode-flag]').tap();
    await tap(guest, near[1]);
    s = await agree(g);
    assert.equal(s.cells[near[1]], 2, 'a tap flags in flag mode');
    await guest.frame.locator('[data-testid=mode-open]').tap();
    await tap(guest, near[2]);
    s = await agree(g);
    assert.deepEqual(s.alive, [true, false]);
    await page.waitForTimeout(500);
    await shot(g, `phone-ghost-${lag}`);
    await tap(host, near[3]);
    s = await agree(g);
    assert.equal(s.phase, 'lost');
    await page.waitForTimeout(1500);
    await shot(g, `phone-lost-${lag}`);
    await g.close();
  },

  async 'a moment too late: the click meant the covered tile'(lag) {
    const g = await open({ lag, seed: 'late', opts: { size: 'medium' } }), { host, guest } = g;
    await guest.open(136);
    await pause(700);
    let s = await agree(g);
    // A covered tile with a number, and as many flags around it, but on the wrong tiles: whoever opens around it hits a mine.
    const spots = s.cells.flatMap((c, i) => (c === HIDDEN && s.field[i] > 0 ? [i] : [])).map((i) => ({ i, safe: around(s, i).filter((j) => s.cells[j] === HIDDEN && s.field[j] !== MINE) })).filter(({ i, safe }) => safe.length > s.field[i]);
    const [one, two] = [spots[0], spots.find((x) => !around(s, spots[0].i).some((j) => around(s, j).includes(x.i) || j === x.i))];
    for (const { i, safe } of [one, two]) for (const j of safe.slice(0, s.field[i])) await guest.flag(j);
    s = await agree(g);
    await pause(700);
    // The host clicks in the very moment in which the tile opens on their screen.
    const soon = host.frame.evaluate((i) => new Promise((ok) => {
      const cell = document.querySelector(`[data-cell="${i}"]`);
      new MutationObserver((_, eye) => { if (cell.dataset.state === 'open') { eye.disconnect(); setTimeout(() => ok(window.__press(i)), 120); } }).observe(cell, { attributes: true });
    }), one.i);
    await guest.press(one.i);
    await soon;
    s = await agree(g);
    assert.deepEqual([isOpen(s.cells[one.i]), s.alive], [true, [true, true]], 'it is open, and nothing around it');
    // A finger came down on the covered tile, and goes up after somebody else has opened it.
    const finger = (type) => host.frame.evaluate(([type, i]) => { const cell = document.querySelector(`[data-cell="${i}"]`), r = cell.getBoundingClientRect(); cell.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, [type, two.i]);
    await finger('pointerdown');
    await guest.press(two.i);
    await host.until((i) => document.querySelector(`[data-cell="${i}"]`).dataset.state === 'open', two.i);
    await finger('pointerup');
    s = await agree(g);
    assert.deepEqual(s.alive, [true, true]);
    // Half a second later everybody knows what they click on.
    await pause(600);
    await host.press(two.i);
    assert.deepEqual((await agree(g)).alive, [false, true]);
    await g.close();
  },

  async 'four on one board: whose flag, who was it, who is out and who is left'(lag) {
    const g = await open({ lag, seats: 4, seed: 'four', opts: { size: 'medium' } }), [ana, ben, cem, dia] = g.all;
    await dia.press(136);
    let s = await agree(g);
    assert.deepEqual([s.phase, s.last.seat], ['playing', 3]);
    await pause(200);
    const seen = await Promise.all(g.all.map((who) => who.ring(3)));
    assert.deepEqual(seen.map((r) => r?.tile ?? null), [136, 136, 136, null], 'a ring where Dia has clicked, not on her own page');
    await pause(400);
    const mines = hiddenMines(s);
    for (const [seat, who] of g.all.entries()) await who.pressRight(mines[seat]);
    s = await agree(g);
    await pause(200);
    const flags = [];
    for (const [page, who] of g.all.entries()) {
      const looks = await Promise.all([0, 1, 2, 3].map((seat) => who.look(mines[seat])));
      assert.deepEqual(looks.map((x) => [x.state, x.by]), [0, 1, 2, 3].map((seat) => ['flag', String(seat)]), `the page of ${NAMES[page]}`);
      assert.equal(new Set(looks.map((x) => x.svg)).size, 4, 'four different flags');
      flags.push(looks.map((x) => x.svg).join());
      assert.equal(await who.text('mines-left'), '36');
      assert.equal((await who.ring((page + 1) % 4))?.flag ?? null, null, 'the flag on the tile says it already');
      assert.ok(seen[page] === null || seen[page].flag === looks[3].svg, 'the ring has the flag of whoever it was');
    }
    assert.equal(new Set(flags).size, 1, 'the same flags on every page');
    await shot(g, `four-flags-${lag}`);

    // Ben and Cem flag the mines at a number, Dia opens what is left around it.
    const spot = s.cells.findIndex((c, i) => isOpen(c) && s.field[i] > 1 && around(s, i).some((j) => s.cells[j] === HIDDEN && s.field[j] !== MINE));
    for (const [k, j] of around(s, spot).filter((j) => s.field[j] === MINE && s.cells[j] === HIDDEN).entries()) await [ben, cem][k % 2].pressRight(j);
    s = await agree(g);
    await pause(500);
    await dia.press(spot);
    s = await agree(g);
    assert.ok(around(s, spot).every((j) => s.field[j] === MINE || isOpen(s.cells[j])));
    assert.deepEqual([s.last.type, s.alive], ['chord', [true, true, true, true]]);

    // Ben hits a mine. The others read who it was, and three seconds later the line is empty again.
    const boom = hiddenMines(s)[0];
    await ben.press(boom);
    await Promise.all([ana, cem, dia].map((who) => who.says('Ben hit a mine')));
    await ben.says('You\'re a ghost');
    await pause(250);
    await shot(g, `four-died-${lag}`);
    for (const who of g.all) {
      assert.deepEqual([await who.ghosts(), await who.inBar()], [[1], 1]);
      const { state, by } = await who.look(boom);
      assert.deepEqual([state, by, await who.cell(boom).locator('.ms-who svg').evaluate((x) => x.outerHTML)], ['boom', '1', (await who.look(mines[1])).svg]);
    }
    await Promise.all([ana, cem, dia].map((who) => who.says('')));
    await ben.press(hiddenSafe(s)[0]);
    assert.equal((await agree(g)).alive[1], false);
    assert.equal((await agree(g)).cells[hiddenSafe(s)[0]], HIDDEN, 'a ghost opens nothing');

    s = await agree(g);
    await cem.press(hiddenMines(s)[1]);
    await dia.press(hiddenMines(s)[2]);
    await ana.says('You\'re the last one alive.');
    for (const who of [ben, cem, dia]) await who.says('You\'re a ghost');
    await agree(g);
    assert.deepEqual([await ana.ghosts(), await dia.inBar(), await ana.frame.locator('.g-minesweeper.is-last').count(), await dia.frame.locator('.g-minesweeper.is-last').count()], [[1, 2, 3], 3, 1, 0]);
    await shot(g, `four-last-${lag}`);

    for (;;) { s = await ana.state(); const next = hiddenSafe(s)[0]; if (s.phase !== 'playing' || next === undefined) break; await ana.press(next); }
    s = await agree(g);
    assert.equal(s.phase, 'won');
    for (const who of g.all) await who.frame.waitForSelector('[data-testid=result]');
    assert.deepEqual(await Promise.all(g.all.map((who) => who.text('result-title'))), ['You finished it alone', 'Ana finished it alone', 'Ana finished it alone', 'Ana finished it alone']);
    assert.match(await ana.frame.locator('[data-testid=result]').innerText(), /Ben, Cem and Dia hit a mine\. Time \d+:\d\d\./);
    assert.match(await cem.frame.locator('[data-testid=result]').innerText(), /You, Ben and Dia hit a mine\./);
    await shot(g, `four-won-${lag}`);
    await cem.frame.click('[data-testid=play-again]');
    for (const who of g.all) await who.until(() => window.__mp.state?.phase === 'ready' && document.querySelectorAll('[data-cell][data-state=hidden]').length === 256);
    assert.deepEqual([(await agree(g)).alive, await ben.inBar(), await ben.text('ms-status')], [[true, true, true, true], 0, '']);
    await g.close();
  },

  async 'three and four make the first click at the same moment'(lag) {
    for (const [seats, seed] of [[3, 'q1'], [4, 'q2'], [4, 'q3']]) {
      const g = await open({ lag, seats, seed, opts: { size: 'custom', w: 12, h: 12, mines: 80 } }), tiles = [13, 130, 22, 121], when = Date.now() + 600;
      await pause(150);
      await Promise.all(g.all.map((who, k) => who.press(tiles[k], when + ((k * 7) % 4) * 40)));
      await pause(lag * 2 + 250);
      const s = await agree(g);
      assert.deepEqual([s.phase, s.alive], ['playing', Array(seats).fill(true)]);
      assert.ok(tiles.slice(0, seats).includes(s.origin));
      for (const i of tiles.slice(0, seats)) assert.equal(isOpen(s.cells[i]), s.field[i] !== MINE);
      await g.close();
    }
  },

  async 'once: somebody goes, the others play on, and only a button ends it for the last one alive'() {
    const g = await open({ lag: 40, seats: 3, seed: 'gone', opts: { size: 'medium' } }), [ana, ben] = g.all;
    await ana.press(136); await pause(700);
    let s = await agree(g);
    const plays = async (who) => { s = await agree(g); await who.press(hiddenSafe(s).find((i) => around(s, i).some((j) => isOpen(s.cells[j])))); const next = await agree(g); assert.ok(next.last.n > s.last.n); s = next; };
    const note = (who, there) => who.frame.waitForFunction((there) => (document.querySelector('.banner')?.checkVisibility() ?? false) === there, there, { timeout: 20000 });
    await plays(g.all[2]);
    // The page that runs the room goes, and the board moves up and down with the note about it. A click in that moment does nothing.
    const target = async (who) => { const s = await who.state(); return hiddenSafe(s).find((i) => around(s, i).some((j) => isOpen(s.cells[j]))); };
    const i = await target(ben), jumped = ben.frame.evaluate((i) => new Promise((ok) => {
      const board = document.querySelector('[data-testid=board]'), top = board.getBoundingClientRect().top, { n } = window.__mp.state.last;
      const press = () => { window.__press(i); return window.__mp.state.last.n - n; };
      const look = () => {
        if (Math.abs(board.getBoundingClientRect().top - top) < 2) return requestAnimationFrame(look);
        return setTimeout(() => { const soon = press(); setTimeout(() => ok([soon, press()]), 450); }, 60);
      };
      look();
    }), i);
    await closes(g, 0);
    assert.deepEqual(await jumped, [0, 1], 'nothing in the moment in which it moves, and half a second later it opens');
    await note(ben, true);
    await shot(g, 'three-gone');
    for (const seat of [1, 2, 1]) await plays(g.all[seat]);
    await returns(g, 0);
    await note(ben, false);
    assert.deepEqual((await agree(g)).alive, [true, true, true]);
    await plays(g.all[0]);

    // Ana and Ben hit a mine, then the last one alive loses the connection: they wait.
    for (const seat of [0, 1]) { s = await agree(g); await g.all[seat].press(hiddenMines(s)[seat]); }
    s = await agree(g);
    assert.deepEqual([s.phase, s.alive], ['playing', [false, false, true]]);
    await g.all[2].says('You\'re the last one alive.');
    await closes(g, 2);
    for (const seat of [0, 1]) await g.all[seat].says('You\'re a ghost, waiting for Cem', 15000);
    await shot(g, 'three-waiting');
    await pause(4000);
    assert.equal((await agree(g)).phase, 'playing', 'a lost connection ends nothing');
    await returns(g, 2);
    for (const seat of [0, 1]) await g.all[seat].says('You\'re a ghost', 15000);
    await plays(g.all[2]);
    await closes(g, 2);
    const goOn = g.all[1].frame.locator('[data-testid=go-on]');
    await goOn.waitFor({ timeout: 40000 });
    assert.equal(await goOn.textContent(), 'End the game', 'the button says what it does');
    await shot(g, 'three-end');
    await goOn.click();
    for (const seat of [0, 1]) await g.all[seat].until(() => window.__mp.state.phase !== 'playing');
    s = await agree(g);
    assert.deepEqual([s.phase, s.last.type, s.last.seat], ['lost', 'away', 2]);
    for (const seat of [0, 1]) { await g.all[seat].frame.waitForSelector('[data-testid=result]'); assert.equal(await g.all[seat].text('result-title'), 'Nobody is left'); }
    assert.match(await g.all[0].frame.locator('[data-testid=result]').innerText(), /You and Ben hit a mine, and Cem is not here any more\. \d+ safe tiles were left\./);
    await shot(g, 'three-nobody');
    await g.close();
  },

  async 'once: whoever presses Leave has decided: the others play on at once, and it ends if nobody else is alive'() {
    const g = await open({ lag: 40, seats: 4, seed: 'left', opts: { size: 'medium' } }), [ana, ben, cem] = g.all;
    await ana.press(136); await pause(700);
    let s = await agree(g);
    const leaves = async (seat) => { const { frame } = g.all[seat]; g.gone.add(seat); await frame.click('[data-testid=menu]'); await frame.click('[data-testid=leave-room]'); await frame.click('[data-testid=confirm-leave]'); };
    await leaves(3);
    for (const who of [ana, ben, cem]) await who.until(() => window.__mp.state.away[3]);
    s = await agree(g);
    assert.deepEqual([s.phase, s.alive, s.away], ['playing', [true, true, true, true], [false, false, false, true]]);
    for (const seat of [0, 1]) { await g.all[seat].press(hiddenMines(s)[seat]); s = await agree(g); }
    await cem.says('You\'re the last one alive.');
    await cem.press(hiddenSafe(s)[0]);
    s = await agree(g);
    assert.deepEqual([s.phase, s.alive], ['playing', [false, false, true, true]]);
    await leaves(2);
    for (const who of [ana, ben]) { await who.frame.waitForSelector('[data-testid=result]', { timeout: 6000 }); assert.equal(await who.text('result-title'), 'Nobody is left'); }
    assert.match(await ana.frame.locator('[data-testid=result]').innerText(), /You and Ben hit a mine, and Cem and Dia are not here any more\./);
    await g.close();
  },

  /** On the page without a network: for what happens there it makes no difference who runs the room. */
  async 'once: one person alone plays the original, and nothing there is meant for others'() {
    for (const [w, h, phone] of [[1280, 672, false], [390, 780, true]]) {
      const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone }), page = await context.newPage();
      page.on('pageerror', (e) => problems.push(e.stack));
      const cell = (i) => page.locator(`[data-cell="${i}"]`), state = () => page.evaluate(() => bench.state), text = (id) => page.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).textContent, id);
      const opens = (i) => (phone ? cell(i).tap() : cell(i).click()), mode = (name) => page.locator(`[data-testid=mode-${name}]`).tap();
      const flags = async (i) => { if (!phone) return cell(i).click({ button: 'right' }); await mode('flag'); await cell(i).tap(); await mode('open'); };
      const forOthers = () => page.evaluate(() => [...document.querySelectorAll('[class*=mpo-], .ms-draw-tools, .ms-lives, .ms-mark, .ms-soul, .is-last, .is-ghost')].map((x) => x.getAttribute('class')));
      const begin = async (seed) => {
        await page.goto(`${base}/tests/e2e/pages/minesweeper.html?seats=1&w=${w}&h=${h}&seed=${seed}&opts=${encodeURIComponent(JSON.stringify({ size: 'small' }))}`);
        await page.waitForFunction(() => window.bench);
        await opens(40);
        const s = await state();
        assert.deepEqual([s.phase, s.alive, s.last.opened.length > 3], ['playing', [true], true]);
        return s;
      };
      const ends = async (title, rest) => {
        await page.waitForSelector('[data-testid=result]');
        assert.deepEqual([await text('result-title'), rest.test(await page.locator('.result-sub').innerText())], [title, true]);
        assert.deepEqual([await forOthers(), await page.evaluate(() => [bench.marks.length, bench.sounds.filter((s) => s.name === 'ghost').length])], [[], [0, 0]]);
        if (shots) await page.screenshot({ path: `${shots}/alone-${w}-${title.replaceAll(' ', '-').toLowerCase()}.png` });
      };

      const mines = minesOf(await begin('alone'));
      if (!phone) await page.keyboard.press('d');
      assert.deepEqual([await forOthers(), await text('ms-status')], [[], '']);
      await flags(mines[0]);
      assert.equal(await text('mines-left'), '9');
      await opens(mines[0]);
      assert.deepEqual([(await state()).phase, await cell(mines[0]).getAttribute('data-state')], ['playing', 'flag'], 'a flagged tile stays shut');
      if (shots) await page.screenshot({ path: `${shots}/alone-${w}.png` });
      await opens(mines[1]);
      await page.waitForFunction(() => document.querySelector('[data-testid=ms-status]').textContent === 'You\'re out.');
      assert.deepEqual(await forOthers(), [], 'no ghost comes out of the mine');
      await ends('You hit a mine', /^\d+ safe tiles? to go\. Time \d+:\d\d\.$/);
      assert.equal(await page.locator('[data-state=mine]').count(), mines.length - 2);

      for (let s = await begin('again'); s.phase === 'playing'; s = await state()) await opens(hiddenSafe(s)[0]);
      await ends('You cleared it', /^Time \d+:\d\d\.$/);
      assert.deepEqual([await text('ms-status'), await text('mines-left')], ['Cleared.', '0']);
      await context.close();
    }
  },

  async 'once: one, three and four in every window, with the longest names'() {
    const names = ['Maximilian-Alexa', 'Wolfgang Amadeus', 'WWWWWWWWWWWWWWWW', 'Christopher Mars'];
    for (const [seats, w, h, phone = false] of [[4, 360, 592, true], [3, 360, 592, true], [4, 360, 300, true], [4, 412, 860, true], [4, 667, 327, true], [4, 820, 1130, true], [4, 784, 720], [3, 1024, 700], [4, 1159, 640], [4, 1280, 672], [4, 2560, 1392], [1, 360, 592, true], [1, 667, 327, true], [1, 820, 1130, true], [1, 784, 720], [1, 1280, 672]]) for (const size of [360, 1159, 2560].includes(w) && h !== 300 ? ['medium', 'marathon'] : ['medium']) {
      const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone }), page = await context.newPage();
      page.on('pageerror', (e) => problems.push(e.stack));
      await page.goto(`${base}/tests/e2e/pages/minesweeper.html?seats=${seats}&show=0&w=${w}&h=${h}&seed=fit&names=${encodeURIComponent(names.join())}&opts=${encodeURIComponent(JSON.stringify({ size }))}`);
      await page.waitForFunction(() => window.bench);
      const start = await page.evaluate(() => { const at = Math.floor(bench.state.h / 2) * bench.state.w + 3; bench.act(Math.min(2, bench.players.length - 1), { type: 'reveal', i: at }); return bench.state; });
      for (const scene of seats === 1 ? ['play', 'won', 'lost'] : ['play', 'news', 'ghost', 'waiting', 'waiting for all', 'last', 'won', 'lost', 'nobody']) {
        const bad = await page.evaluate(async ([scene, start]) => {
          const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), { MINE, HIDDEN } = bench.logic, n = start.alive.length, mines = start.field.flatMap((v, i) => (v === MINE ? [i] : []));
          bench.players.forEach((_, seat) => bench.connected(seat, true));
          document.querySelector('.result')?.remove(); bench.pages.get(0).result = null;
          bench.close(0); bench.open(0);
          bench.set(start);
          await wait(30);
          const die = (...list) => list.forEach((seat) => bench.act(seat, { type: 'reveal', i: mines[seat * 3] }));
          const others = Array.from({ length: n - 1 }, (_, k) => k + 1);
          if (scene === 'play') for (const seat of others) bench.act(seat, { type: 'flag', i: mines[seat], on: true });
          if (scene === 'news') die(2);
          if (scene === 'ghost') die(0);
          if (scene === 'waiting') { die(0, 1, ...others.slice(2)); bench.connected(2, false); }
          if (scene === 'waiting for all') { die(0); others.forEach((seat) => bench.connected(seat, false)); }
          if (scene === 'last') die(...others);
          if (scene === 'won') { die(...others.slice(0, 1)); while (bench.state.phase === 'playing') bench.act(0, { type: 'reveal', i: bench.state.cells.findIndex((c, i) => c === HIDDEN && bench.state.field[i] !== MINE) }); }
          if (scene === 'lost') die(0, ...others);
          if (scene === 'nobody') { die(0, 1); others.slice(1).forEach((seat) => bench.away(seat, true)); }
          await wait(scene === 'ghost' ? 1700 : 120);
          if (['won', 'lost', 'nobody'].includes(scene)) { // the panel slides in
            for (let k = 0; k < 100 && !document.querySelector('.result'); k++) await wait(50);
            await Promise.all(document.querySelector('.result')?.getAnimations().map((a) => a.finished) ?? []);
          }
          const out = [], box = (x) => x.getBoundingClientRect(), stage = box(document.querySelector('.stage')), there = (x) => !!x && x.checkVisibility({ checkVisibilityCSS: true }) && box(x).width > 0, name = (x) => x.dataset.testid ?? x.className;
          const parts = ['.ms-counters', '.ms-zoom', '.ms-status', '.ms-play', '.ms-tools', '.result'].map((sel) => document.querySelector(sel)).filter(there);
          for (const x of parts) { const b = box(x); if (b.left < stage.left - .6 || b.top < stage.top - .6 || b.right > stage.right + .6 || b.bottom > stage.bottom + .6) out.push(`${name(x)} sticks out`); }
          parts.forEach((x, i) => parts.slice(i + 1).forEach((y) => { const a = box(x), b = box(y); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > .6 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .6) out.push(`${name(x)} lies on ${name(y)}`); }));
          const line = document.querySelector('.ms-status'), text = line.lastElementChild;
          if (box(text).height > box(line).height || box(text).right > box(line).right + .6 || box(text).left < box(line).left - .6) out.push('the line has no room');
          if (box(text).width < Math.min(90, text.scrollWidth) - 1) out.push('hardly anything of the line can be read');
          const result = document.querySelector('.result');
          if (['won', 'lost', 'nobody'].includes(scene) !== there(result)) out.push('the result is there at the wrong time');
          if (result) for (const x of result.querySelectorAll('h2, p, button')) if (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2) out.push(`${x.textContent.slice(0, 20)} is cut`);
          if (box(document.querySelector('.ms-play')).height < 60 && !(result && stage.height < 400)) out.push('there is no room for the board'); // a phone with its keyboard: then the result is more important
          return out.slice(0, 4);
        }, [scene, start]);
        assert.deepEqual(bad, [], `${seats} people, ${w} x ${h}, ${size}, ${scene}`);
        if (shots && size === 'medium' && (w === 360 || w === 1280)) await page.screenshot({ path: `${shots}/fit-${w}-${h}-${seats}-${scene}.png` });
      }
      await context.close();
    }
  },
};

const chosen = onlyNamed(Object.entries(scenarios), arg('only') ? [arg('only')] : []), ran = new Set();
for (const lag of (arg('lag') ?? '0,150').split(',').map(Number)) {
  for (const [name, run] of chosen) {
    if (name.startsWith('once') && ran.has(name)) continue;
    ran.add(name);
    const t = Date.now();
    try { await run(lag); console.log(`ok    lag ${lag}  ${name} (${Date.now() - t} ms)`); }
    catch (err) { failed++; console.log(`FAIL  lag ${lag}  ${name}\n${err.stack}`); }
  }
}
if (problems.length) { failed++; console.log('Console problems:\n' + [...new Set(problems)].join('\n')); }
await browser.close();
server?.close();
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
