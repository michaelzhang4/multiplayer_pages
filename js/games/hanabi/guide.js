// "How to play" for Hanabi. The pictures are built from the table's own cards, lanterns, fuses and fireworks.
import { arrow, cross, label, picture, pointer, tick } from '../../core/guide-art.js';
import { burstSVG, fuseSVG, lanternSVG, symbolSVG } from './art.js';
import { COPIES, RANKS, SUITS } from './logic.js';

const row = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');

// ---------------------------------------------------------------- the pieces

/** A drawing from art.js, `w` wide with its centre at x, y. It keeps its class, so the game's own CSS colours it. */
function put(svg, x, y, w) {
  const [, name, box, inside] = svg.match(/class="([^"]+)" viewBox="([^"]+)"[^>]*>([^]*)<\/svg>/);
  const [left, top, width, height] = box.split(' ').map(Number), k = w / width;
  return `<g class="${name}" transform="translate(${x - (left + width / 2) * k} ${y - (top + height / 2) * k}) scale(${k})">${inside}</g>`;
}

/** Text the way the table sets it, centred on x, y. */
const type = (x, y, size, text, fill = 'currentColor') => `<text x="${x}" y="${y + size * .355}" text-anchor="middle" font-size="${size}" font-weight="800" style="font-family:var(--font-display);fill:${fill}">${text}</text>`;

const glow = '<rect x="-3" y="-3" width="106" height="146" rx="14" fill="none" stroke="#ffc65c" stroke-width="6" style="filter:drop-shadow(0 0 10px #ffc65c)"/>';
/** A card is drawn 100 × 140 and scaled to `w`; x, y is its top left corner. */
const sheet = (x, y, w, suit, inside, lit) => `<g class="suit-${suit}" transform="translate(${x} ${y}) scale(${w / 100})" style="color:var(--ink, var(--text))"><rect y="5" width="100" height="140" rx="11" opacity=".35"/>${inside}<rect x="4" y="5.600" width="92" height="128.800" rx="7" fill="none" stroke="currentColor" stroke-width="1.500" opacity=".28"/>${lit ? glow : ''}</g>`;
const paper = '<rect width="100" height="140" rx="11" style="fill:var(--suit)"/>';

const face = (suit, rank, x, y, w, lit) => sheet(x, y, w, suit, `${paper}${type(27, 31, 50, rank)}${put(symbolSVG(suit), 76.5, 25, 27)}${put(burstSVG(suit, rank, rank), 50, 93, 88)}`, lit);

// The rings on a card's back, each one ending at the card's edge.
const RINGS = row(11, (i) => {
  const r = 40 + i * 12, up = Math.sqrt(Math.max(0, r * r - 2209)), dx = up < 28 ? Math.sqrt(r * r - 784) : 47, y = up < 28 ? 137 : 165 - up;
  return `M${50 - dx} ${y}A${r} ${r} 0 0 1 ${50 + dx} ${y}`;
});
/** My own card: only what I was told. */
const back = (x, y, w, suit, lit) => (suit
  ? sheet(x, y, w, suit, paper + put(symbolSVG(suit), 50, 70, 56), lit)
  : sheet(x, y, w, 'none', `<rect width="100" height="140" rx="11" fill="#263050"/><path d="${RINGS}" fill="none" stroke="#2c3656" stroke-width="6"/>`, lit));

/** A firework on the table with its number below. */
const firework = (suit, height, x, y, w, top = 5) => `<g class="suit-${suit}" style="color:var(--glow)"><g style="filter:drop-shadow(0 0 5px var(--glow))">${put(burstSVG(suit, height, top), x, y, w)}</g></g>`;
const height = (suit, n, x, y) => `<g class="suit-${suit}" style="color:var(--glow)">${put(symbolSVG(suit), x - 13, y, 22)}${type(x + 13, y, 30, n, 'var(--text)')}</g>`;

