// The paper on the easel. Shows a drawing as it grows, and while it is mine, turns the pen into ink.
import { el, render } from '../../core/dom.js';
import { BLINDFOLD, PEN, TWIST_NAMES, twistSVG } from './art.js';
import { createCanvas } from './canvas.js';
import { COLOURS, FLAG, H, RAINBOW, SIZES, W, count, inkUsed, point, sheet, xOf, yOf } from './ink.js';
import { Painter } from './raster.js';

export const INK_LIMIT = 34_000; // "Little ink": square pixels of line
const RULES = {
  line: { fill: false, erase: false },
  blind: { fill: false, erase: false },
  mirror: { flags: FLAG.mirror },
  big: { sizes: [3] },
  straight: { flags: FLAG.straight },
  ink: { fill: false },
  dots: { flags: FLAG.dots, fill: false },
  rainbow: { flags: FLAG.rainbow, colours: false },
};
/** What the tools can do with this twist. */
export const rulesOf = (twist) => ({ fill: true, erase: true, colours: true, sizes: [0, 1, 2, 3], flags: 0, ...(Object.hasOwn(RULES, twist) ? RULES[twist] : null) });

const FLOW_MS = 55;     // the partner's lines catch up at this pace: about a tenth of a second behind, never jumping
const JUMP = 400;       // points. After a longer pause everything appears at once
const SMOOTH = 0.72;
const WOBBLE = { size: 9, wave: 46, step: 7 };

/**
 * @param {object} o
 * @param {object} o.ink     see sync.js
 * @param {() => { mode: 'pen'|'fill'|'erase', c: number, s: number }} o.tool
 * @param {(name: string) => void} o.sound
 * @param {() => void} o.onInk    something about my drawing changed (the bottle, undo)
 */
