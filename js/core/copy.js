// The copy every page keeps of its room: the people, the chosen game with its options, and the running match with all there is to know about it.
// Whoever is left can go on from it. The same thing goes into the storage of the browser and to a page that takes over.
//
//   at      when something happened in the room last
//   shared  the newest `at` that two of those who play have had, each on their own page. What somebody did after that is known to nobody else yet
//   ended   matches that somebody here has ended on purpose
//   lobby   has a time of its own: picking a game while nobody else is there must not beat a match somebody else remembers. `start`: so long ago somebody pressed Start, with
//           so many `bots` on the button
import { isBot } from './bots.js';
import { MOST, cleanPeople } from './people.js';
import { fromBase64, toBase64 } from './picture.js';
import { createRng } from './rng.js';
import { isInt, isObj, isStr, shallowOptions } from './values.js';

const PREFIX = 'mp:room:', OLD = 'mp:copy:'; // OLD: before a room was for four, whoever did not run it had a copy of their own kind
const HOUR = 60 * 60 * 1000;
/** Friends can go on using one link: every visit renews it. */
export const KEEP = { ms: 30 * 24 * HOUR, rooms: 12 };

/** A clock may be wrong by hours or days. If it is wrong by years a page like this one does not even load (https), so then somebody has made that number up. */
export const isNear = (v, now) => typeof v === 'number' && Math.abs(v - now) < 365 * 24 * HOUR;
/** Times come from other clocks. One that is far ahead would win for ever. */
export const time = (v, now) => (isInt(v) ? Math.min(v, Math.round(now + 24 * HOUR)) : 0);

/**
 * Is `b` the copy to go on with, and not `a`? What two people have seen together must not disappear because somebody went on alone, asleep or cut off, however much they did
 * there. So it is the one that two have shared last, and after that the later one. If one of them knows all that the other one does and more, it is that one by itself. With the
 * same `at` they are the same. But first of all a room where nobody has ever played gives way to what somebody else remembers of it, however long ago that was: whoever opens the
 * link in a new browser is not the one to start from the beginning. Both: { at, shared, kind }
 */
export const beats = (a, b) => b.at > 0 && b.at !== a.at && (begun(b) - begun(a) || b.shared - a.shared || b.at - a.at) > 0;
const begun = (c) => Number(c.at > 0 && c.kind >= 0);
/**
 * What two have shared, in copy `c` beside another one. Somebody plays alone, and in the other copy nothing of several is running, and nobody has done anything since: then it does not
 * end that match that two others have shared something later, an old evening or only the lobby. This is no part of beats(), or three copies could beat each other in a circle.
 */
export const sharedBeside = (c, other) => (c.kind === 2 && other.kind !== 1 && other.at < c.at ? Math.max(c.shared, other.shared) : c.shared);
/** 2: somebody plays alone, or with bots, 1: a match of several is running, 0: they have played, -1: nothing has begun yet. `count`: how many matches there were. */
export const kindOf = (match, count) => (match && !match.over ? 1 + Number(isSolo(match)) : count ? 0 : -1);
const isSolo = ({ seats = [] }) => seats.filter((place) => !isBot(place)).length === 1;

/** Who sits on which seat: one to four, all different, places of people and bots. At least one of them is a person. */
export function cleanSeats(v) {
  const isPerson = (p) => isInt(p) && p < MOST, ok = Array.isArray(v) && v.length <= MOST && v.some(isPerson) && v.every((p) => isPerson(p) || isBot(p)) && new Set(v).size === v.length;
  return ok ? [...v] : null;
}
export const cleanEnded = (v) => (Array.isArray(v) ? v : []).filter((id) => isStr(id, 32) && id).slice(-5);
/** Page id -> number of its last action that is in the state already. */
export const cleanDone = (v) => new Map((Array.isArray(v) ? v : []).filter((e) => Array.isArray(e) && isStr(e[0], 32) && isInt(e[1])).slice(-30));
/** By seat: the page that made the last move there. */
export const cleanBy = (v, seats) => seats.map((_, i) => (Array.isArray(v) && isStr(v[i], 32) ? v[i] : null));

function cleanMatch(m, gameIds) {
  if (!isObj(m) || !isStr(m.id, 32) || !m.id || !gameIds.includes(m.game) || !isObj(m.state) || !isInt(m.ver)) return null;
  const seats = cleanSeats(m.seats);
  if (!seats) return null;
  return {
    id: m.id, game: m.game, options: shallowOptions(m.options), round: isInt(m.round) ? m.round : 1, startingSeat: isInt(m.startingSeat) && m.startingSeat < seats.length ? m.startingSeat : 0,
    seats, state: m.state, ver: m.ver, done: cleanDone(m.done), by: cleanBy(m.by, seats), gone: seats.map((_, i) => Array.isArray(m.gone) && m.gone[i] === true), over: m.over === true,
  };
}

