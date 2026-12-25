// Plays Better Halves through the real page on both seats: node tests/e2e/halves.mjs [part ...] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { decide } from '../../dev/halves-bots.mjs';
import { startServer } from '../../dev/serve.mjs';
import { createRng } from '../../js/core/rng.js';
import { FIGHTS, LINE, STOP_MS, enemyOf, kindOf, lineOf, reduce, setup } from '../../js/games/halves/logic.js';
import { BOSSES } from '../../js/games/halves/packs.js';

const PORT = Number(process.env.HALVES_PORT ?? 5250), SPEED = 12, PATIENCE = 60_000; // a busy PC takes its time
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`)), filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const READY = { type: 'ready', on: true };

// ---------------------------------------------------------------- opening it

/** Runs in both pages: a fast playback, and a comparison of what it led to with what the rules say. */
const prepare = (speed) => {
  window.__drift = [];
  window.__played = 0;
  try { // the host keeps the match in its storage and looks there when its page loads: see put()
    const wanted = localStorage.getItem('test:state'), key = wanted && new URLSearchParams(location.search).get('role') === 'host' && Object.keys(localStorage).find((k) => k.startsWith('mp:room:'));
    if (key) { const saved = JSON.parse(localStorage.getItem(key)); saved.match.state = JSON.parse(wanted); localStorage.setItem(key, JSON.stringify(saved)); localStorage.removeItem('test:state'); }
  } catch { /* no storage, no match */ }
  const wait = setInterval(() => {
    if (!window.__mp) return;
    clearInterval(wait);
    window.__mp.speed = speed;
    window.__mp.audit = (shown, rules) => {
      const seen = (lines) => JSON.stringify(lines.map((line) => line.map(({ u, head, body, hp, atk, n, guard }) => [u, head, body, hp, atk, n, guard])));
      window.__played++;
      if (seen(shown) !== seen(rules)) window.__drift.push(`shown ${seen(shown)}\n   rules ${seen(rules)}`);
    };
  }, 5);
};

/** Both players side by side, each at the size of their own screen. */
async function open(t, { seed = '2', sizes = [[1280, 800], [1280, 800]], touch = false, calm = false, speed = SPEED } = {}) {
  const [[w, h], [gw, gh]] = sizes, context = await t.browser.newContext({ viewport: { width: w + gw + 30, height: Math.max(h, gh) + 60 }, hasTouch: touch, reducedMotion: calm ? 'reduce' : 'no-preference' });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  const page = await context.newPage();
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) t.problems.push(`console: ${m.text()}`); });
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=halves&seed=${seed}`);
  const g = { page, touch, seats: [page.frame('host'), page.frame('guest')], size: (seat, width, height) => page.evaluate(([id, x, y]) => Object.assign(document.getElementById(id).style, { flex: `0 0 ${x}px`, width: `${x}px`, height: `${y}px`, border: '0' }), [seat ? 'guest' : 'host', width, height]) };
  await g.size(0, w, h);
  await g.size(1, gw, gh);
  t.games.push(g);
  await both(g);
  return g;
}
const stateOf = (seat) => seat.evaluate(() => window.__mp?.state ?? null).catch(() => null);
/** Waits until both have the same state after action number `atLeast`. */
async function both(g, atLeast = 0) {
  for (const end = Date.now() + PATIENCE; ; await pause(20)) {
    const [a, b] = await Promise.all(g.seats.map(stateOf));
    if (a && b && a.last.n >= atLeast && JSON.stringify(a) === JSON.stringify(b)) return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
  }
}
const phase = (seat) => seat.evaluate(() => document.querySelector('.g-halves')?.dataset.phase ?? null);
/** Their playback is through, and this is what they see. */
const sees = (seat, wanted) => seat.waitForFunction((p) => document.querySelector('.g-halves')?.dataset.phase === p, wanted, { timeout: PATIENCE });
const id = (seat, name) => seat.locator(`.g-halves [data-testid="${name}"]`);
/** A click on something that is not possible now, so Playwright would wait for it. */
const tryIt = (g, seat, name) => id(g.seats[seat], name).click({ force: true, timeout: PATIENCE });
const press = (g, seat, name) => (g.touch ? id(g.seats[seat], name).tap({ timeout: PATIENCE }) : id(g.seats[seat], name).click({ timeout: PATIENCE }));
const reload = async (g, seat) => { await g.seats[seat].evaluate(() => { window.__old = true; location.reload(); }).catch(() => {}); await g.seats[seat].waitForFunction(() => !window.__old && window.__mp?.state && document.querySelector('.g-halves'), null, { timeout: PATIENCE }); };
/** Puts a state on the table: the host loads it from its storage, as after a reload. */
async function put(g, state) {
  await g.seats[0].evaluate((s) => localStorage.setItem('test:state', JSON.stringify(s)), state);
  await reload(g, 0);
  for (const end = Date.now() + PATIENCE; ; await pause(30)) {
    const all = await Promise.all(g.seats.map(stateOf));
    if (all.every((s) => s?.seed === state.seed && s.k >= state.k)) break;
    if (Date.now() > end) assert.fail('the state did not get to both');
  }
  for (const seat of g.seats) await sees(seat, state.phase);
}
const snap = async (g, seat, name) => { if (shots) { await pause(500); await g.page.locator(seat ? '#guest' : '#host').screenshot({ path: `${shots}/${name}.png` }); } };

