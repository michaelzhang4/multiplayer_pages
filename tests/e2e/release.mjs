// Just after a release, with a real browser cache: GitHub Pages lets a browser keep every file for ten minutes, so old files meet new ones. See js/start.js and js/core/shell/fresh.js.
//   node tests/e2e/release.mjs [name-filter ...] [--webkit]     local transport, so nothing leaves this computer
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { chromium, webkit } from 'playwright';
import { onlyNamed } from './named.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.wav': 'audio/wav' };
const ROOT = new URL('../../', import.meta.url), kind = process.argv.includes('--webkit') ? webkit : chromium;
const NEW = Number(/PROTOCOL = (\d+)/.exec(await readFile(new URL('js/config.js', ROOT), 'utf8'))[1]);

/** What the version before had in some of the files. One of them does not fit to the rest of today. */
const BEFORE = {
  'js/config.js': (s) => s.replace(/PROTOCOL = \d+/, `PROTOCOL = ${NEW - 1}`),
  'js/core/copy.js': (s) => s.replace('export function createShelf', 'export function createDrawer'),
  'js/games/_cards/index.js': (s) => `window.oldGame = true;\n${s}`,
  'js/games/_cards/logic.js': (s) => `window.oldRules = true;\n${s}`,
  'js/start.js': (s) => `window.oldStart = true;\n${s}`,
};

// GitHub's server. `old`: these files are still those of the version before. `stale`: the browser has had them for ten minutes. `silent`: no answer. `refused`: 503.
// They also hear whether somebody asks past the cache, as start.js does.
const calm = { old: () => false, stale: () => false, silent: () => false, refused: () => false, wait: () => 0 };
let github = { ...calm }, asked = [];
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html', now = github, past = req.headers['cache-control'] === 'no-cache';
  if (path === 'keep.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'] }); res.end(`<!DOCTYPE html><script type="module" src="${now.keeps}"></script>`); return; }
  asked.push(path);
  if (now.silent(path, past)) return;
  if (now.refused(path)) { res.writeHead(503); res.end(); return; }
  await new Promise((ok) => { setTimeout(ok, now.wait(path, past)); });
  try {
    let body = await readFile(new URL(path, ROOT));
    if (now.old(path) && BEFORE[path]) body = Buffer.from(BEFORE[path](String(body)));
    const tag = `"${body.length}-${body.reduce((h, b) => (h * 31 + b) | 0, 7)}"`, head = { ETag: tag, 'Cache-Control': 'max-age=600', Age: now.stale(path) ? '600' : '0' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); res.end(); return; }
    res.writeHead(200, { ...head, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
const origin = `http://127.0.0.1:${server.address().port}`, site = `${origin}/index.html?net=local&debug=1&name=Ana`;

const browser = await kind.launch(kind === chromium ? { channel: 'chrome' } : {});
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const until = async (ready, what, ms = 10000) => { for (const end = Date.now() + ms; !ready(); await pause(20)) assert.ok(Date.now() < end, what); };
const isStart = (p) => /^js\/start\.js$|\/fresh\.js$/.test(p); // these two did not exist before
const WORKS = (p) => p !== 'js/core/copy.js'; // the version before as it was, all of it
const START = '[data-testid="create-room"]', CARDS = '[data-testid="game-_cards"]';

let last = null; // the page of the scenario that runs, to tell what it shows if that fails
/**
 * A browser that has had the site open before the release. `before`: the server at that time, `during`: what somebody did there.
 * `keeps`: it has not had the site open, but this one old file is in its cache, and the release has happened already.
 */
async function visitor({ before = {}, during = null, blocked = false, address = site, keeps = '' } = {}) {
  github = { ...calm, ...before };
  const context = await browser.newContext(), page = last = await context.newPage(), problems = [];
  if (blocked) {
    await context.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
    });
  }
  const p = {
    page, problems, loads: 0,
    /** The release happens, and they press refresh. */
    async refresh(after = {}) { github = { ...calm, ...after }; asked = []; problems.length = 0; p.loads = 0; await page.reload({ waitUntil: 'commit' }); },
    /** It has been loaded so often, and it stays with that. */
    async loaded(times, what) { await pause(1500); assert.equal(p.loads, times, what); },
    version: () => page.evaluate(async () => (await import(new URL('js/config.js', location.href).href)).PROTOCOL),
    close: () => context.close(),
  };
  page.on('pageerror', (e) => problems.push(e.message));
  if (keeps) {
    github = { ...calm, keeps, old: (f) => f === keeps };
    await page.goto(`${origin}/keep.html`);
    github = { ...calm, ...before };
  }
  page.on('load', () => { p.loads++; });
  await page.goto(address, { waitUntil: 'commit' });
  if (keeps) return p;
  await page.locator('#app > *').first().waitFor({ timeout: 15000 });
  await during?.(page);
  await pause(600); // until everything has come, and start.js has asked
  return p;
}

