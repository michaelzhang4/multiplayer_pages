// The wall of frames: empty at first, one drawing after the other flies in, and at the end the same frames become the
// exhibition. Click one to see it large, drawn again stroke by stroke.
import { clamp, el, render } from '../../core/dom.js';
import { names } from '../../core/shell/words.js';
import { ICONS } from './art.js';
import { createCanvas } from './canvas.js';
import { H, W, sheet, count } from './ink.js';
import { Painter, wayOf } from './raster.js';

export const THUMB = { w: 480, h: 360 };
const TILT = [-1.1, 0.7, -0.4, 1.2, -0.8, 0.5, 1, -1.3, 0.3, -0.6, 0.9, -0.9, 0.6, -0.3, 1.1, -0.7];
const CROOKED = [5.5, -6, 6.5, -5, 7, -6.5];
export const tiltOf = (i, lit) => (lit ? TILT[i % TILT.length] : CROOKED[i % CROOKED.length]);

/**
 * A sheet of W x H pixels that is never on screen, and a painter for it. Works in short slices, so that nothing stutters.
 * @param {() => void} [onLost]    its canvas was gone for a while (canvas.js): what was copied from it may be blank
 */
export function createStudio(onLost = () => {}) {
  let painter = null, own = null, image = null, words = null;
  const open = () => {
    if (painter) return;
    painter = new Painter();
    own = createCanvas({ width: W, height: H }, () => { painter.raster.markAll(); onLost(); });
    image = new ImageData(W, H);
    words = new Uint32Array(image.data.buffer);
  };
  return {
    get ctx() { open(); return own.ctx; },
    get painter() { open(); return painter; },
    start(drawing) { open(); painter.open(drawing); },
    /** True once everything is painted. Its canvas is only up to date after show(). */
    step(points, ms) { return painter.step(points, ms); },
    show(target = own.ctx) {
      const b = painter.raster.takeBox();
      if (!b) return;
      painter.raster.copyTo(words, b);
      target.putImageData(image, 0, 0, b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1);
    },
  };
}

/** Largest frames that fit n cells into a box. `head` and `ratio`: height of a cell = head + width * ratio. `room` and `below`: width and height left for the words under a frame. */
export function fit(n, { x, y, w, h }, { head, ratio, gapX, gapY, max = Infinity, most = n }) {
  let best = null;
  for (let cols = 1; cols <= most; cols++) {
    const rows = Math.ceil(n / cols), size = Math.min(max, (w - (cols - 1) * gapX) / cols, ((h - (rows - 1) * gapY) / rows - head) / ratio);
    if (!best || size > best.size + 0.5) best = { cols, rows, size };
  }
  const { cols, rows } = best, size = Math.max(12, Math.floor(best.size)), cellH = head + size * ratio;
  const spareX = Math.max(0, w - cols * size) / Math.max(1, cols - 1), spareY = Math.max(0, h - rows * cellH) / (rows + 1);
  const stepX = size + Math.max(gapX, Math.min(spareX, Math.max(size * 0.4, 36))), stepY = cellH + Math.max(gapY, Math.min(spareY, size * 0.35));
  const top = y + (h - (rows - 1) * stepY - cellH) / 2;
  return { size, room: Math.round(stepX - 6), below: stepY - size * ratio, cells: Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
    return { x: Math.round(x + (w - (inRow - 1) * stepX - size) / 2 + (i % cols) * stepX), y: Math.round(top + row * stepY) };
  }) };
}

/**
 * @param {object} o
 * @param {(d: number) => object | null} o.get        the ink of a drawing
 * @param {(d: number) => number} o.version
 * @param {(seat: number) => string} o.name
 * @param {(seat: number) => string} [o.Name]            the same at the beginning of a line
 * @param {((seat: number) => string) | null} [o.flag]   markup. Only with three or four: then it matters who found the word
 * @param {(name: string) => void} o.sound
 * @param {MediaQueryList} o.calm                     prefers-reduced-motion
 */
