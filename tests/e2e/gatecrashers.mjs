// Plays Gatecrashers through the real UI on both seats: node tests/e2e/gatecrashers.mjs [part ...] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { advise } from '../../dev/gatecrashers-bots.mjs';
import { startServer } from '../../dev/serve.mjs';
import { nameOf, shownAttack } from '../../js/games/gatecrashers/about.js';
import { DAYS, EVOLVE, HEARTS, PLACES, WILD, dressed, isBoss, reduce, setup } from '../../js/games/gatecrashers/logic.js';
import { IDS, KINDS } from '../../js/games/gatecrashers/roster.js';

const PORT = Number(process.env.GATECRASHERS_PORT ?? 5284);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SPEED = 14; // the playback, see pace.js
const ROOT = '.g-gatecrashers';

// ---------------------------------------------------------------- opening it

function watch(page, problems) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}
/** Runs in both pages: a fast playback, and a comparison of what it led to with what the rules say. */
const prepare = (speed) => {
  window.__drift = []; window.__played = [];
  try { // the host keeps the match in its storage and looks there when its page loads: see put()
    const wanted = localStorage.getItem('test:state'), key = wanted && new URLSearchParams(location.search).get('role') === 'host' && Object.keys(localStorage).find((k) => k.startsWith('mp:room:'));
    if (key) { const saved = JSON.parse(localStorage.getItem(key)); saved.match.state = JSON.parse(wanted); localStorage.setItem(key, JSON.stringify(saved)); localStorage.removeItem('test:state'); }
  } catch { /* no storage, no match */ }
  const wait = setInterval(() => {
    if (!window.__mp) return;
    clearInterval(wait);
    window.__mp.speed = speed;
    window.__mp.audit = (fight, shown) => {
      const [a, b] = [shown, fight.standing].map((x) => [...x].sort((p, q) => p - q).join());
      window.__played.push(fight.day);
      if (a !== b) window.__drift.push(`day ${fight.day}: the playback ends with ${a}, the rules with ${b}`);
    };
  }, 5);
};
const ready = (seat) => seat.waitForSelector(ROOT, { timeout: 60000 });

