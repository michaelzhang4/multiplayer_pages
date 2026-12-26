// "How to play" for Seven or Bust. The pictures are made of the game's own cards and balloons, and every sum in them is worked out by the rules, so an example
// cannot be wrong.
import { arrow, cross, label, picture, pointer, tick } from '../../core/guide-art.js';
import { balloon, bangSVG, card, cardBack, moodOf, thing } from './art.js';
import { BONUS, COPIES, KNOT, PATCH, PUMP, TWICE, points } from './logic.js';

const RED = '#ff7a66', GREEN = '#41cdbb', BLUE = '#8fb4ff', INK = '#1a1433', NIGHT = '#262b57', PLUS4 = 14;
const each = (list, fn) => list.map(fn).join('');
const inside = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '');
const worth = (cards, extras = []) => points({ cards, extras, out: null });

// ---------------------------------------------------------------- the pieces

const word = (x, y, size, text, fill = '#fff') => `<text class="type" x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${fill}">${text}</text>`;
/** A balloon on its machine. x, y is the place where its mouth sits, `text` what the machine says. */
function stand(x, y, s, mood, text, { by = RED, up = 0, ...look } = {}) {
  return `<path d="M${x - 9} ${y - 2}h18v14h-18z" fill="#aab4d6" stroke="${INK}" stroke-width="4"/><g transform="translate(${x} ${y - 63 * s - up}) scale(${s})" style="--by:${by}">${balloon(mood, look)}</g>
    <rect x="${x - 40}" y="${y + 10}" width="80" height="34" rx="10" fill="#3d4576" stroke="${INK}" stroke-width="4"/>${word(x, y + 35, 24, text, text === 'Bust' ? '#ff9a8d' : '#fff')}`;
}
const button = (x, y, w, text, fill) => `<rect x="${x}" y="${y + 5}" width="${w}" height="50" rx="14" fill="#0e1125"/><rect x="${x}" y="${y}" width="${w}" height="50" rx="14" fill="${fill}" stroke="${INK}" stroke-width="4"/>${word(x + w / 2, y + 34, 25, text, INK)}`;
const turned = (id, x, y, w, deg) => `<g transform="rotate(${deg} ${x + w / 2} ${y + w * .65})">${card(id, x, y, w)}</g>`;
const bang = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="sb-bang">${inside(bangSVG())}</g></g>`;
const paper = (spots) => each(spots, ([x, y, deg], i) => `<rect x="${x}" y="${y}" width="13" height="7" rx="2" transform="rotate(${deg} ${x} ${y})" fill="${['#ff7a66', '#41cdbb', '#ffc65c', '#8fc1ff'][i % 4]}"/>`);
const scene = (body) => picture(body, NIGHT);

// ---------------------------------------------------------------- the pages

const FIRST = [5, 11, 8], ALL = [3, 12, 8, 1, 10, 5, 9], SUM = [[5, 11], [TWICE, PLUS4]];

export default [
  {
    title: 'Blow up your balloon', text: 'Every number you take brings that many points. After the round in which somebody reaches the goal, whoever has the most wins.',
    art: () => scene(`${stand(92, 142, .74, moodOf(1), worth(FIRST.slice(0, 1)))}${card(FIRST[0], 72, 198, 40)}
      ${arrow(168, 116, 238, 104, { bend: .12 })}${stand(352, 154, 1.150, moodOf(3), worth(FIRST))}${each(FIRST, (c, i) => card(c, 284 + i * 47, 206, 42))}`),
  },
  {
    title: 'One more, or stay?', text: 'On your turn, take one more card, or stay. If you stay, the points of this round are yours.',
    art: () => scene(`${cardBack(36, 44, 74)}${arrow(120, 92, 146, 92)}${card(8, 154, 44, 74)}${button(28, 196, 206, 'One more', '#ffc65c')}
      ${stand(350, 134, .9, 'calm', `+${worth(FIRST)}`, { tied: true, up: 7 })}${button(250, 196, 202, `Stay +${worth(FIRST)}`, '#86c8ff')}${pointer(418, 226)}`),
  },
  {
    title: 'Twice is too much', text: 'The same number a second time, and your balloon bursts: no points in this round.',
    art: () => scene(`${card(4, 26, 104, 74)}${card(8, 108, 104, 74)}${card(11, 190, 104, 74)}${turned(8, 132, 34, 74, 10)}
      ${bang(374, 112, 1.500)}${stand(374, 196, .86, 'dizzy', 'Bust', { shape: 'rags' })}`),
  },
  {
    title: 'High numbers come often', text: 'There are twelve 12s, eleven 11s and so on, but only one 1 and one 0. Point at the pile, or tap it, to see what is left.',
    art: () => scene(`${each(COPIES.slice(0, 13), (n, c) => each(Array.from({ length: n }), (_, k) => `<circle cx="${36 + c * 34}" cy="${206 - k * 14.500}" r="5" fill="#ffd166"/>`) + card(c, 21.500 + c * 34, 217, 29))}
      ${cardBack(52, 28, 86)}${pointer(108, 96)}`),
  },
  {
    title: 'Seven ends the round', text: 'Seven different numbers end the round for everybody at once, and bring you 15 points more.',
    art: () => scene(`${paper([[96, 60, 20], [140, 120, -30], [60, 130, 60], [330, 46, 40], [372, 120, -20], [420, 70, 15], [30, 70, -50], [300, 140, 70]])}
      ${stand(240, 146, 1.050, 'stars', worth(ALL), {})}${each(ALL, (c, i) => card(c, 21 + i * 63, 196, 56))}${label(364, 92, `+${BONUS}`, { size: 34, color: '#ffd166' })}`),
  },
  {
    title: 'Points on top', text: 'Plus cards add points, and ×2 doubles your numbers. They are no numbers: never a double, and not one of the seven.',
    art: () => scene(`${card(5, 24, 62, 72)}${card(11, 102, 62, 72)}${card(TWICE, 194, 62, 72)}${card(PLUS4, 286, 62, 72)}${arrow(368, 108, 392, 108)}
      ${label(98, 196, `5 + 11 = ${worth(SUM[0])}`, { size: 21 })}${label(230, 196, `= ${worth(SUM[0], [TWICE])}`, { size: 21 })}${label(322, 196, `= ${worth(...SUM)}`, { size: 21 })}
      <rect x="398" y="86" width="70" height="44" rx="12" fill="#3d4576" stroke="${INK}" stroke-width="4"/>${word(433, 118, 28, worth(...SUM))}`),
  },
  {
    title: 'Knot and Pump', text: 'You choose who gets them, and it may be you. The Knot makes them stay, the Pump makes them take three cards.',
    art: () => scene(`${card(KNOT, 18, 26, 72)}${arrow(98, 92, 126, 112, { bend: -.15 })}${stand(180, 172, 1, 'huh', worth([12, 7, 9]), { by: BLUE, tied: true, up: 8 })}
      <path d="M240 24V246" stroke="#4a5290" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
      ${card(PUMP, 258, 26, 72)}${arrow(338, 92, 366, 112, { bend: -.15 })}${stand(420, 172, 1.060, 'panic', worth([12, 7, 9]), { by: GREEN })}${each([0, 1, 2], (i) => cardBack(258 + i * 30, 176 + i * 7, 46))}`),
  },
  {
    title: 'The Patch', text: 'It saves you from one double: both cards go away. If you already have one, the next goes to somebody else.',
    art: () => scene(`${card(8, 26, 60, 84)}${turned(8, 104, 44, 84, 9)}${cross(146, 98, 2.200)}${thing(PATCH, 236, 112, 1)}${arrow(276, 112, 306, 112)}
      ${stand(384, 170, 1.120, 'fine', worth(FIRST), { saved: 1 })}${tick(448, 58, 1.300)}`),
  },
];
