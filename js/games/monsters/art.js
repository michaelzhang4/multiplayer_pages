// Everything drawn that is not a monster: gems, signs, the arena. And the loader for the monsters in art/<id>.js.
// All of this is our own fixed markup. What comes from the partner only ever chooses between these drawings, after vet.js.
import { isMonster, ROSTER } from './roster.js';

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
export const SIGNS = {
  heart: sign('<path d="M12 20.500C5 15.500 2.500 12 2.500 8.500C2.500 5.500 4.800 3.500 7.300 3.500C9.300 3.500 11 4.600 12 6.500C13 4.600 14.700 3.500 16.700 3.500C19.200 3.500 21.500 5.500 21.500 8.500C21.500 12 19 15.500 12 20.500Z" fill="currentColor" stroke="none"/>'),
  shield: sign('<path d="M12 2.500L20.500 5.500V11C20.500 16.500 17 20 12 22C7 20 3.500 16.500 3.500 11V5.500Z" fill="currentColor" stroke="none"/>'),
  swap: sign('<path d="M4 8.500H19M15 4.500L19 8.500L15 12.500M20 15.500H5M9 11.500L5 15.500L9 19.500"/>'),
  sword: sign('<path d="M20.500 3.500L9.500 14.500M20.500 3.500H16L8 12M20.500 3.500V8L12 16M5.500 12.500L11.500 18.500M8 16L3.500 20.500"/>'),
  flame: sign('<path d="M12.500 2C13.500 6 18.500 8.500 18.500 14.500C18.500 18.700 15.600 22 12 22C8.400 22 5.500 19 5.500 15C5.500 11.500 8 10 8.200 6.500C10 7.700 10.500 9 10.600 10.500C12 8.500 13 5.500 12.500 2Z" fill="currentColor" stroke="none"/>'),
  snow: sign('<path d="M12 2.500V21.500M3.800 7.250L20.200 16.750M20.200 7.250L3.800 16.750M9.500 4L12 6.500L14.500 4M9.500 20L12 17.500L14.500 20M4 10.500L7 9L6.500 5.800M20 13.500L17 15L17.500 18.200M20 10.500L17 9L17.500 5.800M4 13.500L7 15L6.500 18.200" stroke-width="1.900"/>'),
  again: sign('<path d="M19.500 12A7.500 7.500 0 1 1 16.500 6M17 2.500V6.500H13"/>'),
  double: sign('<path d="M3.500 8L10 16M10 8L3.500 16"/><path d="M14 10.500C14 8.800 15.300 8 17 8C18.800 8 20 9 20 10.500C20 12.500 14.500 14 14 16H20.500"/>'),
};

// ---------------------------------------------------------------- the arena at night

const rand = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
function stars() {
  const r = rand(11);
  return Array.from({ length: 90 }, () => { const s = r(); return `<circle cx="${Math.round(r() * 1600)}" cy="${Math.round(r() ** 1.4 * 470)}" r="${(0.8 + s * 1.5).toFixed(1)}" opacity="${(0.35 + s * 0.6).toFixed(2)}"/>`; }).join('');
}
function firs(y, from, to, size, seed) {
  const r = rand(seed);
  let d = `M${from} ${y + 60}`;
  for (let x = from; x < to;) { const w = size * (0.5 + r() * 0.5), h = size * (1.1 + r() * 1.4); d += `L${Math.round(x)} ${y}L${Math.round(x + w / 2)} ${Math.round(y - h)}L${Math.round(x + w)} ${y}`; x += w * 0.92; }
  return `${d}L${to} ${y + 60}Z`;
}
/** Lanterns along the wall: the left half burns in my colour, the right half in my partner's. */
const lanterns = [90, 250, 410, 570, 1030, 1190, 1350, 1510].map((x, i) => {
  const y = Math.round(556 - 36 * (Math.abs(x - 800) / 800) ** 2 * 1.6);
  return `<g transform="translate(${x} ${y})" class="${i < 4 ? 'is-mine' : 'is-theirs'}"><circle class="mm-halo" r="92" cy="-22" fill="url(#mm-halo-${i < 4 ? 'm' : 't'})"/><path d="M-5 26V-8H5V26Z" fill="#17142f"/><path d="M-11 -34H11L8 -8H-8Z" fill="currentColor"/><path class="mm-core" d="M-4 -30H3L2 -12H-3Z" fill="#fff"/><path d="M-14 -34L0 -44L14 -34Z" fill="#17142f"/></g>`;
}).join('');

