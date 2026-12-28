// Everything drawn that is not a monster or an arena: gems and signs. And the way to the drawings of the monsters.
// All of this is our own fixed markup. What comes from the partner only ever chooses between these drawings, after vet.js.
import { creature, drawnLater as later, isDrawn, loadCreature } from '../packmates/art/creatures.js';
import { FILL } from '../packmates/art/fill.js';
import { isMonster } from './roster.js';
import { PATHS } from './shapes.js';

export const INK = '#1b1636';
/** Light, main and dark tone of each gem; `glow` for effects, `text` where white could not be read on it. */
export const TONES = {
  F: { light: '#ffb454', main: '#ff5b3d', dark: '#b8263f', glow: '#ff8a4c' },
  W: { light: '#9fe0ff', main: '#3f9dff', dark: '#2453c9', glow: '#6cc0ff' },
  L: { light: '#b7f28a', main: '#4fc562', dark: '#1d7f58', glow: '#7dea7c' },
  E: { light: '#fff3a8', main: '#ffd23f', dark: '#d8801f', glow: '#ffe873', text: INK },
  C: { light: '#dcb8ff', main: '#a06bff', dark: '#5b34c4', glow: '#c39bff' },
  B: { light: '#ffc0dc', main: '#ff6fa8', dark: '#b82f78', glow: '#ff9cc6' },
  '*': { light: '#ffffff', main: '#e6f3ff', dark: '#8c9be0', glow: '#ffffff', text: INK },
};

// ---------------------------------------------------------------- gems, one unmistakable outline each (viewBox 0 0 48 48)

const SHAPES = {
  F: 'M24.500 3C27 10 36 14.500 38.500 24C41 34.500 34.500 45 24 45C13 45 7 36.500 9 26.500C10 21 13.500 18.500 14.500 13C18 15 19.500 18 19.500 21C23.500 17 25.500 10 24.500 3Z',
  W: 'M24 3C29.500 12 39.500 20 39.500 30C39.500 39 32.500 45 24 45C15.500 45 8.500 39 8.500 30C8.500 20 18.500 12 24 3Z',
  L: 'M42 5C44 19 42.500 31 34.500 37.500C27.500 43 18.500 42 13.500 37L7.500 43.500L4.500 40.500L10.500 34C6.500 27.500 7.500 19.500 14 13.500C21 7 31.500 7 42 5Z',
  E: 'M29.500 2.500L7.500 27H19L14 45.500L41.500 19H28.500L36.500 2.500Z',
  C: 'M24 2C27.500 13 35 20.500 46 24C35 27.500 27.500 35 24 46C20.500 35 13 27.500 2 24C13 20.500 20.500 13 24 2Z',
  B: 'M24 15C33.500 11.500 43 18.500 42 28.500C41 38 33 45.500 24 45.500C15 45.500 7 38 6 28.500C5 18.500 14.500 11.500 24 15Z',
};
SHAPES['*'] = 'M15 5H33L44 18L24 44.500L4 18Z';

