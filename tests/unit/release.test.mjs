// Just after a release a browser may still have old files next to new ones: js/start.js and js/core/shell/fresh.js. How that looks in a browser: tests/e2e/release.mjs.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PROTOCOL } from '../../js/config.js';
import { GAMES } from '../../js/games/registry.js';
import { memoryStorage } from './world.mjs';

const ROOT = new URL('../../', import.meta.url), text = (path) => readFileSync(new URL(path, ROOT), 'utf8'), code = (path) => text(path).replace(/^\s*\/\/.*$/gm, '');
const url = (path) => new URL(path, ROOT).href, path = (href) => href.slice(ROOT.href.length);
const { reloadFresh, renewal } = await import('../../js/core/shell/fresh.js');

/** The server: every file as it is here. `answer(path)`: something else instead. The page has loaded dom.js already, and the browser notes at once what is asked for. */
function serve(t, answer = () => undefined) {
  const asked = [];
  t.mock.method(performance, 'getEntriesByType', () => ['js/core/dom.js', ...asked].map((file) => ({ name: url(file) })));
  t.mock.method(globalThis, 'fetch', async (href, options) => {
    asked.push(path(href));
    const other = answer(path(href), options);
    if (other !== undefined) return other;
    return new Response(readFileSync(fileURLToPath(href)));
  });
  return asked;
}
function browser(t, storage = memoryStorage()) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: typeof storage === 'function' ? storage : () => storage });
  t.after(() => { delete globalThis.localStorage; });
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
}
const filesOf = (id) => [url(`js/games/${id}/index.js`), url(`js/games/${id}/style.css`)];
const settled = async () => { for (let i = 0; i < 400; i++) await new Promise((ok) => { setImmediate(ok); }); };

