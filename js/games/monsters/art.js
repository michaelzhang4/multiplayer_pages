// Everything drawn that is not a monster or an arena: gems and signs. And the way to the drawings of the monsters.
// All of this is our own fixed markup. What comes from the partner only ever chooses between these drawings, after vet.js.
import { creature, drawnLater as later, isDrawn, loadCreature } from '../packmates/art/creatures.js';
import { FILL } from '../packmates/art/fill.js';
import { isMonster } from './roster.js';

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

/** Ice over a gem. */
export const ICE_SVG = '<svg class="mm-ice" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 3H41L45 8V40L41 45H7L3 40V8Z" fill="#c9f1ff" fill-opacity=".5" stroke="#effcff" stroke-width="2.500" stroke-linejoin="round"/><path d="M3 8L15 14V34L3 40M45 8L34 15V33L45 40M15 14L34 15M15 34L34 33" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.800"/><path d="M9 12V22M12.500 8.500H20" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';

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
  back: sign('<path d="M9 4L3.500 9.500L9 15M3.500 9.500H15A5 5 0 0 1 15 19.500H8.500"/>'),
  double: sign('<path d="M3.500 8L10 16M10 8L3.500 16"/><path d="M14 10.500C14 8.800 15.300 8 17 8C18.800 8 20 9 20 10.500C20 12.500 14.500 14 14 16H20.500"/>'),
  burst: sign('<path d="M12.500 1.500L14.500 7.500L20.500 4L18 10L23 12.500L17.500 14.500L19.500 20.500L14 17.300L11.500 22.500L9.500 17L3.500 19.500L6.300 13.800L1 11.500L6.800 9.500L4.500 4L10.300 7.300Z" fill="currentColor" stroke="none"/>'),
  charge: sign('<path d="M12 2.500L16.300 7.300L12 12L7.700 7.300ZM6.500 11.500L10.800 16.300L6.500 21L2.200 16.300ZM17.500 11.500L21.800 16.300L17.500 21L13.200 16.300Z" fill="currentColor" stroke-width="1.200"/>'),
  gems: sign('<path d="M7 4.500H17L21.500 10L12 20.500L2.500 10Z" fill="currentColor"/><path d="M4.500 10H19.500M9.500 10L12 18.500L14.500 10L12 5.500Z" stroke="#1b1636" stroke-width="1.500"/>'),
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
