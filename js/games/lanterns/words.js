// What a card shows and why three of them do not match, in words: for the line above the table and for screen readers.
import { face } from './logic.js';

const NUMBER = ['', 'one', 'two', 'three'];
const LOOK = { ball: 'round', box: 'square', star: 'star-shaped' };
const upper = (text) => text[0].toUpperCase() + text.slice(1);

/** "Two striped blue square lanterns" */
export function describe(card) {
  const { count, shape, colour, light } = face(card);
  return upper(`${NUMBER[count]} ${light} ${colour} ${LOOK[shape]} lantern${count > 1 ? 's' : ''}`);
}

export const list = (cards) => cards.map((card) => describe(card).toLowerCase()).join(', ');

/** The first property in which two agree and the third does not: "two blue, one gold". Empty for a trio. */
export function mismatch(cards) {
  const faces = cards.map(face);
  for (const [key, say] of [['colour', (v) => v], ['shape', (v) => LOOK[v]], ['light', (v) => v]]) {
    const values = faces.map((f) => f[key]), pair = values.find((v, i) => values.indexOf(v) !== i);
    if (pair !== undefined && new Set(values).size === 2) return `two ${say(pair)}, one ${say(values.find((v) => v !== pair))}`;
  }
  const counts = faces.map((f) => f.count), pair = counts.find((v, i) => counts.indexOf(v) !== i);
  return new Set(counts).size === 2 ? `two cards with ${pair}, one with ${counts.find((v) => v !== pair)}` : '';
}
