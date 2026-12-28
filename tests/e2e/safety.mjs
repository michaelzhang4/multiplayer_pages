// A hostile partner, in both directions: nothing they send may run as code or end up as markup in the other page.
//   node tests/e2e/safety.mjs [name-filter]     exits 1 if anything gets through. Local transport, so nothing leaves this computer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { gif } from '../fixtures/gif.mjs';
import { ARENA_IDS } from '../../js/games/monsters/arenas.js';
import { STATUS } from '../../js/games/monsters/logic.js';

const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
const EVIL = '"><img src=x onerror="window.pwned=(window.pwned||0)+1">';
let failed = 0, rooms = 0;

/** `state`: the match goes on from there. The host finds it in its storage, as after a reload. `options`: what was chosen in the lobby. */
async function room(game, state = null, options = null) {
  const ctx = await browser.newContext(), errors = { host: [], guest: [] }, code = `safetyroom${++rooms}`.replace(/[01]/g, '7');
  const open = async (role) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors[role].push(e.message));
    await p.goto(`${base}?net=local&debug=1&role=${role}&cid=${role}${role === 'host' ? `&auto=${game}${options ? `&opts=${encodeURIComponent(JSON.stringify(options))}` : ''}` : ''}#r=${code}`);
    return p;
  };
  const host = await open('host'), guest = await open('guest');
  for (const p of [host, guest]) await p.waitForFunction(() => window.__mp?.state, null, { timeout: 15000 });
  if (state) {
    await host.addInitScript(() => { // both pages share this storage, and the other one may save its copy at any moment: so the state only goes in when this page looks for the match, until it saves the match itself
      const wanted = localStorage.getItem('test:state'), { getItem, setItem } = Storage.prototype;
      if (!wanted) return;
      localStorage.removeItem('test:state');
      Storage.prototype.getItem = function (key) {
        const text = getItem.call(this, key), saved = text && String(key).startsWith('mp:room:') ? JSON.parse(text) : null;
        return saved?.match ? JSON.stringify({ ...saved, match: { ...saved.match, state: JSON.parse(wanted) } }) : text;
      };
      Storage.prototype.setItem = function (key, text) { if (String(key).startsWith('mp:room:')) Object.assign(Storage.prototype, { getItem, setItem }); setItem.call(this, key, text); };
    });
    await host.evaluate((s) => localStorage.setItem('test:state', s), JSON.stringify(state));
    await host.reload();
  }
  return { host, guest, errors, close: () => ctx.close() };
}
/** What got through: code that ran, and markup that was created. */
const damage = (p) => p.evaluate(() => ({ ran: window.pwned ?? 0, markup: document.querySelectorAll('img').length }));
const none = { ran: 0, markup: 0 };

