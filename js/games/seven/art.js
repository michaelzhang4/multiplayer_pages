// All artwork of Seven or Bust, drawn in code: trusted static markup, also for the guide and for Node. A balloon takes the colour of its player from --by.
import { KNOT, PATCH, PLUS, PUMP, TWICE } from './logic.js';

const INK = '#1a1433', PAPER = '#fdf3e0';
const n1 = (n) => Math.round(n * 10) / 10;
const polar = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
const ring = (count, fn) => Array.from({ length: count }, (_, i) => polar((i * 360) / count, fn(i)).map(n1).join(' ')).join('L');

// ---------------------------------------------------------------- the balloon

const BODY = 'M0-56C30-56 50-34 50-6 50 22 24 46 6 54H-6C-24 46-50 22-50-6-50-34-30-56 0-56Z';
const SHADE = 'M43-31C47-24 50-15 50-6 50 22 24 46 6 54H-6C-15 50-25 43-33 34 6 42 38 14 43-31Z';
const SHINE = '<path class="shine" d="M-36-15C-34-29-26-39-14-43"/><circle class="gleam" cx="-37" cy="-3" r="3.200"/>';
const NECK = '<path class="skin" d="M-6.500 52.500H6.500L10 63Q0 59.500-10 63Z"/>';
const STRING = '<path class="string" d="M0 60C-3 66 3 72 0 79"/>';
const BOW = '<g class="bow"><path d="M0 57C-9 44-27 47-26 57S-9 70 0 57ZM0 57C9 44 27 47 26 57S9 70 0 57Z"/><path class="tail" d="M-2 59-11 74M2 59 11 74"/><rect x="-5" y="51.500" width="10" height="11" rx="4"/></g>';

const dots = (r, dx = 0, dy = 0) => `<ellipse cx="${-16 + dx}" cy="${-11 + dy}" rx="${r * .8}" ry="${r}"/><ellipse cx="${16 + dx}" cy="${-11 + dy}" rx="${r * .8}" ry="${r}"/>`;
const eyes = (r, pupil, dx = 0, dy = 0) => [-17, 17].map((x) => `<circle class="white" cx="${x}" cy="-12" r="${r}"/><circle cx="${x + dx}" cy="${-12 + dy}" r="${pupil}"/>`).join('');
const line = (d, w = 4.500) => `<path class="line" stroke-width="${w}" d="${d}"/>`;
const drop = (x, y, s = 1) => `<path class="sweat" transform="translate(${x} ${y}) scale(${s})" d="M0-8C5-1 6 1 6 4A6 6 0 0 1-6 4C-6 1-5-1 0-8Z"/>`;
const cheeks = '<ellipse class="cheek" cx="-31" cy="4" rx="8" ry="5.500"/><ellipse class="cheek" cx="31" cy="4" rx="8" ry="5.500"/>';
const star = (x, y, r) => `<path class="spark" transform="translate(${x} ${y})" d="M${ring(10, (i) => (i % 2 ? r * .46 : r))}Z"/>`;

/** The fuller it gets, the less it likes it. */
const FACES = {
  sleepy: () => line('M-22-9q6 5 12 0M10-9q6 5 12 0') + line('M-5 7q5 3 10 0', 4),
  happy: () => dots(6.500) + line('M-13 5Q0 18 13 5'),
  fine: () => dots(6.500) + line('M-10 8Q0 14 10 8'),
  unsure: () => dots(7, 2, -1) + line('M-10 10q5-5 10 0t10 0', 4),
  worried: () => eyes(10, 4.500, 1, -2) + line('M-30-27 -15-31M30-27 15-31', 4) + '<ellipse cx="0" cy="11" rx="5.500" ry="6.500"/>' + drop(41, -28, .9),
  panic: () => cheeks + eyes(13, 3.600) + line('M-34-31-16-36M34-31 16-36', 4) + '<rect class="teeth" x="-15" y="6" width="30" height="13" rx="6"/>' + line('M-15 12.500H15M-7.500 6V19M0 6V19M7.500 6V19', 2.200) + drop(43, -30, 1) + drop(-45, -22, .8),
  brace: () => cheeks + line('M-25-19-11-12-25-5M25-19 11-12 25-5') + line('M-9 11q4.500-5 9 0t9 0', 4),
  calm: () => line('M-24-9Q-16-18-8-9M8-9Q16-18 24-9') + cheeks + line('M-12 5Q0 16 12 5'),
  huh: () => dots(6, -2) + line('M8-28q8-6 16-1', 4) + '<ellipse cx="-1" cy="10" rx="4.500" ry="4"/>',
  stars: () => star(-17, -12, 14) + star(17, -12, 14) + '<path d="M-17 5H17Q15 25 0 25T-17 5Z"/><path class="tongue" d="M-9 19Q0 13 9 19 5 24 0 24T-9 19Z"/>',
  dizzy: () => line('M-20-4-10 6M-10-4-20 6M10-4 20 6M20-4 10 6', 4) + line('M-6 17q6-5 12 0', 4),
};
export const MOODS = Object.keys(FACES);
/** How a balloon looks with so many numbers in it. */
export const moodOf = (level) => ['sleepy', 'happy', 'happy', 'fine', 'unsure', 'worried', 'panic', 'stars'][level] ?? 'stars';

