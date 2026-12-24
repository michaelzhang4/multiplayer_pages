// "How to play" in pictures, built from the pieces that lie on the table. Every picture brings its own symbols, because the
// guide also opens in the lobby, where there is no table yet.
import { arrow, cross, frame, label, picture, pointer, tick } from '../../core/guide-art.js';
import { SIGN, TONE, bubbleSVG, definitions } from './art.js';
import { JELLY, METALS, PRECIOUS, PRICES } from './logic.js';

const PALE = '#e9f4fa', SOFT = '#9cb5c5', INK = '#06121b', LILAC = '#cbbcff';
const n = (v) => Math.round(v * 10) / 10;
const stop = (offset, color, opacity = 1) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`;
const box = (x, y, w, h, r, more) => `<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" ${more}/>`;
const faint = (body, opacity = 0.34) => `<g opacity="${opacity}">${body}</g>`;

const PAINT = `<defs><linearGradient id="mg-sea" x1="0" y1="0" x2="0" y2="1">${stop(0, '#12344a')}${stop(0.55, '#0b2130')}${stop(1, '#060f18')}</linearGradient>
<radialGradient id="mg-sun" cx=".5" cy="-.1" r=".8">${stop(0, '#84d6f2', 0.3)}${stop(1, '#84d6f2', 0)}</radialGradient>
<linearGradient id="mg-tile" x1=".3" y1="0" x2=".6" y2="1">${stop(0, '#24475c')}${stop(0.46, '#0f2636')}${stop(1, '#081722')}</linearGradient>
<linearGradient id="mg-glass" x1="0" y1="0" x2="1" y2="0">${stop(0, '#cef2ff', 0.3)}${stop(0.26, '#cef2ff', 0.07)}${stop(0.7, '#cef2ff', 0.04)}${stop(1, '#cef2ff', 0.24)}</linearGradient>
<linearGradient id="mg-crown" x1="0" y1="0" x2="0" y2="1">${stop(0, '#fff', 0.8)}${stop(0.2, '#fff', 0.16)}${stop(0.6, '#fff', 0)}</linearGradient>
<radialGradient id="mg-chip" cx=".36" cy=".3" r=".62">${stop(0, '#fff', 0.95)}${stop(1, '#fff', 0)}</radialGradient>
<linearGradient id="mg-round" x1="0" y1="0" x2="1" y2="0">${stop(0, INK, 0.4)}${stop(0.3, INK, 0)}${stop(0.45, '#fff', 0.2)}${stop(0.64, '#fff', 0)}${stop(1, INK, 0.4)}</linearGradient>
${[...METALS, JELLY].map((m) => `<radialGradient id="mg-${m}">${stop(0, TONE[m]?.glow ?? '#b9a5ff', 0.62)}${stop(0.6, TONE[m]?.glow ?? '#b9a5ff', 0.2)}${stop(1, TONE[m]?.glow ?? '#b9a5ff', 0)}</radialGradient>`).join('')}</defs>`;
const SEA = `<path d="M0 0H480V270H0Z" fill="url(#mg-sea)"/><path d="M0 0H480V270H0Z" fill="url(#mg-sun)"/><g fill="#9fdcf2" fill-opacity=".045" stroke="#a9e2f5" stroke-opacity=".16"><path d="M-60 271A150 92 0 0 1 240 271Z"/><path d="M262 271A128 74 0 0 1 518 271Z"/></g>`;

/** A picture with the sea behind it. `ids` names the symbols it needs. */
const scene = (ids, body) => picture(`${definitions(ids)}${PAINT}${SEA}${body}`, INK);

