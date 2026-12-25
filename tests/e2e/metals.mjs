// Plays Metal Market through the real UI on both seats: node tests/e2e/metals.mjs [movement] [match] [sizes] [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { BONUSES, JELLY, METALS, PRECIOUS } from '../../js/games/metals/logic.js';
import { KINDS, botMove } from '../unit/metals-bot.mjs';

const PORT = Number(process.env.METALS_PORT ?? 5113);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [], started = Date.now(), wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const part = async (name, run) => { if (!wanted.length || wanted.includes(name)) await run(); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => console.log(`ok  ${text}  (${Math.round((Date.now() - started) / 1000)} s)`);
const TABLE = '.g-metals .mm-slot[data-card]:not([data-card=""])';

function watch(page) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

/** Both players in the harness, side by side. */
async function open({ query = '', reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion }), page = await context.newPage();
  watch(page);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=metals${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    await frame.waitForSelector(TABLE, { timeout: 20000 });
    seats.push(frame);
  }
  return { page, seats, tap: false, close: () => context.close() };
}

/** Both players on full screens of their own. */
async function openPair({ width, height, touch = false }, { query = '', reducedMotion = 'reduce' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion }), seats = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Maximiliana-Bernadette']]) {
    const page = await context.newPage();
    watch(page);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=metals&role=${role}&cid=${cid}&name=${name}${query}#r=size${width}x${height}abcd`.replace(/[01](?=\w*abcd$)/g, 'z'));
    seats.push(page);
  }
  for (const page of seats) await page.waitForSelector(TABLE, { timeout: 20000 });
  return { page: seats[0], seats, tap: touch, close: () => context.close() };
}

async function snap(g, name) { if (shots) { await g.page.bringToFront(); await pause(900); await g.page.screenshot({ path: `${shots}/${name}.png` }); } }

/** Both views, once both players have seen action `atLeast`. */
async function views(g, atLeast = 0) {
  for (let i = 0; i < 600; i++) {
    const both = await Promise.all(g.seats.map((s) => s.evaluate(() => window.__mp?.state ?? null)));
    if (both[0] && both[1] && both[0].last.n === both[1].last.n && both[0].last.n >= atLeast) return both;
    await pause(20);
  }
  throw new Error(`the two seats never agreed on action ${atLeast}`);
}
/** Nothing is on its way any more, so the screen shows what the state says. */
const settled = (g) => Promise.all(g.seats.map((s) => s.waitForFunction(() => !document.querySelector('.g-metals .mm-fly, .g-metals .is-coming') && document.querySelector('[data-testid="credits"]').textContent === String(window.__mp.state.credits), null, { timeout: 15000, polling: 40 })));
const awake = (seat) => seat.waitForFunction(() => document.querySelector('.g-metals').dataset.turn === 'me', null, { timeout: 8000 }).then(() => pause(320));
/** From now on the page writes down every sound it asks for. The chime of a turn belongs to the shell and comes whenever it likes. */
const listen = (seat) => seat.evaluate(async () => {
  const { sound } = await import(new URL('/js/core/sound.js', location.href).href), play = sound.play.bind(sound);
  window.heard = [];
  sound.play = (name) => { if (name !== 'turn') window.heard.push(name); play(name); };
});
const heard = (seat) => seat.evaluate(() => window.heard.splice(0));
const VOICE = { take: 'clink', gather: 'jelly', swap: 'clink', sell: 'coin' };
const press = (g, seat, id) => { const at = g.seats[seat].locator(`.g-metals [data-testid="${id}"]`); return g.tap ? at.tap({ timeout: 6000 }) : at.click({ timeout: 6000 }); };

/** The clicks a move takes, and never one more. */
function clicks(v, action) {
  const own = (cards) => { const used = new Set(); let pets = 0; return cards.map((c) => { if (c === JELLY) return `jelly-${pets++}`; const i = v.hand.findIndex((x, k) => x === c && !used.has(k)); used.add(i); return `hand-${i}`; }); };
  if (action.type === 'take') return [`market-${action.slot}`];
  if (action.type === 'gather') return [`market-${v.market.lastIndexOf(JELLY)}`];
  if (action.type === 'sell') return [...(action.count < v.hand.filter((c) => c === action.metal).length ? own(Array(action.count).fill(action.metal)) : []), `sell-${action.metal}`];
  const mine = own(action.give), theirs = action.slots.map((i) => `market-${i}`);
  return v.last.n % 2 ? [...mine, ...theirs] : [mine[0], theirs[0], ...mine.slice(1), ...theirs.slice(1)]; // either side may be finished first
}

