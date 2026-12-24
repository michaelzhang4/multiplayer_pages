// All Metal Market artwork, drawn in code: trusted static markup, no files. One hidden sheet of symbols and gradients is
// put on the page once and every picture on the table only refers to it.
//
// Metals are hard: six cast pieces, each with its own outline, facets, thickness and a light burning inside.
//   copper coil, cobalt hexagon, titanium delta, silver moon, gold bar, iridium stepped crystal
// Jellyfish are soft: a bell and its arms, two layers that move apart from each other when it swims.
import { createRng } from '../../core/rng.js';
import { METALS } from './logic.js';

export const SIGN = { copper: 'Cu', cobalt: 'Co', titanium: 'Ti', silver: 'Ag', gold: 'Au', iridium: 'Ir' };

// hot: the light inside, light/base/dark: facets towards and away from the lamp, deep: the shaded side, glow: the light it sheds
export const TONE = {
  copper: { hot: '#fff1dd', light: '#ffc096', base: '#ee7a3a', dark: '#ab451c', deep: '#4f1a0b', glow: '#ff8a48' },
  cobalt: { hot: '#e8f0ff', light: '#a3c1ff', base: '#3f71f6', dark: '#1f41c4', deep: '#0c1b63', glow: '#4a82ff' },
  titanium: { hot: '#eafffb', light: '#a2f7e7', base: '#27c6b0', dark: '#0f827a', deep: '#063e40', glow: '#33dfc7' },
  silver: { hot: '#ffffff', light: '#f4f8fc', base: '#b7c6d5', dark: '#7689a0', deep: '#2c3a4c', glow: '#cfe1f3' },
  gold: { hot: '#fffce6', light: '#ffe79a', base: '#f8bc2b', dark: '#bd7a08', deep: '#583503', glow: '#ffc935' },
  iridium: { hot: '#ffffff', light: '#ffd0ee', base: '#f277cd', dark: '#8f45c6', deep: '#36165f', glow: '#ff84da' },
};

const n1 = (n) => Math.round(n * 10) / 10;
const at = ([x, y]) => `${n1(x)} ${n1(y)}`;
const path = (points) => `M${points.map(at).join('L')}Z`;
const shift = (points, dy) => points.map(([x, y]) => [x, y + dy]);
const shrink = (points, by, [cx, cy]) => points.map(([x, y]) => [cx + (x - cx) * by, cy + (y - cy) * by]);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;

