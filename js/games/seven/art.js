// The cards of Seven or Bust, drawn in code: trusted static markup, also for the guide and for Node. A number card is a number and its colour, nothing else.
// Everything that is no number lies on dark paper, so nobody takes a +4 for a 4.
import { FLIP_THREE, FREEZE, PLUS, SECOND_CHANCE, TWICE } from './logic.js';

const INK = '#1b1a2a', DARK = '#232839', GOLD = '#ffc65c';
const n1 = (n) => Math.round(n * 10) / 10;

export const CARD_W = 100, CARD_H = 130;
/** The more there are of a number, the warmer its colour. */
export const HEAT = ['#cfcbdc', '#93b8ff', '#7cc4fb', '#66cfe6', '#5fd3c0', '#72d797', '#9bd76f', '#c6d657', '#eecb4c', '#ffb74d', '#ff9f57', '#ff8968', '#ff7685'];
/** The colours of the large words. None of them is near one that a player can have, or the word would seem to be theirs. */
export const TONE = { bust: '#ff3b3b', seven: '#ffe13a', freeze: '#a3dcff', three: '#ff9a3d', chance: '#ff66d6' };
/** A special card has the colour of its word. */
export const toneOf = (card) => ({ [FREEZE]: TONE.freeze, [FLIP_THREE]: TONE.three, [SECOND_CHANCE]: TONE.chance })[card];
const NAME = { [FREEZE]: [22, 'Freeze'], [FLIP_THREE]: [17.5, 'Flip Three'], [SECOND_CHANCE]: [18.5, 'Second', 'Chance'] };

const paper = (fill) => `<rect width="100" height="130" rx="13" fill="${fill}"/>`;
const dark = (rim) => `<rect x="2.500" y="2.500" width="95" height="125" rx="11" fill="${DARK}" stroke="${rim}" stroke-width="5"/>`;
const type = (x, y, size, text, fill) => `<text class="type" x="${n1(x)}" y="${n1(y + size * .325)}" text-anchor="middle" font-size="${size}" fill="${fill}">${text}</text>`;

/** What +2 to +10 and ×2 say. */
export const extraText = (card) => (card === TWICE ? '×2' : `+${PLUS[card]}`);

/** The signs of the three special cards, around 0 0 in a box of 80. */
const SIGNS = {
  [FREEZE]: `<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${[0, 60, 120, 180, 240, 300].map((turn) => `<path transform="rotate(${turn})" d="M0 0V-35M-10-31 0-21 10-31"/>`).join('')}</g>`,
  [FLIP_THREE]: `<g fill="${DARK}" stroke="currentColor" stroke-width="6" stroke-linejoin="round">${[[-24, -17], [0, 0], [24, 17]].map(([x, turn]) => `<rect transform="translate(${x} ${Math.abs(x) / 5}) rotate(${turn})" x="-14" y="-20" width="28" height="39" rx="5"/>`).join('')}</g>`,
  [SECOND_CHANCE]: '<path fill="currentColor" d="M0 33C-24 15-36 1-36-14-36-27-27-34-17-34-9-34-3-30 0-23 3-30 9-34 17-34 27-34 36-27 36-14 36 1 24 15 0 33Z"/>',
};
export const sign = (card, x = 0, y = 0, s = 1) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${s})" style="color:${toneOf(card)}">${SIGNS[card]}</g>`;
export const signSVG = (card) => `<svg viewBox="-42 -42 84 84" aria-hidden="true">${sign(card)}</svg>`;

/** A sign, and below it the name, in one line or in two. */
function special(card) {
  const [size, ...lines] = NAME[card], first = 106 - (lines.length - 1) * 8;
  return `${dark(toneOf(card))}${sign(card, 50, lines.length > 1 ? 47 : 53, .86)}${lines.map((line, i) => type(50, first + i * 17, size, line, toneOf(card))).join('')}`;
}
const face = (card) => (card <= 12 ? `${paper(HEAT[card])}${type(card > 9 ? 47.500 : 50, 65, card > 9 ? 92 : 116, card, INK)}`
  : card <= TWICE ? `${dark(GOLD)}${type(50, 65, extraText(card).length > 2 ? 46 : 60, extraText(card), GOLD)}`
    : special(card));
/** The front of a card for the guide, its upper left corner at x, y. */
export const card = (id, x = 0, y = 0, w = 100) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(w * 10) / 1000})">${face(id)}</g>`;
export const cardSVG = (id) => `<svg viewBox="0 0 100 130" aria-hidden="true">${face(id)}</svg>`;

/** The back that all of them share. There is no number on it: that would look like the next card. */
const back = () => `${paper('#56619a')}<rect x="11" y="11" width="78" height="108" rx="6" fill="none" stroke="#8b96cf" stroke-width="4"/>`;
export const cardBack = (x = 0, y = 0, w = 100) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(w * 10) / 1000})">${back()}</g>`;
export const backSVG = () => `<svg viewBox="0 0 100 130" aria-hidden="true">${back()}</svg>`;
