// All Spice Caravan artwork, drawn in code: trusted static markup, no files. One hidden sheet of symbols is put on the page once,
// and every spice and coin on the table only refers to it.
//
// A spice has as many parts as it is worth, so the chain and every trade can be read without words or colour:
//   1 mustard: one bowl   2 chilli: a pair of pods   3 bay: three leaves   4 clove: a star with four points
import { CARDS, ORDERS, SPICES, pieces } from './cards.js';

const INK = '#16122b';
export const TONE = [
  { base: '#ffc83d', light: '#ffe79a', dark: '#c98408' },
  { base: '#ff5b49', light: '#ffa392', dark: '#b32233' },
  { base: '#4fce7c', light: '#b4f2bf', dark: '#1d8454' },
  { base: '#c98a57', light: '#ffdcae', dark: '#80492a' },
];

const HEAP = 'M2.400 15.800C6 13.900 7.300 10.800 8.700 6.800 9.600 4.100 10.400 1.600 12 1.600S14.400 4.100 15.300 6.800C16.700 10.800 18 13.900 21.600 15.800Z';
const POD = 'M12.600 6.200C8.800 5.600 5.700 8.400 5.300 12.600 5 15.900 4 18.200 1.900 20.300 7.300 21.100 11.900 17.200 13 11.800 13.400 9.700 13.400 7.900 12.600 6.200Z';
const LEAF = 'M12 20.800C2.800 21.600.700 14.600 1.300 9.700 7.600 9.900 11.700 14.300 12 20.800Z';
const STAR = 'M12 .400C14.600 2.500 15.700 5.200 16 8 18.800 8.300 21.500 9.400 23.600 12 21.500 14.600 18.800 15.700 16 16 15.700 18.800 14.600 21.500 12 23.600 9.400 21.500 8.300 18.800 8 16 5.200 15.700 2.500 14.600.400 12 2.500 9.400 5.200 8.300 8 8 8.300 5.200 9.400 2.500 12 .400Z';
const SHAPES = [
  `<path d="${HEAP}" fill="${TONE[0].base}"/><path d="M7.900 12C9.200 10.400 10 8.200 10.800 5.800" stroke="${TONE[0].light}" stroke-width="2.200"/><path d="M1.500 14.900H22.500C22.500 19.200 19.600 22.200 15.900 22.200H8.100C4.400 22.200 1.500 19.200 1.500 14.900Z" fill="#a5533c"/><path d="M4.900 18.200c.500.900 1.200 1.600 2.200 2" stroke="#e09a72" stroke-width="1.700"/>`,
  `<path d="${POD}" fill="${TONE[1].base}"/><path d="${POD}" transform="matrix(-1 0 0 1 24 0)" fill="${TONE[1].base}"/><path d="M7.700 12.800c-.200 1.800-.600 3.200-1.300 4.600M16.300 12.800c.200 1.800.600 3.200 1.300 4.600" stroke="${TONE[1].light}" stroke-width="1.700"/><path d="M12 7.400C11.900 4.800 12.900 3.200 15 2.600" stroke="${INK}" stroke-width="5"/><path d="M12 7.400C11.900 4.800 12.900 3.200 15 2.600" stroke="#8fdc6a" stroke-width="2.300"/>`,
  `<path d="${LEAF}" fill="${TONE[2].base}"/><path d="${LEAF}" transform="matrix(-1 0 0 1 24 0)" fill="${TONE[2].base}"/><path d="M12 20.800C6.600 15.600 6.900 7 12 1.700 17.100 7 17.400 15.600 12 20.800Z" fill="${TONE[2].base}"/><path d="M12 6.500v11.500M4.600 12.800c2.300 1 4.200 2.700 5.500 5M19.400 12.800c-2.300 1-4.200 2.700-5.500 5" stroke="${TONE[2].dark}" stroke-width="1.500"/>`,
  `<path d="${STAR}" fill="${TONE[3].base}"/><circle cx="12" cy="12" r="4" fill="${TONE[3].light}" stroke-width="1.700"/>`,
];

const EDGE = `M${Array.from({ length: 72 }, (_, i) => { const a = (i * Math.PI) / 36, r = 13.700 + 1.150 * Math.cos(9 * a); return `${(16 + r * Math.sin(a)).toFixed(1)} ${(16 - r * Math.cos(a)).toFixed(1)}`; }).join('L')}Z`; // nine notches, so a coin is never taken for a spice
const DIGIT = { 1: 'M13.600 13.300L16.800 11V21.400', 3: 'M12.400 11.200H19.200L15.600 15.100A3.200 3.200 0 1 1 12.300 19.700' }; // drawn, so that no font is needed
const coin = (rim, face, mark, value) => `<path d="${EDGE}" fill="${rim}"/><circle cx="16" cy="16" r="9.800" fill="${face}" stroke="${mark}" stroke-width="1.200"/><path d="${DIGIT[value]}" fill="none" stroke="#2b1703" stroke-width="2.700"/>`;