async function move(g, both, { kind, action }) {
  const seat = both[0].turn, n = both[0].last.n, todo = clicks(both[seat], action);
  await awake(g.seats[seat]);
  // On small screens the list of past trades lies over the columns: a seller puts it away first, and takes it out again.
  const over = action.type === 'sell' && await g.seats[seat].evaluate(() => { const [list, first] = ['.mm-past', '.mm-tube'].map((q) => document.querySelector(q).getBoundingClientRect()); return list.width > 0 && list.right > first.left; });
  if (over) await press(g, seat, 'history-button');
  for (const id of todo) {
    assert.equal((await g.seats[seat].evaluate(() => window.__mp.state)).last.n, n, `${kind}: nothing happens before the last click`);
    await press(g, seat, id);
  }
  const next = await views(g, n + 1), { last } = next[seat];
  assert.equal(last.n, n + 1, 'one move');
  assert.deepEqual([last.type, last.seat, last.count, last.metal], [action.type, seat, action.type === 'gather' ? both[seat].market.filter((c) => c === JELLY).length : action.count, action.type === 'take' ? both[seat].market[action.slot] : action.metal]);
  if (action.type === 'swap') assert.deepEqual([[...last.slots].sort(), [...last.gave].sort()], [[...action.slots].sort(), [...action.give].sort()]);
  if (over && !next[0].tally) await press(g, seat, 'history-button');
  return next;
}

// ---------------------------------------------------------------- what may be on screen

const NAME = '(?:You|Ana|Ben|Maximiliana-Bern\\w*)', METAL = METALS.join('|'), SOME = `(?:(?:a|\\d+) jellyfish|(?:\\d )?(?:${METAL}))`, LIST = `${SOME}(?:, ${SOME})*(?: and ${SOME})?`;
// The complete vocabulary of the table. Anything else would be advice, a caption or a note.
const ALLOWED = [
  /^\d+$/, /^credits$/, new RegExp(`^(?:${METAL})$`), /^(?:Cu|Co|Ti|Ag|Au|Ir)$/, /^Your turn$/, /^Their turn$/, new RegExp(`^${NAME}(?:'s turn)?$`), /^Next round$/, /^Nobody wins this round$/,
  new RegExp(`^(?:${NAME} )?(?:took (?:${METAL}|a jellyfish|\\d jellyfish)|sold ${SOME} for \\d+(?: and a bonus(?: of \\d+)?)?)$`), /^(?:took|sold|swapped|for)$/,
  /^2\+$/, /^Past trades$/, /^No trades yet$/, /^\+\d+$/, new RegExp(`^${NAME} swapped ${LIST} for ${LIST}$`), new RegExp(`^${NAME} wins? the round(?:, \\d+ (?:bonuses|chips) to \\d+)?$`),
];

/** One row of the list of past trades: who did it, in their colour, the pieces in order, the credits and the bonus. */
function trade(e, seat, names) {
  const kinds = (cards) => [...METALS, JELLY].filter((c) => cards.includes(c)).map((c) => (c === JELLY ? 'bell' : c));
  const pieces = e.type === 'swap' ? [...kinds(e.gave), ...kinds(e.took)] : [e.type === 'gather' ? 'bell' : e.metal];
  return [e.seat === seat, names[e.seat], pieces, e.type === 'sell' ? `+${e.coins.reduce((a, b) => a + b, 0)}` : null, e.bonus ? String(e.bonus.value ?? 'sealed') : null];
}
/** What the note of a bonus should say: what it can bring and how many are left. What I got before changes nothing. */
function offer(v, size) {
  const pays = BONUSES[size], left = v.bonuses[size];
  return [`Sell ${size === 5 ? '5 or more' : size} at once`, `+${Math.min(...pays)} to ${Math.max(...pays)}`, left ? `${left} left` : 'None left'].join(' | ');
}
/** The note that is open, or null. It has to lie on the screen. */
const note = (seat) => seat.evaluate(() => {
  const n = document.querySelector('[data-testid="bonus-note"]'), r = n.getBoundingClientRect(), all = document.querySelector('.g-metals').getBoundingClientRect();
  if (n.hidden) return null;
  return r.left >= all.left && r.right <= all.right && r.top >= all.top && r.bottom <= all.bottom ? [...n.children].map((x) => x.textContent).join(' | ') : 'sticks out';
});

