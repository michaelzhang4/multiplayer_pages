// Reliable, ordered, exactly-once message stream on top of links that may lose, repeat or reorder packets.
// One stream exists per pair of page loads. It knows nothing about networks, which also makes it easy to test.
//
// Wire format (JSON strings, so a packet can be resent without encoding its messages again):
//   data: { t: 'd', s: <first sequence number>, m: [messages], a: <cumulative ack> }
//   ack:  { t: 'a', a: <cumulative ack>, g: 1 if later messages are already here, i.e. something is missing }
// A long message, like a whole match, goes in pieces that count as messages of their own: { $: <part of its text>, e: 1 if it is the last one }

const MAX_BATCH_CHARS = 48_000; // public brokers cap packet size
const PIECE_CHARS = 30_000; // written as text once more it gets longer
const MOST_CHARS = 4_000_000; // nobody can make me collect more than that
const MAX_AHEAD = 5000; // out-of-order messages we are willing to hold
const MAX_RTO = 6000;

/**
 * How long to wait for a confirmation before sending it again, in ms.
 * @param {'p2p'|'relay'|null} path
 * @param {number|null} rtt   of a ping. null: nobody knows yet, and mobile data can take a second
 * @param {number} [trip]     about the longest that a message and its confirmation took lately: a large one takes longer than a ping
 */
export function patience(path, rtt, trip = 0) {
  const usual = Math.max(4 * (rtt ?? 0), 1.5 * trip);
  if (path === 'p2p') return Math.min(2500, Math.max(1200, usual)); // a resend also takes the relay, so do not wait long even if the direct path has become slow
  return Math.max(rtt === null ? 1500 : 800, usual);
}

/**
 * @param {object} io
 * @param {(packet: string, again: number, late: boolean) => void} io.transmit   send one packet on the best path; `again`: how often it may have
 *   got lost on this path before, `late` if that is because nobody confirmed it in time
 * @param {(msg: any) => void} io.deliver          called once per message, in order
 * @param {() => number} io.rto                    current resend timeout in ms
 * @param {(ms: number) => void} [io.onTrip]       a packet and its confirmation took so long
 */
