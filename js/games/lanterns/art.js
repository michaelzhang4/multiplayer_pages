// All Lantern Rush artwork, drawn in code. Trusted static markup; the three colours come from CSS as currentColor.
// Every colour has a second sign at the foot of the lantern: gold ends in a bead, blue in a fringe, rose in two ribbons.
import { face } from './logic.js';

const n1 = (n) => Math.round(n * 10) / 10;
const path = (points) => `M${points.map((p) => p.map(n1).join(' ')).join('L')}Z`;

// The paper of each shape around 0 0, as points so that stripes can be cut out of it: how high they are, then where each one starts.
// `fine` are the bamboo ribs, seen on large cards only.
const round = (rx, ry) => Array.from({ length: 48 }, (_, i) => [Math.cos((i * Math.PI) / 24) * rx, Math.sin((i * Math.PI) / 24) * ry]);
const star = (outer, inner, dy) => Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? inner : outer, a = (i * Math.PI) / 5; return [Math.sin(a) * r, dy - Math.cos(a) * r]; });
const STAR = star(18.2, 8.9, 1.5);
const SHAPE = {
  ball: {
    paper: round(16.4, 15), top: -20, foot: 19.6, stripes: [5.6, -8.4, 2.8], caps: '<path d="M-6.500-20h13v4.400h-13zM-5.500 15.600h11v4h-11z"/>',
    fine: '<path d="M-12.800-9.400Q0-5.600 12.800-9.400M-15.800-3.100Q0 1 15.800-3.100M-15.800 3.100Q0 7.200 15.800 3.100M-12.800 9.400Q0 13.200 12.800 9.400"/>',
  },
  box: {
    paper: [[-11.2, -16], [11.2, -16], [11.2, 16], [-11.2, 16]], top: -22.4, foot: 21, stripes: [5.8, -8.7, 2.9], caps: '<path d="M-15.500-17.400-9.500-22.400h19l6 5zM-14 17h28v4h-28z"/>',
    fine: '<path d="M-3.700-16v32M3.700-16v32M-11.200-5.300h22.400M-11.200 5.300h22.400"/>',
  },
  star: { paper: STAR, top: -17.6, foot: 15, stripes: [4, -5, 3, 11], caps: '', fine: `<path d="${STAR.map(([x, y]) => `M0 1.500 ${n1(x)} ${n1(y)}`).join('')}"/>` },
};

/** The part of a shape between two heights. */
function band(points, from, to) {
  const cut = (list, y, keep) => list.flatMap((p, i) => {
    const q = list[(i + 1) % list.length], inside = keep(p[1]), out = inside ? [p] : [];
    if (inside !== keep(q[1])) out.push([p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]), y]);
    return out;
  });
  return path(cut(cut(points, from, (y) => y >= from), to, (y) => y <= to));
}
const STRIPES = Object.fromEntries(Object.entries(SHAPE).map(([name, { paper, stripes: [high, ...from] }]) => [name, from.map((y) => band(paper, y, y + high)).join('')]));

const TASSEL = {
  gold: (y) => `<path d="M0 ${y}v5" stroke-width="2"/><circle cy="${n1(y + 7.6)}" r="4.800" fill="currentColor" stroke="none"/>`,
  blue: (y) => `<path d="M-6.200 ${n1(y + 12)}v-7.200H6.200v7.200M0 ${y}v12" stroke-width="3"/>`,
  rose: (y) => `<path d="M-7.200 ${n1(y + 12)} 0 ${n1(y + 2)} 7.200 ${n1(y + 12)}" stroke-width="3.200"/>`,
};
const FLAME = '<path class="flame" d="M.4-8.200C4.600-3 6-.4 6 3a6 6 0 0 1-12 0C-6 .6-4.800-1-3-2.800-2.600-1.400-2-.6-1.200-.4-1.800-3-1.200-6 .4-8.200Z"/>';

/** One lantern around 0 0. */
export function lantern(shape, colour, light) {
  const { paper, foot, caps, fine } = SHAPE[shape];
  return `<g class="is-${colour} is-${light}" stroke-linecap="round" stroke-linejoin="round"><g fill="none" stroke="currentColor">${TASSEL[colour](foot)}</g>
    <path class="paper" d="${path(paper)}"/>${light === 'striped' ? `<path class="stripes" d="${STRIPES[shape]}"/>` : `<g class="fine">${fine}</g>`}${light === 'lit' ? FLAME : ''}<g class="caps">${caps}</g></g>`;
}

const AT = { 1: [60], 2: [40, 80], 3: [21, 60, 99] };

/** The picture on a card: its lanterns, side by side on one cord. */
export function cardSVG(card) {
  const { count, shape, colour, light } = face(card), one = lantern(shape, colour, light);
  const sag = (x) => n1(3 + 5 * (1 - ((x - 60) / 60) ** 2));
  return `<svg viewBox="0 0 120 80" aria-hidden="true" focusable="false"><path class="cord" d="M0 3Q60 13 120 3${AT[count].map((x) => `M${x} ${sag(x)}V${n1(38 + SHAPE[shape].top)}`).join('')}"/>
    ${AT[count].map((x) => `<g transform="translate(${x} 38)">${one}</g>`).join('')}</svg>`;
}

/** A player's lantern: one on the cord for each trio, and the ones that count down the start. */
export const lampSVG = () => `<svg viewBox="-19 -24 38 52" aria-hidden="true" focusable="false"><path class="wire" d="M0-24v4M0 19v5"/><path class="paper" d="${path(SHAPE.ball.paper)}"/><g class="fine">${SHAPE.ball.fine}</g>${FLAME}
  <g class="caps">${SHAPE.ball.caps}</g><circle class="bead" cy="25" r="3"/></svg>`;
