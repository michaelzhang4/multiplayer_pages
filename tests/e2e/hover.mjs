// What moves under the mouse has to stay under it. A card that rises away from a pointer at its lower edge drops back,
// rises again, and trembles for as long as the mouse rests there. This finds every :hover rule that moves something, in the
// games and around them, and rests the mouse at the edges of what it applies to.
//   node tests/e2e/hover.mjs [game ...]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';
import { GAMES } from '../../js/games/registry.js';

const PER_RULE = 3;   // elements looked at for each rule
const REST_MS = 150;  // how long the mouse stays at each point, and as long again as the element takes to rise
const AWAY = [2, 450];

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer(0), base = `http://localhost:${server.address().port}/index.html`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const problems = [];

/** Runs in the page: puts what a :hover rule moves on this screen into window.__movers. `done` are rules that have been looked at. */
function find([most, done]) {
  const MOVES = ['transform', 'translate', 'rotate', 'scale', 'top', 'right', 'bottom', 'left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-bottom', 'width', 'height', 'position'];
  const list = (text) => { let depth = 0, from = 0; const out = []; for (let i = 0; i <= text.length; i++) { const c = text[i]; if (c === '(') depth++; else if (c === ')') depth--; else if (i === text.length || (c === ',' && !depth)) { out.push(text.slice(from, i).trim()); from = i + 1; } } return out; };
  const hovered = new Set();
  const read = (rules) => {
    for (const rule of rules) {
      if (rule.media && !matchMedia(rule.media.mediaText).matches) continue;
      if (rule.cssRules?.length) read(rule.cssRules);
      if (!rule.selectorText?.includes(':hover') || !MOVES.some((p) => rule.style.getPropertyValue(p))) continue;
      for (const one of list(rule.selectorText)) {
        const at = one.indexOf(':hover'), before = one.slice(0, at);
        if (at > 0 && before.split('(').length === before.split(')').length) hovered.add(before); // inside :has() it belongs to something else
      }
    }
  };
  for (const sheet of document.styleSheets) read(sheet.cssRules);
  window.__movers = [];
  for (const selector of hovered) {
    if (done.includes(selector)) continue;
    const all = [...document.querySelectorAll(selector)].filter((n) => n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && n.getBoundingClientRect().width > 0);
    const some = all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))]);
    for (const node of some) if (!window.__movers.some((m) => m.node === node)) window.__movers.push({ node, selector, name: `${selector} ${node.dataset.testid ?? ''}`.trim() });
  }
  return window.__movers.map(({ selector, name }) => ({ selector, name }));
}

/** Runs in the page, while the mouse is away: where the element rests, once it does. */
const place = (i) => new Promise((ok) => {
  const { node } = window.__movers[i], read = () => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  let last = '', same = 0, turns = 0;
  const look = () => {
    const now = read();
    same = String(now) === last ? same + 1 : 0; last = String(now);
    if (same < 4 && ++turns < 90) return requestAnimationFrame(look);
    window.__movers[i].rest = now;
    const [l, t, r, b] = now, w = r - l;
    const points = [['bottom', l + w / 2, b - 1], ['bottom left', l + w * 0.12, b - 1], ['bottom right', r - w * 0.12, b - 1], ['top', l + w / 2, t + 1], ['left', l + 1, (t + b) / 2], ['right', r - 1, (t + b) / 2]];
    ok(points.filter(([, x, y]) => node.contains(document.elementFromPoint(x, y)))); // the others lie under something
  };
  look();
});

/** Runs in the page, once the mouse has left: waits until the element is back in its place. */
const settle = (i) => new Promise((ok) => {
  const { node, rest } = window.__movers[i]; let turns = 0;
  const look = () => { const r = node.getBoundingClientRect(); if ([r.left, r.top, r.right, r.bottom].every((n, k) => Math.abs(n - rest[k]) < 0.05) || ++turns > 60) ok(); else requestAnimationFrame(look); };
  requestAnimationFrame(look);
});

/** Runs in the page, with the mouse at x, y: whether that point belongs to the element all the while it rises. */
const watch = ([i, x, y, ms]) => new Promise((ok) => {
  const { node } = window.__movers[i], slowest = Math.max(...getComputedStyle(node).transitionDuration.split(',').map(parseFloat)) * 1000, end = performance.now() + ms + slowest;
  let slipped = false;
  const look = () => {
    slipped ||= !node.contains(document.elementFromPoint(x, y));
    if (performance.now() < end) requestAnimationFrame(look); else ok(slipped || !node.matches(':hover'));
  };
  requestAnimationFrame(look);
});

