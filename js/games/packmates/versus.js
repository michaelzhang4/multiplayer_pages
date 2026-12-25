// Who is strong against whom, always with the same sign: a plate in the shape of an arrow, with the type on it that hits harder. It points at whoever is hit.
// It stands between the two that meet first, and at others only while somebody is chosen or pointed at.
import { el, render } from '../../core/dom.js';
import { STRONG_LINE, nameOf } from './about.js';
import { typeBadge } from './art/things.js';
import { BEATS, formOf, isPet, isStrong, typeOf } from './roster.js';

/** The arrow in a square of 48, pointing to the right. */
export const ARROW = 'M8 10.500H23V7c0-3.300 3.800-5 6.200-2.800L45 21.400a3.800 3.800 0 0 1 0 5.200L29.200 43.800C26.800 46 23 44.300 23 41V37.500H8a6 6 0 0 1-6-6v-15a6 6 0 0 1 6-6z';

/** The type that makes the hits of `by` strong here: its own, or the one from its food. */
const typeOfHit = (by, to) => (by.as && !BEATS[typeOf(by)].includes(typeOf(to)) && BEATS[by.as].includes(typeOf(to)) ? by.as : typeOf(by));

/** What is inside a plate. Where it stands and which way it points is up to the element around it, see style.css. */
export const plate = (type) => [el('i', { class: 'pm-vs__arrow', html: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${ARROW}"/></svg>` }), el('i', { class: 'pm-vs__type', html: typeBadge(type) })];

/** Between a pet and a wild one: { pet: type | null, foe: type | null }, each the type with which that one is strong. */
export function duel(pet, foe) {
  if (!pet || !foe) return { pet: null, foe: null };
  return { pet: isStrong(pet, foe) ? typeOfHit(pet, foe) : null, foe: isStrong(foe, pet) ? typeOfHit(foe, pet) : null };
}

/** The sign between the two in front. `node` stays, only what is in it changes. */
export function paintDuel(node, pet, foe) {
  const { pet: mine, foe: theirs } = duel(pet, foe), key = `${mine}.${theirs}`;
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  render(node, [[mine, 'pet'], [theirs, 'foe']].map(([type, by]) => type && el('span', { class: 'pm-vs', 'data-by': by }, plate(type))));
}

/** The same in words, for the card of either of the two. */
export function duelLines(pet, foe) {
  const { pet: mine, foe: theirs } = duel(pet, foe), name = (x) => nameOf(x.id, isPet(x.id) ? formOf(x.steps ?? 0) : 1);
  return [mine && `Strong against ${name(foe)}. ${STRONG_LINE}`, theirs && `${name(foe)} is strong against it.`].filter(Boolean);
}
