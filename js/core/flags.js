// Player flags: planted on boards (as small as 16 px) and used as emblems in menus.
// Every style has its own silhouette, so two players never have to rely on colour alone.

const LINE = '#12141c';   // outline: separates the flag from mid-grey tiles
const POLE = '#f7f1e3';   // pale pole: visible on dark tiles
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Colours come from other people's browsers and end up in markup: only plain hex passes. */
export const safeColor = (color, fallback = '#ff7a66') => (typeof color === 'string' && HEX.test(color) ? color.toLowerCase() : fallback);

/** Mixes a hex colour towards white (amount > 0) or black (amount < 0). */
function shade(hex, amount) {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
  const to = amount > 0 ? 255 : 0, k = Math.abs(amount);
  return '#' + [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(v + (to - v) * k).toString(16).padStart(2, '0'); }).join('');
}

const f1 = (n) => Math.round(n * 10) / 10;
const around = (n, r, cx, cy, turn = -90) => Array.from({ length: n }, (_, i) => {
  const a = (turn + i * 360 / n) * Math.PI / 180;
  return [f1(cx + r * Math.cos(a)), f1(cy + r * Math.sin(a))];
});
const starPath = (() => {
  const outer = around(5, 9.3, 14.4, 10), inner = around(5, 4.7, 14.4, 10, -54);
  return 'M' + outer.flatMap((p, i) => [p.join(' '), inner[i].join(' ')]).join('L') + 'Z';
})();
const petals = around(5, 4.5, 14.2, 8.9);
const dots = (list, r) => list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

// `line` is the outlined silhouette; `more` adds detail on top. c = colour, hi = lighter, lo = darker.
const STYLES = [
  ['pennant', 'Pennant', () => 'M5 2.6L22 8.8 5 15.4Z', (c, hi, lo) => `<path d="M6 9.4L19 9 6 14Z" fill="${lo}"/>`],
  ['swallowtail', 'Swallowtail', () => 'M5 3H22.4L17.6 9l4.8 6H5Z', (c, hi) => `<path d="M6 7.4H18l-1.2 1.6 1.2 1.6H6Z" fill="${hi}"/>`],
  ['banner', 'Banner', () => 'M5 3.4c3-1.8 5.6 1.2 8.7.3 2.7-.8 4.9-1.7 8-.3v11.8c-3.1-1.4-5.3-.5-8 .3-3.1.9-5.7-2.1-8.7-.3Z',
    (c, hi) => `<path d="M6 4.1c2.7-1 4.8.8 7.3.6v4.9H6zM13.3 9.6h7.5v4.5c-2.7-.9-4.9-.2-7.5.6z" fill="${hi}"/>`],
  ['skull', 'Skull', () => 'M14 1.8c-4.8 0-8.1 3.1-8.1 7.1 0 2.4 1 4.1 2.7 5.2v2.3c0 .7.5 1.2 1.2 1.2h8.4c.7 0 1.2-.5 1.2-1.2v-2.3c1.7-1.1 2.7-2.8 2.7-5.2 0-4-3.3-7.1-8.1-7.1Z',
    () => `<g fill="${LINE}"><ellipse cx="11" cy="9" rx="2.1" ry="2.4"/><ellipse cx="17" cy="9" rx="2.1" ry="2.4"/><path d="M14 11.6l1.1 2h-2.2z"/><path d="M11.7 15.3h1.2v2.3h-1.2zM15.1 15.3h1.2v2.3h-1.2z"/></g>`],
  ['star', 'Star', () => starPath, (c, hi) => `<path d="M14.4 3.8l1.9 4.4-1.9 1.8-1.9-1.8z" fill="${hi}"/>`],
  ['heart', 'Heart', () => 'M14 17.2C9 13.9 5.7 11 5.7 7.2c0-2.8 2-4.7 4.4-4.7 1.7 0 3.1.9 3.9 2.3.8-1.4 2.2-2.3 3.9-2.3 2.4 0 4.4 1.9 4.4 4.7 0 3.8-3.3 6.7-8.3 10Z',
    (c, hi) => `<path d="M8.1 7.6c0-1.5.9-2.5 2.1-2.6" fill="none" stroke="${hi}" stroke-width="1.7" stroke-linecap="round"/>`],
  ['bolt', 'Bolt', () => 'M11.6 1.6h8.8L17.6 6.8h5.2L9.6 19 12.2 11.8H6.9Z', (c, hi) => `<path d="M12.8 3.2h4.6L14.6 8.4h3.4l-4 3.7.8-1.9h-4.9z" fill="${hi}"/>`],
  ['flower', 'Flower', null, () => `<circle cx="14.2" cy="8.9" r="2.7" fill="#fff3c9" stroke="${LINE}" stroke-width="1.3"/>`],
  ['cat', 'Cat', () => 'M7.4 2.1l4.2 3c1.9-.6 4.2-.6 6.1 0l4.2-3c.5-.3 1.1 0 1.1.6v8.2c0 3.7-3.6 6.2-8.3 6.2s-8.4-2.5-8.4-6.2V2.7c0-.6.6-.9 1.1-.6Z',
    () => `<g fill="${LINE}"><ellipse cx="11.5" cy="9.7" rx="1.4" ry="1.9"/><ellipse cx="17.9" cy="9.7" rx="1.4" ry="1.9"/><path d="M13.5 12.4h2.4L14.7 14z"/></g>`],
  ['moon', 'Moon', () => 'M16.7 1.9A8 8 0 1 0 22 12.9 6.7 6.7 0 0 1 16.7 1.9Z', (c, hi) => `<circle cx="10" cy="8" r="1.3" fill="${hi}"/><circle cx="12.6" cy="12.7" r="1.7" fill="${hi}"/>`],
  ['crown', 'Crown', () => 'M7.1 16.3L6.5 5l4.4 4L14.7 2l3.8 7 4.4-4-.6 11.3Z', (c, hi, lo) => `<path d="M7.8 13.3h13.8l-.1 2.1H7.9z" fill="${lo}"/><circle cx="14.7" cy="10.4" r="1.4" fill="#fff3c9"/>`],
  ['koi', 'Koi', () => 'M5 3.3l4.8 3.4C11.6 4.5 14 3.2 16.7 3.2c3.2 0 5.5 2.5 6.1 5.8-.6 3.3-2.9 5.8-6.1 5.8-2.7 0-5.1-1.3-6.9-3.5L5 14.7Z',
    (c, hi) => `<path d="M13.2 5.2c1.7 2.3 1.7 5.3 0 7.6" fill="none" stroke="${hi}" stroke-width="1.7" stroke-linecap="round"/><circle cx="18.4" cy="7.7" r="1.35" fill="${LINE}"/>`],
];