/** Both players in the harness, side by side. */
async function harness(t, { query = '', width = 1500, height = 900, speed = SPEED, touch = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  const page = await context.newPage();
  watch(page, t.problems);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=gatecrashers${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) { const frame = await (await page.waitForSelector(`#${id}`)).contentFrame(); await ready(frame); seats.push(frame); }
  return { page, seats };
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
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=gatecrashers&role=${role}&cid=${cid}&name=${name}${query}#r=${code}`);
    seats.push(page);
  }
  for (const page of seats) { await page.bringToFront(); await ready(page); }
  return { seats };
}
const snap = async (page, name) => { if (shots) { await page.bringToFront?.(); await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}.png` }); } };

// ---------------------------------------------------------------- watching and playing

const stateOf = (seat) => seat.evaluate(() => window.__mp?.state ?? null);
/** Waits until both have the same state after action number `atLeast`. */
async function both(g, atLeast = 0, timeout = 30000) {
  for (const end = Date.now() + timeout; ; await pause(15)) {
    const [a, b] = await Promise.all(g.seats.map((s) => stateOf(s).catch(() => null)));
    if (a && b && a.last.n >= atLeast && JSON.stringify(a) === JSON.stringify(b)) return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
  }
}
const mode = (seat, wanted) => seat.waitForSelector(`${ROOT}[data-mode="${wanted}"]`, { timeout: 60000 });
const awake = (seat) => seat.waitForSelector(`${ROOT}[data-mode="plan"][data-awake="true"]`, { timeout: 60000 });
const at = (id) => `${ROOT} [data-testid="${id}"]`;
async function click(seat, id, more) { await seat.bringToFront?.(); await seat.click(at(id), { timeout: 20000, ...more }); }
const text = (seat, id) => seat.locator(at(id)).innerText();

/** What a page shows, read off its elements. */
const seen = (seat) => seat.evaluate((root) => {
  const q = (s, n = document.querySelector(root)) => [...n.querySelectorAll(s)], place = (n) => n.dataset.testid.match(/^(crowd|line)-(mine|theirs)-(\d+)$/), out = { hearts: Number(q('[data-testid="hearts"]')[0].textContent), day: Number(q('[aria-current="step"]')[0].dataset.testid.slice(4)) };
  for (const n of q('.gc-mon[data-u]')) {
    const [, where, side, i] = place(n), sub = (s) => q(s, n)[0].textContent;
    (out[`${where}-${side}`] ??= [])[Number(i)] = { u: Number(n.dataset.u), name: sub('.gc-mon__name'), atk: Number(sub('.gc-atk span')), more: sub('.gc-atk small'), hp: Number(sub('.gc-hp span')), art: q('.gc-art', n)[0].dataset.monster + q('.gc-art', n)[0].dataset.form, flag: q('.gc-mon__flag', n)[0].textContent };
  }
  return out;
}, ROOT);
/** The same out of the state. */
function meant(s, seat) {
  const row = (list) => list.map((m) => ({ u: m.u, name: nameOf(m), atk: shownAttack(m), hp: m.hp, art: m.id + (m.evolved ? 'evolved' : 'base') })), line = (l) => row(s.phase === 'arrange' ? [...dressed(l, s.day), ...l.slice(PLACES)] : l);
  return { hearts: s.hearts, day: s.day, 'crowd-mine': row(s.crowds[seat]), 'crowd-theirs': row(s.crowds[1 - seat]), 'line-mine': line(s.lines[seat]), 'line-theirs': line(s.lines[1 - seat]) };
}
/** Both screens show the state, each from its own side. */
async function compare(g, s) {
  for (const seat of [0, 1]) {
    await awake(g.seats[seat]);
    const shown = await seen(g.seats[seat]);
    for (const list of Object.values(shown)) if (Array.isArray(list)) for (const m of list) { delete m.more; delete m.flag; }
    assert.deepEqual(shown, meant(s, seat), `day ${s.day}, ${s.phase}, seat ${seat}`);
  }
}

/** Does what `want` says in the UI: hires, or puts a line in order by clicking two at a time. */
async function carryOut(g, s, want, seats = [0, 1]) {
  for (const seat of seats) {
    const page = g.seats[seat];
    await awake(page);
    if (s.phase === 'hire') await click(page, `crowd-theirs-${s.crowds[1 - seat].findIndex((m) => m.u === want[seat])}`);
    else {
      const line = s.lines[seat].map((m) => m.u);
      for (const [i, u] of want[seat].entries()) {
        const j = line.indexOf(u);
        if (i === j) continue;
        await click(page, `line-mine-${i}`); await click(page, `line-mine-${j}`);
        [line[i], line[j]] = [line[j], line[i]];
      }
    }
  }
}
/** The same run in Node: how it has to end if both play what the bots advise. */
function foretell(seed) {
  let s = setup({ seed, startingSeat: 0 });
  const act = (seat, action) => { s = reduce(s, action, { seat, now: 0 }); }, kinds = new Set();
  while (s.phase !== 'over') {
    const { day, phase } = s, want = advise(s, day);
    if (phase === 'hire') want.forEach((u, seat) => act(seat, { type: 'hire', u }));
    else want.forEach((order, seat) => order.forEach((u, i) => act(seat, { type: 'swap', a: s.lines[seat][i].u, b: u })));
    for (const seat of [0, 1]) act(seat, { type: 'ready', on: true, day, phase });
    if (phase === 'arrange') for (const e of s.fight.steps) kinds.add(e.t);
  }
  return { won: s.won, day: s.day, hearts: s.hearts, kinds: kinds.size };
}
const WON = 'e2e-12', LOST = 'e2e-2'; // a run of each kind. If the numbers of the game change, other ones may be needed
/** Both press Ready, and both see that something new has begun. */
async function readyBoth(g) {
  const { day, phase } = await both(g);
  for (const seat of g.seats) { await awake(seat); await click(seat, 'ready'); }
  for (const end = Date.now() + 30000; ; await pause(20)) { const s = await both(g); if (s.day !== day || s.phase !== phase) return s; assert.ok(Date.now() < end, 'nothing happened after both were ready'); }
}
/** From the battle to the next morning. */
async function onwards(g) { for (const seat of g.seats) { await seat.bringToFront?.(); await mode(seat, 'after'); await click(seat, 'next-day'); await awake(seat); } }
/** A whole day as the bots would play it. */
async function day(g, { check = true } = {}) {
  let s = await both(g);
  if (s.phase === 'hire') { await carryOut(g, s, advise(s, s.day)); s = await readyBoth(g); if (check) await compare(g, s); }
  await carryOut(g, s, advise(s, s.day));
  return readyBoth(g);
}

/** Puts the match into another state: the host's page reloads and finds it. */
async function put(g, change) {
  const s = structuredClone(await both(g)), [host] = g.seats;
  change(s);
  s.last = { ...s.last, n: s.last.n + 2 };
  await host.evaluate((x) => localStorage.setItem('test:state', JSON.stringify(x)), s);
  await (host.reload ? host.reload() : g.page.click('#rh'));
  if (!host.reload) { await pause(200); g.seats[0] = await (await g.page.waitForSelector('#host')).contentFrame(); }
  await ready(g.seats[0]);
  assert.deepEqual(await both(g, s.last.n), s);
  return s;
}
let serial = 5000;
const mon = (id, more = 0, evolved = false) => { const { atk, hp } = KINDS[id], n = more + (evolved ? EVOLVE : 0); return { u: ++serial, id, evolved, atk: id === 'kilnling' ? 0 : atk + n, hp: hp + n }; };
/** Full rows everywhere, with these kinds. */
const crowded = (s, { dayNow = 5, big = 0, evolved = false } = {}) => {
  const first = s.kinds.find((id) => id !== 'beatkin'), kinds = s.kinds.includes('beatkin') ? [first, 'beatkin', ...s.kinds.filter((id) => id !== first && id !== 'beatkin')] : s.kinds, boss = isBoss(dayNow); // a drummer makes the longest numbers
  Object.assign(s, { day: dayNow, phase: boss ? 'arrange' : 'hire', hires: [null, null], wishes: [null, null], ready: [false, false], fight: null, next: 9000 });
  s.crowds = boss ? [kinds.slice(0, 4), kinds.slice(4, 8)].map((row, i) => row.slice(0, dayNow === 4 ? 3 : 4).map((id) => mon(id, WILD[dayNow], i === 0 || evolved))) : [kinds.slice(0, 4), kinds.slice(4, 8)].map((row) => row.map((id) => mon(id, WILD[dayNow])));
  s.lines = [kinds.slice(0, 5), kinds.slice(3, 8)].map((row) => row.map((id, i) => mon(id, big, evolved || i % 2 === 0)));
  return s;
};

// ---------------------------------------------------------------- does everything fit?

/** Runs in the page. */
async function layout() {
  await new Promise((ok) => setTimeout(ok, 80));
  await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
  const wrong = [], root = document.querySelector('.g-gatecrashers'), R = root.getBoundingClientRect(), all = (s) => [...root.querySelectorAll(s)].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'), name = (n) => `${n.className} "${(n.querySelector('.gc-mon__name') ?? n).textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) wrong.push('the page scrolls');
  for (const n of all('.gc-mon__name, .gc-mon__flag span, .gc-head')) if (n.scrollWidth > n.clientWidth + 1 && !/Maximiliana/.test(n.textContent)) wrong.push(`${name(n)} is cut off`);
  for (const n of all('.gc-mon, .gc-banner, .gc-panel, .gc-btn, .gc-stop, .gc-hearts, .gc-news, .gc-tip, [data-testid="result"]')) {
    const r = n.getBoundingClientRect();
    if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1) wrong.push(`${name(n)} sticks out`);
  }
  for (const n of all('.gc-mon__nums, .gc-mon__words, .gc-panel')) {
    if (n.closest('.gc-mon.is-ghost')) continue;
    if (n.scrollHeight > n.clientHeight + 2 && n.clientHeight) wrong.push(`${name(n)} is cut off below: ${n.scrollHeight} > ${n.clientHeight}`);
    const box = n.closest('.gc-mon')?.getBoundingClientRect(), r = n.getBoundingClientRect();
    if (box && (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1)) wrong.push(`${name(n)} leaves its card`);
  }
  for (const n of all('.gc-row .gc-mon__nums')) {
    const card = n.closest('.gc-mon'), box = card.getBoundingClientRect(), edge = parseFloat(getComputedStyle(card).borderRightWidth), parts = [...n.children].map((x) => x.getBoundingClientRect());
    if (Math.min(...parts.map((r) => r.left)) < box.left + edge + 1 || Math.max(...parts.map((r) => r.right)) > box.right - edge - 1) wrong.push(`the numbers ${n.textContent} of ${name(card)} touch the edge`);
  }
  const boxes = all('.gc-mon, .gc-head:not(:empty), .gc-banner, .gc-bar, .gc-top, .gc-panel > *, .gc-buttons > *, [data-testid="result"]').map((n) => [n, n.getBoundingClientRect()]);
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (a.contains(b) || b.contains(a)) return; const x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (x > 1.5 && y > 1.5) wrong.push(`${name(a)} lies on ${name(b)} (${Math.round(x)}×${Math.round(y)})`); }));
  // What a finger may hit: 40 pixels each way, counted outwards from the middle as far as it is still this one.
  for (const n of all('button')) {
    const r = n.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, step = 0.25;
    const reach = (x, y) => { let d = 0; while (d < 21 && n.contains(document.elementFromPoint(cx + x * (d + step), cy + y * (d + step)))) d += step; return d; };
    const w = r.width < 40 ? reach(-1, 0) + reach(1, 0) : r.width, h = r.height < 40 ? reach(0, -1) + reach(0, 1) : r.height;
    if (Math.min(w, h) < 39.5) wrong.push(`${name(n)} can be hit on only ${w.toFixed(1)}×${h.toFixed(1)}`);
  }
  for (const n of all('.gc-mon__name, .gc-mon__words, .gc-panel p, .gc-news, .gc-friend, .gc-mon__flag, .gc-stop b')) { const size = parseFloat(getComputedStyle(n).fontSize); if (size < 11) wrong.push(`${name(n)} is written in ${size}px`); }
  return wrong;
}
const fits = async (seat, what) => assert.deepEqual(await seat.evaluate(layout), [], what);

