// Rooms of three and four on one computer: whole games, people who close their page, come back, come too late or leave for good.
//   node tests/e2e/rooms.mjs [name-filter ...] [--shots=dir] [--headed]     exits 1 if anything fails
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';

const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shots) await mkdir(shots, { recursive: true });
const server = await startServer(0), base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PEOPLE = [['A', 'Ana'], ['B', 'Ben'], ['C', 'Cem'], ['D', 'Dia'], ['E', 'Eva']];
const FRAMES = ['host', 'guest', 'third', 'fourth'];

// ---------------------------------------------------------------- opening it

async function context(t, width = 1280, height = 820) {
  const c = await browser.newContext({ viewport: { width, height } });
  t.contexts.push(c);
  await c.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.__copied = text; } } }));
  return c;
}
function listen(t, page, name) {
  page.on('pageerror', (e) => t.problems.push(`[${name}] ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon/.test(m.location().url)) t.problems.push(`[${name}] ${m.type()}: ${m.text()}`); });
}

/** What one person sees and does. `get()` gives their page, or their frame of the harness, as it is now. */
function person(seat, get) {
  const id = (testid) => get().locator(`[data-testid="${testid}"]`);
  const p = {
    seat, name: PEOPLE[seat][1], get page() { return get(); }, id,
    click: (testid) => id(testid).first().click({ timeout: 8000 }),
    text: (testid) => id(testid).first().innerText({ timeout: 8000 }),
    see: (testid, timeout = 20_000) => id(testid).first().waitFor({ state: 'visible', timeout }),
    unseen: (testid, timeout = 20_000) => id(testid).first().waitFor({ state: 'hidden', timeout }),
    ask: (fn, value) => get().evaluate(fn, value),
    state: () => get().evaluate(() => window.__mp?.state ?? null).catch(() => null),
    async until(fn, value, what = fn, timeout = 20_000) {
      for (const end = Date.now() + timeout; ; await pause(30)) {
        if (await get().evaluate(fn, value).catch(() => false)) return;
        if (Date.now() > end) assert.fail(`${p.name} waited too long: ${what}\n  ${await get().evaluate(() => `${JSON.stringify(window.__mp?.session.status)} ${document.body.innerText.slice(0, 300).replace(/\s+/g, ' ')}`).catch((e) => e.message)}`);
      }
    },
  };
  return p;
}

/** Everybody in dev/harness.html: one page, so nobody is a tab in the background. The match has started. */
async function table(t, seats, { game = '_cards', query = '', ...size } = {}) {
  const page = await (await context(t, size.width ?? 1500, size.height ?? 900)).newPage();
  listen(t, page, 'harness');
  await page.goto(`${base}/dev/harness.html?game=${game}&seats=${seats}&seed=5${query}`);
  const all = Array.from({ length: seats }, (_, i) => person(i, () => page.frame({ name: FRAMES[i] })));
  const button = (seat, k) => page.locator('#pages button').nth(seat * 2 + k).click();
  const g = { page, all, close: (seat) => button(seat, 1), open: (seat) => button(seat, 0) };
  for (const p of all) await p.until(() => Boolean(window.__mp?.state), null, 'the game is on');
  if (shots) await page.screenshot({ path: `${shots}/${t.name}.png` });
  return g;
}

/** People with a tab of their own, in one browser and one room. */
async function lobby(t, { room = `lobby${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 7).padEnd(7, 'x')}`, width, height, names = [] } = {}) {
  const c = await context(t, width, height);
  return async (seat, query = '') => {
    const page = await c.newPage(), [cid, short] = PEOPLE[seat], name = names[seat] ?? short;
    listen(t, page, name);
    await page.goto(`${base}/index.html?net=local&debug=1&cid=${cid}&name=${name}${query}#r=${room}`);
    return person(seat, () => page);
  };
}

