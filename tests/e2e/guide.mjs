// "How to play" of every game, from the lobby and in a match, with buttons, dots, keys and swipes, on four screens.
//   node tests/e2e/guide.mjs [game ...]     Pictures of every page: .tmp/guide/<id>-<n>.png, and as a phone shows them: .tmp/guide/phone/<id>-<n>.png
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { GAMES } from '../../js/games/registry.js';

const SCREENS = { desk: [1440, 900], phone: [390, 844], small: [360, 640], low: [844, 390] };
const JOBS = 2, SMALLEST = 18; // units of a 480 × 270 picture
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const games = onlyNamed(GAMES.map((g) => [g.id, g]), wanted, { whole: true }).map(([, g]) => g);
await mkdir('.tmp/guide/phone', { recursive: true });

const server = await startServer(0), base = `http://localhost:${server.address().port}/index.html?net=local&debug=1`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const problems = [];

/** Everything about the page that is open now: where its parts are, and what is wrong with it. Runs in the browser. */
function look(smallest) {
  const guide = document.querySelector('.guide'), $ = (s) => guide.querySelector(s), wrong = [];
  const box = ({ left: l, top: t, right: r, bottom: b }) => ({ l, t, r, b });
  const words = (node) => { const range = document.createRange(); range.selectNodeContents(node); return box(range.getBoundingClientRect()); };
  const cross = (a, b, by = .5) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > by && Math.min(a.b, b.b) - Math.max(a.t, b.t) > by;
  const within = (a, b, by = 1) => a.l >= b.l - by && a.t >= b.t - by && a.r <= b.r + by && a.b <= b.b + by;
  const on = $('.guide-page.is-on'), dialog = box(guide.getBoundingClientRect()), screen = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  const fixed = Object.fromEntries(['picture', 'back', 'dots', 'next', 'close'].map((name) => [name, box($(`.guide-${name}`).getBoundingClientRect())]));
  const parts = { ...fixed, title: words(on.querySelector('h2')), text: words(on.querySelector('p')) };
  const names = Object.keys(parts);
  if (!within(dialog, screen)) wrong.push('the dialog is larger than the window');
  if (guide.scrollHeight > guide.clientHeight + 1) wrong.push('the dialog scrolls');
  for (const name of names) if (!within(parts[name], dialog)) wrong.push(`${name} is cut off`);
  names.forEach((a, i) => names.slice(i + 1).forEach((b) => { if (cross(parts[a], parts[b])) wrong.push(`${a} and ${b} overlap`); }));
  // As large as the window allows: either its width or its height is used up.
  const low = innerWidth > innerHeight * 1.25 && innerHeight <= 540, edge = innerWidth <= 620 ? 0 : low ? 16 : 40;
  if ((dialog.r - dialog.l) / (innerWidth - edge) < .985 && (dialog.b - dialog.t) / (innerHeight - edge) < .985) wrong.push('the picture could be larger');

  // ---- inside the picture
  const svg = $('.guide-art > svg');
  if (!svg) return { fixed, wrong: [...wrong, 'there is no picture'] };
  const frame = parts.picture, unit = (frame.r - frame.l) / 480;
  if (!within(box(svg.getBoundingClientRect()), frame) || !within(frame, box(svg.getBoundingClientRect()))) wrong.push('the picture does not fill its place');
  const texts = [...svg.querySelectorAll('text, tspan')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })).map((node) => {
    const m = node.getScreenCTM(), r = box(node.getBoundingClientRect()), size = parseFloat(getComputedStyle(node).fontSize) * Math.hypot(m.c, m.d);
    const top = document.elementFromPoint((r.l + r.r) / 2, (r.t + r.b) / 2); // is anything drawn over it?
    const slack = Math.max(0, (r.b - r.t - size * .72) / 2); // letters are lower than their line
    return { node, say: node.textContent.trim().slice(0, 24), size: size / unit, r: { ...r, t: r.t + slack, b: r.b - slack }, free: !!top && (top === node || node.contains(top) || top.contains(node)) };
  });
  for (const { say, size, r } of texts) {
    if (size < smallest - .5) wrong.push(`"${say}" is ${size.toFixed(1)} units high, not ${smallest}`);
    if (!within(r, frame)) wrong.push(`"${say}" is cut off by the edge of the picture`);
  }
  const free = texts.filter((t) => t.free);
  free.forEach((a, i) => free.slice(i + 1).forEach((b) => { if (a.say !== b.say && !a.node.contains(b.node) && !b.node.contains(a.node) && cross(a.r, b.r, 1.5 * unit)) wrong.push(`"${a.say}" and "${b.say}" overlap in the picture`); }));
  return { fixed, wrong };
}