async function checkScreen(g, both) {
  for (const [seat, page] of g.seats.entries()) {
    const v = both[seat], label = `seat ${seat} after ${v.last.n}`;
    const seen = await page.evaluate(() => {
      const root = document.querySelector('.g-metals'), $ = (q) => [...root.querySelectorAll(q)], text = (id) => root.querySelector(`[data-testid="${id}"]`).textContent, words = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ visibilityProperty: true }) && !n.parentElement.closest('.mm-dock, .mm-fx')) words.push(n.data.trim());
      return {
        names: window.__mp.api.players.map((p) => p.name), numbers: ['credits', 'deck'].map((id) => Number(text(id))), turn: root.dataset.turn, words,
        hand: $('.mm-card').map((n) => n.dataset.card), pets: $('.mm-pet').length, market: $('.mm-slot').map((n) => n.dataset.card), closed: $('.mm-back').length, haze: $('.mm-haze .mm-jelly').length,
        prices: $('.mm-tube').map((n) => [...n.querySelectorAll('.mm-cell:not(.is-gone)')].map((c) => Number(c.textContent))), next: $('.mm-tube').map((n) => n.querySelectorAll('.mm-cell.is-next').length),
        least: $('.mm-least').map((n) => [n.closest('.mm-tube').dataset.testid, n.textContent, n.getBoundingClientRect().height > 12]), past: root.querySelector('.mm-past').hidden ? null : $('.mm-entry').map((n) => [n.classList.contains('is-me'), n.querySelector('.mm-whose').textContent, [...n.querySelectorAll('.mm-mini use:last-of-type')].map((u) => u.getAttribute('href').slice(4)).filter((id) => id !== 'arms'), n.querySelector('.mm-gain')?.textContent ?? null, n.querySelector('.mm-bubble') && (n.querySelector('.mm-bubble text')?.textContent ?? 'sealed')]),
        bonuses: $('.mm-bonuses .mm-bonus').map((n) => !n.classList.contains('is-gone')), raised: $('.is-up').length, wins: ['wins-me', 'wins-partner'].map((id) => root.querySelectorAll(`[data-testid="${id}"] .is-lit`).length),
        scrolls: [document.scrollingElement, root].some((n) => { n.scrollTo(40, 40); return n.scrollTop || n.scrollLeft; }),
      };
    });
    assert.deepEqual(seen.numbers, [v.credits, v.deck], label);
    assert.equal(seen.turn, v.tally ? 'none' : v.turn === seat ? 'me' : 'partner', label);
    assert.deepEqual([seen.hand, seen.pets, seen.closed], [v.hand, v.jellies, v.theirs.cards], label);
    assert.deepEqual(seen.market, v.market.map((c) => c ?? ''), label);
    assert.deepEqual(seen.prices, METALS.map((m) => v.prices[m]), label);
    assert.deepEqual(seen.next, METALS.map((m) => Math.min(1, v.prices[m].length)), label);
    assert.deepEqual(seen.bonuses, [3, 4, 5].map((k) => v.bonuses[k] > 0), label);
    assert.deepEqual(seen.wins, v.best === 3 ? [v.wins[seat], v.wins[1 - seat]] : [0, 0], label);
    assert.equal(seen.haze, 5, 'the partner\'s swarm never says how many there are');
    assert.deepEqual(seen.least, PRECIOUS.map((m) => [`sell-${m}`, '2+', true]), 'what sells two or more at a time says so');
    if (seen.past) assert.deepEqual(seen.past, v.log.map((e) => trade(e, seat, seen.names)).reverse(), `${label}: past trades, newest first`);
    assert.equal(seen.raised, 0, `${label}: nothing stays raised`);
    assert.equal(seen.scrolls, false, `${label}: the page scrolls`);
    for (const w of seen.words) assert.ok(ALLOWED.some((r) => r.test(w)), `unexpected text on the table: "${w}"`);
  }
}

