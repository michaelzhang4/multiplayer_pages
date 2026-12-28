// Plays Monster Match through the real UI on both seats: node tests/e2e/monsters.mjs [part ...] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { decide } from '../../dev/monsters-balance.mjs';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { allCards, arenaCard, berryCard, bonuses, evolveCard, growCards, hasLine, lastCard, moveCard, moveLine, nextLine, powerLines, specialOf, startLine, stingOf } from '../../js/games/monsters/about.js';
import { ARENAS, ARENA_IDS } from '../../js/games/monsters/arenas.js';
import { CELLS, GEMS, PAIRS, W, decode, encode, matches, matching, newBoard, swapped, swaps } from '../../js/games/monsters/board.js';
import { shown } from '../../js/games/monsters/bot.js';
import { MAX_BURN, attacks, kindOf } from '../../js/games/monsters/effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, HEALTH, LARGE, START_SWAPS, STATUS, SWAPS, USES, canFire, canGrow, grown, matchesLeft, picksMade, reduce, setup, surplus } from '../../js/games/monsters/logic.js';
import { IDS, LAST_FORM, ROSTER, askOf, effectsOf, everyOf, movesOf } from '../../js/games/monsters/roster.js';
import { iceCard, pastCard, shieldCard, signCard, signsOf } from '../../js/games/monsters/signs.js';
import { beatsOf } from '../../js/games/monsters/strikes.js';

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
  try { // whoever runs the room looks for the match in the storage when its page loads: see put(). Both pages share that storage here and the other one may save its copy at any moment, so the state is only put in when this page looks
    const wanted = localStorage.getItem('test:state'), { getItem, setItem } = Storage.prototype;
    if (wanted && new URLSearchParams(location.search).get('role') === 'host') {
      localStorage.removeItem('test:state');
      Storage.prototype.getItem = function (key) {
        const text = getItem.call(this, key), saved = text && String(key).startsWith('mp:room:') ? JSON.parse(text) : null;
        if (!saved?.match) return text;
        saved.match.state = JSON.parse(wanted);
        return JSON.stringify(saved);
      };
      Storage.prototype.setItem = function (key, text) { if (String(key).startsWith('mp:room:')) Object.assign(Storage.prototype, { getItem, setItem }); setItem.call(this, key, text); };
    }
  } catch { /* no storage, no match */ }
  const seen = (s) => ({ board: s.board, swaps: s.swaps, less: s.less, turn: s.turn, turns: s.turns, fresh: s.fresh, frost: s.frost, players: s.players.map(({ gained, ...p }) => p) }); // that one is only for a move of its own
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
const free = (seat) => seat.waitForFunction(() => document.querySelector('.g-monsters[data-awake="true"]') && !document.querySelector('.g-monsters .mm-board').getAnimations({ subtree: true }).length, null, { timeout: 20000 });
/** And no sign or coin is on its way to its place any more: one can already play on while it flies. */
const awake = async (seat) => { await free(seat); await seat.waitForFunction(() => !document.querySelector('.g-monsters .is-coming'), null, { timeout: 5000 }); };
const settled = (g) => Promise.all(g.seats.map(awake));
/** From now on the page is as slow as it really is, and measures by its own clock how long the next action keeps it busy: from the press until the next one counts. Playwright only looks every half second whether something is over. */
const clock = (seat) => seat.evaluate((root) => {
  const game = document.querySelector(root);
  let from = 0;
  Object.assign(window.__mp, { speed: 1, busy: 0 });
  window.__mp.clock?.disconnect();
  window.__mp.clock = new MutationObserver(() => { if (game.dataset.awake !== 'true') from ||= performance.now(); else if (from) { window.__mp.busy = performance.now() - from; from = 0; } });
  window.__mp.clock.observe(game, { attributes: true, attributeFilter: ['data-awake'] });
}, ROOT);
const busy = (seat) => seat.evaluate(() => Math.round(window.__mp.busy));
/** How often a sound was asked for so far, once it has been quiet for a moment. */
async function heard(seat) {
  for (let last = -1; ; await pause(400)) {
    const n = await seat.evaluate(async () => (await import(new URL('/js/core/sound.js', location.href).href)).sound.asked);
    if (n === last) return n;
    last = n;
  }
}
const click = (seat, id, more) => seat.click(`${ROOT} [data-testid="${id}"]`, { timeout: 8000, ...more });
const IN_VAIN = { force: true }; // on something that is not to be used right now
/** A click in vain, and the piece shakes its head. That is over in a moment, so somebody has to watch from before the click. */
async function refused(seat, id) {
  await seat.evaluate((where) => { const n = document.querySelector(where); window.__no = false; new MutationObserver((_, eye) => { if (n.classList.contains('is-no')) { window.__no = true; eye.disconnect(); } }).observe(n, { attributeFilter: ['class'] }); }, `${ROOT} [data-testid="${id}"]`);
  await click(seat, id, IN_VAIN);
  await seat.waitForFunction(() => window.__no);
}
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
const chance = (seed) => { let x = seed; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
const bot = (seed) => { const random = chance(seed), style = {}; return (s) => decide(s, (id) => (style[id] ??= random() < 0.5 ? 'quick' : 'big'), random); };
/** As many actions as wanted, without the mouse. () => false plays it to the end. */
async function skip(g, choose, enough) {
  let s = await both(g);
  while (!enough(s) && s.phase !== 'over') { await g.seats[s.turn].evaluate((a) => window.__mp.api.dispatch(a), choose(s)); s = await both(g, s.last.n + 1); }
  assert.ok(enough(s) || !enough.length, 'the battle ended before it came to that');
  return s;
}

/** Puts the match into another state, as if it had come to that. Some hardly ever come up by themselves. Only for a pair(). */
async function put(g, change) {
  const s = structuredClone(await both(g)), [host] = g.seats;
  change(s);
  for (let tries = 3; ; tries--) {
    s.last = { ...s.last, n: (await both(g)).last.n + 2, steps: [] };
    await host.evaluate((x) => localStorage.setItem('test:state', JSON.stringify(x)), s);
    await host.reload();
    await ready(host);
    const now = await both(g, s.last.n);
    if (now.last.n > s.last.n && tries) continue; // both pages share one storage: the last action of the guest was not in the copy yet and came again. It does not come a third time
    assert.deepEqual(now, s);
    await settled(g);
    return s;
  }
}

/** What is on screen is what the state says. */
async function compare(g, s) {
  await settled(g);
  for (const [me, seat] of g.seats.entries()) {
    const seen = await seat.evaluate(async () => {
      await Promise.all([...document.querySelectorAll('.g-monsters .mm-hp')].flatMap((n) => n.getAnimations({ subtree: true })).map((a) => a.finished.catch(() => {}))); // the bars take a moment
      const root = document.querySelector('.g-monsters'), all = (s, of = root) => [...of.querySelectorAll(s)], q = (id) => root.querySelector(`[data-testid="${id}"]`), box = (n) => n.getBoundingClientRect(), sides = (f) => ['mine', 'theirs'].map(f);
      /** A heap: its number, how many gems are drawn, what is written beside it, and how many of the gems will fade. Where there is one gem for all of them, it says that itself. */
      const heaps = (id) => all('.mm-pile', q(id)).map((n) => [n.dataset.gem, Number(n.dataset.n), all('i:not(.is-coming)', n).length, n.textContent, n.classList.contains('is-over') ? 1 : all('i.is-over', n).length]);
      /** Health and shield as they are drawn, in parts of the whole bar, and how far apart they are. */
      const bar = (side) => {
        const hud = root.querySelector(`.mm-hud.is-${side}`), [track, fill, silver] = ['.mm-hp__track', '.mm-hp__fill', '.mm-hp__shield'].map((x) => box(hud.querySelector(x))), end = side === 'mine' ? fill.right : fill.left, from = side === 'mine' ? silver.left : silver.right;
        return { fill: fill.width / track.width, silver: silver.width / track.width, letters: silver.width / parseFloat(getComputedStyle(hud.querySelector('.mm-hp__shield')).fontSize), apart: side === 'mine' ? from - end : end - from };
      };
      const coins = all('.mm-coin', q('swaps')), isSeen = (n) => { const { display, visibility } = getComputedStyle(n); return display !== 'none' && visibility === 'visible'; };
      /** What a move asks for: its gems, filled (F) or not (Fo), and what it gives for them. Then a number, if it takes all there is, or one for each colour, if those are more than anybody counts. And its price in health. */
      const price = (n) => [all('.mm-marks > i use', n).map((x) => x.getAttribute('href').split('-').at(-1)).join(' '), all('.mm-marks > b', n).map((x) => x.textContent).join(' '), n.querySelector('.mm-marks > .mm-blood')?.textContent ?? ''];
      const moves = (f) => ['', 'enemy-'].map((side) => [0, 1].map((m) => [0, 1].map((k) => f(q(`${side}move-${m}-${k}`)))));
      const ice = q('ice'), who = all('.mm-side.is-mine .mm-mon, .mm-side.is-theirs .mm-mon');
      return {
        board: all('[data-cell]').sort((a, b) => a.dataset.cell - b.dataset.cell).map((n) => { const ice = n.querySelector('.is-ice:not(.is-melting)'); return ice && getComputedStyle(ice).display !== 'none' ? n.dataset.gem.toLowerCase() : n.dataset.gem; }).join(''), gems: all('.mm-gem').length, hot: all('.mm-gem .is-hot').length,
        hp: sides((side) => Number(q(`hp-${side}`).textContent)), shield: sides((side) => q(`shield-${side}`).textContent), bars: sides(bar), forms: who.map((n) => `${n.dataset.monster} ${n.dataset.form}`), turn: [...q('turn').children].filter((n) => getComputedStyle(n).display !== 'none').map((n) => n.textContent).join(''),
        stock: sides((side) => [0, 1].map((m) => heaps(`stock-${side}-${m}`))), berries: sides((side) => heaps(`berries-${side}`)), prices: moves(price),
        words: moves((n) => n.querySelector('.mm-move__words').textContent), says: moves((n) => n.getAttribute('aria-label')), bloods: moves((n) => all('.mm-blood', n).filter((x) => x.getClientRects().length).map((x) => `${x.querySelector('svg') ? 'a heart ' : ''}${x.textContent}`)), uses: moves((n) => [Number(n.dataset.uses), all('.mm-uses > i:not(.is-used)', n).length, all('.mm-uses > i', n).length]),
        costs: moves((n) => (n.querySelector('.mm-sting').hidden ? 0 : Number(n.querySelector('.mm-sting').textContent.replace('−', '')))), stopped: moves((n) => !n.querySelector('.mm-tag').hidden),
        coins: [Number(q('swaps').dataset.n), coins.filter((n) => n.classList.contains('is-left') && getComputedStyle(n.querySelector('.mm-coin__on')).visibility === 'visible').length, coins.filter((n) => n.classList.contains('is-held') && getComputedStyle(n.querySelector('.mm-coin__held')).visibility === 'visible').length, coins.length, q('swaps').textContent, q('swaps').getAttribute('aria-label')],
        arena: [root.dataset.arena, all(':scope > span', q('power')).map((n) => [...n.children].map((x) => x.textContent || (x.querySelector('svg') ? 'a sign' : 'nothing')).join(' ')), q('arena').getAttribute('aria-label')],
        food: sides((side) => [isSeen(q(`berries-${side}`).querySelector('.mm-chip')), q(`berries-${side}`).getAttribute('aria-label'), q(`berries-${side}`).tabIndex]),
        plates: ['evolve', 'enemy'].map((side) => [0, 1].map((m) => q(`${side}-${m}`).querySelector('.mm-evolve__words').textContent)),
        gifts: who.map((n) => all('.mm-each i', n).length > 0 && getComputedStyle(n.querySelector('.mm-each')).display !== 'none'), bridges: who.map((n) => Number(n.dataset.bridge)),
        running: sides((side) => all(`.mm-hud.is-${side} .mm-signs .mm-chip`).map((n) => [n.className.split('is-')[1], n.getAttribute('aria-label'), Number(n.textContent.replace(/\D/g, ''))])), thorns: sides((side) => all(`.mm-hud.is-${side} .mm-thorns i`).length),
        frozen: sides((side) => all(`.mm-side.is-${side} .mm-frost:not([hidden]) .mm-dots i`).length), double: all('.mm-gains .mm-chip').length, ice: ice.hidden ? null : [Number(ice.textContent), ice.getAttribute('aria-label')], thin: all('.mm-gem.is-thin:has(.is-ice)').map((n) => Number(n.dataset.cell)).sort((a, b) => a - b), next: root.querySelector('.mm-end').classList.contains('is-next'),
      };
    });
    const mine = s.players[me], theirs = s.players[1 - me], every = [mine, theirs], drawn = (n) => Math.min(n, 60), heaps = (counts, over = {}, one = Object.keys(counts).length > 2) => Object.entries(counts).map(([g, n]) => [g, n, one ? Math.min(n, 1) : drawn(n), n ? String(n) : '', one ? Number(over[g] > 0) : over[g] ? Math.max(0, drawn(n) - (n - over[g])) : 0]);
    const whose = [me, 1 - me], partner = me ? 'Ana' : g.name ?? 'Ben', each = (f) => whose.map((seat) => s.players[seat].team.map((mon, m) => f(mon, seat, m))), moves = (f) => each((mon, seat) => [0, 1].map((k) => f(mon, k, seat)));
    const berries = [...s.board.toUpperCase()].filter((c) => c === 'B').length;
    assert.equal(seen.gems, 42, 'no gem is left over');
    assert.equal(seen.board, s.board);
    assert.deepEqual(seen.hp, [mine.hp, theirs.hp]);
    assert.deepEqual(seen.shield, every.map((p) => (p.shield ? String(p.shield) : '')));
    if (s.phase === 'battle') for (const [i, p] of every.entries()) { // the silver goes on where the health ends, and the bar covers both
      const { fill, silver, letters, apart } = seen.bars[i], whole = Math.max(p.max, p.hp + p.shield), what = JSON.stringify({ hp: p.hp, max: p.max, shield: p.shield, ...seen.bars[i] });
      assert.ok(Math.abs(fill - p.hp / whole) < 0.01, what);
      if (p.shield) assert.ok(silver > p.shield / whole - 0.01 && letters > 1.7 && apart < 1.5, what); // never too short for its number
    }
    if (s.phase === 'battle') {
      assert.deepEqual(seen.stock, every.map((p) => p.team.map((mon) => heaps(mon.charge, surplus(s.arena, mon, p.team)))), 'everything somebody has can be seen, and what of it will fade');
      assert.deepEqual(seen.berries, every.map((p) => heaps({ B: p.berries })));
      assert.deepEqual(seen.prices, moves((mon, k) => {
        const { pay, all, get = {}, health } = askOf(mon, k), many = (cost, one) => Object.entries(cost).flatMap(([g, n]) => Array.from({ length: n }, (_, j) => one(g, j))), [[own, need]] = Object.entries(pay), has = mon.charge[own], long = !all && many(pay, () => 1).length > 15;
        const gems = long ? Object.entries(pay).map(([g, n]) => (mon.charge[g] < n ? `${g}o` : g)) : many(pay, (g, j) => (mon.charge[g] > j ? g : `${g}o`)), numbers = Object.entries(pay).map(([g, n]) => `${Math.min(mon.charge[g], n)}/${n}`).join(' ');
        return [all ? own : [...gems, ...many(get, (g) => g)].join(' ').replaceAll('*', 'R'), all ? (has < need ? numbers : String(has)) : long ? numbers : '', health ? `−${health}` : ''];
      }), 'the prices are as full as the stock allows');
      assert.deepEqual(seen.words, moves((mon, k, seat) => moveLine(mon, k, s, seat)), 'every move says what it would do now');
      assert.deepEqual(seen.bloods, moves((mon, k) => { const { health } = askOf(mon, k); return health ? [`a heart −${health}`] : []; }), 'a price in health stands there once, and it can be seen');
      assert.deepEqual(seen.says, moves((mon, k, seat) => `${movesOf(mon)[k].name}: ${moveLine(mon, k, s, seat)}${askOf(mon, k).health ? `. Costs ${askOf(mon, k).health} health` : ''}${mon.fired[k] && mon.fired[k] < USES ? `. Used ${mon.fired[k]} of ${USES} this turn` : ''}`), 'and so for somebody who listens');
      assert.deepEqual(seen.uses, moves((mon, k) => [USES - mon.fired[k], USES - mon.fired[k], USES]), 'a light for every use that is left');
      assert.deepEqual(seen.costs, moves((mon, k, seat) => stingOf(mon, k, s, seat)), 'what the spikes of the other side cost');
      assert.deepEqual(seen.stopped, moves((mon, k, seat) => { const { bridge } = s.players[1 - seat]; return attacks(effectsOf(mon, k)) && (s.turn === seat ? bridge === 1 : bridge > 0); }), 'the bridge is up');
      assert.deepEqual(seen.coins, [s.swaps, Math.min(30, s.swaps), s.less, Math.min(30, Math.max(SWAPS, s.swaps + s.less)), s.swaps > 5 ? String(s.swaps) : '', `${s.swaps} ${s.swaps === 1 ? 'swap' : 'swaps'} left${s.less ? `, ${s.less} held by anchors` : ''}`]);
      assert.equal(seen.double, s.players[s.turn].double);
      const { title, lines } = arenaCard(s.arena), { four, five } = ARENAS[s.arena].power;
      assert.deepEqual(seen.arena, [s.arena, [[LARGE, four], [LARGE + 1, five]].map(([n, does]) => [n, 'a sign', signsOf(does)[0][1]].filter(Boolean).join(' ')), [`${title}.`, ...lines].join(' ')], 'what a match of four and one of five do here');
      assert.deepEqual(seen.food, every.map((p, i) => [grown(p), grown(p) ? berryCard({ mine: !i, name: partner }, true).title : p.berries ? `${p.berries} ${p.berries > 1 ? 'berries' : 'berry'}` : 'No berries', grown(p) || p.berries ? 0 : -1]), 'what berries are good for now');
      assert.deepEqual(seen.plates, each((mon, seat) => (mon.evolved < LAST_FORM ? nextLine(mon, s, seat) : hasLine(mon))), 'what evolving brings, and what it has brought');
      assert.deepEqual(seen.gifts, each((mon) => everyOf(mon).length > 0).flat(), 'what comes every turn stays beside its name');
      assert.deepEqual(seen.bridges, each((mon, seat) => { const { bridge } = s.players[seat]; return bridge && (bridge > 1 || s.turn === seat ? 2 : 1); }).flat());
      assert.equal(seen.hot, s.players[s.turn].hot ? berries : 0, 'berries burn whoever has to fear them');
      const left = matchesLeft(s), { title: deep, lines: [how] } = left === null ? { lines: [] } : iceCard(left, { mine: s.frost === me, name: partner }, s.frost === me ? partner : 'You');
      assert.deepEqual(seen.ice, left === null ? null : [left, `${deep}. ${how}`], 'how close the ice is to its goal');
      assert.deepEqual(seen.thin, s.thin, 'the ice that melts as this turn ends');
      assert.equal(seen.next, s.turn === me && (!s.swaps || (left === 0 && s.frost !== me)), 'the button for the end of the turn calls when nothing else is left');
    }
    const APART = ['held', 'double', 'zaps'], COUNTS = ['burn', 'hot', 'spikes', 'ticks', 'sparks', 'next', 'rage'], byKey = ([a], [b]) => (a < b ? -1 : 1); // the first ones are shown where they act; the others have their number beside them
    assert.deepEqual(seen.running.map((list) => list.sort(byKey)), every.map((p) => STATUS.filter((k) => p[k] && !APART.includes(k) && !(k === 'grows' && p.burn)).map((k) => [k, signCard(k, p[k], { mine: true }).title, COUNTS.includes(k) ? p[k] : 0]).sort(byKey)), 'everything that is running');
    assert.deepEqual(seen.thorns, every.map((p) => Math.min(14, p.spikes)), 'spikes on the health bar');
    assert.deepEqual(seen.frozen, [2 * mine.held, 2 * theirs.held], 'on both monsters');
    assert.deepEqual(seen.forms, [...mine.team, ...theirs.team].map((m) => `${m.id} ${m.evolved}`));
    if (s.phase === 'battle') assert.ok((s.turn === me ? ['Your turn'] : [`${partner}'s turn`, 'Their turn']).includes(seen.turn), seen.turn); // the short one where a long name has no room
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

// ---------------------------------------------------------------- cards

const at = (id) => `${ROOT} [data-testid="${id}"]`, card = (page) => page.locator(`${ROOT} .mm-tip`);
/** Title and lines of some cards, as they have to be on the screen. */
const wording = (...cards) => cards.flat().flatMap(({ title, lines }) => [title, ...lines]);
/** What such a card is written for: the state, the seat that looks and the seat whose monster it is. */
const seenBy = (s, me, seat) => [s, { seat, mine: seat === me, name: seat ? 'Maximiliana-Bern' : 'Ana' }];
/** The card is open, says this, lies beside what it is about and inside the window. */
async function opened(page, selector, ...words) {
  let said = '';
  for (const end = Date.now() + 3000; ; await pause(30)) { // the one before may still be there for a moment
    said = (await card(page).isVisible()) ? await card(page).innerText() : '';
    const missing = words.find((w) => !(w.test ? w.test(said) : said.includes(w)));
    if (said && !missing) break;
    assert.ok(Date.now() < end, `${selector}: "${missing}" is missing in: "${said}"`);
  }
  const [a, b] = [await card(page).boundingBox(), await page.locator(selector).first().boundingBox()], { width, height } = page.viewportSize();
  assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height, `${selector}: inside the window`);
  assert.ok(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 0.5 || Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 0.5, `${selector}: not over what it explains`);
  return said;
}
const gone = (page) => card(page).waitFor({ state: 'hidden', timeout: 3000 });
/** After a new size: where something lies has settled. */
const still = (page, selector) => page.locator(selector).evaluate(async (n) => { for (let was, now, same = 0; same < 3; was = now) { await new Promise(requestAnimationFrame); now = JSON.stringify(n.getBoundingClientRect()); same = now === was ? same + 1 : 0; } });
async function hover(page, selector, ...words) {
  const { width, height } = page.viewportSize(), away = () => page.mouse.move(width / 2, height - 10);
  await away();
  await page.locator(selector).first().hover();
  const said = await opened(page, selector, ...words);
  await away();
  await gone(page);
  return said;
}
/** With the Tab key onto it. */
async function tabTo(page, selector, ...words) {
  await page.locator(selector).focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  return opened(page, selector, ...words);
}
/** A finger held down on it brings the card, and nothing is chosen, used or evolved. Gives back the tap that would do that. */
async function held(g, page, id, ...words) {
  const { last: { n } } = await both(g), cdp = (page.cdp ??= await page.context().newCDPSession(page)), box = await page.locator(at(id)).boundingBox(), finger = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
  await opened(page, at(id), ...words);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(250);
  assert.deepEqual([(await both(g)).last.n, await card(page).isVisible()], [n, true], `${id}: it only explained`);
  return () => page.touchscreen.tap(finger.x, finger.y);
}

/** Runs in the page: what is wrong with the open card of the arena, and with the sign it belongs to. */
function arenaLayout() {
  const root = document.querySelector('.g-monsters'), box = (s) => root.querySelector(s).getBoundingClientRect(), tip = root.querySelector('.mm-tip'), a = tip.getBoundingClientRect(), b = box('.mm-board'), sign = box('.mm-power'), hit = box('.mm-place'), mark = box('.mm-place .mm-more'), wrong = [];
  if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) wrong.push('it lies on the board');
  for (const n of tip.querySelectorAll('p')) { if (n.scrollWidth > n.clientWidth + 1) wrong.push(`${n.textContent} is cut off`); if (parseFloat(getComputedStyle(n).fontSize) < 11) wrong.push(`${n.textContent} is too small`); }
  if (!tip.querySelector('.has-sign') || tip.querySelectorAll('.has-sign > i > svg').length !== tip.querySelectorAll('.has-sign').length) wrong.push('a sign is missing');
  for (const n of root.querySelectorAll('.mm-power > span')) if (n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > sign.right + 1) wrong.push(`${n.textContent} is cut off in the corner`);
  if (Math.min(hit.width, hit.height) < 40) wrong.push(`the sign takes a finger on ${Math.round(hit.width)}×${Math.round(hit.height)} only`);
  if (!mark.width || mark.left < 0 || mark.right > innerWidth) wrong.push('nothing shows that it can be opened');
  return wrong;
}

// ---------------------------------------------------------------- the parts

const parts = {
  /** Every kind of click there is, 150 ms apart, both sides reloading in the middle, and a second match. */
  async 'a whole match with the mouse'(t) {
    const g = await harness(t, { query: '&seed=19&lag=150&opts={"health":"long"}', speed: 40 }), choose = bot(5), count = {}; // a battle that is long enough for both reloads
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
      if (s.phase === 'battle' && reloads < 2 && s.turns > 2 + reloads * 2) {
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
    // The first turn is given away, and the next one begins with a swap.
    await awake(g.seats[s.turn]);
    await g.seats[s.turn].focus('[data-testid="end-turn"]');
    await g.seats[s.turn].keyboard.press('Enter');
    s = await both(g, s.last.n + 1);
    assert.equal(s.last.type, 'end');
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
  },

  /** Any two neighbours change places, match or not. Every swap counts, so only a clear move onto the neighbour is one. */
  async 'a swap that matches nothing'(t) {
    const g = await harness(t, { query: '&seed=5' }), choose = bot(3), { mouse } = g.page;
    let s = await skip(g, (x) => (x.phase === 'battle' ? { type: 'end' } : choose(x)), (x) => x.turns === 2);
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
    assert.deepEqual([s.board, s.swaps, s.last.steps.map((e) => e.t)], [encode(swapped(cells, a, b)), SWAPS - 1, ['swap']]);
    await compare(g, s); // the tray too: one coin and one hole
    // The same with two clicks. That was the last swap, so the turn passes.
    s = await play(g, s, { type: 'swap', a: c, b: d }, 'clicks');
    assert.equal(s.last.steps.filter((e) => e.t === 'clear').length, 0);
    await compare(g, s);
  },

  /** Whoever starts has less, and both read so over the board when the battle begins. It is gone after a moment or with the first touch, and nobody has to wait for it. */
  async 'who starts, and with what'(t) {
    for (const [width, height, speed] of [[1280, 800, 0.5], [360, 640, 2], [667, 375, 2]]) {
      const g = await pair(t, { width, height, touch: speed > 1, query: '&seed=8' }), choose = bot(3), said = (page) => page.evaluate(() => document.querySelector('.g-monsters .mm-start').innerText.replace(/\s+/g, ' ').trim());
      /** It is there for a moment only: what it says and where it is, read as soon as it stands there, at its full size. */
      const look = (page) => page.waitForFunction(() => {
        const start = document.querySelector('.g-monsters .mm-start'), text = start.innerText.replace(/\s+/g, ' ').trim(), box = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; };
        if (text) for (const a of start.getAnimations()) a.finish();
        return text && { text, box: box(start), stage: box(document.querySelector('.g-monsters .mm-stage')) };
      }, null, { timeout: 20000 }).then((x) => x.jsonValue());
      g.name = 'Maximiliana-Bern';
      let s = await skip(g, choose, (x) => picksMade(x) === 3);
      await settled(g);
      for (const page of g.seats) await page.evaluate((speed) => { window.__mp.speed = speed; }, speed);
      const looks = Promise.all(g.seats.map(look)); // both at the same time, and from before the last pick on
      looks.catch(() => {});
      s = await play(g, s, choose(s));
      for (const [me, { text, box, stage }] of (await looks).entries()) {
        assert.equal(text, startLine(s.turn === me, me ? 'Ana' : g.name).join(' '));
        assert.ok(box.left >= stage.left && box.right <= stage.right && box.top >= stage.top && box.bottom <= stage.bottom, JSON.stringify([box, stage]));
      }
      assert.equal(s.swaps, START_SWAPS);
      if (speed < 1) { // right through it
        const [a, b] = matching(decode(s.board))[0];
        await g.seats[s.turn].waitForFunction(() => document.querySelector('.g-monsters[data-awake="true"] .mm-start')?.textContent, null, { timeout: 12000 }); // it can be played while it is still there
        s = await play(g, s, { type: 'swap', a, b });
        assert.deepEqual(await Promise.all(g.seats.map(said)), ['', '']);
        for (const page of g.seats) await page.evaluate((speed) => { window.__mp.speed = speed; }, SPEED);
      } else for (const page of g.seats) await page.waitForFunction(() => !document.querySelector('.g-monsters .mm-start').textContent, null, { timeout: 12000 });
      await compare(g, s);
    }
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
    const me = g.seats[s.turn], them = g.seats[1 - s.turn], cells = decode(s.board), twins = PAIRS.find(([a, b]) => cells[a] === cells[b]), quiet = await Promise.all(g.seats.map(heard));
    for (const way of ['drag', 'clicks']) { await gestures[way](g.page, me, ...twins); await pause(200); }
    await me.evaluate(() => { window.shaken = []; document.addEventListener('animationstart', (e) => { if (e.animationName === 'mm-no') window.shaken.push(e.target.dataset.testid ?? e.target.className); }); });
    await click(me, 'move-0-1', IN_VAIN); await click(me, 'evolve-0', IN_VAIN);
    await me.waitForFunction(() => window.shaken.includes('move-0-1'));
    for (const id of ['end-turn', 'board']) await click(them, id, IN_VAIN);
    await gestures.drag(g.page, them, ...swaps(decode(s.board))[0]);
    await pause(250);
    assert.deepEqual(await both(g), s, 'nothing happened');
    assert.deepEqual(await Promise.all(g.seats.map(heard)), quiet, 'and nothing was to be heard: seeing it shake is enough');
    // The turn passes: a click that comes with it is lost, one a little later counts. Slowly, so that it is early on a busy computer too.
    await them.evaluate(() => { window.__mp.speed = 0.25; });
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
    for (const [width, height, least] of [[1440, 900, 26], [390, 844, 17]]) { // with the longest name there is
      const g = await pair(t, { width, height, query: '&seed=5' }), choose = bot(3);
      g.name = 'Maximiliana-Bern';
      const look = (page) => page.evaluate(() => {
        const q = (id) => document.querySelector(`.g-monsters [data-testid="${id}"]`), box = (n) => n.getBoundingClientRect(), n = q('turn').offsetParent ? q('turn') : q('pick-title'), style = getComputedStyle(n), b = box(n), light = (side) => Number(getComputedStyle(document.querySelector(`.mm-lamp.is-${side}`)).opacity);
        return { text: [...n.children].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.textContent).join(''), size: parseFloat(style.fontSize), own: style.fontFamily === getComputedStyle(document.querySelector('.g-monsters .mm-card__name, .g-monsters .mm-mon__name')).fontFamily, at: [Math.round(b.left + b.width / 2), Math.round(b.top)], light: ['mine', 'theirs'].map(light),
          ready: document.querySelectorAll('.g-monsters button.mm-move.is-ready, .g-monsters .mm-mon__body.is-ready').length, end: getComputedStyle(q('end-turn')).opacity, over: n.dataset.testid === 'turn' ? b.bottom - box(q('board')).top : 0 };
      });
      let s = await both(g);
      const check = async (mine, theirs) => {
        await settled(g);
        await pause(500); // the light takes a moment, and longer if the computer has other things to do
        await Promise.all(g.seats.map((page) => page.evaluate(async () => { await Promise.all(document.querySelector('.g-monsters').getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {}))); })));
        const seen = await Promise.all(g.seats.map(look)), [m, th] = s.turn ? [seen[1], seen[0]] : seen, name = s.turn ? g.name : 'Ana';
        assert.deepEqual([m.text, th.text], [mine, theirs(name)]);
        for (const x of seen) assert.ok(x.size >= least && x.own && x.over <= 0, JSON.stringify(x));
        assert.deepEqual([m.light, th.light], [[1, 0], [0, 1]], 'the light is on the side of whoever plays');
        assert.equal(th.ready, 0, 'nothing of mine calls while they play');
        if (s.phase === 'battle') assert.deepEqual([m.end, Number(th.end) < 0.6], ['1', true]);
        return seen.map((x) => x.at);
      };
      await check('Your pick', (name) => `${name} picks`);
      s = await skip(g, choose, (x) => x.phase === 'battle' && x.turns > 2 && x.players.some((p, i) => i === x.turn && p.team.some((_, m) => canFire(x, m, 0))));
      const before = await check('Your turn', (name) => `${name}'s turn`);
      // Now slowly: the plate wakes up once and is through within 700 ms.
      const next = g.seats[1 - s.turn];
      await next.evaluate(() => { window.__mp.speed = 1; window.__woke = []; const n = document.querySelector('[data-testid="turn"]'), animate = n.animate; n.animate = function (f, o) { window.__woke.push([this.querySelector('.mm-plate__rest').textContent, o.duration + (o.delay ?? 0), o.iterations ?? 1]); return animate.call(this, f, o); }; });
      s = await play(g, s, { type: 'end' });
      assert.deepEqual(await check('Your turn', (name) => `${name}'s turn`), before, 'always in the same place');
      const woke = await next.evaluate(() => window.__woke);
      assert.equal(woke.length, 1);
      assert.ok(woke[0][0] === 'Your turn' && woke[0][1] <= 700 && woke[0][2] === 1, String(woke[0]));
    }
  },

  /** The full text of every move, evolution and sign: the mouse, the keyboard and a long press bring it up, and it is never in the way. */
  async 'everything about moves and evolutions'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=2' });
    let s = await both(g);
    const mine = [null, { mine: true, arena: s.arena }];
    // While choosing: each line of a card, both evolutions included, and with the keyboard all of them.
    await settled(g);
    const [first, second] = [g.seats[s.turn], g.seats[1 - s.turn]];
    for (const page of [first, second]) for (const id of s.offer.slice(0, 2)) for (const [row, about] of [moveCard({ id }, 0, ...mine), moveCard({ id }, 1, ...mine), evolveCard({ id }, ...mine), lastCard({ id }, ...mine)].entries()) {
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
    while (s.phase === 'pick') s = await play(g, s, { type: 'pick', id: s.offer.find((id) => !s.players.some((p) => p.team.some((m) => m.id === id))) });
    for (const later of [false, true]) {
      if (later) s = await skip(g, bot(7), (x) => x.turns > 4);
      await settled(g);
      for (const [me, page] of g.seats.entries()) for (const [seat, own] of [[me, ''], [1 - me, 'enemy-']]) for (const m of [0, 1]) {
        const mon = s.players[seat].team[m];
        assert.ok(later || !mon.evolved);
        for (const k of later ? [0, 1] : []) await hover(page, at(`${own}move-${m}-${k}`), ...wording(moveCard(mon, k, ...seenBy(s, me, seat))));
        await hover(page, at(own ? `enemy-${m}` : `evolve-${m}`), ...wording(growCards(mon, ...seenBy(s, me, seat))));
      }
    }
    await hover(g.seats[0], at('moon'), 'double damage');
    // A click on the button closes it, and a drag on the board does too.
    const page = g.seats[s.turn], [a, b] = matching(decode(s.board))[0];
    await tabTo(page, at('move-0-0'));
    const to = await gestures.pull(page, page, a, b, 0.5);
    await gone(page);
    await to(0); await page.mouse.up();
    // A finger: held down it brings the card and nothing is chosen, used or evolved. A tap does that.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2' });
    s = await both(phones);
    await settled(phones);
    for (const page of phones.seats) await held(phones, page, `pick-${s.offer[0]}`, ...wording(allCards({ id: s.offer[0] }, ...mine)));
    s = await skip(phones, bot(7), (x) => x.phase === 'battle');
    await settled(phones);
    for (const [me, page] of phones.seats.entries()) for (const m of [0, 1]) {
      await held(phones, page, `evolve-${m}`, ...wording(growCards(s.players[me].team[m], ...seenBy(s, me, me))));
      await held(phones, page, `enemy-${m}`, ...wording(allCards(s.players[1 - me].team[m], ...seenBy(s, me, 1 - me))));
    }
    for (const [type, can] of [['evolve', (x) => [0, 1].flatMap((m) => (canGrow(x, m) ? [[m, `evolve-${m}`, growCards]] : []))], ['fire', (x) => [0, 1].flatMap((m) => [0, 1].flatMap((k) => (canFire(x, m, k) ? [[m, `move-${m}-${k}`, (mon, ...rest) => moveCard(mon, k, ...rest)]] : [])))]]) {
      s = await skip(phones, bot(7), (x) => can(x).length > 0);
      await settled(phones);
      const me = s.turn, [[m, id, about]] = can(s), tap = await held(phones, phones.seats[me], id, ...wording(about(s.players[me].team[m], ...seenBy(s, me, me))));
      await tap();
      s = await both(phones, s.last.n + 1);
      assert.deepEqual([s.last.type, s.last.steps[0].m], [type, m]);
      await gone(phones.seats[me]);
    }
  },

  /** What evolving did stays on the card of a monster, together with what comes next, or every turn: mine and theirs, with the mouse, the keyboard and a finger. */
  async 'cards after an evolution'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=2' }), said = [];
    await skip(g, bot(3), (x) => x.phase === 'battle');
    // Every form on either side, and one of mine goes through all of them. Each brings something of another kind: every turn, at once, a better move.
    let s = await put(g, battle([['twigator', {}], ['sporling', {}, 1]], [['snipkin', {}, 2], ['kilnling', {}, 1]], { turn: 0, swaps: 4, arena: 'springs' }, { hp: 60, berries: 9 }, { hp: 50, berries: 1 }));
    const [host, guest] = g.seats, about = (of, me, seat, m) => wording(growCards(of.players[seat].team[m], ...seenBy(of, me, seat))), names = (seat, m) => ROSTER[s.players[seat].team[m].id].names;
    const TO_COME = /From now on|Now, and|Adds/, AHEAD = /From now on|Now, and/, HAS_COME = /^(Since evolving|Evolving|At the (start|end) of each)/m;
    /** The part of a card about one of the forms: from its name to the name of the next one. */
    const part = (text, [, ...later], form) => { const from = text.indexOf(later[form - 1]), to = form < LAST_FORM ? text.indexOf(later[form]) : text.lastIndexOf('Charge'); assert.ok(from >= 0 && to > from, text); return text.slice(from, to); };
    const before = await hover(host, at('evolve-0'), ...about(s, 0, 0, 0));
    for (const form of [1, LAST_FORM]) { assert.match(part(before, names(0, 0), form), TO_COME); assert.doesNotMatch(part(before, names(0, 0), form), HAS_COME); }
    for (const form of [1, LAST_FORM]) {
      s = await play(g, s, { type: 'evolve', m: 0 });
      await opened(host, at('evolve-0'), ...about(s, 0, 0, 0)); // the mouse still rests on it, so it says at once what has just happened
      await compare(g, s);
      for (const [me, page] of g.seats.entries()) for (const seat of [0, 1]) for (const m of [0, 1]) said.push([await hover(page, at(`${seat === me ? 'evolve' : 'enemy'}-${m}`), ...about(s, me, seat, m)), names(seat, m), s.players[seat].team[m].evolved]);
      assert.equal(s.players[0].team[0].evolved, form);
    }
    for (const [text, own, evolved] of said) for (const form of [1, LAST_FORM]) { // what has come is told as something that has happened, on both sides, and only the rest as something to come
      assert.match(part(text, own, form), form <= evolved ? HAS_COME : TO_COME);
      if (form <= evolved) assert.doesNotMatch(part(text, own, form), AHEAD);
    }
    await tabTo(host, at('evolve-0'), ...about(s, 0, 0, 0));
    await tabTo(guest, at('enemy-1'), ...about(s, 1, 0, 1));
    await snap(host, 'evolved-card');
    // A finger, and on a small screen the overview of one of theirs.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2' });
    await skip(phones, bot(3), (x) => x.phase === 'battle');
    for (const [width, height] of [[390, 844], [360, 640]]) {
      for (const page of phones.seats) await page.setViewportSize({ width, height });
      s = await put(phones, battle([['narlet', { W: 2 }, 2], ['sporling', { L: 5 }, 1]], [['prismite', { F: 1 }, 2], ['kilnling', { F: 3 }, 1]], { turn: 0, swaps: 2, arena: 'aurora' }, { hp: 60, berries: 9 }, { hp: 50, berries: 1 }));
      for (const [me, page] of phones.seats.entries()) for (const m of [0, 1]) {
        await held(phones, page, `evolve-${m}`, ...about(s, me, me, m));
        const all = wording(allCards(s.players[1 - me].team[m], ...seenBy(s, me, 1 - me)));
        await held(phones, page, `enemy-${m}`, ...all, /^(Since evolving|Evolving [a-z]+ )/m);
        await page.touchscreen.tap(width / 2, height / 2); // puts the card away
        await gone(page);
        await click(page, `enemy-${m}`);
        const look = page.locator(`${ROOT} .mm-look`);
        await look.waitFor();
        const text = await look.innerText(), wrong = await look.evaluate((n) => { const c = n.querySelector('.mm-card').getBoundingClientRect(), list = n.querySelector('.mm-card__full'); return [c.top >= 0 && c.bottom <= innerHeight && c.left >= 0 && c.right <= innerWidth, list.scrollHeight - list.clientHeight < 2 || /auto|scroll/.test(getComputedStyle(list).overflowY)]; });
        for (const x of all) assert.ok(text.includes(x), `"${x}" is missing in: ${text}`);
        assert.deepEqual(wrong, [true, true], `the overview fits at ${width}×${height}`);
        if (me === 0 && m === 1) await snap(page, `evolved-look-${width}`);
        await page.touchscreen.tap(width / 2, height - 8);
        await look.waitFor({ state: 'hidden' });
      }
    }
  },

  /** The second evolution is the greater moment, and neither of them keeps anybody waiting. A click, a finger or a key ends it early. What both bring every turn comes at once. */
  async 'the second evolution'(t) {
    const g = await pair(t, { width: 1280, height: 720, query: '&seed=2' }), [host] = g.seats, form = (n) => [['kilnling', { F: 3 }, n], ['snipkin', {}, n]], [grows] = form(0)[0];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    let s;
    /** With luck that lets no gems match when the turn ends: that would take its own time. */
    const quiet = (x) => { while (reduce(x, { type: 'end' }, { seat: 0, now: 0 }).last.steps.some((e) => e.t === 'clear')) x.rng++; };
    const at0 = (mine, theirs = form(0)) => put(g, (x) => { battle(mine, theirs, { turn: 0, swaps: 4, arena: 'castle' }, { hp: 60, berries: 9 }, { hp: 50 })(x); quiet(x); }).then((x) => { s = x; return Promise.all(g.seats.map((page) => page.evaluate(() => { window.__mp.speed = 1; }))); });
    /** How long the screen of the host is busy with it. `meanwhile` happens as soon as the scene is there. */
    const lasts = async (action, meanwhile) => {
      await settled(g);
      await clock(host);
      const done = play(g, s, action);
      if (meanwhile) { await host.waitForSelector(`${ROOT} .mm-bloom.is-last`); await pause(300); await meanwhile(); }
      s = await done;
      await free(host);
      return busy(host);
    };
    const brings = nextLine({ id: grows, evolved: 1 }), [short, long] = [2500, 4000]; // at most
    let first = Infinity, second = Infinity, words;
    for (let tries = 0; tries < 3 && (first > short || second > long); tries++) { // somebody else may need the computer in between
      await at0(form(0));
      first = Math.min(first, await lasts({ type: 'evolve', m: 0 }));
      second = Math.min(second, await lasts({ type: 'evolve', m: 0 }, async () => { words = await host.waitForSelector(`${ROOT} .mm-bloom.is-new .mm-bloom__every`).then((n) => n.innerText()); }));
      assert.equal(words, brings, 'it says what that brings');
      assert.deepEqual([s.players[0].team[0].evolved, s.last.steps[0].t], [LAST_FORM, 'evolve']);
      await compare(g, s);
    }
    assert.ok(second > first + 500, `${second} ms after ${first} ms`);
    assert.ok(first <= short && second <= long, `nobody waits long: ${first} ms and ${second} ms`);
    // The longest one takes every gem of the other side, out of heaps that could not be fuller.
    for (const id of IDS.filter((x) => ROSTER[x].evolve[LAST_FORM - 1].once.some((e) => e.drain))) {
      const full = ROSTER[id].gems.map((gem) => IDS.find((x) => x !== id && ROSTER[x].gems.join() === gem)).map((x) => [x, Object.fromEntries(Object.entries(ROSTER[x].full).map(([gem, n]) => [gem, 2 * n]))]);
      let ms = Infinity;
      for (let tries = 0; tries < 3 && ms > long; tries++) { await at0([[id, {}, 1], ['snipkin', {}]], full); ms = Math.min(ms, await lasts({ type: 'evolve', m: 0 })); await compare(g, s); }
      assert.ok(s.last.steps.some((e) => e.t === 'drain' && e.lost.length === 2) && ms <= long, `${id} takes everything: ${ms} ms`);
      t.note(`the longest, ${id}, ${ms} ms`);
    }
    for (const [how, stop] of [['mouse', () => host.mouse.click(640, 700)], ['key', () => host.keyboard.press('Escape')]]) {
      const there = () => host.locator(`${ROOT} .mm-bloom`).count();
      let cut = Infinity;
      for (let tries = 0; tries < 3 && cut >= second - 700; tries++) { // on a busy computer it may be over before we are there
        await at0(form(1));
        cut = Math.min(cut, await lasts({ type: 'evolve', m: 0 }, async () => { const before = await there(); await stop(); if (before) assert.equal(await there(), 0, `${how}: the scene is over at once`); }));
        await compare(g, s);
      }
      assert.ok(cut < second - 700, `${how}: ${cut} ms instead of ${second} ms`);
    }
    let more = Infinity;
    for (let tries = 0; tries < 3 && more >= 1000; tries++) {
      const turns = [];
      for (const theirs of [form(0), form(LAST_FORM)]) { // the same turn begins without anything and with both of them
        await at0(form(0), theirs);
        turns.push(await lasts({ type: 'end' }));
        await compare(g, s);
      }
      assert.deepEqual([...new Set(s.last.steps.filter((e) => e.t === 'every').map((e) => e.id))], form(0).map(([id]) => id));
      more = Math.min(more, turns[1] - turns[0]);
    }
    assert.ok(more < 1000, `every turn takes ${more} ms more`);
    t.note(`first ${first} ms, second ${second} ms, a turn that begins with both ${more} ms longer`);
    // With less motion it stands still, and says the same.
    const calm = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2', reducedMotion: 'reduce' }), [phone] = calm.seats;
    calm.name = g.name;
    await skip(calm, bot(3), (x) => x.phase === 'battle');
    s = await put(calm, battle(form(1), form(0), { turn: 0, swaps: 4, arena: 'castle' }, { hp: 60, berries: 9 }, { hp: 50 }));
    await phone.evaluate(() => { window.__mp.speed = 1; });
    const done = play(calm, s, { type: 'evolve', m: 0 }), stage = await phone.waitForSelector(`${ROOT} .mm-bloom.is-last.is-new`);
    assert.deepEqual(await stage.evaluate((n) => [n.querySelector('.mm-bloom__name').textContent, n.querySelector('.mm-bloom__every').textContent, n.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length]), [ROSTER[grows].names[LAST_FORM], brings, 0]);
    await snap(phone, 'second-evolution-calm');
    // Every name has room there with what the form brings, and every move on its band, whoever they belong to.
    const drawn = [await stage.evaluate((n) => n.outerHTML)];
    await phone.touchscreen.tap(195, 60);
    s = await done;
    await compare(calm, s);
    s = await put(calm, battle([['coilbit', { E: 12 }], ['snipkin', {}]], form(0), { turn: 0 }));
    await phone.evaluate(() => { window.__mp.speed = 1; });
    const shot = play(calm, s, { type: 'fire', m: 0, k: 1 });
    drawn.push(await phone.waitForSelector(`${ROOT} .mm-cut`).then((n) => n.evaluate((x) => x.outerHTML)));
    await compare(calm, await shot);
    const forms = IDS.flatMap((id) => [1, LAST_FORM].map((n) => [ROSTER[id].names[n], nextLine({ id, evolved: n - 1 }), n === LAST_FORM])), big = IDS.map((id) => ROSTER[id].moves[1].name);
    for (const [width, height] of [[390, 844], ...SCREENS]) {
      await phone.setViewportSize({ width, height });
      assert.deepEqual(await phone.evaluate(([root, drawn, forms, big]) => {
        const game = document.querySelector(root), curtain = game.querySelector('.mm-curtain'), R = game.getBoundingClientRect(), [stage, band] = drawn.map((html) => { curtain.innerHTML = html; return curtain.firstChild; }), wrong = [], box = (node, s) => { const r = document.createRange(); r.selectNodeContents(node.querySelector(s)); return r.getBoundingClientRect(); }, out = (r) => r.left < R.left || r.right > R.right || r.top < R.top || r.bottom > R.bottom;
        curtain.hidden = false;
        curtain.replaceChildren(stage);
        for (const [name, words, last] of forms) {
          stage.classList.toggle('is-last', last); stage.classList.toggle('is-step', !last);
          stage.querySelector('.mm-bloom__name').textContent = name; stage.querySelector('.mm-bloom__every').textContent = words;
          const [a, b] = [box(stage, '.mm-bloom__name'), box(stage, '.mm-bloom__every')];
          if (a.bottom > b.top || out(a) || out(b)) wrong.push(`${name}: ${words}`);
        }
        curtain.replaceChildren(band);
        for (const side of ['mine', 'theirs']) for (const name of big) {
          band.classList.toggle('is-mine', side === 'mine'); band.classList.toggle('is-theirs', side === 'theirs');
          band.querySelector('.mm-cut__name').textContent = name;
          if (out(box(band, '.mm-cut__name'))) wrong.push(`${name} (${side})`);
        }
        curtain.replaceChildren();
        curtain.hidden = true;
        return wrong;
      }, [ROOT, drawn, forms, big]), [], `${width}×${height}`);
    }
  },

  /** A bot goes on as soon as its last action has been seen. How long that takes stands in bot.js, and it must not be less than what the other page really needs. */
  async 'how long the other one watches'(t) {
    const g = await pair(t, { width: 1280, height: 720, query: '&seed=2' }), [, guest] = g.seats, told = [];
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const mon = (id, evolved = 0, more = {}) => [id, Object.fromEntries(ROSTER[id].gems.map((gem) => [gem, 12])), evolved, more], foes = [mon('twigator'), mon('voidling')], evolve = { type: 'evolve', m: 0 }, fire = (k) => ({ type: 'fire', m: 0, k });
    const cases = {
      'a chain reaction': [battle([mon('coilbit'), mon('beatkin')], foes, { turn: 0, swaps: 2, arena: 'castle', board: LARGE_ONES[1][1] }), { type: 'swap', a: 31, b: 38 }, (steps) => steps.filter((e) => e.by === 'match').length > 3],
      'hits that bring something': [battle([mon('snaplet', 1), mon('coilbit')], foes, { turn: 0 }, { hp: 90 }), fire(0)],
      'a big move': [battle([mon('coilbit'), mon('beatkin')], foes, { turn: 0 }), fire(1)],
      'the same once more': [battle([mon('coilbit', 0, { fired: [0, 1] }), mon('beatkin')], foes, { turn: 0 }), fire(1)],
      'a first evolution': [battle([mon('coilbit'), mon('beatkin')], foes, { turn: 0 }, { berries: 9 }), evolve],
      'a second evolution': [battle([mon('coilbit', 1), mon('beatkin')], foes, { turn: 0 }, { berries: 9 }), evolve],
      'a second evolution that takes everything': [battle([mon('inkpip', 1), mon('beatkin')], [mon('narlet'), mon('voidling')], { turn: 0 }, { berries: 9 }), evolve],
      'a row that is eaten': [battle([mon('finlet'), mon('beatkin')], foes, { turn: 0, board: 'EWEBCEBBFBWWBFLFFCBCCFELEBFCFFCCFLFWWLWWEW' }), fire(1), (steps) => steps.every((e) => e.by !== 'match')],
      'a storm of quills': [battle([mon('tockling'), mon('beatkin')], foes, { turn: 0 }, { spikes: 40 }), fire(1)],
      'a swap that brings the other side spikes': [battle([mon('coilbit'), mon('beatkin')], [mon('tockling', LAST_FORM), mon('voidling')], { turn: 0, swaps: 2, board: LARGE_ONES[0][1] }, {}, { spikes: 3, ticks: TICKS }), { type: 'swap', a: LARGE_ONES[0][2], b: LARGE_ONES[0][3] }],
      'gifts and burn': [battle(foes, [mon('snipkin', 1), mon('tockling', 1)], { turn: 0 }, {}, { burn: 9, grows: 1, spikes: 3 }), { type: 'end' }],
    };
    for (const [name, [change, action, wanted = () => true]] of Object.entries(cases)) {
      let real = Infinity, says;
      for (let tries = 3; tries && !(real < says); tries--) { // a computer that is busy needs longer
        let s = await put(g, lucky(change, action, (steps) => wanted(steps) && (action.type !== 'end' || steps.every((e) => e.t !== 'clear'))));
        await clock(guest);
        s = await play(g, s, action);
        await free(guest);
        const [e] = s.last.steps;
        real = Math.min(real, await busy(guest));
        says = Math.round(shown(s.last, e.t === 'fire' && s.players[0].team[e.m].fired[e.k] > 1));
      }
      told.push(`${name} ${real} of ${says}`);
      assert.ok(real > 300 && real < says + 100, `${name}: it takes ${real} ms, and the bot believes ${says}`);
      assert.ok(says < real + 1200, `${name}: the bot waits ${says} ms for ${real}`);
    }
    t.note(told.join(', '));
  },

  /** Every battle has one arena. Both see it and what it does from the first pick on: in words, with signs, and on its card. */
  async 'the arena from the first pick on'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2&opts={"arena":"castle"}', speed: 6 }), told = (id) => wording(arenaCard(id)), skies = new Set();
    g.name = 'Maximiliana-Bern';
    let s = await both(g);
    assert.deepEqual([s.phase, s.arena, s.last.n], ['pick', 'castle', 0], 'as chosen in the lobby');
    for (const id of ARENA_IDS) {
      s = await put(g, (x) => { x.arena = id; });
      for (const page of g.seats) {
        const sign = page.locator(at('pick-arena')), lines = [...powerLines(id), ...specialOf(id)];
        assert.equal((await sign.innerText()).replace(/\s+/g, ' ').trim(), [ARENAS[id].name, ...lines.map(([, words]) => words)].join(' '), 'nobody has to look for what it does here');
        assert.deepEqual(await sign.locator('.mm-venue__line > i').evaluateAll((all) => all.map((n) => n.querySelectorAll('svg').length)), lines.map(() => 1), 'a sign beside every line');
        await sign.hover();
        await opened(page, at('pick-arena'), ...told(id));
        assert.deepEqual(await card(page).locator('.has-sign > i').evaluateAll((all) => all.map((n) => n.children.length)), arenaCard(id).lines.map(() => 1), 'and on the card');
        await page.mouse.move(640, 790);
        await gone(page);
        skies.add(await page.locator(`${ROOT} .mm-sky > div`).evaluateAll((all) => all.map((n) => n.innerHTML).join()));
      }
    }
    assert.equal(skies.size, ARENA_IDS.length, 'each has a look of its own, the same on both screens');
    /** The keyboard brings up all about a monster, and so does a finger further down. What evolving takes is on its card, for the mouse as well: berries, and a swap. */
    const [own] = s.offer, all = wording(allCards({ id: own, evolved: 0 }, null, { mine: true }));
    for (const page of g.seats) {
      await tabTo(page, at(`pick-${own}`), ...all); await page.keyboard.press('Escape'); await gone(page);
      for (const [form, row] of ['.is-evolve:not(.is-last)', '.is-last'].entries()) {
        const line = `${at(`pick-${own}`)} ${row} > span:last-child`;
        await page.locator(line).hover();
        await opened(page, line);
        assert.deepEqual(await card(page).locator('.mm-price b').allInnerTexts(), [EVOLVE_COST[form], 1].map(String));
        await page.mouse.move(640, 790);
        await gone(page);
      }
    }
    // On a phone it is a finger held down, on both screens.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2&opts={"arena":"swamp"}' });
    await settled(phones);
    const heldOn = async (id) => { for (const page of phones.seats) { await held(phones, page, id, ...told('swamp')); await page.touchscreen.tap(195, 420); await gone(page); } }; // this one stays until the next press, which does nothing else
    await heldOn('pick-arena');
    for (const page of phones.seats) await held(phones, page, `pick-${own}`, ...all);
    await skip(phones, bot(3), (x) => x.phase === 'battle');
    await settled(phones);
    await heldOn('arena');
  },

  /** A match of four and one of five, lying and standing, from either player: what the arena does then is seen on both screens, is over soon, and leaves what the rules say. */
  async 'what every arena does'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 3 }), teams = [[['sporling', { L: 5 }, 1], ['cinderpaw', { F: 4 }]], [['narlet', { W: 6 }, 1], ['voltray', { E: 5 }]]], took = [];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    /** From now on: which half of the sign lights up, how often the scene answers, and whether something is drawn over the board. */
    const follow = () => Promise.all(g.seats.map((page) => page.evaluate(() => {
      const [sign, wake, canvas] = ['.mm-power', '.mm-wake', '.mm-fx'].map((x) => document.querySelector(`.g-monsters ${x}`)), { animate } = Element.prototype;
      window.__seen = { lit: [], answers: 0, drawn: false };
      if (window.__eye) return;
      window.__eye = new MutationObserver((list) => { for (const { target: n, oldValue } of list) if (n === canvas) window.__seen.drawn ||= !n.hidden; else if (n.classList.contains('is-on') && !/is-on/.test(oldValue)) window.__seen.lit.push([...sign.children].indexOf(n)); });
      window.__eye.observe(sign, { subtree: true, attributeFilter: ['class'], attributeOldValue: true });
      window.__eye.observe(canvas, { attributeFilter: ['hidden'] });
      wake.animate = function (...x) { window.__seen.answers++; return animate.apply(this, x); };
    })));
    let s;
    for (const id of ARENA_IDS) {
      const { name, power } = ARENAS[id];
      for (const [k, [size, board, a, b]] of LARGE_ONES.entries()) {
        const seat = k >> 1, action = { type: 'swap', a, b }, slow = k === 1; // once as slow as it really is
        let ms = 0;
        for (let tries = 0; tries < (slow ? 3 : 1) && (!tries || ms > 2200); tries++) { // again if the computer was busy with something else
          s = await put(g, lucky(battle(teams[seat], teams[1 - seat], { turn: seat, swaps: 1, arena: id, board }, { hp: 120, berries: 3 }, { hp: 140, berries: 2, shield: 6 }), action, alone));
          await follow();
          if (slow) await clock(g.seats[seat]);
          s = await play(g, s, action);
          await free(g.seats[seat]);
          if (slow) ms = Math.min(ms || Infinity, await busy(g.seats[seat]));
        }
        if (slow) took.push(ms);
        const steps = s.last.steps.slice(1).filter((e) => e.why !== 'zap'); // Voltray has something to say to a large match, too
        assert.deepEqual(steps.map((e) => e.t), ['clear', 'swaps', 'power', kindOf(power.four[0])], `${id} ${size}`);
        assert.deepEqual([steps[2].size, s.swaps, s.turn], [size, 1, seat], 'and it brings the swap back');
        await compare(g, s);
        for (const page of g.seats) {
          assert.deepEqual(await page.evaluate(() => window.__seen), { lit: [size > LARGE ? 1 : 0], answers: size > LARGE ? 1 : 0, drawn: true }, `${id} ${size}: its half of the sign lights up, and for five the scene answers`);
          assert.equal(await text(page, 'news'), `${name}: ${power.name}`);
        }
      }
      // The past turns name it once for all of them.
      for (const page of g.seats) {
        await click(page, 'history');
        const row = `${ROOT} .mm-turn-of:first-child .mm-act.is-arena`;
        assert.deepEqual(await page.$$eval(row, (all) => all.map((n) => [n.querySelector('.mm-act__name').textContent, n.querySelectorAll('.mm-act__gem svg').length])), s.log.at(-1).acts.filter((x) => x.kind === 'power').map((x) => [`${power.name}${x.times > 1 ? ` ×${x.times}` : ''}`, 1]));
        await hover(page, `${row} .mm-act__name`, ...wording(arenaCard(id))); // what it brought stands beside that, on cards of its own
        await click(page, 'history');
      }
    }
    assert.ok(Math.max(...took) <= 2200, `a match of five takes ${took.join(', ')} ms`);
    t.note(`from the click until I can go on, with a match of five: ${ARENA_IDS.map((id, i) => `${id} ${took[i]} ms`).join(', ')}`);
  },

  /** With less motion nothing flies: a frame says which gems it is about, long enough to see it, and the same comes of it. */
  async 'what every arena does, with less motion'(t) {
    const g = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2', reducedMotion: 'reduce', speed: 2 }), [host] = g.seats;
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    /** What gets a frame from now on: [cells, for how long], one entry for each time. And whether anything moves meanwhile. */
    const follow = () => host.evaluate(() => {
      const gems = document.querySelector('.g-monsters .mm-gems'), now = performance.now.bind(performance);
      let open = null;
      window.__frames = []; window.__moves = 0;
      const end = () => { if (open) window.__frames.push([open.cells.sort((a, b) => a - b), (now() - open.at) * window.__mp.speed]); open = null; };
      new MutationObserver((list) => {
        for (const { type, target: n } of list) {
          if (type === 'childList') { if (open && open.at < now() - 20) end(); continue; }
          if (n.classList.contains('is-match')) { open ??= { cells: [], at: now() }; if (n.dataset.cell) open.cells.push(Number(n.dataset.cell)); } else if (n.isConnected) end();
        }
      }).observe(gems, { subtree: true, childList: true, attributeFilter: ['class'] });
      const look = () => { window.__moves += document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('.g-monsters')).length + !document.querySelector('.g-monsters .mm-fx').hidden; requestAnimationFrame(look); };
      look();
    });
    for (const id of ARENA_IDS) for (const [size, board, a, b] of [LARGE_ONES[0], LARGE_ONES[3]]) {
      const action = { type: 'swap', a, b };
      let s = await put(g, lucky(battle([['sporling', { L: 5 }, 1], ['cinderpaw', { F: 4 }]], [['narlet', { W: 6 }, 1], ['voltray', { E: 5 }]], { turn: 0, swaps: 1, arena: id, board }, { hp: 120, berries: 3 }), action, alone));
      await follow();
      s = await play(g, s, action, 'taps');
      await compare(g, s);
      const [, { groups: [[, match]] }, , , { t: kind, groups = [], cells = groups.flatMap(([, own]) => own) }] = s.last.steps, sorted = [...cells].sort((x, y) => x - y), frames = await host.evaluate(() => window.__frames);
      assert.deepEqual(frames.map(([own]) => own), [[...match].sort((x, y) => x - y), ...(kind === 'charge' ? [] : kind === 'paint' ? [sorted, sorted] : [sorted])], `${id} ${size}: the match, and then what the arena is about`);
      assert.ok(frames.every(([, ms]) => ms > 350), `${id} ${size}: frames of ${frames.map(([, ms]) => Math.round(ms))} ms`);
      assert.equal(await host.evaluate(() => window.__moves), 0, `${id} ${size}: nothing moves`);
      assert.equal(await text(host, 'news'), `${ARENAS[id].name}: ${ARENAS[id].power.name}`);
    }
  },

  /** What it does can set it off again, a match can come out of falling gems, and a turn can begin with one. Everything is in the air at the same time then, and nothing gets lost. */
  async 'an arena that goes off several times'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), [, board, a, b] = LARGE_ONES[0], swap = { type: 'swap', a, b }, times = (steps) => steps.filter((e) => e.t === 'power').length, last = (id, charge) => [id, charge, LAST_FORM];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    for (const [k, id] of ARENA_IDS.entries()) {
      const fed = k % 2, full = fed ? [last('sporling', { L: 2 }), last('coilbit', { E: 4 })] : [['sporling', { L: 2 }, 1], ['prismite', { F: 1, L: 3 }]]; // in every other one berries heal
      // One after the other in the same turn, with gems that count twice.
      let s = await put(g, lucky(battle(full, [['narlet', { W: 6 }], ['voltray', { E: 5 }]], { turn: 0, swaps: 1, arena: id, board }, { hp: 30, double: 1 }, { hp: 150, berries: 4 }), swap, (steps) => times(steps) > 1 && (!fed || steps.some((e) => e.food))));
      s = await play(g, s, swap);
      await compare(g, s);
      // The turn of the other one begins with it, from what last forms do to the board every turn.
      s = await put(g, lucky(battle([['narlet', { W: 6 }], ['voltray', { E: 5 }]], [last('voidling', { C: 1 }), last('prismite', { W: 1 })], { turn: 0, swaps: 0, arena: id }, { hp: 150 }, { hp: 40 }), { type: 'end' }, (steps) => times(steps) > 0));
      s = await play(g, s, { type: 'end' });
      assert.equal(s.turn, 1);
      await compare(g, s);
    }
  },

  /** An old phone does not know every way to draw, and something else can go wrong, too. Then a picture is missing there, but nobody has to wait and nothing is wrong afterwards. */
  async 'an effect that fails'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), old = g.seats[1], [, board, a, b] = LARGE_ONES[0], swap = { type: 'swap', a, b }, excuse = /could not show/;
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    await old.evaluate(() => {
      const no = () => { throw new Error('not on this phone'); }, { getBoundingClientRect } = Element.prototype;
      let coins = 0;
      Path2D.prototype.arc = no;
      Element.prototype.getBoundingClientRect = function () { return this.matches('.mm-coin') && coins++ % 2 ? no() : getBoundingClientRect.call(this); }; // it can be spent, but it does not come back
    });
    for (const id of ARENA_IDS) {
      let s = await put(g, lucky(battle([['sporling', { L: 5 }, 1], ['cinderpaw', { F: 4 }]], [['narlet', { W: 6 }, 1], ['voltray', { E: 5 }]], { turn: 0, swaps: 1, arena: id, board }, { hp: 120, berries: 3 }), swap, alone));
      s = await play(g, s, swap);
      await compare(g, s);
      s = await play(g, s, { type: 'end' });
      await compare(g, s);
      await old.waitForFunction(() => document.querySelector('.g-monsters .mm-fx').hidden, null, { timeout: 8000 });
    }
    assert.ok(t.problems.filter((p) => excuse.test(p)).length >= ARENA_IDS.length, 'it did go wrong, in every arena');
    t.problems.splice(0, t.problems.length, ...t.problems.filter((p) => !excuse.test(p)));
  },

  /** Once both monsters of a player have their last form, berries are health: from the board, stolen ones, and those that are left over. Until then they are for the next evolution. */
  async 'berries that heal'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 4 }), [host, guest] = g.seats, last = (id, charge = {}) => [id, charge, LAST_FORM];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const food = (s) => s.last.steps.filter((e) => e.food).map((e) => e.n), only = (steps) => steps.filter((e) => e.t === 'clear').length < 2, about = (s, me, seat) => wording(berryCard(seenBy(s, me, seat)[1], grown(s.players[seat])));
    /** Every number that rises over a health bar from now on, and what the bar says after each berry. */
    const follow = () => Promise.all(g.seats.map((page) => page.evaluate(() => {
      window.__rose = [];
      window.__up ??= new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.matches?.('.mm-num.is-heal')) window.__rose.push(n.textContent); });
      window.__up.observe(document.querySelector('.g-monsters .mm-pops'), { childList: true });
    })));
    const rose = async (...texts) => { for (const page of g.seats) assert.deepEqual(await page.evaluate(() => window.__rose), texts); };

    // What they are good for is on the card of their heap or sign, for either player: with the mouse, and with the Tab key.
    const THREE = berryMatch(3), eat = { type: 'swap', a: THREE.a, b: THREE.b }, mine = [last('sporling'), last('cinderpaw')], theirs = [last('narlet'), ['voltray', {}, 1]], at0 = (me, foe, change = {}) => battle(mine, theirs, { turn: 0, swaps: 2, arena: 'castle', board: THREE.board, ...change }, me, foe);
    let s = await put(g, lucky(at0({ hp: 100 }, { hp: 90, berries: 8 }), eat, only));
    await compare(g, s);
    for (const [me, page] of g.seats.entries()) {
      for (const seat of [0, 1]) await hover(page, at(`berries-${seat === me ? 'mine' : 'theirs'}`), ...about(s, me, seat));
      await tabTo(page, at('berries-mine'), ...about(s, me, me));
      await page.keyboard.press('Escape');
      await gone(page);
    }
    // Three berries: they fly to the heart, and health goes up by all of them.
    await follow();
    s = await play(g, s, eat);
    assert.deepEqual([food(s), s.players[0].hp, s.players[0].berries], [[3 * BERRY_HEALS], 100 + 3 * BERRY_HEALS, 0]);
    await compare(g, s);
    await rose(`+${3 * BERRY_HEALS}`);
    await click(guest, 'history');
    assert.equal(await guest.$eval(`${ROOT} .mm-turn-of:first-child header .is-heal`, (n) => n.textContent), `+${s.log.at(-1).fed}`, 'the past turns count it');
    await click(guest, 'history');
    // Never above the maximum: only what is missing, and with full health nothing at all.
    for (const missing of [1, 0]) {
      s = await put(g, lucky(at0({ hp: HEALTH.normal - missing }), eat, only));
      await follow();
      s = await play(g, s, eat);
      assert.deepEqual([food(s), s.players[0].hp], [missing ? [missing] : [], HEALTH.normal]);
      await compare(g, s);
      await rose(...(missing ? ['+1'] : []));
    }
    // The second evolution of the second monster: what is left over heals at once, and from then on the sign is there.
    s = await put(g, lucky(battle(theirs, mine, { turn: 0, swaps: 1 }, { hp: 90, berries: EVOLVE_COST[1] + 2 }, { hp: 100 }), { type: 'evolve', m: 1 }, (steps) => steps.every((e) => e.t !== 'clear')));
    await compare(g, s);
    s = await play(g, s, { type: 'evolve', m: 1 });
    assert.deepEqual([food(s), s.players[0].berries, s.players[0].hp], [[2 * BERRY_HEALS], 0, 90 + 2 * BERRY_HEALS]);
    await compare(g, s);
    // Stolen ones, as often as somebody takes them: with a move, and as a turn begins.
    const thief = IDS.find((id) => everyOf({ id, evolved: LAST_FORM }).some(({ does }) => does.some((e) => e.steal))), k = ROSTER[thief].moves.findIndex(({ does }) => does.some((e) => e.steal));
    s = await put(g, lucky(battle([last(thief, ROSTER[thief].full), last('cinderpaw')], [['narlet', {}], ['voltray', {}]], { turn: 0, swaps: 2 }, { hp: 60 }, { berries: 9 }), { type: 'fire', m: 0, k }, only));
    s = await play(g, s, { type: 'fire', m: 0, k });
    assert.ok(food(s).length === 1 && s.players[0].berries === 0 && s.players[0].hp === 60 + food(s)[0] && s.players[1].berries === 9 - food(s)[0] / BERRY_HEALS, JSON.stringify(s.last.steps));
    await compare(g, s);
    s = await play(g, s, { type: 'end' });
    await compare(g, s);
    const before = s.players[0].hp, had = s.players[1].berries;
    s = await play(g, s, { type: 'end' });
    assert.ok(s.last.steps.some((e) => e.t === 'steal') && s.players[0].hp > before && s.players[1].berries < had, 'and at the start of the next turn');
    await compare(g, s);
    // Under a finger, on the smallest phone, and with less motion.
    const phones = await pair(t, { width: 360, height: 640, touch: true, query: '&seed=2', reducedMotion: 'reduce', speed: 4 });
    phones.name = g.name;
    await skip(phones, bot(3), (x) => x.phase === 'battle');
    s = await put(phones, lucky(at0({ hp: 100 }, { hp: 90, berries: 8 }), eat, only));
    for (const [me, page] of phones.seats.entries()) {
      for (const seat of [0, 1]) { await held(phones, page, `berries-${seat === me ? 'mine' : 'theirs'}`, ...about(s, me, seat)); await page.touchscreen.tap(180, 300); await gone(page); }
      await snap(page, `berries-${me}`);
    }
    s = await play(phones, s, eat, 'taps');
    assert.equal(s.players[0].hp, 100 + 3 * BERRY_HEALS);
    await compare(phones, s);
  },

  /** On a phone a tap opens it. The next one closes it, wherever it is, and does nothing else. The card leaves the board free and stays while the battle goes on. */
  async 'the card of the arena under a finger'(t) {
    const g = await pair(t, { width: 360, height: 640, touch: true, query: '&seed=2', speed: 8, reducedMotion: 'reduce' }), [host, guest] = g.seats;
    const touch = async (page, where) => { await page.bringToFront(); await still(page, where); const b = await page.locator(where).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    g.name = 'Maximiliana-Bern';
    // While choosing it says what the arena is about, and nobody is chosen by the tap that closes it.
    let s = await both(g);
    await settled(g);
    await touch(host, at('pick-arena'));
    await opened(host, at('pick-arena'), ...wording(arenaCard(s.arena)));
    await touch(host, at(`pick-${s.offer[3]}`));
    await gone(host);
    assert.deepEqual(await both(g), s);
    await skip(g, bot(3), (x) => x.phase === 'battle');
    for (const id of ARENA_IDS) {
      s = await put(g, battle([['finlet', { W: 9 }, 2], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 0, swaps: 2, arena: id }, { hp: 60, berries: 9 }, { hp: 80 }));
      await compare(g, s);
      for (const [width, height] of [[360, 640], [390, 844], [640, 360], [844, 390]]) for (const [me, page] of g.seats.entries()) {
        await page.setViewportSize({ width, height });
        await touch(page, at('arena'));
        await opened(page, at('arena'), ...wording(arenaCard(id)));
        assert.deepEqual(await page.evaluate(arenaLayout), [], `${id} at ${width}×${height}, seat ${me}`);
        if (!me && width === 360) await snap(page, `card-${id}`);
        await touch(page, at('arena')); // the sign itself closes it, too
        await gone(page);
      }
    }
    // Whatever the next tap hits, it only closes the card.
    await host.setViewportSize({ width: 390, height: 844 });
    for (const where of ['cell="10"', 'testid="move-0-0"', 'testid="evolve-1"', 'testid="enemy-0"', 'testid="history"', 'testid="end-turn"', 'testid="hp-theirs"']) {
      await touch(host, at('arena'));
      await opened(host, at('arena'));
      await touch(host, `${ROOT} [data-${where}]`);
      await gone(host);
      await host.waitForTimeout(120);
      assert.deepEqual([await both(g), await host.locator('.is-picked, .is-no, .mm-look:not([hidden]), .mm-history:not([hidden])').count()], [s, 0], where);
    }
    await touch(host, at('arena'));
    await opened(host, at('arena'));
    await gestures.swipe(host, host, ...matching(decode(s.board))[0]);
    await gone(host);
    await host.waitForTimeout(300);
    assert.deepEqual([await both(g), await host.locator(`${ROOT} .is-held`).count()], [s, 0], 'and a swipe moves nothing');
    await touch(host, at('arena'));
    await opened(host, at('arena'));
    await host.touchscreen.tap(362, 24); // a button on top of the page, which belongs to the site
    await gone(host);
    assert.equal(await host.locator('[role="dialog"]:visible, [role="menu"]:visible').count(), 0);
    // It stays open while the other one plays.
    s = await put(g, battle([['finlet', { W: 40 }], ['voltray', {}]], [['snipkin', {}], ['nebkit', {}]], { turn: 0, swaps: 2 }, {}, { hp: 118 }));
    await touch(guest, at('arena'));
    for (const action of [{ type: 'fire', m: 0, k: 0 }, { type: 'end' }]) {
      s = await play(g, s, action);
      await settled(g);
      await opened(guest, at('arena'), ...wording(arenaCard(s.arena)));
    }
    await guest.touchscreen.tap(200, 300);
    await gone(guest);
    assert.deepEqual(await both(g), s);
  },

  /** Under the mouse it comes by itself, a click makes it stay, and the keyboard opens and closes it. */
  async 'the card of the arena with mouse and keys'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 8 }), [page, guest] = g.seats;
    g.name = 'Maximiliana-Bern';
    let s = await skip(g, bot(3), (x) => x.phase === 'battle');
    await page.bringToFront();
    for (const id of ARENA_IDS) {
      s = await put(g, battle([['finlet', { W: 9 }, 2], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 1, swaps: 2, arena: id }, { hp: 60, berries: 9 }, { hp: 80 }));
      for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [740, 700]]) {
        await page.setViewportSize({ width, height });
        await still(page, at('arena'));
        await page.locator(at('arena')).hover();
        await opened(page, at('arena'), ...wording(arenaCard(id)));
        assert.deepEqual(await page.evaluate(arenaLayout), [], `${id} at ${width}×${height}`);
        if (width === 1280) await snap(page, `card-${id}-desk`);
        await page.mouse.move(width / 2, height - 6);
        await gone(page);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const expanded = () => page.locator(at('arena')).getAttribute('aria-expanded'), later = async (ms = 320) => { await page.waitForTimeout(ms); return [await card(page).isVisible(), await expanded()]; };
    // A click makes it stay: it does not go with the mouse, nor give way to the card of something else, and the next click only closes it.
    s = await put(g, (x) => { x.turn = 0; });
    await page.locator(at('arena')).hover();
    await opened(page, at('arena'));
    await page.locator(at('arena')).click();
    await page.locator(at('move-0-0')).hover();
    assert.deepEqual(await later(), [true, 'true']);
    await opened(page, at('arena'), ...wording(arenaCard(s.arena)));
    await page.locator(at('move-0-0')).click();
    await gone(page);
    assert.deepEqual([await both(g), await expanded()], [s, 'false'], 'the move waits for a click of its own');
    await page.locator(at('arena')).click();
    await opened(page, at('arena'));
    await page.locator(at('arena')).click();
    assert.deepEqual(await later(), [false, 'false'], 'and it does not come back under the mouse');
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    // It opens as soon as it has the focus. Enter and the space bar close and open it, Escape closes it, and the next Tab leaves it.
    await page.mouse.move(640, 794);
    await tabTo(page, at('arena'), ...wording(arenaCard(s.arena)));
    for (const [key, open] of [['Enter', false], ['Enter', true], ['Space', false], ['Space', true], ['Escape', false], ['Enter', true]]) { await page.keyboard.press(key); assert.deepEqual(await later(60), [open, String(open)], key); }
    await page.keyboard.press('Tab');
    assert.equal(await expanded(), 'false');
    assert.deepEqual(await both(g), s);
    // In a small square, as beside an open chat, the longest card cannot leave the board free. There it goes as soon as somebody does something.
    s = await put(g, (x) => { x.arena = ARENA_IDS.find((id) => ARENAS[id].keeps); });
    await guest.bringToFront();
    await guest.setViewportSize({ width: 560, height: 528 });
    await still(guest, at('arena'));
    await guest.locator(at('arena')).click();
    await opened(guest, at('arena'), ...wording(arenaCard(s.arena)));
    assert.deepEqual(await guest.evaluate(arenaLayout), ['it lies on the board']);
    s = await play(g, s, { type: 'end' });
    await gone(guest);
  },

  /** What lies on a button is drawn anew when somebody does something, and a browser drops the click if what was pressed has gone by the time the mouse button is let go. */
  async 'a slow click while the other one plays'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2' }), [page] = g.seats;
    await skip(g, bot(3), (x) => x.phase === 'battle');
    await page.bringToFront();
    const table = battle([['finlet', { W: 9 }], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 1, swaps: 2 }, {}, { berries: EVOLVE_COST[0] });
    const slowly = async (part, action, anew = true) => {
      const what = page.locator(`${ROOT} ${part}`).first(), { x, y, width, height } = await what.boundingBox(), old = await what.elementHandle();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await play(g, await both(g), action);
      if (anew) await page.waitForFunction((n) => !n.isConnected, old, { timeout: 5000 }); // meanwhile
      await page.mouse.up();
    };
    await put(g, table);
    await slowly('.mm-place .mm-power svg', { type: 'end' }, false);
    await page.locator(at('move-0-0')).hover();
    await page.waitForTimeout(320);
    assert.equal(await page.locator(at('arena')).getAttribute('aria-expanded'), 'true', 'the click makes the card of the arena stay');
    // In a narrow window a click on a monster of the other one shows all about it.
    await put(g, table);
    await page.setViewportSize({ width: 520, height: 800 });
    await still(page, at('enemy-0'));
    await slowly('[data-testid="enemy-0"] .mm-marks svg', { type: 'evolve', m: 0 });
    await page.locator(`${ROOT} .mm-look .mm-card`).waitFor({ timeout: 3000 });
  },

  /** The first attack of a turn says how much more it does, and what a monster cannot keep is marked before it fades. In one arena it keeps more. */
  async 'first strike, and charge that fades'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), [host, guest] = g.seats;
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const { coilbit: { full: { E: most }, moves: [{ cost: { E: price }, does: [{ hit }] }] }, voltray } = ROSTER, [stays, fades] = [true, false].map((k) => ARENA_IDS.find((id) => !!ARENAS[id].keeps === k)), first = FIRST_STRIKE;
    const over = (page, side, m) => page.locator(`${at(`stock-${side}-${m}`)} i.is-over`).count(), says = (page, id) => page.locator(`${at(id)} .mm-move__words`).innerText();
    const start = (arena) => put(g, battle([['coilbit', { E: most + price + 5 }], ['voltray', { W: voltray.full.W + 1, E: voltray.full.E + 2 }]], [['voidling', { C: 4 }], ['snaplet', { L: 4 }]], { turn: 0, swaps: 2, arena, fresh: 1 }, {}, { hp: 110 }));

    let s = await start(fades);
    await compare(g, s);
    for (const [page, own, side] of [[host, '', 'mine'], [guest, 'enemy-', 'theirs']]) {
      assert.deepEqual([await over(page, side, 0), await over(page, side, 1), parseInt(await says(page, `${own}move-0-0`), 10)], [price + 5, 3, hit + first]);
      await hover(page, at(own ? 'enemy-0' : 'evolve-0'), `${price + 5} electric will fade when the turn ends.`);
      await hover(page, at(own ? 'enemy-1' : 'evolve-1'), '1 water and 2 electric will fade when the turn ends.');
      await hover(page, at(`${own}move-0-0`), `That includes +${first} for the first attack of a turn.`);
    }
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    assert.equal(s.players[1].hp, 110 - hit - first);
    await compare(g, s);
    assert.deepEqual([await over(host, 'mine', 0), parseInt(await says(host, 'move-0-0'), 10), parseInt(await says(guest, 'enemy-move-0-0'), 10)], [5, hit, hit], 'the second one does what it says');
    await gone(host);
    s = await play(g, s, { type: 'end' });
    assert.deepEqual(s.players[0].team.map((m) => m.charge), [{ E: most }, voltray.full]);
    assert.equal(s.last.steps[0].t, 'fade', 'it goes before anything else happens');
    await compare(g, s);
    for (const [page, side] of [[host, 'mine'], [guest, 'theirs']]) for (const m of [0, 1]) assert.equal(await over(page, side, m), 0);

    s = await start(stays);
    await compare(g, s);
    assert.equal(await over(host, 'mine', 0), 0);
    s = await play(g, s, { type: 'end' });
    assert.equal(s.players[0].team[0].charge.E, most + price + 5);
    await compare(g, s);
  },

  /** A pile pays for the same move twice, the silver goes before the health, and the coins of the swaps come and go. On both screens. */
  async 'piles, silver and coins at work'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 });
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    /** Writes down whatever a number on the screen becomes from now on. `numbers`: name -> [test id, attribute; without one the text] for each seat. */
    const follow = (numbers) => Promise.all(g.seats.map((page, seat) => page.evaluate((list) => {
      window.__came = [];
      for (const [name, [id, attribute]] of Object.entries(list)) {
        const node = document.querySelector(id), read = () => Number(attribute ? node.getAttribute(attribute) : node.textContent);
        let was = read();
        new MutationObserver(() => { const now = read(); if (now !== was) window.__came.push([name, was = now]); }).observe(node, { attributes: true, childList: true, characterData: true, subtree: true });
      }
    }, Object.fromEntries(Object.entries(numbers).map(([name, f]) => [name, f(seat ? 'theirs' : 'mine', seat ? 'mine' : 'theirs')])))));
    const came = async (...names) => { await settled(g); return Promise.all(g.seats.map((page) => page.evaluate((names) => window.__came.filter(([name]) => names.includes(name)).map((x) => x.join(' ')), names))); };
    const at = (id) => `.g-monsters [data-testid="${id}"]`, twice = (x) => [x, x];
    const { cost: { E: price }, does: [{ hit }] } = ROSTER.coilbit.moves[1], { W: water } = ROSTER.finlet.moves[0].cost, plenty = [['coilbit', { E: 2 * price + 1 }], ['snaplet', { L: 3 }]], ours = [['finlet', { W: 2 * water + 1 }], ['voltray', { E: ROSTER.voltray.moves[0].cost.E - 1 }]], theirs = [['voidling', { C: 4 }], ['snaplet', { L: 4 }]];

    // The same move twice. A shield takes all of the first hit but 3.
    let s = await put(g, battle(plenty, theirs, { turn: 0, swaps: 1 }, {}, { hp: 90, shield: hit - 3 }));
    await compare(g, s);
    await follow({ pile: (mine) => [`${at(`stock-${mine}-0`)} .mm-pile`, 'data-n'], silver: (_, foe) => [at(`shield-${foe}`)], health: (_, foe) => [at(`hp-${foe}`)] });
    for (const left of [price + 1, 1]) { s = await play(g, s, { type: 'fire', m: 0, k: 1 }); assert.equal(s.players[0].team[0].charge.E, left); }
    assert.deepEqual(await came('pile'), twice([`pile ${price + 1}`, 'pile 1']));
    assert.deepEqual(await came('silver', 'health'), twice(['silver 0', 'health 87', `health ${87 - hit}`]), 'first the silver, then the health');
    await compare(g, s);

    // All hits of a move are one number that grows with each of them, however many there are, and each has the whole bonus in it.
    const [many, k] = IDS.flatMap((id) => [0, 1].map((k) => [id, k])).find(([id, k]) => { const [{ hit, times }] = ROSTER[id].moves[k].does; return Number.isInteger(hit) && times > 2; }), { hit: each, times } = ROSTER[many].moves[k].does[0];
    s = await put(g, battle([[many, ROSTER[many].full], ours[0]], theirs, { turn: 0, swaps: 1 }, { next: 6 }, { hp: 90 }));
    for (const page of g.seats) await page.evaluate(() => {
      const pops = document.querySelector('.g-monsters .mm-pops'), look = () => { const n = pops.querySelector('.mm-num.is-sum.is-hurt'), text = n?.firstChild.textContent; if (text && text !== window.__sums.at(-1)?.[0]) window.__sums.push([text, n.lastChild.textContent]); };
      window.__sums = [];
      new MutationObserver(look).observe(pops, { childList: true, subtree: true, characterData: true });
    });
    s = await play(g, s, { type: 'fire', m: 0, k });
    await compare(g, s);
    for (const page of g.seats) assert.deepEqual(await page.evaluate(() => window.__sums), Array.from({ length: times }, (_, i) => [`−${(i + 1) * (each + 6)}`, i ? `${i + 1} hits` : '']));
    for (const n of [2, 8, 20, 60]) assert.ok(beatsOf(n).at(-1) < 1500, 'the more there are, the faster they come');

    // A match of four: its coin is gone and another one comes. The gems land in the pile one by one.
    s = await put(g, battle(ours, theirs, { turn: 0, swaps: 1, arena: 'aurora', board: 'WWFWLCLFLWCEBBCEBLFFELBEFCELFCLBELCEFCLBCF' }, { berries: 3 }));
    const had4 = s.players[0].team[0].charge.W;
    await follow({ coins: () => [at('swaps'), 'data-n'], pile: (mine) => [`${at(`stock-${mine}-0`)} .mm-pile`, 'data-n'] });
    s = await play(g, s, { type: 'swap', a: 2, b: 9 });
    assert.deepEqual((await came('coins')).map((x) => x.slice(0, 2)), twice(['coins 0', 'coins 1']));
    for (const pile of await came('pile')) assert.deepEqual(pile.slice(0, 4), [1, 2, 3, 4].map((n) => `pile ${had4 + n}`), 'nothing of it is lost');
    await compare(g, s);

    // No swap left, but the turn goes on: the board sleeps and lets go of nothing, a dark move only shakes, and all that without a sound.
    s = await put(g, battle([plenty[0], ours[1]], theirs, { turn: 0, swaps: 0 }, { berries: 4 }));
    const [me] = g.seats, looks = () => me.evaluate(() => { const q = (x) => document.querySelector(`.g-monsters ${x}`); return { board: /brightness\(0\.6/.test(getComputedStyle(q('.mm-gems')).filter), end: q('.mm-end').classList.contains('is-next') && getComputedStyle(q('.mm-end')).opacity === '1', turn: q('[data-testid="turn"] .mm-plate__rest').textContent }; });
    await pause(400);
    assert.deepEqual(await looks(), { board: true, end: true, turn: 'Your turn' });
    const quiet = await heard(me);
    await gestures.drag(me, me, ...matching(decode(s.board))[0]);
    await refused(me, 'move-1-0'); await refused(me, 'evolve-0');
    await pause(250);
    assert.deepEqual([await both(g), await heard(me)], [s, quiet]);
    s = await play(g, s, { type: 'fire', m: 0, k: 1 });
    assert.deepEqual([s.turn, s.swaps, s.players[0].team[0].charge.E], [0, 0, price + 1], 'a move still works');
    s = await play(g, s, { type: 'end' });
    await compare(g, s);

    // Charge of the arena lands on both of mine, though the gems of the match are for neither.
    const [{ charge }] = ARENAS.crystals.power.four, [, four, a, b] = LARGE_ONES[0], swap = { type: 'swap', a, b }, charges = () => s.players[0].team.map((mon) => Object.values(mon.charge).reduce((n, x) => n + x));
    s = await put(g, lucky(battle(ours, theirs, { turn: 0, swaps: 2, arena: 'crystals', board: four }), swap, alone));
    const had = charges();
    s = await play(g, s, swap);
    assert.deepEqual([charges(), s.swaps], [had.map((n) => n + charge), 2]);
    await compare(g, s);
  },

  /** All of them, one after the other, by either player, while everything that can come in between is there: spikes, a shield, burn, a bridge, bonuses. What both screens show after each is what the rules say. */
  async 'every move and every evolution'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 14 }), did = new Set();
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const plenty = (id) => Object.fromEntries(Object.entries(ROSTER[id].full).map(([gem, n]) => [gem, 2 * n])), at = (i) => IDS[i % IDS.length];
    for (const [i, id] of IDS.entries()) for (const form of [0, LAST_FORM]) {
      const seat = (i + form) % 2, own = [[id, plenty(id), form], [at(i + 5), plenty(at(i + 5)), 1]], others = [[at(i + 9), plenty(at(i + 9)), 1], [at(i + 13), plenty(at(i + 13)), form]];
      const me = { hp: 150, berries: EVOLVE_COST[0] + EVOLVE_COST[1], shield: 6, next: 2, sparks: form && 1, spikes: 2 }, foe = { hp: 200, berries: 4, shield: 9, burn: 5, grows: form && 1, hot: form, spikes: 3, bridge: i % 3 ? 0 : 1, stand: 25 };
      let s = await put(g, battle(...(seat ? [others, own] : [own, others]), { turn: seat, swaps: 3, turns: 8 + seat, arena: ARENA_IDS[i % ARENA_IDS.length], fresh: 1, lastMove: { id: 'snaplet', k: 0, evolved: 1, used: 0, paid: { ...ROSTER.snaplet.moves[0].cost } } }, ...(seat ? [foe, me] : [me, foe])));
      const go = async (action, can) => { if (s.phase !== 'battle' || s.turn !== seat || !can) return; s = await play(g, s, action); did.add(`${id} ${JSON.stringify(action)}`); if (s.phase === 'battle') await compare(g, s); };
      for (const k of [0, 1]) await go({ type: 'fire', m: 0, k }, canFire(s, 0, k));
      if (!form) for (let n = 0; n < LAST_FORM; n++) await go({ type: 'evolve', m: 0 }, canGrow(s, 0));
      for (let n = 0; n < 2 && s.phase === 'battle'; n++) { s = await play(g, s, { type: 'end' }); if (s.phase === 'battle') await compare(g, s); } // and back again: what it brings every turn
    }
    for (const id of IDS) for (const action of [{ type: 'fire', m: 0, k: 0 }, { type: 'fire', m: 0, k: 1 }, { type: 'evolve', m: 0 }]) assert.ok(did.has(`${id} ${JSON.stringify(action)}`), `${id} has done ${JSON.stringify(action)}`);
  },

  /** Every move can be used so often in a turn. A light beside it goes out each time, on both screens, and with a new turn all of them are lit again, also with an extra one. */
  async 'the lights beside a move'(t) {
    const g = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2', speed: 8 }), [host, guest] = g.seats, { E: price } = ROSTER.coilbit.moves[0].cost, fire = { type: 'fire', m: 0, k: 0 };
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const lit = () => Promise.all([[host, ''], [guest, 'enemy-']].map(([page, own]) => page.locator(`${at(`${own}move-0-0`)} .mm-uses > i:not(.is-used)`).count())), words = (n) => `Used ${n} of ${USES} this turn`;
    let s = await put(g, battle([['coilbit', { E: (USES + 2) * price }], ['nebkit', {}, 1]], [['finlet', {}], ['inkpip', {}]], { turn: 0, swaps: 2 }, { hp: 100, berries: EVOLVE_COST[1] }, { hp: 200 }));
    for (let n = 0; n < USES; n++) {
      assert.deepEqual(await lit(), [USES - n, USES - n]);
      await held(g, host, 'move-0-0', words(n));
      await host.touchscreen.tap(195, 420); // puts the card away
      await gone(host);
      s = await play(g, s, fire);
      await compare(g, s);
    }
    assert.deepEqual([await lit(), s.players[0].team[0].charge.E], [[0, 0], 2 * price], 'none is left, though there is charge for more');
    await refused(host, 'move-0-0');
    assert.deepEqual(await both(g), s);
    await held(g, host, 'move-0-0', words(USES), 'cannot be used again before the next one');
    await host.touchscreen.tap(195, 420);
    await gone(host);
    // Another turn is a new one.
    s = await play(g, s, { type: 'evolve', m: 1 });
    while (s.turns === 9) s = await play(g, s, { type: 'end' });
    await compare(g, s);
    assert.deepEqual([s.turn, s.last.steps.find((e) => e.t === 'turn').again, await lit()], [0, true, [USES, USES]]);
    s = await play(g, s, fire);
    await compare(g, s);
    assert.deepEqual(await lit(), [USES - 1, USES - 1]);
  },

  /** Ice holds up the other side only. Both see how many matches that side has left, and once there are none, all of it shatters and whoever made it collects the whole board. */
  async 'ice'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), [host, guest] = g.seats, [, board] = LARGE_ONES[0], mine = [['narlet', { W: 18 }, 1], ['coilbit', {}]], theirs = [['finlet', { W: 4 }], ['snaplet', { L: 3 }]];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const count = () => Promise.all(g.seats.map((page) => page.locator(at('ice')).innerText().then(Number))), same = async (s, why) => { await pause(250); assert.deepEqual(await both(g), s, why); };
    // Theirs is the turn, and some of the board is frozen: such a gem does not move for them, but it still counts in a match. The number beside the board is on both screens.
    const [, , a, b] = LARGE_ONES[0], cold = PAIRS.find(([x, y]) => x !== a && y !== a && x !== b && y !== b && board[x] !== board[y]);
    let s = await put(g, battle(mine, theirs, { turn: 1, swaps: 2, arena: 'castle', frost: 0, board: iced(board, cold) }, { hp: 150 }, { hp: 150 }));
    await compare(g, s);
    await gestures.drag(guest, guest, ...cold);
    await same(s, 'it is held fast');
    await hover(host, at('ice'), ...wording(iceCard(matchesLeft(s), { mine: true }, g.name)));
    await hover(guest, at('ice'), ...wording(iceCard(matchesLeft(s), { mine: false, name: 'Ana' }, g.name)));
    s = await play(g, s, { type: 'swap', a, b });
    assert.ok(s.last.steps.some((e) => e.t === 'clear'), 'the others still match');
    await compare(g, s);
    // For whoever has made it, it is no obstacle, and a move makes more of it.
    s = await put(g, battle(mine, theirs, { turn: 0, swaps: 2, arena: 'castle', frost: 0, board: iced(board, cold) }, { hp: 150 }, { hp: 150 }));
    s = await play(g, s, { type: 'swap', a: cold[0], b: cold[1] });
    assert.equal(s.swaps < 2 || s.last.steps.length > 1, true);
    await compare(g, s);
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    assert.ok(s.last.steps.some((e) => e.t === 'ice'));
    await compare(g, s);
    s = await play(g, s, { type: 'fire', m: 0, k: 1 }); // and the big one collects it
    assert.ok(s.last.steps.some((e) => e.by === 'ice' && !e.whole));
    await compare(g, s);
    // What has held them up in their turn melts as this one ends. Both can see that before, and read it.
    s = await put(g, battle(mine, theirs, { turn: 0, swaps: 2, arena: 'castle', frost: 0, board: iced(board, cold), thin: [...cold] }, { hp: 150 }, { hp: 150 }));
    await compare(g, s);
    for (const [page, who, foe] of [[host, { mine: true }, g.name], [guest, { mine: false, name: 'Ana' }, g.name]]) await hover(page, at('ice'), ...wording(iceCard(matchesLeft(s), who, foe, true)));
    await snap(host, 'thin-ice');
    s = await play(g, s, { type: 'end' });
    assert.ok(s.last.steps.some((e) => e.t === 'thaw'));
    await compare(g, s);
    // A gem whose ice has just melted can freeze again at once, as the same turn ends.
    const twice = ({ last: { steps } }) => { const [melted, frozen] = ['thaw', 'ice'].map((t) => steps.find((e) => e.t === t)?.cells ?? []); return melted.some((i) => frozen.includes(i)); };
    s = await put(g, (x) => { battle(mine, theirs, { turn: 0, swaps: 0, arena: 'castle', frost: 0, board: iced(board, cold), thin: [...cold] }, { hp: 150 }, { hp: 150 })(x); while (!twice(reduce(x, { type: 'end' }, { seat: 0, now: 0 }))) x.rng++; });
    s = await play(g, s, { type: 'end' });
    assert.ok(twice(s));
    await compare(g, s);
    // The whole board is frozen. Nothing is left to match for them, and their button for the end of the turn calls. Then everything is mine.
    s = await put(g, battle(mine, theirs, { turn: 1, swaps: 2, arena: 'castle', frost: 0, board: iced(board) }, { hp: 150 }, { hp: 150 }));
    assert.deepEqual([matchesLeft(s), await count()], [0, [0, 0]]);
    await compare(g, s);
    const [[x, y]] = matching(decode(board));
    await gestures.drag(guest, guest, x, y);
    await same(s, 'nothing moves');
    s = await play(g, s, { type: 'end' });
    const whole = s.last.steps.find((e) => e.whole);
    assert.equal(whole.groups.reduce((n, [, cells]) => n + cells.length, 0), 42);
    assert.ok(s.turn === 0 && s.players[0].team[0].charge.W > 18, 'and it is collected');
    await compare(g, s);
    for (const page of g.seats) {
      await click(page, 'history');
      await hover(page, `${ROOT} .mm-turn-of:first-child .mm-act.is-ice .mm-act__name`, 'Deep freeze', '42 gems');
      await click(page, 'history');
    }
  },

  /** What is shown in a place of its own: a last stand, anchors in the tray, burn that grows, spikes, lightning. On both screens, while it happens and afterwards. */
  async 'a last stand, anchors, spikes and lightning'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), kinds = (s) => s.last.steps.map((e) => (e.t === 'hit' ? e.why : e.key ?? e.t));
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    // More than enough to win, but once it does not.
    let s = await put(g, battle([['coilbit', ROSTER.coilbit.full], ['cinderpaw', {}]], [['fusling', {}, 2], ['narlet', {}]], { turn: 0, swaps: 1 }, { hp: 150 }, { hp: 9, stand: 25 }));
    s = await play(g, s, { type: 'fire', m: 0, k: 1 });
    assert.deepEqual([kinds(s), s.phase, s.players[1].hp > 9, s.players[1].stand], [['fire', 'move', 'stand'], 'battle', true, 0]);
    await compare(g, s);
    for (const page of g.seats) {
      await click(page, 'history');
      await hover(page, `${ROOT} .mm-turn-of:first-child .mm-act.is-stand .mm-act__name`, 'Last stand', String(s.players[1].hp));
      await click(page, 'history');
    }
    // Two anchors: their next turn has no swaps at all, and says why. Moves still work, and the turn after that is as always.
    const drop = { type: 'fire', m: 0, k: 1 }, anchors = Object.fromEntries(Object.entries(ROSTER.inkpip.full).map(([c, n]) => [c, 2 * n]));
    s = await put(g, battle([['inkpip', anchors], ['cinderpaw', {}]], [['fusling', {}], ['snaplet', { L: 9 }]], { turn: 0, swaps: 1 }, { hp: 150 }, { hp: 200, burn: 5, grows: 1 }));
    for (let n = 1; n <= SWAPS; n++) { s = await play(g, s, drop); assert.equal(s.players[1].slow, n); await compare(g, s); }
    s = await play(g, s, { type: 'end' });
    assert.deepEqual([s.turn, s.swaps, s.less, s.players[1].slow, s.players[1].burn], [1, 0, SWAPS, 0, 6], 'and the fire on them has grown');
    await compare(g, s);
    for (const page of g.seats) assert.equal(await page.locator('.mm-chains').isVisible(), true, 'chains lie over the board');
    s = await play(g, s, { type: 'fire', m: 1, k: 0 });
    await compare(g, s);
    for (const swaps of [SWAPS, SWAPS]) { if (s.swaps) break; s = await play(g, s, { type: 'end' }); assert.equal(s.swaps, swaps); await compare(g, s); }
    // Every hit comes back from spikes, and that can end the battle. A bridge stops the first one.
    s = await put(g, battle([['embercrow', ROSTER.embercrow.full], ['cinderpaw', {}]], [['snipkin', {}, 2], ['tockling', {}, 1]], { turn: 0, swaps: 1 }, { hp: 50 }, { hp: 200, spikes: 4, bridge: 1, berries: 2 }));
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    const { times } = ROSTER.embercrow.moves[0].does[0];
    assert.deepEqual([s.players[0].hp, s.players[1].bridge, s.last.steps.filter((e) => e.stopped).length], [50 - 4 * times, 2, 1]);
    await compare(g, s);
    // Large matches zap, together with whatever else a match brings, and Tail Zap makes that stronger.
    const [, large, a, b] = LARGE_ONES[0], swap = { type: 'swap', a, b };
    s = await put(g, lucky(battle([['voltray', ROSTER.voltray.full], ['cinderpaw', {}]], [['fusling', {}], ['snaplet', {}]], { turn: 0, swaps: 2, board: large, arena: 'castle' }, { hp: 150 }, { hp: 150, shield: 1 }), swap, alone));
    const before = s.players[0].zaps, { zaps } = ROSTER.voltray.moves[0].does[0];
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    assert.deepEqual([s.players[0].zaps, s.players[1].hp, kinds(s).includes('move')], [before + zaps, 150, false], 'it is no attack');
    await compare(g, s);
    s = await play(g, s, swap);
    assert.ok(s.last.steps.filter((e) => e.why === 'zap').every((e) => e.n === before + zaps) && s.players[1].hp < 150, JSON.stringify(s.last.steps));
    await compare(g, s);
  },

  /**
   * Quill Storm shoots spikes: they have left their number before the hit lands, and Encore shoots as many again without losing any. The last form gets some for every swap of the enemy, whether it
   * matches or not, and both screens say for whom. With less motion as well.
   */
  async 'quills, and spikes for every swap'(t) {
    const full = (id) => Object.fromEntries(Object.entries(ROSTER[id].full).map(([c, n]) => [c, 2 * n])), storm = { type: 'fire', m: 0, k: 1 }, had = 15, [, quiet, a, b] = LARGE_ONES[0], foes = [['coilbit', {}], ['finlet', {}]];
    for (const [width, height, reducedMotion] of [[1280, 800, 'no-preference'], [390, 844, 'reduce']]) {
      const touch = width < 1000, g = await pair(t, { width, height, touch, query: '&seed=2', speed: 6, reducedMotion }), swapping = touch ? 'swipe' : 'drag';
      g.name = 'Maximiliana-Bern';
      await skip(g, bot(3), (x) => x.phase === 'battle');
      /** Writes down what the health and the spikes of both players become from now on, every large word and every line of news. */
      const watching = () => Promise.all(g.seats.map((page) => page.evaluate(() => {
        const root = document.querySelector('.g-monsters'), q = (x) => root.querySelector(x), came = window.__told = [], follow = (name, node, read) => { let was = read(); new MutationObserver(() => { const now = read(); if (now !== was) came.push(`${name} ${was = now}`); }).observe(node, { childList: true, characterData: true, subtree: true }); };
        for (const side of ['mine', 'theirs']) { follow(`health ${side}`, q(`[data-testid="hp-${side}"]`), () => q(`[data-testid="hp-${side}"]`).textContent); follow(`spikes ${side}`, q(`.mm-hud.is-${side}`), () => q(`.mm-hud.is-${side} .mm-chip.is-spikes`)?.textContent ?? '0'); }
        follow('news', q('.mm-news'), () => q('.mm-news').textContent);
        new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) came.push(`large ${n.textContent}`); }).observe(q('.mm-pops'), { childList: true });
      })));
      const told = async () => { await settled(g); return Promise.all(g.seats.map((page) => page.evaluate(() => window.__told))); }, sides = (seat) => (seat ? ['theirs', 'mine'] : ['mine', 'theirs']); // for either page: [whose spikes these are, the other one]

      // With spikes, and once more by Encore. The number goes down in steps, and only then the enemy is hit.
      let s = await put(g, battle([['tockling', full('tockling'), 1], ['beatkin', full('beatkin')]], foes, { turn: 0, swaps: 2, board: quiet }, { spikes: had, berries: EVOLVE_COST[1] }, { hp: 200, max: 210 }));
      await watching();
      s = await play(g, s, storm);
      const { n: shot, spikes: left } = s.last.steps.find((e) => e.t === 'shoot'), { n: hurt } = s.last.steps.find((e) => e.t === 'hit');
      assert.ok(shot > 0 && left === had - shot, `${shot} of ${had}`);
      for (const [seat, list] of (await told()).entries()) {
        const [own, foe] = sides(seat), gone = list.indexOf(`spikes ${own} ${left || 0}`), hit = list.findIndex((x) => x.startsWith(`health ${foe}`)), what = `${reducedMotion}, seat ${seat}: ${list.join(', ')}`;
        assert.ok(gone >= 0 && hit > gone, what);
        assert.ok(list.includes(`large −${shot}`) && list.some((x) => x.startsWith(`large −${hurt}`)), what);
        assert.equal(list[hit], `health ${foe} ${200 - hurt}`, what);
      }
      await compare(g, s);
      await watching();
      s = await play(g, s, { type: 'fire', m: 1, k: 1 });
      assert.deepEqual([s.last.steps.find((e) => e.t === 'echo').shot, s.last.steps.some((e) => e.t === 'shoot'), s.players[0].spikes], [shot, false, left], 'Encore shoots as many, and none of them is lost');
      for (const [seat, list] of (await told()).entries()) assert.ok(!list.some((x) => x.startsWith('spikes')) && list.some((x) => x.startsWith(`health ${sides(seat)[1]}`)), list.join(', '));
      await compare(g, s);

      // The last form. Both are told what it does, and for whom.
      await watching();
      s = await play(g, s, { type: 'evolve', m: 0 });
      assert.equal(s.players[0].ticks, TICKS);
      for (const [seat, list] of (await told()).entries()) assert.ok(list.includes(`large ${seat ? 'Your swaps give them' : 'Their swaps give you'} spikes`), `${reducedMotion}, seat ${seat}: ${list.join(', ')}`);
      await compare(g, s);
      // My own swap brings nothing. Both of the enemy do, the one that matches nothing as well.
      s = await play(g, s, { type: 'swap', a, b }, swapping);
      assert.ok(s.last.steps.every((e) => e.from !== 'swap'));
      if (s.turn === 0) s = await play(g, s, { type: 'end' });
      for (const large of [true, false]) {
        s = await put(g, (x) => Object.assign(x, { board: quiet, swaps: 2, frost: null, thin: [] }));
        const cells = decode(quiet), before = s.players[0].spikes, [from, to] = large ? [a, b] : swaps(cells).find((x) => !matching(cells).some((y) => String(y) === String(x)));
        await watching();
        s = await play(g, s, { type: 'swap', a: from, b: to }, swapping);
        assert.deepEqual([s.last.steps.some((e) => e.t === 'clear'), s.players[0].spikes], [large, before + TICKS]);
        for (const [seat, list] of (await told()).entries()) {
          const [own] = sides(seat), what = `${reducedMotion}, seat ${seat}: ${list.join(', ')}`;
          for (const x of [`spikes ${own} ${before + TICKS}`, `large +${TICKS}`, `news ${ROSTER.tockling.names[LAST_FORM]}: +${TICKS} ${TICKS > 1 ? 'spikes' : 'spike'}`]) assert.ok(list.includes(x), `"${x}" is missing for ${what}`);
        }
        await compare(g, s);
      }
      // The past turns say it as well: how many it was, with the dot of whoever got them.
      const { ticks } = s.log.at(-1);
      for (const [seat, page] of g.seats.entries()) {
        await click(page, 'history');
        const own = page.locator(`${ROOT} .mm-turn-of:first-child .mm-given`);
        assert.equal(await own.innerText(), `+${ticks}`);
        assert.equal(await own.locator(`.mm-dot.is-${sides(seat)[0]}`).count(), 1);
        if (!touch) await hover(page, `${ROOT} .mm-turn-of:first-child .mm-given`, pastCard('given', ticks).title);
        await snap(page, `quills-past-${width}-${seat}`);
        await click(page, 'history');
      }
    }
  },

  /** The bite of a wave. The rows have left the board before it lands, their water larger than the rest, and nothing of them comes to a stock. What falls after them counts as always. */
  async 'a row that is eaten'(t) {
    const bite = { type: 'fire', m: 0, k: 1 }, full = (id) => Object.fromEntries(Object.entries(ROSTER[id].full).map(([c, n]) => [c, 2 * n])), foes = [['coilbit', {}], ['twigator', {}]];
    const upper = 'EWEBCEBBFBWWBFLFFCBCCFELEBFC', lower = { none: 'FFCCFLFELBCEBE', one: 'FFCCFLFELWCEBE', five: 'FFCCFLFWWLWWEW', ten: 'WWFWWLWWWLWWEW', frozen: 'FFCcFLFwLWCeWE' }, alone = (steps) => steps.every((e) => e.by !== 'match'), LAST_BITE = 1;
    for (const [width, height, reducedMotion] of [[1280, 800, 'no-preference'], [390, 844, 'reduce']]) {
      const g = await pair(t, { width, height, touch: width < 1000, query: '&seed=2', speed: 6, reducedMotion }), calm = reducedMotion === 'reduce';
      await skip(g, bot(3), (x) => x.phase === 'battle');
      /** Writes down which gems lie on the board at the moment the enemy is hit, how they are marked, and how many gems are on their way to a heap at most. */
      const watching = () => Promise.all(g.seats.map((page, seat) => page.evaluate((hp) => {
        const root = document.querySelector('.g-monsters'), node = root.querySelector(hp), was = node.textContent, seen = window.__bite = { came: 0 };
        new MutationObserver((_, eye) => { if (node.textContent === was) return; eye.disconnect(); seen.gems = [...root.querySelectorAll('.mm-gem[data-cell]')].map((n) => [Number(n.dataset.cell), n.classList.contains('is-match') ? 'counts' : n.classList.contains('is-gone') ? 'goes' : 'stays']); }).observe(node, { childList: true, characterData: true, subtree: true });
        new MutationObserver(() => { seen.came = Math.max(seen.came, root.querySelectorAll('.mm-pile .is-coming').length); }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      }, `[data-testid="hp-${seat ? 'mine' : 'theirs'}"]`)));
      /** Both have seen that, and the board is right again. `before`: the board it was. */
      const eaten = async (s, before, low, what) => {
        await settled(g);
        for (const [seat, page] of g.seats.entries()) {
          const { gems, came } = await page.evaluate(() => window.__bite), rows = CELLS - low * W, says = `${what}, ${width}×${height}, ${reducedMotion}, seat ${seat}`;
          assert.deepEqual(gems.filter(([i]) => i < rows).map(([, x]) => x), Array(rows).fill('stays'), `${says}: all others are where they were`);
          assert.deepEqual(gems.filter(([i]) => i >= rows).sort(([a], [b]) => a - b), calm ? [...before].slice(rows).map((char, i) => [rows + i, char.toUpperCase() === 'W' ? 'counts' : 'goes']) : [], `${says}: the rows have gone into the bite`);
          if (alone(s.last.steps)) assert.equal(came, 0, `${says}: nothing of them flies to a heap`);
          assert.equal(await page.locator(`${ROOT} .mm-gem.is-match, ${ROOT} .mm-gem.is-gone`).count(), 0, `${says}: no mark stays behind`);
        }
        await compare(g, s);
      };
      for (const [name, rows] of Object.entries(lower)) {
        const form = name === 'ten' || name === 'frozen' ? LAST_FORM : 1, { low } = effectsOf({ id: 'finlet', evolved: form }, 1).find((e) => e.eat), board = upper + rows;
        let s = await put(g, lucky(battle([['finlet', full('finlet'), form], ['beatkin', full('beatkin')]], foes, { turn: 0, swaps: 2, board, frost: name === 'frozen' ? 0 : null }, {}, { hp: 200, max: 210 }), bite, alone));
        await watching();
        s = await play(g, s, bite);
        await eaten(s, board, low, name);
        const [mon] = s.players[0].team, price = askOf(mon, 1).pay.W;
        assert.equal(mon.charge.W, full('finlet').W - price, `${name}: the monster has paid, and got nothing for its own water`);
        if (name !== 'five') continue; // more of them never lie in one row: three side by side would match
        // Encore eats what is there now, whoever has bitten first.
        const { board: next } = s;
        await watching();
        s = await play(g, s, { type: 'fire', m: 1, k: 1 });
        assert.ok(s.last.steps.some((e) => e.by === 'eaten'), 'Encore bites as well');
        await eaten(s, next, effectsOf({ id: 'finlet', evolved: s.last.steps.find((e) => e.t === 'echo').evolved }, 1).find((e) => e.eat).low, 'Encore');
      }
      // Matches that follow charge as always, and those of four or more wake the arena.
      const chain = lucky(battle([['finlet', full('finlet'), LAST_FORM], ['beatkin', {}]], foes, { turn: 0, swaps: 2, board: upper + lower.ten }, {}, { hp: 200, max: 210 }), bite, (steps) => steps.some((e) => e.by === 'match' && e.groups.some(([, at]) => at.length >= LARGE)));
      let s = await put(g, chain);
      await watching();
      s = await play(g, s, bite);
      await eaten(s, upper + lower.ten, 2, 'a large match after it');
      // The match ends with the bite: there is no step for the rows, but they go all the same, and lie there again once it is over.
      s = await put(g, battle([['finlet', full('finlet'), 1], ['beatkin', {}]], foes, { turn: 0, swaps: 2, board: upper + lower.one }, {}, { hp: LAST_BITE, max: 210 }));
      await watching();
      s = await play(g, s, bite);
      assert.deepEqual([s.phase, s.board, s.last.steps.some((e) => e.t === 'clear')], ['over', upper + lower.one, false]);
      await eaten(s, upper + lower.one, 1, 'the last bite');
    }
  },

  /** Nothing up to a lot of everything, on every screen, in the real page: all of it can be seen, and nothing lies on anything else. */
  async 'small and big piles at every size'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 40 });
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const SIZES = [[1280, 800], ...SCREENS, ...SQUARE.filter(([width]) => width < 760 || width > 900)];
    for (const [name, change] of Object.entries(SCENES)) {
      const s = await put(g, change);
      await compare(g, s);
      for (const [width, height, ...least] of SIZES) {
        for (const page of g.seats) await page.setViewportSize({ width, height });
        for (const [i, page] of g.seats.entries()) {
          assert.deepEqual(await page.evaluate(layout, least), [], `${name} at ${width}×${height}, seat ${i}`);
          await snap(page, `${name}-${width}x${height}-${i === s.turn ? 'my turn' : 'their turn'}`);
        }
      }
      // What the silver means: the whole bar brings it up, and there is no card without a shield.
      const [page] = g.seats, tip = page.locator('.g-monsters .mm-tip');
      await page.setViewportSize({ width: 1280, height: 800 });
      for (const [side, p, who] of [['mine', s.players[0], { mine: true }], ['theirs', s.players[1], { mine: false, name: g.name }]]) {
        await page.locator(`${ROOT} .is-${side} .mm-hp`).hover({ position: { x: 14, y: 12 } });
        await pause(400);
        assert.equal(await tip.isVisible(), p.shield > 0, `${name}, ${side}`);
        if (p.shield) { const { title, lines } = shieldCard(p.shield, who), said = await tip.innerText(); for (const x of [title, ...lines]) assert.ok(said.includes(x), said); }
        await page.mouse.move(640, 790);
        await tip.waitFor({ state: 'hidden' });
      }
    }
  },

  /** What evolving brings stands beside its monster in up to four lines, and what the last form does beside its name. On every phone there is room for the longest of them. */
  /** Every battle offers six of them. All have to fit on the cards one chooses from, at every size. */
  async 'every monster to choose from'(t) {
    const g = await pair(t, { width: 390, height: 797, query: '&seed=2', speed: 40 }), [page] = g.seats, wrong = [];
    for (let i = 0; i < IDS.length; i += 6) {
      const offer = IDS.slice(i, i + 6);
      await put(g, (s) => { s.offer = offer; });
      for (const [width, height, ...least] of [...SCREENS, [360, 592], [375, 619], ...SQUARE]) { // a small phone as well, with the bars of its browser
        await page.setViewportSize({ width, height });
        wrong.push(...(await page.evaluate(layout, least)).map((x) => `${offer.join(', ')} at ${width}×${height}: ${x}`));
      }
      await page.setViewportSize({ width: 360, height: 640 });
      await snap(page, `choose-${i}`);
    }
    assert.deepEqual(wrong, []);
  },

  async 'every monster on a phone'(t) {
    const g = await pair(t, { width: 390, height: 797, touch: true, query: '&seed=2', speed: 40 }), wrong = [];
    await skip(g, bot(3), (x) => x.phase === 'battle');
    for (const form of [0, 1, LAST_FORM]) for (let i = 0; i < IDS.length; i += 4) {
      const four = [0, 1, 2, 3].map((k) => IDS[(i + k) % IDS.length]), [mine, theirs] = [four.slice(0, 2), four.slice(2)].map((team) => team.map((id) => [id, Object.fromEntries(ROSTER[id].gems.map((gem) => [gem, 3])), form]));
      const s = await put(g, battle(mine, theirs, { turn: 0, swaps: 2 }, { berries: 4 }, { berries: 4 }));
      await compare(g, s);
      for (const [width, height] of [[360, 640], [360, 740], [390, 797], [393, 760], [412, 780], [430, 800]]) {
        for (const page of g.seats) await page.setViewportSize({ width, height });
        for (const [seat, page] of g.seats.entries()) wrong.push(...(await page.evaluate(layout)).map((x) => `${four.join(', ')} in form ${form} at ${width}×${height}, seat ${seat}: ${x}`));
      }
      await snap(g.seats[0], `phone-${form}-${i}`);
    }
    assert.deepEqual(wrong, []);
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

  /** GitHub's server refuses a file now and then. A blob stands in for the drawing, and makes way for it when it comes after all. */
  async 'a drawing that is refused at first'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2' }), [host] = g.seats, asked = [], refusal = /console: .*\b503\b/;
    const { default: art } = await import('../../js/games/packmates/art/pets/sporling.3.js'), whole = art.final('x').match(/<[a-z]/g).length;
    const parts = () => host.$eval(`${ROOT} .mm-art[data-monster="sporling"]:not(.is-shadow)`, (n) => n.querySelectorAll('*').length);
    let open;
    const seen = new Promise((ok) => { open = ok; });
    await skip(g, bot(3), (x) => x.phase === 'battle');
    await host.route((url) => url.pathname.endsWith('/pets/sporling.3.js'), async (route) => { if (asked.push(route.request().url()) < 3) return route.fulfill({ status: 503, body: '' }); await seen; return route.continue(); });
    await put(g, battle([['sporling', {}, LAST_FORM], ['narlet', {}]], [['prismite', {}], ['kilnling', {}]], { turn: 0, swaps: 2 }));
    assert.ok(await parts() < whole / 3, 'the blob is there, and the battle has not waited');
    open();
    await host.waitForFunction(([root, n]) => document.querySelector(`${root} .mm-art[data-monster="sporling"]:not(.is-shadow)`).querySelectorAll('*').length === n, [ROOT, whole], { timeout: 15000 });
    assert.equal(asked.length, 3);
    assert.equal(t.problems.filter((p) => refusal.test(p)).length, 2, 'the browser itself complains about every refusal');
    t.problems.splice(0, t.problems.length, ...t.problems.filter((p) => !refusal.test(p)));
  },

  /** The panel with the past turns: complete, newest first, beside the board where there is room, and it stays open. */
  async 'the past turns'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=31&opts={"health":"long"}', speed: 60 }), choose = bot(9), [page] = g.seats;
    await skip(g, choose, (s) => s.phase === 'battle' && s.turns > 1);
    await settled(g);
    await click(page, 'history');
    let s = await skip(g, choose, (x) => x.turns > 6 && x.players.some((p) => p.team.some((m) => m.evolved)));
    const complete = async () => {
      await settled(g);
      const seen = await page.$$eval('.g-monsters .mm-turn-of', (all) => all.map((n) => ({ n: Number(n.dataset.turnN), mine: n.classList.contains('is-mine'), gems: [...n.querySelectorAll('[data-gem]')].map((x) => `${x.dataset.gem}${x.textContent}`).sort().join(' '), acts: n.querySelectorAll('.mm-act').length, arena: n.querySelectorAll('.mm-act.is-arena').length, fed: Number(n.querySelector('header .is-heal')?.textContent ?? 0), hurt: [...n.querySelectorAll('.mm-sum.is-hurt')].map((x) => Number(x.textContent.replace('−', ''))) })));
      assert.deepEqual(seen, s.log.map((x) => ({ n: x.n, mine: x.seat === 0, gems: Object.entries(x.gems).map(([k, n]) => k + n).sort().join(' '), acts: x.acts.length, arena: x.acts.filter((a) => a.kind === 'power').length, fed: x.fed ?? 0, hurt: [...(x.zap ? [x.zap] : []), ...x.acts.filter((a) => a.dmg).map((a) => a.dmg)] })).reverse());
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

  /** What never stops moving keeps a phone busy, and hot. While both only think, one monster stirs now and then, and between that nothing moves at all. */
  async 'while both think, the page rests'(t) {
    const g = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2' }), [host] = g.seats;
    const look = (what, where) => host.evaluate((ms) => new Promise((ok) => {
      const endless = new Set(), sides = new Set(), end = performance.now() + ms;
      let most = 0, still = 0;
      const tick = () => {
        const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest('.g-monsters')), who = new Set(moving.map((a) => a.effect.target.closest('.mm-art')).filter(Boolean));
        for (const a of moving) if (a.effect.getTiming().iterations === Infinity) endless.add(a.animationName);
        for (const n of who) sides.add(n.closest('.mm-side')?.className.match(/is-\w+/)[0] ?? 'card');
        most = Math.max(most, who.size);
        still += !moving.length;
        if (performance.now() < end) requestAnimationFrame(tick); else ok({ endless: [...endless], sides: [...sides], most, rests: still > 20 });
      };
      tick();
    }), 9500).then((seen) => assert.deepEqual(seen, { endless: [], sides: [where], most: 1, rests: true }, what));
    await host.bringToFront();
    await look('while choosing', 'card');
    const mine = [['sporling', { L: 5 }], ['cinderpaw', { F: 6 }, 1]], theirs = [['narlet', { W: 6 }, 1], ['voltray', { E: 5 }]]; // two moves and an evolution are ready, and all of that glows
    for (const [turn, side] of [[0, 'is-mine'], [1, 'is-theirs']]) {
      await put(g, battle(mine, theirs, { turn, swaps: 2, arena: 'springs' }, { berries: 3 }, { berries: 1 }));
      await host.bringToFront();
      await host.waitForTimeout(turn ? 1500 : 9500); // what is ready pulses for a while, and then stays lit
      await look(turn ? 'in their turn' : 'in my turn', side);
    }
    if (shots) await snap(host, 'rests');
  },

  /** The same battle at every size: nothing overlaps, sticks out, is cut off or too small to hit, and the page never scrolls. */
  async 'every screen size'(t) {
    const g = await pair(t, { width: 1440, height: 900, query: '&seed=21&opts={"health":"long","arena":"castle"}', speed: 60 }), choose = bot(8);
    const measure = async (what, sizes = [...SCREENS, ...SQUARE]) => {
      for (const [width, height, ...least] of sizes) {
        for (const page of g.seats) await page.setViewportSize({ width, height });
        for (const [i, page] of g.seats.entries()) {
          const wrong = await page.evaluate(layout, least);
          assert.deepEqual(wrong, [], `${what} at ${width}×${height}, seat ${i}`);
        }
        await snap(g.seats[0], `${what}-${width}x${height}`);
      }
    };
    await skip(g, choose, (s) => s.last.n === 2);
    await settled(g);
    await measure('picking');
    // A battle that has everything: monsters that have evolved once and twice, signs, shields.
    await skip(g, choose, (s) => s.phase === 'battle' && s.turns > 2);
    await put(g, (s) => s.players.forEach((p, i) => { p.team.forEach((mon, m) => { mon.evolved = m === i ? LAST_FORM : 1; }); Object.assign(p, { shield: 9 + i, berries: 3 + i }, i ? { burn: 4, grows: 1, spikes: 3 } : { next: 6, slow: 1, stand: 25 }); }));
    for (const page of g.seats) { await page.setViewportSize({ width: 1440, height: 900 }); assert.deepEqual(await page.evaluate(newsFits, NEWS), []); }
    await measure('battle');
    const past = () => Promise.all(g.seats.map((page) => click(page, 'history')));
    await past();
    await measure('past turns', SQUARE);
    await past();
    // A little more room never costs much of the board, whatever layout it leads to.
    await g.seats[0].setViewportSize({ width: 1200, height: 1000 });
    const gems = await g.seats[0].evaluate(() => {
      const host = document.querySelector('.g-monsters').parentElement, board = document.querySelector('.g-monsters .mm-board'), { width, height } = host.getBoundingClientRect(), all = {};
      for (let h = 480; h <= 900; h += 20) for (let w = 560; w <= 1120; w += 20) { host.style.margin = `0 ${width - w}px ${height - h}px 0`; all[`${w}×${h}`] = board.offsetWidth / 7; }
      host.style.margin = '';
      return all;
    });
    for (const [at, gem] of Object.entries(gems)) {
      const [w, h] = at.split('×').map(Number);
      assert.ok(gem >= 35, `gems of ${gem}px at ${at}`);
      for (const more of [`${w + 20}×${h}`, `${w}×${h + 20}`]) assert.ok(!(gems[more] < .9 * gem), `gems of ${gem}px at ${at}, but of ${gems[more]}px at ${more}`);
    }
    // Beside an open chat the game has less room than the window has: it goes by its own size.
    const beside = (px) => Promise.all(g.seats.map((page) => page.evaluate((px) => { document.querySelector('.g-monsters').parentElement.style.marginRight = px; }, px)));
    await beside('340px');
    for (const [width, height] of [[1440, 900], [1024, 768]]) for (const [i, page] of g.seats.entries()) {
      await page.setViewportSize({ width, height });
      assert.deepEqual(await page.evaluate(layout), [], `beside the chat at ${width}×${height}, seat ${i}`);
    }
    await beside('');
    const s = await skip(g, choose, () => false);
    await settled(g);
    await result(g, s);
    await measure('result');
  },
};