const hintButton = (suit, x, y, r) => `<g class="suit-${suit}" style="color:var(--ink)"><circle cx="${x}" cy="${y + 3}" r="${r}" fill="#000" opacity=".4"/><circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--suit)"/>${put(symbolSVG(suit), x, y, r * 1.1)}</g>`;
const numberButton = (n, x, y, r) => `<circle cx="${x}" cy="${y + 3}" r="${r}" fill="#000" opacity=".4"/><circle cx="${x}" cy="${y}" r="${r}" stroke-width="2" stroke="#b6b2aa" style="fill:var(--surface-2)"/>${type(x, y, r, n, 'var(--text)')}`;
const button = (text, x, y, w, main) => `<rect x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="9" stroke-width="1.500" style="${main
  ? 'fill:color-mix(in srgb, var(--accent) 15%, var(--bg));stroke:color-mix(in srgb, var(--accent) 62%, var(--bg))' : 'fill:var(--surface);stroke:var(--line)'}"/>`
  + `<text x="${x}" y="${y + 6.500}" text-anchor="middle" font-size="19" font-weight="600" style="font-family:var(--font-body);fill:var(--${main ? 'accent' : 'text'})">${text}</text>`;

const option = (x, y, text, tone) => `<text x="${x}" y="${y + 6.500}" text-anchor="middle" font-size="19" font-weight="600" style="font-family:var(--font-body);fill:var(--${tone})">${text}</text>`;

/** The score as it stands on the table. */
const score = (now, max, x, y, size) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" style="font-family:var(--font-display);fill:var(--text)"><tspan style="fill:var(--accent)">${now}</tspan><tspan font-size="${size * .66}" font-weight="600"> of </tspan>${max}</text>`;

/** A box of the tracker: solid once its card is used. */
const box = (x, y, size, used, n = '') => (used ? `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="6" style="fill:var(--suit)"/>` : `<rect x="${x + 1}" y="${y + 1}" width="${size - 2}" height="${size - 2}" rx="5" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width="2"/>`)
  + (n && type(x + size / 2, y + size / 2, size * .62, n, used ? 'var(--ink)' : '#8f97b3'));
/** The tracker of one colour: a box per card, filled from the top. `used` maps a number to how many of its cards are. */
const tally = (suit, used, x, y, size) => `<g class="suit-${suit}">${RANKS.map((r, i) => row(COPIES[r], (k) => box(x + i * (size + 5), y + k * (size + 5), size, k < used[r], r))).join('')}</g>`;

/** The table by night. */
const scene = (body) => picture(`<radialGradient id="hb-night" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#2a365a"/><stop offset="1" stop-color="#151a29"/></radialGradient><rect width="480" height="270" fill="url(#hb-night)"/>${body}`, '#151a29');

/**
 * Short loops: step 1, 2, 3 … of a picture appears one after the other, everything stays a while, then it starts again.
 * Without motion all steps are simply there.
 */
const step = (i, body) => `<g class="hb-step-${i}">${body}</g>`;
/** The first card of a hand comes in from the left. */
const joins = (i, body) => (i ? body : `<g class="hb-joins">${body}</g>`);
const STEPS = `<style>@media (prefers-reduced-motion: no-preference) {${row(5, (i) => `.hb-step-${i + 1}, .hb-steps .hb-ring:nth-child(${i + 1}) { animation: hb-step-${i + 1} 6s infinite; }`)} .hb-joins { animation: hb-joins 5s var(--ease) infinite; }}
${row(5, (i) => `@keyframes hb-step-${i + 1} { 0%, ${4 + i * 9}% { opacity: .1; } ${8 + i * 9}%, 95% { opacity: 1; } to { opacity: .1; } }`)}
@keyframes hb-joins { 0%, 12% { transform: translateX(-90px); } 24%, to { transform: none; } }</style>`;

