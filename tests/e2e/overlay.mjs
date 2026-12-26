// Overlay end to end: two to four boards of different sizes in one page, joined by a fake api with delay.
// Run: node tests/e2e/overlay.mjs [port]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';

const port = Number(process.argv[2] ?? 5103);
const server = await startServer(port);
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
let failed = 0;

async function open(query = '', options = {}) {
  const context = await browser.newContext({ viewport: query.includes('players') ? { width: 1140, height: 960 } : { width: 1140, height: 620 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
  await page.goto(`http://localhost:${port}/tests/e2e/pages/overlay.html?lag=60&hotkey=q${query}`);
  await page.waitForFunction(() => window.bench);
  await page.waitForTimeout(150);
  const on = async (id, x, y) => { const b = await page.locator('#' + id).boundingBox(); return [b.x + x * b.width, b.y + y * b.height]; };
  const move = async (id, x, y, steps = 1) => page.mouse.move(...await on(id, x, y), { steps });
  const drag = async (id, pts, { button = 'left', hold = false } = {}) => {
    await move(id, ...pts[0]);
    await page.mouse.down({ button });
    for (const p of pts.slice(1)) await move(id, ...p, 12);
    if (!hold) await page.mouse.up({ button });
  };
  // Boxes of the visible strokes in board fractions, measured from what is really on screen.
  const ink = (id) => page.evaluate((id) => {
    const board = document.getElementById(id), b = board.getBoundingClientRect();
    return [...board.closest('.surface').querySelectorAll('.mpo-ink path:not(.mpo-gone)')].map((p) => {
      const r = p.getBoundingClientRect(); // geometry box, without the outline
      return [(r.left - b.left) / b.width, (r.top - b.top) / b.height, (r.right - b.left) / b.width, (r.bottom - b.top) / b.height];
    });
  }, id);
  return { page, context, on, move, drag, ink, clicks: () => page.evaluate(() => bench.clicks.splice(0)), mode: (i = 0) => page.evaluate((i) => bench.overlays[i].mode, i) };
}
async function test(name, fn, query, options) {
  const t = await open(query, options);
  try { await fn(t); console.log('ok   ' + name); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 12).join('\n     ')}`); }
  await t.context.close();
}
const near = (a, b, tol, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${what}: ${a.map((n) => n.toFixed(3))} vs ${b.map((n) => n.toFixed(3))}`));

try {
  await test('a stroke lands on the same squares on a board of another size', async ({ page, drag, ink, move }) => {
    await page.keyboard.press('q');
    await drag('ba', [[.2, .2], [.6, .3], [.5, .8]]);
    await move('ba', .9, .9);
    await page.waitForTimeout(300);
    const [a] = await ink('ba'), [b] = await ink('bb');
    near(a, [.2, .2, .6, .8], .03, 'drawn where the pointer went');
    near(a, b, .012, 'same place for the partner');
  });
  await test('still aligned after scroll, resize and a CSS zoom', async ({ page, drag, ink }) => {
    await page.keyboard.press('q');
    await page.click('#ta [data-testid=overlay-keep]');
    await drag('ba', [[.4, .4], [.7, .6]]);
    await page.waitForTimeout(250);
    await page.evaluate(() => { const s = document.getElementById('sb'); s.classList.add('big'); });
    await page.waitForTimeout(80);
    await page.evaluate(() => document.getElementById('sb').scrollTo(260, 190));
    await page.waitForTimeout(150);
    near((await ink('bb'))[0], (await ink('ba'))[0], .012, 'scrolled and enlarged');
    await page.evaluate(() => { const b = document.getElementById('ba'); b.style.transition = 'transform .2s'; b.style.transform = 'scale(.6) translate(40px, 10px)'; });
    await page.waitForTimeout(420);
    near((await ink('ba'))[0], (await ink('bb'))[0], .012, 'zoomed by transform');
    await page.evaluate(() => document.getElementById('sb').classList.remove('big'));
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.getElementById('sb').scrollWidth <= 400), true, 'layer must not keep the scroll area large');
  });
  await test('the partner sees the line while it is being drawn', async ({ page, drag, ink }) => {
    await page.keyboard.press('q');
    await drag('ba', [[.1, .5], [.5, .5]], { hold: true });
    await page.waitForTimeout(260);
    const half = await ink('bb');
    assert.equal(half.length, 1);
    assert.ok(half[0][2] > .45, `reached ${half[0][2]}`);
    await page.mouse.up();
    const types = await page.evaluate(() => bench.log.filter((m) => m.type === 'ov' && m.from === 0).map((m) => [JSON.parse(m.wire).t, m.volatile]));
    assert.ok(types.filter(([t]) => t === 'p').length >= 2, 'several batches');
    assert.ok(types.every(([, v]) => v === false), 'strokes are sent reliably');
  });
  await test('mode off: the board gets every event, pen on: it gets none', async ({ page, move, drag, clicks, on }) => {
    await page.mouse.click(...await on('ba', .55, .55));
    await page.mouse.click(...await on('ba', .3, .3), { button: 'right' });
    let seen = await clicks();
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'click', 'contextmenu']) assert.ok(seen.some((c) => c.type === type && c.cell >= 0), type);
    await page.click('#ta [data-testid=overlay-pen]');
    await clicks();
    await drag('ba', [[.2, .2], [.4, .4]]);
    await page.mouse.click(...await on('ba', .5, .5), { button: 'right' });
    assert.deepEqual(await clicks(), []);
    await page.keyboard.press('Escape');
    await page.mouse.click(...await on('ba', .55, .55));
    assert.ok((await clicks()).some((c) => c.type === 'click'));
  });
  await test('hotkey: tap toggles, hold draws while held, blur and typing are safe', async ({ page, mode, drag, ink }) => {
    await page.keyboard.press('q'); assert.equal(await mode(), 'pen');
    await page.keyboard.press('q'); assert.equal(await mode(), 'off');
    await page.keyboard.down('q');
    await drag('ba', [[.2, .2], [.4, .4]]);
    await page.keyboard.up('q'); assert.equal(await mode(), 'off', 'released');
    assert.equal((await ink('ba')).length, 1);
    await page.keyboard.down('q'); assert.equal(await mode(), 'pen');
    await page.evaluate(() => window.dispatchEvent(new Event('blur'))); assert.equal(await mode(), 'off', 'blur lets go');
    await page.keyboard.up('q');
    for (const mod of ['Control', 'Alt']) { await page.keyboard.press(`${mod}+q`); assert.equal(await mode(), 'off', mod); }
    await page.focus('#text'); await page.keyboard.type('quiq'); assert.equal(await mode(), 'off', 'typing');
    assert.equal(await page.inputValue('#text'), 'quiq');
  });
  await test('Alt+click pings on both sides and the board never notices', async ({ page, clicks, on }) => {
    await page.keyboard.down('Alt');
    await page.mouse.click(...await on('ba', .25, .75));
    await page.keyboard.up('Alt');
    await page.waitForTimeout(150);
    assert.deepEqual(await clicks(), []);
    assert.equal(await page.locator('.mpo-ping').count(), 2);
    assert.deepEqual(await page.evaluate(() => bench.sounds.map((s) => s.name)), ['ping', 'ping']);
    await page.waitForTimeout(1400);
    assert.equal(await page.locator('.mpo-ping').count(), 0);
    await page.mouse.click(...await on('ba', .25, .75));
    assert.ok((await clicks()).some((c) => c.type === 'click'), 'plain clicks work again');
  });
  await test('right-drag and the eraser remove whole lines, also the partner\'s; undo and clear', async ({ page, drag, ink, mode }) => {
    await page.click('#ta [data-testid=overlay-pen]');
    await drag('ba', [[.1, .1], [.4, .1]]);
    await drag('ba', [[.1, .3], [.4, .3]]);
    await drag('ba', [[.1, .5], [.4, .5]]);
    await page.waitForTimeout(200);
    await drag('ba', [[.25, .05], [.25, .15]], { button: 'right' });
    await page.waitForTimeout(250);
    assert.equal((await ink('ba')).length, 2); assert.equal((await ink('bb')).length, 2);
    await page.click('#tb [data-testid=overlay-erase]'); assert.equal(await mode(1), 'erase');
    await drag('bb', [[.25, .25], [.25, .35]]);
    await page.waitForTimeout(250);
    assert.equal((await ink('ba')).length, 1, 'partner erased mine');
    await page.click('#ta [data-testid=overlay-undo]');
    await page.waitForTimeout(250);
    assert.equal((await ink('bb')).length, 0, 'undo');
    await drag('ba', [[.1, .1], [.4, .1]]);
    await drag('ba', [[.1, .3], [.4, .3]]);
    await page.waitForTimeout(150);
    await page.click('#tb [data-testid=overlay-clear]');
    await page.waitForTimeout(250);
    assert.equal((await ink('ba')).length + (await ink('bb')).length, 0, 'clear');
    assert.ok(await page.isDisabled('#ta [data-testid=overlay-clear]'));
  });
  await test('fade goes by itself, keep stays and survives a reload of either side', async ({ page, drag, ink }) => {
    await page.click('#ta [data-testid=overlay-pen]');
    await drag('ba', [[.1, .1], [.4, .1]]);
    await page.click('#ta [data-testid=overlay-keep]');
    await drag('ba', [[.1, .6], [.4, .6]]);
    await page.waitForTimeout(5700);
    assert.equal((await ink('ba')).length, 1); assert.equal((await ink('bb')).length, 1);
    for (const seat of [1, 0]) {
      await page.evaluate((s) => { bench.overlays[s].destroy(); bench.overlays[s] = bench.make(s); }, seat);
      await page.waitForTimeout(300);
      near((await ink(seat ? 'bb' : 'ba'))[0], (await ink(seat ? 'ba' : 'bb'))[0], .012, `seat ${seat} got it back`);
    }
    await page.click('#ta [data-testid=overlay-undo]'); // still mine after the reload
    await page.waitForTimeout(250);
    assert.equal((await ink('bb')).length, 0);
  });
  await test('a ghost draws with a plain drag; others see a ghost cursor', async ({ page, drag, ink, clicks, mode }) => {
    await page.evaluate(() => bench.overlays.forEach((o) => o.setGhost(0, true)));
    await drag('ba', [[.2, .2], [.6, .6]]);
    await page.waitForTimeout(250);
    assert.equal(await mode(), 'off');
    assert.equal((await ink('bb')).length, 1);
    assert.deepEqual(await clicks(), []);
    assert.equal(await page.getAttribute('#sb .mpo-cursor', 'data-kind'), 'ghost');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sb .mpo-a')].map((n) => n.getBoundingClientRect().width > 0)), [false, false, true], 'only the ghost shows');
    assert.ok(await page.evaluate(() => document.querySelector('#ta .mpo-icon').getBoundingClientRect().width === 20), 'icon size');
    // A result panel placed over the game must stay clickable for a ghost.
    await page.evaluate(() => { const b = document.createElement('button'); b.id = 'again'; b.style.cssText = 'position:absolute;z-index:20;left:200px;top:220px;width:160px;height:60px'; b.onclick = () => { window.again = 1; }; document.body.append(b); });
    await page.click('#again', { timeout: 1500 });
    assert.equal(await page.evaluate(() => { document.getElementById('again').remove(); return window.again; }), 1);
    await page.evaluate(() => bench.overlays[0].setGhost(0, false));
    await page.mouse.down(); await page.mouse.up();
    assert.ok((await clicks()).length > 0, 'alive again: clicks reach the board');
  });
  await test('partner cursor glides to the same place, then hides on leave', async ({ page, move }) => {
    await move('ba', .3, .3); await move('ba', .7, .4, 10);
    await page.waitForTimeout(500);
    const at = await page.evaluate(() => { const c = document.querySelector('#sb .mpo-cursor').getBoundingClientRect(), b = document.getElementById('bb').getBoundingClientRect(); return [(c.left - b.left) / b.width, (c.top - b.top) / b.height]; });
    near(at, [.7, .4], .01, 'cursor');
    assert.ok(await page.evaluate(() => bench.log.filter((m) => m.type === 'ov.cursor').every((m) => m.volatile)));
    await page.mouse.move(5, 610);
    await page.waitForTimeout(450);
    assert.equal(await page.locator('#sb .mpo-cursor[data-on]').count(), 0);
  });
  await test('hostile messages do no harm', async ({ page, ink }) => {
    await page.evaluate(() => {
      const bad = [null, 1, 'x', [], {}, { t: 'constructor' }, { t: '__proto__' }, { t: {} }, { t: 's' }, { t: 's', i: 'x', p: [1, 2] }, { t: 's', i: 5, p: ['a', {}] }, { t: 'x', d: [null, 3, [0], ['<b>', {}]] },
        { t: 'x', d: 'zz' }, { t: 'c' }, { t: 'c', u: null }, { t: 'c', u: ['a'] }, { t: 'sync', s: [null, {}, { a: 7, i: 1, p: [1, 1] }, { a: 0, i: -1, p: [1, 1] }] }, { t: 'ping', x: 'NaN', y: null }, { t: 'e', i: 9 }, { t: 'p', i: 9, p: null }];
      for (const m of bad) { bench.inject(1, 'ov', m); bench.inject(1, 'ov.cursor', m); }
      bench.inject(1, 'ov.cursor', { n: 1e14, x: 1e300, y: -1e300 });
      bench.inject(1, 'ov', { t: 's', i: 10, k: 1, p: Array.from({ length: 20000 }, (_, i) => i * 7 % 90000) });
      for (let i = 0; i < 400; i++) bench.inject(1, 'ov', { t: 's', i: 100 + i, k: 1, p: [i * 100, 50000, i * 100 + 500, 60000] });
      bench.players[0].name = '<img src=x onerror=alert(1)>'; bench.players[0].color = 'red;}</style><script>'; bench.changed();
    });
    await page.waitForTimeout(400);
    assert.ok((await ink('bb')).length <= 300);
    assert.equal(await page.locator('#sb img, #sb script').count(), 0);
    assert.equal(await page.evaluate(() => document.querySelector('#sb .mpo-tag').textContent.startsWith('<img')), true);
    assert.equal(await page.evaluate(() => document.querySelector('#sb .mpo-layer').style.getPropertyValue('--mpo-c0')), '#ff7a66');
  });
  const four = '&players=4', ALL = ['ba', 'bb', 'bc', 'bd'];
  await test('four: everybody sees every line in the colour of whoever drew it, and three cursors with names', async ({ page, drag, move, ink }) => {
    for (const t of ['ta', 'tb', 'tc', 'td']) await page.click(`#${t} [data-testid=overlay-pen]`);
    await page.click('#ta [data-testid=overlay-keep]'); // one page here, so it counts for all of them
    for (const [i, id] of ALL.entries()) await drag(id, [[.1, .15 + i * .2], [.5, .15 + i * .2]]);
    await page.waitForTimeout(400);
    const colours = (id) => page.evaluate((id) => [...document.getElementById(id).closest('.surface').querySelectorAll('.mpo-ink path:not(.mpo-gone)')].map((p) => getComputedStyle(p).fill), id);
    const want = await page.evaluate(() => bench.players.map((p) => { const d = document.createElement('i'); d.style.color = p.color; return d.style.color; }));
    for (const id of ALL) { assert.deepEqual(await colours(id), want, id); near((await ink(id)).flat(), (await ink('ba')).flat(), .02, `the same places on ${id}`); }
    for (const [i, id] of ALL.entries()) { await move(id, .3 + i * .1, .5); await page.waitForTimeout(120); }
    const cursors = (id) => page.evaluate((id) => [...document.getElementById(id).closest('.surface').querySelectorAll('.mpo-cursor[data-on]')].map((c) => c.textContent.trim()), id);
    assert.deepEqual(await cursors('bd'), [], 'all of them have left their boards for this one');
    await page.evaluate(() => { for (const [s, x] of [[0, 20000], [1, 40000], [2, 60000]]) bench.inject(3, 'ov.cursor', { n: 9e14, x, y: 50000, k: 0 }, s); });
    await page.waitForTimeout(250);
    assert.deepEqual(await cursors('bd'), ['Ada', 'Bo', 'Cem']);
    assert.equal(await page.getAttribute('#td [data-testid=overlay-clear]', 'title'), 'Clear all lines for everybody');
  }, four);
  await test('four: "clear" and the eraser of one overtake the line of another, and in the end all see the same', async ({ page, drag, ink }) => {
    await page.click('#ta [data-testid=overlay-pen]'); await page.click('#tb [data-testid=overlay-pen]'); await page.click('#ta [data-testid=overlay-keep]');
    await page.evaluate(() => { bench.hold('1>2'); bench.hold('1>3'); }); // what Bo draws takes long to Cem and Dia
    await drag('bb', [[.1, .2], [.5, .2]]);
    await page.waitForTimeout(200);
    assert.deepEqual(await Promise.all(ALL.map(async (id) => (await ink(id)).length)), [1, 1, 0, 0]);
    await page.click('#ta [data-testid=overlay-clear]');
    await drag('ba', [[.1, .4], [.5, .4]]); // and this one was drawn after it
    await drag('bb', [[.1, .6], [.5, .6]]);
    await page.waitForTimeout(200);
    await page.click('#ta [data-testid=overlay-erase]');
    await drag('ba', [[.3, .5], [.3, .7]]);
    await page.waitForTimeout(400);
    assert.deepEqual(await Promise.all(ALL.map(async (id) => (await ink(id)).length)), [1, 1, 1, 1]);
    await page.evaluate(() => { bench.release('1>3'); bench.release('1>2'); });
    await page.waitForTimeout(900);
    const all = await Promise.all(ALL.map(ink));
    for (const [i, id] of ALL.entries()) { assert.equal(all[i].length, 1, `${id} has ${all[i].length} lines`); near(all[i][0], all[0][0], .02, id); }
  }, four);
  await test('four: whoever reloads gets the lines from one of the others, and from the next one if that one does not answer', async ({ page, drag, ink }) => {
    await page.click('#ta [data-testid=overlay-pen]'); await page.click('#ta [data-testid=overlay-keep]');
    await drag('ba', [[.1, .1], [.4, .1]]);
    await page.waitForTimeout(200);
    const again = (seat) => page.evaluate((s) => { bench.log.length = 0; bench.overlays[s].destroy(); bench.overlays[s] = bench.make(s); }, seat);
    const answers = () => page.evaluate(() => bench.log.filter((m) => m.type === 'ov' && JSON.parse(m.wire).t === 'sync').map((m) => [m.from, m.to]));
    await again(3);
    await page.waitForTimeout(400);
    assert.equal((await ink('bd')).length, 1);
    assert.deepEqual(await answers(), [[0, 3]], 'one answer, to the one who asked');
    await page.evaluate(() => bench.hold('0>3'));
    await again(3);
    await page.waitForTimeout(500);
    assert.equal((await ink('bd')).length, 0);
    await page.waitForTimeout(2000);
    assert.equal((await ink('bd')).length, 1);
    assert.deepEqual(await answers(), [[0, 3], [1, 3]]);
  }, four);
  await test('four: two ghosts, and somebody who has gone', async ({ page, move }) => {
    await page.evaluate(() => { for (const o of bench.overlays) { o.setGhost(1, true); o.setGhost(2, true); o.setGhost(7, true); } });
    await page.evaluate(() => { for (const s of [1, 2, 3]) bench.inject(0, 'ov.cursor', { n: 9e14, x: s * 20000, y: 50000, k: 0 }, s); });
    await page.waitForTimeout(200);
    const kinds = () => page.evaluate(() => [...document.querySelectorAll('#sa .mpo-cursor')].map((c) => (c.hasAttribute('data-on') ? c.dataset.kind : 'hidden')));
    assert.deepEqual(await kinds(), ['ghost', 'ghost', 'arrow']);
    await page.evaluate(() => { bench.players[2].connected = false; bench.changed(); });
    await page.waitForTimeout(100);
    assert.deepEqual(await kinds(), ['ghost', 'hidden', 'arrow']);
  }, four);
  await test('idle costs nothing and destroy cleans up', async ({ page, drag }) => {
    await page.evaluate(() => { const raf = window.requestAnimationFrame; window.frames_ = 0; window.requestAnimationFrame = (f) => { window.frames_++; return raf.call(window, f); }; });
    await page.click('#ta [data-testid=overlay-pen]');
    await page.click('#ta [data-testid=overlay-keep]');
    await drag('ba', [[.2, .2], [.6, .6]]);
    await page.waitForTimeout(900);
    await page.evaluate(() => { window.frames_ = 0; });
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => window.frames_), 0, 'frames while idle');
    await page.evaluate(() => bench.overlays.forEach((o) => { o.destroy(); o.destroy(); }));
    assert.equal(await page.locator('[class*=mpo-]').count(), 0);
    assert.equal(await page.locator('style[data-for=overlay]').count(), 0);
    assert.equal(await page.evaluate(() => [...bench.bus[0].values(), ...bench.bus[1].values()].reduce((n, s) => n + s.size, 0)), 0, 'api subscriptions');
    const sent = await page.evaluate(() => bench.log.length);
    await drag('ba', [[.2, .2], [.6, .6]]);
    await page.keyboard.press('q');
    assert.equal(await page.evaluate(() => bench.log.length), sent, 'silent after destroy');
  });
  await test('touch: a tap leaves a mark for the partner, a finger draws in pen mode', async ({ page, on, ink, clicks }) => {
    await page.touchscreen.tap(...await on('ba', .5, .5));
    await page.waitForTimeout(150);
    assert.equal(await page.locator('#sb .mpo-touch').count(), 1);
    assert.ok((await clicks()).some((c) => c.type === 'click'), 'the tap still plays');
    await page.tap('#ta [data-testid=overlay-pen]');
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type, x, y) => { const [px, py] = await on('ba', x, y); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] }); };
    await touch('touchStart', .2, .3);
    for (let i = 1; i <= 10; i++) await touch('touchMove', .2 + i * .04, .3);
    await touch('touchEnd', 0, 0);
    await page.waitForTimeout(250);
    near((await ink('bb'))[0].slice(0, 1), [.2], .03, 'start');
    near((await ink('bb'))[0].slice(2, 3), [.6], .03, 'end');
    // Two fingers move an oversized board and leave no ink behind.
    await page.click('#ta [data-testid=overlay-clear]');
    await page.evaluate(() => { document.getElementById('sb').classList.add('big'); bench.overlays[1].setGhost(1, true); });
    await page.waitForTimeout(150);
    const b = await page.locator('#sb').boundingBox();
    const two = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: b.x + 220 - d, y: b.y + 200 - d, id: 1 }, ...(d === null ? [] : [{ x: b.x + 280 - d, y: b.y + 200 - d, id: 2 }])] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 220, y: b.y + 200, id: 1 }] });
    await two('touchStart', 0);
    for (let i = 1; i <= 8; i++) await two('touchMove', i * 12);
    await two('touchEnd');
    await page.waitForTimeout(250);
    const [sx, sy] = await page.evaluate(() => { const s = document.getElementById('sb'); return [s.scrollLeft, s.scrollTop]; });
    assert.ok(sx > 60 && sy > 60, `panned ${sx}, ${sy}`);
    assert.equal((await ink('ba')).length + (await ink('bb')).length, 0, 'no stray ink');
  }, '', { hasTouch: true });
} finally {
  await browser.close();
  server.close();
}
if (errors.length) console.log('Page errors:\n' + errors.join('\n'));
console.log(failed || errors.length ? `${failed} failed` : 'all passed');
process.exitCode = failed || errors.length ? 1 : 0;
