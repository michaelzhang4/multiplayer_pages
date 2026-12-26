// Who is this tab in this room? Whoever made the room, or led it last, is the host. Everybody else is a guest, and whoever was the guest in the newest
// game that this browser knows stays one. Each place belongs to one tab of a browser, held by a Web Lock, and the newest tab gets it: the old one may be
// asleep for good. Only the host's own second tab, before any friend has been here, joins as the guest: that is somebody trying the site alone.
import { KEEP_MS, claimOf } from '../copies.js';
import { randomId } from '../rng.js';
import { env } from './env.js';
import { local, tab } from './storage.js';

const RELOAD_MS = 1500; // so long the page before a refresh may take to let go of its place
const ANSWER_MS = 1000; // a tab that does not answer within this time is asleep
const hostKey = (room) => `mp:host:${room}`;
const guestKey = (room) => `mp:guest:${room}`;

const read = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch { return null; } };
const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };
const drop = (store, key) => { try { store.removeItem(key); } catch { /* storage blocked */ } };

/** The tab that holds a place says that it is awake. A frozen one keeps its lock, but it cannot answer. Returns how to stop. */
function answer(name) {
  if (!globalThis.BroadcastChannel) return () => {};
  const line = new BroadcastChannel(name), stop = () => { removeEventListener('pagehide', stop); line.close(); };
  line.onmessage = (e) => { if (e.data === 'who') line.postMessage('me'); };
  addEventListener('pagehide', stop);
  return stop;
}
/** AbortSignal.timeout() does the same, but an older iPhone does not have it. */
const within = (ms) => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; };
const awake = (name) => new Promise((ok) => {
  if (!globalThis.BroadcastChannel) { ok(false); return; }
  const line = new BroadcastChannel(name), done = (yes) => { clearTimeout(timer); line.close(); ok(yes); };
  const timer = setTimeout(done, ANSWER_MS, false);
  line.onmessage = (e) => { if (e.data === 'me') done(true); };
  line.postMessage('who');
});

/** Resolves to { release(), lost(fn) }, or to null if another tab has the place. `lost` calls back when a newer tab has taken it. */
function takePlace(name, options = { ifAvailable: true }) {
  let gone = null, over = false, stolen = false;
  const place = (free) => {
    const quiet = answer(name);
    return { release() { over = true; quiet(); free(); }, lost(fn) { gone = fn; if (stolen) fn(); }, steal() { stolen = true; quiet(); if (!over) gone?.(); } };
  };
  if (!navigator.locks) return Promise.resolve(place(() => {})); // an old iPhone: the network settles it, the newest tab wins there too
  return new Promise((resolve) => {
    let mine = null;
    const hold = (lock) => {
      if (!lock) { resolve(null); return undefined; }
      return new Promise((free) => { resolve(mine = place(free)); }); // held until released or the page goes away
    };
    navigator.locks.request(name, options, hold).catch(() => {
      if (mine) mine.steal(); else resolve(null);
    });
  });
}

/** Remember that this browser created the room, or leads it now. */
export function claimRoom(room) {
  const mine = read(local, hostKey(room));
  write(local, hostKey(room), { ...mine, cid: mine?.cid ?? randomId(12), at: Date.now() });
}

/** Somebody from another browser has been here: from now on a second tab of the host is no guest any more. */
export function rememberFriend(room) {
  const mine = read(local, hostKey(room));
  if (mine && !mine.met) write(local, hostKey(room), { ...mine, met: 1 });
}

/**
 * @param {string} room
 * @param {'host'|'guest'|null} [as]   the pages, or the player, have settled who leads: do not ask again
 * @returns {Promise<{role: 'host'|'guest', clientId: string, home: string|null, floor: number, release: () => void, lost: (fn: () => void) => void}>}
 *   home: the host id that this browser has for the room. floor: see forgetRoom(). lost: see takePlace()
 */
export async function identify(room, as = null) {
  if (env.role) return { role: env.role, clientId: env.cid ?? `${env.role}-${randomId(8)}`, home: null, floor: 0, release() {}, lost() {} };

  if (as === 'host') claimRoom(room);
  const mine = read(local, hostKey(room));
  if (mine?.cid && as !== 'guest' && (as === 'host' || claimOf(local, room) >= 0)) {
    const name = `mp:host:${room}`, steal = { steal: true };
    // After a refresh the previous page may take a moment to let go.
    let place = await takePlace(name, as === 'host' ? steal : read(tab, 'mp:tab-host') === room ? { signal: within(RELOAD_MS) } : undefined);
    const second = !mine.met || read(tab, 'mp:tab-guest') === room; // somebody trying the site alone, with two tabs
    if (!place && !(second && await awake(name))) place = await takePlace(name, steal);
    if (place) {
      drop(tab, 'mp:tab-guest');
      write(tab, 'mp:tab-host', room);
      write(local, hostKey(room), { ...mine, at: Date.now() });
      return { role: 'host', clientId: env.cid ?? mine.cid, home: mine.cid, floor: mine.floor ?? 0, release: place.release, lost: place.lost };
    }
  }

  // Guests keep their id per browser, so the same person gets the same seat back, in whichever tab.
  const cid = read(local, guestKey(room))?.cid ?? randomId(12), place = await takePlace(`mp:guest:${room}`, { steal: true });
  drop(tab, 'mp:tab-host');
  write(tab, 'mp:tab-guest', room);
  write(local, guestKey(room), { cid, at: Date.now() });
  return { role: 'guest', clientId: env.cid ?? cid, home: mine?.cid ?? null, floor: 0, release: place?.release ?? (() => {}), lost: place?.lost ?? (() => {}) };
}

/**
 * Leaving on purpose. The creator stays the creator: reopening the old link gives them a fresh room, not a wait for a host who is them.
 * `floor`: how new the game was that ends here. The copy of a friend who is not there at the moment must not bring it back.
 */
export function forgetRoom(room, floor = 0) {
  const mine = read(local, hostKey(room));
  if (mine && floor) write(local, hostKey(room), { ...mine, floor });
  drop(local, guestKey(room));
  drop(tab, 'mp:tab-host');
  drop(tab, 'mp:tab-guest');
}

export function purgeIdentities(now = Date.now()) {
  try {
    for (const key of Object.keys(local)) {
      if (/^mp:(host|guest):/.test(key) && !(now - (read(local, key)?.at ?? 0) < KEEP_MS)) local.removeItem(key);
    }
  } catch { /* storage blocked */ }
}
