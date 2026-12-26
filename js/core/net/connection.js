// Finds the other pages of a room, keeps a link to each of them and picks the best path for it. There are no roles in here: who runs a game is
// decided in session.js.
//
// Every page load has a random id and an inbox, a topic that only this page listens to. Besides, all pages listen to one topic together.
// Of two pages the one with the smaller id leads: it names their pairing `x`, and a pairing owns one reliable stream. Packets are JSON strings:
//   f: sender   x: pairing   t: type
//   hello  { n: number, b: my inbox, k: { page id: pairing }, l: [pages I have lost], z: 1 if I can unpack }   to everybody, or as an answer to one page
//          and in an answer o: the name you gave our pairing, if that one is over for me: make a new one
//   bye                                                                                  to everybody
//   d/a (stream.js)     v volatile     ping/pong (liveness, round trip time)             within a pairing
// A hello says everything there is to say about pairings: whoever does not find theirs in it knows that the other page has not got it (yet, or any more).
// No name is ever used twice: a page that slept for ten minutes still has the old stream, and a new one on the other side would not fit to it.
import { randomId } from '../rng.js';
import { BACKUP_RELAYS, MQTT_BROKERS, NOSTR_RELAYS, TIMING } from './config.js';
import { createBrokers } from './brokers.js';
import { createEmitter } from './emitter.js';
import { answerOldPages } from './old.js';
import { createStream, patience } from './stream.js';
import { canPack, deriveSecrets, hasCrypto, packetId, randomTopic, seal, unseal } from './crypto.js';

const DETAIL = {
  connecting: 'Connecting…',
  offline: 'You seem to be offline. Reconnecting…',
  waiting: 'Nobody else has this room open',
  p2p: 'Connected directly',
  relay: 'Connected through a relay',
  reconnecting: 'Lost contact. Reconnecting…',
  failed: 'Could not reach any connection server. Check your internet connection. Still trying…',
  insecure: 'This page has to be opened over https to connect with others',
};
const MOST_LINKS = 10;    // four people, and the tabs they have forgotten
const MOST_WAITING = 2000; // messages for a page that does not answer. After that it starts afresh when it is back
const WORTH_PACKING = 600; // characters

const clock = () => performance.now();

/** For one release, see index.js: an old page in the cache fetches its connection only when it enters a room. With this one it still hears that it is old. */
export { createTransport as createConnection };

/**
 * One transport per page and room. See ARCHITECTURE.md, "Transport".
 * @param {object} o
 * @param {string} o.room
 * @param {string} [o.me]     id of this page
 * @param {'auto'|'p2p'|'relay'} [o.mode]  direct if possible, with the relays as a fallback. Or only one of them, for tests
 */