const LIMP = 'M-8 54C-12 40-25 24-23 6-21-9-7-16 4-13 18-9 25 6 21 22 18 36 11 44 8 54Z';
const RAGS = 'M-7 54C-22 47-41 31-45 14L-33 19-31 4-18 15-9-2 1 13 13 0 19 15 32 5 34 19 45 13C41 31 22 47 7 54Z';
/** Pieces that fly away. Each one is turned and thrown by the view. */
export const SHREDS = ['M-12-6 2-10 13-3 5 8-9 7Z', 'M-9-9 8-7 11 5-2 10-11 3Z', 'M-13 0-2-9 12-5 6 6-6 9Z', 'M-8-8 9-9 7 4 0 11-10 5Z'];
export const shredSVG = (i) => `<svg viewBox="-16 -14 32 28" aria-hidden="true"><path class="skin" d="${SHREDS[i % SHREDS.length]}"/></svg>`;

const plaster = (x, y, turn, s) => `<g class="plaster" transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><rect x="-17" y="-7" width="34" height="14" rx="7"/><rect class="pad" x="-6" y="-7" width="12" height="14"/><path class="line" stroke-width="2" d="M-11.500-2.500v.1M-11.500 2.500v.1M11.500-2.500v.1M11.500 2.500v.1"/></g>`;

/**
 * A player's balloon around 0 0, its mouth at 0 63.
 * @param {string} mood      one of MOODS
 * @param {object} [o]
 * @param {'limp'|'full'|'rags'} [o.shape]
 * @param {boolean} [o.tied]
 * @param {number} [o.saved]    a plaster for each double it has survived
 */
export function balloon(mood, { shape = 'full', tied = false, saved = 0 } = {}) {
  const face = `<g class="face"${shape === 'limp' ? ' transform="translate(-1 12) scale(.66)"' : shape === 'rags' ? ' transform="translate(0 27) scale(.72)"' : ''}>${FACES[mood]?.() ?? ''}</g>`;
  if (shape === 'limp') return `<g class="sb-body is-limp">${tied ? STRING : ''}<path class="skin" d="${LIMP}"/>${NECK}${face}${tied ? BOW : ''}</g>`;
  if (shape === 'rags') return `<g class="sb-body is-rags"><path class="skin" d="${RAGS}"/>${NECK}${face}</g>`;
  const patches = Array.from({ length: Math.min(3, saved) }, (_, i) => plaster(...[[27, 27, -38, .92], [-30, 25, 34, .92], [1, -43, 8, .8]][i])).join('');
  return `<g class="sb-body">${tied ? STRING : ''}${NECK}<path class="skin" d="${BODY}"/><path class="shade" d="${SHADE}"/>${SHINE}${patches}${face}${tied ? BOW : ''}</g>`;
}
/** Its mouth is at the lower edge, in the middle: there it sits on its machine. */
export const balloonSVG = (mood, o) => `<svg class="sb-balloon" viewBox="-60 -64 120 128" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${balloon(mood, o)}</svg>`;

/** What a bang looks like. */
export const bangSVG = () => `<svg class="sb-bang" viewBox="-60 -60 120 120" aria-hidden="true"><path class="far" d="M${ring(22, (i) => (i % 2 ? 34 : 56 - (i % 3) * 5))}Z"/><path class="near" d="M${ring(18, (i) => (i % 2 ? 21 : 37 - (i % 3) * 4))}Z"/></svg>`;

// ---------------------------------------------------------------- the cards

export const CARD_W = 100, CARD_H = 130;
/** The more there are of a number, the warmer its colour. */
export const HEAT = ['#cfcbdc', '#93b8ff', '#7cc4fb', '#66cfe6', '#5fd3c0', '#72d797', '#9bd76f', '#c6d657', '#eecb4c', '#ffb74d', '#ff9f57', '#ff8968', '#ff7685'];

const sheet = (fill, rim) => `<rect class="sheet" x="2.500" y="2.500" width="95" height="125" rx="14" fill="${fill}" stroke="${rim}" stroke-width="5"/>`;
const type = (x, y, size, text, fill = INK, halo = '') => `<text class="type" x="${x}" y="${n1(y + size * .355)}" text-anchor="middle" font-size="${size}" fill="${fill}"${halo ? ` stroke="${halo}" stroke-width="${n1(size * .16)}" paint-order="stroke" stroke-linejoin="round"` : ''}>${text}</text>`;

