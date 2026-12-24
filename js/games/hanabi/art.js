// All Hanabi artwork, drawn in code. Everything uses currentColor and is trusted static markup.
// Each suit is a real shell type, so it has its own silhouette as well as its own colour:
// red peony, yellow star, green willow, blue ring, white crossette.

const n1 = (n) => Math.round(n * 10) / 10;
export const polar = (deg, r) => [n1(Math.sin((deg * Math.PI) / 180) * r), n1(-Math.cos((deg * Math.PI) / 180) * r)];
export const around = (count, fn, offset = 0) => Array.from({ length: count }, (_, i) => fn(offset + (i * 360) / count)).join('');
export const star = (outer, inner) => Array.from({ length: 10 }, (_, i) => polar(i * 36, i % 2 ? inner : outer).join(' ')).join(' ');
const line = (deg, a, b) => `M${polar(deg, a).join(' ')}L${polar(deg, b).join(' ')}`;
const cross = (deg, r, s) => { const [x, y] = polar(deg, r); return `M${x - s} ${y - s}l${2 * s} ${2 * s}M${x + s} ${y - s}l${-2 * s} ${2 * s}`; };

const SYMBOLS = {
  red: `<g fill="currentColor" transform="translate(12 12.4)">${around(5, (d) => `<circle cy="-6.7" r="4.5" transform="rotate(${d})"/>`)}</g>`,
  yellow: `<polygon fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" transform="translate(12 12.8)" points="${star(10.6, 4.7)}"/>`,
  green: '<path fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" d="M12 21.5V6M12 6C8.5 1.5 2.5 4 2.5 14M12 6c3.5-4.5 9.5-2 9.5 8M12 6.5C9.5 6 7.3 9 7.3 17M12 6.5c2.5-.5 4.7 2.5 4.7 10.5"/>',
  blue: '<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="3.6"/><circle cx="12" cy="12" r="2.9" fill="currentColor"/>',
  white: '<path fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" d="M4.2 4.2l4.6 4.6M19.8 4.2l-4.6 4.6M4.2 19.8l4.6-4.6M19.8 19.8l-4.6-4.6"/>',
};

export const symbolSVG = (suit) => `<svg class="hb-sym" viewBox="0 0 24 24" aria-hidden="true">${SYMBOLS[suit]}</svg>`;

// A firework opens ring by ring: ring i appears when rank i is played. Viewed in a box from -50 to 50.
const REACH = [0, 9, 18, 27, 36, 45];
const stroke = (d, w = 2.6) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const RINGS = {
  red: (i) => around([0, 5, 8, 12, 16, 20][i],
    (d) => `<ellipse cy="${-(REACH[i] - 3.6)}" rx="${i === 1 ? 2.9 : 2.5}" ry="4" fill="currentColor" transform="rotate(${n1(d)})"/>`, i % 2 ? 0 : 180 / 8),
  yellow: (i) => `<polygon points="${star(REACH[i] + 2, (REACH[i] + 2) * 0.44)}" fill="${i === 1 ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>`,
  green: (i) => {
    if (i === 1) return stroke('M0 46V-14', 3) + '<circle cy="-17" r="4.2" fill="currentColor"/>';
    const x = [0, 0, 10, 21, 32, 43][i], drop = [0, 0, 22, 29, 30, 24][i], top = -24 - i * 4.4;
    return [-1, 1].map((s) => `${stroke(`M0 -18C${s * x * 0.45} ${top} ${s * x} ${top + 6} ${s * x} ${drop - 8}`)}<circle cx="${s * x}" cy="${drop}" r="2.5" fill="currentColor"/>`).join('');
  },
  blue: (i) => {
    if (i === 1) return '<circle r="5.5" fill="currentColor"/>';
    const r = REACH[i] - 2.5, dots = Math.round((2 * Math.PI * r) / 8);
    return i % 2 ? `<circle r="${r}" fill="none" stroke="currentColor" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="0 ${(2 * Math.PI * r) / dots}"/>`
      : `<circle r="${r}" fill="none" stroke="currentColor" stroke-width="2.8"/>`;
  },
  white: (i) => [
    () => stroke(cross(0, 0, 4.5), 3.4),
    () => stroke(around(4, (d) => line(d, 12, 18), 0), 3),
    () => stroke(around(4, (d) => line(d, 14, 27), 45), 3),
    () => stroke(around(4, (d) => cross(d, 33, 4)), 2.6),
    () => stroke(around(4, (d) => cross(d, 41, 4), 45) + around(8, (d) => line(d, 40, 45), 22.5), 2.6),
  ][i - 1](),
};

