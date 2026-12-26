// Flies whole games through the real cockpit on both seats: node tests/e2e/landing.mjs [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { FLIGHTS, HELD, LAST_ROUND, SLOTS, accepts, canUse, hasBoard, isThere, reduce, roleOf, seatOf, setup, view, windOf } from '../../js/games/landing/logic.js';
import { CARD_TEXTS } from '../../js/games/landing/words.js';
import { createCrew, optionsOf } from '../unit/landing-bot.mjs';

const PORT = Number(process.env.LANDING_PORT ?? 5109);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const LONG = 'Maximiliana-Bernadette';

function watch(page) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

/** Both players in the harness, side by side. */
async function open(query) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await context.newPage();
  watch(page);
  await page.goto(`http://localhost:${PORT}/dev/harness.html?game=landing${query}`);
  const seats = [];
  for (const id of ['host', 'guest']) seats.push(await frameOf(page, id));
  return { page, seats, close: () => context.close() };
}
async function frameOf(page, id) {
  const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
  await frame.waitForSelector('.g-landing .lp-tray', { timeout: 15000 });
  return frame;
}

/** Both players on full screens of their own. */
async function openPair({ width, height, touch }, { query = '', reducedMotion = 'reduce' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion }), seats = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', LONG]]) {
    const page = await context.newPage();
    watch(page);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=landing&role=${role}&cid=${cid}&name=${name}${query}#r=size${width}x${height}abcd`.replace(/size(\S*)$/, (s) => s.replace(/[01]/g, '7')));
    seats.push(page);
  }
  for (const page of seats) await page.waitForSelector('.g-landing .lp-tray', { timeout: 15000 });
  return { context, page: seats[0], seats, close: () => context.close() };
}

/** Only with --shots: waits for animations to settle first. */
async function snap(page, name, ms = 900) { if (shots) { await page.bringToFront(); await page.waitForTimeout(ms); await page.screenshot({ path: `${shots}/${name}.png` }); } }

const stateOf = (frame) => frame.evaluate(() => window.__mp?.state ?? null);

/** Both views laid over each other show the crew every die. Waits until they agree on the last action. */
async function merged(seats, atLeast = 0) {
  for (let i = 0; i < 300; i++) {
    const [a, b] = await Promise.all(seats.map(stateOf));
    if (a && b && a.last.n === b.last.n && a.last.n >= atLeast) {
      for (const [seat, view] of [a, b].entries()) {
        assert.ok(view.dice[1 - seat].every((d) => Object.keys(d).join() === 'id'), 'the partner\'s dice are ids only');
        assert.ok(!('seed' in view));
      }
      return { ...a, dice: [a.dice[0], b.dice[1]] };
    }
    await pause(15);
  }
  throw new Error(`the two seats never agreed on action ${atLeast}`);
}

