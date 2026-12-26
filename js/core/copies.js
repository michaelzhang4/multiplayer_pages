// Not used any more since a room is for four. For ten minutes after that release a browser may still have older files that ask for this one, and without it such a page stays empty. It can go with the next release, together with net/index.js.
// What this browser keeps of a room, so that both players can come back to it from anywhere. The page that leads stores the whole game
// (`mp:room:`). The other one stores a copy of it (`mp:copy:`) that it cannot read: it holds the partner's hidden cards too.
// Both carry a stamp, a number that only grows: the larger one is the newer game. No DOM in here.
import { PROTOCOL } from '../config.js';
import { fromBase64, toBase64 } from './picture.js';
import { createRng } from './rng.js';

export const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // two friends can keep using one link; every visit renews it
export const COPY_LIMIT = 60_000;                // characters of a scrambled copy. Public relays refuse large packets
export const roomKey = (room) => `mp:room:${room}`;
export const copyKey = (room) => `mp:copy:${room}`;
const STORED = /^mp:(room|copy):/;
const FAR_MS = 400 * 24 * 60 * 60 * 1000;

/** A stamp starts as a time and grows with every change, so nothing real is far ahead of the clock. */
export const isStamp = (v, now = Date.now()) => Number.isInteger(v) && v > 0 && v < now + FAR_MS;

export function readStored(storage, key) {
  try { const v = JSON.parse(storage.getItem(key)); return v !== null && typeof v === 'object' ? v : null; } catch { return null; }
}

/** The stamp of what is stored there, 0 if there is nothing. */
export function stampOf(storage, key) {
  const stamp = readStored(storage, key)?.stamp;
  return isStamp(stamp) ? stamp : 0;
}

/**
 * Who leads when nobody does? Above zero: this browser led the newest game it knows. Below zero: it was the guest there. The highest claim leads, so
 * whoever was the guest in the newest game of all stays the guest. Zero: it knows nothing. What another version of the site has stored does not count.
 */
export function claimOf(storage, room, protocol = PROTOCOL) {
  const [led, kept] = [roomKey(room), copyKey(room)].map((key) => (readStored(storage, key)?.protocol === protocol ? stampOf(storage, key) : 0));
  return led >= kept ? led : -kept;
}

/** Everything that is stored of any room: { key, room, at }. */
function stored(storage) {
  const out = [];
  for (const key of Object.keys(storage)) if (STORED.test(key)) out.push({ key, room: key.replace(STORED, ''), at: Number(readStored(storage, key)?.at) || 0 });
  return out;
}

/** Write it. If the browser has no space left, the oldest rooms go first, never this one. */
export function store(storage, key, text) {
  for (;;) {
    try { storage.setItem(key, text); return true; } catch { /* full, or not allowed to remember anything */ }
    let oldest = null;
    try { oldest = stored(storage).filter((s) => s.room !== key.replace(STORED, '')).sort((a, b) => a.at - b.at)[0]; } catch { /* blocked */ }
    if (!oldest) return false; // the game still works, it just will not survive a refresh
    drop(storage, oldest.key);
  }
}

export function drop(storage, key) { try { storage?.removeItem(key); } catch { /* blocked */ } }

/** Remove what is older than the link itself may get. */
export function purgeSnapshots(storage, now = Date.now()) {
  try { for (const { key, at } of stored(storage)) if (!(now - at < KEEP_MS)) storage.removeItem(key); } catch { /* storage blocked */ }
}

// ---------------------------------------------------------------- not to be read by accident. This is no secret: whoever wants to cheat can

const mix = (bytes, room) => { const rng = createRng(`copy:${room}`); return bytes.map((b) => b ^ rng.int(256)); };
export const scramble = (text, room) => toBase64(mix(new TextEncoder().encode(text), room));
export const unscramble = (s, room) => new TextDecoder().decode(mix(fromBase64(s), room));
