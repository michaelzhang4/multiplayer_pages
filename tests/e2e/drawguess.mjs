// Plays Draw and Guess through the real UI on every seat, for two, three and four: node tests/e2e/drawguess.mjs [--only=name,name] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { TWISTS, setup } from '../../js/games/drawguess/logic.js';
import { lookup } from '../../js/games/drawguess/words.js';

const PORT = Number(process.env.DRAWGUESS_PORT ?? 5110);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null, only = flag('only')?.split('=')[1].split(',') ?? [];
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [], began = Date.now();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const id = (t) => `.g-drawguess [data-testid="${t}"]`;

// ---------------------------------------------------------------- pages

/** `slow`: how many real seconds are one second for the pages, for whoever wants to look at everything with a running clock. */
async function context({ on = browser, slow = 1, ...options } = {}) {
  const c = await on.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...options });
  await c.addInitScript(([slow, from]) => {
    // The size of every message, a clock that can be moved forward, how busy the page is, its canvases, and how many of them it has lost.
    window.__largest = 0;
    window.__canvases = new Set();
    window.__lost = 0;
    addEventListener('contextlost', () => { window.__lost++; }, true);
    const paper = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...a) { window.__canvases.add(this); return paper.apply(this, a); };
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) { window.__largest = Math.max(window.__largest, JSON.stringify(m).length); return post.call(this, m); };
    const now = Date.now.bind(Date), raf = window.requestAnimationFrame.bind(window);
    window.__skip = 0;
    window.__frames = 0;
    Date.now = () => (slow === 1 ? now() : Math.round(from + (now() - from) / slow)) + window.__skip;
    window.requestAnimationFrame = (fn) => { window.__frames++; return raf(fn); };
  }, [slow, Date.now()]);
  return c;
}
function watch(page) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}
const ready = (f) => f.waitForSelector('.g-drawguess[data-phase]', { timeout: 20000 });

/** Both players in the harness, side by side. */
async function harness(query, options) {
  const c = await context(options), page = await c.newPage(), seats = [];
  watch(page);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=drawguess${query}`);
  const grab = async (i) => { const f = await (await page.waitForSelector(['#host', '#guest'][i])).contentFrame(); await ready(f); seats[i] = f; };
  await grab(0); await grab(1);
  return {
    page, seats, close: () => c.close(),
    async refresh(...which) {
      const last = await state(seats[0]);
      for (const i of which) await seats[i].evaluate(() => { document.querySelector('.g-drawguess').dataset.old = '1'; });
      for (const i of which) await page.click(['#rh', '#rg'][i]);
      for (const i of which) { await page.waitForFunction((i) => { const d = document.querySelector(['#host', '#guest'][i]).contentDocument?.querySelector('.g-drawguess[data-phase]'); return d && !d.dataset.old; }, i, { timeout: 20000 }); await grab(i); }
      await agree(seats, last.last.n);
    },
  };
}
const NAMES = ['Ana', 'Maximiliana-Bernadette', 'Cem', 'Dia'];
/** All players on full screens of their own. */
async function pair(size, query, { count = 2, names = NAMES, ...more } = {}) {
  const c = await context({ viewport: { width: size.width, height: size.height }, hasTouch: !!size.touch, isMobile: !!size.touch, deviceScaleFactor: size.touch ? 2 : 1, ...more }), seats = [];
  const open = async (i) => {
    const page = await c.newPage();
    watch(page);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=drawguess&role=${i ? 'guest' : 'host'}&cid=${'ABCD'[i]}&name=${names[i]}${count > 2 ? `&seat=${i}&seats=${count}` : ''}${query}#r=pair${size.width}x${size.height}abcd`);
    seats[i] = page;
  };
  for (let i = 0; i < count; i++) await open(i);
  for (const p of seats) await ready(p);
  return {
    c, seats, names, close: () => c.close(),
    /** Somebody closes their page. */
    async leave(i) { await seats[i].close({ runBeforeUnload: false }); seats[i] = null; },
    /** … and opens the link again, perhaps in a browser that has none of the drawings. */
    async enter(i, bare = false) {
      if (bare) await seats.find(Boolean).evaluate((i) => { for (const k of Object.keys(localStorage)) if (k.startsWith(`mp:draw:${i}:`)) localStorage.removeItem(k); }, i);
      await open(i);
      await ready(seats[i]);
    },
  };
}
const query = (opts, seed) => `&seed=${seed}&opts=${encodeURIComponent(JSON.stringify({ drawings: '6', twists: 'off', timer: 'off', ...opts }))}`;

const state = (f) => f.evaluate(() => window.__mp?.state ?? null);
/** Waits until all pages show the same action, at least number `n`. */
async function agree(seats, n = 0) {
  let all;
  for (let i = 0; i < 400; i++) { all = await Promise.all(seats.filter(Boolean).map(state)); if (all.every((s) => s && s.last.n === all[0].last.n && s.last.n >= n)) return all[0]; await pause(25); }
  throw new Error(`the pages never agreed on action ${n}: ${all.map((s) => s?.last.n)}`);
}
/**
 * Time passes on all pages, in small steps, and at each step they hear from each other. A clock that jumps by more than ten seconds looks as if the page had been asleep, and that
 * is another scenario.
 */
