// The city: a canal street at night. Fifteen windows light up as spies are found, the tower clock runs from evening to six,
// and the sky turns towards dawn. Static markup; the view only sets classes and the variables --t, --hour and --dawn.
// The drawing is 340 wide and 200 high. Everything that matters is inside; the street runs on to both sides for wide screens.
import { createRng } from '../../core/rng.js';
import { spyShape } from './art.js';

const n1 = (n) => Math.round(n * 10) / 10;
const rect = (x, y, w, h, color, rx = 0) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${color}"${rx ? ` rx="${rx}"` : ''}/>`;
const path = (d, color) => `<path d="${d}" fill="${color}"/>`;
const stroke = (d, color, w = 1) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const CREAM = '#efe0c2', GROUND = 172;

// ---------------------------------------------------------------- the five houses

/** Each house has one window per floor. `side` says where the front door is on the ground floor. */
const HOUSES = [
  { x: 6, w: 64, top: 60, wall: '#93443b', dark: '#73332d', rows: [68, 101, 136], side: 1, style: 'shutters', extra: '#2f5a4c' },
  { x: 71, w: 62, top: 66, wall: '#3a5d97', dark: '#2b4777', rows: [73, 105, 137], side: -1, style: 'flowers', extra: '#e07a8a' },
  { x: 134, w: 72, top: 55, wall: '#b07a35', dark: '#8a5c25', rows: [64, 99, 136], side: 1, style: 'arch', extra: '#8a5c25' },
  { x: 207, w: 62, top: 70, wall: '#2f756b', dark: '#225850', rows: [76, 107, 138], side: -1, style: 'shutters', extra: '#d9a04e' },
  { x: 270, w: 64, top: 60, wall: '#71508f', dark: '#573b70', rows: [68, 101, 136], side: 1, style: 'balcony', extra: '#2b2140' },
];
const WIN = { w: 34, h: 27 };

/** In the order in which they light up: scattered, so that every find changes another part of the street. */
export const WINDOWS = [7, 3, 11, 1, 12, 5, 9, 14, 0, 8, 10, 2, 13, 4, 6].map((k) => {
  const h = HOUSES[Math.floor(k / 3)], floor = k % 3, middle = h.x + (h.w - WIN.w) / 2;
  return { house: Math.floor(k / 3), arch: h.style === 'arch', x: floor === 2 ? middle - h.side * 8 : middle, y: h.rows[floor] };
});