export const ARENA_SVG = `<svg class="mm-arena" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>
<linearGradient id="mm-sky" x2="0" y2="1"><stop offset="0" stop-color="#0c0d2b"/><stop offset=".34" stop-color="#1e1d52"/><stop offset=".6" stop-color="#43337a"/><stop offset=".72" stop-color="#7d4b8c"/></linearGradient>
<linearGradient id="mm-ground" x2="0" y2="1"><stop offset="0" stop-color="#2d3f63"/><stop offset=".45" stop-color="#1e2a4b"/><stop offset="1" stop-color="#10142b"/></linearGradient>
${['m', 't'].map((k) => `<radialGradient id="mm-halo-${k}" class="${k === 'm' ? 'is-mine' : 'is-theirs'}"><stop offset="0" stop-color="currentColor" stop-opacity=".75"/><stop offset=".3" stop-color="currentColor" stop-opacity=".3"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>`).join('')}
<radialGradient id="mm-field" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="#5a7da6" stop-opacity=".55"/><stop offset="1" stop-color="#31456f" stop-opacity="0"/></radialGradient>
</defs>
<path fill="url(#mm-sky)" d="M0 0H1600V900H0z"/>
<g fill="#fff">${stars()}</g>
<path d="M0 520L130 400L240 470L380 330L520 460L640 380L760 480L900 350L1040 470L1170 390L1300 480L1430 350L1600 470V640H0Z" fill="#33296a"/>
<path d="M380 330L430 376L400 392L368 372L342 368ZM900 350L942 388L912 402L884 384L866 386ZM1430 350L1474 384L1440 400L1412 380L1398 378Z" fill="#8f7cc4" opacity=".6"/>
<path d="${firs(560, -20, 1620, 46, 5)}" fill="#241d52"/>
<path d="${firs(590, -20, 1620, 66, 9)}" fill="#1a1642"/>
<path d="M0 520C400 584 1200 584 1600 520V660H0Z" fill="#231f4b"/><path d="M0 520C400 584 1200 584 1600 520V536C1200 600 400 600 0 536Z" fill="#3d3674"/>
${lanterns}
<path d="M0 604C400 640 1200 640 1600 604V900H0Z" fill="url(#mm-ground)"/><path d="M0 604C400 640 1200 640 1600 604V612C1200 648 400 648 0 612Z" fill="#48618f" opacity=".7"/>
<ellipse cx="800" cy="770" rx="760" ry="126" fill="url(#mm-field)"/>
<g fill="none" stroke="#a9c8ea" stroke-opacity=".3" stroke-width="5"><ellipse cx="800" cy="768" rx="700" ry="106"/><ellipse cx="800" cy="768" rx="180" ry="30"/><path d="M800 662V738M800 798V874"/></g>
</svg>`;

// ---------------------------------------------------------------- monsters

/** Stands in while a drawing loads, and for one that does not exist yet. */
function placeholder(id) {
  const { main, dark } = TONES[ROSTER[id].gems[0]];
  const blob = (s) => (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg"><g data-part="body" id="${u}-b" style="transform-origin:120px 222px"><path transform="translate(120 222) scale(${s}) translate(-120 -222)" d="M36 222C22 130 70 78 122 78C176 78 220 130 206 222Z" fill="${main}" stroke="${INK}" stroke-width="6"/><g data-part="head" style="transform-origin:120px 150px"><g data-part="eyes" style="transform-origin:140px 160px" fill="${dark}"><circle cx="124" cy="${240 - 84 * s}" r="${10 * s}"/><circle cx="164" cy="${240 - 84 * s}" r="${10 * s}"/></g></g></g></svg>`;
  return { base: blob(0.9), evolved: blob(1.4) };
}

const loaded = new Map(), loading = new Map();
export const formsOf = (id) => loaded.get(id) ?? placeholder(id);
export const isLoaded = (id) => loaded.has(id);
/** Fetches a drawing once. Only ids of the roster ever reach import(). */
export function loadMonster(id) {
  if (!isMonster(id)) return Promise.resolve();
  if (!loading.has(id)) {
    loading.set(id, import(`./art/${id}.js`).then((m) => { if (m.default?.base && m.default?.evolved) loaded.set(id, m.default); }, () => { loading.delete(id); }));
  }
  return loading.get(id);
}