export function createWall({ get, version, name, Name = name, flag = null, sound, calm }) {
  const node = el('div', { class: 'dg-wall', 'data-testid': 'dg-wall' });
  const studio = createStudio(again);
  let frames = [], entries = [], flying = new Set(), waiting = null, timer = 0, dead = false;

  /** The wrong guesses that stay with a drawing. */
  const saying = (e) => e.best.map((t, i) => el('i', flag ? { style: { '--them': `var(--p${e.who[i]})` } } : {}, t));
  /** Side by side, a long name makes room for a short one. */
  const person = (seat, called = name) => { const text = called(seat); return el('span', { class: 'dg-who-is', style: { flexShrink: text.length ** 3 } }, el('span', { html: flag(seat) }), el('b', {}, text)); };
  const found = (e) => (flag && e.lit ? e.finders : []);
  const looks = (e) => `${e.text}\n${e.best.join('\n')}\n${flag ? [e.artist, ...found(e)].map((seat) => name(seat) + flag(seat)).join() + e.who : ''}`;

  // ---------------------------------------------------------------- frames

  function build(total) {
    frames = Array.from({ length: total }, (_, i) => {
      const thumb = createCanvas({ width: THUMB.w, height: THUMB.h }, () => { f.painted = null; queue(); });
      const plate = el('span', { class: 'dg-plate' }), by = flag && el('span', { class: 'dg-found' }), said = el('span', { class: 'dg-said' });
      const button = el('button', { type: 'button', class: 'dg-frame', 'data-testid': `dg-frame-${i}`, 'data-wood': i % 4, 'data-state': 'empty', disabled: true, onclick: () => viewer.open(i) },
        el('span', { class: 'dg-picture' }, el('i', { class: 'dg-lamp' }), el('i', { class: 'dg-shine' }), thumb.canvas), plate, by, said);
      const f = { button, thumb, plate, by, said, painted: null, state: 'empty' };
      return f;
    });
    render(node, frames.map((f) => f.button));
  }

  /** Call with every state. `hold`: the number of a drawing that is still being celebrated. */
  function sync(list, total, hold = null) {
    if (frames.length !== total) build(total);
    entries = list;
    frames.forEach((f, i) => {
      const e = entries[i], away = !e || e.d === hold || flying.has(e.d), state = away ? 'empty' : e.lit ? 'lit' : 'dull';
      if (e) {
        const label = `${e.text}, drawn by ${name(e.artist)}${found(e).length ? `, found by ${names(found(e).map(name))}` : ''}`;
        if (f.button.title !== label) { f.button.title = label; f.button.setAttribute('aria-label', label); }
        if (f.words !== looks(e)) {
          f.words = looks(e);
          render(f.plate, e.text);
          if (flag) render(f.by, found(e).length > 0 && [el('span', { class: 'dg-found-lamp', html: ICONS.bulb }), found(e).map((seat) => person(seat, Name))]);
          render(f.said, saying(e));
        }
        f.button.dataset.by = e.artist;
        if (!away && f.painted !== version(e.d)) queue();
      }
      if (f.state !== state) { f.state = state; f.button.dataset.state = state; f.button.disabled = state === 'empty'; f.button.style.setProperty('--tilt', `${state === 'empty' ? 0 : tiltOf(i, e.lit)}deg`); }
    });
  }

  /** Thumbnails of drawings that changed or that this page has not painted yet, one short slice at a time. */
  function queue() { if (!timer && !dead) timer = setTimeout(work, 16); }
  /** All of them once more. */
  function again() { for (const f of frames) f.painted = null; queue(); }
  function work() {
    timer = 0;
    if (viewer.isOpen || dead) return;
    if (!waiting) {
      const i = frames.findIndex((f, k) => f.state !== 'empty' && f.painted !== version(entries[k].d) && get(entries[k].d));
      if (i < 0) return;
      waiting = { i, d: entries[i].d, v: version(entries[i].d) };
      studio.start(get(waiting.d));
    }
    if (studio.step(Infinity, 7)) {
      const { i, d, v } = waiting;
      waiting = null;
      studio.show();
      if (entries[i]?.d === d) copy(studio.ctx, frames[i].thumb.ctx);
      if (frames[i]) frames[i].painted = v;
    }
    queue();
  }
  /** Between contexts, because they know whether their canvas is lost (canvas.js). False if there is nothing to copy. */
  function copy(from, to) {
    if (from.isContextLost?.()) return false;
    const { width, height } = to.canvas;
    to.imageSmoothingQuality = 'high';
    to.clearRect(0, 0, width, height);
    to.drawImage(from.canvas, 0, 0, width, height);
    return true;
  }

  /**
   * A finished drawing leaves the easel for its frame.
   * @param {{ d: number, lit: boolean }} entry
   * @param {CanvasRenderingContext2D} from    the easel's canvas
   * @param {DOMRect} box                      where the paper is, relative to `layer`
   */
  function hang(entry, from, box, layer, onDone) {
    const i = entries.findIndex((e) => e.d === entry.d), f = frames[i];
    if (!f) return onDone();
    f.painted = copy(from, f.thumb.ctx) ? version(entry.d) : null; // null: painted from the ink as soon as it hangs
    const land = () => {
      flying.delete(entry.d);
      if (dead) return;
      sync(entries, frames.length);
      if (!calm.matches) f.button.classList.add('is-new');
      sound(entry.lit ? 'lamp' : 'toggle'); // the switch works, the light does not
      onDone();
    };
    const target = f.button.querySelector('canvas').getBoundingClientRect(), home = layer.getBoundingClientRect();
    if (calm.matches || document.hidden || !target.width) return land();
    flying.add(entry.d);
    const copyOf = createCanvas({ width: 640, height: 480 });
    copy(from, copyOf.ctx);
    const sheetOf = el('div', { class: 'dg-flying', style: { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` } }, copyOf.canvas);
    layer.append(sheetOf);
    const k = target.width / box.width, tilt = tiltOf(i, entry.lit); // from middle to middle
    const dx = target.x + target.width / 2 - home.x - box.x - box.width / 2, dy = target.y + target.height / 2 - home.y - box.y - box.height / 2;
    sheetOf.animate([
      { transform: 'none', easing: 'cubic-bezier(.3,0,.6,1)' },
      { transform: `translate(${dx * 0.12}px, ${dy * 0.12 - 26}px) scale(${1 - (1 - k) * 0.2}) rotate(${dx > 0 ? 5 : -5}deg)`, offset: 0.28, easing: 'cubic-bezier(.5,0,.2,1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(${tilt}deg)` },
    ], { duration: 950, fill: 'forwards' });
    setTimeout(() => { sheetOf.remove(); land(); }, 950);
  }

  // ---------------------------------------------------------------- one drawing, large

  const viewer = (() => {
    const large = createCanvas({ width: W, height: H }, repaint);
    const title = el('b'), said = el('span', { class: 'dg-said' }), credits = flag && el('span', { class: 'dg-credits', 'data-testid': 'dg-credits' });
    const arrow = (by, label) => el('button', { type: 'button', class: `dg-turn dg-turn--${by < 0 ? 'back' : 'on'}`, 'aria-label': label, 'data-testid': by < 0 ? 'dg-viewer-back' : 'dg-viewer-next', onclick: (e) => { e.stopPropagation(); step(by); } }, el('span', { html: ICONS.send }));
    const back = arrow(-1, 'Previous drawing'), on = arrow(1, 'Next drawing');
    const layer = el('div', { class: 'dg-viewer', role: 'dialog', 'aria-label': 'Drawing', tabindex: '-1', hidden: true, 'data-testid': 'dg-viewer', onclick: () => close() },
      el('div', { class: 'dg-large' }, el('div', { class: 'dg-large-art' }, large.canvas), el('div', { class: 'dg-large-text' }, title, credits, said)), back, on,
      el('button', { type: 'button', class: 'dg-close', 'aria-label': 'Close', 'data-testid': 'dg-viewer-close', html: ICONS.close }));
    let at = -1, raf = 0, returnTo = null;

    const near = (by) => { for (let i = at + by; i >= 0 && i < frames.length; i += by) if (frames[i].state !== 'empty') return i; return -1; };
    function step(by) { const i = near(by); if (i >= 0) open(i); }
    function open(i) {
      const e = entries[i], drawing = e && get(e.d);
      if (!drawing || frames[i].state === 'empty') return;
      if (layer.hidden) returnTo = document.activeElement;
      at = i;
      waiting = null; // the studio is mine now
      layer.hidden = false;
      layer.dataset.lit = e.lit ? '1' : '';
      layer.dataset.by = e.artist;
      layer.focus({ preventScroll: true });
      render(title, e.text);
      if (flag) render(credits, el('span', {}, 'drawn by ', person(e.artist)), found(e).length > 0 && el('span', {}, 'found by ', found(e).map((seat) => person(seat))));
      render(said, saying(e));
      back.disabled = near(-1) < 0;
      on.disabled = near(1) < 0;
      play({ ops: sheet(drawing) });
    }
    /** All its lines again, one after the other, in a few seconds. */
    function play(drawing) {
      cancelAnimationFrame(raf);
      large.ctx.clearRect(0, 0, W, H);
      studio.start(drawing);
      const points = drawing.ops.reduce((n, op) => n + 1 + (op.k === 's' ? count(op.p) : 0), 0);
      const ms = calm.matches ? 1 : clamp(wayOf(drawing) / 1.5, 2000, 8000);
      let before = performance.now(), owed = 0, done = 0;
      const tick = (now) => {
        const dt = Math.min(100, now - before);
        before = now;
        owed += points * dt / ms;
        const n = Math.floor(owed);
        owed -= n;
        done += n;
        const ready = !points || (n > 0 && studio.step(n, 14));
        studio.show(large.ctx);
        if (!ready && !dead) raf = requestAnimationFrame(tick); else layer.dataset.done = '1';
      };
      layer.dataset.done = '';
      raf = requestAnimationFrame(tick);
    }
    /** Opened right after a refresh, before the partner had sent the ink. */
    function changed(d) { if (!layer.hidden && entries[at]?.d === d) play({ ops: sheet(get(d)) }); }
    /** Only while it is open: otherwise the studio is painting something else. */
    function repaint() { if (!layer.hidden) { studio.painter.raster.markAll(); studio.show(large.ctx); } }
    function close() {
      if (layer.hidden) return;
      layer.hidden = true;
      cancelAnimationFrame(raf);
      returnTo?.focus?.({ preventScroll: true });
      queue();
    }
    const onKey = (e) => {
      if (layer.hidden) return;
      if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return { layer, open, close, changed, repaint, get isOpen() { return !layer.hidden; }, destroy() { cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); } };
  })();

  return {
    node, viewer: viewer.layer, studio, sync, hang, queue,
    openViewer: viewer.open, closeViewer: viewer.close,
    /** The ink of drawing d is different now. */
    changed(d) { viewer.changed(d); queue(); },
    /** Every picture again, from the ink. */
    repaint() { again(); viewer.repaint(); },
    get isViewing() { return viewer.isOpen; },
    /** Nothing in the air and every thumbnail painted. */
    get isSettled() { return !flying.size && !waiting && !timer; },
    get isFlying() { return flying.size > 0; },
    /** `still`: they are there at once and do not travel. */
    place({ size, room, cells }, still) {
      node.classList.toggle('is-still', still);
      node.style.setProperty('--f', `${size}px`);
      node.style.setProperty('--room', `${flag ? Math.min(room, size + 2 * Math.min(...cells.map((c) => c.x))) : room}px`); // wider than the picture, but with the longer lines for three or four not over the edge of the screen
      frames.forEach((f, i) => { const c = cells[i]; if (c) { f.button.style.left = `${c.x}px`; f.button.style.top = `${c.y}px`; } });
      if (still) { void node.offsetWidth; node.classList.remove('is-still'); }
    },
    destroy() { dead = true; clearTimeout(timer); viewer.destroy(); },
  };
}
