// Hanabi for three and four, played through the real UI on every seat.   node tests/e2e/hanabi-four.mjs [part ...] [--shots=dir] [--headed]
//   --brief ends the games in real rooms as soon as whoever left is back
//   three      three in real rooms with the mouse: somebody closes their page when it is their turn, the others go on without them, and they come back
//   four       four in real rooms with the mouse: the one whose page runs the game closes it, and comes back
//   phones     four phones of 360 x 640 with taps
//   bench      whole games without a room (pages/hanabi.html), up to 25 points, to the last round and to the third fuse
//   moves      every hint one can give, choosing and taking back, and clicks that must do nothing
//   keys       only the keyboard
//   calm       reduced motion: nothing moves, and everything is there at once
//   sizes      every table on every screen: nothing overlaps, sticks out, scrolls or is too small
//   hostile    anything the host could send
// The game for two has its own tests in hanabi.mjs.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { createRng } from '../../js/core/rng.js';
import { COPIES, RANKS, SUITS, away, maxScore, reduce, score, setup, touched, view } from '../../js/games/hanabi/logic.js';
import { botAction } from './hanabi-bot.mjs';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const problems = [], started = Date.now();
let latest = null; // the page that is open: its picture is kept when something goes wrong
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => console.log(`ok  ${text}  (${Math.round((Date.now() - started) / 1000)} s)`);
const until = async (what, fn, ms = 12000) => { for (const end = Date.now() + ms; ;) { const x = await fn(); if (x) return x; if (Date.now() > end) throw new Error(`never happened: ${what}`); await pause(20); } };

function watch(page) {
  latest = page;
  page.on('pageerror', (e) => problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

// ---------------------------------------------------------------- a table: the same tools for real rooms and for the bench

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];

/** Real rooms, side by side in the harness. */
async function rooms({ seats = 3, phone = false, seed = '5', lag = 0 } = {}) {
  const context = await browser.newContext({ viewport: { width: phone ? seats * 380 : 1920, height: phone ? 700 : 1440 }, hasTouch: phone }), page = await context.newPage();
  watch(page);
  const url = `${base}dev/harness.html?game=hanabi&seed=${seed}&lag=${lag}&seats=${seats}${phone ? '&phone=1' : ''}`;
  for (let i = 0; ; i++) { // on a busy computer the first page can be the last one that is ready, and then the harness starts nothing
    await page.goto(url);
    try { await page.frameLocator('#guest').locator('.g-hanabi .hb-card').first().waitFor({ timeout: 15000 }); break; } catch (e) { if (i > 1) throw e; console.log('    the harness did not start the game, once more'); }
  }
  const all = [];
  for (const id of ['host', 'guest', 'third', 'fourth'].slice(0, seats)) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    all.push({ frame, root: frame.locator('.g-hanabi'), state: () => frame.evaluate(() => window.__mp?.state ?? null).catch(() => null) });
  }
  for (const s of all) await s.root.locator('.hb-card').first().waitFor({ timeout: 25000 });
  const g = { page, seats: [...all], names: NAMES, tap: phone, close: () => context.close() }, button = (seat, k) => page.locator('#pages button').nth(seat * 2 + k).click();
  /** Somebody closes their page, and opens it again later. */
  g.leave = async (seat) => { g.seats[seat] = null; await button(seat, 1); };
  g.enter = async (seat) => { await button(seat, 0); await all[seat].root.locator('.hb-card').first().waitFor({ timeout: 25000 }); g.seats[seat] = all[seat]; };
  return g;
}

/** Without a room: the real rules between any number of views on one page. `show`: whose screens are there. */
async function bench({ seats = 4, show = null, width = 1280, height = 672, box = null, touch = false, calm = false, names = 'Ana,Ben,Cem,Maximiliana', query = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: calm ? 'reduce' : 'no-preference' }), page = await context.newPage(), who = show ?? Array.from({ length: seats }, (_, i) => i);
  watch(page);
  await page.goto(`${base}tests/e2e/pages/hanabi.html?seats=${seats}&show=${who.join()}&names=${encodeURIComponent(names)}${box ? `&box=${box.join('x')}` : ''}${query}`);
  await page.waitForFunction(() => window.bench);
  const all = Object.fromEntries(who.map((seat, i) => [seat, { frame: page, root: page.locator('.game-root').nth(i).locator('.g-hanabi'), state: () => page.evaluate((seat) => bench.game.logic.view(bench.state, seat), seat) }]));
  return { page, seats: Array.from({ length: seats }, (_, i) => all[i] ?? null), names: names.split(','), tap: touch, bench: true, close: () => context.close() };
}
const load = async (g, state, initial = true) => { await g.page.evaluate(([s, i]) => bench.load(s, i), [state, initial]); await pause(340); }; // my controls wake up

const at = (g, seat, id) => g.seats[seat].root.locator(`[data-testid="${id}"]`);
const press = (g, seat, id) => (g.tap ? at(g, seat, id).tap({ timeout: 6000 }) : at(g, seat, id).click({ timeout: 6000 }));
/** Presses even what says that it cannot be used. */
const poke = (g, seat, id) => (g.tap ? at(g, seat, id).tap({ timeout: 6000, force: true }) : at(g, seat, id).click({ timeout: 6000, force: true }));
/** Chooses a card, also if it already is the chosen one. */
const pick = async (g, seat, id) => { if ((await at(g, seat, `card-${id}`).getAttribute('aria-pressed')) !== 'true') await press(g, seat, `card-${id}`); };
const present = (g) => g.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
/** What everybody sees, once everybody has seen action `n`. */
const views = (g, n = 0) => until(`everybody has seen action ${n}`, async () => { const all = await Promise.all(g.seats.map((s) => s?.state())); return present(g).every((i) => all[i] && all[i].last.n >= n && all[i].last.n === all[present(g)[0]].last.n) && all; });
/** All hands open, for the bot: everybody sees the others', so any two of them see all. */
const merged = (all) => { const seen = all.filter(Boolean); return { ...seen[0], deck: Array(seen[0].deck).fill({}), hands: seen[0].hands.map((_, s) => seen.find((v) => v.seat !== s || v.over).hands[s]) }; };
const snap = async (g, name) => { if (shots) { await pause(900); await g.page.screenshot({ path: `${shots}/${name}.png` }); } };

