// Turns operations into pixels, the same pixels on every computer. A browser's own canvas smooths edges in its own way, and
// the fill bucket would then leak on one side and not on the other, so lines and fills are computed here with plain
// arithmetic. No DOM.
//
// Each pixel is `cover`/255 of ink `top` over ink `under`. That keeps edges smooth and lets a fill replace the colour under
// the edge of a line exactly, without a pale rim.
import { COLOURS, FLAG, H, RAINBOW, SIZES, W, count, segment, sheet, xOf, yOf } from './ink.js';

const N = W * H;
const RGB = COLOURS.map((hex) => (hex ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [0, 0, 0]));
const SOLID = new Uint32Array(RGB.map(([r, g, b], i) => (i ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : 0))); // little endian, like every browser's computer
const RAINBOW_STEP = 74; // paper pixels before the next colour
const SAVE_WORK = 14e6;  // a copy is kept every so many pixels of work, so that undo is quick
const SAVES = 4;

const SAME = 1, HERE = 2;
// See holdBack(): it works on cells of 2 x 2 pixels.
const CW = W / 2, CH = H / 2;
const GAP = 3;           // a gap is closed up to 2 x GAP + 1 cells
const POCKET = 600;      // cells

const join = (a, b) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b);

/** Turns everything of value `from` that is connected to (sx, sy) into `to`. Row by row. Returns how much it was. */
function flood(map, width, height, sx, sy, from, to, box = null) {
  const stack = [sx, sy];
  let size = 0;
  while (stack.length) {
    const y = stack.pop(), x = stack.pop(), row = y * width;
    if (map[row + x] !== from) continue;
    let a = row + x, b = a;
    const end = row + width - 1;
    while (a > row && map[a - 1] === from) a--;
    while (b < end && map[b + 1] === from) b++;
    map.fill(to, a, b + 1);
    size += b - a + 1;
    if (box) { if (a - row < box[0]) box[0] = a - row; if (b - row > box[2]) box[2] = b - row; if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y; }
    for (const step of [-1, 1]) {
      if (y + step < 0 || y + step >= height) continue;
      const shift = step * width;
      for (let i = a + shift; i <= b + shift; i++) {
        if (map[i] !== from) continue;
        stack.push(i - row - shift, y + step);
        while (i <= b + shift && map[i] === from) i++;
      }
    }
  }
  return size;
}

export class Raster {
  constructor() {
    this.top = new Uint8Array(N);
    this.under = new Uint8Array(N);
    this.cover = new Uint8Array(N);
    this.mask = new Uint8Array(N);  // how much the current stroke covers so far
    this.box = null;                // [x0, y0, x1, y1] changed since takeBox()
    this.marked = null;             // where the mask is not zero
    this.line = null;               // the stroke being drawn
  }

