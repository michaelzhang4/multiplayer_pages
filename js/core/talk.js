// What the people of a room say to each other beside the game: reactions, stickers and chat. No DOM in here: it also runs in Node.
//
// Messages, sent with session.tell(kind, payload, to). A game never sees them. They come with the place (0-3) of the person who sent them.
//   react    '😛'
//   sticker  { id, size }     I use this one. Whoever has it shows it, whoever does not asks for its pieces
//   ask      { id, i }        send me piece i
//   piece    { id, i, s }     here it is, as base64
//   chat     { id, text }     to each one alone, until they have confirmed it
//   got      [id, …]          these messages of yours are in my conversation now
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
const PLACES = [0, 1, 2, 3];
const STORE = 'mp:chat:';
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
  const listeners = {}, offs = [];
  const on = (type, fn) => { (listeners[type] ??= new Set()).add(fn); return () => listeners[type].delete(fn); };
  const emit = (type, value) => { for (const fn of [...(listeners[type] ?? [])]) fn(value); };
  const others = () => session.people.filter((p) => p && !p.me && !p.left);

  // ---------------------------------------------------------------- stickers I send

  const offers = new Map(); // id -> { data, fresh, next }. Each use of a sticker lets everybody fetch it once: `fresh` who may start, `next` the piece each of them is at
  let outbox = [], pace = null;

  function sticker({ id, type, bytes, moving }) {
    const data = offers.get(id)?.data ?? toBase64(bytes);
    emit('sticker', { place: session.place, url: `data:${type};base64,${data}`, moving });
    if (!session.partnerOnline) return;
    offers.set(id, { next: new Map(), ...offers.get(id), data, fresh: new Set(PLACES) });
    if (offers.size > OFFERS) offers.delete(offers.keys().next().value);
    session.tell('sticker', { id, size: data.length });
  }
  function onAsk({ id, i }, from) {
    const offer = offers.get(id);
    if (!offer) return;
    if (i === 0 && offer.fresh.delete(from)) offer.next.set(from, 0);
    if (i !== offer.next.get(from) || i * PIECE >= offer.data.length) return;
    offer.next.set(from, i + 1);
    outbox.push({ to: from, piece: { id, i, s: offer.data.slice(i * PIECE, (i + 1) * PIECE) } });
    post();
  }
  function post() {
    if (pace !== null || !outbox.length) return;
    const { to, piece } = outbox.shift();
    session.tell('piece', piece, to);
    pace = later(() => { pace = null; post(); }, PACE_MS);
  }

  // ---------------------------------------------------------------- stickers I receive

  const theirs = new Map();        // place and id -> { url, moving }, the one used last at the end. In memory only
  const due = PLACES.map(() => []); // by place, announced and not here yet: { id, size, at, moved, asked, parts }

  function onSticker({ id, size }, from) {
    if (!isId(id) || !Number.isInteger(size) || size < 1 || size > MOST_CHARS) return;
    const key = `${from} ${id}`, known = theirs.get(key), now = clock(), list = due[from];
    if (known) { theirs.delete(key); theirs.set(key, known); emit('sticker', { place: from, ...known }); return; }
    if (list.length && now - list[0].moved > STUCK_MS) { list.shift(); fetchNext(from); }
    const coming = list.find((d) => d.id === id);
    if (coming) { coming.at = now; return; }
    if (list.length >= 6) return;
    list.push({ id, size, at: now, moved: now, asked: 0, parts: [] });
    fetchNext(from);
  }
  function fetchNext(from) {
    const d = due[from][0];
    if (d && !d.asked) d.moved = clock();
    while (d && d.asked < d.parts.length + AT_ONCE && d.asked * PIECE < d.size) session.tell('ask', { id: d.id, i: d.asked++ }, from);
  }
  function onPiece({ id, i, s }, from) {
    const d = due[from][0];
    if (!d || d.id !== id || d.parts.length !== i) return;
    const left = d.size - i * PIECE, whole = typeof s === 'string' && s.length === Math.min(PIECE, left);
    if (whole) { d.parts.push(s); d.moved = clock(); }
    if (!whole || left <= PIECE) { due[from].shift(); if (whole) unpack(d, from); }
    fetchNext(from);
  }
  function unpack({ id, at, parts }, from) {
    let picture = null;
    try { picture = readPicture(fromBase64(parts.join(''))); } catch { /* not base64 */ }
    if (!picture || !fits(picture)) return;
    const found = { url: `data:${picture.type};base64,${toBase64(picture.bytes)}`, moving: picture.frames > 1 };
    theirs.set(`${from} ${id}`, found);
    let chars = 0;
    for (const { url } of theirs.values()) chars += url.length;
    for (const [old, { url }] of theirs) { if (theirs.size <= CACHE.count && chars <= CACHE.chars) break; theirs.delete(old); chars -= url.length; }
    if (clock() - at < FRESH_MS) emit('sticker', { place: from, ...found });
  }

  // ---------------------------------------------------------------- chat

  let KEY = STORE + session.pid; // one per person: in dev/harness.html all of them sit in one tab
  const handed = new Set();        // message and place: it is on its way to the page that person has open now
  const confirm = PLACES.map(() => []);
  let log = [];                    // { id, place, text, mine }. Theirs: name. Mine: sent, somebody has it, and open, the places that still have to get it. Null: whoever comes first
  let unread = 0, news = 0, settling = null, soon = null;

  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (saved?.room === session.room && Array.isArray(saved.log)) { log = saved.log; unread = saved.unread; }
  } catch { /* unreadable or blocked */ }
  try { // what was said in another room does not stay in this tab
    for (const key of new Set([KEY, ...Object.keys(storage ?? {})])) if (key.startsWith(STORE) && JSON.parse(storage.getItem(key))?.room !== session.room) storage.removeItem(key);
  } catch { /* unreadable or blocked */ }

  function save() {
    try { if (log.length) storage?.setItem(KEY, JSON.stringify({ room: session.room, unread, log })); else storage?.removeItem(KEY); }
    catch { /* full or blocked: the conversation then ends with this page */ }
  }
  function add(message) { log.push(message); if (log.length > KEEP) log.splice(0, log.length - KEEP); }
  function settle() {
    settling ??= later(() => {
      settling = null;
      save();
      confirm.forEach((ids, place) => { while (ids.length) session.tell('got', ids.splice(0, 100), place); });
      const fresh = news;
      news = 0;
      emit('chat', { news: fresh });
    }, SETTLE_MS);
  }

  function say(v) {
    const text = tidy(v);
    if (!text) return false;
    const list = others().map((p) => p.place);
    add({ id: randomId(10), place: session.place, mine: true, text, sent: false, open: list.length ? list : null });
    deliver();
    save();
    emit('chat', { news: 0 });
    return true;
  }
  /** Everything somebody has not confirmed goes out as soon as they are there. A moment later: with a new page of theirs `players` comes before `joined`. */
  function look() { soon ??= later(() => { soon = null; deliver(); }, 0); }
  function deliver() {
    const here = others().filter((p) => p.connected).map((p) => p.place);
    if (!here.length) return;
    for (const m of log) {
      if (!m.mine) continue;
      m.open ??= here;
      for (const place of m.open) {
        const key = `${place} ${m.id}`;
        if (!here.includes(place) || handed.has(key)) continue;
        handed.add(key);
        session.tell('chat', { id: m.id, text: m.text }, place);
      }
    }
  }
  function onChat({ id, text: raw }, from) {
    const text = tidy(raw);
    if (!isId(id) || !text) return;
    confirm[from].push(id);
    if (!log.some((m) => !m.mine && m.place === from && m.id === id)) { // it comes again if the first confirmation got lost
      add({ id, place: from, mine: false, text, name: session.people[from]?.name ?? '' });
      unread = Math.min(unread + 1, KEEP);
      news++;
    }
    settle();
  }
  function onGot(ids, from) {
    if (!Array.isArray(ids) || ids.length > 100) return;
    for (const m of log) if (m.mine && m.open?.includes(from) && ids.includes(m.id)) { m.sent = true; m.open = m.open.filter((p) => p !== from); }
    settle();
  }

  // ---------------------------------------------------------------- the line

  const receive = { sticker: onSticker, ask: onAsk, piece: onPiece, chat: onChat };
  offs.push(session.on('tell', (kind, p, from) => {
    if (!PLACES.includes(from)) return;
    if (kind === 'react') { if (isEmoji(p)) emit('react', { place: from, emoji: p }); } else if (kind === 'got') onGot(p, from);
    else if (isObj(p) && Object.hasOwn(receive, kind)) receive[kind](p, from);
  }));
  offs.push(session.on('joined', ({ place }) => { // another page of theirs: it has nothing yet
    for (const offer of offers.values()) { offer.fresh.delete(place); offer.next.delete(place); }
    outbox = outbox.filter((x) => x.to !== place);
    due[place].length = 0;
    for (const key of handed) if (key.startsWith(`${place} `)) handed.delete(key);
    look();
  }));
  offs.push(session.on('left', ({ place }) => { for (const m of log) if (m.mine && m.open) m.open = m.open.filter((p) => p !== place); }));
  for (const type of ['players', 'status']) offs.push(session.on(type, look));
  offs.push(session.on('identity', (pid) => { // "I am Ann": after a refresh this tab looks for the conversation under her name
    const old = KEY;
    KEY = STORE + pid;
    if (!log.length || old === KEY) return;
    save();
    try { storage?.removeItem(old); } catch { /* blocked */ }
  }));

  return {
    on, sticker, say,
    react(emoji) { if (!isEmoji(emoji)) return; session.tell('react', emoji); emit('react', { place: session.place, emoji }); },
    get log() { return log; },
    get unread() { return unread; },
    /** The conversation has been looked at. */
    read() { if (!unread) return; unread = 0; save(); emit('chat', { news: 0 }); },
    /** The room is gone, and what was said in it. */
    forget() { log = []; unread = news = 0; handed.clear(); save(); emit('chat', { news: 0 }); },
    close() { for (const off of offs) off(); cancel(pace); cancel(soon); if (settling !== null) { cancel(settling); save(); } },
  };
}