const id = (testid) => `.g-landing [data-testid="${testid}"]`;
const click = (frame, testid) => frame.click(id(testid), { timeout: 15000 });
const ready = (frame) => frame.waitForSelector('.g-landing[data-awake="true"]', { timeout: 15000 });
const centre = async (frame, testid) => { const r = await frame.locator(id(testid)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };

async function drag(mouse, frame, die, target) {
  const [x, y] = await centre(frame, `die-${die}`), [u, v] = Array.isArray(target) ? target : await centre(frame, target);
  await mouse.move(x, y); await mouse.down();
  await mouse.move((x + u) / 2, (y + v) / 2, { steps: 3 }); await mouse.move(u, v, { steps: 3 });
  await mouse.up();
}

/** From now on each page keeps a list of the sounds it plays, until it is loaded again. */
const listen = (seats) => Promise.all(seats.map((frame) => frame.evaluate(async () => {
  if (window.heard) return;
  window.heard = [];
  const { sound } = await import(new URL('js/core/sound.js', document.baseURI).href), { play } = sound;
  sound.play = function record(name) { window.heard.push(sound.names.includes(name) ? name : `${name}, which does not exist`); return play.call(this, name); };
})));
/** What each seat hears of one gesture. Several clicks in a row count as one; the turn sound belongs to the shell. */
async function heardBy(seats, act) {
  await Promise.all(seats.map((frame) => frame.evaluate(() => { window.heard.length = 0; })));
  await act(); await pause(400);
  return Promise.all(seats.map((frame) => frame.evaluate(() => window.heard.filter((name) => name !== 'turn').filter((name, i, all) => name !== 'click' || all[i - 1] !== name).join())));
}
const ANSWERS = { gear: 'toggle', flaps: 'toggle', brakes: 'toggle', radio: 'radio', coffee: 'pour' };
const answer = (e) => (e.type === 'reroll' && !e.count ? null : e.type !== 'place' ? 'dice' : SLOTS[e.slot].kind === 'radio' || e.on ? ANSWERS[SLOTS[e.slot].kind] : null);

/** One action the way a player does it. */
async function perform(desk, state, { seat, action }, dragging) {
  const frame = desk.seats[seat];
  if (action.type === 'roll') { await ready(frame); return click(frame, 'roll'); }
  if (action.type === 'reroll') { // whoever uses it opens the choice first, the partner is asked
    if (state.asked === seat) await ready(frame); else await click(frame, 'reroll');
    assert.equal(await frame.textContent(id('again')), state.asked === seat ? 'Keep all' : `Only ${['Ben', 'Ana'][seat]}`);
    for (const die of action.dice) await click(frame, `die-${die}`);
    if (action.dice.length) assert.equal(await frame.textContent(id('again')), `Roll ${action.dice.length} again`);
    return click(frame, 'again');
  }
  if (action.type === 'card') return click(frame, `card-${action.card}`);
  const own = state.dice[seat].find((d) => d.id === action.die) ?? state.held;
  if (action.type in CARD_OF) { // the card, the die, and then the button that says what happens. The answer to an offer needs no card
    const answers = !!state.swap;
    if (answers) await ready(frame); else await click(frame, `use-${CARD_OF[action.type]}`);
    await click(frame, `die-${action.die}`);
    assert.equal(await frame.textContent(id('again')), answers ? `Give ${own.value} for ${state.swap.value}` : { again: `Roll the ${own.value} again`, flip: `Turn ${own.value} into ${7 - own.value}`, swap: `Offer the ${own.value}` }[action.type]);
    return click(frame, 'again');
  }
  await ready(frame);
  if (action.type === 'leave') { await click(frame, `die-${action.die}`); assert.equal(await frame.textContent(id('leave')), state.held?.kind === 'intern' ? 'Leave it' : 'Put it aside'); return click(frame, 'leave'); }
  if (dragging && own.value === action.value) return drag(desk.page.mouse, frame, action.die, `slot-${action.slot}`);
  await click(frame, `die-${action.die}`);
  assert.equal(await frame.locator(id('more')).isVisible(), state.held?.kind !== 'intern', 'coffee changes any die, but no number of the intern');
  for (let i = Math.abs(action.value - own.value); i > 0; i--) await click(frame, action.value > own.value ? 'more' : 'less');
  assert.equal(await frame.getAttribute(id(`die-${action.die}`), 'data-value'), String(action.value), 'coffee turns the die');
  return click(frame, `slot-${action.slot}`);
}
const CARD_OF = { again: 'anticipation', flip: 'adaptation', swap: 'together' };
const dispatch = (frame, action) => frame.evaluate((a) => window.__mp.api.dispatch(a), action);

/** Plays on until `until(state)`; `hands(state)` says whether real clicks are used for this action. */
async function play(desk, { crew = createCrew(), until = () => false, hands = () => true, each } = {}) {
  let state = await merged(desk.seats), moves = 0;
  while (!state.over && !until(state)) {
    const next = crew(state), { n } = state.last;
    if (hands(state)) await perform(desk, state, next, moves++ % 2 === 0); else await dispatch(desk.seats[next.seat], next.action);
    state = await merged(desk.seats, n + 1);
    assert.equal(state.last.n, n + 1, 'one gesture is one action');
    if (next.action.type === 'place') assert.deepEqual([state.last.slot, state.last.value], [next.action.slot, next.action.value]);
    if (hands(state)) await checkScreen(state, desk.seats);
    await each?.(state);
  }
  return state;
}

// Everything that may be written in the cockpit. Anything else would be advice, a caption or a note.
const NAME = '(?:You|Ana|Ben|Maximiliana-Bern)', KIND = '(?:Axis|Engines|Gear|Brakes|Flaps|Radio|Coffee|Ice brakes|Fuel|Intern|Wind)', CARD = Object.values(CARD_TEXTS).map(([name]) => name).join('|'), ONE = '[1-6]';
const does = (what) => new RegExp(`^${NAME} (?:${what})$`);
const ALLOWED = [/^\d+$/, /^[−+]\d?$/, /^Roll$/, new RegExp(`^${KIND}$`), /^(?:Pilot|Co-pilot)$/, new RegExp(`^(?:Ana|Ben|${LONG.slice(0, 16)})$`), /^Your turn$/, new RegExp(`^(?:Ana's|Ben's|${LONG.slice(0, 16)}'s|Their) (?:turn|roll|choice)$`),
  /^(?:Roll again\?|Keep all|Roll \d again)$/, /^New planes? at \d(?:(?:, \d)* and \d)?$/, /^No planes left to come$/, /^(?:MONTRÉAL|HEATHROW|HANEDA|OSLO|ATLANTA|PRAHA|TONCONTÍN|GALEÃO|KEFLAVÍK|KUALA LUMPUR|PARO)$/,
  /^Speed −?\d+(?:, and a reroll|, no reroll left)?$/, /^(?:Gear|Brakes|Flaps|Ice brakes) \d of \d$/, /^Time is up$/, does(`rolled|rolled \\d again|kept all dice|used a reroll|made coffee|radioed ${ONE}|put ${ONE} on the (?:engines|ice|axis|axis, a coffee)`),
  // the cards, and the piece in somebody's hand
  new RegExp(`^(?:${CARD})$`), new RegExp(`^(?:Roll the ${ONE} again|Turn ${ONE} into ${ONE}|Offer the ${ONE}|Give ${ONE} for ${ONE}|Leave it|Put it aside)$`), new RegExp(`^(?:Ana offers|Ben offers|They offer) ${ONE}$`),
  does(`rolled one again|turned a die over|offered ${ONE}|gave ${ONE} for ${ONE}|left the number|put a die aside|burnt ${ONE}|got ${ONE}`)];
const TABLE = [/^Choose (?:a card|2 cards) together$/, does('is still choosing|has other cards'), new RegExp(`^(?:Ana|Ben|${LONG.slice(0, 16)}) (?:is still choosing|has other cards)$`), ...Object.values(CARD_TEXTS).flat().map((text) => ({ test: (w) => w === text }))]; // only while the cards are chosen

async function checkScreen(state, seats) {
  for (const [seat, frame] of seats.entries()) {
    await frame.waitForFunction(() => !document.querySelector('.g-landing .lp-fx > :is(.lp-die, .lp-comer)'), null, { timeout: 9000 }); // the traffic dice have fallen, and their planes are there
    const seen = await frame.evaluate(() => {
      const root = document.querySelector('.g-landing'), $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], words = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ visibilityProperty: true }) && !n.parentElement.closest('.lp-dock, .lp-news')) words.push(n.data.trim());
      if ($('.lp-news').checkVisibility({ visibilityProperty: true })) words.push($('.lp-news').textContent); // one line, whatever it is made of
      const shown = (q) => !!$(q)?.checkVisibility({ visibilityProperty: true });
      return {
        table: shown('.lp-table') ? $$('.lp-pick[aria-pressed="true"]').map((n) => n.dataset.testid.slice(5)).sort() : null, line: $('[data-testid="cards-line"]').textContent,
        hand: $$('.lp-ability').map((n) => [n.dataset.card, n.classList.contains('is-ready')]), open: $$('.lp-die--open').map((n) => Number(n.dataset.value)), clock: shown('.lp-time'),
        boards: [$('.lp-fuel__count')?.textContent ?? null, $('[data-testid="interns"]') ? $$('.lp-token:not(.is-gone)').map((n) => Number(n.dataset.value)) : null, $('[data-testid="wind"]')?.dataset.wind ?? null, $('.lp-tape .is-now')?.textContent ?? null],
        turn: root.dataset.turn, words, role: root.dataset.role, legend: $('[data-testid="turn"]').checkVisibility({ visibilityProperty: true }) ? $('[data-testid="turn"]').textContent : '', bright: ['pilot', 'copilot'].filter((role) => $(`.lp-bank--${role}`).classList.contains('is-turn')),
        mine: $$('.lp-die--mine').map((n) => [Number(n.dataset.id), Number(n.dataset.value)]).sort((a, b) => a[0] - b[0]),
        choosing: root.dataset.choosing === 'true' && $('[data-testid="again"]').checkVisibility(), picked: $$('.lp-die--mine.is-picked').length,
        signs: $$('.lp-space').map((n) => [...n.querySelectorAll('.lp-fall')].map((x) => Number(x.dataset.value ?? 0))), curves: $$('.lp-space').map((n) => [...n.querySelectorAll('.lp-curve path')].map((x) => x.getAttribute('class')).join(' ')),
        dial: $$('.lp-dial--axis .spot').map((n) => n.dataset.sign).join(' '),
        theirs: $$('.lp-die--closed').map((n) => n.dataset.value + (n.getAttribute('aria-label') ?? '')),
        placed: Object.fromEntries($$('.lp-slot').flatMap((n) => { const d = n.querySelector('.lp-die'); return d ? [[n.dataset.slot, Number(d.dataset.value)]] : []; })),
        on: $$('.lp-slot.is-on').map((n) => n.dataset.slot).sort(), planes: $$('.lp-space').map((n) => Number(n.dataset.planes)),
        numbers: [$('[data-testid="axis"]').dataset.tilt, $('.readout').textContent, $$('[data-testid="coffee"] .is-full').length, $('.lp-rung.is-now b').textContent, $('[data-testid="reroll"] b').textContent].map(String),
        roll: $('[data-testid="roll"]').checkVisibility(),
        overflow: Math.max(document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth, root.scrollTop, root.scrollLeft),
      };
    });
    const { cards: most } = FLIGHTS[state.flight], held = (who) => (state.held?.seat === who ? [state.held.value] : []), offer = state.swap?.seat === 1 - seat;
    const rolling = state.phase === 'roll', acts = (who) => (state.phase === 'cards' ? state.marks[who].length < most || state.marks[1 - who].length === most : rolling ? !state.rolled[who] : state.asked !== null ? state.asked === who : state.swap ? state.swap.seat !== who : (state.held?.seat ?? state.turn) === who), wait = acts(seat);
    // the cards on the table, then the ones in the cockpit; and the boards of this flight
    assert.deepEqual(seen.table, state.phase === 'cards' ? [...state.marks[seat]].sort() : null);
    if (seen.table) { const [mine, theirs] = [seat, 1 - seat].map((who) => state.marks[who].length); assert.match(seen.line, mine < most ? /^$/ : theirs < most ? / is still choosing$/ : / has other cards$/); }
    assert.deepEqual(seen.hand, state.cards.map((card) => [card, canUse(state, seat, card)]), 'the chosen cards, and which of them I can use now');
    assert.deepEqual(seen.boards, [state.fuel === null ? null : String(state.fuel).replace('-', '−'), hasBoard(state, 'intern') ? state.interns : null, ...(state.wind === null ? [null, null] : [String(windOf(state)), (windOf(state) > 0 ? '+' : '') + String(windOf(state)).replace('-', '−')])]);
    assert.equal(seen.clock, hasBoard(state, 'clock') && !state.over);
    assert.deepEqual(seen.open, held(1 - seat), 'a number of the intern or a traffic die in their hand is no secret');
    assert.equal(seen.turn, state.over ? 'over' : wait ? 'me' : 'partner');
    assert.match(seen.legend, state.over ? /^$/ : state.asked === seat ? /^Roll again\?$/ : offer ? /(?:offers|^They offer) [1-6]$/ : wait ? /^Your turn$/ : rolling ? /(?:'s|^Their) roll$/ : state.asked !== null || state.swap ? /(?:'s|^Their) choice$/ : /(?:'s|^Their) turn$/);
    assert.deepEqual(seen.bright, state.over ? [] : ['pilot', 'copilot'].filter((role) => acts(seatOf(state, role))), 'the light is on the side of whoever has to act');
    assert.equal(seen.role, roleOf(state, seat));
    assert.deepEqual(seen.mine, [...state.dice[seat].map((d) => [d.id, d.value]), ...held(seat).map((value) => [HELD, value])].sort((a, b) => a[0] - b[0]));
    assert.equal(seen.choosing, state.asked === seat || offer, 'only whoever is asked chooses');
    assert.equal(seen.picked, seen.mine.length && state.asked !== seat ? 1 : 0, 'one of my dice is always raised');
    const { spaces } = FLIGHTS[state.flight], signs = (curve) => [-2, -1, 0, 1, 2].map((t) => (curve.includes(t) ? 'go' : 'no')).join(' '), fallen = rolling || state.speed === null ? state.arrivals.map((x) => x.value) : [];
    assert.deepEqual(seen.signs, spaces.map(({ dice }, i) => Array.from({ length: dice }, (_, k) => (i === state.pos ? fallen[k] ?? 0 : 0))), 'every traffic die is on the strip, with its number once it has fallen');
    assert.deepEqual(seen.curves, spaces.map(({ curve }) => (curve ? signs(curve) : '')));
    const here = state.round < LAST_ROUND ? spaces[state.pos].curve : null;
    assert.equal(seen.dial, here ? signs(here) : Array(5).fill('line').join(' '), 'the dial shows the curve we are in');
    assert.deepEqual(seen.theirs, state.dice[1 - seat].map((d) => d.id).sort().map((die) => (offer && state.swap.die === die ? String(state.swap.value) : '0')), 'closed dice: as many as they hold, and no number anywhere but on the one they offer');
    assert.deepEqual(seen.placed, Object.fromEntries(Object.entries(state.placed).map(([slot, d]) => [slot, d.value])));
    assert.deepEqual(seen.on, Object.entries(SLOTS).filter(([slot, s]) => isThere(state, slot) && (s.kind === 'gear' ? state.gear[s.step] : s.kind === 'flaps' ? s.step < state.flaps : ['brakes', 'ice'].includes(s.kind) && s.step < state.brakes)).map(([slot]) => slot).sort());
    assert.deepEqual(seen.planes, state.traffic);
    assert.deepEqual(seen.numbers, [Math.max(-3, Math.min(3, state.tilt)), String(state.speed ?? '').replace('-', '−'), state.coffee, state.round === LAST_ROUND ? 0 : `${LAST_ROUND - state.round}000`, state.rerolls].map(String));
    assert.equal(seen.roll, rolling && !state.rolled[seat] && !state.over);
    assert.ok(seen.overflow <= 0, `page scrolls by ${seen.overflow}px`);
    for (const w of seen.words) assert.ok([...ALLOWED, ...(seen.table ? TABLE : [])].some((r) => r.test(w)), `unexpected text in the cockpit: "${w}"`);
  }
}

