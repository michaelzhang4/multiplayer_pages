// Pages that were opened before a room was for four (from PROTOCOL 7 on) still listen to the topics of that time and would wait there for ever.
// They are answered in their own language, just far enough to say that there is a newer version: then they show "Refresh to play together".
// This file can go when nobody has such a page open any more, a few weeks after the release.
import { PROTOCOL } from '../../config.js';
import { randomId } from '../rng.js';
import { packetId, seal, unseal } from './crypto.js';

const AGAIN_MS = 15_000; // in case the first answer got lost
const GONE_MS = 75_000;  // in the background a page may speak only once a minute

/** @param {{ secrets: object, brokers: object, onChange: () => void }} o  @returns {{ readonly there: boolean }}  whether such a page is open somewhere */
export function answerOldPages({ secrets: { key, toHost, toGuest }, brokers, onChange }) {
  const me = randomId(10), seen = new Set(), told = new Map(), heard = new Map(); // told, heard: page -> when
  // `by`: the other new pages of the room listen here, too, and are not to answer what only sounds like an old page
  const send = async (topic, packet) => brokers.publish(topic, await seal(key, JSON.stringify({ f: me, by: 4, ...packet })), { backup: true });
  const newer = (x) => ({ x, t: 'd', s: 1, m: [{ t: 'version', v: PROTOCOL }], a: 0 }); // the first message of a pairing

  async function hear(bytes) {
    const id = packetId(bytes), now = Date.now();
    if (seen.has(id)) return;
    seen.add(id);
    if (seen.size > 500) seen.delete(seen.values().next().value);
    let m;
    try { m = JSON.parse(await unseal(key, bytes)); } catch { return; }
    if (typeof m?.f !== 'string' || m.f === me || m.by) return;
    if (m.t === 'bye') { if (heard.delete(m.f)) onChange(); return; }
    const isNew = !heard.has(m.f);
    heard.set(m.f, now);
    if (heard.size > 50) heard.delete(heard.keys().next().value);
    if (isNew) onChange();
    if (m.t === 'welcome' && m.o === me) return send(toHost, newer(m.x));
    if (m.t !== 'hello' || now - (told.get(m.f) ?? 0) < AGAIN_MS) return;
    told.set(m.f, now);
    if (told.size > 50) told.delete(told.keys().next().value);
    if (m.r === 'host') return send(toHost, { t: 'hello', r: 'guest', c: me, at: now }); // it welcomes a guest, see above
    const x = randomId(8);
    await send(toGuest, { t: 'welcome', o: m.f, x, c: me, at: now });
    await send(toGuest, newer(x));
  }
  for (const topic of [toHost, toGuest]) brokers.subscribe(topic, (bytes) => { hear(bytes).catch(() => {}); });

  return {
    get there() {
      for (const [id, at] of heard) if (Date.now() - at > GONE_MS) heard.delete(id);
      return heard.size > 0;
    },
  };
}
