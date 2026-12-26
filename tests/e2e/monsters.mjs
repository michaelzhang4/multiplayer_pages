// Plays Monster Match through the real UI on both seats: node tests/e2e/monsters.mjs [part ...] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { decide } from '../../dev/monsters-balance.mjs';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { allCards, arenaCard, bonuses, evolveCard, growCards, homeCard, isAtHome, lastCard, moveCard, specialOf, startLine } from '../../js/games/monsters/about.js';
import { ARENAS, ARENA_IDS, homeOf, swapsToGrow } from '../../js/games/monsters/arenas.js';
import { PAIRS, decode, encode, matching, swapped, swaps } from '../../js/games/monsters/board.js';
import { everyTurn, phraseFor, wordsFor } from '../../js/games/monsters/effects.js';
import { EVOLVE_COST, HEALTH, START_SWAPS, STATUS, SWAPS, canFire, canGrow, idle, picksMade, reduce, surplus } from '../../js/games/monsters/logic.js';
import { goalOf, raceLine } from '../../js/games/monsters/races.js';
import { IDS, LAST_FORM, ROSTER, effectsOf } from '../../js/games/monsters/roster.js';
import { shieldCard, signsOf } from '../../js/games/monsters/signs.js';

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
  const seen = (s) => ({ board: s.board, swaps: s.swaps, turn: s.turn, turns: s.turns, fresh: s.fresh, overtime: s.overtime, race: s.race, rest: s.rest, players: s.players.map(({ hurt, past, burn, team, ...p }) => ({ ...p, burn: p.burning ? burn : 0, team: team.map(({ used, ...m }) => m) })) });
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
const awake = (seat) => seat.waitForFunction(() => document.querySelector('.g-monsters[data-awake="true"]') && !document.querySelector('.g-monsters .mm-board').getAnimations({ subtree: true }).length, null, { timeout: 20000 });
const settled = (g) => Promise.all(g.seats.map(awake));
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
const bot = (seed) => { let x = seed; const random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; const style = {}; return (s) => decide(s, (id) => (style[id] ??= random() < 0.5 ? 'quick' : 'big'), random); };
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
  s.last = { ...s.last, n: s.last.n + 2, steps: [] };
  await host.evaluate((x) => localStorage.setItem('test:state', JSON.stringify(x)), s);
  await host.reload();
  await ready(host);
  assert.deepEqual(await both(g, s.last.n), s);
  await settled(g);
  return s;
}

/** What is on screen is what the state says. */
async function compare(g, s) {
  await settled(g);
  for (const [me, seat] of g.seats.entries()) {
    const seen = await seat.evaluate(async () => {
      await Promise.all([...document.querySelectorAll('.g-monsters .mm-hp')].flatMap((n) => n.getAnimations({ subtree: true })).map((a) => a.finished.catch(() => {}))); // the bars take a moment
      const root = document.querySelector('.g-monsters'), all = (s, of = root) => [...of.querySelectorAll(s)], q = (id) => root.querySelector(`[data-testid="${id}"]`), box = (n) => n.getBoundingClientRect(), sides = (f) => ['mine', 'theirs'].map(f);
      /** A heap: its number, how many gems are drawn, what is written beside it, and how many of the gems will fade. */
      const heaps = (id) => all('.mm-pile', q(id)).map((n) => [n.dataset.gem, Number(n.dataset.n), all('i:not(.is-coming)', n).length, n.textContent, all('i.is-over', n).length]);
      /** Health and shield as they are drawn, in parts of the whole bar, and how far apart they are. */
      const bar = (side) => {
        const hud = root.querySelector(`.mm-hud.is-${side}`), [track, fill, silver] = ['.mm-hp__track', '.mm-hp__fill', '.mm-hp__shield'].map((x) => box(hud.querySelector(x))), end = side === 'mine' ? fill.right : fill.left, from = side === 'mine' ? silver.left : silver.right;
        return { fill: fill.width / track.width, silver: silver.width / track.width, letters: silver.width / parseFloat(getComputedStyle(hud.querySelector('.mm-hp__shield')).fontSize), apart: side === 'mine' ? from - end : end - from };
      };
      const coins = all('.mm-coin', q('swaps')), isSeen = (n) => { const { display, visibility } = getComputedStyle(n); return display !== 'none' && visibility === 'visible'; };
      return {
        board: all('[data-cell]').sort((a, b) => a.dataset.cell - b.dataset.cell).map((n) => (n.querySelector('.mm-ice') ? n.dataset.gem.toLowerCase() : n.dataset.gem)).join(''), gems: all('.mm-gem').length,
        hp: sides((side) => Number(q(`hp-${side}`).textContent)), shield: sides((side) => q(`shield-${side}`).textContent), bars: sides(bar), forms: all('.mm-side.is-mine .mm-mon, .mm-side.is-theirs .mm-mon').map((n) => `${n.dataset.monster} ${n.dataset.form}`), turn: q('turn').textContent,
        stock: sides((side) => [0, 1].map((m) => heaps(`stock-${side}-${m}`))), berries: sides((side) => heaps(`berries-${side}`)), marks: ['', 'enemy-'].map((side) => [0, 1].map((m) => [0, 1].map((k) => all('.mm-marks > i use', q(`${side}move-${m}-${k}`)).filter((n) => !n.getAttribute('href').endsWith('o')).length))),
        coins: [Number(q('swaps').dataset.n), coins.filter((n) => n.classList.contains('is-left') && getComputedStyle(n.lastElementChild).visibility === 'visible').length, coins.length, q('swaps').textContent, q('swaps').getAttribute('aria-label')],
        arena: [root.dataset.arena, q('prize').offsetWidth > 0, all('b', q('prize')).map((n) => n.textContent), all('.mm-dots i', q('prize')).length, q('arena').getAttribute('aria-label')],
        race: all('.mm-lane, .mm-race__rest', q('race')).filter(isSeen).map((n) => n.textContent), words: ['', 'enemy-'].map((side) => [0, 1].map((m) => [0, 1].map((k) => q(`${side}move-${m}-${k}`).querySelector('.mm-move__words').textContent))),
        plates: ['evolve', 'enemy'].map((side) => [0, 1].map((m) => q(`${side}-${m}`).querySelector('.mm-evolve__words').textContent)),
        gifts: all('.mm-side.is-mine .mm-mon, .mm-side.is-theirs .mm-mon').map((n) => all('.mm-each i', n).length > 0 && getComputedStyle(n.querySelector('.mm-each')).display !== 'none'),
        running: sides((side) => all(`.mm-hud.is-${side} .mm-chip`).map((n) => `${n.className.split('is-')[1]} ${all('.mm-dots i', n).length}`)), frozen: sides((side) => all(`.mm-side.is-${side} .mm-frost:not([hidden]) .mm-dots i`).length), double: all('.mm-gains .mm-chip').length,
      };
    });
    const mine = s.players[me], theirs = s.players[1 - me], every = [mine, theirs], drawn = (n) => Math.min(n, 60), heaps = (counts, over = {}) => Object.entries(counts).map(([g, n]) => [g, n, drawn(n), n ? String(n) : '', over[g] ? drawn(n) - (n - over[g]) : 0]);
    const about = (seat, { id }) => ({ quick: ROSTER[id].moves[0].name, ...bonuses(s, seat) }), whose = [me, 1 - me], partner = me ? 'Ana' : g.name ?? 'Ben';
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
      assert.deepEqual(seen.stock, every.map((p) => p.team.map((mon) => heaps(mon.charge, surplus(s.arena, mon)))), 'everything somebody has can be seen, and what of it will fade');
      assert.deepEqual(seen.berries, every.map((p) => heaps({ B: p.berries })));
      assert.deepEqual(seen.marks, every.map((p) => p.team.map((mon) => ROSTER[mon.id].moves.map(({ cost }) => Object.entries(cost).reduce((n, [g, k]) => n + Math.min(k, mon.charge[g]), 0)))), 'the prices are as full as the stock allows');
      assert.deepEqual(seen.coins, [s.swaps, Math.min(30, s.swaps), Math.max(2, Math.min(30, s.swaps)), s.swaps > 5 ? String(s.swaps) : '', `${s.swaps} ${s.swaps === 1 ? 'swap' : 'swaps'} left`]);
      assert.equal(seen.double, s.players[s.turn].double);
      const { title, lines } = arenaCard(s.arena), { reward, race: { n, prize } } = ARENAS[s.arena], gives = signsOf(prize);
      assert.deepEqual(seen.arena, [s.arena, true, gives.map(([, text]) => text).filter(Boolean), gives.reduce((sum, [, , turns = 0]) => sum + turns, 0), [`${title}.`, ...lines, s.rest ? 'The race is over for this turn.' : `You have ${s.race[me]}, ${partner} has ${s.race[1 - me]}.`].join(' ')]);
      assert.deepEqual(seen.race, s.rest ? ['next turn'] : whose.map((seat) => `${s.race[seat]}/${n}`), 'mine first, on both screens');
      assert.deepEqual(seen.plates, whose.map((seat) => s.players[seat].team.map((mon) => [() => wordsFor(ROSTER[mon.id].evolve, about(seat, mon)), () => everyTurn(ROSTER[mon.id].every), () => wordsFor(reward)][mon.evolved]())), 'what berries bring');
      assert.deepEqual(seen.gifts, whose.flatMap((seat) => s.players[seat].team.map((mon) => mon.evolved === LAST_FORM)), 'what comes every turn stays beside its name');
      const copied = s.lastMove && `Repeats ${ROSTER[s.lastMove.id].moves[s.lastMove.k].name}`;
      assert.deepEqual(seen.words, whose.map((seat) => s.players[seat].team.map((mon) => [0, 1].map((k) => (copied && effectsOf(mon, k).some((e) => e.echo) ? copied : wordsFor(effectsOf(mon, k), about(seat, mon)))))), 'every move says what it would do now');
    }
    const left = { burning: (n) => n, haste: (n) => n, slow: () => 1 }; // a dot for every turn it still lasts
    assert.deepEqual(seen.running, every.map((p) => STATUS.filter((k) => p[k] && k !== 'held' && k !== 'double').map((k) => `${k} ${Math.min(6, left[k]?.(p[k]) ?? 0)}`)), 'those two are shown where they act');
    assert.deepEqual(seen.frozen, [2 * mine.held, 2 * theirs.held], 'on both monsters');
    assert.deepEqual(seen.forms, [...mine.team, ...theirs.team].map((m) => `${m.id} ${m.evolved}`));
    if (s.phase === 'battle') assert.equal(seen.turn, s.turn === me ? 'Your turn' : `${partner}'s turn`);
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

/** How far both are, as the card of the arena shows it: names and numbers, or that the race rests. And what `me` should see there. */
const standing = (page) => card(page).locator('.mm-run').evaluate((n) => (n.children.length ? [...n.children].map((x) => [x.firstChild.textContent, x.lastChild.textContent]) : n.textContent));
const runners = (s, me, name) => (s.rest ? 'The race is over for this turn.' : [me, 1 - me].map((seat) => [seat === me ? 'You' : seat ? name : 'Ana', `${s.race[seat]}/${ARENAS[s.arena].race.n}`]));
/** Runs in the page: what is wrong with the open card of the arena, and with the bar it belongs to. */
function arenaLayout() {
  const root = document.querySelector('.g-monsters'), box = (s) => root.querySelector(s).getBoundingClientRect(), tip = root.querySelector('.mm-tip'), a = tip.getBoundingClientRect(), b = box('.mm-board'), bar = box('.mm-race'), hit = box('.mm-place'), mark = box('.mm-place .mm-more'), wrong = [];
  if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) wrong.push('it lies on the board');
  for (const n of tip.querySelectorAll('p, .mm-lane')) { if (n.scrollWidth > n.clientWidth + 1) wrong.push(`${n.className} is cut off`); if (parseFloat(getComputedStyle(n).fontSize) < 11) wrong.push(`${n.className} is too small`); }
  if (tip.querySelectorAll('.has-sign > i > svg').length !== tip.querySelectorAll('.has-sign').length) wrong.push('a sign is missing');
  for (const n of root.querySelectorAll('.mm-battle .mm-lane, .mm-prize')) if (n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > bar.right) wrong.push(`${n.className} is cut off in the bar`);
  if (Math.min(hit.width, hit.height) < 40) wrong.push(`the bar takes a finger on ${Math.round(hit.width)}×${Math.round(hit.height)} only`);
  if (!mark.width || mark.left < 0 || mark.right > innerWidth) wrong.push('nothing shows that it can be opened');
  return wrong;
}

