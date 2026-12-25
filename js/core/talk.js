// What two people say to each other beside the game: reactions, stickers and chat. No DOM in here: it also runs in Node.
//
// Messages, sent with session.tell(kind, payload). A game never sees them.
//   react    '😛'
//   sticker  { id, size }     I use this one. Whoever has it shows it, whoever does not asks for its pieces
//   ask      { id, i }        send me piece i
//   piece    { id, i, s }     here it is, as base64
//   chat     { id, text }
//   got      [id, …]          these messages are in my conversation now
//
// Everything that arrives is untrusted. A sticker counts only after its bytes were read as a picture, and nobody can fetch one I have not used.
import { isEmoji } from './emoji.js';
import { LIMITS, fits, fromBase64, readPicture, toBase64 } from './picture.js';
import { randomId } from './rng.js';

export const PIECE = 12_000;   // characters. Public relays refuse large packets
const PACE_MS = 30;            // between two pieces, or they would travel in one packet
const AT_ONCE = 4;             // pieces on their way. The moves of the game share the line with them
const FRESH_MS = 30_000;       // a sticker that takes longer to arrive is kept for the next time and not shown
const STUCK_MS = 15_000;       // a transfer that stands still this long makes room for the next one
const MOST_CHARS = Math.ceil(LIMITS.bytes / 3) * 4;
const CACHE = { count: 40, chars: 12_000_000 };
const OFFERS = 20;
const KEEP = 200;              // messages
const SETTLE_MS = 100;         // what arrives together is stored, confirmed and painted together
export const TEXT_MAX = 500;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[\w-]{4,64}$/.test(v);

