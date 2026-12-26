// The whole site the way two friends use it: home page, copied link, lobby, both games, over the real network.
//   node tests/e2e/flow.mjs [name-filter] [--jobs=3] [--net=relay|local] [--headed]     exits 1 if anything fails
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { setOffline, startLine } from './line.mjs';
import { onlyNamed } from './named.mjs';
import { botAction, slowAction } from './hanabi-bot.mjs';
import { botMove } from '../unit/metals-bot.mjs';
import { createCrew } from '../unit/landing-bot.mjs';
import { decide } from '../../dev/monsters-balance.mjs';
import { presses, think } from '../../dev/caravan-bots.mjs';
import { createRng } from '../../js/core/rng.js';
import { findTrio } from '../../js/games/lanterns/logic.js';
import { canStay, points } from '../../js/games/seven/logic.js';
import { canMatch } from '../../js/games/packmates/logic.js';
import { PLACES } from '../../js/games/packmates/fight.js';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const NET = arg('net');
const PREFIX = '/multiplayer_pages'; // GitHub Pages serves the site under the repository name
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const server = await startServer(Number(arg('port') ?? 0), PREFIX);
const base = `http://localhost:${server.address().port}${PREFIX}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });

// ---------------------------------------------------------------- people

/** One browser of one person. Collects everything that goes wrong in it. `cable`: they can be offline() for a while. */
function visitor(t, name, { cable = false } = {}) {
  let context = null, line = null;
  return {
    name,
    async tab(url = base) {
      if (!context) {
        if (cable) line = await startLine();
        context = await browser.newContext({ viewport: { width: 1280, height: 820 }, ...(line && { proxy: line.settings }) });
        t.contexts.add(context);
        // The real clipboard belongs to whoever runs this test, and all scenarios would share it.
        await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.__copied = text; } } }));
        await context.addInitScript(connectionLog);
      }
      const page = await context.newPage();
      page.on('pageerror', (e) => t.problems.push(`[${name}] ${e.stack ?? e.message}`));
      page.on('console', (m) => {
        if (['error', 'warning'].includes(m.type()) && !/WebSocket connection to 'wss:|ERR_INTERNET_DISCONNECTED/.test(m.text())) t.problems.push(`[${name}] ${m.type()}: ${m.text()} ${m.location().url ?? ''}`);
      });
      page.on('response', (r) => { if (r.status() >= 400) t.problems.push(`[${name}] ${r.status()} ${r.url()}`); });
      await page.goto(url);
      return player(page, name);
    },
    async offline(on) { assert.ok(line, `${name} has no cable that could be cut: visitor(t, name, { cable: true })`); await setOffline(context, line, on); },
    get context() { return context; },
  };
}

/** Runs in the page: a short history of the connection, printed when a scenario fails. */
function connectionLog() {
  const log = window.__net = [];
  let last = '';
  setInterval(() => {
    const info = window.__mp?.transport?.debug?.info?.();
    if (!info) return;
    const open = info.brokers?.filter((b) => b.endsWith(':open')).length;
    const line = `${info.status.phase}/${info.status.path} direct links ${info.directLinks}, brokers ${open}, unconfirmed ${info.links?.some((l) => l.pending) ? 'yes' : 'no'}`;
    if (line !== last) { last = line; log.push(`${Math.round(performance.now())} ${line}`); }
  }, 50);
}

function player(page, name) {
  const id = (testid) => page.locator(`[data-testid="${testid}"]`);
  const cell = (i) => page.locator(`[data-cell="${i}"]`);
  return {
    page, name, id, cell,
    click: (testid) => id(testid).first().click({ timeout: 8000 }),
    text: (testid) => id(testid).first().innerText({ timeout: 8000 }),
    see: (testid, timeout = 20000) => id(testid).first().waitFor({ state: 'visible', timeout }),
    gone: (testid, timeout = 20000) => id(testid).first().waitFor({ state: 'hidden', timeout }),
    until: (fn, value, timeout = 20000) => page.waitForFunction(fn, value, { timeout, polling: 50 }),
    state: () => page.evaluate(() => window.__mp?.state ?? null),
    open: (i) => cell(i).click({ timeout: 8000 }),
    flag: (i) => cell(i).click({ button: 'right', timeout: 8000 }),
    look: (i) => cell(i).evaluate((n) => `${n.dataset.state}${n.dataset.by ?? ''}`),
    /** The whole board as the player sees it. (Who opened a tile is not shown, so it does not count.) */
    board: () => page.$$eval('[data-cell]', (all) => all.map((n) => `${n.dataset.state}${n.dataset.state === 'open' ? n.dataset.n : n.dataset.by ?? ''}`).join(' ')),
    lobby: () => id('start-game').waitFor({ state: 'visible', timeout: 25000 }),
    async at(i) { const b = await cell(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; },
    net: () => page.evaluate(() => window.__mp?.transport?.status ?? null),
  };
}

const debugUrl = `${base}?debug=1${NET ? `&net=${NET}` : ''}`;
/** The link as copied, plus the parameters that let this test look inside. */
const withDebug = (link, extra = '') => link.replace('#', `?debug=1${NET ? `&net=${NET}` : ''}${extra}#`);

async function makeRoom(who, url = debugUrl) {
  const p = await who.tab(url);
  await p.click('create-room');
  await p.see('invite-link');
  await p.click('copy-link');
  const link = await p.page.evaluate(() => window.__copied);
  assert.equal(link, await p.id('invite-link').inputValue());
  assert.match(link, new RegExp(`^${base}#r=[a-z0-9]{12}$`));
  return [p, link];
}

async function twoPlayers(t, { exactLink = false, extra = '', cable = false } = {}) {
  const ann = visitor(t, 'host', { cable }), ben = visitor(t, 'guest', { cable });
  const [host, link] = await makeRoom(ann, debugUrl + extra);
  const guest = await ben.tab(exactLink ? link : withDebug(link, extra));
  await Promise.all([bothHere(host), bothHere(guest)]);
  return { ann, ben, host, guest, link, both: [host, guest] };
}
const bothHere = (p, timeout = 40000) => p.until(() => { const b = document.querySelector('[data-testid="start-game"]'); return b && !b.disabled; }, null, timeout);

/** Picks a game, whoever does it, and waits until it is on both screens. */
async function startGame(g, game, by, { size } = {}) {
  await by.click(`game-${game}`);
  if (size) await by.click(`opt-size-${size}`);
  for (const p of g.both) {
    await p.until((id) => document.querySelector(`[data-testid="game-${id}"]`)?.getAttribute('aria-pressed') === 'true', game);
    if (size) await p.until((s) => document.querySelector(`[data-testid="opt-size-${s}"]`)?.getAttribute('aria-pressed') === 'true', size);
  }
  await bothHere(by);
  await by.click('start-game');
  await Promise.all(g.both.map((p) => p.until((id) => document.querySelector(`.game-root[data-game="${id}"]`)?.childElementCount > 0, game)));
}

// ---------------------------------------------------------------- minesweeper

const HIDDEN = 0, MINE = -1;
const minesOf = (s) => s.field.flatMap((n, i) => (n === MINE ? [i] : []));
const hiddenMines = (s) => minesOf(s).filter((i) => s.cells[i] === HIDDEN);
const hiddenSafe = (s) => s.cells.flatMap((c, i) => (c === HIDDEN && s.field[i] !== MINE ? [i] : []));
const around = (s, i) => {
  const x = i % s.w, y = Math.floor(i / s.w), out = [];
  for (let ny = y - 1; ny <= y + 1; ny++) for (let nx = x - 1; nx <= x + 1; nx++) if ((nx !== x || ny !== y) && nx >= 0 && ny >= 0 && nx < s.w && ny < s.h) out.push(ny * s.w + nx);
  return out;
};

/** Waits until both screens show the same board, and returns the host's state. */
async function sameBoard({ host, guest }, timeout = 20000) {
  const end = Date.now() + timeout;
  for (;;) {
    const [a, b] = await Promise.all([host.board(), guest.board()]);
    if (a && a === b) return host.state();
    if (Date.now() > end) assert.fail(`the two boards never agreed\n${a}\n${b}`);
    await sleep(60);
  }
}

async function clearBoard(g, who) {
  for (;;) {
    const s = await sameBoard(g);
    const next = hiddenSafe(s)[0];
    if (s.phase !== 'playing' || next === undefined) return s;
    await who.open(next);
    await g.host.until((n) => window.__mp.state.last.n > n, s.last.n);
  }
}

async function startMines(g, by = g.host) {
  await startGame(g, 'minesweeper', by, { size: 'small' });
  await g.host.open(40);
  await g.guest.until(() => document.querySelector('[data-cell="40"]')?.dataset.state === 'open');
  return sameBoard(g);
}

// ---------------------------------------------------------------- Hanabi

/** Both players' views laid over each other. Waits until they agree on the last action. */
async function table(g, atLeast = 0, timeout = 20000) {
  const end = Date.now() + timeout;
  for (;;) {
    const [a, b] = await Promise.all(g.both.map((p) => p.state()));
    if (a?.hands && b?.hands && a.last.n === b.last.n && a.last.n >= atLeast) return { ...a, hands: [b.hands[0], a.hands[1]], deck: [], left: a.deck };
    if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
    await sleep(25);
  }
}
async function act(g, state, action) {
  const me = g.both[state.turn];
  if (action.type === 'pass') return me.click('pass');
  if (action.type === 'clue') return me.click(`clue-${action.kind}-${action.value}`);
  return me.click(`${action.type}-${action.card}`);
}
async function playHanabi(g, { until = Infinity, choose = botAction } = {}) {
  let s = await table(g), afterDeck = 0;
  while (!s.over && s.last.n < until) {
    if (!s.left) afterDeck++;
    await act(g, s, choose(s));
    s = await table(g, s.last.n + 1);
  }
  return { ...s, afterDeck };
}

// ---------------------------------------------------------------- scenarios

