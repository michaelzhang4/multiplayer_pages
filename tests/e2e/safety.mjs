// A hostile partner, in both directions: nothing they send may run as code or end up as markup in the other page.
//   node tests/e2e/safety.mjs     exits 1 if anything gets through. Local transport, so nothing leaves this computer.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';

const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
const EVIL = '"><img src=x onerror="window.pwned=(window.pwned||0)+1">';
let failed = 0, rooms = 0;

async function room(game) {
  const ctx = await browser.newContext(), errors = { host: [], guest: [] }, code = `safetyroom${++rooms}`.replace(/[01]/g, '7');
  const open = async (role) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors[role].push(e.message));
    await p.goto(`${base}?net=local&debug=1&role=${role}&cid=${role}${role === 'host' ? `&auto=${game}` : ''}#r=${code}`);
    return p;
  };
  const host = await open('host'), guest = await open('guest');
  for (const p of [host, guest]) await p.waitForFunction(() => window.__mp?.state, null, { timeout: 15000 });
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
  async 'the page refuses inline code even if markup got in'() {
    const p = await browser.newPage();
    await p.goto(base);
    await p.evaluate((EVIL) => { document.body.insertAdjacentHTML('beforeend', EVIL.slice(2)); const s = document.createElement('script'); s.textContent = 'window.pwned = 1'; document.body.append(s); }, EVIL);
    await p.waitForTimeout(500);
    assert.deepEqual(await damage(p), { ran: 0, markup: 1 });
    await p.close();
  },
};

async function junk(game) {
  const r = await room(game);
  await r.guest.evaluate((EVIL) => {
    const t = window.__mp.transport;
    const values = [EVIL, null, -1, 1e308, [], {}, 'x'.repeat(50000), [[EVIL]], { type: EVIL, i: EVIL, kind: EVIL, value: EVIL, card: EVIL },
      { type: 'clue', kind: '__proto__', value: 'polluted' }, { type: 'reveal', i: 1e9 }, { type: 'flag', i: '1', on: EVIL }];
    const keys = ['p', 'a', 'action', 'profile', 'y', 'i', 'id', 'n', 'v', 'm', 'game', 'options', 'yes', 'match', 'state', 'players', 'seq'];
    for (const type of ['side', 'react', 'ask', 'answer', 'cancel', 'profile', 'sync', 'act', 'want', 'hi', 'room', 'fail', 'match', 'do', 'view', 'ack', EVIL, '__proto__'])
      for (const v of values) t.send(Object.fromEntries([['t', type], ...keys.map((k) => [k, v])]));
    for (const y of ['ov', 'ov.cursor']) for (const v of values) for (const k of ['add', 'begin', 'start', 'cursor', 'ping', 'clear', 'undo', 'erase', 'keep', 'hello', EVIL])
      t.send({ t: 'side', y, p: { k, t: k, type: k, id: v, x: v, y: v, p: v, pts: v, color: EVIL, name: EVIL, kind: EVIL, strokes: [v] } });
    t.send({ t: 'profile', profile: { name: EVIL, color: EVIL, flag: EVIL } });
  }, EVIL);
  await r.host.waitForTimeout(1500);
  assert.deepEqual(await damage(r.host), none);
  assert.equal(await r.host.evaluate(() => ({}).polluted), undefined);
  assert.ok(await r.host.evaluate(() => !!document.querySelector('.game-root, [data-testid="start-game"]')), 'the page still works');
  assert.deepEqual(r.errors.host, []);
  await r.close();
}

for (const [name, run] of Object.entries(checks)) {
  try { await run(); console.log(`PASS  ${name}`); } catch (err) { failed++; console.log(`FAIL  ${name}\n      ${String(err.stack ?? err).split('\n').slice(0, 14).join('\n      ')}`); }
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} of ${Object.keys(checks).length} FAILED` : '\nA hostile partner gets nowhere');
process.exit(failed ? 1 : 0);
