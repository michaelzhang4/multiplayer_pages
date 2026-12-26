// Who is at this browser, as far as a room knows: a random id per room, the same for every tab and every visit, so the same person gets the same seat back.
// Whoever made the link sits on the first seat, if it is free. That is all there is to it: who made a room does not matter for anything else.
// If the room finds out that this is somebody it knows from another browser, their id is used here, too (`lent`). Then both browsers are the same person.
import { randomId } from '../rng.js';
import { env } from './env.js';
import { local, tab } from './storage.js';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // friends can keep using one link; every visit renews it
const key = (room) => `mp:me:${room}`;

const read = (store, name) => { try { return JSON.parse(store.getItem(name)); } catch { return null; } };
const write = (store, name, value) => { try { store.setItem(name, JSON.stringify(value)); return true; } catch { return false; } }; // storage may be blocked
/** Then the id lasts at least as long as this tab: it survives a refresh. */
const keepInPage = (name, pid) => { try { history.replaceState({ ...history.state, [name]: pid }, ''); } catch { /* it is only for this page */ } };
const drop = (store, name) => { try { store.removeItem(name); } catch { /* storage blocked */ } };

/** Remember that this browser made the room. `alone`: to play alone, until somebody comes in. */
export function claimRoom(room, { alone = false } = {}) { madeNow = room; write(local, key(room), { pid: randomId(12), made: true, ...(alone && { alone }), at: Date.now() }); }
let madeNow = null; // the room that this page has only just made: nobody else can know it yet

/** @returns {{ pid: string, wanted: number, alone: boolean, fresh: boolean }} who I am in this room, the seat I would like, was it made to play alone, and was that only just now */
export function identify(room) {
  const mine = read(local, key(room)) ?? {}, other = read(tab, key(room)); // this tab plays as somebody else
  const pid = other?.pid ?? mine.pid ?? history.state?.[key(room)] ?? randomId(12);
  if (!other && !write(local, key(room), { ...mine, pid, at: Date.now() })) keepInPage(key(room), pid);
  const fresh = madeNow === room;
  madeNow = null;
  return { alone: mine.alone === true && !other && !env.cid, fresh, pid: env.cid ?? pid, wanted: env.seat ?? (env.role ? Number(env.role === 'guest') : Number(!(mine.made && !other))) };
}

/** The room knows this person by another id. */
export function keepIdentity(room, pid) {
  const kept = read(tab, key(room)) ? write(tab, key(room), { pid }) : write(local, key(room), { ...read(local, key(room)), pid, lent: true, at: Date.now() });
  if (!kept) keepInPage(key(room), pid);
}

/** Not the one whose seat is open somewhere else. Two people sit at one browser: from now on this tab is another person than the others. Or the id was lent, and wrongly so. */
export function beSomebodyElse(room) {
  const pid = randomId(12), lent = !read(tab, key(room)) && read(local, key(room))?.lent;
  if (!(lent ? write(local, key(room), { pid, at: Date.now() }) : write(tab, key(room), { pid }))) keepInPage(key(room), pid);
}

/** Leaving on purpose. The id stays: with the same link the same person gets the same seat. */
export const forgetRoom = (room) => drop(tab, key(room));

export function purgeIdentities(now = Date.now()) {
  try {
    for (const name of Object.keys(local)) if (/^mp:(me|host|guest):/.test(name) && !(now - (read(local, name)?.at ?? 0) < KEEP_MS)) local.removeItem(name);
  } catch { /* storage blocked */ }
}
