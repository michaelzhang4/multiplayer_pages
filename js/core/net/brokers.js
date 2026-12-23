// All relay servers behind one publish/subscribe surface: MQTT brokers first, Nostr relays as a backup.
import { createMqttSocket } from './mqtt.js';
import { createNostrSocket } from './nostr.js';

const LOOK_EVERY = 5000;
const PATIENCE = 2000; // a server that takes longer to answer gets a second connection lined up. More on a slow network

/**
 * @param {{ mqtt: string[], nostr: string[] }} urls
 * @param {{ onOpen(i: number): void, onClose(i: number): void }} events
 */
export function createBrokers({ mqtt, nostr }, events) {
  const handlers = new Map(); // topic -> Set<fn(bytes, index)>
  let firstOpen;
  const ready = new Promise((ok) => { firstOpen = ok; });
  const servers = [...mqtt.map((url) => [createMqttSocket, url]), ...nostr.map((url) => [createNostrSocket, url])];
  const connect = ([create, url], i) => {
    const socket = create(url, {
      onOpen() {
        if (spares.get(i) === socket) { spares.delete(i); sockets[i].close(); sockets[i] = socket; } // the replacement works: switch over
        firstOpen();
        events.onOpen(i);
      },
      onClose() { if (sockets[i] === socket) events.onClose(i); },
      onMessage(topic, bytes) { for (const fn of [...(handlers.get(topic) ?? [])]) fn(bytes, i); },
    });
    for (const topic of handlers.keys()) socket.subscribe(topic);
    return socket;
  };
  const spares = new Map(); // index -> a replacement being connected, see look()
  const sockets = [];
  servers.forEach((server, i) => { sockets[i] = connect(server, i); });

  // A connection can die without closing: the player walked out of the Wi-Fi, a laptop slept, a router forgot about it.
  // The browser may take minutes to notice, so every server is asked for a sign of life now and then. One that does not
  // answer may also just be slow, so it stays in use until its replacement works.
  const replace = (i) => { if (spares.has(i)) spares.get(i).hurry(); else spares.set(i, connect(servers[i], i)); };
  const patience = (s) => Math.min(8000, Math.max(PATIENCE, 3 * s.took));
  function look(trouble = false) {
    sockets.forEach((s, i) => {
      if (s.open && s.askedAt && Date.now() - s.askedAt > patience(s)) return replace(i);
      if (spares.has(i) && s.open && !s.askedAt) { spares.get(i).close(); spares.delete(i); } // it was only slow
      if (s.open) s.ask(trouble); else if (trouble) s.hurry();
    });
  }
  const timer = setInterval(look, LOOK_EVERY);

  return {
    ready,
    sockets,
    get openCount() { return sockets.filter((s) => s.open).length; },
    subscribe(topic, fn) {
      if (!handlers.has(topic)) { handlers.set(topic, new Set()); for (const s of [...sockets, ...spares.values()]) s.subscribe(topic); }
      handlers.get(topic).add(fn);
      return () => {
        const set = handlers.get(topic);
        if (!set?.delete(fn) || set.size) return;
        handlers.delete(topic);
        for (const s of [...sockets, ...spares.values()]) s.unsubscribe(topic);
      };
    },
    /** @param {{ only?: number[], backup?: boolean }} where  default: every open MQTT broker, or the backups if there is none */
    publish(topic, bytes, { only, backup = false } = {}) {
      const spare = backup || !sockets.some((s) => s.open && !s.backup);
      sockets.forEach((s, i) => { if (only ? only.includes(i) : !s.backup || spare) s.publish(topic, bytes); });
    },
    /** Nothing gets through although it should: check every connection now, and do not sit out any backoff. */
    check() { look(true); },
    /** The network or the page just came back: attempts from before that are worthless. */
    wake() { look(true); for (const s of [...sockets, ...spares.values()]) s.hurry(1500, 0); },
    get inUse() { return [...sockets, ...spares.values()].filter((s) => s.socket && s.socket.readyState < 2).length; },
    close() { clearInterval(timer); handlers.clear(); for (const s of [...sockets, ...spares.values()]) s.close(); spares.clear(); },
  };
}
