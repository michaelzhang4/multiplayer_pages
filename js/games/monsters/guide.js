// The pages of "How to play", drawn with the game's own monsters, gems and signs. The numbers in them come from the rules.
import { arrow, frame, label, picture, pointer } from '../../core/guide-art.js';
import { ICE_SVG, SIGNS, TONES, gemSVG, gemSheet } from './art.js';
import { moveCard } from './about.js';
import { wordsFor } from './effects.js';
import { HEAD_START, RED_MOON, SWAPS } from './logic.js';
import { ROSTER } from './roster.js';
import beatkin from './art/beatkin.js';
import cinderpaw from './art/cinderpaw.js';
import inkpip from './art/inkpip.js';
import narlet from './art/narlet.js';
import nebkit from './art/nebkit.js';
import snaplet from './art/snaplet.js';
import voidling from './art/voidling.js';
import voltray from './art/voltray.js';

const ART = { beatkin, cinderpaw, inkpip, narlet, nebkit, snaplet, voidling, voltray };
const INK = '#1b1636', AMBER = '#ffc65c', SHEET = 'mmg';
const each = (list, fn) => list.map(fn).join('');

// ---------------------------------------------------------------- pieces

/** One of the game's own drawings, `s` wide, with its middle at x, y. */
const put = (svg, x, y, s, more = '') => svg.replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" ${more} `);
const gem = (g, x, y, s = 46, empty = false) => put(gemSVG(SHEET, g, empty), x, y, s);
const sign = (key, x, y, s, color = AMBER) => put(SIGNS[key], x, y, s, `color="${color}"`);

let drawn = 0;
/** A monster, `s` wide, standing at x, y. Theirs look to the left. */
function monster(id, form, x, y, s, theirs = false) {
  const svg = ART[id][form](`${SHEET}${++drawn}`).replace('<svg ', `<svg width="${s}" height="${s}" `);
  return `<g transform="translate(${x + (theirs ? s / 2 : -s / 2)} ${y - s * 0.93})${theirs ? ' scale(-1 1)' : ''}"><g class="mm-live">${svg}</g></g>`;
}
const rock = (x, y, w) => `<g transform="translate(${x} ${y})"><path d="M${-w / 2} 0C${-w * 0.42} ${w * 0.14} ${-w * 0.16} ${w * 0.17} 0 ${w * 0.17}C${w * 0.16} ${w * 0.17} ${w * 0.42} ${w * 0.14} ${w / 2} 0Z" fill="#2a2453" stroke="${INK}" stroke-width="3"/><ellipse rx="${w / 2}" ry="${w * 0.085}" fill="#7fa3bd" stroke="${INK}" stroke-width="3"/><ellipse rx="${w * 0.3}" ry="${w * 0.04}" fill="${INK}" opacity=".3"/></g>`;

/** The board, as rows of gems, its top left corner at x, y. */
function board(rows, x, y, c, over = () => '') {
  const w = rows[0].length, h = rows.length;
  return `<rect x="${x - 6}" y="${y - 6}" width="${w * c + 12}" height="${h * c + 12}" rx="15" fill="${INK}" stroke="#6f63b8" stroke-width="2"/>
    ${each([...rows.join('')], (g, i) => { const cx = x + (i % w) * c, cy = y + Math.floor(i / w) * c; return `<rect x="${cx}" y="${cy}" width="${c}" height="${c}" fill="${(i % w + Math.floor(i / w)) % 2 ? '#453d80' : '#3b346f'}"/>`; })}
    ${each([...rows.join('')], (g, i) => over(i, x + (i % w + 0.5) * c, y + (Math.floor(i / w) + 0.5) * c) || gem(g, x + (i % w + 0.5) * c, y + (Math.floor(i / w) + 0.5) * c, c * 0.84))}`;
}

