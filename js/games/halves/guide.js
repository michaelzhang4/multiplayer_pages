// The pages of "How to play", drawn with the game's own animals and signs. Numbers and words come from the rules.
import { arrow, label, picture, pointer } from '../../core/guide-art.js';
import { CHICK_SVG, animalSVG } from '../_animals/animals.js';
import { whatWords, whenWords } from './about.js';
import { LIMIT } from './fight.js';
import { BODIES, HEADS } from './halves.js';
import { FIGHTS, HEARTS, STOP_MS } from './logic.js';
import { SIGNS, halfSVG } from './pieces.js';

const PAPER = '#fbf3e2', INK = '#241d33', LIT = '#ffd15c', SHADE = '#dccdab', SKY = '#2c2354';
const each = (list, draw) => list.map(draw).join('');

// ---------------------------------------------------------------- pieces

const put = (svg, x, y, w, h) => svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
/** An animal, `w` wide. Ours look to the right and show whose halves they are. */
const beast = (head, body, x, y, w, ours = true) => put(animalSVG(head, body, { owners: ours ? [0, 1] : [null, null], flip: ours }), x, y, w, w * 300 / 520);
const half = (kind, id, x, y, w, flip = true) => put(halfSVG(kind, id, kind === 'heads' ? 0 : 1, flip), x, y, w, w * 282 / 270);
/** Attack or health, with its middle at x, y. */
const num = (kind, n, x, y, s = 42) => put(SIGNS[kind], x - s / 2, y - s / 2, s, s) + label(x, y + s * 0.19, n, { size: s * 0.52, color: '#fff' });
const card = (x, y, w, h, fill = PAPER, edge = INK, thick = 3) => `<rect x="${x}" y="${y + 4}" width="${w}" height="${h}" rx="13" fill="${SHADE}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="${fill}" stroke="${edge}" stroke-width="${thick}"/>`;
const ink = (x, y, text, { size = 20, weight = 700, anchor = 'start' } = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${INK}" style="font-family:var(--font-ui, system-ui)">${text}</text>`;
/** How often it may still react, on the edge of its card. */
const pips = (x, y, used) => `<rect x="${x - 30}" y="${y - 10}" width="60" height="20" rx="10" fill="${INK}"/>${each([...Array(LIMIT).keys()], (i) => `<circle cx="${x - 17 + i * 17}" cy="${y}" r="5.500" fill="${i < used ? 'none' : LIT}" stroke="${i < used ? '#8d84a0' : LIT}" stroke-width="2"/>`)}`;
const hill = '<path d="M0 206C130 184 330 190 480 212V270H0Z" fill="#21514f"/><path d="M0 206C130 184 330 190 480 212" fill="none" stroke="#4b9080" stroke-width="3"/>';
const scene = (body) => picture(hill + body, SKY);

// ---------------------------------------------------------------- pages

const animals = () => scene(`${card(14, 14, 250, 108)}${half('heads', 'hedgehog', 22, 22, 84)}${num('hp', HEADS.hedgehog.hp[0], 38, 100, 36)}${ink(110, 74, whenWords('hedgehog'), { size: 19 })}
  ${card(14, 142, 250, 108)}${half('bodies', 'hen', 22, 150, 84)}${num('atk', BODIES.hen.atk[0], 38, 228, 36)}${ink(110, 190, 'a 1/1 chick', { size: 19, weight: 500 })}${ink(110, 216, 'steps in front', { size: 19, weight: 500 })}
  ${arrow(270, 70, 316, 104, { bend: 0.15 })}${arrow(270, 198, 316, 168, { bend: -0.15 })}
  ${beast('hedgehog', 'hen', 300, 88, 170)}${num('atk', BODIES.hen.atk[0], 330, 192)}${num('hp', HEADS.hedgehog.hp[0], 440, 192)}`);

const swapping = () => scene(`${beast('hedgehog', 'porcupine', 22, 84, 200)}${beast('vulture', 'hen', 258, 84, 200)}
  ${arrow(74, 80, 300, 80, { bend: 0.26, color: 'var(--p1)' })}${arrow(300, 212, 74, 212, { bend: 0.16, color: 'var(--p1)' })}${pointer(322, 146)}`);

const fighting = () => scene(`${beast('hedgehog', 'hen', 16, 58, 166)}${beast('cat', 'crocodile', 298, 58, 166, false)}${put(CHICK_SVG, 200, 88, 66, 66)}
  ${label(98, 46, `−${BODIES.crocodile.atk[0]}`, { size: 34, color: '#fff' })}${label(382, 46, `−${BODIES.hen.atk[0]}`, { size: 34, color: '#fff' })}
  ${num('atk', BODIES.hen.atk[0], 36, 156, 38)}${num('hp', HEADS.hedgehog.hp[0] - BODIES.crocodile.atk[0], 158, 156, 38)}${num('hp', HEADS.cat.hp[0] - BODIES.hen.atk[0], 322, 156, 38)}${num('atk', BODIES.crocodile.atk[0], 444, 156, 38)}
  ${card(14, 184, 262, 72, PAPER, LIT, 5)}<rect x="24" y="194" width="242" height="28" rx="6" fill="${LIT}"/>${ink(32, 214.5, whenWords('hedgehog'), { size: 19 })}${ink(32, 243, whatWords('hen'), { size: 19, weight: 500 })}${pips(97, 183, 1)}
  ${arrow(240, 182, 234, 158)}`);

const stopping = () => scene(`${card(186, 12, 108, 58, LIT)}${ink(240, 55, STOP_MS / 1000, { size: 42, weight: 800, anchor: 'middle' })}
  ${beast('wolf', 'porcupine', 20, 104, 190)}${beast('shark', 'elephant', 262, 104, 190)}
  ${arrow(170, 104, 402, 104, { bend: 0.1, color: 'var(--p0)' })}${arrow(402, 216, 170, 216, { bend: 0.06, color: 'var(--p0)' })}
  ${each([92, 334], (x) => `<rect x="${x - 74}" y="232" width="148" height="28" rx="14" fill="${LIT}" stroke="${INK}" stroke-width="3"/>${ink(x, 252, 'Reacts at once', { size: 18.5, anchor: 'middle' })}`)}`);

const loot = () => scene(`${beast('owl', 'gecko', 152, 18, 176, false)}
  ${arrow(150, 74, 112, 74)}${arrow(330, 74, 368, 74)}${half('heads', 'owl', 18, 26, 90, false)}${half('bodies', 'gecko', 374, 26, 90, false)}
  ${card(48, 146, 384, 106)}${half('heads', 'owl', 64, 158, 80)}${label(164, 210, '+', { size: 34 })}${half('heads', 'owl', 182, 158, 80)}${arrow(274, 200, 314, 200)}${half('heads', 'owl', 318, 154, 88)}
  ${num('hp', HEADS.owl.hp[0], 76, 232, 34)}${num('hp', HEADS.owl.hp[0], 194, 232, 34)}${num('hp', HEADS.owl.hp[1], 332, 230, 40)}`);

const FACES = [['cat', 'hen'], ['wolf', 'skunk'], ['tortoise', 'lion'], ['possum', 'beaver'], ['rooster', 'monkey'], ['woodpecker', 'crocodile']];
const run = () => scene(`<path d="M58 42H362" stroke="${PAPER}" stroke-width="4" stroke-dasharray="1 9" stroke-linecap="round"/>
  ${each([...Array(FIGHTS - 1).keys()], (i) => `<circle cx="${52 + i * 74}" cy="42" r="23" fill="${i ? '#cfc3dc' : PAPER}" stroke="${INK}" stroke-width="3.500"/>${ink(52 + i * 74, 50, i + 1, { size: 24, weight: 800, anchor: 'middle' })}`)}
  <rect x="342" y="12" width="124" height="60" rx="30" fill="#e8b8a4" stroke="${INK}" stroke-width="3.500"/>${half('heads', 'shark', 348, 16, 50, false)}${ink(402, 50, 'Boss', { size: 23, weight: 800 })}
  ${each([...Array(HEARTS).keys()], (i) => put(SIGNS.heart, 356 + i * 34, 80, 28, 28))}
  ${each([0, 1, 2], (i) => `${card(18 + i * 152, 122, 140, 130, PAPER, ['var(--p0)', 'var(--p1)', INK][i], i < 2 ? 6 : 3)}${each([0, 1], (k) => beast(...FACES[i * 2 + k], 40 + i * 152, 130 + k * 58, 96, false))}`)}
  ${arrow(86, 116, 58, 74, { bend: 0.1, color: 'var(--p0)' })}${arrow(236, 116, 136, 74, { bend: 0.12, color: 'var(--p1)' })}`);

export default [
  { title: 'Two halves, one animal', text: 'One of you owns the heads, the other the bodies. A head brings health and says when, a body brings attack and says what.', art: animals },
  { title: 'Swap your halves', text: 'Before a fight you both move your own halves. Tap two animals, and your halves change places.', art: swapping },
  { title: 'The fight', text: 'The two animals in front hit each other at the same time. An animal reacts when its head says so, at most three times.', art: fighting },
  { title: 'The stop', text: `When your first animal falls, the fight stops for ${STOP_MS / 1000} seconds. Each of you may swap two halves, and a swapped animal reacts at once.`, art: stopping },
  { title: 'Keep the halves', text: 'From a beaten pack one of you takes a head, the other a body. Two alike become one stronger half.', art: loot },
  { title: 'Five fights', text: 'You each pick a pack, and you fight both. A lost fight costs one of your three hearts, and after four fights the boss waits.', art: run },
];