/** Nothing overlaps, nothing sticks out. */
async function checkLayout(g, label) {
  for (const page of g.seats) {
    const bad = await page.evaluate(() => {
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish();
      const root = document.querySelector('.g-metals'), out = [], all = root.getBoundingClientRect(), tally = root.dataset.phase === 'tally';
      const parts = tally ? { 'my total': '.mm-total--me', 'their total': '.mm-total--partner', lines: '.mm-lines', verdict: '.mm-verdict' }
        : { 'their name': '.mm-plate--partner .mm-name', 'their lamps': '.mm-plate--partner .mm-lamps', 'their turn': '.mm-plate--partner .mm-turn', 'their chips': '.mm-plate--partner .mm-chips', swarm: '.mm-haze', 'closed cards': '.mm-closed', columns: '.mm-tubes', deck: '.mm-deck', bonuses: '.mm-bonuses', market: '.mm-market', news: '.mm-news',
          'my name': '.mm-plate--me .mm-name', 'my lamps': '.mm-plate--me .mm-lamps', 'my turn': '.mm-plate--me .mm-turn', 'my chips': '.mm-plate--me .mm-chips', credits: '.mm-plate--me .mm-credits', jellyfish: '.mm-bloom', hand: '.mm-hand' };
      /** Where the letters of a sign are. It has none that reach below the line, so the space for them does not count. */
      const ink = (n) => { const r = n.getBoundingClientRect(), em = parseFloat(getComputedStyle(n).fontSize); return new DOMRect(r.left, r.top + em * 0.1, r.width, r.height - em * 0.28); };
      const boxes = Object.entries(parts).map(([n, q]) => [n, root.querySelector(q)]).filter(([, n]) => n?.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(([n, node]) => [n, node.matches('.mm-turn') ? ink(node) : node.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const inside = (n, a) => { const above = n === 'closed cards' ? a.height * 0.3 : 1; if (a.left < all.left - 1 || a.right > all.right + 1 || a.top < all.top - above || a.bottom > all.bottom + 1) out.push(`${n} sticks out`); }; // their cards reach in from the top edge
      boxes.forEach(([n, a], i) => { inside(n, a); for (const [m, b] of boxes.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`); });
      const past = root.querySelector('.mm-past').getBoundingClientRect(), wide = all.width >= 1000 && all.width >= all.height * 1.25;
      if (past.width) {
        inside('past trades', past);
        const free = tally ? [['the result', root.querySelector('.mm-book').getBoundingClientRect()]] : [...boxes.filter(([n]) => n !== 'columns'), ...(wide ? [...root.querySelectorAll('.mm-tube')].map((n) => [n.dataset.testid, n.getBoundingClientRect()]) : [])];
        for (const [n, b] of free) if (hit(past, b)) out.push(`past trades cover ${n}`);
        for (const n of root.querySelectorAll('.mm-entry')) if (n.scrollWidth > n.clientWidth + 1) out.push(`a trade does not fit: ${n.textContent}`);
      }
      if (tally) {
        const ledger = root.querySelector('.mm-ledger');
        for (const n of [...root.querySelectorAll('.mm-verdict button')].filter((x) => x.checkVisibility())) { const a = n.getBoundingClientRect(), box = (n.closest('.result') ?? root).getBoundingClientRect(); if (a.left < box.left || a.right > box.right || a.bottom > box.bottom) out.push(`the button "${n.textContent}" sticks out`); }
        if (ledger.scrollHeight > ledger.clientHeight) out.push(`the result scrolls by ${ledger.scrollHeight - ledger.clientHeight}`);
        root.querySelectorAll('.mm-line').forEach((line, i) => { // chips, worth and icon stay apart
          const r = [...line.querySelectorAll('.mm-cells > *, .mm-worth, .mm-icon')].map((n) => [n.className, n.getBoundingClientRect()]).filter(([c, b]) => b.width && !(c.includes('worth') && !b.width));
          r.forEach(([n, a], k) => { for (const [m, b] of r.slice(k + 1)) if (hit({ left: a.left + 1, right: a.right - 1, top: a.top, bottom: a.bottom }, b)) out.push(`line ${i}: ${n} overlaps ${m}`); });
          line.querySelectorAll('.mm-cell').forEach((n) => { if (n.scrollWidth > n.clientWidth + 1) out.push(`line ${i}: a chip is too narrow for its number`); });
        });
      } else {
        const cards = [...root.querySelectorAll('.mm-slot, .mm-card, .mm-tube')].map((n) => [n.dataset.testid, n.getBoundingClientRect()]);
        cards.forEach(([n, a], i) => { inside(n, a); for (const [m, b] of cards.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`); });
        for (const n of root.querySelectorAll('.mm-pet')) {
          const r = n.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          inside(n.dataset.testid, r);
          if (top?.closest('.mm-pet') !== n) out.push(`${n.dataset.testid} is covered by ${top?.closest('button')?.dataset.testid ?? top?.className}`);
        }
        for (const n of root.querySelectorAll('.mm-light .mm-cell:not(.is-gone)')) if (n.getBoundingClientRect().height < parseFloat(getComputedStyle(n).fontSize) * 0.9) out.push(`${n.textContent} does not fit its price`);
        if (root.querySelector('.mm-tubes').getBoundingClientRect().height < 170) out.push('the columns are too short');
        for (const n of [root.querySelector('.mm-news'), ...root.querySelectorAll('.mm-label')]) if (n.scrollWidth > n.clientWidth + 1) out.push(`"${n.textContent}" is cut off`);
      }
      return out;
    });
    assert.deepEqual(bad, [], label);
    await checkTurn(page, label);
  }
}

/** Whose turn it is can be seen without reading: light, words and strong colours on one side, calm water on the other. */
const places = new WeakMap();
async function checkTurn(page, label) {
  const seen = await page.evaluate(() => {
    const root = document.querySelector('.g-metals'), $ = (q) => root.querySelector(q), of = (q) => Number(getComputedStyle($(q)).opacity), all = root.getBoundingClientRect();
    const sign = (who) => { const n = $(`[data-testid="turn-${who}"]`), r = n.getBoundingClientRect(), c = getComputedStyle(n); return { says: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? n.textContent : null, size: parseFloat(c.fontSize), display: c.fontFamily.includes('Bricolage'), at: [r.left + r.width / 2 - all.left, r.left - all.left, r.top - all.top].map(Math.round), clicks: c.pointerEvents }; };
    return { turn: root.dataset.turn, me: sign('me'), partner: sign('partner'), light: [of('.mm-lamp--me'), of('.mm-lamp--partner')], rows: [of('.mm-row--me'), of('.mm-row--partner')], phone: Math.min(all.width, all.height) < 480, wide: all.width >= 1000 && all.width >= all.height * 1.25 };
  });
  const { turn, me, partner } = seen, mine = turn === 'me';
  assert.deepEqual([me.clicks, partner.clicks], ['none', 'none'], `${label}: the signs let every click through`);
  if (turn === 'none') return assert.deepEqual([me.says, partner.says, seen.light], [null, null, [0, 0]], `${label}: after the round the lights are out`);
  assert.equal(me.says, mine ? 'Your turn' : null, label);
  assert.ok(mine ? partner.says === null : /^(?:Ana's|Ben's|Their) turn$/.test(partner.says), `${label}: ${partner.says}`);
  assert.deepEqual(seen.light, mine ? [1, 0] : [0, 1], `${label}: the light is on one side`);
  assert.deepEqual(seen.rows.map((o) => (o === 1 ? 'lit' : o >= 0.55 && o <= 0.75 ? 'calm' : o)), mine ? ['lit', 'calm'] : ['calm', 'lit'], label);
  assert.ok(me.display && me.size >= (seen.phone ? 19 : 26) && partner.size < me.size && partner.size >= (seen.phone ? 16 : 17), `${label}: ${me.size} and ${partner.size} px`);
  // Always in the same place: mine by its middle on wide screens and by its left edge elsewhere.
  const now = { me: me.at.slice(seen.wide ? 0 : 1).filter((_, i) => !(seen.wide && i === 1)), partner: partner.at.slice(seen.wide ? 0 : 1).filter((_, i) => !(seen.wide && i === 1)) }, before = places.get(page);
  if (!before) places.set(page, now); else for (const who of ['me', 'partner']) now[who].forEach((v, i) => assert.ok(Math.abs(v - before[who][i]) <= 1, `${label}: the sign of ${who} moved from ${before[who]} to ${now[who]}`));
}

// ---------------------------------------------------------------- playing

/** Plays until `until` says so. Every move is a real click or tap unless `quick`. */
async function play(g, { until = (v) => v.tally, quick = false, each, seen = [new Set(), new Set()], still = true } = {}) {
  let both = await views(g);
  for (let i = 0; !until(both[0], i, seen); i++) {
    assert.ok(i < 200, 'the round never ends');
    const seat = both[0].turn, next = botMove(both[seat], seen[seat]);
    if (typeof quick === 'function' ? quick(seen) : quick) { await g.seats[seat].evaluate((a) => window.__mp.api.dispatch(a), { ...next.action, n: both[0].last.n }); both = await views(g, both[0].last.n + 1); }
    else both = await move(g, both, next);
    seen[seat].add(next.kind);
    if (still) await settled(g);
    if (!both[0].tally) await checkScreen(g, both);
    await each?.(both);
  }
  return both;
}

/** The result opens by itself and shows how both sides add up. */
async function checkResult(g, both) {
  for (const [seat, page] of g.seats.entries()) {
    await page.waitForSelector('.mm-ledger.is-settled', { timeout: 12000 });
    const { totals, winner, by, books, bloom } = both[seat].tally, label = `seat ${seat}`;
    const seen = await page.evaluate(() => {
      const text = (id) => document.querySelector(`[data-testid="${id}"]`).textContent;
      return { totals: ['total-me', 'total-partner'].map((id) => Number(text(id))), title: text('round-result'), lines: [...document.querySelectorAll('.mm-line')].map((l) => [...l.querySelectorAll('.mm-part')].map((p) => ({ chips: [...p.querySelectorAll('.mm-cell, .mm-bubble text')].map((n) => Number(n.textContent)), worth: Number(p.querySelector('.mm-worth').textContent || 0) }))) };
    });
    const sides = [seat, 1 - seat];
    assert.deepEqual(seen.totals, sides.map((s) => totals[s]), label);
    seen.lines.forEach((line, i) => line.forEach((part, k) => {
      const s = sides[k], want = i < 6 ? books[s].coins[METALS[i]] : i === 6 ? books[s].extras.map((b) => b.value) : bloom === s ? [5] : [];
      assert.deepEqual([part.chips, part.worth], [want, want.reduce((a, b) => a + b, 0)], `${label}, line ${i}`);
    }));
    assert.equal(seen.lines.flatMap((l) => l[0].worth).reduce((a, b) => a + b), totals[seat], 'the lines add up');
    assert.ok(winner === null ? /^Nobody wins/.test(seen.title) : seen.title.startsWith(winner === seat ? 'You win the round' : `${seat ? 'Ana' : g.guest ?? 'Ben'} wins the round`), seen.title);
    if (by === 'credits') assert.ok(seen.title.endsWith('the round'));
  }
}

async function movement() {
  // 1. Side by side with a slow connection and all the movement: every kind of move from both seats.
  const desk = await open({ query: '&seed=5&lag=150' });
  await settled(desk);
  let both = await views(desk);
  const seen = [new Set(), new Set()];
  assert.equal(both[0].turn, both[1].turn);
  await checkScreen(desk, both); await checkLayout(desk, 'harness at the start');
  await snap(desk, 'harness-start');
  for (const s of desk.seats) await listen(s);
  const rings = async (b) => { for (const s of desk.seats) { const all = await heard(s); assert.ok(all.includes(VOICE[b[0].last.type]), `${b[0].last.type} sounds like ${all}`); } };
  both = await play(desk, { seen, until: (v, i, done) => v.tally || done.every((s) => KINDS.every((k) => s.has(k))), each: rings });
  assert.deepEqual(seen.map((s) => [...s].sort()), [[...KINDS].sort(), [...KINDS].sort()]);
  assert.equal(both[0].tally, null);
  await checkLayout(desk, 'harness');
  await snap(desk, 'harness-mid');
  say(`every kind of move by mouse from both seats at 150 ms lag, ${both[0].last.n} moves`);

  // The list of past trades stays open while the game goes on. The notes of the bonuses follow the pointer.
  for (const s of desk.seats) await s.click('[data-testid="history-button"]');
  await checkScreen(desk, both); await checkLayout(desk, 'harness with past trades');
  await snap(desk, 'harness-past');
  both = await play(desk, { until: (v, i) => v.tally || i >= 2 });
  assert.equal(both[0].tally, null);
  for (const [seat, s] of desk.seats.entries()) {
    assert.equal(await s.locator('.mm-entry').count(), both[seat].log.length, 'it stayed open and grew');
    await s.click(`[data-testid="${seat ? 'history-close' : 'history-button'}"]`);
    assert.equal(await s.locator('.mm-past').isVisible(), false);
    for (const size of [3, 4, 5]) { await s.hover(`[data-testid="bonus-${size}"]`); assert.equal(await note(s), offer(both[seat], size)); }
    await s.hover('.mm-news');
    assert.equal(await note(s), null, 'and leaves with it');
  }
  say('past trades and bonus notes, side by side');

  // 2. What is not allowed shakes and changes nothing.
  const refused = async (seat, ids, label) => {
    const me = desk.seats[seat], before = JSON.stringify((await me.evaluate(() => window.__mp.state)));
    await heard(me);
    for (const id of ids) {
      if (id === ids.at(-1)) await me.$eval(`[data-testid="${id}"]`, (n) => { window.__no = false; new MutationObserver((_, eye) => { if (n.classList.contains('is-no')) { window.__no = true; eye.disconnect(); } }).observe(n, { attributeFilter: ['class'] }); }); // it is over in a moment
      await press(desk, seat, id); await pause(60);
    }
    assert.equal(await me.evaluate(() => window.__no), true, `${label}: it shakes`);
    await pause(500);
    assert.equal(JSON.stringify((await me.evaluate(() => window.__mp.state))), before, `${label}: nothing happened`);
    assert.deepEqual(await heard(me), ids.slice(1).map(() => 'click'), `${label}: raising clicks, a refusal makes no sound`);
    assert.equal(await me.$eval(`[data-testid="${ids.at(-1)}"]`, (n) => n.classList.contains('is-no')), false);
    await me.press('.g-metals', 'Escape');
    assert.equal(await me.locator('.g-metals .is-up').count(), 0, 'Escape lowers everything');
  };
  const me = both[0].turn, v = both[me];
  await awake(desk.seats[me]);
  const absent = METALS.find((m) => !v.hand.includes(m)), twin = v.market.findIndex((c) => METALS.includes(c) && v.hand.includes(c));
  await refused(me, [`sell-${absent}`], 'a metal I do not have');
  if (twin >= 0) await refused(me, [`hand-${v.hand.indexOf(v.market[twin])}`, `market-${twin}`], 'the same metal both ways');
  if (v.market.includes(JELLY)) await refused(me, ['hand-0', `market-${v.market.indexOf(JELLY)}`], 'jellyfish cannot be part of an exchange');
  // Only one raised and one marked: that is no exchange yet. A click on empty water lowers both.
  const other = v.market.findIndex((c) => METALS.includes(c) && c !== v.hand[0]);
  await press(desk, me, 'hand-0'); await press(desk, me, `market-${other}`);
  await pause(400);
  assert.equal((await views(desk))[0].last.n, v.last.n);
  assert.equal(await desk.seats[me].locator('.g-metals .is-up').count(), 2);
  await desk.seats[me].locator('.mm-news').click();
  assert.equal(await desk.seats[me].locator('.g-metals .is-up').count(), 0);
  say('refused moves shake and cost nothing');

  // 3. A click in the first 300 ms of my turn was aimed at the moment before it. Out of turn nothing works.
  const waiting = desk.seats[1 - me];
  await heard(waiting);
  await press(desk, 1 - me, 'sell-copper');
  assert.equal(await waiting.$eval('[data-testid="sell-copper"]', (n) => n.classList.contains('is-no')), true, 'out of turn it shakes');
  await pause(500);
  assert.deepEqual(await heard(waiting), []);
  await waiting.evaluate(() => document.querySelectorAll('.g-metals .mm-slot, .g-metals .mm-tube').forEach((b) => b.click()));
  await pause(500);
  assert.equal((await views(desk))[0].last.n, v.last.n, 'clicks out of turn do nothing');
  const early = waiting.evaluate(() => new Promise((done) => {
    const root = document.querySelector('.g-metals'), n = () => window.__mp.state.last.n;
    // The clock starts before the page draws the new turn, which can take a while on a busy PC. What would come too late is left out.
    let calm = performance.now();
    const beat = setInterval(() => { calm = performance.now(); }, 5), early = (run) => () => { if (performance.now() - calm < 280) run(); };
    const watcher = new MutationObserver(() => {
      if (root.dataset.turn !== 'me') return;
      watcher.disconnect(); clearInterval(beat);
      const at = n(), press = early(() => root.querySelectorAll('.mm-slot, .mm-tube').forEach((b) => b.click()));
      press();
      for (const ms of [60, 140, 220]) setTimeout(press, ms);
      // A press that begins too early does not count either, however late it ends.
      const b = root.querySelector('.mm-tube'), mouse = (type) => b.dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, detail: 1 }));
      setTimeout(early(() => { mouse('pointerdown'); setTimeout(() => mouse('click'), 240); }), 180);
      setTimeout(() => done({ at, now: n(), turn: root.dataset.turn }), 900);
    });
    watcher.observe(root, { attributes: true, attributeFilter: ['data-turn'] });
  }));
  both = await move(desk, both, botMove(v));
  const outcome = await early;
  assert.deepEqual([outcome.now, outcome.turn], [outcome.at, 'me'], 'early clicks are ignored');
  say('clicks that come too early and clicks out of turn are ignored');

  // When the turn comes to me its light swells once, and rests within 700 ms. Nothing goes on moving but the jellyfish.
  const waking = desk.seats[1 - both[0].turn].evaluate(() => new Promise((done) => {
    const root = document.querySelector('.g-metals');
    new MutationObserver((_, watcher) => {
      if (root.dataset.turn !== 'me') return;
      watcher.disconnect();
      requestAnimationFrame(() => done(['.mm-lamp--me', '[data-testid="turn-me"]', '.mm-row--me'].map((q) => root.querySelector(q).getAnimations().map((a) => a.effect.getComputedTiming()).map((t) => [t.iterations, t.endTime]))));
    }).observe(root, { attributes: true, attributeFilter: ['data-turn'] });
  }));
  await settled(desk);
  both = await move(desk, both, botMove(both[both[0].turn]));
  const wake = await waking;
  assert.ok(wake.every((all) => all.length && all.every(([times, end]) => times === 1 && end > 0 && end <= 700)), `the light wakes up like this: ${JSON.stringify(wake)}`);
  await settled(desk); await pause(1100);
  const restless = await desk.seats[0].evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target?.closest?.('.g-metals') && !a.effect.target.closest('.mm-jelly')).map((a) => a.effect.target.getAttribute('class')));
  assert.deepEqual(restless, [], 'then everything but the jellyfish rests');
  say('the light swells once when the turn comes, and rests');

  // 4. Either page can be refreshed in the middle of a round.
  for (const [seat, button, id] of [[1, '#rg', '#guest'], [0, '#rh', '#host']]) {
    const before = both[seat];
    await desk.page.click(button);
    await pause(400);
    desk.seats[seat] = await (await desk.page.waitForSelector(id)).contentFrame();
    await desk.seats[seat].waitForSelector(TABLE, { timeout: 20000 });
    both = await views(desk, before.last.n);
    assert.deepEqual(both[seat], before, 'the same table as before');
    await settled(desk); await checkScreen(desk, both);
    both = await play(desk, { until: (x, i) => x.tally || i >= 2 });
  }
  await desk.close();
  say('each side refreshed in mid-round, play goes on');
}

