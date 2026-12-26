// Plays Spice Caravan through the real UI on every seat.   node tests/e2e/caravan.mjs [part ...] [--shots=dir] [--headed]
//   --brief ends the games of three and four as soon as whoever left is back
//   mouse      two in real rooms side by side, a whole game with the mouse: every screen is compared with the state after every move, both hear it,
//              both pages are reloaded in the middle, and after the end they play again
//   finger     the same on two phones of 360 x 640 with taps, the short game
//   three      three in real rooms with the mouse: somebody closes their page when it is their turn, the others go on without them, and they come back
//   four       four in real rooms with the mouse: the one whose page runs the game closes it, and comes back
//   phones     four phones of 360 x 640 with taps, a short game
//   bench      whole games for three and four without a room (pages/caravan.html), somebody leaves and comes back
//   moves      everything one can choose: how often, which spices, what stays behind, taking back, and clicks that must do nothing
//   keys       only the keyboard
//   calm       reduced motion: nothing moves, and everything is there at once
//   sizes      every table on every screen: nothing overlaps, sticks out, scrolls or is too small, and no card with text covers what it is about
//   hostile    anything the host could send
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { playGame, presses, think } from '../../dev/caravan-bots.mjs';
import { createRng } from '../../js/core/rng.js';
import { CARDS, FIRST, ORDERS, SPICES, goods, pieces, tally } from '../../js/games/caravan/cards.js';
import { ROOM, canDeliver, canUse, coinAt, totals } from '../../js/games/caravan/logic.js';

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

/** Real rooms, side by side in the harness. */
async function rooms({ seats = 2, phone = false, seed = '5', lag = 0, opts = null } = {}) {
  const context = await browser.newContext({ viewport: { width: phone ? seats * 380 : 1920, height: phone ? 700 : seats > 3 ? 1440 : 860 }, hasTouch: phone }), page = await context.newPage();
  watch(page);
  const url = `${base}dev/harness.html?game=caravan&seed=${seed}&lag=${lag}${seats > 2 ? `&seats=${seats}` : ''}${opts ? `&opts=${encodeURIComponent(JSON.stringify(opts))}` : ''}${phone ? '&phone=1' : ''}`;
  for (let i = 0; ; i++) { // on a busy computer the first page can be the last one that is ready, and then the harness starts nothing
    await page.goto(url);
    try { await page.frameLocator('#guest').locator('.g-caravan .cv-stall').first().waitFor({ timeout: 15000 }); break; } catch (e) { if (i > 1) throw e; console.log('    the harness did not start the game, once more'); }
  }
  const all = [];
  for (const id of ['host', 'guest', 'third', 'fourth'].slice(0, seats)) {
    const frame = await (await page.waitForSelector(`#${id}`)).contentFrame();
    all.push({ frame, root: frame.locator('.g-caravan'), state: () => frame.evaluate(() => window.__mp?.state ?? null).catch(() => null) });
  }
  for (const s of all) await s.root.locator('.cv-stall').first().waitFor({ timeout: 25000 });
  const g = { page, seats: [...all], names: ['Ana', 'Ben', 'Cem', 'Dia'], tap: phone, close: () => context.close() }, button = (seat, k) => page.locator('#pages button').nth(seat * 2 + k).click();
  /** Somebody closes their page, and opens it again later. */
  g.leave = async (seat) => { g.seats[seat] = null; await button(seat, 1); };
  g.enter = async (seat) => { await button(seat, 0); await all[seat].root.locator('.cv-stall').first().waitFor({ timeout: 25000 }); g.seats[seat] = all[seat]; };
  return g;
}

/** Without a room: the real rules between any number of views on one page. `show`: whose screens are there. */
async function bench({ seats = 2, show = null, width = 1280, height = 672, box = null, touch = false, calm = false, query = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: calm ? 'reduce' : 'no-preference' }), page = await context.newPage(), who = show ?? Array.from({ length: seats }, (_, i) => i);
  watch(page);
  await page.goto(`${base}tests/e2e/pages/caravan.html?seats=${seats}&show=${who.join()}${box ? `&box=${box.join('x')}` : ''}${query}`);
  await page.waitForFunction(() => window.bench);
  const all = Object.fromEntries(who.map((seat, i) => [seat, { frame: page, root: page.locator('.game-root').nth(i).locator('.g-caravan'), state: () => page.evaluate((seat) => bench.game.logic.view(bench.state, seat), seat) }]));
  return { page, seats: Array.from({ length: seats }, (_, i) => all[i] ?? null), names: ['Ana', 'Ben', 'Cem', 'Maximiliana'], tap: touch, bench: true, close: () => context.close() };
}
const load = async (g, state, initial = true) => { await g.page.evaluate(([s, i]) => bench.load(s, i), [state, initial]); await pause(340); }; // my controls wake up

const at = (g, seat, id) => g.seats[seat].root.locator(`[data-testid="${id}"]`);
const press = (g, seat, id) => (g.tap ? at(g, seat, id).tap({ timeout: 6000 }) : at(g, seat, id).click({ timeout: 6000 }));
/** Presses even what says that it cannot be used. */
const poke = (g, seat, id) => (g.tap ? at(g, seat, id).tap({ timeout: 6000, force: true }) : at(g, seat, id).click({ timeout: 6000, force: true }));
const present = (g) => g.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
/** What everybody sees, once everybody has seen action `n`. */
const views = (g, n = 0) => until(`everybody has seen action ${n}`, async () => { const all = await Promise.all(g.seats.map((s) => s?.state())); return present(g).every((i) => all[i] && all[i].last.n >= n && all[i].last.n === all[present(g)[0]].last.n) && all; }, 20000);
/** Nothing is on its way any more. */
const settled = (g) => Promise.all(present(g).map((i) => until('everything has landed', () => g.seats[i].root.evaluate((r) => !r.querySelector('.cv-fly, .is-coming, .is-new') && !r.getAnimations({ subtree: true }).some((a) => a.playState === 'running')))));
const snap = async (g, name) => { if (shots) await g.page.screenshot({ path: `${shots}/${name}.png` }); };

// ---------------------------------------------------------------- is everything on the screen that is in the state?

