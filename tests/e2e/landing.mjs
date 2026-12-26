// Flies whole games through the real cockpit on both seats: node tests/e2e/landing.mjs [--shots=dir] [--headed]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { FLIGHTS, LAST_ROUND, SLOTS, accepts, reduce, roleOf, seatOf, setup, view } from '../../js/games/landing/logic.js';
import { createCrew } from '../unit/landing-bot.mjs';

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
const click = (frame, testid) => frame.click(id(testid), { timeout: 5000 });
const ready = (frame) => frame.waitForSelector('.g-landing[data-awake="true"]', { timeout: 5000 });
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
  await ready(frame);
  const own = state.dice[seat].find((d) => d.id === action.die);
  if (dragging && own.value === action.value) return drag(desk.page.mouse, frame, action.die, `slot-${action.slot}`);
  await click(frame, `die-${action.die}`);
  for (let i = Math.abs(action.value - own.value); i > 0; i--) await click(frame, action.value > own.value ? 'more' : 'less');
  assert.equal(await frame.getAttribute(id(`die-${action.die}`), 'data-value'), String(action.value), 'coffee turns the die');
  return click(frame, `slot-${action.slot}`);
}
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
const NAME = '(?:You|Ana|Ben|Maximiliana-Bern)', KIND = '(?:Axis|Engines|Gear|Brakes|Flaps|Radio|Coffee)';
const ALLOWED = [/^\d+$/, /^[−+]$/, /^Roll$/, new RegExp(`^${KIND}$`), /^(?:Pilot|Co-pilot)$/, new RegExp(`^(?:Ana|Ben|${LONG.slice(0, 16)})$`), /^Your turn$/, new RegExp(`^(?:Ana's|Ben's|${LONG.slice(0, 16)}'s|Their) (?:turn|roll|choice)$`),
  /^(?:Roll again\?|Keep all|Roll \d again)$/, /^New planes? at \d(?:(?:, \d)* and \d)?$/, /^No planes left to come$/, /^(?:MONTRÉAL|HEATHROW|HANEDA)$/, /^Speed \d+$/, /^(?:Gear|Brakes|Flaps) \d of \d$/, new RegExp(`^${NAME} (?:rolled|rolled \\d again|kept all dice|used a reroll|made coffee|radioed [1-6]|put [1-6] on the (?:axis|engines))$`)];

