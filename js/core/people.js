// The people of a room, up to four. Each has a place from 0 to 3 that stays theirs, a name, a colour and a flag, and no two look the same.
import { isInt, isObj, isStr } from './values.js';

export const MOST = 4;

/** Name, colour and flag the way somebody wants them. Null: any will do. @param {{ palette: string[], flags: string[] }} known */
export function cleanProfile(p, { palette, flags }) {
  const src = isObj(p) ? p : {};
  const name = typeof src.name === 'string' ? src.name.slice(0, 200).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  return { name: [...name].slice(0, 16).join(''), color: palette.includes(src.color) ? src.color : null, flag: flags.includes(src.flag) ? src.flag : null };
}

/**
 * Gives everybody a look of their own. Whoever has one keeps it. A wish comes true if nobody has that colour or flag yet.
 * @param {(object|null)[]} people        by place, with { color, flag, wish, since }
 * @param {(person: object) => boolean} gone   these give way to the others
 */
export function dress(people, { palette, flags }, gone = () => false) {
  const all = people.filter(Boolean).sort((a, b) => Number(gone(a)) - Number(gone(b)) || a.since - b.since);
  for (const [key, list] of [['color', palette], ['flag', flags]]) {
    const has = new Map(); // value -> who has it
    for (const x of all) { if (list.includes(x[key]) && !has.has(x[key])) has.set(x[key], x); else x[key] = null; }
    for (const x of all) {
      const wish = x.wish?.[key], holder = has.get(wish);
      if (!wish || holder === x || (holder && (gone(x) || !gone(holder)))) continue;
      if (holder) holder[key] = null;
      if (x[key]) has.delete(x[key]);
      x[key] = wish;
      has.set(wish, x);
    }
    for (const x of all) if (!x[key]) { x[key] = list.find((v) => !has.has(v)) ?? list[0] ?? null; has.set(x[key], x); }
  }
}

/** The people somebody else sent, or an older copy. A person is there once, and `page` is the page load they are looking at. */
export function cleanPeople(raw, known) {
  const seen = new Set(), list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: MOST }, (_, place) => {
    const x = list[place];
    if (!isObj(x) || !isStr(x.pid) || !x.pid || seen.has(x.pid)) return null;
    seen.add(x.pid);
    const { name, color, flag } = cleanProfile(x, known), { color: c, flag: f } = cleanProfile(x.wish, known);
    return { pid: x.pid, name, color, flag, wish: { color: c, flag: f }, since: isInt(x.since) ? x.since : 0, born: isInt(x.born) ? x.born : 0, left: x.left === true, page: isStr(x.page, 32) ? x.page : null, here: x.here === true, taken: isInt(x.taken) ? x.taken : 0, asleep: isStr(x.asleep, 32) ? x.asleep : null };
  });
}