/** The complete vocabulary of the table. Anything else would be advice, a caption or a note. */
const WORDS = [/^\d+$/, /^Free$/, /^(Deliver|Take|Play|Rest|Take back|Back|Trade|Raise)$/, /^Leave \d+$/, /^×\d+$/, /^[−+]$/, /^Your (last )?turn$/, /^(Ana|Ben|Cem|Dia|Maximiliana|Guest)('s (last )?turn)?$/, /^Nobody is here$/];

async function checkScreen(g, seat, v) {
  const label = `seat ${seat} after ${v.last.n} (${v.last.type})`, me = v.players[seat], open = !v.over && v.turn === seat && !v.away[seat], here = !v.over && !v.away[v.turn];
  const seen = await g.seats[seat].root.evaluate((r) => {
    const $ = (q, n = r) => [...n.querySelectorAll(q)], one = (q, n = r) => n.querySelector(q), lit = (n) => n.classList.contains('is-lit'), NAME = ['mustard', 'chilli', 'bay', 'clove'];
    const kinds = (n) => $('.cv-spice', n).map((x) => NAME.findIndex((k) => x.classList.contains(`is-${k}`))), count = (list) => [0, 1, 2, 3].map((k) => list.filter((x) => x === k).length);
    const seatOf = (n) => Number(n.dataset.testid.split('-')[1]), words = [], walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility({ visibilityProperty: true }) && !n.parentElement.closest('.cv-end, .cv-tip, .cv-news')) words.push(n.data.trim());
    return {
      turn: r.dataset.turn, ask: r.dataset.ask, words, sign: one('[data-testid="turn"]').textContent,
      players: Object.fromEntries($('[data-testid^="player-"]').map((n) => [seatOf(n), {
        load: count($('.cv-piece', n).map((p) => Number(p.dataset.kind))), drawn: count(kinds(one('.cv-rack', n))), stars: $('.cv-star.is-sewn', n).length, places: $('.cv-star', n).length,
        on: n.classList.contains('is-on'), away: n.classList.contains('is-away'), name: one('.cv-name', n)?.textContent ?? null, cards: n.classList.contains('cv-other') ? $('.cv-minis .cv-card', n).map((c) => c.classList.contains('is-used')) : null,
      }])),
      points: Object.fromEntries($('[data-testid^="points-"]').map((n) => [seatOf(n), Number(n.textContent)])),
      did: Object.fromEntries($('[data-testid^="did-"]').map((n) => { const c = one('.cv-card', n); return [seatOf(n), !c ? null : c.classList.contains('is-camp') ? 'rest' : c.classList.contains('cv-paper') ? `deliver ${one('.cv-points', c).textContent}` : `${c.classList.contains('is-bought') ? 'buy' : 'play'} ${kinds(c).join('') || $('.cv-step', c).length}`]; })),
      orders: $('.cv-tag').map((n) => ({ at: n.dataset.testid, points: Number(one('.cv-points', n).textContent), need: kinds(one('.cv-fill', n)), pale: $('.cv-fill .cv-spice', n).map((x) => x.classList.contains('is-lacking')), lit: lit(n), off: n.getAttribute('aria-disabled'), coin: one('.cv-coin.is-gold', n) ? 3 : one('.cv-coin.is-silver', n) ? 1 : 0 })),
      row: $('.cv-stall').map((n) => ({ at: n.dataset.testid, id: n.dataset.card, price: one('.cv-awning', n).textContent === 'Free' ? 0 : $('.cv-awning i', n).length, on: count(kinds(one('.cv-on', n)).flatMap((k, i) => Array(Number($('.cv-on b', n)[i]?.textContent ?? 1)).fill(k))), lit: lit(n), off: n.getAttribute('aria-disabled') })),
      hand: $('.cv-hand .cv-card').map((n) => ({ at: n.dataset.testid, id: n.dataset.card, used: n.classList.contains('is-used'), lit: lit(n), off: n.getAttribute('aria-disabled') })),
      buttons: ['back', 'go'].map((id) => { const n = one(`[data-testid="${id}"]`); return [n.textContent, lit(n)]; }), verbs: $('.cv-verb').map((n) => [n.textContent, lit(n)]),
      scrolls: [document.scrollingElement, r, ...$('*')].some((n) => { if (n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth) return false; const o = getComputedStyle(n); return /auto|scroll/.test(o.overflowX + o.overflowY); }),
    };
  });
  const flat = (list) => list.flatMap((n, k) => Array(n).fill(k)), digits = (c) => `${flat(c.give).join('')}${flat(c.get).join('')}` || String(c.steps);
  const did = (e) => (!e ? null : e.type === 'rest' ? 'rest' : e.type === 'deliver' ? `deliver ${ORDERS[e.order].points}` : `${e.type} ${digits(CARDS[e.card])}`);
  assert.equal(seen.turn, !here ? 'none' : open ? 'me' : 'other', label);
  if (!v.over) assert.equal(seen.sign, !here ? 'Nobody is here' : `${open ? 'Your' : `${g.names[v.turn]}'s`} ${v.finale === null ? '' : 'last '}turn`, label);
  assert.equal(seen.ask, 'none', `${label}: nothing is half chosen`);
  v.players.forEach((p, i) => {
    const t = totals(p), s = seen.players[i];
    assert.deepEqual([s.load, s.drawn, s.stars, s.places], [p.spices, p.spices, p.done.length, Math.max(v.goal, p.done.length)], `${label}: the animal of ${i}`);
    assert.equal(seen.points[i], t.orders + t.coins, `${label}: points of ${i}`);
    if (i === seat) return;
    assert.deepEqual([s.on, s.away, s.name, s.cards], [here && v.turn === i, v.away[i], g.names[i], p.cards.map((c) => c.used)], `${label}: ${i}`);
    assert.equal(seen.did[i], did(p.did), `${label}: what ${i} did last`);
  });
  assert.deepEqual(seen.orders, v.orders.map((id, slot) => {
    const need = flat(ORDERS[id].need), left = [...me.spices], can = canDeliver(me.spices, id);
    return { at: `order-${slot}`, points: ORDERS[id].points, need, pale: need.map((k) => left[k]-- <= 0), lit: open && can, off: String(!(open && can)), coin: coinAt(v.coins, slot) };
  }), label);
  assert.deepEqual(seen.row, v.row.map((c, slot) => { const can = open && pieces(me.spices) >= slot; return { at: `trader-${slot}`, id: c.id, price: slot, on: c.on, lit: can, off: String(!can) }; }), label);
  assert.deepEqual(seen.hand, me.cards.map((c, i) => { const can = open && !c.used && canUse(me.spices, c.id); return { at: `card-${i}`, id: c.id, used: c.used, lit: can, off: String(!can) }; }), label);
  assert.deepEqual(seen.buttons, [['Take back', v.undo], ['Rest', open && me.cards.some((c) => c.used)]], label);
  assert.deepEqual(seen.verbs, [['Deliver', open && v.orders.some((id) => canDeliver(me.spices, id))], ['Take', open && v.row.length > 0], ['Play', open && me.cards.some((c) => !c.used && canUse(me.spices, c.id))]], label);
  assert.equal(seen.scrolls, false, `${label}: something can be scrolled`);
  for (const w of seen.words) assert.ok(WORDS.some((r) => r.test(w)), `${label}: unexpected text on the table: "${w}"`);
}

// ---------------------------------------------------------------- moves by hand

const awake = (g, seat) => until(`it is the turn of ${seat}`, () => g.seats[seat].root.evaluate((r) => r.dataset.turn === 'me')).then(() => pause(330));

const VOICE = (e) => (e.type === 'buy' || e.type === 'undo' ? 'cloth' : e.type === 'deliver' ? 'bells' : e.type === 'rest' ? 'camp' : CARDS[e.card].kind === 'raise' ? 'grind' : 'spice');

async function move(g, all, a) {
  const seat = all.find(Boolean).turn, n = all[seat].last.n, todo = presses(all[seat], seat, a, g.tap);
  await awake(g, seat);
  for (const [i, id] of todo.entries()) {
    if (i) { await pause(40); assert.equal((await g.seats[seat].state()).last.n, n, `${JSON.stringify(a)}: nothing happens before the last press, but it did before ${id}`); }
    await press(g, seat, id);
  }
  const next = await views(g, n + 1), { last } = next[seat];
  assert.deepEqual([last.n, last.type, last.seat], [n + 1, a.type, seat]);
  if (a.type === 'play') assert.deepEqual([last.card, last.times ?? 1, last.ups ?? []], [a.card, a.times ?? 1, a.ups ?? []]);
  if (a.type === 'buy') assert.deepEqual([last.slot, [...last.pay].sort()], [a.slot, [...a.pay].sort()]);
  if (a.type === 'deliver') assert.equal(last.slot, a.slot);
  if (a.drop) assert.deepEqual(last.drop ?? [0, 0, 0, 0], a.drop);
  return next;
}

/** From now on the page writes down every sound the game asks for. The chime of a turn and the click of a button belong to the shell. */
const listen = (s) => s.frame.evaluate(async () => {
  const { sound } = await import(new URL('/js/core/sound.js', location.href).href), play = sound.play.bind(sound);
  window.heard = [];
  sound.play = (name) => { if (name !== 'turn' && name !== 'click') window.heard.push(name); play(name); };
});
const heard = (s) => s.frame.evaluate(() => window.heard.splice(0));

/** Bots think, hands press. `each` runs after every move. */
async function play(g, { stop = (v) => v.over, minds = ['steady', 'coins', 'sprinter', 'builder'], seed = 'hands', each } = {}) {
  const rng = createRng(seed);
  let all = await views(g), count = 0;
  const any = () => all.find(Boolean); // somebody whose page is open
  for (; !stop(any(), count); count++) {
    assert.ok(count < 400, 'the game never ends');
    const seat = any().turn;
    all = await move(g, all, think(all[seat], seat, minds[seat], rng));
    await settled(g);
    for (const i of present(g)) await checkScreen(g, i, all[i]);
    all = (await each?.(all, count)) ?? all;
  }
  return all;
}

/** The scores open by themselves, show how everything adds up, and the panel says who has won. */
async function checkEnd(g, all) {
  for (const i of present(g)) {
    const v = all[i], { ranking, winner } = v.over, t = v.players.map(totals), { root } = g.seats[i];
    await until('the scores are open', () => root.evaluate((r) => !!r.querySelector('.cv-end.is-settled [data-testid="result-title"]')), 15000);
    const seen = await root.evaluate((r) => ({
      rows: [...r.querySelectorAll('.cv-row:not(.cv-row--head)')].map((n) => ({ name: n.querySelector('.cv-name').textContent, parts: [...n.children].slice(1).map((c) => Number(c.textContent)), first: n.classList.contains('is-first'), clear: [...n.children].every((c) => getComputedStyle(c).opacity === '1') })),
      title: r.querySelector('[data-testid="result-title"]').textContent, sub: r.querySelector('.result-sub').textContent, dock: !!r.querySelector('.cv-dock .result'),
    }));
    assert.deepEqual(seen.rows, ranking.map((s) => ({ name: s === i ? 'You' : g.names[s], parts: [t[s].orders, t[s].coins, t[s].spices, t[s].sum], first: s === winner, clear: true })));
    assert.equal(seen.title, winner === i ? 'You win' : `${g.names[winner]} wins`);
    const [a, b] = ranking.map((s) => t[s].sum);
    assert.equal(seen.sub, a === b ? `${a} points each. The later turn wins` : `${a} points, ${a - b} ahead`);
    assert.ok(seen.dock, 'the panel is in the book and covers nothing');
  }
}

// ---------------------------------------------------------------- the parts

/** One whole game in real rooms, with a reload of each page in the middle, and another one after it. */
async function whole(name, options, minds) {
  const g = await rooms(options), all = await views(g), kinds = new Set();
  for (const i of present(g)) await checkScreen(g, i, all[i]);
  await settled(g);
  await snap(g, `${name}-start`);
  for (const s of g.seats) await listen(s);
  let last = Date.now(), slowest = 0;
  const end = await play(g, {
    minds,
    async each(all, count) {
      const e = all[0].last;
      kinds.add(e.type === 'play' ? CARDS[e.card].kind : e.type);
      for (const [i, s] of g.seats.entries()) { const h = await heard(s); assert.ok(h.includes(VOICE(e)), `${e.type} sounds like "${h}" on seat ${i}`); }
      slowest = Math.max(slowest, Date.now() - last); last = Date.now();
      if (count !== 11 && count !== 20) return null;
      // A reload in the middle: everything is there again, and the game goes on.
      const s = g.seats[count === 11 ? 0 : 1], before = JSON.stringify(all.map((v) => ({ ...v, last: 0 })));
      await s.frame.evaluate(() => { window.old = true; location.reload(); }).catch(() => {});
      await until('the page is back', () => s.frame.evaluate(() => !window.old && !!window.__mp?.state && !!document.querySelector('.g-caravan .cv-stall')).catch(() => false), 25000);
      const back = await views(g, e.n);
      assert.equal(JSON.stringify(back.map((v) => ({ ...v, last: 0 }))), before, 'the same table after a reload');
      await settled(g);
      for (const i of present(g)) await checkScreen(g, i, back[i]);
      await listen(s);
      return back;
    },
  });
  for (const k of ['take', 'trade', 'raise', 'buy', 'deliver', 'rest']) assert.ok(kinds.has(k), `nobody ever did this: ${k}`);
  await checkEnd(g, end);
  await snap(g, `${name}-end`);
  say(`${name}: a whole game of ${end[0].last.n} moves, both pages reloaded in the middle, ${end[0].over.scores.map((s) => s.sum).join(' to ')} points`);
  // And once more.
  await press(g, 1, 'play-again');
  const again = await until('a new game', async () => { const all = await Promise.all(g.seats.map((s) => s.state())); return all.every((v) => v && !v.over && v.last.n === 0) && all; }, 20000);
  await settled(g);
  for (const i of present(g)) { await checkScreen(g, i, again[i]); assert.equal(await g.seats[i].root.locator('.cv-end').isVisible(), false, 'the scores are closed'); }
  assert.notEqual(JSON.stringify(again[0].row), JSON.stringify(all[0].row), 'other cards');
  await play(g, { stop: (v, n) => n >= 3 });
  say(`${name}: played again`);
  await g.close();
}

/** Three or four in real rooms. After `leave` moves somebody closes their page: it is their turn, or it is the page that runs the game.
 *  The others wait, go on without them, and later they are back at the same table. */
async function crowd(name, { gone, leave = 13, back = 24, ...options }) {
  const g = await rooms(options), all = await views(g), stay = g.seats.map((_, i) => i).filter((i) => i !== gone), who = g.names[gone];
  for (const i of present(g)) await checkScreen(g, i, all[i]);
  await settled(g);
  await snap(g, `${name}-start`);
  let left = false;
  const end = await play(g, {
    stop: (v) => v.over || (flag('brief') && left && g.seats[gone]),
    async each(all, count) {
      if (!left && count >= leave && all[stay[0]].turn === gone) {
        left = true;
        const n = all[stay[0]].last.n, before = all[gone].players[gone], from = Date.now();
        await g.leave(gone);
        const go = g.seats[stay[1]].frame.locator('[data-testid="go-on"]');
        await until('the others are told that somebody is gone', () => g.seats[stay[0]].frame.locator('[data-testid="partner-away"]').isVisible());
        await snap(g, `${name}-gone`);
        await go.waitFor({ timeout: 25000 });
        assert.ok(Date.now() - from > 10000, 'not at once');
        await settled(g);
        for (const i of present(g)) assert.deepEqual(await g.seats[i].root.evaluate(layout, { tight: true }), [], `the table under the message, seat ${i}`);
        await snap(g, `${name}-go-on`);
        await (g.tap ? go.tap() : go.click());
        const now = await until('it goes on without them', async () => { const now = await views(g, n + 1); return now[stay[0]].away[gone] && now; });
        assert.notEqual(now[stay[0]].turn, gone);
        assert.deepEqual(now[stay[0]].players[gone], before, 'nothing of theirs is lost');
        await settled(g);
        for (const i of present(g)) await checkScreen(g, i, now[i]);
        await snap(g, `${name}-without`);
        say(`${name}: ${who} is gone after ${n} moves, and the others go on`);
        return now;
      }
      if (left && !g.seats[gone] && count >= back) {
        const { n } = all[stay[0]].last, before = all[stay[0]].players[gone];
        await g.enter(gone);
        const now = await until('they are back', async () => { const now = await views(g, n + 1); return !now[stay[0]].away[gone] && now; }, 25000);
        assert.deepEqual(now[gone].players[gone], before, 'the same animal, cards and orders');
        await settled(g);
        for (const i of present(g)) await checkScreen(g, i, now[i]);
        say(`${name}: ${who} is back`);
        return now;
      }
      return null;
    },
  });
  assert.ok(left && g.seats[gone], 'somebody left and came back');
  if (flag('brief')) return g.close();
  await checkEnd(g, end);
  await snap(g, `${name}-end`);
  say(`${name}: a whole game of ${end[0].last.n} moves, ${end[0].over.scores.map((s) => s.sum).join(', ')} points`);
  await press(g, 1, 'play-again');
  const again = await until('a new game', async () => { const all = await Promise.all(g.seats.map((s) => s.state())); return all.every((v) => v && !v.over && v.last.n === 0) && all; }, 20000);
  await settled(g);
  for (const i of present(g)) await checkScreen(g, i, again[i]);
  await play(g, { stop: (v, n) => n >= 4 });
  say(`${name}: played again`);
  await g.close();
}

/** Three and four without a room. Somebody goes in the middle of the game, also on their own turn, and comes back. */
async function many() {
  for (const seats of [3, 4]) {
    const g = await bench({ seats, width: 1920, height: 1040, query: '&game=short&seed=4', box: [seats === 3 ? 630 : 470, 1000] });
    const gone = async (seat, away) => { const n = (await views(g))[0].last.n; await g.page.evaluate(([s, a]) => bench.away(s, a), [seat, away]); const all = await views(g, n + 1); await settled(g); for (const i of present(g)) await checkScreen(g, i, all[i]); return all; };
    const end = await play(g, {
      async each(all, count) {
        const { turn } = all[0];
        if (count === 7) { const now = await gone(turn, true); assert.notEqual(now[0].turn, turn, 'it goes on at once'); return now; }
        if (count === 15) return gone(all[0].away.indexOf(true), false);
        if (count === 22) return gone((turn + 1) % seats, true);
        if (count === 30) return gone(all[0].away.indexOf(true), false);
        return null;
      },
    });
    await checkEnd(g, end);
    await snap(g, `bench-${seats}-end`);
    say(`${seats} on the bench: a short game of ${end[0].last.n} moves by clicks, two of them leave and come back`);
    await g.close();
  }
}

/** A table made to measure. Codes as in the unit tests: '1122' are spices, '+11 ^2* 3>22' cards, a star means used. */
const hand = (codes) => codes.split(' ').map((c) => ({ id: c.replace('*', ''), used: c.endsWith('*') }));
const start = (g) => g.page.evaluate(() => bench.game.logic.setup({ seed: '1', options: { game: 'full' }, startingSeat: 0, seats: bench.players.length }));
async function table(g, { spices, cards, ...rest }, me = 0) {
  const s = await start(g), used = new Set(cards ? hand(cards).map((c) => c.id) : []), free = Object.keys(CARDS).filter((id) => !used.has(id) && !['+11', '^2'].includes(id));
  s.players[me] = { ...s.players[me], ...(spices !== undefined && { spices: goods(spices) }), ...(cards && { cards: hand(cards) }) };
  s.row = free.slice(0, 6).map((id) => ({ id, on: [0, 0, 0, 0] })); s.deck = free.slice(6);
  const next = { ...s, ...rest, last: { n: 50, type: 'deal', seat: 0 } };
  await load(g, next);
  return next;
}
const sent = (g) => g.page.evaluate(() => bench.log.splice(0).map(({ seat, action: { n, ...a }, ok }) => ({ seat, ...a, ...(!ok && { refused: true }) })));
const mine = (g) => g.seats[0].root.evaluate((r) => { const c = [0, 0, 0, 0]; for (const p of r.querySelectorAll('.cv-mine .cv-piece')) c[p.dataset.kind]++; return c; });
/** What hangs from the awnings: what I would pay, trader by trader. '02' is mustard on the first and bay on the second. */
const lies = (g) => g.seats[0].root.evaluate((r) => [...r.querySelectorAll('.cv-stall')].map((n) => n.querySelector('.cv-token')).map((n) => (n.checkVisibility() ? ['mustard', 'chilli', 'bay', 'clove'].findIndex((k) => n.querySelector(`.is-${k}`)) : '-')).join('').replace(/-+$/, ''));
/** A press on the spice on a trader. A finger is allowed to be 20 px lower. */
async function change(g, slot) {
  const { x, y, width, height } = await at(g, 0, `trader-${slot}`).locator('.cv-token').boundingBox(), to = [x + width / 2, y + height / 2 + (g.tap ? 20 : 0)];
  if (g.tap) await g.page.touchscreen.tap(...to); else await g.page.mouse.click(...to);
  await pause(60);
}
const asks = (g) => g.seats[0].root.evaluate((r) => ({ ask: r.dataset.ask, times: r.querySelector('[data-testid="times"]').textContent, go: r.querySelector('[data-testid="go"]').textContent, chosen: [...r.querySelectorAll('.cv-pick')].filter((n) => !n.hidden).map((n) => `${n.dataset.testid}:${n.querySelector('b').textContent || 0}`), marked: [0, 1, 2, 3].map((k) => r.querySelectorAll(`.cv-mine .cv-piece[data-kind="${k}"]:is(.is-paid, .is-out)`).length) }));

async function moves() {
  for (const touch of [false, true]) {
    const g = await bench({ show: [0], width: touch ? 360 : 1280, height: touch ? 592 : 672, touch }), how = touch ? 'finger' : 'mouse', back = () => load(g, null);
    const t = (o) => table(g, o).then(() => sent(g));

    // How often: more, less, the card itself, and the last possible one ends it.
    await t({ spices: '111111111', cards: '+11 ^2 11>22' });
    await press(g, 0, 'card-2');
    assert.deepEqual([await mine(g), (await asks(g)).times, (await asks(g)).go], [[7, 2, 0, 0], '×1', 'Trade'], 'my animal shows what would come of it');
    await press(g, 0, 'more'); await press(g, 0, 'card-2');
    assert.deepEqual([await mine(g), (await asks(g)).times], [[3, 6, 0, 0], '×3']);
    await press(g, 0, 'less');
    assert.deepEqual([await mine(g), (await asks(g)).times, await sent(g)], [[5, 4, 0, 0], '×2', []], 'nothing is sent while I choose');
    await poke(g, 0, 'back');
    assert.deepEqual([await mine(g), (await asks(g)).ask, await sent(g)], [[9, 0, 0, 0], 'none', []], 'Back, and nothing has happened');
    await press(g, 0, 'card-2'); await press(g, 0, 'more'); await press(g, 0, 'go');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '11>22', times: 2 }]);
    await t({ spices: '1111', cards: '+11 ^2 11>22' });
    await press(g, 0, 'card-2'); await press(g, 0, 'card-2');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '11>22', times: 2 }], 'the last one that is possible needs no further word');
    await t({ spices: '113', cards: '+11 ^2 11>22' });
    await press(g, 0, 'card-2');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '11>22', times: 1 }], 'possible once only: one press');

    // Something else instead, and never mind.
    await t({ spices: '1111', cards: '+11 ^2 11>22' });
    await press(g, 0, 'card-2'); await press(g, 0, 'card-1');
    assert.equal((await asks(g)).ask, 'raise', 'another card takes its place');
    await g.page.keyboard.press('Escape');
    assert.deepEqual([(await asks(g)).ask, await mine(g)], ['none', [4, 0, 0, 0]], 'Escape');
    await press(g, 0, 'card-2');
    const box = await at(g, 0, 'hand').boundingBox(), spot = [box.x + box.width - 6, box.y + box.height - 6];
    if (touch) await g.page.touchscreen.tap(...spot); else await g.page.mouse.click(...spot);
    assert.deepEqual([(await asks(g)).ask, await sent(g)], ['none', []], 'a press on the desert');

    // Raising: by the buttons and on my animal, less than possible, and all of it.
    await t({ spices: '1123', cards: '+11 ^3' });
    await press(g, 0, 'card-1');
    assert.equal((await asks(g)).go, 'Raise');
    await poke(g, 0, 'go');
    assert.deepEqual(await sent(g), [], 'nothing raised, nothing sent');
    await press(g, 0, 'pick-0');
    await pause(320);
    const chilli = g.seats[0].root.locator('.cv-mine .cv-piece[data-kind="1"]').first();
    if (touch) await chilli.tap(); else await chilli.click();
    assert.deepEqual(await mine(g), [1, 1, 2, 0]);
    await press(g, 0, 'go');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '^3', ups: [0, 1] }]);
    await t({ spices: '34', cards: '+11 ^3' });
    await press(g, 0, 'card-1'); await press(g, 0, 'pick-2');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '^3', ups: [2] }], 'nothing is left to raise, so it is done');

    // Too many: the cheapest are proposed, others can be chosen.
    await t({ spices: '111122334', cards: '+111 ^2' });
    await press(g, 0, 'card-0');
    assert.deepEqual([(await asks(g)).ask, (await asks(g)).go, (await asks(g)).chosen, (await asks(g)).marked], ['drop', 'Leave 2', ['pick-0:2', 'pick-1:0', 'pick-2:0', 'pick-3:0'], [2, 0, 0, 0]]);
    await press(g, 0, 'pick-3');
    assert.deepEqual([(await asks(g)).chosen, (await asks(g)).marked], [['pick-0:1', 'pick-1:0', 'pick-2:0', 'pick-3:1'], [1, 0, 0, 1]]);
    await poke(g, 0, 'pick-3');
    assert.deepEqual((await asks(g)).marked, [1, 0, 0, 1], 'more than I have cannot be left');
    await snap(g, `drop-${how}`);
    await press(g, 0, 'go');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '+111', drop: [1, 0, 0, 1] }]);

    // Paying: with the cheapest, or with what I say.
    await t({ spices: '1123', cards: '+11 ^2' });
    if (touch) {
      await press(g, 0, 'trader-2');
      assert.deepEqual([(await asks(g)).ask, (await asks(g)).chosen, await sent(g)], ['pay', ['pick-0:2', 'pick-1:0', 'pick-2:0'], []], 'a finger is asked once more');
      assert.ok(await at(g, 0, 'tip').isVisible(), 'and gets the full text');
      assert.equal(await lies(g), '00', 'the cheapest is proposed, and lies on the traders it is for');
      await press(g, 0, 'pick-1'); await snap(g, 'pay-finger');
      assert.equal(await lies(g), '01', 'what I choose instead goes as far back as possible');
      await press(g, 0, 'trader-2');
      assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 2, pay: [0, 1] }]);

      // Which spice lies on which trader: every press puts the next kind there that I carry.
      await t({ spices: '1123', cards: '+11 ^2' });
      await press(g, 0, 'trader-3');
      assert.equal(await lies(g), '001');
      const seen = [];
      for (const slot of [0, 0, 0, 0, 0, 2, 1]) { await change(g, slot); seen.push(await lies(g)); }
      assert.deepEqual(seen, ['100', '200', '020', '120', '210', '201', '210'], 'and if all of that kind lies elsewhere, the two change places');
      assert.deepEqual([(await asks(g)).chosen, (await asks(g)).marked, await sent(g)], [['pick-0:1', 'pick-1:1', 'pick-2:1'], [1, 1, 1, 0], []]);
      assert.ok(await at(g, 0, 'tip').isVisible(), 'the text stays');
      assert.match(await at(g, 0, 'tip').textContent(), /Costs 3 spices, one on each trader before it\.Tap a spice to change it\./);
      await press(g, 0, 'go');
      assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 3, pay: [2, 1, 0] }], 'exactly as I said');
      assert.deepEqual(await g.page.evaluate(() => bench.state.row.slice(0, 4).map((c) => c.on.join(''))), ['0010', '0100', '1000', '0000'], 'and there it lies');
      // Everywhere else a trader is still a trader: I can change my mind.
      await t({ spices: '1123', cards: '+11 ^2' });
      await press(g, 0, 'trader-3'); await press(g, 0, 'trader-1');
      assert.deepEqual([await lies(g), (await asks(g)).chosen], ['0', ['pick-0:1', 'pick-1:0', 'pick-2:0']], 'now it is the second trader');
      await press(g, 0, 'trader-0');
      assert.deepEqual([await lies(g), (await asks(g)).ask, (await asks(g)).go], ['', 'none', 'Take'], 'the first one is free');
      await poke(g, 0, 'back');
      assert.deepEqual([await lies(g), await sent(g)], ['', []]);
      // With one kind of spice there is nothing to choose, and nothing is said about it.
      await t({ spices: '111', cards: '+11 ^2' });
      await press(g, 0, 'trader-2');
      assert.doesNotMatch(await at(g, 0, 'tip').textContent(), /change it/);
      await change(g, 0);
      assert.deepEqual([await lies(g), await sent(g)], ['00', []]);
      await poke(g, 0, 'back');
      // On every phone and tablet: the text covers neither what I pay nor the keys I change it with.
      for (const [width, height] of SIZES.filter(([w]) => w <= 1180)) {
        await g.page.setViewportSize({ width, height });
        await t({ spices: '1112233', cards: '+11 ^2' });
        await press(g, 0, 'trader-5');
        const under = await g.seats[0].root.evaluate((r) => {
          for (const a of r.getAnimations({ subtree: true })) a.finish();
          const tip = r.querySelector('.cv-tip').getBoundingClientRect(), wrong = tip.width > 0 ? [] : ['no text'];
          for (const n of [...r.querySelectorAll('.cv-token, .cv-pick, .cv-buttons .cv-key')].filter((n) => n.checkVisibility({ visibilityProperty: true }))) { const b = n.getBoundingClientRect(); if (Math.min(tip.right, b.right) - Math.max(tip.left, b.left) > 0 && Math.min(tip.bottom, b.bottom) - Math.max(tip.top, b.top) > 1) wrong.push(`${n.closest('[data-testid]').dataset.testid}: ${(Math.min(tip.bottom, b.bottom) - Math.max(tip.top, b.top)).toFixed(1)}`); }
          return wrong;
        });
        assert.deepEqual([under, await lies(g)], [[], '00011'], `${width} x ${height}`);
        await change(g, 4);
        assert.deepEqual([await lies(g), await sent(g)], ['00012', []], `${width} x ${height}`);
        await poke(g, 0, 'back');
      }
      await g.page.setViewportSize({ width: 360, height: 592 });
    } else {
      await g.page.hover('[data-testid="trader-2"]');
      assert.deepEqual([(await asks(g)).marked, await lies(g)], [[2, 0, 0, 0], ''], 'the mouse shows what it would cost');
      await until('the text', () => at(g, 0, 'tip').isVisible());
      assert.match(await at(g, 0, 'tip').textContent(), /Costs 2 spices, one on each trader before it\.Click your spices to choose them\./);
      await g.page.mouse.move(2, 400);
      assert.deepEqual((await asks(g)).marked, [0, 0, 0, 0]);
      for (const k of [1, 2]) await g.seats[0].root.locator(`.cv-mine .cv-piece[data-kind="${k}"]`).first().click();
      assert.deepEqual([(await asks(g)).marked, await lies(g)], [[0, 1, 1, 0], '12'], 'chosen on my animal beforehand: the first lies on the first trader, and so on');
      await g.seats[0].root.locator('.cv-mine .cv-piece[data-kind="2"]').first().click();
      assert.deepEqual([(await asks(g)).marked, await lies(g)], [[0, 1, 0, 0], '1'], 'and one of them taken back');
      await snap(g, 'pay-mouse');
      await press(g, 0, 'trader-2');
      assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 2, pay: [1, 0] }], 'one click, and the rest is the cheapest');

      // A click on a spice that lies on a trader takes the next kind, and buys nothing. A click beside it buys.
      await t({ spices: '1123', cards: '+11 ^2' });
      for (const k of [0, 1]) await g.seats[0].root.locator(`.cv-mine .cv-piece[data-kind="${k}"]`).first().click();
      const seen = [await lies(g)];
      for (const slot of [0, 0, 1]) { await change(g, slot); seen.push(await lies(g)); }
      assert.deepEqual([seen, await sent(g)], [['01', '10', '20', '21'], []]);
      await press(g, 0, 'trader-1');
      assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 1, pay: [2] }], 'only what this one costs');
      await t({ spices: '1123', cards: '+11 ^2' });
      await g.seats[0].root.locator('.cv-mine .cv-piece[data-kind="1"]').first().click();
      await g.page.keyboard.press('Escape');
      assert.equal(await lies(g), '', 'never mind');
      await sent(g);
    }
    // A card with so much on it that not all can come along.
    const s = await table(g, { spices: '11112234', cards: '+11 ^2' });
    await load(g, { ...s, row: s.row.map((c, i) => (i ? c : { ...c, on: [1, 2, 1, 0] })), last: { n: 60, type: 'deal', seat: 0 } });
    await sent(g);
    await press(g, 0, 'trader-0'); if (touch) await press(g, 0, 'trader-0');
    assert.deepEqual([(await asks(g)).ask, (await asks(g)).go], ['drop', 'Leave 2']);
    await press(g, 0, 'go');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 0, pay: [], drop: [2, 0, 0, 0] }]);
    // One that costs something: as long as nothing is sent I can still change what I pay with, and am asked again what stays behind.
    const full = await table(g, { spices: '1111222334', cards: '+11 ^2' });
    await load(g, { ...full, row: full.row.map((c, i) => (i === 1 ? { ...c, on: [2, 0, 0, 0] } : c)), last: { n: 70, type: 'deal', seat: 0 } });
    await sent(g);
    await press(g, 0, 'trader-1'); if (touch) await press(g, 0, 'trader-1');
    assert.deepEqual([(await asks(g)).ask, (await asks(g)).go, await lies(g)], ['drop', 'Leave 1', '0']);
    await change(g, 0);
    assert.deepEqual([(await asks(g)).ask, (await asks(g)).go, await lies(g), await mine(g)], ['pay', 'Take', '1', [4, 3, 2, 1]], 'a step back');
    await press(g, 0, 'go'); await press(g, 0, 'go');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 1, pay: [1], drop: [1, 0, 0, 0] }]);

    // Taking back: what showed nothing new, and only until somebody else has moved.
    await t({ spices: '11', cards: '+11 ^2' });
    await press(g, 0, 'card-0');
    await pause(700);
    await press(g, 0, 'back');
    assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '+11' }, { seat: 0, type: 'undo' }]);
    await until('it is my turn again', () => g.seats[0].root.evaluate((r) => r.dataset.turn === 'me'));
    await pause(340);
    await press(g, 0, 'card-0');
    await pause(100);
    await g.page.evaluate(() => bench.act(1, { type: 'play', card: '+11', n: bench.state.last.n }));
    await pause(700);
    await sent(g);
    await poke(g, 0, 'back');
    assert.deepEqual(await sent(g), [], 'too late');

    // What cannot be done now changes nothing. A finger gets the text, a mouse a shake.
    await t({ spices: '1', cards: '+11* ^2 33>1124' });
    for (const id of ['card-0', 'card-2', 'trader-3', 'order-0']) {
      await poke(g, 0, id);
      if (touch) assert.ok(await at(g, 0, 'tip').isVisible(), `${id}: the text`); else assert.ok(await at(g, 0, id).evaluate((n) => n.classList.contains('is-no')), `${id}: it shakes`);
      await pause(60);
    }
    assert.deepEqual([await sent(g), (await asks(g)).ask], [[], 'none']);
    await t({ spices: '1111', cards: '+11 ^2', turn: 1 });
    for (const id of ['card-0', 'trader-0', 'go']) await poke(g, 0, id);
    assert.deepEqual(await sent(g), [], 'it is not my turn');

    // Pressing twice by mistake does it once.
    await t({ spices: '1111', cards: '+11 ^2 +22' });
    if (touch) { await at(g, 0, 'card-0').tap(); await at(g, 0, 'card-0').tap({ force: true }); } else await at(g, 0, 'card-0').dblclick();
    assert.equal((await sent(g)).filter((a) => !a.refused).length, 1);
    assert.equal(await back, back);
    say(`${how}: how often, which spices, what stays behind, taking back, and presses that do nothing`);

    // A slow connection: until the answer is there, nothing more is sent.
    await g.close();
    const slow = await bench({ show: [0], touch, width: touch ? 360 : 1280, height: touch ? 592 : 672, query: '&lag=700' });
    await table(slow, { spices: '1111', cards: '+11 ^2* +22' });
    await press(slow, 0, 'card-0');
    for (const id of ['card-2', 'go', 'trader-0', 'card-0']) await poke(slow, 0, id);
    await pause(1700);
    assert.deepEqual((await sent(slow)).map((a) => a.type), ['play'], 'one move, however often I press');
    await slow.close();
  }

  // A finger that rests on something reads it, and presses nothing.
  const g = await bench({ show: [0], width: 360, height: 592, touch: true });
  await table(g, { spices: '1111', cards: '+11 ^2' });
  await sent(g);
  const client = await g.page.context().newCDPSession(g.page), b = await at(g, 0, 'card-0').boundingBox(), point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await pause(560);
  assert.ok(await at(g, 0, 'tip').isVisible());
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(120);
  assert.deepEqual([await sent(g), await at(g, 0, 'tip').textContent()], [[], 'Take 2 mustard.']);
  // The same for a spice that lies on a trader: it stays what it is.
  await table(g, { spices: '1123', cards: '+11 ^2' });
  await press(g, 0, 'trader-2');
  const t = await at(g, 0, 'trader-0').locator('.cv-token').boundingBox(), there = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [there] });
  await pause(560);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(120);
  assert.deepEqual([await lies(g), (await asks(g)).ask, await sent(g)], ['00', 'pay', []], 'nothing is changed by reading');
  await g.close();
  say('a long press reads the card and plays nothing');

  // What lies on a table is drawn anew when something happens there, and a browser drops the click if what was pressed has gone by the time the button is let go. The table itself gets it.
  const desk = await bench({ show: [0] }), { page } = desk, { need } = ORDERS[(await start(desk)).orders[0]], dear = need.findLastIndex((k) => k > 0), text = at(desk, 0, 'tip');
  for (const [seat, part, action] of [
    [1, '.cv-did .cv-card', { type: 'play', card: '+11' }], [1, '.cv-minis .cv-card', { type: 'play', card: '+11' }], [1, `.cv-piece[data-kind="${dear}"]`, { type: 'deliver', slot: 0 }], [1, '.cv-picture svg', { type: 'deliver', slot: 0 }], [0, '.cv-picture svg', { type: 'deliver', slot: 0 }],
  ]) {
    await table(desk, { spices: need.flatMap((k, i) => Array(k).fill(i + 1)).join(''), cards: '+11 ^2', turn: seat }, seat);
    if (part.startsWith('.cv-did')) await load(desk, await page.evaluate(() => { const s = bench.state; s.players[1].did = { type: 'rest' }; return s; })); // there has to be something to press
    await page.mouse.move(640, 660);
    const what = at(desk, 0, `player-${seat}`).locator(part).first(), { x, y, width, height } = await what.boundingBox(), old = await what.elementHandle();
    await page.mouse.move(x + width / 2, y + height * 0.8); // of an animal the legs: the load does not cover those
    await until('the text', () => text.isVisible());
    await page.keyboard.press('Escape');
    assert.ok(!(await text.isVisible()));
    await page.mouse.down();
    await page.evaluate(([seat, a]) => bench.act(seat, { ...a, n: bench.state.last.n }), [seat, action]);
    assert.deepEqual([(await sent(desk)).filter((a) => a.refused), await old.evaluate((n) => n.isConnected)], [[], false], `${part}: drawn anew meanwhile`);
    await page.mouse.up();
    assert.ok(await text.isVisible(), `${part} of player ${seat}: the click is lost`);
    await settled(desk);
  }
  await desk.close();
  say('a click on the table of somebody is not lost when they do something meanwhile');
}