async function pass(seats, ms) {
  for (const f of seats) await f.evaluate(() => { window.__heard = 0; window.__mp.api.on('tick', () => { window.__heard++; }); });
  for (let step = 1; ms > 0; step++, ms -= 5000) {
    for (const f of seats) await f.evaluate((ms) => { window.__skip += ms; }, Math.min(ms, 5000));
    for (const f of seats) await f.evaluate(() => window.__mp.api.send('tick', 0));
    for (const f of seats) await f.waitForFunction((n) => window.__heard >= n, step * (seats.length - 1), { timeout: 8000 });
  }
}
const click = (f, t) => f.click(id(t), { timeout: 8000 });
/** Until everything has stopped moving. */
const still = (f) => f.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running'), null, { timeout: 8000 });
async function snap(page, name) { if (shots) { await page.bringToFront(); await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}.png` }); } }

// ---------------------------------------------------------------- the pen

/** Pointer events straight on the paper, in paper pixels. */
const pen = (f, ...strokes) => f.evaluate((strokes) => {
  const paper = document.querySelector('[data-testid="dg-paper"]'), b = paper.getBoundingClientRect();
  const fire = (type, [x, y]) => paper.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX: b.x + x / 1200 * b.width, clientY: b.y + y / 900 * b.height }));
  for (const pts of strokes) { fire('pointerdown', pts[0]); for (const p of pts.slice(1)) fire('pointermove', p); fire('pointerup', pts.at(-1)); }
}, strokes);
const row = (x0, y0, x1, y1, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
const ring = (x, y, r, n = 36) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(i / n * 6.4), y + r * Math.sin(i / n * 6.4)]);

/**
 * A fingerprint of the paper: how many pixels carry ink, and all of them in one number. A blank paper is '0:0'.
 * At the soft edges only the opacity counts: Chrome rounds see-through colours differently once a canvas has been read a few times.
 */
const print = (f, selector = id('dg-ink')) => f.evaluate((selector) => {
  const c = document.querySelector(selector), words = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
  let sum = 0, inked = 0;
  words.forEach((w, i) => { if (w) { inked++; sum = Math.imul(sum ^ i, 16777619) ^ (w >>> 24 === 255 ? w : w >>> 24); } });
  return `${inked}:${sum >>> 0}`;
}, selector);
const inked = (p) => Number(p.split(':')[0]);
/** All papers have to end up with exactly the same pixels. */
async function samePaper(seats, note, before = null) {
  let all;
  for (let i = 0; i < 160; i++) { all = await Promise.all(seats.filter(Boolean).map((f) => print(f))); if (new Set(all).size === 1 && all[0] !== before) return all[0]; await pause(30); }
  throw new Error(`${note}: ${new Set(all).size === 1 ? `nothing changed (${all[0]})` : `the papers differ, ${all.join(' and ')}`}`);
}
/** [r, g, b, a] at some places of the paper. */
const colours = (f, ...at) => f.evaluate((at) => { const c = document.querySelector('.g-drawguess [data-testid="dg-ink"]').getContext('2d'); return at.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data]); }, at);
const isInk = ([, , , a]) => a > 127;

// ---------------------------------------------------------------- playing

const parts = (card) => lookup(card).parts.map((p) => p.name);
async function pick(seats, card = 0) {
  const s = await agree(seats), artist = seats[s.artist];
  await artist.waitForSelector(id(`dg-card-${card}`));
  await pause(400); // a card that has just appeared does not count yet
  await click(artist, `dg-card-${card}`);
  const now = await agree(seats, s.last.n + 1);
  assert.equal(now.phase, 'draw');
  return { artist, guesser: seats.find((f) => f && f !== artist), guessers: seats.filter((f) => f && f !== artist), word: (await state(artist)).word, parts: (await state(artist)).parts.map((p) => p.text), d: now.d };
}
async function guess(f, text, how = 'Enter') { await f.fill(id('dg-input'), text); if (how === 'Enter') await f.press(id('dg-input'), 'Enter'); else await click(f, 'dg-send'); }
async function find(seats, { guesser, parts }) { const s = await agree(seats); for (const [i, p] of parts.entries()) { await guess(guesser, p); await agree(seats, s.last.n + 1 + i); } return agree(seats); }
/** How dark each of 24 x 18 fields of the picture in frame `k` is. Small pictures are not the same to the pixel: some are made from the easel, some from a copy. */
const fields = (f, k) => f.evaluate((selector) => {
  const c = document.querySelector(selector), { width: w, height: h } = c, { data } = c.getContext('2d').getImageData(0, 0, w, h), sum = Array(24 * 18).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[Math.floor(y / h * 18) * 24 + Math.floor(x / w * 24)] += data[(y * w + x) * 4 + 3];
  return sum.map((v) => v / 255 / (w * h) * 24 * 18);
}, `${id(`dg-frame-${k}`)} canvas`);
/** The same picture in frame `k` of every page, and it is not empty. */
async function sameFrame(seats, k, note = '') {
  let all;
  for (let i = 0; i < 300; i++) {
    all = await Promise.all(seats.filter(Boolean).map((f) => fields(f, k)));
    if (all[0].filter((v) => v > 0.02).length > 12 && all.every((a) => a.every((v, i) => Math.abs(v - all[0][i]) < 0.12))) return;
    await pause(40);
  }
  throw new Error(`${note} frame ${k + 1}: fields with ink ${all.map((a) => a.filter((v) => v > 0.02).length).join(', ')}, largest difference ${Math.max(...all.flatMap((a) => a.map((v, i) => Math.abs(v - all[0][i]))))}`);
}
const hung = (f, i, how) => f.waitForSelector(`${id(`dg-frame-${i}`)}[data-state="${how}"]`, { timeout: 8000 });

/** The sign over the paper, where the light is, and whether the sign has just been hung up. */
const turn = (f) => f.evaluate(() => { const root = document.querySelector('.g-drawguess'), sign = root.querySelector('.dg-status .dg-sign'), light = root.dataset.light; return sign ? `${sign.textContent}, ${light}, ${sign.classList.contains('is-new') ? 'swings' : 'still'}` : `no sign, ${light}`; });

// Everything that may stand on the screen. Anything else would be advice, a caption or a note.
const NAME = '(?:You|Ana|Ben|Maximiliana-Bernadette|Cem|Dia)', ALL = `${NAME}(?:(?:, ${NAME})* and ${NAME})?`, SAID = /^(?:(?:New cards|Give up|Your turn|Time is up|\d+|\d:\d\d)|One line|Blindfold|Mirror|Big brush|Straight lines|Little ink|Upside down|Dots|Wobbly pen|Rainbow)$/;
const NEWS = new RegExp(`^(?:${NAME}|is choosing|is drawing|${NAME} gave up|Everybody gave up|${NAME} is gone|${ALL} found it|${ALL} wants? to give up|[1-3]/[1-3])$`);
async function vocabulary(f) {
  const s = await state(f), known = new Set([...(s.cards ?? []).map((c) => c.text), s.word, ...s.parts.map((p) => p.text), ...s.guesses.map((g) => g.text), ...s.wall.flatMap((w) => [w.text, ...w.best])]);
  const words = await f.evaluate(() => { const out = [], walk = document.createTreeWalker(document.querySelector('.g-drawguess'), NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility() && !n.parentElement.closest('.dg-dock')) out.push(n.data.trim()); return out; });
  for (const w of words) assert.ok(known.has(w) || SAID.test(w) || NEWS.test(w), `not part of the game: "${w}"`);
}

const scenarios = {
  async 'every tool, guesses, ticks, flames, a silly word, giving up, going back'() {
    const h = await harness(query({}, 'tools')), { page, seats } = h;
    let s = await agree(seats);
    const first = seats[s.artist], other = seats[1 - s.artist];
    assert.equal(await other.locator('.g-drawguess .dg-card').count(), 0, 'the guesser sees no cards');
    assert.equal(await other.isDisabled(id('dg-input')), true);
    for (const f of seats) await vocabulary(f);
    assert.deepEqual([await turn(first), await turn(other)], ['Your turn, mine, still', `${s.artist ? 'Ben' : 'Ana'} is choosing, theirs, still`]);
    const deal = (await state(first)).cards.map((c) => c.text);
    await pause(400);
    await click(first, 'dg-new-cards');
    await agree(seats, s.last.n + 1);
    assert.ok((await state(first)).cards.every((c) => !deal.includes(c.text)));

    let now = await pick(seats, 0);
    const { artist, guesser } = now;
    assert.deepEqual([await turn(artist), await turn(guesser), await guesser.isDisabled(id('dg-input'))], ['no sign, paper', `${s.artist ? 'Ben' : 'Ana'} is drawing, paper, still`, false]);
    assert.ok(!(await guesser.content()).includes(`>${now.word}<`), 'the word is nowhere in the guesser\'s page');
    // The real mouse first: the line is there at once, and soon on the other side.
    const box = await (await artist.waitForSelector(id('dg-paper'))).boundingBox(), at = (x, y) => [box.x + x / 1200 * box.width, box.y + y / 900 * box.height];
    await page.mouse.move(...at(200, 200)); await page.mouse.down(); await page.mouse.move(...at(500, 300), { steps: 12 });
    assert.ok(inked(await print(artist)) > 1500, 'ink under the pen while it moves');
    const seen = guesser.evaluate(() => new Promise((ok) => { const c = document.querySelector('[data-testid="dg-ink"]').getContext('2d'), look = () => (c.getImageData(800, 223, 1, 8).data.some((v) => v) ? ok(Date.now()) : setTimeout(look, 5)); look(); }));
    const sent = artist.evaluate(() => new Promise((ok) => { const p = document.querySelector('[data-testid="dg-paper"]'), b = p.getBoundingClientRect(); p.addEventListener('pointermove', (e) => { if (e.clientX - b.x > b.width * 0.68) ok(Date.now()); }); }));
    await page.mouse.move(...at(900, 200), { steps: 6 });
    console.log(`      the partner sees the line after ${await seen - await sent} ms`);
    await page.mouse.up();
    let paper = await samePaper(seats, 'mouse');

    for (let c = 1; c <= 14; c++) { await click(artist, `dg-colour-${c}`); await click(artist, `dg-size-${c % 4}`); await pen(artist, row(60 + c * 70, 420, 60 + c * 70, 640, 10)); }
    paper = await samePaper(seats, 'colours and sizes', paper);
    await click(artist, 'dg-colour-1'); await click(artist, 'dg-size-1'); await pen(artist, ring(600, 760, 90));
    paper = await samePaper(seats, 'ring', paper);
    await click(artist, 'dg-fill'); await click(artist, 'dg-colour-6'); await pen(artist, [[600, 760]]);
    const filled = await samePaper(seats, 'fill', paper);
    assert.deepEqual((await colours(guesser, [600, 760], [600, 650], [30, 30])).map((c) => c.join()), ['255,207,51,255', '0,0,0,0', '0,0,0,0'], 'the fill stays inside the ring');
    await click(artist, 'dg-undo');
    assert.equal(await samePaper(seats, 'undo', filled), paper);
    await click(artist, 'dg-eraser'); await click(artist, 'dg-size-3'); await pen(artist, row(100, 520, 1100, 520));
    const rubbed = await samePaper(seats, 'eraser', paper);
    assert.ok(inked(rubbed) < inked(paper) - 20000);
    await artist.press('body', 'Control+z');
    assert.equal(await samePaper(seats, 'Ctrl+Z', rubbed), paper);
    await click(artist, 'dg-clear');
    assert.equal(inked(await samePaper(seats, 'clear', paper)), 0);
    await click(artist, 'dg-undo');
    assert.equal(await samePaper(seats, 'undo clear', '0:0'), paper);
    // The guesser cannot draw.
    await pen(guesser, row(100, 100, 900, 800));
    await pause(150);
    assert.equal(await samePaper(seats, 'only the artist draws'), paper);

    // Guesses.
    s = await agree(seats);
    await guesser.click('.g-drawguess .dg-talk');
    await guesser.press('body', 'x'); // typing goes to the line, wherever the focus is
    assert.equal(await guesser.inputValue(id('dg-input')), 'x');
    await guess(guesser, 'a talking sandwich');
    await guess(guesser, 'my uncle', 'button');
    await agree(seats, s.last.n + 2);
    await guess(guesser, 'My Uncle!');
    await pause(150);
    for (const f of seats) assert.deepEqual(await f.$$eval('.g-drawguess .dg-bubble b', (n) => n.map((x) => x.textContent)), ['a talking sandwich', 'my uncle']);
    assert.equal(await guesser.locator('.g-drawguess .dg-mini').count(), 0, 'only the artist has the buttons');
    await click(artist, 'dg-flame-2');
    for (const f of seats) await f.waitForSelector(`${id('dg-guess-2')}[data-hot="1"]`);
    for (const f of seats) await vocabulary(f);
    await pause(1300);
    for (const f of seats) assert.deepEqual(await f.evaluate(async () => { window.__frames = 0; await new Promise((r) => setTimeout(r, 700)); return [window.__frames, document.getAnimations().filter((a) => a.playState === 'running').length]; }), [0, 0], 'an idle page does not repaint');
    await snap(page, 'tools');
    await click(artist, 'dg-tick-1');
    s = await agree(seats, s.last.n + 4);
    assert.deepEqual([s.phase, s.last.how, s.artist, s.wall[0].best], ['choose', 'tick', 1 - s.wall[0].artist, ['my uncle']]);
    assert.ok(await guesser.isVisible(id('dg-card-0')), 'the next cards are there right away');
    assert.equal(await artist.textContent(id('dg-stamp')), now.word);
    const next = s.artist ? 'Ben' : 'Ana';
    assert.deepEqual([await turn(guesser), await turn(artist)], ['Your turn, mine, swings', `${next} is choosing, paper, still`]);
    for (const f of seats) await hung(f, 0, 'lit');
    assert.equal(await turn(artist), `${next} is choosing, theirs, still`); // the light goes down once the drawing hangs
    for (const f of seats) await vocabulary(f);

    // Two parts: one by a guess, one by a tick.
    now = await pick(seats, 2);
    await pen(now.artist, ring(500, 400, 150));
    s = await agree(seats);
    await guess(now.guesser, `is it ${now.parts[1]}`);
    for (const f of seats) await f.waitForSelector(`${id('dg-part-1')}[data-found="1"]`);
    assert.equal(await now.guesser.locator(id('dg-part-0')).count(), 0);
    await guess(now.guesser, 'some kind of blob');
    await agree(seats, s.last.n + 2);
    await click(now.artist, `dg-tick-${(await state(now.artist)).guesses.at(-1).id}-0`);
    s = await agree(seats, s.last.n + 3);
    assert.deepEqual([s.phase, s.wall.length, s.wall[1].lit], ['choose', 2, true]);

    // New cards in the middle of a drawing: it is dropped. Then the guesser gives up.
    now = await pick(seats, 1);
    await pen(now.artist, ring(600, 450, 200));
    await pause(400);
    await click(now.artist, 'dg-new-cards');
    await now.artist.waitForSelector(id('dg-card-0'));
    assert.equal(await turn(now.artist), 'Your turn, mine, still'); // it was my turn all along
    s = await agree(seats, s.last.n + 2);
    assert.deepEqual([s.phase, s.wall.length, s.artist], ['choose', 2, 0]);
    now = await pick(seats, 1);
    await pen(now.artist, ring(300, 450, 200), row(100, 800, 1100, 800));
    await guess(now.guesser, 'a cloud?');
    await pause(400);
    await click(now.guesser, 'dg-give-up');
    s = await agree(seats, s.last.n + 3);
    assert.deepEqual([s.wall[2].lit, s.last.how], [false, 'giveup']);
    for (const f of seats) { await vocabulary(f); await hung(f, 2, 'dull'); }

    // Finish the match, with the pen still down when the word is found.
    const prints = [];
    for (let i = 3; i < 6; i++) {
      now = await pick(seats, i % 2);
      await pen(now.artist, ring(600, 450, 100 + i * 40), row(200, 100 + i * 30, 1000, 100 + i * 30));
      prints.push(await samePaper(seats, `drawing ${i + 1}`, '0:0'));
      await find(seats, now);
    }
    for (const f of seats) await f.waitForSelector(id('dg-save'), { timeout: 12000 });
    assert.match(await seats[1].textContent('[data-testid="result"]'), /The exhibition5 of 6 found/);

    // The exhibition: refresh both, every drawing is still there. Large, drawn again, it ends with the same pixels.
    const wall = (f) => f.$$eval('.g-drawguess .dg-frame', (n) => n.map((x) => [x.dataset.state, x.title.split(',')[0]]));
    const before = await wall(seats[0]);
    assert.deepEqual(before.map(([how]) => how), ['lit', 'lit', 'dull', 'lit', 'lit', 'lit']);
    await h.refresh(0, 1);
    for (const f of seats) {
      await f.waitForSelector(id('dg-save'), { timeout: 12000 });
      assert.deepEqual((await wall(f)).map(([how]) => how), before.map(([how]) => how));
      await f.waitForFunction(() => [...document.querySelectorAll('.g-drawguess .dg-frame canvas')].every((c) => new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer).some((v) => v)), null, { timeout: 12000 });
    }
    await pause(1100);
    await snap(page, 'exhibition');
    await click(seats[1], 'dg-frame-5');
    await seats[1].waitForSelector(`${id('dg-viewer')}[data-done="1"]`, { timeout: 12000 });
    assert.equal(await print(seats[1], '.g-drawguess .dg-large-art canvas'), prints[2]);
    await seats[1].press('body', 'ArrowLeft');
    await seats[1].waitForFunction(() => document.querySelector('.g-drawguess .dg-viewer').dataset.done === '');
    await seats[1].press('body', 'Escape');
    assert.equal(await seats[1].isVisible(id('dg-viewer')), false);

    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click(seats[0], 'dg-save')]);
    const png = await readFile(await file.path());
    assert.equal(file.suggestedFilename(), 'draw-and-guess.png');
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok(png.readUInt32BE(16) > 1500 && png.readUInt32BE(20) > 1000 && png.length > 60_000, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, ${png.length} bytes`);
    if (shots) await file.saveAs(`${shots}/poster.png`);

    await seats[1].click('[data-testid="play-again"]');
    for (const f of seats) await f.waitForFunction(() => window.__mp.api.round === 2 && document.querySelectorAll('.g-drawguess .dg-frame[data-state="empty"]').length === 6, null, { timeout: 12000 });
    now = await pick(seats, 0);
    await pen(now.artist, ring(600, 450, 150));
    await samePaper(seats, 'second match', '0:0');
    await h.close();
  },

  async 'three: everybody guesses at once, and all of them see who said what, who found it and who wants to give up'() {
    const g = await pair({ width: 1280, height: 720 }, query({}, 'three'), { count: 3, names: ['Ana', 'Ben', 'Cem'] }), { seats } = g;
    /** What stands in the bubbles of one page: who, what, whether it glows, how many buttons. */
    const talk = (f) => f.$$eval('.g-drawguess .dg-said-row', (n) => n.map((x) => `${x.querySelector('.dg-name').textContent}: ${x.querySelector('.dg-bubble b').textContent}${x.dataset.hit ? ', found' : x.dataset.hot ? ', hot' : ''}${x.querySelector('.dg-flag svg') ? '' : ', no flag'}, ${x.querySelectorAll('.dg-mini').length}`));
    const all = async (want, note) => { for (const [i, f] of seats.entries()) if (f) { let seen; for (let k = 0; k < 160; k++) { seen = await talk(f); if (String(seen) === String(want(i))) break; await pause(25); } assert.deepEqual(seen, want(i), `${note}, seat ${i}`); } };
    const wish = (f) => f.evaluate(() => { const n = document.querySelector('[data-testid="dg-wish"]'), v = document.querySelector('[data-testid="dg-votes"]'); return `${n?.checkVisibility() ? n.textContent : ''}|${v?.checkVisibility() ? v.textContent : ''}`; });
    const who = (seat, i) => (seat === i ? 'You' : g.names[seat]);
    const found = (f, k) => f.$eval(id(`dg-frame-${k}`), (n) => `${n.title.replace(/\n[^]*/, '')} [${n.querySelector('.dg-found').textContent}]`);
    const order = [];

    // One draws, two guess. A wrong guess of each, a flame, and then the second one finds the word.
    let now = await pick(seats, 0), s = await agree(seats);
    order.push(s.artist);
    const [a, b, c] = [s.artist, (s.artist + 1) % 3, (s.artist + 2) % 3];
    for (const i of [b, c]) assert.deepEqual([await turn(seats[i]), await seats[i].isDisabled(id('dg-input')), (await state(seats[i])).word], [`${g.names[a]} is drawing, paper, still`, false, null], 'both guess, and neither has the word');
    await pen(now.artist, ring(600, 400, 200), row(100, 800, 1100, 760));
    await samePaper(seats, 'the drawing is on all three papers', '0:0');
    await guess(seats[b], 'a talking sandwich');
    await agree(seats, s.last.n + 1);
    await guess(seats[c], 'my uncle');
    await agree(seats, s.last.n + 2);
    await all((i) => [`${who(b, i)}: a talking sandwich, ${i === a ? 2 : 0}`, `${who(c, i)}: my uncle, ${i === a ? 2 : 0}`], 'two guesses');
    await guess(seats[b], 'My uncle');                                    // somebody has said that already
    await click(seats[a], 'dg-flame-2');
    await all((i) => [`${who(b, i)}: a talking sandwich, ${i === a ? 2 : 0}`, `${who(c, i)}: my uncle, hot, ${i === a ? 2 : 0}`], 'the flame');
    const bubbles = await seats[a].$$eval('.g-drawguess .dg-bubble', (n) => n.map((x) => getComputedStyle(x).backgroundColor));
    assert.notEqual(bubbles[0], bubbles[1], 'everybody has a colour of their own');
    for (const f of seats) await vocabulary(f);
    await snap(seats[a], 'three-artist'); await snap(seats[b], 'three-guesser');
    await guess(seats[c], now.word);
    s = await agree(seats, s.last.n + 4);
    assert.deepEqual([s.wall[0].lit, s.wall[0].finders, s.artist], [true, [c], b], 'the easel goes to the next seat');
    for (const [i, f] of seats.entries()) assert.equal(await f.textContent(id('dg-stamp')), `${now.word}${who(c, i)} found it`);
    await snap(seats[a], 'three-found');
    for (const [i, f] of seats.entries()) { await hung(f, 0, 'lit'); assert.equal(await found(f, 0), `${now.word}, drawn by ${i === a ? 'you' : g.names[a]}, found by ${i === c ? 'you' : g.names[c]} [${who(c, i)}]`); await vocabulary(f); }

    // Giving up takes everybody who guesses: one wants to, takes it back, wants to again, and then the other one.
    now = await pick(seats, 1);
    order.push(b);
    await pen(now.artist, ring(500, 400, 150));
    await guess(seats[a], 'a cloud?');
    s = await agree(seats, s.last.n + 2);
    await pause(400);
    await click(seats[c], 'dg-give-up');
    s = await agree(seats, s.last.n + 1);
    assert.equal(s.phase, 'draw', 'one alone cannot end it');
    for (const [i, f] of seats.entries()) await f.waitForFunction((want) => { const n = document.querySelector('[data-testid="dg-wish"]'), v = document.querySelector('[data-testid="dg-votes"]'); return `${n.checkVisibility() ? n.textContent : ''}|${v.checkVisibility() ? v.textContent : ''}` === want; }, `${i === c ? 'You want' : `${g.names[c]} wants`} to give up|${i === b ? '' : '1/2'}`);
    assert.equal(await seats[c].getAttribute(id('dg-give-up'), 'aria-pressed'), 'true');
    for (const f of seats) await vocabulary(f);
    await snap(seats[b], 'three-one-wants-to-give-up'); await snap(seats[c], 'three-I-want-to-give-up');
    await click(seats[c], 'dg-give-up');
    s = await agree(seats, s.last.n + 1);
    for (const f of seats) assert.equal(await wish(f), '|');
    await click(seats[c], 'dg-give-up');
    s = await agree(seats, s.last.n + 1);
    await click(seats[a], 'dg-give-up');
    s = await agree(seats, s.last.n + 1);
    assert.deepEqual([s.phase, s.last.how, s.wall[1].lit, s.artist], ['choose', 'giveup', false, c]);
    for (const f of seats) { assert.equal(await f.textContent(id('dg-stamp')), `${now.word}Everybody gave up`); assert.equal(await wish(f), '|'); await hung(f, 1, 'dull'); await vocabulary(f); }

    // The artist closes their page in the middle of it. The others go on without them: that drawing shows its word, and the next one is up.
    now = await pick(seats, 1);
    order.push(c);
    await pen(now.artist, ring(700, 400, 180), row(200, 200, 1000, 200));
    const half = await samePaper(seats, 'before the artist goes', '0:0'), { word } = now;
    s = await agree(seats);
    await g.leave(c);
    await seats[a].click('[data-testid="go-on"]', { timeout: 40_000 });
    s = await agree(seats, s.last.n + 1);
    assert.deepEqual([s.phase, s.last.how, s.wall[2].text, s.wall[2].lit, s.artist], ['choose', 'away', word, false, a], 'the easel passes over whoever is gone');
    for (const f of [seats[a], seats[b]]) { assert.equal(await f.textContent(id('dg-stamp')), `${word}${g.names[c]} is gone`); await hung(f, 2, 'dull'); await vocabulary(f); }

    // Two go on. Whoever is back is in the round again, and has everything.
    now = await pick(seats, 0);
    order.push(a);
    await pen(now.artist, ring(600, 450, 100));
    await guess(seats[b], now.word);
    s = await agree(seats, s.last.n + 2);
    assert.deepEqual([s.artist, s.wall[3].finders], [b, [b]]);
    await g.enter(c, true);
    s = await agree(seats, s.last.n + 1);
    for (const k of [0, 1, 2, 3]) await sameFrame(seats, k);
    // A guesser goes, and nobody waits for them.
    now = await pick(seats, 0);
    order.push(b);
    await pen(now.artist, ring(400, 450, 170));
    await samePaper(seats, 'all three again', '0:0');
    await g.leave(a);
    await guess(seats[c], 'is it a balloon');
    await guess(seats[c], now.word);
    s = await agree(seats);
    assert.deepEqual([s.phase, s.wall.length, s.wall[4].finders], ['choose', 5, [c]]);
    await g.enter(a);
    now = await pick(seats, 2);
    order.push(c);
    assert.deepEqual(order, [a, b, c, a, b, c]);
    await pen(now.artist, ring(600, 450, 220), row(100, 850, 1100, 850));
    // Two parts, found by two people.
    await guess(seats[a], now.parts[0]);
    await agree(seats, (await agree(seats)).last.n);
    for (const f of seats) await f.waitForSelector(`${id('dg-part-0')}[data-found="1"]`);
    await guess(seats[b], now.parts[1]);
    for (const f of seats) await f.waitForSelector(id('dg-save'), { timeout: 15_000 });
    s = await agree(seats);
    assert.deepEqual([s.phase, s.wall[5].finders], ['over', [a, b]]);
    for (let k = 0; k < 6; k++) await sameFrame(seats, k);
    await still(seats[a]);
    for (const [i, f] of seats.entries()) assert.match(await found(f, 5), new RegExp(`drawn by ${i === c ? 'you' : g.names[c]}, found by .* and .* \\[${who(a, i)}${who(b, i)}\\]$`));
    await snap(seats[a], 'three-exhibition');
    await seats[b].bringToFront(); // behind another page it is painted once a second
    await click(seats[b], 'dg-frame-5');
    await seats[b].waitForSelector(`${id('dg-viewer')}[data-done="1"]`, { timeout: 12_000 });
    assert.equal(await seats[b].textContent(id('dg-credits')), `drawn by ${g.names[c]}found by ${who(a, b)}you`);
    await snap(seats[b], 'three-large');
    await seats[b].press('body', 'Escape');
    const [file] = await Promise.all([seats[a].waitForEvent('download', { timeout: 20_000 }), click(seats[a], 'dg-save')]);
    assert.ok((await readFile(await file.path())).length > 60_000);
    if (shots) await file.saveAs(`${shots}/three-poster.png`);
    assert.ok(half);
    await g.close();
  },

  async 'three: whatever the page that runs the room sends, nothing breaks and nothing runs'() {
    const g = await pair({ width: 1280, height: 720 }, query({}, 'hostile'), { count: 3 }), { seats } = g, EVIL = '"><img src=x onerror="window.pwned=1">';
    const now = await pick(seats, 0), s = await agree(seats);
    await pen(now.artist, ring(600, 400, 200));
    await guess(now.guesser, 'a talking sandwich');
    await agree(seats, s.last.n + 1);
    const count = await seats[0].evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t), good = new Map(), many = (v, n = 500) => Array(n).fill(v), bad = [EVIL, -1, 99, 1e300, '__proto__', null, {}, [0], 1.5, true];
      const guesses = bad.map((by, i) => ({ id: i + 1, text: `guess ${i}`, hot: i % 2 === 0, hit: i % 4, by })), wall = bad.map((x, i) => ({ d: i + 1, artist: x, twist: null, lit: i % 3 > 0, best: ['one', EVIL, 'three'], kind: 'easy', text: 'word', finders: i % 2 ? [x, 0, 1, 1, x] : x, who: i % 2 ? [x, x] : x }));
      const kinds = [
        (s, n) => ({ ...s, guesses, last: { n, type: 'guess' } }), (s, n) => ({ ...s, wall, total: 16, last: { n, type: 'found', how: 'away', seat: 99 } }), (s, n) => ({ ...s, away: EVIL, quit: EVIL, last: { n, type: 'away', seat: EVIL } }),
        (s, n) => ({ ...s, away: many(true, 9000), quit: many(EVIL, 9000), last: { n, type: 'giveup' } }), (s, n) => ({ ...s, away: { 0: true }, quit: [0, 0, 1, 2, 5, -1, 1], last: { n, type: 'giveup' } }),
        ...bad.map((artist) => (s, n) => ({ ...s, artist, quit: [2, 1], phase: 'draw', d: 9, last: { n, type: 'pick' } })), ...bad.map((seat, i) => (s, n) => ({ ...s, phase: 'choose', wall: wall.slice(0, i), last: { n, type: 'missed', how: i % 2 ? 'away' : 'giveup', seat } })),
        (s, n) => ({ ...s, phase: 'over', total: 16, wall: wall.map((w) => ({ ...w, finders: [EVIL, 2, 1, 0], who: many(EVIL, 9000) })), last: { n, type: 'found' } }),
      ];
      t.send = (m, ...o) => { if (m?.t === 'view') good.set(JSON.stringify(o), [m, o]); return real(m, ...o); };
      window.forge = (k) => { for (const [m, o] of good.values()) real({ ...m, v: 1e6 + k, state: kinds[k](m.state, 1000 + k) }, ...o); return good.size; };
      return kinds.length;
    }, EVIL);
    await now.artist.evaluate(() => { const { api, state: s } = window.__mp; api.dispatch({ type: 'flame', d: s.d, id: 1 }); });
    await agree(seats, s.last.n + 2);
    for (let k = 0; k < count; k++) {
      assert.equal(await seats[0].evaluate((k) => window.forge(k), k), 2);
      for (const f of seats.slice(1)) {
        await f.waitForFunction((n) => window.__mp.state?.last?.n === n, 1000 + k, { timeout: 8000 });
        assert.deepEqual(await f.evaluate(() => [window.pwned ?? 0, document.querySelectorAll('img').length, document.querySelectorAll('.g-drawguess *').length < 4000, !!document.querySelector('.g-drawguess .dg-paper')]), [0, 0, true, true], `state ${k}`);
      }
    }
    await pause(3500);
    for (const f of seats.slice(1)) assert.deepEqual(await f.evaluate(() => [window.pwned ?? 0, document.querySelectorAll('img').length]), [0, 0]);
    await g.close();
  },

  async 'four: every page in turn has none of the drawings, and gets all of them from the others'() {
    const g = await pair({ width: 1100, height: 700 }, query({}, 'lacks'), { count: 4, names: ['Ana', 'Ben', 'Cem', 'Dia'] }), { seats } = g, prints = [];
    // Six drawings. During one after the other somebody else is not there, also the one whose page runs the room.
    for (let k = 0; k < 6; k++) {
      const s = await agree(seats), away = k < 4 ? (s.artist + 1 + (k % 3)) % 4 : null, now = await pick(seats, k % 2);
      await pen(now.artist, ring(300 + k * 100, 300, 60 + k * 20));
      const begun = await samePaper(seats, `drawing ${k + 1}`, '0:0');
      if (away !== null) await g.leave(away);
      await pen(now.artist, row(100, 600 + k * 20, 1100, 640), ring(800 - k * 70, 500, 90));
      const [finder] = seats.filter((f) => f && f !== now.artist);
      for (let seen = null, last = begun; seen !== last;) { last = seen; await pause(1200); seen = await samePaper(seats, `drawing ${k + 1}, the rest of it`, begun); prints[k] = seen; } // a page behind another one paints once a second
      await guess(finder, now.word);
      await agree(seats, s.last.n + 2);
      for (const f of seats.filter(Boolean)) await hung(f, k, 'lit');
      if (away !== null) { await g.enter(away, k % 2 === 0); await agree(seats, s.last.n + 2); }
    }
    for (const f of seats) await f.waitForSelector(id('dg-save'), { timeout: 15_000 });
    /** Every drawing is on every wall, and large it is what its artist drew, to the pixel. */
    const complete = async (note, who = seats) => {
      for (let k = 0; k < 6; k++) await sameFrame(who, k, note);
      for (const [i, f] of who.entries()) {
        if (!f) continue;
        const k = (i * 2 + note.length) % 6;
        await f.bringToFront();
        await f.evaluate((k) => document.querySelector(`[data-testid="dg-frame-${k}"]`).click(), k);
        await f.waitForSelector(`${id('dg-viewer')}[data-done="1"]`, { timeout: 15_000 });
        assert.equal(await print(f, '.g-drawguess .dg-large-art canvas'), prints[k], `${note}: drawing ${k + 1} on seat ${i}`);
        await f.press('body', 'Escape');
      }
    };
    await complete('the end of the match');
    // The exhibition: each of them comes back with an empty browser.
    for (let i = 0; i < 4; i++) { await g.leave(i); await g.enter(i, true); await agree(seats); await complete(`seat ${i} with an empty browser`); }
    // Only one of them still has the drawings, and that is somebody else every time. All others come back with nothing, at the same moment.
    for (let has = 0; has < 4; has++) {
      const others = [0, 1, 2, 3].filter((i) => i !== has);
      for (const i of others) await g.leave(i);
      await pause(300);
      await Promise.all(others.map((i) => g.enter(i, true)));
      await agree(seats);
      await complete(`only seat ${has} has them`);
    }
    await g.close();
  },

  async 'four: the last ones leave for good, and the exhibition opens with what is there'() {
    const g = await pair({ width: 1100, height: 700 }, query({}, 'leave'), { count: 4, names: ['Ana', 'Ben', 'Cem', 'Dia'] }), { seats } = g;
    const now = await pick(seats, 0), s = await agree(seats);
    await pen(now.artist, ring(600, 400, 200));
    await samePaper(seats, 'drawing', '0:0');
    const stay = [0, 1, 2, 3].filter((i) => i !== s.artist)[1];
    // Two of the guessers go. With the first press the artist and one guesser are left, and that one alone decides about giving up.
    const gone = [0, 1, 2, 3].filter((i) => i !== s.artist && i !== stay);
    for (const i of gone) await g.leave(i);
    for (let i = 0; i < 2; i++) await agree(seats);
    await seats[stay].click('[data-testid="go-on"]', { timeout: 40_000 });
    await agree(seats, s.last.n + 2);
    assert.equal((await agree(seats)).phase, 'draw');
    await g.leave(s.artist);
    const button = seats[stay].locator('[data-testid="go-on"]');
    await button.waitFor({ timeout: 40_000 });
    assert.match(await button.textContent(), /^End the game$/);
    await button.click();
    await seats[stay].waitForSelector(id('dg-save'), { timeout: 15_000 });
    assert.match(await seats[stay].textContent('[data-testid="result"]'), /The exhibition0 of 1 found/);
    assert.equal(await seats[stay].locator('.g-drawguess .dg-frame').count(), 1, 'no empty frames');
    assert.ok(inked(await print(seats[stay], `${id('dg-frame-0')} canvas`)) > 200);
    await snap(seats[stay], 'four-alone');
    await g.close();
  },

  async 'a refresh of either side and of both, in the middle of a line'() {
    const h = await harness(query({}, 'refresh')), { seats } = h;
    const now = await pick(seats, 0), a = (await agree(seats)).artist, g = 1 - a;
    const draw = (...strokes) => pen(seats[a], ...strokes);
    const down = (pts) => seats[a].evaluate((pts) => { const p = document.querySelector('[data-testid="dg-paper"]'), b = p.getBoundingClientRect(); pts.forEach(([x, y], i) => p.dispatchEvent(new PointerEvent(i ? 'pointermove' : 'pointerdown', { bubbles: true, cancelable: true, pointerId: 5, button: i ? -1 : 0, buttons: 1, clientX: b.x + x / 1200 * b.width, clientY: b.y + y / 900 * b.height }))); }, pts);
    const settled = () => seats[a].waitForFunction(() => document.querySelector('.g-drawguess .dg-paper').classList.contains('is-mine'));
    await draw(ring(400, 400, 150), row(100, 700, 1000, 760));
    let paper = await samePaper(seats, 'before');
    await guess(seats[g], 'before the refresh');
    await h.refresh(g);
    assert.equal(await samePaper(seats, 'guesser refreshed'), paper);
    await seats[g].waitForSelector(id('dg-guess-1'));
    await down(row(500, 100, 900, 300));                      // the artist's page goes away with the pen down
    await pause(120);
    await h.refresh(a);
    paper = await samePaper(seats, 'artist refreshed', paper);
    await settled();
    await pause(1700);
    await draw(row(100, 100, 300, 300));
    paper = await samePaper(seats, 'artist goes on', paper);
    await down(row(700, 500, 900, 700));
    await pause(900);
    await h.refresh(0, 1);
    paper = await samePaper(seats, 'both refreshed', '0:0');
    assert.ok(inked(paper) > 15000, `${paper} is most of the drawing`);
    await settled();
    await pause(1700);
    await click(seats[a], 'dg-undo');
    paper = await samePaper(seats, 'undo after a refresh', paper);
    await draw(row(900, 100, 1000, 300));
    await samePaper(seats, 'and on', paper);
    await find(seats, { guesser: seats[g], parts: now.parts });
    for (const f of seats) await hung(f, 0, 'lit');
    await h.close();
  },

  async 'a frame opened right after a refresh: the drawing appears in it, also when its ink comes late'() {
    const h = await harness(query({}, 'early')), { seats } = h, now = await pick(seats, 0), a = (await agree(seats)).artist, g = 1 - a;
    await pen(now.artist, ring(600, 400, 200), row(100, 800, 1100, 760));
    const paper = await samePaper(seats, 'drawing', '0:0'), large = '.g-drawguess .dg-large-art canvas';
    await find(seats, now);
    for (const f of seats) await hung(f, 0, 'lit');
    await pause(900);                                         // both pages have saved it
    const look = async (note, meanwhile = () => {}) => {
      const f = seats[g];
      await f.evaluate(() => document.querySelector('[data-testid="dg-frame-0"]').click());
      await meanwhile();
      let seen;
      for (let i = 0; i < 100; i++) { seen = await print(f, large); if (seen === paper) return; await pause(100); }
      assert.equal(seen, paper, note);
    };
    await h.refresh(g);
    await look('right after a refresh');
    await seats[g].waitForSelector(`${id('dg-viewer')}[data-done="1"]`, { timeout: 8000 });
    assert.equal(await print(seats[g], large), paper, 'and it stays');
    // Without its own copy the page needs the partner's, and that one is held up.
    await seats[g].evaluate((g) => { for (const k of Object.keys(localStorage)) if (k.startsWith(`mp:draw:${g}:`)) localStorage.removeItem(k); }, g);
    await seats[a].evaluate(() => {
      const { postMessage } = BroadcastChannel.prototype, held = [];
      BroadcastChannel.prototype.postMessage = function (m) { if (m.d?.p?.k === 'snap') held.push(() => postMessage.call(this, m)); else postMessage.call(this, m); };
      window.__release = () => { Object.assign(BroadcastChannel.prototype, { postMessage }); held.forEach((send) => send()); };
    });
    await h.refresh(g);
    assert.equal(await print(seats[g], `${id('dg-frame-0')} canvas`), '0:0', 'the ink is not there yet');
    await look('opened before the ink came', async () => { await pause(300); await seats[a].evaluate(() => window.__release()); });
    await h.close();
  },

  async 'a phone stops the graphics process: every drawing is still there'() {
    const own = await chromium.launch({ channel: 'chrome', headless: !flag('headed') }), cdp = await own.newBrowserCDPSession(); // the other scenarios would lose their canvases, too
    const p = await pair({ width: 390, height: 844, touch: true }, query({}, 'lost'), { on: own }), { seats } = p, large = '.g-drawguess .dg-large-art canvas';
    const middle = (k) => [220 + k * 150, 300 + (k % 3) * 120], frame = (k) => `${id(`dg-frame-${k}`)} canvas`;
    /** Soon the ring of drawing k is on that canvas, and the line below it, and nothing in between. */
    const shows = async (f, selector, k, note) => {
      const [x, y] = middle(k), want = 'true,true,true,false';
      let seen;
      for (let i = 0; i < 40; i++) {
        seen = await f.evaluate(([selector, at]) => { const n = document.querySelector(selector), c = n.getContext('2d'), s = n.width / 1200; return String(at.map(([x, y]) => c.getImageData(x * s, y * s, 1, 1).data[3] > 127)); }, [selector, [[x - 110, y], [x + 110, y], [600, 840], [x, y]]]);
        if (seen === want) return;
        await pause(250);
      }
      assert.equal(seen, want, note);
    };
    const wall = async (note) => { for (const [i, f] of seats.entries()) for (let k = 0; k < 6; k++) await shows(f, frame(k), k, `${note}: frame ${k + 1} of the ${i ? 'guest' : 'host'}`); };
    let now;
    for (let k = 0; k < 6; k++) {
      now = await pick(seats, 0);
      await pen(now.artist, ring(...middle(k), 110));
      if (k === 5) break;
      await pen(now.artist, row(100, 840, 1100, 840));
      await find(seats, now);
      for (const f of seats) await hung(f, k, 'lit');
    }
    await pause(600);
    // Nobody has read a canvas until here: Chrome moves those that are read to main memory, and there they are safe.
    // On the guest's side the browser never gives one back. It would also stop trying after 2.5 s.
    await seats[1].evaluate(() => addEventListener('contextlost', (e) => e.preventDefault(), true));
    await cdp.send('Browser.crashGpuProcess');
    await pen(now.artist, row(100, 840, 1100, 840));          // the pen goes on
    const lost = await Promise.all(seats.map((f) => f.waitForFunction(() => window.__lost, null, { timeout: 15_000 }).then((n) => n.jsonValue(), () => 0)));
    console.log(`      canvases lost: ${lost.join(' and ')}${lost.includes(0) ? ' (this Chrome does not keep them in the graphics process)' : ''}`);
    for (const [i, f] of seats.entries()) await shows(f, id('dg-ink'), 5, `the easel of the ${i ? 'guest' : 'host'}`);
    await find(seats, now);
    for (const f of seats) await f.waitForSelector('.g-drawguess[data-phase="show"]', { timeout: 15_000 });
    await snap(seats[1], 'phone-lost-canvases');
    await wall('the exhibition');

    // Again, with a frame open on one side. The canvas off screen, from which the frames are painted, comes back last: until then they get empty pictures from it.
    await seats[0].bringToFront();                            // behind another page it is painted once a second
    await seats[0].evaluate(() => document.querySelector('[data-testid="dg-frame-2"]').click());
    await seats[0].waitForSelector(`${id('dg-viewer')}[data-done="1"]`, { timeout: 20_000 });
    for (const f of seats) await f.evaluate(async () => {
      const all = [...window.__canvases], gone = new Set(all), type = CanvasRenderingContext2D.prototype, { putImageData, isContextLost } = type, { now } = performance;
      type.isContextLost = function () { return gone.has(this.canvas); };
      type.putImageData = function (...a) { if (!gone.has(this.canvas)) putImageData.apply(this, a); };
      performance.now = () => 0;                              // as if they were new: canvas.js does not replace those
      for (const c of all) { c.getContext('2d').reset(); c.dispatchEvent(new Event('contextlost')); }
      for (const here of [true, false]) {
        await new Promise((ok) => { setTimeout(ok, 500); });
        for (const c of all) if (c.isConnected === here) { gone.delete(c); c.dispatchEvent(new Event('contextrestored')); }
      }
      performance.now = now;
      Object.assign(type, { putImageData, isContextLost });
    });
    await shows(seats[0], large, 2, 'the large view');
    await click(seats[0], 'dg-viewer-close');
    await wall('lost at the exhibition');

    // A browser that does not tell: the page paints again when it is shown again.
    for (const f of seats) await f.evaluate(() => { for (const c of window.__canvases) c.getContext('2d').reset(); document.dispatchEvent(new Event('visibilitychange')); });
    await wall('back from the background');

    // A poster that was lost on the way is not saved as an empty picture, even if its canvas is back.
    let saved = 0;
    seats[0].on('download', () => { saved++; });
    await seats[0].evaluate(() => { const { toBlob } = HTMLCanvasElement.prototype; HTMLCanvasElement.prototype.toBlob = function (...a) { for (const e of ['contextlost', 'contextrestored']) this.dispatchEvent(new Event(e)); return toBlob.apply(this, a); }; });
    await click(seats[0], 'dg-save');
    await seats[0].getByText('The picture could not be saved').waitFor({ timeout: 30_000 });
    assert.equal(saved, 0);

    // Safari gives no context at all while a page uses too much memory for canvases. The other frames do not suffer, and that one gets its picture when there is room.
    await p.c.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      let frames = 0;
      HTMLCanvasElement.prototype.getContext = function (...a) { return this.width === 480 && ++frames === 3 ? null : getContext.apply(this, a); };
    });
    for (const f of seats) { await f.reload(); await f.waitForSelector('.g-drawguess[data-phase="show"]', { timeout: 20_000 }); }
    await wall('one canvas refused');
    await p.close();
    await own.close();
  },

  async 'every twist'() {
    const h = await harness(query({ drawings: '16', twists: 'always' }, 'twists'), { reducedMotion: 'reduce' }), { seats } = h, seen = new Set();
    const off = (f, t) => f.getAttribute(id(t), 'aria-disabled').then((v) => v === 'true');
    for (let i = 0; i < 10; i++) {
      const s = await agree(seats), { twist } = s, now = await pick(seats, i % 3), { artist, guesser } = now;
      seen.add(twist);
      assert.ok(await guesser.isVisible(id('dg-twist')) && await artist.isVisible(id('dg-twist')));
      const forbidden = { line: ['dg-fill', 'dg-eraser'], blind: ['dg-fill', 'dg-eraser'], ink: ['dg-fill'], dots: ['dg-fill'], big: ['dg-size-0', 'dg-size-1', 'dg-size-2'], rainbow: ['dg-colour-1', 'dg-colour-14'] }[twist] ?? [];
      for (const t of ['dg-fill', 'dg-eraser', 'dg-size-0', 'dg-size-3', 'dg-colour-1', 'dg-colour-14', 'dg-undo', 'dg-clear']) assert.equal(await off(artist, t), forbidden.includes(t), `${twist}: ${t}`);
      const ink = async (note) => samePaper(seats, `${twist}: ${note}`, '0:0');
      if (twist === 'line') {
        await pen(artist, row(200, 200, 400, 200), row(800, 600, 1000, 600));
        await ink('two strokes');
        assert.ok((await colours(guesser, [600, 400])).every(isInk), 'the pen never left the paper');
      } else if (twist === 'blind') {
        await pen(artist, ring(600, 450, 200));
        await ink('blind');
        assert.equal(await artist.$eval('.g-drawguess .dg-blind', (n) => getComputedStyle(n).visibility), 'visible');
        assert.equal(await guesser.$eval('.g-drawguess .dg-blind', (n) => getComputedStyle(n).visibility), 'hidden');
      } else if (twist === 'mirror') {
        await pen(artist, ring(250, 400, 120));
        await click(artist, 'dg-fill'); await click(artist, 'dg-colour-4'); await pen(artist, [[250, 400]]);
        const full = await ink('mirrored');
        assert.ok(await guesser.evaluate(() => { const c = document.querySelector('[data-testid="dg-ink"]'), d = new Uint32Array(c.getContext('2d').getImageData(0, 0, 1200, 900).data.buffer); let odd = 0; for (let y = 0; y < 900; y++) for (let x = 0; x < 600; x++) if ((d[y * 1200 + x] >>> 24 > 127) !== (d[y * 1200 + 1199 - x] >>> 24 > 127)) odd++; return odd < 60; }), 'both halves are the same');
        await click(artist, 'dg-undo');
        assert.deepEqual((await samePaper(seats, 'both fills undone', full), await colours(guesser, [250, 400], [950, 400])).map(isInk), [false, false]);
      } else if (twist === 'big') {
        await pen(artist, row(200, 450, 1000, 450));
        await ink('big');
        assert.ok((await colours(guesser, [600, 418], [600, 482])).every(isInk));
      } else if (twist === 'straight') {
        await pen(artist, [...row(200, 700, 600, 100), ...row(600, 100, 1000, 700)]);
        await ink('straight');
        assert.deepEqual((await colours(guesser, [600, 700], [600, 120])).map(isInk), [true, false]);
      } else if (twist === 'ink') {
        const level = (f) => f.$eval(id('dg-twist'), (n) => Number(getComputedStyle(n).getPropertyValue('--level')));
        await click(artist, 'dg-size-2');
        await pen(artist, [...row(100, 200, 1100, 200), ...row(1100, 400, 100, 400)]);
        await ink('until the bottle is empty');
        assert.deepEqual((await colours(guesser, [500, 200], [500, 400])).map(isInk), [true, false]);
        for (const f of seats) await f.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid="dg-twist"]')).getPropertyValue('--level')) < 0.03);
        await click(artist, 'dg-undo');
        await guesser.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid="dg-twist"]')).getPropertyValue('--level')) === 1);
        assert.equal(await level(artist), 1);
        await pen(artist, row(100, 200, 300, 200)); await ink('a little');
      } else if (twist === 'flip') {
        await pen(artist, ring(300, 300, 100));
        await ink('upside down');
        assert.deepEqual(await Promise.all([artist, guesser].map((f) => f.$eval('.g-drawguess .dg-sheet', (n) => getComputedStyle(n).rotate))), ['none', '180deg']);
      } else if (twist === 'dots') {
        await pen(artist, row(100, 450, 1100, 450, 60));
        await ink('dots');
        const line = (await colours(guesser, ...Array.from({ length: 200 }, (_, k) => [200 + k * 3, 450]))).map(isInk);
        assert.ok(line.filter((v, k) => v !== line[k - 1]).length > 20, 'dots, not a line');
      } else if (twist === 'wobble') {
        await pen(artist, row(100, 450, 1100, 450, 60));
        await ink('wobbly');
        const high = await guesser.evaluate(() => { const d = document.querySelector('[data-testid="dg-ink"]').getContext('2d').getImageData(300, 400, 600, 100).data; const rows = new Set(); for (let k = 3; k < d.length; k += 4) if (d[k] > 127) rows.add(Math.floor(k / 4 / 600)); return rows.size; });
        assert.ok(high > 26 && high < 48, `${high} rows`);
      } else if (twist === 'rainbow') {
        await pen(artist, row(100, 450, 1100, 450, 60));
        await ink('rainbow');
        assert.ok(new Set((await colours(guesser, ...Array.from({ length: 50 }, (_, k) => [150 + k * 18, 450]))).map((c) => c.join())).size >= 6);
      }
      await vocabulary(guesser);
      await snap(h.page, `twist-${twist}`);
      await find(seats, now);
      for (const f of [artist, guesser]) { assert.equal(await f.$eval('.g-drawguess .dg-sheet', (n) => getComputedStyle(n).rotate), 'none'); assert.equal(await f.$eval('.g-drawguess .dg-blind', (n) => getComputedStyle(n).visibility), 'hidden'); }
    }
    assert.deepEqual([...seen].sort(), [...TWISTS].sort());
    await h.close();
  },

  'every size of a desk: nothing overlaps, nothing is cut off': () => everySize([[1440, 900], [2560, 1440], [1280, 720], [1024, 768], [900, 620]], [[1280, 720]], []),
  'every size of a phone: nothing overlaps, nothing is cut off, the paper stays in view above the keyboard': () => everySize([[717, 854], [768, 1024], [390, 844], [360, 640], [844, 390], [667, 375]], [[390, 844], [360, 640]], [[390, 468], [360, 388], [360, 347]]),

  'three on every size of a desk': () => everySize([[1440, 900], [2560, 1440], [1280, 720], [1024, 768], [900, 620]], [[1280, 720]], [], 3),
  'four on every size of a phone: the paper is as large as for two, also above the keyboard': () => everySize([[717, 854], [768, 1024], [390, 844], [360, 640], [844, 390], [667, 375]], [[390, 844], [360, 640]], [[390, 468], [360, 388], [360, 347]], 4),

  async 'fingers on a phone: the paper is drawn on, not scrolled'() {
    const p = await pair({ width: 390, height: 844, touch: true }, query({}, 'touch')), { seats } = p, now = await pick(seats, 0), { artist } = now;
    await artist.bringToFront();
    const cdp = await p.c.newCDPSession(artist), b = await (await artist.waitForSelector(id('dg-paper'))).boundingBox(), at = (x, y) => ({ x: b.x + x / 1200 * b.width, y: b.y + y / 900 * b.height });
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ ...at(x, y), id: i })) });
    await touch('touchStart', [300, 100]);
    for (let i = 1; i <= 20; i++) await touch('touchMove', [300, 100 + i * 38]);
    await touch('touchMove', [300, 860], [900, 200]); // a second finger does nothing
    await touch('touchMove', [300, 860], [900, 700]);
    await touch('touchEnd');
    await seats[1].bringToFront();
    await samePaper(seats, 'touch', '0:0');
    assert.deepEqual((await colours(artist, [300, 200], [300, 800], [900, 450])).map(isInk), [true, true, false]);
    assert.deepEqual(await artist.evaluate(() => [scrollY, visualViewport.scale, document.scrollingElement.scrollTop]), [0, 1, 0]);
    await now.guesser.bringToFront();
    await now.guesser.tap(id('dg-input'));
    await now.guesser.keyboard.type(now.word);
    await now.guesser.tap(id('dg-send'));
    const s = await agree(seats);
    assert.equal(s.wall.length, 1);
    assert.equal(await now.guesser.evaluate(() => document.activeElement === document.querySelector('[data-testid="dg-input"]')), false, 'the keyboard goes away for the next artist');
    await p.close();
  },

  async 'a slow connection and a very long drawing: small messages, equal papers'() {
    const h = await harness(`${query({}, 'long')}&lag=150`), { seats } = h, now = await pick(seats, 1);
    for (let k = 0; k < 12; k++) await pen(now.artist, Array.from({ length: 900 }, (_, i) => [600 + (80 + k * 40 + 30 * Math.sin(i / 7)) * Math.cos(i / 60), 450 + (60 + k * 30 + 20 * Math.sin(i / 5)) * Math.sin(i / 60)]));
    const paper = await samePaper(seats, 'long drawing', '0:0');
    const g = 1 - (await agree(seats)).artist;
    await pause(900);
    await seats[g].evaluate((g) => { for (const k of Object.keys(localStorage)) if (k.startsWith(`mp:draw:${g}:`)) localStorage.removeItem(k); }, g); // the whole drawing has to come from the partner
    await h.refresh(g);
    assert.equal(await samePaper(seats, 'after a refresh', '0:0'), paper);
    const largest = await Promise.all(seats.map((f) => f.evaluate(() => window.__largest)));
    console.log(`      largest message: ${Math.max(...largest)} characters`);
    assert.ok(Math.max(...largest) > 9000 && Math.max(...largest) < 40_000);
    await find(seats, { ...now, guesser: seats[g] });
    for (const f of seats) await hung(f, 0, 'lit');
    await h.close();
  },

  async 'the timer ends a drawing'() {
    const h = await harness(query({ timer: '60' }, 'timer')), { seats } = h, now = await pick(seats, 0);
    await pen(now.artist, ring(600, 450, 200));
    for (const f of seats) assert.match(await f.textContent(id('dg-clock')), /^(1:00|5\d)$/);
    await pass(seats, 56_500);
    const s = await agree(seats, 2);
    assert.deepEqual([s.last.type, s.last.how, s.wall[0].lit], ['missed', 'time', false]);
    for (const f of seats) { assert.match(await f.textContent(id('dg-stamp')), /Time is up/); await vocabulary(f); }
    await h.close();
  },

  async 'the time runs out while the page that runs the room is asleep: everybody still sees how the drawing ended'() {
    const h = await harness(query({ timer: '60' }, 'asleep')), { seats } = h, now = await pick(seats, 0), { d } = await agree(seats);
    await pen(now.artist, ring(600, 450, 200));
    await seats[1].evaluate(() => { window.__came = []; window.__mp.session.on('state', (s, { initial }) => window.__came.push(`${s.last.type}${initial ? ', whole' : ''}`)); });
    // It wakes up a minute later and ends the drawing before anything else. It cannot know what the others have missed, so they get the whole match.
    await seats[0].evaluate((d) => { window.__skip += 60_000; window.__mp.api.dispatch({ type: 'time', d }); }, d);
    const s = await agree(seats, 2);
    assert.deepEqual([s.last.type, s.last.how, s.wall.length], ['missed', 'time', 1]);
    assert.ok((await seats[1].evaluate(() => window.__came)).includes('missed, whole'), 'the end came with the whole match');
    for (const f of seats) assert.match(await f.textContent(id('dg-stamp')), /Time is up/);
    await h.close();
  },
};

