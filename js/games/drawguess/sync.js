// Ink between the two pages. It is not part of the game state: every change of a drawing goes out as one small message with
// a rising version number, and both sides keep every drawing of the match. Whoever notices that a version is missing
// (after a refresh, or a gap in the connection) asks for the whole drawing, which then arrives in pieces.
//
// Messages, all with g (the match) and, except `have`, d (the drawing):
//   b p e   stroke: begin { c, s, f, p }, more points { p }, end        f  fill { c, p }      u  undo      c  clean sheet
//   have    { l: [[d, v], …], q }   the versions I hold. q: 1 asks for yours
//   want    {}                      send me that drawing
//   snap    { v, i, n, s }          piece i of n of version v
//
// Everything that arrives is untrusted. Ink only counts from the artist of that drawing, and a whole drawing only when it was asked for.
import { MAX, blank, change, parse, write } from './ink.js';

const BATCH_MS = 40;          // live points go out this often
export const PIECE = 12_000;  // characters. Public relays refuse large packets
const MAX_PIECES = Math.ceil((MAX.points * 4 + MAX.ops * 6) / PIECE);
const PACE_MS = 30;           // between pieces of finished drawings
const AGAIN_MS = 1200;        // before asking for the same drawing again
const HOLD_MS = 1500;         // an artist who refreshed waits this long for a newer copy from the partner
const SAVE_MS = 700;
const EPOCH = 1e6;            // a version jump that no normal drawing can reach

const isVersion = (v) => Number.isSafeInteger(v) && v >= 0;

/**
 * @param {object} o
 * @param {0|1} o.me
 * @param {(message: object) => void} o.send     reliable and in order while both pages stay open
 * @param {(d: number) => void} [o.onChange]     drawing d looks different now
 * @param {{ get(key: string): string | null, set(key: string, value: string): void, reset(): void }} [o.store]
 */