/** Another state for put(): each monster as [id, charge, form]; what is different about the battle, seat 0 and seat 1. Unless a test wants it, nothing is added to a hit. */
function battle(mine, theirs, change = {}, me = {}, foe = {}) {
  return (s) => {
    const [plain] = setup({ seed: 'plain', options: {} }).players; // whatever belongs to a player, as it is before anything has happened
    Object.assign(s, { turns: 9, lastMove: null, board: s.board.toUpperCase(), fresh: 0, less: 0, frost: null, thin: [] }, change);
    s.players = [[mine, me], [theirs, foe]].map(([team, p]) => {
      const lasting = {}; // some moves have a part that is there from the start
      for (const [id] of team) for (const { does } of ROSTER[id].moves) for (const e of does) if (e.from) lasting[kindOf(e)] = (lasting[kindOf(e)] ?? 0) + e.from;
      return { ...plain, ...lasting, ...p, team: team.map(([id, charge, evolved = 0, more = {}]) => ({ id, evolved, used: 0, warm: 0, fired: [0, 0], charge: { ...Object.fromEntries(ROSTER[id].gems.map((g) => [g, 0])), ...charge }, ...more })) };
    });
  };
}
/** The same, with luck that lets the action go as wanted: `test` gets its steps. */
const lucky = (change, action, test) => (s) => { change(s); for (let i = 0; !test(reduce(s, action, { seat: s.turn, now: 0 }).last.steps); i++) { assert.ok(i < 20000, 'no luck at all'); s.rng++; } };
/** The arena goes off once, and nothing matches after it. */
const alone = (steps) => !!steps.at(-1).arena && steps.filter((e) => e.t === 'power').length < 2;
/** Boards without a match, and the one swap that makes a large one: in the middle, at the bottom, and standing at either side. [how many gems, the board, from, to] */
const LARGE_ONES = [[4, 'FWEECBFCECBFWBBFWLECBWLLELFWECBFWFEFWBECBF', 17, 24], [5, 'FWEECBFCECBFWBBFWEECBWFECBFWECBLWBEFLLWLLF', 31, 38], [4, 'LWEECBFLECBFWCBLWEECBLFECBFWECBFWBEFWWECBF', 15, 14], [5, 'LLBCEFLBBFLWFLCFCCFLELEEFBWLBEEWFCLWCBFEBF', 19, 20]];
/** How many spikes a swap gives to the enemy, once that one has the last form of the owl. */
const { ticks: TICKS } = ROSTER.tockling.evolve[LAST_FORM - 1].once.find((e) => e.ticks);
/** Another one, where a swap matches so many berries and nothing else. */
function berryMatch(n) {
  const random = chance(n);
  for (;;) {
    const cells = newBoard(() => Math.floor(random() * GEMS.length));
    for (const [a, b] of matching(cells)) { const [{ gem, cells: at }, ...more] = matches(swapped(cells, a, b)); if (gem === 'B' && at.length === n && !more.length) return { board: encode(cells), a, b }; }
  }
}
/** Ice on some gems of a board, or on all of them. */
const iced = (board, cells = [...board].map((_, i) => i)) => [...board].map((g, i) => (cells.includes(i) ? g.toLowerCase() : g)).join('');
/**
 * From nothing at all to more than anybody ever has; swaps 0, 1, 2 and 8, and places held by anchors; a shield of 0, 2, 15 and 114, with full and with low health; the longest signs that arenas
 * have, once beside the longest name and double gems; monsters that have their last form, so that berries heal; everything that can run at the same time; ice; moves that are used up; moves
 * that cost health, once for their price and once for running into spikes; and the longest prices beside spikes and a bridge.
 */