export function createTransport({ room, me = randomId(10), mode = 'auto' }) {
  const usesRelay = mode !== 'p2p', usesDirect = mode !== 'relay';
  const events = createEmitter(), inbox = randomTopic(), startedAt = clock();
  const links = new Map(); // page id -> link, see pair()
  const pages = new Map(); // page id -> { inbox, n, toldAt, packs }: everybody who has said hello. n: the newest one
  const left = new Set();  // pages that said goodbye. Something of theirs may still be on its way
  const seen = new Map();  // relay packet id -> sender. Each packet arrives once per broker
  const past = new Set();  // names of pairings that are over

  let status = { phase: 'connecting', path: null, rtt: null, detail: DETAIL.connecting, old: false }; // old: a page from before a room was for four is open somewhere, see old.js
  let fatal = null, closed = false, secrets = null, brokers = null, direct = null, oldPages = null;
  let byePacket = null; // sealed in advance: there is no time for async work while a page unloads
  let hellos = 0, nextHello = 0, nextBackupHello = 0, eagerFrom = clock(), lastTick = clock();
  let early = [];       // packets of a pairing whose name is still on its way to me

  // ---------------------------------------------------------------- sending

  /** @param {{ only?: number[], backup?: boolean }=} where  see brokers.js.  packs: whoever gets it can unpack it */
  async function sendRelay(str, topic, where, packs = false) {
    if (!usesRelay || !secrets || !topic || !brokers.openCount) return;
    const bytes = await seal(secrets.key, str, packs && canPack && str.length > WORTH_PACKING);
    if (!closed) brokers.publish(topic, bytes, where);
  }

  function helloText(over) {
    const k = {}, l = [];
    for (const p of links.values()) { k[p.id] = p.x; if (p.lost) l.push(p.id); }
    return JSON.stringify({ f: me, t: 'hello', n: ++hellos, b: inbox, k, l: l.length ? l : undefined, z: canPack ? 1 : undefined, o: over });
  }
  /** Looking for somebody: often at first, then less and less. */
  function eager() { eagerFrom = clock(); nextHello = Math.min(nextHello, eagerFrom + TIMING.hello[0][1]); }
  function announce() {
    if (!secrets || closed) return;
    const now = clock(), backup = now >= nextBackupHello, str = helloText();
    if (backup) nextBackupHello = now + TIMING.helloBackup;
    nextHello = now + (TIMING.hello.find(([age]) => now - eagerFrom < age))[1];
    sendRelay(str, secrets.everybody, { backup });
    direct?.broadcast(str);
  }
  /** To one page, on every path: we may not know yet which of them reach it. `over`: the name they gave our pairing, if that one is over for me. */
  function answer(id, via, over) {
    const page = pages.get(id), now = clock();
    if (!secrets || closed) return;
    if (page) { if (now - page.toldAt < 200 && page.over === over) return; page.toldAt = now; page.over = over; } // I have only just said that
    const str = helloText(over);
    sendRelay(str, page?.inbox ?? secrets.everybody, { backup: true });
    if (via?.kind === 'direct') via.send(str); else direct?.broadcast(str);
  }

  const wrap = (p, str) => `{"f":"${me}","x":"${p.x}",${str.slice(1)}`;

  /**
   * Hearing a page on a broker does not mean that it hears me there: one direction can fail alone. When there is a sign of that
   * (it says it lost me, or my messages stay unconfirmed), send everything everywhere for a while.
   */
  const shout = (p) => { p.shoutUntil = clock() + TIMING.shout; };
  const shouting = (p) => p.lost || clock() < p.shoutUntil;

  /**
   * Where to publish: the `count` fastest brokers that page was heard on lately, or all of them if in doubt. What may have got lost goes over the others, and only after that over
   * all of them: on a slow line it is probably still on its way, and more copies make the line slower still.
   */
  function brokersFor(p, count, again = 0) {
    if (shouting(p)) return { backup: true };
    const fresh = clock() - (p.path === 'relay' ? 12_000 : 45_000);
    const good = [...p.brokers].filter(([i, b]) => brokers.sockets[i].open && b.heardAt > fresh)
      .sort(([, a], [, b]) => a.rtt - b.rtt).map(([i]) => i);
    const main = good.filter((i) => !brokers.sockets[i].backup);
    if (main.length >= count && again < 2) {
      const first = main.slice(0, count), rest = again ? brokers.sockets.flatMap((s, i) => (s.open && !s.backup && !first.includes(i) ? [i] : [])) : first;
      if (rest.length) return { only: rest };
    }
    if (!main.length && good.length) return { only: good.slice(0, 2) }; // reachable through a backup relay only
    return { backup: p.lost };
  }
  const onBackup = (p) => !brokersFor(p, 1).only?.some((i) => !brokers.sockets[i].backup);

  /** `again`: how often it has been sent on this path already. */
  function sendTo(p, str, again = 0, count = 2) {
    if (p.path === 'p2p') p.direct.send(wrap(p, str));
    // A resend on the direct path means it may have just died: do not wait for the ping to find out.
    if (p.path === 'relay' || (p.path === 'p2p' && again)) sendRelay(wrap(p, str), p.inbox, brokersFor(p, count, p.path === 'relay' ? again : again - 1), pages.get(p.id)?.packs);
  }
  /** Until something counts as lost. */
  const resendAfter = (p) => patience(p.path, p.rtt[p.path], p.trip[p.path]);

  function ping(p, where) {
    const str = wrap(p, `{"t":"ping","i":${Math.round(clock())},"a":${p.stream.received}${p.stream.gap ? ',"g":1' : ''}}`);
    const now = clock();
    p.waitingSince ||= now;
    if (where !== 'relay' && p.direct?.open) { p.directPingAt = now; p.directWaitingSince ||= now; p.direct.send(str); }
    if (where !== 'direct' && usesRelay) { p.relayPingAt = now; sendRelay(str, p.inbox, { backup: onBackup(p) }); }
  }

  function sendVolatile(p, msg) {
    // Latest wins, per kind of message, so a flood of cursor moves cannot starve something else.
    // The kind is whatever short text labels the message carries, e.g. { t: 'side', y: 'ov.cursor', p: {…} }.
    const kind = Object.values(msg ?? {}).filter((v) => typeof v === 'string' && v.length < 32).join('|');
    p.volatile.set(kind, JSON.stringify(msg) ?? 'null');
    if (p.volatileTimer) return;
    const flush = () => {
      p.volatileTimer = null;
      if (!p.volatile.size || closed || links.get(p.id) !== p) return;
      const str = `{"t":"v","n":${++p.volatileSent},"m":[${[...p.volatile.values()].join(',')}]}`;
      p.volatile.clear();
      p.volatileAt = clock();
      sendTo(p, str, 0, 1);
    };
    // A cursor clogs neither a slow line nor the relays, although it may go to three others.
    const relayed = [...links.values()].filter((l) => l.live && l.path === 'relay').length;
    const every = p.path !== 'relay' ? 0 : Math.max((onBackup(p) ? TIMING.volatileBackup : TIMING.volatileRelay) * Math.max(1, relayed - 1), (p.rtt.relay ?? 0) / 4);
    const wait = Math.max(0, p.volatileAt + every - clock());
    if (wait > 0) p.volatileTimer = setTimeout(flush, wait);
    else { p.volatileTimer = -1; queueMicrotask(flush); }
  }

  // ---------------------------------------------------------------- receiving

  async function onRelayBytes(bytes, broker) {
    if (closed || bytes.length < 29) return;
    const id = packetId(bytes);
    if (seen.has(id)) return noteBroker(links.get(seen.get(id)), broker);
    seen.set(id, null);
    if (seen.size > 4000) for (const old of seen.keys()) { seen.delete(old); if (seen.size <= 3000) break; }
    let packet;
    try { packet = JSON.parse(await unseal(secrets.key, bytes)); } catch { return; } // not ours
    if (typeof packet?.f === 'string') seen.set(id, packet.f);
    onPacket(packet, { kind: 'relay', broker });
  }

  function onDirectText(str, via) {
    let packet;
    try { packet = JSON.parse(str); } catch { return; }
    onPacket(packet, via);
  }

  function noteBroker(p, i, rtt) {
    if (!p) return;
    const b = p.brokers.get(i) ?? { heardAt: 0, rtt: 9999 };
    b.heardAt = clock();
    if (rtt !== undefined) b.rtt = b.rtt === 9999 ? rtt : b.rtt * 0.7 + rtt * 0.3;
    p.brokers.set(i, b);
  }

  function onPacket(m, via) {
    if (closed || typeof m?.f !== 'string' || m.f === me || left.has(m.f)) return;
    if (m.t === 'hello') return onHello(m, via);
    if (m.t === 'bye') return onBye(m.f);
    const p = links.get(m.f);
    if (!p || m.x !== p.x) return onStranger(m, via);
    heard(p, via);
    if (m.t === 'd') p.stream.onData(m);
    else if (m.t === 'a') p.stream.onAck(m.a, m.g);
    else if (m.t === 'v') onVolatile(p, m);
    else if (m.t === 'ping') {
      p.stream.onAck(m.a, m.g);
      const at = via.kind === 'direct' ? '' : `,"b":${via.broker}`; // where I heard it
      const str = wrap(p, `{"t":"pong","i":${Number(m.i) || 0}${at},"a":${p.stream.received}${p.stream.gap ? ',"g":1' : ''}}`);
      if (via.kind === 'direct') via.send(str); else sendRelay(str, p.inbox, shouting(p) ? { backup: true } : { only: [via.broker] });
    } else if (m.t === 'pong') {
      const rtt = clock() - m.i;
      if (rtt >= 0 && rtt < 60_000) {
        const kind = via.kind === 'direct' ? 'p2p' : 'relay';
        p.rtt[kind] = p.rtt[kind] === null ? rtt : p.rtt[kind] * 0.6 + rtt * 0.4;
        if (via.kind === 'relay') noteBroker(p, via.broker, rtt);
      }
      // The backups are slower. If one of them was first, the main brokers still do not reach that page.
      if (shouting(p) && brokers.sockets[m.b]?.backup) shout(p);
      p.stream.onAck(m.a, m.g);
      refresh();
    }
  }

  function onVolatile(p, packet) {
    if (!(packet.n > p.volatileSeen) || !Array.isArray(packet.m)) return;
    p.volatileSeen = packet.n;
    for (const msg of packet.m) events.emit('message', msg, p.id);
  }

  /** Any packet of a pairing proves that the page is there and that this path works. */
  function heard(p, via) {
    const silence = clock() - p.heardAt, wasLost = p.lost, before = p.path;
    p.confirmedAt ||= clock();
    p.heardAt = clock();
    p.waitingSince = 0;
    p.lost = false;
    if (via.kind === 'direct') { p.direct = via; p.directWaitingSince = 0; } else noteBroker(p, via.broker);
    refresh();
    // No need to wait for the next timeout. But first this packet is read: perhaps it is the confirmation.
    if ((wasLost || silence > 4000) && p.path === before) queueMicrotask(() => p.stream.resend(resendAfter(p) / 2));
  }

  // ---------------------------------------------------------------- pairing

  function onHello(m, via) {
    const { f: id, n, b } = m, page = pages.get(id) ?? { inbox: null, n: 0, toldAt: -Infinity, over: undefined, packs: false }, p = links.get(id);
    if (!Number.isInteger(n) || typeof b !== 'string' || !/^[0-9a-f]{40}$/.test(b)) return;
    const theirs = typeof m.k?.[me] === 'string' ? m.k[me] : null, late = n <= page.n; // late: overtaken by a newer one
    if (!late) { pages.delete(id); pages.set(id, { ...page, inbox: b, n, packs: m.z === 1 }); if (pages.size > 200) pages.delete(pages.keys().next().value); }
    if (p && theirs === p.x) {
      heard(p, via);
      if (Array.isArray(m.l) && m.l.includes(me)) { shout(p); ping(p); } // it has lost me: answer on every path, the usual one does not get through
      return;
    }
    if (late) return;
    if (me < id) {
      // It does not know our pairing. Either there is none, or its name has not arrived yet, or that page gave up on us while I was asleep: start afresh.
      // If it says so I need not wait, but nobody can make me do that more than once a second.
      const age = p && clock() - (p.confirmedAt || p.madeAt);
      if (!p || (m.o === p.x ? age > 1000 : p.confirmedAt && age > 3000)) pair(id, randomId(8), via); else answer(id, via);
    } else if (theirs && !past.has(theirs)) pair(id, theirs, via);
    else {
      if (p) { end(p); links.delete(id); refresh(); events.emit('gone', { id, why: 'lost' }); } // the one who leads has given it up
      answer(id, via, theirs ?? undefined); // introduce myself, and it will name one
    }
  }

  function onBye(id) {
    left.add(id);
    if (left.size > 200) left.delete(left.values().next().value);
    pages.delete(id);
    const p = links.get(id);
    if (!p) return;
    end(p);
    links.delete(id);
    eager(); // often it is a refresh
    refresh();
    events.emit('gone', { id, why: 'bye' });
  }

  /** A packet of a pairing I do not have: its name is still on its way to me, or the other page has not noticed that it is over. */
  function onStranger(m, via) {
    if (typeof m.x !== 'string') return;
    const now = clock();
    early = early.filter((e) => now - e.at < 5000);
    if (early.length < 200) early.push({ m, via, at: now });
    if (me < m.f || early.some((e) => e.m.f === m.f && now - e.at > 1000)) answer(m.f, via);
  }

  function end(p) {
    past.add(p.x);
    if (past.size > 200) past.delete(past.values().next().value);
    p.stream.close();
    if (p.volatileTimer > 0) clearTimeout(p.volatileTimer);
  }

  function pair(id, x, via) {
    const before = links.get(id);
    if (before) end(before);
    else if (links.size >= MOST_LINKS) {
      const [oldest] = [...links.values()].filter((l) => l.lost).sort((a, b) => a.lostAt - b.lostAt);
      if (!oldest) return;
      giveUp(oldest);
    }
    eager();
    const p = {
      id, x, inbox: pages.get(id).inbox, path: null, live: true, told: false, lost: false, lostAt: 0, heardAt: clock(), madeAt: clock(), confirmedAt: 0, waitingSince: 0, patience: TIMING.lost,
      direct: via.kind === 'direct' ? via : null, directPingAt: 0, directWaitingSince: 0,
      brokers: new Map(), relayPingAt: 0, rtt: { p2p: null, relay: null }, trip: { p2p: 0, relay: 0 }, // trip: about the longest that a message and its confirmation took lately
      volatile: new Map(), volatileTimer: null, volatileAt: 0, volatileSent: 0, volatileSeen: 0,
      shoutUntil: 0, directBadUntil: 0, oldest: 0, oldestAt: 0, troubleSince: 0, // see shout() and tick()
    };
    p.stream = createStream({
      transmit(str, again, late) {
        if (links.get(id) !== p) return;
        sendTo(p, str, again);
        // We may still hear that page on the direct path, but it does not seem to hear us: use the relay for a while.
        if (late && p.path === 'p2p') { p.directBadUntil = clock() + TIMING.directRetry; queueMicrotask(refresh); }
      },
      deliver: (msg) => events.emit('message', msg, id),
      rto: () => resendAfter(p),
      onTrip(ms) { if (p.path) { p.trip[p.path] = Math.max(ms, p.trip[p.path] * 0.8); p.rtt[p.path] ??= ms; } },
    });
    links.set(id, p);
    if (via.kind === 'relay') noteBroker(p, via.broker);
    if (me < id) { pages.get(id).toldAt = -Infinity; answer(id, via); } // before anything else: this names the pairing
    refresh();
    p.told = true;
    events.emit('peer', { id }); // also if there was a link before: everything starts again
    if (links.get(id) !== p) return;
    ping(p);
    const held = early.filter((e) => e.m.x === x && e.m.f === id && clock() - e.at < 5000);
    early = early.filter((e) => e.m.f !== id);
    for (const e of held) onPacket(e.m, e.via);
  }

  /** It has been silent for so long that it has to start afresh when it comes back. */
  function giveUp(p) {
    end(p);
    links.delete(p.id);
    refresh();
    events.emit('gone', { id: p.id, why: 'lost' });
  }

  // ---------------------------------------------------------------- status

  function pathTo(p) {
    const now = clock(), d = p.direct;
    const stalled = (p.directWaitingSince && now - p.directWaitingSince > TIMING.directStall) || now < p.directBadUntil;
    if (d?.open && !d.shaky && !stalled) return 'p2p';
    if (usesRelay && brokers?.openCount) return 'relay';
    return d?.open ? 'p2p' : null;
  }

  /** Can we reach any meeting point at all? */
  const reachable = () => Boolean(brokers?.openCount || direct?.signalling);

  /** All links in one word: connected as long as there is one. */
  function summary() {
    if (fatal) return { phase: 'failed', path: null, rtt: null, detail: fatal };
    const live = [...links.values()].filter((p) => p.live);
    if (live.length) {
      const path = live.some((p) => p.path === 'relay') ? 'relay' : 'p2p', rtts = live.map((p) => p.rtt[p.path]).filter((v) => v !== null);
      return { phase: 'connected', path, rtt: rtts.length ? Math.round(Math.max(...rtts)) : null, detail: DETAIL[path] };
    }
    if (links.size) return { phase: 'reconnecting', path: null, rtt: null, detail: reachable() ? DETAIL.reconnecting : DETAIL.offline };
    if (reachable()) return { phase: 'waiting', path: null, rtt: null, detail: DETAIL.waiting };
    if (clock() - startedAt > TIMING.giveUp) return { phase: 'failed', path: null, rtt: null, detail: DETAIL.failed };
    return { phase: 'connecting', path: null, rtt: null, detail: globalThis.navigator?.onLine === false ? DETAIL.offline : DETAIL.connecting };
  }

  /** Recomputes paths and status from the facts, and tells listeners only when something changed. */
  function refresh() {
    if (closed) return;
    const changed = [];
    for (const p of links.values()) {
      const path = pathTo(p);
      if (path !== p.path) {
        const first = p.path === null && !p.stream.pending;
        if (p.path === 'p2p') { eager(); brokers?.check(); } // look for a new direct link eagerly for a while
        p.path = path;
        if (path && !first) p.stream.resend(); // what was in flight on the old path may be gone
      }
      const live = !p.lost && path !== null;
      if (live !== p.live) { p.live = live; if (p.told) changed.push(p); }
    }
    for (const p of changed) if (links.get(p.id) === p) events.emit('link', { id: p.id, live: p.live, silent: Math.round(clock() - p.heardAt) });
    const next = { ...summary(), old: oldPages?.there ?? false };
    if (closed || Object.keys(next).every((k) => next[k] === status[k])) return;
    status = next;
    events.emit('status', { ...status });
  }

  // ---------------------------------------------------------------- upkeep

  function tick() {
    const now = clock();
    const slept = now - lastTick > 5000; // hidden tab with throttled timers, or the machine slept
    lastTick = now;
    if (slept) return wake();
    for (const p of [...links.values()]) watch(p, now);
    if (now >= nextHello) announce();
    refresh();
  }

  function watch(p, now) {
    if (!p.lost && p.waitingSince && now - p.waitingSince > p.patience) { p.lost = true; p.lostAt = now; p.brokers.clear(); eager(); }
    if (p.lost && (now - p.lostAt > TIMING.forget || p.stream.pending > MOST_WAITING)) return giveUp(p);
    const { oldest } = p.stream;
    if (oldest !== p.oldest) { p.oldest = oldest; p.oldestAt = now; }
    else if (oldest && now - p.oldestAt > Math.max(TIMING.stuck, 1.5 * resendAfter(p)) && p.path === 'relay') shout(p);
    // Silence, or messages nobody confirms: perhaps it is my own connection to the relays. Keep checking for a minute.
    const trouble = p.lost || (p.waitingSince && now - p.waitingSince > TIMING.stuck) || (oldest && now - p.oldestAt > TIMING.stuck);
    p.troubleSince = trouble ? p.troubleSince || now : 0;
    if (trouble && now - p.troubleSince < 60_000) brokers?.check();
    if (p.direct?.open && (p.directWaitingSince || now - p.directPingAt >= TIMING.pingDirect)) ping(p, 'direct');
    const every = p.path === 'relay' || p.lost ? TIMING.pingRelay : TIMING.pingSpare;
    if (now - p.relayPingAt >= every) ping(p, 'relay');
  }

  /** The page or the network just came back. Old deadlines mean nothing now: check everything afresh. */
  function wake() {
    if (closed || !brokers) return;
    brokers.wake();
    lastTick = clock();
    eager();
    for (const p of links.values()) { p.waitingSince = 0; p.directWaitingSince = 0; ping(p); }
    announce();
    refresh();
  }

  function sayBye() {
    if (byePacket && usesRelay) brokers.publish(secrets.everybody, byePacket);
    direct?.broadcast(JSON.stringify({ f: me, t: 'bye' }));
  }

  const listeners = new AbortController();
  const listen = (target, type, fn) => target?.addEventListener?.(type, fn, { signal: listeners.signal });
  listen(globalThis, 'online', wake);
  listen(globalThis, 'offline', refresh);
  listen(globalThis, 'pagehide', sayBye); // a page that comes back from the back/forward cache opens the room again: js/main.js
  listen(globalThis.document, 'visibilitychange', () => { if (!document.hidden) wake(); });
  const ticker = setInterval(tick, TIMING.tick);

  async function start() {
    if (!hasCrypto()) { fatal = DETAIL.insecure; return refresh(); }
    // Sockets open while the keys are being derived.
    brokers = createBrokers({ mqtt: MQTT_BROKERS, nostr: usesRelay ? BACKUP_RELAYS : [] }, {
      onOpen(i) {
        if (secrets && usesRelay) {
          sendRelay(helloText(), secrets.everybody, { only: [i] });
          for (const p of links.values()) { ping(p, 'relay'); if (p.troubleSince) p.stream.resend(); }
        }
        refresh();
      },
      onClose: refresh,
    });
    secrets = await deriveSecrets(room);
    if (closed) return;
    byePacket = await seal(secrets.key, JSON.stringify({ f: me, t: 'bye' }));
    if (closed) return;
    if (usesRelay) {
      for (const topic of [secrets.everybody, inbox]) brokers.subscribe(topic, onRelayBytes);
      oldPages = answerOldPages({ secrets, brokers, onChange: refresh });
    }
    announce();
    refresh();
    if (!usesDirect) return;
    const { createDirectLinks } = await import('./direct.js');
    const made = await createDirectLinks({
      secrets, brokers, nostrRelays: NOSTR_RELAYS,
      onText: onDirectText,
      onJoin: (via) => via.send(helloText()), // whoever has a pairing with me sees that this path works, too
      onChange: refresh,
      announceEvery: () => (clock() - eagerFrom < 60_000 && !(links.size && [...links.values()].every((p) => p.path === 'p2p')) ? 5000 : 60_000),
    });
    if (closed) return made.close();
    direct = made;
    refresh();
  }

  start().catch((err) => { console.error(err); if (!usesRelay || !secrets) { fatal = DETAIL.failed; refresh(); } });

  return {
    me,
    get status() { return { ...status }; },
    /** Every page this one is connected to, or was until a moment ago. */
    get links() { return [...links.values()].map((p) => ({ id: p.id, live: p.live, path: p.path, rtt: p.rtt[p.path] === null || !p.path ? null : Math.round(p.rtt[p.path]) })); },
    on: events.on,
    /**
     * Reliable and in order, also through a short outage. `volatile`: only the newest one counts, and it may get lost.
     * @param {{ to?: string, volatile?: boolean }} [o]  to one page, or to all of them
     */
    send(msg, { to, volatile = false } = {}) {
      if (closed) return;
      for (const p of to ? [links.get(to)] : [...links.values()]) if (p) { if (!volatile) p.stream.send(msg); else if (p.live) sendVolatile(p, msg); }
    },
    /** Is it still there? If it does not answer soon, an event `link` says so. */
    check(id) {
      const p = links.get(id);
      if (!p?.live) return;
      p.patience = TIMING.check;
      p.waitingSince = 0;
      ping(p);
      setTimeout(() => { if (links.get(id) !== p) return; watch(p, clock()); p.patience = TIMING.lost; refresh(); }, TIMING.check + 50);
    },
    close() {
      if (closed) return;
      if (secrets && brokers) sayBye();
      closed = true;
      clearInterval(ticker);
      listeners.abort();
      for (const p of links.values()) end(p);
      links.clear();
      direct?.close();
      brokers?.close();
      events.clear();
      status = { phase: 'connecting', path: null, rtt: null, detail: 'Closed', old: false };
    },
    /** For tests and troubleshooting only. */
    debug: {
      killDirect: () => direct?.debug.kill() ?? 0,
      blockDirect: (on) => direct?.debug.block(on),
      dropSockets: () => brokers?.sockets.forEach((s) => s.socket?.onclose?.()), // as if the line was cut: close() alone waits up to a minute for the server
      openSockets: () => (brokers?.inUse ?? 0) + (direct?.debug.sockets() ?? 0),
      info: () => ({
        me, status, brokers: brokers?.sockets.map((s) => `${new URL(s.url).hostname}:${s.open ? 'open' : 'closed'}`),
        nostr: direct?.signalling ?? 0, directLinks: direct?.debug.count() ?? 0,
        links: [...links.values()].map((p) => ({ id: p.id, live: p.live, path: p.path, pending: p.stream.pending, rtt: p.rtt, brokers: [...p.brokers] })),
      }),
    },
  };
}