export function createInk({ me, send, onChange = () => {}, store = null, clock = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  const book = new Map();     // d -> { d, by, v, drawing, old, dirty }. old: it was there before this page opened
  const pieces = new Map();   // d -> { v, n, parts, size }
  const wanted = new Map();   // d -> { at, tries }
  const answered = new Map(); // d -> when it was last sent whole
  const outbox = [];
  const timers = { batch: null, out: null, save: null, ask: null };
  let tag = null, current = null, buffer = '', holdUntil = 0, dead = false;

  const post = (k, more) => send({ k, g: tag, ...more });
  const wake = (name, fn, ms) => { timers[name] ??= later(() => { timers[name] = null; if (!dead) fn(); }, ms); };

  // ---------------------------------------------------------------- which drawings there are

  function open(d, by, old) {
    const entry = { d, by, v: 0, drawing: blank(), old, dirty: false };
    const saved = old && store?.get(`${d}`);
    if (typeof saved === 'string') {
      const cut = saved.indexOf('|'), v = Number(saved.slice(0, cut)), drawing = parse(saved.slice(cut + 1));
      if (drawing && isVersion(v)) { entry.v = v; entry.drawing = drawing; }
    }
    book.set(d, entry);
    return entry;
  }

  /** Call with every new state. Drawings the state no longer names are forgotten. */
  function follow({ tag: match, drawing, wall }) {
    const first = match !== tag;
    if (first) {
      tag = match;
      book.clear(); pieces.clear(); wanted.clear();
      if (store && store.get('tag') !== String(tag)) { store.reset(); store.set('tag', String(tag)); }
    }
    const names = new Map([...wall, ...(drawing ? [drawing] : [])].map((x) => [x.d, x.by]));
    for (const d of [...book.keys()]) if (!names.has(d)) { book.delete(d); pieces.delete(d); wanted.delete(d); }
    const before = current;
    if (before !== null && before !== (drawing?.d ?? null)) finish(before);
    for (const [d, by] of names) if (!book.has(d)) open(d, by, first);
    current = drawing?.d ?? null;
    if (first && drawing?.by === me) holdUntil = clock() + HOLD_MS;
  }

  function finish(d) {
    const entry = book.get(d);
    flush();
    if (entry?.by === me) { if (change.end(entry.drawing)) tell(entry, 'e'); hello(false); } // the versions at the end, to compare
  }

  // ---------------------------------------------------------------- my own ink

  const mine = () => { const e = current === null ? null : book.get(current); return e?.by === me ? e : null; };

  /** False for a moment after a refresh, while the partner may still send a newer copy. */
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
    if (!sure) e.v = (Math.floor(e.v / EPOCH) + 1) * EPOCH; // nobody answered: from here on my copy is the right one
    if (change.end(e.drawing)) tell(e, 'e'); // the pen went with the old page
  }

  function tell(entry, k, more) {
    entry.v++;
    post(k, { d: entry.d, v: entry.v, ...more });
    touched(entry);
  }
  function touched(entry) {
    entry.dirty = true;
    if (store) wake('save', save, SAVE_MS);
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

  function hello(ask = true) {
    if (tag === null) return;
    flush();
    post('have', { l: [...book.values()].map((e) => [e.d, e.v]), q: ask ? 1 : 0 });
  }

  /** May this drawing be replaced by the partner's copy? Always if it is theirs. Mine only if I lost it with a refresh. */
  const replaceable = (e) => e.by !== me || (e.old && (e.d !== current || holdUntil > 0));

  function want(d) {
    const w = wanted.get(d) ?? { at: -Infinity, tries: 0 };
    wanted.set(d, w);
    if (clock() - w.at < AGAIN_MS) return;
    w.at = clock();
    w.tries++;
    post('want', { d });
    wake('ask', askAgain, 2 * AGAIN_MS);
  }
  /** Only after a silence, and a longer one every time: each request brings all the pieces once more. */
  function askAgain() {
    for (const [d, w] of wanted) if (clock() - w.at >= AGAIN_MS * 2 ** (w.tries - 1)) { if (w.tries > 6) wanted.delete(d); else want(d); }
    if (wanted.size) wake('ask', askAgain, 2 * AGAIN_MS);
  }

  function sendWhole(e) {
    if (clock() - (answered.get(e.d) ?? -Infinity) < 400) return; // they will ask again
    answered.set(e.d, clock());
    if (e.d === current) flush();
    const text = write(e.drawing), n = Math.max(1, Math.ceil(text.length / PIECE));
    const all = Array.from({ length: n }, (_, i) => ({ d: e.d, v: e.v, i, n, s: text.slice(i * PIECE, (i + 1) * PIECE) }));
    if (e.d === current) { for (const piece of all) post('snap', piece); return; } // in one go: new lines follow right behind
    outbox.push(...all);
    pump();
  }
  function pump() {
    const piece = outbox.shift();
    if (!piece) return;
    post('snap', piece);
    if (outbox.length) wake('out', pump, PACE_MS);
  }

  function receive(m) {
    if (dead || !m || typeof m !== 'object' || tag === null || m.g !== tag) return;
    if (m.k === 'have') return compare(m);
    const e = book.get(m.d);
    if (!e) return;
    if (m.k === 'want') { if (e.v > 0) sendWhole(e); return; }
    if (m.k === 'snap') return collect(e, m);
    if (e.by === me || !Object.hasOwn(remote, m.k) || !isVersion(m.v) || m.v <= e.v) return;
    if (m.v !== e.v + 1) return want(e.d);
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

  function compare(m) {
    if (!Array.isArray(m.l)) return;
    const theirs = new Map();
    for (const pair of m.l.slice(0, 40)) if (Array.isArray(pair) && isVersion(pair[1])) theirs.set(pair[0], pair[1]);
    let behind = false; // with the drawing I am working on
    const all = [...book.values()].sort((a, b) => (b.d === current) - (a.d === current) || b.d - a.d);
    for (const e of all) if ((theirs.get(e.d) ?? 0) > e.v && replaceable(e)) { want(e.d); if (e.d === current) behind = true; }
    if (!behind) release(true);
    if (m.q === 1) hello(false);
  }

  function collect(e, m) {
    if (!wanted.has(e.d) || !replaceable(e) || !isVersion(m.v) || m.v <= e.v || !Number.isInteger(m.n) || m.n < 1 || m.n > MAX_PIECES
      || !Number.isInteger(m.i) || m.i < 0 || m.i >= m.n || typeof m.s !== 'string' || m.s.length > PIECE) return;
    for (const w of wanted.values()) w.at = clock(); // the line is slow, but they are on their way
    let p = pieces.get(e.d);
    if (!p || p.v !== m.v || p.n !== m.n) { p = { v: m.v, n: m.n, parts: Array(m.n).fill(null) }; pieces.set(e.d, p); }
    p.parts[m.i] = m.s;
    if (p.parts.includes(null)) return;
    pieces.delete(e.d);
    wanted.delete(e.d);
    const drawing = parse(p.parts.join(''));
    if (!drawing) return;
    Object.assign(e.drawing, drawing); // the same object: whoever is painting it carries on
    e.v = p.v;
    if (e.d === current) release(true);
    touched(e);
  }

  // ---------------------------------------------------------------- this browser's own copy

  function save() {
    if (!store || store.get('tag') !== String(tag)) return; // or another match has been begun in this browser since then
    flush(); // so that the version covers every point that is saved
    for (const e of book.values()) if (e.dirty) { e.dirty = false; store.set(`${e.d}`, `${e.v}|${write(e.drawing)}`); }
  }

  return {
    follow, receive, draw, hello, ready, save,
    get: (d) => book.get(d)?.drawing ?? null,
    version: (d) => book.get(d)?.v ?? 0,
    destroy() { save(); flush(); dead = true; for (const id of Object.values(timers)) if (id !== null) cancel(id); outbox.length = 0; },
  };
}
