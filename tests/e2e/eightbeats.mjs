// Plays Eight Beats through the real pages on both seats: node tests/e2e/eightbeats.mjs [part ...] [--shots=dir] [--headed]
// The two pages lie side by side in the harness, each one complete, with its own connection. In two tabs Chrome gives the one in the back
// next to no processor time on a busy PC.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { climb, tableFor, ways } from '../../dev/eightbeats-plans.mjs';
import { startServer } from '../../dev/serve.mjs';
import { createRng } from '../../js/core/rng.js';
import { stage } from '../../js/games/eightbeats/beats.js';
import { BOSS, forecast, isOver, reduce, setup } from '../../js/games/eightbeats/logic.js';
import { endLine, enemyName, monsterName } from '../../js/games/eightbeats/words.js';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(0), PORT = server.address().port; // any free one
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SPEED = 14; // the playback, see play.js
const ROOT = '.g-eightbeats';

// ---------------------------------------------------------------- opening it

/** Runs in both pages: a fast playback, and a state to begin with, if put() has left one. */
const prepare = (speed) => {
  try { // the host keeps the match in its storage and looks there when its page loads
    const wanted = localStorage.getItem('test:state'), key = wanted && new URLSearchParams(location.search).get('role') === 'host' && Object.keys(localStorage).find((k) => k.startsWith('mp:room:'));
    if (key) { const saved = JSON.parse(localStorage.getItem(key)); saved.match.state = JSON.parse(wanted); localStorage.setItem(key, JSON.stringify(saved)); localStorage.removeItem('test:state'); }
  } catch { /* no storage, no match */ }
  const wait = setInterval(() => { if (window.__mp) { clearInterval(wait); window.__mp.speed = speed; } }, 5);
};
const css = (width, height) => `body iframe { flex: 0 0 ${width}px !important; height: ${height}px; border: 0; border-radius: 0 }`;

