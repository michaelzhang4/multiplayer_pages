// Plays Packmates through the real UI on both seats: node tests/e2e/packmates.mjs [part ...] [--one] [--shots=dir] [--headed] [--size=390x844]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { advise } from '../../dev/packmates-bots.mjs';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { OLD, placeOf } from '../../js/games/packmates/art/creatures.js';
import { angryLine, nameOf } from '../../js/games/packmates/about.js';
import { fight } from '../../js/games/packmates/fight.js';
import { DAYS, ROOM, canMatch, floorOf, foesOf, heartsOf, reduce, setup } from '../../js/games/packmates/logic.js';
import { CHILI, PETS, REGIONS, SOUP, STEPS, TIERS, WILD, WILD_IDS, formOf } from '../../js/games/packmates/roster.js';

const PORT = Number(process.env.PACKMATES_PORT ?? 5284);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = flag('shots')?.split('=')[1] ?? null;
if (shots) await mkdir(shots, { recursive: true });

const server = await startServer(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SPEED = 14; // the playback, see pace.js
const ROOT = '.g-packmates.pm';

// ---------------------------------------------------------------- opening it

function watch(page, problems) {
  page.on('pageerror', (e) => problems.push(`page error: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(`console: ${m.text()}`); });
}
/** Runs in both pages: a fast playback, and a comparison of what it led to with what the rules say. */
const prepare = (speed) => {
  window.__drift = []; window.__played = [];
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
  const wait = setInterval(() => {
    if (!window.__mp) return;
    clearInterval(wait);
    window.__mp.speed = speed;
    window.__mp.audit = (day, shown, meant) => {
      window.__played.push(day);
      if (JSON.stringify(shown) !== JSON.stringify(meant)) window.__drift.push(`day ${day}: the playback ends with ${JSON.stringify(shown)}, the rules with ${JSON.stringify(meant)}`);
    };
  }, 5);
};
/** Runs in both pages: counts whatever really sounds. */
const listen = (muted) => {
  if (muted && localStorage.getItem('mp.muted') === null) localStorage.setItem('mp.muted', '1');
  const real = AudioScheduledSourceNode.prototype.start;
  window.__heard = 0;
  AudioScheduledSourceNode.prototype.start = function start(...a) { window.__heard++; return real.apply(this, a); };
};
const ready = (seat) => seat.waitForSelector(ROOT, { timeout: 60000 });

/** Both players on screens of their own. */
async function pair(t, { width, height, touch = false, query = '', reducedMotion = 'no-preference', speed = SPEED, muted = false }) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion });
  t.contexts.push(context);
  await context.addInitScript(prepare, speed);
  await context.addInitScript(listen, muted);
  const code = Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join(''), seats = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Maximiliana-Bernadette']]) {
    const page = await context.newPage();
    watch(page, t.problems);
    await page.goto(`http://localhost:${PORT}/index.html?net=local&debug=1&auto=packmates&role=${role}&cid=${cid}&name=${name}${query}#r=${code}`);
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
/** The page shows this phase (camp, spoils, lost, over …) and takes clicks. */
async function shows(seat, phase) { await seat.bringToFront?.(); return seat.waitForSelector(`${ROOT}[data-phase="${phase}"][data-awake="true"]`, { timeout: 90000 }); }
const at = (id) => `${ROOT} [data-testid="${id}"]`;
const named = (u) => `${ROOT} [data-u="${u}"]`;
async function click(seat, selector, more) { await seat.bringToFront?.(); await seat.click(/^[\w-]+$/.test(selector) ? at(selector) : selector, { timeout: 20000, ...more }); }

/** What a page shows, read off its elements. */
const seen = (seat) => seat.evaluate((root) => {
  const all = (s, n = document.querySelector(root)) => [...n.querySelectorAll(s)], text = (n, s) => all(s, n)[0]?.textContent ?? '', out = { mine: {}, theirs: {} };
  const one = (n) => ({ u: n.dataset.u, id: all('.pm-art', n)[0].dataset.creature ?? '', form: Number(all('.pm-art', n)[0].dataset.form ?? 0), atk: Number(text(n, '.is-atk span')), hp: Number(text(n, '.is-hp span')) });
  for (const side of ['mine', 'theirs']) {
    const lane = all(`.pm-lane.is-${side}`)[0], shop = all(`.pm-market.is-${side}`)[0];
    out[side] = { line: all('.pm-pets .pm-one', lane).map(one), foes: all('.pm-foes .pm-one', lane).map(one), relics: all('.pm-relics .pm-one', lane).map((n) => n.dataset.u), shop: all('.pm-one', shop).map((n) => n.dataset.u), gold: Number(all(`[data-testid="gold-${side}"] b`)[0].textContent) };
  }
  return { ...out, big: all('.pm-big .pm-one').map(one), beach: all('.pm-beach__thing .pm-one').map((n) => n.dataset.u), hearts: all('.pm-hearts i:not(.is-gone)').length, step: all('.pm-stop.is-done').length, offer: all('.pm-pick').map((n) => n.dataset.id) };
}, ROOT);
/** The same out of the state. */
function meant(s, seat) {
  const open = s.phase === 'camp', { foes } = s;
  const wild = (row) => row.map((m) => ({ u: m.u, id: m.id, form: 1, atk: m.atk, hp: m.hp }));
  const side = (i) => {
    const t = s.teams[i];
    return {
      line: open ? t.line.map((p) => ({ u: p.u, id: p.id, form: formOf(p.steps), atk: p.atk + CHILI * p.chili, hp: p.hp })) : [], foes: open && !foes.together ? wild(foes.boards[i]) : [], relics: open ? t.relics.map((r) => r.id) : [],
      shop: open ? [...t.shop.pets, ...t.shop.foods, ...t.shop.eggs, ...t.shop.treats].filter(Boolean).map((x) => x.u) : [], gold: t.gold,
    };
  };
  return { mine: side(seat), theirs: side(1 - seat), big: open && foes.together ? wild(foes.boards[0]) : [], beach: open && s.beach ? [s.beach.u] : [], hearts: s.hearts, step: s.phase === 'spoils' || s.won ? (s.battle.day % 3) + 1 : s.day % 3, offer: s.offer };
}
/** Both screens show the state, each from its own side, once every number has risen. */
async function compare(g, s) {
  for (const seat of [0, 1]) {
    await shows(g.seats[seat], s.phase);
    const want = meant(s, seat);
    for (const end = Date.now() + 8000; ; await pause(30)) {
      const shown = await seen(g.seats[seat]);
      if (s.phase !== 'camp') for (const x of ['mine', 'theirs']) shown[x].gold = want[x].gold; // the purses are not on screen
      for (const x of [...Object.values(shown), ...Object.values(want)]) x.shop?.sort(); // what costs nothing keeps its place, also when something before it is gone
      if (JSON.stringify(shown) === JSON.stringify(want)) break;
      if (Date.now() > end) assert.deepEqual(shown, want, `day ${s.day}, ${s.phase}, seat ${seat}`);
    }
  }
}

const isGrown = (s, u) => formOf(s.teams.flatMap((t) => [...t.line, ...t.shop.eggs]).find((p) => p.u === u).steps ?? 0) > 1;
const linesOf = (s) => s.teams.map((t) => t.line);
/** With the mouse from one thing onto another. */
async function drag(page, from, to) {
  await page.locator(from).hover({ timeout: 20000 });
  await page.mouse.down();
  const [x, y] = Array.isArray(to) ? to : await middle(page, to);
  await page.mouse.move(x, y, { steps: 6 });
  await page.waitForTimeout(60); // the finger rests a moment
  await page.mouse.up();
}
/** Whoever brings a berry over to the other side is put onto the one who eats it, and stands behind them. */
const feeds = (s, seat, a) => a.seat === 1 - seat && !a.onto && [...s.teams[seat].line, ...s.teams[seat].shop.pets, s.beach].some((p) => p?.u === a.u && PETS[p.id]?.can.fruit);
/** One action, done the way a player does it: a free place is pressed, onto somebody it is dragged. */
async function perform(g, s, seat, a) {
  const page = g.seats[seat], side = (i) => (i === seat ? 'mine' : 'theirs');
  await shows(page, s.phase);
  if (a.type === 'pick') return click(page, `pick-${a.id}`);
  if (['roll', 'ready'].includes(a.type)) return click(page, a.type);
  if (a.type === 'coin') { await click(page, 'gold-mine'); await page.mouse.click(...await onGround(page, 'lane-theirs')); return page.keyboard.press('Escape'); }
  if (a.type === 'give') { await page.locator(at(`relic-${a.id}`)).waitFor(); return drag(page, at(`relic-${a.id}`), await onGround(page, 'lane-theirs')); }
  const line = a.seat === undefined ? [] : linesOf(s)[a.seat], onto = a.type === 'feed' ? a.to : a.type === 'offer' ? a.for : a.onto ?? line[feeds(s, seat, a) ? a.at - 1 : a.at]?.u;
  if (onto && a.type !== 'swap') return drag(page, named(a.u), named(onto));
  await click(page, named(a.u));
  if (a.type === 'sell') { await click(page, 'sell'); return isGrown(s, a.u) ? click(page, 'sell') : null; } // whoever has evolved is sold with a second press
  if (['pin', 'please', 'swap'].includes(a.type)) return click(page, a.type);
  const spot = await ring(page, `spot-${side(a.seat)}-${line.length}`).catch(() => null); // null: the page took nothing just then, so nothing is chosen, and `act` presses again
  if (spot) await page.mouse.click(...spot);
}
let again = 0; // how often a click had to be repeated
/** The same in the rules. The pages must end up there, too. */
async function act(g, s, seat, a) {
  const next = reduce(s, a, { seat, now: 0 });
  assert.notEqual(next, s, `${JSON.stringify(a)} is allowed`);
  // For a moment after a big scene the page takes nothing. Whoever presses just then sees that nothing has happened, and presses again
  for (let more = 2; ; more--) {
    await perform(g, s, seat, a);
    if (await g.seats[seat].waitForFunction((n) => window.__mp.state.last.n >= n, next.last.n, { timeout: more ? 4000 : 25000 }).then(() => true, () => false)) break;
    assert.ok(more, `${JSON.stringify(a)} of seat ${seat} (day ${s.day}, ${s.phase}) does nothing`);
    again++;
    await g.seats[seat].keyboard.press('Escape');
  }
  const there = await both(g, next.last.n);
  assert.deepEqual(there, next, `after ${JSON.stringify(a)} of seat ${seat}`);
  return next;
}

/** Can it be done on the page? On one of its kind a pet does not stand, but matches. */
function clickable(s, a, seat) {
  if (a.type !== 'buy' && a.type !== 'move') return true;
  const x = [...s.teams.flatMap((t) => [...t.line, ...t.shop.pets, ...t.shop.eggs]), s.beach].find((y) => y?.u === a.u);
  if (a.onto) return true;
  const there = linesOf(s)[a.seat][a.at];
  if (feeds(s, seat, a)) return a.at > 0 || !there;
  return !there || there.u === a.u || !canMatch(there, x);
}
/** What a good player would do in this phase, up to the moment before both are ready. */
async function advised(g, s) {
  const { acts, lines } = advise(s);
  for (const [seat, a] of acts) if (reduce(s, a, { seat, now: 0 }) !== s && clickable(s, a, seat)) s = await act(g, s, seat, a);
  if (lines) for (const seat of [0, 1]) for (const [i, u] of lines[seat].entries()) {
    const { line } = s.teams[seat], a = { type: 'move', u, seat, at: i };
    if (line[i] && line[i].u !== u && line.some((p) => p.u === u) && clickable(s, a, seat)) s = await act(g, s, seat, a);
  }
  return s;
}
/** Both are ready, and both watch what comes of it. */
async function battle(g, s) {
  for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
  for (const seat of g.seats) await shows(seat, s.phase === 'over' ? 'over' : s.battle.won ? 'spoils' : 'lost');
  if (s.phase === 'camp') for (const seat of g.seats) await click(seat, 'next');
  return s;
}

// ---------------------------------------------------------------- states, fingers, and what a page may not do

/** A run that two bots play among themselves, with the state at every moment: camp:4, bought:4, picked:spoils:3, over:0 … How far they get changes
 *  with every number in the rules, so this looks for a run in which all these moments happen. bought:4 is the evening before the last try: it leads to spoils:4. */
function record(level, ...needed) {
  for (let i = 0; i < 80; i++) { const run = played(`first${i || ''}`, level); if (needed.every((m) => run[m])) return run; }
  return assert.fail(`level ${level}: no run has ${needed}`);
}
const runs = new Map();
function played(seed, level) {
  const known = runs.get(`${seed}.${level}`);
  if (known) return known;
  let s = setup({ seed, startingSeat: 0, options: { level } });
  const out = {}, keep = (name) => { out[name] ??= s; }, go = (seat, a) => { s = reduce(s, a, { seat, now: 0 }); };
  while (s.phase !== 'over') {
    const day = s.phase === 'spoils' ? s.battle.day : s.day, picking = s.offer.length > 0, { acts, lines } = advise(s);
    keep(`${s.phase}:${day}`);
    for (const [i, [seat, a]] of acts.entries()) { go(seat, a); if (picking && !i) keep(`picked:${s.phase}:${day}`); }
    if (picking) continue;
    if (lines) for (const seat of [0, 1]) lines[seat].forEach((u, i) => { const l = s.teams[seat].line, p = l.find((x) => x.u === u); if (p && l[i].u !== u && !canMatch(l[i], p)) go(seat, { type: 'move', u, seat, at: i }); });
    out[`bought:${day}`] = s;
    for (const seat of [0, 1]) go(seat, { type: 'ready', on: true, morning: s.morning });
  }
  keep('over:0');
  runs.set(`${seed}.${level}`, out);
  return out;
}
/** The first moment of any run that is like this. */
function moment(like, level = 1) {
  for (let i = 0; i < 80; i++) { const s = Object.values(played(`first${i || ''}`, level)).find(like); if (s) return s; }
  return assert.fail(`level ${level}: no run has such a moment`);
}
/** As much in both shops as the rules allow: the last floor with the star chart, three eggs, and a basket and honey from the spoils. And each of us wants somebody of the other side. */
const full = (s) => ({ ...s, teams: s.teams.map((t, seat) => {
  const pets = t.shop.pets.filter(Boolean), name = (what, i) => `f${seat}.${what}${i}`, line = t.line.map((p) => ({ ...p, sent: false }));
  return { ...t, line, offer: { u: line.at(-1).u, for: s.teams[1 - seat].line[0].u }, shop: { n: t.shop.n, pets: Array.from({ length: 5 }, (_, i) => ({ ...pets[i % pets.length], u: name('p', i), pinned: i === 1 })), foods: ['chili', 'nut', 'soup'].map((id, i) => ({ id, u: name('f', i) })), eggs: pets.slice(0, 3).map(({ pinned, ...p }, i) => ({ ...p, u: name('e', i) })), treats: ['berry', 'honey'].map((id, i) => ({ id, u: name('t', i) })) } };
}) });
const BOSSES = WILD_IDS.filter((id) => WILD[id].kind === 'boss'), HALVED = 200;
/** The morning before this boss, for two lines that no boss is strong against. With these numbers they win. */
function facing(s, id, { atk = 7, hp = HALVED } = {}) {
  const floor = REGIONS.indexOf(WILD[id].region), day = floor * 3 + 2, line = (seat) => [0, 1, 2].map((i) => ({ ...s.teams[seat].line[0], u: `k${seat}.${i}`, id: 'kilnling', steps: 0, atk: 10, hp: 100, chili: 0, nut: 0, as: null, sent: false }));
  const route = s.route.map((f, i) => (i === floor ? { ...f, boss: id, rules: [WILD[id].rule], fights: [...f.fights.slice(0, 2), id] } : f));
  return { ...s, day, route, foes: { together: true, boards: [0, 1].map(() => [{ u: `w${day}.0.0`, id, atk, hp }]) }, teams: s.teams.map((x, seat) => ({ ...x, line: line(seat), relics: [] })) };
}
/** Writes down what a page shows when a beat of a fight against a boss begins: its health, whether it and the land look angry, the sentence that stands there, and what that lies on. And for how long one can read it. */
const follow = (page) => page.evaluate((root) => {
  const q = (x) => document.querySelector(`${root} ${x}`), box = (n) => n.getBoundingClientRect(), text = (n) => (n?.innerText ?? '').replace(/\s+/g, ' ').trim(), word = () => q('.pmb-banner.is-now');
  const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  const rest = (n) => { const b = box(n), w = n.offsetWidth, h = n.offsetHeight; return new DOMRect(b.x + (b.width - w) / 2, b.y + (b.height - h) / 2, w, h); }; // without the swing with which it comes
  const lies = () => {
    for (const n of document.querySelectorAll(`${root} :is(.pmb-scene, .pmb-nums)`)) for (const a of n.getAnimations()) a.finish(); // at this speed some are still on their way, and the ground may shake
    const w = word(), at = w && rest(w), room = box(q('.pmb'));
    const on = [...document.querySelectorAll(`${root} :is(.pmb-num, .pmb-type, .pmb-name, .pmb-sign)`)].filter((n) => box(n).width && meet(at, box(n))).map((n) => `it lies on ${n.className} ${text(n)} (${[at, box(n)].map((b) => [b.left, b.top, b.right, b.bottom].map(Math.round)).join(" and ")})`);
    if (at.left < room.left || at.right > room.right || at.top < room.top) on.push('it hangs over the edge');
    if ([...w.querySelectorAll('span')].some((n) => n.scrollWidth > n.offsetWidth + 1 || box(n).right > box(w).right - 3)) on.push('it is too narrow for its words');
    return on;
  };
  window.__beats = []; window.__word = {};
  window.__mp.beat = (step) => {
    const beat = { t: step.t, angry: !!step.angry, hp: Number(q('.pmb-nums.is-big .is-hp span')?.textContent ?? 0), mad: [!!q('.pmb-one.is-big.is-angry'), !!q('.pmb .pm-land.is-angry')], word: step.t === 'clash' ? text(word()) : '', news: text(q('[data-testid="news"]')) };
    window.__beats.push(beat.word ? { ...beat, lies: lies() } : beat);
  };
  let there = null;
  new MutationObserver(() => { const w = word(); if (w && !there) window.__word.came = performance.now(); if (!w && there) window.__word.gone = performance.now(); there = w; }).observe(q('.pmb-shout'), { childList: true });
}, ROOT);

/** This state with other lines: 'sprunk.2.9.60 …' is id.steps.attack.health, one text for each of us. */
const lined = (s, lines) => ({ ...s, teams: s.teams.map((t, seat) => ({ ...t, relics: [], line: lines[seat].split(' ').map((x, i) => { const [id, ...n] = x.split('.'), [steps, atk, hp] = n.map(Number); return { ...t.line[0], u: `k${seat}.${i}`, id, steps, atk, hp, chili: 0, nut: 0, as: null, sent: false }; }) })) });
/**
 * Writes down on whose attack or health something lies while it stands still, in which beat and for how long: whatever flies over the numbers is painted on
 * one sheet, so it is enough to count its points on each of them. And whose picture a chameleon wears.
 */
const uncovered = (page) => page.evaluate((root) => {
  const sheet = document.createElement('canvas'), g = sheet.getContext('2d', { willReadFrequently: true }), open = new Map(), last = new Map();
  let beat = '';
  window.__covered = []; window.__worn = {};
  window.__mp.beat = (step) => { beat = [step.t, step.key ?? step.rule].filter(Boolean).join(':'); for (const n of document.querySelectorAll(`${root} .pmb-mark.is-like .pm-figure`)) window.__worn[n.closest('.pmb-one').dataset.who] = n.dataset.creature; };
  const look = () => {
    const top = document.querySelector(`${root} .pmb > .pmb-fx > canvas`), now = performance.now() * window.__mp.speed;
    if (top?.width > 1) {
      if (sheet.width !== top.width || sheet.height !== top.height) Object.assign(sheet, { width: top.width, height: top.height });
      g.clearRect(0, 0, sheet.width, sheet.height); g.drawImage(top, 0, 0);
      const room = top.getBoundingClientRect(), k = top.width / room.width;
      for (const n of document.querySelectorAll(`${root} .pmb-num > span`)) {
        const b = n.getBoundingClientRect(), [x, y, w, h] = [b.x - room.x, b.y - room.y, b.width, b.height].map((v) => Math.round(v * k)), row = n.closest('.pmb-nums'), was = last.get(n), still = was && Math.hypot(b.x - was[0], b.y - was[1]) < 2;
        let on = 0;
        last.set(n, [b.x, b.y]);
        if (still && beat !== 'end' && w > 2 && h > 2 && x >= 0 && y >= 0 && x + w <= sheet.width && y + h <= sheet.height && Number(getComputedStyle(row).opacity) > 0.6) { const { data } = g.getImageData(x, y, w, h); for (let i = 3; i < data.length; i += 4) if (data[i] > 110) on++; on /= data.length / 4; }
        if (on > 0.3) { if (open.has(n)) open.get(n).seen++; else open.set(n, { beat, from: now, seen: 1, what: `${n.parentElement.className} ${n.textContent} at ${Math.round(b.x)},${Math.round(b.y)}` }); }
        else if (open.has(n)) { const { from, seen, ...o } = open.get(n); open.delete(n); if (seen > 1 && now - from > 250) window.__covered.push(`${o.what} for ${Math.round(now - from)} ms in ${o.beat}`); }
      }
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}, ROOT);

/** The same teams, but so few that the fight is lost. With the last heart it was the last one. */
const weak = (s, hearts) => ({ ...s, hearts, teams: s.teams.map((t) => ({ ...t, line: t.line.slice(-1).map((p) => ({ ...p, atk: 1, hp: 1 })) })) });

/** Puts a state into the match that is running: the host finds it in its storage when its page loads (see prepare), and the guest gets it from the host. */
async function put(g, state) {
  const [host] = g.seats;
  await host.evaluate((s) => localStorage.setItem('test:state', s), JSON.stringify(state));
  await host.bringToFront(); // it paints only what somebody can see
  await host.reload();
  await host.waitForSelector(`${ROOT}[data-awake="true"]`, { timeout: 60000 }); // everybody stands there, and it takes clicks
  for (const end = Date.now() + 20000; Date.now() < end; await pause(20)) { const s = await stateOf(g.seats[1]).catch(() => null); if (s && s.last.n === state.last.n && s.phase === state.phase && s.day === state.day) break; }
  return both(g, state.last.n);
}

/** The middle of something, in pixels of the window. */
async function middle(page, selector) {
  const b = await page.locator(/^[\w-]+$/.test(selector) ? at(selector) : selector).boundingBox();
  assert.ok(b, `${selector} is there`);
  return [b.x + b.width / 2, b.y + b.height / 2];
}
/** Where the ring of a free place lies on the ground. */
async function ring(page, id) { await page.waitForSelector(`${at(id)}.is-target`, { timeout: 8000 }); const b = await page.locator(at(id)).boundingBox(); return [b.x + b.width / 2, b.y + b.height * 0.9]; }
/** A point of this board on which nobody stands, whatever is chosen. */
const onGround = (page, id) => page.evaluate((s) => {
  const b = document.querySelector(s).getBoundingClientRect();
  for (let y = b.bottom - 14; y > b.top + 8; y -= 9) for (let x = b.right - 12; x > b.left + 8; x -= 9) if ([[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].every(([dx, dy]) => !document.elementFromPoint(x + dx, y + dy)?.closest('button'))) return [x, y];
  throw new Error('no ground');
}, at(id));
/** A real finger: Chrome makes the same pointer events out of it as a phone. */
async function finger(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });
  let now = [0, 0];
  const hand = {
    async down(p) { now = p; await send('touchStart', p); },
    async move(p, steps = 8) { const from = now; for (let i = 1; i <= steps; i++) { now = [from[0] + ((p[0] - from[0]) * i) / steps, from[1] + ((p[1] - from[1]) * i) / steps]; await send('touchMove', now); await pause(12); } },
    async up() { await send('touchEnd'); },
    async tap(p) { await hand.down(p); await pause(30); await hand.up(); await pause(60); },
    async drag(from, to) { await hand.down(from); await pause(30); await hand.move(to); await pause(60); await hand.up(); await pause(40); },
  };
  return hand;
}
/** From now on the page itself writes down what it says at a thing: why something does not work, and why an egg has come. These words stand there only for a moment, and at the speed of a test for a blink. */
const overhear = (page) => page.evaluate((r) => {
  window.__ears?.disconnect();
  window.__said = [];
  window.__ears = new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.matches?.('.pm-pop:is(.is-no, .is-why)')) window.__said.push(n.textContent); });
  window.__ears.observe(document.querySelector(`${r} .pm-pops`), { childList: true });
}, ROOT);
/** All that it has said since then, as soon as there are `n` of them. */
const said = (page, n = 1) => page.waitForFunction((least) => window.__said.length >= least && window.__said, n, { timeout: 15000, polling: 50 }).then((x) => x.jsonValue());
/** Nothing is on its way to its place any more. */
async function settled(page) { await page.waitForFunction((r) => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) && document.querySelector(r)?.contains(a.effect.target)), ROOT, { timeout: 15000, polling: 60 }).catch(() => {}); await pause(120); }