const act = (s, a) => reduce(s, a, { seat: s.turn, now: 0 });
/** People who talk: about every other turn is a hint for somebody, by colour or by number. */
function chatty(s, random) {
  if (s.clues > 1 && random.next() < 0.5) {
    const to = random.pick(s.hands.map((_, i) => i).filter((i) => i !== s.turn && s.hands[i].length)), c = random.pick(s.hands[to]);
    return random.next() < 0.5 ? { type: 'clue', kind: 'colour', value: c.suit, to } : { type: 'clue', kind: 'rank', value: c.rank, to };
  }
  return botAction(s);
}

/** Every move is two clicks: a card, then what to do with it. */
async function move(g, action, s) {
  const seat = s.turn;
  if (action.type === 'clue') {
    const c = s.hands[action.to].find((x) => (action.kind === 'colour' ? x.suit : x.rank) === action.value);
    await press(g, seat, `card-${c.id}`); await press(g, seat, `tell-${action.kind}`);
  } else { await press(g, seat, `card-${action.card}`); await press(g, seat, action.type); }
}

// ---------------------------------------------------------------- is everything on the screen that is in the state?

/** The complete vocabulary of the table. Anything else would be advice, a caption or a note. */
const NAME = '(?:You|Ana|Ben|Cem|Dia|Maximiliana)', CARD = `(?:${SUITS.join('|')}) [1-5]`;
const NEWS = new RegExp(`^(?:${NAME} (?:told (?:you|${NAME}) (?:${SUITS.join('|')}|[1-5])|(?:played|misplayed|discarded) ${CARD}|left|(?:is|are) back)(?: · last round)?)?$`);
const WORDS = [/^\d$/, /^\d\d$/, /^of$/, /^score$/, /^(?:clue|fuse|misplay|card)s?$/, /^· last round$/, /^History$/, /^Your hand$/, new RegExp(`^${NAME}$`), /^(?:Your|Last) turn$/, /^(?:their|last) turn$/, /^away$/,
  new RegExp(`^told (?:you|${NAME})$`), /^(?:played|misplayed|discarded)$/, /^Play$/, /^Discard$/, /^Your card$/, new RegExp(`^Tell ${NAME}$`), /^(?:Red|Yellow|Green|Blue|White)$/, /^\d cards?$/,
  /^Choose a card: theirs to hint, yours to play or discard$/, NEWS];

/** What somebody has been told since their last turn. */
function glowing(v, seat) {
  const out = [];
  for (const e of [...v.log].reverse()) { if (e.type === 'clue' && e.to === seat) out.push(...e.cards); if (e.seat === seat && !['away', 'back'].includes(e.type)) break; }
  return v.over ? [] : [...new Set(out)].sort((a, b) => a - b);
}