// ---------------------------------------------------------------- playing

/** One action of a bot, by clicking. */
async function move(g, seat, a) {
  const s = await both(g), kind = kindOf(s, seat), size = lineOf(s).length, spot = (i) => (s.phase === 'stop' ? `ours-${i}` : i < size ? `ours-${i + 1}` : `spare-${kind}-${i}`);
  if (a.type === 'swap') { await press(g, seat, spot(a.a)); await press(g, seat, spot(a.b)); }
  if (a.type === 'pick') await press(g, seat, `pick-${a.i}`);
  if (a.type === 'take') await press(g, seat, `theirs-${a.i + 1}`);
  await both(g, s.last.n + 1);
}
/** Both press Ready, and both see what comes next. */
async function goOn(g) {
  const { k } = await both(g);
  for (const seat of [0, 1]) await press(g, seat, 'ready');
  await g.seats[0].waitForFunction((x) => window.__mp.state.k !== x, k, { timeout: PATIENCE });
  const s = await both(g);
  for (const seat of g.seats) await sees(seat, s.phase);
  return both(g);
}
/** Two bots play on by clicking. `each` looks at every decision before they touch it, and ends it by returning true. */
async function playOn(g, { looks, rng = createRng('e2e'), each = async () => false }) {
  for (let i = 0; i < 80; i++) {
    let s = await both(g);
    if (await each(s) || s.phase === 'over') return s;
    s = await both(g);
    for (const [seat, action] of decide(s, { rng, looks })) await move(g, seat, action);
    await goOn(g);
  }
  throw new Error('the run does not end');
}
/** The first state in runs of the bots that fits, without a page. */
function find(want, { looks = 0, name = 'find' } = {}) {
  for (let i = 0; i < 600; i++) {
    const rng = createRng(`${name} ${i}`);
    let s = setup({ seed: `${name} ${i}`, startingSeat: 0 });
    for (let now = 0; ; now += 60_000) {
      if (want(s)) return s;
      if (s.phase === 'over') break;
      for (const [seat, a] of [...decide(s, { rng, looks }), [0, READY], [1, READY]]) s = reduce(s, { ...a, k: s.k }, { seat, now });
    }
  }
  throw new Error('there is no such state');
}