const SCENES = {
  'small-2-swaps': battle([['cinderpaw', { F: 5 }], ['voltray', { W: 4, E: 1 }]], [['voidling', { C: 3 }], ['snaplet', {}]], { turn: 0, swaps: 2, turns: 3, arena: 'castle', fresh: 1 }, { hp: 132, max: 132, berries: 1 }, { shield: 2 }),
  'some-1-swap': battle([['snipkin', { W: 6, L: 3 }], ['prismite', { F: 3, W: 5, L: 2, E: 4, C: 6 }]], [['tockling', { C: 14 }], ['fusling', { F: 5, E: 8 }]], { turn: 0, swaps: 1, less: 1, turns: 12, arena: 'lava' }, { hp: 27, shield: 15, berries: 6, spikes: 2 }, { hp: 132, max: 132, shield: 15, berries: 4, slow: 1, bridge: 1 }),
  'big-8-swaps': battle([['fusling', { F: 14, E: 21 }, 2], ['voidling', { C: 40 }, 1]], [['kilnling', { F: 17, L: 9 }, 2], ['beatkin', { E: 26, L: 12 }]], { turn: 1, swaps: 8, turns: 21, arena: 'crystals' }, { hp: 135, max: 135, shield: 40, berries: 11, next: 7, rage: 2, stand: 25, burn: 12 }, { hp: 19, shield: 40, berries: 23, double: 1, spikes: 5 }),
  'none-0-swaps': battle([['narlet', { W: 18 }, 1], ['inkpip', { W: 18, C: 9 }, 2]], [['sporling', { L: 12 }], ['coilbit', { E: 33 }, 1]], { turn: 0, swaps: 0, less: 2, turns: 33, arena: 'swamp' }, { hp: 18, shield: 2, berries: 3, burn: 5 }, { hp: 74, held: 2, rage: 3, berries: 40 }),
  'all-forty': battle([['prismite', { F: 40, W: 40, L: 40, E: 40, C: 40 }, 2], ['snaplet', { L: 40, C: 40 }, 1]], [['prismite', { F: 40, W: 40, L: 40, E: 40, C: 40 }, 1], ['beatkin', { E: 40, L: 40 }, 2]], { turn: 0, swaps: 34, turns: 28, arena: 'springs' }, { shield: 50, berries: 40 }, { hp: 3, shield: 1, berries: 40 }),
  'last-forms': battle([['tockling', { C: 9 }, 2], ['kilnling', { F: 4, L: 2 }, 2]], [['prismite', { F: 1, W: 2, L: 3, E: 2, C: 1 }, 2], ['narlet', { W: 7 }, 2]], { turn: 0, swaps: 3, turns: 24, arena: 'aurora' }, { hp: 64, next: 12, rage: 4, burn: 7, spikes: 6 }, { hp: 101, shield: 12, next: 4, slow: 1, rage: 3, firm: 1 }),
  'everything-runs': battle([['kilnling', { F: 6, L: 2 }, 2], ['tockling', { C: 9 }, 2]], [['embercrow', { F: 4, C: 3 }, 2], ['narlet', { W: 7 }, 2]], { turn: 0, swaps: 2, turns: 26, arena: 'castle', frost: 1, board: iced(LARGE_ONES[0][1], [0, 1, 2, 9, 16, 17, 18, 30, 31, 41]) }, { hp: 98, burn: MAX_BURN, grows: 1, hot: 2, held: 2, spikes: 16, next: 112, rage: 15, again: 1, shield: 114 }, { hp: 120, burn: 21, firm: 1, spikes: 4, berries: 3, slow: 2, bridge: 1 }),
  'used-up': battle([['nebkit', { E: 14, C: 9 }, 1, { fired: [USES, 1], used: 9, warm: 1 }], ['sporling', { L: 9 }, 2, { fired: [1, USES] }]], [['fusling', { F: 8, E: 9 }, 1], ['voltray', { E: 9, W: 5 }, 2]], { turn: 0, swaps: 2, turns: 14, arena: 'lava', frost: 0, board: iced(LARGE_ONES[0][1]) }, { hp: 58, berries: 5, matched: 7 }, { hp: 140, zaps: 12, burn: 3, sparks: 1, spikes: 2, bridge: 2 }),
  'costs-health': battle([['fusling', { F: 5, E: 8 }, 1], ['tockling', { C: 14 }, 2]], [['fusling', { F: 14, E: 12 }, 2], ['tockling', { C: 3 }, 1]], { turn: 0, swaps: 2, turns: 19, arena: 'swamp' }, { hp: 61, berries: 4, spikes: 14, ticks: TICKS }, { hp: 33, max: 240, berries: 12, spikes: 28, ticks: TICKS, rage: 2 }),
  'spikes-and-bridge': battle([['inkpip', { W: 12, C: 7 }, 1], ['nebkit', { E: 5, C: 12 }, 2, { used: 9, warm: 1 }]], [['voidling', { C: 24 }, 2], ['fusling', { F: 7, E: 6 }, 2]], { turn: 0, swaps: 1, turns: 22, arena: 'crystals' }, { hp: 104, berries: 5, spikes: 23, bridge: 1 }, { hp: 88, berries: 2, spikes: 23, bridge: 1 }),
};