const checks = {
  async 'a host that poisons every card and number it sends (Hanabi)'() {
    const r = await room('hanabi');
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t), suits = ['red', 'yellow', 'green', 'blue', 'white'];
      const poison = (v, k) => (['suit', 'rank', 'value', 'kind'].includes(k) || (typeof v === 'number' && suits.includes(k)) ? EVIL
        : Array.isArray(v) ? v.map((x) => poison(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, x]) => [a, poison(x, a)])) : v);
      window.poisoned = 0;
      t.send = (m, o) => { if (m?.t !== 'view') return real(m, o); window.poisoned++; return real(poison(m), o); };
    }, EVIL);
    const mover = [r.host, r.guest][await r.host.evaluate(() => window.__mp.state.turn)];
    await mover.locator('[data-testid^="play-"]').first().click({ timeout: 8000 });
    await r.guest.waitForTimeout(1200);
    assert.ok(await r.host.evaluate(() => window.poisoned) > 0, 'the test really sent something hostile');
    assert.deepEqual(await damage(r.guest), none);
    await r.close();
  },
  async 'a guest that sends junk of every kind (minesweeper)'() { await junk('minesweeper'); },
  async 'a guest that sends junk of every kind (Hanabi)'() { await junk('hanabi'); },
  async 'a host that poisons every card, price, number and list it sends (Metal Market)'() {
    const r = await room('metals');
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const books = [0, 1].map(() => ({ coins: { copper: Array(500).fill(EVIL), gold: EVIL }, extras: Array(500).fill({ size: EVIL, value: EVIL }), jellies: 1e9 }));
      const tally = { reason: EVIL, bloom: EVIL, totals: [EVIL, 1e300], winner: 1, by: '__proto__', books };
      const sale = { type: 'sell', seat: 0, metal: EVIL, count: 1e9, coins: Array(500).fill(EVIL), bonus: { size: EVIL, value: EVIL } }, swap = { type: 'swap', seat: 0, slots: [EVIL, -1, 1e9, 2], took: Array(500).fill(EVIL), gave: [EVIL, 'jelly', 'gold'] };
      const kinds = [
        (v, n) => ({ ...leaves(v), last: { ...leaves(v.last), n } }), (v) => leaves(v), () => ({}), () => ({ last: null, market: null, hand: {}, theirs: null, prices: [] }),
        (v, n) => ({ ...v, market: Array(500).fill(EVIL), hand: Array(500).fill('gold'), jellies: 1e9, prices: { gold: Array(500).fill(9) }, last: { ...sale, n } }),
        (v, n) => ({ ...v, hand: EVIL, theirs: { cards: 1e9, chips: 1e9, extras: 1e9 }, last: { ...swap, n } }), (v, n) => ({ ...v, last: { n, type: '__proto__', seat: EVIL } }), (v, n) => ({ ...v, last: { ...swap, seat: 1, n } }),
        (v, n) => ({ ...v, log: Array(5000).fill(sale), last: { ...sale, n } }), (v, n) => ({ ...v, log: [...Array(200).fill({ ...swap, seat: EVIL }), EVIL, null, { type: EVIL }, { ...sale, bonus: EVIL, coins: EVIL }], last: { ...swap, n } }), (v, n) => ({ ...v, log: EVIL, last: { ...swap, n } }),
        (v, n) => ({ ...v, tally, wins: [EVIL, 1e9], over: null, last: { ...sale, n } }), (v, n) => ({ ...v, tally, log: Array(5000).fill(sale), over: { winner: EVIL }, last: { ...sale, n } }),
      ];
      t.send = (m, o) => { if (m?.t === 'view') window.honest = m; return real(m, o); };
      window.forge = (k) => { const { honest } = window, make = kinds[k]; if (make) real({ ...honest, v: honest.v + k + 1, state: make(honest.state, honest.state.last.n + k + 1) }); return !!make; };
    }, EVIL);
    // One honest move, then every kind of poison in its envelope. The list of past trades is open and shows all of it.
    await r.guest.click('[data-testid="history-button"]');
    const [seat, n] = await r.host.evaluate(() => [window.__mp.state.turn, window.__mp.state.last.n]);
    await (seat ? r.guest : r.host).evaluate((n) => window.__mp.api.dispatch({ type: 'gather', n }), n);
    await r.host.waitForFunction(() => window.honest, null, { timeout: 8000 });
    for (let k = 0; await r.host.evaluate((k) => window.forge(k), k); k++) { await r.guest.waitForTimeout(500); assert.deepEqual(await damage(r.guest), none); }
    assert.equal(await r.guest.evaluate(() => window.__mp.state.over?.winner), EVIL, 'the poison really arrived');
    await r.guest.waitForTimeout(4000); // chips fly, the result opens line by line
    assert.deepEqual(await damage(r.guest), none);
    assert.ok(await r.guest.evaluate(() => { const all = document.querySelectorAll('.g-metals *').length; return all > 100 && all < 6000; }), 'the table is still there, and no list was endless');
    assert.deepEqual(r.errors.guest, []);
    await r.close();
  },
  async 'a guest that sends junk of every kind (Metal Market)'() { await junk('metals'); },
  async 'a host that poisons every card, spice, order and list it sends (Spice Caravan)'() {
    const r = await room('caravan');
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const many = [1e9, EVIL, -1, 1e300], trade = { type: 'play', seat: 0, card: '4>33', times: 1e9, ups: Array(500).fill(EVIL), drop: many, got: many }, buy = { type: 'buy', seat: 1, card: '+4', slot: 1e9, pay: Array(500).fill(EVIL), drop: many, got: many };
      const sold = { type: 'deliver', seat: 0, order: '1234', slot: EVIL, coin: EVIL }, someone = { spices: Array(500).fill(1e9), cards: Array(5000).fill({ id: '+4', used: EVIL }), done: Array(5000).fill({ id: '1234', coin: EVIL }), did: { ...trade, seat: EVIL } };
      const kinds = [
        (v, n) => ({ ...leaves(v), last: { ...leaves(v.last), n } }), (v) => leaves(v), () => ({}), () => ({ last: null, row: null, orders: {}, players: null, coins: EVIL }),
        (v, n) => ({ ...v, row: Array(5000).fill({ id: '4>33', on: many }), orders: Array(5000).fill('1234'), coins: many, deck: EVIL, tags: 1e300, last: { ...trade, n } }),
        (v, n) => ({ ...v, row: [{ id: EVIL, on: EVIL }, { id: '__proto__' }, null, EVIL, 7], orders: [EVIL, '__proto__', null, {}, 7], last: { ...buy, n } }),
        (v, n) => ({ ...v, players: Array(5000).fill(someone), turn: EVIL, goal: 1e300, last: { ...sold, n } }), (v, n) => ({ ...v, players: [someone, { did: EVIL }], away: EVIL, finale: EVIL, first: EVIL, last: { ...sold, seat: EVIL, n } }),
        (v, n) => ({ ...v, last: { n, type: '__proto__', seat: EVIL } }), (v, n) => ({ ...v, last: { ...trade, card: '__proto__', n } }), (v, n) => ({ ...v, undo: EVIL, last: { ...sold, order: 'constructor', n } }),
        (v, n) => ({ ...v, players: [someone, someone], over: { winner: EVIL, ranking: Array(5000).fill(EVIL), scores: EVIL }, last: { ...sold, n } }),
      ];
      t.send = (m, o) => { if (m?.t === 'view') window.honest = m; return real(m, o); };
      window.forge = (k) => { const { honest } = window, make = kinds[k]; if (make) real({ ...honest, v: honest.v + k + 1, state: make(honest.state, honest.state.last.n + k + 1) }); return !!make; };
    }, EVIL);
    // One honest move, then every kind of poison in its envelope, while the guest reads the full text of something.
    const [seat, n] = await r.host.evaluate(() => [window.__mp.state.turn, window.__mp.state.last.n]);
    await [r.host, r.guest][seat].evaluate((n) => window.__mp.api.dispatch({ type: 'play', card: '+11', n }), n);
    await r.host.waitForFunction(() => window.honest, null, { timeout: 8000 });
    for (let k = 0; await r.host.evaluate((k) => window.forge(k), k); k++) {
      await r.guest.locator(k % 2 ? '[data-testid="player-0"]' : '[data-testid="player-1"]').hover({ force: true, timeout: 3000 }).catch(() => {});
      await r.guest.waitForTimeout(500);
      assert.deepEqual(await damage(r.guest), none);
    }
    assert.equal(await r.guest.evaluate(() => window.__mp.state.over?.winner), EVIL, 'the poison really arrived');
    await r.guest.waitForTimeout(3500); // spices fly, and the scores open
    assert.deepEqual(await damage(r.guest), none);
    assert.ok(await r.guest.evaluate(() => { const all = document.querySelectorAll('.g-caravan *').length; return all > 100 && all < 6000; }), 'the table is still there, and no list was endless');
    assert.deepEqual(r.errors.guest, []);
    await r.close();
  },
  async 'a guest that sends junk of every kind (Spice Caravan)'() { await junk('caravan'); },
  async 'a host that sends every kind of wrong table (Word Spies)'() {
    const r = await room('wordspies'), said = [];
    r.guest.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t), many = (v, n = 500) => Array(n).fill(v);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const evil = { type: 'guess', seat: EVIL, i: EVIL, kind: EVIL }, hit = (i) => ({ n: i + 1, type: 'guess', seat: 0, i, kind: 'agent' }), clue = { seat: 0, word: EVIL.repeat(9), count: EVIL };
      const kinds = [(s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s, n) => ({ ...s, words: many(EVIL), key: many(EVIL), last: { n, type: 'clue', seat: EVIL, word: EVIL, count: EVIL } }),
        (s, n) => ({ ...s, clue, marks: [EVIL, -1, 1e9, 3, 3], last: { ...clue, type: 'clue', n } }), (s, n) => ({ ...s, clue: null, last: { n, type: 'guess', seat: 5, i: 1e9, kind: '__proto__' } }),
        (s, n) => ({ ...s, found: many(EVIL), tried: EVIL, turns: 1e9, left: -5, done: null, log: many({ ...evil, n: 1 }, 20000), last: { ...evil, n } }), (s, n) => ({ ...s, found: many(0, 25), log: Array.from({ length: 25 }, (_, i) => hit(i)), last: { ...hit(24), n } }),
        (s) => leaves(s), () => EVIL, () => [], () => ({}), (s, n) => ({ ...s, giver: EVIL, phase: 'guess', last: { n, type: '__proto__' } }),
        (s, n) => ({ ...s, phase: 'over', keys: [EVIL, null], over: { won: EVIL, reason: EVIL, i: EVIL, spies: EVIL }, last: { ...evil, n } }), (s, n) => ({ ...s, phase: 'over', keys: [many(EVIL), many('agent')], over: { won: true, reason: '__proto__', i: -1, spies: 1e300 }, last: { ...hit(3), n } }),
        (s, n) => ({ ...s, last: { n, type: 'stop', seat: 1 } })]; // the end, taken back before it is on screen
      let good = null;
      t.send = (m, o) => { if (m?.t === 'view') good = m; return real(m, o); };
      window.forge = (k) => { if (!kinds[k]) return false; real({ ...good, v: 1e6 + k, state: kinds[k](good.state, 1000 + k) }); return true; };
      window.goodAgain = () => real({ ...good, v: 2e6 });
      window.__mp.api.dispatch({ type: 'clue', word: 'zigzag', count: 2 });
    }, EVIL);
    await r.guest.waitForFunction(() => window.__mp.state.last.n === 1);
    for (let k = 0; await r.host.evaluate((k) => window.forge(k), k); k++) {
      await r.host.evaluate((EVIL) => { for (const v of [EVIL, null, -1, 99, 2.5, [], {}, '3', [[EVIL]]]) { window.__mp.api.send('ws.at', v); window.__mp.api.send('ws.typing', v); } }, EVIL);
      await r.guest.waitForTimeout(250);
      assert.deepEqual(await damage(r.guest), none, `table ${k}`);
    }
    await r.guest.waitForTimeout(3500); // the result opens, lights fly
    assert.deepEqual(await damage(r.guest), none);
    await r.host.evaluate(() => window.goodAgain());
    await r.guest.waitForFunction(() => document.querySelectorAll('.g-wordspies .ws-card[data-face="word"]').length === 25 && document.querySelector('[data-testid="clue"]').textContent === 'zigzag2');
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-wordspies *').length) < 4000, 'no list was endless');
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  },
  async 'a guest that sends junk of every kind (Word Spies)'() { await junk('wordspies'); },
  async 'a guest that makes moves that are not theirs (Word Spies)'() {
    const r = await room('wordspies'), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state));
    await r.host.evaluate(() => window.__mp.api.dispatch({ type: 'clue', word: 'zigzag', count: 2 }));
    await r.guest.waitForFunction(() => window.__mp.state.last.n === 1);
    const before = await state();
    await r.guest.evaluate((EVIL) => {
      const { api } = window.__mp;
      for (const a of [{ type: 'clue', word: EVIL, count: 1 }, { type: 'clue', word: 'umbrella', count: 1 }, { type: 'stop' }, { type: 'guess', i: EVIL }, { type: 'guess', i: 99 }, { type: 'guess', i: '3' }, { type: 'guess', i: [3] }, { type: 'mark', i: 3, on: EVIL }, { type: 'mark', i: -1, on: true }, { type: '__proto__' }, { type: 'reveal' }]) api.dispatch(a);
      for (const v of [EVIL, null, -1, 99, 2.5, [], {}, '3', [[EVIL]], { at: EVIL }]) { api.send('ws.at', v); api.send('ws.typing', v); }
    }, EVIL);
    await r.host.waitForTimeout(900);
    assert.equal(await state(), before, 'none of it counts');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(await r.host.evaluate(() => ['partner-pointer', 'typing'].map((id) => document.querySelector(`[data-testid="${id}"]`).hidden)), [true, true]);
    assert.equal(await r.guest.evaluate(() => window.__mp.state.keys), null, 'and the other key stays where it is');
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'a host that sends every kind of wrong state, and ink that is not ink (Draw and Guess)'() {
    const r = await room('drawguess'), said = [];
    r.guest.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t), many = (v, n = 500) => Array(n).fill(v);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const g = { id: 1, text: EVIL, hot: true, hit: 0 }, w = { d: 1, artist: 0, twist: 'flip', kind: EVIL, lit: true, text: EVIL, best: many(EVIL) }, card = { kind: EVIL, text: EVIL };
      const kinds = [(s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s, n) => ({ ...s, total: 1e9, wall: many(w, 9000), guesses: many(g, 9000), last: { n, type: 'found', how: EVIL } }),
        (s, n) => ({ ...s, phase: 'draw', artist: 0, d: 5, twist: EVIL, parts: many({ found: true, text: EVIL }), guesses: many(g), last: { n, type: 'guess', id: EVIL } }),
        (s, n) => ({ ...s, phase: 'draw', artist: 1, d: 6, twist: '__proto__', word: EVIL, parts: [{ found: EVIL, text: EVIL }], endsAt: EVIL, last: { n, type: '__proto__' } }),
        (s, n) => ({ ...s, phase: 'draw', artist: 0, d: 7, endsAt: 1e300, limit: EVIL, guesses: [{ ...g, id: 1e300 }, { ...g, id: -5 }, { ...g, text: [EVIL] }, EVIL, null], last: { n, type: 'pick' } }),
        (s, n) => ({ ...s, phase: 'choose', artist: 1, deal: EVIL, cards: many(card), last: { n, type: 'cards' } }), (s, n) => ({ ...s, phase: 'choose', artist: 1, cards: [{ kind: '__proto__', text: EVIL }, { ...card, text: [EVIL] }, card], last: { n, type: 'back' } }),
        (s, n) => ({ ...s, phase: 'choose', wall: [w, w, { ...w, d: 2, lit: EVIL, twist: '__proto__' }], last: { n, type: 'found', seat: EVIL } }), (s) => leaves(s), () => EVIL, () => [], () => ({}), () => null,
        (s, n) => ({ ...s, phase: 'over', total: EVIL, wall: [w, { ...w, d: 2, artist: EVIL, best: [EVIL, {}, 5] }], last: { n, type: 'found' } })];
      let good = null;
      t.send = (m, o) => { if (m?.t === 'view') good = m; return real(m, o); };
      window.forge = (k) => { if (!kinds[k]) return false; real({ ...good, v: 1e6 + k, state: kinds[k](good.state, 1000 + k) }); return true; };
      window.badInk = () => {
        const { api, state } = window.__mp, line = 'AAAA____'.repeat(1400);
        for (const d of [state.d, 1, 5, 6, 7, EVIL]) {
          for (const v of [1, 2, 3, 1e9, EVIL]) for (const k of ['b', 'p', 'e', 'f', 'u', 'c', 'have', 'want', 'snap', '__proto__', EVIL]) for (const x of [EVIL, null, -1, 1e9, {}, [EVIL], 'AAA', 'A'.repeat(30000)]) api.send('dg', { k, g: state.tag, d, v, c: x, s: x, f: x, p: x, l: x, q: 1, i: x, n: x });
          for (let v = 1; v < 160; v++) api.send('dg', { k: v % 2 ? 'b' : 'e', g: state.tag, d, v, c: 1 + (v % 14), s: 3, f: 4, p: line }); // far more than a drawing may hold
        }
        for (const m of [EVIL, null, 5, [], {}]) api.send('dg', m);
      };
    }, EVIL);
    await [r.host, r.guest][await r.host.evaluate(() => window.__mp.state.artist)].evaluate(() => window.__mp.api.dispatch({ type: 'cards', deal: window.__mp.state.deal }));
    await r.guest.waitForFunction(() => window.__mp.state.last.n === 1);
    for (let k = 0; await r.host.evaluate((k) => window.forge(k), k); k++) {
      if (k === 2 || k === 4) await r.host.evaluate(() => window.badInk());
      await r.guest.waitForTimeout(300);
      const lag = await r.guest.evaluate(() => { const at = performance.now(); return new Promise((ok) => setTimeout(() => ok(performance.now() - at), 0)); });
      assert.ok(lag < 2500, `the page still answers (${Math.round(lag)} ms)`);
      assert.deepEqual(await damage(r.guest), none, `state ${k}`);
    }
    await r.guest.waitForTimeout(3500); // drawings fly, the exhibition opens
    assert.deepEqual(await damage(r.guest), none);
    assert.ok(await r.guest.evaluate(() => { const all = document.querySelectorAll('.g-drawguess *').length; return all > 60 && all < 4000; }), 'the room is still there, and no list was endless');
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  },
  async 'a guest that sends junk of every kind (Draw and Guess)'() { await junk('drawguess'); },
  async 'a guest that draws on my paper and makes moves that are not theirs (Draw and Guess)'() {
    const r = await room('drawguess'), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state)), n = (k) => Promise.all([r.host, r.guest].map((p) => p.waitForFunction((k) => window.__mp.state.last.n >= k, k)));
    if (await r.host.evaluate(() => window.__mp.state.artist) === 1) { await r.guest.evaluate(() => window.__mp.api.dispatch({ type: 'pick', deal: 1, card: 0 })); await n(1); await r.host.evaluate(() => window.__mp.api.dispatch({ type: 'giveup', d: window.__mp.state.d })); await n(2); }
    await r.host.evaluate(() => window.__mp.api.dispatch({ type: 'pick', deal: window.__mp.state.deal, card: 0 }));
    await r.guest.waitForFunction(() => window.__mp.state.phase === 'draw');
    const before = await state();
    await r.guest.evaluate((EVIL) => {
      const { api, state: s } = window.__mp;
      for (let v = 1; v < 9; v++) for (const k of ['b', 'p', 'e', 'f', 'u', 'c', 'snap']) api.send('dg', { k, g: s.tag, d: s.d, v, c: 4, s: 3, f: 0, p: 'JJJJTTTT', i: 0, n: 1 });
      api.send('dg', { k: 'have', g: s.tag, l: [[s.d, 1e9]], q: 1 });
      api.send('dg', { k: 'snap', g: s.tag, d: s.d, v: 1e9, i: 0, n: 1, s: 'sE30JJJJTTTT' });
      for (const a of [{ type: 'cards', deal: 1 }, { type: 'pick', deal: 1, card: 0 }, { type: 'back', d: s.d }, { type: 'tick', d: s.d, id: 1, part: 0 }, { type: 'flame', d: s.d, id: 1 }, { type: 'time', d: s.d }, { type: 'guess', d: s.d, text: { EVIL } }, { type: 'guess', d: s.d, text: '\u202e \u0000' }, { type: '__proto__' }]) api.dispatch(a);
    }, EVIL);
    await r.host.waitForTimeout(700);
    assert.equal(await state(), before, 'none of it counts');
    assert.equal(await r.host.evaluate(() => { const c = document.querySelector('[data-testid="dg-ink"]'); return new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer).some((v) => v); }), false, 'the paper is still white');
    await r.guest.evaluate((EVIL) => window.__mp.api.dispatch({ type: 'guess', d: window.__mp.state.d, text: EVIL.repeat(3) }), EVIL);
    await r.host.waitForFunction(() => window.__mp.state.guesses.length === 1);
    assert.deepEqual([await damage(r.host), await damage(r.guest)], [none, none]);
    assert.ok(await r.host.evaluate(() => window.__mp.state.guesses[0].text.length <= 60));
    assert.deepEqual(await r.guest.evaluate(() => [window.__mp.state.word, window.__mp.state.cards, window.__mp.state.parts.map((p) => p.text)]), [null, null, [null]], 'the word stays where it is');
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  ...Object.fromEntries(['yul-green', 'hnd-red', 'kef-black', 'pbh-red'].map((flight) => [`a host that sends every kind of wrong cockpit (Land the Plane, ${flight})`, async () => { // the first flight, and then all the extra boards
    const { FLIGHTS, SLOTS, isThere } = await import('../../js/games/landing/logic.js'), { level, cards } = FLIGHTS[flight], r = await room('landing', null, { level, [level]: flight }), said = [];
    for (const p of [r.host, r.guest]) for (const card of ['together', 'control'].slice(0, cards)) await p.evaluate((card) => window.__mp.api.dispatch({ type: 'card', card }), card);
    await r.guest.waitForFunction((id) => window.__mp.state.phase === 'roll' && window.__mp.state.flight === id, flight, { timeout: 15000 });
    r.guest.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    await r.host.evaluate((EVIL) => {
      const t = window.__mp.transport, real = t.send.bind(t), many = (v, n = 500) => Array(n).fill(v);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const die = { id: EVIL, value: EVIL }, put = { seat: EVIL, die: EVIL, value: EVIL }, placed = Object.fromEntries(['axis-p', 'engine-c', 'coffee-2', 'gear-1', '__proto__', EVIL].map((slot) => [slot, put]));
      const place = { type: 'place', seat: 0, die: 1, slot: 'engine-p', value: EVIL, speed: EVIL, tilt: EVIL, on: EVIL };
      const kinds = [(s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s, n) => ({ ...s, flight: EVIL, traffic: many(1e9), arrivals: many({ value: 1e9, space: 1e9 }), pos: 1e9, dice: [many(die), many({ id: 2, value: 1e9, n: EVIL })], asked: EVIL, placed, last: { ...place, n } }),
        (s, n) => ({ ...s, flight: '__proto__', arrivals: many({ value: EVIL, space: EVIL }), round: 3, phase: 'place', asked: 1, dice: [many(die), many({ id: 1, value: 3, n: -1 })], last: { n, type: 'reroll', seat: 0, count: 1e9, used: EVIL } }),
        (s, n) => ({ ...s, tilt: 1e300, speed: EVIL, gear: EVIL, flaps: EVIL, brakes: -5, coffee: EVIL, rerolls: EVIL, round: EVIL, phase: 'place', turn: 1, rolled: EVIL, last: { ...place, slot: EVIL, n } }),
        (s, n) => ({ ...s, dice: { 0: EVIL, 1: EVIL }, last: { ...place, slot: '__proto__', die: EVIL, seat: EVIL, n } }), (s, n) => ({ ...s, last: { n, type: '__proto__', seat: EVIL } }), (s) => leaves(s), () => EVIL, () => [], () => ({}),
        (s, n) => ({ ...s, phase: 'cards', marks: [many('together'), EVIL], cards: many('__proto__'), spent: EVIL, flipped: EVIL, fuel: EVIL, wind: -1e9, interns: many(EVIL), deadline: EVIL, held: { seat: EVIL, kind: EVIL, value: 3 }, last: { n, type: 'card', card: EVIL, seat: 1 } }),
        (s, n) => ({ ...s, phase: 'place', cards: many('together'), held: { seat: 1, kind: 'intern', value: 1e9 }, swap: { seat: 0, die: EVIL, value: 6 }, fuel: 1e9, wind: 1e300, interns: many(6), deadline: -1e300, last: { ...place, slot: 'ice-p1', by: EVIL, token: EVIL, sky: 4, gain: 'reroll', burnt: 1e9, n } }),
        (s, n) => ({ ...s, flight: s.flight === 'gig-red' ? 'yul-green' : 'gig-red', phase: 'place', last: { ...place, slot: 'fuel', n } }),
        (s, n) => ({ ...s, over: { won: EVIL, reason: EVIL }, speed: EVIL, brakes: EVIL, last: { ...place, n } }), (s, n) => ({ ...s, over: { won: true, reason: '__proto__' }, last: { ...place, n } }), (s, n) => ({ ...s, over: EVIL, last: { n, type: EVIL } })];
      let good = null;
      t.send = (m, o) => { if (m?.t === 'view') good = m; return real(m, o); };
      window.forge = (k) => { if (!kinds[k]) return false; real({ ...good, v: 1e6 + k, state: kinds[k](good.state, 1000 + k) }); return true; };
      window.goodAgain = () => real({ ...good, v: 2e6 });
      window.__mp.api.dispatch({ type: 'roll' });
    }, EVIL);
    await r.guest.waitForFunction(() => window.__mp.state.rolled[0]);
    for (let k = 0; await r.host.evaluate((k) => window.forge(k), k); k++) { await r.guest.waitForTimeout(250); assert.deepEqual(await damage(r.guest), none, `cockpit ${k}`); }
    await r.guest.locator('[data-testid="result"]').waitFor({ timeout: 15000 }); // the whole accident plays, sparks and all
    assert.deepEqual(await damage(r.guest), none);
    await r.host.evaluate(() => window.goodAgain());
    await r.guest.waitForFunction((slots) => document.querySelectorAll('.g-landing .lp-slot').length === slots && document.querySelector('[data-testid="roll"]').checkVisibility() && document.querySelector('.lp-rung.is-now').textContent === '6000', Object.keys(SLOTS).filter((id) => isThere({ flight }, id)).length);
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-landing *').length) < 3000, 'no list was endless');
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  }])),
  async 'a guest that sends junk, and moves that are not theirs (Land the Plane)'() {
    await junk('landing');
    const r = await room('landing'), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state));
    for (const p of [r.guest, r.host]) await p.evaluate(() => window.__mp.api.dispatch({ type: 'roll' }));
    for (const p of [r.host, r.guest]) await p.waitForFunction(() => window.__mp.state.phase === 'place');
    const before = await state();
    await r.guest.evaluate((EVIL) => {
      const { api, state: { dice } } = window.__mp, mine = dice[1][0], place = { type: 'place', die: 0, slot: 'coffee-1', value: mine.value };
      for (const a of [place, { ...place, slot: 'axis-p' }, { ...place, slot: EVIL }, { ...place, slot: '__proto__' }, { ...place, die: EVIL }, { ...place, value: EVIL }, { ...place, seat: 0 }, { type: 'roll' }, { type: 'pass', die: 0 }, { type: 'reroll', dice: EVIL }, { type: 'reroll', dice: [9] }, { type: 'reroll', dice: [0, 0] }, { type: 'reroll', dice: [EVIL] }, { type: 'reroll' }, { type: '__proto__' }, { type: 'reroll', dice: [{ valueOf: 0 }] },
        { type: 'card', card: 'control' }, { type: 'card', card: EVIL }, { type: 'leave', die: 0 }, { type: 'leave', die: EVIL }, { type: 'again', die: 0 }, { type: 'flip', die: 0 }, { type: 'flip', die: EVIL }, { type: 'swap', die: 0 }, { type: 'time' }, { type: 'time', now: 1e300 }, { ...place, slot: 'fuel' }, { ...place, slot: 'ice-b1' }, { ...place, die: 4 }]) api.dispatch(a);
    }, EVIL);
    await r.host.waitForTimeout(900);
    assert.equal(await state(), before, 'none of it counts: it is the pilot\'s turn');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(await r.guest.evaluate(() => window.__mp.state.dice[0]), [0, 1, 2, 3].map((id) => ({ id })), 'and the pilot\'s dice stay hidden');
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'a host that sends every kind of wrong battle (Monster Match)'() {
    const r = await room('monsters'), said = [];
    r.guest.on('console', (m) => { if (m.type() === 'error' && !/^\[monsters\] reduce threw/.test(m.text())) said.push(m.text()); }); // the rules may stumble over such a state, session.js catches that. The drawing may not
    await pickMonsters(r);
    await r.guest.click('[data-testid="history"]'); // the past turns are open and show all of it
    await r.host.evaluate(([EVIL, ARENAS, STATUS]) => {
      const { transport, state: good, session } = window.__mp, many = (v, n = 500) => Array(n).fill(v), id = good.players[0].team[0].id;
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const all = Object.fromEntries(['a', 'b', 'board', 'by', 'chain', 'berries', 'groups', 'gain', 'gem', 'cells', 'm', 'k', 'id', 'evolved', 'charge', 'seat', 'n', 'block', 'hp', 'max', 'shield', 'why', 'lost', 'key', 'left', 'swaps', 'again', 'arena', 'at', 'size', 'food', 'add', 'from', 'got', 'paid', 'used', 'form', 'matched', 'saved', 'stopped', 'whole', 'less', 'status', 'spikes', 'shot'].map((k) => [k, EVIL]));
      const steps = ['swap', 'clear', 'paint', 'ice', 'thaw', 'renew', 'fire', 'echo', 'hit', 'heal', 'max', 'shield', 'steal', 'drain', 'status', 'swaps', 'evolve', 'power', 'every', 'charge', 'fade', 'turn', 'stand', 'used', 'shoot', '__proto__', EVIL].flatMap((t) => [{ ...all, t }, { t }]);
      steps.push(...['move', 'burn', 'zap', 'spikes', 'self', 'every', '__proto__'].flatMap((why) => [{ t: 'hit', why }, { t: 'hit', why, seat: 1, n: 1e9, block: EVIL, hp: 5, shield: -3, at: 99, saved: why }]), ...[...STATUS, '__proto__'].flatMap((key) => [{ t: 'status', key, seat: 1, n: 1e9, add: EVIL, from: 'hit' }, { t: 'status', key, seat: 0, n: -5, from: EVIL }]), { t: 'stand', seat: 0, n: 1e300, hp: -1 }, { t: 'used', m: 0, n: 1e9 }, { t: 'drain', lost: many([0, 'F', 1e9]), got: many([1, EVIL, -4]) });
      const acts = [{ kind: 'fire', id: EVIL, k: EVIL }, { kind: 'evolve', id: '__proto__' }, { kind: EVIL, id }, { kind: 'fire', id, k: 9, dmg: EVIL, heal: 1e300, signs: [[EVIL, 3], ['__proto__', 1], ['burn', EVIL], ['steal', 1e9], EVIL] }, { kind: 'ice', signs: EVIL }, { kind: 'ice', signs: [['gems', 1e9]] }, { kind: 'stand', seat: EVIL, heal: EVIL }, { kind: 'stand', seat: 1, heal: 1e300 }, { kind: 'power', dmg: 5, id: EVIL, times: EVIL, signs: [['paint', EVIL], ['charge', 1e9]] }, { kind: 'power', times: 1e9, shield: 3 }, { kind: 'every', id: EVIL, evolved: EVIL }, { kind: 'every', id, evolved: 1e9, signs: [['spikes', EVIL], ['zaps', 1e9], ['*', EVIL]] }, { kind: 'power', shield: EVIL, signs: [['max', EVIL]] }, EVIL, null];
      // Spikes that are shot, far too many or none, by the owl itself and by whoever repeats it, and what a swap gives to somebody who is not there, or is no spike at all.
      const quills = [9999, 0, EVIL].flatMap((n) => [{ t: 'fire', m: 0, id: 'tockling', k: 1, evolved: 2, paid: {} }, { t: 'shoot', n, spikes: n }, { t: 'hit', seat: 1, n: 5, hp: 100, why: 'move' }, { t: 'fire', m: 1, id: 'beatkin', k: 1, paid: {} }, { t: 'echo', id: 'tockling', k: 1, evolved: 2, shot: n, was: { shot: n, [EVIL]: 3 } }, { t: 'hit', seat: 1, n: 5, hp: 95, why: 'move' }, { t: 'evolve', m: 0, id: 'tockling', form: 2 }, { t: 'status', seat: 0, key: 'ticks', n }]);
      const gifts = [[1, 'spikes', 9999], [EVIL, 'spikes', EVIL], [1, 'burn', 5], [0, EVIL, -1]].flatMap(([seat, key, n]) => [{ t: 'swap', a: 3, b: 10, board: good.board }, { t: 'status', seat, key, n, add: n, from: 'swap' }]);
      const monster = { id: EVIL, evolved: EVIL, used: EVIL, warm: EVIL, fired: EVIL, charge: { [EVIL]: 3, F: EVIL } }, more = { ...Object.fromEntries(STATUS.map((key, i) => [key, [1e9, EVIL, -3][i % 3]])), hp: 1e300, max: EVIL, shield: 1e9, berries: 99, matched: 1e9, gained: EVIL }, less = { ...Object.fromEntries(STATUS.map((key, i) => [key, [-3, 1e300, EVIL][i % 3]])), hp: -1e300, max: 0 };
      // What an arena does, on cells that are not there, twice or none at all, after a match that never was: everything in every arena, though each does only one of them. Then berries that heal.
      const odd = [3, 3, 24, 41, -1, 99, EVIL, null], taken = (by, ...groups) => ({ t: 'clear', by, chain: 1, berries: 2, groups, gain: [[0, 'L', 4], [1, EVIL, 1e9]], board: good.board });
      const went = [taken('columns', ['L', odd], ['B', []]), taken('rows', ['F', odd], ['F', odd]), taken('blast', ['*', odd]), taken('columns'), taken('blast', ['W', []]), taken('match', ['L', odd]), { t: 'paint', gem: '*', cells: odd, board: good.board }, { t: 'paint', gem: 'L', cells: [], board: good.board }, { t: 'charge', gain: [[0, 'F', 1e9], [1, EVIL, 2]] }, { t: 'charge', gain: [] }, { t: 'heal', seat: 1, n: 4, hp: 1e9, food: true }];
      const gone = went.flatMap((e, i) => [taken('match', ['L', i % 2 ? [3, 10, 17, 24] : odd]), { t: 'swaps', n: 1, left: 2 }, { t: 'power', at: [24, EVIL, 1e9][i % 3], size: [4, 5, EVIL][i % 3] }, { ...e, arena: true }, { t: 'heal', seat: 0, n: 2, hp: 50, food: true }]);
      // A wave that eats cells which are not there, twice, or none, once more by whoever repeats it. Or nobody takes the row off, and the next step finds gaps where it looks for gems.
      const bites = [[taken('eaten', ['W', odd], ['F', odd])], [taken('eaten')], [taken('eaten', ['W', []], [EVIL, EVIL])], [{ t: 'swap', a: 35, b: 36, board: good.board }], [{ t: 'paint', gem: 'L', cells: [36, 40], board: good.board }], [{ t: 'ice', cells: [36, 40], board: good.board.toLowerCase() }], [taken('match', ['L', [35, 36, 37]])], []].flatMap((then, i) => [{ t: 'fire', m: 0, id: 'finlet', k: 1, evolved: i % 3, paid: {} }, { t: 'hit', seat: 1, n: 5, hp: 100, why: 'move' }, ...then, { t: 'fire', m: 1, id: 'beatkin', k: 1, paid: {} }, { t: 'echo', id: 'finlet', k: 1, evolved: 2, paid: {}, was: { W: [1e9, 42, EVIL][i % 3] } }, { t: 'hit', seat: 1, n: 5, hp: 95, why: 'move' }, ...then]);
      const ice = good.board.toLowerCase(), cold = [{ t: 'ice', cells: odd, board: ice }, { t: 'ice', cells: EVIL, board: EVIL }, { t: 'thaw', cells: odd, board: good.board }, { t: 'thaw' }, { ...taken('ice', ['L', odd], [EVIL, EVIL]), whole: true }, { t: 'renew', board: ice }];
      const kinds = [...ARENAS.map((arena) => (s, n) => ({ ...s, arena, last: { n, type: 'swap', seat: 0, steps: gone } })), (s, n) => ({ ...s, last: { ...s.last, n, type: 'end', steps: [] } }), (s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s, n) => ({ ...s, last: { n, type: 'fire', seat: 0, id: EVIL, steps } }),
        (s, n) => ({ ...s, log: many({ n: EVIL, seat: EVIL, gems: { F: EVIL, [EVIL]: 3, '*': 1e9, W: 4 }, burn: EVIL, zap: EVIL, heat: 1e300, fed: EVIL, ticks: EVIL, acts }, 3000), last: { n, type: 'end', seat: EVIL, steps: many(EVIL, 9000) } }), (s, n) => ({ ...s, log: many({ n: 1, seat: 1, ticks: 9999, gems: many(EVIL), acts: many(acts[3], 5000) }), last: { n, type: '__proto__', steps: EVIL } }),
        ...[0, 1, EVIL, 7].map((frost) => (s, n) => ({ ...s, frost, thin: many(EVIL), less: 1e9, board: ice, last: { n, type: 'end', seat: 0, steps: cold } })), (s, n) => ({ ...s, players: s.players.map((p) => ({ ...p, ...less, team: p.team.map((m) => ({ ...m, used: 1e9, fired: many(1e9), charge: { ...m.charge, F: 1e300 } })) })), less: EVIL, last: { n, type: 'end', seat: 0, steps: [] } }),
        (s, n) => ({ ...s, players: s.players.map((p) => ({ ...p, ...more })), swaps: 1e9, turns: EVIL, fresh: EVIL, lastMove: { id: EVIL, k: EVIL }, last: { n, type: 'swap', seat: 0, steps: many(steps[2], 40) } }),
        ...[quills, gifts, bites].map((steps) => (s, n) => ({ ...s, lastMove: { id: 'tockling', k: 1, shot: EVIL, was: { shot: 1e300, shield: EVIL, [EVIL]: 3 } }, last: { n, type: 'fire', seat: 0, steps } })),
        (s, n) => ({ ...s, players: s.players.map((p) => ({ ...p, team: [monster, { ...monster, id: '__proto__' }, ...p.team] })), board: EVIL.repeat(9), last: { n, type: 'swap', seat: 0, steps: [] } }), (s, n) => ({ ...s, phase: 'pick', offer: many(EVIL), players: EVIL, last: { n, type: 'pick', id: EVIL, seat: 0, steps: EVIL } }),
        (s, n) => ({ ...s, phase: EVIL, turn: EVIL, board: EVIL, last: { n, type: 'fire', seat: 1, steps: steps.toReversed() } }), () => ({}), () => ({ last: null, players: [], log: {} }), (s) => leaves(s), (s, n) => ({ ...s, arena: EVIL, last: { n, type: 'evolve', seat: 0, steps: steps.map((e) => ({ ...e, arena: true })) } }), (s, n) => ({ ...s, arena: '__proto__', last: { n, type: 'end', seat: 1, steps: [] } }), (s, n) => ({ ...s, phase: 'over', winner: EVIL, last: { n, type: 'fire', seat: 0, steps: [] } })];
      const send = (t, v, state) => transport.send({ t, id: session.match.id, m: session.match.id, game: 'monsters', options: { health: EVIL }, round: 1, startingSeat: 0, seats: [0, 1], v, n: 0, over: false, state });
      window.forge = (k, t) => { if (!kinds[k]) return false; send(t, (t === 'view' ? 1e6 : 2e6) + k, kinds[k](structuredClone(good), 1000 + k)); return true; };
      window.goodAgain = () => send('match', 3e6, good);
      window.lists = { good, steps, quills, gifts, bites, gone, cold };
    }, [EVIL, ARENA_IDS, STATUS]);
    // As a step, which this game does not take from a host, and as a snapshot, which is shown at once.
    for (const way of ['view', 'match']) for (let k = 0; await r.host.evaluate(([k, way]) => window.forge(k, way), [k, way]); k++) { await r.guest.waitForTimeout(250); assert.deepEqual(await damage(r.guest), none, `${way} ${k}`); }
    await r.guest.waitForTimeout(3000);
    assert.deepEqual(await damage(r.guest), none);
    await r.host.evaluate(() => window.goodAgain());
    await r.guest.waitForFunction(() => document.querySelectorAll('.g-monsters [data-cell]').length === 42 && document.querySelectorAll('.g-monsters .mm-mon').length === 4 && document.querySelector('[data-testid="hp-mine"]').textContent > 100);
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-monsters *').length) < 9000, 'no list was endless');
    // Both pages work this game out for themselves, so above no step was ever played, only shown with everything done. The drawing has to get through each of these all the same: a view of its own plays them, for whoever acts and for the other one.
    const { good, ...lists } = await r.host.evaluate(() => window.lists);
    await r.guest.evaluate(async (good) => {
      const { default: game } = await import(new URL('js/games/monsters/index.js', document.baseURI)), mp = window.__mp, box = document.body.appendChild(document.createElement('div'));
      box.style.cssText = 'position: fixed; inset: 0; z-index: 99';
      const view = game.mount(box, mp.api);
      mp.speed = 40;
      window.playAll = (steps, seat) => new Promise((done) => {
        view.update(structuredClone(good), { initial: true });
        mp.audit = (_, next) => { if (next.last.type === 'fire') done(); };
        view.update({ ...structuredClone(good), last: { n: good.last.n + 1, type: 'fire', seat, steps } });
      });
    }, good);
    for (const [name, steps] of Object.entries(lists)) for (const seat of [0, 1]) {
      const over = await r.guest.evaluate(([steps, seat]) => Promise.race([window.playAll(steps, seat), new Promise((ok) => setTimeout(ok, 30000, 'too long'))]), [steps, seat]);
      assert.deepEqual([over ?? 'done', await damage(r.guest), r.errors.guest, said], ['done', none, [], []], `${name}, seat ${seat}`);
    }
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  },
  async 'a guest that sends junk, and moves that are not theirs (Monster Match)'() {
    await junk('monsters');
    const r = await room('monsters'), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state));
    await pickMonsters(r);
    if (await r.host.evaluate(() => window.__mp.state.turn)) { await r.guest.evaluate(() => window.__mp.api.dispatch({ type: 'end' })); await r.host.waitForFunction(() => window.__mp.state.turn === 0); }
    const before = await state();
    await r.guest.evaluate(async (EVIL) => {
      const { api, state } = window.__mp, { legal } = await import(new URL('js/games/monsters/logic.js', document.baseURI));
      for (const a of [...legal(state), { type: 'pick', id: state.offer[5] }, { type: 'pick', id: EVIL }, { type: 'swap', a: EVIL, b: 1 }, { type: 'swap', a: -1, b: 1e9 }, { type: 'swap', a: [3], b: '4' }, { type: 'fire', m: EVIL, k: 0 }, { type: 'fire', m: 0, k: '__proto__' }, { type: 'evolve', m: EVIL }, { type: 'evolve', m: { EVIL } }, { type: '__proto__' }, { type: EVIL }, EVIL, null, 5]) api.dispatch(a);
    }, EVIL);
    await r.host.waitForTimeout(900);
    assert.equal(await state(), before, 'none of it counts: it is the host\'s turn');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'a partner who remembers every kind of wrong game, and a later one than we do (Minesweeper, Hanabi, Monster Match)'() {
    const within = (what, p) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error(`the page hangs: ${what}`)), 15000).unref(); })]);
    for (const game of ['minesweeper', 'hanabi', 'monsters']) {
      const r = await room(game), both = [r.host, r.guest];
      if (game === 'monsters') await pickMonsters(r);
      assert.ok(await r.host.evaluate(() => window.__mp.session.isHost), 'the first page runs the room');
      const honest = await r.host.evaluate(() => window.__mp.state);
      const move = { minesweeper: { type: 'reveal', i: 40 }, monsters: { type: 'end' }, hanabi: { type: 'clue', kind: 'rank', value: honest.hands?.[1 - honest.turn].find((c) => c.rank)?.rank } }[game];
      await r.host.evaluate(() => { window.taken = 0; window.__mp.session.on('state', (state, { initial }) => { if (initial) window.taken++; }); }); // it goes on from another copy
      await r.guest.evaluate(async ([EVIL, n]) => {
        const { createShelf } = await import(new URL('js/core/copy.js', document.baseURI)), { transport, session } = window.__mp, many = (v, k = 400) => Array(k).fill(v);
        session.flush();
        const good = createShelf(localStorage, session.room).read(); // the copy this page keeps by itself
        if (good.match.state.last.n !== n) throw new Error('the copy is not up to date');
        const small = [EVIL, null, -1, 7, 5e4, 1e9, 1e300, 0.5, '__proto__', 'over', true, [], {}, { length: 1e9 }], bad = [...small, many(EVIL), many(1e9)];
        const leaves = (v, x) => (Array.isArray(v) ? v.map((y) => leaves(y, x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, leaves(y, x)])) : x);
        let seed = 7, k = 0;
        const random = (max) => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 3266489917) >>> 0; return seed % max; };
        /** One to three places of the honest table are something else now. */
        const spoiled = () => {
          const s = structuredClone(good.match.state), said = [];
          for (let times = 1 + random(3); times; times--) for (let at = s, path = []; ;) {
            const keys = Object.keys(at), key = keys[random(keys.length)];
            path.push(key);
            if (at[key] && typeof at[key] === 'object' && Object.keys(at[key]).length && random(4)) { at = at[key]; continue; }
            at[key] = structuredClone(bad[random(bad.length)]);
            said.push(`${path.join('.')} = ${JSON.stringify(at[key])?.slice(0, 24)}`);
            break;
          }
          return [s, said.join(', ')];
        };
        /** As if we had been apart, and this side had played on with somebody. */
        const tell = (state, ver, more = {}, done = good.match.done) => { const at = good.at + ++k * 1e5; transport.send({ t: 'copy', copy: { ...good, clock: session.now(), ...more, at, shared: at, match: { ...good.match, state, ver, done } } }); };
        const wild = { people: many({ pid: EVIL, name: EVIL, color: EVIL, flag: EVIL, born: EVIL, here: EVIL }), lobby: { at: 1e300, game: EVIL, options: { [EVIL]: EVIL }, start: EVIL }, next: EVIL, count: -1, ended: many(EVIL), clock: 1e300, offset: 1e300 };
        window.forge = (i) => { const [state, said] = i < small.length ? [leaves(good.match.state, small[i]), `everything = ${JSON.stringify(small[i]).slice(0, 24)}`] : spoiled(); tell(state, 1000 + i, i % 5 ? {} : { ...wild, people: good.people }); return said; };
        window.nobody = () => tell(good.match.state, 5000, wild);
        // `done` says that it knows everything we have done until now. Whatever it did not know would be done once more.
        window.goodAgain = () => { session.flush(); tell(good.match.state, 9000, {}, createShelf(localStorage, session.room).read().match.done); };
      }, [EVIL, honest.last.n]);
      for (let i = 0; i < 40; i++) {
        const what = `${game}, ${await r.guest.evaluate((i) => window.forge(i), i)}`;
        await r.host.waitForTimeout(90);
        for (const p of both) await within(what, p.evaluate((move) => { try { window.__mp.api.dispatch(move); } catch { /* it does not even leave the page */ } }, move));
        for (const p of both) assert.deepEqual(await within(what, damage(p)), none, what);
      }
      const taken = await r.host.evaluate(() => window.taken);
      assert.ok(taken > 10, `the host has played on only ${taken} of them`);
      await r.guest.evaluate(() => window.nobody());
      await r.host.waitForTimeout(400);
      for (const p of both) assert.deepEqual([await within('people', damage(p)), await p.evaluate(() => Boolean(window.__mp.session.match))], [none, true], 'a copy without people does not end the match');
      // An honest one is taken as it is, and the game goes on.
      await r.guest.evaluate(() => window.goodAgain());
      for (const p of both) await within(game, p.waitForFunction((n) => window.__mp.state?.last?.n === n && window.__mp.session.seat !== null, honest.last.n));
      assert.deepEqual(await r.host.evaluate(() => window.__mp.state), honest);
      await both[honest.turn ?? 0].evaluate((move) => window.__mp.api.dispatch(move), move);
      for (const p of both) await p.waitForFunction((n) => window.__mp.state.last.n > n, honest.last.n);
      await r.close();
    }
  },
  async 'a partner whose stickers are not pictures, and whose words are markup'() {
    const r = await room('minesweeper'), { host, guest } = r, said = [], b64 = (v) => Buffer.from(v).toString('base64');
    host.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    await host.evaluate(() => { // what floats up is gone after a moment, so the page writes it down
      window.pictures = []; window.floated = [];
      new MutationObserver((all) => {
        for (const m of all) for (const n of m.addedNodes) {
          for (const img of n.querySelectorAll?.('img, svg image, iframe, object, embed') ?? []) window.pictures.push(img.outerHTML.slice(0, 60));
          if (n.classList?.contains('float')) window.floated.push(n.querySelector('img')?.src ?? n.firstChild.textContent);
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const png = readFileSync(new URL('../fixtures/still.png', import.meta.url)), script = '<script>window.pwned=1</script>';
    const claims = {
      'svg-svg-svg': b64(`<svg xmlns="http://www.w3.org/2000/svg" onload="window.pwned=1">${script}</svg>`), 'html-html': b64(`<!doctype html>${script}`), 'gif-in-name': b64(`GIF89a/*${script}*/=1`), 'png-in-name': b64([...png.subarray(0, 8), ...Buffer.from(script)]),
      'breaks-out': EVIL.padEnd(400, 'A'), 'an-address': 'https://example.com/x.png'.padEnd(400, '/'), 'too-wide': b64(gif({ width: 5000, height: 2, frames: 1 })), 'half-of-it': b64(png.subarray(0, 300)),
    };
    await guest.evaluate(({ claims, EVIL }) => {
      const { session, transport } = window.__mp;
      window.asked = [];
      window.claim = (id, data) => { claims[id] = data; session.tell('sticker', { id, size: data.length }); };
      session.on('tell', (k, p) => { if (k !== 'ask' || !claims[p.id]) return; window.asked.push(p.id); session.tell('piece', { id: p.id, i: p.i, s: claims[p.id].slice(p.i * 12000, (p.i + 1) * 12000) }); });
      transport.send({ t: 'profile', profile: { name: EVIL, color: EVIL, flag: EVIL } });
      window.next = () => { const [id] = Object.keys(claims).filter((id) => !window.asked.includes(id)); if (id) window.claim(id, claims[id]); return !!id; };
      for (const v of [EVIL, '😛' + EVIL, '<b>😛</b>', 'javascript:1', null, 5, {}, ['😛']]) session.tell('react', v);
      session.tell('chat', { id: 'markup', text: EVIL }); session.tell('chat', { id: EVIL, text: 'wrong name' }); session.tell('chat', { id: 'as-you', text: 'x', seat: 0, sent: true, name: EVIL });
    }, { claims, EVIL });
    for (let n = 1; await guest.evaluate(() => window.next()); n++) await guest.waitForFunction((n) => new Set(window.asked).size === n, n, { timeout: 15000 });
    assert.equal(await guest.evaluate(() => new Set(window.asked).size), Object.keys(claims).length, 'the test really sent them all');
    await host.waitForTimeout(800);
    assert.deepEqual([await damage(host), await host.evaluate(() => [window.pictures, window.floated])], [none, [[], []]]);
    await host.click('[data-testid="chat"]');
    assert.deepEqual(await host.$$eval('[data-testid="chat-message"]', (all) => all.map((n) => [n.dataset.place, n.querySelector('p').textContent])), [['1', EVIL], ['1', 'x']], 'words are words, and nobody writes in my name');
    assert.deepEqual(await damage(host), none);

    // A real picture with something behind its end arrives as the picture alone.
    await guest.evaluate((data) => { window.claim('two-in-one', data); window.__mp.session.tell('react', '😛'); }, b64([...png, ...Buffer.from(script)]));
    await host.waitForFunction(() => window.floated.length === 2, null, { timeout: 15000 });
    const [emoji, src] = await host.evaluate(() => window.floated);
    assert.equal(emoji, '😛');
    assert.match(src, /^data:image\/png;base64,/);
    assert.ok(!Buffer.from(src.split(',')[1], 'base64').includes('script'));
    assert.deepEqual([(await damage(host)).ran, r.errors.host, said], [0, [], []]);
    await r.close();
  },
  async 'a partner who sends far too much of everything at once'() {
    const r = await room('minesweeper'), { host, guest } = r;
    const lists = () => host.evaluate(() => ({ rows: document.querySelectorAll('[data-testid="chat-message"]').length, kept: Object.values({ ...sessionStorage }).join('').length, here: Object.values({ ...localStorage }).join('').length }));
    const { here } = await lists();
    await host.click('[data-testid="chat"]');
    await host.evaluate(() => { let last = performance.now(); window.gap = 0; window.most = 0; setInterval(() => { const now = performance.now(); window.gap = Math.max(window.gap, now - last); last = now; window.most = Math.max(window.most, document.querySelectorAll('.floats > *').length); }, 10); });
    await guest.evaluate(async () => {
      const { session, transport } = window.__mp, long = 'x'.repeat(40000);
      for (let round = 0; round < 10; round++) {
        for (let i = 0; i < 1500; i++) {
          session.tell('chat', { id: `flood-${round}-${i}`, text: `${i} ${long.slice(0, 480)}` });
          session.tell('react', '😛');
          session.tell('sticker', { id: `flood-${round}-${i}`, size: 600000 });
          session.tell('ask', { id: 'anything', i });
          session.tell('piece', { id: 'flood-0-0', i: 0, s: 'AAAA' });
          session.tell('got', ['nothing']);
        }
        for (const p of [long, Array(5000).fill(long.slice(0, 50)), { id: long, text: long, i: long, s: long, size: long }]) for (const k of ['react', 'sticker', 'ask', 'piece', 'chat', 'got', long, '__proto__']) transport.send({ t: 'tell', k, p });
        await new Promise((ok) => setTimeout(ok, 20));
      }
      session.tell('chat', { id: 'the-last', text: 'The end' });
    });
    await host.waitForFunction(() => [...document.querySelectorAll('[data-testid="chat-message"]')].at(-1)?.textContent.endsWith('The end'), null, { timeout: 60000 });
    const after = await lists(), { gap, most } = await host.evaluate(() => ({ gap: window.gap, most: window.most }));
    assert.ok(gap < 5000, `the page still answers (${Math.round(gap)} ms)`); // about 800 on a computer with little else to do
    assert.ok(after.rows === 200 && most > 0 && most <= 13 && after.kept < 200_000 && after.here < here + 5000, JSON.stringify({ ...after, most }));
    await host.click('[data-testid="chat-close"]');
    await host.locator('[data-cell]').first().click(); // and the game goes on
    await guest.waitForFunction(() => window.__mp.state.phase !== 'ready');
    assert.deepEqual([await damage(host), r.errors.host], [none, []]);
    console.log(`      longest pause ${Math.round(gap)} ms, ${after.kept} characters kept`);
    await r.close();
  },
  async 'a host that sends every kind of wrong table (Lantern Rush)'() {
    const r = await room('lanterns'), said = [];
    r.guest.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    for (const p of [r.host, r.guest]) await p.waitForFunction(() => window.__mp.state.phase === 'play' && document.querySelectorAll('.g-lanterns [data-look="face"]').length >= 12, null, { timeout: 15000 });
    await r.host.evaluate((EVIL) => {
      const { transport, state: good, session } = window.__mp, many = (v, n = 500) => Array(n).fill(v), now = Date.now();
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const take = { type: 'take', seat: 0, places: [0, 1, 2], cards: [1, 2, 3], at: now, lead: null, more: 0 };
      const kinds = [(s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s, n) => ({ ...s, table: many(5, 9000), up: many(EVIL, 9000), last: { ...take, n } }), (s, n) => ({ ...s, table: many(EVIL), last: { ...take, n, cards: many(EVIL), places: many(EVIL) } }),
        (s, n) => ({ ...s, table: Array.from({ length: 81 }, (_, c) => c), up: many(1e300, 81), last: { ...take, n, places: [1e9, -1, .5] } }), (s, n) => ({ ...s, last: { ...take, n, seat: EVIL, lead: EVIL, more: 1e9, at: EVIL } }), (s, n) => ({ ...s, last: { ...take, n, lead: 1e300, more: EVIL, places: [20, 19, 18] } }),
        (s, n) => ({ ...s, score: [1e9, EVIL], won: [many(3), EVIL], deck: EVIL, last: { ...take, n, seat: 1 } }), (s, n) => ({ ...s, score: [-5, 27.5], won: [[EVIL, 1, 2], [1, 1, 1]], rest: [1e300, 1e300], last: { n, type: 'miss', seat: 1 } }), (s, n) => ({ ...s, rest: many(EVIL), asked: EVIL, open: { cards: EVIL, until: EVIL }, last: { n, type: '__proto__', seat: EVIL } }),
        (s, n) => ({ ...s, open: EVIL, asked: 1e300, ready: EVIL, winner: EVIL, phase: EVIL, last: EVIL }), (s, n) => ({ ...s, table: { length: 1e9 }, up: { length: 1e9 }, last: { ...take, n } }), (s) => leaves(s), () => EVIL, () => [], () => ({}), () => null];
      const send = (t, v, state) => transport.send({ t, id: session.match.id, m: session.match.id, game: 'lanterns', options: {}, round: 1, startingSeat: 0, seats: [0, 1], v, n: 0, over: false, state, full: state });
      window.forge = (k, t) => { if (!kinds[k]) return false; send(t, (t === 'view' ? 1e6 : 2e6) + k, kinds[k](structuredClone(good), 1000 + k)); return true; };
      window.goodAgain = () => send('match', 3e6, good);
      window.theEnd = () => send('view', 4e6, { ...good, phase: 'over', winner: EVIL, score: [3, EVIL], last: { ...take, n: 5000 } });
    }, EVIL);
    for (const way of ['view', 'match']) for (let k = 0; await r.host.evaluate(([k, way]) => window.forge(k, way), [k, way]); k++) { await r.guest.waitForTimeout(200); assert.deepEqual(await damage(r.guest), none, `${way} ${k}`); }
    await r.host.evaluate(() => window.goodAgain());
    await r.guest.waitForFunction(() => document.querySelectorAll('.g-lanterns [data-look="face"]').length === 12 && document.querySelector('[data-testid="score-0"]').textContent === '0', null, { timeout: 8000 });
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-lanterns *').length) < 3000, 'no list was endless');
    await r.host.evaluate(() => window.theEnd());
    await r.guest.locator('[data-testid="result"]').waitFor({ timeout: 8000 });
    assert.deepEqual(await damage(r.guest), none);
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  },
  async 'a guest that sends junk, and claims that cannot be (Lantern Rush)'() {
    await junk('lanterns');
    const r = await room('lanterns'), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state));
    for (const p of [r.host, r.guest]) await p.waitForFunction(() => window.__mp.state.phase === 'play' && document.querySelectorAll('.g-lanterns [data-look="face"]').length >= 12, null, { timeout: 15000 });
    const before = await state();
    await r.guest.evaluate((EVIL) => {
      const { api, state: { table } } = window.__mp, now = api.now(), [a, b, c] = table, gone = Array.from({ length: 81 }, (_, k) => k).filter((k) => !table.includes(k));
      const claims = [[a, b], [a, b, c, table[3]], [a, a, a], [a, a, b], [a, b, gone[0]], gone.slice(0, 3), [a, b, EVIL], [a, b, null], [a, b, String(c)], [a, b, c + .5], [-1, b, c], EVIL, null, { length: 3, 0: a, 1: b, 2: c }].map((cards) => ({ type: 'claim', cards, at: now }));
      for (const x of [...claims, { type: 'claim', cards: [a, b, c], at: EVIL }, { type: 'claim', cards: [a, b, c] }, { type: 'claim', cards: [a, b, c], at: null }, { type: 'claim', at: now }, { type: 'settle' }, { type: 'ready' }, { type: 'seen', id: EVIL }, { type: 'seen', id: 1e9 }, { type: 'seen' }, { type: '__proto__' }, { type: EVIL }, EVIL, null, 5]) api.dispatch(x);
    }, EVIL);
    await r.host.waitForTimeout(900);
    assert.equal(await state(), before, 'none of it counts');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'a host that sends every kind of wrong table (Seven or Bust)'() {
    const r = await room('seven'), said = [], resting = () => !!document.querySelector('.g-seven .sb-slot:not(.is-empty), .g-seven .sb-extra') && !document.querySelector('.g-seven .sb-fx > *, .g-seven .is-coming');
    r.guest.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
    for (const p of [r.host, r.guest]) await p.waitForFunction(resting, null, { timeout: 15000 });
    await r.host.evaluate((EVIL) => {
      const { transport, session, state: { seed: _a, shuffles: _b, pile: _c, used: _d, todo: _e, ...good } } = window.__mp, many = (v, n = 900) => Array(n).fill(v), now = Date.now(), step = { k: 'card', seat: 0, card: 5, as: 'new' };
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL), hand = { cards: many(EVIL), extras: many(18), kept: many(20), got: many(19), chance: EVIL, double: EVIL, out: EVIL };
      const kinds = [(s, n) => ({ ...leaves(s), last: { ...leaves(s.last), n } }), (s) => leaves(s), () => EVIL, () => [], () => ({}), () => null, (s, n) => ({ ...s, hands: many(hand), last: { ...s.last, n } }), (s, n) => ({ ...s, hands: { length: 1e9 }, left: { length: 1e9 }, last: { ...s.last, n } }),
        (s, n) => ({ ...s, score: [1e9, EVIL], won: [EVIL, -7], goal: EVIL, round: 1e300, last: { ...s.last, n } }), (s, n) => ({ ...s, left: many(1e9), away: EVIL, turn: EVIL, last: { ...s.last, n } }), (s, n) => ({ ...s, turn: 1, ask: { seat: 1, card: 20, to: many(1) }, last: { ...s.last, n } }),
        (s, n) => ({ ...s, ask: { seat: 1, card: EVIL, to: [EVIL] }, last: { ...s.last, n } }), (s, n) => ({ ...s, last: { n, type: '__proto__', seat: EVIL, at: 1e300, steps: many(step, 9000) } }), (s, n) => ({ ...s, last: { n, type: EVIL, seat: 1, at: now, steps: [leaves(step), { k: EVIL }, { k: '__proto__' }, { ...step, seat: 9 }, { ...step, as: 'constructor' }, EVIL, null] } }),
        (s, n) => ({ ...s, phase: 'pause', turn: null, won: many(EVIL), last: { n, type: 'card', seat: 0, at: now, steps: [{ k: 'end', won: EVIL, seven: 7 }, { k: 'shuffle', left: EVIL }, { k: 'give', by: 5, seat: 1, card: 5 }, { k: 'round', round: EVIL, first: EVIL }, { k: 'back', seat: 0 }, { k: 'leave', seat: 1 }] } })];
      const send = (t, v, state) => transport.send({ t, id: session.match.id, m: session.match.id, game: 'seven', options: {}, round: 1, startingSeat: 0, seats: [0, 1], v, n: 0, over: false, state, full: state });
      window.forge = (k, t) => { if (!kinds[k]) return false; send(t, (t === 'view' ? 1e6 : 2e6) + k, kinds[k](structuredClone(good), 1000 + k)); return true; };
      window.goodAgain = () => send('match', 3e6, good);
      window.theEnd = () => send('view', 4e6, { ...good, phase: 'over', turn: null, ask: null, winner: 0, score: [204, EVIL], last: { n: 5000, type: 'card', seat: 0, at: now, steps: [{ k: 'win', seat: 0 }] } });
    }, EVIL);
    for (const way of ['view', 'match']) for (let k = 0; await r.host.evaluate(([k, way]) => window.forge(k, way), [k, way]); k++) {
      await r.guest.waitForTimeout(200);
      await r.guest.evaluate(() => document.querySelectorAll('.g-seven button').forEach((b) => b.click()));
      assert.deepEqual(await damage(r.guest), none, `${way} ${k}`);
    }
    await r.host.evaluate(() => window.goodAgain());
    await r.guest.waitForFunction(() => { const { left } = window.__mp.state; return Array.isArray(left) && document.querySelector('.g-seven [data-testid="left"]').textContent === String(left.reduce((a, b) => a + b, 0)); }, null, { timeout: 8000 });
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-seven *').length) < 3000, 'no list was endless');
    await r.host.evaluate(() => window.theEnd());
    await r.guest.locator('[data-testid="result"]').waitFor({ timeout: 8000 });
    assert.deepEqual(await damage(r.guest), none);
    assert.deepEqual([r.errors.guest, said], [[], []]);
    await r.close();
  },
  async 'a guest that sends junk, and moves that are not theirs (Seven or Bust)'() {
    await junk('seven');
    const r = await room('seven'), stateOf = () => r.host.evaluate(() => window.__mp.state);
    let s = await stateOf();
    for (let i = 0; i < 40 && !(s.phase === 'play' && !s.ask && s.turn === 0); i++) { // until it is the host's turn
      const seat = s.ask?.seat ?? s.turn ?? 0, { n } = s.last;
      await [r.host, r.guest][seat].evaluate((a) => window.__mp.api.dispatch(a), s.phase === 'pause' ? { type: 'next', n } : s.ask ? { type: 'give', to: s.ask.to[0], n } : { type: 'card', n });
      await r.host.waitForFunction((n) => window.__mp.state.last.n > n, n);
      s = await stateOf();
    }
    assert.equal(s.turn, 0);
    await r.guest.evaluate(([EVIL, n]) => {
      const { api } = window.__mp;
      for (const type of ['card', 'stay', 'give', 'next', 'deal', 'leave', 'away', '__proto__', EVIL, null, 5]) for (const to of [undefined, 0, 1, -1, 9, .5, EVIL, null, [0], {}]) for (const at of [n, n + 1, n - 1, String(n), EVIL, null, undefined]) api.dispatch({ type, to, n: at, seat: 0 });
      for (const a of [EVIL, null, 5, [], {}, { type: { toString: 1 }, n }]) api.dispatch(a);
    }, [EVIL, s.last.n]);
    await r.host.waitForTimeout(1500);
    assert.deepEqual(await stateOf(), s, 'none of it counts');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'a host that sends every kind of wrong state (Packmates)'() {
    const r = await room('packmates'), run = await packmatesRun();
    for (const p of [r.host, r.guest]) await p.waitForSelector('.g-packmates.pm');
    await r.guest.evaluate(() => { // whatever goes wrong is written down together with the state that did it
      window.wrong = {}; window.__mp.speed = 25;
      const real = console.error, note = (what) => { const [first, ...where] = String(what).split('\n'); window.wrong[`${first} ${where.slice(0, 2).map((x) => x.replace(/\(.*\/|at /g, '').trim()).join(' < ')}`] ??= window.__mp.state?.probe ?? 'a whole state'; };
      console.error = (...all) => { note(all.map((x) => x?.stack ?? x).join(' ')); real(...all); };
      window.addEventListener('error', (e) => note(e.error?.stack ?? e.message)); window.addEventListener('unhandledrejection', (e) => note(e.reason?.stack ?? e.reason));
    });
    await r.host.evaluate(({ EVIL, run }) => {
      const { transport, session, state: mine } = window.__mp, many = (v, n = 400) => Array(n).fill(v), names = Object.keys(run);
      const leaves = (v) => (Array.isArray(v) ? v.map(leaves) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leaves(x)])) : EVIL);
      const bad = [EVIL, null, -1, 1e300, 0.5, [], {}, many(EVIL), many({ u: EVIL, id: EVIL }), '__proto__', 'constructor', true, false, 'over', 'camp', 'spoils', 'cinderpaw', 'moonarch', 'mirror', 'coin', 's0', 3, 9];
      let seed = 7, k = 0;
      const random = (n) => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 3266489917) >>> 0; return seed % n; };
      /** One to three places of an honest state, somewhere in it, are something else now. What it tells has only just happened. */
      const spoiled = () => {
        const name = names[random(names.length)], s = structuredClone(run[name]), said = [name];
        for (let times = 1 + random(3); times; times--) {
          let at = s, path = [];
          for (;;) { const keys = Object.keys(at), key = keys[random(keys.length)]; path.push(key); if (at[key] && typeof at[key] === 'object' && Object.keys(at[key]).length && random(5)) { at = at[key]; continue; } at[key] = structuredClone(bad[random(bad.length)]); said.push(`${path.join('.')} = ${JSON.stringify(at[key])?.slice(0, 24)}`); break; }
        }
        if (Array.isArray(s.log)) for (const e of s.log) if (e && typeof e.id === 'string') e.id = `${e.id[0]}.${1000 + k * 20 + Number(e.id.slice(2)) % 20}`;
        return { ...s, probe: said.join(', ') };
      };
      const whole = [...names.map((n) => leaves(run[n])), ...names.map((n) => ({ phase: run[n].phase })), ...names.map((n) => ({ ...run[n], teams: [], route: EVIL, foes: null, log: many({ id: '1.5', type: 'buy', u: 's0', did: many({ to: EVIL }) }) })), {}, [], EVIL, 5];
      const send = (t, state) => transport.send({ t, id: session.match.id, m: session.match.id, game: 'packmates', options: { level: EVIL }, round: 1, startingSeat: 0, seats: [0, 1], v: 1e6 + k, n: 0, over: false, state, full: state });
      /** As something that has just happened, which is told, and as a snapshot, which is shown at once. */
      window.forge = async (times) => { for (let i = 0; i < times; i++, k++) { send(k % 5 ? 'view' : 'match', k < whole.length ? whole[k] : spoiled()); await new Promise((ok) => setTimeout(ok, 25)); } return k; };
      window.goodAgain = () => { k++; send('match', mine); };
    }, { EVIL, run });
    for (let i = 0; i < 12; i++) {
      await r.host.evaluate(() => window.forge(60));
      await r.guest.waitForTimeout(150);
      assert.deepEqual(await damage(r.guest), none);
    }
    assert.deepEqual(await r.guest.evaluate(() => window.wrong), {}, 'nothing has thrown');
    assert.ok(await r.guest.evaluate(() => document.querySelectorAll('.g-packmates *').length) < 9000, 'no list was endless');
    await r.host.evaluate(() => window.goodAgain());
    const { offer } = await r.host.evaluate(() => window.__mp.state), pick = `[data-testid="pick-${offer[1]}"]`;
    await r.guest.waitForSelector(pick);
    await r.guest.waitForTimeout(1500);
    await r.guest.click(pick); // and the game goes on
    await r.host.waitForFunction((id) => window.__mp.state.picks[1] === id, offer[1]);
    assert.deepEqual([await damage(r.guest), r.errors.guest], [none, []]);
    await r.close();
  },
  async 'a guest that sends junk, and moves that are not theirs (Packmates)'() {
    await junk('packmates');
    const run = await packmatesRun(), r = await room('packmates', run['camp:3']), state = () => r.host.evaluate(() => JSON.stringify(window.__mp.state));
    for (const p of [r.host, r.guest]) await p.waitForFunction(() => window.__mp?.state?.phase === 'camp');
    const before = await state();
    await r.guest.evaluate((EVIL) => {
      const { api, state: s } = window.__mp, [theirs, mine] = s.teams, odd = [EVIL, null, undefined, -1, 1e9, 0.5, NaN, {}, [], [EVIL], '__proto__', 'constructor', '0', true];
      const things = [...theirs.line, ...theirs.shop.pets, ...theirs.shop.foods, ...theirs.shop.eggs, ...theirs.shop.treats].filter(Boolean).map((x) => x.u), own = mine.line[0].u, foe = s.foes.boards[0][0].u;
      const all = [];
      for (const u of [...things, foe, ...odd]) all.push({ type: 'buy', u, seat: 1, at: 0 }, { type: 'buy', u, onto: own }, { type: 'move', u, seat: 1, at: 0 }, { type: 'sell', u }, { type: 'pin', u }, { type: 'feed', u, to: own }, { type: 'give', id: u });
      for (const x of odd) all.push({ type: 'move', u: own, seat: x, at: 0 }, { type: 'move', u: own, onto: x }, { type: 'move', u: own, seat: 1, at: x ?? 99 }, { type: 'roll', n: x }, { type: 'coin', morning: x }, { type: 'ready', on: true, morning: x }, { type: 'ready', on: true, morning: s.morning - 1 }, { type: 'pick', id: x }, { type: 'please', u: x ?? EVIL }, { type: x }, x);
      for (const { id } of theirs.relics) all.push({ type: 'give', id });
      all.push({ type: 'pick', id: 'coins' }, { type: 'pin', u: own }, { type: 'sell', u: foe }, { type: 'coin', morning: s.morning + 1 });
      for (const a of all) { try { api.dispatch(a); } catch { /* it does not even leave the page */ } }
      const t = window.__mp.transport, { match } = window.__mp.session; // and past its own page
      for (const [i, a] of all.entries()) try { t.send({ t: 'act', id: `odd${i}`, m: match.id, a, action: a, seat: 0, n: i, v: 1 }); } catch { /* cannot be sent */ }
      const holds = [null, ...odd, ...odd.map((x) => ({ type: x, seat: x, at: x, onto: x, to: x })), { type: 'move', seat: 1, at: 4 }, { type: 'coin', seat: EVIL }, { type: 'sell' }]; // what they seem to hold, see watch.js
      for (const u of [own, things[0], foe, 'coin', ...odd]) for (const a of holds) for (const d of [true, EVIL]) try { t.send({ t: 'side', y: 'pm.hand', p: { u, a, d } }); } catch { /* cannot be sent */ }
    }, EVIL);
    await r.host.waitForTimeout(1200);
    assert.equal(await state(), before, 'none of it counts');
    assert.deepEqual(await damage(r.host), none);
    assert.deepEqual(r.errors.host, []);
    await r.close();
  },
  async 'the page refuses inline code even if markup got in'() {
    const p = await browser.newPage();
    await p.goto(base);
    await p.evaluate((EVIL) => { document.body.insertAdjacentHTML('beforeend', EVIL.slice(2)); const s = document.createElement('script'); s.textContent = 'window.pwned = 1'; document.body.append(s); }, EVIL);
    await p.waitForTimeout(500);
    assert.deepEqual(await damage(p), { ran: 0, markup: 1 });
    await p.close();
  },
};

