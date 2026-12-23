// Co-op minesweeper in two real browser frames.
//   node tests/e2e/minesweeper.mjs [--url=http://localhost:5104] [--lag=0,150] [--shots=<dir>]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
let server = null, base = arg('url');
if (!base) { server = await startServer(0); base = `http://localhost:${server.address().port}`; }
const shots = arg('shots');
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];
let failed = 0;

async function open({ lag = 0, seed = 'e2e', opts = { size: 'small' }, viewport = { width: 1500, height: 860 }, phone = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.stack));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404|favicon/.test(m.text())) problems.push(m.text()); });
  await page.goto(`${base}/dev/harness.html?game=minesweeper&lag=${lag}&seed=${seed}&opts=${encodeURIComponent(JSON.stringify(opts))}${phone ? '&phone=1' : ''}`);
  const players = [];
  for (const name of ['host', 'guest']) {
    const frame = await (await page.waitForSelector(`#${name}`)).contentFrame();
    await frame.waitForSelector('[data-testid=board] [data-cell]', { timeout: 15000 });
    players.push(player(page, frame));
  }
  return { page, context, host: players[0], guest: players[1], lag, close: () => context.close() };
}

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
const agree = async ({ host, guest }) => { // both sides end on the same state
  for (let k = 0; k < 60; k++) {
    const [a, b] = await Promise.all([host.state(), guest.state()]);
    if (JSON.stringify(a) === JSON.stringify(b)) return a;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail('the two sides never agreed');
};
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
    for (const id of ['#rg', '#rh']) {
      await g.page.waitForTimeout(400);
      await g.page.click(id);
      await g.page.waitForTimeout(300);
      for (const [k, name] of [['host', 'host'], ['guest', 'guest']]) {
        const frame = await (await g.page.waitForSelector(`#${name}`)).contentFrame();
        await frame.waitForSelector('[data-testid=board] [data-cell][data-state=open]', { timeout: 15000 });
        g[k] = player(g.page, frame);
      }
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
};

const only = arg('only');
for (const lag of (arg('lag') ?? '0,150').split(',').map(Number)) {
  for (const [name, run] of Object.entries(scenarios)) {
    if (only && !name.includes(only)) continue;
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