/** Windows, with 48px of the height for the bar on top. */
const SCREENS = [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [768, 1024], [716, 851], [390, 844], [390, 797], [360, 740], [360, 640], [844, 390], [667, 375], [640, 360]];
/** The game has areas about as wide as high beside an open chat, or low ones: the board has to stay the main thing in them. With how large a gem and a button are at least. */
const SQUARE = [[740, 700, 40, 40], [784, 700, 40, 40], [784, 768, 40, 40], [768, 684, 40, 40], [920, 820, 40, 40], [1000, 896, 40, 40], [700, 840, 40, 40], [640, 800, 40, 40], [560, 700, 40, 40], [640, 600, 40, 40], [560, 528, 35, 40], [830, 528, 40, 40], [1100, 528, 40, 40]];

/** The longest lines that the news can have, as [what the arena is called, words]. The one that asks for the most room is last. */
const NEWS = (() => {
  const long = (list) => list.reduce((a, b) => (b.length > a.length ? b : a)), [one, two] = IDS.map((id) => long(ROSTER[id].names)).sort((a, b) => b.length - a.length);
  return [['', `${one}, ${two}`], ['', `${one}: Last stand`], ['', `${long(IDS.flatMap((id) => ROSTER[id].moves.map((move) => move.name)))} −120`], ...ARENA_IDS.map((id) => [`${ARENAS[id].name}: `, ARENAS[id].power.name])].sort((a, b) => a.join('').length - b.join('').length);
})();

