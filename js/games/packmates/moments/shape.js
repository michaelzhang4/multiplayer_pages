// The shape of a drawing, so that one creature can melt into another. Every point of a small grid knows how far it is from the outline: more than 0
// inside, less outside. Halfway between two such grids lies a shape halfway between two animals, and the line at -20 is the outline 20 further out.
// Lengths are parts of the drawing: 1 is its width.
import { picture } from '../art/picture.js';

const NEAR = { n: 128, pad: 0.18 }, FAR = { n: 72, pad: 1.1 }; // fine and close by for the shape itself, coarse and wide for the waves that run away from it
const SIDE = 240;    // the drawing is painted this large to be read
const ROOM = 0.16;   // and what hangs out of its frame belongs to the shape

/** A drawing as a sheet of pixels, for whatever is painted again and again. */
export async function pixels(svg, size) {
  const img = await picture(svg, size), c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(img, 0, 0, size, size);
  return c;
}

/** Squared distance to the nearest point that counts, along one line (Felzenszwalb and Huttenlocher). */
function sweep(f, at, step, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 0; q < n; q++) d[q] = f[at + q * step];
  for (let q = 1; q < n; q++) {
    let s;
    do { const r = v[k]; s = (d[q] - d[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    v[++k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  for (let q = 0, i = 0; q < n; q++) { while (z[i + 1] < q) i++; const r = v[i]; f[at + q * step] = d[r] + (q - r) * (q - r); }
}
function spread(f, n) {
  const d = new Float64Array(n), v = new Int16Array(n + 1), z = new Float64Array(n + 2);
  for (let i = 0; i < n; i++) sweep(f, i, n, n, d, v, z);
  for (let i = 0; i < n; i++) sweep(f, i * n, 1, n, d, v, z);
}

function grid(img, { n, pad }) {
  const canvas = document.createElement('canvas'), cell = (1 + 2 * pad) / (n - 1);
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (pad - ROOM) / cell, (pad - ROOM) / cell, (1 + 2 * ROOM) / cell, (1 + 2 * ROOM) / cell);
  const { data } = g.getImageData(0, 0, n, n), out = new Float64Array(n * n), inn = new Float64Array(n * n), field = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { // a soft glow is not part of the body
    const a = Math.min(1, Math.max(0, (data[i * 4 + 3] / 255 - 0.6) / 0.32));
    out[i] = a === 0 ? 1e9 : a === 1 ? 0 : Math.max(0, 0.5 - a) ** 2; inn[i] = a === 1 ? 1e9 : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  spread(out, n); spread(inn, n);
  for (let i = 0; i < n * n; i++) field[i] = (Math.sqrt(inn[i]) - Math.sqrt(out[i])) * cell;
  return field;
}

/** @returns {Promise<{ near: Float32Array, far: Float32Array }>} */
export async function shapeOf(svg) {
  const img = await picture(svg, SIDE, SIDE, ROOM);
  return { near: grid(img, NEAR), far: grid(img, FAR) };
}

const kept = new Map();
/** The shape of a creature stays for the next time: on a slow phone it takes a tenth of a second to read it. `svg`: a function that gives the drawing. `real`: not one that only stands in for it. */
export function shapeFor(key, svg, real = true) {
  const had = kept.get(key);
  if (had) return had;
  const now = shapeOf(svg());
  if (!real) return now;
  now.catch(() => kept.delete(key));
  kept.set(key, now);
  if (kept.size > 24) kept.delete(kept.keys().next().value);
  return now;
}

/** The same one looking the other way, as the wild ones do. */
export function mirrored(shape) {
  const turn = (f, { n }) => f.map((_, i) => f[i - (i % n) + n - 1 - (i % n)]);
  return { near: turn(shape.near, NEAR), far: turn(shape.far, FAR) };
}

/** Halfway between two shapes, or a quarter, or a little past the end. */
export function between(a, b, k, into) {
  for (const key of ['near', 'far']) { const x = a[key], y = b[key], o = into[key]; for (let i = 0; i < o.length; i++) o[i] = x[i] + (y[i] - x[i]) * k; }
  return into;
}
export const blank = () => ({ near: new Float32Array(NEAR.n ** 2), far: new Float32Array(FAR.n ** 2) });

/** Puts the outline into a path, `out` further out than the body. `box`: where the drawing is, { x, y, size }. */
const links = [NEAR, FAR].map(({ n }) => new Int32Array(2 * n * n));
export function trace(path, shape, box, out = 0) {
  const wide = out > NEAR.pad * 0.7, { n, pad } = wide ? FAR : NEAR, f = wide ? shape.far : shape.near, next = links[wide ? 1 : 0], level = -out, cell = ((1 + 2 * pad) / (n - 1)) * box.size, x0 = box.x - pad * box.size, y0 = box.y - pad * box.size, V = n * n;
  next.fill(-1);
  // Every edge of the grid that the outline crosses has a number: V + its corner for those that go down. Inside is always on the right.
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = j * n + i, code = (f[c] > level ? 8 : 0) | (f[c + 1] > level ? 4 : 0) | (f[c + n + 1] > level ? 2 : 0) | (f[c + n] > level ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const T = c, B = c + n, L = V + c, R = V + c + 1;
    if (code === 1 || code === 5) next[L] = B;
    if (code === 2 || code === 10) next[B] = R;
    if (code === 4 || code === 5) next[R] = T;
    if (code === 8 || code === 10) next[T] = L;
    if (code === 3) next[L] = R; else if (code === 6) next[B] = T; else if (code === 7) next[L] = T; else if (code === 9) next[T] = B;
    else if (code === 11) next[T] = R; else if (code === 12) next[R] = L; else if (code === 13) next[R] = B; else if (code === 14) next[B] = L;
  }
  const px = (e) => { const c = e < V ? e : e - V, i = c % n; return x0 + (e < V ? i + (level - f[c]) / (f[c + 1] - f[c]) : i) * cell; };
  const py = (e) => { const c = e < V ? e : e - V, j = Math.floor(c / n); return y0 + (e < V ? j : j + (level - f[c]) / (f[c + n] - f[c])) * cell; };
  const spots = []; // some points of the outline, for whatever flies off it
  for (let e = 0; e < next.length; e++) {
    if (next[e] < 0) continue;
    let a = e, ax = px(a), ay = py(a), k = 0, first = true;
    while (next[a] >= 0) { // through the middle of every piece, so that no corner of the grid is seen
      const b = next[a]; next[a] = -1;
      const bx = px(b), by = py(b), mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (first) { path.moveTo(mx, my); first = false; } else path.quadraticCurveTo(ax, ay, mx, my);
      if (k++ % 4 === 0) spots.push(ax, ay);
      a = b; ax = bx; ay = by;
    }
    path.closePath();
  }
  return spots;
}

/** Light around the shape that gets weaker with the distance: a small picture, to be painted large. `reach` is how far it goes. */
let halo = null;
export function aura(shape, [r, g, b], reach) {
  const { n } = NEAR;
  if (!halo) { const c = document.createElement('canvas'); c.width = c.height = n; const g2 = c.getContext('2d'); halo = { c, g: g2, image: g2.createImageData(n, n) }; }
  const { data } = halo.image, f = shape.near;
  for (let i = 0; i < f.length; i++) { const k = f[i] >= 0 ? 1 : Math.max(0, 1 + f[i] / reach); data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255 * k * k; }
  halo.g.putImageData(halo.image, 0, 0);
  return { image: halo.c, pad: NEAR.pad };
}