/** One of the others: their name on a paper lantern in their colour. */
const sign = (name, seat, x, y) => `<path d="M${x - 38} ${y - 17}q-10 17 0 34h76q10-17 0-34z" style="fill:var(--p${seat}, ${seat === 1 ? '#41cdbb' : '#6db3ff'})"/><path d="M${x - 38} ${y - 18}h76M${x - 38} ${y + 18}h76" stroke="#2b1a12" stroke-width="5"/>${type(x, y, 18, name, '#0d1420')}`;
/** The two answers to a chosen card: its colour or its number. */
const answer = (what, x, y) => `<g ${what > 0 ? '' : `class="suit-${what}"`} style="color:${what > 0 ? 'var(--text)' : 'var(--ink)'}"><rect x="${x - 60}" y="${y - 23}" width="120" height="46" rx="10" style="fill:${what > 0 ? 'var(--surface-2)' : 'var(--suit)'}"/>${what > 0 ? type(x, y, 28, what) : put(symbolSVG(what), x, y, 28)}</g>`;

const eye = (x, y, open) => `<g transform="translate(${x} ${y})" fill="none" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round" stroke="#f4ead6"><path d="M-34 0Q0-33 34 0Q0 33-34 0Z"/><circle r="9.500" fill="#f4ead6"/>${open ? '' : '<path d="M-27 25L27-25" stroke="#151a29" stroke-width="15"/><path d="M-27 25L27-25" stroke="#ff6b5e" stroke-width="7"/>'}</g>`;
const lantern = (x, y, w, lit = true) => put(lanternSVG(lit), x, y, w);
const fuse = (x, y, w, whole) => put(fuseSVG(whole), x, y, w);
const rule = (x) => `<path d="M${x} 26V244" stroke="#fff" opacity=".1" stroke-width="2"/>`;

// ---------------------------------------------------------------- the pages

const HAND = [['red', 4], ['yellow', 1], ['blue', 3], ['yellow', 3], ['green', 2]];
const THEIRS = [[['white', 2], ['blue', 4], ['red', 1], ['green', 3], ['blue', 1]], [['green', 1], ['red', 5], ['yellow', 3], ['white', 1], ['yellow', 2]]];

