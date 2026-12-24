// Shared signs for the "How to play" pictures, so that every guide reads alike. Everything returns SVG markup for a 480 × 270 picture.
const AMBER = '#ffc65c', DARK = '#12141f', PAPER = '#f4ead6', GOOD = '#7ddc8f', BAD = '#ff6b5e';
const n = (v) => Math.round(v * 10) / 10;
const plain = (text) => String(text).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** One line drawn twice: a dark rim below, the colour on top. It stays readable on anything. */
const twice = (d, color, width) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${DARK}" stroke-width="${width + 6}"/><path d="${d}" stroke="${color}" stroke-width="${width}"/></g>`;

/** The whole picture. */
export const picture = (body, back = '#171a28') => `<svg viewBox="0 0 480 270" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="480" height="270" fill="${back}"/>${body}</svg>`;

/** From → to. `bend` lifts the middle off the straight line: .2 is a gentle curve, a negative number curves the other way. */
export function arrow(x1, y1, x2, y2, { bend = 0, color = AMBER } = {}) {
  const mx = (x1 + x2) / 2 + (y2 - y1) * bend, my = (y1 + y2) / 2 - (x2 - x1) * bend;
  const a = Math.atan2(y2 - my, x2 - mx), barb = (t) => `${n(x2 + Math.cos(a + t) * 17)} ${n(y2 + Math.sin(a + t) * 17)}`;
  return twice(`M${n(x1)} ${n(y1)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}M${barb(2.5)}L${n(x2)} ${n(y2)}L${barb(-2.5)}`, color, 6);
}

/** "This one": a ring around a point, or a frame around a box. */
export const ring = (x, y, r, color = AMBER) => twice(`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`, color, 5);
export const frame = (x, y, w, h, color = AMBER, r = 10) => twice(`M${n(x + r)} ${n(y)}h${n(w - 2 * r)}q${r} 0 ${r} ${r}v${n(h - 2 * r)}q0 ${r} ${-r} ${r}h${n(2 * r - w)}q${-r} 0 ${-r} ${-r}v${n(2 * r - h)}q0 ${-r} ${r} ${-r}Z`, color, 5);

/** Click here: the tip of the pointer is at x, y. */
export const pointer = (x, y) => `<path transform="translate(${n(x)} ${n(y)})" d="M0 0V36L9 28L15.500 42L23 38.600L16.600 25H28Z" fill="#fff" stroke="${DARK}" stroke-width="3.500" stroke-linejoin="round"/>`;

/** Right and wrong. */
export const tick = (x, y, s = 1) => twice(`M${n(x - 13 * s)} ${n(y + 1 * s)}L${n(x - 4 * s)} ${n(y + 10 * s)}L${n(x + 14 * s)} ${n(y - 11 * s)}`, GOOD, 7 * s);
export const cross = (x, y, s = 1) => twice(`M${n(x - 11 * s)} ${n(y - 11 * s)}L${n(x + 11 * s)} ${n(y + 11 * s)}M${n(x + 11 * s)} ${n(y - 11 * s)}L${n(x - 11 * s)} ${n(y + 11 * s)}`, BAD, 7 * s);

/** A number or a word or two, centred on x. Never below 18 units: a phone shows the picture about 320 px wide. */
export const label = (x, y, text, { size = 20, color = PAPER, anchor = 'middle' } = {}) => `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="${Math.max(18, size)}" font-weight="700" fill="${color}" stroke="${DARK}" stroke-width="5" stroke-linejoin="round" paint-order="stroke" style="font-family:var(--font-display, system-ui)">${plain(text)}</text>`;