const SHADES = {
  F: ['M38.500 24C41 34.500 34.500 45 24 45C16 45 10.500 40.500 9 34C20 41 34 38 36 20Z', '<path d="M24 41C18.500 41 15.500 37 16.500 32C17.500 28 21.500 27 23.500 22C29.500 26 32 30 31.500 34.500C31 38.500 28 41 24 41Z" fill="#ffe27a"/><path d="M24 41C21 41 19.500 38.500 20 36C20.500 33.500 23 33 24 30.500C27 33 28 35 27.700 37C27.400 39.500 26 41 24 41Z" fill="#fff8d8"/>'],
  W: ['M39.500 30C39.500 39 32.500 45 24 45C16 45 9.500 40 8.700 33C20 41 33 36 34 19Z', '<path d="M22.500 13C17 20 14 24.500 14.500 30" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="16.500" cy="36" r="2.200" fill="#fff"/>'],
  L: ['M42 5C44 19 42.500 31 34.500 37.500C27.500 43 18.500 42 13.500 37L42 5Z', '<path d="M36 11.500L12 36M28 19.500L18 18.500M22 25.500L13.500 25M30.500 28.500L29.500 18.500M24.500 34.500L23.500 24.500" stroke="#eaffc9" stroke-width="2.600" stroke-linecap="round" fill="none"/>'],
  E: ['M36.500 2.500L28.500 19H41.500L14 45.500L17.500 33L32 22.500H22.500Z', '<path d="M27.500 7.500L14 22.500" stroke="#fff" stroke-width="3.600" stroke-linecap="round"/>'],
  C: ['M46 24C35 27.500 27.500 35 24 46C20.500 35 13 27.500 2 24C19 28 29 20 30.500 12.500C33.500 18 39 22 46 24Z', '<circle cx="24" cy="24" r="5.400" fill="#fff"/><path d="M22 11.500C20.500 15.500 18 18.500 15 20.500" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>'],
  B: ['M42 28.500C41 38 33 45.500 24 45.500C15.500 45.500 8 39 6.300 30C18 41 34 38 37 16C40.500 18.500 42.500 23 42 28.500Z', '<path d="M24 16.500C16 14 13 8.500 13.500 4C19 3.500 22.500 6 24 10C25.500 6 29 3.500 34.500 4C35 8.500 32 14 24 16.500Z" fill="#63c96a" stroke-width="2.400"/><ellipse cx="15.500" cy="24" rx="3" ry="4.600" transform="rotate(24 15.500 24)" fill="#fff" stroke="none"/>'],
  '*': ['M44 18L24 44.500L4 18Z', '<path d="M15 5L18.500 18H4Z" fill="#ff9d8a"/><path d="M15 5L24 5L18.500 18Z" fill="#ffd36a"/><path d="M24 5H33L29.500 18H18.500Z" fill="#a6f08e"/><path d="M33 5L44 18H29.500Z" fill="#8bd4ff"/><path d="M18.500 18H29.500L24 44.500Z" fill="#e2c4ff"/><path d="M29.500 18H44L24 44.500Z" fill="#a98bff"/><path d="M4 18H18.500L24 44.500Z" fill="#ffa7cf"/>'],
};

/** One hidden sheet with every gem, so that 42 of them on the board cost nothing. `id` is a prefix of its own per match. */
export const gemSheet = (id) => `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(SHAPES).map(([g, d]) => {
  const t = TONES[g], [shade, detail] = SHADES[g];
  return `<linearGradient id="${id}-g${g === '*' ? 'R' : g}" x1=".2" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${t.light}"/><stop offset=".55" stop-color="${t.main}"/></linearGradient>
  <symbol id="${id}-${g === '*' ? 'R' : g}" viewBox="0 0 48 48"><g stroke-linejoin="round"><path d="${d}" fill="url(#${id}-g${g === '*' ? 'R' : g})" stroke="${INK}" stroke-width="5"/><path d="${d}" fill="url(#${id}-g${g === '*' ? 'R' : g})"/><path d="${shade}" fill="${t.dark}" opacity="${g === '*' ? 0 : 0.62}"/><g stroke="${g === 'B' ? INK : 'none'}">${detail}</g></g></symbol>
  <symbol id="${id}-${g === '*' ? 'R' : g}o" viewBox="0 0 48 48"><path d="${d}" fill="#0b0a1c" fill-opacity=".62" stroke="${t.main}" stroke-opacity=".55" stroke-width="3.500" stroke-linejoin="round"/></symbol>`;
}).join('')}</defs></svg>`;

const letter = (g) => (g === '*' ? 'R' : Object.hasOwn(SHAPES, g) ? g : 'F');
export const gemSVG = (id, g, empty = false) => `<svg class="mm-g" viewBox="0 0 48 48" aria-hidden="true"><use href="#${id}-${letter(g)}${empty ? 'o' : ''}"/></svg>`;