export function createStream({
  transmit, deliver, rto, onTrip = () => {}, now = Date.now,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
}) {
  // Sending side
  const unacked = new Map(); // seq -> { json, at, sent, again }. sent: how often in all. again: how often since the path is what it is
  let nextSeq = 1;
  let sentUpTo = 0; // highest sequence number transmitted at least once
  let queued = false;
  let backoff = 1;
  let timer = null;

  // Receiving side
  const ahead = new Map(); // seq -> message that arrived early
  let received = 0; // everything up to here was delivered
  let ackDue = false;
  let delivering = false;
  let pieces = [], chars = 0; // of a long message that is not complete yet

  let closed = false;
  const timeout = () => Math.min(MAX_RTO, rto() * backoff);

  function sendRange(seqs, late = false) {
    const at = now();
    let batch = [], chars = 0, first = 0, again = 0;
    const flush = () => {
      if (!batch.length) return;
      ackDue = false; // the ack rides along
      transmit(`{"t":"d","s":${first},"m":[${batch.join(',')}],"a":${received}}`, again, late);
      batch = [];
      chars = again = 0;
    };
    for (const seq of seqs) {
      const item = unacked.get(seq);
      if (!item) continue;
      if (batch.length && (seq !== first + batch.length || chars + item.json.length > MAX_BATCH_CHARS)) flush();
      if (!batch.length) first = seq;
      batch.push(item.json);
      chars += item.json.length;
      item.at = at;
      item.sent++;
      again = Math.max(again, item.again++);
      if (seq > sentUpTo) sentUpTo = seq;
    }
    flush();
    arm();
  }

  function flushNew() {
    queued = false;
    if (closed) return;
    const seqs = [];
    for (let seq = sentUpTo + 1; seq < nextSeq; seq++) seqs.push(seq);
    sendRange(seqs);
  }

  function arm() {
    clearTimer(timer);
    timer = null;
    if (closed || !unacked.size) return;
    const [oldest] = unacked.values();
    timer = setTimer(onTimeout, Math.max(20, oldest.at + timeout() - now()));
  }

  function onTimeout() {
    timer = null;
    if (closed || !unacked.size) return;
    const [oldest] = unacked.values();
    if (now() - oldest.at < timeout()) return arm();
    const due = waiting(timeout() / 2);
    backoff = Math.min(8, backoff * 1.6);
    sendRange(due, true);
  }
  /** What has not been confirmed for so long. */
  const waiting = (ms) => [...unacked].filter(([, item]) => item.sent && now() - item.at >= ms).map(([seq]) => seq);

  function onAck(ack, gap) {
    if (closed || !Number.isInteger(ack)) return;
    let newest = null;
    for (const [seq, item] of unacked) { // a Map keeps insertion order, so these ascend
      if (seq > ack) break;
      unacked.delete(seq);
      newest = item;
    }
    // Only a packet that went out once says how long the line takes: the answer to any other may belong to the first copy or to the last one. On a slow
    // line the timeout stays long until there is such an answer. Otherwise every packet would go out twice, and make the line slower still.
    if (newest?.sent === 1) { backoff = 1; onTrip(now() - newest.at); }
    if (gap && unacked.size) { // the partner is missing something: resend whatever had time to arrive
      const late = waiting(rto() / 2);
      if (late.length) return sendRange(late);
    }
    arm(); // also without progress: perhaps we know better by now how long the line takes
  }

  function onData({ s, m, a }) {
    if (closed) return;
    onAck(a);
    if (!Number.isInteger(s) || !Array.isArray(m)) return;
    m.forEach((msg, i) => {
      const seq = s + i;
      if (seq > received && seq <= received + MAX_AHEAD && !ahead.has(seq)) ahead.set(seq, msg);
    });
    ackDue = true;
    if (!delivering) { // a handler may cause another packet to arrive synchronously
      delivering = true;
      while (!closed && ahead.has(received + 1)) {
        const msg = ahead.get(++received);
        ahead.delete(received);
        if (typeof msg?.$ === 'string') onPiece(msg); else deliver(msg);
      }
      delivering = false;
    }
    // Runs after any reply the handlers just queued: that reply already carried the ack.
    queueMicrotask(() => { if (ackDue && !closed) sendAck(); });
  }

  function onPiece({ $: text, e: last }) {
    chars += text.length;
    if (chars <= MOST_CHARS) pieces.push(text);
    if (last !== 1) return;
    const whole = chars <= MOST_CHARS ? pieces.join('') : '';
    pieces = [];
    chars = 0;
    let msg;
    try { msg = JSON.parse(whole); } catch { return; }
    deliver(msg);
  }

  function sendAck() {
    ackDue = false;
    transmit(`{"t":"a","a":${received}${ahead.size ? ',"g":1' : ''}}`, false);
  }

  return {
    send(msg) {
      if (closed) return;
      // Encoded now: the caller may change the object afterwards, and we may have to resend it.
      const text = JSON.stringify(msg) ?? 'null', put = (json) => unacked.set(nextSeq++, { json, at: now(), sent: 0, again: 0 });
      if (text.length <= MAX_BATCH_CHARS) put(text);
      else for (let i = 0; i < text.length; i += PIECE_CHARS) put(JSON.stringify({ $: text.slice(i, i + PIECE_CHARS), e: i + PIECE_CHARS < text.length ? undefined : 1 }));
      if (!queued) { queued = true; queueMicrotask(flushNew); }
    },
    onData,
    onAck,
    /** The path changed or came back: whatever has been in flight for so long may be gone. */
    resend(ms = 0) {
      if (closed) return;
      backoff = 1;
      const due = waiting(ms);
      for (const seq of due) unacked.get(seq).again = 0;
      sendRange(due);
    },
    get received() { return received; },
    get gap() { return ahead.size > 0; },
    get pending() { return unacked.size; },
    /** Sequence number of the oldest unconfirmed message, 0 if there is none. */
    get oldest() { return unacked.size ? unacked.keys().next().value : 0; },
    close() { closed = true; clearTimer(timer); unacked.clear(); ahead.clear(); },
  };
}
