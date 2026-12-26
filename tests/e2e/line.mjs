// The internet connection of one person, and how it fails. For net.mjs and flow.mjs.
import http from 'node:http';
import net from 'node:net';

/**
 * One player's internet connection, as a proxy that can go silent without closing anything. That is what happens when
 * somebody walks out of the Wi-Fi or a laptop sleeps, and "offline" in the browser does not imitate it: there every
 * connection closes at once, see setOffline(). (The direct link does not use the proxy, see blockDirect and killDirect.)
 * Chrome lets about 34 connections through one proxy at a time, and a page has about ten: so no more than three tabs on one line.
 * @param {{ delay?: number, rate?: number }} [slow]  ms more each way, and how many bytes a second fit through
 */
export async function startLine({ delay = 0, rate = Infinity } = {}) {
  const tunnels = new Set();
  const retries = [0, 1000, 3000, 7000, 15000]; // when an operating system repeats an unanswered connection attempt
  let up = true, gone = false;
  const flow = (t, out, back) => { if (t.dead) return; t.page[out ? 'resume' : 'pause'](); t.server[back ? 'resume' : 'pause'](); };
  const free = { out: 0, back: 0 }, bytes = { out: 0, back: 0 }; // everything this player does shares one line
  const pass = (way, to, data) => {
    bytes[way] += data.length;
    if (!delay && rate === Infinity) return to.write(data);
    free[way] = Math.max(free[way], Date.now()) + (data.length / rate) * 1000;
    return setTimeout(() => { if (!to.destroyed) to.write(data); }, free[way] - Date.now() + delay);
  };
  const proxy = http.createServer((req, res) => { res.writeHead(405); res.end(); });
  proxy.on('connect', (req, page) => {
    page.on('error', () => {});
    if (gone) { page.destroy(); return; }
    const dial = (n) => {
      if (page.destroyed) return;
      if (!up) { if (n + 1 < retries.length) setTimeout(dial, retries[n + 1] - retries[n], n + 1); return; }
      const at = req.url.lastIndexOf(':');
      const server = net.connect(Number(req.url.slice(at + 1)), req.url.slice(0, at));
      const t = { page, server, dead: false };
      const end = () => { tunnels.delete(t); page.destroy(); server.destroy(); };
      server.on('error', end); server.on('close', end); page.on('close', end);
      server.on('data', (d) => pass('back', page, d)); page.on('data', (d) => pass('out', server, d));
      flow(t, false, false);
      server.on('connect', () => { page.write('HTTP/1.1 200 OK\r\n\r\n'); if (up) flow(t, true, true); });
      tunnels.add(t);
    };
    dial(0);
  });
  await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
  return {
    settings: { server: `http://127.0.0.1:${proxy.address().port}`, bypass: 'localhost,127.0.0.1' },
    bytes,
    down() { up = false; for (const t of tunnels) flow(t, false, false); },
    /** Back on another network: new connections work, the old ones never say another word. */
    elsewhere() { up = true; for (const t of tunnels) t.dead = true; },
    /** Everything closes at once, and nothing new opens until mend(). */
    cut() { gone = true; for (const t of tunnels) { t.page.destroy(); t.server.destroy(); } },
    mend() { gone = false; },
    /** What is open keeps receiving, but nothing sent over it arrives any more. */
    mute() { for (const t of tunnels) { flow(t, false, true); t.dead = true; } },
    close() { for (const t of tunnels) { t.page.destroy(); t.server.destroy(); } proxy.close(); },
  };
}

/**
 * No network, the way a browser notices it: every connection closes, new ones fail, and the page hears "offline".
 * Playwright's context.setOffline alone is a trap. If a WebSocket of that person is still open and hears something, and be it
 * only the answer to its close(), Chrome (159) runs in circles for up to a minute, in the one process that carries the network
 * of all its pages: everybody else waits for seconds as well, and direct links die of it. So their line is cut first.
 */
export async function setOffline(context, line, on) {
  if (on) { line.cut(); await new Promise((ok) => setTimeout(ok, 100)); } else line.mend();
  await context.setOffline(on);
}