/** What can lie on a gem, by the name of the mark. See `read` in tiles.js. */
export const MARKS = {
  /** Two drawings: for whoever it holds up the gem is in the ice, behind a lock. For its owner it lies on the ice, for they can use it. */
  ice: `<svg class="mm-mark is-ice" viewBox="0 0 48 48" aria-hidden="true"><g class="mm-ice__block" stroke-linejoin="round" stroke-linecap="round"><path d="M8 2.500H40L45.500 8V40L40 45.500H8L2.500 40V8Z" fill="#cdeffc" fill-opacity=".2" stroke="${INK}" stroke-opacity=".6" stroke-width="5"/><path d="M8 2.500H40L45.500 8V40L40 45.500H8L2.500 40V8Z" fill="none" stroke="#f1fcff" stroke-width="2.800"/><path d="M8 15V8H15M40 15V8H33M8 33V40H15" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/><path d="M8 25L25 8M8 31L31 8" stroke="#fff" stroke-opacity=".55" stroke-width="2.400"/><g class="mm-ice__sign"><path d="M33 33.500V30.500A4 4 0 0 1 41 30.500V33.500" fill="none" stroke="${INK}" stroke-width="5.600"/><path d="M29.800 33H44.200V44.500H29.800Z" fill="#f4fbff" stroke="${INK}" stroke-width="2.400"/><path d="M33 33.500V30.500A4 4 0 0 1 41 30.500V33.500" fill="none" stroke="#f4fbff" stroke-width="2.600"/><path d="M37 37.200V40.500" stroke="${INK}" stroke-width="2.800"/></g></g><g class="mm-ice__rim" stroke-linejoin="round" stroke-linecap="round"><rect x="2.500" y="2.500" width="43" height="43" rx="11" fill="none" stroke="#e4f8ff" stroke-width="2.800"/><path d="M2.500 15L8 3.300L15 1.500L4 3.500ZM45.500 33L40 44.700L33 46.500L44 44.500Z" fill="#fff" stroke="#fff" stroke-width="2.500"/><g class="mm-ice__sign"><path d="M39 3.500V13.500M34 6L44 11M44 6L34 11" stroke="${INK}" stroke-width="5" stroke-opacity=".45"/><path d="M39 3.500V13.500M34 6L44 11M44 6L34 11" stroke="#fff" stroke-width="2.300"/></g></g><g class="mm-ice__thin" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="M2.500 11L11 13L10 20L16 23M11 13L18 8M45.500 30L37 32L39 38L32 44M37 32L32 28" stroke="${INK}" stroke-width="5" stroke-opacity=".6"/><path d="M2.500 11L11 13L10 20L16 23M11 13L18 8M45.500 30L37 32L39 38L32 44M37 32L32 28" stroke="#fff" stroke-width="2.200"/></g></svg>`,
  /** A berry that burns whoever collects it. */
  hot: '<svg class="mm-mark is-hot" viewBox="0 0 48 48" aria-hidden="true"><path d="M25.500-7C27.500-.5 34.500 3 36.500 9.500C38 14.500 35.500 19.500 31 21.500C26.500 23.500 20.500 23.500 16.500 21C12 18 11 12.500 13 8C14 5.500 16.500 4 17-.5C19.500 1 21 3 21.300 5.500C24 2.500 26 -1.500 25.500-7Z" fill="#ff7a2e" stroke="#1b1636" stroke-width="3" stroke-linejoin="round"/><path d="M24.500 20.500C20.500 20.500 18.300 18 18.900 14.800C19.400 12.500 21.700 11.800 23 8.800C26.800 11 29.300 13.500 29 16.500C28.700 19 27 20.500 24.500 20.500Z" fill="#ffe27a"/></svg>',
};

// ---------------------------------------------------------------- signs (viewBox 0 0 24 24, currentColor)

