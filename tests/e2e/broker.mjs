// Stands in for the public brokers, so that pages in several browsers can meet without leaving this computer:
//   const relay = broker(); await context.routeWebSocket(/^wss:/, relay.join);   and the pages with ?net=relay
// What a page sends while it closes does not get through, so the others do not hear its goodbye.
import { createParser, encodePublish } from '../../js/core/net/mqtt.js';

/** An MQTT broker in place of the public ones. It hangs up on whoever sends a packet above the limit, as they do. */
export function broker(limit = 100_000) {
  const clients = new Set(), it = { sizes: [], hungUp: 0 };
  it.join = (ws) => {
    if (!/emqx|hivemq/.test(ws.url())) return ws.close();
    const me = { topics: new Set(), url: ws.url(), send: (...bytes) => ws.send(Buffer.from(bytes)), pass: (bytes) => ws.send(Buffer.from(bytes)) };
    clients.add(me);
    const parse = createParser((type, body) => {
      const name = (at) => { const n = (body[at] << 8) | body[at + 1]; return [Buffer.from(body.subarray(at + 2, at + 2 + n)).toString(), at + 2 + n]; };
      if (type === 1) me.send(0x20, 2, 0, 0);
      if (type === 12) me.send(0xd0, 0);
      if (type === 8) { const list = []; for (let at = 2; at < body.length;) { const [topic, end] = name(at); list.push(topic); at = end + 1; } for (const topic of list) me.topics.add(topic); me.send(0x90, 2 + list.length, body[0], body[1], ...list.map(() => 0)); }
      if (type === 10) me.topics.delete(name(2)[0]);
      if (type === 3) {
        it.sizes.push(body.length);
        if (body.length > limit) { it.hungUp++; clients.delete(me); return ws.close(); }
        const [topic, end] = name(0);
        for (const c of clients) if (c.url === me.url && c.topics.has(topic)) c.pass(encodePublish(topic, body.slice(end)));
      }
      return undefined;
    });
    ws.onMessage((data) => parse(new Uint8Array(typeof data === 'string' ? Buffer.from(data) : data)));
    ws.onClose(() => clients.delete(me));
    return undefined;
  };
  return it;
}
