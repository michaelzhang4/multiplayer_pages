// GitHub's server refuses a file now and then. Nobody should see a game without its looks, or have to reload the page for it.
//   node tests/e2e/loading.mjs [name-filter]     local transport, so nothing leaves this computer
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { PROTOCOL } from '../../js/config.js';
import { onlyNamed } from './named.mjs';

const server = await startServer(0), base = `http://localhost:${server.address().port}/index.html?net=local&debug=1`;
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0, rooms = 0;

/** Two pages in one room. `opened` tells for each game whether its stylesheet was there when it came onto the page. */
async function room() {
  const context = await browser.newContext(), pages = [], code = `loadingroom${++rooms}`.replace(/[01]/g, '7');
  for (const role of ['host', 'guest']) {
    const p = await context.newPage();
    await p.addInitScript((version) => {
      localStorage.setItem('mp:version', `${version} 1`); // this browser has known it for long, so it does not fetch every game twice, see release.mjs
      window.opened = {};
      new MutationObserver(() => { for (const id of ['lanterns', 'hanabi']) if (document.querySelector(`.game-root.g-${id}, .game-root .g-${id}`)) window.opened[id] ??= [...document.styleSheets].some((s) => s.href?.includes(`/${id}/style.css`)); })
        .observe(document, { childList: true, subtree: true });
    }, PROTOCOL);
    await p.goto(`${base}&role=${role}&cid=${role}#r=${code}`);
    pages.push(p);
  }
  for (const p of pages) await p.waitForFunction(() => window.__mp?.session.partnerOnline, null, { timeout: 15000 });
  return { host: pages[0], guest: pages[1], close: () => context.close() };
}
/** The first `times` requests for this file are refused. Returns what was asked for. */
async function refuse(page, file, times) {
  const asked = [];
  await page.route((url) => url.pathname.endsWith(file), (route) => { asked.push(new URL(route.request().url()).search); return asked.length > times ? route.continue() : route.fulfill({ status: 503, body: '' }); });
  return asked;
}
const opened = (page, id) => page.waitForFunction((g) => g in window.opened, id, { timeout: 20000 }).then(() => page.evaluate((g) => window.opened[g], id));
const links = (page, id) => page.evaluate((g) => [...document.querySelectorAll('link[rel="stylesheet"]')].filter((l) => l.href.includes(`/${g}/`)).length, id);

const checks = {
  async 'refused for a moment: the game opens a little later, with its looks'() {
    const r = await room(), style = await refuse(r.guest, '/lanterns/style.css', 2), code = await refuse(r.guest, '/lanterns/view.js', 1);
    await r.host.evaluate(() => { const { session } = window.__mp; session.pick('lanterns'); session.start(); });
    assert.equal(await opened(r.host, 'lanterns'), true);
    assert.equal(await opened(r.guest, 'lanterns'), true, 'the stylesheet was there first');
    assert.deepEqual(style, ['', '?again=1', '?again=2']);
    assert.equal(code.length, 2);
    assert.equal(await links(r.guest, 'lanterns'), 1, 'nothing is left of the ones that failed');
    await r.close();
  },
  async 'refused every time: both are told, and it works as soon as the server does'() {
    const r = await room(), style = await refuse(r.host, '/hanabi/style.css', 6);
    await r.host.getByText('Hanabi', { exact: true }).first().click();
    await r.host.getByText('This game could not be loaded.').waitFor({ timeout: 15000 });
    assert.equal(style.length, 3);
    assert.ok(await r.host.getByTestId('start-game').isDisabled(), 'whoever has no game cannot start it');
    await r.guest.getByTestId('start-game').click(); // the friend can, but the host does not get it either
    for (const p of [r.host, r.guest]) await p.getByText('The game could not be loaded. Check your connection.').waitFor({ timeout: 15000 });
    assert.equal(style.length, 6);
    assert.deepEqual(await Promise.all([r.host, r.guest].map((p) => p.evaluate(() => window.opened.hanabi))), [undefined, undefined], 'nobody has seen it without its looks');
    await r.host.getByRole('button', { name: 'Try again' }).click();
    await r.host.getByText('This game could not be loaded.').waitFor({ state: 'detached', timeout: 15000 });
    await r.host.getByTestId('start-game').click();
    assert.deepEqual([await opened(r.host, 'hanabi'), await opened(r.guest, 'hanabi')], [true, true]);
    assert.equal(await links(r.host, 'hanabi'), 1);
    await r.close();
  },
  async 'just after a release: an older file of the connection in the cache. The page fetches everything again, once'() {
    const context = await browser.newContext(), page = await context.newPage(), message = page.getByText('The connection could not start');
    let old = 1, asked = 0, loads = 0;
    page.on('load', () => { loads++; });
    await page.route((url) => url.pathname.endsWith('/net/local.js'), (route) => (++asked > old ? route.continue() : route.fulfill({ contentType: 'text/javascript', body: 'export const createConnection = null;' })));
    await page.goto(`${base}#r=olderfiles`);
    await page.getByTestId('copy-link').waitFor({ timeout: 15000 });
    assert.equal(loads, 2);
    // If that does not help, it says so and does not go round in circles.
    old = Infinity; loads = 0;
    await page.goto('about:blank');
    await page.goto(`${base}#r=olderfiles`);
    await message.waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
    assert.equal(loads, 3, 'the empty page, this one, and once again');
    await page.getByTestId('retry').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="retry"]'));
    await message.waitFor({ timeout: 15000 });
    old = 0;
    await page.getByTestId('retry').click();
    await page.getByTestId('copy-link').waitFor({ timeout: 15000 });
    await context.close();
  },
};

for (const [name, run] of onlyNamed(Object.entries(checks), process.argv.slice(2))) {
  const at = Date.now();
  try { await run(); console.log(`PASS  ${name}  (${Date.now() - at} ms)`); } catch (err) { failed++; console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 14).join('\n      ')}`); }
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nEvery game opens as a whole or not at all');
process.exit(failed ? 1 : 0);