/** What somebody else sent, or what was stored: only as much of it as makes sense. Null if that is nothing. */
export function cleanCopy(raw, { protocol, gameIds, known, now }) {
  if (!isObj(raw) || !isInt(raw.at)) return null;
  // The state of another version may not fit today's rules. And if the match in it is damaged, it must not win against a good one.
  const people = cleanPeople(raw.people, known), all = (m) => m && (m.over || m.seats.every((place) => isBot(place) || people[place])); // whoever has left keeps the place as long as the match runs
  const found = raw.protocol === protocol ? cleanMatch(raw.match, gameIds) : null, match = all(found) ? found : null, sound = raw.protocol === protocol && (match || !raw.match);
  const lobby = isObj(raw.lobby) ? raw.lobby : {};
  return {
    at: sound ? time(raw.at, now) : 0, kept: isInt(raw.kept) ? raw.kept : 0,
    shared: sound ? Math.min(time(raw.shared, now), time(raw.at, now)) : 0,
    offset: isNear(raw.offset, 0) ? raw.offset : 0,
    clock: isNear(raw.clock, now) ? raw.clock : null,
    people,
    next: isInt(raw.next) ? raw.next : 0, count: isInt(raw.count) ? raw.count : 0, ended: cleanEnded(raw.ended),
    lobby: {
      at: gameIds.includes(lobby.game) ? time(lobby.at, now) : 0, game: gameIds.includes(lobby.game) ? lobby.game : gameIds[0] ?? null,
      options: Object.fromEntries(gameIds.filter((g) => isObj(lobby.options) && isObj(lobby.options[g])).map((g) => [g, shallowOptions(lobby.options[g])])), start: isInt(lobby.start) ? lobby.start : 0, bots: isInt(lobby.bots) ? lobby.bots : 0,
    },
    match,
  };
}

// Everybody keeps everything, also the cards the others hold. So nobody should read them by accident. It is no secret: whoever wants to cheat can.
const mix = (bytes, room) => { const rng = createRng(`copy:${room}`); return bytes.map((b) => b ^ rng.int(256)); };
const scramble = (state, room) => toBase64(mix(new TextEncoder().encode(JSON.stringify(state)), room));
const unscramble = (text, room) => JSON.parse(new TextDecoder().decode(mix(fromBase64(text), room)));

/** Whatever is stored of any room, the oldest one first: { key, kept } */
function stored(storage) {
  const all = Object.keys(storage).filter((key) => key.startsWith(PREFIX) || key.startsWith(OLD)).map((key) => {
    let kept = 0;
    try { const copy = JSON.parse(storage.getItem(key)); kept = Number(copy.kept ?? copy.at) || 0; } catch { /* unreadable */ }
    return { key, kept: key.startsWith(OLD) ? 0 : kept };
  });
  return all.sort((a, b) => a.kept - b.kept);
}

/** The place for it in this browser. Storage may be full or blocked: then the copy lasts as long as the page. */
export function createShelf(storage, room) {
  const key = PREFIX + room, stays = (there, copy) => (begun(there) - begun(copy) || sharedBeside(there, copy) - sharedBeside(copy, there) || there.at - copy.at) > 0;
  /** How much the copy in there is worth, without reading all of it: the text begins with that. */
  function head() {
    const found = /^\{"at":(\d+),"protocol":(\d+)(?:,"who":"([^"\\]*)")?(?:,"shared":(\d+))?(?:,"kind":(-?\d))?/.exec(storage?.getItem(key) ?? '');
    if (!found) return null;
    const [, at, protocol, who, shared = 0, kind = 0] = found;
    return { at: Number(at), protocol: Number(protocol), who, shared: Number(shared), kind: Number(kind) };
  }
  return {
    /** How new it is. 0: there is none, or it is of another version. `who`: only if it is from a page of this person */
    at(protocol, who = null) { try { const there = head(); return there?.protocol === protocol && (who === null || there.who === who) ? there.at : 0; } catch { return 0; } },
    read() {
      try {
        const copy = JSON.parse(storage?.getItem(key) ?? 'null');
        if (typeof copy?.match?.state === 'string') copy.match.state = unscramble(copy.match.state, room);
        return copy;
      } catch { return null; }
    },
    /**
     * Another tab may know less than what is in there. Then it does not replace it. If there is no space left, the oldest rooms go first, never this one.
     * @param {boolean} [hidden]  not everybody may see the whole state
     */
    write(copy, hidden = false) {
      try {
        const there = head();
        if (!storage || (there?.protocol === copy.protocol && stays(there, { shared: 0, kind: 0, ...copy }))) return;
        const text = JSON.stringify(hidden ? { ...copy, match: { ...copy.match, state: scramble(copy.match.state, room) } } : copy);
        for (;;) {
          try { storage.setItem(key, text); return; } catch (err) {
            const oldest = stored(storage).find((s) => s.key !== key);
            if (!oldest) throw err;
            storage.removeItem(oldest.key);
          }
        }
      } catch { /* blocked, or larger than all there is: the game goes on, it is just not stored */ }
    },
    clear() { try { storage?.removeItem(key); } catch { /* blocked */ } },
  };
}

/** Rooms nobody has opened for a month go, and so do the oldest ones when there are many. */
export function purgeCopies(storage, now = Date.now()) {
  try {
    const all = stored(storage), young = all.filter(({ kept }) => now - kept < KEEP.ms).slice(-KEEP.rooms);
    for (const s of all) if (!young.includes(s)) storage.removeItem(s.key);
  } catch { /* storage blocked */ }
}