export function createEasel({ ink, tool, sound, onInk }) {
  const dry = createCanvas({ class: 'dg-ink', width: W, height: H, 'data-testid': 'dg-ink' }, repaint);
  const wet = createCanvas({ class: 'dg-wet', width: W, height: H });
  const image = new ImageData(W, H), words = new Uint32Array(image.data.buffer);
  const pencil = el('span', { class: 'dg-pen', html: PEN });
  const page = el('div', { class: 'dg-sheet' }, dry.canvas, wet.canvas, el('i', { class: 'dg-fold' }), pencil);
  const blind = el('div', { class: 'dg-blind', html: BLINDFOLD });
  const next = el('div', { class: 'dg-next' });
  const stamp = el('div', { class: 'dg-stamp', 'data-testid': 'dg-stamp', hidden: true });
  const node = el('div', { class: 'dg-paper', 'data-testid': 'dg-paper' }, el('i', { class: 'dg-tape' }), el('i', { class: 'dg-tape' }), page, blind, next, stamp);

  const painter = new Painter();
  let drawing = null, twist = null, mine = false, live = false; // live: ink may still come
  let frame = 0, before = 0, rush = false, scale = 1;
  let pen = null, wetBox = null, penTimer = 0, box = null, dead = false;

  // ---------------------------------------------------------------- showing

  function wake() { if (!frame && !dead) { before = performance.now(); frame = requestAnimationFrame(tick); } }

  function tick(now) {
    frame = 0;
    const dt = Math.min(80, Math.max(4, now - before));
    before = now;
    if (mine) { painter.step(Infinity, 40); rush = false; }
    else {
      if (painter.rewind()) rush = true; // an undo shows at once
      const { behind } = painter;
      if (behind > JUMP) rush = true;
      if (rush) rush = !painter.step(Infinity, 12);
      else if (behind) { painter.step(Math.max(1, Math.round(behind * (1 - Math.exp(-dt / FLOW_MS))))); follow(); }
    }
    blit();
    drip();
    if (rush || painter.behind > 0) wake();
  }
  function blit() {
    const { ctx } = dry, b = painter.raster.takeBox();
    if (!b) return;
    painter.raster.copyTo(words, b);
    ctx.putImageData(image, 0, 0, b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1);
  }
  /** All of it, in case the canvas lost what was on it. */
  function repaint() { painter.raster.markAll(); blit(); }
  /** The partner's pencil. */
  function follow() {
    if (!painter.head) return;
    const [x, y] = painter.head;
    pencil.style.translate = `${(x * scale).toFixed(1)}px ${(y * scale).toFixed(1)}px`;
    pencil.classList.add('is-on');
    clearTimeout(penTimer);
    penTimer = setTimeout(() => pencil.classList.remove('is-on'), 900);
  }

  /**
   * @param {object | null} what   a drawing from the ink book, or null for a blank sheet
   * @param {{ mine?: boolean, live?: boolean, twist?: string | null }} how
   */
  function show(what, how = {}) {
    lift(false);
    ({ mine = false, live = false, twist = null } = { mine: false, live: false, twist: null, ...how });
    if (what !== drawing) { drawing = what; painter.open(what); rush = !!what; blit(); }
    node.dataset.twist = twist ?? '';
    node.classList.toggle('is-mine', mine && live);
    node.classList.toggle('is-blind', mine && live && twist === 'blind');
    node.classList.toggle('is-flipped', !mine && live && twist === 'flip');
    pencil.classList.remove('is-on');
    render(next);
    stamp.hidden = true;
    cursor();
    if (what) wake(); else { painter.step(); blit(); }
  }
  /** The word was found, or not: everything is visible for both now, the right way up. */
  function finish({ text, note, lit }) {
    lift(false);
    live = false;
    rush = rush || painter.behind > 60;
    node.classList.remove('is-mine', 'is-blind', 'is-flipped');
    stamp.dataset.lit = lit ? '1' : '';
    render(stamp, el('b', {}, text), note && el('small', {}, note));
    stamp.hidden = false;
    cursor();
    wake();
  }
  /** Which twist the empty sheet waits for. */
  function announce(id) {
    render(next, id && el('div', { html: twistSVG(id) }), id && el('b', {}, TWIST_NAMES[id]));
    node.dataset.twist = id ?? '';
  }

  // ---------------------------------------------------------------- the pen

  const at = (e) => [(e.clientX - box.left) * W / box.width, (e.clientY - box.top) * H / box.height];
  const inkOf = () => { const t = tool(); return { ...t, d: SIZES[t.s] }; };
  function lastEnd() {
    const op = sheet(drawing).at(-1);
    return op?.k === 's' ? [xOf(op.p, count(op.p) - 1), yOf(op.p, count(op.p) - 1)] : null;
  }

  function down(e) {
    if (pen || !mine || !live || (e.button !== 0 && e.button !== 5)) return;
    e.preventDefault();
    if (!ink.ready()) return;
    box = page.getBoundingClientRect();
    const [x, y] = at(e), t = inkOf(), rules = rulesOf(twist), erase = t.mode === 'erase' || e.button === 5;
    if (erase && !rules.erase) return;
    if (t.mode === 'fill' && !erase) return pour(x, y, t.c);
    try { node.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    let left = Infinity;
    if (twist === 'ink' && !erase) { left = INK_LIMIT - inkUsed(drawing) - t.d * t.d; if (left <= 0) return; }
    pen = { id: e.pointerId, c: erase ? 0 : t.c, s: t.s, d: t.d, f: erase ? rules.flags & ~FLAG.rainbow : rules.flags, x, y, tip: [x, y], t: e.timeStamp, way: 0, left, gap: Math.max(14, t.d * 1.5), from: null };
    if (twist === 'straight') { pen.from = [x, y]; return wake(); }
    const end = twist === 'line' ? lastEnd() : null; // one line: it goes on where it stopped
    if (!ink.draw.begin(pen.c, pen.s, pen.f, end ? point(...end) + point(x, y) : point(x, y))) { pen = null; return; }
    wake();
  }

  function move(e) {
    if (!pen || e.pointerId !== pen.id) return;
    const all = e.getCoalescedEvents?.() ?? [];
    let points = '';
    for (const one of all.length ? all : [e]) points += take(at(one), one.timeStamp);
    if (points && !ink.draw.more(points)) return lift(false);
    if (pen.left <= 0) return lift(false);
    wake();
  }

  /** One position of the pointer: usually one point, sometimes none, with some twists several. */
  function take(tip, t) {
    pen.tip = tip;
    if (pen.from || pen.left <= 0) return '';
    let dx = tip[0] - pen.x, dy = tip[1] - pen.y, far = Math.hypot(dx, dy), out = '';
    if (twist === 'dots') {
      for (let k = 0; k < 200 && far >= pen.gap; k++) { pen.x += dx / far * pen.gap; pen.y += dy / far * pen.gap; out += point(pen.x, pen.y); dx = tip[0] - pen.x; dy = tip[1] - pen.y; far = Math.hypot(dx, dy); }
      return out;
    }
    if (far < 2.5 || (t - pen.t < 9 && far < 4)) return '';
    if (pen.left < Infinity) { if (far * pen.d > pen.left) { const k = pen.left / (far * pen.d); dx *= k; dy *= k; pen.left = 0; } else pen.left -= far * SMOOTH * pen.d; }
    const x = pen.x + dx * SMOOTH, y = pen.y + dy * SMOOTH;
    if (twist === 'wobble' && pen.c) {
      const steps = Math.min(60, Math.max(1, Math.round(far * SMOOTH / WOBBLE.step)));
      for (let k = 1; k <= steps; k++) {
        pen.way += far * SMOOTH / steps;
        const off = WOBBLE.size * Math.sin(pen.way / WOBBLE.wave * 6.283) * (0.65 + 0.35 * Math.sin(pen.way / 173));
        out += point(pen.x + (x - pen.x) * k / steps - dy / far * off, pen.y + (y - pen.y) * k / steps + dx / far * off);
      }
    } else out = point(x, y);
    pen.x = x; pen.y = y; pen.t = t;
    return out;
  }

  /** The pen leaves the paper. `there`: at a known place, so the line ends exactly there. */
  function lift(there) {
    if (!pen) return;
    const { from, tip, c, s, f, x, y, id, left } = pen;
    pen = null;
    if (from) {
      if (there) { ink.draw.begin(c, s, f, Math.hypot(tip[0] - from[0], tip[1] - from[1]) < 3 ? point(...from) : point(...from) + point(...tip)); ink.draw.end(); }
    } else {
      if (there && left > 0 && twist !== 'dots' && twist !== 'wobble' && Math.hypot(tip[0] - x, tip[1] - y) > 0.8) ink.draw.more(point(...tip));
      ink.draw.end();
    }
    try { node.releasePointerCapture(id); } catch { /* released already */ }
    onInk();
    wake();
  }
  const up = (e) => { if (pen && e.pointerId === pen.id) { box = page.getBoundingClientRect(); if (e.type === 'pointerup') pen.tip = at(e); lift(e.type === 'pointerup'); } };

  function pour(x, y, c) {
    const colour = twist === 'rainbow' ? RAINBOW[drawing.ops.length % RAINBOW.length] : c;
    let ok = ink.draw.fill(colour, point(x, y));
    if (ok && twist === 'mirror') ok = ink.draw.fill(colour, point(W - x, y));
    if (ok) sound('splash');
    onInk();
    wake();
  }
  function undo() {
    if (!mine || !live) return;
    lift(false);
    const [a, b] = drawing.ops.slice(-2);
    const twin = twist === 'mirror' && a?.k === 'f' && b?.k === 'f' && a.c === b.c && a.p.slice(2) === b.p.slice(2) && Math.abs(xOf(a.p, 0) + xOf(b.p, 0) - W) < 1;
    ink.draw.undo();
    if (twin) ink.draw.undo();
    onInk();
    wake();
  }
  function clear() {
    if (!mine || !live) return;
    lift(false);
    ink.draw.clear();
    onInk();
    wake();
  }

  /** The last bit of my line, from the ink to the tip of the pen, so that nothing seems to lag behind. */
  function drip() {
    const { ctx } = wet;
    if (wetBox) { ctx.clearRect(...wetBox); wetBox = null; }
    const line = painter.raster.line;
    if (!pen || !pen.c || twist === 'dots' || twist === 'blind' || (!pen.from && !line)) return;
    const [x0, y0] = pen.from ?? [line.mx, line.my], middle = pen.from ?? [line.x, line.y], [x1, y1] = twist === 'wobble' ? middle : pen.tip;
    const r = pen.d / 2 + 2, xs = [x0, middle[0], x1], ys = [y0, middle[1], y1];
    ctx.strokeStyle = COLOURS[line?.rainbow ? line.ink : pen.from && pen.f & FLAG.rainbow ? RAINBOW[0] : pen.c];
    ctx.lineWidth = pen.d;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const m of twist === 'mirror' ? [false, true] : [false]) xs.forEach((x, i) => ctx[i ? 'lineTo' : 'moveTo'](m ? W - x : x, ys[i]));
    ctx.stroke();
    const a = Math.min(...xs) - r, b = Math.max(...xs) + r, top = Math.min(...ys) - r, bottom = Math.max(...ys) + r;
    wetBox = twist === 'mirror' ? [0, top, W, bottom - top] : [a, top, b - a, bottom - top];
  }

  /** The pointer is the brush: its size, its colour. */
  function cursor() {
    if (!mine || !live) { node.style.cursor = ''; return; }
    const t = inkOf(), fill = COLOURS[t.mode === 'erase' ? 3 : t.c] ?? '#fff';
    if (t.mode === 'fill') {
      const art = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M6 3c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" transform="translate(1 1)" fill="${fill}" stroke="#fff" stroke-width="3"/><path d="M6 3c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" transform="translate(1 1)" fill="${fill}" stroke="#222" stroke-width="1.2"/></svg>`;
      node.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(art)}") 7 4, crosshair`;
      return;
    }
    const d = Math.min(120, Math.max(5, t.d * scale)), box = Math.ceil(d) + 6, c = box / 2;
    const art = `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}"><circle cx="${c}" cy="${c}" r="${d / 2}" fill="${fill}" fill-opacity="${t.mode === 'erase' ? 0.55 : 0.3}" stroke="#fff" stroke-width="3"/><circle cx="${c}" cy="${c}" r="${d / 2}" fill="none" stroke="#222" stroke-width="1.3"/></svg>`;
    node.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(art)}") ${Math.round(c)} ${Math.round(c)}, crosshair`;
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, up);
  const still = (e) => { if (mine && live && e.cancelable) e.preventDefault(); }; // no scrolling, zooming or text selection by drawing
  for (const type of ['touchstart', 'touchmove']) node.addEventListener(type, still, { passive: false });
  node.addEventListener('contextmenu', (e) => { if (mine && live) e.preventDefault(); });

  return {
    node, wake, show, finish, announce, undo, clear, cursor, repaint,
    get ctx() { return dry.ctx; },
    get drawing() { return drawing; },
    /** How much is left in the bottle, 0 to 1. */
    get bottle() { return pen && pen.left < Infinity ? Math.max(0, pen.left / INK_LIMIT) : drawing ? Math.max(0, 1 - inkUsed(drawing) / INK_LIMIT) : 1; },
    /** Everything on the paper now, for a copy. */
    settle() { painter.step(); blit(); },
    resize(width) { scale = width / W; cursor(); if (pencil.classList.contains('is-on')) follow(); },
    destroy() { dead = true; lift(false); cancelAnimationFrame(frame); clearTimeout(penTimer); },
  };
}