const scenarios = {
  async 'main path: exact link, minesweeper, play again, change game'(t) {
    const g = await twoPlayers(t, { exactLink: true });
    const { host, guest } = g;
    await startGame(g, 'minesweeper', guest, { size: 'small' });

    // Both make the first click at the same moment. Nobody may die.
    await Promise.all([host.open(10), guest.open(70)]);
    await sleep(600);
    let s = await sameBoard(g);
    assert.equal(s.phase, 'playing');
    assert.deepEqual(s.alive, [true, true], 'the first click is safe for both');

    const [m0, m1] = hiddenMines(s);
    await Promise.all([host.flag(m0), guest.flag(m1)]);
    for (const p of g.both) await p.until(([a, b]) => ['flag', 'flag'].every((f, k) => document.querySelector(`[data-cell="${[a, b][k]}"]`).dataset.state === f), [m0, m1]);
    s = await sameBoard(g);
    assert.deepEqual([await guest.look(m0), await guest.look(m1)], ['flag0', 'flag1'], 'each flag has its owner');

    // The guest chords by clicking a satisfied number.
    const i = s.cells.findIndex((c, k) => c >= 3 && c < 5 && s.field[k] > 0 && around(s, k).some((j) => s.cells[j] === HIDDEN && s.field[j] !== MINE));
    if (i >= 0) {
      for (const j of around(s, i)) if (s.field[j] === MINE && s.cells[j] === HIDDEN) await guest.flag(j);
      await sleep(400);
      s = await sameBoard(g);
      await guest.open(i);
      await host.until((n) => window.__mp.state.last.n > n && window.__mp.state.last.type === 'chord', s.last.n);
      s = await sameBoard(g);
      assert.deepEqual(s.alive, [true, true]);
    }

    // The guest dies, draws as a ghost, and the host finishes alone.
    if (s.phase === 'playing') {
      let boom = hiddenMines(s)[0];
      if (boom === undefined) { boom = minesOf(s)[0]; await guest.flag(boom); await sleep(300); }
      await guest.open(boom);
      await host.until(() => window.__mp.state.alive[1] === false);
      assert.match(await guest.text('ms-status'), /ghost/i);
      const [x, y] = await guest.at(40);
      await guest.page.mouse.move(x, y); await guest.page.mouse.down(); await guest.page.mouse.move(x + 90, y + 50, { steps: 8 }); await guest.page.mouse.up();
      await host.page.waitForSelector('.mpo-ink path', { state: 'attached', timeout: 8000 });
      s = await clearBoard(g, host);
    }
    assert.equal(s.phase, 'won');
    for (const p of g.both) await p.see('result');
    await guest.click('play-again');

    // Both die.
    await host.until(() => window.__mp.state?.phase === 'ready');
    await guest.until(() => document.querySelectorAll('[data-cell][data-state=hidden]').length === 81);
    await guest.open(40);
    await host.until(() => window.__mp.state.phase === 'playing');
    await sleep(600); // for 500 ms after the partner opened the board a click cannot kill (both may have clicked first)
    s = await sameBoard(g);
    const [a, b] = hiddenMines(s);
    await Promise.all([host.open(a), guest.open(b)]);
    await host.until(() => window.__mp.state.phase === 'lost');
    for (const p of g.both) await p.see('result');
    await host.click('play-again');
    await host.until(() => window.__mp.state?.phase === 'ready');
    await guest.until(() => document.querySelectorAll('[data-cell][data-state=hidden]').length === 81);
    await guest.open(3);
    await host.until(() => window.__mp.state.phase === 'playing');

    // Change game in the middle: one confirms, both land in the lobby.
    await guest.click('to-lobby');
    await guest.click('confirm-lobby');
    await Promise.all(g.both.map((p) => p.lobby()));
    await startGame(g, 'hanabi', host);
    for (const p of g.both) await p.page.waitForSelector('.g-hanabi .hb-card');
  },

  async 'main path: a full Hanabi game past the empty deck, and a fresh second one'(t) {
    const g = await twoPlayers(t);
    await startGame(g, 'hanabi', g.guest);
    let s = await table(g);
    const first = s.turn, firstHands = JSON.stringify(s.hands);
    s = await playHanabi(g, { choose: slowAction });
    assert.ok(s.over, 'the game ends');
    assert.equal(s.score, s.over.score);
    t.note(`${s.over.reason} with ${s.score} of ${s.max} after ${s.last.n} actions, ${s.afterDeck} of them with an empty deck`);
    for (const p of g.both) await p.see('result');
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && !window.__mp.state.over)));
    s = await table(g);
    assert.deepEqual([s.score, s.clues, s.strikes, s.discard.length, s.left], [0, 8, 0, 0, 40]);
    assert.equal(s.turn, 1 - first, 'the other player starts');
    assert.notEqual(JSON.stringify(s.hands), firstHands, 'a new deal');
    s = await playHanabi(g, { until: 6 });
    assert.equal(s.last.n, 6);
  },

  async 'four friends from the lobby to the result: Hanabi, and one of them closes the page for a while'(t) {
    const friends = ['host', 'guest', 'third', 'fourth'].map((name) => visitor(t, name)), [host, link] = await makeRoom(friends[0]), all = [host];
    for (const friend of friends.slice(1)) all.push(await friend.tab(withDebug(link)));
    for (const p of all) await p.until(() => window.__mp?.session?.people.filter((x) => x?.connected).length === 4, null, 60000);
    const calm = (p) => p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    for (const p of all) await calm(p);
    await all[2].click('game-hanabi'); // anybody may choose, and anybody may start
    for (const p of all) await p.until(() => document.querySelector('[data-testid="game-hanabi"]')?.getAttribute('aria-pressed') === 'true');
    await bothHere(all[1]);
    await all[1].click('start-game');
    const seated = async () => { const at = []; for (const p of all.filter(Boolean)) { await p.until(() => window.__mp?.api && document.querySelector('.g-hanabi .hb-card'), null, 40000); at[await p.page.evaluate(() => window.__mp.api.seat)] = p; } return at; };
    let seats = await seated();
    assert.equal(seats.filter(Boolean).length, 4, 'everybody has a seat of their own');
    /** All four hands open. Whoever sees a hand sees the same one, and nobody has their own cards in their page. */
    const open = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const seen = (await Promise.all(all.filter(Boolean).map((p) => p.state().catch(() => null)))).map((s) => (s?.hands ? s : null));
        if (seen.every((s) => s && s.last.n >= atLeast && s.last.n === seen[0].last.n)) {
          const hands = [0, 1, 2, 3].map((seat) => { const from = seen.filter((s) => s.seat !== seat); assert.equal(new Set(from.map((s) => JSON.stringify(s.hands[seat]))).size, 1, `the hand of ${seat}`); return from[0].hands[seat]; });
          if (!seen[0].over) for (const s of seen) assert.ok(s.hands[s.seat].every((c) => !('suit' in c) && !('rank' in c)), 'my own cards are not in my page');
          return { ...seen[0], hands, deck: Array(seen[0].deck).fill({}) };
        }
        if (Date.now() > end) assert.fail(`they never agreed on event ${atLeast}: ${seen.map((s) => s?.last?.n)}`);
      }
    };
    let s = await open(), moves = 0, gone = null;
    assert.deepEqual([s.hands.map((h) => h.length), s.deck.length, s.clues], [[4, 4, 4, 4], 34, 8]);
    while (!s.over) {
      const me = seats[s.turn], to = (s.turn + 1) % 4, hint = s.clues > 3 && moves % 2 === 0, action = hint ? { type: 'clue', kind: 'colour', value: s.hands[to][0].suit, to } : botAction(s);
      await me.until(() => document.querySelector('.g-hanabi')?.dataset.turn === 'me');
      await sleep(330); // a click right after the move before it does not count
      await me.click(`card-${action.type === 'clue' ? s.hands[action.to].find((c) => (action.kind === 'colour' ? c.suit : c.rank) === action.value).id : action.card}`);
      await me.click(action.type === 'clue' ? `tell-${action.kind}` : action.type);
      s = await open(s.last.n + 1);
      assert.deepEqual([s.last.type, s.last.to, s.last.card?.id], [action.type, action.to, action.card]);
      moves++;
      if (moves === 7) { // the page of whoever is next is closed: the others wait, and then they go on
        const before = s, { page } = seats[s.turn];
        gone = all.indexOf(seats[s.turn]); all[gone] = null;
        await page.close();
        const [friend] = all.filter(Boolean);
        await friend.see('partner-away');
        await friend.see('go-on', 60000);
        await friend.click('go-on');
        s = await open(s.last.n + 1);
        assert.deepEqual([s.away[before.turn], s.turn === before.turn, s.hands, s.clues, s.strikes, s.deck.length], [true, false, before.hands, before.clues, before.strikes, before.deck.length], 'nothing is lost');
      }
      if (moves === 14) { // and they are back with the same link
        const before = s;
        all[gone] = await friends[gone].tab(withDebug(link));
        await calm(all[gone]);
        seats = await seated();
        s = await open(s.last.n + 1, 60000);
        assert.deepEqual([s.away, s.hands, s.turn], [[false, false, false, false], before.hands, before.turn]);
      }
    }
    t.note(`${s.over.reason} with ${s.score} of ${s.max} after ${moves} moves, over ${[...new Set(await Promise.all(all.map((p) => p.net().then((n) => n?.path))))].join(' and ')}`);
    assert.ok(moves > 14);
    for (const p of all) await p.see('result');
  },

  async 'main path: a whole Word Spies game with typed clues, and a second one'(t) {
    const g = await twoPlayers(t), clues = 'zigzag umbrella velvet kangaroo thunder jigsaw waffle yoghurt quartz mystery'.split(' ');
    await startGame(g, 'wordspies', g.guest);
    const views = async (atLeast = 0) => {
      for (const end = Date.now() + 20000; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.found && b?.found && a.last.n === b.last.n && a.last.n >= atLeast) return [a, b];
        if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    let v = await views();
    const first = v[0].words.join();
    while (!v[0].over) {
      const giver = v[0].giver ?? 1, seat = 1 - giver, me = g.both[giver], partner = g.both[seat], { n } = v[0].last;
      assert.deepEqual([v[0].keys, v[1].keys], [null, null], 'nobody has the other key');
      const word = clues.find((w) => !v[0].log.some((e) => e.word === w) && !v[0].words.some((x) => x.includes(w) || w.includes(x)));
      await me.id('clue-input').fill(`${word} 2`);
      await me.id('clue-input').press('Enter');
      v = await views(n + 1);
      assert.deepEqual(v[1].clue, { seat: giver, word, count: 2 });
      await partner.until((w) => document.querySelector('[data-testid="clue"]').textContent.includes(w), word);
      await sleep(340); // a click in the first moments of a turn does not count
      const spies = v[giver].key.flatMap((kind, i) => (kind === 'agent' && v[0].found[i] === null ? [i] : []));
      await partner.page.hover(`[data-testid="word-${spies[0]}"]`);
      await me.until((i) => document.querySelector('[data-testid="partner-pointer"]:not([hidden])')?.dataset.at === String(i), spies[0]);
      for (const i of spies.slice(0, 2)) { await partner.click(`word-${i}`); v = await views(v[0].last.n + 1); assert.deepEqual([v[0].last.i, v[0].last.kind], [i, 'agent']); }
      if (v[0].phase === 'guess') { await partner.click('stop'); v = await views(v[0].last.n + 1); }
    }
    assert.deepEqual([v[0].over.won, v[0].over.spies], [true, 15]);
    t.note(`won with ${v[0].left} turns left after ${v[0].last.n} actions`);
    for (const p of g.both) { await p.see('result'); assert.match(await p.text('result'), /All 15 spies found/); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && !window.__mp.state.over)));
    v = await views();
    assert.notEqual(v[0].words.join(), first, 'a new table');
    assert.deepEqual(v[0].words, v[1].words);
  },

  async 'main path: a round of Metal Market with real clicks, and a second one'(t) {
    const g = await twoPlayers(t);
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await g.guest.click('game-metals');
    await g.guest.click('opt-match-one');
    for (const p of g.both) await p.until(() => ['game-metals', 'opt-match-one'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await startGame(g, 'metals', g.guest);
    const views = async (atLeast = 0) => {
      for (const end = Date.now() + 20000; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.market && b?.market && a.last.n === b.last.n && a.last.n >= atLeast) return [a, b];
        if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    const seen = [new Set(), new Set()];
    let v = await views();
    const first = v[0].turn;
    while (!v[0].over) {
      const seat = v[0].turn, me = g.both[seat], { kind, action } = botMove(v[seat], seen[seat]), hand = [...v[seat].hand], pets = Array.from({ length: v[seat].jellies }, (_, i) => i);
      seen[seat].add(kind);
      await me.until(() => document.querySelector('.g-metals').dataset.turn === 'me');
      await sleep(330); // a click in the first moments of a turn does not count
      const raise = async (card) => { if (card === 'jelly') return me.click(`jelly-${pets.shift()}`); const i = hand.indexOf(card); hand[i] = null; return me.click(`hand-${i}`); };
      if (kind === 'take') await me.click(`market-${action.slot}`);
      else if (kind === 'gather') await me.click(`market-${v[seat].market.indexOf('jelly')}`);
      else if (kind === 'swap') { for (const c of action.give) await raise(c); for (const i of action.slots) await me.click(`market-${i}`); }
      else { if (kind === 'part') for (let k = 0; k < action.count; k++) await raise(action.metal); await me.click(`sell-${action.metal}`); }
      v = await views(v[0].last.n + 1);
      assert.deepEqual([v[0].last.type, v[0].last.seat], [action.type, seat]);
    }
    const { totals, winner } = v[0].tally;
    t.note(`${totals.join(' to ')} after ${v[0].last.n} moves`);
    for (const [seat, p] of g.both.entries()) {
      await p.see('result');
      assert.deepEqual([await p.text('total-me'), await p.text('total-partner')], [totals[seat], totals[1 - seat]].map(String));
      assert.equal(/^You win/.test(await p.text('result')), winner === seat);
    }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && !window.__mp.state.over)));
    v = await views();
    assert.deepEqual([v[0].credits, v[1].credits, v[0].turn], [0, 0, 1 - first], 'a new deal, and the other player starts');
  },

  async 'main path: a whole flight in Land the Plane with a reload in mid-round, and swapped seats'(t) {
    const g = await twoPlayers(t);
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await startGame(g, 'landing', g.guest);
    /** Both views laid over each other: together they show every die. */
    const cockpit = async (atLeast = 0) => {
      for (const end = Date.now() + 20000; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.traffic && b?.traffic && a.last.n === b.last.n && a.last.n >= atLeast) return { ...a, dice: [a.dice[0], b.dice[1]] };
        if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    const crew = createCrew(), awake = (p) => p.until(() => document.querySelector('.g-landing')?.dataset.awake === 'true'); // clicks in the first moments of a turn do not count
    let s = await cockpit(), reloads = 0;
    const { pilot } = s;
    while (!s.over) {
      const { seat, action } = crew(s), me = g.both[seat], { n } = s.last;
      await awake(g.both[s.phase === 'roll' ? seat : s.asked ?? s.turn]);
      if (action.type === 'reroll') { if (s.asked === null) await me.click('reroll'); for (const die of action.dice) await me.click(`die-${die}`); }
      if (action.type === 'place') {
        await me.click(`die-${action.die}`);
        const { value } = s.dice[seat].find((d) => d.id === action.die);
        for (let i = Math.abs(action.value - value); i > 0; i--) await me.click(action.value > value ? 'more' : 'less');
      }
      await me.click(action.type === 'place' ? `slot-${action.slot}` : action.type === 'reroll' ? 'again' : 'roll');
      s = await cockpit(n + 1);
      assert.deepEqual([s.last.type, s.last.seat, s.last.n], [action.type, seat, n + 1]);
      if (reloads < 2 && s.phase === 'place' && s.dice.flat().length === 5) {
        await g.both[reloads++].page.reload();
        const after = await cockpit(s.last.n);
        assert.deepEqual([after.dice, after.placed, after.turn], [s.dice, s.placed, s.turn], 'the same dice after a reload');
      }
    }
    t.note(`${s.over.reason} at ${(6 - s.round) * 1000} ft after ${s.last.n} actions`);
    for (const p of g.both) { await p.see('result'); assert.equal(/^Landed/.test(await p.text('result')), s.over.won); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && !window.__mp.state.over)));
    s = await cockpit();
    assert.deepEqual([s.pilot, s.turn, s.round], [1 - pilot, 1 - pilot, 0], 'the seats swap');
    for (const p of g.both) { await awake(p); await p.click('roll'); }
    s = await cockpit(2);
    assert.deepEqual(s.dice.map((d) => d.length), [4, 4]);
  },

  async 'main path: a whole Draw and Guess match with real mouse strokes and reloads in mid-drawing, and a second one'(t) {
    const g = await twoPlayers(t);
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await g.guest.click('game-drawguess');
    await g.guest.click('opt-drawings-6');
    for (const p of g.both) await p.until(() => ['game-drawguess', 'opt-drawings-6'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await startGame(g, 'drawguess', g.guest);
    const views = async (atLeast = 0) => {
      for (const end = Date.now() + 20000; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.wall && b?.wall && a.last.n === b.last.n && a.last.n >= atLeast) return [a, b];
        if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    /** How much ink is on the paper, as soon as both papers show the same and more than before. */
    const paper = async (before = 0) => {
      const look = () => { const c = document.querySelector('[data-testid="dg-ink"]'), copy = new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true }); copy.drawImage(c, 0, 0); const d = copy.getImageData(0, 0, c.width, c.height).data; let sum = 7, ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { ink++; sum = Math.imul(sum ^ (i + d[i]), 16777619); } return [ink, sum]; };
      for (const end = Date.now() + 20000; ; await sleep(50)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.page.evaluate(look)));
        if (a[0] > before && String(a) === String(b)) return a[0];
        if (Date.now() > end) assert.fail(`the papers never agreed: ${a} and ${b}, ${before} before`);
      }
    };
    /** One line through these points, in hundredths of the paper. */
    const draw = async (me, ...points) => {
      const b = await me.id('dg-paper').boundingBox(), { mouse } = me.page;
      for (const [i, [x, y]] of points.entries()) { await mouse.move(b.x + b.width * x / 100, b.y + b.height * y / 100, { steps: i ? 8 : 1 }); if (!i) await mouse.down(); }
      await mouse.up();
    };
    let v = await views();
    const { artist: first } = v[0];
    for (let i = 0; i < 6; i++) {
      const seat = v[0].artist, me = g.both[seat], partner = g.both[1 - seat];
      assert.deepEqual([v[seat].cards.length, v[1 - seat].cards], [3, null], 'only the artist sees the cards');
      await sleep(400); // a click on a card that has just appeared does not count
      await me.click(`dg-card-${i % 3}`);
      v = await views(v[0].last.n + 1);
      assert.equal(v[1 - seat].word, null);
      await draw(me, [20, 70], [45, 20], [70, 72]);
      let ink = await paper();
      if (i === 1 || i === 2) { // the guesser reloads, then the artist
        await (i === 1 ? partner : me).page.reload();
        await views(v[0].last.n);
        assert.equal(await paper(), ink, 'the drawing is still there after a reload');
        await me.until(() => document.querySelector('.g-drawguess .dg-paper').classList.contains('is-mine'));
        await sleep(1700); // the artist waits for the partner's copy, which may be the longer one
      }
      if (v[0].twist !== 'ink') { await draw(me, [25, 85], [75, 88]); ink = await paper(ink); }
      await partner.id('dg-input').fill(`is it ${v[seat].word}?`);
      await partner.id('dg-input').press('Enter');
      v = await views(v[0].last.n + 1);
      assert.deepEqual([v[0].last.type, v[0].wall.length, v[0].wall[i].lit], ['found', i + 1, true]);
    }
    for (const p of g.both) { await p.see('dg-save'); assert.match(await p.text('result'), /The exhibition\s*6 of 6 found/); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0)));
    v = await views();
    assert.deepEqual([v[0].wall.length, v[0].artist], [0, 1 - first], 'an empty wall, and the other player begins');
  },

  async 'four friends fill a wall in Draw and Guess: one closes the page, one comes back in another browser, the artist goes, and everybody has every drawing'(t) {
    const g = await fourPainters(t), { all, agree, paper, wall, draw, say, close, back, seated } = g;
    let s = await agree(), gone = null;
    for (let k = 0; k < 6; k++) {
      const me = g.seats[s.artist], before = s.artist, others = () => g.here().filter((p) => p !== me);
      s = await g.pick(me, k % 2);
      const { word } = await me.state();
      await draw(me, [15 + k * 4, 70], [40, 20 + k * 6], [70, 72]);
      await paper(6, `drawing ${k + 1}`);
      if (k === 1) gone = await close(g.seats[(s.artist + 2) % 4]);                       // they miss the rest of this one (whoever draws next must be there) …
      await draw(me, [25, 88], [80, 84]);
      await paper(11, `the rest of drawing ${k + 1}`);
      if (k === 2) { await back(gone, visitor(t, 'somebody in another browser')); s = await agree(s.last.n); await paper(11, 'the drawing on the easel, in another browser'); await wall('in another browser'); } // … and come back in the middle of the next one
      if (k === 3) {                                                                      // the artist goes, and that drawing is over
        gone = await close(me);
        const [friend] = g.here();
        await friend.see('go-on', 60000);
        await friend.click('go-on');
        s = await agree(s.last.n + 1);
        assert.deepEqual([s.phase, s.last.how, s.wall[3].lit, s.wall[3].text, s.away[before]], ['choose', 'away', false, word, true]);
        await back(gone);
        s = await agree(s.last.n + 1, 60000);
        assert.equal(s.away[before], false);
        await wall('the artist is back');
        continue;
      }
      if (k === 4) { await all[0].page.reload(); await seated(); s = await agree(s.last.n); await wall('the page that made the room is new'); }
      await say(others()[0], 'a talking sandwich');
      s = await agree(s.last.n + 1);
      await say(others()[1], `is it ${word}?`);
      s = await agree(s.last.n + 1);
      const finder = await others()[1].page.evaluate(() => window.__mp.api.seat);
      assert.deepEqual([s.last.type, s.wall.length, s.wall[k].finders], ['found', k + 1, [finder]]);
    }
    for (const p of all) { await p.see('dg-save'); assert.match(await p.text('result'), /The exhibition\s*5 of 6 found/); }
    await wall('the exhibition');
    await Promise.all([1, 2].map((i) => all[i].page.reload()));
    await seated();
    for (const p of all) await p.see('dg-save');
    await wall('the exhibition, after a reload');
    t.note(`over ${[...new Set(await Promise.all(all.map((p) => p.net().then((n) => n?.path))))].join(' and ')}`);
  },

  async 'four friends, and one after the other is offline for a whole drawing of Draw and Guess, the last time for the last one'(t) {
    const g = await fourPainters(t, { cable: true }), { all, friends, agree, paper, wall, draw, say } = g;
    /** The line of one page. The page stays open. */
    const line = async (p, on) => {
      if (!on) { g.offline = p; await friends[all.indexOf(p)].offline(true); }
      await p.page.evaluate((on) => { const { debug } = window.__mp.transport; debug.blockDirect(!on); if (!on) debug.dropSockets(); }, on);
      if (on) { await friends[all.indexOf(p)].offline(false); g.offline = null; }
    };
    let s = await agree();
    for (let k = 0; k < 6; k++) {
      const me = g.seats[s.artist], gone = k === 4 ? null : g.seats[(s.artist + (k === 5 ? 2 : 1)) % 4]; // each of the four once, so also the page that runs the room
      if (gone) { await line(gone, false); if (k % 2 === 0) await me.see('partner-away', 30000); }
      s = await g.pick(me, k % 2);
      const { word } = await me.state(), others = g.here().filter((p) => p !== me);
      await draw(me, [15 + k * 4, 70], [40, 20 + k * 6], [70, 72]);
      await draw(me, [25, 88], [80, 84]);
      await paper(11, `drawing ${k + 1}`);
      await say(others[0], 'a talking sandwich');
      s = await agree(s.last.n + 1);
      await say(others[1], `is it ${word}?`);
      s = await agree(s.last.n + 1);
      assert.deepEqual([s.last.type, s.wall.length], ['found', k + 1]);
      if (!gone) continue;
      assert.equal((await gone.state()).wall.length, k, 'they know nothing of it');
      const at = Date.now();
      await line(gone, true);
      s = await agree(s.last.n, 90000);
      await wall(`offline for drawing ${k + 1}`);
      t.note(`${friends[all.indexOf(gone)].name} has everything ${Date.now() - at} ms after the network returned`);
    }
    for (const p of all) { await p.see('dg-save'); assert.match(await p.text('result'), /The exhibition\s*6 of 6 found/); }
    await wall('the exhibition');
  },

  async 'main path: a whole Monster Match with real clicks and a reload on each side, and a second one'(t) {
    const g = await twoPlayers(t), fast = (p) => p.page.evaluate(() => { window.__mp.speed = 12; }); // the playback, see js/games/monsters/pace.js
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await g.guest.click('game-monsters');
    for (const p of g.both) assert.equal(await p.page.getAttribute('[data-testid="opt-arena-random"]', 'aria-pressed'), 'true');
    await g.guest.click('opt-health-short');
    await g.guest.click('opt-arena-castle');
    for (const p of g.both) await p.until(() => ['game-monsters', 'opt-health-short', 'opt-arena-castle'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await startGame(g, 'monsters', g.guest);
    const arena = async (atLeast = 0) => {
      for (const end = Date.now() + 20000; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.offer && a.last.n >= atLeast && JSON.stringify(a) === JSON.stringify(b)) return a;
        if (Date.now() > end) assert.fail(`the seats never agreed on action ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    const style = {}, bot = (s) => decide(s, (id) => (style[id] ??= Math.random() < 0.5 ? 'quick' : 'big'), Math.random);
    let s = await arena(), reloads = 0;
    const { offer, first } = s;
    assert.equal(s.arena, 'castle');
    for (const p of g.both) await fast(p);
    while (s.phase !== 'over') {
      const a = bot(s), me = g.both[s.turn];
      await me.until(() => document.querySelector('.g-monsters')?.dataset.awake === 'true'); // clicks in the first moments of a turn do not count
      if (a.type === 'swap') for (const i of [a.a, a.b]) await me.open(i);
      else await me.click({ pick: `pick-${a.id}`, fire: `move-${a.m}-${a.k}`, evolve: `evolve-${a.m}`, end: 'end-turn' }[a.type]);
      const next = await arena(s.last.n + 1);
      assert.deepEqual([next.last.type, next.last.seat, next.last.n], [a.type, s.turn, s.last.n + 1]);
      s = next;
      if (reloads < 2 && s.phase === 'battle' && s.turns === 4 + reloads * 3) {
        const p = g.both[reloads++];
        await p.page.reload();
        assert.deepEqual(await arena(s.last.n), s, 'the same battle after a reload');
        await p.until(() => document.querySelector('.g-monsters')?.dataset.phase === 'battle');
        await fast(p);
      }
    }
    t.note(`${s.turns} turns, ${s.last.n} actions, ${s.players[s.winner].hp} health left`);
    for (const [seat, p] of g.both.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.winner === seat); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0)));
    s = await arena();
    assert.deepEqual([s.phase, s.first], ['pick', 1 - first], 'the other player picks first');
    assert.notDeepEqual(s.offer, offer, 'from six new monsters');
    assert.equal(s.arena, 'castle', 'where they have chosen to fight');
  },

  async 'main path: a whole Lantern Rush with real clicks and a reload on each side, and a second one'(t) {
    const g = await twoPlayers(t);
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await startGame(g, 'lanterns', g.guest);
    const table = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state()));
        if (a?.table && b?.table && a.phase !== 'ready' && b.phase === a.phase && a.last.n >= atLeast && JSON.stringify([a.last, a.table]) === JSON.stringify([b.last, b.table])) return a;
        if (Date.now() > end) assert.fail(`the seats never agreed on event ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    const awake = (p) => p.until(() => { // a click right after a card was turned up does not count
      const { state, api } = window.__mp ?? {};
      return state?.table?.every((c, i) => c === null || (state.up[i] + 230 < api.now() && document.querySelector(`[data-testid="place-${i}"]`)?.dataset.look === 'face'));
    });
    let s = await table(), takes = 0;
    const first = s.table.join();
    while (s.phase !== 'over') {
      const seat = takes++ % 3 ? 0 : 1, me = g.both[seat];
      await awake(me);
      for (const card of findTrio(s.table.filter((c) => c !== null))) await me.click(`place-${s.table.indexOf(card)}`);
      s = await table(s.last.n + 1);
      assert.deepEqual([s.last.type, s.last.seat, s.last.n], ['take', seat, takes]);
      if (takes === 3 || takes === 6) {
        await g.both[takes / 3 - 1].page.reload();
        assert.deepEqual((await table(s.last.n, 40000)).table, s.table, 'the same table after a reload'); // a slow relay can take half a minute
      }
    }
    t.note(`${s.score.join(' to ')}, ${s.table.filter((c) => c !== null).length} cards left`);
    assert.equal(s.score[0] + s.score[1], takes);
    for (const [seat, p] of g.both.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.winner === seat); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && window.__mp.state.phase === 'play')));
    s = await table();
    assert.deepEqual(s.score, [0, 0]);
    assert.notEqual(s.table.join(), first, 'a new deal');
  },

  async 'main path: a whole Seven or Bust with real clicks and a reload on each side, and a second one'(t) {
    const g = await twoPlayers(t);
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await g.guest.click('game-seven');
    await g.guest.click('opt-goal-100');
    for (const p of g.both) await p.until(() => ['game-seven', 'opt-goal-100'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await startGame(g, 'seven', g.guest);
    const table = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state().catch(() => null))); // while a page loads, there is nothing to look at
        if (a?.hands && b?.hands && a.last.n >= atLeast && JSON.stringify([a.last, a.hands, a.score]) === JSON.stringify([b.last, b.hands, b.score])) return b; // what the guest sees: nothing about the order of the pile
        if (Date.now() > end) assert.fail(`the seats never agreed on event ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    let s = await table(), clicks = 0;
    const { first } = s;
    assert.deepEqual([s.goal, s.score], [100, [0, 0]]);
    while (s.phase !== 'over') {
      const seat = s.phase === 'pause' ? clicks % 2 : s.ask?.seat ?? s.turn, me = g.both[seat];
      const wish = s.phase === 'pause' ? 'next' : s.ask ? `give-${s.ask.to.find((x) => x !== seat) ?? seat}` : canStay(s, seat) && points(s.hands[seat]) >= 25 ? 'stay' : 'more';
      await me.until((id) => { const button = document.querySelector(`.g-seven [data-testid="${id}"]`); return button?.checkVisibility() && button.getAttribute('aria-disabled') === 'false'; }, wish); // from the moment in which the button says so, a click counts
      await me.click(wish);
      s = await table(s.last.n + 1);
      clicks++;
      if (clicks === 5 || clicks === 11) {
        await g.both[clicks === 5 ? 1 : 0].page.reload();
        const now = await table(s.last.n, 40000); // a slow relay can take half a minute
        assert.deepEqual([now.hands, now.score, now.left, now.turn], [s.hands, s.score, s.left, s.turn], 'the same table after a reload');
      }
    }
    t.note(`${s.score.join(' to ')} after ${s.round} rounds and ${clicks} clicks`);
    assert.ok(clicks > 11 && Math.max(...s.score) >= 100);
    for (const [seat, p] of g.both.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.winner === seat); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.round === 1 && window.__mp.state.phase !== 'over')));
    s = await table();
    assert.deepEqual([s.goal, s.score, s.first], [100, [0, 0], 1 - first], 'from the beginning, and the other player starts');
  },

  async 'four friends from the lobby to the result: a whole Seven or Bust, with a reload in the middle'(t) {
    const friends = ['host', 'guest', 'third', 'fourth'].map((name) => visitor(t, name)), [host, link] = await makeRoom(friends[0]), all = [host];
    for (const friend of friends.slice(1)) all.push(await friend.tab(withDebug(link)));
    for (const p of all) await p.until(() => window.__mp?.session?.people.filter((x) => x?.connected).length === 4, null, 60000);
    for (const p of all) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await all[2].click('game-seven'); // anybody may choose, and anybody may start
    await all[1].click('opt-goal-100');
    for (const p of all) await p.until(() => ['game-seven', 'opt-goal-100'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await bothHere(all[3]);
    await all[3].click('start-game');
    const seated = async () => { const at = []; for (const p of all) { await p.until(() => window.__mp?.api && document.querySelector('.game-root[data-game="seven"]')?.childElementCount > 0, null, 40000); at[await p.page.evaluate(() => window.__mp.api.seat)] = p; } return at; };
    let seats = await seated();
    assert.equal(seats.filter(Boolean).length, 4, 'everybody has a seat of their own');
    const table = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const states = await Promise.all(all.map((p) => p.state().catch(() => null))), seen = states.map((s) => s?.hands && JSON.stringify([s.last, s.hands, s.score, s.turn, s.ask, s.phase]));
        if (seen[0] && new Set(seen).size === 1 && states[0].last.n >= atLeast) return states[0];
        if (Date.now() > end) assert.fail(`the four never agreed on event ${atLeast}: ${states.map((s) => s?.last?.n)}`);
      }
    };
    let s = await table(), clicks = 0;
    assert.deepEqual([s.seats, s.goal, s.score], [4, 100, [0, 0, 0, 0]]);
    while (s.phase !== 'over') {
      const seat = s.phase === 'pause' ? clicks % 4 : s.ask?.seat ?? s.turn, me = seats[seat];
      const wish = s.phase === 'pause' ? 'next' : s.ask ? `give-${s.ask.to.find((x) => x !== seat) ?? seat}` : canStay(s, seat) && points(s.hands[seat]) >= 25 ? 'stay' : 'more';
      await me.until((id) => { const button = document.querySelector(`.g-seven [data-testid="${id}"]`); return button?.checkVisibility() && button.getAttribute('aria-disabled') === 'false'; }, wish); // see the match of two above
      await me.click(wish);
      s = await table(s.last.n + 1);
      clicks++;
      if (clicks === 9) {
        await all[2].page.reload();
        seats = await seated();
        const now = await table(s.last.n, 40000);
        assert.deepEqual([now.hands, now.score, now.left, now.turn, now.away], [s.hands, s.score, s.left, s.turn, [false, false, false, false]], 'the same table after a reload');
      }
    }
    t.note(`${s.score.join(', ')} after ${s.round} rounds and ${clicks} clicks, over ${[...new Set(await Promise.all(all.map((p) => p.net().then((n) => n?.path))))].join(' and ')}`);
    for (const [seat, p] of seats.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.winner === seat); }
  },

  async 'main path: a short Spice Caravan with real clicks and a reload on each side, and a second one'(t) {
    const g = await twoPlayers(t), rng = createRng('flow'), minds = ['steady', 'sprinter'];
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    await g.guest.click('game-caravan');
    await g.guest.click('opt-game-short');
    for (const p of g.both) await p.until(() => ['game-caravan', 'opt-game-short'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await startGame(g, 'caravan', g.guest);
    const shared = (s) => JSON.stringify([s.players, s.row, s.orders, s.coins, s.turn]);
    const table = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.state().catch(() => null))); // while a page loads, there is nothing to look at
        if (a?.row && b?.row && a.last.n >= atLeast && a.last.n === b.last.n && shared(a) === shared(b)) return b;
        if (Date.now() > end) assert.fail(`the seats never agreed on event ${atLeast}: ${a?.last?.n} and ${b?.last?.n}`);
      }
    };
    let s = await table(), moves = 0;
    const { turn: first } = s;
    assert.deepEqual([s.goal, s.players.length], [3, 2]);
    while (!s.over) {
      const seat = s.turn, me = g.both[seat];
      await me.until(() => document.querySelector('.g-caravan')?.dataset.turn === 'me');
      await sleep(330); // a click right after the move of the other was meant for the moment before it, and does not count
      for (const id of presses(s, seat, think(s, seat, minds[seat], rng))) { await me.click(id); await sleep(30); }
      s = await table(s.last.n + 1);
      moves++;
      if (moves === 5 || moves === 14) {
        await g.both[moves === 5 ? 1 : 0].page.reload();
        const now = await table(s.last.n, 40000); // a slow relay can take half a minute
        assert.equal(shared(now), shared(s), 'the same table after a reload');
      }
    }
    t.note(`${s.over.scores.map((x) => x.sum).join(' to ')} after ${moves} moves`);
    assert.ok(moves > 14 && s.players[s.finale].done.length === 3);
    for (const [seat, p] of g.both.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.over.winner === seat); }
    await g.host.click('play-again');
    await Promise.all(g.both.map((p) => p.until(() => window.__mp.state?.last?.n === 0 && !window.__mp.state.over)));
    s = await table();
    assert.deepEqual([s.goal, s.turn], [3, 1 - first], 'from the beginning, and the other player starts');
  },

  async 'three friends from the lobby to the result: a short Spice Caravan, and one of them closes the page for a while'(t) {
    const friends = ['host', 'guest', 'third'].map((name) => visitor(t, name)), [host, link] = await makeRoom(friends[0]), all = [host], rng = createRng('friends');
    for (const friend of friends.slice(1)) all.push(await friend.tab(withDebug(link)));
    const here = (n) => Promise.all(all.filter(Boolean).map((p) => p.until((n) => window.__mp?.session?.people.filter((x) => x?.connected).length === n, n, 60000)));
    await here(3);
    const calm = (p) => p.page.emulateMedia({ reducedMotion: 'reduce' }); // nothing flies, so nothing has to be waited for
    for (const p of all) await calm(p);
    await all[2].click('game-caravan'); // anybody may choose, and anybody may start
    await all[1].click('opt-game-short');
    for (const p of all) await p.until(() => ['game-caravan', 'opt-game-short'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
    await bothHere(all[2]);
    await all[2].click('start-game');
    const seated = async () => { const at = []; for (const p of all.filter(Boolean)) { await p.until(() => window.__mp?.api && document.querySelector('.game-root[data-game="caravan"]')?.childElementCount > 0, null, 40000); at[await p.page.evaluate(() => window.__mp.api.seat)] = p; } return at; };
    let seats = await seated();
    assert.equal(seats.filter(Boolean).length, 3, 'everybody has a seat of their own');
    const shared = (s) => JSON.stringify([s.players, s.row, s.orders, s.coins, s.turn, s.away]);
    const table = async (atLeast = 0, timeout = 20000) => {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const states = await Promise.all(all.filter(Boolean).map((p) => p.state().catch(() => null)));
        if (states.every((s) => s?.row && s.last.n >= atLeast && s.last.n === states[0].last.n && shared(s) === shared(states[0]))) return states[0];
        if (Date.now() > end) assert.fail(`they never agreed on event ${atLeast}: ${states.map((s) => s?.last?.n)}`);
      }
    };
    let s = await table(), moves = 0, gone = null;
    assert.deepEqual([s.goal, s.players.length, s.coins], [3, 3, [6, 6]]);
    while (!s.over) {
      const seat = s.turn, me = seats[seat];
      await me.until(() => document.querySelector('.g-caravan')?.dataset.turn === 'me');
      await sleep(330); // a click right after the move before it does not count
      for (const id of presses(s, seat, think(s, seat, ['steady', 'sprinter', 'coins'][seat], rng))) { await me.click(id); await sleep(30); }
      s = await table(s.last.n + 1);
      moves++;
      if (moves === 7) { // the page of whoever is next is closed: the others wait, and then they go on
        gone = all.indexOf(seats[s.turn]);
        const before = s, { page } = all[gone];
        all[gone] = null;
        await page.close();
        const [friend] = all.filter(Boolean);
        await friend.see('partner-away');
        await friend.see('go-on', 60000);
        await friend.click('go-on');
        s = await table(s.last.n + 1);
        assert.deepEqual([s.away[before.turn], s.turn === before.turn, s.players], [true, false, before.players]);
      }
      if (moves === 14) { // and they are back with the same link
        const before = s;
        all[gone] = await friends[gone].tab(withDebug(link));
        await calm(all[gone]);
        seats = await seated();
        s = await table(s.last.n + 1, 60000);
        assert.deepEqual([s.away, s.players, s.turn], [[false, false, false], before.players, before.turn]);
      }
    }
    t.note(`${s.over.scores.map((x) => x.sum).join(', ')} after ${moves} moves, over ${[...new Set(await Promise.all(all.map((p) => p.net().then((n) => n?.path))))].join(' and ')}`);
    assert.ok(moves > 14);
    for (const [seat, p] of seats.entries()) { await p.see('result'); assert.equal(/^You win/.test(await p.text('result')), s.over.winner === seat); }
  },

  async 'main path: Packmates up to the second land with real clicks and a reload on each side'(t) {
    const g = await twoPlayers(t), PM = '.g-packmates.pm';
    for (const p of g.both) await p.page.emulateMedia({ reducedMotion: 'reduce' });
    await startGame(g, 'packmates', g.guest);
    /** Both show the same state in one of these phases, and take clicks. */
    const calm = async (...phases) => {
      const look = ([root, all]) => { const n = document.querySelector(root); return n?.dataset.awake === 'true' && n.dataset.mode !== 'fight' && all.includes(n.dataset.phase) && JSON.stringify(window.__mp.state); };
      for (const end = Date.now() + 90000; ; await sleep(60)) {
        const [a, b] = await Promise.all(g.both.map((p) => p.page.evaluate(look, [PM, phases]).catch(() => false))); // while a page loads, there is nothing to look at
        if (a && a === b) return JSON.parse(a);
        if (Date.now() > end) assert.fail(`the seats never agreed on ${phases.join(' or ')}: ${await Promise.all(g.both.map((p) => p.page.evaluate((root) => JSON.stringify([document.querySelector(root)?.dataset, window.__mp?.state?.last]), PM)))}`);
      }
    };
    const thing = (p, u) => p.page.locator(`${PM} [data-u="${u}"]`).first();
    const middle = async (where, y = .5) => { const b = await where.boundingBox(); return [b.x + b.width / 2, b.y + b.height * y]; };
    /** For a moment after a big scene the page takes nothing. Whoever pressed too early presses again. */
    const press = async (p, clicks, happened, value) => {
      for (let tries = 4; ; tries--) {
        await clicks(p);
        if (await p.until(happened, value, tries > 1 ? 3000 : 20000).then(() => true, () => false)) return;
        assert.ok(tries > 1, `a click of ${p.name} does nothing: ${await p.page.evaluate((root) => JSON.stringify([document.querySelector(root)?.dataset, window.__mp?.state?.last]), PM)}`);
      }
    };
    const act = async (seat, clicks, ...phases) => {
      const [me, friend] = [g.both[seat], g.both[1 - seat]], { last: { n } } = await me.state(), more = (n) => window.__mp.state.last.n > n;
      await press(me, clicks, more, n);
      await friend.until(more, n);
      return phases.length ? calm(...phases) : null;
    };
    /** Matches what fits, and fills the free places. The first pet of the host goes to the friend. */
    const shopping = async (s, seat, gift) => {
      for (;;) {
        const { gold, line, shop } = s.teams[seat], goods = shop.pets.filter(Boolean), twin = goods.find((x) => line.some((p) => canMatch(p, x)));
        if (gold < 3 || !goods.length || (!twin && line.length >= PLACES)) return s;
        const item = gift ? goods[0] : twin ?? goods[0], to = !gift && twin && line.find((p) => canMatch(p, twin)), free = `spot-${gift ? 'theirs' : 'mine'}-${s.teams[gift ? 1 - seat : seat].line.length}`;
        s = await act(seat, async (p) => {
          if (!to) { await thing(p, item.u).click({ timeout: 8000 }); return p.page.mouse.click(...await middle(p.id(free), .9)); }
          await thing(p, item.u).hover({ timeout: 8000 });
          await p.page.mouse.down();
          await p.page.mouse.move(...await middle(thing(p, to.u)), { steps: 6 });
          await sleep(80);
          await p.page.mouse.up();
        }, 'camp');
        gift = false;
      }
    };
    const ready = async () => { for (const seat of [0, 1]) await act(seat, (p) => p.click('ready')); };
    const picks = async ([mine, yours], phase) => { await act(0, (p) => p.click(`pick-${mine}`)); return act(1, (p) => p.click(`pick-${yours}`), phase); };
    let s = await calm('starter'), fights = 0, reloads = 0;
    for (const phase of ['relic', 'camp']) {
      const wanted = s.offer.slice(0, 2);
      s = await picks(wanted, phase);
      if (phase === 'relic') assert.deepEqual(s.teams.map((x) => x.line[0].id), wanted, 'everybody has the pet they took');
    }
    while (s.phase !== 'over' && s.day < 4) {
      if (fights === s.day && reloads < 2 && s.day > reloads * 2) { await g.both[1 - reloads++].page.reload(); assert.deepEqual(await calm('camp'), s, 'the same camp after a reload'); }
      s = await shopping(s, 0, s.morning === 1);
      s = await shopping(s, 1);
      await ready();
      for (;;) { // a boss has two halves
        await Promise.all(g.both.map((p) => p.until((root) => document.querySelector(root)?.dataset.mode === 'fight', PM, 30000)));
        for (const p of g.both) await p.click('skip'); // it ends when both want that
        s = await calm('spoils', 'lost', 'half', 'over');
        if (s.phase !== 'half') break;
        await ready();
      }
      fights++;
      if (s.phase === 'spoils') s = await picks(s.offer, 'camp');
      else if (s.phase === 'camp') { for (const p of g.both) await press(p, () => p.click('next'), (root) => document.querySelector(root).dataset.phase === 'camp', PM); s = await calm('camp'); }
    }
    t.note(`${fights} fights, ${s.day} of them won, ${s.hearts} hearts left`);
    assert.ok(s.day > 0 && fights >= 4);
  },

  async 'reloading and reopening in the middle of both games'(t) {
    const g = await twoPlayers(t);
    const again = {
      async guestReload() { await g.guest.page.reload(); },
      async hostReload() { await g.host.page.reload(); },
      async hostReopen() { await g.host.page.close(); await sleep(2500); g.host = await g.ann.tab(withDebug(g.link)); g.both = [g.host, g.guest]; },
      async guestReopen() { await g.guest.page.close(); await sleep(1000); g.guest = await g.ben.tab(withDebug(g.link)); g.both = [g.host, g.guest]; },
    };
    let s = await startMines(g);
    const mines = hiddenMines(s);
    await g.guest.flag(mines[0]);
    await g.host.flag(mines[1]);
    let flags = 2;
    for (const [name, run] of Object.entries(again)) {
      await sleep(200);
      const before = (await sameBoard(g)).last.n;
      const at = Date.now();
      await run();
      for (const p of g.both) await p.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 }).catch((e) => assert.fail(name + ': ' + p.name + ' has no board. ' + e.message.split('\n')[0]));
      s = await sameBoard(g);
      assert.equal(s.last.n, before, name + ' kept the game');
      // Straight away, without waiting for the connection to settle: no click may get lost.
      const next = hiddenMines(s);
      await g.guest.flag(next[0]); await g.host.flag(next[1]);
      flags += 2;
      await g.host.until((n) => window.__mp.state.cells.filter((c) => c === 1 || c === 2).length === n, flags).catch(() => assert.fail(name + ': a flag got lost'));
      await sameBoard(g);
      t.note(name + ' in minesweeper: playing again after ' + (Date.now() - at) + ' ms');
    }
    await g.guest.click('to-lobby'); await g.guest.click('confirm-lobby');
    await Promise.all(g.both.map((p) => p.lobby()));
    await startGame(g, 'hanabi', g.host);
    s = await playHanabi(g, { until: 5 });
    for (const [name, run] of Object.entries(again)) {
      const n = (await table(g)).last.n;
      const at = Date.now();
      await run();
      for (const p of g.both) await p.page.waitForSelector('.g-hanabi .hb-card', { timeout: 25000 });
      s = await table(g, n);
      assert.equal(s.last.n, n, name + ' kept the game');
      s = await playHanabi(g, { until: n + 3 });
      t.note(name + ' in Hanabi: three turns played after ' + (Date.now() - at) + ' ms');
    }
  },

  async 'offline for 20 seconds, then the direct link dies'(t) {
    const g = await twoPlayers(t, { cable: true });
    let s = await startMines(g);
    await g.guest.until(() => window.__mp.transport.status.path === 'p2p', null, 20000).catch(() => t.note('never got a direct connection'));
    for (const [who, person, other] of [['guest', g.ben, g.host], ['host', g.ann, g.guest]]) {
      const me = who === 'guest' ? g.guest : g.host;
      s = await sameBoard(g);
      const [a, b] = hiddenMines(s);
      await person.offline(true);
      const off = Date.now();
      for (const p of g.both) await p.page.evaluate(() => { window.__mp.transport.debug.blockDirect(true); window.__mp.transport.debug.dropSockets(); });
      await sleep(500);
      await me.flag(a);      // both keep clicking while apart
      await other.flag(b);
      // About 9 s. But a relay that is slow just now hands on what they had sent before, and then they seem to be here for a while longer.
      await other.see('partner-away', 50000);
      if (Date.now() - off > 15000) t.note(who + ' was offline: that was noticed only after ' + (Date.now() - off) + ' ms');
      await sleep(12000);
      await person.offline(false);
      for (const p of g.both) await p.page.evaluate(() => window.__mp.transport.debug.blockDirect(false));
      const at = Date.now();
      await other.gone('partner-away', 30000);
      s = await sameBoard(g);
      t.note(who + ' was offline: back in sync ' + (Date.now() - at) + ' ms after the network returned');
      assert.ok([1, 2].includes(s.cells[a]) && [1, 2].includes(s.cells[b]), 'both flags survived');
    }
    await g.guest.until(() => window.__mp.transport.status.path === 'p2p', null, 60000).catch(() => t.note('did not return to a direct connection'));
    await g.host.page.evaluate(() => window.__mp.transport.debug.killDirect());
    const [c] = hiddenMines(s);
    await g.guest.flag(c);
    await g.host.until((i) => window.__mp.state.cells[i] === 2, c);
    await sameBoard(g);
  },

  async 'relay only: both games'(t) {
    const g = await twoPlayers(t, { extra: '&net=relay' });
    let s = await startMines(g);
    assert.equal((await g.guest.net()).path, 'relay');
    s = await clearBoard(g, g.guest);
    assert.equal(s.phase, 'won');
    for (const p of g.both) await p.see('result');
    await g.guest.click('change-game');
    await Promise.all(g.both.map((p) => p.lobby()));
    await startGame(g, 'hanabi', g.guest);
    s = await playHanabi(g, { until: 8 });
    assert.equal(s.last.n, 8);
  },

  async 'a third person watches from the bench, the guest keeps the seat across a reload, and then the next game is theirs'(t) {
    const g = await twoPlayers(t);
    await startMines(g);
    const cat = visitor(t, 'third');
    const third = await cat.tab(withDebug(g.link));
    await third.see('bench');
    assert.match(await third.text('bench'), /They are playing Minesweeper/);
    const before = await sameBoard(g);
    for (let k = 0; k < 2; k++) {
      await sleep(1500 * k);
      await g.guest.page.reload();
      await g.guest.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 }).catch(() => assert.fail('the guest lost the seat to the third person'));
      assert.equal((await sameBoard(g)).last.n, before.last.n);
    }
    await g.host.page.reload();
    await g.guest.page.waitForTimeout(500);
    await g.guest.until(() => window.__mp.session.partnerOnline, null, 25000).catch(() => assert.fail('the third person took the seat while the host reloaded'));
    await sameBoard(g);
    await g.guest.click('leave-room'); await g.guest.click('confirm-leave');
    await g.guest.see('create-room');
    await Promise.all([bothHere(g.host), bothHere(third)]); // the match of two is over, and the two who are left can play one
    const next = { host: g.host, guest: third, both: [g.host, third] };
    await startMines(next);
    await sameBoard(next);
  },

  async 'the same link in a second tab of the same browser: the same person, or two people at one computer'(t) {
    const ann = visitor(t, 'one browser');
    const [first, link] = await makeRoom(ann), seat = (p) => p.page.evaluate(() => window.__mp.session.seat);
    const second = await ann.tab(withDebug(link));
    await first.page.waitForSelector('text=Your seat is open somewhere else');
    await first.click('somebody-else');
    const g = { host: second, guest: first, both: [second, first] }, { host, guest } = g;
    await Promise.all([bothHere(host), bothHere(guest)]);
    await startMines(g);
    await guest.page.reload();
    await guest.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    await host.page.reload();
    await host.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    await sameBoard(g);
    assert.deepEqual(await Promise.all(g.both.map(seat)), [0, 1]);
    await host.page.close();
    await sleep(500);
    g.host = await ann.tab(withDebug(link));
    await g.host.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    assert.equal(await seat(g.host), 0);
    const s = await sameBoard(g);
    await guest.flag(hiddenMines(s)[0]);
    await g.host.until((n) => window.__mp.state.last.n > n, s.last.n);
  },

  async 'leaving, a new room, and the back button'(t) {
    const g = await twoPlayers(t);
    const { host, guest } = g;
    await startMines(g);
    await host.click('leave-room'); await host.click('confirm-leave');
    await host.see('create-room');
    await guest.page.waitForSelector('text=left the room', { timeout: 20000 });
    await guest.lobby(); // the match is over, the room is still there
    await host.page.goBack().catch(() => {}); // must not lead back into the room that was left
    await sleep(500);
    if (!host.page.url().startsWith(base)) await host.page.goto(debugUrl);
    await host.see('create-room');
    await host.click('create-room');
    await host.see('invite-link');
    const link = await host.id('invite-link').inputValue();
    assert.notEqual(link, g.link);
    await guest.page.goto(withDebug(link));
    await Promise.all([bothHere(host), bothHere(guest)]);
    await startMines(g);
    // Back and forward again in the middle of the game: the same seat, the same board.
    const before = await sameBoard(g);
    await host.page.goBack();
    await host.see('create-room');
    await guest.see('partner-away');
    await host.page.goForward();
    await host.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    assert.equal((await sameBoard(g)).last.n, before.last.n);
    assert.equal(await host.page.evaluate(() => window.__mp.session.seat), 0);
    await guest.gone('partner-away');
  },

  async 'the host leaves, then both reopen the old link'(t) {
    const g = await twoPlayers(t);
    const { host, guest, link } = g;
    await startMines(g);
    await host.click('leave-room'); await host.click('confirm-leave');
    await host.see('create-room');
    await guest.page.waitForSelector('text=left the room', { timeout: 20000 });
    for (const p of [guest, host]) { // through a blank page, because a changed hash alone would not load the page again
      await p.page.goto('about:blank');
      await p.page.goto(withDebug(link));
    }
    await Promise.all([bothHere(host), bothHere(guest)]); // a fresh lobby, not the game that was left
    assert.deepEqual(await Promise.all(g.both.map((p) => p.page.evaluate(() => window.__mp.session.place))), [0, 1]);
    await startMines(g);
    await sameBoard(g);
  },

  async 'a wrong code, and a link that nobody else opens'(t) {
    const ben = visitor(t, 'guest');
    const p = await ben.tab();
    await p.id('join-input').fill('no such thing!');
    await p.click('join-room');
    await p.page.waitForSelector('text=That is not a room link or code');
    const broken = await ben.tab(base + '#r=ab!');
    await broken.see('create-room');
    t.note('a broken link shows: ' + (await broken.page.evaluate(() => document.body.innerText)).slice(0, 120).replace(/\n/g, ' | '));
    await p.id('join-input').fill(base + '#r=zzzzzzzzzzzz');
    await p.click('join-room');
    await p.lobby(); // the room is theirs as much as anybody's: they can choose a game and pass the link on
    await p.page.waitForSelector('[data-testid="waiting"]:has-text("Nobody else is here yet")', { timeout: 20000 });
    assert.equal(await p.id('invite-link').inputValue(), base + '#r=zzzzzzzzzzzz');
    assert.ok(await p.id('start-game').isDisabled());
  },

  async 'different versions after a deploy'(t) {
    const g = await twoPlayers(t);
    const before = await startMines(g);
    await g.ben.context.route('**/js/config.js', async (r) => {
      const body = await (await r.fetch()).text();
      assert.match(body, /PROTOCOL = \d+/);
      return r.fulfill({ contentType: 'text/javascript', body: body.replace(/PROTOCOL = \d+/, 'PROTOCOL = 999') });
    });
    await g.guest.page.reload();
    await Promise.all(g.both.map((p) => p.page.waitForSelector('text=different versions', { timeout: 25000 })));
    await sleep(3000);
    for (const p of g.both) assert.ok(await p.id('refresh').isVisible(), 'the message stays');
    await g.ben.context.unroute('**/js/config.js');
    await g.guest.click('refresh');
    for (const p of g.both) await p.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    const s = await sameBoard(g);
    assert.equal(s.last.n, before.last.n);
    await g.guest.flag(hiddenMines(s)[0]);
    await g.host.until((n) => window.__mp.state.last.n > n, s.last.n);
  },

  async 'the lobby stays in sync after the host reloads'(t) {
    const g = await twoPlayers(t);
    const pressed = (id) => g.both.map((p) => p.until((x) => document.querySelector(`[data-testid="game-${x}"]`)?.getAttribute('aria-pressed') === 'true', id, 10000));
    await g.guest.click('game-hanabi');
    await Promise.all(pressed('hanabi'));
    await g.host.page.reload();
    await Promise.all(g.both.map((p) => bothHere(p)));
    await Promise.all(pressed('hanabi'));
    await g.host.click('game-minesweeper');
    await Promise.all(pressed('minesweeper'));
    await g.host.click('opt-size-large');
    await g.guest.until(() => document.querySelector('[data-testid="opt-size-large"]')?.getAttribute('aria-pressed') === 'true');
  },

  async 'the board stays on screen while the host is alone and offline'(t) {
    const g = await twoPlayers(t, { cable: true });
    const before = await startMines(g);
    const board = await g.host.board();
    await g.guest.page.close();
    await g.host.see('partner-away');
    await g.ann.offline(true);
    await g.host.page.evaluate(() => window.__mp.transport.debug.dropSockets());
    await g.host.until(() => window.__mp.transport.status.phase === 'failed', null, 60000);
    await sleep(1000);
    assert.equal(await g.host.board(), board);
    await g.ann.offline(false);
    await g.host.until(() => window.__mp.transport.status.phase === 'waiting', null, 40000);
    assert.equal(await g.host.board(), board);
    g.guest = await g.ben.tab(withDebug(g.link)); g.both = [g.host, g.guest];
    await g.guest.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    assert.equal((await sameBoard(g)).last.n, before.last.n);
  },

  async 'a frozen background tab'(t) {
    const g = await twoPlayers(t);
    let s = await startMines(g);
    for (const [frozen, other] of [[g.guest, g.host], [g.host, g.guest]]) {
      s = await sameBoard(g);
      const cdp = await frozen.page.context().newCDPSession(frozen.page);
      await cdp.send('Debugger.enable');
      await cdp.send('Debugger.pause'); // no script runs at all, like a phone in a pocket
      const [a] = hiddenMines(s);
      await other.flag(a);
      await other.see('partner-away', 25000);
      await sleep(5000);
      await cdp.send('Debugger.resume');
      await cdp.send('Debugger.disable');
      const at = Date.now();
      await other.gone('partner-away', 30000);
      s = await sameBoard(g);
      assert.ok([1, 2].includes(s.cells[a]));
      t.note(frozen.name + ' was frozen: in sync again after ' + (Date.now() - at) + ' ms');
    }
  },

  async 'ten rematches leave no listeners behind'(t) {
    const ann = visitor(t, 'host'), ben = visitor(t, 'guest');
    const count = () => {
      const live = window.__live = new Map();
      for (const target of [window, document]) {
        const { addEventListener: add, removeEventListener: remove } = target;
        target.addEventListener = function (type, fn, o) {
          const key = type; live.set(key, (live.get(key) ?? 0) + 1);
          o?.signal?.addEventListener('abort', () => live.set(key, live.get(key) - 1));
          return add.call(this, type, fn, o);
        };
        target.removeEventListener = function (type, fn, o) { live.set(type, (live.get(type) ?? 0) - 1); return remove.call(this, type, fn, o); };
      }
    };
    const first = await ann.tab('about:blank');
    await ann.context.addInitScript(count);
    await first.page.close();
    const [host, link] = await makeRoom(ann);
    const other = await ben.tab('about:blank');
    await ben.context.addInitScript(count);
    await other.page.close();
    const guest = await ben.tab(withDebug(link));
    const g = { host, guest, both: [host, guest] };
    await Promise.all(g.both.map((p) => bothHere(p)));
    const live = (p) => p.page.evaluate(() => Object.fromEntries(window.__live));
    for (const game of ['minesweeper', 'hanabi']) {
      await startGame(g, game, host, game === 'minesweeper' ? { size: 'small' } : {});
      const start = await Promise.all(g.both.map(live));
      for (let round = 2; round <= 11; round++) {
        await host.click('restart'); await host.click('confirm-restart');
        await guest.click('ask-yes');
        await Promise.all(g.both.map((p) => p.until((n) => window.__mp.api?.round === n, round)));
      }
      // Fewer are fine: the first touch uses up the one that wakes the sound.
      for (const [i, now] of (await Promise.all(g.both.map(live))).entries()) assert.deepEqual(Object.entries(now).filter(([type, n]) => n > (start[i][type] ?? 0)), [], game);
      await guest.click('to-lobby'); await guest.click('confirm-lobby');
      await Promise.all(g.both.map((p) => p.lobby()));
    }
  },
};

export { scenarios };

/** Four friends meet and start Draw and Guess, and the ways to do something in it and to look at what all of them see. */
async function fourPainters(t, how = {}) {
  const friends = ['host', 'guest', 'third', 'fourth'].map((name) => visitor(t, name, how)), [host, link] = await makeRoom(friends[0]), all = [host], open = (who) => who.tab(withDebug(link));
  for (const friend of friends.slice(1)) all.push(await open(friend));
  for (const p of all) await p.until(() => window.__mp?.session?.people.filter((x) => x?.connected).length === 4, null, 60000);
  const calm = (p) => p.page.emulateMedia({ reducedMotion: 'reduce' }), here = () => all.filter((p) => p && p !== g.offline); // nothing flies, so nothing has to be waited for
  for (const p of all) await calm(p);
  await all[3].click('game-drawguess');
  await all[3].click('opt-drawings-6');
  await all[3].click('opt-twists-off');
  for (const p of all) await p.until(() => ['game-drawguess', 'opt-drawings-6', 'opt-twists-off'].every((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true'));
  await bothHere(all[2]);
  await all[2].click('start-game');
  /** How dark each of 12 x 9 fields of a canvas is. */
  const fields = (p, selector) => p.page.evaluate((selector) => {
    const c = document.querySelector(selector), copy = new OffscreenCanvas(120, 90).getContext('2d', { willReadFrequently: true }), sum = Array(108).fill(0);
    copy.drawImage(c, 0, 0, 120, 90);
    copy.getImageData(0, 0, 120, 90).data.forEach((v, i) => { if (i % 4 === 3) { const at = i >> 2; sum[Math.floor(at / 120 / 10) * 12 + Math.floor((at % 120) / 10)] += v / 25500; } });
    return sum;
  }, selector);
  /** The same picture everywhere, with ink in at least that many fields. */
  const same = async (selector, least, note) => {
    let seen;
    for (const end = Date.now() + 30000; Date.now() < end; await sleep(60)) {
      seen = await Promise.all(here().map((p) => fields(p, selector)));
      if (seen[0].filter((v) => v > 0.02).length >= least && seen.every((a) => a.every((v, i) => Math.abs(v - seen[0][i]) < 0.12))) return;
    }
    assert.fail(`${note}: fields with ink ${seen.map((a) => a.filter((v) => v > 0.02).length)}, wanted ${least}`);
  };
  const g = {
    friends, all, here,
    seats: [],          // the page of each seat
    offline: null,      // the page that hears nothing just now
    async seated() { g.seats = []; for (const p of here()) { await p.until(() => window.__mp?.api && document.querySelector('.g-drawguess[data-phase]'), null, 40000); g.seats[await p.page.evaluate(() => window.__mp.api.seat)] = p; } return g.seats.filter(Boolean).length; },
    async agree(atLeast = 0, timeout = 60000) {
      for (const end = Date.now() + timeout; ; await sleep(25)) {
        const seen = await Promise.all(here().map((p) => p.state().catch(() => null)));
        if (seen.every((s) => s?.wall && s.last.n >= atLeast && s.last.n === seen[0].last.n)) return seen[0];
        if (Date.now() > end) assert.fail(`they never agreed on action ${atLeast}: ${seen.map((s) => s?.last?.n)}`);
      }
    },
    paper: (least, note) => same('[data-testid="dg-ink"]', least, note),
    async wall(note) { const n = (await g.agree()).wall.length; for (let k = 0; k < n; k++) await same(`[data-testid="dg-frame-${k}"] canvas`, 9, `${note}, picture ${k + 1}`); },
    async pick(me, card) { const { last } = await me.state(); await sleep(400); await me.click(`dg-card-${card}`); return g.agree(last.n + 1); }, // a click on a card that has just appeared does not count
    /** One line through these points, in hundredths of the paper. */
    async draw(me, ...points) {
      const b = await me.id('dg-paper').boundingBox(), { mouse } = me.page;
      for (const [i, [x, y]] of points.entries()) { await mouse.move(b.x + b.width * x / 100, b.y + b.height * y / 100, { steps: i ? 8 : 1 }); if (!i) await mouse.down(); }
      await mouse.up();
    },
    async say(me, text) { await me.id('dg-input').fill(text); await me.id('dg-input').press('Enter'); },
    async close(p) { const i = all.indexOf(p); all[i] = null; await p.page.close(); return i; },
    async back(i, who = friends[i]) { friends[i] = who; all[i] = await open(who); await calm(all[i]); assert.equal(await g.seated(), here().length); },
  };
  assert.equal(await g.seated(), 4, 'everybody has a seat of their own');
  return g;
}

// ---------------------------------------------------------------- runner

const extra = process.env.FLOW_EXTRA ? (await import(process.env.FLOW_EXTRA)).default({ visitor, player, makeRoom, twoPlayers, bothHere, startGame, startMines, sameBoard, clearBoard, hiddenMines, hiddenSafe, minesOf, table, act, playHanabi, withDebug, debugUrl, base, sleep, browser }) : {};
const chosen = onlyNamed(Object.entries({ ...scenarios, ...extra }), filters);
const todo = Array.from({ length: Number(arg('repeat') ?? 1) }, () => chosen).flat();
let failed = 0;
const started = Date.now();
async function worker() {
  for (;;) {
    const next = todo.shift();
    if (!next) return;
    const [name, run] = next;
    const t = { problems: [], contexts: new Set(), notes: [], note(text) { this.notes.push(text); } };
    const at = Date.now();
    let error = null;
    try { await run(t); } catch (err) { error = err; }
    if (error) {
      let n = 0;
      for (const c of t.contexts) for (const p of c.pages()) {
        const info = await p.evaluate(() => JSON.stringify({ url: location.href, text: document.body.innerText.slice(0, 300), info: window.__mp?.transport?.debug?.info(), net: window.__net }, null, 1)).catch(() => 'page gone');
        t.notes.push(`page ${++n}: ${info}`);
        await p.screenshot({ path: `.tmp/qaflow/fail-${name.slice(0, 30).replace(/\W+/g, '-')}-${n}.png` }).catch(() => {});
      }
    }
    if (process.argv.includes('--net-log')) for (const c of t.contexts) for (const p of c.pages()) t.notes.push(JSON.stringify(await p.evaluate(() => window.__net ?? null).catch(() => null)));
    for (const c of t.contexts) await c.close().catch(() => {});
    const ok = !error && !t.problems.length;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${Date.now() - at} ms)`);
    for (const line of t.notes) console.log(`      ${line}`);
    if (error) console.log(`      ${(error.stack ?? String(error)).split('\n').slice(0, 14).join('\n      ')}`);
    for (const p of new Set(t.problems)) console.log(`      problem: ${p}`);
  }
}
await Promise.all(Array.from({ length: Number(arg('jobs') ?? 3) }, worker));
console.log(`\n${failed ? `${failed} scenario(s) FAILED` : 'All scenarios passed'} in ${Math.round((Date.now() - started) / 1000)} s`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