/** What people can choose. */
export const FLAG_STYLES = STYLES.map(([id, name]) => ({ id, name }));

/** The sign of a bot, on no pole: nobody mistakes it for the flag of a person. */
const robot = (c, hi, lo) => `<g stroke="${LINE}" stroke-width="1.7" stroke-linejoin="round"><path d="M12 8V4.6" stroke-width="3.8" stroke-linecap="round"/><circle cx="12" cy="3.6" r="2.1" fill="${hi}"/>`
  + `<path d="M2.1 11.4h4v5.2h-4zM17.9 11.4h4v5.2h-4z" fill="${lo}"/><rect x="4.3" y="7.4" width="15.4" height="13.4" rx="3.6" fill="${c}"/></g>`
  + `<rect x="6.7" y="10.2" width="10.6" height="5.2" rx="2.6" fill="${LINE}"/><g fill="#fff3c9"><circle cx="9.5" cy="12.8" r="1.45"/><circle cx="14.5" cy="12.8" r="1.45"/></g>`
  + `<path d="M9.4 18h5.2" fill="none" stroke="${LINE}" stroke-width="1.5" stroke-linecap="round"/>`;

/** Trusted inline SVG for a flag. Give it a size with CSS. Unknown ids and bad colours fall back. */
export function flagSVG(id, color) {
  const c = safeColor(color), hi = shade(c, .5), lo = shade(c, -.28);
  const art = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="flag-art" aria-hidden="true" focusable="false">${inside}</svg>`;
  if (id === 'bot') return art(robot(c, hi, lo));
  const [, , line, more] = STYLES.find((s) => s[0] === id) ?? STYLES[0];
  const cloth = line
    ? `<path d="${line()}" fill="${c}" stroke="${LINE}" stroke-width="1.7" stroke-linejoin="round"/>`
    : `<g fill="${LINE}">${dots(petals, 4.3)}</g><g fill="${c}">${dots(petals, 3.45)}</g>`;
  const pole = 'M4.2 2.2V21.4M2.2 21.4H6.4';
  return art(`${cloth}${more(c, hi, lo)}<path d="${pole}" fill="none" stroke="${LINE}" stroke-width="3.9" stroke-linecap="round"/>`
    + `<path d="${pole}" fill="none" stroke="${POLE}" stroke-width="1.7" stroke-linecap="round"/>`);
}