async function keys() {
  const g = await bench({ show: [0] }), focus = () => g.page.evaluate(() => { const n = document.activeElement; return [n?.dataset.testid ?? null, n?.matches(':focus-visible') ? getComputedStyle(n).outlineStyle : 'none']; });
  await table(g, { spices: '1112', cards: '+11 ^2 11>22' });
  await sent(g);
  const order = [];
  await g.page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 30; i++) { await g.page.keyboard.press('Tab'); const [id, ring] = await focus(); if (!id || order.includes(id)) break; assert.equal(ring, 'solid', `${id}: one can see where the keyboard is`); order.push(id); }
  assert.deepEqual(order, ['player-1', ...[0, 1, 2, 3, 4].map((i) => `order-${i}`), ...[0, 1, 2, 3, 4, 5].map((i) => `trader-${i}`), 'player-0', 'back', 'go', 'card-0', 'card-1', 'card-2'], 'everything can be reached, from top to bottom');
  const to = async (id) => { await at(g, 0, id).focus(); assert.equal((await focus())[0], id); };
  await g.page.keyboard.press('Tab');
  await to('trader-1');
  assert.match(await at(g, 0, 'tip').textContent(), /Costs 1 spice, one on each trader before it\./, 'the text comes with the focus');
  assert.equal(await at(g, 0, 'trader-1').getAttribute('aria-describedby'), await at(g, 0, 'tip').getAttribute('id'));
  await g.page.keyboard.press('Enter');
  await pause(1500);
  assert.deepEqual(await sent(g), [{ seat: 0, type: 'buy', slot: 1, pay: [0] }]);
  assert.match((await focus())[0] ?? '', /^trader-/, 'the keyboard stays in the row when the card has gone');
  assert.match(await at(g, 0, 'news').textContent(), /^You took the trader: /, 'and it is read out');
  await table(g, { spices: '111112', cards: '+11 ^2 11>22' });
  await sent(g);
  await to('card-2'); await g.page.keyboard.press('Space'); await g.page.keyboard.press('Space');
  assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '11>22', times: 2 }]);
  await table(g, { spices: '111112', cards: '+11 ^2 11>22' });
  await sent(g);
  await to('card-1'); await g.page.keyboard.press('Enter');
  await to('pick-0'); await g.page.keyboard.press('Enter');
  await g.page.keyboard.press('Escape');
  assert.deepEqual([await sent(g), (await asks(g)).ask], [[], 'none']);
  await to('card-1'); await g.page.keyboard.press('Enter'); await to('pick-0'); await g.page.keyboard.press('Enter'); await to('pick-1'); await g.page.keyboard.press('Enter');
  assert.deepEqual(await sent(g), [{ seat: 0, type: 'play', card: '^2', ups: [0, 1] }]);
  await g.close();
  say('only with the keyboard');
}

