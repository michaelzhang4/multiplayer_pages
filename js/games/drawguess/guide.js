// The pages of "How to play". Every picture is made of the pieces of the game; all twists draw the same cat, so that one
// look shows what each of them does to a drawing.
import { arrow, label, picture, pointer } from '../../core/guide-art.js';
import { BLINDFOLD, ICONS, KIND_ICONS, PAPER, PEN, TWIST_NAMES, VISITOR, lights, planks, twistSVG } from './art.js';
import { COLOURS, RAINBOW } from './ink.js';

const INK = '#26222e', ANA = 'var(--p0, #ff7a66)', BEN = 'var(--p1, #41cdbb)', AMBER = '#ffc65c';
const r1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- pieces of the screen

const bare = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');
/** One of the game's icons, `size` wide. Its own drawing is `box` wide. */
const icon = (svg, x, y, size, box, more = '') => `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1(size / box * 100) / 100})" ${more}>${bare(svg)}</g>`;
const text = (x, y, words, { size = 19, fill = INK, anchor = 'middle' } = {}) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="700" fill="${fill}" style="font-family:var(--font-display, system-ui)">${words}</text>`;
const room = (body, light = '') => picture(`${planks(480, 270, 60)}${light}${lights(480, -1, 6, 44)}${body}`, '#241f3a');
let glows = 0;
function glow(x, y, r, strength = 0.6) {
  const id = `dg-guide-${glows = (glows + 1) % 1000}`;
  return `<radialGradient id="${id}"><stop offset="0" stop-color="#ffb84d" stop-opacity="${strength}"/><stop offset=".6" stop-color="#ff9d3c" stop-opacity="${strength * 0.36}"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`;
}

/** A sheet of paper, `w` wide. What is on it is drawn on 120 x 90. */
const sheet = (x, y, w, art, { tapes = false, turn = 0 } = {}) => `<g transform="translate(${x} ${y}) scale(${r1(w / 120 * 1000) / 1000})">
  <rect y="2.500" width="120" height="90" rx="2" fill="#b9a885"/><rect width="120" height="90" rx="2" fill="${PAPER}"/><g ${turn ? `transform="rotate(${turn} 60 45)"` : ''}>${art}</g>
  ${tapes ? `<path d="M-6 9 9-6l5 5L-1 14z" fill="${ANA}"/><path d="M126 9 111-6l-5 5L121 14z" fill="${BEN}"/>` : ''}</g>`;

/** A frame on the wall with its picture light: on, off, or crooked and dark. Drawn on 120 x 90 as well. */
function framed(x, y, w, art, { lit = true, wood = 0, name = '' } = {}) {
  const [a, b] = [['#e0b765', '#a97b2f'], ['#94664a', '#5a3a2a'], ['#5b8a93', '#315059']][wood], k = r1(w / 120 * 1000) / 1000, tilt = !art ? 0 : lit ? [-1.5, 1.2, -1][wood] : 7;
  return `${art && lit ? glow(x + w / 2, y + w * 0.3, w * 0.95) : ''}<g transform="translate(${x} ${y}) scale(${k}) rotate(${tilt} 60 0)">
    <path d="M57-6h6V0h-6z" fill="${lit && art ? '#c9983f' : '#3f465e'}"/><rect x="32" y="-11" width="56" height="6" rx="3" fill="${lit && art ? '#ffe2a0' : '#59607a'}"/>
    <rect width="120" height="92" rx="2" fill="${b}"/><path d="M0 0h120L114 6H6V86L0 92z" fill="${a}"/><rect x="6" y="6" width="108" height="80" fill="${art ? PAPER : '#171b2c'}"/>
    ${art ? `<g transform="translate(6 5.500) scale(.9)">${art}</g>` : ''}${art && !lit ? '<path d="M0 0h120v92H0z" fill="#14182a" opacity=".55"/>' : ''}</g>${name ? label(x + w / 2, y + w * 0.77 + 25, name, { size: 19 }) : ''}`;
}

/** What somebody typed. `lit`: it was right. `hot`: the artist lit the flame. */
function bubble(x, y, w, words, { by = BEN, lit = false, hot = false } = {}) {
  const h = 38, shape = `M${x} ${y + h}V${y + 17}q0-17 17-17h${w - 34}q17 0 17 17v${h - 34}q0 17-17 17H${x + 5}q-5 0-5-5z`;
  return `${lit || hot ? `<path d="${shape}" fill="none" stroke="${hot ? '#ff8a3c' : AMBER}" stroke-width="16" stroke-linejoin="round" opacity=".34"/>` : ''}<path d="${shape}" fill="${lit ? AMBER : by}" ${hot ? 'stroke="#ff8a3c" stroke-width="5"' : ''}/>${text(x + w / 2, y + 26, words)}
    ${lit ? icon(ICONS.bulb, x - 15, y - 17, 32, 24, 'data-hit="1"') : hot ? icon(ICONS.flame, x - 15, y - 19, 32, 24) : ''}`;
}
/** The two round buttons beside a guess. */
const round = (x, y, art, { on = false, number = 0 } = {}) => `<circle cx="${x}" cy="${y}" r="19" fill="${on ? '#4a2b22' : '#262d44'}" stroke="${on ? '#ff8a3c' : '#55608a'}" stroke-width="2"/>${art}${number ? `<circle cx="${x + 15}" cy="${y - 14}" r="11" fill="#2c8a57"/>${text(x + 15, y - 8, number, { size: 18, fill: '#fff' })}` : ''}`;
const tickButton = (x, y, number) => round(x, y, icon(ICONS.tick, x - 13, y - 13, 26, 24, 'color="#7fe0a4"'), { number });
const flameButton = (x, y, on) => round(x, y, icon(ICONS.flame, x - 12, y - 13, 24, 24, on ? '' : 'opacity=".45"'), { on });
const button = (x, y, w, art, words, box = 28) => `<rect x="${x}" y="${y}" width="${w}" height="40" rx="11" fill="#2a3149" stroke="#55608a" stroke-width="2"/>${icon(art, x + 8, y + 6, 28, box, `color="${PAPER}"`)}${text(x + 42, y + 27, words, { anchor: 'start', fill: '#f5f0e6' })}`;
const tray = (x, y, w, h) => `<rect x="${x}" y="${y + 4}" width="${w}" height="${h}" rx="10" fill="#5f3a22"/><rect x="${x}" y="${y}" width="${w}" height="${h - 3}" rx="10" fill="#95603d"/><path d="M${x + 8} ${y + 2}h${w - 16}" stroke="#d3a074" stroke-width="3" stroke-linecap="round"/>`;
function card(x, y, w, h, kind, lines, up = false) {
  const top = y + (up ? -12 : 0), first = top + h / 2 + 6.500 - (lines.length - 1) * 10;
  return `<g ${up ? `transform="rotate(-1.500 ${x + w / 2} ${top + h / 2})"` : ''}>${up ? `<rect x="${x - 5}" y="${top - 5}" width="${w + 10}" height="${h + 13}" rx="13" fill="${AMBER}" opacity=".5"/>` : ''}<rect x="${x}" y="${top + 3}" width="${w}" height="${h}" rx="8" fill="#cdbd9a"/><rect x="${x}" y="${top}" width="${w}" height="${h}" rx="8" fill="${PAPER}"/>
    ${icon(KIND_ICONS[kind], x + 7, top + h / 2 - 17, 34, 32)}${lines.map((t, i) => text(x + 47, first + i * 20, t, { size: 18, anchor: 'start' })).join('')}</g>`;
}
/** Whose paper it is: the artist's has a pen on it, the guesser's a question. */
const asking = (x, y) => `<path d="M${x} ${y + 30}V${y + 13}q0-13 13-13h12q13 0 13 13v4q0 13-13 13z" fill="${BEN}" stroke="#12141f" stroke-width="2.500"/>${text(x + 19, y + 22, '?', { size: 20 })}`;
/** The artist's word. `parts`: [word, found] */
function ticket(x, y, parts) {
  let out = '', at = x;
  parts.forEach(([word, width, found], i) => {
    const left = i ? 0 : 7, right = i < parts.length - 1 ? 0 : 7, number = parts.length > 1 && !found;
    out += `<path d="M${at + left} ${y}h${width - left - right}q${right} 0 ${right} ${right}v${40 - 2 * right}q0 ${right} ${-right} ${right}h${left + right - width}q${-left} 0 ${-left} ${-left}v${2 * left - 40}q0 ${-left} ${left} ${-left}z" fill="${found ? AMBER : PAPER}"/>${i ? `<path d="M${at} ${y + 3}v34" stroke="#cdbd9a" stroke-width="2.500" stroke-dasharray="5 4"/>` : ''}
      ${number ? `<circle cx="${at + 19}" cy="${y + 20}" r="11" fill="#2c8a57"/>${text(at + 19, y + 26, i + 1, { size: 18, fill: '#fff' })}` : ''}${text(at + width / 2 + (number ? 13 : 0), y + 27, word, { size: 20 })}`;
    at += width;
  });
  return `<g transform="rotate(-1 ${(x + at) / 2} ${y + 20})"><rect x="${x}" y="${y + 4}" width="${at - x}" height="40" rx="7" fill="#b9a885"/>${out}</g>`;
}
const pen = (x, y, by, size = 44) => icon(PEN, x, y, size, 40, `style="--by:${by}"`);

// ---------------------------------------------------------------- drawings, on 120 x 90

const PENGUIN = `<path d="M39 44c-7 8-9 15-8 24M81 44c7 8 9 15 8 24" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="m50 78-9 4M70 78l9 4" stroke="#f5872a" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="60" cy="47" rx="23" ry="32" fill="${INK}"/><ellipse cx="60" cy="56" rx="14.500" ry="20" fill="#fff"/><circle cx="52.500" cy="31" r="5" fill="#fff"/><circle cx="67.500" cy="31" r="5" fill="#fff"/><circle cx="53.500" cy="31.500" r="2.200" fill="${INK}"/><circle cx="66.500" cy="31.500" r="2.200" fill="${INK}"/><path d="M54 38.500h12l-6 6.500z" fill="#f5872a" stroke="#f5872a" stroke-width="2.500" stroke-linejoin="round"/>`;
/** The same penguin while it is being drawn. */
const HALF = `<path d="M37 47a23 32 0 1 1 46 0a23 32 0 1 1-46 0z" fill="none" stroke="${INK}" stroke-width="4.500"/><path d="M39 44c-7 8-9 15-8 24" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M53 36h13l-6.500 7z" fill="#f5872a" stroke="#f5872a" stroke-width="2.500" stroke-linejoin="round"/><circle cx="52.500" cy="29" r="3" fill="${INK}"/><circle cx="67.500" cy="29" r="3" fill="${INK}"/><path d="M81 44c7 8 9 15 8 24" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
const TRAMPOLINE = `<g transform="translate(18 -2) scale(.7)">${PENGUIN}</g><path d="M22 66h76" stroke="#2f62cf" stroke-width="6" stroke-linecap="round"/><path d="M28 68 22 85M60 69v16M92 68l6 17" stroke="#8b8d9c" stroke-width="4.500" stroke-linecap="round"/><path d="M24 52c-3-4-3-8 0-12M97 52c3-4 3-8 0-12M14 54c-4-7-4-11 0-17M107 54c4-7 4-11 0-17" fill="none" stroke="#8b8d9c" stroke-width="3" stroke-linecap="round"/>`;
const SUN = `<circle cx="60" cy="45" r="19" fill="#ffcf33" stroke="#f5872a" stroke-width="4.500"/><path d="M60 16V7M60 83v-9M31 45h-9M98 45h-9M39.500 24.500 33 18M80.500 65.500 87 72M80.500 24.500 87 18M39.500 65.500 33 72" stroke="#f5872a" stroke-width="5" stroke-linecap="round"/><path d="M53 49c4 5 10 5 14 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="53" cy="41" r="2.400" fill="${INK}"/><circle cx="67" cy="41" r="2.400" fill="${INK}"/>`;
const HOUSE = `<path d="M32 44h56v36H32z" fill="#f7cfae" stroke="${INK}" stroke-width="4.500" stroke-linejoin="round"/><path d="M23 46 60 14l37 32z" fill="#e0392f" stroke="#e0392f" stroke-width="5" stroke-linejoin="round"/><path d="M52 80V60h15v20" fill="#2f62cf" stroke="${INK}" stroke-width="3.500"/>`;
const FISH = `<path d="M84 45c-10-19-43-22-60 0 17 22 50 19 60 0z" fill="#74c4f2" stroke="#2f62cf" stroke-width="4.500"/><path d="M84 45l19-14-3 14 3 14z" fill="#74c4f2" stroke="#2f62cf" stroke-width="4.500" stroke-linejoin="round"/><circle cx="40" cy="40" r="3" fill="${INK}"/><path d="M57 34c4 7 4 15 0 22" fill="none" stroke="#2f62cf" stroke-width="4" stroke-linecap="round"/>`;

