// Finds the partner, keeps the two pages together and picks the best path between them.
//
// Every page load has a random `epoch`. The host pairs its epoch with one guest epoch and names the pairing `x`;
// a pairing owns one reliable stream. Packets are JSON strings with this header:
//   f: sender epoch   o: receiver epoch (handshake only)   x: pairing (everything after the handshake)   t: type
// Handshake:  guest -> hello      host -> welcome | full      either -> bye      guest -> guest: lead
// Afterwards: d/a (stream.js)     v volatile                  ping/pong (liveness, round trip time)
//
// Who leads is decided when a page opens (shell/identity.js), but two pages can come out with the same role: both players came back in other
// browsers, or an old page woke up. Two guests without a host wait a while, then one of them asks the other to lead. Of two hosts one steps back.
// Every hello says what that takes:  c browser   at born   k claim (copies.js)   z nobody is looking   b has a partner   u chosen by hand   h see weight()
import { randomId } from '../rng.js';
import { BACKUP_RELAYS, MQTT_BROKERS, NOSTR_RELAYS, TIMING } from './config.js';
import { createEmitter } from './emitter.js';
import { createBrokers } from './brokers.js';
import { createStream } from './stream.js';
import { deriveSecrets, hasCrypto, packetId, seal, unseal } from './crypto.js';

const DETAIL = {
  connecting: 'Connecting…',
  offline: 'You seem to be offline. Reconnecting…',
  waitingHost: 'Waiting for your friend to open the link',
  waitingGuest: 'Looking for your friend. They need to have the game open',
  left: 'Your friend left. Waiting for them to come back',
  p2p: 'Connected directly',
  relay: 'Connected through a relay',
  reconnecting: 'Lost contact with your friend. Reconnecting…',
  busy: 'Two people are already playing here',
  moved: 'This game is open in another tab',
  failed: 'Could not reach any connection server. Check your internet connection. Still trying…',
  insecure: 'This page has to be opened over https to connect two players',
};

const clock = () => performance.now();

/**
 * @param {object} o  room, role, clientId, mode: see index.js
 * @param {() => number} [o.claim]   how new the game is that this browser knows, see copies.js
 * @param {string|null} [o.home]     guest: the id that this browser has as a host of this room, if it ever was one
 * @param {boolean} [o.byHand]       somebody has just chosen this page to lead
 * @param {number} [o.after]         and that other one, born then, to stop
 * @param {() => string[]} [o.names] host: who is playing here. Somebody who finds the room full may be one of them
 * @param {() => boolean} [o.isHidden]  is nobody looking at this page?
 */