async function calm() {
  const g = await bench({ seats: 2, calm: true, width: 1440, height: 760, query: '&game=short' });
  const moving = () => g.page.evaluate(() => document.getAnimations().length + document.querySelectorAll('.cv-fly, .is-coming').length);
  await play(g, {
    async each() { assert.equal(await moving(), 0, 'nothing moves'); return null; },
    stop: (v, n) => n >= 24 || v.over,
  });
  // What is new is marked instead.
  await table(g, { spices: '1112', cards: '+11 ^2' });
  await press(g, 0, 'card-0');
  for (const s of g.seats) assert.equal(await s.root.locator('.cv-piece.is-new').count(), 2, 'the two new spices');
  await g.close();
  say('reduced motion: nothing moves, and what is new is marked');
}

// ---------------------------------------------------------------- sizes

/** The room a game has on common screens, below the bar at the top. The third number: the edge at the bottom that an iPhone keeps for itself. */
const SIZES = [[402, 764, 34], [750, 354, 21], [360, 592], [360, 640], [375, 619], [390, 796], [412, 867], [430, 884], [600, 590], [717, 806], [768, 976], [840, 712], [1024, 720], [1180, 772], [1280, 672], [1366, 720], [1536, 816], [1920, 1032], [2560, 1392], [2560, 1000], [844, 342], [740, 312], [667, 327], [640, 312], [932, 382]];