async function checkScreen(state, seats) {
  for (const [seat, frame] of seats.entries()) {
    await frame.waitForFunction(() => !document.querySelector('.g-landing .lp-fx > :is(.lp-die, .lp-comer)'), null, { timeout: 9000 }); // the traffic dice have fallen, and their planes are there
    const seen = await frame.evaluate(() => {
      const root = document.querySelector('.g-landing'), $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], words = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ visibilityProperty: true }) && !n.parentElement.closest('.lp-dock, .lp-news')) words.push(n.data.trim());
      if ($('.lp-news').checkVisibility({ visibilityProperty: true })) words.push($('.lp-news').textContent); // one line, whatever it is made of
      return {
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
    const rolling = state.phase === 'roll', acts = (who) => (rolling ? !state.rolled[who] : state.asked !== null ? state.asked === who : state.turn === who), wait = acts(seat);
    assert.equal(seen.turn, state.over ? 'over' : wait ? 'me' : 'partner');
    assert.match(seen.legend, state.over ? /^$/ : state.asked === seat ? /^Roll again\?$/ : wait ? /^Your turn$/ : rolling ? /(?:'s|^Their) roll$/ : state.asked !== null ? /(?:'s|^Their) choice$/ : /(?:'s|^Their) turn$/);
    assert.deepEqual(seen.bright, state.over ? [] : ['pilot', 'copilot'].filter((role) => acts(seatOf(state, role))), 'the light is on the side of whoever has to act');
    assert.equal(seen.role, roleOf(state, seat));
    assert.deepEqual(seen.mine, state.dice[seat].map((d) => [d.id, d.value]).sort((a, b) => a[0] - b[0]));
    assert.equal(seen.choosing, state.asked === seat, 'only whoever is asked chooses');
    assert.equal(seen.picked, state.dice[seat].length && !seen.choosing ? 1 : 0, 'one of my dice is always raised');
    const { spaces } = FLIGHTS[state.flight], signs = (curve) => [-2, -1, 0, 1, 2].map((t) => (curve.includes(t) ? 'go' : 'no')).join(' '), fallen = rolling || state.speed === null ? state.arrivals.map((x) => x.value) : [];
    assert.deepEqual(seen.signs, spaces.map(({ dice }, i) => Array.from({ length: dice }, (_, k) => (i === state.pos ? fallen[k] ?? 0 : 0))), 'every traffic die is on the strip, with its number once it has fallen');
    assert.deepEqual(seen.curves, spaces.map(({ curve }) => (curve ? signs(curve) : '')));
    const here = state.round < LAST_ROUND ? spaces[state.pos].curve : null;
    assert.equal(seen.dial, here ? signs(here) : Array(5).fill('line').join(' '), 'the dial shows the curve we are in');
    assert.deepEqual(seen.theirs, state.dice[1 - seat].map(() => '0'), 'closed dice: as many as they hold, and no number anywhere');
    assert.deepEqual(seen.placed, Object.fromEntries(Object.entries(state.placed).map(([slot, d]) => [slot, d.value])));
    assert.deepEqual(seen.on, Object.entries(SLOTS).filter(([, s]) => (s.kind === 'gear' ? state.gear[s.step] : ['flaps', 'brakes'].includes(s.kind) && s.step < state[s.kind])).map(([slot]) => slot).sort());
    assert.deepEqual(seen.planes, state.traffic);
    assert.deepEqual(seen.numbers, [Math.max(-3, Math.min(3, state.tilt)), state.speed ?? '', state.coffee, state.round === LAST_ROUND ? 0 : `${LAST_ROUND - state.round}000`, state.rerolls].map(String));
    assert.equal(seen.roll, rolling && !state.rolled[seat] && !state.over);
    assert.ok(seen.overflow <= 0, `page scrolls by ${seen.overflow}px`);
    for (const w of seen.words) assert.ok(ALLOWED.some((r) => r.test(w)), `unexpected text in the cockpit: "${w}"`);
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
      compare([['altimeter', '.lp-ladder'], ['news', '.lp-news'], ['strip', '.lp-strip'], ['pilot side', '.lp-bank--pilot'], ['co-pilot side', '.lp-bank--copilot'], ['axis', '.lp-group--axis'], ['engines', '.lp-group--engine'], ['coffee', '.lp-group--coffee'], ['tray', '.lp-tray'], ['result', '.lp-dock .result']]
        .map(([n, q]) => [n, $(q)]).filter(([, n]) => shown(n)).map(([n, node]) => [n, box(node)]).filter(([, r]) => r.width && r.height));
      for (const n of root.querySelectorAll('.lp-space:not(.is-past)')) { // on the strip as well: number, traffic dice, planes, and the signs of a curve
        const i = [...n.parentElement.children].indexOf(n) - [...n.parentElement.children].filter((x) => x.classList.contains('is-past')).length, number = root.querySelectorAll('.lp-numbers span')[i], range = document.createRange(), parts = [];
        if (number?.textContent) { range.selectNodeContents(number); parts.push([`number ${i + 1}`, range.getBoundingClientRect()]); }
        for (const x of n.querySelectorAll('.lp-fall, .lp-plane, .lp-many:not(:empty)')) parts.push([`${x.getAttribute('class')} in space ${i + 1}`, box(x)]);
        const curve = n.querySelector('.lp-curve'); if (curve) { parts.push([`curve in space ${i + 1}`, box(curve)]); if (box(curve).height < 7) out.push(`the curve is only ${box(curve).height} px high`); }
        parts.forEach(([a, r], k) => { if (r.left < box(n).left - 1 || r.right > box(n).right + 1) out.push(`${a} leaves its space`); for (const [b, q] of parts.slice(k + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 3.5) out.push(`${a} overlaps ${b}`); });
      }
      compare([...root.querySelectorAll('.lp-slot, .lp-gauge, .lp-die--mine, .lp-coffee, .lp-choose, .lp-roll, .lp-reroll, .lp-dock button')].filter(shown).map((n) => [n.dataset.testid, box(n), n]));
      for (const bank of root.querySelectorAll('.lp-bank, .lp-tray')) for (const n of bank.querySelectorAll('.lp-slot, .lp-die, .lp-status, .lp-plate')) { const a = box(n), b = box(bank); if (a.left < b.left - 2 || a.right > b.right + 2 || a.bottom > b.bottom + 2) out.push(`${n.dataset.testid ?? n.className} leaves its plate`); }
      for (const n of root.querySelectorAll('.lp-plate, .lp-label, .lp-turn, .lp-plate__role, .lp-news')) if (shown(n) && n.scrollWidth > n.clientWidth + 1 && !n.querySelector('.lp-plate__name')) out.push(`${n.className} is cut off`);
      const size = (q, w, h) => { for (const n of root.querySelectorAll(q)) if (shown(n)) { const r = box(n); if (r.width < w || r.height < h) out.push(`${n.dataset.testid} is only ${Math.round(r.width)}×${Math.round(r.height)}`); } };
      if (touch) { size('.lp-slot', 42, 42); const die = low ? 40 : all.height < 560 ? 44 : 46; size('.lp-die--mine', die, die); size('.lp-coffee', 44, low ? 28 : 32); size('.lp-choose', 120, low ? 28 : 32); size('.lp-reroll', 44, 44); } else size('.lp-well', 36, 36);
      const legend = $('.lp-turn'), text = parseFloat(getComputedStyle(legend).fontSize), a = box(legend), b = box($('.lp-tray'));
      if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || a.width < b.width * .9) out.push('the legend is not set into the tray');
      if (text < (low || all.width < 560 ? 19 : 26)) out.push(`"${legend.textContent}" is written in ${text} px`);
      if (shown(legend) && Number(getComputedStyle(legend, '::before').opacity) !== Number(root.dataset.turn === 'me')) out.push(`"${legend.textContent}" has the wrong light`);
      const glass = box($('.lp-strip')).top - all.top;
      if (glass < (low || all.height < 560 ? 74 : $('.has-curves') ? 100 : 120)) out.push(`the window is only ${Math.round(glass)} px high`);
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
async function rollBoth(desk) { for (const frame of desk.seats) { await ready(frame); await click(frame, 'roll'); } const s = await merged(desk.seats, 2); await checkScreen(s, desk.seats); return s; }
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
  desk = await open('&seed=1&lag=10&opts={"flight":"lhr-green"}');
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
  const raised = s.dice[s.turn][0], wrong = Object.keys(SLOTS).filter((slot) => !accepts(s, s.turn, slot, raised.value));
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

  // 7. Every ending, drawn by the real view on a page of its own: the last move, then the picture and the words.
  const full = { gear: [true, true, true], flaps: 4, brakes: 3, traffic: [0, 0, 0, 0, 0, 0, 0], pos: 6, round: 6, phase: 'place', rolled: [true, true], turn: 1, dice: [[], [{ id: 0, value: 3, n: 0 }]] };
  const put = (o) => Object.fromEntries(Object.entries(o).map(([slot, value], i) => [slot, { seat: seatOf({ pilot: 0 }, SLOTS[slot].role), die: 1 + (i % 3), value }]));
  const lined = put({ 'axis-p': 3, 'engine-p': 1, 'engine-c': 1 });
  const ENDS = {
    Landed: [{ placed: lined }, 'axis-c'], 'Too far': [{ round: 4, placed: put({ 'engine-p': 6 }) }, 'engine-c'], Collision: [{ round: 3, pos: 3, traffic: [0, 0, 0, 2, 0, 1, 1], placed: put({ 'engine-p': 6 }) }, 'engine-c'],
    'Off course': [{ flight: 'hnd-green', traffic: [0, 0, 0, 0, 0, 0, 0, 0], round: 3, pos: 2, tilt: 1, placed: put({ 'engine-p': 6 }) }, 'engine-c'],
    'Rolled over': [{ round: 2, pos: 2, tilt: 2, placed: put({ 'axis-p': 1 }) }, 'axis-c'], 'Out of control': [{ round: 3, pos: 4, placed: put({ 'engine-p': 1, 'engine-c': 1, 'axis-p': 3 }) }, 'radio-c1'],
    'Engines out': [{ round: 3, pos: 4, placed: put({ 'axis-p': 3, 'engine-p': 1 }) }, 'axis-c'], 'Down too early': [{ round: 5, pos: 5, placed: lined }, 'axis-c'],
    'Too fast': [{ brakes: 2, placed: put({ 'engine-p': 2 }) }, 'engine-c'], 'Runway not clear': [{ traffic: [0, 0, 0, 0, 0, 0, 1], placed: lined }, 'axis-c'],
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
      game = mount(root, { seat, other: 1 - seat, players: [{ name: 'Ana' }, { name: 'Ben' }], sound() {}, dispatch() {}, onPlayers: () => () => {}, result() {}, ...api });
      game.update(state, { initial: true, pending: 0 });
    };
    window.show = (before, after) => new Promise((ok) => {
      start(0, before, { result: (r) => ok({ ...r, ending: root.firstChild.dataset.ending, turn: root.firstChild.dataset.turn }) });
      game.update(after, { initial: false, pending: 0 });
    });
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
    const before = { ...setup({ seed: 'end', options: {}, startingSeat: 0 }), ...full, ...changes, last: { n: 50, type: 'setup' } };
    const after = reduce(before, { type: 'place', die: 0, slot, value: 3 }, { seat: 1, now: 0 });
    const shown = await stage.evaluate(([a, b]) => window.show(a, b), [view(before, 0), view(after, 0)]);
    assert.deepEqual([shown.title, shown.tone, shown.ending, shown.turn], [title, title === 'Landed' ? 'win' : 'lose', after.over.reason, 'over']);
    assert.match(shown.subtitle, /^[A-Z][^.]+\.$/, 'one short sentence');
    await snap(stage, `end-${title.toLowerCase().replaceAll(' ', '-')}`, 200);
  }
  const rich = { ...setup({ seed: 'twice', options: {}, startingSeat: 0 }), phase: 'place', rolled: [true, true], rerolls: 2, dice: [[{ id: 0, value: 1, n: 0 }], [{ id: 0, value: 3, n: 0 }]], last: { n: 9, type: 'setup' } };
  const thrown = reduce(rich, { type: 'reroll', dice: [0] }, { seat: 1, now: 0 });
  assert.deepEqual([thrown.rerolls, thrown.asked], [1, 0]);
  assert.deepEqual(await stage.evaluate(([a, b]) => window.rerollTwice(a, b), [view(rich, 1), view(thrown, 1)]), { sent: [{ type: 'reroll', dice: [0] }], open: ['true', 'false', 'true'] }, 'looking at the choice costs nothing, and a double click costs one reroll, not two');
  done(`all ${Object.keys(ENDS).length} endings have their own picture and words; a double click costs one reroll`);
  await solo.close();

  // 8. Every size, checked at four moments of one flight: nothing on top of anything else, and no control ever moves.
  for (const [touch, sizes] of [[false, [[1440, 900], [1280, 720], [717, 854], [637, 674]]], [true, [[390, 844], [360, 640], [360, 592], [844, 390]]]]) {
    const pair = await openPair({ width: sizes[0][0], height: sizes[0][1], touch }, { query: `&seed=4&opts=${encodeURIComponent('{"flight":"hnd-green"}')}` }), fixed = {}, crew = createCrew();
    const where = () => Promise.all(pair.seats.map((f) => f.$$eval('.lp-slot, .lp-tray, .lp-turn, .lp-reroll', (all) => all.map((n) => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' '))));
    const everySize = async (when, t) => {
      await checkScreen(t, pair.seats);
      for (const f of pair.seats) await f.waitForFunction(() => { const { turn, awake } = document.querySelector('.g-landing').dataset; return turn !== 'me' || awake === 'true'; });
      for (const [width, height] of sizes) {
        const label = `${width}x${height}`;
        await Promise.all(pair.seats.map(async (f) => {
          await f.setViewportSize({ width, height });
          // until the cockpit has followed: the frame around its windows is drawn for one size
          await f.waitForFunction(([w, h]) => { const all = document.querySelector('.g-landing'); return innerWidth === w && innerHeight === h && all.querySelector('.lp-glass svg').getAttribute('viewBox') === `0 0 ${all.clientWidth} ${all.clientHeight}`; }, [width, height]);
          await f.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
        }));
        await checkLayout(pair.seats, { touch }, `${label} ${when}`);
        if (!t.over) { fixed[label] ??= await where(); assert.deepEqual(await where(), fixed[label], `${label} ${when}: no control ever moves`); }
        await snap(pair.page, `${label}-${when.replaceAll(' ', '-')}`, 300);
      }
    };
    await everySize('before the first roll', await merged(pair.seats));
    let t = await play(pair, { crew, hands: () => false, until: (x) => x.phase === 'place' });
    await everySize('with all dice in hand', t);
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
  done('eight screen sizes: the layout holds from the first roll to the result, on the flight with the most on the strip');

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
