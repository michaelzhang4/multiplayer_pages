// Plays Heads and Tails through the real site, on two pages, by clicking and tapping.
//   node tests/e2e/headstails.mjs [run] [hands] [phone] [sizes] [hostile] [--shots=dir] [--headed]
//
//   run      a whole run and the start of the next one, with a reload on each side: both pages always show what the rules say, the
//            playback tells every chain, and nobody's page is sent what they may not see
//   hands    clicks, drags, the keyboard; taking things back; double speed and skip; texts on demand; less motion; a browser that hardly draws
//   phone    a run by tapping at 360 × 640: no scrolling, big enough targets, no text that is cut off or lies on another
//   sizes    the fullest screens in eight sizes, and a game area that gets narrower in the middle of a fight
//   hostile  a host that sends every kind of wrong state, a guest that sends every kind of wrong move
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { GOOD, chainsOf, decide } from '../../dev/headstails-bots.mjs';
import { startServer } from '../../dev/serve.mjs';
import { createRng } from '../../js/core/rng.js';
import { beatsOf } from '../../js/games/headstails/beats.js';
import { ability } from '../../js/games/headstails/foes.js';
import { reduce, setup, view } from '../../js/games/headstails/logic.js';
import { foeWhat, foeWhen } from '../../js/games/headstails/words.js';

const PORT = Number(process.env.HEADSTAILS_PORT ?? 5261), LONG = 'Maximiliana-Bernadette', EVIL = '"><img src=x onerror="window.pwned=(window.pwned||0)+1">';
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`)), shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });
const server = await startServer(PORT), browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms)), plain = (v) => JSON.parse(JSON.stringify(v));
let rooms = 0;

/** Two players with a page each. `speed`: how much faster than normal a fight is played. */
async function room({ width = 1280, height = 800, touch = false, seed = '7', speed = 14, calm = false, partner = 'Ben' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: calm ? 'reduce' : 'no-preference' });
  await context.addInitScript((v) => { const t = setInterval(() => { if (window.__mp) { clearInterval(t); window.__mp.speed = v; } }, 5); }, speed);
  // what the line under the stage tells of a fight, chain by chain
  await context.addInitScript(() => {
    window.told = [];
    new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.classList?.contains('ht-why')) { const row = n.parentElement.querySelector('.ht-chain'); if (row && row !== window.toldRow) { window.toldRow = row; window.told.push([...row.querySelectorAll('.is-us > .ht-no')].map((x) => Number(x.textContent))); } } })
      .observe(document, { childList: true, subtree: true });
  });
  const problems = [], pages = [], code = `headstails${++rooms}`.replace(/[01]/g, '7').padEnd(12, 'x');
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', partner]]) {
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|404/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=headstails&seed=${seed}&role=${role}&cid=${cid}&name=${encodeURIComponent(name)}#r=${code}`);
    pages.push(page);
  }
  for (const page of pages) await page.waitForSelector('[data-testid="headstails"]', { timeout: 30000 });
  const at = (seat, id) => pages[seat].locator(`[data-testid="headstails"] [data-testid="${id}"], [data-testid="headstails"][data-testid="${id}"]`);
  return {
    context, pages, problems, at, touch,
    press: (seat, id) => (touch ? at(seat, id).tap({ timeout: 10000 }) : at(seat, id).click({ timeout: 10000 })),
    state: (seat) => pages[seat].evaluate(() => window.__mp.state),
    async snap(seat, name) { if (shots) { await pages[seat].bringToFront(); await pages[seat].screenshot({ path: `${shots}/${name}.png` }); } },
    async close() { await context.close(); assert.deepEqual(problems, []); },
  };
}

/** What a page shows, read from the page. */
const shown = (page) => page.evaluate(() => {
  const root = document.querySelector('.g-headstails.ht'), one = (id) => root.querySelector(`[data-testid="${id}"]`), ids = (n) => [...n.querySelectorAll('[data-half-id]')].map((x) => x.dataset.halfId);
  return {
    phase: root.querySelector('.ht-frame').dataset.phase, team: [1, 2, 3, 4].map((i) => ids(one(`animal-${i}`))), bench: ['heads', 'tails'].map((k) => ids(one(`bench-${k}`))),
    hearts: root.querySelectorAll('.ht-hearts .is-full').length, stops: [...root.querySelectorAll('.ht-stop')].map((n) => n.dataset.state), coins: one('coins')?.textContent ?? null,
    foe: one('opponent')?.textContent ?? '', health: one('our-health')?.checkVisibility() ? one('our-health').getAttribute('aria-label') : '', roles: [one('me').textContent, one('partner').textContent],
  };
});