async function probe(page, where, done, found = problems) {
  await page.bringToFront();
  await page.mouse.move(...AWAY);
  const movers = await page.evaluate(find, [PER_RULE, [...done]]);
  for (const [i, { selector, name }] of movers.entries()) {
    const points = await page.evaluate(place, i), bad = [];
    for (const [side, x, y] of points) {
      await page.mouse.move(x, y);
      if (await page.evaluate(watch, [i, x, y, REST_MS])) bad.push(side);
      await page.mouse.move(...AWAY);
      await page.evaluate(settle, i);
    }
    done.add(selector);
    if (bad.length) found.push(`${where}: "${name}" slips from under the mouse at its edge: ${bad.join(', ')}`);
  }
  return movers.length;
}

/** Both seats of a game, once it is on the screen. */
async function open(id) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), room = Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join(''), pages = [];
  for (const [role, cid, name] of [['host', 'A', 'Ana'], ['guest', 'B', 'Ben']]) {
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${id}: page error: ${e.message}`));
    await page.goto(`${base}?net=local&debug=1&auto=${id}&seed=7&role=${role}&cid=${cid}&name=${name}#r=${room}`);
    pages.push(page);
  }
  for (const page of pages) await page.waitForFunction(() => window.__mp?.state, null, { timeout: 20000 });
  await pages[0].waitForTimeout(1500);
  return { context, pages };
}
const act = (page, action) => page.evaluate((a) => window.__mp.api.dispatch(a), action);
const stateOf = (page) => page.evaluate(() => window.__mp.state);

/** What has to happen before everything that can be hovered is there. The start of a game is always looked at. */
const LATER = {
  async wordspies([ana, ben]) {
    for (const word of ['zigzag', 'umbrella', 'velvet', 'kangaroo']) { if ((await stateOf(ana)).phase === 'clue') await act(ana, { type: 'clue', word, count: 1 }); await ana.waitForTimeout(150); }
    assert.equal((await stateOf(ben)).phase, 'guess');
    await ben.waitForTimeout(1200);
  },
  async seven(pages) { // until somebody has to choose: then the names and the boxes of the others can be clicked
    for (let i = 0; i < 300; i++) {
      const s = await stateOf(pages[0]), { n } = s.last;
      if (s.ask) break;
      await act(pages[s.turn ?? 0], { type: s.phase === 'pause' ? 'next' : 'card', n });
      for (const page of pages) await page.waitForFunction((n) => window.__mp.state.last.n > n, n);
    }
    assert.ok((await stateOf(pages[0])).ask);
    await pages[0].waitForTimeout(6000); // everything that has happened is shown
  },
  async monsters(pages) {
    for (let s = await stateOf(pages[0]); s.phase === 'pick'; s = await stateOf(pages[0])) {
      const taken = s.players.flatMap((p) => p.team.map((m) => m.id));
      await act(pages[s.turn], { type: 'pick', id: s.offer.find((id) => !taken.includes(id)) });
      await pages[0].waitForTimeout(250);
    }
    await pages[0].waitForTimeout(3500);
  },
};

const jobs = onlyNamed(GAMES.map((g) => [g.id, g]), wanted, { whole: true }).map(([id]) => async () => {
  const { context, pages } = await open(id);
  const done = new Set();
  let seen = 0;
  for (const scene of [null, LATER[id]]) {
    if (scene === undefined) continue;
    if (scene) await scene(pages);
    for (const page of pages) seen += await probe(page, id, done);
  }
  await context.close();
  return `${id}: ${seen}`;
});
if (!wanted.length) {
  jobs.push(async () => { // the page around the games
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}?net=local`);
    await page.waitForTimeout(800);
    const done = new Set(), seen = await probe(page, 'home', done), caught = [];
    await page.evaluate(() => { // and a button that does tremble, to see that this would be noticed
      [...document.styleSheets].find((s) => s.cssRules.length).insertRule('.trembles:hover { translate: 0 -5px; }');
      document.body.append(Object.assign(document.createElement('button'), { className: 'trembles', textContent: 'trembles', style: 'position: fixed; z-index: 99; left: 300px; top: 300px; transition: translate .15s' }));
    });
    await probe(page, 'home', done, caught);
    if (!caught.some((c) => c.includes('trembles'))) problems.push('this check does not notice a button that trembles');
    await page.close();
    return `home: ${seen}`;
  });
}

const seen = [];
await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) { const job = jobs.shift(); try { seen.push(await job()); } catch (err) { problems.push(err.stack ?? String(err)); } } }));
await browser.close();
server.close();
console.log(`Things that move under the mouse: ${seen.join(', ')}`);
for (const problem of problems) console.log(`FAIL  ${problem}`);
console.log(problems.length ? `\n${problems.length} problems` : 'PASS  nothing slips from under the mouse');
process.exit(problems.length ? 1 : 0);
