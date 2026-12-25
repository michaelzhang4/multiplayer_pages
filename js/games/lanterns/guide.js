// "How to play" for Lantern Rush. The pictures are built from the table's own cards, and what they say about three cards
// is worked out from those cards, so an example cannot be wrong.
import { cross, label, picture, pointer, tick } from '../../core/guide-art.js';
import { createRng } from '../../core/rng.js';
import { cardSVG, lampSVG } from './art.js';
import { CARDS, COLOURS, LIGHTS, SHAPES, TABLE, face, findTrio, third } from './logic.js';

const COLOR = ['#ff7a66', '#41cdbb']; // the two players of the pictures
const row = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const inside = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '');

// ---------------------------------------------------------------- the pieces

/** A card by what it shows: '2 box blue lit'. */
const card = (text) => { const [count, shape, colour, light] = text.split(' '); return count - 1 + 3 * SHAPES.indexOf(shape) + 9 * COLOURS.indexOf(colour) + 27 * LIGHTS.indexOf(light); };
const cards = (...texts) => texts.map(card);

const H = 88; // a card is drawn 120 × 88 and scaled to `w`; x, y is its top left corner
const slab = (fill, y = 0, h = H) => `<rect y="${y}" width="120" height="${h}" rx="11" fill="${fill}"/>`;
function put(id, x, y, w, { by = '', dim = false } = {}) {
  const { count, colour, light } = face(id), top = by ? '#46527a' : '#2c3551';
  return `<g transform="translate(${x} ${y}) scale(${w / 120})"${dim ? ' opacity=".45"' : ''}>${by ? `<rect x="-3" y="-3" width="126" height="${H + 6}" rx="14" fill="${by}"/>` : ''}${slab('#1d2335')}${slab('#525b78', 0, H - 3)}${slab(top, 2, H - 5)}
    ${light === 'lit' ? slab(`url(#lr-lit-${colour}-${count})`, 2, H - 5) : ''}<g transform="translate(0 4)">${inside(cardSVG(id))}</g></g>`;
}

const LIGHT = { gold: '#ffa834', blue: '#3488ff', rose: '#fa4274' }, WIDE = { 1: .38, 2: .52, 3: .74 };
/** The night the cards lie in, and the light for those that are lit. */
function scene(body) {
  const lit = [...new Set(body.match(/lr-lit-\w+-\d/g))].map((id) => {
    const [, , colour, count] = id.split('-');
    return `<radialGradient id="${id}" cx="0" cy="0" r="1" gradientTransform="translate(.5 .5) scale(${WIDE[count]} .62)"><stop stop-color="${LIGHT[colour]}" stop-opacity=".5"/><stop offset="1" stop-color="${LIGHT[colour]}" stop-opacity="0"/></radialGradient>`;
  });
  return picture(`<style>@media (min-width: 900px) { .lr-guide .fine { display: block; } }</style><radialGradient id="lr-night" cx=".5" cy=".46" r=".64"><stop stop-color="#263050"/><stop offset="1" stop-color="#121622"/></radialGradient>${lit.join('')}<rect width="480" height="270" fill="url(#lr-night)"/><g class="lr-guide">${body}</g>`, '#121622');
}

/** Three cards in a row, and for each of the four things whether they are all the same or all different. */
const SIGNS = [['Number', 'count'], ['Shape', 'shape'], ['Colour', 'colour'], ['Light', 'light']];
function compare(three) {
  return three.map((id, i) => put(id, 30 + i * 144, 26, 132)).join('') + SIGNS.map(([name, key], i) => {
    const kinds = new Set(three.map((id) => face(id)[key])).size, x = 66 + i * 116;
    return (kinds === 2 ? cross : tick)(x, 166) + label(x, 212, name) + label(x, 238, ['the same', 'two and one', 'different'][kinds - 1], { size: 18, color: kinds === 2 ? '#ff8d80' : '#a9aec0' });
  }).join('');
}

/** A player's lantern, `w` wide with the middle of its paper at x, y. */
const lamp = (x, y, w, by) => `<g class="lr-lamp is-on" transform="translate(${x} ${y}) scale(${w / 38})" style="--by:${by}">${inside(lampSVG())}</g>`;
/** A cord from x1 to x2 with n lanterns on it. */
const cord = (x1, x2, y, n, by) => `<path d="M${x1} ${y}Q${(x1 + x2) / 2} ${y + 34} ${x2} ${y}" fill="none" stroke="#8a7a66" stroke-width="2.500"/>`
  + row(n, (i) => { const t = (i + .5) / n; return lamp(x1 + (x2 - x1) * t, y + 15.8 + 68 * t * (1 - t), 25, by); });
const tag = (x, y, text, by) => `<rect x="${x - 40}" y="${y - 14}" width="80" height="28" rx="14" fill="${by}"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="#12151d" style="font-family:var(--font-body)">${text}</text>`;

// ---------------------------------------------------------------- the pages

const FIRST = cards('1 ball gold lit', '2 star rose dark', '2 ball gold lit', '3 box blue striped', '3 ball gold lit', '1 star blue lit');
const COLUMNS = [
  ['Number', cards('1 ball gold lit', '2 ball gold lit', '3 ball gold lit')], ['Shape', cards('2 ball blue dark', '2 box blue dark', '2 star blue dark')],
  ['Colour', cards('1 box gold striped', '1 box blue striped', '1 box rose striped')], ['Light', cards('2 ball rose lit', '2 ball rose striped', '2 ball rose dark')],
];
const RACE = cards('1 star rose lit', '3 box blue dark', '2 ball gold striped', '2 star gold lit');
// Twelve cards without a trio, as they could really lie there, and three that bring one.
const NONE = [];
for (const id of createRng('guide').shuffle(Array.from({ length: CARDS }, (_, i) => i))) if (NONE.length < TABLE && !findTrio([...NONE, id])) NONE.push(id);
const MORE = [third(NONE[0], NONE[4]), third(NONE[7], NONE[11]), third(NONE[2], NONE[9])];

export default [
  {
    title: 'Find trios first',
    text: 'Three cards that belong together are a trio. Click all three before your partner does, and they are yours.',
    art: () => scene(FIRST.map((id, i) => put(id, 28 + (i % 3) * 146, 28 + Math.floor(i / 3) * 112, 132, { by: i % 2 ? '' : COLOR[0] })).join('') + pointer(264, 208)),
  },
  {
    title: 'Four things to compare',
    text: 'Number, shape, colour, and light: lit, striped or dark. No card is there twice.',
    art: () => scene(COLUMNS.map(([name, list], i) => label(66 + i * 116, 28, name) + list.map((id, k) => put(id, 17 + i * 116, 40 + k * 75, 98)).join('')).join('')),
  },
  {
    title: 'Same or different',
    text: 'Take the four things one by one. In a trio, each of them is either the same on all three cards or different on all three.',
    art: () => scene(compare(cards('1 ball gold lit', '2 ball gold striped', '3 ball gold dark'))),
  },
  {
    title: 'Everything may differ',
    text: 'Three cards do not have to look alike. Here all four things are different on every card, so this is a trio as well.',
    art: () => scene(compare(cards('1 star rose dark', '3 box gold striped', '2 ball blue lit'))),
  },
  {
    title: 'Two and one fails',
    text: 'If two cards agree and the third does not, it is not a trio. Here two are blue and one is gold.',
    art: () => scene(compare(cards('1 box blue lit', '2 box blue lit', '3 box gold lit'))),
  },
  {
    title: 'No turns',
    text: 'You both click whenever you want, and neither sees what the other has picked. The earlier third click gets the trio.',
    art: () => scene('<path d="M240 20V250" stroke="#fff" opacity=".1" stroke-width="2"/>' + ['You', 'Partner'].map((name, seat) => {
      const x = 22 + seat * 236;
      return tag(x + 100, 30, name, COLOR[seat]) + RACE.map((id, i) => put(id, x + (i % 2) * 104, 58 + Math.floor(i / 2) * 82, 96, { by: (seat ? i === 1 || i === 2 : i < 3) ? COLOR[seat] : '' })).join('');
    }).join('') + pointer(76, 174) + pointer(312, 92) + tick(122, 242, .9) + label(144, 249, 'First', { anchor: 'start' })),
  },
  {
    title: 'A wrong three',
    text: 'Three cards that do not match stay where they are, and you cannot click for 3 seconds. Your partner can.',
    art: () => scene(cards('2 star gold dark', '2 star blue dark', '1 star rose dark').map((id, i) => put(id, 30 + i * 144, 40, 132, { by: '#ff6f61' }) + cross(96 + i * 144, 40, .8)).join('')
      + '<rect x="30" y="176" width="420" height="12" rx="6" fill="#0d1018"/><rect x="30" y="176" width="262" height="12" rx="6" fill="#ff8a5c"/>' + `<g transform="translate(292 176) scale(1.700)"><path d="M.4-8.200C4.600-3 6-.4 6 3a6 6 0 0 1-12 0C-6 .6-4.800-1-3-2.800-2.600-1.400-2-.6-1.200-.4-1.800-3-1.200-6 .4-8.200Z" fill="#ffc65c"/></g>` + label(240, 232, '3 seconds', { size: 24 })),
  },
  {
    title: 'Three more cards',
    text: 'New cards fill the free places. When the table holds no trio, three more come by themselves.',
    art: () => scene(label(176, 38, 'No trio here') + NONE.map((id, i) => put(id, 20 + Math.floor(i / 3) * 80, 54 + (i % 3) * 65, 72)).join('') + label(410, 38, '+3', { size: 26, color: '#ffc65c' }) + MORE.map((id, i) => put(id, 374, 54 + i * 65, 72, { by: '#ffc65c' })).join('')),
  },
  {
    title: 'Most trios win',
    text: 'The game ends when the deck is used up and no trio is left. Every trio counts one, and the same number is a draw.',
    art: () => scene([[14, 'You'], [11, 'Partner']].map(([n, name], seat) => tag(66, 52 + seat * 122, name, COLOR[seat]) + label(66, 104 + seat * 122, n, { size: 42 }) + cord(124, 462, 34 + seat * 122, n, COLOR[seat])).join('')),
  },
];
