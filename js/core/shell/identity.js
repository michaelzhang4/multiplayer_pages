// Who is this tab in this room? The creator's tab is the host; every other tab is a guest.
// A held Web Lock means "a host tab is alive", so a second tab in the same browser joins as guest, while
// reopening the link after the host tab is gone resumes as host.
import { randomId } from '../rng.js';
import { env } from './env.js';
import { local, tab } from './storage.js';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // two friends can keep using one link; every visit renews it
const hostKey = (room) => `mp:host:${room}`;
const guestKey = (room) => `mp:guest:${room}`;

const read = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch { return null; } };
const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };
const drop = (store, key) => { try { store.removeItem(key); } catch { /* storage blocked */ } };

/** Resolves to a release function if the lock was free within waitMs, otherwise to null. */
function takeLock(name, waitMs = 0) {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    const hold = (lock) => {
      if (!lock) { resolve(null); return undefined; }
      return new Promise((release) => resolve(release)); // held until released or the page goes away
    };
    const options = waitMs ? { signal: AbortSignal.timeout(waitMs) } : { ifAvailable: true };
    navigator.locks.request(name, options, hold).catch(() => resolve(null));
  });
}

/** Remember that this browser created the room. */
export const claimRoom = (room) => write(local, hostKey(room), { cid: randomId(12), at: Date.now() });

/** @returns {Promise<{role: 'host'|'guest', clientId: string, release: () => void}>} */
export async function identify(room) {
  if (env.role) return { role: env.role, clientId: env.cid ?? `${env.role}-${randomId(8)}`, release() {} };

  const mine = read(local, hostKey(room));
  if (mine?.cid) {
    // After a refresh the previous page may take a moment to let go of the lock.
    const wasHostTab = read(tab, 'mp:tab-host') === room;
    const release = await takeLock(`mp:host:${room}`, wasHostTab ? 1500 : 0);
    if (release) {
      write(tab, 'mp:tab-host', room);
      write(local, hostKey(room), { cid: mine.cid, at: Date.now() });
      return { role: 'host', clientId: env.cid ?? mine.cid, release };
    }
  }

  // Guests keep their id per browser, so the same person gets the same seat back. A second guest tab gets its own.
  const saved = read(local, guestKey(room))?.cid ?? randomId(12);
  const release = await takeLock(`mp:guest:${room}`, read(tab, 'mp:tab-guest') === room ? 1500 : 0);
  if (release) { write(local, guestKey(room), { cid: saved, at: Date.now() }); write(tab, 'mp:tab-guest', room); }
  return { role: 'guest', clientId: env.cid ?? (release ? saved : randomId(12)), release: release ?? (() => {}) };
}

/** Leaving on purpose. The creator stays the creator: reopening the old link gives them a fresh room, not a wait for a host who is them. */
export function forgetRoom(room) {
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
