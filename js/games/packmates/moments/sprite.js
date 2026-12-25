// Two kinds of sheets that only the moments need. Everything else about them (what a sheet is, `pad`, `px`) is in art/picture.js.
import { picture } from '../art/picture.js';

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** A land or a wave, already in its place on the page: `w` and `h` as they are seen, `dots` pixels for each. `from`, `to`: only this part of its width is ever seen. */
export async function backdrop(svg, { w, h, dots = 1, from = 0, to = w, cls = '', ...at }) {
  const img = await picture(svg, w * dots, h * dots), c = sheet((to - from) * dots, h * dots);
  c.getContext('2d').drawImage(img, -from * dots, 0, w * dots, h * dots);
  c.className = `pmm-sheet ${cls}`;
  Object.assign(c.style, { width: `${to - from}px`, height: `${h}px`, ...at });
  return c;
}

/** Nothing but its eyes, and they glow. */
export async function glance(svg, px, pad, color, flip = false) {
  const only = svg.replace(/^\s*<svg[^>]*>/, (tag) => `${tag}<style>*{visibility:hidden}[data-part="eyes"],[data-part="eyes"] *{visibility:visible}</style>`);
  const img = await picture(only, px * (1 + 2 * pad), px * (1 + 2 * pad), pad), c = sheet(img.width, img.height), g = c.getContext('2d');
  if (flip) { g.translate(c.width, 0); g.scale(-1, 1); }
  g.shadowColor = color;
  for (const far of [0.075, 0.045, 0.02]) { g.shadowBlur = px * far; g.drawImage(img, 0, 0, c.width, c.height); }
  return c;
}
