// The ink of one drawing: a list of operations, how they travel, and the limits that keep a drawing harmless. No DOM.
//
//   { k: 's', c, s, f, p, open }   a stroke: colour, size, flags, points as text. `open` while the pen is down
//   { k: 'f', c, p }               the fill bucket: colour, one point
//   { k: 'c' }                     a clean sheet (so that undo can bring the drawing back)
//
// A point is four characters: x and y in thirds of a pixel, two base-64 digits each. The paper is W x H pixels on both
// sides, whatever its size on screen. Lines may leave the paper by up to MARGIN pixels.

export const W = 1200, H = 900;
export const UNIT = 3, MARGIN = 82;
export const SIZES = [7, 16, 34, 72]; // brush diameters in paper pixels
/** 0 is the eraser: bare paper. */
export const COLOURS = [null, '#26222e', '#8b8d9c', '#ffffff', '#e0392f', '#f5872a', '#ffcf33', '#ff8cb4', '#7b4a2b', '#c68a5b', '#f7cfae', '#3f9d50', '#74c4f2', '#2f62cf', '#8648c4'];
export const COLOUR_NAMES = ['Eraser', 'Black', 'Grey', 'White', 'Red', 'Orange', 'Yellow', 'Pink', 'Dark brown', 'Light brown', 'Peach', 'Green', 'Sky blue', 'Blue', 'Purple'];
export const RAINBOW = [4, 5, 6, 11, 12, 13, 14, 7];
export const FLAG = { straight: 1, dots: 2, mirror: 4, rainbow: 8 };

export const MAX = { ops: 1000, points: 24_000, fills: 60, work: 330e6 };
const FILL_WORK = 5 * W * H;

// ---------------------------------------------------------------- points as text

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Uint8Array(128).fill(255);
for (let i = 0; i < 64; i++) VALUE[DIGITS.charCodeAt(i)] = i;
const POINTS = /^(?:[A-Za-z0-9_-]{4})+$/;

const pack = (v, max) => { const n = Math.round((Math.min(max + MARGIN, Math.max(-MARGIN, v)) + MARGIN) * UNIT); return DIGITS[n >> 6] + DIGITS[n & 63]; };
/** Paper pixels to text. */
export const point = (x, y) => pack(x, W) + pack(y, H);
const read = (p, i) => (VALUE[p.charCodeAt(i)] * 64 + VALUE[p.charCodeAt(i + 1)]) / UNIT - MARGIN;
/** x and y of point i. Always numbers: the text was checked when it came in. A hostile value just lands off the paper. */
export const xOf = (p, i) => read(p, i * 4);
export const yOf = (p, i) => read(p, i * 4 + 2);
export const count = (p) => p.length / 4;
export const isPoints = (p, max = MAX.points) => typeof p === 'string' && p.length > 0 && p.length <= max * 4 && POINTS.test(p);

// ---------------------------------------------------------------- a drawing

export const blank = () => ({ ops: [], points: 0, fills: 0, work: 0 });

/** Roughly how many pixels a new piece of line touches. Whole numbers, so that the sum is the same however points are bundled. */
function lineWork(op, from) {
  const d = SIZES[op.s] + 2, twice = op.f & FLAG.mirror ? 2 : 1;
  let sum = 0;
  for (let i = from; i < count(op.p); i++) {
    const j = i ? i - 1 : 0, dx = xOf(op.p, i) - xOf(op.p, j), dy = yOf(op.p, i) - yOf(op.p, j);
    sum += Math.round((Math.sqrt(dx * dx + dy * dy) * 3.2 + d) * d) * twice;
  }
  return sum;
}
export const inkUsed = (drawing) => {
  let sum = 0;
  for (const op of sheet(drawing)) {
    if (op.k !== 's' || !op.c) continue;
    const d = SIZES[op.s];
    sum += d * d;
    for (let i = 1; i < count(op.p); i++) sum += segment(op.p, i) * d;
  }
  return sum;
};
export const segment = (p, i) => { const dx = xOf(p, i) - xOf(p, i - 1), dy = yOf(p, i) - yOf(p, i - 1); return Math.sqrt(dx * dx + dy * dy); };

