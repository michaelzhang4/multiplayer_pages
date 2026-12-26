// Real-network test of js/core/net: two to four browsers, public brokers and relays, real WebRTC.
// Usage: node tests/e2e/net.mjs [name-filter ...] [--port=5101]     exits 1 if any check fails
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { setOffline, startLine } from './line.mjs';
import { onlyNamed } from './named.mjs';

const port = Number((process.argv.find((a) => a.startsWith('--port=')) ?? '').slice(7)) || 5101;
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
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

async function open(room, id, mode, { context, blockPorts, deaf, line } = {}) {
  const ctx = context ?? await browser.newContext(line ? { proxy: line.settings } : {});
  const page = await ctx.newPage();
  // A firewall that only lets https ports through. (One broker does listen on 443, so it is blocked by name.)
  if (blockPorts) await page.routeWebSocket(/:8\d\d\d\/|eclipseprojects/, (ws) => ws.close());
  // The MQTT brokers still accept what this page sends, but once `deaf.on` is set nothing arrives from them any more.
  if (deaf) await page.routeWebSocket(/emqx|hivemq|mosquitto|eclipseprojects/, (ws) => {
    const broker = ws.connectToServer();
    broker.onMessage((m) => { if (!(deaf.on && typeof m !== 'string' && m[0] >> 4 === 3)) ws.send(m); });
  });
  page.on('pageerror', (e) => { console.log(`  [${id}] page error: ${e.message}`); failed++; });
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|404/.test(m.text())) console.log(`  [${id}] ${m.text()}`); });
  await page.goto(`${base}?room=${room}&mode=${mode}${id ? `&id=${id}` : ''}`);
  await page.waitForFunction(() => window.T?.ready);
  return page;
}
const until = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
const connected = (page, timeout) => until(page, () => T.t.status.phase === 'connected', null, timeout);
const onPath = (page, path, timeout) => until(page, (p) => T.t.status.path === p, path, timeout);
const status = (page) => page.evaluate(() => T.t.status);
const dump = async (label, page) => console.log(`  ${label}:`, JSON.stringify(await page.evaluate(() => ({ phases: T.phases, peers: T.peers, gone: T.gone, links: T.links, info: T.t.debug.info() }))));
const inOrder = (list, n) => list?.length === n && list.every((v, i) => v === i + 1);

/** Two people. The first one was there before: on a real evening that is whoever made the link. `ids`: the smaller one leads. */
async function pair(mode, firstOptions, secondOptions, ids = ['A', 'B']) {
  const room = randomRoom();
  const first = await open(room, ids[0], mode, firstOptions);
  const second = await open(room, ids[1], mode, secondOptions);
  return { room, first, second, close: async () => { await first.context().close(); await second.context().close(); } };
}