/** A match with the longest words, looked at from every seat: `sizes` in every phase, `found` with one part of two found, `keyboard` with half a phone. */
async function everySize(sizes, found, keyboard, count = 2) {
  // The longest silly card there is among the first ones, with the longest twist name.
  let seed = '', longest = 0;
  for (let i = 0; i < 3000; i++) { const s = setup({ seed: `size${i}`, options: { drawings: '16', twists: 'always' }, startingSeat: 0 }), n = lookup(s.cards[2]).text.length; if (s.twists[0] === 'straight' && n > longest) { longest = n; seed = `size${i}`; } }
  const p = await pair({ width: 1440, height: 900 }, query({ drawings: '16', twists: 'always', timer: '90' }, seed), { count, slow: count > 2 ? 10 : 1 }), { seats } = p, many = count > 2, tag = many ? `-of-${count}` : '', papers = {};
  const check = async (f, label) => {
    const r = await f.evaluate(() => {
      const root = document.querySelector('.g-drawguess'), home = root.getBoundingClientRect(), $ = (q) => root.querySelector(q), out = [];
      const shown = (n) => n && n.checkVisibility() && n.getBoundingClientRect().width > 0, name = (n) => n.dataset.testid ?? n.className, box = (n) => n.getBoundingClientRect();
      const inside = (n, slack = 1) => { const b = box(n); if (b.left < home.left - slack || b.right > home.right + slack || b.top < home.top - slack || b.bottom > home.bottom + slack) out.push(`${name(n)} leaves the screen: ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`); };
      const apart = (a, b) => { if (!shown(a) || !shown(b)) return; const p = box(a), q = box(b), x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (x > 3 && y > 3) out.push(`${name(a)} covers ${name(b)} by ${Math.round(x)} x ${Math.round(y)}`); };
      const whole = (n) => { if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2) out.push(`${name(n)} is cut off: ${n.scrollWidth}x${n.scrollHeight} in ${n.clientWidth}x${n.clientHeight}`); };
      if (document.scrollingElement.scrollHeight > innerHeight + 1 || document.scrollingElement.scrollWidth > innerWidth + 1) out.push('the page scrolls');
      const show = root.dataset.phase === 'show', paper = $('.dg-paper'), tray = $('.dg-tray'), head = $('.dg-head'), talk = $('.dg-talk'), low = home.height < 400;
      const buttons = [...root.querySelectorAll('button, input')].filter((n) => shown(n) && !n.closest('.dg-talk'));
      buttons.forEach((n) => inside(n));
      for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) if (!buttons[i].closest('.dg-form') || !buttons[j].closest('.dg-form')) apart(buttons[i], buttons[j]);
      root.querySelectorAll('.dg-card b, .dg-act:not(:has(.dg-votes:not([hidden]))), .dg-act-label, .dg-twist b, .dg-part b, .dg-who, .dg-sign b').forEach((n) => { if (shown(n)) whole(n); });
      root.querySelectorAll('.dg-bubble').forEach((n) => { if (shown(n) && n.clientHeight > n.clientWidth * 1.4) out.push(`"${n.textContent}" is ${n.clientWidth}x${n.clientHeight}`); });
      if (show) {
        const frames = [...root.querySelectorAll('.dg-frame')], words = frames.flatMap((n) => [...n.querySelectorAll('.dg-plate, .dg-said, .dg-found')]).filter(shown);
        frames.forEach((n) => { inside(n, 3); apart(n, $('[data-testid="result"]')); if (Math.abs(n.querySelector('canvas').offsetWidth - frames[0].querySelector('canvas').offsetWidth) > 1) out.push(`${name(n)} has another size`); });
        words.forEach((n) => { inside(n); if (n.scrollWidth > n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 2) out.push(`"${n.textContent}" is cut off`); });
        for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) apart(words[i], words[j]);
        root.querySelectorAll('.dg-said i:not(:first-child)').forEach((n) => { if (shown(n) && box(n).top < box(n.parentElement).bottom - 2) whole(n); }); // only the first one may be too long
        return { out, paper: 0 };
      }
      root.querySelectorAll('.dg-found, .dg-wish').forEach((n) => { if (shown(n)) { whole(n); if (n.matches('.dg-found')) inside(n); } });
      root.querySelectorAll('.dg-name').forEach((n) => { if (shown(n) && n.clientWidth < 30 && n.scrollWidth > n.clientWidth) out.push(`only ${n.clientWidth} px for the name "${n.textContent}"`); });
      const sign = $('.dg-sign');
      if (sign) {
        const text = sign.querySelector('b'), size = parseFloat(getComputedStyle(text).fontSize), off = box(sign).left + box(sign).width / 2 - box(paper).left - box(paper).width / 2;
        inside(sign); [...root.querySelectorAll('.dg-frame'), ...head.querySelectorAll('.dg-act')].forEach((n) => apart(sign, n)); if (!low) apart(sign, paper);
        if (root.dataset.phase === 'choose' && size < (home.width >= 900 && home.height > 470 ? 26 : 19)) out.push(`"${sign.textContent}" is only ${size} px high`);
        if (text.offsetTop < 0 || text.offsetTop + text.offsetHeight > sign.clientHeight || text.offsetLeft < 9 || text.offsetLeft + text.offsetWidth > sign.clientWidth - 9) out.push(`"${sign.textContent}" leaves its sign`);
        if (root.dataset.phase === 'choose' && !root.dataset.tight && Math.abs(off) > 2) out.push(`the sign hangs ${off} px beside the middle`);
      }
      [paper, tray, talk].forEach((n) => inside(n)); apart(paper, tray); apart(paper, talk); apart(tray, talk); if (!low) apart(head, paper);
      const line = [...head.querySelectorAll('.dg-twist, .dg-status > *, .dg-clock, .dg-act')].filter(shown);
      line.forEach((n) => inside(n)); for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length; j++) if (!line[i].contains(line[j])) apart(line[i], line[j]);
      const b = box(paper);
      if (Math.abs(b.width / b.height - 4 / 3) > 0.02) out.push(`the paper is ${b.width}x${b.height}`);
      return { out, paper: Math.round(b.width * b.height / home.width / home.height * 100), wide: Math.round(b.width), talk: Math.round(box(talk).height) };
    });
    assert.deepEqual(r.out, [], label);
    return r;
  };
  const all = async (label, list = sizes) => { for (const [w, h] of list) for (const [i, f] of seats.entries()) { await f.setViewportSize({ width: w, height: h }); await f.waitForFunction(([w]) => Math.round(document.querySelector('.g-drawguess').getBoundingClientRect().width) === w, [w]); await f.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); })); await still(f); const r = await check(f, `${w}x${h}, seat ${i}, ${label}`); if (label === 'drawing' && i < 2) papers[`${w}x${h}`] = [...(papers[`${w}x${h}`] ?? []), r.wide]; if (label === 'drawing' && !i) console.log(`      ${w}x${h}: paper ${r.wide} px wide, ${r.paper}% of the screen`); if (shots) await snap(f, `${w}x${h}-${label.replace(/\W+/g, '-')}-${i}${tag}`); } };
  for (const f of seats) await still(f);
  await all('choosing');
  const now = await pick(seats, 2);
  await pen(now.artist, ring(600, 450, 200));
  for (const [k, text] of ['is that a very angry sandwich with extremely long legs, or not', 'moon', 'two words'].entries()) { await guess(now.guessers[k % now.guessers.length], text); await agree(seats, 2 + k); }
  if (many) for (const f of now.guessers.slice(0, -1)) { const { last } = await agree(seats); await click(f, 'dg-give-up'); await agree(seats, last.n + 1); }
  for (const f of seats) await still(f);
  await all('drawing');
  const asked = (await agree(seats)).last.n;
  await guess(now.guesser, now.parts[0]);
  await agree(seats, asked + 1);
  for (const f of seats) await still(f);
  await all('one part found', found);
  // While typing on a phone the paper, the line and the last guess are visible together.
  await all('low', keyboard);
  for (const [w, h] of keyboard) { await now.guesser.setViewportSize({ width: w, height: h }); await now.guesser.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); })); const r = await check(now.guesser, `${w}x${h} with a keyboard`); console.log(`      ${w}x${h} with a keyboard: paper ${r.wide} px wide`); papers[`${w}x${h}`] = [0, r.wide]; assert.ok(r.wide >= 240 && r.talk >= 30, JSON.stringify(r)); await snap(now.guesser, `${w}x${h}-keyboard${tag}`); }
  if (many) { // the paper is not a pixel smaller than for two, for whoever draws and for whoever guesses
    const two = await pair({ width: 1440, height: 900 }, query({ drawings: '16', twists: 'always', timer: '90' }, seed), { slow: 10 }), of = two.seats, wide = (f) => f.$eval(id('dg-paper'), (n) => Math.round(n.getBoundingClientRect().width));
    const { artist, guesser } = await pick(of, 0);
    for (const [size, mine] of Object.entries(papers)) {
      const [width, height] = size.split('x').map(Number), theirs = [];
      for (const f of [artist, guesser]) { await f.setViewportSize({ width, height }); await f.waitForFunction((w) => Math.round(document.querySelector('.g-drawguess').getBoundingClientRect().width) === w, width); await pause(80); theirs.push(await wide(f)); }
      assert.deepEqual([mine[0] || theirs[0], mine[1]], theirs, `the paper at ${size}`);
    }
    await two.close();
  }
  // Then the one with the long name chooses and draws.
  for (const f of seats) await f.setViewportSize({ width: 1440, height: 900 });
  await guess(now.guesser, now.parts[1]);
  for (const f of seats) await hung(f, 0, 'lit');
  await all('the other one chooses', found);
  await pick(seats, 2);
  await all('the other one draws', found);
  for (const f of seats) await f.setViewportSize({ width: 1440, height: 900 });
  // The rest of the match without the UI.
  for (let i = 0; i < 40; i++) {
    const s = await agree(seats);
    if (s.phase === 'over') break;
    const artist = await state(seats[s.artist]), guessers = seats.filter((_, k) => k !== s.artist), [f, a] = s.phase === 'choose' ? [seats[s.artist], { type: 'pick', deal: artist.deal, card: i % 3 }] : [guessers[i % guessers.length], { type: i % 5 ? 'guess' : 'giveup', d: s.d, text: artist.word }];
    if (s.phase === 'draw' && s.guesses.length === 0) for (const [k, text] of ['a completely wrong idea', 'maybe a boat', 'zebra crossing'].entries()) await guessers[k % guessers.length].evaluate(([d, text]) => window.__mp.api.dispatch({ type: 'guess', d, text }), [s.d, text]);
    if (a.type === 'guess' && artist.parts.length > 1 && many) await guessers[(i + 1) % guessers.length].evaluate((a) => window.__mp.api.dispatch(a), { ...a, text: artist.parts[0].text }); // two of them find it
    for (const g of a.type === 'giveup' ? guessers : [f]) await g.evaluate((a) => window.__mp.api.dispatch(a), a);
    await agree(seats, s.last.n + 1);
  }
  for (const f of seats) { await f.bringToFront(); await f.waitForSelector(id('dg-save'), { timeout: 15000 }); }
  await pause(1000);
  const visitor = seats.at(many ? -1 : 0);
  for (const [w, h] of sizes) { await visitor.setViewportSize({ width: w, height: h }); await visitor.bringToFront(); await pause(1000); await check(visitor, `${w}x${h}, exhibition`); await snap(visitor, `${w}x${h}-exhibition${tag}`); }
  await p.close();
}

let failed = 0;
const todo = onlyNamed(Object.entries(scenarios), only);
async function worker() {
  for (let next; (next = todo.shift());) {
    const [name, run] = next, at = Date.now();
    try { await run(); console.log(`ok  ${name}  (${((Date.now() - at) / 1000).toFixed(1)} s)`); } catch (err) {
      failed++;
      console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 16).join('\n      ')}`);
      if (shots) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${shots}/fail-${i}.png` }).catch(() => {});
    }
  }
}
await Promise.all([worker(), worker(), worker()]);
for (const p of new Set(problems)) console.log(`problem: ${p}`);
await browser.close();
server.close();
console.log(failed || problems.length ? `drawguess e2e FAILED` : `drawguess e2e passed in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(failed || problems.length ? 1 : 0);