// ---------------------------------------------------------------- the parts

const parts = {
  /** The real shell, two screens, every day of a run by clicking, a reload on each side, and a second run. */
  async 'a whole run on two screens'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: `&seed=${WON}` }), [host, guest] = g.seats, plan = foretell(WON);
    assert.ok(plan.won, `another seed than ${WON}, please: this run is lost`);
    let s = await both(g);
    assert.deepEqual([s.day, s.hearts, s.first], [1, HEARTS, 0]);
    await compare(g, s);
    await snap(host, 'run-1-hire');
    for (let n = 1; s.phase !== 'over'; n++) {
      if (n === 2) { // in the middle of hiring: what I have chosen is still there
        const [u] = advise(s, s.day);
        await carryOut(g, s, [u, u], [0]);
        await guest.reload(); await ready(guest);
        s = await both(g, s.last.n + 1);
        assert.equal(s.hires[0], u);
        await compare(g, s);
        assert.match((await seen(guest))['crowd-mine'].find((m) => m.u === u).flag, /^Ana$/);
        await carryOut(g, s, advise(s, s.day), [1]); s = await readyBoth(g);
        // In the middle of a swap: the other page comes back, and whom I have picked is still picked.
        await awake(host); await click(host, 'line-mine-1');
        await guest.reload(); await ready(guest);
        await both(g, s.last.n);
        assert.deepEqual(await host.locator(`${ROOT} .is-picked`).evaluateAll((all) => all.map((x) => x.dataset.testid)), ['line-mine-1']);
        await host.bringToFront(); await click(host, 'line-mine-1');
        assert.equal(await host.locator(`${ROOT} .is-picked`).count(), 0);
      }
      if (n === 3) await Promise.all(g.seats.map((x) => x.evaluate(() => { window.__mp.speed = 1; })));
      s = await day(g);
      if (n === 3) { // in the middle of a battle: it is not played again, and the next day waits for nobody
        await mode(guest, 'fight');
        await host.reload(); await ready(host);
        assert.equal(await host.locator(ROOT).getAttribute('data-mode'), 'plan');
        await both(g, s.last.n);
        await click(guest, 'skip'); await mode(guest, 'after'); await click(guest, 'next-day');
        await guest.evaluate((x) => { window.__mp.speed = x; }, SPEED);
        await compare(g, await both(g));
      } else if (s.phase !== 'over') { await onwards(g); await compare(g, await both(g)); }
    }
    assert.deepEqual([s.day, s.won, s.hearts], [plan.day, plan.won, plan.hearts], 'as in Node');
    for (const seat of g.seats) {
      await seat.bringToFront();
      const panel = seat.locator('[data-testid="result"]');
      await panel.waitFor({ timeout: 60000 });
      assert.match(await panel.innerText(), new RegExp(`party goes on[^]*all ${DAYS} days, with ${s.hearts === 1 ? 'one heart' : `${s.hearts} hearts`} left`));
      assert.ok(await seat.evaluate(() => !!document.querySelector('.g-gatecrashers [data-result-dock] [data-testid="result"]')), 'in its place, not over the game');
    }
    const played = await Promise.all(g.seats.map((x) => x.evaluate(() => window.__played)));
    assert.deepEqual(played, [[4, 5, 6, 7, 8], [2, 4, 5, 6, 7, 8]], 'every battle that was not skipped was played to its end once, since the page was loaded');
    await snap(guest, 'run-2-end');
    // Another run: the other one is the first now.
    await guest.bringToFront(); await guest.click('[data-testid="play-again"]');
    for (const end = Date.now() + 20000; (s = await both(g)).day !== 1; await pause(50)) assert.ok(Date.now() < end, 'no second run');
    assert.deepEqual([s.first, s.phase, s.hearts], [1, 'hire', HEARTS]);
    await compare(g, s);
  },

  /** A run that is lost, with every kind of step in its battles, over a slow line. */
  async 'a run that is lost'(t) {
    const g = await harness(t, { query: `&seed=${LOST}&lag=120` }), plan = foretell(LOST);
    assert.ok(!plan.won && plan.kinds > 6, `another seed than ${LOST}, please: ${JSON.stringify(plan)}`);
    let s = await both(g);
    for (let n = 0; s.phase !== 'over'; n++) { assert.ok(n < DAYS); s = await day(g, { check: false }); if (s.phase !== 'over') await onwards(g); }
    assert.deepEqual([s.day, s.won, s.hearts], [plan.day, false, 0], 'as in Node');
    for (const seat of g.seats) {
      await seat.locator('[data-testid="result"]').waitFor({ timeout: 60000 });
      assert.match(await seat.locator('[data-testid="result"]').innerText(), new RegExp(`party is over[^]*until day ${plan.day} of ${DAYS}`));
      assert.deepEqual(await seat.evaluate(() => window.__played), Array.from({ length: plan.day }, (_, i) => i + 1));
    }
    await snap(g.page, 'lost');
  },

  /** What each sees of the other, and that nothing is final before both are ready. */
  async 'a change of mind'(t) {
    const g = await harness(t, { query: '&seed=mind&lag=80' }), [host, guest] = g.seats;
    let s = await both(g);
    const flagOf = async (seat, where, u) => (await seen(seat))[where].find((m) => m.u === u)?.flag;
    await awake(host); await awake(guest);
    assert.equal(await host.locator(at('ready')).getAttribute('aria-disabled'), 'true', 'nobody hired yet');
    await click(host, 'crowd-theirs-0');
    assert.equal(await flagOf(host, 'crowd-theirs', s.crowds[1][0].u), 'You', 'at once, before the partner knows');
    s = await both(g, 1);
    assert.equal(await flagOf(guest, 'crowd-mine', s.crowds[1][0].u), 'Ana');
    await click(host, 'ready'); s = await both(g, 2);
    assert.deepEqual(s.ready, [true, false]);
    assert.match(await text(guest, 'friend'), /Ana is ready/);
    assert.match(await guest.locator(at('banner-theirs')).getAttribute('class'), /is-ready/);
    await click(host, 'ready'); s = await both(g, 3);
    assert.deepEqual(s.ready, [false, false], 'taken back');
    await click(host, 'ready'); await click(host, 'crowd-theirs-2'); s = await both(g, 5);
    assert.deepEqual([s.hires[0], s.ready[0]], [s.crowds[1][2].u, false], 'someone else, and not ready any more');
    assert.equal(await flagOf(guest, 'crowd-mine', s.crowds[1][0].u), '');
    // The guest asks for one at its own gate.
    await click(guest, 'crowd-mine-1'); await click(guest, 'ask'); s = await both(g, 6);
    assert.equal(await flagOf(host, 'crowd-theirs', s.crowds[1][1].u), 'Please');
    assert.equal(await guest.locator(at('ask')).getAttribute('aria-pressed'), 'true');
    await click(guest, 'ask'); s = await both(g, 7);
    assert.equal(await flagOf(host, 'crowd-theirs', s.crowds[1][1].u), '');
    // Somebody new stands in the line as a shadow, a second one of a kind is announced on the first.
    const twin = (seat) => s.crowds[1 - seat].findIndex((m) => s.lines[seat].some((x) => x.id === m.id)), fresh = (seat) => s.crowds[1 - seat].findIndex((m) => !s.lines[seat].some((x) => x.id === m.id));
    if (fresh(0) >= 0) { await click(host, `crowd-theirs-${fresh(0)}`); s = await both(g, 8); for (const [seat, side] of [[host, 'mine'], [guest, 'theirs']]) assert.equal(await seat.locator(at(`ghost-${side}`)).count(), 1); }
    if (twin(0) >= 0) { const { id } = s.crowds[1][twin(0)]; await click(host, `crowd-theirs-${twin(0)}`); s = await both(g, s.last.n + 1); assert.equal(await flagOf(guest, 'line-theirs', s.lines[0].find((m) => m.id === id).u), 'Evolves'); assert.equal(await guest.locator(at('ghost-theirs')).count(), 0); }
    await click(guest, 'crowd-theirs-0');
    // A click that was aimed at the step before does not count: here 100 ms after the next one has begun, and later once more.
    await host.evaluate((root) => {
      window.__mp.speed = 1;
      const page = document.querySelector(root), click = () => document.querySelector('[data-testid="ready"]').click();
      const eye = new MutationObserver(() => { if (page.dataset.phase === 'arrange') { eye.disconnect(); setTimeout(() => { click(); window.early = window.__mp.state.ready[0]; }, 100); } });
      eye.observe(page, { attributes: true, attributeFilter: ['data-phase'] });
    }, ROOT);
    s = await readyBoth(g);
    await host.waitForFunction(() => window.early !== undefined);
    assert.equal(await host.evaluate(() => window.early), false, 'too early to count');
    await awake(host);
    assert.deepEqual((await both(g)).ready, [false, false]);
    await host.evaluate((x) => { window.__mp.speed = x; }, SPEED);
    await compare(g, s);
    // Arranging: both see it, and a click on somebody of the partner's line only reads the card.
    await click(host, 'line-mine-0'); await click(host, 'line-mine-1');
    const n = s.last.n + 1, next = await both(g, n);
    assert.deepEqual(next.lines[0].slice(0, 2).map((m) => m.u), s.lines[0].slice(0, 2).map((m) => m.u).reverse());
    await compare(g, next);
    await click(host, 'line-theirs-0'); await click(host, 'line-theirs-1');
    assert.equal((await both(g)).last.n, n);
  },

  /** One of them does not want to watch. The next day waits for nobody. */
  async 'nobody waits for a battle'(t) {
    const g = await harness(t, { query: `&seed=${WON}` }), [host, guest] = g.seats;
    let s = await both(g);
    await carryOut(g, s, advise(s, 1)); s = await readyBoth(g);
    await guest.evaluate(() => { window.__mp.speed = 0.6; });
    s = await readyBoth(g);
    await click(host, 'skip'); await click(host, 'next-day'); await awake(host);
    const want = advise(s, 2);
    await carryOut(g, s, want, [0]); await click(host, 'ready');
    s = await both(g, s.last.n + 2);
    assert.equal(await guest.locator(ROOT).getAttribute('data-mode'), 'fight', 'still watching');
    assert.deepEqual([(await seen(guest)).day, await guest.locator(at('hearts')).innerText()], [1, String(HEARTS)]);
    await click(guest, 'fast');
    assert.deepEqual([await guest.locator(at('fast')).getAttribute('aria-pressed'), await guest.locator(ROOT).getAttribute('data-mode')], ['true', 'fight']);
    await click(guest, 'skip'); await mode(guest, 'after');
    await guest.evaluate((x) => { window.__mp.speed = x; }, SPEED);
    assert.match(await text(guest, 'next-day'), /^Day 2$/);
    await click(guest, 'next-day');
    await compare(g, s);
    assert.equal((await seen(guest))['crowd-mine'].find((m) => m.u === want[0]).flag, 'Ana');
    assert.match(await text(guest, 'friend'), /Ana is ready/);
    // The last battle can be looked at again, and watched again.
    await click(guest, 'look-back'); await mode(guest, 'after'); await click(guest, 'again'); await mode(guest, 'fight'); await mode(guest, 'after'); await click(guest, 'next-day'); await awake(guest);
    assert.equal((await both(g)).last.n, s.last.n);
  },

  /** 360 × 640 with fingers: no scrolling, large enough targets, and the whole text of everybody on a tap. */
  async 'a phone'(t) {
    const g = await pair(t, { width: 360, height: 640, touch: true, query: `&seed=${WON}` }), [me] = g.seats;
    for (const seat of g.seats) { await seat.bringToFront(); await awake(seat); await fits(seat, 'the first day'); }
    // Everybody has a card that fits, whatever they would become in the line. All twelve kinds, in crowds with large numbers and long words.
    for (const [round, kinds] of [IDS.slice(0, 8), IDS.slice(4, 12)].entries()) {
      await put(g, (s) => { s.kinds = kinds.concat(IDS.find((id) => !kinds.includes(id))); crowded(s, { dayNow: 7, big: 24 }); });
      await me.bringToFront(); await awake(me); await fits(me, `full rows ${round}`);
      for (const id of [...[0, 1, 2, 3].flatMap((i) => [`crowd-theirs-${i}`, `crowd-mine-${i}`]), ...[0, 1, 2, 3, 4].flatMap((i) => [`line-mine-${i}`, `line-theirs-${i}`])]) {
        await me.tap(at(id));
        const shown = await me.evaluate(([root, sel]) => { const p = document.querySelector(`${root} .gc-panel`), n = document.querySelector(sel); return { title: p.querySelector('.gc-card b')?.textContent, name: n.querySelector('.gc-mon__name').textContent, over: p.scrollHeight - p.clientHeight, lines: p.querySelectorAll('.gc-card > p').length }; }, [ROOT, at(id)]);
        assert.equal(shown.title, shown.name, id);
        assert.ok(shown.over <= 1 && shown.lines >= 2, `${id}: ${JSON.stringify(shown)}`);
      }
      await fits(me, 'with a card open');
      await snap(me, `phone-full-${round}`);
    }
    /** Plays the battle that comes now. However many wait behind the gates, both gates stay in the one wall. Everybody stays in the picture, and so does whoever flies over the wall. */
    const follow = async () => {
      for (const seat of g.seats) await seat.evaluate(() => { window.__mp.speed = 3; });
      await readyBoth(g);
      await me.bringToFront();
      const seenRows = new Set(), astray = new Set();
      let flights = 0;
      while (await me.locator(ROOT).getAttribute('data-mode') === 'fight') {
        const now = await me.evaluate((root) => {
          const q = (sel) => [...document.querySelectorAll(`${root} ${sel}`)], stone = q('.gc-stone')[0], field = q('.gc-field')[0].getBoundingClientRect(), mid = (n) => { const r = n.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
          const away = q('.is-lit.is-moving').map((n) => [n.querySelector('.gc-mon__name').textContent, n.getBoundingClientRect()]);
          const words = q('.gc-say').map((n) => n.getBoundingClientRect()), hides = (w, r) => (Math.min(w.right, r.right) - Math.max(w.left, r.left) > 5) && (Math.min(w.bottom, r.bottom) - Math.max(w.top, r.top) > 5);
          if (away.length) return { flying: away.length, wrong: away.flatMap(([name, r]) => [(r.top < field.top - 2 || r.bottom > field.bottom + 2 || r.left < field.left - 12 || r.right > field.right + 12) && `${name} flies out of the picture`, words.some((w) => hides(w, r)) && `${name} flies behind words`].filter(Boolean)) };
          const cut = q('.gc-pop').filter((n) => { const r = n.getBoundingClientRect(); return r.left < field.left - 0.5 || r.right > field.right + 0.5; }).map((n) => `${n.textContent} is cut off at the edge`);
          if (cut.length) return { wrong: cut, rows: '1 1' };
          const covered = q('.gc-mon.is-lit').filter((n) => words.some((w) => hides(w, n.querySelector('.gc-mon__nums').getBoundingClientRect()))).map((n) => `words lie on the numbers of ${n.querySelector('.gc-mon__name').textContent}: ${q('.gc-say')[0].textContent}`);
          if (covered.length) return { wrong: covered, rows: '1 1' };
          if (stone.getAnimations().length || q('.is-moving').length) return null;
          const wrong = q('.gc-gate').filter((n) => Math.abs(mid(n) - mid(stone)) > 2).map(() => 'a gate is not in the wall');
          for (const n of q('.gc-row .gc-mon')) { const r = n.getBoundingClientRect(); if (r.left < field.left - 1 || r.right > field.right + 1 || r.top < field.top - 1 || r.bottom > field.bottom + 1) wrong.push(`${n.querySelector('.gc-mon__name').textContent} stands outside`); }
          return { wrong, rows: `${q('.gc-field')[0].style.getPropertyValue('--out')} ${q('.gc-field')[0].style.getPropertyValue('--in')}` };
        }, ROOT);
        if (now?.flying) flights++; else if (now) seenRows.add(now.rows);
        now?.wrong.forEach((x) => astray.add(x));
        await pause(20);
      }
      for (const seat of g.seats) await seat.evaluate((x) => { window.__mp.speed = x; }, SPEED);
      return { rows: [...seenRows], flights, astray: [...astray] };
    };
    // A ray that has waited in the last place, right below the upper edge, goes over to the other gate, where an innkeeper stands in front.
    await put(g, (s) => {
      const row = (ids, more) => ids.map((id) => mon(id, more));
      crowded(s, { dayNow: 4 });
      s.crowds = [row(['cinderpaw', 'kilnling', 'twigator', 'voltray'], 16), row(['coilbit', 'snipkin', 'cinderpaw', 'twigator'], 16)];
      s.lines = [row(['cinderpaw', 'beatkin', 'twigator', 'coilbit'], 30), row(['kilnling', 'cinderpaw', 'coilbit', 'twigator'], 30)];
    });
    for (const seat of g.seats) { await seat.bringToFront(); await awake(seat); }
    const flown = await follow();
    assert.ok(flown.flights > 2, 'nobody flew');
    await onwards(g);
    for (const [name, change] of [['six in a line', (s) => { crowded(s, { dayNow: 6, big: 30 }); s.phase = 'arrange'; for (const seat of [0, 1]) { s.crowds[seat].pop(); s.lines[seat].push(mon(s.kinds.find((id) => !s.lines[seat].some((m) => m.id === id)), 10)); } }], ['a boss day', (s) => crowded(s, { dayNow: 8, big: 30, evolved: true })]]) {
      await put(g, change);
      for (const seat of g.seats) { await seat.bringToFront(); await awake(seat); await fits(seat, name); }
      await snap(me, `phone-${name.replaceAll(' ', '-')}`);
    }
    const { rows, astray } = await follow();
    assert.deepEqual([...flown.astray, ...astray], []);
    assert.ok(rows.some((x) => x !== '1 1'), `nobody had to wait in a second row: ${rows}`);
    for (const seat of g.seats) { await seat.bringToFront(); await mode(seat, 'after'); await seat.locator('[data-testid="result"]').waitFor({ timeout: 60000 }); await seat.waitForTimeout(400); await fits(seat, 'the end'); }
    await snap(me, 'phone-end');
    // What they contributed stands in one line, however much it was.
    await me.bringToFront();
    assert.equal(await me.evaluate((root) => [...document.querySelectorAll(`${root} .gc-mon__words`)].filter((n) => { n.textContent = '99 damage, helped 99'; const { fontSize } = getComputedStyle(n), card = n.closest('.gc-mon').getBoundingClientRect(), r = n.getBoundingClientRect(); return !r.height || r.height > 1.7 * parseFloat(fontSize) || n.scrollWidth > n.clientWidth + 1 || r.right > card.right; }).length, ROOT), 0);
  },

  /** From a phone to a large monitor, and an area that changes its size in the middle of something: the chat can take 340 px of the width. */
  async 'every size'(t) {
    const g = await harness(t, { query: `&seed=${WON}`, width: 3000, height: 1500 }), [me] = g.seats, frame = g.page.locator('#host');
    const size = (w, h) => frame.evaluate((n, [a, b]) => { Object.assign(n.style, { flex: 'none', border: 0, width: `${a}px`, height: `${b}px` }); }, [w, h]);
    const SIZES = [[360, 640], [390, 844], [480, 800], [768, 1024], [820, 620], [940, 700], [1024, 700], [1024, 768], [1180, 820], [1280, 720], [1280, 800], [1600, 900], [1920, 1080], [2560, 1440]];
    const wrong = [];
    for (const [name, change] of [['hiring', (s) => crowded(s, { dayNow: 7, big: 24 })], ['the boss', (s) => crowded(s, { dayNow: 8, big: 30, evolved: true })]]) {
      await size(1280, 800);
      await put(g, change);
      const seat = g.seats[0];
      await awake(seat);
      if (name === 'hiring') await click(seat, 'crowd-theirs-1');
      const measure = async (what) => { for (const [w, h] of SIZES) { await size(w, h); await pause(120); for (const x of await seat.evaluate(layout)) wrong.push(`${what} at ${w}×${h}: ${x}`); if (shots) { await g.page.waitForTimeout(300); await frame.screenshot({ path: `${shots}/size-${what.replace(/\W/g, '-')}-${w}x${h}.png` }); } } };
      await measure(name);
      if (name === 'hiring') continue;
      await readyBoth(g); await mode(seat, 'after'); await seat.locator('[data-testid="result"]').waitFor({ timeout: 60000 });
      await measure('the end');
    }
    assert.ok(!wrong.length, wrong.join('\n'));
    // In the middle of a battle, and while something is picked.
    await size(1280, 800);
    let s = await put(g, (x) => { const fresh = setup({ seed: WON, startingSeat: 0 }); for (const k of Object.keys(x)) if (k !== 'last') x[k] = fresh[k]; });
    await carryOut(g, s, advise(s, 1)); s = await readyBoth(g);
    const seat = g.seats[0];
    await awake(seat);
    await click(seat, 'line-mine-0'); await size(940, 800); await pause(150); await click(seat, 'line-mine-2');
    assert.equal((await both(g, s.last.n + 1)).lines[0][2].u, s.lines[0][0].u, 'whoever was picked still is');
    await seat.evaluate(() => { window.__mp.speed = 2; });
    await readyBoth(g);
    for (const w of [1280, 940, 600, 940, 1280]) { await size(w, 800); await pause(250); }
    await mode(seat, 'after'); await fits(seat, 'after the battle');
    assert.ok(me);
  },

  /** The mouse drags, the keyboard does everything. */
  async 'dragging and the keyboard'(t) {
    const g = await harness(t, { query: '&seed=keys' }), [host] = g.seats, { page } = g;
    let s = await both(g);
    await awake(host);
    const focused = () => host.evaluate(() => ({ id: document.activeElement?.dataset?.testid, tip: document.querySelector('.gc-tip').hidden ? '' : document.querySelector('.gc-tip').textContent, ring: getComputedStyle(document.activeElement).outlineStyle }));
    await host.focus(at('day-8'));
    let steps = 0;
    for (; steps < 30 && (await focused()).id !== 'crowd-theirs-1'; steps++) await page.keyboard.press('Tab');
    const there = await focused();
    assert.equal(there.id, 'crowd-theirs-1');
    assert.ok(there.tip.includes(nameOf(s.crowds[1][1])) && there.ring === 'solid', JSON.stringify(there));
    await page.keyboard.press('Escape');
    assert.equal((await focused()).tip, '');
    await page.keyboard.press('Enter'); s = await both(g, 1);
    assert.equal(s.hires[0], s.crowds[1][1].u);
    await host.focus(at('ready')); await page.keyboard.press('Space'); s = await both(g, 2);
    assert.deepEqual(s.ready, [true, false]);
    await click(g.seats[1], 'crowd-theirs-0'); await click(g.seats[1], 'ready');
    s = await both(g, 4);
    assert.equal(s.phase, 'arrange');
    await awake(host);
    await host.focus(at('line-mine-0')); await page.keyboard.press('Enter'); await host.focus(at('line-mine-1')); await page.keyboard.press('Enter');
    let next = await both(g, 5);
    assert.equal(next.lines[0][0].u, s.lines[0][1].u);
    // The mouse: from one to another, and somewhere else.
    const middle = async (id) => { const b = await host.locator(at(id)).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const drag = async (from, to) => { await page.waitForTimeout(500); await page.mouse.move(...await middle(from)); await page.mouse.down(); const [x, y] = Array.isArray(to) ? to : await middle(to); await page.mouse.move(x - 9, y - 9, { steps: 6 }); await page.mouse.move(x, y); await page.mouse.up(); };
    await drag('line-mine-0', 'line-mine-2');
    s = next; next = await both(g, 6);
    assert.deepEqual([next.lines[0][2].u, next.lines[0][0].u], [s.lines[0][0].u, s.lines[0][2].u]);
    await drag('line-mine-0', 'crowd-mine-0');
    await page.waitForTimeout(300);
    assert.equal((await both(g)).last.n, 6, 'dropped on nobody of my line');
    assert.equal(await host.locator(`${ROOT} .is-dragged, ${ROOT} .is-picked, ${ROOT} .is-target`).count(), 0);
    await compare(g, next);
    await host.locator(at('line-mine-1')).evaluate((node) => addEventListener('pointerup', () => node.click(), { once: true })); // as Enter does it, in the moment a drag ends
    await drag('line-mine-0', 'crowd-mine-0');
    await host.waitForSelector(`${at('line-mine-1')}.is-picked`, { timeout: 5000 }); // it counts
    const picked = () => host.locator(`${ROOT} .is-picked`).count();
    await page.keyboard.press('Escape');
    if (await picked()) await page.keyboard.press('Escape'); // a card may have opened under the mouse, and that one closes first
    assert.equal(await picked(), 0);
  },

  /** Less movement: the same battle, told in place. */
  async 'without movement'(t) {
    const g = await pair(t, { width: 1100, height: 800, query: `&seed=${LOST}`, reducedMotion: 'reduce', speed: 3 });
    const moving = [];
    for (let n = 0; n < 2; n++) {
      const s = await day(g);
      for (const seat of g.seats) {
        await seat.bringToFront();
        while (await seat.locator(ROOT).getAttribute('data-mode') === 'fight') { moving.push(...await seat.evaluate(() => document.querySelector('.g-gatecrashers').getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).map((a) => `${a.effect.target.className.baseVal ?? a.effect.target.className} ${a.animationName ?? a.transitionProperty ?? 'script'}`))); await pause(60); }
      }
      if (s.phase !== 'over') await onwards(g);
    }
    assert.deepEqual([...new Set(moving)], []);
    assert.deepEqual(await g.seats[0].evaluate(() => window.__played), [1, 2]);
  },

  /** The host's page is not to be trusted: nothing it sends may run, or turn into markup, or break the other page for good. */
  async 'a hostile host'(t) {
    const g = await pair(t, { width: 1100, height: 800, query: `&seed=${LOST}` }), [host, guest] = g.seats;
    let s = await both(g);
    await carryOut(g, s, advise(s, 1)); s = await readyBoth(g); await readyBoth(g); await onwards(g);
    await host.bringToFront();
    const kinds = await host.evaluate(() => {
      const EVIL = '"><img src=x onerror="window.pwned=(window.pwned||0)+1">', { transport, state: good, session } = window.__mp;
      const walk = (v, f, k) => (Array.isArray(v) ? v.map((x) => walk(x, f, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, x]) => [a, walk(x, f, a)])) : f(v, k)), leaves = (v) => walk(v, () => EVIL);
      const rows = (make) => [Array.from({ length: 500 }, (_, i) => make(i)), Array.from({ length: 500 }, (_, i) => make(i + 500))], one = { u: 1, id: EVIL, evolved: EVIL, atk: EVIL, hp: EVIL };
      const forged = [
        (v) => leaves(v), (v, n) => ({ ...leaves(v), last: { n, type: 'hire', seat: 0 } }), () => null, () => EVIL, () => [], () => ({}),
        (v) => ({ ...v, kinds: [EVIL, '__proto__', 'constructor', 'twigator'], taken: { [EVIL]: 3, __proto__: 2, twigator: EVIL } }),
        (v) => ({ ...v, lines: rows(() => one), crowds: rows((i) => ({ ...one, u: i + 1, id: 'twigator' })) }),
        (v) => ({ ...v, lines: rows((i) => ({ u: i + 1, id: 'snaplet', evolved: true, atk: 1e300, hp: -5 })), phase: 'arrange' }),
        (v) => ({ ...v, day: 7, hearts: 1e9, hires: [EVIL, {}], wishes: [[], 1e9], ready: [EVIL, 1] }),
        (v) => walk(v, (x, k) => (typeof x === 'number' && k !== 'n' ? 1e9 : x)), (v) => walk(v, (x) => (typeof x === 'number' ? null : x)),
        (v) => ({ ...v, fight: { ...v.fight, day: 3, steps: [...v.fight.steps, { t: 'clash', n: EVIL, hits: Array(5000).fill({ by: 1, to: 2, n: EVIL, hp: EVIL }) }, { t: EVIL }, { t: '__proto__' }, { t: 'over', who: Array(999).fill(1), gate: 7, why: EVIL }, { t: 'inn', by: 1, n: EVIL, all: [[EVIL, EVIL, EVIL]] }] } }),
        (v) => ({ ...v, fight: { ...v.fight, day: 4, lines: [[], []], crowds: [[], []] } }), (v) => ({ ...v, fight: { ...leaves(v.fight), day: 5, steps: v.fight.steps } }),
        (v) => ({ ...v, phase: 'over', won: EVIL, hearts: EVIL }), (v) => ({ ...v, phase: 'over', won: true, day: 8, fight: { ...v.fight, day: 8, boss: EVIL, hearts: [EVIL, 99], standing: [EVIL, 1, 1, 1e9] } }),
      ];
      const send = (t, v, state) => transport.send({ t, id: session.match.id, m: session.match.id, game: 'gatecrashers', options: { [EVIL]: EVIL }, round: 1, startingSeat: 0, v, n: 0, over: false, state });
      window.forge = (k, t) => { const state = forged[k](structuredClone(good), 1000 + k); send(t, (t === 'view' ? 1e6 : 2e6) + k, state); return JSON.stringify(state); };
      window.goodAgain = () => send('match', 3e6, good);
      return forged.length;
    });
    // As something that has just happened, and as a snapshot that is shown at once.
    let arrived = 0;
    for (const way of ['view', 'match']) for (let k = 0; k < kinds; k++) {
      const sent = await host.evaluate((x) => window.forge(...x), [k, way]);
      await guest.waitForTimeout(250);
      if (await guest.evaluate(() => JSON.stringify(window.__mp.state)) === sent) arrived++;
      const left = await guest.evaluate(() => ({ ran: window.pwned ?? 0, markup: document.querySelectorAll('.g-gatecrashers img, .g-gatecrashers script').length, all: document.querySelectorAll('.g-gatecrashers *').length }));
      assert.deepEqual([left.ran, left.markup], [0, 0], `${way} ${k}`);
      assert.ok(left.all < 9000, `${way} ${k}: ${left.all} elements`);
    }
    assert.ok(arrived >= 2 * (kinds - 3), `only ${arrived} of ${2 * kinds} got through to the view`); // the shell itself keeps out what is not an object
    await guest.waitForTimeout(1500);
    assert.equal(await guest.evaluate(() => window.pwned ?? 0), 0);
    // And honest again.
    await host.evaluate(() => window.goodAgain());
    await guest.waitForFunction(() => document.querySelectorAll('.g-gatecrashers .gc-mon[data-u]').length > 10, null, { timeout: 15000 });
    const shown = await seen(guest), want = meant(await stateOf(host), 1);
    assert.deepEqual([shown.day, shown.hearts, shown['line-mine'].map((m) => m.u)], [want.day, want.hearts, want['line-mine'].map((m) => m.u)]);
    assert.ok(await guest.locator(ROOT).isVisible(), 'the game is still there');
  },
};