/** Nothing overlaps, nothing sticks out, and fingers have room. */
async function checkLayout(seats, { touch }, label) {
  await Promise.all(seats.map(async (frame) => {
    const bad = await frame.evaluate((touch) => {
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish();
      const root = document.querySelector('.g-landing'), out = [], all = root.getBoundingClientRect(), $ = (q) => root.querySelector(q), low = all.height < 480; // a phone lying on its side
      const shown = (n) => n?.checkVisibility({ visibilityProperty: true });
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const compare = (boxes) => boxes.forEach(([n, a], i) => {
        if (a.left < all.left - 1 || a.right > all.right + 1 || a.top < all.top - 1 || a.bottom > all.bottom + 1) out.push(`${n} sticks out`);
        for (const [m, b] of boxes.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
      });
      const box = (n) => n.getBoundingClientRect();
      const table = $('.lp-table');
      if (shown(table)) { // the cards on the table lie on top of the panel, and only they matter then
        compare([['table', box(table)]]);
        compare([...root.querySelectorAll('.lp-pick, .lp-table header')].map((n) => [n.dataset.testid ?? 'the title', box(n)]));
        for (const n of root.querySelectorAll('.lp-pick')) if (box(n.querySelector('.lp-pick__text')).bottom > box(n).bottom - 3) out.push(`${n.dataset.testid} is too full`);
        for (const n of root.querySelectorAll('.lp-pick b, .lp-pick__text, .lp-table h2, .lp-table p')) if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2) out.push(`${n.textContent.slice(0, 20)} is cut off`);
        for (const n of root.querySelectorAll('.lp-pick__text')) if (parseFloat(getComputedStyle(n).fontSize) < 13) out.push('a card is written too small');
        if (box(table).top < box($('.lp-strip')).bottom - 1) out.push('the table covers the approach');
        return out;
      }
      compare([['altimeter', '.lp-ladder'], ['news', '.lp-news'], ['strip', '.lp-strip'], ['pilot side', '.lp-bank--pilot'], ['co-pilot side', '.lp-bank--copilot'], ['axis', '.lp-group--axis'], ['engines', '.lp-group--engine'], ['coffee', '.lp-group--coffee'], ['tray', '.lp-tray'], ['cards', '.lp-cards'], ['fuel', '.lp-board--fuel'], ['intern', '.lp-board--intern'], ['wind', '.lp-board--wind'], ['result', '.lp-dock .result']]
        .map(([n, q]) => [n, $(q)]).filter(([, n]) => shown(n)).map(([n, node]) => [n, box(node)]).filter(([, r]) => r.width && r.height));
      for (const n of root.querySelectorAll('.lp-space:not(.is-past)')) { // on the strip as well: number, traffic dice, planes, and the signs of a curve
        const i = [...n.parentElement.children].indexOf(n) - [...n.parentElement.children].filter((x) => x.classList.contains('is-past')).length, number = root.querySelectorAll('.lp-numbers span')[i], range = document.createRange(), parts = [];
        if (number?.textContent) { range.selectNodeContents(number); parts.push([`number ${i + 1}`, range.getBoundingClientRect()]); }
        for (const x of n.querySelectorAll('.lp-fall, .lp-plane, .lp-many:not(:empty)')) parts.push([`${x.getAttribute('class')} in space ${i + 1}`, box(x)]);
        const curve = n.querySelector('.lp-curve'); if (curve) { parts.push([`curve in space ${i + 1}`, box(curve)]); if (box(curve).height < 7) out.push(`the curve is only ${box(curve).height} px high`); }
        parts.forEach(([a, r], k) => { if (r.left < box(n).left - 1 || r.right > box(n).right + 1) out.push(`${a} leaves its space`); for (const [b, q] of parts.slice(k + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 3.5) out.push(`${a} overlaps ${b}`); });
      }
      compare([...root.querySelectorAll('.lp-slot, .lp-gauge, .lp-die--mine, .lp-ability, .lp-fuel, .lp-interns, .lp-wind, .lp-drop, .lp-coffee, .lp-choose, .lp-roll, .lp-reroll, .lp-dock button')].filter(shown).map((n) => [n.dataset.testid, box(n), n]));
      for (const bank of root.querySelectorAll('.lp-bank, .lp-tray, .lp-board')) for (const n of bank.querySelectorAll('.lp-slot, .lp-die, .lp-status, .lp-plate, .lp-time, .lp-token:not(.is-gone), .lp-tape__window, .lp-tank, .lp-fuel__count, .lp-drop')) if (shown(n)) { const a = box(n), b = box(bank); if (a.left < b.left - 2 || a.right > b.right + 2 || a.bottom > b.bottom + 2) out.push(`${n.dataset.testid ?? n.className} leaves its plate`); }
      for (const n of root.querySelectorAll('.lp-plate, .lp-label, .lp-turn, .lp-plate__role, .lp-news, .lp-ability, .lp-choose')) if (shown(n) && n.scrollWidth > n.clientWidth + 1 && !n.querySelector('.lp-plate__name')) out.push(`${n.className} is cut off`);
      const size = (q, w, h) => { for (const n of root.querySelectorAll(q)) if (shown(n)) { const r = box(n); if (r.width < w || r.height < h) out.push(`${n.dataset.testid} is only ${Math.round(r.width)}×${Math.round(r.height)}`); } };
      if (touch) { size('.lp-slot', 42, 42); const die = low ? 40 : all.height < 560 ? 44 : 46; size('.lp-die--mine', die, die); size('.lp-coffee', 44, low ? 28 : 32); size('.lp-choose', 120, low ? 28 : 32); size('.lp-reroll', 44, 44); size('.lp-ability', 44, low ? 38 : 40); } else size('.lp-well', 36, 36);
      const legend = $('.lp-turn'), text = parseFloat(getComputedStyle(legend).fontSize), a = box(legend), b = box($('.lp-tray'));
      if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || a.width < b.width * .9) out.push('the legend is not set into the tray');
      if (text < (low || all.width < 560 ? 19 : 26)) out.push(`"${legend.textContent}" is written in ${text} px`);
      if (shown(legend) && Number(getComputedStyle(legend, '::before').opacity) !== Number(root.dataset.turn === 'me')) out.push(`"${legend.textContent}" has the wrong light`);
      if (shown($('.lp-time'))) { const range = document.createRange(); range.selectNodeContents(legend); if (hit(box($('.lp-time')), range.getBoundingClientRect())) out.push('the clock lies on the legend'); }
      const glass = box($('.lp-strip')).top - all.top, more = $('.has-row, .has-ice'); // an extra board takes its room from the window
      if (glass < (more ? (low || all.height < 560 ? 44 : 52) : low || all.height < 560 ? 74 : $('.has-curves') ? 100 : 120)) out.push(`the window is only ${Math.round(glass)} px high`);
      for (const n of root.querySelectorAll('.lp-rung')) { const font = parseFloat(getComputedStyle(n).fontSize); if (font < 10.5 || box(n).height < font * 1.1) out.push(`the altimeter is written in ${font} px on ${box(n).height} px`); }
      return out;
    }, touch);
    assert.deepEqual(bad, [], label);
  }));
}