/** Where two pictures differ, or null. The corners do not count: they are round, and what lies behind the dialog shows there.
    Neither do lines of a single pixel: Chrome paints in tiles, and their seams are not always the same.
    Nor a single letter: on a busy PC one of them comes out a little different now and then (61 pixels). A wrong colour or shape is far larger. */
const differ = (page, a, b) => page.evaluate(async (files) => {
  let width = 0;
  const [x, y] = await Promise.all(files.map(async (data) => {
    const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
    const { width: w, height: h } = image, c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    c.drawImage(image, 0, 0); width = w;
    for (const cx of [0, w - 24]) for (const cy of [0, h - 24]) c.clearRect(cx, cy, 24, 24);
    return c.getImageData(0, 0, w, h).data;
  }));
  if (x.length !== y.length) return 'another size';
  const at = [], other = (p) => { const i = p * 4; return Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24; };
  for (let p = 0; p < x.length / 4 - width - 1; p++) if (other(p) && other(p + 1) && other(p + width) && other(p + width + 1)) at.push([p % width, Math.floor(p / width)]);
  const [xs, ys] = [0, 1].map((k) => at.map((p) => p[k]).sort((a, b) => a - b));
  return at.length > 100 ? `${at.length} pixels, x ${xs[0]} to ${xs.at(-1)}, y ${ys[0]} to ${ys.at(-1)}` : null;
}, [a.toString('base64'), b.toString('base64')]);

/** Until nothing has moved for a few frames, however busy the PC is. */
const settled = (page) => page.evaluate(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(r)), nodes = () => [...document.querySelectorAll('.guide, .guide *:not(svg, svg *)')];
  const where = () => nodes().map((n) => { const { x, y, width, height } = n.getBoundingClientRect(); return [x, y, width, height].join(); }).join();
  await frame();
  await Promise.all(nodes().flatMap((n) => n.getAnimations().map((a) => a.finished.catch(() => {}))));
  for (let same = 0, last = ''; same < 4;) { await frame(); const now = where(); same = now === last ? same + 1 : 0; last = now; }
});
/** The picture once two shots in a row are the same: under load Chrome sharpens small lights a moment later. */
async function shot(page) {
  let last = await page.getByTestId('guide-picture').screenshot();
  for (let k = 0; k < 6; k++) { const now = await page.getByTestId('guide-picture').screenshot(); if (now.equals(last)) break; last = now; }
  return last;
}
const at = (page) => page.evaluate(() => [...document.querySelectorAll('.guide-dot')].findIndex((d) => d.getAttribute('aria-current') === 'page') + 1);
const isOpen = (page) => page.locator('dialog').count().then(Boolean);
const closes = (page) => page.locator('dialog').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
const next = (page) => page.getByTestId('guide-next');
async function swipe(page, side) { // to the left: the next page
  const cdp = page.touch ??= await page.context().newCDPSession(page), { width } = page.viewportSize();
  const p = await page.getByTestId('guide-picture').boundingBox(), y = p.y + p.height / 2, x = p.x + p.width / 2 + side * width * .2;
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((px) => ({ x: px, y })) });
  await touch('touchStart', x);
  for (let k = 1; k <= 5; k++) await touch('touchMove', x - side * width * .08 * k);
  await touch('touchEnd');
}

async function enter(context, id, role, code, bad) {
  const page = await context.newPage();
  page.on('pageerror', (e) => bad(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) bad(`console: ${m.text()}`); });
  await page.goto(`${base}&role=${role}&cid=${role}&name=${role === 'host' ? 'Ana' : 'Ben'}#r=${code}`);
  await page.waitForFunction(() => window.__mp?.session);
  if (role === 'host') await page.evaluate((id) => window.__mp.session.pick(id), id);
  return page;
}