const last = (d) => d.ops[d.ops.length - 1];
const isHeader = (c, s, f) => Number.isInteger(c) && c >= 0 && c < COLOURS.length && Number.isInteger(s) && s >= 0 && s < SIZES.length && Number.isInteger(f) && f >= 0 && f < 16;

/**
 * Everything that can happen to a drawing. Each returns false, and changes nothing, if it is not valid or over a limit.
 * Artist and guesser call the same functions with the same values, so both arrive at the same list.
 */
export const change = {
  begin(d, c, s, f, p) {
    if (!isHeader(c, s, f) || !isPoints(p) || d.ops.length >= MAX.ops || d.points + count(p) > MAX.points || last(d)?.open) return false;
    const op = { k: 's', c, s, f, p, open: true, work: 0 };
    op.work = lineWork(op, 0);
    if (d.work + op.work > MAX.work) return false;
    d.ops.push(op);
    d.points += count(p);
    d.work += op.work;
    return true;
  },
  more(d, p) {
    const op = last(d);
    if (!op?.open || !isPoints(p) || d.points + count(p) > MAX.points) return false;
    const from = count(op.p), work = lineWork({ ...op, p: op.p + p }, from);
    if (d.work + work > MAX.work) return false;
    op.p += p;
    op.work += work;
    d.points += count(p);
    d.work += work;
    return true;
  },
  end(d) {
    const op = last(d);
    if (!op?.open) return false;
    op.open = false;
    return true;
  },
  fill(d, c, p) {
    if (!isHeader(c, 0, 0) || !c || !isPoints(p, 1) || d.ops.length >= MAX.ops || d.fills >= MAX.fills || d.work + FILL_WORK > MAX.work || last(d)?.open) return false;
    d.ops.push({ k: 'f', c, p, work: FILL_WORK });
    d.fills++;
    d.work += FILL_WORK;
    return true;
  },
  undo(d) {
    const op = d.ops.pop();
    if (!op) return false;
    if (op.k === 's') d.points -= count(op.p);
    if (op.k === 'f') d.fills--;
    d.work -= op.work ?? 0;
    return true;
  },
  clear(d) {
    if (!d.ops.length || last(d).k === 'c' || last(d).open) return false;
    // Can be undone, unless the old drawing is so large that the next one would not have room.
    const heavy = d.points > MAX.points / 2 || d.ops.length > MAX.ops / 2 || d.fills > MAX.fills / 2 || d.work > MAX.work / 2;
    if (heavy) Object.assign(d, blank()); else d.ops.push({ k: 'c' });
    return true;
  },
};

/** The operations that are still visible: everything after the last clean sheet. */
export function sheet({ ops }) {
  let from = ops.length;
  while (from > 0 && ops[from - 1].k !== 'c') from--;
  return from ? ops.slice(from) : ops;
}
export const isEmpty = (d) => !sheet(d).length;

// ---------------------------------------------------------------- a whole drawing as text, for storage and for a partner who lost it

export const write = ({ ops }) => ops.map((op) => (op.k === 's' ? `${op.open ? 'o' : 's'}${DIGITS[op.c]}${op.s}${DIGITS[op.f]}${op.p}` : op.k === 'f' ? `f${DIGITS[op.c]}${op.p}` : 'c')).join('.');

/** The other way round. Goes through the same checks as live ink. Null if anything about it is wrong. */
export function parse(text) {
  if (typeof text !== 'string' || text.length > (MAX.points + 4 * MAX.ops) * 4) return null;
  const d = blank();
  if (!text) return d;
  const parts = text.split('.');
  if (parts.length > MAX.ops) return null;
  for (const [i, t] of parts.entries()) {
    const digit = (k) => { const v = VALUE[t.charCodeAt(k)]; return v === undefined ? 255 : v; };
    let ok = false;
    if (t[0] === 's' || (t[0] === 'o' && i === parts.length - 1)) ok = change.begin(d, digit(1), Number(t[2]), digit(3), t.slice(4)) && (t[0] === 'o' || change.end(d));
    else if (t[0] === 'f') ok = change.fill(d, digit(1), t.slice(2));
    else if (t === 'c') { d.ops.push({ k: 'c' }); ok = true; }
    if (!ok) return null;
  }
  return d;
}