/** Four honest picks, and the battle is on the screen of both. */
async function pickMonsters({ host, guest }) {
  for (const p of [host, guest]) await p.evaluate(() => { window.__mp.speed = 8; }); // the playback, see pace.js
  for (let n = 0; n < 4; n++) {
    const { turn, offer } = await host.evaluate(() => window.__mp.state);
    await [host, guest][turn].evaluate((id) => window.__mp.api.dispatch({ type: 'pick', id }), offer[n]);
    for (const p of [host, guest]) await p.waitForFunction((n) => window.__mp.state.last.n === n, n + 1);
  }
  for (const p of [host, guest]) await p.waitForSelector('.g-monsters[data-phase="battle"][data-awake="true"]');
}

/** Honest states of a run of Packmates, one for every phase and day. Two bots play it among themselves. */
async function packmatesRun() {
  const { reduce, setup } = await import('../../js/games/packmates/logic.js'), { advise } = await import('../../dev/packmates-bots.mjs'), out = {};
  let s = setup({ seed: 'safety', startingSeat: 0, options: { level: 3 } });
  const keep = () => { out[`${s.phase}:${s.day}`] ??= s; };
  while (s.phase !== 'over') {
    const picking = s.offer.length > 0;
    keep();
    for (const [seat, a] of advise(s).acts) s = reduce(s, a, { seat, now: 0 });
    if (picking) continue;
    out[`done.${s.phase}:${s.day}`] = s;
    for (const seat of [0, 1]) s = reduce(s, { type: 'ready', on: true, morning: s.morning }, { seat, now: 0 });
  }
  keep();
  return out;
}

