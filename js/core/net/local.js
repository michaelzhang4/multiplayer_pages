// BroadcastChannel transport: two pages in the same browser. For development and tests (?net=local).
// Same interface as js/core/net/index.js (see ARCHITECTURE.md, "Transport").
import { randomId } from '../rng.js';

const BEAT_MS = 1000;
const DEAD_MS = 3500;

export function createLocalTransport({ room, role, clientId, lag = 0 }) {
  const me = randomId(10);
  const channel = new BroadcastChannel(`mp-local:${room}`);
  const subs = { message: new Set(), peer: new Set(), status: new Set(), lead: new Set(), yield: new Set() }; // the last two never happen here: the tabs of one browser settle it by themselves
  const status = { phase: 'connecting', path: 'local', rtt: null, detail: 'Looking for the other tab' };
  let partner = null; // { iid, cid }
  let pingSent = 0;   // time of the ping that is still unanswered, 0 if none
  let closed = false;

  const emit = (type, value) => { for (const fn of [...subs[type]]) fn(value); };
  const post = (msg) => { if (!closed) channel.postMessage({ ...msg, from: me }); };
  const hello = () => post({ k: 'hello', role, cid: clientId });

  function setStatus(patch) {
    if (Object.entries(patch).every(([k, v]) => status[k] === v)) return;
    Object.assign(status, patch);
    emit('status', { ...status });
  }

  function accept(iid, cid) {
    const isNew = partner?.iid !== iid;
    partner = { iid, cid };
    pingSent = 0;
    setStatus({ phase: 'connected', detail: 'Connected on this device' });
    if (isNew) { emit('peer', { clientId: cid }); beat(); }
  }

  function handle(m) {
    if (closed || !m || m.from === me || (m.to && m.to !== me)) return;
    if (m.k === 'hello' && m.role !== role) {
      if (role === 'guest') return hello(); // the host just appeared: introduce myself
      if (partner && partner.iid !== m.from && partner.cid !== m.cid && status.phase === 'connected') return post({ k: 'full', to: m.from });
      post({ k: 'welcome', to: m.from, cid: clientId });
      return accept(m.from, m.cid);
    }
    if (m.k === 'welcome' && role === 'guest') return accept(m.from, m.cid);
    if (m.k === 'full' && role === 'guest') return setStatus({ phase: 'full', detail: 'Two players are already in this room' });
    if (!partner || m.from !== partner.iid) return;
    if (m.k === 'bye') return setStatus({ phase: 'reconnecting', rtt: null, detail: 'The other tab closed' });
    if (m.k === 'ping') return post({ k: 'pong', to: m.from });
    if (m.k === 'pong' && pingSent) {
      const rtt = Math.round(performance.now() - pingSent);
      pingSent = 0;
      return setStatus({ phase: 'connected', rtt, detail: 'Connected on this device' });
    }
    if (m.k === 'msg') emit('message', m.d);
  }

  function beat() {
    if (closed) return;
    if (!partner || status.phase === 'full') {
      if (role === 'guest') hello();
      if (status.phase === 'connecting') setStatus({ phase: 'waiting', detail: role === 'host' ? 'Waiting for your partner' : 'Waiting for the host' });
      return;
    }
    if (status.phase === 'reconnecting') hello();
    if (pingSent) {
      if (performance.now() - pingSent > DEAD_MS) setStatus({ phase: 'reconnecting', rtt: null, detail: 'The other tab stopped answering' });
      if (status.phase !== 'reconnecting') return;
    }
    pingSent = performance.now();
    post({ k: 'ping', to: partner.iid });
  }

  channel.onmessage = (e) => { if (lag > 0) setTimeout(handle, lag, e.data); else handle(e.data); };
  const timer = setInterval(beat, BEAT_MS);
  const onHide = () => post({ k: 'bye' });
  globalThis.addEventListener?.('pagehide', onHide);
  setTimeout(() => { hello(); beat(); }, 0); // after the caller has subscribed

  return {
    get status() { return { ...status }; },
    send(msg) { if (partner) post({ k: 'msg', to: partner.iid, d: msg }); },
    on(type, fn) { subs[type].add(fn); return () => subs[type].delete(fn); },
    close() {
      if (closed) return;
      post({ k: 'bye' });
      closed = true;
      clearInterval(timer);
      globalThis.removeEventListener?.('pagehide', onHide);
      channel.close();
    },
  };
}

export const createTransport = createLocalTransport;