// ---------------------------------------------------------------- run

let failed = 0;
const started = Date.now();
const chosen = Object.entries(parts).filter(([name]) => !filters.length || filters.some((f) => name.includes(f)));
if (!chosen.length) { console.error('No such part'); process.exit(2); }
/** Two at a time: they do not share anything but the server. */
await Promise.all((flag('one') ? [0] : [0, 1]).map(async (lane) => {
  for (let i; (i = chosen.findIndex((c) => c)) >= 0;) {
    const [name, run] = chosen[i];
    chosen[i] = null;
    if (lane) await pause(300);
    const t = { problems: [], contexts: [] }, began = Date.now(), took = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
    try {
      await run(t);
      for (const c of t.contexts) for (const page of c.pages()) for (const f of page.frames()) t.problems.push(...await f.evaluate(() => window.__drift ?? []).catch(() => []));
      assert.deepEqual(t.problems, []);
      console.log(`PASS  ${name}  (${took()})`);
    } catch (err) {
      failed++;
      console.log(`FAIL  ${name}  (${took()})\n      ${String(err.stack ?? err).split('\n').slice(0, 60).join('\n      ')}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
      if (shots) for (const [k, c] of t.contexts.entries()) for (const [j, p] of c.pages().entries()) await p.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}-${k}${j}.png` }).catch(() => {});
    }
    for (const c of t.contexts) await c.close();
  }
}));
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : `\nGatecrashers works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