const metal = (m, x, y, s) => `<use href="#mm-${m}" x="${n(x - s / 2)}" y="${n(y - s / 2)}" width="${n(s)}" height="${n(s)}"/>`;
/** x, y: the middle of the bell. */
const jelly = (x, y, s) => ['arms', 'bell'].map((id) => `<use href="#mm-${id}" x="${n(x - s / 2)}" y="${n(y - s * 0.32)}" width="${n(s)}" height="${n(s * 1.3)}"/>`).join('');
/** A card around the point x, y. Raised cards carry the same rim as on the table. */
function card(m, x, y, w = 62, up = false) {
  const h = w * 1.3, r = w * 0.15, size = Math.max(18, w * 0.23);
  return `<g>${box(x, y, w, h, r, 'fill="url(#mg-tile)"')}<ellipse cx="${n(x)}" cy="${n(y + h * 0.07)}" rx="${n(w * 0.49)}" ry="${n(h * 0.42)}" fill="url(#mg-${m})"/>${box(x, y, w - 1.5, h - 1.5, r, `fill="none" stroke="${TONE[m].glow}" stroke-opacity=".62" stroke-width="1.500"`)}`
    + `${up ? box(x, y, w + 4, h + 4, r + 2, `fill="none" stroke="${PALE}" stroke-width="3"`) : ''}<text x="${n(x - w * 0.4)}" y="${n(y - h * 0.5 + size * 1.05)}" font-size="${n(size)}" font-weight="700" fill="${TONE[m].hot}" style="font-family:var(--font-display,system-ui)">${SIGN[m]}</text>${metal(m, x, y + h * 0.1, w * 0.8)}</g>`;
}
const fan = (m, count, x, y, w, gap) => Array.from({ length: count }, (_, i) => card(m, x + (i - (count - 1) / 2) * gap, y, w)).join('');

/** A price column; y is the top of the glass. `sold` prices are gone, `numbers` writes the rest into the light. */
function column(m, x, y, w, h, { sold = 0, numbers = true, foot = true } = {}) {
  const prices = PRICES[m], whole = prices.reduce((a, v) => a + v + 2, 0), { glow, deep, dark } = TONE[m], pad = w * 0.07, inner = h - pad * 2;
  let at = y + pad, light = '';
  prices.forEach((v, i) => {
    const tall = (inner * (v + 2)) / whole, next = i === sold;
    if (i >= sold) light += `<g>${box(x, at + tall / 2, w - pad * 2, tall - 1.2, next ? w * 0.13 : 2.5, `fill="${next ? glow : dark}"`)}${next ? '' : box(x, at + tall / 2, w - pad * 2, tall - 1.2, 2.5, `fill="${deep}" opacity="${Math.min(0.5, (i - sold) * 0.13)}"`)}${box(x, at + tall / 2, w - pad * 2, tall - 1.2, next ? w * 0.13 : 2.5, `fill="url(#mg-${next ? 'crown' : 'round'})"`)}`
      + `${numbers ? `<text x="${n(x)}" y="${n(at + tall / 2 + 6.6)}" text-anchor="middle" font-size="18" font-weight="700" fill="${next ? INK : TONE[m].hot}" style="font-family:var(--font-display,system-ui)">${v}</text>` : ''}</g>`;
    at += tall;
  });
  return `${sold < prices.length ? `<ellipse cx="${n(x)}" cy="${n(y + h / 2)}" rx="${n(w * 1.05)}" ry="${n(h * 0.56)}" fill="url(#mg-${m})" opacity=".55"/>` : ''}${box(x, y + h / 2, w, h, w * 0.2, 'fill="url(#mg-glass)" stroke="#c4ecfa" stroke-opacity=".42" stroke-width="1.2"')}${light}${foot ? metal(m, x, y + h + w * 0.3, w * 0.76) : ''}`;
}

const bubble = (size, x, y, s) => bubbleSVG(size).replace('<svg ', `<svg x="${n(x - s / 2)}" y="${n(y - s / 2)}" width="${s}" height="${s}" `);
const shell = (x, y, w) => `${box(x, y, w, w * 1.28, w * 0.15, 'fill="url(#mg-tile)" stroke="#bee8f8" stroke-opacity=".4" stroke-width="1.2"')}<use href="#mm-shell" x="${n(x - w * 0.42)}" y="${n(y - w * 0.42)}" width="${n(w * 0.84)}" height="${n(w * 0.84)}"/>`;
const gap = (x, y, w) => box(x, y, w, w * 1.3, w * 0.15, 'fill="#06121b" fill-opacity=".5" stroke="#bee8f8" stroke-opacity=".5" stroke-width="2" stroke-dasharray="7 7"');
const least = (x, y) => `${box(x, y, 40, 25, 12.5, `fill="#051119" fill-opacity=".9" stroke="${SOFT}" stroke-opacity=".7" stroke-width="1.200"`)}<text x="${x}" y="${y + 6.7}" text-anchor="middle" font-size="19" font-weight="700" fill="${PALE}" style="font-family:var(--font-display,system-ui)">2+</text>`;