/** One line of plain text. Characters that turn, hide or pile up are dropped, the invisible ones inside emoji and some scripts stay. */
export function tidy(v) {
  if (typeof v !== 'string') return '';
  const text = v.slice(0, TEXT_MAX).replace(/[\p{Cc}\s]+/gu, ' ').replace(/[\p{Cs}\p{Co}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, '')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1').trim();
  return /[^\s\p{Cf}\p{M}]/u.test(text) ? text : '';
}

/**
 * @param {object} o
 * @param {object} o.session      see session.js
 * @param {Storage} [o.storage]   keeps the conversation through a refresh
 */
export function createTalk({ session, storage = null, clock = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  const { seat: me, other } = session, listeners = {}, offs = [];
  const on = (type, fn) => { (listeners[type] ??= new Set()).add(fn); return () => listeners[type].delete(fn); };
  const emit = (type, value) => { for (const fn of [...(listeners[type] ?? [])]) fn(value); };

  // ---------------------------------------------------------------- stickers I send

  const offers = new Map(); // id -> { data, next, fresh }. Each use of a sticker lets the partner fetch it once
  const outbox = [];
  let pace = null;

  function sticker({ id, type, bytes, moving }) {
    const data = offers.get(id)?.data ?? toBase64(bytes);
    emit('sticker', { seat: me, url: `data:${type};base64,${data}`, moving });
    if (!session.partnerOnline) return;
    offers.set(id, { next: -1, ...offers.get(id), data, fresh: true });
    if (offers.size > OFFERS) offers.delete(offers.keys().next().value);
    session.tell('sticker', { id, size: data.length });
  }
  function onAsk({ id, i }) {
    const offer = offers.get(id);
    if (!offer) return;
    if (i === 0 && offer.fresh) { offer.fresh = false; offer.next = 0; }
    if (i !== offer.next || i * PIECE >= offer.data.length) return;
    offer.next++;
    outbox.push({ id, i, s: offer.data.slice(i * PIECE, (i + 1) * PIECE) });
    post();
  }
  function post() {
    if (pace !== null || !outbox.length) return;
    session.tell('piece', outbox.shift());
    pace = later(() => { pace = null; post(); }, PACE_MS);
  }

  // ---------------------------------------------------------------- stickers I receive

  const theirs = new Map(); // id -> { url, moving }, the one used last at the end. In memory only
  const due = [];           // announced and not here yet: { id, size, at, moved, asked, parts }

  function onSticker({ id, size }) {
    if (!isId(id) || !Number.isInteger(size) || size < 1 || size > MOST_CHARS) return;
    const known = theirs.get(id), now = clock();
    if (known) { theirs.delete(id); theirs.set(id, known); emit('sticker', { seat: other, ...known }); return; }
    if (due.length && now - due[0].moved > STUCK_MS) { due.shift(); fetchNext(); }
    const coming = due.find((d) => d.id === id);
    if (coming) { coming.at = now; return; }
    if (due.length >= 6) return;
    due.push({ id, size, at: now, moved: now, asked: 0, parts: [] });
    fetchNext();
  }
  function fetchNext() {
    const d = due[0];
    if (d && !d.asked) d.moved = clock();
    while (d && d.asked < d.parts.length + AT_ONCE && d.asked * PIECE < d.size) session.tell('ask', { id: d.id, i: d.asked++ });
  }
  function onPiece({ id, i, s }) {
    const d = due[0];
    if (!d || d.id !== id || d.parts.length !== i) return;
    const left = d.size - i * PIECE, whole = typeof s === 'string' && s.length === Math.min(PIECE, left);
    if (whole) { d.parts.push(s); d.moved = clock(); }
    if (!whole || left <= PIECE) { due.shift(); if (whole) unpack(d); }
    fetchNext();
  }
  function unpack({ id, at, parts }) {
    let picture = null;
    try { picture = readPicture(fromBase64(parts.join(''))); } catch { /* not base64 */ }
    if (!picture || !fits(picture)) return;
    const found = { url: `data:${picture.type};base64,${toBase64(picture.bytes)}`, moving: picture.frames > 1 };
    theirs.set(id, found);
    let chars = 0;
    for (const { url } of theirs.values()) chars += url.length;
    for (const [old, { url }] of theirs) { if (theirs.size <= CACHE.count && chars <= CACHE.chars) break; theirs.delete(old); chars -= url.length; }
    if (clock() - at < FRESH_MS) emit('sticker', { seat: other, ...found });
  }

  // ---------------------------------------------------------------- chat

  const KEYS = ['mp:chat:0', 'mp:chat:1']; // one per seat: both may sit in one tab, see dev/harness.html
  const handed = new Set(); // my messages that are on their way to the page the partner has open now
  const confirm = [];
  let log = [];             // { id, seat, text, name } and, on mine, sent: the partner's page has confirmed it
  let unread = 0, news = 0, settling = null;

  for (const [seat, key] of KEYS.entries()) {
    try {
      const saved = JSON.parse(storage?.getItem(key) ?? 'null');
      if (saved && saved.room !== session.room) storage.removeItem(key);
      else if (saved && seat === me && Array.isArray(saved.log)) { log = saved.log; unread = saved.unread; }
    } catch { /* unreadable or blocked */ }
  }
  function save() {
    try { if (log.length) storage?.setItem(KEYS[me], JSON.stringify({ room: session.room, unread, log })); else storage?.removeItem(KEYS[me]); }
    catch { /* full or blocked: the conversation then ends with this page */ }
  }
  function add(message) { log.push(message); if (log.length > KEEP) log.splice(0, log.length - KEEP); }
  function settle() {
    settling ??= later(() => {
      settling = null;
      save();
      while (confirm.length) session.tell('got', confirm.splice(0, 100));
      const fresh = news;
      news = 0;
      emit('chat', { news: fresh });
    }, SETTLE_MS);
  }

  function say(v) {
    const text = tidy(v);
    if (!text) return false;
    add({ id: randomId(10), seat: me, text, sent: false });
    deliver();
    save();
    emit('chat', { news: 0 });
    return true;
  }
  /** Everything the partner has not confirmed goes out as soon as there is somebody to receive it. */
  function deliver() {
    if (!session.partnerOnline) return;
    for (const m of log) if (m.seat === me && !m.sent && !handed.has(m.id)) { handed.add(m.id); session.tell('chat', { id: m.id, text: m.text }); }
  }
  function onChat({ id, text: raw }) {
    const text = tidy(raw);
    if (!isId(id) || !text) return;
    confirm.push(id);
    if (!log.some((m) => m.seat === other && m.id === id)) { // it comes again if the first confirmation got lost
      add({ id, seat: other, text, name: session.players[other].name });
      unread = Math.min(unread + 1, KEEP);
      news++;
    }
    settle();
  }
  function onGot(ids) {
    if (!Array.isArray(ids) || ids.length > 100) return;
    for (const m of log) if (m.seat === me && !m.sent && ids.includes(m.id)) m.sent = true;
    settle();
  }

  // ---------------------------------------------------------------- the line

  const receive = { sticker: onSticker, ask: onAsk, piece: onPiece, chat: onChat };
  offs.push(session.on('tell', (kind, p) => {
    if (kind === 'react') { if (isEmoji(p)) emit('react', { seat: other, emoji: p }); } else if (kind === 'got') onGot(p);
    else if (isObj(p) && Object.hasOwn(receive, kind)) receive[kind](p);
  }));
  offs.push(session.on('joined', () => { offers.clear(); outbox.length = due.length = 0; handed.clear(); deliver(); })); // another page: it has nothing yet
  offs.push(session.on('status', deliver));

  return {
    on, sticker, say,
    react(emoji) { if (!isEmoji(emoji)) return; session.tell('react', emoji); emit('react', { seat: me, emoji }); },
    get log() { return log; },
    get unread() { return unread; },
    /** The conversation has been looked at. */
    read() { if (!unread) return; unread = 0; save(); emit('chat', { news: 0 }); },
    /** The room is gone, and what was said in it. */
    forget() { log = []; unread = news = 0; handed.clear(); save(); emit('chat', { news: 0 }); },
    close() { for (const off of offs) off(); cancel(pace); if (settling !== null) { cancel(settling); save(); } },
  };
}
