// "How to play" in pictures, built from the pieces that lie on the table. Every picture brings its own symbols, because the
// guide also opens in the lobby, where there is no table yet.
import { arrow, frame, label, picture, pointer, tick } from '../../core/guide-art.js';
import { STARRED, animalSVG } from './animals.js';
import { CAMP, TONE, sheetSVG } from './art.js';

const INK = '#16122b', CREAM = '#ffe3a1', GOLD = '#ffcf5c', PAPER = '#f3e3c0', MINE = '--c:var(--me,#ff7a66)';
const n = (v) => Math.round(v * 10) / 10;
const box = (x, y, w, h, r, more) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" ${more}/>`;

const PAINT = `<defs><linearGradient id="cg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12153a"/><stop offset=".55" stop-color="#2a1f50"/><stop offset="1" stop-color="#432650"/></linearGradient>${
  [['take', '#247c72', '#164b50'], ['trade', '#41499f', '#282b66'], ['raise', '#90468a', '#572858']].map(([id, a, b]) => `<linearGradient id="cg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')
}</defs>`;
const NIGHT = `<path d="M0 0H480V270H0Z" fill="url(#cg-sky)"/><g fill="#ffe9c9">${[[34, 22, 1.4], [122, 12, 1], [210, 30, 1.2], [302, 10, 1], [388, 26, 1.5], [452, 14, 1.1], [460, 96, 1.2], [16, 104, 1]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" opacity=".6"/>`).join('')}</g><path d="M0 232C70 206 140 212 214 224 300 238 380 208 480 220V270H0Z" fill="#331c42"/>`;
const scene = (body) => picture(`${sheetSVG('cg')}${PAINT}${NIGHT}${body}`, '#12153a');

/** A drawing that is an <svg> of its own, put somewhere. */
const put = (svg, x, y, w, h, style = '') => svg.replace('<svg ', `<svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${style ? ` style="${style}"` : ''} `);
const use = (id, x, y, s) => `<use href="#cg-${id}" x="${n(x)}" y="${n(y)}" width="${n(s)}" height="${n(s)}"/>`;
const spice = (kind, x, y, s = 34) => use(`s${kind}`, x, y, s);
const coin = (value, x, y, s = 44) => use(value === 3 ? 'gold' : 'silver', x, y, s);
/** Spices side by side around the middle x. '0123' are their kinds. */
const line = (kinds, x, y, s = 30) => [...kinds].map((k, i) => spice(Number(k), x - (kinds.length * s) / 2 + i * s, y, s)).join('');
const chevron = (x, y, w, up, color = CREAM) => `<path d="M${n(x - w / 2)} ${n(up ? y + w * 0.2 : y - w * 0.2)}L${n(x)} ${n(up ? y - w * 0.2 : y + w * 0.2)}L${n(x + w / 2)} ${n(up ? y + w * 0.2 : y - w * 0.2)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.24)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const plus = (x, y, r = 11) => `<path d="M${x} ${y - r}V${y + r}M${x - r} ${y}H${x + r}" stroke="${CREAM}" stroke-width="7" stroke-linecap="round"/>`;

/** A trader's card. `give` and `get` are kinds, `steps` a number. */
function card(kind, x, y, { give = '', get = '', steps = 0, w = 84, h = 118, lit = true, used = false } = {}) {
  const cx = x + w / 2, s = Math.min(27, (w - 8) / Math.max(give.length, get.length, 1));
  const face = kind === 'raise' ? Array.from({ length: steps }, (_, i) => chevron(cx, y + h / 2 + (i - (steps - 1) / 2) * 22, 36, true)).join('')
    : kind === 'take' ? `${plus(cx, y + h * 0.32)}${line(get, cx, y + h * 0.5, s)}` : `${line(give, cx, y + h * 0.15, s)}${chevron(cx, y + h * 0.51, 26, false)}${line(get, cx, y + h * 0.61, s)}`;
  return `<g${used ? ' opacity=".42"' : ''}>${box(x, y, w, h, 11, `fill="url(#cg-${kind})" stroke="${INK}" stroke-width="3"`)}${box(x + 3, y + 3, w - 6, h - 6, 8, `fill="none" stroke="${lit && !used ? CREAM : '#ffebc8'}" stroke-opacity="${lit && !used ? 1 : 0.26}" stroke-width="2.500"`)}${face}</g>`;
}
/** An order: points, and the kinds of spices in one or two lines. */
function order(x, y, points, lines, { w = 92, h = 104, lit = false } = {}) {
  return `${lit ? frame(x - 3, y - 3, w + 6, h + 6, GOLD, 16) : ''}${box(x, y, w, h, 13, `fill="${PAPER}" stroke="${INK}" stroke-width="3"`)}<circle cx="${x + w / 2}" cy="${y + 8}" r="4" fill="${INK}"/><text x="${x + w / 2}" y="${y + 42}" text-anchor="middle" font-size="32" font-weight="800" fill="#2b1430" style="font-family:var(--font-display,system-ui)">${points}</text>${lines.map((k, i) => line(k, x + w / 2, y + (lines.length > 1 ? 48 : 58) + i * 26, 27)).join('')}`;
}
/** A trader under an awning with so many dots, that is the price. */
function stall(x, y, price, face, { on = '', lit = true } = {}) {
  const w = 92;
  return `${card(...face.slice(0, 1), x + 4, y + 16, { ...face[1], w: w - 8, h: 116, lit })}${box(x, y, w, 26, 8, `fill="#a8413d" stroke="${INK}" stroke-width="3"`)}<path d="M${x + 16} ${y + 2}h15v22h-15zM${x + 46} ${y + 2}h15v22h-15zM${x + 76} ${y + 2}h13v22h-13z" fill="#7c2b3a"/>`
    + `${price ? Array.from({ length: price }, (_, i) => `<circle cx="${n(x + w / 2 + (i - (price - 1) / 2) * 15)}" cy="${y + 13}" r="5.500" fill="${CREAM}" stroke="${INK}" stroke-width="1.500"/>`).join('') : label(x + w / 2, y + 20, 'Free', { size: 18, color: CREAM })}`
    + `${on ? `${box(x + w / 2 - on.length * 14 - 5, y + 118, on.length * 28 + 10, 32, 16, `fill="#0f0c26" stroke="${CREAM}" stroke-width="2"`)}${line(on, x + w / 2, y + 120, 28)}` : ''}`;
}
/** An animal with its load. The rack lies where it lies on the table. */
function beast(x, y, w, load, { goal = 6, done = 0 } = {}) {
  const h = (w * 116) / 212, left = x + w * 0.056, cw = (w * 0.708) / 5, ch = (h * 0.517) / 2;
  const cells = Array.from({ length: 10 }, (_, i) => { const cx = left + (i % 5) * cw, cy = y + Math.floor(i / 5) * ch, s = Math.min(cw, ch) * 0.94; return `${box(cx + 1, cy + 1, cw - 2, ch - 2, 5, 'fill="#0c0a22" fill-opacity=".84" stroke="#ffe2be" stroke-opacity=".3"')}${load[i] ? spice(Number(load[i]), cx + (cw - s) / 2, cy + (ch - s) / 2, s) : ''}`; }).join('');
  return `${put(animalSVG(0, { goal, done }), x, y, w, h, MINE)}${cells}`;
}
const star = (x, y, s) => put(STARRED, x, y, s, s);
const tent = (x, y, s) => put(CAMP, x, y, s, (s * 26) / 24);
const word = (x, y, text) => label(x, y, text, { size: 21, color: CREAM });

export default [
  {
    title: 'Spices for points',
    text: 'Load your animal with the spices that an order asks for, and deliver them. Most points at the end wins.',
    art: () => scene(`${beast(22, 78, 252, '0123')}${order(352, 74, 12, ['01', '23'], { lit: true })}${coin(3, 424, 52, 46)}${arrow(268, 92, 338, 110, { bend: 0.28 })}`),
  },
  {
    title: 'One thing a turn',
    text: 'Play one of your cards, take a trader, deliver an order, or rest. Whatever is lit can be done right now.',
    art: () => scene(`${card('take', 28, 74, { get: '00' })}${stall(136, 58, 0, ['trade', { give: '1', get: '000' }])}${order(256, 82, 10, ['11', '22'], { lit: true })}${box(376, 74, 80, 118, 11, `fill="#1f1c4b" stroke="${INK}" stroke-width="3"`)}${tent(382, 94, 68)}${[['Play', 70], ['Take', 182], ['Deliver', 302], ['Rest', 416]].map(([t, x]) => word(x, 238, t)).join('')}`),
  },
  {
    title: 'Four spices',
    text: 'Mustard is worth the least, then come chilli, bay and clove. Your animal carries ten spices, and what is too much stays behind.',
    art: () => scene(`${[0, 1, 2, 3].map((k) => spice(k, 32 + k * 114, 52, 76)).join('')}${[0, 1, 2].map((k) => `<path d="M${120 + k * 114} 80l10 11-10 11" fill="none" stroke="${CREAM}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}${['Mustard', 'Chilli', 'Bay', 'Clove'].map((t, k) => label(70 + k * 114, 158, t, { size: 21, color: TONE[k].light })).join('')}${Array.from({ length: 10 }, (_, i) => `${box(66 + i * 35, 190, 32, 36, 7, 'fill="#0c0a22" fill-opacity=".84" stroke="#ffe2be" stroke-opacity=".4"')}${spice(Number('0000111223'[i]), 67.5 + i * 35, 193.5, 29)}`).join('')}`),
  },
  {
    title: 'Three kinds of cards',
    text: 'Green cards bring spices. Blue ones trade as often as you want, and each arrow on a purple one raises one spice by one step.',
    art: () => scene(`${card('take', 46, 28, { get: '000' })}${card('trade', 198, 28, { give: '11', get: '22' })}${card('raise', 350, 28, { steps: 2 })}${line('000', 88, 190, 34)}${[176, 212].map((y) => `${line('11', 203, y, 30)}${chevronRight(240, y + 15)}${line('22', 277, y, 30)}`).join('')}${line('0', 368, 176, 32)}${chevronRight(392, 191)}${line('1', 416, 176, 32)}${line('1', 368, 212, 32)}${chevronRight(392, 227)}${line('2', 416, 212, 32)}`),
  },
  {
    title: 'Take a trader',
    text: 'The first card is free. For one further along, leave one spice on every card before it: whoever takes that card gets them.',
    art: () => scene(`${stall(30, 36, 0, ['take', { get: '02' }], { on: '0' })}${stall(136, 36, 1, ['trade', { give: '1', get: '000' }], { on: '0' })}${stall(242, 36, 2, ['trade', { give: '000', get: '12' }])}${stall(348, 36, 3, ['raise', { steps: 3 }], { lit: false })}${frame(240, 34, 96, 136, GOLD, 12)}${pointer(300, 130)}${beast(306, 180, 156, '01')}${arrow(300, 208, 206, 184, { bend: -0.1 })}${arrow(300, 238, 84, 192, { bend: -0.16 })}`),
  },
  {
    title: 'Rest',
    text: 'A card that was played goes dark. When you rest, all of them come back, and that is your whole turn.',
    art: () => scene(`${[['take', { get: '00' }], ['trade', { give: '11', get: '22' }]].map(([k, o], i) => card(k, 26 + i * 78, 78, { ...o, w: 72, h: 104, used: true })).join('')}${tent(198, 88, 84)}${arrow(180, 60, 300, 60, { bend: 0.22 })}${[['take', { get: '00' }], ['trade', { give: '11', get: '22' }]].map(([k, o], i) => card(k, 304 + i * 78, 78, { ...o, w: 72, h: 104 })).join('')}`),
  },
  {
    title: 'Deliver first',
    text: 'The first order brings a gold coin worth 3 and the second a silver one worth 1, as long as there are any. Every order is a star.',
    art: () => scene(`${order(28, 34, 12, ['01', '23'], { lit: true })}${coin(3, 98, 14, 48)}${order(142, 34, 16, ['33', '33'])}${coin(1, 212, 14, 48)}${order(256, 34, 10, ['11', '22'])}${order(370, 34, 12, ['11', '23'])}${pointer(84, 112)}${beast(262, 158, 178, '', { done: 2 })}${arrow(92, 170, 250, 214, { bend: -0.2 })}${star(150, 176, 40)}`),
  },
  {
    title: 'The end',
    text: 'When the cloth of one animal is full of stars, the round is played to its end. Spices left over count 1 point each, except mustard.',
    art: () => scene(`${beast(18, 82, 238, '0013', { done: 6 })}${[[star(292, 38, 40), 78], [coin(3, 290, 90, 44), 7], [`${spice(1, 278, 146, 38)}${spice(3, 312, 146, 38)}`, 2]].map(([sign, v], i) => `${sign}<text x="430" y="${69 + i * 53}" text-anchor="end" font-size="32" font-weight="700" fill="#fff" style="font-family:var(--font-display,system-ui)">${v}</text>`).join('')}<path d="M286 194H438" stroke="${CREAM}" stroke-width="3" stroke-linecap="round"/><text x="430" y="238" text-anchor="end" font-size="42" font-weight="800" fill="${GOLD}" style="font-family:var(--font-display,system-ui)">87</text>${tick(306, 222, 1.1)}`),
  },
];

/** A small arrow to the right, between what goes in and what comes out. */
function chevronRight(x, y) { return `<path d="M${x - 4} ${y - 9}l9 9-9 9" fill="none" stroke="${CREAM}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`; }