export default [
  {
    title: 'Build five fireworks',
    text: 'You are one team. Build a firework in every colour, card by card, in order from 1 to 5.',
    art: () => scene(STEPS + row(5, (i) => step(i + 1, face('green', i + 1, 66 + i * 72, 16, 60))) + arrow(240, 112, 240, 142)
      + row(5, (i) => `<g ${SUITS[i] === 'green' ? 'class="hb-steps"' : ''}>${firework(SUITS[i], 5, 52 + i * 94, 204, 92)}</g>`)),
  },
  {
    title: 'Your hand is hidden',
    text: 'You see your partner\'s cards but never your own. New cards always join on the left.',
    art: () => scene(STEPS + label(24, 27, 'Partner\'s hand', { anchor: 'start' }) + HAND.map(([suit, rank], i) => joins(i, face(suit, rank, 24 + i * 70, 37, 60))).join('') + eye(424, 79, true)
      + label(24, 157, 'Your hand', { anchor: 'start' }) + row(5, (i) => joins(i, back(24 + i * 70, 167, 60))) + eye(424, 209, false)),
  },
  {
    title: 'One move a turn',
    text: 'A hint costs one of your 8 shared clues. A discard brings one back, so with all 8 you cannot discard.',
    art: () => scene(rule(160) + rule(320)
      + ['red', 'yellow'].map((suit, i) => hintButton(suit, 52 + i * 56, 41, 23) + numberButton(i + 1, 52 + i * 56, 93, 23)).join('') + label(80, 146, 'Hint')
      + back(208, 22, 64) + button('Play', 240, 139, 84, true)
      + back(368, 22, 64) + button('Discard', 400, 139, 84)
      + lantern(38, 212, 36, false) + label(100, 219, '−1 clue', { size: 22 })
      + firework('blue', 5, 240, 212, 84)
      + lantern(358, 212, 36) + label(420, 219, '+1 clue', { size: 22 })),
  },
  {
    title: 'Give a hint',
    text: 'Choose one colour or one number. It marks every matching card in your partner\'s hand, and at least one has to match.',
    art: () => scene(label(20, 60, 'You see', { anchor: 'start' }) + label(20, 222, 'They see', { anchor: 'start' })
      + HAND.map(([suit, rank], i) => face(suit, rank, 116 + i * 70, 12, 60)).join('')
      + hintButton('yellow', 286, 135, 28) + pointer(300, 146)
      + [216, 356].map((x) => `<g class="suit-yellow" style="color:var(--glow)">${put(symbolSVG('yellow'), x, 113, 21)}</g>`).join('')
      + HAND.map(([suit], i) => back(116 + i * 70, 174, 60, suit === 'yellow' ? suit : '', suit === 'yellow')).join('')),
  },
  {
    title: 'Play the next number',
    text: 'A card that continues its colour makes the firework grow. The 5 completes it and brings one clue back.',
    art: () => scene(firework('blue', 2, 88, 112, 134) + height('blue', 2, 88, 214)
      + face('blue', 3, 198, 38, 84) + button('Play', 240, 184, 84, true) + pointer(266, 190)
      + arrow(294, 112, 328, 112) + firework('blue', 3, 400, 112, 134) + height('blue', 3, 400, 214)),
  },
  {
    title: 'Misplays burn fuses',
    text: 'A card that does not fit is discarded and burns a fuse. The third one ends the game, unless the lobby option says No limit.',
    art: () => scene(firework('red', 1, 74, 76, 112) + height('red', 1, 74, 151)
      + face('red', 4, 150, 22, 78) + cross(189, 151)
      + arrow(246, 78, 292, 78) + fuse(332, 78, 46, true) + fuse(384, 78, 46, true) + fuse(436, 78, 46, false)
      + '<path d="M0 184H480V270H0z" opacity=".3"/>' + label(100, 234, 'Fuses')
      + '<rect x="142" y="205" width="268" height="44" rx="12" style="fill:var(--bg);stroke:var(--line)"/><rect x="292" y="209" width="114" height="36" rx="9" style="fill:var(--surface-2)"/><path d="M299 243.500H399" stroke="#ffc65c" stroke-width="3" stroke-linecap="round"/>'
      + option(216, 227, '3 (standard)', 'muted') + option(349, 226, 'No limit', 'text') + pointer(391, 233)),
  },
  {
    title: 'Cards can run out',
    text: 'Each colour has three 1s, one 5 and two of each other number. Lose every copy of a card and the best score drops.',
    art: () => scene(tally('yellow', { 1: 2, 2: 1, 5: 1 }, 24, 30, 38)
      + face('yellow', 5, 283, 22, 60) + button('Discard', 313, 128, 82) + pointer(333, 134) + arrow(274, 49, 246, 49)
      + score(2, 25, 418, 54, 28) + arrow(418, 68, 418, 98) + score(2, 24, 418, 138, 35)
      + '<path d="M0 190H480V270H0z" opacity=".3"/>' + `<g class="suit-yellow">${box(38, 218, 24, true)}${box(286, 218, 24, false)}</g>` + label(72, 237, 'Played or discarded', { anchor: 'start' }) + label(320, 237, 'Still to come', { anchor: 'start' })),
  },
  {
    title: 'Two: no final round',
    text: 'An empty deck does not end the game. You play on until you reach the best score still possible.',
    art: () => scene('<rect x="20" y="64" width="72" height="101" rx="9" fill="none" stroke="#7c8ab8" stroke-width="3" stroke-dasharray="8 7"/>' + label(56, 200, '0 cards')
      + row(3, (i) => back(114 + i * 66, 64, 60) + button('Play', 144 + i * 66, 176, 60, true)) + arrow(316, 112, 340, 112)
      + score(24, 24, 411, 122, 31) + tick(411, 172, 1.5)),
  },
  {
    title: 'Three or four players',
    text: 'Choose a card, then tell its owner the colour or the number. Once the last card is drawn, everybody has one more turn.',
    art: () => scene(row(2, (r) => sign(['Ben', 'Cem'][r], r + 1, 62, 50 + r * 86) + THEIRS[r].map(([suit, rank], i) => face(suit, rank, 122 + i * 62, 14 + r * 86 - (r && i === 2 ? 4 : 0), 52, r === 1 && i === 2)).join(''))
      + answer('yellow', 180, 226) + answer(3, 316, 226) + pointer(278, 158)),
  },
];