/** Runs in the page. The line with the news takes the room that is left: it moves nothing, and all of it can be read. The last one stays, because after a jump there is none, and in a real battle there nearly always is. */
function newsFits(lines) {
  const host = document.querySelector('.g-monsters').parentElement, news = document.querySelector('.mm-news'), side = document.querySelector('.mm-side'), { width, height } = host.getBoundingClientRect(), wrong = [];
  for (let w = 360; w <= width; w += 40) for (let h = 480; h <= height; h += 60) {
    host.style.margin = `0 ${width - w}px ${height - h}px 0`;
    news.replaceChildren();
    const room = side.offsetWidth;
    for (const [arena, words] of lines) {
      news.replaceChildren(Object.assign(document.createElement('i'), { className: 'mm-dot is-theirs' }), ...(arena ? [Object.assign(document.createElement('b'), { textContent: arena })] : []), words);
      if (side.offsetWidth !== room) wrong.push(`"${arena}${words}" moves the monsters at ${w}×${h}: ${room} to ${side.offsetWidth}`);
      if (news.scrollWidth > news.clientWidth + 1 || news.scrollHeight > news.clientHeight + 2) wrong.push(`"${arena}${words}" is cut at ${w}×${h}: ${news.clientWidth}×${news.clientHeight} of ${news.scrollWidth}×${news.scrollHeight}`);
    }
  }
  host.style.margin = '';
  return wrong;
}

