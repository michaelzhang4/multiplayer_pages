// Bots: opponents on the seats of a match that nobody takes. They do not belong to the room, and they have no page: the one that runs the room thinks for them (session.js).
// `match.seats` says who sits where: 0 to 3 is the place of a person, and the numbers after that are bots. Name and colour follow from that, so all pages show the same ones.
import { MOST } from './people.js';
import { isInt } from './values.js';

const BOTS = MOST - 1; // somebody has to be there to play with
const NAMES = ['Pixel', 'Gizmo', 'Beep', 'Cog', 'Rusty', 'Widget', 'Dot'];

export const isBot = (place) => isInt(place) && place >= MOST && place < MOST + BOTS;
/** So many of them, the way they stand in `match.seats`. */
export const bots = (n) => Array.from({ length: Math.min(n, BOTS) }, (_, i) => MOST + i);

/**
 * Each bot has a name and a colour of its own. Only if somebody in the room is called the same or has that colour, it takes one that is left.
 * @param {(object|null)[]} people  { name, color }, those who are gone included @param {string[]} palette
 */
export function botLook(place, people, palette) {
  const all = people.filter(Boolean), names = all.map((x) => x.name.toLowerCase()), colors = all.map((x) => x.color);
  const [name, color] = [[NAMES, (v) => names.includes(v.toLowerCase())], [[...palette].reverse(), (v) => colors.includes(v)]].map(([list, taken]) => {
    const spare = list.slice(BOTS).filter((v) => !taken(v));
    return list.slice(0, BOTS).map((v) => (taken(v) ? spare.shift() ?? v : v))[place - MOST];
  });
  return { name, color, flag: 'bot' };
}