/** Runs in the page: what cannot be read or used at this size. */
const wrong = () => {
  const root = document.querySelector('.g-halves'), r = root.getBoundingClientRect(), bad = [], page = document.scrollingElement, box = (n) => n.getBoundingClientRect();
  const say = (n) => `${n.dataset.testid ?? n.className} "${n.textContent.trim().slice(0, 40)}"`, seen = (n) => n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && box(n).width > 0;
  const cross = (a, b, by) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > by && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > by;
  if (page.scrollHeight > innerHeight + 1 || page.scrollWidth > innerWidth + 1) bad.push('the page scrolls');
  for (const n of root.querySelectorAll('button, .hv-words, .hv-num, .hv-note, .hv-story, .hv-chip, .hv-tag, .hv-verdict, .hv-halt, .hv-hearts')) {
    if (!seen(n)) continue;
    const b = box(n);
    if (b.left < r.left - 3 || b.right > r.right + 3 || b.top < r.top - 3 || b.bottom > r.bottom + 3) bad.push(`out of the page: ${say(n)}`);
    if (n.matches('button') && (b.width < 39.5 || b.height < 39.5)) bad.push(`${Math.round(b.width)} × ${Math.round(b.height)} is too small to tap: ${say(n)}`);
    if (n.matches('.hv-note, .hv-story') && n.scrollHeight > n.clientHeight + 2) bad.push(`the text is cut: ${say(n)}`);
  }
  for (const n of root.querySelectorAll('.hv-table .hv-beast:not(.is-front) .hv-words')) { // the words stay on their card
    const lines = [...n.children].filter(seen), home = box(n.parentElement);
    if (lines.length && (box(lines[0]).top < home.top - 1.5 || box(lines.at(-1)).bottom > home.bottom + 1.5)) bad.push(`higher than its card: ${say(n.parentElement)}`);
    if (lines.some((line) => box(line).left < home.left - 1.5 || box(line).right > home.right + 1.5)) bad.push(`wider than its card: ${say(n.parentElement)}`);
  }
  const below = [...root.querySelectorAll('.hv-table .hv-beast:not(.is-front) .hv-words, .hv-foot, .hv-spare, .hv-verdict')].filter(seen);
  for (const a of root.querySelectorAll('.hv-table .is-front .hv-words')) for (const b of below) if (seen(a) && cross(box(a), box(b), 3)) bad.push(`${say(a.parentElement)} covers ${say(b)}`);
  return bad;
};
/** Gives the game this much room, and waits until the page has been drawn a few times: on a busy PC that takes longer than a moment. */
async function room(g, seat, w, h) {
  await g.size(seat, w, h);
  await g.seats[seat].evaluate(async () => { for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame); });
}
/** What is wrong and stays wrong. Something may still be on its way, so it gets three seconds. */
async function lasting(seat) {
  for (const end = Date.now() + 3000; ; await pause(100)) { const found = await seat.evaluate(wrong); if (!found.length || Date.now() > end) return found; }
}
const usable = async (seat, where) => assert.deepEqual(await lasting(seat), [], where);

// ---------------------------------------------------------------- every screen in every size

const SIZES = [[360, 640], [390, 844], [412, 732], [684, 640], [768, 1024], [1024, 640], [1366, 640], [1280, 720], [1920, 1080], [2560, 1440]];
const many = (s, n) => lineOf(s).length >= n, waits = (s) => s.heads.length + s.bodies.length - 2 * lineOf(s).length, whole = (line) => line.filter((x) => x.head !== 'chick').length;
/** The fullest table for each decision. */
const FULL = {
  pick: () => find((s) => s.phase === 'pick' && s.results.length === 2 && many(s, 4), { looks: 20 }),
  plan: () => find((s) => s.phase === 'plan' && s.results.length >= 3 && many(s, 4) && waits(s) > 0 && enemyOf(s).length === LINE, { looks: 20 }),
  'plan with all that there can be': () => {
    const s = find((x) => x.phase === 'plan' && x.results.length === FIGHTS - 1 && many(x, 5), { looks: 20 });
    const all = (kind) => [...s[kind], ...s.pool[kind].filter((id) => !s[kind].some((h) => h.id === id)).map((id) => ({ id, lv: 1 }))].slice(0, 7); // three to begin with, and one from each fight
    return { ...s, heads: all('heads'), bodies: all('bodies') };
  },
  stop: () => find((s) => s.phase === 'stop' && s.fight.lines[0].length >= 4 && s.fight.lines[1].length >= 4, { looks: 20 }),
  'stop with chicks behind five': () => find((s) => s.phase === 'stop' && s.fight.lines.some((line) => whole(line) === LINE && line.length > LINE), { looks: 20 }),
  loot: () => find((s) => s.phase === 'loot' && s.fight.end === 'won' && many(s, 4) && enemyOf(s).length === LINE, { looks: 20 }),
  over: () => find((s) => s.phase === 'over' && !s.won && many(s, 4), { looks: 20 }),
};
async function allSizes(t, name) {
  const state = FULL[name](), g = await open(t, { sizes: [[1280, 800], [360, 640]], speed: 1 }), found = [];
  await put(g, state.phase === 'stop' ? { ...state, stop: { ...state.stop, here: [false, false], until: Date.now() + 200_000 } } : state);
  if (name === 'over') await g.seats[0].waitForSelector('.result-wrap', { timeout: PATIENCE });
  for (const [w, h] of SIZES) {
    await g.page.setViewportSize({ width: w + 400, height: Math.max(h, 640) + 60 });
    await room(g, 0, w, h);
    for (const text of await lasting(g.seats[0])) found.push(`${w} × ${h}: ${text}`);
    await snap(g, 0, `${name.replaceAll(' ', '-')}-${w}x${h}`);
  }
  assert.deepEqual(found, []);
}

