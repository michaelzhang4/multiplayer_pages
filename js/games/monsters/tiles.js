// The gem board on screen: gems that slide, burst and fall, and the gestures that swap them. Knows nothing about turns or monsters.
import { el } from '../../core/dom.js';
import { CELLS, H, W, areNeighbours, canSwap, decode } from './board.js';
import { ICE_SVG, gemSVG } from './art.js';

const NAMES = { F: 'fire', W: 'water', L: 'leaf', E: 'electric', C: 'cosmic', B: 'berry', '*': 'rainbow' };
const ARROWS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -W, ArrowDown: W };
const FALL = 'cubic-bezier(.45,.05,.75,.6)';
const CLEAR = 0.6; // of a cell. Every swap counts, so only a clear move onto the neighbour is one
const TAP = 0.22;  // as little as this is a tap, not a drag
const at = (i, dy = 0) => `translate(${(i % W) * 100}%, ${(Math.floor(i / W) + dy) * 100}%)`;

/**
 * @param {object} o
 * @param {string} o.sheet                   prefix of the gem sheet, see art.js
 * @param {object} o.pace                    see pace.js: wait(ms), run(node, frames, options), calm
 * @param {() => boolean} o.canPlay          is the board mine to touch right now?
 * @param {(a: number, b: number) => boolean} o.onSwap   tries the swap; false if it is not allowed
 */