async function match() {
  // 5. A whole match by mouse, to the end, and another one. Reduced motion: nothing moves, nothing has to be waited for.
  const g = await openPair({ width: 1280, height: 720 }, { query: '&seed=2' });
  g.guest = 'Maximiliana-Bern';
  const endless = await g.seats[0].evaluate(() => document.querySelector('.g-metals').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);
  assert.equal(endless, 0, 'with reduced motion nothing moves');
  let both = await views(g);
  await g.seats[1].click('[data-testid="history-button"]'); // open for the whole match
  assert.equal(await g.seats[1].locator('.mm-log').innerText(), 'No trades yet');
  for (let round = 1; ; round++) {
    assert.equal(both[0].round, round);
    both = await play(g, { quick: round > 1 });
    await checkResult(g, both);
    await checkLayout(g, `1280x720, result of round ${round}`);
    assert.deepEqual(await g.seats[1].$$eval('.mm-entry .mm-bubble', (all) => all.map((n) => n.querySelector('text') !== null)), both[1].log.filter((e) => e.bonus).map(() => true), 'after the round every bonus lies open');
    if (round === 1) await snap({ page: g.seats[1] }, 'result-past');
    if (both[0].over) break;
    const { winner } = both[0].tally, { n } = both[0].last, starter = winner === null ? null : 1 - winner;
    await g.seats[round % 2].click('[data-testid="next-round"]'); // the guest first, then the host
    both = await views(g, n + 1);
    if (starter !== null) assert.equal(both[0].turn, starter, 'the loser starts');
    await Promise.all(g.seats.map((s) => s.waitForSelector('.mm-ledger', { state: 'hidden', timeout: 5000 })));
    await checkScreen(g, both);
  }
  assert.equal(Math.max(...both[0].wins), 2);
  for (const [seat, page] of g.seats.entries()) {
    await page.waitForFunction((mine) => { const text = document.querySelector('[data-testid="result"]')?.innerText ?? ''; return text.includes(' to ') && text.startsWith('You win') === mine; }, both[0].over.winner === seat, { timeout: 10000, polling: 100 });
  }
  await checkLayout(g, '1280x720, end of the match');
  await snap(g, 'match-end');
  const first = both[0].starter ?? null;
  await g.seats[1].click('[data-testid="result"] [data-testid="play-again"]');
  await Promise.all(g.seats.map((s) => s.waitForFunction(() => window.__mp.state?.last.n === 0 && !window.__mp.state.over && document.querySelector('.g-metals .mm-ledger')?.hidden, null, { timeout: 10000 })));
  both = await views(g);
  assert.deepEqual([both[0].round, both[0].wins, both[0].credits, both[1].credits, first], [1, [0, 0], 0, 0, null]);
  await checkScreen(g, both);
  say('a whole match, next round from either seat, the loser starts, play again');

  // From the keyboard alone.
  const me = both[0].turn, v = both[me];
  const slot = v.market.findIndex((c) => METALS.includes(c));
  if (slot >= 0 && v.hand.length < 7) {
    await awake(g.seats[me]);
    await g.seats[me].locator(`[data-testid="market-${slot}"]`).press('Enter');
    both = await views(g, 1);
    assert.deepEqual([both[0].last.type, both[0].last.slot], ['take', slot]);
    for (const size of [3, 5]) { await g.seats[me].locator(`[data-testid="bonus-${size}"]`).focus(); await g.seats[me].keyboard.press('Shift'); assert.equal(await note(g.seats[me]), offer(both[me], size)); }
    await g.seats[me].keyboard.press('Escape');
    assert.equal(await note(g.seats[me]), null);
    const open = (seat) => g.seats[seat].locator('.mm-past').isVisible(), toggle = g.seats[me].locator('[data-testid="history-button"]');
    assert.deepEqual([await open(0), await open(1)], [false, true], 'the next match starts with the list as I left it');
    if (await open(me)) await toggle.press('Enter');
    assert.equal(await open(me), false);
    await toggle.press('Enter');
    assert.equal(await open(me), true);
    await g.seats[me].keyboard.press('Escape');
    assert.equal(await open(me), false);
    say('a move, the past trades and the bonus notes from the keyboard');
  }
  await g.close();

}