/** Where everything is and what it says. Runs in the page. */
const picture = () => [...document.querySelectorAll('.g-halves :is(.hv-beast, .hv-words, .hv-num, .hv-tag, .hv-half, .hv-note, .hv-halt, .hv-verdict, .hv-stop, .hv-pack, .hv-chip, .hv-ready)')]
  .filter((n) => n.checkVisibility({ checkVisibilityCSS: true })).map((n) => { const b = n.getBoundingClientRect(); return `${n.dataset.testid ?? n.className.split(' ').slice(0, 2).join('.')} ${[b.left, b.top, b.width, b.height].map(Math.round)} ${n.innerText.replace(/\s+/g, ' ')}`; });
/** The area of the game changes its size, as when a chat opens beside it. Then everything has to stand as on a page that has always had this size. */
async function resized(t, name) {
  const g = await open(t, { sizes: [[1280, 800], [360, 640]] }), [ana] = g.seats, state = FULL[name](), live = state.fight?.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u);
  await put(g, name === 'stop' ? { ...state, stop: { swaps: [[live[0], live[1]], null], here: [true, true], until: Date.now() + 300_000 } } : state);
  for (const [w, h] of [[940, 800], [684, 640], [1024, 640], [360, 640], [1280, 800]]) { // the second and the fourth are narrow, so the page changes its shape back and forth
    await room(g, 0, w, h);
    await usable(ana, `${w} × ${h}`);
    await pause(400);
    const after = await ana.evaluate(picture);
    await reload(g, 0);
    await sees(ana, state.phase);
    await pause(400);
    const fresh = await ana.evaluate(picture), odd = after.flatMap((x, i) => (x === fresh[i] || x.startsWith('halt') ? [] : [`${x}   but on a fresh page   ${fresh[i]}`])); // the clock in 'halt' goes on
    assert.deepEqual([odd, after.length], [[], fresh.length], `${w} × ${h}`);
  }
}

// ---------------------------------------------------------------- the parts

