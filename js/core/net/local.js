// BroadcastChannel transport: any number of pages in the same browser. For development and tests (?net=local).
// Same interface as connection.js (see ARCHITECTURE.md, "Transport").
import { randomId } from '../rng.js';
import { createEmitter } from './emitter.js';

const BEAT_MS = 1000;
const DEAD_MS = 3500;
const CHECK_MS = 1500; // the same, for a page somebody has asked about

export function createLocalTransport({ room, lag = 0, me = randomId(10) }) {
  const channel = new BroadcastChannel(`mp-local:${room}`), events = createEmitter();
  const links = new Map(); // page id -> { id, live, asked, patience, rtt }. asked: when I asked for a sign of life that has not come yet
  let status = { phase: 'connecting', path: 'local', rtt: null, detail: 'Looking for other tabs' }, closed = false, started = false;

  const post = (msg) => { if (!closed) channel.postMessage({ ...msg, from: me }); };
  function refresh() {
    const all = [...links.values()], live = all.find((l) => l.live);
    const next = live ? { phase: 'connected', path: 'local', rtt: live.rtt, detail: 'Connected on this device' }
      : { phase: all.length ? 'reconnecting' : started ? 'waiting' : 'connecting', path: 'local', rtt: null, detail: all.length ? 'The other tab stopped answering' : 'Waiting for another tab' };
    if (Object.keys(next).every((k) => next[k] === status[k])) return;
    status = next;
    events.emit('status', { ...status });
  }

  function link(id) {
    if (links.has(id)) return;
    links.set(id, { id, live: true, asked: 0, patience: DEAD_MS, rtt: null });
    refresh();
    events.emit('peer', { id });
    beat(links.get(id));
  }
  function setLive(l, live) {
    if (l.live === live) return;
    l.live = live;
    refresh();
    events.emit('link', { id: l.id, live, silent: l.asked ? Math.round(performance.now() - l.asked) : 0 });
  }

  function handle(m) {
    if (closed || !m || m.from === me || (m.to && m.to !== me)) return;
    if (m.k === 'hello') { post({ k: 'welcome', to: m.from }); return link(m.from); }
    if (m.k === 'welcome') return link(m.from);
    const l = links.get(m.from);
    if (!l) { if (m.k !== 'bye') post({ k: 'hello', to: m.from }); return; } // it knows me, and I do not know it: start again
    if (m.k === 'bye') { links.delete(l.id); refresh(); events.emit('gone', { id: l.id, why: 'bye' }); return; }
    if (l.asked) { l.rtt = Math.round(performance.now() - l.asked); l.asked = 0; l.patience = DEAD_MS; }
    setLive(l, true);
    if (m.k === 'ping') post({ k: 'pong', to: l.id });
    if (m.k === 'pong') refresh();
    if (m.k === 'msg') events.emit('message', m.d, l.id);
  }

  function beat(l) {
    if (closed || !links.has(l.id)) return;
    if (l.asked && performance.now() - l.asked > l.patience) setLive(l, false);
    if (!l.asked || !l.live) { l.asked ||= performance.now(); post({ k: 'ping', to: l.id }); }
  }
  function round() {
    if (!started || !links.size) post({ k: 'hello' }); // the first time always: whoever has found me already may not be the only one
    started = true;
    for (const l of [...links.values()]) beat(l);
    refresh();
  }

  channel.onmessage = (e) => { if (lag > 0) setTimeout(handle, lag, e.data); else handle(e.data); };
  const timer = setInterval(round, BEAT_MS);
  const onHide = () => post({ k: 'bye' });
  globalThis.addEventListener?.('pagehide', onHide);
  setTimeout(round, 0); // after the caller has subscribed

  return {
    me,
    get status() { return { ...status }; },
    get links() { return [...links.values()].map(({ id, live, rtt }) => ({ id, live, rtt, path: 'local' })); },
    on: events.on,
    /** @param {{ to?: string }=} where  to one page, or to all of them */
    send(msg, { to } = {}) { for (const id of to ? [to] : links.keys()) if (links.has(id)) post({ k: 'msg', to: id, d: msg }); },
    /** Is it still there? The answer is an event `link` if it is not. */
    check(id) { const l = links.get(id); if (!l?.live) return; l.patience = CHECK_MS; beat(l); setTimeout(() => { if (links.get(id) === l) beat(l); }, CHECK_MS + 100); },
    close() {
      if (closed) return;
      post({ k: 'bye' });
      closed = true;
      clearInterval(timer);
      globalThis.removeEventListener?.('pagehide', onHide);
      channel.close();
      events.clear();
    },
  };
}

export const createTransport = createLocalTransport;
