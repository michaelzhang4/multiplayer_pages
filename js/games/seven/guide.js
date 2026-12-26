// "How to play" for Seven or Bust. The pictures are made of the game's own cards, and every sum in them is worked out by the rules, so an example cannot be wrong.
import { arrow, label, picture, pointer, tick } from '../../core/guide-art.js';
import { CARD_H, CARD_W, TONE, card, cardBack } from './art.js';
import { BONUS, COPIES, FLIP_THREE, FREEZE, SECOND_CHANCE, TWICE, points } from './logic.js';
import { SHOUT } from './words.js';

const INK = '#1b1a2a', PAPER = '#fff6e0', GROUND = '#191f2d', ROW = '#2a3247', PLUS4 = 14;
const each = (list, fn) => list.map(fn).join('');
const worth = (cards, extras = []) => points({ cards, extras, out: null });

// ---------------------------------------------------------------- the pieces

/** Large letters, as in the game. y is their foot. */
const big = (x, y, size, text, fill = PAPER, anchor = 'middle') => `<text class="type" x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${fill}">${text}</text>`;
const word = (x, y, size, kind) => `<g>${big(x, y + size * .05, size, SHOUT[kind], '#0b0e16')}${big(x, y, size, SHOUT[kind], TONE[kind])}</g>`;
const high = (w) => (w * CARD_H) / CARD_W;
/** What lies in front of somebody: cards beside each other on one strip, and what they are worth. */
const strip = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${ROW}"/>`;
const line = (cards, x, y, w, gap = 5) => each(cards, (id, i) => card(id, x + i * (w + gap), y, w));
const button = (x, y, w, text, fill) => `<rect x="${x}" y="${y}" width="${w}" height="58" rx="15" fill="${fill}"/>${big(x + w / 2, y + 38, 26, text, INK)}`;
const tilted = (id, x, y, w, deg) => `<g transform="rotate(${deg} ${x + w / 2} ${y + high(w) / 2})">${card(id, x, y, w)}</g>`;
/** This card and the other one are the same. */
const marked = (id, x, y, w) => `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${high(w) + 10}" rx="${w * .13 + 5}" fill="#fff"/>${card(id, x, y, w)}`;
const scene = (body) => picture(body, GROUND);

// ---------------------------------------------------------------- the pages

const HAND = [5, 11, 8], ALL = [3, 12, 8, 1, 10, 5, 9];

export default [
  {
    title: 'Numbers are points', text: 'Every number you take brings that many points. After the round in which somebody reaches the goal, whoever has the most wins.',
    art: () => scene(`${strip(14, 68, 452, 134)}${line(HAND, 28, 82, 82, 8)}${big(388, 158, 78, worth(HAND))}`),
  },
  {
    title: 'One more, or stay?', text: 'On your turn, take one more card, or stay. If you stay, the points of this round are yours.',
    art: () => scene(`${strip(14, 34, 452, 112)}${line(HAND, 26, 47, 66, 7)}${big(388, 113, 64, worth(HAND))}
      ${button(14, 172, 232, 'One more', '#ffc65c')}${button(256, 172, 210, `Stay +${worth(HAND)}`, '#a9c6ff')}${pointer(420, 208)}`),
  },
  {
    title: 'Twice is bust', text: 'The same number a second time, and you are bust: no points in this round.',
    art: () => scene(`${word(240, 98, 92, 'bust')}${strip(14, 132, 452, 124)}<g opacity=".3">${card(4, 34, 145, 75)}${card(11, 206, 145, 75)}</g>${marked(8, 120, 145, 75)}${marked(8, 292, 145, 75)}`),
  },
  {
    title: 'High numbers come often', text: 'There are twelve 12s, eleven 11s and so on, but only one 1 and one 0. Point at the pile, or tap it, to see what is left.',
    art: () => scene(`${each(COPIES.slice(0, 13), (n, c) => each(Array.from({ length: n }), (_, k) => `<circle cx="${36 + c * 34}" cy="${206 - k * 14.5}" r="5" fill="#ffc65c"/>`) + card(c, 21.5 + c * 34, 217, 29))}
      ${cardBack(46, 26, 88)}${pointer(104, 96)}`),
  },
  {
    title: 'Seven ends the round', text: `Seven different numbers end the round for everybody at once, and bring you ${BONUS} points more.`,
    art: () => scene(`${word(178, 104, 88, 'seven')}${big(392, 104, 60, `+${BONUS}`, TONE.seven)}${strip(12, 146, 456, 92)}${line(ALL, 21, 154, 58, 5.3)}`),
  },
  {
    title: 'Points on top', text: 'Plus cards add points, and ×2 doubles your numbers. They are no numbers: never a double, and not one of the seven.',
    art: () => scene(`${line([5, 11, TWICE, PLUS4], 20, 64, 74, 10)}${arrow(358, 112, 384, 112)}${big(430, 131, 54, worth(HAND.slice(0, 2), [TWICE, PLUS4]))}
      ${label(98, 200, `5 + 11 = ${worth(HAND.slice(0, 2))}`, { size: 22 })}${label(225, 200, `= ${worth(HAND.slice(0, 2), [TWICE])}`, { size: 22 })}${label(309, 200, `= ${worth(HAND.slice(0, 2), [TWICE, PLUS4])}`, { size: 22 })}`),
  },
  {
    title: 'Freeze and Flip Three', text: 'You choose who gets them, and it may be you. Freeze makes them stay, Flip Three makes them take three cards.',
    art: () => scene(`${card(FREEZE, 24, 18, 104)}${arrow(76, 164, 76, 190)}${strip(14, 200, 216, 56)}${line([12, 7], 24, 207, 32)}${big(166, 239, 30, `+${worth([12, 7])}`)}
      <path d="M241 22V250" stroke="#3a4663" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
      ${card(FLIP_THREE, 262, 18, 104)}${arrow(314, 164, 314, 190)}${strip(252, 200, 216, 56)}${line([12, 7], 262, 207, 32)}${each([0, 1, 2], (i) => cardBack(346 + i * 37, 207, 32))}`),
  },
  {
    title: 'Second Chance', text: 'It saves you from one double: both cards go away. If you already have one, the next goes to somebody else.',
    art: () => scene(`<g opacity=".45">${card(8, 26, 76, 84)}${tilted(8, 122, 70, 84, 9)}</g><path d="M30 70L204 188M204 70L30 188" stroke="#0b0e16" stroke-width="15" stroke-linecap="round"/><path d="M30 70L204 188M204 70L30 188" stroke="${TONE.bust}" stroke-width="8" stroke-linecap="round"/>
      ${arrow(266, 130, 232, 130)}${card(SECOND_CHANCE, 284, 32, 150)}${tick(444, 222, 1.4)}`),
  },
];