async function check({ id, name }) {
  const bad = (text) => problems.push(`${name}: ${text}`);
  // Without motion, because every picture also has to make sense while it stands still. That is how the pictures are taken, too.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: 'reduce' });
  const host = await enter(context, id, 'host', `guide${id.replace(/[^a-z0-9]/g, '')}abc`, bad), size = async (key) => { const [width, height] = SCREENS[key]; await host.setViewportSize({ width, height }); await settled(host); };
  const help = host.getByTestId('how-to-play');

  // ---- in the lobby: every page on every screen, with the buttons
  await help.click();
  await host.waitForSelector('dialog');
  if (!(await host.locator('.guide').count())) { bad('there is no guide'); await context.close(); return; }
  const pages = await host.locator('.guide-dot').count(), places = {}, pictures = [], found = new Map(); // what is wrong → on which screens
  for (let n = 1; n <= pages; n++) {
    assert.deepEqual([await at(host), await next(host).textContent(), await host.getByTestId('guide-back').getAttribute('aria-disabled')], [n, n === pages ? 'Close' : 'Next', String(n === 1)], `${name}: page ${n}`);
    for (const key of Object.keys(SCREENS)) {
      await size(key);
      const { fixed, wrong } = await host.evaluate(look, SMALLEST);
      places[key] ??= fixed;
      for (const [part, b] of Object.entries(fixed)) { const off = Math.max(...Object.entries(b).map(([side, v]) => Math.abs(v - places[key][part][side]))); if (off > .5) wrong.push(`${part} is not where it was on page 1, by ${off.toFixed(1)} px`); }
      for (const text of wrong) { const what = `page ${n}: ${text}`; found.set(what, [...found.get(what) ?? [], SCREENS[key].join('×')]); }
      if (key === 'desk') { await host.locator('.guide').screenshot({ path: `.tmp/guide/${id}-${n}.png` }); pictures.push(await shot(host)); }
      if (key === 'phone') await host.locator('.guide').screenshot({ path: `.tmp/guide/phone/${id}-${n}.png` });
    }
    await size('desk');
    await next(host).click();
  }
  for (const [what, where] of found) bad(`${what}${where.length < Object.keys(SCREENS).length ? ` (${where.join(', ')})` : ''}`);
  assert.ok(await closes(host), `${name}: the last page closes`);

  // ---- on a phone: swipes there and back, nothing beyond the ends
  await size('phone');
  await help.click();
  await host.waitForSelector('.guide');
  await swipe(host, -1);
  assert.equal(await at(host), 1, `${name}: nothing lies before the first page`);
  for (let n = 2; n <= pages; n++) { await swipe(host, 1); assert.equal(await at(host), n, `${name}: a swipe turns the page`); }
  await swipe(host, 1);
  assert.equal(await at(host), pages, `${name}: nothing lies behind the last page`);
  await swipe(host, -1);
  assert.equal(await at(host), pages - 1, `${name}: a swipe back`);
  await host.getByTestId('guide-close').tap();
  assert.ok(await closes(host), `${name}: the cross closes`);

  // ---- in a match: the same pictures, with the keys, and nothing of it reaches the game
  await size('desk');
  await enter(context, id, 'guest', `guide${id.replace(/[^a-z0-9]/g, '')}abc`, bad);
  await host.bringToFront();
  await host.getByTestId('start-game').click();
  await host.waitForFunction(() => window.__mp.api && window.__mp.state);
  await host.evaluate(() => { window.leaked = 0; for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => { if (e.type === 'keydown') window.leaked++; }); });
  const moves = () => host.evaluate(() => window.__mp.state.last?.n ?? JSON.stringify(window.__mp.state).length), before = await moves();
  await help.click();
  await host.waitForSelector('.guide');
  for (let n = 1; n <= pages; n++) {
    await settled(host);
    assert.equal(await at(host), n, `${name}: a key turns the page`);
    const off = await differ(host, pictures[n - 1], await shot(host));
    if (off) bad(`page ${n} looks different in a match (${off}): an id that the game uses too?`);
    await host.keyboard.press('ArrowRight');
  }
  await host.keyboard.press('Home'); assert.equal(await at(host), 1);
  await host.keyboard.press('ArrowLeft'); assert.equal(await at(host), 1);
  await host.keyboard.press('End'); assert.equal(await at(host), pages);
  await host.keyboard.press('ArrowLeft'); assert.equal(await at(host), pages - 1);
  await host.locator('.guide-dot').nth(1).click(); assert.equal(await at(host), 2, `${name}: a dot opens its page`);
  for (const key of ['d', 'f', '1', ' ']) await host.keyboard.press(key);
  assert.equal(await host.evaluate(() => window.leaked), 0, `${name}: keys stay in the dialog`);
  await host.keyboard.press('Escape');
  assert.ok(await closes(host), `${name}: Esc closes`);
  assert.equal(await moves(), before, `${name}: no move was made`);
  await context.close();
  console.log(`ok  ${name}: ${pages} pages`);
}