const fill = (d, color, more = '') => `<path d="${d}" fill="${color}"${more}/>`;
const facet = (points, color) => fill(path(points), color, ` stroke="${color}" stroke-width=".5" stroke-linejoin="round"`);
const line = (d, color, width, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;

const stops = (list) => list.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}"${opacity === 1 ? '' : ` stop-opacity="${opacity}"`}/>`).join('');
const radial = (id, list, more = '') => `<radialGradient id="mm-${id}"${more}>${stops(list)}</radialGradient>`;
const linear = (id, list, [x1, y1, x2, y2] = [0, 0, 0, 1]) => `<linearGradient id="mm-${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;

/** Colour of a facet that faces (nx, ny). The lamp hangs up and to the left. */
function lit(metal, nx, ny) {
  const { light, base, dark } = TONE[metal], d = -(nx * 0.48 + ny * 0.88) / Math.hypot(nx, ny);
  return d > 0 ? mix(base, light, d) : mix(base, dark, -d);
}

/** A cast piece with straight edges, points clockwise: shaded sides below, a ring of facets, and a face lit from inside. */
function cast(metal, outline, { depth, inset, centre, face = '' }) {
  const { deep, dark, glow, hot } = TONE[metal], inner = shrink(outline, inset, centre), next = (i) => (i + 1) % outline.length;
  const normal = (i) => [outline[next(i)][1] - outline[i][1], outline[i][0] - outline[next(i)][0]];
  let sides = '', edge = '', ring = '';
  outline.forEach((p, i) => {
    const [nx, ny] = normal(i), q = outline[next(i)];
    if (ny > 0.01) {
      sides += facet([p, q, ...shift([q, p], depth)], mix(deep, dark, 0.42 - (nx / Math.hypot(nx, ny)) * 0.34));
      edge += `M${at([p[0], p[1] + depth])}L${at([q[0], q[1] + depth])}`;
    }
    ring += facet([p, q, inner[next(i)], inner[i]], lit(metal, nx, ny));
  });
  const top = outline.flatMap((p, i) => (normal(i)[1] < -0.01 ? [`M${at(p)}L${at(outline[next(i)])}`] : [])).join('');
  return `${sides}${line(edge, glow, 1.1, ' opacity=".55"')}${ring}${fill(path(inner), `url(#mm-${metal}-face)`)}${face}${line(path(inner), hot, 0.9, ' opacity=".6"')}${line(top, hot, 1.5, ' opacity=".9"')}`;
}

// ---------------------------------------------------------------- the six metals, each in a box from -50 to 50

const CAST = {
  copper() {
    // A spun ring: light runs around it in two sweeps, fine grooves follow the turn, and the fire sits in the hole.
    const { deep, dark, base, hot, light, glow } = TONE.copper, cy = -5, parts = 72, X = 38, Y = 34;
    const on = (a, k) => [Math.cos(a) * X * k, cy + Math.sin(a) * Y * k], turn = (Math.PI * 2) / parts;
    const band = (from, to, color) => Array.from({ length: parts }, (_, i) => { const a = i * turn, b = a + turn * 1.08; return fill(path([on(a, from), on(b, from), on(b, to), on(a, to)]), color(a + turn / 2)); }).join('');
    const sweep = (a) => { const v = 0.36 + 0.7 * Math.max(0, Math.cos(a + 2.2)) ** 5 + 0.42 * Math.max(0, Math.cos(a - 0.95)) ** 5 - 0.3 * Math.max(0, Math.cos(a - 2.6)) ** 3 - 0.3 * Math.max(0, Math.cos(a + 0.6)) ** 3; return v > 0.5 ? mix(base, light, Math.min(1, (v - 0.5) * 1.9)) : mix(dark, base, Math.max(0, v * 2)); };
    const hoop = (k, more) => `<ellipse cy="${cy}" rx="${n1(X * k)}" ry="${n1(Y * k)}" fill="none" ${more}/>`;
    const wall = Array.from({ length: 11 }, (_, i) => `<ellipse cy="${cy + 11 - i}" rx="${X}" ry="${Y}"/>`).join('');
    return `<g fill="${mix(deep, dark, 0.35)}">${wall}</g>${line(`M${-X + 2} ${cy + 18}A${X} ${Y} 0 0 0 ${X - 2} ${cy + 18}`, glow, 1.1, ' opacity=".6"')}`
      + band(1, 0.87, (a) => lit('copper', Math.cos(a), Math.sin(a))) + band(0.87, 0.5, sweep) + band(0.5, 0.4, (a) => lit('copper', -Math.cos(a), -Math.sin(a)))
      + [0.79, 0.7, 0.61].map((k) => hoop(k, `stroke="${deep}" stroke-width=".9" opacity=".4"`) + hoop(k - 0.017, `stroke="${hot}" stroke-width=".6" opacity=".4"`)).join('')
      + hoop(0.87, `stroke="${hot}" stroke-width=".8" opacity=".5"`) + `<ellipse cy="${cy}" rx="${n1(X * 0.4)}" ry="${n1(Y * 0.4)}" fill="url(#mm-copper-heart)"/>`
      + line(`M${at(on(3.35, 0.99))}A${X} ${Y} 0 0 1 ${at(on(5.6, 0.99))}`, hot, 1.6, ' opacity=".95"');
  },
  cobalt() {
    const r = 37, q = 0.9, cy = -6, points = [240, 300, 0, 60, 120, 180].map((d) => [Math.cos((d * Math.PI) / 180) * r, cy + Math.sin((d * Math.PI) / 180) * r * q]);
    const cut = shrink(points, 0.34, [0, cy]);
    return cast('cobalt', points, { depth: 13, inset: 0.66, centre: [0, cy], face: line(path(cut), '#fff', 1.3, ' opacity=".75"') + points.map((p, i) => line(`M${at(cut[i])}L${at(shrink([p], 0.66, [0, cy])[0])}`, '#fff', 0.8, ' opacity=".28"')).join('') });
  },
  titanium() {
    const corner = [[0, -38], [40, 24], [-40, 24]], c = 0.13, points = [];
    corner.forEach((p, i) => { const before = corner[(i + 2) % 3], after = corner[(i + 1) % 3]; points.push(p.map((v, k) => v + (before[k] - v) * c), p.map((v, k) => v + (after[k] - v) * c)); });
    const centre = [0, 5.5], heart = shrink(corner, 0.24, centre), rim = shrink(corner, 0.55, centre), shade = ['#fff', TONE.titanium.base, TONE.titanium.dark], strength = [0.42, 0.35, 0.4];
    const well = [2, 0, 1].map((i, k) => fill(path([rim[i], rim[(i + 1) % 3], heart[(i + 1) % 3], heart[i]]), shade[k], ` opacity="${strength[k]}"`)).join('');
    return cast('titanium', points, { depth: 12, inset: 0.62, centre, face: well + fill(path(heart), '#fff', ' opacity=".92"') });
  },
  silver() {
    // A moon with a ridge along its middle: the outer slope looks up to the lamp, the inner one away from it.
    const R = 36, r = 26.5, c = [-1, -4], cut = [13, -13], [dx, dy] = [cut[0] - c[0], cut[1] - c[1]], d = Math.hypot(dx, dy), a = (d * d + R * R - r * r) / (2 * d), h = Math.sqrt(R * R - a * a);
    const u = [dx / d, dy / d], tip = (s) => [c[0] + u[0] * a - s * u[1] * h, c[1] + u[1] * a + s * u[0] * h], p = tip(1), q = tip(-1), mid = Math.hypot(a - d * 0.46, h);
    const moon = `M${at(p)}A${R} ${R} 0 1 1 ${at(q)}A${r} ${r} 0 1 0 ${at(p)}Z`, slope = `M${at(p)}A${R} ${R} 0 1 1 ${at(q)}A${n1(mid)} ${n1(mid)} 0 1 0 ${at(p)}Z`;
    const { deep, hot, glow } = TONE.silver, down = (y, color) => `<g transform="translate(0 ${y})">${fill(moon, color)}</g>`;
    const wall = Array.from({ length: 22 }, (_, i) => down(11 - i / 2, i > 13 ? '#50637a' : mix(deep, '#50637a', i / 18))).join('');
    return `${wall}${line(`M-32 17A${R} ${R} 0 0 0 28 24`, glow, 1.1, ' opacity=".6"')}${fill(moon, 'url(#mm-silver-inner)')}${fill(slope, 'url(#mm-silver-face)')}`
      + `${line(`M${at(p)}A${n1(mid)} ${n1(mid)} 0 1 1 ${at(q)}`, hot, 1.2, ' opacity=".9"')}<ellipse cx="-20" cy="3" rx="15" ry="25" fill="url(#mm-silver-core)" transform="rotate(-24 -20 3)"/>${line(`M-27 -28A${R} ${R} 0 0 0 -36 1`, '#fff', 1.8)}`;
  },
  gold() {
    // The classic bar, seen a little from above, with a stamped panel that glows.
    const { light, base, dark, deep, hot, glow } = TONE.gold, t = [[-21, -26], [21, -26], [30, -10], [-30, -10]], f = [[-30, -10], [30, -10], [41, 26], [-41, 26]], s = [[-22.5, -3.5], [22.5, -3.5], [28.5, 18], [-28.5, 18]];
    return `${fill(path([[-41, 26], [41, 26], [39, 30], [-39, 30]]), deep)}${facet(t, light)}${fill(path(t), 'url(#mm-gold-top)')}${facet(f, base)}`
      + `${facet([f[0], s[0], s[3], f[3]], mix(base, light, 0.55))}${facet([s[1], f[1], f[2], s[2]], mix(base, dark, 0.75))}${facet([s[3], s[2], f[2], f[3]], dark)}${facet([f[0], f[1], s[1], s[0]], mix(base, light, 0.3))}`
      + `${fill(path(s), 'url(#mm-gold-face)')}${line(path(s), hot, 0.9, ' opacity=".65"')}${line('M-30 -10H30', hot, 2)}${line('M-21 -26H21', hot, 1.2, ' opacity=".85"')}${line('M-39 30H39', glow, 1.1, ' opacity=".55"')}`;
  },
  iridium() {
    // Grown rather than cast: steps that sink towards a white heart, every side in another colour of the rainbow.
    const cy = -5, w = 39, h = 36, corner = (k) => [[0, cy - h * k], [w * k, cy], [0, cy + h * k], [-w * k, cy]], depth = 11;
    const steps = [[1, ['#c9a4ff', '#7f5cf0', '#b03fc4', '#ff9fd8']], [0.78, ['#8fd0ff', '#5d8bff', '#8a55ea', '#ff7cc4']], [0.57, ['#a8ffe9', '#63d9f5', '#6f8dff', '#f59bf0']], [0.37, ['#fff3b8', '#b6ffd8', '#86d8ff', '#ffc2ea']]];
    const [, e, s, o] = corner(1);
    let out = facet([o, s, ...shift([s, o], depth)], '#54207e') + facet([e, s, ...shift([s, e], depth)], '#2b124f') + line(`M${at(shift([o], depth)[0])}L${at(shift([s], depth)[0])}L${at(shift([e], depth)[0])}`, TONE.iridium.glow, 1.1, ' opacity=".55"');
    steps.forEach(([k, shade], i) => {
      const a = corner(k), b = corner(steps[i + 1]?.[0] ?? 0.18);
      shade.forEach((color, j) => { out += facet([a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]], color); });
      out += line(`M${at(a[3])}L${at(a[0])}L${at(a[1])}`, '#fff', i ? 0.9 : 1.6, ` opacity="${i ? 0.55 : 0.95}"`);
    });
    return `${out}${fill(path(corner(0.18)), '#fff')}<circle cy="${cy}" r="20" fill="url(#mm-iridium-core)"/>`;
  },
};

// ---------------------------------------------------------------- jellyfish, in a box of 100 by 130

const BELL = 'M-35 4C-37 -27 -20 -46 0 -46C20 -46 37 -27 35 4C31 10 26 10 21.500 5C17 11 11 11 7 5.500C3 11 -3 11 -7 5.500C-11 11 -17 11 -21.500 5C-26 10 -31 10 -35 4Z';
const bell = () => `<ellipse cy="-14" rx="49" ry="46" fill="url(#mm-jelly-aura)"/><path d="${BELL}" fill="url(#mm-jelly-bell)"/>`
  + '<path d="M-24 1C-25 -20 -14 -32 0 -32C14 -32 25 -20 24 1C16 6 -16 6 -24 1Z" fill="url(#mm-jelly-heart)"/>'
  + ['M0-44V3', 'M-9-43C-17-32-19-14-18 4', 'M9-43C17-32 19-14 18 4', 'M-17-39C-28-28-31-12-30 3', 'M17-39C28-28 31-12 30 3'].map((d) => line(d, '#fff', 0.8, ' opacity=".3"')).join('')
  + [-46, 46, -16, 16].map((d) => `<path d="M0 0C-7 -7 -6 -19 0 -24C6 -19 7 -7 0 0Z" fill="url(#mm-jelly-petal)" transform="rotate(${d})"/>`).join('')
  + `${line('M-35 4C-37 -27 -20 -46 0 -46C20 -46 37 -27 35 4', '#fff', 1.3, ' opacity=".75"')}${line('M-26-20C-22-32-14-38-6-40', '#fff', 3, ' opacity=".8"')}`
  + line('M35 4C31 10 26 10 21.500 5C17 11 11 11 7 5.500C3 11 -3 11 -7 5.500C-11 11 -17 11 -21.500 5C-26 10 -31 10 -35 4', '#e9ddff', 1.4, ' opacity=".85"');
/** A ribbon that waves and thins out on its way down. */
function ribbon(x, length, width, sway, phase, drift) {
  const left = [], right = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, cx = x + drift * t * t + Math.sin(t * 7.5 + phase) * sway * (0.25 + t), w = width * (1 - t) ** 0.75 * (0.75 + 0.35 * Math.sin(t * 19 + phase * 2));
    left.push([cx - w, 3 + t * length]); right.unshift([cx + w, 3 + t * length]);
  }
  return path([...left, ...right]);
}
const arms = () => [[-31, 52, 4, 1, 4], [-25, 66, 4.5, 2.4, 7], [-18, 58, 3.5, 4, 3], [18, 62, 4, 0.4, 8], [25, 70, 4.5, 3.2, 5], [31, 50, 4, 5, 9]].map(([x, l, s, p, d]) => fill(ribbon(x, l, 0.85, s, p, d), 'url(#mm-jelly-thread)')).join('')
  + [[-9, 70, 5.2, 4.5, 0.6, 2], [9, 64, 4.8, 4.5, 2.9, 7], [-3, 78, 4.6, 5.5, 4.6, 6], [4, 56, 5.4, 3.5, 1.7, 3]].map((a) => fill(ribbon(...a), 'url(#mm-jelly-arm)')).join('');

// ---------------------------------------------------------------- the sheet

function gradients() {
  let out = '';
  for (const m of METALS) {
    const { hot, light, base, dark } = TONE[m];
    out += radial(`${m}-face`, [[0, hot], [0.3, mix(hot, light, 0.6)], [0.62, base], [1, dark]], ' cx=".5" cy=".52" r=".62"');
    out += radial(`${m}-core`, [[0, '#fff', 0.95], [0.4, hot, 0.55], [1, light, 0]]);
  }
  return out
    + radial('copper-heart', [[0, '#fffaf0'], [0.35, '#ffd9ab'], [0.75, '#ff8d45'], [1, '#c74b16']])
    + linear('silver-inner', [[0, '#7489a0'], [0.4, '#9fb3c7'], [1, '#f2f8fd']], [0, 0.1, 0.7, 1])
    + linear('gold-top', [[0, '#d99a16', 0.75], [1, '#fff3b5', 0.2]])
    + radial('jelly-aura', [[0, '#c5b2ff', 0.55], [0.5, '#a996ff', 0.22], [1, '#8f86ff', 0]])
    + radial('jelly-bell', [[0, '#f3ecff', 0.72], [0.45, '#c3b0ff', 0.6], [0.8, '#9486f6', 0.62], [1, '#d9ccff', 0.85]], ' cx=".5" cy=".62" r=".66"')
    + radial('jelly-heart', [[0, '#fffaf0', 0.95], [0.4, '#ffe3f2', 0.6], [1, '#c9b6ff', 0.05]], ' cx=".5" cy=".6" r=".6"')
    + radial('pearl', [[0, '#ffffff'], [0.3, '#d9f3ff'], [0.7, '#7fb6cd'], [1, '#2b5a70']], ' cx=".38" cy=".34" r=".72"')
    + linear('shell-fill', [[0, '#8fd6ee', 0.3], [1, '#8fd6ee', 0.06]])
    + radial('bubble', [[0, '#0d2d40', 0.5], [0.62, '#5fb9d8', 0.16], [1, '#bdeeff', 0.5]])
    + radial('jelly-petal', [[0, '#fffdf4', 1], [0.6, '#ffe9f4', 0.62], [1, '#e8dbff', 0.12]], ' cx=".5" cy=".75" r=".8"')
    + linear('jelly-arm', [[0, '#f6eeff', 0.9], [0.5, '#c9b6ff', 0.6], [1, '#a598ff', 0]])
    + '<linearGradient id="mm-jelly-thread" gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="80"><stop offset="0" stop-color="#e4d9ff" stop-opacity=".8"/><stop offset="1" stop-color="#a598ff" stop-opacity="0"/></linearGradient>';
}

const symbol = (id) => {
  const [draw, height] = { bell: [bell, 130], arms: [arms, 130], shell: [shell, 100] }[id] ?? [CAST[id], 100];
  return `<symbol id="mm-${id}" viewBox="-50 -50 100 ${height}" overflow="visible">${draw()}</symbol>`;
};
/** The gradients and these symbols. The table puts all of them on the page once, a picture in the guide brings its own. */
export const definitions = (ids = [...METALS, 'bell', 'arms', 'shell']) => `<defs>${gradients()}${ids.map(symbol).join('')}</defs>`;
export const sheetSVG = () => `<svg class="mm-sheet" width="0" height="0" aria-hidden="true">${definitions()}</svg>`;

// ---------------------------------------------------------------- the city on the sea floor

/** Towers and glass domes behind the price columns, 1600 wide. The same city every time, painted once and then left alone. */
export function citySVG() {
  const rng = createRng('the city on the sea floor'), W = 1600, H = 260, between = (a, b) => a + rng.next() * (b - a);
  const lights = (x, y, w, h, dense) => {
    let out = '';
    for (let r = y + 9; r < y + h - 6; r += 8) for (let c = x + 6; c < x + w - 3; c += 7) if (rng.next() < dense) out += `<circle cx="${n1(c)}" cy="${n1(r)}" r="${rng.next() < 0.2 ? 1.5 : 1.05}" fill="${rng.next() < 0.3 ? '#ffd9a3' : '#9fe3f2'}" opacity="${n1(between(0.25, 0.85))}"/>`;
    return out;
  };
  const tower = (x, w, h, color, dense) => `<path d="M${n1(x)} ${H}V${n1(H - h + w / 2)}a${n1(w / 2)} ${n1(w / 2)} 0 0 1 ${n1(w)} 0V${H}Z" fill="${color}"/>${lights(x, H - h + w * 0.3, w, h - w * 0.3, dense)}`;
  let far = '', near = '';
  for (let x = -20; x < W; x += between(30, 64)) far += tower(x, between(20, 40), between(50, 170), 'url(#mm-far)', 0.2);
  for (const [x, rx, ry] of [[120, 150, 120], [420, 96, 78], [800, 170, 104], [1175, 104, 84], [1470, 150, 126]]) {
    for (let i = 0; i < 6; i++) { const w = rx * between(0.14, 0.24), u = -0.72 + i * 0.26, h = Math.sqrt(1 - u * u) * ry * between(0.45, 0.8); near += tower(x + u * rx, w, h, 'url(#mm-near)', 0.42); }
    const dome = `M${x - rx} ${H}A${rx} ${ry} 0 0 1 ${x + rx} ${H}`;
    near += `<path d="${dome}Z" fill="url(#mm-dome)"/>${line(dome, '#a9e2f5', 1.3, ' opacity=".5"')}`
      + [0.36, 0.72].map((k) => line(`M${n1(x - rx * k)} ${H}A${n1(rx * k)} ${ry} 0 0 1 ${n1(x + rx * k)} ${H}`, '#a9e2f5', 0.7, ' opacity=".2"')).join('')
      + line(`M${n1(x - rx * 0.86)} ${n1(H - ry * 0.38)}A${rx} ${ry} 0 0 1 ${n1(x - rx * 0.4)} ${n1(H - ry * 0.87)}`, '#e4f8ff', 2.2, ' opacity=".5"');
  }
  return `<svg class="mm-city" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>`
    + linear('far', [[0, '#1b4257'], [1, '#0d2838']]) + linear('near', [[0, '#235066'], [1, '#0f2c3d']]) + linear('dome', [[0, '#9fdcf2', 0.16], [1, '#9fdcf2', 0.03]])
    + `</defs><g opacity=".62">${far}</g>${near}</svg>`;
}

/**
 * The net of light that waves throw on sand. Scattered points each get the ground that is nearest to them, the corners of
 * these cells are rounded off, and what is left between them is light: hair-thin along the sides, bright in the knots.
 */
export function netSVG() {
  const rng = createRng('light on the sand'), W = 1600, H = 260, points = [];
  for (let r = -1; r < 8; r++) for (let c = -9; c <= 9; c++) points.push([c + (r % 2 ? 0.5 : 0) + (rng.next() - 0.5) * 0.85, r * 0.86 + (rng.next() - 0.5) * 0.75]);
  /** The part of a cell that is nearer to a than to b. */
  const nearer = (cell, [ax, ay], [bx, by]) => {
    const side = ([x, y]) => (x - (ax + bx) / 2) * (bx - ax) + (y - (ay + by) / 2) * (by - ay);
    return cell.flatMap((p, i) => { const q = cell[(i + 1) % cell.length], u = side(p), v = side(q), t = u / (u - v); return [...(u <= 0 ? [p] : []), ...(u * v < 0 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : [])]; });
  };
  const seen = ([x, y]) => { const near = Math.max(0, y + 0.4) / 6.4; return [W / 2 + x * 96 * (0.52 + near * 0.98), H * near ** 1.5]; }; // from above, at a low angle
  let cells = '';
  for (const a of points) {
    let cell = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([x, y]) => [a[0] + x, a[1] + y]);
    for (const b of points) if (b !== a && Math.hypot(a[0] - b[0], a[1] - b[1]) < 3) cell = nearer(cell, a, b);
    const ring = cell.map(seen), centre = [0, 1].map((k) => ring.reduce((n, p) => n + p[k], 0) / ring.length), p = shrink(ring, 0.955 + rng.next() * 0.035, centre), along = (i, t) => near(shrink([p[(i + 1) % p.length]], t, p[i % p.length])[0]);
    if (p.length > 2) cells += `M${along(0, 0.7)}${p.map((_, i) => `Q${near(p[(i + 1) % p.length])} ${along(i + 1, 0.3)}L${along(i + 1, 0.7)}`).join('')}Z`;
  }
  return `<svg class="mm-net" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 0H${W}V${H}H0Z${cells}" fill="currentColor" fill-rule="evenodd"/></svg>`;
}
const near = ([x, y]) => `${Math.round(x)} ${n1(y)}`;

