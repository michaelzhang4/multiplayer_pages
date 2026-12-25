// The counter of my shop: planks with a lighter front edge, a cloth that hangs over it, and a few things of the land at its ends. It is drawn to measure for
// the room it has, so nothing is ever stretched. All of it stays in the middle tones: the pets on it are what one looks at.
const LOOK = {
  sea: { wood: ['#a2714c', '#96673f', '#ab7a53'], edge: '#d8ab7b', lip: '#7b4f35', cloth: ['#3f8f98', '#4a9ba3'], hem: '#f3e4c4', seam: '#2c6f79' },
  volcano: { wood: ['#7f5148', '#734740', '#8a5a4f'], edge: '#bb8068', lip: '#57322f', cloth: ['#93404a', '#9f4b52'], hem: '#f4b660', seam: '#6f2c38' },
  sky: { wood: ['#9a86a8', '#8e7a9e', '#a590b3'], edge: '#d9cbe6', lip: '#6c5a80', cloth: ['#6f8bcb', '#7b97d6'], hem: '#ffffff', seam: '#5570ae' },
};
const INK = '#1b1636';

/** Always the same picture for the same size: a small generator instead of Math.random. */
const chances = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const f = (n) => Number(n.toFixed(1));

/** Things of the land, each drawn around 0/0 on the ground, about 40 units high. */
const shell = (a, b) => `<path d="M-19 0C-23-17-12-31 0-31S23-17 19 0Q9 5 0 5T-19 0z" fill="${a}" stroke="${INK}" stroke-width="3"/><path d="M-11 0C-13-12-9-22-5-27M0 1V-28M11 0C13-12 9-22 5-27" fill="none" stroke="${b}" stroke-width="2.600" stroke-linecap="round"/>`;
const star = '<path d="M0-30l7.500 16.500 18 .5-13.500 11.500 5 17.500L0 6.500-17 16l5-17.500L-25.500-13l18-.5z" fill="#ff9d6b" stroke="#1b1636" stroke-width="3" stroke-linejoin="round"/><path d="M0-19V-4M-13-8l9 5M13-8l-9 5M-8 6l5-7M8 6 3-1" stroke="#ffd0a8" stroke-width="2.600" stroke-linecap="round"/>';
const weed = '<path d="M-4 2C-14-12 2-20-6-36M5 2C-3-10 13-17 6-30" fill="none" stroke="#1b1636" stroke-width="9" stroke-linecap="round"/><path d="M-4 2C-14-12 2-20-6-36M5 2C-3-10 13-17 6-30" fill="none" stroke="#5fbf7f" stroke-width="4.500" stroke-linecap="round"/>';
const lamp = (u) => `<circle cy="-20" r="40" fill="url(#${u}-g)"/><path d="M-13 0h26l-4-7H-9z" fill="#5d3a46" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-12-8C-17-22-9-37 0-37S17-22 12-8z" fill="#ff8a45" stroke="${INK}" stroke-width="3"/><path d="M-5-10c-4-9 1-13 2-20 5 5 9 13 4 20z" fill="#ffe08a"/>`;
const ember = `<path d="M-17 1l4-15 11-7 13 5 7 13-6 8H-12z" fill="#4a2f3c" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-9-8l7 4 4 8M4-14l1 7 8 4" fill="none" stroke="#ff8a45" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
const puff = '<path d="M-34 2a13 13 0 0 1-2-25 18 18 0 0 1 33-11 15 15 0 0 1 26 6A15 15 0 0 1 30 2z" fill="#f6f8ff" stroke="#1b1636" stroke-width="3"/><path d="M-31-5a40 14 0 0 0 58-1" fill="none" stroke="#cfdcf7" stroke-width="4" stroke-linecap="round"/>';
const spark = '<path d="M0-24q2.500 9.500 12 12Q2.500-9.500 0 0-2.500-9.500-12-12-2.500-14.500 0-24z" fill="#ffe08a" stroke="#1b1636" stroke-width="2.600" stroke-linejoin="round"/>';

/** What lies at the two ends: [what, where from the end in parts of the height, how far up, how large, turned]. Where the goods need all the room, only the first on each side, small and at the very front. */
const ENDS = {
  sea: () => [[[shell('#ffc9b0', '#e88f7c'), 0.3, 0.06, 0.8, -12], [weed, 0.16, 0.3, 1, -6]], [[star, 0.24, 0.12, 0.8, 14], [shell('#f7e6c8', '#cfa97c'), 0.5, 0.02, 0.55, 8]]],
  volcano: (u) => [[[lamp(u), 0.2, 0.16, 0.95, 0]], [[ember, 0.22, 0.06, 0.85, 0], [ember, 0.5, 0.02, 0.5, 40]]],
  sky: () => [[[puff, 0.18, 0.02, 0.95, 0], [spark, 0.52, 0.5, 0.6, 0]], [[puff, 0.14, 0, 1.1, 0], [spark, 0.5, 0.56, 0.75, 0]]],
};

/**
 * @param {object} o
 * @param {string} o.region
 * @param {number} o.w  in px, like o.h
 * @param {string} o.u  for ids inside
 * @param {number} [o.left]   so much room at the left and at the right end belongs to buttons: the cloth and the things of the land stay between them
 * @param {number} [o.right]
 */
export function counter({ region, w, h, u, left = 0, right = 0 }) {
  const c = LOOK[region] ?? LOOK.sea, rng = chances(11), column = h > w, edge = Math.max(9, Math.min(17, h * 0.1)), top = h - edge, rows = column ? Math.max(5, Math.round(top / 44)) : top > 120 ? 4 : 3, high = top / rows, out = [];

  // The planks, seen from above, each a little different. The one in front is the widest
  let y = 0;
  for (let i = 0; i < rows; i++) {
    const tall = i === rows - 1 ? top - y : high * (0.9 + 0.05 * i), color = c.wood[i % 3], joint = w * (0.2 + 0.6 * rng());
    out.push(`<path d="M0 ${f(y)}H${w}V${f(y + tall)}H0z" fill="${color}"/>`, `<path d="M0 ${f(y + 1)}H${w}" stroke="#fff" stroke-opacity=".13" stroke-width="2"/>`, `<path d="M0 ${f(y)}H${w}M${f(joint)} ${f(y)}V${f(y + tall)}" stroke="${INK}" stroke-opacity=".34" stroke-width="2"/>`);
    for (let k = 0; k < Math.max(2, w / 260); k++) { const x = rng() * w, long = 30 + rng() * 90, at = y + tall * (0.3 + 0.45 * rng()); out.push(`<path d="M${f(x)} ${f(at)}q${f(long / 2)} ${f(rng() * 5 - 2.5)} ${f(long)} 0" stroke="${INK}" stroke-opacity=".12" stroke-width="2" fill="none" stroke-linecap="round"/>`); }
    y += tall;
  }
  out.push(`<path d="M0 0H${w}V${f(Math.min(16, h * 0.12))}H0z" fill="url(#${u}-s)"/>`); // in the shade of whoever stands behind it

  // The front edge catches the light
  const front = `<path d="M0 ${f(top)}H${w}V${h}H0z" fill="${c.edge}"/><path d="M0 ${f(top + 1.5)}H${w}" stroke="#fff" stroke-opacity=".55" stroke-width="3"/><path d="M0 ${f(h - 1.5)}H${w}" stroke="${c.lip}" stroke-width="3"/>`;

  // The cloth: quiet stripes from the back to the front, over the edge, with a hem in waves
  const a = left + (column ? 8 : Math.max(10, (w - left - right) * 0.045)), b = w - right - (column ? 8 : Math.max(10, (w - left - right) * 0.045)), wide = b - a, n = Math.max(6, Math.round(wide / (column ? 26 : 34))), step = wide / n, slant = column ? 0 : Math.min(12, h * 0.08), hem = h - edge * 0.42, back = column ? 5 : top * 0.06;
  const at = (x, t) => f(x + (0.5 - (x - a) / wide) * 2 * slant * (1 - t)); // farther away it is narrower
  const waves = Array.from({ length: n }, (_, i) => { const x = b - i * step; return `Q${f(x - step / 2)} ${f(hem + edge * 0.62)} ${f(x - step)} ${f(hem - 2)}`; }).join('');
  const outline = `M${at(a, 0)} ${f(back)}H${at(b, 0)}L${f(b)} ${f(top)}V${f(hem - 2)}${waves}V${f(top)}z`, stripes = Array.from({ length: Math.ceil(n / 2) }, (_, i) => { const x = a + i * 2 * step, z = Math.min(b, x + step); return `M${at(x, 0)} ${f(back)}H${at(z, 0)}L${f(z)} ${f(top)}V${f(h)}H${f(x)}V${f(top)}z`; }).join('');
  const cloth = `<clipPath id="${u}-c"><path d="${outline}"/></clipPath><path d="${outline}" transform="translate(0 3)" fill="${INK}" opacity=".3"/><g clip-path="url(#${u}-c)"><path d="${outline}" fill="${c.cloth[0]}"/><path d="${stripes}" fill="${c.cloth[1]}"/><path d="M0 ${f(top)}H${w}V${h + 4}H0z" fill="${INK}" opacity=".16"/><path d="M0 ${f(top)}H${w}" stroke="#fff" stroke-opacity=".28" stroke-width="2.500"/></g>`
    + `<path d="M${f(b)} ${f(hem - 2)}${waves}" fill="none" stroke="${c.hem}" stroke-width="3" stroke-linejoin="round"/><path d="${outline}" fill="none" stroke="${c.seam}" stroke-opacity=".55" stroke-width="1.500"/>`;

  // What the land has put there, small and at the very ends
  const few = !left && !right, unit = few ? 62 : Math.min(h, 150), size = unit / 118, things = ENDS[region] ?? ENDS.sea;
  const ends = things(u).map((list, side) => list.slice(0, few ? 1 : 2).map(([what, from, up, big, turn]) => `<g transform="translate(${f(side ? w - right - from * unit * 0.62 : left + from * unit * 0.62)} ${f(few ? h - 4 : top - 5 - up * unit)}) rotate(${turn}) scale(${(size * big).toFixed(2)})"><ellipse cy="3" rx="22" ry="6" fill="${INK}" opacity=".3"/>${what}</g>`).reverse().join('')).join('');

  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><defs><linearGradient id="${u}-s" x2="0" y2="1"><stop stop-color="${INK}" stop-opacity=".45"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/></linearGradient><radialGradient id="${u}-g"><stop stop-color="#ffb35c" stop-opacity=".75"/><stop offset="1" stop-color="#ff7a3c" stop-opacity="0"/></radialGradient></defs>${out.join('')}${front}${cloth}${ends}</svg>`;
}