/** A health bar. Theirs runs down to the right. */
function health(x, y, w, n, share, side) {
  const inner = Math.max(0, w - 8) * share, low = share < 0.25;
  return `<g><rect x="${x}" y="${y}" width="${w}" height="30" rx="15" fill="#3a2350" stroke="var(--${side})" stroke-width="3"/>${inner > 4 ? `<rect x="${side === 'mine' ? x + 4 : x + w - 4 - inner}" y="${y + 4}" width="${inner}" height="22" rx="11" fill="${low ? '#ff5b4a' : '#5fd873'}"/>` : ''}
    ${sign('heart', x + w / 2 - 20, y + 15.5, 19, '#ff8d9e')}${label(x + w / 2 + 12, y + 22.5, n, { size: 21, color: '#fff' })}</g>`;
}

/** Breaks a text into lines of at most `most` letters. */
const wrap = (text, most) => text.split(' ').reduce((all, word) => (all.length && all.at(-1).length + word.length < most ? [...all.slice(0, -1), `${all.at(-1)} ${word}`] : [...all, word]), []);

/** A move as it lies below its monster. `full`: how many of its marks are filled. It is as high as its text needs. */
function move(id, k, x, y, w, full, { twice = false, on = false, marks = 17 } = {}) {
  const { moves, gems } = ROSTER[id], words = wrap(wordsFor(moves[k].does.slice(0, 1), { twice }), (w - 22) / 9.4), h = 62 + words.length * 22, tone = TONES[gems[0]], list = Object.entries(moves[k].cost).flatMap(([g, n]) => Array(n).fill(g));
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="${on ? tone.dark : '#2b2558'}" stroke="${on ? AMBER : '#4d4489'}" stroke-width="${on ? 4 : 2.5}"/>${on ? `<rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" rx="10" fill="${tone.main}" opacity=".55"/>` : ''}
    ${label(x + 12, y + 25, moves[k].name, { size: 19, color: '#fff', anchor: 'start' })}${each(words, (line, i) => label(x + 12, y + 48 + i * 22, line, { size: 18, color: on ? '#fff' : '#c9c3ea', anchor: 'start' }))}
    ${each(list, (g, i) => gem(g, x + 12 + marks / 2 + i * (marks + 1.5), y + h - 17, marks, i >= full))}`;
}

const glow = (x, y, r, color, power = 0.55) => `<radialGradient id="${SHEET}-l${++drawn}"><stop offset="0" stop-color="${color}" stop-opacity="${power}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${SHEET}-l${drawn})"/>`;
const rays = (x, y, r, color) => `<path d="${each(Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6), (a) => `M${x} ${y}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}L${x + Math.cos(a + 0.24) * r} ${y + Math.sin(a + 0.24) * r}Z`)}" fill="${color}" opacity=".28"/>`;
const number = (x, y, text, color, size = 44) => label(x, y, text, { size, color });
/** Who it belongs to: a square is me and a circle my partner, as in the arena. */
const badge = (x, y, n, side) => `${side === 'mine' ? `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="9" fill="var(--mine)" stroke="${INK}" stroke-width="4"/>` : `<circle cx="${x}" cy="${y}" r="18" fill="var(--theirs)" stroke="${INK}" stroke-width="4"/>`}<text x="${x}" y="${y + 8}" text-anchor="middle" font-size="23" font-weight="800" fill="#14161c" style="font-family:var(--font-display, system-ui)">${n}</text>`;
/** A sign with a number and one dot for every turn, as beside a name. */
const running = (key, text, dots, x, y, color) => `<rect x="${x}" y="${y}" width="${62 + dots * 13 + (text ? 26 : 0)}" height="40" rx="20" fill="${INK}" stroke="${color}" stroke-width="3"/>${sign(key, x + 24, y + 20, 25, color)}${text ? label(x + 42, y + 27.5, text, { size: 21, color, anchor: 'start' }) : ''}${each(Array(dots).fill(0), (_, i) => `<circle cx="${x + (text ? 82 : 50) + i * 13}" cy="${y + 20}" r="4.500" fill="${color}"/>`)}`;

const NIGHT = `<defs><linearGradient id="${SHEET}-sky" x2="0" y2="1"><stop offset="0" stop-color="#0c0d2b"/><stop offset=".62" stop-color="#3a2f72"/><stop offset=".8" stop-color="#6d4684"/></linearGradient></defs><rect width="480" height="270" fill="url(#${SHEET}-sky)"/>
  <path d="M0 176L40 138L78 168L120 122L166 172L204 144L250 176L296 130L340 170L386 138L430 172L480 146V270H0Z" fill="#241d52"/><path d="M0 200Q240 226 480 200V270H0Z" fill="#26365a"/><ellipse cx="240" cy="244" rx="230" ry="32" fill="none" stroke="#a9c8ea" stroke-opacity=".3" stroke-width="3"/>
  <path d="${each([[30, 96], [96, 104], [180, 84], [232, 112], [262, 70], [318, 96], [396, 104], [452, 88], [208, 58], [150, 110]], ([x, y]) => `M${x} ${y}h0`)}" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7"/>`;
const page = (title, text, art) => ({ title, text, art: () => { drawn = 0; return picture(gemSheet(SHEET) + art(), '#1a163a'); } });

// ---------------------------------------------------------------- pages

export default [
  page('The goal', 'Your two monsters share one health bar, and so do your partner\'s. Whoever runs out of health first loses.', () => `${NIGHT}
    ${health(14, 20, 206, 64, 0.55, 'mine')}${health(260, 20, 206, 0, 0, 'theirs')}
    ${rock(92, 236, 132)}${rock(192, 206, 96)}${rock(412, 236, 124)}${rock(308, 206, 104)}
    ${monster('voltray', 'evolved', 194, 210, 124)}${monster('cinderpaw', 'evolved', 92, 242, 164)}
    <g opacity=".5" transform="rotate(9 308 200)">${monster('narlet', 'base', 308, 214, 112, true)}</g><g opacity=".5" transform="rotate(-9 412 236)">${monster('snaplet', 'evolved', 410, 246, 150, true)}</g>
    ${frame(255, 14, 216, 42, undefined, 21)}`),

  page('Pick two each', `One picks, the other takes two, the first takes one more. Whoever picked second starts, and the other gets ${HEAD_START} more health.`, () => {
    const order = { cinderpaw: [1, 'mine'], nebkit: [2, 'theirs'], voltray: [4, 'mine'], inkpip: [3, 'theirs'] };
    return each(['cinderpaw', 'nebkit', 'snaplet', 'beatkin', 'voltray', 'inkpip'], (id, i) => {
      const x = 9 + (i % 3) * 156, y = 9 + Math.floor(i / 3) * 129, tone = TONES[ROSTER[id].gems[0]], [n, side] = order[id] ?? [];
      return `<g${n ? '' : ' opacity=".45"'}><rect x="${x}" y="${y}" width="150" height="123" rx="15" fill="${tone.dark}" stroke="${n ? `var(--${side})` : INK}" stroke-width="5"/><circle cx="${x + 75}" cy="${y + 66}" r="52" fill="${tone.light}" opacity=".5"/><ellipse cx="${x + 75}" cy="${y + 110}" rx="48" ry="7" fill="${INK}" opacity=".45"/>${monster(id, 'base', x + 75, y + 115, 126)}</g>${n ? badge(x + 24, y + 24, n, side) : ''}`;
    }) + pointer(268, 214);
  }),

  page('Swap any neighbours', `You have ${SWAPS} swaps a turn, for any two neighbouring gems, whether they match or not. Three or more in a line count.`, () => {
    // Two swaps that match nothing and then four: the first only brings the gem into place.
    const c = 50, top = 42, step = (n, x, y) => `<circle cx="${x}" cy="${y}" r="15" fill="${AMBER}" stroke="${INK}" stroke-width="4"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="20" font-weight="800" fill="${INK}">${n}</text>`;
    return `${board(['WEFL', 'FLFF', 'CWEW'], 14, top, c)}${arrow(140, top + 10, 90, top + 8, { bend: -0.75 })}${step(1, 114, 19)}${arrow(74, top + 32, 74, top + 82, { bend: -0.5 })}${step(2, 44, top + 50)}
      ${arrow(225, top + 1.5 * c, 249, top + 1.5 * c)}${glow(364, top + 1.5 * c, 150, TONES.F.main, 0.5)}${board(['WLEL', 'FFFF', 'CWEW'], 264, top, c)}<rect x="260" y="${top + c - 4}" width="${4 * c + 8}" height="${c + 8}" rx="14" fill="none" stroke="#fff" stroke-width="4.500"/>
      <rect x="${240 - SWAPS * 26}" y="212" width="${SWAPS * 52}" height="46" rx="23" fill="#241f4b" stroke="#4d4489" stroke-width="2.500"/>${each(Array(SWAPS).fill(0), (_, i) => sign('swap', 240 - SWAPS * 26 + 28 + i * 48, 235, 33))}`;
  }),

  page('Charge and attack', 'Matched gems charge your monsters that use them. Click a full move to attack: it costs no swap and spends its gems.', () => `${NIGHT}
    ${each([0, 1, 2], (i) => gem('F', 28 + i * 43, 34, 42))}${arrow(142, 38, 170, 60, { bend: 0.2 })}
    ${rock(76, 240, 132)}${monster('cinderpaw', 'base', 78, 246, 176)}
    ${move('cinderpaw', 0, 164, 66, 168, 4, { on: true })}${move('cinderpaw', 1, 164, 164, 168, 4, { marks: 15 })}
    ${arrow(338, 96, 372, 116, { bend: 0.25 })}${rock(410, 236, 122)}${monster('narlet', 'base', 408, 242, 150, true)}${number(414, 84, `−${ROSTER.cinderpaw.moves[0].does[0].hit}`, '#ffe14d', 52)}${pointer(292, 112)}`),

  page('Evolve with berries', 'Four berries and one swap evolve a monster: click it. An evolved monster can eat four berries for 4 charge.', () => `
    ${rays(342, 136, 460, TONES.L.light)}${glow(342, 140, 150, TONES.L.light, 0.6)}
    ${rock(92, 184, 136)}${monster('snaplet', 'base', 92, 190, 150)}${pointer(116, 118)}
    <rect x="14" y="210" width="158" height="46" rx="23" fill="#b82f78" stroke="${AMBER}" stroke-width="3.500"/>${each([0, 1, 2, 3], (i) => gem('B', 36 + i * 25, 232, 24))}${sign('swap', 146, 233, 27)}
    ${arrow(176, 128, 226, 128)}${rock(344, 246, 216)}${monster('snaplet', 'evolved', 344, 254, 262)}`),

  page('Four or more', 'A match of four gives one more swap, once per turn. A match of five also heals 5, and six also deals 5 damage.', () => each([[4, 'W'], [5, 'L'], [6, 'E']], ([n, g], row) => {
    const y = 48 + row * 87, x = 286;
    return `<rect x="8" y="${y - 36}" width="464" height="74" rx="16" fill="#2b2558"/>${each(Array(n).fill(g), (_, i) => gem(g, 36 + i * 41, y, 40))}${arrow(x - 14, y, x + 18, y)}
      ${number(x + 42, y + 9, '+1', AMBER, 25)}${sign('swap', x + 69, y, 29)}${n > 4 ? number(x + 105, y + 9, '+5', '#a6f58b', 25) + sign('heart', x + 131, y + 1, 23, '#a6f58b') : ''}${n > 5 ? number(x + 165, y + 9, '−5', '#ffe14d', 25) : ''}`;
  })),

  page('What the signs say', 'A shield takes damage first, and a frozen gem cannot be swapped. Every dot is one more turn that something lasts.', () => {
    const box = (i) => [8 + (i % 2) * 236, 8 + Math.floor(i / 2) * 130], plate = (_, i) => `<rect x="${box(i)[0]}" y="${box(i)[1]}" width="228" height="124" rx="16" fill="#2b2558"/>`;
    const words = (i, text) => label(box(i)[0] + 114, box(i)[1] + 107, text, { size: 19 });
    return `${each([0, 1, 2, 3], plate)}
      ${sign('shield', 122, 52, 74, '#69aef8')}${label(122, 60, 12, { size: 27, color: '#fff' })}${words(0, '12 shield')}
      ${gem('C', 358, 50, 60)}${put(ICE_SVG, 358, 50, 78)}${words(1, 'Frozen gem')}
      ${running('flame', '−5', 3, 58, 164, '#ff8d6b')}${words(2, '5 a turn, 3 turns')}
      ${running('swap', '+1', 2, 300, 164, '#b8f29a')}${words(3, '+1 swap, 2 turns')}`;
  }),

  page('Read every detail', 'Rest on any move, monster or sign to read everything it does. On a phone, keep your finger on it.', () => {
    const { title, lines } = moveCard({ id: 'voidling' }, 1, null, { mine: true }), rows = lines.flatMap((line) => wrap(line, 36)), h = 46 + rows.length * 24, tone = TONES.C;
    return `${NIGHT}${rock(82, 238, 134)}${monster('voidling', 'base', 84, 244, 176)}
      ${move('voidling', 1, 176, 157, 238, 9, { on: true, marks: 18 })}
      <path d="M283 ${8 + h}L295 ${21 + h}L307 ${8 + h}Z" fill="${tone.main}" stroke="${tone.main}" stroke-width="5" stroke-linejoin="round"/><rect x="118" y="10" width="352" height="${h}" rx="15" fill="#1c1739" stroke="${tone.main}" stroke-width="4"/>
      ${label(134, 39, title, { size: 23, color: '#fff', anchor: 'start' })}${label(428, 39, ROSTER.voidling.moves[1].cost.C, { size: 22, color: '#fff' })}${gem('C', 448, 31, 24)}
      ${each(rows, (row, i) => label(134, 65 + i * 24, row, { size: 18, color: '#e6e1fb', anchor: 'start' }))}${pointer(386, 217)}`;
  }),

  page('The red moon', `On turn ${RED_MOON} the moon turns red. From then on every attack deals double damage.`, () => {
    const moon = (x, y, r, red) => `${red ? glow(x, y, r * 2.4, '#ff5a46', 0.75) : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="${red ? '#ff7a5e' : '#fbf3d3'}"/>${each([[-0.35, 0.25, 0.2], [0.32, -0.3, 0.26], [0.25, 0.5, 0.14]], ([a, b, c]) => `<circle cx="${x + a * r}" cy="${y + b * r}" r="${c * r}" fill="${red ? '#d9543f' : '#d8cfae'}"/>`)}`;
    return `${NIGHT}<path d="M34 128Q150 16 330 66" fill="none" stroke="#fbf3d3" stroke-opacity=".5" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 13"/>${moon(48, 116, 21)}${label(48, 164, 1)}${moon(178, 62, 25)}${label(178, 113, RED_MOON / 2)}${moon(372, 74, 50, true)}${label(372, 152, RED_MOON, { size: 24, color: '#ffb3a0' })}
      ${rock(92, 238, 124)}${monster('cinderpaw', 'base', 94, 244, 122)}${move('cinderpaw', 0, 172, 174, 176, 4, { twice: true, on: true })}${number(410, 236, '×2', '#ffe14d', 58)}`;
  }),
];