const result = async (seats, title, ms = 14000) => { for (const frame of seats) await frame.waitForFunction((t) => document.querySelector('.g-landing:not(.is-cinema) [data-testid="result-title"]')?.textContent === t, title, { timeout: ms }); };
async function again(desk, by) {
  const before = (await stateOf(desk.seats[0])).pilot;
  await desk.seats[by].click('[data-testid="result"] [data-testid="play-again"]');
  for (const frame of desk.seats) await frame.waitForFunction(() => window.__mp?.state && !window.__mp.state.over && document.querySelector('.g-landing [data-testid="roll"]'));
  const state = await merged(desk.seats);
  assert.deepEqual([state.last.n, state.pilot, state.turn], [0, 1 - before, 1 - before], 'the roles swap, and the new pilot starts');
  for (const frame of desk.seats) assert.match(await frame.textContent(id('plate-pilot')), state.pilot ? /^BenPilot/ : /^AnaPilot/);
  await checkScreen(state, desk.seats);
  return state;
}
async function rollBoth(desk) { const { last: { n } } = await merged(desk.seats); for (const frame of desk.seats) { await ready(frame); await click(frame, 'roll'); } const s = await merged(desk.seats, n + 2); await checkScreen(s, desk.seats); return s; }
const best = (dice, sign) => dice.toSorted((a, b) => sign * (a.value - b.value))[0];
/** One placement with real clicks, out of the crew's hands. */
async function place(desk, slot, die) { const s = await merged(desk.seats); await perform(desk, s, { seat: s.turn, action: { type: 'place', die: die.id, slot, value: die.value } }, s.last.n % 2 === 0); const next = await merged(desk.seats, s.last.n + 1); await checkScreen(next, desk.seats); return next; }

