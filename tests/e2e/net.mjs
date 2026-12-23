// Real-network test of js/core/net: two browsers, public brokers and relays, real WebRTC.
// Usage: node tests/e2e/net.mjs [name-filter] [--port=5101]     exits 1 if any check fails
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';

const port = Number((process.argv.find((a) => a.startsWith('--port=')) ?? '').slice(7)) || 5101;
const filter = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const base = `http://localhost:${port}/tests/e2e/pages/net.html`;
const randomRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => '23456789abcdefghjkmnpqrstuvwxyz'[b % 31]).join('');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

let failed = 0;
function check(name, ok, info = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
}

const server = await startServer(port).catch(() => null); // already running is fine too
const browser = await chromium.launch({ channel: 'chrome' });

async function open(room, role, cid, mode, { context, blockPorts, deaf } = {}) {
  const ctx = context ?? await browser.newContext();
  const page = await ctx.newPage();
  // A firewall that only lets https ports through. (One broker does listen on 443, so it is blocked by name.)
  if (blockPorts) await page.routeWebSocket(/:8\d\d\d\/|eclipseprojects/, (ws) => ws.close());
  // The MQTT brokers still accept what this page sends, but once `deaf.on` is set nothing arrives from them any more.
  if (deaf) await page.routeWebSocket(/emqx|hivemq|mosquitto|eclipseprojects/, (ws) => {
    const broker = ws.connectToServer();
    broker.onMessage((m) => { if (!(deaf.on && typeof m !== 'string' && m[0] >> 4 === 3)) ws.send(m); });
  });
  page.on('pageerror', (e) => { console.log(`  [${role}] page error: ${e.message}`); failed++; });
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|404/.test(m.text())) console.log(`  [${role}] ${m.text()}`); });
  await page.goto(`${base}?room=${room}&role=${role}&cid=${cid}&mode=${mode}`);
  await page.waitForFunction(() => window.T?.ready);
  return page;
}
const until = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
const connected = (page, timeout) => until(page, () => T.t.status.phase === 'connected', null, timeout);
const onPath = (page, path, timeout) => until(page, (p) => T.t.status.path === p, path, timeout);
const status = (page) => page.evaluate(() => T.t.status);
const dump = async (label, page) => console.log(`  ${label}:`, JSON.stringify(await page.evaluate(() => ({ phases: T.phases, info: T.t.debug.info() }))));
const inOrder = (list, n) => list.length === n && list.every((v, i) => v === i + 1);

async function pair(mode, hostOptions, guestOptions) {
  const room = randomRoom();
  const host = await open(room, 'host', 'A', mode, hostOptions);
  const guest = await open(room, 'guest', 'B', mode, guestOptions);
  return { room, host, guest, close: async () => { await host.context().close(); await guest.context().close(); } };
}