/** Runs in the page: everything that is wrong with where things are. `edge`: what has to stay free at the bottom. `tight`: for a moment a message of the room
 *  takes 90 px of a phone. Then everything is a little smaller. */
function layout(r, { edge = 0, tight = false } = {}) {
  for (const a of r.getAnimations({ subtree: true })) a.finish();
  const out = [], all = r.getBoundingClientRect(), $ = (q, n = r) => [...n.querySelectorAll(q)], small = Math.min(all.width, all.height) < 600, by = tight ? .88 : 1;
  const seen = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && n.getBoundingClientRect().width > 0, live = $('.cv-end:not([hidden])').length ? '.cv-end' : '.cv-table', box = (n) => n.getBoundingClientRect();
  const say = (n) => `${n.closest('[data-testid]')?.dataset.testid ?? ''} ${(n.getAttribute('class') ?? n.tagName).split(' ').slice(0, 2).join('.')}`.trim(), hit = (a, b, by = 1) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > by && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > by;
  for (const n of $(`${live} :is(button, .cv-card, .cv-beast, .cv-rack > i, .cv-piece, .cv-coin, .cv-on, .cv-token, .cv-sign, .cv-sum, .cv-name, .cv-verb, .cv-points, .cv-times, .cv-row, .result)`)) {
    if (!seen(n)) continue;
    const b = box(n);
    if (b.left < all.left - 1 || b.right > all.right + 1 || b.top < all.top - 1 || b.bottom > all.bottom - edge + 1) out.push(`${say(n)} sticks out`);
  }
  const apart = (list, by) => list.filter(seen).forEach((n, i, l) => { for (const m of l.slice(i + 1)) if (!n.contains(m) && !m.contains(n) && hit(box(n), box(m), by)) out.push(`${say(n)} overlaps ${say(m)}`); });
  if (live === '.cv-table') {
    apart($('.cv-other, .cv-tag, .cv-stall, .cv-mine, .cv-key, .cv-sign, .cv-side > .cv-turn > .cv-sum, .cv-times, .cv-hand > .cv-card').filter((n) => !n.classList.contains('is-drafted'))); // what I have chosen rises a little
    for (const n of $('.cv-other')) apart($('.cv-who, .cv-did, .cv-minis', n)); // the load may reach up beside the name, but not into it
    for (const n of $('.cv-other')) { const who = box(n.querySelector('.cv-name')), rack = box(n.querySelector('.cv-rack')); if (hit(who, rack, 3)) out.push(`the load of ${n.dataset.testid} covers the name`); }
    for (const c of $('.cv-coin').filter(seen)) for (const p of $('.cv-tag .cv-points')) if (hit(box(c), (() => { const s = document.createRange(); s.selectNodeContents(p); return s.getBoundingClientRect(); })(), 2)) out.push('a coin covers a number');
    for (const v of $('.cv-verb').filter(seen)) for (const c of $('.cv-coin, .cv-awning, .cv-hand > .cv-card').filter(seen)) if (hit(box(v), box(c), 2)) out.push(`"${v.textContent}" lies under ${say(c)}`);
    const flat = r.dataset.shape === 'flat', cards = $('.cv-hand > .cv-card').length, least = flat ? (cards > 14 || (cards > 12 && all.width < 700) ? 9.5 : 11.5) : cards > 14 ? 11.5 : cards > 12 ? 13 : 13.5; // up to fourteen cards are nothing special, but on the smallest phones lying on their side a finger must hit them, too
    for (const n of $('.cv-tag .cv-spice, .cv-stall .cv-face .cv-spice, .cv-hand .cv-spice')) if (box(n).width < (n.closest('.cv-hand') ? least : 13.5) * by) { out.push(`${say(n.closest('button'))}: a spice is only ${box(n).width.toFixed(1)} wide`); break; }
    for (const n of $('.cv-minis .cv-card').filter((n) => n.parentElement.checkVisibility())) if (box(n).height < 30 * by) { out.push(`a card of ${n.closest('.cv-other').dataset.testid} is only ${box(n).height.toFixed(0)} high`); break; }
    for (const n of $('.cv-other .cv-piece')) if (box(n).width < 9.5 * by) { out.push(`the load of others: only ${box(n).width.toFixed(1)} wide`); break; }
    for (const n of $('.cv-hand > .cv-card, .cv-stall, .cv-tag, .cv-key').filter(seen)) { const b = box(n); if (small && (b.width < 34 || b.height < (n.classList.contains('cv-pick') && r.dataset.shape === 'flat' ? 32 : 40) * by)) out.push(`${say(n)} is hard to hit: ${b.width.toFixed(0)} x ${b.height.toFixed(0)}`); }
    for (const n of $('.cv-buttons .cv-key')) if (box(n).height < 43.5 * by) out.push(`${say(n)} is only ${box(n).height.toFixed(0)} high`);
    // What I would pay hangs from the awnings, and hides nothing that I choose by.
    for (const t of $('.cv-token').filter(seen)) {
      const where = t.closest('.cv-stall').dataset.testid;
      for (const n of $('.cv-verb, .cv-tag, .cv-on, .cv-token, .cv-stall :is(.cv-face .cv-spice, .cv-plus, .cv-step)').filter(seen)) if (n !== t && !t.contains(n) && hit(box(t), box(n), 2)) out.push(`the payment on ${where} covers ${say(n)}${n.matches('.cv-verb') ? ` "${n.textContent}"` : ''} by ${(Math.min(box(t).bottom, box(n).bottom) - Math.max(box(t).top, box(n).top)).toFixed(1)}`);
      if (box(t.querySelector('.cv-spice')).width < 13.5 * by) out.push(`the payment on ${where} is only ${box(t.querySelector('.cv-spice')).width.toFixed(1)} wide`);
    }
    // Spices stay on their card, and in their places.
    for (const c of $('.cv-tag, .cv-stall .cv-card, .cv-hand > .cv-card')) for (const s of $('.cv-face .cv-spice, .cv-fill .cv-spice, .cv-step, .cv-arrow, .cv-plus', c)) { const a = box(s), b = box(c); if (a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1) { out.push(`${say(c)}: ${say(s)} hangs over the edge`); break; } }
    for (const c of $('.cv-face, .cv-tagface').filter(seen)) { const parts = $('.cv-spice, .cv-arrow, .cv-plus, .cv-points', c); parts.forEach((n, i) => { for (const m of parts.slice(i + 1)) if (hit(box(n), box(m), 3.5)) out.push(`${say(c)}: ${say(n)} covers ${say(m)}`); }); }
  } else {
    const parts = $('.cv-row, .cv-dock');
    apart(parts);
    for (const row of $('.cv-row')) apart([...row.children]);
    apart($('.result h2, .result-sub, .result .btn'), 0);
    for (const n of $('.result h2, .result-sub, .result .btn').filter(seen)) if (n.scrollWidth > n.clientWidth + 1 || box(n).height > (n.matches('.btn') ? 50 : parseFloat(getComputedStyle(n).fontSize) * (n.textContent.length > 14 ? 3.1 : 1.7))) out.push(`"${n.textContent}" is broken into lines`);
    for (const n of $('.cv-end .btn').filter(seen)) if (small && box(n).height < 40) out.push(`${n.textContent} is hard to hit`);
    if ($('.cv-book')[0].scrollHeight > $('.cv-book')[0].clientHeight + 1) out.push('the scores are cut off');
  }
  for (const n of $(`${live} :is(.cv-verb, .cv-sign, .cv-sign b, .cv-key, .cv-awning, .cv-points, .cv-sum, .cv-times, .cv-total)`)) if (seen(n) && n.scrollWidth > n.clientWidth + 1.5) out.push(`"${n.textContent}" is cut off`);
  for (const n of $(`${live} *`)) if (seen(n) && [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && !n.closest('svg, .cv-minis, .cv-did') && parseFloat(getComputedStyle(n).fontSize) < (small ? 9.5 : 10.5) * by) out.push(`"${n.textContent}" is only ${getComputedStyle(n).fontSize}`);
  const sign = r.querySelector('.cv-sign b'), size = parseFloat(getComputedStyle(sign).fontSize);
  if (r.dataset.turn === 'me' && live === '.cv-table' && r.dataset.ask === 'none' && size < (small ? (sign.textContent === 'Your turn' ? 18.9 : 14.4) : sign.textContent === 'Your turn' ? 25.9 : 21)) out.push(`"${sign.textContent}" is only ${size}px`);
  for (const n of [r, r.parentElement, document.scrollingElement]) { n.scrollTop = 40; n.scrollLeft = 40; if (n.scrollTop || n.scrollLeft) out.push('it can be scrolled'); n.scrollTop = n.scrollLeft = 0; }
  return [...new Set(out)];
}

/** Runs in the page: the card with the full text for everything that has one. It lies on the screen, whole, and never on what it is about. */
function texts(r) {
  const out = [], all = r.getBoundingClientRect(), tip = r.querySelector('.cv-tip'), box = (n) => n.getBoundingClientRect();
  for (const n of r.querySelectorAll('.cv-other, .cv-tag, .cv-stall, .cv-mine, .cv-hand > .cv-card')) {
    n.focus({ preventScroll: true });
    if (tip.hidden) { out.push(`${n.dataset.testid}: no text`); continue; }
    for (const a of tip.getAnimations()) a.finish();
    const t = box(tip), b = box(n), id = n.dataset.testid;
    if (t.left < all.left || t.right > all.right || t.top < all.top || t.bottom > all.bottom) out.push(`${id}: the text sticks out`);
    if (tip.scrollHeight > tip.clientHeight + 1 || tip.scrollWidth > tip.clientWidth + 1) out.push(`${id}: the text is too large for its card`);
    if (Math.min(t.right, b.right) - Math.max(t.left, b.left) > 2 && Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top) > 6 * Math.max(1, parseFloat(r.style.getPropertyValue('--u')))) out.push(`${id}: the text covers it by ${Math.round(Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top))}`);
    const keys = [...r.querySelectorAll('.cv-buttons .cv-key')].map(box);
    if (keys.some((k) => Math.min(t.right, k.right) - Math.max(t.left, k.left) > 1 && Math.min(t.bottom, k.bottom) - Math.max(t.top, k.top) > 1)) out.push(`${id}: the text covers the buttons`);
    if (parseFloat(getComputedStyle(tip.querySelector('p')).fontSize) < 11.5) out.push(`${id}: the text is too small`);
  }
  document.activeElement.blur();
  return [...new Set(out)];
}