const started = Date.now();
const done = (text) => console.log(`ok  ${text}  (${((Date.now() - started) / 1000).toFixed(0)} s)`);
try {
  // 1. Montréal, a whole flight. The first rolls and the last round by hand, dragging and clicking in turn; the last one needs a reroll by both and coffee.
  let desk = await open('&seed=42&lag=10');
  let s = await merged(desk.seats);
  await checkScreen(s, desk.seats);
  for (const frame of desk.seats) { await ready(frame); const wakes = await frame.$eval(id('turn'), (n) => getComputedStyle(n, '::before').animationDuration); assert.ok(.3 + parseFloat(wakes) <= .7, `the legend takes ${wakes} to light up`); }
  const used = new Set(), told = [];
  await listen(desk.seats);
  s = await play(desk, { hands: (t) => t.round === LAST_ROUND || (!t.round && t.phase === 'roll'), each: async (t) => { told.push(answer(t.last)); if (t.last.cups) used.add('coffee'); used.add(t.last.type); if ([14, 44].includes(t.last.n)) await snap(desk.page, `desk-${t.last.n}`); } });
  assert.deepEqual(s.over, { won: true, reason: 'landed' });
  assert.deepEqual([...used].sort(), ['coffee', 'place', 'reroll', 'roll']);
  await desk.page.waitForTimeout(2600); await snap(desk.page, 'desk-touchdown', 0);
  await result(desk.seats, 'Landed');
  for (const frame of desk.seats) assert.equal(await frame.$eval(id('altitude'), (n) => getComputedStyle(n).visibility), 'hidden', 'after the flight nothing covers the sign of the airport');
  const tally = (names) => ['dice', 'toggle', 'radio', 'pour', 'error', 'boom', 'lose', 'touchdown', 'win'].map((name) => `${name} ${names.filter((x) => x === name).length}`);
  for (const frame of desk.seats) assert.deepEqual(tally(await frame.evaluate(() => window.heard)), tally([...told, 'touchdown', 'win']), 'both hear every instrument, and the landing');
  await snap(desk.page, 'desk-landed');
  done(`landed in ${s.last.n} actions, with drags, clicks, coffee and a reroll`);

  // 2. The roles swap. Lost on the axis (without the ride, as for anyone who prefers less motion): the co-pilot's highest against the pilot's lowest.
  await desk.page.emulateMedia({ reducedMotion: 'reduce' });
  await again(desk, 1);
  s = await rollBoth(desk);
  await place(desk, 'axis-p', best(s.dice[s.pilot], 1));
  s = await place(desk, 'axis-c', best(s.dice[1 - s.pilot], -1));
  assert.deepEqual([s.over, s.tilt > 2], [{ won: false, reason: 'spin' }, true]);
  await result(desk.seats, 'Rolled over');
  await snap(desk.page, 'desk-spin');
  done('play again swaps the roles; a tilt too far ends the flight');

  await desk.close();

  // 3. Heathrow. The traffic die falls in front of both of us before the first roll. Then too fast through a space with a plane in it.
  desk = await open('&seed=1&lag=10&opts={"level":"green","green":"lhr-green"}');
  s = await merged(desk.seats);
  assert.equal(s.arrivals.length, 1);
  await listen(desk.seats);
  for (const frame of desk.seats) await frame.waitForSelector('.g-landing .lp-die--sky', { timeout: 6000 });
  await snap(desk.page, 'desk-traffic-die', 700);
  await checkScreen(s, desk.seats);
  for (const frame of desk.seats) assert.match(await frame.textContent(id('news')), new RegExp(`^New plane at ${s.arrivals[0].value}$`), 'the plane comes as many spaces ahead as the die says');
  await snap(desk.page, 'desk-traffic', 200);
  s = await rollBoth(desk);
  await place(desk, 'engine-p', best(s.dice[s.pilot], -1));
  s = await place(desk, 'engine-c', best(s.dice[1 - s.pilot], -1));
  assert.deepEqual([s.over, s.pos], [{ won: false, reason: 'collision' }, 1]);
  await result(desk.seats, 'Collision');
  await snap(desk.page, 'desk-collision');
  done('the traffic die falls in front of both; a plane in the way ends the flight');

  // 4. What must not work: another number, the partner's side, out of turn, too early.
  await desk.page.emulateMedia({ reducedMotion: 'reduce' });
  await again(desk, 1);
  s = await rollBoth(desk);
  const me = desk.seats[s.turn], partner = desk.seats[1 - s.turn], same = async (what) => { await pause(120); assert.equal((await merged(desk.seats)).last.n, s.last.n, what); };
  await ready(me);
  const raised = s.dice[s.turn][0], wrong = Object.keys(SLOTS).filter((slot) => isThere(s, slot) && !accepts(s, s.turn, slot, raised.value));
  assert.ok(wrong.includes('axis-c') && wrong.includes('brakes-3'), 'the other side, and a brake out of order');
  await click(me, `die-${raised.id}`);
  for (const slot of wrong) { await click(me, `slot-${slot}`); assert.equal(await me.$eval(id(`slot-${slot}`), (n) => n.classList.contains('is-no')), true, `${slot} shakes`); }
  assert.equal(await me.$eval('.g-landing', (n) => new Set([...n.querySelectorAll('.lp-slot[data-role="pilot"]')].map((x) => { const c = getComputedStyle(x); return [c.opacity, c.cursor, x.disabled, x.getAttribute('aria-disabled')].join(); })).size), 1, 'no slot gives away whether the die fits');
  const hears = async (seat, act) => (await heardBy(desk.seats, act))[seat];
  await listen(desk.seats);
  assert.equal(await hears(s.turn, () => click(me, 'more')), '', 'there is no coffee yet');
  assert.equal(await me.getAttribute(id(`die-${raised.id}`), 'data-value'), String(raised.value));
  assert.equal(await hears(s.turn, () => drag(desk.page.mouse, me, raised.id, 'slot-axis-c')), '');
  assert.equal(await hears(s.turn, () => drag(desk.page.mouse, me, raised.id, 'altitude')), '', 'dropped outside, it just goes back');
  assert.equal(await me.$eval(id(`die-${raised.id}`), (n) => n.style.translate + n.classList.contains('is-dragged')), 'false', 'the die is back in the tray');
  assert.equal(await hears(1 - s.turn, async () => {
    await desk.page.mouse.click(...await centre(partner, 'slot-coffee-1'));
    assert.equal(await partner.$eval(id('slot-coffee-1'), (n) => n.classList.contains('is-no')), true, 'not their turn');
  }), '');
  await same('nothing of that counts');
  const early = partner.evaluate(() => new Promise((ok) => {
    const root = document.querySelector('.g-landing'), slot = root.querySelector('[data-slot="coffee-2"]'), n = () => window.__mp.state.last.n;
    const watcher = new MutationObserver(() => {
      if (root.dataset.turn !== 'me') return;
      watcher.disconnect();
      const at = n(), press = (type) => slot.dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, detail: 1 }));
      for (const ms of [0, 60, 150, 230]) setTimeout(() => { press('pointerdown'); press('click'); }, ms);
      setTimeout(() => press('pointerdown'), 250); setTimeout(() => press('click'), 420); // begun too early, ended later
      setTimeout(() => ok([n() - at, root.dataset.turn]), 700);
    });
    watcher.observe(root, { attributes: true, attributeFilter: ['data-turn'] });
  }));
  await place(desk, 'coffee-1', s.dice[s.turn][0]);
  assert.deepEqual(await early, [0, 'me'], 'clicks in the first 300 ms of a turn are ignored');
  done(`${wrong.length} wrong slots shake, and you hear it; early clicks and clicks out of turn are ignored`);

  // 5. Either page can be refreshed in the middle of a round: the same dice, the same panel. Then on by keyboard.
  s = await place(desk, 'radio-c1', best((await merged(desk.seats)).dice[1 - s.pilot], 1));
  for (const [button, frame] of [['#rg', 'guest'], ['#rh', 'host']]) {
    await desk.page.click(button);
    await pause(250);
    desk.seats[frame === 'host' ? 0 : 1] = await frameOf(desk.page, frame);
    const after = await merged(desk.seats, s.last.n);
    assert.deepEqual([after.dice, after.placed, after.coffee, after.turn], [s.dice, s.placed, s.coffee, s.turn], `${frame} refreshed`);
    await checkScreen(after, desk.seats);
  }
  const keys = desk.seats[s.turn], low = best(s.dice[s.turn], 1);
  await ready(keys);
  await keys.locator(id(`die-${low.id}`)).press('Enter');
  await keys.locator(id('slot-engine-p')).press('Enter');
  s = await merged(desk.seats, s.last.n + 1);
  assert.deepEqual([s.last.slot, s.last.value], ['engine-p', low.value]);
  done('both pages refresh in mid-round with the same dice; keyboard works');

  // 6. Nobody touches the axis for a whole round. My own gesture clicks, dragged or not, and the instrument answers on both sides when the die lies in it.
  await listen(desk.seats);
  while (!s.over) {
    const seat = s.turn, die = best(s.dice[seat], 1), slot = (seat !== s.pilot ? ['engine-c', 'radio-c2', 'coffee-3'] : ['radio-p', `gear-${Math.ceil(die.value / 2)}`]).find((x) => !s.placed[x]);
    const heard = await heardBy(desk.seats, async () => { s = await place(desk, slot, die); });
    if (!s.over) assert.deepEqual([heard[seat], heard[1 - seat]], [['click', answer(s.last)].filter(Boolean).join(), answer(s.last) ?? ''], slot);
  }
  assert.equal(s.over.reason, 'axis');
  await result(desk.seats, 'Out of control');
  done('an empty axis at the end of the round ends the flight; every instrument has its sound');
  await desk.close();

  // 7. The ability cards are chosen together: both see each other's marks, and it goes on when they are the same. Then an offer, and the die from the traffic.
  desk = await open(`&seed=8&lag=10&opts=${encodeURIComponent(JSON.stringify(optionsOf('gig-red')))}`);
  await desk.page.emulateMedia({ reducedMotion: 'reduce' });
  s = await merged(desk.seats);
  await checkScreen(s, desk.seats);
  const act = async (seat, action) => { await perform(desk, s, { seat, action }); s = await merged(desk.seats, s.last.n + 1); await checkScreen(s, desk.seats); };
  const lines = () => Promise.all(desk.seats.map((frame) => frame.textContent(id('cards-line'))));
  for (const card of ['together', 'synchronisation']) await act(0, { type: 'card', card });
  assert.deepEqual(await lines(), ['Ben is still choosing', '']);
  for (const card of ['together', 'control']) await act(1, { type: 'card', card });
  assert.deepEqual(await lines(), ['Ben has other cards', 'Ana has other cards']);
  await snap(desk.page, 'desk-cards');
  for (const card of ['mastery', 'synchronisation', 'together']) await act(1, { type: 'card', card }); // with one too many the first mark goes, so in the end there are the last two
  assert.deepEqual([s.phase, s.cards], ['roll', ['synchronisation', 'together']]);
  s = await rollBoth(desk);
  const giver = 1 - s.turn, gift = s.dice[giver][1], back = s.dice[s.turn][2]; // whoever is not on turn may offer as well
  await click(desk.seats[giver], 'use-together');
  assert.equal(await desk.seats[giver].textContent(id('turn')), 'Working Together');
  for (let i = 0; i < 2; i++) await desk.seats[giver].press('.g-landing .lp-die--mine', 'Escape'); // the first one may close the card with the rule
  assert.equal(await desk.seats[giver].textContent(id('turn')), `${['Ana', 'Ben'][1 - giver]}'s turn`, 'looking costs nothing');
  await act(giver, { type: 'swap', die: gift.id });
  assert.deepEqual(s.swap, { seat: giver, die: gift.id, value: gift.value });
  await snap(desk.page, 'desk-offer');
  await act(1 - giver, { type: 'swap', die: back.id });
  assert.deepEqual([s.dice[giver][1].value, s.dice[1 - giver][2].value, s.swap], [back.value, gift.value, null], 'the two numbers change places');
  // One on the gear and one on the flaps, and what does not fit there makes coffee.
  for (let i = 0; i < 6 && !s.held; i++) {
    const seat = s.turn, fits = (slot) => s.dice[seat].find((d) => accepts(s, seat, slot, d.value)), of = (...kinds) => Object.keys(SLOTS).find((slot) => kinds.includes(SLOTS[slot].kind) && !s.placed[slot] && fits(slot));
    const slot = of(seat === s.pilot ? 'gear' : 'flaps') ?? of('coffee', 'radio');
    await act(seat, { type: 'place', die: fits(slot).id, slot, value: fits(slot).value });
  }
  const copilot = 1 - s.pilot, piece = s.held;
  assert.deepEqual([piece?.kind, piece?.seat], ['traffic', copilot], 'the traffic die falls, and it is the co-pilot who has to place it');
  await snap(desk.page, 'desk-synchronisation');
  await click(desk.seats[copilot], `die-${s.dice[copilot][0].id}`);
  assert.equal(await desk.seats[copilot].$eval('.lp-die--mine.is-picked', (n) => n.dataset.id), String(HELD), 'first the traffic die, then my own again');
  await act(copilot, { type: 'place', die: HELD, slot: Object.keys(SLOTS).find((slot) => ['coffee', 'radio'].includes(SLOTS[slot].kind) && !s.placed[slot] && accepts(s, copilot, slot, piece.value)), value: piece.value });
  assert.equal(s.held, null);
  done('two cards chosen together, two dice swapped, and a traffic die placed by the co-pilot');
  await desk.close();

  // 8. Every board and every card by hand, on three flights that have them all between them: two until everything there has been used, and the last one until it ends.
  for (const [flight, cards, seed, wanted, whole] of [['hnd-red', ['anticipation'], 5, ['again', 'intern', 'fuel']], ['osl-red', ['adaptation', 'mastery'], 4, ['flip', 'ice']], ['kef-black', ['control', 'adaptation'], 2, ['ice'], true]]) {
    desk = await open(`&seed=${seed}&lag=10&opts=${encodeURIComponent(JSON.stringify(optionsOf(flight)))}`);
    await desk.page.emulateMedia({ reducedMotion: 'reduce' });
    await listen(desk.seats);
    s = await merged(desk.seats);
    for (const seat of [1, 0]) for (const card of cards) await act(seat, { type: 'card', card });
    assert.deepEqual([...s.cards].sort(), [...cards].sort());
    const kinds = new Set(), each = (x) => { kinds.add(x.last.type === 'place' ? SLOTS[x.last.slot].kind : x.last.type); }, enough = () => !whole && wanted.every((kind) => kinds.has(kind));
    if (!whole) { // the first card right after the first roll
      s = await play(desk, { until: (x) => x.phase === 'place', each });
      await act(s.turn, { type: wanted[0], die: 0 }); each(s);
    }
    s = await play(desk, { until: (x) => x.held?.kind === 'intern' || enough(), each });
    if (s.held) { // the first number of the intern may be put aside, and is gone all the same
      const { seat, value } = s.held;
      await act(seat, { type: 'leave', die: HELD });
      assert.deepEqual([s.held, s.interns.includes(value), s.last.type], [null, false, 'leave']);
      s = await play(desk, { until: enough, each });
    }
    for (const kind of wanted) assert.ok(kinds.has(kind), `${flight}: ${kind} was used`);
    for (const frame of desk.seats) { if (s.over) await frame.waitForSelector('[data-testid="result"]', { timeout: 8000 }); assert.deepEqual((await frame.evaluate(() => window.heard)).filter((name) => name.includes('does not exist')), []); }
    await snap(desk.page, `desk-${flight}`);
    done(`${flight} by hand, ${s.last.n} actions: ${s.over?.reason ?? `into round ${s.round + 1}`} (${[...kinds].join(', ')})`);
    await desk.close();
  }

  // 9. Every ending, drawn by the real view on a page of its own: the last move, then the picture and the words.
  const full = { gear: [true, true, true], flaps: 4, brakes: 3, traffic: [0, 0, 0, 0, 0, 0, 0], pos: 6, round: 6, phase: 'place', rolled: [true, true], turn: 1, dice: [[], [{ id: 0, value: 3, n: 0 }]] };
  const put = (o) => Object.fromEntries(Object.entries(o).map(([slot, value], i) => [slot, { seat: seatOf({ pilot: 0 }, SLOTS[slot].role), die: 1 + (i % 3), value }]));
  const lined = put({ 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 });
  const ENDS = {
    Landed: [{ placed: lined }, 'axis-c'], 'Too far': [{ round: 4, placed: put({ 'engine-p': 6 }) }, 'engine-c'], Collision: [{ round: 3, pos: 3, traffic: [0, 0, 0, 2, 0, 1, 1], placed: put({ 'engine-p': 6 }) }, 'engine-c'],
    'Off course': [{ flight: 'hnd-green', traffic: [0, 0, 0, 0, 0, 0, 0, 0], round: 3, pos: 2, tilt: 1, placed: put({ 'engine-p': 6 }) }, 'engine-c'],
    'Rolled over': [{ round: 2, pos: 2, tilt: 2, placed: put({ 'axis-p': 1 }) }, 'axis-c'], 'Out of control': [{ round: 3, pos: 4, placed: put({ 'engine-p': 1, 'engine-c': 1, 'axis-p': 3 }) }, 'radio-c1'],
    'Engines out': [{ round: 3, pos: 4, placed: put({ 'axis-p': 3, 'engine-p': 1 }) }, 'axis-c'], 'Down too early': [{ round: 5, pos: 5, placed: lined }, 'axis-c'],
    'Too fast': [{ brakes: 2, placed: put({ 'engine-p': 2 }) }, 'engine-c'], 'Runway not clear': [{ traffic: [0, 0, 0, 0, 0, 0, 1], placed: lined }, 'axis-c'],
    'Slid away': [{ flight: 'osl-red', brakes: 3, fuel: 9, placed: lined }, 'axis-c'], 'Training not done': [{ flight: 'atl-green', interns: [4], placed: lined }, 'axis-c'],
    'Out of fuel': [{ flight: 'osl-green', round: 3, pos: 3, fuel: 5, placed: lined }, 'axis-c'], 'Time is up': [{ flight: 'pbh-red', round: 3, pos: 3, fuel: 9, deadline: 1000, placed: put({ 'engine-p': 1 }) }, null],
    'Belly landing': [{ gear: [true, false, true], placed: lined }, 'axis-c'], 'Hard landing': [{ flaps: 3, placed: lined }, 'axis-c'], 'Wing first': [{ tilt: 1, placed: lined }, 'axis-c'],
  };
  const solo = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }), stage = await solo.newPage();
  watch(stage);
  await stage.goto(`http://localhost:${PORT}/index.html`);
  await stage.evaluate(async () => {
    const url = (file) => new URL(`js/games/landing/${file}`, document.baseURI).href, link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url('style.css') });
    document.head.append(link);
    await new Promise((ok) => { link.onload = ok; });
    const { mount } = await import(url('view.js'));
    let game = null, root = null;
    const start = (seat, state, api) => {
      game?.destroy(); root?.remove();
      root = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;inset:48px 0 0' }));
      game = mount(root, { seat, other: 1 - seat, players: [{ name: 'Ana' }, { name: 'Ben' }], now: () => 0, sound() {}, dispatch() {}, onPlayers: () => () => {}, result() {}, ...api });
      game.update(state, { initial: true, pending: 0 });
    };
    window.show = (before, after) => new Promise((ok) => {
      start(0, before, { result: (r) => ok({ ...r, ending: root.firstChild.dataset.ending, turn: root.firstChild.dataset.turn }) });
      game.update(after, { initial: false, pending: 0 });
    });
    /** A minute that runs faster: what the clock says, and how often the page tells the host that it is over. */
    window.minute = async (state) => {
      const said = [], sent = [], ticks = [], node = () => root.querySelector('[data-testid="time"]'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      let now = 5000;
      start(0, state, { now: () => now, sound: (name) => ticks.push(name), dispatch: (a) => sent.push(a.type) });
      for (const at of [5000, 20400, 55100, 62300, 65000]) { now = at; await wait(320); said.push(`${node().textContent}${node().classList.contains('is-late') ? ' late' : ''}`); }
      await wait(600);
      return { said, ticks, sent: sent.length, only: [...new Set(sent)] };
    };
    window.rerollTwice = (before, after) => new Promise((ok) => {
      const sent = [], open = [], $ = (name) => root.querySelector(`[data-testid="${name}"]`), choosing = () => root.firstChild.dataset.choosing;
      start(1, before, { dispatch(a) { sent.push(a); setTimeout(() => game.update(after, { initial: false, pending: 0 }), 40); } });
      $('reroll').click(); setTimeout(() => { $('reroll').click(); open.push(choosing()); }, 160); // a double click opens the choice and leaves it open
      setTimeout(() => { $('reroll').click(); open.push(choosing()); $('reroll').click(); open.push(choosing()); }, 700); // a later one closes it and costs nothing
      setTimeout(() => { $('die-0').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); $('again').click(); setTimeout(() => $('again').click(), 120); }, 900);
      setTimeout(() => ok({ sent, open }), 1300);
    });
  });
  for (const [title, [changes, slot]] of Object.entries(ENDS)) {
    const flight = changes.flight ?? 'yul-green', empty = FLIGHTS[flight].spaces.map(() => 0), before = { ...setup({ seed: 'end', options: optionsOf(flight), startingSeat: 0 }), ...full, traffic: empty, pos: empty.length - 1, ...changes, last: { n: 50, type: 'setup' } };
    const after = slot ? reduce(before, { type: 'place', die: 0, slot, value: 3 }, { seat: 1, now: 0 }) : reduce(before, { type: 'time' }, { seat: 1, now: 1000 });
    const shown = await stage.evaluate(([a, b]) => window.show(a, b), [view(before, 0), view(after, 0)]);
    assert.deepEqual([shown.title, shown.tone, shown.ending, shown.turn], [title, title === 'Landed' ? 'win' : 'lose', after.over.reason, 'over']);
    assert.match(shown.subtitle, /^[A-Z][^.]+\.$/, 'one short sentence');
    await snap(stage, `end-${title.toLowerCase().replaceAll(' ', '-')}`, 200);
  }
  const rich = { ...setup({ seed: 'twice', options: {}, startingSeat: 0 }), phase: 'place', rolled: [true, true], rerolls: 2, dice: [[{ id: 0, value: 1, n: 0 }], [{ id: 0, value: 3, n: 0 }]], last: { n: 9, type: 'setup' } };
  const thrown = reduce(rich, { type: 'reroll', dice: [0] }, { seat: 1, now: 0 });
  assert.deepEqual([thrown.rerolls, thrown.asked], [1, 0]);
  assert.deepEqual(await stage.evaluate(([a, b]) => window.rerollTwice(a, b), [view(rich, 1), view(thrown, 1)]), { sent: [{ type: 'reroll', dice: [0] }], open: ['true', 'false', 'true'] }, 'looking at the choice costs nothing, and a double click costs one reroll, not two');
  const minute = { ...setup({ seed: 'minute', options: optionsOf('pbh-red'), startingSeat: 0 }), phase: 'place', cards: ['mastery', 'control'], rolled: [true, true], dice: [[{ id: 0, value: 1, n: 0 }], [{ id: 0, value: 3, n: 0 }]], deadline: 65000, last: { n: 9, type: 'setup' } };
  const ran = await stage.evaluate((s) => window.minute(s), view(minute, 0));
  assert.deepEqual([ran.said, ran.ticks, ran.only], [['60', '45', '10 late', '3 late', '0 late'], ['tick', 'tick'], ['time']], 'the clock counts down, ticks at the end, and says when the minute is over');
  assert.ok(ran.sent >= 2 && ran.sent <= 4, `it says so again until the host answers, but not all the time: ${ran.sent} times in a second`);
  done(`all ${Object.keys(ENDS).length} endings have their own picture and words; a double click costs one reroll`);
  await solo.close();

  // 10. A minute that nobody uses, on two real pages. One of them is loaded again in the middle and gets no second more. It runs on while the sizes are looked at.
  const late = await openPair({ width: 1280, height: 720, touch: false }, { query: `&seed=6&opts=${encodeURIComponent(JSON.stringify(optionsOf('pbh-red')))}` });
  let l = await play(late, { hands: () => false, until: (x) => x.phase === 'place' });
  const { deadline } = l, shows = () => Promise.all(late.seats.map((page) => page.$eval(id('time'), (n) => Number(n.textContent))));
  assert.ok(Math.abs(deadline - Date.now() - 60000) < 2500, 'a minute from the second roll on');
  await late.seats[0].evaluate(() => { const watch = setInterval(() => { if (window.__mp.state?.over) { window.overAt = Date.now(); clearInterval(watch); } }, 20); });
  await late.seats[1].reload();
  await late.seats[1].waitForSelector('.g-landing .lp-tray', { timeout: 15000 });
  l = await merged(late.seats, l.last.n);
  await checkScreen(l, late.seats);
  await pause(Math.max(0, deadline - 57500 - Date.now())); // the page was back in less than a second
  { const all = await shows(), left = Math.ceil((deadline - Date.now()) / 1000); assert.ok(l.deadline === deadline && left < 59 && all.every((n) => Math.abs(n - left) <= 1), `the same minute after a reload: ${all.join(' and ')}, ${left} s before its end`); }
  const minuteOver = async () => {
    await late.seats[0].waitForFunction(() => window.overAt, null, { timeout: 65000 });
    l = await merged(late.seats, l.last.n + 1);
    const took = (await late.seats[0].evaluate(() => window.overAt)) - deadline + 60000;
    assert.deepEqual([l.last.type, l.over], ['time', { won: false, reason: 'time' }]);
    assert.ok(took >= 60000 && took < 62500, `the round ends when the minute is over, not after ${took} ms`);
    for (const page of late.seats) assert.equal(await page.textContent('[data-testid="result-title"]', { timeout: 9000 }), 'Time is up');
    await checkScreen(l, late.seats);
    await late.close();
    return took;
  };

  // 11. Every size, checked at several moments: nothing on top of anything else, and no control ever moves. First the flight with the most on the strip, then every way in which the boards
  // lie beside each other. There the two pages share the sizes, because both have the same cockpit.
  const STAGES = [['hnd-green', true], ['hnd-red'], ['gig-red'], ['osl-red'], ['kef-black'], ['pbh-black'], ['atl-green']];
  for (const [which, [flight, whole]] of STAGES.entries()) for (const [touch, sizes] of [[false, [[1440, 900], [1280, 720], [717, 854], [637, 674]]], [true, [[390, 844], [360, 640], [360, 592], [844, 390], [1024, 768], [768, 1024]]]]) {
    const pair = await openPair({ width: sizes[0][0], height: sizes[0][1], touch }, { query: `&seed=4&opts=${encodeURIComponent(JSON.stringify(optionsOf(flight)))}` }), fixed = {}, crew = createCrew();
    const where = (pages) => Promise.all(pages.map((f) => f.$$eval('.lp-slot, .lp-tray, .lp-turn, .lp-reroll, .lp-ability, .lp-token', (all) => all.map((n) => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' '))));
    const everySize = async (when, t) => {
      await checkScreen(t, pair.seats);
      for (const f of pair.seats) await f.waitForFunction(() => { const { turn, awake } = document.querySelector('.g-landing').dataset; return turn !== 'me' || awake === 'true'; });
      const both = sizes.map(([width, height], i) => ({ width, height, label: `${width}x${height}`, pages: whole ? pair.seats : [pair.seats[(i + which) % 2]] }));
      for (const step of whole ? both.map((x) => [x]) : [0, 2, 4].map((k) => both.slice(k, k + 2))) await Promise.all(step.map(async ({ width, height, label, pages }) => {
        await Promise.all(pages.map(async (f) => {
          await f.setViewportSize({ width, height });
          // until the cockpit has followed: the frame around its windows is drawn for one size
          await f.waitForFunction(([w, h]) => { const all = document.querySelector('.g-landing'); return innerWidth === w && innerHeight === h && all.querySelector('.lp-glass svg').getAttribute('viewBox') === `0 0 ${all.clientWidth} ${all.clientHeight}`; }, [width, height]);
          await f.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
        }));
        await checkLayout(pages, { touch }, `${flight} ${label} ${when}`);
        if (!t.over && t.phase !== 'cards') { fixed[label] ??= await where(pages); assert.deepEqual(await where(pages), fixed[label], `${label} ${when}: no control ever moves`); }
        await snap(pages[0], `${flight}-${label}-${when.replaceAll(' ', '-')}`, 300);
      }));
    };
    let t = await merged(pair.seats);
    if (t.phase === 'cards') { t = await play(pair, { crew, hands: () => false, until: (x) => x.marks[0].length === FLIGHTS[flight].cards }); await everySize('while the cards are chosen', t); t = await play(pair, { crew, hands: () => false, until: (x) => x.phase === 'roll' }); }
    if (whole) await everySize('before the first roll', t);
    t = await play(pair, { crew, hands: () => false, until: (x) => x.phase === 'place' });
    await everySize('with all dice in hand', t);
    if (!whole) { // on to a fuller panel, or to a number of the intern in somebody's hand
      t = await play(pair, { crew, hands: () => false, until: (x) => (hasBoard(x, 'intern') ? x.held?.kind === 'intern' : x.round === 2 && x.phase === 'place' && x.dice.flat().length === 2) });
      if (!t.over) await everySize(t.held ? 'with a number to place' : 'in the third round', t);
      await pair.close();
      continue;
    }
    // While somebody chooses what to roll again, everything stays in its place.
    const chooser = pair.seats[1 - t.turn];
    await chooser.click(id('reroll'));
    await chooser.click(id('die-1'));
    for (const [width, height] of sizes) { await chooser.setViewportSize({ width, height }); await chooser.waitForTimeout(150); await checkLayout([chooser], { touch }, `${width}x${height} while choosing`); await snap(chooser, `${width}x${height}-choosing`, 200); }
    await chooser.click(id('reroll'));
    if (touch) { await cards(pair, t); await touchDrag(pair, t); }
    t = await play(pair, { crew, hands: () => false, until: (x) => x.round === 3 && x.phase === 'place' && x.dice.flat().length === 1 });
    await everySize('with a full panel', t);
    t = await play(pair, { crew, hands: () => false }); // to the end, however it comes
    for (const f of pair.seats) await f.waitForSelector('[data-testid="result"]', { timeout: 8000 });
    await everySize('at the end', t);
    await pair.close();
  }
  done(`ten screen sizes: the layout holds on ${STAGES.length} flights, from the choice of cards to the result`);
  done(`a minute that nobody uses ends the flight after ${(await minuteOver() / 1000).toFixed(1)} s, on both pages, reloaded or not`);

  assert.deepEqual(problems, []);
  console.log(`landing e2e passed in ${((Date.now() - started) / 1000).toFixed(0)} s`);
} finally {
  await browser.close();
  server.close();
}

