// "How to play" for Minesweeper. Every board in the pictures is a real position: its numbers are counted from its mines.
import { flagSVG } from '../../core/flags.js';
import { arrow, cross, label, picture, pointer, tick } from '../../core/guide-art.js';
import { CURSORS, ICONS } from '../../core/overlay/art.js';
import { strokePath } from '../../core/overlay/ink.js';
import { GHOST_SVG, HEART_SVG, MINE_SVG, TAP_SVG } from './art.js';
import { neighbours } from './logic.js';

// The two players of the pictures.
const COLOR = ['#ff7a66', '#41cdbb'];
const FLAG = [flagSVG('pennant', COLOR[0]), flagSVG('swallowtail', COLOR[1])];

// ---------------------------------------------------------------- the pieces

/** One of the game's drawings, `w` wide with its centre at x, y. */
function put(svg, x, y, w, color = COLOR[0]) {
  const [, side, inside] = svg.match(/viewBox="0 0 (\d+) \1"[^>]*>([^]*)<\/svg>/), k = w / side;
  return `<g transform="translate(${n(x - w / 2)} ${n(y - w / 2)}) scale(${Math.round(k * 1000) / 1000})" style="color:${color};--c:${color}">${inside}</g>`;
}

const n = (v) => Math.round(v * 100) / 100;
function tile(x, y, w, h, r) {
  const a = (dx, dy) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx * r)} ${n(dy * r)}`, across = n(w - 2 * r), down = n(h - 2 * r);
  return `M${n(x + r)} ${n(y)}h${across}${a(1, 1)}v${down}${a(-1, 1)}h${-across}${a(-1, -1)}v${-down}${a(1, -1)}z`;
}
const fill = (d, color) => `<path d="${d}" style="fill:${color}"/>`;

const shade = (alt) => `var(--tile${alt ? '-alt' : ''})`;
/** Covered tiles: the lip below, the light above, and the top. */
const cover = (list, size, alt) => [[0, 0, `color-mix(in srgb, ${shade(alt)}, #080a12 34%)`], [0, .07, `color-mix(in srgb, ${shade(alt)}, #fff 17%)`], [.045, .07, shade(alt)]]
  .map(([top, bottom, color]) => fill(list.map(([x, y]) => tile(x, y + top * size, size - 2, size * (1 - top - bottom) - 2, size * .2)).join(''), color)).join('');

/**
 * A board from rows of characters: `.` covered, `o` open, `*` a covered mine, `x` a mine you can see,
 * `a` `b` a mine flagged by player 1 or 2, `A` `B` a mine that player 1 or 2 hit. With `from`, the tile somebody clicked, the
 * open tiles lie covered at first and open from there, again and again. Without motion they are simply open.
 */
function board(rows, left, top, size, from) {
  const w = rows[0].length, h = rows.length, cells = rows.join(''), near = neighbours(w, h);
  const covered = [[], []], open = ['', ''], later = [[], []];
  let on = '';
  [...cells].forEach((c, i) => {
    const x = left + (i % w) * size + 1, y = top + Math.floor(i / w) * size + 1, s = size - 2, alt = (i % w + Math.floor(i / w)) % 2;
    const cx = x + s / 2, cy = y + s / 2, seat = 'aA'.includes(c) ? 0 : 1;
    if (c === 'o') {
      open[alt] += tile(x, y, s, s, 3);
      if (from !== undefined && i !== from) later[alt].push([x, y]);
      const mines = near[i].filter((j) => !'.o'.includes(cells[j])).length;
      if (mines) on += `<g class="ms-cell" data-n="${mines}"><text x="${n(cx)}" y="${n(cy + size * .215)}" text-anchor="middle" font-size="${n(size * .6)}" font-weight="750" fill="currentColor" style="font-family:var(--font-display)">${mines}</text></g>`;
    } else if ('ABx'.includes(c)) {
      on += fill(tile(x, y, s, s, 3), c === 'x' ? '#2b303f' : '#e2473a') + (c === 'x' ? '' : `<path d="${tile(x + 1.5, y + 1.5, s - 3, s - 3, 3)}" fill="none" stroke="${COLOR[seat]}" stroke-width="3"/>`)
        + put(MINE_SVG, cx, cy, size * .76, c === 'x' ? '#cfd5e6' : '#1b0d0c');
    } else {
      covered[alt].push([x, y]);
      if ('ab'.includes(c)) on += put(FLAG[seat], cx, cy, size * .76);
    }
  });
  return `<path d="${tile(left - 6, top - 6, w * size + 12, h * size + 12, 6)}" style="fill:var(--rim);stroke:var(--line)"/>`
    + open.map((d, alt) => fill(d, `var(--well${alt ? '-alt' : ''})`)).join('')
    + covered.map((list, alt) => cover(list, size, alt)).join('') + on
    + (from === undefined ? '' : `<g class="ms-guide-cover">${later.map((list, alt) => cover(list, size, alt)).join('')}</g>`);
}

/** A line somebody drew on the board, through these points. `dot` is one more touch of the pen. */
const ink = (points, seat, dot) => `<path class="ms-guide-line" d="${strokePath(points, 7)}${dot ? strokePath(dot, 7) : ''}" fill="${COLOR[seat]}" stroke="rgb(12 14 20 / .82)" stroke-width="2.600" stroke-linejoin="round" paint-order="stroke"/>`;

/** The partner's pointer, as you see it on your screen. */
const partner = (x, y) => `${put(CURSORS.arrow, x + 13, y + 14, 34, COLOR[1])}<rect x="${x + 22}" y="${y + 24}" width="82" height="28" rx="10" fill="${COLOR[1]}" stroke="#12141c" stroke-width="2"/><text x="${x + 63}" y="${y + 44}" text-anchor="middle" font-size="18" font-weight="650" fill="#12141c" style="font-family:var(--font-body)">Partner</text>`;

/** A mouse with its right button lit, and a phone with a finger on it. Both 44 wide, x, y is the centre. */
const mouse = (x, y) => `<g transform="translate(${x} ${y})" fill="none" stroke="#f4ead6" stroke-width="4" stroke-linejoin="round"><path d="M0-34A22 22 0 0 1 22-12V-6H0Z" fill="#ffc65c" stroke="none"/><rect x="-22" y="-34" width="44" height="68" rx="22"/><path d="M-22-6H22M0-34V-6"/></g>`;
const phone = (x, y) => `<g transform="translate(${x} ${y})" fill="none" stroke="#f4ead6" stroke-width="4"><rect x="-22" y="-38" width="44" height="76" rx="9"/><path d="M-6 29H6" stroke-linecap="round"/><circle r="6.500" cy="-6" fill="#ffc65c" stroke="none"/><circle r="13" cy="-6" stroke="#ffc65c" stroke-width="3"/></g>`;

const STYLE = `<style>.ms-guide-cover { opacity: 0; }
@media (prefers-reduced-motion: no-preference) { .ms-guide-cover { animation: ms-guide-open 5s infinite; } .ms-guide-ghost { animation: ms-guide-float 3s ease-in-out infinite alternate; }
  .ms-guide-line { animation: ms-guide-line 6s infinite; } .ms-guide-line + .ms-guide-line { animation-name: ms-guide-line-2; } }
@keyframes ms-guide-open { 0%, 26% { opacity: 1; } 33%, 95% { opacity: 0; } to { opacity: 1; } }
@keyframes ms-guide-float { from { transform: translateY(5px); } to { transform: translateY(-5px); } }
@keyframes ms-guide-line { 0%, 8% { opacity: 0; } 14%, 92% { opacity: 1; } to { opacity: 0; } }
@keyframes ms-guide-line-2 { 0%, 24% { opacity: 0; } 30%, 92% { opacity: 1; } to { opacity: 0; } }</style>`;
const scene = (body) => picture(STYLE + body, '#12151d');

// ---------------------------------------------------------------- the pages

const PLAY = ['..ooob..', '.aoooo..', '..oooo*.', '..aooo.*'];

/** A ring drawn by hand around x, y. */
const loop = (x, y, r) => Array.from({ length: 27 }, (_, i) => { const a = -1.9 + i * .262, wide = r * (1 + .05 * Math.sin(i * .9) + i * .003); return [x + Math.cos(a) * wide, y + Math.sin(a) * wide * .94]; }).flat();

export default [
  {
    title: 'One board, two players',
    text: 'You both play on the same board at the same time, without turns. You win together when every tile without a mine is open.',
    art: () => scene(board(PLAY, 40, 35, 50) + pointer(70, 168) + partner(352, 96)),
  },
  {
    title: 'A safe first click',
    text: 'Click or tap any tile to start. The mines are laid after that, so the first tile always opens a safe area.',
    art: () => scene(board(['.....', '.....', '.....', '.....', '.....'], 20, 42, 37) + pointer(116, 138) + arrow(220, 135, 256, 135)
      + board(['..*..', '.ooo.', '.ooo*', '*ooo.', '...*.'], 275, 42, 37, 12)),
  },
  {
    title: 'Numbers count mines',
    text: 'A number tells you how many mines touch that tile, corners included. An empty tile touches none, so its neighbours open by themselves.',
    art: () => scene(board(['..x', '.o.', '...'], 21, 69, 44) + board(['...', 'xo.', '..x'], 174, 69, 44) + board(['x..', '.ox', 'x..'], 327, 69, 44)),
  },
  {
    title: 'Flag the mines',
    text: 'Right-click a tile, or hold it on a phone. A flagged tile cannot be opened, and each of you has your own flag.',
    art: () => scene(mouse(66, 72) + board(['.'], 130, 24, 96) + pointer(184, 78) + arrow(250, 72, 306, 72) + board(['a'], 332, 24, 96)
      + phone(66, 198) + board(['.'], 130, 150, 96) + put(TAP_SVG, 178, 198, 62, '#ffc65c') + arrow(250, 198, 306, 198) + board(['b'], 332, 150, 96)),
  },
  {
    title: 'Open around a number',
    text: 'Click a number that has all its flags to open the tiles around it. Both players\' flags count, and a wrong one can cost your life.',
    art: () => scene(board(['a..', '.ob', '...'], 24, 43, 61) + pointer(128, 147) + arrow(220, 135, 256, 135) + board(['aoo', 'oob', 'ooo'], 273, 43, 61, 4)),
  },
  {
    title: 'One life each',
    text: 'Hit a mine and you become a ghost: you can no longer open or flag. You still watch, point and draw while your partner plays on.',
    art: () => scene(board(['...', '.A.', '...'], 24, 51, 56) + arrow(206, 135, 246, 135)
      + `<g class="ms-guide-ghost">${put(GHOST_SVG, 312, 118, 122)}</g>` + label(312, 218, 'You', { color: COLOR[0], size: 22 })
      + put(HEART_SVG, 420, 124, 72, COLOR[1]) + label(420, 218, 'Partner', { color: COLOR[1], size: 22 })),
  },
  {
    title: 'Draw on the board',
    text: 'Press D or Draw, then drag. Your partner sees every line, and it fades after a few seconds unless you pin it.',
    art: () => scene(board(PLAY.slice(0, 3), 40, 20, 50) + ink(loop(365, 96, 32), 0) + ink([402, 84, 405, 74, 415, 69, 426, 75, 426, 87, 416, 95, 415, 105], 0, [415, 117]) + put(CURSORS.pen, 388, 50, 38)
      + '<rect x="172" y="200" width="136" height="50" rx="12" fill="#ffc65c"/>' + `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="--mpo-me:currentColor">${put(ICONS.pen, 198, 225, 28, '#231800')}</g>`
      + '<text x="241" y="232" text-anchor="middle" font-size="21" font-weight="600" fill="#231800" style="font-family:var(--font-body)">Draw</text><rect x="272" y="211" width="26" height="28" rx="5" fill="none" stroke="#231800" stroke-width="1.500"/><text x="285" y="231.500" text-anchor="middle" font-size="18" font-weight="600" fill="#231800" style="font-family:var(--font-mono)">D</text>'),
  },
  {
    title: 'Win or lose together',
    text: 'You win when every safe tile is open, even if only one of you is left. You lose when both of you have hit a mine.',
    art: () => scene('<path d="M240 22V248" stroke="#fff" opacity=".1" stroke-width="2"/>'
      + board(['oooo', 'aooo', 'ooob', 'oooo'], 44, 22, 38) + put(HEART_SVG, 62, 224, 42) + tick(120, 224, 1.3) + put(GHOST_SVG, 178, 224, 44, COLOR[1])
      + board(['..o.', '.Ao.', '.o.B', '....'], 284, 22, 38) + put(GHOST_SVG, 302, 224, 44) + cross(360, 224, 1.3) + put(GHOST_SVG, 418, 224, 44, COLOR[1])),
  },
];
