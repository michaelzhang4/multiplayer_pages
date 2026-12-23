// Tiny MQTT 3.1.1 client over WebSocket: QoS 0 publish/subscribe, keep-alive, automatic reconnect.
// Public brokers only need this much, and a full client library would be 50 times larger.

const utf8 = new TextEncoder();
const text = new TextDecoder();
const CONNECT_TIMEOUT = 9000;
const KEEPALIVE = 25000; // how often we ping; the broker is told 60 s, so one throttled background minute is fine
const PROBE_TIMEOUT = 5000;
const MAX_BACKOFF = 30000;

const str = (s) => { const b = utf8.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

function packet(header, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const head = [header];
  let n = size;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; head.push(d); } while (n);
  const out = new Uint8Array(head.length + size);
  out.set(head);
  let at = head.length;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function encodePublish(topic, bytes) { return packet(0x30, str(topic), bytes); }

/** Splits a byte stream into MQTT packets; WebSocket frames do not have to line up with them. */
export function createParser(onPacket) {
  let buf = new Uint8Array(0);
  return (chunk) => {
    if (buf.length) { const joined = new Uint8Array(buf.length + chunk.length); joined.set(buf); joined.set(chunk, buf.length); buf = joined; } else buf = chunk;
    for (;;) {
      let len = 0, mul = 1, i = 1, byte = 128;
      while (byte & 128) { if (i >= buf.length || i > 4) return; byte = buf[i++]; len += (byte & 127) * mul; mul *= 128; }
      if (buf.length < i + len) return;
      const body = buf.subarray(i, i + len);
      const head = buf[0];
      buf = buf.subarray(i + len);
      onPacket(head >> 4, body, head & 15);
    }
  };
}

/**
 * @param {string} url
 * @param {{ onOpen(): void, onClose(): void, onMessage(topic: string, bytes: Uint8Array): void }} handlers
 */
export function createMqttSocket(url, handlers) {
  const topics = new Set();
  let ws = null, open = false, closed = false, failures = 0, packetNo = 0, subNo = 0;
  let connectTimer, retryTimer, keepTimer, probeTimer, triedAt = 0;

  const write = (bytes) => { if (ws?.readyState === 1) { ws.send(bytes); return true; } return false; };
  const subscribe = (list) => {
    packetNo = (packetNo % 65535) + 1;
    write(packet(0x82, [packetNo >> 8, packetNo & 255], ...list.map((t) => [...str(t), 0])));
    return packetNo;
  };

  function connect() {
    clearTimeout(retryTimer);
    if (closed || ws) return;
    let sock;
    try { sock = new WebSocket(url, 'mqtt'); } catch { return retry(); }
    ws = sock;
    triedAt = Date.now();
    sock.binaryType = 'arraybuffer';
    connectTimer = setTimeout(() => drop(sock), CONNECT_TIMEOUT);
    sock.onopen = () => {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');
      write(packet(0x10, str('MQTT'), [4, 2, 0, 60], str(id))); // clean session, 60 s keep-alive
    };
    const parse = createParser((type, body, flags) => {
      if (type === 2) { // CONNACK
        if (body[1] !== 0) return drop(sock);
        if (topics.size) subNo = subscribe([...topics]); else ready();
      } else if (type === 9) { // SUBACK: only now can we receive, so only now is the broker usable
        if (!open && ((body[0] << 8) | body[1]) === subNo) ready();
      } else if (type === 3) { // PUBLISH
        const n = (body[0] << 8) | body[1];
        handlers.onMessage(text.decode(body.subarray(2, 2 + n)), body.slice(2 + n + (flags & 6 ? 2 : 0)));
      }
    });
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      clearTimeout(probeTimer); probeTimer = undefined; // any traffic proves the socket is alive
      parse(new Uint8Array(e.data));
    };
    sock.onclose = sock.onerror = () => drop(sock);
  }

  function ready() {
    clearTimeout(connectTimer);
    open = true;
    failures = 0;
    clearInterval(keepTimer);
    keepTimer = setInterval(probe, KEEPALIVE);
    handlers.onOpen();
  }

  function drop(sock) {
    if (ws !== sock) return;
    ws = null;
    sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
    try { sock.close(); } catch { /* already closed */ }
    clearTimeout(connectTimer); clearTimeout(probeTimer); clearInterval(keepTimer);
    probeTimer = undefined;
    const was = open;
    open = false;
    if (was) handlers.onClose();
    retry();
  }

  function retry() {
    if (closed) return;
    const wait = Math.min(MAX_BACKOFF, 1000 * 2 ** failures++) * (0.6 + Math.random() * 0.4);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, wait);
  }

  /** Ask the broker for a sign of life; reconnect if there is none. */
  function probe() {
    if (!open || probeTimer) return;
    const sock = ws;
    write(new Uint8Array([0xc0, 0]));
    probeTimer = setTimeout(() => drop(sock), PROBE_TIMEOUT);
  }

  connect();
  return {
    url,
    get open() { return open; },
    get socket() { return ws; },
    subscribe(topic) { topics.add(topic); if (open) subscribe([topic]); },
    unsubscribe(topic) {
      if (!topics.delete(topic) || !open) return;
      packetNo = (packetNo % 65535) + 1;
      write(packet(0xa2, [packetNo >> 8, packetNo & 255], str(topic)));
    },
    publish(topic, bytes) { return open && write(encodePublish(topic, bytes)); },
    /** The network or the page just came back: do not sit out the backoff. */
    wake() {
      if (open) return probe();
      failures = 0;
      if (ws && Date.now() - triedAt > 1500) drop(ws); // that attempt started on the network we just left
      if (!ws) connect();
    },
    close() {
      closed = true;
      const sock = ws;
      for (const t of [connectTimer, retryTimer, probeTimer]) clearTimeout(t);
      clearInterval(keepTimer);
      if (!sock) return;
      write(new Uint8Array([0xe0, 0]));
      ws = null; open = false;
      sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
      try { sock.close(); } catch { /* already closed */ }
    },
  };
}