/** Tables from real games: the first turn, the middle, one with a great many cards, and the end. */
function scenes(seats) {
  const out = {}, minds = ['steady', 'builder', 'coins', 'sprinter'].slice(0, seats);
  let last = null;
  playGame({ seed: `scene${seats}`, minds, each: (s, a, next) => {
    if (!out.start) out.start = s;
    if (!out.middle && next.last.n > 14 * seats && next.turn === 0 && pieces(next.players[0].spices) > 5) out.middle = next;
    if (!out.theirs && next.last.n > 15 * seats && next.turn !== 0) out.theirs = next;
    if (next.finale !== null && !out.finale && next.turn === 0) out.finale = next;
    last = next;
  } });
  const s = out.middle, extra = s.deck.slice(0, 16 - s.players[0].cards.length); // sixteen cards: more than anybody has ever had in a game of the bots
  out.crowded = { ...s, deck: s.deck.slice(extra.length), row: s.row.map((c, i) => ({ ...c, on: i ? [i > 3 ? 0 : 2, 1, 0, 0] : [4, 2, 1, 1] })), players: s.players.map((p) => ({ ...p, spices: [4, 3, 2, 1], cards: [...p.cards, ...extra.map((id, i) => ({ id, used: i % 3 === 0 }))].slice(0, 16) })) };
  // The widest there is: both coins on orders of 20 points, the longest trades in the row, and more of them in everybody's hand.
  const long = ['+1111', '^3', '11111>44', '1111>34', '222>1133', '22>1113', '3>122', '4>1122'];
  out.widest = { ...s, turn: 0, orders: ['44444', '123444', '223344', '33444', '112233'], coins: [2, 2], row: ['11111>333', '44>22233', '33>11222', '44>12333', '33>1124', '3>11112'].map((id, i) => ({ id, on: i ? [1, 1, 0, 0] : [2, 1, 1, 1] })),
    players: s.players.map((p) => ({ ...p, spices: [4, 3, 2, 1], cards: long.map((id, i) => ({ id, used: i % 3 === 2 })), done: Object.keys(ORDERS).slice(0, s.goal - 1).map((id) => ({ id, coin: 3 })) })) };
  // As many as people really hold at the end, and the widest of them.
  const many = [...FIRST, ...long.slice(2), '11111>333', '44>22233', '33>11222', '44>12333', '3>11112', '1111>33'];
  out.many = { ...s, turn: 0, row: s.row.map((c, i) => ({ ...c, on: i ? [0, 0, 0, 0] : [1, 0, 0, 0] })), players: s.players.map((p) => ({ ...p, spices: [3, 2, 2, 3], cards: many.map((id, i) => ({ id, used: i % 4 === 3 })) })) };
  out.finale ??= { ...s, finale: 1 };
  out.end = last;
  return out;
}