  takeBox() { const b = this.box; this.box = null; return b; }
  /** The whole picture goes out with the next takeBox(). */
  markAll() { this.box = [0, 0, W - 1, H - 1]; }
  #grow(x0, y0, x1, y1) {
    const b = this.box, m = this.marked;
    if (!b) this.box = [x0, y0, x1, y1]; else { if (x0 < b[0]) b[0] = x0; if (y0 < b[1]) b[1] = y0; if (x1 > b[2]) b[2] = x1; if (y1 > b[3]) b[3] = y1; }
    if (!m) this.marked = [x0, y0, x1, y1]; else { if (x0 < m[0]) m[0] = x0; if (y0 < m[1]) m[1] = y0; if (x1 > m[2]) m[2] = x1; if (y1 > m[3]) m[3] = y1; }
  }
  #wipeMask() {
    const m = this.marked;
    if (!m) return;
    for (let y = m[1]; y <= m[3]; y++) this.mask.fill(0, y * W + m[0], y * W + m[2] + 1);
    this.marked = null;
  }

  clear() {
    this.top.fill(0); this.under.fill(0); this.cover.fill(0);
    this.#wipeMask();
    this.line = null;
    this.markAll();
  }
  save() { return { top: this.top.slice(), under: this.under.slice(), cover: this.cover.slice() }; }
  load(copy) {
    this.top.set(copy.top); this.under.set(copy.under); this.cover.set(copy.cover);
    this.#wipeMask();
    this.line = null;
    this.markAll();
  }

  // -------------------------------------------------------------- lines

  /**
   * A line with round ends. Within one stroke the strongest cover counts, so pieces join without a seam. `joined`: the
   * piece before this one ended here, so its round end is there already and only what lies ahead is new.
   */
  #capsule(x0, y0, x1, y1, r, ink, joined) {
    const { top, under, cover, mask } = this;
    const R = r + 0.5, full = (r - 0.5) * (r - 0.5), none = R * R, dx = x1 - x0, dy = y1 - y0, length2 = dx * dx + dy * dy;
    const ya = Math.max(0, Math.ceil(Math.min(y0, y1) - R - 0.5)), yb = Math.min(H - 1, Math.floor(Math.max(y0, y1) + R - 0.5));
    let left = W, right = -1;
    for (let y = ya; y <= yb; y++) {
      const py = y + 0.5 - y0;
      let ta = 0, tb = 1;
      if (dy !== 0) {
        const a = (py - R) / dy, b = (py + R) / dy;
        ta = Math.max(0, Math.min(a, b)); tb = Math.min(1, Math.max(a, b));
        if (ta > tb) continue;
      }
      const ax = x0 + dx * ta, bx = x0 + dx * tb;
      let xa = Math.max(0, Math.ceil(Math.min(ax, bx) - R - 0.5)), xb = Math.min(W - 1, Math.floor(Math.max(ax, bx) + R - 0.5));
      if (joined && length2) {
        if (dx > 0) xa = Math.max(xa, Math.floor(x0 - 0.5 - (py * dy) / dx)); else if (dx < 0) xb = Math.min(xb, Math.ceil(x0 - 0.5 - (py * dy) / dx)); else if (py * dy < 0) continue;
      }
      if (xa > xb) continue;
      if (xa < left) left = xa;
      if (xb > right) right = xb;
      for (let x = xa, i = y * W + xa; x <= xb; x++, i++) {
        const was = mask[i];
        if (was === 255) continue;
        const px = x + 0.5 - x0;
        let t = length2 ? (px * dx + py * dy) / length2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const ex = px - t * dx, ey = py - t * dy, far = ex * ex + ey * ey;
        if (far >= none) continue;
        const k = far <= full ? 255 : Math.round((R - Math.sqrt(far)) * 255);
        if (k <= was) continue;
        mask[i] = k;
        if (top[i] === ink) { if (k > cover[i]) cover[i] = k; continue; } // same colour again: only ever stronger
        if (was === 0) { if (cover[i] >= 128) under[i] = top[i]; top[i] = ink; }
        cover[i] = k;
      }
    }
    if (right >= left && yb >= ya) this.#grow(left, ya, right, yb);
  }
  #piece(x0, y0, x1, y1) {
    const l = this.line;
    if (l.rainbow) {
      const dx = x1 - x0, dy = y1 - y0;
      l.way += Math.sqrt(dx * dx + dy * dy);
      const ink = RAINBOW[Math.floor(l.way / RAINBOW_STEP) % RAINBOW.length];
      if (ink !== l.ink) { l.ink = ink; l.joined = false; this.#wipeMask(); }
    }
    this.#capsule(x0, y0, x1, y1, l.r, l.ink, l.joined);
    if (l.mirror) this.#capsule(W - x0, y0, W - x1, y1, l.r, l.ink, l.joined);
    l.joined = !l.dots;
  }
  /** A rounded corner: from (x, y) to (tx, ty), pulled towards (cx, cy). */
  #curve(x, y, cx, cy, tx, ty) {
    const a = Math.sqrt((cx - x) * (cx - x) + (cy - y) * (cy - y)), b = Math.sqrt((tx - cx) * (tx - cx) + (ty - cy) * (ty - cy));
    const steps = Math.max(1, Math.min(64, Math.ceil((a + b) / Math.min(12, Math.max(2.5, this.line.r / 2)))));
    let px = x, py = y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t, nx = u * u * x + 2 * t * u * cx + t * t * tx, ny = u * u * y + 2 * t * u * cy + t * t * ty;
      this.#piece(px, py, nx, ny);
      px = nx; py = ny;
    }
  }

  begin({ c, s, f }) {
    this.#wipeMask();
    this.line = { r: SIZES[s] / 2, ink: f & FLAG.rainbow ? RAINBOW[0] : c, straight: !!(f & FLAG.straight), dots: !!(f & FLAG.dots), mirror: !!(f & FLAG.mirror), rainbow: !!(f & FLAG.rainbow), joined: false, n: 0, x: 0, y: 0, mx: 0, my: 0, way: 0 };
  }
  /** Points one by one. The result does not depend on how they were bundled on the way here. */
  add(x, y) {
    const l = this.line;
    if (!l.n || l.dots) { if (l.dots && l.n) l.way += RAINBOW_STEP / 3; this.#piece(x, y, x, y); l.mx = x; l.my = y; }
    else if (l.straight) this.#piece(l.x, l.y, x, y);
    else {
      const mx = (l.x + x) / 2, my = (l.y + y) / 2;
      if (l.n === 1) this.#piece(l.x, l.y, mx, my); else this.#curve(l.mx, l.my, l.x, l.y, mx, my);
      l.mx = mx; l.my = my;
    }
    l.x = x; l.y = y; l.n++;
  }
  end() {
    const l = this.line;
    if (l && l.n > 1 && !l.straight && !l.dots) this.#piece(l.mx, l.my, l.x, l.y);
    this.line = null;
  }

  // -------------------------------------------------------------- the fill bucket

  /** Colours everything of one colour around (x, y). Small gaps in an outline hold the paint back. */
  fill(x, y, ink) {
    const sx = Math.min(W - 1, Math.max(0, Math.floor(x))), sy = Math.min(H - 1, Math.max(0, Math.floor(y)));
    const { top, under, cover } = this, seed = sy * W + sx, from = cover[seed] >= 128 ? top[seed] : under[seed];
    if (from === ink) return;
    const map = this.map ??= new Uint8Array(N); // 0: another colour, SAME: this one, HERE: reached
    for (let i = 0; i < N; i++) map[i] = (cover[i] >= 128 ? top[i] : under[i]) === from ? SAME : 0;
    const box = [sx, sy, sx, sy];
    if (flood(map, W, H, sx, sy, SAME, HERE, box) > 4 * POCKET) this.#holdBack(sx, sy);
    // Recolour what was reached, and the same colour under the edges of the lines around it.
    const x0 = Math.max(0, box[0] - 1), y0 = Math.max(0, box[1] - 1), x1 = Math.min(W - 1, box[2] + 1), y1 = Math.min(H - 1, box[3] + 1);
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0, i = yy * W + x0; xx <= x1; xx++, i++) {
        const m = map[i];
        if (m === SAME) continue;
        if (m !== HERE) {
          if (top[i] !== from && under[i] !== from) continue;
          const l = xx > 0, r = xx < W - 1, u = yy > 0, d = yy < H - 1;
          if (!((l && map[i - 1] === HERE) || (r && map[i + 1] === HERE) || (u && map[i - W] === HERE) || (d && map[i + W] === HERE)
            || (l && u && map[i - W - 1] === HERE) || (r && u && map[i - W + 1] === HERE) || (l && d && map[i + W - 1] === HERE) || (r && d && map[i + W + 1] === HERE))) continue;
        }
        if (top[i] === from) top[i] = ink;
        if (under[i] === from) under[i] = ink;
        if (top[i] === under[i]) cover[i] = 255;
      }
    }
    this.box = join(this.box, [x0, y0, x1, y1]);
  }

  /**
   * Paint does not leave a shape through a gap that is about as narrow as the second brush. The reached area is split into
   * chambers, places where a square of that size fits, and everything else belongs to the nearest one. Chambers that are
   * only connected through such a gap stay dry, unless they are tiny.
   */
  #holdBack(sx, sy) {
    const { map } = this, n = CW * CH;
    const cells = this.cells ??= { some: new Uint8Array(n), wide: new Uint8Array(n), room: new Uint16Array(n), queue: new Int32Array(n), column: new Int16Array(CW) };
    const { some, wide, room, queue, column } = cells;
    for (let y = 0, c = 0; y < CH; y++) for (let x = 0, i = y * 2 * W; x < CW; x++, c++, i += 2) some[c] = (map[i] === HERE) + (map[i + 1] === HERE) + (map[i + W] === HERE) + (map[i + W + 1] === HERE);
    // A chamber is made of cells with nothing but this area for GAP cells around, sideways first, then up and down.
    for (let y = 0; y < CH; y++) {
      const row = y * CW;
      for (let c = row, run = GAP + 1; c < row + CW; c++) { run = some[c] === 4 ? run + 1 : 0; wide[c] = run > GAP ? 1 : 0; }
      for (let c = row + CW - 1, run = GAP + 1; c >= row; c--) { run = some[c] === 4 ? run + 1 : 0; if (run <= GAP) wide[c] = 0; }
    }
    column.fill(GAP + 1);
    for (let y = 0, c = 0; y < CH; y++) for (let x = 0; x < CW; x++, c++) { column[x] = wide[c] ? column[x] + 1 : 0; room[c] = column[x] > GAP ? 1 : 0; }
    column.fill(GAP + 1);
    for (let y = CH - 1; y >= 0; y--) for (let x = 0, c = y * CW; x < CW; x++, c++) { column[x] = wide[c] ? column[x] + 1 : 0; if (column[x] <= GAP) room[c] = 0; }

    const size = [0, 0]; // chambers are numbered from 2 up
    for (let c = 0; c < n; c++) if (room[c] === 1) size.push(flood(room, CW, CH, c % CW, Math.floor(c / CW), 1, size.length));
    if (size.length < 4) return; // one chamber or none: nothing to hold back

    // Let them grow until they meet.
    const meets = size.map(() => new Set());
    let head = 0, tail = 0;
    for (let c = 0; c < n; c++) if (room[c]) queue[tail++] = c;
    while (head < tail) {
      const c = queue[head++], x = c % CW, id = room[c];
      for (let k = 0; k < 4; k++) {
        const to = k === 0 ? (x > 0 ? c - 1 : -1) : k === 1 ? (x < CW - 1 ? c + 1 : -1) : k === 2 ? c - CW : c + CW;
        if (to < 0 || to >= n || !some[to]) continue;
        if (!room[to]) { room[to] = id; queue[tail++] = to; } else if (room[to] !== id) { meets[id].add(room[to]); meets[room[to]].add(id); }
      }
    }
    const start = room[(sy >> 1) * CW + (sx >> 1)];
    if (!start) return;
    const wet = new Set([start]);
    for (const id of wet) for (const next of meets[id]) if (size[next] < POCKET) wet.add(next); // a Set also visits what is added meanwhile
    if (wet.size === size.length - 2) return;
    for (let y = 0, c = 0; y < CH; y++) {
      for (let x = 0, i = y * 2 * W; x < CW; x++, c++, i += 2) {
        if (!some[c] || wet.has(room[c])) continue;
        for (const j of [i, i + 1, i + W, i + W + 1]) if (map[j] === HERE) map[j] = SAME;
      }
    }
  }

  // -------------------------------------------------------------- out

  /** Writes a part of the picture into the pixels of a W x H image, one 32-bit word each. Bare paper is transparent. */
  copyTo(words, [x0, y0, x1, y1]) {
    const { top, under, cover } = this;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0, i = y * W + x0; x <= x1; x++, i++) {
        const t = top[i], u = under[i], k = cover[i];
        if (t === u || k === 255) { words[i] = SOLID[t]; continue; }
        if (!u) { words[i] = (SOLID[t] & 0xffffff) | (k << 24); continue; }
        if (!t) { words[i] = (SOLID[u] & 0xffffff) | ((255 - k) << 24); continue; }
        const a = RGB[t], b = RGB[u], v = 255 - k;
        words[i] = 0xff000000 | (Math.floor((a[2] * k + b[2] * v + 127) / 255) << 16) | (Math.floor((a[1] * k + b[1] * v + 127) / 255) << 8) | Math.floor((a[0] * k + b[0] * v + 127) / 255);
      }
    }
  }
}