/** A number card: a balloon with its number on it. Large numbers have the larger balloon and the warmer colour, but it is the number that says which one it is. */
function number(card) {
  const r = 33 + card * .950, k = n1(r * 2) / 100;
  const shape = card ? `<g transform="translate(50 62) scale(${k})"><path d="${BODY}" fill="#fff"/><path d="M-5 53H5L9 66H-9Z" fill="#fff"/></g>` : '<g transform="translate(52 52) scale(1.250)"><path d="' + LIMP + '" fill="#fff"/></g>';
  return `${sheet(HEAT[card], INK)}<g opacity=".34">${shape}</g><path d="M17 40V30Q17 17 30 17H38" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>${type(50, 66, card > 9 ? 70 : 88, card)}`;
}

/** A round sticker with a jagged edge, for +2 to +10 and ×2. */
export const extraText = (card) => (card === TWICE ? '×2' : `+${PLUS[card]}`);
export const sticker = (card, x = 0, y = 0, r = 40) => `<g transform="translate(${x} ${y}) scale(${n1(r) / 40})"><path class="sticker${card === TWICE ? ' is-twice' : ''}" d="M${ring(28, (i) => (i % 2 ? 35 : 41))}Z"/>${type(0, 0, card === TWICE ? 44 : 38 - (PLUS[card] > 9 ? 6 : 0), extraText(card))}</g>`;

/** The three special things, around 0 0 in a box of about 80. */
const THINGS = {
  [KNOT]: () => '<g class="thing is-knot"><path class="cord" d="M0-40V-6M-3 6-14 38M3 6 14 38"/><path d="M0 0C-10-19-37-17-36 0S-10 19 0 0ZM0 0C10-19 37-17 36 0S10 19 0 0Z"/><rect x="-8" y="-8.500" width="16" height="17" rx="6"/></g>',
  [PUMP]: () => '<g class="thing is-pump"><path class="rod" d="M0-14V-34"/><rect x="-22" y="-42" width="44" height="11" rx="5.500"/><path class="cord" d="M12 24C31 24 36 14 31 2S21-14 33-19"/><rect x="-13" y="-16" width="26" height="46" rx="5"/><path class="mark" d="M-13-3H13M-13 9H13"/><rect x="-22" y="29" width="44" height="10" rx="5"/></g>',
  [PATCH]: () => '<g class="thing is-patch" transform="rotate(-38)"><rect x="-39" y="-16" width="78" height="32" rx="16"/><rect class="pad" x="-14" y="-16" width="28" height="32"/><path class="dot" d="M-28-6v.1M-28 6v.1M28-6v.1M28 6v.1M-5-6v.1M5-6v.1M-5 6v.1M5 6v.1"/></g>',
};
export const thing = (card, x = 0, y = 0, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${THINGS[card]()}</g>`;
export const thingSVG = (card) => `<svg class="sb-thing" viewBox="-44 -46 88 92" aria-hidden="true">${thing(card)}</svg>`;
export const stickerSVG = (card) => `<svg class="sb-sticker" viewBox="-42 -42 84 84" aria-hidden="true">${sticker(card)}</svg>`;

const DARK = '#262c49', RIMS = { [KNOT]: '#86c8ff', [PUMP]: '#ff9d62', [PATCH]: '#ffb7c4' };
const face = (card) => (card <= 12 ? number(card)
  : card <= TWICE ? `${sheet(DARK, '#ffc65c')}${sticker(card, 50, 65, 43)}`
    : `${sheet(DARK, RIMS[card])}${thing(card, 50, card === PUMP ? 54 : 65, card === PUMP ? .92 : 1.050)}${card === PUMP ? type(50, 109, 26, '3', '#ffd9bd') : ''}`);
/** The front of a card, from 0 0 to 100 130. */
export const card = (id, x = 0, y = 0, w = 100) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(w * 10) / 1000})">${face(id)}</g>`;
export const cardSVG = (id) => `<svg class="sb-face" viewBox="0 0 100 130" aria-hidden="true">${face(id)}</svg>`;

const CONFETTI = [[17, 20], [83, 24], [21, 104], [80, 108], [50, 12], [11, 62], [89, 66], [50, 120], [34, 28], [68, 100]].map(([x, y], i) => `<path d="M${x - 3} ${y - 2}l6 ${i % 2 ? 4 : -4}" stroke="${['#ff7a66', '#41cdbb', '#ffc65c', '#8fc1ff'][i % 4]}"/>`).join('');
const back = () => `${sheet('#3a2f73', '#8d80d8')}<g stroke-width="5" stroke-linecap="round">${CONFETTI}</g><g transform="translate(50 63) scale(.68)"><path d="${BODY}" fill="#5647a3"/><path d="M-6.500 52.500H6.500L10 64H-10Z" fill="#5647a3"/><path d="M-36-15C-34-29-26-39-14-43M-26-8q8 7 16 0M10-8q8 7 16 0M-7 13q7 5 14 0" fill="none" stroke="#a99df0" stroke-width="7" stroke-linecap="round"/></g>`;
/** The back that all of them share. There is no number on it: that would look like the next card. */
export const cardBack = (x = 0, y = 0, w = 100) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(w * 10) / 1000})">${back()}</g>`;
export const backSVG = () => `<svg class="sb-face" viewBox="0 0 100 130" aria-hidden="true">${back()}</svg>`;
