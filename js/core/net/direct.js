// Direct browser-to-browser links (WebRTC through Trystero).
// Two independent introductions run side by side: Nostr relays, and the MQTT brokers we already have open.
import { APP_ID, ICE_SERVERS, TURN_SERVERS } from './config.js';

const utf8 = new TextEncoder();
const text = new TextDecoder();
let current = null; // the links this page has open. Trystero refuses to join the same room twice

/**
 * A `via` is one open link to one remote page: { kind: 'direct', open, shaky, send(text) }.
 * @param {object} o
 * @param {(text: string, via: object) => void} o.onText
 * @param {(via: object) => void} o.onJoin
 * @param {(via: object) => void} o.onChange   the link closed, became unreliable, or recovered
 * @param {() => number} o.announceEvery       ms between introductions over the brokers
 */
export async function createDirectLinks({ secrets, brokers, nostrRelays, onText, onJoin, onChange, announceEvery }) {
  const { joinNostrRoom, getNostrSockets, createTopicStrategy } = await import('../../vendor/trystero.js');
  current?.close(); // a room we just left may still be saying goodbye
  const vias = new Set();
  let blocked = false; // debug: silently lose everything ('out': only what we send), like a NAT mapping that expired

  const joinBrokerRoom = createTopicStrategy({
    init: () => [brokers.ready.then(() => brokers)],
    subscribeTopic: (b, topic, onMessage) => b.subscribe(topic, (bytes) => onMessage(topic, text.decode(bytes))),
    publishTopic(b, topic, msg, { kind }) {
      b.publish(topic, utf8.encode(typeof msg === 'string' ? msg : JSON.stringify(msg)));
      if (kind === 'announce') return { nextAnnounceMs: announceEvery(), reannounceOnDisconnect: true };
    },
  });

  const config = {
    appId: APP_ID,
    password: secrets.p2pPassword, // encrypts the introductions
    identity: 'none', // a throwaway identity per page: nothing is stored, and two tabs can play each other
    rtcConfig: { iceServers: ICE_SERVERS },
    ...(TURN_SERVERS.length ? { turnConfig: TURN_SERVERS } : {}),
  };

  function open(join, relayConfig) {
    const room = join({ ...config, relayConfig: { warnOnRelayFailure: false, ...relayConfig } }, secrets.p2pRoom);
    const wire = room.makeAction('m');
    const byPeer = new Map();
    room.onError(() => {}); // failed attempts are normal here: the relay path covers for them

    const viaFor = (peerId) => {
      let via = byPeer.get(peerId);
      if (via) return via;
      const pc = room.getPeers()[peerId]?.connection ?? null;
      via = {
        kind: 'direct', open: true, shaky: false, pc,
        send(str) { if (!blocked) wire.send(str, { target: peerId }).catch(() => {}); },
      };
      pc?.addEventListener('iceconnectionstatechange', () => { // 'disconnected' arrives well before the link is given up
        const shaky = pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed';
        if (via.open && shaky !== via.shaky) { via.shaky = shaky; onChange(via); }
      });
      byPeer.set(peerId, via);
      vias.add(via);
      return via;
    };
    wire.onMessage((str, { peerId }) => { if ((!blocked || blocked === 'out') && typeof str === 'string') onText(str, viaFor(peerId)); });
    room.onPeerJoin(({ peerId }) => onJoin(viaFor(peerId)));
    room.onPeerLeave(({ peerId }) => {
      const via = byPeer.get(peerId);
      if (!via) return;
      byPeer.delete(peerId);
      vias.delete(via);
      via.open = false;
      onChange(via);
    });
    return room;
  }

  const rooms = [open(joinBrokerRoom, {}), open(joinNostrRoom, { urls: nostrRelays })];
  return current = {
    get signalling() { return Object.values(getNostrSockets()).filter((s) => s.readyState === 1).length; },
    /** Reaches every page in the room, including ones we have not been introduced to. */
    broadcast(str) { for (const via of vias) via.send(str); },
    close() { for (const room of rooms.splice(0)) room.leave().catch(() => {}); vias.clear(); if (current === this) current = null; },
    debug: {
      sockets: () => Object.values(getNostrSockets()).filter((s) => s.readyState < 2).length,
      kill() { for (const via of vias) via.pc?.close(); return vias.size; },
      block(on) { blocked = on; },
      count: () => vias.size,
    },
  };
}
