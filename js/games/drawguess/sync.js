// Ink between the pages. It is not part of the game state: every change of a drawing goes out as one small message with
// a rising version number, and every page keeps every drawing of the match. Whoever notices that a version is missing
// (after a refresh, or a gap in the connection) asks a page that has it for the whole drawing, which then arrives in pieces.
// So a drawing is there for everybody as long as one page still has it, whoever drew it and whoever is gone.
//
// Messages, all with g (the match) and, except `have`, d (the drawing):
//   b p e   stroke: begin { c, s, f, p }, more points { p }, end        f  fill { c, p }      u  undo      c  clean sheet
//   have    { l: [[d, v, by], …], q }   the versions I hold, and who drew them. q: 1 asks for yours
//   want    {}                          send me that drawing
//   snap    { v, i, n, s }              piece i of n of version v
//
// Everything that arrives is untrusted. Lines only count from the artist of that drawing, and a whole drawing only from somebody who was asked for it.
import { MAX, blank, change, parse, write } from './ink.js';

const BATCH_MS = 40;          // live points go out this often
export const PIECE = 12_000;  // characters. Public relays refuse large packets
const MAX_PIECES = Math.ceil((MAX.points * 4 + MAX.ops * 6) / PIECE);
const PACE_MS = 30;           // between pieces of finished drawings
const AGAIN_MS = 1200;        // before asking for the same drawing again
const HOLD_MS = 1500;         // an artist who refreshed waits this long for a newer copy from the others
const SAVE_MS = 700;
const TELL_MS = 1000;         // after a finished drawing has changed here
const CHECK_MS = 2500;        // until I ask somebody who has not told me about a finished drawing
const EPOCH = 1e6;            // a version jump that no normal drawing can reach
const MAX_VERSION = 1e12;

const isVersion = (v) => Number.isSafeInteger(v) && v >= 0 && v < MAX_VERSION;

/**
 * @param {object} o
 * @param {number} o.me                          my seat
 * @param {number[]} [o.others]                  all the other seats
 * @param {() => number[]} [o.here]              those of them who are connected
 * @param {(message: object, to?: number) => void} o.send     reliable and in order while both pages stay open. Without `to` it goes to all the others
 * @param {(d: number) => void} [o.onChange]     drawing d looks different now
 * @param {{ get(key: string): string | null, set(key: string, value: string): void, reset(): void }} [o.store]
 */