const checks = {
  async 'an ordinary start: on the start page one small question to the server, in a room none, and nothing else happens'() {
    const p = await visitor();
    assert.equal(asked.filter((x) => x === 'js/config.js').length, 2, 'the page itself needs it, and start.js asks once');
    await p.refresh();
    await p.page.locator(START).waitFor();
    await p.loaded(1);
    assert.deepEqual(asked.filter((x) => x.endsWith('.js')), ['js/config.js'], 'everything else comes out of the cache');
    await p.close();
    const r = await visitor({ address: `${site}#r=ordinarystart` });
    await r.refresh();
    await r.page.locator(CARDS).waitFor();
    await r.loaded(1);
    assert.ok(!asked.includes('js/config.js'), asked.join(' '));
    assert.deepEqual([...p.problems, ...r.problems], []);
    await r.close();
  },

  async 'one old file does not fit to the new ones, and the page would stay empty: it starts again by itself, once'() {
    for (const address of [site, `${site}#r=mixedfiles`]) {
      const p = await visitor({ address, keeps: 'js/core/copy.js' });
      await p.page.locator(address === site ? START : CARDS).waitFor({ timeout: 10000 });
      await p.loaded(2, 'the empty page, and once again');
      assert.ok(p.problems.length === 1 && /createShelf/.test(p.problems[0]), `it was empty first: ${p.problems}`);
      await p.close();
    }
  },

  async 'if that does not help it says so, and does not go round in circles. The button works as soon as the server does'() {
    const old = (f) => f === 'js/core/copy.js', p = await visitor({ keeps: 'js/core/copy.js', before: { old } }), message = p.page.getByText('The page could not start'), button = p.page.getByTestId('retry');
    await message.waitFor({ timeout: 10000 });
    await p.loaded(2);
    await p.refresh({ old });
    await message.waitFor({ timeout: 10000 });
    await p.loaded(1, 'by hand, and not once more by itself');
    await button.click();
    await until(() => p.loads === 2, 'the button starts it again');
    await message.waitFor({ timeout: 10000 });
    await p.loaded(2);
    github = { ...calm };
    await button.click();
    await p.page.locator(START).waitFor({ timeout: 10000 });
    await p.close();
  },

  async 'the server refuses a file for a moment: the page starts a little later'() {
    const p = await visitor({ before: { stale: () => true } });
    let times = 0;
    await p.refresh({ refused: (f) => f === 'js/core/session.js' && ++times < 2 });
    await p.page.locator(START).waitFor({ timeout: 10000 });
    assert.ok(p.loads <= 2, `${p.loads}`);
    await p.close();
  },

  async 'everything is old: a moment after the refresh the new version is there, also if start.js itself is an old one'() {
    for (const [what, stale] of [['start.js is new', isStart], ['all of it is old', () => false]]) {
      const p = await visitor({ before: { old: WORKS, stale } });
      assert.equal(await p.version(), NEW - 1, what);
      await p.refresh();
      await until(() => p.loads === 2, what);
      await p.page.locator(START).waitFor();
      await p.loaded(2, what);
      assert.deepEqual([await p.version(), await p.page.evaluate(() => window.oldStart), p.problems], [NEW, undefined, []]);
      await p.close();
    }
  },

  async 'whoever has clicked or typed keeps the page as it is, and in a room nobody is disturbed'() {
    const before = { old: (f) => f === 'js/config.js' }, slow = { wait: (f, past) => (f === 'js/config.js' && past ? 700 : 0) };
    const does = {
      click: async (page) => { await page.locator('h1, h2').first().click(); },
      type: async (page) => { await page.keyboard.press('Tab'); },
      'click while everything is fetched again': async (page) => { await until(() => asked.filter((f) => f === 'js/main.js').length, 'it fetches everything again'); await page.mouse.click(5, 5); },
    };
    for (const [what, act] of Object.entries(does)) {
      const p = await visitor({ before });
      await p.refresh(what.includes('fetched') ? { wait: (f, past) => (f !== 'js/config.js' && past ? 500 : 0) } : slow);
      await p.page.locator(START).waitFor();
      await act(p.page);
      await p.loaded(1, what);
      assert.equal(await p.version(), NEW - 1);
      await p.close();
    }
    const p = await visitor({ before, address: `${site}#r=quietplease` });
    await p.refresh(slow);
    await p.page.locator(CARDS).waitFor();
    await p.loaded(1, 'in a room');
    assert.deepEqual([await p.version(), asked.includes('js/config.js')], [NEW - 1, false]);
    await p.close();
  },

  async 'a game from before the release is still in the cache, and the page is new: the new game opens, and nothing is loaded again'() {
    const open = async (page) => { await page.locator(START).click(); await page.locator(CARDS).click(); await page.getByTestId('start-game').waitFor(); await page.waitForFunction(() => window.oldGame && window.oldRules); await page.getByTestId('leave-room').click(); await page.locator(START).waitFor(); };
    const p = await visitor({ before: { old: WORKS, stale: (f) => !f.startsWith('js/games/_cards/') }, during: open });
    await p.refresh();
    await p.page.locator(START).click();
    await p.page.locator(CARDS).click();
    await p.page.waitForFunction(() => document.querySelector('link[href*="_cards/style.css"]'), null, { timeout: 10000 });
    assert.deepEqual(await p.page.evaluate(() => [window.oldGame, window.oldRules]), [undefined, undefined]);
    assert.equal(p.loads, 1);
    // From then on it comes out of the cache. (The WebKit of these tests keeps nothing that was asked for with fetch, Safari does.)
    await p.refresh();
    await p.page.locator(CARDS).click();
    await p.page.waitForFunction(() => document.querySelector('link[href*="_cards/style.css"]'), null, { timeout: 10000 });
    if (kind === chromium) assert.deepEqual(asked.filter((f) => f.includes('_cards')), []);
    assert.deepEqual(p.problems, []);
    await p.close();
  },

  async 'the browser keeps nothing for this site: it never reloads by itself, but it says what is wrong and the button helps'() {
    const old = await visitor({ blocked: true, before: { old: (f) => f === 'js/config.js' } });
    await old.refresh();
    await old.page.locator(START).waitFor();
    await old.loaded(1, 'an old version stays');
    await old.close();
    const p = await visitor({ blocked: true, keeps: 'js/core/copy.js' });
    await p.page.getByText('The page could not start').waitFor({ timeout: 10000 });
    await p.loaded(1, 'an empty page');
    await p.page.getByTestId('retry').click();
    await p.page.locator(START).waitFor({ timeout: 10000 });
    await p.page.locator(START).click();
    await p.page.locator(CARDS).click();
    await p.page.locator('[data-testid="start-game"]').waitFor();
    await p.close();
  },

  async 'the server does not answer, or only with an error: the page is as it always is'() {
    const p = await visitor({ before: { old: (f) => f === 'js/config.js' } });
    for (const [what, after] of [['silent', { silent: (f) => f === 'js/config.js' }], ['refused', { refused: (f) => f === 'js/config.js' }]]) {
      await p.refresh(after);
      await p.page.locator(START).waitFor();
      await p.loaded(1, what);
      assert.equal(await p.version(), NEW - 1);
    }
    // It asks for a game again, because this version is new here, and the server says nothing: the game opens with what there is.
    await p.refresh();
    await p.page.waitForFunction(async (v) => (await import(new URL('js/config.js', location.href).href)).PROTOCOL === v, NEW, { timeout: 10000 });
    await p.page.locator(START).click();
    await p.page.locator(CARDS).click();
    await p.page.getByTestId('start-game').waitFor();
    await p.page.waitForFunction(() => localStorage.getItem('mp:version').endsWith(' _cards'));
    await p.page.evaluate(() => { const [v, at] = localStorage.getItem('mp:version').split(' '); localStorage.setItem('mp:version', `${v} ${at}`); }); // as if it had not asked for this game yet
    await p.refresh({ silent: (f) => f.includes('_cards') });
    const from = Date.now();
    await p.page.locator(CARDS).click();
    await p.page.waitForFunction(() => document.querySelector('link[href*="_cards/style.css"]'), null, { timeout: 15000 });
    const ms = Date.now() - from;
    assert.ok(ms > 2000 && ms < 8000, `${ms} ms`);
    await p.close();
  },

  async 'the server goes on saying that there is something newer: once is enough'() {
    const p = await visitor();
    await p.page.context().route('**/js/config.js', async (route) => { // a request past the cache
      if (route.request().resourceType() === 'fetch') await route.fulfill({ contentType: 'text/javascript', body: 'export const PROTOCOL = 99999;' }); else await route.continue();
    });
    await p.refresh();
    await p.page.locator(START).waitFor();
    await p.loaded(2);
    await p.refresh();
    await p.loaded(1, 'and not again for ten minutes');
    await p.close();
  },
};

let failed = 0;
for (const [name, run] of onlyNamed(Object.entries(checks), process.argv.slice(2).filter((a) => !a.startsWith('--')))) {
  const at = Date.now();
  try { await run(); console.log(`PASS  ${name}  (${Date.now() - at} ms)`); } catch (err) {
    failed++;
    const shows = await last?.evaluate(() => `${location.hash} ${document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)}`).catch((e) => e.message);
    console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 14).join('\n      ')}\n      it shows: ${shows}\n      asked: ${asked.slice(-12).join(' ')}`);
  }
}
await browser.close();
server.closeAllConnections();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nOld files and new ones get along');
process.exit(failed ? 1 : 0);