async function sizes() {
  const asked = (name, all) => onlyNamed(all, flag(name)?.split('=')[1].split(',') ?? [], { whole: true }).map(([, x]) => x); // for a closer look: --only=360x592,1280x672 --seats=2
  const screens = asked('only', SIZES.map((s) => [s.slice(0, 2).join('x'), s])), tables = asked('seats', [2, 3, 4].map((n) => [`${n}`, n]));
  for (const seats of tables) {
    const g = await bench({ seats, show: [0], calm: true, query: '&names=Ana,Maximiliana Rose,Cem,Ben' }), { root } = g.seats[0], all = scenes(seats), bad = [];
    const client = await g.page.context().newCDPSession(g.page);
    for (const [width, height, edge = 0] of screens) {
      await g.page.setViewportSize({ width, height });
      await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: edge } });
      await g.page.mouse.move(-20, -20);
      for (const [name, state] of Object.entries(all)) {
        await g.page.evaluate((s) => bench.load(s), state);
        await g.page.waitForTimeout(name === 'end' ? 120 : 40);
        for (const p of await root.evaluate(layout, { edge })) bad.push(`${seats} seats, ${width} x ${height}, ${name}: ${p}`);
        if (name === 'middle' || name === 'crowded') {
          await g.page.keyboard.press('Shift');
          for (const p of await root.evaluate(texts)) bad.push(`${seats} seats, ${width} x ${height}, ${name}: ${p}`);
        }
        if (shots && [[360, 592], [1280, 672], [740, 312], [768, 976]].some(([w, h]) => w === width && h === height)) await g.page.screenshot({ path: `${shots}/${seats}-${width}x${height}-${name}.png` });
      }
      // The choices that stand where the turn sign was.
      const s = all.middle, some = (cards) => ({ ...s, players: s.players.map((p, i) => (i ? p : { ...p, spices: [4, 2, 2, 1], cards: hand(cards) })) });
      await g.page.evaluate((s) => bench.load(s), some('+111 ^2 11>22'));
      await g.page.waitForTimeout(340);
      for (const id of ['card-0', 'card-1', 'card-2']) { // what stays behind, raising, how often
        await at(g, 0, id).click();
        await g.page.mouse.move(-20, -20);
        for (const p of await root.evaluate(layout, { edge })) bad.push(`${seats} seats, ${width} x ${height}, choice of ${id}: ${p}`);
        await g.page.keyboard.press('Escape');
      }
      // What I would pay with: five spices, on five traders.
      await g.page.evaluate((s) => bench.load(s), { ...some('+111 ^2 11>22'), row: s.row.map((c, i) => ({ ...c, on: [[2, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0], [0, 1, 1, 0], [1, 1, 1, 1], [0, 0, 0, 0]][i] })) });
      await g.page.waitForTimeout(40);
      for (const k of [0, 1, 2, 2, 3]) await root.locator(`.cv-mine .cv-piece[data-kind="${k}"]:not(.is-paid)`).first().click();
      await g.page.mouse.move(-20, -20);
      if (await lies(g) !== '01223') bad.push(`${seats} seats, ${width} x ${height}, paying: ${await lies(g)} lies on the traders`);
      for (const p of await root.evaluate(layout, { edge })) bad.push(`${seats} seats, ${width} x ${height}, paying: ${p}`);
      if (shots && [[360, 592], [1280, 672], [740, 312], [768, 976]].some(([w, h]) => w === width && h === height)) await g.page.screenshot({ path: `${shots}/${seats}-${width}x${height}-paying.png` });
      await g.page.keyboard.press('Escape');
    }
    assert.deepEqual(bad, [], `${bad.length} things are wrong:\n${bad.slice(0, 1000).join('\n')}`);
    say(`${seats} seats: ${Object.keys(all).length} tables and 4 choices on ${screens.length} screens`);
    await g.close();
  }
}