const ROOFS = [
  // stepped gable
  ({ x, w, top, wall, dark }) => {
    const steps = [[0, 0], [8, -7], [16, -14], [24, -21]];
    return steps.map(([dx, dy]) => rect(x + dx, top + dy, w - 2 * dx, 9, wall)).join('') + steps.map(([dx, dy]) => rect(x + dx - 1, top + dy - 1.500, w - 2 * dx + 2, 2.200, CREAM)).join('')
      + `<circle cx="${x + w / 2}" cy="${top - 9}" r="4.200" fill="${dark}" stroke="${CREAM}" stroke-width="1.200"/>`;
  },
  // pointed gable with a chimney
  ({ x, w, top, wall, dark }) => rect(x + 9, top - 25, 8, 18, dark) + rect(x + 7.500, top - 27, 11, 3, CREAM)
    + path(`M${x} ${top + 1}L${x + w / 2} ${top - 27}L${x + w} ${top + 1}Z`, wall) + stroke(`M${x - 1} ${top}L${x + w / 2} ${top - 27}L${x + w + 1} ${top}`, CREAM, 2.200)
    + `<circle cx="${x + w / 2}" cy="${top - 9}" r="4.800" fill="${dark}" stroke="${CREAM}" stroke-width="1.200"/>` + stroke(`M${x + w / 2} ${top - 13.800}v9.600M${x + w / 2 - 4.800} ${top - 9}h9.600`, CREAM, .9),
  // bell gable
  ({ x, w, top, wall, dark }) => {
    const m = x + w / 2, d = `M${x} ${top + 1}C${x + 13} ${top - 1} ${x + 12} ${top - 13} ${x + 20} ${top - 17}C${m - 9} ${top - 19} ${m - 9} ${top - 27} ${m} ${top - 27}S${m + 9} ${top - 19} ${x + w - 20} ${top - 17}C${x + w - 12} ${top - 13} ${x + w - 13} ${top - 1} ${x + w} ${top + 1}`;
    return path(`${d}Z`, wall) + stroke(d, CREAM, 2.200) + path(`M${m - 4} ${top - 5}v-6a4 4 0 0 1 8 0v6z`, dark) + stroke(`M${m - 4} ${top - 5}v-6a4 4 0 0 1 8 0v6z`, CREAM, 1.200);
  },
  // mansard roof with a dormer
  ({ x, w, top, dark }) => path(`M${x - 1} ${top + 1}L${x + 7} ${top - 17}H${x + w - 7}L${x + w + 1} ${top + 1}Z`, '#34405f') + stroke(`M${x + 7} ${top - 17}H${x + w - 7}`, CREAM, 1.600)
    + rect(x + w - 17, top - 27, 7, 12, dark) + rect(x + w - 18.500, top - 29, 10, 2.600, CREAM)
    + path(`M${x + 19} ${top - 1}V${top - 9}L${x + 27} ${top - 15}L${x + 35} ${top - 9}V${top - 1}Z`, dark) + stroke(`M${x + 18} ${top - 8}L${x + 27} ${top - 15}L${x + 36} ${top - 8}`, CREAM, 1.500) + rect(x + 23.500, top - 8, 7, 6, '#141b36'),
  // flat roof with a cornice
  ({ x, w, top, wall, dark }) => rect(x, top - 9, w, 11, wall) + rect(x + 4, top - 6, w - 8, 5, dark) + rect(x - 2, top - 12, w + 4, 3.600, CREAM) + rect(x - .500, top - .600, w + 1, 1.800, CREAM),
];

function facade(h, k) {
  const { x, w, top, wall, dark, rows, side, style, extra } = h;
  let s = rect(x, top, w, GROUND - top, wall) + ROOFS[k](h);
  // a little brickwork
  const rng = createRng(`bricks${k}`);
  for (let i = 0; i < 9; i++) s += rect(x + 3 + rng.next() * (w - 12), top + 6 + rng.next() * 96, 5.500, 1.900, dark, .6);
  rows.forEach((y, floor) => {
    const wx = floor === 2 ? x + (w - WIN.w) / 2 - side * 8 : x + (w - WIN.w) / 2;
    if (floor < 2 && style === 'shutters') s += [wx - 11, wx + WIN.w + 2.500].map((sx) => rect(sx, y - .500, 8.500, WIN.h + 1, extra, 1) + stroke([5, 10, 15, 20].map((d) => `M${sx + 2} ${y + d}h4.500`).join(''), wall, 1)).join('');
    if (floor < 2 && style === 'arch') s += stroke(`M${wx - 3} ${y + 8}Q${wx + WIN.w / 2} ${y - 13} ${wx + WIN.w + 3} ${y + 8}`, dark, 3);
    s += rect(wx - 3, y + WIN.h + 1, WIN.w + 6, 2.400, CREAM, .8);
  });
  const dx = side > 0 ? x + w - 16.500 : x + 4.500;
  s += path(`M${dx} ${GROUND}V145a6 6 0 0 1 12 0V${GROUND}Z`, '#1f1a2c') + stroke(`M${dx} ${GROUND}V145a6 6 0 0 1 12 0V${GROUND}`, CREAM, 1.400) + `<circle cx="${dx + (side > 0 ? 2.800 : 9.200)}" cy="159" r=".9" fill="#e9b44c"/>`;
  s += rect(dx - 2, GROUND - 2.400, 16, 2.400, '#8b93ab');
  return s + rect(x + w - .500, top, 1.500, GROUND - top, '#0d1226');
}