/** The marks of the two players, as on the table: I am round, my partner is square. */
const me = (x, y) => `<circle cx="${x}" cy="${y}" r="8" style="fill:var(--me,#ff7a66)"/>`, partner = (x, y) => `<rect x="${x - 7.5}" y="${y - 7.5}" width="15" height="15" rx="4" style="fill:var(--partner,#41cdbb)"/>`;
const lamps = (x, y, won, color) => [0, 1].map((i) => `<circle cx="${x + i * 25}" cy="${y}" r="8.500" stroke="${i < won ? '#fff' : '#bee2f2'}" stroke-opacity="${i < won ? 1 : 0.55}" stroke-width="2" style="fill:${i < won ? color : 'none'}"/>`).join('');

export default [
  {
    title: 'The goal',
    text: 'Earn more credits than your partner and you win the round. In a best of three, two rounds win the match.',
    art: () => scene(['gold', 'iridium', 'silver', 'cobalt', 'titanium'],
      `${me(52, 34)}${label(70, 42, 'You', { size: 23, anchor: 'start' })}${lamps(146, 34, 2, 'var(--me,#ff7a66)')}${label(118, 126, '71', { size: 82, color: '#fff' })}${tick(204, 100, 1.5)}`
      + `${partner(296, 34)}${label(314, 42, 'Partner', { size: 23, anchor: 'start' })}${lamps(420, 34, 1, 'var(--partner,#41cdbb)')}${label(368, 126, '64', { size: 82, color: '#7f98a8' })}`
      + `<path d="M252 20V250" stroke="#bee8f8" stroke-opacity=".2" stroke-width="2"/>${metal('silver', 122, 178, 84)}${metal('iridium', 176, 210, 92)}${metal('gold', 78, 212, 104)}${metal('cobalt', 338, 212, 82)}${metal('titanium', 406, 212, 82)}`),
  },
  {
    title: 'Your turn',
    text: 'Make one move: take from the market, swap with it, or sell. Then it is your partner\'s turn.',
    art: () => scene(['gold', 'silver', 'copper', 'titanium', 'cobalt', 'arms', 'bell'],
      [84, 240, 396].map((x) => box(x, 135, 146, 246, 16, 'fill="#cef2ff" fill-opacity=".05" stroke="#cef2ff" stroke-opacity=".2"')).join('')
      + `${card('gold', 84, 58, 58)}${arrow(84, 106, 84, 136)}${card('silver', 54, 184, 50)}${card('cobalt', 114, 184, 50)}`
      + `${card('gold', 211, 54, 48)}${card('silver', 269, 54, 48)}${arrow(222, 136, 222, 100, { color: PALE })}${arrow(258, 100, 258, 136)}${card('copper', 211, 184, 48)}${jelly(269, 176, 54)}`
      + `${column('titanium', 396, 20, 52, 104, { numbers: false, foot: false })}${arrow(396, 156, 396, 130)}${card('titanium', 396, 190, 48)}`
      + ['Take', 'Swap', 'Sell'].map((word, i) => label(84 + i * 156, 247, word, { size: 23 })).join('')),
  },
  {
    title: 'Take',
    text: 'Click a metal to take it, up to 7 in your hand. Click a jellyfish to take all of them; they do not count towards the 7.',
    art: () => scene(['copper', 'gold', 'titanium', 'silver', 'arms', 'bell'],
      `${card('copper', 44, 64, 62)}${card('gold', 116, 64, 62)}${card('titanium', 188, 64, 62)}${arrow(116, 118, 116, 150)}${card('silver', 80, 208, 62)}${card('gold', 152, 208, 62, true)}${pointer(122, 70)}`
      + '<path d="M240 20V250" stroke="#bee8f8" stroke-opacity=".2" stroke-width="2"/>'
      + `${[292, 364, 436].map((x) => jelly(x, 54, 72)).join('')}${arrow(296, 122, 322, 152)}${arrow(364, 122, 364, 152)}${arrow(432, 122, 406, 152)}${jelly(312, 196, 66)}${jelly(364, 206, 66)}${jelly(416, 196, 66)}${pointer(370, 48)}`),
  },
  {
    title: 'Swap',
    text: 'Click two or more of your metals or jellyfish to raise them, then as many metals in the market. No metal can be on both sides.',
    art: () => scene(['copper', 'gold', 'iridium', 'titanium', 'cobalt', 'arms', 'bell'],
      `${faint(card('copper', 82, 62, 66) + card('titanium', 398, 62, 66))}${card('gold', 194, 62, 66, true)}${card('iridium', 286, 62, 66, true)}`
      + `${arrow(212, 158, 212, 118, { color: PALE })}${arrow(268, 118, 268, 158)}`
      + `${faint(card('cobalt', 82, 214, 66) + card('cobalt', 398, 214, 66))}${box(194, 208, 78, 90, 39, `fill="#ff7a66" fill-opacity=".12" stroke="${PALE}" stroke-width="3"`)}${jelly(194, 198, 70)}${card('copper', 286, 208, 66, true)}${pointer(294, 66)}`),
  },
  {
    title: 'Sell',
    text: 'Click a column to sell every card you have of that metal, or only those you raised. Each takes the highest price left.',
    art: () => scene(['titanium'],
      `${fan('titanium', 3, 90, 186, 68, 46)}${column('titanium', 266, 14, 76, 206)}${frame(228, 16, 76, 112)}${arrow(150, 122, 212, 78, { bend: 0.2 })}${pointer(288, 166)}`
      + `${[[5, 346, 40], [3, 386, 54], [3, 426, 40]].map(([v, x, y]) => `<circle cx="${x}" cy="${y}" r="27" fill="url(#mg-titanium)"/><circle cx="${x}" cy="${y}" r="18" fill="${TONE.titanium.glow}"/><circle cx="${x}" cy="${y}" r="18" fill="url(#mg-chip)"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="20" font-weight="700" fill="${INK}" style="font-family:var(--font-display,system-ui)">${v}</text>`).join('')}`
      + `${arrow(386, 88, 386, 116)}${label(386, 176, '+11', { size: 56, color: '#fff' })}${label(386, 204, 'credits', { size: 21, color: SOFT })}`),
  },
  {
    title: 'Two or more',
    text: 'Silver, gold and iridium are marked 2+: you can only sell two or more of the same at once.',
    art: () => scene(PRECIOUS,
      PRECIOUS.map((m, i) => { const x = 120 + i * 120; return `<ellipse cx="${x}" cy="62" rx="62" ry="56" fill="url(#mg-${m})"/>${metal(m, x, 60, 88)}${least(x + 40, 92)}`; }).join('')
      + `<path d="M30 128H450" stroke="#bee8f8" stroke-opacity=".2" stroke-width="2"/>${card('gold', 112, 200, 72)}${cross(184, 200, 1.5)}${card('gold', 278, 200, 72)}${card('gold', 340, 200, 72)}${tick(416, 200, 1.6)}`),
  },
  {
    title: 'Bonuses',
    text: 'Sell 3 or more of a metal at once and a sealed bonus comes on top. Only you see its value until the round is over.',
    art: () => scene(['copper', 'cobalt', 'titanium'],
      [['copper', 3, '3', '+1 to 3'], ['cobalt', 4, '4', '+4 to 6'], ['titanium', 5, '5 or more', '+8 to 10']].map(([m, count, many, pays], i) => {
        const x = 82 + i * 158;
        return `${box(x, 135, 148, 246, 16, 'fill="#cef2ff" fill-opacity=".05" stroke="#cef2ff" stroke-opacity=".2"')}${label(x, 38, many, { size: 22 })}${fan(m, count, x, 86, 48, [30, 27, 22][i])}${arrow(x, 126, x, 148)}${bubble(count, x, 182, 58)}${label(x, 243, pays, { size: 27, color: '#fff' })}`;
      }).join('')),
  },
  {
    title: 'How a round ends',
    text: 'A round ends when three columns are empty, or when the deck cannot refill the market. Whoever has more jellyfish then gets 5 credits.',
    art: () => scene([...METALS, 'arms', 'bell', 'shell'],
      METALS.map((m, i) => column(m, 30 + i * 36 + (i > 2 ? 14 : 0), 20, 28, 92, { sold: i > 2 ? 9 : [4, 2, 3][i], numbers: false })).join('') + frame(130, 12, 116, 124)
      + `${label(129, 172, 'or', { size: 22, color: SOFT })}${faint(shell(40, 222, 46), 0.45)}${label(80, 232, '0', { size: 28 })}${arrow(98, 222, 124, 222)}${gap(158, 222, 50)}${card('copper', 216, 222, 50)}`
      + '<path d="M262 20V250" stroke="#bee8f8" stroke-opacity=".2" stroke-width="2"/>'
      + `${me(288, 60)}${[318, 358, 398].map((x, i) => jelly(x, 58 + (i % 2) * 14, 54)).join('')}${label(449, 78, '+5', { size: 36, color: LILAC })}${partner(288, 190)}${faint(jelly(318, 186, 54) + jelly(358, 200, 54), 0.6)}`),
  },
];
