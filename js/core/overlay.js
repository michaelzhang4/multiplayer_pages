// Shared drawing + the live cursors of the others over any board. API: see ARCHITECTURE.md "Overlay".
//
// Everything on screen lives in one "stage" element that is kept exactly over the board's box, so positions are board
// fractions and a mark lands on the same square for everybody at any size, zoom or scroll position.
//
// Two message types:
//   ov.cursor  volatile  { n, x, y, k }           k: 0 pointer, 1 pen, 2 touch; x null = left the board
//   ov         reliable  { t, ... }               t: s start, p points, e end, x erase, c clear, ping, hi, sync
// Strokes are identified by author seat + number. Numbers only grow (even across reloads), which lets "clear" say
// exactly which strokes it saw, so a line drawn at the same moment survives for everybody or for nobody. With three or four, "clear" or "erase" of one
// can be here before the stroke of another one it is about: what is gone stays gone.
import { el } from './dom.js';
import { safeColor } from './flags.js';
import { CURSORS, ICONS, toolCursor } from './overlay/art.js';
import { MAX_POINTS, MAX_STROKES, damp, fromWire, inkWidth, isStrokeNo, readPoints, strokePath, toWire, touches } from './overlay/ink.js';
import { useStyles } from './overlay/style.js';

const BATCH_MS = 40;        // live points are sent this often
const CURSOR_MS = 40;       // 25 cursor updates a second
const HOLD_MS = 4500;       // a finished "fade" stroke stays this long...
const FADE_MS = 700;        // ...and takes this long to go (matches the stylesheet)
const IDLE_MS = 7000;       // a cursor that stops is hidden after this
const TAP_MS = 300;         // shorter key press = toggle, longer = hold
const MODES = ['off', 'pen', 'erase'];
const PALETTE = ['#ff7a66', '#41cdbb', '#6db3ff', '#b4d95a'];
const MOST_GONE = 2000;     // strokes that are not wanted back
const SWALLOWED = ['pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'];
const KEPT_FROM_BOARD = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout', 'mousedown', 'mousemove', 'mouseup',
  'mouseover', 'mouseout', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'touchcancel'];

let keepNext = false; // remembered between matches while the page is open

