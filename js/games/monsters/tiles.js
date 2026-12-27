// The gem board on screen: gems that slide, burst and fall, and the gestures that swap them. Knows nothing about turns or monsters.
import { el } from '../../core/dom.js';
import { CELLS, GEM_NAMES, H, W, areNeighbours, canSwap, decode } from './board.js';
import { ICE_SVG, gemSVG } from './art.js';

const ARROWS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -W, ArrowDown: W };
const FALL = 'cubic-bezier(.45,.05,.75,.6)';
const CLEAR = 0.6; // of a cell. Every swap counts, so only a clear move onto the neighbour is one
const TAP = 0.22;  // as little as this is a tap, not a drag
const at = (i, dy = 0) => `translate(${(i % W) * 100}%, ${(Math.floor(i / W) + dy) * 100}%)`;
/** A gem of cell i, moved by so many cells, turned and scaled about its own middle. `scale` would do that about the corner of the board. */
const posed = (i, { x = 0, y = 0, turn = 0, size = 1, wide = size } = {}) => `${at(i)} translate(${x * 100}%, ${y * 100}%) rotate(${turn}deg) scale(${wide}, ${size})`;
/** How a gem goes if nothing else is said, see burst(). */
const POP = { ms: 240, easing: 'ease-in', way: [{}, { size: 1.28, offset: 0.35 }, { size: 0.2, opacity: 0 }] };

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

  /** These gems leave the board. `how(i)`: { ms, delay, easing, way }, where every step of the way is { x, y, turn, size, opacity, offset }. */
  function burst(cells, how = () => POP) {
    for (const i of cells) {
      const gone = tiles[i]?.node;
      if (!gone) continue;
      tiles[i] = null;
      delete gone.dataset.cell;
      const { ms, delay = 0, easing = 'linear', way } = how(i), frames = way.map(({ opacity = 1, offset = null, ...pose }) => ({ transform: posed(i, pose), opacity, offset }));
      gone.style.zIndex = 4; // what flies about does so in front of the others
      if (pace.run(gone, frames, { duration: ms, delay, easing, fill: 'both' })) pace.wait(ms + delay).then(() => gone.remove());
      else gone.remove();
    }
  }

  /** Something goes past, or off, beside these gems, and they give way for a moment: [[cell, x, y, after so many ms]] */
  function nudge(list) {
    for (const [i, x, y, delay = 0] of list) if (tiles[i]) pace.run(tiles[i].node, [[0, 0], [x, y], [-0.3 * x, -0.3 * y], [0, 0]].map(([a, b], k) => ({ translate: `${a * 100}% ${b * 100}%`, offset: [0, 0.3, 0.66, 1][k] })), { duration: 320, delay, easing: 'ease-out' });
  }

  /** Something hits the frame from inside: the whole board gives way by x px. */
  const bump = (x, delay = 0) => pace.run(node, [0, 1, -0.4, 0.15, 0].map((k) => ({ translate: `${k * x}px 0` })), { duration: 280, delay, easing: 'ease-out' });

  /** The gems above the gaps come down, new ones follow from the top. `late(x)`: how many ms a column waits. Gives back how long it takes. */
  function fall(text, late = () => 0) {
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
        const ms = 120 + 95 * Math.sqrt(way), delay = late(x) + x * 8 + (H - 1 - y) * 14;
        longest = Math.max(longest, ms + delay);
        pace.run(t.node, [{ transform: at(i, -way), easing: FALL }, { transform: at(i), offset: 0.76 }, { transform: at(i, -0.07), offset: 0.88 }, { transform: at(i) }], { duration: ms * 1.3, delay, fill: 'backwards' });
      });
    }
    shown = text;
    return longest;
  }

  /** Some gems turn over and are others on their back. `when(i, k)`: after so many ms. Gives back how long it takes. */
  function change(cells, text, when = (i, k) => k * 45) {
    shown = text;
    let longest = 0;
    cells.forEach((i, k) => {
      const old = tiles[i]?.node, t = tile(text[i], i), delay = when(i, k);
      place(t, i);
      tiles[i] = t;
      layer.append(t.node);
      longest = Math.max(longest, delay + 300);
      if (old) delete old.dataset.cell;
      if (pace.run(old, [{ transform: at(i) }, { transform: posed(i, { wide: 0, size: 1.12 }) }], { duration: 100, delay, easing: 'ease-in', fill: 'forwards' })) pace.wait(delay + 100).then(() => old.remove()); else old?.remove();
      pace.run(t.node, [{ transform: posed(i, { wide: 0, size: 1.12 }) }, { transform: posed(i, { wide: 1.24, size: 1.24 }), offset: 0.5 }, { transform: at(i) }], { duration: 260, delay: delay + 100, easing: 'ease-out', fill: 'backwards' });
    });
    return longest;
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
    says.textContent = `${GEM_NAMES[tiles[focus]?.gem] ?? 'gem'}, row ${Math.floor(focus / W) + 1}, column ${(focus % W) + 1}`;
  });
  node.addEventListener('blur', () => { cursor.hidden = true; });

  return {
    node, paint, swap, burst, nudge, bump, fall, change, whirl, mark,
    get shown() { return shown; },
    /** The middle of a cell on screen, and its size. */
    spot(i) { const r = size(), s = r.width / W; return { x: r.left + ((i % W) + 0.5) * s, y: r.top + (Math.floor(i / W) + 0.5) * s, r: s / 2 }; },
    box: size,
    release() { if (held) drop(); pick(-1); },
  };
}