/** Both players side by side, each on a page of `width` × `height`. */
async function open(t, { width = 1280, height = 800, touch = false, seed = 'e2e', speed = SPEED, reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 2 * width + 40, height: height + 60 }, hasTouch: touch, isMobile: touch, reducedMotion });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  const page = await context.newPage();
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) t.problems.push(`console: ${m.text()}`); });
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=eightbeats&seed=${encodeURIComponent(seed)}`);
  const style = await page.addStyleTag({ content: css(width, height) });
  const g = { page, touch, seats: [] };
  g.find = async (seat) => { const f = await (await page.waitForSelector(seat ? '#guest' : '#host')).contentFrame(); await f.waitForSelector(`${ROOT} [data-testid="strip"]`, { state: 'attached', timeout: 45000 }); g.seats[seat] = f; };
  /** Loads the page of a seat again, as if the player had pressed F5. */
  g.reload = async (seat) => { const old = g.seats[seat]; await page.click(seat ? '#rg' : '#rh'); await old.waitForFunction(() => false, null, { timeout: 300 }).catch(() => {}); await g.find(seat); };
  g.size = async (w, h) => { await page.setViewportSize({ width: 2 * w + 40, height: h + 60 }); await style.evaluate((n, text) => { n.textContent = text; }, css(w, h)); await pause(250); };
  await g.find(0); await g.find(1);
  return g;
}
const snap = async (g, seat, name) => { if (shots) await g.page.locator(seat ? '#guest' : '#host').screenshot({ path: `${shots}/${name}.png` }); };

// ---------------------------------------------------------------- watching

const stateOf = (seat) => seat.evaluate(() => window.__mp?.state ?? null);
/** Waits until both have the same state after action number `atLeast`. */
async function both(g, atLeast = 0, timeout = 20000) {
  for (const end = Date.now() + timeout; ; await pause(20)) {
    const [a, b] = await Promise.all(g.seats.map((s) => stateOf(s).catch(() => null)));
    if (a && b && a.last.n >= atLeast && JSON.stringify(a) === JSON.stringify(b)) return a;
    if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
  }
}
const still = (seat, timeout = 40000) => seat.waitForFunction((r) => { const f = document.querySelector(`${r} .eb-frame`); return f && f.dataset.playing !== '1'; }, ROOT, { timeout });
const settled = (g) => Promise.all(g.seats.map((s) => still(s)));

/** Runs in the page: everything that stands on the screen, as numbers. */
function read(root) {
  root = document.querySelector(root);
  const q = (id) => root.querySelector(`[data-testid="${id}"]`), num = (n) => Number(n.textContent.replace('−', '-'));
  const gauge = (n) => { const now = num(n.querySelector('b')), then = n.querySelector('.eb-then b'); return [now, then ? num(then) : now]; };
  const { screen } = root.querySelector('.eb-frame').dataset, seat = window.__mp.api.seat, side = (on) => [on(q('ready').getAttribute('aria-pressed') === 'true'), on(q('mate').dataset.ready === '1')];
  const [mine, theirs] = side((x) => x), out = { screen, health: gauge(q('health')), ready: seat ? [theirs, mine] : [mine, theirs] };
  if (screen === 'choice') return { ...out, title: q('choice-title').textContent, picked: [...root.querySelectorAll('.eb-offer')].findIndex((n) => n.getAttribute('aria-pressed') === 'true'), theirs: [...root.querySelectorAll('.eb-chip')].findIndex((n) => n.dataset.picked === '1'), offers: root.querySelectorAll('.eb-offer').length };
  return {
    ...out, hp: gauge(q('foe').querySelector('.eb-hp')), foe: q('foe').querySelector('h2').textContent,
    rows: [0, 1].map((s) => [...q(`lane-${s}`).querySelectorAll('.eb-block')].map((n) => ({ m: Number(n.dataset.testid.split('-')[2]), k: Number(n.dataset.k), at: Number(n.style.getPropertyValue('--at')) })).sort((a, b) => a.at - b.at)),
    hits: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, q(`hit-${i + 1}`)]).filter(([, n]) => n.dataset.kind === 'both' || n.dataset.kind === 'one').map(([b, n]) => [b, num(n.querySelector('b'))])),
    attacks: [...root.querySelectorAll('.eb-attack')].filter((n) => !n.dataset.under).map((n) => [Number(n.style.getPropertyValue('--at')), n.dataset.state]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)),
  };
}
const seen = (seat) => seat.evaluate(read, ROOT);

/** What stands on both screens is what the rules say. */
async function compare(g, s) {
  await settled(g);
  for (const [me, seat] of g.seats.entries()) {
    let now, want;
    if (s.phase === 'plan') {
      const f = forecast(s);
      want = { screen: 'board', health: [s.health, Math.max(0, s.health - f.loss)], ready: s.ready, hp: [s.fight.hp, f.hp], foe: enemyName(s.fight.foe), rows: s.rows.map((row) => row.map(({ m, k, at }) => ({ m, k, at }))), hits: Object.fromEntries(f.steps.filter((e) => e.t === 'hit').map((e) => [e.b, e.n])) };
    } else if (s.phase !== 'over') want = { screen: 'choice', health: [s.health, s.health], ready: s.ready, picked: s.picks[me] ?? -1, theirs: s.picks[1 - me] ?? -1, offers: s.phase === 'camp' ? 1 + s.teams[me].length : s.offers[me].length };
    else want = { screen: 'choice', health: [s.health, s.health] };
    for (const end = Date.now() + 5000; ; await pause(40)) { // a message may still be on its way to the screen
      now = await seen(seat);
      if (Object.keys(want).every((k) => JSON.stringify(now[k]) === JSON.stringify(want[k])) || Date.now() > end) break;
    }
    for (const k of Object.keys(want)) assert.deepEqual(now[k], want[k], `seat ${me}, ${k}, after action ${s.last.n}`);
    if (now.attacks) assert.ok(now.attacks.every(([at, state]) => state === 'gone' || (at >= 1 && at <= 9)), 'every attack has its place');
  }
}

// ---------------------------------------------------------------- playing

const at = (seat, id) => seat.locator(`${ROOT} [data-testid="${id}"]`);
const press = (g, seat, id) => (g.touch ? at(g.seats[seat], id).tap({ timeout: 10000 }) : at(g.seats[seat], id).click({ timeout: 10000 }));
const middle = async (node) => { const b = await node.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

const ways_to_lay = {
  async taps(g, seat, { m, k, at: b }) { await press(g, seat, `move-${m}-${k}`); await press(g, seat, `cell-${b}`); },
  async drag(g, seat, { m, k, at: b }) {
    const f = g.seats[seat], [x, y] = await middle(at(f, `move-${m}-${k}`)), [tx, ty] = await middle(at(f, `cell-${b}`));
    await g.page.mouse.move(x, y); await g.page.mouse.down(); await g.page.mouse.move((x + tx) / 2, (y + ty) / 2, { steps: 3 }); await g.page.mouse.move(tx, ty, { steps: 3 }); await g.page.mouse.up();
  },
  async keys(g, seat, { m, k, at: b }) {
    await g.page.locator(seat ? '#guest' : '#host').focus(); // the page of this seat, not the harness around it
    await at(g.seats[seat], `move-${m}-${k}`).focus(); await g.page.keyboard.press('Enter'); await g.page.keyboard.press(String(b));
  },
};
async function lay(g, seat, x, how) {
  const { last } = await both(g);
  await ways_to_lay[how](g, seat, x);
  const s = await both(g, last.n + 1).catch((err) => { throw new Error(`${err.message}\nafter ${how} ${JSON.stringify(x)} on seat ${seat}`); });
  assert.deepEqual(s.rows[seat].find((y) => y.m === x.m), { m: x.m, k: x.k, at: x.at }, `${how}: the move lies where it was put`);
  return s;
}
async function ready(g, seat) { const { last } = await both(g); await press(g, seat, 'ready'); return both(g, last.n + 1); }

// ---- a pair that plays well, so that a run has everything in it

/** Rows for both, and what to choose. The same state always gets the same answer. */
function decide(s) {
  const rng = createRng(`${s.seed}/${s.r}`);
  if (s.phase !== 'plan') return [0, 1].map((seat) => (s.phase === 'camp' ? 1 : rng.int(s.offers[seat].length)));
  const { foe, hp, max, round, carry } = s.fight, w = stage({ foe, hp, round, carry, teams: s.teams, relics: s.relics.map((r) => r.id), health: s.health }), rows = s.teams.map(ways);
  return climb(w, rows, tableFor(foe, { samples: 2 })[Math.min(round + 1, 5)], max, rng, 2).best.map((i, seat) => rows[seat][i].laid.map((x) => ({ ...x })));
}
/** The same run without the pages. Gives back every state on the way. */
function rehearse(seed) {
  const all = [setup({ seed })];
  const go = (seat, a) => { const s = all.at(-1), next = reduce(s, { ...a, r: s.r }, { seat, now: all.length * 9000 }); if (next !== s) all.push(next); };
  for (let i = 0; i < 60 && !isOver(all.at(-1)); i++) {
    const s = all.at(-1), plan = decide(s);
    for (const seat of [0, 1]) if (s.phase === 'plan') for (const x of plan[seat]) go(seat, { type: 'lay', ...x }); else go(seat, { type: 'pick', i: plan[seat] });
    go(0, { type: 'ready', on: true }); go(1, { type: 'ready', on: true });
  }
  return all;
}
let good = null;
/** A seed with which that pair wins, and all the states of its run. */
const winning = () => { for (let i = 0; !good; i++) { const all = rehearse(`run ${i}`); if (all.at(-1).won) good = { seed: `run ${i}`, all }; } return good; };

/** Puts the match into another state, as if it had come to that. */
async function put(g, state) {
  const s = structuredClone(state);
  s.last = { ...s.last, n: (await both(g)).last.n + 2 };
  await g.seats[0].evaluate((x) => localStorage.setItem('test:state', JSON.stringify(x)), s);
  await g.reload(0);
  const now = await both(g, s.last.n);
  await settled(g);
  return now;
}

// ---------------------------------------------------------------- what a screen must not do

/** Runs in the page: what lies outside, is cut off, is too small to read, or too small for a finger. */
async function faults([root, touch]) {
  root = document.querySelector(root);
  const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < 4000); // the card at the end rises into its place, for example
  await Promise.all(moving.map((a) => a.finished.catch(() => {})));
  const R = root.getBoundingClientRect(), out = new Set(), shown = (n) => n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && n.getClientRects().length;
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) out.add('the page scrolls');
  for (const n of root.querySelectorAll('button, h2, h3, p, b, small, span')) {
    if (!shown(n) || n.closest('.eb-tip, .eb-sr, [aria-hidden="true"]')) continue;
    const r = n.getBoundingClientRect(), name = `${n.dataset.testid ?? n.className} "${n.textContent.slice(0, 30)}"`;
    if (r.right > R.right + 1 || r.left < R.left - 1 || r.bottom > R.bottom + 1 || r.top < R.top - 1) out.add(`outside: ${name}`);
    if (!n.children.length && n.textContent && n.scrollWidth > n.clientWidth + 1 && n.clientWidth && getComputedStyle(n).display !== 'inline') out.add(`cut off: ${name}`);
    if (!n.children.length && n.textContent.trim()) for (let up = n.parentElement; up && up !== root; up = up.parentElement) { // or by a box around it
      const u = getComputedStyle(up).overflowX === 'visible' ? null : up.getBoundingClientRect();
      if (u && (r.right > u.right + 1 || r.left < u.left - 1 || r.bottom > u.bottom + 1 || r.top < u.top - 1)) out.add(`cut off by ${up.className}: ${name}`);
    }
    if (!n.children.length && n.textContent.trim() && parseFloat(getComputedStyle(n).fontSize) < 9.4) out.add(`tiny: ${name} ${getComputedStyle(n).fontSize}`);
    if (touch && n.tagName === 'BUTTON' && getComputedStyle(n).pointerEvents !== 'none' && (r.width < 39.5 || r.height < 39.5)) out.add(`hard to hit: ${name} ${Math.round(r.width)} × ${Math.round(r.height)}`);
  }
  for (const n of root.querySelectorAll('.eb-choice, .eb-hand, .eb-mate, .eb-foe__info, .eb-move, .eb-who, .eb-offer')) if (shown(n) && n.scrollHeight > n.clientHeight + 2) out.add(`too tall inside: ${n.dataset.testid ?? n.className} ${n.scrollHeight} > ${n.clientHeight}`);
  return [...out];
}

const parts = {
  async 'a whole run by clicking, with three reloads'(t) {
    const { seed, all } = winning(), g = await open(t, { seed }), hows = ['taps', 'drag', 'keys'];
    let s = await both(g), n = 0, rounds = 0;
    assert.deepEqual([s.path, s.teams], [all[0].path, all[0].teams], 'the seed makes the run');
    while (!isOver(s)) {
      await compare(g, s);
      const plan = decide(s);
      if (s.phase === 'plan') {
        for (const seat of [0, 1]) for (const x of plan[seat]) { s = await lay(g, seat, x, hows[n++ % 3]); if (n < 8) await compare(g, s); }
        await compare(g, s);
        const said = forecast(s), { health } = s;
        s = await ready(g, 0);
        assert.deepEqual(s.ready, [true, false]);
        const reload = rounds === 1 ? 1 : rounds === 3 ? 0 : -1; // once each, right in the middle of a playback
        s = await ready(g, 1);
        assert.equal(s.health, Math.max(0, health - said.loss), 'the health the board promised');
        if (s.phase === 'plan') assert.equal(s.fight.hp, said.hp, 'the enemy has what the board promised');
        if (reload >= 0) { await g.reload(reload); s = await both(g); assert.equal((await seen(g.seats[reload])).screen, s.phase === 'plan' ? 'board' : 'choice', 'back at the decision, without the playback'); }
        rounds++;
      } else {
        for (const seat of [0, 1]) { const { last } = await both(g); await press(g, seat, `offer-${plan[seat]}`); s = await both(g, last.n + 1); await compare(g, s); }
        if (s.phase === 'camp') { await g.reload(0); s = await both(g); await compare(g, s); }
        s = await ready(g, 0); s = await ready(g, 1);
      }
    }
    await compare(g, s);
    assert.deepEqual([s.won, s.stop], [true, BOSS]);
    for (const seat of g.seats) assert.match(await seat.locator(`${ROOT} .eb-dock`).innerText(), new RegExp(`You beat ${enemyName(s.path[3])}[\\s\\S]*${endLine(s).replace(/[.]/g, '\\.')}`), 'the end says how far we came and how long we planned');
    t.note(`${rounds} rounds, ${n} moves laid; ${endLine(s)}`);
    await snap(g, 0, 'e2e-end');
    const [host] = g.seats, id = await host.evaluate(() => window.__mp.session.match.id);
    await host.getByRole('button', { name: 'Play again' }).click();
    await host.waitForFunction((old) => window.__mp.session.match.id !== old && window.__mp.state?.last.n <= 1, id, { timeout: 15000 });
    s = await both(g);
    await compare(g, s);
    assert.equal(s.stop, 0);
  },

  async 'a phone: every screen fits, every target is large enough, everything by tapping'(t) {
    const { all } = winning(), g = await open(t, { width: 360, height: 640, touch: true });
    const check = async (what) => { for (const [i, seat] of g.seats.entries()) assert.deepEqual(await seat.evaluate(faults, [ROOT, true]), [], `${what}, seat ${i}`); };
    let s = await both(g);
    await check('the first board');
    for (const x of decide(s)[0]) s = await lay(g, 0, x, 'taps');
    await compare(g, s); await check('laid');
    const [first] = s.rows[0];
    await press(g, 0, `block-0-${first.m}`);
    assert.equal((s = await both(g, s.last.n + 1)).rows[0].length, decide(s)[0].length - 1, 'a tap takes a move back');
    await press(g, 0, 'mon-0-0');
    assert.match(await at(g.seats[0], 'tip').innerText(), new RegExp(`^${monsterName(s.teams[0][0])}`), 'a tap on a piece tells all about it');
    await check('with the card open');
    await press(g, 0, 'mon-0-0');
    assert.ok(await at(g.seats[0], 'tip').isHidden(), 'and another tap puts it away');
    const full = all.filter((x) => x.phase === 'plan' && x.rows[0].length && x.rows[1].length).sort((a, b) => b.teams.flat().length + b.relics.length - a.teams.flat().length - a.relics.length)[0];
    for (const [name, state] of Object.entries({ full, reward: all.findLast((x) => x.phase === 'reward'), camp: all.find((x) => x.phase === 'camp'), over: all.at(-1) })) {
      s = await put(g, state);
      await compare(g, s); await check(name); await snap(g, 0, `e2e-phone-${name}`);
    }
  },

  async 'laying: both rows are open, a move can be moved, taken back and replaced, and Ready too'(t) {
    const g = await open(t, { seed: 'laying' }), [host] = g.seats;
    let s = await both(g);
    s = await lay(g, 0, { m: 0, k: 1, at: 4 }, 'taps');
    await compare(g, s); // on the partner's screen as well
    const [x, y] = await middle(at(host, 'block-0-0')), [tx] = await middle(at(host, 'cell-6'));
    const from = await middle(at(host, 'cell-4'));
    await g.page.mouse.move(from[0], y); await g.page.mouse.down(); await g.page.mouse.move((from[0] + tx) / 2, y, { steps: 3 }); await g.page.mouse.move(tx, y, { steps: 3 }); await g.page.mouse.up();
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.rows[0], [{ m: 0, k: 1, at: 6 }], 'dragged along the strip');
    await host.evaluate((root) => addEventListener('pointerup', () => document.querySelector(`${root} [data-testid="move-0-1"]`).click(), { once: true }), ROOT); // as Enter does it, in the moment the drag ends
    s = await lay(g, 0, { m: 1, k: 0, at: 5 }, 'drag');
    assert.deepEqual(s.rows[0], [{ m: 1, k: 0, at: 5 }], 'what lies in the way goes back into the hand');
    assert.equal(await at(host, 'move-0-1').getAttribute('aria-pressed'), 'true', 'a key counts right after a drag, too');
    await g.page.keyboard.press('Escape');
    s = await lay(g, 1, { m: 0, k: 0, at: 5 }, 'keys');
    await compare(g, s);
    s = await ready(g, 1); await compare(g, s);
    s = await ready(g, 1); assert.deepEqual(s.ready, [false, false], 'Ready can be taken back');
    s = await ready(g, 1);
    const off = await middle(at(host, 'block-0-1'));
    await g.page.mouse.move(...off); await g.page.mouse.down(); await g.page.mouse.move(off[0], off[1] + 90, { steps: 3 }); await g.page.mouse.move(x, off[1] + 200, { steps: 3 }); await g.page.mouse.up();
    s = await both(g, s.last.n + 1);
    assert.deepEqual([s.rows[0], s.ready], [[], [false, true]], 'dragged off the strip; the partner stays ready');
    // Too early means as early as it goes, and a mouse sees beforehand what a move would do.
    await at(host, 'move-0-1').click(); await at(host, 'cell-1').hover();
    assert.equal((await seen(host)).hits[4], forecast(reduce(s, { type: 'lay', r: s.r, m: 0, k: 1, at: 4 }, { seat: 0, now: 0 })).steps.find((e) => e.t === 'hit' && e.b === 4)?.n, 'the number before it is laid');
    await at(host, 'cell-1').click();
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.rows[0], [{ m: 0, k: 1, at: 4 }]);
    await at(host, 'move-1-0').click(); await g.page.keyboard.press('Escape');
    assert.equal(await at(host, 'move-1-0').getAttribute('aria-pressed'), 'false', 'Escape puts it back');
    await compare(g, s);
  },

  async 'the playback: double speed, skip, and nobody waits for the other'(t) {
    const { seed } = winning(), g = await open(t, { seed, speed: 1 }), [host, guest] = g.seats;
    let s = await both(g);
    const plan = decide(s);
    for (const seat of [0, 1]) for (const x of plan[seat]) s = await lay(g, seat, x, 'taps');
    s = await ready(g, 0);
    const t0 = Date.now();
    s = await ready(g, 1);
    assert.ok((await seen(guest)).health[0] > 0 && await guest.locator(`${ROOT} .eb-frame[data-playing="1"]`).count(), 'it plays');
    await at(host, 'skip').click();
    await still(host, 1500);
    const skipped = Date.now() - t0;
    assert.ok(await guest.locator(`${ROOT} .eb-frame[data-playing="1"]`).count(), 'the other one goes on watching');
    if (s.phase === 'plan') { const [x] = decide(s)[0]; s = await lay(g, 0, x, 'taps'); assert.equal(s.rows[0].length, 1, 'and I plan on'); }
    await g.size(940, 800); // a panel opens beside the game while one watches and the other plans
    if (s.phase === 'plan') for (const [i, x] of decide({ ...s, rows: [[], []] })[0].entries()) if (i) { s = await lay(g, 0, x, 'drag'); break; }
    for (const seat of g.seats) assert.deepEqual(await seat.evaluate(faults, [ROOT, false]), [], 'in the narrower area');
    await still(guest);
    const whole = Date.now() - t0;
    await compare(g, s);
    // The rest of this round at double speed on one page.
    if (s.phase === 'plan') {
      s = await ready(g, 0);
      s = await ready(g, 1);
      const from = Date.now();
      await at(host, 'fast').click();
      assert.equal(await at(host, 'fast').getAttribute('aria-pressed'), 'true');
      await still(host); const quick = Date.now() - from;
      await still(guest); const slow = Date.now() - from;
      assert.ok(quick < slow * 0.75, `double speed: ${quick} ms against ${slow} ms`);
      t.note(`a round takes ${(slow / 1000).toFixed(1)} s, ${(quick / 1000).toFixed(1)} s at double speed`);
    }
    t.note(`skipped after ${skipped} ms, watched to the end in ${(whole / 1000).toFixed(1)} s`);
  },

  async 'every piece explains itself, by mouse and by keyboard'(t) {
    const { all } = winning(), g = await open(t, {}), [host] = g.seats;
    const s = await put(g, all.filter((x) => x.phase === 'plan' && x.relics.length > 1 && x.rows[0].length && x.rows[1].length).at(-1)), tip = at(host, 'tip');
    const pieces = ['enemy', 'health', ...[0, 1, 2, 3, 4].map((i) => `stop-${i}`), ...s.relics.map((r) => `relic-${r.id}`), ...s.teams[0].flatMap((_, m) => [`mon-0-${m}`, `move-${m}-0`, `move-${m}-1`]), ...s.teams[1].map((_, m) => `mon-1-${m}`), ...s.rows.flatMap((row, seat) => row.map((x) => `block-${seat}-${x.m}`)), ...forecast(s).steps.filter((e) => e.t === 'hit').map((e) => `hit-${e.b}`)];
    const texts = new Map();
    for (const id of pieces) {
      await at(host, id).hover();
      await host.waitForFunction(([r, i]) => document.querySelector(`${r} [data-testid="${i}"]`)?.getAttribute('aria-describedby') === 'eb-tip' && !document.querySelector(`${r} .eb-tip`).hidden, [ROOT, id], { timeout: 5000 });
      const words = await tip.innerText();
      assert.ok(words.split('\n').length > 1 && /[.]$/.test(words.trim()) && !/undefined|NaN|\[object/.test(words), `${id}: ${words}`);
      texts.set(id, words);
      const [a, b] = await Promise.all([tip.boundingBox(), at(host, id).boundingBox()]), over = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      assert.ok(over < 40, `${id}: the card lies over the piece`);
    }
    await g.page.mouse.move(4, 4);
    await host.waitForFunction((r) => document.querySelector(`${r} .eb-tip`).hidden, ROOT, { timeout: 5000 });
    await g.page.locator('#host').focus(); await at(host, 'ready').focus();
    const reached = new Set();
    for (let i = 0; i < 70; i++) {
      await g.page.keyboard.press('Shift+Tab');
      const now = await host.evaluate((r) => { const n = document.activeElement, box = document.querySelector(`${r} .eb-tip`); return n?.dataset?.testid ? { id: n.dataset.testid, ring: getComputedStyle(n).outlineStyle, tip: box.hidden ? '' : box.innerText } : null; }, ROOT);
      if (!now) break;
      reached.add(now.id);
      assert.equal(now.ring, 'solid', `${now.id}: the focus is visible`);
      if (texts.has(now.id)) assert.equal(now.tip, texts.get(now.id), `${now.id}: the same words by keyboard`);
    }
    assert.deepEqual(pieces.filter((id) => !reached.has(id)), [], 'the keyboard gets everywhere');
    t.note(`${pieces.length} pieces`);
  },

  async 'a poisoned state does nothing to the page of the guest'(t) {
    const { all } = winning(), g = await open(t, {}), evil = '<img src=x onerror="window.__owned=1">', base = all.find((x) => x.phase === 'plan' && x.stop === 1 && x.rows[0].length);
    const wrecks = [
      { ...base, teams: [[{ id: evil, evolved: evil, tired: 1 }], 'x'], rows: [[{ m: evil, k: evil, at: evil }], null], relics: [{ id: evil, seat: evil }], path: [evil, evil], fight: { foe: evil, hp: evil, max: -1, round: 1e9, carry: evil } },
      { ...base, phase: 'reward', offers: [[{ kind: evil, id: evil }], [{ kind: 'relic', id: '__proto__' }]], picks: [evil, 99], tally: [{ key: evil, hit: evil, stop: 1e99, push: null }], shown: { ...base.shown, foe: 'constructor', steps: [{ t: evil, b: 1e9, seat: evil }, null] } },
      { ...base, phase: evil, health: evil, max: 0, times: 'no', stop: 1e9, last: base.last },
    ];
    for (const wreck of wrecks) {
      const s = structuredClone(wreck);
      s.last = { ...base.last, n: (await stateOf(g.seats[1])).last.n + 3 };
      await g.seats[0].evaluate((x) => localStorage.setItem('test:state', JSON.stringify(x)), s);
      await g.reload(0);
      await g.seats[1].waitForFunction((n) => window.__mp.state?.last?.n >= n, s.last.n, { timeout: 15000 });
      await pause(300);
      for (const seat of g.seats) {
        const [owned, images, screen, words] = await seat.evaluate((r) => [window.__owned ?? 0, document.querySelectorAll(`${r} img`).length, document.querySelector(`${r} .eb-frame`)?.dataset.screen, document.querySelector(r).innerText], ROOT);
        assert.deepEqual([owned, images], [0, 0]);
        assert.ok(screen === 'board' || screen === 'choice', 'there is still a game on the screen');
        assert.doesNotMatch(words, /onerror|undefined|NaN/);
      }
    }
  },

  async 'less movement, and a run that is lost'(t) {
    const g = await open(t, { seed: 'lost', reducedMotion: 'reduce', speed: 40 });
    let s = await both(g), rounds = 0;
    while (!isOver(s)) { s = await ready(g, 0); s = await ready(g, 1); await compare(g, s); assert.ok(++rounds < 12, 'whoever does nothing loses'); }
    assert.deepEqual([s.won, s.health], [false, 0]);
    for (const seat of g.seats) assert.match(await seat.locator(`${ROOT} .eb-dock`).innerText(), new RegExp(`${enemyName(s.path[s.stop])} beat you[\\s\\S]*You have beaten ${s.stop} of 4 enemies\\.`));
    t.note(`${rounds} rounds`);
  },

  async 'every size from 360 × 640 to 2560 × 1440'(t) {
    const { all } = winning(), g = await open(t, {}), wrong = [];
    const sizes = [[360, 640], [390, 844], [412, 915], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [684, 768], [940, 800], [1026, 768], [1580, 1080]]; // the last ones: a panel of 340 px beside it
    const screens = { board: all.filter((x) => x.phase === 'plan' && x.rows[0].length && x.rows[1].length).at(-1), first: all.find((x) => x.phase === 'plan' && x.rows[0].length > 1 && x.rows[1].length > 1), reward: all.findLast((x) => x.phase === 'reward'), camp: all.find((x) => x.phase === 'camp'), over: all.at(-1) };
    for (const [name, state] of Object.entries(screens)) {
      await put(g, state);
      for (const [w, h] of sizes) {
        await g.size(w, h);
        for (const [i, seat] of g.seats.entries()) for (const x of await seat.evaluate(faults, [ROOT, w < 700])) wrong.push(`${name} at ${w} × ${h}, seat ${i}: ${x}`);
        if ([768, 940, 2560].includes(w)) await snap(g, 0, `e2e-${name}-${w}`);
      }
      await g.size(1280, 800);
    }
    assert.deepEqual(wrong, []);
  },
};

// ---------------------------------------------------------------- run

let failed = 0;
const started = Date.now(), chosen = Object.entries(parts).filter(([name]) => !filters.length || filters.some((f) => name.includes(f)));
if (!chosen.length) { console.error('No such part'); process.exit(2); }
for (const [name, run] of chosen) {
  const t = { problems: [], contexts: [], notes: [], note(x) { this.notes.push(x); } }, from = Date.now();
  try {
    await run(t);
    assert.deepEqual(t.problems, []);
    console.log(`PASS  ${name}  (${((Date.now() - from) / 1000).toFixed(1)} s${t.notes.length ? `; ${t.notes.join('; ')}` : ''})`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 30).join('\n      ')}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
    if (shots) for (const c of t.contexts) for (const p of c.pages()) await p.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-').slice(0, 40)}.png` }).catch(() => {});
  }
  for (const c of t.contexts) await c.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : `\nEight Beats works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