/** Everything other pictures refer to. */
export const sheetSVG = (prefix = 'cv') => `<svg width="0" height="0" aria-hidden="true" focusable="false"><defs>${
  SHAPES.map((body, i) => `<symbol id="${prefix}-s${i}" viewBox="-1 -1 26 26" fill="none" stroke="${INK}" stroke-width="1.900" stroke-linejoin="round" stroke-linecap="round">${body}</symbol>`).join('')
}<symbol id="${prefix}-gold" viewBox="0 0 32 32" stroke="${INK}" stroke-width="2">${coin('#ffb51f', '#ffd966', '#a86400', 3)}</symbol><symbol id="${prefix}-silver" viewBox="0 0 32 32" stroke="${INK}" stroke-width="2">${coin('#aebbd0', '#e6edf7', '#64738d', 1)}</symbol></defs></svg>`;

const use = (id, cls) => `<svg class="${cls}" viewBox="0 0 26 26" aria-hidden="true"><use href="#${id}" width="26" height="26"/></svg>`;
export const spiceSVG = (kind) => (SPICES[kind] ? use(`cv-s${kind}`, `cv-spice is-${SPICES[kind]}`) : '');
export const coinSVG = (value) => (value === 3 ? use('cv-gold', 'cv-coin is-gold') : value === 1 ? use('cv-silver', 'cv-coin is-silver') : '');

/** Spices side by side, so many to a line: five lie like on dice, three and two. */
const LINES = [[], [1], [2], [3], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4]];
const linesOf = (n) => LINES[n] ?? [5, n - 5];
export function heapHTML(list) {
  const all = list.flatMap((n, kind) => Array(Math.min(n, 10)).fill(kind));
  let at = 0;
  return `<span class="cv-heap">${linesOf(all.length).map((n) => `<span class="cv-line">${all.slice(at, at += n).map(spiceSVG).join('')}</span>`).join('')}</span>`;
}
/** How many lie side by side at most, and how many lines there are: the fewer, the larger they are drawn. */
const measure = (...heaps) => { const lines = heaps.map((h) => linesOf(pieces(h))); return `style="--m:${Math.max(...lines.flat())};--l:${lines.flat().length}"`; };

const ARROW = '<svg class="cv-arrow" viewBox="0 0 24 12" aria-hidden="true"><path d="M3 2.500 12 9.500 21 2.500" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** One step up the chain. */
export const UP = '<svg class="cv-step" viewBox="0 0 24 14" aria-hidden="true"><path d="M3 11.500 12 3 21 11.500" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLUS = '<svg class="cv-plus" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" stroke-width="3.600" stroke-linecap="round"/></svg>';

/** The face of a trader's card: what goes in above the arrow, what comes out below. */
export function cardHTML(id) {
  const card = CARDS[id];
  if (!card) return '';
  if (card.kind === 'take') return `<span class="cv-face is-take" ${measure(card.get)}>${PLUS}${heapHTML(card.get)}</span>`;
  if (card.kind === 'raise') return `<span class="cv-face is-raise"><span class="cv-steps">${UP.repeat(card.steps)}</span></span>`;
  return `<span class="cv-face is-trade" ${measure(card.give, card.get)}>${heapHTML(card.give)}${ARROW}${heapHTML(card.get)}</span>`;
}

/** The face of an order: what it pays, and what it asks for. */
export function orderHTML(id) {
  const order = ORDERS[id];
  return order ? `<span class="cv-tagface" ${measure(order.need)}><b class="cv-points">${order.points}</b>${heapHTML(order.need)}</span>` : '';
}

/** A tent under the moon: somebody rests. */
export const CAMP = `<svg class="cv-camp" viewBox="0 0 24 26" fill="none" stroke="${INK}" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M17.500 1.800a4.600 4.600 0 1 0 4.300 6.400 3.800 3.800 0 0 1-4.300-6.400Z" fill="#ffe7a8"/><path d="M12 8 22 23.500H2Z" fill="#e7a35a"/><path d="M12 8 16 23.500H8Z" fill="#7a3f45"/><path d="M12 8V5.500"/></svg>`;

const star = (x, y, r, o) => `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`;
/** The desert at night: stars, a moon, and far away dunes. The ground on which my animal stands is a part of its own, see duneSVG. */
export const skySVG = () => `<svg viewBox="0 0 360 592" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="#ffe9c9">${[[22, 96, 1, 0.7], [58, 12, 0.8, 0.5], [101, 104, 0.7, 0.5], [143, 6, 1.1, 0.8], [198, 100, 0.9, 0.6], [236, 9, 0.8, 0.6], [287, 92, 1.2, 0.8], [339, 118, 0.8, 0.5], [12, 214, 0.8, 0.5], [74, 196, 1, 0.6], [176, 204, 0.8, 0.5], [262, 212, 0.9, 0.5], [348, 236, 1, 0.6]].map((x) => star(...x)).join('')}</g></svg>`;
/** The crest of a dune. It is stretched to any width, and everything under it is sand. */
export const duneSVG = () => '<svg viewBox="0 0 360 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 26C40 8 84 4 132 14 190 26 226 12 268 9 306 6 334 14 360 24V40H0Z" fill="#43264f"/><path d="M0 34C52 20 104 22 158 27 224 33 282 18 360 30V40H0Z" fill="#331c42"/></svg>';