/** Runs in the page. */
async function layout([gem = 36, button = 34] = []) {
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 30)))); // after a new size: the page measures itself in the next picture it draws, and gems go to their new places
  await Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {})));
  const cut = (n) => n.matches('.mm-each') && getComputedStyle(n.parentElement).overflowY === 'hidden' && n.getBoundingClientRect().top >= n.parentElement.getBoundingClientRect().bottom - 1; // the sign beside a name goes where there is no room for it
  const wrong = [], root = document.querySelector('.g-monsters'), R = root.getBoundingClientRect(), all = (s) => [...root.querySelectorAll(s)].filter((n) => n.getClientRects().length && !cut(n)), name = (n) => `${n.className} "${n.textContent.replace(/\s+/g, ' ').trim().slice(0, 24)}"`;
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) wrong.push('the page scrolls');
  for (const n of all('.mm-move__name, .mm-mon__name, .mm-plate[data-side="mine"], .mm-plate[data-side="mine"] .mm-plate__who, .mm-history, .mm-act')) if (n.scrollWidth > n.clientWidth + 1) wrong.push(`${name(n)} is cut off`);
  const needs = (n) => { const edge = [...n.querySelectorAll('.mm-uses, .mm-chains')]; for (const x of edge) x.style.setProperty('display', 'none'); const own = [n.scrollWidth, n.scrollHeight]; for (const x of edge) x.style.removeProperty('display'); return own; }; // the lights stand on the edge of a move on purpose, and the chains on that of the board
  for (const n of all('.mm-card, .mm-card__name, .mm-row, .mm-mon__name, .mm-move, .mm-move__does, .mm-marks, .mm-evolve, .mm-hp, .mm-hp__text, .mm-hp__shield:not(.is-none), .mm-battle .mm-chip, .mm-board, .mm-tray, .mm-coin, .mm-pile, .mm-pile__n, .mm-pile > i, .mm-end, .mm-plate, .mm-news, .mm-night, .mm-place, .mm-power, .mm-power > span, .mm-more, .mm-venue, .mm-venue__text, .mm-venue__line, .mm-each, .mm-slot, .mm-uses > i, .mm-meter, .mm-streak, .mm-sting:not([hidden]), .mm-tag:not([hidden]), .mm-blood, .mm-rank, [data-testid="result"]')) {
    const r = n.getBoundingClientRect();
    if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1) wrong.push(`${name(n)} sticks out`);
    const [wide, high] = needs(n);
    if (n.clientWidth && (wide > n.clientWidth + 5 || (/mm-(move|evolve|card)( |$)/.test(n.className) && high > n.clientHeight + 6)) && !/plate|name|news|pile|place/.test(n.className)) wrong.push(`${name(n)} is cut off`); // the mark of the arena's sign sticks out of it on purpose, and its parts are in the list themselves
  }
  // Of the arena's sign only what one sees counts here: where a finger can touch it, it is higher. A heap counts with all of its gems. It may lie in front of its monster, but of nothing one has to read.
  const around = (n) => [n, ...n.children].map((x) => x.getBoundingClientRect()).reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }));
  const boxes = [...all('.mm-move, .mm-hp, .mm-board, .mm-end, .mm-tray, .mm-evolve, .mm-hud__name, .mm-hud .mm-chip, .mm-gains .mm-chip, .mm-card, .mm-card__owner, .mm-card__name, .mm-plate, .mm-news, .mm-night, .mm-power, .mm-venue, .mm-each, .mm-slot, .mm-uses, .mm-past-button, [data-testid="result"], [data-testid="result"] h2, [data-testid="result"] button').map((n) => [n, n.getBoundingClientRect()]), ...all('.mm-pile:not([data-n="0"])').map((n) => [n, around(n)])];
  const stands = (a, b) => (a.matches('.mm-hp') && b.dataset.gem === 'B' ? 6 : 2); // the berries of a player stand on the health bar
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (a.contains(b) || b.contains(a)) return; const x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (x > 2 && y > stands(a, b)) wrong.push(`${name(a)} lies on ${name(b)} (${Math.round(x)}×${Math.round(y)})`); }));
  // The sign of the frost lies on the moves, but not on their words.
  const lines = (n) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()]; };
  // What stands in the middle of a card can be too high for it at the top as well, and there nothing can be scrolled to.
  for (const n of all('.mm-offer .mm-card')) { const r = n.getBoundingClientRect(), own = [...n.querySelectorAll('.mm-row')].flatMap(lines).filter((q) => q.width), out = Math.max(r.top - Math.min(...own.map((q) => q.top)), Math.max(...own.map((q) => q.bottom)) - r.bottom); if (out > -1) wrong.push(`the words of ${name(n)} reach ${Math.round(out + 1)}px over its edge`); }
  // Nor does a price, a sign or a light on a move lie on its words, or on each other. And all of it stays on the move, at its upper edge as well.
  for (const n of all('.mm-move')) {
    const parts = [...n.querySelectorAll('.mm-uses > i, .mm-marks > *, .mm-sting:not([hidden]), .mm-tag:not([hidden]), .mm-streak > *, .mm-rank > *')].filter((x) => x.getClientRects().length).map((x) => [x.closest('.mm-uses, .mm-marks, .mm-sting, .mm-tag, .mm-streak, .mm-rank').className, x.getBoundingClientRect()]), texts = [...n.querySelectorAll('.mm-move__name, .mm-move__does')].flatMap((x) => (x.getClientRects().length ? lines(x).map((r) => [x.className, r]) : []));
    const meet = (r, q, by) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > by && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > by + 1;
    parts.forEach(([what, r], i) => { for (const [text, q] of texts) if (meet(r, q, 1)) wrong.push(`${what} lies on ${text} of ${name(n)}`); for (const [other, q] of parts.slice(i + 1)) if (other !== what && meet(r, q, 1)) wrong.push(`${what} lies on ${other} of ${name(n)}`); });
    const r = n.getBoundingClientRect(), over = Math.max(...[...texts, ...parts.filter(([what]) => !/mm-uses/.test(what))].map(([, q]) => Math.max(r.top - q.top, q.bottom - r.bottom)));
    if (over > 1.5) wrong.push(`what stands on ${name(n)} reaches ${Math.round(over)}px over its edge`);
  }
  for (const sign of all('.mm-frost .mm-chip')) { const r = sign.getBoundingClientRect(); for (const n of all('.mm-move__name, .mm-move__does')) if (lines(n).some((q) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 4)) wrong.push(`the frost lies on ${name(n)}`); }
  // A name is there as a whole, or not at all.
  for (const n of all('.mm-move__name')) { const { height } = n.getBoundingClientRect(); if (height < parseFloat(getComputedStyle(n).fontSize)) wrong.push(`${name(n)} is squeezed to ${height.toFixed(1)}px`); }
  // What costs health says so exactly once: with the price, or in front of the words where the price has no room for it.
  for (const n of all('.mm-move, .mm-row')) { const every = [...n.querySelectorAll('.mm-blood, .is-blood, .mm-toll')].filter((x) => x.innerHTML), there = every.filter((x) => x.getClientRects().length); if (every.length && (there.length !== 1 || !there[0].querySelector('svg')?.getClientRects().length)) wrong.push(`the price in health stands ${there.length} times on ${name(n)}`); }
  // Where evolving has a box of its own, its words and its price stay in it. On a phone they can be longer. They never reach what stands below or beside them.
  if (R.width >= 560) for (const n of all('.mm-evolve')) { const r = n.getBoundingClientRect(), out = Math.max(...[...lines(n.querySelector('.mm-evolve__words')), ...[...n.querySelectorAll('.mm-marks > *')].map((x) => x.getBoundingClientRect())].filter((q) => q.width).map((q) => Math.max(r.top - q.top, q.bottom - r.bottom))); if (out > 1.5) wrong.push(`what stands on ${name(n)} reaches ${Math.round(out)}px over its edge`); }
  for (const n of all('.mm-evolve__words')) for (const b of all('.mm-move, .mm-board, .mm-hp, .mm-mon__name, .mm-news, .mm-end')) { const r = b.getBoundingClientRect(); if (lines(n).some((q) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1)) wrong.push(`${name(n)} runs over ${name(b)}`); }
  for (const n of all('button')) { const r = n.getBoundingClientRect(); if (Math.min(r.width, r.height) < button) wrong.push(`${name(n)} is only ${Math.round(r.width)}×${Math.round(r.height)}`); }
  // A click reaches what one sees there, and nothing empty that lies over it. Only the past turns may do that. A drawing may not even cover an edge: a click there would evolve the monster in it.
  for (const n of all('.mm-battle button, .mm-offer button, .is-mine .mm-evolve')) {
    const r = n.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y), hit = at(0.5, 0.5);
    if (!n.contains(hit) && !hit?.closest('.mm-history')) wrong.push(`${name(n)} lies under ${hit?.className}`);
    for (const [x, y] of [[0.5, 0.15], [0.5, 0.85], [0.12, 0.5], [0.88, 0.5]]) { const edge = at(x, y); if (!n.contains(edge) && edge?.closest('.mm-art')) wrong.push(`an edge of ${name(n)} lies under a drawing`); }
  }
  for (const n of all('.mm-coin')) { const r = n.getBoundingClientRect(); if (r.width < 22) wrong.push(`a coin of ${r.width}px`); }
  for (const n of all('.mm-move__words, .mm-evolve__words, .mm-row span, .mm-hud__name, .mm-news, .mm-night, .mm-power > span, .mm-venue__line, .mm-each, .mm-pile__n, .mm-hp__text, .mm-hp__shield, .mm-tray__n')) { const size = parseFloat(getComputedStyle(n).fontSize); if (size < 10.5) wrong.push(`${name(n)} is written in ${size}px`); }
  if (root.dataset.phase === 'battle') for (const n of all('.mm-mon[data-form="2"]')) if (n.querySelector('.mm-each').childNodes.length && !all('.mm-each, .mm-evolve__words').some((x) => n.contains(x))) wrong.push(`${n.dataset.monster} does not say what it does every turn`);
  const arena = { battle: '.mm-power', pick: '.mm-venue' }[root.dataset.phase];
  if (arena && !all(arena).length) wrong.push('what the arena does is not in sight');
  const cell = root.querySelector('.mm-gem')?.getBoundingClientRect();
  if (cell?.width && cell.width < gem && root.dataset.phase !== 'over') wrong.push(`gems are only ${cell.width}px`);
  return wrong;
}

// ---------------------------------------------------------------- run

/** What went wrong and where, also when two whole states are compared. */
const story = (err) => { const lines = String(err.stack ?? err).split('\n'), where = (x) => /^\s+at /.test(x); return [...lines.filter((x) => !where(x)).slice(0, 24), ...lines.filter(where).slice(0, 7)].join('\n      '); };
let failed = 0;
const started = Date.now();
const chosen = onlyNamed(Object.entries(parts), filters);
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
      console.log(`FAIL  ${name}\n      ${story(err)}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
      if (shots) for (const [k, c] of t.contexts.entries()) for (const [j, p] of c.pages().entries()) await p.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}-${k}${j}.png` }).catch(() => {});
    }
    for (const c of t.contexts) await c.close();
  }
}));
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : `\nMonster Match works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