async function junk(game) {
  const r = await room(game);
  await r.guest.evaluate(([EVIL, game]) => {
    const t = window.__mp.transport;
    const values = [EVIL, null, -1, 1e308, [], {}, 'x'.repeat(50000), [[EVIL]], { type: EVIL, i: EVIL, kind: EVIL, value: EVIL, card: EVIL },
      { type: 'clue', kind: '__proto__', value: 'polluted' }, { type: 'reveal', i: 1e9 }, { type: 'flag', i: '1', on: EVIL }];
    const keys = ['p', 'a', 'action', 'profile', 'y', 'i', 'id', 'n', 'v', 'm', 'game', 'options', 'yes', 'match', 'state', 'players', 'seq', 'seats', 'bots', 'seat', 'z'];
    for (const type of ['side', 'ask', 'answer', 'cancel', 'profile', 'sync', 'act', 'want', 'hi', 'hello', 'version', 'host', 'iam', 'pull', 'copy', 'lead', 'ping', 'pong', 'whole', 'full', 'choose', 'room', 'fail', 'match', 'do', 'view', 'ack', EVIL, '__proto__'])
      for (const v of values) t.send(Object.fromEntries([['t', type], ...keys.map((k) => [k, v])]));
    for (const k of ['react', 'sticker', 'ask', 'piece', 'chat', 'got', EVIL, '__proto__', 'constructor', 5, null]) for (const v of values) for (const p of [v, [v], { id: v, i: v, s: v, size: v, text: v }, { id: 'abcdef', i: 0, s: v, size: 9, text: v }]) t.send({ t: 'tell', k, p });
    let w = 1e6;
    for (const k of ['pick', 'options', 'start', 'rematch', 'lobby', 'without', 'sit', EVIL, '__proto__']) for (const v of values) for (const g of [game, v]) t.send({ t: 'want', k, w: ++w, m: v, game: g, options: g === game ? { seats: v, bots: v, [EVIL]: v } : v, bots: v, seat: v, force: v, o: v });
    for (const y of ['ov', 'ov.cursor']) for (const v of values) for (const k of ['add', 'begin', 'start', 'cursor', 'ping', 'clear', 'undo', 'erase', 'keep', 'hello', EVIL])
      t.send({ t: 'side', y, p: { k, t: k, type: k, id: v, x: v, y: v, p: v, pts: v, color: EVIL, name: EVIL, kind: EVIL, strokes: [v] } });
    t.send({ t: 'profile', profile: { name: EVIL, color: EVIL, flag: EVIL } });
  }, [EVIL, game]);
  await r.host.waitForTimeout(1500);
  assert.deepEqual(await damage(r.host), none);
  assert.equal(await r.host.evaluate(() => ({}).polluted), undefined);
  assert.ok(await r.host.evaluate(() => !!document.querySelector('.game-root, [data-testid="start-game"]')), 'the page still works');
  assert.deepEqual(r.errors.host, []);
  await r.close();
}

for (const [name, run] of onlyNamed(Object.entries(checks), process.argv.slice(2))) {
  try { await run(); console.log(`PASS  ${name}`); } catch (err) { failed++; console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 14).join('\n      ')}`); }
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} of ${Object.keys(checks).length} FAILED` : '\nA hostile partner gets nowhere');
process.exit(failed ? 1 : 0);