/**
 * Follows a drawing: paints what was added, goes back when something was undone. How fast is up to the caller, so the same
 * code draws under the artist's pen, lets the partner's lines flow, and replays a drawing on the wall.
 */
export class Painter {
  constructor(raster = new Raster()) { this.raster = raster; this.open(null); }

  /** @param {{ ops: object[] } | null} drawing */
  open(drawing) {
    this.drawing = drawing;
    this.done = [];      // finished operations
    this.at = 0;         // points of the next operation that are on the paper already
    this.current = null; // that operation
    this.saves = [];
    this.work = 0;
    this.head = null;    // [x, y] where the last bit was painted
    this.raster.clear();
  }

  #back(n) {
    const { raster } = this;
    while (this.saves.length && this.saves.at(-1).n > n) this.saves.pop();
    const save = this.saves.at(-1);
    if (save) raster.load(save.copy); else raster.clear();
    this.done.length = save?.n ?? 0;
    this.at = 0;
    this.current = null;
    this.work = 0;
    this.head = null;
  }

  /** Takes back what was undone. True if there was something. */
  rewind() {
    const ops = this.drawing?.ops ?? [], { done } = this;
    let same = 0;
    while (same < done.length && done[same] === ops[same]) same++;
    if (same === done.length && (!this.current || this.current === ops[same])) return false;
    this.#back(same);
    return true;
  }

  /** Points that are not on the paper yet. An operation counts as one more. */
  get behind() {
    const ops = this.drawing?.ops ?? [];
    let n = 0;
    for (let i = this.done.length; i < ops.length; i++) n += 1 + (ops[i].k === 's' ? count(ops[i].p) : 0);
    return n - this.at;
  }

  /** Paints at most `points` points or `ms` milliseconds. Returns true once everything is on the paper. */
  step(points = Infinity, ms = Infinity) {
    const ops = this.drawing?.ops ?? [], { done, raster } = this;
    this.rewind();
    const stop = ms === Infinity ? Infinity : performance.now() + ms;
    let left = points;
    while (done.length < ops.length) {
      const op = ops[done.length];
      if (left <= 0 || (stop !== Infinity && performance.now() > stop)) return false;
      if (op.k === 's') {
        if (this.current !== op) { this.current = op; this.at = 0; raster.begin(op); }
        const total = count(op.p);
        while (this.at < total) {
          if (left <= 0 || (stop !== Infinity && (this.at & 15) === 0 && performance.now() > stop)) return false;
          const x = xOf(op.p, this.at), y = yOf(op.p, this.at);
          raster.add(x, y);
          this.head = [x, y];
          this.at++;
          left--;
        }
        if (op.open) return true;
        raster.end();
      } else if (op.k === 'f') {
        const x = xOf(op.p, 0), y = yOf(op.p, 0);
        raster.fill(x, y, op.c);
        this.head = [x, y];
      } else raster.clear();
      left--;
      this.current = null;
      this.at = 0;
      done.push(op);
      this.work += op.work ?? 0;
      if (this.work > SAVE_WORK) {
        this.work = 0;
        if (this.saves.length >= SAVES) this.saves.shift();
        this.saves.push({ n: done.length, copy: raster.save() });
      }
    }
    return true;
  }
}

/** Length of the visible lines in paper pixels, to pace a replay. */
export function wayOf(drawing) {
  let sum = 0;
  for (const op of sheet(drawing)) if (op.k === 's') for (let i = 1; i < count(op.p); i++) sum += segment(op.p, i);
  return sum;
}
