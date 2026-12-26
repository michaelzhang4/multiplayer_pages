// Rooms of one, three and four on one computer: whole games, also against bots, and people who close their page, come back, come too late or leave for good.
//   node tests/e2e/rooms.mjs [name-filter ...] [--shots=dir] [--headed]     exits 1 if anything fails
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { GAMES } from '../../js/games/registry.js';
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

/** Somebody opens the site, and not a link. `friend(seat)`: somebody else opens the link of the room in which they are, perhaps without a name. */
async function visitor(t, width, height) {
  const c = await context(t, width, height), open = async (seat, rest, name = PEOPLE[seat][1]) => {
    const page = await c.newPage();
    listen(t, page, PEOPLE[seat][1]);
    await page.goto(`${base}/index.html?net=local&debug=1&name=${name}${rest}`);
    return person(seat, () => page);
  };
  let link = '';
  const p = await open(0, ''), hash = async () => { if (!p.page.isClosed()) link = await p.ask(() => location.hash); return link; };
  return Object.assign(p, { friend: async (seat, name) => open(seat, `&cid=${PEOPLE[seat][0]}${await hash()}`, name), again: async () => { await hash(); await p.page.close(); return open(0, link); } });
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
/** They press a button, then something else changes on their page, and only then do they let go. That is a click all the same. `position`: where in the button, if not in the middle. */
async function holds(p, testid, change, position) {
  await p.id(testid).evaluate((n) => { window.__clicks = 0; n.addEventListener('click', () => { window.__clicks++; }, { once: true }); });
  await p.id(testid).hover({ position });
  await p.page.mouse.down();
  await change();
  await pause(150);
  await p.page.mouse.up();
  assert.equal(await p.ask(() => window.__clicks), 1, `${p.name} has pressed "${testid}"`);
}
/** `p` is called something else now, and `others` see it. */
async function renamed(p, name, ...others) {
  const place = await p.ask((x) => { const s = window.__mp.session, { color, flag } = s.people[s.place]; s.setProfile({ name: x, color, flag }); return s.place; }, name);
  for (const q of others) await q.until(([i, x]) => window.__mp.session.people[i]?.name === x, [place, name], `the name ${name}`);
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

/** With bots, who move by themselves: these people play whenever it is their turn, until `done(state)`. */
async function playOn(people, done, what, timeout = 90_000) {
  for (const end = Date.now() + timeout; ; await pause(40)) {
    const s = await people[0].state();
    if (s && done(s)) return s;
    if (Date.now() > end) assert.fail(`it never came to this: ${what}\n${JSON.stringify(s)}`);
    for (const p of people) if (await p.ask(() => Boolean(document.querySelector('.g-_cards .card:not(:disabled)'))).catch(() => false)) await p.page.locator('.g-_cards .card:not(:disabled)').first().click({ timeout: 8000 }).catch(() => {}); // a tab in the background may have one frame per second
  }
}
/** High Card with so many bots, from the lobby. @returns who sits there: name, colour, is it a bot */
async function withBots(p, n) {
  await p.click('game-_cards');
  await p.click(`opt-bots-${n}`);
  await p.until((k) => document.querySelector(`[data-testid="opt-bots-${k}"]`)?.getAttribute('aria-pressed') === 'true' && !document.querySelector('[data-testid="start-game"]').disabled, n, 'the game can start');
  await p.click('start-game');
  await p.until(() => Boolean(window.__mp?.state), null, 'the game is on');
  return seated(p);
}
/** From now on this person plays one of the real games by the rules of its bot. `window.__own` counts their moves. */
const thinks = (p, game) => p.ask(async (id) => {
  const brain = (await import(new URL(`js/games/${id}/bot.js`, location.href).href)).default;
  let seen = null, timer = 0;
  window.__own = 0;
  setInterval(() => {
    const { state, session, api } = window.__mp;
    if (!state || state === seen || session.match.over) return;
    clearTimeout(timer);
    seen = state;
    const plan = state.tally ? { action: { type: 'next', n: state.last.n }, after: 0 } : brain(structuredClone(state), session.seat, { random: Math.random, options: session.match.options, now: api.now(), since: api.now() });
    if (plan) timer = setTimeout(() => { window.__own++; api.dispatch(plan.action); }, plan.after);
  }, 50);
}, game);
const seated = (p) => p.ask(() => window.__mp.api.players.map(({ name, color, bot }) => ({ name, color, bot })));
const visible = (p) => p.ask(() => [...document.querySelectorAll('[data-testid]')].filter((n) => n.checkVisibility()).map((n) => n.dataset.testid));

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

  async 'alone against three bots, from the start page to the end: nothing asks for anybody else, the closed page comes back to the match, and the next one begins at once'(t) {
    let ana = await visitor(t);
    await ana.click('play-alone');
    await ana.see('game-_cards');
    const there = await visible(ana), games = there.filter((id) => id.startsWith('game-')).map((id) => id.slice(5));
    for (const id of ['invite-link', 'other-seats', 'my-seat', 'chat', 'react']) assert.ok(!there.includes(id), `${id} is there`);
    assert.deepEqual(games.sort(), GAMES.filter((g) => g.id !== '_template' && (g.bots || g.players?.[0] === 1)).map((g) => g.id).sort(), 'the games that one person can play');
    if (shots) await ana.page.screenshot({ path: `${shots}/alone.png` });
    assert.ok(!(await visible(ana)).includes('opt-bots-0'), 'nobody plays High Card without anybody');
    const all = await withBots(ana, 3);
    assert.deepEqual(all.map((p) => p.bot), [false, true, true, true]);
    for (const k of ['name', 'color']) assert.equal(new Set(all.map((p) => p[k])).size, 4, JSON.stringify(all));
    // How long the bots take, by the clock of the page itself.
    await ana.ask(() => {
      const { session } = window.__mp;
      let { n } = session.state.last, at = performance.now();
      window.__pauses = [];
      session.on('state', (s) => { if (s.last.n === n) return; if (session.players[s.last.seat].bot) window.__pauses.push(Math.round(performance.now() - at)); n = s.last.n; at = performance.now(); });
    });
    await playOn([ana], (s) => s.last.n >= 6, 'six cards');
    const pauses = await ana.ask(() => window.__pauses);
    assert.ok(pauses.length >= 3 && pauses.every((ms) => ms > 800), `one can follow what they do: ${pauses} ms`);

    const [before, id] = await ana.ask(() => [window.__mp.state.last.n, window.__mp.session.match.id]);
    ana = await ana.again();
    await ana.until(() => Boolean(window.__mp?.state), null, 'the match is still there');
    assert.deepEqual(await ana.ask((n) => [window.__mp.session.match.id, window.__mp.state.last.n >= n], before), [id, true]);
    assert.deepEqual(await seated(ana), all);
    await playOn([ana], (s) => s.over, 'the end');
    assert.ok(all.some((p) => p.name), await ana.text('result-title'));
    await ana.click('play-again');
    await ana.until((old) => window.__mp.session.match?.id !== old && Boolean(window.__mp.state), id, 'the next match');
    assert.deepEqual(await seated(ana), all, 'against the same ones');
    await ana.click('to-lobby'); await ana.click('confirm-lobby');
    await ana.see('opt-bots-3');
    assert.equal(await ana.id('opt-bots-3').getAttribute('aria-pressed'), 'true');
    assert.equal((await ana.text('leave-room')).trim(), 'Leave');
    await ana.click('leave-room'); // nothing is running, so nothing is asked
    await ana.see('play-alone');
  },

  async 'alone, and nobody out there answers: the game begins at once, nothing complains, and it goes on when there is no internet at all'(t) {
    const c = await context(t), page = await c.newPage(), ana = person(0, () => page), quiet = async () => assert.doesNotMatch(await ana.ask(() => document.body.innerText), /connect|internet|server/i);
    await c.routeWebSocket(/.*/, (ws) => ws.close());
    await c.route((url) => url.hostname !== 'localhost', (r) => r.abort());
    listen(t, page, 'Ana');
    await page.goto(`${base}/index.html?debug=1&name=Ana`); // the real net, not net=local
    await ana.click('play-alone');
    await withBots(ana, 3);
    await playOn([ana], (s) => s.last.n >= 6, 'six cards');
    await ana.until(() => window.__mp.session.status.phase === 'failed', null, 'it has tried everything', 60_000);
    await quiet();
    await c.setOffline(true);
    await playOn([ana], (s) => s.over, 'the end');
    await ana.click('play-again');
    await ana.until(() => window.__mp.state?.over === false && window.__mp.api.round === 2, null, 'the next one');
    await playOn([ana], (s) => s.last.n >= 5, 'five cards of the next one');
    await quiet();
  },

  async 'a friend opens the link while somebody plays against bots: they watch, take the seat of a bot, and it is a room of two'(t) {
    const ana = await visitor(t);
    await ana.click('play-alone');
    const all = await withBots(ana, 2);
    await playOn([ana], (s) => s.last.n >= 2, 'two cards');
    const ben = await ana.friend(1);
    await ben.see('bench');
    assert.match(await ben.text('bench'), new RegExp(`Ana is playing High Card\\s+Ana\\s+${all[1].name}\\s+Take this seat\\s+${all[2].name}\\s+Take this seat`));
    if (shots) await ben.page.screenshot({ path: `${shots}/bench-bots.png` });
    await ben.click('sit-1');
    await ben.until(() => window.__mp.session.match?.seat === 1 && Boolean(window.__mp.state), null, 'the seat of the first bot');
    await ana.until(() => window.__mp.api.players[1].name === 'Ben', null, 'Ben on that seat');
    assert.deepEqual((await seated(ana)).map((p) => [p.name, p.bot]), [['Ana', false], ['Ben', false], [all[2].name, true]]);
    await ana.see('chat');
    await playOn([ana, ben], (s) => s.over, 'the end');
    const titles = await Promise.all([ana, ben].map((p) => p.text('result-title')));
    assert.equal(titles[0], titles[1]);
    await ben.click('to-lobby');
    for (const p of [ana, ben]) { await p.see('other-seats'); assert.equal((await p.text('leave-room')).trim(), 'Leave room'); }
    assert.equal(await ana.id('opt-bots-1').getAttribute('aria-pressed'), 'true', 'three at the table, as before');
  },

  async 'two come in while somebody plays against bots. One takes the seat of a bot, and the other one on the bench reads that two are playing now'(t) {
    const ana = await visitor(t);
    await ana.click('play-alone');
    await withBots(ana, 2);
    const cem = await ana.friend(2);
    await cem.see('bench');
    assert.deepEqual([await cem.text('i-play'), /Ana is playing High Card/.test(await cem.text('bench'))], ['I am Ana', true]);
    await ana.page.close();
    const ben = await ana.friend(1);
    await ben.click('sit-1');
    await cem.until(() => document.querySelector('[data-testid="i-play"]')?.textContent === 'I am one of them', null, 'the button for two');
    assert.match(await cem.text('bench'), /They are playing High Card/);
  },

  async 'a friend takes the seat of a bot and leaves again: the game goes on with the other bot, nothing waits for them, and the words are those of a room'(t) {
    const ana = await visitor(t), word = () => ana.id('leave-room').getAttribute('aria-label');
    await ana.click('play-alone');
    await withBots(ana, 2);
    assert.equal(await word(), 'Leave');
    const ben = await ana.friend(1);
    await ben.click('sit-1');
    await ana.until(() => window.__mp.api.players[1].name === 'Ben', null, 'Ben on that seat');
    assert.equal(await word(), 'Leave room');
    await leave(ben);
    await ana.until(() => window.__mp.api.players[1].passed && window.__mp.session.status.phase !== 'connected', null, 'it goes on without Ben');
    await playOn([ana], (s) => s.over, 'the end');
    assert.equal(await ana.id('connection').isVisible(), false);
    await ana.click('to-lobby');
    await ana.see('invite-link');
    await ana.page.close();
    const back = await ana.friend(1); // alone in the room now, and the first colour is still that of Ana
    await back.until(() => window.__mp.session.place === 1, null, 'their place');
    const [flag, lamp] = await back.ask(() => [document.querySelector('[data-testid="profile-look"]').dataset.shows.split(' ').pop(), document.documentElement.style.getPropertyValue('--me')]);
    assert.equal(flag, lamp);
  },

  async 'friends without a name open the link in the middle: they can say one on the bench, and need not. The bar has the link while there is a free place'(t) {
    const ana = await visitor(t);
    await ana.click('play-alone');
    await withBots(ana, 2);
    await ana.click('invite');
    assert.equal(await ana.ask(() => window.__copied), `${base}/index.html${await ana.ask(() => location.hash)}`);
    await reads(ana, 'Link copied. Send it to whoever should play.');
    const called = (place, name) => ana.until(([i, x]) => window.__mp.session.people[i]?.name === x, [place, name], `${name} on place ${place}`);
    const ben = await ana.friend(1, '');
    await ben.see('bench');
    await called(1, 'Player 2');
    await ben.id('profile-name').fill('Ben');
    await ben.id('sit-1').hover(); await ben.page.mouse.down(); // the name goes out while they press the button for a seat
    await called(1, 'Ben');
    await pause(200);
    await ben.page.mouse.up();
    await ana.until(() => window.__mp.api.players[1].name === 'Ben', null, 'Ben on the seat of the first bot');
    assert.ok(await ben.ask(() => { const { people, place } = window.__mp.session; return JSON.parse(localStorage.getItem('mp:profile')).color === people[place].color; }), 'the name is kept together with the colour they have here');
    const cem = await ana.friend(2, '');
    await cem.click('sit-2');
    await ana.until(() => window.__mp.api.players[2].name === 'Player 3', null, 'somebody without a name on the other one');
    await ana.see('invite');
    await ana.friend(3);
    await called(3, 'Dia');
    await ana.unseen('invite');
  },

  async 'the others begin their next match while a friend on the bench is typing a name: the field stays, with what is in it'(t) {
    const open = await lobby(t, { names: ['Ana', 'Ben', ''] }), ana = await open(0), ben = await open(1);
    await ana.until(() => window.__mp.session.partnerOnline, null, 'Ben');
    await ana.click('game-_template');
    await ana.click('start-game');
    await ben.see('restart');
    const cem = await open(2), match = () => cem.ask(() => window.__mp.session.match?.id);
    await cem.see('bench');
    const first = await match();
    await cem.id('profile-name').pressSequentially('Ce');
    await ana.click('restart'); await ana.click('confirm-restart'); await ben.click('ask-yes');
    await cem.until((id) => window.__mp.session.match?.id !== id && document.querySelector('[data-testid="bench"]'), first, 'the next match');
    await cem.page.keyboard.type('m');
    await ana.until(() => window.__mp.session.people[2]?.name === 'Cem', null, 'the whole name');
  },

  async 'two have played and a third one was on the bench: "Play again" is for all three, then one leaves and it is for two. Nothing complains'(t) {
    const open = await lobby(t), ana = await open(0), ben = await open(1);
    await ana.until(() => window.__mp.session.partnerOnline, null, 'Ben');
    await ana.click('game-_cards');
    await ana.click('start-game');
    await ben.until(() => Boolean(window.__mp?.state), null, 'the game is on');
    const cem = await open(2);
    await cem.see('bench');
    await playOn([ana, ben], (s) => s.over, 'the end');
    await ana.click('play-again');
    for (const p of [ana, ben, cem]) await p.until(() => window.__mp.state?.over === false && window.__mp.api.players.length === 3, null, 'the next one');
    await leave(cem);
    await playOn([ana, ben], (s) => s.over, 'the end of that one');
    await ben.click('play-again');
    for (const p of [ana, ben]) await p.until(() => window.__mp.state?.over === false && window.__mp.api.players.length === 2, null, 'one for two');
  },

  async 'a button that somebody is pressing stays the same one while somebody comes in, says another name or moves: in the lobby, in the bar, on the bench'(t) {
    const open = await lobby(t), ana = await open(0), offer = async () => (await visible(ana)).filter((x) => x.startsWith('opt-bots-')).map((x) => x.at(-1)).join(' ');
    const comes = async (seat) => { const p = await open(seat); await ana.until((name) => window.__mp.session.people.some((x) => x?.name === name && x.connected), p.name, p.name); return p; };
    await ana.click('game-_cards');
    await ana.see('opt-bots-3');
    assert.equal(await offer(), '1 2 3');
    const ben = await comes(1);
    assert.equal(await offer(), '0 1 2');
    let cem = null;
    await holds(ana, 'opt-bots-1', async () => { cem = await comes(2); }, { x: 17, y: 34 }); // with three people the row stands 24 px lower
    assert.deepEqual([await offer(), await ana.ask(() => window.__mp.session.bots('_cards').n)], ['0 1', 1]);
    await leave(cem);
    await ana.until(() => window.__mp.session.bots('_cards').n === 2, null, 'two bots, so that there are four again');
    await holds(ana, 'copy-link-more', () => renamed(ben, 'Benno', ana));
    await reads(ana, 'Link copied. Send it to whoever should play.');
    await holds(ana, 'start-game', () => renamed(ben, 'Ben', ana));
    for (const p of [ana, ben]) await p.until(() => Boolean(window.__mp?.state) && window.__mp.api.players.length === 4, null, 'the game is on');
    await holds(ana, 'leave-room', async () => { cem = await comes(2); });
    await ana.page.getByRole('button', { name: 'Stay' }).click();
    await holds(ana, 'invite', () => renamed(cem, 'Cemal', ana));
    const { n } = (await ana.state()).last;
    await holds(ana, 'who', async () => {
      for (const p of [ana, ben]) await p.ask(() => { const { api, state } = window.__mp; if (state.turn === api.seat) api.dispatch({ type: 'play', card: state.hand[0] }); }); // otherwise the bot plays
      await ana.until((x) => window.__mp.state.last.n > x, n, 'a card');
    }, { x: 45, y: 17 }); // on a name
    await holds(cem, 'i-play', () => renamed(ben, 'Benno', cem));
    await cem.page.getByRole('button', { name: 'Cancel' }).click();
    await holds(cem, 'sit-2', () => renamed(ben, 'Ben', cem));
    await cem.until(() => window.__mp.session.match?.seat === 2, null, 'the seat of the bot');
    const dia = await open(3);
    await ben.page.close({ runBeforeUnload: false });
    await ana.see('go-on', 30_000);
    await holds(ana, 'banner-copy', () => renamed(dia, 'Diana', ana));
    await holds(ana, 'go-on', () => renamed(dia, 'Dia', ana));
    await ana.until(() => window.__mp.api.players.some((p) => p.passed), null, 'it goes on without Ben');
  },

  async 'ordinary names on a phone stand there whole, beside the hearts of Minesweeper'(t) {
    for (const width of [360, 390]) {
      const open = await lobby(t, { width, height: 640, names: ['Christoph', 'Alexander'] }), all = [await open(0, '&role=host&auto=minesweeper&seats=2&seed=5'), await open(1, '&role=guest')];
      for (const p of all) {
        await p.until(() => document.querySelectorAll('.tag .tag-mark').length === 2, null, 'both hearts');
        const cut = await p.ask(() => {
          const end = document.querySelector('[data-testid="react"]').getBoundingClientRect().left, inside = (n, box) => { const a = n.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.width > 0 && a.left >= b.left && a.right <= b.right && a.bottom <= b.bottom; };
          return [...document.querySelectorAll('.tag')].filter((tag) => { const name = tag.querySelector('.tag-name'); return name.scrollWidth > name.clientWidth || !inside(name, tag) || !inside(tag.querySelector('.tag-mark'), tag) || tag.getBoundingClientRect().right > end; }).map((tag) => tag.textContent);
        });
        assert.deepEqual(cut, [], `${p.name} at ${width}`);
      }
      for (const p of all) await p.page.close();
    }
  },

  async 'the games for two as they are, alone against a bot: it moves, also after a refresh in the middle, and it stops when a friend takes its seat'(t) {
    await Promise.all(['metals', 'monsters'].map(async (game) => {
      const ana = await visitor(t), n = () => ana.ask(() => window.__mp.state.last.n), moves = async (k) => { const from = await n(); await ana.until(([a, b]) => window.__mp.state.last.n - a - window.__own >= b, [from, k], `${k} moves of the bot in ${game}`, 90_000); };
      await ana.click('play-alone');
      await ana.click(`game-${game}`);
      await ana.until(() => document.querySelector('[data-testid="start-game"]').innerText === 'Play against a bot', null, 'the button');
      await ana.click('start-game');
      await ana.until(() => Boolean(window.__mp.state), null, 'the game is on');
      await thinks(ana, game);
      await moves(3);
      const before = await n(), id = await ana.ask(() => window.__mp.session.match.id);
      await ana.page.reload();
      await ana.until((x) => window.__mp?.state && window.__mp.session.match.id === x, id, 'the same game after the refresh');
      assert.ok(await n() >= before);
      await thinks(ana, game);
      await moves(2);
      const ben = await ana.friend(1);
      await ben.click('sit-1');
      for (const p of [ana, ben]) await p.until(() => window.__mp?.state && window.__mp.api.players.every((x) => !x.bot), null, 'two people');
      await ana.until(() => window.__mp.state.turn === 1, null, 'the turn of Ben', 90_000);
      await pause(500);
      const there = await n();
      await pause(5000);
      assert.deepEqual([await n(), await ben.ask(() => window.__mp.state.last.n)], [there, there], `${game}: nobody plays for Ben`);
      await ben.page.close();
      await ana.page.close();
    }));
  },

  async 'two people and two bots: whoever runs the room closes the page, and the bots go on with the other one'(t) {
    const open = await lobby(t), people = [await open(0), await open(1)], [ana, ben] = people;
    for (const p of people) await p.until(() => window.__mp.session.partnerOnline, null, 'both are here');
    assert.deepEqual((await withBots(ana, 2)).map((p) => p.bot), [false, false, true, true]);
    await ben.until(() => Boolean(window.__mp?.state), null, 'the game is on');
    assert.deepEqual(await seated(ben), await seated(ana));
    await playOn(people, (s) => s.last.n >= 5, 'five cards');
    const k = await ana.ask(() => window.__mp.session.isHost) ? 0 : 1, gone = people[k], rest = people[1 - k], bots = [2, 3];
    const { hand } = await gone.state(), seat = await gone.ask(() => window.__mp.session.match.seat);
    await gone.page.close({ runBeforeUnload: false });
    await rest.see('partner-away');
    assert.match(await rest.text('partner-away'), new RegExp(`^${gone.name} is not connected`));
    await playOn([rest], (s) => s.turn === seat && !s.over, 'it is the turn of whoever is gone');
    await rest.see('go-on', 30_000);
    assert.equal(await rest.text('go-on'), `Go on without ${gone.name}`);
    await rest.click('go-on');
    const left = (await rest.state()).left.filter((_, i) => bots.includes(i)).join();
    await playOn([rest], (s) => s.left.filter((_, i) => bots.includes(i)).join() !== left, 'a bot plays a card');
    const back = await open(k);
    await back.until((mine) => window.__mp?.session.match?.seat === mine && Boolean(window.__mp.state), seat, 'their seat');
    assert.deepEqual((await back.state()).hand, hand, 'and their cards');
    await playOn([rest, back], (s) => s.over, 'the end');
    for (const p of [rest, back]) await p.see('result-title');
  },

  async 'alone on a small phone: every button is in the window, from the start page to the result, and on the bench of a friend'(t) {
    const ana = await visitor(t, 360, 640);
    const fits = async (p, what, ...ids) => {
      await p.ask(still);
      const out = await p.ask((list) => [document.documentElement.scrollWidth, ...list.filter((id) => { const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); return !r?.width || r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5; })], ids);
      if (shots) await p.page.screenshot({ path: `${shots}/phone ${what}.png` });
      assert.deepEqual(out, [360], what);
    };
    await fits(ana, 'start page', 'create-room', 'play-alone');
    await ana.click('play-alone');
    await ana.see('start-game');
    await ana.until(() => !document.querySelector('[data-testid="start-game"]').disabled, null, 'the first game is there');
    await fits(ana, 'lobby', 'start-game', 'how-to-play', 'leave-room', 'invite');
    await withBots(ana, 3);
    await fits(ana, 'match', 'player-0', 'player-1', 'player-2', 'player-3', 'menu');
    const ben = await ana.friend(1, '');
    await ben.see('bench');
    await fits(ben, 'bench', 'sit-1', 'sit-2', 'sit-3', 'profile-name', 'how-to-play', 'leave-room');
    await ben.page.close();
    await playOn([ana], (s) => s.over, 'the end');
    await ana.see('play-again');
    await fits(ana, 'result', 'play-again');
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
    const g = await table(t, 3), hosts = async (people) => (await Promise.all(people.map((p) => p.ask(() => window.__mp.session.isHost)))).flatMap((x, i) => (x ? [i] : []));
    const [s] = await agree(g.all), [runs] = await hosts(g.all), rest = g.all.filter((_, i) => i !== runs); // most of the time it is Ana, but the pages of the others may load faster
    assert.equal(s.turn, 0);
    for (let i = 0; i <= runs; i++) await move(g.all); // whoever runs it has just played
    await g.close(runs);
    for (let i = runs + 1; i < 3; i++) await move(rest); // the round is over: everybody has played
    await rest[0].see('partner-away');
    assert.equal((await hosts(rest)).length, 1);
    await g.open(runs);
    const [now] = await agree(g.all, 'one state again');
    assert.equal(now.last.n, 3);
    await moves(g.all, 5);
    await g.all[runs].unseen('partner-away');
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
    assert.match(await cem.text('game-_cards'), /1–4 players/, 'one can play it against bots');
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
    await g.all[0].click('who');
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
console.log(failed ? `\n${failed} failed` : '\nPASS  rooms of one, three and four');
process.exit(failed ? 1 : 0);