export function createOverlay({ api, board, surface, toolbar = null, hotkey = 'd' }) {
  surface = surface ?? board;
  if (surface.matches('canvas, img, svg, video')) surface = surface.parentElement; // cannot hold children
  const seats = [0, 1, 2, 3].slice(0, Math.max(2, api.players?.length ?? 2));
  const me = seats.includes(api.seat) ? api.seat : 0;
  const others = seats.filter((seat) => seat !== me);
  const key = typeof hotkey === 'string' && hotkey ? hotkey.toLowerCase() : null;

  let mode = 'off';
  let dead = false;
  const modeFns = new Set();
  const ghosts = seats.map(() => false);
  const strokes = new Map();               // "seat:n" -> stroke, oldest first
  const newest = seats.map(() => 0);       // highest stroke number seen, by author
  const swept = seats.map(() => 0);        // up to this number everything has been cleared, by author
  const gone = new Set();                  // "seat:n" of what has been erased
  const offs = [];                         // api subscriptions
  const life = new AbortController();      // removes every listener at once
  const listen = (target, type, fn, opts) => target.addEventListener(type, fn, { ...opts, signal: life.signal });

  const timers = new Set();
  const later = (ms, fn) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id) => { if (id != null) { clearTimeout(id); timers.delete(id); } return null; };

  // ---- Elements ----------------------------------------------------------------------------------------------------

  const dropStyles = useStyles();
  const ink = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ink.setAttribute('class', 'mpo-ink');
  ink.setAttribute('aria-hidden', 'true');
  /** What I see of each of the others: their cursor, and the line they are drawing right now. */
  const theirs = new Map(others.map((seat) => {
    const tag = el('span', { class: 'mpo-tag' });
    const cursor = el('div', { class: `mpo-cursor mpo-${seat}`, 'aria-hidden': 'true', 'data-kind': 'arrow', 'data-testid': 'overlay-cursor' },
      el('div', { html: CURSORS.arrow + CURSORS.pen + CURSORS.ghost }), tag);
    return [seat, { seat, cursor, tag, line: null, online: false, on: false, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, seen: -1, idle: null }];
  }));
  const stage = el('div', { class: 'mpo-stage' }, ink, [...theirs.values()].map((t) => t.cursor));
  const layer = el('div', { class: 'mpo-layer', 'data-testid': 'overlay-layer' }, stage);
  const madeRelative = getComputedStyle(surface).position === 'static';
  if (madeRelative) surface.style.position = 'relative';
  const isolationBefore = surface.style.isolation;
  surface.style.isolation = 'isolate'; // our z-index stays inside: panels over the game remain above the layer
  surface.append(layer);

  // ---- Frames: nothing runs unless something moves -----------------------------------------------------------------

  let raf = 0, lastFrame = 0, still = 9;
  const dirty = new Set();                 // strokes whose shape must be rebuilt
  const wake = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
  function frame(now) {
    raf = 0;
    const dt = lastFrame ? Math.min(.05, Math.max(.001, (now - lastFrame) / 1000)) : 1 / 60;
    let busy = locate();
    for (const t of theirs.values()) if (reveal(t)) busy = true;
    for (const s of dirty) paint(s);
    dirty.clear();
    for (const t of theirs.values()) if (glide(t, dt)) busy = true;
    lastFrame = busy ? now : 0;
    if (busy) wake();
  }

  // ---- Where the board is ------------------------------------------------------------------------------------------

  const geo = { x: 0, y: 0, w: 0, h: 0, sl: 0, st: 0 };
  /** Keeps the stage on the board. Returns true while the board is moving, so transitions are followed to their end. */
  function locate() {
    if (layer.parentNode !== surface) surface.append(layer); // the game re-rendered its surface
    const sl = surface.scrollLeft, st = surface.scrollTop;
    if (sl !== geo.sl || st !== geo.st) {
      geo.sl = sl; geo.st = st;
      layer.style.transform = sl || st ? `translate(${sl}px, ${st}px)` : '';
    }
    const b = board.getBoundingClientRect(), l = layer.getBoundingClientRect();
    const sx = l.width / layer.offsetWidth || 1, sy = l.height / layer.offsetHeight || 1; // a scaled ancestor
    const x = (b.left - l.left) / sx, y = (b.top - l.top) / sy, w = b.width / sx, h = b.height / sy;
    const resized = Math.abs(w - geo.w) > .05 || Math.abs(h - geo.h) > .05;
    if (!resized && Math.abs(x - geo.x) < .05 && Math.abs(y - geo.y) < .05) return ++still < 3;
    Object.assign(geo, { x, y, w, h });
    still = 0;
    stage.style.transform = `translate(${x}px, ${y}px)`;
    if (resized) {
      stage.style.width = `${w}px`;
      stage.style.height = `${h}px`;
      for (const s of strokes.values()) dirty.add(s);
    }
    for (const t of theirs.values()) placeCursor(t);
    return true;
  }
  const moved = () => { still = 0; wake(); };

  /** Event -> board fraction, or null while the board has no size. */
  function where(e) {
    const b = board.getBoundingClientRect();
    return b.width && b.height ? { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height } : null;
  }

  const resizes = new ResizeObserver(() => {
    if (geo.sl || geo.st) { layer.style.transform = ''; geo.sl = geo.st = 0; } // let a shrunken scroll area shrink
    moved();
  });
  resizes.observe(surface);
  if (board !== surface) resizes.observe(board);
  const changes = new MutationObserver(moved); // zoom by CSS transform, or a re-render that dropped our layer
  changes.observe(surface, { childList: true, attributes: true, attributeFilter: ['style', 'class'] });
  for (let n = board; n && n !== surface && surface.contains(n); n = n.parentElement) changes.observe(n, { attributes: true, attributeFilter: ['style', 'class'] });
  listen(document, 'scroll', moved, { capture: true, passive: true });
  listen(surface, 'transitionrun', (e) => { if (!layer.contains(e.target)) moved(); });
  listen(surface, 'transitionend', (e) => { if (!layer.contains(e.target)) moved(); });

  // ---- Colours and names -------------------------------------------------------------------------------------------

  // Ask for drawings that are still up, at the start and whenever somebody comes back (one of us may have reloaded).
  // Repeated until answered: the others may not have opened the game yet. Each time it is the turn of another one to answer.
  let asking = null;
  function askForInk(tries = 5) {
    tell('hi', { k: 5 - tries });
    asking = tries > 1 ? later(2000, () => askForInk(tries - 1)) : null;
  }

  const colorOf = (seat) => safeColor(api.players?.[seat]?.color, PALETTE[seat]);
  function dress() {
    for (const seat of seats) {
      const c = colorOf(seat);
      layer.style.setProperty(`--mpo-c${seat}`, c);
      layer.style.setProperty(`--mpo-i${seat}`, inkOn(c));
    }
    toolbar?.style.setProperty('--mpo-me', colorOf(me));
    let back = false;
    for (const t of theirs.values()) {
      const p = api.players?.[t.seat], here = p?.connected !== false;
      t.tag.textContent = (typeof p?.name === 'string' && p.name.trim().slice(0, 24)) || 'Partner';
      if (!here) { hideCursor(t); endLine(t); } else if (!t.online) back = true;
      t.online = here;
    }
    if (back || ![...theirs.values()].some((t) => t.online)) asking = cancel(asking);
    if (back) askForInk();
    showMode();
  }

  // ---- Strokes -----------------------------------------------------------------------------------------------------

  const idOf = (seat, n) => `${seat}:${n}`;
  function addStroke(seat, n, keep, pts, live) {
    const id = idOf(seat, n);
    let count = 0, oldest = null;
    for (const s of strokes.values()) if (s.seat === seat) { count++; oldest ??= s; }
    if (count >= MAX_STROKES) removeStroke(oldest);
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    node.setAttribute('class', `mpo-${seat}`);
    ink.append(node);
    const s = { id, seat, n, keep, pts, live, node, px: [], box: null, queue: [], ending: false, timer: null };
    strokes.set(id, s);
    newest[seat] = Math.max(newest[seat], n);
    dirty.add(s); wake(); showTools();
    return s;
  }
  function removeStroke(s) {
    if (!s || !strokes.delete(s.id)) return;
    forgo(s.id);
    cancel(s.timer);
    dirty.delete(s);
    const t = theirs.get(s.seat);
    if (t?.line === s) t.line = null;
    if (drag?.stroke === s) { drag.stroke = null; buffer = []; } // erased under the pen: the line goes on as a new one
    s.node.setAttribute('class', `mpo-${s.seat} mpo-gone`);
    later(150, () => s.node.remove());
    showTools();
  }
  const forgo = (id) => { gone.add(id); if (gone.size > MOST_GONE) gone.delete(gone.values().next().value); };
  /** Is there still a place for it, or has somebody erased it before it got here? */
  const isWanted = (seat, n) => isStrokeNo(n) && !strokes.has(idOf(seat, n)) && !gone.has(idOf(seat, n)) && n > swept[seat];
  function finish(s) {
    s.live = false;
    dirty.add(s); wake();
    if (s.keep) return;
    s.timer = later(HOLD_MS, () => {
      s.node.classList.add('mpo-fade');
      s.timer = later(FADE_MS, () => { strokes.delete(s.id); dirty.delete(s); s.node.remove(); showTools(); });
    });
  }
  function paint(s) {
    const { pts } = s, px = new Array(pts.length), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pts.length; i += 2) {
      const x = px[i] = pts[i] * geo.w, y = px[i + 1] = pts[i + 1] * geo.h;
      if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    }
    s.px = px; s.box = box;
    s.node.setAttribute('d', geo.w ? strokePath(px, inkWidth(geo.w, geo.h), !s.live) : '');
  }

  // ---- Drawing and erasing -----------------------------------------------------------------------------------------

  let drag = null;        // { id, erase, right, stroke, x, y (board px of the last point), touch }
  let buffer = [];        // wire points of my live stroke that were not sent yet
  let batch = null;
  let inertUntil = 0;     // swallow the context menu that follows a right-drag

  const hot = () => mode !== 'off' || ghosts[me];
  const tell = (t, more, opts) => api.send('ov', { t, ...more }, opts);

  function flush() {
    batch = cancel(batch);
    const s = drag?.stroke;
    if (!s || !buffer.length) return;
    tell(s.told ? 'p' : 's', { i: s.n, k: s.keep ? 1 : 0, p: buffer });
    s.told = true;
    buffer = [];
  }
  function startStroke(x, y) {
    drag.stroke = addStroke(me, Math.max(newest[me] + 1, swept[me] + 1, Date.now()), keepNext, [], true);
    addPoint(x, y);
    flush();
  }
  function addPoint(x, y) {
    const s = drag.stroke;
    s.pts.push(x, y);
    buffer.push(toWire(x), toWire(y));
    drag.x = x * geo.w; drag.y = y * geo.h;
    dirty.add(s); wake();
    batch ??= later(BATCH_MS, () => { batch = null; flush(); });
  }
  function endStroke() {
    const s = drag?.stroke;
    if (!s) return;
    flush();
    tell('e', { i: s.n });
    drag.stroke = null;
    finish(s);
  }
  function eraseAlong(x, y) {
    const px = x * geo.w, py = y * geo.h, r = (drag.touch ? 16 : 10) + inkWidth(geo.w, geo.h) / 2;
    const gone = [];
    for (const s of strokes.values()) {
      const b = s.box;
      if (!b || Math.max(px, drag.x) < b[0] - r || Math.min(px, drag.x) > b[2] + r || Math.max(py, drag.y) < b[1] - r || Math.min(py, drag.y) > b[3] + r) continue;
      if (touches(s.px, drag.x, drag.y, px, py, r)) gone.push(s);
    }
    drag.x = px; drag.y = py;
    if (!gone.length) return;
    for (const s of gone) removeStroke(s);
    tell('x', { d: gone.map((s) => [s.seat, s.n]) });
  }

  // One finger draws, two fingers move a board that is larger than the screen.
  const fingers = new Map(); // pointerId -> [clientX, clientY]
  let pan = null;            // last centre of the two fingers
  const centre = () => { const f = [...fingers.values()]; return [0, 1].map((k) => f.reduce((sum, p) => sum + p[k], 0) / f.length); };
  function startPan() {
    const s = drag?.stroke;
    if (s && performance.now() - drag.at < 400) { removeStroke(s); if (s.told) tell('x', { d: [[s.seat, s.n]] }); } // the first finger did not mean to draw
    endStroke();
    drag = null;
    leave();
    pan = centre();
  }
  function movePan() {
    const [x, y] = centre(), dx = pan[0] - x, dy = pan[1] - y;
    pan = [x, y];
    const below = document.elementsFromPoint(x, y).find((n) => surface.contains(n) && !layer.contains(n)) ?? surface;
    for (let n = below; n; n = n.parentElement) {
      const left = n.scrollLeft, top = n.scrollTop;
      if (/auto|scroll/.test(getComputedStyle(n).overflow)) n.scrollBy({ left: dx, top: dy, behavior: 'instant' });
      if (n.scrollLeft !== left || n.scrollTop !== top) return;
    }
  }

  listen(layer, 'pointerdown', (e) => {
    if (e.pointerType === 'touch' && hot()) {
      if (e.isPrimary) fingers.clear();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2) { e.preventDefault(); startPan(); return; }
      if (fingers.size > 2) return;
    }
    if (drag || !hot() || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
    const p = where(e);
    if (!p) return;
    e.preventDefault();
    locate();
    try { layer.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const right = e.button === 2 || e.button === 5; // 5: the eraser end of a stylus
    drag = { id: e.pointerId, right, erase: right || mode === 'erase', stroke: null, x: p.x * geo.w, y: p.y * geo.h, touch: e.pointerType === 'touch', at: performance.now() };
    if (held) held.used = true;
    if (right) showMode();
    if (drag.erase) eraseAlong(p.x, p.y); else startStroke(p.x, p.y);
    if (drag.touch) share(p);
  });
  listen(layer, 'pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pan) { if (fingers.has(e.pointerId)) movePan(); return; }
    if (!drag || e.pointerId !== drag.id || drag.over) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const c of all.length ? all : [e]) {
      const p = where(c);
      if (!p) continue;
      if (drag.erase) { eraseAlong(p.x, p.y); continue; }
      const s = drag.stroke;
      if (s && s.pts.length >= MAX_POINTS * 2) { // very long line: carry on in a fresh stroke
        const [lx, ly] = s.pts.slice(-2);
        endStroke();
        startStroke(lx, ly);
      }
      if (!drag.stroke) { startStroke(p.x, p.y); continue; }
      if (Math.hypot(p.x * geo.w - drag.x, p.y * geo.h - drag.y) < 2.2) continue;
      // Ease towards the pointer: takes the jitter out of slow mouse movement.
      const lx = drag.x / geo.w, ly = drag.y / geo.h;
      addPoint(lx + (p.x - lx) * .7, ly + (p.y - ly) * .7);
    }
    if (drag.touch) { const p = where(e); if (p) share(p); }
  });
  const release = (e) => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pan = null;
    if (!drag || e.pointerId !== drag.id) return;
    const { stroke: s, right, touch } = drag;
    if (s && e.type === 'pointerup') {
      const p = where(e);
      if (p && Math.hypot(p.x * geo.w - drag.x, p.y * geo.h - drag.y) > .8) addPoint(p.x, p.y);
    }
    endStroke();
    drag = null;
    if (right) { inertUntil = performance.now() + 300; showMode(); }
    if (touch) later(500, () => { if (!drag) leave(); });
  };
  listen(layer, 'pointerup', release);
  listen(layer, 'pointercancel', release);
  listen(layer, 'lostpointercapture', release);
  // The layer may sit inside the board: what happens on it is not the board's business.
  for (const type of KEPT_FROM_BOARD) {
    listen(layer, type, (e) => {
      e.stopPropagation();
      // No focus change, and no scrolling, zooming or magnifier where touch-action is not enough.
      if (e.cancelable && (type === 'mousedown' || type === 'touchstart' || type === 'touchmove')) e.preventDefault();
    }, { passive: false });
  }
  listen(window, 'contextmenu', (e) => {
    if (drag || performance.now() < inertUntil || (hot() && e.target === layer)) e.preventDefault();
  }, { capture: true });
  listen(layer, 'wheel', (e) => { // the layer is on top while drawing, so hand scroll and zoom gestures to what is below
    e.stopPropagation();
    const under = document.elementsFromPoint(e.clientX, e.clientY).find((n) => surface.contains(n) && !layer.contains(n));
    if (!under) return;
    if (!under.dispatchEvent(new WheelEvent('wheel', e))) { e.preventDefault(); return; }
    for (let n = under; n && n !== surface && !e.ctrlKey; n = n.parentElement) {
      const before = n.scrollLeft + n.scrollTop;
      const unit = e.deltaMode === 1 ? 32 : 1;
      if (/auto|scroll/.test(getComputedStyle(n).overflow)) n.scrollBy((e.shiftKey ? e.deltaY : e.deltaX) * unit, e.shiftKey ? 0 : e.deltaY * unit);
      if (n.scrollLeft + n.scrollTop !== before) { e.preventDefault(); return; }
    }
  }, { passive: false });

  function setMode(next) {
    if (dead || !MODES.includes(next) || next === mode) return;
    if (drag) { endStroke(); if (!ghosts[me] || next !== 'off') drag.over = true; }
    mode = next;
    showMode(); showTools();
    for (const fn of [...modeFns]) fn(mode);
  }
  function showMode() {
    const erasing = drag?.erase || mode === 'erase';
    layer.dataset.mode = mode;
    layer.toggleAttribute('data-hot', hot());
    layer.style.cursor = hot() ? toolCursor(erasing ? 'erase' : ghosts[me] && mode === 'off' ? 'ghost' : 'pen', colorOf(me)) : '';
  }
  function undo() {
    const mine = [...strokes.values()].filter((s) => s.seat === me).pop();
    if (!mine) return;
    removeStroke(mine);
    tell('x', { d: [[mine.seat, mine.n]] });
  }
  function clear() {
    if (dead || !strokes.size) return;
    for (const s of [...strokes.values()]) removeStroke(s);
    tell('c', { u: [...newest] });
  }

  // ---- Keys --------------------------------------------------------------------------------------------------------

  let held = null; // { from: mode before the press, at, used }
  const typing = (n) => n instanceof Element && (n.isContentEditable || !!n.closest('input:not([type=checkbox], [type=radio], [type=range], [type=button]), textarea, select'));
  listen(window, 'keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || typing(e.target)) return;
    if (e.key === 'Escape' && mode !== 'off') { held = null; setMode('off'); e.preventDefault(); return; }
    if (!key || e.key.toLowerCase() !== key || e.repeat || held) return;
    held = { from: mode, at: performance.now(), used: false };
    setMode('pen');
  });
  const letGo = (lost) => {
    if (!held) return;
    const { from, at, used } = held;
    held = null;
    const tap = !lost && !used && performance.now() - at < TAP_MS;
    if (!tap) setMode(from);                       // it was a hold: back to what it was
    else if (from === 'pen') setMode('off');       // a tap toggles
  };
  listen(window, 'keyup', (e) => { if (key && e.key.toLowerCase() === key) letGo(false); });
  listen(window, 'blur', () => letGo(true));
  listen(document, 'visibilitychange', () => { if (document.hidden) { letGo(true); leave(); } });

  // ---- My cursor ---------------------------------------------------------------------------------------------------

  let beat = Date.now(), lastSent = 0, spot = null, cursorTimer = null, settle = null;
  function share(p) {
    spot = p;
    settle = cancel(settle);
    const wait = CURSOR_MS - (performance.now() - lastSent);
    if (wait <= 0) sendCursor(); else cursorTimer ??= later(wait, sendCursor);
  }
  function sendCursor() {
    cursorTimer = cancel(cursorTimer);
    if (!spot) return;
    lastSent = performance.now();
    api.send('ov.cursor', { n: ++beat, x: toWire(spot.x), y: toWire(spot.y), k: mode === 'pen' ? 1 : 0 }, { volatile: true });
    // Volatile messages can get lost, so repeat the resting position once.
    settle ??= later(180, () => { settle = null; if (spot) api.send('ov.cursor', { n: ++beat, x: toWire(spot.x), y: toWire(spot.y), k: mode === 'pen' ? 1 : 0 }, { volatile: true }); });
  }
  function leave() {
    cursorTimer = cancel(cursorTimer); settle = cancel(settle);
    if (!spot) return;
    spot = null;
    api.send('ov.cursor', { n: ++beat, x: null });
  }
  listen(surface, 'pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const p = where(e);
    if (p) share(p);
  }, { capture: true, passive: true });
  listen(surface, 'pointerdown', (e) => { // a finger has no hover: show where it touched
    if (e.pointerType !== 'touch' || hot()) return;
    const p = where(e);
    if (p) api.send('ov.cursor', { n: ++beat, x: toWire(p.x), y: toWire(p.y), k: 2 }, { volatile: true });
  }, { capture: true, passive: true });
  listen(surface, 'pointerleave', (e) => { if (e.pointerType !== 'touch' && !drag) leave(); });

  // ---- The cursors of the others -----------------------------------------------------------------------------------

  function placeCursor({ cursor, x: at, y: down }) {
    const x = at * geo.w, y = down * geo.h;
    cursor.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    cursor.toggleAttribute('data-flip-x', x + geo.x > layer.clientWidth - 120);
    cursor.toggleAttribute('data-flip-y', y + geo.y > layer.clientHeight - 44);
  }
  function glide(c, dt) {
    if (!c.on || (c.x === c.tx && c.y === c.ty)) return false;
    [c.x, c.vx] = damp(c.x, c.tx, c.vx, .07, dt);
    [c.y, c.vy] = damp(c.y, c.ty, c.vy, .07, dt);
    const gap = Math.hypot((c.x - c.tx) * geo.w, (c.y - c.ty) * geo.h), speed = Math.hypot(c.vx * geo.w, c.vy * geo.h);
    if (gap < .15 && speed < 4) { c.x = c.tx; c.y = c.ty; c.vx = c.vy = 0; }
    if (ghosts[c.seat]) { // the ghost looks where it is going
      const k = 1.6 / Math.max(160, speed);
      c.cursor.style.setProperty('--ex', `${(c.vx * geo.w * k).toFixed(2)}px`);
      c.cursor.style.setProperty('--ey', `${(c.vy * geo.h * k).toFixed(2)}px`);
    }
    placeCursor(c);
    return true;
  }
  function hideCursor(c) {
    c.idle = cancel(c.idle);
    c.on = false;
    c.cursor.removeAttribute('data-on');
  }
  function showCursor(c, x, y, kind, stay = IDLE_MS) {
    if (!c.on || x !== c.tx || y !== c.ty) { c.idle = cancel(c.idle); c.idle = later(stay, () => hideCursor(c)); }
    c.cursor.dataset.kind = ghosts[c.seat] ? 'ghost' : kind;
    c.tx = x; c.ty = y;
    if (!c.on) { c.on = true; c.x = x; c.y = y; c.vx = c.vy = 0; placeCursor(c); c.cursor.setAttribute('data-on', ''); }
    wake();
  }

  // ---- Marks: pings and touches ------------------------------------------------------------------------------------

  const marks = new Set();
  function mark(kind, seat, x, y) {
    if (marks.size >= 8) { const first = marks.values().next().value; marks.delete(first); first.remove(); }
    const node = el('div', { class: `mpo-mark mpo-${kind} mpo-${seat}`, 'aria-hidden': 'true', style: { left: `${x * 100}%`, top: `${y * 100}%` } },
      ...Array.from({ length: kind === 'ping' ? 3 : 1 }, () => el('i')));
    marks.add(node);
    stage.append(node);
    moved();
    later(1300, () => { marks.delete(node); node.remove(); });
  }
  let lastPing = -Infinity;
  function ping(x, y) {
    if (dead || !Number.isFinite(x) || !Number.isFinite(y) || performance.now() - lastPing < 120) return;
    lastPing = performance.now();
    const wx = toWire(x), wy = toWire(y);
    mark('ping', me, fromWire(wx), fromWire(wy));
    api.sound?.('ping');
    tell('ping', { x: wx, y: wy });
  }
  let swallow = false; // Alt+click is ours: the game must not see any part of it
  listen(window, 'pointerdown', (e) => {
    swallow = false;
    if (!e.altKey || e.button !== 0 || !surface.contains(e.target) || toolbar?.contains(e.target)) return;
    const p = where(e);
    if (!p) return;
    swallow = true;
    e.preventDefault(); e.stopImmediatePropagation();
    ping(p.x, p.y);
  }, { capture: true });
  for (const type of SWALLOWED) {
    listen(window, type, (e) => {
      if (!swallow) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      if (type === 'click') swallow = false;
    }, { capture: true, passive: false });
  }

  // ---- Messages from the others (untrusted) ------------------------------------------------------------------------

  function endLine(t) {
    const s = t.line;
    if (!s) return;
    t.line = null;
    s.pts.push(...s.queue.splice(0));
    finish(s);
  }
  /** Points arrive in bursts; let the line grow smoothly instead of jumping. */
  function reveal(t) {
    const s = t.line;
    if (!s) return false;
    if (s.queue.length) {
      s.pts.push(...s.queue.splice(0, Math.max(2, Math.ceil(s.queue.length / 8) * 2)));
      dirty.add(s);
    }
    if (s.queue.length) return true;
    if (s.ending) endLine(t);
    return false;
  }
  function grow(s, raw) {
    s.queue.push(...readPoints(raw, MAX_POINTS - (s.pts.length + s.queue.length) / 2));
    wake();
  }
  const receive = {
    s(m, t) {
      if (!isWanted(t.seat, m.i)) return;
      endLine(t);
      const pts = readPoints(m.p);
      if (!pts.length) return;
      t.line = addStroke(t.seat, m.i, m.k === 1, pts.splice(0, 2), true);
      t.line.queue = pts;
    },
    p(m, { line }) { if (line && line.n === m.i) grow(line, m.p); },
    e(m, t) { if (t.line && t.line.n === m.i) { t.line.ending = true; if (document.hidden) endLine(t); else wake(); } },
    x(m) {
      if (!Array.isArray(m.d)) return;
      for (const pair of m.d.slice(0, MAX_STROKES * 2)) {
        if (!Array.isArray(pair) || !seats.includes(pair[0]) || !isStrokeNo(pair[1])) continue;
        const id = idOf(pair[0], pair[1]);
        if (strokes.has(id)) removeStroke(strokes.get(id)); else forgo(id);
      }
    },
    c(m) {
      if (!Array.isArray(m.u)) return;
      for (const seat of seats) if (isStrokeNo(m.u[seat])) swept[seat] = Math.max(swept[seat], m.u[seat]);
      for (const s of [...strokes.values()]) if (s.n <= swept[s.seat]) removeStroke(s); // the others were drawn after they pressed Clear
    },
    ping(m, { seat }) {
      const x = fromWire(m.x), y = fromWire(m.y);
      if (x === null || y === null) return;
      mark('ping', seat, x, y);
      api.sound?.('ping');
    },
    hi(m, { seat: from }) { // somebody (re)loaded: one of us hands over what is still on the board
      const able = seats.filter((seat) => seat !== from && (seat === me || theirs.get(seat).online));
      if (able[(isStrokeNo(m.k) ? m.k : 0) % able.length] === me) {
        const list = [...strokes.values()].filter((s) => s.keep && !s.live);
        let part = [], size = 0;
        const post = () => { tell('sync', { s: part }, { to: from }); part = []; size = 0; }; // sent even when empty: it is the answer
        for (const s of list) {
          if (size && size + s.pts.length > 1600) post();
          part.push({ a: s.seat, i: s.n, p: s.pts.map(toWire) });
          size += s.pts.length;
        }
        post();
      }
      const s = drag?.stroke;
      if (s) { buffer = []; s.told = true; tell('s', { i: s.n, k: s.keep ? 1 : 0, p: s.pts.map(toWire) }); }
    },
    sync(m) {
      asking = cancel(asking);
      if (!Array.isArray(m.s)) return;
      for (const r of m.s.slice(0, MAX_STROKES)) {
        if (!r || !seats.includes(r.a) || !isWanted(r.a, r.i)) continue;
        const pts = readPoints(r.p);
        if (pts.length) addStroke(r.a, r.i, true, pts, false);
      }
    },
  };
  offs.push(api.on('ov', (m, from) => {
    const t = theirs.get(from);
    if (dead || !t || !m || typeof m !== 'object' || typeof m.t !== 'string' || !Object.hasOwn(receive, m.t)) return;
    receive[m.t](m, t);
  }));
  offs.push(api.on('ov.cursor', (m, from) => {
    const t = theirs.get(from);
    if (dead || !t || !m || typeof m !== 'object' || !Number.isFinite(m.n) || m.n <= t.seen) return;
    t.seen = m.n; // late volatile messages are dropped
    if (m.x === null) { hideCursor(t); return; }
    const x = fromWire(m.x), y = fromWire(m.y);
    if (x === null || y === null) return;
    if (m.k === 2 && !ghosts[from]) mark('touch', from, x, y);
    else showCursor(t, x, y, m.k === 1 ? 'pen' : 'arrow', m.k === 2 ? 1500 : IDLE_MS);
  }));
  offs.push(api.onPlayers?.(dress));

  // ---- Toolbar -----------------------------------------------------------------------------------------------------

  const hint = key ? key.toUpperCase() : null;
  const button = (id, cls, label, title, onclick, extra = {}) => el('button', {
    type: 'button', class: cls, 'aria-label': label, title, 'data-testid': `overlay-${id}`, html: ICONS[id], onclick,
    onmousedown: (e) => e.preventDefault(), // keep keyboard focus on the game
    ...extra,
  });
  const tools = toolbar && {
    pen: button('pen', 'btn mpo-pen', 'Draw', hint ? `Draw (${hint}: tap to switch on, hold to draw only while held)` : 'Draw', () => setMode(mode === 'pen' ? 'off' : 'pen'),
      { html: `${ICONS.pen}<span class="mpo-label">Draw</span>${hint ? `<kbd class="kbd mpo-key">${hint}</kbd>` : ''}`, ...(hint ? { 'aria-keyshortcuts': hint } : {}) }),
    erase: button('erase', 'icon-btn', 'Erase', 'Erase lines (or right-drag while drawing)', () => setMode(mode === 'erase' ? 'off' : 'erase')),
    keep: button('keep', 'icon-btn', 'Keep my lines', '', () => { keepNext = !keepNext; showTools(); }),
    undo: button('undo', 'icon-btn', 'Undo my last line', 'Undo my last line', undo),
    clear: button('clear', 'icon-btn', 'Clear all lines', `Clear all lines for ${seats.length > 2 ? 'everybody' : 'both of you'}`, clear),
  };
  const bar = tools && el('div', { class: 'mpo-tools', role: 'group', 'aria-label': 'Drawing tools' },
    tools.pen, el('div', { class: 'mpo-extra' }, tools.erase, tools.keep, tools.undo, tools.clear));
  if (bar) {
    toolbar.append(bar);
    if (surface.contains(toolbar) && !board.contains(toolbar)) { // stay reachable above the layer
      if (getComputedStyle(toolbar).position === 'static') toolbar.style.position = 'relative';
      toolbar.style.zIndex = '41';
    }
  }
  function showTools() {
    if (!tools || dead) return;
    tools.pen.setAttribute('aria-pressed', String(mode === 'pen'));
    tools.erase.setAttribute('aria-pressed', String(mode === 'erase'));
    tools.keep.setAttribute('aria-pressed', String(keepNext));
    tools.keep.title = keepNext ? 'Lines stay until erased. Click to let them fade' : 'Lines fade after a few seconds. Click to keep them';
    let mine = false;
    for (const s of strokes.values()) if (s.seat === me) { mine = true; break; }
    tools.undo.disabled = !mine;
    tools.clear.disabled = !strokes.size;
    bar.toggleAttribute('data-idle', mode === 'off' && !ghosts[me] && !strokes.size); // nothing to erase, undo or clear: a game may tuck those away
  }

  // ---- Start and stop ----------------------------------------------------------------------------------------------

  dress(); showTools(); moved();

  return {
    get mode() { return mode; },
    setMode,
    onMode(fn) { modeFns.add(fn); return () => modeFns.delete(fn); },
    setGhost(seat, on) {
      if (dead || !seats.includes(seat) || ghosts[seat] === !!on) return;
      ghosts[seat] = !!on;
      if (seat !== me) theirs.get(seat).cursor.dataset.kind = on ? 'ghost' : 'arrow';
      else { if (!hot() && drag) { endStroke(); drag.over = true; } showMode(); showTools(); }
    },
    ping,
    clear,
    /** Call after moving or scaling the board in a way the browser does not report. Rarely needed. */
    refresh: moved,
    destroy() {
      if (dead) return;
      leave();
      endStroke();
      dead = true;
      life.abort();
      for (const id of timers) clearTimeout(id);
      timers.clear();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resizes.disconnect(); changes.disconnect();
      for (const off of offs) if (typeof off === 'function') off();
      modeFns.clear(); strokes.clear(); marks.clear(); dirty.clear();
      layer.remove(); bar?.remove();
      if (madeRelative) surface.style.position = '';
      surface.style.isolation = isolationBefore;
      dropStyles();
    },
  };
}

/** Readable text colour on a #rrggbb background. */
function inkOn(hex) {
  const f = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c) : hex.slice(1).match(/../g);
  const [r, g, b] = f.map((h) => { const v = parseInt(h, 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .19 ? '#12141c' : '#ffffff';
}