const tests = {
  async connect() {
    for (const mode of ['relay', 'p2p', 'auto']) {
      const s = await pair(mode);
      const ok = (await connected(s.guest)) && (await connected(s.host));
      const [h, g] = await Promise.all([s.host, s.guest].map((p) => p.evaluate(() => ({ at: T.connectedAt, peers: T.peers.length }))));
      check(`${mode}: connects, peer fires once on each side`, ok && h.peers === 1 && g.peers === 1, `guest connected after ${g.at} ms`);
      if (!ok) { await dump('host', s.host); await dump('guest', s.guest); }
      if (mode === 'auto') {
        const up = (await onPath(s.guest, 'p2p')) && (await onPath(s.host, 'p2p'));
        const p2pAt = await s.guest.evaluate(() => T.p2pAt);
        check('auto: upgrades to a direct connection', up, `after ${p2pAt} ms`);
        if (!up) { await dump('host', s.host); await dump('guest', s.guest); }
      }
      await until(s.guest, () => T.t.status.rtt !== null, null, 8000);
      const st = await status(s.guest);
      check(`${mode}: reports path, rtt and detail`, st.rtt !== null && st.path === (mode === 'relay' ? 'relay' : 'p2p'), JSON.stringify(st));
      await s.close();
    }
  },

  async flips() {
    const s = await pair('auto');
    await onPath(s.guest, 'p2p'); await onPath(s.host, 'p2p');
    const pages = [s.host, s.guest];
    const pumping = Promise.all(pages.map((p) => p.evaluate(() => T.pump(600, 60))));
    await sleep(1500);
    await s.host.evaluate(() => T.t.debug.killDirect()); // abrupt: the connection dies
    await sleep(5000);
    await Promise.all(pages.map((p) => p.evaluate(() => T.t.debug.blockDirect(true)))); // silent: packets vanish, nothing closes
    await pumping;
    await Promise.all(pages.map((p) => p.evaluate(() => T.pump(100, 20))));
    await sleep(3000);
    await Promise.all(pages.map((p) => p.evaluate(() => T.t.debug.blockDirect(false))));
    for (const [name, page] of [['host', s.host], ['guest', s.guest]]) {
      await until(page, () => T.got.length >= 700, null, 20000);
      const r = await page.evaluate(() => ({ got: T.got, volatile: T.volatile, peers: T.peers.length, phases: T.phases.map((p) => `${p.at}:${p.phase}/${p.path}`) }));
      check(`flips: ${name} received all 700 messages once and in order`, inOrder(r.got, 700), `${r.got.length} received, ${r.volatile} volatile, path ${r.phases.join(' ')}`);
      check(`flips: ${name} saw no extra peer event`, r.peers === 1);
    }
    const back = (await onPath(s.guest, 'p2p', 45000)) && (await onPath(s.host, 'p2p', 10000));
    check('flips: returns to a direct connection afterwards', back);
    await s.close();
  },

  async reload() {
    const s = await pair('auto');
    await connected(s.host); await connected(s.guest);
    for (const [name, page, other] of [['guest', s.guest, s.host], ['host', s.host, s.guest]]) {
      const before = await other.evaluate(() => T.peers.length);
      const t0 = Date.now();
      await page.reload();
      await page.waitForFunction(() => window.T?.ready);
      const saw = await until(other, (n) => T.peers.length === n + 1 && T.t.status.phase === 'connected', before);
      const ms = Date.now() - t0;
      const ok = saw && (await connected(page)) && (await page.evaluate(() => T.peers.length)) === 1;
      check(`reload: ${name} comes back and peer fires on both sides`, ok, `${ms} ms`);
      await other.evaluate(() => { T.got.length = 0; T.t.send({ n: 1 }); });
      const works = await until(page, () => T.got.includes(1), null, 8000);
      await page.evaluate(() => T.t.send({ n: 1 }));
      check(`reload: messages flow both ways after the ${name} reload`, works && await until(other, () => T.got.includes(1), null, 8000));
    }
    await s.close();
  },

  async dropout() {
    for (const mode of ['relay', 'auto']) {
      const s = await pair(mode);
      await connected(s.host); await connected(s.guest);
      if (mode === 'auto') await onPath(s.guest, 'p2p');
      const cdp = await s.guest.context().newCDPSession(s.guest);
      // A phone that is locked for a while: no script runs at all, then the page continues.
      await cdp.send('Debugger.enable');
      await cdp.send('Debugger.pause');
      const noticed = await until(s.host, () => T.t.status.phase === 'reconnecting', null, 15000);
      await s.host.evaluate(() => T.pump(30, 20));
      await sleep(3000);
      await cdp.send('Debugger.resume');
      await cdp.send('Debugger.disable');
      const t0 = Date.now();
      const back = (await connected(s.host, 20000)) && (await connected(s.guest, 20000));
      check(`dropout (${mode}): a frozen page is noticed, then picks up again`, noticed && back, `back ${Date.now() - t0} ms after waking`);
      await s.guest.evaluate(() => T.pump(30, 20));
      await until(s.guest, () => T.got.length >= 30, null, 10000); await until(s.host, () => T.got.length >= 30, null, 10000);
      const [h, g] = await Promise.all([s.host, s.guest].map((p) => p.evaluate(() => ({ got: T.got, peers: T.peers.length }))));
      check(`dropout (${mode}): nothing sent meanwhile is lost, no extra peer event`, inOrder(g.got, 30) && inOrder(h.got, 30) && h.peers === 1 && g.peers === 1, `${g.got.length}/${h.got.length} received`);
      // Losing the network: every socket dies and new ones fail until it is back.
      await s.guest.evaluate(() => T.t.debug.dropSockets());
      await s.guest.context().setOffline(true);
      await s.host.evaluate(() => T.pump(10, 20));
      await sleep(9000);
      const during = await status(s.guest);
      await s.guest.context().setOffline(false);
      const t1 = Date.now();
      const all = await until(s.guest, () => T.got.length >= 40, null, 20000);
      const got = await s.guest.evaluate(() => T.got);
      check(`dropout (${mode}): recovers after the network was gone for 9 s`, all && inOrder(got, 40), `${Date.now() - t1} ms after it returned; meanwhile: ${during.phase}/${during.path}, "${during.detail}"`);
      await s.close();
    }
  },

  async full() {
    const s = await pair('auto');
    await connected(s.host); await connected(s.guest);
    const third = await open(s.room, 'guest', 'C', 'auto');
    check('full: a third player is told the room is full', await until(third, () => T.t.status.phase === 'full'), JSON.stringify(await status(third)));
    await sleep(1500);
    check('full: the first two are not disturbed', (await status(s.guest)).phase === 'connected' && (await status(s.host)).phase === 'connected');
    await s.guest.close({ runBeforeUnload: true }).catch(() => {});
    const t0 = Date.now();
    const took = await connected(third, 25000);
    check('full: the newcomer gets the seat once it is free', took, `${Date.now() - t0} ms`);
    const twin = await open(s.room, 'guest', 'C', 'auto', { context: third.context() });
    check('full: the same player in a second tab takes over', (await connected(twin)) && await until(third, () => T.t.status.phase === 'full'), JSON.stringify(await status(third)));
    await third.context().close();
    await s.close();
  },

  async firewall() {
    const blocked = { blockPorts: true };
    for (const [name, h, g] of [['guest', {}, blocked], ['host and guest', blocked, blocked]]) {
      const s = await pair('relay', h, g);
      const ok = (await connected(s.guest)) && (await connected(s.host));
      check(`firewall: only port 443 and no direct connection for ${name}: still connects`, ok, `${await s.guest.evaluate(() => T.connectedAt)} ms`);
      if (!ok) { await dump('host', s.host); await dump('guest', s.guest); }
      const inUse = await s.guest.evaluate(() => T.t.debug.info().brokers.filter((b) => b.endsWith(':open')));
      check('firewall: (test setup) the guest really has no MQTT broker', inUse.length > 0 && !inUse.some((b) => /emqx|hivemq|mosquitto|eclipse/.test(b)), inUse.join(' '));
      await Promise.all([s.host, s.guest].map((p) => p.evaluate(() => T.pump(40, 250))));
      for (const [who, page] of [['host', s.host], ['guest', s.guest]]) {
        await until(page, () => T.got.length >= 40, null, 15000);
        const got = await page.evaluate(() => T.got);
        check(`firewall: ${who} received all 40 messages once and in order`, inOrder(got, 40), `${got.length} received, rtt ${(await status(page)).rtt} ms`);
      }
      await s.close();
    }
  },

  /** One direction fails on the brokers in use. The side that still hears everything must notice and find another way. */
  async deaf() {
    for (const who of ['host', 'guest']) {
      const deaf = { on: false };
      const s = await pair('relay', who === 'host' ? { deaf } : {}, who === 'guest' ? { deaf } : {});
      await connected(s.host); await connected(s.guest);
      await sleep(2000);
      deaf.on = true;
      const page = s[who], other = who === 'host' ? s.guest : s.host;
      await other.evaluate(() => T.pump(40, 500)); // 20 s of play
      const got = await until(page, () => T.got.length >= 40, null, 20000);
      check(`deaf: a ${who} that stopped receiving on the main brokers still gets every message`, got && inOrder(await page.evaluate(() => T.got), 40), `${await page.evaluate(() => T.got.length)} of 40`);
      await sleep(8000);
      const [a, b] = await Promise.all([status(s.host), status(s.guest)]);
      check(`deaf: both sides are connected again (${who})`, a.phase === 'connected' && b.phase === 'connected', `host ${a.phase}/${a.path}, guest ${b.phase}/${b.path}`);
      if (a.phase !== b.phase) { await dump('host', s.host); await dump('guest', s.guest); }
      await s.close();
    }
  },

  /** The direct link loses everything one side sends, while that side still hears the other. */
  async halfdirect() {
    for (const who of ['host', 'guest']) {
      const s = await pair('auto');
      await onPath(s.host, 'p2p'); await onPath(s.guest, 'p2p');
      const page = s[who], other = who === 'host' ? s.guest : s.host;
      await page.evaluate(() => T.t.debug.blockDirect('out'));
      const t0 = Date.now();
      await page.evaluate(() => T.t.send({ n: ++T.sent }));
      const first = await until(other, () => T.got.length >= 1, null, 15000);
      const ms = Date.now() - t0;
      const relay = await onPath(page, 'relay', 8000);
      await page.evaluate(() => T.pump(20, 200));
      const all = await until(other, () => T.got.length >= 21, null, 15000);
      check(`halfdirect: a ${who} whose direct link stopped sending moves to the relay`, first && relay && all && inOrder(await other.evaluate(() => T.got), 21), `first message after ${ms} ms`);
      await page.evaluate(() => T.t.debug.blockDirect(false));
      check('halfdirect: and returns to the direct link later', await onPath(page, 'p2p', 40000));
      await s.close();
    }
  },

  async close() {
    const s = await pair('auto');
    await onPath(s.guest, 'p2p'); await connected(s.host);
    const t0 = Date.now();
    await s.guest.evaluate(() => T.t.close());
    const noticed = await until(s.host, () => T.t.status.phase === 'waiting', null, 10000);
    check('close: the partner notices', noticed, `${Date.now() - t0} ms, ${(await status(s.host)).detail}`);
    await sleep(1500);
    const left = await s.guest.evaluate(() => T.t.debug.openSockets());
    check('close: no sockets stay open', left === 0, `${left} open`);
    await s.close();
  },
};

const started = Date.now();
for (const [name, run] of Object.entries(tests)) {
  if (filter && !name.includes(filter)) continue;
  try { await run(); } catch (err) { check(`${name}: finished without an exception`, false, err.message); }
}
console.log(`\n${failed ? `${failed} check(s) FAILED` : 'All checks passed'} in ${Math.round((Date.now() - started) / 1000)} s`);
await browser.close();
server?.close();
process.exit(failed ? 1 : 0);