// ---------------------------------------------------------------- one cat, and what the twists make of it

const oval = (x, y, rx, ry, a = 0, b = 6.29, n = 30) => Array.from({ length: n + 1 }, (_, i) => [x + rx * Math.cos(a + (b - a) * i / n), y + ry * Math.sin(a + (b - a) * i / n)]);
const CAT = [
  oval(60, 52, 28, 24), [[36, 40], [36, 13], [53, 28]], [[67, 28], [84, 13], [84, 40]],
  oval(60, 59, 6, 5, 0.3, 2.84, 8), [[26, 53], [12, 49]], [[27, 59], [13, 62]], [[94, 53], [108, 49]], [[93, 59], [107, 62]],
];
const EYES = [oval(49, 47, 1.2, 2.2, 0, 6.29, 8), oval(71, 47, 1.2, 2.2, 0, 6.29, 8)];
const d = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');
const strokes = (lines, { width = 4.5, colour = INK, more = '' } = {}) => `<path d="${lines.map(d).join('')}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
/** Points at equal steps along a line. */
function steps(points, step) {
  const out = [points[0]];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1], far = Math.hypot(points[i][0] - x, points[i][1] - y);
    const [dx, dy] = [(points[i][0] - x) / (far || 1), (points[i][1] - y) / (far || 1)];
    while (far >= left) { x += dx * left; y += dy * left; far -= left; left = step; out.push([x, y, dx, dy]); }
    left -= far;
  }
  return out;
}
const wobbly = (points) => steps(points, 1.5).map(([x, y, dx = 0, dy = 0], i) => [x - dy * 2.1 * Math.sin(i * 0.85), y + dx * 2.1 * Math.sin(i * 0.85)]);
const colourful = (lines) => { let k = 0; return lines.map((l) => { const p = steps(l, 1.5); let out = ''; for (let i = 0; i < p.length - 1; i += 9, k++) out += strokes([p.slice(i, i + 10)], { colour: COLOURS[RAINBOW[k % RAINBOW.length]] }); return out || strokes([l], { colour: COLOURS[RAINBOW[k++ % RAINBOW.length]] }); }).join(''); };
const flat = ([x, y]) => [120 - x, y];

const TWISTED = {
  none: strokes([...CAT, ...EYES]),
  line: `<path d="M7 77C19 79 29 72 33 59 34 47 36 33 36 14L53 28C58 26.500 62 26.500 67 28L84 14C84 31 86 43 87 52 86 66 74 76 60 76 46 76 34 68 33 55 33 46 38 41 45 40.500 53 40 55 50 48 50.500 41 51 42 41 48.500 42 54 43 49 54 52 60 55 67 65 67 68 60 71 54 66 43 71.500 42 78 41 79 51 72 50.500 65 50 67 40 75 40.500 88 42 92 60 112 57" fill="none" stroke="${INK}" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="76" r="5" fill="#2c8a57"/>`,
  straight: strokes([[[36, 13], [32, 58], [48, 76], [72, 76], [88, 58], [84, 13], [67, 29], [53, 29], [36, 13]], [[45, 46], [53, 46]], [[67, 46], [75, 46]], [[60, 57], [54, 64]], [[60, 57], [66, 64]], [[24, 54], [11, 49]], [[24, 60], [12, 64]], [[96, 54], [109, 49]], [[96, 60], [108, 64]]]),
  big: strokes([oval(60, 54, 25, 20), [[38, 38], [38, 19]], [[82, 38], [82, 19]]], { width: 15, colour: '#f5872a' }) + strokes([[[51, 51], [51, 51.1]], [[69, 51], [69, 51.1]]], { width: 13 }),
  ink: strokes([oval(60, 52, 28, 24, -1.3, 2.4, 20), CAT[2], EYES[1]]),
  dots: strokes([oval(60, 52, 28, 24, 0.3, 6.28 + 0.3, 17).slice(1), [[36, 31], [35.500, 21.500], [36, 12], [43, 18.500], [50, 25]], [[84, 31], [84.500, 21.500], [84, 12], [77, 18.500], [70, 25]], [[53, 60.500], [60, 64], [67, 60.500]], [[49, 47]], [[71, 47]], [[22, 53], [12, 51]], [[23, 61], [13, 64]], [[98, 53], [108, 51]], [[97, 61], [107, 64]]].flatMap((l) => l.map(([x, y]) => [[x, y], [x, y + 0.1]])), { width: 5.6 }),
  blind: strokes([oval(62, 50, 28, 22, 0.5, 6.4), [[28, 32], [34, 8], [49, 17]], [[84, 40], [99, 21], [103, 48]], oval(74, 60, 6, 5, 0.3, 2.84, 8), oval(50, 60, 1.2, 2.2, 0, 6.29, 8), oval(86, 57, 1.2, 2.2, 0, 6.29, 8), [[40, 66], [25, 60]], [[36, 74], [21, 76]], [[101, 66], [114, 62]]]),
  wobble: strokes([...CAT.map(wobbly), ...EYES]),
  rainbow: colourful(CAT) + strokes(EYES),
};
const LEFT = [oval(60, 52, 28, 24, 1.571, 4.712, 16), CAT[1], [[60, 64], [54, 60]], CAT[4], CAT[5], EYES[0]];
TWISTED.mirror = `<path d="M60 4v82" stroke="#a8977a" stroke-width="2.500" stroke-dasharray="5 5"/>${strokes(LEFT.map((l) => l.map(flat)), { colour: '#8b8d9c' })}${strokes(LEFT)}`;

const cell = (x, y, w, id, more = '') => `${sheet(x, y, w, TWISTED[id])}${more}${label(x + w / 2, y + w * 0.75 + 22, TWIST_NAMES[id] ?? 'No twist', { size: 19, color: id === 'none' ? '#a9aec0' : undefined })}`;

// ---------------------------------------------------------------- the pages

export default [
  {
    title: 'Fill the wall',
    text: 'Take turns: one draws, everybody else guesses. Every drawing goes up on the wall, and finding the word switches on its lamp.',
    art: () => room(`
      <path d="M58 170 40 274M178 170l18 104" stroke="#8a5a3a" stroke-width="13"/>${sheet(20, 40, 196, HALF, { tapes: true })}${pen(166, 150, ANA)}
      ${framed(268, 44, 90, SUN, { wood: 1 })}${framed(376, 44, 90, HOUSE, { wood: 2 })}${framed(268, 156, 90, PENGUIN)}${framed(376, 156, 90, '')}
      ${bubble(86, 212, 112, 'penguin', { lit: true })}${arrow(214, 236, 266, 212, { bend: -0.25 })}`, glow(118, 112, 190, 0.45)),
  },
  {
    title: 'Pick a card',
    text: 'The artist clicks one of three cards: easy, harder or silly. New cards deals three others at any time.',
    art: () => room(`${sheet(50, -66, 244, '')}${button(314, 50, 152, ICONS.cards, 'New cards')}
      ${tray(8, 136, 464, 122)}${card(20, 150, 114, 90, 'easy', ['cloud'])}${card(146, 150, 134, 90, 'hard', ['moon', 'landing'])}${card(292, 150, 168, 90, 'silly', ['a penguin', 'on a', 'trampoline'], true)}${pointer(447, 211)}`, glow(172, 60, 190, 0.45)),
  },
  {
    title: 'Type your guesses',
    text: 'Type what you see and press Enter. Small typos and other names for it count, and Give up shows the word once everybody guessing wants it.',
    art: () => room(`${sheet(16, 32, 206, PENGUIN)}${button(330, 218, 132, ICONS.giveup, 'Give up')}
      <rect x="12" y="208" width="232" height="46" rx="23" fill="${PAPER}" stroke="${BEN}" stroke-width="4"/>${text(34, 238, 'pengiun', { anchor: 'start', size: 20 })}<path d="M118 219v24" stroke="${INK}" stroke-width="2.500"/><circle cx="221" cy="231" r="17" fill="${BEN}"/>${icon(ICONS.send, 210, 220, 22, 24, `color="${INK}"`)}
      ${bubble(276, 36, 100, 'a duck?')}${bubble(276, 86, 116, 'my uncle')}${bubble(286, 140, 118, 'pengiun', { lit: true })}${arrow(256, 224, 330, 192, { bend: 0.3 })}`, glow(118, 110, 180, 0.45)),
  },
  {
    title: 'Tick and flame',
    text: 'The artist can accept a guess with the tick. The flame makes a good one glow for everybody.',
    art: () => room(`${ticket(186, 28, [['penguin', 108, false]])}
      ${bubble(20, 104, 124, 'snow bird')}${tickButton(170, 123)}${flameButton(217, 123)}${arrow(252, 123, 304, 123)}${bubble(334, 104, 124, 'snow bird', { lit: true })}${pointer(173, 130)}
      ${bubble(20, 196, 124, 'my uncle')}${tickButton(170, 215)}${flameButton(217, 215, true)}${arrow(252, 215, 304, 215)}${bubble(334, 196, 124, 'my uncle', { hot: true })}${pointer(220, 222)}`, glow(240, 60, 150, 0.4)),
  },
  {
    title: 'Silly cards',
    text: 'A silly card has two parts, and each lights up when it is found. The number on a tick says which part.',
    art: () => room(`${sheet(16, 76, 238, TRAMPOLINE)}${ticket(12, 24, [['penguin', 104, true], ['trampoline', 150, false]])}
      ${bubble(296, 78, 112, 'penguin', { lit: true })}${bubble(272, 164, 138, 'bouncy bed')}${tickButton(436, 183, 2)}${pointer(439, 190)}`, glow(136, 150, 200, 0.45)),
  },
  {
    title: 'Twists',
    text: 'Some drawings come with a twist that changes the pen. Its name stays above the paper.',
    art: () => room(`${cell(22, 18, 124, 'none')}${cell(178, 18, 124, 'line', pen(293, 75, ANA, 34))}${cell(334, 18, 124, 'straight')}
      ${cell(22, 144, 124, 'big')}${cell(178, 144, 124, 'ink', icon(twistSVG('ink'), 268, 194, 44, 48, 'style="--level:.1"'))}${cell(334, 144, 124, 'dots')}`),
  },
  {
    title: 'More twists',
    text: 'Blindfold: the artist sees nothing until the end. Upside down: only those who guess see it that way.',
    art: () => {
      const cover = `<svg x="0" y="0" width="120" height="90" viewBox="0 0 400 300" style="width:120px;height:90px">${bare(BLINDFOLD)}</svg>`;
      const pair = (x, a, b, turn, name) => `${sheet(x, 20, 100, a)}${sheet(x + 116, 20, 100, b, { turn })}${pen(x + 66, 68, ANA, 34)}${asking(x + 188, 72)}${arrow(x + 93, 57, x + 124, 57)}${label(x + 108, 118, name, { size: 19 })}`;
      return room(`${pair(12, cover, TWISTED.blind, 0, TWIST_NAMES.blind)}${pair(252, TWISTED.none, TWISTED.none, 180, TWIST_NAMES.flip)}
        ${cell(26, 144, 120, 'mirror')}${cell(180, 144, 120, 'wobble')}${cell(334, 144, 120, 'rainbow')}`);
    },
  },
  {
    title: 'The exhibition',
    text: 'After the last drawing the whole wall opens. Click a picture to watch it being drawn again, or Save all of them as one image.',
    art: () => room(`${framed(24, 52, 126, PENGUIN, { name: 'penguin' })}${framed(180, 52, 126, FISH, { lit: false, wood: 1, name: 'shark' })}${framed(334, 52, 126, HOUSE, { wood: 2, name: 'house' })}
      <g fill="#120e20">${[[52, 'bun', 0.46], [112, 'cap', 0.5], [418, 'beret', 0.46]].map(([x, who, k]) => `<g transform="translate(${x} 272) scale(${k})">${VISITOR[who]}</g>`).join('')}</g>${pointer(98, 104)}${button(188, 216, 104, ICONS.save, 'Save', 24)}`),
  },
];