/** Things that hang in front of the windows. */
function trimmings({ x, w, rows, style, extra }, k) {
  const wx = x + (w - WIN.w) / 2;
  if (style === 'flowers') return rows.slice(0, 2).map((y) => rect(wx - 1, y + WIN.h - 1, WIN.w + 2, 4.500, '#5b3b2c', 1) + Array.from({ length: 9 }, (_, i) => `<circle cx="${wx + 1 + i * 4}" cy="${n1(y + WIN.h - 2 - (i % 2) * 1.500)}" r="2" fill="${i % 3 ? extra : i % 2 ? '#f0c86a' : '#5fa06a'}"/>`).join('')).join('');
  if (style === 'balcony') return rows.slice(0, 2).map((y) => rect(wx - 5, y + WIN.h + .500, WIN.w + 10, 2.600, extra) + stroke(`M${wx - 4} ${y + WIN.h - 7}h${WIN.w + 8}` + Array.from({ length: 11 }, (_, i) => `M${n1(wx - 4 + i * 4.200)} ${y + WIN.h - 7}v8`).join(''), extra, 1.100)).join('');
  return k === 2 ? rect(x + 6, 131, w - 12, 2.200, CREAM) : '';
}

const glass = (arch) => (arch ? `M0 ${WIN.h}V9Q${WIN.w / 2} -8 ${WIN.w} 9V${WIN.h}Z` : `M0 0H${WIN.w}V${WIN.h}H0Z`);
const windowSVG = ({ x, y, arch }, k) => `<g class="ws-win" data-win="${k}" transform="translate(${n1(x)} ${y})"><ellipse class="halo" cx="17" cy="14" rx="40" ry="35" fill="url(#ws-halo)"/>`
  + `<path class="glass" d="${glass(arch)}"/><g class="room"></g><path class="bars" d="M17 ${arch ? 1 : 0}V${WIN.h}M0 ${arch ? 11 : 9}H${WIN.w}" /><path class="frame" d="${glass(arch)}"/></g>`;

/** What is behind a lit window: lamplight, and somebody who thinks nobody can see them. */
export const roomSVG = (spy) => `<path d="M0 0h6q1 14-4 24l-2 3zM34 0h-6q-1 14 4 24l2 3z" fill="#e08f2a" opacity=".55"/><svg x="1" y="0" width="32" height="27" viewBox="3 1 58 56" preserveAspectRatio="xMidYMax meet"><g class="shade">${spyShape(spy)}</g></svg>`;

// ---------------------------------------------------------------- the rest of the town

function neighbours(from, to, seed) {
  const rng = createRng(seed);
  let s = '', lights = '';
  for (let x = from; x < to;) {
    const w = 38 + rng.int(26), h = 58 + rng.int(44), y = GROUND - h, c = rng.pick(['#1f2a52', '#232e59', '#1b254a', '#273260']), m = x + w / 2;
    s += rect(x, y, w, h, c);
    s += [
      () => path(`M${x} ${y}L${m} ${y - 20}L${x + w} ${y}Z`, c),
      () => rect(x + 7, y - 7, w - 14, 8, c) + rect(x + 14, y - 14, w - 28, 8, c),
      () => path(`M${x} ${y}C${x + 12} ${y - 2} ${x + 10} ${y - 17} ${m} ${y - 18}S${x + w - 12} ${y - 2} ${x + w} ${y}Z`, c),
      () => rect(x - 1.500, y - 3, w + 3, 3.500, '#303c6e') + rect(x + 8, y - 11, 6, 9, c),
      () => path(`M${x} ${y}L${x + 7} ${y - 13}H${x + w - 7}L${x + w} ${y}Z`, '#19224a'),
    ][rng.int(5)]();
    const cols = w > 52 ? 3 : 2, step = (w - 8) / cols;
    for (let wy = y + 8; wy < GROUND - 22; wy += 19) for (let i = 0; i < cols; i++) lights += `<rect x="${n1(x + 4 + step * i + (step - 9) / 2)}" y="${wy}" width="9" height="11" rx="1" style="--d:${(rng.next() * 1.8).toFixed(2)}s"/>`;
    s += rect(x + w - 1, y, 1, h, '#10162f');
    x += w;
  }
  return `<g>${s}</g><g class="ws-others">${lights}</g>`;
}