/** The back of a card: a scallop drawn in light, with its pearl. */
function shell() {
  const on = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r, 27 - Math.cos((deg * Math.PI) / 180) * r], ribs = [-72, -48, -24, 0, 24, 48, 72], ends = ribs.map((d) => on(d, 47));
  const rim = `M-9 33L${at(ends[0])}${ends.slice(1).map((p) => `A11 11 0 0 1 ${at(p)}`).join('')}L9 33Z`;
  return `${fill(rim, 'url(#mm-shell-fill)')}${ribs.slice(1, -1).map((d) => line(`M${at(on(d, 15))}L${at(on(d, 44))}`, '#b5e8f8', 1.8, ' opacity=".34"')).join('')}${line(rim, '#b5e8f8', 2, ' opacity=".6"')}<circle cy="24" r="10.500" fill="url(#mm-pearl)"/>`;
}

const PIPS = { 3: [[-5.5, 5.5], [0, 0], [5.5, -5.5]], 4: [[-5, -5], [5, -5], [-5, 5], [5, 5]], 5: [[-5.8, -5.8], [5.8, -5.8], [0, 0], [-5.8, 5.8], [5.8, 5.8]] };
/** A sealed bonus: a bubble with as many pips as cards were sold, or with its value once that is known. Both are plain numbers. */
export function bubbleSVG(size, value = null) {
  const inside = value === null ? (PIPS[size] ?? PIPS[3]).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5"/>`).join('') : `<text y="6.500" text-anchor="middle">${Number(value)}</text>`;
  return `<svg class="mm-bubble" viewBox="-20 -20 40 40" aria-hidden="true"><circle r="17.500" fill="url(#mm-bubble)" stroke="#c9f0ff" stroke-opacity=".75" stroke-width="1.2"/>${line('M-12.500-6A13.500 13.500 0 0 1-4-13', '#fff', 2.4, ' opacity=".85"')}${line('M7.500 12.500A14.500 14.500 0 0 0 12 8', '#fff', 1.5, ' opacity=".5"')}<g fill="#f2fbff">${inside}</g></svg>`;
}

const use = (cls, box, id) => `<svg class="${cls}" viewBox="${box}" aria-hidden="true"><use href="#mm-${id}" x="-50" y="-50"/></svg>`;

export const metalSVG = (metal) => use('mm-metal', '-50 -50 100 100', metal);
export const shellSVG = () => use('mm-shell', '-50 -50 100 100', 'shell');
/** Two layers, so the arms can trail behind the bell. */
export const jellyHTML = () => `<span class="mm-jelly" aria-hidden="true">${use('mm-jelly__arms', '-50 -50 100 130', 'arms')}${use('mm-jelly__bell', '-50 -50 100 130', 'bell')}</span>`;