async function checkScreen(g, seat, v, { chosen = null } = {}) {
  const label = `seat ${seat} after ${v.last.n} (${v.last.type})`, n = v.hands.length, others = Array.from({ length: n - 1 }, (_, i) => (seat + 1 + i) % n), mine = !v.over && v.turn === seat;
  const seen = await g.seats[seat].root.evaluate((r) => {
    for (const a of r.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.finish(); // a lantern takes a moment to go out
    const $ = (q, k = r) => [...k.querySelectorAll(q)], one = (q, k = r) => k.querySelector(q), text = (id) => one(`[data-testid="${id}"]`)?.textContent ?? null;
    const suit = (k) => k?.className.match(/suit-(\w+)/)?.[1] ?? null, lit = (lamp) => Number(getComputedStyle(one('.lit', lamp)).opacity) > 0.5;
    const words = [], walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let k; (k = walk.nextNode());) if (k.data.trim() && k.parentElement.checkVisibility({ visibilityProperty: true }) && !k.parentElement.closest('.hb-dock, .hb-fx, .hb-face, .hb-told, .hb-chip')) words.push(k.data.trim());
    const hand = (box) => $('.hb-card', box).map((k) => { const face = one('.hb-face', k), told = one('.hb-told', k); return {
      id: Number(k.dataset.cardId), suit: suit(face), rank: Number(one('.hb-rank', face)?.textContent) || null, back: face.classList.contains('hb-back'), glows: k.classList.contains('is-told'), chosen: k.getAttribute('aria-pressed') === 'true',
      told: told && { suit: suit(one('i', told)), rank: Number(one('b', told)?.textContent) || null } }; });
    const box = r.getBoundingClientRect(), low = Math.max(...$('.hb-layout :not(.hb-light, svg *)').map((k) => k.getBoundingClientRect().bottom));
    return {
      numbers: ['score', 'max-score', 'clues', 'deck'].map(text), fuses: text('fuses') ?? text('misplays'), words, turn: r.dataset.turn, seats: r.dataset.seats, news: text('news'), say: one('.hb-lamp--mine .hb-turn').textContent,
      order: $('.hb-seat').map((k) => Number(k.dataset.testid.slice(5))),
      others: $('.hb-seat').map((k) => ({ name: one('.hb-turn', k).textContent, lit: lit(one('.hb-lamp', k)), on: k.classList.contains('is-on'), gone: k.classList.contains('is-gone'),
        did: one('.hb-did', k).textContent, chip: suit(one('.hb-chip', k)), hand: hand(k) })),
      mine: hand(one('.hb-zone--mine')), mineLit: lit(one('.hb-lamp--mine')),
      tracker: $('.hb-tally').map((t) => [...t.children].map((boxes) => [...boxes.children].map((k) => k.textContent + (k.matches('.is-used') ? ' used' : '')))),
      bar: { about: one('.hb-bar').dataset.about, there: one('.hb-bar').checkVisibility(), buttons: $('.hb-bar button').filter((k) => k.checkVisibility()).map((k) => [k.dataset.testid, k.getAttribute('aria-disabled')]) },
      sticks: Math.max(document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth, r.scrollLeft, r.scrollTop, Math.floor(low - box.bottom)),
    };
  });
  assert.equal(seen.seats, String(n), label);
  if (!v.over) assert.ok(v.hands[seat].every((c) => !('suit' in c) && !('rank' in c)), `${label}: my own cards are not in my page`);
  assert.deepEqual(seen.numbers, [v.score, v.max, v.clues, v.deck].map(String), label);
  assert.equal(seen.fuses, String(v.fuseLimit === null ? v.strikes : Math.max(0, v.fuseLimit - v.strikes)), label);
  assert.equal(seen.turn, v.over ? 'over' : mine ? 'me' : 'partner', label);
  assert.deepEqual([seen.say, seen.mineLit], [mine ? (v.final ? 'Last turn' : 'Your turn') : '', mine], `${label}: my lantern`);
  assert.deepEqual(seen.order, others, `${label}: the next one to play is first`);
  const know = ({ suit, rank }) => ({ suit, rank });
  others.forEach((s, i) => {
    const o = seen.others[i], on = !v.over && v.turn === s, e = v.log.findLast((x) => x.seat === s && ['clue', 'play', 'discard'].includes(x.type)), glow = glowing(v, s), name = (x) => (x === seat ? 'you' : g.names[x]);
    assert.deepEqual([o.name, o.on, o.lit, o.gone], [g.names[s], on, on, !!v.away[s]], `${label}: the lantern of ${s}`);
    const did = !e ? '' : e.type === 'clue' ? `told ${name(e.to)}${e.kind === 'rank' ? e.value : ''}` : `${e.type === 'discard' ? 'discarded' : e.ok ? 'played' : 'misplayed'}${e.card.rank}`;
    assert.equal(o.did, v.away[s] ? 'away' : on ? (v.final ? 'last turn' : 'their turn') : did, `${label}: what ${s} did last`);
    if (!v.away[s] && !on && e) assert.equal(o.chip, e.type === 'clue' ? (e.kind === 'colour' ? e.value : null) : e.card.suit, `${label}: with its colour`);
    assert.deepEqual(o.hand, v.hands[s].map((c) => ({ id: c.id, suit: c.suit, rank: c.rank, back: false, glows: glow.includes(c.id), chosen: c.id === chosen, told: know(c.know) })), `${label}: the hand of ${s}, and what they were told`);
  });
  const glow = glowing(v, seat);
  assert.deepEqual(seen.mine, v.hands[seat].map((c) => { const face = v.over ? c : c.know; return { id: c.id, ...know(face), back: !v.over && !(face.suit && face.rank), glows: glow.includes(c.id), chosen: c.id === chosen, told: null }; }), `${label}: my cards show what I was told and nothing else`);
  assert.equal(seen.news, (() => {
    const e = v.last, who = e.seat === seat ? 'You' : g.names[e.seat], what = { clue: () => `told ${e.to === seat ? 'you' : g.names[e.to]} ${e.value}`, play: () => `${e.ok ? 'played' : 'misplayed'} ${e.card.suit} ${e.card.rank}`, discard: () => `discarded ${e.card.suit} ${e.card.rank}`,
      away: () => 'left', back: () => (e.seat === seat ? 'are back' : 'is back') }[e.type];
    return what ? `${who} ${what()}${v.final?.length === n && !v.over ? ' · last round' : ''}` : '';
  })(), label);
  const used = (suit, rank) => v.discard.filter((c) => c.suit === suit && c.rank === rank).length + (rank <= v.fireworks[suit] ? 1 : 0);
  assert.deepEqual(seen.tracker, SUITS.map((suit) => RANKS.map((r) => Array.from({ length: COPIES[r] }, (_, k) => r + (k < used(suit, r) ? ' used' : '')))), label);
  if (chosen === null) assert.deepEqual([seen.bar.about, seen.bar.there, seen.bar.buttons], ['nothing', !v.over, []], `${label}: nothing is half chosen`);
  assert.ok(seen.sticks <= 0, `${label}: the table is ${seen.sticks} px too large for the page`);
  for (const w of seen.words) assert.ok(WORDS.some((x) => x.test(w)), `${label}: unexpected text on the table: "${w}"`);
}

// ---------------------------------------------------------------- does it fit?

/**
 * Nothing overlaps, nothing sticks out, and fingers have room. The sizes are what one can read and hit on a phone of 360 x 640; `tight` makes all of them
 * a little smaller, for the short time in which the room says that somebody has gone.
 */
