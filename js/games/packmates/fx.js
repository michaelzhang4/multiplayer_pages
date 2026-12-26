// What is seen for a moment in a fight: bursts, splashes, bites, numbers that rise. A small library of drawings (each about 100 × 100, with the same dark
// outline as the creatures) and a player that moves them on a canvas.
import { boxOf, settle, sketch } from './art/picture.js';
import { SIGNS, THINGS, TYPE_COLORS } from './art/things.js';
import { between, timed } from './tween.js';

const INK = '#1b1636', A = 'var(--a)', B = 'var(--b)', C = 'var(--c)', W = '#fff'; // light, main and dark tone of whoever uses it

// ---------------------------------------------------------------- the drawings

const o = (d, fill = B, w = 5) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const f = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const l = (d, color = INK, w = 5) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cord = (d, color, w) => l(d, INK, w + 8) + l(d, color, w);                    // a thick line with an outline
/** Thick strokes that melt into one shape: [x1, y1, x2, y2, width]. Two equal ends make a circle. */
const blob = (color, arms) => [[INK, 9], [color, 0]].map(([c, more]) => arms.map(([x, y, x2, y2, w]) => l(`M${x} ${y}L${x2} ${y2 + 0.01}`, c, w + more)).join('')).join('');
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

const rand = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const polar = (a, r) => `${(50 + Math.cos(a) * r).toFixed(1)} ${(50 + Math.sin(a) * r).toFixed(1)}`;
/** A star with uneven rays, as if drawn by hand. */
function jag(n, far, near, seed) {
  const r = rand(seed), all = [];
  for (let i = 0; i < 2 * n; i++) all.push(polar((i / n) * Math.PI - Math.PI / 2, i % 2 ? near * (0.85 + r() * 0.3) : far * (0.76 + r() * 0.24)));
  return `M${all.join('L')}Z`;
}
/** Tongues of fire around a middle, all leaning the same way. */
function curl(n, far, near, lean, seed) {
  const r = rand(seed), step = (Math.PI * 2) / n;
  let d = `M${polar(0, near)}`;
  for (let i = 0; i < n; i++) { const a = i * step, tip = far * (0.78 + r() * 0.22); d += `Q${polar(a + step * 0.1, tip * 0.8)} ${polar(a + step * (0.5 + lean), tip)}Q${polar(a + step * (0.75 + lean * 0.4), tip * 0.66)} ${polar(a + step, near)}`; }
  return `${d}Z`;
}
const arms = (n, far, w, seed) => { const r = rand(seed); return Array.from({ length: n }, (_, i) => { const a = ((i + r() * 0.5) / n) * Math.PI * 2, q = far * (0.6 + r() * 0.4), [x, y] = polar(a, q).split(' ').map(Number); return [50, 50, x, y, w * (0.6 + r() * 0.6)]; }); };

const FLAME = 'M50 5C60 23 83 38 81 62C79 82 66 95 50 95C33 95 20 82 19 62C18 50 27 43 32 31C37 39 41 41 43 39C46 29 44 18 50 5Z';
const DROP = 'M50 6C62 28 79 45 79 64C79 82 66 94 50 94C34 94 21 82 21 64C21 45 38 28 50 6Z';
const CROWN = 'M14 82C4 70 -2 56 -4 40C-4 32 4 30 6 38C10 50 18 58 25 62C22 48 20 34 23 18C25 9 34 10 33 19C33 32 39 44 46 52C46 38 48 22 56 8C61 1 69 6 65 14C59 28 60 42 63 52C68 42 78 32 90 28C98 26 100 34 94 38C84 46 88 68 84 82C70 94 28 94 14 82Z';
const JAW = 'M4 60C2 24 24 4 50 4S98 24 96 60Z';