/** Rings 1..top; the first `lit` of them burn, the rest are drawn as a faint outline of what is still to come. */
export function burstSVG(suit, lit, top = 5) {
  let rings = '';
  for (let i = 1; i <= top; i++) rings += `<g class="hb-ring${i <= lit ? ' is-lit' : ''}">${RINGS[suit](i)}</g>`;
  return `<svg class="hb-burst" viewBox="-50 -50 100 100" aria-hidden="true">${rings}</svg>`;
}

/** Paper lantern: one clue token. */
export const lanternSVG = (lit) => `<svg class="hb-lantern${lit ? ' is-lit' : ''}" viewBox="0 0 18 24" aria-hidden="true">
  <path class="cap" d="M6 2.2h6M6.5 21h5M9 21v2.2"/><ellipse class="body" cx="9" cy="11.6" rx="7.4" ry="8"/>
  <path class="rib" d="M2.7 8.2q6.3 2.2 12.6 0M1.7 11.8q7.3 2.2 14.6 0M2.7 15.4q6.3 2.2 12.6 0"/></svg>`;

/** A lantern big enough to write on hangs at each hand: a tall one beside it, or a low one above it where there is no room. Lit paper lies over unlit paper. */
const ribs = (levels, half, sag) => levels.map((y) => { const w = n1(half(y)); return `M${-w} ${y}Q0 ${y + sag} ${w} ${y}`; }).join('');
const LAMPS = {
  tall: { box: '-60 0 120 160', fit: 'xMidYMin meet', cord: 'M0 0V12M0 143v5M-4.5 160v-7q4.5-5.5 9 0v7M0 160v-11', caps: [-23, 11, 46, 8, -23, 135, 46, 8],
    paper: 'M-23 19C-47 27-57 52-57 77s10 50 34 58h46c24-8 34-33 34-58S47 27 23 19Z', ribs: ribs([34, 48, 62, 77, 92, 106, 120], (y) => 20 + 34 * Math.sqrt(1 - ((y - 77) / 60) ** 2), 5) },
  low: { box: '-100 0 200 40', fit: 'none', cord: 'M-58-6V2M58-6V2', caps: [-84, 0, 168, 5, -84, 35, 168, 5],
    paper: 'M-82 4C-94 8-99 14-99 20s5 12 17 16H82c12-4 17-10 17-16S94 8 82 4Z', ribs: ribs([12.5, 20, 27.5], (y) => 97 - Math.abs(y - 20) * 0.7, 1.5) },
};
export const lampSVG = (id) => Object.entries(LAMPS).map(([kind, { box, fit, cord, caps, paper, ribs }]) => `<svg class="is-${kind}" viewBox="${box}" preserveAspectRatio="${fit}" aria-hidden="true">
  <radialGradient id="${id}-${kind}" cy=".56" r=".64"><stop stop-color="#fffbe6" stop-opacity=".95"/><stop offset=".5" stop-color="#fff2c4" stop-opacity=".42"/><stop offset="1" stop-color="#5a1e00" stop-opacity=".38"/></radialGradient>
  <path class="cord" d="${cord}"/><path class="paper" d="${paper}"/><path class="rib" d="${ribs}"/>
  <g class="lit"><path class="glow" d="${paper}"/><path fill="url(#${id}-${kind})" d="${paper}"/><path class="rib" d="${ribs}"/></g>
  ${[0, 4].map((i) => `<rect class="cap" x="${caps[i]}" y="${caps[i + 1]}" width="${caps[i + 2]}" height="${caps[i + 3]}" rx="1.5"/>`).join('')}</svg>`).join('');

/** Firework shell with its fuse: one life. A burnt one is an empty, broken outline. */
export const fuseSVG = (whole) => `<svg class="hb-fuse${whole ? ' is-whole' : ''}" viewBox="0 0 20 24" aria-hidden="true">${whole
  ? '<circle class="shell" cx="9" cy="15.5" r="7"/><path class="band" d="M2.4 13.7q6.6 2.6 13.2 0"/><path class="wick" d="M10.5 8.6q.3-4 4.2-4.6"/><circle class="spark" cx="16" cy="3.9" r="2.3"/>'
  : '<circle class="husk" cx="9" cy="15.5" r="6.6"/><path class="husk" d="M5.6 12.1l6.8 6.8M12.4 12.1l-6.8 6.8"/>'}</svg>`;