/** What does not depend on the game, with motion on, in the small example game. */
async function shell() {
  const bad = (text) => problems.push(`shell: ${text}`);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const host = await enter(context, '_template', 'host', 'guideshellabc', bad);
  await enter(context, '_template', 'guest', 'guideshellabc', bad);
  await host.bringToFront();
  await host.getByTestId('start-game').click();
  await host.waitForSelector('.g-_template .cell');
  const help = async () => { await host.getByTestId('menu').tap(); await host.getByTestId('how-to-play').tap(); await host.waitForSelector('dialog'); await settled(host); };

  // A tap beside the dialog closes it, and does nothing to the board that lies there.
  await help();
  const cell = await host.locator('.g-_template .cell').first().boundingBox(), sheet = await host.locator('.guide').boundingBox();
  assert.ok(cell.y + cell.height < sheet.y, 'the first square is beside the dialog');
  await host.touchscreen.tap(cell.x + cell.width / 2, cell.y + cell.height / 2);
  await host.waitForTimeout(400);
  assert.deepEqual([await isOpen(host), await host.evaluate(() => window.__mp.state.last.n)], [false, 0], 'a tap beside the dialog only closes it');

  // Two impatient taps open one dialog. A short swipe springs back; a long one brings the next picture in from the side.
  await host.getByTestId('menu').tap();
  await host.evaluate(() => { const b = document.querySelector('[data-testid="how-to-play"]'); b.click(); b.click(); });
  await host.waitForTimeout(300);
  assert.equal(await host.locator('dialog').count(), 1);
  const cdp = await context.newCDPSession(host), touch = (type, ...x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x.map((px) => ({ x: px, y: 600 })) });
  const shift = () => host.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.guide-art')).transform).e);
  await touch('touchStart', 200); await touch('touchMove', 190); await touch('touchMove', 175);
  assert.equal(await shift(), -25, 'the picture follows the finger');
  await touch('touchEnd'); await settled(host);
  assert.deepEqual([await at(host), await shift()], [1, 0], 'a short swipe springs back');
  await touch('touchStart', 300); await touch('touchMove', 200); await touch('touchEnd');
  assert.ok(await shift() > 0, 'the next picture comes in from the right');
  await settled(host);
  assert.deepEqual([await at(host), await shift()], [2, 0]);
  await touch('touchStart', 200); await touch('touchMove', 204); await touch('touchEnd');
  assert.equal(await at(host), 2, 'a tap on the picture is no swipe');
  await host.keyboard.press('Escape');
  assert.ok(await closes(host));

  // A game without a guide shows its rules. If a guide cannot be loaded, the player is told, and can try again.
  await host.evaluate(async () => { const def = await (await import(new URL('js/core/shell/loader.js', location.href).href)).loadGame('_template'); window.def = def; window.kept = def.guide; delete def.guide; def.rules = ['Three in a row.']; });
  await help();
  assert.equal(await host.locator('dialog .rules li').allTextContents().then(String), 'Three in a row.');
  await host.keyboard.press('Escape');
  assert.ok(await closes(host));
  await host.evaluate(() => { window.def.guide = () => Promise.reject(new Error('offline')); });
  const told = problems.length;
  await host.getByTestId('menu').tap(); await host.getByTestId('how-to-play').tap();
  await host.waitForSelector('.toast[data-tone="bad"]');
  assert.equal(problems.splice(told).length, 1, 'one line in the console about it');
  await host.evaluate(() => { window.def.guide = window.kept; });
  await help();
  assert.equal(await host.locator('.guide').count(), 1);
  // Leaving through the address bar takes the dialog along.
  await host.evaluate(() => { location.hash = ''; });
  await host.waitForSelector('.home');
  assert.ok(await closes(host), 'the dialog goes with the page');
  await context.close();
  console.log('ok  taps beside it, short swipes, no guide, no connection');
}

const started = Date.now(), jobs = [...(wanted.length ? [] : [shell]), ...games.map((g) => () => check(g))];
await Promise.all(Array.from({ length: JOBS }, async () => {
  while (jobs.length) { const job = jobs.shift(); try { await job(); } catch (err) { problems.push(err.stack.split('\n').slice(0, 6).join('\n  ')); } }
}));
await browser.close();
server.close();
for (const p of problems) console.log(`FAIL  ${p}`);
console.log(problems.length ? `\n${problems.length} problems` : `\nguide e2e passed in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(problems.length ? 1 : 0);