export function createInk({ me, others = [1 - me], here = () => others, send, onChange = () => {}, store = null, clock = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  const book = new Map();     // d -> { d, by, v, drawing, old, dirty, jumps }. old: it was there before this page knew of it
  const told = new Map();     // seat -> d -> { v, by }: what that page has, as far as I know
  const heard = new Set();    // seats whose whole list I have
  const pieces = new Map();   // `d seat` -> { v, n, parts }
  const wanted = new Map();   // d -> { at, tries, from, asked }. from: the seat I asked last. asked: all of them, one after the other
  const answered = new Map(); // `d seat` -> when it was last sent whole
  const outbox = [];
  const timers = { batch: null, out: null, save: null, ask: null, tell: null, check: null };
  let tag = null, current = null, buffer = '', holdUntil = 0, again = false, checks = 0, dead = false;

  const post = (k, more, to) => send({ k, g: tag, ...more }, to);
  const wake = (name, fn, ms) => { timers[name] ??= later(() => { timers[name] = null; if (!dead) fn(); }, ms); };

  // ---------------------------------------------------------------- which drawings there are

  function open(d, by, old) {
    const entry = { d, by, v: 0, drawing: blank(), old, dirty: false, jumps: 0 };
    const saved = old && store?.get(`${d}`);
    if (typeof saved === 'string') { // version|text, or version|artist|text
      const cut = saved.split('|'), v = Number(cut[0]), drawing = parse(cut.at(-1));
      if (drawing && isVersion(v) && (cut.length === 2 || (cut.length === 3 && Number(cut[1]) === by))) { entry.v = v; entry.drawing = drawing; }
    }
    book.set(d, entry);
    return entry;
  }
  function drop(d) {
    for (const list of [book, wanted]) list.delete(d);
    for (const seat of others) pieces.delete(`${d} ${seat}`);
  }

  /**
   * Call with every new state. Drawings the state no longer names are forgotten.
   * @param {boolean} [missed]    this page may not have seen how it came to that: it was offline, or somebody has played on for me elsewhere
   */
  function follow({ tag: match, drawing, wall }, missed = false) {
    const first = match !== tag, met = tag !== null;
    if (first) {
      tag = match;
      for (const list of [book, told, heard, pieces, wanted, answered]) list.clear();
      if (store && store.get('tag') !== String(tag)) { store.reset(); store.set('tag', String(tag)); }
    }
    const names = new Map([...wall, ...(drawing ? [drawing] : [])].map((x) => [x.d, x.by]));
    for (const e of [...book.values()]) if (names.get(e.d) !== e.by) drop(e.d);
    const before = current;
    if (before !== null && before !== (drawing?.d ?? null)) finish(before);
    const news = [...names].filter(([d]) => !book.has(d));
    for (const [d, by] of news) open(d, by, first || missed);
    current = drawing?.d ?? null;
    if (first || missed) {
      heard.clear();
      if (drawing?.by === me) { if (news.some(([d]) => d === current)) holdUntil = clock() + HOLD_MS; else again = true; }
      for (const e of book.values()) if (e.d !== current) e.old = true;
      if (met) hello(); // the first time whoever made this does it, as soon as everything else is there
    }
    if (!news.length) return;
    catchUp(); // perhaps they have told me about it before I knew of it
    recheck();
  }

  function finish(d) {
    const entry = book.get(d);
    flush();
    if (entry?.by === me && change.end(entry.drawing)) tell(entry, 'e');
    current = null;
    again = false;
    hello(false); // the versions at the end, to compare. Everybody does it: the artist may be gone
    recheck();
  }

  // ---------------------------------------------------------------- my own ink

  const mine = () => { const e = current === null ? null : book.get(current); return e?.by === me ? e : null; };

  /** False for a moment after a refresh, while somebody may still send a newer copy. */
  function ready() {
    if (!mine()) return false;
    if (!holdUntil) return true;
    if (clock() < holdUntil) return false;
    release(false);
    return true;
  }
  function release(sure) {
    if (!holdUntil) return;
    holdUntil = 0;
    const e = mine();
    if (!e) return;
    if (!sure) overrule(e, e.v); // somebody has not answered: from here on my copy is the right one
    if (change.end(e.drawing)) tell(e, 'e'); // the pen went with the old page
  }
  const overrule = (e, v) => { e.v = (Math.floor(v / EPOCH) + 1) * EPOCH; };
  /** Everybody who is here has said what they have, and nobody has more than I: the pen is free again. */
  function settle() {
    const e = mine();
    if (!e || !here().every((seat) => heard.has(seat)) || sources(e).length) return;
    again = false;
    release(others.every((seat) => heard.has(seat)));
  }

  function tell(entry, k, more) {
    entry.v++;
    post(k, { d: entry.d, v: entry.v, ...more });
    touched(entry);
  }
  function touched(entry) {
    entry.dirty = true;
    if (store) wake('save', save, SAVE_MS);
    if (entry.d !== current) wake('tell', () => hello(false), TELL_MS); // whoever still lacks it can have it from me now, too
    onChange(entry.d);
  }
  function flush() {
    if (timers.batch !== null) { cancel(timers.batch); timers.batch = null; }
    if (!buffer) return;
    const e = mine() ?? book.get(current), p = buffer;
    buffer = '';
    if (e) tell(e, 'p', { p });
  }

  /** Each returns false if a limit is reached or there is nothing to do. */
  const draw = {
    begin(c, s, f, p) { const e = ready() && mine(); flush(); if (!e || !change.begin(e.drawing, c, s, f, p)) return false; tell(e, 'b', { c, s, f, p }); return true; },
    more(p) { const e = mine(); if (!e || !change.more(e.drawing, p)) return false; buffer += p; wake('batch', flush, BATCH_MS); onChange(e.d); return true; },
    end() { const e = mine(); flush(); if (!e || !change.end(e.drawing)) return false; tell(e, 'e'); return true; },
    fill(c, p) { const e = ready() && mine(); if (!e || !change.fill(e.drawing, c, p)) return false; tell(e, 'f', { c, p }); return true; },
    undo() { const e = ready() && mine(); draw.end(); if (!e || !change.undo(e.drawing)) return false; tell(e, 'u'); return true; },
    clear() { const e = ready() && mine(); draw.end(); if (!e || !change.clear(e.drawing)) return false; tell(e, 'c'); return true; },
  };

  // ---------------------------------------------------------------- comparing and catching up

  function hello(ask = true, to = undefined) {
    if (tag === null) return;
    flush();
    post('have', { l: [...book.values()].map((e) => [e.d, e.v, e.by]), q: ask ? 1 : 0 }, to);
  }
  /** Somebody has come, or is back, perhaps with a new page. */
  function met(seat) {
    told.delete(seat);
    heard.delete(seat);
    hello(true, seat);
    recheck();
  }
  /** Somebody is gone. What I had asked them for I ask the next one. */
  function lost(seat) {
    heard.delete(seat);
    for (let i = outbox.length - 1; i >= 0; i--) if (outbox[i][1] === seat) outbox.splice(i, 1);
    for (const [d, w] of [...wanted]) if (w.from === seat) { w.at = -Infinity; want(book.get(d)); }
    settle();
  }

  /** Whoever is here has to have told me about every finished drawing. If that got lost I ask, less and less often. */
  function check() {
    const silent = here().filter((seat) => !heard.has(seat) || [...book.values()].some((e) => e.d !== current && !told.get(seat)?.get(e.d)?.last));
    for (const seat of silent) hello(true, seat);
    checks = silent.length ? Math.min(checks + 1, 4) : 0;
    if (silent.length) wake('check', check, CHECK_MS * 2 ** checks);
  }
  function recheck() {
    checks = 0;
    if (timers.check !== null) { cancel(timers.check); timers.check = null; }
    wake('check', check, CHECK_MS);
  }

  /** May this drawing be replaced by somebody else's copy? Always if it is not mine. Mine only if I lost it with a refresh. */
  const replaceable = (e) => e.by !== me || (e.old && (e.d !== current || holdUntil > 0));

  function note(seat, d, v, by) {
    const list = told.get(seat) ?? new Map();
    told.set(seat, list);
    if (list.has(d) || list.size < 100) list.set(d, { v, by, last: book.has(d) && d !== current }); // last: nothing is added to it any more
  }
  const newest = (seat, e) => { const x = told.get(seat)?.get(e.d); return x && (x.by === undefined || x.by === e.by) ? x.v : 0; };
  /** Whoever has sent me something can also be asked, even if nobody has said yet that they are here. */
  const within = (seat) => heard.has(seat) || here().includes(seat);
  /** Who has a newer copy than I. First whoever I have asked least, then the newest one, then the artist. */
  function sources(e) {
    const asked = wanted.get(e.d)?.asked ?? [], often = (seat) => asked.filter((x) => x === seat).length;
    return others.filter((seat) => within(seat) && newest(seat, e) > e.v).sort((a, b) => often(a) - often(b) || newest(b, e) - newest(a, e) || (b === e.by) - (a === e.by));
  }

  function want(e) {
    const from = sources(e), w = wanted.get(e.d) ?? { at: -Infinity, tries: 0, from: null, asked: [] };
    if (!from.length) { wanted.delete(e.d); return; } // whoever had it is gone. They tell me again when they are back
    wanted.set(e.d, w);
    if (clock() - w.at < AGAIN_MS) return;
    Object.assign(w, { at: clock(), tries: w.tries + 1, from: from[0] });
    w.asked.push(w.from);
    post('want', { d: e.d }, w.from);
    wake('ask', askAgain, 2 * AGAIN_MS);
  }
  /** Only after a silence, and a longer one every time: each request brings all the pieces once more. If several have it, everybody gets their turn first. */
  function askAgain() {
    for (const [d, w] of [...wanted]) { const e = book.get(d), all = sources(e).length || 1; if (clock() - w.at >= AGAIN_MS * 2 ** Math.min(4, Math.floor((w.tries - 1) / all))) want(e); }
    if (wanted.size) wake('ask', askAgain, 2 * AGAIN_MS);
  }

  function sendWhole(e, to) {
    const key = `${e.d} ${to}`;
    if (clock() - (answered.get(key) ?? -Infinity) < 400 || outbox.some(([x, seat]) => x.d === e.d && seat === to)) return; // they will ask again, or it is on its way
    answered.set(key, clock());
    if (e.d === current) flush();
    const text = write(e.drawing), n = Math.max(1, Math.ceil(text.length / PIECE));
    const all = Array.from({ length: n }, (_, i) => [{ d: e.d, v: e.v, i, n, s: text.slice(i * PIECE, (i + 1) * PIECE) }, to]);
    if (e.d === current) { for (const piece of all) post('snap', ...piece); return; } // in one go: new lines follow right behind
    outbox.push(...all);
    pump();
  }
  function pump() {
    const piece = outbox.shift();
    if (!piece) return;
    post('snap', ...piece);
    if (outbox.length) wake('out', pump, PACE_MS);
  }

  /** @param {number} [from]    the seat it comes from */
  function receive(m, from = others[0]) {
    if (dead || !m || typeof m !== 'object' || tag === null || m.g !== tag || !others.includes(from)) return;
    if (m.k === 'have') return compare(m, from);
    const e = book.get(m.d);
    if (!e) { if (Object.hasOwn(remote, m.k) && Number.isSafeInteger(m.d) && isVersion(m.v)) note(from, m.d, m.v, from); return; } // the pen was quicker than the news that this drawing has begun
    if (m.k === 'want') { if (e.v > 0) sendWhole(e, from); return; }
    if (m.k === 'snap') return collect(e, m, from);
    if (e.by !== from || !Object.hasOwn(remote, m.k) || !isVersion(m.v) || m.v <= e.v) return;
    if (m.v !== e.v + 1) { note(from, e.d, m.v, from); return want(e); }
    if (!remote[m.k](e.drawing, m)) return;
    e.v = m.v;
    touched(e);
  }
  const remote = {
    b: (d, m) => change.begin(d, m.c, m.s, m.f, m.p),
    p: (d, m) => change.more(d, m.p),
    e: (d) => change.end(d),
    f: (d, m) => change.fill(d, m.c, m.p),
    u: (d) => change.undo(d),
    c: (d) => change.clear(d),
  };

  function compare(m, from) {
    if (!Array.isArray(m.l)) return;
    told.set(from, new Map());
    for (const pair of m.l.slice(0, 40)) if (Array.isArray(pair) && isVersion(pair[1])) note(from, pair[0], pair[1], pair[2]);
    heard.add(from);
    catchUp();
    settle();
    if (m.q === 1) hello(false, from);
  }
  /** Asks for every drawing that somebody has a newer copy of, first for the one on the easel. */
  function catchUp() {
    const all = [...book.values()].sort((a, b) => (b.d === current) - (a.d === current) || b.d - a.d);
    for (const e of all) {
      const from = sources(e);
      if (!from.length) continue;
      if (!replaceable(e) && again && e.d === current) { e.old = true; holdUntil = clock() + HOLD_MS; } // I have gone on with it on another page meanwhile
      if (replaceable(e)) { want(e); continue; }
      const top = Math.max(...from.map((seat) => newest(seat, e))); // nobody can have more than I of what I draw here. That is a sheet from before this page, or a joke
      if (e.d === current && top < e.v + 100 * EPOCH && ++e.jumps < 10) { overrule(e, top); wake('tell', () => hello(false), PACE_MS); }
    }
  }

  function collect(e, m, from) {
    if (!wanted.get(e.d)?.asked.includes(from) || !replaceable(e) || !isVersion(m.v) || m.v <= e.v || !Number.isInteger(m.n) || m.n < 1 || m.n > MAX_PIECES
      || !Number.isInteger(m.i) || m.i < 0 || m.i >= m.n || typeof m.s !== 'string' || m.s.length > PIECE) return;
    for (const w of wanted.values()) if (w.from === from) w.at = clock(); // the line is slow, but they are on their way
    const key = `${e.d} ${from}`;
    let p = pieces.get(key);
    if (!p || p.v !== m.v || p.n !== m.n) { p = { v: m.v, n: m.n, parts: Array(m.n).fill(null) }; pieces.set(key, p); }
    p.parts[m.i] = m.s;
    if (p.parts.includes(null)) return;
    pieces.delete(key);
    const drawing = parse(p.parts.join(''));
    if (!drawing) return; // asked again after a while, or somebody else
    Object.assign(e.drawing, drawing); // the same object: whoever is painting it carries on
    e.v = p.v;
    wanted.get(e.d).at = -Infinity;
    want(e); // forgets the wish, unless somebody has an even newer copy
    settle();
    touched(e);
  }

  // ---------------------------------------------------------------- this browser's own copy

  function save() {
    if (!store || store.get('tag') !== String(tag)) return; // or another match has been begun in this browser since then
    flush(); // so that the version covers every point that is saved
    for (const e of book.values()) if (e.dirty) { e.dirty = false; store.set(`${e.d}`, `${e.v}|${e.by}|${write(e.drawing)}`); }
  }

  return {
    follow, receive, draw, hello, met, lost, ready, save,
    get: (d) => book.get(d)?.drawing ?? null,
    version: (d) => book.get(d)?.v ?? 0,
    destroy() { save(); flush(); dead = true; for (const id of Object.values(timers)) if (id !== null) cancel(id); outbox.length = 0; },
  };
}