// ---------------------------------------------------------------- whatever the host sends

async function hostile() {
  const EVIL = '<img src=x onerror="window.pwned=1">', JUNK = [null, '', EVIL, '__proto__', -1, 1e9, 1.5, true, [], {}, [[]], { length: 1e9 }, '4>33', { id: '4>33', used: 1, on: [1e9, 1e9, 1e9, 1e9], coin: 3 }];
  const g = await bench({ seats: 3, show: [0], width: 1280, height: 672 }), rng = createRng('evil'), all = Object.values(scenes(3));
  const views = await g.page.evaluate((list) => list.map((s) => bench.game.logic.view(s, 0)), all);
  const spoil = (v, chance) => (rng.next() < chance ? rng.pick(JUNK) : Array.isArray(v) ? v.map((x) => spoil(x, chance)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, chance)])) : v);
  const tables = [...JUNK, ...Array.from({ length: 160 }, (_, i) => { const v = spoil(rng.pick(views), [0.03, 0.12, 0.4][i % 3]); if (v && typeof v === 'object' && !Array.isArray(v) && i % 2) v.last = { ...(v.last ?? {}), n: 1000 + i, type: rng.pick(['play', 'buy', 'deliver', 'rest', 'undo']), card: '4>33', order: '1234', seat: i % 3, pay: Array(50).fill(2), drop: [9, 9, 9, 9], ups: Array(99).fill(1), times: 1e9 }; return v; }), { ...views[1], row: Array(5000).fill({ id: '4>33', on: [9, 9, 9, 9] }), players: Array(5000).fill({ cards: Array(5000).fill({ id: '^2' }) }) }];
  for (const [i, t] of tables.entries()) {
    await g.page.evaluate(([v, initial]) => bench.raw(0, v, { initial }), [t, i % 3 === 0]);
    if (i % 4 === 0) { await g.page.waitForTimeout(60); const id = rng.pick(['card-0', 'card-1', 'trader-0', 'trader-3', 'order-0', 'go', 'back', 'player-1', 'player-0']); if (await at(g, 0, id).count()) await at(g, 0, id).dispatchEvent('click'); }
  }
  await g.page.waitForTimeout(1500);
  const { ran, markup, nodes } = await g.page.evaluate(() => ({ ran: window.pwned ?? 0, markup: document.querySelectorAll('img').length, nodes: document.querySelectorAll('.g-caravan *').length }));
  assert.deepEqual([ran, markup], [0, 0]);
  assert.ok(nodes < 6000, `${nodes} elements`);
  // And after all that an honest table is drawn as it should be.
  await g.page.evaluate(() => bench.sounds.splice(0));
  await load(g, { ...all[1], last: { ...all[1].last, n: 5000 } });
  await settled(g);
  await checkScreen(g, 0, await g.seats[0].state());
  // Leaving in the middle of a move leaves nothing behind.
  await g.page.evaluate(() => { bench.act(bench.state.turn, { type: 'buy', slot: 0, pay: [], n: bench.state.last.n }); bench.views[0].destroy(); });
  await g.page.waitForTimeout(1600);
  assert.deepEqual(await g.page.evaluate(() => [document.querySelectorAll('.game-root > *').length, document.getAnimations().length]), [0, 0]);
  await g.close();
  say(`${tables.length} broken tables: nothing runs, nothing breaks, and nothing is left when the game is put away`);
}

const MANY = readFileSync(new URL('../../dev/harness.html', import.meta.url), 'utf8').includes('seats'); // can a room hold more than two here?
const PARTS = {
  mouse: () => whole('mouse', { seed: '5', lag: 120 }, ['steady', 'coins']),
  finger: () => whole('finger', { phone: true, seed: '8', opts: { game: 'short' } }, ['builder', 'sprinter']),
  ...(MANY && {
    three: () => crowd('three', { seats: 3, seed: '5', lag: 80, gone: 2 }),
    four: () => crowd('four', { seats: 4, seed: '6', gone: 0, opts: { game: 'short' } }),
    phones: () => crowd('phones', { seats: 4, phone: true, seed: '9', gone: 1, opts: { game: 'short' } }),
  }),
  bench: many, moves, keys, calm, sizes, hostile,
};
let failed = 0;
for (const [name, run] of onlyNamed(Object.entries(PARTS), wanted, { whole: true })) {
  try { await run(); } catch (err) { failed++; console.log(`FAIL  ${name}: ${err.stack ?? err}`); if (shots) await latest?.screenshot({ path: `${shots}/failed-${name}.png` }).catch(() => {}); }
}
await browser.close();
server.close();
for (const p of [...new Set(problems)]) console.log(p);
console.log(failed || problems.length ? `\n${failed} parts failed, ${problems.length} page errors` : `\nSpice Caravan works (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failed || problems.length ? 1 : 0);