const parts = {
  async 'run: a whole run by clicking, a reload of each page in the middle, and a rematch'(t) {
    const g = await open(t, { seed: '1' }), seen = new Set(), reloaded = new Set();
    const end = await playOn(g, { looks: 12, each: async (s) => {
      if (!seen.has(s.phase)) { seen.add(s.phase); await snap(g, 0, `run-${s.phase}`); await usable(g.seats[0], s.phase); }
      const seat = s.phase === 'plan' && s.results.length === 1 ? 1 : s.phase === 'loot' && s.results.length === 2 ? 0 : null;
      if (seat === null || reloaded.has(seat)) return false;
      reloaded.add(seat);
      await reload(g, seat);
      await sees(g.seats[seat], s.phase);
      assert.deepEqual(await both(g), s, 'a reload changes nothing');
      return false;
    } });
    assert.deepEqual([...seen].sort(), ['loot', 'over', 'pick', 'plan', 'stop']);
    assert.equal(reloaded.size, 2);
    assert.equal(end.won, true, 'the bots win this seed');
    for (const seat of g.seats) {
      const text = await seat.locator('.result-wrap').innerText({ timeout: PATIENCE });
      assert.ok(text.includes(`You beat the ${BOSSES[end.boss].name}`) && text.includes(`${end.hearts} of 3 hearts left`), text);
    }
    await snap(g, 1, 'run-over-guest');
    assert.equal(await id(g.seats[0], 'chip-me').innerText().then((x) => x.includes('Heads')), true);
    await g.seats[1].locator('.result-wrap').getByRole('button', { name: 'Play again' }).click();
    for (const seat of g.seats) await seat.waitForFunction(() => window.__mp.state?.last.n === 0 && window.__mp.state.first === 1, null, { timeout: PATIENCE });
    for (const seat of g.seats) await sees(seat, 'pick');
    assert.equal(await id(g.seats[0], 'chip-me').innerText().then((x) => x.includes('Bodies')), true, 'in the rematch the jobs are swapped');
  },

  async 'phone: a whole run on two phones, by tapping'(t) {
    const g = await open(t, { seed: '4', sizes: [[360, 640], [360, 640]], touch: true }), found = new Set();
    const end = await playOn(g, { looks: 12, each: async (s) => { for (const seat of g.seats) for (const w of await lasting(seat)) found.add(`${s.phase}, fight ${s.results.length + 1}: ${w}`); return false; } });
    assert.deepEqual([...found], []);
    for (const seat of g.seats) assert.match(await seat.locator('.result-wrap').innerText({ timeout: PATIENCE }), /The run is over\s+You got as far as/);
    assert.equal(end.won, false, 'the bots lose this seed');
  },

  async 'plan: I see what my partner does, Ready can be taken back, and what is not allowed is refused'(t) {
    const g = await open(t), [ana, ben] = g.seats;
    await press(g, 0, 'pick-1');
    let s = await both(g, 1);
    await tryIt(g, 1, 'pick-1');
    await pause(400);
    assert.deepEqual((await both(g)).picks, s.picks, 'the pack of the other one is taken');
    await tryIt(g, 1, 'ready');
    await pause(400);
    assert.deepEqual((await both(g)).ready, [false, false], 'no Ready without a pick');
    await press(g, 1, 'pick-2');
    await both(g, 2);
    s = await goOn(g);
    const heads = s.heads.map((x) => x.id);
    await press(g, 0, 'ours-1');
    await ben.waitForSelector('.g-halves [data-testid="ours-1"].lift-heads', { timeout: PATIENCE }); // Ben sees what Ana holds
    await press(g, 0, 'ours-3');
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.heads.map((x) => x.id), [heads[2], heads[1], heads[0]]);
    await press(g, 0, 'ready');
    s = await both(g, s.last.n + 1);
    await ben.waitForSelector('.g-halves [data-testid="chip-other"].is-ready', { timeout: PATIENCE });
    assert.equal(await id(ana, 'ready').innerText(), 'Take back');
    await press(g, 0, 'ready');
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.ready, [false, false]);
    await press(g, 1, 'theirs-1'); // only a look
    assert.match(await id(ben, 'note').innerText(), /attack.*health/s);
    assert.equal((await both(g)).last.n, s.last.n);
    // By dragging: Ben moves a body from the front to the second place.
    const at = async (name) => { const b = await id(ben, name).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 3]; }, [x, y] = await at('ours-1'), [tx, ty] = await at('ours-2'), bodies = s.bodies.map((h) => h.id);
    await id(ben, 'ours-3').evaluate((node) => addEventListener('pointerup', () => node.click(), { once: true })); // as Enter does it, in the moment the drag ends
    await g.page.mouse.move(x, y); await g.page.mouse.down(); await g.page.mouse.move((x + tx) / 2, (y + ty) / 2, { steps: 5 }); await g.page.mouse.move(tx, ty, { steps: 5 }); await g.page.mouse.up();
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.bodies.map((h) => h.id).slice(0, 2), [bodies[1], bodies[0]]);
    assert.equal(await id(ben, 'ours-3').getAttribute('aria-pressed'), 'true', 'a key counts right after a drag, too');
    await press(g, 1, 'ours-3');
    assert.equal(await id(ben, 'ours-3').getAttribute('aria-pressed'), 'false');
    // The boss can be looked at from here, and Escape closes it.
    await press(g, 0, 'boss');
    await id(ana, 'peek').waitFor({ state: 'visible' });
    assert.equal(await ana.locator('.g-halves .hv-peek .hv-beast').count(), BOSSES[s.boss].line.length);
    await snap(g, 0, 'peek');
    await ana.locator('body').press('Escape');
    await id(ana, 'peek').waitFor({ state: 'hidden' });
  },

  async 'stop: one swap each, undo, both see it, and after 20 seconds it goes on by itself'(t) {
    const s0 = find((s) => s.phase === 'stop' && s.fight.lines[0].filter((x) => x.head !== 'chick').length >= 3, { looks: 6 }), g = await open(t);
    await put(g, { ...s0, stop: { swaps: [null, null], here: [false, false], until: Date.now() + 90_000 } });
    const began = Date.now(), live = s0.fight.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u), k = s0.k;
    let s = await both(g, s0.last.n + 2); // both have said that they are here
    assert.deepEqual(s.stop.here, [true, true]);
    assert.ok(s.stop.until <= Date.now() + STOP_MS);
    await press(g, 0, `ours-${live[0]}`); await press(g, 0, `ours-${live[1]}`);
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.stop.swaps[0], [live[0], live[1]]);
    assert.match(await id(g.seats[1], 'swap-other').innerText(), /swapped/);
    for (const seat of g.seats) assert.equal(await seat.locator('.g-halves [data-testid^="ours-"] .is-fresh, .g-halves [data-testid^="ours-"].is-woken').count(), [live[0], live[1]].filter((u) => { const at = s.fight.lines[0].find((x) => x.u === (u === live[0] ? live[1] : live[0])); return (s.first === 0 ? at.n : s.fight.lines[0].find((x) => x.u === u).n) < 3; }).length, 'those who react at once are marked');
    await snap(g, 0, 'stop');
    await press(g, 0, 'undo');
    s = await both(g, s.last.n + 1);
    assert.equal(s.stop.swaps[0], null);
    await press(g, 1, `ours-${live[1]}`); await press(g, 1, `ours-${live[2]}`);
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.stop.swaps[1], [live[1], live[2]]);
    const first = Number(await id(g.seats[0], 'clock').innerText());
    assert.ok(first > 0 && first <= 20, `the clock says ${first}`);
    await g.seats[0].waitForFunction((x) => window.__mp.state.k !== x, k, { timeout: PATIENCE });
    const took = (Date.now() - began) / 1000;
    assert.ok(took > 15 && took < 40, `it went on after ${took.toFixed(1)} s`);
    s = await both(g);
    assert.equal(s.fight.part, 2);
    for (const seat of g.seats) await sees(seat, s.phase);
  },

  async 'watch: I can skip or watch at double speed, and nobody waits for the playback of the other'(t) {
    const g = await open(t, { speed: 0.5 }), [ana, ben] = g.seats, s0 = find((s) => s.phase === 'plan' && s.results.length === 1, { looks: 12 });
    await put(g, s0);
    for (const seat of [0, 1]) await press(g, seat, 'ready');
    for (const seat of g.seats) await sees(seat, 'fight');
    await press(g, 1, 'speed-2');
    assert.deepEqual([await id(ben, 'speed-2').getAttribute('aria-pressed'), await id(ana, 'speed-2').getAttribute('aria-pressed')], ['true', 'false']);
    await id(ana, 'theirs-1').focus(); // every animal explains itself during a fight as well
    await press(g, 0, 'skip');
    const s = await both(g);
    await sees(ana, s.phase);
    assert.equal(await phase(ben), 'fight', 'Ben still watches');
    if (s.phase === 'stop') { const live = s.fight.lines[0].filter((x) => x.head !== 'chick').map((x) => x.u); await press(g, 0, `ours-${live[0]}`); await press(g, 0, `ours-${live[1]}`); } else if (s.fight.end === 'won') await press(g, 0, 'theirs-1');
    if (s.phase === 'stop' || s.fight.end === 'won') await ana.waitForFunction((n) => window.__mp.state.last.n > n, s.last.n, { timeout: PATIENCE });
    assert.equal(await phase(ben), 'fight', 'Ana could decide meanwhile');
    await press(g, 1, 'skip');
    await sees(ben, s.phase);
    for (const seat of g.seats) await usable(seat);
  },

  async 'keys: everything works without a mouse, and the focus is visible'(t) {
    const g = await open(t), [ana, ben] = g.seats, key = async (seat, name, k = 'Enter') => { await id(seat, name).focus(); await id(seat, name).press(k); };
    await key(ana, 'pick-0'); await both(g, 1);
    await key(ben, 'pick-1'); await both(g, 2);
    await key(ana, 'ready'); await key(ben, 'ready', 'Space');
    for (const seat of g.seats) await sees(seat, 'plan');
    let s = await both(g);
    const heads = s.heads.map((x) => x.id);
    await key(ana, 'ours-1');
    assert.equal(await id(ana, 'ours-1').getAttribute('aria-pressed'), 'true');
    await ana.locator('body').press('Escape');
    assert.equal(await id(ana, 'ours-1').getAttribute('aria-pressed'), 'false');
    await key(ana, 'ours-1'); await key(ana, 'ours-2', 'Space');
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.heads.map((x) => x.id).slice(0, 2), [heads[1], heads[0]]);
    await id(ana, 'ours-2').press('Tab'); // on to the third animal, and its text appears
    const now = await ana.evaluate(() => { const n = document.activeElement, o = getComputedStyle(n); return { id: n.dataset.testid, outline: `${o.outlineStyle} ${o.outlineWidth}`, note: document.querySelector('.g-halves .hv-foot .hv-note').textContent, name: n.getAttribute('aria-label') }; });
    assert.equal(now.id, 'ours-3');
    assert.equal(now.outline, 'solid 3px');
    assert.ok(now.name.startsWith('Ours, place 3: ') && now.note.startsWith(now.name.slice(15).split('.')[0]), `${now.name} | ${now.note}`);
  },

  async 'calm: with less motion the fight tells the same, and nothing moves'(t) {
    const g = await open(t, { calm: true, speed: 2 }), s0 = find((s) => s.phase === 'plan' && s.results.length === 2, { looks: 12 });
    await put(g, s0);
    for (const seat of [0, 1]) await press(g, seat, 'ready');
    await sees(g.seats[0], 'fight');
    let looked = 0, story = '';
    while (await phase(g.seats[0]) === 'fight') {
      const [moving, text] = await g.seats[0].evaluate(() => { const root = document.querySelector('.g-halves'); return [root.getAnimations({ subtree: true }).length, root.querySelector('.hv-story').textContent]; });
      assert.equal(moving, 0);
      story += text; looked++;
      await pause(60);
    }
    assert.ok(looked > 5 && /Clash 1/.test(story) && / on /.test(story), `${looked} looks`);
  },

  async 'resize-fight: a chat opens beside the game in the middle of a fight'(t) {
    const g = await open(t, { sizes: [[1280, 800], [360, 640]], speed: 2 }), [ana] = g.seats;
    await put(g, FULL.plan());
    for (const seat of [0, 1]) await press(g, seat, 'ready');
    await sees(ana, 'fight');
    let looked = 0;
    for (const [w, h] of [[940, 800], [684, 640], [1280, 800], [360, 640], [1280, 640]]) { await pause(500); if (await phase(ana) !== 'fight') break; await room(g, 0, w, h); looked++; }
    assert.ok(looked >= 3, `${looked} sizes during the fight`);
    await press(g, 0, 'skip');
    await sees(ana, (await both(g)).phase);
    await usable(ana, 'after the fight');
  },

  async 'hostile: whatever the other page sends, nothing of it becomes markup or code, and the page goes on'(t) {
    const g = await open(t), [host, guest] = g.seats, EVIL = '"><img src=x onerror="window.pwned=(window.pwned||0)+1">';
    const damage = (seat) => seat.evaluate(() => ({ ran: window.pwned ?? 0, markup: document.querySelectorAll('.g-halves img').length, odd: /onerror/.test(document.querySelector('.g-halves')?.innerHTML ?? '') })), none = { ran: 0, markup: 0, odd: false };
    const good = { pick: await both(g), stop: find((s) => s.phase === 'stop', { looks: 6 }), loot: find((s) => s.phase === 'loot' && s.fight.end === 'won', { looks: 6 }), plan: find((s) => s.phase === 'plan', { looks: 6 }) };
    await host.evaluate(([EVIL, good]) => {
      const { transport, session } = window.__mp, many = (v, n = 400) => Array(n).fill(v);
      const leaves = (v, k) => (Array.isArray(v) ? v.map((x) => leaves(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, x]) => [a, leaves(x, a)])) : k === 'phase' ? v : EVIL);
      const all = Object.fromEntries(['a', 'b', 'u', 'by', 'n', 'why', 'block', 'hp', 's', 'us'].map((k) => [k, EVIL])), steps = ['clash', 'hit', 'fall', 'react', 'chick', 'atk', 'hp', 'guard', 'drag', '__proto__', EVIL].flatMap((x) => [{ ...all, t: x }, { t: x }, { t: x, u: 1, by: 11, n: 1e9, us: [1, 11, EVIL], a: 1, b: 11, s: 0, why: EVIL, hp: -5 }]);
      const beast = { u: EVIL, head: EVIL, body: '__proto__', hp: EVIL, atk: 1e300 }, kinds = [];
      for (const s of Object.values(good)) {
        kinds.push((n) => ({ ...leaves(s), last: { n, type: 'ready', seat: 0 } }), (n) => ({ ...s, heads: many({ id: EVIL, lv: EVIL }), bodies: many({ id: 'hen', lv: EVIL }), last: { n, type: EVIL, seat: EVIL } }), (n) => ({ ...s, offers: many([beast]), road: [EVIL, 9], picks: [EVIL, '__proto__'], boss: EVIL, hearts: 1e9, results: many(EVIL), last: { n, type: 'pick', seat: 1 } }),
          (n) => ({ ...s, k: 1e6 + n, fight: { ...(s.fight ?? {}), k: 1e6 + n, part: EVIL, from: [[beast, { ...beast, u: 1, head: 'cat', body: 'hen' }], many({ ...beast, u: 11, head: 'cat', body: 'lion', hp: 3 })], steps: [...steps, ...many(steps[3], 60)], lines: EVIL, tally: EVIL, end: EVIL }, last: { n, type: 'ready', seat: 0 } }),
          (n) => ({ ...s, phase: EVIL, last: { n, type: 'swap', seat: 0 } }), (n) => ({ ...s, phase: 'stop', stop: { swaps: [[EVIL, 1], EVIL], here: EVIL, until: EVIL }, take: [EVIL, 99], last: { n, type: 'swap', seat: 0 } }));
      }
      kinds.push(() => ({}), () => ({ last: null, heads: {}, bodies: 5 }), () => ({ seed: { EVIL }, phase: 'over', won: EVIL, last: { n: EVIL } }));
      const send = (type, v, state) => transport.send({ t: type, id: session.match.id, m: session.match.id, game: 'halves', options: {}, round: 1, startingSeat: 0, v, n: 0, over: false, state });
      window.forge = (i, type) => { if (!kinds[i]) return false; send(type, (type === 'view' ? 1e6 : 2e6) + i, kinds[i](1000 + i)); transport.send({ t: 'game', type: 'hold', payload: { k: EVIL, at: EVIL } }); return true; };
      window.goodAgain = () => send('match', 3e6, good.plan);
    }, [EVIL, good]);
    let sent = 0, arrived = 0;
    for (const way of ['view', 'match']) for (let i = 0; await host.evaluate(([k, w]) => window.forge(k, w), [i, way]); i++) {
      await pause(120);
      sent++;
      arrived += Number(await guest.evaluate((n) => window.__mp.state?.last?.n === n, 1000 + i));
      assert.deepEqual(await damage(guest), none, `${way} ${i}`);
    }
    assert.ok(arrived > sent / 2, `${arrived} of ${sent} got to the game, so the shell stops them already and this says nothing about the game`);
    await pause(1500);
    assert.deepEqual(await damage(guest), none);
    await host.evaluate(() => window.goodAgain());
    await sees(guest, 'plan');
    assert.ok(await guest.evaluate(() => document.querySelectorAll('.g-halves *').length) < 6000, 'no list was endless');
    // The other way round: a guest that sends actions which are none, and moves that are not theirs.
    const before = await host.evaluate(() => JSON.stringify(window.__mp.state));
    await guest.evaluate((EVIL) => { for (const a of [null, 5, EVIL, {}, { type: EVIL }, { type: '__proto__' }, { type: 'swap', a: EVIL, b: 1, k: 1 }, { type: 'pick', i: EVIL, k: 1 }, { type: 'take', i: 0, k: 1 }, { type: 'time', k: 1 }, { type: 'ready', on: true, k: 1 }, { type: 'ready', on: EVIL, k: 1 }]) window.__mp.api.dispatch(a); window.__mp.api.send('hold', { k: 1, at: { EVIL } }); }, EVIL);
    await pause(900);
    assert.equal(await host.evaluate(() => JSON.stringify(window.__mp.state)), before);
    assert.deepEqual(await damage(host), none);
  },
};

