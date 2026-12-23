// Backup relay on port 443, with the same interface as mqtt.js. Some office, school and hotel networks block the
// ports MQTT brokers use, and often direct connections as well. Nostr relays forward short-lived events, which is
// all we need. They are run by volunteers and rate limited, so connection.js uses them only when nothing else works.

const CONNECT_TIMEOUT = 9000;
const ASK_EVERY = 45000;
const MAX_BACKOFF = 60000;

const toBase64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const fromBase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

/** @param {{ onOpen(): void, onClose(): void, onMessage(topic: string, bytes: Uint8Array): void }} handlers */
export function createNostrSocket(url, handlers) {
  const topics = new Set();
  const subId = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
  let ws = null, open = false, closed = false, failures = 0, quietUntil = 0;
  let connectTimer, retryTimer, triedAt = 0, askedAt = 0, answeredAt = 0, took = 0;
  let lib = null, signer = null;
  let live = false; // false while the relay may still be sending stored events

  const write = (data) => { if (ws?.readyState === 1) { ws.send(data); return true; } return false; };
  // Only what is sent from now on. Several relays keep "short-lived" events for minutes and would replay them,
  // which looks like a page that is long gone knocking on the door.
  const request = () => {
    live = false;
    write(JSON.stringify(['REQ', subId, { kinds: [...new Set([...topics].map(lib.topicToKind))], '#x': [...topics], limit: 0 }]));
  };

  async function connect() {
    clearTimeout(retryTimer);
    if (closed || ws) return;
    try { lib ??= await import('../../vendor/trystero.js'); } catch { return retry(); } // event signing lives in the bundle
    signer ??= lib.createSigner(); // a throwaway key per page
    if (closed || ws) return;
    let sock;
    try { sock = new WebSocket(url); } catch { return retry(); }
    ws = sock;
    triedAt = Date.now();
    connectTimer = setTimeout(() => drop(sock), CONNECT_TIMEOUT);
    sock.onopen = () => { if (topics.size) request(); };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!Array.isArray(msg)) return;
      if (msg[0] === 'EOSE' && msg[1] === subId) { live = true; ready(); }
      else if (msg[0] === 'EOSE') { // the answer to ask()
        if (askedAt) { answeredAt = Date.now(); took = answeredAt - askedAt; askedAt = 0; }
        write(JSON.stringify(['CLOSE', msg[1]]));
      }
      else if (msg[0] === 'CLOSED' && msg[1] === subId) drop(sock);
      else if (msg[0] === 'OK' && msg[2] === false && !/^duplicate/.test(msg[3])) quietUntil = Date.now() + 5000; // slow down
      else if (msg[0] === 'EVENT' && live && typeof msg[2]?.content === 'string') {
        const topic = msg[2].tags?.find?.((t) => t[0] === 'x')?.[1];
        if (!topics.has(topic)) return;
        try { handlers.onMessage(topic, fromBase64(msg[2].content)); } catch { /* not base64: not ours */ }
      }
    };
    sock.onclose = sock.onerror = () => drop(sock);
  }

  function ready() {
    clearTimeout(connectTimer);
    if (open) return;
    open = true;
    failures = 0;
    askedAt = 0;
    answeredAt = Date.now();
    took = (answeredAt - triedAt) / 4;
    handlers.onOpen();
  }

  function drop(sock) {
    if (ws !== sock) return;
    release();
    const was = open;
    open = false;
    if (was) handlers.onClose();
    retry();
  }

  function release() {
    const sock = ws;
    ws = null;
    clearTimeout(connectTimer);
    askedAt = 0;
    if (!sock) return;
    sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
    try { sock.close(); } catch { /* already closed */ }
  }

  function retry() {
    if (closed) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, Math.min(MAX_BACKOFF, 2000 * 2 ** failures++) * (0.6 + Math.random() * 0.4));
  }

  connect();
  return {
    url,
    backup: true,
    get open() { return open; },
    get socket() { return ws; },
    subscribe(topic) { topics.add(topic); if (ws?.readyState === 1) request(); },
    unsubscribe(topic) { topics.delete(topic); if (ws?.readyState === 1 && topics.size) request(); },
    publish(topic, bytes) {
      if (!open || Date.now() < quietUntil) return false;
      lib.createEvent(topic, toBase64(bytes), signer).then(write, () => {});
      return true;
    },
    get askedAt() { return askedAt; }, // these four: see mqtt.js
    get took() { return took; },
    /** An empty query makes the relay answer, which is the only liveness check browsers allow here. */
    ask(soon) {
      if (!open || askedAt || Date.now() - answeredAt < (soon ? 5000 : ASK_EVERY)) return;
      askedAt = Date.now();
      write(JSON.stringify(['REQ', `${subId}p`, { kinds: [20000], '#x': ['-'], limit: 1 }]));
    },
    hurry(age = Math.min(CONNECT_TIMEOUT, 4000 + 2000 * failures), pause = 2500) {
      const waited = Date.now() - triedAt;
      if (open || closed) return;
      if (!pause) failures = 0;
      if (ws && waited > age) drop(ws);
      if (!ws && waited >= pause) connect();
    },
    close() { closed = true; open = false; clearTimeout(retryTimer); release(); },
  };
}
