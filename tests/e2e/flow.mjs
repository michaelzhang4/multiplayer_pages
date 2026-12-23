// The whole site the way two friends use it: home page, copied link, lobby, both games, over the real network.
//   node tests/e2e/flow.mjs [name-filter] [--jobs=3] [--net=relay|local] [--headed]     exits 1 if anything fails
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { botAction, slowAction } from './hanabi-bot.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const NET = arg('net');
const PREFIX = '/multiplayer_pages'; // GitHub Pages serves the site under the repository name
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const server = await startServer(Number(arg('port') ?? 0), PREFIX);
const base = `http://localhost:${server.address().port}${PREFIX}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });

// ---------------------------------------------------------------- people

/** One browser of one person. Collects everything that goes wrong in it. */
function visitor(t, name) {
  let context = null;
  return {
    name,
    async tab(url = base) {
      if (!context) {
        context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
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
    offline: (on) => context.setOffline(on),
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
    const line = `${info.status.phase}/${info.status.path} direct links ${info.directLinks}, brokers ${open}, unconfirmed ${info.partner?.pending ? 'yes' : 'no'}`;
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

async function twoPlayers(t, { exactLink = false, extra = '' } = {}) {
  const ann = visitor(t, 'host'), ben = visitor(t, 'guest');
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
  if (action.type === 'clue') { await me.click(`clue-${action.kind}-${action.value}`); return me.click('clue-confirm'); }
  await me.page.click(`.g-hanabi [data-card-id="${action.card}"]`, { timeout: 8000, position: { x: 14, y: 40 } });
  return me.click(action.type);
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
    const g = await twoPlayers(t);
    let s = await startMines(g);
    await g.guest.until(() => window.__mp.transport.status.path === 'p2p', null, 20000).catch(() => t.note('never got a direct connection'));
    for (const [who, person, other] of [['guest', g.ben, g.host], ['host', g.ann, g.guest]]) {
      const me = who === 'guest' ? g.guest : g.host;
      s = await sameBoard(g);
      const [a, b] = hiddenMines(s);
      await person.offline(true);
      for (const p of g.both) await p.page.evaluate(() => { window.__mp.transport.debug.blockDirect(true); window.__mp.transport.debug.dropSockets(); });
      await sleep(500);
      await me.flag(a);      // both keep clicking while apart
      await other.flag(b);
      await other.see('partner-away', 20000);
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

  async 'a third person, and the guest keeps the seat across a reload'(t) {
    const g = await twoPlayers(t);
    await startMines(g);
    const cat = visitor(t, 'third');
    const third = await cat.tab(withDebug(g.link));
    await third.see('message');
    await third.page.waitForSelector('text=This room is full');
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
    await third.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 40000 }).catch(() => assert.fail('the third person never got the free seat'));
  },

  async 'the same link in a second tab of the same browser'(t) {
    const ann = visitor(t, 'one browser');
    const [host, link] = await makeRoom(ann);
    const guest = await ann.tab(withDebug(link));
    const g = { host, guest, both: [host, guest] };
    await Promise.all([bothHere(host), bothHere(guest)]);
    await startMines(g);
    await guest.page.reload();
    await guest.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    await host.page.reload();
    await host.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    await sameBoard(g);
    assert.deepEqual(await Promise.all(g.both.map((p) => p.page.evaluate(() => window.__mp.session.role))), ['host', 'guest']);
    await host.page.close();
    await sleep(500);
    g.host = await ann.tab(withDebug(link));
    await g.host.page.waitForSelector('[data-cell="40"][data-state=open]', { timeout: 25000 });
    assert.equal(await g.host.page.evaluate(() => window.__mp.session.role), 'host');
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
    await guest.page.waitForSelector('text=closed the room', { timeout: 20000 });
    await host.page.goBack().catch(() => {}); // must not lead back into the room that was closed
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
    assert.equal(await host.page.evaluate(() => window.__mp.session.role), 'host');
    await guest.gone('partner-away');
  },

  async 'the host leaves, then both reopen the old link'(t) {
    const g = await twoPlayers(t);
    const { host, guest, link } = g;
    await startMines(g);
    await host.click('leave-room'); await host.click('confirm-leave');
    await host.see('create-room');
    await guest.page.waitForSelector('text=closed the room', { timeout: 20000 });
    for (const p of [guest, host]) { // through a blank page, because a changed hash alone would not load the page again
      await p.page.goto('about:blank');
      await p.page.goto(withDebug(link));
    }
    await Promise.all([bothHere(host), bothHere(guest)]); // a fresh lobby, not the game that was closed
    assert.equal(await host.page.evaluate(() => window.__mp.session.role), 'host');
    assert.equal(await guest.page.evaluate(() => window.__mp.session.role), 'guest');
    await startMines(g);
    await sameBoard(g);
  },

  async 'a wrong code, and a room whose host never comes back'(t) {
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
    await p.page.waitForSelector('[data-testid="waiting"]:has-text("Connecting")');
    await p.page.waitForSelector('text=This is taking a while', { timeout: 20000 });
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
    const g = await twoPlayers(t);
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
    const live = (p) => p.page.evaluate(() => JSON.stringify([...window.__live].filter(([, n]) => n).sort()));
    for (const game of ['minesweeper', 'hanabi']) {
      await startGame(g, game, host, game === 'minesweeper' ? { size: 'small' } : {});
      const start = await Promise.all(g.both.map(live));
      for (let round = 2; round <= 11; round++) {
        await host.click('restart'); await host.click('confirm-restart');
        await guest.click('ask-yes');
        await Promise.all(g.both.map((p) => p.until((n) => window.__mp.api?.round === n, round)));
      }
      assert.deepEqual(await Promise.all(g.both.map(live)), start, game);
      await guest.click('to-lobby'); await guest.click('confirm-lobby');
      await Promise.all(g.both.map((p) => p.lobby()));
    }
  },
};

export { scenarios };

// ---------------------------------------------------------------- runner

const extra = process.env.FLOW_EXTRA ? (await import(process.env.FLOW_EXTRA)).default({ visitor, player, makeRoom, twoPlayers, bothHere, startGame, startMines, sameBoard, clearBoard, hiddenMines, hiddenSafe, minesOf, table, act, playHanabi, withDebug, debugUrl, base, sleep, browser }) : {};
const chosen = Object.entries({ ...scenarios, ...extra }).filter(([name]) => !filters.length || filters.some((f) => name.includes(f)));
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