// ---------------------------------------------------------------- one after the other, one Chrome

for (const name of Object.keys(FULL)) parts[`size-${name}: from 360 × 640 to 2560 × 1440 nothing scrolls, is cut off or too small`] = (t) => allSizes(t, name);
for (const name of ['pick', 'plan', 'stop', 'loot']) parts[`resize-${name}: a chat opens beside the game, and everything stands as if the page had always had this size`] = (t) => resized(t, name);
const server = await startServer(PORT), browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
let failed = 0;
for (const [name, part] of Object.entries(parts)) {
  if (filters.length && !filters.some((f) => name.startsWith(f))) continue;
  const t = { browser, contexts: [], games: [], problems: [] }, began = Date.now();
  try {
    await part(t);
    for (const g of t.games) for (const seat of g.seats) assert.deepEqual(await seat.evaluate(() => window.__drift), [], 'a playback ended somewhere else than the rules');
    assert.deepEqual(t.problems, []);
    console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)\n      ${String(err.stack ?? err).split('\n').slice(0, 14).join('\n      ')}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
    if (shots) for (const [i, g] of t.games.entries()) await g.page.screenshot({ path: `${shots}/failed-${name.split(':')[0]}-${i}.png` }).catch(() => {});
  }
  for (const c of t.contexts) await c.close().catch(() => {});
}
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