const layout = (root, { touch = false, tight = 1 } = {}) => root.evaluate((r, { touch, tight }) => {
  for (const a of r.getAnimations({ subtree: true })) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish(); // cards still sliding into place
  const out = [], all = r.getBoundingClientRect(), $ = (q, k = r) => [...k.querySelectorAll(q)], one = (q, k = r) => k.querySelector(q), rect = (k) => k.getBoundingClientRect(), seen = (k) => k?.checkVisibility() && rect(k).width > 0 && rect(k).height > 0;
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1, round = (b) => `${Math.round(b.width)} x ${Math.round(b.height)}`;
  const small = all.width < 560 || all.height <= 480;
  const boxes = [...$('.hb-seat').flatMap((k) => [[`lantern of ${k.dataset.testid}`, one('.hb-lamp', k)], [`last move of ${k.dataset.testid}`, one('.hb-did', k)], [`hand of ${k.dataset.testid}`, one('.hb-hand', k)]]),
    ['stats', one('.hb-stats')], ['sky', one('.hb-sky')], ['news', one('.hb-news')], ['my name', one('.hb-zone--mine .hb-who')], ['history', one('.hb-history-btn')], ['my hand', one('.hb-zone--mine .hb-hand')], ['my lantern', one('.hb-lamp--mine')],
    ['bar', one('.hb-bar')], ['result', one('.hb-dock > *')]].filter(([, k]) => seen(k)).map(([n, k]) => [n, rect(k)]);
  boxes.forEach(([n, a], i) => {
    if (a.left < all.left - 1 || a.right > all.right + 1 || a.top < all.top - 1 || a.bottom > all.bottom + 1) out.push(`${n} sticks out`);
    for (const [m, b] of boxes.slice(i + 1)) if (hit(a, b)) out.push(`${n} overlaps ${m}`);
  });
  const inside = (what, a, b, slack = 1) => { if (a.left < b.left - slack || a.right > b.right + slack || a.top < b.top - slack || a.bottom > b.bottom + slack) out.push(`${what} leaves its place`); };
  for (const seat of $('.hb-seat')) {
    const cards = $('.hb-card', seat);
    cards.forEach((k, i) => {
      const face = rect(one('.hb-face', k)), rank = one('.hb-face .hb-rank', k), sign = one('.hb-face > .hb-sym', k), told = one('.hb-told', k), size = parseFloat(getComputedStyle(rank).fontSize);
      if (face.width < 44 * tight || face.height < 44 * tight) out.push(`a card of ${seat.dataset.testid} is only ${round(face)}`);
      if (size < 22 * tight) out.push(`the number on a card of ${seat.dataset.testid} is only ${size} px`);
      if (rect(sign).width < 12 * tight) out.push(`the sign on a card of ${seat.dataset.testid} is only ${round(rect(sign))}`);
      const range = document.createRange(); range.selectNodeContents(rank);
      const number = range.getBoundingClientRect(), glyph = { left: number.left, right: number.right, top: number.top + number.height * .16, bottom: number.bottom - number.height * .16 };
      if (hit(glyph, rect(sign))) out.push(`number and sign of a card of ${seat.dataset.testid} overlap`);
      if (i && hit(rect(cards[i - 1]), rect(k))) out.push(`cards of ${seat.dataset.testid} overlap`);
      if (seen(told)) {
        for (const x of $('i, b', told)) inside('what somebody was told', rect(x), rect(k), 3);
        const digit = one('b', told), sym = one('svg', told);
        if (digit && parseFloat(getComputedStyle(digit).fontSize) < 13 * tight) out.push(`what somebody was told is only ${getComputedStyle(digit).fontSize}`);
        if (sym && rect(sym).width < 12 * tight) out.push(`the colour somebody was told is only ${round(rect(sym))}`);
      }
    });
    const lamp = one('.hb-lamp', seat), who = one('.hb-turn', lamp), size = parseFloat(getComputedStyle(who).fontSize);
    if (size < 10.4 * tight) out.push(`the name on ${lamp.dataset.testid} is only ${size} px`);
    if (who.textContent.length < 9 && who.scrollWidth > who.clientWidth) out.push(`"${who.textContent}" is cut off on ${lamp.dataset.testid}`);
    for (const word of $('.hb-did__word', seat)) { if (word.textContent.length < 13 && word.scrollWidth > word.clientWidth + 1) out.push(`"${word.textContent}" is cut off`); if (parseFloat(getComputedStyle(word).fontSize) < 11 * tight) out.push(`"${word.textContent}" is too small`); }
    if (rect(one('.hb-did', seat)).bottom > rect(seat).bottom + 1) out.push(`what ${seat.dataset.testid} did last leaves their row`);
  }
  const mine = $('.hb-zone--mine .hb-card');
  mine.forEach((k, i) => { const b = rect(one('.hb-face', k)); if (b.width < 38 * tight || b.height < 44 * tight) out.push(`my card is only ${round(b)}`); if (i && hit(rect(mine[i - 1]), b)) out.push('my cards overlap'); });
  const buttons = $('.hb-bar button').filter(seen);
  buttons.forEach((k, i) => {
    const b = rect(k);
    if (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1) out.push(`${k.dataset.testid} is too narrow for its label`);
    if (touch && (b.height < 43.5 * tight || b.width < 80)) out.push(`${k.dataset.testid} is only ${round(b)}`);
    if (i && b.left < rect(buttons[i - 1]).right + 5 && b.top < rect(buttons[i - 1]).bottom + 5) out.push('the two buttons are too close');
  });
  const about = one('.hb-bar__about');
  if (seen(about) && one('.hb-bar').dataset.about === 'nothing' && (about.scrollHeight > about.clientHeight + 1 || rect(about).bottom > rect(one('.hb-bar')).bottom + 1)) out.push('the bar has no room for its words');
  if (one('.hb-news').scrollWidth > one('.hb-news').clientWidth + 1) out.push(`the news are cut off: ${one('.hb-news').textContent}`);
  for (const k of $('.hb-fw__burst')) { const b = rect(k); if (Math.min(b.width, b.height) < 36 * tight) out.push(`a firework is only ${round(b)}`); }
  const cells = $('.hb-tally i').map(rect).filter((b) => b.width < 7 * tight || b.height < 11 * tight);
  if (cells.length && !(r.dataset.turn === 'over' && all.height <= 310 && !seen(one('.hb-tally')))) out.push(`boxes of the tracker are tiny: ${round(cells[0])}`); // it makes room for the result on the lowest screens
  if (r.dataset.turn === 'me') {
    const words = one('.hb-lamp--mine .hb-turn'), size = parseFloat(getComputedStyle(words).fontSize), range = document.createRange(); range.selectNodeContents(words);
    if (size < (small ? 19 : 26) * tight) out.push(`"${words.textContent}" is only ${size} px`);
    if (range.getBoundingClientRect().width > rect(one('.hb-lamp--mine')).width * 0.96) out.push(`"${words.textContent}" is wider than my lantern`);
  }
  for (const k of [document.scrollingElement, r]) if (k.scrollHeight > k.clientHeight + 1 && k !== r || k.scrollTop || k.scrollLeft) out.push('something can be scrolled');
  return [...new Set(out)];
}, { touch, tight });

// ---------------------------------------------------------------- whole games

