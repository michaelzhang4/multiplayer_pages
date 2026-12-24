// One move in as few words as possible: for the line under the market and for the list of past trades.
import { el } from '../../core/dom.js';
import { jellyHTML, metalSVG } from './art.js';
import { JELLY, METALS } from './logic.js';

export const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
const groups = (cards) => [...METALS, JELLY].flatMap((card) => { const n = cards.filter((c) => c === card).length; return n ? [[n, card]] : []; });

export const several = (n, card) => (card === JELLY ? (n > 1 ? `${n} jellyfish` : 'a jellyfish') : n > 1 ? `${n} ${card}` : card);
const listed = (cards) => groups(cards).map((group) => several(...group)).join(', ').replace(/, ([^,]*)$/, ' and $1');

export function words(move) {
  switch (move.type) {
    case 'take': return `took ${move.metal}`;
    case 'gather': return `took ${several(move.count, JELLY)}`;
    case 'swap': return `swapped ${listed(move.gave)} for ${listed(move.took)}`;
    default: return `sold ${several(move.count, move.metal)} for ${sum(move.coins)}${move.bonus ? (move.bonus.value === null ? ' and a bonus' : ` and a bonus of ${move.bonus.value}`) : ''}`;
  }
}

/** The same cards as small pictures, with a number where there is more than one. */
export const minis = (cards) => groups(cards).map(([n, card]) => [n > 1 && String(n), el('span', { class: 'mm-mini', html: card === JELLY ? jellyHTML() : metalSVG(card) })]);
