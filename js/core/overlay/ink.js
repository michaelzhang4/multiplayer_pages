// Geometry and wire validation for shared ink. No DOM here, so all of it runs in Node tests.
// Points are flat lists: [x0, y0, x1, y1, ...].

/** On the wire a coordinate is an integer: board fraction x 100000 (0.1 px on a 10000 px board). */
export const SCALE = 1e5;
/** Marks may leave the board (the surface can be larger), but not by more than this many board sizes. */
export const REACH = 4;
export const MAX_POINTS = 1200;  // per stroke; a longer line continues as a new stroke
export const MAX_STROKES = 300;  // per player; the oldest goes first

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hold = (v) => Math.min(1 + REACH, Math.max(-REACH, v));

/** Board fraction -> wire integer. */
export const toWire = (v) => Math.round(hold(v) * SCALE);

/** Wire integer -> clamped board fraction, or null when it is not a usable number. */
export const fromWire = (v) => (isNum(v) ? hold(v / SCALE) : null);

/** Untrusted wire list -> clean flat list of board fractions, at most `max` points. */
export function readPoints(raw, max = MAX_POINTS) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  const end = Math.min(raw.length - (raw.length % 2), Math.max(0, max) * 2);
  for (let i = 0; i < end; i += 2) {
    const x = fromWire(raw[i]), y = fromWire(raw[i + 1]);
    if (x !== null && y !== null) out.push(x, y);
  }
  return out;
}

/** Stroke numbers come from the clock, so they keep growing across reloads. */
export const isStrokeNo = (n) => Number.isSafeInteger(n) && n > 0;

/** Line width in px for a board of this size: thinner on small boards, never hairline or marker. */
export const inkWidth = (w, h) => Math.min(6.5, Math.max(3.2, 2.5 + Math.min(w, h) / 260));

/** Rounds the corners between samples and returns evenly spaced points along the curve. */
export function smooth(px, step = 3) {
  const n = px.length / 2;
  if (n < 2) return px.slice();
  const out = [px[0], px[1]];
  let x = px[0], y = px[1];
  const curve = (cx, cy, tx, ty) => { // quadratic from (x, y) to (tx, ty)
    const k = Math.max(1, Math.ceil((Math.hypot(cx - x, cy - y) + Math.hypot(tx - cx, ty - cy)) / step));
    for (let i = 1; i <= k; i++) {
      const t = i / k, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
      out.push(a * x + b * cx + c * tx, a * y + b * cy + c * ty);
    }
    x = tx; y = ty;
  };
  for (let i = 1; i < n - 1; i++) {
    const cx = px[i * 2], cy = px[i * 2 + 1];
    curve(cx, cy, (cx + px[i * 2 + 2]) / 2, (cy + px[i * 2 + 3]) / 2);
  }
  const ex = px[n * 2 - 2], ey = px[n * 2 - 1];
  curve((x + ex) / 2, (y + ey) / 2, ex, ey);
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100;
// Circles and ribbons are wound the same way, so overlaps fill instead of cancelling out.
const circle = (x, y, r) => `M${r2(x - r)} ${r2(y)}a${r2(r)} ${r2(r)} 0 1 0 ${r2(r * 2)} 0a${r2(r)} ${r2(r)} 0 1 0 ${r2(-r * 2)} 0Z`;
const ease = (t) => { const u = 1 - Math.min(1, Math.max(0, t)); return 1 - u * u; };

/** SVG path (filled shape) for a stroke in px: round ends, a light taper, solid at sharp turns. */
export function strokePath(px, width, finished = true) {
  if (px.length < 2) return '';
  const r = width / 2;
  const p = smooth(px), n = p.length / 2;
  const at = new Float64Array(n);
  for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
  const len = at[n - 1];
  if (len < width * .7) return circle(px[0], px[1], r * 1.3); // a tap is a dot

  const head = Math.min(18, len * .3), tail = Math.min(30, len * .4);
  const radius = (i) => r * Math.min(.55 + .45 * ease(at[i] / head), finished ? .38 + .62 * ease((len - at[i]) / tail) : 1);

  let d = circle(p[0], p[1], radius(0));
  let left = [], right = [];
  const close = () => {
    if (left.length > 1) d += `M${left.join('L')}L${right.reverse().join('L')}Z`;
    left = []; right = [];
  };
  let dx = 0, dy = 0; // direction we arrived with
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], y = p[i * 2 + 1], w = radius(i);
    let ox = 0, oy = 0; // direction we leave with
    if (i < n - 1) {
      ox = p[i * 2 + 2] - x; oy = p[i * 2 + 3] - y;
      const l = Math.hypot(ox, oy);
      if (l < 1e-6) continue;
      ox /= l; oy /= l;
    } else { ox = dx; oy = dy; }
    if (!dx && !dy) { dx = ox; dy = oy; }
    const rib = (tx, ty) => { left.push(`${r2(x - ty * w)} ${r2(y + tx * w)}`); right.push(`${r2(x + ty * w)} ${r2(y - tx * w)}`); };
    if (dx * ox + dy * oy < .6) { // sharp turn: end this ribbon, round the corner, start the next
      rib(dx, dy); close(); d += circle(x, y, w); rib(ox, oy);
    } else {
      const mx = dx + ox, my = dy + oy, m = Math.hypot(mx, my) || 1;
      rib(mx / m, my / m);
    }
    dx = ox; dy = oy;
  }
  close();
  return d + circle(p[n * 2 - 2], p[n * 2 - 1], radius(n - 1));
}

/** Squared distance from a point to a segment. */
export function segDist2(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  const t = l2 ? Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / l2)) : 0;
  const ex = x - ax - t * vx, ey = y - ay - t * vy;
  return ex * ex + ey * ey;
}

/** Does an eraser of radius r, moved from a to b, touch this polyline? All in px. */
export function touches(px, ax, ay, bx, by, r) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(2, r)));
  const rr = r * r;
  for (let s = 0; s <= steps; s++) {
    const x = ax + (bx - ax) * s / steps, y = ay + (by - ay) * s / steps;
    if (px.length === 2 && segDist2(x, y, px[0], px[1], px[0], px[1]) <= rr) return true;
    for (let i = 2; i < px.length; i += 2) {
      if (segDist2(x, y, px[i - 2], px[i - 1], px[i], px[i + 1]) <= rr) return true;
    }
  }
  return false;
}

/** One step of a critically damped spring: follows without overshoot. Returns [value, velocity]. */
export function damp(value, target, velocity, time, dt) {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const gap = value - target, temp = (velocity + w * gap) * dt;
  return [target + (gap + temp) * e, (velocity - w * temp) * e];
}