/** Plays on through the UI until it is over or `stop` says so. Every screen is compared with the state after every move. */
async function play(g, random, { stop = () => false, each = null, choose = chatty } = {}) {
  let all = await views(g), v = all.find(Boolean);
  while (!v.over && !stop(v)) {
    const s = merged(all), action = choose(s, random);
    await until(`${g.names[s.turn]} can move`, async () => (await at(g, s.turn, 'bar').getAttribute('data-about')) !== null && g.seats[s.turn].root.evaluate((r) => r.dataset.turn === 'me'));
    await move(g, action, s);
    all = await views(g, v.last.n + 1); v = all.find(Boolean);
    assert.equal(v.last.n, s.last.n + 1, 'two clicks are one move');
    assert.deepEqual([v.last.type, v.last.kind, v.last.value, v.last.to, v.last.card?.id], [action.type, action.kind, action.value, action.to, action.card], 'and exactly this one');
    await pause(60);
    for (const seat of present(g)) await checkScreen(g, seat, all[seat]);
    await each?.(v, all);
  }
  return all;
}

/** Somebody closes their page, the others go on without them, and they come back. */
async function crowd(g, label, { who, random, touch = false }) {
  await play(g, random, { stop: (v) => v.last.n > 7 && v.turn === who });
  await snap(g, `${label}-8`);
  const before = merged(await views(g));
  await g.leave(who);
  const frames = present(g).map((i) => g.seats[i].frame);
  await until('the others hear that somebody has gone', async () => (await Promise.all(frames.map((f) => f.locator('[data-testid="partner-away"]').isVisible()))).every(Boolean), 40000);
  await pause(500);
  for (const seat of present(g)) assert.deepEqual(await layout(g.seats[seat].root, { touch, tight: 0.86 }), [], `${label}: seat ${seat} under the message that ${g.names[who]} has gone`);
  await snap(g, `${label}-gone`);
  await until('they may go on without them', () => frames[0].locator('[data-testid="go-on"]').isVisible(), 40000);
  await frames[0].locator('[data-testid="go-on"]').click();
  let all = await until('the game goes on', async () => { const x = await Promise.all(g.seats.map((s) => s?.state())); return present(g).every((i) => x[i]?.away?.[who]) && x; });
  const after = merged(all);
  assert.deepEqual([after.hands, after.clues, after.strikes, after.score, after.deck.length], [before.hands, before.clues, before.strikes, before.score, before.deck.length], 'nobody has lost anything');
  assert.notEqual(after.turn, who);
  await play(g, random, { stop: (v) => v.last.n > before.last.n + 8 });
  await snap(g, `${label}-without`);
  await g.enter(who);
  all = await until(`${g.names[who]} is back in the game`, async () => { const x = await Promise.all(g.seats.map((s) => s?.state())); return x.every((v) => v && !v.away[who] && v.last.n === x[0].last.n) && x; }, 30000);
  await pause(400);
  for (const seat of present(g)) await checkScreen(g, seat, all[seat]);
  say(`${label}: ${g.names[who]} was gone for 9 moves and is back`);
  if (flag('brief')) return;
  all = await play(g, random);
  await pause(300);
  const v = all[0], end = { fuses: 'Out of fuses', perfect: 'Perfect show' }[v.over.reason] ?? `${v.over.score} of ${v.over.max}`;
  for (const seat of present(g)) await g.seats[seat].frame.locator('[data-testid="result"]').filter({ hasText: end }).waitFor({ timeout: 9000 });
  await pause(900);
  for (const seat of present(g)) assert.deepEqual(await layout(g.seats[seat].root, { touch }), [], `${label}: seat ${seat} at the end`);
  await snap(g, `${label}-end`);
  say(`${label}: a whole game of ${v.last.n} moves, ${end}`);
  await g.seats[1].frame.locator('[data-testid="result"] [data-testid="play-again"]').click();
  await until('a new game', async () => { const x = await Promise.all(g.seats.map((s) => s.state())); return x.every((v) => v && !v.over && v.last.n === 0); });
  await play(g, random, { stop: (v) => v.last.n > 3 });
  say(`${label}: played again`);
}

