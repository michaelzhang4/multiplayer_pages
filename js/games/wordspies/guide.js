// "How to play" for Word Spies. The pictures are made of the game's own cards, city, clock and people.
import { arrow, cross, frame, label, picture, pointer, tick } from '../../core/guide-art.js';
import { flagSVG } from '../../core/flags.js';
import { assassinSVG, passerSVG, spyColor, spySVG, symbolSVG } from './art.js';
import { SPIES, setup } from './logic.js';
import { CLOCK, haloSVG, roomSVG, sceneSVG, starsSVG, towerSVG } from './scene.js';

const ME = 'var(--me, var(--p0))', PARTNER = 'var(--partner, var(--p1))';

// ---------------------------------------------------------------- pieces

/** One of the game's drawings, fitted into a box. */
const put = (svg, x, y, w, h = w, color = '') => `<svg x="${x}" y="${y}" width="${w}" height="${h}"${color && ` style="color:${color}"`}>${svg}</svg>`;
/** Text the way the table sets it. */
const type = (x, y, size, text, color, more = '') => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="760" style="font-family:var(--font-display);fill:${color};${more}">${text}</text>`;

/** What a word looks like: on my key with its lamp on, or as plain paper while I guess. */
const LOOKS = {
  paper: ['#efe5d0', '#24202b'], agent: ['#ffc65c', '#2a1b00'], bystander: ['#b9b4aa', '#2b2a33'], assassin: ['#170d14', '#ff9a8c'],
};
function card(x, y, w, h, word, look = 'paper', size = 21) {
  const [paper, ink] = LOOKS[look], mark = look === 'agent' || look === 'assassin';
  return `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" rx="10" opacity=".35"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${paper}"/>`
    + (look === 'assassin' ? `<rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="8.500" fill="none" stroke="#c5362c" stroke-width="3"/>` : '')
    + (mark ? put(symbolSVG(look), x + 7, y + 6, 17, 17, look === 'agent' ? ink : '#ff5a4a') : '')
    + (word ? type(x + w / 2 + (mark ? 5 : 0), y + h / 2 + size * .36, size, word, ink) : '');
}

/** The other side of a card: who it was. */
const person = (x, y, w, h, word, svg, back) => `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" rx="10" opacity=".35"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${back}"/>${put(svg, x, y + 3, w, h - 28)}`
  + `<path d="M${x} ${y + h - 26}h${w}v16a10 10 0 0 1-10 10h${20 - w}a10 10 0 0 1-10-10z" fill="#0c0c16" opacity=".62"/>${type(x + w / 2, y + h - 7, 18, word, '#fff6e4')}`;

/** Whoever met a passer-by here: a round token for me, a square one for my partner. */
const token = (x, y, r, mine) => `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="${mine ? r : r * .38}" stroke="#14161c" stroke-width="3" style="fill:${mine ? ME : PARTNER}"/>${put(symbolSVG('bystander'), x - r * .68, y - r * .7, r * 1.36, r * 1.36, '#14161c')}`;

/** The sign with the clue, in the colour of whoever gave it. */
const sign = (x, y, w, h, text, color, size) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="11" fill="#0a0d1b" stroke="#39436b" stroke-width="2.500"/>`
  + type(x + w / 2, y + h / 2 + size * .36, size, text, `color-mix(in srgb, ${color} 55%, white)`, `filter:drop-shadow(0 0 5px ${color})`);

const sky = (stops) => `<linearGradient id="ws-guide-sky" x2="0" y2="1">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient><rect width="480" height="270" fill="url(#ws-guide-sky)"/>`;
const NIGHT = sky([[0, '#0a0f2c'], [.62, '#1b2658'], [1, '#3a4686']]), DAWN = sky([[0, '#3a3f7d'], [.4, '#8f4f86'], [.68, '#ec7a5c'], [.88, '#ffc271']]);

/** The street as it stands on the screen: `lit` windows, and the clock at `hour`. */
const city = (lit, hour, t, dawn) => `<g style="--t:${t};--dawn:${dawn};--hour:${hour * 30}deg;--min:0deg">${sceneSVG()
  .replace(/class="ws-win" data-win="(\d+)"(.*?)<g class="room"><\/g>/g, (all, k, rest) => (k < lit ? `class="ws-win is-lit" data-win="${k}"${rest}<g class="room">${roomSVG(Number(k))}</g>` : all))}</g>`;