/** A finger drags a die onto the coffee: the die floats above the fingertip, and that is where it lands. */
async function touchDrag(pair, state) {
  const page = pair.seats[state.turn], cdp = await pair.context.newCDPSession(page);
  await page.bringToFront(); await ready(page);
  const [x, y] = await centre(page, 'die-3'), [u, v] = await centre(page, 'slot-coffee-2'), n = state.last.n;
  const touch = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.length ? [{ x: at[0], y: at[1] }] : [] });
  await touch('touchStart', x, y);
  for (const k of [.3, .6, 1]) await touch('touchMove', x + (u - x) * k, y + (v + 34 - y) * k);
  await page.waitForSelector('.lp-slot.is-over[data-slot="coffee-2"]', { timeout: 4000 });
  await snap(page, 'finger', 0);
  await touch('touchEnd');
  const next = await merged(pair.seats, n + 1);
  assert.deepEqual([next.last.type, next.last.slot, next.last.die], ['place', 'coffee-2', 3]);
  await cdp.detach();
  return next;
}

/** A tap on a part of the cockpit that is no control opens its card, a finger that rests on a slot does too, and neither puts a die down. */
async function cards(pair, state) {
  const page = pair.seats[state.turn], cdp = await pair.context.newCDPSession(page), said = () => page.$eval(id('tip'), (n) => (n.hidden ? '' : n.textContent));
  await page.bringToFront(); await page.setViewportSize({ width: 390, height: 844 }); await ready(page);
  await page.tap('.lp-space[data-space="2"]');
  assert.match(await said(), /^Space 3.*A curve: we only fly on from there with the axis level, or one to the left\.$/);
  await snap(page, 'card-space', 0);
  await page.tap('.lp-space[data-space="0"]');
  assert.match(await said(), /^Our space.*the traffic die falls twice: it brings a plane 2 to 5 spaces ahead/);
  for (const [name, words] of [['axis', /^Axis/], ['speed', /^Engines.*Up to 4 we stay/], ['altitude', /^Altitude/]]) { await page.tap(id(name)); assert.match(await said(), words); }
  await page.tap(id('turn'));
  assert.equal(await said(), '', 'it goes with the next tap');
  const [x, y] = await centre(page, 'slot-coffee-1');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(700);
  assert.match(await said(), /^Coffee/);
  const inside = await page.$eval(id('tip'), (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
  assert.ok(inside, 'the card stays on the screen');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(200);
  assert.equal((await merged(pair.seats)).last.n, state.last.n, 'resting on a slot is not a move');
  await page.tap(id('turn'));
  await cdp.detach();
}