/** Runs in the page: what does not fit. Whatever can be pressed is on the page as a whole and lies on top, words are not cut, and nothing scrolls. */
function misfits(root) {
  const wrap = document.querySelector(root), game = wrap.parentElement.getBoundingClientRect(), wrong = [], seen = (n) => n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && n.getBoundingClientRect().width > 0;
  const say = (n) => n.dataset.testid ?? n.dataset.u ?? (n.textContent.trim().slice(0, 24) || n.className), chat = document.querySelector('[data-testid="chat-panel"]:not([hidden])')?.getBoundingClientRect();
  for (const n of [document.scrollingElement, wrap, wrap.firstElementChild]) if (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) if (getComputedStyle(n).overflow !== 'hidden' && getComputedStyle(n).overflow !== 'clip') wrong.push(`${n.className || n.tagName} scrolls`);
  const fronts = wrap.querySelectorAll('.pm-lane [data-testid="pet-mine-0"], .pm-lane [data-testid="pet-theirs-0"]'), first = [...wrap.querySelectorAll('.pm-one__held b')].filter(seen).map((n) => n.textContent).sort().join();
  if (wrap.dataset.mode === 'now' && first !== (wrap.dataset.together === 'true' && fronts.length === 2 ? '1,2' : '')) wrong.push(`who hits first: ${first}`);
  for (const n of wrap.querySelectorAll('button')) {
    if (!seen(n) || n.closest('.pmm-end__page')) continue;
    const b = n.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    if (b.left < game.left - 1 || b.top < game.top - 1 || b.right > game.right + 1 || b.bottom > game.bottom + 1) wrong.push(`${say(n)} is not on the page as a whole: ${[b.left - game.left, b.top - game.top, b.right - game.right, b.bottom - game.bottom].map(Math.round)}`);
    if (chat && x > chat.left && x < chat.right && y > chat.top && y < chat.bottom) continue; // where there is no room for both the chat lies on top, see ARCHITECTURE.md
    const top = document.elementFromPoint(x, y), hit = (k) => n.contains(document.elementFromPoint(b.left + b.width * k, y));
    if (n.closest('.pm-market.is-theirs') && [0.1, 0.25, 0.75, 0.9].some(hit)) continue; // in the partner's shop they may stand one behind the other
    if (!n.contains(top) && getComputedStyle(n).pointerEvents !== 'none') wrong.push(`${say(n)} lies under ${top ? say(top) : 'nothing'}`);
    if (matchMedia('(pointer: coarse)').matches && n.matches('.pm-btn, .pm-pick') && Math.min(b.width, b.height) < 34) wrong.push(`${say(n)} is too small for a finger: ${Math.round(b.width)} × ${Math.round(b.height)}`);
  }
  for (const n of wrap.querySelectorAll('.pm-btn, .pm-pick, .pm-pick__name, .pm-pick__words, .pm-trick, .pm-floor, .pm-rule > span, .pm-news, .pm-verdict, .pm-offer h2, .pm-num span, .pmm-award p, .pmm-photo figcaption, .result')) {
    if (seen(n) && n.offsetWidth > 1 && getComputedStyle(n).display !== 'inline' && (n.scrollWidth > n.clientWidth + 1 || (n.scrollHeight > n.clientHeight + 2 && !n.matches('.pm-num span, .pm-pick')))) wrong.push(`"${n.textContent.trim().slice(0, 40)}" is cut: ${n.scrollWidth} × ${n.scrollHeight} in ${n.clientWidth} × ${n.clientHeight}`);
  }
  for (const n of wrap.querySelectorAll('.pm-trick, .pm-news')) if (seen(n)) for (const m of wrap.querySelectorAll('.pm-name, .pm-relics .pm-one, .pm-pets .pm-num, .pm-foes .pm-num, .pm-bar .pm-btn')) {
    if (!seen(m)) continue;
    const a = n.getBoundingClientRect(), b = m.getBoundingClientRect(), over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (over > 3 && n.textContent) wrong.push(`"${n.textContent.slice(0, 30)}" lies ${Math.round(over)} px on ${say(m)}`);
  }
  for (const n of wrap.querySelectorAll('.pm-vs')) if (seen(n)) for (const m of wrap.querySelectorAll('.pm-lane .pm-num, .pm-big .pm-num')) {
    if (!seen(m)) continue;
    const a = n.getBoundingClientRect(), b = m.getBoundingClientRect(), over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (over > 5) wrong.push(`an arrow lies ${Math.round(over)} px on the ${m.textContent} of ${say(m.closest('.pm-one'))}`);
  }
  const raft = wrap.querySelector('.pm-beach .pm-one');
  if (raft && seen(raft)) for (const m of wrap.querySelectorAll('.pm-lane :is(.pm-one__stand, .pm-num, .pm-one__type i)')) {
    if (!seen(m) || raft.contains(m)) continue; // against a boss it lies in the head of a lane
    const a = raft.getBoundingClientRect(), b = m.getBoundingClientRect(), over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (over > 9) wrong.push(`the raft lies ${Math.round(over)} px on ${say(m.closest('.pm-one'))} (${m.className})`);
  }
  for (const n of wrap.querySelectorAll('.pm-lane :is(.pm-one__deal, .pm-one__flag)')) if (seen(n)) for (const m of wrap.querySelectorAll('.pm-lane .pm-num, .pm-big .pm-num')) {
    if (!seen(m)) continue;
    const a = n.getBoundingClientRect(), b = m.getBoundingClientRect(), over = Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (over > 5) wrong.push(`what is wanted lies ${Math.round(over)} px on the ${m.textContent} of ${say(m.closest('.pm-one'))}`);
  }
  const page = wrap.querySelector('.pmm-end__page');
  if (page && page.scrollHeight > page.clientHeight + 1 && (page.clientHeight > 330 || getComputedStyle(page).overflowY !== 'auto')) wrong.push(`the page of the end scrolls: ${page.scrollHeight} in ${page.clientHeight}`);
  return [...new Set(wrong)];
}