const sign = (inner) => `<svg class="mm-sign" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const filled = (inner, more = '') => sign(`<g fill="currentColor" stroke="none"${more}>${inner}</g>`);
/** From one end of a column to the other, between two that stay. Turned on its side it is a row. */
const along = (turn) => filled('<path d="M12 .8L17.500 7H14.500V17H17.500L12 23.200L6.500 17H9.500V7H6.500Z"/><g opacity=".5"><rect x=".8" y="5" width="3.600" height="14" rx="1.800"/><rect x="19.600" y="5" width="3.600" height="14" rx="1.800"/></g>', ` transform="rotate(${turn} 12 12)"`);
export const SIGNS = {
  heart: sign('<path d="M12 20.500C5 15.500 2.500 12 2.500 8.500C2.500 5.500 4.800 3.500 7.300 3.500C9.300 3.500 11 4.600 12 6.500C13 4.600 14.700 3.500 16.700 3.500C19.200 3.500 21.500 5.500 21.500 8.500C21.500 12 19 15.500 12 20.500Z" fill="currentColor" stroke="none"/>'),
  shield: sign('<path d="M12 2.500L20.500 5.500V11C20.500 16.500 17 20 12 22C7 20 3.500 16.500 3.500 11V5.500Z" fill="currentColor" stroke="none"/>'),
  swap: sign('<path d="M4 8.500H19M15 4.500L19 8.500L15 12.500M20 15.500H5M9 11.500L5 15.500L9 19.500"/>'),
  sword: sign('<path d="M20.500 3.500L9.500 14.500M20.500 3.500H16L8 12M20.500 3.500V8L12 16M5.500 12.500L11.500 18.500M8 16L3.500 20.500"/>'),
  flame: sign('<path d="M12.500 2C13.500 6 18.500 8.500 18.500 14.500C18.500 18.700 15.600 22 12 22C8.400 22 5.500 19 5.500 15C5.500 11.500 8 10 8.200 6.500C10 7.700 10.500 9 10.600 10.500C12 8.500 13 5.500 12.500 2Z" fill="currentColor" stroke="none"/>'),
  snow: sign('<path d="M12 2.500V21.500M3.800 7.250L20.200 16.750M20.200 7.250L3.800 16.750M9.500 4L12 6.500L14.500 4M9.500 20L12 17.500L14.500 20M4 10.500L7 9L6.500 5.800M20 13.500L17 15L17.500 18.200M20 10.500L17 9L17.500 5.800M4 13.500L7 15L6.500 18.200" stroke-width="1.900"/>'),
  again: sign('<path d="M19.500 12A7.500 7.500 0 1 1 16.500 6M17 2.500V6.500H13"/>'),
  double: sign('<path d="M3.500 8L10 16M10 8L3.500 16"/><path d="M14 10.500C14 8.800 15.300 8 17 8C18.800 8 20 9 20 10.500C20 12.500 14.500 14 14 16H20.500"/>'),
  burst: sign('<path d="M12.500 1.500L14.500 7.500L20.500 4L18 10L23 12.500L17.500 14.500L19.500 20.500L14 17.300L11.500 22.500L9.500 17L3.500 19.500L6.300 13.800L1 11.500L6.800 9.500L4.500 4L10.300 7.300Z" fill="currentColor" stroke="none"/>'),
  charge: sign('<path d="M12 2.500L16.300 7.300L12 12L7.700 7.300ZM6.500 11.500L10.800 16.300L6.500 21L2.200 16.300ZM17.500 11.500L21.800 16.300L17.500 21L13.200 16.300Z" fill="currentColor" stroke-width="1.200"/>'),
  gems: sign('<path d="M7 4.500H17L21.500 10L12 20.500L2.500 10Z" fill="currentColor"/><path d="M4.500 10H19.500M9.500 10L12 18.500L14.500 10L12 5.500Z" stroke="#1b1636" stroke-width="1.500"/>'),
  spikes: filled('<path d="M2 18.200H22V21.800H2ZM3 17.200L6 6.500L9 17.200ZM8.700 17.200L12 1.500L15.300 17.200ZM15 17.200L18 6.500L21 17.200Z"/>'),
  /** Two gems swap, and that makes spikes. */
  ticks: sign('<path d="M2.500 4.500H21.500M18 1.200L21.500 4.500L18 7.800M6 1.200L2.500 4.500L6 7.800"/><path d="M1.500 20.600H22.500V22.800H1.500ZM3 19.800L6.300 12L9.600 19.800ZM8.700 19.800L12 9.400L15.300 19.800ZM14.400 19.800L17.700 12L21 19.800Z" fill="currentColor" stroke="none"/>'),
  bridge: filled('<path d="M2.200 6L5 2.800L7.800 6V21.500H2.200ZM9.200 4.200L12 1L14.800 4.200V21.500H9.200ZM16.200 6L19 2.800L21.800 6V21.500H16.200Z"/><path d="M1 9H23M1 16H23" stroke="#1b1636" stroke-width="2.200"/>'),
  /** A berry on fire. */
  hot: `<svg class="mm-sign" viewBox="0 0 24 24" aria-hidden="true"><g stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"><path d="M12 9.500C16.800 7.800 21.500 10.800 21 15.500C20.500 20 16.500 23 12 23C7.500 23 3.500 20 3 15.500C2.500 10.800 7.200 7.800 12 9.500Z" fill="#ff6fa8"/><path d="M12.800 .8C13.800 4 17.300 5 17.300 8.600C17.300 11.400 15 13.200 12.100 13.200C9.200 13.200 7 11.300 7 8.700C7 6.500 8.800 5.500 8.900 3.300C10.200 4 10.700 5 10.800 6C12 4.600 12.900 2.800 12.800 .8Z" fill="#ff8a3c"/></g><path d="M12.400 6.800C14 8.200 14.800 9 14.600 10.300C14.400 11.400 13.400 12 12.200 12C10.900 12 10 11.200 10 10.100C10.100 8.800 12 8.600 12.400 6.800Z" fill="#ffe27a"/></svg>`,
  anchor: filled(`<path d="${PATHS.anchor}" transform="translate(12 12.200) scale(10)"/>`),
  /** A heart with a fuse: beaten once, it goes off and is there again. */
  stand: filled('<path d="M11.500 22.500C5 18 2.200 14.800 2.200 11.300C2.200 8.600 4.300 6.800 6.700 6.800C8.800 6.800 10.500 7.900 11.500 9.700C12.500 7.900 14.200 6.800 16.300 6.800C18.700 6.800 20.800 8.600 20.800 11.300C20.800 14.800 18 18 11.500 22.500Z"/><path d="M19.300 .2L20.200 3L23 3.900L20.200 4.800L19.300 7.600L18.400 4.800L15.600 3.900L18.400 3Z"/><path d="M11.600 8.800C11.600 5.800 13 4 15.800 4" fill="none" stroke="currentColor" stroke-width="2"/>'),
  /** Fire that gets larger. */
  grows: filled('<path d="M9.500 3.500C10.300 7 14.800 9 14.800 14.500C14.800 18.600 12.300 21.800 8.700 21.800C5.100 21.800 2.200 19 2.200 15.200C2.200 12 4.500 10.600 4.700 7.400C6.300 8.500 6.900 9.700 7 11C8.300 9.300 9.500 6.600 9.500 3.500Z"/><path d="M19 1.500L23.200 7.200H20.500V13.500H17.500V7.200H14.800Z"/>'),
  /** Every hit burns: a sword on fire. */
  sparks: filled('<path d="M2.200 19.200L6.500 14.900L4.600 13L6.300 11.300L12.700 17.700L11 19.400L9.100 17.500L4.800 21.800Z"/><path d="M8.300 12.600L14.600 6.300C14.900 8.200 16.200 9.600 17.700 9.900L11.400 15.700Z"/><path d="M18.600 .3C19.300 3.200 22.800 4.600 22.800 8.300C22.800 10.900 21 12.700 18.700 12.700C16.300 12.700 14.500 10.900 14.500 8.500C14.500 6.300 16.200 5.400 16.300 3.200C17.400 3.900 17.900 4.800 17.900 5.700C18.600 4.300 18.900 2.300 18.600 .3Z"/>'),
  /** A row of gems that strikes. */
  zaps: filled('<path d="M14.200 .8L5.200 10.800H10.200L8.300 16.600L18.800 7H13.300L16.800 .8Z"/><circle cx="3.800" cy="20.500" r="2.500"/><circle cx="9.300" cy="20.500" r="2.500"/><circle cx="14.800" cy="20.500" r="2.500"/><circle cx="20.300" cy="20.500" r="2.500"/>'),
  /** Ice that does not melt. */
  firm: sign('<path d="M8 1.500V14M2.600 4.600L13.400 10.900M13.400 4.600L2.600 10.900" stroke-width="2"/><path d="M13.500 15V13.300A3.700 3.700 0 0 1 20.900 13.300V15" stroke-width="2"/><rect x="11.300" y="15" width="11.700" height="8" rx="1.600" fill="currentColor" stroke="none"/>'),
  /** Room for more: an open box with gems in it. */
  store: filled('<path d="M2 11.500H22L20 22H4Z"/><path d="M7.500 1.500L11 5.800L7.500 10L4 5.800ZM16.500 1.500L20 5.800L16.500 10L13 5.800Z"/>'),
  coin: sign('<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none"/><path d="M7 9.700H16.500M13.800 7L16.500 9.700L13.800 12.400M17 14.700H7.500M10.200 12L7.500 14.700L10.200 17.400" stroke="#1b1636" stroke-width="1.900"/>'),
  claw: sign('<path d="M4 18C5.500 11.500 8 7 12 3M9.500 20.500C11 13.500 13.500 9 17.500 5M16 21C17 16.500 18.500 13.500 21 11" stroke-width="3.400"/>'),
  star: filled('<path d="M12 1.600L15.100 8.200L22.300 9.100L17 14.100L18.400 21.300L12 17.700L5.600 21.300L7 14.100L1.700 9.100L8.900 8.200Z"/>'),
  to: sign('<path d="M3.500 12H20M14 6L20 12L14 18" stroke-width="3"/>'),
  four: sign('<path d="M9.500 4.500L3 14.500H13M9.500 10V19.500M18 8.500V15.500M14.500 12H21.500"/>'),
  // what an arena does: a whole column or row, 3×3 gems, and one gem that makes others like itself
  columns: along(0), rows: along(90), blast: filled([0.4, 8.6, 16.8].map((y) => [0.4, 8.6, 16.8].map((x) => `<rect x="${x}" y="${y}" width="6.800" height="6.800" rx="1.700"/>`).join('')).join('')),
  spread: sign('<path d="M6.500 12L18 4.200M6.500 12H20M6.500 12L18 19.800" stroke-width="2"/><g fill="currentColor" stroke="none"><circle cx="6.200" cy="12" r="5"/><circle cx="18" cy="4.200" r="3.300"/><circle cx="20.300" cy="12" r="3.300"/><circle cx="18" cy="19.800" r="3.300"/></g>'),
  drain: sign('<path d="M12 3L16 7.300L12 11.500L8 7.300ZM6.500 12L10.500 16.300L6.500 20.500L2.500 16.300ZM17.500 12L21.500 16.300L17.500 20.500L13.500 16.300Z" stroke-width="2"/>'),
};

// ---------------------------------------------------------------- monsters

// Every monster has three forms, and Packmates has the same ones. Its loader fetches each of them once, a small file for each, and nothing else
// of that game comes along: the young ones are in art/<id>.js here, the other two in its own folder.

/** The drawing of a form: 0 is the young one, 1 and 2 are what it evolves into. `u` keeps the ids inside apart. Until it is there, a blob stands in. */
export const drawing = (id, form, u) => creature(id, form + 1, u);
export const isLoaded = (id, form) => isDrawn(id, form + 1);
/** Fetches a drawing. Only ids of the roster ever reach import(). */
export const loadForm = (id, form) => (isMonster(id) ? loadCreature(id, form + 1) : Promise.resolve());
/** `then` as soon as a drawing is there, also if the server has refused it at first. */
export const drawnLater = (id, form, then) => { if (isMonster(id)) later(id, form + 1, then); };

/** How much of its place each form fills: a monster grows whenever it evolves, whatever room the drawing itself leaves. */
const TALL = [0.89, 0.96, 1.04];
/** So many times the drawing has to be enlarged for that. */
export const enlarged = (id, form) => TALL[form] / (FILL[id][form] / 100);