function hills(seed, base, low, high, color) {
  const rng = createRng(seed);
  let d = `M-760 ${GROUND}`;
  for (let x = -760; x < 1100;) {
    const w = 14 + rng.int(26), y = base - low - rng.int(high - low), roof = rng.int(6);
    d += `L${x} ${y}` + (roof === 0 ? `L${x + w / 2} ${y - 22}` : roof === 1 ? `Q${x + w / 2} ${y - 18} ${x + w} ${y}` : roof === 2 ? `L${x + w / 2} ${y - 7}` : '') + `L${x + w} ${y}`;
    x += w;
  }
  return path(`${d}V${GROUND}Z`, color);
}

const BOX = 'viewBox="0 0 340 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true"';

/** The night sky in four layers. Three of them twinkle, each as a whole: fading a layer is work for the graphics chip,
    while anything that moves inside the big drawing would repaint all of it sixty times a second. */
export function starsSVG() {
  const rng = createRng('stars'), layers = ['', '', '', ''];
  for (let i = 0; i < 120; i++) layers[i % 6 < 3 ? 1 + (i % 6) : 0] += `<circle cx="${n1(-760 + rng.next() * 1860)}" cy="${n1(2 + rng.next() ** 1.4 * 92)}" r="${n1(.5 + rng.next() * .9)}"/>`;
  return layers.map((s) => `<svg class="ws-scene" ${BOX} fill="#fff4dc">${s}</svg>`).join('');
}

/** Where the clock is. */
export const CLOCK = { x: 207, y: 33 };
export const towerSVG = () => {
  const { x, y } = CLOCK, ticks = Array.from({ length: 12 }, (_, i) => `<path d="M${x} ${y - 11.600}v${i % 3 ? 1.700 : 2.900}" transform="rotate(${i * 30} ${x} ${y})"/>`).join('');
  return rect(x - 16.500, y - 14, 33, 80, '#5a6796') + rect(x + 9, y - 14, 7.500, 80, '#465180') + path(`M${x - 20} ${y - 14}L${x} ${y - 33}L${x + 20} ${y - 14}Z`, '#5fa38e') + path(`M${x + 7} ${y - 14}L${x} ${y - 33}L${x + 20} ${y - 14}Z`, '#457f6f') + stroke(`M${x} ${y - 32}v-6`, '#8f9ac4', 1.200)
    + rect(x - 19, y - 15.500, 38, 3, '#aab3d4') + rect(x - 19, y + 15.500, 38, 3, '#aab3d4')
    + `<circle class="ws-clock-glow" cx="${x}" cy="${y}" r="27" fill="url(#ws-halo)"/><circle cx="${x}" cy="${y}" r="13.800" fill="#fff3d3" stroke="#2b3357" stroke-width="1.800"/>`
    + `<g stroke="#5d5470" stroke-width="1.100" stroke-linecap="round">${ticks}</g>`
    + `<g class="ws-hand ws-hand--hour"><path d="M${x} ${y + 2}V${y - 7.300}" stroke="#23203a" stroke-width="2.700" stroke-linecap="round"/></g>`
    + `<g class="ws-hand ws-hand--minute"><path d="M${x} ${y + 2.500}V${y - 10.600}" stroke="#23203a" stroke-width="1.500" stroke-linecap="round"/></g><circle cx="${x}" cy="${y}" r="1.700" fill="#c9503f"/>`;
};

const lamppost = (x) => `<circle cx="${x}" cy="150" r="13" fill="url(#ws-halo)" opacity=".75"/>` + rect(x - .9, 151, 1.800, 22, '#0e1329') + path(`M${x - 3} 147h6l-1.200 6h-3.600z`, '#ffd98a') + path(`M${x - 4} 147.500L${x} 143.500L${x + 4} 147.500Z`, '#0e1329');

const boat = (x, c) => path(`M${x} 183h58l-7 9H${x + 6}z`, c) + rect(x + 16, 175, 24, 8.500, '#33406e', 1.500) + rect(x + 20, 177.500, 5, 3.600, '#141b36') + rect(x + 28, 177.500, 5, 3.600, '#141b36') + stroke(`M${x + 1} 184.500h56`, CREAM, 1);