// ---------------------------------------------------------------- the parts

const parts = {
  /** Every kind of click there is, 150 ms apart, both sides reloading in the middle, and a second match. */
  async 'a whole match with the mouse'(t) {
    const g = await harness(t, { query: '&seed=16&lag=150&opts={"health":"short"}', speed: 40 }), choose = bot(5), count = {};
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
      if (s.phase === 'battle' && reloads < 2 && s.turns > 3 + reloads * 3) {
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
        return { text: n.textContent, size: parseFloat(style.fontSize), own: style.fontFamily === getComputedStyle(document.querySelector('.g-monsters .mm-card__name, .g-monsters .mm-mon__name')).fontFamily, at: [Math.round(b.left + b.width / 2), Math.round(b.top)], light: ['mine', 'theirs'].map(light),
          ready: document.querySelectorAll('.g-monsters button.mm-move.is-ready, .g-monsters .mm-mon__body.is-ready').length, end: getComputedStyle(q('end-turn')).opacity, over: n.dataset.testid === 'turn' ? b.bottom - box(q('board')).top : 0 };
      });
      let s = await both(g);
      const check = async (mine, theirs) => {
        await settled(g);
        await pause(500); // the light takes a moment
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
      await next.evaluate(() => { window.__mp.speed = 1; window.__woke = []; const n = document.querySelector('[data-testid="turn"]'), animate = n.animate; n.animate = function (f, o) { window.__woke.push([this.textContent, o.duration + (o.delay ?? 0), o.iterations ?? 1]); return animate.call(this, f, o); }; });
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
    for (const page of [first, second]) for (const id of ['voidling', s.offer[0]]) for (const [row, about] of [moveCard({ id }, 0, ...mine), moveCard({ id }, 1, ...mine), evolveCard({ id }, ...mine), lastCard({ id }, ...mine)].entries()) {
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
    s = await play(g, s, { type: 'pick', id: 'voidling' });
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
    const [voids] = s.players.flatMap((p, seat) => p.team.flatMap((m, i) => (m.id === 'voidling' ? [[seat, i]] : [])));
    await hover(g.seats[voids[0]], at(`move-${voids[1]}-1`), 'charge the enemy\'s monsters hold', / now\./, 'all of that charge is gone');
    await hover(g.seats[1 - voids[0]], at(`enemy-move-${voids[1]}-1`), 'charge your monsters hold', / now\./, 'all of that charge is gone');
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
    for (const page of phones.seats) await held(phones, page, 'pick-voidling', ...wording(allCards({ id: 'voidling' }, ...mine)));
    s = await skip(phones, bot(7), (x) => x.phase === 'battle');
    await settled(phones);
    for (const [me, page] of phones.seats.entries()) for (const m of [0, 1]) {
      await held(phones, page, `evolve-${m}`, ...wording(growCards(s.players[me].team[m], ...seenBy(s, me, me))));
      await held(phones, page, `enemy-${m}`, ...wording(allCards(s.players[1 - me].team[m], ...seenBy(s, me, 1 - me))));
    }
    for (const [type, can] of [['evolve', (x) => [0, 1].flatMap((m) => (canGrow(x, m) === 'evolve' ? [[m, `evolve-${m}`, growCards]] : []))], ['fire', (x) => [0, 1].flatMap((m) => [0, 1].flatMap((k) => (canFire(x, m, k) ? [[m, `move-${m}-${k}`, (mon, ...rest) => moveCard(mon, k, ...rest)]] : [])))]]) {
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
    // Every form on either side, and one of mine goes through all of them. Each brings something else: [id, both names to come, how much].
    const grows = (key, alone) => { const id = IDS.find((x) => ROSTER[x].evolve.some((e) => key in e) && (!alone || ROSTER[x].evolve.length === 1)); return [id, ...ROSTER[id].names.slice(1), ROSTER[id].evolve.find((e) => key in e)[key]]; };
    const [health, health2, health3, more] = grows('max', true), [twice, twice2, twice3] = grows('repeat'), [silver, silver2, silver3, shield] = grows('shield'), [strong, strong2, strong3, rage] = grows('rage'), also = ROSTER[strong].evolve.find((e) => e.max)?.max;
    let s = await put(g, battle([[health, {}], [twice, {}, 1]], [[silver, {}, 2], [strong, {}, 1]], { turn: 0, swaps: 4, arena: 'springs' }, { hp: 60, berries: 9 }, { hp: 50, berries: 1 }));
    const [host, guest] = g.seats, grown = (of, me, seat, m) => wording(growCards(of.players[seat].team[m], ...seenBy(of, me, seat))), says = (...parts) => RegExp(parts.join('[^]*'));
    assert.match(await hover(host, at('evolve-0'), ...grown(s, 0, 0, 0)), says(`^${health2}`, `Adds ${more} to your health`, health3, 'Now, and at the start of each of your turns:', 'Plus the reward of the arena: '), 'before');
    s = await play(g, s, { type: 'evolve', m: 0 });
    await opened(host, at('evolve-0'), ...grown(s, 0, 0, 0)); // the mouse still rests on it
    await compare(g, s);
    for (const [me, page] of g.seats.entries()) for (const seat of [0, 1]) for (const m of [0, 1]) said.push(await hover(page, at(`${seat === me ? 'evolve' : 'enemy'}-${m}`), ...grown(s, me, seat, m)));
    s = await play(g, s, { type: 'evolve', m: 0 }); // and once more
    await opened(host, at('evolve-0'), ...grown(s, 0, 0, 0));
    await compare(g, s);
    const [last, lastOfTheirs] = [await hover(host, at('evolve-0'), ...grown(s, 0, 0, 0)), await hover(guest, at('enemy-0'), ...grown(s, 1, 0, 0))];
    const [mine0, mine1, foe0, foe1, theirs0, theirs1, own0] = said, reward = ARENAS.springs.reward[0].heal;
    const quick = ROSTER[twice].moves[0].name;
    assert.match(mine0, says(`^${health2}\\s+Evolving added ${more} to your health and to its maximum\\.\\s+${health3}`, 'Now, and at the start of each of your turns:', 'Plus the reward of the arena: '));
    assert.match(mine1, says(`^${twice2}\\s+Since evolving, ${quick} hits twice at once\\.\\s+${twice3}`));
    assert.match(last, says(`^${health2}\\s+Evolving added ${more} to your health and to its maximum\\.\\s+${health3}\\s+At the start of each of your turns:`, 'Hot Springs', `Heals you by ${reward}, up to your maximum\\.$`));
    assert.match(lastOfTheirs, says(`^${health2}`, `${health3}\\s+At the start of each of Ana's turns:`, 'Hot Springs', `Heals Ana by ${reward}`));
    assert.match(foe0, says(`^${silver2}`, `Evolving gave Maximiliana-Bern ${shield} shield\\.`, silver3, `At the start of each of Maximiliana-Bern's turns:`, 'Hot Springs', 'Heals Maximiliana-Bern by'));
    assert.match(foe1, says(`^${strong2}`, ...(also ? [`Evolving added ${also} to Maximiliana-Bern's health and to its maximum\\.`] : []), `Since then every hit of Maximiliana-Bern's monsters deals ${rage} more damage\\.`, strong3));
    assert.match(theirs0, says(`^${health2}\\s+Evolving added ${more} to Ana's health`), 'the partner reads the same about it');
    assert.match(theirs1, says(`${quick} hits twice`)); assert.match(own0, says(`Evolving gave you ${shield} shield`));
    for (const x of said) assert.doesNotMatch(x.split(RegExp(`(?:${[health3, twice3, silver3, strong3].join('|')})\\s`))[0], /From now on|Adds|Gives|this turn/, x);
    await tabTo(host, at('evolve-0'), ...grown(s, 0, 0, 0));
    await tabTo(guest, at('enemy-1'), ...grown(s, 1, 0, 1));
    await snap(host, 'evolved-card');
    // A finger, and on a small screen the overview of one of theirs.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2' });
    await skip(phones, bot(3), (x) => x.phase === 'battle');
    for (const [width, height] of [[390, 844], [360, 640]]) {
      for (const page of phones.seats) await page.setViewportSize({ width, height });
      s = await put(phones, battle([['narlet', { W: 2 }, 2], ['sporling', { L: 5 }, 1]], [['prismite', { F: 1 }, 2], ['kilnling', { F: 3 }, 1]], { turn: 0, swaps: 2, arena: 'aurora' }, { hp: 60, berries: 9 }, { hp: 50, berries: 1 }));
      for (const [me, page] of phones.seats.entries()) for (const m of [0, 1]) {
        await held(phones, page, `evolve-${m}`, ...grown(s, me, me, m));
        const all = wording(allCards(s.players[1 - me].team[m], ...seenBy(s, me, 1 - me)));
        await held(phones, page, `enemy-${m}`, ...all, /^Since evolving|Evolving (gave|turned|added)/m);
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

  /** The second evolution is the greater moment, and a click, a finger or a key ends it early. What it brings every turn is over in less than a second, for both at once. */
  async 'the second evolution'(t) {
    const g = await pair(t, { width: 1280, height: 720, query: '&seed=2' }), [host] = g.seats, form = (n) => [['sporling', { L: 3 }, n], ['narlet', {}, n]];
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    let s;
    /** With luck that lets no gems match when the turn ends: that would take its own time. */
    const quiet = (x) => { while (reduce(x, { type: 'end' }, { seat: 0, now: 0 }).last.steps.some((e) => e.t === 'clear')) x.rng++; };
    const at0 = (mine, theirs = form(0)) => put(g, (x) => { battle(mine, theirs, { turn: 0, swaps: 4, arena: 'castle' }, { hp: 60, berries: 9 }, { hp: 50 })(x); quiet(x); }).then((x) => { s = x; return Promise.all(g.seats.map((page) => page.evaluate(() => { window.__mp.speed = 1; }))); });
    /** How long the screen of the host is busy with it. `meanwhile` happens as soon as the scene is there. */
    const lasts = async (action, meanwhile) => {
      await settled(g);
      const from = Date.now(), done = play(g, s, action);
      if (meanwhile) { await host.waitForSelector(`${ROOT} .mm-bloom.is-last`); await pause(300); await meanwhile(); }
      s = await done;
      await awake(host);
      return Date.now() - from;
    };
    await at0(form(0));
    const first = await lasts({ type: 'evolve', m: 0 });
    let words;
    const second = await lasts({ type: 'evolve', m: 0 }, async () => { words = await host.waitForSelector(`${ROOT} .mm-bloom.is-new .mm-bloom__every`).then((n) => n.innerText()); });
    assert.equal(words, everyTurn(ROSTER.sporling.every), 'it says what comes every turn');
    assert.deepEqual([s.players[0].team[0].evolved, s.last.steps.slice(0, 2).map((e) => e.t)], [LAST_FORM, ['evolve', 'reward']]);
    assert.ok(second > first + 500, `${second} ms after ${first} ms`);
    await compare(g, s);
    for (const [how, stop] of [['mouse', () => host.mouse.click(640, 700)], ['key', () => host.keyboard.press('Escape')]]) {
      await at0(form(1));
      const cut = await lasts({ type: 'evolve', m: 1 }, stop);
      assert.ok(cut < second - 1500, `${how}: ${cut} ms instead of ${second} ms`);
      await compare(g, s);
    }
    const turns = [];
    for (const mine of [form(1), form(LAST_FORM)]) { // the same turn begins without anything and with both of them
      await at0(form(0), mine);
      turns.push(await lasts({ type: 'end' }));
      await compare(g, s);
    }
    assert.deepEqual(s.last.steps.filter((e) => e.t === 'every').map((e) => e.id), ['sporling', 'narlet']);
    assert.ok(turns[1] - turns[0] < 1000, `every turn takes ${turns[1] - turns[0]} ms more`);
    console.log(`     first ${first} ms, second ${second} ms, a turn that begins with both ${turns[1] - turns[0]} ms longer`);
    // With less motion it stands still, and says the same.
    const calm = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2', reducedMotion: 'reduce' }), [phone] = calm.seats;
    calm.name = g.name;
    await skip(calm, bot(3), (x) => x.phase === 'battle');
    s = await put(calm, battle(form(1), form(0), { turn: 0, swaps: 4, arena: 'castle' }, { hp: 60, berries: 9 }, { hp: 50 }));
    await phone.evaluate(() => { window.__mp.speed = 1; });
    const done = play(calm, s, { type: 'evolve', m: 0 }), stage = await phone.waitForSelector(`${ROOT} .mm-bloom.is-last.is-new`);
    assert.deepEqual(await stage.evaluate((n) => [n.querySelector('.mm-bloom__name').textContent, n.querySelector('.mm-bloom__every').textContent, n.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length]), [ROSTER.sporling.names[LAST_FORM], everyTurn(ROSTER.sporling.every), 0]);
    await snap(phone, 'second-evolution-calm');
    await phone.touchscreen.tap(195, 60);
    s = await done;
    await compare(calm, s);
  },

  /** Every battle has one arena. Both see it and its reward from the first pick on, a match of five brings the reward, and so do a second evolution and berries alone. */
  async 'the arena and the ways to its reward'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2&opts={"arena":"castle"}', speed: 6 }), told = (id) => wording(arenaCard(id));
    g.name = 'Maximiliana-Bern';
    let s = await both(g);
    assert.deepEqual([s.phase, s.arena, s.last.n], ['pick', 'castle', 0], 'as chosen in the lobby');
    /** The card there names what evolving takes in this arena: berries, and a swap or none. */
    const priced = async (page, selector, id) => {
      await page.locator(selector).first().hover();
      await opened(page, selector);
      assert.deepEqual(await card(page).locator('.mm-price b').allInnerTexts(), [EVOLVE_COST, swapsToGrow(id)].filter(Boolean).map(String), id);
      await page.mouse.move(640, 790);
      await gone(page);
    };
    const skies = new Set();
    for (const id of ARENA_IDS) {
      s = await put(g, (x) => { x.arena = id; });
      for (const page of g.seats) {
        const line = (await page.locator(at('pick-arena')).innerText()).replace(/\s+/g, ' ').trim(), { name, race, reward } = ARENAS[id];
        assert.equal(line, [name, raceLine(race), `Reward: ${phraseFor(reward)}`, ...specialOf(id).map(([, words]) => words)].join(' '), 'nobody has to look for what it takes here');
        await page.locator(at('pick-arena')).hover();
        await opened(page, at('pick-arena'), ...told(id));
        assert.deepEqual(await card(page).locator('.has-sign > i').evaluateAll((all) => all.map((n) => n.children.length)), arenaCard(id).lines.map(() => 1), 'a sign beside every line');
        await page.mouse.move(640, 790);
        await gone(page);
        assert.deepEqual(await page.$$eval(`${ROOT} .mm-venue__special > span`, (all) => all.map((n) => n.querySelectorAll('i > svg').length)), specialOf(id).map(() => 1));
        // A mark for those whose own colour counts double here, with the picture of its gem.
        const own = s.offer.filter((m) => isAtHome(m, id));
        assert.deepEqual(await page.$$eval(`${ROOT} .mm-card__home:not([hidden])`, (all) => all.map((n) => [n.closest('.mm-card').dataset.testid, n.querySelector('use').getAttribute('href').split('-').pop(), n.getAttribute('aria-label')])), own.map((m) => [`pick-${m}`, homeOf(id), homeCard(id).lines[0].slice(0, -1)]), id);
        if (own.length) await hover(page, `${at(`pick-${own[0]}`)} .mm-card__home`, ...wording(homeCard(id)));
        await priced(page, `${at(`pick-${s.offer[0]}`)} .is-evolve > span:last-child`, id);
        skies.add(await page.locator(`${ROOT} .mm-sky svg`).innerHTML());
      }
    }
    assert.equal(skies.size, ARENA_IDS.length, 'each has a look of its own, the same on both screens');
    /** The keyboard and a finger bring up all about a monster, and that begins with what the arena does for it. */
    const [place, own] = ARENA_IDS.flatMap((id) => s.offer.filter((m) => isAtHome(m, id)).slice(0, 1).map((m) => [id, m]))[0], welcome = wording(homeCard(place), allCards({ id: own }, null, { mine: true, arena: place }));
    s = await put(g, (x) => { x.arena = place; });
    for (const page of g.seats) { await tabTo(page, at(`pick-${own}`), ...welcome); await page.keyboard.press('Escape'); await gone(page); }
    s = await skip(g, bot(3), (x) => x.phase === 'battle');
    const flashes = () => Promise.all(g.seats.map((page) => page.evaluate(() => { window.__calls = []; window.__sky ??= new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.matches('.is-arena')) window.__calls.push(n.firstChild.textContent); }); window.__sky.observe(document.querySelector('.g-monsters .mm-pops'), { childList: true }); })));
    for (const id of ARENA_IDS) {
      const { name, reward } = ARENAS[id], five = 'WFFFFCBFLECWLELECWBECECBLFCWCWLFWBFWLEBLFE';
      s = await put(g, battle([['sporling', { L: 2 }, 2], ['voltray', {}, 1]], [['snipkin', { W: 6, L: 5 }, 2], ['nebkit', { C: 9 }]], { turn: 0, swaps: 2, arena: id, board: five, log: [{ n: 9, seat: 0, gems: {}, acts: [] }] }, { hp: 50, berries: 2 * EVOLVE_COST }, { hp: 110, shield: 3, haste: 2 })); // with one more swap there are two to lose
      await compare(g, s);
      await flashes();
      for (const page of g.seats) await hover(page, at('arena'), ...told(id));
      await priced(g.seats[0], at('evolve-1'), id);
      assert.equal((await g.seats[0].locator(at('evolve-0')).getAttribute('aria-label')).includes('and a swap'), swapsToGrow(id) > 0, id);
      for (const [way, action] of [['match', { type: 'swap', a: 0, b: 7 }], ['redeem', { type: 'evolve', m: 0 }], ['evolve', { type: 'evolve', m: 1 }]]) {
        const from = structuredClone(s), first = s.last.n, none = idle(reward, { s, me: s.players[0], foe: s.players[1] });
        s = await play(g, s, action);
        const steps = s.last.steps, i = steps.findIndex((e) => e.t === 'reward'), times = steps.filter((e) => e.t === 'reward').length;
        if (way === 'evolve' && none) { assert.deepEqual([s.players[0].team[1].evolved, times], [LAST_FORM, 0], 'it evolves even if the reward would do nothing any more'); continue; }
        assert.ok(i > 0 && steps[i - 1].t === (way === 'match' ? 'swaps' : way) && steps[i + 1].arena, `${id}, ${way}: ${steps.map((e) => e.t)}`);
        await compare(g, s);
        for (const page of g.seats) assert.deepEqual(await page.evaluate(() => window.__calls.splice(0)), Array(times).fill(name), 'the arena says its name every time');
        const me = s.players[0], foe = s.players[1], was = from.players;
        if (times === 1 && s.turn === 0) for (const e of reward) { // what it gave, in the numbers of the players
          if (e.heal) assert.equal(me.hp, was[0].hp + e.heal);
          if (e.shield) assert.equal(me.shield, was[0].shield + e.shield);
          if (e.blast) assert.equal(foe.hp + foe.shield, was[1].hp + was[1].shield - e.blast);
          if (e.burn) assert.deepEqual([foe.burn, foe.burning], [e.burn, was[1].burning + e.turns]);
          if (e.slow) assert.equal(foe.slow, was[1].slow + e.slow);
        }
        assert.equal(s.last.n, first + 1);
      }
      assert.ok(s.log.at(s.turn === 0 ? -1 : -2).acts.some((a) => a.kind === 'match') && s.log.at(s.turn === 0 ? -1 : -2).acts.some((a) => a.kind === 'redeem'));
      await click(g.seats[1], 'history');
      const rows = await g.seats[1].$$eval(`${ROOT} .mm-act.is-arena`, (all) => all.map((n) => n.textContent.trim()));
      assert.ok(rows.length >= 2 && rows.some((x) => x.includes(name)), `the past turns have both: ${rows}`);
      await hover(g.seats[1], `${ROOT} .mm-act.is-arena`, name);
      await click(g.seats[1], 'history');
    }
    // Where evolving takes no swap, it goes on with none left: no coin leaves, and the turn waits for it.
    const free = ARENA_IDS.find((id) => !swapsToGrow(id));
    if (free) {
      s = await put(g, battle([['sporling', {}, 2], ['voltray', {}]], [['snipkin', { W: 3 }, 2], ['nebkit', {}]], { turn: 0, swaps: 0, arena: free }, { berries: 2 * EVOLVE_COST }));
      for (const m of [0, 1]) {
        await compare(g, s);
        assert.equal(await g.seats[0].evaluate((m) => document.querySelector(`.g-monsters [data-testid="evolve-${m}"]`).classList.contains('is-ready'), m), true);
        s = await play(g, s, { type: 'evolve', m });
        assert.equal(s.players[0].berries, (1 - m) * EVOLVE_COST);
      }
      await compare(g, s);
    }
    // Where it would do nothing, nobody can pay for it: the plate stays dark, a click only shakes, and the card says why.
    s = await put(g, battle([['sporling', {}, 2], ['voltray', {}]], [['snipkin', {}, 2], ['nebkit', {}]], { turn: 0, swaps: 2, arena: 'springs' }, { berries: 9 }));
    const [page] = g.seats;
    assert.deepEqual(await page.evaluate(() => [0, 1].map((m) => document.querySelector(`.g-monsters [data-testid="evolve-${m}"]`).classList.contains('is-ready'))), [false, true]);
    await refused(page, 'evolve-0');
    await page.mouse.move(640, 790);
    await gone(page);
    await hover(page, at('evolve-0'), 'Right now it would do nothing, so it cannot be used.');
    assert.deepEqual(await both(g), s);
    // On a phone it is a finger held down, on both screens.
    const phones = await pair(t, { width: 390, height: 844, touch: true, query: '&seed=2&opts={"arena":"swamp"}' });
    await settled(phones);
    const heldOn = async (id) => { for (const page of phones.seats) { await held(phones, page, id, ...told('swamp')); await page.touchscreen.tap(195, 420); await gone(page); } }; // this one stays until the next press, which does nothing else
    await heldOn('pick-arena');
    await put(phones, (x) => { x.arena = place; });
    for (const page of phones.seats) await held(phones, page, `pick-${own}`, ...welcome);
    await put(phones, (x) => { x.arena = 'swamp'; });
    await skip(phones, bot(3), (x) => x.phase === 'battle');
    await settled(phones);
    await heldOn('arena');
    // The line below the board has room for what it gave, on the smallest one as well.
    for (const page of phones.seats) await page.setViewportSize({ width: 360, height: 640 });
    for (const id of ['aurora', 'swamp']) {
      s = await put(phones, battle([['sporling', {}, 2], ['voltray', {}]], [['snipkin', { W: 3 }, 2], ['nebkit', {}]], { turn: 0, swaps: 2, arena: id }, { berries: 4 }));
      await play(phones, s, { type: 'evolve', m: 0 });
      await settled(phones);
      for (const page of phones.seats) assert.deepEqual(await page.$eval(at('news'), (n) => [n.textContent, n.scrollHeight <= n.clientHeight + 1]), [`${ARENAS[id].name} ${wordsFor(ARENAS[id].reward)}`, true]);
    }
  },

  /** Every step of the race is to be seen on both screens. Somebody wins it with a click, both see who, and it rests until the other one's turn. A page that loads in the middle of it knows how far it is. */
  async 'the race of the arena'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 4 }), [host, guest] = g.seats, names = ['Ana', g.name = 'Maximiliana-Bern'];
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const arena = ARENA_IDS.find((id) => ARENAS[id].race.by === 'attacks'), { race } = ARENAS[arena], price = ROSTER.finlet.moves[0].cost.W, swims = ['finlet', { W: 4 * price }], ATTACK = { type: 'fire', m: 0, k: 0 }, far = Math.min(2, race.n);
    /** The large words when it is won, and whether the arena did something. They are gone again soon, so somebody has to watch. */
    const watch = () => Promise.all(g.seats.map((page) => page.evaluate(() => {
      window.__won = [];
      window.__eye ??= new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.dataset?.testid === 'won') setTimeout(() => window.__won.push([n.classList.contains('is-mine') ? 'mine' : 'theirs', n.innerText.replace(/\s+/g, ' ').trim(), document.querySelector('.g-monsters .mm-stage').classList.contains('is-waking')])); });
      window.__eye.observe(document.querySelector('.g-monsters .mm-curtain'), { childList: true });
    })));
    const wins = async (seat) => { for (const [me, page] of g.seats.entries()) assert.deepEqual(await page.evaluate(() => window.__won.splice(0)), [[me === seat ? 'mine' : 'theirs', `${me === seat ? 'You win' : `${names[seat]} wins`} the race ${goalOf(race)}: ${phraseFor(race.prize)}`, true]]); };
    const nobody = async () => { for (const page of g.seats) assert.deepEqual(await page.evaluate(() => window.__won), []); };

    let s = await put(g, battle([swims, ['voltray', {}]], [swims, ['nebkit', {}]], { turn: 0, swaps: 2, arena, race: [race.n - far, race.n - 1], rest: 0, log: [{ n: 9, seat: 0, gems: {}, acts: [] }] }, { hp: 90 }, { hp: 110 }));
    await compare(g, s);
    await watch();
    for (let left = far - 1; left > 0; left--) {
      s = await play(g, s, ATTACK);
      assert.deepEqual(s.race, [race.n - left, race.n - 1]);
      await compare(g, s);
    }
    await nobody();
    for (const page of [guest, host]) { await page.reload(); await ready(page); await compare(g, s); }
    await watch();
    s = await play(g, s, ATTACK);
    assert.deepEqual([s.race, s.rest, s.last.steps.find((e) => e.t === 'won')?.seat], [[0, 0], 1, 0]);
    await compare(g, s);
    await wins(0);
    // It rests: another attack is worth nothing for it, and a page that loads now says so too.
    s = await play(g, s, ATTACK);
    assert.deepEqual([s.race, s.rest], [[0, 0], 1]);
    await compare(g, s);
    await nobody();
    await guest.reload(); await ready(guest); await compare(g, s);
    s = await play(g, s, { type: 'end' });
    assert.deepEqual([s.turn, s.rest], [1, 0]);
    await compare(g, s);
    // The other one's turn, and now it is theirs.
    s = await play(g, s, ATTACK);
    if (race.n > 1) assert.deepEqual(s.race, [0, 1]);
    s = await put(g, (x) => { x.race = [race.n - 1, race.n - 1]; x.rest = 0; });
    await watch();
    s = await play(g, s, ATTACK);
    await compare(g, s);
    await wins(1);
    for (const [me, page] of g.seats.entries()) {
      await click(page, 'history');
      const rows = await page.$$eval(`${ROOT} .mm-act.is-won`, (all) => all.map((n) => n.innerText.replace(/\s+/g, ' ').trim()));
      assert.equal(rows.length, 2, `seat ${me}: ${rows}`);
      for (const row of rows) assert.ok(row.startsWith(goalOf(race)), row);
      await hover(page, `${ROOT} .mm-act.is-won`, ...wording(arenaCard(arena)));
      await click(page, 'history');
    }
  },

  /** On a phone a tap opens it. The next one closes it, wherever it is, and does nothing else. The card leaves the board free and goes along with the battle. */
  async 'the card of the arena under a finger'(t) {
    const g = await pair(t, { width: 360, height: 640, touch: true, query: '&seed=2', speed: 8, reducedMotion: 'reduce' }), [host, guest] = g.seats;
    const touch = async (page, where) => { await page.bringToFront(); await still(page, where); const b = await page.locator(where).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    g.name = 'Maximiliana-Bern';
    // While choosing it says what the arena is about, and nobody is chosen by the tap that closes it.
    let s = await both(g);
    await settled(g);
    await touch(host, at('pick-arena'));
    await opened(host, at('pick-arena'), ...wording(arenaCard(s.arena)));
    assert.equal(await card(host).locator('.mm-lane').count(), 0, 'nobody has begun yet');
    await touch(host, at(`pick-${s.offer[3]}`));
    await gone(host);
    assert.deepEqual(await both(g), s);
    await skip(g, bot(3), (x) => x.phase === 'battle');
    for (const id of ARENA_IDS) {
      const { race } = ARENAS[id];
      s = await put(g, battle([['finlet', { W: 9 }, 2], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 0, swaps: 2, arena: id, race: [race.n - 1, 0], rest: 0 }, { hp: 60, berries: 9 }, { hp: 80 }));
      await compare(g, s);
      for (const [width, height] of [[360, 640], [390, 844], [640, 360], [844, 390]]) for (const [me, page] of g.seats.entries()) {
        await page.setViewportSize({ width, height });
        await touch(page, at('arena'));
        await opened(page, at('arena'), ...wording(arenaCard(id)));
        assert.deepEqual([await standing(page), await page.evaluate(arenaLayout)], [runners(s, me, g.name), []], `${id} at ${width}×${height}, seat ${me}`);
        if (!me && width === 360) await snap(page, `card-${id}`);
        await touch(page, at('arena')); // the bar itself closes it, too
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
    // It stays open while the other one plays, and says how far both are.
    const arena = ARENA_IDS.find((id) => ARENAS[id].race.by === 'attacks'), { race } = ARENAS[arena];
    s = await put(g, battle([['finlet', { W: 40 }], ['voltray', {}]], [['snipkin', {}], ['nebkit', {}]], { turn: 0, swaps: 2, arena, race: [Math.max(0, race.n - 2), 0], rest: 0 }, {}, { hp: 118 }));
    await touch(guest, at('arena'));
    for (let i = s.race[0]; i < race.n; i++) {
      s = await play(g, s, { type: 'fire', m: 0, k: 0 });
      await settled(g);
      await opened(guest, at('arena'), ...wording(arenaCard(arena)));
      assert.deepEqual(await standing(guest), runners(s, 1, g.name));
    }
    assert.equal(s.rest, 1);
    s = await play(g, s, { type: 'end' });
    await settled(g);
    assert.deepEqual([await standing(guest), s.rest], [runners(s, 1, g.name), 0]);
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
      s = await put(g, battle([['finlet', { W: 9 }, 2], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 1, swaps: 2, arena: id, race: [0, ARENAS[id].race.n - 1], rest: 0 }, { hp: 60, berries: 9 }, { hp: 80 }));
      for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [740, 700]]) {
        await page.setViewportSize({ width, height });
        await still(page, at('arena'));
        await page.locator(at('arena')).hover();
        await opened(page, at('arena'), ...wording(arenaCard(id)));
        assert.deepEqual([await standing(page), await page.evaluate(arenaLayout)], [runners(s, 0, g.name), []], `${id} at ${width}×${height}`);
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
    // In a small square, as beside an open chat, it cannot leave the board free. There it goes as soon as somebody does something.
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
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2' }), [page] = g.seats, arena = ARENA_IDS.find((id) => !swapsToGrow(id));
    await skip(g, bot(3), (x) => x.phase === 'battle');
    await page.bringToFront();
    const table = battle([['finlet', { W: 9 }], ['voltray', {}]], [['snipkin', { W: 9, L: 9 }], ['nebkit', {}]], { turn: 1, swaps: 2, arena, rest: 0 }, {}, { berries: EVOLVE_COST });
    const slowly = async (part, action) => {
      const what = page.locator(`${ROOT} ${part}`).first(), { x, y, width, height } = await what.boundingBox(), old = await what.elementHandle();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await play(g, await both(g), action);
      await page.waitForFunction((n) => !n.isConnected, old, { timeout: 5000 }); // drawn anew meanwhile
      await page.mouse.up();
    };
    await put(g, table);
    await slowly('.mm-place .mm-lane > b', { type: 'end' });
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

  /** The first attack of a turn says how much more it does, and what a monster cannot keep is marked before it fades. Nothing fades where charge stays. */
  async 'first strike, and charge that fades'(t) {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=2', speed: 6 }), [host, guest] = g.seats;
    g.name = 'Maximiliana-Bern';
    await skip(g, bot(3), (x) => x.phase === 'battle');
    const { finlet: { full: { W: most }, moves: [{ cost: { W: price }, does: [{ hit }] }] }, voltray } = ROSTER, [stays, fades] = [true, false].map((k) => ARENA_IDS.find((id) => !!ARENAS[id].keeps === k)), first = bonuses({ fresh: 1, turn: 0, turns: 1, players: [{ next: 0, rage: 0 }] }, 0).first;
    const over = (page, side, m) => page.locator(`${at(`stock-${side}-${m}`)} i.is-over`).count(), says = (page, id) => page.locator(`${at(id)} .mm-move__words`).innerText();
    const start = (arena) => put(g, battle([['finlet', { W: most + price + 5 }], ['voltray', { W: voltray.full.W + 1, E: voltray.full.E + 2 }]], [['voidling', { C: 4 }], ['snaplet', { L: 4 }]], { turn: 0, swaps: 2, arena, fresh: 1 }, {}, { hp: 110 }));

    let s = await start(fades);
    await compare(g, s);
    for (const [page, own, side] of [[host, '', 'mine'], [guest, 'enemy-', 'theirs']]) {
      assert.deepEqual([await over(page, side, 0), await over(page, side, 1), await says(page, `${own}move-0-0`)], [price + 5, 3, `${hit + first} damage`]);
      await hover(page, at(own ? 'enemy-0' : 'evolve-0'), `${price + 5} water will fade when the turn ends.`);
      await hover(page, at(own ? 'enemy-1' : 'evolve-1'), '1 water and 2 electric will fade when the turn ends.');
      await hover(page, at(`${own}move-0-0`), `That includes +${first} for the first attack of a turn.`);
    }
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    assert.equal(s.players[1].hp, 110 - hit - first);
    await compare(g, s);
    assert.deepEqual([await over(host, 'mine', 0), await says(host, 'move-0-0'), await says(guest, 'enemy-move-0-0')], [5, `${hit} damage`, `${hit} damage`], 'the second one does what it says');
    await gone(host);
    s = await play(g, s, { type: 'end' });
    assert.deepEqual(s.players[0].team.map((m) => m.charge), [{ W: most }, voltray.full]);
    assert.equal(s.last.steps[0].t, 'fade', 'it goes before anything else happens');
    await compare(g, s);
    for (const [page, side] of [[host, 'mine'], [guest, 'theirs']]) for (const m of [0, 1]) assert.equal(await over(page, side, m), 0);

    s = await start(stays);
    await compare(g, s);
    assert.equal(await over(host, 'mine', 0), 0);
    s = await play(g, s, { type: 'end' });
    assert.equal(s.players[0].team[0].charge.W, most + price + 5);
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
    const { cost: { W: price }, does: [{ hit }] } = ROSTER.finlet.moves[0], ours = [['finlet', { W: 2 * price + 1 }], ['voltray', { E: ROSTER.voltray.moves[0].cost.E - 1 }]], theirs = [['voidling', { C: 4 }], ['snaplet', { L: 4 }]];

    // The same move twice. A shield takes all of the first hit but 3.
    let s = await put(g, battle(ours, theirs, { turn: 0, swaps: 1 }, {}, { hp: 90, shield: hit - 3 }));
    await compare(g, s);
    await follow({ pile: (mine) => [`${at(`stock-${mine}-0`)} .mm-pile`, 'data-n'], silver: (_, foe) => [at(`shield-${foe}`)], health: (_, foe) => [at(`hp-${foe}`)] });
    for (const left of [price + 1, 1]) { s = await play(g, s, { type: 'fire', m: 0, k: 0 }); assert.equal(s.players[0].team[0].charge.W, left); }
    assert.deepEqual(await came('pile'), twice([`pile ${price + 1}`, 'pile 1']));
    assert.deepEqual(await came('silver', 'health'), twice(['silver 0', 'health 87', `health ${87 - hit}`]), 'first the silver, then the health');
    await compare(g, s);

    // Every hit of a move has a number of its own, beside the others, and each has the whole bonus in it.
    const { hit: each, times } = ROSTER.voltray.moves[0].does[0];
    s = await put(g, battle([['voltray', { E: 4 }], ours[0]], theirs, { turn: 0, swaps: 1 }, { next: 6 }, { hp: 90 }));
    for (const page of g.seats) await page.evaluate(() => { window.__hits = []; new MutationObserver((list) => { for (const { addedNodes } of list) for (const n of addedNodes) if (n.matches('.is-hurt')) window.__hits.push([n.textContent, n.style.left, n.style.top]); }).observe(document.querySelector('.g-monsters .mm-pops'), { childList: true }); });
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    await compare(g, s);
    for (const page of g.seats) {
      const hits = await page.evaluate(() => window.__hits);
      assert.deepEqual(hits.map(([n]) => n), Array(times).fill(`−${each + 6}`));
      assert.equal(new Set(hits.map(([, ...at]) => at.join())).size, times, 'none lies on another');
    }

    // A match of four: its coin is gone and another one comes. The gems land in the pile one by one.
    s = await put(g, battle(ours, theirs, { turn: 0, swaps: 1, board: 'WWFWLCLFLWCEBBCEBLFFELBEFCELFCLBELCEFCLBCF' }, { berries: 3 }));
    await follow({ coins: () => [at('swaps'), 'data-n'], pile: (mine) => [`${at(`stock-${mine}-0`)} .mm-pile`, 'data-n'] });
    s = await play(g, s, { type: 'swap', a: 2, b: 9 });
    assert.deepEqual((await came('coins')).map((x) => x.slice(0, 2)), twice(['coins 0', 'coins 1']));
    for (const pile of await came('pile')) assert.deepEqual(pile.slice(0, 4), [2, 3, 4, 5].map((n) => `pile ${2 * price + n}`), 'nothing of it is lost');
    await compare(g, s);

    // No swap left, but the turn goes on: the board sleeps and lets go of nothing, a dark move only shakes, and all that without a sound.
    s = await put(g, battle(ours, theirs, { turn: 0, swaps: 0 }, { berries: 4 }));
    const [me] = g.seats, looks = () => me.evaluate(() => { const q = (x) => document.querySelector(`.g-monsters ${x}`); return { board: /brightness\(0\.6/.test(getComputedStyle(q('.mm-gems')).filter), end: q('.mm-end').classList.contains('is-next') && getComputedStyle(q('.mm-end')).opacity === '1', turn: q('.mm-plate[data-testid="turn"]').textContent }; });
    await pause(400);
    assert.deepEqual(await looks(), { board: true, end: true, turn: 'Your turn' });
    const quiet = await heard(me);
    await gestures.drag(me, me, ...matching(decode(s.board))[0]);
    await refused(me, 'move-1-0'); await refused(me, 'evolve-0');
    await pause(250);
    assert.deepEqual([await both(g), await heard(me)], [s, quiet]);
    s = await play(g, s, { type: 'fire', m: 0, k: 0 });
    assert.deepEqual([s.turn, s.swaps, s.players[0].team[0].charge.W], [0, 0, price + 1], 'a move still works');
    s = await play(g, s, { type: 'end' });
    await compare(g, s);

    // Charge from the arena lands on any pile, on both of mine, and what it costs is counted.
    const { charge } = ARENAS.crystals.reward[0];
    s = await put(g, battle([['finlet', { W: 23 }, 2], ours[1]], theirs, { turn: 0, swaps: 2, arena: 'crystals' }, { berries: 9 }));
    const had = Object.values(s.players[0].team[1].charge).reduce((n, x) => n + x);
    s = await play(g, s, { type: 'evolve', m: 0 });
    assert.deepEqual([s.players[0].team[0].charge.W, Object.values(s.players[0].team[1].charge).reduce((n, x) => n + x), s.players[0].berries, s.swaps], [23 + charge, had + charge, 9 - EVOLVE_COST, 1]);
    await compare(g, s);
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
      const seen = await page.$$eval('.g-monsters .mm-turn-of', (all) => all.map((n) => ({ n: Number(n.dataset.turnN), mine: n.classList.contains('is-mine'), gems: [...n.querySelectorAll('[data-gem]')].map((x) => `${x.dataset.gem}${x.textContent}`).sort().join(' '), acts: n.querySelectorAll('.mm-act').length, hurt: [...n.querySelectorAll('.mm-sum.is-hurt')].map((x) => Number(x.textContent.replace('−', ''))) })));
      assert.deepEqual(seen, s.log.map((x) => ({ n: x.n, mine: x.seat === 0, gems: Object.entries(x.gems).map(([k, n]) => k + n).sort().join(' '), acts: x.acts.length, hurt: x.acts.filter((a) => a.dmg).map((a) => a.dmg) })).reverse());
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
    await put(g, (s) => s.players.forEach((p, i) => { p.team.forEach((mon, m) => { mon.evolved = m === i ? LAST_FORM : 1; }); Object.assign(p, { shield: 9 + i, berries: 3 + i }, i ? { burning: 2, burn: 4 } : { next: 6, haste: 1 }); }));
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

/**
 * Another state for put(): each monster as [id, charge, form]; what is different about the battle, seat 0 and seat 1. Unless a test wants
 * it, nothing is added to a hit and the race rests, so that no prize gets into its numbers.
 */
function battle(mine, theirs, change = {}, me = {}, foe = {}) {
  return (s) => {
    const max = HEALTH.normal, PLAIN = { hp: max, max, shield: 0, berries: 0, next: 0, rage: 0, burning: 0, burn: 0, slow: 0, haste: 0, held: 0, again: 0, double: 0, hurt: 0, past: [max] };
    Object.assign(s, { turns: 9, iceFor: null, lastMove: null, board: s.board.toUpperCase(), fresh: 0, overtime: 0, race: [0, 0], rest: 1 }, change);
    s.players = [[mine, me], [theirs, foe]].map(([team, p]) => ({ ...PLAIN, ...p, team: team.map(([id, charge, evolved = 0]) => ({ id, evolved, used: 0, charge: { ...Object.fromEntries(ROSTER[id].gems.map((g) => [g, 0])), ...charge } })) }));
  };
}
const under = (id, less = 1) => Math.max(0, ARENAS[id].race.n - less);
/** From nothing at all to more than anybody ever has; swaps 0, 1, 2 and 8; a shield of 0, 2, 15 and 40, with full and with low health; the longest signs that arenas have, once beside the longest name and double gems; the race just before its end, and at rest. */
const SCENES = {
  'small-2-swaps': battle([['cinderpaw', { F: 5 }], ['voltray', { W: 4, E: 1 }]], [['voidling', { C: 3 }], ['snaplet', {}]], { turn: 0, swaps: 2, turns: 3, arena: 'castle', fresh: 1, race: [under('castle'), under('castle', 9)], rest: 0 }, { hp: 132, max: 132, berries: 1 }, { shield: 2 }),
  'some-1-swap': battle([['snipkin', { W: 6, L: 3 }], ['prismite', { F: 3, W: 5, L: 2, E: 4, C: 6 }]], [['tockling', { C: 14 }], ['fusling', { F: 5, E: 8 }]], { turn: 0, swaps: 1, turns: 12, arena: 'lava', race: [1, under('lava')], rest: 0 }, { hp: 27, shield: 15, berries: 6 }, { hp: 132, max: 132, shield: 15, berries: 4, slow: 1 }),
  'big-8-swaps': battle([['fusling', { F: 14, E: 21 }, 2], ['voidling', { C: 40 }, 1]], [['kilnling', { F: 17, L: 9 }, 2], ['beatkin', { E: 26, L: 12 }]], { turn: 1, swaps: 8, turns: 21, arena: 'castle' }, { hp: 135, max: 135, shield: 40, berries: 11, next: 7, haste: 2 }, { hp: 19, shield: 40, berries: 23, double: 1 }),
  'none-0-swaps': battle([['narlet', { W: 18 }, 1], ['inkpip', { W: 18, C: 9 }, 2]], [['sporling', { L: 12 }], ['coilbit', { E: 33 }, 1]], { turn: 0, swaps: 0, turns: 33, arena: 'swamp', race: [under('swamp'), 0], rest: 0 }, { hp: 18, shield: 2, berries: 3, burning: 2, burn: 5 }, { hp: 74, held: 2, rage: 3, berries: 40 }),
  'all-forty': battle([['prismite', { F: 40, W: 40, L: 40, E: 40, C: 40 }, 2], ['snaplet', { L: 40, C: 40 }, 1]], [['prismite', { F: 40, W: 40, L: 40, E: 40, C: 40 }, 1], ['beatkin', { E: 40, L: 40 }, 2]], { turn: 0, swaps: 34, turns: 28, arena: 'springs', race: [under('springs'), under('springs')], rest: 0 }, { shield: 50, berries: 40 }, { hp: 3, shield: 1, berries: 40 }),
};

/** Windows, with 48px of the height for the bar on top. */
const SCREENS = [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [716, 851], [390, 844], [360, 640], [844, 390], [667, 375]];
/** The game has areas about as wide as high beside an open chat, or low ones: the board has to stay the main thing in them. With how large a gem and a button are at least. */
const SQUARE = [[740, 700, 40, 40], [784, 700, 40, 40], [784, 768, 40, 40], [768, 684, 40, 40], [920, 820, 40, 40], [1000, 896, 40, 40], [700, 840, 40, 40], [640, 800, 40, 40], [560, 700, 40, 40], [640, 600, 40, 40], [560, 528, 35, 40], [830, 528, 40, 40], [1100, 528, 40, 40]];

/** Runs in the page. */
async function layout([gem = 36, button = 34] = []) {
  await new Promise((ok) => setTimeout(ok, 60)); // after a new size: the measuring, and gems on their way to their new places
  await Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {})));
  const wrong = [], root = document.querySelector('.g-monsters'), R = root.getBoundingClientRect(), all = (s) => [...root.querySelectorAll(s)].filter((n) => n.getClientRects().length), name = (n) => `${n.className} "${n.textContent.slice(0, 24)}"`;
  if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) wrong.push('the page scrolls');
  for (const n of all('.mm-move__name, .mm-mon__name, .mm-plate[data-side="mine"], .mm-plate[data-side="mine"] .mm-plate__who, .mm-history, .mm-act')) if (n.scrollWidth > n.clientWidth + 1) wrong.push(`${name(n)} is cut off`);
  for (const n of all('.mm-card, .mm-card__name, .mm-row, .mm-mon__name, .mm-move, .mm-move__words, .mm-marks, .mm-evolve, .mm-hp, .mm-hp__text, .mm-hp__shield:not(.is-none), .mm-battle .mm-chip, .mm-board, .mm-tray, .mm-coin, .mm-pile, .mm-pile__n, .mm-pile > i, .mm-end, .mm-plate, .mm-news, .mm-night, .mm-place, .mm-race, .mm-lane, .mm-race__rest, .mm-prize, .mm-more, .mm-venue, .mm-venue__race, .mm-venue__gift, .mm-venue__special, .mm-venue__special > span, .mm-card__home, .mm-slot, [data-testid="result"]')) {
    const r = n.getBoundingClientRect();
    if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1) wrong.push(`${name(n)} sticks out`);
    if (n.clientWidth && (n.scrollWidth > n.clientWidth + 5 || (/mm-(move|evolve|card)( |$)/.test(n.className) && n.scrollHeight > n.clientHeight + 6)) && !/plate|name|news|pile|place/.test(n.className)) wrong.push(`${name(n)} is cut off`); // the mark of the arena's bar sticks out of it on purpose, and its parts are in the list themselves
  }
  // Of the arena's bar only what one sees counts here: where a finger can touch it, it is higher. A heap counts with all of its gems. It may lie in front of its monster, but of nothing one has to read.
  const around = (n) => [n, ...n.children].map((x) => x.getBoundingClientRect()).reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }));
  const boxes = [...all('.mm-move, .mm-hp, .mm-board, .mm-end, .mm-tray, .mm-evolve, .mm-hud__name, .mm-hud .mm-chip, .mm-gains .mm-chip, .mm-card, .mm-card__home, .mm-card__owner, .mm-card__name, .mm-plate, .mm-news, .mm-night, .mm-race, .mm-venue, .mm-slot, .mm-past-button, [data-testid="result"], [data-testid="result"] h2, [data-testid="result"] button').map((n) => [n, n.getBoundingClientRect()]), ...all('.mm-pile:not([data-n="0"])').map((n) => [n, around(n)])];
  const stands = (a, b) => (a.matches('.mm-hp') && b.dataset.gem === 'B' ? 6 : 2); // the berries of a player stand on the health bar
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (a.contains(b) || b.contains(a)) return; const x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (x > 2 && y > stands(a, b)) wrong.push(`${name(a)} lies on ${name(b)} (${Math.round(x)}×${Math.round(y)})`); }));
  // The sign of the frost lies on the moves, but not on their words.
  const lines = (n) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()]; };
  for (const sign of all('.mm-frost .mm-chip')) { const r = sign.getBoundingClientRect(); for (const n of all('.mm-move__name, .mm-move__words')) if (lines(n).some((q) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 4)) wrong.push(`the frost lies on ${name(n)}`); }
  for (const n of all('button')) { const r = n.getBoundingClientRect(); if (Math.min(r.width, r.height) < button) wrong.push(`${name(n)} is only ${Math.round(r.width)}×${Math.round(r.height)}`); }
  // A click reaches what one sees there, and nothing empty that lies over it. Only the past turns may do that. A drawing may not even cover an edge: a click there would evolve the monster in it.
  for (const n of all('.mm-battle button, .mm-offer button, .is-mine .mm-evolve')) {
    const r = n.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y), hit = at(0.5, 0.5);
    if (!n.contains(hit) && !hit?.closest('.mm-history')) wrong.push(`${name(n)} lies under ${hit?.className}`);
    for (const [x, y] of [[0.5, 0.15], [0.5, 0.85], [0.12, 0.5], [0.88, 0.5]]) { const edge = at(x, y); if (!n.contains(edge) && edge?.closest('.mm-art')) wrong.push(`an edge of ${name(n)} lies under a drawing`); }
  }
  for (const n of all('.mm-coin')) { const r = n.getBoundingClientRect(); if (r.width < 22) wrong.push(`a coin of ${r.width}px`); }
  for (const n of all('.mm-move__words, .mm-evolve__words, .mm-row span, .mm-hud__name, .mm-news, .mm-night, .mm-lane, .mm-race__rest, .mm-prize, .mm-venue__race, .mm-venue__gift, .mm-venue__special > span, .mm-card__home, .mm-pile__n, .mm-hp__text, .mm-hp__shield, .mm-tray__n')) { const size = parseFloat(getComputedStyle(n).fontSize); if (size < 10.5) wrong.push(`${name(n)} is written in ${size}px`); }
  const race = { battle: '.mm-race', pick: '.mm-venue__race' }[root.dataset.phase];
  if (race && !all(race).length) wrong.push('the race is not in sight');
  const cell = root.querySelector('.mm-gem')?.getBoundingClientRect();
  if (cell?.width && cell.width < gem && root.dataset.phase !== 'over') wrong.push(`gems are only ${cell.width}px`);
  return wrong;
}

// ---------------------------------------------------------------- run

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
      console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 24).join('\n      ')}${t.problems.length ? `\n      ${t.problems.slice(0, 4).join('\n      ')}` : ''}`);
      if (shots) for (const [k, c] of t.contexts.entries()) for (const [j, p] of c.pages().entries()) await p.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}-${k}${j}.png` }).catch(() => {});
    }
    for (const c of t.contexts) await c.close();
  }
}));
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : `\nMonster Match works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