/** Long names that are cut without dots, or go over the edge of the window. For people whose name begins with WWWWWW. */
const cutNames = () => {
  const bad = [], all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (n) => (/W{6}/.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  for (let n; (n = all.nextNode());) {
    if (!n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    let { left, right } = range.getBoundingClientRect(), why = '', block = n.parentElement;
    if (left === right) continue;
    while (getComputedStyle(block).display === 'inline') block = block.parentElement;
    for (let e = n.parentElement; e; e = e.parentElement) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.overflowX === 'visible' || (right <= r.right + 1 && left >= r.left - 1)) continue;
      const dots = e === block && s.textOverflow === 'ellipsis' && s.whiteSpace === 'nowrap' && !/flex|grid/.test(s.display); // nowhere else any appear
      if (dots) { left = Math.max(left, r.left); right = Math.min(right, r.right); } else why ||= `cut by .${e.className || e.tagName}`;
    }
    if (right > innerWidth + 0.5 || left < -0.5) why ||= 'over the edge';
    if (why) bad.push(`${why}: "${n.data.trim().slice(0, 50)}" in .${n.parentElement.className || n.parentElement.tagName}`);
  }
  return bad;
};

/** They leave the room on purpose. */
async function leave(p) {
  if (!await p.id('leave-room').isVisible()) await p.click('menu');
  await p.click('leave-room');
  await p.click('confirm-leave');
}
const toasts = (p) => p.ask(() => [...document.querySelectorAll('[data-testid="toast"]')].map((n) => n.innerText));
const reads = (p, text, timeout) => p.until((x) => [...document.querySelectorAll('[data-testid="toast"]')].some((n) => n.innerText === x), text, `the message "${text}"`, timeout);

// ---------------------------------------------------------------- playing High Card

const shared = ({ hand: _, ...rest }) => JSON.stringify(rest);
/** All of these people know the same, except for their own hands. */
async function agree(people, what = 'the same state', check = () => true) {
  let states = [];
  for (const end = Date.now() + 15_000; Date.now() < end; await pause(30)) {
    states = await Promise.all(people.map((p) => p.state()));
    if (states.every(Boolean) && new Set(states.map(shared)).size === 1 && check(states[0])) return states;
  }
  return assert.fail(`they never agreed on ${what}:\n${people.map((p, i) => `  ${p.name} ${JSON.stringify(states[i])}`).join('\n')}`);
}
/** Whoever is next plays their lowest card by a click. @returns the new state */
async function move(people) {
  const [s] = await agree(people), p = people.find((x) => x.seat === s.turn);
  assert.ok(p, `it is the turn of seat ${s.turn}, and nobody of ${people.map((x) => x.name)} sits there`);
  await p.page.locator('.g-_cards .card:not(:disabled)').first().click({ timeout: 8000 });
  return (await agree(people, `move ${s.last.n + 1}`, (now) => now.last.n > s.last.n))[0];
}
async function moves(people, n) { let s = null; for (let i = 0; i < n; i++) s = await move(people); return s; }

// ---------------------------------------------------------------- what is tested

/** Until everything that moves in once has arrived. */
const still = () => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime < 5000).map((a) => a.finished.catch(() => {}))).then(() => {});