test('start.js can be older or newer than all other files, and what it counts on is there', () => {
  const start = code('js/start.js'), fresh = code('js/core/shell/fresh.js');
  assert.ok(!/^\s*(import\s[^(]|import['"]|export\b)/m.test(start), 'it imports nothing at the top');
  assert.ok(!/^\s*(import\b|export\s.*\bfrom\b)/m.test(fresh), 'and neither does what it needs');
  assert.deepEqual([...start.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]).sort(), ['./config.js', './core/shell/fresh.js', './main.js']);
  assert.equal(Number(/PROTOCOL = (\d+)/.exec(text('js/config.js'))?.[1]), PROTOCOL, 'the number can be read out of the file');
  assert.match(fresh, /export async function reloadFresh\(may = \(\) => true\)/);
  assert.ok(text('js/start.js').length < 4000, 'it stays small');
});

test('index.html: main.js is loaded as ever, start.js beside it, #app is empty, and only our own files may run', () => {
  const page = text('index.html');
  const scripts = [...page.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="js/main.js">', '<script type="module" src="js/start.js" async>']);
  assert.match(page, /<div id="app"><\/div>/);
  assert.match(page, /script-src 'self';/);
});

test('reload with the newest files: all of ours, past the cache, and only if it may', async (t) => {
  const asked = [], seen = [`${url('js/main.js')}`, `${url('css/app.css')}`, `${url('js/main.js')}`, 'https://elsewhere.example/x.js'];
  let reloads = 0;
  t.mock.method(performance, 'getEntriesByType', () => seen.map((name) => ({ name })));
  t.mock.method(globalThis, 'fetch', async (href, { cache }) => { asked.push([path(href), cache]); if (href.endsWith('.css')) throw new Error('offline'); return new Response(''); });
  globalThis.location = { origin: ROOT.href, reload: () => { reloads++; } };
  t.after(() => { delete globalThis.location; });
  assert.equal(await reloadFresh(), true);
  assert.deepEqual([asked, reloads], [[['js/main.js', 'reload'], ['css/app.css', 'reload']], 1]);
  assert.equal(await reloadFresh(() => false), false);
  assert.equal(reloads, 1, 'somebody has clicked meanwhile');
});

test('a version that is new to this browser: every game is fetched again once before it opens, with all it needs', async (t) => {
  browser(t);
  const asked = serve(t), renew = renewal(17), missed = {};
  for (const { id } of GAMES) {
    asked.length = 0;
    await renew(id, filesOf(id));
    await settled();
    assert.equal(asked.shift(), `js/games/${id}/index.js`, 'does it answer?');
    assert.equal(new Set(asked).size, asked.length, `${id}: each file once`);
    assert.ok(!asked.includes('js/core/dom.js'), 'the page has that one');
    const all = readdirSync(new URL(`js/games/${id}/`, ROOT), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.(js|css)$/.test(f)), rest = all.filter((f) => !asked.includes(`js/games/${id}/${f}`));
    if (rest.length) missed[id] = [...new Set(rest.map((f) => f.split('/').slice(0, -1).join('/')))].sort();
    asked.length = 0;
    await renew(id, filesOf(id));
    assert.deepEqual(asked, [], `${id}: once is enough`);
  }
  assert.deepEqual(missed, { monsters: ['art'], packmates: ['art/pets', 'art/wild'] }, 'only pictures that are loaded by name');
  const [v, at, ...has] = localStorage.getItem('mp:version').split(' ');
  assert.deepEqual([v, at, has.length], ['17', '1800000000000', GAMES.length]);
});

test('for ten minutes, and again with the next version', async (t) => {
  browser(t);
  const asked = serve(t), open = async (v, id = '_cards') => { asked.length = 0; await renewal(v)(id, filesOf(id)); await settled(); return asked.length > 0; };
  assert.equal(await open(17), true);
  assert.equal(await open(17), false, 'another page of the same browser');
  t.mock.timers.setTime(1_800_000_000_000 + 599_000);
  assert.equal(await open(17, '_template'), true);
  assert.equal(await open(18), true, 'the next release');
  t.mock.timers.setTime(1_800_000_000_000 + 1_200_000);
  assert.equal(await open(18, '_template'), false, 'nothing in the cache can be that old');
  localStorage.setItem('mp:version', `18 ${Date.now() + 9e9} _cards`);
  assert.equal(await open(18), true, 'the clock of this computer was wrong');
  localStorage.setItem('mp:version', 'nonsense');
  assert.equal(await open(18), true);
});

test('without an answer, or without a memory, the game opens as it always does', async (t) => {
  browser(t);
  let done = 0;
  const asked = serve(t, (file, { signal }) => new Promise((ok, no) => { signal.addEventListener('abort', () => no(signal.reason)); }));
  renewal(17)('_cards', filesOf('_cards')).then(() => { done++; });
  await settled();
  assert.deepEqual([asked, done], [['js/games/_cards/index.js'], 0], 'one question, and the browser keeps what it has');
  t.mock.timers.tick(3000);
  await settled();
  assert.equal(done, 1, 'nobody waits for long');
  assert.ok(!localStorage.getItem('mp:version').includes('_cards'), 'it tries again with the next page');
  t.mock.restoreAll();
  const refused = serve(t, () => new Response('', { status: 503 }));
  await renewal(17)('_cards', filesOf('_cards'));
  await settled();
  assert.deepEqual([refused.length, localStorage.getItem('mp:version').includes('_cards')], [1, false]);
  // The line breaks while the files are on their way.
  t.mock.restoreAll();
  serve(t, (file, { cache }) => (cache === 'no-store' ? undefined : new Promise(() => {})));
  renewal(17)('_cards', filesOf('_cards')).then(() => { done++; });
  await settled();
  assert.equal(done, 1);
  t.mock.timers.tick(4000);
  await settled();
  assert.equal(done, 2);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  refused.length = 0;
  await renewal(17)('_cards', filesOf('_cards'));
  assert.deepEqual(refused, [], 'who cannot remember does nothing');
});