const parts = {
  async three() { const g = await rooms({ seats: 3, lag: 80 }); await crowd(g, 'three', { who: 2, random: createRng('three') }); await g.close(); },
  async four() { const g = await rooms({ seats: 4, seed: '6' }); await crowd(g, 'four', { who: 0, random: createRng('four') }); await g.close(); },
  async phones() { const g = await rooms({ seats: 4, phone: true, seed: '8' }); await crowd(g, 'phones', { who: 1, random: createRng('phones'), touch: true }); await g.close(); },

  /** Whole games on the bench, one for each way they can end. */
  async bench() {
    const reckless = (s) => ({ type: 'play', card: s.hands[s.turn].toSorted((a, b) => b.rank - a.rank)[0].id });
    for (const [seats, seed, reason, choose] of [[3, 'a', 'last', chatty], [4, 'b', 'last', chatty], [3, 'c', 'perfect', botAction], [4, 'd', 'perfect', botAction], [4, 'e', 'fuses', reckless]]) {
      let nr = 0; // a deal in which it really ends that way
      for (;; nr++) { const random = createRng(`${seed}${nr}`); let s = setup({ seed: `${seed}${nr}`, options: {}, startingSeat: nr % seats, seats }); while (!s.over) s = act(s, choose(s, random)); if (s.over.reason === reason) break; }
      const g = await bench({ seats, width: 1920, height: 1080, box: [952, 536], query: `&seed=${seed}${nr}&start=${nr % seats}` });
      let last = 0;
      const all = await play(g, createRng(`${seed}${nr}`), { choose, each: (v) => { if (v.final) last++; } }), v = all[0];
      assert.equal(v.over.reason, reason);
      if (reason === 'last') assert.equal(last, seats + 1, 'after the last card everybody has exactly one more turn');
      const results = await until('everybody has the result', async () => { const x = await g.page.evaluate(() => bench.results); return x.length === seats && x; });
      const title = { last: `${v.score} of ${v.max}`, perfect: 'Perfect show', fuses: 'Out of fuses' }[reason];
      for (const x of results) assert.equal(x.title, title);
      await pause(1100);
      for (const seat of present(g)) { await checkScreen(g, seat, all[seat]); assert.deepEqual(await layout(g.seats[seat].root), [], `seat ${seat} at the end`); }
      await snap(g, `bench-${seats}-${reason}`);
      say(`bench: ${seats} players, ${v.last.n} moves, ${title}`);
      await g.close();
    }
  },

  /** Everything one can choose. */
  async moves() {
    const g = await bench({ seats: 4, show: [0] });
    const random = createRng('moves');
    let s = setup({ seed: 'moves', options: {}, startingSeat: 0, seats: 4 });
    while (s.last.n < 12 || s.turn !== 0 || s.clues < 2 || s.clues > 6) s = act(s, chatty(s, random));
    await load(g, s);
    // Every hint there is: the two buttons say what it is and how many cards it marks, and nothing but this happens.
    let hints = 0;
    for (const to of [1, 2, 3]) for (const c of s.hands[to]) for (const kind of ['colour', 'rank']) {
      const value = kind === 'colour' ? c.suit : c.rank, marks = touched(s.hands[to], kind, value);
      await press(g, 0, `card-${c.id}`);
      const words = await at(g, 0, `tell-${kind}`).evaluate((k) => [k.getAttribute('aria-label'), k.textContent, [...k.querySelectorAll('.hb-mini i')].map((i) => i.classList.contains('is-marked'))]);
      assert.deepEqual(words, [`Tell ${g.names[to]}: ${value}, ${marks.length} card${marks.length === 1 ? '' : 's'}`, kind === 'colour' ? value[0].toUpperCase() + value.slice(1) : String(value), s.hands[to].map((x) => marks.includes(x.id))], 'their hand in small shows the same');
      assert.deepEqual(await g.seats[0].root.locator('.hb-bar__about').textContent(), `Tell ${g.names[to]}`);
      await at(g, 0, `tell-${kind}`).hover();
      const lit = await g.seats[0].root.evaluate((r) => [...r.querySelectorAll('.hb-seat .hb-card')].filter((k) => getComputedStyle(k.querySelector('.hb-face')).boxShadow.startsWith('rgb(255, 255, 255) 0px 0px 0px 3px')).map((k) => Number(k.dataset.cardId)));
      assert.deepEqual([...lit].sort((a, b) => a - b), [...new Set([...marks, c.id])].sort((a, b) => a - b), 'with the pointer on it the cards it would mark are lit');
      await press(g, 0, `tell-${kind}`);
      const e = await g.page.evaluate(() => bench.state.last);
      assert.deepEqual([e.type, e.kind, e.value, e.to, e.cards], ['clue', kind, value, to, marks]);
      hints++;
      await load(g, s);
    }
    say(`moves: ${hints} hints, each in two clicks for exactly one person`);

    const v = () => g.page.evaluate(() => bench.game.logic.view(bench.state, 0)), quiet = async (what) => { await pause(60); assert.equal((await v()).last.n, s.last.n, what); };
    const [a, b] = s.hands[1], [m, k] = s.hands[0], about = () => at(g, 0, 'bar').getAttribute('data-about');
    await press(g, 0, `card-${a.id}`); assert.equal(await about(), 'theirs'); await checkScreen(g, 0, await v(), { chosen: a.id });
    await press(g, 0, `card-${b.id}`); assert.equal(await about(), 'theirs'); await checkScreen(g, 0, await v(), { chosen: b.id });
    await press(g, 0, `card-${m.id}`); assert.equal(await about(), 'mine'); await checkScreen(g, 0, await v(), { chosen: m.id });
    await press(g, 0, `card-${m.id}`); assert.equal(await about(), 'nothing'); await checkScreen(g, 0, await v());
    await quiet('choosing costs nothing');
    // The two buttons are always in the same place.
    const where = async (id) => { const r = await at(g, 0, id).boundingBox(); return [r.x, r.y, r.width, r.height].map(Math.round); };
    await press(g, 0, `card-${a.id}`); const hint = [await where('tell-colour'), await where('tell-rank')];
    await press(g, 0, `card-${m.id}`); assert.deepEqual([await where('play'), await where('discard')], hint, 'the buttons never move');
    await press(g, 0, 'play'); assert.deepEqual(await g.page.evaluate(() => [bench.state.last.type, bench.state.last.card.id]), ['play', m.id]);
    await load(g, s); await pick(g, 0, k.id); await press(g, 0, 'discard'); assert.deepEqual(await g.page.evaluate(() => [bench.state.last.type, bench.state.last.card.id]), ['discard', k.id]);
    say('moves: choosing, changing one\'s mind, play and discard');

    // What cannot be done is dim and does nothing: a hint without clues, a discard with all of them, and anything when it is not my turn.
    for (const [clues, card, id, dim] of [[0, a.id, 'tell-rank', true], [0, m.id, 'discard', false], [8, m.id, 'discard', true], [8, a.id, 'tell-colour', false]]) {
      await load(g, { ...s, clues }); await pick(g, 0, card);
      assert.equal(await at(g, 0, id).getAttribute('aria-disabled'), String(dim), `${id} with ${clues} clues`);
      if (dim) { await poke(g, 0, id); await quiet(`${id} with ${clues} clues`); }
    }
    await load(g, { ...s, turn: 2 }); await pick(g, 0, a.id); await poke(g, 0, 'tell-rank'); await pick(g, 0, m.id); await poke(g, 0, 'play'); await quiet('not my turn');
    // I may choose while the others are playing. It stays with its card, goes when the card goes, and then it is one click.
    await load(g, { ...s, turn: 1 });
    await press(g, 0, `card-${s.hands[2][1].id}`);
    await g.page.evaluate((c) => bench.act(1, { type: 'play', card: c }), a.id); await pause(60);
    await checkScreen(g, 0, await v(), { chosen: s.hands[2][1].id });
    await g.page.evaluate((c) => bench.act(2, { type: 'play', card: c }), s.hands[2][1].id); await pause(60);
    assert.equal(await about(), 'nothing', 'the card has left their hand');
    await press(g, 0, `card-${s.hands[2][0].id}`);
    await g.page.evaluate((c) => bench.act(3, { type: 'play', card: c }), s.hands[3][0].id);
    // The first 300 ms of my turn belong to the moment before it.
    await g.page.evaluate(() => document.querySelector('[data-testid="tell-rank"]').click()); assert.equal((await v()).turn, 0, 'too early');
    await pause(340); await press(g, 0, 'tell-rank'); await pause(60);
    assert.deepEqual(await g.page.evaluate(() => [bench.state.last.type, bench.state.last.to]), ['clue', 2], 'chosen before, given in one click');
    assert.equal(await about(), 'nothing');
    // Two clicks at once are one move.
    await load(g, s); await pick(g, 0, m.id);
    await g.page.evaluate(() => { const b = document.querySelector('[data-testid="play"]'); b.click(); b.click(); }); await pause(60);
    assert.equal((await v()).last.n, s.last.n + 1);
    say('moves: what cannot be done does nothing, and one can choose ahead');
    await g.close();

    // Hints from several people before my turn: all of them glow until I have moved.
    const h = await bench({ seats: 4, show: [3] });
    let t = setup({ seed: 'glow', options: {}, startingSeat: 0, seats: 4 });
    await load(h, t);
    for (const [i, kind] of [[0, 'colour'], [1, 'rank'], [2, 'colour']]) {
      const c = t.hands[3][i], action = { type: 'clue', kind, value: kind === 'colour' ? c.suit : c.rank, to: 3 };
      t = act(t, action); await h.page.evaluate(([seat, a]) => bench.act(seat, a), [i, action]); await pause(60);
      await checkScreen(h, 3, view(t, 3));
    }
    assert.ok(glowing(view(t, 3), 3).length >= 2);
    await h.page.evaluate((c) => bench.act(3, { type: 'play', card: c }), t.hands[3][3].id); await pause(60);
    assert.equal(await h.seats[3].root.locator('.is-told').count(), 0);
    say('moves: what I was told glows until I have moved');
    await h.close();
  },

  /** Only the keyboard: choose with Enter, the next key is the move. */
  async keys() {
    const g = await bench({ seats: 3, show: [0], query: '&seed=keys' });
    await pause(340);
    const id = () => g.page.evaluate(() => document.activeElement?.dataset.testid ?? null), s = await g.page.evaluate(() => bench.state);
    await at(g, 0, `card-${s.hands[1][0].id}`).focus();
    await g.page.keyboard.press('Tab'); assert.equal(await id(), `card-${s.hands[1][1].id}`, 'from card to card');
    const ring = await g.page.evaluate(() => { const o = getComputedStyle(document.activeElement); return [o.outlineStyle, parseFloat(o.outlineWidth) >= 2]; });
    assert.deepEqual(ring, ['solid', true], 'one sees where one is');
    await g.page.keyboard.press('Enter'); assert.equal(await id(), 'tell-colour');
    await g.page.keyboard.press('Tab'); assert.equal(await id(), 'tell-rank');
    await g.page.keyboard.press('Enter'); await pause(60);
    assert.deepEqual(await g.page.evaluate(() => [bench.state.last.type, bench.state.last.to, bench.state.last.value]), ['clue', 1, s.hands[1][1].rank]);
    assert.ok((await id())?.startsWith('card-'), 'the place in the page is not lost');
    await g.page.evaluate(() => { const L = bench.game.logic; let s = bench.state; for (const seat of [1, 2]) s = L.reduce(s, { type: 'play', card: s.hands[seat][0].id }, { seat, now: 0 }); bench.load(s, false); });
    await pause(400);
    const mine = await g.page.evaluate(() => bench.state.hands[0][2].id);
    await at(g, 0, `card-${mine}`).focus(); await g.page.keyboard.press('Space'); assert.equal(await id(), 'play');
    await g.page.keyboard.press('Shift+Tab'); await g.page.keyboard.press('Tab'); await g.page.keyboard.press('Tab'); assert.equal(await id(), 'discard');
    await g.page.keyboard.press('Space'); await pause(60);
    assert.deepEqual(await g.page.evaluate(() => [bench.state.last.type, bench.state.last.card.id]), ['discard', mine]);
    await at(g, 0, 'history').press('Enter');
    const log = await g.seats[0].root.locator('.hb-log li').allTextContents();
    assert.equal(log.length, 4); for (const line of log) assert.match(line, NEWS);
    await g.page.keyboard.press('Escape'); assert.equal(await at(g, 0, 'history-panel').isVisible(), false);
    await pick(g, 0, await g.page.evaluate(() => bench.state.hands[2][0].id)); assert.equal(await at(g, 0, 'bar').getAttribute('data-about'), 'theirs');
    await g.page.keyboard.press('Escape'); assert.equal(await at(g, 0, 'bar').getAttribute('data-about'), 'nothing', 'Escape takes the choice back');
    say('keys: a hint, a discard and the history with the keyboard alone');
    await g.close();
  },

  async calm() {
    const g = await bench({ seats: 4, show: [0, 2], width: 1920, height: 700, calm: true, query: '&seed=calm' }), random = createRng('calm');
    for (let i = 0; i < 16; i++) {
      const s = await g.page.evaluate(() => bench.state), action = chatty(s, random);
      await g.page.evaluate(([seat, a]) => bench.act(seat, a), [s.turn, action]);
      const moving = await g.page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50).length);
      assert.equal(moving, 0, `after ${action.type}`);
      for (const seat of [0, 2]) await checkScreen(g, seat, await g.seats[seat].state());
    }
    say('calm: nothing moves, and everything is there at once');
    await g.close();
  },

  async sizes() {
    const states = (seats, me) => {
      const random = createRng(`sizes-${seats}`), out = {};
      let s = setup({ seed: 'sizes', options: {}, startingSeat: 0, seats });
      out['at the start'] = s;
      while (s.last.n < 22 || s.turn !== me) s = act(s, chatty(s, random));
      out['my turn'] = s;
      out['their turn'] = act(s, chatty(s, random));
      out['somebody is gone'] = away(s, (me + 1) % seats, true);
      // Everybody has been told everything: the fullest table there is.
      const full = { ...s, hands: s.hands.map((h) => h.map((c) => ({ ...c, know: { suit: c.suit, rank: c.rank } }))) };
      out['all is told'] = full;
      for (let nr = 0; s.over || !s.final || s.turn !== me; s = act(s, chatty(s, random))) if (s.over) s = setup({ seed: `sizes${++nr}`, options: { fuses: 'none' }, startingSeat: 0, seats }); // a deal in which I have a last turn
      out['last round'] = s;
      while (!s.over) s = act(s, chatty(s, random));
      out['the end'] = s;
      return out;
    };
    const list = [[360, 592, 1], [375, 619, 1], [390, 796, 1], [412, 867, 1], [430, 884, 1], [360, 760, 1], [667, 327, 1], [740, 252, 0.82], [740, 312, 1], [844, 342, 1], [915, 364, 1], [768, 976, 1], [820, 1132, 1], [1024, 720, 1], [1180, 772, 1],
      [600, 912, 1], [717, 806], [952, 962], [860, 640], [1024, 600], [1280, 552], [1280, 672], [1366, 640], [1440, 852], [1536, 816], [1920, 1032], [2560, 1392]];
    const bad = [];
    for (const seats of [3, 4]) {
      const all = states(seats, 0), g = await bench({ seats, show: [0], width: 1280, height: 672 });
      for (const [w, h, touch] of list) {
        await g.page.setViewportSize({ width: w, height: h }); // the last number: fingers; less than 1 where the browser's own bars leave hardly any height
        for (const [what, s] of Object.entries(all)) {
          if (what === 'the end') await g.page.evaluate(() => { bench.results.length = 0; });
          await load(g, s);
          const look = async (more = '') => { for (const x of await layout(g.seats[0].root, { touch: !!touch, tight: touch || 1 })) bad.push(`${w}x${h}, ${seats} players, ${what}${more}: ${x}`); };
          if (what === 'the end') { await until('the result is there', () => g.page.locator('[data-testid="result"]').isVisible()); await pause(700); }
          await look();
          if (what === 'my turn') { await press(g, 0, `card-${s.hands[seats - 1][1].id}`); await look(' with a card of theirs chosen'); await press(g, 0, `card-${s.hands[0][1].id}`); await look(' with a card of mine chosen'); }
          if (shots && ['my turn', 'the end', 'all is told'].includes(what)) await g.page.screenshot({ path: `${shots}/size-${seats}-${w}x${h}-${what.replaceAll(' ', '-')}.png` });
          if (what === 'the end') break;
        }
        await g.page.reload(); await g.page.waitForFunction(() => window.bench); // the result stays on a table that has ended
      }
      say(`sizes: ${seats} players on ${list.length} screens`);
      await g.close();
    }
    assert.deepEqual(bad, []);
  },

  /** Names and cards come from other people's pages. Nothing they send may get into the markup or stop the table for good. */
  async hostile() {
    const evil = '<img src=x onerror=window.__bad=1>', g = await bench({ seats: 4, show: [0], names: `Ana,${evil},"><b>,\u202Etxt` });
    const s = await g.page.evaluate(() => bench.game.logic.view(bench.state, 0));
    const c = { id: 7, suit: evil, rank: evil, know: { suit: evil, rank: evil } };
    for (const bad of [
      { hands: [s.hands[0], [c], [{ ...c, suit: 'red', rank: 9 }], [{ ...c, suit: '__proto__', rank: 1 }]] }, { last: { n: 3, seat: 1, type: 'clue', kind: 'colour', value: evil, to: evil, cards: [evil, 7] } },
      { log: [{ n: 0, type: 'deal', seat: 0 }, { n: 1, seat: evil, type: evil, value: evil }, { n: 2, seat: 1, type: 'play', ok: true, card: c }, { n: 3, seat: '1) url(x', type: 'clue', kind: evil, value: evil, to: 1, cards: [1] }] },
      { fireworks: { red: evil, yellow: -4, green: 99, blue: null, white: {} } }, { discard: [c, c, c, c, c] }, { away: evil, final: evil }, { away: null, final: null }, { deck: evil, clues: 1e9, strikes: evil }, { turn: evil },
    ]) {
      await g.page.evaluate((x) => { try { bench.raw(0, x); } catch { /* the shell puts up with a table that throws, see session.js */ } }, { ...s, ...bad });
      await pause(30);
      assert.deepEqual(await g.page.evaluate(() => [window.__bad ?? null, document.querySelectorAll('.g-hanabi img, .g-hanabi b b').length]), [null, 0], JSON.stringify(bad).slice(0, 120));
    }
    await g.page.evaluate((x) => bench.raw(0, x), s); await pause(400);
    await press(g, 0, `card-${s.hands[1][0].id}`); await press(g, 0, 'tell-rank'); await pause(60);
    assert.equal(await g.page.evaluate(() => bench.state.last.type), 'clue', 'and with a sane state it goes on');
    problems.length = 0;
    say('hostile: nothing gets into the page');
    await g.close();
  },
};

try {
  for (const name of wanted.length ? wanted : Object.keys(parts)) { assert.ok(parts[name], `there is no part ${name}`); await parts[name](); }
  assert.deepEqual(problems, []);
  console.log(`Hanabi for three and four works (${Math.round((Date.now() - started) / 1000)} s)`);
} catch (e) {
  console.error(e); console.error(problems.join('\n'));
  if (shots) await latest?.screenshot({ path: `${shots}/failed.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