/** How many are found, and by whom, as it stands in the corner of the screen. */
const count = (all, each) => `<g text-anchor="start" font-weight="700" style="font-family:var(--font-display);fill:#f5f0e6"><text x="16" y="42" font-size="34" style="fill:#ffc65c">${all}<tspan font-size="21" dx="5" style="fill:#f5f0e6">of ${SPIES}</tspan></text></g>`
  + each.map((n, seat) => put(flagSVG(seat ? 'swallowtail' : 'pennant', seat ? plain('--partner', '#41cdbb') : plain('--me', '#ff7a66')), 16 + seat * 58, 54, 24) + `<text x="${43 + seat * 58}" y="73" font-size="21" font-weight="700" style="font-family:var(--font-display);fill:${seat ? PARTNER : ME}">${n}</text>`).join('');
const clock = (x, y, s, hour) => `<g transform="translate(${x - CLOCK.x * s} ${y - CLOCK.y * s}) scale(${s})">${towerSVG()
  .replace('class="ws-hand ws-hand--hour"', `transform="rotate(${hour * 30} ${CLOCK.x} ${CLOCK.y})"`).replace('class="ws-hand ws-hand--minute"', '')}</g>`;

/** A flag takes a plain colour, so ask the page for the player's own. */
const plain = (name, other) => (globalThis.document && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || other;
const flag = (x, y, size) => put(flagSVG('pennant', plain('--me', '#ff7a66')), x, y, size);
/** A mouse with its right button lit. */
const mouse = (x, y) => `<g transform="translate(${x} ${y})" stroke="#12141f" stroke-width="3"><rect width="34" height="48" rx="17" fill="#f4ead6"/><path d="M17 0a17 17 0 0 1 17 17v4H17z" fill="#ffc65c"/><path d="M0 21h34" fill="none"/></g>`;
/** Where my partner sees me pointing. */
const lens = (x, y, w, h) => `<g fill="none" stroke-width="5" style="stroke:${ME};filter:drop-shadow(0 0 5px ${ME})"><rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="13"/></g>`
  + `<g transform="translate(${x + w - 16} ${y + h - 16}) scale(1.6)" style="stroke:${ME}"><path d="M14.500 14.500l6.500 6.500" stroke-width="4.400" stroke-linecap="round"/><circle cx="9.500" cy="9.500" r="6.800" fill="#fff" fill-opacity=".35" stroke-width="3"/></g>`;

/** A whole key, small: only the colours matter. A frame marks the spies that are on both. */
const key = (x, y, kinds, others) => kinds.map((kind, i) => {
  const at = [x + (i % 5) * 41, y + Math.floor(i / 5) * 37, 37, 33];
  return card(...at, '', kind) + (kind === 'agent' && others[i] === 'agent' ? frame(...at, '#fff') : '');
}).join('');

// ---------------------------------------------------------------- pages

/** The field and the numbers glow in my colour while I may give a clue. */
const lit = (x, w, fill) => `<rect x="${x}" y="196" width="${w}" height="53" rx="10" stroke-width="2.500" style="fill:${fill};stroke:color-mix(in srgb, ${ME} 78%, white);filter:drop-shadow(0 0 4px ${ME})"/>`;
const DESK = lit(20, 192, '#0c1020') + type(82, 231, 25, 'OCEAN', '#f5f0e6')
  + ['1', '2', '3', '4'].map((n, i) => lit(222 + i * 61, 53, `color-mix(in srgb, ${ME} 15%, #12172b)`) + type(248.500 + i * 61, 231, 25, n, '#f5f0e6')).join('');

export default [
  {
    title: 'Find 15 spies',
    text: 'You play as a team. Find all 15 spies before the clock on the tower strikes six.',
    art: () => picture(`${NIGHT}${starsSVG()}<g transform="translate(67 38) scale(.86)">${city(8, 1, .44, 0)}</g>${count(8, [5, 3])}`),
  },
  {
    title: 'Two secret keys',
    text: 'Your key shows the 9 spies your partner has to find, and 3 assassins. Your partner sees another key; 3 spies are on both.',
    art: () => { const { keys } = setup({ seed: 'guide' }); return picture(`${label(121, 44, 'Your key', { size: 24, color: ME })}${key(20, 64, keys[0], keys[1])}${label(359, 44, 'Partner\'s key', { size: 24, color: PARTNER })}${key(258, 64, keys[1], keys[0])}`); },
  },
  {
    title: 'Give a clue',
    text: 'Type one word and click how many spies it fits. It may not be, contain or be part of a word on the board.',
    art: () => picture([['sailor', 'agent'], ['violin', 'bystander'], ['dolphin', 'agent'], ['candle', 'assassin'], ['island', 'agent'], ['meadow', 'bystander']]
      .map(([word, look], i) => card(20 + (i % 3) * 150, 20 + Math.floor(i / 3) * 80, 140, 68, word.toUpperCase(), look)).join('')
      + DESK + pointer(386, 225)),
  },
  {
    title: 'Click to guess',
    text: 'A spy lets you go on or stop, and a passer-by ends the turn. The assassin loses the game for both of you.',
    art: () => picture([['ISLAND', spySVG(17), spyColor(17), 'Go on'], ['PIANO', passerSVG(3), '#84857f', 'Turn over'], ['CANDLE', assassinSVG(), '#20090e', 'You both lose']]
      .map(([word, who, back, says], i) => { const x = 20 + i * 152; return card(x, 14, 136, 46, word) + arrow(x + 68, 66, x + 68, 88) + person(x, 96, 136, 120, word, who, back) + label(x + 68, 249, says, { size: 21 }); }).join('')
      + tick(150, 104, 1.1) + cross(454, 104, 1.1)),
  },
  {
    title: 'Flag a maybe',
    text: 'Right-click a word, or hold it on a phone, to flag it. Your partner sees your flags and where you point.',
    art: () => picture(`${label(115, 44, 'You', { size: 24, color: ME })}${label(357, 44, 'Partner', { size: 24, color: PARTNER })}${[20, 262].map((x) => card(x, 66, 190, 76, 'TRUFFLE', 'paper', 28) + card(x, 162, 190, 76, 'LANTERN', 'paper', 28) + flag(x + 158, 40, 48)).join('')}`
      + `${arrow(214, 96, 250, 96)}${lens(262, 66, 190, 76)}${pointer(140, 121)}${mouse(174, 124)}`),
  },
  {
    title: 'Wrong for one only',
    text: 'A passer-by leaves a mark in the colour of whoever guessed. The other player may still guess that word.',
    art: () => picture([true, false].map((mine, i) => { const x = 24 + i * 226; return card(x, 34, 206, 86, mine ? 'COMET' : 'GUITAR', 'paper', 29) + token(x + 180, 95, 18, mine)
      + label(x + 48, 182, 'You', { size: 24, color: ME, anchor: 'start' }) + label(x + 48, 230, 'Partner', { size: 24, color: PARTNER, anchor: 'start' }) + (mine ? cross : tick)(x + 22, 174, .9) + (mine ? tick : cross)(x + 22, 222, .9); }).join('')),
  },
  {
    title: 'One hour per turn',
    text: 'Either of you gives the first clue, then you swap every hour. When all 9 spies on your key are found, your partner gives the rest.',
    art: () => picture(`<defs>${haloSVG()}</defs>${NIGHT}${clock(118, 92, 2.6, 1)}${clock(362, 92, 2.6, 2)}${arrow(196, 92, 284, 92, { bend: .22 })}`
      + `<rect y="186" width="480" height="84" fill="#10152b"/>${sign(24, 162, 188, 56, 'OCEAN 3', ME, 30)}${sign(268, 162, 188, 56, 'MUSIC 2', PARTNER, 30)}${label(118, 248, 'Your clue')}${label(362, 248, 'Partner\'s clue')}`),
  },
  {
    title: 'Sudden death',
    text: 'At six there are no more clues. Either of you may guess, and the first mistake loses the game.',
    art: () => picture(`${DAWN}${city(12, 6, 1, 1)}${sign(112, 224, 256, 42, 'SUDDEN DEATH', '#ff6a4d', 27)}`),
  },
];