// ---------------------------------------------------------------- the parts

const parts = {
  'a whole run, played by hand on both pages': async (t) => {
    const g = await pair(t, { width: 1280, height: 800, query: '&seed=first' });
    let s = await both(g), fights = 0;
    assert.equal(s.phase, 'starter');
    while (s.phase !== 'over') {
      await compare(g, s);
      if (s.offer.length) { for (const [seat, a] of advise(s).acts) s = await act(g, s, seat, a); continue; }
      s = await advised(g, s);
      await compare(g, s);
      fights++;
      if ([0, 4, 7].includes(s.day)) await snap(g.seats[1], `run-${s.phase}-${s.day}`);
      s = await battle(g, s);
    }
    assert.equal(s.hearts, s.won ? s.hearts : 0);
    assert.ok(s.hearts <= heartsOf(s.level) && floorOf(s.day) <= 3);
    for (const seat of g.seats) {
      await seat.bringToFront();
      await seat.waitForSelector(`${at('pm-end')}[data-now="done"]`, { timeout: 60000 }); // the photo and the awards
      assert.equal(await seat.locator('[data-testid="result-title"]').innerText(), s.won ? 'You made it!' : 'The run is over');
      assert.equal(await seat.evaluate(() => window.__played.length), fights, 'every fight was played back to its end');
    }
    await snap(g.seats[0], 'run-over');
    assert.ok(again < 6, `${again} clicks did nothing`);
  },

  'after a won run the next level is one press away': async (t) => {
    const g = await pair(t, { width: 390, height: 844 }), won = moment((x) => x.phase === 'over' && x.won), lost = moment((x) => x.phase === 'over' && !x.won, 5), [me, friend] = g.seats, next = (page) => page.locator(at('play-next'));
    await both(g);
    for (const [s, label] of [[lost, null], [{ ...won, level: 5 }, null], [won, 'Level 2']]) {
      await put(g, s);
      await friend.reload(); await ready(friend); // a match has only one end
      for (const page of g.seats) {
        await page.bringToFront();
        await page.waitForSelector(`${at('pm-end')}[data-now="done"]`, { timeout: 60000 });
        assert.deepEqual([await next(page).isVisible(), await page.locator(at('play-again')).isVisible()], [!!label, true], `level ${s.level}, ${s.won ? 'won' : 'lost'}`);
        if (label) assert.equal(await next(page).innerText(), label);
      }
    }
    await snap(friend, 'next-level');
    // Whoever reads the album goes on reading, and sees the next run when it is closed
    await me.bringToFront();
    await me.locator(at('pm-end-album')).click();
    await me.waitForSelector('[data-testid="album"]');
    await friend.bringToFront();
    await next(friend).click();
    for (const page of g.seats) await page.waitForFunction(() => window.__mp?.state?.phase === 'starter' && window.__mp.state.level === 2 && window.__mp.api.options.level === '2', null, { timeout: 10000 });
    assert.deepEqual(await stateOf(me), await stateOf(friend));
    await me.bringToFront();
    await pause(400);
    assert.equal(await me.locator('[data-testid="album"]').isVisible(), true, 'it is still open');
    await me.locator('[data-testid="album-close"]').click();
    await me.waitForSelector('[data-testid="album"]', { state: 'detached' });
    await shows(me, 'starter');
    const { offer, last } = await stateOf(me);
    await click(me, `pick-${offer[0]}`);
    await both(g, last.n + 1);
  },

  'a reload of either page at any moment': async (t) => {
    const names = ['starter:0', 'picked:starter:0', 'relic:0', 'camp:1', 'picked:spoils:2', 'bought:4', 'spoils:5', 'camp:6', 'over:0'], g = await pair(t, { width: 1280, height: 800 }), run = record(1, ...names);
    await both(g);
    for (const name of names) {
      const s = await put(g, run[name]); // the page of the host has just been loaded again
      await compare(g, s);
      await g.seats[1].reload();
      await ready(g.seats[1]);
      assert.deepEqual(await both(g, s.last.n), s, `${name} after a reload of the guest`);
      await compare(g, s);
      const id = s.offer.find((x) => !s.picks.includes(x)), a = id ? { type: 'pick', id } : { type: 'roll', n: s.teams[1].shop.n };
      if (reduce(s, a, { seat: 1, now: 0 }) !== s) await act(g, s, 1, a); // and both go on
    }
    // In the middle of a fight. Whoever comes back sees it from the beginning, and the other one does not notice
    for (const [name, back] of [['bought:3', 1], ['bought:2', 1], ['bought:3', 0]]) {
      let s = await put(g, run[name]);
      for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
      await g.seats[back].bringToFront();
      await g.seats[back].reload();
      await ready(g.seats[back]);
      for (const seat of g.seats) await shows(seat, s.phase);
      await compare(g, s);
    }
    // After one that was lost: what it was like is still there, and then comes the next morning
    let s = await put(g, weak(run['bought:3'], 2));
    for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
    assert.equal(s.battle.won, false);
    for (const page of g.seats) { await shows(page, 'lost'); await page.reload(); await ready(page); await shows(page, 'lost'); assert.match(await page.locator(at('verdict')).innerText(), /stronger[^]*health/); await click(page, 'next'); }
    await compare(g, s);
    // And the last heart
    s = await put(g, weak(run['bought:3'], 1));
    for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
    assert.deepEqual([s.phase, s.won], ['over', false]);
    for (const page of g.seats) { await page.bringToFront(); await page.waitForSelector(`${at('pm-end')}[data-now="done"]`, { timeout: 60000 }); await page.reload(); await ready(page); await page.waitForSelector(`${at('pm-end')}[data-now="done"]`, { timeout: 60000 }); assert.equal(await page.locator('[data-testid="result-title"]').innerText(), 'The run is over'); }
  },

  'a finger: whatever is marked can be tapped, and dragging does the same': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), [me] = g.seats;
    await both(g);
    let s = await put(g, moment((x) => x.phase === 'camp' && x.day === 3 && x.teams[1].line.length < ROOM - 1 && x.teams[0].line.length > 1 && x.teams[0].line.length < ROOM && x.teams[0].gold > 5 && x.teams[0].relics.length > 0 && x.teams[0].shop.foods.some(Boolean), 5));
    await compare(g, s);
    await me.bringToFront();
    const hand = await finger(me), here = (id) => middle(me, id), next = async (a) => { const n = reduce(s, a, { seat: 0, now: 0 }); assert.notEqual(n, s, JSON.stringify(a)); assert.deepEqual(await both(g, n.last.n), n, JSON.stringify(a)); s = n; await settled(me); };
    const pet = s.teams[0].shop.pets.find((p) => p && s.teams[1].line.length < ROOM), at0 = s.teams[0].shop.pets.indexOf(pet);
    // From my shop straight into the line of my friend
    const place = s.teams[1].line.length;
    await hand.drag(await here(`shop-mine-${at0}`), await here(`spot-theirs-${place}`));
    await next({ type: 'buy', u: pet.u, seat: 1, at: place });
    // Whoever is put back where it has come from stays there, also beside its twin and on the pillow, and nobody says a word about it
    const crowd = { ...s, teams: s.teams.map((t, i) => (i ? t : { ...t, line: Array.from({ length: ROOM }, (_, k) => ({ ...t.line[0], u: `z9.0.0.${k}`, steps: 0, sent: false })) })) };
    for (const state of [crowd, s]) {
      const now = JSON.stringify(await put(g, state));
      await compare(g, state);
      await me.bringToFront();
      await overhear(me);
      for (let i = 0; i < state.teams[0].line.length; i++) {
        const at = await here(`pet-mine-${i}`);
        await hand.down(at); await hand.move([at[0] + 30, at[1] - 90]); await hand.move(at); await pause(60); await hand.up(); await pause(80);
        assert.deepEqual([JSON.stringify(await stateOf(me)), await said(me, 0)], [now, []], `number ${i} is back where it was`);
        await settled(me);
      }
    }
    // Letting go of something where there is no place for it: it goes back
    const before = JSON.stringify(s), home = await here('pet-mine-0');
    await hand.drag(home, [195, 60]);
    await settled(me);
    assert.equal(JSON.stringify(await stateOf(me)), before);
    assert.equal(await me.evaluate((r) => document.querySelector(r).matches('.is-choosing, :has(.is-dragged)'), ROOT), false);
    assert.ok(Math.hypot(...(await here('pet-mine-0')).map((v, i) => v - home[i])) < 2, 'it is back in its place');
    // The first one of mine changes its place with the last one, and the last one goes to the shop and is sold
    const line = () => s.teams[0].line, [first] = line(), end = line().length - 1, last = line()[end];
    await hand.drag(await here('pet-mine-0'), await here(`pet-mine-${end}`));
    await next({ type: 'move', u: first.u, ...(canMatch(last, first) ? { onto: last.u } : { seat: 0, at: end }) });
    const gone = line().at(-1);
    await hand.drag(await here(`pet-mine-${line().length - 1}`), await here('shop-mine'));
    if (isGrown(s, gone.u)) { await me.waitForSelector(`${at('sell')}.is-sure:not(.is-coming)`); const coins = reduce(s, { type: 'sell', u: gone.u }, { seat: 0, now: 0 }).teams[0].gold - s.teams[0].gold; assert.equal(await me.locator(at('sell')).textContent(), `Sellfor ${coins}?`); await hand.tap(await here('sell')); }
    await next({ type: 'sell', u: gone.u });
    // Whoever looks at one after the other moves nothing: neither pets, nor food, nor a relic
    const card = () => me.evaluate((r) => document.querySelector(`${r} .pm-tip:not([hidden]) b`)?.textContent ?? '', ROOT), chosen = () => me.evaluate((r) => document.querySelector(`${r} .is-chosen`)?.dataset.u ?? '', ROOT), still = JSON.stringify(s);
    const looked = [`shop-mine-${s.teams[0].shop.pets.findIndex(Boolean)}`, 'pet-mine-0', 'pet-theirs-0', 'pet-mine-0', `food-mine-${s.teams[0].shop.foods.findIndex(Boolean)}`, 'pet-mine-0', 'pet-theirs-0', `relic-${s.teams[0].relics[0].id}`, 'lane-theirs'];
    const marked = (id) => me.locator(`${at(id)}.is-target`).count();
    for (const id of looked) { if (await marked(id)) await hand.tap(await onGround(me, 'lane-mine')); await hand.tap(id === 'lane-theirs' ? await onGround(me, id) : await here(id)); if (id !== 'lane-theirs') { assert.ok(await card(), `${id} says what it is`); assert.equal(await chosen(), await me.locator(at(id)).getAttribute('data-u')); }
      if (id.startsWith('food')) { // everybody who can have it shows what it would bring, and nobody else
        const { u } = s.teams[0].shop.foods.find(Boolean), who = s.teams.flatMap((x) => x.line).filter((p) => reduce(s, { type: 'feed', u, to: p.u }, { seat: 0, now: 0 }) !== s).map((p) => p.u).sort();
        assert.ok(who.length > 0);
        for (const what of ['.is-target', ':has(.pm-one__gift:not(:empty))']) assert.deepEqual(await me.evaluate(([r, w]) => [...document.querySelectorAll(`${r} .pm-pets .pm-one${w}`)].map((n) => n.dataset.u).sort(), [ROOT, what]), who, what);
      } }
    assert.deepEqual([JSON.stringify(await stateOf(me)), await chosen(), await card()], [still, '', ''], 'nothing has moved, and the ground lets go');
    // A tap on whoever is marked: a food is eaten, and a pet from my shop matches its twin, here and over there
    const food = s.teams[0].shop.foods.findIndex(Boolean), eats = s.teams[0].line.findIndex((p) => reduce(s, { type: 'feed', u: s.teams[0].shop.foods[food].u, to: p.u }, { seat: 0, now: 0 }) !== s), meal = { type: 'feed', u: s.teams[0].shop.foods[food].u, to: s.teams[0].line[eats].u };
    await hand.tap(await here(`food-mine-${food}`)); await hand.tap(await here(`pet-mine-${eats}`)); await next(meal);
    for (const seat of [0, 1]) {
      const n = structuredClone(s), i = n.teams[0].shop.pets.findIndex((x) => !x), k = n.teams[seat].line.length - 1, twin = Object.assign(n.teams[seat].line[k], { steps: 0 }), side = seat ? 'theirs' : 'mine';
      n.teams[0].shop.pets[i] = { u: `p9.${seat}.9.${i}`, id: twin.id, atk: 3, hp: 5, steps: 0, pinned: false }; n.teams[0].gold = 9; n.last.n += 1; // where the one lay that I have just bought
      s = await put(g, n);
      await me.bringToFront();
      const { u } = s.teams[0].shop.pets[i];
      await hand.tap(await here(`shop-mine-${i}`));
      // The card lies over something. A finger on it closes it, and nothing below it notices
      const held = JSON.stringify(s), box = await me.locator(`${ROOT} .pm-tip`).boundingBox();
      await hand.tap([box.x + box.width - 12, box.y + box.height - 12]);
      assert.deepEqual([await card(), await chosen(), JSON.stringify(await stateOf(me))], ['', u, held], 'the card only closes');
      assert.equal(await me.locator(at(`pet-${side}-${k}`)).getAttribute('data-aim'), 'match');
      await hand.tap(await here(`pet-${side}-${k}`)); await next({ type: 'buy', u, onto: twin.u });
      assert.deepEqual([await chosen(), await card()], ['', '']);
    }
    const quiet = JSON.stringify(s);
    // A ring on the ground takes it, the air above does not
    const [walks] = line(), spot = `spot-mine-${line().length}`;
    await hand.tap(await here('pet-mine-0'));
    const [rx, ry] = await ring(me, spot), above = (await me.locator(at(spot)).boundingBox()).y + 6;
    await hand.tap([rx, above]);
    assert.deepEqual([JSON.stringify(await stateOf(me)), await chosen()], [quiet, ''], 'above a ring there is nothing');
    await hand.tap(await here('pet-mine-0')); await hand.tap([rx, ry]);
    await next({ type: 'move', u: walks.u, seat: 0, at: line().length - 1 });
    // A purse stays in the hand: every further tap over there sends one more coin
    await hand.tap(await here('gold-mine'));
    for (let i = 0; i < 2; i++) { await hand.tap(await onGround(me, 'lane-theirs')); await next({ type: 'coin', morning: s.morning }); assert.equal(await me.evaluate((r) => document.querySelector(`${r} .pm-purse.is-chosen`)?.dataset.testid, ROOT), 'gold-mine'); }
    await hand.tap(await onGround(me, 'lane-mine'));
    // Over there with a relic. What has come over today stays, and says so
    const relic = s.teams[0].relics.find((r) => reduce(s, { type: 'give', id: r.id }, { seat: 0, now: 0 }) !== s);
    await hand.tap(await here(`relic-${relic.id}`)); await me.waitForSelector(`${at('spot-relic')}.is-target`); await hand.tap(await here('spot-relic')); await next({ type: 'give', id: relic.id });
    const hers = s.teams[1].line.find((p) => p.sent), friend = await finger(g.seats[1]);
    await g.seats[1].bringToFront();
    await overhear(g.seats[1]);
    await friend.drag(await middle(g.seats[1], `[data-testid^="pet-mine"][data-u="${hers.u}"]`), await onGround(g.seats[1], 'lane-theirs'));
    assert.match((await said(g.seats[1])).join(), /over today/);
    assert.deepEqual(await stateOf(me), s);
    await me.bringToFront();
    const mine = s.teams[0].shop.pets.find(Boolean);
    assert.ok(mine);
    await hand.tap(await here(`shop-mine-${s.teams[0].shop.pets.indexOf(mine)}`)); await hand.tap(await here('pin')); await next({ type: 'pin', u: mine.u });
    // A tap on a wild one tells who is strong against it, and changes nothing
    await hand.tap(await here(s.foes.together ? 'foe-big' : 'foe-mine-0'));
    await me.waitForSelector(`${ROOT}.is-asking .pm-tip:not([hidden])`);
    await hand.tap(await here('news').catch(() => [195, 60]));
    assert.equal(await me.evaluate((r) => document.querySelector(r).matches('.is-asking'), ROOT), false);
    // My friend does something while I hold one of mine: it stays under my finger
    const held = line()[0], [x, y] = await here('pet-mine-0'), to = [x - 60, y - 70];
    await hand.down([x, y]); await hand.move(to);
    await g.seats[1].evaluate(() => { const { api, state } = window.__mp; api.dispatch({ type: 'roll', n: state.teams[1].shop.n }); });
    await me.waitForFunction((n) => window.__mp.state.last.n > n, s.last.n);
    await settled(me);
    const now = await middle(me, `${named(held.u)} .pm-one__stand`);
    assert.ok(Math.hypot(now[0] - to[0], now[1] - to[1]) < 40, `it is still under the finger, ${now.map((v, i) => Math.round(v - to[i]))} away`);
    await hand.move([195, 60]); await hand.up();
    s = await both(g, s.last.n + 1);
    await compare(g, s);
    assert.deepEqual(await me.evaluate(() => [scrollX, scrollY, document.scrollingElement.scrollTop]), [0, 0, 0], 'nothing has scrolled');
  },

  'an egg says why it came, and works on its twin; soup promises what it gives': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), [me, friend] = g.seats, base = moment((x) => x.phase === 'camp' && x.day === 3, 5), one = (id, u, more = {}) => ({ ...PETS[id], u, id, steps: 0, chili: 0, nut: 0, as: null, sent: false, used: false, can: undefined, type: undefined, tier: undefined, ...more });
    const like = (mine, theirs, shop = {}) => JSON.parse(JSON.stringify({ ...base, beach: null, teams: base.teams.map((team, i) => ({ ...team, relics: [], offer: null, wish: null, ready: false, gifted: true, line: [mine, theirs][i], shop: { ...team.shop, pets: team.shop.pets.map(() => null), foods: [], eggs: [], treats: [], ...(i ? {} : shop) } })) }));
    await both(g);
    const hand = await finger(me);
    let s = null;
    const next = async (a, seat = 0) => { const n = reduce(s, a, { seat, now: 0 }); assert.notEqual(n, s, JSON.stringify(a)); assert.deepEqual(await both(g, n.last.n), n, JSON.stringify(a)); s = n; for (const page of g.seats) { await page.bringToFront(); await settled(page); } await me.bringToFront(); }, begin = async (state) => { s = await put(g, state); await compare(g, s); for (const page of g.seats) await overhear(page); await me.bringToFront(); };
    const five = ['finlet', 'sporling', 'cinderpaw', 'voltray', 'kilnling'], team = (n, letter) => five.slice(0, n).map((id, i) => one(id, `${letter}1.${i}`));
    // It evolves over there, and the egg flies to me: both read why
    await begin(like(team(2, 'p'), [one('snipkin', 'q1.0', { steps: STEPS[1] - 1 }), one('snipkin', 'q1.1')]));
    await friend.evaluate((a) => window.__mp.api.dispatch(a), { type: 'move', u: 'q1.1', onto: 'q1.0' });
    await next({ type: 'move', u: 'q1.1', onto: 'q1.0' }, 1);
    const [egg] = s.teams[0].shop.eggs;
    for (const [page, text] of [[me, 'From Maximiliana-Bern: Snipkin evolved.'], [friend, 'An egg for Ana']]) assert.deepEqual(await said(page), [text]);
    await hand.tap(await middle(me, named(egg.u)));
    assert.match(await me.locator(`${ROOT} .pm-tip`).innerText(), /A pet, for nothing\.\s+From Maximiliana-Bern: Snipkin evolved\./);
    // Whoever guesses the twin of an egg is right, with room in that line and without. Nothing has told so before
    for (const n of [3, ROOM]) {
      await begin(like(team(n, 'p'), team(2, 'q'), { eggs: [{ u: 'x9.0', id: 'sporling', steps: 0, atk: 3, hp: 3 }] }));
      const from = await middle(me, named('x9.0')), to = await middle(me, 'pet-mine-1');
      await hand.down(from); await hand.move(to); await pause(80);
      assert.deepEqual(await me.evaluate((r) => [...document.querySelectorAll(`${r} .pm-pets .pm-one__gift`)].map((x) => x.textContent).filter(Boolean), ROOT), [], 'it stays a secret');
      await hand.up();
      await next({ type: 'buy', u: 'x9.0', onto: 'p1.1' });
      assert.equal(s.teams[0].line[1].steps, 1);
    }
    // And whoever is wrong reads why it does not work
    await begin(like(team(ROOM, 'p'), team(2, 'q'), { eggs: [{ u: 'x9.0', id: 'snipkin', steps: 0, atk: 3, hp: 3 }] }));
    await hand.drag(await middle(me, named('x9.0')), await middle(me, 'pet-mine-1'));
    assert.equal((await said(me)).length, 1);
    assert.equal(JSON.stringify(await stateOf(me)), JSON.stringify(s));
    // The pillow is for a fifth one. It says so, instead of sending somebody to the end of the line
    await begin(moment((x) => x.phase === 'camp' && x.teams[0].line.length === 3, 3));
    for (const [i, n] of [[2, 1], [0, 2]]) {
      await hand.drag(await middle(me, `pet-mine-${i}`), await middle(me, 'spot-mine-4'));
      assert.deepEqual([(await said(me, n)).at(-1), JSON.stringify(await stateOf(me))], ['Only a fifth pet rests here.', JSON.stringify(s)]);
      await settled(me);
    }
    // Soup for a line in which somebody bakes: everybody gets as much as stands there, whoever is served
    await begin(like(team(ROOM, 'p').reverse(), team(2, 'q'), { treats: [{ u: 't9.0', id: 'soup' }] }));
    await hand.tap(await middle(me, named('t9.0')));
    const promised = await me.evaluate((r) => Object.fromEntries([...document.querySelectorAll(`${r} .pm-pets .pm-one`)].map((x) => [x.dataset.u, Number(x.querySelector('.pm-one__gift').textContent)])), ROOT), fed = s.teams[0].line[2].u, was = s;
    for (const team of s.teams) for (const p of team.line) assert.equal(promised[p.u], SOUP, p.u);
    await hand.tap(await middle(me, named(fed)));
    await next({ type: 'feed', u: 't9.0', to: fed });
    s.teams[0].line.forEach((p, i) => assert.equal(p.hp - was.teams[0].line[i].hp, SOUP + (p.u === fed ? 2 : 0)));
  },

  'the youngest pets: bought, matched by my friend, sent over and sold, and both see it': async (t) => {
    const g = await pair(t, { width: 1280, height: 800 }), run = record(1, 'camp:0', 'camp:3', 'bought:3', 'spoils:3', 'camp:6'), young = TIERS.map((ids) => ids.filter((id) => !OLD.has(id)));
    assert.deepEqual(young.map((ids) => ids.length), [4, 5, 5]);
    await both(g);
    /** From now on both pages write down what flies over them, and what shines. */
    const watched = () => Promise.all(g.seats.map((page) => page.evaluate((r) => {
      window.__flown = [];
      new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.matches?.('.is-flying, .pm-shine')) window.__flown.push(n.matches('.pm-shine') ? 'light' : n.matches('.is-coin') ? 'coin' : 'food'); }).observe(document.querySelector(`${r} .pm-pops`), { childList: true });
    }, ROOT)));
    const bothSee = async (what, name) => { for (const page of g.seats) await page.waitForFunction((x) => window.__flown.includes(x), what, { timeout: 8000, polling: 50 }).catch(() => assert.fail(`${name}: no ${what} on one of the pages`)); };
    const drawn = async (name) => { for (const page of g.seats) await page.waitForFunction(async (r) => { const { isDrawn } = await import('/js/games/packmates/art/creatures.js'); return [...document.querySelectorAll(`${r} [data-creature]`)].every((n) => isDrawn(n.dataset.creature, Number(n.dataset.form) || 1)); }, ROOT, { timeout: 8000, polling: 100 }).catch(() => assert.fail(`${name}: somebody has no drawing`)); };
    const SEEN = { nuggoink: ['sold', 'coin'], berribat: ['sent', 'food'], bulbug: ['matched', 'light'] };
    let s = null;
    for (const [floor, ids] of young.entries()) {
      const n = structuredClone(run[`camp:${floor * 3}`]);
      n.last.n += 1; n.beach = null;
      for (const [seat, team] of n.teams.entries()) Object.assign(team, { gold: 60, relics: [], line: team.line.slice(0, 2), shop: { ...team.shop, eggs: [], treats: [], pets: ids.map((id, i) => ({ u: `y${seat}.${i}`, id, atk: PETS[id].atk, hp: PETS[id].hp, steps: seat, pinned: false })) } });
      s = await put(g, n);
      await compare(g, s);
      await watched();
      for (const [i, id] of ids.entries()) {
        const u = `y0.${i}`, pet = () => s.teams.flatMap((team) => team.line).find((p) => p.u === u), does = async (what, seat, a) => { s = await act(g, s, seat, a); await compare(g, s); if (SEEN[id]?.[0] === what) await bothSee(SEEN[id][1], id); };
        await does('bought', 0, { type: 'buy', u, seat: 0, at: s.teams[0].line.length });
        await drawn(id);
        await does('matched', 1, { type: 'buy', u: `y1.${i}`, onto: u }); // out of the other shop, and it has been matched before: so it evolves
        assert.equal(formOf(pet().steps), 2, id);
        await drawn(nameOf(id, 2));
        await does('sent', 0, { type: 'move', u, seat: 1, at: s.teams[1].line.length });
        await does('sold', 1, { type: 'sell', u });
        assert.equal(pet(), undefined, id);
      }
      await snap(g.seats[0], `young-${floor}`);
    }
    // Berribat, put onto the only pet over there, stands behind it. So that one eats, and as long as it is held one can read that
    const lone = structuredClone(run['camp:0']), berry = (u) => s.log.at(-1).did.filter((x) => x.to === u && x.atk).map((x) => [x.atk, x.hp]);
    lone.last.n += 1; lone.beach = null;
    for (const [seat, x] of lone.teams.entries()) Object.assign(x, { gold: 60, relics: [], line: x.line.slice(0, 1), shop: { ...x.shop, eggs: [], treats: [], foods: [], pets: [{ u: `b${seat}`, id: 'berribat', atk: PETS.berribat.atk, hp: PETS.berribat.hp, steps: 0, pinned: false }] } });
    s = await put(g, lone);
    await compare(g, s);
    const eater = s.teams[1].line[0].u, [page] = g.seats;
    await page.bringToFront();
    await page.locator(named('b0')).hover();
    await page.mouse.down();
    await page.mouse.move(...await middle(page, named(eater)), { steps: 6 });
    assert.equal(await page.locator(`${ROOT} .pm-bring`).innerText(), '+1/+1', 'what it brings');
    await page.mouse.up();
    for (const seat of g.seats) await seat.waitForFunction((n) => window.__mp.state.last.n >= n, s.last.n + 1, { timeout: 8000 });
    s = await both(g);
    assert.deepEqual([s.teams[1].line.map((x) => x.u), berry(eater)], [[eater, 'b0'], [[1, 1]]]);
    // In the morning a coin flies over from Dawnling
    const evening = structuredClone(run['bought:3']), team = evening.teams[0];
    evening.last.n += 1;
    if (team.line.length === ROOM) team.line.pop();
    team.line.push({ ...team.line[0], u: 'y0.9', id: 'dawnling', atk: PETS.dawnling.atk, hp: PETS.dawnling.hp, steps: 0, chili: 0, nut: 0, as: null, sent: false });
    s = await battle(g, await put(g, evening));
    assert.equal(s.phase, 'spoils');
    await watched();
    for (const [seat, a] of advise(s).acts) s = await act(g, s, seat, a);
    assert.deepEqual([s.phase, s.log.at(-1).did.filter((x) => x.by === 'y0.9')], ['camp', [{ by: 'y0.9', gold: 1, seat: 1 }]]);
    await bothSee('coin', 'dawnling');
    await compare(g, s);
  },

  'the drawings of a land are there before anybody gets to it, and no others': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), [me, friend] = g.seats, run = record(1, 'camp:0', 'camp:2', 'bought:2', 'spoils:2', 'camp:3', 'camp:7', 'bought:7');
    const there = () => friend.evaluate(async () => { const [{ isDrawn }, { IDS, WILD_IDS: wild }] = await Promise.all(['art/creatures', 'roster'].map((f) => import(`/js/games/packmates/${f}.js`))); return [...IDS.flatMap((id) => [1, 2, 3].filter((form) => isDrawn(id, form)).map((form) => `${id}.${form}`)), ...wild.filter((id) => isDrawn(id))]; });
    const comes = async (what, list) => { for (const end = Date.now() + 20000; ; await pause(80)) { const has = await there(), late = list.filter((x) => !has.includes(x)); if (!late.length) return; assert.ok(Date.now() < end, `${what}: ${late} did not come`); } };
    const land = (s, floor) => [...TIERS[floor].map((id) => `${id}.1`), ...[0, 1, 2].flatMap((day) => foesOf(s, floor * 3 + day).boards.flat().map((m) => m.id))], tiers = async () => [...new Set((await there()).map((x) => PETS[x.split('.')[0]]?.tier ?? 0))].sort();
    // The first land while we choose our starters, the second one on the last day of the first, and nothing of the third
    let s = await both(g);
    await friend.bringToFront();
    await comes('the first land', land(s, 0));
    for (const name of ['camp:0', 'camp:2']) {
      await pause(800);
      assert.deepEqual(await tiers(), [0, 1], `before ${name}`);
      s = await put(g, run[name]); // only the page of the host is loaded again
      await friend.bringToFront();
      await comes(name, land(s, 0));
    }
    await comes('the second land', land(s, 1));
    await pause(800);
    assert.deepEqual(await tiers(), [0, 1, 2]);
    // So nobody ever sees a shop there with somebody who is not drawn yet
    s = await battle(g, await put(g, run['bought:2']));
    for (const [seat, a] of advise(s).acts) s = await act(g, s, seat, a);
    assert.deepEqual([s.phase, s.day], ['camp', 3]);
    for (const page of g.seats) { await shows(page, 'camp'); assert.deepEqual(await page.evaluate(async (r) => { const { isDrawn } = await import('/js/games/packmates/art/creatures.js'); return [...document.querySelectorAll(`${r} [data-creature]`)].filter((n) => !isDrawn(n.dataset.creature, Number(n.dataset.form) || 1)).map((n) => n.dataset.creature); }, ROOT), []); }
    // They are asked for side by side. One after the other, each would cost a phone that is far away a whole journey
    let now = 0, most = 0;
    for (const page of g.seats) await page.route(/\/(art\/pets|art\/wild|monsters\/art)\/[\w.]+\.js/, async (route) => { most = Math.max(most, now += 1); await pause(400); now -= 1; await route.continue(); });
    s = await put(g, run['camp:7']);
    await compare(g, s);
    assert.ok(most > 4, `${most} at a time`);
    // Whoever comes into the middle of the last land without a single drawing: nobody stands there before all of them can be seen, in the camp and in a fight
    await friend.addInitScript((r) => {
      window.__bare = []; window.__stood = new Set();
      (async function look() {
        const root = document.querySelector(r), all = root && !root.classList.contains('is-gathering') ? [...root.querySelectorAll('.pm-one [data-creature], .pmb-one [data-creature]')].filter((n) => n.getClientRects().length) : [];
        const { isDrawn } = all.length ? await import('/js/games/packmates/art/creatures.js') : {};
        for (const n of all) { window.__stood.add(root.dataset.mode); if (!isDrawn(n.dataset.creature, Number(n.dataset.form)) || (root.dataset.mode === 'now' && !n.querySelector('canvas'))) window.__bare.push(`${root.dataset.mode}: ${n.dataset.creature}.${n.dataset.form}`); }
        requestAnimationFrame(look);
      }());
    }, ROOT);
    const comesBack = async (mode) => {
      await friend.reload();
      await ready(friend);
      await friend.waitForFunction((m) => window.__stood.has(m), mode, { timeout: 20000 });
      assert.deepEqual(await friend.evaluate(() => [...new Set(window.__bare)]), [], mode);
    };
    await friend.bringToFront();
    await comesBack('now');
    await compare(g, s);
    s = await put(g, run['bought:7']);
    for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
    await friend.bringToFront();
    await friend.evaluate(() => sessionStorage.clear()); // it has not seen how this one ends
    await comesBack('fight');
  },

  'the keyboard alone': async (t) => {
    const g = await pair(t, { width: 1280, height: 800 }), run = record(5, 'bought:3', 'spoils:3'), [me] = g.seats, key = async (...keys) => { for (const k of keys) { await me.keyboard.press(k); await pause(20); } };
    const morning = (there) => moment((x) => x.phase === 'camp' && x.day === 3 && there(x.teams[1].line.length) && x.teams[0].line.length > 0 && x.teams[0].line.length < ROOM && x.teams[0].gold > 3 && x.teams[0].shop.pets.some(Boolean), 5);
    await both(g);
    let s = await put(g, morning((n) => n < ROOM));
    await compare(g, s);
    await me.bringToFront();
    const here = (id) => me.waitForSelector(`${at(id)}:not(.is-coming)`), focus = (id) => me.locator(at(id)).focus(), focused = () => me.evaluate(() => { const { u, testid } = document.activeElement.dataset; return u ?? testid ?? document.activeElement.tagName; });
    const next = async (a) => { const n = reduce(s, a, { seat: 0, now: 0 }); assert.notEqual(n, s, JSON.stringify(a)); assert.deepEqual(await both(g, n.last.n), n, JSON.stringify(a)); s = n; };
    await me.evaluate(() => document.activeElement.blur());
    await key('ArrowDown');
    assert.equal(await me.evaluate((r) => document.activeElement.matches(`${r} .pm-market.is-mine .pm-one`), ROOT), true, 'the first arrow key goes to my shop, past the buttons of the page');
    await key('Escape');
    // What is held keeps the focus and its card, until an arrow goes to a place for it. Escape puts it down, and closes the card
    const pet = s.teams[0].shop.pets.find(Boolean), i = s.teams[0].shop.pets.indexOf(pet);
    await focus(`shop-mine-${i}`);
    await key('Enter');
    assert.deepEqual([await focused(), await me.evaluate((r) => [document.querySelector(r).matches('.is-choosing'), document.querySelector(`${r} .pm-tip`).hidden], ROOT)], [pet.u, [true, false]], 'the focus stays with what I hold');
    await key('ArrowUp');
    assert.equal(await me.evaluate((r) => document.activeElement.matches(`${r} .is-target`), ROOT), true, 'the focus is on a place for it');
    await key('Escape');
    assert.deepEqual([await focused(), await me.evaluate((r) => [document.querySelector(r).matches('.is-choosing'), document.querySelector(`${r} .pm-tip`).hidden], ROOT)], [pet.u, [false, true]]);
    // Into a line, and from there over to my friend with the arrow keys
    await key('Enter', 'ArrowUp', 'Enter');
    s = await both(g, s.last.n + 1);
    assert.deepEqual([s.log.at(-1).type, s.log.at(-1).u], ['buy', pet.u]);
    await shows(me, s.phase);
    const mine = s.teams[0].line[0];
    await focus('pet-mine-0'); await key('Enter');
    let path;
    const climb = async () => {
      const there = () => /^spot-theirs/.test(path.at(-1)) || s.teams[1].line.some((p) => p.u === path.at(-1));
      path = [await focused()];
      while (!there() && path.length < 7) { await key('ArrowUp'); path.push(await focused()); }
      assert.ok(there(), `the arrow goes up to the other board: ${path}`);
    };
    await climb();
    await key('Enter');
    s = await both(g, s.last.n + 1);
    assert.ok(s.log.at(-1).u === mine.u && !s.teams[0].line.some((p) => p.u === mine.u), `it went up to the other board: ${path}, ${JSON.stringify(s.log.at(-1))}`);
    await settled(me);
    await shows(me, s.phase);
    // A coin, a pin, a sale
    if (s.teams[0].gold) { await focus('gold-mine'); await key('Enter', 'ArrowUp'); assert.equal(await focused(), 'lane-theirs'); await key('Enter'); await next({ type: 'coin', morning: s.morning }); await key('Escape'); }
    const other = s.teams[0].shop.pets.find(Boolean);
    if (other) { await focus(`shop-mine-${s.teams[0].shop.pets.indexOf(other)}`); await key('Enter'); await here('pin'); await focus('pin'); await key('Enter'); await next({ type: 'pin', u: other.u }); assert.equal(await focused(), other.u); }
    const sold = s.teams[0].line.at(-1);
    await focus(`pet-mine-${s.teams[0].line.length - 1}`); await key('Enter'); await here('sell'); await focus('sell'); await key('Enter'); if (isGrown(s, sold.u)) { await here('sell'); await key('Enter'); } await next({ type: 'sell', u: sold.u });
    // Without room over there Enter offers mine for theirs
    s = await put(g, morning((n) => n === ROOM));
    await me.bringToFront();
    await focus('pet-mine-0'); await key('Enter');
    await climb();
    await key('Enter');
    await next({ type: 'offer', u: s.teams[0].line[0].u, for: path.at(-1) });
    await key('Escape');
    // The evening, the fight, and what comes after it
    s = await put(g, run['bought:3']);
    await shows(me, 'camp');
    s = await act(g, s, 1, { type: 'ready', on: true, morning: s.morning });
    await me.bringToFront();
    await focus('ready'); await key('Enter'); await next({ type: 'ready', on: true, morning: s.morning });
    await me.waitForSelector(`${ROOT}[data-mode="fight"][data-awake="true"]`, { timeout: 5000 }).then(async () => { await click(g.seats[1], 'skip'); await me.bringToFront(); await focus('skip'); await key('Enter'); }).catch(() => {}); // it may be over already. It ends when both want that
    await shows(me, 'spoils');
    await settled(me);
    assert.match(await focused(), /^pick-/, 'the first thing on the table has the focus');
    await key('ArrowRight', 'Enter');
    s = await both(g, s.last.n + 1);
    assert.equal(s.picks[0], s.offer[1]);
  },

  'a late click does nothing else': async (t) => {
    const g = await pair(t, { width: 1280, height: 800, speed: 1 }), run = record(5, 'camp:3', 'bought:3', 'spoils:3'), [me, friend] = g.seats, many = async ([x, y], ms) => { for (const end = Date.now() + ms; Date.now() < end; await pause(45)) await me.mouse.click(x, y); };
    await both(g);
    const latest = (s) => s.log.at(-1).id, mine = (s, since) => s.log.slice(s.log.findIndex((e) => e.id === since) + 1).filter((e) => e.seat === 0).map((e) => e.type); // what I have done since then
    // My friend is ready. I press the button, and press again
    let s = await put(g, run['bought:3']);
    s = await act(g, s, 1, { type: 'ready', on: true, morning: s.morning });
    await shows(me, 'camp');
    await me.mouse.dblclick(...await middle(me, 'ready'));
    s = await both(g, s.last.n + 1);
    assert.deepEqual([s.battle.morning, await me.locator(ROOT).getAttribute('data-mode')], [run['bought:3'].morning, 'fight'], 'the fight has begun, and is not skipped at once');
    // Skip, again and again: nothing is taken from the table that comes there
    await friend.bringToFront();
    await friend.waitForSelector(`${ROOT}[data-mode="fight"][data-awake="true"]`);
    await click(friend, 'skip');
    assert.deepEqual([await friend.locator(ROOT).getAttribute('data-mode'), await friend.locator(at('skip')).getAttribute('aria-pressed')], ['fight', 'true'], 'it ends when both want that');
    await me.bringToFront();
    await me.waitForSelector(`${ROOT}[data-mode="fight"][data-awake="true"]`);
    await many(await middle(me, 'skip'), 600);
    assert.deepEqual(mine(await stateOf(me), latest(s)), [], 'after the fight');
    // The other one takes something as well, and I keep pressing where my card was
    await shows(me, 'spoils');
    await me.locator(at(`pick-${s.offer[1]}`)).waitFor();
    await pause(700);
    const card = await middle(me, `pick-${s.offer[1]}`);
    await me.mouse.click(...card);
    s = await both(g, s.last.n + 1);
    const taken = latest(s);
    await friend.evaluate((a) => window.__mp.api.dispatch(a), { type: 'pick', id: s.offer[0] });
    await many(card, 1200);
    s = await both(g, s.last.n + 1);
    assert.deepEqual(mine(s, taken), [], 'the table has gone, and nothing on the page behind it was pressed');
    // Sell has a place of its own, and "Roll" stays. Whoever has evolved is not gone with a double click: the first press asks
    s = await put(g, moment((x) => x.phase === 'camp' && x.teams[0].line.some((p) => isGrown(x, p.u)) && x.teams[0].line.filter((p) => !isGrown(x, p.u)).length > 1, 5));
    await shows(me, 'camp');
    const seatOf = (grown) => `pet-mine-${s.teams[0].line.findIndex((p) => isGrown(s, p.u) === grown)}`, bar = async () => [...await middle(me, 'roll'), ...await middle(me, 'ready')].map(Math.round), rest = await bar();
    await me.mouse.dblclick(...await middle(me, seatOf(false)));
    assert.deepEqual(mine(await stateOf(me), latest(s)), [], 'the other half of a double click on a pet sells nobody');
    await me.keyboard.press('Escape');
    await click(me, seatOf(false));
    await me.waitForSelector(`${at('sell')}:not(.is-coming)`);
    assert.deepEqual(await bar(), rest, 'everything else in the bar stays where it is');
    await me.mouse.dblclick(...await middle(me, 'sell'));
    let sold = await both(g, s.last.n + 1);
    await pause(300);
    assert.deepEqual(mine(await stateOf(me), latest(s)), ['sell']);
    s = sold;
    await click(me, seatOf(true));
    await me.waitForSelector(`${at('sell')}:not(.is-coming)`);
    await me.mouse.dblclick(...await middle(me, 'sell'));
    await pause(300);
    assert.deepEqual([mine(await stateOf(me), latest(s)), (await me.locator(at('sell')).textContent()).endsWith('?')], [[], true]);
    await click(me, 'sell');
    sold = await both(g, s.last.n + 1);
    assert.deepEqual(mine(sold, latest(s)), ['sell']);
    // A press that has begun somewhere else does not count
    await pause(1000);
    await me.evaluate((q) => { document.querySelector(q).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); }, at('ready'));
    await pause(150);
    assert.equal((await stateOf(me)).last.n, sold.last.n);
    // What I press is bought by my friend before I let go
    s = await put(g, moment((x) => x.phase === 'camp' && x.day === 3 && x.teams[1].line.length < ROOM && x.teams[1].gold > 5 && x.teams[1].shop.pets.some(Boolean), 5));
    await shows(me, 'camp');
    const there = s.teams[1].shop.pets.findIndex(Boolean), [px, py] = await middle(me, `shop-theirs-${there}`);
    await me.mouse.move(px, py); await me.mouse.down();
    await friend.evaluate(([u, at]) => window.__mp.api.dispatch({ type: 'buy', u, seat: 1, at }), [s.teams[1].shop.pets[there].u, s.teams[1].line.length]);
    await me.waitForFunction((k) => window.__mp.state.last.n > k, s.last.n);
    await me.mouse.up();
    const after = await both(g, s.last.n + 1);
    assert.deepEqual(mine(after, latest(s)), []);
    await compare(g, after);
  },

  'we both hammer Skip while a fight ends': async (t) => {
    const run = record(1, 'bought:0', 'bought:1', 'bought:2');
    for (const size of [{ width: 390, height: 844, touch: true }, { width: 1280, height: 720 }, { width: 844, height: 390, touch: true }]) {
      const g = await pair(t, { ...size, speed: 1 }), [me] = g.seats;
      await both(g);
      for (const [phase, state] of [['spoils', facing(run['bought:2'], 'beamouth')], ['lost', weak(run['bought:1'], 3)], ['spoils', run['bought:0']]]) {
        const name = `day ${state.day}, ${phase}, ${size.width}x${size.height}`, spots = [];
        let s = await put(g, state);
        for (const [seat, page] of g.seats.entries()) { await shows(page, 'camp'); const a = { type: 'ready', on: true, morning: s.morning }; s = reduce(s, a, { seat, now: 0 }); await page.evaluate((x) => window.__mp.api.dispatch(x), a); }
        await both(g, s.last.n);
        for (const page of g.seats) { await page.bringToFront(); await page.waitForSelector(`${ROOT}[data-mode="fight"]`, { timeout: 8000 }); spots.push(await middle(page, 'skip')); }
        for (let end = 0, last = Date.now() + 60000; !end || Date.now() < end;) {
          assert.ok(Date.now() < last, `${name}: it ends`);
          for (const [i, page] of g.seats.entries()) { await page.bringToFront(); await page.mouse.click(...spots[i]); }
          if (!end && (await Promise.all(g.seats.map((p) => p.locator(ROOT).getAttribute('data-mode')))).every((m) => m !== 'fight')) end = Date.now() + 1800;
        }
        assert.deepEqual(await both(g), s, `${name}: nobody has pressed what came there`);
        for (const page of g.seats) await shows(page, phase);
        if (phase !== 'lost') continue;
        // Whoever has a finger just where the new button comes has to wait as well, and then it takes one press
        await click(me, 'again');
        await me.waitForSelector(`${ROOT}[data-mode="fight"][data-awake="true"]`);
        const hasty = me.evaluate((r) => new Promise((ok) => {
          const root = document.querySelector(r), b = root.querySelector('[data-testid="next"]'), send = (type, Kind) => b.dispatchEvent(new Kind(type, { bubbles: true, detail: 1 }));
          let presses = 0, since = 0;
          const timer = setInterval(() => {
            if (b.hidden) return;
            since ||= performance.now();
            if (performance.now() - since > 650) { clearInterval(timer); ok([presses > 4, root.dataset.mode, b.classList.contains('is-coming')]); return; }
            presses++; send('pointerdown', PointerEvent); send('pointerup', PointerEvent); send('click', MouseEvent);
          }, 40);
        }), ROOT);
        await click(me, 'skip');
        assert.deepEqual(await hasty, [true, 'after', true], name);
        await click(me, 'next');
        await shows(me, 'camp');
      }
      await g.close?.();
    }
  },

  'a boss roars, and nothing stops: from Ready to the result nobody presses anything': async (t) => {
    const plain = moment((x) => x.phase === 'camp' && x.day === 0);
    for (const [size, ids] of [[{ width: 360, height: 640, touch: true }, BOSSES], [{ width: 640, height: 360, touch: true }, BOSSES], [{ width: 1280, height: 720 }, ['beamouth', 'ashcendant', 'rocumulus']]]) {
      const g = await pair(t, { ...size, speed: 8 });
      await both(g);
      for (const id of ids) {
        let s = await put(g, facing(plain, id));
        for (const page of g.seats) await follow(page);
        for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
        for (const page of g.seats) await shows(page, s.phase);
        const { steps } = fight(s.battle), name = `${id}, ${size.width}x${size.height}`, sentence = angryLine(WILD[id].rule, 'Now');
        assert.deepEqual([s.battle.won, s.phase, steps.filter((e) => e.t === 'roar').length], [true, s.battle.day === DAYS - 1 ? 'over' : 'spoils', 1], name);
        for (const page of g.seats) {
          const beats = await page.evaluate(() => window.__beats), i = beats.findIndex((b) => b.t === 'roar'), next = beats[i + 2];
          assert.deepEqual(beats.map((b) => b.t), steps.map((e) => e.t), `${name}: all of it is shown, one after the other`);
          assert.ok(beats.slice(0, i).every((b) => b.t !== 'clash' || b.hp * 2 > HALVED) && beats[i].hp * 2 <= HALVED, `${name}: it roars at half of its health: ${beats.map((b) => b.hp)}`);
          assert.deepEqual([beats[i + 1].angry, beats.filter((b) => b.angry).length, beats[i + 1].news], [true, 1, `${nameOf(id)}: ${sentence}`], name);
          assert.deepEqual([next.t, next.mad, next.word, next.lies], ['clash', [true, true], sentence, []], `${name}: and while the next clash goes on, one can read why`);
        }
      }
      await t.contexts.pop().close();
    }
  },

  'ten abilities of a fight: one sees whom a chameleon copies, and nothing lies on attack and health': async (t) => {
    const plain = moment((x) => x.phase === 'camp' && x.day === 0), wild = (atk, hp) => ({ ...plain, foes: { together: false, boards: [0, 1].map((b) => [0, 1].map((i) => ({ u: `w0.${b}.${i}`, id: b ? 'lullamp' : 'grumbuoy', atk, hp }))) } });
    const fights = [
      lined(wild(4, 40), ['sprunk.2.9.60 fuzzap.2.6.20 dambino.0.5.12', 'kilnling.0.9.50 brrdling.2.6.20 flamselfly.2.6.20']),
      lined(wild(14, 40), ['dambino.2.8.24 flickeleon.2.7.30 peaglow.2.6.20', 'emberant.2.9.8 pinecurl.2.6.30 hearthpup.2.8.40']),
      lined(facing(plain, 'beamouth', { atk: 12, hp: 420 }), ['sprunk.2.12.60 fuzzap.2.12.40 brrdling.2.10.40 flamselfly.2.10.40', 'emberant.2.12.20 pinecurl.2.10.40 flickeleon.2.10.40 hearthpup.2.12.60']),
    ];
    const seen = new Set();
    for (const size of [{ width: 360, height: 640, touch: true }, { width: 640, height: 360, touch: true }]) {
      const g = await pair(t, { ...size, speed: 2.5 });
      await both(g);
      for (const [i, state] of fights.entries()) {
        let s = await put(g, state);
        for (const page of g.seats) await uncovered(page);
        for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
        for (const page of g.seats) await page.waitForSelector(`${ROOT}[data-phase]:not([data-mode="fight"])[data-awake="true"]`, { timeout: 60000 });
        const { steps } = fight(s.battle), copies = Object.fromEntries(steps.filter((e) => e.key === 'mimic').map((e) => [e.by, e.like]));
        for (const e of steps) { seen.add(e.key); for (const h of e.hits ?? []) for (const x of h.how ?? []) seen.add(x); }
        for (const [seat, page] of g.seats.entries()) assert.deepEqual(await page.evaluate(() => [window.__worn, window.__covered]), [copies, []], `fight ${i} on ${size.width}x${size.height}, seat ${seat}`);
      }
      await t.contexts.pop().close();
    }
    for (const key of ['dam', 'dazzle', 'mimic', 'huddle', 'rev', 'shade', 'dive', 'rally', 'curl', 'guard']) assert.ok(seen.has(key), `${key} happened`);
  },

  'after the roar: whoever comes back, and whoever watches it again': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true, speed: 1 }), [me, friend] = g.seats, roared = (page) => page.waitForFunction(() => window.__beats?.some((b) => b.t === 'roar'), null, { timeout: 60000, polling: 30 });
    await both(g);
    // It is healed when it roars, and too strong for us
    let s = await put(g, facing(moment((x) => x.phase === 'camp' && x.day === 0), 'thunderhart', { atk: 40, hp: 300 }));
    for (const page of g.seats) await follow(page);
    for (const seat of [0, 1]) s = await act(g, s, seat, { type: 'ready', on: true, morning: s.morning });
    assert.deepEqual([s.battle.won, s.phase], [false, 'camp']);
    await friend.bringToFront();
    await roared(friend);
    await me.reload(); await ready(me);
    await me.waitForSelector(`${ROOT}[data-mode="fight"]`, { timeout: 15000 });
    await follow(me);
    await me.waitForSelector(`${ROOT} .pmb-one.is-big.is-angry`, { state: 'attached', timeout: 15000 }); // whoever comes back finds it as angry as it is by now
    assert.equal(await me.locator(`${ROOT} .pmb .pm-land.is-fight`).evaluate((n) => n.classList.contains('is-angry')), true);
    for (const page of [friend, me]) await shows(page, 'lost');
    const stays = await friend.evaluate(() => window.__word.gone - window.__word.came);
    assert.ok(stays > 2900 && stays < 4200, `the sentence is there for ${stays} ms`);
    // Once more, alone: the same fight with the same roar, and it goes on to its end by itself
    await me.evaluate((n) => { window.__mp.speed = n; window.__beats = []; }, SPEED);
    await click(me, 'again');
    await me.waitForSelector(`${ROOT}[data-mode="fight"]`);
    await shows(me, 'lost');
    assert.deepEqual(await me.evaluate(() => window.__beats.map((b) => b.t)), fight(s.battle).steps.map((e) => e.t));
    for (const page of g.seats) await click(page, 'next');
    await compare(g, s);
  },

  'what my friend is doing, and waiting for them': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), run = record(1, 'camp:0'), [me, friend] = g.seats;
    await both(g);
    let s = await put(g, run['camp:0']);
    await compare(g, s);
    await me.bringToFront();
    // Whoever has chosen something sees where it can go: its card does not lie on the places
    for (const [i, x] of s.teams[0].shop.pets.entries()) {
      if (!x) continue;
      await click(me, `shop-mine-${i}`);
      await me.waitForSelector(`${ROOT} .pm-tip:not([hidden])`);
      assert.deepEqual(await me.evaluate((r) => {
        const c = document.querySelector(`${r} .pm-tip`).getBoundingClientRect(), inside = (n) => { const b = n.getBoundingClientRect(), px = b.x + b.width / 2, py = b.bottom - b.height * 0.2; return px > c.left && px < c.right && py > c.top && py < c.bottom; };
        return [...document.querySelectorAll(`${r} .pm-lane.is-mine .pm-spot.is-target`)].filter(inside).map((n) => n.dataset.testid);
      }, ROOT), [], `the card of number ${i} lies on a place`);
      await me.keyboard.press('Escape');
    }
    // My friend drags something over to me. On my page it is on its way as well, and lands where I saw it
    const hand = await finger(friend), n = s.teams[0].line.length, i = s.teams[1].shop.pets.findIndex(Boolean), pet = s.teams[1].shop.pets[i];
    const peer = () => me.evaluate((r) => { const x = document.querySelector(`${r} .pm-peer`), m = new DOMMatrix(getComputedStyle(x).transform), b = x.parentElement.getBoundingClientRect(); return x.hidden ? null : [m.e + b.left, m.f + b.top]; }, ROOT);
    const until = async (what, ok) => { for (const end = Date.now() + 4000; !(await ok()); await pause(30)) if (Date.now() > end) assert.fail(`${what}: ${await peer()}`); };
    const near = (id) => async () => { const p = await peer(), m = await middle(me, id); return p && Math.hypot(p[0] - m[0], p[1] - m[1]) < 24; };
    await friend.bringToFront();
    await hand.down(await middle(friend, `shop-mine-${i}`));
    await hand.move(await middle(friend, `spot-theirs-${n}`));
    await until('what my friend holds is above my place', near(`spot-mine-${n}`));
    await hand.up();
    s = await both(g, s.last.n + 1);
    assert.equal(s.teams[0].line.at(-1).u, pet.u);
    await until('it has been let go', async () => !(await peer()));
    // Whatever else comes this way is looked at, and nothing comes of it
    const junk = [null, 7, 'x', [], {}, { u: {} }, { u: 'x'.repeat(1e5), a: 1 }, { u: '__proto__', a: { onto: 'constructor' } }, { u: 'coin', a: { type: 'coin' }, d: 1 }, { u: 'coin', a: { type: 'sell' }, d: true },
      ...[1, 'x', [], { type: 'move', seat: 9, at: -1 }, { type: 'move', seat: 0, at: 1e9 }, { type: 'move', seat: '0', at: '0' }, { type: 'feed', to: '__proto__' }, { onto: { u: 1 } }, { type: 'move', seat: 0, at: 4 }].map((a) => ({ u: pet.u, a, d: true }))];
    for (const m of junk) { await friend.evaluate((x) => window.__mp.api.send('pm.hand', x), m); await pause(20); }
    await friend.evaluate(() => window.__mp.api.send('pm.hand', null));
    await until('nothing is left of it', async () => !(await peer()));
    await compare(g, s);

    // I am ready and wait: the page says for whom, everything can be looked at, and I can change my mind
    s = await act(g, s, 0, { type: 'ready', on: true, morning: s.morning });
    assert.match(await me.locator(`${at('news')}:visible`).innerText(), /not ready yet/);
    await click(me, 'pet-mine-0');
    await me.waitForSelector(`${ROOT} .pm-tip:not([hidden])`);
    await me.keyboard.press('Escape');
    s = await act(g, s, 0, { type: 'ready', on: false, morning: s.morning });
    assert.equal(s.teams[0].ready, false);
  },

  'two full sides: one for the other': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), [me, friend] = g.seats;
    await both(g);
    const s0 = moment((x) => x.phase === 'camp' && x.day === 4 && x.teams.every((y) => y.line.length > 1), 5), many = (seat) => Array.from({ length: ROOM }, (_, i) => ({ ...s0.teams[seat].line[0], u: `n${seat}.${i}`, id: ['finlet', 'squoak', 'snipkin', 'beatkin', 'cinderpaw'][(i + seat * 2) % 5], steps: 0, sent: false }));
    let s = await put(g, { ...s0, teams: s0.teams.map((x, i) => ({ ...x, line: many(i), wish: null, offer: null })) });
    await compare(g, s);
    const mine = s.teams[0].line[3], hers = s.teams[1].line.find((p) => p.id !== mine.id), [a, b] = [await finger(me), await finger(friend)];
    // I let go of mine on one of hers: the face of mine stands there on both pages
    await me.bringToFront();
    await a.drag(await middle(me, named(mine.u)), await middle(me, named(hers.u)));
    s = await both(g, s.last.n + 1);
    assert.deepEqual(s.teams[0].offer, { u: mine.u, for: hers.u });
    for (const page of g.seats) assert.equal(await page.locator(`${named(hers.u)} .pm-one__deal .pm-art`).getAttribute('data-creature'), mine.id);
    // I take it back, and offer it again
    await a.tap(await middle(me, named(mine.u))); await a.tap(await middle(me, 'swap'));
    s = await both(g, s.last.n + 1);
    assert.equal(s.teams[0].offer, null);
    await a.drag(await middle(me, named(mine.u)), await middle(me, named(hers.u)));
    s = await both(g, s.last.n + 1);
    // She looks at it, says yes, and the two change places
    await friend.bringToFront();
    await settled(friend);
    await b.tap(await middle(friend, named(hers.u)));
    assert.match(await friend.locator(`${ROOT} .pm-tip`).innerText(), /Ana offers/);
    await b.tap(await middle(friend, 'swap'));
    s = await both(g, s.last.n + 1);
    assert.deepEqual([s.log.at(-1).type, s.teams[1].line.some((p) => p.u === mine.u && p.sent), s.teams[0].line.some((p) => p.u === hers.u && p.sent), s.teams[0].offer], ['swap', true, true, null]);
    await compare(g, s);
    for (const page of g.seats) for (const u of [mine.u, hers.u]) assert.equal(await page.locator(`${named(u)} .pm-one__came svg`).count(), 1, 'whoever has come over today says so');
    // Nobody goes over twice a day
    await friend.bringToFront();
    await settled(friend);
    await overhear(friend);
    await b.drag(await middle(friend, named(mine.u)), await middle(friend, named(s.teams[0].line[0].u)));
    assert.match((await said(friend)).join(), /over today/);
    assert.deepEqual(await stateOf(friend), s);
  },

  'how a fight ends stays a secret until it is over': async (t) => {
    const g = await pair(t, { width: 1280, height: 800, speed: 1 }), run = record(1, 'bought:0', 'bought:1', 'bought:2'), [me, friend] = g.seats;
    await both(g);
    const top = (page) => page.evaluate((r) => { const q = (x) => document.querySelector(`${r} ${x}`), all = (x) => document.querySelectorAll(`${r} ${x}`).length; return { done: all('.pm-stop.is-done'), hearts: all('.pm-hearts i:not(.is-gone)'), count: q('.pm-count').textContent, mode: document.querySelector(r).dataset.mode, seats: [...document.querySelectorAll('[data-testid^="seat-"]')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()) }; }, ROOT);
    const begin = async (state) => {
      let s = await put(g, state);
      const a = { type: 'ready', on: true, morning: s.morning };
      for (const [seat, page] of g.seats.entries()) { await shows(page, 'camp'); s = reduce(s, a, { seat, now: 0 }); await page.evaluate((x) => window.__mp.api.dispatch(x), a); }
      s = await both(g, s.last.n);
      for (const page of g.seats) await page.waitForSelector(`${ROOT}[data-mode="fight"]`, { timeout: 8000 });
      return s;
    };
    for (const [name, state, won] of [['won', run['bought:0'], true], ['a boss', facing(run['bought:2'], 'beamouth'), true], ['lost', weak(run['bought:1'], 3), false]]) {
      const before = await (async () => { const s = await put(g, state); await compare(g, s); return top(me); })(), s = await begin(state);
      assert.equal(s.battle.won, won);
      for (const page of g.seats) { await page.bringToFront(); await pause(500); const now = await top(page); assert.deepEqual([now.mode, now.done, now.hearts, now.count], ['fight', before.done, before.hearts, before.count], `${name}: nothing at the top has changed yet`); assert.ok(!now.seats.some((x) => /choosing|shopping/.test(x)), `${name}: ${now.seats}`); }
      // Whoever comes back in the middle of it sees it from the beginning
      for (const page of g.seats) {
        await page.reload(); await ready(page);
        await page.waitForSelector(`${ROOT}[data-mode="fight"][data-awake="true"]`, { timeout: 15000 });
        const now = await top(page);
        assert.deepEqual([now.done, now.hearts, now.count], [before.done, before.hearts, before.count], `${name}: neither after a reload`);
      }
      for (const page of g.seats) { await page.bringToFront(); await click(page, 'skip'); } // it ends when both want that
      for (const page of g.seats) { await page.bringToFront(); await shows(page, won ? 'spoils' : 'lost'); const now = await top(page); assert.deepEqual([now.done, now.hearts], won ? [before.done + 1, before.hearts] : [before.done, before.hearts - 1]); }
      // And whoever has seen it does not see it again
      await friend.reload(); await ready(friend); await shows(friend, won ? 'spoils' : 'lost');
      if (!won) for (const page of g.seats) await click(page, 'next');
    }
  },

  'with the sound off': async (t) => {
    const g = await pair(t, { width: 1280, height: 800, muted: true }), run = record(1, 'bought:2'), heard = () => Promise.all(g.seats.map((p) => p.evaluate(() => window.__heard)));
    await both(g);
    let s = await put(g, run['bought:2']);
    s = await battle(g, s);
    assert.deepEqual(await heard(), [0, 0], 'nothing sounds');
    // And with it on again: so that this part knows what it is listening to
    await g.seats[0].bringToFront();
    await g.seats[0].locator('[data-testid="toggle-sound"]').click();
    await click(g.seats[0], s.phase === 'spoils' ? `pick-${s.offer[0]}` : 'ready');
    await pause(400);
    assert.ok((await heard())[0] > 0, 'it sounds again');
  },

  'everything fits, on every screen and beside the chat': async (t) => {
    const ours = ['starter:0', 'relic:0', 'camp:0', 'bought:2', 'spoils:6', 'over:0'], theirs = ['camp:4', 'bought:4', 'bought:7'], run = record(1, ...ours), hard = record(5, ...theirs), big = (s) => s.phase === 'camp' && s.foes.together && s.day % 3 === 1 && s.teams.every((x) => x.relics.length > 2), odd = { elite: moment(big), full: full(moment((s) => s.phase === 'camp' && s.day > 6 && s.teams.every((x) => x.shop.pets.filter(Boolean).length > 2))) }, touch = [[360, 640], [390, 664], [390, 844], [430, 932], [844, 390], [667, 375], [640, 360]], mouse = [[1024, 700], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [768, 1024], [840, 760]], only = flag('size')?.split('=')[1].split('x').map(Number), wrong = [];
    for (const [w, h] of [...touch, ...mouse]) {
      if (only && (only[0] !== w || only[1] !== h)) continue;
      const g = await pair(t, { width: w, height: h, touch: touch.some((s) => s[0] === w && s[1] === h) }), page = g.seats[1];
      await both(g);
      for (const [states, name] of [[run, 'starter:0'], [run, 'relic:0'], [run, 'camp:0'], [run, 'bought:2'], [hard, 'camp:4'], [hard, 'bought:4'], [run, 'spoils:6'], [hard, 'bought:7'], [odd, 'elite'], [odd, 'full'], [run, 'over:0']]) {
        const s = await put(g, states[name]);
        await shows(page, s.phase);
        if (name === 'full') await compare(g, s); // nothing of it was thrown away on the way
        if (s.phase === 'over') await page.waitForSelector(`${at('pm-end')}[data-now="done"]`, { timeout: 60000 });
        await settled(page);
        wrong.push(...(await page.evaluate(misfits, ROOT)).map((x) => `${w}x${h}, ${name}: ${x}`));
        await snap(page, `fits-${w}x${h}-${name.replace(':', '-')}`);
        if (name === 'full') for (const id of ['shop-mine-0', 'pet-theirs-0', 'pet-mine-0']) { // with the button that belongs to it: "Pin", "Swap", "Sell"
          await click(page, id);
          await page.waitForSelector(`${ROOT} .pm-bar > :is(.is-sell, .is-pin, .is-ask):not([hidden], .is-coming)`);
          wrong.push(...(await page.evaluate(misfits, ROOT)).map((x) => `${w}x${h}, ${name}, ${id}: ${x}`));
          await snap(page, `fits-${w}x${h}-${id}`);
          await page.keyboard.press('Escape');
        }
        if (name !== 'bought:4') continue;
        await page.locator('[data-testid="chat"]').click();
        await settled(page);
        wrong.push(...(await page.evaluate(misfits, ROOT)).map((x) => `${w}x${h}, ${name}, with the chat: ${x}`));
        await snap(page, `fits-${w}x${h}-chat`);
        await page.locator('[data-testid="chat"], [data-testid="chat-close"]').last().click();
      }
      await t.contexts.pop().close();
    }
    assert.deepEqual(wrong, []);
  },

  'a drawing that the server refuses is asked for again': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true }), [me, friend] = g.seats, run = record(1, 'starter:0', 'camp:1');
    await both(g);
    /** On my page the first requests for this file are refused, as GitHub's server does it now and then. Returns what was asked for. */
    const refuse = async (file, times) => {
      const asked = [];
      await me.route((url) => url.pathname.endsWith(`/art/${file}.js`), (route) => { asked.push(new URL(route.request().url()).search.replace(/\d+/, 'n')); return asked.length > times ? route.continue() : route.fulfill({ status: 503 }); });
      return asked;
    };
    const comes = async (what, look) => { for (const end = Date.now() + 20000; !(await look()); await pause(100)) assert.ok(Date.now() < end, `${what}: the drawing has come`); };
    const fileOf = (id, form = 1) => { const [folder, file] = placeOf(id, form); return folder === 'old' ? file : `${folder}/${file}`; };
    // The starters. Whatever stands in for a drawing has no eyes
    const [first] = run['starter:0'].offer, one = await refuse(fileOf(first), 1);
    await put(g, run['starter:0']);
    await comes(first, () => me.evaluate(([r, id]) => !!document.querySelector(`${r} [data-creature="${id}"][data-form="1"] [data-part="eyes"]`), [ROOT, first]));
    assert.deepEqual(one, ['', '?again=n']);
    // A wild one in the camp, and it is refused twice
    const { id } = run['camp:1'].foes.boards[0][0], two = await refuse(fileOf(id), 2);
    await put(g, run['camp:1']);
    await comes(id, () => me.evaluate(async ([r, name]) => {
      const [{ isDrawn }, { figure }] = await Promise.all(['creatures', 'picture'].map((f) => import(`/js/games/packmates/art/${f}.js`)));
      if (!isDrawn(name)) return false;
      const there = document.querySelector(`${r} .pm-foes [data-creature="${name}"]`), fresh = figure(name, 1, Math.min(there.clientWidth, there.clientHeight)), look = (n) => [...n.querySelectorAll('canvas')].map((c) => c.toDataURL()).join();
      await fresh.ready;
      return look(there) !== '' && look(there) === look(fresh);
    }, [ROOT, id]));
    assert.deepEqual(two, ['', '?again=n', '?again=n']);
    // What an evolution and the album have read of it while it was not there: in the end both pages show the same
    const three = await refuse('pets/fusling.3', 1), read = (page) => page.evaluate(async () => {
      const [{ artFor }, { openBook }, { creature, loadCreature: load }] = await Promise.all(['moments/evolve.js', 'moments/book.js', 'art/creatures.js'].map((f) => import(`/js/games/packmates/${f}`)));
      const draw = (name, form) => creature(name, form, 'test'), { b, young } = await artFor({ w: 390, h: 760, load, draw }, 'fusling', 3, 'fire');
      window.__book ??= openBook({ album: { have: new Set(['fusling.3']), levels: {}, fresh: new Set() }, load, draw, sound() {} });
      return [b.near.slice(0, 4000).join(), young(60).toDataURL(), document.querySelector('[data-word="fusling.3"] canvas')?.toDataURL() ?? ''];
    });
    let right = [''];
    await comes('the album of the friend', async () => { await friend.bringToFront(); right = await read(friend); return right.every(Boolean); });
    await me.bringToFront();
    await comes('fusling', async () => JSON.stringify(await read(me)) === JSON.stringify(right));
    assert.deepEqual(three, ['', '?again=n']);
    // The browser itself complains about every refusal, and about nothing else
    const refused = t.problems.filter((p) => /console: .*\b503\b/.test(p));
    assert.equal(refused.length, 4);
    t.problems.splice(0, t.problems.length, ...t.problems.filter((p) => !refused.includes(p)));
  },

  'without movement': async (t) => {
    const g = await pair(t, { width: 390, height: 844, touch: true, reducedMotion: 'reduce', speed: 6 }), run = record(1, 'camp:2', 'bought:2', 'spoils:2', 'over:0');
    const moving = (page) => page.evaluate((r) => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1 && document.querySelector(r).contains(a.effect?.target)).map((a) => `${a.animationName ?? a.transitionProperty ?? 'animate'} on ${a.effect.target.getAttribute('class')}`), ROOT);
    await both(g);
    for (const name of ['starter:0', 'camp:2', 'spoils:2', 'over:0']) {
      const s = await put(g, run[name]);
      await compare(g, s);
      await pause(500);
      assert.deepEqual(await moving(g.seats[1]), [], `${name}: everything stands still`);
    }
    let s = await put(g, run['bought:2']);
    s = await battle(g, s);
    for (const [seat, id] of s.offer.slice(0, 2).entries()) s = await act(g, s, seat, { type: 'pick', id });
    await compare(g, s);
    await pause(500);
    assert.deepEqual(await moving(g.seats[0]), []);
  },
};

// ---------------------------------------------------------------- run

let failed = 0;
const started = Date.now();
const chosen = onlyNamed(Object.entries(parts), filters);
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
console.log(failed ? `\n${failed} FAILED` : `\nPackmates works on both seats (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed ? 1 : 0);
