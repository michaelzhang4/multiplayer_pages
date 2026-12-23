// All relay servers behind one publish/subscribe surface: MQTT brokers first, Nostr relays as a backup.
import { createMqttSocket } from './mqtt.js';
import { createNostrSocket } from './nostr.js';

/**
 * @param {{ mqtt: string[], nostr: string[] }} urls
 * @param {{ onOpen(i: number): void, onClose(i: number): void }} events
 */
export function createBrokers({ mqtt, nostr }, events) {
  const handlers = new Map(); // topic -> Set<fn(bytes, index)>
  let firstOpen;
  const ready = new Promise((ok) => { firstOpen = ok; });
  const open = (create, url, i) => create(url, {
    onOpen() { firstOpen(); events.onOpen(i); },
    onClose() { events.onClose(i); },
    onMessage(topic, bytes) { for (const fn of [...(handlers.get(topic) ?? [])]) fn(bytes, i); },
  });
  const sockets = [
    ...mqtt.map((url, i) => open(createMqttSocket, url, i)),
    ...nostr.map((url, i) => open(createNostrSocket, url, mqtt.length + i)),
  ];
  return {
    ready,
    sockets,
    get openCount() { return sockets.filter((s) => s.open).length; },
    subscribe(topic, fn) {
      if (!handlers.has(topic)) { handlers.set(topic, new Set()); for (const s of sockets) s.subscribe(topic); }
      handlers.get(topic).add(fn);
      return () => {
        const set = handlers.get(topic);
        if (!set?.delete(fn) || set.size) return;
        handlers.delete(topic);
        for (const s of sockets) s.unsubscribe(topic);
      };
    },
    /** @param {{ only?: number[], backup?: boolean }} where  default: every open MQTT broker, or the backups if there is none */
    publish(topic, bytes, { only, backup = false } = {}) {
      const spare = backup || !sockets.some((s) => s.open && !s.backup);
      sockets.forEach((s, i) => { if (only ? only.includes(i) : !s.backup || spare) s.publish(topic, bytes); });
    },
    wake() { for (const s of sockets) s.wake(); },
    close() { handlers.clear(); for (const s of sockets) s.close(); },
  };
}
