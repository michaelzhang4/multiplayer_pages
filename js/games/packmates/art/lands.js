// The three lands and what their nine rulers do to them. One picture lies behind both boards: the upper one is farther away, the lower one nearer.
//
// Everything is measured in the height of both boards together, which is 1000: the upper board is 0 to 500, the lower one 500 to 1000, and x = 0 is the
// middle. So a wide window only sees more to the left and right, and the ground stays under everybody's feet. Most of it are drawings as wide as the window
// that stand still (`sheet`), and the few things that move are small elements of their own (`it`). `edge` keeps to the left or right side of the window.
import { el } from '../../../core/dom.js';

const W = 2600; // half of what is drawn: enough for a window five times as wide as high

export const REGIONS = ['sea', 'volcano', 'sky'];
export const RULERS = { beamouth: 'sea', nautilstrom: 'sea', tortoracle: 'sea', ashcendant: 'volcano', obscuram: 'volcano', rockabilla: 'volcano', rocumulus: 'sky', thunderhart: 'sky', moonarch: 'sky' };

// ---------------------------------------------------------------- a small box of tools

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const rand = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const P = (fill, d, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const L = (stroke, width, d, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const G = (more, ...inner) => `<g ${more}>${inner.join('')}</g>`;
const band = (fill, y, y2) => `<rect x="${-W}" y="${y}" width="${2 * W}" height="${r1(y2 - y)}" fill="${fill}"/>`;
const stops = (list) => list.map(([at, c, a = 1]) => `<stop offset="${at}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('');
/** A colour that changes from y to y2: [[0, '#fff'], [1, '#000', .5]]. */
const fade = (id, y, y2, list) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y}" y2="${y2}">${stops(list)}</linearGradient>`;
const glow = (id, x, y, r, list) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${stops(list)}</radialGradient>`;

const parts = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** The colour between two. */
const mix = (a, b, t) => { const x = parts(a), y = parts(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const light = (c, t) => mix(c, '#ffffff', t);

/** The edge of water, sand or grass from one side to the other: low humps, no two alike. */
function wavy(y, amp, len, seed, from = -W, to = W) {
  const r = rand(seed);
  let x = from, d = `M${x} ${y}`;
  while (x < to) { const w = len * (0.7 + r() * 0.6), a = amp * (0.5 + r()); d += `q${r1(w / 4)} ${r1(-a)} ${r1(w / 2)} 0t${r1(w / 2)} 0`; x += w; }
  return d;
}
const down = (line, y) => `${line}V${y}H${-W}Z`;
/** Something round that nobody has drawn with a compass: a pool, a patch, a stone. */
function blob(x, y, rx, ry, seed, n = 8, rough = 0.18) {
  const r = rand(seed), p = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, k = 1 - rough + r() * 2 * rough; return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]; });
  const m = (i) => { const [a, b] = p[i % n], [c, d] = p[(i + 1) % n]; return `${r1((a + c) / 2)} ${r1((b + d) / 2)}`; };
  return `M${m(n - 1)}${p.map(([a, b], i) => `Q${r1(a)} ${r1(b)} ${m(i)}`).join('')}Z`;
}
/** Puffs from point to point: every stretch of the outline swells outwards. For clouds and foam. `on`: the line goes on from where it is. */
const puffs = (pts, k = 0.6, on = false) => pts.map(([x, y], i) => { if (!i) return on ? '' : `M${r1(x)} ${r1(y)}`; const [a, b] = pts[i - 1], q = r1(Math.max(1, Math.hypot(x - a, y - b) * k)); return `A${q} ${q} 0 0 1 ${r1(x)} ${r1(y)}`; }).join('');
/** Forks again and again: corals and roots. */
function twigs(x, y, len, lean, depth, r) {
  const x2 = x + Math.sin(lean) * len, y2 = y - Math.cos(lean) * len;
  let d = `M${r1(x)} ${r1(y)}L${r1(x2)} ${r1(y2)}`;
  if (depth) for (const side of [-1, 1]) d += twigs(x2, y2, len * (0.6 + r() * 0.25), lean + side * (0.3 + r() * 0.35), depth - 1, r);
  return d;
}

// ---------------------------------------------------------------- colours. A ruler changes them a little in its first fight and all the way in its third

const SEA = { sky: '#bfe6ee', low: '#fff0d6', sun: '#fffbea', rim: '#f4fffb', w1: '#bdf0e6', w2: '#7fd3d4', w3: '#49a9bb', ray: '#ffffff', weed: '#5bb9b9', reef: '#8fa9c0', coral: '#e0a3b0', foam: '#fdfff8', wet: '#d3dcc4', sand: '#f3e0ba', sand2: '#e3c795', mark: '#d9ba86', edge: '#c79f6b', edge2: '#a67d56', creek: '#8edad2', creek2: '#5fbcc4', near: '#efd7a8', near2: '#d8b57d', mark2: '#cba56e', rock: '#a392a6', rock2: '#7d6d8b', fish: '#3d8fa6', warm: '#f2a468', plank: '#c69a70', plank2: '#8f6a4c', sail: '#fffaf0', sail2: '#f5c6a4' };
const VOLCANO = { sky: '#c67f86', low: '#ffdcb0', sun: '#fff6e6', p1: '#dfa9a2', p2: '#a8768c', p3: '#754c72', p4: '#4a3058', lava: '#ffe08a', lava2: '#ff9a45', lava3: '#df5636', haze: '#ffe9d4', floor: '#bd9ca8', floor2: '#987689', mark: '#86647f', edge: '#5f4160', edge2: '#412b49', near: '#a08095', near2: '#765674', mark2: '#654763', rock: '#5f4468', rock2: '#42304f', cloud: '#e6a79c', spring: '#7fe0d6', spring2: '#3fb9bd', springrim: '#ffd59a' };
const SKY = { top: '#3f62b8', sky: '#93c4f0', low: '#fff6e2', star: '#ffffff', thread: '#ffe6ae', c1: '#ffffff', c2: '#dfeafc', c3: '#b7cbef', grass: '#b5e3d2', grass2: '#86c6bd', mark: '#74b4ae', edge: '#a9a7cf', edge2: '#7f7cae', near: '#a5dccb', near2: '#74b8b2', mark2: '#62a5a2', stone: '#d9e6ea', tree: '#7fc7b0', wood: '#a88f97', wall: '#f7efe6', roof: '#e58f86', sun: '#ffe9a8', sail: '#fff8ea', rope: '#c9a27c', plank: '#e0bd93', plank2: '#b38a68' };

const MOODS = {
  beamouth: { sky: '#26336e', low: '#5f74ad', sun: '#ffe9a0', rim: '#a9c6e6', w1: '#7ea6cc', w2: '#4d7bae', w3: '#2e5288', ray: '#ffe9a0', weed: '#3b6699', reef: '#4a5f94', coral: '#8a6f9e', foam: '#d3e2f2', wet: '#a9b4c9', sand: '#c3c4cc', sand2: '#a3a3b8', mark: '#9594ad', edge: '#7f7d9d', edge2: '#5e5b80', creek: '#6b98c1', creek2: '#46729f', near: '#b3b2c2', near2: '#8f8ca9', mark2: '#807d9c' },
  nautilstrom: { sky: '#f7bd9c', low: '#ffe3c2', w1: '#a5e9f2', w2: '#4fb4e6', w3: '#2e78c8', weed: '#3c93cf', reef: '#6b8ad0', coral: '#f0846c', wet: '#cfd5cc', sand: '#f8dcb8', sand2: '#e9b98f', mark: '#dfa67c', edge: '#cd8464', edge2: '#a45f56', creek: '#77cdea', creek2: '#3f9bdc', near: '#f3cfa6', near2: '#dfa67e', mark2: '#cf9169' },
  tortoracle: { sky: '#b9cfc8', low: '#eef2e0', sun: '#f6f7e8', w1: '#bfe0cd', w2: '#7db8a8', w3: '#467f82', weed: '#4f8f8c', reef: '#5f7f8c', coral: '#a98a92', wet: '#c6cdbb', sand: '#dcd7bf', sand2: '#c1b795', mark: '#ada383', edge: '#8f8a78', edge2: '#66695f', creek: '#9cc9b8', creek2: '#67a098', near: '#d2cbae', near2: '#b1a784', mark2: '#9c9373' },
  ashcendant: { sky: '#ff9470', low: '#ffe39f', sun: '#fff3b8', p1: '#f7b79c', p2: '#d0808a', p3: '#9c4f74', p4: '#662f58', lava: '#fff0a0', lava2: '#ffa63f', lava3: '#ee5238', haze: '#ffe5b4', floor: '#dba59f', floor2: '#bd8290', mark: '#a86d84', near: '#bf8a94', near2: '#9a6480', mark2: '#85526f' },
  obscuram: { sky: '#54506c', low: '#a9a3b2', sun: '#15101f', p1: '#918ca3', p2: '#726c87', p3: '#544e6b', p4: '#383350', lava: '#f6ead8', lava2: '#cbbcb4', lava3: '#8f8292', haze: '#c2bcc8', floor: '#a5a0b1', floor2: '#878198', mark: '#787189', edge: '#5b556e', edge2: '#3c374e', near: '#928da2', near2: '#736d86', mark2: '#645e77' },
  rockabilla: { sky: '#dfb89c', low: '#fbeccf', p1: '#d9b9a8', p2: '#ae8d8f', p3: '#816579', p4: '#54415c', floor: '#c5b0a6', floor2: '#a78f8f', mark: '#937b80', near: '#ad9793', near2: '#8b7480', mark2: '#79636f' },
  rocumulus: { top: '#3a4a78', sky: '#8797ba', low: '#f3e3bd', c1: '#e4e9f2', c2: '#a5b1cd', c3: '#66749d', grass: '#97beb9', grass2: '#6c9b9f', mark: '#5f8b92', edge: '#8083a9', edge2: '#575b84', near: '#88b1ae', near2: '#5e8b93', mark2: '#517c85' },
  thunderhart: { top: '#352f5c', sky: '#77699b', low: '#ffe29a', c1: '#a398bf', c2: '#7d7199', c3: '#5a4e7c', thread: '#fff0a6', grass: '#a9b591', grass2: '#7f8d7d', mark: '#707e74', edge: '#7e749c', edge2: '#574d78', near: '#98a588', near2: '#6d7a73', mark2: '#5f6b69' },
  moonarch: { top: '#17133f', sky: '#3f398a', low: '#9d90d2', c1: '#b3aae2', c2: '#857bc4', c3: '#5c52a0', star: '#fff6cf', thread: '#fff0b8', grass: '#8f95cf', grass2: '#6a6cad', mark: '#5e5f9f', edge: '#6a63a8', edge2: '#474083', near: '#7f84c2', near2: '#5a5b9c', mark2: '#4f4f8d' },
};
const BASE = { sea: SEA, volcano: VOLCANO, sky: SKY };
/** What a mood does not name goes a little of the way to this colour. */
const VEIL = { beamouth: ['#2c3c74', 0.42], nautilstrom: ['#4fb4e6', 0.12], tortoracle: ['#7fa596', 0.3], ashcendant: ['#ff9a5c', 0.16], obscuram: ['#6d6780', 0.72], rockabilla: ['#b59a86', 0.25], rocumulus: ['#4a5c86', 0.36], thunderhart: ['#6c5c8c', 0.34], moonarch: ['#3b347f', 0.5] };
const HOLD = [0, 0.4, 0.72, 1]; // how much of its ruler a land shows in the first, second and third fight
function palette(region, boss, step) {
  const mood = MOODS[boss], [veil, k] = VEIL[boss] ?? [];
  return Object.fromEntries(Object.entries(BASE[region]).map(([name, c]) => [name, mood ? mix(c, mood[name] ?? mix(c, veil, k), HOLD[step]) : c]));
}

// ---------------------------------------------------------------- the nine rulers: what each of them adds to its land. A sign in the first fight,
// closer in the second, and in the third it is here itself. Then only its power is drawn, behind the creature (`is-his`: 0, 0 is the middle of it and
// 100 is as large as it is). And from the second fight on it reaches the ground on which everybody stands.

const soft = (id, color, inner = 0.9) => `<radialGradient id="${id}">${stops([[0, color, inner], [0.35, color, inner * 0.45], [1, color, 0]])}</radialGradient>`;
/** A light without an edge, in its own small element, so that it can swell and fade. */
const shine = (pen, id, cls, x, y, r, color, inner) => pen.it(cls, x, y, r * 2, r * 2, '-100 -100 200 200', `<defs>${soft(id, color, inner)}</defs><circle r="100" fill="url(#${id})"/>`);
/** A piece of a sign, in the numbers of the sign: from x, y, so wide and so high. */
const piece = (pen, cls, x, y, w, h, ...inner) => pen.it(cls, x + w / 2, y + h / 2, w, h, `${r1(x)} ${r1(y)} ${r1(w)} ${r1(h)}`, inner.join(''));
/**
 * Where there is room for a sign in the distance: [in a high window, in a wide one], for each [how high its 0, 0 is, how large it is].
 * In a wide window it is in the corner on the right, above those who wait, in the second fight beside the elite. Or with `mid` in the gap between the first ones.
 * `big`: the same beside a creature that both teams fight together. In the second fight an elite is alone on the upper board: in a high window all of the
 * corner above it is free, but only in the fight, in the camp it sits there itself. So the sign moves when the fight begins (`go`).
 */
function spot({ step, together, between, near }, small, big = small, mid = false) {
  const [[y, k], [y2, k2]] = together || between ? big : small;
  return between ? { x: [-238, -238], y: Array(2).fill(near ? 440 : y + 200), k: [k * 0.66, k * 0.66] } : { go: step === 2 && !together, x: together ? [116, 'var(--gap)'] : [0, mid ? 0 : step === 2 ? 'var(--corner)' : 'var(--aside)'], y: [y, y2], k: [k, k2] };
}

/** n times the same round the middle, from angle a to angle b. 0 is up. */
const round = (n, a, b, fn) => each(n, (i) => `<g transform="rotate(${r1(a + ((b - a) * i) / Math.max(1, n - 1))})">${fn(i)}</g>`);
const plume = (len, w) => `M0 0C${r1(w * 0.7)} ${r1(-len * 0.3)} ${r1(w * 0.6)} ${r1(-len * 0.8)} 0 ${r1(-len)}C${r1(-w * 0.6)} ${r1(-len * 0.8)} ${r1(-w * 0.7)} ${r1(-len * 0.3)} 0 0Z`;
const arc = (d, a, b) => `M${r1(Math.cos(a) * d)} ${r1(Math.sin(a) * d)}A${r1(d)} ${r1(d)} 0 ${b - a > Math.PI ? 1 : 0} 1 ${r1(Math.cos(b) * d)} ${r1(Math.sin(b) * d)}`;
/** Arms that wind inwards, in a frame of 200. */
function whirl(arms, turns, colours) {
  const n = 24, bend = (p) => p.slice(1, -1).map(([x, y], i) => `Q${r1(x)} ${r1(y)} ${r1((x + p[i + 2][0]) / 2)} ${r1((y + p[i + 2][1]) / 2)}`).join('');
  return Array.from({ length: arms }, (_, i) => {
    const one = [], two = [];
    for (let k = 0; k <= n; k++) { const t = k / n, q = 100 * (1 - t) ** 1.2 + 3, a = (i / arms + t * turns) * 2 * Math.PI, w = (Math.PI / arms) * Math.min(1, t * 3) * 1.05; one.push([Math.cos(a) * q, Math.sin(a) * q]); two.unshift([Math.cos(a + w) * q, Math.sin(a + w) * q]); }
    return P(colours[i % colours.length], `M${one[0].map(r1).join(' ')}${bend(one)}L${two[0].map(r1).join(' ')}${bend(two)}Z`);
  }).join('');
}
/** The signs of the Tortoracle: three lines, whole or broken. */
const lines3 = (u, v, k, broken) => [0, 9, 18].map((d, i) => (broken >> i & 1 ? `M${r1(u)} ${r1(v + d * k)}h${r1(7 * k)}M${r1(u + 11 * k)} ${r1(v + d * k)}h${r1(7 * k)}` : `M${r1(u)} ${r1(v + d * k)}h${r1(18 * k)}`)).join('');
/** Seven plates of a shell, `w` large. */
const plates = (w) => [[0, 0], [1.5, 0.87], [1.5, -0.87], [0, 1.74], [0, -1.74], [-1.5, 0.87], [-1.5, -0.87]].map(([a, b], i) => {
  const u = a * w, v = b * w, p = (k) => [0, 1, 2, 3, 4, 5].map((n) => `${r1(u + Math.cos((n * Math.PI) / 3) * w * k)} ${r1(v + Math.sin((n * Math.PI) / 3) * w * k)}`).join('L');
  return `M${p(0.93)}ZM${p(0.74)}Z${lines3(u - w * 0.27, v - w * 0.27, w / 33, [0, 2, 5, 7, 1, 6, 4][i])}`;
}).join('');
const QUILL = (a, b, d) => P(a, 'M0 44C-21 26-23-10 0-47C23-10 21 26 0 44Z') + P(b, 'M0 34C-12 20-13-6 0-32C13-6 12 20 0 34Z') + L(d, 3, 'M0 55V-24M0 21L-9 11M0 21L9 11M0 3L-9-7M0 3L9-7');
/** Lightning that has grown like an antler: 100 high, it stands on 0, 0 and leans to the right. */
const ANTLER = 'M0 0L6-16L2-22L13-40L9-47L19-66L13-74L21-100M6-20L21-32L18-38L33-57M12-44L29-54L26-61L44-84M16-68L4-80L7-85L-5-99M29-51L42-55';
const bolt = (color, d, w = 1) => L(color, 9 * w, d, 'opacity=".32"') + L(color, 4.5 * w, d) + L('#fffdf0', 1.8 * w, d);
/** Rain. It falls 350 and begins again, so every drop is there four times. */
function drops(n, seed, len) {
  const r = rand(seed);
  return each(n, () => { const x = (r() - 0.5) * 2 * 1900, y = r() * 350, l = len * (0.7 + r() * 0.6); return [0, 350, 700, 1050].map((k) => `M${r1(x - k * 0.18)} ${r1(y - 350 + k)}l${r1(-l * 0.18)} ${r1(l)}`).join(''); });
}
/** A wing of storm: towers of cloud above, feathers of rain below. 300 long, it grows out of 0, 0 to the right. */
const STORMRIM = puffs([[0, 10], [-6, -22], [22, -48], [58, -56], [80, -92], [122, -104], [150, -138], [196, -140], [236, -120], [262, -86], [292, -62], [300, -30]]);
const STORM = `${STORMRIM}Q298 16 282 40Q268 30 262 14Q256 46 236 66Q226 52 226 30Q212 62 188 82Q182 62 186 38Q168 70 140 86Q138 62 146 40Q124 68 92 78Q92 56 104 38Q78 58 48 62Q50 48 64 34Q36 36 0 10Z`;
const STORMLIT = `${puffs([[14, 0], [16, -20], [36, -38], [66, -44], [88, -78], [126, -88], [154, -118], [196, -122]])}${puffs([[196, -122], [176, -92], [138, -76], [112, -50], [84, -28], [50, -10], [14, 0]], 0.75, true)}Z`;
const CRACK = 'M-20-2L-38-6L-52 0L-80-4M-38-6L-46-12M-14 6L-30 12L-58 13M18 4L36 10L70 12M22-3L42-8L56-3L82-8M42-8L48-14M0 8L4 15';

const RULER = {
  /** From far away one takes it for a lighthouse in the water, and the little boat sails towards it. */
  beamouth(c, o) {
    const { id, step, near, pen } = o, dark = mix(c.w3, '#0f1440', 0.45), pale = step === 1 ? 0.5 : 0.9, ray = '#ffe9a0';
    const cone = (cls, x, y, long, w, side) => pen.it(`is-beam ${cls}`, x, y, long * 2, w, `${-long} ${-w / 2} ${long * 2} ${w}`, `<defs><linearGradient id="${id}-b${side}" x1="${side < 0 ? 1 : 0}" x2="${side < 0 ? 0 : 1}">${stops([[0, ray, 0.85], [0.45, ray, 0.34], [1, ray, 0]])}</linearGradient></defs>${P(`url(#${id}-b${side})`, `M0 ${r1(-w * 0.03)}L${side * long} ${-w / 2}V${w / 2}L0 ${r1(w * 0.03)}Z`)}`);
    const patch = (w, a) => pen.it('is-patch', 0, 850, w, w * 0.19, '-320 -60 640 120', `<defs>${soft(`${id}-pt`, '#fff0b0', a)}</defs><ellipse rx="320" ry="60" fill="url(#${id}-pt)"/>`);
    if (near) return {
      sun: '', boat: '', rays: 0.15, shoal: '', over: patch(640, 0.75),
      his: cone('is-his is-one', -29, -33, 240, 84, -1) + cone('is-his is-two', -29, -33, 240, 84, 1) + shine(pen, `${id}-lamp`, 'is-his is-lamp', -29, -33, 34, '#fff0b0'),
    };
    return {
      sun: '', rays: step === 1 ? 0.5 : 0.2, wave: step === 1, over: step === 1 ? '' : patch(520, 0.6),
      deep: pen.sign(spot(o, step === 1 ? [[238, 0.36], [150, 0.42]] : [[276, 0.56], [196, 0.7]], [[222, 0.5], [214, 0.5]]),
        piece(pen, 'is-adrift', -210, -230, 480, 380, P(dark, 'M-150-10C-150-90-70-130 30-130C130-130 190-70 190 0C190 90 110 140 10 140C-90 140-190 110-200 20C-204-10-196-40-180-60C-172-36-166-20-150-10ZM180-20C210-60 240-80 262-84C254-50 256-20 268 20C236 16 208 6 186 10ZM100-112C124-154 156-174 190-176C180-142 184-116 192-80Z') + L(dark, 20, 'M24-120C32-216-34-240-84-214') + P(dark, 'M-146-190L-106-218L-86-182L-124-150Z')
          + P(mix(dark, '#ffffff', 0.4), 'M-172-28l10-30l12 40ZM-142 10l12-36l16 44ZM-98 36l14-36l18 40ZM-44 46l10-28l18 28Z') + P(mix(dark, '#ffffff', 0.5), 'M-62-50Q-40-76-14-54Q-22-30-40-30Q-56-32-62-50Z', `opacity="${pale}"`) + P(dark, 'M-46-48a9 9 0 1 0 18 0a9 9 0 1 0-18 0ZM-66-54Q-40-86-8-56L-10-62Q-40-92-70-60Z')),
        cone('is-one', -116, -185, 1400, 300, -1), step === 1 ? '' : cone('is-two', -116, -185, 900, 240, 1), shine(pen, `${id}-lamp`, 'is-lamp', -116, -185, 124, '#fff0b0'), piece(pen, '', -138, -207, 44, 44, '<circle cx="-116" cy="-185" r="17" fill="#fffbe6"/>')),
    };
  },

  /** The standing water begins to turn, and what swam on it goes round and round. */
  nautilstrom(c, o) {
    const { id, step, near, pen } = o, hot = '#f26d4f', pit = mix(c.w3, '#10245e', 0.6);
    const lamp = `<circle r="26" fill="#ffd98a" opacity=".35"/>` + P(hot, 'M-9-8Q0-13 9-8Q13 0 9 8Q0 13-9 8Q-13 0-9-8Z') + P('#ffe9a8', 'M-4-9Q0-10 4-9Q6 0 4 9Q0 10-4 9Q-6 0-4-9Z') + P(c.rock2, 'M-5-13h10v4h-10ZM-5 9h10v4h-10Z'), lantern = (a, d, k) => lay(Math.cos(a) * d, Math.sin(a) * d, k, lamp);
    const drift = (k) => L(c.foam, 5 * k, arc(108, 0.2, 1.1) + arc(104, 2.3, 2.9) + arc(110, 3.7, 4.9), 'opacity=".85"') + `<g fill="${c.foam}"><circle cx="-60" cy="98" r="${5 * k}"/><circle cx="-84" cy="84" r="${3.5 * k}"/><circle cx="106" cy="-44" r="${4 * k}"/></g>` + lantern(1.6, 100, 0.62 * k) + lantern(3.2, 112, 0.52 * k) + lantern(5.4, 106, 0.58 * k)
      + `<g transform="rotate(96) translate(0 -104) scale(${r1(5 * k) / 10})">${P('#fffaf0', 'M3-52C20-40 27-24 27-9H3Z')}${P('#f5c6a4', 'M-1-46C-14-32-18-20-19-9H-1Z')}${P(c.rock2, 'M-30-5H34Q30 11 20 13H-18Q-28 8-30-5Z')}</g>`;
    // the channel between the boards carries lanterns away
    const stream = (cls, x, k) => pen.it(`is-stream ${cls}`, x, 606, 60 * k, 60 * k, '-30 -30 60 60', lamp + L(c.foam, 3, 'M-24 14q6-5 12 0t12 0t12 0t12 0', 'opacity=".9"')), low = step === 1 ? '' : stream('is-one', -130, 1) + stream('is-two', 170, 0.8);
    if (near) return {
      boat: '', shoal: '', rays: 0.3, low,
      his: shine(pen, `${id}-pit`, 'is-his', 0, 0, 118, pit, 0.95) + pen.it('is-his is-whirl', 0, 0, 178, 178, '-100 -100 200 200', whirl(8, 1.05, [mix(c.w2, c.w1, 0.62), mix(c.w2, c.w3, 0.55), mix(c.w2, c.w1, 0.2), mix(c.w2, c.w3, 0.9)]))
        + pen.it('is-his is-whirl is-slow', 0, 0, 222, 222, '-125 -125 250 250', drift(0.5)),
    };
    return {
      boat: step === 1 ? undefined : '', shoal: '', rays: 0.7, low, wave: step === 1,
      deep: pen.sign(spot(o, step === 1 ? [[232, 0.66], [172, 0.7]] : [[236, 0.92], [200, 1.24]], [[190, 1.02], [196, 0.95]]),
        shine(pen, `${id}-pit`, '', 0, 0, 150, pit, 1), pen.it('is-whirl', 0, 0, 200, 200, '-100 -100 200 200', whirl(6, 1.15, [light(c.w1, 0.25), hot, c.w1]) + `<circle r="11" fill="${pit}"/>`), pen.it('is-whirl is-slow', 0, 0, 250, 250, '-125 -125 250 250', drift(1))),
    };
  },

  /** An island that was not there yesterday. Under water one sees why, and in the rock under everybody's feet old signs begin to glow. */
  tortoracle(c, o) {
    const { id, step, together, near, pen } = o, stone = mix('#39405c', c.w3, 0.18), low = mix(c.w3, '#1c2a48', 0.5), lit = '#a6fbe9';
    // mist as in the old Japanese prints: bands with round ends that lie on each other and are one shape
    const mist = (cls, x, y, w, a) => pen.it(`is-mist ${cls}`, x, y, w, w * 0.09, '-600 -54 1200 108', L('#f8fbf2', 19, 'M-560 14h210M-500-3h250M-330 31h40M-430 31h170M-40-20h120M-90-3h260M-20 14h330M60 31h140M380-3h150M330 14h250M420 31h90', `opacity="${a}"`) + L('#f8fbf2', 5, 'M-420-20h110M-230 30h70M200-18h90M340-20h60M-150 31h60M560 32h26', `opacity="${a}"`));
    const signs = together ? [-800, -650, -500, -350, -225, -110] : [-880, -720, -560, -410, -270, -140, 122, 252, 392, 542, 702, 862];
    const carved = pen.it('is-breath is-late', together ? -455 : 0, 519, together ? 780 : 1840, 44, together ? '-845 497 780 44' : '-920 497 1840 44', L(mix(c.edge2, '#20283c', 0.4), 8, signs.map((x, i) => lines3(x, 509, 1.15, [2, 5, 0, 6, 3, 1][i % 6])).join(''), 'opacity=".45"') + L(lit, 4, signs.map((x, i) => lines3(x, 509, 1.15, [2, 5, 0, 6, 3, 1][i % 6])).join('')));
    if (near) return {
      sun: '', boat: '', shoal: '', rays: 0.25, up: carved,
      his: shine(pen, `${id}-aura`, 'is-his', 0, -6, 104, lit, 0.8) + pen.it('is-his is-breath is-late', 0, -8, 190, 190, '-100 -100 200 200', L('#eafff9', 1.1, plates(31), 'opacity=".9"')),
      over: mist('is-one', 0, 636, 1500, 0.5) + mist('is-two', [60, 200], 968, 1800, 0.36),
    };
    return {
      sun: `<circle cx="100" cy="92" r="46" fill="${c.sun}" opacity=".85"/>`, rays: 0.6, wave: step === 1, boat: step === 1 ? undefined : '', up: step === 1 ? '' : carved,
      deep: pen.sign(spot(o, step === 1 ? [[236, 0.46], [92, 0.5]] : [[240, 0.62], [92, 0.72]], [[186, 0.52], [92, 0.6]]),
        piece(pen, 'is-afloat', -260, -128, 520, 300, `<g opacity="${step === 1 ? 0.5 : 0.82}">` + P(low, 'M-128 4C-132 44-96 72-30 76C50 80 122 62 130 4Z') + P(low, 'M-122 22C-156-2-206 4-226 32C-234 54-208 66-176 62C-150 60-132 54-116 44Z') + P(low, 'M-96 50C-120 84-150 104-186 108C-150 122-90 116-56 74ZM-14 70C-22 104-40 126-66 138C-26 138 10 114 26 72ZM84 58C100 90 124 104 158 106C130 120 88 112 62 74Z') + L(low, 15, 'M124 22C160 40 176 4 206 16S236 62 254 40') + `<circle cx="-196" cy="34" r="5" fill="${lit}"/></g>`
          + P(stone, 'M-132 6C-126-34-100-60-70-68L-34-84H30L70-66C104-52 124-30 130 6Q110 12 90 6T44 7T0 6T-50 8T-96 6T-132 6Z') + P(light(stone, 0.14), 'M-34-84H30L18-56H-26ZM-70-68L-34-84L-26-56L-50-30L-96-30Q-90-54-70-68Z') + P('#5f8f63', 'M-44-80Q-30-94-4-92T40-80Q30-72 20-78Q12-66 2-76Q-8-64-18-76Q-30-66-44-80Z')
          + L(lit, 3.6, lines3(-72, -50, 1.1, 2) + lines3(-12, -46, 1.2, 0) + lines3(52, -46, 1.1, 5) + 'M-108-12h16M96-10h16', 'opacity=".9"') + P('#d9604f', 'M-24-118h48v5h-48ZM-20-110h40v3.500h-40ZM-15-117h4.500v28h-4.500ZM10-117h4.500v28H10Z') + L(c.foam, 4, 'M-160 8q14-6 28 0M130 8q14-6 30 0M-60 12q20-6 40 0M30 12q16-6 32 0')),
        shine(pen, `${id}-lamp`, 'is-lamp', -2, -98, 70, lit, 0.95)),
      over: mist('is-one', 0, step === 1 ? 334 : 326, 1300, step === 1 ? 0.34 : 0.46) + (step === 1 ? '' : mist('is-two', 100, 644, 1500, 0.42)),
    };
  },

  /** Dawn has wings. */
  ashcendant(c, o) {
    const { id, step, near, pen } = o, feather = (n, x, k, late) => pen.it(`is-feather is-${n}`, x, 500, 46 * k, 104 * k, '-23 -48 46 104', QUILL(c.lava3, c.lava2, c.lava), `--late:${late}s;`), r = rand(9);
    const embers = (cls, x, k) => pen.it(`is-embers ${cls}`, x, 720, 620, 460, '-310 -230 620 460', each(16, () => { const q = (2 + r() * 4) * k; return `<path d="M0 ${r1(-q * 1.7)}L${r1(q)} 0L0 ${r1(q * 1.7)}L${r1(-q)} 0Z" transform="translate(${r1((r() - 0.5) * 600)} ${r1((r() - 0.5) * 440)})" fill="${r() < 0.5 ? c.lava : c.lava2}"/>`; }));
    const glows = [c.haze, light(c.lava, 0.25)], wings = (R, n) => [-1, 1].map((k) => G(`transform="scale(${k} 1)"`, round(n, 26, 106, (i) => P(glows[i % 2], plume(R * (1 - Math.abs(i - n * 0.36) * 0.085), R * 0.21))))).join('');
    if (near) return {
      sun: '', his: shine(pen, `${id}-aura`, 'is-his', 0, 0, 120, c.lava, 0.95) + pen.it('is-his is-breath', 2, 8, 230, 190, '-115 -110 230 190', G('opacity=".75"', wings(112, 8), round(5, -22, 22, (i) => P(glows[i % 2], plume(94 - Math.abs(i - 2) * 8, 17))))),
      over: embers('is-one', [60, 420], 1.5) + embers('is-two', [-40, 60], 1.3) + feather('one', [-196, -640], 1.1, 0) + feather('two', [70, -120], 0.9, -4.5) + feather('three', [230, 940], 1, -8),
    };
    const R = step === 1 ? 210 : 290, gold = light(c.sun, 0.3);
    return {
      haze: 0.35, sun: '',
      back: pen.sign(spot(o, step === 1 ? [[262, 0.86], [206, 0.9]] : [[272, 1.04], [196, 1.14]], [[228, 1.05], [208, 1.05]], true),
        piece(pen, 'is-breath', -R, -R, 2 * R, 1.35 * R, G(`opacity="${step === 1 ? 0.6 : 0.8}"`, wings(R, 7))),
        piece(pen, '', -70, -130, 140, 200, lay(0, -42, 1, P(gold, 'M-20 6C-26-34-20-62-2-72C10-79 24-74 30-62L52-56L29-49C22-38 20-20 24 6Z') + `<g transform="translate(0 -60)">${round(3, -58, -10, (i) => P(gold, plume(44 - i * 4, 11)))}</g>`) + `<circle r="60" fill="${gold}"/>`)),
      over: feather('one', [-160, -560], 0.8, 0) + feather('two', [60, 30], 0.62, -5) + (step === 1 ? '' : feather('three', [215, 700], 0.9, -8.5) + embers('is-one', [0, 200], 1.1)),
    };
  },

  /** Something eats the sun, and then nothing has a colour any more. In the third fight it is gone from the sky: he wears it. */
  obscuram(c, o) {
    const { id, step, near, pen } = o, bright = '#fff1d6', black = '#17111f', ring = '#ffc98a';
    const bands = pen.it('is-bands', 0, 830, 2400, 300, '-1200 -150 2400 300', L('#2c2440', 10, each(7, (i) => wavy(-126 + i * 42, 9, 260, i + 3, -1200, 1200)), 'opacity=".13"'));
    if (step < 3) {
      const [q, dx, dy] = step === 1 ? [62, 46, -24] : [76, 17, -8];
      return { haze: 0.2, sun: '', over: step === 1 ? '' : bands, back: pen.sign(spot(o, step === 1 ? [[240, 0.95], [112, 1]] : [[244, 1], [116, 1]], [[186, 1.1], [168, 1.05]], true),
        piece(pen, '', -140, -140, 280, 280, `<circle r="${r1(q * 1.7)}" fill="${bright}" opacity=".16"/><circle r="${q}" fill="${bright}"/>${step === 1 ? '' : `<circle r="${q + 5}" fill="none" stroke="${ring}" stroke-width="3"/>`}<circle cx="${dx}" cy="${dy}" r="${r1(q * 0.99)}" fill="${mix(c.sky, black, step === 1 ? 0.75 : 0.95)}"/>`)) };
    }
    if (near) return {
      sun: '', over: bands,
      his: shine(pen, `${id}-aura`, 'is-his', 4, 4, 112, '#e4deea', 0.8) + shine(pen, `${id}-co`, 'is-his', -20.4, -22.5, 96, ring, 0.95)
        + pen.it('is-his is-corona', -20.4, -22.5, 236, 236, '-118 -118 236 236', G('opacity=".62"', each(20, (i) => `<g transform="rotate(${i * 18 + (i % 3) * 4})">${P(i % 2 ? ring : bright, plume([116, 66, 92, 74][i % 4], [9, 7, 8, 6][i % 4]))}</g>`)) + L(bright, 0.9, arc(38, 0.3, 1.9) + arc(38, 2.6, 4.2) + arc(38, 4.9, 5.9) + arc(52, 1.2, 2.4) + arc(52, 3.3, 5.2), 'opacity=".7"')),
    };
    return {
      haze: 0.15, sun: '', over: bands,
      back: pen.sign(spot(o, [[232, 0.9], [116, 0.9]], [[146, 1], [130, 1]], true),
        pen.it('is-corona', 0, 0, 460, 460, '-230 -230 460 460', `<defs>${soft(`${id}-co`, ring, 0.75)}</defs><circle r="200" fill="url(#${id}-co)"/>` + G('opacity=".55"', each(18, (i) => `<g transform="rotate(${i * 20 + (i % 3) * 5})">${P(ring, plume([214, 150, 178][i % 3], 15))}</g>`))),
        piece(pen, '', -100, -100, 200, 200, `<circle r="82" fill="${black}"/><circle r="84" fill="none" stroke="#fff3d9" stroke-width="7"/>` + L(ring, 5, arc(92, 0.4, 1.7) + arc(93, 2.6, 3.4) + arc(92, 4.4, 5.6)) + '<circle cx="59" cy="-59" r="10" fill="#fffbef"/>')),
    };
  },

  /** The sun is his spotlight, and everything jumps when he does: boom, boom, and a rest. In the third fight the organ of the mountain plays along. */
  rockabilla(c, o) {
    const { id, step, near, between, pen } = o, gem = '#57e6d2', a = mix(c.p3, '#6d6370', 0.4), tones = [light(a, 0.3), light(a, 0.1), mix(a, c.p4, 0.55)], sand = light(c.near, 0.35);
    const boulder = (n, x, y, w) => pen.it(`is-boulder is-${n}`, x, y, w, w * 0.84, '-50 -46 100 84', P(tones[1], 'M-47 12L-38-22L-12-42L24-37L45-12L47 18L28 37H-32Z') + P(tones[0], 'M-38-22L-12-42L24-37L6-20L-24-12Z') + P(tones[2], 'M24-37L45-12L47 18L28 37L14 8L6-20Z') + L(gem, 4, 'M-24-12L-14 6L-26 20M14 8L4 22'));
    const dust = (n, x) => pen.it(`is-dust is-${n}`, x, 586, 70, 120, '-35 -60 70 120', L(sand, 4, 'M-20-56v34M-8-60v52M4-56v26M16-60v44M26-54v20', 'opacity=".75"') + `<g fill="${sand}"><circle cx="-16" r="4"/><circle cx="6" cy="-14" r="3"/><circle cx="14" cy="8" r="5"/><circle cx="-6" cy="22" r="3.500"/><circle cx="24" cy="-8" r="3"/></g>`);
    const cracks = (cls, x, y, w, k) => pen.it(`is-cracks ${cls}`, x, y, w, w * 0.2, '-85 -17 170 34', L(light(c.near, 0.4), 1.1 * k, CRACK, 'transform="translate(0 1)"') + L(gem, 1.3 * k, CRACK));
    const key = [light(gem, 0.55), mix(c.p2, c.haze, 0.3), c.p2, mix(c.p2, c.p3, 0.45)], high = [-36, -52, -43, -60, -50, -57, -40, -55, -34].map((y) => (between ? y * 0.55 : y));
    const keys = (n, which) => pen.it(`is-his is-key is-${n}`, 0, 0, 144, 140, '-72 -70 144 140', pipes(which.map((i) => [-68 + i * 15, high[i]]), 14, 70, key) + L(light(gem, 0.3), 0.9, which.map((i) => `M${-68 + i * 15} ${high[i]}l3.900 2.100h6.200l3.900-2.100`).join('')));
    const spotlight = (n, x, side) => pen.it(`is-his is-spot is-${n}`, x, -57, 110, 236, '-55 0 110 236', `<defs>${fade(`${id}-s${n}`, 0, 236, [[0, '#fffbe9', 0.9], [0.55, '#fff4d2', 0.5], [1, '#fff4d2', 0]])}</defs>${P(`url(#${id}-s${n})`, `M-5 0H5L${r1(34 - side * 26)} 236H${r1(-34 - side * 26)}Z`)}`);
    if (near) return {
      sun: '', his: shine(pen, `${id}-aura`, 'is-his', 0, -4, 112, '#fff1d4', 0.95) + keys('three', [2, 5, 8]) + keys('two', [1, 4, 7]) + keys('one', [0, 3, 6]) + spotlight('one', -44, -1) + spotlight('two', 44, 1),
      over: cracks('is-his', 0, 42, 170, 1) + boulder('one', [-236, -560], [946, 930], 62) + boulder('three', [246, 930], [820, 950], 74) + dust('one', [-170, -520]),
    };
    const him = mix(c.p4, '#2a1a38', step === 1 ? 0.1 : 0.45), stage = [light(c.p1, 0.35), light(c.p1, 0.14), c.p1, mix(c.p1, c.p2, 0.4)];
    return {
      haze: 0.35, sun: '',
      back: pen.sign(spot(o, step === 1 ? [[246, 0.8], [140, 0.84]] : [[250, 1.02], [146, 1.1]], [[200, 1.05], [184, 1.05]], true),
        piece(pen, '', -170, -170, 340, 520, `<circle r="132" fill="${c.sun}" opacity=".28"/><circle r="98" fill="${light(c.sun, 0.4)}"/>` + (step === 1 ? '' : P(light(c.haze, 0.4), 'M-168-168L-120-170L34 58H-34ZM168-168L120-170L-34 58H34Z', 'opacity=".42"')) + tower(0, 5, 27, 58, 17, 340, stage)),
        piece(pen, 'is-bob', -96, -112, 176, 172, P(him, 'M-30 60C-40 52-38 38-26 34C-34 14-36-6-30-18C-24-30-14-34-10-36C-18-46-18-58-9-65C-22-72-34-71-46-62C-51-80-38-101-12-104C14-106 31-91 30-68C31-60 30-54 26-48C28-44 32-40 38-34C48-22 50 0 46 24C52 36 50 52 42 60H10L6 46L0 60Z') + L(him, 17, 'M-24-16C-40-14-54-24-60-42M40-18C58-10 66 10 62 48') + P(him, 'M-72-40a12 11 0 1 0 24 0a12 11 0 1 0-24 0ZM50 50Q50 40 62 40T75 51Q75 60 62 60T50 50ZM30-46l10-3l3 30l-10 3ZM43-40l10-1l0 28l-9 1ZM55-30l9 1l-3 24l-8-2ZM-84-76l12-14l18-3l13 13l-2 17l-15 11l-20-5Z') + `<g fill="${gem}"><circle cx="-3" cy="-53" r="3"/><circle cx="11" cy="-53" r="3"/><path d="M6-22l8 10l-8 13l-8-13Z"/></g>`)),
      over: cracks('', [-150, -470], [716, 770], step === 1 ? 170 : 270, step === 1 ? 1.5 : 1.2) + (step === 1 ? '' : cracks('', [170, 640], [840, 830], 330, 1)) + boulder('one', [-240, -540], [940, 930], step === 1 ? 42 : 58) + boulder('two', [6, 0], [456, 452], step === 1 ? 30 : 38) + boulder('three', [246, 900], [936, 900], step === 1 ? 38 : 70) + dust('one', [-170, -420]) + dust('two', [150, 470]),
    };
  },

  /** A bank of cloud that has the shape of a wing. Then its shadow goes over the meadow, and then it rains. */
  rocumulus(c, o) {
    const { id, step, near, pen } = o, gold = '#ffdf8f', dark = mix(c.c3, '#36456e', step === 1 ? 0.35 : 0.6), gone = step === 1 ? [610] : o.together ? [610, 214, -168] : [610];
    const wings = (a, b, w) => [1, -1].map((k) => G(`transform="translate(${k * 12} 0) scale(${k} 1)"`, P(a, STORM), P(light(a, 0.16), STORMLIT), L(light(a, 0.3), 3, 'M64 30Q56 44 50 56M104 34Q98 54 94 70M146 36Q142 58 141 76M186 34Q187 54 188 72M226 26Q232 42 235 56', 'opacity=".7"'), L(b, w, STORMRIM))).join('');
    const rain = (n, len, w, a) => pen.sheet('is-rain', [-350, 1000], L('#eaf2ff', w, drops(n, 5, len), `opacity="${a}"`));
    if (near) return {
      gone, his: shine(pen, `${id}-aura`, 'is-his', 0, -8, 116, gold, 0.95) + pen.it('is-his is-breath is-late', 0, -8, 230, 230, '-115 -115 230 230', G('opacity=".5"', each(12, (i) => `<g transform="rotate(${i * 30 + 8})">${P(gold, `M-3 -20L${-9 - (i % 3) * 3} ${-108 - (i % 2) * 16}H${9 + (i % 3) * 3}L3 -20Z`)}</g>`))) + pen.it('is-his is-afloat', 0, 4, 250, 95, '-330 -150 660 250', wings(dark, gold, 7)),
      over: rain(56, 66, 3.2, 0.6),
    };
    return {
      gone,
      back: pen.sign(spot(o, step === 1 ? [[232, 0.62], [128, 0.64]] : [[262, 0.76], [170, 0.86]], [[212, 0.58], [190, 0.62]]),
        piece(pen, 'is-afloat', -330, -150, 660, 250, wings(dark, step === 1 ? light(dark, 0.3) : gold, 5) + (step === 1 ? '' : P(light(dark, 0.8), 'M-8-64C14-92 44-102 78-99C58-90 46-82 38-68ZM12-70C40-88 72-88 102-76C80-72 64-64 54-50ZM32-60C58-70 88-60 108-42C86-44 70-40 58-28Z') + P(mix(dark, '#141b3a', 0.5), 'M-30-40C-24-62-4-75 18-71C40-67 52-49 54-28C58-4 66 24 86 52Q10 84-66 52C-46 32-38 10-36-8L-28-18Z') + P(mix('#f2a950', dark, 0.18), 'M-27-43C-50-51-71-40-77-19C-79-6-75 2-68 7C-68-6-60-13-46-15L-27-17Z') + L(mix('#a86a34', dark, 0.3), 3, 'M-60-20Q-46-27-29-26') + P('#8eeefa', 'M-20-43C-8-55 10-54 24-45C10-36-8-34-20-43Z') + P('#141b3a', 'M-4-51a7 7 0 1 0 8 0Z') + P(light(dark, 0.8), `${puffs([[-70, 58], [-80, 34], [-62, 16], [-38, 14], [-16, 24], [10, 16], [34, 22], [58, 14], [84, 26], [94, 48], [80, 66]], 0.62)}Q62 84 46 66Q32 92 10 72Q-10 94-28 70Q-50 86-70 58Z`)))),
      over: step === 1 ? '' : pen.sign({ x: [0, 0], y: [560, 560], k: [0.7, 1] }, piece(pen, 'is-shadow', -750, -340, 1500, 568, G('fill="#1c2750" opacity=".17" transform="scale(2.270)"', [1, -1].map((k) => `<path d="${STORM}" transform="scale(${k} 1)"/>`).join(''), '<path d="M-26 60C-34 0-26-90 0-128C26-90 34 0 26 60L44 96H-44Z"/>'))) + rain(34, 60, 2.8, 0.45),
    };
  },

  /** Lightning on the horizon, and it has the shape of antlers. Sparks jump from one island to the other. */
  thunderhart(c, o) {
    const { id, step, together, near, pen } = o, hot = '#ffe066', sheen = '<i class="pm-land__sheen"></i>', gone = together ? [610, 214, -168] : [610];
    /** x, y: where it grows. k: how large. */
    const horn = (cls, side, x, y, k, lean = 0) => { const [a, w] = lean ? [-22, 124] : [-10, 60], x0 = side < 0 ? -a - w : a; return pen.it(`is-bolt ${cls}`, x + (x0 + w / 2) * k, y - 49 * k, w * k, 110 * k, `${x0} -104 ${w} 110`, G(`transform="scale(${side} 1) rotate(${lean})"`, bolt(hot, ANTLER, near ? 0.55 : 1))); };
    const sparks = step === 1 ? '' : pen.it('is-bolt is-spark', together ? -300 : 0, 604, together ? 520 : 1120, 96, together ? '-560 556 520 96' : '-560 556 1120 96', bolt(hot, `M-470 560l12 22l-9 6l16 28l-7 5l10 26M-216 566l-10 20l9 7l-14 24l8 6l-6 24${together ? '' : 'M262 562l10 22l-9 6l15 26l-8 6l9 24M486 564l-11 22l8 6l-13 25l7 6l-7 22'}`, 0.9));
    if (near) return { gone, over: sheen, low: sparks, his: shine(pen, `${id}-aura`, 'is-his', 0, -10, 112, hot, 0.85) + horn('is-his is-one', -1, -18, 12, 1, 38) + horn('is-his is-two', 1, 18, 12, 1, 38) };
    const black = mix(c.c3, '#241b3f', 0.72), storm = mix(c.c3, '#2f2656', step === 1 ? 0.42 : 0.46), rim = light(storm, 0.28);
    const back = [[-128, 40], [-136, 6], [-108, -16], [-110, -52], [-76, -70], [-58, -104], [-14, -120], [32, -114], [62, -90], [96, -72], [112, -38], [134, -14], [140, 14], [126, 40]], front = [[-128, 40], [-104, 12], [-66, 6], [-34, 22], [6, 8], [44, 24], [82, 8], [112, 18], [126, 40]];
    return {
      gone, over: step === 1 ? '' : sheen, low: sparks,
      back: pen.sign(spot(o, step === 1 ? [[312, 1.26], [210, 1.3]] : [[272, 1.42], [186, 1.66]], [[256, 1.6], [236, 1.5]]),
        piece(pen, '', -146, -130, 292, 172, P(storm, `${puffs(back)}Z`) + L(rim, 4, puffs(back.slice(1, 12)), 'opacity=".8"')), shine(pen, `${id}-far`, 'is-bolt is-glow', 0, -50, 104, hot, 0.8), horn('is-one', -1, -10, 0, 1), horn('is-two', 1, 10, 0, 1),
        step === 1 ? piece(pen, '', -134, 0, 266, 42, P(mix(storm, '#241b3f', 0.25), `${puffs(front)}Z`)) : piece(pen, '', -39, -13, 78, 87, G('transform="translate(0 26) scale(.65)"', P(black, 'M-16-34C-34-44-50-42-58-32C-50-20-36-16-24-18C-26 0-20 16-14 32C-10 44 10 44 14 32C20 16 26 0 24-18C36-16 50-20 58-32C50-42 34-44 16-34C8-40-8-40-16-34ZM-30 74C-28 50-22 36-14 28H14C22 36 28 50 30 74Z') + P(hot, 'M-17-8L-6-3L-15 1ZM17-8L6-3L15 1Z')))),
    };
  },

  /** Night comes down over the day, and the moon opens its eye. What it looks at lies in its light. */
  moonarch(c, o) {
    const { id, step, together, near, pen } = o, moon = '#fff3cd', far = '#e6cf9d', lash = '#8c6f8f', open = ['', 'M-38 4H38Q0 36-38 4Z', 'M-41 0Q0-40 41 0Q0 40-41 0Z'][step - 1], v = step === 2 ? 4 : 0;
    const eye = piece(pen, '', -50, -50, 100, 100, `<circle r="50" fill="${moon}"/>` + P(far, 'M-34-24a8 8 0 1 0 16 0a8 8 0 1 0-16 0ZM22-34a5 5 0 1 0 10 0a5 5 0 1 0-10 0ZM26 26a7 7 0 1 0 14 0a7 7 0 1 0-14 0ZM-30 30a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z', 'opacity=".7"') + (open ? P('#fffdf4', open) : L(lash, 4, 'M-34 2Q0 24 34 2M-22 12l-5 9M-1 17v10M21 12l6 8')))
      + (open && piece(pen, '', -50, -50, 100, 100, `<defs><clipPath id="${id}-lid"><path d="${open}"/></clipPath></defs><g clip-path="url(#${id}-lid)"><g class="pm-land__pupil"><circle cy="${v}" r="18" fill="#6d56c9"/><circle cy="${v}" r="18" fill="none" stroke="#ffd36b" stroke-width="4"/>${P('#1a1140', `M0 ${v - 17}Q9 ${v} 0 ${v + 17}Q-9 ${v} 0 ${v - 17}Z`)}</g></g>`
        + (step === 2 ? P(mix(moon, c.sky, 0.24), 'M-50 0A50 50 0 0 1 50 0L38 4H-38Z') + L(lash, 3.4, 'M-41 4H41') : L(lash, 3.4, 'M-42 0Q0-41 42 0M-42 0Q0 41 42 0M-30-19l-6-8M0-24v-9M30-19l6-8'))));
    const stars = [[-150, 40], [-128, -26], [-92, -78], [-34, -112], [36, -116], [96, -88], [136, -34], [142, 34], [110, 92], [54, 124], [-10, 128], [-66, 108], [-104, 72]];
    const dragon = step !== 2 ? '' : pen.it('is-breath', -9, 0, 210, 192, '-190 -160 350 320', L(c.star, 2, `M${stars.map((s) => s.join(' ')).join('L')}M-150 40L-178 22M-150 40L-172 60M-128-26L-150-44L-142-66M-128-26L-118-50L-96-58M136-34L160-40M110 92L128 108`, 'opacity=".5"') + P(c.star, stars.map(([x, y], i) => star4(x, y, i % 3 ? 7 : 11)).join('') + star4(-178, 22, 5) + star4(-172, 60, 5)));
    return {
      gone: together ? [610, -168, 214] : [610],
      back: pen.sign(spot(o, step === 1 ? [[238, 0.92], [116, 1.04]] : [[242, 1.16], [156, 1.6]], near ? [[146, 1.76], [122, 1.7]] : [[184, 1.4], [164, 1.3]]), shine(pen, `${id}-m`, '', 0, 0, 130, moon, 0.5), dragon, eye),
      over: step === 1 ? '' : pen.it('is-gaze', 0, 850, 520, 116, '-260 -58 520 116', `<defs>${soft(`${id}-gz`, moon, 0.62)}</defs><ellipse rx="260" ry="58" fill="url(#${id}-gz)"/>`),
      his: near ? shine(pen, `${id}-aura`, 'is-his', 0, 0, 112, '#b9a7ff', 0.75) + pen.it('is-his is-whirl is-slow', 0, 0, 260, 260, '-130 -130 260 260', L(c.star, 0.8, [[62, 0.2, 1.1], [62, 2.4, 3.5], [62, 4.6, 5.2], [72, 1.3, 2.3], [72, 3.6, 4.7], [82, 0, 0.7], [82, 1.6, 2.9], [82, 4.2, 5.4], [92, 0.7, 1.6], [92, 2.9, 3.3], [92, 5, 6.1], [102, 0.1, 0.9], [102, 2, 2.7], [102, 3.5, 4.4], [113, 1.2, 1.9], [113, 2.9, 3.9], [113, 5.3, 5.9], [124, 0.3, 1], [124, 4.1, 4.9]].map((x) => arc(...x)).join(''), 'opacity=".8"')) : '',
    };
  },
};
/** What the ruler of today adds, or nothing. With the big creature between the lines the water, the lava, the air is before the distance: then the signs stand in front of that. */
function reign(c, o) {
  const m = RULER[o.boss]?.(c, o) ?? {};
  return o.between ? { ...m, his: `${m.deep ?? ''}${m.back ?? ''}${m.his ?? ''}`, deep: '', back: '' } : m;
}

// ---------------------------------------------------------------- the sea: the tide went out so far that the sea stands upright, and one looks into it

/** A fish that swims to the left, 30 long, its middle at x, y. */
const fish = (x, y, k = 1) => `M${r1(x - 15 * k)} ${r1(y)}q${r1(9 * k)} ${r1(-11 * k)} ${r1(22 * k)} ${r1(-3 * k)}l${r1(9 * k)} ${r1(-6 * k)}q${r1(-3 * k)} ${r1(9 * k)} 0 ${r1(18 * k)}l${r1(-9 * k)} ${r1(-6 * k)}q${r1(-13 * k)} ${r1(8 * k)} ${r1(-22 * k)} ${r1(-3 * k)}Z`;
const SHOAL = [[0, 0, 1.1], [40, -18, 0.9], [36, 17, 1], [78, -4, 1], [82, -36, 0.8], [76, 30, 0.85], [118, 12, 0.9], [122, -22, 0.8], [158, -4, 0.75], [160, 28, 0.7], [196, 10, 0.7]].map((f) => fish(...f)).join('');

/** Seaweed: a stem that sways, with leaves on both sides. */
function weed(x, y, h, seed) {
  const r = rand(seed), n = Math.round(h / 22), lean = (r() - 0.5) * 40, at = (t) => [x + Math.sin(t * 4 + seed) * 10 * t + lean * t * t, y - h * t];
  let d = '';
  for (let i = 1; i <= n; i++) {
    const [a, b] = at(i / n), side = i % 2 ? 1 : -1, w = side * (30 - 14 * (i / n)) * (0.8 + r() * 0.4), up = 20 + r() * 8;
    d += `M${r1(a)} ${r1(b + 8)}q${r1(w * 0.3)} ${r1(-up * 0.2)} ${r1(w)} ${r1(-up)}q${r1(-w * 0.9)} ${r1(up * 0.1)} ${r1(-w)} ${r1(up)}Z`;
  }
  const [x1, y1] = at(0.33), [x2, y2] = at(0.66), [x3, y3] = at(1);
  return `${d}M${r1(x - 3)} ${y}C${r1(x1 - 3)} ${r1(y1)} ${r1(x2 - 2)} ${r1(y2)} ${r1(x3)} ${r1(y3 - 14)}C${r1(x2 + 3)} ${r1(y2)} ${r1(x1 + 4)} ${r1(y1)} ${r1(x + 4)} ${y}Z`;
}
/** Marks of the water in the sand, larger the nearer they are. Few of them in the middle. */
function ripples(y, y2, n, seed, size, quiet = 0) {
  const r = rand(seed);
  let d = '';
  for (let i = 0; i < n; i++) {
    const t = (i + r()) / n, ry = y + (y2 - y) * t, w = size * (0.6 + 0.8 * t) * (0.7 + r() * 0.7), x = (r() - 0.5) * 2 * 1500;
    if (Math.abs(x) < quiet && r() < 0.6) continue;
    d += `M${r1(x)} ${r1(ry)}q${r1(w / 4)} ${r1(-w * 0.07)} ${r1(w / 2)} 0t${r1(w / 2)} 0`;
  }
  return d;
}
/** Small things in a frame of 40, put down at x, y in any size. */
const lay = (x, y, k, inner) => `<g transform="translate(${r1(x)} ${r1(y)}) scale(${k})">${inner}</g>`;
const starfish = (a, b) => P(a, 'M0-15Q3-7 6-7Q15-7 16-5Q11 0 9 2Q13 10 11 12Q4 8 0 8Q-6 9-11 13Q-11 6-9 2Q-14 0-17-5Q-9-6-6-7Q-3-11 0-15Z') + `<g fill="${b}"><circle cy="-5" r="1.700"/><circle cx="6" cy="1" r="1.700"/><circle cx="3" cy="7" r="1.700"/><circle cx="-4" cy="7" r="1.700"/><circle cx="-6" r="1.700"/></g>`;
const shell = (a, b) => P(a, 'M-13 0Q-15-20 0-21Q15-20 13 0Q6 5 0 5Q-6 5-13 0Z') + L(b, 2, 'M0 3V-17M-3 3L-9-11M3 3L9-11');
/** A fan of coral on a short foot. */
const fan = (a, b) => P(a, 'M-5 0Q-7-16-29-26Q-49-60-23-74Q-1-92 21-76Q51-60 29-26Q9-22 6 0Z') + L(b, 3, 'M0-4V-66M0-22Q-14-36-20-54M0-22Q14-36 21-54M0-40L-9-60M0-40L9-60');

function sea(c, o, m) {
  const { id, together, between, pen } = o, foot = together ? 652 : 338, k = (foot - 92) / 246, deep = (v) => r1(92 + (v - 92) * k); // the wall of water is higher when one looks past the far bank
  const rim = wavy(92, 7, 170, 3), beds = [-1180, -930, -640, -390, -285, 305, 420, 690, 960, 1210, 1500, -1500], tall = 0.6 + 0.4 * k;
  const beam = (x, w, w2) => `M${x} 96h${w}L${r1(x + w + 150 * k)} ${foot}h${-w2}Z`;
  const far = pen.sheet('is-sky', [0, foot],
    `<defs>${fade(`${id}-sky`, 0, 92, [[0, c.sky], [1, c.low]])}${fade(`${id}-w`, 92, foot, [[0, c.w1], [0.42, c.w2], [1, c.w3]])}</defs>`,
    `<rect x="${-W}" y="-600" width="${2 * W}" height="720" fill="url(#${id}-sky)"/>`,
    P(c.low, 'M-760 62q0-9 60-9h240q50 0 50 8t-50 8h-260q-40 0-40-7ZM300 40q0-8 50-8h190q60 0 60 7t-50 7H340q-40 0-40-6ZM-190 30q0-6 40-6h120q40 0 40 6t-40 6H-150q-40 0-40-6Z', 'opacity=".75"'),
    m.sun ?? `<circle cx="100" cy="92" r="52" fill="${c.sun}"/>`, L(c.weed, 3.5, 'M-8 34q9-9 15 0q8-9 16-1M196 22q7-7 12 0q6-7 13-1M-300 50q8-8 14 0q7-8 14-1', 'opacity=".8"'),
    m.rim ?? '', P(`url(#${id}-w)`, down(rim, foot + 40)))
    + (m.boat ?? pen.it('is-boat', 102, 62, 80, 90, '-38 -58 80 90', P(c.sail, 'M3-52C20-40 27-24 27-9H3Z') + P(c.sail2, 'M-1-46C-14-32-18-20-19-9H-1Z') + P(c.rock2, 'M-30-5H34Q30 11 20 13H-18Q-28 8-30-5Z') + L(c.rock2, 3, 'M1-54V-4') + P(c.w2, 'M-32 5Q-16 2 0 5T34 4L22 18H-20Z', 'opacity=".75"')))
    + (m.deep ?? '')
    + pen.sheet('is-back', [80, foot + 20],
      `<defs>${fade(`${id}-r`, 92, foot, [[0, c.ray, 0.5], [1, c.ray, 0]])}</defs>`,
      L(c.sun, 6, `M58 ${deep(116)}h84M72 ${deep(130)}h50M66 ${deep(146)}h72M82 ${deep(162)}h34`, `opacity="${m.sun == null ? 0.45 : 0}"`),
      P(`url(#${id}-r)`, beam(-560, 120, 220) + beam(-226, 54, 128) + beam(196, 104, 180) + beam(640, 50, 100) + beam(-960, 100, 180) + beam(980, 110, 170), `opacity="${m.rays ?? 1}"`),
      P(mix(c.w3, c.weed, 0.55), `M${-W} ${foot + 40}V${deep(250)}C-1700 ${deep(210)} -1300 ${deep(262)} -1000 ${deep(236)}S-560 ${deep(214)} -420 ${deep(276)}S-120 ${deep(322)} 0 ${deep(324)}S230 ${deep(306)} 380 ${deep(268)}S720 ${deep(226)} 940 ${deep(248)}S1500 ${deep(204)} ${W} ${deep(250)}V${foot + 40}Z`, 'opacity=".6"'),
      P(c.weed, beds.map((x, i) => weed(x, foot + 12, (96 + ((i * 53) % 84)) * tall, i + 1) + weed(x + 34, foot + 12, (70 + ((i * 37) % 60)) * tall, i + 31)).join('')),
      ...[-520, -330, 352, 560, 820, -820, 1100, -1100].map((x, i) => (i % 3 === 0 ? lay(x, foot + 8, 0.95, fan(c.coral, light(c.coral, 0.3))) : i % 3 === 1 ? L(c.reef, 11, twigs(x, foot + 14, 34, 0, 2, rand(i + 3))) : lay(x, foot + 8, 1, P(c.reef, 'M-46 0Q-44-46 0-48T50 0Z') + L(light(c.reef, 0.25), 3, 'M-26-10q2-20 14-22M0-10q0-26 16-26M26-10q-2-14 8-14')))),
      L(c.rim, 5, rim), L(c.rim, 2.5, wavy(103, 4, 120, 6), 'opacity=".55"'))
    + (m.shoal ?? pen.it('is-shoal', -210, deep(172), 240, 90, '-20 -45 240 90', P(c.fish, SHOAL)));

  const low = pen.sheet('is-low', [500, 1000],
    `<defs>${fade(`${id}-c`, 520, 660, [[0, c.creek2], [1, c.creek]])}${fade(`${id}-n`, 640, 1000, [[0, c.near], [1, c.near2]])}</defs>`,
    together ? '' : band(`url(#${id}-c)`, between ? 230 : 470, 700) + L(light(c.creek, 0.45), 4, 'M-1120 584h120M-1080 596h50M-640 578h90M-430 604h110M-250 590h60M180 596h90M330 576h120M520 606h70M760 584h130M1060 600h90', 'opacity=".8"'),
    P(c.foam, down(wavy(640, 6, 120, 14), 720)), P(c.near2, down(wavy(652, 5, 120, 14), 720)), P(`url(#${id}-n)`, down(wavy(656, 5, 150, 15), 1300)),
    P(c.wet, [[-330, 690, 110, 12], [420, 700, 150, 13], [-760, 706, 170, 15], [900, 694, 150, 12]].map(([x, y, a, b], i) => blob(x, y, a, b, i + 4)).join(''), 'opacity=".75"'),
    L(c.mark2, 4.5, ripples(690, 990, 90, 5, 110, 300), 'opacity=".45"'), L(light(c.near, 0.5), 3, ripples(696, 990, 60, 8, 90, 340), 'opacity=".5"'))
    + (m.low ?? '')
    + pen.edge('left', P(c.rock, 'M-40 1040V772C10 748 62 760 96 800C130 804 156 828 168 866C212 876 236 910 240 960L246 1040Z') + P(c.rock2, 'M-40 1040V850C30 838 70 862 92 906C140 900 180 926 196 1040Z')
      + L(c.coral, 13, twigs(40, 800, 40, -0.15, 2, rand(12))) + L(light(c.coral, 0.35), 4, twigs(38, 798, 40, -0.15, 2, rand(12))) + lay(128, 836, 0.8, fan(c.warm, light(c.warm, 0.35))) + P(c.weed, weed(196, 900, 96, 3) + weed(214, 930, 80, 9)) + lay(150, 948, 1.7, starfish(c.warm, light(c.warm, 0.5))))
    + pen.edge('right', P(c.creek, blob(-104, 968, 128, 36, 3, 9, 0.12)) + L(light(c.creek, 0.6), 4, 'M-180 960q30-16 70-18M-60 980h40') + P(c.rock, 'M40 1040V808C-10 790-44 806-62 840C-100 846-118 872-116 912C-84 940-20 950 40 1040Z') + P(c.rock2, 'M40 1040V880C6 868-26 880-44 914C-60 930-40 960 40 1040Z')
      + lay(-34, 826, 0.9, fan(c.coral, light(c.coral, 0.35))) + P(c.weed, weed(-96, 884, 90, 5)) + lay(-196, 968, 1.5, shell(light(c.coral, 0.55), c.coral)));

  const crest = 'M60 V-60H-60C-150-36-262-6-322 54C-344 76-354 96-350 120C-334 102-314 92-292 92C-302 108-302 124-292 138C-274 110-250 98-220 104C-230 122-228 140-214 154C-196 124-164 112-134 128C-92 152-70 222';
  const up = (together
    ? pen.sheet('is-up', [320, 580],
      `<defs>${fade(`${id}-s`, 334, 492, [[0, c.wet], [0.3, c.sand], [1, c.sand2]])}</defs>`,
      P(c.edge2, `M${-W} 460V556${wavy(556, 9, 210, 12, -W, -150).replace(/^M\S+ [\d.-]+/, '')}C-90 556-40 552-22 520C-10 498-14 470-30 460Z`), P(c.edge, `M${-W} 460V530${wavy(530, 8, 170, 17, -W, -140).replace(/^M\S+ [\d.-]+/, '')}C-70 532-26 520-12 492L-20 460Z`),
      P(c.foam, `${wavy(334, 6, 100, 8, -W, -90)}C-20 336 20 380 22 428C24 474 4 496-24 498H${-W}Z`), P(`url(#${id}-s)`, `${wavy(346, 5, 130, 9, -W, -100)}C-30 348 6 386 8 428C10 470-6 490-30 492H${-W}Z`),
      P(c.w2, [[-180, 366, 110, 9], [-560, 370, 160, 10], [-1000, 372, 170, 10]].map(([x, y, a, b], i) => blob(x, y, a, b, i + 1)).join(''), 'opacity=".28"'), L(c.mark, 3.5, 'M-620 402q30-8 60 0t60 0M-300 396q26-7 52 0t52 0M-880 440q34-9 68 0t68 0M-420 456q32-8 64 0t64 0M-200 470q24-7 48 0t48 0', 'opacity=".5"'),
      lay(-262, 470, 1, starfish(c.warm, light(c.warm, 0.5))))
    : pen.sheet('is-up', [320, 665],
      `<defs>${fade(`${id}-s`, 334, 492, [[0, c.wet], [0.3, c.sand], [1, c.sand2]])}${fade(`${id}-e`, 492, 560, [[0, c.edge], [1, c.edge2]])}</defs>`,
      P(c.edge2, down(wavy(546, 9, 210, 12), 480)), P(`url(#${id}-e)`, down(wavy(530, 8, 170, 17), 480)), L(c.edge2, 3, ripples(508, 528, 34, 4, 90), 'opacity=".5"'),
      P(c.foam, down(wavy(334, 6, 100, 8), 494)), P(`url(#${id}-s)`, down(wavy(346, 5, 130, 9), 494)),
      P(c.w2, [[-150, 366, 120, 9], [210, 372, 150, 10], [-560, 370, 160, 10], [640, 366, 190, 11], [-1000, 372, 170, 10], [1060, 370, 160, 10]].map(([x, y, a, b], i) => blob(x, y, a, b, i + 1)).join(''), 'opacity=".28"'),
      L(c.mark, 3.5, ripples(376, 486, 60, 2, 80, 220), 'opacity=".5"'), L(light(c.sand2, 0.6), 4, `M${-W} 491H${W}`, 'opacity=".7"'),
      lay(-262, 470, 1, starfish(c.warm, light(c.warm, 0.5))), lay(286, 474, 0.9, shell(light(c.coral, 0.5), c.coral)),
      between ? '' : P(c.edge2, 'M-36 494L-54 664H58L40 494Z', 'opacity=".3"') + P(c.plank2, 'M-34 486h8L-40 662h-12ZM26 486h8L54 662H42Z') + P(c.plank, [492, 510, 530, 552, 576, 602, 630].map((y, i) => `M${-40 - i * 2.4} ${y + (i % 2)}L${40 + i * 2.4} ${y - (i % 3) + 1}l1 ${9 + i}L${-41 - i * 2.4} ${y + 10 + i}Z`).join('')) + P(light(c.plank, 0.35), [492, 510, 530, 552, 576, 602, 630].map((y, i) => `M${-40 - i * 2.4} ${y + (i % 2)}L${40 + i * 2.4} ${y - (i % 3) + 1}v2.500L${-40 - i * 2.4} ${y + 3}Z`).join(''))))
    + (m.up ?? '')
    + pen.edge('left', P(c.reef, 'M-40 352V168C18 150 66 178 78 226C104 236 118 260 120 292C156 300 178 322 190 352Z') + P(mix(c.reef, c.rock, 0.5), 'M-40 352V244C10 236 40 254 52 288C90 292 110 316 118 352Z')
      + L(c.coral, 10, twigs(22, 190, 30, 0.1, 2, rand(8))) + lay(96, 262, 0.62, fan(c.warm, light(c.warm, 0.3))) + P(c.weed, weed(146, 330, 110, 7) + weed(164, 340, 84, 2)))
    + (m.wave === false ? '' : pen.edge('right', `<defs>${fade(`${id}-k`, -20, foot, [[0, light(c.w1, 0.2)], [0.5, c.w2], [1, c.w3]])}</defs>`
      + `<g transform="translate(0 ${r1((foot + 12) * 0.08)}) scale(.74 .92)">` + P(`url(#${id}-k)`, `${crest.replace('M60 V', `M60 ${foot + 12}V`)}-84 ${foot + 12}Z`)
      + P(c.w3, `M-214 154C-196 124-164 112-134 128C-92 152-70 222-84 ${foot + 12}H-44C-26 240-50 140-112 108C-160 92-206 108-214 154Z`, 'opacity=".55"')
      + L(light(c.w1, 0.55), 6, 'M-298 70C-236 26-150 16-76 26M-262 92C-206 58-134 54-66 66M-176 100C-120 92-70 108-34 146', 'opacity=".7"')
      + L(c.foam, 13, 'M-60-34C-150-30-256-2-316 58') + P(c.foam, 'M-350 122C-336 100-316 90-290 92C-300 106-304 122-292 140C-276 112-252 98-218 104C-230 120-230 138-214 156C-206 128-190 118-172 116C-196 84-232 76-258 84C-280 66-306 66-322 54C-344 76-354 96-350 122Z')
      + `<g fill="${c.foam}"><circle cx="-368" cy="150" r="7"/><circle cx="-340" cy="172" r="5"/><circle cx="-306" cy="166" r="6"/><circle cx="-250" cy="176" r="5"/><circle cx="-384" cy="112" r="4.500"/></g></g>`));
  return { far, his: m.his ?? '', low, up, over: m.over ?? '' };
}

// ---------------------------------------------------------------- the volcano: the mountain is an organ of basalt, and the lava plays on it

/** The four faces of a pipe with six corners: its top and three sides. The light comes from the left. */
function faces(x, w, top, foot) {
  const q = r1(w * 0.28), m = r1(w * 0.44), h = r1(w * 0.15);
  return [`M${r1(x)} ${r1(top)}l${q} ${-h}h${m}l${q} ${h}l${-q} ${h}h${-m}Z`, `M${r1(x)} ${r1(top)}l${q} ${h}V${foot}H${r1(x)}Z`, `M${r1(x + w * 0.28)} ${r1(top + w * 0.15)}h${m}V${foot}h${-m}Z`, `M${r1(x + w * 0.72)} ${r1(top + w * 0.15)}l${q} ${-h}V${foot}h${-q}Z`];
}
/** Pipes that stand side by side, each [x, top]. No two cover each other, so all of them together are four shapes. */
const pipes = (list, w, foot, tones) => { const all = list.map(([x, top]) => faces(x, w, top, foot)); return tones.map((c, i) => P(c, all.map((f) => f[i]).join(''))).join(''); };
/** A tower of the organ: `rise` says how much lower each pipe is than the one nearer to the middle. With `glowing` they have mouths, all in one row. */
function tower(cx, n, w, top, rise, foot, tones, glowing, mouths) {
  const list = Array.from({ length: n }, (_, i) => [cx + (i - n / 2) * w, top + Math.abs(i - (n - 1) / 2) * rise]), lips = mouths ? list.map(([x, y]) => [x, Math.max(y + w * 0.62, mouths)]) : [];
  return pipes(list, w, foot, tones) + (mouths ? P(glowing, lips.map(([x, y]) => `M${r1(x + w * 0.32)} ${r1(y)}h${r1(w * 0.36)}v${r1(w * 0.1)}q${r1(-w * 0.18)} ${r1(w * 0.12)} ${r1(-w * 0.36)} 0Z`).join('')) + P(tones[3], lips.map(([x, y]) => `M${r1(x + w * 0.27)} ${r1(y)}q${r1(w * 0.23)} ${r1(-w * 0.34)} ${r1(w * 0.46)} 0Z`).join('')) : '');
}
/** The tiles of a floor of basalt seen from the side: [the lines between them, some of them by themselves, a few far out with lava around them]. `eye` is how high the horizon would be. */
function tiles(y, y2, eye, size, seed) {
  const r = rand(seed), H = y2 - eye, at = (u, v) => { const z = 1 + v / 1000, s = 1 / z; return [r1(u * s), r1(eye + H * s)]; }, far = (H / (y - eye) - 1) * 1000, a = size / 2, b = size * 0.5;
  let lines = '', some = '', hot = '';
  for (let row = -1, v = -b; v < far + b * 2; row++, v = row * b * 1.5) for (let u = -1500 * (1 + v / 1000) - (row & 1) * a; u < 1500 * (1 + v / 1000); u += size) {
    const c = [[u - a, v], [u - a, v + b], [u, v + b * 1.5], [u + a, v + b], [u + a, v], [u, v - b * 0.5]].map(([p, q]) => at(p, Math.max(-60, q)));
    lines += `M${c[0]}L${c[1]}L${c[2]}L${c[3]}`;
    if (r() < 0.16) some += `M${c.join('L')}Z`;
    if (Math.abs(c[2][0]) > 560 && r() < 0.09) hot += `M${c.join('L')}Z`;
  }
  return [lines, some, hot].map((d) => d.replaceAll(',', ' '));
}
/** The front of a floor of basalt: the ends of its columns, hanging down unevenly. Gives the front and the points of its upper edge. */
function columns(y, w, deep, seed, [, a, b, d], from, to) {
  const r = rand(seed), h = w * 0.13;
  let A = '', B = '', D = '', rim = '';
  for (let x = from; x < to - 1; x += w) {
    const e = y + deep * (0.45 + r() * 0.55), q = w * 0.28;
    A += `M${r1(x)} ${r1(y)}l${r1(q)} ${r1(h)}V${r1(e + h)}L${r1(x)} ${r1(e)}Z`; B += `M${r1(x + q)} ${r1(y + h)}h${r1(w - 2 * q)}V${r1(e + h)}h${r1(2 * q - w)}Z`; D += `M${r1(x + w - q)} ${r1(y + h)}L${r1(x + w)} ${r1(y)}V${r1(e)}L${r1(x + w - q)} ${r1(e + h)}Z`;
    rim += `L${r1(x + q)} ${r1(y + h)}H${r1(x + w - q)}L${r1(x + w)} ${r1(y)}`;
  }
  return [P(a, A) + P(b, B) + P(d, D), `L${from} ${y}${rim}`];
}
/** A stone with six sides that stands on y + h. */
const block = (x, y, w, h, tones) => pipes([[x - w / 2, y]], w, y + h, tones);

function volcano(c, { id, together, between, pen }, m) {
  const foot = together ? 600 : 345, stone = (a, b, t, up = 0.12) => [light(a, up * 2.6), light(a, up), a, mix(a, b, t)], warm = (x, t) => mix(x, c.lava2, t);
  const p1 = stone(c.p1, c.p2, 0.35), p2 = stone(c.p2, c.p3, 0.4, 0.1), p3 = stone(c.p3, c.p4, 0.5, 0.09), rock = (t, up) => stone(c.rock, c.rock2, t, up);
  /** Lava that a pipe sings: out of its mouth and down along it. */
  const song = (x, w, y) => [[c.lava3, 0.26, 0.62], [c.lava2, 0.2, 0.42], [c.lava, 0.09, 0.14]].map(([f, a, b]) => P(f, `M${r1(x - w * a)} ${y}C${r1(x - w * a)} ${y + 60} ${r1(x - w * a)} ${foot - 60} ${r1(x - w * b)} ${foot}H${r1(x + w * b)}C${r1(x + w * a)} ${foot - 60} ${r1(x + w * a)} ${y + 60} ${r1(x + w * a)} ${y}Z`)).join('');
  const sides = [-1, 1], groups = [[178, 3, 50, 262], [340, 5, 58, 186], [768, 7, 60, 92], [1150, 5, 60, 176], [1520, 7, 60, 104], [1980, 9, 60, 150]];
  const far = pen.sheet('is-sky', [0, foot],
    `<defs>${fade(`${id}-sky`, -20, 330, [[0, c.sky], [1, c.low]])}${glow(`${id}-h`, 0, foot - 10, 560, [[0, c.haze, 1], [0.45, c.haze, 0.7], [1, c.haze, 0]])}</defs>`,
    `<rect x="${-W}" y="-600" width="${2 * W}" height="${foot + 640}" fill="url(#${id}-sky)"/>`,
    P(c.cloud, `${puffs([[-900, 120], [-860, 84], [-790, 92], [-730, 60], [-640, 78], [-570, 66], [-520, 104], [-470, 120]])}Z${puffs([[-330, 78], [-300, 54], [-240, 60], [-190, 40], [-130, 58], [-96, 78]])}Z${puffs([[150, 66], [180, 44], [236, 50], [290, 26], [350, 46], [396, 66]])}Z${puffs([[620, 112], [660, 76], [740, 84], [810, 50], [900, 70], [960, 60], [1010, 112]])}Z`, 'opacity=".5"'),
    m.sun ?? `<circle cx="0" cy="104" r="58" fill="${c.sun}"/>`) + (m.back ?? '')
    + pen.sheet('is-back', [0, foot + 20],
      `<defs>${fade(`${id}-g`, foot - 170, foot, [[0, c.lava2, 0], [1, c.lava2, 0.6]])}</defs>`,
      sides.map((s) => [[118, 3, 44, 262], [262, 5, 44, 172], [470, 5, 46, 118], [690, 7, 46, 190], [980, 7, 48, 96], [1300, 9, 48, 170], [1700, 9, 48, 110], [2150, 11, 48, 170]].map(([x, n, w, top]) => tower(s * x, n, w, top, 20, foot, p1)).join('')).join(''),
      `<rect x="-1000" y="0" width="2000" height="${foot}" fill="url(#${id}-h)" opacity="${m.haze ?? 0.7}"/>`,
      sides.map((s) => groups.map(([x, n, w, top]) => tower(s * x + (s < 0 ? -20 : 0), n, w, top, 22, foot, p2, c.lava2, top + (x < 200 ? 30 : 96))).join('')).join(''),
      `<rect x="${-W}" y="${foot - 170}" width="${2 * W}" height="170" fill="url(#${id}-g)"/>`,
      song(-198, 50, 294), song(-302, 58, 284), song(708, 60, 190), song(-788, 60, 190), song(-1170, 60, 274), song(1210, 60, 274), song(340, 58, 284), song(1520, 60, 202), song(-1600, 60, 202),
      together ? '' : P(c.lava2, down(wavy(foot - 9, 3, 160, 4), foot + 30)))
    + (m.deep ?? '');

  const [near, nearSome, nearHot] = tiles(642, 1000, 430, 250, 7), [front, edge] = columns(646, 96, 32, 5, [0, warm(c.near2, 0.45), warm(c.near2, 0.18), c.mark2], -W - 60, W), ground = `M${-W - 60} 1300${edge}V1300Z`;
  const stones = [[-20, 552, 62, 12], [16, 580, 74, 14], [-12, 612, 88, 16]], hot = [mix(c.edge, c.haze, 0.35), warm(c.edge, 0.3), c.edge, c.edge2];
  const low = pen.sheet('is-low', [500, 1000],
    `<defs>${fade(`${id}-l`, 530, 655, [[0, c.lava3], [0.4, c.lava2], [0.8, c.lava], [1, c.lava2]])}${fade(`${id}-n`, 640, 1000, [[0, warm(c.near, 0.5)], [0.14, warm(c.near, 0.2)], [0.4, c.near], [1, c.near2]])}<clipPath id="${id}-c1"><path d="${ground}"/></clipPath></defs>`,
    band(`url(#${id}-l)`, together ? 578 : between ? 230 : 510, 690),
    P(c.edge2, [[-1140, 600, 90, 9], [-930, 578, 60, 7], [-700, 606, 110, 10], [-470, 586, 70, 8], [-250, 606, 80, 9], [230, 590, 74, 8], [420, 610, 100, 9], [640, 584, 66, 7], [880, 604, 110, 10], [1130, 586, 80, 8]].map(([x, y, a, b], i) => blob(x, y, a, b, i + 2, 7, 0.25)).join(''), 'opacity=".55"'),
    between ? '' : P(light(c.lava, 0.5), stones.map(([x, y, w, h]) => blob(x, y + h + 4, w * 0.7, 9, 3, 8, 0.06)).join(''), 'opacity=".8"') + stones.map(([x, y, w, h]) => block(x, y, w, h, hot)).join(''),
    front, P(`url(#${id}-n)`, ground), G(`clip-path="url(#${id}-c1)"`, P(light(c.near, 0.28), nearSome, 'opacity=".28"'), L(c.mark2, 3.5, near, 'opacity=".4"'), L(c.lava3, 9, nearHot, 'opacity=".55"'), L(c.lava, 4, nearHot)),
  ) + (m.low ?? '')
    + pen.edge('left', block(20, 742, 120, 300, rock(0.4, 0.09)) + block(118, 812, 120, 240, rock(0.4, 0.1)) + block(4, 856, 130, 240, rock(0.4, 0.13)) + block(196, 890, 120, 200, rock(0.35, 0.14)) + block(100, 932, 130, 200, rock(0.3, 0.17)))
    + pen.edge('right', block(-14, 790, 120, 260, rock(0.4, 0.09)) + block(-100, 846, 104, 140, rock(0.35, 0.12)) + block(14, 874, 116, 160, rock(0.35, 0.14))
      + P(mix(c.spring2, c.near2, 0.45), blob(-150, 950, 196, 56, 5, 9, 0.1)) + P(c.springrim, blob(-150, 946, 174, 46, 5, 9, 0.1)) + P(c.spring, blob(-150, 944, 152, 37, 5, 9, 0.1)) + P(c.spring2, blob(-156, 942, 96, 20, 7, 8, 0.12)) + L('#ffffff', 4, 'M-246 936q30-14 66-16M-100 958q34 2 56-8', 'opacity=".7"'));

  const end = together ? 0 : W, [face, line] = columns(486, 88, 66, 21, [0, warm(c.edge, 0.34), warm(c.edge, 0.08), c.edge2], -W - 40, end), [floor, floorSome] = tiles(326, 492, 215, 230, 3);
  const up = pen.sheet('is-up', [320, 670],
    `<defs>${fade(`${id}-s`, 326, 492, [[0, mix(c.floor, c.haze, 0.55)], [0.4, c.floor], [1, c.floor2]])}<clipPath id="${id}-c2"><path d="M${-W - 40} 337${line}V337Z"/></clipPath></defs>`,
    face, P(`url(#${id}-s)`, `${wavy(332, 3, 180, 9, -W, end - 60)}L${end} 332V486L${-W - 40} 486Z`), P(`url(#${id}-s)`, `M${-W - 40} 470${line}V470Z`),
    G(`clip-path="url(#${id}-c2)"`, P(light(c.floor, 0.3), floorSome, 'opacity=".32"'), L(c.mark, 3, floor, 'opacity=".4"'))) + (m.up ?? '')
    + pen.edge('left', tower(16, 3, 74, 54, 44, 352, p3, c.lava2, 180))
    + pen.edge('right', tower(-4, 3, 78, 96, 46, together ? foot : 352, p3, c.lava2, 214));
  return { far, his: m.his ?? '', low, up, over: m.over ?? '' };
}

// ---------------------------------------------------------------- the sky: every island hangs from a star

const CUMULUS = puffs([[0, 0], [-14, -34], [18, -66], [52, -70], [58, -112], [100, -138], [122, -182], [176, -206], [232, -194], [262, -156], [304, -148], [322, -104], [368, -92], [396, -54], [436, -38], [446, 0]]) + 'Z';
const CUMULIT = puffs([[6, -6], [-6, -32], [22, -60], [56, -64], [64, -106], [104, -132], [126, -174], [176, -196], [222, -186], [240, -158]]) + puffs([[240, -158], [204, -146], [186, -112], [142, -102], [124, -64], [86, -58], [70, -24], [36, -14], [6, -6]], 0.7, true) + 'Z';
const BANK = puffs([[0, 0], [6, -22], [40, -30], [66, -52], [112, -50], [142, -78], [196, -84], [240, -60], [290, -64], [326, -36], [372, -34], [400, -14], [420, 0]]) + 'Z';
const BANKLIT = puffs([[8, -4], [16, -20], [46, -26], [72, -46], [114, -44], [146, -70], [196, -75], [230, -54]]) + puffs([[230, -54], [180, -46], [150, -30], [110, -26], [70, -8], [8, -4]], 0.75, true) + 'Z';
/** A cloud that stands on y, its left foot at x. `s` its size, negative: the other way round. */
const cloud = (lit, x, y, s, a, b, tall = 1) => `<g transform="translate(${r1(x)} ${r1(y)}) scale(${s} ${r1(Math.abs(s) * tall * 100) / 100})"><path d="${lit === 'bank' ? BANK : CUMULUS}" fill="${b}"/>${a ? `<path d="${lit === 'bank' ? BANKLIT : CUMULIT}" fill="${a}"/>` : ''}</g>`;
const star4 = (x, y, s) => `M${r1(x)} ${r1(y - s)}Q${r1(x + s * 0.14)} ${r1(y - s * 0.14)} ${r1(x + s)} ${r1(y)}Q${r1(x + s * 0.14)} ${r1(y + s * 0.14)} ${r1(x)} ${r1(y + s)}Q${r1(x - s * 0.14)} ${r1(y + s * 0.14)} ${r1(x - s)} ${r1(y)}Q${r1(x - s * 0.14)} ${r1(y - s * 0.14)} ${r1(x)} ${r1(y - s)}Z`;

/** A small island, 130 wide, on its thread: from the star at `top` to a knot, and from there to both ends. */
function islet(c, x, y, s, top, what) {
  const h = (v) => r1((top - y) / s + v), rock = 'M-60 2C-54 30-40 40-30 46L-22 72L-8 58L4 92L18 60L30 68L38 44C52 34 58 20 60 2Z';
  const things = {
    tree: P(c.edge2, 'M-4-8Q0-30-6-44H4Q3-26 8-8Z') + P(c.tree, puffs([[-34, -46], [-40, -66], [-18, -78], [-4, -98], [22, -88], [36, -64], [26, -42]]) + 'Z') + P(light(c.tree, 0.3), puffs([[-30, -52], [-32, -66], [-14, -72], [-2, -88], [12, -80]]) + 'Q-4-60-30-52Z'),
    house: P(c.wall, 'M-20-10V-40H16V-10Z') + P(mix(c.wall, c.edge2, 0.35), 'M4-10V-40H16V-10Z') + P(c.roof, 'M-28-36L-4-64L26-36Z') + P(c.sun, 'M-12-30h9v9h-9Z') + P(c.tree, puffs([[20, -10], [18, -24], [34, -30], [42, -10]]) + 'Z'),
    mill: P(c.wall, 'M-12-10L-7-52H7L12-10Z') + P(c.roof, 'M-10-50L0-64L10-50Z') + L(c.sail, 4, 'M0-50L-26-68M0-50L18-76M0-50L26-32M0-50L-18-24') + P(c.sail, 'M-26-68l16 3l-2 8ZM18-76l-4 16l8 4ZM26-32l-16-3l2-8ZM-18-24l4-16l-8-4Z'),
    bell: L(c.roof, 6, 'M-22-8V-46Q0-66 22-46V-8') + P(c.sun, 'M-8-26Q-7-42 0-43Q7-42 8-26L11-22H-11Z') + `<circle cy="-19" r="3.500" fill="${c.edge2}"/>`,
  };
  return P(c.star, star4(x, top, 13)) + `<g transform="translate(${r1(x)} ${r1(y)}) scale(${s})">` + L(c.thread, r1(2.2 / s), `M0 ${h(12)}V-126M0-126L-52-4M0-126L52-4`) + `<circle cy="-126" r="4.500" fill="${c.thread}"/>`
    + P(c.edge, rock) + P(c.edge2, 'M60 2C58 20 52 34 38 44L30 68L18 60L4 92L-2 74L10 44L26 36L34 8Z', 'opacity=".7"') + (things[what] ?? '')
    + P(c.grass, 'M-66 2C-64-12-44-14-20-14C10-18 40-16 54-10C64-6 66 0 64 4Q56 14 46 6Q38 16 26 8Q16 18 4 8Q-8 18-18 8Q-30 16-40 7Q-54 14-66 2Z') + P(light(c.grass, 0.35), 'M-58-3C-50-11-30-11-12-11C10-14 34-13 50-8C30-7-20-8-58-3Z') + '</g>';
}
/** Grass that hangs over an edge, from x to x2. */
function fringe(y, x, x2, seed) {
  const r = rand(seed);
  let d = `M${x} ${y - 12}V${y}`;
  while (x < x2) { const w = 26 + r() * 34, h = 10 + r() * 16; d += `q${r1(w * 0.2)} ${r1(h)} ${r1(w * 0.5)} ${r1(h)}t${r1(w * 0.5)} ${r1(-h)}`; x += w; }
  return `${d}V${y - 12}Z`;
}
const tufts = (list) => list.map(([x, y, s]) => `M${r1(x - 11 * s)} ${y}q${r1(1 * s)} ${r1(-12 * s)} ${r1(-4 * s)} ${r1(-17 * s)}q${r1(8 * s)} ${r1(3 * s)} ${r1(10 * s)} ${r1(10 * s)}q${r1(0 * s)} ${r1(-13 * s)} ${r1(5 * s)} ${r1(-21 * s)}q${r1(6 * s)} ${r1(8 * s)} ${r1(6 * s)} ${r1(19 * s)}q${r1(3 * s)} ${r1(-8 * s)} ${r1(10 * s)} ${r1(-11 * s)}q${r1(-5 * s)} ${r1(8 * s)} ${r1(-4 * s)} ${r1(20 * s)}Z`).join('');
function meadow(y, y2, n, seed, quiet) {
  const r = rand(seed), out = [];
  for (let i = 0; i < n; i++) { const t = (i + r()) / n, x = (r() - 0.5) * 2 * 1400; if (Math.abs(x) > quiet || r() < 0.25) out.push([x, r1(y + (y2 - y) * t), 0.6 + t * 0.6]); }
  return out;
}

function sky(c, { id, together, between, pen }, m) {
  const r = rand(31), deep = together ? 660 : 340, isles = [[-168, 168, 0.62, 24, 'tree'], [214, 130, 0.5, 14, 'mill'], [-560, 132, 0.8, 20, 'house'], [610, 176, 0.86, 30, 'bell'], [-960, 190, 0.7, 26, 'mill'], [1010, 120, 0.72, 14, 'tree'], [1340, 180, 0.8, 24, 'house'], [-1360, 130, 0.7, 16, 'bell']];
  const far = pen.sheet('is-sky', [0, deep],
    `<defs>${fade(`${id}-sky`, -40, deep, [[0, c.top], [0.36, c.sky], [0.85, c.low]])}</defs>`,
    `<rect x="${-W}" y="-700" width="${2 * W}" height="1500" fill="url(#${id}-sky)"/>`,
    `<g fill="${c.star}">${each(110, () => `<circle cx="${r1((r() - 0.5) * 3000)}" cy="${r1(-40 + r() ** 1.5 * 190)}" r="${r1(0.9 + r() * 1.6)}"/>`)}</g>`, P(c.star, [[-60, 30, 8], [330, 64, 7], [-430, 36, 9], [860, 40, 9], [-1080, 70, 8], [1240, 30, 8]].map((x) => star4(...x)).join('')),
    [[-1240, 0.95], [-700, 0.8], [-330, 0.62], [520, -0.62], [900, -0.85], [1420, -1]].map(([x, s]) => cloud('', x, deep + 6, s, '', c.c3, 0.92)).join('')) + (m.back ?? '')
    + pen.sheet('is-back', [0, deep + 20], isles.filter(([x]) => !m.gone?.includes(x)).map((x) => islet(c, ...x)).join(''),
      [[-1010, 0.8], [-520, 0.7], [660, -0.72], [1130, -0.8], [-1500, 0.8], [1640, -0.8]].map(([x, s]) => cloud('', x, deep + 16, s, c.c1, c.c2)).join('')) + (m.deep ?? pen.it('is-cloud', 60, deep - 34, 330, 90, '0 -90 420 100', cloud('bank', 0, 0, 1, light(c.c1, 0.2), c.c2)))
    + pen.sheet('is-near', [deep - 100, deep + 20], [[-800, 0.9], [-330, 0.8], [40, 0.62], [330, 0.9], [820, 1], [-1250, 0.9], [1290, 0.9]].map(([x, s]) => cloud('bank', x, deep + 18, s, c.c1, c.c2)).join(''));

  const grassy = meadow(680, 985, 46, 4, 330), flowers = (list, k) => `<g fill="${c.star}">${list.filter((_, i) => i % 3 === 0).map(([x, y, s]) => `<circle cx="${r1(x + 16 * s)}" cy="${r1(y - 12 * s)}" r="${r1(k * s)}"/><circle cx="${r1(x - 18 * s)}" cy="${r1(y - 5 * s)}" r="${r1(k * 0.8 * s)}"/>`).join('')}</g>`;
  const low = pen.sheet('is-low', [500, 1000],
    `<defs>${fade(`${id}-a`, 500, 660, [[0, mix(c.sky, c.low, 0.55)], [1, c.low]])}${fade(`${id}-n`, 640, 1000, [[0, light(c.near, 0.12)], [0.4, c.near], [1, c.near2]])}</defs>`,
    together ? '' : band(`url(#${id}-a)`, between ? 230 : 470, 720),
    [[-1330, 1.1], [-820, 1.2], [-420, 0.95], [-90, 1.05], [300, 1.1], [720, 1.25], [1200, 1.1]].map(([x, s]) => cloud('bank', x, 704, s, c.c1, c.c2)).join(''),
    P(c.near2, down(wavy(646, 6, 240, 15), 1200)), P(`url(#${id}-n)`, down(wavy(652, 6, 240, 15), 1200)),
    P(c.stone, [[-470, 760, 120, 22], [380, 716, 90, 15], [760, 850, 170, 32], [-900, 880, 170, 32], [140, 930, 130, 24], [-190, 706, 80, 12]].map(([x, y, a, b], i) => blob(x, y, a, b, i + 9, 7, 0.14)).join(''), 'opacity=".32"'),
    P(c.mark2, tufts(grassy), 'opacity=".55"'), flowers(grassy, 3.7)) + (m.low ?? '');

  const end = together ? 0 : W, r2 = rand(12), keel = (x) => (together ? Math.min(1, Math.max(0.12, -x / 420)) : 1); // the ledge gets thinner towards its end
  let under = '', nearer = '';
  for (let x = -W; x < end;) {
    const w = Math.min(60 + r2() * 90, Math.max(20, end - x)), a = 520 + r2() * 26, b = 548 + r2() * 44, e = 516 + r2() * 20;
    for (const [q, y] of [[0.4, a], [0.6, b], [1, e]]) { const X = x + w * q, Y = 498 + (y - 498) * keel(X); under += `L${r1(X)} ${r1(Y)}`; nearer += `L${r1(X - w * 0.08)} ${r1(496 + (Y - 496) * 0.5)}`; }
    x += w;
  }
  const grass = meadow(362, 480, 30, 8, 240).filter(([x]) => !together || x < -40), rungs = [506, 526, 547, 569, 592, 616, 641];
  const up = pen.sheet('is-up', [320, 670],
    `<defs>${fade(`${id}-s`, 330, 492, [[0, c.grass], [1, c.grass2]])}${fade(`${id}-u`, 490, 590, [[0, c.edge2], [1, c.edge]])}</defs>`,
    P(`url(#${id}-u)`, `M${-W} 470V520${under}V470Z`), P(c.edge, `M${-W} 470V510${nearer}V470Z`),
    P(c.grass2, fringe(490, -W, together ? -30 : end, 5)), P(`url(#${id}-s)`, together ? `${wavy(334, 5, 220, 5, -W, -110)}C-30 336 14 372 12 420C12 462-6 488-40 494H${-W}Z` : `${wavy(334, 5, 220, 5)}V492H${-W}Z`),
    P(c.stone, [[-360, 446, 90, 12], [330, 392, 80, 9], [690, 452, 130, 15], [-820, 410, 120, 13]].filter(([x]) => !together || x < -100).map(([x, y, a, b], i) => blob(x, y, a, b, i + 5, 7, 0.14)).join(''), 'opacity=".32"'),
    P(c.mark, tufts(grass), 'opacity=".6"'), flowers(grass, 3.2),
    together || between ? '' : L(c.rope, 4, 'M-32 474V500Q-40 570-46 656M32 474V500Q40 570 46 656') + P(c.plank, rungs.map((y, i) => `M${-35 - i * 1.8} ${y}h${70 + i * 3.6}v9h${-70 - i * 3.6}Z`).join('')) + P(c.plank2, rungs.map((y, i) => `M${-35 - i * 1.8} ${y + 6}h${70 + i * 3.6}v5h${-70 - i * 3.6}Z`).join('')) + L(c.plank2, 7, 'M-32 494V466M32 494V466')) + (m.up ?? '');
  /** The thread of the ground itself: from its star, far above, to both hooks. */
  const hang = (s, y, x) => L(c.thread, 3.5, `M${s * x} -20V${y - 150}M${s * x} ${y - 150}L${s * (x - 34)} ${y}M${s * x} ${y - 150}L${s * (x + 40)} ${y + 4}`) + `<circle cx="${s * x}" cy="${y - 150}" r="7" fill="${c.thread}"/>` + P(c.edge2, `M${s * (x - 34) - 9} ${y + 4}q9-14 18 0ZM${s * (x + 40) - 9} ${y + 8}q9-14 18 0Z`);
  const tree = P(c.wood, 'M-86 1010C-92 940-78 890-96 846L-82 842C-62 880-62 940-56 1010Z') + P(c.tree, puffs([[-150, 846], [-166, 812], [-136, 784], [-110, 746], [-62, 742], [-30, 772], [14, 790], [16, 836], [-20, 866]]) + 'Z') + P(light(c.tree, 0.28), puffs([[-142, 838], [-148, 812], [-124, 792], [-102, 758], [-66, 754], [-46, 776]]) + puffs([[-46, 776], [-84, 790], [-98, 816], [-142, 838]], 0.7, true) + 'Z');
  return { far, his: m.his ?? '', low: low + pen.edge('left', hang(1, 700, 40)) + pen.edge('right', hang(-1, 706, 46) + tree), up: up + pen.edge('left', hang(1, 380, 74)) + (together ? '' : pen.edge('right', hang(-1, 384, 70))), over: m.over ?? '' };
}

// ---------------------------------------------------------------- the whole picture

const DRAW = { sea, volcano, sky };
const VIEW = { both: [0, 1000], upper: [0, 500], lower: [500, 500] };

/** How the pieces are put onto the page: as layers that can move by themselves, or all in one drawing that stands still. */
const live = (part) => {
  const [y, h] = VIEW[part];
  return {
    /** A drawing as wide as the window, from a to b. */
    sheet: (cls, [a, b], ...inner) => `<svg class="pm-land__sheet ${cls}" style="top:${r1(((a - y) / h) * 100)}%;height:${r1(((b - a) / h) * 100)}%" viewBox="${-W} ${a} ${2 * W} ${b - a}" preserveAspectRatio="xMidYMid slice">${inner.join('')}</svg>`,
    /** Something small that can move. x, y: its middle, or [in a high window, in a wide one]. */
    it: (cls, x, mid, w, tall, box, inner, more = '') => {
      const [a, a2] = [x].flat(), [b, b2] = [mid].flat(), two = a2 != null || b2 != null;
      return `<i class="pm-land__it ${cls}${two ? ' has-two' : ''}" style="--x:${r1(a)};--y:${r1(b)};${two ? `--x2:${r1(a2 ?? a)};--y2:${r1(b2 ?? b)};` : ''}--w:${r1(w)};--h:${r1(tall)};${more}"><svg viewBox="${box}">${inner}</svg></i>`;
    },
    /** Something far away that belongs together. x, y: where its 0, 0 is, k: how large it is, each [in a high window, in a wide one]. */
    sign: ({ x, y: [b, b2], k, go }, ...inner) => { const at = (v) => (typeof v === 'string' ? v : `calc(50% + ${r1(v)} * var(--u0))`); return `<div class="pm-land__sign${go ? ' is-going' : ''}" style="--X1:${at(x[0])};--X2:${at(x[1])};--y:${r1(b)};--y2:${r1(b2)};--k:${r2(k[0])};--k2:${r2(k[1])}">${inner.join('')}</div>`; },
    /** Something that keeps to the left or right edge: x = 0 is that edge. */
    edge: (side, inner) => `<svg class="pm-land__edge is-${side}" viewBox="${side === 'left' ? 0 : -500} ${y} 500 ${h}" preserveAspectRatio="${side === 'left' ? 'xMin' : 'xMax'}YMid meet">${inner}</svg>`,
  };
};
const STILL = {
  sheet: (cls, range, ...inner) => inner.join(''),
  it: (cls, x, mid, w, tall, box, inner) => `<svg x="${r1([x].flat()[0] - w / 2)}" y="${r1([mid].flat()[0] - tall / 2)}" width="${r1(w)}" height="${r1(tall)}" viewBox="${box}" overflow="visible">${inner}</svg>`,
  sign: ({ x, y, k }, ...inner) => `<g transform="translate(${r1(x[0])} ${r1(y[0])}) scale(${r2(k[0])})">${inner.join('')}</g>`,
  edge: () => '',
};

/** What only the camp has: a fire in the middle, of whatever burns there. */
const FIRE = {
  sea: ['<ellipse cy="8" rx="44" ry="11" fill="#7c5a45" opacity=".25"/>' + L('#8a6248', 10, 'M-27 8L17-6M27 8L-17-6') + L('#b88a63', 4, 'M-27 6L15-8M27 6L-15-8') + P('#f3e7da', 'M-44 8q0-9 9-9t9 9ZM28 11q0-8 8-8t8 8ZM-14 16q0-8 8-8t8 8Z'), 'is-flame', P('#ff8b3d', 'M0 4C-24 4-26-18-14-32C-12-24-8-22-6-24C-10-42 0-54 8-62C8-46 24-38 22-16C21-4 12 4 0 4Z') + P('#ffd866', 'M0 2C-13 2-15-10-8-19C-6-14-3-13-2-15C-4-26 3-32 6-36C6-26 14-20 13-9C12-2 7 2 0 2Z')],
  volcano: [P('#ff9a45', 'M-34 9L-16 0H18L36 9L18 18H-16Z') + P('#ffe89a', 'M-22 9L-10 4H12L24 9L12 14H-10Z') + L('#4a3355', 5, 'M-30 12L0-64L30 12M0-64V-44') + P('#3d2a49', 'M-19-40H19Q24-16 12-8H-12Q-24-16-19-40Z') + P('#5d4468', 'M-22-44H22V-37H-22ZM-19-34Q-22-18-14-10L-8-10Q-14-20-12-34Z'), 'is-steam', P('#fff6ea', puffs([[-10, -46], [-18, -58], [-6, -68], [-10, -80], [4, -88], [14, -78], [10, -66], [18, -56], [8, -46]]) + 'Z', 'opacity=".75"')],
  sky: ['<ellipse cy="8" rx="46" ry="13" fill="#5b578c" opacity=".22"/>' + P('#a9a7cf', 'M-46 8q0-12 11-12t11 12ZM-20 15q0-10 10-10t10 10ZM6 14q0-11 11-11t11 11ZM28 7q0-10 9-10t9 10Z'), 'is-flame is-star', '<circle cy="-18" r="40" fill="#ffe9a0" opacity=".28"/>' + P('#ffd666', 'M4-50Q8-49 10-44L15-31L29-29Q34-28 32-24L22-13L25 1Q25 6 20 5L6-2L-7 6Q-12 7-12 2L-10-13L-20-23Q-23-27-18-29L-4-31L1-46Q2-50 4-50Z') + P('#fff3c4', 'M3-40L7-26L-1-24L-10-24L-1-29Z') + '<path d="M0-18v5M10-18v5" stroke="#8a5a34" stroke-width="3.500" stroke-linecap="round"/>'],
};
const cosy = (pen, region, x, y, w) => { const [base, cls, fire] = FIRE[region], box = '-50 -92 100 112'; return pen.it('is-cosy', x, y, w, w * 1.12, box, base) + pen.it(`is-cosy ${cls}`, x, y, w, w * 1.12, box, fire); };
/** What only the fight has: light on the ground where the first ones meet. */
const arena = (pen, id, y, w, color) => pen.it('is-pool', 0, y, w, w * 0.2, '-100 -20 200 40', `<defs>${soft(id, color, 0.8)}</defs><ellipse rx="100" ry="20" fill="url(#${id})"/>`);

function draw({ region = 'sea', boss = null, step = 1, together = false, id = 'pm-land' }, pen) {
  const where = DRAW[region] ? region : 'sea', ruler = RULERS[boss] === where ? boss : null, n = Math.min(3, Math.max(1, step)), c = palette(where, ruler, n), ledge = together === true, between = together === 'between', at = { id, step: n, boss: ruler, together: ledge, between, near: n === 3 && !!together, pen };
  const s = DRAW[where](c, at, reign(c, at));
  return { ruler, n, where, dusk: mix(c.edge2 ?? c.p4, '#140f2e', 0.45), ...s, low: s.low + (together ? '' : arena(pen, `${id}-p1`, 912, 900, light(c.near, 0.7))) + (between ? '' : cosy(pen, where, ledge ? [0, 24] : 0, 896, 76)), up: s.up + (together ? '' : arena(pen, `${id}-p2`, 432, 760, light(c.sand ?? c.floor ?? c.grass, 0.7)) + cosy(pen, where, 0, 424, 50)) };
}

/**
 * The markup of a place. It fills the box it is put into.
 * @param {object} o
 * @param {'sea' | 'volcano' | 'sky'} o.region
 * @param {string | null} o.boss     who rules here. Without one it is an ordinary day
 * @param {1 | 2 | 3} o.step         the first, second or third fight of the floor: how near the ruler is
 * @param {'camp' | 'fight'} o.use
 * @param {boolean | 'between'} o.together   one big creature against both teams. true: the far ground is only a ledge on the left.
 *                                   'between': it stands between the two lines, the far ground is high up (see `split`)
 * @param {'both' | 'upper' | 'lower'} o.part   the whole backdrop, or one board alone
 * @param {string} o.id              keeps the gradients of several pictures on a page apart
 */
export function land(o = {}) {
  const { use = 'camp', part = 'both', together = false } = o, s = draw(o, live(part)), storey = (name, inner) => `<div class="pm-land__${name}">${inner}</div>`;
  return `<div class="pm-land is-${s.where} is-${use} is-${part}${together === 'between' ? ' is-between' : together ? ' is-together' : ''}" data-boss="${s.ruler ?? ''}" data-step="${s.n}">${storey('far', s.far)}${storey('his', s.his)}${storey('low', s.low)}${storey('up', s.up)}${storey('all', `<i class="pm-land__dusk" style="--dusk:${s.dusk}"></i>${s.over}`)}</div>`;
}

/** The same as one drawing that stands still, for a picture in "How to play" or in the album. Give it `x`, `y`, `width` and `height` like any <svg>. */
export function landPicture(o = {}) {
  const s = draw(o, STILL), [y, h] = VIEW[o.part ?? 'upper'];
  return `<svg viewBox="${-W} ${y} ${2 * W} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s.far}${s.low}${s.up}</svg>`;
}

// ---------------------------------------------------------------- a rule shows itself for a moment

const veil = (color) => `<i class="pm-land__veil" style="background:${color}"></i>`;
const zigzag = (x, y, r) => { let d = `M${r1(x + 70)} -60`, u = x + 70, n = Math.max(3, Math.round((y + 60) / 90)); for (let i = 1; i < n; i++) { u = x + 70 * (1 - i / n) + (r() - 0.5) * 90; d += `L${r1(u)} ${r1(-60 + ((y + 60) * i) / n)}`; if (i === 2) d += `M${r1(u)} ${r1(-60 + ((y + 60) * i) / n)}l${r1(60 + r() * 50)} ${r1(50 + r() * 40)}M${r1(u)} ${r1(-60 + ((y + 60) * i) / n)}`; } return `${d}L${r1(x)} ${r1(y)}`; };
/** For each rule: how long it takes, what is seen, and how the pieces move ([which, frames, options]). x, y: where it happens.
    An easing belongs to a frame, not into the options: there it would also squeeze the offsets, and what flies in quickly would be gone before it was seen. */
const MOMENT = {
  lure: (pen, id) => [1200, pen.it('', 0, 500, 620, 1160, '-310 0 620 1160', `<defs>${fade(id, 0, 1160, [[0, '#fff3bf', 0.9], [0.6, '#ffe9a0', 0.45], [1, '#ffe9a0', 0]])}</defs>${P(`url(#${id})`, 'M-14 0H14L310 1160H-310Z')}`, 'transform-origin:50% 0;'),
    [['i', [{ transform: 'rotate(58deg)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.75 }, { transform: 'rotate(-58deg)', opacity: 0 }], { easing: 'ease-in-out' }]]],
  whirl: (pen) => [1100, [440, 900].map((y) => pen.it('is-flat', 0, y, 900, 900, '-125 -125 250 250', L('#ffffff', 7, arc(108, 0.2, 1.6) + arc(108, 2.3, 3.9) + arc(108, 4.4, 5.9) + arc(80, 0.9, 2.2) + arc(80, 3, 4.4) + arc(80, 5.1, 6.4) + arc(52, 0, 1.4) + arc(52, 2.1, 3.6) + arc(52, 4.2, 5.6), 'opacity=".8"'))).join(''),
    [['i', [{ transform: 'rotate(0) scale(1.2)', opacity: 0, easing: 'cubic-bezier(.4, 0, .7, 1)' }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.65 }, { transform: 'rotate(420deg) scale(.35)', opacity: 0 }], {}]]],
  shell: (pen) => [900, [250, 750].map((y) => pen.it('', 0, y, 640, 640, '-100 -100 200 200', P('#5fe3cd', plates(31), 'opacity=".2"') + L('#17736f', 3.4, plates(31), 'opacity=".5"') + L('#e6fffa', 1.7, plates(31)))).join(''),
    [['i', [{ transform: 'scale(.72)', opacity: 0, easing: 'cubic-bezier(.2, .9, .3, 1)' }, { transform: 'scale(1)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1, offset: 0.7 }, { transform: 'scale(1.06)', opacity: 0 }], {}]]],
  rebirth: (pen, id, x, y) => [1300, pen.it('is-a', x, y - 330, 230, 1000, '-115 -500 230 1000', `<defs>${fade(id, -500, 500, [[0, '#ffd66e', 0], [0.6, '#ffc25a', 0.75], [0.9, '#fff3c4', 0.95], [1, '#ffd66e', 0]])}</defs>${P(`url(#${id})`, 'M-60-500H60L105 470Q0 520-105 470Z')}`) + [[-70, 0.8, 0], [10, 1, 120], [74, 0.7, 240]].map(([dx, k]) => pen.it('is-b', x + dx, y - 60, 58 * k, 131 * k, '-23 -48 46 104', QUILL('#ee5238', '#ffa63f', '#fff0a0'))).join(''),
    [['.is-a', [{ transform: 'scaleX(.05)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.3 }, { transform: 'scaleX(.9)', opacity: 0.8, offset: 0.65 }, { transform: 'scaleX(.1)', opacity: 0 }], {}], ['.is-b', [{ transform: 'translateY(90%) rotate(-25deg)', opacity: 0 }, { transform: 'translateY(-30%) rotate(20deg)', opacity: 1, offset: 0.4 }, { transform: 'translateY(-170%) rotate(-15deg)', opacity: 0 }], { stagger: 110 }]]],
  eclipse: (pen) => [1500, veil('#140e22') + pen.it('is-a', 0, 250, 420, 420, '-100 -100 200 200', '<circle r="80" fill="#0e0918"/><circle r="82" fill="none" stroke="#ffd39a" stroke-width="7"/><circle r="93" fill="none" stroke="#ffb45e" stroke-width="3" opacity=".6"/><circle cx="58" cy="-58" r="9" fill="#fff8e6"/>'),
    [['.pm-land__veil', [{ opacity: 0 }, { opacity: 0.62, offset: 0.3 }, { opacity: 0.62, offset: 0.7 }, { opacity: 0 }], {}], ['.is-a', [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.7 }, { transform: 'scale(1.2)', opacity: 0 }], {}]]],
  quake: (pen) => [760, [[[-226, -330], 472, 50], [[4, 30], 936, 64], [[226, 336], 476, 44], [[-34, -560], 650, 56], [[128, 640], 654, 62], [[222, 770], 952, 78]].map(([x, y, w]) => pen.it('', x, y, w, w * 0.84, '-50 -46 100 84', P('#6d5a72', 'M-47 12L-38-22L-12-42L24-37L45-12L47 18L28 37H-32Z') + P('#a18da2', 'M-38-22L-12-42L24-37L6-20L-24-12Z') + P('#4b3a55', 'M24-37L45-12L47 18L28 37L14 8L6-20Z'))).join(''),
    [['i', [{ transform: 'translateY(60%) scale(.4)', opacity: 0, easing: 'cubic-bezier(.2, .7, .4, 1)' }, { transform: 'translateY(-190%) rotate(40deg)', opacity: 1, offset: 0.36, easing: 'cubic-bezier(.6, 0, .8, .4)' }, { transform: 'translateY(0) rotate(70deg)', opacity: 1, offset: 0.76 }, { transform: 'translateY(10%) rotate(74deg)', opacity: 0 }], { stagger: 35 }]]],
  rain: (pen) => [1000, veil('#2b3c66') + pen.sheet('is-drops', [-350, 1000], L('#eef5ff', 4, drops(56, 21, 90), 'opacity=".8"')),
    [['.pm-land__veil', [{ opacity: 0 }, { opacity: 0.35, offset: 0.25 }, { opacity: 0.3, offset: 0.7 }, { opacity: 0 }], {}], ['.is-drops', [{ transform: 'translate(0, 0)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { transform: 'translate(-6.3cqh, 35cqh)', opacity: 0 }], {}]]],
  lightning: (pen, id, x, y) => [620, veil('#fff6cf') + pen.sheet('is-a', [-60, 1000], bolt('#ffd83d', zigzag(x, y, rand(Math.round(x * 7 + y))), 2.4)),
    [['.pm-land__veil', [{ opacity: 0 }, { opacity: 0.5, offset: 0.08 }, { opacity: 0.08, offset: 0.25 }, { opacity: 0.32, offset: 0.36 }, { opacity: 0 }], {}], ['.is-a', [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 0.3, offset: 0.24 }, { opacity: 1, offset: 0.34 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], {}]]],
  hunt: (pen, id, x, y) => [1000, veil('#150f3a') + pen.it('is-a', x, y, 440, 440, '-100 -100 200 200', [-46, 0, 46].map((d) => P('#fff3cd', `M${d + 34}-84Q${d + 16} 0 ${d - 40} 84Q${d - 6} 6 ${d + 34}-84Z`)).join('')),
    [['.pm-land__veil', [{ opacity: 0 }, { opacity: 0.6, offset: 0.3 }, { opacity: 0.45, offset: 0.7 }, { opacity: 0 }], {}], ['.is-a', [{ transform: 'translate(28%, -36%) scale(.6)', opacity: 0 }, { transform: 'translate(28%, -36%) scale(.6)', opacity: 0, offset: 0.32, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: 'none', opacity: 1, offset: 0.48 }, { transform: 'none', opacity: 1, offset: 0.74 }, { transform: 'scale(1.04)', opacity: 0 }], {}]]],
};
const SHAKE = [0, -7, 6, -5, 4, -3, 2, 0].map((y, i) => ({ transform: `translate(${i % 7 ? (i % 2 ? 3 : -3) : 0}px, ${y}px)` }));

// ---------------------------------------------------------------- on screen

/**
 * The place behind both boards, for as long as the view lives. `node` goes first into the box that holds them, and fills it.
 * @param {object} o
 * @param {ReturnType<import('../pace.js').createPace>} o.pace
 * @param {string} o.id    a prefix of its own for every view on the page
 * @param {number} o.pad   so many pixels to spare on every side, for whoever shakes the box
 */
export function createLand({ pace, id = 'pm', pad = 0 }) {
  const node = el('div', { class: 'pm-land-box', 'aria-hidden': 'true', style: { '--pad': `${pad}px` } }), place = el('div', { class: 'pm-land-place' }), flash = el('div', { class: 'pm-land-place' });
  let key = '', n = 0, seen = false;
  node.append(place, flash);
  return {
    node,
    /** Nothing happens if it is there already. Another place or another day comes slowly out of the old one. */
    show({ region, boss = null, step = 1, use = 'camp', together = false, angry = false }) {
      const next = `${region}.${boss}.${step}.${together}`, was = seen;
      seen = node.getClientRects().length > 0;
      if (next !== key) {
        const old = [...place.children], fresh = el('div', { html: land({ region, boss, step, use, together, id: `${id}-land${++n}` }) }).firstElementChild;
        key = next;
        place.append(fresh);
        // nobody has seen the old one? Then there is no farewell
        const a = old.length && was && seen ? pace.run(fresh, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 }) : null, gone = () => old.forEach((x) => x.remove());
        if (a) a.finished.then(gone, gone); else gone();
      }
      for (const x of place.children) { x.classList.toggle('is-fight', use === 'fight'); x.classList.toggle('is-camp', use !== 'fight'); x.classList.toggle('is-angry', angry); }
    },
    /** The upper board gets this share of the height: the ground glides there. With 'between' this is where the numbers of the upper line end. */
    split(share = 0.5) { node.style.setProperty('--split', Math.min(0.6, Math.max(0.2, share))); },
    /**
     * A rule shows itself for a moment, in whatever land this is. Returns how long that takes, in ms: nobody has to wait for it.
     * @param {string} rule  lure, whirl, shell, rebirth, eclipse, quake, rain, lightning or hunt
     * @param {{ at?: Element }} [o]  where it happens, if it is about somebody
     */
    moment(rule, { at = null } = {}) {
      if (pace.calm || !MOMENT[rule]) return 0;
      const box = node.getBoundingClientRect(), a = at?.getBoundingClientRect(), u = (box.height - 2 * pad) / 1000 || 1;
      const [ms, html, moves] = MOMENT[rule](live('both'), `${id}-flash${++n}`, a ? (a.x + a.width / 2 - box.x - box.width / 2) / u : 180, a ? (a.y + a.height / 2 - box.y - pad) / u : 780);
      const layer = el('div', { class: 'pm-land is-both', html });
      flash.append(layer);
      let last = null;
      for (const [which, frames, { stagger = 0, ...how }] of moves) layer.querySelectorAll(which).forEach((x, i) => { last = pace.run(x, frames, { duration: ms - 200 * !!stagger, delay: i * stagger, fill: 'both', ...how }) ?? last; });
      const gone = () => layer.remove();
      if (last) Promise.all(layer.getAnimations({ subtree: true }).map((x) => x.finished)).then(gone, gone); else gone();
      if (rule === 'quake') pace.run(place, SHAKE, { duration: 620 });
      return ms;
    },
    stop() { node.remove(); },
  };
}