/** Waits until both pages have the state `s` of the rules and nothing is being played, then compares everything they show. It looks by the clock: a page that is not drawn right now would not look at all. */
async function same(r, s) {
  for (const seat of [0, 1]) {
    const want = plain(view(s, seat)), page = r.pages[seat];
    await page.waitForFunction((text) => JSON.stringify(window.__mp?.state) === text, JSON.stringify(want), { timeout: 20000, polling: 50 }).catch(async () => assert.deepEqual(await r.state(seat), want));
    await page.waitForFunction(() => !document.querySelector('[data-testid="skip"]') && document.querySelector('.ht-frame'), null, { timeout: 60000, polling: 50 });
    const got = await shown(page), part = seat === s.heads ? 0 : 1, team = s.own[0].slice(0, 4).map((h, i) => [h.id, s.own[1][i].id]);
    assert.deepEqual([got.phase, got.team, got.bench, got.hearts], [s.phase, team, s.own.map((list) => list.slice(4).map((h) => h.id)), s.hearts], `seat ${seat}`);
    assert.deepEqual(got.stops.indexOf('now'), s.phase === 'reward' || s.won ? -1 : s.stop);
    if (s.phase === 'reward') assert.equal(got.coins, `${s.coins[part]}`);
    if (s.phase === 'half') assert.match(got.health, new RegExp(`${s.fight.now.hp} of ${s.fight.now.max} health`));
    // what only the partner may know is neither in the state nor on the page
    const hidden = (foe) => foe?.abilities.filter((x, a) => !foe.known[a]) ?? [];
    for (const x of want.foe?.abilities ?? []) assert.ok(x.head === null || x.tail === null || s.foe.known.includes(true) || s.phase === 'over');
    if (s.foe && s.phase !== 'reward' && s.phase !== 'over') for (const x of hidden(s.foe)) assert.ok(!got.foe.includes(part === 0 ? foeWhat(x) : foeWhen(x.head)), `seat ${seat} must not read this`);
    assert.ok(!('pools' in want) && !('seed' in want) && !('next' in (want.foe ?? {})) && !('offers' in want));
  }
  return s;
}

/** One player acts by hand; the rules act the same way. */
async function move(r, s, seat, action) {
  const next = reduce(s, action, { seat }), part = seat === s.heads ? 0 : 1;
  assert.notEqual(next, s, `legal: ${JSON.stringify(action)}`);
  if (action.type === 'vote') await r.press(seat, `rival-${action.k + 1}`);
  else if (action.type === 'buy') await r.press(seat, `buy-${action.k + 1}`);
  else if (action.type === 'ready') await r.press(seat, 'ready');
  else {
    const [a, b] = [s.own[part][action.a].id, s.own[part][action.b].id];
    await r.press(seat, `half-${a}`);
    await r.pages[seat].waitForFunction((id) => document.querySelector(`[data-testid="half-${id}"]`)?.getAttribute('aria-pressed') === 'true', a, { timeout: 5000, polling: 50 });
    await r.press(seat, `half-${b}`);
  }
  await r.pages[seat].waitForFunction((n) => window.__mp.state.last.n >= n, next.last.n, { timeout: 15000, polling: 50 });
  return next;
}

/** Plays until `until` says so, or to the end. `each(s)` looks at every quiet moment, `fight(s)` at every playback. */
async function play(r, s, { until = () => false, each = async () => {}, fight = async () => {}, skill = [GOOD, GOOD] } = {}) {
  const random = createRng('hands');
  for (;;) {
    s = await same(r, s);
    await each(s);
    if (s.phase === 'over' || until(s)) return s;
    const seats = [s.heads, 1 - s.heads], todo = decide(seats.map((seat) => view(s, seat)), skill, random), was = s.phase;
    for (const part of [0, 1]) {
      if (was === 'choose') s = await move(r, s, seats[part], { type: 'vote', k: todo.vote });
      for (const [a, b] of todo.swaps?.[part] ?? []) s = await move(r, s, seats[part], { type: 'swap', a, b });
      if (todo.buy && todo.buy[part] !== null) s = await move(r, s, seats[part], { type: 'buy', k: todo.buy[part] });
    }
    if (was === 'choose') continue;
    for (const page of r.pages) await page.evaluate(() => { window.told = []; });
    for (const seat of seats) s = await move(r, s, seat, { type: 'ready', on: true });
    if (was === 'reward') continue;
    await fight(s);
    await same(r, s);
    const chains = chainsOf(s.fight.steps).map((c) => c.who.map((i) => i + 1));
    for (const page of r.pages) assert.deepEqual((await page.evaluate(() => window.told)).filter((c) => c.length), chains, 'the playback tells every chain, in order');
  }
}