const cat = `<g class="ws-cat" transform="translate(296 38.500)"><path class="tail" d="M8.500 9Q14 9.500 12.500 4" fill="none" stroke="#0c0f20" stroke-width="1.700" stroke-linecap="round"/><path d="M1.500 10C.5 5.500 2.500 4 3 3L2.500 -.5L4.500 .8H6.500L8.500 -.5L8 3C8.500 5 10.500 6.500 9.500 10Z" fill="#0c0f20"/><circle cx="4.500" cy="2.300" r=".55" fill="#ffd358"/><circle cx="6.600" cy="2.300" r=".55" fill="#ffd358"/></g>`;

const water = () => {
  const rng = createRng('water');
  let waves = '';
  for (let i = 0; i < 90; i++) { const x = -760 + rng.next() * 1860, y = 184 + rng.next() * 17; waves += `M${n1(x)} ${n1(y)}q4-1.600 8 0t8 0`; }
  return rect(-760, 180, 1860, 90, '#101a3c')
    + `<g clip-path="url(#ws-canal)">${HOUSES.map(({ x, w }, k) => `<g class="ws-shine" data-house="${k}"><ellipse cx="${x + w / 2}" cy="180" rx="${w * .56}" ry="25" fill="url(#ws-shine)"/></g>`).join('')}</g>`
    + stroke(waves, '#3a4c86', 1) + stroke('M20 186h22M76 190h26M150 186.500h34M222 191h24M284 187h30M36 194h20M170 195h22M300 196h18', '#101a3c', 1.500);
};

const glow = (id, stops) => `<radialGradient id="${id}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
/** The lamplight that windows, street lamps and the clock refer to. */
export const haloSVG = () => glow('ws-halo', [[0, '#ffc65c', .62], [.55, '#ffb347', .2], [1, '#ffb347', 0]]);

export function sceneSVG() {
  return `<svg class="ws-scene" ${BOX}><defs>${haloSVG()}`
    + glow('ws-shine', [[0, '#ffd27a', .95], [.4, '#ffbd55', .5], [1, '#ffb347', 0]]) + glow('ws-sun', [[0, '#ffe2a0', .95], [.35, '#ff9c5a', .5], [1, '#ff7a55', 0]]) + '<clipPath id="ws-canal"><path d="M-760 180.500H1100V270H-760z"/></clipPath></defs>'
    + '<g class="ws-moon"><circle r="24" fill="#fff4dc" opacity=".07"/><circle r="17" fill="#fff4dc" opacity=".09"/><circle r="10.500" fill="#fdf0d2"/><g fill="#e3d2ab"><circle cx="-3.500" cy="-3" r="2.400"/><circle cx="3.800" cy="1.500" r="1.700"/><circle cx="-1.500" cy="4.800" r="1.400"/></g></g>'
    + '<g class="ws-sun"><circle r="95" fill="url(#ws-sun)"/><circle r="15" fill="#ffd98a"/></g>'
    + `<g class="ws-hills">${hills('far', GROUND, 66, 112, '#1a2350')}</g>`
    + `<g class="ws-tower">${towerSVG()}</g>`
    + `<g class="ws-street">${neighbours(-760, 5, 'left street')}${neighbours(335, 1100, 'right street')}</g>`
    + HOUSES.map(facade).join('') + cat
    + WINDOWS.map(windowSVG).join('') + HOUSES.map(trimmings).join('')
    + rect(-760, GROUND, 1860, 8.500, '#46507a') + rect(-760, GROUND, 1860, 1.600, '#7c88b8') + stroke(Array.from({ length: 78 }, (_, i) => `M${-756 + i * 24} 175v5`).join(''), '#343d63', 1)
    + water() + [-300, -196, -92, 3.500, 70.500, 270, 336.500, 432, 536, 640].map(lamppost).join('') + boat(-176, '#8a3f3a') + boat(414, '#2f6d64') + boat(-420, '#3b5a8f') + boat(700, '#8a3f3a') + '</svg>';
}