const tests = {
  async 'four play a whole game, and nobody gets to know the cards of somebody else'(t) {
    const { all } = await table(t, 4), states = await agree(all);
    const hands = states.map((s) => s.hand);
    assert.equal(new Set(hands.flat()).size, 16);
    for (const s of states) assert.ok(!('hands' in s));
    for (const [i, p] of all.entries()) {
      const known = await p.ask(() => JSON.stringify([window.__mp.state, localStorage.getItem('nothing')]));
      for (const [k, hand] of hands.entries()) if (k !== i) assert.ok(!known.includes(JSON.stringify(hand)), `${p.name} has the cards of seat ${k}`);
      assert.deepEqual(await p.ask(() => [window.__mp.api.seat, window.__mp.api.players.map((x) => x.name), window.__mp.api.other]), [i, ['Ana', 'Ben', 'Cem', 'Dia'], null]);
    }
    const colors = await all[0].ask(() => [0, 1, 2, 3].map((i) => getComputedStyle(document.documentElement).getPropertyValue(`--p${i}`).trim()));
    assert.equal(new Set(colors).size, 4, colors.join());
    const over = await moves(all, 16);
    assert.ok(over.over);
    const titles = await Promise.all(all.map((p) => p.text('result-title')));
    assert.equal(new Set(titles).size, 1, titles.join(' / '));
    // Anybody can start the next one, and somebody else begins.
    await all[2].click('play-again');
    const [again] = await agree(all, 'the second round', (s) => s.last.n === 0);
    assert.equal(again.turn, 1);
  },

  async 'somebody closes their page: after a while the others go on without them, and they get their cards back'(t) {
    const g = await table(t, 3), [ana, ben, cem] = g.all;
    await moves(g.all, 2);
    const { hand } = await cem.state();
    await g.close(2);
    const from = Date.now();
    for (const p of [ana, ben]) { await p.see('partner-away'); assert.match(await p.text('partner-away'), /^Cem is not connected\./); }
    assert.equal(await ana.id('go-on').count(), 0, 'not at once');
    await ben.see('go-on');
    assert.ok(Date.now() - from > 12_000, `after ${Date.now() - from} ms`);
    assert.equal(await ben.text('go-on'), 'Go on without Cem');
    await ben.click('go-on');
    const [s] = await agree([ana, ben], 'that Cem is away', (x) => x.away[2]);
    assert.deepEqual(s.table, [null, null, null], 'the round ended without them');
    for (const p of [ana, ben]) await p.unseen('partner-away');
    await moves([ana, ben], 4);
    await g.open(2);
    const back = (await agree(g.all, 'that Cem is back', (x) => !x.away[2]))[2];
    assert.deepEqual(back.hand, hand);
    assert.equal((await moves(g.all, 3)).over, false);
  },

  async 'only somebody who is gone still has a card: the button says that it ends the game'(t) {
    const g = await table(t, 3);
    let s = await moves(g.all, 10);
    const last = [0, 1, 2].find((seat) => s.left[seat] && seat !== s.turn); // has the last card of all
    const rest = g.all.filter((p, seat) => seat !== last);
    await g.close(last);
    for (const p of rest) { await p.see('go-on'); assert.equal(await p.text('go-on'), `Go on without ${g.all[last].name}`); }
    s = await move(rest);
    for (const p of rest) assert.equal(await p.text('go-on'), 'End the game');
    await rest[0].click('go-on');
    await agree(rest, 'that it is over', (x) => x.over);
    for (const p of rest) await p.see('result-title');
  },

  async 'somebody leaves on purpose: the others go on at once and read who it was. Whoever comes back plays on, and the last one is in the lobby'(t) {
    const g = await table(t, 4), [ana, ben, cem, dia] = g.all;
    await moves(g.all, 2);
    const { hand } = await cem.state();
    await leave(cem);
    for (const p of [ana, ben, dia]) await reads(p, 'Cem left the room');
    await agree([ana, ben, dia], 'that Cem is away', (x) => x.away[2]);
    for (const p of [ana, ben, dia]) assert.equal(await p.id('partner-away').isVisible(), false, 'nobody has to press anything');
    await moves([ana, ben, dia], 4);
    await g.open(2);
    const back = (await agree(g.all, 'that Cem is back', (x) => !x.away[2]))[2];
    assert.deepEqual(back.hand, hand);
    for (const p of [ana, ben, dia]) await reads(p, 'Cem is here');
    await moves(g.all, 2);
    for (const p of [ana, dia]) await leave(p);
    await agree([ben, cem], 'that two are away', (x) => x.away[0] && x.away[3]);
    await moves([ben, cem], 1);
    await leave(cem);
    await ben.see('start-game');
  },

  async 'friends arrive one after the other: their names are in sight, and otherwise one line says who came. The games for so many stand first'(t) {
    const order = (p) => p.ask(() => [...document.querySelectorAll('.box--pick')].map((b) => b.getAttribute('aria-disabled') === 'true'));
    for (const [width, height, down] of [[1280, 800, false], [360, 640, false], [360, 640, true]]) {
      const open = await lobby(t, { width, height }), ana = await open(0), seen = new Set();
      await ana.see('invite-link');
      if (down) await ana.ask(() => { const p = document.querySelector('.page'); p.scrollTop = p.scrollHeight; });
      for (const i of [1, 2, 3]) {
        await open(i);
        for (const end = Date.now() + 15_000; Date.now() < end && !await ana.ask((k) => Boolean(document.querySelector(`[data-testid="person-${k}"]`)), i);) await pause(20);
        for (let k = 0; k < 15; k++) { const now = await toasts(ana); assert.ok(now.length <= 1, `${width}: one line, not ${now}`); now.forEach((x) => seen.add(x)); await pause(30); }
      }
      if (down) assert.match([...seen].at(-1), /Dia (is|are) here$/); else assert.deepEqual([...seen], [], 'one sees it');
      const closed = await order(ana);
      assert.ok(closed.includes(true) && closed.includes(false) && closed.lastIndexOf(false) < closed.indexOf(true), 'first those that four can play');
    }
  },

  async 'whoever runs the game closes their page: the game goes on at once, and they come back to it'(t) {
    const g = await table(t, 3), [ana, ben, cem] = g.all;
    const [s] = await agree(g.all);
    assert.equal(s.turn, 0);
    await move(g.all);
    const runs = (await Promise.all(g.all.map((p) => p.ask(() => window.__mp.session.isHost)))).indexOf(true);
    assert.equal(runs, 0);
    await g.close(0);
    await move([ben, cem]); await move([ben, cem]); // the round is over: everybody has played
    await ben.see('partner-away');
    assert.equal((await Promise.all([ben, cem].map((p) => p.ask(() => window.__mp.session.isHost)))).filter(Boolean).length, 1);
    await g.open(0);
    const [now] = await agree(g.all, 'one state again');
    assert.equal(now.last.n, 3);
    await moves(g.all, 5);
    await ana.unseen('partner-away');
  },

  async 'every page is refreshed in the middle, one after the other and two at once'(t) {
    const g = await table(t, 4);
    for (const seats of [[1], [0], [3], [2], [0, 1], [2, 3]]) {
      const before = await agree(g.all);
      for (const seat of seats) await g.open(seat); // the page is open, so this is a refresh
      await pause(300);
      const after = await agree(g.all, `the state after a refresh of ${seats}`, (s) => s.last.n === before[0].last.n);
      assert.deepEqual(after.map((s) => s.hand), before.map((s) => s.hand));
      await move(g.all);
    }
  },

  async 'who comes too late sits on the bench, and is in the next game'(t) {
    const open = await lobby(t), ana = await open(0), ben = await open(1);
    await ana.until(() => window.__mp.session.partnerOnline, null, 'Ben is here');
    await ana.click('game-_template');
    await ben.until(() => !document.querySelector('[data-testid="start-game"]').disabled, null, 'the game can start');
    await ben.click('start-game');
    await ana.see('cell-4'); await ana.click('cell-4').catch(() => {});
    const cem = await open(2);
    await cem.see('bench');
    const text = await cem.text('bench');
    for (const part of ['They are playing Tic-tac-toe', 'Ana', 'Ben']) assert.ok(text.includes(part), text);
    // With three in the room this one is not for them any more, so nothing is promised that will not happen.
    assert.equal(await cem.text('bench-next'), 'This game is for 2 players. The next one can be for all of you.');
    await cem.click('chat'); await cem.id('chat-line').fill('Who wins?'); await cem.page.keyboard.press('Enter');
    await ben.until(() => window.__mp.talk.log.some((m) => m.text === 'Who wins?' && m.name === 'Cem'), null, 'what Cem wrote');

    await ana.click('to-lobby'); await ana.click('confirm-lobby');
    for (const p of [ana, ben, cem]) await p.see('game-_cards');
    for (const p of [ana, ben, cem]) assert.equal(await p.id('game-_template').getAttribute('aria-disabled'), 'true');
    assert.match(await cem.text('game-_template'), /2 players/);
    assert.match(await cem.text('game-_cards'), /2–4 players/);
    await cem.id('game-_template').click({ force: true }); // closed, but it says why
    await cem.until(() => /Tic-tac-toe is for two\./.test(document.querySelector('#toasts')?.innerText), null, 'why this game is closed');
    await cem.click('game-_cards');
    await cem.until(() => !document.querySelector('[data-testid="start-game"]').disabled, null, 'the game can start');
    if (shots) await cem.page.screenshot({ path: `${shots}/lobby-three.png` });
    await cem.click('start-game');
    const [s] = await agree([ana, ben, cem]);
    assert.equal(s.points.length, 3);

    // Two of them leave: the third one has the room for themselves, and the link still works.
    for (const p of [ana, ben]) { await p.click('leave-room').catch(async () => { await p.click('menu'); await p.click('leave-room'); }); await p.click('confirm-leave'); }
    await cem.until(() => window.__mp.session.people.filter((p) => p && !p.left).length === 1, null, 'the others have left');
  },

  async 'four are enough: the fifth waits outside, and comes in when somebody leaves'(t) {
    const open = await lobby(t), four = [];
    for (const i of [0, 1, 2, 3]) four.push(await open(i));
    for (const p of four) await p.until(() => window.__mp.session.people.filter((x) => x?.connected).length === 4, null, 'four people');
    if (shots) await four[0].page.screenshot({ path: `${shots}/lobby-four.png` });
    const eva = await open(4);
    await eva.see('message');
    assert.match(await eva.text('message'), /This room is full/);
    await four[1].click('leave-room'); await four[1].click('confirm-leave');
    await eva.until(() => window.__mp.session.people.filter((x) => x?.connected).length === 4, null, 'the free seat');
    await four[0].until(() => window.__mp.session.people.some((x) => x?.name === 'Eva'), null, 'Eva');
  },

  async 'somebody from another browser: a place on the bench, and the seat of a player who is missing'(t) {
    const open = await lobby(t), people = [];
    for (const i of [0, 1, 2]) people.push(await open(i, i ? '&role=guest' : '&role=host&auto=_cards&seats=3&seed=5'));
    const [ana, ben, cem] = people;
    for (const p of people) await p.until(() => Boolean(window.__mp?.state), null, 'the game is on');
    const { hand } = await cem.state();
    const dia = await open(3); // nobody knows them, and nobody is missing yet
    await dia.see('bench');
    assert.equal(await dia.text('bench-next'), 'You are in the next one.');
    for (const p of [ben, cem]) await p.page.close({ runBeforeUnload: false });
    await dia.see('sit-1');
    if (shots) await dia.page.screenshot({ path: `${shots}/bench.png` });
    await dia.click('sit-2');
    await dia.until(() => window.__mp.session.match?.seat === 2, null, 'the seat of Cem');
    assert.deepEqual((await dia.state()).hand, hand);
    await ana.until(() => window.__mp.session.players[2].name === 'Dia', null, 'Dia on that seat');
  },

  async 'a full room and two of them are missing: who comes in says whose seat they take'(t) {
    const open = await lobby(t), people = [];
    for (const i of [0, 1, 2, 3]) people.push(await open(i, i ? '&role=guest' : '&role=host&auto=_cards&seats=4&seed=5'));
    for (const p of people) await p.until(() => Boolean(window.__mp?.state), null, 'the game is on');
    const { hand } = await people[3].state();
    for (const i of [1, 3]) await people[i].page.close({ runBeforeUnload: false });
    await people[0].see('partner-away');
    const eva = await open(4);
    await eva.see('take-3');
    if (shots) await eva.page.screenshot({ path: `${shots}/whose-seat.png` });
    assert.match(await eva.text('message'), /^Whose seat do you take\?\s+Ben\s+Dia/);
    await eva.click('take-3');
    await eva.until(() => window.__mp.session.match?.seat === 3, null, 'the seat of Dia');
    assert.deepEqual((await eva.state()).hand, hand);
    // The one it belonged to comes back: the others still play, so they sit and watch, or wait outside.
    const again = await open(3);
    await again.until(() => Boolean(window.__mp?.session) && /full|playing|seat/i.test(document.body.innerText), null, 'an answer for Dia');
  },

  async 'chat and reactions among four, each in the colour of who sent it'(t) {
    const g = await table(t, 4), [ana, ben, cem, dia] = g.all;
    await dia.click('chat'); await dia.id('chat-line').fill('Good luck'); await dia.page.locator('[data-testid="chat-line"]').press('Enter');
    for (const p of [ana, ben, cem]) await p.until(() => window.__mp.talk.unread === 1, null, 'one new message');
    await cem.click('chat');
    assert.match(await cem.text('chat-message'), /Dia\s+Good luck/);
    await ben.ask(() => window.__mp.talk.react('😛'));
    for (const p of g.all) await p.until(() => document.querySelectorAll('.float').length === 1, null, 'a reaction');
  },

  async 'four on a phone: everybody is in the bar, and all buttons can be reached'(t) {
    const g = await table(t, 4, { query: '&phone=1', width: 1500, height: 1330 });
    for (const p of g.all) {
      const out = await p.ask(() => {
        const width = innerWidth, bar = document.querySelector('.topbar');
        const tags = [...bar.querySelectorAll('[data-testid^="player-"]')], out = [...bar.querySelectorAll('button, [data-testid^="player-"]')].filter((n) => n.offsetParent).filter((n) => { const r = n.getBoundingClientRect(); return r.left < -0.5 || r.right > width + 0.5 || r.width < 20; });
        return { width, tags: tags.length, out: out.map((n) => n.dataset.testid ?? n.className), scroll: document.documentElement.scrollWidth };
      });
      assert.deepEqual(out, { width: 360, tags: 4, out: [], scroll: 360 });
    }
    await g.all[0].click('player-2');
    assert.deepEqual(await g.all[0].ask(() => [...document.querySelectorAll('[data-testid="who-is-who"] .who-list-name')].filter((n) => n.checkVisibility()).map((n) => n.textContent)), ['Ana', 'Ben', 'Cem', 'Dia'], 'whoever touches the flags reads the names');
  },

  async 'names of sixteen wide letters on a small phone: dots, but nothing is cut off'(t) {
    const names = ['A', 'B', 'C', 'D', 'E'].map((x) => 'W'.repeat(15) + x), open = await lobby(t, { width: 360, height: 640, names }), all = [];
    const look = async (where, ...people) => { for (const p of people) { await p.ask(still); const bad = await p.ask(cutNames); if (shots) await p.page.screenshot({ path: `${shots}/names ${where} ${p.name}.png` }); assert.deepEqual(bad, [], where); } };
    for (const i of [0, 1, 2]) { all.push(await open(i)); await all[i].see('my-seat'); }
    const [ana, ben, cem] = all;
    for (const p of all) await p.until(() => window.__mp.session.people.filter((x) => x?.connected).length === 3);
    await look('lobby', ana, cem);
    await ana.click('game-_cards');
    await ana.click('start-game');
    for (const p of all) await p.until(() => Boolean(window.__mp?.state), null, 'the game is on');
    await ana.page.locator('[data-testid="who"]').click();
    await look('game', ana, ben);
    const dia = await open(3);
    await dia.see('bench');
    await look('bench', dia, ana);
    await ben.click('chat'); await ana.click('chat');
    await ben.page.locator('.chat input, .chat textarea').first().fill('Hello'); await ben.page.keyboard.press('Enter');
    await ana.until(() => [...document.querySelectorAll('.chat *')].some((n) => n.textContent === 'Hello'));
    await look('chat', ana);
    await ana.click('chat'); await ben.click('chat');
    await ana.click('menu'); await ana.click('restart'); await ana.click('confirm-restart');
    await ben.see('ask');
    await look('question', ben, ana);
    await ben.click('ask-no');
    await cem.page.close();
    await ana.see('go-on', 30_000);
    await look('somebody is gone', ana, ben);
    await ana.click('go-on');
    const at = {}, end = Date.now() + 60_000;
    for (const p of [ana, ben]) at[await p.ask(() => window.__mp.session.seat)] = p;
    for (let s = await ana.state(); !s.over && Date.now() < end; s = await ana.state()) {
      const p = at[s.turn];
      if (!p || !await p.page.locator('.g-_cards .card:not(:disabled)').count()) { await pause(50); continue; }
      await p.page.locator('.g-_cards .card:not(:disabled)').first().click({ timeout: 8000 });
      await pause(80);
    }
    await ana.see('result');
    await look('result', ana, ben);
  },
};

// ---------------------------------------------------------------- running them

let failed = 0;
for (const [name, run] of onlyNamed(Object.entries(tests), filters)) {
  const t = { name: name.replace(/[^a-z]+/gi, '-').slice(0, 40), contexts: [], problems: [] }, from = Date.now();
  let error = null;
  try { await run(t); if (t.problems.length) error = new Error(t.problems.join('\n')); } catch (e) { error = e; }
  if (error && shots) for (const c of t.contexts) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `${shots}/FAIL-${t.name}-${i}.png` }).catch(() => {});
  for (const c of t.contexts) await c.close();
  console.log(`${error ? 'FAIL' : 'ok  '}  ${name}  (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  if (error) { failed++; console.log(`      ${(error.stack ?? String(error)).split('\n').slice(0, 14).join('\n      ')}`); for (const p of t.problems) console.log(`      ${p}`); }
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : '\nPASS  rooms of three and four');
process.exit(failed ? 1 : 0);