/** Shows any state on the guest's page, whatever the host thinks. Returns whether it arrived: the site refuses some by itself. */
async function pose(r, s, way = 'match', must = true) {
  r.v = (r.v ?? 1e6) + 1;
  await r.pages[0].evaluate(([state, t, v]) => { const { session, transport } = window.__mp, { id } = session.match; transport.send({ t, id, m: id, game: 'headstails', options: {}, round: 1, startingSeat: 0, v, n: 0, over: false, state }); }, [plain(s), way, r.v]);
  const came = await r.pages[1].waitForFunction((text) => JSON.stringify(window.__mp.state) === text, JSON.stringify(s), { timeout: must ? 10000 : 700 }).then(() => true, () => false);
  assert.ok(came || !must, 'the state arrives');
  return came;
}

/** Runs in the page: everything that is wrong with the layout at this moment. */
function faultsOf(touch) {
  const root = document.querySelector('.g-headstails.ht'), box = root.getBoundingClientRect(), out = new Set(), texts = [], page = document.scrollingElement;
  const visible = (n) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (page.scrollHeight > innerHeight + 1 || page.scrollWidth > innerWidth + 1) out.add('the page scrolls');
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const p = t.parentElement;
    if (!t.data.trim() || !visible(p) || p.closest('.ht-fx, .ht-set')) continue;
    range.selectNodeContents(t);
    const style = getComputedStyle(p), own = style.textOverflow === 'ellipsis' ? p.getBoundingClientRect() : null; // a long name ends in "…"
    for (const r of range.getClientRects()) {
      const trim = r.height * 0.24, left = own ? Math.max(r.left, own.left + parseFloat(style.paddingLeft)) : r.left, right = own ? Math.min(r.right, own.right - parseFloat(style.paddingRight)) : r.right;
      if (right - left > 1) texts.push({ t: t.data.trim().slice(0, 28), p, l: left, r: right, o: r.top + trim, u: r.bottom - trim });
    }
  }
  for (const [i, a] of texts.entries()) {
    if (a.l < box.left - 1 || a.r > box.right + 1 || a.o < box.top - 1 || a.u > box.bottom + 1) out.add(`"${a.t}" leaves the screen`);
    const frame = a.p.closest('.ht-half, .ht-words, .ht-token, .ht-line, .ht-player, .ht-ready, .ht-tool, .ht-buy, .ht-offer, .ht-rival, .ht-bar'), c = frame?.getBoundingClientRect();
    if (c && (a.l < c.left - 1.5 || a.r > c.right + 1.5 || a.o < c.top - 1.5 || a.u > c.bottom + 1.5)) out.add(`"${a.t}" leaves its ${frame.className}`);
    for (const b of texts.slice(i + 1)) if (a.p !== b.p && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.u, b.u) - Math.max(a.o, b.o) > 1.5) out.add(`"${a.t}" lies on "${b.t}"`);
  }
  const small = Math.min(...texts.map((x) => parseFloat(getComputedStyle(x.p).fontSize)));
  if (small < 8.5) out.add(`text of ${small.toFixed(1)} px`);
  if (touch && !document.querySelector('[data-testid="result"]')) for (const b of root.querySelectorAll('button:not(:disabled)')) {
    if (!visible(b)) continue;
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, reach = (dx, dy) => { let n = 0; while (n < 24 && document.elementFromPoint(x + dx * n, y + dy * n)?.closest('button') === b) n += 0.5; return n; };
    const w = reach(-1, 0) + reach(1, 0), h = reach(0, -1) + reach(0, 1); // where a finger really hits it
    if (Math.min(w, h) < 40) out.add(`${b.dataset.testid} is smaller than 40 px (${w} × ${h})`);
  }
  return [...out];
}
/** Everything moves for a moment after a change; what is still wrong a little later is wrong. */
async function tidy(page, label, touch = false) {
  let faults = [];
  for (let i = 0; i < 12; i++) { faults = await page.evaluate(faultsOf, touch); if (!faults.length) return; await pause(120); }
  assert.deepEqual(faults, [], label);
}

const halves = (text) => { const list = text.split(',').map((x) => x.trim().split(' ')); return [0, 1].map((p) => list.map((x) => { const [id, lv = 1] = x[p].split(':'); return { id, lv: Number(lv) }; })); };
const FULL = 'rooster:2 skunk:2,oyster lyrebird:3,woodpecker:3 porcupine:3,sloth:2 hen:3,vulture monkey,tortoise crocodile:2,possum beaver,hedgehog:3 elephant';
const CHAIN = 'rooster beaver,tortoise porcupine,wolf monkey,hedgehog crocodile'; // all four act, and the opponent answers twice
/** A state of the rules with these halves against this opponent. */
function scene(own, pairs, o = {}) {
  const [first, next] = pairs.map(([head, tail]) => ability(head, tail, 10));
  return { ...setup({ seed: 'scene', startingSeat: 0 }), phase: 'plan', stop: 3, hearts: 1, foes: null, own: halves(own), foe: { hp: 999, attack: 14, times: 2, abilities: [first], next, known: [false, false], met: false }, ...o };
}
const both = (s) => [0, 1].reduce((x, seat) => reduce(x, { type: 'ready', on: true }, { seat }), s);