/** name -> what is inside its box of 100 × 100 */
export const SHAPES = {
  pow: o(jag(12, 49, 30, 7), B, 4) + f(jag(12, 37, 22, 7), A) + f(jag(10, 24, 13, 5), W),
  flash: f(jag(9, 50, 17, 3), W),
  glow: null, // a soft light, see `stamp`
  ring: `<circle cx="50" cy="50" r="45" fill="none" stroke="${A}" stroke-width="6"/>`,
  wave: l('M8 62A48 48 0 0 1 92 62', INK, 15) + l('M8 62A48 48 0 0 1 92 62', A, 8),   // of a sound
  twinkle: o('M50 4Q55 45 96 50Q55 55 50 96Q45 55 4 50Q45 45 50 4Z', A, 5),
  puff: blob(A, [[30, 60, 30, 60, 36], [52, 42, 52, 42, 46], [74, 60, 74, 60, 34], [50, 68, 52, 68, 30]]) + l('M36 44C38 34 46 30 54 31', W, 5),
  speed: f('M2 50L98 42V58Z', W),
  weed: l('M50 8C84 8 94 36 90 56C86 82 62 94 40 90C14 84 6 60 12 38C18 20 34 8 50 8Z', INK, 13) + l('M50 8C84 8 94 36 90 56C86 82 62 94 40 90C14 84 6 60 12 38C18 20 34 8 50 8Z', '#c99a5b', 6) + cord('M20 30C44 20 74 30 84 62M16 62C30 86 62 84 80 66M36 14C24 40 34 74 62 88M66 14C80 34 72 66 40 74M26 48C40 34 64 38 70 54C74 68 54 74 46 62', '#b07f45', 5),

  fireball: o(curl(9, 49, 27, 0.35, 5), B, 4) + f(curl(9, 38, 20, 0.35, 5), A) + f(curl(7, 23, 12, 0.3, 9), '#fffbe2'),
  flame: o(FLAME) + f('M51 44C57 55 67 61 66 73C65 84 58 90 50 90C42 90 35 84 34 74C34 66 41 62 44 55C47 59 49 58 51 44Z', A),
  splash: blob(B, [...arms(10, 42, 15, 4), [50, 50, 50, 50, 44]]) + dot(50, 50, 16, A) + dot(42, 42, 6, W),
  crown: o(CROWN) + f('M20 78C13 68 14 60 18 62C28 72 38 72 36 58C35 50 40 62 50 66C56 66 54 52 58 58C62 68 72 66 78 54C82 50 80 66 78 78C66 87 30 87 20 78Z', A) + o('M-2 14A6 6 0 1 0 -2 26A6 6 0 1 0 -2 14ZM40 -4A5 5 0 1 0 40 6A5 5 0 1 0 40 -4ZM84 4A7 7 0 1 0 84 18A7 7 0 1 0 84 4Z', B, 4),
  drop: o(DROP) + l('M34 62C34 73 40 80 48 81', A, 7),
  cut: o('M1 92C16 48 52 14 99 2C80 36 46 70 1 92Z', B, 4) + f('M14 80C30 48 56 24 86 12C70 38 44 62 14 80Z', W),
  leaf: o('M8 92C2 44 30 8 92 8C96 62 62 97 20 83Z') + l('M12 88C30 62 52 40 76 24M34 62L30 44M50 47L70 48', C, 5),
  bolt: o('M60 3L15 56H42L29 97L85 40H56L75 3Z') + f('M58 11L28 50H46L40 74L70 46H50L64 11Z', A),
  chip: o('M20 40L44 12L79 25L87 60L56 88L22 74Z') + f('M20 40L44 12L79 25L53 48Z', A) + f('M53 48L56 88L22 74L20 40Z', C, 'opacity=".45"'),
  chip2: o('M12 58L36 26L84 34L90 60L46 80Z') + f('M12 58L36 26L84 34L56 52Z', A),
  crack: f(jag(9, 50, 5, 11), INK) + f(jag(7, 25, 6, 8), W),
  swirl: cord('M92 52C90 24 62 6 36 15C10 25 5 56 22 74C38 90 66 84 71 64C75 48 60 36 47 43C39 48 41 58 49 60', A, 9),
  gust: cord('M6 60H62C88 60 90 26 67 24C52 23 47 38 57 44', A, 7) + cord('M16 82H78', A, 6),
  jaw: o(JAW, B) + f('M14 54C14 30 30 13 50 13C64 13 76 21 82 32C60 24 34 28 14 54Z', C, 'opacity=".55"') + o('M8 58L19 92L30 58ZM30 58L40 97L50 58ZM50 58L60 97L70 58ZM70 58L81 92L92 58Z', W, 4)
    + `<path d="M24 34L44 41L32 48Z M76 34L56 41L68 48Z" fill="#ffe26a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
  wisp: o('M50 95C20 95 8 70 22 48C30 36 34 26 28 5C50 13 59 30 56 45C64 40 67 32 64 23C87 40 93 62 82 79C76 90 64 95 50 95Z') + f('M50 86C32 86 26 70 36 58C42 66 50 64 52 54C64 62 72 74 64 82C60 85 56 86 50 86Z', A),

  shell: o('M8 70C6 34 26 12 50 12S94 34 92 70Z', B) + o('M50 28L66 38V56L50 66L34 56V38Z', A, 4) + l('M50 28V13M66 38L82 30M66 56L88 62M34 56L12 62M34 38L18 30', INK, 4) + o('M3 68H97V84C70 90 30 90 3 84Z', A),
  ice: f('M16 22L34 6H84L92 18V80L80 95H20L8 84V34Z', '#c9f3ff', 'opacity=".62"') + f('M16 22L34 6H84L68 22Z', W, 'opacity=".75"') + `<path d="M16 22L34 6H84L92 18V80L80 95H20L8 84V34Z" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>` + l('M20 40V66M29 34V44M74 80L82 70', W, 5),
  shard: o('M50 3L66 40L56 97L38 60Z', '#d7f6ff', 4) + f('M50 12L58 42L52 74Z', W),
  rocket: o('M36 96L42 66H58L64 96L50 84Z', '#ff9a3d', 4) + o('M34 68V34H66V68Z', B) + f('M34 44L66 34V46L34 56Z', A) + o('M28 36L50 5L72 36Z', C),
  ghost: o('M18 92V46L16 14L36 26C45 22 55 22 64 26L84 14L82 46V92L70 82L60 92L50 82L40 92L30 82Z', '#f4efff') + f('M38 44A6 8 0 1 0 38 60A6 8 0 1 0 38 44ZM62 44A6 8 0 1 0 62 60A6 8 0 1 0 62 44Z', INK) + l('M46 66Q50 70 54 66', INK, 4),
  note: o('M38 78A16 12 -20 1 1 34 60L34 14L84 5V66A16 12 -20 1 1 72 50V26L46 31V74Z', B, 5),
  moon: o('M66 6A46 46 0 1 0 94 72A38 38 0 0 1 66 6Z', '#fff0b3') + f('M34 38A7 7 0 1 0 34 52A7 7 0 1 0 34 38ZM44 68A5 5 0 1 0 44 78A5 5 0 1 0 44 68Z', '#e6c36a'),
  splat: blob('#2b1d5c', [...arms(9, 45, 17, 21), [50, 50, 50, 50, 46]]) + l('M38 42C40 36 46 34 50 34', '#7a68c8', 6),
  hook: `<circle cx="50" cy="10" r="9" fill="none" stroke="${INK}" stroke-width="13"/><circle cx="50" cy="10" r="9" fill="none" stroke="#e8ecf5" stroke-width="6"/>` + cord('M50 18V60C50 88 14 88 14 62', '#e8ecf5', 10) + o('M0 68L14 40L30 68Z', '#e8ecf5', 5),
  ash: o('M4 88C12 70 26 72 34 58C42 48 54 50 60 62C70 66 88 70 96 88Z', '#a79fb2') + f('M26 80C34 72 40 64 48 60C52 66 40 74 38 82Z', '#d6cfdd') + dot(66, 78, 4, '#ffb454') + dot(48, 80, 3, '#ff7a3d'),
  what: o('M30 34C28 10 74 6 74 34C74 52 54 50 54 68H40C40 46 56 48 56 35C56 26 46 26 45 36Z', '#ffd23f') + o('M47 78A8 8 0 1 0 47 94A8 8 0 1 0 47 78Z', '#ffd23f'),
  rays: Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6, w = i % 2 ? 0.085 : 0.13; return f(`M50 50L${polar(a - w, i % 2 ? 44 : 50)}L${polar(a + w, i % 2 ? 44 : 50)}Z`, A, `opacity="${i % 2 ? 0.45 : 0.6}"`); }).join(''),
  plaster: `<g transform="rotate(-32 50 50)">${o('M18 34H82C104 34 104 66 82 66H18C-4 66 -4 34 18 34Z', '#f7c79b', 7)}${f('M36 38H64V62H36Z', '#fff1de')}${[[44, 45], [56, 45], [44, 55], [56, 55]].map(([x, y]) => dot(x, y, 2.6, '#d99a68')).join('')}</g>`,
  star: o('M50 4L63 36L97 39L71 61L79 95L50 77L21 95L29 61L3 39L37 36Z', '#ffd23f', 7) + f('M50 20L57 42L44 48L34 46Z', W, 'opacity=".7"'),
  anger: cord('M16 40C30 40 38 34 38 18M62 18C62 34 70 40 86 40M86 62C70 62 62 70 62 84M38 84C38 70 30 62 16 62', '#ff3f5f', 9),
  sweat: o(DROP, '#9fe0ff'),
  seed: o('M50 10C70 10 78 30 78 50C78 74 66 90 50 90C34 90 22 74 22 50C22 30 30 10 50 10Z', A) + f('M36 34A8 8 0 1 0 36 50A8 8 0 1 0 36 34ZM58 54A6 6 0 1 0 58 66A6 6 0 1 0 58 54Z', C),
  feather: o('M12 92C14 60 30 20 82 6C92 40 74 74 34 80Z') + l('M10 94C28 66 46 44 66 26', W, 5),
  rain: l('M56 6L44 94', INK, 15) + l('M56 6L44 94', '#8fd4ff', 8),
  steam: blob('#f2ecf7', [[30, 58, 30, 58, 30], [52, 46, 52, 46, 38], [72, 60, 72, 60, 26]]),
  hoof: o('M22 80C10 50 22 14 44 12L46 82ZM78 80C90 50 78 14 56 12L54 82Z', C),
  ember: o('M50 16L74 50L50 84L26 50Z', A, 6),
  shield: o('M50 5L90 19V50C90 75 71 89 50 97C29 89 10 75 10 50V19Z', B, 7) + f('M50 15L81 26V50C81 69 67 81 50 88Z', A) + l('M26 34V52', W, 7),
  bush: blob('#2f8f4a', [[26, 72, 74, 72, 40], [30, 50, 30, 50, 36], [68, 48, 68, 48, 38], [50, 34, 50, 34, 40]]) + l('M22 60C24 52 30 48 36 48M56 28C62 24 70 26 72 32', '#8fe07a', 6) + `<ellipse cx="40" cy="62" rx="7" ry="9" fill="#fff6c8"/><ellipse cx="62" cy="62" rx="7" ry="9" fill="#fff6c8"/><circle cx="42" cy="63" r="4" fill="${INK}"/><circle cx="64" cy="63" r="4" fill="${INK}"/>`,
  petal: o('M50 6C84 26 84 74 50 94C16 74 16 26 50 6Z', A),
  aim: l('M50 6A44 44 0 1 1 49.900 6Z', INK, 13) + l('M50 6A44 44 0 1 1 49.900 6Z', A, 6) + cord('M50 2V22M50 78V98M2 50H22M78 50H98', A, 6),
  claws: ['M20 12C34 36 36 64 24 92C24 64 22 38 20 12Z', 'M46 6C62 34 64 66 50 96C52 64 50 36 46 6Z', 'M74 12C88 36 90 64 78 92C78 64 76 38 74 12Z'].map((d) => o(d, A, 5)).join(''),
  lantern: cord('M50 4V20', '#caa45c', 4) + o('M30 24H70L78 38V78L68 92H32L22 78V38Z', '#ffe07a') + f('M38 40H62V78H38Z', W, 'opacity=".75"') + o('M26 18H74V28H26ZM28 86H72V95H28Z', '#8b6d3a', 4),
  log: o('M20 31H71L97 46V54L71 69H20Z', '#b9773f') + f('M69 31L97 46V54L69 69C77 58 77 42 69 31Z', '#f3cf96') + l('M34 42H56M48 58H66', '#85502a', 5) + `<ellipse cx="20" cy="50" rx="12" ry="19" fill="#f3cf96" stroke="${INK}" stroke-width="5"/>` + l('M20 41C25 44 25 56 20 59', '#b9773f', 4), // a beaver has been at it
  hound: o('M23 36C18 22 25 9 37 2C40 13 45 19 52 24C64 25 73 31 80 38C89 37 98 42 96 51C94 59 79 59 64 60L83 70C87 81 74 88 59 86C43 86 31 81 23 71C18 78 10 81 1 80C8 73 11 67 10 60C6 59 2 55 0 48C6 50 11 48 13 43C10 37 9 30 12 22C15 30 18 34 23 36Z')
    + f('M34 16C36 26 41 31 50 33C60 34 68 39 74 45C64 50 54 48 46 54C40 60 42 70 50 77C36 74 27 64 28 50C29 40 32 28 34 16Z', A) + f('M71 58L76 68L81 57ZM85 56L88 64L92 54Z', W) + f('M66 63L69 54L74 67Z', W) + `<ellipse cx="59" cy="39" rx="5" ry="6" fill="${W}"/>` + dot(61, 40, 3.4, INK) + o('M88 40A5 4 0 1 0 98 44A5 4 0 1 0 88 40Z', INK, 2) + l('M50 31L64 34', INK, 4),
  mane: [[1, B, `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`], [0.76, A, '']].map(([k, color, line]) => `<g transform="translate(42 50) scale(${k}) translate(-42 -50)">${f('M56 5C45 -4 32 -3 24 6C18 -1 8 -3 0 3C8 9 11 16 10 25C2 23 -6 28 -9 38C-1 37 4 41 5 49C-3 54 -8 64 -8 75C-1 69 6 69 11 73C9 84 13 95 24 101C24 93 28 89 33 90C40 98 51 98 60 91C71 83 76 68 76 50C76 29 69 13 56 5Z', color, line)}</g>`).join(''), // all of it flies backwards, and whoever it belongs to looks out at the front
  cone: o(jag(15, 50, 43, 9), C, 4) + f('M50 12A38 38 0 1 0 50.100 12Z', B) + [[50, 24], [32, 33], [68, 33], [22, 50], [50, 44], [78, 50], [35, 57], [65, 57], [50, 70]].map(([x, y]) => o(`M${x - 11} ${y - 7}C${x - 11} ${y + 8} ${x - 4} ${y + 13} ${x} ${y + 15}C${x + 4} ${y + 13} ${x + 11} ${y + 8} ${x + 11} ${y - 7}Z`, A, 3)).join(''), // rolled up, nothing but scales
  floe: o('M11 32L38 7L80 12L95 42L86 82L48 95L13 78L5 52Z', '#c9f3ff') + f('M11 32L38 7L80 12L54 36Z', W) + l('M54 36L48 93M54 36L93 43M22 54L34 62', '#7fcdec', 5),
  flag: l('M24 6V96', INK, 14) + l('M24 8V94', '#d9a25c', 6) + o('M28 9C46 1 60 20 95 11C88 25 90 38 97 51C64 60 48 41 28 51Z', B) + f('M60 16C66 23 73 27 72 35C71 43 66 46 60 46C54 46 49 42 49 36C49 30 54 27 56 22C57 26 59 24 60 16Z', A),
  parasol: o('M3 66C2 30 24 7 50 7S98 30 97 66C90 56 80 56 73 66C67 55 57 55 50 66C43 55 33 55 27 66C20 56 10 56 3 66Z', B) + l('M50 10V60M49 10C36 22 28 40 27 61M51 10C64 22 72 40 73 61', C, 4) + f('M18 38C22 26 30 19 38 16C32 24 28 32 26 42Z', A),
  bomb: cord('M64 26C70 14 82 12 88 18', '#e8dcc4', 5) + o('M46 26A36 36 0 1 0 46.100 26Z', '#3b3350') + o('M50 18H68V32H46Z', '#6f6690', 4) + l('M24 52C27 42 34 37 42 36', '#9d93bd', 6) + o(jag(7, 15, 7, 5).replace(/([ML])([\d.]+) ([\d.]+)/g, (_, c, x, y) => `${c}${(+x + 40).toFixed(1)} ${(+y - 32).toFixed(1)}`), '#ffd23f', 3),
};
/** These are pulled as long or as high as they have to be: name -> [box, what is inside]. All others keep their shape. */
const LONG = {
  spear: ['0 0 400 100', o('M4 38H300V62H4Z', '#c98a4b', 7) + o('M288 10L396 50L288 90L312 50Z', '#e8ecf5', 7)],
  zig: ['0 0 300 100', cord('M4 50L52 18L78 74L132 26L160 82L212 22L240 70L296 50', A, 9)],
  strike: ['0 0 50 100', o('M20 -4L8 42H20L10 72H22L25 101L42 56H30L42 30H30L36 -4Z', A, 2.5) + f('M25 -2L15 38H26L20 66H28L30 40H36L28 26Z', W)],
  thread: ['0 0 10 100', f('M0 0H10V100H0Z', INK) + f('M3 0H7V100H3Z', W)],
  beam: ['0 0 300 100', f('M0 47L300 0V100L0 53Z', '#fff3b0', 'opacity=".6"') + f('M0 49L300 24V76L0 51Z', W, 'opacity=".55"')],
  pool: ['0 0 300 100', `<ellipse cx="150" cy="50" rx="148" ry="48" fill="#1c1038"/><ellipse cx="150" cy="50" rx="112" ry="30" fill="#372166"/>`],
  cloud: ['0 0 200 100', blob('#6d6891', [[34, 66, 166, 66, 44], [62, 44, 62, 44, 48], [108, 34, 108, 34, 56], [146, 50, 146, 50, 40]]) + l('M92 22C102 12 118 12 128 20', '#a29dc4', 7)],
  eyes: ['0 0 200 100', '<ellipse cx="55" cy="50" rx="30" ry="40" fill="#fff6c8"/><ellipse cx="145" cy="50" rx="30" ry="40" fill="#fff6c8"/><circle cx="60" cy="54" r="15" fill="#1c1038"/><circle cx="150" cy="54" r="15" fill="#1c1038"/>'],
  blaze: ['1 1 8 8', f('M0 0H10V10H0Z', '#fffbe0')],
  fan: ['-44 0 188 100', [-75, 75, -50, 50, -25, 25, 0].map((a) => `<g transform="rotate(${a} 50 94)">${o('M50 94C39 66 33 44 36 24C39 4 61 4 64 24C67 44 61 66 50 94Z', '#6ff3ea', 4)}${f('M50 91C43 72 38 56 37 41C43 49 57 49 63 41C62 56 57 72 50 91Z', '#7d62ee')}${dot(50, 25, 11, '#e9fdff')}${dot(50, 25, 9, '#233484')}${f('M50 17Q51 24 58 25Q51 26 50 33Q49 26 42 25Q49 24 50 17Z', W)}</g>`).join('')],
  tongue: ['0 0 300 100', cord('M6 50H262', '#ff86a8', 26) + o('M262 22A28 28 0 1 1 261.900 22Z', '#ff86a8', 9) + l('M252 40C256 34 264 32 270 34', '#ffd3de', 9)],
};
/** What a name stands for: its frame and the markup inside. Some things of the game go along as they are: `heart`, `sword`, and every relic and food by its name. */
function markup(name) {
  if (LONG[name]) return [LONG[name][0].split(' ').map(Number), LONG[name][1]];
  if (SHAPES[name]) return [[0, 0, 100, 100], SHAPES[name]];
  const svg = name === 'heart' ? SIGNS.health : name === 'sword' ? SIGNS.attack : THINGS[name] ?? SIGNS[name] ?? '';
  return [boxOf(svg), svg];
}

export const TONES = { ...TYPE_COLORS, plain: ['#fff6d8', '#ffc94a', '#c98a24'], dust: ['#efe2cf', '#d8c4a8', '#a88f72'], smoke: ['#b9aec4', '#8d819b', '#5d526c'], heal: ['#d8ffd0', '#66d67a', '#2c9a55'], ash: ['#d6cfdd', '#a79fb2', '#766c84'] };
const OUT = 'cubic-bezier(.15, .75, .35, 1)', IN = 'cubic-bezier(.55, .05, .85, .4)', BACK = 'cubic-bezier(.3, 1.7, .5, 1)';
export const EASE = { OUT, IN, BACK };

// ---------------------------------------------------------------- every drawing is painted once, in the colours of whoever uses it

const SIZES = [32, 64, 128, 256, 384, 512, 1024], EDGE = 0.12; // EDGE: an outline or a drop may reach a little beyond the frame
const stamps = new Map(), labels = new Map();
let awake = false;    // has the browser seen all of this once?
let rehearsal = null; // the pictures that are missing for what is only rehearsed: [() => paints it]
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
/** What was used last stays longest, and all of them together have `most` pixels. */
function keep(map, key, make, most) {
  const t = performance.now(), heavy = ({ c }) => c.width * c.height;
  let it = map.get(key);
  if (it) map.delete(key);
  else {
    it = make();
    if (!it) return null;
    let sum = heavy(it);
    for (const x of map.values()) sum += heavy(x);
    for (const [name, x] of map) {
      if (sum <= most) break;
      map.delete(name); sum -= heavy(x);
      if (t - x.used > 8000) x.c.width = x.c.height = 0; // its memory is free at once. A younger one may still be flying
    }
  }
  it.used = t;
  map.set(key, it);
  return it;
}
/** A drawing as pixels: { c }. `need`: about so many of them for its longer side. */
function stamp(name, tone, need) {
  const px = name === 'glow' ? 128 : name === 'blaze' ? 32 : SIZES.find((s) => s >= need * 0.8) ?? 1024, side = Math.min(px, LONG[name] ? 1024 : 512);
  return keep(stamps, `${name}|${tone}|${side}`, () => {
    if (rehearsal) return rehearsal.push(() => settle(stamp(name, tone, need).c)) && null;
    const [[x, y, w, h], inside] = name === 'glow' ? [[0, 0, 100, 100], ''] : markup(name), k = side / Math.max(w, h), [a, b, c] = TONES[tone] ?? TONES.plain, it = canvas(w * k * (1 + 2 * EDGE), h * k * (1 + 2 * EDGE)), g = it.getContext('2d');
    g.scale(k, k); g.translate(w * EDGE - x, h * EDGE - y);
    if (name === 'glow') {
      const rgb = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)).join(', '), light = g.createRadialGradient(50, 50, 0, 50, 50, 50);
      light.addColorStop(0, `rgba(${rgb}, .8)`); light.addColorStop(0.28, `rgba(${rgb}, .8)`); light.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = light; g.fillRect(0, 0, 100, 100);
    } else sketch(g, inside, { a, b, c, color: b });
    return { c: it };
  }, 10e6);
}

// Letters are painted in four sizes only and drawn larger or smaller from there: each size of a font that a browser sees for the first time costs a phone a whole frame
const LETTERS = [40, 64, 100, 160];
let family = '';
const fontOf = (px) => { family ||= getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'system-ui, sans-serif'; return `800 ${px}px ${family}`; };
function wakeUp(px) { const g = canvas(px, px).getContext('2d'); g.font = fontOf(px); g.lineWidth = 0.42 * px; g.lineJoin = 'round'; for (const x of '0123456789+-') { g.measureText(x); g.strokeText(x, 0, px); g.fillText(x, 0, px); } }
/** The first picture that is turned, half transparent, smaller or larger makes the browser get ready for such things: a quarter of a second, in the middle of the first hit. So here is one before, where nobody sees it. */
function tryOut() {
  const c = canvas(128, 128), g = c.getContext('2d'), { c: pic } = stamp('puff', 'dust', 64);
  for (const alpha of [1, 0.6]) for (const turn of [0, 0.5]) for (const k of [0.4, 1.7]) { g.globalAlpha = alpha; g.setTransform(Math.cos(turn) * k, Math.sin(turn) * k, -Math.sin(turn) * k, Math.cos(turn) * k, 64, 64); g.drawImage(pic, -32, -32, 64, 64); }
  settle(c);
}
/** Letters with a thick outline, and a small drawing before them: { c, w, h }, measured in the height of the letters. */
function label(text, look, need) {
  const { fill, edge, icon = null, tint = '', tone = 'plain' } = look, px = LETTERS.find((p) => p >= need * 0.8) ?? LETTERS.at(-1);
  return keep(labels, [text, fill, edge, icon, tint, tone, px].join('|'), () => {
    if (rehearsal) return rehearsal.push(() => settle(label(text, look, need).c)) && null;
    const font = fontOf(px), ruler = canvas(1, 1).getContext('2d');
    ruler.font = font;
    const round = 0.32, pic = icon ? (tint ? 0.95 : 1.1) : 0, gap = icon ? (tint ? 0.08 : 0.14) : 0, w = 2 * round + pic + gap + ruler.measureText(text).width / px, h = 1.7;
    const c = canvas(w * px, h * px), g = c.getContext('2d'), x = (round + pic + gap) * px, y = (h * px + ruler.measureText('0').actualBoundingBoxAscent) / 2 - 0.03 * px;
    if (icon) {
      const [[bx, by, bw, bh], inside] = markup(icon), [a, b, d] = TONES[tone] ?? TONES.plain;
      g.save(); g.translate(round * px, ((h - pic) / 2 - 0.03) * px); g.scale((pic * px) / bw, (pic * px) / bh); g.translate(-bx, -by);
      if (tint) { const shape = new Path2D(/ d="([^"]*)"/.exec(inside)[1]); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(shape); g.fillStyle = tint; g.fill(shape); } else sketch(g, inside, { a, b, c: d, color: b });
      g.restore();
    }
    g.font = font; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 0.42 * px; g.strokeText(text, x, y); g.strokeText(text, x, y + 0.09 * px);
    g.strokeStyle = edge; g.lineWidth = 0.17 * px; g.strokeText(text, x, y);
    g.fillStyle = fill; g.fillText(text, x, y);
    return { c, w, h };
  }, 3e6);
}

// ---------------------------------------------------------------- the player

const START = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 }, RAD = Math.PI / 180;
const clean = ({ s, ...k }) => (s === undefined ? k : { sx: s, sy: s, ...k });

/**
 * Three canvases as large as the stage: behind everybody, before everybody, above everything. All that flies is drawn on them, frame by frame, from pictures
 * that are there already. So a burst of thirty pieces costs the page nothing when it begins: no element, no layout, no layer.
 * @param {object} v
 * @param {ReturnType<import('./pace.js').createPace>} v.pace
 * @param {{ back: HTMLElement, front: HTMLElement, pops: HTMLElement }} v.layers
 * @param {() => [number, number]} v.size   how large the stage is, in px
 */
export function createFx({ pace, layers, size: room }) {
  const planes = new Map(Object.entries(layers).map(([name, box]) => { const c = canvas(1, 1); c.className = 'pmb-plane'; box.append(c); return [name, { c, g: c.getContext('2d'), list: [], wet: false, seen: false }]; }));
  let roll = rand(20261), count = 0, W = 0, H = 0, k = 1, last = 0, going = false, paused = false, empty = 0;
  const some = (lo, hi) => lo + roll() * (hi - lo), everybody = () => [...planes.values()].flatMap((p) => p.list);

  const lent = new Map(); // pictures that come from elsewhere
  /** For the clock all of them together are one animation. */
  const troupe = {
    get playState() { return paused ? 'paused' : 'running'; },
    set playbackRate(rate) { for (const s of everybody()) s.rate = rate; },
    pause() { paused = true; for (const s of everybody()) s.held = true; },
    play() { paused = false; for (const s of everybody()) s.held = false; },
    cancel() { paused = false; for (const p of planes.values()) p.list = []; },
  };
  function measure() {
    const [w, h] = room();
    if (w === W && h === H) return;
    W = w; H = h; k = Math.min(2, globalThis.devicePixelRatio || 1, Math.sqrt(5e6 / Math.max(1, w * h)));
    for (const p of planes.values()) { p.c.width = Math.round(w * k); p.c.height = Math.round(h * k); }
  }
  const now = {};
  function draw(g, s) {
    const q = between(s.keys, (s.t - s.delay) / s.ms, now);
    if (q.o < 0.01) return;
    const c = Math.cos(q.r * RAD) * k, b = Math.sin(q.r * RAD) * k;
    g.globalAlpha = Math.min(1, q.o);
    g.setTransform(c * q.sx, b * q.sx, -b * q.sy, c * q.sy, (s.x + q.x) * k, (s.y + q.y) * k);
    g.drawImage(s.c, s.dx, s.dy, s.dw, s.dh);
  }
  function tick() {
    const t = performance.now(), dt = Math.max(0, t - last);
    let left = 0;
    last = t;
    measure();
    for (const p of planes.values()) {
      if (p.wet) { p.g.setTransform(1, 0, 0, 1, 0, 0); p.g.clearRect(0, 0, p.c.width, p.c.height); p.wet = false; }
      if (!p.list.length) continue;
      p.list = p.list.filter((s) => { if (s.fresh) s.fresh = false; else if (!s.held) s.t += dt * s.rate; return s.t < s.delay + s.ms; });
      for (const s of p.list) if (s.t >= s.delay) { draw(p.g, s); p.wet = true; }
      left += p.list.length;
      if (p.wet && !p.seen) { p.seen = true; p.c.style.visibility = 'visible'; }
    }
    if (left) { requestAnimationFrame(tick); return; }
    going = false;
    empty = setTimeout(() => { for (const p of planes.values()) if (p.seen) { p.seen = false; p.c.style.visibility = ''; } }, 1500); // the next burst comes soon, mostly
  }
  /** One more piece. `dx, dy, dw, dh`: where its picture lies around the point (x, y) that moves. */
  function add(s, layer) {
    const rate = pace.follow(troupe), p = planes.get(layer) ?? planes.get('front');
    if (rate === null) return null;
    Object.assign(s, { t: 0, rate, held: false, fresh: true });
    let i = p.list.length;
    while (i > 0 && p.list[i - 1].z > s.z) i--;
    p.list.splice(i, 0, s);
    if (!going) { going = true; last = performance.now(); clearTimeout(empty); requestAnimationFrame(tick); }
    return s;
  }

  const sharp = () => Math.min(2, globalThis.devicePixelRatio || 1);
  /**
   * One drawing appears at a place, moves and is gone again.
   * @param {string} name     one of SHAPES, or of a thing
   * @param {{ x, y, size, tone?, layer?, z?, wide? }} at   the middle of it, in px of the stage. `wide`: how many times as wide as high
   * @param {{ x?, y?, s?, sx?, sy?, r?, o?, at?, e? }[]} frames   from `at`: how far away, how large, turned how far, how clear, when, and how from there on
   * @param {{ ms?, delay?, still?: number | false, hold?, origin?: [number, number] }} [how]   still: the frame that stands in for all with reduced motion. Without it
   *        nothing is shown there. origin: the point that stays where it is while it turns and grows, in parts of its frame
   */
  function fly(name, at, frames, { ms = 400, delay = 0, still = false, hold = 0, origin: [ox, oy] = [0.5, 0.5] } = {}) {
    if (pace.calm && still === false) return null;
    const { size, tone = 'plain', layer = 'front', z = 0, wide = 1 } = at, h = LONG[name] ? size : size * Math.min(1, wide), w = LONG[name] ? size * wide : h, large = frames.reduce((n, q) => Math.max(n, Math.abs(q.sx ?? q.s ?? 1)), 0), need = Math.max(w * Math.min(1.3, large), h) * sharp();
    const it = lent.get(name) ?? stamp(name, tone, need);
    if (rehearsal) return null;
    const keys = pace.calm ? timed([{ ...clean(frames[still]), at: 0 }], START) : timed(frames.map(clean), START);
    return add({ c: it.c, keys, z, x: at.x + (ox - 0.5) * w, y: at.y + (oy - 0.5) * h, dx: (-ox - EDGE) * w, dy: (-oy - EDGE) * h, dw: w * (1 + 2 * EDGE), dh: h * (1 + 2 * EDGE), delay, ms: pace.calm ? Math.max(ms, 650) + hold : ms }, layer);
  }

  /** On a phone that cannot keep up only every other splinter flies. */
  const spare = () => !rehearsal && pace.late > 500 && ++count % 2 === 0;
  /** Thrown: it flies a curve, turns, and is gone when it comes down. `up` and `out` in px. */
  function toss(name, at, { out: far, up, fall, turn = 0, ms = 620, delay = 0, small = 0.7 }) {
    if (spare()) return null;
    const frames = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: far * t, y: -up * t * 4 * (1 - t) * 1 + fall * t * t, r: turn * t, s: t ? 1 - (1 - small) * t : 0.5, o: t < 0.8 ? 1 : t < 1 ? 0.95 : 0 }));
    return fly(name, at, frames, { ms, delay });
  }
  /** Straight out from the middle, slower and slower, the tip ahead. */
  function shoot(name, at, angle, from, to, { ms = 380, delay = 0, lean = 90, big = 1, turn = 0 } = {}) {
    if (spare()) return null;
    const c = Math.cos(angle), s = Math.sin(angle), r = (angle * 180) / Math.PI + lean;
    return fly(name, at, [{ x: c * from, y: s * from, s: 0.3 * big, r, e: OUT }, { x: c * (from + (to - from) * 0.75), y: s * (from + (to - from) * 0.75), s: big, r: r + turn * 0.6, at: 0.5 }, { x: c * to, y: s * to, s: 0.25 * big, r: r + turn, o: 0 }], { ms, delay });
  }
  const around = (many, fn, spread = 0.35) => { for (let i = 0; i < many; i++) fn(((i + some(-spread, spread)) / many) * Math.PI * 2, i); };

  // ---------------------------------------------------------------- seven kinds of hits. `s`: how large the one is that is hit, `w`: how heavy the hit is, 0 to 1

  /** How large a burst is: a small hit half as large as a heavy one. */
  const grown = (s, w, k) => s * k * (0.5 + 0.62 * w);
  const HITS = {
    fire(at, s, w) {
      const big = grown(s, w, 1.04);
      fly('fireball', { ...at, size: big, tone: 'fire', z: 3 }, [{ s: 0.25, r: -20, e: OUT }, { s: 1.08, r: 12, at: 0.3 }, { s: 1.16, r: 24, at: 0.62 }, { s: 1.3, r: 40, o: 0 }], { ms: 380 + 160 * w, still: 1 });
      around(5 + Math.round(5 * w), (a) => shoot('flame', { ...at, size: s * some(0.16, 0.24), tone: 'fire', z: 4 }, a, big * 0.24, big * some(0.62, 0.86), { ms: 400 + 180 * w, delay: some(20, 80) }));
      for (let i = 0; i < 2 + 2 * w; i++) fly('puff', { x: at.x + some(-0.2, 0.2) * s, y: at.y - s * 0.1, size: s * some(0.2, 0.32), tone: 'smoke', z: 1 }, [{ s: 0.3, o: 0 }, { y: -s * 0.2, s: 0.9, o: 0.9, at: 0.35 }, { x: some(-14, 14), y: -s * 0.55, s: 1.15, o: 0 }], { ms: 700, delay: 160 + i * 70 });
    },
    water(at, s, w) {
      const big = grown(s, w, 0.98), low = { x: at.x, y: at.y + s * 0.16 };
      fly('splash', { ...at, size: big * 0.8, tone: 'water', z: 2 }, [{ s: 0.3, r: 10, e: OUT }, { s: 1.1, r: 30, at: 0.5 }, { s: 1.2, r: 40, o: 0 }], { ms: 320 });
      fly('crown', { ...low, size: big, tone: 'water', z: 3 }, [{ sx: 0.45, sy: 0.15, e: OUT }, { sx: 1.05, sy: 1.18, at: 0.32 }, { sx: 1.18, sy: 0.9, at: 0.62, e: IN }, { sx: 1.34, sy: 0.12, o: 0 }], { ms: 460 + 140 * w, still: 1, origin: [0.5, 0.88] });
      for (let i = 0; i < 6 + 6 * w; i++) toss('drop', { x: at.x + some(-0.1, 0.1) * s, y: at.y, size: s * some(0.09, 0.17), tone: 'water', z: 4 }, { out: some(-0.75, 0.75) * s, up: s * some(0.35, 0.75), fall: s * 0.5, turn: some(-60, 60), ms: some(520, 720), delay: some(0, 60) });
    },
    leaf(at, s, w, dir) {
      const big = grown(s, w, 1.13), many = w > 0.55 ? 3 : 2;
      for (let i = 0; i < many; i++) {
        const turn = [-8, 82, -48][i] * dir, d = i * 85;
        fly('cut', { ...at, size: big * (i === 2 ? 1.15 : 1), tone: 'leaf', z: 3 + i }, [{ s: 0.35, r: turn - 26 * dir, x: -0.22 * s * dir, y: (i % 2 ? 0.2 : -0.2) * s, o: 0.4, e: OUT }, { s: 1.08, r: turn, at: 0.35 }, { s: 1.12, r: turn + 5 * dir, at: 0.65 }, { s: 1.05, r: turn + 10 * dir, x: 0.12 * s * dir, o: 0 }], { ms: 300 + 60 * w, delay: d, still: i < 2 ? 1 : false });
      }
      for (let i = 0; i < 5 + 5 * w; i++) {
        const x = some(-0.6, 0.6) * s, side = some(0, 1) < 0.5 ? -1 : 1, up = s * some(0.15, 0.5), size = s * some(0.1, 0.17);
        fly('leaf', { ...at, size, tone: 'leaf', z: 6 }, [{ s: 0.4, e: OUT }, { x: x * 0.8, y: -up, s: 1, r: side * 160, at: 0.3, e: 'ease-in-out' }, { x: x + side * s * 0.12, y: -up * 0.3, r: side * 230, at: 0.6, e: 'ease-in-out' }, { x: x - side * s * 0.05, y: s * 0.3, r: side * 150, s: 0.9, o: 0 }], { ms: some(760, 980), delay: some(40, 130) });
      }
    },
    spark(at, s, w) {
      const big = grown(s, w, 1);
      fly('pow', { ...at, size: big, tone: 'spark', z: 2 }, [{ s: 0.4, r: 0 }, { s: 1.12, r: 0, at: 0.12 }, { s: 1.06, r: 0, at: 0.24 }, { s: 0.86, r: 22, at: 0.25 }, { s: 0.92, r: 22, at: 0.4 }, { s: 1.18, r: -12, at: 0.41 }, { s: 1.1, r: -12, at: 0.62 }, { s: 0.7, r: 16, at: 0.63 }, { s: 0.75, r: 16, at: 0.8 }, { s: 0.5, r: 30, o: 0 }], { ms: 400 + 120 * w, still: 1 });
      around(4 + Math.round(3 * w), (a, i) => {
        const near = big * 0.36, far = big * some(0.66, 0.84), c = Math.cos(a), q = Math.sin(a), r = (a * 180) / Math.PI - 60, at2 = (k) => ({ x: c * far * k, y: q * far * k });
        fly('bolt', { ...at, size: s * some(0.28, 0.42), tone: 'spark', z: 4 }, [{ x: c * near, y: q * near, s: 0.5, r }, { ...at2(1), s: 1.05, r, at: 0.18 }, { ...at2(1), s: 1.05, r, at: 0.36 }, { ...at2(0.92), s: 0.9, r: r + 34, at: 0.37 }, { ...at2(0.92), s: 0.9, r: r + 34, at: 0.56 }, { ...at2(1.12), s: 1.05, r: r - 14, at: 0.57 }, { ...at2(1.16), s: 1, r: r - 14, at: 0.82 }, { ...at2(1.2), s: 0.4, r: r - 14, o: 0 }], { ms: 400 + 80 * w, delay: i * 18 });
      });
      around(4 + 4 * w, (a) => shoot('twinkle', { ...at, size: s * some(0.08, 0.14), tone: 'spark', z: 5 }, a, big * 0.3, big * some(0.8, 1.15), { ms: 460, lean: 0, turn: 90 }));
    },
    stone(at, s, w) {
      const big = grown(s, w, 0.94);
      fly('crack', { ...at, size: big, z: 2 }, [{ s: 0.5 }, { s: 1.08, at: 0.12, e: OUT }, { s: 1, at: 0.6 }, { s: 1, o: 0 }], { ms: 420 + 100 * w, still: 2 });
      for (let i = 0; i < 6 + 6 * w; i++) toss(i % 2 ? 'chip' : 'chip2', { x: at.x + some(-0.12, 0.12) * s, y: at.y + some(-0.1, 0.1) * s, size: s * (i < 3 ? some(0.22, 0.34) : some(0.1, 0.18)), tone: 'stone', z: 4 }, { out: some(-0.85, 0.85) * s, up: s * some(0.28, 0.7), fall: s * 0.72, turn: some(-420, 420), ms: some(560, 760), small: 0.85 });
      for (const side of [-1, 1, 0]) fly('puff', { x: at.x, y: at.y + s * 0.3, size: s * 0.3, tone: 'dust', z: 1 }, [{ s: 0.4, o: 0.9, e: OUT }, { x: side * s * 0.4, y: -s * 0.05, s: 1.05, o: 0.9, at: 0.5 }, { x: side * s * 0.58, y: -s * 0.12, s: 1.2, o: 0 }], { ms: 560 });
    },
    sky(at, s, w, dir) {
      const big = grown(s, w, 1.07);
      fly('swirl', { ...at, size: big, tone: 'sky', z: 3 }, [{ s: 0.25, r: 200 * dir, o: 0.7, e: OUT }, { s: 1.05, r: -160 * dir, at: 0.45 }, { s: 1.15, r: -300 * dir, at: 0.75 }, { s: 1.4, r: -420 * dir, o: 0 }], { ms: 520 + 140 * w, still: 1 });
      for (let i = 0; i < 2 + 2 * w; i++) { const y = some(-0.38, 0.34) * s, flip = i % 2 ? -1 : 1; fly('gust', { x: at.x, y: at.y + y, size: s * some(0.26, 0.4), wide: 1.5, tone: 'sky', z: 4 }, [{ x: -0.7 * s * dir, sx: 0.4 * dir, sy: flip, o: 0, e: OUT }, { x: 0.12 * s * dir, sx: 1.1 * dir, sy: flip, at: 0.5 }, { x: 0.6 * s * dir, sx: 0.7 * dir, sy: flip, o: 0 }], { ms: 460, delay: 30 + i * 60 }); }
      around(4 + 3 * w, (a) => shoot('puff', { ...at, size: s * some(0.1, 0.17), tone: 'sky', z: 2 }, a, big * 0.2, big * some(0.6, 0.8), { ms: 520, lean: 0, turn: 60 }));
    },
    dark(at, s, w) {
      const big = grown(s, w, 1.02), open = big * 0.62, shut = big * 0.27;
      fly('glow', { ...at, size: big * 1.5, tone: 'dark', z: 1 }, [{ s: 0.4, o: 0 }, { s: 1, o: 1, at: 0.25 }, { s: 1.05, at: 0.7 }, { s: 1.2, o: 0 }], { ms: 460 });
      for (const side of [-1, 1]) fly('jaw', { ...at, size: big * 0.62, wide: 1.45, tone: 'dark', z: side < 0 ? 4 : 3 }, [{ y: side * open, sy: -side, sx: 0.9, o: 0, e: IN }, { y: side * open * 0.96, sy: -side, sx: 1, o: 1, at: 0.1, e: IN }, { y: side * shut * 0.72, sy: -side * 0.9, sx: 1.1, at: 0.3, e: OUT }, { y: side * shut, sy: -side, sx: 1.02, at: 0.45 }, { y: side * shut, sy: -side, at: 0.72 }, { y: side * shut * 1.5, sy: -side * 1.1, sx: 1.15, o: 0 }], { ms: 480 + 120 * w, still: 4 });
      for (let i = 0; i < 4 + 3 * w; i++) fly('wisp', { x: at.x + some(-0.42, 0.42) * s, y: at.y + some(-0.1, 0.25) * s, size: s * some(0.12, 0.2), tone: 'dark', z: 5 }, [{ s: 0.2, o: 0 }, { y: -s * 0.18, s: 1, r: some(-15, 15), at: 0.4 }, { y: -s * 0.5, s: 0.4, r: some(-40, 40), o: 0 }], { ms: some(560, 720), delay: some(120, 220) });
    },
  };

  /** Somebody is hit. `dir`: 1 if the blow comes from the left. */
  function hit(type, at, { size, weight = 0.4, dir = 1, strong = false, back = false }) {
    if (strong) {
      fly('pow', { ...at, size: size * (0.75 + 0.8 * weight), tone: type, layer: back ? 'back' : 'front', z: 0 }, [{ s: 0.3, r: -12, e: OUT }, { s: 1.06, r: 4, at: 0.22 }, { s: 1, r: 6, at: 0.7 }, { s: 1.15, r: 10, o: 0 }], { ms: 560, still: 1 });
      fly('ring', { ...at, size: size * (0.75 + 0.55 * weight), tone: type, z: 1 }, [{ s: 0.4, o: 0.9, e: OUT }, { s: 1.75, o: 0 }], { ms: 480 });
    } else fly('flash', { ...at, size: size * (0.55 + 0.45 * weight), z: 0 }, [{ s: 0.3, r: 0, e: OUT }, { s: 1.1, r: 14, at: 0.45 }, { s: 1.2, r: 20, o: 0 }], { ms: 220 });
    (HITS[type] ?? HITS.stone)(at, size, weight, dir);
  }
  /** Clouds of dust to both sides, where something lands or runs. */
  function dust(at, size, many = 2, tone = 'dust') {
    for (let i = 0; i < many; i++) { const side = i % 2 ? 1 : -1, far = some(0.35, 0.6) * size; fly('puff', { x: at.x + side * size * 0.12, y: at.y - size * 0.06, size: size * some(0.2, 0.3), tone, z: 1 }, [{ s: 0.35, o: 0.95, e: OUT }, { x: side * far * 0.8, y: -size * 0.06, s: 1, o: 0.9, at: 0.5 }, { x: side * far, y: -size * 0.12, s: 1.15, o: 0 }], { ms: some(420, 560), delay: i * 14 }); }
  }

  // ---------------------------------------------------------------- numbers and words

  const LOOKS = {
    hurt: { fill: '#fff', edge: '#c4183f' }, none: { fill: '#fff', edge: '#6c7391' }, heal: { fill: '#fff', edge: '#1f8a4b', icon: 'heart', tint: '#7be28a' },
    more: { fill: '#fff', edge: '#c4600f', icon: 'sword', tint: '#ffb347' }, less: { fill: '#fff', edge: '#54418f', icon: 'sword', tint: '#b9a6ea' },
  };
  /** Letters of the height `em` that move like any other piece, with their middle at (x, y). */
  function letters(text, look, { x, y, em, z, large = 1.35 }, frames, { ms, delay = 0 }) {
    const it = label(text, look, em * large * sharp());
    if (rehearsal) return null;
    const w = it.w * em, h = it.h * em;
    return add({ c: it.c, keys: timed(frames.map(clean), START), z, x, y, dx: -w / 2, dy: -h / 2, dw: w, dh: h, delay, ms }, 'pops');
  }
  /**
   * A number that rises. `kind`: hurt, heal, more (attack), less (attack), none. The larger the weight, the larger and the longer.
   * `why`: [drawing, tone] of what has made the number larger or smaller. It goes in front of it.
   */
  function pop(text, at, { kind = 'hurt', size, weight = 0.3, delay = 0, tilt = 0, why = null }) {
    const em = Math.max(17, size * (0.19 + 0.2 * weight)), look = why ? { ...LOOKS[kind], icon: why[0], tint: '', tone: why[1] ?? 'plain' } : LOOKS[kind];
    const up = -size * (0.16 + 0.12 * weight), half = em * (0.42 * text.length + (look.icon ? 0.6 : 0)), y = Math.max(at.y, em * 0.75 - up), x = Math.max(half, Math.min(W - half, at.x)), z = 10 + (++count % 80); // all of it can be read, also at the edge
    if (pace.calm) return letters(text, look, { x, y, em, z, large: 1 }, [{ y: up }], { ms: 1000 });
    return letters(text, look, { x, y, em, z }, [
      { s: 0.25, r: tilt * 2, o: 0, e: OUT }, { y: up * 0.7, s: 1.32 + 0.25 * weight, r: tilt, at: 0.16, e: 'ease-in-out' }, { y: up, r: tilt, at: 0.34 }, { y: up * 1.12, r: tilt, at: 0.78, e: 'ease-in' }, { y: up * 1.4, s: 0.85, r: tilt, o: 0 },
    ], { ms: 760 + 420 * weight, delay });
  }
  /** A word in large letters: "Strong!" */
  function word(text, at, { size, tone = 'plain', tilt = -7, ms = 900, delay = 0 }) {
    const [a, , c] = TONES[tone] ?? TONES.plain, em = Math.max(17, size), look = { fill: a, edge: c };
    if (pace.calm) return letters(text, look, { ...at, em, z: 95, large: 1 }, [{ r: tilt }], { ms: 1000 });
    return letters(text, look, { ...at, em, z: 95, large: 1.2 }, [
      { s: 0.2, r: tilt - 16, o: 0, e: OUT }, { s: 1.28, r: tilt + 3, at: 0.14, e: 'ease-in-out' }, { s: 1, r: tilt, at: 0.27 }, { s: 1.03, r: tilt, at: 0.78 }, { y: -size * 0.35, s: 0.9, r: tilt, o: 0 },
    ], { ms, delay });
  }

  measure();
  return {
    fly, toss, shoot, hit, dust, pop, word, some, around,
    knows: (name) => lent.has(name),
    /** From now on the head of a creature, a square sheet, flies like all others, under this name and with a mane of fire. */
    lend(name, head) {
      const [a, b, c] = TONES.fire, k = head.width / 86, side = 100 * k * (1 + 2 * EDGE), it = canvas(side, side), g = it.getContext('2d');
      g.scale(k, k); g.translate(100 * EDGE, 100 * EDGE);
      sketch(g, SHAPES.mane, { a, b, c });
      g.drawImage(head, 23, 7, 86, 86);
      lent.set(name, { c: settle(it) });
    },
    /** What the browser has to see once before all of this can be quick: a list of small jobs, the first time only. */
    wake() { const list = awake ? [] : [tryOut, ...LETTERS.map((px) => () => wakeUp(px))]; awake = true; return list; },
    /** The pictures for what `play` would show, without showing it: a list of small jobs, one for each picture that is not there yet, for whoever has time. */
    rehearse(play) {
      const list = (rehearsal = this.wake()), had = roll;
      roll = rand(1);
      try { play(); } finally { rehearsal = null; roll = had; }
      return list;
    },
    /** Everything is gone at once, but the pictures stay. */
    clear() { troupe.cancel(); roll = rand(20261); },
    get out() { return everybody().length; },
  };
}