export function createTiles({ sheet, pace, canPlay, onSwap }) {
  const layer = el('div', { class: 'mm-gems' });
  const cursor = el('div', { class: 'mm-cursor', hidden: true });
  const says = el('p', { class: 'mm-sr', 'aria-live': 'polite' });
  const node = el('div', { class: 'mm-board', role: 'application', tabindex: '0', 'aria-label': 'Gem board', 'data-testid': 'board' }, el('div', { class: 'mm-well' }, layer, cursor), says);
  let tiles = [];          // { node, gem } by cell
  let picked = -1;         // first of two clicked gems
  let focus = -1;          // keyboard cursor
  let shown = '';

  function tile(char, i, dy = 0) {
    const gem = char.toUpperCase(), frozen = char !== gem;
    const t = { gem, node: el('div', { class: 'mm-gem', 'data-gem': gem, html: gemSVG(sheet, gem) + (frozen ? ICE_SVG : '') }) };
    t.node.style.transform = at(i, dy);
    return t;
  }
  const place = (t, i) => { t.node.style.transform = at(i); t.node.dataset.cell = i; };

  /** The board as it is, at once. */
  function paint(text) {
    shown = text;
    tiles = [...text].map((char, i) => { const t = tile(char, i); t.node.dataset.cell = i; return t; });
    layer.replaceChildren(...tiles.map((t) => t.node));
    pick(-1);
  }

  // ---------------------------------------------------------------- animations

  async function swap(a, b, text, slow = false) {
    const pair = [tiles[a], tiles[b]], ms = slow ? 300 : pair.every((t) => t.node.style.translate) ? 60 : 170; // a drag has already put them there
    [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    shown = text;
    pick(-1);
    pair.forEach((t, k) => {
      const from = [a, b][k], to = [b, a][k];
      t.node.style.zIndex = k ? 1 : 2;
      t.slide?.cancel();
      pace.run(t.node, [{ transform: at(from), translate: t.node.style.translate || '0 0' }, { transform: at(to), translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(.3,.8,.3,1)' });
      t.node.style.translate = '';
      place(t, to);
    });
    await pace.wait(ms);
    for (const t of pair) t.node.style.zIndex = '';
  }

  const shake = (cells) => { for (const i of cells) if (tiles[i]) pace.run(tiles[i].node, [0, -7, 7, -5, 4, 0].map((d) => ({ translate: `${d}% 0` })), { duration: 280 }); };

  /** Marks cells for a moment, so that everybody sees what is about to go. */
  const mark = (cells, kind, on = true) => { for (const i of cells) tiles[i]?.node.classList.toggle(`is-${kind}`, on); };

  function burst(cells) {
    for (const i of cells) {
      const gone = tiles[i]?.node;
      if (!gone) continue;
      tiles[i] = null;
      delete gone.dataset.cell;
      if (pace.run(gone, [{ scale: 1, opacity: 1 }, { scale: 1.28, opacity: 1, offset: 0.35 }, { scale: 0.2, opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' })) pace.wait(240).then(() => gone.remove());
      else gone.remove();
    }
  }

  /** The gems above the gaps come down, new ones follow from the top. */
  async function fall(text) {
    let longest = 0;
    for (let x = 0; x < W; x++) {
      const column = Array.from({ length: H }, (_, y) => y * W + x), kept = column.filter((i) => tiles[i]).map((i) => [tiles[i], Math.floor(i / W)]);
      const missing = H - kept.length;
      if (!missing) continue;
      const next = [...Array.from({ length: missing }, (_, y) => [null, y - missing]), ...kept];
      next.forEach(([t, from], y) => {
        const i = y * W + x, way = y - from;
        if (!t) { t = tile(text[i], i, -way); layer.append(t.node); }
        tiles[i] = t;
        place(t, i);
        if (!way) return;
        const ms = 120 + 95 * Math.sqrt(way), delay = x * 8 + (H - 1 - y) * 14;
        longest = Math.max(longest, ms + delay);
        pace.run(t.node, [{ transform: at(i, -way), easing: FALL }, { transform: at(i), offset: 0.76 }, { transform: at(i, -0.07), offset: 0.88 }, { transform: at(i) }], { duration: ms * 1.3, delay, fill: 'backwards' });
      });
    }
    shown = text;
    await pace.wait(longest);
  }

  /** Some gems become others where they lie. */
  async function change(cells, text) {
    shown = text;
    cells.forEach((i, k) => {
      const old = tiles[i]?.node, t = tile(text[i], i);
      place(t, i);
      tiles[i] = t;
      if (old) old.replaceWith(t.node); else layer.append(t.node);
      pace.run(t.node, [{ scale: 0.2, rotate: '-90deg' }, { scale: 1.3, rotate: '10deg', offset: 0.6 }, { scale: 1, rotate: '0deg' }], { duration: 380, delay: k * 45, fill: 'backwards', easing: 'ease-out' });
    });
    await pace.wait(cells.length * 45 + 300);
  }

  /** Everything into the middle and out again as another board. */
  async function whirl(text) {
    const c = (W - 1) / 2, d = (H - 1) / 2, middle = `translate(${c * 100}%, ${d * 100}%)`;
    tiles.forEach((t, i) => { if (t) pace.run(t.node, [{ transform: at(i) }, { transform: `${middle} rotate(200deg) scale(.4)` }], { duration: 340, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }); });
    await pace.wait(330);
    paint(text);
    tiles.forEach((t, i) => pace.run(t.node, [{ transform: `${middle} rotate(-160deg) scale(.4)` }, { transform: at(i) }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1.1)' }));
    await pace.wait(400);
  }

  // ---------------------------------------------------------------- gestures: drag or swipe, or click two neighbours

  let held = null; // { id, i, x, y, moving, far, sideways, to, by, armed }

  const size = () => layer.getBoundingClientRect();
  const free = (a, b) => canSwap(decode(shown), a, b);
  function cellAt(x, y) {
    const r = size(), cx = Math.floor(((x - r.left) / r.width) * W), cy = Math.floor(((y - r.top) / r.height) * H);
    return cx < 0 || cy < 0 || cx >= W || cy >= H ? -1 : cy * W + cx;
  }
  function pick(i) {
    if (picked >= 0) tiles[picked]?.node.classList.remove('is-picked');
    picked = i;
    if (i >= 0) tiles[i]?.node.classList.add('is-picked');
  }
  /** Moves a gem off its place, or back onto it. */
  function slide(t, to = '') {
    if (!t) return;
    const from = t.node.style.translate || '0 0';
    t.slide?.cancel();
    t.node.style.translate = to;
    if (from !== (to || '0 0')) t.slide = pace.run(t.node, [{ translate: from }, { translate: to || '0 0' }], { duration: 110, easing: 'ease-out' });
  }
  function attempt(a, b) {
    pick(-1);
    if (onSwap(a, b)) return;
    slide(tiles[a]); slide(tiles[b]);
    const ice = [a, b].filter((i) => shown[i] !== shown[i].toUpperCase());
    shake(ice.length ? ice : [a, b]);
  }

  /** The gem follows the finger, its neighbour makes room. Past CLEAR both click into place: letting go now is the swap, going back is not. */
  function follow(ev) {
    const { i } = held, cell = size().width / W, dx = ev.clientX - held.x, dy = ev.clientY - held.y, far = Math.hypot(dx, dy);
    if (!held.moving && far < 5) return;
    held.moving = true;
    held.far = Math.max(held.far, far / cell);
    const [along, across] = held.sideways ? [dx, dy] : [dy, dx];
    if (held.sideways === null || Math.abs(across) > 1.25 * Math.abs(along)) held.sideways = Math.abs(dx) > Math.abs(dy); // the other way only if that is what it clearly is
    const way = held.sideways ? dx : dy, next = i + Math.sign(way) * (held.sideways ? 1 : W), to = areNeighbours(i, next) && tiles[next] ? next : -1;
    if (held.to !== to) slide(tiles[held.to]);
    const open = to >= 0 && free(i, to), by = Math.min(1, Math.abs(way) / cell), armed = open && by > (held.armed && held.to === to ? CLEAR - 0.12 : CLEAR);
    const px = Math.sign(way) * cell * (armed ? 1 : open ? by : by * 0.12), put = (n) => (held.sideways ? `${n}px 0` : `0 ${n}px`);
    for (const [t, n] of [[tiles[i], px], [tiles[to], -px]]) {
      if (!t) continue;
      if (armed !== held.armed) slide(t, put(n)); else if (!armed) { t.slide?.cancel(); t.node.style.translate = put(n); }
    }
    tiles[i].node.classList.toggle('is-armed', armed);
    Object.assign(held, { to, by, armed });
  }
  function drop(ev) {
    if (ev) follow(ev);
    const { i, to, by, far, armed } = held;
    held = null;
    tiles[i]?.node.classList.remove('is-held', 'is-armed');
    if (armed && ev) return attempt(i, to);
    slide(tiles[i]); slide(tiles[to]);
    if (!ev) return;
    if (far < TAP) return tap(i);
    if (to >= 0 && by > CLEAR) attempt(i, to); // frozen, or twice the same: this only shakes
  }
  function tap(i) {
    if (picked < 0) return pick(i);
    if (picked === i) return pick(-1);
    if (areNeighbours(picked, i)) return attempt(picked, i);
    pick(i);
  }

  node.addEventListener('pointerdown', (ev) => {
    if (held || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const i = cellAt(ev.clientX, ev.clientY);
    cursor.hidden = true;
    if (i < 0 || !tiles[i] || !canPlay()) return;
    held = { id: ev.pointerId, i, x: ev.clientX, y: ev.clientY, moving: false, far: 0, sideways: null, to: -1, by: 0, armed: false };
    try { node.setPointerCapture(ev.pointerId); } catch { /* a synthetic event */ }
    tiles[i].node.classList.add('is-held');
  });
  node.addEventListener('pointermove', (ev) => { if (held?.id === ev.pointerId) follow(ev); });
  node.addEventListener('pointerup', (ev) => { if (held?.id === ev.pointerId) drop(ev); });
  node.addEventListener('pointercancel', (ev) => { if (held?.id === ev.pointerId) drop(); });
  node.addEventListener('dragstart', (ev) => ev.preventDefault());

  /** Arrow keys walk, Enter or Space takes a gem, the next arrow swaps it. */
  node.addEventListener('keydown', (ev) => {
    const step = ARROWS[ev.key], take = ev.key === 'Enter' || ev.key === ' ';
    if ((!step && !take) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    if (focus < 0) focus = W * Math.floor(H / 2) + Math.floor(W / 2);
    else if (step) {
      const to = focus + step;
      if (to < 0 || to >= CELLS || !areNeighbours(focus, to)) return;
      if (picked === focus && canPlay()) { attempt(focus, to); focus = to; } else focus = to;
    }
    if (take && canPlay() && tiles[focus]) pick(picked === focus ? -1 : focus);
    cursor.hidden = false;
    cursor.style.transform = at(focus);
    says.textContent = `${NAMES[tiles[focus]?.gem] ?? 'gem'}, row ${Math.floor(focus / W) + 1}, column ${(focus % W) + 1}`;
  });
  node.addEventListener('blur', () => { cursor.hidden = true; });

  return {
    node, paint, swap, burst, fall, change, whirl, mark,
    get shown() { return shown; },
    /** The middle of a cell on screen, and its size. */
    spot(i) { const r = size(), s = r.width / W; return { x: r.left + ((i % W) + 0.5) * s, y: r.top + (Math.floor(i / W) + 0.5) * s, r: s / 2 }; },
    box: size,
    release() { if (held) drop(); pick(-1); },
  };
}