export function createConnection({ room, role, clientId, mode = 'auto', claim = () => 0, home = null, byHand = false, after = 0, names = () => [], isHidden = () => globalThis.document?.hidden === true }) {
  const isHost = role === 'host';
  const events = createEmitter();
  const seen = new Map(); // relay packet id -> sender epoch. Each packet arrives once per broker
  const startedAt = clock();

  let epoch = randomId(10);
  const born = () => Math.max(Date.now(), after + 1);
  let bornAt = born(); // two tabs with the same clientId: the newest wins
  let status = { phase: 'connecting', path: null, rtt: null, detail: DETAIL.connecting };
  let partner = null;
  let turnedAway = null; // this page has no place: { f, moved, names, at }, see status. f: the host that said no, or that leads instead of this one
  let ousted = null; // host: the page whose player has chosen to play on another one
  let awayUntil = 0; // host: that page said goodbye. If it is not back by then, this one leads again
  let partnerLeft = false;
  let fatal = null;
  let closed = false;
  let secrets = null, brokers = null, direct = null;
  let byePacket = null; // sealed in advance: there is no time for async work while a page unloads
  let nextHello = 0, nextBackupHello = 0, lastTick = clock(), busyUntil = clock() + 60_000;
  let heldUntil = Infinity; // host: the free seat is probably about to be taken again by the same player. Counts from when it can hear anybody

  // ---------------------------------------------------------------- sending

  const usesRelay = mode !== 'p2p';
  const usesDirect = mode !== 'relay';

  /** @param {{ only?: number[], backup?: boolean }=} where  see brokers.js */
  async function sendRelay(str, topic, where) {
    if (!usesRelay || !secrets || !brokers.openCount) return;
    const bytes = await seal(secrets.key, str);
    if (!closed) brokers.publish(topic, bytes, where);
  }
  const partnerTopic = () => (isHost ? secrets.toGuest : secrets.toHost);
  const myTopic = () => (isHost ? secrets.toHost : secrets.toGuest);

  /** Handshake packets go everywhere: we may not know yet which path reaches the other side. */
  function broadcast(fields, backup = true) {
    const str = JSON.stringify({ f: epoch, ...fields });
    sendRelay(str, partnerTopic(), { backup });
    direct?.broadcast(str);
    return str;
  }

  /** Introduces this page: everywhere, or only over `via` when that is where somebody showed up. */
  function hello(via) {
    if (!secrets || closed) return;
    const fields = { t: 'hello', ...card(), x: partner?.x, w: turnedAway ? 1 : undefined, h: isHost ? undefined : home ?? undefined };
    if (via?.kind === 'direct') return via.send(JSON.stringify({ f: epoch, ...fields }));
    let where, str;
    if (via) {
      where = { only: [via.broker] };
      str = JSON.stringify({ f: epoch, ...fields });
      sendRelay(str, partnerTopic(), where);
    } else {
      where = { backup: clock() >= nextBackupHello };
      if (where.backup) nextBackupHello = clock() + TIMING.helloSlow;
      str = broadcast(fields, where.backup);
      nextHello = clock() + (isHost || turnedAway ? TIMING.helloSlow : TIMING.helloFast);
    }
    if (isHost || !partner || partner.lost) sendRelay(str, myTopic(), where); // to those with my role: an older tab that should step aside, a guest who has no host either
  }

  const wrap = (p, str) => `{"f":"${epoch}","x":"${p.x}",${str.slice(1)}`;

  /**
   * Hearing the partner on a broker does not mean the partner hears me there: one direction can fail alone. When there
   * is a sign of that (it says it lost me, or my messages stay unconfirmed), send everything everywhere for a while.
   */
  const shout = (p) => { p.shoutUntil = clock() + TIMING.shout; };
  const shouting = (p) => p.lost || clock() < p.shoutUntil;

  /** Where to publish: the `count` fastest brokers the partner was heard on lately, or all of them if in doubt. */
  function brokersFor(p, count) {
    if (shouting(p)) return { backup: true };
    const fresh = clock() - (p.path === 'relay' ? 12_000 : 45_000);
    const good = [...p.brokers].filter(([i, b]) => brokers.sockets[i].open && b.heardAt > fresh)
      .sort(([, a], [, b]) => a.rtt - b.rtt).map(([i]) => i);
    const main = good.filter((i) => !brokers.sockets[i].backup);
    if (main.length >= count) return { only: main.slice(0, count) };
    if (!main.length && good.length) return { only: good.slice(0, 2) }; // reachable through a backup relay only
    return { backup: p.lost };
  }
  const onBackup = (p) => !brokersFor(p, 1).only?.some((i) => !brokers.sockets[i].backup);

  const copiesOf = (again) => (again ? 9 : 2); // a resend uses every broker
  function sendTo(p, str, copies) {
    if (p.path === 'p2p') p.direct.send(wrap(p, str));
    // A resend on the direct path means it may have just died: do not wait for the ping to find out.
    if (p.path === 'relay' || (p.path === 'p2p' && copies > 2)) sendRelay(wrap(p, str), partnerTopic(), brokersFor(p, copies));
  }

  function ping(p, where) {
    const str = wrap(p, `{"t":"ping","i":${Math.round(clock())},"a":${p.stream.received}${p.stream.gap ? ',"g":1' : ''}${isHidden() ? ',"z":1' : ''}}`);
    const now = clock();
    p.waitingSince ||= now;
    if (where !== 'relay' && p.direct?.open) { p.directPingAt = now; p.directWaitingSince ||= now; p.direct.send(str); }
    if (where !== 'direct' && usesRelay) { p.relayPingAt = now; sendRelay(str, partnerTopic(), { backup: onBackup(p) }); }
  }

  function sendVolatile(p, msg) {
    // Latest wins, per kind of message, so a flood of cursor moves cannot starve something else.
    // The kind is whatever short text labels the message carries, e.g. { t: 'side', y: 'ov.cursor', p: {…} }.
    const kind = Object.values(msg ?? {}).filter((v) => typeof v === 'string' && v.length < 32).join('|');
    p.volatile.set(kind, JSON.stringify(msg) ?? 'null');
    if (p.volatileTimer) return;
    const flush = () => {
      p.volatileTimer = null;
      if (!p.volatile.size || closed || partner !== p) return;
      const str = `{"t":"v","n":${++p.volatileSent},"m":[${[...p.volatile.values()].join(',')}]}`;
      p.volatile.clear();
      p.volatileAt = clock();
      sendTo(p, str, 1);
    };
    const every = p.path !== 'relay' ? 0 : onBackup(p) ? TIMING.volatileBackup : TIMING.volatileRelay;
    const wait = Math.max(0, p.volatileAt + every - clock());
    if (wait > 0) p.volatileTimer = setTimeout(flush, wait);
    else { p.volatileTimer = -1; queueMicrotask(flush); }
  }

  // ---------------------------------------------------------------- receiving

  async function onRelayBytes(bytes, broker) {
    if (closed || bytes.length < 29) return;
    const id = packetId(bytes);
    if (seen.has(id)) return noteBroker(seen.get(id), broker);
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

  function noteBroker(from, i, rtt) {
    if (!partner || from !== partner.epoch) return;
    const b = partner.brokers.get(i) ?? { heardAt: 0, rtt: 9999 };
    b.heardAt = clock();
    if (rtt !== undefined) b.rtt = b.rtt === 9999 ? rtt : b.rtt * 0.7 + rtt * 0.3;
    partner.brokers.set(i, b);
  }

  function onPacket(p, via) {
    if (closed || typeof p?.f !== 'string' || p.f === epoch || (p.o && p.o !== epoch)) return;
    if (p.t === 'hello') return onHello(p, via);
    if (p.t === 'welcome') { if (!isHost && p.o) onWelcome(p, via); return; }
    if (p.t === 'full') { if (!isHost && p.o) onFull(p); return; }
    if (p.t === 'lead') { if (p.o && mayLead() && !isHidden()) lead(); return; }
    if (p.t === 'bye') return onBye(p);
    if (!partner || p.f !== partner.epoch || p.x !== partner.x) return onStranger(p, via);
    const me = partner;
    me.confirmedAt ||= clock();
    heard(via);
    if (p.t === 'd') me.stream.onData(p);
    else if (p.t === 'a') me.stream.onAck(p.a, p.g);
    else if (p.t === 'v') onVolatile(me, p);
    else if (p.t === 'ping') {
      hostHidden = Boolean(p.z);
      me.stream.onAck(p.a, p.g);
      const at = via.kind === 'direct' ? '' : `,"b":${via.broker}`; // where I heard it
      const str = wrap(me, `{"t":"pong","i":${Number(p.i) || 0}${at},"a":${me.stream.received}${me.stream.gap ? ',"g":1' : ''}}`);
      if (via.kind === 'direct') via.send(str); else sendRelay(str, partnerTopic(), shouting(me) ? { backup: true } : { only: [via.broker] });
    } else if (p.t === 'pong') {
      const rtt = clock() - p.i;
      if (rtt >= 0 && rtt < 60_000) {
        const kind = via.kind === 'direct' ? 'p2p' : 'relay';
        me.rtt[kind] = me.rtt[kind] === null ? rtt : me.rtt[kind] * 0.6 + rtt * 0.4;
        if (via.kind === 'relay') noteBroker(p.f, via.broker, rtt);
      }
      // The backups are slower. If one of them was first, the main brokers still do not reach the partner.
      if (shouting(me) && brokers.sockets[p.b]?.backup) shout(me);
      me.stream.onAck(p.a, p.g);
      refresh();
    }
  }

  function onVolatile(p, packet) {
    if (!(packet.n > p.volatileSeen) || !Array.isArray(packet.m)) return;
    p.volatileSeen = packet.n;
    for (const msg of packet.m) events.emit('message', msg);
  }

  /** Any packet of the current pairing proves the partner is there and that this path works. */
  function heard(via) {
    const p = partner;
    const silence = clock() - p.heardAt;
    p.heardAt = clock();
    p.waitingSince = 0;
    hostHere();
    if (via.kind === 'direct') { p.direct = via; p.directWaitingSince = 0; } else noteBroker(p.epoch, via.broker);
    const wasLost = p.lost;
    p.lost = false;
    const before = p.path;
    refresh();
    if ((wasLost || silence > 4000) && p.path === before) p.stream.resend(); // no need to wait for the next timeout
  }

  // ---------------------------------------------------------------- pairing

  function onHello(p, via) {
    if (p.r === role) return isHost ? onRival(p, via) : onOtherGuest(p);
    if (!isHost) { hostHere(); hostHidden = Boolean(p.z); if (otherHost(p)) return; }
    // A hello that names our pairing means: I lost you. Answer on every path, the usual one does not get through.
    if (partner?.epoch === p.f && p.x && p.x === partner.x) { heard(via); shout(partner); return ping(partner); }
    if (!isHost) { if (partner?.epoch !== p.f || partner.lost || p.x) hello(via); return; } // the host is here: introduce myself
    if (turnedAway) return;
    if (partner?.epoch === p.f) {
      // No x: my welcome has not arrived yet (send it again), or that page gave up on us long ago (start over).
      if (!partner.confirmedAt || clock() - partner.confirmedAt < 3000) return welcome(partner);
    }
    const samePerson = partner?.cid === p.c, mass = weight(p);
    // The seat is his rather than that of whoever sits there. But his older page must not take it from his newer one, unless that has been quicker by a moment only
    const before = partner && (mass > partner.mass || p.u) && (!partner.mass || p.at > partner.at || (!p.w && clock() < heldUntil));
    const held = !partner && p.w && clock() < heldUntil; // w: we told this page that the room is full. The player comes first
    if ((!partner && !held) || (samePerson && p.at >= partner.at) || before || (partner && seatFree())) {
      if (p.u && partner && !samePerson) ousted = partner.epoch;
      return pair({ epoch: p.f, cid: p.c, at: p.at, x: randomId(8), mass }, via);
    }
    const str = JSON.stringify({ f: epoch, t: 'full', o: p.f, why: samePerson ? 'moved' : p.f === ousted ? 'chosen' : 'busy', n: names(), at: Math.max(bornAt, partner?.at ?? 0) });
    if (via.kind === 'direct') via.send(str); else sendRelay(str, secrets.toGuest, { backup: true });
  }

  /** Who comes first when two want the seat? Whoever has a copy of the newer game, then anybody, and last a second tab of the host's own browser. */
  const weight = (p) => (p.h && p.h === clientId ? 0 : p.k < -1 ? -p.k : 1);

  /** Is the current partner really still there? Asks, and judges by the answer when the newcomer knocks again. */
  function seatFree() {
    const now = clock();
    if (now - partner.heardAt < 3000) return false;
    if (partner.challengedAt > partner.heardAt) return now - partner.challengedAt > 3500;
    partner.challengedAt = now;
    ping(partner);
    return false;
  }

  function welcome(p) { broadcast({ t: 'welcome', o: p.epoch, x: p.x, c: clientId, at: bornAt, u: chosen() }); }

  function onWelcome(p, via) {
    if (partner?.x === p.x) return heard(via); // a repeat
    if (otherHost(p)) return;
    pair({ epoch: p.f, cid: p.c, at: p.at, x: p.x }, via);
  }

  function onFull(p) {
    hostHere();
    if (partner && partner.epoch !== p.f) return;
    dropPartner();
    const next = { f: p.f, moved: { moved: 'tab', chosen: 'browser' }[p.why] ?? null, names: Array.isArray(p.n) ? p.n.map((n) => String(n).slice(0, 16)) : [], at: Number(p.at) || 0 };
    if (JSON.stringify(next) !== JSON.stringify(turnedAway)) turnedAway = next; // it says so again every few seconds
    refresh();
  }

  function onBye(p) {
    others.delete(p.f);
    if (!isHost && p.r === 'host') { hostSeen ||= clock(); hostBye = clock(); }
    if (isHost && turnedAway?.f === p.f) awayUntil = clock() + TIMING.leadLeft; // perhaps it only reloads
    if (partner?.epoch !== p.f) return;
    dropPartner();
    partnerLeft = true;
    heldUntil = clock() + TIMING.holdSeat;
    nextHello = 0;
    refresh();
  }

  /** A packet from a pairing I do not know. */
  let strangerAt = 0;
  let early = [];
  function onStranger(p, via) {
    if (!isHost) { // the host's first messages overtook its welcome: keep them until that arrives
      early.push({ p, via, at: clock() });
      if (early.length > 50) early.shift();
      return;
    }
    if (turnedAway || clock() - strangerAt < 1000) return;
    strangerAt = clock();
    hello(via); // they missed that their seat was taken: make them introduce themselves
  }

  // ---------------------------------------------------------------- who leads

  const chosenAt = byHand ? Date.now() : 0;
  /** Only for a moment: a page that was chosen yesterday and wakes up today is a page like any other. */
  const chosen = () => (Date.now() - chosenAt < 30_000 ? 1 : undefined);
  const paired = () => Boolean(isHost && partner?.confirmedAt && !partner.lost && clock() - partner.heardAt < TIMING.lost);
  const card = () => ({ r: role, c: clientId, at: bornAt, k: claim(), z: isHidden() ? 1 : undefined, b: paired() ? 1 : undefined, u: chosen() });

  // Two hosts. Of one browser: the newest tab. Otherwise the one chosen by hand, then who has a partner, then who is looked at, then the newer game, then the older page
  const rank = (p) => [p.u ? p.at : 0, p.b ? 1 : 0, p.z ? 0 : 1, p.k || 0, -p.at];
  function outranks(a, b) {
    const [x, y] = a.c === b.c ? [[a.at], [b.at]] : [rank(a), rank(b)], i = x.findIndex((v, n) => v !== y[n]);
    return i < 0 ? a.f < b.f : x[i] > y[i];
  }
  let rivalAt = 0;
  /** Another page may think that it leads. */
  function tellRival(via) {
    if (clock() - rivalAt < 1000) return;
    rivalAt = clock();
    const str = JSON.stringify({ f: epoch, t: 'hello', ...card() });
    if (via?.kind === 'direct') via.send(str); else sendRelay(str, secrets.toHost, { backup: true });
  }
  function onRival(p, via) {
    if (outranks({ f: epoch, ...card() }, p)) { if (!turnedAway) tellRival(via); return; }
    awayUntil = 0;
    if (turnedAway?.f === p.f) return;
    if (partner && p.c !== clientId) sayBye(); // my partner should look for that one
    const invited = !turnedAway && p.c !== clientId && !p.b && !p.u; // it is alone, and I have only just come. Whoever has read that the game goes on elsewhere decides for himself
    turnedAway = { f: p.f, moved: p.c === clientId ? 'tab' : 'browser', names: [], at: p.at };
    dropPartner();
    if (invited) events.emit('yield');
    refresh();
  }

  // A guest and the hosts it hears
  let hostSeen = 0, hostBye = 0, hostHidden = false; // when one was heard last, when it said goodbye, whether nobody was looking at its page
  function hostHere() { hostSeen = clock(); hostBye = 0; }
  /** I have a host. Another one counts only if it is his newer tab, or if somebody chose it by hand. */
  const otherHost = (p) => partner && partner.epoch !== p.f && !partner.lost && (partner.at > p.at || (partner.cid !== p.c && !p.u));

  // Guests without a host
  const others = new Map(); // epoch -> { f, k, at, z, old, heardAt }
  let listening = 0, leadAt = 0, asked = false; // since when this page can hear the others, without a break
  function onOtherGuest(p) {
    if (p.c === clientId) return; // an older tab of mine
    others.set(p.f, { f: p.f, k: p.k || 0, at: p.at, z: p.z, old: p.k === undefined, heardAt: clock() });
    findLeader(); // not only in tick(): in a hidden page that runs once a minute
  }
  /** From when on somebody else may lead. A host that only reloads or has a short dropout gets its place back, also on a slow phone. */
  const leadFrom = () => Math.max(listening + TIMING.leadNew, hostBye ? hostBye + TIMING.leadLeft : hostSeen ? hostSeen + (hostHidden ? TIMING.leadLeft : TIMING.leadLost) : 0);
  const mayLead = () => !isHost && !asked && listening > 0 && (!partner || partner.lost) && clock() >= leadFrom();
  /** It has to be the one who was not the guest in the newest game of all, see claimOf(). The others ask it to. */
  function findLeader() {
    for (const [f, o] of others) if (clock() - o.heardAt > 10_000) others.delete(f);
    if (!others.size || !mayLead()) return;
    const me = { f: epoch, k: claim(), at: bornAt, z: isHidden() }, all = [me, ...others.values()].filter((o) => !o.z && !o.old);
    const best = all.sort((a, b) => b.k - a.k || a.at - b.at || (a.f < b.f ? -1 : 1))[0];
    if (best === me) { if (all.length === 1 && [...others.values()].some((o) => o.old)) lead(); return; } // a page from before this rule will never ask
    if (!best || clock() - leadAt < 900) return;
    leadAt = clock();
    const str = JSON.stringify({ f: epoch, t: 'lead', o: best.f });
    sendRelay(str, secrets.toGuest, { backup: true });
    direct?.broadcast(str);
  }
  function lead() { asked = true; events.emit('lead'); }
  /** A guest with a page from before this rule calls nobody but the host. Whoever has waited long enough for one listens there as well. */
  let quiet = null;
  function overhear() {
    if (usesRelay && mayLead()) quiet ??= brokers.subscribe(secrets.toHost, onRelayBytes);
    else if (quiet) { quiet(); quiet = null; }
  }

  // ---------------------------------------------------------------- the pair

  function dropPartner() {
    const p = partner;
    partner = null;
    if (!p) return;
    p.stream.close();
    if (p.volatileTimer > 0) clearTimeout(p.volatileTimer);
  }

  function pair(peer, via) {
    dropPartner();
    turnedAway = null;
    partnerLeft = false;
    busyUntil = clock() + 60_000;
    const p = {
      ...peer, path: null, lost: false, heardAt: clock(), confirmedAt: 0, waitingSince: 0, challengedAt: 0,
      direct: via.kind === 'direct' ? via : null, directPingAt: 0, directWaitingSince: 0,
      brokers: new Map(), relayPingAt: 0, rtt: { p2p: null, relay: null },
      volatile: new Map(), volatileTimer: null, volatileAt: 0, volatileSent: 0, volatileSeen: 0,
      shoutUntil: 0, directBadUntil: 0, oldest: 0, oldestAt: 0, troubleSince: 0, // see shout() and tick()
    };
    p.stream = createStream({
      transmit(str, again, late) {
        if (partner !== p) return;
        sendTo(p, str, copiesOf(again));
        // We may still hear the partner on the direct path, but it does not seem to hear us: use the relay for a while.
        if (late && p.path === 'p2p') { p.directBadUntil = clock() + TIMING.directRetry; queueMicrotask(refresh); }
      },
      deliver: (msg) => events.emit('message', msg),
      // On the direct path a resend also takes the relay, so do not wait long even if the link has become slow.
      rto: () => (p.path === 'p2p' ? Math.min(2500, Math.max(1200, 4 * (p.rtt.p2p ?? 0))) : Math.max(800, 4 * (p.rtt.relay ?? 0))),
    });
    partner = p;
    if (via.kind === 'relay') noteBroker(p.epoch, via.broker);
    if (isHost) welcome(p);
    refresh();
    events.emit('peer', { clientId: p.cid, own: p.mass === 0 });
    if (partner !== p) return;
    ping(p);
    const held = early.filter((e) => e.p.x === p.x && clock() - e.at < 5000);
    early = [];
    for (const e of held) onPacket(e.p, e.via);
  }

  // ---------------------------------------------------------------- status

  function pathTo(p) {
    const now = clock();
    const d = p.direct;
    const stalled = (p.directWaitingSince && now - p.directWaitingSince > TIMING.directStall) || now < p.directBadUntil;
    if (d?.open && !d.shaky && !stalled) return 'p2p';
    if (usesRelay && brokers.openCount) return 'relay';
    return d?.open ? 'p2p' : null;
  }

  /** Recomputes path and status from the facts, and tells listeners only when something changed. */
  function refresh() {
    if (closed) return;
    let next;
    if (fatal) next = { phase: 'failed', path: null, rtt: null, detail: fatal };
    else if (turnedAway) next = { phase: 'full', path: null, rtt: null, detail: turnedAway.moved ? DETAIL.moved : DETAIL.busy, moved: turnedAway.moved, names: turnedAway.names, at: turnedAway.at };
    else if (partner) {
      const p = partner;
      const path = pathTo(p);
      if (path !== p.path) {
        const first = p.path === null && !p.stream.pending;
        if (p.path === 'p2p') { busyUntil = clock() + 60_000; brokers.check(); } // look for a new direct link eagerly for a while
        p.path = path;
        if (path && !first) p.stream.resend(); // what was in flight on the old path may be gone
      }
      const up = !p.lost && path;
      next = up
        ? { phase: 'connected', path, rtt: p.rtt[path] === null ? null : Math.round(p.rtt[path]), detail: DETAIL[path] }
        : { phase: 'reconnecting', path: null, rtt: null, detail: reachable() ? DETAIL.reconnecting : DETAIL.offline };
    } else if (reachable()) {
      next = { phase: 'waiting', path: null, rtt: null, detail: partnerLeft ? DETAIL.left : isHost ? DETAIL.waitingHost : DETAIL.waitingGuest };
    } else {
      const tooLong = clock() - startedAt > TIMING.giveUp;
      next = tooLong ? { phase: 'failed', path: null, rtt: null, detail: DETAIL.failed }
        : { phase: 'connecting', path: null, rtt: null, detail: navigator.onLine === false ? DETAIL.offline : DETAIL.connecting };
    }
    if (Object.keys(next).every((k) => next[k] === status[k])) return;
    status = next;
    events.emit('status', { ...status });
  }

  /** Can we reach any meeting point at all? */
  const reachable = () => Boolean(brokers?.openCount || direct?.signalling);

  // ---------------------------------------------------------------- upkeep

  function tick() {
    const now = clock();
    const slept = now - lastTick > 5000; // hidden tab with throttled timers, or the machine slept
    lastTick = now;
    if (slept) return wake();
    if (!reachable()) listening = 0;
    else if (!listening) { listening = now; heldUntil = Math.min(heldUntil, now + TIMING.holdSeat); }
    if (awayUntil && now > awayUntil) { awayUntil = 0; turnedAway = null; hello(); }
    if (!isHost && secrets) { overhear(); findLeader(); }
    const p = partner;
    if (p) {
      if (!p.lost && p.waitingSince && now - p.waitingSince > TIMING.lost) { p.lost = true; p.brokers.clear(); }
      const { oldest } = p.stream;
      if (oldest !== p.oldest) { p.oldest = oldest; p.oldestAt = now; }
      else if (oldest && now - p.oldestAt > TIMING.stuck && p.path === 'relay') shout(p);
      // Silence, or messages nobody confirms: perhaps it is my own connection to the relays. Keep checking for a minute.
      const trouble = p.lost || (p.waitingSince && now - p.waitingSince > TIMING.stuck) || (oldest && now - p.oldestAt > TIMING.stuck);
      p.troubleSince = trouble ? p.troubleSince || now : 0;
      if (trouble && now - p.troubleSince < 60_000) brokers.check();
      if (p.direct?.open && (p.directWaitingSince || now - p.directPingAt >= TIMING.pingDirect)) ping(p, 'direct');
      const every = p.path === 'relay' || p.lost ? TIMING.pingRelay : TIMING.pingSpare;
      if (now - p.relayPingAt >= every) ping(p, 'relay');
    }
    if ((!p || p.lost) && now >= nextHello && !(isHost && turnedAway)) hello();
    refresh();
  }

  /** The page or the network just came back. Old deadlines mean nothing now: check everything afresh. */
  function wake() {
    if (closed || !brokers) return;
    brokers.wake();
    lastTick = clock();
    listening = 0;
    busyUntil = clock() + 60_000;
    if (partner) { partner.waitingSince = 0; partner.directWaitingSince = 0; ping(partner); }
    if (!partner || partner.lost) hello();
    else if (isHost && secrets) tellRival(); // somebody may have taken over while this page was asleep
    refresh();
  }

  function sayBye() {
    if (byePacket && usesRelay) brokers.publish(partnerTopic(), byePacket);
    if (byePacket && usesRelay && isHost) brokers.publish(secrets.toHost, byePacket); // an older tab of mine may take over again
    direct?.broadcast(JSON.stringify({ f: epoch, t: 'bye', r: role }));
  }

  async function newEpoch() {
    epoch = randomId(10);
    bornAt = born();
    byePacket = null;
    const mine = epoch;
    const bytes = await seal(secrets.key, JSON.stringify({ f: mine, t: 'bye', r: role }));
    if (mine === epoch) byePacket = bytes;
  }

  // Back from the back/forward cache: we already said goodbye, so return as a new page.
  async function onPageShow(e) {
    if (!e.persisted || closed || !secrets) return;
    dropPartner();
    await newEpoch();
    wake();
  }

  const listeners = new AbortController();
  const listen = (target, type, fn) => target?.addEventListener?.(type, fn, { signal: listeners.signal });
  listen(globalThis, 'online', wake);
  listen(globalThis, 'offline', refresh);
  listen(globalThis, 'pagehide', sayBye);
  listen(globalThis, 'pageshow', onPageShow);
  listen(globalThis.document, 'visibilitychange', () => { if (!document.hidden) wake(); else if (partner) ping(partner); }); // the partner should know that this page may fall asleep now
  const ticker = setInterval(tick, TIMING.tick);

  async function start() {
    if (!hasCrypto()) { fatal = DETAIL.insecure; return refresh(); }
    // Sockets open while the keys are being derived.
    brokers = createBrokers({ mqtt: MQTT_BROKERS, nostr: usesRelay ? BACKUP_RELAYS : [] }, { 
      onOpen(i) {
        if (secrets && usesRelay) { if (!partner || partner.lost) hello({ kind: 'relay', broker: i }); if (partner) ping(partner, 'relay'); if (partner?.troubleSince) partner.stream.resend(); }
        refresh();
      },
      onClose: refresh,
    });
    secrets = await deriveSecrets(room);
    if (closed) return;
    await newEpoch();
    if (closed) return;
    if (usesRelay) brokers.subscribe(isHost ? secrets.toHost : secrets.toGuest, onRelayBytes);
    hello();
    refresh();
    if (!usesDirect) return;
    const links = await import('./direct.js').then(({ createDirectLinks }) => createDirectLinks({
      secrets, brokers, nostrRelays: NOSTR_RELAYS,
      onText: onDirectText,
      onJoin(via) { hello(via); if (partner) via.send(wrap(partner, `{"t":"ping","i":${Math.round(clock())},"a":${partner.stream.received}}`)); },
      onChange: refresh,
      announceEvery: () => (clock() < busyUntil && partner?.path !== 'p2p' ? 5000 : 60_000),
    }));
    if (closed) return links.close();
    direct = links;
    refresh();
  }

  start().catch((err) => { console.error(err); if (!usesRelay || !secrets) { fatal = DETAIL.failed; refresh(); } });

  return {
    get status() { return { ...status }; },
    on: events.on,
    send(msg, { volatile = false } = {}) {
      if (closed || !partner) return; // no partner, no stream: `peer` always starts from a fresh snapshot
      if (volatile) { if (!partner.lost) sendVolatile(partner, msg); } else partner.stream.send(msg);
    },
    close() {
      if (closed) return;
      if (secrets && brokers) sayBye();
      closed = true;
      clearInterval(ticker);
      listeners.abort();
      dropPartner();
      direct?.close();
      brokers?.close();
      events.clear();
      status = { phase: 'connecting', path: null, rtt: null, detail: 'Closed' };
    },
    /** For tests and troubleshooting only. */
    debug: {
      killDirect: () => direct?.debug.kill() ?? 0,
      blockDirect: (on) => direct?.debug.block(on),
      dropSockets: () => brokers?.sockets.forEach((s) => s.socket?.onclose?.()), // as if the line was cut: close() alone waits up to a minute for the server
      openSockets: () => (brokers?.inUse ?? 0) + (direct?.debug.sockets() ?? 0),
      info: () => ({
        epoch, status, brokers: brokers?.sockets.map((s) => `${new URL(s.url).hostname}:${s.open ? 'open' : 'closed'}`),
        nostr: direct?.signalling ?? 0, directLinks: direct?.debug.count() ?? 0,
        partner: partner && { epoch: partner.epoch, path: partner.path, pending: partner.stream.pending, rtt: partner.rtt, brokers: [...partner.brokers] },
      }),
    },
  };
}