const tests = {
  async connect() {
    for (const mode of ['relay', 'p2p', 'auto']) {
      for (const ids of [['A', 'B'], ['B', 'A']]) {
        const s = await pair(mode, {}, {}, ids), who = `${mode}, ${ids[0] === 'A' ? 'the first' : 'the second'} page leads`;
        const ok = (await connected(s.second)) && (await connected(s.first));
        const [a, b] = await Promise.all([s.first, s.second].map((p) => p.evaluate(() => ({ at: T.connectedAt, peers: T.peers.length }))));
        check(`${who}: connects, peer fires once on each side`, ok && a.peers === 1 && b.peers === 1, `the second one connected after ${b.at} ms`);
        if (!ok) { await dump('first', s.first); await dump('second', s.second); }
        if (mode === 'auto') {
          const up = (await onPath(s.second, 'p2p')) && (await onPath(s.first, 'p2p'));
          const p2pAt = await s.second.evaluate(() => T.p2pAt);
          check(`${who}: upgrades to a direct connection`, up, `after ${p2pAt} ms`);
          if (!up) { await dump('first', s.first); await dump('second', s.second); }
        }
        await until(s.second, () => T.t.status.rtt !== null, null, 8000);
        const st = await status(s.second);
        check(`${who}: reports path, rtt and detail`, st.rtt !== null && st.path === (mode === 'relay' ? 'relay' : 'p2p'), JSON.stringify(st));
        await s.close();
      }
    }
  },

  async together() { // both click at the same moment, the way it goes in Discord
    for (const mode of ['relay', 'auto']) {
      const room = randomRoom(), [first, second] = await Promise.all(['A', 'B'].map((id) => open(room, id, mode)));
      const ok = (await connected(second)) && (await connected(first));
      const [a, b] = await Promise.all([first, second].map((p) => p.evaluate(() => ({ at: T.connectedAt, peers: T.peers.length }))));
      check(`together (${mode}): both open the link at once`, ok && a.peers === 1 && b.peers === 1, `connected after ${a.at} and ${b.at} ms`);
      for (const p of [first, second]) await p.context().close();
    }
  },

  /** Four people: everybody has a link to everybody, and messages arrive once, in order, from the right one. */
  async four() {
    const slow = await startLine({ delay: 500, rate: 16_000 }); // half a second each way, 128 kbit/s
    for (const [name, modes, options] of [
      ['all with a direct line', ['auto', 'auto', 'auto', 'auto'], []],
      ['one of them only over the relays', ['auto', 'relay', 'auto', 'auto'], []],
      ['one over the relays, one on a slow line', ['auto', 'relay', 'auto', 'relay'], [{}, {}, {}, { line: slow }]],
    ]) {
      const room = randomRoom(), ids = ['B', 'D', 'A', 'C'], pages = [];
      for (const [i, id] of ids.entries()) pages.push(await open(room, id, modes[i], options[i]));
      const met = await Promise.all(pages.map((p) => until(p, () => T.t.links.filter((l) => l.live).length === 3)));
      const at = await Promise.all(pages.map((p) => p.evaluate(() => T.peers.map((x) => x.at))));
      check(`four, ${name}: everybody meets everybody`, met.every(Boolean) && at.every((x) => x.length === 3), `the last one had all three after ${Math.max(...at[3])} ms`);
      if (!met.every(Boolean)) for (const [i, p] of pages.entries()) await dump(ids[i], p);
      const direct = (i, k) => modes[i] === 'auto' && modes[k] === 'auto';
      const wanted = ids.map((_, i) => ids.flatMap((id, k) => (k === i ? [] : [`${id}:${direct(i, k) ? 'p2p' : 'relay'}`])).sort().join(' '));
      const paths = await Promise.all(pages.map((p, i) => until(p, (w) => T.paths() === w, wanted[i], 45000)));
      check(`four, ${name}: every link takes the best path there is`, paths.every(Boolean), (await Promise.all(pages.map((p) => p.evaluate(() => T.paths())))).join(' / '));
      await Promise.all(pages.map((p) => p.evaluate(() => T.pump(60, 150))));
      const all = await Promise.all(pages.map((p) => until(p, () => Object.values(T.from).length === 3 && Object.values(T.from).every((l) => l.length >= 60), null, 30000)));
      const got = await Promise.all(pages.map((p) => p.evaluate(() => ({ from: T.from, times: T.times, volatile: T.volatile }))));
      check(`four, ${name}: each got all 60 messages of each of the others, once and in order`, all.every(Boolean) && got.every((g) => Object.values(g.from).every((l) => inOrder(l, 60))));
      const median = (l) => [...l].sort((x, y) => x - y)[l.length >> 1], worst = (l) => Math.max(...l);
      console.log(`      ms on the way (median/longest), to ${ids.map((id, i) => `${id}: ${Object.entries(got[i].times).sort().map(([f, l]) => `${f} ${median(l)}/${worst(l)}`).join(', ')}`).join('; ')}`);
      // One of them closes the page, another one comes: nobody else notices anything.
      const before = await Promise.all(pages.map((p) => p.evaluate(() => T.peers.length)));
      await pages[1].close({ runBeforeUnload: true });
      const said = await Promise.all([0, 2, 3].map((i) => until(pages[i], () => T.gone.some((g) => g.id === 'D' && g.why === 'bye'), null, 10000)));
      check(`four, ${name}: whoever closes the page says goodbye to all`, said.every(Boolean));
      const again = await open(room, 'D2', modes[1], { context: pages[1].context() });
      const back = await until(again, () => T.t.links.filter((l) => l.live).length === 3);
      const after = await Promise.all([0, 2, 3].map((i) => pages[i].evaluate(() => T.peers.length)));
      check(`four, ${name}: and is back for all, the others keep their links`, back && after.every((n, k) => n === before[[0, 2, 3][k]] + 1), `${await again.evaluate(() => Math.max(...T.peers.map((x) => x.at)))} ms`);
      for (const p of [...pages, again]) await p.context().close();
    }
    slow.close();
  },

  /** A phone on mobile data, in a game that sends a lot (a state of Packmates has 7000 characters). More copies than needed make a slow line slower still. */
  async slow() {
    const slow = await startLine({ delay: 500, rate: 16_000 }), s = await pair('relay', {}, { line: slow });
    const met = (await connected(s.second, 60_000)) && (await connected(s.first, 60_000));
    check('slow: they meet', met, `the second one connected after ${await s.second.evaluate(() => T.connectedAt)} ms, ${Math.round(slow.bytes.back / 1000)} kB came in`);
    await sleep(6000); // everything else that is opened at the start has gone through
    const median = (l) => [...l].sort((x, y) => x - y)[l.length >> 1], MOVES = 12;
    for (const [name, big, small, way] of [['a move of the others reaches the phone', s.first, s.second, 'back'], ['the phone runs the room', s.second, s.first, 'out']]) {
      for (const p of [big, small]) await p.evaluate(() => { T.got.length = T.sent = 0; T.times = {}; });
      const before = slow.bytes[way], size = await big.evaluate(async (moves) => {
        for (let i = 0; i < moves; i++) { T.t.send(T.state(++T.sent)); await new Promise((ok) => setTimeout(ok, 2500)); }
        return JSON.stringify(T.state(1)).length;
      }, MOVES);
      const all = await until(small, (n) => T.got.length >= n, MOVES, 30_000), times = await small.evaluate(() => Object.values(T.times).flat());
      const each = Math.round((slow.bytes[way] - before) / MOVES);
      check(`slow: ${name}: everything arrives, in order`, all && inOrder(await small.evaluate(() => T.got), MOVES), `${size} characters take ${median(times)} ms, at most ${Math.max(...times)} ms, ${each} bytes for each`);
      check(`slow: ${name}: the line stays free enough`, median(times) < 2000 && each < 14_000);
    }
    check('slow: nobody was lost meanwhile', (await Promise.all([s.first, s.second].map((p) => p.evaluate(() => T.links.length)))).every((n) => n === 0));
    await s.close();
    slow.close();
  },

  async flips() {
    const s = await pair('auto');
    await onPath(s.second, 'p2p'); await onPath(s.first, 'p2p');
    const pages = [s.first, s.second];
    const pumping = Promise.all(pages.map((p) => p.evaluate(() => T.pump(600, 60))));
    await sleep(1500);
    await s.first.evaluate(() => T.t.debug.killDirect()); // abrupt: the connection dies
    await sleep(5000);
    await Promise.all(pages.map((p) => p.evaluate(() => T.t.debug.blockDirect(true)))); // silent: packets vanish, nothing closes
    await pumping;
    await Promise.all(pages.map((p) => p.evaluate(() => T.pump(100, 20))));
    await sleep(3000);
    await Promise.all(pages.map((p) => p.evaluate(() => T.t.debug.blockDirect(false))));
    for (const [name, page] of [['first', s.first], ['second', s.second]]) {
      await until(page, () => T.got.length >= 700, null, 20000);
      const r = await page.evaluate(() => ({ got: T.got, volatile: T.volatile, peers: T.peers.length, phases: T.phases.map((p) => `${p.at}:${p.phase}/${p.path}`) }));
      check(`flips: the ${name} page received all 700 messages once and in order`, inOrder(r.got, 700), `${r.got.length} received, ${r.volatile} volatile, path ${r.phases.join(' ')}`);
      check(`flips: the ${name} page saw no extra peer event`, r.peers === 1);
    }
    const back = (await onPath(s.second, 'p2p', 45000)) && (await onPath(s.first, 'p2p', 10000));
    check('flips: returns to a direct connection afterwards', back);
    await s.close();
  },

  async reload() {
    for (const mode of ['auto', 'relay']) {
      const s = await pair(mode, {}, {}, ['', '']); // each load of a page has an id of its own, as in the real room
      await connected(s.first); await connected(s.second);
      for (const [name, page, other] of [['second', s.second, s.first], ['first', s.first, s.second]]) {
        const before = await other.evaluate(() => T.peers.length);
        const t0 = Date.now();
        await page.reload();
        await page.waitForFunction(() => window.T?.ready);
        const saw = await until(other, (n) => T.peers.length === n + 1 && T.t.status.phase === 'connected', before);
        const ms = Date.now() - t0;
        const ok = saw && (await connected(page)) && (await page.evaluate(() => T.peers.length)) === 1;
        check(`reload (${mode}): the ${name} page comes back and peer fires on both sides`, ok, `${ms} ms`);
        await other.evaluate(() => { T.got.length = 0; T.t.send({ n: 1 }); });
        const works = await until(page, () => T.got.includes(1), null, 8000);
        await page.evaluate(() => T.t.send({ n: 1 }));
        check(`reload (${mode}): messages flow both ways after that`, works && await until(other, () => T.got.includes(1), null, 8000));
        // It says goodbye while the browser closes it. That may get lost, and then its silence has to do.
        const at = Date.now(), quick = (await other.evaluate(() => T.t.links.length)) === 1, gone = quick || await until(other, () => T.t.links.filter((l) => l.live).length === 1, null, 12_000);
        check(`reload (${mode}): the page before it is gone`, gone, quick ? 'it said goodbye' : `noticed ${Date.now() - at} ms later`);
        if (!gone) await dump('the other one', other);
      }
      await s.close();
    }
  },

  async dropout() {
    for (const mode of ['relay', 'auto']) {
      const line = await startLine(), s = await pair(mode, {}, { line });
      await connected(s.first); await connected(s.second);
      if (mode === 'auto') await onPath(s.second, 'p2p');
      const cdp = await s.second.context().newCDPSession(s.second);
      // A phone that is locked for a while: no script runs at all, then the page continues.
      await cdp.send('Debugger.enable');
      await cdp.send('Debugger.pause');
      const noticed = await until(s.first, () => T.t.status.phase === 'reconnecting' && T.links.at(-1)?.live === false, null, 15000);
      await s.first.evaluate(() => T.pump(30, 20));
      await sleep(3000);
      await cdp.send('Debugger.resume');
      await cdp.send('Debugger.disable');
      const t0 = Date.now();
      const back = (await connected(s.first, 20000)) && (await connected(s.second, 20000));
      check(`dropout (${mode}): a frozen page is noticed, then picks up again`, noticed && back, `back ${Date.now() - t0} ms after waking`);
      await s.second.evaluate(() => T.pump(30, 20));
      await until(s.second, () => T.got.length >= 30, null, 10000); await until(s.first, () => T.got.length >= 30, null, 10000);
      const [a, b] = await Promise.all([s.first, s.second].map((p) => p.evaluate(() => ({ got: T.got, peers: T.peers.length }))));
      check(`dropout (${mode}): nothing sent meanwhile is lost, no extra peer event`, inOrder(b.got, 30) && inOrder(a.got, 30) && a.peers === 1 && b.peers === 1, `${b.got.length}/${a.got.length} received`);
      // Losing the network: every socket dies and new ones fail until it is back.
      await setOffline(s.second.context(), line, true);
      await s.first.evaluate(() => T.pump(10, 20));
      await sleep(9000);
      const during = await status(s.second);
      await setOffline(s.second.context(), line, false);
      const t1 = Date.now();
      const all = await until(s.second, () => T.got.length >= 40, null, 20000);
      const got = await s.second.evaluate(() => T.got);
      check(`dropout (${mode}): recovers after the network was gone for 9 s`, all && inOrder(got, 40), `${Date.now() - t1} ms after it returned; meanwhile: ${during.phase}/${during.path}, "${during.detail}"`);
      await s.close();
      line.close();
    }
  },

  /** Asleep for longer than anybody waits: both start afresh, and what is sent from then on arrives. */
  async forgotten() {
    const room = randomRoom(), first = await open(room, 'A', 'auto'), second = await open(room, 'B', 'auto');
    await connected(first); await connected(second);
    // Three minutes are long for a test: the first page forgets the other one at once when it falls silent.
    await first.evaluate(async () => { (await import(new URL('../../../js/core/net/config.js', location.href).href)).TIMING.forget = 0; });
    const cdp = await second.context().newCDPSession(second);
    await cdp.send('Debugger.enable');
    await cdp.send('Debugger.pause');
    const gone = await until(first, () => T.gone.some((g) => g.why === 'lost') && !T.t.links.length, null, 20000);
    await cdp.send('Debugger.resume');
    await cdp.send('Debugger.disable');
    const t0 = Date.now();
    const back = await until(first, () => T.peers.length === 2, null, 20000) && await until(second, () => T.peers.length === 2, null, 20000);
    check('forgotten: a page that slept too long is given up, and starts afresh when it wakes up', gone && back, `${Date.now() - t0} ms`);
    await Promise.all([first, second].map((p) => p.evaluate(() => { T.got.length = 0; T.sent = 0; })));
    await Promise.all([first, second].map((p) => p.evaluate(() => T.pump(20, 20))));
    const all = await until(first, () => T.got.length >= 20) && await until(second, () => T.got.length >= 20);
    check('forgotten: messages flow both ways again', all && inOrder(await first.evaluate(() => T.got), 20) && inOrder(await second.evaluate(() => T.got), 20));
    for (const p of [first, second]) await p.context().close();
  },

  async firewall() {
    const blocked = { blockPorts: true };
    for (const [name, h, g] of [['one of them', {}, blocked], ['both', blocked, blocked]]) {
      const s = await pair('relay', h, g);
      const ok = (await connected(s.second)) && (await connected(s.first));
      check(`firewall: only port 443 and no direct connection for ${name}: still connects`, ok, `${await s.second.evaluate(() => T.connectedAt)} ms`);
      if (!ok) { await dump('first', s.first); await dump('second', s.second); }
      const inUse = await s.second.evaluate(() => T.t.debug.info().brokers.filter((b) => b.endsWith(':open')));
      check('firewall: (test setup) the second one really has no MQTT broker', inUse.length > 0 && !inUse.some((b) => /emqx|hivemq|mosquitto|eclipse/.test(b)), inUse.join(' '));
      await Promise.all([s.first, s.second].map((p) => p.evaluate(() => T.pump(40, 250))));
      for (const [who, page] of [['first', s.first], ['second', s.second]]) {
        await until(page, () => T.got.length >= 40, null, 15000);
        const got = await page.evaluate(() => T.got);
        check(`firewall: the ${who} page received all 40 messages once and in order`, inOrder(got, 40), `${got.length} received, rtt ${(await status(page)).rtt} ms`);
      }
      await s.close();
    }
  },

  /** One direction fails on the brokers in use. The side that still hears everything must notice and find another way. */
  async deaf() {
    for (const who of ['first', 'second']) {
      const deaf = { on: false };
      const s = await pair('relay', who === 'first' ? { deaf } : {}, who === 'second' ? { deaf } : {});
      await connected(s.first); await connected(s.second);
      await sleep(2000);
      deaf.on = true;
      const page = s[who], other = who === 'first' ? s.second : s.first;
      await other.evaluate(() => T.pump(40, 500)); // 20 s of play
      const got = await until(page, () => T.got.length >= 40, null, 20000);
      check(`deaf: a page that stopped receiving on the main brokers still gets every message (the ${who})`, got && inOrder(await page.evaluate(() => T.got), 40), `${await page.evaluate(() => T.got.length)} of 40`);
      await sleep(8000);
      const [a, b] = await Promise.all([status(s.first), status(s.second)]);
      check(`deaf: both sides are connected again (the ${who})`, a.phase === 'connected' && b.phase === 'connected', `${a.phase}/${a.path}, ${b.phase}/${b.path}`);
      if (a.phase !== b.phase) { await dump('first', s.first); await dump('second', s.second); }
      await s.close();
    }
  },

  /** The direct link loses everything one side sends, while that side still hears the other. */
  async halfdirect() {
    for (const who of ['first', 'second']) {
      const s = await pair('auto');
      await onPath(s.first, 'p2p'); await onPath(s.second, 'p2p');
      const page = s[who], other = who === 'first' ? s.second : s.first;
      await page.evaluate(() => T.t.debug.blockDirect('out'));
      const t0 = Date.now();
      await page.evaluate(() => T.t.send({ n: ++T.sent }));
      const first = await until(other, () => T.got.length >= 1, null, 15000);
      const ms = Date.now() - t0;
      const relay = await onPath(page, 'relay', 8000);
      await page.evaluate(() => T.pump(20, 200));
      const all = await until(other, () => T.got.length >= 21, null, 15000);
      check(`halfdirect: a page whose direct link stopped sending moves to the relay (the ${who})`, first && relay && all && inOrder(await other.evaluate(() => T.got), 21), `first message after ${ms} ms`);
      await page.evaluate(() => T.t.debug.blockDirect(false));
      check('halfdirect: and returns to the direct link later', await onPath(page, 'p2p', 40000));
      await s.close();
    }
  },

  /** Connections that are open but dead. Before they were checked properly, a game stood still for 17 to 42 s here. */
  async outage() {
    for (const [name, mode, who, seconds, limit] of [
      ['one moves to another network', 'relay', ['second'], 3, 8000],
      ['both lose the network for 12 s, the direct link too', 'auto', ['first', 'second'], 12, 8000],
      ['what one sends no longer arrives, on any path', 'auto', ['first'], 0, 12000],
    ]) {
      const line = { first: await startLine(), second: await startLine() };
      const s = await pair(mode, { line: line.first }, { line: line.second });
      const pages = [s.first, s.second];
      const all = (fn, arg) => Promise.all(pages.map((p) => p.evaluate(fn, arg)));
      await Promise.all(pages.map((p) => (mode === 'auto' ? onPath(p, 'p2p') : connected(p))));
      await sleep(1500);
      const say = () => all(() => T.t.send({ n: ++T.sent }));
      if (mode === 'auto') await all(() => T.t.debug.blockDirect(true));
      for (const w of who) { if (seconds) line[w].down(); else line[w].mute(); }
      await say();
      await sleep(seconds * 1000);
      if (seconds) for (const w of who) line[w].elsewhere();
      if (mode === 'auto') await all(() => { T.t.debug.killDirect(); T.t.debug.blockDirect(false); });
      const t0 = Date.now();
      await say();
      const flowing = await Promise.all(pages.map((p) => until(p, () => T.got.length >= 2 && T.t.status.phase === 'connected', null, 45000)));
      const ms = Date.now() - t0;
      const ends = await all(() => ({ got: T.got, peers: T.peers.length }));
      check(`outage: ${name}: playing again within ${limit / 1000} s`, flowing.every(Boolean) && ms < limit, `${ms} ms`);
      check(`outage: ${name}: nothing lost, no extra peer event`, ends.every((e) => inOrder(e.got, 2) && e.peers === 1));
      if (ms >= limit) { await dump('first', s.first); await dump('second', s.second); }
      if (mode === 'auto' && seconds) check(`outage: ${name}: the direct link returns too`, (await onPath(s.first, 'p2p', 45000)) && (await onPath(s.second, 'p2p', 10000)), `${Date.now() - t0} ms`);
      await s.close();
      line.first.close(); line.second.close();
    }
  },

  /** Relays refuse large packets, so a large state goes out in pieces. What is played meanwhile arrives before or after it, in order. */
  async large() {
    for (const mode of ['relay', 'auto']) {
      const s = await pair(mode);
      await connected(s.second); await connected(s.first);
      if (mode === 'auto') { await onPath(s.first, 'p2p'); await onPath(s.second, 'p2p'); }
      for (const [from, to, who] of [[s.first, s.second, 'first'], [s.second, s.first, 'second']]) {
        const t0 = Date.now(), size = 200_000;
        const sum = await from.evaluate((size) => { const big = T.noise(size); T.t.send({ n: 1 }); T.t.send({ n: 2, big }); for (let n = 3; n <= 10; n++) T.t.send({ n }); return T.sum(big); }, size);
        const all = await until(to, () => T.got.length >= 10, null, 60_000), ms = Date.now() - t0, got = await to.evaluate(() => ({ got: T.got, big: T.big }));
        check(`large (${mode}): ${size} characters of the ${who} page arrive whole and in their place`, all && inOrder(got.got, 10) && JSON.stringify(got.big) === JSON.stringify([[size, sum]]), `${ms} ms, ${JSON.stringify(got.big)}`);
      }
      const quiet = await Promise.all([s.first, s.second].map((p) => p.evaluate(() => T.links.length + T.gone.length)));
      check(`large (${mode}): nobody was lost meanwhile`, quiet.every((n) => n === 0), quiet.join(' and '));
      await s.close();
    }
  },

  async close() {
    const s = await pair('auto');
    await onPath(s.second, 'p2p'); await connected(s.first);
    const t0 = Date.now();
    await s.second.evaluate(() => T.t.close());
    const noticed = await until(s.first, () => T.t.status.phase === 'waiting', null, 10000);
    check('close: the other one notices', noticed, `${Date.now() - t0} ms, ${(await status(s.first)).detail}`);
    await sleep(1500);
    const left = await s.second.evaluate(() => T.t.debug.openSockets());
    check('close: no sockets stay open', left === 0, `${left} open`);
    await s.close();
  },
};

const started = Date.now();
for (const [name, run] of onlyNamed(Object.entries(tests), filters)) {
  try { await run(); } catch (err) { check(`${name}: finished without an exception`, false, err.message); }
}
console.log(`\n${failed ? `${failed} check(s) FAILED` : 'All checks passed'} in ${Math.round((Date.now() - started) / 1000)} s`);
await browser.close();
server?.close();
process.exit(failed ? 1 : 0);