// ---------------------------------------------------------------- the parts

const PARTS = {
  async run() {
    const r = await room();
    let s = setup({ seed: '7', startingSeat: 0 }), reloads = 0;
    s = await play(r, s, {
      async each(s) {
        // in the middle of planning the guest reloads, at half-time the host: nothing is lost
        const seat = reloads === 0 && s.phase === 'plan' && s.stop === 1 ? 1 : reloads === 1 && s.phase === 'half' && s.stop > 1 ? 0 : null;
        if (seat === null) return;
        reloads++;
        await r.pages[seat].reload();
        await r.pages[seat].waitForSelector('[data-testid="headstails"]', { timeout: 30000 });
        await same(r, s);
      },
    });
    assert.equal(reloads, 2, 'both pages have been reloaded');
    for (const page of r.pages) assert.equal(await page.textContent('[data-testid="result-title"]', { timeout: 10000 }), s.won ? 'The boss is beaten' : 'The run is over');
    await r.snap(0, 'end');
    // the next run: whoever had the heads has the tails now
    await r.pages[0].click('[data-testid="result"] [data-testid="play-again"]');
    await r.pages[1].waitForFunction(() => window.__mp.state.heads === 1, null, { timeout: 15000 });
    const views = [await r.state(0), await r.state(1)];
    assert.deepEqual(views.map((v) => [v.heads, v.phase, v.stop, v.last.n]), [[1, 'choose', 0, 0], [1, 'choose', 0, 0]]);
    for (const [seat, page] of r.pages.entries()) {
      await page.waitForFunction(() => !document.querySelector('[data-testid="result"]'));
      const { roles } = await shown(page);
      assert.deepEqual(roles.map((t) => t.replace(/^(Ana|Ben)/, '$1 ')), seat ? ['Ben heads', 'Ana tails'] : ['Ana tails', 'Ben heads']);
      const [own, theirs] = [views[seat].own[seat ? 0 : 1][0].id, views[seat].own[seat ? 1 : 0][0].id], pressed = (id) => page.getAttribute(`[data-testid="half-${id}"]`, 'class');
      assert.ok((await pressed(own)).includes('is-mine') && !(await pressed(theirs)).includes('is-mine'));
      for (const x of views[seat].foes.flatMap((f) => f.abilities)) assert.deepEqual([x.head === null, x.tail === null], seat ? [false, true] : [true, false]);
    }
    await r.close();
    return `a run ${s.won ? 'won' : 'lost'} at stop ${s.stop + 1}, two reloads, and the next run with the jobs swapped`;
  },

  async hands() {
    // a run whose first fight goes on after half-time if nobody arranges anything
    let seed = 0, s, next;
    do { seed++; s = setup({ seed: `${seed}`, startingSeat: 0 }); next = both([0, 1].reduce((x, seat) => reduce(x, { type: 'vote', k: 0 }, { seat }), s)); } while (next.phase !== 'half');
    const r = await room({ seed: `${seed}`, speed: 1.5 }), [ana, ben] = r.pages, line = (seat) => r.at(seat, 'line').textContent(), held = (seat) => r.pages[seat].locator('.ht-half[aria-pressed="true"]').count();
    await same(r, s);
    // two votes for different opponents settle nothing, and a vote can be changed
    s = await move(r, s, 0, { type: 'vote', k: 0 });
    s = await move(r, s, 1, { type: 'vote', k: 1 });
    await same(r, s);
    assert.deepEqual([s.phase, await r.at(0, 'rival-1').getAttribute('aria-pressed'), await r.at(0, 'rival-2').textContent().then((t) => t.includes('Ben'))], ['choose', 'true', true]);
    s = await move(r, s, 1, { type: 'vote', k: 0 });
    await same(r, s);
    assert.equal(s.phase, 'plan');
    const id = (part, i) => s.own[part][i].id, order = (seat, part) => r.pages[seat].evaluate((p) => window.__mp.state.own[p].map((h) => h.id), part);
    // a half of the partner's only says what it is, one of mine is picked up; a second click on it puts it down
    await r.press(0, `half-${id(1, 0)}`);
    assert.equal(await held(0), 0);
    await r.press(0, `half-${id(0, 0)}`);
    assert.equal(await held(0), 1);
    await r.press(0, `half-${id(0, 0)}`);
    assert.equal(await held(0), 0);
    // by mouse: the partner sees it, too
    const from = await r.at(0, `half-${id(0, 0)}`).boundingBox(), to = await r.at(0, `half-${id(0, 2)}`).boundingBox(), mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
    await ana.mouse.move(...mid(from)); await ana.mouse.down(); await ana.mouse.move(from.x + 60, from.y + 30, { steps: 3 }); await ana.mouse.move(...mid(to), { steps: 6 });
    assert.equal(await ana.locator('.ht-half.is-target').count(), 1);
    await ana.mouse.up();
    s = reduce(s, { type: 'swap', a: 0, b: 2 }, { seat: 0 });
    await same(r, s);
    // a drag that ends nowhere changes nothing
    await r.at(0, `half-${id(0, 1)}`).evaluate((node) => addEventListener('pointerup', () => node.click(), { once: true })); // as Enter does it, in the moment the drag ends
    await ana.mouse.move(...mid(to)); await ana.mouse.down(); await ana.mouse.move(640, 700, { steps: 5 }); await ana.mouse.up();
    await same(r, s);
    assert.equal(await r.at(0, `half-${id(0, 1)}`).getAttribute('aria-pressed'), 'true', 'a key counts right after a drag, too');
    await r.press(0, `half-${id(0, 1)}`);
    assert.equal(await held(0), 0);
    // by keyboard: the focus shows what a piece is, Enter picks it up, and the piece keeps the focus
    await ben.keyboard.press('Tab');
    await r.at(1, `half-${id(1, 1)}`).focus();
    assert.match(await line(1), new RegExp(`^${id(1, 1)}`, 'i'));
    await ben.keyboard.press('Enter');
    await r.at(1, `half-${id(1, 3)}`).focus();
    await ben.keyboard.press('Enter');
    s = reduce(s, { type: 'swap', a: 1, b: 3 }, { seat: 1 });
    await same(r, s);
    assert.equal(await ben.evaluate(() => document.activeElement.dataset.halfId), id(1, 1), 'the focus stays on the piece');
    // the opponent and the boss explain themselves: by mouse, by keyboard, by a click
    await ana.mouse.move(640, 230);
    assert.match(await line(0), /health\. Hits you for \d+/);
    await r.at(0, 'boss').hover();
    assert.match(await line(0), /^The boss/);
    await ana.mouse.move(5, 400);
    await r.at(1, 'opponent').focus();
    assert.match(await line(1), /only Ana can read when|Only Ana can read when/);
    // Ready can be taken back
    s = await move(r, s, 0, { type: 'ready', on: true });
    await same(r, s);
    assert.match(await r.at(1, 'partner').textContent(), /Ready/);
    assert.equal(await r.at(0, 'ready').getAttribute('aria-pressed'), 'true');
    s = await move(r, s, 0, { type: 'ready', on: false });
    s = await move(r, s, 1, { type: 'ready', on: true });
    assert.equal(s.phase, 'plan');
    const fight = async () => { s = await move(r, s, 0, { type: 'ready', on: true }); for (const seat of [0, 1]) await r.at(seat, 'skip').waitFor({ timeout: 10000 }); };
    await fight();
    // speed and skip are for my own screen
    await r.press(0, 'speed');
    assert.deepEqual([await r.at(0, 'speed').getAttribute('aria-pressed'), await r.at(1, 'speed').getAttribute('aria-pressed')], ['true', 'false']);
    await r.press(0, 'skip');
    await r.at(0, 'skip').waitFor({ state: 'detached', timeout: 3000 });
    assert.equal(await r.at(1, 'skip').count(), 1, 'the partner still watches');
    if (s.phase === 'half') {
      // whoever has seen the fight goes on; the partner's page shows it as soon as it has finished
      s = await move(r, s, 0, { type: 'swap', a: 0, b: 1 });
      assert.equal(await r.at(1, 'skip').count(), 1);
      await same(r, s);
      const before = await order(0, 0);
      await r.press(0, `half-${id(0, 2)}`); await r.press(0, `half-${id(0, 3)}`); // a second exchange
      await pause(300);
      assert.deepEqual(await order(0, 0), before, 'one exchange each');
      await r.press(0, 'swap-back');
      s = reduce(s, { type: 'swap', a: 0, b: 1 }, { seat: 0 });
      await same(r, s);
      assert.equal(await r.at(0, 'swap-back').count(), 0);
    } else assert.fail(`expected half-time, got ${s.phase}`);
    // with less motion nothing moves, and the fight can still be followed
    await ana.emulateMedia({ reducedMotion: 'reduce' });
    s = await move(r, s, 1, { type: 'ready', on: true });
    await fight();
    await r.at(0, 'chain').locator('.is-us').first().waitFor({ timeout: 8000 });
    assert.deepEqual(await ana.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50 && document.querySelector('.g-headstails').contains(a.effect.target)).length), 0);
    assert.ok(await ana.locator('.ht-animal[data-light="acting"], .ht-animal[data-light="done"]').count() > 0);
    await r.press(0, 'skip'); await r.press(1, 'skip');
    await same(r, s);
    // a busy computer draws only now and then, and every step of a fight waits for its picture; a covered window draws none, and the fight ends all the same
    const chain = both(scene(CHAIN, [['tortoise', 'pangolin'], ['hedgehog', 'lion']], { hearts: 3 })), steps = chain.fight.steps.slice(0, 60), beats = beatsOf(steps).length;
    const time = async (n) => {
      const took = ben.evaluate(() => new Promise((ok) => {
        const frame = document.querySelector('.ht-frame'); let from = 0;
        new MutationObserver((all, o) => { if (frame.dataset.phase === 'fight') from ||= performance.now(); else if (from) { o.disconnect(); ok(performance.now() - from); } }).observe(frame, { attributes: true, attributeFilter: ['data-phase'] });
      }));
      await pose(r, view({ ...chain, last: { ...chain.last, n }, fight: { ...chain.fight, steps, n } }, 1), 'view');
      return took;
    };
    await ben.evaluate(() => { window.__mp.speed = 4; window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 100); });
    const slow = await time(5000);
    assert.ok(slow > beats * 95, `${beats} steps, each of them drawn, in ${slow} ms`);
    await ben.evaluate(() => { window.requestAnimationFrame = () => 0; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
    const covered = await time(6000);
    assert.ok(covered < beats * 95, `${beats} steps without a picture took ${covered} ms`);
    await r.close();
    return `votes, clicks, a drag, the keyboard, Ready, speed, skip, the exchange at half-time, less motion and a browser that hardly draws (seed ${seed}; ${beats} steps, ${Math.round(slow)} and ${Math.round(covered)} ms)`;
  },

  /** My partner does something while my mouse button is down. The click counts all the same, so what I press has to stay where it is. */
  async press() {
    const r = await room({ speed: 60 }), [ana] = r.pages;
    let s = setup({ seed: '7', startingSeat: 0 });
    const can = (seat) => [0, 1, 2, 3].map((k) => ({ type: 'buy', k })).find((a) => reduce(s, a, { seat }) !== s);
    const press = async (id, mine, theirs) => {
      const b = await r.at(0, id).boundingBox();
      await ana.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await ana.mouse.down();
      s = await same(r, await move(r, s, 1, theirs));
      await ana.mouse.up();
      s = await same(r, reduce(s, mine, { seat: 0 }));
    };
    await same(r, s);
    await press('rival-1', { type: 'vote', k: 0 }, { type: 'vote', k: 1 });
    s = await same(r, await move(r, s, 1, { type: 'vote', k: 0 }));
    await press('ready', { type: 'ready', on: true }, { type: 'swap', a: 0, b: 1 });
    s = await move(r, s, 0, { type: 'ready', on: false });
    s = await play(r, s, { until: (x) => x.phase === 'reward' });
    const mine = can(0);
    await press(`buy-${mine.k + 1}`, mine, can(1));
    await r.close();
    return 'a vote, Ready and a purchase, each with a move of the partner between pressing and letting go';
  },

  async phone() {
    const r = await room({ width: 360, height: 640, touch: true, partner: LONG }), looked = new Set();
    const s = await play(r, setup({ seed: '7', startingSeat: 0 }), {
      async each(s) { for (const [seat, page] of r.pages.entries()) await tidy(page, `${s.phase} at stop ${s.stop + 1}, seat ${seat}`, true); looked.add(s.phase); await r.snap(0, `phone-${s.stop + 1}-${s.phase}`); },
      async fight() { const page = r.pages[1]; await r.at(1, 'skip').waitFor({ timeout: 8000 }).catch(() => {}); if (await r.at(1, 'skip').count()) await tidy(page, 'a fight', true); },
    });
    assert.deepEqual([...looked].sort(), ['choose', 'half', 'over', 'plan', 'reward']);
    await r.close();
    return `a run ${s.won ? 'won' : 'lost'} at stop ${s.stop + 1} at 360 × 640, everything reachable, nothing cut off`;
  },

  async sizes() {
    const sizes = [[360, 640], [390, 844], [768, 1024], [1024, 768], [940, 800], [1280, 800], [1920, 1080], [2560, 1440]], r = await room({ speed: 1, partner: LONG }), page = r.pages[1];
    const plan = scene(FULL, [['sloth', 'porcupine'], ['shark', 'lyrebird']]), half = both(plan), before = scene(CHAIN, [['tortoise', 'pangolin'], ['hedgehog', 'lion']], { hearts: 3 }), chain = both(before);
    const reward = { ...plan, phase: 'reward', coins: [18, 18], offers: [[{ id: 'shark', sold: false }, { id: 'hedgehog', sold: false }, { id: 'sloth', sold: true }], [{ id: 'crocodile', sold: false }, { id: 'pangolin', sold: true }, { id: 'lyrebird', sold: false }]], fight: { ...half.fight, now: { ...half.fight.now, over: { won: true, why: 'down' } } } };
    const met = { ...plan, foe: { ...plan.foe, known: [true, true], met: true }, tries: 1, hearts: 2 }, choose = { ...plan, phase: 'choose', foe: null, foes: [plan.foe, { ...plan.foe, abilities: [ability('woodpecker', 'crocodile', 14)], times: 1 }], votes: [0, 1] };
    assert.equal(half.phase, 'half');
    let n = 1000;
    const show = async (s, way) => { n += 1; await pose(r, { ...view({ ...s, last: { ...s.last, n }, fight: s.fight && { ...s.fight, n } }, 1) }, way); };
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const [name, s] of Object.entries({ choose, plan, met, half, reward })) {
        await show(s, 'match');
        if (await r.at(1, 'skip').count()) await r.press(1, 'skip');
        await tidy(page, `${name} at ${width} × ${height}`, width < 500 || height < 500);
        await r.snap(1, `${width}x${height}-${name}`);
      }
    }
    // the fight with the longest chains, on the smallest screen and on a big one, and the chat that opens in the middle of it
    for (const [width, height, later] of [[360, 640, 360], [1280, 800, 940]]) {
      await page.setViewportSize({ width, height });
      await show(before, 'match');
      await show(chain, 'view');
      await r.at(1, 'skip').waitFor({ timeout: 8000 });
      const deepest = async () => page.locator('.ht-token.is-us').count();
      let most = 0;
      for (let i = 0; i < 20 && most < 4; i++) { await pause(250); most = Math.max(most, await deepest()); }
      assert.equal(most, 4, 'a chain of four');
      await tidy(page, `a chain of four at ${width} × ${height}`);
      await page.waitForFunction(() => document.querySelectorAll('.ht-token.is-us .ht-n').length === 5, null, { timeout: 3000 }); // the Beaver has two numbers, the others one
      await r.snap(1, `${width}x${height}-chain`);
      await page.setViewportSize({ width: later, height });
      await tidy(page, `the same fight at ${later} × ${height}`);
      await r.press(1, 'skip');
      await tidy(page, `after it at ${later} × ${height}`);
      // the thin wires follow: each ends at a head
      await show(scene('rooster pangolin,tortoise crocodile,wolf gecko,hedgehog scorpion', [['sloth', 'porcupine'], ['shark', 'lyrebird']]), 'match');
      await pause(400);
      const ends = () => page.evaluate(() => [...document.querySelectorAll('.ht-wire-end')].map((n) => { const r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [...document.querySelectorAll('.ht-team .is-head > .ht-art')].some((a) => { const b = a.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom; }); }));
      assert.deepEqual(await ends(), [true, true, true]);
      await page.setViewportSize({ width, height });
      await pause(300);
      assert.deepEqual(await ends(), [true, true, true]);
    }
    await r.close();
    return `${sizes.length} sizes, the longest chain, and a game area that changes in the middle of a fight`;
  },

  async hostile() {
    const r = await room({ speed: 30 }), page = r.pages[1], good = plain(view(scene(FULL, [['sloth', 'porcupine'], ['shark', 'lyrebird']]), 1));
    const damage = () => page.evaluate(() => ({ ran: window.pwned ?? 0, markup: document.querySelectorAll('img').length })), none = { ran: 0, markup: 0 };
    const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL), many = (v, n = 600) => Array(n).fill(v);
    const lost = view(both(both(scene('owl hen,sloth gecko,possum hen,cat gecko', [['hedgehog', 'porcupine'], ['wolf', 'lion']]))), 1), half = plain(view(both(scene(CHAIN, [['tortoise', 'pangolin'], ['hedgehog', 'lion']])), 1)), fight = half.fight;
    const steps = ['round', 'chain', 'attack', 'wake', 'act', 'foe', 'hit', 'hurt', 'shield', 'heal', 'fshield', 'fheal', 'rage', 'rouse', 'hush', 'mute', 'saved', 'steal', 'slam', 'stop', 'over', '__proto__', EVIL].flatMap((t) => [{ t }, { t, i: EVIL, by: EVIL, ev: EVIL, n: EVIL, k: EVIL, a: EVIL, hp: EVIL, shield: EVIL, block: EVIL, plus: EVIL, why: EVIL, won: EVIL }, { t, i: 9, by: 'a7', ev: '__proto__', n: 1e300, k: -4, a: 5, hp: -1, shield: 1e99, block: 3, plus: 1e9 }]);
    const bad = [leaves(good), leaves(half), leaves(lost), { ...half, fight: { ...fight, steps } }, { ...half, fight: { ...fight, steps: many(steps, 90).flat() } }, { ...half, fight: { ...fight, steps: EVIL, team: many(EVIL), foe: EVIL, now: EVIL, from: EVIL } },
      { ...half, fight: { ...fight, team: fight.team.map(() => ({ head: '__proto__', tail: 'constructor', hl: EVIL, tl: 1e9 })), now: { ...fight.now, tally: many({ acts: EVIL, hit: 1e300, shield: EVIL, heal: -1 }), over: { won: EVIL, why: EVIL } } } },
      { ...good, own: [many({ id: 'wolf', lv: 1e9 }), many({ id: EVIL, lv: EVIL })] }, { ...good, own: EVIL, foe: null }, { ...good, foe: { ...good.foe, abilities: many({ head: EVIL, tail: EVIL, n: EVIL, times: 1e9 }), later: EVIL } }, { ...good, boss: EVIL, hearts: 1e9, stop: 99, votes: EVIL, ready: EVIL, swapped: many(EVIL) },
      { ...good, phase: 'choose', foes: many(EVIL) }, { ...good, phase: 'choose', foes: null }, { ...good, phase: 'reward', offer: many({ id: EVIL, sold: EVIL }), coins: [EVIL, 1e300], fight: null }, { ...good, phase: 'half', fight: null }, { ...good, phase: 'over', won: EVIL }, { ...good, phase: '__proto__' }, { ...good, heads: EVIL }, {}, [], EVIL, 7, null];
    let n = 500, came = 0;
    for (const way of ['match', 'view']) for (const [k, state] of bad.entries()) {
      n += 1;
      came += await pose(r, state && typeof state === 'object' && !Array.isArray(state) ? { ...state, last: { n, type: EVIL, seat: EVIL }, ...(state.fight ? { fight: { ...state.fight, n } } : {}) } : state, way, false);
      await pause(180);
      assert.deepEqual(await damage(), none, `${way} ${k}`);
      assert.ok(await page.evaluate(() => document.querySelectorAll('.g-headstails.ht *').length) < 4000, `${way} ${k}: no list is endless`);
      await page.evaluate(() => document.querySelector('[data-testid="skip"]')?.click()); // the forged end of a run lies over it
    }
    assert.ok(came >= bad.length * 1.5, `only ${came} of ${bad.length * 2} got as far as the game`);
    await pose(r, good);
    await page.waitForFunction(() => document.querySelectorAll('.g-headstails .ht-animal [data-half-id]').length === 8 && document.querySelector('[data-testid="ready"]'));
    assert.deepEqual((await shown(page)).team, good.own[0].slice(0, 4).map((h, i) => [h.id, good.own[1][i].id]), 'an honest state brings everything back');
    assert.deepEqual(await damage(), none);
    await r.close();

    // a guest who sends moves that are not allowed
    const q = await room({ speed: 30 }), before = JSON.stringify(await q.state(0));
    await q.pages[1].evaluate((EVIL) => {
      const { api } = window.__mp;
      for (const a of [{ type: 'swap', a: 0, b: 1 }, { type: 'buy', k: 0 }, { type: 'ready', on: true }, { type: 'vote', k: 2 }, { type: 'vote', k: EVIL }, { type: 'vote' }, { type: '__proto__' }, { type: EVIL }, {}, { type: 'vote', k: { valueOf: 0 } }, { type: 'vote', k: [0] }, { type: 'swap', a: EVIL, b: -1 }, { type: 'ready', on: EVIL }]) api.dispatch(a);
      window.__mp.transport.send({ t: 'action', a: EVIL }); window.__mp.transport.send(EVIL);
    }, EVIL);
    await pause(1200);
    assert.equal(JSON.stringify(await q.state(0)), before, 'none of it counts');
    assert.equal(await q.pages[0].evaluate(() => document.querySelectorAll('img').length + (window.pwned ?? 0)), 0);
    await q.close();
    return `${bad.length * 2} hostile states, ${came} of them got as far as the game, and 13 wrong moves`;
  },
};

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let failed = 0;
for (const [name, part] of Object.entries(PARTS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const from = Date.now();
  try { console.log(`ok    ${name.padEnd(8)} ${await part()} (${Math.round((Date.now() - from) / 1000)} s)`); } catch (err) { failed++; console.log(`FAIL  ${name.padEnd(8)} (${Math.round((Date.now() - from) / 1000)} s)\n${err.stack ?? err}`); }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
