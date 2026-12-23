// Reliable, ordered, exactly-once message stream on top of links that may lose, repeat or reorder packets.
// One stream exists per pair of page loads. It knows nothing about networks, which also makes it easy to test.
//
// Wire format (JSON strings, so a packet can be resent without encoding its messages again):
//   data: { t: 'd', s: <first sequence number>, m: [messages], a: <cumulative ack> }
//   ack:  { t: 'a', a: <cumulative ack>, g: 1 if later messages are already here, i.e. something is missing }

const MAX_BATCH_CHARS = 48_000; // public brokers cap packet size
const MAX_AHEAD = 5000; // out-of-order messages we are willing to hold
const MAX_RTO = 6000;

/**
 * @param {object} io
 * @param {(packet: string, again: boolean, late: boolean) => void} io.transmit   send one packet on the best path; `again` if it may have
 *   got lost before, `late` if that is because nobody confirmed it in time
 * @param {(msg: any) => void} io.deliver          called once per message, in order
 * @param {() => number} io.rto                    current resend timeout in ms
 */
export function createStream({
  transmit, deliver, rto, now = Date.now,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
}) {
  // Sending side
  const unacked = new Map(); // seq -> { json, at }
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

  let closed = false;
  const timeout = () => Math.min(MAX_RTO, rto() * backoff);

  function sendRange(seqs, again = false, late = false) {
    const at = now();
    let batch = [], chars = 0, first = 0;
    const flush = () => {
      if (!batch.length) return;
      ackDue = false; // the ack rides along
      transmit(`{"t":"d","s":${first},"m":[${batch.join(',')}],"a":${received}}`, again, late);
      batch = [];
      chars = 0;
    };
    for (const seq of seqs) {
      const item = unacked.get(seq);
      if (!item) continue;
      if (batch.length && (seq !== first + batch.length || chars + item.json.length > MAX_BATCH_CHARS)) flush();
      if (!batch.length) first = seq;
      batch.push(item.json);
      chars += item.json.length;
      item.at = at;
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
    backoff = Math.min(8, backoff * 1.6);
    sendRange([...unacked.keys()], true, true);
  }

  function onAck(ack, gap) {
    if (closed || !Number.isInteger(ack)) return;
    let progress = false;
    for (const seq of unacked.keys()) { // a Map keeps insertion order, so these ascend
      if (seq > ack) break;
      unacked.delete(seq);
      progress = true;
    }
    if (progress) backoff = 1;
    if (gap && unacked.size) { // the partner is missing something: resend whatever had time to arrive
      const cutoff = now() - rto() / 2;
      const late = [...unacked].filter(([, item]) => item.at <= cutoff).map(([seq]) => seq);
      if (late.length) return sendRange(late, true);
    }
    if (progress) arm();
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
        deliver(msg);
      }
      delivering = false;
    }
    // Runs after any reply the handlers just queued: that reply already carried the ack.
    queueMicrotask(() => { if (ackDue && !closed) sendAck(); });
  }

  function sendAck() {
    ackDue = false;
    transmit(`{"t":"a","a":${received}${ahead.size ? ',"g":1' : ''}}`, false);
  }

  return {
    send(msg) {
      if (closed) return;
      // Encoded now: the caller may change the object afterwards, and we may have to resend it.
      unacked.set(nextSeq++, { json: JSON.stringify(msg) ?? 'null', at: now() });
      if (!queued) { queued = true; queueMicrotask(flushNew); }
    },
    onData,
    onAck,
    /** The path changed or came back: whatever was in flight may be gone. */
    resend() { backoff = 1; sendRange([...unacked.keys()].filter((seq) => seq <= sentUpTo), true); },
    get received() { return received; },
    get gap() { return ahead.size > 0; },
    get pending() { return unacked.size; },
    /** Sequence number of the oldest unconfirmed message, 0 if there is none. */
    get oldest() { return unacked.size ? unacked.keys().next().value : 0; },
    close() { closed = true; clearTimer(timer); unacked.clear(); ahead.clear(); },
  };
}