async function sizes() {
  // 6. Every size. On one phone every kind of move is tapped by both players, the other moves are sent directly to save time.
  const todo = [{ width: 390, height: 844, touch: true }, { width: 360, height: 640, touch: true }, { width: 740, height: 360, touch: true }, { width: 768, height: 1024, touch: true }, { width: 717, height: 854 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 2560, height: 1440 }];
  await Promise.all([0, 1].map(async () => { for (let size; (size = todo.shift());) await checkSize(size); }));
}

async function checkNote(g, both, size) {
  await g.page.bringToFront();
  await press(g, 0, `bonus-${size}`);
  assert.equal(await note(g.page), offer(both[0], size));
  await (g.tap ? g.page.tap('.mm-news') : g.page.hover('.mm-news'));
  assert.equal(await note(g.page), null, 'a tap elsewhere closes the note');
}

async function checkSize(size) {
  const label = `${size.width}x${size.height}`, taps = size.width === 390, g = await openPair(size, { query: `&seed=${taps ? 4 : 6}&opts=${encodeURIComponent('{"match":"one"}')}` });
  const seen = [new Set(), new Set()];
  g.guest = 'Maximiliana-Bern';
  await press(g, 1, 'history-button');
  await checkLayout(g, `${label} at the start`);
  let most = 0;
  const both = await play(g, { quick: (done) => !taps || done.every((s) => KINDS.every((k) => s.has(k))), seen, each: async (b) => { if (b[0].tally) return; most = Math.max(most, b[0].hand.length, b[1].hand.length); await checkLayout(g, `${label} after ${b[0].last.n}`); if (b[0].last.n % 12 === 5) await checkNote(g, b, 3 + (b[0].last.n % 3)); if (b[0].last.n === 9) await snap(g, `${label}-9`); } });
  if (taps) assert.deepEqual(seen.map((s) => [...s].sort()), [[...KINDS].sort(), [...KINDS].sort()], 'every kind of move by touch from both seats');
  await checkResult(g, both);
  for (const page of g.seats) await page.waitForSelector('[data-testid="result"]', { timeout: 8000 });
  await pause(300);
  await checkLayout(g, `${label} at the end`);
  await snap(g, `${label}-end`);
  say(`${label}: ${both[0].last.n} moves${taps ? ', every kind by touch' : ''}, up to ${most} metals in hand, layout holds`);
  await g.close();
}

try {
  await Promise.all([part('movement', movement), part('match', match), part('sizes', sizes)]); // mostly waiting, so side by side
  assert.deepEqual(problems, []);
  console.log('metals e2e passed');
} finally {
  await browser.close();
  server.close();
}
